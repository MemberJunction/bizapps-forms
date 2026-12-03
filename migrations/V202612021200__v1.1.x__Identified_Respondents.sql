-- Identified respondents, personal invitations, version pinning and edit-after-submit (one migration).
--
-- Six parts, applied in order. Each part keeps its own hand-written DDL and, where it changed the
-- schema, the CodeGen output (appended) it produced at that point — exactly the SQL that was applied
-- and verified part by part — so a fresh install and an upgrade end in the same state:
--   1. Distribution Recipients
--   2. Recipient Scope
--   3. Submission Revisions
--   4. Recipient Claims
--   5. Magic Link Resource Types
--   6. Recipient Claim Lease And Filter
--
-- EDGE-ONLY (release-lines.json next.edgeOnlyMigrations): the appended CodeGen output was generated
-- by MJ 6.3 and seeds MJ: Entity Unique Keys, a core table MJ 6.2 does not have. It waits for the 6.3 line.

-- =============================================================================================
-- PART 1 of 6: Distribution Recipients
-- =============================================================================================

-- =============================================================================================
-- MJ Forms v1.1.x — identified respondents: distribution recipients and their personal links
-- =============================================================================================
-- WHY. An `Email` distribution is sent to named people, each through a PERSONAL link that opens
-- their own response on any device — the basis of identified surveys (who answered, who has not,
-- reminders until they do). Until now an `Email` distribution was just a channel label: it held
-- no list of recipients and no per-person credential.
--
-- SHAPE.
--   * `FormDistributionRecipient` — one row per person a distribution is sent to.
--       - `Email` is the address the invite goes to and, with `FormDistributionID`, the natural key
--         (`UQ_FormDistributionRecipient_Email`): adding the same address twice is a no-op, not a
--         second invitation. `PersonID` (bizapps-common Person) is optional: a host that knows
--         the person links them; one that only has an address still works. `ExternalKey` is the
--         caller's own id for the recipient (a member id, a CRM contact id), opaque here.
--       - `Status` moves forward only: Pending → Invited → Opened → Started → Submitted, with
--         Bounced / Declined / Revoked as terminal side exits. The forward-only rule lives in code
--         (recipients/recipient-status.ts); the CHECK only bounds the vocabulary.
--       - `MagicLinkInviteID` + `InviteToken` are the personal credential, the same pair a public
--         distribution holds in `MagicLinkInviteID` + `PublicLinkToken`. The raw token is stored
--         for the same reason `PublicLinkToken` is: reminders and "copy link" must hand out the
--         SAME link the first email did, and a hash cannot be turned back into a URL. The invite
--         is scoped to the RECIPIENT (`MagicLinkInvite.ResourceID` = this row's ID). No foreign key
--         on the invite id, matching `FormDistribution.MagicLinkInviteID`: core owns that table.
--       - `FormResponseID` is the one response this recipient owns, linked by the first save.
--         `UX_FormDistributionRecipient_Response` makes a response belong to at most one recipient.
--       - `InvitedAt` / `OpenedAt` / `StartedAt` / `SubmittedAt` stamp each status the first time
--         it is reached; `LastReminderAt` / `ReminderCount` drive the reminder schedule;
--         `LastSendError` records why the last email failed, so a resend can be targeted.
--   * `FormDistribution.ReminderIntervalDays` / `MaxReminders` — the reminder schedule. NULL
--     interval or 0 reminders = no reminders, the default for every existing distribution.
--   * NO range CHECKs on the integer columns (interval > 0, counts >= 0). CodeGen turns any CHECK
--     that is not a value list into an LLM-generated validator, which needs AI credentials at
--     CodeGen time and ships generated code nobody reviewed; the ranges are enforced by the
--     operations that write these columns instead. `Status` keeps its value-list CHECK, which
--     CodeGen turns into the entity's union type.
--   * `spFormDistributionSyncRecipientInviteExpiry` — personal links expire with the
--     distribution's `CloseAt`. When a save moves `CloseAt`, the distribution hook
--     (magic-link/FormDistributionEntityServer.ts) calls this procedure inside the save's own
--     transaction: ONE set-based UPDATE of every live invite whose `ResourceID` is one of this
--     distribution's recipients. Links are never re-minted for a date change, so the links already
--     in inboxes keep working. NULL = never expires, written as the same 9999-12-31 the minter
--     writes (core's `ExpiresAt` is NOT NULL). Static SQL, no dynamic SQL, so ownership chaining
--     lets an EXECUTE-only MJAPI login write core's invite table through it (#338's rationale).
--
-- ENTITY ROW. `__mj.Entity` for the new table is seeded here, in the CREATE's own file, with a
-- hardcoded id and guarded on the natural key (.claude/rules/migrations-codegen.md), together with
-- its Forms ApplicationEntity row and the three standard EntityPermission rows CodeGen would
-- otherwise have created when it minted the entity itself.
--
-- PostgreSQL: no twin. `migrations-pg/` is a converted mirror that stops at v0.8.x (its README).
-- =============================================================================================

CREATE TABLE [${flyway:defaultSchema}].[FormDistributionRecipient] (
    [ID] UNIQUEIDENTIFIER NOT NULL DEFAULT NEWSEQUENTIALID(),
    [FormDistributionID] UNIQUEIDENTIFIER NOT NULL,
    [PersonID] UNIQUEIDENTIFIER NULL,
    [Email] NVARCHAR(320) NOT NULL,
    [Name] NVARCHAR(300) NULL,
    [ExternalKey] NVARCHAR(200) NULL,
    [Status] NVARCHAR(20) NOT NULL DEFAULT 'Pending',
    [MagicLinkInviteID] UNIQUEIDENTIFIER NULL,
    [InviteToken] NVARCHAR(200) NULL,
    [FormResponseID] UNIQUEIDENTIFIER NULL,
    [InvitedAt] DATETIMEOFFSET NULL,
    [OpenedAt] DATETIMEOFFSET NULL,
    [StartedAt] DATETIMEOFFSET NULL,
    [SubmittedAt] DATETIMEOFFSET NULL,
    [LastReminderAt] DATETIMEOFFSET NULL,
    [ReminderCount] INT NOT NULL DEFAULT 0,
    [LastSendError] NVARCHAR(MAX) NULL,
    CONSTRAINT [PK_FormDistributionRecipient] PRIMARY KEY ([ID]),
    CONSTRAINT [FK_FormDistributionRecipient_Distribution] FOREIGN KEY ([FormDistributionID]) REFERENCES [${flyway:defaultSchema}].[FormDistribution]([ID]),
    CONSTRAINT [FK_FormDistributionRecipient_Person] FOREIGN KEY ([PersonID]) REFERENCES [__mj_BizAppsCommon].[Person]([ID]),
    CONSTRAINT [FK_FormDistributionRecipient_Response] FOREIGN KEY ([FormResponseID]) REFERENCES [${flyway:defaultSchema}].[FormResponse]([ID]),
    CONSTRAINT [UQ_FormDistributionRecipient_Email] UNIQUE ([FormDistributionID], [Email]),
    CONSTRAINT [CK_FormDistributionRecipient_Status] CHECK ([Status] IN ('Pending', 'Invited', 'Opened', 'Started', 'Submitted', 'Bounced', 'Declined', 'Revoked'))
);
GO

CREATE UNIQUE INDEX [UX_FormDistributionRecipient_Response]
    ON [${flyway:defaultSchema}].[FormDistributionRecipient] ([FormResponseID])
    WHERE [FormResponseID] IS NOT NULL;
GO

ALTER TABLE [${flyway:defaultSchema}].[FormDistribution]
    ADD [ReminderIntervalDays] INT NULL,
        [MaxReminders] INT NOT NULL CONSTRAINT [DF_FormDistribution_MaxReminders] DEFAULT 0;
GO

EXEC sp_addextendedproperty @name = N'MS_Description', @value = N'One person an Email distribution is sent to, with their personal link, the response they own and where they are in the invitation lifecycle',
    @level0type = N'SCHEMA', @level0name = N'${flyway:defaultSchema}', @level1type = N'TABLE', @level1name = N'FormDistributionRecipient';
EXEC sp_addextendedproperty @name = N'MS_Description', @value = N'The Email distribution this recipient belongs to',
    @level0type = N'SCHEMA', @level0name = N'${flyway:defaultSchema}', @level1type = N'TABLE', @level1name = N'FormDistributionRecipient', @level2type = N'COLUMN', @level2name = N'FormDistributionID';
EXEC sp_addextendedproperty @name = N'MS_Description', @value = N'The bizapps-common Person this recipient is, when the host knows them; their responses are attributed to this person',
    @level0type = N'SCHEMA', @level0name = N'${flyway:defaultSchema}', @level1type = N'TABLE', @level1name = N'FormDistributionRecipient', @level2type = N'COLUMN', @level2name = N'PersonID';
EXEC sp_addextendedproperty @name = N'MS_Description', @value = N'The address the invitation and reminders go to; unique within the distribution, so adding it twice is a no-op',
    @level0type = N'SCHEMA', @level0name = N'${flyway:defaultSchema}', @level1type = N'TABLE', @level1name = N'FormDistributionRecipient', @level2type = N'COLUMN', @level2name = N'Email';
EXEC sp_addextendedproperty @name = N'MS_Description', @value = N'The name used to greet the recipient in emails',
    @level0type = N'SCHEMA', @level0name = N'${flyway:defaultSchema}', @level1type = N'TABLE', @level1name = N'FormDistributionRecipient', @level2type = N'COLUMN', @level2name = N'Name';
EXEC sp_addextendedproperty @name = N'MS_Description', @value = N'The caller''s own identifier for this recipient (for example a member or CRM contact id); opaque to Forms',
    @level0type = N'SCHEMA', @level0name = N'${flyway:defaultSchema}', @level1type = N'TABLE', @level1name = N'FormDistributionRecipient', @level2type = N'COLUMN', @level2name = N'ExternalKey';
EXEC sp_addextendedproperty @name = N'MS_Description', @value = N'Where the recipient is: Pending (not yet invited), Invited, Opened, Started, Submitted, or the terminal Bounced, Declined or Revoked. Moves forward only',
    @level0type = N'SCHEMA', @level0name = N'${flyway:defaultSchema}', @level1type = N'TABLE', @level1name = N'FormDistributionRecipient', @level2type = N'COLUMN', @level2name = N'Status';
EXEC sp_addextendedproperty @name = N'MS_Description', @value = N'The core magic-link invite behind the personal link, scoped to this recipient (its ResourceID is this row''s ID). Written only by the recipient invitation flow',
    @level0type = N'SCHEMA', @level0name = N'${flyway:defaultSchema}', @level1type = N'TABLE', @level1name = N'FormDistributionRecipient', @level2type = N'COLUMN', @level2name = N'MagicLinkInviteID';
EXEC sp_addextendedproperty @name = N'MS_Description', @value = N'The raw personal-link token, kept (as FormDistribution.PublicLinkToken is) so reminders and copy-link hand out the same link as the first invitation. Replaced only by an explicit reissue',
    @level0type = N'SCHEMA', @level0name = N'${flyway:defaultSchema}', @level1type = N'TABLE', @level1name = N'FormDistributionRecipient', @level2type = N'COLUMN', @level2name = N'InviteToken';
EXEC sp_addextendedproperty @name = N'MS_Description', @value = N'The one response this recipient owns, linked by their first save; any device opening their link resumes it',
    @level0type = N'SCHEMA', @level0name = N'${flyway:defaultSchema}', @level1type = N'TABLE', @level1name = N'FormDistributionRecipient', @level2type = N'COLUMN', @level2name = N'FormResponseID';
EXEC sp_addextendedproperty @name = N'MS_Description', @value = N'When the recipient was first invited',
    @level0type = N'SCHEMA', @level0name = N'${flyway:defaultSchema}', @level1type = N'TABLE', @level1name = N'FormDistributionRecipient', @level2type = N'COLUMN', @level2name = N'InvitedAt';
EXEC sp_addextendedproperty @name = N'MS_Description', @value = N'When the recipient first opened the form through their link',
    @level0type = N'SCHEMA', @level0name = N'${flyway:defaultSchema}', @level1type = N'TABLE', @level1name = N'FormDistributionRecipient', @level2type = N'COLUMN', @level2name = N'OpenedAt';
EXEC sp_addextendedproperty @name = N'MS_Description', @value = N'When the recipient first saved an answer',
    @level0type = N'SCHEMA', @level0name = N'${flyway:defaultSchema}', @level1type = N'TABLE', @level1name = N'FormDistributionRecipient', @level2type = N'COLUMN', @level2name = N'StartedAt';
EXEC sp_addextendedproperty @name = N'MS_Description', @value = N'When the recipient first submitted their response',
    @level0type = N'SCHEMA', @level0name = N'${flyway:defaultSchema}', @level1type = N'TABLE', @level1name = N'FormDistributionRecipient', @level2type = N'COLUMN', @level2name = N'SubmittedAt';
EXEC sp_addextendedproperty @name = N'MS_Description', @value = N'When the last reminder was sent; the next is due ReminderIntervalDays after it',
    @level0type = N'SCHEMA', @level0name = N'${flyway:defaultSchema}', @level1type = N'TABLE', @level1name = N'FormDistributionRecipient', @level2type = N'COLUMN', @level2name = N'LastReminderAt';
EXEC sp_addextendedproperty @name = N'MS_Description', @value = N'How many reminders have been sent; reminders stop at the distribution''s MaxReminders',
    @level0type = N'SCHEMA', @level0name = N'${flyway:defaultSchema}', @level1type = N'TABLE', @level1name = N'FormDistributionRecipient', @level2type = N'COLUMN', @level2name = N'ReminderCount';
EXEC sp_addextendedproperty @name = N'MS_Description', @value = N'Why the last invitation or reminder email failed to send; cleared by the next successful send',
    @level0type = N'SCHEMA', @level0name = N'${flyway:defaultSchema}', @level1type = N'TABLE', @level1name = N'FormDistributionRecipient', @level2type = N'COLUMN', @level2name = N'LastSendError';
EXEC sp_addextendedproperty @name = N'MS_Description', @value = N'Email distributions: days between reminders to recipients who have not submitted. NULL = no reminders',
    @level0type = N'SCHEMA', @level0name = N'${flyway:defaultSchema}', @level1type = N'TABLE', @level1name = N'FormDistribution', @level2type = N'COLUMN', @level2name = N'ReminderIntervalDays';
EXEC sp_addextendedproperty @name = N'MS_Description', @value = N'Email distributions: the most reminders any one recipient is sent. 0 = no reminders',
    @level0type = N'SCHEMA', @level0name = N'${flyway:defaultSchema}', @level1type = N'TABLE', @level1name = N'FormDistribution', @level2type = N'COLUMN', @level2name = N'MaxReminders';
GO

-- magic-link/FormDistributionEntityServer.ts syncRecipientInviteExpiry: when a save moves the
-- distribution's CloseAt, move every live recipient invite's expiry with it, in the save's own
-- transaction. Never re-mints. NULL = never expires (the minter's 9999-12-31).
DROP PROCEDURE IF EXISTS [${flyway:defaultSchema}].[spFormDistributionSyncRecipientInviteExpiry];
GO
CREATE PROCEDURE [${flyway:defaultSchema}].[spFormDistributionSyncRecipientInviteExpiry]
    @DistributionID UNIQUEIDENTIFIER,
    @ExpiresAt DATETIMEOFFSET = NULL
AS
BEGIN
    SET NOCOUNT ON;
    DECLARE @Target DATETIMEOFFSET = ISNULL(@ExpiresAt, CAST('9999-12-31T00:00:00+00:00' AS DATETIMEOFFSET));
    UPDATE i
    SET i.[ExpiresAt] = @Target, i.[__mj_UpdatedAt] = SYSDATETIMEOFFSET()
    FROM [${mjSchema}].[MagicLinkInvite] AS i
    INNER JOIN [${flyway:defaultSchema}].[FormDistributionRecipient] AS r
        ON i.[ResourceID] = CONVERT(NVARCHAR(36), r.[ID])
    WHERE r.[FormDistributionID] = @DistributionID
      AND i.[Status] = 'Active'
      AND i.[ExpiresAt] <> @Target;
    SELECT @@ROWCOUNT AS [AffectedRows];
END;
GO
GRANT EXECUTE ON [${flyway:defaultSchema}].[spFormDistributionSyncRecipientInviteExpiry] TO [cdp_Developer], [cdp_Integration];
GO

-- The entity row, in the CREATE's own file (see header). CodeGen adopts this id.
IF NOT EXISTS (
    SELECT 1 FROM [${mjSchema}].[Entity]
    WHERE [BaseTable] = 'FormDistributionRecipient' AND [SchemaName] = '${flyway:defaultSchema}'
)
BEGIN
    INSERT INTO [${mjSchema}].[Entity] (
        [ID], [Name], [DisplayName], [Description], [NameSuffix], [BaseTable], [BaseView], [SchemaName],
        [IncludeInAPI], [AllowUserSearchAPI], [AllowCaching], [TrackRecordChanges], [AuditRecordAccess],
        [AuditViewRuns], [AllowAllRowsAPI], [AllowCreateAPI], [AllowUpdateAPI], [AllowDeleteAPI],
        [UserViewMaxRows], [__mj_CreatedAt], [__mj_UpdatedAt]
    )
    VALUES (
        '2f7db9c6-8f48-431e-84dc-15a204ab1e07',
        'MJ_BizApps_Forms: Form Distribution Recipients',
        'Form Distribution Recipients',
        'One person an Email distribution is sent to, with their personal link, the response they own and where they are in the invitation lifecycle',
        NULL, 'FormDistributionRecipient', 'vwFormDistributionRecipients', '${flyway:defaultSchema}',
        1, 1, 0, 1, 0, 0, 0, 1, 1, 1, 1000, GETUTCDATE(), GETUTCDATE()
    );

    INSERT INTO [${mjSchema}].[ApplicationEntity] ([ApplicationID], [EntityID], [Sequence], [__mj_CreatedAt], [__mj_UpdatedAt])
    VALUES ('C2B2D4AF-0FC5-4301-A4FD-D59731AF33C8', '2f7db9c6-8f48-431e-84dc-15a204ab1e07',
        (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[ApplicationEntity] WHERE [ApplicationID] = 'C2B2D4AF-0FC5-4301-A4FD-D59731AF33C8'),
        GETUTCDATE(), GETUTCDATE());

    -- UI: read only. Developer and Integration: full.
    INSERT INTO [${mjSchema}].[EntityPermission] ([EntityID], [RoleID], [Type], [CanRead], [CanCreate], [CanUpdate], [CanDelete], [__mj_CreatedAt], [__mj_UpdatedAt])
    VALUES
        ('2f7db9c6-8f48-431e-84dc-15a204ab1e07', 'E0AFCCEC-6A37-EF11-86D4-000D3A4E707E', 'Allow', 1, 0, 0, 0, GETUTCDATE(), GETUTCDATE()),
        ('2f7db9c6-8f48-431e-84dc-15a204ab1e07', 'DEAFCCEC-6A37-EF11-86D4-000D3A4E707E', 'Allow', 1, 1, 1, 1, GETUTCDATE(), GETUTCDATE()),
        ('2f7db9c6-8f48-431e-84dc-15a204ab1e07', 'DFAFCCEC-6A37-EF11-86D4-000D3A4E707E', 'Allow', 1, 1, 1, 1, GETUTCDATE(), GETUTCDATE());
END;
GO



















































-- =============================================================================================
-- CodeGen output (appended)
-- =============================================================================================
-- `codegen --skipfiles --skip-commands` (workspace MJ source CLI) against a throwaway database built
-- from shipped migrations only: MJ core (../MJ/migrations), bizapps-common and bizapps-tasks heads,
-- and Forms through V202611050328. A first CodeGen pass settled everything this file does not own;
-- this file was then applied and the second pass captured below, on 2026-11-22.
--
-- EDITS to CodeGen's raw output, all of them guards, none changing what a fresh install ends with:
--   1. Each EntityFieldValue INSERT is guarded on its id or (EntityFieldID, Value), and each
--      EntityUniqueKey INSERT on its id or (EntityID, Name) (lint:distribution).
--   2. Every reference to the new entity's id resolves it by natural key into `@RecipientEntityID`,
--      and the one reference to bizapps-common People into `@PersonEntityID`, each with a THROW
--      when the row is missing (the V202608252340 shape). The seed above is guarded, so a literal
--      would be wrong on any host that already held a row under that natural key (#155).
--   3. The view and CRUD blocks for the new entity come from a LATER pass over the applied file,
--      not the capture pass: that pass registers __mj_UpdatedAt only after generating
--      spUpdateFormDistributionRecipient, so its copy lacked the __mj_UpdatedAt SET and the
--      trgUpdateFormDistributionRecipient trigger. With these blocks the next CodeGen pass emits
--      nothing for this file.
--   4. FormResponseID ships with IncludeRelatedEntityNameFieldInBaseView = 0 — no FormResponse
--      virtual field and no join to vwFormResponses in vwFormDistributionRecipients — the same
--      choice every other foreign key to a response makes (metadata/entities/.entities.json;
--      response-record-name.metadata.spec.ts). The view and CRUD blocks are CodeGen's output after
--      that flag was set.
--   Form Distributions (1FC60BDA…) and Form Responses (63600739…) stay literal: the Forms baseline
--   seeds both unconditionally, as every earlier Forms migration assumes. The EntityField ids are
--   literal because this same file creates the table and its fields, so no host can hold different
--   ids for them.
-- =============================================================================================

/* SQL text to add special date field __mj_CreatedAt to entity ${flyway:defaultSchema}.FormDistributionRecipient */
ALTER TABLE [${flyway:defaultSchema}].[FormDistributionRecipient] ADD [__mj_CreatedAt] DATETIMEOFFSET NULL;
GO

/* SQL text to add special date field __mj_CreatedAt to entity ${flyway:defaultSchema}.FormDistributionRecipient */
UPDATE [${flyway:defaultSchema}].[FormDistributionRecipient] SET [__mj_CreatedAt] = GETUTCDATE() WHERE [__mj_CreatedAt] IS NULL;
GO

/* SQL text to add special date field __mj_CreatedAt to entity ${flyway:defaultSchema}.FormDistributionRecipient */
ALTER TABLE [${flyway:defaultSchema}].[FormDistributionRecipient] ALTER COLUMN [__mj_CreatedAt] DATETIMEOFFSET NOT NULL;
GO

/* SQL text to add special date field __mj_CreatedAt to entity ${flyway:defaultSchema}.FormDistributionRecipient */
ALTER TABLE [${flyway:defaultSchema}].[FormDistributionRecipient] ADD CONSTRAINT [DF___mj_BizAppsForms_FormDistributionRecipient___mj_CreatedAt] DEFAULT GETUTCDATE() FOR [__mj_CreatedAt];
GO

/* SQL text to add special date field __mj_UpdatedAt to entity ${flyway:defaultSchema}.FormDistributionRecipient */
ALTER TABLE [${flyway:defaultSchema}].[FormDistributionRecipient] ADD [__mj_UpdatedAt] DATETIMEOFFSET NULL;
GO

/* SQL text to add special date field __mj_UpdatedAt to entity ${flyway:defaultSchema}.FormDistributionRecipient */
UPDATE [${flyway:defaultSchema}].[FormDistributionRecipient] SET [__mj_UpdatedAt] = GETUTCDATE() WHERE [__mj_UpdatedAt] IS NULL;
GO

/* SQL text to add special date field __mj_UpdatedAt to entity ${flyway:defaultSchema}.FormDistributionRecipient */
ALTER TABLE [${flyway:defaultSchema}].[FormDistributionRecipient] ALTER COLUMN [__mj_UpdatedAt] DATETIMEOFFSET NOT NULL;
GO

/* SQL text to add special date field __mj_UpdatedAt to entity ${flyway:defaultSchema}.FormDistributionRecipient */
ALTER TABLE [${flyway:defaultSchema}].[FormDistributionRecipient] ADD CONSTRAINT [DF___mj_BizAppsForms_FormDistributionRecipient___mj_UpdatedAt] DEFAULT GETUTCDATE() FOR [__mj_UpdatedAt];
GO
DECLARE @RecipientEntityID UNIQUEIDENTIFIER = (
    SELECT TOP 1 [ID] FROM [${mjSchema}].[Entity]
    WHERE [BaseTable] = 'FormDistributionRecipient' AND [SchemaName] = '${flyway:defaultSchema}');
IF @RecipientEntityID IS NULL
    THROW 51320, 'V202612021200: no [Entity] row for FormDistributionRecipient in this schema. Run the migrations in order.', 1;
DECLARE @PersonEntityID UNIQUEIDENTIFIER = (
    SELECT TOP 1 [ID] FROM [${mjSchema}].[Entity]
    WHERE [BaseTable] = 'Person' AND [SchemaName] = '__mj_BizAppsCommon');
IF @PersonEntityID IS NULL
    THROW 51321, 'V202612021200: no [Entity] row for Person in this schema. Run the migrations in order.', 1;

/* SQL text to insert 19 new entity field(s) */

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = 'a895cdad-e364-4b7e-bc81-50bcaea6be7e' OR (EntityID = '1FC60BDA-25B8-473B-ACE5-1238670D3535' AND Name = 'ReminderIntervalDays')) BEGIN
         INSERT INTO [${mjSchema}].[EntityField]
         (
            [ID],
            [EntityID],
            [Sequence],
            [Name],
            [DisplayName],
            [Description],
            [Type],
            [Length],
            [Precision],
            [Scale],
            [AllowsNull],
            [DefaultValue],
            [AutoIncrement],
            [AllowUpdateAPI],
            [IsVirtual],
            [IsComputed],
            [RelatedEntityID],
            [RelatedEntityFieldName],
            [IsNameField],
            [IncludeInUserSearchAPI],
            [IncludeRelatedEntityNameFieldInBaseView],
            [DefaultInView],
            [IsPrimaryKey],
            [IsUnique],
            [RelatedEntityDisplayType],
            [__mj_CreatedAt],
            [__mj_UpdatedAt]
         )
         VALUES
         (
            'a895cdad-e364-4b7e-bc81-50bcaea6be7e',
            '1FC60BDA-25B8-473B-ACE5-1238670D3535', -- Entity: MJ_BizApps_Forms: Form Distributions
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = '1FC60BDA-25B8-473B-ACE5-1238670D3535'),
            'ReminderIntervalDays',
            'Reminder Interval Days',
            'Email distributions: days between reminders to recipients who have not submitted. NULL = no reminders',
            'int',
            4,
            10,
            0,
            1,
            NULL,
            0,
            1,
            0,
            0,
            NULL,
            NULL,
            0,
            0,
            0,
            0,
            0,
            0,
            'Search',
            GETUTCDATE(),
            GETUTCDATE()
         )
      END;

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = '4be9e81a-cc42-4c0a-921c-3f4bfd4a5f50' OR (EntityID = '1FC60BDA-25B8-473B-ACE5-1238670D3535' AND Name = 'MaxReminders')) BEGIN
         INSERT INTO [${mjSchema}].[EntityField]
         (
            [ID],
            [EntityID],
            [Sequence],
            [Name],
            [DisplayName],
            [Description],
            [Type],
            [Length],
            [Precision],
            [Scale],
            [AllowsNull],
            [DefaultValue],
            [AutoIncrement],
            [AllowUpdateAPI],
            [IsVirtual],
            [IsComputed],
            [RelatedEntityID],
            [RelatedEntityFieldName],
            [IsNameField],
            [IncludeInUserSearchAPI],
            [IncludeRelatedEntityNameFieldInBaseView],
            [DefaultInView],
            [IsPrimaryKey],
            [IsUnique],
            [RelatedEntityDisplayType],
            [__mj_CreatedAt],
            [__mj_UpdatedAt]
         )
         VALUES
         (
            '4be9e81a-cc42-4c0a-921c-3f4bfd4a5f50',
            '1FC60BDA-25B8-473B-ACE5-1238670D3535', -- Entity: MJ_BizApps_Forms: Form Distributions
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = '1FC60BDA-25B8-473B-ACE5-1238670D3535'),
            'MaxReminders',
            'Max Reminders',
            'Email distributions: the most reminders any one recipient is sent. 0 = no reminders',
            'int',
            4,
            10,
            0,
            0,
            '(0)',
            0,
            1,
            0,
            0,
            NULL,
            NULL,
            0,
            0,
            0,
            0,
            0,
            0,
            'Search',
            GETUTCDATE(),
            GETUTCDATE()
         )
      END;

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = '9ad5a968-06df-4ce6-8d3f-ade4a8b987b1' OR (EntityID = @RecipientEntityID AND Name = 'ID')) BEGIN
         INSERT INTO [${mjSchema}].[EntityField]
         (
            [ID],
            [EntityID],
            [Sequence],
            [Name],
            [DisplayName],
            [Description],
            [Type],
            [Length],
            [Precision],
            [Scale],
            [AllowsNull],
            [DefaultValue],
            [AutoIncrement],
            [AllowUpdateAPI],
            [IsVirtual],
            [IsComputed],
            [RelatedEntityID],
            [RelatedEntityFieldName],
            [IsNameField],
            [IncludeInUserSearchAPI],
            [IncludeRelatedEntityNameFieldInBaseView],
            [DefaultInView],
            [IsPrimaryKey],
            [IsUnique],
            [RelatedEntityDisplayType],
            [__mj_CreatedAt],
            [__mj_UpdatedAt]
         )
         VALUES
         (
            '9ad5a968-06df-4ce6-8d3f-ade4a8b987b1',
            @RecipientEntityID, -- Entity: MJ_BizApps_Forms: Form Distribution Recipients
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = @RecipientEntityID),
            'ID',
            'ID',
            NULL,
            'uniqueidentifier',
            16,
            0,
            0,
            0,
            'newsequentialid()',
            0,
            0,
            0,
            0,
            NULL,
            NULL,
            0,
            0,
            0,
            0,
            1,
            1,
            'Search',
            GETUTCDATE(),
            GETUTCDATE()
         )
      END;

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = 'd202b133-81ad-41e5-84bd-d96869fbdc9c' OR (EntityID = @RecipientEntityID AND Name = 'FormDistributionID')) BEGIN
         INSERT INTO [${mjSchema}].[EntityField]
         (
            [ID],
            [EntityID],
            [Sequence],
            [Name],
            [DisplayName],
            [Description],
            [Type],
            [Length],
            [Precision],
            [Scale],
            [AllowsNull],
            [DefaultValue],
            [AutoIncrement],
            [AllowUpdateAPI],
            [IsVirtual],
            [IsComputed],
            [RelatedEntityID],
            [RelatedEntityFieldName],
            [IsNameField],
            [IncludeInUserSearchAPI],
            [IncludeRelatedEntityNameFieldInBaseView],
            [DefaultInView],
            [IsPrimaryKey],
            [IsUnique],
            [RelatedEntityDisplayType],
            [__mj_CreatedAt],
            [__mj_UpdatedAt]
         )
         VALUES
         (
            'd202b133-81ad-41e5-84bd-d96869fbdc9c',
            @RecipientEntityID, -- Entity: MJ_BizApps_Forms: Form Distribution Recipients
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = @RecipientEntityID),
            'FormDistributionID',
            'Form Distribution ID',
            'The Email distribution this recipient belongs to',
            'uniqueidentifier',
            16,
            0,
            0,
            0,
            NULL,
            0,
            1,
            0,
            0,
            '1FC60BDA-25B8-473B-ACE5-1238670D3535',
            'ID',
            0,
            0,
            1,
            0,
            0,
            0,
            'Search',
            GETUTCDATE(),
            GETUTCDATE()
         )
      END;

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = 'cd706927-f35f-434d-ab10-d799c5c54403' OR (EntityID = @RecipientEntityID AND Name = 'PersonID')) BEGIN
         INSERT INTO [${mjSchema}].[EntityField]
         (
            [ID],
            [EntityID],
            [Sequence],
            [Name],
            [DisplayName],
            [Description],
            [Type],
            [Length],
            [Precision],
            [Scale],
            [AllowsNull],
            [DefaultValue],
            [AutoIncrement],
            [AllowUpdateAPI],
            [IsVirtual],
            [IsComputed],
            [RelatedEntityID],
            [RelatedEntityFieldName],
            [IsNameField],
            [IncludeInUserSearchAPI],
            [IncludeRelatedEntityNameFieldInBaseView],
            [DefaultInView],
            [IsPrimaryKey],
            [IsUnique],
            [RelatedEntityDisplayType],
            [__mj_CreatedAt],
            [__mj_UpdatedAt]
         )
         VALUES
         (
            'cd706927-f35f-434d-ab10-d799c5c54403',
            @RecipientEntityID, -- Entity: MJ_BizApps_Forms: Form Distribution Recipients
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = @RecipientEntityID),
            'PersonID',
            'Person ID',
            'The bizapps-common Person this recipient is, when the host knows them; their responses are attributed to this person',
            'uniqueidentifier',
            16,
            0,
            0,
            1,
            NULL,
            0,
            1,
            0,
            0,
            @PersonEntityID,
            'ID',
            0,
            0,
            1,
            0,
            0,
            0,
            'Search',
            GETUTCDATE(),
            GETUTCDATE()
         )
      END;

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = '979ca575-5f5f-464a-8682-e5765e198b1a' OR (EntityID = @RecipientEntityID AND Name = 'Email')) BEGIN
         INSERT INTO [${mjSchema}].[EntityField]
         (
            [ID],
            [EntityID],
            [Sequence],
            [Name],
            [DisplayName],
            [Description],
            [Type],
            [Length],
            [Precision],
            [Scale],
            [AllowsNull],
            [DefaultValue],
            [AutoIncrement],
            [AllowUpdateAPI],
            [IsVirtual],
            [IsComputed],
            [RelatedEntityID],
            [RelatedEntityFieldName],
            [IsNameField],
            [IncludeInUserSearchAPI],
            [IncludeRelatedEntityNameFieldInBaseView],
            [DefaultInView],
            [IsPrimaryKey],
            [IsUnique],
            [RelatedEntityDisplayType],
            [__mj_CreatedAt],
            [__mj_UpdatedAt]
         )
         VALUES
         (
            '979ca575-5f5f-464a-8682-e5765e198b1a',
            @RecipientEntityID, -- Entity: MJ_BizApps_Forms: Form Distribution Recipients
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = @RecipientEntityID),
            'Email',
            'Email',
            'The address the invitation and reminders go to; unique within the distribution, so adding it twice is a no-op',
            'nvarchar',
            640,
            0,
            0,
            0,
            NULL,
            0,
            1,
            0,
            0,
            NULL,
            NULL,
            0,
            0,
            0,
            1,
            0,
            0,
            'Search',
            GETUTCDATE(),
            GETUTCDATE()
         )
      END;

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = '5503dd2c-341d-4656-82e1-aa5278745682' OR (EntityID = @RecipientEntityID AND Name = 'Name')) BEGIN
         INSERT INTO [${mjSchema}].[EntityField]
         (
            [ID],
            [EntityID],
            [Sequence],
            [Name],
            [DisplayName],
            [Description],
            [Type],
            [Length],
            [Precision],
            [Scale],
            [AllowsNull],
            [DefaultValue],
            [AutoIncrement],
            [AllowUpdateAPI],
            [IsVirtual],
            [IsComputed],
            [RelatedEntityID],
            [RelatedEntityFieldName],
            [IsNameField],
            [IncludeInUserSearchAPI],
            [IncludeRelatedEntityNameFieldInBaseView],
            [DefaultInView],
            [IsPrimaryKey],
            [IsUnique],
            [RelatedEntityDisplayType],
            [__mj_CreatedAt],
            [__mj_UpdatedAt]
         )
         VALUES
         (
            '5503dd2c-341d-4656-82e1-aa5278745682',
            @RecipientEntityID, -- Entity: MJ_BizApps_Forms: Form Distribution Recipients
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = @RecipientEntityID),
            'Name',
            'Name',
            'The name used to greet the recipient in emails',
            'nvarchar',
            600,
            0,
            0,
            1,
            NULL,
            0,
            1,
            0,
            0,
            NULL,
            NULL,
            1,
            1,
            0,
            1,
            0,
            0,
            'Search',
            GETUTCDATE(),
            GETUTCDATE()
         )
      END;

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = '19382fee-8e03-4bef-a430-789ce1f4cb5e' OR (EntityID = @RecipientEntityID AND Name = 'ExternalKey')) BEGIN
         INSERT INTO [${mjSchema}].[EntityField]
         (
            [ID],
            [EntityID],
            [Sequence],
            [Name],
            [DisplayName],
            [Description],
            [Type],
            [Length],
            [Precision],
            [Scale],
            [AllowsNull],
            [DefaultValue],
            [AutoIncrement],
            [AllowUpdateAPI],
            [IsVirtual],
            [IsComputed],
            [RelatedEntityID],
            [RelatedEntityFieldName],
            [IsNameField],
            [IncludeInUserSearchAPI],
            [IncludeRelatedEntityNameFieldInBaseView],
            [DefaultInView],
            [IsPrimaryKey],
            [IsUnique],
            [RelatedEntityDisplayType],
            [__mj_CreatedAt],
            [__mj_UpdatedAt]
         )
         VALUES
         (
            '19382fee-8e03-4bef-a430-789ce1f4cb5e',
            @RecipientEntityID, -- Entity: MJ_BizApps_Forms: Form Distribution Recipients
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = @RecipientEntityID),
            'ExternalKey',
            'External Key',
            'The caller''s own identifier for this recipient (for example a member or CRM contact id); opaque to Forms',
            'nvarchar',
            400,
            0,
            0,
            1,
            NULL,
            0,
            1,
            0,
            0,
            NULL,
            NULL,
            0,
            0,
            0,
            0,
            0,
            0,
            'Search',
            GETUTCDATE(),
            GETUTCDATE()
         )
      END;

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = '52c3b723-898d-452f-ad5c-f937f22c681e' OR (EntityID = @RecipientEntityID AND Name = 'Status')) BEGIN
         INSERT INTO [${mjSchema}].[EntityField]
         (
            [ID],
            [EntityID],
            [Sequence],
            [Name],
            [DisplayName],
            [Description],
            [Type],
            [Length],
            [Precision],
            [Scale],
            [AllowsNull],
            [DefaultValue],
            [AutoIncrement],
            [AllowUpdateAPI],
            [IsVirtual],
            [IsComputed],
            [RelatedEntityID],
            [RelatedEntityFieldName],
            [IsNameField],
            [IncludeInUserSearchAPI],
            [IncludeRelatedEntityNameFieldInBaseView],
            [DefaultInView],
            [IsPrimaryKey],
            [IsUnique],
            [RelatedEntityDisplayType],
            [__mj_CreatedAt],
            [__mj_UpdatedAt]
         )
         VALUES
         (
            '52c3b723-898d-452f-ad5c-f937f22c681e',
            @RecipientEntityID, -- Entity: MJ_BizApps_Forms: Form Distribution Recipients
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = @RecipientEntityID),
            'Status',
            'Status',
            'Where the recipient is: Pending (not yet invited), Invited, Opened, Started, Submitted, or the terminal Bounced, Declined or Revoked. Moves forward only',
            'nvarchar',
            40,
            0,
            0,
            0,
            'Pending',
            0,
            1,
            0,
            0,
            NULL,
            NULL,
            0,
            0,
            0,
            0,
            0,
            0,
            'Search',
            GETUTCDATE(),
            GETUTCDATE()
         )
      END;

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = 'fc1e79a1-bf6f-46af-aa57-e0bb95ed22f1' OR (EntityID = @RecipientEntityID AND Name = 'MagicLinkInviteID')) BEGIN
         INSERT INTO [${mjSchema}].[EntityField]
         (
            [ID],
            [EntityID],
            [Sequence],
            [Name],
            [DisplayName],
            [Description],
            [Type],
            [Length],
            [Precision],
            [Scale],
            [AllowsNull],
            [DefaultValue],
            [AutoIncrement],
            [AllowUpdateAPI],
            [IsVirtual],
            [IsComputed],
            [RelatedEntityID],
            [RelatedEntityFieldName],
            [IsNameField],
            [IncludeInUserSearchAPI],
            [IncludeRelatedEntityNameFieldInBaseView],
            [DefaultInView],
            [IsPrimaryKey],
            [IsUnique],
            [RelatedEntityDisplayType],
            [__mj_CreatedAt],
            [__mj_UpdatedAt]
         )
         VALUES
         (
            'fc1e79a1-bf6f-46af-aa57-e0bb95ed22f1',
            @RecipientEntityID, -- Entity: MJ_BizApps_Forms: Form Distribution Recipients
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = @RecipientEntityID),
            'MagicLinkInviteID',
            'Magic Link Invite ID',
            'The core magic-link invite behind the personal link, scoped to this recipient (its ResourceID is this row''s ID). Written only by the recipient invitation flow',
            'uniqueidentifier',
            16,
            0,
            0,
            1,
            NULL,
            0,
            1,
            0,
            0,
            NULL,
            NULL,
            0,
            0,
            0,
            0,
            0,
            0,
            'Search',
            GETUTCDATE(),
            GETUTCDATE()
         )
      END;

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = '40abcc84-6c45-4255-a316-22f2a088e58b' OR (EntityID = @RecipientEntityID AND Name = 'InviteToken')) BEGIN
         INSERT INTO [${mjSchema}].[EntityField]
         (
            [ID],
            [EntityID],
            [Sequence],
            [Name],
            [DisplayName],
            [Description],
            [Type],
            [Length],
            [Precision],
            [Scale],
            [AllowsNull],
            [DefaultValue],
            [AutoIncrement],
            [AllowUpdateAPI],
            [IsVirtual],
            [IsComputed],
            [RelatedEntityID],
            [RelatedEntityFieldName],
            [IsNameField],
            [IncludeInUserSearchAPI],
            [IncludeRelatedEntityNameFieldInBaseView],
            [DefaultInView],
            [IsPrimaryKey],
            [IsUnique],
            [RelatedEntityDisplayType],
            [__mj_CreatedAt],
            [__mj_UpdatedAt]
         )
         VALUES
         (
            '40abcc84-6c45-4255-a316-22f2a088e58b',
            @RecipientEntityID, -- Entity: MJ_BizApps_Forms: Form Distribution Recipients
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = @RecipientEntityID),
            'InviteToken',
            'Invite Token',
            'The raw personal-link token, kept (as FormDistribution.PublicLinkToken is) so reminders and copy-link hand out the same link as the first invitation. Replaced only by an explicit reissue',
            'nvarchar',
            400,
            0,
            0,
            1,
            NULL,
            0,
            1,
            0,
            0,
            NULL,
            NULL,
            0,
            0,
            0,
            0,
            0,
            0,
            'Search',
            GETUTCDATE(),
            GETUTCDATE()
         )
      END;

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = 'e226a53c-3c3d-40df-9dac-fa57541503ee' OR (EntityID = @RecipientEntityID AND Name = 'FormResponseID')) BEGIN
         INSERT INTO [${mjSchema}].[EntityField]
         (
            [ID],
            [EntityID],
            [Sequence],
            [Name],
            [DisplayName],
            [Description],
            [Type],
            [Length],
            [Precision],
            [Scale],
            [AllowsNull],
            [DefaultValue],
            [AutoIncrement],
            [AllowUpdateAPI],
            [IsVirtual],
            [IsComputed],
            [RelatedEntityID],
            [RelatedEntityFieldName],
            [IsNameField],
            [IncludeInUserSearchAPI],
            [IncludeRelatedEntityNameFieldInBaseView],
            [DefaultInView],
            [IsPrimaryKey],
            [IsUnique],
            [RelatedEntityDisplayType],
            [__mj_CreatedAt],
            [__mj_UpdatedAt]
         )
         VALUES
         (
            'e226a53c-3c3d-40df-9dac-fa57541503ee',
            @RecipientEntityID, -- Entity: MJ_BizApps_Forms: Form Distribution Recipients
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = @RecipientEntityID),
            'FormResponseID',
            'Form Response ID',
            'The one response this recipient owns, linked by their first save; any device opening their link resumes it',
            'uniqueidentifier',
            16,
            0,
            0,
            1,
            NULL,
            0,
            1,
            0,
            0,
            '63600739-7165-4BDC-B7D7-19A1B1951DFA',
            'ID',
            0,
            0,
            0,
            0,
            0,
            0,
            'Search',
            GETUTCDATE(),
            GETUTCDATE()
         )
      END;

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = '9a960a75-7868-4ba3-b35b-34583bafc087' OR (EntityID = @RecipientEntityID AND Name = 'InvitedAt')) BEGIN
         INSERT INTO [${mjSchema}].[EntityField]
         (
            [ID],
            [EntityID],
            [Sequence],
            [Name],
            [DisplayName],
            [Description],
            [Type],
            [Length],
            [Precision],
            [Scale],
            [AllowsNull],
            [DefaultValue],
            [AutoIncrement],
            [AllowUpdateAPI],
            [IsVirtual],
            [IsComputed],
            [RelatedEntityID],
            [RelatedEntityFieldName],
            [IsNameField],
            [IncludeInUserSearchAPI],
            [IncludeRelatedEntityNameFieldInBaseView],
            [DefaultInView],
            [IsPrimaryKey],
            [IsUnique],
            [RelatedEntityDisplayType],
            [__mj_CreatedAt],
            [__mj_UpdatedAt]
         )
         VALUES
         (
            '9a960a75-7868-4ba3-b35b-34583bafc087',
            @RecipientEntityID, -- Entity: MJ_BizApps_Forms: Form Distribution Recipients
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = @RecipientEntityID),
            'InvitedAt',
            'Invited At',
            'When the recipient was first invited',
            'datetimeoffset',
            10,
            34,
            7,
            1,
            NULL,
            0,
            1,
            0,
            0,
            NULL,
            NULL,
            0,
            0,
            0,
            0,
            0,
            0,
            'Search',
            GETUTCDATE(),
            GETUTCDATE()
         )
      END;

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = '804eeed9-d75f-4fe2-822d-f15b3a3ab0b0' OR (EntityID = @RecipientEntityID AND Name = 'OpenedAt')) BEGIN
         INSERT INTO [${mjSchema}].[EntityField]
         (
            [ID],
            [EntityID],
            [Sequence],
            [Name],
            [DisplayName],
            [Description],
            [Type],
            [Length],
            [Precision],
            [Scale],
            [AllowsNull],
            [DefaultValue],
            [AutoIncrement],
            [AllowUpdateAPI],
            [IsVirtual],
            [IsComputed],
            [RelatedEntityID],
            [RelatedEntityFieldName],
            [IsNameField],
            [IncludeInUserSearchAPI],
            [IncludeRelatedEntityNameFieldInBaseView],
            [DefaultInView],
            [IsPrimaryKey],
            [IsUnique],
            [RelatedEntityDisplayType],
            [__mj_CreatedAt],
            [__mj_UpdatedAt]
         )
         VALUES
         (
            '804eeed9-d75f-4fe2-822d-f15b3a3ab0b0',
            @RecipientEntityID, -- Entity: MJ_BizApps_Forms: Form Distribution Recipients
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = @RecipientEntityID),
            'OpenedAt',
            'Opened At',
            'When the recipient first opened the form through their link',
            'datetimeoffset',
            10,
            34,
            7,
            1,
            NULL,
            0,
            1,
            0,
            0,
            NULL,
            NULL,
            0,
            0,
            0,
            0,
            0,
            0,
            'Search',
            GETUTCDATE(),
            GETUTCDATE()
         )
      END;

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = '19a27062-3f84-486e-b319-d52062fca83c' OR (EntityID = @RecipientEntityID AND Name = 'StartedAt')) BEGIN
         INSERT INTO [${mjSchema}].[EntityField]
         (
            [ID],
            [EntityID],
            [Sequence],
            [Name],
            [DisplayName],
            [Description],
            [Type],
            [Length],
            [Precision],
            [Scale],
            [AllowsNull],
            [DefaultValue],
            [AutoIncrement],
            [AllowUpdateAPI],
            [IsVirtual],
            [IsComputed],
            [RelatedEntityID],
            [RelatedEntityFieldName],
            [IsNameField],
            [IncludeInUserSearchAPI],
            [IncludeRelatedEntityNameFieldInBaseView],
            [DefaultInView],
            [IsPrimaryKey],
            [IsUnique],
            [RelatedEntityDisplayType],
            [__mj_CreatedAt],
            [__mj_UpdatedAt]
         )
         VALUES
         (
            '19a27062-3f84-486e-b319-d52062fca83c',
            @RecipientEntityID, -- Entity: MJ_BizApps_Forms: Form Distribution Recipients
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = @RecipientEntityID),
            'StartedAt',
            'Started At',
            'When the recipient first saved an answer',
            'datetimeoffset',
            10,
            34,
            7,
            1,
            NULL,
            0,
            1,
            0,
            0,
            NULL,
            NULL,
            0,
            0,
            0,
            0,
            0,
            0,
            'Search',
            GETUTCDATE(),
            GETUTCDATE()
         )
      END;

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = 'f04dec7a-a7e5-4503-af47-ddf50f860660' OR (EntityID = @RecipientEntityID AND Name = 'SubmittedAt')) BEGIN
         INSERT INTO [${mjSchema}].[EntityField]
         (
            [ID],
            [EntityID],
            [Sequence],
            [Name],
            [DisplayName],
            [Description],
            [Type],
            [Length],
            [Precision],
            [Scale],
            [AllowsNull],
            [DefaultValue],
            [AutoIncrement],
            [AllowUpdateAPI],
            [IsVirtual],
            [IsComputed],
            [RelatedEntityID],
            [RelatedEntityFieldName],
            [IsNameField],
            [IncludeInUserSearchAPI],
            [IncludeRelatedEntityNameFieldInBaseView],
            [DefaultInView],
            [IsPrimaryKey],
            [IsUnique],
            [RelatedEntityDisplayType],
            [__mj_CreatedAt],
            [__mj_UpdatedAt]
         )
         VALUES
         (
            'f04dec7a-a7e5-4503-af47-ddf50f860660',
            @RecipientEntityID, -- Entity: MJ_BizApps_Forms: Form Distribution Recipients
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = @RecipientEntityID),
            'SubmittedAt',
            'Submitted At',
            'When the recipient first submitted their response',
            'datetimeoffset',
            10,
            34,
            7,
            1,
            NULL,
            0,
            1,
            0,
            0,
            NULL,
            NULL,
            0,
            0,
            0,
            0,
            0,
            0,
            'Search',
            GETUTCDATE(),
            GETUTCDATE()
         )
      END;

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = '25b04edc-7b72-46e7-8017-8f213db51dc5' OR (EntityID = @RecipientEntityID AND Name = 'LastReminderAt')) BEGIN
         INSERT INTO [${mjSchema}].[EntityField]
         (
            [ID],
            [EntityID],
            [Sequence],
            [Name],
            [DisplayName],
            [Description],
            [Type],
            [Length],
            [Precision],
            [Scale],
            [AllowsNull],
            [DefaultValue],
            [AutoIncrement],
            [AllowUpdateAPI],
            [IsVirtual],
            [IsComputed],
            [RelatedEntityID],
            [RelatedEntityFieldName],
            [IsNameField],
            [IncludeInUserSearchAPI],
            [IncludeRelatedEntityNameFieldInBaseView],
            [DefaultInView],
            [IsPrimaryKey],
            [IsUnique],
            [RelatedEntityDisplayType],
            [__mj_CreatedAt],
            [__mj_UpdatedAt]
         )
         VALUES
         (
            '25b04edc-7b72-46e7-8017-8f213db51dc5',
            @RecipientEntityID, -- Entity: MJ_BizApps_Forms: Form Distribution Recipients
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = @RecipientEntityID),
            'LastReminderAt',
            'Last Reminder At',
            'When the last reminder was sent; the next is due ReminderIntervalDays after it',
            'datetimeoffset',
            10,
            34,
            7,
            1,
            NULL,
            0,
            1,
            0,
            0,
            NULL,
            NULL,
            0,
            0,
            0,
            0,
            0,
            0,
            'Search',
            GETUTCDATE(),
            GETUTCDATE()
         )
      END;

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = '1e2e9ae4-9ac9-490d-b925-1d89729359d6' OR (EntityID = @RecipientEntityID AND Name = 'ReminderCount')) BEGIN
         INSERT INTO [${mjSchema}].[EntityField]
         (
            [ID],
            [EntityID],
            [Sequence],
            [Name],
            [DisplayName],
            [Description],
            [Type],
            [Length],
            [Precision],
            [Scale],
            [AllowsNull],
            [DefaultValue],
            [AutoIncrement],
            [AllowUpdateAPI],
            [IsVirtual],
            [IsComputed],
            [RelatedEntityID],
            [RelatedEntityFieldName],
            [IsNameField],
            [IncludeInUserSearchAPI],
            [IncludeRelatedEntityNameFieldInBaseView],
            [DefaultInView],
            [IsPrimaryKey],
            [IsUnique],
            [RelatedEntityDisplayType],
            [__mj_CreatedAt],
            [__mj_UpdatedAt]
         )
         VALUES
         (
            '1e2e9ae4-9ac9-490d-b925-1d89729359d6',
            @RecipientEntityID, -- Entity: MJ_BizApps_Forms: Form Distribution Recipients
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = @RecipientEntityID),
            'ReminderCount',
            'Reminder Count',
            'How many reminders have been sent; reminders stop at the distribution''s MaxReminders',
            'int',
            4,
            10,
            0,
            0,
            '(0)',
            0,
            1,
            0,
            0,
            NULL,
            NULL,
            0,
            0,
            0,
            0,
            0,
            0,
            'Search',
            GETUTCDATE(),
            GETUTCDATE()
         )
      END;

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = 'ea77feda-912e-4682-b762-e282e3162cb9' OR (EntityID = @RecipientEntityID AND Name = 'LastSendError')) BEGIN
         INSERT INTO [${mjSchema}].[EntityField]
         (
            [ID],
            [EntityID],
            [Sequence],
            [Name],
            [DisplayName],
            [Description],
            [Type],
            [Length],
            [Precision],
            [Scale],
            [AllowsNull],
            [DefaultValue],
            [AutoIncrement],
            [AllowUpdateAPI],
            [IsVirtual],
            [IsComputed],
            [RelatedEntityID],
            [RelatedEntityFieldName],
            [IsNameField],
            [IncludeInUserSearchAPI],
            [IncludeRelatedEntityNameFieldInBaseView],
            [DefaultInView],
            [IsPrimaryKey],
            [IsUnique],
            [RelatedEntityDisplayType],
            [__mj_CreatedAt],
            [__mj_UpdatedAt]
         )
         VALUES
         (
            'ea77feda-912e-4682-b762-e282e3162cb9',
            @RecipientEntityID, -- Entity: MJ_BizApps_Forms: Form Distribution Recipients
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = @RecipientEntityID),
            'LastSendError',
            'Last Send Error',
            'Why the last invitation or reminder email failed to send; cleared by the next successful send',
            'nvarchar',
            -1,
            0,
            0,
            1,
            NULL,
            0,
            1,
            0,
            0,
            NULL,
            NULL,
            0,
            0,
            0,
            0,
            0,
            0,
            'Search',
            GETUTCDATE(),
            GETUTCDATE()
         )
      END;

