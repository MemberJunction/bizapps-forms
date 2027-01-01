/**
 * The publish-approval workflow: the graph it submits, how it reads the approver's decision, and the
 * settle path end to end over the emulated database (the version rules run for real).
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { UserInfo } from '@memberjunction/core';
import { ValidateTaskGraphSpec } from '@memberjunction/ai-core-plus';
import { AUTHOR, FORMS, VERSIONS, draftTables, formRow, formsWorld, rowsOf, versionRow, type ServerSubclasses } from '../../testing/forms-world.js';
import type { FakeRow } from '../../testing/index.js';
import { FORMS_ENTITY } from '../../shared/entity-names.js';
import { FORMS_APPLICATION_ID, type ExtendedSendNotificationParams } from '../../shared/forms-notifications.js';

vi.mock('@memberjunction/global', async () => {
  const actual = await vi.importActual<typeof import('@memberjunction/global')>('@memberjunction/global');
  return { ...actual, RegisterClass: () => () => undefined };
});

vi.mock('@memberjunction/core', async () => {
  const actual = await vi.importActual<typeof import('@memberjunction/core')>('@memberjunction/core');
  return { ...actual, LogError: vi.fn(), LogStatus: vi.fn() };
});

vi.mock('@mj-biz-apps/forms-entities', async () => {
  const actual = await vi.importActual<typeof import('@mj-biz-apps/forms-entities')>('@mj-biz-apps/forms-entities');
  const { WriteThroughEntityBase } = await import('../../testing/write-through-entity.js');
  return { ...actual, mjBizAppsFormsFormEntity: WriteThroughEntityBase, mjBizAppsFormsFormVersionEntity: WriteThroughEntityBase };
});

const submitted = vi.hoisted(() => ({ result: { Success: true, ParentTaskID: 'b2b2b2b2-0000-4000-8000-000000000002' } as { Success: boolean; ParentTaskID?: string; ErrorMessage?: string }, calls: [] as unknown[][] }));
vi.mock('@memberjunction/task-graph', () => ({
  TaskGraphService: class {
    public async Submit(...args: unknown[]) {
      submitted.calls.push(args);
      return submitted.result;
    }
  },
}));
vi.mock('@memberjunction/core-entities', async () => {
  const actual = await vi.importActual<typeof import('@memberjunction/core-entities')>('@memberjunction/core-entities');
  return { ...actual, MJEnvironmentEntityExtended: { DefaultEnvironmentID: 'env-default' } };
});

const {
  BuildPublishReviewSpec,
  ClassifyReviewSettlement,
  FormPublishReview,
  PUBLISH_REVIEW_PROVIDER,
  PUBLISH_REVIEW_SETTLED_NOTIFICATION_TYPE,
  ReadReviewDecision,
  SETTLE_PUBLISH_REVIEW_ACTION,
} = await import('../FormPublishReview.js');
const { FormEntityServer } = await import('../../entities/FormEntityServer.js');
const { FormVersionEntityServer } = await import('../../entities/FormVersionEntityServer.js');

const SUBCLASSES = { FormEntityServer, FormVersionEntityServer } as unknown as ServerSubclasses;
const FORM_ID = '4d81af18-d0fe-5b39-b7de-6a0eb70c5766';
const ROLE_ID = 'a1a1a1a1-0000-4000-8000-000000000001';
const WORKFLOW_ID = 'b2b2b2b2-0000-4000-8000-000000000002';
const VERSION_ID = 'c3c3c3c3-0000-4000-8000-000000000003';
const TASKS = 'MJ: Tasks';

const REVIEW = { formId: FORM_ID, formName: 'Intake', formVersionId: VERSION_ID, versionNumber: 2, approverRoleId: ROLE_ID };

beforeEach(() => {
  submitted.calls = [];
  submitted.result = { Success: true, ParentTaskID: WORKFLOW_ID };
});

describe('BuildPublishReviewSpec', () => {
  const spec = BuildPublishReviewSpec(REVIEW);

  it('is a graph MJ accepts', () => {
    expect(ValidateTaskGraphSpec(spec).Valid).toBe(true);
  });

  it('asks the approver role through bizapps-tasks, linked to the version, and settles even if the review fails', () => {
    const [review, settle] = spec.tasks;
    expect(review).toMatchObject({
      kind: 'Human',
      policy: { onError: 'continue' },
      configuration: {
        provider: PUBLISH_REVIEW_PROVIDER,
        providerConfiguration: {
          assignees: [{ entity: 'MJ: Roles', recordID: ROLE_ID }],
          linkedRecord: { entity: 'MJ_BizApps_Forms: Form Versions', recordID: VERSION_ID },
          outputKey: 'approval',
        },
      },
    });
    expect(settle).toMatchObject({ kind: 'Action', dependsOn: [review.tempId], configuration: { actionName: SETTLE_PUBLISH_REVIEW_ACTION } });
    expect(JSON.parse(String((settle.configuration as { inputMapping: string }).inputMapping))).toEqual({ FormVersionID: VERSION_ID });
  });
});

describe('ReadReviewDecision', () => {
  const step = (Status: string, approval?: unknown, ErrorMessage: string | null = null) => ({
    ID: 's', Status, ErrorMessage, OutputPayload: approval === undefined ? null : JSON.stringify({ approval }),
  });

  it('publishes only on an explicit Approved: true, carrying the notes', () => {
    expect(ReadReviewDecision(step('Complete', { Approved: true, Notes: ' Fine ' }))).toEqual({ approved: true, notes: 'Fine' });
    expect(ReadReviewDecision(step('Complete', { Approved: 'true' }))).toEqual({ approved: false, notes: null });
    expect(ReadReviewDecision(step('Complete', { Approved: false, Notes: 'No' }))).toEqual({ approved: false, notes: 'No' });
    expect(ReadReviewDecision(step('Complete'))).toEqual({ approved: false, notes: null });
    expect(ReadReviewDecision({ ...step('Complete'), OutputPayload: '{not json' })).toEqual({ approved: false, notes: null });
  });

  it('rejects a review that failed, and waits while one is open', () => {
    expect(ReadReviewDecision(step('Failed', undefined, 'expired'))).toEqual({ approved: false, notes: 'The approval request did not complete: expired.' });
    expect(ReadReviewDecision(step('Waiting'))).toMatchObject({ settled: false });
    expect(ReadReviewDecision(undefined)).toMatchObject({ settled: false });
  });

  it('rejects a review that was cancelled or skipped, so the version does not stay in review forever', () => {
    expect(ReadReviewDecision(step('Cancelled'))).toEqual({ approved: false, notes: 'The approval request was cancelled before anyone decided.' });
    expect(ReadReviewDecision(step('Skipped'))).toEqual({ approved: false, notes: 'The approval request was skipped before anyone decided.' });
  });
});

describe('FormPublishReview', () => {
  function world(tasks: FakeRow[], versionStatus = 'InReview') {
    const tables = draftTables();
    tables[FORMS] = [formRow({ RequiresPublishApproval: true, PublishApproverRoleID: ROLE_ID })];
    tables[VERSIONS] = [
      versionRow('v1', 1, 'Published'),
      { ...versionRow(VERSION_ID, 2, versionStatus), ApprovalWorkflowTaskID: WORKFLOW_ID, ReviewNotes: null },
    ];
    tables[TASKS] = tasks;
    return formsWorld(SUBCLASSES, tables);
  }

  const reviewStep = (Status: string, approval?: unknown): FakeRow => ({
    ID: 'step-1', ParentID: WORKFLOW_ID, StepType: 'Human', Status, ErrorMessage: null,
    OutputPayload: approval === undefined ? null : JSON.stringify({ approval }),
  });

  it('RequestApproval submits the review graph as the author, in the default environment', async () => {
    const tables = draftTables();
    tables[FORMS] = [formRow({ RequiresPublishApproval: true, PublishApproverRoleID: ROLE_ID })];
    const db = formsWorld(SUBCLASSES, tables);

    const result = await FormPublishReview.Instance.RequestApproval(FORM_ID, db.provider, AUTHOR);

    expect(result.workflowTaskId).toBe(WORKFLOW_ID);
    expect(submitted.calls[0][1]).toMatchObject({ EnvironmentID: 'env-default', ContextUser: AUTHOR, Provider: db.provider });
  });

  it('RequestApproval leaves nothing behind when the workflow is refused', async () => {
    submitted.result = { Success: false, ErrorMessage: 'provider BizAppsTasks is not registered' };
    const tables = draftTables();
    tables[FORMS] = [formRow({ RequiresPublishApproval: true, PublishApproverRoleID: ROLE_ID })];
    const db = formsWorld(SUBCLASSES, tables);

    await expect(FormPublishReview.Instance.RequestApproval(FORM_ID, db.provider, AUTHOR)).rejects.toThrow(/could not be started/);
    expect(rowsOf(db, VERSIONS)).toEqual([]);
  });

  it('SettleReview publishes on the decision its own review step recorded', async () => {
    const db = world([reviewStep('Complete', { Approved: true, Notes: 'Ship it' })]);

    const result = await FormPublishReview.Instance.SettleReview(VERSION_ID, db.provider, AUTHOR);

    expect(result).toMatchObject({ settled: true, outcome: 'Published', retiredVersionIds: ['v1'] });
    expect(rowsOf(db, VERSIONS).map((v) => v.Status)).toEqual(['Retired', 'Published']);
  });

  it('SettleReview writes nothing while the approver has not decided', async () => {
    const db = world([reviewStep('Waiting')]);

    expect(await FormPublishReview.Instance.SettleReview(VERSION_ID, db.provider, AUTHOR)).toMatchObject({ settled: false });
    expect(rowsOf(db, VERSIONS).map((v) => v.Status)).toEqual(['Published', 'InReview']);
  });

  it('SettleReview on a version already settled reports it without reading the workflow', async () => {
    const db = world([], 'Rejected');

    expect(await FormPublishReview.Instance.SettleReview(VERSION_ID, db.provider, AUTHOR)).toMatchObject({
      settled: true, outcome: 'Rejected', alreadySettled: true,
    });
  });

  describe('Forms: Publish Review Settled notification (author-only, zero approver duplication)', () => {
    const VERSION_AUTHOR_ID = 'author-user-999';
    const APPROVER_DISPATCHER = { ...AUTHOR, ID: 'system-dispatcher' } as unknown as UserInfo;

    function recordingSend(result: { success: boolean; errors?: string[] } = { success: true }) {
      const calls: Array<{ params: ExtendedSendNotificationParams; user: unknown }> = [];
      const send = async (params: ExtendedSendNotificationParams, user: unknown) => {
        calls.push({ params, user });
        return result;
      };
      return { send, calls };
    }

    it('ClassifyReviewSettlement distinguishes Approved, Rejected, and Expired', () => {
      expect(ClassifyReviewSettlement('Published', { ID: 's', Status: 'Complete', OutputPayload: null, ErrorMessage: null })).toBe('Approved');
      expect(ClassifyReviewSettlement('Rejected', { ID: 's', Status: 'Complete', OutputPayload: null, ErrorMessage: null })).toBe('Rejected');
      expect(ClassifyReviewSettlement('Rejected', { ID: 's', Status: 'Failed', OutputPayload: null, ErrorMessage: 'expired' })).toBe('Expired');
      expect(ClassifyReviewSettlement('Rejected', { ID: 's', Status: 'Failed', OutputPayload: null, ErrorMessage: null })).toBe('Expired');
      expect(ClassifyReviewSettlement('Rejected', { ID: 's', Status: 'Cancelled', OutputPayload: null, ErrorMessage: null })).toBe('Rejected');
    });

    it('notifies ONLY the form version author when review settles as Approved', async () => {
      const db = world([{ ...reviewStep('Complete', { Approved: true, Notes: 'Ship it' }), UserID: VERSION_AUTHOR_ID }]);
      const { send, calls } = recordingSend();

      const result = await FormPublishReview.Instance.SettleReview(VERSION_ID, db.provider, APPROVER_DISPATCHER, { send });

      expect(result).toMatchObject({ settled: true, outcome: 'Published', alreadySettled: false });
      expect(calls).toHaveLength(1);
      expect(calls[0].params).toMatchObject({
        userId: VERSION_AUTHOR_ID,
        typeNameOrId: PUBLISH_REVIEW_SETTLED_NOTIFICATION_TYPE,
        priority: 'Normal',
        needsAction: false,
        sourceApplicationId: FORMS_APPLICATION_ID,
        resourceEntityName: FORMS_ENTITY.FormVersion,
        resourceRecordId: VERSION_ID,
        resourceConfiguration: {
          FormID: FORM_ID,
          FormVersionID: VERSION_ID,
          VersionNumber: 2,
          Outcome: 'Approved',
          VersionStatus: 'Published',
          ApprovalWorkflowTaskID: WORKFLOW_ID,
        },
      });
      expect(calls[0].params.title).toContain('approved');
      expect(calls[0].params.title).toContain('Intake');
      expect(calls[0].params.message).toContain('Ship it');
    });

    it('notifies ONLY the form version author when review settles as Rejected', async () => {
      const db = world([{ ...reviewStep('Complete', { Approved: false, Notes: 'Fix privacy copy' }), UserID: VERSION_AUTHOR_ID }]);
      const { send, calls } = recordingSend();

      const result = await FormPublishReview.Instance.SettleReview(VERSION_ID, db.provider, APPROVER_DISPATCHER, { send });

      expect(result).toMatchObject({ settled: true, outcome: 'Rejected', alreadySettled: false });
      expect(calls).toHaveLength(1);
      expect(calls[0].params).toMatchObject({
        userId: VERSION_AUTHOR_ID,
        typeNameOrId: 'Forms: Publish Review Settled',
        priority: 'Normal',
        needsAction: false,
        sourceApplicationId: FORMS_APPLICATION_ID,
        resourceEntityName: FORMS_ENTITY.FormVersion,
        resourceRecordId: VERSION_ID,
        resourceConfiguration: expect.objectContaining({ Outcome: 'Rejected', VersionStatus: 'Rejected' }),
      });
      expect(calls[0].params.title).toContain('rejected');
      expect(calls[0].params.message).toContain('Fix privacy copy');
    });

    it('notifies ONLY the form version author when review settles as Expired', async () => {
      const db = world([{
        ID: 'step-1',
        ParentID: WORKFLOW_ID,
        StepType: 'Human',
        Status: 'Failed',
        ErrorMessage: 'Approval request expired after 14 days',
        OutputPayload: null,
        UserID: VERSION_AUTHOR_ID,
      }]);
      const { send, calls } = recordingSend();

      const result = await FormPublishReview.Instance.SettleReview(VERSION_ID, db.provider, APPROVER_DISPATCHER, { send });

      expect(result).toMatchObject({ settled: true, outcome: 'Rejected', alreadySettled: false });
      expect(calls).toHaveLength(1);
      expect(calls[0].params).toMatchObject({
        userId: VERSION_AUTHOR_ID,
        typeNameOrId: 'Forms: Publish Review Settled',
        priority: 'Normal',
        needsAction: false,
        sourceApplicationId: FORMS_APPLICATION_ID,
        resourceEntityName: FORMS_ENTITY.FormVersion,
        resourceRecordId: VERSION_ID,
        resourceConfiguration: expect.objectContaining({ Outcome: 'Expired', VersionStatus: 'Rejected' }),
      });
      expect(calls[0].params.title).toContain('expired');
    });

    it('falls back to workflow parent submittedByUserID or form OwnerUserID when review step has no UserID', async () => {
      const db = world([
        reviewStep('Complete', { Approved: true }),
        { ID: WORKFLOW_ID, ParentID: null, StepType: null, UserID: null, InputPayload: JSON.stringify({ submittedByUserID: VERSION_AUTHOR_ID }) },
      ]);
      const { send, calls } = recordingSend();

      await FormPublishReview.Instance.SettleReview(VERSION_ID, db.provider, APPROVER_DISPATCHER, { send });

      expect(calls).toHaveLength(1);
      expect(calls[0].params.userId).toBe(VERSION_AUTHOR_ID);

      // Fallback to Form.OwnerUserID when neither step nor parent task carries a submitter.
      const tables = draftTables();
      tables[FORMS] = [formRow({ RequiresPublishApproval: true, PublishApproverRoleID: ROLE_ID, OwnerUserID: 'form-owner-42' })];
      tables[VERSIONS] = [
        versionRow('v1', 1, 'Published'),
        { ...versionRow(VERSION_ID, 2, 'InReview'), ApprovalWorkflowTaskID: WORKFLOW_ID, ReviewNotes: null },
      ];
      tables[TASKS] = [reviewStep('Complete', { Approved: true })];
      const dbOwnerFallback = formsWorld(SUBCLASSES, tables);
      const fallbackSend = recordingSend();

      await FormPublishReview.Instance.SettleReview(VERSION_ID, dbOwnerFallback.provider, APPROVER_DISPATCHER, { send: fallbackSend.send });
      expect(fallbackSend.calls).toHaveLength(1);
      expect(fallbackSend.calls[0].params.userId).toBe('form-owner-42');
    });

    it('emits ZERO notifications when alreadySettled, pending, or no author can be resolved', async () => {
      const { send, calls } = recordingSend();

      // Already settled
      const dbAlready = world([], 'Published');
      await FormPublishReview.Instance.SettleReview(VERSION_ID, dbAlready.provider, APPROVER_DISPATCHER, { send });

      // Pending (Waiting)
      const dbWaiting = world([{ ...reviewStep('Waiting'), UserID: VERSION_AUTHOR_ID }]);
      await FormPublishReview.Instance.SettleReview(VERSION_ID, dbWaiting.provider, APPROVER_DISPATCHER, { send });

      // No author anywhere (reviewStep.UserID absent, no parent task, Form.OwnerUserID null)
      const dbNoAuthor = world([reviewStep('Complete', { Approved: true })]);
      await FormPublishReview.Instance.SettleReview(VERSION_ID, dbNoAuthor.provider, APPROVER_DISPATCHER, { send });

      expect(calls).toEqual([]);
    });

    it('RequestApproval delegates approver notifications to bizapps-tasks and never emits Forms notifications', async () => {
      const tables = draftTables();
      tables[FORMS] = [formRow({ RequiresPublishApproval: true, PublishApproverRoleID: ROLE_ID, OwnerUserID: VERSION_AUTHOR_ID })];
      const db = formsWorld(SUBCLASSES, tables);

      const result = await FormPublishReview.Instance.RequestApproval(FORM_ID, db.provider, AUTHOR);

      expect(result.workflowTaskId).toBe(WORKFLOW_ID);
      // TaskGraph receives the Human step targeting bizapps-tasks; FormPublishReview never notifies approvers directly.
      expect(submitted.calls).toHaveLength(1);
      const [spec] = submitted.calls[0] as [{ tasks: Array<{ configuration?: { provider?: string } }> }];
      expect(spec.tasks[0]?.configuration?.provider).toBe(PUBLISH_REVIEW_PROVIDER);
    });

    it('keeps SettleReview successful when notification delivery throws or returns failure (best-effort)', async () => {
      const db = world([{ ...reviewStep('Complete', { Approved: true }), UserID: VERSION_AUTHOR_ID }]);

      const result = await FormPublishReview.Instance.SettleReview(VERSION_ID, db.provider, APPROVER_DISPATCHER, {
        send: async () => {
          throw new Error('NotificationEngine unavailable');
        },
      });

      expect(result).toMatchObject({ settled: true, outcome: 'Published', alreadySettled: false });
      expect(rowsOf(db, VERSIONS).map((v) => v.Status)).toEqual(['Retired', 'Published']);
    });
  });
});
