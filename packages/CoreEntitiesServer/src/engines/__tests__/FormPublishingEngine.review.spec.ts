/**
 * Publish approval in `FormPublishingEngine` — `SubmitForReview` and `SettleReview` — against the
 * emulated database, with the REAL Form / Form Version server subclasses, so each test also proves
 * the version rules let the engine make the move (and only the engine).
 *
 * The workflow itself is a stub here (`startWorkflow`): what it is asked to start, and what happens
 * when it cannot start, are the engine's business; the graph's shape is `FormPublishReview.spec.ts`.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { UserInfo } from '@memberjunction/core';
import {
  AUTHOR,
  FORMS,
  VERSIONS,
  draftTables,
  formRow,
  formsWorld,
  publishedSnapshotJson,
  rowsOf,
  versionRow,
  type ServerSubclasses,
} from '../../testing/forms-world.js';
import type { FakeProviderConfig, FakeRow } from '../../testing/index.js';

vi.mock('@memberjunction/global', async () => {
  const actual = await vi.importActual<typeof import('@memberjunction/global')>('@memberjunction/global');
  return { ...actual, RegisterClass: () => () => undefined };
});

const logged = vi.hoisted(() => ({ errors: [] as string[], statuses: [] as string[] }));
vi.mock('@memberjunction/core', async () => {
  const actual = await vi.importActual<typeof import('@memberjunction/core')>('@memberjunction/core');
  return {
    ...actual,
    LogError: (message: string) => logged.errors.push(message),
    LogStatus: (message: string) => logged.statuses.push(message),
  };
});

vi.mock('@mj-biz-apps/forms-entities', async () => {
  const actual = await vi.importActual<typeof import('@mj-biz-apps/forms-entities')>('@mj-biz-apps/forms-entities');
  const { WriteThroughEntityBase } = await import('../../testing/write-through-entity.js');
  return {
    ...actual,
    mjBizAppsFormsFormEntity: WriteThroughEntityBase,
    mjBizAppsFormsFormVersionEntity: WriteThroughEntityBase,
  };
});

const { FormPublishingEngine, FormPublishError, REVIEW_IN_PROGRESS_MESSAGE } = await import('../FormPublishingEngine.js');
const { FormEntityServer } = await import('../../entities/FormEntityServer.js');
const { FormVersionEntityServer } = await import('../../entities/FormVersionEntityServer.js');

const SUBCLASSES = { FormEntityServer, FormVersionEntityServer } as unknown as ServerSubclasses;
const FORM_ID = '4d81af18-d0fe-5b39-b7de-6a0eb70c5766';
const ROLE_ID = 'a1a1a1a1-0000-4000-8000-000000000001';
const WORKFLOW_ID = 'b2b2b2b2-0000-4000-8000-000000000002';
const REVIEWED_ID = 'c3c3c3c3-0000-4000-8000-000000000003';

beforeEach(() => {
  logged.errors.length = 0;
  logged.statuses.length = 0;
});

function reviewTables(form: Partial<FakeRow> = { RequiresPublishApproval: true, PublishApproverRoleID: ROLE_ID }): Record<string, FakeRow[]> {
  const tables = draftTables();
  tables[FORMS] = [formRow(form)];
  return tables;
}

function world(tables = reviewTables(), config: Partial<FakeProviderConfig> = {}) {
  return formsWorld(SUBCLASSES, tables, config);
}

function submit(db: ReturnType<typeof world>, startWorkflow = vi.fn(async () => WORKFLOW_ID), user: UserInfo = AUTHOR) {
  return FormPublishingEngine.Instance.SubmitForReview(FORM_ID, db.provider, user, startWorkflow);
}

function versions(db: ReturnType<typeof world>): FakeRow[] {
  return rowsOf(db, VERSIONS);
}

describe('SubmitForReview', () => {
  it('writes the next version InReview with its snapshot and the workflow, and asks the approver role', async () => {
    const tables = reviewTables();
    tables[VERSIONS] = [versionRow('v1', 1, 'Published')];
    const db = world(tables);
    const startWorkflow = vi.fn(async () => WORKFLOW_ID);

    const result = await submit(db, startWorkflow);

    const held = versions(db).find((v) => v.ID === result.formVersionId);
    expect(held).toMatchObject({ VersionNumber: 2, Status: 'InReview', ApprovalWorkflowTaskID: WORKFLOW_ID });
    expect(JSON.parse(String(held?.DefinitionSnapshot)).formVersionId).toBe(result.formVersionId);
    expect(startWorkflow).toHaveBeenCalledWith({
      formId: FORM_ID, formName: 'Intake', formVersionId: result.formVersionId, versionNumber: 2, approverRoleId: ROLE_ID,
    });
    expect(result).toEqual({ formVersionId: result.formVersionId, versionNumber: 2, workflowTaskId: WORKFLOW_ID });
    expect(versions(db).find((v) => v.ID === 'v1')?.Status).toBe('Published');
    expect(db.transactions).toEqual(['begin', 'commit']);
  });

  it('refuses a form that does not require approval, and one with no approver role — before writing anything', async () => {
    for (const form of [{ RequiresPublishApproval: false }, { RequiresPublishApproval: true, PublishApproverRoleID: null }]) {
      const db = world(reviewTables(form));
      const startWorkflow = vi.fn(async () => WORKFLOW_ID);
      await expect(submit(db, startWorkflow)).rejects.toThrow(form.RequiresPublishApproval ? /names no approver role/ : /does not require approval/);
      expect(versions(db)).toEqual([]);
      expect(startWorkflow).not.toHaveBeenCalled();
    }
  });

  it('a workflow that cannot start leaves no version behind', async () => {
    const db = world();
    const startWorkflow = vi.fn(async (): Promise<string> => {
      throw new FormPublishError('The approval request could not be started, so nothing was requested.', { fault: true });
    });

    await expect(submit(db, startWorkflow)).rejects.toThrow(/could not be started/);

    expect(versions(db)).toEqual([]);
    expect(db.transactions).toEqual(['begin', 'rollback']);
  });

  it('names a second request for the same form in plain words', async () => {
    const db = world(reviewTables(), {
      failSaveWhen: (entity, values) => (entity === VERSIONS && values.Status === 'InReview' ? 'Violation of UNIQUE KEY constraint \'UQ_FormVersion_OneInReview\'' : false),
    });

    await expect(submit(db)).rejects.toThrow(REVIEW_IN_PROGRESS_MESSAGE);
  });

  it('refuses a draft whose snapshot does not parse before writing a version or starting a workflow (#146)', async () => {
    const tables = reviewTables({ Name: 'Approval Intake', RequiresPublishApproval: true, PublishApproverRoleID: ROLE_ID });
    tables['MJ_BizApps_Forms: Form Questions'] = [
      {
        ID: 'q1',
        FormID: FORM_ID,
        PageID: 'p1',
        QuestionType: 'Signature',
        Prompt: 'Sign',
        HelpText: null,
        IsRequired: false,
        DisplayOrder: 0,
        ConditionalRule: null,
        ValidationRule: null,
        ScoringConfig: null,
        Settings: null,
      },
    ];
    const db = world(tables);
    const startWorkflow = vi.fn(async () => WORKFLOW_ID);

    await expect(submit(db, startWorkflow)).rejects.toThrow(/Approval Intake/);
    expect(versions(db)).toEqual([]);
    expect(startWorkflow).not.toHaveBeenCalled();
  });
});

describe('Publish on a form that requires approval', () => {
  it('is refused, pointing the author at approval', async () => {
    const db = world();
    await expect(FormPublishingEngine.Instance.Publish(FORM_ID, db.provider, AUTHOR)).rejects.toThrow(/requires approval before it is published/);
    expect(versions(db)).toEqual([]);
  });
});

describe('SettleReview', () => {
  function reviewing(): ReturnType<typeof world> {
    const tables = reviewTables();
    tables[VERSIONS] = [
      versionRow('v1', 1, 'Published'),
      { ...versionRow(REVIEWED_ID, 2, 'InReview'), PublishedAt: null, ApprovalWorkflowTaskID: WORKFLOW_ID, ReviewNotes: null },
    ];
    return world(tables);
  }

  function settle(db: ReturnType<typeof world>, approved: boolean, notes: string | null = null) {
    return FormPublishingEngine.Instance.SettleReview(REVIEWED_ID, { approved, notes }, db.provider, AUTHOR);
  }

  it('approved: the reviewed version goes live in place of the current one, and the form is Published', async () => {
    const db = reviewing();

    const result = await settle(db, true, 'Looks good');

    expect(result).toEqual({ formVersionId: REVIEWED_ID, outcome: 'Published', alreadySettled: false, retiredVersionIds: ['v1'] });
    expect(versions(db).map((v) => [v.ID, v.Status])).toEqual([['v1', 'Retired'], [REVIEWED_ID, 'Published']]);
    expect(versions(db)[1]).toMatchObject({ ReviewNotes: 'Looks good', DefinitionSnapshot: publishedSnapshotJson(REVIEWED_ID) });
    expect(versions(db)[1].PublishedAt).toBeInstanceOf(Date);
    expect(rowsOf(db, FORMS)[0].Status).toBe('Published');
  });

  it('rejected: the version is Rejected with the notes, and the live version keeps serving', async () => {
    const db = reviewing();

    const result = await settle(db, false, 'Question 3 is unclear');

    expect(result).toMatchObject({ outcome: 'Rejected', alreadySettled: false, retiredVersionIds: [] });
    expect(versions(db).map((v) => [v.ID, v.Status, v.ReviewNotes ?? null])).toEqual([
      ['v1', 'Published', null],
      [REVIEWED_ID, 'Rejected', 'Question 3 is unclear'],
    ]);
  });

  it('is idempotent: settling a settled version again writes nothing and reports what it was settled as', async () => {
    const db = reviewing();
    await settle(db, true);
    const writesAfterFirst = db.saved.length;

    expect(await settle(db, false)).toEqual({ formVersionId: REVIEWED_ID, outcome: 'Published', alreadySettled: true, retiredVersionIds: [] });
    expect(db.saved.length).toBe(writesAfterFirst);
  });

  it('refuses a version that is not in review', async () => {
    const tables = reviewTables();
    tables[VERSIONS] = [versionRow(REVIEWED_ID, 1, 'Draft')];
    const db = world(tables);

    await expect(settle(db, true)).rejects.toThrow(/is Draft, not waiting for approval/);
  });

  it('settles an approved InReview version with a corrupt JSON snapshot as Rejected, keeping the incumbent live and unblocking a new request (#146)', async () => {
    const tables = reviewTables({ Name: 'Approval Intake', RequiresPublishApproval: true, PublishApproverRoleID: ROLE_ID });
    tables[VERSIONS] = [
      versionRow('v1', 1, 'Published'),
      { ...versionRow(REVIEWED_ID, 2, 'InReview'), DefinitionSnapshot: '{', PublishedAt: null, ApprovalWorkflowTaskID: WORKFLOW_ID, ReviewNotes: null },
    ];
    const db = world(tables);

    const result = await settle(db, true, 'Looks good');

    expect(result).toEqual({ formVersionId: REVIEWED_ID, outcome: 'Rejected', alreadySettled: false, retiredVersionIds: [] });
    expect(versions(db).map((v) => [v.ID, v.Status])).toEqual([
      ['v1', 'Published'],
      [REVIEWED_ID, 'Rejected'],
    ]);
    expect(versions(db)[1].ReviewNotes).toMatch(/Approval Intake/);
    expect(versions(db)[1].ReviewNotes).toMatch(/snapshot cannot be served/i);
    expect(versions(db)[1].ReviewNotes).toMatch(/request approval again/i);
    expect(versions(db)[1].ReviewNotes).toMatch(/Approver's notes: Looks good/);
    expect(logged.errors.join('\n')).toMatch(/Approval Intake/);
    expect(logged.errors.join('\n')).toMatch(/parsePublishedDefinition/);

    // Because the broken version settled as Rejected instead of staying InReview, a new request succeeds.
    const startWorkflow = vi.fn(async () => 'd4d4d4d4-0000-4000-8000-000000000099');
    const nextRequest = await submit(db, startWorkflow);
    expect(nextRequest.versionNumber).toBe(3);
    expect(versions(db).map((v) => [v.VersionNumber, v.Status])).toEqual([
      [1, 'Published'],
      [2, 'Rejected'],
      [3, 'InReview'],
    ]);
  });

  it('settles an approved InReview version whose valid-JSON snapshot fails parsePublishedDefinition (blank name) as Rejected without retiring the incumbent (#146)', async () => {
    const tables = reviewTables({ Name: 'Approval Intake', RequiresPublishApproval: true, PublishApproverRoleID: ROLE_ID });
    tables[VERSIONS] = [
      versionRow('v1', 1, 'Published'),
      {
        ...versionRow(REVIEWED_ID, 2, 'InReview'),
        DefinitionSnapshot: publishedSnapshotJson(REVIEWED_ID, FORM_ID, { name: '' }),
        PublishedAt: null,
        ApprovalWorkflowTaskID: WORKFLOW_ID,
        ReviewNotes: null,
      },
    ];
    const db = world(tables);

    const result = await settle(db, true, 'Approved');

    expect(result).toEqual({ formVersionId: REVIEWED_ID, outcome: 'Rejected', alreadySettled: false, retiredVersionIds: [] });
    expect(versions(db).map((v) => [v.ID, v.Status])).toEqual([
      ['v1', 'Published'],
      [REVIEWED_ID, 'Rejected'],
    ]);
    expect(versions(db)[1].ReviewNotes).toMatch(/Approval Intake/);
    expect(versions(db)[1].ReviewNotes).toMatch(/snapshot cannot be served/i);
    expect(versions(db)[1].ReviewNotes).toMatch(/request approval again/i);
    expect(logged.errors.join('\n')).toMatch(/Approval Intake/);

    // A fresh SubmitForReview now succeeds and can be settled to replace v1.
    const startWorkflow = vi.fn(async () => 'd4d4d4d4-0000-4000-8000-000000000099');
    const nextRequest = await submit(db, startWorkflow);
    expect(nextRequest.versionNumber).toBe(3);
    const settled = await FormPublishingEngine.Instance.SettleReview(
      nextRequest.formVersionId,
      { approved: true, notes: 'Ready now' },
      db.provider,
      AUTHOR,
    );
    expect(settled).toEqual({
      formVersionId: nextRequest.formVersionId,
      outcome: 'Published',
      alreadySettled: false,
      retiredVersionIds: ['v1'],
    });
  });
});

describe('the review columns are the engine\'s alone', () => {
  it('an ordinary writer cannot point a version at a workflow', async () => {
    const db = world(reviewTables());
    const version = (await db.provider.GetEntityObject(VERSIONS, AUTHOR)) as unknown as Record<string, unknown> & {
      NewRecord(): boolean;
      Save(): Promise<boolean>;
      LatestResult: { CompleteMessage: string } | null;
    };
    version.NewRecord();
    Object.assign(version, { FormID: FORM_ID, VersionNumber: 1, Status: 'Draft', ApprovalWorkflowTaskID: WORKFLOW_ID });

    expect(await version.Save()).toBe(false);
    expect(version.LatestResult?.CompleteMessage).toMatch(/only the publishing engine writes it/);
  });
});

describe('the approval settings cannot be switched off by the author they gate', () => {
  const APPROVER = { ...AUTHOR, ID: 'approver-1', UserRoles: [{ RoleID: ROLE_ID.toUpperCase() }] } as unknown as UserInfo;
  const OWNER = { ...AUTHOR, ID: 'owner-1', Type: 'Owner' } as unknown as UserInfo;
  const OTHER_ROLE = 'd4d4d4d4-0000-4000-8000-000000000004';

  type FormRecord = Record<string, unknown> & {
    Load(id: string): Promise<boolean>;
    Save(): Promise<boolean>;
    LatestResult: { CompleteMessage: string } | null;
  };

  async function formAs(db: ReturnType<typeof world>, user: UserInfo): Promise<FormRecord> {
    const form = (await db.provider.GetEntityObject(FORMS, user)) as unknown as FormRecord;
    expect(await form.Load(FORM_ID)).toBe(true);
    // The world attaches AUTHOR to every entity it builds; this test is about who the writer is.
    form.ContextCurrentUser = user;
    return form;
  }

  it('an author cannot turn approval off, so Publish stays refused', async () => {
    const db = world();
    const form = await formAs(db, AUTHOR);
    Object.assign(form, { RequiresPublishApproval: false, PublishApproverRoleID: null });

    expect(await form.Save()).toBe(false);
    expect(form.LatestResult?.CompleteMessage).toMatch(/Only a member of its approver role, or an owner/);
    expect(rowsOf(db, FORMS)[0]).toMatchObject({ RequiresPublishApproval: true, PublishApproverRoleID: ROLE_ID });
    await expect(FormPublishingEngine.Instance.Publish(FORM_ID, db.provider, AUTHOR)).rejects.toThrow(/requires approval/);
  });

  it('an author cannot point approval at a different role', async () => {
    const db = world();
    const form = await formAs(db, AUTHOR);
    form.PublishApproverRoleID = OTHER_ROLE;

    expect(await form.Save()).toBe(false);
    expect(rowsOf(db, FORMS)[0].PublishApproverRoleID).toBe(ROLE_ID);
  });

  it('a member of the approver role may turn approval off (role ids compared case-insensitively)', async () => {
    const db = world();
    const form = await formAs(db, APPROVER);
    Object.assign(form, { RequiresPublishApproval: false, PublishApproverRoleID: null });

    expect(await form.Save(), form.LatestResult?.CompleteMessage).toBe(true);
    expect(rowsOf(db, FORMS)[0]).toMatchObject({ RequiresPublishApproval: false, PublishApproverRoleID: null });
  });

  it('an owner may change the approver role', async () => {
    const db = world();
    const form = await formAs(db, OWNER);
    form.PublishApproverRoleID = OTHER_ROLE;

    expect(await form.Save(), form.LatestResult?.CompleteMessage).toBe(true);
    expect(rowsOf(db, FORMS)[0].PublishApproverRoleID).toBe(OTHER_ROLE);
  });

  it('nobody, not even an approver, changes the settings while a version is waiting for approval', async () => {
    const tables = reviewTables();
    tables[VERSIONS] = [{ ...versionRow(REVIEWED_ID, 1, 'InReview'), PublishedAt: null, ApprovalWorkflowTaskID: WORKFLOW_ID }];
    const db = world(tables);
    const form = await formAs(db, APPROVER);
    form.RequiresPublishApproval = false;
    form.PublishApproverRoleID = null;

    expect(await form.Save()).toBe(false);
    expect(form.LatestResult?.CompleteMessage).toMatch(/waiting for approval/);
  });

  it('any author may opt a form in, but only by naming the approver role', async () => {
    const db = world(reviewTables({ RequiresPublishApproval: false, PublishApproverRoleID: null }));
    const form = await formAs(db, AUTHOR);
    form.RequiresPublishApproval = true;
    expect(await form.Save()).toBe(false);
    expect(form.LatestResult?.CompleteMessage).toMatch(/must name the role/);

    form.PublishApproverRoleID = ROLE_ID;
    expect(await form.Save()).toBe(true);
    expect(rowsOf(db, FORMS)[0]).toMatchObject({ RequiresPublishApproval: true, PublishApproverRoleID: ROLE_ID });
  });
});

describe('a review never puts an older snapshot over a newer one', () => {
  it('Publish is refused while a version is waiting for approval', async () => {
    const tables = reviewTables({ RequiresPublishApproval: false, PublishApproverRoleID: null });
    tables[VERSIONS] = [
      versionRow('v1', 1, 'Published'),
      { ...versionRow(REVIEWED_ID, 2, 'InReview'), PublishedAt: null, ApprovalWorkflowTaskID: WORKFLOW_ID },
    ];
    const db = world(tables);

    await expect(FormPublishingEngine.Instance.Publish(FORM_ID, db.provider, AUTHOR)).rejects.toThrow(
      /Version 2 of form .* is waiting for approval/,
    );
    expect(versions(db).map((v) => [v.ID, v.Status])).toEqual([['v1', 'Published'], [REVIEWED_ID, 'InReview']]);
  });

  it('an approval of a version older than the live one settles as rejected, and the newer version keeps serving', async () => {
    const tables = reviewTables();
    tables[VERSIONS] = [
      versionRow('v1', 1, 'Retired'),
      { ...versionRow(REVIEWED_ID, 2, 'InReview'), PublishedAt: null, ApprovalWorkflowTaskID: WORKFLOW_ID, ReviewNotes: null },
      versionRow('v3', 3, 'Published'),
    ];
    const db = world(tables);

    const result = await FormPublishingEngine.Instance.SettleReview(REVIEWED_ID, { approved: true, notes: 'ok' }, db.provider, AUTHOR);

    expect(result).toMatchObject({ outcome: 'Rejected', alreadySettled: false, retiredVersionIds: [] });
    expect(versions(db).map((v) => [v.ID, v.Status])).toEqual([['v1', 'Retired'], [REVIEWED_ID, 'Rejected'], ['v3', 'Published']]);
    expect(versions(db)[1].ReviewNotes).toMatch(/version 3 went live while this one was in review.*Approver's notes: ok/);
  });
});
