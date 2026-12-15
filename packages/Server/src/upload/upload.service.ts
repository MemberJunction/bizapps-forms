/**
 * Core logic for the public file-upload endpoint (Task 3), factored out of the Express
 * middleware so it is fully unit-testable (auth + storage injected).
 *
 * Contract enforced here (fail-closed at every gate):
 *   1. Anonymous scope — the session must hold CanCreate on `Form Response Answers`
 *      (reuses {@link checkRespondentScope}, the SAME guard the submit pipeline uses).
 *   2. A file must be present, within the size cap, and of an allowed content type.
 *   3. Context fields — a `distributionSlug` (or `distributionId`) and a `questionId` —
 *      must be present; the slug must resolve to an OPEN published distribution (so a
 *      closed/nonexistent form cannot be used as an anonymous upload dumping ground).
 *   4. Store the bytes via MJ's configured file-storage provider, creating an `MJ: Files`
 *      record, by reusing {@link FileStorageEngine.UploadFile} (the canonical MJ path that
 *      does "store bytes + create File row + set ProviderKey/Status"). We do NOT roll our
 *      own S3/disk code.
 *
 * The returned `fileId` is the `MJ: Files` record ID the widget submits as the answer's
 * `FileID` (that column already exists on FormResponseAnswer).
 */
import { LogError, LogStatus, Metadata } from '@memberjunction/core';
import type { UserInfo } from '@memberjunction/core';
import { answerColumnFor, isFormQuestionType, quoteSqlString } from '@mj-biz-apps/forms-entities';
import { randomUUID } from 'node:crypto';
import { inspect } from 'node:util';


import type { mjBizAppsFormsFormUploadEntity } from '@mj-biz-apps/forms-entities';
import { redactStorageKey } from '../storage/read-object.js';
import { contentTypeAllowed, getUploadConfig, uploadTooLargeMessage } from './config.js';
import type { ParsedFile } from './multipart.js';
import type { StageTimer } from '../http/stage-timer.js';
import {
  checkEmbedOrigin,
  checkRespondentScope,
  FOREIGN_ORIGIN_MESSAGE,
  FORM_UNAVAILABLE_MESSAGE,
  FORMS_ENTITY,
  isTerminalResponseStatus,
  resolveLinkVersion,
  resolvePublishedDefinition,
  REVOKED_RECIPIENT_REFUSAL,
  type FormResponseStatus,
  withoutQueryEcho,
  type DefinitionRunViewProvider,
  type ResolvedDefinition,
  type ScopeMetadataProvider,
} from '@mj-biz-apps/forms-core-entities-server';

/** What the service needs about the just-parsed request. */
export interface UploadRequest {  // case-violation-ok-legacy-back-compat: Legacy exported type contract (>14d) — renaming breaks consumers
  file: ParsedFile | undefined;
  distributionSlug: string | undefined;
  distributionId: string | undefined;
  questionId: string | undefined;
  /**
   * The widget's client-minted response id.
   *
   * The primary correlation key for provenance, because the anonymous session id is documented to
   * be blank in otherwise valid flows — so keying on the session alone would leave a real
   * proportion of legitimate uploads unattributable. Optional: an older widget does not send it,
   * and lenient mode exists for exactly that rollout window.
   */
  responseId: string | undefined;
}

/** The authenticated context (from the verified magic-link session). */
export interface UploadContext {  // case-violation-ok-legacy-back-compat: Legacy exported type contract (>14d) — renaming breaks consumers
  /** The anonymous session's UserInfo (already verified by MJ's unified auth middleware). */
  contextUser: UserInfo;
  /**
   * The caller's `Origin` header, from `RequestIdentityMiddleware` via `currentRequestIdentity()`.
   *
   * Lives on the CONTEXT rather than on {@link UploadRequest} because that type holds fields parsed
   * out of the multipart body -- things the caller put in the payload -- and this is a fact about
   * the HTTP request. It mirrors `PipelineContext.requestOrigin` on the submit path for the same
   * reason, so the two doors describe the same input the same way.
   *
   * Absent in unit tests and absent for any non-browser client. Absent is a REFUSAL once a
   * distribution has authored a list and an ADMISSION when it has not; `checkEmbedOrigin` owns that
   * asymmetry and the reasoning for it.
   */
  requestOrigin?: string;
  /** Metadata provider for the anonymous-scope check (`EntityByName`/`GetUserPermisions`). */
  metadataProvider: ScopeMetadataProvider;
  /** RunView provider for resolving the distribution slug to its published definition. */
  runViewProvider: DefinitionRunViewProvider;
  /** Injectable storage engine (defaults to FileStorageEngine.Instance in the middleware). */
  storage: UploadStorageEngine;
  /**
   * The principal the File row and the provenance row are written as.
   *
   * Separate from `contextUser` on purpose: eligibility is checked against the anonymous caller,
   * and only the WRITE (and the form-status read) runs elevated. Absent means the host has no system
   * user: a configuration error, refused before anything is read or stored.
   */
  elevatedUser?: UserInfo;
  /** The anonymous session id, a fallback correlation key for provenance. */
  sessionId?: string;
  /**
   * Injectable provenance writer, matching how storage and metadata are injected here.
   *
   * Defaults to the real entity write. A seam rather than a direct `new Metadata()` because the
   * upload now FAILS CLOSED when provenance cannot be recorded — correct behaviour, but it makes
   * the whole endpoint untestable without a database unless the write can be substituted.
   */
  recordProvenance?: (input: ProvenanceRecordInput) => Promise<boolean>;
  /**
   * Records how long each stage took, for the route's `Server-Timing` header. Optional so the
   * service runs unchanged without one (every existing caller and test).
   */
  timer?: StageTimer;
}

