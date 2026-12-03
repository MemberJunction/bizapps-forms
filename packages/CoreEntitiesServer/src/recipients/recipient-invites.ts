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
import { RunInEntityTransaction, type DatabaseProviderBase, type UserInfo } from '@memberjunction/core';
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
import { formsProcedureCall } from '../shared/forms-procedure.js';
import { isGuid } from '../shared/guid.js';
import {
  composeRecipientEmail,
  getRecipientEmailSender,
  type RecipientEmail,
  type RecipientEmailResult,
} from './RecipientEmailSender.js';
import { advanceRecipientStatus } from './recipient-status.js';

/** The stored procedure that atomically claims due recipients for invitation or reminder sends (V202612021200). */
export const CLAIM_RECIPIENTS_FOR_SEND_PROCEDURE = 'spClaimRecipientsForSend';

/** Default batch cap passed to `spClaimRecipientsForSend`. */
export const DEFAULT_RECIPIENT_CLAIM_MAX = 500;

/** Default invite claim lease duration in seconds (10 minutes) passed to `spClaimRecipientsForSend`. */
export const DEFAULT_INVITE_CLAIM_LEASE_SECONDS = 600;

/** Which send pass is claiming recipients. */
export type RecipientSendClaimKind = 'invite' | 'reminder';

/** A minted personal-link credential pair. */
export interface MintedRecipientInvite {
  readonly inviteId: string;
  readonly rawToken: string;
}

/** One recipient entry supplied to {@link addDistributionRecipients}. */
export interface AddRecipientEntry {
  email: string;
  name?: string | null;
  personId?: string | null;
  externalKey?: string | null;
}

/** Input to `AddRecipients`. */
export interface AddRecipientsRequest {
  distributionId: string;
  recipients: AddRecipientEntry[];
}

/** Result of `AddRecipients`. */
export interface AddRecipientsResult {
  added: number;
  skipped: number;
}

/** Input to `SendInvitations`. */
export interface SendInvitationsRequest {
  distributionId: string;
  recipientIds?: string[];
}

/** One recipient's personal link returned by `SendInvitations`. */
export interface RecipientPersonalLink {
  recipientId: string;
  url: string;
}

/** One email delivery failure returned by `SendInvitations`. */
export interface RecipientSendFailure {
  recipientId: string;
  email: string;
  error: string;
}

/** Result of `SendInvitations`. */
export interface SendInvitationsResult {
  /** Invitations actually delivered by a configured email provider. */
  sent: number;
  /** Personal links minted locally without email delivery (no email provider configured). */
  linkOnly: number;
  failed: RecipientSendFailure[];
  links: RecipientPersonalLink[];
}

/** Input to `SendReminders`. */
export interface SendRemindersRequest {
  distributionId: string;
  now?: Date;
}

/** Result of `SendReminders`. */
export interface SendRemindersResult {
  /** Reminders actually delivered by a configured email provider. */
  sent: number;
  /** Reminders logged locally without email delivery (no email provider configured). */
  linkOnly: number;
}

/** Input to `ReissueRecipientLink`. */
export interface ReissueRecipientLinkRequest {
  recipientId: string;
}

/** Result of `ReissueRecipientLink`. */
export interface ReissueRecipientLinkResult {
  recipientId: string;
  url: string;
}

/** Input to `RevokeRecipient`. */
export interface RevokeRecipientRequest {
  recipientId: string;
}

/** Result of `RevokeRecipient`. */
export interface RevokeRecipientResult {
  recipientId: string;
  status: 'Revoked';
}

type DistributionFacts = Pick<
  mjBizAppsFormsFormDistributionEntityType,
  'ID' | 'FormID' | 'Slug' | 'CloseAt' | 'ReminderIntervalDays' | 'MaxReminders'
>;
type FormNameFacts = Pick<mjBizAppsFormsFormEntityType, 'ID' | 'Name'>;

/**
 * The personal respondent link for a recipient: `${publicUrl}/f/<slug>/i/<InviteToken>`.
 *
 * When `publicUrl` is omitted, reads `process.env.MJAPI_PUBLIC_URL`; when that is also unset, emits
 * the root-relative path `/f/<slug>/i/<InviteToken>` so local copyable links are always non-empty.
 */
export function recipientPersonalUrl(slug: string, inviteToken: string, publicUrl?: string): string {
  const base = (publicUrl ?? process.env.MJAPI_PUBLIC_URL ?? '').trim().replace(/\/+$/, '');
  return `${base}/f/${encodeURIComponent(slug)}/i/${encodeURIComponent(inviteToken)}`;
}

/**
 * Atomically claim due recipients on `distributionId` for an `'invite'` or `'reminder'` send via
 * `spClaimRecipientsForSend`, stamping `InvitedAt`/`InviteClaimedAt` or
 * `LastReminderAt`/`ReminderCount` in the same statement so concurrent sends never double-mint or
 * double-email. Returns the claimed recipient IDs.
 */
