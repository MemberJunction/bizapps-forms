/**
 * Form-Level Finalize Action: **Forms: Finalize TimePoll** (`OnFinalize` lifecycle hook).
 *
 * Production invariants:
 * 1. Verifies caller authorization (`FormTimePollEngine.AssertCanFinalizeForm`) and, when a
 *    persisted `TimePoll` question definition is present, verifies `WinningSlotID` / `StartUtc` /
 *    `EndUtc` match a configured candidate slot.
 * 2. Defaults to `DatabaseFormFinalizeLockStore` (`MJ_BizApps_Forms: Form Finalize Runs` with
 *    `UQ_FormFinalizeRun_FormID` + lease ownership tokens) so double-finalization prevention and
 *    stale-worker fencing survive restarts and multi-replica deployments.
 * 3. Validates email addresses independently of calendar bridge configuration, checks
 *    `RequireInviteDispatch=true` BEFORE generic bridge errors, rejects impossible `SentCount`
 *    values, tracks per-recipient SHA-256 delivery hashes to prevent duplicate invites on partial
 *    retries, and enforces required-delivery policies across retries and finalized replays.
 * 4. Binds `ExpectedMeetingID` + `OnMeetingPersisted` mid-flight checkpointing, verifies
 *    checkpointed meetings (failing closed if the calendar bridge is removed or meeting cancelled),
 *    persists zero raw voter emails in `PayloadJSON`, and propagates `Provider` into nested actions.
 */
import { ActionEngineServer, BaseAction } from '@memberjunction/actions';
import { ActionParam, type ActionResultSimple, type RunActionParams } from '@memberjunction/actions-base';
import { RunView, type DatabaseProviderBase, type UserInfo } from '@memberjunction/core';
import { NormalizeUUID, RegisterClass, UUIDsEqual } from '@memberjunction/global';
import {
  NormalizeTimePollQuestionSettings,
  quoteSqlString,
} from '@mj-biz-apps/forms-entities';
import {
  AssertDispatchSnapshotsCompatible,
  ComputeTimePollAttendeeEmailsHash,
  ComputeTimePollSingleEmailHash,
  DatabaseFormFinalizeLockStore,
  FORMS_ENTITY,
  FinalizeFormError,
  FormTimePollEngine,
  HasCommittedFinalizeEffects,
  NormalizeTimePollInviteDeliveryStatus,
  RedactEmailsFromDiagnosticText,
  resolveActionProvider,
  type ActionDataProvider,
  type FormFinalizeDispatchSnapshot,
  type FormFinalizePartialCheckpoint,
  type IFormFinalizeLockStore,
} from '@mj-biz-apps/forms-core-entities-server';
import { getStringParam, setOutputParam } from '../shared/action-params';

// M9-05: Align validation with RFC domain rules (no apostrophes in domain part) and diagnostic redaction.
const SIMPLE_EMAIL_RE = /^[^\s@<>(),;:"\\]+@[^\s@<>(),;:"'\\]+\.[^\s@<>(),;:"'\\]+$/;
const MAX_EMAIL_LENGTH = 255;

/** Input passed to {@link ITimePollCalendarBridge.CreateFinalizedEvent}. */
export interface TimePollCalendarBridgeInput {
  FormID: string;
  Title: string;
  StartUtc: string;
  EndUtc: string;
  OrganizerTimeZone: string;
  AttendeeEmails: string[];
  /** Optional explicit data provider from the invoking action context. */
  Provider?: ActionDataProvider;
  /**
   * Optional checkpointed meeting ID from a prior partial attempt. When supplied, the bridge
   * MUST reconcile that exact meeting and fail closed if it was cancelled or deleted rather than
   * silently creating a replacement meeting.
   */
  ExpectedMeetingID?: string | null;
  /**
   * Optional mid-flight callback invoked immediately after the canonical meeting record commits
   * (before convergence/link/attendee writes) so the caller can checkpoint `CalendarEventID` and
   * dispatch snapshot durably before any downstream partial failure.
   */
  OnMeetingPersisted?: (meetingId: string) => Promise<void>;
  /**
   * Optional lease-ownership check invoked immediately before creating a new meeting record so a
   * worker whose finalize lease expired aborts before mutating Tasks state (H5-01, H6-01).
   */
  AssertLeaseValid?: () => Promise<void>;
  /**
   * True when a prior attempt initiated calendar creation without durably committing `CalendarEventID`
   * (prevents duplicate creation across in-flight saves, mixed-version hosts, and pre-Wave-1 hosts, H6-03, H7-01, H7-03).
   */
  PriorCreationAttempted?: boolean;
  /**
   * Explicit opt-in permitting a non-organizer caller (such as an administrator retrying a server-checkpointed
   * `ExpectedMeetingID`) to reconcile an existing correlated meeting belonging to a different organizer (H7-07).
   * Defaults to `false` (strict organizer ownership check).
   */
  AllowDifferentOrganizerReconcile?: boolean;
}

/** Calendar creation bridge (production defaults to MJ_BizApps_Tasks Meetings via forms-server; tests inject stub). */
export interface ITimePollCalendarBridge {
  /**
   * Declares that this bridge honors `PriorCreationAttempted` and safely reconciles/fails closed
   * when an earlier attempt had an ambiguous outcome instead of blindly creating a duplicate event (H8-04).
   * Legacy custom bridges omitting this flag fail closed on retries after ambiguous creation failures.
   */
  readonly SupportsUncertainCreationReconciliation?: boolean;
  /**
   * Creates or reconciles the finalized meeting. Bridges that positively confirm a failure occurred
   * BEFORE any meeting persistence may attach `confirmedNotCreated: true` on the thrown error so
   * the initial attempt's creation-intent marker can be safely cleared (H7-02).
   */
  CreateFinalizedEvent(
    input: TimePollCalendarBridgeInput,
    contextUser: UserInfo,
  ): Promise<{ CalendarEventID: string }>;
  /**
   * Optional verification hook invoked on retries when `CalendarEventID` is already checkpointed,
   * ensuring the meeting is still active and matches the finalized slot before sending invites or
   * running downstream automations.
   */
  VerifyFinalizedEvent?(
    input: TimePollCalendarBridgeInput & { CalendarEventID: string },
    contextUser: UserInfo,
  ): Promise<void>;
}

/** Confirmation/invite dispatch bridge for TimePoll voters. */
export interface ITimePollInviteBridge {
  /**
   * Dispatches voter invitations. Bridges that positively confirm the COMPLETE recipient batch was
   * rejected BEFORE any recipient was accepted may attach `confirmedNotSent: true` (or
   * `retryableBeforeAcceptance: true`) on the thrown error; free-text error strings are never
   * trusted as proof of zero delivery (H7-04).
   */
  SendFinalizedInvites(
    input: {
      FormID: string;
      Title: string;
      StartUtc: string;
      EndUtc: string;
      CalendarEventID: string | null;
      RecipientEmails: string[];
      /** Stable finalization idempotency key for recipient-level deduplication. */
      IdempotencyKey?: string;
    },
    contextUser: UserInfo,
  ): Promise<{
    SentCount: number;
    /** Optional per-recipient delivered addresses so partial failures retry only undelivered recipients. */
    DeliveredRecipientEmails?: string[];
  }>;
}