/* SQL text to sync entity unique keys (2 added, 0 updated, 0 removed) */
IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityUniqueKey] WHERE [ID] = 'f5ca0fc4-424d-4edf-befd-04ad0f86117a' OR ([EntityID] = @RecipientEntityID AND [Name] = 'UQ_FormDistributionRecipient_Email'))
    INSERT INTO [${mjSchema}].[EntityUniqueKey] ([ID], [EntityID], [Name], [FieldNames], [FilterDefinition]) VALUES ('f5ca0fc4-424d-4edf-befd-04ad0f86117a', @RecipientEntityID, 'UQ_FormDistributionRecipient_Email', 'FormDistributionID,Email', NULL);
IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityUniqueKey] WHERE [ID] = '93616996-5117-456e-bfc9-0514915f2316' OR ([EntityID] = @RecipientEntityID AND [Name] = 'UX_FormDistributionRecipient_Response'))
    INSERT INTO [${mjSchema}].[EntityUniqueKey] ([ID], [EntityID], [Name], [FieldNames], [FilterDefinition]) VALUES ('93616996-5117-456e-bfc9-0514915f2316', @RecipientEntityID, 'UX_FormDistributionRecipient_Response', 'FormResponseID', '([FormResponseID] IS NOT NULL)');

/* SQL text to sync 8 entity field value row(s) for entity field ID 52C3B723-898D-452F-AD5C-F937F22C681E */
IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityFieldValue] WHERE [ID] = '269c3707-7ac4-4a31-afbd-a5461bd27aad' OR ([EntityFieldID] = '52C3B723-898D-452F-AD5C-F937F22C681E' AND [Value] = 'Bounced'))
    INSERT INTO [${mjSchema}].[EntityFieldValue] ([ID], [EntityFieldID], [Sequence], [Value], [Code], [Source], [__mj_CreatedAt], [__mj_UpdatedAt])
    VALUES ('269c3707-7ac4-4a31-afbd-a5461bd27aad', '52C3B723-898D-452F-AD5C-F937F22C681E', 1, 'Bounced', 'Bounced', 'Check', GETUTCDATE(), GETUTCDATE());
IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityFieldValue] WHERE [ID] = '3e35bad0-f2da-4d35-95fc-ec914c9039fa' OR ([EntityFieldID] = '52C3B723-898D-452F-AD5C-F937F22C681E' AND [Value] = 'Declined'))
    INSERT INTO [${mjSchema}].[EntityFieldValue] ([ID], [EntityFieldID], [Sequence], [Value], [Code], [Source], [__mj_CreatedAt], [__mj_UpdatedAt])
    VALUES ('3e35bad0-f2da-4d35-95fc-ec914c9039fa', '52C3B723-898D-452F-AD5C-F937F22C681E', 2, 'Declined', 'Declined', 'Check', GETUTCDATE(), GETUTCDATE());
IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityFieldValue] WHERE [ID] = 'af76804f-c82f-471b-b403-3b0f16d71889' OR ([EntityFieldID] = '52C3B723-898D-452F-AD5C-F937F22C681E' AND [Value] = 'Invited'))
    INSERT INTO [${mjSchema}].[EntityFieldValue] ([ID], [EntityFieldID], [Sequence], [Value], [Code], [Source], [__mj_CreatedAt], [__mj_UpdatedAt])
    VALUES ('af76804f-c82f-471b-b403-3b0f16d71889', '52C3B723-898D-452F-AD5C-F937F22C681E', 3, 'Invited', 'Invited', 'Check', GETUTCDATE(), GETUTCDATE());
IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityFieldValue] WHERE [ID] = 'cdf8a518-4e76-4045-9a93-1ab81c010f76' OR ([EntityFieldID] = '52C3B723-898D-452F-AD5C-F937F22C681E' AND [Value] = 'Opened'))
    INSERT INTO [${mjSchema}].[EntityFieldValue] ([ID], [EntityFieldID], [Sequence], [Value], [Code], [Source], [__mj_CreatedAt], [__mj_UpdatedAt])
    VALUES ('cdf8a518-4e76-4045-9a93-1ab81c010f76', '52C3B723-898D-452F-AD5C-F937F22C681E', 4, 'Opened', 'Opened', 'Check', GETUTCDATE(), GETUTCDATE());
IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityFieldValue] WHERE [ID] = '2848dc37-2e53-4913-b8d0-b169c1ba5900' OR ([EntityFieldID] = '52C3B723-898D-452F-AD5C-F937F22C681E' AND [Value] = 'Pending'))
    INSERT INTO [${mjSchema}].[EntityFieldValue] ([ID], [EntityFieldID], [Sequence], [Value], [Code], [Source], [__mj_CreatedAt], [__mj_UpdatedAt])
    VALUES ('2848dc37-2e53-4913-b8d0-b169c1ba5900', '52C3B723-898D-452F-AD5C-F937F22C681E', 5, 'Pending', 'Pending', 'Check', GETUTCDATE(), GETUTCDATE());
IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityFieldValue] WHERE [ID] = 'cd4c95b6-50fe-400b-950c-33f37d94f92f' OR ([EntityFieldID] = '52C3B723-898D-452F-AD5C-F937F22C681E' AND [Value] = 'Revoked'))
    INSERT INTO [${mjSchema}].[EntityFieldValue] ([ID], [EntityFieldID], [Sequence], [Value], [Code], [Source], [__mj_CreatedAt], [__mj_UpdatedAt])
    VALUES ('cd4c95b6-50fe-400b-950c-33f37d94f92f', '52C3B723-898D-452F-AD5C-F937F22C681E', 6, 'Revoked', 'Revoked', 'Check', GETUTCDATE(), GETUTCDATE());
IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityFieldValue] WHERE [ID] = '1adc184a-ab15-453f-a89f-55f8aac53089' OR ([EntityFieldID] = '52C3B723-898D-452F-AD5C-F937F22C681E' AND [Value] = 'Started'))
    INSERT INTO [${mjSchema}].[EntityFieldValue] ([ID], [EntityFieldID], [Sequence], [Value], [Code], [Source], [__mj_CreatedAt], [__mj_UpdatedAt])
    VALUES ('1adc184a-ab15-453f-a89f-55f8aac53089', '52C3B723-898D-452F-AD5C-F937F22C681E', 7, 'Started', 'Started', 'Check', GETUTCDATE(), GETUTCDATE());
IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityFieldValue] WHERE [ID] = '73865e66-a128-407e-a322-3f4e0dfe6499' OR ([EntityFieldID] = '52C3B723-898D-452F-AD5C-F937F22C681E' AND [Value] = 'Submitted'))
    INSERT INTO [${mjSchema}].[EntityFieldValue] ([ID], [EntityFieldID], [Sequence], [Value], [Code], [Source], [__mj_CreatedAt], [__mj_UpdatedAt])
    VALUES ('73865e66-a128-407e-a322-3f4e0dfe6499', '52C3B723-898D-452F-AD5C-F937F22C681E', 8, 'Submitted', 'Submitted', 'Check', GETUTCDATE(), GETUTCDATE());

/* SQL text to update ValueListType for entity field ID 52C3B723-898D-452F-AD5C-F937F22C681E */
UPDATE [${mjSchema}].[EntityField] SET ValueListType='List' WHERE ID='52C3B723-898D-452F-AD5C-F937F22C681E';


/* Create Entity Relationship: MJ_BizApps_Forms: Form Distributions -> MJ_BizApps_Forms: Form Distribution Recipients (One To Many via FormDistributionID) */
   IF NOT EXISTS (
      SELECT 1 FROM [${mjSchema}].[EntityRelationship] WHERE [ID] = '25058b9c-7e28-4179-8180-15456cdd0238' OR ([EntityID] = '1FC60BDA-25B8-473B-ACE5-1238670D3535' AND [RelatedEntityID] = @RecipientEntityID AND [RelatedEntityJoinField] = 'FormDistributionID')
   )
   BEGIN
      INSERT INTO [${mjSchema}].[EntityRelationship] ([ID], [EntityID], [RelatedEntityID], [RelatedEntityJoinField], [Type], [BundleInAPI], [DisplayInForm], [Sequence], [__mj_CreatedAt], [__mj_UpdatedAt])
                    VALUES ('25058b9c-7e28-4179-8180-15456cdd0238', '1FC60BDA-25B8-473B-ACE5-1238670D3535', @RecipientEntityID, 'FormDistributionID', 'One To Many', 1, 1, 3, GETUTCDATE(), GETUTCDATE())
   END;


/* Create Entity Relationship: MJ_BizApps_Forms: Form Responses -> MJ_BizApps_Forms: Form Distribution Recipients (One To Many via FormResponseID) */
   IF NOT EXISTS (
      SELECT 1 FROM [${mjSchema}].[EntityRelationship] WHERE [ID] = '3a88a03d-326c-49d7-ade7-75f1616b5b1e' OR ([EntityID] = '63600739-7165-4BDC-B7D7-19A1B1951DFA' AND [RelatedEntityID] = @RecipientEntityID AND [RelatedEntityJoinField] = 'FormResponseID')
   )
   BEGIN
      INSERT INTO [${mjSchema}].[EntityRelationship] ([ID], [EntityID], [RelatedEntityID], [RelatedEntityJoinField], [Type], [BundleInAPI], [DisplayInForm], [Sequence], [__mj_CreatedAt], [__mj_UpdatedAt])
                    VALUES ('3a88a03d-326c-49d7-ade7-75f1616b5b1e', '63600739-7165-4BDC-B7D7-19A1B1951DFA', @RecipientEntityID, 'FormResponseID', 'One To Many', 1, 1, 5, GETUTCDATE(), GETUTCDATE())
   END;


/* Create Entity Relationship: MJ_BizApps_Common: People -> MJ_BizApps_Forms: Form Distribution Recipients (One To Many via PersonID) */
   IF NOT EXISTS (
      SELECT 1 FROM [${mjSchema}].[EntityRelationship] WHERE [ID] = '663447d9-0825-4b57-9d51-bb7ea7285fdf' OR ([EntityID] = @PersonEntityID AND [RelatedEntityID] = @RecipientEntityID AND [RelatedEntityJoinField] = 'PersonID')
   )
   BEGIN
      INSERT INTO [${mjSchema}].[EntityRelationship] ([ID], [EntityID], [RelatedEntityID], [RelatedEntityJoinField], [Type], [BundleInAPI], [DisplayInForm], [Sequence], [__mj_CreatedAt], [__mj_UpdatedAt])
                    VALUES ('663447d9-0825-4b57-9d51-bb7ea7285fdf', @PersonEntityID, @RecipientEntityID, 'PersonID', 'One To Many', 1, 1, 21, GETUTCDATE(), GETUTCDATE())
   END;

/* SQL text to update entity field related entity name field map for entity field ID D202B133-81AD-41E5-84BD-D96869FBDC9C */
EXEC [${mjSchema}].[spUpdateEntityFieldRelatedEntityNameFieldMap] @EntityFieldID='D202B133-81AD-41E5-84BD-D96869FBDC9C', @RelatedEntityNameFieldMap='FormDistribution';

/* SQL text to update entity field related entity name field map for entity field ID CD706927-F35F-434D-AB10-D799C5C54403 */
EXEC [${mjSchema}].[spUpdateEntityFieldRelatedEntityNameFieldMap] @EntityFieldID='CD706927-F35F-434D-AB10-D799C5C54403', @RelatedEntityNameFieldMap='Person';

/* SQL text to update entity field related entity name field map for entity field ID E226A53C-3C3D-40DF-9DAC-FA57541503EE */
EXEC [${mjSchema}].[spUpdateEntityFieldRelatedEntityNameFieldMap] @EntityFieldID='E226A53C-3C3D-40DF-9DAC-FA57541503EE', @RelatedEntityNameFieldMap='FormResponse';

/* Index for Foreign Keys for FormDistributionRecipient */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Forms: Form Distribution Recipients
-- Item: Index for Foreign Keys
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------
-- Index for foreign key FormDistributionID in table FormDistributionRecipient
-- Skipped when the index exists or another unfiltered index already leads with the column.
IF NOT EXISTS (
    SELECT 1
    FROM sys.indexes
    WHERE name = 'IDX_AUTO_MJ_FKEY_FormDistributionRecipient_FormDistributionID'
    AND object_id = OBJECT_ID('[${flyway:defaultSchema}].[FormDistributionRecipient]')
    UNION ALL
    SELECT 1
    FROM sys.indexes i
    WHERE i.object_id = OBJECT_ID('[${flyway:defaultSchema}].[FormDistributionRecipient]')
    AND i.has_filter = 0
    AND i.is_disabled = 0
    AND i.is_hypothetical = 0
    AND (
        SELECT COUNT(*)
        FROM sys.index_columns ic
        WHERE ic.object_id = i.object_id
        AND ic.index_id = i.index_id
        AND ic.is_included_column = 0
        AND ((ic.key_ordinal = 1 AND COL_NAME(ic.object_id, ic.column_id) = 'FormDistributionID'))
    ) = 1
)
CREATE INDEX IDX_AUTO_MJ_FKEY_FormDistributionRecipient_FormDistributionID ON [${flyway:defaultSchema}].[FormDistributionRecipient] ([FormDistributionID]);

-- Index for foreign key PersonID in table FormDistributionRecipient
-- Skipped when the index exists or another unfiltered index already leads with the column.
IF NOT EXISTS (
    SELECT 1
    FROM sys.indexes
    WHERE name = 'IDX_AUTO_MJ_FKEY_FormDistributionRecipient_PersonID'
    AND object_id = OBJECT_ID('[${flyway:defaultSchema}].[FormDistributionRecipient]')
    UNION ALL
    SELECT 1
    FROM sys.indexes i
    WHERE i.object_id = OBJECT_ID('[${flyway:defaultSchema}].[FormDistributionRecipient]')
    AND i.has_filter = 0
    AND i.is_disabled = 0
    AND i.is_hypothetical = 0
    AND (
        SELECT COUNT(*)
        FROM sys.index_columns ic
        WHERE ic.object_id = i.object_id
        AND ic.index_id = i.index_id
        AND ic.is_included_column = 0
        AND ((ic.key_ordinal = 1 AND COL_NAME(ic.object_id, ic.column_id) = 'PersonID'))
    ) = 1
)
CREATE INDEX IDX_AUTO_MJ_FKEY_FormDistributionRecipient_PersonID ON [${flyway:defaultSchema}].[FormDistributionRecipient] ([PersonID]);

-- Index for foreign key FormResponseID in table FormDistributionRecipient
-- Skipped when the index exists or another unfiltered index already leads with the column.
IF NOT EXISTS (
    SELECT 1
    FROM sys.indexes
    WHERE name = 'IDX_AUTO_MJ_FKEY_FormDistributionRecipient_FormResponseID'
    AND object_id = OBJECT_ID('[${flyway:defaultSchema}].[FormDistributionRecipient]')
    UNION ALL
    SELECT 1
    FROM sys.indexes i
    WHERE i.object_id = OBJECT_ID('[${flyway:defaultSchema}].[FormDistributionRecipient]')
    AND i.has_filter = 0
    AND i.is_disabled = 0
    AND i.is_hypothetical = 0
    AND (
        SELECT COUNT(*)
        FROM sys.index_columns ic
        WHERE ic.object_id = i.object_id
        AND ic.index_id = i.index_id
        AND ic.is_included_column = 0
        AND ((ic.key_ordinal = 1 AND COL_NAME(ic.object_id, ic.column_id) = 'FormResponseID'))
    ) = 1
)
CREATE INDEX IDX_AUTO_MJ_FKEY_FormDistributionRecipient_FormResponseID ON [${flyway:defaultSchema}].[FormDistributionRecipient] ([FormResponseID]);

/* Base View SQL for MJ_BizApps_Forms: Form Distribution Recipients */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Forms: Form Distribution Recipients
-- Item: vwFormDistributionRecipients
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- BASE VIEW FOR ENTITY:      MJ_BizApps_Forms: Form Distribution Recipients
-----               SCHEMA:      ${flyway:defaultSchema}
-----               BASE TABLE:  FormDistributionRecipient
-----               PRIMARY KEY: ID
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[vwFormDistributionRecipients]', 'V') IS NOT NULL
    DROP VIEW [${flyway:defaultSchema}].[vwFormDistributionRecipients];
GO

CREATE VIEW [${flyway:defaultSchema}].[vwFormDistributionRecipients]
AS
SELECT
    f.*,
    mjBizAppsFormsFormDistribution_FormDistributionID.[Name] AS [FormDistribution],
    mjBizAppsCommonPerson_PersonID.[DisplayName] AS [Person]
FROM
    [${flyway:defaultSchema}].[FormDistributionRecipient] AS f
LEFT OUTER JOIN
    [${flyway:defaultSchema}].[FormDistribution] AS mjBizAppsFormsFormDistribution_FormDistributionID
  ON
    [f].[FormDistributionID] = mjBizAppsFormsFormDistribution_FormDistributionID.[ID]
LEFT OUTER JOIN
    [__mj_BizAppsCommon].[Person] AS mjBizAppsCommonPerson_PersonID
  ON
    [f].[PersonID] = mjBizAppsCommonPerson_PersonID.[ID]
GO
REVOKE SELECT ON [${flyway:defaultSchema}].[vwFormDistributionRecipients] FROM [cdp_Developer]
REVOKE SELECT ON [${flyway:defaultSchema}].[vwFormDistributionRecipients] FROM [cdp_Integration]
REVOKE SELECT ON [${flyway:defaultSchema}].[vwFormDistributionRecipients] FROM [cdp_UI]
GRANT SELECT ON [${flyway:defaultSchema}].[vwFormDistributionRecipients] TO [cdp_UI], [cdp_Developer], [cdp_Integration];

/* Base View Permissions SQL for MJ_BizApps_Forms: Form Distribution Recipients */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Forms: Form Distribution Recipients
-- Item: Permissions for vwFormDistributionRecipients
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

REVOKE SELECT ON [${flyway:defaultSchema}].[vwFormDistributionRecipients] FROM [cdp_Developer]
REVOKE SELECT ON [${flyway:defaultSchema}].[vwFormDistributionRecipients] FROM [cdp_Integration]
REVOKE SELECT ON [${flyway:defaultSchema}].[vwFormDistributionRecipients] FROM [cdp_UI]
GRANT SELECT ON [${flyway:defaultSchema}].[vwFormDistributionRecipients] TO [cdp_UI], [cdp_Developer], [cdp_Integration];

/* spCreate SQL for MJ_BizApps_Forms: Form Distribution Recipients */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Forms: Form Distribution Recipients
-- Item: spCreateFormDistributionRecipient
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- CREATE PROCEDURE FOR FormDistributionRecipient
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[spCreateFormDistributionRecipient]', 'P') IS NOT NULL
    DROP PROCEDURE [${flyway:defaultSchema}].[spCreateFormDistributionRecipient];
GO

CREATE PROCEDURE [${flyway:defaultSchema}].[spCreateFormDistributionRecipient]
    @ID uniqueidentifier = NULL,
    @FormDistributionID uniqueidentifier,
    @PersonID_Clear bit = 0,
    @PersonID uniqueidentifier = NULL,
    @Email nvarchar(320),
    @Name_Clear bit = 0,
    @Name nvarchar(300) = NULL,
    @ExternalKey_Clear bit = 0,
    @ExternalKey nvarchar(200) = NULL,
    @Status nvarchar(20) = NULL,
    @MagicLinkInviteID_Clear bit = 0,
    @MagicLinkInviteID uniqueidentifier = NULL,
    @InviteToken_Clear bit = 0,
    @InviteToken nvarchar(200) = NULL,
    @FormResponseID_Clear bit = 0,
    @FormResponseID uniqueidentifier = NULL,
    @InvitedAt_Clear bit = 0,
    @InvitedAt datetimeoffset = NULL,
    @OpenedAt_Clear bit = 0,
    @OpenedAt datetimeoffset = NULL,
    @StartedAt_Clear bit = 0,
    @StartedAt datetimeoffset = NULL,
    @SubmittedAt_Clear bit = 0,
    @SubmittedAt datetimeoffset = NULL,
    @LastReminderAt_Clear bit = 0,
    @LastReminderAt datetimeoffset = NULL,
    @ReminderCount int = NULL,
    @LastSendError_Clear bit = 0,
    @LastSendError nvarchar(MAX) = NULL
AS
BEGIN
    SET NOCOUNT ON;
    DECLARE @InsertedRow TABLE ([ID] UNIQUEIDENTIFIER)

    IF @ID IS NOT NULL
    BEGIN
        -- User provided a value, use it
        INSERT INTO [${flyway:defaultSchema}].[FormDistributionRecipient]
            (
                [ID],
                [FormDistributionID],
                [PersonID],
                [Email],
                [Name],
                [ExternalKey],
                [Status],
                [MagicLinkInviteID],
                [InviteToken],
                [FormResponseID],
                [InvitedAt],
                [OpenedAt],
                [StartedAt],
                [SubmittedAt],
                [LastReminderAt],
                [ReminderCount],
                [LastSendError]
            )
        OUTPUT INSERTED.[ID] INTO @InsertedRow
        VALUES
            (
                @ID,
                @FormDistributionID,
                CASE WHEN @PersonID_Clear = 1 THEN NULL ELSE ISNULL(@PersonID, NULL) END,
                @Email,
                CASE WHEN @Name_Clear = 1 THEN NULL ELSE ISNULL(@Name, NULL) END,
                CASE WHEN @ExternalKey_Clear = 1 THEN NULL ELSE ISNULL(@ExternalKey, NULL) END,
                ISNULL(@Status, 'Pending'),
                CASE WHEN @MagicLinkInviteID_Clear = 1 THEN NULL ELSE ISNULL(@MagicLinkInviteID, NULL) END,
                CASE WHEN @InviteToken_Clear = 1 THEN NULL ELSE ISNULL(@InviteToken, NULL) END,
                CASE WHEN @FormResponseID_Clear = 1 THEN NULL ELSE ISNULL(@FormResponseID, NULL) END,
                CASE WHEN @InvitedAt_Clear = 1 THEN NULL ELSE ISNULL(@InvitedAt, NULL) END,
                CASE WHEN @OpenedAt_Clear = 1 THEN NULL ELSE ISNULL(@OpenedAt, NULL) END,
                CASE WHEN @StartedAt_Clear = 1 THEN NULL ELSE ISNULL(@StartedAt, NULL) END,
                CASE WHEN @SubmittedAt_Clear = 1 THEN NULL ELSE ISNULL(@SubmittedAt, NULL) END,
                CASE WHEN @LastReminderAt_Clear = 1 THEN NULL ELSE ISNULL(@LastReminderAt, NULL) END,
                ISNULL(@ReminderCount, 0),
                CASE WHEN @LastSendError_Clear = 1 THEN NULL ELSE ISNULL(@LastSendError, NULL) END
            )
    END
    ELSE
    BEGIN
        -- No value provided, let database use its default (e.g., NEWSEQUENTIALID())
        INSERT INTO [${flyway:defaultSchema}].[FormDistributionRecipient]
            (
                [FormDistributionID],
                [PersonID],
                [Email],
                [Name],
                [ExternalKey],
                [Status],
                [MagicLinkInviteID],
                [InviteToken],
                [FormResponseID],
                [InvitedAt],
                [OpenedAt],
                [StartedAt],
                [SubmittedAt],
                [LastReminderAt],
                [ReminderCount],
                [LastSendError]
            )
        OUTPUT INSERTED.[ID] INTO @InsertedRow
        VALUES
            (
                @FormDistributionID,
                CASE WHEN @PersonID_Clear = 1 THEN NULL ELSE ISNULL(@PersonID, NULL) END,
                @Email,
                CASE WHEN @Name_Clear = 1 THEN NULL ELSE ISNULL(@Name, NULL) END,
                CASE WHEN @ExternalKey_Clear = 1 THEN NULL ELSE ISNULL(@ExternalKey, NULL) END,
                ISNULL(@Status, 'Pending'),
                CASE WHEN @MagicLinkInviteID_Clear = 1 THEN NULL ELSE ISNULL(@MagicLinkInviteID, NULL) END,
                CASE WHEN @InviteToken_Clear = 1 THEN NULL ELSE ISNULL(@InviteToken, NULL) END,
                CASE WHEN @FormResponseID_Clear = 1 THEN NULL ELSE ISNULL(@FormResponseID, NULL) END,
                CASE WHEN @InvitedAt_Clear = 1 THEN NULL ELSE ISNULL(@InvitedAt, NULL) END,
                CASE WHEN @OpenedAt_Clear = 1 THEN NULL ELSE ISNULL(@OpenedAt, NULL) END,
                CASE WHEN @StartedAt_Clear = 1 THEN NULL ELSE ISNULL(@StartedAt, NULL) END,
                CASE WHEN @SubmittedAt_Clear = 1 THEN NULL ELSE ISNULL(@SubmittedAt, NULL) END,
                CASE WHEN @LastReminderAt_Clear = 1 THEN NULL ELSE ISNULL(@LastReminderAt, NULL) END,
                ISNULL(@ReminderCount, 0),
                CASE WHEN @LastSendError_Clear = 1 THEN NULL ELSE ISNULL(@LastSendError, NULL) END
            )
    END
    -- return the new record from the base view, which might have some calculated fields
    SELECT * FROM [${flyway:defaultSchema}].[vwFormDistributionRecipients] WHERE [ID] = (SELECT [ID] FROM @InsertedRow)
END
GO
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spCreateFormDistributionRecipient] FROM [cdp_Integration]
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spCreateFormDistributionRecipient] FROM [cdp_Developer]
GRANT EXECUTE ON [${flyway:defaultSchema}].[spCreateFormDistributionRecipient] TO [cdp_Developer], [cdp_Integration];

/* spCreate Permissions for MJ_BizApps_Forms: Form Distribution Recipients */