export async function claimRecipientsForSend(
  provider: DatabaseProviderBase,
  args: {
    distributionId: string;
    kind: RecipientSendClaimKind;
    cutoff?: Date | null;
    max?: number;
    leaseSeconds?: number;
    recipientIds?: string[];
  },
  contextUser: UserInfo,
): Promise<string[]> {
  if (provider.PlatformKey === 'postgresql') {
    throw new Error('Recipient invitation and reminder claims are not supported on PostgreSQL: spClaimRecipientsForSend has no PostgreSQL twin.');
  }
  const recipientIdsJson =
    args.recipientIds && args.recipientIds.length > 0 ? JSON.stringify(args.recipientIds) : null;
  const call = formsProcedureCall(provider, FORMS_ENTITY.DistributionRecipient, CLAIM_RECIPIENTS_FOR_SEND_PROCEDURE, {
    DistributionID: args.distributionId,
    Kind: args.kind,
    Cutoff: args.cutoff ? args.cutoff.toISOString() : null,
    Max: args.max ?? DEFAULT_RECIPIENT_CLAIM_MAX,
    LeaseSeconds: args.leaseSeconds ?? DEFAULT_INVITE_CLAIM_LEASE_SECONDS,
    RecipientIDs: recipientIdsJson,
  });
  const rows = await provider.ExecuteSQL<{ ID?: string }>(call, undefined, undefined, contextUser);
  return (rows ?? []).map((r) => r.ID).filter((id): id is string => typeof id === 'string' && id.trim().length > 0);
}

/**
 * Ensure `recipient` holds a minted personal invite: reuses the existing `MagicLinkInviteID` +
 * `InviteToken` when both are already present (so resending after an email failure or copying a
 * personal link never re-mints), and revokes any previous `MagicLinkInviteID` before minting a
 * fresh one otherwise.
 */