/** Canonical invite delivery outcome reported via `InviteDeliveryStatus` output param. */
export type TimePollInviteDeliveryStatus =
  | 'Dispatched'
  | 'PartiallyDispatched'
  | 'ZeroDeliveredByInviteBridge'
  | 'MeetingAttendeesRecordedNoEmailBridge'
  | 'SkippedLockOnly'
  | 'NoRecipients'
  | 'NotConfigured'
  | 'Unknown';

let calendarBridge: ITimePollCalendarBridge | null = null;
let calendarBridgeExplicitlySet = false;
let inviteBridge: ITimePollInviteBridge | null = null;
/** Optional override for unit tests; null in production so DatabaseFormFinalizeLockStore is used. */
let overrideFinalizeLockStore: IFormFinalizeLockStore | null = null;

export function setTimePollCalendarBridge(bridge: ITimePollCalendarBridge | null): void {
  calendarBridge = bridge;
  calendarBridgeExplicitlySet = true;
}

export function getTimePollCalendarBridge(): ITimePollCalendarBridge | null {
  return calendarBridge;
}

export function isTimePollCalendarBridgeOverridden(): boolean {
  return calendarBridgeExplicitlySet;
}

/**
 * Registers a default calendar bridge only when no explicit bridge (including explicit `null`)
 * has been configured via {@link setTimePollCalendarBridge}. Pass `{ force: true }` to replace
 * any existing bridge and clear the explicit override flag.
 */
export function registerDefaultTimePollCalendarBridge(
  bridge: ITimePollCalendarBridge,
  options?: { force?: boolean },
): boolean {
  if (!options?.force && (calendarBridgeExplicitlySet || calendarBridge !== null)) {
    return false;
  }
  calendarBridge = bridge;
  calendarBridgeExplicitlySet = false;
  return true;
}

export function setTimePollInviteBridge(bridge: ITimePollInviteBridge | null): void {
  inviteBridge = bridge;
}

export function setTimePollFinalizeLockStore(store: IFormFinalizeLockStore | null): void {
  overrideFinalizeLockStore = store;
}

function readAttendeeEmailsParam(
  params: RunActionParams,
): { ok: true; emails: string[] } | { ok: false; message: string } {
  const rawParam = params.Params?.find((p) => p.Name?.trim().toLowerCase() === 'attendeeemailsjson');
  if (!rawParam || rawParam.Value === undefined || rawParam.Value === null || rawParam.Value === '') {
    return { ok: true, emails: [] };
  }
  if (typeof rawParam.Value !== 'string') {
    return { ok: false, message: 'AttendeeEmailsJSON must be a JSON-encoded string array of email addresses.' };
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawParam.Value);
  } catch {
    return { ok: false, message: 'AttendeeEmailsJSON must be a valid JSON array of email addresses.' };
  }
  if (!Array.isArray(parsed)) {
    return { ok: false, message: 'AttendeeEmailsJSON must be a valid JSON array of email addresses.' };
  }
  const seen = new Set<string>();
  const emails: string[] = [];
  for (let idx = 0; idx < parsed.length; idx += 1) {
    const item: unknown = parsed[idx];
    if (typeof item !== 'string') {
      return { ok: false, message: 'AttendeeEmailsJSON must contain only string email addresses.' };
    }
    const normalized = item.trim().toLowerCase();
    if (normalized.length === 0) {
      continue;
    }
    if (normalized.length > MAX_EMAIL_LENGTH || !SIMPLE_EMAIL_RE.test(normalized)) {
      return {
        ok: false,
        message: `AttendeeEmailsJSON contains an invalid email address at index ${idx}.`,
      };
    }
    if (!seen.has(normalized)) {
      seen.add(normalized);
      emails.push(normalized);
    }
  }
  return { ok: true, emails };
}

/**
 * Validates submitted `WinningSlotID`, `StartUtc`, and `EndUtc` against the persisted `TimePoll`
 * question definition when one exists in the database provider (prevents stale/tampered clients
 * from creating a meeting at timestamps that do not match the configured winning candidate slot).
 */
async function validateSlotAgainstPersistedPoll(args: {
  formId: string;
  winningSlotId: string;
  startUtc: string;
  endUtc: string;
  provider: DatabaseProviderBase;
  contextUser: UserInfo;
}): Promise<{ ok: true } | { ok: false; message: string }> {
  const rv = new RunView(args.provider);
  const res = await rv.RunView<{ ID: string; QuestionType: string; Settings: string | null }>(
    {
      EntityName: FORMS_ENTITY.FormQuestion,
      ExtraFilter: `FormID = ${quoteSqlString(args.formId)} AND QuestionType = 'TimePoll'`,
      Fields: ['ID', 'QuestionType', 'Settings'],
      ResultType: 'simple',
      BypassCache: true,
    },
    args.contextUser,
  );
  if (!res.Success) {
    return {
      ok: false,
      message: `Could not verify TimePoll slot definition for Form '${args.formId}': ${res.ErrorMessage || 'query failed'}.`,
    };
  }
  const hasFormQuestionMetadata =
    typeof args.provider.EntityByName === 'function' &&
    Boolean(args.provider.EntityByName(FORMS_ENTITY.FormQuestion));
  const timePollQuestions = (res.Results ?? []).filter((q) => q.QuestionType === 'TimePoll');
  if (timePollQuestions.length === 0) {
    // M4-02: On real metadata-backed hosts, require a persisted TimePoll question definition.
    // Lightweight unit-test providers without FormQuestion metadata may skip slot cross-check.
    if (hasFormQuestionMetadata) {
      return {
        ok: false,
        message: `No persisted TimePoll question definition was found for Form '${args.formId}'; cannot verify slot '${args.winningSlotId}'.`,
      };
    }
    return { ok: true };
  }
  const reqStartMs = Date.parse(args.startUtc);
  const reqEndMs = Date.parse(args.endUtc);
  if (!Number.isFinite(reqStartMs) || !Number.isFinite(reqEndMs) || reqEndMs <= reqStartMs) {
    return { ok: false, message: 'StartUtc and EndUtc must be valid ISO timestamps with EndUtc strictly after StartUtc.' };
  }
  for (const question of timePollQuestions) {
    let parsedSettings: Record<string, unknown> | undefined;
    if (question.Settings) {
      try {
        const parsed: unknown = JSON.parse(question.Settings);
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          parsedSettings = parsed as Record<string, unknown>;
        }
      } catch {
        continue;
      }
    }
    const config = NormalizeTimePollQuestionSettings(parsedSettings);
    if (!config) {
      continue;
    }
    const matchedSlot = config.Slots.find((s) => s.SlotID === args.winningSlotId);
    if (!matchedSlot) {
      continue;
    }
    const slotStartMs = Date.parse(matchedSlot.StartUtc);
    const slotEndMs = Date.parse(matchedSlot.EndUtc);
    if (slotStartMs === reqStartMs && slotEndMs === reqEndMs) {
      return { ok: true };
    }
    return {
      ok: false,
      message: `Submitted StartUtc/EndUtc do not match configured candidate slot '${args.winningSlotId}' on Form '${args.formId}'.`,
    };
  }
  return {
    ok: false,
    message: `WinningSlotID '${args.winningSlotId}' was not found in the persisted TimePoll candidate slots for Form '${args.formId}'.`,
  };
}