REVOKE EXECUTE ON [${flyway:defaultSchema}].[spCreateFormDistributionRecipient] FROM [cdp_Integration]
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spCreateFormDistributionRecipient] FROM [cdp_Developer]
GRANT EXECUTE ON [${flyway:defaultSchema}].[spCreateFormDistributionRecipient] TO [cdp_Developer], [cdp_Integration];

/* spUpdate SQL for MJ_BizApps_Forms: Form Distribution Recipients */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Forms: Form Distribution Recipients
-- Item: spUpdateFormDistributionRecipient
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- UPDATE PROCEDURE FOR FormDistributionRecipient
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[spUpdateFormDistributionRecipient]', 'P') IS NOT NULL
    DROP PROCEDURE [${flyway:defaultSchema}].[spUpdateFormDistributionRecipient];
GO

CREATE PROCEDURE [${flyway:defaultSchema}].[spUpdateFormDistributionRecipient]
    @ID uniqueidentifier,
    @FormDistributionID uniqueidentifier = NULL,
    @PersonID_Clear bit = 0,
    @PersonID uniqueidentifier = NULL,
    @Email nvarchar(320) = NULL,
    @Name_Clear bit = 0,
    @Name nvarchar(300) = NULL,
    @ExternalKey_Clear bit = 0,
    @ExternalKey nvarchar(200) = NULL,
    @Status nvarchar(20) = NULL,
    @MagicLinkInviteID_Clear bit = 0,
    @MagicLinkInviteID uniqueidentifier = NULL,
    @InviteToken_Clear bit = 0,
    @InviteToken nvarchar(200) = NULL,
    @FormResponseID_Clear bit = 0,
    @FormResponseID uniqueidentifier = NULL,
    @InvitedAt_Clear bit = 0,
    @InvitedAt datetimeoffset = NULL,
    @OpenedAt_Clear bit = 0,
    @OpenedAt datetimeoffset = NULL,
    @StartedAt_Clear bit = 0,
    @StartedAt datetimeoffset = NULL,
    @SubmittedAt_Clear bit = 0,
    @SubmittedAt datetimeoffset = NULL,
    @LastReminderAt_Clear bit = 0,
    @LastReminderAt datetimeoffset = NULL,
    @ReminderCount int = NULL,
    @LastSendError_Clear bit = 0,
    @LastSendError nvarchar(MAX) = NULL
AS
BEGIN
    SET NOCOUNT ON;
    UPDATE
        [${flyway:defaultSchema}].[FormDistributionRecipient]
    SET
        [FormDistributionID] = ISNULL(@FormDistributionID, [FormDistributionID]),
        [PersonID] = CASE WHEN @PersonID_Clear = 1 THEN NULL ELSE ISNULL(@PersonID, [PersonID]) END,
        [Email] = ISNULL(@Email, [Email]),
        [Name] = CASE WHEN @Name_Clear = 1 THEN NULL ELSE ISNULL(@Name, [Name]) END,
        [ExternalKey] = CASE WHEN @ExternalKey_Clear = 1 THEN NULL ELSE ISNULL(@ExternalKey, [ExternalKey]) END,
        [Status] = ISNULL(@Status, [Status]),
        [MagicLinkInviteID] = CASE WHEN @MagicLinkInviteID_Clear = 1 THEN NULL ELSE ISNULL(@MagicLinkInviteID, [MagicLinkInviteID]) END,
        [InviteToken] = CASE WHEN @InviteToken_Clear = 1 THEN NULL ELSE ISNULL(@InviteToken, [InviteToken]) END,
        [FormResponseID] = CASE WHEN @FormResponseID_Clear = 1 THEN NULL ELSE ISNULL(@FormResponseID, [FormResponseID]) END,
        [InvitedAt] = CASE WHEN @InvitedAt_Clear = 1 THEN NULL ELSE ISNULL(@InvitedAt, [InvitedAt]) END,
        [OpenedAt] = CASE WHEN @OpenedAt_Clear = 1 THEN NULL ELSE ISNULL(@OpenedAt, [OpenedAt]) END,
        [StartedAt] = CASE WHEN @StartedAt_Clear = 1 THEN NULL ELSE ISNULL(@StartedAt, [StartedAt]) END,
        [SubmittedAt] = CASE WHEN @SubmittedAt_Clear = 1 THEN NULL ELSE ISNULL(@SubmittedAt, [SubmittedAt]) END,
        [LastReminderAt] = CASE WHEN @LastReminderAt_Clear = 1 THEN NULL ELSE ISNULL(@LastReminderAt, [LastReminderAt]) END,
        [ReminderCount] = ISNULL(@ReminderCount, [ReminderCount]),
        [LastSendError] = CASE WHEN @LastSendError_Clear = 1 THEN NULL ELSE ISNULL(@LastSendError, [LastSendError]) END,
        [__mj_UpdatedAt] = GETUTCDATE()
    WHERE
        [ID] = @ID

    -- Check if the update was successful
    IF @@ROWCOUNT = 0
        -- Nothing was updated, return no rows, but column structure from base view intact, semantically correct this way.
        SELECT TOP 0 * FROM [${flyway:defaultSchema}].[vwFormDistributionRecipients] WHERE 1=0
    ELSE
        -- Return the updated record so the caller can see the updated values and any calculated fields
        SELECT
                                        *
                                    FROM
                                        [${flyway:defaultSchema}].[vwFormDistributionRecipients]
                                    WHERE
                                        [ID] = @ID
                                    
END
GO

REVOKE EXECUTE ON [${flyway:defaultSchema}].[spUpdateFormDistributionRecipient] FROM [cdp_Integration]
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spUpdateFormDistributionRecipient] FROM [cdp_Developer]
GRANT EXECUTE ON [${flyway:defaultSchema}].[spUpdateFormDistributionRecipient] TO [cdp_Developer], [cdp_Integration]
GO

------------------------------------------------------------
----- TRIGGER FOR __mj_UpdatedAt field for the FormDistributionRecipient table
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[trgUpdateFormDistributionRecipient]', 'TR') IS NOT NULL
    DROP TRIGGER [${flyway:defaultSchema}].[trgUpdateFormDistributionRecipient];
GO
CREATE TRIGGER [${flyway:defaultSchema}].trgUpdateFormDistributionRecipient
ON [${flyway:defaultSchema}].[FormDistributionRecipient]
AFTER UPDATE
AS
BEGIN
    SET NOCOUNT ON;
    IF NOT UPDATE([__mj_UpdatedAt])
    BEGIN
        UPDATE
            [${flyway:defaultSchema}].[FormDistributionRecipient]
        SET
            __mj_UpdatedAt = GETUTCDATE()
        FROM
            [${flyway:defaultSchema}].[FormDistributionRecipient] AS _organicTable
        INNER JOIN
            INSERTED AS I ON
            _organicTable.[ID] = I.[ID];
    END
END;
GO

/* spUpdate Permissions for MJ_BizApps_Forms: Form Distribution Recipients */

REVOKE EXECUTE ON [${flyway:defaultSchema}].[spUpdateFormDistributionRecipient] FROM [cdp_Integration]
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spUpdateFormDistributionRecipient] FROM [cdp_Developer]
GRANT EXECUTE ON [${flyway:defaultSchema}].[spUpdateFormDistributionRecipient] TO [cdp_Developer], [cdp_Integration];

/* spDelete SQL for MJ_BizApps_Forms: Form Distribution Recipients */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Forms: Form Distribution Recipients
-- Item: spDeleteFormDistributionRecipient
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- DELETE PROCEDURE FOR FormDistributionRecipient
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[spDeleteFormDistributionRecipient]', 'P') IS NOT NULL
    DROP PROCEDURE [${flyway:defaultSchema}].[spDeleteFormDistributionRecipient];
GO

CREATE PROCEDURE [${flyway:defaultSchema}].[spDeleteFormDistributionRecipient]
    @ID uniqueidentifier
AS
BEGIN
    SET NOCOUNT ON;

    DELETE FROM
        [${flyway:defaultSchema}].[FormDistributionRecipient]
    WHERE
        [ID] = @ID


    -- Check if the delete was successful
    IF @@ROWCOUNT = 0
        SELECT NULL AS [ID] -- Return NULL for all primary key fields to indicate no record was deleted
    ELSE
        SELECT @ID AS [ID] -- Return the primary key values to indicate we successfully deleted the record
END
GO
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spDeleteFormDistributionRecipient] FROM [cdp_Developer]
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spDeleteFormDistributionRecipient] FROM [cdp_Integration]
GRANT EXECUTE ON [${flyway:defaultSchema}].[spDeleteFormDistributionRecipient] TO [cdp_Developer], [cdp_Integration];

/* spDelete Permissions for MJ_BizApps_Forms: Form Distribution Recipients */

REVOKE EXECUTE ON [${flyway:defaultSchema}].[spDeleteFormDistributionRecipient] FROM [cdp_Developer]
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spDeleteFormDistributionRecipient] FROM [cdp_Integration]
GRANT EXECUTE ON [${flyway:defaultSchema}].[spDeleteFormDistributionRecipient] TO [cdp_Developer], [cdp_Integration];

/* Index for Foreign Keys for FormDistribution */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Forms: Form Distributions
-- Item: Index for Foreign Keys
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------
-- Index for foreign key FormID in table FormDistribution
-- Skipped when the index exists or another unfiltered index already leads with the column.
IF NOT EXISTS (
    SELECT 1
    FROM sys.indexes
    WHERE name = 'IDX_AUTO_MJ_FKEY_FormDistribution_FormID'
    AND object_id = OBJECT_ID('[${flyway:defaultSchema}].[FormDistribution]')
    UNION ALL
    SELECT 1
    FROM sys.indexes i
    WHERE i.object_id = OBJECT_ID('[${flyway:defaultSchema}].[FormDistribution]')
    AND i.has_filter = 0
    AND i.is_disabled = 0
    AND i.is_hypothetical = 0
    AND (
        SELECT COUNT(*)
        FROM sys.index_columns ic
        WHERE ic.object_id = i.object_id
        AND ic.index_id = i.index_id
        AND ic.is_included_column = 0
        AND ((ic.key_ordinal = 1 AND COL_NAME(ic.object_id, ic.column_id) = 'FormID'))
    ) = 1
)
CREATE INDEX IDX_AUTO_MJ_FKEY_FormDistribution_FormID ON [${flyway:defaultSchema}].[FormDistribution] ([FormID]);

/* Base View SQL for MJ_BizApps_Forms: Form Distributions */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Forms: Form Distributions
-- Item: vwFormDistributions
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- BASE VIEW FOR ENTITY:      MJ_BizApps_Forms: Form Distributions
-----               SCHEMA:      ${flyway:defaultSchema}
-----               BASE TABLE:  FormDistribution
-----               PRIMARY KEY: ID
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[vwFormDistributions]', 'V') IS NOT NULL
    DROP VIEW [${flyway:defaultSchema}].[vwFormDistributions];
GO

CREATE VIEW [${flyway:defaultSchema}].[vwFormDistributions]
AS
SELECT
    f.*,
    mjBizAppsFormsForm_FormID.[Name] AS [Form]
FROM
    [${flyway:defaultSchema}].[FormDistribution] AS f
LEFT OUTER JOIN
    [${flyway:defaultSchema}].[Form] AS mjBizAppsFormsForm_FormID
  ON
    [f].[FormID] = mjBizAppsFormsForm_FormID.[ID]
GO
REVOKE SELECT ON [${flyway:defaultSchema}].[vwFormDistributions] FROM [cdp_Developer]
REVOKE SELECT ON [${flyway:defaultSchema}].[vwFormDistributions] FROM [cdp_Integration]
REVOKE SELECT ON [${flyway:defaultSchema}].[vwFormDistributions] FROM [cdp_UI]
GRANT SELECT ON [${flyway:defaultSchema}].[vwFormDistributions] TO [cdp_UI], [cdp_Developer], [cdp_Integration];

/* Base View Permissions SQL for MJ_BizApps_Forms: Form Distributions */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Forms: Form Distributions
-- Item: Permissions for vwFormDistributions
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

REVOKE SELECT ON [${flyway:defaultSchema}].[vwFormDistributions] FROM [cdp_Developer]
REVOKE SELECT ON [${flyway:defaultSchema}].[vwFormDistributions] FROM [cdp_Integration]
REVOKE SELECT ON [${flyway:defaultSchema}].[vwFormDistributions] FROM [cdp_UI]
GRANT SELECT ON [${flyway:defaultSchema}].[vwFormDistributions] TO [cdp_UI], [cdp_Developer], [cdp_Integration];

/* spCreate SQL for MJ_BizApps_Forms: Form Distributions */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Forms: Form Distributions
-- Item: spCreateFormDistribution
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- CREATE PROCEDURE FOR FormDistribution
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[spCreateFormDistribution]', 'P') IS NOT NULL
    DROP PROCEDURE [${flyway:defaultSchema}].[spCreateFormDistribution];
GO

CREATE PROCEDURE [${flyway:defaultSchema}].[spCreateFormDistribution]
    @ID uniqueidentifier = NULL,
    @FormID uniqueidentifier,
    @Name nvarchar(255),
    @Slug_Clear bit = 0,
    @Slug nvarchar(255) = NULL,
    @ChannelType nvarchar(20) = NULL,
    @Status nvarchar(20) = NULL,
    @OpenAt_Clear bit = 0,
    @OpenAt datetimeoffset = NULL,
    @CloseAt_Clear bit = 0,
    @CloseAt datetimeoffset = NULL,
    @MaxResponses_Clear bit = 0,
    @MaxResponses int = NULL,
    @ResponseCount int = NULL,
    @MagicLinkInviteID_Clear bit = 0,
    @MagicLinkInviteID uniqueidentifier = NULL,
    @CaptchaRequired bit = NULL,
    @IsActive bit = NULL,
    @PublicLinkToken_Clear bit = 0,
    @PublicLinkToken nvarchar(255) = NULL,
    @AllowDeviceResume bit = NULL,
    @AllowedOrigins_Clear bit = 0,
    @AllowedOrigins nvarchar(MAX) = NULL,
    @ReminderIntervalDays_Clear bit = 0,
    @ReminderIntervalDays int = NULL,
    @MaxReminders int = NULL
AS
BEGIN
    SET NOCOUNT ON;
    DECLARE @InsertedRow TABLE ([ID] UNIQUEIDENTIFIER)

    IF @ID IS NOT NULL
    BEGIN
        -- User provided a value, use it
        INSERT INTO [${flyway:defaultSchema}].[FormDistribution]
            (
                [ID],
                [FormID],
                [Name],
                [Slug],
                [ChannelType],
                [Status],
                [OpenAt],
                [CloseAt],
                [MaxResponses],
                [ResponseCount],
                [MagicLinkInviteID],
                [CaptchaRequired],
                [IsActive],
                [PublicLinkToken],
                [AllowDeviceResume],
                [AllowedOrigins],
                [ReminderIntervalDays],
                [MaxReminders]
            )
        OUTPUT INSERTED.[ID] INTO @InsertedRow
        VALUES
            (
                @ID,
                @FormID,
                @Name,
                CASE WHEN @Slug_Clear = 1 THEN NULL ELSE ISNULL(@Slug, NULL) END,
                ISNULL(@ChannelType, 'PublicLink'),
                ISNULL(@Status, 'Draft'),
                CASE WHEN @OpenAt_Clear = 1 THEN NULL ELSE ISNULL(@OpenAt, NULL) END,
                CASE WHEN @CloseAt_Clear = 1 THEN NULL ELSE ISNULL(@CloseAt, NULL) END,
                CASE WHEN @MaxResponses_Clear = 1 THEN NULL ELSE ISNULL(@MaxResponses, NULL) END,
                ISNULL(@ResponseCount, 0),
                CASE WHEN @MagicLinkInviteID_Clear = 1 THEN NULL ELSE ISNULL(@MagicLinkInviteID, NULL) END,
                ISNULL(@CaptchaRequired, 0),
                ISNULL(@IsActive, 1),
                CASE WHEN @PublicLinkToken_Clear = 1 THEN NULL ELSE ISNULL(@PublicLinkToken, NULL) END,
                ISNULL(@AllowDeviceResume, 1),
                CASE WHEN @AllowedOrigins_Clear = 1 THEN NULL ELSE ISNULL(@AllowedOrigins, NULL) END,
                CASE WHEN @ReminderIntervalDays_Clear = 1 THEN NULL ELSE ISNULL(@ReminderIntervalDays, NULL) END,
                ISNULL(@MaxReminders, 0)
            )
    END
    ELSE
    BEGIN
        -- No value provided, let database use its default (e.g., NEWSEQUENTIALID())
        INSERT INTO [${flyway:defaultSchema}].[FormDistribution]
            (
                [FormID],
                [Name],
                [Slug],
                [ChannelType],
                [Status],
                [OpenAt],
                [CloseAt],
                [MaxResponses],
                [ResponseCount],
                [MagicLinkInviteID],
                [CaptchaRequired],
                [IsActive],
                [PublicLinkToken],
                [AllowDeviceResume],
                [AllowedOrigins],
                [ReminderIntervalDays],
                [MaxReminders]
            )
        OUTPUT INSERTED.[ID] INTO @InsertedRow
        VALUES
            (
                @FormID,
                @Name,
                CASE WHEN @Slug_Clear = 1 THEN NULL ELSE ISNULL(@Slug, NULL) END,
                ISNULL(@ChannelType, 'PublicLink'),
                ISNULL(@Status, 'Draft'),
                CASE WHEN @OpenAt_Clear = 1 THEN NULL ELSE ISNULL(@OpenAt, NULL) END,
                CASE WHEN @CloseAt_Clear = 1 THEN NULL ELSE ISNULL(@CloseAt, NULL) END,
                CASE WHEN @MaxResponses_Clear = 1 THEN NULL ELSE ISNULL(@MaxResponses, NULL) END,
                ISNULL(@ResponseCount, 0),
                CASE WHEN @MagicLinkInviteID_Clear = 1 THEN NULL ELSE ISNULL(@MagicLinkInviteID, NULL) END,
                ISNULL(@CaptchaRequired, 0),
                ISNULL(@IsActive, 1),
                CASE WHEN @PublicLinkToken_Clear = 1 THEN NULL ELSE ISNULL(@PublicLinkToken, NULL) END,
                ISNULL(@AllowDeviceResume, 1),
                CASE WHEN @AllowedOrigins_Clear = 1 THEN NULL ELSE ISNULL(@AllowedOrigins, NULL) END,
                CASE WHEN @ReminderIntervalDays_Clear = 1 THEN NULL ELSE ISNULL(@ReminderIntervalDays, NULL) END,
                ISNULL(@MaxReminders, 0)
            )
    END
    -- return the new record from the base view, which might have some calculated fields
    SELECT * FROM [${flyway:defaultSchema}].[vwFormDistributions] WHERE [ID] = (SELECT [ID] FROM @InsertedRow)
END
GO
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spCreateFormDistribution] FROM [cdp_Developer]
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spCreateFormDistribution] FROM [cdp_Integration]
GRANT EXECUTE ON [${flyway:defaultSchema}].[spCreateFormDistribution] TO [cdp_Developer], [cdp_Integration];

/* spCreate Permissions for MJ_BizApps_Forms: Form Distributions */

REVOKE EXECUTE ON [${flyway:defaultSchema}].[spCreateFormDistribution] FROM [cdp_Developer]
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spCreateFormDistribution] FROM [cdp_Integration]
GRANT EXECUTE ON [${flyway:defaultSchema}].[spCreateFormDistribution] TO [cdp_Developer], [cdp_Integration];

/* spUpdate SQL for MJ_BizApps_Forms: Form Distributions */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Forms: Form Distributions
-- Item: spUpdateFormDistribution
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- UPDATE PROCEDURE FOR FormDistribution
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[spUpdateFormDistribution]', 'P') IS NOT NULL
    DROP PROCEDURE [${flyway:defaultSchema}].[spUpdateFormDistribution];
GO

CREATE PROCEDURE [${flyway:defaultSchema}].[spUpdateFormDistribution]
    @ID uniqueidentifier,
    @FormID uniqueidentifier = NULL,
    @Name nvarchar(255) = NULL,
    @Slug_Clear bit = 0,
    @Slug nvarchar(255) = NULL,
    @ChannelType nvarchar(20) = NULL,
    @Status nvarchar(20) = NULL,
    @OpenAt_Clear bit = 0,
    @OpenAt datetimeoffset = NULL,
    @CloseAt_Clear bit = 0,
    @CloseAt datetimeoffset = NULL,
    @MaxResponses_Clear bit = 0,
    @MaxResponses int = NULL,
    @ResponseCount int = NULL,
    @MagicLinkInviteID_Clear bit = 0,
    @MagicLinkInviteID uniqueidentifier = NULL,
    @CaptchaRequired bit = NULL,
    @IsActive bit = NULL,
    @PublicLinkToken_Clear bit = 0,
    @PublicLinkToken nvarchar(255) = NULL,
    @AllowDeviceResume bit = NULL,
    @AllowedOrigins_Clear bit = 0,
    @AllowedOrigins nvarchar(MAX) = NULL,
    @ReminderIntervalDays_Clear bit = 0,
    @ReminderIntervalDays int = NULL,
    @MaxReminders int = NULL
AS
BEGIN
    SET NOCOUNT ON;
    UPDATE
        [${flyway:defaultSchema}].[FormDistribution]
    SET
        [FormID] = ISNULL(@FormID, [FormID]),
        [Name] = ISNULL(@Name, [Name]),
        [Slug] = CASE WHEN @Slug_Clear = 1 THEN NULL ELSE ISNULL(@Slug, [Slug]) END,
        [ChannelType] = ISNULL(@ChannelType, [ChannelType]),
        [Status] = ISNULL(@Status, [Status]),
        [OpenAt] = CASE WHEN @OpenAt_Clear = 1 THEN NULL ELSE ISNULL(@OpenAt, [OpenAt]) END,
        [CloseAt] = CASE WHEN @CloseAt_Clear = 1 THEN NULL ELSE ISNULL(@CloseAt, [CloseAt]) END,
        [MaxResponses] = CASE WHEN @MaxResponses_Clear = 1 THEN NULL ELSE ISNULL(@MaxResponses, [MaxResponses]) END,
        [ResponseCount] = ISNULL(@ResponseCount, [ResponseCount]),
        [MagicLinkInviteID] = CASE WHEN @MagicLinkInviteID_Clear = 1 THEN NULL ELSE ISNULL(@MagicLinkInviteID, [MagicLinkInviteID]) END,
        [CaptchaRequired] = ISNULL(@CaptchaRequired, [CaptchaRequired]),
        [IsActive] = ISNULL(@IsActive, [IsActive]),
        [PublicLinkToken] = CASE WHEN @PublicLinkToken_Clear = 1 THEN NULL ELSE ISNULL(@PublicLinkToken, [PublicLinkToken]) END,
        [AllowDeviceResume] = ISNULL(@AllowDeviceResume, [AllowDeviceResume]),
        [AllowedOrigins] = CASE WHEN @AllowedOrigins_Clear = 1 THEN NULL ELSE ISNULL(@AllowedOrigins, [AllowedOrigins]) END,
        [ReminderIntervalDays] = CASE WHEN @ReminderIntervalDays_Clear = 1 THEN NULL ELSE ISNULL(@ReminderIntervalDays, [ReminderIntervalDays]) END,
        [MaxReminders] = ISNULL(@MaxReminders, [MaxReminders]),
        [__mj_UpdatedAt] = GETUTCDATE()
    WHERE
        [ID] = @ID

    -- Check if the update was successful
    IF @@ROWCOUNT = 0
        -- Nothing was updated, return no rows, but column structure from base view intact, semantically correct this way.
        SELECT TOP 0 * FROM [${flyway:defaultSchema}].[vwFormDistributions] WHERE 1=0
    ELSE
        -- Return the updated record so the caller can see the updated values and any calculated fields
        SELECT
                                        *
                                    FROM
                                        [${flyway:defaultSchema}].[vwFormDistributions]
                                    WHERE
                                        [ID] = @ID
                                    
END
GO

REVOKE EXECUTE ON [${flyway:defaultSchema}].[spUpdateFormDistribution] FROM [cdp_Developer]
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spUpdateFormDistribution] FROM [cdp_Integration]
GRANT EXECUTE ON [${flyway:defaultSchema}].[spUpdateFormDistribution] TO [cdp_Developer], [cdp_Integration]
GO

------------------------------------------------------------
----- TRIGGER FOR __mj_UpdatedAt field for the FormDistribution table
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[trgUpdateFormDistribution]', 'TR') IS NOT NULL
    DROP TRIGGER [${flyway:defaultSchema}].[trgUpdateFormDistribution];
GO
CREATE TRIGGER [${flyway:defaultSchema}].trgUpdateFormDistribution
ON [${flyway:defaultSchema}].[FormDistribution]
AFTER UPDATE
AS
BEGIN
    SET NOCOUNT ON;
    IF NOT UPDATE([__mj_UpdatedAt])
    BEGIN
        UPDATE
            [${flyway:defaultSchema}].[FormDistribution]
        SET
            __mj_UpdatedAt = GETUTCDATE()
        FROM
            [${flyway:defaultSchema}].[FormDistribution] AS _organicTable
        INNER JOIN
            INSERTED AS I ON
            _organicTable.[ID] = I.[ID];
    END
END;
GO

/* spUpdate Permissions for MJ_BizApps_Forms: Form Distributions */

REVOKE EXECUTE ON [${flyway:defaultSchema}].[spUpdateFormDistribution] FROM [cdp_Developer]
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spUpdateFormDistribution] FROM [cdp_Integration]
GRANT EXECUTE ON [${flyway:defaultSchema}].[spUpdateFormDistribution] TO [cdp_Developer], [cdp_Integration];

/* spDelete SQL for MJ_BizApps_Forms: Form Distributions */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Forms: Form Distributions
-- Item: spDeleteFormDistribution
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- DELETE PROCEDURE FOR FormDistribution
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[spDeleteFormDistribution]', 'P') IS NOT NULL
    DROP PROCEDURE [${flyway:defaultSchema}].[spDeleteFormDistribution];
GO

CREATE PROCEDURE [${flyway:defaultSchema}].[spDeleteFormDistribution]
    @ID uniqueidentifier
AS
BEGIN
    SET NOCOUNT ON;

    DELETE FROM
        [${flyway:defaultSchema}].[FormDistribution]
    WHERE
        [ID] = @ID


    -- Check if the delete was successful
    IF @@ROWCOUNT = 0
        SELECT NULL AS [ID] -- Return NULL for all primary key fields to indicate no record was deleted
    ELSE
        SELECT @ID AS [ID] -- Return the primary key values to indicate we successfully deleted the record
END
GO
DECLARE @RecipientEntityID UNIQUEIDENTIFIER = (
    SELECT TOP 1 [ID] FROM [${mjSchema}].[Entity]
    WHERE [BaseTable] = 'FormDistributionRecipient' AND [SchemaName] = '${flyway:defaultSchema}');
IF @RecipientEntityID IS NULL
    THROW 51320, 'V202612021200: no [Entity] row for FormDistributionRecipient in this schema. Run the migrations in order.', 1;
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spDeleteFormDistribution] FROM [cdp_Developer]
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spDeleteFormDistribution] FROM [cdp_Integration]
GRANT EXECUTE ON [${flyway:defaultSchema}].[spDeleteFormDistribution] TO [cdp_Developer], [cdp_Integration];

