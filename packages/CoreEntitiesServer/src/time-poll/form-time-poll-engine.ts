/**
 * Server engine for MJ Forms `TimePoll` ("Find a Time") & Generic Form-Level `OnFinalize`
 * Lifecycle Workflow Hook.
 *
 * Enforces:
 * 1. `HideOtherVotes = true` server-side privacy stripping for non-organizer viewers
 *    (with `IsOrganizer` derived strictly on the server from Form ownership / admin roles).
 * 2. Strict ballot validation (rejects private calendar overlay keys, enforces `AllowIfNeeded`
 *    and `MaxVotesPerSlot`, and refuses `Partial` autosave writes for `TimePoll` questions).
 * 3. Atomic, database-backed, idempotent Form Finalization (`FinalizeForm`):
 *    - Claims an `InProgress` lock in `FormFinalizeRun` (`UQ_FormFinalizeRun_FormID`).
 *    - Transitions to `Finalized` on success (and stamps `Form.FinalizedAt`,
 *      `Form.FinalizedByUserID`, `Form.FinalizedPayloadJSON`), or `Failed` on dispatch error
 *      so failed runs can be retried and are NEVER misreported as already finalized.
 *    - Refuses unauthorized callers (`AssertCanFinalizeForm`) and double-finalization conflicts.
 */
import { createHash, createHmac, randomBytes, randomUUID } from 'node:crypto';
import {
  LogError,
  RunView,
  type DatabaseProviderBase,
  type UserInfo,
} from '@memberjunction/core';
import { BaseSingleton, UUIDsEqual } from '@memberjunction/global';
import {
  AggregateTimePollTally,
  NormalizeTimePollQuestionSettings,
  ParseTimePollAnswerToBallot,
  quoteSqlString,
  StripTimePollFromPartialAutosave,
  ValidateAndSanitizeTimePollBallot,
  type mjBizAppsFormsFormEntity,
  type mjBizAppsFormsFormFinalizeRunEntity,
  type TimePollBallot,
  type TimePollQuestionConfig,
  type TimePollTallyResult,
} from '@mj-biz-apps/forms-entities';
import { FORMS_ENTITY } from '../shared/entity-names.js';
import { AFFECTED_ROWS_ALIAS, affectedRows } from '../shared/affected-rows.js';
import { formsProcedureCall } from '../shared/forms-procedure.js';
import { withIsolatedProvider } from '../shared/isolated-provider.js';
import { lockFormRow } from '../submission/quota.js';

/** Default stale `InProgress` finalize lease duration (15 minutes) so crashed dispatches can be recovered. */
export const DEFAULT_FINALIZE_IN_PROGRESS_LEASE_MS = 15 * 60 * 1000;

export type FormFinalizeRunStatus = 'InProgress' | 'Finalized' | 'Failed';

/** Canonical invite delivery status values persisted in finalize checkpoints (L7-01). */
export const VALID_TIME_POLL_INVITE_DELIVERY_STATUSES = [
  'Dispatched',
  'PartiallyDispatched',
  'ZeroDeliveredByInviteBridge',
  'MeetingAttendeesRecordedNoEmailBridge',
  'NotConfigured',
  'NoRecipients',
  'SkippedLockOnly',
  'Unknown',
] as const;

export type NormalizedTimePollInviteDeliveryStatus = (typeof VALID_TIME_POLL_INVITE_DELIVERY_STATUSES)[number];

const VALID_INVITE_STATUS_SET: ReadonlySet<string> = new Set(VALID_TIME_POLL_INVITE_DELIVERY_STATUSES);

/**
 * Validates a persisted or external `InviteDeliveryStatus` string against the canonical union,
 * normalizing any unrecognized non-empty value to `'Unknown'` (L7-01).
 */
export function NormalizeTimePollInviteDeliveryStatus(raw: unknown): NormalizedTimePollInviteDeliveryStatus | null {
  if (typeof raw !== 'string') {
    return null;
  }
  const trimmed = raw.trim();
  if (!trimmed) {
    return null;
  }
  return VALID_INVITE_STATUS_SET.has(trimmed) ? (trimmed as NormalizedTimePollInviteDeliveryStatus) : 'Unknown';
}

/**
 * Returns true if a finalize checkpoint has any committed side effect or unresolved dispatch intent
 * (calendar creation, invitation delivery/uncertainty, or automation execution) (M6-03, M7-01).
 */
export function HasCommittedFinalizeEffects(checkpoint: FormFinalizePartialCheckpoint): boolean {
  return Boolean(
    checkpoint.CalendarEventID ||
      checkpoint.CalendarCreationAttempted ||
      checkpoint.InvitesDispatched ||
      checkpoint.DispatchedInviteCount > 0 ||
      checkpoint.InviteDeliveryAttempted ||
      checkpoint.InviteDeliveryUncertain ||
      (checkpoint.UnattributedInviteCount ?? 0) > 0 ||
      checkpoint.PendingAutomationActionID ||
      checkpoint.CompletedAutomationActionIDs.length > 0,
  );
}

/**
 * Canonical finalized dispatch payload bound to a checkpoint so retries cannot mutate meeting details.
 * Stores only a deterministic SHA-256 digest of sorted attendee emails (never raw PII email addresses)
 * because `FormFinalizeRun.PayloadJSON` and `Form.FinalizedPayloadJSON` are broadly readable audit records.
 */
export interface FormFinalizeDispatchSnapshot {
  Title: string;
  StartUtc: string;
  EndUtc: string;
  OrganizerTimeZone: string;
  AttendeeCount: number;
  AttendeeEmailsHash: string;
  InviteDeliveryStatus?: string | null;
}

/**
 * Checkpointed partial progress persisted during finalize dispatch so retries after a mid-dispatch
 * failure NEVER duplicate calendar events, NEVER resend voter invites, and NEVER rerun already-completed
 * `OnFinalize` automation steps.
 */
export interface FormFinalizePartialCheckpoint {
  CalendarEventID: string | null;
  /** True once a calendar creation call has been initiated (blocks lock-only & slot switches across lease expiry, H5-01). */
  CalendarCreationAttempted?: boolean;
  /** True once the calendar bridge finished all post-create reconciliation (link + attendees). */
  CalendarBridgeCompleted?: boolean;
  InvitesDispatched: boolean;
  DispatchedInviteCount: number;
  /** True once an invite dispatch attempt ran (even if partially delivered without per-recipient attribution). */
  InviteDeliveryAttempted?: boolean;
  /** True while an invite send is in-flight, timed out ambiguously, or its post-send checkpoint write failed (blocks blind resend). */
  InviteDeliveryUncertain?: boolean;
  /** Cumulative count of invites delivered without per-recipient attribution (blocks unsafe mixed-mode resend). */
  UnattributedInviteCount?: number;
  /**
   * True when historical deliveries came from a legacy checkpoint lacking a bound `DispatchSnapshot`
   * and per-recipient hashes; persists across retries/finalization so a newly supplied roster can
   * never retroactively satisfy `RequireInviteDispatch=true` (H9-01).
   */
  LegacyUnattributedInvites?: boolean;
  /** Keyed HMAC-SHA256 digests of individual recipients already confirmed delivered (PII-free partial-retry tracking). */
  DeliveredRecipientHashes?: string[];
  /** Per-run HMAC key/domain salt for keyed recipient digests (M4-03). */
  DigestSalt?: string | null;
  /** Stable idempotency key captured on first attempt and preserved across retries (H4-02). */
  EffectiveIdempotencyKey?: string | null;
  /** Automation ActionID persisted BEFORE executing a step so checkpoint loss/timeout never blindly reruns it. */
  PendingAutomationActionID?: string | null;
  CompletedAutomationActionIDs: string[];
  /** Canonical dispatch parameters captured when the first finalize side effect commits. */
  DispatchSnapshot?: FormFinalizeDispatchSnapshot | null;
}

function emptyCheckpoint(calendarEventId: string | null = null): FormFinalizePartialCheckpoint {
  return {
    CalendarEventID: calendarEventId,
    CalendarCreationAttempted: Boolean(calendarEventId),
    CalendarBridgeCompleted: Boolean(calendarEventId),
    InvitesDispatched: false,
    DispatchedInviteCount: 0,
    InviteDeliveryAttempted: false,
    InviteDeliveryUncertain: false,
    UnattributedInviteCount: 0,
    LegacyUnattributedInvites: false,
    DeliveredRecipientHashes: [],
    DigestSalt: null,
    EffectiveIdempotencyKey: null,
    PendingAutomationActionID: null,
    CompletedAutomationActionIDs: [],
    DispatchSnapshot: null,
  };
}

let warnedMissingDigestSecret = false;

/**
 * Returns the server-held HMAC key (`FORMS_TIME_POLL_DIGEST_SECRET`) used to key TimePoll recipient
 * digests stored in `FormFinalizeRun.PayloadJSON` (M4-03, M8-06, M9-06).
 *
 * Security guarantee:
 * - In production (`NODE_ENV === 'production'`) or whenever `FORMS_REQUIRE_TIME_POLL_DIGEST_SECRET=true`,
 *   this fails CLOSED unless `FORMS_TIME_POLL_DIGEST_SECRET` is configured (or the deployment explicitly
 *   opts in via `FORMS_ALLOW_UNKEYED_TIME_POLL_DIGESTS=true` after restricting `FormFinalizeRun` read
 *   permissions to form owners/admins).
 * - In non-production local dev/test environments, an empty secret is permitted so tests run without setup.
 */
function serverDigestSecret(): string {
  const configured = typeof process !== 'undefined' ? process.env['FORMS_TIME_POLL_DIGEST_SECRET'] : undefined;
  if (typeof configured === 'string' && configured.trim().length > 0) {
    return configured.trim();
  }
  const requireSecret =
    typeof process !== 'undefined' &&
    String(process.env['FORMS_REQUIRE_TIME_POLL_DIGEST_SECRET'] ?? '').trim().toLowerCase() === 'true';
  const isProd = typeof process !== 'undefined' && process.env['NODE_ENV'] === 'production';
  const allowUnkeyedInProd =
    typeof process !== 'undefined' &&
    String(process.env['FORMS_ALLOW_UNKEYED_TIME_POLL_DIGESTS'] ?? '').trim().toLowerCase() === 'true';

  if (requireSecret || (isProd && !allowUnkeyedInProd)) {
    throw new FinalizeFormError(
      'FINALIZE_DISPATCH_FAILED',
      'FORMS_TIME_POLL_DIGEST_SECRET must be configured (required in production and when FORMS_REQUIRE_TIME_POLL_DIGEST_SECRET=true) so TimePoll recipient digests in FormFinalizeRun.PayloadJSON are protected by a server-held key.',
    );
  }
  if (!warnedMissingDigestSecret && isProd && allowUnkeyedInProd) {
    warnedMissingDigestSecret = true;
    LogError(
      '[FormTimePollEngine] FORMS_ALLOW_UNKEYED_TIME_POLL_DIGESTS=true is active in production without FORMS_TIME_POLL_DIGEST_SECRET; ensure FormFinalizeRun read permissions are restricted to form owners/admins.',
    );
  }
  return '';
}

/**
 * Computes a purpose-specific keyed HMAC-SHA256 digest over a single canonical lowercase email address (M4-03, M5-03).
 * Incorporates server-held `FORMS_TIME_POLL_DIGEST_SECRET` when configured alongside form/run key context.
 */
export function ComputeTimePollSingleEmailHash(email: string, keyContext?: string): string {
  const normalized = email.trim().toLowerCase();
  const secret = serverDigestSecret();
  const key = `mj-forms:timepoll:recipient:v2:${secret}:${keyContext ?? ''}`;
  return createHmac('sha256', key).update(normalized).digest('hex');
}

/**
 * Redacts plaintext email addresses (including apostrophe local parts like `o'brien@example.org` and
 * non-ASCII local parts like `josé@example.org`) from diagnostic messages so raw voter PII never
 * enters `FormFinalizeRun.PayloadJSON` or `MJ: Action Execution Logs` (H4-08, H5-07).
 */