function deriveInviteDeliveryStatus(args: {
  allowLockOnly: boolean;
  attendeeCount: number;
  inviteBridgeExecuted: boolean;
  dispatchedInviteCount: number;
  hasCalendarEvent: boolean;
  legacyUnattributedInvites?: boolean;
}): TimePollInviteDeliveryStatus {
  // H9-01: Legacy unattributed deliveries without a bound roster can never claim 'Dispatched'.
  if (args.legacyUnattributedInvites) {
    return 'Unknown';
  }
  // H5-04: Always honor durable cumulative delivery evidence first so removing an invite bridge
  // or changing dispatch flags can never report 0 invites / NoEmailBridge after invites already sent.
  if (args.dispatchedInviteCount > 0) {
    if (args.attendeeCount > 0 && args.dispatchedInviteCount < args.attendeeCount) {
      return 'PartiallyDispatched';
    }
    return 'Dispatched';
  }
  if (args.allowLockOnly) {
    return 'SkippedLockOnly';
  }
  if (args.attendeeCount === 0) {
    return 'NoRecipients';
  }
  if (args.inviteBridgeExecuted) {
    return 'ZeroDeliveredByInviteBridge';
  }
  return args.hasCalendarEvent ? 'MeetingAttendeesRecordedNoEmailBridge' : 'NotConfigured';
}

/**
 * Requires an explicit typed bridge-level guarantee (`confirmedNotSent: true` or
 * `retryableBeforeAcceptance: true`) that the COMPLETE recipient batch was rejected BEFORE any
 * message was accepted. Free-text message matching (e.g. `SMTP 421`) cannot establish that
 * earlier recipients in a batch were not already accepted (H7-04).
 */
function isConfirmedPreAcceptanceInviteRejection(err: unknown): boolean {
  if (!err || typeof err !== 'object') {
    return false;
  }
  const rec = err as { confirmedNotSent?: unknown; retryableBeforeAcceptance?: unknown };
  return rec.confirmedNotSent === true || rec.retryableBeforeAcceptance === true;
}

/**
 * Requires an explicit typed guarantee (`confirmedNotCreated: true`) that a calendar creation
 * attempt failed BEFORE committing any meeting row. Free-text errors (such as HTTP 502 or
 * transport exceptions) cannot prove that a remote/database write did not commit (H7-02).
 */
function isConfirmedPreCommitCalendarRejection(err: unknown): boolean {
  if (!err || typeof err !== 'object') {
    return false;
  }
  const rec = err as { confirmedNotCreated?: unknown };
  return rec.confirmedNotCreated === true;
}

function formatInviteSummary(status: TimePollInviteDeliveryStatus, count: number, attendeeCount: number): string {
  switch (status) {
    case 'MeetingAttendeesRecordedNoEmailBridge':
      return `email invites: 0 — no invite bridge configured (${attendeeCount} attendee(s) recorded on meeting)`;
    case 'ZeroDeliveredByInviteBridge':
      return `email invites: 0 of ${attendeeCount} delivered by invite bridge`;
    case 'PartiallyDispatched':
      return `email invites: ${count} of ${attendeeCount} delivered`;
    default:
      return `invites: ${count}`;
  }
}

