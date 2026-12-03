/**
 * Edit after submit while the distribution is open (identified-respondents plan Task A4).
 *
 * The owner explicitly REOPENS a submitted response (`ReopenResponse`): it stays `Complete` and
 * counted with its sealed answers untouched while they edit. The edit is ONE final save naming the
 * revision it was based on (`editingRevision`); under the response row lock it replaces the answers,
 * bumps `SubmissionRevision`, clears `EditOpenRevision`, and never takes a second quota slot. A final
 * that is behind the stored revision with different answers is a CONFLICT; anything else on a
 * Complete row stays today's idempotent no-op.
 */
import { beforeEach, describe, expect, it } from 'vitest';
import type { UserInfo } from '@memberjunction/core';

import { resetPublicSubmitConfigForTests } from '../../../submission/config.js';
import { FormsRateLimiter } from '../../../submission/rate-limit.js';
import { FORMS_ENTITY } from '../../../shared/entity-names.js';
import { saveThroughEngine, recordingQueue, type EngineSaveContext, type EngineSaveSubmission, type RecordingQueue } from './harness.js';
import { FormSubmissionEngine } from '../../FormSubmissionEngine.js';
import {
  makeContextUser,
  makeDefinition,
  makeDistribution,
  makeFakeProvider,
  makeVersion,
  respondentPermissions,
  type ExistingResponseRow,
  type FakeProvider,
  type FakeRow,
} from '../../../testing/index.js';

const DIST = 'dist-1';
const RESPONSE = '9da322e6-0000-4000-8000-0000000000e1';
const OWNER = 'sess-owner';
const RECIPIENT = 'b7c1a2d3-0000-4000-8000-0000000000e2';

function sealed(overrides?: Partial<ExistingResponseRow>): ExistingResponseRow {
  return {
    ID: RESPONSE,
    Status: 'Complete',
    FormVersionID: 'ver-1',
    AnonymousSessionID: OWNER,
    FormDistributionID: DIST,
    SourceMetadata: JSON.stringify({ clientResponseId: RESPONSE }),
    SubmissionRevision: 1,
    EditOpenRevision: null,
    ...overrides,
  };
}

interface World {
  fake: FakeProvider;
  ctx: EngineSaveContext;
  queue: RecordingQueue;
  row: () => ExistingResponseRow;
}

function world(args: {
  response?: ExistingResponseRow;
  storedName?: string;
  sessionId?: string;
  scope?: string;
  recipients?: FakeRow[];
  distribution?: Parameters<typeof makeDistribution>[0];
  now?: Date;
}): World {
  const fake = makeFakeProvider({
    distribution: makeDistribution({ ResponseCount: 1, ...args.distribution }),
    version: makeVersion(makeDefinition()),
    createPermissions: respondentPermissions(),
    existingResponses: [args.response ?? sealed()],
    existingAnswers: [{ ID: 'ans-1', QuestionID: 'q-name', TextValue: args.storedName ?? 'Ada' }],
    tables: { [FORMS_ENTITY.DistributionRecipient]: args.recipients ?? [] },
  });
  const queue = recordingQueue();
  const ctx: EngineSaveContext = {
    provider: fake.provider,
    contextUser: makeContextUser(),
    elevatedUser: makeContextUser(),
    sessionId: args.sessionId ?? OWNER,
    scopeResourceId: args.scope ?? DIST,
    queue,
  };
  return { fake, ctx, queue, row: () => fake.responses.get(RESPONSE) as ExistingResponseRow };
}

function edit(name: string, overrides?: Partial<EngineSaveSubmission>): EngineSaveSubmission {
  return {
    distributionSlug: 'public-1',
    formVersionId: 'ver-1',
    clientResponseId: RESPONSE,
    answers: [{ questionId: 'q-name', textValue: name }],
    editingRevision: 1,
    ...overrides,
  };
}

function scoped(scope: string): UserInfo {
  return { ...makeContextUser(), MagicLinkScope: { ResourceID: scope } } as unknown as UserInfo;
}

function reopen(w: World, overrides?: { responseId?: string; sessionId?: string; scope?: string; now?: Date }) {
  return FormSubmissionEngine.Instance.ReopenResponse(
    { distributionSlug: 'public-1', responseId: overrides?.responseId ?? RESPONSE, caller: { sessionId: overrides?.sessionId ?? w.ctx.sessionId } },
    w.fake.provider,
    scoped(overrides?.scope ?? w.ctx.scopeResourceId ?? DIST),
    { systemUser: makeContextUser(), now: overrides?.now },
  );
}

