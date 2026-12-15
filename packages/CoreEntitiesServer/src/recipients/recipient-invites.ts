/**
 * Personal-link lifecycle and invitation/reminder operations for `FormDistributionRecipient` rows
 * (identified-respondents plan Task A5):
 *  - minting a personal invite through `MagicLinkMinterRegistry.Instance.Minter` per Task A1's policy
 *    (`recipientInviteParams`);
 *  - reissuing a personal link (revoking the previous `MagicLinkInviteID` and replacing `InviteToken`
 *    in the same unit of work);
 *  - revoking a recipient (`MagicLinkInviteID` revoked, token cleared, status `Revoked`);
 *  - claiming due recipients for invitation or reminder sends via `spClaimRecipientsForSend`;
 *  - building the personal link URL `${publicUrl}/f/<slug>/i/<InviteToken>`;
 *  - ` addDistributionRecipients`, `sendDistributionInvitations`, `sendDistributionReminders`,
 *    `reissueDistributionRecipientLink`, `revokeDistributionRecipient`.
 */
import { LogError, RunInEntityTransaction, type DatabaseProviderBase, type UserInfo } from '@memberjunction/core';
import {
  quoteSqlString,
  type mjBizAppsFormsFormDistributionEntityType,
  type mjBizAppsFormsFormDistributionRecipientEntity,
  type mjBizAppsFormsFormEntityType,
} from '@mj-biz-apps/forms-entities';
import {
  requireEntityTransactions,
  runEngineCall,
  runEngineUnitOfWork,
  saveFailure,
} from '../engines/engine-guards.js';
import { FormDistributionError } from '../engines/FormDistributionEngine.js';
import { getMagicLinkProvisioningConfig, type MagicLinkProvisioningConfig } from '../magic-link/config.js';
import {
  MagicLinkMinterRegistry,
  type IAnonymousMagicLinkMinter,
  type InviteWriteHost,
} from '../magic-link/minter.js';
import {
  recipientInviteParams,
  type RecipientLinkDistribution,
} from '../magic-link/recipient-link-policy.js';
import { FORMS_ENTITY } from '../shared/entity-names.js';
import { isGuid } from '../shared/guid.js';
import {
  composeRecipientEmail,
  getRecipientEmailSender,
  type RecipientEmail,
  type RecipientEmailResult,
} from './RecipientEmailSender.js';
import {
  claimRecipientsForSend,
  describeError,
  loadRecipientEntity,
  lockRecipientRow,
  refundReminderSlot,
  sameClaimStamp,
  saveRecipientOrThrow,
  type ClaimedRecipient,
} from './recipient-claims.js';
import { advanceRecipientStatus } from './recipient-status.js';

export {
  CLAIM_RECIPIENTS_FOR_SEND_PROCEDURE,
  DEFAULT_INVITE_CLAIM_LEASE_SECONDS,
  DEFAULT_RECIPIENT_CLAIM_MAX,
  RECIPIENT_LOCK_ROW_PROCEDURE,
  claimRecipientsForSend,
  lockRecipientRow,
  refundReminderSlot,
  sameClaimStamp,
  type ClaimedRecipient,
  type RecipientSendClaimKind,
} from './recipient-claims.js';

/** A minted personal-link credential pair. */
export interface MintedRecipientInvite {  // case-violation-ok-legacy-back-compat: Legacy exported type contract (>14d) — renaming breaks consumers
  readonly inviteId: string;
  readonly rawToken: string;
}

/** One recipient entry supplied to {@link addDistributionRecipients}. */
export interface AddRecipientEntry {  // case-violation-ok-legacy-back-compat: Legacy exported type contract (>14d) — renaming breaks consumers
  email: string;
  name?: string | null;
  personId?: string | null;
  externalKey?: string | null;
}

/** Input to `AddRecipients`. */
export interface AddRecipientsRequest {  // case-violation-ok-legacy-back-compat: Legacy exported type contract (>14d) — renaming breaks consumers
  distributionId: string;
  recipients: AddRecipientEntry[];
}

/** Result of `AddRecipients`. */
export interface AddRecipientsResult {  // case-violation-ok-legacy-back-compat: Legacy exported type contract (>14d) — renaming breaks consumers
  added: number;
  skipped: number;
}

/** Input to `SendInvitations`. */
export interface SendInvitationsRequest {  // case-violation-ok-legacy-back-compat: Legacy exported type contract (>14d) — renaming breaks consumers
  distributionId: string;
  recipientIds?: string[];
}

/** One recipient's personal link returned by `SendInvitations`. */
export interface RecipientPersonalLink {  // case-violation-ok-legacy-back-compat: Legacy exported type contract (>14d) — renaming breaks consumers
  recipientId: string;
  url: string;
}

