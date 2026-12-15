/**
 * The (binding, response) identity ledger — one definition, used by every path that binds.
 *
 * A binding must produce the same target record however it was triggered: by the submit pipeline,
 * by an approval hook in bizapps-tasks, or by an admin re-driving it manually. That guarantee
 * lives here rather than in each caller, because it was already broken once by exactly that
 * split — the submit path read and wrote this ledger while the Action path did neither, so
 * invoking the Action twice for one response created two records under an `AlwaysCreate` rule,
 * with nothing recorded to show it had happened.
 *
 * The unique index on (BindingID, FormResponseID) is the real guard against a double execution;
 * this read-then-write is the cooperative half.
 */
import { LogError, RunView } from '@memberjunction/core';
import type { UserInfo } from '@memberjunction/core';
import { sqlLiteral } from '@mj-biz-apps/forms-entities';
import type { mjBizAppsFormsFormEntityBindingRecordEntity } from '@mj-biz-apps/forms-entities';
import type { ActionDataProvider } from '../shared/action-provider.js';
import type { BindingOutcome, BindingOutcomeKind, PriorBindingOutcome } from './binding-executor.js';

const BINDING_RECORD_ENTITY = 'MJ_BizApps_Forms: Form Entity Binding Records';

/** One ledger row as the reader needs it. */
interface LedgerRow {
  Outcome: string;
  TargetRecordID: string | null;
  WrittenFields: string | null;
}

/**
 * What this binding already did for this response, or null if it has not run.
 *
 * Throws when the READ fails, rather than reporting "has not run" — the two mean opposite things,
 * and confusing them turns a transient database error into a duplicate business record. The
 * executor catches this and proceeds, which is the correct call there: the write path converges
 * on the same record without the ledger, it just costs a lookup.
 *
 * Reads through the caller's `provider` — never `new RunView()` — so a transaction something else
 * opens on the process-global provider cannot capture this read (bizapps-forms#260).
 */
export async function readPriorBindingOutcome(  // case-violation-ok-legacy-back-compat: Legacy public API (>14d) — preserved for backwards compatibility
  bindingId: string,
  responseId: string,
  contextUser: UserInfo,
  provider: ActionDataProvider,
): Promise<PriorBindingOutcome | null> {
  const result = await new RunView(provider).RunView<LedgerRow>(
    {
      EntityName: BINDING_RECORD_ENTITY,
      // Both are GUIDs minted by this system, but escaped anyway, so the safety of this query does
      // not rest on a fact established three modules away.
      ExtraFilter: `BindingID=${sqlLiteral(bindingId)} AND FormResponseID=${sqlLiteral(responseId)}`,
      Fields: ['Outcome', 'TargetRecordID', 'WrittenFields'],
      ResultType: 'simple',
      MaxRows: 1,
    },
    contextUser,
  );
  if (!result.Success) {
    throw new Error(result.ErrorMessage ?? 'ledger read failed');
  }
  const [row] = result.Results ?? [];
  if (!row) {
    return null;
  }
  return {
    kind: row.Outcome as BindingOutcomeKind,
    targetRecordId: row.TargetRecordID,
    writtenFields: parseWrittenFields(row.WrittenFields, bindingId),
  };
}

/**
 * Upsert the (binding, response) ledger row.
 *
 * Written on every outcome including a skip, so "this submission was considered and produced
 * nothing" is a recorded fact rather than an absence indistinguishable from "never ran". A failure
 * here is logged, never thrown: the business record is already written, and reporting a write that
 * actually succeeded as a failure invites a retry that duplicates it.
 *
 * Reads and writes through the caller's `provider` — never `new RunView()` / `new Metadata()` —
 * for the same reason (bizapps-forms#260).
 */
export async function recordBindingLedgerRow(  // case-violation-ok-legacy-back-compat: Legacy public API (>14d) — preserved for backwards compatibility
  bindingId: string,
  targetEntityId: string,
  responseId: string,
  outcome: BindingOutcome,
  contextUser: UserInfo,
  provider: ActionDataProvider,
): Promise<void> {
  const existing = await new RunView(provider).RunView<{ ID: string }>(
    {
      EntityName: BINDING_RECORD_ENTITY,
      ExtraFilter: `BindingID=${sqlLiteral(bindingId)} AND FormResponseID=${sqlLiteral(responseId)}`,
      Fields: ['ID'],
      ResultType: 'simple',
      MaxRows: 1,
    },
    contextUser,
  );
  if (!existing.Success) {
    // A failed read is not "no row": falling through to the insert would hit the unique index when
    // a row exists and report that as a save failure, hiding this error.
    LogError(
      `Forms binding: could not read the ledger row for binding ${bindingId}, response ${responseId}: ` +
        `${existing.ErrorMessage}; the bound record was still written.`,
    );
    return;
  }

  const row = await provider.GetEntityObject<mjBizAppsFormsFormEntityBindingRecordEntity>(
    BINDING_RECORD_ENTITY,
    contextUser,
  );
  if (!row) {
    LogError('Forms binding: could not create a ledger row object; the bound record was still written.');
    return;
  }
  if ((existing.Results?.length ?? 0) > 0) {
    if (!(await row.Load(existing.Results[0].ID))) {
      LogError(`Forms binding: could not load ledger row ${existing.Results[0].ID} to update it.`);
      return;
    }
  } else {
    row.NewRecord();
    row.BindingID = bindingId;
    row.FormResponseID = responseId;
  }
  row.TargetEntityID = targetEntityId;
  row.TargetRecordID = outcome.targetRecordId;
  row.Outcome = outcome.kind;
  row.WrittenFields = JSON.stringify(outcome.writtenFields);
  if (!(await row.Save())) {
    LogError(`Forms binding: ledger row save failed: ${row.LatestResult?.CompleteMessage ?? 'unknown'}`);
  }
}

/**
 * Read the ledger's `WrittenFields` column, degrading to "nothing known" rather than crashing.
 *
 * A malformed value here is data corruption — this column is only ever written by
 * `JSON.stringify` a few lines above — so it is logged rather than absorbed. Returning `[]` is
 * still the right answer for the caller, but a silent `[]` makes the corruption unobservable.
 */
function parseWrittenFields(raw: string | null, bindingId: string): string[] {
  if (!raw) {
    return [];
  }
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) {
      LogError(`Forms binding: ledger WrittenFields for binding ${bindingId} is not an array; treating as unknown.`);
      return [];
    }
    return parsed.filter((v): v is string => typeof v === 'string');
  } catch (error) {
    LogError(
      `Forms binding: ledger WrittenFields for binding ${bindingId} is not valid JSON; ` +
        `treating as unknown: ${error instanceof Error ? error.message : String(error)}`,
    );
    return [];
  }
}
