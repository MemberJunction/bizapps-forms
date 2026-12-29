/**
 * `FormPublishingEngine` — the ONE way a form version becomes Published (spec #303 §4).
 *
 * Publishing used to live in the browser (`forms-ng`'s `publish.service.ts`): the builder built the
 * snapshot from its in-memory tree and wrote it. That made the browser the only place the rule gate
 * and the snapshot builder ran, and the server trusted whatever arrived. Here the server reads the
 * authored rows itself, builds the snapshot with the same contracts builder, and writes it in one
 * transaction — so the builder, an Action, an agent and the approval flow all get the same result
 * from the same call, and `FormVersionEntityServer` / `FormEntityServer` refuse every other writer.
 *
 * The steps, in order, inside one `RunInEntityTransaction`:
 *  1. read the draft (two batched `RunViews`; see {@link readDraft});
 *  2. refuse a template, then any broken rule (`brokenRuleLines`), then anything the strict parsers
 *     cannot read (`buildPublishedAutomations` / `buildPublishedDefinition` throw
 *     `UnreadableColumnError`), then a binding step whose binding row is gone
 *     (`MissingBindingError`), then any snapshot that fails to serialise or round-trip through
 *     `parsePublishedDefinition` (`serializePublishedSnapshot`, bizapps-forms#146) — all BEFORE
 *     the first write;
 *  3. insert the new version as Draft at `max + 1`, so the database assigns its id;
 *  4. retire the live version(s) — before step 5, because `UQ_FormVersion_OnePublishedPerForm`
 *     allows one Published row per form;
 *  5. promote the new version to Published with its snapshot, which now names the id step 3 got —
 *     the browser's client-minted-id reconcile has nothing left to do;
 *  6. move the form to Published if it is not already.
 * Any failure rolls all of it back: the previous version is still live and still serving.
 *
 * A form with `RequiresPublishApproval` is never published this way; {@link Publish} refuses it.
 * Its author asks for approval instead ({@link FormPublishingEngine.SubmitForReview}): the same
 * gates and the same snapshot, written to a new version held `InReview`, plus the workflow that
 * asks the approver. The review settles that version once ({@link FormPublishingEngine.SettleReview}):
 * approved, it goes live exactly as steps 4–6 above, with the snapshot the reviewer saw; rejected,
 * it is `Rejected` and the live version keeps serving.
 */
import {
  LogError,
  type DatabaseProviderBase,
  type RunViewParams,
  type RunViewResult,
  type UserInfo,
} from '@memberjunction/core';
import { BaseSingleton } from '@memberjunction/global';
import {
  AUTHORED_AUTOMATION_FIELDS,
  AUTHORED_BINDING_FIELDS,
  AUTHORED_OPTION_FIELDS,
  AUTHORED_PAGE_FIELDS,
  AUTHORED_QUESTION_FIELDS,
  AUTHORED_SCREEN_FIELDS,
  AUTHORED_STYLE_FIELDS,
  brokenRuleLines,
  brokenRuleRefusal,
  buildPublishedAutomations,
  buildPublishedDefinition,
  MissingBindingError,
  quoteSqlString,
  UnreadableColumnError,
  type AuthoredAutomationRow,
  type AuthoredBindingRow,
  type AuthoredFormTree,
  type AuthoredOptionRow,
  type AuthoredPageRow,
  type AuthoredQuestionRow,
  type AuthoredScreenRow,
  type AuthoredStyleRow,
  type PublishedFormDefinition,
} from '@mj-biz-apps/forms-entities';
import { FormEntityServer } from '../entities/FormEntityServer.js';
import { FormVersionEntityServer } from '../entities/FormVersionEntityServer.js';
import { FORMS_ENTITY } from '../shared/entity-names.js';
import { isGuid } from '../shared/guid.js';
import { parsePublishedDefinition } from '../shared/snapshot-parser.js';
import { requireEntityTransactions, requireServerEntity, runEngineUnitOfWork, saveAsEngine, saveFailure } from './engine-guards.js';

const ENTITY = FORMS_ENTITY;

/**
 * Non-empty version id used only for the pre-write round-trip check in `buildSnapshot`. The real
 * database-assigned id does not exist until step 3 (`insertDraftVersion`), and `promote` /
 * `submitInTransaction` verify the final snapshot again with that real id before saving.
 */
const SNAPSHOT_VERIFY_PLACEHOLDER_VERSION_ID = '00000000-0000-0000-0000-000000000000';

/**
 * What a concurrent publish of the same form looks like from the losing side.
 *
 * Both publishes read the same highest version number, so the second insert collides on
 * `UQ_FormVersion_Form_VersionNumber` (or, in a narrower window, its promotion on
 * `UQ_FormVersion_OnePublishedPerForm`). The database message names a constraint the author has
 * never heard of; this says what happened and what to do.
 */
