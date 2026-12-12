/**
 * A session minted from a recipient's PERSONAL link (identified-respondents plan Task A2).
 *
 * The scope claim names a `FormDistributionRecipient` row, not a response: the recipient owns at most
 * one response (`FormResponseID`, linked by their first save), and any device opening their link
 * must land on it. The first save is serialised on the RECIPIENT row (`spClaimRecipientResponse`, in
 * the save's transaction, before any insert), so two devices racing the first save end on one
 * response.
 *
 * The claim procedure is emulated against the fake's recipient table with the procedure's contract:
 * `@ResponseID = NULL` locks and reports the linked id; a non-null `@ResponseID` links it only when
 * nothing is linked yet, and reports whatever is linked afterwards.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { UserInfo } from '@memberjunction/core';
import { UserCache } from '@memberjunction/generic-database-provider';

import { resetPublicSubmitConfigForTests } from '../../../submission/config.js';
import { FormsRateLimiter } from '../../../submission/rate-limit.js';
import { findRecipientOfDistribution } from '../../../submission/recipient-scope.js';
import { FOREIGN_RESPONSE_MESSAGE } from '../../../submission/persistence.js';
import { FORMS_ENTITY } from '../../../shared/entity-names.js';
import { saveThroughEngine, recordingQueue, type EngineSaveContext, type EngineSaveSubmission } from './harness.js';
import { FORM_UNAVAILABLE_MESSAGE, FormSubmissionEngine, RespondentFormUnavailableError } from '../../FormSubmissionEngine.js';
import { GetRespondentFormServerOperation } from '../../../operations/GetRespondentFormServerOperation.js';
import { ReopenResponseServerOperation } from '../../../operations/ReopenResponseServerOperation.js';
import { SaveResponseServerOperation } from '../../../operations/SaveResponseServerOperation.js';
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
const RECIPIENT = 'b7c1a2d3-0000-4000-8000-0000000000a1';
const OTHER_RECIPIENT = 'b7c1a2d3-0000-4000-8000-0000000000b2';
const PERSON = 'c0ffee00-0000-4000-8000-00000000babe';
const OWN_RESPONSE = '9da322e6-0000-4000-8000-000000000001';
const OTHER_RESPONSE = '33910b9e-0000-4000-8000-000000000002';
const THIS_DEVICE_ID = '4a4a4a4a-0000-4000-8000-00000000d002';
const FIRST_DEVICE = 'sess-device-1';
const SECOND_DEVICE = 'sess-device-2';

function recipientRow(overrides?: Partial<FakeRow>): FakeRow {
  return { ID: RECIPIENT, FormDistributionID: DIST, PersonID: PERSON, Status: 'Invited', FormResponseID: null, ...overrides };
}

function responseRow(overrides?: Partial<ExistingResponseRow>): ExistingResponseRow {
  return { ID: OWN_RESPONSE, Status: 'Partial', FormVersionID: 'ver-1', AnonymousSessionID: FIRST_DEVICE, FormDistributionID: DIST, ...overrides };
}

function submission(overrides?: Partial<EngineSaveSubmission>): EngineSaveSubmission {
  return {
    distributionSlug: 'public-1',
    formVersionId: 'ver-1',
    partial: true,
    answers: [{ questionId: 'q-name', textValue: 'Ada' }],
    ...overrides,
  };
}

/** Parse one `@Name = '…'` / `@Name = NULL` argument out of an EXEC statement. */
function argOf(sql: string, name: string): string | null {
  const m = new RegExp(`@${name}\\s*=\\s*(NULL|'([^']*)')`, 'i').exec(sql);
  return !m || m[1].toUpperCase() === 'NULL' ? null : m[2];
}

interface World {
  fake: FakeProvider;
  ctx: EngineSaveContext;
  /** `saved.length` at the moment of each claim call, in order: the claim must precede any insert. */
  claims: { responseId: string | null; savedBefore: number }[];
  recipient: () => FakeRow;
}

