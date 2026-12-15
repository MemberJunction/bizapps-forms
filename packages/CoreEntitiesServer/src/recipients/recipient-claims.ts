/**
 * Claim ownership for recipient invitation and reminder sends (PR review S2, S3, S4).
 *
 * `spClaimRecipientsForSend` stamps each claimed row (`InviteClaimedAt` for an invitation,
 * `LastReminderAt` for a reminder) and returns that stamp with the row's pre-claim reminder state.
 * Each row's send then takes the recipient **row lock** ({@link lockRecipientRow}, the same lock a
 * revoke and a reissue take), reloads the row and proceeds only while the row still carries its own
 * stamp ({@link sameClaimStamp}) — so the ownership check and the write it decides are atomic, never
 * a read-then-act. A reminder that was not delivered gives its slot back through
 * {@link refundReminderSlot}, a compare-and-set on that same stamp.
 */
import {
  LogError,
  RunInEntityTransaction,
  type DatabaseProviderBase,
  type UserInfo,
} from '@memberjunction/core';
import { quoteSqlString, type mjBizAppsFormsFormDistributionRecipientEntity } from '@mj-biz-apps/forms-entities';
import { saveFailure } from '../engines/engine-guards.js';
import { FormDistributionError } from '../engines/FormDistributionEngine.js';
import { FORMS_ENTITY } from '../shared/entity-names.js';
import { formsProcedureCall, procedureCallInSchema } from '../shared/forms-procedure.js';

/** The stored procedure that atomically claims due recipients for invitation or reminder sends (V202612021200). */
export const CLAIM_RECIPIENTS_FOR_SEND_PROCEDURE = 'spClaimRecipientsForSend';

/** The stored procedure that locks one recipient row to the end of the caller's transaction (V202612021200). */
export const RECIPIENT_LOCK_ROW_PROCEDURE = 'spFormDistributionRecipientLockRow';

/** Default batch cap passed to `spClaimRecipientsForSend`. */
export const DEFAULT_RECIPIENT_CLAIM_MAX = 500;

/** Default invite claim lease duration in seconds (10 minutes) passed to `spClaimRecipientsForSend`. */
export const DEFAULT_INVITE_CLAIM_LEASE_SECONDS = 600;

/**
 * How far apart two spellings of one claim stamp may be. `ClaimedAt` arrives through `ExecuteSQL` and
 * `InviteClaimedAt` / `LastReminderAt` through the entity load, at different precisions; a takeover
 * re-stamps at least the lease (600 s) later, so one second cannot confuse the two.
 */
const CLAIM_STAMP_TOLERANCE_MS = 1000;

/** Which send pass is claiming recipients. */
export type RecipientSendClaimKind = 'invite' | 'reminder';

/** One row `spClaimRecipientsForSend` claimed. */
export interface ClaimedRecipient {  // case-violation-ok-legacy-back-compat: Published exported type contract — preserved for zero-breakage rollout
  id: string;
  /** The stamp the claim wrote into `InviteClaimedAt` (invite) or `LastReminderAt` (reminder). */
  claimedAt: Date;
  /** `LastReminderAt` before the claim — restored when a reminder gives its slot back. */
  previousLastReminderAt: Date | null;
  /** `ReminderCount` before the claim — restored when a reminder gives its slot back. */
  previousReminderCount: number;
}

interface ClaimRow {
  ID?: string | null;
  ClaimedAt?: Date | string | null;
  PreviousLastReminderAt?: Date | string | null;
  PreviousReminderCount?: number | null;
}

/**
 * True iff `stored` names the same claim as `claimedAt`: it parses to a time within one second of
 * it. Never a reference or exact comparison (see {@link CLAIM_STAMP_TOLERANCE_MS}).
 */
export function sameClaimStamp(stored: Date | string | null | undefined, claimedAt: Date): boolean {  // case-violation-ok-legacy-back-compat: Published public API / selector binding — preserved for zero-breakage rollout
  const time = stampTime(stored);
  return time !== null && Math.abs(time - claimedAt.getTime()) <= CLAIM_STAMP_TOLERANCE_MS;
}