export const PUBLISH_IN_PROGRESS_MESSAGE = 'Another publish of this form is in progress; reload and try again.';
const CONCURRENT_PUBLISH_CONSTRAINTS = ['UQ_FormVersion_Form_VersionNumber', 'UQ_FormVersion_OnePublishedPerForm'];

/** What the losing side of two approval requests for one form sees (`UQ_FormVersion_OneInReview`). */
export const REVIEW_IN_PROGRESS_MESSAGE = 'This form already has a version waiting for approval; it must be decided first.';
const REVIEW_IN_PROGRESS_CONSTRAINT = 'UQ_FormVersion_OneInReview';

/** What a publish wrote. */
export interface FormPublishResult {
  /** The new version — now the form's one Published version. */
  formVersionId: string;
  versionNumber: number;
  /** The versions this publish moved from Published to Retired (empty on a first publish). */
  retiredVersionIds: string[];
  /** The snapshot as stored in the new version's `DefinitionSnapshot`. */
  definition: PublishedFormDefinition;
}

/** The version a review is about, handed to whoever starts the review's workflow. */
export interface FormReviewStart {
  formId: string;
  formName: string;
  /** The version created `InReview`; the reviewer approves its snapshot. */
  formVersionId: string;
  versionNumber: number;
  /** `Form.PublishApproverRoleID`: who is asked. */
  approverRoleId: string;
}

/**
 * Starts the workflow that asks the approver, and returns its parent task id. Called inside the
 * review request's transaction, so a workflow that cannot start leaves no version behind.
 */
export type StartReviewWorkflow = (review: FormReviewStart) => Promise<string>;

/** What an approval request wrote. */
export interface FormReviewRequestResult {
  formVersionId: string;
  versionNumber: number;
  /** The parent task of the workflow carrying the review, stored on the version. */
  workflowTaskId: string;
}

/** The approver's decision, as the review recorded it. */
export interface FormReviewDecision {
  approved: boolean;
  notes: string | null;
}

/** What settling a review did. */
export interface FormReviewSettleResult {
  formVersionId: string;
  outcome: 'Published' | 'Rejected';
  /** True when the version was already settled: nothing was written this time. */
  alreadySettled: boolean;
  /** The versions moved from Published to Retired (empty unless approved now). */
  retiredVersionIds: string[];
}

/**
 * Why a publish did not happen — every failure the engine detects itself, whether over the draft
 * (a broken rule, an unreadable column, a template) or over the system (a read or a write that
 * failed). None of them left anything written: the transaction rolled back.
 */
export class FormPublishError extends Error {
  /**
   * The broken rules a rule-gate refusal was over — absent on every other refusal, because "no
   * rule is broken" and "this refusal was never about rules" are different answers. Carried so a
   * caller can RETRACT the refusal once the author fixes them.
   */
  public readonly brokenRules?: readonly string[];
  /**
   * True when the refusal is the system's fault (a read failed) rather than the draft's — logged
   * as an error, where an authoring refusal is only a status.
   */
  public readonly fault: boolean;

  /** Provider diagnostics for the server log, never the caller-facing message. */
  public readonly logDetail?: string;

  constructor(message: string, options: { brokenRules?: readonly string[]; fault?: boolean; logDetail?: string } = {}) {
    super(message);
    this.name = 'FormPublishError';
    this.brokenRules = options.brokenRules;
    this.fault = options.fault === true;
    this.logDetail = options.logDetail;
  }
}

/** The draft as publish reads it: the authored tree plus everything the writes need. */
interface PublishDraft {
  form: FormEntityServer;
  tree: AuthoredFormTree;
  style: AuthoredStyleRow | undefined;
  automations: AuthoredAutomationRow[];
  bindings: AuthoredBindingRow[];
  liveVersions: FormVersionEntityServer[];
  nextVersionNumber: number;
  /** The number of the version waiting for approval, or `null` when none is. */
  versionInReview: number | null;
}

/** A question as read: `FormQuestion.PageID` is nullable. */
type QuestionRow = AuthoredQuestionRow & { PageID: string | null };
/** A question with its page settled (see {@link placePagelessQuestions}). */
type QuestionRead = AuthoredQuestionRow & { PageID: string };
type OptionRead = AuthoredOptionRow & { QuestionID: string };

export class FormPublishingEngine extends BaseSingleton<FormPublishingEngine> {
  public static get Instance(): FormPublishingEngine {
    return super.getInstance<FormPublishingEngine>();
  }