/** Run `work` as the named stage on `ctx`'s timer, or just run it when there is no timer. */
function stage<T>(ctx: UploadContext, name: string, work: () => Promise<T>): Promise<T> {
  return ctx.timer ? ctx.timer.measure(name, work) : work();
}

/** What the provenance writer needs to record one upload. */
export interface ProvenanceRecordInput {  // case-violation-ok-legacy-back-compat: Legacy exported type contract (>14d) — renaming breaks consumers
  writer: UserInfo;
  fileId: string;
  providerKey?: string;
  distributionId: string;
  formId: string;
  questionId?: string;
  responseId?: string;
  sessionId?: string;
  uploadedByUserId?: string;
  fileName: string;
  contentType: string;
  sizeBytes: number;
}

/** The slice of `FileStorageEngine` this service depends on (lets tests inject a stub). */
export interface UploadStorageEngine {
  Config(forceRefresh?: boolean, contextUser?: UserInfo): Promise<void>;
  UploadFile(options: {
    content: Buffer;
    fileName: string;
    mimeType: string;
    contextUser: UserInfo;
    storageAccountId?: string;
    pathPrefix?: string;
  }): Promise<{ FileID: string; StoragePath?: string }>;
}

/** The endpoint's JSON success body (the frozen widget contract). */
export interface UploadSuccess {  // case-violation-ok-legacy-back-compat: Legacy exported type contract (>14d) — renaming breaks consumers
  fileId: string;
  name: string;
  size: number;
  contentType: string;
}

/** A typed failure carrying the HTTP status the middleware should return. */
export interface UploadFailure {  // case-violation-ok-legacy-back-compat: Legacy exported type contract (>14d) — renaming breaks consumers
  status: number;
  error: string;
}

/** Flat result union (non-discriminated) — safe field access under non-strictNullChecks. */
export interface UploadResult {  // case-violation-ok-legacy-back-compat: Legacy exported type contract (>14d) — renaming breaks consumers
  ok: boolean;
  success?: UploadSuccess;
  failure?: UploadFailure;
}

/** Anchored, no `m` flag: a trailing newline or surrounding whitespace is not a GUID. */
const GUID_SHAPE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function fail(status: number, error: string): UploadResult {
  return { ok: false, failure: { status, error } };
}

/**
 * The one sentence a respondent reads when their file could not be stored (#142). Authored here,
 * never derived from the failure: the route is reachable with the session a public form link mints,
 * the widget shows a body's `error` verbatim, and what storage throws is OPERATOR text — an account,
 * an endpoint, a bucket, a credential error, and from MJ's own `UploadFile` the object path ending in
 * the respondent's file name. That text goes to the log, with the file name redacted, instead.
 */
export const UPLOAD_FAILED_MESSAGE = 'Your file could not be uploaded. Please try again.';

/**
 * Run the full upload flow. Pure of Express — the middleware supplies the parsed request +
 * verified context and maps the {@link UploadResult} to an HTTP response.
 */