export function RedactEmailsFromDiagnosticText(text: string): string {
  if (!text) return text;
  // M9-05: Redaction is a strict superset of email validation — catches apostrophes and Unicode
  // anywhere in local or domain parts while preserving surrounding SQL/JSON quotes.
  const redacted = text.replace(
    /(['"]?)([^\s@<>(),;:"\\]+@[^\s@<>(),;:"\\]+\.[^\s@<>(),;:"\\]+)\1/g,
    (_match, quote: string, candidate: string) => {
      if (quote) {
        return `${quote}[REDACTED_EMAIL]${quote}`;
      }
      const leadingQuote = candidate.startsWith("'") ? "'" : '';
      const trailingQuote = candidate.endsWith("'") ? "'" : '';
      return `${leadingQuote}[REDACTED_EMAIL]${trailingQuote}`;
    },
  );
  return redacted.replace(/[^\s@<>(),;:"\\]+@[^\s@<>(),;:"\\]+\.[^\s@<>(),;:"\\]+/g, '[REDACTED_EMAIL]');
}

/**
 * Computes a purpose-specific keyed HMAC-SHA256 digest over sorted canonical lowercase attendee emails
 * (zero plaintext PII stored; keyed by server secret + form context to prevent cross-form correlation, M4-03, M5-03).
 */
export function ComputeTimePollAttendeeEmailsHash(attendeeEmails: readonly string[], keyContext?: string): string {
  const canonical = [...new Set(attendeeEmails.map((e) => e.trim().toLowerCase()).filter((e) => e.length > 0))].sort();
  const secret = serverDigestSecret();
  const key = `mj-forms:timepoll:roster:v2:${secret}:${keyContext ?? ''}`;
  return createHmac('sha256', key).update(JSON.stringify(canonical)).digest('hex');
}

function parseDispatchSnapshot(raw: unknown): FormFinalizeDispatchSnapshot | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return null;
  }
  const obj = raw as Record<string, unknown>;
  if (
    typeof obj['Title'] !== 'string' ||
    typeof obj['StartUtc'] !== 'string' ||
    typeof obj['EndUtc'] !== 'string' ||
    typeof obj['OrganizerTimeZone'] !== 'string'
  ) {
    return null;
  }
  let attendeeEmailsHash = typeof obj['AttendeeEmailsHash'] === 'string' ? obj['AttendeeEmailsHash'] : '';
  let attendeeCount =
    typeof obj['AttendeeCount'] === 'number' && Number.isFinite(obj['AttendeeCount'])
      ? obj['AttendeeCount']
      : 0;
  // Backward compatibility for any legacy checkpoint containing raw AttendeeEmails array
  if (!attendeeEmailsHash && Array.isArray(obj['AttendeeEmails'])) {
    const legacy = obj['AttendeeEmails'].filter((v): v is string => typeof v === 'string');
    attendeeEmailsHash = ComputeTimePollAttendeeEmailsHash(legacy);
    attendeeCount = legacy.length;
  }
  if (!attendeeEmailsHash) {
    return null;
  }
  return {
    Title: obj['Title'],
    StartUtc: obj['StartUtc'],
    EndUtc: obj['EndUtc'],
    OrganizerTimeZone: obj['OrganizerTimeZone'],
    AttendeeCount: attendeeCount,
    AttendeeEmailsHash: attendeeEmailsHash,
    InviteDeliveryStatus: NormalizeTimePollInviteDeliveryStatus(obj['InviteDeliveryStatus']),
  };
}

function timestampsMatchSnapshot(a: string, b: string): boolean {
  const msA = Date.parse(a);
  const msB = Date.parse(b);
  if (Number.isFinite(msA) && Number.isFinite(msB)) {
    return msA === msB;
  }
  return a.trim() === b.trim();
}

export function AssertDispatchSnapshotsCompatible(
  formId: string,
  committed: FormFinalizeDispatchSnapshot,
  requested: FormFinalizeDispatchSnapshot,
  calendarEventId: string | null,
): void {
  const matches =
    committed.Title.trim() === requested.Title.trim() &&
    timestampsMatchSnapshot(committed.StartUtc, requested.StartUtc) &&
    timestampsMatchSnapshot(committed.EndUtc, requested.EndUtc) &&
    committed.OrganizerTimeZone.trim() === requested.OrganizerTimeZone.trim() &&
    committed.AttendeeCount === requested.AttendeeCount &&
    committed.AttendeeEmailsHash === requested.AttendeeEmailsHash;
  if (!matches) {
    throw new FinalizeFormError(
      'ALREADY_FINALIZED_CONFLICT',
      `Form '${formId}' already committed finalize side effects (event: ${calendarEventId ?? 'none'}) ` +
        'with different meeting details (Title/StartUtc/EndUtc/OrganizerTimeZone/Attendees). ' +
        'Retry with the original finalize payload instead of mutating meeting details after dispatch started.',
    );
  }
}

function parseCheckpointFromPayload(
  payloadJson: string | null | undefined,
  rowCalendarEventId: string | null,
  rowInviteCount: number,
): FormFinalizePartialCheckpoint {
  const base = emptyCheckpoint(rowCalendarEventId);
  if (rowInviteCount > 0) {
    base.InvitesDispatched = true;
    base.DispatchedInviteCount = rowInviteCount;
  }
  if (!payloadJson) return base;
  try {
    const parsed = JSON.parse(payloadJson) as Record<string, unknown>;
    const cp = parsed['_checkpoint'] as Record<string, unknown> | undefined;
    if (cp && typeof cp === 'object') {
      if (typeof cp['CalendarEventID'] === 'string' && cp['CalendarEventID']) {
        base.CalendarEventID = cp['CalendarEventID'];
      }
      if (typeof cp['CalendarCreationAttempted'] === 'boolean') {
        base.CalendarCreationAttempted = cp['CalendarCreationAttempted'];
      } else {
        base.CalendarCreationAttempted = Boolean(base.CalendarEventID);
      }
      if (typeof cp['CalendarBridgeCompleted'] === 'boolean') {
        base.CalendarBridgeCompleted = cp['CalendarBridgeCompleted'];
      } else {
        base.CalendarBridgeCompleted = Boolean(base.CalendarEventID);
      }
      if (typeof cp['InvitesDispatched'] === 'boolean') {
        base.InvitesDispatched = cp['InvitesDispatched'];
      }
      if (typeof cp['DispatchedInviteCount'] === 'number' && Number.isFinite(cp['DispatchedInviteCount'])) {
        base.DispatchedInviteCount = cp['DispatchedInviteCount'];
      }
      if (cp['InviteDeliveryAttempted'] === true) {
        base.InviteDeliveryAttempted = true;
      }
      if (cp['InviteDeliveryUncertain'] === true) {
        base.InviteDeliveryUncertain = true;
      }
      if (typeof cp['UnattributedInviteCount'] === 'number' && Number.isFinite(cp['UnattributedInviteCount']) && cp['UnattributedInviteCount'] > 0) {
        base.UnattributedInviteCount = cp['UnattributedInviteCount'];
      }
      if (cp['LegacyUnattributedInvites'] === true) {
        base.LegacyUnattributedInvites = true;
      }
      if (Array.isArray(cp['DeliveredRecipientHashes'])) {
        base.DeliveredRecipientHashes = cp['DeliveredRecipientHashes'].filter(
          (v): v is string => typeof v === 'string' && v.length > 0,
        );
      }
      if (typeof cp['DigestSalt'] === 'string' && cp['DigestSalt'].length > 0) {
        base.DigestSalt = cp['DigestSalt'];
      }
      if (typeof cp['EffectiveIdempotencyKey'] === 'string' && cp['EffectiveIdempotencyKey'].length > 0) {
        base.EffectiveIdempotencyKey = cp['EffectiveIdempotencyKey'];
      }
      if (typeof cp['PendingAutomationActionID'] === 'string' && cp['PendingAutomationActionID'].length > 0) {
        base.PendingAutomationActionID = cp['PendingAutomationActionID'];
      }
      if (Array.isArray(cp['CompletedAutomationActionIDs'])) {
        base.CompletedAutomationActionIDs = cp['CompletedAutomationActionIDs'].filter(
          (v): v is string => typeof v === 'string' && v.length > 0,
        );
      }
      const snapshot = parseDispatchSnapshot(cp['DispatchSnapshot']);
      if (snapshot) {
        base.DispatchSnapshot = snapshot;
      }
    }
  } catch {
    // Ignore unparseable legacy payload
  }
  // H7-06 & H9-01: Legacy checkpoints (e.g. from origin/next without DispatchSnapshot or DeliveredRecipientHashes)
  // that already delivered >=1 invitations without per-recipient hashes MUST be treated as unattributed
  // AND durably marked LegacyUnattributedInvites so no later retry or lock-only recovery can falsely validate them!
  const attributedCount = base.DeliveredRecipientHashes?.length ?? 0;
  const inferredUnattributed = base.DispatchedInviteCount - attributedCount;
  if (inferredUnattributed > (base.UnattributedInviteCount ?? 0)) {
    base.UnattributedInviteCount = inferredUnattributed;
  }
  if (base.DispatchedInviteCount > 0 && !base.DispatchSnapshot && attributedCount < base.DispatchedInviteCount) {
    base.LegacyUnattributedInvites = true;
  }
  return base;
}

function mergeCheckpointIntoPayload(
  payloadJson: string | null | undefined,
  checkpoint: FormFinalizePartialCheckpoint,
  extra?: Record<string, unknown>,
): string {
  let obj: Record<string, unknown> = {};
  if (payloadJson) {
    try {
      const parsed = JSON.parse(payloadJson) as unknown;
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        obj = { ...(parsed as Record<string, unknown>) };
      }
    } catch {
      obj = { rawPayload: payloadJson };
    }
  }
  obj['_checkpoint'] = checkpoint;
  if (extra) {
    Object.assign(obj, extra);
  }
  return JSON.stringify(obj);
}

export type FinalizeFormErrorCode =
  | 'ALREADY_FINALIZED_CONFLICT'
  | 'FINALIZE_IN_PROGRESS'
  | 'FINALIZE_LOCK_ACQUIRE_FAILED'
  | 'FINALIZE_DISPATCH_FAILED'
  | 'UNAUTHORIZED_FINALIZE'
  | 'INVALID_PARAMETERS';

export class FinalizeFormError extends Error {
  public readonly Code: FinalizeFormErrorCode;

  constructor(code: FinalizeFormErrorCode, message: string) {
    super(message);
    this.name = 'FinalizeFormError';
    this.Code = code;
  }
}

/** Persisted idempotency lock record for a finalized form. */
export interface FormFinalizeLockRecord {
  FormID: string;
  IdempotencyKey: string;
  Status: FormFinalizeRunStatus;
  FinalizedAtUtc: string;
  FinalizedByUserID: string;
  WinningSlotID: string | null;
  PayloadJSON: string;
  CalendarEventID: string | null;
  DispatchedInviteCount: number;
  ErrorMessage?: string | null;
}

function extractLeaseTokenFromPayload(payloadJson: string | null | undefined): string | null {
  if (!payloadJson) return null;
  try {
    const parsed = JSON.parse(payloadJson) as Record<string, unknown>;
    return typeof parsed['_leaseToken'] === 'string' && parsed['_leaseToken'].length > 0
      ? parsed['_leaseToken']
      : null;
  } catch {
    return null;
  }
}

function stampLeaseTokenIntoPayload(payloadJson: string | null | undefined, leaseToken: string): string {
  let obj: Record<string, unknown> = {};
  if (payloadJson) {
    try {
      const parsed = JSON.parse(payloadJson) as unknown;
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        obj = { ...(parsed as Record<string, unknown>) };
      }
    } catch {
      obj = {};
    }
  }
  obj['_leaseToken'] = leaseToken;
  return JSON.stringify(obj);
}