  /**
   * Publish the form's current authored structure as a new version. Throws {@link FormPublishError}
   * when it refuses (nothing is written), and any other error when the database does. A failure is
   * logged with the form and the user when this call is the outermost unit of work; inside a
   * caller's transaction the caller logs it (`runEngineUnitOfWork`).
   *
   * Joins the caller's transaction when one is open on `provider` (as a savepoint), which is how
   * `FormAuthoringEngine` builds and publishes a form as one unit of work.
   */
  public async Publish(formId: string, provider: DatabaseProviderBase, user: UserInfo): Promise<FormPublishResult> {
    const id = formId?.trim() ?? '';
    if (!id) {
      throw new FormPublishError('A form id is required to publish.');
    }
    if (!isGuid(id)) {
      throw new FormPublishError('A valid form ID is required to publish.');
    }
    if (!user) {
      throw new FormPublishError(`Publishing form ${id} needs the acting user; none was given.`);
    }
    requireEntityTransactions(provider, `Publishing form ${id}`);
    return runEngineUnitOfWork(provider, `[FormPublishingEngine] form ${id} was not published (user ${user.ID})`, () =>
      callerSafePublish(() => this.publishInTransaction(id, provider, user)),
    );
  }

  private async publishInTransaction(formId: string, provider: DatabaseProviderBase, user: UserInfo): Promise<FormPublishResult> {
    const draft = await this.readDraft(formId, provider, user);
    if (draft.form.RequiresPublishApproval) {
      throw new FormPublishError(
        `Form ${formId} requires approval before it is published. Request approval instead; it goes live when the approver approves it.`,
      );
    }
    if (draft.versionInReview !== null) {
      throw new FormPublishError(
        `Version ${draft.versionInReview} of form ${formId} is waiting for approval. Wait for the approver to decide before publishing.`,
      );
    }
    const definition = this.buildSnapshot(draft);

    const version = await this.insertDraftVersion(formId, draft.nextVersionNumber, provider, user);
    const retiredVersionIds = await this.retire(draft.liveVersions);
    const published: PublishedFormDefinition = { ...definition, formVersionId: version.ID };
    await this.promote(version, published);
    await this.markFormPublished(draft.form);

    return { formVersionId: version.ID, versionNumber: version.VersionNumber, retiredVersionIds, definition: published };
  }

  /**
   * Ask for approval to publish: build the snapshot with every publish gate, write it to a new
   * version held `InReview`, and start the workflow that asks the approver (`startWorkflow`) — all
   * in one transaction, so a refusal, a failed write or a workflow that cannot start leaves nothing.
   * Refuses a form that does not require approval, one with no approver role, and one that already
   * has a version waiting.
   */
  public async SubmitForReview(
    formId: string,
    provider: DatabaseProviderBase,
    user: UserInfo,
    startWorkflow: StartReviewWorkflow,
  ): Promise<FormReviewRequestResult> {
    const id = requireReviewRequest(formId, user);
    requireEntityTransactions(provider, `Requesting approval for form ${id}`);
    return runEngineUnitOfWork(provider, `[FormPublishingEngine] approval for form ${id} was not requested (user ${user.ID})`, () =>
      callerSafePublish(() => this.submitInTransaction(id, provider, user, startWorkflow)),
    );
  }

  /**
   * Settle a version's review with the approver's decision: approved, it goes live in place of the
   * current version; rejected, it is `Rejected`. Idempotent — a version already settled returns what
   * it was settled as and writes nothing, so a retried workflow step is harmless.
   */
  public async SettleReview(
    formVersionId: string,
    decision: FormReviewDecision,
    provider: DatabaseProviderBase,
    user: UserInfo,
  ): Promise<FormReviewSettleResult> {
    const id = formVersionId?.trim() ?? '';
    if (!isGuid(id)) {
      throw new FormPublishError('A valid form version ID is required to settle a review.');
    }
    if (!user) {
      throw new FormPublishError(`Settling the review of form version ${id} needs the acting user; none was given.`);
    }
    requireEntityTransactions(provider, `Settling the review of form version ${id}`);
    return runEngineUnitOfWork(provider, `[FormPublishingEngine] review of form version ${id} was not settled (user ${user.ID})`, () =>
      callerSafePublish(() => this.settleInTransaction(id, decision, provider, user)),
    );
  }

  private async submitInTransaction(
    formId: string,
    provider: DatabaseProviderBase,
    user: UserInfo,
    startWorkflow: StartReviewWorkflow,
  ): Promise<FormReviewRequestResult> {
    const draft = await this.readDraft(formId, provider, user);
    const approverRoleId = requireReviewable(draft.form);
    const definition = this.buildSnapshot(draft);

    const version = await this.insertDraftVersion(formId, draft.nextVersionNumber, provider, user);
    version.DefinitionSnapshot = serializePublishedSnapshot({ ...definition, formVersionId: version.ID });
    version.Status = 'InReview';
    await saveVersion(version, `hold version ${version.VersionNumber} for review`, saveAsEngine);

    const workflowTaskId = await startWorkflow({
      formId, formName: draft.form.Name, formVersionId: version.ID, versionNumber: version.VersionNumber, approverRoleId,
    });
    version.ApprovalWorkflowTaskID = workflowTaskId;
    await saveVersion(version, `record the review of version ${version.VersionNumber}`, saveAsEngine);
    return { formVersionId: version.ID, versionNumber: version.VersionNumber, workflowTaskId };
  }

