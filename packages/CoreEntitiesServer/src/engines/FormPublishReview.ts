/**
 * Publish approval as a workflow: the review a form with `RequiresPublishApproval` goes through.
 *
 * Asking for approval ({@link FormPublishReview.RequestApproval}) writes the version `InReview` and
 * submits a two-step task graph in the same transaction:
 *
 *  1. **review** — a Human step raised through bizapps-tasks (`provider: 'BizAppsTasks'`): an approval
 *     task assigned to the form's approver role and linked to the version. bizapps-tasks completes
 *     the step when a member of the role decides, writing the decision under `approval`.
 *  2. **settle** — the `Forms: Settle Publish Review` action, which calls
 *     {@link FormPublishReview.SettleReview}. It runs after the review whatever happened to it
 *     (`onError: 'continue'`), so a review that expires still settles the version, as Rejected,
 *     rather than leaving it waiting forever and blocking the next request.
 *
 * Settling reads the decision from the workflow's own review step, never from its input: the action
 * can be invoked by anyone allowed to run it, and the step is completed only by bizapps-tasks when
 * the approver decides (MJ's `TaskGraph.CompleteWaitingStep` refuses provider-raised Human steps).
 * The workflow it reads is the one stored on the version, a column only the publishing engine writes.
 */
import { LogError, LogStatus, type DatabaseProviderBase, type RunViewResult, type UserInfo } from '@memberjunction/core';
import { MJEnvironmentEntityExtended } from '@memberjunction/core-entities';
import { BaseSingleton } from '@memberjunction/global';
import { TaskNode, type TaskGraphSpec } from '@memberjunction/ai-core-plus';
import { TaskGraphService } from '@memberjunction/task-graph';
import { quoteSqlString } from '@mj-biz-apps/forms-entities';
import { FORMS_ENTITY } from '../shared/entity-names.js';
import {
  FORMS_APPLICATION_ID,
  sendFormsNotification,
  type SendFormsNotificationFn,
} from '../shared/forms-notifications.js';
import { isGuid } from '../shared/guid.js';
import {
  FormPublishError,
  FormPublishingEngine,
  type FormReviewDecision,
  type FormReviewRequestResult,
  type FormReviewSettleResult,
  type FormReviewStart,
} from './FormPublishingEngine.js';

/** The human-task provider bizapps-tasks registers. */
export const PUBLISH_REVIEW_PROVIDER = 'BizAppsTasks';
/** The action the workflow's second step runs. */
export const SETTLE_PUBLISH_REVIEW_ACTION = 'Forms: Settle Publish Review';
/** Where bizapps-tasks writes the decision in the workflow payload. */
export const PUBLISH_REVIEW_OUTPUT_KEY = 'approval';
/** bizapps-tasks' approval task type. */
export const PUBLISH_REVIEW_TASK_TYPE = 'APPROVAL_REQUEST';
/** How long the approver has before the review expires and the version is rejected. */
export const PUBLISH_REVIEW_EXPIRES_IN_HOURS = 24 * 14;
/** The `MJ: User Notification Types` name emitted to the version author when a publish review settles. */
export const PUBLISH_REVIEW_SETTLED_NOTIFICATION_TYPE = 'Forms: Publish Review Settled';

const REVIEW_STEP = 'review';
const SETTLE_STEP = 'settle';
const ROLES_ENTITY = 'MJ: Roles';
const TASKS_ENTITY = 'MJ: Tasks';

/** Human-readable settlement outcome communicated to the version author. */
export type PublishReviewOutcomeLabel = 'Approved' | 'Rejected' | 'Expired';

/** Optional test seams for {@link FormPublishReview.SettleReview}'s author notification. */
export interface PublishReviewNotificationSeams {
  readonly send?: SendFormsNotificationFn;
}

/** Settling a review whose approver has not decided yet: nothing is written. */
export interface PublishReviewPending {
  settled: false;
  reason: string;
}

/** What {@link FormPublishReview.SettleReview} did. */
export type PublishReviewSettlement = PublishReviewPending | ({ settled: true } & FormReviewSettleResult);

