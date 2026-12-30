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
import { createHash } from 'node:crypto';
import {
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

/** Default stale `InProgress` finalize lease duration (15 minutes) so crashed dispatches can be recovered. */
export const DEFAULT_FINALIZE_IN_PROGRESS_LEASE_MS = 15 * 60 * 1000;

export type FormFinalizeRunStatus = 'InProgress' | 'Finalized' | 'Failed';

/**
 * Checkpointed partial progress persisted during finalize dispatch so retries after a mid-dispatch
 * failure NEVER duplicate calendar events, NEVER resend voter invites, and NEVER rerun already-completed
 * `OnFinalize` automation steps.
 */
export interface FormFinalizePartialCheckpoint {
  CalendarEventID: string | null;
  InvitesDispatched: boolean;
  DispatchedInviteCount: number;
  CompletedAutomationActionIDs: string[];
}

function emptyCheckpoint(calendarEventId: string | null = null): FormFinalizePartialCheckpoint {
  return {
    CalendarEventID: calendarEventId,
    InvitesDispatched: false,
    DispatchedInviteCount: 0,
    CompletedAutomationActionIDs: [],
  };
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
      if (cp['InvitesDispatched'] === true) {
        base.InvitesDispatched = true;
      }
      if (typeof cp['DispatchedInviteCount'] === 'number' && Number.isFinite(cp['DispatchedInviteCount'])) {
        base.DispatchedInviteCount = cp['DispatchedInviteCount'];
      }
      if (Array.isArray(cp['CompletedAutomationActionIDs'])) {
        base.CompletedAutomationActionIDs = cp['CompletedAutomationActionIDs'].filter(
          (v): v is string => typeof v === 'string' && v.length > 0,
        );
      }
    }
  } catch {
    // Ignore unparseable legacy payload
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

/** Atomic finalize lock store contract (production maps to `FormFinalizeRun` with UQ on `FormID`). */
export interface IFormFinalizeLockStore {
  FindByFormID(formId: string): Promise<FormFinalizeLockRecord | null>;
  /**
   * Atomically claims finalization for `formId` in `InProgress` state.
   * - Returns `{ Acquired: true, Existing: null, PriorCalendarEventID }` if this caller won the lock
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
  }>;
  /**
   * Persists partial progress (calendar event ID, invite completion, completed automation action IDs)
   * mid-dispatch so a retry after a downstream failure skips already-completed side effects.
   * Must fail loudly if persistence fails.
   */
  SavePartialOutcome?(
    formId: string,
    partial: FormFinalizePartialCheckpoint,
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
    },
  ): Promise<void>;
  /** Marks the lock row `Failed` so subsequent retries are NOT treated as finalized. */
  MarkFailed(formId: string, errorMessage: string): Promise<void>;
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
      cp.InvitesDispatched ||
      cp.DispatchedInviteCount > 0 ||
      cp.CompletedAutomationActionIDs.length > 0,
  );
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
  }> {
    const key = record.FormID.toLowerCase();
    const existing = this.locks.get(key);
    const nowMs = Date.parse(record.FinalizedAtUtc) || Date.now();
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
      this.locks.set(key, {
        ...record,
        Status: 'InProgress',
        CalendarEventID: priorCheckpoint.CalendarEventID,
        DispatchedInviteCount: priorCheckpoint.DispatchedInviteCount,
        PayloadJSON: mergeCheckpointIntoPayload(record.PayloadJSON, priorCheckpoint),
        ErrorMessage: null,
      });
      return {
        Acquired: true,
        Existing: null,
        PriorCalendarEventID: priorCheckpoint.CalendarEventID,
        PriorCheckpoint: priorCheckpoint,
      };
    }
    this.locks.set(key, { ...record, Status: 'InProgress', ErrorMessage: null });
    return { Acquired: true, Existing: null, PriorCalendarEventID: null, PriorCheckpoint: emptyCheckpoint() };
  }

  public async SavePartialOutcome(
    formId: string,
    partial: FormFinalizePartialCheckpoint,
  ): Promise<void> {
    const existing = this.locks.get(formId.toLowerCase());
    if (!existing) {
      throw new FinalizeFormError(
        'FINALIZE_DISPATCH_FAILED',
        `Cannot checkpoint finalize progress: lock record for Form '${formId}' not found.`,
      );
    }
    existing.CalendarEventID = partial.CalendarEventID;
    existing.DispatchedInviteCount = partial.DispatchedInviteCount;
    existing.PayloadJSON = mergeCheckpointIntoPayload(existing.PayloadJSON, partial);
  }

  public async MarkFinalized(
    formId: string,
    outcome: {
      CalendarEventID: string | null;
      DispatchedInviteCount: number;
      FinalizedAtUtc: string;
      FinalizedByUserID: string;
      PayloadJSON: string;
    },
  ): Promise<void> {
    const existing = this.locks.get(formId.toLowerCase());
    if (existing) {
      existing.Status = 'Finalized';
      existing.CalendarEventID = outcome.CalendarEventID;
      existing.DispatchedInviteCount = outcome.DispatchedInviteCount;
      existing.FinalizedAtUtc = outcome.FinalizedAtUtc;
      existing.FinalizedByUserID = outcome.FinalizedByUserID;
      existing.PayloadJSON = outcome.PayloadJSON;
      existing.ErrorMessage = null;
    }
  }

  public async MarkFailed(formId: string, errorMessage: string): Promise<void> {
    const existing = this.locks.get(formId.toLowerCase());
    if (existing) {
      existing.Status = 'Failed';
      existing.ErrorMessage = errorMessage;
    }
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
  }> {
    const rv = new RunView(this.provider);
    const existingRes = await rv.RunView<mjBizAppsFormsFormFinalizeRunEntity>(
      {
        EntityName: 'MJ_BizApps_Forms: Form Finalize Runs',
        ExtraFilter: `FormID = ${quoteSqlString(record.FormID)}`,
        MaxRows: 1,
        ResultType: 'entity_object',
      },
      this.contextUser,
    );
    if (!existingRes.Success) {
      throw new FinalizeFormError(
        'FINALIZE_LOCK_ACQUIRE_FAILED',
        `Could not read FormFinalizeRun for Form '${record.FormID}': ${existingRes.ErrorMessage ?? 'unknown error'}`,
      );
    }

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
      const mergedPayload = mergeCheckpointIntoPayload(record.PayloadJSON, priorCheckpoint);
      const staleCutoffIso = new Date(nowMs - leaseMs).toISOString();

      // Atomic single-statement reclaim when ExecuteSQL is available so two concurrent retries NEVER both win:
      // SQL Server calls the roles-only guarded procedure spFormFinalizeRunTryReclaimLock (#338);
      // PostgreSQL runs the conditional UPDATE wrapped in AffectedRowCountSQL.
      const runEntityInfo =
        typeof this.provider.EntityByName === 'function'
          ? this.provider.EntityByName('MJ_BizApps_Forms: Form Finalize Runs')
          : null;
      if (runEntityInfo && typeof this.provider.ExecuteSQL === 'function') {
        let sql: string;
        if (this.provider.PlatformKey !== 'postgresql') {
          sql = formsProcedureCall(
            this.provider,
            'MJ_BizApps_Forms: Form Finalize Runs',
            'spFormFinalizeRunTryReclaimLock',
            {
              FormID: record.FormID,
              IdempotencyKey: record.IdempotencyKey,
              WinningSlotID: record.WinningSlotID,
              FinalizedByUserID: record.FinalizedByUserID || null,
              FinalizedAt: record.FinalizedAtUtc,
              PayloadJSON: mergedPayload,
              StaleCutoff: staleCutoffIso,
            },
          );
        } else {
          const table = this.provider.QuoteSchemaAndView(runEntityInfo.SchemaName, runEntityInfo.BaseTable);
          const q = (col: string): string => this.provider.QuoteIdentifier(col);
          const winningSql = record.WinningSlotID ? quoteSqlString(record.WinningSlotID) : 'NULL';
          const userSql = record.FinalizedByUserID ? quoteSqlString(record.FinalizedByUserID) : 'NULL';
          const updateSql =
            `UPDATE ${table} SET ` +
            `${q('Status')} = 'InProgress', ` +
            `${q('IdempotencyKey')} = ${quoteSqlString(record.IdempotencyKey)}, ` +
            `${q('WinningSlotID')} = ${winningSql}, ` +
            `${q('FinalizedByUserID')} = ${userSql}, ` +
            `${q('FinalizedAt')} = ${quoteSqlString(record.FinalizedAtUtc)}, ` +
            `${q('PayloadJSON')} = ${quoteSqlString(mergedPayload)} ` +
            `WHERE ${q('FormID')} = ${quoteSqlString(record.FormID)} ` +
            `AND (${q('Status')} = 'Failed' OR (${q('Status')} = 'InProgress' AND ${q('FinalizedAt')} <= ${quoteSqlString(staleCutoffIso)}))`;
          sql = this.provider.Dialect.AffectedRowCountSQL(updateSql, AFFECTED_ROWS_ALIAS);
        }
        const rows = await this.provider.ExecuteSQL<Record<string, unknown>>(sql, undefined, undefined, this.contextUser);
        if (affectedRows(rows) !== 1) {
          const after = await this.FindByFormID(record.FormID);
          return { Acquired: false, Existing: after };
        }
        return {
          Acquired: true,
          Existing: null,
          PriorCalendarEventID: priorCheckpoint.CalendarEventID,
          PriorCheckpoint: priorCheckpoint,
        };
      }

      // Fallback for lightweight unit-test providers without ExecuteSQL
      existingEntity.IdempotencyKey = record.IdempotencyKey;
      existingEntity.WinningSlotID = record.WinningSlotID;
      existingEntity.Status = 'InProgress' as mjBizAppsFormsFormFinalizeRunEntity['Status'];
      existingEntity.FinalizedByUserID = record.FinalizedByUserID || null;
      existingEntity.FinalizedAt = new Date(record.FinalizedAtUtc);
      existingEntity.PayloadJSON = mergedPayload;
      existingEntity.CalendarEventID = priorCheckpoint.CalendarEventID;
      existingEntity.DispatchedInviteCount = priorCheckpoint.DispatchedInviteCount;
      const saved = await existingEntity.Save();
      if (!saved) {
        const after = await this.FindByFormID(record.FormID);
        return { Acquired: false, Existing: after };
      }
      return {
        Acquired: true,
        Existing: null,
        PriorCalendarEventID: priorCheckpoint.CalendarEventID,
        PriorCheckpoint: priorCheckpoint,
      };
    }

    // Fresh insert protected by UQ_FormFinalizeRun_FormID against concurrent callers
    const entity = await this.provider.GetEntityObject<mjBizAppsFormsFormFinalizeRunEntity>(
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
    entity.PayloadJSON = record.PayloadJSON;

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
    return { Acquired: true, Existing: null, PriorCalendarEventID: null, PriorCheckpoint: emptyCheckpoint() };
  }

  public async SavePartialOutcome(
    formId: string,
    partial: FormFinalizePartialCheckpoint,
  ): Promise<void> {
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
    if (!res.Success || !res.Results[0]) {
      throw new FinalizeFormError(
        'FINALIZE_DISPATCH_FAILED',
        `Could not load FormFinalizeRun for Form '${formId}' to checkpoint partial progress: ${res.ErrorMessage ?? 'row not found'}`,
      );
    }
    const row = res.Results[0];
    row.CalendarEventID = partial.CalendarEventID;
    row.DispatchedInviteCount = partial.DispatchedInviteCount;
    row.PayloadJSON = mergeCheckpointIntoPayload(row.PayloadJSON, partial);
    const saved = await row.Save();
    if (!saved) {
      throw new FinalizeFormError(
        'FINALIZE_DISPATCH_FAILED',
        `Could not checkpoint partial finalize progress for Form '${formId}': ${row.LatestResult?.CompleteMessage ?? 'save failed'}`,
      );
    }
  }

  public async MarkFinalized(
    formId: string,
    outcome: {
      CalendarEventID: string | null;
      DispatchedInviteCount: number;
      FinalizedAtUtc: string;
      FinalizedByUserID: string;
      PayloadJSON: string;
    },
  ): Promise<void> {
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
    const row = res.Success ? res.Results[0] : undefined;
    if (!row) {
      throw new FinalizeFormError(
        'FINALIZE_LOCK_ACQUIRE_FAILED',
        `FormFinalizeRun row for Form '${formId}' disappeared before MarkFinalized.`,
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

    // Also stamp Form.FinalizedAt, FinalizedByUserID, FinalizedPayloadJSON
    const formEntity = await this.provider.GetEntityObject<mjBizAppsFormsFormEntity>(
      FORMS_ENTITY.Form,
      this.contextUser,
    );
    if (await formEntity.Load(formId)) {
      formEntity.FinalizedAt = new Date(outcome.FinalizedAtUtc);
      formEntity.FinalizedByUserID = outcome.FinalizedByUserID || null;
      formEntity.FinalizedPayloadJSON = outcome.PayloadJSON;
      await formEntity.Save();
    }
  }

  public async MarkFailed(formId: string, errorMessage: string): Promise<void> {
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
    const row = res.Success ? res.Results[0] : undefined;
    if (!row) return;
    const existingCp = parseCheckpointFromPayload(
      row.PayloadJSON,
      row.CalendarEventID ?? null,
      Number(row.DispatchedInviteCount ?? 0),
    );
    row.Status = 'Failed';
    row.PayloadJSON = mergeCheckpointIntoPayload(row.PayloadJSON, existingCp, {
      error: errorMessage,
      failedAtUtc: new Date().toISOString(),
    });
    await row.Save();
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
    ContextUser: UserInfo;
  }): Promise<{
    CalendarEventID: string | null;
    DispatchedInviteCount: number;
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
          return {
            FormID: input.FormID,
            Status: 'AlreadyFinalizedIdempotent',
            WinningSlotID: claim.Existing.WinningSlotID,
            FinalizedAtUtc: claim.Existing.FinalizedAtUtc,
            HookExecuted: false,
            CalendarEventID: claim.Existing.CalendarEventID,
            DispatchedInviteCount: claim.Existing.DispatchedInviteCount,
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

    const shouldRunHook = input.RunOnFinalizeHook !== false && input.Dispatcher != null;
    const checkpoint: FormFinalizePartialCheckpoint = claim.PriorCheckpoint
      ? {
          CalendarEventID: claim.PriorCheckpoint.CalendarEventID,
          InvitesDispatched: claim.PriorCheckpoint.InvitesDispatched,
          DispatchedInviteCount: claim.PriorCheckpoint.DispatchedInviteCount,
          CompletedAutomationActionIDs: [...claim.PriorCheckpoint.CompletedAutomationActionIDs],
        }
      : emptyCheckpoint(claim.PriorCalendarEventID ?? null);
    let calendarEventId: string | null = checkpoint.CalendarEventID;
    let dispatchedInviteCount = checkpoint.DispatchedInviteCount;

    const persistCheckpoint = async (next: FormFinalizePartialCheckpoint): Promise<void> => {
      checkpoint.CalendarEventID = next.CalendarEventID;
      checkpoint.InvitesDispatched = next.InvitesDispatched;
      checkpoint.DispatchedInviteCount = next.DispatchedInviteCount;
      checkpoint.CompletedAutomationActionIDs = [...next.CompletedAutomationActionIDs];
      calendarEventId = checkpoint.CalendarEventID;
      dispatchedInviteCount = checkpoint.DispatchedInviteCount;
      if (input.LockStore.SavePartialOutcome) {
        await input.LockStore.SavePartialOutcome(input.FormID, { ...checkpoint, CompletedAutomationActionIDs: [...checkpoint.CompletedAutomationActionIDs] });
      }
    };

    try {
      if (shouldRunHook && input.Dispatcher) {
        const dispatchOutcome = await input.Dispatcher.DispatchOnFinalize({
          FormID: input.FormID,
          WinningSlotID: input.WinningSlotID,
          Payload: input.Payload ?? {},
          ExistingCalendarEventID: checkpoint.CalendarEventID,
          PriorCheckpoint: { ...checkpoint, CompletedAutomationActionIDs: [...checkpoint.CompletedAutomationActionIDs] },
          SavePartialCalendarEvent: async (evId: string) => {
            await persistCheckpoint({ ...checkpoint, CalendarEventID: evId });
          },
          SaveCheckpoint: persistCheckpoint,
          ContextUser: contextUser,
        });
        calendarEventId = dispatchOutcome.CalendarEventID;
        dispatchedInviteCount = dispatchOutcome.DispatchedInviteCount;
      }

      await input.LockStore.MarkFinalized(input.FormID, {
        CalendarEventID: calendarEventId,
        DispatchedInviteCount: dispatchedInviteCount,
        FinalizedAtUtc: nowUtc,
        FinalizedByUserID: lockRecord.FinalizedByUserID,
        PayloadJSON: mergeCheckpointIntoPayload(payloadJson, {
          ...checkpoint,
          CalendarEventID: calendarEventId,
          DispatchedInviteCount: dispatchedInviteCount,
        }),
      });
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      await input.LockStore.MarkFailed(input.FormID, msg);
      if (error instanceof FinalizeFormError) {
        throw error;
      }
      throw new FinalizeFormError(
        'FINALIZE_DISPATCH_FAILED',
        `Finalize dispatch failed for Form '${input.FormID}': ${msg}`,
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
    };
  }
}