export async function runUpload(ctx: UploadContext, req: UploadRequest): Promise<UploadResult> {  // case-violation-ok-legacy-back-compat: Legacy public API (>14d) — preserved for backwards compatibility
  // 1. Anonymous scope: must be able to create response answers (same guard as submit).
  const scope = checkRespondentScope(ctx.metadataProvider, ctx.contextUser);
  if (!scope.allowed) {
    return fail(403, scope.reason ?? 'Not authorized to upload.');
  }

  // 2. File presence + size + type (fail-closed).
  const fileCheck = validateFile(req.file);
  if (!fileCheck.ok) {
    return fileCheck;
  }
  const file = req.file as ParsedFile;

  // 3. Context fields + the distribution must resolve to an OPEN published form.
  if (!req.questionId) {
    return fail(400, 'Missing required field "questionId".');
  }
  // `responseId` is attacker-controlled and exact-match on purpose: the widget sends a canonical GUID
  // verbatim or omits it — its own minted id (`core/client-id.ts`), or after a resume the server's
  // FormResponse ID, which arrives upper-case (`mj-form.component.ts` `adoptResume`), hence the `i`
  // flag and no other leniency. A non-GUID would only fail later, in the provenance
  // insert AFTER the bytes are stored, and make the SQL layer echo the whole batch (the respondent's
  // file name, and any line breaks in the id) into the log. Refuse it before anything is stored.
  if (req.responseId !== undefined && !GUID_SHAPE.test(req.responseId)) {
    return fail(400, 'Invalid "responseId": expected a GUID.');
  }
  const distCheck = await stage(ctx, 'resolve', () => resolveOpenDistribution(ctx, req));
  if (!distCheck.ok) {
    return distCheck;
  }

  const recipientCheck = await refuseIfRevokedRecipient(ctx, req, distCheck.resolved);
  if (!recipientCheck.ok) {
    return recipientCheck;
  }

  // 3a. Embed origin (#203). A distribution may name the browser origins permitted to use its
  //     link; this refuses everyone else, exactly as `FormSubmissionEngine`'s embed-origin gate does.
  //
  //     THIS IS THE THIRD DOOR, and it was the one the origin gate first missed. The read and the
  //     save (then `PublishedForm` / `SubmitFormResponse`, now the two respondent Remote Operations)
  //     are the two the change reasons about, because enumerating
  //     `@Query`/`@Mutation` finds them; this route is Express middleware contributed through
  //     `GetPostAuthMiddleware`, so it is invisible to that enumeration while being reachable by
  //     the same widget, on the same public path, with the same anonymous session, through the
  //     same `resolvePublishedDefinition`. Measured before this gate existed: a caller the submit
  //     refused still stored bytes and minted an `MJ: Files` row here.
  //
  //     IT CANNOT RUN EARLIER: the policy is a column on the distribution row, and step 3 above is
  //     what turns the slug into that row. It runs BEFORE `validateQuestion` and before any byte is
  //     stored.
  //
  //     IT DOES NOT PRECEDE THE RATE LIMITER, AND THAT IS THE ONE PLACE THIS DOOR DIVERGES FROM THE
  //     SUBMIT PIPELINE -- deliberately, so do not "fix" it by moving this gate earlier. On the
  //     submit path the whole sequence lives in one function, so `checkEmbedOrigin` genuinely
  //     precedes `charge` (`FormSubmissionEngine.saveResponse`) and a refused request spends no
  //     budget. Here the per-caller window is charged one layer up, in the Express middleware:
  //     `processUpload` -> `refuseIfRateLimited` (`UploadMiddleware.ts`) -> `checkUploadRateLimit`
  //     -> `FormsRateLimiter.Instance.charge` (`upload-rate-limit.ts`), all of it before
  //     `runUpload` is called at all. So an origin refusal here HAS already cost the caller
  //     one upload slot (of `FORMS_UPLOAD_IP_MAX`, default 30) whenever a peer address resolved --
  //     `checkUploadRateLimit` no-ops when it cannot derive an identity.
  //
  //     That ordering is not an oversight to correct. This gate needs the distribution, the
  //     distribution comes from the slug, and the slug is a multipart field in the BODY, which is
  //     not read until `readCappedBody` (`:145`) -- after the charge. Gating on origin first would
  //     mean buffering and parsing an untrusted body before any frequency control applied, which
  //     inverts the property that charge point exists to provide: this route's controls were added
  //     because an authenticated anonymous session could otherwise POST files without bound
  //     (storage DoS), and even the in-flight cap is ordered so a shed request is charged to nobody
  //     (`UploadMiddleware.ts:108-116`). Cheap-and-early beats precise-and-late on a door whose
  //     abuse case is volume.
  const embedOrigin = checkEmbedOrigin(distCheck.resolved?.allowedOrigins, ctx.requestOrigin);
  if (!embedOrigin.allowed) {
    // Operator gets which origin against which list; the respondent gets the one sentence the
    // submit door already uses, so a prober cannot tell the doors apart and cannot map the
    // allowlist by reading refusals.
    LogError(
      `[Forms] upload refused for ${req.distributionSlug ?? req.distributionId ?? '(no slug)'}: `
        + `${embedOrigin.reason ?? 'origin not allowed'}`,
    );
    return fail(403, FOREIGN_ORIGIN_MESSAGE);
  }

  // 3b. The response it names must not be finished — and, when it exists, it is pinned to the version
  //     it started under (identified-respondents plan Task A3), so ITS questions are the ones a file may answer.
  //     The one gate that reads a row, so every cheaper refusal has had its chance by now; before
  //     storage, because refusing after the bytes landed is how the orphaned files this gate exists
  //     for were made.
  const responseCheck = await stage(ctx, 'response', () => refuseIfResponseSealed(ctx, req, distCheck.resolved));
  if (!responseCheck.ok) {
    return responseCheck;
  }

  // 3c. The question must be a real FileUpload question on that definition. Checked BEFORE any
  // byte is stored: validating after storage is how the first live run of this path ended — bytes
  // and an `MJ: Files` row orphaned on disk while the respondent saw a 500 from the ledger insert
  // rejecting a non-GUID question id (found 2026-08-18 driving the full résumé arc, issue #49).
  const questionCheck = validateQuestion(responseCheck.target ?? distCheck.resolved, req.questionId);
  if (!questionCheck.ok) {
    return questionCheck;
  }

  // 4. Store bytes + create the MJ: Files record via the canonical MJ storage path.
  //    The ledger records the DEFINITION's spelling of the question id, not the client's: the
  //    match above is case-folded, so writing back what the caller sent would let
  //    `FormUpload.QuestionID` disagree with the published definition about which question an
  //    upload answered — and multipart field values are not trimmed (see multipart.ts), so the
  //    raw string can also carry surrounding whitespace into a uniqueidentifier column.
  return storeFile(ctx, file, req, distCheck.resolved, questionCheck.questionId);
}