@RegisterClass(BaseAction, 'Forms: Finalize TimePoll')
export class FinalizeTimePollAction extends BaseAction {
  protected async InternalRunAction(params: RunActionParams): Promise<ActionResultSimple> {
    const formId = getStringParam(params, 'FormID');
    const winningSlotId = getStringParam(params, 'WinningSlotID');
    const idempotencyKey = getStringParam(params, 'IdempotencyKey');
    const title = (getStringParam(params, 'EventTitle') || 'Scheduled Group Meeting').trim() || 'Scheduled Group Meeting';
    const startUtc = getStringParam(params, 'StartUtc')?.trim();
    const endUtc = getStringParam(params, 'EndUtc')?.trim();
    const organizerTimeZone = (getStringParam(params, 'OrganizerTimeZone') || 'UTC').trim() || 'UTC';
    const allowLockOnly = (getStringParam(params, 'AllowLockOnly') || '').toLowerCase() === 'true';
    const requireInviteDispatch = (getStringParam(params, 'RequireInviteDispatch') || '').toLowerCase() === 'true';

    if (!formId || !winningSlotId || !idempotencyKey || !startUtc || !endUtc) {
      return {
        Success: false,
        ResultCode: 'MISSING_PARAMETERS',
        Message: 'FormID, WinningSlotID, IdempotencyKey, StartUtc, and EndUtc are required.',
      };
    }

    if (allowLockOnly && requireInviteDispatch) {
      return {
        Success: false,
        ResultCode: 'INVALID_PARAMETERS',
        Message: 'AllowLockOnly=true and RequireInviteDispatch=true are mutually exclusive.',
      };
    }

    const parsedAttendees = readAttendeeEmailsParam(params);
    if (!parsedAttendees.ok) {
      return {
        Success: false,
        ResultCode: 'INVALID_PARAMETERS',
        Message: parsedAttendees.message,
      };
    }
    const attendeeEmails: readonly string[] = Object.freeze([...parsedAttendees.emails]);
    const formKeyContext = NormalizeUUID(formId);

    let lockStore: IFormFinalizeLockStore;
    let formFinalizeActionId: string | null = null;
    let dbProviderForAutomations: DatabaseProviderBase | null = null;
    if (overrideFinalizeLockStore) {
      lockStore = overrideFinalizeLockStore;
      if (params.Provider) {
        dbProviderForAutomations = params.Provider as DatabaseProviderBase;
        try {
          const auth = await FormTimePollEngine.Instance.AssertCanFinalizeForm(
            formId,
            dbProviderForAutomations,
            params.ContextUser,
          );
          formFinalizeActionId = auth.FinalizeActionID;
        } catch (authError) {
          return {
            Success: false,
            ResultCode: 'UNAUTHORIZED_FINALIZE',
            Message: RedactEmailsFromDiagnosticText(
              authError instanceof Error ? authError.message : String(authError),
            ),
          };
        }
      }
    } else {
      const provider = resolveActionProvider(params) as DatabaseProviderBase;
      dbProviderForAutomations = provider;
      try {
        const auth = await FormTimePollEngine.Instance.AssertCanFinalizeForm(formId, provider, params.ContextUser);
        formFinalizeActionId = auth.FinalizeActionID;
      } catch (authError) {
        return {
          Success: false,
          ResultCode: 'UNAUTHORIZED_FINALIZE',
          Message: RedactEmailsFromDiagnosticText(
            authError instanceof Error ? authError.message : String(authError),
          ),
        };
      }
      lockStore = new DatabaseFormFinalizeLockStore(provider, params.ContextUser);
    }

    if (dbProviderForAutomations) {
      const slotCheck = await validateSlotAgainstPersistedPoll({
        formId,
        winningSlotId,
        startUtc,
        endUtc,
        provider: dbProviderForAutomations,
        contextUser: params.ContextUser,
      });
      if (!slotCheck.ok) {
        return {
          Success: false,
          ResultCode: 'INVALID_PARAMETERS',
          Message: RedactEmailsFromDiagnosticText(slotCheck.message),
        };
      }
    }

    try {
      // L9-02: Compute roster digest INSIDE the action error boundary so missing required digest secret
      // returns a structured ActionResultSimple failure instead of rejecting Run()!
      const requestedDispatchSnapshot: FormFinalizeDispatchSnapshot = Object.freeze({
        Title: title,
        StartUtc: startUtc,
        EndUtc: endUtc,
        OrganizerTimeZone: organizerTimeZone,
        AttendeeCount: attendeeEmails.length,
        AttendeeEmailsHash: ComputeTimePollAttendeeEmailsHash(attendeeEmails, formKeyContext),
        InviteDeliveryStatus: allowLockOnly ? 'SkippedLockOnly' : null,
      });

      const selfExcludeIds = params.Action?.ID ? [params.Action.ID] : [];
      const configuredAutomations = dbProviderForAutomations
        ? await FormTimePollEngine.Instance.LoadActiveOnFinalizeAutomations({
            FormID: formId,
            FinalizeActionID: formFinalizeActionId,
            ExcludeActionIDs: selfExcludeIds,
            Provider: dbProviderForAutomations,
            ContextUser: params.ContextUser,
          })
        : [];
      const hasAnyAutomation = configuredAutomations.length > 0;
      const shouldRunDispatcher = !allowLockOnly || hasAnyAutomation;

      const result = await FormTimePollEngine.Instance.FinalizeForm(
        {
          FormID: formId,
          IdempotencyKey: idempotencyKey,
          WinningSlotID: winningSlotId,
          Payload: { Title: title, StartUtc: startUtc, EndUtc: endUtc, AttendeeCount: attendeeEmails.length },
          DispatchSnapshot: requestedDispatchSnapshot,
          RequireDispatchedReplay: requireInviteDispatch,
          RunOnFinalizeHook: shouldRunDispatcher,
          LockStore: lockStore,
          Dispatcher: shouldRunDispatcher
            ? {
                DispatchOnFinalize: async ({
                  ContextUser,
                  PriorCheckpoint,
                  SaveCheckpoint,
                  AssertLeaseHeld,
                }) => {
                  // H5-04: Validate unresolved delivery/automation uncertainty UNCONDITIONALLY before dispatch strategy!
                  if (PriorCheckpoint.InviteDeliveryUncertain) {
                    throw new FinalizeFormError(
                      'FINALIZE_DISPATCH_FAILED',
                      `Prior invite dispatch for Form '${formId}' did not durably commit its delivery outcome; refusing to finalize or resend until reconciled.`,
                    );
                  }
                  if (PriorCheckpoint.PendingAutomationActionID) {
                    throw new FinalizeFormError(
                      'FINALIZE_DISPATCH_FAILED',
                      `OnFinalize automation action '${PriorCheckpoint.PendingAutomationActionID}' has an unresolved execution outcome; refusing to finalize or re-run until reconciled.`,
                    );
                  }

                  // Specific RequireInviteDispatch check runs BEFORE generic unconfigured-bridges check (L3-01).
                  if (!allowLockOnly && requireInviteDispatch && attendeeEmails.length > 0 && !inviteBridge) {
                    throw new FinalizeFormError(
                      'FINALIZE_DISPATCH_FAILED',
                      'Invite dispatch was required (RequireInviteDispatch=true), but no TimePoll invite dispatch bridge is configured.',
                    );
                  }
                  if (!allowLockOnly && !calendarBridge && !inviteBridge && !hasAnyAutomation) {
                    throw new FinalizeFormError(
                      'FINALIZE_DISPATCH_FAILED',
                      'No TimePoll calendar or invite dispatch bridge is configured. Wire Unified Calendar / Email bridges or pass AllowLockOnly=true.',
                    );
                  }

                  // M6-03: Only enforce DispatchSnapshot immutability when prior side effects or dispatch intent exist.
                  // Confirmed zero-effect failures leave no side effects, so callers can correct a bad recipient address.
                  const hasPriorCommittedState = HasCommittedFinalizeEffects(PriorCheckpoint);
                  if (hasPriorCommittedState && PriorCheckpoint.DispatchSnapshot) {
                    AssertDispatchSnapshotsCompatible(
                      formId,
                      PriorCheckpoint.DispatchSnapshot,
                      requestedDispatchSnapshot,
                      PriorCheckpoint.CalendarEventID,
                    );
                  }

                  // H4-05 & H5-01: Refuse lock-only recovery after calendar creation was initiated or committed.
                  if (allowLockOnly && (PriorCheckpoint.CalendarEventID || PriorCheckpoint.CalendarCreationAttempted)) {
                    throw new FinalizeFormError(
                      'ALREADY_FINALIZED_CONFLICT',
                      `Form '${formId}' already initiated calendar creation (event: ${PriorCheckpoint.CalendarEventID ?? 'pending'}); retry with AllowLockOnly=false to complete verification/reconciliation.`,
                    );
                  }

                  // H9-01: Check legacy unattributed deliveries BEFORE calendar processing or SaveCheckpoint
                  // can ever persist the current request's DispatchSnapshot onto the legacy run!
                  if (
                    !allowLockOnly &&
                    requireInviteDispatch &&
                    attendeeEmails.length > 0 &&
                    PriorCheckpoint.LegacyUnattributedInvites === true
                  ) {
                    throw new FinalizeFormError(
                      'FINALIZE_DISPATCH_FAILED',
                      `Prior invite dispatch delivered ${PriorCheckpoint.DispatchedInviteCount} of ${attendeeEmails.length} invitation(s) without per-recipient attribution or a bound dispatch snapshot; cannot verify RequireInviteDispatch=true without reconciliation.`,
                    );
                  }

                  const cp: FormFinalizePartialCheckpoint = {
                    CalendarEventID: PriorCheckpoint.CalendarEventID,
                    CalendarCreationAttempted:
                      PriorCheckpoint.CalendarCreationAttempted ?? Boolean(PriorCheckpoint.CalendarEventID),
                    CalendarBridgeCompleted:
                      PriorCheckpoint.CalendarBridgeCompleted ?? Boolean(PriorCheckpoint.CalendarEventID),
                    InvitesDispatched: PriorCheckpoint.InvitesDispatched,
                    DispatchedInviteCount: PriorCheckpoint.DispatchedInviteCount,
                    InviteDeliveryAttempted: PriorCheckpoint.InviteDeliveryAttempted ?? false,
                    InviteDeliveryUncertain: PriorCheckpoint.InviteDeliveryUncertain ?? false,
                    UnattributedInviteCount: PriorCheckpoint.UnattributedInviteCount ?? 0,
                    LegacyUnattributedInvites: PriorCheckpoint.LegacyUnattributedInvites === true,
                    DeliveredRecipientHashes: [...(PriorCheckpoint.DeliveredRecipientHashes ?? [])],
                    DigestSalt: PriorCheckpoint.DigestSalt ?? null,
                    EffectiveIdempotencyKey: PriorCheckpoint.EffectiveIdempotencyKey ?? idempotencyKey,
                    PendingAutomationActionID: PriorCheckpoint.PendingAutomationActionID ?? null,
                    CompletedAutomationActionIDs: [...PriorCheckpoint.CompletedAutomationActionIDs],
                    DispatchSnapshot:
                      hasPriorCommittedState && PriorCheckpoint.DispatchSnapshot
                        ? { ...PriorCheckpoint.DispatchSnapshot }
                        : PriorCheckpoint.LegacyUnattributedInvites === true
                          ? null
                          : { ...requestedDispatchSnapshot },
                  };

                  await executeCalendarDispatchPhase({
                    allowLockOnly,
                    calendarBridge,
                    cp,
                    formId,
                    title,
                    startUtc,
                    endUtc,
                    organizerTimeZone,
                    attendeeEmails,
                    provider: dbProviderForAutomations,
                    contextUser: ContextUser,
                    saveCheckpoint: SaveCheckpoint,
                    assertLeaseHeld: AssertLeaseHeld,
                  });

                  const inviteBridgeExecuted = await executeInviteDispatchPhase({
                    allowLockOnly,
                    requireInviteDispatch,
                    inviteBridge,
                    cp,
                    hadPriorDispatchSnapshot: Boolean(PriorCheckpoint.DispatchSnapshot),
                    formId,
                    title,
                    startUtc,
                    endUtc,
                    attendeeEmails,
                    fallbackIdempotencyKey: idempotencyKey,
                    contextUser: ContextUser,
                    saveCheckpoint: SaveCheckpoint,
                  });

                  const deliveryStatus = deriveInviteDeliveryStatus({
                    allowLockOnly,
                    attendeeCount: attendeeEmails.length,
                    inviteBridgeExecuted,
                    dispatchedInviteCount: cp.DispatchedInviteCount,
                    hasCalendarEvent: Boolean(cp.CalendarEventID),
                    legacyUnattributedInvites: cp.LegacyUnattributedInvites === true,
                  });
                  if (cp.DispatchSnapshot) {
                    cp.DispatchSnapshot = {
                      ...cp.DispatchSnapshot,
                      InviteDeliveryStatus: deliveryStatus,
                    };
                  }

                  if (dbProviderForAutomations && hasAnyAutomation) {
                    await executeAutomationDispatchPhase({
                      cp,
                      formId,
                      winningSlotId,
                      title,
                      startUtc,
                      endUtc,
                      formFinalizeActionId,
                      selfExcludeIds,
                      provider: dbProviderForAutomations,
                      contextUser: ContextUser,
                      saveCheckpoint: SaveCheckpoint,
                    });
                  }

                  return {
                    CalendarEventID: cp.CalendarEventID,
                    DispatchedInviteCount: cp.DispatchedInviteCount,
                    InviteDeliveryStatus: deliveryStatus,
                    DispatchSnapshot: cp.DispatchSnapshot ?? null,
                  };
                },
              }
            : null,
        },
        params.ContextUser,
      );

      // M3-03 & L7-01: Validate persisted InviteDeliveryStatus against the canonical union (normalizing
      // unrecognized values to 'Unknown') and never speculatively infer status on legacy replays.
      const inviteDeliveryStatus: TimePollInviteDeliveryStatus =
        NormalizeTimePollInviteDeliveryStatus(result.InviteDeliveryStatus) ??
        (result.Status === 'AlreadyFinalizedIdempotent'
          ? result.DispatchedInviteCount > 0
            ? 'Dispatched'
            : 'Unknown'
          : deriveInviteDeliveryStatus({
              allowLockOnly,
              attendeeCount: attendeeEmails.length,
              inviteBridgeExecuted: result.DispatchedInviteCount > 0,
              dispatchedInviteCount: result.DispatchedInviteCount,
              hasCalendarEvent: Boolean(result.CalendarEventID),
            }));

      setOutputParam(params, 'FinalizeStatus', result.Status);
      setOutputParam(params, 'WinningSlotID', result.WinningSlotID);
      setOutputParam(params, 'CalendarEventID', result.CalendarEventID);
      setOutputParam(params, 'DispatchedInviteCount', result.DispatchedInviteCount);
      setOutputParam(params, 'InviteDeliveryStatus', inviteDeliveryStatus);

      const inviteSummary = formatInviteSummary(
        inviteDeliveryStatus,
        result.DispatchedInviteCount,
        attendeeEmails.length,
      );

      return {
        Success: true,
        ResultCode: result.Status === 'AlreadyFinalizedIdempotent' ? 'ALREADY_FINALIZED' : 'SUCCESS',
        Message: RedactEmailsFromDiagnosticText(
          result.Status === 'AlreadyFinalizedIdempotent'
            ? `Form '${formId}' was already finalized with slot '${winningSlotId}' (idempotent retry — zero duplicate invites).`
            : `Finalized TimePoll '${formId}' on slot '${winningSlotId}' (event: ${result.CalendarEventID ?? 'none'}, ${inviteSummary}).`,
        ),
      };
    } catch (error) {
      // H4-08: Always redact email addresses before returning ActionResultSimple.Message
      // because MJ ActionEngine copies result.Message directly into MJ: Action Execution Logs.
      if (error instanceof FinalizeFormError) {
        const safeMessage = RedactEmailsFromDiagnosticText(error.message);
        const isInviteBridgeUnconfigured = safeMessage.includes('no TimePoll invite dispatch bridge is configured');
        const isUnconfigured = safeMessage.includes('No TimePoll calendar or invite dispatch bridge');
        return {
          Success: false,
          ResultCode: isInviteBridgeUnconfigured
            ? 'INVITE_BRIDGE_UNCONFIGURED'
            : isUnconfigured
              ? 'DISPATCH_BRIDGES_UNCONFIGURED'
              : error.Code,
          Message: safeMessage,
        };
      }
      const rawMsg = error instanceof Error ? error.message : String(error);
      return {
        Success: false,
        ResultCode: 'FINALIZE_DISPATCH_FAILED',
        Message: RedactEmailsFromDiagnosticText(rawMsg),
      };
    }
  }
}

