/**
 * Persist a validated submission as one `FormResponse` row plus one
 * `FormResponseAnswer` per visible answer, and attach any uploaded files to the response record so
 * MJ's attachments panel shows them.
 *
 * RUNS INSIDE THE CALLER'S TRANSACTION (#303 Task 8). `FormSubmissionEngine.SaveResponse` opens one
 * `RunInEntityTransaction` around this, the quota and the outbox event; every `Save()` here goes
 * through the same provider and so joins it. This module therefore no longer counts the completion
 * itself — it reports {@link PersistenceResult} `completedNow`, and the engine takes the quota slot
 * with one conditional `UPDATE` in the same transaction (`quota.ts`). A failure anywhere rolls back
 * the response, its answers, the file links and the counter together.
 *
 * Three modes (all funnel through {@link persistSubmission}):
 *   - CREATE   — first save for a session (Partial autosave or one-shot Complete).
 *   - UPDATE   — a Partial autosave re-hits the SAME session row: update it in place and
 *                REPLACE its answers (idempotent — no duplicate Partial rows). (Task 4)
 *   - PROMOTE  — a final submit finds the session's existing Partial row: flip it to its
 *                terminal status, replace answers, and — for a COMPLETION — set SubmittedAt and
 *                increment the count. No second row is created. (Task 4)
 *
 * "Terminal status" is two things now, and the difference is the whole point of the second one:
 * a `Disqualified` promotion is still terminal and still replaces answers, but it never stamps
 * `SubmittedAt` and never counts toward a quota — the respondent was screened out, not finished.
 * See {@link statusFor} / {@link countsCompletion}.
 *
 * All entity objects are created via `provider.GetEntityObject<T>(name, contextUser)` (never `new`),
 * and the `contextUser` the caller passes is MJ's system user, supplied by `FormSubmissionEngine`
 * after the operation's `Authorize` has admitted the anonymous respondent. Every `Save()`/`Delete()` boolean is
 * checked; on failure `LatestResult.CompleteMessage` (per CLAUDE.md) goes to the server log and
 * the caller gets {@link SAVE_FAILED_MESSAGE} — the diagnostic is for the operator, never for the
 * respondent. The answer typed columns mirror the `FormAnswerInput` transport exactly.
 */
import { LogError } from '@memberjunction/core';
import type { BaseEntity, DatabaseProviderBase, UserInfo } from '@memberjunction/core';
import { dateAnswerInstant, quoteSqlString } from '@mj-biz-apps/forms-entities';
import type {
  JSONValue,
  mjBizAppsFormsFormDistributionRecipientEntity,
  mjBizAppsFormsFormResponseAnswerEntity,
  mjBizAppsFormsFormResponseAnswerEntityType,
  mjBizAppsFormsFormResponseEntity,
  mjBizAppsFormsFormResponseEntityType,
} from '@mj-biz-apps/forms-entities';
import { syncFileLinks } from '../file-links/file-links.js';
import { MJFileLinkGateway } from '../file-links/mj-file-link-gateway.js';
import { advanceRecipientStatus } from '../recipients/recipient-status.js';
import { FORMS_ENTITY } from '../shared/entity-names.js';
import { procedureCallInSchema } from '../shared/forms-procedure.js';
import { isTerminalResponseStatus } from './response-status.js';
import { answersMatchStored } from './answer-sameness.js';
import { loadStoredAnswerRows } from './resume-snapshot.js';
import { stampFormDistribution } from './resume-columns.js';
import type { ValidatedAnswer } from '@mj-biz-apps/forms-entities';
import { isGuid } from '../shared/guid.js';

/** Everything the persistence step needs from the resolved/validated submission. */
export interface PersistenceInputs {
  formId: string;
  formVersionId: string;
  distributionId: string;
  complete: boolean;
  /**
   * C3: this save is a DISQUALIFICATION — a knockout rule matched. Terminal like Complete,
   * but never quota-counted, never SubmittedAt-stamped, and it wins over `complete`: a final
   * submit whose answers disqualify persists as `Disqualified`, whatever the client claimed.
   */
  disqualified?: boolean;
  startedAt?: string;
  sessionId: string;
  sourceMetadata: JSONValue;
  answers: ValidatedAnswer[];
  /**
   * When set, the persistence updates/promotes THIS existing row instead of creating a new
   * one (Task 4). Its answers are replaced with `answers`. Used for Partial autosave re-hits
   * and for promoting a Partial to Complete on final submit.
   */
  existingResponseId?: string;
  /**
   * The widget's stable, client-generated response id (a v4 UUID). On CREATE it becomes the
   * FormResponse primary key, so every subsequent autosave/submit carrying the same id
   * upserts THIS row — the correctness key that works even when the anonymous session id is
   * blank. Absent only for callers that predate the client-id contract (then the DB default
   * PK is used).
   */
  clientResponseId?: string;
  /**
   * The response this request's magic-link session is scoped to, when it is a resume session.
   *
   * NEVER taken from the request body — it is copied off the verified JWT claim by the pipeline. A
   * caller who could name their own scope would have re-invented the header replay #138 closes.
   *
   * Under a personal (recipient) link it is the response the recipient row links — read by the save's
   * transaction under the recipient row lock — so a second device's session, whose header names a
   * different sitting, is recognised as the owner of the response the first device started.
   */
  scopedResponseId?: string;
  /**
   * The bizapps-common Person the response is attributed to: a personal link's recipient
   * `PersonID`, never taken from the request body. Written once, when the row has none.
   */
  respondentPersonId?: string;
  /**
   * Edit after submit (identified-respondents plan A4): the revision the owner reopened. Read only on a FINAL save
   * that meets a `Complete` row — see {@link decideSealedWrite}.
   */
  editingRevision?: number;
  /**
   * The `FormDistributionRecipient` row this personal-link save belongs to (identified-respondents plan A5).
   * When present, the recipient's `Started` or `Submitted` status is advanced inside the save
   * transaction right next to the response write, not after commit.
   */
  recipientId?: string;
}

/** The caller identity these inputs describe. One place builds it, so no call site can forget half. */
function callerOf(inputs: PersistenceInputs): ResponseCaller {
  return { sessionId: inputs.sessionId, scopedResponseId: inputs.scopedResponseId };
}