function world(args: {
  recipients?: FakeRow[];
  responses?: ExistingResponseRow[];
  concurrentlyCreated?: ExistingResponseRow[];
  /** What a concurrent first save linked AFTER this save's pre-transaction reads ran. */
  linkedConcurrently?: string;
  scope?: string;
  sessionId?: string;
}): World {
  const claims: World['claims'] = [];
  let fake: FakeProvider | undefined;
  fake = makeFakeProvider({
    distribution: makeDistribution(),
    version: makeVersion(makeDefinition()),
    createPermissions: respondentPermissions(),
    existingResponses: args.responses ?? [],
    concurrentlyCreated: args.concurrentlyCreated,
    tables: { [FORMS_ENTITY.DistributionRecipient]: args.recipients ?? [recipientRow()] },
    sql: [
      {
        match: 'spClaimRecipientResponse',
        rows: (sql: string) => {
          const id = argOf(sql, 'RecipientID');
          const responseId = argOf(sql, 'ResponseID');
          claims.push({ responseId, savedBefore: fake?.saved.length ?? 0 });
          const row = fake?.tables[FORMS_ENTITY.DistributionRecipient].find((r) => r.ID === id);
          if (!row) {
            return [];
          }
          if (args.linkedConcurrently && !row.FormResponseID) {
            row.FormResponseID = args.linkedConcurrently;
          }
          if (responseId && !row.FormResponseID && row.Status !== 'Revoked') {
            row.FormResponseID = responseId;
          }
          return [{ FormResponseID: row.FormResponseID ?? null, Status: row.Status ?? null }];
        },
      },
    ],
  });
  const ctx: EngineSaveContext = {
    provider: fake.provider,
    contextUser: makeContextUser(),
    elevatedUser: makeContextUser(),
    sessionId: args.sessionId ?? SECOND_DEVICE,
    scopeResourceId: args.scope ?? RECIPIENT,
    queue: recordingQueue(),
  };
  const live = fake;
  return { fake, ctx, claims, recipient: () => live.tables[FORMS_ENTITY.DistributionRecipient].find((r) => r.ID === RECIPIENT) as FakeRow };
}

function responseWrites(fake: FakeProvider): Record<string, unknown>[] {
  return fake.saved.filter((s) => s.entityName === FORMS_ENTITY.FormResponse).map((s) => s.values);
}

function answerWrites(fake: FakeProvider): Record<string, unknown>[] {
  return fake.saved.filter((s) => s.entityName === FORMS_ENTITY.FormResponseAnswer).map((s) => s.values);
}

function scopedUser(scope: string): UserInfo {
  return { ...makeContextUser(), MagicLinkScope: { ResourceID: scope } } as unknown as UserInfo;
}

afterEach(() => {
  vi.restoreAllMocks();
});

beforeEach(() => {
  FormsRateLimiter.Instance.resetForTests();
  resetPublicSubmitConfigForTests();
  FormSubmissionEngine.Instance.ResetInFlightForTests();
  delete process.env.FORMS_MAX_PARTIALS_PER_VERSION;
});