/** Milliseconds since the epoch for a Date or a SQL Server / ISO timestamp string; `null` when unparseable. */
function stampTime(value: Date | string | null | undefined): number | null {
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? null : value.getTime();
  }
  if (typeof value !== 'string' || value.trim() === '') {
    return null;
  }
  const iso = value
    .trim()
    .replace(/^(\d{4}-\d{2}-\d{2}) (?=\d)/, '$1T')
    .replace(/(\.\d{3})\d+/, '$1')
    .replace(/\s+(?=[+-]\d{2}:?\d{2}$|Z$)/i, '');
  const time = Date.parse(iso);
  return Number.isNaN(time) ? null : time;
}

/**
 * Atomically claim due recipients on `distributionId` for an `'invite'` or `'reminder'` send via
 * `spClaimRecipientsForSend`, stamping `InvitedAt`/`InviteClaimedAt` or
 * `LastReminderAt`/`ReminderCount` in the same statement so concurrent sends never double-mint or
 * double-email. Returns each claimed row with its claim stamp and pre-claim reminder state.
 */
export async function claimRecipientsForSend(  // case-violation-ok-legacy-back-compat: Published public API / selector binding — preserved for zero-breakage rollout
  provider: DatabaseProviderBase,
  args: {
    distributionId: string;
    kind: RecipientSendClaimKind;
    cutoff?: Date | null;
    max?: number;
    leaseSeconds?: number;
    recipientIds?: string[];
  },
  contextUser: UserInfo,
): Promise<ClaimedRecipient[]> {
  if (provider.PlatformKey === 'postgresql') {
    throw new Error('Recipient invitation and reminder claims are not supported on PostgreSQL: spClaimRecipientsForSend has no PostgreSQL twin.');
  }
  const recipientIdsJson =
    args.recipientIds && args.recipientIds.length > 0 ? JSON.stringify(args.recipientIds) : null;
  const call = formsProcedureCall(provider, FORMS_ENTITY.DistributionRecipient, CLAIM_RECIPIENTS_FOR_SEND_PROCEDURE, {
    DistributionID: args.distributionId,
    Kind: args.kind,
    Cutoff: args.cutoff ? args.cutoff.toISOString() : null,
    Max: args.max ?? DEFAULT_RECIPIENT_CLAIM_MAX,
    LeaseSeconds: args.leaseSeconds ?? DEFAULT_INVITE_CLAIM_LEASE_SECONDS,
    RecipientIDs: recipientIdsJson,
  });
  const rows = await provider.ExecuteSQL<ClaimRow>(call, undefined, undefined, contextUser);
  return (rows ?? [])
    .filter((r) => typeof r.ID === 'string' && r.ID.trim().length > 0)
    .map(toClaimedRecipient);
}

function toClaimedRecipient(row: ClaimRow): ClaimedRecipient {
  const id = (row.ID ?? '').trim();
  const claimedAt = stampTime(row.ClaimedAt);
  if (claimedAt === null) {
    throw new Error(
      `${CLAIM_RECIPIENTS_FOR_SEND_PROCEDURE} returned recipient ${id} without a ClaimedAt stamp, so its send cannot prove it owns the claim; the database is missing this release's migration.`,
    );
  }
  const previous = stampTime(row.PreviousLastReminderAt);
  return {
    id,
    claimedAt: new Date(claimedAt),
    previousLastReminderAt: previous === null ? null : new Date(previous),
    previousReminderCount: typeof row.PreviousReminderCount === 'number' ? row.PreviousReminderCount : 0,
  };
}

/**
 * Lock recipient `recipientId`'s row until the caller's transaction ends. Call it first inside the
 * transaction, before reading the row: every claimed send, a revoke and a reissue take it, so a status
 * or claim read under it cannot change before the write it decides.
 *
 * On SQL Server the lock is `spFormDistributionRecipientLockRow` (#338: MJ's runtime roles may EXECUTE
 * a procedure but hold no rights on the base table, and a lock taken inside the EXEC is held by the
 * caller's transaction). PostgreSQL keeps the raw `FOR UPDATE`, as `lockResponseRow` does.
 */