/** One email delivery failure returned by `SendInvitations`. */
export interface RecipientSendFailure {  // case-violation-ok-legacy-back-compat: Legacy exported type contract (>14d) — renaming breaks consumers
  recipientId: string;
  email: string;
  error: string;
}

/** Result of `SendInvitations`. */
export interface SendInvitationsResult {  // case-violation-ok-legacy-back-compat: Legacy exported type contract (>14d) — renaming breaks consumers
  /** Invitations actually delivered by a configured email provider. */
  sent: number;
  /** Personal links minted locally without email delivery (no email provider configured). */
  linkOnly: number;
  failed: RecipientSendFailure[];
  links: RecipientPersonalLink[];
}

/** Input to `SendReminders`. */
export interface SendRemindersRequest {  // case-violation-ok-legacy-back-compat: Legacy exported type contract (>14d) — renaming breaks consumers
  distributionId: string;
  now?: Date;
}

/** Result of `SendReminders`. */
export interface SendRemindersResult {  // case-violation-ok-legacy-back-compat: Published exported type contract — preserved for zero-breakage rollout
  /** Reminders actually delivered by a configured email provider. */
  sent: number;
  /** Reminders logged locally without email delivery (no email provider configured). */
  linkOnly: number;
  /** Reminders not delivered (provider failure or an error on the row); each gave its slot back. */
  failed: RecipientSendFailure[];
}

/** Input to `ReissueRecipientLink`. */
export interface ReissueRecipientLinkRequest {  // case-violation-ok-legacy-back-compat: Legacy exported type contract (>14d) — renaming breaks consumers
  recipientId: string;
}

/** Result of `ReissueRecipientLink`. */
export interface ReissueRecipientLinkResult {  // case-violation-ok-legacy-back-compat: Legacy exported type contract (>14d) — renaming breaks consumers
  recipientId: string;
  url: string;
}

/** Input to `RevokeRecipient`. */
export interface RevokeRecipientRequest {  // case-violation-ok-legacy-back-compat: Legacy exported type contract (>14d) — renaming breaks consumers
  recipientId: string;
}

/** Result of `RevokeRecipient`. */
export interface RevokeRecipientResult {  // case-violation-ok-legacy-back-compat: Legacy exported type contract (>14d) — renaming breaks consumers
  recipientId: string;
  status: 'Revoked';
}

type DistributionFacts = Pick<
  mjBizAppsFormsFormDistributionEntityType,
  'ID' | 'FormID' | 'Slug' | 'CloseAt' | 'ReminderIntervalDays' | 'MaxReminders'
>;
type FormNameFacts = Pick<mjBizAppsFormsFormEntityType, 'ID' | 'Name'>;

/** What every claimed row of one send pass shares. */
interface ClaimedSendContext {
  distribution: DistributionFacts;
  slug: string;
  formName: string;
  provider: DatabaseProviderBase;
  user: UserInfo;
}

/** What a row's send learned before it failed, so its failure can name the recipient and keep its link. */
interface RowProgress {
  email: string;
  link: RecipientPersonalLink | null;
}

/** How one claimed invitation row ended. */
type InviteRowOutcome =
  | { kind: 'skipped' }
  | { kind: 'sent' | 'linkOnly'; link: RecipientPersonalLink }
  | { kind: 'failed'; link: RecipientPersonalLink | null; failure: RecipientSendFailure };

/** How one claimed reminder row ended. */
type ReminderRowOutcome = 'sent' | 'linkOnly' | 'skipped' | { failure: RecipientSendFailure };

/**
 * The personal respondent link for a recipient: `${publicUrl}/f/<slug>/i/<InviteToken>`.
 *
 * When `publicUrl` is omitted, reads `process.env.MJAPI_PUBLIC_URL`; when that is also unset, emits
 * the root-relative path `/f/<slug>/i/<InviteToken>` so local copyable links are always non-empty.
 */
export function recipientPersonalUrl(slug: string, inviteToken: string, publicUrl?: string): string {  // case-violation-ok-legacy-back-compat: Legacy public API (>14d) — preserved for backwards compatibility
  const base = (publicUrl ?? process.env.MJAPI_PUBLIC_URL ?? '').trim().replace(/\/+$/, '');
  return `${base}/f/${encodeURIComponent(slug)}/i/${encodeURIComponent(inviteToken)}`;
}

/**
 * Ensure `recipient` holds a minted personal invite: reuses the existing `MagicLinkInviteID` +
 * `InviteToken` when both are already present (so resending after an email failure or copying a
 * personal link never re-mints), and revokes any previous `MagicLinkInviteID` before minting a
 * fresh one otherwise.
 */