describe('recipient scope resumes the recipient\'s response', () => {
  it('a save from a second device writes to the response the first device started', async () => {
    const w = world({ recipients: [recipientRow({ FormResponseID: OWN_RESPONSE, Status: 'Started' })], responses: [responseRow()] });

    const result = await saveThroughEngine(w.ctx, submission({ clientResponseId: OWN_RESPONSE }));

    expect(result.success).toBe(true);
    expect(result.responseId).toBe(OWN_RESPONSE);
    expect(responseWrites(w.fake).every((v) => v.ID === undefined || v.ID === OWN_RESPONSE)).toBe(true);
  });

  it('a second device that minted its own id before loading is folded onto the recipient\'s response', async () => {
    const w = world({ recipients: [recipientRow({ FormResponseID: OWN_RESPONSE, Status: 'Started' })], responses: [responseRow()] });

    const result = await saveThroughEngine(w.ctx, submission({ clientResponseId: THIS_DEVICE_ID }));

    expect(result.success).toBe(true);
    expect(result.responseId).toBe(OWN_RESPONSE);
    expect(responseWrites(w.fake).some((v) => v.ID === THIS_DEVICE_ID)).toBe(false);
  });

  it('opening the form on a second device returns the recipient\'s saved answers', async () => {
    const w = world({ recipients: [recipientRow({ FormResponseID: OWN_RESPONSE, Status: 'Started' })], responses: [responseRow()] });

    const view = await FormSubmissionEngine.Instance.GetRespondentForm('public-1', { sessionId: SECOND_DEVICE }, w.fake.provider, scopedUser(RECIPIENT), {
      systemUser: makeContextUser(),
    });

    expect(view.resume?.responseId).toBe(OWN_RESPONSE);
  });

  it('opening the form marks the recipient Opened — the widget load is the interaction', async () => {
    const w = world({});

    await FormSubmissionEngine.Instance.GetRespondentForm('public-1', { sessionId: SECOND_DEVICE }, w.fake.provider, scopedUser(RECIPIENT), {
      systemUser: makeContextUser(),
    });

    const opened = w.fake.statements.filter((s) => s.sql.includes('spFormDistributionRecipientMarkOpened'));
    expect(opened).toHaveLength(1);
    expect(argOf(opened[0].sql, 'RecipientID')).toBe(RECIPIENT);
  });

  it('the first save links the new response to the recipient and attributes it to their person', async () => {
    const w = world({});

    const result = await saveThroughEngine(w.ctx, submission({ clientResponseId: THIS_DEVICE_ID }));

    expect(result.success).toBe(true);
    expect(result.responseId).toBe(THIS_DEVICE_ID);
    expect(w.recipient().FormResponseID).toBe(THIS_DEVICE_ID);
    expect(responseWrites(w.fake)[0].RespondentPersonID).toBe(PERSON);
    // Locked BEFORE the insert, then linked after it — both inside the save's transaction.
    expect(w.claims.map((c) => c.responseId)).toEqual([null, THIS_DEVICE_ID]);
    expect(w.claims[0].savedBefore).toBe(0);
    expect(w.fake.statements.filter((s) => s.sql.includes('spClaimRecipientResponse')).every((s) => s.inTransaction)).toBe(true);
  });
});

describe('recipient scope cannot read another recipient\'s response', () => {
  it('a client id naming another recipient\'s response is refused and that response is untouched', async () => {
    const w = world({
      recipients: [recipientRow(), recipientRow({ ID: OTHER_RECIPIENT, PersonID: null, Email: 'b@x', FormResponseID: OTHER_RESPONSE })],
      responses: [responseRow({ ID: OTHER_RESPONSE, AnonymousSessionID: 'sess-someone-else' })],
    });

    const result = await saveThroughEngine(w.ctx, submission({ clientResponseId: OTHER_RESPONSE }));

    expect(result.success).toBe(false);
    expect(responseWrites(w.fake).some((v) => v.ID === OTHER_RESPONSE)).toBe(false);
    expect(answerWrites(w.fake)).toEqual([]);
    expect(w.recipient().FormResponseID).toBeNull();
  });

  it('opening the form under one recipient never returns another recipient\'s answers', async () => {
    const w = world({
      recipients: [recipientRow(), recipientRow({ ID: OTHER_RECIPIENT, Email: 'b@x', FormResponseID: OTHER_RESPONSE })],
      responses: [responseRow({ ID: OTHER_RESPONSE })],
    });

    const view = await FormSubmissionEngine.Instance.GetRespondentForm('public-1', { sessionId: SECOND_DEVICE }, w.fake.provider, scopedUser(RECIPIENT), {
      systemUser: makeContextUser(),
    });

    expect(view.resume).toBeUndefined();
  });

  it('a recipient of a DIFFERENT distribution names no response here', async () => {
    const w = world({
      recipients: [recipientRow({ FormDistributionID: 'dist-OTHER', FormResponseID: OWN_RESPONSE })],
      responses: [responseRow()],
    });

    const view = await FormSubmissionEngine.Instance.GetRespondentForm('public-1', { sessionId: SECOND_DEVICE }, w.fake.provider, scopedUser(RECIPIENT), {
      systemUser: makeContextUser(),
    });

    expect(view.resume).toBeUndefined();
    expect(w.fake.statements.some((s) => s.sql.includes('spFormDistributionRecipientMarkOpened'))).toBe(false);
  });

  it('a recipient\'s first save that collides with a foreign ownerless row is refused and links nothing', async () => {
    const partialWorld = world({
      responses: [responseRow({ ID: OTHER_RESPONSE, Status: 'Partial', AnonymousSessionID: '', FormDistributionID: 'dist-OTHER' })],
    });

    const partialResult = await saveThroughEngine(partialWorld.ctx, submission({ clientResponseId: OTHER_RESPONSE }));

    expect(partialResult.success).toBe(false);
    expect(partialResult.errors[0]?.message).toBe(FOREIGN_RESPONSE_MESSAGE);
    expect(partialWorld.recipient().FormResponseID).toBeNull();
    expect(partialWorld.fake.saved).toEqual([]);
    expect(partialWorld.fake.responses.get(OTHER_RESPONSE)?.FormDistributionID).toBe('dist-OTHER');

    const dedupedWorld = world({
      responses: [responseRow({ ID: OTHER_RESPONSE, Status: 'Complete', AnonymousSessionID: '', FormDistributionID: 'dist-OTHER' })],
    });

    const dedupedResult = await saveThroughEngine(dedupedWorld.ctx, submission({ partial: false, clientResponseId: OTHER_RESPONSE }));

    expect(dedupedResult.success).toBe(false);
    expect(dedupedResult.errors[0]?.message).toBe(FOREIGN_RESPONSE_MESSAGE);
    expect(dedupedWorld.recipient().FormResponseID).toBeNull();
    expect(dedupedWorld.fake.saved).toEqual([]);
  });

  it('a transient recipient read failure in GetRespondentForm is reported unavailable, not served blank', async () => {
    const fake = makeFakeProvider({
      distribution: makeDistribution(),
      version: makeVersion(makeDefinition()),
      createPermissions: respondentPermissions(),
      failRunViewFor: FORMS_ENTITY.DistributionRecipient,
      tables: { [FORMS_ENTITY.DistributionRecipient]: [recipientRow()] },
    });

    await expect(
      FormSubmissionEngine.Instance.GetRespondentForm('public-1', { sessionId: SECOND_DEVICE }, fake.provider, scopedUser(RECIPIENT), {
        systemUser: makeContextUser(),
      }),
    ).rejects.toSatisfy((err: unknown) => err instanceof RespondentFormUnavailableError && err.fault === true);
  });
});

