import {
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  ElementRef,
  Input,
  OnDestroy,
  OnInit,
  ViewChild,
  inject,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { DomSanitizer, type SafeHtml } from '@angular/platform-browser';
import { parseAllowedOrigins } from '@mj-biz-apps/forms-entities';
import type { mjBizAppsFormsFormDistributionEntity } from '@mj-biz-apps/forms-entities';
import { LogError } from '@memberjunction/core';

import { FORMS_UI_CSS } from '../shared';
import { DISTRIBUTION_STYLES } from './distribution-manager.styles';
import {
  DistributionService,
  type DistributionChannel,
  type DistributionRecipientRecord,
  type MutationOutcome,
  type RecipientStatus,
} from './distribution.service';
import { claimNotice, claimsBySlug, failureNotice, type ShareLinkClaim } from './distribution-claims';
import { fromLocalInputValue, toLocalInputValue } from './local-datetime';
import { resolveApiOrigin } from '../shared/mj-api-origin';
import { textToQrSvg } from './qr-code';
import { submitListenerSnippet } from './distribution-links';
import { readResponseLimit } from './response-limit';
import { isOpenToResponses } from '@mj-biz-apps/forms-entities';
import {
  autoShareName,
  credentialMayStillRedeem,
  shareState,
  type ShareState,
} from './share-state';

/** The three renderings of one shared link, plus the recipients view for Email distributions. */
type ShareView = 'link' | 'qr' | 'embed' | 'recipients';

/**
 * Which artifact the "Copied" confirmation is currently attached to. `consumer:<app>` is another
 * app's link for the same form, keyed by app name so two claiming apps confirm independently;
 * `recipient:<id>` is one recipient's personal link on an Email distribution.
 */
type CopyTarget = 'link' | 'embed' | 'listener' | `consumer:${string}` | `recipient:${string}`;

/** Per-status recipient counts on an Email distribution. */
export interface RecipientStatusCounts {  // case-violation-ok-legacy-back-compat: Legacy exported type contract (>14d) — renaming breaks consumers
  total: number;
  Pending: number;
  Invited: number;
  Opened: number;
  Started: number;
  Submitted: number;
  Bounced: number;
  Declined: number;
  Revoked: number;
}

/** Tally a distribution's recipients by status. */
export function countRecipientsByStatus(  // case-violation-ok-legacy-back-compat: Legacy public API (>14d) — preserved for backwards compatibility
  recipients: readonly Pick<DistributionRecipientRecord, 'Status'>[],
): RecipientStatusCounts {
  const counts: RecipientStatusCounts = {
    total: recipients.length,
    Pending: 0,
    Invited: 0,
    Opened: 0,
    Started: 0,
    Submitted: 0,
    Bounced: 0,
    Declined: 0,
    Revoked: 0,
  };
  for (const r of recipients) {
    if (r.Status in counts) {
      counts[r.Status] += 1;
    }
  }
  return counts;
}

/** Default name for a newly created personal-invitation (Email) distribution. */
export function autoPersonalInviteName(existingNames: readonly string[]): string {  // case-violation-ok-legacy-back-compat: Legacy public API (>14d) — preserved for backwards compatibility
  const base = 'Personal invitations';
  const taken = new Set(existingNames.map((n) => n.trim().toLowerCase()));
  if (!taken.has(base.toLowerCase())) {
    return base;
  }
  const limit = taken.size + 2;
  for (let n = 2; n <= limit; n++) {
    const candidate = `${base} ${n}`;
    if (!taken.has(candidate.toLowerCase())) {
      return candidate;
    }
  }
  return `${base} ${limit + 1}`;
}

/** Shared answer for every unclaimed link, so a binding on it never sees a "new" value. */
const NO_CLAIMS: readonly ShareLinkClaim[] = Object.freeze([]);

/** How long the copy button stays in its confirmed state, in ms. */
const COPY_FEEDBACK_MS = 2000;

/**
 * The Distribute tab: get a link to this form, and control who can still use it.
 *
 * THE THING THIS FIXES. The old version made you choose a "channel" — PublicLink, Embed or
 * QR — before you could create anything, and then showed you only the artifact matching
 * that choice. That choice was fiction. Every distribution has a link; a QR is that link
 * drawn as a square and an embed is that link in an iframe. Nothing downstream reads the
 * column except the server's minting allow-list, where all three behave identically. So
 * the UI invented a decision the domain does not have, forced it at the worst possible
 * moment (before you had seen a single artifact), made it permanent (nothing could edit
 * `ChannelType`), and punished getting it wrong by making you create a SECOND link with a
 * different URL to get a QR of the first. The junk half-named records this tab accumulates
 * are the fossil record of people discovering that.
 *
 * Now: one link, three ways to use it, all always available. Creating one asks nothing.
 *
 * THE OTHER THING THIS FIXES. The badge showed `Status` verbatim, so a link sitting at its
 * response cap read "Active" while the server refused every submission. {@link shareState}
 * computes the effective answer from the same facts the server gates on.
 *
 * WHAT IS DELIBERATELY QUIET. Exactly one filled button exists on the share surface —
 * Copy. Pausing, downloading, opening in a tab and deleting are all ghost or quiet, in
 * roughly the order people need them. The previous layout made Open/Close the loudest
 * control on every card, which is backwards: nobody arrives at this tab wanting to close
 * something.
 */
@Component({
  selector: 'mjf-distribution-manager',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [CommonModule, FormsModule],
  providers: [DistributionService],
  templateUrl: './distribution-manager.component.html',
  styles: [FORMS_UI_CSS, DISTRIBUTION_STYLES],
})
export class DistributionManagerComponent implements OnInit, OnDestroy {
  @Input({ required: true }) formId!: string;  // case-violation-ok-legacy-back-compat: Legacy public API (>14d) — preserved for backwards compatibility
  /** Public base URL where the respondent widget is hosted (slug appended as /f/:slug). */
  @Input() publicBaseUrl = '';  // case-violation-ok-legacy-back-compat: Legacy public API (>14d) — preserved for backwards compatibility

  private readonly service = inject(DistributionService);
  private readonly sanitizer = inject(DomSanitizer);
  private readonly cdr = inject(ChangeDetectorRef);

  protected links: mjBizAppsFormsFormDistributionEntity[] = [];
  protected loading = true;
  /** A failed LOAD, which is not the same as having no links — the empty state would lie. */
  protected loadError: string | null = null;
  /** A failed WRITE, shown against the selected link. */
  protected actionError: string | null = null;
  protected busy = false;

  protected selectedId: string | null = null;
  protected view: ShareView = 'link';
  protected copied: CopyTarget | null = null;

  protected renaming = false;
  protected nameDraft = '';
  protected confirmingDelete = false;
  protected confirmingReissue = false;
  protected confirmingRecipientAction: { recipientId: string; kind: 'revoke' | 'reissue' } | null = null;

  protected recipients: DistributionRecipientRecord[] = [];
  protected recipientsLoading = false;
  private recipientsGeneration = 0;
  protected recipientEmailDraft = '';
  protected recipientNameDraft = '';
  protected recipientNotice: string | null = null;
  private readonly recipientLinks = new Map<string, string>();

  /**
   * Focus and pre-select the rename box the moment it exists.
   *
   * A ViewChild SETTER rather than a lifecycle hook: it fires exactly when the query
   * result changes, which is when `@if (renaming)` puts the input in the DOM — no timer
   * racing the render, and nothing running on every check. Selecting the text matters as
   * much as focusing it, because the name being replaced is usually the generated
   * placeholder, and typing over it should not start with a manual select-all.
   */
  @ViewChild('nameBox')
  protected set nameBox(ref: ElementRef<HTMLInputElement> | undefined) {
    ref?.nativeElement.select();
  }

  /** Slug to the apps that own it. Replaced wholesale by each accepted claims answer. */
  private claimIndex = new Map<string, ShareLinkClaim[]>();
  /** Bumped per check so a slow answer for an earlier reload cannot overwrite a newer one. */
  private claimsGeneration = 0;
  /**
   * Set when the claims check failed or an app did not answer. The links still render: a failed
   * check must not hide them, but it must not read as "nobody claims these" either.
   */
  protected claimCheckNote: string | null = null;
  /**
   * True from the start of a check until its answer is accepted. An empty `claimIndex` is also what
   * "nobody claims these links" looks like, so without this a claimed link reads as unclaimed — and
   * invites "Send this to anyone" — for as long as a slow app takes to answer (up to 5 s).
   */
  protected claimsPending = false;

  private copyTimer: ReturnType<typeof setTimeout> | null = null;
  private readonly qrCache = new Map<string, SafeHtml>();

  async ngOnInit(): Promise<void> {
    await this.reload();
  }

  ngOnDestroy(): void {
    if (this.copyTimer !== null) {
      clearTimeout(this.copyTimer);
    }
  }

  // ------------------------------------------------------------------ loading

  /**
   * Re-read the links.
   *
   * `quiet` re-reads WITHOUT raising `loading`, which the template turns into a full-pane
   * "Loading share links…" that unmounts the two-pane shell. Right for the first load and wrong
   * after a credential write: those happen on the Settings switch below the fold, so blanking the
   * pane threw the author's scroll position away and dropped keyboard focus to `<body>` — on every
   * pause and every reopen — leaving the switch they had just pressed unreachable without tabbing
   * from the top of the document. The data still refreshes; only the announcement is suppressed.
   */
  protected async reload(quiet = false): Promise<void> {
    this.loading = !quiet;
    this.loadError = null;
    this.cdr.markForCheck();

    const result = await this.service.list(this.formId);
    this.loading = false;
    if (!result.ok) {
      this.loadError = result.error;
      this.cdr.markForCheck();
      return;
    }
    this.links = result.items;
    this.qrCache.clear();
    // Keep the author where they were across a reload; fall back to the newest link.
    if (!this.links.some((l) => l.ID === this.selectedId)) {
      this.selectLink(this.links[0]?.ID ?? null);
    }
    await this.syncSelectedViewAndRecipients();
    this.cdr.markForCheck();
    void this.loadClaims();
  }

  /**
   * Ask which other apps own these links' slugs (#292).
   *
   * Deliberately not awaited by {@link reload}: the claims check fans out to other apps (up to
   * 5 s each), and the author's own links must not wait on it. Touches neither `loading` nor
   * `loadError` — a failed check is a note, never a failed load.
   */
  private async loadClaims(): Promise<void> {
    const generation = ++this.claimsGeneration;
    this.claimsPending = true;
    const result = await this.service.claims(this.formId);
    if (generation !== this.claimsGeneration) {
      return;
    }
    this.claimIndex = result.ok ? claimsBySlug(result.claims) : new Map();
    this.claimCheckNote = failureNotice(result);
    this.claimsPending = false;
    this.cdr.markForCheck();
  }

  /** The apps that own this link's slug; the same frozen empty array when none do. */
  protected claimsFor(link: mjBizAppsFormsFormDistributionEntity): readonly ShareLinkClaim[] {
    return this.claimIndex.get(link.Slug ?? '') ?? NO_CLAIMS;
  }

  /** The one place a consumer app's copy button is keyed, so the click and the "Copied" check cannot drift apart. */
  protected consumerCopyTarget(appName: string): CopyTarget {
    return `consumer:${appName}`;
  }

  /** The warning copy for a claimed link, or null. Pure: `claimNotice` needs a non-empty list. */
  protected noticeFor(link: mjBizAppsFormsFormDistributionEntity): ReturnType<typeof claimNotice> | null {
    const claims = this.claimsFor(link);
    return claims.length ? claimNotice([...claims]) : null;
  }

  /** Rail suffix naming the apps that use a link, or '' when none do. */
  protected usedBy(link: mjBizAppsFormsFormDistributionEntity): string {
    const claims = this.claimsFor(link);
    return claims.length ? ` · used by ${claims.map((c) => c.appName).join(', ')}` : '';
  }

  /**
   * Move the selection, dropping every confirmation armed against the link being left.
   *
   * The one place `selectedId` is assigned, because a confirmation is armed against a RECORD and
   * the flags holding it are not. `select()` cleared them; creating a link, deleting one, and a
   * reload whose selected row is gone all reassigned `selectedId` without doing so — so an armed
   * "Replace it" survived onto whatever was selected next, and one click then rotated the token
   * of a link the author never armed. Making assignment and reset the same act is what stops the
   * next new path reintroducing it.
   */
  private selectLink(id: string | null): void {
    this.selectedId = id;
    this.confirmingDelete = false;
    this.confirmingReissue = false;
    this.confirmingRecipientAction = null;
  }

  protected get selected(): mjBizAppsFormsFormDistributionEntity | null {
    return this.links.find((l) => l.ID === this.selectedId) ?? null;
  }

  protected select(link: mjBizAppsFormsFormDistributionEntity): void {
    this.selectLink(link.ID);
    this.cancelRename();
    this.actionError = null;
    this.recipientNotice = null;
    void this.syncSelectedViewAndRecipients();
  }

  /** Whether `link` is a personal-invitation (`ChannelType === 'Email'`) distribution. */
  protected isEmail(link: mjBizAppsFormsFormDistributionEntity | null | undefined): boolean {
    return link?.ChannelType === 'Email';
  }

  /** Per-status counts across the currently loaded recipients. */
  protected get recipientStatusCounts(): RecipientStatusCounts {
    return countRecipientsByStatus(this.recipients);
  }

  /** Copy target key for one recipient's personal link button. */
  protected recipientCopyTarget(recipientId: string): CopyTarget {
    return `recipient:${recipientId}`;
  }

  /** Badge class for a recipient status. */
  protected recipientBadgeClass(status: RecipientStatus): string {
    switch (status) {
      case 'Submitted':
        return 'mjf-badge mjf-badge--success';
      case 'Started':
      case 'Opened':
      case 'Invited':
        return 'mjf-badge mjf-badge--info';
      case 'Bounced':
      case 'Declined':
        return 'mjf-badge mjf-badge--danger';
      case 'Pending':
      case 'Revoked':
      default:
        return 'mjf-badge';
    }
  }

  /** The personal link URL for `recipient` when a token has been minted and not revoked. */
  protected recipientUrl(
    link: mjBizAppsFormsFormDistributionEntity,
    recipient: DistributionRecipientRecord,
  ): string | null {
    if (recipient.Status === 'Revoked') {
      return null;
    }
    const cached = this.recipientLinks.get(recipient.ID);
    if (cached) {
      return cached;
    }
    if (!recipient.InviteToken) {
      return null;
    }
    return this.service.personalUrl(link, recipient.InviteToken, this.effectiveBaseUrl);
  }

  private async syncSelectedViewAndRecipients(): Promise<void> {
    const current = this.selected;
    if (this.isEmail(current) && current) {
      this.view = 'recipients';
      await this.loadRecipients(current.ID);
      return;
    }
    if (this.view === 'recipients') {
      this.view = 'link';
    }
    ++this.recipientsGeneration;
    this.recipientsLoading = false;
    this.recipients = [];
  }

  protected async loadRecipients(distributionId: string): Promise<void> {
    if (typeof this.service.listRecipients !== 'function') {
      this.recipients = [];
      return;
    }
    const generation = ++this.recipientsGeneration;
    this.recipientsLoading = true;
    this.cdr.markForCheck();
    const res = await this.service.listRecipients(distributionId);
    if (distributionId !== this.selectedId || generation !== this.recipientsGeneration) {
      return;
    }
    this.recipientsLoading = false;
    if (!res.ok) {
      this.actionError = `Could not load recipients. ${res.error}`;
      this.cdr.markForCheck();
      return;
    }
    this.recipients = res.items;
    this.cdr.markForCheck();
  }

  // ----------------------------------------------------------------- creating

  /**
   * Create a distribution and show it: either a shared link (`'PublicLink'`) or personal
   * invitations (`'Email'`).
   */
  protected async create(channelType: DistributionChannel = 'PublicLink'): Promise<void> {
    if (this.busy) {
      return;
    }
    this.busy = true;
    this.actionError = null;
    this.recipientNotice = null;
    this.cdr.markForCheck();

    const existingNames = this.links.map((l) => l.Name);
    const isPersonal = channelType === 'Email';
    const created = await this.service.create(
      isPersonal
        ? {
            formId: this.formId,
            name: autoPersonalInviteName(existingNames),
            channelType: 'Email',
          }
        : {
            formId: this.formId,
            name: autoShareName(existingNames),
          },
    );
    this.busy = false;
    if (!created.ok) {
      this.actionError = created.error;
      this.cdr.markForCheck();
      return;
    }
    await this.reload();
    this.selectLink(created.distributionId);
    this.view = isPersonal ? 'recipients' : 'link';
    if (isPersonal) {
      await this.loadRecipients(created.distributionId);
    }
    this.cdr.markForCheck();
  }

  // --------------------------------------------------------------- recipients

  /** Add one recipient to the selected Email distribution. */
  protected async addRecipient(emailArg?: string, nameArg?: string): Promise<void> {
    const link = this.selected;
    if (!link || !this.isEmail(link) || this.busy) {
      return;
    }
    const email = (emailArg ?? this.recipientEmailDraft).trim();
    const name = (nameArg ?? this.recipientNameDraft).trim();
    if (!email) {
      this.actionError = 'Enter an email address to add a recipient.';
      this.cdr.markForCheck();
      return;
    }
    this.busy = true;
    this.actionError = null;
    this.recipientNotice = null;
    this.cdr.markForCheck();
    try {
      const outcome = await this.service.addRecipients(link.ID, [
        { Email: email, Name: name.length > 0 ? name : null },
      ]);
      if (!outcome.ok) {
        this.actionError = outcome.error;
        return;
      }
      this.recipientEmailDraft = '';
      this.recipientNameDraft = '';
      this.recipientNotice =
        outcome.added > 0 ? `Added ${email}.` : `${email} is already on this distribution.`;
      await this.loadRecipients(link.ID);
    } finally {
      this.busy = false;
      this.cdr.markForCheck();
    }
  }

  /** Mint personal links and send invitations for due recipients on the selected distribution. */
  protected async sendInvitations(recipientIds?: string[]): Promise<void> {
    const link = this.selected;
    if (!link || !this.isEmail(link) || this.busy) {
      return;
    }
    this.busy = true;
    this.actionError = null;
    this.recipientNotice = null;
    this.cdr.markForCheck();
    try {
      const outcome = await this.service.sendInvitations(link.ID, recipientIds);
      if (!outcome.ok) {
        this.actionError = outcome.error;
        return;
      }
      for (const item of outcome.links) {
        this.recipientLinks.set(item.RecipientID, item.URL);
      }
      if (outcome.failed.length > 0) {
        this.actionError = `Could not deliver ${outcome.failed.length} invitation(s): ${outcome.failed.map((f) => `${f.Email} (${f.Error})`).join('; ')}`;
      } else if (outcome.sent === 0 && outcome.linkOnly > 0) {
        this.recipientNotice =
          outcome.linkOnly === 1
            ? '1 personal link created (email is not configured — copy links from the recipient list).'
            : `${outcome.linkOnly} personal links created (email is not configured — copy links from the recipient list).`;
      } else if (outcome.sent > 0 && outcome.linkOnly > 0) {
        this.recipientNotice =
          `${outcome.sent} invitation${outcome.sent === 1 ? '' : 's'} sent; ${outcome.linkOnly} personal link${outcome.linkOnly === 1 ? '' : 's'} created without email.`;
      } else {
        this.recipientNotice =
          outcome.sent === 1 ? '1 invitation sent.' : `${outcome.sent} invitations sent.`;
      }
      await this.loadRecipients(link.ID);
    } finally {
      this.busy = false;
      this.cdr.markForCheck();
    }
  }

  /** Send reminder emails to due non-responders on the selected Email distribution. */
  protected async sendReminders(): Promise<void> {
    const link = this.selected;
    if (!link || !this.isEmail(link) || this.busy) {
      return;
    }
    this.busy = true;
    this.actionError = null;
    this.recipientNotice = null;
    this.cdr.markForCheck();
    try {
      const outcome = await this.service.sendReminders(link.ID);
      if (!outcome.ok) {
        this.actionError = outcome.error;
        return;
      }
      if (outcome.failed > 0) {
        this.actionError =
          outcome.failed === 1
            ? '1 reminder could not be delivered; it keeps its reminder and is tried again on the next run.'
            : `${outcome.failed} reminders could not be delivered; each keeps its reminder and is tried again on the next run.`;
      }
      // When nothing went out, the error above says so; "0 reminders sent." would only repeat it.
      if (outcome.sent > 0 || outcome.linkOnly > 0 || outcome.failed === 0) {
        if (outcome.sent === 0 && outcome.linkOnly > 0) {
          this.recipientNotice =
            outcome.linkOnly === 1
              ? '1 reminder logged (email is not configured — copy links from the recipient list).'
              : `${outcome.linkOnly} reminders logged (email is not configured — copy links from the recipient list).`;
        } else if (outcome.sent > 0 && outcome.linkOnly > 0) {
          this.recipientNotice =
            `${outcome.sent} reminder${outcome.sent === 1 ? '' : 's'} sent; ${outcome.linkOnly} logged without email.`;
        } else {
          this.recipientNotice =
            outcome.sent === 1 ? '1 reminder sent.' : `${outcome.sent} reminders sent.`;
        }
      }
      await this.loadRecipients(link.ID);
    } finally {
      this.busy = false;
      this.cdr.markForCheck();
    }
  }

  /** Persist reminder interval (days) and maximum reminders on the selected Email distribution. */
  protected async saveReminderSettings(
    intervalRaw: string | number | null,
    maxRaw: string | number | null,
  ): Promise<void> {
    const link = this.selected;
    if (!link || !this.isEmail(link) || this.busy) {
      return;
    }
    const intervalText = intervalRaw === null ? '' : String(intervalRaw).trim();
    const maxText = maxRaw === null ? '' : String(maxRaw).trim();
    const parsedInterval = intervalText.length === 0 ? null : Number(intervalText);
    const parsedMax = maxText.length === 0 ? 0 : Number(maxText);
    if (
      (parsedInterval !== null && (!Number.isFinite(parsedInterval) || parsedInterval < 0)) ||
      !Number.isFinite(parsedMax) ||
      parsedMax < 0
    ) {
      this.actionError = 'Reminder interval and maximum reminders must be zero or positive whole numbers.';
      this.cdr.markForCheck();
      return;
    }
    const intervalDays =
      parsedInterval === null || Math.floor(parsedInterval) === 0 ? null : Math.floor(parsedInterval);
    const maxReminders = Math.floor(parsedMax);
    await this.run(() => this.service.setReminderSettings(link, intervalDays, maxReminders));
  }

  /** Copy one recipient's personal link to the clipboard. */
  protected async copyRecipientLink(recipient: DistributionRecipientRecord): Promise<void> {
    const link = this.selected;
    if (!link) {
      return;
    }
    const url = this.recipientUrl(link, recipient);
    if (!url) {
      return;
    }
    await this.copy(this.recipientCopyTarget(recipient.ID), url);
  }

  /** Arm confirmation before reissuing a recipient's personal link. */
  protected reissueRecipient(recipient: DistributionRecipientRecord): void {
    if (this.busy) {
      return;
    }
    this.confirmingRecipientAction = { recipientId: recipient.ID, kind: 'reissue' };
    this.cdr.markForCheck();
  }

  /** Arm confirmation before revoking a recipient's personal link. */
  protected revokeRecipient(recipient: DistributionRecipientRecord): void {
    if (this.busy) {
      return;
    }
    this.confirmingRecipientAction = { recipientId: recipient.ID, kind: 'revoke' };
    this.cdr.markForCheck();
  }

  /** Dismiss any armed recipient confirmation without mutating. */
  protected cancelRecipientAction(): void {
    this.confirmingRecipientAction = null;
    this.cdr.markForCheck();
  }

  /** Reissue one recipient's personal link after confirmation, revoking the old invite. */
  protected async confirmReissueRecipient(recipient: DistributionRecipientRecord): Promise<void> {
    await this.runRecipientAction(recipient, 'reissue', async (link) => {
      const outcome = await this.service.reissueRecipientLink(recipient.ID);
      if (!outcome.ok) {
        this.actionError = outcome.error;
        return;
      }
      this.recipientLinks.set(recipient.ID, outcome.url);
      this.recipientNotice = `Reissued personal link for ${recipient.Email}.`;
      await this.loadRecipients(link.ID);
    });
  }

  /** Revoke one recipient's personal link and mark them Revoked after confirmation. */
  protected async confirmRevokeRecipient(recipient: DistributionRecipientRecord): Promise<void> {
    await this.runRecipientAction(recipient, 'revoke', async (link) => {
      const outcome = await this.service.revokeRecipient(recipient.ID);
      if (!outcome.ok) {
        this.actionError = outcome.error ?? 'Could not revoke this recipient.';
        return;
      }
      this.recipientLinks.delete(recipient.ID);
      this.recipientNotice = `Revoked personal link for ${recipient.Email}.`;
      await this.loadRecipients(link.ID);
    });
  }

  private async runRecipientAction(
    recipient: DistributionRecipientRecord,
    kind: 'revoke' | 'reissue',
    action: (link: mjBizAppsFormsFormDistributionEntity) => Promise<void>,
  ): Promise<void> {
    const link = this.selected;
    if (
      !link ||
      this.busy ||
      this.confirmingRecipientAction?.recipientId !== recipient.ID ||
      this.confirmingRecipientAction.kind !== kind
    ) {
      return;
    }
    this.confirmingRecipientAction = null;
    this.busy = true;
    this.actionError = null;
    this.recipientNotice = null;
    this.cdr.markForCheck();
    try {
      await action(link);
    } finally {
      this.busy = false;
      this.cdr.markForCheck();
    }
  }

  // -------------------------------------------------------------------- state

  /**
   * Whether the "Open to responses" switch should read ON for this link.
   *
   * Delegates to the one exported predicate rather than restating it, because the template
   * used to test `Status === 'Active'` here and that is only half of what "open" means — see
   * {@link isOpenToResponses} for what the half-answer did to the control.
   */
  protected isOpen(link: mjBizAppsFormsFormDistributionEntity): boolean {
    return isOpenToResponses(link);
  }

  /** The effective state of a link — what a respondent opening it right now would get. */
  protected stateOf(link: mjBizAppsFormsFormDistributionEntity): ShareState {
    if (this.isEmail(link) && isOpenToResponses(link)) {
      return shareState(
        {
          Status: link.Status,
          IsActive: link.IsActive,
          OpenAt: link.OpenAt,
          CloseAt: link.CloseAt,
          MaxResponses: link.MaxResponses,
          ResponseCount: link.ResponseCount,
          PublicLinkToken: link.PublicLinkToken ?? 'email-personal-links',
        },
        new Date(),
      );
    }
    return shareState(link, new Date());
  }

  /** `.mjf-badge` modifier for a state, or the bare badge for the neutral tone. */
  protected badgeClass(state: ShareState): string {
    return state.tone === 'neutral' ? 'mjf-badge' : `mjf-badge mjf-badge--${state.tone}`;
  }

  /** Matching dot for the rail. Decorative — the rail prints the state in words too. */
  protected dotClass(state: ShareState): string {
    return state.tone === 'neutral' ? 'dm-dot' : `dm-dot dm-dot--${state.tone}`;
  }

  /** How full a capped link is, 0–100. Zero when there is no cap to be full of. */
  protected capPercent(link: mjBizAppsFormsFormDistributionEntity): number {
    const cap = link.MaxResponses;
    if (cap === null || cap <= 0) {
      return cap === 0 ? 100 : 0;
    }
    return Math.min(100, Math.round((link.ResponseCount / cap) * 100));
  }

  /**
   * Do whatever the current state's `fix` promises.
   *
   * One handler rather than five buttons: the state already decides which remedy is on
   * offer, so the alternative is five conditionals in the template each duplicating that
   * decision. `pending` and `paused` both go through {@link runCredentialWrite}, because
   * both ask the server to mint a token and that is written by a second server-side save
   * this client's copy of the record knows nothing about.
   */
  protected async applyFix(): Promise<void> {
    const link = this.selected;
    if (!link || this.busy) {
      return;
    }
    const kind = this.stateOf(link).kind;
    switch (kind) {
      case 'pending':
        await this.runCredentialWrite(() => this.service.issueLink(link));
        this.warnIfStillUnissued(link.ID, 'issue');
        return;
      case 'paused':
        // Warns for the same reason `pending` does: reopening asks the server to mint, and the
        // hook is fail-soft, so "turned it back on and got no web address" is a real outcome the
        // author would otherwise have to notice from the badge alone.
        await this.runCredentialWrite(() => this.service.open(link));
        this.warnIfStillUnissued(link.ID, 'issue');
        return;
      case 'ended':
        await this.run(() => this.service.setSchedule(link, link.OpenAt, null));
        return;
      case 'scheduled':
        await this.run(() => this.service.setSchedule(link, null, link.CloseAt));
        return;
      case 'full':
        await this.run(() => this.service.setMaxResponses(link, null));
        return;
      case 'live':
        return;
    }
  }

  // ----------------------------------------------------------------- mutations

  protected async toggleOpen(): Promise<void> {
    const link = this.selected;
    if (!link || this.busy) {
      return;
    }
    const reopening = !this.isOpen(link);
    await this.runCredentialWrite(() =>
      reopening ? this.service.open(link) : this.service.close(link),
    );
    if (reopening) {
      this.warnIfStillUnissued(link.ID, 'issue');
    } else {
      this.warnIfStillRedeemable(link.ID);
    }
  }

  /**
   * Flip this link's captcha requirement.
   *
   * `run()`, not `runCredentialWrite()` like its neighbour above: this writes one column and
   * touches neither `PublicLinkToken` nor `MagicLinkInviteID`, so there is nothing a re-read could
   * discover, and skipping it keeps the panel's scroll position and selection where they were.
   */
  protected async toggleCaptcha(): Promise<void> {
    const link = this.selected;
    if (!link || this.busy) {
      return;
    }
    await this.run(() => this.service.setCaptchaRequired(link, !link.CaptchaRequired));
  }

  /**
   * Say so when turning a link OFF did not actually take its access token away.
   *
   * The mirror of {@link warnIfStillUnissued}, and a separate method because the evidence is
   * the opposite: that one fires on an EMPTY token, this one on a token still present. Both
   * exist for the same reason — `FormDistributionEntityServer.Save()` logs a failed revoke and
   * still returns true, so the service reports a green save either way and the reloaded record
   * is the only place the difference shows.
   *
   * Worth saying out loud rather than leaving to the badge: an author turning a link off is
   * usually doing it BECAUSE they want it to stop working, and "it is off" is what they will
   * read from the switch. Silence here is the same overclaim the badge used to make.
   *
   * It says "not confirmed" rather than "could not withdraw" because the record cannot tell the
   * two failures apart — `revoke-failed` leaves the token live, `unlink-failed` means the revoke
   * landed and only the record is stale, and both leave the same two columns. See
   * {@link credentialMayStillRedeem}, whose docstring draws exactly this limit.
   */
  private warnIfStillRedeemable(linkId: string): void {
    if (this.actionError !== null) {
      // The write itself failed and `run()` recorded why. A diagnosis about the token would
      // OVERWRITE that reason with a guess — "magic links are not switched on" over a slug
      // conflict — and send the author to audit config that is correct. The real error wins.
      return;
    }
    const link = this.links.find((l) => l.ID === linkId);
    if (!link || this.isEmail(link) || !credentialMayStillRedeem(link)) {
      return;
    }
    this.actionError =
      'This link is turned off, but its access token is still on record, so the withdrawal is ' +
      'not confirmed — treat the old web address as possibly still working. The server tries ' +
      'again the next time this link is saved. If it keeps failing, someone technical needs to ' +
      'look at the server log.';
    this.cdr.markForCheck();
  }

  /**
   * Ask the server for a new access token, keeping the web address.
   *
   * Two clicks, because it cannot be undone: the previous token stops being redeemable the
   * instant this lands, so anyone holding it (a scraped `PublicLinkToken`, a copied redeem URL)
   * can no longer trade it for a session.
   *
   * It does NOT end sessions already granted. Revocation stops new redemptions; a respondent who
   * had already opened the link holds a JWT that stays valid until its own `exp` — core ships no
   * session revocation for magic-link tokens to hook into. The control's copy says so rather than
   * promising an instant cutoff the product cannot deliver.
   *
   * What it also does NOT break is the shared link itself — `/f/:slug` looks the
   * token up at request time, so posters, QR codes and embeds carry on working. That is
   * the whole reason this exists instead of "delete it and make another".
   */
  protected async confirmReissue(): Promise<void> {
    const link = this.selected;
    if (!link || this.busy) {
      return;
    }
    this.confirmingReissue = false;
    await this.runCredentialWrite(() => this.service.reissueLink(link));
    this.warnIfStillUnissued(link.ID, 'reissue');
  }

  /**
   * Say so when a write that was supposed to produce a token did not — and be exact about which
   * of the two failures it was, because for a reissue they are opposites.
   *
   * The service reports whether the SAVE succeeded; the hook that mints is deliberately
   * fail-soft, so a green save and a link with no web address are the same outcome from here.
   * The reloaded record carries the evidence, in the pair of columns the server writes together:
   *
   *  - a token          → nothing went wrong.
   *  - no token, no invite → the old credential WAS withdrawn; only the replacement failed.
   *  - no token, invite still linked → the revoke did NOT land. The server leaves it linked
   *    precisely so the next save retries, and that is the state where the leaked token an
   *    author just tried to kill is still redeemable. Saying "the old token was withdrawn"
   *    here — which is what a single message did — is the inverse of the truth, on the one
   *    flow whose entire purpose is killing a leaked credential.
   *
   * Takes the link's ID rather than reading `this.selected`, because the rail stays clickable
   * through the two round-trips: the author can select a different link before this runs, and
   * the warning would then be written under a record it says nothing about.
   */
  private warnIfStillUnissued(linkId: string, wrote: 'issue' | 'reissue'): void {
    if (this.actionError !== null) {
      // The write itself failed and `run()` recorded why. A diagnosis about the token would
      // OVERWRITE that reason with a guess — "magic links are not switched on" over a slug
      // conflict — and send the author to audit config that is correct. The real error wins.
      return;
    }
    const link = this.links.find((l) => l.ID === linkId);
    if (!link || this.isEmail(link) || link.PublicLinkToken) {
      return;
    }
    if (link.MagicLinkInviteID) {
      this.actionError =
        'The server could not withdraw this link\'s old access token, so it may still work. ' +
        'This link has no working web address in the meantime. Try again, and if it keeps ' +
        'failing someone technical needs to look at the server log.';
    } else if (wrote === 'reissue') {
      this.actionError =
        'The old token was withdrawn, but the server did not issue a new one, so this link is ' +
        'not working. Use "Issue the link" to try again.';
    } else {
      this.actionError =
        'The server did not hand out a web address for this link. Public links are not switched on for this server — someone technical needs to enable magic links before any share link here will work.';
    }
    this.cdr.markForCheck();
  }

  /**
   * Apply a typed response limit, and leave the box showing what is actually stored.
   *
   * Takes the element rather than its value because both outcomes need to write back to
   * it. Angular repaints `[value]` only when the BOUND expression changes, so a refused
   * entry — or one clamped to a number the record already held — would sit in the box
   * looking accepted while the database held something else. Setting it by hand after
   * every path is what keeps displayed and stored the same thing.
   */
  protected async setMax(box: HTMLInputElement): Promise<void> {
    const link = this.selected;
    if (!link || this.busy) {
      return;
    }
    const edit = readResponseLimit(box.value, box.validity.badInput);
    if (edit.action === 'ignore') {
      this.actionError = edit.reason;
      this.showStoredLimit(box, link);
      return;
    }
    await this.run(() =>
      this.service.setMaxResponses(link, edit.action === 'clear' ? null : edit.value),
    );
    this.showStoredLimit(box, link);
  }

  private showStoredLimit(box: HTMLInputElement, link: mjBizAppsFormsFormDistributionEntity): void {
    box.value = link.MaxResponses === null ? '' : String(link.MaxResponses);
    this.cdr.markForCheck();
  }

  /** The expiry. There is no start-date setter: the UI offers only this half — see the
   *  template's note on why, and `applyFix` for how a start date set elsewhere is cleared. */
  protected async setCloseAt(raw: string): Promise<void> {
    const link = this.selected;
    if (!link || this.busy) {
      return;
    }
    await this.run(() => this.service.setSchedule(link, link.OpenAt, fromLocalInputValue(raw)));
  }

  /**
   * The authored list as one address per line — the shape the box shows.
   *
   * Three stored states, three answers. An allowlist shows its origins, one per line. An
   * UNRESTRICTED link shows an empty box, because empty is what "any site may show this" looks
   * like. A CLOSED one — authored, but nothing in it parses, which is reachable from Explorer's
   * raw entity form — shows the raw column back: the author has to see what is actually stored to
   * fix it, and an empty box would read as "no restriction" while the link was refusing everyone.
   */
  protected authoredOrigins(link: mjBizAppsFormsFormDistributionEntity): string {
    const policy = parseAllowedOrigins(link.AllowedOrigins);
    if (policy.kind === 'allowlist') {
      return policy.origins.join('\n');
    }
    return policy.kind === 'closed' ? (link.AllowedOrigins ?? '') : '';
  }

  /**
   * Save an edited list of sites.
   *
   * Takes the element rather than its value for the reason {@link setMax} does: Angular repaints
   * `[value]` only when the BOUND expression changes, so an edit the service normalised
   * (`HTTPS://Acme.com` becoming `https://acme.com`) would sit in the box in a spelling the record
   * does not hold.
   *
   * Written back only on success, which is where this parts company with {@link setMax}. A
   * REFUSED edit must keep the author's text exactly as they typed it — that text is the thing
   * they have to fix, and `actionError` above already names the entry that failed. Replacing it
   * with what is stored would delete the work and leave the refusal unexplainable.
   */
  protected async saveOrigins(box: HTMLTextAreaElement): Promise<void> {
    const link = this.selected;
    if (!link || this.busy) {
      return;
    }
    await this.run(() => this.service.setAllowedOrigins(link, box.value));
    if (this.actionError === null) {
      box.value = this.authoredOrigins(link);
      this.cdr.markForCheck();
    }
  }

  /**
   * Run one write, keeping `busy` and `actionError` honest on every path.
   *
   * The entity is mutated in place by the service, so a successful write needs no reload —
   * which is what keeps selection, scroll position and the open panel where they were.
   */
  private async run(write: () => Promise<MutationOutcome>): Promise<void> {
    this.busy = true;
    this.actionError = null;
    this.cdr.markForCheck();
    try {
      const outcome = await write();
      this.actionError = outcome.ok ? null : (outcome.error ?? 'That did not save.');
    } finally {
      this.busy = false;
      this.cdr.markForCheck();
    }
  }

  /**
   * Run one write that changes this link's access token, then re-read the record.
   *
   * The reload is not optional here, and is what separates these writes from the others.
   * Pausing, reopening, issuing and reissuing are Remote Operations: the server writes the
   * link's status AND its `MagicLinkInviteID` / `PublicLinkToken`, none of which this client's
   * copy of the record sees. Skipping the re-read leaves the screen rendering the old status, a
   * token that has been revoked, or none where one was just minted — which the badge reads as
   * "Not ready" on a link that is live.
   */
  private async runCredentialWrite(write: () => Promise<MutationOutcome>): Promise<void> {
    await this.run(write);
    await this.reload(true);
  }

  // -------------------------------------------------------------------- rename

  protected startRename(): void {
    const link = this.selected;
    if (!link) {
      return;
    }
    this.nameDraft = link.Name;
    this.renaming = true;
    this.cdr.markForCheck();
  }

  protected cancelRename(): void {
    this.renaming = false;
    this.cdr.markForCheck();
  }

  /** Commit a rename. A blank name is treated as a cancel, never saved as an empty title. */
  protected async commitName(): Promise<void> {
    const link = this.selected;
    const name = this.nameDraft.trim();
    this.renaming = false;
    if (!link || name.length === 0 || name === link.Name) {
      this.cdr.markForCheck();
      return;
    }
    await this.run(() => this.service.setName(link, name));
  }

  // -------------------------------------------------------------------- delete

  /**
   * Whether deleting is offered at all.
   *
   * A link with responses stays undeletable: `FormUpload.DistributionID` is a required FK
   * so the database would refuse anyway, and the record is the only thing explaining where
   * those responses came from. Pausing does the job people actually want here — it stops
   * responses without breaking a URL that may be printed on something.
   */
  protected get canDelete(): boolean {
    const link = this.selected;
    return link !== null && link.ResponseCount === 0;
  }

  protected async confirmDelete(): Promise<void> {
    const link = this.selected;
    if (!link || this.busy) {
      return;
    }
    this.busy = true;
    this.actionError = null;
    this.cdr.markForCheck();

    const outcome = await this.service.remove(link);
    this.busy = false;
    this.confirmingDelete = false;
    if (!outcome.ok) {
      this.actionError = `Could not delete this share link. ${outcome.error ?? ''}`.trim();
      this.cdr.markForCheck();
      return;
    }
    this.links = this.links.filter((l) => l.ID !== link.ID);
    this.selectLink(this.links[0]?.ID ?? null);
    this.cdr.markForCheck();
  }

  // ------------------------------------------------------------------ artifacts

  protected publicUrl(link: mjBizAppsFormsFormDistributionEntity): string {
    return this.service.publicUrl(link, this.effectiveBaseUrl);
  }

  protected embedSnippet(link: mjBizAppsFormsFormDistributionEntity): string {
    return this.service.embedSnippet(link, this.effectiveBaseUrl);
  }

  /** How the embedding page hears about this link's submits (#372), or `undefined` when no example can be built. */
  protected submitListener(link: mjBizAppsFormsFormDistributionEntity): string | undefined {
    return link.Slug ? submitListenerSnippet(link.Slug, this.effectiveBaseUrl) : undefined;
  }

  /** Render the QR for a link's public URL; returns null if encoding fails. */
  protected qrSvg(link: mjBizAppsFormsFormDistributionEntity): SafeHtml | null {
    const url = this.publicUrl(link);
    const cached = this.qrCache.get(url);
    if (cached) {
      return cached;
    }
    try {
      const svg = this.sanitizer.bypassSecurityTrustHtml(textToQrSvg(url));
      this.qrCache.set(url, svg);
      return svg;
    } catch (err) {
      LogError(`Could not build a QR for distribution ${link.ID}: ${String(err)}`);
      return null;
    }
  }

  /**
   * Download a link's QR.
   *
   * SVG rather than a raster: a QR goes on a poster or a slide, and vector prints crisply
   * at any size where a fixed-pixel PNG does not. The file is self-contained — the
   * `--mjf-qr-*` fallbacks resolve to literal colours once it is outside the app — so it
   * opens correctly in any viewer or design tool.
   */
  protected downloadQr(link: mjBizAppsFormsFormDistributionEntity): void {
    let svg: string;
    try {
      svg = textToQrSvg(this.publicUrl(link));
    } catch (err) {
      LogError(`Could not build a QR for distribution ${link.ID}: ${String(err)}`);
      this.actionError = 'Could not build a QR code for this link.';
      this.cdr.markForCheck();
      return;
    }
    const blob = new Blob([svg], { type: 'image/svg+xml' });
    const href = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = href;
    a.download = `${link.Slug || 'form'}-qr.svg`;
    a.click();
    // Revoking immediately can race the download in some browsers; one turn is enough.
    setTimeout(() => URL.revokeObjectURL(href), 0);
  }

  /**
   * Whether this link points at the machine the builder is running on.
   *
   * Worth saying out loud in the QR panel specifically. "localhost" means "the device
   * reading this", so a phone scanning a localhost QR dials itself, finds nothing, and
   * shows a connection error — which reads as a broken QR code rather than as the address
   * being unreachable. Nothing is wrong with the code, and nothing needs fixing before
   * release: the URL is built from the configured API origin, so it becomes a real domain
   * the moment this is deployed and the warning disappears on its own.
   */
  protected isLocalOnly(link: mjBizAppsFormsFormDistributionEntity): boolean {
    const url = this.publicUrl(link);
    return /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:|\/|$)/i.test(url);
  }

  /** The value a `datetime-local` input should show for a stored instant. */
  protected asInputValue(value: Date | string | null): string {
    return toLocalInputValue(value);
  }

  // ---------------------------------------------------------------------- copy

  /**
   * Copy, and SAY so.
   *
   * The old copy button wrote to the clipboard and changed nothing on screen, which is
   * indistinguishable from a button that does not work — so people click it again, and
   * still get nothing. The confirmation is the entire interaction's feedback loop.
   */
  protected async copy(target: CopyTarget, text: string): Promise<void> {
    if (!navigator.clipboard) {
      this.actionError = 'This browser will not let the page copy for you — select the text instead.';
      this.cdr.markForCheck();
      return;
    }
    try {
      await navigator.clipboard.writeText(text);
    } catch (err) {
      LogError(`Clipboard write was refused: ${String(err)}`);
      this.actionError = 'Copying was blocked — select the text and copy it instead.';
      this.cdr.markForCheck();
      return;
    }
    this.copied = target;
    this.cdr.markForCheck();
    if (this.copyTimer !== null) {
      clearTimeout(this.copyTimer);
    }
    this.copyTimer = setTimeout(() => {
      this.copied = null;
      this.copyTimer = null;
      this.cdr.markForCheck();
    }, COPY_FEEDBACK_MS);
  }

  /** Select the whole URL on focus, so keyboard copying is one shortcut rather than a drag. */
  protected selectAll(event: Event): void {
    const input = event.target;
    if (input instanceof HTMLInputElement || input instanceof HTMLTextAreaElement) {
      input.select();
    }
  }

  /**
   * Base URL the public `/f/:slug` link is built against. This MUST be the **MJAPI
   * origin** (where the anonymous respondent host page is served) — NOT the Explorer
   * origin this builder runs under. Using `window.location.origin` here was the bug
   * that produced `http://localhost:4321/f/:slug` (Explorer → login page) instead of
   * `http://localhost:4121/f/:slug` (the shell-free respondent host).
   *
   * Resolution order: an explicit `publicBaseUrl` input → the configured GraphQL API
   * origin ({@link resolveApiOrigin}) → `window.location.origin` as a last resort.
   */
  private get effectiveBaseUrl(): string {
    if (this.publicBaseUrl.length > 0) {
      return this.publicBaseUrl;
    }
    const apiOrigin = resolveApiOrigin();
    if (apiOrigin) {
      return apiOrigin;
    }
    return typeof window !== 'undefined' ? window.location.origin : '';
  }
}
