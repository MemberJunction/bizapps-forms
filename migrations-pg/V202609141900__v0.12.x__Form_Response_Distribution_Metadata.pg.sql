-- =============================================================================================
-- MJ Forms v0.12.x — the three metadata artifacts a migrations-only host still lacks around
-- FormResponse.FormDistributionID (#201)
-- =============================================================================================

SET standard_conforming_strings = on;

-- ── 1. The relationship ───────────────────────────────────────────────────────────────────────
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM "${mjSchema}"."EntityRelationship"
         WHERE "EntityID"               = '1FC60BDA-25B8-473B-ACE5-1238670D3535'
           AND "RelatedEntityID"        = '63600739-7165-4BDC-B7D7-19A1B1951DFA'
           AND "RelatedEntityJoinField" = 'FormDistributionID'
    ) THEN
        INSERT INTO "${mjSchema}"."EntityRelationship"
            ("ID", "EntityID", "RelatedEntityID", "RelatedEntityJoinField", "Type",
             "BundleInAPI", "DisplayInForm", "Sequence", "__mj_CreatedAt", "__mj_UpdatedAt")
        VALUES
            ('77148474-53ab-46c1-b485-d2b5e73ba039',
             '1FC60BDA-25B8-473B-ACE5-1238670D3535',
             '63600739-7165-4BDC-B7D7-19A1B1951DFA',
             'FormDistributionID',
             'One To Many',
             TRUE,
             TRUE,
             (SELECT COALESCE(MAX("Sequence"), 0) + 1 FROM "${mjSchema}"."EntityRelationship"
               WHERE "EntityID" = '1FC60BDA-25B8-473B-ACE5-1238670D3535'),
             NOW(), NOW());
    END IF;
END $$;

-- ── 2. The related-entity name-field map ──────────────────────────────────────────────────────
DO $$
DECLARE
    v_field_id UUID;
BEGIN
    SELECT ef."ID" INTO v_field_id
      FROM "${mjSchema}"."EntityField" ef
     WHERE ef."EntityID" = '63600739-7165-4BDC-B7D7-19A1B1951DFA'
       AND ef."Name"     = 'FormDistributionID';

    IF v_field_id IS NULL THEN
        RAISE EXCEPTION '#201: no EntityField row for MJ_BizApps_Forms: Form Responses.FormDistributionID. V202609121200 must have applied before this migration.';
    END IF;

    PERFORM "${mjSchema}"."spUpdateEntityFieldRelatedEntityNameFieldMap"(v_field_id, 'FormDistribution');
END $$;

-- ── 3. The curated categories ─────────────────────────────────────────────────────────────────
UPDATE "${mjSchema}"."EntityField"
   SET "Category" = 'Access and Limits'
 WHERE "EntityID" = '1FC60BDA-25B8-473B-ACE5-1238670D3535'
   AND "Name" IN ('AllowDeviceResume', 'AllowedOrigins')
   AND "Category" IS NULL;

UPDATE "${mjSchema}"."EntityField"
   SET "Category" = 'Form & Status'
 WHERE "EntityID" = '63600739-7165-4BDC-B7D7-19A1B1951DFA'
   AND "Name" IN ('FormDistributionID', 'FormDistribution')
   AND "Category" IS NULL;