  private async settleInTransaction(
    formVersionId: string,
    decision: FormReviewDecision,
    provider: DatabaseProviderBase,
    user: UserInfo,
  ): Promise<FormReviewSettleResult> {
    const version = await this.readVersion(formVersionId, provider, user);
    if (version.Status === 'Published' || version.Status === 'Rejected') {
      return { formVersionId, outcome: version.Status, alreadySettled: true, retiredVersionIds: [] };
    }
    if (version.Status !== 'InReview') {
      throw new FormPublishError(`Form version ${formVersionId} is ${version.Status}, not waiting for approval, so there is no review to settle.`);
    }
    if (!decision.approved) {
      const notes = decision.notes ? decision.notes.slice(0, REVIEW_NOTES_MAX) : null;
      return this.rejectReviewedVersion(formVersionId, version, notes, `reject version ${version.VersionNumber}`);
    }
    const { form, liveVersions } = await this.readFormAndLiveVersions(version.FormID, provider, user);
    const newer = newerLiveVersion(version, liveVersions);
    if (newer) {
      return this.rejectReviewedVersion(
        formVersionId,
        version,
        supersededNote(newer, decision.notes),
        `reject version ${version.VersionNumber}, superseded by version ${newer.VersionNumber}`,
      );
    }
    if (!parsePublishedDefinition(version.DefinitionSnapshot)) {
      LogError(
        `[FormPublishingEngine] form ${formLabel(form.ID, form.Name)} version ${version.ID} (v${version.VersionNumber}): ` +
          `approved, but DefinitionSnapshot failed parsePublishedDefinition; settling as Rejected so approval can be requested again.`,
      );
      return this.rejectReviewedVersion(
        formVersionId,
        version,
        unparseableSnapshotReviewNote(form.ID, form.Name, decision.notes),
        `reject version ${version.VersionNumber}, whose snapshot cannot be served`,
      );
    }
    const retiredVersionIds = await this.retire(liveVersions);
    version.ReviewNotes = decision.notes ? decision.notes.slice(0, REVIEW_NOTES_MAX) : null;
    version.Status = 'Published';
    version.PublishedAt = new Date();
    await saveVersion(version, `publish version ${version.VersionNumber}`, saveAsEngine);
    await this.markFormPublished(form);
    return { formVersionId, outcome: 'Published', alreadySettled: false, retiredVersionIds };
  }

  /** Settle an `InReview` version as `Rejected` with `notes`, leaving any live version untouched. */
  private async rejectReviewedVersion(
    formVersionId: string,
    version: FormVersionEntityServer,
    notes: string | null,
    step: string,
  ): Promise<FormReviewSettleResult> {
    version.Status = 'Rejected';
    version.ReviewNotes = notes;
    await saveVersion(version, step, saveAsEngine);
    return { formVersionId, outcome: 'Rejected', alreadySettled: false, retiredVersionIds: [] };
  }

  /** One version as a writable server entity, read fresh. */
  private async readVersion(formVersionId: string, provider: DatabaseProviderBase, user: UserInfo): Promise<FormVersionEntityServer> {
    const [result] = await provider.RunViews<unknown>([entityRead(ENTITY.FormVersion, `ID=${quoteSqlString(formVersionId)}`)], user);
    const rows = rowsOrRefuse(result, `form version ${formVersionId}`);
    if (rows.length === 0) {
      throw new FormPublishError(`Form version ${formVersionId} does not exist.`);
    }
    return requireServerEntity(rows[0], FormVersionEntityServer, ENTITY.FormVersion);
  }

  /** The form and its Published version(s) — what an approved review replaces. */
  private async readFormAndLiveVersions(
    formId: string,
    provider: DatabaseProviderBase,
    user: UserInfo,
  ): Promise<{ form: FormEntityServer; liveVersions: FormVersionEntityServer[] }> {
    const [forms, live] = await provider.RunViews<unknown>(
      [entityRead(ENTITY.Form, `ID=${quoteSqlString(formId)}`), entityRead(ENTITY.FormVersion, `FormID=${quoteSqlString(formId)} AND Status='Published'`)],
      user,
    );
    const formRows = rowsOrRefuse(forms, `the form ${formId}`);
    if (formRows.length === 0) {
      throw new FormPublishError(`Form ${formId} does not exist, so its reviewed version cannot be published.`);
    }
    return {
      form: requireServerEntity(formRows[0], FormEntityServer, ENTITY.Form),
      liveVersions: rowsOrRefuse(live, 'the form\'s live versions').map((v) => requireServerEntity(v, FormVersionEntityServer, ENTITY.FormVersion)),
    };
  }

