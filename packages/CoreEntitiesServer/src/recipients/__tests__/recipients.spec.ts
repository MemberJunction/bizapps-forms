/**
 * Recipient invitations, reminders, personal-link lifecycle and forward-only status tracking
 * (identified-respondents plan Task A5).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { UserInfo } from '@memberjunction/core';
import {
  AUTHOR,
  DISTRIBUTIONS,
  FORMS,
  distributionRow,
  draftTables,
  formRow,
  formsWorld,
  rowsOf,
  type ServerSubclasses,
} from '../../testing/forms-world.js';
import {
  makeContextUser,
  makeDefinition,
  makeDistribution,
  makeFakeProvider,
  makeVersion,
  respondentPermissions,
  type ExistingResponseRow,
  type FakeRow,
} from '../../testing/index.js';
import { saveThroughEngine, recordingQueue, type EngineSaveContext, type EngineSaveSubmission } from '../../engines/__tests__/submission/harness.js';
import { FormsRateLimiter } from '../../submission/rate-limit.js';
import { resetPublicSubmitConfigForTests } from '../../submission/config.js';
import { FORMS_ENTITY } from '../../shared/entity-names.js';
import type {
  AnonymousCredentialRef,
  IAnonymousMagicLinkMinter,
  InviteWriteResult,
  MintAnonymousInviteParams,
  MintAnonymousInviteResult,
} from '../../magic-link/minter.js';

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
  return {
    ...actual,
    mjBizAppsFormsFormEntity: WriteThroughEntityBase,
    mjBizAppsFormsFormVersionEntity: WriteThroughEntityBase,
    mjBizAppsFormsFormDistributionEntity: WriteThroughEntityBase,
  };
});

const { FormEntityServer } = await import('../../entities/FormEntityServer.js');
const { FormVersionEntityServer } = await import('../../entities/FormVersionEntityServer.js');
const { FormDistributionEntityServer } = await import('../../magic-link/FormDistributionEntityServer.js');
const { FormDistributionEngine } = await import('../../engines/FormDistributionEngine.js');
const { FormSubmissionEngine } = await import('../../engines/FormSubmissionEngine.js');
const { MagicLinkMinterRegistry } = await import('../../magic-link/minter.js');
const {
  RECIPIENT_PROGRESS_ORDER,
  advanceRecipientStatus,
  canAdvanceRecipientStatus,
  nextRecipientStatus,
} = await import('../recipient-status.js');
const {
  ensureRecipientInvite,
  mintFreshRecipientInvite,
  sameClaimStamp,
} = await import('../recipient-invites.js');
import type { mjBizAppsFormsFormDistributionRecipientEntity } from '@mj-biz-apps/forms-entities';
import type { RecipientEmail, RecipientEmailResult } from '../RecipientEmailSender.js';
const {
  resetRecipientEmailSenderForTests,
  setRecipientEmailSender,
} = await import('../RecipientEmailSender.js');

const SUBCLASSES = { FormEntityServer, FormVersionEntityServer, FormDistributionEntityServer } as unknown as ServerSubclasses;
const FORM_ID = '11111111-1111-4111-8111-111111111111';
const DIST_ID = '22222222-2222-4222-8222-222222222222';
const RECIP_1 = '33333333-3333-4333-8333-333333333331';
const RECIP_2 = '33333333-3333-4333-8333-333333333332';
const RECIP_3 = '33333333-3333-4333-8333-333333333333';
const RESP_1 = '44444444-4444-4444-8444-444444444441';
const PUBLIC_URL = 'https://forms.example.org';

interface MinterTracker {
  minter: IAnonymousMagicLinkMinter;
  minted: { params: MintAnonymousInviteParams; inviteId: string; rawToken: string }[];
  revoked: AnonymousCredentialRef[];
}

function makeTrackingMinter(): MinterTracker {
  const minted: MinterTracker['minted'] = [];
  const revoked: AnonymousCredentialRef[] = [];
  let seq = 0;
  const minter: IAnonymousMagicLinkMinter = {
    MintAnonymousInvite: async (params: MintAnonymousInviteParams): Promise<MintAnonymousInviteResult> => {
      seq += 1;
      const inviteId = `40000000-0000-4000-8000-${String(seq).padStart(12, '0')}`;
      const rawToken = `tok-recip-${seq}`;
      minted.push({ params, inviteId, rawToken });
      return { success: true, inviteId, rawToken };
    },
    RevokeAnonymousInvite: async (ref: AnonymousCredentialRef): Promise<InviteWriteResult> => {
      revoked.push(ref);
      return { success: true, changed: true };
    },
    SetAnonymousInviteExpiry: async (): Promise<InviteWriteResult> => ({ success: true, changed: false }),
  };
  return { minter, minted, revoked };
}

function emailDist(overrides: Partial<FakeRow> = {}): FakeRow {
  return distributionRow({
    ID: DIST_ID,
    FormID: FORM_ID,
    Name: 'Member Survey 2026 — Email',
    Slug: 'member-survey-2026',
    ChannelType: 'Email',
    Status: 'Active',
    IsActive: true,
    ReminderIntervalDays: 3,
    MaxReminders: 2,
    ...overrides,
  });
}

function recipientRow(overrides: Partial<FakeRow> & { ID: string; Email: string }): FakeRow {
  return {
    FormDistributionID: DIST_ID,
    PersonID: null,
    Name: null,
    ExternalKey: null,
    Status: 'Pending',
    MagicLinkInviteID: null,
    InviteToken: null,
    FormResponseID: null,
    InvitedAt: null,
    OpenedAt: null,
    StartedAt: null,
    SubmittedAt: null,
    LastReminderAt: null,
    ReminderCount: 0,
    LastSendError: null,
    InviteClaimedAt: null,
    ...overrides,
  };
}

function world(args: {
  distribution?: FakeRow;
  recipients?: FakeRow[];
  responses?: ExistingResponseRow[];
  formStatus?: string;
  noTransactions?: boolean;
} = {}) {
  const tables: Record<string, FakeRow[]> = {
    ...draftTables(),
    [FORMS]: [formRow({ ID: FORM_ID, Name: 'Member Survey', Status: args.formStatus ?? 'Published' })],
    [DISTRIBUTIONS]: [args.distribution ?? emailDist()],
    [FORMS_ENTITY.DistributionRecipient]: args.recipients ?? [],
  };
  return formsWorld(SUBCLASSES, tables, {
    existingResponses: args.responses ?? [],
    ...(args.noTransactions ? { noTransactions: true } : {}),
  });
}

let savedPublicUrl: string | undefined;
let savedEmailProvider: string | undefined;
let savedEmailFrom: string | undefined;
let tracker: MinterTracker;

beforeEach(() => {
  savedPublicUrl = process.env.MJAPI_PUBLIC_URL;
  savedEmailProvider = process.env.FORMS_EMAIL_PROVIDER;
  savedEmailFrom = process.env.FORMS_EMAIL_FROM;
  process.env.MJAPI_PUBLIC_URL = PUBLIC_URL;
  delete process.env.FORMS_EMAIL_PROVIDER;
  delete process.env.FORMS_EMAIL_FROM;
  tracker = makeTrackingMinter();
  MagicLinkMinterRegistry.Instance.Register(tracker.minter);
  resetRecipientEmailSenderForTests();
  FormsRateLimiter.Instance.resetForTests();
  resetPublicSubmitConfigForTests();
  FormSubmissionEngine.Instance.ResetInFlightForTests();
});

afterEach(() => {
  MagicLinkMinterRegistry.Instance.ClearForTests();
  resetRecipientEmailSenderForTests();
  if (savedPublicUrl === undefined) delete process.env.MJAPI_PUBLIC_URL;
  else process.env.MJAPI_PUBLIC_URL = savedPublicUrl;
  if (savedEmailProvider === undefined) delete process.env.FORMS_EMAIL_PROVIDER;
  else process.env.FORMS_EMAIL_PROVIDER = savedEmailProvider;
  if (savedEmailFrom === undefined) delete process.env.FORMS_EMAIL_FROM;
  else process.env.FORMS_EMAIL_FROM = savedEmailFrom;
});

describe('without an email provider invitations return copyable links', () => {
  it('mints and records each personal invite, marks Invited, logs and returns the copyable links when FORMS_EMAIL_PROVIDER is unset', async () => {
    const db = world({
      recipients: [
        recipientRow({ ID: RECIP_1, Email: 'ada@example.org', Name: 'Ada Lovelace' }),
        recipientRow({ ID: RECIP_2, Email: 'grace@example.org', Name: 'Grace Hopper' }),
      ],
    });

    const result = await FormDistributionEngine.Instance.SendInvitations(
      { distributionId: DIST_ID },
      db.provider,
      AUTHOR,
    );

    expect(result.sent).toBe(0);
    expect(result.linkOnly).toBe(2);
    expect(result.failed).toEqual([]);
    expect(result.links).toEqual([
      { recipientId: RECIP_1, url: `${PUBLIC_URL}/f/member-survey-2026/i/tok-recip-1` },
      { recipientId: RECIP_2, url: `${PUBLIC_URL}/f/member-survey-2026/i/tok-recip-2` },
    ]);
    const stored = rowsOf(db, FORMS_ENTITY.DistributionRecipient);
    expect(stored[0]).toMatchObject({
      ID: RECIP_1,
      Status: 'Invited',
      InviteToken: 'tok-recip-1',
      MagicLinkInviteID: tracker.minted[0].inviteId,
      LastSendError: null,
    });
    expect(stored[0].InvitedAt).toBeInstanceOf(Date);
    expect(stored[1]).toMatchObject({
      ID: RECIP_2,
      Status: 'Invited',
      InviteToken: 'tok-recip-2',
      MagicLinkInviteID: tracker.minted[1].inviteId,
      LastSendError: null,
    });
  });

  it('counts reminders as linkOnly (and sent=0) when FORMS_EMAIL_PROVIDER is unset', async () => {
    const fourDaysAgo = new Date(Date.now() - 4 * 86_400_000);
    const db = world({
      distribution: emailDist({ ReminderIntervalDays: 3, MaxReminders: 2 }),
      recipients: [
        recipientRow({ ID: RECIP_1, Email: 'ada@example.org', Status: 'Invited', InviteToken: 'tok-1', LastReminderAt: fourDaysAgo, ReminderCount: 0 }),
      ],
    });

    const result = await FormDistributionEngine.Instance.SendReminders({ distributionId: DIST_ID }, db.provider, AUTHOR);

    expect(result).toEqual({ sent: 0, linkOnly: 1, failed: [] });
  });
});

describe('status only moves forward', () => {
  it('advances strictly along Pending -> Invited -> Opened -> Started -> Submitted and never backwards or out of terminal exits', () => {
    expect(RECIPIENT_PROGRESS_ORDER).toEqual(['Pending', 'Invited', 'Opened', 'Started', 'Submitted']);

    // Forward steps along the progress ladder succeed.
    for (let i = 0; i < RECIPIENT_PROGRESS_ORDER.length; i++) {
      for (let j = 0; j < RECIPIENT_PROGRESS_ORDER.length; j++) {
        const from = RECIPIENT_PROGRESS_ORDER[i];
        const to = RECIPIENT_PROGRESS_ORDER[j];
        expect(canAdvanceRecipientStatus(from, to), `${from} -> ${to}`).toBe(j > i);
        expect(nextRecipientStatus(from, to), `next(${from}, ${to})`).toBe(j > i ? to : from);
      }
    }

    // Terminal side exits (Bounced, Declined, Revoked) never move via progress transitions.
    for (const terminal of ['Bounced', 'Declined', 'Revoked'] as const) {
      for (const target of RECIPIENT_PROGRESS_ORDER) {
        expect(canAdvanceRecipientStatus(terminal, target), `${terminal} -> ${target}`).toBe(false);
        expect(nextRecipientStatus(terminal, target)).toBe(terminal);
      }
    }

    const row = {
      Status: 'Pending' as const,
      InvitedAt: null as Date | null,
      OpenedAt: null as Date | null,
      StartedAt: null as Date | null,
      SubmittedAt: null as Date | null,
    };
    const t1 = new Date('2026-11-22T10:00:00Z');
    const t2 = new Date('2026-11-22T11:00:00Z');
    const t3 = new Date('2026-11-22T12:00:00Z');
    const t4 = new Date('2026-11-22T13:00:00Z');

    expect(advanceRecipientStatus(row, 'Invited', t1)).toBe(true);
    expect(row.Status).toBe('Invited');
    expect(row.InvitedAt).toEqual(t1);

    expect(advanceRecipientStatus(row, 'Opened', t2)).toBe(true);
    expect(row.Status).toBe('Opened');
    expect(row.OpenedAt).toEqual(t2);

    // Trying to move backwards from Opened to Invited is a no-op and preserves InvitedAt.
    expect(advanceRecipientStatus(row, 'Invited', t3)).toBe(false);
    expect(row.Status).toBe('Opened');
    expect(row.InvitedAt).toEqual(t1);

    expect(advanceRecipientStatus(row, 'Started', t3)).toBe(true);
    expect(row.Status).toBe('Started');
    expect(row.StartedAt).toEqual(t3);

    expect(advanceRecipientStatus(row, 'Submitted', t4)).toBe(true);
    expect(row.Status).toBe('Submitted');
    expect(row.SubmittedAt).toEqual(t4);

    // Once Submitted, Started or Opened never downgrade it.
    expect(advanceRecipientStatus(row, 'Started', new Date('2026-11-22T14:00:00Z'))).toBe(false);
    expect(row.Status).toBe('Submitted');
    expect(row.SubmittedAt).toEqual(t4);
  });

  it('writes Started and Submitted inside the save transaction next to the response write, not after commit', async () => {
    const fake = makeFakeProvider({
      distribution: makeDistribution({ ID: DIST_ID, Slug: 'member-survey-2026', ChannelType: 'Email' }),
      version: makeVersion(makeDefinition()),
      createPermissions: respondentPermissions(),
      tables: {
        [FORMS_ENTITY.DistributionRecipient]: [
          recipientRow({ ID: RECIP_1, Email: 'ada@example.org', Status: 'Opened', OpenedAt: new Date('2026-11-22T10:00:00Z') }),
        ],
      },
    });
    const ctx: EngineSaveContext = {
      provider: fake.provider,
      contextUser: makeContextUser(),
      elevatedUser: makeContextUser(),
      sessionId: 'sess-recip-1',
      scopeResourceId: RECIP_1,
      queue: recordingQueue(),
    };
    const sub = (partial: boolean): EngineSaveSubmission => ({
      distributionSlug: 'member-survey-2026',
      formVersionId: 'ver-1',
      partial,
      clientResponseId: RESP_1,
      answers: [{ questionId: 'q-name', textValue: 'Ada' }],
    });

    // Partial save advances Opened -> Started inside the transaction.
    const partialResult = await saveThroughEngine(ctx, sub(true));
    expect(partialResult.success).toBe(true);
    const afterPartial = fake.tables[FORMS_ENTITY.DistributionRecipient][0];
    expect(afterPartial.Status).toBe('Started');
    expect(afterPartial.StartedAt).toBeInstanceOf(Date);
    expect(afterPartial.SubmittedAt).toBeNull();

    // Final save advances Started -> Submitted inside the transaction.
    const finalResult = await saveThroughEngine(ctx, sub(false));
    expect(finalResult.success).toBe(true);
    const afterFinal = fake.tables[FORMS_ENTITY.DistributionRecipient][0];
    expect(afterFinal.Status).toBe('Submitted');
    expect(afterFinal.SubmittedAt).toBeInstanceOf(Date);
  });
});

describe('reminders skip submitted and closed', () => {
  it('skips Submitted, Pending, Revoked, Bounced and Declined recipients and sends nothing when the distribution is closed', async () => {
    const sentEmails: RecipientEmail[] = [];
    setRecipientEmailSender({
      send: async (email): Promise<RecipientEmailResult> => {
        sentEmails.push(email);
        return { delivered: true, detail: 'sent' };
      },
    });

    const fourDaysAgo = new Date(Date.now() - 4 * 86_400_000);
    const db = world({
      recipients: [
        recipientRow({ ID: RECIP_1, Email: 'submitted@example.org', Status: 'Submitted', InviteToken: 'tok-1', InvitedAt: fourDaysAgo }),
        recipientRow({ ID: RECIP_2, Email: 'pending@example.org', Status: 'Pending' }),
        recipientRow({ ID: RECIP_3, Email: 'revoked@example.org', Status: 'Revoked', InvitedAt: fourDaysAgo }),
      ],
    });

    const first = await FormDistributionEngine.Instance.SendReminders({ distributionId: DIST_ID }, db.provider, AUTHOR);
    expect(first.sent).toBe(0);
    expect(sentEmails).toEqual([]);

    // Closed distribution with an otherwise-due Invited recipient also sends nothing.
    const closedDb = world({
      distribution: emailDist({ Status: 'Closed' }),
      recipients: [
        recipientRow({ ID: RECIP_1, Email: 'invited@example.org', Status: 'Invited', InviteToken: 'tok-1', InvitedAt: fourDaysAgo }),
      ],
    });
    const second = await FormDistributionEngine.Instance.SendReminders({ distributionId: DIST_ID }, closedDb.provider, AUTHOR);
    expect(second.sent).toBe(0);
    expect(sentEmails).toEqual([]);
  });
});

describe('reminders respect interval and max', () => {
  it('reminds only recipients whose LastReminderAt is older than ReminderIntervalDays and whose ReminderCount < MaxReminders', async () => {
    const sentEmails: RecipientEmail[] = [];
    setRecipientEmailSender({
      send: async (email): Promise<RecipientEmailResult> => {
        sentEmails.push(email);
        return { delivered: true, detail: 'sent' };
      },
    });

    const now = Date.now();
    const oneDayAgo = new Date(now - 1 * 86_400_000);
    const fourDaysAgo = new Date(now - 4 * 86_400_000);

    const db = world({
      distribution: emailDist({ ReminderIntervalDays: 3, MaxReminders: 2 }),
      recipients: [
        // Recent reminder (1 day ago < 3 days): skip
        recipientRow({ ID: RECIP_1, Email: 'recent@example.org', Status: 'Invited', InviteToken: 'tok-1', LastReminderAt: oneDayAgo, ReminderCount: 1 }),
        // Due reminder (4 days ago >= 3 days, count 1 < max 2): send
        recipientRow({ ID: RECIP_2, Email: 'due@example.org', Status: 'Opened', InviteToken: 'tok-2', LastReminderAt: fourDaysAgo, ReminderCount: 1 }),
        // At max reminders (count 2 == max 2, even though 4 days ago): skip
        recipientRow({ ID: RECIP_3, Email: 'maxed@example.org', Status: 'Started', InviteToken: 'tok-3', LastReminderAt: fourDaysAgo, ReminderCount: 2 }),
      ],
    });

    const result = await FormDistributionEngine.Instance.SendReminders({ distributionId: DIST_ID }, db.provider, AUTHOR);

    expect(result.sent).toBe(1);
    expect(result.linkOnly).toBe(0);
    expect(sentEmails.map((e) => e.to)).toEqual(['due@example.org']);
    const rows = rowsOf(db, FORMS_ENTITY.DistributionRecipient);
    expect(rows.find((r) => r.ID === RECIP_1)?.ReminderCount).toBe(1);
    expect(rows.find((r) => r.ID === RECIP_2)?.ReminderCount).toBe(2);
    expect(rows.find((r) => r.ID === RECIP_3)?.ReminderCount).toBe(2);
  });
});

describe('concurrent reminder runs send once', () => {
  it('claims and stamps due rows atomically so two concurrent SendReminders runs send one email total', async () => {
    const sentEmails: RecipientEmail[] = [];
    setRecipientEmailSender({
      send: async (email): Promise<RecipientEmailResult> => {
        sentEmails.push(email);
        return { delivered: true, detail: 'sent' };
      },
    });

    const fourDaysAgo = new Date(Date.now() - 4 * 86_400_000);
    const db = world({
      distribution: emailDist({ ReminderIntervalDays: 3, MaxReminders: 2 }),
      recipients: [
        recipientRow({
          ID: RECIP_1,
          Email: 'ada@example.org',
          Status: 'Invited',
          InviteToken: 'tok-1',
          InvitedAt: fourDaysAgo,
          LastReminderAt: null,
          ReminderCount: 0,
        }),
      ],
    });

    const [runA, runB] = await Promise.all([
      FormDistributionEngine.Instance.SendReminders({ distributionId: DIST_ID }, db.provider, AUTHOR),
      FormDistributionEngine.Instance.SendReminders({ distributionId: DIST_ID }, db.provider, AUTHOR),
    ]);

    expect(runA.sent + runB.sent).toBe(1);
    expect(sentEmails).toHaveLength(1);
    expect(rowsOf(db, FORMS_ENTITY.DistributionRecipient)[0].ReminderCount).toBe(1);
  });
});

describe('reminders skip a recipient whose response is Complete even if status lags', () => {
  it('does not remind a recipient whose linked FormResponse is Complete even when the recipient row still says Started', async () => {
    const sentEmails: RecipientEmail[] = [];
    setRecipientEmailSender({
      send: async (email): Promise<RecipientEmailResult> => {
        sentEmails.push(email);
        return { delivered: true, detail: 'sent' };
      },
    });

    const fourDaysAgo = new Date(Date.now() - 4 * 86_400_000);
    const db = world({
      distribution: emailDist({ ReminderIntervalDays: 3, MaxReminders: 2 }),
      recipients: [
        recipientRow({
          ID: RECIP_1,
          Email: 'lagging@example.org',
          Status: 'Started',
          InviteToken: 'tok-1',
          FormResponseID: RESP_1,
          InvitedAt: fourDaysAgo,
          LastReminderAt: null,
          ReminderCount: 0,
        }),
      ],
      responses: [
        {
          ID: RESP_1,
          Status: 'Complete',
          FormVersionID: 'ver-1',
          AnonymousSessionID: 'sess-1',
          FormDistributionID: DIST_ID,
        },
      ],
    });

    const result = await FormDistributionEngine.Instance.SendReminders({ distributionId: DIST_ID }, db.provider, AUTHOR);

    expect(result.sent).toBe(0);
    expect(sentEmails).toEqual([]);
    expect(rowsOf(db, FORMS_ENTITY.DistributionRecipient)[0].ReminderCount).toBe(0);
  });
});

describe('an invite claimed but not minted is re-claimed', () => {
  it('re-claims a recipient left at Status=Invited with InviteToken=NULL from a crashed send, mints their invite, and sends', async () => {
    const db = world({
      recipients: [
        recipientRow({
          ID: RECIP_1,
          Email: 'crashed@example.org',
          Status: 'Invited',
          InvitedAt: new Date('2026-11-22T09:00:00Z'),
          MagicLinkInviteID: null,
          InviteToken: null,
        }),
      ],
    });

    const result = await FormDistributionEngine.Instance.SendInvitations({ distributionId: DIST_ID }, db.provider, AUTHOR);

    expect(result.sent).toBe(0);
    expect(result.linkOnly).toBe(1);
    expect(result.failed).toEqual([]);
    expect(result.links).toEqual([
      { recipientId: RECIP_1, url: `${PUBLIC_URL}/f/member-survey-2026/i/tok-recip-1` },
    ]);
    const stored = rowsOf(db, FORMS_ENTITY.DistributionRecipient)[0];
    expect(stored.InviteToken).toBe('tok-recip-1');
    expect(stored.MagicLinkInviteID).toBe(tracker.minted[0].inviteId);
  });
});

describe('a failed email is recorded in LastSendError and resent', () => {
  it('records the provider error in LastSendError while keeping the minted link, then resends and clears LastSendError on the next run', async () => {
    let shouldFail = true;
    const deliveredTo: string[] = [];
    setRecipientEmailSender({
      send: async (email): Promise<RecipientEmailResult> => {
        if (shouldFail) {
          return { delivered: false, detail: 'SMTP 550 mailbox unavailable' };
        }
        deliveredTo.push(email.to);
        return { delivered: true, detail: 'Sent via SendGrid.' };
      },
    });

    const db = world({
      recipients: [
        recipientRow({ ID: RECIP_1, Email: 'flaky@example.org', Name: 'Flaky Box' }),
      ],
    });

    const first = await FormDistributionEngine.Instance.SendInvitations({ distributionId: DIST_ID }, db.provider, AUTHOR);

    expect(first.sent).toBe(0);
    expect(first.failed).toEqual([
      { recipientId: RECIP_1, email: 'flaky@example.org', error: 'SMTP 550 mailbox unavailable' },
    ]);
    // The personal invite was minted and recorded BEFORE the email attempt.
    expect(first.links).toEqual([
      { recipientId: RECIP_1, url: `${PUBLIC_URL}/f/member-survey-2026/i/tok-recip-1` },
    ]);
    expect(rowsOf(db, FORMS_ENTITY.DistributionRecipient)[0]).toMatchObject({
      ID: RECIP_1,
      Status: 'Invited',
      InviteToken: 'tok-recip-1',
      LastSendError: 'SMTP 550 mailbox unavailable',
    });

    // Second run: email provider recovers; recipient is re-claimed, reuses the existing link (no re-mint), and clears LastSendError.
    shouldFail = false;
    const second = await FormDistributionEngine.Instance.SendInvitations({ distributionId: DIST_ID }, db.provider, AUTHOR);

    expect(second.sent).toBe(1);
    expect(second.failed).toEqual([]);
    expect(second.links).toEqual([
      { recipientId: RECIP_1, url: `${PUBLIC_URL}/f/member-survey-2026/i/tok-recip-1` },
    ]);
    expect(tracker.minted).toHaveLength(1);
    expect(deliveredTo).toEqual(['flaky@example.org']);
    expect(rowsOf(db, FORMS_ENTITY.DistributionRecipient)[0].LastSendError).toBeNull();
  });
});

describe('add twice skips duplicates', () => {
  it('adds each distinct email once and counts duplicate emails within a batch or across calls as skipped', async () => {
    const db = world();

    const first = await FormDistributionEngine.Instance.AddRecipients(
      {
        distributionId: DIST_ID,
        recipients: [
          { email: 'Ada@Example.org', name: 'Ada Lovelace', externalKey: 'mem-1' },
          { email: 'grace@example.org', name: 'Grace Hopper', externalKey: 'mem-2' },
          { email: 'ada@example.org', name: 'Ada Duplicate' },
        ],
      },
      db.provider,
      AUTHOR,
    );

    expect(first).toEqual({ added: 2, skipped: 1 });
    expect(rowsOf(db, FORMS_ENTITY.DistributionRecipient)).toHaveLength(2);

    const second = await FormDistributionEngine.Instance.AddRecipients(
      {
        distributionId: DIST_ID,
        recipients: [
          { email: 'ADA@example.org', name: 'Ada Again' },
          { email: 'katherine@example.org', name: 'Katherine Johnson', externalKey: 'mem-3' },
        ],
      },
      db.provider,
      AUTHOR,
    );

    expect(second).toEqual({ added: 1, skipped: 1 });
    expect(rowsOf(db, FORMS_ENTITY.DistributionRecipient)).toHaveLength(3);
  });
});

describe('reissue revokes the previous link', () => {
  it('revokes the previous MagicLinkInviteID and replaces InviteToken in the same unit of work', async () => {
    const db = world({
      recipients: [
        recipientRow({
          ID: RECIP_1,
          Email: 'ada@example.org',
          Status: 'Invited',
          MagicLinkInviteID: '40000000-0000-4000-8000-000000000099',
          InviteToken: 'tok-old',
        }),
      ],
    });

    const result = await FormDistributionEngine.Instance.ReissueRecipientLink(
      { recipientId: RECIP_1 },
      db.provider,
      AUTHOR,
    );

    expect(tracker.revoked).toEqual([
      { inviteId: '40000000-0000-4000-8000-000000000099', resourceId: RECIP_1 },
    ]);
    expect(tracker.minted).toHaveLength(1);
    expect(result).toEqual({
      recipientId: RECIP_1,
      url: `${PUBLIC_URL}/f/member-survey-2026/i/tok-recip-1`,
    });
    expect(rowsOf(db, FORMS_ENTITY.DistributionRecipient)[0]).toMatchObject({
      ID: RECIP_1,
      MagicLinkInviteID: tracker.minted[0].inviteId,
      InviteToken: 'tok-recip-1',
    });
  });

  it('RevokeRecipient revokes the recipient invite, clears the token and marks the recipient Revoked', async () => {
    const db = world({
      recipients: [
        recipientRow({
          ID: RECIP_1,
          Email: 'ada@example.org',
          Status: 'Invited',
          MagicLinkInviteID: '40000000-0000-4000-8000-000000000099',
          InviteToken: 'tok-old',
        }),
      ],
    });

    const result = await FormDistributionEngine.Instance.RevokeRecipient(
      { recipientId: RECIP_1 },
      db.provider,
      AUTHOR,
    );

    expect(result).toEqual({ recipientId: RECIP_1, status: 'Revoked' });
    expect(tracker.revoked).toEqual([
      { inviteId: '40000000-0000-4000-8000-000000000099', resourceId: RECIP_1 },
    ]);
    expect(rowsOf(db, FORMS_ENTITY.DistributionRecipient)[0]).toMatchObject({
      ID: RECIP_1,
      Status: 'Revoked',
      MagicLinkInviteID: null,
      InviteToken: null,
    });
  });
});

describe('two concurrent SendInvitations mint one invite per recipient', () => {
  it('holds an invite claim lease while minting so overlapping SendInvitations calls mint and email once per recipient', async () => {
    let releaseFirstMint!: () => void;
    let firstMintStarted!: () => void;
    const firstMintGate = new Promise<void>((resolve) => {
      releaseFirstMint = resolve;
    });
    const firstMintEntered = new Promise<void>((resolve) => {
      firstMintStarted = resolve;
    });

    const baseMint = tracker.minter.MintAnonymousInvite;
    let mintCalls = 0;
    MagicLinkMinterRegistry.Instance.Register({
      ...tracker.minter,
      MintAnonymousInvite: async (params, user, host) => {
        mintCalls += 1;
        if (mintCalls === 1) {
          firstMintStarted();
          await firstMintGate;
        }
        return baseMint(params, user, host);
      },
    });

    const sentEmails: RecipientEmail[] = [];
    setRecipientEmailSender({
      send: async (email): Promise<RecipientEmailResult> => {
        sentEmails.push(email);
        return { delivered: true, detail: 'sent' };
      },
    });

    const db = world({
      recipients: [
        recipientRow({ ID: RECIP_1, Email: 'ada@example.org', Name: 'Ada Lovelace' }),
        recipientRow({ ID: RECIP_2, Email: 'grace@example.org', Name: 'Grace Hopper' }),
      ],
    });

    const runAPromise = FormDistributionEngine.Instance.SendInvitations({ distributionId: DIST_ID }, db.provider, AUTHOR);
    await firstMintEntered;

    // Run B overlaps while Run A has claimed RECIP_1 & RECIP_2 (Status='Invited', InviteToken=NULL)
    // and is mid-mint on RECIP_1.
    const runB = await FormDistributionEngine.Instance.SendInvitations({ distributionId: DIST_ID }, db.provider, AUTHOR);
    releaseFirstMint();
    const runA = await runAPromise;

    expect(runA.sent + runB.sent).toBe(2);
    expect(runB.sent).toBe(0);
    expect(runB.links).toEqual([]);
    expect(tracker.minted).toHaveLength(2);
    expect(sentEmails).toHaveLength(2);
    const stored = rowsOf(db, FORMS_ENTITY.DistributionRecipient);
    expect(stored[0]).toMatchObject({
      ID: RECIP_1,
      Status: 'Invited',
      InviteToken: 'tok-recip-1',
      MagicLinkInviteID: tracker.minted[0].inviteId,
      InviteClaimedAt: null,
    });
    expect(stored[1]).toMatchObject({
      ID: RECIP_2,
      Status: 'Invited',
      InviteToken: 'tok-recip-2',
      MagicLinkInviteID: tracker.minted[1].inviteId,
      InviteClaimedAt: null,
    });
  });

  it('skips a token-less or failed Invited row while its claim lease is fresh and re-claims it once the lease expires', async () => {
    const now = Date.now();
    const oneMinuteAgo = new Date(now - 60_000);
    const elevenMinutesAgo = new Date(now - 11 * 60_000);

    const db = world({
      recipients: [
        // Fresh claim lease, token still NULL -> must NOT be re-claimed.
        recipientRow({
          ID: RECIP_1,
          Email: 'inflight@example.org',
          Status: 'Invited',
          InvitedAt: oneMinuteAgo,
          InviteClaimedAt: oneMinuteAgo,
          InviteToken: null,
        }),
        // Expired claim lease (11 min > 10 min default), token still NULL -> MUST be re-claimed.
        recipientRow({
          ID: RECIP_2,
          Email: 'crashed@example.org',
          Status: 'Invited',
          InvitedAt: elevenMinutesAgo,
          InviteClaimedAt: elevenMinutesAgo,
          InviteToken: null,
        }),
        // Fresh claim lease on a LastSendError row (in-flight retry) -> must NOT be double-claimed.
        recipientRow({
          ID: RECIP_3,
          Email: 'retrying@example.org',
          Status: 'Invited',
          InvitedAt: elevenMinutesAgo,
          InviteClaimedAt: oneMinuteAgo,
          MagicLinkInviteID: '40000000-0000-4000-8000-000000000088',
          InviteToken: 'tok-existing',
          LastSendError: 'SMTP 421 temporary failure',
        }),
      ],
    });

    const result = await FormDistributionEngine.Instance.SendInvitations({ distributionId: DIST_ID }, db.provider, AUTHOR);

    expect(result.sent).toBe(0);
    expect(result.linkOnly).toBe(1);
    expect(result.links.map((l) => l.recipientId)).toEqual([RECIP_2]);
    expect(tracker.minted).toHaveLength(1);
    expect(tracker.minted[0].params.resourceId).toBe(RECIP_2);
    expect(rowsOf(db, FORMS_ENTITY.DistributionRecipient).find((r) => r.ID === RECIP_1)?.InviteToken).toBeNull();
  });
});

describe('replacing an invite revokes the previous one', () => {
  it('revokes an existing MagicLinkInviteID inside ensureRecipientInvite before minting when InviteToken is missing', async () => {
    const order: string[] = [];
    const baseMint = tracker.minter.MintAnonymousInvite;
    const baseRevoke = tracker.minter.RevokeAnonymousInvite;
    MagicLinkMinterRegistry.Instance.Register({
      ...tracker.minter,
      RevokeAnonymousInvite: async (ref, user, host) => {
        order.push(`revoke:${ref.inviteId}`);
        return baseRevoke(ref, user, host);
      },
      MintAnonymousInvite: async (params, user, host) => {
        order.push(`mint:${params.resourceId}`);
        return baseMint(params, user, host);
      },
    });

    const existingInviteId = '40000000-0000-4000-8000-000000000077';
    const recipient = {
      ID: RECIP_1,
      Email: 'ada@example.org',
      MagicLinkInviteID: existingInviteId,
      InviteToken: null,
    } as unknown as mjBizAppsFormsFormDistributionRecipientEntity;
    const dist = { ID: DIST_ID, CloseAt: null };

    const minted = await ensureRecipientInvite(recipient, dist, AUTHOR);

    expect(order).toEqual([`revoke:${existingInviteId}`, `mint:${RECIP_1}`]);
    expect(tracker.revoked).toEqual([{ inviteId: existingInviteId, resourceId: RECIP_1 }]);
    expect(recipient.MagicLinkInviteID).toBe(minted.inviteId);
    expect(recipient.InviteToken).toBe(minted.rawToken);
  });

  it('refuses to mint or overwrite MagicLinkInviteID if revoking the previous invite fails', async () => {
    const existingInviteId = '40000000-0000-4000-8000-000000000078';
    MagicLinkMinterRegistry.Instance.Register({
      ...tracker.minter,
      RevokeAnonymousInvite: async () => ({ success: false, changed: false, message: 'revoke rejected' }),
    });

    const recipient = {
      ID: RECIP_1,
      Email: 'ada@example.org',
      MagicLinkInviteID: existingInviteId,
      InviteToken: 'tok-live',
    } as unknown as mjBizAppsFormsFormDistributionRecipientEntity;
    const dist = { ID: DIST_ID, CloseAt: null };

    await expect(mintFreshRecipientInvite(recipient, dist, AUTHOR)).rejects.toThrow(/revoke rejected/);
    expect(tracker.minted).toHaveLength(0);
    expect(recipient.MagicLinkInviteID).toBe(existingInviteId);
    expect(recipient.InviteToken).toBe('tok-live');
  });
});

describe('SendInvitations with recipientIds claims only those recipients', () => {
  it('passes @RecipientIDs into spClaimRecipientsForSend so unrequested recipients remain Pending and untouched', async () => {
    const db = world({
      recipients: [
        recipientRow({ ID: RECIP_1, Email: 'ada@example.org', Name: 'Ada Lovelace' }),
        recipientRow({ ID: RECIP_2, Email: 'grace@example.org', Name: 'Grace Hopper' }),
        recipientRow({ ID: RECIP_3, Email: 'katherine@example.org', Name: 'Katherine Johnson' }),
      ],
    });

    const result = await FormDistributionEngine.Instance.SendInvitations(
      { distributionId: DIST_ID, recipientIds: [RECIP_2] },
      db.provider,
      AUTHOR,
    );

    expect(result.sent).toBe(0);
    expect(result.linkOnly).toBe(1);
    expect(result.failed).toEqual([]);
    expect(result.links).toEqual([
      { recipientId: RECIP_2, url: `${PUBLIC_URL}/f/member-survey-2026/i/tok-recip-1` },
    ]);
    expect(tracker.minted).toHaveLength(1);
    expect(tracker.minted[0].params.resourceId).toBe(RECIP_2);

    // Verify spClaimRecipientsForSend received @RecipientIDs and @LeaseSeconds.
    const claimStmt = db.statements.find((s) => /spClaimRecipientsForSend/i.test(s.sql));
    expect(claimStmt).toBeDefined();
    expect(claimStmt?.sql).toContain('@LeaseSeconds = 600');
    expect(claimStmt?.sql).toContain(`@RecipientIDs = '["${RECIP_2}"]'`);

    // Unrequested recipients MUST still be Pending with no InvitedAt / InviteClaimedAt stamped.
    const stored = rowsOf(db, FORMS_ENTITY.DistributionRecipient);
    expect(stored.find((r) => r.ID === RECIP_1)).toMatchObject({
      Status: 'Pending',
      InvitedAt: null,
      InviteClaimedAt: null,
      InviteToken: null,
    });
    expect(stored.find((r) => r.ID === RECIP_2)).toMatchObject({
      Status: 'Invited',
      InviteToken: 'tok-recip-1',
      InviteClaimedAt: null,
    });
    expect(stored.find((r) => r.ID === RECIP_3)).toMatchObject({
      Status: 'Pending',
      InvitedAt: null,
      InviteClaimedAt: null,
      InviteToken: null,
    });
  });
});

describe('first reminder waits a full ReminderIntervalDays after the invitation', () => {
  it('a recipient invited just now is not due for a reminder', async () => {
    const sentEmails: RecipientEmail[] = [];
    setRecipientEmailSender({
      send: async (email): Promise<RecipientEmailResult> => {
        sentEmails.push(email);
        return { delivered: true, detail: 'sent' };
      },
    });

    const oneHourAgo = new Date(Date.now() - 3_600_000);
    const db = world({
      distribution: emailDist({ ReminderIntervalDays: 3, MaxReminders: 2 }),
      recipients: [
        recipientRow({
          ID: RECIP_1,
          Email: 'fresh@example.org',
          Status: 'Invited',
          InviteToken: 'tok-fresh',
          InvitedAt: oneHourAgo,
          LastReminderAt: null,
          ReminderCount: 0,
        }),
      ],
    });

    const result = await FormDistributionEngine.Instance.SendReminders({ distributionId: DIST_ID }, db.provider, AUTHOR);

    expect(result.sent).toBe(0);
    expect(result.linkOnly).toBe(0);
    expect(sentEmails).toEqual([]);
    const row = rowsOf(db, FORMS_ENTITY.DistributionRecipient)[0];
    expect(row.ReminderCount).toBe(0);
    expect(row.LastReminderAt).toBeNull();
  });

  it('a recipient invited more than an interval ago gets the first reminder', async () => {
    const sentEmails: RecipientEmail[] = [];
    setRecipientEmailSender({
      send: async (email): Promise<RecipientEmailResult> => {
        sentEmails.push(email);
        return { delivered: true, detail: 'sent' };
      },
    });

    const fourDaysAgo = new Date(Date.now() - 4 * 86_400_000);
    const db = world({
      distribution: emailDist({ ReminderIntervalDays: 3, MaxReminders: 2 }),
      recipients: [
        recipientRow({
          ID: RECIP_1,
          Email: 'due@example.org',
          Status: 'Invited',
          InviteToken: 'tok-due',
          InvitedAt: fourDaysAgo,
          LastReminderAt: null,
          ReminderCount: 0,
        }),
      ],
    });

    const result = await FormDistributionEngine.Instance.SendReminders({ distributionId: DIST_ID }, db.provider, AUTHOR);

    expect(result.sent).toBe(1);
    expect(sentEmails.map((e) => e.to)).toEqual(['due@example.org']);
    const row = rowsOf(db, FORMS_ENTITY.DistributionRecipient)[0];
    expect(row.ReminderCount).toBe(1);
    expect(row.LastReminderAt).toBeInstanceOf(Date);
  });

  it('a reminder never claims an Invited row whose invite send is still in flight', async () => {
    const sentEmails: RecipientEmail[] = [];
    setRecipientEmailSender({
      send: async (email): Promise<RecipientEmailResult> => {
        sentEmails.push(email);
        return { delivered: true, detail: 'sent' };
      },
    });

    const now = Date.now();
    const fourDaysAgo = new Date(now - 4 * 86_400_000);
    const oneMinuteAgo = new Date(now - 60_000);
    const db = world({
      distribution: emailDist({ ReminderIntervalDays: 3, MaxReminders: 2 }),
      recipients: [
        // Token-less in-flight invite claim (mint not yet committed).
        recipientRow({
          ID: RECIP_1,
          Email: 'inflight-notoken@example.org',
          Status: 'Invited',
          InviteToken: null,
          InvitedAt: fourDaysAgo,
          InviteClaimedAt: oneMinuteAgo,
          LastReminderAt: null,
          ReminderCount: 0,
        }),
        // Token present, but InviteClaimedAt lease is still active (send in flight).
        recipientRow({
          ID: RECIP_2,
          Email: 'inflight-leased@example.org',
          Status: 'Invited',
          InviteToken: 'tok-leased',
          InvitedAt: fourDaysAgo,
          InviteClaimedAt: oneMinuteAgo,
          LastReminderAt: null,
          ReminderCount: 0,
        }),
      ],
    });

    const result = await FormDistributionEngine.Instance.SendReminders({ distributionId: DIST_ID }, db.provider, AUTHOR);

    expect(result.sent).toBe(0);
    expect(result.linkOnly).toBe(0);
    expect(sentEmails).toEqual([]);
    const stored = rowsOf(db, FORMS_ENTITY.DistributionRecipient);
    expect(stored[0].ReminderCount).toBe(0);
    expect(stored[1].ReminderCount).toBe(0);
  });

  it('a recipient whose invitation is waiting to be resent (LastSendError set) is not reminded', async () => {
    const sentEmails: RecipientEmail[] = [];
    setRecipientEmailSender({
      send: async (email): Promise<RecipientEmailResult> => {
        sentEmails.push(email);
        return { delivered: true, detail: 'sent' };
      },
    });

    const fourDaysAgo = new Date(Date.now() - 4 * 86_400_000);
    const db = world({
      distribution: emailDist({ ReminderIntervalDays: 3, MaxReminders: 2 }),
      recipients: [
        recipientRow({
          ID: RECIP_1,
          Email: 'failed-invite@example.org',
          Status: 'Invited',
          InviteToken: 'tok-failed',
          InvitedAt: fourDaysAgo,
          LastSendError: 'SMTP 550 mailbox unavailable',
          InviteClaimedAt: null,
          LastReminderAt: null,
          ReminderCount: 0,
        }),
      ],
    });

    const result = await FormDistributionEngine.Instance.SendReminders({ distributionId: DIST_ID }, db.provider, AUTHOR);

    expect(result.sent).toBe(0);
    expect(result.linkOnly).toBe(0);
    expect(sentEmails).toEqual([]);
    expect(rowsOf(db, FORMS_ENTITY.DistributionRecipient)[0].ReminderCount).toBe(0);
  });

  it('a recipient who reached Opened without InvitedAt is reminded an interval after OpenedAt', async () => {
    const sentEmails: RecipientEmail[] = [];
    setRecipientEmailSender({
      send: async (email): Promise<RecipientEmailResult> => {
        sentEmails.push(email);
        return { delivered: true, detail: 'sent' };
      },
    });

    const now = Date.now();
    const fourDaysAgo = new Date(now - 4 * 86_400_000);
    const oneHourAgo = new Date(now - 3_600_000);
    const db = world({
      distribution: emailDist({ ReminderIntervalDays: 3, MaxReminders: 2 }),
      recipients: [
        recipientRow({
          ID: RECIP_1,
          Email: 'opened-due@example.org',
          Status: 'Opened',
          InviteToken: 'tok-opened-due',
          InvitedAt: null,
          OpenedAt: fourDaysAgo,
          LastReminderAt: null,
          ReminderCount: 0,
        }),
        recipientRow({
          ID: RECIP_2,
          Email: 'opened-fresh@example.org',
          Status: 'Opened',
          InviteToken: 'tok-opened-fresh',
          InvitedAt: null,
          OpenedAt: oneHourAgo,
          LastReminderAt: null,
          ReminderCount: 0,
        }),
      ],
    });

    const result = await FormDistributionEngine.Instance.SendReminders({ distributionId: DIST_ID }, db.provider, AUTHOR);

    expect(result.sent).toBe(1);
    expect(sentEmails.map((e) => e.to)).toEqual(['opened-due@example.org']);
    const stored = rowsOf(db, FORMS_ENTITY.DistributionRecipient);
    expect(stored.find((r) => r.ID === RECIP_1)?.ReminderCount).toBe(1);
    expect(stored.find((r) => r.ID === RECIP_2)?.ReminderCount).toBe(0);
  });

  it('an Invited row with a token whose claim was never released is re-claimed after the lease', async () => {
    const now = Date.now();
    const elevenMinutesAgo = new Date(now - 11 * 60_000);
    const existingInviteId = '40000000-0000-4000-8000-000000000091';
    const db = world({
      recipients: [
        recipientRow({
          ID: RECIP_1,
          Email: 'unsettled@example.org',
          Status: 'Invited',
          InvitedAt: elevenMinutesAgo,
          InviteClaimedAt: elevenMinutesAgo,
          MagicLinkInviteID: existingInviteId,
          InviteToken: 'tok-unsettled',
          LastSendError: null,
        }),
      ],
    });

    const result = await FormDistributionEngine.Instance.SendInvitations({ distributionId: DIST_ID }, db.provider, AUTHOR);

    expect(result.sent).toBe(0);
    expect(result.linkOnly).toBe(1);
    expect(result.failed).toEqual([]);
    expect(result.links).toEqual([
      { recipientId: RECIP_1, url: `${PUBLIC_URL}/f/member-survey-2026/i/tok-unsettled` },
    ]);
    expect(tracker.minted).toHaveLength(0);
    expect(rowsOf(db, FORMS_ENTITY.DistributionRecipient)[0].InviteClaimedAt).toBeNull();
  });
});

/** The live stored row for `id`. */
function storedRecipient(db: ReturnType<typeof world>, id: string): FakeRow {
  const row = rowsOf(db, FORMS_ENTITY.DistributionRecipient).find((r) => r.ID === id);
  if (!row) throw new Error(`No recipient row ${id}`);
  return row;
}