export async function ensureRecipientInvite(  // case-violation-ok-legacy-back-compat: Legacy public API (>14d) — preserved for backwards compatibility
  recipient: mjBizAppsFormsFormDistributionRecipientEntity,
  distribution: RecipientLinkDistribution,
  user: UserInfo,
  host?: InviteWriteHost,
  config: MagicLinkProvisioningConfig = getMagicLinkProvisioningConfig(),
): Promise<MintedRecipientInvite> {
  if (recipient.MagicLinkInviteID && recipient.InviteToken) {
    return { inviteId: recipient.MagicLinkInviteID, rawToken: recipient.InviteToken };
  }
  return mintFreshRecipientInvite(recipient, distribution, user, host, config);
}

/**
 * Mint a brand-new personal invite for `recipient` per Task A1's policy and assign it onto the
 * entity. Revokes any previous `MagicLinkInviteID` first so no unrecorded live invite can remain.
 */
export async function mintFreshRecipientInvite(  // case-violation-ok-legacy-back-compat: Legacy public API (>14d) — preserved for backwards compatibility
  recipient: mjBizAppsFormsFormDistributionRecipientEntity,
  distribution: RecipientLinkDistribution,
  user: UserInfo,
  host?: InviteWriteHost,
  config: MagicLinkProvisioningConfig = getMagicLinkProvisioningConfig(),
): Promise<MintedRecipientInvite> {
  const minter = requireRecipientMinter();
  await revokePreviousRecipientInvite(recipient, minter, user, host);
  const params = recipientInviteParams({ ID: recipient.ID, Email: recipient.Email }, distribution, config);
  const minted = await minter.MintAnonymousInvite(params, user, host);
  if (!minted.success || !minted.inviteId || !minted.rawToken) {
    throw new Error(minted.message || `Could not mint a personal magic-link invite for recipient ${recipient.ID}.`);
  }
  recipient.MagicLinkInviteID = minted.inviteId;
  recipient.InviteToken = minted.rawToken;
  return { inviteId: minted.inviteId, rawToken: minted.rawToken };
}

/**
 * Reissue `recipient`'s personal link: revokes the previous `MagicLinkInviteID` (if any) and mints a
 * fresh invite + `InviteToken` in the same unit of work (`host`).
 */
export async function reissueRecipientInvite(  // case-violation-ok-legacy-back-compat: Legacy public API (>14d) — preserved for backwards compatibility
  recipient: mjBizAppsFormsFormDistributionRecipientEntity,
  distribution: RecipientLinkDistribution,
  user: UserInfo,
  host?: InviteWriteHost,
  config: MagicLinkProvisioningConfig = getMagicLinkProvisioningConfig(),
): Promise<MintedRecipientInvite> {
  return mintFreshRecipientInvite(recipient, distribution, user, host, config);
}

async function revokePreviousRecipientInvite(
  recipient: mjBizAppsFormsFormDistributionRecipientEntity,
  minter: IAnonymousMagicLinkMinter,
  user: UserInfo,
  host?: InviteWriteHost,
): Promise<void> {
  if (!recipient.MagicLinkInviteID) {
    return;
  }
  const revoked = await minter.RevokeAnonymousInvite(
    { inviteId: recipient.MagicLinkInviteID, resourceId: recipient.ID },
    user,
    host,
  );
  if (!revoked.success) {
    throw new Error(
      revoked.message ||
        `Could not revoke previous magic-link invite ${recipient.MagicLinkInviteID} for recipient ${recipient.ID}.`,
    );
  }
}

/**
 * Revoke `recipient`'s personal link: revokes their `MagicLinkInviteID` (if any), clears
 * `MagicLinkInviteID` and `InviteToken`, and sets `Status = 'Revoked'` in the same unit of work (`host`).
 */
export async function revokeRecipientInvite(  // case-violation-ok-legacy-back-compat: Legacy public API (>14d) — preserved for backwards compatibility
  recipient: mjBizAppsFormsFormDistributionRecipientEntity,
  user: UserInfo,
  host?: InviteWriteHost,
): Promise<void> {
  if (recipient.MagicLinkInviteID) {
    const minter = requireRecipientMinter();
    const revoked = await minter.RevokeAnonymousInvite(
      { inviteId: recipient.MagicLinkInviteID, resourceId: recipient.ID },
      user,
      host,
    );
    if (!revoked.success) {
      throw new Error(
        revoked.message || `Could not revoke magic-link invite ${recipient.MagicLinkInviteID} for recipient ${recipient.ID}.`,
      );
    }
  }
  recipient.MagicLinkInviteID = null;
  recipient.InviteToken = null;
  // Clear any in-flight send's claim: its settle then no longer finds its stamp and writes nothing.
  recipient.InviteClaimedAt = null;
  recipient.Status = 'Revoked';
}

/**
 * Add recipients to `request.distributionId` row by row; duplicate email addresses (already on the
 * distribution or repeated within `request.recipients`) count as skipped.
 */
