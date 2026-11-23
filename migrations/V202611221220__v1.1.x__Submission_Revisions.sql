-- =============================================================================================
-- MJ Forms v1.1.x — a submitted response can be edited while its distribution is open
-- =============================================================================================
-- WHY. An identified respondent (a personal link, or the browser that submitted) may change a
-- submitted response until the distribution closes (exec-comp plan Task A4). The response stays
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
--     LLM-generated validator (see V202611221200's header). The engine is the only writer.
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
-- (MJ core, bizapps-common and bizapps-tasks heads, Forms through V202611221210, all from shipped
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
IF @FieldEventEntityID IS NULL THROW 50000, 'V202611221220: no [Entity] row for FormAutomationEvent in this schema.', 1;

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
IF @EventEntityID IS NULL THROW 50000, 'V202611221220: no [Entity] row for FormAutomationEvent in this schema.', 1;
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