/** Outcome of persistence. */
export type PersistenceResult =
  | { outcome: 'failed'; message: string }
  /**
   * An edit naming a revision the response has moved past, with answers that differ from the ones
   * stored: another device changed it since this one reopened it. Nothing was written.
   */
  | { outcome: 'conflict'; responseId: string; submissionRevision: number }
  | {
      outcome: 'saved';
      responseId: string;
      status: mjBizAppsFormsFormResponseEntity['Status'];
      /**
       * True when this submission was an idempotent no-op against a row a CONCURRENT request had
       * already sealed (duplicate-key recovery hit a terminal row). The caller must NOT queue the
       * on-submit automations again — the winning request already did — nor count it.
       */
      deduped?: boolean;
      /**
       * The sealed row's `SourceMetadata`, set only with `deduped`: a Disqualified row's knockout
       * screen is recorded there, and the caller answers a deduped save with the row's STORED ending
       * (#302) — never the one this request's answers would earn.
       */
      sourceMetadata?: string | null;
      /**
       * True when THIS write transitioned the row to `Complete` for the first time (a fresh
       * completion, or a Partial promoted). Exactly the writes that take a quota slot and enqueue
       * the `OnComplete` message; a re-completion or a deduped no-op is neither.
       */
      completedNow: boolean;
      /**
       * True when this write was an accepted EDIT of a submitted response: its answers were replaced
       * and its revision bumped. Owes a new `OnComplete` event (for {@link submissionRevision}) and
       * never a quota slot.
       */
      resubmitted?: boolean;
      /** The row's `SubmissionRevision` after this write. */
      submissionRevision: number;
      /** True only when THIS save created a brand-new response row (not a duplicate-key recovery or update). */
      createdByThisSave: boolean;
      /** The row's `AnonymousSessionID` as stored after the save (`null` when absent). */
      ownerSessionId: string | null;
    };

/** Internal result of saving the parent response row. Flat, so field access needs no narrowing. */
interface SaveResponseResult {
  ok: boolean;
  entity?: mjBizAppsFormsFormResponseEntity;
  message?: string;
  /**
   * True when this row still has to be given its real status — every path except the idempotent
   * no-op against a row a concurrent request already sealed.
   *
   * This was `replacedExisting`, meaning "clear its answers before re-inserting". Both the flag
   * and the wholesale clear are gone: answers are reconciled in place (see `reconcileAnswers`),
   * and what is deferred now is the SEAL rather than the delete.
   */
  pendingSeal?: boolean;
  /**
   * True when this write TRANSITIONED the row to Complete for the first time (fresh Complete
   * create, or Partial→Complete promotion), so the caller takes exactly one quota slot for it.
   * Re-completing an already-Complete row is not countable.
   */
  countable?: boolean;
  /**
   * True when the row is already terminal (Complete) and this write left it untouched — the
   * caller must NOT clear/re-insert answers or count. Used by the duplicate-key recovery when a
   * concurrent request already Completed the row (idempotent no-op).
   */
  skipAnswers?: boolean;
  /** The row is Complete and this write is an accepted edit of it (see {@link decideSealedWrite}). */
  resubmit?: boolean;
  /** The row is Complete and this edit lost to a newer revision with different answers. */
  conflict?: boolean;
  /** True only when `createResponse` inserted a new row rather than loading or colliding on an existing one. */
  createdByThisSave?: boolean;
}

/** Internal result of saving a single answer row. */
interface SaveAnswerResult {
  ok: boolean;
  message?: string;
}

/**
 * The one sentence a respondent is told when a row could not be written. Authored here, never
 * derived from the failure: `LatestResult.CompleteMessage` is MJ's OPERATOR diagnostic, and the SQL
 * provider fills it with the driver's error plus the entire T-SQL batch it ran — database name,
 * schema, table, constraint, stored-procedure names, parameter values. That text used to be
 * returned as the failure's `message`, which the pipeline hands to the widget verbatim, so an
 * anonymous respondent read it off their screen (issue #119). It reaches the log instead.
 */
export const SAVE_FAILED_MESSAGE = 'Your response could not be saved. Please try again.';

/** The two rows this module writes; both carry the `ID` the log line needs. */
type ResponseOrAnswerEntity = mjBizAppsFormsFormResponseEntity | mjBizAppsFormsFormResponseAnswerEntity;

/** What the log says when the provider reported nothing usable. One constant, two readers. */
const NO_PROVIDER_DETAIL = 'the provider reported no detail';

/**
 * The provider's diagnostic without the statement it echoes back — and so without the answers.
 *
 * `SQLServerDataProvider` builds `CompleteMessage` as
 * `Error executing SQL\n    Error: <driver>\n    Query: <the whole T-SQL batch>\n    Parameters: <JSON>`,
 * and the batch carries the answer values inlined (`SET @TextValue_… = N'…'`). Moving that string
 * verbatim from the wire to the log would fix one disclosure and open another: on a forms product an
 * answer can be a diagnosis, a salary or a national identifier, and a host's error log has a
 * different audience, retention and export path from its database.
 *
 * `FormSubmissionEngine.SaveResponse`'s catch already made this call the other way — it logs the slug and
 * version and deliberately not the answers. This is the same decision, made the same way, one
 * module over.
 *
 * The driver's error line is what an operator debugs from: it names the constraint, the table and
 * the database. The echoed statement adds nothing they cannot get from the schema, and it is the
 * only part carrying the payload. A diagnostic with no `Query:` section — MJ's own validation and
 * not-null failures — is returned untouched, and a truncation is never allowed to empty the line,
 * because a logged failure that says nothing is worse than a noisy one.
 */
export function withoutQueryEcho(completeMessage: string): string {
  const trimmed = completeMessage.replace(/\n\s*Query:[\s\S]*$/, '').trim();
  if (trimmed !== '') {
    return trimmed;
  }
  // Nothing survived the truncation, or there was nothing to begin with. Say so rather than
  // returning the empty string: a log line that reads `… failed: ` tells an operator the save broke
  // and nothing else, and looks like a bug in the logging rather than a provider that said nothing.
  return completeMessage.trim() === '' ? NO_PROVIDER_DETAIL : completeMessage.trim();
}

/**
 * Record a failed Save/Delete where the operator can read it, and return what the respondent may.
 *
 * `LogError`, not `LogStatus`: MJ silences `LogStatus` under `NODE_ENV=production`, so the
 * pipeline's own `— REFUSED:` timing line is not there on a production host. This line is the one
 * record that ties the provider's dump to the row and question it was about.
 */
function logSaveFailure(action: string, entityName: string, entity: ResponseOrAnswerEntity): string {
  const raw = entity.LatestResult?.CompleteMessage ?? NO_PROVIDER_DETAIL;
  LogError(`[Forms] ${action} ${entityName} ${entity.ID} failed: ${withoutQueryEcho(raw)}`);
  return SAVE_FAILED_MESSAGE;
}

/**
 * True when a failed Save was rejected by the database for a duplicate PRIMARY KEY / UNIQUE
 * constraint — i.e. a row with our adopted `clientResponseId` already exists. This is the
 * signal that a CONCURRENT submit (double-click, autosave+submit overlap, or a network retry)
 * won the race to create the row; the loser recovers by reconciling with it rather than
 * surfacing a hard PK error. Matched on the SQL Server error text since the provider surfaces
 * the raw message on `LatestResult.CompleteMessage`.
 */
function isDuplicateKeyError(entity: BaseEntity): boolean {
  const message = entity.LatestResult?.CompleteMessage ?? '';
  return /duplicate key|primary key constraint|unique (?:key )?constraint/i.test(message);
}

/** True iff `value` is a syntactically valid uniqueidentifier string — a malformed client id is never used as a PK. */
export function isValidUuid(value: string | undefined | null): boolean {
  return isGuid(value);
}

/** The status this save writes. Disqualification wins over everything else. */
function statusFor(inputs: PersistenceInputs): mjBizAppsFormsFormResponseEntity['Status'] {
  if (inputs.disqualified) {
    return 'Disqualified';
  }
  return inputs.complete ? 'Complete' : 'Partial';
}