function recordingSender(
  onSend: (email: RecipientEmail) => RecipientEmailResult | Promise<RecipientEmailResult> = () => ({ delivered: true, detail: 'sent' }),
): RecipientEmail[] {
  const sent: RecipientEmail[] = [];
  setRecipientEmailSender({
    send: async (email): Promise<RecipientEmailResult> => {
      sent.push(email);
      return onSend(email);
    },
  });
  return sent;
}

describe('sameClaimStamp compares claim stamps across read paths with a 1 s tolerance', () => {
  it('matches a Date against an ISO string carrying 7 fractional digits', () => {
    const stamp = new Date('2026-12-03T10:15:30.123Z');
    expect(sameClaimStamp('2026-12-03T10:15:30.1234567Z', stamp)).toBe(true);
    expect(sameClaimStamp('2026-12-03T10:15:30.1234567+00:00', stamp)).toBe(true);
    expect(sameClaimStamp(new Date(stamp.getTime()), stamp)).toBe(true);
  });

  it('treats 999 ms apart as the same claim and 600 s apart as a different one', () => {
    const stamp = new Date('2026-12-03T10:15:30.000Z');
    expect(sameClaimStamp(new Date(stamp.getTime() + 999), stamp)).toBe(true);
    expect(sameClaimStamp(new Date(stamp.getTime() - 999), stamp)).toBe(true);
    expect(sameClaimStamp(new Date(stamp.getTime() + 600_000), stamp)).toBe(false);
  });

  it('never matches a missing or unparseable stamp', () => {
    const stamp = new Date('2026-12-03T10:15:30.000Z');
    expect(sameClaimStamp(null, stamp)).toBe(false);
    expect(sameClaimStamp(undefined, stamp)).toBe(false);
    expect(sameClaimStamp('not a date', stamp)).toBe(false);
  });
});

