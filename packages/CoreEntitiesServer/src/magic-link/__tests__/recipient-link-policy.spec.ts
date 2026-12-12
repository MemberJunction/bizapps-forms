import { describe, it, expect, afterEach } from 'vitest';
import type { MagicLinkProvisioningConfig } from '../config.js';
import {
  DEFAULT_RECIPIENT_LINK_MAX_USES,
  recipientInviteExpirySyncStatement,
  recipientInviteParams,
  recipientLinkMaxUses,
} from '../recipient-link-policy.js';

const config: MagicLinkProvisioningConfig = Object.freeze({
  linkableChannels: new Set(['PublicLink', 'Embed', 'QR'] as const),
  defaultMaxUses: 1_000_000,
  fixedExpiryHours: 24,
  applicationName: 'Forms',
  roleName: 'Form Respondent',
});

const sqlServer = {
  PlatformKey: 'sqlserver' as const,
  MJCoreSchemaName: '__mj',
  QuoteIdentifier: (name: string): string => `[${name}]`,
  QuoteSchemaAndView: (schema: string, object: string): string => `[${schema}].[${object}]`,
};

afterEach(() => {
  delete process.env.FORMS_RECIPIENT_LINK_MAX_USES;
});

describe('recipientLinkMaxUses', () => {
  it('defaults to 1000 — enough for mail scanners and several devices, far short of a public link', () => {
    expect(recipientLinkMaxUses()).toBe(DEFAULT_RECIPIENT_LINK_MAX_USES);
    expect(DEFAULT_RECIPIENT_LINK_MAX_USES).toBe(1000);
  });

  it('reads FORMS_RECIPIENT_LINK_MAX_USES and ignores a value that is not a positive integer', () => {
    process.env.FORMS_RECIPIENT_LINK_MAX_USES = '50';
    expect(recipientLinkMaxUses()).toBe(50);
    process.env.FORMS_RECIPIENT_LINK_MAX_USES = '-3';
    expect(recipientLinkMaxUses()).toBe(1000);
    process.env.FORMS_RECIPIENT_LINK_MAX_USES = '2.5';
    expect(recipientLinkMaxUses()).toBe(1000);
    process.env.FORMS_RECIPIENT_LINK_MAX_USES = 'lots';
    expect(recipientLinkMaxUses()).toBe(1000);
  });
});

describe('recipientInviteParams', () => {
  it('scopes the invite to the recipient and bounds it by the distribution CloseAt only', () => {
    const closeAt = new Date('2027-03-01T00:00:00.000Z');
    const params = recipientInviteParams({ ID: 'rcpt-1', Email: 'ceo@example.org' }, { CloseAt: closeAt }, config);
    expect(params).toEqual({
      applicationName: 'Forms',
      roleName: 'Form Respondent',
      resourceTypeName: 'MJ_BizApps_Forms: Form Distribution Recipients',
      resourceId: 'rcpt-1',
      maxUses: 1000,
      expiresAt: closeAt,
      email: 'ceo@example.org',
    });
  });

  it('a distribution with no CloseAt mints a link with no expiry (the host ceiling never applies)', () => {
    const params = recipientInviteParams({ ID: 'rcpt-1', Email: 'ceo@example.org' }, { CloseAt: null }, config);
    expect(params.expiresAt).toBeNull();
  });
});

describe('recipientInviteExpirySyncStatement', () => {
  it('is ONE call of the set-based procedure on SQL Server, carrying the new CloseAt', () => {
    const sql = recipientInviteExpirySyncStatement(
      sqlServer,
      '__mj_BizAppsForms',
      "dist-o'1",
      new Date('2027-04-01T12:00:00.000Z'),
    );
    expect(sql).toBe(
      "EXEC [__mj_BizAppsForms].[spFormDistributionSyncRecipientInviteExpiry] @DistributionID = 'dist-o''1', " +
        "@ExpiresAt = '2027-04-01T12:00:00.000Z'",
    );
  });

  it('passes NULL for a cleared CloseAt, which the procedure writes as "never expires"', () => {
    const sql = recipientInviteExpirySyncStatement(sqlServer, '__mj_BizAppsForms', 'dist-1', null);
    expect(sql).toContain('@ExpiresAt = NULL');
  });

  it('on PostgreSQL is one UPDATE over the invites whose ResourceID is a recipient of the distribution', () => {
    const pg = {
      PlatformKey: 'postgresql' as const,
      MJCoreSchemaName: '__mj',
      QuoteIdentifier: (name: string): string => `"${name}"`,
      QuoteSchemaAndView: (schema: string, object: string): string => `"${schema}"."${object}"`,
    };
    const sql = recipientInviteExpirySyncStatement(pg, '__mj_BizAppsForms', 'dist-1', null);
    expect(sql).toBe(
      `UPDATE "__mj"."MagicLinkInvite" SET "ExpiresAt" = '9999-12-31T00:00:00.000Z' ` +
        `WHERE "Status" = 'Active' AND LOWER("ResourceID") IN (SELECT LOWER(CAST("ID" AS TEXT)) ` +
        `FROM "__mj_BizAppsForms"."FormDistributionRecipient" WHERE "FormDistributionID" = 'dist-1')`,
    );
  });
});