/**
 * Refuse (403) an upload from a session scoped to a revoked recipient, and fail closed (503) if the
 * recipient status read fails. Runs only when the scope is not the distribution itself; a scope
 * naming a resumed response (absent from the recipients table) passes.
 */
async function refuseIfRevokedRecipient(
  ctx: UploadContext,
  req: UploadRequest,
  resolved: ResolvedUploadTarget | undefined,
): Promise<UploadResult> {
  const scope = (ctx.contextUser.MagicLinkScope?.ResourceID ?? '').trim();
  const distributionId = resolved?.distributionId;
  if (!scope || !distributionId || sameId(scope, distributionId)) {
    return { ok: true };
  }
  if (!ctx.elevatedUser) {
    // Revocation is a security check: without the elevated reader it cannot run, so refuse.
    LogError(`[Forms] upload refused for recipient ${scope}: no elevated user to read its status.`);
    return fail(503, UPLOAD_FAILED_MESSAGE);
  }
  const read = await ctx.runViewProvider.RunView<{ ID: string; Status: string }>(
    {
      EntityName: FORMS_ENTITY.DistributionRecipient,
      ExtraFilter: `ID=${quoteSqlString(scope)} AND FormDistributionID=${quoteSqlString(distributionId)}`,
      Fields: ['ID', 'Status'],
      ResultType: 'simple',
      MaxRows: 1,
    },
    ctx.elevatedUser,
  );
  if (!read.Success) {
    LogError(`[Forms] upload refused for recipient ${scope}: its status could not be read: ${read.ErrorMessage}`);
    return fail(503, UPLOAD_FAILED_MESSAGE);
  }
  if (read.Results[0]?.Status === 'Revoked') {
    LogStatus(`[Forms] upload refused for ${req.distributionSlug ?? req.distributionId ?? '(no slug)'}: ${REVOKED_RECIPIENT_REFUSAL} (${scope}).`);
    return fail(403, FORM_UNAVAILABLE_MESSAGE);
  }
  return { ok: true };
}

/**
 * What a respondent reads when their file arrives for a response that was already submitted.
 * Authored here, like {@link UPLOAD_FAILED_MESSAGE}: the widget shows a body's `error` verbatim.
 */
export const RESPONSE_ALREADY_SUBMITTED_MESSAGE =
  'This response has already been submitted, so the file was not added to it.';

/**
 * Refuse (409) an upload whose response is already sealed — Complete or Disqualified.
 *
 * Such a file can never become an answer: a sealed response is never rewritten. Storing it anyway
 * made an `MJ: Files` row and a ledger row that nothing would reference — the residue the #248 race
 * left behind, 21 rows on the dev database — while telling the respondent their upload succeeded.
 *
 * Read as the elevated user: the respondent role has no read grant on responses. No `responseId`,
 * or one with no row yet (an upload before the first autosave), passes: there is nothing sealed to
 * protect. A read that FAILS refuses with a 503, the same choice `resolveOpenDistribution` makes for
 * an unreadable form — storing a file we could not prove belongs to an open response is the thing
 * this gate exists to stop, so it does not fail open.
 *
 * Scoped to the distribution the upload already resolved, because the elevated read could otherwise
 * be used as an oracle: any anonymous caller holding a response id from ANY form would learn from
 * 409-or-200 whether it was finished. A response elsewhere reads as no row and passes, which is
 * exactly what this route did before the gate existed — the gate adds no answer outside the caller's
 * own form. The ownership rule (`responseIsOurs`) cannot be used here: the upload request carries
 * no `x-session-id`, so every owned row would read as someone else's.
 */
