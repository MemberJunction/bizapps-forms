/**
 * A resumed session writing to the draft its JWT is scoped to (#138).
 *
 * The row it writes to is owned by a session that no longer exists — the first sitting's
 * `x-session-id` died with the tab — so every one of these submissions is, from the header's point
 * of view, a stranger touching somebody else's response. What makes it legitimate is the scope
 * claim, which the server minted and the browser cannot forge.
 */
import { beforeEach, describe, expect, it } from 'vitest';
import type { JSONObject } from '@mj-biz-apps/forms-entities';

import { resetPublicSubmitConfigForTests } from '../../../submission/config.js';
import { FormsRateLimiter } from '../../../submission/rate-limit.js';
import { hashSessionId } from '../../../submission/source-metadata.js';
import { saveThroughEngine, recordingQueue, type EngineSaveContext, type EngineSaveSubmission } from './harness.js';
import { FormSubmissionEngine } from '../../FormSubmissionEngine.js';
import {
  makeContextUser,
  makeDefinition,
  makeDistribution,
  makeFakeProvider,
  makeVersion,
  respondentPermissions,
  type ExistingResponseRow,
  type FakeRow,
} from '../../../testing/index.js';
import { FORMS_ENTITY } from '../../../shared/entity-names.js';

const ROW_ID = '9da322e6-0000-4000-8000-000000000001';
const OTHER_ROW_ID = '33910b9e-0000-4000-8000-000000000002';
/** The session that created the row, in the first sitting. It is gone by the time we resume. */
const FIRST_SITTING = 'sess-first';
/** The session the resumed widget mints on load. Different, and that is the whole point. */
const SECOND_SITTING = 'sess-second';

function partialSubmission(overrides?: Partial<EngineSaveSubmission>): EngineSaveSubmission {
  return {
    distributionSlug: 'public-1',
    formVersionId: 'ver-1',
    partial: true,
    answers: [{ questionId: 'q-name', textValue: 'Ada' }],
    ...overrides,
  };
}

/** The two versions of a republished form, as `Form Versions` rows. */
function republished(): FakeRow[] {
  const retired = { ...makeVersion(makeDefinition({ formVersionId: 'ver-RETIRED' })), ID: 'ver-RETIRED', VersionNumber: 1, Status: 'Retired' as const };
  const current = { ...makeVersion(makeDefinition()), VersionNumber: 2 };
  return [{ ...retired }, { ...current }];
}

function draftRow(overrides?: Partial<ExistingResponseRow>): ExistingResponseRow {
  return {
    ID: ROW_ID,
    Status: 'Partial',
    FormVersionID: 'ver-1',
    AnonymousSessionID: FIRST_SITTING,
    ...overrides,
  };
}

/**
 * A pipeline context for a RESUMED session: a fresh session header, and a scope claim naming the
 * draft. `formResponseCount` is the per-version draft ceiling the fake reports.
 */
function resumedContext(args: {
  rows: ExistingResponseRow[];
  scopeResourceId?: string;
  sessionId?: string;
  partialCount?: number;
  /** Serve both versions of a republished form: `ver-RETIRED` behind the Published `ver-1`. */
  versions?: boolean;
}): { ctx: EngineSaveContext; saved: () => { entityName: string; values: Record<string, unknown> }[] } {
  const fake = makeFakeProvider({
    distribution: makeDistribution(),
    version: makeVersion(makeDefinition()),
    tables: args.versions ? { [FORMS_ENTITY.FormVersion]: republished() } : undefined,
    createPermissions: respondentPermissions(),
    existingResponses: args.rows,
    formResponseCount: args.partialCount ?? 0,
  });
  const ctx: EngineSaveContext = {
    provider: fake.provider,
    contextUser: makeContextUser(),
    elevatedUser: makeContextUser(),
    sessionId: args.sessionId ?? SECOND_SITTING,
    scopeResourceId: args.scopeResourceId ?? ROW_ID,
  };
  return { ctx, saved: () => fake.saved };
}

beforeEach(() => {
  FormsRateLimiter.Instance.resetForTests();
  resetPublicSubmitConfigForTests();
  FormSubmissionEngine.Instance.ResetInFlightForTests();
  delete process.env.FORMS_MAX_PARTIALS_PER_VERSION;
});

