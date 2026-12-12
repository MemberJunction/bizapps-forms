/**
 * Version pinning (identified-respondents plan Task A3): a response stays on the form version it started under.
 *
 * A survey republished while a respondent is mid-way must not strand them, and must not relabel
 * their answers either: their saves are judged against — and stored under — the version their
 * response row already carries, and a resume renders that version's snapshot. Only a response that
 * does not exist yet takes the version currently Published.
 *
 * The fake's `Form Versions` table holds both versions, so every version read the engine makes is
 * answered by ID / FormID / Status exactly as the view would answer it.
 */
import { beforeEach, describe, expect, it } from 'vitest';
import type { UserInfo } from '@memberjunction/core';
import type { PublishedFormDefinition, mjBizAppsFormsFormVersionEntityType } from '@mj-biz-apps/forms-entities';

import { resetPublicSubmitConfigForTests } from '../../../submission/config.js';
import { persistSubmission } from '../../../submission/persistence.js';
import { FormsRateLimiter } from '../../../submission/rate-limit.js';
import { FORMS_ENTITY } from '../../../shared/entity-names.js';
import { saveThroughEngine, recordingQueue, type EngineSaveContext, type EngineSaveSubmission, type RecordingQueue } from './harness.js';
import { FORM_UNAVAILABLE_MESSAGE, FormSubmissionEngine } from '../../FormSubmissionEngine.js';
import {
  makeContextUser,
  makeDefinition,
  makeDistribution,
  makeFakeProvider,
  respondentPermissions,
  type ExistingResponseRow,
  type FakeProvider,
  type FakeRow,
} from '../../../testing/index.js';

const OLD_VERSION = '0a0a0a0a-0000-4000-8000-000000000001';
const NEW_VERSION = '0b0b0b0b-0000-4000-8000-000000000002';
const RESPONSE_ID = '9da322e6-0000-4000-8000-000000000001';
const RECIPIENT = 'b7c1a2d3-0000-4000-8000-0000000000a1';
const FIRST_SITTING = 'sess-first';
const SECOND_SITTING = 'sess-second';

/** Version 1 asked "Your name"; version 2 reworded it. Same question id — questions are edited in place. */
function definitionOf(versionId: string, prompt: string): PublishedFormDefinition {
  const base = makeDefinition({ formVersionId: versionId });
  return { ...base, pages: [{ ...base.pages[0], questions: [{ ...base.pages[0].questions[0], prompt }] }] };
}

function versionRow(id: string, versionNumber: number, status: 'Published' | 'Retired', prompt: string): FakeRow {
  const row: mjBizAppsFormsFormVersionEntityType = {
    ID: id,
    FormID: 'form-1',
    VersionNumber: versionNumber,
    Status: status,
    PublishedAt: new Date(),
    DefinitionSnapshot: JSON.stringify(definitionOf(id, prompt)),
  } as mjBizAppsFormsFormVersionEntityType;
  return { ...row };
}

/** The form after a republish: v1 retired underneath an open draft, v2 now Published. */
function republishedVersions(): FakeRow[] {
  return [versionRow(OLD_VERSION, 1, 'Retired', 'Your name (v1)'), versionRow(NEW_VERSION, 2, 'Published', 'Your full name (v2)')];
}

function draftOnOldVersion(overrides?: Partial<ExistingResponseRow>): ExistingResponseRow {
  return {
    ID: RESPONSE_ID,
    Status: 'Partial',
    FormVersionID: OLD_VERSION,
    AnonymousSessionID: FIRST_SITTING,
    FormDistributionID: 'dist-1',
    SourceMetadata: JSON.stringify({ clientResponseId: RESPONSE_ID }),
    ...overrides,
  };
}

function save(overrides?: Partial<EngineSaveSubmission>): EngineSaveSubmission {
  return {
    distributionSlug: 'public-1',
    formVersionId: OLD_VERSION,
    partial: true,
    answers: [{ questionId: 'q-name', textValue: 'Ada' }],
    ...overrides,
  };
}

interface World {
  fake: FakeProvider;
  ctx: EngineSaveContext;
  queue: RecordingQueue;
}

