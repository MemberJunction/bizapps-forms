-- =============================================================================
-- BizApps Forms v7.0.x -- Register TargetRecordUUID EntityField & Refresh View
-- =============================================================================
-- V202612081500 added the persisted computed column TargetRecordUUID to
-- FormEntityBindingRecord and refreshed vwFormEntityBindingRecords so Native
-- RLS predicates rewritten onto the base view can reference TargetRecordUUID.
--
-- GenericDatabaseProvider.Load reads `SELECT *` from the base view and passes
-- every column to BaseEntity.SetMany(data, false), which throws if any column
-- lacks an EntityField metadata row.
--
-- This migration:
--   1. Refreshes vwFormEntityBindingRecords idempotently (covers databases
--      upgrading from `next` where V202612081500 already ran without
--      sp_refreshview).
--   2. Registers the read-only, computed EntityField row for TargetRecordUUID
--      on 'MJ_BizApps_Forms: Form Entity Binding Records'.
--
-- Idempotent and safe to run on fresh installs and all upgrade paths.
-- =============================================================================

IF OBJECT_ID(N'[${flyway:defaultSchema}].[vwFormEntityBindingRecords]', N'V') IS NOT NULL
    EXEC sys.sp_refreshview N'[${flyway:defaultSchema}].[vwFormEntityBindingRecords]';
GO

-- CodeGen output (appended)
-- Register TargetRecordUUID EntityField on MJ_BizApps_Forms: Form Entity Binding Records
IF NOT EXISTS (
    SELECT 1
    FROM [${mjSchema}].[EntityField] ef
    INNER JOIN [${mjSchema}].[Entity] e ON e.[ID] = ef.[EntityID]
    WHERE e.[Name] = N'MJ_BizApps_Forms: Form Entity Binding Records'
      AND ef.[Name] = N'TargetRecordUUID'
)
BEGIN
    INSERT INTO [${mjSchema}].[EntityField] (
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
        [AllowUpdateInView],
        [IsVirtual],
        [IsComputed],
        [IsNameField],
        [IncludeInUserSearchAPI],
        [IncludeRelatedEntityNameFieldInBaseView],
        [IncludeInGeneratedForm],
        [DefaultInView],
        [IsPrimaryKey],
        [IsUnique],
        [RelatedEntityDisplayType],
        [AutoUpdateDescription],
        [AutoUpdateDisplayName],
        [AutoUpdateIncludeInUserSearchAPI]
    )
    SELECT
        'A7F2D914-3B6E-4C81-9E52-6D1A8F4B3C7E',
        e.[ID],
        ISNULL((SELECT MAX(ef.[Sequence]) FROM [${mjSchema}].[EntityField] ef WHERE ef.[EntityID] = e.[ID]), 0) + 1,
        N'TargetRecordUUID',
        N'Target Record UUID',
        N'Persisted computed UUID extracted from TargetRecordID for indexed RecordAccessGrant RLS lookups.',
        N'uniqueidentifier',
        16,
        0,
        0,
        1,
        NULL,
        0,
        0,
        0,
        0,
        1,
        0,
        0,
        0,
        0,
        0,
        0,
        0,
        N'Search',
        1,
        1,
        1
    FROM [${mjSchema}].[Entity] e
    WHERE e.[Name] = N'MJ_BizApps_Forms: Form Entity Binding Records';
END;
GO