  /**
   * Every gate, in the order an author fixes things, and then the snapshot — all before any write.
   * The snapshot is built with a placeholder version id; {@link publishInTransaction} substitutes
   * the real one once the row exists.
   */
  private buildSnapshot(draft: PublishDraft): PublishedFormDefinition {
    if (draft.form.IsTemplate) {
      throw new FormPublishError(
        `Form ${draft.form.ID} is a template, and templates are never published. Create a form from it and publish that.`,
      );
    }
    const broken = brokenRuleLines(draft.tree);
    if (broken.length > 0) {
      throw new FormPublishError(brokenRuleRefusal(broken), { brokenRules: broken });
    }
    try {
      const automations = buildPublishedAutomations(draft.automations, draft.bindings);
      const definition = buildPublishedDefinition(draft.tree, draft.style, '', automations);
      serializePublishedSnapshot({ ...definition, formVersionId: SNAPSHOT_VERIFY_PLACEHOLDER_VERSION_ID });
      return definition;
    } catch (err) {
      if (err instanceof UnreadableColumnError || err instanceof MissingBindingError) {
        throw new FormPublishError(`${err.message} Nothing was published.`);
      }
      throw err;
    }
  }

  /**
   * Read the draft in two batches. Everything keyed by the form id goes in the first; the options
   * (keyed by question) and the style (keyed by the form's `StyleID`) go in the second, because
   * neither is addressable until the first has answered — a subquery would fold them into one
   * call, at the price of dialect-specific schema quoting inside a filter.
   *
   * Every read is fresh (`BypassCache`) and, inside the transaction, reads what this unit of work
   * has written. A failed read refuses: publishing around a gap (no automations, no live version to
   * retire, version 1 again) is a silent downgrade. The one exception is the style, which degrades
   * to the defaults exactly as the builder's publish did — a theme is not worth a refusal.
   *
   * None of the reads carries an `OrderBy`: SQL cannot promise a tie order, so display order is
   * settled once, in memory, by {@link assembleTree} (`AuthoredFormTree` owes it to its readers).
   */
  private async readDraft(formId: string, provider: DatabaseProviderBase, user: UserInfo): Promise<PublishDraft> {
    const byForm = `FormID=${quoteSqlString(formId)}`;
    const [forms, pages, questions, screens, automations, bindings, live, numbers] = await provider.RunViews<unknown>(
      [
        entityRead(ENTITY.Form, `ID=${quoteSqlString(formId)}`),
        simpleRead(ENTITY.FormPage, byForm, AUTHORED_PAGE_FIELDS),
        simpleRead(ENTITY.FormQuestion, byForm, [...AUTHORED_QUESTION_FIELDS, 'PageID']),
        simpleRead(ENTITY.FormScreen, byForm, AUTHORED_SCREEN_FIELDS),
        simpleRead(ENTITY.FormAutomation, byForm, AUTHORED_AUTOMATION_FIELDS),
        simpleRead(ENTITY.FormEntityBinding, byForm, AUTHORED_BINDING_FIELDS),
        entityRead(ENTITY.FormVersion, `${byForm} AND Status='Published'`),
        // Every version's number, not `ORDER BY … MaxRows 1`: a form has few versions, and the max
        // computed here does not depend on how the provider orders a capped read.
        simpleRead(ENTITY.FormVersion, byForm, ['VersionNumber', 'Status']),
      ],
      user,
    );
    const formRows = rowsOrRefuse(forms, `the form ${formId}`);
    if (formRows.length === 0) {
      throw new FormPublishError(`Form ${formId} does not exist, so it cannot be published.`);
    }
    const form = requireServerEntity(formRows[0], FormEntityServer, ENTITY.Form);
    const pageRows = rowsOrRefuse<AuthoredPageRow>(pages, 'the form\'s pages');
    const questionRows = placePagelessQuestions(rowsOrRefuse<QuestionRow>(questions, 'the form\'s questions'), pageRows, formId);
    const [options, style] = await this.readQuestionOptionsAndStyle(form, questionRows, provider, user);
    const versionRows = rowsOrRefuse<{ VersionNumber: number; Status: string }>(numbers, 'the form\'s versions');
    const versionNumbers = versionRows.map((v) => v.VersionNumber);
    const screenRows = rowsOrRefuse<AuthoredScreenRow>(screens, 'the form\'s screens');
    return {
      form,
      tree: assembleTree(form, pageRows, questionRows, options, screenRows),
      style,
      automations: rowsOrRefuse<AuthoredAutomationRow>(automations, 'the form\'s automations'),
      bindings: rowsOrRefuse<AuthoredBindingRow>(bindings, 'the form\'s automations (their bindings)'),
      liveVersions: rowsOrRefuse(live, 'the form\'s live versions').map((version) =>
        requireServerEntity(version, FormVersionEntityServer, ENTITY.FormVersion),
      ),
      nextVersionNumber: Math.max(0, ...versionNumbers) + 1,
      versionInReview: versionRows.find((v) => v.Status === 'InReview')?.VersionNumber ?? null,
    };
  }