/** The review step as settling reads it. */
export interface PublishReviewStepRow {
  ID: string;
  Status: string;
  OutputPayload: string | null;
  ErrorMessage: string | null;
  UserID?: string | null;
}

/** The version as settling reads it. */
interface ReviewedVersionRow {
  ID: string;
  FormID: string;
  VersionNumber: number;
  Status: string;
  ApprovalWorkflowTaskID: string | null;
}

/** Minimal form fields read to compose the author's settlement notification. */
interface ReviewedFormRow {
  ID: string;
  Name: string;
  OwnerUserID: string | null;
}

/** Minimal workflow parent task fields read as a fallback to resolve the requesting author. */
interface WorkflowParentTaskRow {
  ID: string;
  UserID: string | null;
  InputPayload: string | null;
}

/**
 * Pure: the two-step graph that asks `review.approverRoleId` to approve the version, then settles it.
 * Every value is a literal — nothing reads the payload — so what the approver is asked cannot be
 * steered by anything upstream.
 */
export function BuildPublishReviewSpec(review: FormReviewStart): TaskGraphSpec {
  const title = `Approve publishing "${review.formName}" (version ${review.versionNumber})`;
  return {
    workflowName: `Publish approval: ${review.formName} v${review.versionNumber}`,
    reasoning: 'This form requires approval before a new version goes live.',
    durable: true,
    continuation: 'none',
    tasks: [
      {
        ...TaskNode.Human(
          { tempId: REVIEW_STEP, name: title, description: 'The approver reviews the version and approves or rejects it.', dependsOn: [] },
          {
            provider: PUBLISH_REVIEW_PROVIDER,
            instructions: `Review version ${review.versionNumber} of the form "${review.formName}" and approve or reject publishing it.`,
            expiresInHours: PUBLISH_REVIEW_EXPIRES_IN_HOURS,
            providerConfiguration: {
              taskType: PUBLISH_REVIEW_TASK_TYPE,
              title,
              assignees: [{ entity: ROLES_ENTITY, recordID: review.approverRoleId }],
              linkedRecord: { entity: FORMS_ENTITY.FormVersion, recordID: review.formVersionId },
              outputKey: PUBLISH_REVIEW_OUTPUT_KEY,
            },
          },
        ),
        // A review that fails (it expired, or could not be raised) still settles the version.
        policy: { onError: 'continue' },
      },
      TaskNode.Action(
        { tempId: SETTLE_STEP, name: 'Settle the review', description: 'Publish or reject the version, as decided.', dependsOn: [REVIEW_STEP] },
        { actionName: SETTLE_PUBLISH_REVIEW_ACTION, inputMapping: JSON.stringify({ FormVersionID: review.formVersionId }) },
      ),
    ],
  };
}

/**
 * Pure: the decision a settled review step records, or why it does not settle the version yet.
 * A step that failed (expired, never raised), was cancelled or was skipped rejects; a completed
 * step's `approval` must say `Approved: true` to publish — anything else, including a malformed
 * payload, rejects.
 */
export function ReadReviewDecision(step: PublishReviewStepRow | undefined): FormReviewDecision | PublishReviewPending {
  if (!step) {
    return { settled: false, reason: 'The workflow has no review step.' };
  }
  if (step.Status === 'Failed') {
    return { approved: false, notes: `The approval request did not complete: ${step.ErrorMessage || 'it failed or expired'}.` };
  }
  if (step.Status === 'Cancelled' || step.Status === 'Skipped') {
    // The review will never be decided; settling it as rejected frees the form for a new request.
    return { approved: false, notes: `The approval request was ${step.Status.toLowerCase()} before anyone decided.` };
  }
  if (step.Status !== 'Complete') {
    return { settled: false, reason: `The approver has not decided yet (the review is ${step.Status}).` };
  }
  const approval = parseApproval(step.OutputPayload);
  return {
    approved: approval?.Approved === true,
    notes: typeof approval?.Notes === 'string' && approval.Notes.trim() ? approval.Notes.trim() : null,
  };
}