async function refuseIfResponseSealed(
  ctx: UploadContext,
  req: UploadRequest,
  resolved: ResolvedUploadTarget | undefined,
): Promise<UploadResult & { target?: ResolvedUploadTarget }> {
  const responseId = req.responseId;
  const distributionId = resolved?.distributionId;
  if (!responseId || !distributionId || !resolved) {
    return { ok: true };
  }
  // `runUpload` refused a non-GUID `responseId` before this point, and `distributionId` is the
  // resolved row's own key, so both are safe in the filter.
  const read = await ctx.runViewProvider.RunView<{
    ID: string;
    Status: FormResponseStatus;
    FormVersionID: string;
    EditOpenRevision: number | null;
  }>(
    {
      EntityName: FORMS_ENTITY.FormResponse,
      ExtraFilter: `ID='${responseId}' AND FormDistributionID='${distributionId}'`,
      Fields: ['ID', 'Status', 'FormVersionID', 'EditOpenRevision'],
      ResultType: 'simple',
      MaxRows: 1,
    },
    ctx.elevatedUser,
  );
  if (!read.Success) {
    LogError(`[Forms] upload refused for response ${responseId}: its status could not be read: ${read.ErrorMessage}`);
    return fail(503, UPLOAD_FAILED_MESSAGE);
  }
  const row = read.Results[0];
  const status = row?.Status;
  if (status && isTerminalResponseStatus(status) && row.EditOpenRevision == null) {
    LogStatus(`[Forms] upload refused for response ${responseId}: it is already ${status}.`);
    return fail(409, RESPONSE_ALREADY_SUBMITTED_MESSAGE);
  }
  return pinnedUploadTarget(ctx, req, resolved, row?.FormVersionID);
}

/**
 * The questions a file may answer for a response on `pinnedVersionId` (identified-respondents plan Task A3): the
 * response stays on the version it started under, so a file question the current version removed is
 * still answerable on it, and one only the current version added is not. No row, or a row on the
 * current version, keeps the target step 3 resolved. A pinned version that cannot be read refuses
 * (503) rather than validating against the wrong question list.
 */
async function pinnedUploadTarget(
  ctx: UploadContext,
  req: UploadRequest,
  resolved: ResolvedUploadTarget,
  pinnedVersionId: string | undefined,
): Promise<UploadResult & { target?: ResolvedUploadTarget }> {
  if (!pinnedVersionId || sameId(pinnedVersionId, resolved.versionId) || !ctx.elevatedUser) {
    return { ok: true };
  }
  const slug = req.distributionSlug ?? req.distributionId ?? '';
  const loaded = await resolveLinkVersion(ctx.runViewProvider, resolved.distribution, ctx.elevatedUser, { slug, pinnedVersionId });
  if (!loaded.ok || !loaded.value) {
    LogError(`[Forms] upload refused for response ${req.responseId}: its pinned version ${pinnedVersionId} could not be loaded (${loaded.failure}).`);
    return fail(503, UPLOAD_FAILED_MESSAGE);
  }
  return { ok: true, target: { ...resolved, versionId: loaded.value.version.ID, questions: questionsOf(loaded.value.definition) } };
}

/** GUIDs compared case-folded: minted lowercase on the client, returned uppercase by SQL Server. */
function sameId(a: string, b: string): boolean {
  return a.trim().toLowerCase() === b.trim().toLowerCase();
}

/** Every question of a definition, flattened across pages. */
function questionsOf(definition: ResolvedDefinition['definition']): ResolvedUploadTarget['questions'] {
  return definition.pages.flatMap((p) => p.questions.map((q) => ({ id: q.id, type: q.type })));
}

/** Enforce presence, size cap, and content-type allowlist. */
function validateFile(file: ParsedFile | undefined): UploadResult {
  if (!file) {
    return fail(400, 'No file part found in the upload.');
  }
  const cfg = getUploadConfig();
  if (file.data.length === 0) {
    return fail(400, 'Uploaded file is empty.');
  }
  if (file.data.length > cfg.maxBytes) {
    return fail(413, uploadTooLargeMessage());
  }
  if (!contentTypeAllowed(file.contentType, cfg.allowedTypes)) {
    return fail(
      415,
      `Files of type "${file.contentType}" are not accepted here. ${describeAllowedTypes(cfg.allowedTypes)}`,
    );
  }
  return { ok: true };
}

/**
 * The default provenance writer: one row in the Forms upload ledger.
 *
 * Returns false rather than throwing so the caller can fail closed with its own sentence; a throw
 * would escape `storeFile` to the middleware's generic catch, which answers "Upload failed
 * unexpectedly" and logs without the response/question context.
 */