function answerWrites(fake: FakeProvider): Record<string, unknown>[] {
  return fake.saved.filter((s) => s.entityName === FORMS_ENTITY.FormResponseAnswer).map((s) => s.values);
}

function slotTaken(fake: FakeProvider): boolean {
  return fake.statements.some((s) => s.sql.includes('spFormDistributionConsumeResponseSlot'));
}

beforeEach(() => {
  FormsRateLimiter.Instance.resetForTests();
  resetPublicSubmitConfigForTests();
  FormSubmissionEngine.Instance.ResetInFlightForTests();
});

describe('resubmit increments revision without re-counting', () => {
  it('reopen, then one final naming the revision, replaces the answers and bumps the revision', async () => {
    const w = world({});

    const opened = await reopen(w);
    expect(opened).toEqual({ success: true, submissionRevision: 1 });
    expect(w.row().EditOpenRevision).toBe(1);
    expect(w.row().Status).toBe('Complete');

    const result = await saveThroughEngine(w.ctx, edit('Grace'));

    expect(result.success).toBe(true);
    expect(result.status).toBe('Complete');
    expect(result.outcome).toBe('ended');
    expect(result.submissionRevision).toBe(2);
    expect(w.row().SubmissionRevision).toBe(2);
    expect(w.row().EditOpenRevision).toBeNull();
    expect(answerWrites(w.fake).map((a) => a.TextValue)).toEqual(['Grace']);
    expect(slotTaken(w.fake)).toBe(false);
    expect(w.fake.distribution?.ResponseCount).toBe(1);
    // The automations run again — for the new revision.
    expect(w.queue.published).toEqual([
      expect.objectContaining({ ResponseID: RESPONSE, Trigger: 'OnComplete', SubmissionRevision: 2 }),
    ]);
  });

  it('a resubmit on a full distribution is not refused by the quota it already holds a slot in', async () => {
    const w = world({ response: sealed({ EditOpenRevision: 1 }), distribution: { MaxResponses: 1, ResponseCount: 1 } });

    const result = await saveThroughEngine(w.ctx, edit('Grace'));

    expect(result.success).toBe(true);
    expect(result.submissionRevision).toBe(2);
  });

  it('an edit whose answers reach a knockout is refused and the sealed answers stand', async () => {
    const base = makeDefinition();
    const definition = makeDefinition({
      pages: [
        {
          ...base.pages[0],
          questions: [
            {
              ...base.pages[0].questions[0],
              conditionalRule: {
                jump: [{ when: { all: [{ questionId: 'q-name', op: 'equals', value: 'nope' }] }, target: { kind: 'ending', id: 'end-ko' } }],
              },
            },
          ],
        },
      ],
      endScreens: [
        { id: 'end-ko', screenType: 'Ending', title: 'Not eligible', displayOrder: 1, isDisqualification: true },
        { id: 'end-ok', screenType: 'Ending', title: 'Thanks', displayOrder: 2, isDefault: true },
      ],
    });
    const fake = makeFakeProvider({
      distribution: makeDistribution({ ResponseCount: 1 }),
      version: makeVersion(definition),
      createPermissions: respondentPermissions(),
      existingResponses: [sealed({ EditOpenRevision: 1 })],
      existingAnswers: [{ ID: 'ans-1', QuestionID: 'q-name', TextValue: 'Ada' }],
    });
    const ctx: EngineSaveContext = { provider: fake.provider, contextUser: makeContextUser(), elevatedUser: makeContextUser(), sessionId: OWNER, scopeResourceId: DIST };

    const result = await saveThroughEngine(ctx, edit('nope'));

    expect(result.success).toBe(false);
    expect(answerWrites(fake)).toEqual([]);
    expect(fake.responses.get(RESPONSE)?.SubmissionRevision).toBe(1);
  });
});

describe('duplicate final after resubmit is a no-op', () => {
  it('a retry of the accepted edit (same answers, the old revision) writes nothing and queues nothing', async () => {
    const w = world({ response: sealed({ SubmissionRevision: 2, EditOpenRevision: null }), storedName: 'Grace' });

    const result = await saveThroughEngine(w.ctx, edit('Grace', { editingRevision: 1 }));

    expect(result.success).toBe(true);
    expect(result.status).toBe('Complete');
    expect(result.conflict).toBeUndefined();
    expect(result.submissionRevision).toBe(2);
    expect(answerWrites(w.fake)).toEqual([]);
    expect(w.queue.published).toEqual([]);
    expect(w.row().SubmissionRevision).toBe(2);
  });
});