/** Atomic finalize lock store contract (production maps to `FormFinalizeRun` with UQ on `FormID`). */
export interface IFormFinalizeLockStore {
  FindByFormID(formId: string): Promise<FormFinalizeLockRecord | null>;
  /**
   * Atomically claims finalization for `formId` in `InProgress` state.
   * - Returns `{ Acquired: true, Existing: null, PriorCalendarEventID, LeaseToken }` if this caller won the lock
   *   (fresh insert, OR atomic reclaim of a prior `Failed` run or an expired `InProgress` lease).
   * - Returns `{ Acquired: false, Existing }` if `formId` is already `Finalized` or actively `InProgress`.
   */
  TryAcquireLock(
    record: FormFinalizeLockRecord,
    leaseMs?: number,
  ): Promise<{
    Acquired: boolean;
    Existing: FormFinalizeLockRecord | null;
    PriorCalendarEventID?: string | null;
    PriorCheckpoint?: FormFinalizePartialCheckpoint;
    LeaseToken?: string;
  }>;
  /**
   * Persists partial progress (calendar event ID, invite completion, completed automation action IDs)
   * mid-dispatch so a retry after a downstream failure skips already-completed side effects.
   * Must fail loudly if persistence fails or if `leaseToken` has been superseded.
   */
  SavePartialOutcome?(
    formId: string,
    partial: FormFinalizePartialCheckpoint,
    leaseToken?: string,
  ): Promise<void>;
  /** Marks the lock row `Finalized` and stamps `Form.Finalized*` metadata. */
  MarkFinalized(
    formId: string,
    outcome: {
      CalendarEventID: string | null;
      DispatchedInviteCount: number;
      FinalizedAtUtc: string;
      FinalizedByUserID: string;
      PayloadJSON: string;
      LeaseToken?: string;
    },
  ): Promise<void>;
  /** Marks the lock row `Failed` so subsequent retries are NOT treated as finalized (no-op if lease was superseded). */
  MarkFailed(formId: string, errorMessage: string, leaseToken?: string): Promise<void>;
  /**
   * Optional lease fence check invoked immediately before irreversible external writes (such as
   * creating a canonical Meeting, H5-01) so a worker whose lease expired aborts before mutating state.
   */
  VerifyLeaseHeld?(formId: string, leaseToken?: string): Promise<void>;
  /**
   * Optional repair hook invoked on idempotent finalized replay so a non-transactional store whose
   * `Form` stamp failed after `FormFinalizeRun` finalized repairs missing `Form.Finalized*` fields (M4-01).
   */
  EnsureFormFinalizedStamped?(
    formId: string,
    outcome: {
      WinningSlotID: string | null;
      CalendarEventID: string | null;
      DispatchedInviteCount: number;
      InviteDeliveryStatus: string | null;
      FinalizedAtUtc: string;
      FinalizedByUserID: string;
    },
  ): Promise<void>;
}

/** In-memory finalize lock store for unit tests and ephemeral harnesses. */
function winningSlotsMatch(a: string | null | undefined, b: string | null | undefined): boolean {
  const normA = a ?? null;
  const normB = b ?? null;
  if (normA === normB) return true;
  if (normA !== null && normB !== null) {
    return UUIDsEqual(normA, normB);
  }
  return false;
}

function checkpointHasCommittedSideEffects(cp: FormFinalizePartialCheckpoint): boolean {
  return Boolean(
    cp.CalendarEventID ||
      cp.CalendarCreationAttempted ||
      cp.InvitesDispatched ||
      cp.DispatchedInviteCount > 0 ||
      cp.InviteDeliveryAttempted ||
      cp.InviteDeliveryUncertain ||
      (cp.UnattributedInviteCount ?? 0) > 0 ||
      cp.PendingAutomationActionID ||
      cp.CompletedAutomationActionIDs.length > 0,
  );
}

/**
 * Verifies strict lease ownership (M5-01, M6-02):
 * - Row MUST still be `InProgress` (never allows untokened or stale writes to clobber `Finalized` or `Failed`).
 * - Whenever a stored `_leaseToken` exists on the row, the caller MUST supply the exact matching `leaseToken`.
 * - Whenever the caller supplies a `leaseToken` against a row whose stored `_leaseToken` is missing or
 *   unreadable (e.g. legacy tokenless `InProgress` row), fail closed and require explicit reclaim!
 */
function hasValidLeaseOwnership(
  status: string,
  storedPayloadJson: string | null | undefined,
  suppliedLeaseToken: string | undefined,
): boolean {
  if (status !== 'InProgress') {
    return false;
  }
  const currentToken = extractLeaseTokenFromPayload(storedPayloadJson);
  if (currentToken) {
    return typeof suppliedLeaseToken === 'string' && suppliedLeaseToken === currentToken;
  }
  // M6-02: A tokened worker NEVER owns a legacy/corrupted tokenless row!
  if (typeof suppliedLeaseToken === 'string' && suppliedLeaseToken.length > 0) {
    return false;
  }
  return true;
}

/** Rejects switching IdempotencyKey on reclaim once side effects or dispatch intent have started (M5-04). */
function assertCompatibleReclaimIdempotencyKey(
  formId: string,
  priorKey: string | null | undefined,
  requestedKey: string,
  priorCheckpoint: FormFinalizePartialCheckpoint,
): string {
  if (!checkpointHasCommittedSideEffects(priorCheckpoint)) {
    return requestedKey;
  }
  const canonicalKey = priorCheckpoint.EffectiveIdempotencyKey ?? priorKey ?? requestedKey;
  if (canonicalKey && requestedKey !== canonicalKey) {
    throw new FinalizeFormError(
      'ALREADY_FINALIZED_CONFLICT',
      `Form '${formId}' already initiated finalization under a different idempotency key; retry with the original IdempotencyKey.`,
    );
  }
  return canonicalKey;
}

/**
 * Minimal, PII-free summary stored on `Form.FinalizedPayloadJSON` (M4-03).
 * Internal lease tokens, recipient digests, and retry checkpoints stay strictly in `FormFinalizeRun.PayloadJSON`.
 */
function buildPublicFinalizedFormPayload(summary: {
  WinningSlotID: string | null;
  CalendarEventID: string | null;
  DispatchedInviteCount: number;
  InviteDeliveryStatus: string | null;
  FinalizedAtUtc: string;
}): string {
  return JSON.stringify({
    WinningSlotID: summary.WinningSlotID,
    CalendarEventID: summary.CalendarEventID,
    DispatchedInviteCount: summary.DispatchedInviteCount,
    InviteDeliveryStatus: summary.InviteDeliveryStatus,
    FinalizedAtUtc: summary.FinalizedAtUtc,
  });
}

/** In-process per-form lock mutex serializing lock-store state transitions even on non-transactional test providers (H4-01). */
const finalizeLockStoreChains = new Map<string, Promise<void>>();

async function runSerializedFormFinalizeLock<T>(formId: string, work: () => Promise<T>): Promise<T> {
  const key = formId.toLowerCase();
  const previous = finalizeLockStoreChains.get(key) ?? Promise.resolve();
  let releaseCurrent: () => void = () => undefined;
  const currentGate = new Promise<void>((resolve) => {
    releaseCurrent = resolve;
  });
  const tail = previous.then(() => currentGate);
  finalizeLockStoreChains.set(key, tail);
  await previous;
  try {
    return await work();
  } finally {
    releaseCurrent();
    if (finalizeLockStoreChains.get(key) === tail) {
      finalizeLockStoreChains.delete(key);
    }
  }
}

function assertCompatibleRetrySlot(
  formId: string,
  priorWinningSlotId: string | null,
  requestedWinningSlotId: string | null,
  priorCheckpoint: FormFinalizePartialCheckpoint,
): FormFinalizePartialCheckpoint {
  if (winningSlotsMatch(priorWinningSlotId, requestedWinningSlotId)) {
    return priorCheckpoint;
  }
  if (checkpointHasCommittedSideEffects(priorCheckpoint)) {
    throw new FinalizeFormError(
      'ALREADY_FINALIZED_CONFLICT',
      `Form '${formId}' already dispatched finalize side effects for slot '${priorWinningSlotId ?? 'none'}' ` +
        `(event: ${priorCheckpoint.CalendarEventID ?? 'none'}, invitesSent: ${priorCheckpoint.InvitesDispatched}, ` +
        `completedSteps: ${priorCheckpoint.CompletedAutomationActionIDs.length}). ` +
        `Cannot switch to slot '${requestedWinningSlotId ?? 'none'}'; retry finalizing the original slot '${priorWinningSlotId ?? 'none'}'.`,
    );
  }
  // Zero side effects were committed yet — switching slots on retry is safe with a clean checkpoint.
  return emptyCheckpoint();
}

export class InMemoryFormFinalizeLockStore implements IFormFinalizeLockStore {
  private readonly locks = new Map<string, FormFinalizeLockRecord>();

  public async FindByFormID(formId: string): Promise<FormFinalizeLockRecord | null> {
    const found = this.locks.get(formId.toLowerCase());
    return found ? { ...found } : null;
  }

  public async TryAcquireLock(
    record: FormFinalizeLockRecord,
    leaseMs: number = DEFAULT_FINALIZE_IN_PROGRESS_LEASE_MS,
  ): Promise<{
    Acquired: boolean;
    Existing: FormFinalizeLockRecord | null;
    PriorCalendarEventID?: string | null;
    PriorCheckpoint?: FormFinalizePartialCheckpoint;
    LeaseToken?: string;
  }> {
    const key = record.FormID.toLowerCase();
    const existing = this.locks.get(key);
    const nowMs = Date.parse(record.FinalizedAtUtc) || Date.now();
    const leaseToken = randomUUID();
    if (existing) {
      const existingMs = Date.parse(existing.FinalizedAtUtc) || 0;
      const isExpiredInProgress =
        existing.Status === 'InProgress' && nowMs - existingMs >= leaseMs;
      if (existing.Status !== 'Failed' && !isExpiredInProgress) {
        return { Acquired: false, Existing: { ...existing } };
      }
      const rawPriorCheckpoint = parseCheckpointFromPayload(
        existing.PayloadJSON,
        existing.CalendarEventID ?? null,
        existing.DispatchedInviteCount ?? 0,
      );
      const priorCheckpoint = assertCompatibleRetrySlot(
        record.FormID,
        existing.WinningSlotID,
        record.WinningSlotID,
        rawPriorCheckpoint,
      );
      const effectiveKey = assertCompatibleReclaimIdempotencyKey(
        record.FormID,
        existing.IdempotencyKey,
        record.IdempotencyKey,
        priorCheckpoint,
      );
      const hydratedCheckpoint: FormFinalizePartialCheckpoint = {
        ...priorCheckpoint,
        DigestSalt: priorCheckpoint.DigestSalt ?? randomBytes(16).toString('hex'),
        EffectiveIdempotencyKey: effectiveKey,
      };
      this.locks.set(key, {
        ...record,
        IdempotencyKey: effectiveKey,
        Status: 'InProgress',
        CalendarEventID: hydratedCheckpoint.CalendarEventID,
        DispatchedInviteCount: hydratedCheckpoint.DispatchedInviteCount,
        PayloadJSON: mergeCheckpointIntoPayload(record.PayloadJSON, hydratedCheckpoint, { _leaseToken: leaseToken }),
        ErrorMessage: null,
      });
      return {
        Acquired: true,
        Existing: null,
        PriorCalendarEventID: hydratedCheckpoint.CalendarEventID,
        PriorCheckpoint: hydratedCheckpoint,
        LeaseToken: leaseToken,
      };
    }
    const freshCp: FormFinalizePartialCheckpoint = {
      ...emptyCheckpoint(),
      DigestSalt: randomBytes(16).toString('hex'),
      EffectiveIdempotencyKey: record.IdempotencyKey,
    };
    this.locks.set(key, {
      ...record,
      Status: 'InProgress',
      PayloadJSON: mergeCheckpointIntoPayload(record.PayloadJSON, freshCp, { _leaseToken: leaseToken }),
      ErrorMessage: null,
    });
    return {
      Acquired: true,
      Existing: null,
      PriorCalendarEventID: null,
      PriorCheckpoint: freshCp,
      LeaseToken: leaseToken,
    };
  }

  public async VerifyLeaseHeld(formId: string, leaseToken?: string): Promise<void> {
    const existing = this.locks.get(formId.toLowerCase());
    if (!existing || !hasValidLeaseOwnership(existing.Status, existing.PayloadJSON, leaseToken)) {
      throw new FinalizeFormError(
        'FINALIZE_LOCK_ACQUIRE_FAILED',
        `Finalize lease for Form '${formId}' expired or was superseded by another worker.`,
      );
    }
  }

  public async SavePartialOutcome(
    formId: string,
    partial: FormFinalizePartialCheckpoint,
    leaseToken?: string,
  ): Promise<void> {
    const existing = this.locks.get(formId.toLowerCase());
    if (!existing) {
      throw new FinalizeFormError(
        'FINALIZE_DISPATCH_FAILED',
        `Cannot checkpoint finalize progress: lock record for Form '${formId}' not found.`,
      );
    }
    if (!hasValidLeaseOwnership(existing.Status, existing.PayloadJSON, leaseToken)) {
      throw new FinalizeFormError(
        'FINALIZE_LOCK_ACQUIRE_FAILED',
        `Finalize lease for Form '${formId}' expired or was superseded by another worker.`,
      );
    }
    existing.CalendarEventID = partial.CalendarEventID;
    existing.DispatchedInviteCount = partial.DispatchedInviteCount;
    existing.PayloadJSON = mergeCheckpointIntoPayload(
      existing.PayloadJSON,
      partial,
      leaseToken ? { _leaseToken: leaseToken } : undefined,
    );
  }

