-- =============================================================================================
-- MJ Forms v1.1.x — recipient invite claim lease and server-side recipientIds filter
-- =============================================================================================
-- WHY.
--   1. F-027 (concurrent SendInvitations double-mint): `V202611221230`'s `spClaimRecipientsForSend`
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
-- AGRiP_Forms after this file was applied on 2026-11-24. Scoped to FormDistributionRecipient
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
    THROW 50000, 'V202611240100: no [Entity] row for FormDistributionRecipient in this schema.', 1;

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