function world(args: { responses?: ExistingResponseRow[]; scope?: string; sessionId?: string; recipients?: FakeRow[] }): World {
  const fake = makeFakeProvider({
    distribution: makeDistribution(),
    createPermissions: respondentPermissions(),
    existingResponses: args.responses ?? [],
    existingAnswers: [{ ID: 'ans-1', QuestionID: 'q-name', TextValue: 'Ad' }],
    tables: {
      [FORMS_ENTITY.FormVersion]: republishedVersions(),
      [FORMS_ENTITY.DistributionRecipient]: args.recipients ?? [],
    },
    sql: [
      {
        // The recipient claim, as `spClaimRecipientResponse` answers it: the linked id and status, linking only when none is.
        match: 'spClaimRecipientResponse',
        rows: () => [{ FormResponseID: args.recipients?.[0]?.FormResponseID ?? null, Status: args.recipients?.[0]?.Status ?? 'Invited' }],
      },
    ],
  });
  const queue = recordingQueue();
  const ctx: EngineSaveContext = {
    provider: fake.provider,
    contextUser: makeContextUser(),
    elevatedUser: makeContextUser(),
    sessionId: args.sessionId ?? SECOND_SITTING,
    scopeResourceId: args.scope,
    queue,
  };
  return { fake, ctx, queue };
}

function responseWrites(fake: FakeProvider): Record<string, unknown>[] {
  return fake.saved.filter((s) => s.entityName === FORMS_ENTITY.FormResponse).map((s) => s.values);
}

function scopedUser(scope: string): UserInfo {
  return { ...makeContextUser(), MagicLinkScope: { ResourceID: scope } } as unknown as UserInfo;
}

beforeEach(() => {
  FormsRateLimiter.Instance.resetForTests();
  resetPublicSubmitConfigForTests();
  FormSubmissionEngine.Instance.ResetInFlightForTests();
});

describe('save on a pinned older version succeeds', () => {
  it('a resumed save names the version its response started under and keeps it', async () => {
    const w = world({ responses: [draftOnOldVersion()], scope: RESPONSE_ID });

    const result = await saveThroughEngine(w.ctx, save());

    expect(result.success).toBe(true);
    expect(result.responseId).toBe(RESPONSE_ID);
    const writes = responseWrites(w.fake);
    expect(writes.length).toBeGreaterThan(0);
    for (const write of writes) {
      expect(write.FormVersionID).toBe(OLD_VERSION);
    }
  });

  it('a personal-link save on the recipient’s pinned response keeps that version', async () => {
    const w = world({
      responses: [draftOnOldVersion()],
      scope: RECIPIENT,
      recipients: [{ ID: RECIPIENT, FormDistributionID: 'dist-1', PersonID: null, Status: 'Started', FormResponseID: RESPONSE_ID }],
    });

    const result = await saveThroughEngine(w.ctx, save());

    expect(result.success).toBe(true);
    expect(result.responseId).toBe(RESPONSE_ID);
    for (const write of responseWrites(w.fake)) {
      expect(write.FormVersionID).toBe(OLD_VERSION);
    }
  });

  it('a public-link tab still open on the old version keeps autosaving its own draft', async () => {
    // The tab rendered v1 and holds a draft on v1; the form was republished underneath it.
    const w = world({ responses: [draftOnOldVersion({ AnonymousSessionID: SECOND_SITTING })] });

    const result = await saveThroughEngine(w.ctx, save({ clientResponseId: RESPONSE_ID }));

    expect(result.success).toBe(true);
    expect(result.responseId).toBe(RESPONSE_ID);
    for (const write of responseWrites(w.fake)) {
      expect(write.FormVersionID).toBe(OLD_VERSION);
    }
  });

  it('the final submit on the pinned version queues its automations under that version', async () => {
    const w = world({ responses: [draftOnOldVersion()], scope: RESPONSE_ID });

    const result = await saveThroughEngine(w.ctx, save({ partial: false }));

    expect(result.success).toBe(true);
    expect(result.status).toBe('Complete');
    expect(w.queue.published.map((p) => p.FormVersionID)).toEqual([OLD_VERSION]);
  });

  it('a resumed save naming the CURRENT version is refused and writes nothing', async () => {
    // The widget rendered a version the response was never on: its answers would be stored under the
    // wrong version's labels. The respondent reloads and gets the pinned version.
    const w = world({ responses: [draftOnOldVersion()], scope: RESPONSE_ID });

    const result = await saveThroughEngine(w.ctx, save({ formVersionId: NEW_VERSION }));

    expect(result.success).toBe(false);
    expect(w.fake.saved).toHaveLength(0);
  });

  it('an old version is never served to a caller who holds no response on it', async () => {
    // Somebody else's draft id (another session owns it) proves nothing about this caller: the old
    // version is refused at the version gate — not served and then caught by the write's ownership rule.
    const w = world({ responses: [draftOnOldVersion({ AnonymousSessionID: 'sess-someone-else' })] });

    const result = await saveThroughEngine(w.ctx, save({ clientResponseId: RESPONSE_ID }));

    expect(result.success).toBe(false);
    expect(result.errors?.[0]?.message).toBe(FORM_UNAVAILABLE_MESSAGE);
    expect(w.fake.saved).toHaveLength(0);
  });
});

