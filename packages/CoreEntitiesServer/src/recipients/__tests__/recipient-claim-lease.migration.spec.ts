import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

/**
 * Shape checks on the F-027 / F-032 migration: `FormDistributionRecipient.InviteClaimedAt` and
 * the leased, filter-aware `spClaimRecipientsForSend`. Follows `guarded-write-sprocs.migration.spec.ts`
 * so a later edit cannot silently drop the claim lease, the OPENJSON filter, the grants, or
 * ownership chaining.
 */
const MIGRATION = 'V202611240100__v1.1.x__Recipient_Claim_Lease_And_Filter.sql';
const migrationPath = fileURLToPath(new URL(`../../../../../migrations/${MIGRATION}`, import.meta.url));
const SCHEMA = '[${flyway:defaultSchema}]';

function readMigration(): string {
  if (!existsSync(migrationPath)) {
    throw new Error(`Migration missing: expected it at ${migrationPath}.`);
  }
  return readFileSync(migrationPath, 'utf8');
}

function codeOf(sql: string): string {
  return sql
    .split('\n')
    .map((line) => line.replace(/--.*$/, ''))
    .join('\n');
}

function procBody(code: string): string {
  const batches = code.split(/^\s*GO\s*$/m);
  const matches = batches.filter((b) =>
    b.includes(`CREATE OR ALTER PROCEDURE ${SCHEMA}.[spClaimRecipientsForSend]`),
  );
  if (matches.length !== 1) {
    throw new Error(`Expected exactly one CREATE OR ALTER PROCEDURE batch for spClaimRecipientsForSend; found ${matches.length}.`);
  }
  return matches[0];
}

describe('recipient claim lease and recipientIds filter migration (F-027, F-032)', () => {
  const sql = readMigration();
  const code = codeOf(sql);

  it('adds nullable InviteClaimedAt DATETIMEOFFSET column with MS_Description', () => {
    expect(code).toMatch(
      /ALTER TABLE \[\$\{flyway:defaultSchema\}\]\.\[FormDistributionRecipient\]\s+ADD \[InviteClaimedAt\] DATETIMEOFFSET NULL;/,
    );
    expect(code).toContain("@level1name = N'FormDistributionRecipient'");
    expect(code).toContain("@level2name = N'InviteClaimedAt'");
  });

  it('replaces spClaimRecipientsForSend with @LeaseSeconds default 600 and @RecipientIDs JSON filter', () => {
    const body = procBody(code);
    expect(body).toContain('SET NOCOUNT ON;');
    expect(body).toContain('@LeaseSeconds INT = 600');
    expect(body).toContain('@RecipientIDs NVARCHAR(MAX) = NULL');
    expect(body).toContain('OPENJSON(@RecipientIDs)');
    expect(body).toContain('WITH (UPDLOCK, READPAST, ROWLOCK)');
    expect(body).toContain('DATEADD(SECOND, -@LeaseSeconds, @Now)');
    expect(body).toContain('(r.[InviteToken] IS NULL OR r.[LastSendError] IS NOT NULL OR r.[InviteClaimedAt] IS NOT NULL)');
    expect(body).toContain('(r.[InviteClaimedAt] IS NULL OR r.[InviteClaimedAt] <= @LeaseCutoff)');
    expect(body).toContain("[InviteClaimedAt] = CASE WHEN @Kind = 'invite' THEN @Now ELSE [InviteClaimedAt] END");
  });

  it('re-claims an invite whose send never settled (claim never released) once the lease expires (F-036)', () => {
    // Source-text check: the unreleased-claim branch exists and stays behind the lease. Behaviour was
    // exercised against SQL Server when the fix landed (committed-but-unsettled row re-claimed only
    // after the lease, settled row never re-claimed).
    const body = procBody(code);
    const invitedBranch = body.slice(body.indexOf("r.[Status] = 'Invited'"), body.indexOf("@Kind = 'reminder'"));
    expect(invitedBranch).toContain('r.[InviteClaimedAt] IS NOT NULL)');
    expect(invitedBranch).toContain('(r.[InviteClaimedAt] IS NULL OR r.[InviteClaimedAt] <= @LeaseCutoff)');
  });

  it('grants EXECUTE only to cdp_Developer and cdp_Integration and avoids dynamic SQL', () => {
    const preCodeGen = code.split('/* SQL text to insert')[0];
    expect(preCodeGen).toContain(
      `GRANT EXECUTE ON ${SCHEMA}.[spClaimRecipientsForSend] TO [cdp_Developer], [cdp_Integration];`,
    );
    expect(preCodeGen).not.toContain('cdp_UI');
    expect(preCodeGen).not.toMatch(/sp_executesql/i);
    expect(preCodeGen).not.toMatch(/\bEXEC(UTE)?\s*\(/i);
  });

  it('appends CodeGen EntityField (resolved by natural key) and CRUD objects for InviteClaimedAt', () => {
    expect(sql).toMatch(/--\s*CodeGen output \(appended\)/i);
    expect(code).toContain("WHERE [BaseTable] = 'FormDistributionRecipient' AND [SchemaName] = '${flyway:defaultSchema}'");
    expect(code).toContain("'InviteClaimedAt'");
    expect(code).toContain(`CREATE VIEW ${SCHEMA}.[vwFormDistributionRecipients]`);
    expect(code).toContain(`CREATE PROCEDURE ${SCHEMA}.[spCreateFormDistributionRecipient]`);
    expect(code).toContain(`CREATE PROCEDURE ${SCHEMA}.[spUpdateFormDistributionRecipient]`);
  });
});