  public async MarkFinalized(
    formId: string,
    outcome: {
      CalendarEventID: string | null;
      DispatchedInviteCount: number;
      FinalizedAtUtc: string;
      FinalizedByUserID: string;
      PayloadJSON: string;
      LeaseToken?: string;
    },
  ): Promise<void> {
    const existing = this.locks.get(formId.toLowerCase());
    if (!existing) {
      throw new FinalizeFormError(
        'FINALIZE_LOCK_ACQUIRE_FAILED',
        `FormFinalizeRun row for Form '${formId}' disappeared before MarkFinalized.`,
      );
    }
    if (!hasValidLeaseOwnership(existing.Status, existing.PayloadJSON, outcome.LeaseToken)) {
      throw new FinalizeFormError(
        'FINALIZE_LOCK_ACQUIRE_FAILED',
        `Finalize lease for Form '${formId}' expired or was superseded before MarkFinalized.`,
      );
    }
    existing.Status = 'Finalized';
    existing.CalendarEventID = outcome.CalendarEventID;
    existing.DispatchedInviteCount = outcome.DispatchedInviteCount;
    existing.FinalizedAtUtc = outcome.FinalizedAtUtc;
    existing.FinalizedByUserID = outcome.FinalizedByUserID;
    existing.PayloadJSON = outcome.PayloadJSON;
    existing.ErrorMessage = null;
  }

  public async MarkFailed(formId: string, errorMessage: string, leaseToken?: string): Promise<void> {
    const existing = this.locks.get(formId.toLowerCase());
    if (!existing) {
      return;
    }
    if (!hasValidLeaseOwnership(existing.Status, existing.PayloadJSON, leaseToken)) {
      // Stale or untokened worker whose lease was reclaimed or finalized — NEVER overwrite newer worker's state!
      return;
    }
    existing.Status = 'Failed';
    existing.ErrorMessage = RedactEmailsFromDiagnosticText(errorMessage);
  }
}

/**
 * Production database-backed finalize lock store persisted in `MJ_BizApps_Forms: Form Finalize Runs`
 * (`UQ_FormFinalizeRun_FormID`) + stamping `Form.FinalizedAt` / `FinalizedByUserID` / `FinalizedPayloadJSON`.
 */
export class DatabaseFormFinalizeLockStore implements IFormFinalizeLockStore {
  constructor(
    private readonly provider: DatabaseProviderBase,
    private readonly contextUser: UserInfo,
  ) {}

  /**
   * Executes a finalize-lock mutation atomically:
   * - Serializes per-FormID in-process (`runSerializedFormFinalizeLock`) so even test doubles without
   *   SQL transactions cannot interleave a lease check with a concurrent reclaim/finalize (H4-01).
   * - When the provider supports transactions (`BeginTransaction`/`CommitTransaction`/`RollbackTransaction`),
   *   opens a transaction (on an isolated connection when `CreateIndependentInstance` exists), takes an
   *   exclusive row lock on the parent `Form` row (`spFormLockRowForQuota` `UPDLOCK, HOLDLOCK` on SQL Server;
   *   `SELECT ... FOR UPDATE` on PostgreSQL), runs `work(txProvider)`, and commits or rolls back atomically
   *   so `TryAcquireLock`, `SavePartialOutcome`, `MarkFinalized` (+ `Form` stamp, M4-01), and `MarkFailed`
   *   can NEVER race or leave split `FormFinalizeRun`/`Form` state across workers!
   */
  private async runUnderFormLockTransaction<T>(
    formId: string,
    work: (txProvider: DatabaseProviderBase) => Promise<T>,
  ): Promise<T> {
    return runSerializedFormFinalizeLock(formId, async () => {
      const canBeginTx =
        typeof (this.provider as Partial<DatabaseProviderBase>).BeginTransaction === 'function' &&
        typeof (this.provider as Partial<DatabaseProviderBase>).CommitTransaction === 'function' &&
        typeof (this.provider as Partial<DatabaseProviderBase>).RollbackTransaction === 'function';

      if (!canBeginTx) {
        return work(this.provider);
      }

      const executeInTx = async (txProvider: DatabaseProviderBase): Promise<T> => {
        await txProvider.BeginTransaction();
        try {
          const canLockForm =
            typeof txProvider.ExecuteSQL === 'function' &&
            typeof txProvider.EntityByName === 'function' &&
            Boolean(txProvider.EntityByName(FORMS_ENTITY.Form));
          if (canLockForm) {
            await lockFormRow(txProvider, formId, this.contextUser);
          }
          const result = await work(txProvider);
          await txProvider.CommitTransaction();
          return result;
        } catch (err) {
          try {
            await txProvider.RollbackTransaction();
          } catch {
            // Preserve the primary error
          }
          throw err;
        }
      };

      const canIsolate =
        typeof (this.provider as { CreateIndependentInstance?: unknown }).CreateIndependentInstance === 'function';
      if (canIsolate) {
        return withIsolatedProvider(
          'DatabaseFormFinalizeLockStore',
          async (isolated) => executeInTx(isolated as DatabaseProviderBase),
          this.provider,
        );
      }
      return executeInTx(this.provider);
    });
  }

  public async FindByFormID(formId: string): Promise<FormFinalizeLockRecord | null> {
    const rv = new RunView(this.provider);
    const res = await rv.RunView<mjBizAppsFormsFormFinalizeRunEntity>(
      {
        EntityName: 'MJ_BizApps_Forms: Form Finalize Runs',
        ExtraFilter: `FormID = ${quoteSqlString(formId)}`,
        MaxRows: 1,
        ResultType: 'entity_object',
      },
      this.contextUser,
    );
    if (!res.Success) {
      throw new FinalizeFormError(
        'FINALIZE_LOCK_ACQUIRE_FAILED',
        `Could not query FormFinalizeRun for Form '${formId}': ${res.ErrorMessage ?? 'unknown error'}`,
      );
    }
    const row = res.Results[0];
    return row ? mapFinalizeEntityToRecord(row) : null;
  }

  public async TryAcquireLock(
    record: FormFinalizeLockRecord,
    leaseMs: number = DEFAULT_FINALIZE_IN_PROGRESS_LEASE_MS,
  ): Promise<{
    Acquired: boolean;
    Existing: FormFinalizeLockRecord | null;
    PriorCalendarEventID?: string | null;
    PriorCheckpoint?: FormFinalizePartialCheckpoint;
    LeaseToken?: string;
  }> {
    return this.runUnderFormLockTransaction(record.FormID, async (txProvider) => {
      const rv = new RunView(txProvider);
      const existingRes = await rv.RunView<mjBizAppsFormsFormFinalizeRunEntity>(
        {
          EntityName: 'MJ_BizApps_Forms: Form Finalize Runs',
          ExtraFilter: `FormID = ${quoteSqlString(record.FormID)}`,
          MaxRows: 1,
          ResultType: 'entity_object',
          BypassCache: true,
        },
        this.contextUser,
      );
      if (!existingRes.Success) {
        throw new FinalizeFormError(
          'FINALIZE_LOCK_ACQUIRE_FAILED',
          `Could not read FormFinalizeRun for Form '${record.FormID}': ${existingRes.ErrorMessage ?? 'unknown error'}`,
        );
      }

      const leaseToken = randomUUID();
      const existingEntity = existingRes.Results[0];
      if (existingEntity) {
        const mapped = mapFinalizeEntityToRecord(existingEntity);
        const nowMs = Date.parse(record.FinalizedAtUtc) || Date.now();
        const existingMs = Date.parse(mapped.FinalizedAtUtc) || 0;
        const isExpiredInProgress =
          mapped.Status === 'InProgress' && nowMs - existingMs >= leaseMs;
        if (mapped.Status !== 'Failed' && !isExpiredInProgress) {
          return { Acquired: false, Existing: mapped };
        }

        const rawPriorCheckpoint = parseCheckpointFromPayload(
          mapped.PayloadJSON,
          mapped.CalendarEventID ?? null,
          mapped.DispatchedInviteCount ?? 0,
        );
        const priorCheckpoint = assertCompatibleRetrySlot(
          record.FormID,
          mapped.WinningSlotID,
          record.WinningSlotID,
          rawPriorCheckpoint,
        );
        const effectiveKey = assertCompatibleReclaimIdempotencyKey(
          record.FormID,
          mapped.IdempotencyKey,
          record.IdempotencyKey,
          priorCheckpoint,
        );
        const hydratedCheckpoint: FormFinalizePartialCheckpoint = {
          ...priorCheckpoint,
          DigestSalt: priorCheckpoint.DigestSalt ?? randomBytes(16).toString('hex'),
          EffectiveIdempotencyKey: effectiveKey,
        };
        const mergedPayload = mergeCheckpointIntoPayload(record.PayloadJSON, hydratedCheckpoint, {
          _leaseToken: leaseToken,
        });
        const staleCutoffIso = new Date(nowMs - leaseMs).toISOString();
        const priorLeaseToken = extractLeaseTokenFromPayload(mapped.PayloadJSON);

        // Atomic single-statement reclaim when ExecuteSQL is available so two concurrent retries NEVER both win:
        // SQL Server calls the roles-only guarded procedure spFormFinalizeRunTryReclaimLock (#338);
        // PostgreSQL runs the conditional UPDATE wrapped in AffectedRowCountSQL (conditioned on status + prior token).
        const runEntityInfo =
          typeof txProvider.EntityByName === 'function'
            ? txProvider.EntityByName('MJ_BizApps_Forms: Form Finalize Runs')
            : null;
        if (runEntityInfo && typeof txProvider.ExecuteSQL === 'function') {
          let sql: string;
          if (txProvider.PlatformKey !== 'postgresql') {
            sql = formsProcedureCall(
              txProvider,
              'MJ_BizApps_Forms: Form Finalize Runs',
              'spFormFinalizeRunTryReclaimLock',
              {
                FormID: record.FormID,
                IdempotencyKey: effectiveKey,
                WinningSlotID: record.WinningSlotID,
                FinalizedByUserID: record.FinalizedByUserID || null,
                FinalizedAt: record.FinalizedAtUtc,
                PayloadJSON: mergedPayload,
                StaleCutoff: staleCutoffIso,
              },
            );
          } else {
            const table = txProvider.QuoteSchemaAndView(runEntityInfo.SchemaName, runEntityInfo.BaseTable);
            const q = (col: string): string => txProvider.QuoteIdentifier(col);
            const winningSql = record.WinningSlotID ? quoteSqlString(record.WinningSlotID) : 'NULL';
            const userSql = record.FinalizedByUserID ? quoteSqlString(record.FinalizedByUserID) : 'NULL';
            const tokenPredicate = priorLeaseToken
              ? ` AND ${q('PayloadJSON')} LIKE ${quoteSqlString(`%"_leaseToken":"${priorLeaseToken}"%`)}`
              : '';
            const updateSql =
              `UPDATE ${table} SET ` +
              `${q('Status')} = 'InProgress', ` +
              `${q('IdempotencyKey')} = ${quoteSqlString(effectiveKey)}, ` +
              `${q('WinningSlotID')} = ${winningSql}, ` +
              `${q('FinalizedByUserID')} = ${userSql}, ` +
              `${q('FinalizedAt')} = ${quoteSqlString(record.FinalizedAtUtc)}, ` +
              `${q('PayloadJSON')} = ${quoteSqlString(mergedPayload)} ` +
              `WHERE ${q('FormID')} = ${quoteSqlString(record.FormID)} ` +
              `AND (${q('Status')} = 'Failed' OR (${q('Status')} = 'InProgress' AND ${q('FinalizedAt')} <= ${quoteSqlString(staleCutoffIso)}))` +
              tokenPredicate;
            sql = txProvider.Dialect.AffectedRowCountSQL(updateSql, AFFECTED_ROWS_ALIAS);
          }
          const rows = await txProvider.ExecuteSQL<Record<string, unknown>>(sql, undefined, undefined, this.contextUser);
          if (affectedRows(rows) !== 1) {
            const after = await this.FindByFormID(record.FormID);
            return { Acquired: false, Existing: after };
          }
          return {
            Acquired: true,
            Existing: null,
            PriorCalendarEventID: hydratedCheckpoint.CalendarEventID,
            PriorCheckpoint: hydratedCheckpoint,
            LeaseToken: leaseToken,
          };
        }

        // Fallback for lightweight unit-test providers without ExecuteSQL
        existingEntity.IdempotencyKey = effectiveKey;
        existingEntity.WinningSlotID = record.WinningSlotID;
        existingEntity.Status = 'InProgress' as mjBizAppsFormsFormFinalizeRunEntity['Status'];
        existingEntity.FinalizedByUserID = record.FinalizedByUserID || null;
        existingEntity.FinalizedAt = new Date(record.FinalizedAtUtc);
        existingEntity.PayloadJSON = mergedPayload;
        existingEntity.CalendarEventID = hydratedCheckpoint.CalendarEventID;
        existingEntity.DispatchedInviteCount = hydratedCheckpoint.DispatchedInviteCount;
        const saved = await existingEntity.Save();
        if (!saved) {
          const after = await this.FindByFormID(record.FormID);
          return { Acquired: false, Existing: after };
        }
        return {
          Acquired: true,
          Existing: null,
          PriorCalendarEventID: hydratedCheckpoint.CalendarEventID,
          PriorCheckpoint: hydratedCheckpoint,
          LeaseToken: leaseToken,
        };
      }

      // Fresh insert protected by UQ_FormFinalizeRun_FormID against concurrent callers
      const freshCp: FormFinalizePartialCheckpoint = {
        ...emptyCheckpoint(),
        DigestSalt: randomBytes(16).toString('hex'),
        EffectiveIdempotencyKey: record.IdempotencyKey,
      };
      const entity = await txProvider.GetEntityObject<mjBizAppsFormsFormFinalizeRunEntity>(
        'MJ_BizApps_Forms: Form Finalize Runs',
        this.contextUser,
      );
      entity.NewRecord();
      entity.FormID = record.FormID;
      entity.IdempotencyKey = record.IdempotencyKey;
      entity.WinningSlotID = record.WinningSlotID;
      entity.Status = 'InProgress' as mjBizAppsFormsFormFinalizeRunEntity['Status'];
      entity.CalendarEventID = null;
      entity.DispatchedInviteCount = 0;
      entity.FinalizedByUserID = record.FinalizedByUserID || null;
      entity.FinalizedAt = new Date(record.FinalizedAtUtc);
      entity.PayloadJSON = mergeCheckpointIntoPayload(record.PayloadJSON, freshCp, {
        _leaseToken: leaseToken,
      });

      const saved = await entity.Save();
      if (!saved) {
        const winner = await this.FindByFormID(record.FormID);
        if (winner) {
          return { Acquired: false, Existing: winner };
        }
        throw new FinalizeFormError(
          'FINALIZE_LOCK_ACQUIRE_FAILED',
          `Could not insert FormFinalizeRun lock for Form '${record.FormID}': ${entity.LatestResult?.CompleteMessage ?? 'save failed'}`,
        );
      }
      return {
        Acquired: true,
        Existing: null,
        PriorCalendarEventID: null,
        PriorCheckpoint: freshCp,
        LeaseToken: leaseToken,
      };
    });
  }

