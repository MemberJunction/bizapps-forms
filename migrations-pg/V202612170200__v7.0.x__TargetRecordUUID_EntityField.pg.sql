-- =============================================================================
-- BizApps Forms v7.0.x -- Register TargetRecordUUID EntityField & Shorten
-- Generated Column Expression [PostgreSQL]
-- =============================================================================
-- V202612081500 added the stored generated column TargetRecordUUID to
-- FormEntityBindingRecord and refreshed vwFormEntityBindingRecords so Native
-- RLS predicates rewritten onto the base view can reference TargetRecordUUID.
--
-- Two things are required on PostgreSQL:
--   1. Move the 382-character inline generated expression into an IMMUTABLE
--      SQL function via ALTER COLUMN ... SET EXPRESSION (PostgreSQL 17+).
--      MJ's PG metadata refresh (spUpdateExistingEntityFieldsFromSchema) copies
--      generated column expressions into __mj."EntityField"."DefaultValue"
--      (varchar(255)), which overflows if the inline expression exceeds 255
--      characters.
--   2. Register the read-only, computed EntityField row for TargetRecordUUID
--      on 'MJ_BizApps_Forms: Form Entity Binding Records' so
--      GenericDatabaseProvider.Load (`SELECT *` -> `SetMany(data, false)`)
--      recognizes the column returned by vwFormEntityBindingRecords.
--
-- Idempotent and safe to run on fresh installs and all upgrade paths.
-- =============================================================================

CREATE OR REPLACE FUNCTION ${flyway:defaultSchema}."fnExtractTargetRecordUUID"(p_target_record_id TEXT)
RETURNS UUID
LANGUAGE sql
IMMUTABLE
PARALLEL SAFE
AS $$
    SELECT CASE
        WHEN btrim(p_target_record_id) ~* '^id\|[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
            THEN substring(btrim(p_target_record_id) FROM 4 FOR 36)::uuid
        WHEN btrim(p_target_record_id) ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
            THEN btrim(p_target_record_id)::uuid
        ELSE NULL
    END;
$$;

DO $mj_expr$
BEGIN
    IF EXISTS (
        SELECT 1
        FROM information_schema.columns
        WHERE LOWER(table_schema) = LOWER('${flyway:defaultSchema}')
          AND table_name = 'FormEntityBindingRecord'
          AND column_name = 'TargetRecordUUID'
          AND is_generated = 'ALWAYS'
    ) THEN
        ALTER TABLE ${flyway:defaultSchema}."FormEntityBindingRecord"
            ALTER COLUMN "TargetRecordUUID"
            SET EXPRESSION AS (${flyway:defaultSchema}."fnExtractTargetRecordUUID"("TargetRecordID"));
    END IF;
END $mj_expr$;

-- Register TargetRecordUUID EntityField on MJ_BizApps_Forms: Form Entity Binding Records
INSERT INTO "${mjSchema}"."EntityField" (
    "ID",
    "EntityID",
    "Sequence",
    "Name",
    "DisplayName",
    "Description",
    "Type",
    "Length",
    "Precision",
    "Scale",
    "AllowsNull",
    "DefaultValue",
    "AutoIncrement",
    "AllowUpdateAPI",
    "AllowUpdateInView",
    "IsVirtual",
    "IsComputed",
    "IsNameField",
    "IncludeInUserSearchAPI",
    "IncludeRelatedEntityNameFieldInBaseView",
    "IncludeInGeneratedForm",
    "DefaultInView",
    "IsPrimaryKey",
    "IsUnique",
    "RelatedEntityDisplayType",
    "AutoUpdateDescription",
    "AutoUpdateDisplayName",
    "AutoUpdateIncludeInUserSearchAPI"
)
SELECT
    'A7F2D914-3B6E-4C81-9E52-6D1A8F4B3C7E'::uuid,
    e."ID",
    COALESCE((SELECT MAX(ef."Sequence") FROM "${mjSchema}"."EntityField" ef WHERE ef."EntityID" = e."ID"), 0) + 1,
    'TargetRecordUUID',
    'Target Record UUID',
    'Persisted computed UUID extracted from TargetRecordID for indexed RecordAccessGrant RLS lookups.',
    'uniqueidentifier',
    16,
    0,
    0,
    TRUE,
    NULL,
    FALSE,
    FALSE,
    FALSE,
    FALSE,
    TRUE,
    FALSE,
    FALSE,
    FALSE,
    FALSE,
    FALSE,
    FALSE,
    FALSE,
    'Search',
    TRUE,
    TRUE,
    TRUE
FROM "${mjSchema}"."Entity" e
WHERE e."Name" = 'MJ_BizApps_Forms: Form Entity Binding Records'
  AND NOT EXISTS (
      SELECT 1
      FROM "${mjSchema}"."EntityField" ef
      WHERE ef."ID" = 'A7F2D914-3B6E-4C81-9E52-6D1A8F4B3C7E'::uuid
         OR (ef."EntityID" = e."ID" AND ef."Name" = 'TargetRecordUUID')
  )
ON CONFLICT DO NOTHING;