export async function addDistributionRecipients(  // case-violation-ok-legacy-back-compat: Legacy public API (>14d) — preserved for backwards compatibility
  request: AddRecipientsRequest,
  provider: DatabaseProviderBase,
  user: UserInfo,
): Promise<AddRecipientsResult> {
  const distributionId = requireGuidArg(request?.distributionId, 'distributionId', 'Adding recipients');
  requireActingUser(user, `Adding recipients to distribution ${distributionId}`);
  if (!Array.isArray(request?.recipients)) {
    throw new FormDistributionError('A list of recipients is required.');
  }
  const validated = validateRecipientEntries(request.recipients);
  return runEngineCall(provider, `[FormDistributionEngine] recipients were not added to distribution ${distributionId}`, async () => {
    await readDistributionFacts(distributionId, provider, user);
    const seen = await readExistingRecipientEmails(distributionId, provider, user);
    let added = 0;
    let skipped = 0;
    for (const entry of validated) {
      const normalized = entry.email.toLowerCase();
      if (seen.has(normalized)) {
        skipped += 1;
        continue;
      }
      const outcome = await insertRecipientRow(distributionId, entry, provider, user);
      seen.add(normalized);
      if (outcome === 'added') added += 1;
      else skipped += 1;
    }
    return { added, skipped };
  });
}

/**
 * Claim due recipients on `request.distributionId`, mint and record each personal invite before
 * sending, and send invitation emails after commit.
 */
export async function sendDistributionInvitations(  // case-violation-ok-legacy-back-compat: Legacy public API (>14d) — preserved for backwards compatibility
  request: SendInvitationsRequest,
  provider: DatabaseProviderBase,
  user: UserInfo,
): Promise<SendInvitationsResult> {
  const distributionId = requireGuidArg(request?.distributionId, 'distributionId', 'Sending invitations');
  requireActingUser(user, `Sending invitations for distribution ${distributionId}`);
  const recipientIds = normalizeOptionalGuidFilter(request?.recipientIds, 'recipientIds');
  // Each claimed row's ownership check holds only under the row lock, which lasts only as long as
  // the row's transaction: without entity transactions the check would be a bare read-then-act.
  requireEntityTransactions(provider, `Sending invitations for distribution ${distributionId}`);
  return runEngineCall(provider, `[FormDistributionEngine] invitations were not sent for distribution ${distributionId}`, async () => {
    const { distribution, slug, form } = await readDistributionWithForm(distributionId, provider, user);
    const claims = await claimRecipientsForSend(provider, { distributionId, kind: 'invite', recipientIds }, user);
    const ctx: ClaimedSendContext = { distribution, slug, formName: form.Name, provider, user };
    const result: SendInvitationsResult = { sent: 0, linkOnly: 0, failed: [], links: [] };
    for (const claim of claims) {
      tallyInvite(result, await inviteClaimedRecipientSafely(claim, ctx));
    }
    return result;
  });
}

/**
 * Claim due non-responders on `request.distributionId` via `spClaimRecipientsForSend` and send
 * reminder emails reusing each recipient's personal link.
 */
export async function sendDistributionReminders(  // case-violation-ok-legacy-back-compat: Legacy public API (>14d) — preserved for backwards compatibility
  request: SendRemindersRequest,
  provider: DatabaseProviderBase,
  user: UserInfo,
): Promise<SendRemindersResult> {
  const distributionId = requireGuidArg(request?.distributionId, 'distributionId', 'Sending reminders');
  requireActingUser(user, `Sending reminders for distribution ${distributionId}`);
  requireEntityTransactions(provider, `Sending reminders for distribution ${distributionId}`);
  return runEngineCall(provider, `[FormDistributionEngine] reminders were not sent for distribution ${distributionId}`, async () => {
    const { distribution, slug, form } = await readDistributionWithForm(distributionId, provider, user);
    const intervalDays = distribution.ReminderIntervalDays ?? 0;
    const now = request.now ?? new Date();
    const cutoff = intervalDays > 0 ? new Date(now.getTime() - intervalDays * 86_400_000) : null;
    const claims = await claimRecipientsForSend(provider, { distributionId, kind: 'reminder', cutoff }, user);
    const ctx: ClaimedSendContext = { distribution, slug, formName: form.Name, provider, user };
    const result: SendRemindersResult = { sent: 0, linkOnly: 0, failed: [] };
    for (const claim of claims) {
      const outcome = await remindClaimedRecipientSafely(claim, ctx);
      if (outcome === 'sent') result.sent += 1;
      else if (outcome === 'linkOnly') result.linkOnly += 1;
      else if (outcome !== 'skipped') result.failed.push(outcome.failure);
    }
    return result;
  });
}