  public async VerifyLeaseHeld(formId: string, leaseToken?: string): Promise<void> {
    const rv = new RunView(this.provider);
    const res = await rv.RunView<mjBizAppsFormsFormFinalizeRunEntity>(
      {
        EntityName: 'MJ_BizApps_Forms: Form Finalize Runs',
        ExtraFilter: `FormID = ${quoteSqlString(formId)}`,
        MaxRows: 1,
        ResultType: 'entity_object',
        BypassCache: true,
      },
      this.contextUser,
    );
    const row = res.Success ? res.Results[0] : undefined;
    if (!row || !hasValidLeaseOwnership(String(row.Status ?? ''), row.PayloadJSON, leaseToken)) {
      throw new FinalizeFormError(
        'FINALIZE_LOCK_ACQUIRE_FAILED',
        `Finalize lease for Form '${formId}' expired or was superseded by another worker.`,
      );
    }
  }

  public async SavePartialOutcome(
    formId: string,
    partial: FormFinalizePartialCheckpoint,
    leaseToken?: string,
  ): Promise<void> {
    await this.runUnderFormLockTransaction(formId, async (txProvider) => {
      const rv = new RunView(txProvider);
      const res = await rv.RunView<mjBizAppsFormsFormFinalizeRunEntity>(
        {
          EntityName: 'MJ_BizApps_Forms: Form Finalize Runs',
          ExtraFilter: `FormID = ${quoteSqlString(formId)}`,
          MaxRows: 1,
          ResultType: 'entity_object',
          BypassCache: true,
        },
        this.contextUser,
      );
      if (!res.Success || !res.Results[0]) {
        throw new FinalizeFormError(
          'FINALIZE_DISPATCH_FAILED',
          `Could not load FormFinalizeRun for Form '${formId}' to checkpoint partial progress: ${res.ErrorMessage ?? 'row not found'}`,
        );
      }
      const row = res.Results[0];
      if (!hasValidLeaseOwnership(String(row.Status ?? ''), row.PayloadJSON, leaseToken)) {
        throw new FinalizeFormError(
          'FINALIZE_LOCK_ACQUIRE_FAILED',
          `Finalize lease for Form '${formId}' expired or was superseded by another worker.`,
        );
      }
      row.CalendarEventID = partial.CalendarEventID;
      row.DispatchedInviteCount = partial.DispatchedInviteCount;
      row.FinalizedAt = new Date(); // Renew lease heartbeat while active worker makes progress
      row.PayloadJSON = mergeCheckpointIntoPayload(
        row.PayloadJSON,
        partial,
        leaseToken ? { _leaseToken: leaseToken } : undefined,
      );
      const saved = await row.Save();
      if (!saved) {
        throw new FinalizeFormError(
          'FINALIZE_DISPATCH_FAILED',
          `Could not checkpoint partial finalize progress for Form '${formId}': ${row.LatestResult?.CompleteMessage ?? 'save failed'}`,
        );
      }
    });
  }

  public async MarkFinalized(
    formId: string,
    outcome: {
      CalendarEventID: string | null;
      DispatchedInviteCount: number;
      FinalizedAtUtc: string;
      FinalizedByUserID: string;
      PayloadJSON: string;
      LeaseToken?: string;
    },
  ): Promise<void> {
    await this.runUnderFormLockTransaction(formId, async (txProvider) => {
      const rv = new RunView(txProvider);
      const res = await rv.RunView<mjBizAppsFormsFormFinalizeRunEntity>(
        {
          EntityName: 'MJ_BizApps_Forms: Form Finalize Runs',
          ExtraFilter: `FormID = ${quoteSqlString(formId)}`,
          MaxRows: 1,
          ResultType: 'entity_object',
          BypassCache: true,
        },
        this.contextUser,
      );
      const row = res.Success ? res.Results[0] : undefined;
      if (!row) {
        throw new FinalizeFormError(
          'FINALIZE_LOCK_ACQUIRE_FAILED',
          `FormFinalizeRun row for Form '${formId}' disappeared before MarkFinalized.`,
        );
      }
      if (!hasValidLeaseOwnership(String(row.Status ?? ''), row.PayloadJSON, outcome.LeaseToken)) {
        throw new FinalizeFormError(
          'FINALIZE_LOCK_ACQUIRE_FAILED',
          `Finalize lease for Form '${formId}' expired or was superseded before MarkFinalized.`,
        );
      }
      row.Status = 'Finalized';
      row.CalendarEventID = outcome.CalendarEventID;
      row.DispatchedInviteCount = outcome.DispatchedInviteCount;
      row.FinalizedAt = new Date(outcome.FinalizedAtUtc);
      row.FinalizedByUserID = outcome.FinalizedByUserID || null;
      row.PayloadJSON = outcome.PayloadJSON;
      const savedRun = await row.Save();
      if (!savedRun) {
        throw new FinalizeFormError(
          'FINALIZE_DISPATCH_FAILED',
          `Could not mark FormFinalizeRun as Finalized: ${row.LatestResult?.CompleteMessage ?? 'save failed'}`,
        );
      }

      const cp = parseCheckpointFromPayload(
        outcome.PayloadJSON,
        outcome.CalendarEventID,
        outcome.DispatchedInviteCount,
      );
      // Stamp Form inside the SAME atomic transaction (M4-01) with minimal PII-free public summary (M4-03)
      const formEntity = await txProvider.GetEntityObject<mjBizAppsFormsFormEntity>(
        FORMS_ENTITY.Form,
        this.contextUser,
      );
      const loadedForm = await formEntity.Load(formId);
      if (!loadedForm) {
        throw new FinalizeFormError(
          'FINALIZE_DISPATCH_FAILED',
          `FormFinalizeRun finalized, but could not load Form '${formId}' to stamp finalized metadata.`,
        );
      }
      formEntity.FinalizedAt = new Date(outcome.FinalizedAtUtc);
      formEntity.FinalizedByUserID = outcome.FinalizedByUserID || null;
      formEntity.FinalizedPayloadJSON = buildPublicFinalizedFormPayload({
        WinningSlotID: row.WinningSlotID ?? null,
        CalendarEventID: outcome.CalendarEventID,
        DispatchedInviteCount: outcome.DispatchedInviteCount,
        InviteDeliveryStatus: cp.DispatchSnapshot?.InviteDeliveryStatus ?? null,
        FinalizedAtUtc: outcome.FinalizedAtUtc,
      });
      const savedForm = await formEntity.Save();
      if (!savedForm) {
        throw new FinalizeFormError(
          'FINALIZE_DISPATCH_FAILED',
          `FormFinalizeRun finalized, but failed to stamp Form '${formId}': ${formEntity.LatestResult?.CompleteMessage ?? 'save failed'}`,
        );
      }
    });
  }

  public async EnsureFormFinalizedStamped(
    formId: string,
    outcome: {
      WinningSlotID: string | null;
      CalendarEventID: string | null;
      DispatchedInviteCount: number;
      InviteDeliveryStatus: string | null;
      FinalizedAtUtc: string;
      FinalizedByUserID: string;
    },
  ): Promise<void> {
    if (typeof this.provider.GetEntityObject !== 'function') {
      return;
    }
    await this.runUnderFormLockTransaction(formId, async (txProvider) => {
      const formEntity = await txProvider.GetEntityObject<mjBizAppsFormsFormEntity>(
        FORMS_ENTITY.Form,
        this.contextUser,
      );
      const loaded = await formEntity.Load(formId);
      if (!loaded) {
        throw new FinalizeFormError(
          'FINALIZE_DISPATCH_FAILED',
          `Could not load finalized Form '${formId}' to verify finalized metadata stamp.`,
        );
      }
      if (formEntity.FinalizedAt) {
        return;
      }
      formEntity.FinalizedAt = new Date(outcome.FinalizedAtUtc);
      formEntity.FinalizedByUserID = outcome.FinalizedByUserID || null;
      formEntity.FinalizedPayloadJSON = buildPublicFinalizedFormPayload({
        WinningSlotID: outcome.WinningSlotID,
        CalendarEventID: outcome.CalendarEventID,
        DispatchedInviteCount: outcome.DispatchedInviteCount,
        InviteDeliveryStatus: outcome.InviteDeliveryStatus,
        FinalizedAtUtc: outcome.FinalizedAtUtc,
      });
      const saved = await formEntity.Save();
      if (!saved) {
        throw new FinalizeFormError(
          'FINALIZE_DISPATCH_FAILED',
          `Could not repair finalized metadata stamp on Form '${formId}': ${formEntity.LatestResult?.CompleteMessage ?? 'save failed'}`,
        );
      }
    });
  }

  public async MarkFailed(formId: string, errorMessage: string, leaseToken?: string): Promise<void> {
    await this.runUnderFormLockTransaction(formId, async (txProvider) => {
      const rv = new RunView(txProvider);
      const res = await rv.RunView<mjBizAppsFormsFormFinalizeRunEntity>(
        {
          EntityName: 'MJ_BizApps_Forms: Form Finalize Runs',
          ExtraFilter: `FormID = ${quoteSqlString(formId)}`,
          MaxRows: 1,
          ResultType: 'entity_object',
          BypassCache: true,
        },
        this.contextUser,
      );
      const row = res.Success ? res.Results[0] : undefined;
      if (!row) return;
      if (!hasValidLeaseOwnership(String(row.Status ?? ''), row.PayloadJSON, leaseToken)) {
        // Stale or untokened worker whose lease was reclaimed or already finalized — NEVER overwrite newer outcome!
        return;
      }
      const existingCp = parseCheckpointFromPayload(
        row.PayloadJSON,
        row.CalendarEventID ?? null,
        Number(row.DispatchedInviteCount ?? 0),
      );
      const safeError = RedactEmailsFromDiagnosticText(errorMessage);
      row.Status = 'Failed';
      row.PayloadJSON = mergeCheckpointIntoPayload(row.PayloadJSON, existingCp, {
        error: safeError,
        failedAtUtc: new Date().toISOString(),
      });
      const saved = await row.Save();
      if (!saved) {
        throw new FinalizeFormError(
          'FINALIZE_DISPATCH_FAILED',
          `Could not persist Failed status on FormFinalizeRun for Form '${formId}': ${row.LatestResult?.CompleteMessage ?? 'save failed'}`,
        );
      }
    });
  }
}