describe('resume renders the pinned version', () => {
  it('returns the retired version’s snapshot for a draft started under it', async () => {
    const w = world({ responses: [draftOnOldVersion()] });

    const view = await FormSubmissionEngine.Instance.GetRespondentForm('public-1', { sessionId: SECOND_SITTING }, w.fake.provider, scopedUser(RESPONSE_ID), {
      systemUser: makeContextUser(),
    });

    expect(view.resume?.responseId).toBe(RESPONSE_ID);
    expect(view.formVersionId).toBe(OLD_VERSION);
    expect(view.definition.pages[0].questions[0].prompt).toBe('Your name (v1)');
  });

  it('returns the current version when the session names no response', async () => {
    const w = world({});

    const view = await FormSubmissionEngine.Instance.GetRespondentForm('public-1', { sessionId: SECOND_SITTING }, w.fake.provider, makeContextUser(), {
      systemUser: makeContextUser(),
    });

    expect(view.resume).toBeUndefined();
    expect(view.formVersionId).toBe(NEW_VERSION);
    expect(view.definition.pages[0].questions[0].prompt).toBe('Your full name (v2)');
  });

  it('a save pinned to the published version reads the version once', async () => {
    const getWorld = world({});
    await FormSubmissionEngine.Instance.GetRespondentForm('public-1', { sessionId: SECOND_SITTING }, getWorld.fake.provider, makeContextUser(), {
      systemUser: makeContextUser(),
    });
    expect(getWorld.fake.viewCalls.filter((c) => c.params.EntityName === FORMS_ENTITY.FormVersion)).toHaveLength(1);

    const saveWorld = world({});
    const saved = await saveThroughEngine(saveWorld.ctx, save({ formVersionId: NEW_VERSION, clientResponseId: RESPONSE_ID }));
    expect(saved.success).toBe(true);
    expect(saveWorld.fake.viewCalls.filter((c) => c.params.EntityName === FORMS_ENTITY.FormVersion)).toHaveLength(1);
  });
});

describe('a new response gets the current version', () => {
  it('a first save on the current version creates the row under it', async () => {
    const w = world({});

    const result = await saveThroughEngine(w.ctx, save({ formVersionId: NEW_VERSION, clientResponseId: RESPONSE_ID }));

    expect(result.success).toBe(true);
    const writes = responseWrites(w.fake);
    expect(writes.length).toBeGreaterThan(0);
    for (const write of writes) {
      expect(write.FormVersionID).toBe(NEW_VERSION);
    }
  });

  it('a first save naming the retired version is refused (a stale tab with nothing started)', async () => {
    const w = world({});

    const result = await saveThroughEngine(w.ctx, save({ clientResponseId: RESPONSE_ID }));

    expect(result.success).toBe(false);
    expect(w.fake.saved).toHaveLength(0);
  });
});

describe('persistence never re-stamps the version of an existing row', () => {
  it('an update keeps the row’s FormVersionID whatever version the inputs carry', async () => {
    const fake = makeFakeProvider({ createPermissions: respondentPermissions(), existingResponses: [draftOnOldVersion()] });
    const definition = definitionOf(NEW_VERSION, 'Your full name (v2)');
    const question = definition.pages[0].questions[0];

    const result = await persistSubmission(
      fake.provider,
      {
        formId: 'form-1',
        formVersionId: NEW_VERSION,
        distributionId: 'dist-1',
        complete: false,
        sessionId: FIRST_SITTING,
        sourceMetadata: {},
        answers: [{ question, input: { questionId: question.id, textValue: 'Ada' } }],
        existingResponseId: RESPONSE_ID,
      },
      makeContextUser(),
    );

    expect(result.outcome).toBe('saved');
    for (const write of responseWrites(fake)) {
      expect(write.FormVersionID).toBe(OLD_VERSION);
    }
  });
});