  private async readQuestionOptionsAndStyle(
    form: FormEntityServer,
    questions: readonly QuestionRead[],
    provider: DatabaseProviderBase,
    user: UserInfo,
  ): Promise<[OptionRead[], AuthoredStyleRow | undefined]> {
    const reads: RunViewParams[] = [];
    if (questions.length > 0) {
      const questionIds = questions.map((q) => quoteSqlString(q.ID)).join(',');
      reads.push(simpleRead(ENTITY.FormQuestionOption, `QuestionID IN (${questionIds})`, [...AUTHORED_OPTION_FIELDS, 'QuestionID']));
    }
    if (form.StyleID) {
      reads.push(simpleRead(ENTITY.FormStyle, `ID=${quoteSqlString(form.StyleID)}`, AUTHORED_STYLE_FIELDS));
    }
    if (reads.length === 0) {
      return [[], undefined];
    }
    const results = await provider.RunViews<unknown>(reads, user);
    const options = questions.length > 0 ? rowsOrRefuse<OptionRead>(results.shift(), 'the form\'s answer options') : [];
    return [options, form.StyleID ? styleOrDefault(results.shift(), form.StyleID, form.ID) : undefined];
  }

  /** Step 3: the new version, as Draft, so the database gives it an id before the snapshot names it. */
  private async insertDraftVersion(
    formId: string,
    versionNumber: number,
    provider: DatabaseProviderBase,
    user: UserInfo,
  ): Promise<FormVersionEntityServer> {
    const version = requireServerEntity(
      await provider.GetEntityObject(ENTITY.FormVersion, user),
      FormVersionEntityServer,
      ENTITY.FormVersion,
    );
    version.NewRecord();
    version.FormID = formId;
    version.VersionNumber = versionNumber;
    version.Status = 'Draft';
    await saveVersion(version, `insert version ${versionNumber}`);
    return version;
  }

  /** Step 4. Returns the ids retired. */
  private async retire(liveVersions: readonly FormVersionEntityServer[]): Promise<string[]> {
    const retired: string[] = [];
    for (const incumbent of liveVersions) {
      incumbent.Status = 'Retired';
      await saveVersion(incumbent, `retire version ${incumbent.VersionNumber}`, saveAsEngine);
      retired.push(incumbent.ID);
    }
    return retired;
  }

  /** Step 5. */
  private async promote(version: FormVersionEntityServer, definition: PublishedFormDefinition): Promise<void> {
    version.DefinitionSnapshot = serializePublishedSnapshot(definition);
    version.Status = 'Published';
    version.PublishedAt = new Date();
    await saveVersion(version, `publish version ${version.VersionNumber}`, saveAsEngine);
  }

  /** Step 6. A republish leaves an already-Published form untouched. */
  private async markFormPublished(form: FormEntityServer): Promise<void> {
    if (form.Status === 'Published') {
      return;
    }
    form.Status = 'Published';
    if (!(await saveAsEngine(form))) {
      throw new FormPublishError(`Could not mark form ${form.ID} Published. Nothing was published.`, {
        fault: true, logDetail: saveFailure(form),
      });
    }
  }
}

/** `FormVersion.ReviewNotes` is NVARCHAR(2000). */
const REVIEW_NOTES_MAX = 2000;

/** The trimmed form id of an approval request, or a refusal; and a refusal when no acting user was given. */
function requireReviewRequest(formId: string, user: UserInfo): string {
  const id = formId?.trim() ?? '';
  if (!isGuid(id)) {
    throw new FormPublishError('A valid form ID is required to request approval.');
  }
  if (!user) {
    throw new FormPublishError(`Requesting approval for form ${id} needs the acting user; none was given.`);
  }
  return id;
}

/**
 * A live version newer than the reviewed one, if any. Approving the review would put an older
 * snapshot back over it, so the review settles as rejected instead. `Publish` refuses while a
 * version is in review, so this is the backstop for a version that went live some other way.
 */
function newerLiveVersion(
  reviewed: FormVersionEntityServer,
  liveVersions: readonly FormVersionEntityServer[],
): FormVersionEntityServer | undefined {
  return liveVersions.find((live) => live.VersionNumber > reviewed.VersionNumber);
}

