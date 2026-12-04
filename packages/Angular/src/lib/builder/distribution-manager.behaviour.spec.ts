/**
 * `DistributionManagerComponent` exercised as a class.
 *
 * It uses field `inject()`, which needs an injection context — not a TestBed. Angular's own
 * `runInInjectionContext` over an `Injector.create(...)` of stub providers is enough, and was
 * verified by spike in this node environment. Every provider is a narrow fake: the service
 * records calls and returns what the test says; the sanitizer passes strings through; the
 * change detector is inert.
 */
import '@angular/compiler';
import { ChangeDetectorRef, Injector, runInInjectionContext } from '@angular/core';
import { DomSanitizer } from '@angular/platform-browser';
import { afterEach, describe, it, expect, vi } from 'vitest';
import type {
  mjBizAppsFormsFormDistributionEntity,
  mjBizAppsFormsFormDistributionEntityType,
} from '@mj-biz-apps/forms-entities';
import { DistributionManagerComponent } from './distribution-manager.component';
import { DistributionService, type MutationOutcome } from './distribution.service';
import type { ClaimsResult, ShareLinkClaim } from './distribution-claims';

/**
 * The part of a link the component reads.
 *
 * PICKED from the generated entity type, never re-declared. A hand-copied version of this carried a
 * `'Paused'` status the column's CHECK constraint does not allow — an impossible state the tests
 * could have been written against — and would have kept compiling after CodeGen widened or
 * narrowed the real union.
 */
type LinkShape = Pick<
  mjBizAppsFormsFormDistributionEntityType,
  | 'ID'
  | 'Name'
  | 'Slug'
  | 'ChannelType'
  | 'Status'
  | 'IsActive'
  | 'PublicLinkToken'
  | 'MagicLinkInviteID'
  | 'OpenAt'
  | 'CloseAt'
  | 'MaxResponses'
  | 'ResponseCount'
  | 'ReminderIntervalDays'
  | 'MaxReminders'
>;

function link(overrides: Partial<LinkShape> = {}): mjBizAppsFormsFormDistributionEntity {
  const base: LinkShape = {
    ID: 'dist-1',
    Name: 'Summer survey',
    Slug: 'summer-survey',
    ChannelType: 'PublicLink',
    Status: 'Active',
    IsActive: true,
    PublicLinkToken: 'mj_ml_live',
    MagicLinkInviteID: 'invite-live',
    OpenAt: null,
    CloseAt: null,
    MaxResponses: null,
    ResponseCount: 0,
    ReminderIntervalDays: null,
    MaxReminders: 0,
    ...overrides,
  };
  return base as unknown as mjBizAppsFormsFormDistributionEntity;
}

type ServiceSurface = Pick<
  DistributionService,
  'list' | 'claims' | 'open' | 'close' | 'issueLink' | 'reissueLink' | 'setSchedule' | 'setMaxResponses'
>;

/**
 * A service double that records which method ran and serves a scripted sequence of list() results.
 * `initial` is what the component starts with; `reloads` is what each subsequent `list()` returns,
 * the last entry repeating — so a test can make the re-read disagree with the seed.
 */
interface ServiceDouble {
  calls: string[];
  /** Form ids `claims()` was asked about; kept apart so the mutation call orders stay exact. */
  claimAsks: string[];
  initial: mjBizAppsFormsFormDistributionEntity[];
  reloads: mjBizAppsFormsFormDistributionEntity[][];
  /** What `claims()` answers; swap it to script a slow, failing or reordered check. */
  claimsImpl: (formId: string) => Promise<ClaimsResult>;
  service: ServiceSurface;
}