async function executeCalendarDispatchPhase(args: {
  allowLockOnly: boolean;
  calendarBridge: ITimePollCalendarBridge | null;
  cp: FormFinalizePartialCheckpoint;
  formId: string;
  title: string;
  startUtc: string;
  endUtc: string;
  organizerTimeZone: string;
  attendeeEmails: readonly string[];
  provider: DatabaseProviderBase | null;
  contextUser: UserInfo;
  saveCheckpoint: (cp: FormFinalizePartialCheckpoint) => Promise<void>;
  assertLeaseHeld?: () => Promise<void>;
}): Promise<void> {
  const { allowLockOnly, calendarBridge, cp } = args;
  if (allowLockOnly) {
    return;
  }
  if ((cp.CalendarEventID || cp.CalendarCreationAttempted) && !calendarBridge) {
    throw new FinalizeFormError(
      'FINALIZE_DISPATCH_FAILED',
      `Checkpointed CalendarEventID '${cp.CalendarEventID ?? 'pending'}' cannot be verified because no TimePoll calendar bridge is currently configured.`,
    );
  }
  if (!calendarBridge) {
    return;
  }
  const priorCreationAttempted = Boolean(cp.CalendarCreationAttempted && !cp.CalendarEventID);
  const bridgeInput: TimePollCalendarBridgeInput = {
    FormID: args.formId,
    Title: args.title,
    StartUtc: args.startUtc,
    EndUtc: args.endUtc,
    OrganizerTimeZone: args.organizerTimeZone,
    AttendeeEmails: [...args.attendeeEmails],
    ExpectedMeetingID: cp.CalendarEventID,
    PriorCreationAttempted: priorCreationAttempted,
    ...(args.provider ? { Provider: args.provider } : {}),
    ...(args.assertLeaseHeld ? { AssertLeaseValid: args.assertLeaseHeld } : {}),
  };

  if (!cp.CalendarEventID || !cp.CalendarBridgeCompleted) {
    // H8-04: Never blindly re-invoke a custom calendar bridge after an ambiguous creation failure
    // unless that bridge explicitly declares SupportsUncertainCreationReconciliation!
    if (priorCreationAttempted && !cp.CalendarEventID && calendarBridge.SupportsUncertainCreationReconciliation !== true) {
      throw new FinalizeFormError(
        'FINALIZE_DISPATCH_FAILED',
        `Prior calendar creation attempt for Form '${args.formId}' had an ambiguous outcome, and the configured TimePoll calendar bridge does not declare SupportsUncertainCreationReconciliation; refusing blind retry to prevent duplicate events.`,
      );
    }
    const priorCheckpointedEventId = cp.CalendarEventID;
    // H5-01: Persist calendar creation intent + immutable DispatchSnapshot BEFORE invoking CreateFinalizedEvent!
    if (!cp.CalendarCreationAttempted) {
      cp.CalendarCreationAttempted = true;
      await args.saveCheckpoint(cp);
    }
    let meetingPersistAttempted = false;
    let lastPersistedCallbackId: string | null = null;
    let eventRes: { CalendarEventID: string };
    try {
      eventRes = await calendarBridge.CreateFinalizedEvent(
        {
          ...bridgeInput,
          OnMeetingPersisted: async (persistedMeetingId: string) => {
            meetingPersistAttempted = true;
            const normalizedId = persistedMeetingId.trim();
            if (!normalizedId) {
              return;
            }
            // H9-02: An ID durably checkpointed by a PREVIOUS attempt is immutable — reject any
            // contradictory callback BEFORE mutating or saving the checkpoint! Same-attempt convergence
            // (when priorCheckpointedEventId is null) remains permitted.
            if (
              priorCheckpointedEventId &&
              priorCheckpointedEventId.toLowerCase() !== normalizedId.toLowerCase() &&
              !UUIDsEqual(priorCheckpointedEventId, normalizedId)
            ) {
              throw new FinalizeFormError(
                'FINALIZE_DISPATCH_FAILED',
                `TimePoll calendar bridge attempted to overwrite previously checkpointed CalendarEventID '${priorCheckpointedEventId}' with '${normalizedId}'.`,
              );
            }
            lastPersistedCallbackId = normalizedId;
            cp.CalendarEventID = normalizedId;
            cp.CalendarBridgeCompleted = false;
            await args.saveCheckpoint(cp);
          },
        },
        args.contextUser,
      );
    } catch (err) {
      // H6-02 & H7-02: ONLY clear CalendarCreationAttempted when THIS was the original attempt
      // (!priorCreationAttempted) AND no meeting persistence callback fired AND the error carries
      // a typed confirmed-pre-creation guarantee (`confirmedNotCreated: true`). A subsequent
      // attempt's rejection can NEVER erase unresolved uncertainty from an earlier attempt!
      if (
        !priorCreationAttempted &&
        !meetingPersistAttempted &&
        !cp.CalendarEventID &&
        isConfirmedPreCommitCalendarRejection(err)
      ) {
        cp.CalendarCreationAttempted = false;
        try {
          await args.saveCheckpoint(cp);
        } catch {
          // If lease was lost or checkpoint write failed, keeping CalendarCreationAttempted=true is fail-closed.
        }
      }
      throw err;
    }
    const createdEventId = typeof eventRes?.CalendarEventID === 'string' ? eventRes.CalendarEventID.trim() : '';
    if (!createdEventId) {
      throw new FinalizeFormError(
        'FINALIZE_DISPATCH_FAILED',
        'TimePoll calendar bridge returned an empty CalendarEventID.',
      );
    }
    // H8-04 & H9-02: Reject returned IDs that contradict a previously checkpointed meeting or persistence callback!
    const expectedReturnedId = priorCheckpointedEventId ?? lastPersistedCallbackId;
    if (
      expectedReturnedId &&
      expectedReturnedId.toLowerCase() !== createdEventId.toLowerCase() &&
      !UUIDsEqual(expectedReturnedId, createdEventId)
    ) {
      throw new FinalizeFormError(
        'FINALIZE_DISPATCH_FAILED',
        `TimePoll calendar bridge returned CalendarEventID '${createdEventId}', contradicting checkpointed meeting '${expectedReturnedId}'.`,
      );
    }
    cp.CalendarEventID = createdEventId;
    cp.CalendarBridgeCompleted = true;
    await args.saveCheckpoint(cp);
  } else if (calendarBridge.VerifyFinalizedEvent) {
    await calendarBridge.VerifyFinalizedEvent(
      { ...bridgeInput, CalendarEventID: cp.CalendarEventID },
      args.contextUser,
    );
  }
}