export async function writeProvenanceRow(input: ProvenanceRecordInput): Promise<boolean> {  // case-violation-ok-legacy-back-compat: Legacy public API (>14d) — preserved for backwards compatibility
  try {
    const row = await new Metadata().GetEntityObject<mjBizAppsFormsFormUploadEntity>(
      FORMS_ENTITY.FormUpload,
      input.writer,
    );
    if (!row) {
      return false;
    }
    row.NewRecord();
    row.FileID = input.fileId;
    row.DistributionID = input.distributionId;
    row.FormID = input.formId;
    row.QuestionID = input.questionId ?? null;
    row.ResponseDraftID = input.responseId ?? null;
    row.AnonymousSessionID = input.sessionId ?? null;
    // Audit only. Every anonymous session shares one user record, so this can never be a
    // correlation key — that is what ResponseDraftID is for.
    row.UploadedByUserID = input.uploadedByUserId ?? null;
    row.ProviderKey = input.providerKey ?? null;
    row.FileName = input.fileName;
    row.ContentType = input.contentType;
    row.SizeBytes = input.sizeBytes;
    row.Status = 'Active';
    if (await row.Save()) {
      return true;
    }
    // `withoutQueryEcho`, as on the submit path: a SQL failure's diagnostic ends with the batch it ran,
    // and that batch assigns the respondent's file name to `@FileName` (kept out of logs since #290).
    LogError(`Forms upload: provenance row save failed: ${withoutQueryEcho(row.LatestResult?.CompleteMessage ?? '')}`);
    return false;
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    LogError(`Forms upload: provenance row could not be written: ${withoutQueryEcho(detail)}`);
    return false;
  }
}

/** What step 3 hands to the question check and the store step. */
interface ResolvedUploadTarget {
  distributionId: string;
  formId: string;
  /** The distribution row itself — what a pinned version is loaded against. */
  distribution: ResolvedDefinition['distribution'];
  /** The version whose questions `questions` lists: the Published one, or a response's pinned one. */
  versionId: string;
  /**
   * The distribution's raw `AllowedOrigins` column, carried out of the resolve so the gate in
   * {@link runUpload} can read it without a second query. Resolving is a QUERY; deciding who may
   * act on the result is the orchestrator's job, which is why the verdict is not taken here.
   */
  allowedOrigins: string | null | undefined;
  /** Every question on the published definition, flattened across pages. */
  questions: ReadonlyArray<{ id: string; type: string }>;
}

/**
 * Resolve the distribution slug to an open published form (rejects closed/unknown).
 *
 * Returns the resolved ids as well as the verdict, because the provenance row needs them and
 * resolving twice would leave two answers free to disagree about which form an upload belonged to.
 */
async function resolveOpenDistribution(
  ctx: UploadContext,
  req: UploadRequest,
): Promise<UploadResult & { resolved?: ResolvedUploadTarget }> {
  const slug = req.distributionSlug ?? req.distributionId;
  if (!slug) {
    return fail(400, 'Missing required field "distributionSlug" (or "distributionId").');
  }
  // The same link resolution `Forms.SaveResponse` runs (FormSubmissionEngine): an upload is refused
  // for exactly the links a save would be, archived forms included. The form's own `Status` is read
  // as the elevated principal — the respondent role has no grant on `Forms`, so without one every
  // upload would read as "form not published". That is a host configuration error, said as one.
  if (!ctx.elevatedUser) {
    LogError(
      `[Forms] upload refused for ${JSON.stringify(slug)}: MJ has no system user on this host, so the form's status cannot be read ` +
        'and the upload cannot be recorded. Check the host user configuration (UserCache.GetSystemUser).',
    );
    return fail(500, UPLOAD_FAILED_MESSAGE);
  }
  const loaded = await resolvePublishedDefinition(ctx.runViewProvider, slug, ctx.contextUser, ctx.elevatedUser);
  if (!loaded.ok || !loaded.value) {
    // The reason is for the operator; the respondent gets one fixed sentence for every reason, as
    // `Forms.SaveResponse` answers (re-review N2). A status that could not be READ is the database's
    // failure, not a missing form: a 503 with the generic upload failure, never a 404.
    LogStatus(`[Forms] upload refused for ${JSON.stringify(slug)}: ${loaded.failure ?? 'not-found'}.`);
    return loaded.failure === 'form-unreadable' ? fail(503, UPLOAD_FAILED_MESSAGE) : fail(404, FORM_UNAVAILABLE_MESSAGE);
  }
  return {
    ok: true,
    resolved: {
      distributionId: loaded.value.distribution.ID,
      formId: loaded.value.definition.formId,
      distribution: loaded.value.distribution,
      versionId: loaded.value.version.ID,
      allowedOrigins: loaded.value.distribution.AllowedOrigins,
      questions: questionsOf(loaded.value.definition),
    },
  };
}