describe('two concurrent first saves for one recipient produce one response', () => {
  it('the save that loses the claim adopts the winner\'s response and inserts nothing', async () => {
    // Both devices read "nothing linked" before either transaction opened; the other device's
    // transaction committed its response and link first. This save's claim (under the recipient
    // row lock) is what sees it.
    const winner = responseRow({ ID: OWN_RESPONSE, AnonymousSessionID: FIRST_DEVICE });
    const w = world({ concurrentlyCreated: [winner], linkedConcurrently: OWN_RESPONSE });

    const result = await saveThroughEngine(w.ctx, submission({ clientResponseId: THIS_DEVICE_ID }));

    expect(result.success).toBe(true);
    expect(result.responseId).toBe(OWN_RESPONSE);
    expect(responseWrites(w.fake).some((v) => v.ID === THIS_DEVICE_ID)).toBe(false);
    expect(w.recipient().FormResponseID).toBe(OWN_RESPONSE);
    expect(w.claims.map((c) => c.responseId)).toEqual([null]);
  });
});

describe('adopting a Complete response overwrites nothing', () => {
  it('an autosave against a submitted response writes nothing and says it was already submitted', async () => {
    const w = world({
      recipients: [recipientRow({ FormResponseID: OWN_RESPONSE, Status: 'Submitted' })],
      responses: [responseRow({ Status: 'Complete' })],
    });

    const result = await saveThroughEngine(w.ctx, submission({ clientResponseId: THIS_DEVICE_ID }));

    expect(result.success).toBe(true);
    expect(result.responseId).toBe(OWN_RESPONSE);
    expect(result.status).toBe('Complete');
    expect(result.alreadySubmitted).toBe(true);
    expect(result.editable).toBe(true);
    expect(answerWrites(w.fake)).toEqual([]);
    expect(responseWrites(w.fake)).toEqual([]);
  });

  it('a final submit against a submitted response writes nothing, queues nothing, and says so', async () => {
    const queued = recordingQueue();
    const w = world({
      recipients: [recipientRow({ FormResponseID: OWN_RESPONSE, Status: 'Submitted' })],
      responses: [responseRow({ Status: 'Complete' })],
    });

    const result = await saveThroughEngine({ ...w.ctx, queue: queued }, submission({ partial: false, clientResponseId: THIS_DEVICE_ID }));

    expect(result.success).toBe(true);
    expect(result.responseId).toBe(OWN_RESPONSE);
    expect(result.alreadySubmitted).toBe(true);
    expect(answerWrites(w.fake)).toEqual([]);
    expect(responseWrites(w.fake)).toEqual([]);
    expect(queued.published).toEqual([]);
  });
});