async function executeInviteDispatchPhase(args: {
  allowLockOnly: boolean;
  requireInviteDispatch: boolean;
  inviteBridge: ITimePollInviteBridge | null;
  cp: FormFinalizePartialCheckpoint;
  hadPriorDispatchSnapshot: boolean;
  formId: string;
  title: string;
  startUtc: string;
  endUtc: string;
  attendeeEmails: readonly string[];
  fallbackIdempotencyKey: string;
  contextUser: UserInfo;
  saveCheckpoint: (cp: FormFinalizePartialCheckpoint) => Promise<void>;
}): Promise<boolean> {
  const { allowLockOnly, requireInviteDispatch, inviteBridge, cp, hadPriorDispatchSnapshot, attendeeEmails } = args;
  let inviteBridgeExecuted = cp.InvitesDispatched;
  const recipientKeyContext = `${NormalizeUUID(args.formId)}:${cp.DigestSalt ?? ''}`;
  const requestedEmailHashes = new Set(
    attendeeEmails.map((email) => ComputeTimePollSingleEmailHash(email, recipientKeyContext)),
  );
  const deliveredHashSet = new Set(cp.DeliveredRecipientHashes ?? []);
  const unattributedCount = cp.UnattributedInviteCount ?? 0;

  // H8-05: Validate historical per-recipient attribution against the requested roster BEFORE ANY
  // send or strict-success decision! Unmatched digests prove roster/checkpoint inconsistency.
  const unmatchedDeliveredHashes = [...deliveredHashSet].filter((h) => !requestedEmailHashes.has(h));
  if (!allowLockOnly && unmatchedDeliveredHashes.length > 0) {
    throw new FinalizeFormError(
      'FINALIZE_DISPATCH_FAILED',
      `Prior invite dispatch recorded ${unmatchedDeliveredHashes.length} delivered recipient digest(s) not matching the requested roster; refusing to resend or finalize until reconciled.`,
    );
  }
  const matchedDeliveredCount = deliveredHashSet.size - unmatchedDeliveredHashes.length;

  // H8-05: A legacy checkpoint with InvitesDispatched=true and NO DispatchSnapshot cannot satisfy
  // RequireInviteDispatch=true for an unverified roster unless per-recipient hashes match every recipient!
  if (
    !allowLockOnly &&
    requireInviteDispatch &&
    attendeeEmails.length > 0 &&
    cp.InvitesDispatched &&
    !hadPriorDispatchSnapshot &&
    matchedDeliveredCount < attendeeEmails.length
  ) {
    throw new FinalizeFormError(
      'FINALIZE_DISPATCH_FAILED',
      `Prior invite dispatch delivered ${cp.DispatchedInviteCount} of ${attendeeEmails.length} invitation(s) without per-recipient attribution or a bound dispatch snapshot; cannot verify RequireInviteDispatch=true without reconciliation.`,
    );
  }

  // M6-04: If an earlier optional attempt delivered only part of the roster (and automation later failed),
  // a stricter retry (RequireInviteDispatch=true) with attributed progress MUST be allowed to dispatch the remaining recipients!
  const needsStrictTopUp =
    requireInviteDispatch && attendeeEmails.length > 0 && cp.DispatchedInviteCount < attendeeEmails.length;

  if (!allowLockOnly && (!cp.InvitesDispatched || needsStrictTopUp) && inviteBridge) {
    // H4-04: Never invoke an email invite bridge or accept fabricated SentCount when there are zero recipients.
    if (attendeeEmails.length === 0) {
      cp.InvitesDispatched = true;
      cp.DispatchedInviteCount = 0;
      await args.saveCheckpoint(cp);
      return false;
    }

    // H4-02: Refuse blind resend when a prior send started and did not durably commit its outcome.
    if (cp.InviteDeliveryUncertain) {
      throw new FinalizeFormError(
        'FINALIZE_DISPATCH_FAILED',
        `Prior invite dispatch for Form '${args.formId}' did not durably commit its delivery outcome; refusing blind retry to avoid duplicate invitations.`,
      );
    }

    // H4-03, H7-06 & H8-05: Refuse blind resend whenever ANY prior historical delivery lacks complete
    // matched per-recipient attribution — including legacy origin/next checkpoints without InviteDeliveryAttempted!
    if (unattributedCount > 0 || cp.DispatchedInviteCount > matchedDeliveredCount) {
      throw new FinalizeFormError(
        'FINALIZE_DISPATCH_FAILED',
        `Prior invite dispatch delivered ${cp.DispatchedInviteCount} of ${attendeeEmails.length} invitation(s) without per-recipient attribution; refusing blind retry to avoid duplicate invitations.`,
      );
    }

    const remainingEmails = attendeeEmails.filter(
      (email) => !deliveredHashSet.has(ComputeTimePollSingleEmailHash(email, recipientKeyContext)),
    );

    if (remainingEmails.length === 0) {
      inviteBridgeExecuted = true;
      cp.InvitesDispatched = true;
      await args.saveCheckpoint(cp);
    } else {
      // H4-02: Persist dispatch intent BEFORE external email delivery so post-send checkpoint loss cannot double-email!
      cp.InviteDeliveryAttempted = true;
      cp.InviteDeliveryUncertain = true;
      await args.saveCheckpoint(cp);

      const effectiveKey = cp.EffectiveIdempotencyKey ?? args.fallbackIdempotencyKey;
      let inviteRes: { SentCount: number; DeliveredRecipientEmails?: string[] };
      try {
        inviteRes = await inviteBridge.SendFinalizedInvites(
          {
            FormID: args.formId,
            Title: args.title,
            StartUtc: args.startUtc,
            EndUtc: args.endUtc,
            CalendarEventID: cp.CalendarEventID,
            RecipientEmails: [...remainingEmails],
            IdempotencyKey: effectiveKey,
          },
          args.contextUser,
        );
      } catch (err) {
        // H5-02: ONLY clear InviteDeliveryUncertain for confirmed pre-acceptance rejections (e.g. SMTP 421/550,
        // ECONNREFUSED). Ambiguous timeouts/socket-resets MUST retain InviteDeliveryUncertain=true so retries
        // cannot blindly double-email voters after the provider already accepted the message!
        if (isConfirmedPreAcceptanceInviteRejection(err)) {
          cp.InviteDeliveryUncertain = false;
          if (cp.DispatchedInviteCount === 0 && deliveredHashSet.size === 0) {
            cp.InviteDeliveryAttempted = false;
          }
          try {
            await args.saveCheckpoint(cp);
          } catch {
            // Staying uncertain on checkpoint write failure is fail-closed.
          }
        }
        throw err;
      }

      const sentCount = inviteRes?.SentCount;
      if (
        typeof sentCount !== 'number' ||
        !Number.isInteger(sentCount) ||
        sentCount < 0 ||
        sentCount > remainingEmails.length
      ) {
        throw new FinalizeFormError(
          'FINALIZE_DISPATCH_FAILED',
          `TimePoll invite bridge returned invalid SentCount (${String(sentCount)}) for ${remainingEmails.length} pending recipient(s).`,
        );
      }

      // M5-02: Reject malformed non-array DeliveredRecipientEmails instead of treating it as omitted!
      if (
        inviteRes?.DeliveredRecipientEmails !== undefined &&
        !Array.isArray(inviteRes.DeliveredRecipientEmails)
      ) {
        throw new FinalizeFormError(
          'FINALIZE_DISPATCH_FAILED',
          'TimePoll invite bridge returned a non-array DeliveredRecipientEmails value; expected an array of email strings.',
        );
      }

      // H4-04: When DeliveredRecipientEmails is supplied, require exact agreement with SentCount and pending recipients!
      let uniqueDelivered: string[] = [];
      const hasDeliveredList = Array.isArray(inviteRes?.DeliveredRecipientEmails);
      if (hasDeliveredList) {
        const remainingSet = new Set(remainingEmails);
        const deduped = new Set<string>();
        for (const raw of inviteRes.DeliveredRecipientEmails ?? []) {
          if (typeof raw !== 'string') {
            throw new FinalizeFormError(
              'FINALIZE_DISPATCH_FAILED',
              'TimePoll invite bridge returned a non-string entry in DeliveredRecipientEmails.',
            );
          }
          const norm = raw.trim().toLowerCase();
          if (!remainingSet.has(norm)) {
            throw new FinalizeFormError(
              'FINALIZE_DISPATCH_FAILED',
              'TimePoll invite bridge reported delivery for an address not in the pending recipient batch.',
            );
          }
          deduped.add(norm);
        }
        uniqueDelivered = [...deduped];
        if (uniqueDelivered.length !== sentCount) {
          throw new FinalizeFormError(
            'FINALIZE_DISPATCH_FAILED',
            `TimePoll invite bridge returned contradictory delivery counts (SentCount=${sentCount}, unique DeliveredRecipientEmails=${uniqueDelivered.length}).`,
          );
        }
      }

      if (hasDeliveredList) {
        for (const email of uniqueDelivered) {
          deliveredHashSet.add(ComputeTimePollSingleEmailHash(email, recipientKeyContext));
        }
      } else if (sentCount > 0) {
        cp.UnattributedInviteCount = unattributedCount + sentCount;
      }

      const totalDelivered = deliveredHashSet.size + (cp.UnattributedInviteCount ?? 0);
      if (totalDelivered > attendeeEmails.length) {
        throw new FinalizeFormError(
          'FINALIZE_DISPATCH_FAILED',
          `Cumulative invitation deliveries (${totalDelivered}) exceeded total recipients (${attendeeEmails.length}).`,
        );
      }

      cp.InviteDeliveryUncertain = false;
      cp.DispatchedInviteCount = totalDelivered;
      cp.DeliveredRecipientHashes = [...deliveredHashSet];
      // M7-02: If the bridge confirmed zero total deliveries (e.g. SentCount: 0 under RequireInviteDispatch=true),
      // clear InviteDeliveryAttempted so callers can correct a bad recipient roster without a false conflict!
      if (totalDelivered === 0 && deliveredHashSet.size === 0 && (cp.UnattributedInviteCount ?? 0) === 0) {
        cp.InviteDeliveryAttempted = false;
      }

      if (requireInviteDispatch && totalDelivered < attendeeEmails.length) {
        await args.saveCheckpoint(cp);
        throw new FinalizeFormError(
          'FINALIZE_DISPATCH_FAILED',
          `Invite dispatch was required (RequireInviteDispatch=true), but the invite bridge delivered only ${totalDelivered} of ${attendeeEmails.length} invitation(s).`,
        );
      }

      inviteBridgeExecuted = true;
      cp.InvitesDispatched = true;
      await args.saveCheckpoint(cp);
    }
  }

  // Enforce RequireInviteDispatch against the COMPLETE persisted outcome (including retries after earlier partial delivery).
  if (
    !allowLockOnly &&
    requireInviteDispatch &&
    attendeeEmails.length > 0 &&
    cp.DispatchedInviteCount < attendeeEmails.length
  ) {
    throw new FinalizeFormError(
      'FINALIZE_DISPATCH_FAILED',
      `RequireInviteDispatch=true cannot complete because only ${cp.DispatchedInviteCount} of ${attendeeEmails.length} invitation(s) were delivered.`,
    );
  }

  return inviteBridgeExecuted;
}