function supersededNote(newer: FormVersionEntityServer, approverNotes: string | null): string {
  const note = `Approved, but version ${newer.VersionNumber} went live while this one was in review, so this older version was not published.`;
  return (approverNotes ? `${note} Approver's notes: ${approverNotes}` : note).slice(0, REVIEW_NOTES_MAX);
}

function unparseableSnapshotReviewNote(
  formId: string,
  formName: string | null | undefined,
  approverNotes: string | null,
): string {
  const note =
    `Approved, but form ${formLabel(formId, formName)} could not be published because its snapshot cannot be served. ` +
    `Request approval again to publish a fresh snapshot.`;
  return (approverNotes ? `${note} Approver's notes: ${approverNotes}` : note).slice(0, REVIEW_NOTES_MAX);
}

/** The approver role of a form that may be sent for review, or a refusal saying why it may not. */
function requireReviewable(form: FormEntityServer): string {
  if (!form.RequiresPublishApproval) {
    throw new FormPublishError(`Form ${form.ID} does not require approval to publish. Publish it instead.`);
  }
  if (!form.PublishApproverRoleID) {
    throw new FormPublishError(`Form ${form.ID} requires approval to publish but names no approver role. Choose one, then request approval.`);
  }
  return form.PublishApproverRoleID;
}

/**
 * A fresh `simple` read of the named columns. Fresh because a publish must see the rows as they are
 * now — and, inside its transaction, as this unit of work has written them — never a cached copy.
 * `IgnoreMaxRows` because the entity's `UserViewMaxRows` (1000) would otherwise cut the read short
 * with no error, and a snapshot published from a truncated read silently loses the rows past it.
 */
function simpleRead(entityName: string, filter: string, fields: readonly string[]): RunViewParams {
  return { EntityName: entityName, ExtraFilter: filter, Fields: [...fields], ResultType: 'simple', BypassCache: true, IgnoreMaxRows: true };
}

/** A fresh read of whole entity objects — for the rows publish writes back (the form, the live versions). */
function entityRead(entityName: string, filter: string): RunViewParams {
  return { EntityName: entityName, ExtraFilter: filter, ResultType: 'entity_object', BypassCache: true, IgnoreMaxRows: true };
}

/** Save a version, translating a concurrent-publish collision into words an author can act on. */
async function saveVersion(
  version: FormVersionEntityServer,
  step: string,
  save: (entity: FormVersionEntityServer) => Promise<boolean> = (entity) => entity.Save(),
): Promise<void> {
  if (await save(version)) {
    return;
  }
  const why = saveFailure(version);
  if (why.includes(REVIEW_IN_PROGRESS_CONSTRAINT)) {
    throw new FormPublishError(REVIEW_IN_PROGRESS_MESSAGE);
  }
  if (CONCURRENT_PUBLISH_CONSTRAINTS.some((constraint) => why.includes(constraint))) {
    throw new FormPublishError(PUBLISH_IN_PROGRESS_MESSAGE);
  }
  throw new FormPublishError(`Could not ${step} of form ${version.FormID}. Nothing was published.`, { fault: true, logDetail: why });
}

/**
 * A view's rows, or a refusal naming what could not be read.
 *
 * The one place a `RunViews` result is narrowed to its row type: the provider's batch call carries
 * a single type parameter for every view in the batch, and each call site above names the row
 * shape its `Fields` list asked for.
 */
function rowsOrRefuse<T = unknown>(result: RunViewResult<unknown> | undefined, what: string): T[] {
  if (!result?.Success) {
    throw new FormPublishError(
      `Could not read ${what}; nothing was published.`,
      { fault: true, logDetail: result?.ErrorMessage || 'no result' },
    );
  }
  return (result.Results ?? []) as T[];
}

/** The linked style, or the defaults — logged — when it cannot be read. */
function styleOrDefault(result: RunViewResult<unknown> | undefined, styleId: string, formId: string): AuthoredStyleRow | undefined {
  if (!result?.Success) {
    LogError(
      `[FormPublishingEngine] form ${formId}: style ${styleId} could not be read (${result?.ErrorMessage || 'no result'}); ` +
        'publishing with the default style.',
    );
    return undefined;
  }
  const [style] = (result.Results ?? []) as AuthoredStyleRow[];
  if (!style) {
    LogError(`[FormPublishingEngine] form ${formId}: style ${styleId} does not exist; publishing with the default style.`);
  }
  return style;
}

/**
 * Every question with a page. `FormQuestion.PageID` is nullable, and the builder shows a pageless
 * question on the form's first page, so publish places it there too — the page with the lowest
 * `DisplayOrder` (ties by id), never `pages[0]`, because the read has no `OrderBy`. A form with no
 * page at all has nowhere to put one: refused, by name.
 */