/* spDelete Permissions for MJ_BizApps_Forms: Form Distributions */

REVOKE EXECUTE ON [${flyway:defaultSchema}].[spDeleteFormDistribution] FROM [cdp_Developer]
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spDeleteFormDistribution] FROM [cdp_Integration]
GRANT EXECUTE ON [${flyway:defaultSchema}].[spDeleteFormDistribution] TO [cdp_Developer], [cdp_Integration];

/* SQL text to insert 5 new entity field(s) */

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = '095adcef-e5fe-4105-a4b2-d0f4455fdf71' OR (EntityID = @RecipientEntityID AND Name = '__mj_CreatedAt')) BEGIN
         INSERT INTO [${mjSchema}].[EntityField]
         (
            [ID],
            [EntityID],
            [Sequence],
            [Name],
            [DisplayName],
            [Description],
            [Type],
            [Length],
            [Precision],
            [Scale],
            [AllowsNull],
            [DefaultValue],
            [AutoIncrement],
            [AllowUpdateAPI],
            [IsVirtual],
            [IsComputed],
            [RelatedEntityID],
            [RelatedEntityFieldName],
            [IsNameField],
            [IncludeInUserSearchAPI],
            [IncludeRelatedEntityNameFieldInBaseView],
            [DefaultInView],
            [IsPrimaryKey],
            [IsUnique],
            [RelatedEntityDisplayType],
            [__mj_CreatedAt],
            [__mj_UpdatedAt]
         )
         VALUES
         (
            '095adcef-e5fe-4105-a4b2-d0f4455fdf71',
            @RecipientEntityID, -- Entity: MJ_BizApps_Forms: Form Distribution Recipients
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = @RecipientEntityID),
            '__mj_CreatedAt',
            'Created At',
            NULL,
            'datetimeoffset',
            10,
            34,
            7,
            0,
            'getutcdate()',
            0,
            0,
            0,
            0,
            NULL,
            NULL,
            0,
            0,
            0,
            0,
            0,
            0,
            'Search',
            GETUTCDATE(),
            GETUTCDATE()
         )
      END;

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = 'd719d603-252c-4ce2-8860-48bc9cab482a' OR (EntityID = @RecipientEntityID AND Name = '__mj_UpdatedAt')) BEGIN
         INSERT INTO [${mjSchema}].[EntityField]
         (
            [ID],
            [EntityID],
            [Sequence],
            [Name],
            [DisplayName],
            [Description],
            [Type],
            [Length],
            [Precision],
            [Scale],
            [AllowsNull],
            [DefaultValue],
            [AutoIncrement],
            [AllowUpdateAPI],
            [IsVirtual],
            [IsComputed],
            [RelatedEntityID],
            [RelatedEntityFieldName],
            [IsNameField],
            [IncludeInUserSearchAPI],
            [IncludeRelatedEntityNameFieldInBaseView],
            [DefaultInView],
            [IsPrimaryKey],
            [IsUnique],
            [RelatedEntityDisplayType],
            [__mj_CreatedAt],
            [__mj_UpdatedAt]
         )
         VALUES
         (
            'd719d603-252c-4ce2-8860-48bc9cab482a',
            @RecipientEntityID, -- Entity: MJ_BizApps_Forms: Form Distribution Recipients
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = @RecipientEntityID),
            '__mj_UpdatedAt',
            'Updated At',
            NULL,
            'datetimeoffset',
            10,
            34,
            7,
            0,
            'getutcdate()',
            0,
            0,
            0,
            0,
            NULL,
            NULL,
            0,
            0,
            0,
            0,
            0,
            0,
            'Search',
            GETUTCDATE(),
            GETUTCDATE()
         )
      END;

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = 'eeedf333-9412-4849-a39f-8df441a29fd8' OR (EntityID = @RecipientEntityID AND Name = 'FormDistribution')) BEGIN
         INSERT INTO [${mjSchema}].[EntityField]
         (
            [ID],
            [EntityID],
            [Sequence],
            [Name],
            [DisplayName],
            [Description],
            [Type],
            [Length],
            [Precision],
            [Scale],
            [AllowsNull],
            [DefaultValue],
            [AutoIncrement],
            [AllowUpdateAPI],
            [IsVirtual],
            [IsComputed],
            [RelatedEntityID],
            [RelatedEntityFieldName],
            [IsNameField],
            [IncludeInUserSearchAPI],
            [IncludeRelatedEntityNameFieldInBaseView],
            [DefaultInView],
            [IsPrimaryKey],
            [IsUnique],
            [RelatedEntityDisplayType],
            [__mj_CreatedAt],
            [__mj_UpdatedAt]
         )
         VALUES
         (
            'eeedf333-9412-4849-a39f-8df441a29fd8',
            @RecipientEntityID, -- Entity: MJ_BizApps_Forms: Form Distribution Recipients
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = @RecipientEntityID),
            'FormDistribution',
            'Form Distribution',
            NULL,
            'nvarchar',
            510,
            0,
            0,
            1,
            NULL,
            0,
            0,
            1,
            0,
            NULL,
            NULL,
            0,
            0,
            0,
            0,
            0,
            0,
            'Search',
            GETUTCDATE(),
            GETUTCDATE()
         )
      END;

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = 'b22a8f6c-2a77-426d-82a8-9fe217513f29' OR (EntityID = @RecipientEntityID AND Name = 'Person')) BEGIN
         INSERT INTO [${mjSchema}].[EntityField]
         (
            [ID],
            [EntityID],
            [Sequence],
            [Name],
            [DisplayName],
            [Description],
            [Type],
            [Length],
            [Precision],
            [Scale],
            [AllowsNull],
            [DefaultValue],
            [AutoIncrement],
            [AllowUpdateAPI],
            [IsVirtual],
            [IsComputed],
            [RelatedEntityID],
            [RelatedEntityFieldName],
            [IsNameField],
            [IncludeInUserSearchAPI],
            [IncludeRelatedEntityNameFieldInBaseView],
            [DefaultInView],
            [IsPrimaryKey],
            [IsUnique],
            [RelatedEntityDisplayType],
            [__mj_CreatedAt],
            [__mj_UpdatedAt]
         )
         VALUES
         (
            'b22a8f6c-2a77-426d-82a8-9fe217513f29',
            @RecipientEntityID, -- Entity: MJ_BizApps_Forms: Form Distribution Recipients
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = @RecipientEntityID),
            'Person',
            'Person',
            NULL,
            'nvarchar',
            500,
            0,
            0,
            1,
            NULL,
            0,
            0,
            1,
            0,
            NULL,
            NULL,
            0,
            0,
            0,
            0,
            0,
            0,
            'Search',
            GETUTCDATE(),
            GETUTCDATE()
         )
      END;
GO

-- =============================================================================================
-- PART 2 of 6: Recipient Scope
-- =============================================================================================

-- =============================================================================================
-- MJ Forms v1.1.x — a personal link's session reads its own recipient's response
-- =============================================================================================
-- WHY. A recipient's personal link (`GET /f/:slug/i/:token`) mints a magic-link session whose scope
-- claim ({{ScopeResourceID}}) is the `FormDistributionRecipient` row's ID — the third kind of id the
-- claim carries, beside a distribution id (public link) and a response id (resume link). The
-- respondent role's three live row filters only knew the first two, so a recipient session could
-- read neither the form's link nor the answers it had already saved on another device.
--
-- WHAT.
--   * The three live `{{ScopeResourceID}}` filters each gain ONE clause that follows the recipient
--     row to what it names — its distribution (7F0E0002) or its one response (7F0E0004, 7F0E0005).
--     7F0E0003 (versions) is not touched: V202610172102 retired it. The existing clauses are kept
--     verbatim, so a public-link and a resume session read exactly what they read before.
--     Each predicate stays wholly parenthesised (MJ ANDs it onto the caller's own filter) and keeps
--     the cast to text, so an absent scope (the empty string) is a non-match, not a conversion error.
--     A recipient with no response yet (`FormResponseID IS NULL`) contributes NULL to the IN list,
--     which matches nothing — fail closed.
--   * `spClaimRecipientResponse(@RecipientID, @ResponseID)` serialises a recipient's FIRST save. The
--     save calls it inside its transaction BEFORE any insert with @ResponseID = NULL: that takes
--     UPDLOCK + HOLDLOCK on the recipient row (held to the end of the caller's transaction) and
--     returns the response already linked, if any — which the save then adopts instead of creating a
--     second row. When none is linked, the save inserts its response and calls again with its id:
--     the link is written only while FormResponseID is still NULL, and the linked id is returned
--     either way, so the caller can confirm it won. Two devices racing the first save therefore end
--     on ONE response; `UX_FormDistributionRecipient_Response` (V202612021200) is the backstop.
--   * `spFormDistributionRecipientMarkOpened(@RecipientID)` — the respondent operation that loads
--     the form under a recipient session marks the recipient `Opened` (stamping `OpenedAt` once).
--     Forward-only by its WHERE clause: only `Pending` / `Invited` move, so a recipient who has
--     already Started, Submitted, Bounced, Declined or been Revoked is left exactly as they are.
--     The personal-link GET deliberately does NOT call it — mail scanners fetch every link in an
--     inbox; the widget's own form load is the interaction.
--   Both procedures are static SQL with no dynamic SQL, so an EXECUTE-only MJAPI login reaches the
--   base table through ownership chaining (#338's rationale), as `spFormResponseLockRow` does.
--
-- No entity, column or view changes, so CodeGen has nothing to emit for this file.
-- PostgreSQL: no twin. `migrations-pg/` is a converted mirror that stops at v0.8.x (its README).
-- =============================================================================================

UPDATE [${mjSchema}].[RowLevelSecurityFilter]
SET Description = N'The distribution this anonymous respondent may read: the one their public link was minted for, OR the one their resumed response was submitted through, OR the one their personal (recipient) link belongs to. Forms sets a public link''s invite ResourceID to the distribution id, a resume invite''s to a FormResponse id, and a personal invite''s to a FormDistributionRecipient id; the second and third clauses follow that row back to its link. Cast to text deliberately: an absent scope substitutes the empty string, which against a uniqueidentifier column is a conversion error rather than a non-match — the cast makes it fail CLOSED. The whole predicate is parenthesised because MJ ANDs this onto the caller''s own filter, and an unparenthesised OR would bind as (caller AND first) OR second. The first clause scopes one form from another and does NOT separate two respondents to the same distribution, who share one scope value; the second and third each name exactly one row.',
    FilterText  = N'(CAST(ID AS NVARCHAR(450)) = ''{{ScopeResourceID}}'' OR ID IN (SELECT FormDistributionID FROM [${flyway:defaultSchema}].vwFormResponses WHERE CAST(ID AS NVARCHAR(450)) = ''{{ScopeResourceID}}'') OR ID IN (SELECT FormDistributionID FROM [${flyway:defaultSchema}].vwFormDistributionRecipients WHERE CAST(ID AS NVARCHAR(450)) = ''{{ScopeResourceID}}''))'
WHERE ID = '7F0E0002-A1B2-4C3D-8E4F-000000000002';
GO

UPDATE [${mjSchema}].[RowLevelSecurityFilter]
SET Description = N'The single Form Response a session may read: the one a resume invite was scoped to (its ResourceID is the FormResponse primary key), OR the one response owned by the recipient a personal invite was scoped to (its ResourceID is a FormDistributionRecipient id; FormResponseID is that recipient''s response, linked by their first save). A public-link session''s scope is a distribution id — the primary key of a different table — so it matches no response row and reads zero. Note this grant also makes MJ''s generated Form Responses query answerable by the anonymous role, filtered to that one row, forensics columns (AnonymousSessionID, SourceMetadata with the salted IP hash) included; that is more than the resumeJSON field exposes and is accepted deliberately. Cast to text on purpose: an absent scope substitutes the EMPTY STRING, which against a uniqueidentifier column is a conversion error rather than a non-match, so the cast is what makes this fail CLOSED. Parenthesised as a whole for the same reason as the distribution filter.',
    FilterText  = N'(CAST(ID AS NVARCHAR(450)) = ''{{ScopeResourceID}}'' OR ID IN (SELECT FormResponseID FROM [${flyway:defaultSchema}].vwFormDistributionRecipients WHERE CAST(ID AS NVARCHAR(450)) = ''{{ScopeResourceID}}''))'
WHERE ID = '7F0E0004-A1B2-4C3D-8E4F-000000000004';
GO

UPDATE [${mjSchema}].[RowLevelSecurityFilter]
SET Description = N'The answers of the one Form Response a session may read: the response a resume session is scoped to, OR the response owned by the recipient a personal-link session is scoped to. Keyed on ResponseID by the same two rules the response filter applies to ID, so the two cannot disagree about which response a session may read. Same deliberate cast to text, and the same parenthesisation, for the same fail-closed reason.',
    FilterText  = N'(CAST(ResponseID AS NVARCHAR(450)) = ''{{ScopeResourceID}}'' OR ResponseID IN (SELECT FormResponseID FROM [${flyway:defaultSchema}].vwFormDistributionRecipients WHERE CAST(ID AS NVARCHAR(450)) = ''{{ScopeResourceID}}''))'
WHERE ID = '7F0E0005-A1B2-4C3D-8E4F-000000000005';
GO

-- Postcondition: a security migration that matched nothing and reported success is the worst outcome.
DECLARE @Updated INT = (
    SELECT COUNT(*) FROM [${mjSchema}].[RowLevelSecurityFilter]
    WHERE ID IN ('7F0E0002-A1B2-4C3D-8E4F-000000000002', '7F0E0004-A1B2-4C3D-8E4F-000000000004', '7F0E0005-A1B2-4C3D-8E4F-000000000005')
      AND FilterText LIKE N'%vwFormDistributionRecipients%'
);
IF @Updated <> 3
    THROW 50000, 'MJ Forms: the respondent row filters 7F0E0002, 7F0E0004 and 7F0E0005 must all exist and name the recipient view; at least one does not.', 1;
GO

-- submission/recipient-scope.ts claimRecipientResponse: serialise a recipient's first save (see header).
DROP PROCEDURE IF EXISTS [${flyway:defaultSchema}].[spClaimRecipientResponse];
GO
CREATE PROCEDURE [${flyway:defaultSchema}].[spClaimRecipientResponse]
    @RecipientID UNIQUEIDENTIFIER,
    @ResponseID UNIQUEIDENTIFIER = NULL
AS
BEGIN
    SET NOCOUNT ON;
    DECLARE @Linked UNIQUEIDENTIFIER;
    SELECT @Linked = [FormResponseID]
    FROM [${flyway:defaultSchema}].[FormDistributionRecipient] WITH (UPDLOCK, HOLDLOCK)
    WHERE [ID] = @RecipientID;
    IF @@ROWCOUNT = 0
        RETURN;
    IF @Linked IS NULL AND @ResponseID IS NOT NULL
    BEGIN
        UPDATE [${flyway:defaultSchema}].[FormDistributionRecipient]
        SET [FormResponseID] = @ResponseID, [__mj_UpdatedAt] = SYSDATETIMEOFFSET()
        WHERE [ID] = @RecipientID AND [FormResponseID] IS NULL;
        SET @Linked = @ResponseID;
    END;
    SELECT @Linked AS [FormResponseID];
END;
GO
GRANT EXECUTE ON [${flyway:defaultSchema}].[spClaimRecipientResponse] TO [cdp_Developer], [cdp_Integration];
GO

-- engines/FormSubmissionEngine.ts markRecipientOpened: the form load under a personal-link session.
DROP PROCEDURE IF EXISTS [${flyway:defaultSchema}].[spFormDistributionRecipientMarkOpened];
GO
CREATE PROCEDURE [${flyway:defaultSchema}].[spFormDistributionRecipientMarkOpened]
    @RecipientID UNIQUEIDENTIFIER
AS
BEGIN
    SET NOCOUNT ON;
    UPDATE [${flyway:defaultSchema}].[FormDistributionRecipient]
    SET [Status] = 'Opened',
        [OpenedAt] = ISNULL([OpenedAt], SYSDATETIMEOFFSET()),
        [__mj_UpdatedAt] = SYSDATETIMEOFFSET()
    WHERE [ID] = @RecipientID AND [Status] IN ('Pending', 'Invited');
    SELECT @@ROWCOUNT AS [AffectedRows];
END;
GO
GRANT EXECUTE ON [${flyway:defaultSchema}].[spFormDistributionRecipientMarkOpened] TO [cdp_Developer], [cdp_Integration];
GO
GO

-- =============================================================================================
-- PART 3 of 6: Submission Revisions
-- =============================================================================================

-- =============================================================================================
-- MJ Forms v1.1.x — a submitted response can be edited while its distribution is open
-- =============================================================================================
-- WHY. An identified respondent (a personal link, or the browser that submitted) may change a
-- submitted response until the distribution closes (identified-respondents plan Task A4). The response stays
-- `Complete` — counted once, with its sealed answers untouched — while the owner edits; the edit is
-- held in the widget and sent as ONE final save tied to the revision it was based on. Each accepted
-- resubmit is a new revision of the response, and the automations (comp ingestion among them) run
-- again for it.
--
-- WHAT.
--   * `FormResponse.SubmissionRevision` — which submission of the response the stored answers are.
--     1 for every existing row (the column default fills them: a Complete row is its first
--     submission; a draft's value is not read until it completes, and it completes as 1). An
--     accepted edit increments it under the response row lock.
--   * `FormResponse.EditOpenRevision` — set to `SubmissionRevision` by `Forms.ReopenResponse`, the
--     owner's explicit "Edit your response". A final save on a Complete row is accepted only while
--     it is set and the save names the same revision; the accepted save clears it. NULL = no edit
--     open, which is every existing row.
--   * `FormAutomationEvent.SubmissionRevision` — the revision whose completion the event announces.
--     A drain that finds the response already at a later revision settles the event as stale.
--   * `UQ_FormAutomationEvent_Final` is replaced: one OnComplete event per response AND revision,
--     instead of one per response. The submit path still writes one only for the write that made the
--     revision, so the index firing still means that invariant broke.
--   * NO range CHECKs on the integer columns: CodeGen turns a non-value-list CHECK into an
--     LLM-generated validator (see V202612021200's header). The engine is the only writer.
--
-- PostgreSQL: no twin. `migrations-pg/` is a converted mirror that stops at v0.8.x (its README).
-- =============================================================================================

ALTER TABLE [${flyway:defaultSchema}].[FormResponse]
    ADD [SubmissionRevision] INT NOT NULL CONSTRAINT [DF_FormResponse_SubmissionRevision] DEFAULT 1,
        [EditOpenRevision] INT NULL;
GO

ALTER TABLE [${flyway:defaultSchema}].[FormAutomationEvent]
    ADD [SubmissionRevision] INT NOT NULL CONSTRAINT [DF_FormAutomationEvent_SubmissionRevision] DEFAULT 1;
GO

DROP INDEX [UQ_FormAutomationEvent_Final] ON [${flyway:defaultSchema}].[FormAutomationEvent];
GO

CREATE UNIQUE INDEX [UQ_FormAutomationEvent_Final]
    ON [${flyway:defaultSchema}].[FormAutomationEvent] ([FormResponseID], [SubmissionRevision])
    WHERE [Trigger] = 'OnComplete';
GO

EXEC sp_addextendedproperty @name = N'MS_Description', @value = N'Which submission of this response the stored answers are: 1 on first completion, incremented by each accepted edit-after-submit while the distribution is open. Never re-counted against a quota',
    @level0type = N'SCHEMA', @level0name = N'${flyway:defaultSchema}', @level1type = N'TABLE', @level1name = N'FormResponse', @level2type = N'COLUMN', @level2name = N'SubmissionRevision';
EXEC sp_addextendedproperty @name = N'MS_Description', @value = N'The revision an owner reopened for editing (Forms.ReopenResponse); a final save naming this revision replaces the answers and clears it. NULL when no edit is open',
    @level0type = N'SCHEMA', @level0name = N'${flyway:defaultSchema}', @level1type = N'TABLE', @level1name = N'FormResponse', @level2type = N'COLUMN', @level2name = N'EditOpenRevision';
EXEC sp_addextendedproperty @name = N'MS_Description', @value = N'The response revision whose completion this event announces; an OnComplete event behind the response''s current revision settles as stale without running',
    @level0type = N'SCHEMA', @level0name = N'${flyway:defaultSchema}', @level1type = N'TABLE', @level1name = N'FormAutomationEvent', @level2type = N'COLUMN', @level2name = N'SubmissionRevision';
GO


-- =============================================================================================
-- CodeGen output (appended)
-- =============================================================================================
-- `codegen --skip-commands` (workspace MJ source CLI) against the throwaway database Forms_A1_verify
-- (MJ core, bizapps-common and bizapps-tasks heads, Forms through V202612021200, all from shipped
-- migrations) after this file was applied, on 2026-11-22. A second pass emitted nothing.
--
-- EDITS to CodeGen's raw output, none changing what a fresh install ends with:
--   1. The unique-key sync was an UPDATE by the id CodeGen minted for UQ_FormAutomationEvent_Final
--      on the generating database — a row no shipped SQL seeds, so it would match nothing on a host.
--      It is an UPDATE by natural key (the entity resolved by BaseTable + SchemaName, with a THROW)
--      plus a guarded INSERT for hosts that never registered the key.
--   2. The bizapps-common schema is written `${mjSchema}_BizAppsCommon`, as V202609091600 wrote it
--      in this same view, rather than the literal schema name.
-- =============================================================================================
/* SQL text to insert 3 new entity field(s) */

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = '5fedbe1a-ea43-4e51-8dfe-89e1c6cf7d17' OR (EntityID = '63600739-7165-4BDC-B7D7-19A1B1951DFA' AND Name = 'SubmissionRevision')) BEGIN
         INSERT INTO [${mjSchema}].[EntityField]
         (
            [ID],
            [EntityID],
            [Sequence],
            [Name],
            [DisplayName],
            [Description],
            [Type],
            [Length],
            [Precision],
            [Scale],
            [AllowsNull],
            [DefaultValue],
            [AutoIncrement],
            [AllowUpdateAPI],
            [IsVirtual],
            [IsComputed],
            [RelatedEntityID],
            [RelatedEntityFieldName],
            [IsNameField],
            [IncludeInUserSearchAPI],
            [IncludeRelatedEntityNameFieldInBaseView],
            [DefaultInView],
            [IsPrimaryKey],
            [IsUnique],
            [RelatedEntityDisplayType],
            [__mj_CreatedAt],
            [__mj_UpdatedAt]
         )
         VALUES
         (
            '5fedbe1a-ea43-4e51-8dfe-89e1c6cf7d17',
            '63600739-7165-4BDC-B7D7-19A1B1951DFA', -- Entity: MJ_BizApps_Forms: Form Responses
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = '63600739-7165-4BDC-B7D7-19A1B1951DFA'),
            'SubmissionRevision',
            'Submission Revision',
            'Which submission of this response the stored answers are: 1 on first completion, incremented by each accepted edit-after-submit while the distribution is open. Never re-counted against a quota',
            'int',
            4,
            10,
            0,
            0,
            '(1)',
            0,
            1,
            0,
            0,
            NULL,
            NULL,
            0,
            0,
            0,
            0,
            0,
            0,
            'Search',
            GETUTCDATE(),
            GETUTCDATE()
         )
      END;

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = '36ceb848-0971-43e3-bdbf-6003fc35b105' OR (EntityID = '63600739-7165-4BDC-B7D7-19A1B1951DFA' AND Name = 'EditOpenRevision')) BEGIN
         INSERT INTO [${mjSchema}].[EntityField]
         (
            [ID],
            [EntityID],
            [Sequence],
            [Name],
            [DisplayName],
            [Description],
            [Type],
            [Length],
            [Precision],
            [Scale],
            [AllowsNull],
            [DefaultValue],
            [AutoIncrement],
            [AllowUpdateAPI],
            [IsVirtual],
            [IsComputed],
            [RelatedEntityID],
            [RelatedEntityFieldName],
            [IsNameField],
            [IncludeInUserSearchAPI],
            [IncludeRelatedEntityNameFieldInBaseView],
            [DefaultInView],
            [IsPrimaryKey],
            [IsUnique],
            [RelatedEntityDisplayType],
            [__mj_CreatedAt],
            [__mj_UpdatedAt]
         )
         VALUES
         (
            '36ceb848-0971-43e3-bdbf-6003fc35b105',
            '63600739-7165-4BDC-B7D7-19A1B1951DFA', -- Entity: MJ_BizApps_Forms: Form Responses
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = '63600739-7165-4BDC-B7D7-19A1B1951DFA'),
            'EditOpenRevision',
            'Edit Open Revision',
            'The revision an owner reopened for editing (Forms.ReopenResponse); a final save naming this revision replaces the answers and clears it. NULL when no edit is open',
            'int',
            4,
            10,
            0,
            1,
            NULL,
            0,
            1,
            0,
            0,
            NULL,
            NULL,
            0,
            0,
            0,
            0,
            0,
            0,
            'Search',
            GETUTCDATE(),
            GETUTCDATE()
         )
      END;

DECLARE @FieldEventEntityID UNIQUEIDENTIFIER = (
    SELECT TOP 1 [ID] FROM [${mjSchema}].[Entity]
    WHERE [BaseTable] = 'FormAutomationEvent' AND [SchemaName] = '${flyway:defaultSchema}');
IF @FieldEventEntityID IS NULL THROW 50000, 'V202612021200: no [Entity] row for FormAutomationEvent in this schema.', 1;

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = 'c600b0b0-1e32-48e0-9206-d9e0554293ec' OR (EntityID = @FieldEventEntityID AND Name = 'SubmissionRevision')) BEGIN
         INSERT INTO [${mjSchema}].[EntityField]
         (
            [ID],
            [EntityID],
            [Sequence],
            [Name],
            [DisplayName],
            [Description],
            [Type],
            [Length],
            [Precision],
            [Scale],
            [AllowsNull],
            [DefaultValue],
            [AutoIncrement],
            [AllowUpdateAPI],
            [IsVirtual],
            [IsComputed],
            [RelatedEntityID],
            [RelatedEntityFieldName],
            [IsNameField],
            [IncludeInUserSearchAPI],
            [IncludeRelatedEntityNameFieldInBaseView],
            [DefaultInView],
            [IsPrimaryKey],
            [IsUnique],
            [RelatedEntityDisplayType],
            [__mj_CreatedAt],
            [__mj_UpdatedAt]
         )
         VALUES
         (
            'c600b0b0-1e32-48e0-9206-d9e0554293ec',
            @FieldEventEntityID, -- Entity: MJ_BizApps_Forms: Form Automation Events
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = @FieldEventEntityID),
            'SubmissionRevision',
            'Submission Revision',
            'The response revision whose completion this event announces; an OnComplete event behind the response''s current revision settles as stale without running',
            'int',
            4,
            10,
            0,
            0,
            '(1)',
            0,
            1,
            0,
            0,
            NULL,
            NULL,
            0,
            0,
            0,
            0,
            0,
            0,
            'Search',
            GETUTCDATE(),
            GETUTCDATE()
         )
      END;

