import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

/**
 * Shape checks on the F-027 / F-032 migration: `FormDistributionRecipient.InviteClaimedAt` and
 * the leased, filter-aware `spClaimRecipientsForSend`. Follows `guarded-write-sprocs.migration.spec.ts`
 * so a later edit cannot silently drop the claim lease, the OPENJSON filter, the grants, or
 * ownership chaining.
 */
const MIGRATION = 'V202612021200__v1.1.x__Identified_Respondents.sql';
const migrationPath = fileURLToPath(new URL(`../../../../../migrations/${MIGRATION}`, import.meta.url));
const SCHEMA = '[${flyway:defaultSchema}]';

/** The claim-lease change is one part of the identified-respondents migration; these checks read only that part. */
const PART_HEADER = '-- PART 6 of 6: Recipient Claim Lease And Filter';

function readFullMigration(): string {
  if (!existsSync(migrationPath)) {
    throw new Error(`Migration missing: expected it at ${migrationPath}.`);
  }
  return readFileSync(migrationPath, 'utf8');
}

function readMigration(): string {
  const full = readFullMigration();
  const start = full.indexOf(PART_HEADER);
  if (start < 0) {
    throw new Error(`Migration ${MIGRATION} has no "${PART_HEADER}" section.`);
  }
  return full.slice(start);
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

  it('defines spClaimRecipientsForSend exactly once (CREATE OR ALTER in Part 6)', () => {
    const fullCode = codeOf(readFullMigration());
    const matches = fullCode.match(/CREATE(?:\s+OR\s+ALTER)?\s+PROCEDURE\s+\[\$\{flyway:defaultSchema\}\]\.\[spClaimRecipientsForSend\]/gi) ?? [];
    expect(matches).toHaveLength(1);
    expect(matches[0]?.toUpperCase()).toContain('CREATE OR ALTER PROCEDURE');
    expect(fullCode).not.toMatch(/DROP\s+PROCEDURE\s+(?:IF\s+EXISTS\s+)?\[\$\{flyway:defaultSchema\}\]\.\[spClaimRecipientsForSend\]/i);
  });

  it('waits ReminderIntervalDays after InvitedAt/OpenedAt/StartedAt for reminders and skips in-flight or failed invite sends', () => {
    const body = procBody(code);
    const reminderBranch = body.slice(body.indexOf("@Kind = 'reminder'"), body.indexOf('ORDER BY r.[ID]'));
    expect(reminderBranch).toContain('COALESCE(r.[LastReminderAt], r.[InvitedAt], r.[OpenedAt], r.[StartedAt]) <=');
    expect(reminderBranch).toContain('r.[InviteToken] IS NOT NULL');
    expect(reminderBranch).toContain('r.[LastSendError] IS NULL');
    expect(reminderBranch).toContain('(r.[InviteClaimedAt] IS NULL OR r.[InviteClaimedAt] <= @LeaseCutoff)');
    expect(reminderBranch).not.toContain('r.[LastReminderAt] IS NULL\n                      OR');
    expect(reminderBranch).not.toMatch(/r\.\[LastReminderAt\]\s+IS\s+NULL/i);
  });

  it('appends CodeGen EntityField (resolved by natural key) and CRUD objects for InviteClaimedAt', () => {
    expect(sql).toMatch(/--\s*CodeGen output \(appended\)/i);
    expect(code).toContain("WHERE [BaseTable] = 'FormDistributionRecipient' AND [SchemaName] = '${flyway:defaultSchema}'");
    expect(code).toContain("'InviteClaimedAt'");
    expect(code).toContain(`CREATE VIEW ${SCHEMA}.[vwFormDistributionRecipients]`);
    expect(code).toContain(`CREATE PROCEDURE ${SCHEMA}.[spCreateFormDistributionRecipient]`);
    expect(code).toContain(`CREATE PROCEDURE ${SCHEMA}.[spUpdateFormDistributionRecipient]`);
  });

  it('excludes revoked recipients inside every RLS filter recipient subquery (7F0E0002, 7F0E0004, 7F0E0005)', () => {
    const fullCode = codeOf(readFullMigration());
    for (const filterId of [
      '7F0E0002-A1B2-4C3D-8E4F-000000000002',
      '7F0E0004-A1B2-4C3D-8E4F-000000000004',
      '7F0E0005-A1B2-4C3D-8E4F-000000000005',
    ]) {
      const start = fullCode.indexOf(filterId);
      expect(start, `Missing RLS filter ${filterId}`).toBeGreaterThan(-1);
      const batch = fullCode.slice(fullCode.lastIndexOf('UPDATE ', start), fullCode.indexOf('GO', start));
      const filterMatch = batch.match(/FilterText\s*=\s*N'([^']*(?:''[^']*)*)'/);
      expect(filterMatch, `Missing FilterText for ${filterId}`).not.toBeNull();
      const filterText = filterMatch?.[1].replace(/''/g, "'") ?? '';
      expect(filterText).toContain('vwFormDistributionRecipients');
      expect(filterText).toContain("Status <> 'Revoked'");
    }
  });

  it('returns each claimed row with its claim stamp and pre-claim reminder state', () => {
    const body = procBody(code);
    expect(body).toMatch(
      /DECLARE @claimed TABLE \(\[ID\] UNIQUEIDENTIFIER, \[ClaimedAt\] DATETIMEOFFSET NOT NULL, \[PreviousLastReminderAt\] DATETIMEOFFSET NULL, \[PreviousReminderCount\] INT NOT NULL\);/,
    );
    expect(body).toContain('OUTPUT inserted.[ID], @Now, deleted.[LastReminderAt], deleted.[ReminderCount]');
    expect(body).toContain('SELECT [ID], [ClaimedAt], [PreviousLastReminderAt], [PreviousReminderCount] FROM @claimed;');
  });

  it('adds spFormDistributionRecipientLockRow: static UPDLOCK, ROWLOCK, HOLDLOCK read of one recipient row, granted like the others', () => {
    const batches = code.split(/^\s*GO\s*$/m);
    const lock = batches.filter((b) => b.includes(`PROCEDURE ${SCHEMA}.[spFormDistributionRecipientLockRow]`));
    expect(lock).toHaveLength(1);
    expect(lock[0]).toContain('@ID UNIQUEIDENTIFIER');
    expect(lock[0]).toContain('SET NOCOUNT ON;');
    expect(lock[0]).toContain(
      `SELECT [ID] FROM ${SCHEMA}.[FormDistributionRecipient] WITH (UPDLOCK, ROWLOCK, HOLDLOCK) WHERE [ID] = @ID;`,
    );
    expect(lock[0]).not.toMatch(/sp_executesql|\bEXEC(UTE)?\s*\(/i);
    expect(code).toContain(
      `GRANT EXECUTE ON ${SCHEMA}.[spFormDistributionRecipientLockRow] TO [cdp_Developer], [cdp_Integration];`,
    );
    expect(sql).toMatch(/--\s+\* Adds `spFormDistributionRecipientLockRow/);
  });

  it('selects and returns Status under UPDLOCK, HOLDLOCK in spClaimRecipientResponse', () => {
    const fullCode = codeOf(readFullMigration());
    const batches = fullCode.split(/^\s*GO\s*$/m);
    const body = batches.find((b) => b.includes(`CREATE PROCEDURE ${SCHEMA}.[spClaimRecipientResponse]`)) ?? '';
    expect(body).toContain('WITH (UPDLOCK, HOLDLOCK)');
    expect(body).toContain('[Status]');
    expect(body).toContain('AS [Status]');
  });
});