describe('revoked recipient stops working across every respondent path', () => {
  it('save after revoke is refused (redeem-scoped save with Status Revoked writes nothing)', async () => {
    vi.spyOn(UserCache.Instance, 'GetSystemUser').mockReturnValue(makeContextUser());
    const w = world({ recipients: [recipientRow({ Status: 'Revoked' })] });

    const result = await new SaveResponseServerOperation().ExecuteServer(
      {
        Slug: 'public-1',
        FormVersionID: 'ver-1',
        Mode: 'final',
        ClientResponseID: THIS_DEVICE_ID,
        Answers: [{ QuestionID: 'q-name', TextValue: 'Ada' }],
      },
      { provider: w.fake.provider, user: scopedUser(RECIPIENT), emitProgress: () => undefined },
    );

    expect(result.ResultCode).toBe('FORBIDDEN');
    expect(responseWrites(w.fake)).toEqual([]);
    expect(answerWrites(w.fake)).toEqual([]);
  });

  it('GetRespondentForm after revoke is refused and findRecipientOfDistribution hides revoked recipients', async () => {
    vi.spyOn(UserCache.Instance, 'GetSystemUser').mockReturnValue(makeContextUser());
    const w = world({ recipients: [recipientRow({ Status: 'Revoked', FormResponseID: OWN_RESPONSE })], responses: [responseRow()] });

    const opResult = await new GetRespondentFormServerOperation().ExecuteServer(
      { Slug: 'public-1' },
      { provider: w.fake.provider, user: scopedUser(RECIPIENT), emitProgress: () => undefined },
    );
    expect(opResult.ResultCode).toBe('FORBIDDEN');
    expect(opResult.Output).toBeUndefined();

    const lookup = await findRecipientOfDistribution(w.fake.provider, { recipientId: RECIPIENT, distributionId: DIST }, makeContextUser());
    expect(lookup).toEqual({ ok: true });
    expect(w.fake.statements.some((s) => s.sql.includes('spFormDistributionRecipientMarkOpened'))).toBe(false);
  });

  it('ReopenResponse after revoke is refused', async () => {
    vi.spyOn(UserCache.Instance, 'GetSystemUser').mockReturnValue(makeContextUser());
    const w = world({
      recipients: [recipientRow({ Status: 'Revoked', FormResponseID: OWN_RESPONSE })],
      responses: [responseRow({ Status: 'Complete', SubmissionRevision: 1 })],
    });

    const opResult = await new ReopenResponseServerOperation().ExecuteServer(
      { Slug: 'public-1', ResponseID: OWN_RESPONSE },
      { provider: w.fake.provider, user: scopedUser(RECIPIENT), emitProgress: () => undefined },
    );
    expect(opResult.ResultCode).toBe('FORBIDDEN');
    expect(w.fake.responses.get(OWN_RESPONSE)?.EditOpenRevision).toBeUndefined();

    const directReopen = await FormSubmissionEngine.Instance.ReopenResponse(
      { distributionSlug: 'public-1', responseId: OWN_RESPONSE, caller: { sessionId: SECOND_DEVICE } },
      w.fake.provider,
      scopedUser(RECIPIENT),
      { systemUser: makeContextUser() },
    );
    expect(directReopen.success).toBe(false);
    expect(w.fake.responses.get(OWN_RESPONSE)?.EditOpenRevision).toBeUndefined();
  });

  it('a save authorized before a revoke that commits after it is refused inside the transaction and writes nothing', async () => {
    const w = world({ recipients: [recipientRow({ Status: 'Invited' })] });

    const result = await saveThroughEngine(
      {
        ...w.ctx,
        beforeCommit: async () => {
          w.recipient().Status = 'Revoked';
        },
      },
      submission({ clientResponseId: THIS_DEVICE_ID }),
    );

    expect(result.success).toBe(false);
    expect(result.errors[0]?.message).toBe(FORM_UNAVAILABLE_MESSAGE);
    expect(responseWrites(w.fake)).toEqual([]);
    expect(answerWrites(w.fake)).toEqual([]);
    expect(w.recipient().FormResponseID).toBeNull();
  });
});