/* SQL text to sync entity unique keys (0 added, 1 updated, 0 removed) */
DECLARE @EventEntityID UNIQUEIDENTIFIER = (
    SELECT TOP 1 [ID] FROM [${mjSchema}].[Entity]
    WHERE [BaseTable] = 'FormAutomationEvent' AND [SchemaName] = '${flyway:defaultSchema}');
IF @EventEntityID IS NULL THROW 50000, 'V202612021200: no [Entity] row for FormAutomationEvent in this schema.', 1;
UPDATE [${mjSchema}].[EntityUniqueKey] SET [FieldNames] = 'FormResponseID,SubmissionRevision', [FilterDefinition] = '([Trigger]=''OnComplete'')', [__mj_UpdatedAt] = GETUTCDATE()
WHERE [EntityID] = @EventEntityID AND [Name] = 'UQ_FormAutomationEvent_Final';
IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityUniqueKey] WHERE [ID] = 'E1A94BB6-F420-4742-8BFC-8592E23F232F' OR ([EntityID] = @EventEntityID AND [Name] = 'UQ_FormAutomationEvent_Final'))
    INSERT INTO [${mjSchema}].[EntityUniqueKey] ([ID], [EntityID], [Name], [FieldNames], [FilterDefinition]) VALUES ('E1A94BB6-F420-4742-8BFC-8592E23F232F', @EventEntityID, 'UQ_FormAutomationEvent_Final', 'FormResponseID,SubmissionRevision', '([Trigger]=''OnComplete'')');
GO

/* Index for Foreign Keys for FormAutomationEvent */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Forms: Form Automation Events
-- Item: Index for Foreign Keys
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------
-- Index for foreign key FormResponseID in table FormAutomationEvent
-- Skipped when the index exists or another unfiltered index already leads with the column.
IF NOT EXISTS (
    SELECT 1
    FROM sys.indexes
    WHERE name = 'IDX_AUTO_MJ_FKEY_FormAutomationEvent_FormResponseID'
    AND object_id = OBJECT_ID('[${flyway:defaultSchema}].[FormAutomationEvent]')
    UNION ALL
    SELECT 1
    FROM sys.indexes i
    WHERE i.object_id = OBJECT_ID('[${flyway:defaultSchema}].[FormAutomationEvent]')
    AND i.has_filter = 0
    AND i.is_disabled = 0
    AND i.is_hypothetical = 0
    AND (
        SELECT COUNT(*)
        FROM sys.index_columns ic
        WHERE ic.object_id = i.object_id
        AND ic.index_id = i.index_id
        AND ic.is_included_column = 0
        AND ((ic.key_ordinal = 1 AND COL_NAME(ic.object_id, ic.column_id) = 'FormResponseID'))
    ) = 1
)
CREATE INDEX IDX_AUTO_MJ_FKEY_FormAutomationEvent_FormResponseID ON [${flyway:defaultSchema}].[FormAutomationEvent] ([FormResponseID]);

/* Base View SQL for MJ_BizApps_Forms: Form Automation Events */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Forms: Form Automation Events
-- Item: vwFormAutomationEvents
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- BASE VIEW FOR ENTITY:      MJ_BizApps_Forms: Form Automation Events
-----               SCHEMA:      ${flyway:defaultSchema}
-----               BASE TABLE:  FormAutomationEvent
-----               PRIMARY KEY: ID
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[vwFormAutomationEvents]', 'V') IS NOT NULL
    DROP VIEW [${flyway:defaultSchema}].[vwFormAutomationEvents];
GO

CREATE VIEW [${flyway:defaultSchema}].[vwFormAutomationEvents]
AS
SELECT
    f.*
FROM
    [${flyway:defaultSchema}].[FormAutomationEvent] AS f
GO
REVOKE SELECT ON [${flyway:defaultSchema}].[vwFormAutomationEvents] FROM [cdp_Developer]
REVOKE SELECT ON [${flyway:defaultSchema}].[vwFormAutomationEvents] FROM [cdp_Integration]
REVOKE SELECT ON [${flyway:defaultSchema}].[vwFormAutomationEvents] FROM [cdp_UI]
GRANT SELECT ON [${flyway:defaultSchema}].[vwFormAutomationEvents] TO [cdp_UI], [cdp_Developer], [cdp_Integration];

/* Base View Permissions SQL for MJ_BizApps_Forms: Form Automation Events */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Forms: Form Automation Events
-- Item: Permissions for vwFormAutomationEvents
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

REVOKE SELECT ON [${flyway:defaultSchema}].[vwFormAutomationEvents] FROM [cdp_Developer]
REVOKE SELECT ON [${flyway:defaultSchema}].[vwFormAutomationEvents] FROM [cdp_Integration]
REVOKE SELECT ON [${flyway:defaultSchema}].[vwFormAutomationEvents] FROM [cdp_UI]
GRANT SELECT ON [${flyway:defaultSchema}].[vwFormAutomationEvents] TO [cdp_UI], [cdp_Developer], [cdp_Integration];

/* spCreate SQL for MJ_BizApps_Forms: Form Automation Events */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Forms: Form Automation Events
-- Item: spCreateFormAutomationEvent
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- CREATE PROCEDURE FOR FormAutomationEvent
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[spCreateFormAutomationEvent]', 'P') IS NOT NULL
    DROP PROCEDURE [${flyway:defaultSchema}].[spCreateFormAutomationEvent];
GO

CREATE PROCEDURE [${flyway:defaultSchema}].[spCreateFormAutomationEvent]
    @ID uniqueidentifier = NULL,
    @FormResponseID uniqueidentifier,
    @Trigger nvarchar(20),
    @PartialSaveKey_Clear bit = 0,
    @PartialSaveKey nvarchar(64) = NULL,
    @Status nvarchar(20) = NULL,
    @AttemptCount int = NULL,
    @NextAttemptAt datetimeoffset = NULL,
    @LockedBy_Clear bit = 0,
    @LockedBy nvarchar(100) = NULL,
    @LockedUntil_Clear bit = 0,
    @LockedUntil datetimeoffset = NULL,
    @IsReplay bit = NULL,
    @LastError_Clear bit = 0,
    @LastError nvarchar(MAX) = NULL,
    @CompletedAt_Clear bit = 0,
    @CompletedAt datetimeoffset = NULL,
    @SubmissionRevision int = NULL
AS
BEGIN
    SET NOCOUNT ON;
    DECLARE @InsertedRow TABLE ([ID] UNIQUEIDENTIFIER)

    IF @ID IS NOT NULL
    BEGIN
        -- User provided a value, use it
        INSERT INTO [${flyway:defaultSchema}].[FormAutomationEvent]
            (
                [ID],
                [FormResponseID],
                [Trigger],
                [PartialSaveKey],
                [Status],
                [AttemptCount],
                [NextAttemptAt],
                [LockedBy],
                [LockedUntil],
                [IsReplay],
                [LastError],
                [CompletedAt],
                [SubmissionRevision]
            )
        OUTPUT INSERTED.[ID] INTO @InsertedRow
        VALUES
            (
                @ID,
                @FormResponseID,
                @Trigger,
                CASE WHEN @PartialSaveKey_Clear = 1 THEN NULL ELSE ISNULL(@PartialSaveKey, NULL) END,
                ISNULL(@Status, 'Pending'),
                ISNULL(@AttemptCount, 0),
                ISNULL(@NextAttemptAt, sysdatetimeoffset()),
                CASE WHEN @LockedBy_Clear = 1 THEN NULL ELSE ISNULL(@LockedBy, NULL) END,
                CASE WHEN @LockedUntil_Clear = 1 THEN NULL ELSE ISNULL(@LockedUntil, NULL) END,
                ISNULL(@IsReplay, 0),
                CASE WHEN @LastError_Clear = 1 THEN NULL ELSE ISNULL(@LastError, NULL) END,
                CASE WHEN @CompletedAt_Clear = 1 THEN NULL ELSE ISNULL(@CompletedAt, NULL) END,
                ISNULL(@SubmissionRevision, 1)
            )
    END
    ELSE
    BEGIN
        -- No value provided, let database use its default (e.g., NEWSEQUENTIALID())
        INSERT INTO [${flyway:defaultSchema}].[FormAutomationEvent]
            (
                [FormResponseID],
                [Trigger],
                [PartialSaveKey],
                [Status],
                [AttemptCount],
                [NextAttemptAt],
                [LockedBy],
                [LockedUntil],
                [IsReplay],
                [LastError],
                [CompletedAt],
                [SubmissionRevision]
            )
        OUTPUT INSERTED.[ID] INTO @InsertedRow
        VALUES
            (
                @FormResponseID,
                @Trigger,
                CASE WHEN @PartialSaveKey_Clear = 1 THEN NULL ELSE ISNULL(@PartialSaveKey, NULL) END,
                ISNULL(@Status, 'Pending'),
                ISNULL(@AttemptCount, 0),
                ISNULL(@NextAttemptAt, sysdatetimeoffset()),
                CASE WHEN @LockedBy_Clear = 1 THEN NULL ELSE ISNULL(@LockedBy, NULL) END,
                CASE WHEN @LockedUntil_Clear = 1 THEN NULL ELSE ISNULL(@LockedUntil, NULL) END,
                ISNULL(@IsReplay, 0),
                CASE WHEN @LastError_Clear = 1 THEN NULL ELSE ISNULL(@LastError, NULL) END,
                CASE WHEN @CompletedAt_Clear = 1 THEN NULL ELSE ISNULL(@CompletedAt, NULL) END,
                ISNULL(@SubmissionRevision, 1)
            )
    END
    -- return the new record from the base view, which might have some calculated fields
    SELECT * FROM [${flyway:defaultSchema}].[vwFormAutomationEvents] WHERE [ID] = (SELECT [ID] FROM @InsertedRow)
END
GO
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spCreateFormAutomationEvent] FROM [cdp_Developer]
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spCreateFormAutomationEvent] FROM [cdp_Integration]
GRANT EXECUTE ON [${flyway:defaultSchema}].[spCreateFormAutomationEvent] TO [cdp_Developer], [cdp_Integration];

/* spCreate Permissions for MJ_BizApps_Forms: Form Automation Events */

REVOKE EXECUTE ON [${flyway:defaultSchema}].[spCreateFormAutomationEvent] FROM [cdp_Developer]
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spCreateFormAutomationEvent] FROM [cdp_Integration]
GRANT EXECUTE ON [${flyway:defaultSchema}].[spCreateFormAutomationEvent] TO [cdp_Developer], [cdp_Integration];

/* spUpdate SQL for MJ_BizApps_Forms: Form Automation Events */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Forms: Form Automation Events
-- Item: spUpdateFormAutomationEvent
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- UPDATE PROCEDURE FOR FormAutomationEvent
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[spUpdateFormAutomationEvent]', 'P') IS NOT NULL
    DROP PROCEDURE [${flyway:defaultSchema}].[spUpdateFormAutomationEvent];
GO

CREATE PROCEDURE [${flyway:defaultSchema}].[spUpdateFormAutomationEvent]
    @ID uniqueidentifier,
    @FormResponseID uniqueidentifier = NULL,
    @Trigger nvarchar(20) = NULL,
    @PartialSaveKey_Clear bit = 0,
    @PartialSaveKey nvarchar(64) = NULL,
    @Status nvarchar(20) = NULL,
    @AttemptCount int = NULL,
    @NextAttemptAt datetimeoffset = NULL,
    @LockedBy_Clear bit = 0,
    @LockedBy nvarchar(100) = NULL,
    @LockedUntil_Clear bit = 0,
    @LockedUntil datetimeoffset = NULL,
    @IsReplay bit = NULL,
    @LastError_Clear bit = 0,
    @LastError nvarchar(MAX) = NULL,
    @CompletedAt_Clear bit = 0,
    @CompletedAt datetimeoffset = NULL,
    @SubmissionRevision int = NULL
AS
BEGIN
    SET NOCOUNT ON;
    UPDATE
        [${flyway:defaultSchema}].[FormAutomationEvent]
    SET
        [FormResponseID] = ISNULL(@FormResponseID, [FormResponseID]),
        [Trigger] = ISNULL(@Trigger, [Trigger]),
        [PartialSaveKey] = CASE WHEN @PartialSaveKey_Clear = 1 THEN NULL ELSE ISNULL(@PartialSaveKey, [PartialSaveKey]) END,
        [Status] = ISNULL(@Status, [Status]),
        [AttemptCount] = ISNULL(@AttemptCount, [AttemptCount]),
        [NextAttemptAt] = ISNULL(@NextAttemptAt, [NextAttemptAt]),
        [LockedBy] = CASE WHEN @LockedBy_Clear = 1 THEN NULL ELSE ISNULL(@LockedBy, [LockedBy]) END,
        [LockedUntil] = CASE WHEN @LockedUntil_Clear = 1 THEN NULL ELSE ISNULL(@LockedUntil, [LockedUntil]) END,
        [IsReplay] = ISNULL(@IsReplay, [IsReplay]),
        [LastError] = CASE WHEN @LastError_Clear = 1 THEN NULL ELSE ISNULL(@LastError, [LastError]) END,
        [CompletedAt] = CASE WHEN @CompletedAt_Clear = 1 THEN NULL ELSE ISNULL(@CompletedAt, [CompletedAt]) END,
        [SubmissionRevision] = ISNULL(@SubmissionRevision, [SubmissionRevision]),
        [__mj_UpdatedAt] = GETUTCDATE()
    WHERE
        [ID] = @ID

    -- Check if the update was successful
    IF @@ROWCOUNT = 0
        -- Nothing was updated, return no rows, but column structure from base view intact, semantically correct this way.
        SELECT TOP 0 * FROM [${flyway:defaultSchema}].[vwFormAutomationEvents] WHERE 1=0
    ELSE
        -- Return the updated record so the caller can see the updated values and any calculated fields
        SELECT
                                        *
                                    FROM
                                        [${flyway:defaultSchema}].[vwFormAutomationEvents]
                                    WHERE
                                        [ID] = @ID
                                    
END
GO

REVOKE EXECUTE ON [${flyway:defaultSchema}].[spUpdateFormAutomationEvent] FROM [cdp_Developer]
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spUpdateFormAutomationEvent] FROM [cdp_Integration]
GRANT EXECUTE ON [${flyway:defaultSchema}].[spUpdateFormAutomationEvent] TO [cdp_Developer], [cdp_Integration]
GO

------------------------------------------------------------
----- TRIGGER FOR __mj_UpdatedAt field for the FormAutomationEvent table
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[trgUpdateFormAutomationEvent]', 'TR') IS NOT NULL
    DROP TRIGGER [${flyway:defaultSchema}].[trgUpdateFormAutomationEvent];
GO
CREATE TRIGGER [${flyway:defaultSchema}].trgUpdateFormAutomationEvent
ON [${flyway:defaultSchema}].[FormAutomationEvent]
AFTER UPDATE
AS
BEGIN
    SET NOCOUNT ON;
    IF NOT UPDATE([__mj_UpdatedAt])
    BEGIN
        UPDATE
            [${flyway:defaultSchema}].[FormAutomationEvent]
        SET
            __mj_UpdatedAt = GETUTCDATE()
        FROM
            [${flyway:defaultSchema}].[FormAutomationEvent] AS _organicTable
        INNER JOIN
            INSERTED AS I ON
            _organicTable.[ID] = I.[ID];
    END
END;
GO

/* spUpdate Permissions for MJ_BizApps_Forms: Form Automation Events */

REVOKE EXECUTE ON [${flyway:defaultSchema}].[spUpdateFormAutomationEvent] FROM [cdp_Developer]
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spUpdateFormAutomationEvent] FROM [cdp_Integration]
GRANT EXECUTE ON [${flyway:defaultSchema}].[spUpdateFormAutomationEvent] TO [cdp_Developer], [cdp_Integration];

/* spDelete SQL for MJ_BizApps_Forms: Form Automation Events */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Forms: Form Automation Events
-- Item: spDeleteFormAutomationEvent
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- DELETE PROCEDURE FOR FormAutomationEvent
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[spDeleteFormAutomationEvent]', 'P') IS NOT NULL
    DROP PROCEDURE [${flyway:defaultSchema}].[spDeleteFormAutomationEvent];
GO

CREATE PROCEDURE [${flyway:defaultSchema}].[spDeleteFormAutomationEvent]
    @ID uniqueidentifier
AS
BEGIN
    SET NOCOUNT ON;

    DELETE FROM
        [${flyway:defaultSchema}].[FormAutomationEvent]
    WHERE
        [ID] = @ID


    -- Check if the delete was successful
    IF @@ROWCOUNT = 0
        SELECT NULL AS [ID] -- Return NULL for all primary key fields to indicate no record was deleted
    ELSE
        SELECT @ID AS [ID] -- Return the primary key values to indicate we successfully deleted the record
END
GO
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spDeleteFormAutomationEvent] FROM [cdp_Developer]
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spDeleteFormAutomationEvent] FROM [cdp_Integration]
GRANT EXECUTE ON [${flyway:defaultSchema}].[spDeleteFormAutomationEvent] TO [cdp_Developer], [cdp_Integration];

/* spDelete Permissions for MJ_BizApps_Forms: Form Automation Events */

REVOKE EXECUTE ON [${flyway:defaultSchema}].[spDeleteFormAutomationEvent] FROM [cdp_Developer]
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spDeleteFormAutomationEvent] FROM [cdp_Integration]
GRANT EXECUTE ON [${flyway:defaultSchema}].[spDeleteFormAutomationEvent] TO [cdp_Developer], [cdp_Integration];

/* Index for Foreign Keys for FormResponse */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Forms: Form Responses
-- Item: Index for Foreign Keys
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------
-- Index for foreign key FormID in table FormResponse
-- Skipped when the index exists or another unfiltered index already leads with the column.
IF NOT EXISTS (
    SELECT 1
    FROM sys.indexes
    WHERE name = 'IDX_AUTO_MJ_FKEY_FormResponse_FormID'
    AND object_id = OBJECT_ID('[${flyway:defaultSchema}].[FormResponse]')
    UNION ALL
    SELECT 1
    FROM sys.indexes i
    WHERE i.object_id = OBJECT_ID('[${flyway:defaultSchema}].[FormResponse]')
    AND i.has_filter = 0
    AND i.is_disabled = 0
    AND i.is_hypothetical = 0
    AND (
        SELECT COUNT(*)
        FROM sys.index_columns ic
        WHERE ic.object_id = i.object_id
        AND ic.index_id = i.index_id
        AND ic.is_included_column = 0
        AND ((ic.key_ordinal = 1 AND COL_NAME(ic.object_id, ic.column_id) = 'FormID'))
    ) = 1
)
CREATE INDEX IDX_AUTO_MJ_FKEY_FormResponse_FormID ON [${flyway:defaultSchema}].[FormResponse] ([FormID]);

-- Index for foreign key FormVersionID in table FormResponse
-- Skipped when the index exists or another unfiltered index already leads with the column.
IF NOT EXISTS (
    SELECT 1
    FROM sys.indexes
    WHERE name = 'IDX_AUTO_MJ_FKEY_FormResponse_FormVersionID'
    AND object_id = OBJECT_ID('[${flyway:defaultSchema}].[FormResponse]')
    UNION ALL
    SELECT 1
    FROM sys.indexes i
    WHERE i.object_id = OBJECT_ID('[${flyway:defaultSchema}].[FormResponse]')
    AND i.has_filter = 0
    AND i.is_disabled = 0
    AND i.is_hypothetical = 0
    AND (
        SELECT COUNT(*)
        FROM sys.index_columns ic
        WHERE ic.object_id = i.object_id
        AND ic.index_id = i.index_id
        AND ic.is_included_column = 0
        AND ((ic.key_ordinal = 1 AND COL_NAME(ic.object_id, ic.column_id) = 'FormVersionID'))
    ) = 1
)
CREATE INDEX IDX_AUTO_MJ_FKEY_FormResponse_FormVersionID ON [${flyway:defaultSchema}].[FormResponse] ([FormVersionID]);

-- Index for foreign key RespondentPersonID in table FormResponse
-- Skipped when the index exists or another unfiltered index already leads with the column.
IF NOT EXISTS (
    SELECT 1
    FROM sys.indexes
    WHERE name = 'IDX_AUTO_MJ_FKEY_FormResponse_RespondentPersonID'
    AND object_id = OBJECT_ID('[${flyway:defaultSchema}].[FormResponse]')
    UNION ALL
    SELECT 1
    FROM sys.indexes i
    WHERE i.object_id = OBJECT_ID('[${flyway:defaultSchema}].[FormResponse]')
    AND i.has_filter = 0
    AND i.is_disabled = 0
    AND i.is_hypothetical = 0
    AND (
        SELECT COUNT(*)
        FROM sys.index_columns ic
        WHERE ic.object_id = i.object_id
        AND ic.index_id = i.index_id
        AND ic.is_included_column = 0
        AND ((ic.key_ordinal = 1 AND COL_NAME(ic.object_id, ic.column_id) = 'RespondentPersonID'))
    ) = 1
)
CREATE INDEX IDX_AUTO_MJ_FKEY_FormResponse_RespondentPersonID ON [${flyway:defaultSchema}].[FormResponse] ([RespondentPersonID]);

-- Index for foreign key FormDistributionID in table FormResponse
-- Skipped when the index exists or another unfiltered index already leads with the column.
IF NOT EXISTS (
    SELECT 1
    FROM sys.indexes
    WHERE name = 'IDX_AUTO_MJ_FKEY_FormResponse_FormDistributionID'
    AND object_id = OBJECT_ID('[${flyway:defaultSchema}].[FormResponse]')
    UNION ALL
    SELECT 1
    FROM sys.indexes i
    WHERE i.object_id = OBJECT_ID('[${flyway:defaultSchema}].[FormResponse]')
    AND i.has_filter = 0
    AND i.is_disabled = 0
    AND i.is_hypothetical = 0
    AND (
        SELECT COUNT(*)
        FROM sys.index_columns ic
        WHERE ic.object_id = i.object_id
        AND ic.index_id = i.index_id
        AND ic.is_included_column = 0
        AND ((ic.key_ordinal = 1 AND COL_NAME(ic.object_id, ic.column_id) = 'FormDistributionID'))
    ) = 1
)
CREATE INDEX IDX_AUTO_MJ_FKEY_FormResponse_FormDistributionID ON [${flyway:defaultSchema}].[FormResponse] ([FormDistributionID]);

/* Base View SQL for MJ_BizApps_Forms: Form Responses */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Forms: Form Responses
-- Item: vwFormResponses
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- BASE VIEW FOR ENTITY:      MJ_BizApps_Forms: Form Responses
-----               SCHEMA:      ${flyway:defaultSchema}
-----               BASE TABLE:  FormResponse
-----               PRIMARY KEY: ID
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[vwFormResponses]', 'V') IS NOT NULL
    DROP VIEW [${flyway:defaultSchema}].[vwFormResponses];
GO

CREATE VIEW [${flyway:defaultSchema}].[vwFormResponses]
AS
SELECT
    f.*,
    mjBizAppsFormsForm_FormID.[Name] AS [Form],
    mjBizAppsCommonPerson_RespondentPersonID.[DisplayName] AS [RespondentPerson],
    mjBizAppsFormsFormDistribution_FormDistributionID.[Name] AS [FormDistribution]
FROM
    [${flyway:defaultSchema}].[FormResponse] AS f
LEFT OUTER JOIN
    [${flyway:defaultSchema}].[Form] AS mjBizAppsFormsForm_FormID
  ON
    [f].[FormID] = mjBizAppsFormsForm_FormID.[ID]
LEFT OUTER JOIN
    [${mjSchema}_BizAppsCommon].[Person] AS mjBizAppsCommonPerson_RespondentPersonID
  ON
    [f].[RespondentPersonID] = mjBizAppsCommonPerson_RespondentPersonID.[ID]
LEFT OUTER JOIN
    [${flyway:defaultSchema}].[FormDistribution] AS mjBizAppsFormsFormDistribution_FormDistributionID
  ON
    [f].[FormDistributionID] = mjBizAppsFormsFormDistribution_FormDistributionID.[ID]
GO
REVOKE SELECT ON [${flyway:defaultSchema}].[vwFormResponses] FROM [cdp_Integration]
REVOKE SELECT ON [${flyway:defaultSchema}].[vwFormResponses] FROM [cdp_UI]
REVOKE SELECT ON [${flyway:defaultSchema}].[vwFormResponses] FROM [cdp_Developer]
GRANT SELECT ON [${flyway:defaultSchema}].[vwFormResponses] TO [cdp_UI], [cdp_Developer], [cdp_Integration];

/* Base View Permissions SQL for MJ_BizApps_Forms: Form Responses */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Forms: Form Responses
-- Item: Permissions for vwFormResponses
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

REVOKE SELECT ON [${flyway:defaultSchema}].[vwFormResponses] FROM [cdp_Integration]
REVOKE SELECT ON [${flyway:defaultSchema}].[vwFormResponses] FROM [cdp_UI]
REVOKE SELECT ON [${flyway:defaultSchema}].[vwFormResponses] FROM [cdp_Developer]
GRANT SELECT ON [${flyway:defaultSchema}].[vwFormResponses] TO [cdp_UI], [cdp_Developer], [cdp_Integration];

/* spCreate SQL for MJ_BizApps_Forms: Form Responses */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Forms: Form Responses
-- Item: spCreateFormResponse
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- CREATE PROCEDURE FOR FormResponse
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[spCreateFormResponse]', 'P') IS NOT NULL
    DROP PROCEDURE [${flyway:defaultSchema}].[spCreateFormResponse];
GO

CREATE PROCEDURE [${flyway:defaultSchema}].[spCreateFormResponse]
    @ID uniqueidentifier = NULL,
    @FormID uniqueidentifier,
    @FormVersionID uniqueidentifier,
    @Status nvarchar(20) = NULL,
    @AnonymousSessionID_Clear bit = 0,
    @AnonymousSessionID nvarchar(255) = NULL,
    @RespondentPersonID_Clear bit = 0,
    @RespondentPersonID uniqueidentifier = NULL,
    @StartedAt_Clear bit = 0,
    @StartedAt datetimeoffset = NULL,
    @SubmittedAt_Clear bit = 0,
    @SubmittedAt datetimeoffset = NULL,
    @SourceMetadata_Clear bit = 0,
    @SourceMetadata nvarchar(MAX) = NULL,
    @FormDistributionID_Clear bit = 0,
    @FormDistributionID uniqueidentifier = NULL,
    @SubmissionRevision int = NULL,
    @EditOpenRevision_Clear bit = 0,
    @EditOpenRevision int = NULL
