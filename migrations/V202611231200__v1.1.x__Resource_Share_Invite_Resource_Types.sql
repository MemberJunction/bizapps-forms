-- =============================================================================================
-- MJ Forms v1.1.x — register the two Resource Types Forms' magic-link invites are scoped to,
-- and repair the invites minted without one
-- =============================================================================================
-- WHAT WAS WRONG. Every anonymous public link (`GET /f/:slug`) and every anonymous draft-resume
-- link (`POST /f/:slug/resume`) redeems a `resource-share` / `anonymous` row in
-- `${mjSchema}.MagicLinkInvite`. Forms mints those rows itself (`MagicLinkInviteMinter`, in
-- forms-server), scoped to one `FormDistribution` (public link) or one `FormResponse` (resume).
-- The minter looked up a `${mjSchema}.ResourceType` row by `EntityID`, and treated a miss as
-- "best effort" — writing `ResourceTypeID = NULL`. No Forms migration ever created such a row, so
-- EVERY invite Forms minted carried a NULL ResourceTypeID.
--
-- That was inert until MJ fixed its resource-share contract (MJ 6.3, commit 37685d4):
-- `MagicLinkService.ValidateInviteShape` now requires both ResourceTypeID and ResourceID on a
-- resource-share invite, and `RedeemInvite` fails CLOSED when the type does not resolve to a named
-- ResourceType — "Invite resource metadata is incomplete." So on an MJ 6.3 host every Forms public
-- link and every resume link stopped redeeming.
--
-- WHAT THIS FILE DOES, in order:
--   1. Registers one ResourceType per scoped entity (guarded INSERT, hardcoded IDs). From now on
--      the minter resolves them and REFUSES to mint when it cannot (forms-server, same change).
--   2. Backfills `ResourceTypeID` on existing resource-share invites whose `ResourceID` is a Form
--      Distribution or a Form Response, so links already handed out start redeeming again without
--      re-issuing them (a re-issue would change every published URL).
--   3. Asserts both postconditions.
--
-- WHY A MIGRATION AS WELL AS THE METADATA RECORDS. `metadata/resource-types/` declares both rows
-- and stays their source of truth, per the normal loop. But the release's consolidated
-- Metadata_Sync is generated later and sorts AFTER this file, and step 2 needs the rows to exist at
-- THIS point in the chain — a backfill that ran before its target rows existed would match nothing
-- and report success. Shipping the rows here, under the same IDs and with the same field values as
-- `metadata/`, makes the release push a no-op for them (and `npm run check:release-seed` finds
-- their IDs here). Same split as V202608201400 and V202609131200: metadata is the authority, the
-- migration is the vehicle for hosts that already exist.
--
-- ENTITY IDS ARE RESOLVED BY NATURAL KEY (BaseTable + SchemaName), never by a literal: the Entity
-- id is whatever the host's CodeGen run assigned — the lesson of #155.
--
-- ADOPTION. If a host already holds a ResourceType for one of these entities (an operator created
-- one by hand), it is adopted rather than duplicated: the INSERT is guarded on EntityID, and the
-- backfill uses whichever row is registered for the entity, preferring ours. The minter resolves by
-- EntityID too, so both agree.
--
-- IDEMPOTENT. Guarded INSERTs, and an UPDATE that only touches NULLs. Re-running changes nothing.
-- =============================================================================================

-- ── Preconditions: both entities are registered ───────────────────────────────────────────────
IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[Entity]
               WHERE [BaseTable] = N'FormDistribution' AND [SchemaName] = N'${flyway:defaultSchema}')
    THROW 51160, 'MJ Forms: no Entity row for ${flyway:defaultSchema}.FormDistribution — the Forms schema migrations have not run on this database.', 1;

IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[Entity]
               WHERE [BaseTable] = N'FormResponse' AND [SchemaName] = N'${flyway:defaultSchema}')
    THROW 51161, 'MJ Forms: no Entity row for ${flyway:defaultSchema}.FormResponse — the Forms schema migrations have not run on this database.', 1;
GO

-- ── 1. The two Resource Types ─────────────────────────────────────────────────────────────────
-- Field values are byte-for-byte those in metadata/resource-types/.forms-resource-types.json.
-- `Name` is the entity name: ResourceType.Name is UNIQUE across every installed app, and the
-- entity name is the one string no sibling app can already be using. `DriverClass` and
-- `CategoryEntityID` are NULL: these types exist to scope magic-link invites, not to drive an
-- Explorer resource component (MJ's own `Projects` type has the same shape).
DECLARE @DistributionEntityID UNIQUEIDENTIFIER =
    (SELECT TOP 1 [ID] FROM [${mjSchema}].[Entity]
      WHERE [BaseTable] = N'FormDistribution' AND [SchemaName] = N'${flyway:defaultSchema}');
DECLARE @ResponseEntityID UNIQUEIDENTIFIER =
    (SELECT TOP 1 [ID] FROM [${mjSchema}].[Entity]
      WHERE [BaseTable] = N'FormResponse' AND [SchemaName] = N'${flyway:defaultSchema}');

IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[ResourceType]
               WHERE [ID] = '2FF92271-9CDD-44EC-AB7C-EB30DB1BC6BC' OR [EntityID] = @DistributionEntityID)
    INSERT INTO [${mjSchema}].[ResourceType]
        ([ID], [Name], [DisplayName], [Description], [Icon], [EntityID], [CategoryEntityID], [DriverClass])
    VALUES
        ('2FF92271-9CDD-44EC-AB7C-EB30DB1BC6BC',
         N'MJ_BizApps_Forms: Form Distributions',
         N'Form Links',
         N'A MJ Forms distribution (public link, embed or direct link). The resource an anonymous public-link magic-link invite is scoped to: redeeming it grants a session for that one distribution.',
         N'fa-solid fa-link',
         @DistributionEntityID,
         NULL,
         NULL);

IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[ResourceType]
               WHERE [ID] = 'D92D0E40-C616-414D-A7DE-7DA1E9558AC8' OR [EntityID] = @ResponseEntityID)
    INSERT INTO [${mjSchema}].[ResourceType]
        ([ID], [Name], [DisplayName], [Description], [Icon], [EntityID], [CategoryEntityID], [DriverClass])
    VALUES
        ('D92D0E40-C616-414D-A7DE-7DA1E9558AC8',
         N'MJ_BizApps_Forms: Form Responses',
         N'Form Responses',
         N'A single MJ Forms response. The resource an anonymous resume-a-draft magic-link invite is scoped to: redeeming it grants a session that can read and continue that one response.',
         N'fa-solid fa-inbox',
         @ResponseEntityID,
         NULL,
         NULL);
GO

-- ── 2. Backfill the invites already minted without a type ─────────────────────────────────────
-- Only `resource-share` rows with a NULL type, and only where `ResourceID` (NVARCHAR) names a row
-- that actually exists in the matching Forms table — an invite of another app's that happens to
-- carry a NULL type is not ours to classify. TRY_CONVERT, because `ResourceID` is free text and a
-- non-GUID value from another app must be a non-match, not a conversion error that halts the chain.
-- Status is not filtered: a Revoked or Expired row gains a correct type and stays unredeemable.
DECLARE @DistributionTypeID UNIQUEIDENTIFIER =
    (SELECT TOP 1 rt.[ID]
       FROM [${mjSchema}].[ResourceType] rt
       JOIN [${mjSchema}].[Entity] e ON e.[ID] = rt.[EntityID]
      WHERE e.[BaseTable] = N'FormDistribution' AND e.[SchemaName] = N'${flyway:defaultSchema}'
      ORDER BY CASE WHEN rt.[ID] = '2FF92271-9CDD-44EC-AB7C-EB30DB1BC6BC' THEN 0 ELSE 1 END, rt.[Name]);
DECLARE @ResponseTypeID UNIQUEIDENTIFIER =
    (SELECT TOP 1 rt.[ID]
       FROM [${mjSchema}].[ResourceType] rt
       JOIN [${mjSchema}].[Entity] e ON e.[ID] = rt.[EntityID]
      WHERE e.[BaseTable] = N'FormResponse' AND e.[SchemaName] = N'${flyway:defaultSchema}'
      ORDER BY CASE WHEN rt.[ID] = 'D92D0E40-C616-414D-A7DE-7DA1E9558AC8' THEN 0 ELSE 1 END, rt.[Name]);

IF @DistributionTypeID IS NULL OR @ResponseTypeID IS NULL
    THROW 51162, 'MJ Forms: a Resource Type for Form Distributions or Form Responses is missing after step 1 — refusing to backfill against nothing.', 1;

UPDATE i
   SET i.[ResourceTypeID] = @DistributionTypeID
  FROM [${mjSchema}].[MagicLinkInvite] i
  JOIN [${flyway:defaultSchema}].[FormDistribution] d
    ON d.[ID] = TRY_CONVERT(UNIQUEIDENTIFIER, i.[ResourceID])
 WHERE i.[Kind] = N'resource-share'
   AND i.[ResourceTypeID] IS NULL;

UPDATE i
   SET i.[ResourceTypeID] = @ResponseTypeID
  FROM [${mjSchema}].[MagicLinkInvite] i
  JOIN [${flyway:defaultSchema}].[FormResponse] r
    ON r.[ID] = TRY_CONVERT(UNIQUEIDENTIFIER, i.[ResourceID])
 WHERE i.[Kind] = N'resource-share'
   AND i.[ResourceTypeID] IS NULL;
GO

-- ── 3. Postconditions ─────────────────────────────────────────────────────────────────────────
-- Asserted rather than assumed: a backfill whose WHERE silently matched nothing would leave every
-- link dead while this file reported success.
IF EXISTS (
    SELECT 1
      FROM [${mjSchema}].[MagicLinkInvite] i
     WHERE i.[Kind] = N'resource-share'
       AND i.[ResourceTypeID] IS NULL
       AND (EXISTS (SELECT 1 FROM [${flyway:defaultSchema}].[FormDistribution] d
                     WHERE d.[ID] = TRY_CONVERT(UNIQUEIDENTIFIER, i.[ResourceID]))
         OR EXISTS (SELECT 1 FROM [${flyway:defaultSchema}].[FormResponse] r
                     WHERE r.[ID] = TRY_CONVERT(UNIQUEIDENTIFIER, i.[ResourceID]))))
    THROW 51163, 'MJ Forms: resource-share invites scoped to a Form Distribution or Form Response still have no ResourceTypeID. MJ refuses to redeem them.', 1;

IF EXISTS (
    SELECT 1
      FROM [${mjSchema}].[MagicLinkInvite] i
      JOIN [${flyway:defaultSchema}].[FormDistribution] d
        ON d.[ID] = TRY_CONVERT(UNIQUEIDENTIFIER, i.[ResourceID])
      JOIN [${mjSchema}].[ResourceType] rt ON rt.[ID] = i.[ResourceTypeID]
      JOIN [${mjSchema}].[Entity] e ON e.[ID] = rt.[EntityID]
     WHERE i.[Kind] = N'resource-share'
       AND NOT (e.[BaseTable] = N'FormDistribution' AND e.[SchemaName] = N'${flyway:defaultSchema}'))
    THROW 51164, 'MJ Forms: a resource-share invite scoped to a Form Distribution carries a Resource Type for a different entity.', 1;
GO