export async function lockRecipientRow(provider: DatabaseProviderBase, recipientId: string, contextUser: UserInfo): Promise<void> {  // case-violation-ok-legacy-back-compat: Published public API / selector binding — preserved for zero-breakage rollout
  const entity = provider.EntityByName(FORMS_ENTITY.DistributionRecipient);
  if (!entity) {
    throw new Error(`"${FORMS_ENTITY.DistributionRecipient}" is not in this host's metadata, so recipient ${recipientId} cannot be locked.`);
  }
  if (provider.PlatformKey !== 'postgresql') {
    const lock = procedureCallInSchema(provider, entity.SchemaName, RECIPIENT_LOCK_ROW_PROCEDURE, { ID: recipientId });
    await provider.ExecuteSQL(lock, undefined, undefined, contextUser);
    return;
  }
  const q = (name: string): string => provider.QuoteIdentifier(name);
  const table = provider.QuoteSchemaAndView(entity.SchemaName, entity.BaseTable);
  await provider.ExecuteSQL(`SELECT ${q('ID')} FROM ${table} WHERE ${q('ID')} = ${quoteSqlString(recipientId)} FOR UPDATE`, undefined, undefined, contextUser);
}

/** Load recipient `recipientId` as an entity; throws when it does not exist. */
export async function loadRecipientEntity(  // case-violation-ok-legacy-back-compat: Published public API / selector binding — preserved for zero-breakage rollout
  recipientId: string,
  provider: DatabaseProviderBase,
  user: UserInfo,
): Promise<mjBizAppsFormsFormDistributionRecipientEntity> {
  const entity = await provider.GetEntityObject<mjBizAppsFormsFormDistributionRecipientEntity>(
    FORMS_ENTITY.DistributionRecipient,
    user,
  );
  if (!(await entity.Load(recipientId))) {
    throw new FormDistributionError(`Recipient ${recipientId} does not exist.`);
  }
  return entity;
}

/** Save `row`, or throw a fault naming `what` with MJ's complete message as the log detail. */
export async function saveRecipientOrThrow(row: mjBizAppsFormsFormDistributionRecipientEntity, what: string): Promise<void> {  // case-violation-ok-legacy-back-compat: Published public API / selector binding — preserved for zero-breakage rollout
  if (!(await row.Save())) {
    throw new FormDistributionError(what, { fault: true, logDetail: saveFailure(row) });
  }
}

/**
 * Give back the reminder slot `claim` took — `ReminderCount` and `LastReminderAt` as they were before
 * the claim — in a transaction of its own, under the row lock, and only while the row still carries
 * this claim's `LastReminderAt` (compare-and-set: a newer reminder's stamp is never overwritten).
 * Never throws: a refund that fails is logged with the recipient id, and the loop goes on.
 */
export async function refundReminderSlot(  // case-violation-ok-legacy-back-compat: Published public API / selector binding — preserved for zero-breakage rollout
  claim: ClaimedRecipient,
  provider: DatabaseProviderBase,
  user: UserInfo,
): Promise<void> {
  try {
    await RunInEntityTransaction(provider, async () => {
      await lockRecipientRow(provider, claim.id, user);
      const row = await loadRecipientEntity(claim.id, provider, user);
      if (!sameClaimStamp(row.LastReminderAt, claim.claimedAt)) {
        return;
      }
      row.ReminderCount = claim.previousReminderCount;
      row.LastReminderAt = claim.previousLastReminderAt;
      await saveRecipientOrThrow(row, `Could not give back the reminder slot of recipient ${claim.id}.`);
    });
  } catch (err) {
    LogError(`[FormDistributionEngine] the reminder slot of recipient ${claim.id} was not given back: ${describeError(err)}`);
  }
}

/** An error's message, with a {@link FormDistributionError}'s log detail appended when it has one. */
export function describeError(err: unknown): string {  // case-violation-ok-legacy-back-compat: Published public API / selector binding — preserved for zero-breakage rollout
  if (err instanceof FormDistributionError && err.logDetail) {
    return `${err.message} (${err.logDetail})`;
  }
  return err instanceof Error ? err.message : String(err);
}
