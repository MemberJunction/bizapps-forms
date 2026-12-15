/**
 * The third kind of id the ONE scope claim carries: a `FormDistributionRecipient` (identified-respondents plan
 * Task A2). A recipient's personal link (`GET /f/:slug/i/:token`) redeems an invite whose
 * `ResourceID` is the recipient row, so the claim names a PERSON on a distribution rather than a
 * link or a response. That person owns at most one response (`FormResponseID`), linked by their first
 * save — and every device that opens their link must land on it.
 *
 * Read as the ELEVATED principal, like every other dispatch read of the claim (`scoped-response.ts`):
 * the anonymous role holds no grant on the recipient table, and the claim is server-minted, so the
 * read only has to answer "is this a recipient OF THIS distribution", which the filter pins.
 *
 * The first-save race is NOT settled here. These reads run before the save's transaction and can be
 * stale by the time it commits; {@link claimRecipientResponse} runs inside the transaction, under the
 * recipient row lock, and is the authority.
 */
import { LogError, type DatabaseProviderBase, type UserInfo } from '@memberjunction/core';
import { quoteSqlString, type mjBizAppsFormsFormDistributionRecipientEntityType } from '@mj-biz-apps/forms-entities';

import type { DefinitionRunViewProvider } from './published-link.js';
import { FORMS_ENTITY } from '../shared/entity-names.js';
import { formsProcedureCall } from '../shared/forms-procedure.js';

/** The recipient columns the respondent path needs. */
export type RecipientScopeRow = Pick<mjBizAppsFormsFormDistributionRecipientEntityType, 'ID' | 'PersonID' | 'FormResponseID'>;

/** What a recipient read found: `ok:false` only when the read itself failed. Flat, like its neighbours. */
export interface RecipientLookupResult {  // case-violation-ok-legacy-back-compat: Legacy exported type contract (>14d) — renaming breaks consumers
  ok: boolean;
  recipient?: RecipientScopeRow;
}

/** The procedure that serialises a recipient's first save (V202612021200). */
export const CLAIM_RECIPIENT_RESPONSE_PROCEDURE = 'spClaimRecipientResponse';

/** The procedure that marks a recipient Opened, forward-only (V202612021200). */
export const MARK_RECIPIENT_OPENED_PROCEDURE = 'spFormDistributionRecipientMarkOpened';

/** Refusal logged by respondent authorization and upload checks when a recipient has been revoked. */
export const REVOKED_RECIPIENT_REFUSAL = 'the recipient has been revoked';

/** Outcome of claiming or linking a recipient's response inside a transaction. */
export interface ClaimRecipientResult {  // case-violation-ok-legacy-back-compat: Published exported type contract — preserved for zero-breakage rollout
  formResponseId: string | null;
  revoked: boolean;
}

/**
 * The recipient `scopeResourceId` names, when it is a non-revoked recipient of `distributionId`.
 *
 * A recipient of ANOTHER distribution (or a revoked recipient of this one) is "not a recipient"
 * here, exactly like an id from another table: the session must not pick up anything of this link.
 */
export async function findRecipientOfDistribution(  // case-violation-ok-legacy-back-compat: Legacy public API (>14d) — preserved for backwards compatibility
  provider: DefinitionRunViewProvider,
  args: { recipientId: string; distributionId: string },
  contextUser: UserInfo,
): Promise<RecipientLookupResult> {
  const recipientId = (args.recipientId ?? '').trim();
  if (recipientId === '' || !args.distributionId) {
    return { ok: true };
  }
  const result = await provider.RunView<RecipientScopeRow & { Status?: string }>(
    {
      EntityName: FORMS_ENTITY.DistributionRecipient,
      ExtraFilter: `ID=${quoteSqlString(recipientId)} AND FormDistributionID=${quoteSqlString(args.distributionId)} AND Status <> 'Revoked'`,
      Fields: ['ID', 'PersonID', 'FormResponseID', 'Status'],
      ResultType: 'simple',
      MaxRows: 1,
    },
    contextUser,
  );
  if (!result.Success) {
    LogError(`[Forms] recipient read for scope ${recipientId} failed: ${result.ErrorMessage || 'no error message returned'}`);
    return { ok: false };
  }
  const row = result.Results[0];
  if (!row || row.Status === 'Revoked') {
    return { ok: true };
  }
  return { ok: true, recipient: { ID: row.ID, PersonID: row.PersonID, FormResponseID: row.FormResponseID } };
}

/**
 * Lock the recipient row for the rest of the caller's transaction and report its linked response and
 * whether it has been revoked — then, given `responseId` (and not revoked), link it when nothing is
 * linked yet. Returns the response linked AFTER the call (`null` when none) and `revoked`, so a
 * caller that asked to link learns whether it won and a save authorized before a revoke aborts.
 *
 * Must run INSIDE the save's transaction: the lock is what makes a second device's first save wait
 * for the first one's commit, read its link, and adopt that response instead of inserting another.
 * SQL Server only (no PostgreSQL twin, as for every v1.1.x procedure); a database error propagates and
 * rolls the save back.
 */
export async function claimRecipientResponse(  // case-violation-ok-legacy-back-compat: Legacy public API (>14d) — preserved for backwards compatibility
  provider: DatabaseProviderBase,
  args: { recipientId: string; responseId: string | null },
  contextUser: UserInfo,
): Promise<ClaimRecipientResult> {
  if (provider.PlatformKey === 'postgresql') {
    throw new Error('Personal (recipient) links are not supported on PostgreSQL: spClaimRecipientResponse has no PostgreSQL twin.');
  }
  const call = formsProcedureCall(provider, FORMS_ENTITY.DistributionRecipient, CLAIM_RECIPIENT_RESPONSE_PROCEDURE, {
    RecipientID: args.recipientId,
    ResponseID: args.responseId,
  });
  const rows = await provider.ExecuteSQL<{ FormResponseID: string | null; Status?: string | null }>(call, undefined, undefined, contextUser);
  const row = rows[0];
  return {
    formResponseId: row?.FormResponseID ?? null,
    revoked: row?.Status === 'Revoked',
  };
}

/**
 * Mark the recipient `Opened` (and stamp `OpenedAt` once) — only from `Pending` / `Invited`, so a
 * recipient who has moved further is untouched. Best-effort: a failure is logged and the form still
 * loads, because a status stamp must never cost the respondent their form.
 */
export async function markRecipientOpened(provider: DatabaseProviderBase, recipientId: string, contextUser: UserInfo): Promise<void> {  // case-violation-ok-legacy-back-compat: Legacy public API (>14d) — preserved for backwards compatibility
  if (provider.PlatformKey === 'postgresql') {
    return;
  }
  try {
    const call = formsProcedureCall(provider, FORMS_ENTITY.DistributionRecipient, MARK_RECIPIENT_OPENED_PROCEDURE, { RecipientID: recipientId });
    await provider.ExecuteSQL(call, undefined, undefined, contextUser);
  } catch (err) {
    LogError(`[Forms] could not mark recipient ${recipientId} Opened: ${err instanceof Error ? err.message : String(err)}`);
  }
}