function serviceDouble(
  initial: mjBizAppsFormsFormDistributionEntity[],
  outcome: MutationOutcome = { ok: true },
): ServiceDouble {
  const calls: string[] = [];
  const claimAsks: string[] = [];
  const listResults: mjBizAppsFormsFormDistributionEntity[][] = [initial];
  const record = (name: string) => async () => {
    calls.push(name);
    return outcome;
  };
  const double: ServiceDouble = {
    calls,
    claimAsks,
    initial,
    reloads: listResults,
    claimsImpl: async () => ({ ok: true, claims: [], failures: [] }),
    service: {
      claims: (formId: string) => {
        claimAsks.push(formId);
        return double.claimsImpl(formId);
      },
      list: async () => {
        calls.push('list');
        const nth = calls.filter((c) => c === 'list').length - 1;
        return { ok: true, items: listResults[Math.min(nth, listResults.length - 1)] };
      },
      open: record('open'),
      close: record('close'),
      issueLink: record('issueLink'),
      reissueLink: record('reissueLink'),
      setSchedule: record('setSchedule'),
      setMaxResponses: record('setMaxResponses'),
    },
  };
  return double;
}

/** The protected surface a test drives. Kept to the members these tests touch. */
interface Driver {
  links: mjBizAppsFormsFormDistributionEntity[];
  selectedId: string | null;
  busy: boolean;
  actionError: string | null;
  loadError: string | null;
  claimCheckNote: string | null;
  claimsPending: boolean;
  formId: string;
  reload(quiet?: boolean): Promise<void>;
  ngOnInit(): Promise<void>;
  claimsFor(link: mjBizAppsFormsFormDistributionEntity): readonly ShareLinkClaim[];
  copied: string | null;
  consumerCopyTarget(appName: string): string;
  copy(target: string, text: string): Promise<void>;
  applyFix(): Promise<void>;
  toggleOpen(): Promise<void>;
}

function construct(double: ServiceDouble): Driver {
  const injector = Injector.create({
    providers: [
      { provide: DistributionService, useValue: double.service },
      {
        provide: DomSanitizer,
        useValue: { bypassSecurityTrustUrl: (v: string) => v, bypassSecurityTrustHtml: (v: string) => v },
      },
      { provide: ChangeDetectorRef, useValue: { markForCheck: () => undefined, detectChanges: () => undefined } },
    ],
  });
  const c = runInInjectionContext(injector, () => new DistributionManagerComponent());
  const d = c as unknown as Driver;
  d.formId = 'form-1';
  d.links = double.initial;
  d.selectedId = d.links[0]?.ID ?? null;
  return d;
}

describe('DistributionManagerComponent — the fix button', () => {
  it("'paused' calls open, and re-reads the record afterwards", async () => {
    const double = serviceDouble([
      link({ Status: 'Closed', IsActive: false, PublicLinkToken: null, MagicLinkInviteID: null }),
    ]);
    const d = construct(double);
    await d.applyFix();
    expect(double.calls).toEqual(['open', 'list']);
  });

  it("'pending' calls issueLink, and re-reads the record afterwards", async () => {
    const double = serviceDouble([link({ PublicLinkToken: null, MagicLinkInviteID: null })]);
    const d = construct(double);
    await d.applyFix();
    expect(double.calls).toEqual(['issueLink', 'list']);
  });
});

describe('DistributionManagerComponent — a real save error is not overwritten with a diagnosis', () => {
  it('keeps the save error when issuing fails, instead of claiming magic links are switched off', async () => {
    // The save was refused — a slug conflict, say. The re-read still shows no token, and the
    // "still unissued" warning used to replace the real reason with "Public links are not
    // switched on for this server", sending the author to audit config that is correct.
    const unissued = link({ PublicLinkToken: null, MagicLinkInviteID: null });
    const double = serviceDouble([unissued], { ok: false, error: 'Could not issue a link. Slug already in use.' });
    const d = construct(double);
    await d.applyFix();
    expect(d.actionError).toBe('Could not issue a link. Slug already in use.');
    expect(d.actionError).not.toMatch(/not switched on/);
  });

  it('keeps the save error when closing fails, instead of claiming the withdrawal is unconfirmed', async () => {
    // Reachable only when the re-read disagrees with the refused save — another tab paused the
    // link between the two round-trips, so the reload shows paused-with-token while actionError
    // holds the real refusal. Rare, but the guard is the same one, and it must not be the one
    // helper left able to overwrite a real error.
    const live = link();
    const double = serviceDouble([live], { ok: false, error: 'Could not pause this share link. Row locked.' });
    double.reloads[0] = [link({ Status: 'Closed', IsActive: false, PublicLinkToken: 'mj_ml_live' })];
    const d = construct(double);
    await d.toggleOpen();
    expect(d.actionError).toBe('Could not pause this share link. Row locked.');
  });

  it('still warns when the save SUCCEEDED but the token did not arrive', async () => {
    // The guard must not become silence: with no save error, the diagnosis is still owed.
    const unissued = link({ PublicLinkToken: null, MagicLinkInviteID: null });
    const double = serviceDouble([unissued]);
    const d = construct(double);
    await d.applyFix();
    expect(d.actionError).toMatch(/not switched on/);
  });
});