/** Terminal statuses: rows nothing may downgrade or rewrite. One definition, three callers. */
const isTerminalStatus = isTerminalResponseStatus;

/** Whether this save counts toward completion quotas — a disqualification never does. */
function countsCompletion(inputs: PersistenceInputs): boolean {
  return inputs.complete && !inputs.disqualified;
}

/**
 * Normalize a session id for comparison: absent, blank and whitespace-only all mean "no owner".
 *
 * Case-folded because the SQL predicate this has to agree with — `AnonymousSessionID='…'` in
 * `findOwnedResponseById` — runs under SQL Server's case-insensitive default collation. A
 * case-sensitive comparison here would refuse writes that the lookup had just approved.
 *
 * `uploads/upload-provenance.ts` (forms-core-entities-server) folds identifiers the same way, and the duplication is
 * deliberate rather than an extraction waiting to happen: that one answers "do these two values
 * denote the same thing", this one also answers "is there a value at all", and the ANSWER TO THE
 * SECOND QUESTION IS A SECURITY DECISION here — folding to `''` is what makes a row unowned and
 * therefore adoptable. A shared helper would offer both call sites a normalization whose blank
 * case means something different on each side.
 *
 * Named for IDS rather than for sessions because it folds both, and always has: a session
 * correlator reaches it here, a response primary key reaches it in {@link scopeNamesResponse}, and
 * #193 added a third caller that folds a distribution id. Exported for that third one — the
 * `/remember` guard has to fold exactly as this rule does or the two disagree on a GUID's casing.
 */
export function foldId(value: string | null | undefined): string {
  return (value ?? '').trim().toLowerCase();
}

/**
 * WHO is asking, in the two credentials a respondent can carry.
 *
 * They are not equals, and the difference is the whole of #138. `sessionId` is the `x-session-id`
 * header: a value the CALLER chooses, which is why replaying one alongside a response id used to
 * overwrite somebody else's answers. `scopedResponseId` comes off the verified magic-link session
 * (`UserInfo.MagicLinkScope.ResourceID`) — the server minted it from an invite whose `ResourceID`
 * is that row, so it names exactly one response and a browser cannot forge it.
 *
 * An OBJECT rather than two string parameters, for the reason {@link responseIsOurs} takes the row
 * rather than its owner column: two strings are interchangeable to the compiler, and transposing
 * them inverts the gate silently.
 */
export interface ResponseCaller {
  /** The `x-session-id` header, as `UserPayload.sessionId`. Blank for a client that omits it. */
  readonly sessionId: string;
  /**
   * The response this caller's JWT is scoped to: a resume session's response, or the response a
   * personal-link session's recipient owns.
   */
  readonly scopedResponseId?: string;
}

/**
 * May `caller` ACT on `response`?
 *
 * Yes when the row has no owner (the genuinely headerless flow, where the 122-bit client id in
 * `SourceMetadata` is the only capability there is), when the caller IS the owner, or when the
 * caller's verified session scope NAMES this row. No otherwise — and "no" covers the absent
 * credential exactly as it covers a forged one, which is the whole point: an absent credential must
 * never be more permissive than a wrong one.
 *
 * THE ONE OWNERSHIP RULE, which is why it is exported rather than inlined. It read as a WRITE rule
 * — it was called `sessionMayAdopt` — and #100/#101 showed the question is not really about
 * writing: the pipeline's dedupe reads a row the caller named and reports its terminal status
 * back, before persistence is reached at all. A second spelling of this (a session predicate
 * bolted onto a lookup's SQL, say) would be two rules free to drift, which is the split-brain
 * issue #78 was; callers ASK this one instead.
 *
 * THE SCOPE CLAUSE is what makes resume possible at all. A second sitting mints a NEW
 * `x-session-id`, so the row's owner column names a session that no longer exists anywhere; without
 * this clause every resumed save is refused as a takeover. It is also what lets the READ filter and
 * this WRITE rule test the same fact — the row filter in the database matches
 * `ID = {{ScopeResourceID}}`, and so, here, does this.
 *
 * It takes the ROW rather than its owner column so the two arguments cannot be transposed, and it
 * now needs the row's `ID` as well for the same reason: reading it off a second argument would let
 * a caller's own id stand in for the row's.
 *
 * THE BLANK-OWNER CLAUSE IS ONLY SAFE BESIDE THE LOOKUPS. At the write, an unowned row this admits
 * was FOUND by `findResumableResponseById`, whose `SourceMetadata` client-id proof is the
 * capability — so "no owner" never actually means "any caller who can name the id". A path that
 * loads a row by a BARE id (`/remember`'s `ownsDraft` in forms-server) must demand that same proof
 * itself before treating an unowned row as the caller's; this rule alone does not.
 */
export function responseIsOurs(
  response: Pick<mjBizAppsFormsFormResponseEntityType, 'ID' | 'AnonymousSessionID'>,
  caller: ResponseCaller,
): boolean {
  const owner = foldId(response.AnonymousSessionID);
  if (owner === '' || owner === foldId(caller.sessionId)) {
    return true;
  }
  return scopeNamesResponse(response, caller);
}

/**
 * Does this caller's VERIFIED session scope name this very row?
 *
 * Split out of {@link responseIsOurs} for #193, where a second guard needed the same clause and had
 * been given a second spelling of it instead: `/remember`'s `ownsDraft` restated the ownership rule
 * MINUS this clause, so every resumed fill — whose JWT names the response and whose `x-session-id`
 * is a fresh one — was refused as a stranger and logged as an ownership violation. A clause two
 * guards share is a clause that must exist once.
 *
 * Folded exactly as the session ids are, and for a sharper reason: MJ mints a primary key
 * client-side (lowercase) while SQL Server hands the same GUID back uppercased, so a
 * case-sensitive comparison would refuse every resumed save. That skew already rejected every
 * anonymous submission once, as `version-mismatch`.
 *
 * The blank guard is not redundant with the fold: an empty scope folds to `''`, and so would a
 * row that somehow arrived without an id — matching them would admit every caller to that row.
 */
export function scopeNamesResponse(
  response: Pick<mjBizAppsFormsFormResponseEntityType, 'ID'>,
  caller: ResponseCaller,
): boolean {
  const scope = foldId(caller.scopedResponseId);
  return scope !== '' && scope === foldId(response.ID);
}

/**
 * What a refused write tells the caller. ONE sentence for every ownership failure — missing
 * header, blank header, a different session, a session belonging to some other response — so the
 * refusal cannot be used to tell those cases apart. It also says nothing about the row: naming
 * the owner, or admitting one exists, would hand back more than the caller arrived with.
 */
export const FOREIGN_RESPONSE_MESSAGE = 'This response could not be saved. Please reload the form and try again.';

/** The outcome of applying the identity columns: applied, or refused with a caller-safe message. */
interface IdentityResult {
  ok: boolean;
  message?: string;
}