function parseApproval(outputPayload: string | null): { Approved?: unknown; Notes?: unknown } | null {
  if (!outputPayload) {
    return null;
  }
  try {
    const payload: unknown = JSON.parse(outputPayload);
    if (payload && typeof payload === 'object' && PUBLISH_REVIEW_OUTPUT_KEY in payload) {
      const approval = (payload as Record<string, unknown>)[PUBLISH_REVIEW_OUTPUT_KEY];
      return approval && typeof approval === 'object' ? (approval as { Approved?: unknown; Notes?: unknown }) : null;
    }
  } catch {
    // An unreadable payload is not an approval; the caller rejects.
  }
  return null;
}

/**
 * Pure: classify a settled publish review as `Approved`, `Rejected`, or `Expired` for the
 * version author's notification.
 */
export function ClassifyReviewSettlement(
  outcome: 'Published' | 'Rejected',
  step: PublishReviewStepRow | undefined,
): PublishReviewOutcomeLabel {
  if (outcome === 'Published') {
    return 'Approved';
  }
  if (step?.Status === 'Failed' && (!step.ErrorMessage || /expir|timeout|timed\s*out/i.test(step.ErrorMessage))) {
    return 'Expired';
  }
  return 'Rejected';
}

function isPending(value: FormReviewDecision | PublishReviewPending): value is PublishReviewPending {
  return 'settled' in value;
}

export class FormPublishReview extends BaseSingleton<FormPublishReview> {
  public static get Instance(): FormPublishReview {
    return super.getInstance<FormPublishReview>();
  }

  /** Ask the form's approver role to approve publishing its current draft. */
  public async RequestApproval(formId: string, provider: DatabaseProviderBase, user: UserInfo): Promise<FormReviewRequestResult> {
    return FormPublishingEngine.Instance.SubmitForReview(formId, provider, user, (review) => this.startWorkflow(review, provider, user));
  }

  /**
   * Settle a version's review from the decision its workflow recorded. Returns `settled: false`,
   * writing nothing, while the approver has not decided.
   *
   * When settling transitions the version (`!alreadySettled`), notifies the **form version author
   * only** via `Forms: Publish Review Settled` (best-effort; never duplicates approver review
   * requests, which flow via `bizapps-tasks`).
   */
  public async SettleReview(
    formVersionId: string,
    provider: DatabaseProviderBase,
    user: UserInfo,
    seams: PublishReviewNotificationSeams = {},
  ): Promise<PublishReviewSettlement> {
    const id = formVersionId?.trim() ?? '';
    if (!isGuid(id)) {
      throw new FormPublishError('A valid form version ID is required to settle a review.');
    }
    const version = await readReviewedVersion(id, provider, user);
    if (version.Status === 'Published' || version.Status === 'Rejected') {
      return { settled: true, formVersionId: id, outcome: version.Status, alreadySettled: true, retiredVersionIds: [] };
    }
    if (!version.ApprovalWorkflowTaskID) {
      throw new FormPublishError(`Form version ${id} has no approval workflow, so there is no decision to settle it with.`);
    }
    const reviewStep = await readReviewStep(version.ApprovalWorkflowTaskID, provider, user);
    const decision = ReadReviewDecision(reviewStep);
    if (isPending(decision)) {
      return decision;
    }
    const result = await FormPublishingEngine.Instance.SettleReview(id, decision, provider, user);
    LogStatus(`[FormPublishReview] form version ${id}: review settled as ${result.outcome}.`);
    if (!result.alreadySettled) {
      await notifyAuthorOfReviewSettlement({
        version,
        reviewStep,
        decision,
        outcome: result.outcome,
        provider,
        user,
        seams,
      });
    }
    return { settled: true, ...result };
  }

  private async startWorkflow(review: FormReviewStart, provider: DatabaseProviderBase, user: UserInfo): Promise<string> {
    const result = await new TaskGraphService().Submit(BuildPublishReviewSpec(review), {
      EnvironmentID: MJEnvironmentEntityExtended.DefaultEnvironmentID,
      ContextUser: user,
      Provider: provider,
    });
    if (!result.Success || !result.ParentTaskID) {
      throw new FormPublishError('The approval request could not be started, so nothing was requested.', {
        fault: true,
        logDetail: result.ErrorMessage ?? 'TaskGraphService.Submit returned no workflow',
      });
    }
    return result.ParentTaskID;
  }
}