const theClaim: ShareLinkClaim = {
  appName: 'Caliber',
  slug: 'summer-survey',
  ownerLabel: 'Intake step',
  respondentUrl: 'https://caliber.example/intake',
};

/** Let the fire-and-forget claims check settle. */
const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

describe('DistributionManagerComponent — share-link claims', () => {
  it('asks for the claims of this form after loading its links', async () => {
    const double = serviceDouble([link()]);
    const d = construct(double);
    await d.ngOnInit();
    await flush();
    expect(double.claimAsks).toEqual(['form-1']);
  });

  it('returns the claim for a claimed slug and nothing for the others', async () => {
    const double = serviceDouble([link(), link({ ID: 'dist-2', Slug: 'other' })]);
    double.claimsImpl = async () => ({ ok: true, claims: [theClaim], failures: [] });
    const d = construct(double);
    await d.reload();
    await flush();
    expect(d.claimsFor(double.initial[0])).toEqual([theClaim]);
    expect(d.claimsFor(double.initial[1])).toEqual([]);
  });

  it('hands every unclaimed link the same empty array, so change detection sees no new value', async () => {
    const double = serviceDouble([link(), link({ ID: 'dist-2', Slug: 'other' })]);
    const d = construct(double);
    await d.reload();
    await flush();
    expect(d.claimsFor(double.initial[0])).toBe(d.claimsFor(double.initial[1]));
  });

  it('reports a failed check in claimCheckNote and leaves the links rendered', async () => {
    const double = serviceDouble([link()]);
    double.claimsImpl = async () => ({ ok: false, error: 'boom' });
    const d = construct(double);
    await d.reload();
    await flush();
    expect(d.claimCheckNote).toContain('boom');
    expect(d.links).toHaveLength(1);
    expect(d.claimsFor(double.initial[0])).toEqual([]);
  });

  it('never turns a claims failure into a links load error', async () => {
    const double = serviceDouble([link()]);
    double.claimsImpl = async () => ({ ok: false, error: 'boom' });
    const d = construct(double);
    await d.reload();
    await flush();
    expect(d.loadError).toBeNull();
  });

  // #297 review F2: before the answer arrives, "no claims yet" must not read as "nobody claims this".
  it('is pending while the claims answer is outstanding, and not after it arrives', async () => {
    const double = serviceDouble([link()]);
    let answer: (r: ClaimsResult) => void = () => undefined;
    double.claimsImpl = () => new Promise<ClaimsResult>((resolve) => (answer = resolve));
    const d = construct(double);
    await d.reload();
    expect(d.claimsPending).toBe(true);
    answer({ ok: true, claims: [theClaim], failures: [] });
    await flush();
    expect(d.claimsPending).toBe(false);
  });

  it('stays pending when only a superseded check answers', async () => {
    const double = serviceDouble([link()]);
    const resolvers: Array<(r: ClaimsResult) => void> = [];
    double.claimsImpl = () => new Promise<ClaimsResult>((resolve) => resolvers.push(resolve));
    const d = construct(double);
    await d.reload();
    await d.reload(true);
    resolvers[0]({ ok: true, claims: [], failures: [] });
    await flush();
    expect(d.claimsPending).toBe(true);
  });

  it('ignores a claims answer that arrives after a newer reload', async () => {
    const double = serviceDouble([link()]);
    const resolvers: Array<(r: ClaimsResult) => void> = [];
    double.claimsImpl = () => new Promise<ClaimsResult>((resolve) => resolvers.push(resolve));
    const d = construct(double);
    await d.reload();
    await d.reload(true);
    expect(resolvers).toHaveLength(2);
    resolvers[1]({ ok: true, claims: [], failures: [] });
    await flush();
    resolvers[0]({ ok: true, claims: [theClaim], failures: [] });
    await flush();
    expect(d.claimsFor(double.initial[0])).toEqual([]);
  });
});

