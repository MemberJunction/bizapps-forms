/**
 * The personal-link policy for `FormDistributionRecipient` invites — one place that says what a
 * recipient's link is, so every writer (invite, reissue, reminder, the distribution's own save)
 * mints and maintains it the same way.
 *
 *  - **Scope:** the invite's `ResourceID` is the RECIPIENT's id, never the distribution's. That is
 *    what lets the respondent scope name one person's response, and what the CloseAt sync below
 *    finds the invites by.
 *  - **Uses:** `FORMS_RECIPIENT_LINK_MAX_USES`, default 1000. A personal link is opened by mail
 *    scanners (which pre-fetch every URL in a message) and then by the person on a phone and a
 *    laptop; 1 would burn on the scanner, and a public link's million would make a forwarded
 *    personal link indistinguishable from a public one.
 *  - **Expiry:** the distribution's `CloseAt`, and nothing else (null = never). The host-wide
 *    `FORMS_MAGICLINK_EXPIRY_HOURS` ceiling is for anonymous public links; a personal link has to
 *    live exactly as long as the survey is open, or reminders send links that no longer work.
 *  - **Date changes never re-mint.** Moving `CloseAt` rewrites the live invites' `ExpiresAt` in
 *    one set-based statement inside the distribution save's own transaction
 *    ({@link recipientInviteExpirySyncStatement}); the raw tokens already in inboxes keep working.
 *    Only an explicit reissue replaces a recipient's token.
 */
import type { DatabaseProviderBase } from '@memberjunction/core';
import { quoteSqlString, type mjBizAppsFormsFormDistributionEntityType } from '@mj-biz-apps/forms-entities';

import { FORMS_ENTITY } from '../shared/entity-names.js';
import { procedureCallInSchema } from '../shared/forms-procedure.js';
import type { MagicLinkProvisioningConfig } from './config.js';
import type { MintAnonymousInviteParams } from './minter.js';

/** Default `maxUses` of a personal recipient link. */
export const DEFAULT_RECIPIENT_LINK_MAX_USES = 1000;

/**
 * What "never expires" is written as. Core's `MagicLinkInvite.ExpiresAt` is NOT NULL, so the
 * minter writes the same far-future instant for a null expiry; the PostgreSQL statement below and
 * the SQL Server procedure write this one too, so all three agree on a reopened-forever link.
 */
export const RECIPIENT_LINK_NO_EXPIRY = '9999-12-31T00:00:00.000Z';

/** The procedure (SQL Server) that moves every live recipient invite of a distribution at once. */
export const RECIPIENT_INVITE_EXPIRY_SYNC_PROCEDURE = 'spFormDistributionSyncRecipientInviteExpiry';

/** `FORMS_RECIPIENT_LINK_MAX_USES` when it is a positive integer, else the default. */
export function recipientLinkMaxUses(): number {  // case-violation-ok-legacy-back-compat: Legacy public API (>14d) — preserved for backwards compatibility
  const raw = process.env.FORMS_RECIPIENT_LINK_MAX_USES;
  if (raw === undefined || raw.trim() === '') {
    return DEFAULT_RECIPIENT_LINK_MAX_USES;
  }
  const parsed = Number(raw);
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : DEFAULT_RECIPIENT_LINK_MAX_USES;
}

/** The recipient fields the mint needs. */
export interface RecipientLinkSubject {
  ID: string;
  Email: string;
}

/** The distribution fields the mint needs. */
export type RecipientLinkDistribution = Pick<mjBizAppsFormsFormDistributionEntityType, 'CloseAt'>;

/** The mint parameters for one recipient's personal link, per the policy above. */
export function recipientInviteParams(  // case-violation-ok-legacy-back-compat: Legacy public API (>14d) — preserved for backwards compatibility
  recipient: RecipientLinkSubject,
  distribution: RecipientLinkDistribution,
  config: MagicLinkProvisioningConfig,
): MintAnonymousInviteParams {
  return {
    applicationName: config.applicationName,
    roleName: config.roleName,
    resourceTypeName: FORMS_ENTITY.DistributionRecipient,
    resourceId: recipient.ID,
    maxUses: recipientLinkMaxUses(),
    expiresAt: distribution.CloseAt ?? null,
    email: recipient.Email,
  };
}

/** What the sync statement needs from the provider. */
export type RecipientInviteSyncHost = Pick<
  DatabaseProviderBase,
  'PlatformKey' | 'QuoteIdentifier' | 'QuoteSchemaAndView' | 'MJCoreSchemaName'
>;

/**
 * The ONE statement that sets every live invite of a distribution's recipients to expire at
 * `closeAt` (null = never). SQL Server calls the procedure (a roles-only MJAPI login may EXECUTE
 * it but holds no rights on core's invite table — #338); PostgreSQL keeps the raw statement, as
 * every other PostgreSQL branch in this package does.
 */
export function recipientInviteExpirySyncStatement(  // case-violation-ok-legacy-back-compat: Legacy public API (>14d) — preserved for backwards compatibility
  provider: RecipientInviteSyncHost,
  formsSchema: string,
  distributionId: string,
  closeAt: Date | null,
): string {
  const expiresAt = closeAt ? closeAt.toISOString() : null;
  if (provider.PlatformKey !== 'postgresql') {
    return procedureCallInSchema(provider, formsSchema, RECIPIENT_INVITE_EXPIRY_SYNC_PROCEDURE, {
      DistributionID: distributionId,
      ExpiresAt: expiresAt,
    });
  }
  const q = (name: string): string => provider.QuoteIdentifier(name);
  const invites = provider.QuoteSchemaAndView(provider.MJCoreSchemaName, 'MagicLinkInvite');
  const recipients = provider.QuoteSchemaAndView(formsSchema, 'FormDistributionRecipient');
  return (
    `UPDATE ${invites} SET ${q('ExpiresAt')} = ${quoteSqlString(expiresAt ?? RECIPIENT_LINK_NO_EXPIRY)} ` +
    `WHERE ${q('Status')} = 'Active' AND LOWER(${q('ResourceID')}) IN (SELECT LOWER(CAST(${q('ID')} AS TEXT)) ` +
    `FROM ${recipients} WHERE ${q('FormDistributionID')} = ${quoteSqlString(distributionId)})`
  );
}