/**
 * Reissue a recipient's personal link: revokes their previous `MagicLinkInviteID` and mints a new
 * `InviteToken` in the same unit of work.
 */
export async function reissueDistributionRecipientLink(  // case-violation-ok-legacy-back-compat: Legacy public API (>14d) — preserved for backwards compatibility
  request: ReissueRecipientLinkRequest,
  provider: DatabaseProviderBase,
  user: UserInfo,
): Promise<ReissueRecipientLinkResult> {
  const recipientId = requireGuidArg(request?.recipientId, 'recipientId', 'Reissuing a recipient link');
  requireActingUser(user, `Reissuing link for recipient ${recipientId}`);
  requireEntityTransactions(provider, `Reissuing link for recipient ${recipientId}`);
  return runEngineUnitOfWork(
    provider,
    `[FormDistributionEngine] personal link for recipient ${recipientId} was not reissued`,
    async () => {
      // The row lock first: a claimed send minting this row waits for us, or we wait for it.
      await lockRecipientRow(provider, recipientId, user);
      const recipient = await loadRecipientEntity(recipientId, provider, user);
      if (recipient.Status === 'Revoked') {
        throw new FormDistributionError(`Recipient ${recipientId} is revoked, so their personal link cannot be reissued.`);
      }
      const distribution = await readDistributionFacts(recipient.FormDistributionID, provider, user);
      if (!distribution.Slug) {
        throw new FormDistributionError(`Distribution ${distribution.ID} has no slug, so a personal link cannot be built.`);
      }
      const minted = await reissueRecipientInvite(recipient, distribution, user, provider);
      if (!(await recipient.Save())) {
        throw new FormDistributionError(`Could not save reissued personal link for recipient ${recipientId}.`, {
          fault: true,
          logDetail: saveFailure(recipient),
        });
      }
      return {
        recipientId: recipient.ID,
        url: recipientPersonalUrl(distribution.Slug, minted.rawToken),
      };
    },
  );
}

/**
 * Revoke a recipient's personal link: revokes their `MagicLinkInviteID`, clears `InviteToken`, and
 * marks the recipient `Revoked` in the same unit of work.
 *
 * Unlike {@link reissueDistributionRecipientLink} — which replaces the invite without ending any
 * session already open from the old link, because a respondent session carries only its resource id
 * (`FormDistributionRecipient.ID`) and not its invite id — revoking marks the row `Revoked` and
 * stops every open session on every respondent path.
 */
export async function revokeDistributionRecipient(  // case-violation-ok-legacy-back-compat: Legacy public API (>14d) — preserved for backwards compatibility
  request: RevokeRecipientRequest,
  provider: DatabaseProviderBase,
  user: UserInfo,
): Promise<RevokeRecipientResult> {
  const recipientId = requireGuidArg(request?.recipientId, 'recipientId', 'Revoking a recipient');
  requireActingUser(user, `Revoking recipient ${recipientId}`);
  requireEntityTransactions(provider, `Revoking recipient ${recipientId}`);
  return runEngineUnitOfWork(
    provider,
    `[FormDistributionEngine] recipient ${recipientId} was not revoked`,
    async () => {
      // The row lock first: a claimed send minting this row finishes (or has not started) before the
      // revoke reads it, so a Revoked row can never end up holding a token the send minted.
      await lockRecipientRow(provider, recipientId, user);
      const recipient = await loadRecipientEntity(recipientId, provider, user);
      await revokeRecipientInvite(recipient, user, provider);
      if (!(await recipient.Save())) {
        throw new FormDistributionError(`Could not save revocation for recipient ${recipientId}.`, {
          fault: true,
          logDetail: saveFailure(recipient),
        });
      }
      return { recipientId: recipient.ID, status: 'Revoked' };
    },
  );
}

/**
 * One claimed invitation row, isolated: whatever it throws becomes this row's failure (naming the
 * recipient, with an empty email when the row could not be read) and the loop goes on.
 */
async function inviteClaimedRecipientSafely(claim: ClaimedRecipient, ctx: ClaimedSendContext): Promise<InviteRowOutcome> {
  const progress: RowProgress = { email: '', link: null };
  try {
    return await inviteOneClaimedRecipient(claim, ctx, progress);
  } catch (err) {
    LogError(`[FormDistributionEngine] invitation for recipient ${claim.id} failed: ${describeError(err)}`);
    const error = err instanceof Error ? err.message : String(err);
    return { kind: 'failed', link: progress.link, failure: { recipientId: claim.id, email: progress.email, error } };
  }
}

function tallyInvite(result: SendInvitationsResult, outcome: InviteRowOutcome): void {
  if (outcome.kind === 'skipped') return;
  if (outcome.link) result.links.push(outcome.link);
  if (outcome.kind === 'failed') result.failed.push(outcome.failure);
  else if (outcome.kind === 'linkOnly') result.linkOnly += 1;
  else result.sent += 1;
}

