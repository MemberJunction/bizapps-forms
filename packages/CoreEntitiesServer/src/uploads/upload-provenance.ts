/**
 * Prove that a submitted file id came from this respondent's own upload.
 *
 * `__mj.File` has no owner column and no row-level security, so the foreign key on a submitted
 * `fileId` establishes only that the file exists. Without this check a respondent can name any
 * file in the instance — another tenant's resume, a private document — and it becomes their
 * answer. That is survivable while a file id only reaches `FormResponseAnswer`; it is disclosure
 * the moment a binding copies one onto a record other users can read.
 *
 * The evidence is the `FormUpload` row the upload endpoint writes under an elevated principal. The
 * anonymous role can never write it, which is the whole point: a ledger the caller can forge
 * proves nothing, and granting the anonymous role `CanCreate` on this entity would let a session
 * mint its own row through the generated GraphQL mutation.
 */
import { RunView } from '@memberjunction/core';
import type { IRunViewProvider, UserInfo } from '@memberjunction/core';
import { quoteSqlString } from '@mj-biz-apps/forms-entities';

import { FORMS_ENTITY } from '../shared/entity-names.js';

/** Why a file id was rejected. */
export type ProvenanceFailure =
  /** No ledger row at all — the file did not come through the Forms upload endpoint. */
  | 'unknown-file'
  /** The upload was withdrawn or garbage-collected. */
  | 'revoked'
  /** Uploaded through a different distribution. */
  | 'wrong-distribution'
  /** Nothing ties the upload to this submission. */
  | 'unattributable';

export interface ProvenanceCheck {  // case-violation-ok-legacy-back-compat: Legacy exported type contract (>14d) — renaming breaks consumers
  ok: boolean;
  failure?: ProvenanceFailure;
}

export interface ProvenanceInputs {  // case-violation-ok-legacy-back-compat: Legacy exported type contract (>14d) — renaming breaks consumers
  fileId: string;
  distributionId: string;
  /** The client-minted response id — the primary correlation key. */
  clientResponseId?: string;
  /** The anonymous session id, which is legitimately blank in some flows. */
  sessionId?: string;
}

/** One ledger row, as the verifier reads it. */
export interface UploadLedgerRow {
  FileID: string;
  DistributionID: string;
  ResponseDraftID: string | null;
  AnonymousSessionID: string | null;
  Status: string;
}

/**
 * Decide whether a ledger row vouches for this submission. Pure, so the policy is testable.
 *
 * `strict` governs only the unattributable case — a row that is scoped to the right distribution
 * but carries neither a draft id nor a session to match against, which is what an older widget
 * produces. Rejecting that outright would break in-flight clients during a rollout; accepting it
 * forever would leave the check scoped to a distribution rather than to a respondent, which is
 * weaker than it looks on a public form anyone can open.
 */
export function evaluateProvenance(  // case-violation-ok-legacy-back-compat: Legacy public API (>14d) — preserved for backwards compatibility
  row: UploadLedgerRow | undefined,
  inputs: ProvenanceInputs,
  strict: boolean,
): ProvenanceCheck {
  if (!row) {
    return { ok: false, failure: 'unknown-file' };
  }
  if (row.Status === 'Revoked') {
    return { ok: false, failure: 'revoked' };
  }
  if (!equalsFolded(row.DistributionID, inputs.distributionId)) {
    return { ok: false, failure: 'wrong-distribution' };
  }

  const draftMatches =
    Boolean(row.ResponseDraftID) && equalsFolded(row.ResponseDraftID, inputs.clientResponseId);
  const sessionMatches =
    Boolean(row.AnonymousSessionID?.trim()) && equalsFolded(row.AnonymousSessionID, inputs.sessionId);

  if (draftMatches || sessionMatches) {
    return { ok: true };
  }
  return strict ? { ok: false, failure: 'unattributable' } : { ok: true };
}

/**
 * Do ALL of these files belong to this respondent's own submission?
 *
 * The bind-time re-check needs a whole-response yes/no rather than the per-answer verdict the
 * submit path reports to a user. It exists as its own function so both check-points evaluate the
 * SAME rule: the first version of the bind-time check compared only the distribution, which on a
 * public form anyone can open means "was this uploaded by anybody at all" — it would have accepted
 * a stranger's file and copied its id onto a business record other users can read.
 *
 * Fails closed on the first file it cannot vouch for; there is no partial success worth having
 * when the question is whether to disclose a file.
 */
export function everyFileIsAttributable(  // case-violation-ok-legacy-back-compat: Legacy public API (>14d) — preserved for backwards compatibility
  fileIds: readonly string[],
  ledger: ReadonlyMap<string, UploadLedgerRow>,
  scope: Omit<ProvenanceInputs, 'fileId'>,
  strict: boolean,
): boolean {
  return fileIds.every((fileId) =>
    evaluateProvenance(ledger.get(fileId.trim().toLowerCase()), { ...scope, fileId }, strict).ok,
  );
}

/**
 * GUIDs are compared case-folded because they cross the same boundary every other identifier in
 * this codebase does: minted lowercase on the client, returned uppercase by SQL Server.
 */
function equalsFolded(left: string | null | undefined, right: string | null | undefined): boolean {
  if (!left || !right) {
    return false;
  }
  return left.trim().toLowerCase() === right.trim().toLowerCase();
}

/**
 * Read the ledger rows for a set of file ids, keyed by folded file id.
 *
 * `provider` is optional-with-global-fallback (`data-access.md` rule 3): the submit path's own
 * provenance check has no isolated instance to hand in and keeps using the global provider
 * unchanged, while the automation dispatcher's bind-time re-check runs on its isolated instance so
 * this read cannot be captured by a transaction something else opened on the global one
 * (bizapps-forms#260).
 */
export async function loadUploadLedger(  // case-violation-ok-legacy-back-compat: Legacy public API (>14d) — preserved for backwards compatibility
  fileIds: readonly string[],
  contextUser: UserInfo,
  provider?: IRunViewProvider,
): Promise<Map<string, UploadLedgerRow>> {
  const unique = [...new Set(fileIds.filter(Boolean))];
  const byFileId = new Map<string, UploadLedgerRow>();
  if (unique.length === 0) {
    return byFileId;
  }

  const inList = unique.map((id) => quoteSqlString(id)).join(',');
  const result = await new RunView(provider ?? null).RunView<UploadLedgerRow>(
    {
      EntityName: FORMS_ENTITY.FormUpload,
      ExtraFilter: `FileID IN (${inList})`,
      Fields: ['FileID', 'DistributionID', 'ResponseDraftID', 'AnonymousSessionID', 'Status'],
      ResultType: 'simple',
    },
    contextUser,
  );
  if (!result.Success) {
    // A failed read is NOT "no provenance". Treating it as absence would reject every legitimate
    // file answer during a database blip, so the caller is told the lookup failed and decides —
    // and every caller here fails the operation rather than waving the file through.
    throw new Error(result.ErrorMessage ?? 'upload provenance lookup failed');
  }
  for (const row of result.Results) {
    byFileId.set(row.FileID.trim().toLowerCase(), row);
  }
  return byFileId;
}

/** Whether strict mode is on. Strict is the default; lenient exists only for a rollout window. */
export function provenanceIsStrict(raw: string | undefined = process.env.FORMS_UPLOAD_PROVENANCE): boolean {  // case-violation-ok-legacy-back-compat: Legacy public API (>14d) — preserved for backwards compatibility
  return raw !== 'lenient';
}