/**
 * The uploaded-against question must exist on the published definition and be a FileUpload
 * question. Fail-closed on both: an unknown id would otherwise travel all the way to the
 * provenance insert (where a non-GUID surfaces as a raw SQL conversion error), and a non-file
 * question id would mint a ledger row the submit path can never match to a file answer.
 *
 * GUIDs are compared case-folded — minted lowercase on the client, returned uppercase by
 * SQL Server — the same boundary every other identifier in this codebase crosses.
 */
function validateQuestion(
  target: ResolvedUploadTarget | undefined,
  questionId: string,
): UploadResult & { questionId?: string } {
  const wanted = questionId.trim().toLowerCase();
  const question = target?.questions.find((q) => q.id.trim().toLowerCase() === wanted);
  if (!question) {
    return fail(400, 'Unknown "questionId" for this form.');
  }
  // Ask the question-type contract whether this answer IS a file, rather than naming one type.
  // The hardcoded 'FileUpload' rejected every Doodle upload with a 400 — the pad exports a
  // PNG and sends it down this exact route, so the respondent drew something and got
  // "Upload failed (HTTP 400)" underneath it with nothing to do about it. Both types declare
  // `answerColumn: 'file'`, which is the property this guard was always reaching for: the
  // ledger row must match a file answer at submit, and that is decided by the column, not the
  // type name. Anything else added to that column later works here without a second edit.
  // Guarded rather than cast: `type` arrives as a plain string off the published snapshot (it
  // is JSON), so a definition published by an older or newer build can carry a type this server
  // does not know. Treating an unrecognised one as "not a file" keeps the endpoint fail-closed.
  if (!isFormQuestionType(question.type) || answerColumnFor(question.type) !== 'file') {
    return fail(400, `Question does not take a file answer (got "${question.type}").`);
  }
  // Return the DEFINITION's id, not the caller's — the one place that decides which question this
  // upload answered, so the ledger cannot record a spelling the definition disagrees with.
  return { ok: true, questionId: question.id };
}

/** Store the file via FileStorageEngine.UploadFile and shape the success body. */
async function storeFile(
  ctx: UploadContext,
  file: ParsedFile,
  req: UploadRequest,
  resolved: { distributionId: string; formId: string } | undefined,
  /** The published definition's spelling of the question id, from {@link validateQuestion}. */
  questionId: string | undefined,
): Promise<UploadResult> {
  const cfg = getUploadConfig();
  // The File row and the provenance row are both written under an ELEVATED principal, not the
  // anonymous session. Two reasons, and the second is the load-bearing one: the anonymous role
  // holds no `MJ: Files` grant, so writing as the caller fails default-deny on a clean install
  // (F-SEC-2); and a provenance row the caller could write would prove nothing, since every
  // IncludeInAPI entity has a generated CreateRecord mutation gated on the caller's own roles.
  // Eligibility was already checked against the caller above — only the WORK runs elevated.
  const writer = ctx.elevatedUser;
  if (!writer) {
    // Deliberately restated: `resolveOpenDistribution` has already refused (and logged) a host with
    // no system user, but this function WRITES, and must never fall back to writing as the caller.
    return fail(500, UPLOAD_FAILED_MESSAGE);
  }
  const fileName = safeFileName(file.filename);
  const pathPrefix = uploadPathPrefix(cfg.pathPrefix);
  let stored: Awaited<ReturnType<UploadStorageEngine['UploadFile']>>;
  try {
    stored = await stage(ctx, 'store', async () => {
      await ctx.storage.Config(false, writer);
      return ctx.storage.UploadFile({
        content: file.data,
        fileName,
        mimeType: bareContentType(file.contentType),
        contextUser: writer,
        storageAccountId: cfg.storageAccountId,
        pathPrefix,
      });
    });
  } catch (error) {
    // No storage account configured / provider misconfigured / upload failed: a 5xx, never a crash.
    // The respondent gets the authored sentence; the provider's own words go to the log (#142).
    logStorageFailure(error, {
      responseId: req.responseId,
      questionId,
      distributionId: resolved?.distributionId,
      storageKey: `${pathPrefix}/${fileName}`,
    });
    return fail(500, UPLOAD_FAILED_MESSAGE);
  }

  if (resolved) {
    const record = ctx.recordProvenance ?? writeProvenanceRow;
    const recorded = await stage(ctx, 'record', () => record({
      writer,
      fileId: stored.FileID,
      providerKey: stored.StoragePath,
      distributionId: resolved.distributionId,
      formId: resolved.formId,
      questionId,
      responseId: req.responseId,
      sessionId: ctx.sessionId,
      uploadedByUserId: ctx.contextUser?.ID,
      fileName,
      contentType: bareContentType(file.contentType),
      sizeBytes: file.data.length,
    }));
    if (!recorded) {
      // Fail closed. A file with no provenance row is unusable downstream — submit will reject
      // it — so returning its id would hand the respondent something that looks like a
      // successful upload and then silently fails their submission.
      return fail(500, 'Upload could not be recorded; please try again.');
    }
  }

  return {
    ok: true,
    success: {
      fileId: stored.FileID,
      name: fileName,
      size: file.data.length,
      contentType: bareContentType(file.contentType),
    },
  };
}

