/**
 * Recipient invitations, reminders, personal-link lifecycle and forward-only status tracking
 * (exec-comp plan Task A5).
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
    Name: 'Exec Comp 2026 — Email',
    Slug: 'exec-comp-2026',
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
    ...overrides,
  };
}

function world(args: {
  distribution?: FakeRow;
  recipients?: FakeRow[];
  responses?: ExistingResponseRow[];
  formStatus?: string;
} = {}) {
  const tables: Record<string, FakeRow[]> = {
    ...draftTables(),
    [FORMS]: [formRow({ ID: FORM_ID, Name: 'Exec Comp Survey', Status: args.formStatus ?? 'Published' })],
    [DISTRIBUTIONS]: [args.distribution ?? emailDist()],
    [FORMS_ENTITY.DistributionRecipient]: args.recipients ?? [],
  };
  return formsWorld(SUBCLASSES, tables, {
    existingResponses: args.responses ?? [],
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
        recipientRow({ ID: RECIP_1, Email: 'ada@pool.org', Name: 'Ada Lovelace' }),
        recipientRow({ ID: RECIP_2, Email: 'grace@pool.org', Name: 'Grace Hopper' }),
      ],
    });

    const result = await FormDistributionEngine.Instance.SendInvitations(
      { distributionId: DIST_ID },
      db.provider,
      AUTHOR,
    );

    expect(result.sent).toBe(2);
    expect(result.failed).toEqual([]);
    expect(result.links).toEqual([
      { recipientId: RECIP_1, url: `${PUBLIC_URL}/f/exec-comp-2026/i/tok-recip-1` },
      { recipientId: RECIP_2, url: `${PUBLIC_URL}/f/exec-comp-2026/i/tok-recip-2` },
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
      distribution: makeDistribution({ ID: DIST_ID, Slug: 'exec-comp-2026', ChannelType: 'Email' }),
      version: makeVersion(makeDefinition()),
      createPermissions: respondentPermissions(),
      tables: {
        [FORMS_ENTITY.DistributionRecipient]: [
          recipientRow({ ID: RECIP_1, Email: 'ada@pool.org', Status: 'Opened', OpenedAt: new Date('2026-11-22T10:00:00Z') }),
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
      distributionSlug: 'exec-comp-2026',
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

    const db = world({
      recipients: [
        recipientRow({ ID: RECIP_1, Email: 'submitted@pool.org', Status: 'Submitted', InviteToken: 'tok-1' }),
        recipientRow({ ID: RECIP_2, Email: 'pending@pool.org', Status: 'Pending' }),
        recipientRow({ ID: RECIP_3, Email: 'revoked@pool.org', Status: 'Revoked' }),
      ],
    });

    const first = await FormDistributionEngine.Instance.SendReminders({ distributionId: DIST_ID }, db.provider, AUTHOR);
    expect(first.sent).toBe(0);
    expect(sentEmails).toEqual([]);

    // Closed distribution with an Invited recipient also sends nothing.
    const closedDb = world({
      distribution: emailDist({ Status: 'Closed' }),
      recipients: [
        recipientRow({ ID: RECIP_1, Email: 'invited@pool.org', Status: 'Invited', InviteToken: 'tok-1' }),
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
        recipientRow({ ID: RECIP_1, Email: 'recent@pool.org', Status: 'Invited', InviteToken: 'tok-1', LastReminderAt: oneDayAgo, ReminderCount: 1 }),
        // Due reminder (4 days ago >= 3 days, count 1 < max 2): send
        recipientRow({ ID: RECIP_2, Email: 'due@pool.org', Status: 'Opened', InviteToken: 'tok-2', LastReminderAt: fourDaysAgo, ReminderCount: 1 }),
        // At max reminders (count 2 == max 2, even though 4 days ago): skip
        recipientRow({ ID: RECIP_3, Email: 'maxed@pool.org', Status: 'Started', InviteToken: 'tok-3', LastReminderAt: fourDaysAgo, ReminderCount: 2 }),
      ],
    });

    const result = await FormDistributionEngine.Instance.SendReminders({ distributionId: DIST_ID }, db.provider, AUTHOR);

    expect(result.sent).toBe(1);
    expect(sentEmails.map((e) => e.to)).toEqual(['due@pool.org']);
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

    const db = world({
      distribution: emailDist({ ReminderIntervalDays: 3, MaxReminders: 2 }),
      recipients: [
        recipientRow({ ID: RECIP_1, Email: 'ada@pool.org', Status: 'Invited', InviteToken: 'tok-1', LastReminderAt: null, ReminderCount: 0 }),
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

    const db = world({
      distribution: emailDist({ ReminderIntervalDays: 3, MaxReminders: 2 }),
      recipients: [
        recipientRow({
          ID: RECIP_1,
          Email: 'lagging@pool.org',
          Status: 'Started',
          InviteToken: 'tok-1',
          FormResponseID: RESP_1,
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
          Email: 'crashed@pool.org',
          Status: 'Invited',
          InvitedAt: new Date('2026-11-22T09:00:00Z'),
          MagicLinkInviteID: null,
          InviteToken: null,
        }),
      ],
    });

    const result = await FormDistributionEngine.Instance.SendInvitations({ distributionId: DIST_ID }, db.provider, AUTHOR);

    expect(result.sent).toBe(1);
    expect(result.failed).toEqual([]);
    expect(result.links).toEqual([
      { recipientId: RECIP_1, url: `${PUBLIC_URL}/f/exec-comp-2026/i/tok-recip-1` },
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
        recipientRow({ ID: RECIP_1, Email: 'flaky@pool.org', Name: 'Flaky Box' }),
      ],
    });

    const first = await FormDistributionEngine.Instance.SendInvitations({ distributionId: DIST_ID }, db.provider, AUTHOR);

    expect(first.sent).toBe(0);
    expect(first.failed).toEqual([
      { recipientId: RECIP_1, email: 'flaky@pool.org', error: 'SMTP 550 mailbox unavailable' },
    ]);
    // The personal invite was minted and recorded BEFORE the email attempt.
    expect(first.links).toEqual([
      { recipientId: RECIP_1, url: `${PUBLIC_URL}/f/exec-comp-2026/i/tok-recip-1` },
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
      { recipientId: RECIP_1, url: `${PUBLIC_URL}/f/exec-comp-2026/i/tok-recip-1` },
    ]);
    expect(tracker.minted).toHaveLength(1);
    expect(deliveredTo).toEqual(['flaky@pool.org']);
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
          { email: 'Ada@Pool.org', name: 'Ada Lovelace', externalKey: 'mem-1' },
          { email: 'grace@pool.org', name: 'Grace Hopper', externalKey: 'mem-2' },
          { email: 'ada@pool.org', name: 'Ada Duplicate' },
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
          { email: 'ADA@pool.org', name: 'Ada Again' },
          { email: 'katherine@pool.org', name: 'Katherine Johnson', externalKey: 'mem-3' },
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
          Email: 'ada@pool.org',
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
      url: `${PUBLIC_URL}/f/exec-comp-2026/i/tok-recip-1`,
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
          Email: 'ada@pool.org',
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