async function readReviewedVersion(id: string, provider: DatabaseProviderBase, user: UserInfo): Promise<ReviewedVersionRow> {
  const result = await provider.RunView<ReviewedVersionRow>(
    {
      EntityName: FORMS_ENTITY.FormVersion,
      ExtraFilter: `ID=${quoteSqlString(id)}`,
      Fields: ['ID', 'FormID', 'VersionNumber', 'Status', 'ApprovalWorkflowTaskID'],
      ResultType: 'simple',
      BypassCache: true,
    },
    user,
  );
  const [row] = rowsOrRefuse(result, `form version ${id}`);
  if (!row) {
    throw new FormPublishError(`Form version ${id} does not exist.`);
  }
  return row;
}

async function readReviewStep(workflowTaskId: string, provider: DatabaseProviderBase, user: UserInfo): Promise<PublishReviewStepRow | undefined> {
  const result = await provider.RunView<PublishReviewStepRow>(
    {
      EntityName: TASKS_ENTITY,
      ExtraFilter: `ParentID=${quoteSqlString(workflowTaskId)} AND StepType='Human'`,
      Fields: ['ID', 'Status', 'OutputPayload', 'ErrorMessage', 'UserID'],
      ResultType: 'simple',
      BypassCache: true,
      MaxRows: 2,
    },
    user,
  );
  const rows = rowsOrRefuse(result, `the review step of workflow ${workflowTaskId}`);
  if (rows.length > 1) {
    throw new FormPublishError(`Workflow ${workflowTaskId} has more than one review step; it is not a publish approval.`, { fault: true });
  }
  return rows[0];
}

/**
 * Notify ONLY the form version author when a publish review settles. Best-effort; never throws
 * or rolls back a settled version.
 */
async function notifyAuthorOfReviewSettlement(args: {
  version: ReviewedVersionRow;
  reviewStep: PublishReviewStepRow | undefined;
  decision: FormReviewDecision;
  outcome: 'Published' | 'Rejected';
  provider: DatabaseProviderBase;
  user: UserInfo;
  seams: PublishReviewNotificationSeams;
}): Promise<void> {
  const { version, reviewStep, decision, outcome, provider, user, seams } = args;
  const send = seams.send ?? sendFormsNotification;
  try {
    const form = await readReviewedFormBestEffort(version.FormID, provider, user);
    const authorUserId = await resolveVersionAuthorUserId(reviewStep, version.ApprovalWorkflowTaskID, form, provider, user);
    if (!authorUserId) {
      LogStatus(`[FormPublishReview] form version ${version.ID}: no version author resolved; skipping settlement notice.`);
      return;
    }
    const label = ClassifyReviewSettlement(outcome, reviewStep);
    const formLabel = form?.Name ? `"${form.Name}"` : `form ${version.FormID}`;
    const versionSuffix = typeof version.VersionNumber === 'number' ? ` (v${version.VersionNumber})` : '';
    const versionPhrase = typeof version.VersionNumber === 'number' ? `Version ${version.VersionNumber} of ${formLabel}` : `The reviewed version of ${formLabel}`;
    const title = `Publish review ${label.toLowerCase()} for ${formLabel}${versionSuffix}`;
    const notesText = decision.notes?.trim() ? ` ${label === 'Expired' ? decision.notes.trim() : `Notes: ${decision.notes.trim()}`}` : '';
    const message =
      label === 'Approved'
        ? `${versionPhrase} was approved and is now published.${notesText}`
        : label === 'Expired'
          ? `The publish review for ${versionPhrase.toLowerCase()} expired before a decision was made.${notesText}`
          : `${versionPhrase} was rejected and was not published.${notesText}`;

    const sendResult = await send(
      {
        userId: authorUserId,
        typeNameOrId: PUBLISH_REVIEW_SETTLED_NOTIFICATION_TYPE,
        title,
        message,
        priority: 'Normal',
        needsAction: false,
        sourceApplicationId: FORMS_APPLICATION_ID,
        resourceEntityName: FORMS_ENTITY.FormVersion,
        resourceRecordId: version.ID,
        resourceConfiguration: {
          FormID: version.FormID,
          FormVersionID: version.ID,
          VersionNumber: version.VersionNumber,
          Outcome: label,
          VersionStatus: outcome,
          ApprovalWorkflowTaskID: version.ApprovalWorkflowTaskID,
        },
      },
      user,
    );
    if (!sendResult.success) {
      LogError(
        `[FormPublishReview] settlement notice for form version ${version.ID} was not sent: ` +
          `${(sendResult.errors ?? []).join('; ') || 'no reason given'}`,
      );
    }
  } catch (err) {
    LogError(
      `[FormPublishReview] settlement notice for form version ${version.ID} failed: ` +
        `${err instanceof Error ? err.message : String(err)}`,
    );
  }
}