async function inviteOneClaimedRecipient(
  claim: ClaimedRecipient,
  ctx: ClaimedSendContext,
  progress: RowProgress,
): Promise<InviteRowOutcome> {
  const minted = await mintClaimedInvite(claim, ctx, progress);
  if (!minted) {
    return { kind: 'skipped' };
  }
  const { recipient, invite, leaseStamp } = minted;
  const link: RecipientPersonalLink = { recipientId: recipient.ID, url: recipientPersonalUrl(ctx.slug, invite.rawToken) };
  progress.link = link;
  const delivery = await safeSendEmail(
    composeRecipientEmail({ kind: 'invite', recipientId: recipient.ID, email: recipient.Email, name: recipient.Name, formName: ctx.formName, url: link.url }),
  );
  await settleInviteDeliveryLogged(claim.id, leaseStamp, delivery, ctx);
  if (delivery.delivered) return { kind: 'sent', link };
  if (delivery.skipped) return { kind: 'linkOnly', link };
  return { kind: 'failed', link, failure: { recipientId: recipient.ID, email: recipient.Email, error: delivery.detail } };
}

/**
 * Under the recipient row lock: skip a row that was revoked or whose claim is no longer this one
 * (another claim took it over, or a finished send released it); otherwise mint or reuse its invite,
 * advance it to `Invited` and **renew the lease** (`InviteClaimedAt = now`), so a re-claim can only
 * happen a full lease after this row's commit — not after the batch's claim. `null` means skipped.
 */
async function mintClaimedInvite(
  claim: ClaimedRecipient,
  ctx: ClaimedSendContext,
  progress: RowProgress,
): Promise<{ recipient: mjBizAppsFormsFormDistributionRecipientEntity; invite: MintedRecipientInvite; leaseStamp: Date } | null> {
  return RunInEntityTransaction(ctx.provider, async () => {
    await lockRecipientRow(ctx.provider, claim.id, ctx.user);
    const row = await loadRecipientEntity(claim.id, ctx.provider, ctx.user);
    progress.email = row.Email;
    if (row.Status === 'Revoked' || !sameClaimStamp(row.InviteClaimedAt, claim.claimedAt)) {
      return null;
    }
    const invite = await ensureRecipientInvite(row, ctx.distribution, ctx.user, ctx.provider);
    advanceRecipientStatus(row, 'Invited');
    const leaseStamp = new Date();
    row.InviteClaimedAt = leaseStamp;
    await saveRecipientOrThrow(row, `Could not record personal invite for recipient ${row.ID}.`);
    return { recipient: row, invite, leaseStamp };
  });
}

/**
 * Settle a send whose email outcome is already decided. A settle that fails is logged with the
 * recipient id and does not change how the row is reported: an invitation that was delivered was
 * delivered. The row keeps its lease stamp, so it is sent once more after the lease expires —
 * at-least-once, never silently dropped.
 */
async function settleInviteDeliveryLogged(
  recipientId: string,
  leaseStamp: Date,
  delivery: RecipientEmailResult,
  ctx: ClaimedSendContext,
): Promise<void> {
  try {
    await settleInviteDelivery(recipientId, leaseStamp, delivery, ctx);
  } catch (err) {
    LogError(`[FormDistributionEngine] the send outcome of recipient ${recipientId} was not recorded; it will be re-sent after the claim lease: ${describeError(err)}`);
  }
}

/**
 * After the send, in a transaction of its own under the row lock: record `LastSendError` and release
 * the claim — only while the row still carries this send's lease. Otherwise write nothing, so another
 * caller's claim is never wiped.
 */
async function settleInviteDelivery(
  recipientId: string,
  leaseStamp: Date,
  delivery: RecipientEmailResult,
  ctx: ClaimedSendContext,
): Promise<void> {
  await RunInEntityTransaction(ctx.provider, async () => {
    await lockRecipientRow(ctx.provider, recipientId, ctx.user);
    const row = await loadRecipientEntity(recipientId, ctx.provider, ctx.user);
    if (!sameClaimStamp(row.InviteClaimedAt, leaseStamp)) {
      return;
    }
    row.LastSendError = delivery.delivered || delivery.skipped ? null : delivery.detail;
    row.InviteClaimedAt = null;
    await saveRecipientOrThrow(row, `Could not record send outcome for recipient ${row.ID}.`);
  });
}

/**
 * One claimed reminder row, isolated: whatever it throws gives the slot back and becomes this row's
 * failure, and the loop goes on.
 */