async function executeAutomationDispatchPhase(args: {
  cp: FormFinalizePartialCheckpoint;
  formId: string;
  winningSlotId: string;
  title: string;
  startUtc: string;
  endUtc: string;
  formFinalizeActionId: string | null;
  selfExcludeIds: readonly string[];
  provider: DatabaseProviderBase;
  contextUser: UserInfo;
  saveCheckpoint: (cp: FormFinalizePartialCheckpoint) => Promise<void>;
}): Promise<void> {
  const { cp } = args;
  // H4-02: Refuse blind rerun if a prior automation step started and its completion checkpoint did not persist.
  if (cp.PendingAutomationActionID) {
    throw new FinalizeFormError(
      'FINALIZE_DISPATCH_FAILED',
      `OnFinalize automation action '${cp.PendingAutomationActionID}' did not durably commit its completion checkpoint; refusing blind re-execution.`,
    );
  }

  await FormTimePollEngine.Instance.DispatchConfiguredOnFinalizeAutomations({
    FormID: args.formId,
    WinningSlotID: args.winningSlotId,
    Payload: { Title: args.title, StartUtc: args.startUtc, EndUtc: args.endUtc, CalendarEventID: cp.CalendarEventID },
    FinalizeActionID: args.formFinalizeActionId,
    ExcludeActionIDs: [...args.selfExcludeIds, ...cp.CompletedAutomationActionIDs],
    Provider: args.provider,
    ContextUser: args.contextUser,
    ExecuteAction: async (step) => {
      const stepAction = ActionEngineServer.Instance.Actions.find(
        (a) => a.ID.toLowerCase() === step.ActionID.toLowerCase(),
      );
      if (!stepAction) {
        return { Success: false, Message: `Action '${step.ActionID}' not found in ActionEngineServer.` };
      }
      cp.PendingAutomationActionID = step.ActionID;
      await args.saveCheckpoint(cp);

      const stepIdempotencyKey = `${cp.EffectiveIdempotencyKey ?? args.formId}:automation:${step.ActionID}`;
      const runRes = await ActionEngineServer.Instance.RunAction({
        Action: stepAction,
        ContextUser: args.contextUser,
        Filters: [],
        Provider: args.provider,
        Params: [
          Object.assign(new ActionParam(), { Name: 'FormID', Value: args.formId, Type: 'Input' }),
          Object.assign(new ActionParam(), { Name: 'WinningSlotID', Value: args.winningSlotId, Type: 'Input' }),
          Object.assign(new ActionParam(), { Name: 'CalendarEventID', Value: cp.CalendarEventID, Type: 'Input' }),
          Object.assign(new ActionParam(), { Name: 'IdempotencyKey', Value: stepIdempotencyKey, Type: 'Input' }),
        ],
      });
      if (!runRes.Success) {
        // H5-03, H6-05, H7-05, H8-06 & H9-03: MJ ActionEngineServer forwards action-supplied
        // ResultCode strings verbatim, so no ResultCode returned after RunAction() can prove that
        // InternalRunAction() never executed side effects. Always retain PendingAutomationActionID
        // and halt immediately regardless of ContinueOnError until reconciled!
        const resultCode = String((runRes as { ResultCode?: unknown }).ResultCode ?? '').trim().toUpperCase();
        throw new FinalizeFormError(
          'FINALIZE_DISPATCH_FAILED',
          `OnFinalize automation action '${step.ActionID}' failed after invocation (${resultCode || 'UNCONFIRMED_FAILURE'}); halting dispatch to preserve pending state until reconciled.`,
        );
      }
      return { Success: runRes.Success, Message: runRes.Message };
    },
    OnStepSucceeded: async (completedActionId: string) => {
      cp.PendingAutomationActionID = null;
      cp.CompletedAutomationActionIDs = [...cp.CompletedAutomationActionIDs, completedActionId];
      await args.saveCheckpoint(cp);
    },
  });
}