async function readReviewedFormBestEffort(
  formId: string,
  provider: DatabaseProviderBase,
  user: UserInfo,
): Promise<ReviewedFormRow | null> {
  if (!formId) {
    return null;
  }
  const result = await provider.RunView<ReviewedFormRow>(
    {
      EntityName: FORMS_ENTITY.Form,
      ExtraFilter: `ID=${quoteSqlString(formId)}`,
      Fields: ['ID', 'Name', 'OwnerUserID'],
      ResultType: 'simple',
      MaxRows: 1,
    },
    user,
  );
  return result.Success ? (result.Results?.[0] ?? null) : null;
}

/**
 * Resolve the form version author ONLY (never approvers). Order:
 *  1. `reviewStep.UserID` (stamped by `TaskGraphService` with the requesting author's user ID);
 *  2. Parent workflow task `UserID` or `InputPayload.submittedByUserID`;
 *  3. `form.OwnerUserID` as fallback when the workflow row carries no submitter.
 */
async function resolveVersionAuthorUserId(
  reviewStep: PublishReviewStepRow | undefined,
  workflowTaskId: string | null,
  form: ReviewedFormRow | null,
  provider: DatabaseProviderBase,
  user: UserInfo,
): Promise<string | null> {
  const fromStep = nonEmptyString(reviewStep?.UserID);
  if (fromStep) {
    return fromStep;
  }
  if (workflowTaskId) {
    const parentResult = await provider.RunView<WorkflowParentTaskRow>(
      {
        EntityName: TASKS_ENTITY,
        ExtraFilter: `ID=${quoteSqlString(workflowTaskId)}`,
        Fields: ['ID', 'UserID', 'InputPayload'],
        ResultType: 'simple',
        MaxRows: 1,
      },
      user,
    );
    const parent = parentResult.Success ? parentResult.Results?.[0] : undefined;
    const fromParent = nonEmptyString(parent?.UserID) ?? parseSubmittedByUserId(parent?.InputPayload ?? null);
    if (fromParent) {
      return fromParent;
    }
  }
  return nonEmptyString(form?.OwnerUserID);
}

function parseSubmittedByUserId(inputPayload: string | null): string | null {
  if (!inputPayload) {
    return null;
  }
  try {
    const parsed: unknown = JSON.parse(inputPayload);
    if (parsed && typeof parsed === 'object' && 'submittedByUserID' in parsed) {
      return nonEmptyString((parsed as Record<string, unknown>).submittedByUserID);
    }
  } catch {
    // Unparseable payload yields no submitter; fall back cleanly.
  }
  return null;
}

function nonEmptyString(value: unknown): string | null {
  if (typeof value !== 'string') {
    return null;
  }
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function rowsOrRefuse<T>(result: RunViewResult<T>, what: string): T[] {
  if (!result.Success) {
    throw new FormPublishError(`Could not read ${what}; the review was not settled.`, { fault: true, logDetail: result.ErrorMessage });
  }
  return result.Results ?? [];
}