describe('invitation sends are isolated per recipient and owned by their claim', () => {
  it('one recipient whose mint throws is reported in failed and the rest are still sent', async () => {
    const baseMint = tracker.minter.MintAnonymousInvite;
    MagicLinkMinterRegistry.Instance.Register({
      ...tracker.minter,
      MintAnonymousInvite: async (params, user, host) =>
        params.resourceId === RECIP_1 ? { success: false, message: 'minter unavailable' } : baseMint(params, user, host),
    });
    const sent = recordingSender();
    const db = world({
      recipients: [
        recipientRow({ ID: RECIP_1, Email: 'ada@example.org' }),
        recipientRow({ ID: RECIP_2, Email: 'grace@example.org' }),
      ],
    });

    const result = await FormDistributionEngine.Instance.SendInvitations({ distributionId: DIST_ID }, db.provider, AUTHOR);

    expect(result.sent).toBe(1);
    expect(result.failed).toEqual([{ recipientId: RECIP_1, email: 'ada@example.org', error: 'minter unavailable' }]);
    expect(result.links.map((l) => l.recipientId)).toEqual([RECIP_2]);
    expect(sent.map((e) => e.to)).toEqual(['grace@example.org']);
    expect(storedRecipient(db, RECIP_1).InviteToken).toBeNull();
    expect(storedRecipient(db, RECIP_2).InviteToken).toBe('tok-recip-1');
  });

  it('a recipient whose row cannot be loaded is reported in failed with an empty email', async () => {
    recordingSender();
    const db = world({
      recipients: [
        recipientRow({ ID: RECIP_1, Email: 'ada@example.org' }),
        recipientRow({ ID: RECIP_2, Email: 'grace@example.org' }),
      ],
    });
    let thrown = false;
    db.hooks.afterLoad = async (entityName, id) => {
      if (entityName === FORMS_ENTITY.DistributionRecipient && id === RECIP_1 && !thrown) {
        thrown = true;
        throw new Error('connection reset while reading the recipient');
      }
    };

    const result = await FormDistributionEngine.Instance.SendInvitations({ distributionId: DIST_ID }, db.provider, AUTHOR);

    expect(result.failed).toEqual([
      { recipientId: RECIP_1, email: '', error: 'connection reset while reading the recipient' },
    ]);
    expect(result.sent).toBe(1);
    expect(result.links.map((l) => l.recipientId)).toEqual([RECIP_2]);
  });

  it('a recipient revoked after the claim is skipped, not re-minted or emailed', async () => {
    const db = world({
      recipients: [
        recipientRow({ ID: RECIP_1, Email: 'ada@example.org' }),
        recipientRow({ ID: RECIP_2, Email: 'grace@example.org' }),
      ],
    });
    // RECIP_2 is revoked while the batch is busy with RECIP_1 — after the claim, before its own row.
    const sent = recordingSender((email) => {
      if (email.to === 'ada@example.org') {
        Object.assign(storedRecipient(db, RECIP_2), { Status: 'Revoked', InviteToken: null, MagicLinkInviteID: null });
      }
      return { delivered: true, detail: 'sent' };
    });

    const result = await FormDistributionEngine.Instance.SendInvitations({ distributionId: DIST_ID }, db.provider, AUTHOR);

    expect(result.sent).toBe(1);
    expect(result.failed).toEqual([]);
    expect(result.links.map((l) => l.recipientId)).toEqual([RECIP_1]);
    expect(sent.map((e) => e.to)).toEqual(['ada@example.org']);
    expect(tracker.minted.map((m) => m.params.resourceId)).toEqual([RECIP_1]);
    expect(storedRecipient(db, RECIP_2)).toMatchObject({ Status: 'Revoked', InviteToken: null, MagicLinkInviteID: null });
  });

  it('a revoke that runs while a mint holds the row waits, and the row ends Revoked with no token', async () => {
    recordingSender();
    const db = world({ recipients: [recipientRow({ ID: RECIP_1, Email: 'ada@example.org' })] });
    const revoker = db.forkConnection();
    let revoke: Promise<unknown> | undefined;
    db.hooks.afterLoad = async (entityName) => {
      if (entityName !== FORMS_ENTITY.DistributionRecipient || revoke) return;
      // The send has loaded the row inside its transaction; staff revoke it now from another connection.
      const waiting = db.locks.whenWaiting();
      revoke = FormDistributionEngine.Instance.RevokeRecipient({ recipientId: RECIP_1 }, revoker.provider, AUTHOR);
      await Promise.race([waiting, revoke.then(() => undefined)]);
    };

    await FormDistributionEngine.Instance.SendInvitations({ distributionId: DIST_ID }, db.provider, AUTHOR);
    await revoke;

    expect(tracker.minted).toHaveLength(1);
    expect(tracker.revoked).toEqual([{ inviteId: tracker.minted[0].inviteId, resourceId: RECIP_1 }]);
    expect(storedRecipient(db, RECIP_1)).toMatchObject({ Status: 'Revoked', InviteToken: null, MagicLinkInviteID: null });
  });

  it('revoke and reissue take the recipient row lock inside their transaction before anything else', async () => {
    const db = world({
      recipients: [
        recipientRow({ ID: RECIP_1, Email: 'ada@example.org', Status: 'Invited', MagicLinkInviteID: '40000000-0000-4000-8000-000000000099', InviteToken: 'tok-old' }),
        recipientRow({ ID: RECIP_2, Email: 'grace@example.org', Status: 'Invited', MagicLinkInviteID: '40000000-0000-4000-8000-000000000098', InviteToken: 'tok-old-2' }),
      ],
    });

    await FormDistributionEngine.Instance.ReissueRecipientLink({ recipientId: RECIP_1 }, db.provider, AUTHOR);
    await FormDistributionEngine.Instance.RevokeRecipient({ recipientId: RECIP_2 }, db.provider, AUTHOR);

    const locks = db.statements.filter((s) => /spFormDistributionRecipientLockRow/.test(s.sql));
    expect(locks.map((s) => s.sql)).toEqual([
      `EXEC [__mj_BizAppsForms].[spFormDistributionRecipientLockRow] @ID = '${RECIP_1}'`,
      `EXEC [__mj_BizAppsForms].[spFormDistributionRecipientLockRow] @ID = '${RECIP_2}'`,
    ]);
    expect(locks.every((s) => s.inTransaction)).toBe(true);
  });

  it('a row whose claim was taken over by a later claim is skipped', async () => {
    const db = world({
      recipients: [
        recipientRow({ ID: RECIP_1, Email: 'ada@example.org' }),
        recipientRow({ ID: RECIP_2, Email: 'grace@example.org' }),
      ],
    });
    const takeover = new Date(Date.now() + 601_000);
    // While RECIP_1 is being sent, another SendInvitations re-claims RECIP_2 (its lease ran out).
    const sent = recordingSender((email) => {
      if (email.to === 'ada@example.org') storedRecipient(db, RECIP_2).InviteClaimedAt = takeover;
      return { delivered: true, detail: 'sent' };
    });

    const result = await FormDistributionEngine.Instance.SendInvitations({ distributionId: DIST_ID }, db.provider, AUTHOR);

    expect(result.sent).toBe(1);
    expect(result.links.map((l) => l.recipientId)).toEqual([RECIP_1]);
    expect(sent.map((e) => e.to)).toEqual(['ada@example.org']);
    expect(tracker.minted.map((m) => m.params.resourceId)).toEqual([RECIP_1]);
    expect(storedRecipient(db, RECIP_2)).toMatchObject({ InviteToken: null, InviteClaimedAt: takeover });
  });

  it('a settle after a takeover leaves the new claim\'s stamp in place', async () => {
    const db = world({ recipients: [recipientRow({ ID: RECIP_1, Email: 'ada@example.org' })] });
    const takeover = new Date(Date.now() + 601_000);
    recordingSender(() => {
      storedRecipient(db, RECIP_1).InviteClaimedAt = takeover;
      return { delivered: false, detail: 'SMTP 421 try later' };
    });

    const result = await FormDistributionEngine.Instance.SendInvitations({ distributionId: DIST_ID }, db.provider, AUTHOR);

    expect(result.failed).toEqual([{ recipientId: RECIP_1, email: 'ada@example.org', error: 'SMTP 421 try later' }]);
    expect(storedRecipient(db, RECIP_1)).toMatchObject({ InviteClaimedAt: takeover, LastSendError: null });
  });

  it('the lease is renewed per row before sending', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    try {
      const start = new Date('2026-12-03T10:00:00.000Z');
      vi.setSystemTime(start);
      const db = world({ recipients: [recipientRow({ ID: RECIP_1, Email: 'ada@example.org' })] });
      // Eight minutes pass between the batch's claim and this row's turn.
      db.hooks.afterLoad = async () => {
        vi.setSystemTime(new Date(start.getTime() + 8 * 60_000));
      };
      const leaseAtSend: unknown[] = [];
      recordingSender(() => {
        leaseAtSend.push(storedRecipient(db, RECIP_1).InviteClaimedAt);
        return { delivered: true, detail: 'sent' };
      });

      await FormDistributionEngine.Instance.SendInvitations({ distributionId: DIST_ID }, db.provider, AUTHOR);

      expect(leaseAtSend).toHaveLength(1);
      expect((leaseAtSend[0] as Date).getTime()).toBe(start.getTime() + 8 * 60_000);
      expect(storedRecipient(db, RECIP_1).InviteClaimedAt).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('reminder sends report failures honestly and give back the slot', () => {
  const fourDaysAgo = (): Date => new Date(Date.now() - 4 * 86_400_000);

  function reminderWorld(extra: Partial<FakeRow> = {}) {
    const invitedAt = fourDaysAgo();
    return world({
      distribution: emailDist({ ReminderIntervalDays: 3, MaxReminders: 3 }),
      recipients: [
        recipientRow({
          ID: RECIP_1,
          Email: 'ada@example.org',
          Status: 'Invited',
          MagicLinkInviteID: '40000000-0000-4000-8000-000000000077',
          InviteToken: 'tok-1',
          InvitedAt: invitedAt,
          LastReminderAt: null,
          ReminderCount: 0,
          ...extra,
        }),
      ],
    });
  }

  it('a reminder whose delivery fails is reported failed and gives back its slot', async () => {
    const previous = new Date(Date.now() - 5 * 86_400_000);
    const db = reminderWorld({ LastReminderAt: previous, ReminderCount: 1 });
    recordingSender(() => ({ delivered: false, detail: 'SMTP 451 provider down' }));

    const result = await FormDistributionEngine.Instance.SendReminders({ distributionId: DIST_ID }, db.provider, AUTHOR);

    expect(result).toEqual({
      sent: 0,
      linkOnly: 0,
      failed: [{ recipientId: RECIP_1, email: 'ada@example.org', error: 'SMTP 451 provider down' }],
    });
    const row = storedRecipient(db, RECIP_1);
    expect(row.ReminderCount).toBe(1);
    expect((row.LastReminderAt as Date).getTime()).toBe(previous.getTime());
  });

  it('a failed reminder does not set LastSendError', async () => {
    const db = reminderWorld();
    recordingSender(() => ({ delivered: false, detail: 'SMTP 451 provider down' }));

    await FormDistributionEngine.Instance.SendReminders({ distributionId: DIST_ID }, db.provider, AUTHOR);

    expect(storedRecipient(db, RECIP_1)).toMatchObject({ LastSendError: null, ReminderCount: 0, LastReminderAt: null });
  });

  it('a reminder whose row throws gives back its slot', async () => {
    const db = reminderWorld();
    const sent = recordingSender();
    let thrown = false;
    db.hooks.afterLoad = async (entityName) => {
      if (entityName === FORMS_ENTITY.DistributionRecipient && !thrown) {
        thrown = true;
        throw new Error('deadlock victim');
      }
    };

    const result = await FormDistributionEngine.Instance.SendReminders({ distributionId: DIST_ID }, db.provider, AUTHOR);

    expect(result.failed).toEqual([{ recipientId: RECIP_1, email: '', error: 'deadlock victim' }]);
    expect(sent).toEqual([]);
    expect(storedRecipient(db, RECIP_1)).toMatchObject({ ReminderCount: 0, LastReminderAt: null, LastSendError: null });
  });

  it('a refund does not overwrite a newer reminder stamp', async () => {
    const db = reminderWorld();
    const newer = new Date(Date.now() + 3 * 86_400_000);
    recordingSender(() => {
      Object.assign(storedRecipient(db, RECIP_1), { LastReminderAt: newer, ReminderCount: 2 });
      return { delivered: false, detail: 'SMTP 451 provider down' };
    });

    const result = await FormDistributionEngine.Instance.SendReminders({ distributionId: DIST_ID }, db.provider, AUTHOR);

    expect(result.failed).toHaveLength(1);
    expect(storedRecipient(db, RECIP_1)).toMatchObject({ LastReminderAt: newer, ReminderCount: 2 });
  });

  it('a recipient revoked after the reminder claim is skipped and gets its slot back', async () => {
    const db = reminderWorld();
    const sent = recordingSender();
    // Revoked between the claim and the row's own transaction: the claim returns, then staff revoke.
    const execute = db.provider.ExecuteSQL.bind(db.provider);
    db.provider.ExecuteSQL = async <T>(sql: string, ...rest: Parameters<typeof execute> extends [string, ...infer R] ? R : never): Promise<T[]> => {
      const rows = await execute<T>(sql, ...rest);
      if (/spClaimRecipientsForSend/.test(sql)) {
        Object.assign(storedRecipient(db, RECIP_1), { Status: 'Revoked', InviteToken: null, MagicLinkInviteID: null });
      }
      return rows;
    };

    const result = await FormDistributionEngine.Instance.SendReminders({ distributionId: DIST_ID }, db.provider, AUTHOR);

    expect(result).toEqual({ sent: 0, linkOnly: 0, failed: [] });
    expect(sent).toEqual([]);
    expect(storedRecipient(db, RECIP_1)).toMatchObject({ Status: 'Revoked', ReminderCount: 0, LastReminderAt: null });
  });
});

describe('code review r1: send paths fail closed and never mis-report a delivered invitation', () => {
  it('SendInvitations and SendReminders refuse on a provider without entity transactions (the row lock would not hold)', async () => {
    const sent = recordingSender();
    const db = world({
      noTransactions: true,
      recipients: [recipientRow({ ID: RECIP_1, Email: 'ada@example.org' })],
    });

    await expect(FormDistributionEngine.Instance.SendInvitations({ distributionId: DIST_ID }, db.provider, AUTHOR)).rejects.toThrow(/transaction/i);
    await expect(FormDistributionEngine.Instance.SendReminders({ distributionId: DIST_ID }, db.provider, AUTHOR)).rejects.toThrow(/transaction/i);
    expect(sent).toEqual([]);
    expect(tracker.minted).toEqual([]);
  });

  it('a settle that fails after the invitation was delivered is counted as sent, not failed', async () => {
    const sent = recordingSender();
    const db = world({ recipients: [recipientRow({ ID: RECIP_1, Email: 'ada@example.org' })] });
    let loads = 0;
    db.hooks.afterLoad = async (entityName, id) => {
      if (entityName === FORMS_ENTITY.DistributionRecipient && id === RECIP_1) {
        loads += 1;
        if (loads === 2) {
          throw new Error('connection reset while settling');
        }
      }
    };

    const result = await FormDistributionEngine.Instance.SendInvitations({ distributionId: DIST_ID }, db.provider, AUTHOR);

    expect(sent.map((e) => e.to)).toEqual(['ada@example.org']);
    expect(result.sent).toBe(1);
    expect(result.failed).toEqual([]);
    expect(result.links.map((l) => l.recipientId)).toEqual([RECIP_1]);
  });

  it('revoking a recipient clears its invite claim, so a late settle writes nothing onto the Revoked row', async () => {
    const db = world({
      recipients: [
        recipientRow({ ID: RECIP_1, Email: 'ada@example.org', Status: 'Invited', InviteToken: 'tok-1', MagicLinkInviteID: null, InviteClaimedAt: new Date() }),
      ],
    });

    await FormDistributionEngine.Instance.RevokeRecipient({ recipientId: RECIP_1 }, db.provider, AUTHOR);

    expect(storedRecipient(db, RECIP_1)).toMatchObject({ Status: 'Revoked', InviteToken: null, InviteClaimedAt: null });
  });
});