function mapFinalizeEntityToRecord(row: mjBizAppsFormsFormFinalizeRunEntity): FormFinalizeLockRecord {
  const rawStatus = String(row.Status ?? 'Finalized');
  const status: FormFinalizeRunStatus =
    rawStatus === 'InProgress' || rawStatus === 'Failed' || rawStatus === 'Finalized'
      ? rawStatus
      : 'Finalized';
  return {
    FormID: row.FormID,
    IdempotencyKey: row.IdempotencyKey,
    Status: status,
    FinalizedAtUtc:
      row.FinalizedAt instanceof Date
        ? row.FinalizedAt.toISOString()
        : String(row.FinalizedAt ?? new Date().toISOString()),
    FinalizedByUserID: row.FinalizedByUserID ?? '',
    WinningSlotID: row.WinningSlotID ?? null,
    PayloadJSON: row.PayloadJSON ?? '{}',
    CalendarEventID: row.CalendarEventID ?? null,
    DispatchedInviteCount: Number(row.DispatchedInviteCount ?? 0),
  };
}

/** Injectable hook executed when `FinalizeForm` acquires the finalize lock and `RunOnFinalizeHook` is enabled. */
export interface IFormOnFinalizeDispatcher {
  DispatchOnFinalize(input: {
    FormID: string;
    WinningSlotID: string | null;
    Payload: Record<string, unknown>;
    /** Already-created CalendarEventID from a prior failed attempt (reuse to avoid duplicate events). */
    ExistingCalendarEventID: string | null;
    /** Full partial checkpoint from any prior failed/expired attempt (event, invites, completed steps). */
    PriorCheckpoint: FormFinalizePartialCheckpoint;
    /** Persists CalendarEventID mid-dispatch before sending invites. */
    SavePartialCalendarEvent: (calendarEventId: string) => Promise<void>;
    /** Persists full checkpoint mid-dispatch (invites sent, completed automation steps). */
    SaveCheckpoint: (checkpoint: FormFinalizePartialCheckpoint) => Promise<void>;
    /** Verifies this worker still owns the active finalize lease before performing irreversible writes (H5-01). */
    AssertLeaseHeld?: () => Promise<void>;
    ContextUser: UserInfo;
  }): Promise<{
    CalendarEventID: string | null;
    DispatchedInviteCount: number;
    InviteDeliveryStatus?: string | null;
    /** Optional updated dispatch snapshot when a dispatcher replaces a zero-effect failed snapshot (M8-02). */
    DispatchSnapshot?: FormFinalizeDispatchSnapshot | null;
  }>;
}

/** Runner callback used by `DispatchConfiguredOnFinalizeAutomations` to execute active `OnFinalize` action steps. */
export interface OnFinalizeActionStepInput {
  ActionID: string;
  StepName: string;
  FormID: string;
  WinningSlotID: string | null;
  Payload: Record<string, unknown>;
  ContextUser: UserInfo;
}

/** Result of `FormTimePollEngine.FinalizeForm`. */
export interface FinalizeFormResult {
  FormID: string;
  Status: 'Finalized' | 'AlreadyFinalizedIdempotent';
  WinningSlotID: string | null;
  FinalizedAtUtc: string;
  HookExecuted: boolean;
  CalendarEventID: string | null;
  DispatchedInviteCount: number;
  /** Recorded delivery status from the original finalization (preserved across idempotent replays). */
  InviteDeliveryStatus?: string | null;
}

function userHasAdminOrOrganizerRole(user: UserInfo): boolean {
  const roles = user.UserRoles ?? [];
  return roles.some((r) => {
    const name = String(r.Role ?? '').trim().toLowerCase();
    return name === 'administrator' || name === 'developer';
  });
}

function isUserFormOrganizer(formOwnerUserId: string | null | undefined, user: UserInfo): boolean {
  if (formOwnerUserId && user.ID && UUIDsEqual(formOwnerUserId, String(user.ID))) {
    return true;
  }
  return userHasAdminOrOrganizerRole(user);
}

export class FormTimePollEngine extends BaseSingleton<FormTimePollEngine> {
  public static get Instance(): FormTimePollEngine {
    return super.getInstance<FormTimePollEngine>();
  }

  /**
   * Verifies that `contextUser` owns the Form (or holds Administrator/Developer role) before
   * allowing finalization. Refuses unowned/unauthorized callers loudly.
   */
  public async AssertCanFinalizeForm(
    formId: string,
    provider: DatabaseProviderBase,
    contextUser: UserInfo,
  ): Promise<{ FormID: string; OwnerUserID: string | null; FinalizeActionID: string | null }> {
    const rv = new RunView(provider);
    const res = await rv.RunView<{
      ID: string;
      OwnerUserID: string | null;
      FinalizeActionID: string | null;
    }>(
      {
        EntityName: FORMS_ENTITY.Form,
        ExtraFilter: `ID = ${quoteSqlString(formId)}`,
        Fields: ['ID', 'OwnerUserID', 'FinalizeActionID'],
        MaxRows: 1,
        ResultType: 'simple',
      },
      contextUser,
    );
    if (!res.Success || res.Results.length === 0) {
      throw new FinalizeFormError(
        'UNAUTHORIZED_FINALIZE',
        `Form '${formId}' not found or inaccessible to caller.`,
      );
    }
    const form = res.Results[0];
    if (!isUserFormOrganizer(form.OwnerUserID, contextUser)) {
      throw new FinalizeFormError(
        'UNAUTHORIZED_FINALIZE',
        `Caller '${contextUser.Email ?? contextUser.ID}' is not the owner or administrator of Form '${formId}'.`,
      );
    }
    return {
      FormID: form.ID,
      OwnerUserID: form.OwnerUserID,
      FinalizeActionID: form.FinalizeActionID ?? null,
    };
  }

  /**
   * Server-enforced poll tally reader: loads the Form + TimePoll question + `Complete` `Origin='Human'`
   * answers from the database, derives `IsOrganizer` strictly on the server (never from a caller flag),
   * and strips voter identities & counts whenever `HideOtherVotes = true` for non-organizers.
   */
  public async GetTimePollTallyForUser(input: {
    FormID: string;
    QuestionID: string;
    Provider: DatabaseProviderBase;
    ContextUser: UserInfo;
  }): Promise<TimePollTallyResult> {
    const rv = new RunView(input.Provider);
    const [formRes, questionRes, responsesRes] = await rv.RunViews([
      {
        EntityName: FORMS_ENTITY.Form,
        ExtraFilter: `ID = ${quoteSqlString(input.FormID)}`,
        Fields: ['ID', 'OwnerUserID'],
        MaxRows: 1,
        ResultType: 'simple',
      },
      {
        EntityName: FORMS_ENTITY.FormQuestion,
        ExtraFilter: `ID = ${quoteSqlString(input.QuestionID)} AND FormID = ${quoteSqlString(input.FormID)}`,
        Fields: ['ID', 'QuestionType', 'Settings'],
        MaxRows: 1,
        ResultType: 'simple',
      },
      {
        EntityName: FORMS_ENTITY.FormResponse,
        ExtraFilter: `FormID = ${quoteSqlString(input.FormID)} AND Status = 'Complete' AND Origin = 'Human'`,
        Fields: ['ID', 'SubmittedAt'],
        IgnoreMaxRows: true,
        ResultType: 'simple',
      },
    ], input.ContextUser);

    const formRow = (formRes.Results as Array<{ ID: string; OwnerUserID: string | null }>)[0];
    const qRow = (questionRes.Results as Array<{ ID: string; QuestionType: string; Settings: string | null }>)[0];
    if (!formRow || !qRow || qRow.QuestionType !== 'TimePoll') {
      throw new Error(`TimePoll question '${input.QuestionID}' not found on Form '${input.FormID}'.`);
    }

    let rawSettings: Record<string, unknown> = {};
    if (qRow.Settings) {
      try {
        rawSettings = JSON.parse(qRow.Settings) as Record<string, unknown>;
      } catch {
        rawSettings = {};
      }
    }
    const config = NormalizeTimePollQuestionSettings(rawSettings);
    if (!config) {
      throw new Error(`TimePoll question '${input.QuestionID}' has no configured candidate slots.`);
    }

    const isOrganizer = isUserFormOrganizer(formRow.OwnerUserID, input.ContextUser);
    const responseRows = (responsesRes.Results as Array<{ ID: string; SubmittedAt?: string | null }>) ?? [];
    if (responseRows.length === 0) {
      return AggregateTimePollTally(config, [], { IsOrganizer: isOrganizer });
    }

    const idList = responseRows.map((r) => quoteSqlString(r.ID)).join(', ');
    const ansRes = await rv.RunView<{ ResponseID: string; JSONValue: string | null }>(
      {
        EntityName: FORMS_ENTITY.FormResponseAnswer,
        ExtraFilter: `QuestionID = ${quoteSqlString(input.QuestionID)} AND ResponseID IN (${idList})`,
        Fields: ['ResponseID', 'JSONValue'],
        IgnoreMaxRows: true,
        ResultType: 'simple',
      },
      input.ContextUser,
    );

    const ballots: TimePollBallot[] = [];
    for (const ans of ansRes.Results ?? []) {
      if (!ans.JSONValue) continue;
      try {
        const parsed = JSON.parse(ans.JSONValue) as unknown;
        const ballot = ParseTimePollAnswerToBallot(parsed, config.OrganizerTimeZone);
        if (ballot) {
          ballots.push({
            RespondentID: ans.ResponseID,
            RespondentLabel: isOrganizer
              ? `Respondent ${createHash('sha256').update(ans.ResponseID).digest('hex').slice(0, 6)}`
              : null,
            RespondentTimeZone: ballot.RespondentTimeZone,
            Votes: ballot.Votes,
          });
        }
      } catch {
        // Ignore malformed legacy answer JSON
      }
    }

    return AggregateTimePollTally(config, ballots, { IsOrganizer: isOrganizer });
  }

  /**
   * Returns per-slot tallies strictly enforcing server-side `HideOtherVotes = true` for
   * non-organizer viewers.
   */
  public GetPollTallyForViewer(input: {
    Config: TimePollQuestionConfig;
    Ballots: ReadonlyArray<TimePollBallot>;
    IsOrganizer: boolean;
  }): TimePollTallyResult {
    return AggregateTimePollTally(input.Config, input.Ballots, {
      IsOrganizer: input.IsOrganizer,
    });
  }

  /**
   * Guards `Partial` autosaves: strips any `TimePoll` answers and private calendar overlay keys
   * so client-local calendar state or draft ballots never persist before explicit Submit.
   */
  public SanitizePartialAutosavePayload<T extends Record<string, unknown>>(
    answers: T,
    questionTypesById: ReadonlyMap<string, string>,
  ): Record<string, unknown> {
    return StripTimePollFromPartialAutosave(answers, questionTypesById);
  }

  /**
   * Validates a `TimePoll` ballot on explicit Submit (`Origin = 'Human'` or `'Simulated'`),
   * refusing any private calendar overlay keys and enforcing `AllowIfNeeded` & `MaxVotesPerSlot`.
   */
  public ValidateSubmitBallot(input: {
    RawBallot: unknown;
    Config: TimePollQuestionConfig;
    ExistingYesCountsBySlot: Readonly<Record<string, number>>;
  }): { Valid: boolean; Ballot: TimePollBallot | null; Errors: string[] } {
    return ValidateAndSanitizeTimePollBallot(
      input.RawBallot,
      input.Config,
      input.ExistingYesCountsBySlot,
    );
  }