describe('two concurrent resubmits produce one revision and the loser gets a conflict', () => {
  it('the second final naming the same revision with different answers is a conflict and writes nothing', async () => {
    const w = world({ response: sealed({ EditOpenRevision: 1 }) });

    const first = await saveThroughEngine(w.ctx, edit('Grace'));
    const writesAfterFirst = answerWrites(w.fake).length;
    const second = await saveThroughEngine(w.ctx, edit('Hopper'));

    expect(first.success).toBe(true);
    expect(first.submissionRevision).toBe(2);
    expect(second.success).toBe(false);
    expect(second.conflict).toBe(true);
    expect(answerWrites(w.fake)).toHaveLength(writesAfterFirst);
    expect(w.row().SubmissionRevision).toBe(2);
    expect(w.queue.published).toHaveLength(1);
  });
});

describe('final without reopen on a Complete row is a no-op', () => {
  it('an editingRevision with no edit open writes nothing', async () => {
    const w = world({});

    const result = await saveThroughEngine(w.ctx, edit('Grace'));

    expect(result.success).toBe(true);
    expect(result.status).toBe('Complete');
    expect(answerWrites(w.fake)).toEqual([]);
    expect(w.row().SubmissionRevision).toBe(1);
    expect(w.queue.published).toEqual([]);
  });

  it('a plain final (no editingRevision) with an edit open writes nothing', async () => {
    const w = world({ response: sealed({ EditOpenRevision: 1 }) });

    const result = await saveThroughEngine(w.ctx, edit('Grace', { editingRevision: undefined }));

    expect(result.success).toBe(true);
    expect(answerWrites(w.fake)).toEqual([]);
    expect(w.row().EditOpenRevision).toBe(1);
  });

  it('a partial save on a Complete row with an edit open writes nothing', async () => {
    const w = world({ response: sealed({ EditOpenRevision: 1 }) });

    const result = await saveThroughEngine(w.ctx, edit('Grace', { partial: true }));

    expect(result.success).toBe(true);
    expect(answerWrites(w.fake)).toEqual([]);
    expect(w.row().SubmissionRevision).toBe(1);
  });

  it('a fresh completion reports revision 1 and that the owner may edit it', async () => {
    const fake = makeFakeProvider({
      distribution: makeDistribution(),
      version: makeVersion(makeDefinition()),
      createPermissions: respondentPermissions(),
    });
    const ctx: EngineSaveContext = { provider: fake.provider, contextUser: makeContextUser(), elevatedUser: makeContextUser(), sessionId: OWNER, scopeResourceId: DIST };

    const result = await saveThroughEngine(ctx, edit('Ada', { editingRevision: undefined, clientResponseId: '4a4a4a4a-0000-4000-8000-0000000000e3' }));

    expect(result.status).toBe('Complete');
    expect(result.submissionRevision).toBe(1);
    expect(result.editable).toBe(true);
  });

  it('a fresh completion without a session id is not editable (no owner proof)', async () => {
    const fake = makeFakeProvider({
      distribution: makeDistribution(),
      version: makeVersion(makeDefinition()),
      createPermissions: respondentPermissions(),
    });
    const ctx: EngineSaveContext = { provider: fake.provider, contextUser: makeContextUser(), elevatedUser: makeContextUser(), sessionId: '', scopeResourceId: DIST };

    const result = await saveThroughEngine(ctx, edit('Ada', { editingRevision: undefined, clientResponseId: '4a4a4a4a-0000-4000-8000-0000000000e4' }));

    expect(result.status).toBe('Complete');
    expect(result.editable).toBe(false);
  });
});

describe('blank-owner response cannot be reopened by id', () => {
  it('a response with no AnonymousSessionID is refused even for a caller with no session either', async () => {
    const w = world({ response: sealed({ AnonymousSessionID: '' }), sessionId: '' });

    const opened = await reopen(w);

    expect(opened.success).toBe(false);
    expect(w.row().EditOpenRevision).toBeNull();
  });

  it('a whitespace session does not match a blank owner', async () => {
    const w = world({ response: sealed({ AnonymousSessionID: '' }), sessionId: '   ' });

    const opened = await reopen(w);

    expect(opened.success).toBe(false);
  });
});