/**
 * Refuse this caller if `response` — a row that already existed before this request — is not
 * theirs to touch. Returns `undefined` when they may proceed.
 *
 * ONE decision function with two call sites, and the pairing is deliberate rather than a guard
 * that got copied:
 *
 *   - {@link applyResponseIdentity} calls it because that is the narrow waist EVERY write passes
 *     through, which is what makes the gate closed by default — a path added later cannot write a
 *     response without meeting it.
 *   - the two functions that LOAD a pre-existing row call it immediately after the load, because
 *     they can return before any write happens: a row that is already terminal short-circuits to
 *     an idempotent no-op, and answering that for somebody else's response tells a caller its
 *     status. Waiting for the write seam would be too late for a decision about a read.
 *
 * This is the only thing that REFUSES. The submit pipeline's dedupe reads {@link responseIsOurs}
 * directly (#100/#101) and, when the answer is no, simply declines to recognise the row as its
 * caller's repeat — it falls through to the write, where this refuses it. One rule, one refusal,
 * and a read path that narrows what it will claim rather than growing a second gate of its own.
 */
function refuseIfNotOurs(
  response: mjBizAppsFormsFormResponseEntity,
  inputs: PersistenceInputs,
): IdentityResult | undefined {
  if (responseIsOurs(response, callerOf(inputs))) {
    return undefined;
  }
  // Logged with the row and version, never with either session id: the operator needs to know
  // WHICH response someone tried to take over, and the victim's correlator is not theirs to
  // spread through the log to get it.
  LogError(
    `[Forms] refused a write to response ${response.ID} on form version ${inputs.formVersionId}: ` +
      `the row belongs to a different anonymous session.`,
  );
  return { ok: false, message: FOREIGN_RESPONSE_MESSAGE };
}

/**
 * The columns that describe the response whether or not it is finished — AND the one gate that
 * decides whether this caller may describe it at all.
 *
 * Split from {@link applyResponseOutcome} so the row can exist, and hold everything true about
 * it, before anything claims it was submitted.
 *
 * The ownership check lives HERE, and deliberately not in the lookups that resolve which row to
 * write (issue #78). Those lookups were where it used to live, and being there made it opt-in:
 * the caller chose which lookup ran by deciding whether to send `x-session-id`, and one of the
 * two asked nothing about ownership. Worse, a caller who missed EVERY lookup still reached a
 * foreign row — persistence adopts the client id as the primary key, so the CREATE collided and
 * `reconcileDuplicate` picked the victim's row up with no check of its own. A gate in front of
 * one lookup could never have covered that path, because that path performs no lookup.
 *
 * This function is the narrow waist all three writes pass through — CREATE, UPDATE/PROMOTE, and
 * duplicate-key recovery — and it is the only place `AnonymousSessionID` is written. So a lookup
 * added later inherits the check by construction rather than by remembering to repeat it.
 */
function applyResponseIdentity(
  response: mjBizAppsFormsFormResponseEntity,
  inputs: PersistenceInputs,
): IdentityResult {
  const refusal = refuseIfNotOurs(response, inputs);
  if (refusal) {
    return refusal;
  }
  response.FormID = inputs.formId;
  // PINNED, write-once (identified-respondents plan Task A3): a response stays on the version it started under,
  // so only a row being created takes the version — an existing row keeps the one it was answered
  // under. The engine already saves against that version; this is what keeps a write that adopts a
  // row (a recipient claim, a duplicate-key recovery) from relabelling it.
  if (!response.FormVersionID) {
    response.FormVersionID = inputs.formVersionId;
  }
  // WRITE-ONCE, and stored in the SAME normalized form the ownership check compares. Two rules,
  // and the second is what keeps the first honest.
  //
  // Write-once: a row's owner is stamped when it is created and never rewritten. The guard above
  // has already established the row is unowned or ours, and overwriting it in the "ours" case
  // would only churn the stored casing. The case that made this matter is the one it now
  // forecloses — an adopting write used to assign the CALLER's session unconditionally, so a
  // takeover by a caller with no header blanked the ownership record on its way past, turning a
  // takeover into a permanent one the real respondent could never resume.
  //
  // Normalized: storing the RAW header let the column hold a value that does not mean what it
  // looks like. `x-session-id: '   '` stored three spaces, which `foldId` reads back as
  // "no owner" — a row that appears owned, is not, and is adoptable by anyone holding its id.
  // Storing what we compare removes the gap rather than adding a second place that has to
  // remember to trim.
  if (foldId(response.AnonymousSessionID) === '') {
    response.AnonymousSessionID = foldId(inputs.sessionId);
    // WRITE-ONCE TOO, and for a reason that only became visible once a row could outlive its
    // session (#138). These used to be rewritten on EVERY save, which was harmless while every
    // save came from the sitting that created the row. After a resume it is not: the owner column
    // names the first sitting while the metadata would name the second, and `StartedAt` would walk
    // forward to whenever the respondent came back — so a form's "time to complete" measured the
    // last sitting rather than the whole fill.
    //
    // Stamped inside the SAME guard as the owner, deliberately: "this row has no owner yet" is
    // exactly "this is the first write", and deriving it twice would be two conditions free to
    // disagree. The `clientResponseId` proof in `SourceMetadata` stays correct because the widget
    // adopts the row id on resume, which IS the first sitting's client id.
    if (inputs.startedAt) {
      response.StartedAt = new Date(inputs.startedAt);
    }
    response.SourceMetadata = JSON.stringify(inputs.sourceMetadata);
  } else {
    const disqualifiedByScreenId = readDisqualifiedByScreenId(inputs.sourceMetadata);
    if (disqualifiedByScreenId) {
      // Disqualification is unknown at first write when the respondent autosaved a Partial first
      // (#192). Preserve the write-once first-sitting metadata while stamping the knockout screen.
      response.SourceMetadata = mergeDisqualifiedByScreenId(response.SourceMetadata, disqualifiedByScreenId);
    }
  }
  stampFormDistribution(response, inputs.distributionId);
  // Write-once like the owner: a response attributed to a person stays attributed to them.
  if (inputs.respondentPersonId && !response.RespondentPersonID) {
    response.RespondentPersonID = inputs.respondentPersonId;
  }
  return { ok: true };
}

/** Extract a non-empty `disqualifiedByScreenId` from a `JSONValue` metadata payload. */
function readDisqualifiedByScreenId(sourceMetadata: JSONValue): string | undefined {
  if (!sourceMetadata || typeof sourceMetadata !== 'object' || Array.isArray(sourceMetadata)) {
    return undefined;
  }
  const value = sourceMetadata.disqualifiedByScreenId;
  return typeof value === 'string' && value.trim() !== '' ? value : undefined;
}

/**
 * Stamp `disqualifiedByScreenId` onto an existing row's `SourceMetadata` without overwriting the
 * write-once first-sitting fields (`clientResponseId`, `ipHash`, `userAgent`, etc.).
 */
function mergeDisqualifiedByScreenId(existing: string | null | undefined, screenId: string): string {
  if (existing) {
    try {
      const parsed: unknown = JSON.parse(existing);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        return JSON.stringify({ ...(parsed as Record<string, unknown>), disqualifiedByScreenId: screenId });
      }
    } catch {
      // Unparseable existing blob — replace with the minimal object carrying the knockout screen.
    }
  }
  return JSON.stringify({ disqualifiedByScreenId: screenId });
}

