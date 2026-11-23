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