function placePagelessQuestions(questions: readonly QuestionRow[], pages: readonly AuthoredPageRow[], formId: string): QuestionRead[] {
  const first = [...pages].sort(byDisplayOrderThenId)[0];
  return questions.map((question) => {
    if (question.PageID) {
      return { ...question, PageID: question.PageID };
    }
    if (!first) {
      throw new FormPublishError(`Form ${formId} has a question with no page and no page to place it on, so it cannot be published.`);
    }
    return { ...question, PageID: first.ID };
  });
}

/** Display order, ties by id (case-insensitive, like every id comparison here) so the order is total. */
function byDisplayOrderThenId(a: { DisplayOrder: number; ID: string }, b: { DisplayOrder: number; ID: string }): number {
  return a.DisplayOrder - b.DisplayOrder || a.ID.toLowerCase().localeCompare(b.ID.toLowerCase());
}

/**
 * The flat rows as the tree the contracts builder and rule gate take, in display order (the
 * invariant `AuthoredFormTree` documents): the rule gate reads array order as reading order, so a
 * tree in database order refuses rules that read an earlier question. Ids are compared
 * case-insensitively: SQL Server returns uniqueidentifiers upper-case, and a foreign key written by
 * a client may not be.
 */
function assembleTree(
  form: FormEntityServer,
  pages: readonly AuthoredPageRow[],
  questions: readonly QuestionRead[],
  options: readonly OptionRead[],
  screens: readonly AuthoredScreenRow[],
): AuthoredFormTree {
  const key = (id: string): string => id.toLowerCase();
  const optionsByQuestion = groupBy(options, (o) => key(o.QuestionID));
  const questionsByPage = groupBy(questions, (q) => key(q.PageID));
  return {
    form,
    pages: [...pages].sort(byDisplayOrderThenId).map((page) => ({
      entity: page,
      questions: [...(questionsByPage.get(key(page.ID)) ?? [])].sort(byDisplayOrderThenId).map((question) => ({
        entity: question,
        options: [...(optionsByQuestion.get(key(question.ID)) ?? [])].sort(byDisplayOrderThenId),
      })),
    })),
    screens,
  };
}

function groupBy<T>(items: readonly T[], keyOf: (item: T) => string): Map<string, T[]> {
  const groups = new Map<string, T[]>();
  for (const item of items) {
    const k = keyOf(item);
    const group = groups.get(k);
    if (group) {
      group.push(item);
    } else {
      groups.set(k, [item]);
    }
  }
  return groups;
}

/** Provider exceptions are diagnostics, not publish refusals an author should receive verbatim. */
async function callerSafePublish<T>(work: () => Promise<T>): Promise<T> {
  try {
    return await work();
  } catch (error) {
    if (error instanceof FormPublishError) {
      throw error;
    }
    throw new FormPublishError('Publishing failed on the server; the server log has the detail.', {
      fault: true,
      logDetail: error instanceof Error ? error.stack ?? error.message : String(error),
    });
  }
}

/**
 * Serialise a published definition and verify it parses back through {@link parsePublishedDefinition}
 * before it can become a `Published` (or `InReview`) version (bizapps-forms#146).
 *
 * The respondent-host door checks only that a `Published` version exists (`Fields: ['ID']`,
 * `MaxRows: 1`) so public page views stay cheap and never pull `DefinitionSnapshot`. Refusing an
 * unserialisable or unparseable snapshot here — on the one write path that produces published
 * snapshots — keeps an unservable version from ever being created, rather than paying to parse the
 * whole snapshot on every open of every link.
 */
function serializePublishedSnapshot(definition: PublishedFormDefinition): string {
  let serialized: string;
  try {
    serialized = JSON.stringify(definition);
  } catch (err) {
    throw unparseableSnapshotError(
      definition.formId,
      definition.name,
      err instanceof Error ? err.message : String(err),
    );
  }
  if (typeof serialized !== 'string' || !parsePublishedDefinition(serialized)) {
    throw unparseableSnapshotError(
      definition.formId,
      definition.name,
      'DefinitionSnapshot failed parsePublishedDefinition',
    );
  }
  return serialized;
}

function formLabel(formId: string, formName?: string | null): string {
  const name = typeof formName === 'string' ? formName.trim() : '';
  return name ? `"${name}" (${formId})` : formId;
}

function unparseableSnapshotError(formId: string, formName?: string | null, logDetail?: string): FormPublishError {
  return new FormPublishError(
    `Cannot publish form ${formLabel(formId, formName)}: its definition snapshot could not be serialised as a valid published form. Nothing was published.`,
    { fault: true, logDetail },
  );
}