/**
 * The columns that CLAIM a finished submission — written only once the answers are stored.
 *
 * These two used to be set in the same pass as the identity columns, before the answers were
 * touched at all, so a response was sealed and then had its answers rewritten underneath it. A
 * failure in between left a row saying `Complete`, carrying a `SubmittedAt` and counted against
 * the quota, whose answers had been deleted and not replaced — and the dedupe gate then refused
 * the retry, because the row it was retrying against was already terminal.
 *
 * `SubmittedAt` is stamped only on a completion: a re-saved Partial must never claim it was
 * submitted, and a disqualified respondent never submitted at all.
 */
function applyResponseOutcome(response: mjBizAppsFormsFormResponseEntity, inputs: PersistenceInputs): void {
  response.Status = statusFor(inputs);
  if (inputs.complete && !inputs.disqualified) {
    response.SubmittedAt = new Date();
  }
}

/** CREATE a new parent FormResponse row; returns it or a failure. */
async function createResponse(
  provider: DatabaseProviderBase,
  inputs: PersistenceInputs,
  contextUser: UserInfo,
): Promise<SaveResponseResult> {
  const response = await provider.GetEntityObject<mjBizAppsFormsFormResponseEntity>(
    FORMS_ENTITY.FormResponse,
    contextUser,
  );
  response.NewRecord();
  // Adopt the client-generated id as the primary key so every later autosave/submit carrying
  // the same id upserts THIS row (works even with a blank session — see PersistenceInputs).
  const adoptedId = isValidUuid(inputs.clientResponseId) ? (inputs.clientResponseId as string) : undefined;
  if (adoptedId) {
    response.ID = adoptedId;
  }
  // A brand-new record has no stored owner, so this can only refuse once the row already exists —
  // which on this path means the duplicate-key recovery below. Checked anyway rather than assumed:
  // the assumption is exactly what a future change to `NewRecord()`/defaults would quietly break.
  const identity = applyResponseIdentity(response, inputs);
  if (!identity.ok) {
    return { ok: false, message: identity.message };
  }
  // Deliberately NOT the submission's real status: a row must exist before its answers can name
  // it, so it starts as a draft and is sealed once they are stored. See `applyResponseOutcome`.
  response.Status = 'Partial';
  if (await response.Save()) {
    return { ok: true, entity: response, pendingSeal: true, countable: countsCompletion(inputs), createdByThisSave: true };
  }
  // Save failed. If a CONCURRENT request already created the row at our adopted client id, the
  // dedupe/adopt SELECTs missed it (they ran before that insert committed) and we collided on
  // the PK. Recover by reconciling with the existing row — an idempotent upsert under the race
  // that the DB primary key, not the pre-write lookups, is what actually serializes.
  if (adoptedId && isDuplicateKeyError(response)) {
    return reconcileDuplicate(provider, inputs, adoptedId, contextUser);
  }
  return { ok: false, message: logSaveFailure('creating', FORMS_ENTITY.FormResponse, response) };
}

/**
 * Reconcile with a row that a concurrent request created at our adopted client id (recovering
 * from the duplicate-key collision in {@link createResponse}). Loads the existing row and:
 *   - if it is already Complete, leaves it untouched (terminal — never downgrade to Partial, and
 *     never double-count/re-write answers): the concurrent final submit already won;
 *   - otherwise applies this submission's fields (updating a Partial in place, or promoting it to
 *     Complete) and counts once only when it newly transitions to Complete.
 */
async function reconcileDuplicate(
  provider: DatabaseProviderBase,
  inputs: PersistenceInputs,
  existingResponseId: string,
  contextUser: UserInfo,
): Promise<SaveResponseResult> {
  // The same turn `updateResponse` takes: a THIRD concurrent writer may be promoting the row we
  // collided with, and its seal must be visible before we judge the row.
  await lockResponseRow(provider, existingResponseId, contextUser);
  const response = await provider.GetEntityObject<mjBizAppsFormsFormResponseEntity>(
    FORMS_ENTITY.FormResponse,
    contextUser,
  );
  if (!(await response.Load(existingResponseId))) {
    // The colliding row could not be loaded (vanished again) — surface the original failure.
    return { ok: false, message: 'Failed to save form response (duplicate id could not be reconciled).' };
  }
  // BEFORE the terminal branch, not after it. That branch answers `success: true` with the row's
  // id and status without writing anything, so reaching it with somebody else's response reports
  // their submission's status back to a caller who only had its id.
  const foreign = refuseIfNotOurs(response, inputs);
  if (foreign) {
    return foreign;
  }
  if (isTerminalStatus(response.Status)) {
    // Terminal (Complete or Disqualified): a concurrent request already sealed this response —
    // never downgrade it, never rewrite its answers. Return it as-is.
    return { ok: true, entity: response, pendingSeal: false, countable: false, skipAnswers: true };
  }
  // The existing row is Partial: update it in place, or promote it to Complete. It was never
  // counted as a Partial, so a promotion counts once here. The identity columns are applied now
  // and the row is SEALED later, once its answers are stored.
  //
  // This is the collision route into a FOREIGN row, and the reason the ownership gate cannot live
  // in the lookups: a caller presenting someone else's response id under a different session id
  // matches no lookup at all, falls through to CREATE, and arrives here holding the victim's row.
  const identity = applyResponseIdentity(response, inputs);
  if (!identity.ok) {
    return { ok: false, message: identity.message };
  }
  return { ok: true, entity: response, pendingSeal: true, countable: countsCompletion(inputs) };
}

/**
 * Take the update lock on a response row for the rest of the caller's transaction — BEFORE the row
 * is read to decide whether it is still a draft (review finding 2, #303 Task 8).
 *
 * The terminal check below is a read, and under READ_COMMITTED_SNAPSHOT (a host requirement) a plain
 * read never waits: two concurrent finals for ONE draft — a retry while the first is in flight —
 * both saw `Partial`, both promoted it, and both took a quota slot. With the lock, the second waits
 * until the first commits; its read then runs after that commit, sees the seal, and becomes the
 * idempotent no-op it should be. Proven on SQL Server by `FormSubmissionEngine.integration.spec.ts`.
 *
 * On SQL Server the lock is `spFormResponseLockRow` (#338): MJ's runtime roles may EXECUTE a
 * procedure but hold no rights on the base table, and a lock taken inside the EXEC is still held by
 * the caller's transaction. PostgreSQL keeps the raw `FOR UPDATE`.
 *
 * A database error propagates: the caller's transaction rolls back on it like any other.
 */