/**
 * Where an operator reads why storage failed, tied to the response and question it was for.
 *
 * `LogError`, not `LogStatus`: MJ silences `LogStatus` under NODE_ENV=production. The detail is run
 * through {@link redactStorageKey} because MJ's `UploadFile` quotes the object path, which ends in the
 * respondent's file name (personal data, kept out of logs since #290). MJ strips leading dots from
 * that name before building the path (strip leading dots, then trim), so the key is redacted in that
 * cleaned spelling. It is a contiguous substring of the raw name `safeFileName` returned (which
 * already has no separators or control characters), so one redaction covers whichever spelling
 * the error quotes. This intentionally DUPLICATES MJ's `cleanFileName` rule in `@memberjunction/storage`
 * `FileStorageEngine.UploadFile`; it can drift on an MJ upgrade and must be revisited if MJ changes it.
 */
function logStorageFailure(
  error: unknown,
  at: { responseId?: string; questionId?: string; distributionId?: string; storageKey: string },
): void {
  const detail = error instanceof Error
    ? error.message
    : typeof error === 'string'
      ? error
      : inspect(error, { depth: 3, breakLength: Infinity });
  const slash = at.storageKey.lastIndexOf('/');
  const key = at.storageKey.slice(0, slash + 1) + at.storageKey.slice(slash + 1).replace(/^\.+/, '').trim();
  LogError(
    `[Forms] upload storage failed for response ${at.responseId ?? '(none)'}, question ${at.questionId ?? '(none)'}, `
      + `distribution ${at.distributionId ?? '(unresolved)'}: ${redactStorageKey(detail, key)}`,
  );
}

/** Strip any `; charset=` parameter from the content type before storing. */
function bareContentType(contentType: string): string {
  return contentType.split(';')[0].trim() || 'application/octet-stream';
}

/** Sanitize a client-supplied filename to a safe basename (no path traversal). */
function safeFileName(filename: string): string {
  const base = filename.replace(/\\/g, '/').split('/').pop() ?? '';
  // Keep letters/digits/dot/dash/underscore/space; drop everything else.
  const cleaned = base
    .replace(/[^A-Za-z0-9._ -]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  return cleaned || 'upload.bin';
}

/**
 * The allow-list, as a sentence a respondent can act on.
 *
 * Deliberately families rather than the raw MIME list: "application/vnd.openxmlformats-
 * officedocument.wordprocessingml.document" is the correct answer to a question nobody
 * asked, and eleven of them is not a hint, it is a wall. Naming the recognisable kinds
 * gets someone to the right file; the exact list stays in config for the operator.
 */
function describeAllowedTypes(allowed: readonly string[]): string {
  const families = new Set<string>();
  for (const type of allowed) {
    if (type.startsWith('image/')) families.add('images');
    else if (type === 'application/pdf') families.add('PDFs');
    else if (type.startsWith('text/')) families.add('text files');
    else families.add('Word and Excel documents');
  }
  const names = [...families];
  if (names.length === 0) {
    return 'No file types are currently accepted.';
  }
  const list =
    names.length === 1 ? names[0] : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
  return `You can upload ${list}.`;
}

/**
 * Where one upload's bytes go, given whatever prefix the operator configured.
 *
 * The UUID is the whole point, not decoration. The object path is `<prefix>/<filename>`, and the
 * doodle pad names every file it exports `doodle.png` — so without a unique segment every
 * drawing made on a given day, by every respondent, on every form, resolved to ONE object.
 * Each upload overwrote the previous one while its own MJ: Files row was created happily, leaving
 * several responses pointing at whichever bytes landed last: a respondent's drawing replaced by
 * a stranger's, now served to a reviewer with a 200 by the download route.
 *
 * `configured` is folded in HERE rather than short-circuiting this function, because the first
 * version of this fix lived in a `?? defaultPathPrefix()` fallback — which meant it protected only
 * the hosts that had configured nothing, and `FORMS_UPLOAD_PATH_PREFIX` (documented and supported)
 * silently put the data loss back. Uniqueness is an invariant of the path, so it belongs on every
 * path this builds. The date stays because it makes the store browsable.
 */
export function uploadPathPrefix(configured?: string): string {  // case-violation-ok-legacy-back-compat: Legacy public API (>14d) — preserved for backwards compatibility
  const base = configured?.replace(/\/+$/, '') || `forms-uploads/${new Date().toISOString().slice(0, 10)}`;
  return `${base}/${randomUUID()}`;
}