  /**
   * Generic Form-Level Finalize Lifecycle Hook (`OnFinalize`).
   * - Atomically locks the form in `InProgress` state against double-finalization.
   * - Retrying a `Finalized` form with the exact same `IdempotencyKey` and `WinningSlotID`
   *   returns `AlreadyFinalizedIdempotent` without re-firing calendar events or emails.
   * - A `Failed` run is NEVER reported as `AlreadyFinalizedIdempotent` and can be safely retried.
   * - An `InProgress` run rejects concurrent callers with `FINALIZE_IN_PROGRESS`.
   * - If `TryAcquireLock` returns `{ Acquired: false, Existing: null }`, fails closed with
   *   `FINALIZE_LOCK_ACQUIRE_FAILED` (never falls through!).
   */
  /**
   * Loads and dispatches all active `Trigger = 'OnFinalize'` `FormAutomation` action steps (plus
   * `Form.FinalizeActionID` when configured and not already in the list), ordered by `DisplayOrder`.
   * Respects `ContinueOnError` and skips any self-referential action IDs passed in `ExcludeActionIDs`.
   */
  /**
   * Loads active `Trigger = 'OnFinalize'` `FormAutomation` action steps for a form (quoting the
   * reserved T-SQL keyword `Trigger` dialect-aware via `QuoteIdentifier`).
   */
  public async LoadActiveOnFinalizeAutomations(input: {
    FormID: string;
    FinalizeActionID?: string | null;
    ExcludeActionIDs?: ReadonlyArray<string>;
    Provider: DatabaseProviderBase;
    ContextUser: UserInfo;
  }): Promise<Array<{ ActionID: string; Name: string; ContinueOnError: boolean }>> {
    const rv = new RunView(input.Provider);
    const triggerCol =
      typeof input.Provider.QuoteIdentifier === 'function'
        ? input.Provider.QuoteIdentifier('Trigger')
        : '[Trigger]';
    const res = await rv.RunView<{
      ID: string;
      Name: string;
      TargetType: string;
      ActionID: string | null;
      DisplayOrder: number;
      ContinueOnError: boolean;
    }>(
      {
        EntityName: FORMS_ENTITY.FormAutomation,
        ExtraFilter: `FormID = ${quoteSqlString(input.FormID)} AND ${triggerCol} = 'OnFinalize' AND IsActive = 1`,
        Fields: ['ID', 'Name', 'TargetType', 'ActionID', 'DisplayOrder', 'ContinueOnError'],
        OrderBy: 'DisplayOrder ASC',
        ResultType: 'simple',
      },
      input.ContextUser,
    );
    if (!res.Success) {
      throw new FinalizeFormError(
        'FINALIZE_DISPATCH_FAILED',
        `Could not load OnFinalize automations for Form '${input.FormID}': ${res.ErrorMessage ?? 'query failed'}`,
      );
    }

    const excluded = new Set((input.ExcludeActionIDs ?? []).map((id) => id.toLowerCase()));
    const steps: Array<{ ActionID: string; Name: string; ContinueOnError: boolean }> = [];
    const seenActionIds = new Set<string>();

    for (const row of res.Results ?? []) {
      if (row.TargetType !== 'Action' || !row.ActionID) continue;
      const key = row.ActionID.toLowerCase();
      if (excluded.has(key) || seenActionIds.has(key)) continue;
      seenActionIds.add(key);
      steps.push({ ActionID: row.ActionID, Name: row.Name, ContinueOnError: row.ContinueOnError !== false });
    }
    if (input.FinalizeActionID) {
      const key = input.FinalizeActionID.toLowerCase();
      if (!excluded.has(key) && !seenActionIds.has(key)) {
        steps.push({ ActionID: input.FinalizeActionID, Name: 'Form Finalize Action', ContinueOnError: false });
      }
    }
    return steps;
  }

  public async DispatchConfiguredOnFinalizeAutomations(input: {
    FormID: string;
    WinningSlotID: string | null;
    Payload: Record<string, unknown>;
    FinalizeActionID?: string | null;
    ExcludeActionIDs?: ReadonlyArray<string>;
    Provider: DatabaseProviderBase;
    ContextUser: UserInfo;
    ExecuteAction: (step: OnFinalizeActionStepInput) => Promise<{ Success: boolean; Message?: string }>;
    OnStepSucceeded?: (actionId: string) => Promise<void>;
  }): Promise<{ ExecutedCount: number; FailedSteps: string[] }> {
    const steps = await this.LoadActiveOnFinalizeAutomations({
      FormID: input.FormID,
      FinalizeActionID: input.FinalizeActionID,
      ExcludeActionIDs: input.ExcludeActionIDs,
      Provider: input.Provider,
      ContextUser: input.ContextUser,
    });

    let executedCount = 0;
    const failedSteps: string[] = [];
    for (const step of steps) {
      const out = await input.ExecuteAction({
        ActionID: step.ActionID,
        StepName: step.Name,
        FormID: input.FormID,
        WinningSlotID: input.WinningSlotID,
        Payload: input.Payload,
        ContextUser: input.ContextUser,
      });
      executedCount += 1;
      if (out.Success) {
        if (input.OnStepSucceeded) {
          await input.OnStepSucceeded(step.ActionID);
        }
      } else {
        failedSteps.push(`${step.Name}: ${out.Message ?? 'failed'}`);
        if (!step.ContinueOnError) {
          throw new FinalizeFormError(
            'FINALIZE_DISPATCH_FAILED',
            `OnFinalize step '${step.Name}' failed: ${out.Message ?? 'action returned failure'}`,
          );
        }
      }
    }
    return { ExecutedCount: executedCount, FailedSteps: failedSteps };
  }