describe('a response-scoped session', () => {
  it('updates the scoped row in place, under a session that does not own it', async () => {
    const { ctx } = resumedContext({ rows: [draftRow()] });

    const result = await saveThroughEngine(ctx, partialSubmission());

    expect(result.success).toBe(true);
    expect(result.responseId).toBe(ROW_ID);
  });

  it('leaves the first sitting as the recorded owner', async () => {
    // The owner column is WRITE-ONCE. If a resumed save re-stamped it, a takeover by a caller with
    // no header would blank the ownership record on its way past — permanently.
    const { ctx, saved } = resumedContext({ rows: [draftRow()] });

    await saveThroughEngine(ctx, partialSubmission());

    const responseWrites = saved().filter((s) => s.entityName.endsWith('Form Responses'));
    for (const write of responseWrites) {
      if (write.values.AnonymousSessionID !== undefined) {
        expect(write.values.AnonymousSessionID).toBe(FIRST_SITTING);
      }
    }
  });

  it('resolves a draft whose form version has since been republished, on the version it started under', async () => {
    // Decision 7 (revised by identified-respondents plan Task A3): a republish must not strand an open draft, and
    // must not relabel it either. The resumed widget renders the PINNED version, so its saves name
    // that version — and the row keeps it.
    const { ctx, saved } = resumedContext({ rows: [draftRow({ FormVersionID: 'ver-RETIRED' })], versions: true });

    const result = await saveThroughEngine(ctx, partialSubmission({ formVersionId: 'ver-RETIRED' }));

    expect(result.success).toBe(true);
    expect(result.responseId).toBe(ROW_ID);
    const responseWrites = saved().filter((s) => s.entityName.endsWith('Form Responses'));
    expect(responseWrites.length).toBeGreaterThan(0);
    for (const write of responseWrites) {
      expect(write.values.FormVersionID).toBe('ver-RETIRED');
    }
  });

  it('refuses a resumed save that names the current version instead of the pinned one', async () => {
    // It used to be re-stamped onto the current version; now the answers would carry labels the
    // response was never asked under, so the save is refused and nothing is written.
    const { ctx, saved } = resumedContext({ rows: [draftRow({ FormVersionID: 'ver-RETIRED' })], versions: true });

    const result = await saveThroughEngine(ctx, partialSubmission());

    expect(result.success).toBe(false);
    expect(saved()).toHaveLength(0);
  });

  it('does not charge a resumed autosave against the per-version draft ceiling', async () => {
    // The bug this pins: `partialCapExceeded` runs whenever no existing partial was resolved. A
    // resumed save that missed the lookup was counted as a NEW draft and refused on a saturated
    // form — while adding no row at all.
    process.env.FORMS_MAX_PARTIALS_PER_VERSION = '3';
    resetPublicSubmitConfigForTests();
    const { ctx } = resumedContext({ rows: [draftRow()], partialCount: 99 });

    const result = await saveThroughEngine(ctx, partialSubmission());

    expect(result.success).toBe(true);
    expect(result.responseId).toBe(ROW_ID);
  });

  it('refuses a responseId hint the scope does not cover, and writes nothing', async () => {
    const { ctx, saved } = resumedContext({ rows: [draftRow()] });

    const result = await saveThroughEngine(ctx, partialSubmission({ clientResponseId: OTHER_ROW_ID }));

    expect(result.success).toBe(false);
    expect(result.errors?.[0].message).toContain('could not be saved');
    expect(saved()).toHaveLength(0);
  });

  it('accepts the hint when it agrees with the scope, whatever its casing', async () => {
    // The resumed widget adopts the row id from resumeJSON, so the two normally agree — and the
    // two sides spell a GUID differently, so the comparison must not be case-sensitive.
    const { ctx } = resumedContext({ rows: [draftRow()] });

    const result = await saveThroughEngine(ctx, partialSubmission({ clientResponseId: ROW_ID.toUpperCase() }));

    expect(result.success).toBe(true);
    expect(result.responseId).toBe(ROW_ID);
  });

  it('a response-scoped resume that submits is not offered Edit when its session is not the row\'s owner', async () => {
    const promoted = resumedContext({ rows: [draftRow()] });
    const promotedResult = await saveThroughEngine(promoted.ctx, partialSubmission({ partial: false }));

    expect(promotedResult.success).toBe(true);
    expect(promotedResult.status).toBe('Complete');
    expect(promotedResult.editable).toBe(false);

    const ownerlessRepeat = resumedContext({
      rows: [draftRow({ Status: 'Complete', AnonymousSessionID: '', SourceMetadata: JSON.stringify({ clientResponseId: ROW_ID }) })],
      scopeResourceId: '',
    });
    const repeatResult = await saveThroughEngine(
      ownerlessRepeat.ctx,
      partialSubmission({ partial: false, clientResponseId: ROW_ID }),
    );

    expect(repeatResult.success).toBe(true);
    expect(repeatResult.status).toBe('Complete');
    expect(repeatResult.editable).toBe(false);

    const owningSession = resumedContext({ rows: [draftRow()], sessionId: FIRST_SITTING });
    const ownerResult = await saveThroughEngine(owningSession.ctx, partialSubmission({ partial: false }));

    expect(ownerResult.success).toBe(true);
    expect(ownerResult.editable).toBe(true);
  });

  it('preserves first-sitting SourceMetadata provenance, AnonymousSessionID, and StartedAt across a resumed save (#192)', async () => {
    const firstStartedAt = '2026-09-09T09:00:00.000Z';
    const resumedStartedAt = '2026-09-09T15:00:00.000Z';
    const fake = makeFakeProvider({
      distribution: makeDistribution(),
      version: makeVersion(makeDefinition()),
      createPermissions: respondentPermissions(),
      tables: { [FORMS_ENTITY.FormResponse]: [] },
    });
    const firstSittingCtx: EngineSaveContext = {
      provider: fake.provider,
      contextUser: makeContextUser(),
      elevatedUser: makeContextUser(),
      sessionId: FIRST_SITTING,
    };

    const first = await saveThroughEngine(
      firstSittingCtx,
      partialSubmission({
        clientResponseId: ROW_ID,
        startedAt: firstStartedAt,
        clientMeta: { userAgent: 'FirstDevice/1.0', referrer: 'https://first.example/landing' },
      }),
    );
    expect(first.success).toBe(true);

    const secondSittingCtx: EngineSaveContext = {
      provider: fake.provider,
      contextUser: makeContextUser(),
      elevatedUser: makeContextUser(),
      sessionId: SECOND_SITTING,
      scopeResourceId: ROW_ID,
    };
    const resumed = await saveThroughEngine(
      secondSittingCtx,
      partialSubmission({
        partial: false,
        clientResponseId: ROW_ID,
        startedAt: resumedStartedAt,
        clientMeta: { userAgent: 'SecondDevice/2.0', referrer: 'https://mail.example/resume-link' },
      }),
    );
    expect(resumed.success).toBe(true);
    expect(resumed.status).toBe('Complete');

    const stored = fake.tables[FORMS_ENTITY.FormResponse].find((r) => r.ID === ROW_ID);
    expect(stored?.AnonymousSessionID).toBe(FIRST_SITTING);
    expect(stored?.StartedAt).toEqual(new Date(firstStartedAt));
    const meta = JSON.parse(String(stored?.SourceMetadata)) as JSONObject;
    expect(meta).toEqual({
      sessionHash: hashSessionId(FIRST_SITTING),
      distributionId: 'dist-1',
      clientResponseId: ROW_ID,
      userAgent: 'FirstDevice/1.0',
      referrer: 'https://first.example/landing',
    });
  });

  it('does not backfill absent first-sitting provenance keys (such as referrer or userAgent) from a resumed sitting (#192)', async () => {
    const fake = makeFakeProvider({
      distribution: makeDistribution(),
      version: makeVersion(makeDefinition()),
      createPermissions: respondentPermissions(),
      tables: { [FORMS_ENTITY.FormResponse]: [] },
    });
    const firstSittingCtx: EngineSaveContext = {
      provider: fake.provider,
      contextUser: makeContextUser(),
      elevatedUser: makeContextUser(),
      sessionId: FIRST_SITTING,
    };

    // First sitting was a direct visit with no clientMeta at all.
    const first = await saveThroughEngine(
      firstSittingCtx,
      partialSubmission({ clientResponseId: ROW_ID }),
    );
    expect(first.success).toBe(true);

    // Resumed sitting arrives from an email link carrying its own userAgent and referrer.
    const secondSittingCtx: EngineSaveContext = {
      provider: fake.provider,
      contextUser: makeContextUser(),
      elevatedUser: makeContextUser(),
      sessionId: SECOND_SITTING,
      scopeResourceId: ROW_ID,
    };
    const resumed = await saveThroughEngine(
      secondSittingCtx,
      partialSubmission({
        partial: false,
        clientResponseId: ROW_ID,
        clientMeta: { userAgent: 'SecondDevice/2.0', referrer: 'https://mail.example/resume-link' },
      }),
    );
    expect(resumed.success).toBe(true);

    const stored = fake.tables[FORMS_ENTITY.FormResponse].find((r) => r.ID === ROW_ID);
    const meta = JSON.parse(String(stored?.SourceMetadata)) as JSONObject;
    expect(meta).toEqual({
      sessionHash: hashSessionId(FIRST_SITTING),
      distributionId: 'dist-1',
      clientResponseId: ROW_ID,
    });
  });
});

describe('an ordinary public-link session', () => {
  it('is unchanged when its scope claim is the distribution it is submitting to', async () => {
    // The public path must take no new branch and pay for no extra read: `scopeNamesDistribution`
    // settles it against the distribution already in hand.
    const distribution = makeDistribution();
    const fake = makeFakeProvider({
      distribution,
      version: makeVersion(makeDefinition()),
      createPermissions: respondentPermissions(),
    });
    const ctx: EngineSaveContext = {
      provider: fake.provider,
      contextUser: makeContextUser(),
      elevatedUser: makeContextUser(),
      sessionId: 'sess-public',
      scopeResourceId: distribution.ID,
    };

    const result = await saveThroughEngine(ctx, partialSubmission({ clientResponseId: OTHER_ROW_ID }));

    // The hint is honoured as it always was — the refusal above applies only to a SCOPED session.
    expect(result.success).toBe(true);
  });

  it('is unchanged when it carries no scope claim at all', async () => {
    const { ctx } = resumedContext({ rows: [], scopeResourceId: '', sessionId: 'sess-public' });

    const result = await saveThroughEngine(ctx, partialSubmission());

    expect(result.success).toBe(true);
  });
});