AS
BEGIN
    SET NOCOUNT ON;
    DECLARE @InsertedRow TABLE ([ID] UNIQUEIDENTIFIER)

    IF @ID IS NOT NULL
    BEGIN
        -- User provided a value, use it
        INSERT INTO [${flyway:defaultSchema}].[FormResponse]
            (
                [ID],
                [FormID],
                [FormVersionID],
                [Status],
                [AnonymousSessionID],
                [RespondentPersonID],
                [StartedAt],
                [SubmittedAt],
                [SourceMetadata],
                [FormDistributionID],
                [SubmissionRevision],
                [EditOpenRevision]
            )
        OUTPUT INSERTED.[ID] INTO @InsertedRow
        VALUES
            (
                @ID,
                @FormID,
                @FormVersionID,
                ISNULL(@Status, 'Partial'),
                CASE WHEN @AnonymousSessionID_Clear = 1 THEN NULL ELSE ISNULL(@AnonymousSessionID, NULL) END,
                CASE WHEN @RespondentPersonID_Clear = 1 THEN NULL ELSE ISNULL(@RespondentPersonID, NULL) END,
                CASE WHEN @StartedAt_Clear = 1 THEN NULL ELSE ISNULL(@StartedAt, NULL) END,
                CASE WHEN @SubmittedAt_Clear = 1 THEN NULL ELSE ISNULL(@SubmittedAt, NULL) END,
                CASE WHEN @SourceMetadata_Clear = 1 THEN NULL ELSE ISNULL(@SourceMetadata, NULL) END,
                CASE WHEN @FormDistributionID_Clear = 1 THEN NULL ELSE ISNULL(@FormDistributionID, NULL) END,
                ISNULL(@SubmissionRevision, 1),
                CASE WHEN @EditOpenRevision_Clear = 1 THEN NULL ELSE ISNULL(@EditOpenRevision, NULL) END
            )
    END
    ELSE
    BEGIN
        -- No value provided, let database use its default (e.g., NEWSEQUENTIALID())
        INSERT INTO [${flyway:defaultSchema}].[FormResponse]
            (
                [FormID],
                [FormVersionID],
                [Status],
                [AnonymousSessionID],
                [RespondentPersonID],
                [StartedAt],
                [SubmittedAt],
                [SourceMetadata],
                [FormDistributionID],
                [SubmissionRevision],
                [EditOpenRevision]
            )
        OUTPUT INSERTED.[ID] INTO @InsertedRow
        VALUES
            (
                @FormID,
                @FormVersionID,
                ISNULL(@Status, 'Partial'),
                CASE WHEN @AnonymousSessionID_Clear = 1 THEN NULL ELSE ISNULL(@AnonymousSessionID, NULL) END,
                CASE WHEN @RespondentPersonID_Clear = 1 THEN NULL ELSE ISNULL(@RespondentPersonID, NULL) END,
                CASE WHEN @StartedAt_Clear = 1 THEN NULL ELSE ISNULL(@StartedAt, NULL) END,
                CASE WHEN @SubmittedAt_Clear = 1 THEN NULL ELSE ISNULL(@SubmittedAt, NULL) END,
                CASE WHEN @SourceMetadata_Clear = 1 THEN NULL ELSE ISNULL(@SourceMetadata, NULL) END,
                CASE WHEN @FormDistributionID_Clear = 1 THEN NULL ELSE ISNULL(@FormDistributionID, NULL) END,
                ISNULL(@SubmissionRevision, 1),
                CASE WHEN @EditOpenRevision_Clear = 1 THEN NULL ELSE ISNULL(@EditOpenRevision, NULL) END
            )
    END
    -- return the new record from the base view, which might have some calculated fields
    SELECT * FROM [${flyway:defaultSchema}].[vwFormResponses] WHERE [ID] = (SELECT [ID] FROM @InsertedRow)
END
GO
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spCreateFormResponse] FROM [cdp_Developer]
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spCreateFormResponse] FROM [cdp_Integration]
GRANT EXECUTE ON [${flyway:defaultSchema}].[spCreateFormResponse] TO [cdp_Developer], [cdp_Integration];

/* spCreate Permissions for MJ_BizApps_Forms: Form Responses */

REVOKE EXECUTE ON [${flyway:defaultSchema}].[spCreateFormResponse] FROM [cdp_Developer]
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spCreateFormResponse] FROM [cdp_Integration]
GRANT EXECUTE ON [${flyway:defaultSchema}].[spCreateFormResponse] TO [cdp_Developer], [cdp_Integration];

/* spUpdate SQL for MJ_BizApps_Forms: Form Responses */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Forms: Form Responses
-- Item: spUpdateFormResponse
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- UPDATE PROCEDURE FOR FormResponse
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[spUpdateFormResponse]', 'P') IS NOT NULL
    DROP PROCEDURE [${flyway:defaultSchema}].[spUpdateFormResponse];
GO

CREATE PROCEDURE [${flyway:defaultSchema}].[spUpdateFormResponse]
    @ID uniqueidentifier,
    @FormID uniqueidentifier = NULL,
    @FormVersionID uniqueidentifier = NULL,
    @Status nvarchar(20) = NULL,
    @AnonymousSessionID_Clear bit = 0,
    @AnonymousSessionID nvarchar(255) = NULL,
    @RespondentPersonID_Clear bit = 0,
    @RespondentPersonID uniqueidentifier = NULL,
    @StartedAt_Clear bit = 0,
    @StartedAt datetimeoffset = NULL,
    @SubmittedAt_Clear bit = 0,
    @SubmittedAt datetimeoffset = NULL,
    @SourceMetadata_Clear bit = 0,
    @SourceMetadata nvarchar(MAX) = NULL,
    @FormDistributionID_Clear bit = 0,
    @FormDistributionID uniqueidentifier = NULL,
    @SubmissionRevision int = NULL,
    @EditOpenRevision_Clear bit = 0,
    @EditOpenRevision int = NULL
AS
BEGIN
    SET NOCOUNT ON;
    UPDATE
        [${flyway:defaultSchema}].[FormResponse]
    SET
        [FormID] = ISNULL(@FormID, [FormID]),
        [FormVersionID] = ISNULL(@FormVersionID, [FormVersionID]),
        [Status] = ISNULL(@Status, [Status]),
        [AnonymousSessionID] = CASE WHEN @AnonymousSessionID_Clear = 1 THEN NULL ELSE ISNULL(@AnonymousSessionID, [AnonymousSessionID]) END,
        [RespondentPersonID] = CASE WHEN @RespondentPersonID_Clear = 1 THEN NULL ELSE ISNULL(@RespondentPersonID, [RespondentPersonID]) END,
        [StartedAt] = CASE WHEN @StartedAt_Clear = 1 THEN NULL ELSE ISNULL(@StartedAt, [StartedAt]) END,
        [SubmittedAt] = CASE WHEN @SubmittedAt_Clear = 1 THEN NULL ELSE ISNULL(@SubmittedAt, [SubmittedAt]) END,
        [SourceMetadata] = CASE WHEN @SourceMetadata_Clear = 1 THEN NULL ELSE ISNULL(@SourceMetadata, [SourceMetadata]) END,
        [FormDistributionID] = CASE WHEN @FormDistributionID_Clear = 1 THEN NULL ELSE ISNULL(@FormDistributionID, [FormDistributionID]) END,
        [SubmissionRevision] = ISNULL(@SubmissionRevision, [SubmissionRevision]),
        [EditOpenRevision] = CASE WHEN @EditOpenRevision_Clear = 1 THEN NULL ELSE ISNULL(@EditOpenRevision, [EditOpenRevision]) END,
        [__mj_UpdatedAt] = GETUTCDATE()
    WHERE
        [ID] = @ID

    -- Check if the update was successful
    IF @@ROWCOUNT = 0
        -- Nothing was updated, return no rows, but column structure from base view intact, semantically correct this way.
        SELECT TOP 0 * FROM [${flyway:defaultSchema}].[vwFormResponses] WHERE 1=0
    ELSE
        -- Return the updated record so the caller can see the updated values and any calculated fields
        SELECT
                                        *
                                    FROM
                                        [${flyway:defaultSchema}].[vwFormResponses]
                                    WHERE
                                        [ID] = @ID
                                    
END
GO

REVOKE EXECUTE ON [${flyway:defaultSchema}].[spUpdateFormResponse] FROM [cdp_Developer]
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spUpdateFormResponse] FROM [cdp_Integration]
GRANT EXECUTE ON [${flyway:defaultSchema}].[spUpdateFormResponse] TO [cdp_Developer], [cdp_Integration]
GO

------------------------------------------------------------
----- TRIGGER FOR __mj_UpdatedAt field for the FormResponse table
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[trgUpdateFormResponse]', 'TR') IS NOT NULL
    DROP TRIGGER [${flyway:defaultSchema}].[trgUpdateFormResponse];
GO
CREATE TRIGGER [${flyway:defaultSchema}].trgUpdateFormResponse
ON [${flyway:defaultSchema}].[FormResponse]
AFTER UPDATE
AS
BEGIN
    SET NOCOUNT ON;
    IF NOT UPDATE([__mj_UpdatedAt])
    BEGIN
        UPDATE
            [${flyway:defaultSchema}].[FormResponse]
        SET
            __mj_UpdatedAt = GETUTCDATE()
        FROM
            [${flyway:defaultSchema}].[FormResponse] AS _organicTable
        INNER JOIN
            INSERTED AS I ON
            _organicTable.[ID] = I.[ID];
    END
END;
GO

/* spUpdate Permissions for MJ_BizApps_Forms: Form Responses */

REVOKE EXECUTE ON [${flyway:defaultSchema}].[spUpdateFormResponse] FROM [cdp_Developer]
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spUpdateFormResponse] FROM [cdp_Integration]
GRANT EXECUTE ON [${flyway:defaultSchema}].[spUpdateFormResponse] TO [cdp_Developer], [cdp_Integration];

/* spDelete SQL for MJ_BizApps_Forms: Form Responses */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Forms: Form Responses
-- Item: spDeleteFormResponse
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- DELETE PROCEDURE FOR FormResponse
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[spDeleteFormResponse]', 'P') IS NOT NULL
    DROP PROCEDURE [${flyway:defaultSchema}].[spDeleteFormResponse];
GO

CREATE PROCEDURE [${flyway:defaultSchema}].[spDeleteFormResponse]
    @ID uniqueidentifier
AS
BEGIN
    SET NOCOUNT ON;

    DELETE FROM
        [${flyway:defaultSchema}].[FormResponse]
    WHERE
        [ID] = @ID


    -- Check if the delete was successful
    IF @@ROWCOUNT = 0
        SELECT NULL AS [ID] -- Return NULL for all primary key fields to indicate no record was deleted
    ELSE
        SELECT @ID AS [ID] -- Return the primary key values to indicate we successfully deleted the record
END
GO
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spDeleteFormResponse] FROM [cdp_Developer]
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spDeleteFormResponse] FROM [cdp_Integration]
GRANT EXECUTE ON [${flyway:defaultSchema}].[spDeleteFormResponse] TO [cdp_Developer], [cdp_Integration];

/* spDelete Permissions for MJ_BizApps_Forms: Form Responses */

REVOKE EXECUTE ON [${flyway:defaultSchema}].[spDeleteFormResponse] FROM [cdp_Developer]
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spDeleteFormResponse] FROM [cdp_Integration]
GRANT EXECUTE ON [${flyway:defaultSchema}].[spDeleteFormResponse] TO [cdp_Developer], [cdp_Integration];
GO

-- =============================================================================================
-- PART 4 of 6: Recipient Claims
-- =============================================================================================

-- =============================================================================================
-- MJ Forms v1.1.x — recipient invitation and reminder claims
-- =============================================================================================
-- WHY. Two writers can ask to invite or remind a distribution's recipients at the same time — a
-- staff user clicking "Send reminders" while the hourly `FormsRecipientReminderDriver` sweep runs, or
-- two API hosts sweeping overlapping ticks. If both read the due list and then sent mail, every due
-- recipient would receive two emails.
--
-- WHAT. `spClaimRecipientsForSend(@DistributionID, @Kind, @Cutoff, @Max)` claims due rows in ONE
-- conditional `UPDATE … OUTPUT inserted.ID` under `UPDLOCK, READPAST, ROWLOCK`, stamping the send
-- state before returning the claimed IDs so a concurrent run skips them:
--   * `@Kind = 'invite'`: claims recipients on `@DistributionID` that are `Pending`, OR `Invited`
--     with `InviteToken IS NULL` (a previous claim crashed before minting and recording the invite),
--     OR `Invited` with `LastSendError IS NOT NULL` (the invite was minted, then the email failed
--     and is due for a resend). Stamps `Status = 'Invited'` and `InvitedAt` (write-once).
--   * `@Kind = 'reminder'`: claims recipients on `@DistributionID` whose status is `Invited`,
--     `Opened` or `Started`, whose linked `FormResponse` (if any) is not `Complete` (so a recipient
--     whose response is already Complete is skipped even if their recipient status lags), whose
--     `LastReminderAt` is NULL or older than `@Cutoff` (defaulting to `Now - ReminderIntervalDays`),
--     and whose `ReminderCount < MaxReminders` on an open distribution (`Status = 'Active'`,
--     `IsActive = 1`, inside `OpenAt`..`CloseAt`, under `MaxResponses`, with `MaxReminders > 0`).
--     Stamps `LastReminderAt` and increments `ReminderCount`.
--
-- Static SQL with no dynamic SQL, so an EXECUTE-only MJAPI login reaches the base tables through
-- ownership chaining (#338). No table, column or view changes, so CodeGen has nothing to emit.
-- PostgreSQL: no twin (`migrations-pg/` stops at v0.8.x).
-- =============================================================================================

DROP PROCEDURE IF EXISTS [${flyway:defaultSchema}].[spClaimRecipientsForSend];
GO
CREATE PROCEDURE [${flyway:defaultSchema}].[spClaimRecipientsForSend]
    @DistributionID UNIQUEIDENTIFIER,
    @Kind NVARCHAR(20),
    @Cutoff DATETIMEOFFSET = NULL,
    @Max INT = 500
AS
BEGIN
    SET NOCOUNT ON;
    IF @Kind NOT IN ('invite', 'reminder')
        THROW 50000, 'spClaimRecipientsForSend: @Kind must be ''invite'' or ''reminder''.', 1;
    IF @Max IS NULL OR @Max <= 0
        RETURN;

    DECLARE @Now DATETIMEOFFSET = SYSDATETIMEOFFSET();
    DECLARE @claimed TABLE ([ID] UNIQUEIDENTIFIER);

    WITH due AS (
        SELECT TOP (@Max) r.*
        FROM [${flyway:defaultSchema}].[FormDistributionRecipient] r WITH (UPDLOCK, READPAST, ROWLOCK)
        INNER JOIN [${flyway:defaultSchema}].[FormDistribution] d
            ON d.[ID] = r.[FormDistributionID]
        LEFT JOIN [${flyway:defaultSchema}].[FormResponse] resp
            ON resp.[ID] = r.[FormResponseID]
        WHERE r.[FormDistributionID] = @DistributionID
          AND (
              (
                  @Kind = 'invite'
                  AND (
                      r.[Status] = 'Pending'
                      OR (r.[Status] = 'Invited' AND (r.[InviteToken] IS NULL OR r.[LastSendError] IS NOT NULL))
                  )
              )
              OR (
                  @Kind = 'reminder'
                  AND r.[Status] IN ('Invited', 'Opened', 'Started')
                  AND (resp.[ID] IS NULL OR resp.[Status] <> 'Complete')
                  AND d.[Status] = 'Active'
                  AND d.[IsActive] = 1
                  AND (d.[OpenAt] IS NULL OR d.[OpenAt] <= @Now)
                  AND (d.[CloseAt] IS NULL OR d.[CloseAt] > @Now)
                  AND (d.[MaxResponses] IS NULL OR d.[ResponseCount] < d.[MaxResponses])
                  AND d.[MaxReminders] > 0
                  AND r.[ReminderCount] < d.[MaxReminders]
                  AND (
                      @Cutoff IS NOT NULL
                      OR (d.[ReminderIntervalDays] IS NOT NULL AND d.[ReminderIntervalDays] > 0)
                  )
                  AND (
                      r.[LastReminderAt] IS NULL
                      OR r.[LastReminderAt] <= ISNULL(@Cutoff, DATEADD(DAY, -d.[ReminderIntervalDays], @Now))
                  )
              )
          )
        ORDER BY r.[ID]
    )
    UPDATE due
    SET [Status] = CASE WHEN @Kind = 'invite' THEN 'Invited' ELSE [Status] END,
        [InvitedAt] = CASE WHEN @Kind = 'invite' THEN ISNULL([InvitedAt], @Now) ELSE [InvitedAt] END,
        [LastReminderAt] = CASE WHEN @Kind = 'reminder' THEN @Now ELSE [LastReminderAt] END,
        [ReminderCount] = CASE WHEN @Kind = 'reminder' THEN [ReminderCount] + 1 ELSE [ReminderCount] END,
        [__mj_UpdatedAt] = @Now
    OUTPUT inserted.[ID]
    INTO @claimed;

    SELECT [ID] FROM @claimed;
END;
GO
GRANT EXECUTE ON [${flyway:defaultSchema}].[spClaimRecipientsForSend] TO [cdp_Developer], [cdp_Integration];
GO
GO

-- =============================================================================================
-- PART 5 of 6: Magic Link Resource Types
-- =============================================================================================

-- =============================================================================================
-- MJ Forms v1.1.x — seed ResourceType rows for magic-link scoped Forms entities
-- =============================================================================================
-- WHY. MJ 6.3 hardened `MagicLinkService.RedeemInvite` so every `Kind = 'resource-share'` invite
-- fails closed unless `ResourceTypeID` points at a valid `${mjSchema}.ResourceType` row
-- (`Invite resource metadata is incomplete.`). Forms previously treated `ResourceTypeID` as
-- optional and seeded no `ResourceType` rows for its three magic-link scoped entities
-- (`Form Distributions`, `Form Distribution Recipients`, `Form Responses`), leaving
-- `MagicLinkInvite.ResourceTypeID` NULL on every public, personal, and device-resume link.
--
-- WHAT.
--   * Seeds three `${mjSchema}.ResourceType` rows with fixed UUIDs (idempotent via
--     `IF NOT EXISTS` by `Name`), each pointing at its corresponding `${mjSchema}.Entity` row.
--   * Backfills `ResourceTypeID` on any existing `Kind = 'resource-share'`
--     `${mjSchema}.MagicLinkInvite` row whose `ResourceTypeID IS NULL` and whose `ResourceID`
--     matches a `FormDistribution`, `FormDistributionRecipient`, or `FormResponse` row.
--
-- No Forms table, column, or view changes, so CodeGen has nothing to emit for this file.
-- PostgreSQL: no twin (`migrations-pg/` stops at v0.8.x).
-- =============================================================================================

DECLARE @DistEntityID UNIQUEIDENTIFIER = (
    SELECT [ID] FROM [${mjSchema}].[Entity] WHERE [Name] = N'MJ_BizApps_Forms: Form Distributions'
);
DECLARE @RecipEntityID UNIQUEIDENTIFIER = (
    SELECT [ID] FROM [${mjSchema}].[Entity] WHERE [Name] = N'MJ_BizApps_Forms: Form Distribution Recipients'
);
DECLARE @RespEntityID UNIQUEIDENTIFIER = (
    SELECT [ID] FROM [${mjSchema}].[Entity] WHERE [Name] = N'MJ_BizApps_Forms: Form Responses'
);

IF @DistEntityID IS NULL OR @RecipEntityID IS NULL OR @RespEntityID IS NULL
    THROW 50000, 'MJ Forms: expected Forms Entity rows (Form Distributions, Form Distribution Recipients, Form Responses) before seeding ResourceType rows.', 1;

IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[ResourceType] WHERE [Name] = N'Form Distributions')
BEGIN
    INSERT INTO [${mjSchema}].[ResourceType] ([ID], [Name], [DisplayName], [Description], [Icon], [EntityID])
    VALUES (
        '61D89B64-6F0A-49F8-B4E7-35A20D19AF3D',
        N'Form Distributions',
        N'Form Distributions',
        N'MJ Forms distribution links scoped to anonymous public magic-link sessions',
        N'fa-solid fa-share-nodes',
        @DistEntityID
    );
END;

IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[ResourceType] WHERE [Name] = N'Form Distribution Recipients')
BEGIN
    INSERT INTO [${mjSchema}].[ResourceType] ([ID], [Name], [DisplayName], [Description], [Icon], [EntityID])
    VALUES (
        '0538E30E-82C2-4E65-8200-9B4EA1D5737A',
        N'Form Distribution Recipients',
        N'Form Distribution Recipients',
        N'MJ Forms invited recipients scoped to personal magic-link sessions',
        N'fa-solid fa-envelope-open-text',
        @RecipEntityID
    );
END;

IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[ResourceType] WHERE [Name] = N'Form Responses')
BEGIN
    INSERT INTO [${mjSchema}].[ResourceType] ([ID], [Name], [DisplayName], [Description], [Icon], [EntityID])
    VALUES (
        '9B96B7E6-1DB7-44F5-9236-7AAA12D9DD82',
        N'Form Responses',
        N'Form Responses',
        N'MJ Forms responses scoped to device-resume magic-link sessions',
        N'fa-solid fa-clipboard-check',
        @RespEntityID
    );
END;

DECLARE @DistResourceTypeID UNIQUEIDENTIFIER = (
    SELECT TOP 1 [ID] FROM [${mjSchema}].[ResourceType] WHERE [EntityID] = @DistEntityID
);
DECLARE @RecipResourceTypeID UNIQUEIDENTIFIER = (
    SELECT TOP 1 [ID] FROM [${mjSchema}].[ResourceType] WHERE [EntityID] = @RecipEntityID
);
DECLARE @RespResourceTypeID UNIQUEIDENTIFIER = (
    SELECT TOP 1 [ID] FROM [${mjSchema}].[ResourceType] WHERE [EntityID] = @RespEntityID
);

IF @DistResourceTypeID IS NULL OR @RecipResourceTypeID IS NULL OR @RespResourceTypeID IS NULL
    THROW 50000, 'MJ Forms: all three Forms ResourceType rows must resolve by EntityID after seeding.', 1;

-- Backfill existing Forms resource-share invites minted before ResourceType rows were seeded.
UPDATE i
SET i.[ResourceTypeID] = @DistResourceTypeID
FROM [${mjSchema}].[MagicLinkInvite] i
INNER JOIN [${flyway:defaultSchema}].[FormDistribution] d
    ON TRY_CONVERT(UNIQUEIDENTIFIER, i.[ResourceID]) = d.[ID]
WHERE i.[Kind] = N'resource-share'
  AND i.[ResourceTypeID] IS NULL;

UPDATE i
SET i.[ResourceTypeID] = @RecipResourceTypeID
FROM [${mjSchema}].[MagicLinkInvite] i
INNER JOIN [${flyway:defaultSchema}].[FormDistributionRecipient] r
    ON TRY_CONVERT(UNIQUEIDENTIFIER, i.[ResourceID]) = r.[ID]
WHERE i.[Kind] = N'resource-share'
  AND i.[ResourceTypeID] IS NULL;

UPDATE i
SET i.[ResourceTypeID] = @RespResourceTypeID
FROM [${mjSchema}].[MagicLinkInvite] i
INNER JOIN [${flyway:defaultSchema}].[FormResponse] resp
    ON TRY_CONVERT(UNIQUEIDENTIFIER, i.[ResourceID]) = resp.[ID]
WHERE i.[Kind] = N'resource-share'
  AND i.[ResourceTypeID] IS NULL;
GO
GO

-- =============================================================================================
-- PART 6 of 6: Recipient Claim Lease And Filter
-- =============================================================================================