describe('DistributionManagerComponent: copying another app\'s link', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it('confirms only the app whose link was copied', async () => {
    vi.useFakeTimers();
    const writeText = vi.fn(async () => undefined);
    vi.stubGlobal('navigator', { clipboard: { writeText } });
    const d = construct(serviceDouble([link()]));
    await d.copy(d.consumerCopyTarget('App A'), 'https://a.example/x');
    expect(writeText).toHaveBeenCalledWith('https://a.example/x');
    expect(d.copied).toBe(d.consumerCopyTarget('App A'));
    expect(d.copied === d.consumerCopyTarget('App A')).toBe(true);
    expect(d.copied === d.consumerCopyTarget('App B')).toBe(false);
  });
});

describe('DistributionManagerComponent — personal-invitation (Email) distributions', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it('can create a personal-invitation distribution', async () => {
    const emailDist = link({
      ID: 'dist-email-1',
      Name: 'Personal invitations',
      Slug: 'personal-invitations',
      ChannelType: 'Email',
      PublicLinkToken: null,
      MagicLinkInviteID: null,
    });
    const double = serviceDouble([]);
    double.reloads.push([emailDist]);
    const createCalls: unknown[] = [];
    (double.service as unknown as Record<string, unknown>).create = async (input: unknown) => {
      createCalls.push(input);
      return { ok: true, distributionId: 'dist-email-1', respondentUrl: null };
    };
    (double.service as unknown as Record<string, unknown>).listRecipients = async () => ({
      ok: true,
      items: [],
    });

    const d = construct(double) as Driver & {
      view: string;
      create(channelType?: 'PublicLink' | 'Email'): Promise<void>;
    };
    await d.create('Email');

    expect(createCalls).toEqual([
      expect.objectContaining({
        formId: 'form-1',
        channelType: 'Email',
      }),
    ]);
    expect(d.selectedId).toBe('dist-email-1');
    expect(d.view).toBe('recipients');
  });

  it('Email distribution shows recipients with status counts', async () => {
    const emailDist = link({
      ID: 'dist-email-1',
      Name: 'Member invitations',
      Slug: 'member-invitations',
      ChannelType: 'Email',
      PublicLinkToken: null,
      MagicLinkInviteID: null,
    });
    const recipients = [
      { ID: 'rec-1', FormDistributionID: 'dist-email-1', Email: 'a@example.org', Name: 'Alice', Status: 'Pending', InviteToken: null, ReminderCount: 0, LastSendError: null },
      { ID: 'rec-2', FormDistributionID: 'dist-email-1', Email: 'b@example.org', Name: 'Bob', Status: 'Invited', InviteToken: 'tok-b', ReminderCount: 0, LastSendError: null },
      { ID: 'rec-3', FormDistributionID: 'dist-email-1', Email: 'c@example.org', Name: 'Carol', Status: 'Opened', InviteToken: 'tok-c', ReminderCount: 1, LastSendError: null },
      { ID: 'rec-4', FormDistributionID: 'dist-email-1', Email: 'd@example.org', Name: 'Dan', Status: 'Started', InviteToken: 'tok-d', ReminderCount: 1, LastSendError: null },
      { ID: 'rec-5', FormDistributionID: 'dist-email-1', Email: 'e@example.org', Name: 'Erin', Status: 'Submitted', InviteToken: 'tok-e', ReminderCount: 0, LastSendError: null },
      { ID: 'rec-6', FormDistributionID: 'dist-email-1', Email: 'f@example.org', Name: 'Frank', Status: 'Revoked', InviteToken: null, ReminderCount: 0, LastSendError: null },
    ];
    const double = serviceDouble([emailDist]);
    (double.service as unknown as Record<string, unknown>).listRecipients = async () => ({
      ok: true,
      items: recipients,
    });

    const d = construct(double) as Driver & {
      view: string;
      recipients: unknown[];
      recipientStatusCounts: Record<string, number>;
    };
    await d.reload();

    expect(d.view).toBe('recipients');
    expect(d.recipients).toHaveLength(6);
    expect(d.recipientStatusCounts).toEqual({
      total: 6,
      Pending: 1,
      Invited: 1,
      Opened: 1,
      Started: 1,
      Submitted: 1,
      Bounced: 0,
      Declined: 0,
      Revoked: 1,
    });
  });

  it('adds a recipient, sends invitations and reminders, updates reminder settings, and copies/reissues/revokes personal links', async () => {
    vi.useFakeTimers();
    const writeText = vi.fn(async () => undefined);
    vi.stubGlobal('navigator', { clipboard: { writeText } });

    const emailDist = link({
      ID: 'dist-email-1',
      Name: 'Member invitations',
      Slug: 'member-invitations',
      ChannelType: 'Email',
      PublicLinkToken: null,
      MagicLinkInviteID: null,
    });
    const rec1 = {
      ID: 'rec-1',
      FormDistributionID: 'dist-email-1',
      Email: 'respondent@example.org',
      Name: 'Ada Respondent',
      Status: 'Invited',
      InviteToken: 'tok-initial',
      ReminderCount: 0,
      LastSendError: null,
    };
    const double = serviceDouble([emailDist]);
    const ops: Array<{ op: string; args: unknown[] }> = [];
    const svc = double.service as unknown as Record<string, unknown>;
    svc.listRecipients = async () => ({ ok: true, items: [rec1] });
    svc.addRecipients = async (...args: unknown[]) => {
      ops.push({ op: 'addRecipients', args });
      return { ok: true, added: 1, skipped: 0 };
    };
    svc.sendInvitations = async (...args: unknown[]) => {
      ops.push({ op: 'sendInvitations', args });
      return {
        ok: true,
        sent: 0,
        linkOnly: 1,
        failed: [],
        links: [{ RecipientID: 'rec-1', URL: 'https://forms.example/f/member-invitations/i/tok-initial' }],
      };
    };
    svc.sendReminders = async (...args: unknown[]) => {
      ops.push({ op: 'sendReminders', args });
      return { ok: true, sent: 1, linkOnly: 0 };
    };
    svc.setReminderSettings = async (...args: unknown[]) => {
      ops.push({ op: 'setReminderSettings', args });
      return { ok: true };
    };
    svc.reissueRecipientLink = async (...args: unknown[]) => {
      ops.push({ op: 'reissueRecipientLink', args });
      return { ok: true, recipientId: 'rec-1', url: 'https://forms.example/f/member-invitations/i/tok-rotated' };
    };
    svc.revokeRecipient = async (...args: unknown[]) => {
      ops.push({ op: 'revokeRecipient', args });
      return { ok: true };
    };
    svc.personalUrl = (_dist: unknown, token: string) =>
      `https://forms.example/f/member-invitations/i/${token}`;

    const d = construct(double) as Driver & {
      recipientNotice: string | null;
      actionError: string | null;
      recipientEmailDraft: string;
      recipientNameDraft: string;
      confirmingRecipientAction: { recipientId: string; kind: 'revoke' | 'reissue' } | null;
      addRecipient(): Promise<void>;
      sendInvitations(): Promise<void>;
      sendReminders(): Promise<void>;
      saveReminderSettings(interval: string, max: string): Promise<void>;
      copyRecipientLink(recipient: unknown): Promise<void>;
      reissueRecipient(recipient: unknown): void;
      confirmReissueRecipient(recipient: unknown): Promise<void>;
      revokeRecipient(recipient: unknown): void;
      confirmRevokeRecipient(recipient: unknown): Promise<void>;
      cancelRecipientAction(): void;
      stateOf(dist: mjBizAppsFormsFormDistributionEntity): { kind: string };
    };
    await d.reload();

    expect(d.stateOf(emailDist).kind).toBe('live');

    d.recipientEmailDraft = 'new@example.org';
    d.recipientNameDraft = 'New Member';
    await d.addRecipient();
    expect(d.recipientEmailDraft).toBe('');
    expect(d.recipientNameDraft).toBe('');

    await d.sendInvitations();
    expect(d.recipientNotice).toContain('personal link');
    expect(d.recipientNotice).toContain('email is not configured');
    await d.sendReminders();
    expect(d.recipientNotice).toBe('1 reminder sent.');
    svc.sendReminders = async () => ({ ok: true, sent: 1, linkOnly: 0, failed: 2 });
    await d.sendReminders();
    expect(d.recipientNotice).toBe('1 reminder sent.');
    expect(d.actionError).toBe('2 reminders could not be delivered; each keeps its reminder and is tried again on the next run.');
    svc.sendReminders = async (...args: unknown[]) => {
      ops.push({ op: 'sendReminders', args });
      return { ok: true, sent: 1, linkOnly: 0, failed: 0 };
    };
    await d.saveReminderSettings('7', '3');

    await d.copyRecipientLink(rec1);
    expect(writeText).toHaveBeenCalledWith('https://forms.example/f/member-invitations/i/tok-initial');

    d.reissueRecipient(rec1);
    expect(d.confirmingRecipientAction).toEqual({ recipientId: 'rec-1', kind: 'reissue' });
    await d.confirmReissueRecipient(rec1);
    expect(d.confirmingRecipientAction).toBeNull();
    await d.copyRecipientLink(rec1);
    expect(writeText).toHaveBeenLastCalledWith('https://forms.example/f/member-invitations/i/tok-rotated');

    d.revokeRecipient(rec1);
    expect(d.confirmingRecipientAction).toEqual({ recipientId: 'rec-1', kind: 'revoke' });
    await d.confirmRevokeRecipient(rec1);
    expect(d.confirmingRecipientAction).toBeNull();

    expect(ops.map((o) => o.op)).toEqual([
      'addRecipients',
      'sendInvitations',
      'sendReminders',
      'setReminderSettings',
      'reissueRecipientLink',
      'revokeRecipient',
    ]);

    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it('a slow recipients response for a previously selected distribution does not replace the current list', async () => {
    const distA = link({
      ID: 'dist-email-a',
      Name: 'Invite A',
      Slug: 'invite-a',
      ChannelType: 'Email',
      PublicLinkToken: null,
      MagicLinkInviteID: null,
    });
    const distB = link({
      ID: 'dist-email-b',
      Name: 'Invite B',
      Slug: 'invite-b',
      ChannelType: 'Email',
      PublicLinkToken: null,
      MagicLinkInviteID: null,
    });
    const recA = {
      ID: 'rec-a',
      FormDistributionID: 'dist-email-a',
      Email: 'a@example.org',
      Name: 'Alice',
      Status: 'Invited',
      InviteToken: 'tok-a',
      ReminderCount: 0,
      LastSendError: null,
    };
    const recB = {
      ID: 'rec-b',
      FormDistributionID: 'dist-email-b',
      Email: 'b@example.org',
      Name: 'Bob',
      Status: 'Invited',
      InviteToken: 'tok-b',
      ReminderCount: 0,
      LastSendError: null,
    };
    const resolvers = new Map<string, (res: { ok: true; items: unknown[] }) => void>();
    const double = serviceDouble([distA, distB]);
    (double.service as unknown as Record<string, unknown>).listRecipients = (distributionId: string) =>
      new Promise((resolve) => {
        resolvers.set(distributionId, resolve);
      });

    const d = construct(double) as Driver & {
      recipients: Array<{ ID: string }>;
      select(link: mjBizAppsFormsFormDistributionEntity): void;
    };
    d.select(distA);
    d.select(distB);

    resolvers.get('dist-email-b')!({ ok: true, items: [recB] });
    await flush();
    expect(d.recipients.map((r) => r.ID)).toEqual(['rec-b']);

    resolvers.get('dist-email-a')!({ ok: true, items: [recA] });
    await flush();
    expect(d.recipients.map((r) => r.ID)).toEqual(['rec-b']);
  });

  it("a slow response for A does not clear B's loading indicator", async () => {
    const distA = link({
      ID: 'dist-email-a',
      Name: 'Invite A',
      Slug: 'invite-a',
      ChannelType: 'Email',
      PublicLinkToken: null,
      MagicLinkInviteID: null,
    });
    const distB = link({
      ID: 'dist-email-b',
      Name: 'Invite B',
      Slug: 'invite-b',
      ChannelType: 'Email',
      PublicLinkToken: null,
      MagicLinkInviteID: null,
    });
    const recB = {
      ID: 'rec-b',
      FormDistributionID: 'dist-email-b',
      Email: 'b@example.org',
      Name: 'Bob',
      Status: 'Invited',
      InviteToken: 'tok-b',
      ReminderCount: 0,
      LastSendError: null,
    };
    const resolvers = new Map<string, (res: { ok: true; items: unknown[] }) => void>();
    const double = serviceDouble([distA, distB]);
    (double.service as unknown as Record<string, unknown>).listRecipients = (distributionId: string) =>
      new Promise((resolve) => {
        resolvers.set(distributionId, resolve);
      });

    const d = construct(double) as Driver & {
      recipients: Array<{ ID: string }>;
      recipientsLoading: boolean;
      select(link: mjBizAppsFormsFormDistributionEntity): void;
    };
    d.select(distA);
    expect(d.recipientsLoading).toBe(true);
    d.select(distB);
    expect(d.recipientsLoading).toBe(true);

    resolvers.get('dist-email-a')!({ ok: true, items: [] });
    await flush();
    expect(d.recipientsLoading).toBe(true);

    resolvers.get('dist-email-b')!({ ok: true, items: [recB] });
    await flush();
    expect(d.recipientsLoading).toBe(false);
    expect(d.recipients.map((r) => r.ID)).toEqual(['rec-b']);
  });

  it('Revoke asks for confirmation and does nothing on cancel', async () => {
    const emailDist = link({
      ID: 'dist-email-1',
      Name: 'Member invitations',
      Slug: 'member-invitations',
      ChannelType: 'Email',
      PublicLinkToken: null,
      MagicLinkInviteID: null,
    });
    const rec1 = {
      ID: 'rec-1',
      FormDistributionID: 'dist-email-1',
      Email: 'a@example.org',
      Name: 'Alice',
      Status: 'Invited',
      InviteToken: 'tok-a',
      ReminderCount: 0,
      LastSendError: null,
    };
    let revokeCalls = 0;
    const double = serviceDouble([emailDist]);
    const svc = double.service as unknown as Record<string, unknown>;
    svc.listRecipients = async () => ({ ok: true, items: [rec1] });
    svc.revokeRecipient = async () => {
      revokeCalls += 1;
      return { ok: true };
    };

    const d = construct(double) as Driver & {
      confirmingRecipientAction: { recipientId: string; kind: 'revoke' | 'reissue' } | null;
      revokeRecipient(recipient: unknown): void;
      confirmRevokeRecipient(recipient: unknown): Promise<void>;
      cancelRecipientAction(): void;
    };
    await d.reload();

    d.revokeRecipient(rec1);
    expect(revokeCalls).toBe(0);
    expect(d.confirmingRecipientAction).toEqual({ recipientId: 'rec-1', kind: 'revoke' });

    d.cancelRecipientAction();
    expect(d.confirmingRecipientAction).toBeNull();
    await d.confirmRevokeRecipient(rec1);
    expect(revokeCalls).toBe(0);
  });

  it('Reissue link asks for confirmation and does nothing on cancel', async () => {
    const emailDist = link({
      ID: 'dist-email-1',
      Name: 'Member invitations',
      Slug: 'member-invitations',
      ChannelType: 'Email',
      PublicLinkToken: null,
      MagicLinkInviteID: null,
    });
    const rec1 = {
      ID: 'rec-1',
      FormDistributionID: 'dist-email-1',
      Email: 'a@example.org',
      Name: 'Alice',
      Status: 'Invited',
      InviteToken: 'tok-a',
      ReminderCount: 0,
      LastSendError: null,
    };
    let reissueCalls = 0;
    const double = serviceDouble([emailDist]);
    const svc = double.service as unknown as Record<string, unknown>;
    svc.listRecipients = async () => ({ ok: true, items: [rec1] });
    svc.reissueRecipientLink = async () => {
      reissueCalls += 1;
      return { ok: true, recipientId: 'rec-1', url: 'https://forms.example/f/member-invitations/i/tok-2' };
    };

    const d = construct(double) as Driver & {
      confirmingRecipientAction: { recipientId: string; kind: 'revoke' | 'reissue' } | null;
      reissueRecipient(recipient: unknown): void;
      confirmReissueRecipient(recipient: unknown): Promise<void>;
      cancelRecipientAction(): void;
    };
    await d.reload();

    d.reissueRecipient(rec1);
    expect(reissueCalls).toBe(0);
    expect(d.confirmingRecipientAction).toEqual({ recipientId: 'rec-1', kind: 'reissue' });

    d.cancelRecipientAction();
    expect(d.confirmingRecipientAction).toBeNull();
    await d.confirmReissueRecipient(rec1);
    expect(reissueCalls).toBe(0);
  });

  it('an armed revoke confirmation does not survive selecting another link', async () => {
    const distA = link({
      ID: 'dist-email-1',
      Name: 'Member invitations',
      Slug: 'member-invitations',
      ChannelType: 'Email',
      PublicLinkToken: null,
      MagicLinkInviteID: null,
    });
    const distB = link({
      ID: 'dist-public-2',
      Name: 'Public link',
      Slug: 'public-link',
      ChannelType: 'PublicLink',
    });
    const rec1 = {
      ID: 'rec-1',
      FormDistributionID: 'dist-email-1',
      Email: 'a@example.org',
      Name: 'Alice',
      Status: 'Invited',
      InviteToken: 'tok-a',
      ReminderCount: 0,
      LastSendError: null,
    };
    let revokeCalls = 0;
    const double = serviceDouble([distA, distB]);
    const svc = double.service as unknown as Record<string, unknown>;
    svc.listRecipients = async () => ({ ok: true, items: [rec1] });
    svc.revokeRecipient = async () => {
      revokeCalls += 1;
      return { ok: true };
    };

    const d = construct(double) as Driver & {
      confirmingRecipientAction: { recipientId: string; kind: 'revoke' | 'reissue' } | null;
      revokeRecipient(recipient: unknown): void;
      confirmRevokeRecipient(recipient: unknown): Promise<void>;
      select(link: mjBizAppsFormsFormDistributionEntity): void;
    };
    await d.reload();

    d.revokeRecipient(rec1);
    expect(d.confirmingRecipientAction).toEqual({ recipientId: 'rec-1', kind: 'revoke' });

    d.select(distB);
    expect(d.confirmingRecipientAction).toBeNull();
    await d.confirmRevokeRecipient(rec1);
    expect(revokeCalls).toBe(0);
  });
});