async function remindClaimedRecipientSafely(claim: ClaimedRecipient, ctx: ClaimedSendContext): Promise<ReminderRowOutcome> {
  const progress: RowProgress = { email: '', link: null };
  try {
    return await remindOneClaimedRecipient(claim, ctx, progress);
  } catch (err) {
    LogError(`[FormDistributionEngine] reminder for recipient ${claim.id} failed: ${describeError(err)}`);
    await refundReminderSlot(claim, ctx.provider, ctx.user);
    const error = err instanceof Error ? err.message : String(err);
    return { failure: { recipientId: claim.id, email: progress.email, error } };
  }
}

/**
 * Send one claimed reminder. A reminder never writes `LastSendError` (so a failed reminder cannot
 * make `SendInvitations` re-send the invitation); any outcome but delivery or link-only gives the
 * slot back.
 */
async function remindOneClaimedRecipient(
  claim: ClaimedRecipient,
  ctx: ClaimedSendContext,
  progress: RowProgress,
): Promise<ReminderRowOutcome> {
  const prepared = await prepareClaimedReminder(claim, ctx, progress);
  if (prepared === 'not-owned') return 'skipped';
  if (prepared === 'revoked') {
    await refundReminderSlot(claim, ctx.provider, ctx.user);
    return 'skipped';
  }
  const { recipient, invite } = prepared;
  const url = recipientPersonalUrl(ctx.slug, invite.rawToken);
  const delivery = await safeSendEmail(
    composeRecipientEmail({ kind: 'reminder', recipientId: recipient.ID, email: recipient.Email, name: recipient.Name, formName: ctx.formName, url }),
  );
  if (delivery.delivered) return 'sent';
  if (delivery.skipped) return 'linkOnly';
  await refundReminderSlot(claim, ctx.provider, ctx.user);
  return { failure: { recipientId: recipient.ID, email: recipient.Email, error: delivery.detail } };
}

/**
 * Under the recipient row lock: a revoked row, or one whose `LastReminderAt` is no longer this
 * claim's stamp, is not reminded; otherwise reuse (or, if it has none, mint and record) its invite.
 */
async function prepareClaimedReminder(
  claim: ClaimedRecipient,
  ctx: ClaimedSendContext,
  progress: RowProgress,
): Promise<{ recipient: mjBizAppsFormsFormDistributionRecipientEntity; invite: MintedRecipientInvite } | 'revoked' | 'not-owned'> {
  return RunInEntityTransaction(ctx.provider, async () => {
    await lockRecipientRow(ctx.provider, claim.id, ctx.user);
    const row = await loadRecipientEntity(claim.id, ctx.provider, ctx.user);
    progress.email = row.Email;
    if (row.Status === 'Revoked') return 'revoked';
    if (!sameClaimStamp(row.LastReminderAt, claim.claimedAt)) return 'not-owned';
    const hadToken = Boolean(row.MagicLinkInviteID && row.InviteToken);
    const invite = await ensureRecipientInvite(row, ctx.distribution, ctx.user, ctx.provider);
    if (!hadToken) {
      await saveRecipientOrThrow(row, `Could not record personal invite for recipient ${row.ID}.`);
    }
    return { recipient: row, invite };
  });
}

async function safeSendEmail(email: RecipientEmail): Promise<RecipientEmailResult> {
  try {
    return await getRecipientEmailSender().send(email);
  } catch (err) {
    return {
      delivered: false,
      detail: err instanceof Error ? err.message : String(err),
    };
  }
}

function validateRecipientEntries(entries: AddRecipientEntry[]): AddRecipientEntry[] {
  return entries.map((entry, idx) => {
    const email = typeof entry?.email === 'string' ? entry.email.trim() : '';
    if (!email) {
      throw new FormDistributionError(`Recipient at index ${idx} is missing an email address.`);
    }
    const personId = entry.personId != null && entry.personId.trim() !== '' ? entry.personId.trim() : null;
    if (personId && !isGuid(personId)) {
      throw new FormDistributionError(`Recipient "${email}" has an invalid PersonID.`);
    }
    return {
      email,
      name: entry.name?.trim() || null,
      personId,
      externalKey: entry.externalKey?.trim() || null,
    };
  });
}

async function readExistingRecipientEmails(
  distributionId: string,
  provider: DatabaseProviderBase,
  user: UserInfo,
): Promise<Set<string>> {
  const read = await provider.RunView<{ Email: string }>(
    {
      EntityName: FORMS_ENTITY.DistributionRecipient,
      ExtraFilter: `FormDistributionID=${quoteSqlString(distributionId)}`,
      Fields: ['Email'],
      ResultType: 'simple',
      IgnoreMaxRows: true,
      BypassCache: true,
    },
    user,
  );
  if (!read.Success) {
    throw new FormDistributionError(`Could not read recipients of distribution ${distributionId}.`, {
      fault: true,
      logDetail: read.ErrorMessage || 'no detail',
    });
  }
  return new Set((read.Results ?? []).map((r) => (r.Email ?? '').trim().toLowerCase()).filter(Boolean));
}