-- =============================================================================================
-- MJ Forms v1.1.x — recipient invite claim lease and server-side recipientIds filter
-- =============================================================================================
-- WHY.
--   1. F-027 (concurrent SendInvitations double-mint): `V202612021200`'s `spClaimRecipientsForSend`
--      re-claimed any row with `Status = 'Invited' AND (InviteToken IS NULL OR LastSendError IS NOT NULL)`
--      with no lease. That is the exact state a claim leaves a Pending row in until the caller mints
--      and saves the personal invite outside the claim, so two overlapping `SendInvitations` calls
--      both claimed, minted, and emailed the same recipient — leaving the losing invite live and
--      unrecorded.
--   2. F-032 (recipientIds filter applied after claim): `sendDistributionInvitations` claimed every
--      due recipient on the distribution and only filtered `recipientIds` afterwards, leaving
--      unrequested recipients stamped `Status = 'Invited'` with no token.
--
-- WHAT.
--   * Adds `FormDistributionRecipient.InviteClaimedAt DATETIMEOFFSET NULL` to record when the
--     latest invite send claimed a row.
--   * Replaces `spClaimRecipientsForSend` via `CREATE OR ALTER` with two new optional parameters:
--       - `@LeaseSeconds INT = 600` (10 minutes): the invite branch stamps `InviteClaimedAt = @Now`
--         on claim and only re-claims an `Invited` row with `InviteToken IS NULL` or
--         `LastSendError IS NOT NULL` once `InviteClaimedAt IS NULL` or older than `@LeaseSeconds`;
--         an Invited row whose claim was never released (the send never settled) is re-claimed
--         after the lease too, and its send reuses the recorded InviteToken.
--       - `@RecipientIDs NVARCHAR(MAX) = NULL`: optional JSON array of recipient GUIDs parsed via
--         `OPENJSON` so the claim only touches the requested subset when supplied.
--
-- Static SQL with no dynamic SQL, preserving ownership chaining for EXECUTE-only logins (#338).
-- PostgreSQL: no twin (`migrations-pg/` stops at v0.8.x).
-- =============================================================================================

ALTER TABLE [${flyway:defaultSchema}].[FormDistributionRecipient]
    ADD [InviteClaimedAt] DATETIMEOFFSET NULL;
GO

EXEC sp_addextendedproperty @name = N'MS_Description', @value = N'When the latest invitation send claimed this row; prevents overlapping SendInvitations calls from re-claiming a token-less or failed row until the claim lease expires',
    @level0type = N'SCHEMA', @level0name = N'${flyway:defaultSchema}', @level1type = N'TABLE', @level1name = N'FormDistributionRecipient', @level2type = N'COLUMN', @level2name = N'InviteClaimedAt';
GO

CREATE OR ALTER PROCEDURE [${flyway:defaultSchema}].[spClaimRecipientsForSend]
    @DistributionID UNIQUEIDENTIFIER,
    @Kind NVARCHAR(20),
    @Cutoff DATETIMEOFFSET = NULL,
    @Max INT = 500,
    @LeaseSeconds INT = 600,
    @RecipientIDs NVARCHAR(MAX) = NULL
AS
BEGIN
    SET NOCOUNT ON;
    IF @Kind NOT IN ('invite', 'reminder')
        THROW 50000, 'spClaimRecipientsForSend: @Kind must be ''invite'' or ''reminder''.', 1;
    IF @Max IS NULL OR @Max <= 0
        RETURN;
    IF @LeaseSeconds IS NULL
        SET @LeaseSeconds = 600;
    IF @LeaseSeconds < 0
        THROW 50000, 'spClaimRecipientsForSend: @LeaseSeconds must be non-negative.', 1;

    DECLARE @HasFilter BIT = CASE WHEN @RecipientIDs IS NOT NULL THEN 1 ELSE 0 END;
    DECLARE @filter TABLE ([ID] UNIQUEIDENTIFIER PRIMARY KEY);
    IF @HasFilter = 1
    BEGIN
        IF ISJSON(@RecipientIDs) <> 1
            THROW 50000, 'spClaimRecipientsForSend: @RecipientIDs must be a valid JSON array of GUIDs.', 1;
        INSERT INTO @filter ([ID])
        SELECT DISTINCT TRY_CAST([value] AS UNIQUEIDENTIFIER)
        FROM OPENJSON(@RecipientIDs)
        WHERE TRY_CAST([value] AS UNIQUEIDENTIFIER) IS NOT NULL;
    END;

    DECLARE @Now DATETIMEOFFSET = SYSDATETIMEOFFSET();
    DECLARE @LeaseCutoff DATETIMEOFFSET = DATEADD(SECOND, -@LeaseSeconds, @Now);
    DECLARE @claimed TABLE ([ID] UNIQUEIDENTIFIER);

    WITH due AS (
        SELECT TOP (@Max) r.*
        FROM [${flyway:defaultSchema}].[FormDistributionRecipient] r WITH (UPDLOCK, READPAST, ROWLOCK)
        INNER JOIN [${flyway:defaultSchema}].[FormDistribution] d
            ON d.[ID] = r.[FormDistributionID]
        LEFT JOIN [${flyway:defaultSchema}].[FormResponse] resp
            ON resp.[ID] = r.[FormResponseID]
        WHERE r.[FormDistributionID] = @DistributionID
          AND (@HasFilter = 0 OR EXISTS (SELECT 1 FROM @filter f WHERE f.[ID] = r.[ID]))
          AND (
              (
                  @Kind = 'invite'
                  AND (
                      r.[Status] = 'Pending'
                      OR (
                          r.[Status] = 'Invited'
                          -- InviteClaimedAt IS NOT NULL: a claim the send never released (crash after the
                          -- mint commit) is an unsettled send; re-send it after the lease (F-036).
                          AND (r.[InviteToken] IS NULL OR r.[LastSendError] IS NOT NULL OR r.[InviteClaimedAt] IS NOT NULL)
                          AND (r.[InviteClaimedAt] IS NULL OR r.[InviteClaimedAt] <= @LeaseCutoff)
                      )
                  )
              )
              OR (
                  @Kind = 'reminder'
                  AND r.[Status] IN ('Invited', 'Opened', 'Started')
                  AND (resp.[ID] IS NULL OR resp.[Status] <> 'Complete')
                  AND d.[Status] = 'Active'
                  AND d.[IsActive] = 1
                  AND (d.[OpenAt] IS NULL OR d.[OpenAt] <= @Now)
                  AND (d.[CloseAt] IS NULL OR d.[CloseAt] > @Now)
                  AND (d.[MaxResponses] IS NULL OR d.[ResponseCount] < d.[MaxResponses])
                  AND d.[MaxReminders] > 0
                  AND r.[ReminderCount] < d.[MaxReminders]
                  AND (
                      @Cutoff IS NOT NULL
                      OR (d.[ReminderIntervalDays] IS NOT NULL AND d.[ReminderIntervalDays] > 0)
                  )
                  AND (
                      r.[LastReminderAt] IS NULL
                      OR r.[LastReminderAt] <= ISNULL(@Cutoff, DATEADD(DAY, -d.[ReminderIntervalDays], @Now))
                  )
              )
          )
        ORDER BY r.[ID]
    )
    UPDATE due
    SET [Status] = CASE WHEN @Kind = 'invite' THEN 'Invited' ELSE [Status] END,
        [InvitedAt] = CASE WHEN @Kind = 'invite' THEN ISNULL([InvitedAt], @Now) ELSE [InvitedAt] END,
        [InviteClaimedAt] = CASE WHEN @Kind = 'invite' THEN @Now ELSE [InviteClaimedAt] END,
        [LastReminderAt] = CASE WHEN @Kind = 'reminder' THEN @Now ELSE [LastReminderAt] END,
        [ReminderCount] = CASE WHEN @Kind = 'reminder' THEN [ReminderCount] + 1 ELSE [ReminderCount] END,
        [__mj_UpdatedAt] = @Now
    OUTPUT inserted.[ID]
    INTO @claimed;

    SELECT [ID] FROM @claimed;
END;
GO

GRANT EXECUTE ON [${flyway:defaultSchema}].[spClaimRecipientsForSend] TO [cdp_Developer], [cdp_Integration];
GO


-- =============================================================================================
-- CodeGen output (appended)
-- =============================================================================================
-- `node ../MJ/packages/MJCLI/bin/run.js codegen --skipfiles --skip-commands` against local
-- a workspace database after this file was applied on 2026-11-24. Scoped to FormDistributionRecipient
-- (the one table this migration alters): EntityField row for InviteClaimedAt, base view, and
-- CRUD stored procedures/trigger.
--
-- EDITS to CodeGen's raw output:
--   1. The EntityField INSERT resolves FormDistributionRecipient's EntityID by natural key
--      (BaseTable + SchemaName) with a THROW if missing, rather than embedding the generating
--      database's literal EntityID (.claude/rules/migrations-codegen.md).
-- =============================================================================================
/* SQL text to insert 1 new entity field(s) */

DECLARE @RecipientEntityID UNIQUEIDENTIFIER = (
    SELECT TOP 1 [ID]
    FROM [${mjSchema}].[Entity]
    WHERE [BaseTable] = 'FormDistributionRecipient' AND [SchemaName] = '${flyway:defaultSchema}'
);
IF @RecipientEntityID IS NULL
    THROW 50000, 'V202612021200: no [Entity] row for FormDistributionRecipient in this schema.', 1;

IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = '431132e0-4ef4-4221-a804-f1ea6c456afd' OR (EntityID = @RecipientEntityID AND Name = 'InviteClaimedAt')) BEGIN
   INSERT INTO [${mjSchema}].[EntityField]
   (
      [ID],
      [EntityID],
      [Sequence],
      [Name],
      [DisplayName],
      [Description],
      [Type],
      [Length],
      [Precision],
      [Scale],
      [AllowsNull],
      [DefaultValue],
      [AutoIncrement],
      [AllowUpdateAPI],
      [IsVirtual],
      [IsComputed],
      [RelatedEntityID],
      [RelatedEntityFieldName],
      [IsNameField],
      [IncludeInUserSearchAPI],
      [IncludeRelatedEntityNameFieldInBaseView],
      [DefaultInView],
      [IsPrimaryKey],
      [IsUnique],
      [RelatedEntityDisplayType],
      [__mj_CreatedAt],
      [__mj_UpdatedAt]
   )
   VALUES
   (
      '431132e0-4ef4-4221-a804-f1ea6c456afd',
      @RecipientEntityID, -- Entity: MJ_BizApps_Forms: Form Distribution Recipients
      (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = @RecipientEntityID),
      'InviteClaimedAt',
      'Invite Claimed At',
      'When the latest invitation send claimed this row; prevents overlapping SendInvitations calls from re-claiming a token-less or failed row until the claim lease expires',
      'datetimeoffset',
      10,
      34,
      7,
      1,
      NULL,
      0,
      1,
      0,
      0,
      NULL,
      NULL,
      0,
      0,
      0,
      0,
      0,
      0,
      'Search',
      GETUTCDATE(),
      GETUTCDATE()
   )
END;
GO


/* Base View SQL for MJ_BizApps_Forms: Form Distribution Recipients */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Forms: Form Distribution Recipients
-- Item: vwFormDistributionRecipients
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- BASE VIEW FOR ENTITY:      MJ_BizApps_Forms: Form Distribution Recipients
-----               SCHEMA:      ${flyway:defaultSchema}
-----               BASE TABLE:  FormDistributionRecipient
-----               PRIMARY KEY: ID
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[vwFormDistributionRecipients]', 'V') IS NOT NULL
    DROP VIEW [${flyway:defaultSchema}].[vwFormDistributionRecipients];
GO

CREATE VIEW [${flyway:defaultSchema}].[vwFormDistributionRecipients]
AS
SELECT
    f.*,
    mjBizAppsFormsFormDistribution_FormDistributionID.[Name] AS [FormDistribution],
    mjBizAppsCommonPerson_PersonID.[DisplayName] AS [Person]
FROM
    [${flyway:defaultSchema}].[FormDistributionRecipient] AS f
LEFT OUTER JOIN
    [${flyway:defaultSchema}].[FormDistribution] AS mjBizAppsFormsFormDistribution_FormDistributionID
  ON
    [f].[FormDistributionID] = mjBizAppsFormsFormDistribution_FormDistributionID.[ID]
LEFT OUTER JOIN
    [__mj_BizAppsCommon].[Person] AS mjBizAppsCommonPerson_PersonID
  ON
    [f].[PersonID] = mjBizAppsCommonPerson_PersonID.[ID]
GO
REVOKE SELECT ON [${flyway:defaultSchema}].[vwFormDistributionRecipients] FROM [cdp_Integration]
REVOKE SELECT ON [${flyway:defaultSchema}].[vwFormDistributionRecipients] FROM [cdp_UI]
REVOKE SELECT ON [${flyway:defaultSchema}].[vwFormDistributionRecipients] FROM [cdp_Developer]
GRANT SELECT ON [${flyway:defaultSchema}].[vwFormDistributionRecipients] TO [cdp_UI], [cdp_Developer], [cdp_Integration];

/* Base View Permissions SQL for MJ_BizApps_Forms: Form Distribution Recipients */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Forms: Form Distribution Recipients
-- Item: Permissions for vwFormDistributionRecipients
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

REVOKE SELECT ON [${flyway:defaultSchema}].[vwFormDistributionRecipients] FROM [cdp_Integration]
REVOKE SELECT ON [${flyway:defaultSchema}].[vwFormDistributionRecipients] FROM [cdp_UI]
REVOKE SELECT ON [${flyway:defaultSchema}].[vwFormDistributionRecipients] FROM [cdp_Developer]
GRANT SELECT ON [${flyway:defaultSchema}].[vwFormDistributionRecipients] TO [cdp_UI], [cdp_Developer], [cdp_Integration];

/* spCreate SQL for MJ_BizApps_Forms: Form Distribution Recipients */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Forms: Form Distribution Recipients
-- Item: spCreateFormDistributionRecipient
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- CREATE PROCEDURE FOR FormDistributionRecipient
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[spCreateFormDistributionRecipient]', 'P') IS NOT NULL
    DROP PROCEDURE [${flyway:defaultSchema}].[spCreateFormDistributionRecipient];
GO

CREATE PROCEDURE [${flyway:defaultSchema}].[spCreateFormDistributionRecipient]
    @ID uniqueidentifier = NULL,
    @FormDistributionID uniqueidentifier,
    @PersonID_Clear bit = 0,
    @PersonID uniqueidentifier = NULL,
    @Email nvarchar(320),
    @Name_Clear bit = 0,
    @Name nvarchar(300) = NULL,
    @ExternalKey_Clear bit = 0,
    @ExternalKey nvarchar(200) = NULL,
    @Status nvarchar(20) = NULL,
    @MagicLinkInviteID_Clear bit = 0,
    @MagicLinkInviteID uniqueidentifier = NULL,
    @InviteToken_Clear bit = 0,
    @InviteToken nvarchar(200) = NULL,
    @FormResponseID_Clear bit = 0,
    @FormResponseID uniqueidentifier = NULL,
    @InvitedAt_Clear bit = 0,
    @InvitedAt datetimeoffset = NULL,
    @OpenedAt_Clear bit = 0,
    @OpenedAt datetimeoffset = NULL,
    @StartedAt_Clear bit = 0,
    @StartedAt datetimeoffset = NULL,
    @SubmittedAt_Clear bit = 0,
    @SubmittedAt datetimeoffset = NULL,
    @LastReminderAt_Clear bit = 0,
    @LastReminderAt datetimeoffset = NULL,
    @ReminderCount int = NULL,
    @LastSendError_Clear bit = 0,
    @LastSendError nvarchar(MAX) = NULL,
    @InviteClaimedAt_Clear bit = 0,
    @InviteClaimedAt datetimeoffset = NULL
AS
BEGIN
    SET NOCOUNT ON;
    DECLARE @InsertedRow TABLE ([ID] UNIQUEIDENTIFIER)

    IF @ID IS NOT NULL
    BEGIN
        -- User provided a value, use it
        INSERT INTO [${flyway:defaultSchema}].[FormDistributionRecipient]
            (
                [ID],
                [FormDistributionID],
                [PersonID],
                [Email],
                [Name],
                [ExternalKey],
                [Status],
                [MagicLinkInviteID],
                [InviteToken],
                [FormResponseID],
                [InvitedAt],
                [OpenedAt],
                [StartedAt],
                [SubmittedAt],
                [LastReminderAt],
                [ReminderCount],
                [LastSendError],
                [InviteClaimedAt]
            )
        OUTPUT INSERTED.[ID] INTO @InsertedRow
        VALUES
            (
                @ID,
                @FormDistributionID,
                CASE WHEN @PersonID_Clear = 1 THEN NULL ELSE ISNULL(@PersonID, NULL) END,
                @Email,
                CASE WHEN @Name_Clear = 1 THEN NULL ELSE ISNULL(@Name, NULL) END,
                CASE WHEN @ExternalKey_Clear = 1 THEN NULL ELSE ISNULL(@ExternalKey, NULL) END,
                ISNULL(@Status, 'Pending'),
                CASE WHEN @MagicLinkInviteID_Clear = 1 THEN NULL ELSE ISNULL(@MagicLinkInviteID, NULL) END,
                CASE WHEN @InviteToken_Clear = 1 THEN NULL ELSE ISNULL(@InviteToken, NULL) END,
                CASE WHEN @FormResponseID_Clear = 1 THEN NULL ELSE ISNULL(@FormResponseID, NULL) END,
                CASE WHEN @InvitedAt_Clear = 1 THEN NULL ELSE ISNULL(@InvitedAt, NULL) END,
                CASE WHEN @OpenedAt_Clear = 1 THEN NULL ELSE ISNULL(@OpenedAt, NULL) END,
                CASE WHEN @StartedAt_Clear = 1 THEN NULL ELSE ISNULL(@StartedAt, NULL) END,
                CASE WHEN @SubmittedAt_Clear = 1 THEN NULL ELSE ISNULL(@SubmittedAt, NULL) END,
                CASE WHEN @LastReminderAt_Clear = 1 THEN NULL ELSE ISNULL(@LastReminderAt, NULL) END,
                ISNULL(@ReminderCount, 0),
                CASE WHEN @LastSendError_Clear = 1 THEN NULL ELSE ISNULL(@LastSendError, NULL) END,
                CASE WHEN @InviteClaimedAt_Clear = 1 THEN NULL ELSE ISNULL(@InviteClaimedAt, NULL) END
            )
    END
    ELSE
    BEGIN
        -- No value provided, let database use its default (e.g., NEWSEQUENTIALID())
        INSERT INTO [${flyway:defaultSchema}].[FormDistributionRecipient]
            (
                [FormDistributionID],
                [PersonID],
                [Email],
                [Name],
                [ExternalKey],
                [Status],
                [MagicLinkInviteID],
                [InviteToken],
                [FormResponseID],
                [InvitedAt],
                [OpenedAt],
                [StartedAt],
                [SubmittedAt],
                [LastReminderAt],
                [ReminderCount],
                [LastSendError],
                [InviteClaimedAt]
            )
        OUTPUT INSERTED.[ID] INTO @InsertedRow
        VALUES
            (
                @FormDistributionID,
                CASE WHEN @PersonID_Clear = 1 THEN NULL ELSE ISNULL(@PersonID, NULL) END,
                @Email,
                CASE WHEN @Name_Clear = 1 THEN NULL ELSE ISNULL(@Name, NULL) END,
                CASE WHEN @ExternalKey_Clear = 1 THEN NULL ELSE ISNULL(@ExternalKey, NULL) END,
                ISNULL(@Status, 'Pending'),
                CASE WHEN @MagicLinkInviteID_Clear = 1 THEN NULL ELSE ISNULL(@MagicLinkInviteID, NULL) END,
                CASE WHEN @InviteToken_Clear = 1 THEN NULL ELSE ISNULL(@InviteToken, NULL) END,
                CASE WHEN @FormResponseID_Clear = 1 THEN NULL ELSE ISNULL(@FormResponseID, NULL) END,
                CASE WHEN @InvitedAt_Clear = 1 THEN NULL ELSE ISNULL(@InvitedAt, NULL) END,
                CASE WHEN @OpenedAt_Clear = 1 THEN NULL ELSE ISNULL(@OpenedAt, NULL) END,
                CASE WHEN @StartedAt_Clear = 1 THEN NULL ELSE ISNULL(@StartedAt, NULL) END,
                CASE WHEN @SubmittedAt_Clear = 1 THEN NULL ELSE ISNULL(@SubmittedAt, NULL) END,
                CASE WHEN @LastReminderAt_Clear = 1 THEN NULL ELSE ISNULL(@LastReminderAt, NULL) END,
                ISNULL(@ReminderCount, 0),
                CASE WHEN @LastSendError_Clear = 1 THEN NULL ELSE ISNULL(@LastSendError, NULL) END,
                CASE WHEN @InviteClaimedAt_Clear = 1 THEN NULL ELSE ISNULL(@InviteClaimedAt, NULL) END
            )
    END
    -- return the new record from the base view, which might have some calculated fields
    SELECT * FROM [${flyway:defaultSchema}].[vwFormDistributionRecipients] WHERE [ID] = (SELECT [ID] FROM @InsertedRow)
END
GO
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spCreateFormDistributionRecipient] FROM [cdp_Integration]
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spCreateFormDistributionRecipient] FROM [cdp_Developer]
GRANT EXECUTE ON [${flyway:defaultSchema}].[spCreateFormDistributionRecipient] TO [cdp_Developer], [cdp_Integration];

/* spCreate Permissions for MJ_BizApps_Forms: Form Distribution Recipients */

REVOKE EXECUTE ON [${flyway:defaultSchema}].[spCreateFormDistributionRecipient] FROM [cdp_Integration]
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spCreateFormDistributionRecipient] FROM [cdp_Developer]
GRANT EXECUTE ON [${flyway:defaultSchema}].[spCreateFormDistributionRecipient] TO [cdp_Developer], [cdp_Integration];

/* spUpdate SQL for MJ_BizApps_Forms: Form Distribution Recipients */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Forms: Form Distribution Recipients
-- Item: spUpdateFormDistributionRecipient
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- UPDATE PROCEDURE FOR FormDistributionRecipient
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[spUpdateFormDistributionRecipient]', 'P') IS NOT NULL
    DROP PROCEDURE [${flyway:defaultSchema}].[spUpdateFormDistributionRecipient];
GO

CREATE PROCEDURE [${flyway:defaultSchema}].[spUpdateFormDistributionRecipient]
    @ID uniqueidentifier,
    @FormDistributionID uniqueidentifier = NULL,
    @PersonID_Clear bit = 0,
    @PersonID uniqueidentifier = NULL,
    @Email nvarchar(320) = NULL,
    @Name_Clear bit = 0,
    @Name nvarchar(300) = NULL,
    @ExternalKey_Clear bit = 0,
    @ExternalKey nvarchar(200) = NULL,
    @Status nvarchar(20) = NULL,
    @MagicLinkInviteID_Clear bit = 0,
    @MagicLinkInviteID uniqueidentifier = NULL,
    @InviteToken_Clear bit = 0,
    @InviteToken nvarchar(200) = NULL,
    @FormResponseID_Clear bit = 0,
    @FormResponseID uniqueidentifier = NULL,
    @InvitedAt_Clear bit = 0,
    @InvitedAt datetimeoffset = NULL,
    @OpenedAt_Clear bit = 0,
    @OpenedAt datetimeoffset = NULL,
    @StartedAt_Clear bit = 0,
    @StartedAt datetimeoffset = NULL,
    @SubmittedAt_Clear bit = 0,
    @SubmittedAt datetimeoffset = NULL,
    @LastReminderAt_Clear bit = 0,
    @LastReminderAt datetimeoffset = NULL,
    @ReminderCount int = NULL,
    @LastSendError_Clear bit = 0,
    @LastSendError nvarchar(MAX) = NULL,
    @InviteClaimedAt_Clear bit = 0,
    @InviteClaimedAt datetimeoffset = NULL
AS
BEGIN
    SET NOCOUNT ON;
    UPDATE
        [${flyway:defaultSchema}].[FormDistributionRecipient]
    SET
        [FormDistributionID] = ISNULL(@FormDistributionID, [FormDistributionID]),
        [PersonID] = CASE WHEN @PersonID_Clear = 1 THEN NULL ELSE ISNULL(@PersonID, [PersonID]) END,
        [Email] = ISNULL(@Email, [Email]),
        [Name] = CASE WHEN @Name_Clear = 1 THEN NULL ELSE ISNULL(@Name, [Name]) END,
        [ExternalKey] = CASE WHEN @ExternalKey_Clear = 1 THEN NULL ELSE ISNULL(@ExternalKey, [ExternalKey]) END,
        [Status] = ISNULL(@Status, [Status]),
        [MagicLinkInviteID] = CASE WHEN @MagicLinkInviteID_Clear = 1 THEN NULL ELSE ISNULL(@MagicLinkInviteID, [MagicLinkInviteID]) END,
        [InviteToken] = CASE WHEN @InviteToken_Clear = 1 THEN NULL ELSE ISNULL(@InviteToken, [InviteToken]) END,
        [FormResponseID] = CASE WHEN @FormResponseID_Clear = 1 THEN NULL ELSE ISNULL(@FormResponseID, [FormResponseID]) END,
        [InvitedAt] = CASE WHEN @InvitedAt_Clear = 1 THEN NULL ELSE ISNULL(@InvitedAt, [InvitedAt]) END,
        [OpenedAt] = CASE WHEN @OpenedAt_Clear = 1 THEN NULL ELSE ISNULL(@OpenedAt, [OpenedAt]) END,
        [StartedAt] = CASE WHEN @StartedAt_Clear = 1 THEN NULL ELSE ISNULL(@StartedAt, [StartedAt]) END,
        [SubmittedAt] = CASE WHEN @SubmittedAt_Clear = 1 THEN NULL ELSE ISNULL(@SubmittedAt, [SubmittedAt]) END,
        [LastReminderAt] = CASE WHEN @LastReminderAt_Clear = 1 THEN NULL ELSE ISNULL(@LastReminderAt, [LastReminderAt]) END,
        [ReminderCount] = ISNULL(@ReminderCount, [ReminderCount]),
        [LastSendError] = CASE WHEN @LastSendError_Clear = 1 THEN NULL ELSE ISNULL(@LastSendError, [LastSendError]) END,
        [InviteClaimedAt] = CASE WHEN @InviteClaimedAt_Clear = 1 THEN NULL ELSE ISNULL(@InviteClaimedAt, [InviteClaimedAt]) END,
        [__mj_UpdatedAt] = GETUTCDATE()
    WHERE
        [ID] = @ID

    -- Check if the update was successful
    IF @@ROWCOUNT = 0
        -- Nothing was updated, return no rows, but column structure from base view intact, semantically correct this way.
        SELECT TOP 0 * FROM [${flyway:defaultSchema}].[vwFormDistributionRecipients] WHERE 1=0
    ELSE
        -- Return the updated record so the caller can see the updated values and any calculated fields
        SELECT
                                        *
                                    FROM
                                        [${flyway:defaultSchema}].[vwFormDistributionRecipients]
                                    WHERE
                                        [ID] = @ID
                                    
END
GO

REVOKE EXECUTE ON [${flyway:defaultSchema}].[spUpdateFormDistributionRecipient] FROM [cdp_Developer]
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spUpdateFormDistributionRecipient] FROM [cdp_Integration]
GRANT EXECUTE ON [${flyway:defaultSchema}].[spUpdateFormDistributionRecipient] TO [cdp_Developer], [cdp_Integration]
GO

------------------------------------------------------------
----- TRIGGER FOR __mj_UpdatedAt field for the FormDistributionRecipient table
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[trgUpdateFormDistributionRecipient]', 'TR') IS NOT NULL
    DROP TRIGGER [${flyway:defaultSchema}].[trgUpdateFormDistributionRecipient];
GO
CREATE TRIGGER [${flyway:defaultSchema}].trgUpdateFormDistributionRecipient
ON [${flyway:defaultSchema}].[FormDistributionRecipient]
AFTER UPDATE
AS
BEGIN
    SET NOCOUNT ON;
    IF NOT UPDATE([__mj_UpdatedAt])
    BEGIN
        UPDATE
            [${flyway:defaultSchema}].[FormDistributionRecipient]
        SET
            __mj_UpdatedAt = GETUTCDATE()
        FROM
            [${flyway:defaultSchema}].[FormDistributionRecipient] AS _organicTable
        INNER JOIN
            INSERTED AS I ON
            _organicTable.[ID] = I.[ID];
    END
END;
GO

/* spUpdate Permissions for MJ_BizApps_Forms: Form Distribution Recipients */

REVOKE EXECUTE ON [${flyway:defaultSchema}].[spUpdateFormDistributionRecipient] FROM [cdp_Developer]
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spUpdateFormDistributionRecipient] FROM [cdp_Integration]
GRANT EXECUTE ON [${flyway:defaultSchema}].[spUpdateFormDistributionRecipient] TO [cdp_Developer], [cdp_Integration];

/* spDelete SQL for MJ_BizApps_Forms: Form Distribution Recipients */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Forms: Form Distribution Recipients
-- Item: spDeleteFormDistributionRecipient
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- DELETE PROCEDURE FOR FormDistributionRecipient
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[spDeleteFormDistributionRecipient]', 'P') IS NOT NULL
    DROP PROCEDURE [${flyway:defaultSchema}].[spDeleteFormDistributionRecipient];
GO

CREATE PROCEDURE [${flyway:defaultSchema}].[spDeleteFormDistributionRecipient]
    @ID uniqueidentifier
AS
BEGIN
    SET NOCOUNT ON;

    DELETE FROM
        [${flyway:defaultSchema}].[FormDistributionRecipient]
    WHERE
        [ID] = @ID


    -- Check if the delete was successful
    IF @@ROWCOUNT = 0
        SELECT NULL AS [ID] -- Return NULL for all primary key fields to indicate no record was deleted
    ELSE
        SELECT @ID AS [ID] -- Return the primary key values to indicate we successfully deleted the record
END
GO
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spDeleteFormDistributionRecipient] FROM [cdp_Developer]
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spDeleteFormDistributionRecipient] FROM [cdp_Integration]
GRANT EXECUTE ON [${flyway:defaultSchema}].[spDeleteFormDistributionRecipient] TO [cdp_Developer], [cdp_Integration];

/* spDelete Permissions for MJ_BizApps_Forms: Form Distribution Recipients */

REVOKE EXECUTE ON [${flyway:defaultSchema}].[spDeleteFormDistributionRecipient] FROM [cdp_Developer]
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spDeleteFormDistributionRecipient] FROM [cdp_Integration]
GRANT EXECUTE ON [${flyway:defaultSchema}].[spDeleteFormDistributionRecipient] TO [cdp_Developer], [cdp_Integration];
GO