export async function ensureRecipientInvite(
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
export async function mintFreshRecipientInvite(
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
export async function reissueRecipientInvite(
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
export async function revokeRecipientInvite(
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
  recipient.Status = 'Revoked';
}

/**
 * Add recipients to `request.distributionId` row by row; duplicate email addresses (already on the
 * distribution or repeated within `request.recipients`) count as skipped.
 */
export async function addDistributionRecipients(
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
export async function sendDistributionInvitations(
  request: SendInvitationsRequest,
  provider: DatabaseProviderBase,
  user: UserInfo,
): Promise<SendInvitationsResult> {
  const distributionId = requireGuidArg(request?.distributionId, 'distributionId', 'Sending invitations');
  requireActingUser(user, `Sending invitations for distribution ${distributionId}`);
  const recipientIds = normalizeOptionalGuidFilter(request?.recipientIds, 'recipientIds');
  return runEngineCall(provider, `[FormDistributionEngine] invitations were not sent for distribution ${distributionId}`, async () => {
    const { distribution, slug, form } = await readDistributionWithForm(distributionId, provider, user);
    const claimedIds = await claimRecipientsForSend(
      provider,
      { distributionId, kind: 'invite', recipientIds },
      user,
    );
    let sent = 0;
    let linkOnly = 0;
    const failed: RecipientSendFailure[] = [];
    const links: RecipientPersonalLink[] = [];
    for (const recipientId of claimedIds) {
      const outcome = await inviteOneClaimedRecipient(recipientId, distribution, slug, form.Name, provider, user);
      links.push(outcome.link);
      if (outcome.failure) failed.push(outcome.failure);
      else if (outcome.linkOnly) linkOnly += 1;
      else sent += 1;
    }
    return { sent, linkOnly, failed, links };
  });
}

/**
 * Claim due non-responders on `request.distributionId` via `spClaimRecipientsForSend` and send
 * reminder emails reusing each recipient's personal link.
 */
export async function sendDistributionReminders(
  request: SendRemindersRequest,
  provider: DatabaseProviderBase,
  user: UserInfo,
): Promise<SendRemindersResult> {
  const distributionId = requireGuidArg(request?.distributionId, 'distributionId', 'Sending reminders');
  requireActingUser(user, `Sending reminders for distribution ${distributionId}`);
  return runEngineCall(provider, `[FormDistributionEngine] reminders were not sent for distribution ${distributionId}`, async () => {
    const { distribution, slug, form } = await readDistributionWithForm(distributionId, provider, user);
    const intervalDays = distribution.ReminderIntervalDays ?? 0;
    const now = request.now ?? new Date();
    const cutoff = intervalDays > 0 ? new Date(now.getTime() - intervalDays * 86_400_000) : null;
    const claimedIds = await claimRecipientsForSend(provider, { distributionId, kind: 'reminder', cutoff }, user);
    let sent = 0;
    let linkOnly = 0;
    for (const recipientId of claimedIds) {
      const outcome = await remindOneClaimedRecipient(recipientId, distribution, slug, form.Name, provider, user);
      if (outcome === 'sent') sent += 1;
      else if (outcome === 'linkOnly') linkOnly += 1;
    }
    return { sent, linkOnly };
  });
}

/**
 * Reissue a recipient's personal link: revokes their previous `MagicLinkInviteID` and mints a new
 * `InviteToken` in the same unit of work.
 */
export async function reissueDistributionRecipientLink(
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
export async function revokeDistributionRecipient(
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

async function inviteOneClaimedRecipient(
  recipientId: string,
  distribution: DistributionFacts,
  slug: string,
  formName: string,
  provider: DatabaseProviderBase,
  user: UserInfo,
): Promise<{ link: RecipientPersonalLink; linkOnly: boolean; failure?: RecipientSendFailure }> {
  const { recipient, invite } = await RunInEntityTransaction(provider, async () => {
    const row = await loadRecipientEntity(recipientId, provider, user);
    const minted = await ensureRecipientInvite(row, distribution, user, provider);
    advanceRecipientStatus(row, 'Invited');
    if (!(await row.Save())) {
      throw new FormDistributionError(`Could not record personal invite for recipient ${row.ID}.`, {
        fault: true,
        logDetail: saveFailure(row),
      });
    }
    return { recipient: row, invite: minted };
  });
  const url = recipientPersonalUrl(slug, invite.rawToken);
  const link: RecipientPersonalLink = { recipientId: recipient.ID, url };
  const email = composeRecipientEmail({
    kind: 'invite',
    recipientId: recipient.ID,
    email: recipient.Email,
    name: recipient.Name,
    formName,
    url,
  });
  const delivery = await safeSendEmail(email);
  await settleRecipientEmailDelivery(recipient, delivery, true);
  if (delivery.delivered) {
    return { link, linkOnly: false };
  }
  if (delivery.skipped) {
    return { link, linkOnly: true };
  }
  return {
    link,
    linkOnly: false,
    failure: { recipientId: recipient.ID, email: recipient.Email, error: delivery.detail },
  };
}

async function remindOneClaimedRecipient(
  recipientId: string,
  distribution: DistributionFacts,
  slug: string,
  formName: string,
  provider: DatabaseProviderBase,
  user: UserInfo,
): Promise<'sent' | 'linkOnly' | 'failed'> {
  const { recipient, invite } = await RunInEntityTransaction(provider, async () => {
    const row = await loadRecipientEntity(recipientId, provider, user);
    const hadToken = Boolean(row.MagicLinkInviteID && row.InviteToken);
    const minted = await ensureRecipientInvite(row, distribution, user, provider);
    if (!hadToken && !(await row.Save())) {
      throw new FormDistributionError(`Could not record personal invite for recipient ${row.ID}.`, {
        fault: true,
        logDetail: saveFailure(row),
      });
    }
    return { recipient: row, invite: minted };
  });
  const url = recipientPersonalUrl(slug, invite.rawToken);
  const email = composeRecipientEmail({
    kind: 'reminder',
    recipientId: recipient.ID,
    email: recipient.Email,
    name: recipient.Name,
    formName,
    url,
  });
  const delivery = await safeSendEmail(email);
  await settleRecipientEmailDelivery(recipient, delivery);
  if (delivery.delivered) return 'sent';
  if (delivery.skipped) return 'linkOnly';
  return 'failed';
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

async function settleRecipientEmailDelivery(
  recipient: mjBizAppsFormsFormDistributionRecipientEntity,
  delivery: RecipientEmailResult,
  releaseInviteClaim = false,
): Promise<void> {
  const nextError = delivery.delivered || delivery.skipped ? null : delivery.detail;
  const errorChanged = (recipient.LastSendError ?? null) !== nextError;
  const claimChanged = releaseInviteClaim && recipient.InviteClaimedAt != null;
  if (!errorChanged && !claimChanged) {
    return;
  }
  recipient.LastSendError = nextError;
  if (releaseInviteClaim) {
    recipient.InviteClaimedAt = null;
  }
  if (!(await recipient.Save())) {
    throw new FormDistributionError(`Could not record send outcome for recipient ${recipient.ID}.`, {
      fault: true,
      logDetail: saveFailure(recipient),
    });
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

async function loadRecipientEntity(
  recipientId: string,
  provider: DatabaseProviderBase,
  user: UserInfo,
): Promise<mjBizAppsFormsFormDistributionRecipientEntity> {
  const entity = await provider.GetEntityObject<mjBizAppsFormsFormDistributionRecipientEntity>(
    FORMS_ENTITY.DistributionRecipient,
    user,
  );
  if (!(await entity.Load(recipientId))) {
    throw new FormDistributionError(`Recipient ${recipientId} does not exist.`);
  }
  return entity;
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