export async function lockResponseRow(provider: DatabaseProviderBase, responseId: string, contextUser: UserInfo): Promise<void> {
  const entity = provider.EntityByName(FORMS_ENTITY.FormResponse);
  if (!entity) {
    throw new Error(`"${FORMS_ENTITY.FormResponse}" is not in this host's metadata, so response ${responseId} cannot be locked.`);
  }
  if (provider.PlatformKey !== 'postgresql') {
    const lock = procedureCallInSchema(provider, entity.SchemaName, 'spFormResponseLockRow', { ID: responseId });
    await provider.ExecuteSQL(lock, undefined, undefined, contextUser);
    return;
  }
  const q = (name: string): string => provider.QuoteIdentifier(name);
  const table = provider.QuoteSchemaAndView(entity.SchemaName, entity.BaseTable);
  await provider.ExecuteSQL(`SELECT ${q('ID')} FROM ${table} WHERE ${q('ID')} = ${quoteSqlString(responseId)} FOR UPDATE`, undefined, undefined, contextUser);
}

/**
 * What a write that met a SEALED row may do — read under the response row lock, so two devices'
 * edits are decided one at a time (identified-respondents plan Task A4):
 *   - a FINAL save naming the revision that is open for editing (`EditOpenRevision` set and equal to
 *     `SubmissionRevision`) is an accepted edit: its answers replace the stored ones and the revision
 *     moves on (in {@link persistSubmission});
 *   - a final naming an OLDER revision whose answers differ from the stored ones is a conflict —
 *     another device's edit won — and writes nothing;
 *   - anything else (a partial, a plain final, a retry of the accepted edit, a Disqualified row) is
 *     today's idempotent no-op.
 * A stored-answer read that fails is a failure, never a guess in either direction.
 */
async function decideSealedWrite(
  provider: DatabaseProviderBase,
  response: mjBizAppsFormsFormResponseEntity,
  inputs: PersistenceInputs,
  contextUser: UserInfo,
): Promise<SaveResponseResult> {
  const noOp: SaveResponseResult = { ok: true, entity: response, pendingSeal: false, countable: false, skipAnswers: true };
  const revision = inputs.editingRevision;
  if (!inputs.complete || inputs.disqualified || revision === undefined || response.Status !== 'Complete') {
    return noOp;
  }
  const stored = response.SubmissionRevision;
  if (response.EditOpenRevision !== null && revision === stored) {
    return { ok: true, entity: response, pendingSeal: false, countable: false, resubmit: true };
  }
  if (revision >= stored) {
    return noOp;
  }
  const current = await loadStoredAnswerRows(provider, response.ID, contextUser);
  if (!current) {
    return { ok: false, message: SAVE_FAILED_MESSAGE };
  }
  return answersMatchStored(inputs.answers, current) ? noOp : { ok: true, entity: response, pendingSeal: false, countable: false, conflict: true };
}

/** UPDATE/PROMOTE an existing parent FormResponse row in place; returns it or a failure. */
async function updateResponse(
  provider: DatabaseProviderBase,
  inputs: PersistenceInputs,
  existingResponseId: string,
  contextUser: UserInfo,
): Promise<SaveResponseResult> {
  await lockResponseRow(provider, existingResponseId, contextUser);
  const response = await provider.GetEntityObject<mjBizAppsFormsFormResponseEntity>(
    FORMS_ENTITY.FormResponse,
    contextUser,
  );
  if (!(await response.Load(existingResponseId))) {
    // The row vanished between lookup and save — fall back to creating a fresh one.
    return createResponse(provider, inputs, contextUser);
  }
  // Same reason as in `reconcileDuplicate`: the terminal branch below returns a status without
  // writing, so ownership has to be settled before it, not at the write seam.
  const foreign = refuseIfNotOurs(response, inputs);
  if (foreign) {
    return foreign;
  }
  // Sealed since the caller looked it up: leave it exactly as it is. The lookups that produce
  // `existingResponseId` all filter on `RESUMABLE_RESPONSE_STATUSES`, so arriving here means the row WAS a
  // partial a moment ago — a knockout flush, a second tab or a retry landing in between is the
  // whole window. Without this the row was downgraded, its answers deleted and rewritten, and
  // the quota counted it again, because the promotion check below asks only about `Complete`.
  // `reconcileDuplicate` has always made this check; this is the path that never learned it.
  //
  // One exception, decided HERE because only here is the row read under its lock: an owner's edit of
  // a submitted response (identified-respondents plan A4) — see `decideSealedWrite`.
  if (isTerminalStatus(response.Status)) {
    return decideSealedWrite(provider, response, inputs, contextUser);
  }
  // The row is `Partial` — the guard above is exhaustive over every other status — so this write
  // can only ever be an update in place or a promotion, and a promotion counts once. The old
  // `!wasComplete` term was unreachable the moment that guard landed; leaving it would have read
  // like a live safeguard.
  //
  // `existingResponseId` arrives from whichever lookup resolved it, and the ownership gate below
  // is what makes that safe for all of them — including the client-id lookup, which asks only
  // that the row carry the id and not who it belongs to.
  const identity = applyResponseIdentity(response, inputs);
  if (!identity.ok) {
    return { ok: false, message: identity.message };
  }
  return { ok: true, entity: response, pendingSeal: true, countable: countsCompletion(inputs) };
}

/** Map one validated answer onto the FormResponseAnswer typed columns and Save it. */
async function saveAnswer(
  provider: DatabaseProviderBase,
  responseId: string,
  validated: ValidatedAnswer,
  contextUser: UserInfo,
): Promise<SaveAnswerResult> {
  const answer = await provider.GetEntityObject<mjBizAppsFormsFormResponseAnswerEntity>(
    FORMS_ENTITY.FormResponseAnswer,
    contextUser,
  );
  answer.NewRecord();
  answer.ResponseID = responseId;
  answer.QuestionID = validated.question.id;
  const unstorable = applyAnswerValue(answer, validated);
  if (unstorable) {
    return { ok: false, message: unstorable };
  }

  if (!(await answer.Save())) {
    return {
      ok: false,
      message: logSaveFailure(`inserting (question ${validated.question.id})`, FORMS_ENTITY.FormResponseAnswer, answer),
    };
  }
  return { ok: true };
}

/**
 * Copy the populated typed value(s) from the input onto the answer entity, or say why one of
 * them cannot go on.
 *
 * The date column is the one that can refuse. `dateValue` is a GraphQL `String` and `DateValue`
 * is a `DATETIMEOFFSET`, so the string is parsed here through the contract's
 * {@link dateAnswerInstant} — the same parse validation accepted it with. This used to be a bare
 * `new Date(input.dateValue)`, and `new Date('14:30')` (a `Time` answer, as its control emits
 * it) is an Invalid Date that the provider's `toISOString()` turns into `RangeError: Invalid
 * time value` from inside `Save()`, attributed to no question (#116).
 *
 * EVERY branch tests `!= null`, not `!== undefined`, because absent and null mean the same thing
 * here — "this answer does not use this column" — and the transport really does deliver both.
 * Measured against the running API: a field OMITTED from the mutation arrives as `undefined`, and
 * a field a client sends explicitly as `null` arrives as `null`. (A comment elsewhere in this
 * package claims omission is coerced to null; it is not, and the two behave differently.) Only an
 * explicit null was ever a problem, and it was a problem twice:
 *
 *   - `dateValue` PARSES before assigning, so a null reached `text.trim()` and threw `TypeError`
 *     out of the anonymous public mutation as an INTERNAL_SERVER_ERROR.
 *   - `jsonValue` STRINGIFIES before assigning, and `JSON.stringify(null)` is the four-character
 *     string `'null'` — not SQL NULL. `collapseAnswer` then reads that row as an ANSWERED question
 *     whose value is null, which no reader can distinguish from a real answer. Quieter than the
 *     crash and worse to diagnose.
 *
 * The other four assign the transport value straight through, where writing a null would be
 * harmless — but they test the same way regardless, because a rule that holds for four of six
 * columns is a rule the next reader has to check rather than know. `parseJsonValue` in
 * `input-mapping.ts` carries the same `== null` guard for the same reason, added after
 * `null.trim()` first shipped.
 *
 * Validation already refuses an unstorable date on every mode. Checking again here is
 * deliberate, not belt-and-braces: validation judges the column a question's TYPE routes to,
 * and a caller can post `dateValue` on a question of any type — so this is the only guard on
 * that path, and a bad value there gets a message naming the question instead of a throw.
 */