describe('closed distribution refuses reopen and edit', () => {
  it('reopen is refused once the distribution is closed', async () => {
    const w = world({ distribution: { Status: 'Closed' } as Parameters<typeof makeDistribution>[0] });

    const opened = await reopen(w);

    expect(opened.success).toBe(false);
    expect(w.row().EditOpenRevision).toBeNull();
  });

  it('an edit reopened while open is refused after the distribution closes', async () => {
    const w = world({ response: sealed({ EditOpenRevision: 1 }), distribution: { CloseAt: new Date('2020-01-01T00:00:00Z') } });

    const result = await saveThroughEngine(w.ctx, edit('Grace'));

    expect(result.success).toBe(false);
    expect(answerWrites(w.fake)).toEqual([]);
    expect(w.row().SubmissionRevision).toBe(1);
  });
});

describe('non-owner cannot reopen', () => {
  it('a different session id is refused', async () => {
    const w = world({ sessionId: 'sess-stranger' });

    const opened = await reopen(w);

    expect(opened.success).toBe(false);
    expect(w.row().EditOpenRevision).toBeNull();
  });

  it('a response submitted through another distribution is refused', async () => {
    const w = world({ response: sealed({ FormDistributionID: 'dist-OTHER' }) });

    const opened = await reopen(w);

    expect(opened.success).toBe(false);
  });

  it('a draft cannot be reopened', async () => {
    const w = world({ response: sealed({ Status: 'Partial' }) });

    const opened = await reopen(w);

    expect(opened.success).toBe(false);
  });

  it('a recipient whose recipient row links the response may reopen it from any device', async () => {
    const w = world({
      sessionId: 'sess-second-device',
      scope: RECIPIENT,
      recipients: [{ ID: RECIPIENT, FormDistributionID: DIST, PersonID: null, Status: 'Submitted', FormResponseID: RESPONSE }],
    });

    const opened = await reopen(w);

    expect(opened).toEqual({ success: true, submissionRevision: 1 });
  });

  it('a recipient whose recipient row links a different response is refused', async () => {
    const w = world({
      sessionId: 'sess-second-device',
      scope: RECIPIENT,
      recipients: [{ ID: RECIPIENT, FormDistributionID: DIST, PersonID: null, Status: 'Submitted', FormResponseID: '33910b9e-0000-4000-8000-0000000000e5' }],
    });

    const opened = await reopen(w);

    expect(opened.success).toBe(false);
  });
});

describe('abandoned edit keeps the sealed answers', () => {
  it('reopening writes no answers and leaves the response Complete and counted', async () => {
    const w = world({});

    await reopen(w);

    expect(answerWrites(w.fake)).toEqual([]);
    expect(w.row().Status).toBe('Complete');
    expect(w.row().SubmissionRevision).toBe(1);
    expect(w.fake.distribution?.ResponseCount).toBe(1);
    expect(w.queue.published).toEqual([]);
  });
});

describe('a recipient\'s submitted response', () => {
  it('a save that meets it says it is already submitted and editable while the link is open', async () => {
    const w = world({
      sessionId: 'sess-second-device',
      scope: RECIPIENT,
      recipients: [{ ID: RECIPIENT, FormDistributionID: DIST, PersonID: null, Status: 'Submitted', FormResponseID: RESPONSE }],
    });

    const result = await saveThroughEngine(w.ctx, edit('Grace', { editingRevision: undefined, partial: true }));

    expect(result.alreadySubmitted).toBe(true);
    expect(result.editable).toBe(true);
  });

  it('a recipient edit never revokes the recipient\'s invite', async () => {
    const revoked: string[] = [];
    const w = world({
      response: sealed({ EditOpenRevision: 1 }),
      sessionId: 'sess-second-device',
      scope: RECIPIENT,
      recipients: [{ ID: RECIPIENT, FormDistributionID: DIST, PersonID: null, Status: 'Submitted', FormResponseID: RESPONSE }],
    });

    const result = await saveThroughEngine({ ...w.ctx, revokeInvites: async (a) => void revoked.push(a.responseId) }, edit('Grace'));

    expect(result.success).toBe(true);
    expect(result.submissionRevision).toBe(2);
    expect(revoked).toEqual([]);
  });

  it('opening the form on a submitted response marks the snapshot editable with its revision', async () => {
    const w = world({
      response: sealed({ SubmissionRevision: 3 }),
      scope: RECIPIENT,
      recipients: [{ ID: RECIPIENT, FormDistributionID: DIST, PersonID: null, Status: 'Submitted', FormResponseID: RESPONSE }],
    });

    const view = await FormSubmissionEngine.Instance.GetRespondentForm('public-1', { sessionId: 'sess-x' }, w.fake.provider, scoped(RECIPIENT), {
      systemUser: makeContextUser(),
    });

    expect(view.resume?.status).toBe('Complete');
    expect(view.resume?.editable).toBe(true);
    expect(view.resume?.submissionRevision).toBe(3);
  });
});