  public async FinalizeForm(
    input: {
      FormID: string;
      IdempotencyKey: string;
      WinningSlotID: string | null;
      Payload?: Record<string, unknown>;
      /** Optional canonical dispatch snapshot enforced on every retry, lock-only recovery, and finalized replay. */
      DispatchSnapshot?: FormFinalizeDispatchSnapshot | null;
      /** When true, finalized replays MUST have achieved `'Dispatched'` delivery status when recipients exist. */
      RequireDispatchedReplay?: boolean;
      RunOnFinalizeHook?: boolean;
      InProgressLeaseMs?: number;
      LockStore: IFormFinalizeLockStore;
      Dispatcher?: IFormOnFinalizeDispatcher | null;
    },
    contextUser: UserInfo,
  ): Promise<FinalizeFormResult> {
    if (!input.IdempotencyKey || !input.IdempotencyKey.trim()) {
      throw new FinalizeFormError('INVALID_PARAMETERS', 'FinalizeForm requires a non-empty IdempotencyKey.');
    }

    const nowUtc = new Date().toISOString();
    const payloadJson = JSON.stringify(input.Payload ?? {});
    const lockRecord: FormFinalizeLockRecord = {
      FormID: input.FormID,
      IdempotencyKey: input.IdempotencyKey.trim(),
      Status: 'InProgress',
      FinalizedAtUtc: nowUtc,
      FinalizedByUserID: String(contextUser.ID ?? ''),
      WinningSlotID: input.WinningSlotID,
      PayloadJSON: payloadJson,
      CalendarEventID: null,
      DispatchedInviteCount: 0,
    };

    const claim = await input.LockStore.TryAcquireLock(lockRecord, input.InProgressLeaseMs);
    if (!claim.Acquired) {
      if (!claim.Existing) {
        throw new FinalizeFormError(
          'FINALIZE_LOCK_ACQUIRE_FAILED',
          `Failed to acquire finalization lock for Form '${input.FormID}' and no existing finalize state was found.`,
        );
      }
      if (claim.Existing.Status === 'InProgress') {
        throw new FinalizeFormError(
          'FINALIZE_IN_PROGRESS',
          `Form '${input.FormID}' finalization is currently in progress; retry once the active request completes.`,
        );
      }
      if (claim.Existing.Status === 'Finalized') {
        const sameKey = claim.Existing.IdempotencyKey === lockRecord.IdempotencyKey;
        const sameSlot =
          claim.Existing.WinningSlotID === input.WinningSlotID ||
          (claim.Existing.WinningSlotID !== null &&
            input.WinningSlotID !== null &&
            UUIDsEqual(claim.Existing.WinningSlotID, input.WinningSlotID));

        if (sameKey && sameSlot) {
          const existingCp = parseCheckpointFromPayload(
            claim.Existing.PayloadJSON,
            claim.Existing.CalendarEventID ?? null,
            claim.Existing.DispatchedInviteCount ?? 0,
          );
          if (existingCp.DispatchSnapshot && input.DispatchSnapshot) {
            AssertDispatchSnapshotsCompatible(
              input.FormID,
              existingCp.DispatchSnapshot,
              input.DispatchSnapshot,
              claim.Existing.CalendarEventID ?? null,
            );
          }
          const persistedDeliveryStatus = existingCp.DispatchSnapshot?.InviteDeliveryStatus ?? null;
          if (
            input.RequireDispatchedReplay &&
            (input.DispatchSnapshot?.AttendeeCount ?? 0) > 0 &&
            (persistedDeliveryStatus !== 'Dispatched' || existingCp.LegacyUnattributedInvites === true)
          ) {
            throw new FinalizeFormError(
              'ALREADY_FINALIZED_CONFLICT',
              `Form '${input.FormID}' was previously finalized with delivery status '${persistedDeliveryStatus ?? 'Unknown'}'${existingCp.LegacyUnattributedInvites ? ' (legacy unattributed deliveries)' : ''}, which does not satisfy RequireInviteDispatch=true.`,
            );
          }
          if (input.LockStore.EnsureFormFinalizedStamped) {
            await input.LockStore.EnsureFormFinalizedStamped(input.FormID, {
              WinningSlotID: claim.Existing.WinningSlotID,
              CalendarEventID: claim.Existing.CalendarEventID,
              DispatchedInviteCount: claim.Existing.DispatchedInviteCount,
              InviteDeliveryStatus: persistedDeliveryStatus,
              FinalizedAtUtc: claim.Existing.FinalizedAtUtc,
              FinalizedByUserID: claim.Existing.FinalizedByUserID,
            });
          }
          return {
            FormID: input.FormID,
            Status: 'AlreadyFinalizedIdempotent',
            WinningSlotID: claim.Existing.WinningSlotID,
            FinalizedAtUtc: claim.Existing.FinalizedAtUtc,
            HookExecuted: false,
            CalendarEventID: claim.Existing.CalendarEventID,
            DispatchedInviteCount: claim.Existing.DispatchedInviteCount,
            InviteDeliveryStatus: persistedDeliveryStatus,
          };
        }
        throw new FinalizeFormError(
          'ALREADY_FINALIZED_CONFLICT',
          `Form '${input.FormID}' was already finalized at ${claim.Existing.FinalizedAtUtc} (winning slot: '${claim.Existing.WinningSlotID ?? 'none'}'); double-finalization is refused.`,
        );
      }
      throw new FinalizeFormError(
        'FINALIZE_LOCK_ACQUIRE_FAILED',
        `Could not reclaim prior failed finalize run for Form '${input.FormID}'.`,
      );
    }

    const leaseToken = claim.LeaseToken;
    const shouldRunHook = input.RunOnFinalizeHook !== false && input.Dispatcher != null;
    const checkpoint: FormFinalizePartialCheckpoint = claim.PriorCheckpoint
      ? {
          CalendarEventID: claim.PriorCheckpoint.CalendarEventID,
          CalendarCreationAttempted:
            claim.PriorCheckpoint.CalendarCreationAttempted ?? Boolean(claim.PriorCheckpoint.CalendarEventID),
          CalendarBridgeCompleted:
            claim.PriorCheckpoint.CalendarBridgeCompleted ?? Boolean(claim.PriorCheckpoint.CalendarEventID),
          InvitesDispatched: claim.PriorCheckpoint.InvitesDispatched,
          DispatchedInviteCount: claim.PriorCheckpoint.DispatchedInviteCount,
          InviteDeliveryAttempted: claim.PriorCheckpoint.InviteDeliveryAttempted ?? false,
          InviteDeliveryUncertain: claim.PriorCheckpoint.InviteDeliveryUncertain ?? false,
          UnattributedInviteCount: claim.PriorCheckpoint.UnattributedInviteCount ?? 0,
          LegacyUnattributedInvites: claim.PriorCheckpoint.LegacyUnattributedInvites === true,
          DeliveredRecipientHashes: [...(claim.PriorCheckpoint.DeliveredRecipientHashes ?? [])],
          DigestSalt: claim.PriorCheckpoint.DigestSalt ?? null,
          EffectiveIdempotencyKey: claim.PriorCheckpoint.EffectiveIdempotencyKey ?? lockRecord.IdempotencyKey,
          PendingAutomationActionID: claim.PriorCheckpoint.PendingAutomationActionID ?? null,
          CompletedAutomationActionIDs: [...claim.PriorCheckpoint.CompletedAutomationActionIDs],
          DispatchSnapshot: claim.PriorCheckpoint.DispatchSnapshot
            ? { ...claim.PriorCheckpoint.DispatchSnapshot }
            : null,
        }
      : emptyCheckpoint(claim.PriorCalendarEventID ?? null);
    let calendarEventId: string | null = checkpoint.CalendarEventID;
    let dispatchedInviteCount = checkpoint.DispatchedInviteCount;
    let inviteDeliveryStatus: string | null = checkpoint.DispatchSnapshot?.InviteDeliveryStatus ?? null;

    const persistCheckpoint = async (next: FormFinalizePartialCheckpoint): Promise<void> => {
      checkpoint.CalendarEventID = next.CalendarEventID;
      checkpoint.CalendarCreationAttempted =
        next.CalendarCreationAttempted ?? checkpoint.CalendarCreationAttempted ?? Boolean(next.CalendarEventID);
      checkpoint.CalendarBridgeCompleted = next.CalendarBridgeCompleted ?? Boolean(next.CalendarEventID);
      checkpoint.InvitesDispatched = next.InvitesDispatched;
      checkpoint.DispatchedInviteCount = next.DispatchedInviteCount;
      checkpoint.InviteDeliveryAttempted = next.InviteDeliveryAttempted ?? checkpoint.InviteDeliveryAttempted ?? false;
      checkpoint.InviteDeliveryUncertain = next.InviteDeliveryUncertain ?? checkpoint.InviteDeliveryUncertain ?? false;
      checkpoint.UnattributedInviteCount = next.UnattributedInviteCount ?? checkpoint.UnattributedInviteCount ?? 0;
      checkpoint.LegacyUnattributedInvites =
        checkpoint.LegacyUnattributedInvites === true || next.LegacyUnattributedInvites === true;
      checkpoint.DeliveredRecipientHashes = [
        ...(next.DeliveredRecipientHashes ?? checkpoint.DeliveredRecipientHashes ?? []),
      ];
      checkpoint.DigestSalt = next.DigestSalt ?? checkpoint.DigestSalt ?? null;
      checkpoint.EffectiveIdempotencyKey = next.EffectiveIdempotencyKey ?? checkpoint.EffectiveIdempotencyKey ?? lockRecord.IdempotencyKey;
      checkpoint.PendingAutomationActionID =
        next.PendingAutomationActionID !== undefined
          ? next.PendingAutomationActionID
          : (checkpoint.PendingAutomationActionID ?? null);
      checkpoint.CompletedAutomationActionIDs = [...next.CompletedAutomationActionIDs];
      if (next.DispatchSnapshot !== undefined) {
        checkpoint.DispatchSnapshot = next.DispatchSnapshot ? { ...next.DispatchSnapshot } : null;
      }
      calendarEventId = checkpoint.CalendarEventID;
      dispatchedInviteCount = checkpoint.DispatchedInviteCount;
      if (input.LockStore.SavePartialOutcome) {
        await input.LockStore.SavePartialOutcome(
          input.FormID,
          {
            ...checkpoint,
            DeliveredRecipientHashes: [...(checkpoint.DeliveredRecipientHashes ?? [])],
            CompletedAutomationActionIDs: [...checkpoint.CompletedAutomationActionIDs],
            DispatchSnapshot: checkpoint.DispatchSnapshot ? { ...checkpoint.DispatchSnapshot } : null,
          },
          leaseToken,
        );
      }
    };

    try {
      // Enforce dispatch-payload immutability BEFORE every completion path, including AllowLockOnly retries!
      if (checkpointHasCommittedSideEffects(checkpoint) && checkpoint.DispatchSnapshot && input.DispatchSnapshot) {
        AssertDispatchSnapshotsCompatible(
          input.FormID,
          checkpoint.DispatchSnapshot,
          input.DispatchSnapshot,
          checkpoint.CalendarEventID,
        );
      }

      // H5-04: Block EVERY completion path (including AllowLockOnly / no-hook retries) while any uncertain delivery
      // or pending automation step remains unresolved!
      if (checkpoint.InviteDeliveryUncertain) {
        throw new FinalizeFormError(
          'FINALIZE_DISPATCH_FAILED',
          `Prior invite dispatch for Form '${input.FormID}' did not durably commit its delivery outcome; refusing to finalize or resend until reconciled.`,
        );
      }
      if (checkpoint.PendingAutomationActionID) {
        throw new FinalizeFormError(
          'FINALIZE_DISPATCH_FAILED',
          `OnFinalize automation action '${checkpoint.PendingAutomationActionID}' has an unresolved execution outcome; refusing to finalize or re-run until reconciled.`,
        );
      }

      // H9-01: Refuse RequireInviteDispatch=true immediately on legacy unattributed checkpoints before
      // any calendar processing or lock-only completion can stamp the current request's roster!
      if (
        input.RequireDispatchedReplay &&
        (input.DispatchSnapshot?.AttendeeCount ?? 0) > 0 &&
        checkpoint.LegacyUnattributedInvites === true
      ) {
        throw new FinalizeFormError(
          'FINALIZE_DISPATCH_FAILED',
          `Prior invite dispatch for Form '${input.FormID}' recorded legacy unattributed deliveries without per-recipient attribution or a bound roster; cannot satisfy RequireInviteDispatch=true without reconciliation.`,
        );
      }

      // H4-05 & H5-01: Never allow a lock-only (no-hook) retry to finalize a poll that already initiated or created a calendar event!
      if (!shouldRunHook && (checkpoint.CalendarEventID || checkpoint.CalendarCreationAttempted)) {
        throw new FinalizeFormError(
          'ALREADY_FINALIZED_CONFLICT',
          `Form '${input.FormID}' already initiated calendar creation (event: ${checkpoint.CalendarEventID ?? 'pending'}, ` +
            `reconciled=${String(checkpoint.CalendarBridgeCompleted !== false)}); retry with AllowLockOnly=false to complete verification/reconciliation instead of locking it incomplete.`,
        );
      }

      const hadPriorCommittedEffects = HasCommittedFinalizeEffects(checkpoint);
      const hasRealLeaseVerifier = typeof input.LockStore.VerifyLeaseHeld === 'function';

      if (shouldRunHook && input.Dispatcher) {
        const dispatchOutcome = await input.Dispatcher.DispatchOnFinalize({
          FormID: input.FormID,
          WinningSlotID: input.WinningSlotID,
          Payload: input.Payload ?? {},
          ExistingCalendarEventID: checkpoint.CalendarEventID,
          PriorCheckpoint: {
            ...checkpoint,
            DeliveredRecipientHashes: [...(checkpoint.DeliveredRecipientHashes ?? [])],
            CompletedAutomationActionIDs: [...checkpoint.CompletedAutomationActionIDs],
            DispatchSnapshot: checkpoint.DispatchSnapshot ? { ...checkpoint.DispatchSnapshot } : null,
          },
          SavePartialCalendarEvent: async (evId: string) => {
            await persistCheckpoint({ ...checkpoint, CalendarEventID: evId });
          },
          SaveCheckpoint: persistCheckpoint,
          // H9-05: Only supply AssertLeaseHeld when the lock store actually implements VerifyLeaseHeld (never a no-op stub!).
          ...(hasRealLeaseVerifier
            ? {
                AssertLeaseHeld: async () => {
                  await input.LockStore.VerifyLeaseHeld!(input.FormID, leaseToken);
                },
              }
            : {}),
          ContextUser: contextUser,
        });
        calendarEventId = dispatchOutcome.CalendarEventID;
        dispatchedInviteCount = dispatchOutcome.DispatchedInviteCount;
        inviteDeliveryStatus = dispatchOutcome.InviteDeliveryStatus ?? inviteDeliveryStatus;
        // M8-02: Propagate replaced DispatchSnapshot when a dispatcher recovered from a zero-effect failure
        // without calling SaveCheckpoint (e.g. lock-only recovery with an unavailable continuable automation).
        if (dispatchOutcome.DispatchSnapshot) {
          checkpoint.DispatchSnapshot = { ...dispatchOutcome.DispatchSnapshot };
        } else if (!hadPriorCommittedEffects && input.DispatchSnapshot && !HasCommittedFinalizeEffects(checkpoint)) {
          checkpoint.DispatchSnapshot = { ...input.DispatchSnapshot };
        }
      } else if (input.DispatchSnapshot) {
        // M7-01: When the prior failed attempt had ZERO committed effects, replace the stale DispatchSnapshot
        // with the corrected lock-only snapshot so identical replays never fail with ALREADY_FINALIZED_CONFLICT!
        if (HasCommittedFinalizeEffects(checkpoint) && checkpoint.DispatchSnapshot) {
          AssertDispatchSnapshotsCompatible(
            input.FormID,
            checkpoint.DispatchSnapshot,
            input.DispatchSnapshot,
            checkpoint.CalendarEventID,
          );
        } else if (!checkpoint.LegacyUnattributedInvites) {
          checkpoint.DispatchSnapshot = { ...input.DispatchSnapshot };
        }
        // M6-01 & H9-01: Preserve durable delivery evidence on lock-only recovery, while NEVER reporting
        // 'Dispatched' for legacy unattributed checkpoints lacking a bound roster!
        if (checkpoint.LegacyUnattributedInvites) {
          inviteDeliveryStatus = 'Unknown';
        } else if (dispatchedInviteCount > 0) {
          const totalAttendees =
            checkpoint.DispatchSnapshot?.AttendeeCount || input.DispatchSnapshot.AttendeeCount;
          inviteDeliveryStatus =
            totalAttendees > 0 && dispatchedInviteCount < totalAttendees ? 'PartiallyDispatched' : 'Dispatched';
        } else {
          inviteDeliveryStatus =
            NormalizeTimePollInviteDeliveryStatus(checkpoint.DispatchSnapshot?.InviteDeliveryStatus) ??
            inviteDeliveryStatus;
        }
      }

      const finalSnapshot: FormFinalizeDispatchSnapshot | null =
        checkpoint.DispatchSnapshot || input.DispatchSnapshot
          ? {
              ...(checkpoint.DispatchSnapshot ?? input.DispatchSnapshot!),
              InviteDeliveryStatus: checkpoint.LegacyUnattributedInvites
                ? 'Unknown'
                : (NormalizeTimePollInviteDeliveryStatus(inviteDeliveryStatus) ??
                  NormalizeTimePollInviteDeliveryStatus(checkpoint.DispatchSnapshot?.InviteDeliveryStatus) ??
                  NormalizeTimePollInviteDeliveryStatus(input.DispatchSnapshot?.InviteDeliveryStatus) ??
                  null),
            }
          : null;

      await input.LockStore.MarkFinalized(input.FormID, {
        CalendarEventID: calendarEventId,
        DispatchedInviteCount: dispatchedInviteCount,
        FinalizedAtUtc: nowUtc,
        FinalizedByUserID: lockRecord.FinalizedByUserID,
        PayloadJSON: mergeCheckpointIntoPayload(payloadJson, {
          ...checkpoint,
          CalendarEventID: calendarEventId,
          DispatchedInviteCount: dispatchedInviteCount,
          DispatchSnapshot: finalSnapshot,
        }),
        LeaseToken: leaseToken,
      });
    } catch (error) {
      const rawMsg = error instanceof Error ? error.message : String(error);
      const safeMsg = RedactEmailsFromDiagnosticText(rawMsg);
      try {
        await input.LockStore.MarkFailed(input.FormID, safeMsg, leaseToken);
      } catch {
        // Preserve original dispatch/lease error rather than masking it with MarkFailed failure
      }
      // M9-04: Always construct a fresh sanitized FinalizeFormError at the engine boundary so nested
      // provider diagnostics (`cause`, `detail`, etc.) can never escape!
      if (error instanceof FinalizeFormError) {
        throw new FinalizeFormError(error.Code, safeMsg);
      }
      throw new FinalizeFormError(
        'FINALIZE_DISPATCH_FAILED',
        `Finalize dispatch failed for Form '${input.FormID}': ${safeMsg}`,
      );
    }

    return {
      FormID: input.FormID,
      Status: 'Finalized',
      WinningSlotID: input.WinningSlotID,
      FinalizedAtUtc: nowUtc,
      HookExecuted: shouldRunHook,
      CalendarEventID: calendarEventId,
      DispatchedInviteCount: dispatchedInviteCount,
      InviteDeliveryStatus: inviteDeliveryStatus,
    };
  }
}