function applyAnswerValue(
  answer: mjBizAppsFormsFormResponseAnswerEntity,
  { question, input }: ValidatedAnswer,
): string | undefined {
  if (input.textValue != null) {
    answer.TextValue = input.textValue;
  }
  if (input.numericValue != null) {
    answer.NumericValue = input.numericValue;
  }
  if (input.dateValue != null) {
    const instant = dateAnswerInstant(question.type, input.dateValue);
    if (!instant) {
      const kind = question.type === 'Time' ? 'time' : 'date';
      return `Answer to "${question.prompt}" is not a valid ${kind}.`;
    }
    answer.DateValue = instant;
  }
  if (input.booleanValue != null) {
    answer.BooleanValue = input.booleanValue;
  }
  if (input.jsonValue != null) {
    answer.JSONValue = JSON.stringify(input.jsonValue);
  }
  if (input.fileId != null) {
    answer.FileID = input.fileId;
  }
}

/**
 * Bring a response's stored answers in line with the submission — WRITE FIRST, DELETE LAST.
 *
 * This used to delete every stored answer and re-insert the whole set, which rewrote everything on
 * every save (N deletes and N inserts per debounced autosave) and — while the submit had no
 * transaction — left a window in which a sealed response held NEITHER its old answers nor its new
 * ones after a failure in between.
 *
 * The submit now runs in one transaction (#303 Task 8), so a failure here rolls back the whole save
 * and that window is closed by the transaction, not by this order. The order is kept anyway, for
 * the cost reason: every incoming answer is written by reusing the row that already holds that
 * question, and only the rows the submission no longer carries are deleted — so an unchanged
 * autosave writes nothing it did not have to.
 */
async function reconcileAnswers(
  provider: DatabaseProviderBase,
  responseId: string,
  answers: ValidatedAnswer[],
  contextUser: UserInfo,
): Promise<SaveAnswerResult> {
  const existing = await provider.RunView<mjBizAppsFormsFormResponseAnswerEntityType>(
    {
      EntityName: FORMS_ENTITY.FormResponseAnswer,
      ExtraFilter: `ResponseID=${quoteSqlString(responseId)}`,
      ResultType: 'entity_object',
      // A capped read would hide stored answers and reconcile would insert duplicates of them.
      IgnoreMaxRows: true,
    },
    contextUser,
  );
  if (!existing.Success) {
    LogError(`[Forms] reading the stored answers of response ${responseId} failed: ${existing.ErrorMessage}`);
    return { ok: false, message: SAVE_FAILED_MESSAGE };
  }

  const stale = new Map<string, mjBizAppsFormsFormResponseAnswerEntity>();
  for (const row of existing.Results) {
    const answer = row as unknown as mjBizAppsFormsFormResponseAnswerEntity;
    // Last one wins on a duplicate: the row store should hold at most one answer per question,
    // and if it somehow holds two, keeping one and deleting the other is the repair.
    stale.set(foldId(answer.QuestionID), answer);
  }

  for (const validated of answers) {
    const held = stale.get(foldId(validated.question.id));
    stale.delete(foldId(validated.question.id));
    const result = held
      ? await rewriteAnswer(held, validated)
      : await saveAnswer(provider, responseId, validated, contextUser);
    if (!result.ok) {
      return result;
    }
  }

  // LAST, and only what the submission no longer carries — a question hidden by a rule, or an
  // answer cleared. Everything the respondent still has an answer for is already stored.
  for (const orphan of stale.values()) {
    if (!(await orphan.Delete())) {
      return {
        ok: false,
        message: logSaveFailure(`deleting (question ${orphan.QuestionID})`, FORMS_ENTITY.FormResponseAnswer, orphan),
      };
    }
  }
  return { ok: true };
}

/**
 * Overwrite the answer already stored for this question.
 *
 * Every typed column is cleared first. `applyAnswerValue` only writes the columns the input
 * populates, which is correct on a fresh row where the rest are null — on a REUSED row it would
 * leave the previous answer's column behind, so a question whose answer changed from text to a
 * number would end up holding both, and `answerValueOf`'s precedence would read back the stale
 * one.
 */
async function rewriteAnswer(
  answer: mjBizAppsFormsFormResponseAnswerEntity,
  validated: ValidatedAnswer,
): Promise<SaveAnswerResult> {
  answer.TextValue = null;
  answer.NumericValue = null;
  answer.DateValue = null;
  answer.BooleanValue = null;
  answer.JSONValue = null;
  answer.FileID = null;
  const unstorable = applyAnswerValue(answer, validated);
  if (unstorable) {
    return { ok: false, message: unstorable };
  }
  if (!(await answer.Save())) {
    return {
      ok: false,
      message: logSaveFailure(`rewriting (question ${validated.question.id})`, FORMS_ENTITY.FormResponseAnswer, answer),
    };
  }
  return { ok: true };
}

/**
 * The file ids among a submission's answers, in answer order.
 *
 * Named apart from `dispatch-automation.ts`'s `fileAnswerIds` on purpose: same idea, different
 * input entirely (validated submission input here, collapsed `CanonicalAnswers` there), so they
 * cannot share an implementation and one name across both would suggest they could.
 */
function submittedFileIds(answers: ValidatedAnswer[]): string[] {
  return (answers || []).map((a) => a.input.fileId).filter((id): id is string => Boolean(id));
}

/**
 * Make the response record's ATTACHMENTS match its file answers (best-effort; logs, never fails).
 *
 * A file answer already stores its `MJ: Files` id on the answer row, but MJ's attachments panel
 * does not read answer rows — it reads `FileEntityRecordLink` for (EntityID, RecordID). Without
 * this write a respondent's résumé is stored, downloadable, and invisible on the response.
 *
 * Best-effort: the attachments panel is a convenience over answers that are already stored, so a
 * link that cannot be written is logged rather than allowed to refuse the respondent's save. The
 * reconciler returns its failures rather than throwing, so there is nothing to catch — only
 * something to log. Its writes ride the caller's transaction like everything else here.
 */