async function insertRecipientRow(
  distributionId: string,
  entry: AddRecipientEntry,
  provider: DatabaseProviderBase,
  user: UserInfo,
): Promise<'added' | 'skipped'> {
  const row = await provider.GetEntityObject<mjBizAppsFormsFormDistributionRecipientEntity>(
    FORMS_ENTITY.DistributionRecipient,
    user,
  );
  row.NewRecord();
  row.FormDistributionID = distributionId;
  row.Email = entry.email;
  row.Name = entry.name ?? null;
  row.PersonID = entry.personId ?? null;
  row.ExternalKey = entry.externalKey ?? null;
  row.Status = 'Pending';
  row.ReminderCount = 0;
  if (await row.Save()) {
    return 'added';
  }
  const detail = saveFailure(row);
  if (/UQ_FormDistributionRecipient_Email|duplicate key|unique constraint/i.test(detail)) {
    return 'skipped';
  }
  throw new FormDistributionError(`Could not add recipient "${entry.email}" to distribution ${distributionId}.`, {
    fault: true,
    logDetail: detail,
  });
}

async function readDistributionFacts(
  distributionId: string,
  provider: DatabaseProviderBase,
  user: UserInfo,
): Promise<DistributionFacts> {
  const read = await provider.RunView<DistributionFacts>(
    {
      EntityName: FORMS_ENTITY.FormDistribution,
      ExtraFilter: `ID=${quoteSqlString(distributionId)}`,
      Fields: ['ID', 'FormID', 'Slug', 'CloseAt', 'ReminderIntervalDays', 'MaxReminders'],
      ResultType: 'simple',
      BypassCache: true,
    },
    user,
  );
  if (!read.Success) {
    throw new FormDistributionError(`Could not read distribution ${distributionId}.`, {
      fault: true,
      logDetail: read.ErrorMessage || 'no detail',
    });
  }
  const [dist] = read.Results ?? [];
  if (!dist) {
    throw new FormDistributionError(`Distribution ${distributionId} does not exist.`);
  }
  return dist;
}

async function readDistributionWithForm(
  distributionId: string,
  provider: DatabaseProviderBase,
  user: UserInfo,
): Promise<{ distribution: DistributionFacts; slug: string; form: FormNameFacts }> {
  const distribution = await readDistributionFacts(distributionId, provider, user);
  const slug = distribution.Slug?.trim() ?? '';
  if (!slug) {
    throw new FormDistributionError(`Distribution ${distributionId} has no slug, so personal links cannot be built.`);
  }
  const formRead = await provider.RunView<FormNameFacts>(
    {
      EntityName: FORMS_ENTITY.Form,
      ExtraFilter: `ID=${quoteSqlString(distribution.FormID)}`,
      Fields: ['ID', 'Name'],
      ResultType: 'simple',
      BypassCache: true,
    },
    user,
  );
  if (!formRead.Success || !formRead.Results?.[0]) {
    throw new FormDistributionError(`Could not read form ${distribution.FormID} for distribution ${distributionId}.`, {
      fault: true,
      logDetail: formRead.ErrorMessage || 'form not found',
    });
  }
  return { distribution, slug, form: formRead.Results[0] };
}

function requireGuidArg(value: string | undefined, field: string, what: string): string {
  const trimmed = value?.trim() ?? '';
  if (!trimmed) {
    throw new FormDistributionError(`${what} requires ${field}.`);
  }
  if (!isGuid(trimmed)) {
    throw new FormDistributionError(`${what} requires a valid GUID for ${field}.`);
  }
  return trimmed;
}

function normalizeOptionalGuidFilter(ids: string[] | undefined, field: string): string[] | undefined {
  if (!ids || ids.length === 0) {
    return undefined;
  }
  const seen = new Set<string>();
  const normalized: string[] = [];
  for (const raw of ids) {
    const trimmed = typeof raw === 'string' ? raw.trim() : '';
    if (!isGuid(trimmed)) {
      throw new FormDistributionError(`Every entry in ${field} must be a valid GUID.`);
    }
    const key = trimmed.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      normalized.push(trimmed);
    }
  }
  return normalized;
}

function requireActingUser(user: UserInfo | undefined, what: string): asserts user is UserInfo {
  if (!user) {
    throw new FormDistributionError(`${what} needs the acting user; none was given.`);
  }
}

function requireRecipientMinter(): IAnonymousMagicLinkMinter {
  const minter = MagicLinkMinterRegistry.Instance.Minter;
  if (!minter) {
    throw new Error('No magic-link minter is registered on this host, so personal recipient links cannot be provisioned.');
  }
  return minter;
}