async function attachResponseFiles(
  provider: DatabaseProviderBase,
  inputs: PersistenceInputs,
  responseId: string,
  contextUser: UserInfo,
): Promise<void> {
  const entity = provider.EntityByName(FORMS_ENTITY.FormResponse);
  if (!entity) {
    console.warn(`[forms] Cannot attach files to response ${responseId}: "${FORMS_ENTITY.FormResponse}" is not in metadata.`);
    return;
  }
  const result = await syncFileLinks(new MJFileLinkGateway(provider, contextUser), {
    // The link table keys on the entity's ROW ID, not its name — which is also what the panel
    // filters on, so the two have to agree exactly.
    target: { entityId: entity.ID, recordId: responseId },
    fileIds: submittedFileIds(inputs.answers),
    responseId,
  });
  for (const failure of result.failures) {
    console.warn(`[forms] Response ${responseId}: ${failure}`);
  }
}

/**
 * Save the response and all its answers. CREATE (default), or UPDATE/PROMOTE when
 * `existingResponseId` is set — in which case the existing row's answers are REPLACED so
 * repeated Partial autosaves stay idempotent (Task 4). `completedNow` is true only when the
 * resulting row is Complete AND this is not merely re-completing an already-counted row —
 * promotion counts once because the Partial was never counted. Run inside a transaction.
 */
export async function persistSubmission(
  provider: DatabaseProviderBase,
  inputs: PersistenceInputs,
  contextUser: UserInfo,
): Promise<PersistenceResult> {
  const isUpsert = Boolean(inputs.existingResponseId);
  const saved = isUpsert
    ? await updateResponse(provider, inputs, inputs.existingResponseId as string, contextUser)
    : await createResponse(provider, inputs, contextUser);
  if (!saved.ok || !saved.entity) {
    return { outcome: 'failed', message: saved.message ?? SAVE_FAILED_MESSAGE };
  }
  const responseId = saved.entity.ID;
  const revision = saved.entity.SubmissionRevision || 1;

  // A concurrent request already Completed this row (duplicate-key recovery): it is terminal, so
  // its answers and count are already recorded — return the existing id/status untouched.
  if (saved.skipAnswers) {
    return {
      outcome: 'saved',
      responseId,
      status: saved.entity.Status,
      deduped: true,
      completedNow: false,
      sourceMetadata: saved.entity.SourceMetadata,
      submissionRevision: revision,
      createdByThisSave: false,
      ownerSessionId: saved.entity.AnonymousSessionID ?? null,
    };
  }
  if (saved.conflict) {
    return { outcome: 'conflict', responseId, submissionRevision: revision };
  }

  // One pass for both paths. A fresh CREATE has nothing stored, so this inserts; an upsert or a
  // duplicate-key recovery reuses the rows already there. The `replacedExisting` branch that used
  // to gate a wholesale clear is gone with it — see `reconcileAnswers` for why nothing is deleted
  // until every incoming answer is safely written.
  const written = await reconcileAnswers(provider, responseId, inputs.answers, contextUser);
  if (!written.ok) {
    return { outcome: 'failed', message: written.message ?? SAVE_FAILED_MESSAGE };
  }

  // SEALED LAST. Until this line the row is a draft: whatever went wrong above, it never claimed
  // to be a submission it does not have the answers for, and it stays resumable so the retry the
  // respondent makes lands on it instead of being turned away by the dedupe gate.
  if (saved.pendingSeal) {
    applyResponseOutcome(saved.entity, inputs);
    if (!(await saved.entity.Save())) {
      return { outcome: 'failed', message: logSaveFailure('sealing', FORMS_ENTITY.FormResponse, saved.entity) };
    }
  }
  if (saved.resubmit) {
    return completeResubmit(provider, inputs, saved.entity, contextUser);
  }

  // Recipient status hook (identified-respondents plan Task A5): Started and Submitted are written INSIDE the
  // save transaction, next to the response write, not after commit.
  if (!(await advanceRecipientStatusInTransaction(provider, inputs, contextUser))) {
    return { outcome: 'failed', message: SAVE_FAILED_MESSAGE };
  }

  // Runs on partial saves too: a respondent who uploaded on page one should see the file on the
  // response before they finish. Reconciling from the CURRENT answers is what makes the upsert
  // and promotion paths need no special casing here — a replaced or removed upload is an answer
  // change, and the attachments follow the answers.
  await attachResponseFiles(provider, inputs, responseId, contextUser);

  return {
    outcome: 'saved',
    responseId,
    status: statusFor(inputs),
    completedNow: saved.countable === true,
    submissionRevision: revision,
    createdByThisSave: saved.createdByThisSave === true,
    ownerSessionId: saved.entity.AnonymousSessionID ?? null,
  };
}

/**
 * Advance the personal-link recipient's status (`Started` on a draft/knockout, `Submitted` on a
 * completion) inside the save transaction, forward-only via {@link advanceRecipientStatus}.
 */
async function advanceRecipientStatusInTransaction(
  provider: DatabaseProviderBase,
  inputs: PersistenceInputs,
  contextUser: UserInfo,
): Promise<boolean> {
  const recipientId = inputs.recipientId?.trim();
  if (!recipientId) {
    return true;
  }
  const recipient = await provider.GetEntityObject<mjBizAppsFormsFormDistributionRecipientEntity>(
    FORMS_ENTITY.DistributionRecipient,
    contextUser,
  );
  if (!(await recipient.Load(recipientId))) {
    const raw = recipient.LatestResult?.CompleteMessage ?? NO_PROVIDER_DETAIL;
    LogError(`[Forms] loading recipient ${recipientId} to advance status failed: ${withoutQueryEcho(raw)}`);
    return true;
  }
  const target = inputs.complete && !inputs.disqualified ? 'Submitted' : 'Started';
  if (!advanceRecipientStatus(recipient, target)) {
    return true;
  }
  if (!(await recipient.Save())) {
    const raw = recipient.LatestResult?.CompleteMessage ?? NO_PROVIDER_DETAIL;
    LogError(`[Forms] updating recipient ${recipientId} status to ${target} failed: ${withoutQueryEcho(raw)}`);
    return false;
  }
  return true;
}

/**
 * Close an accepted edit, its answers already replaced: the next revision, the edit closed, the row
 * still `Complete` and counted once (no quota slot — `completedNow` stays false). `SubmittedAt` keeps
 * the first submission's instant; the revision and MJ's record changes date the edit.
 */
async function completeResubmit(
  provider: DatabaseProviderBase,
  inputs: PersistenceInputs,
  response: mjBizAppsFormsFormResponseEntity,
  contextUser: UserInfo,
): Promise<PersistenceResult> {
  response.SubmissionRevision = response.SubmissionRevision + 1;
  response.EditOpenRevision = null;
  if (!(await response.Save())) {
    return { outcome: 'failed', message: logSaveFailure('resubmitting', FORMS_ENTITY.FormResponse, response) };
  }
  await attachResponseFiles(provider, inputs, response.ID, contextUser);
  return { outcome: 'saved', responseId: response.ID, status: 'Complete', completedNow: false, resubmitted: true, submissionRevision: response.SubmissionRevision, createdByThisSave: false, ownerSessionId: response.AnonymousSessionID ?? null };
}
