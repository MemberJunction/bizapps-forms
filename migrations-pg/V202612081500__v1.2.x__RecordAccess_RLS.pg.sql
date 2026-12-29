-- =============================================================================

-- Record Access & Hierarchy RLS Framework — Slice 7B (bizapps-forms) [PostgreSQL]

-- =============================================================================

-- Dual-DB PostgreSQL parity migration matching migrations/V202612081500__v1.2.x__RecordAccess_RLS.sql

-- =============================================================================


-- 1. Stored generated RecordUUID columns & partial indexes
-- Uses an IMMUTABLE helper function so the stored generated expression stays under 255 chars
-- (compatible with both PostgreSQL 16 and 17 and MJ EntityField.DefaultValue varchar(255)).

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

DO $mj_col$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE LOWER(table_schema) = LOWER('${flyway:defaultSchema}')
          AND table_name = 'FormEntityBindingRecord'
          AND column_name = 'TargetRecordUUID'
    ) THEN
        ALTER TABLE ${flyway:defaultSchema}."FormEntityBindingRecord"
            ADD COLUMN "TargetRecordUUID" uuid GENERATED ALWAYS AS (
                ${flyway:defaultSchema}."fnExtractTargetRecordUUID"("TargetRecordID")
            ) STORED;
    END IF;
END $mj_col$;

CREATE INDEX IF NOT EXISTS "IDX_FormEntityBindingRecord_TargetEntityID_TargetRecordUUID"
    ON ${flyway:defaultSchema}."FormEntityBindingRecord" ("TargetEntityID", "TargetRecordUUID")
    WHERE "TargetEntityID" IS NOT NULL;

-- Refresh vwFormEntityBindingRecords so it includes the newly added TargetRecordUUID column
-- (required because UI: Accessible Form Entity Binding Records filters on TargetRecordUUID via the base view).
DO $vw_regen$
DECLARE
  vsql CONSTANT TEXT := $vsql$CREATE OR REPLACE VIEW ${flyway:defaultSchema}."vwFormEntityBindingRecords"
AS
SELECT
    f.*,
    mjbizappsformsFormEntityBinding_BindingID."Name" AS "Binding"
FROM
    ${flyway:defaultSchema}."FormEntityBindingRecord" AS f
INNER JOIN
    ${flyway:defaultSchema}."FormEntityBinding" AS mjbizappsformsFormEntityBinding_BindingID
  ON
    "f"."BindingID" = mjbizappsformsFormEntityBinding_BindingID."ID"
$vsql$;
  rec RECORD;
BEGIN
  EXECUTE vsql;
EXCEPTION WHEN invalid_table_definition THEN
  CREATE TEMP TABLE IF NOT EXISTS _vw_regen_deps (
    schema_name TEXT,
    view_name   TEXT,
    relkind     CHAR(1),
    definition  TEXT,
    grants_sql  TEXT,
    depth       INT
  ) ON COMMIT DROP;
  DELETE FROM _vw_regen_deps;

  CREATE TEMP TABLE IF NOT EXISTS _vw_regen_dep_oids (
    view_oid OID,
    depth    INT
  ) ON COMMIT DROP;
  DELETE FROM _vw_regen_dep_oids;
  INSERT INTO _vw_regen_dep_oids (view_oid, depth)
  WITH RECURSIVE deps(view_oid, depth) AS (
      SELECT DISTINCT dc.oid, 1
      FROM pg_depend d
      JOIN pg_rewrite r ON r.oid = d.objid AND d.classid = 'pg_rewrite'::regclass
      JOIN pg_class dc ON dc.oid = r.ev_class AND dc.relkind IN ('v', 'm')
      JOIN pg_class tc ON tc.oid = d.refobjid
      JOIN pg_namespace tn ON tn.oid = tc.relnamespace
      WHERE tn.nspname = LOWER('${flyway:defaultSchema}')
        AND tc.relname = 'vwFormEntityBindingRecords'
        AND tc.relkind IN ('v', 'm')
        AND dc.oid <> tc.oid
    UNION
      SELECT dc.oid, deps.depth + 1
      FROM deps
      JOIN pg_depend d ON d.refobjid = deps.view_oid
      JOIN pg_rewrite r ON r.oid = d.objid AND d.classid = 'pg_rewrite'::regclass
      JOIN pg_class dc ON dc.oid = r.ev_class AND dc.relkind IN ('v', 'm')
      WHERE dc.oid <> deps.view_oid
        AND deps.depth < 50
  )
  SELECT view_oid, MAX(depth) FROM deps GROUP BY view_oid;

  CREATE TEMP TABLE IF NOT EXISTS _vw_regen_fn_deps (
    schema_name TEXT,
    fn_name     TEXT,
    fn_oid      OID,
    definition  TEXT
  ) ON COMMIT DROP;
  DELETE FROM _vw_regen_fn_deps;

  INSERT INTO _vw_regen_deps (schema_name, view_name, relkind, definition, grants_sql, depth)
  SELECT
      dn.nspname,
      dc.relname,
      dc.relkind,
      pg_get_viewdef(dc.oid),
      (SELECT string_agg(
          'GRANT ' || g.privilege || ' ON ' || quote_ident(dn.nspname) || '.' || quote_ident(dc.relname) ||
          ' TO ' || (CASE WHEN g.grantee_oid = 0 THEN 'PUBLIC' ELSE quote_ident(pg_get_userbyid(g.grantee_oid)) END) || ';',
          E'\n')
       FROM (
           SELECT (aclexplode(dc.relacl)).grantee AS grantee_oid,
                  (aclexplode(dc.relacl)).privilege_type AS privilege
       ) g
       WHERE g.privilege IN ('SELECT', 'INSERT', 'UPDATE', 'DELETE', 'TRUNCATE', 'REFERENCES', 'TRIGGER')),
      o.depth
  FROM _vw_regen_dep_oids o
  JOIN pg_class dc ON dc.oid = o.view_oid
  JOIN pg_namespace dn ON dn.oid = dc.relnamespace;

  INSERT INTO _vw_regen_fn_deps (schema_name, fn_name, fn_oid, definition)
  SELECT DISTINCT
      pn.nspname,
      pp.proname,
      pp.oid,
      pg_get_functiondef(pp.oid)
  FROM pg_proc pp
  JOIN pg_namespace pn ON pn.oid = pp.pronamespace
  WHERE pp.prokind IN ('f', 'p')
    AND EXISTS (
      SELECT 1
      FROM pg_class c
      WHERE (c.oid IN (SELECT view_oid FROM _vw_regen_dep_oids)
             OR c.oid = (SELECT tc.oid FROM pg_class tc
                         JOIN pg_namespace tn ON tn.oid = tc.relnamespace
                         WHERE tn.nspname = LOWER('${flyway:defaultSchema}')
                           AND tc.relname = 'vwFormEntityBindingRecords'
                           AND tc.relkind IN ('v', 'm')))
        AND (pp.prorettype = c.reltype
             OR EXISTS (SELECT 1 FROM pg_depend d
                        WHERE d.classid = 'pg_proc'::regclass
                          AND d.objid = pp.oid
                          AND d.refobjid = c.oid))
  );

  DROP VIEW IF EXISTS ${flyway:defaultSchema}."vwFormEntityBindingRecords" CASCADE;
  EXECUTE vsql;

  FOR rec IN SELECT schema_name, view_name, relkind, definition, grants_sql FROM _vw_regen_deps ORDER BY depth, view_name LOOP
    BEGIN
      IF rec.relkind = 'm' THEN
        EXECUTE 'CREATE MATERIALIZED VIEW ' || quote_ident(rec.schema_name) || '.' || quote_ident(rec.view_name) || ' AS ' || rec.definition;
      ELSE
        EXECUTE 'CREATE VIEW ' || quote_ident(rec.schema_name) || '.' || quote_ident(rec.view_name) || ' AS ' || rec.definition;
      END IF;
    EXCEPTION WHEN OTHERS THEN
      RAISE NOTICE 'Best-effort restore skipped dependent %.%: %', rec.schema_name, rec.view_name, SQLERRM;
    END;

    IF rec.grants_sql IS NOT NULL THEN
      BEGIN
        EXECUTE rec.grants_sql;
      EXCEPTION WHEN OTHERS THEN
        RAISE NOTICE 'Best-effort grant restore skipped %.%: %', rec.schema_name, rec.view_name, SQLERRM;
      END;
    END IF;
  END LOOP;

  FOR rec IN SELECT schema_name, fn_name, definition FROM _vw_regen_fn_deps LOOP
    BEGIN
      EXECUTE rec.definition;
    EXCEPTION WHEN OTHERS THEN
      RAISE NOTICE 'Best-effort restore skipped dependent function %.%: %', rec.schema_name, rec.fn_name, SQLERRM;
    END;
  END LOOP;

  DROP TABLE _vw_regen_deps;
  DROP TABLE _vw_regen_dep_oids;
  DROP TABLE _vw_regen_fn_deps;
END $vw_regen$;

DO $$ BEGIN GRANT SELECT ON ${flyway:defaultSchema}."vwFormEntityBindingRecords" TO "cdp_UI", "cdp_Developer", "cdp_Integration"; EXCEPTION WHEN others THEN NULL; END $$;


-- 2. Declarative EntityAccessPolicy metadata

INSERT INTO ${mjSchema}."EntityAccessPolicy" (
    "ID", "EntityID", "Name", "Description", "PolicyKind", "SourceEntityID",
    "TargetRecordField", "PrincipalSourceType", "PrincipalIDField",
    "VisibilityField", "VisibilityTierMapJSON", "DefaultMaxVisibilityTier",
    "InheritUpHierarchy", "PropagatesToLinked", "CanRead", "CanUpdate", "CanDelete", "CanShare",
    "ParentEntityField", "ConditionRulesJSON", "IsActive", "Sequence"
) VALUES (
    'E40670B1-27FC-4C8D-B7C9-097BE49E9D3F'::uuid, 'C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8'::uuid, 'Forms: Owner User', 'Grants the Form owner and reporting-chain managers CRUD/Share access with Status visibility tiers.', 'Owner', 'C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8'::uuid,
    'ID', 'User', 'OwnerUserID',
    'Status', '{"Archived":1,"Draft":0,"Published":1}', 0,
    TRUE, TRUE, TRUE, TRUE, TRUE, TRUE,
    NULL, NULL, TRUE, 10
)
ON CONFLICT ("EntityID", "Name") DO UPDATE SET
    "Description" = EXCLUDED."Description",
    "PolicyKind" = EXCLUDED."PolicyKind",
    "SourceEntityID" = EXCLUDED."SourceEntityID",
    "TargetRecordField" = EXCLUDED."TargetRecordField",
    "PrincipalSourceType" = EXCLUDED."PrincipalSourceType",
    "PrincipalIDField" = EXCLUDED."PrincipalIDField",
    "VisibilityField" = EXCLUDED."VisibilityField",
    "VisibilityTierMapJSON" = EXCLUDED."VisibilityTierMapJSON",
    "DefaultMaxVisibilityTier" = EXCLUDED."DefaultMaxVisibilityTier",
    "InheritUpHierarchy" = EXCLUDED."InheritUpHierarchy",
    "PropagatesToLinked" = EXCLUDED."PropagatesToLinked",
    "CanRead" = EXCLUDED."CanRead",
    "CanUpdate" = EXCLUDED."CanUpdate",
    "CanDelete" = EXCLUDED."CanDelete",
    "CanShare" = EXCLUDED."CanShare",
    "ParentEntityField" = EXCLUDED."ParentEntityField",
    "ConditionRulesJSON" = EXCLUDED."ConditionRulesJSON",
    "IsActive" = EXCLUDED."IsActive",
    "Sequence" = EXCLUDED."Sequence";

INSERT INTO ${mjSchema}."EntityAccessPolicy" (
    "ID", "EntityID", "Name", "Description", "PolicyKind", "SourceEntityID",
    "TargetRecordField", "PrincipalSourceType", "PrincipalIDField",
    "VisibilityField", "VisibilityTierMapJSON", "DefaultMaxVisibilityTier",
    "InheritUpHierarchy", "PropagatesToLinked", "CanRead", "CanUpdate", "CanDelete", "CanShare",
    "ParentEntityField", "ConditionRulesJSON", "IsActive", "Sequence"
) VALUES (
    '5DBE3DE6-B52E-405F-9450-9AC88A76D38A'::uuid, 'C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8'::uuid, 'Forms: Published Template Public', 'Allows reading published reusable Form templates.', 'Owner', 'C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8'::uuid,
    'ID', 'Public', NULL,
    NULL, NULL, 3,
    FALSE, TRUE, TRUE, FALSE, FALSE, FALSE,
    NULL, '[{"Field":"IsTemplate","Op":"=","Values":[true]},{"Field":"Status","Op":"=","Values":["Published"]}]', TRUE, 20
)
ON CONFLICT ("EntityID", "Name") DO UPDATE SET
    "Description" = EXCLUDED."Description",
    "PolicyKind" = EXCLUDED."PolicyKind",
    "SourceEntityID" = EXCLUDED."SourceEntityID",
    "TargetRecordField" = EXCLUDED."TargetRecordField",
    "PrincipalSourceType" = EXCLUDED."PrincipalSourceType",
    "PrincipalIDField" = EXCLUDED."PrincipalIDField",
    "VisibilityField" = EXCLUDED."VisibilityField",
    "VisibilityTierMapJSON" = EXCLUDED."VisibilityTierMapJSON",
    "DefaultMaxVisibilityTier" = EXCLUDED."DefaultMaxVisibilityTier",
    "InheritUpHierarchy" = EXCLUDED."InheritUpHierarchy",
    "PropagatesToLinked" = EXCLUDED."PropagatesToLinked",
    "CanRead" = EXCLUDED."CanRead",
    "CanUpdate" = EXCLUDED."CanUpdate",
    "CanDelete" = EXCLUDED."CanDelete",
    "CanShare" = EXCLUDED."CanShare",
    "ParentEntityField" = EXCLUDED."ParentEntityField",
    "ConditionRulesJSON" = EXCLUDED."ConditionRulesJSON",
    "IsActive" = EXCLUDED."IsActive",
    "Sequence" = EXCLUDED."Sequence";

INSERT INTO ${mjSchema}."EntityAccessPolicy" (
    "ID", "EntityID", "Name", "Description", "PolicyKind", "SourceEntityID",
    "TargetRecordField", "PrincipalSourceType", "PrincipalIDField",
    "VisibilityField", "VisibilityTierMapJSON", "DefaultMaxVisibilityTier",
    "InheritUpHierarchy", "PropagatesToLinked", "CanRead", "CanUpdate", "CanDelete", "CanShare",
    "ParentEntityField", "ConditionRulesJSON", "IsActive", "Sequence"
) VALUES (
    'DFA1C432-E34D-4992-A937-10FFCD2B240B'::uuid, '622E2804-5B6D-4B43-92A4-294ADC538F50'::uuid, 'FormVersions: Parent Form Inherit', 'Inherits access from the parent Form via FormID.', 'ParentInherit', 'C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8'::uuid,
    'ID', NULL, NULL,
    NULL, NULL, 1,
    FALSE, FALSE, TRUE, TRUE, FALSE, FALSE,
    'FormID', NULL, TRUE, 10
)
ON CONFLICT ("EntityID", "Name") DO UPDATE SET
    "Description" = EXCLUDED."Description",
    "PolicyKind" = EXCLUDED."PolicyKind",
    "SourceEntityID" = EXCLUDED."SourceEntityID",
    "TargetRecordField" = EXCLUDED."TargetRecordField",
    "PrincipalSourceType" = EXCLUDED."PrincipalSourceType",
    "PrincipalIDField" = EXCLUDED."PrincipalIDField",
    "VisibilityField" = EXCLUDED."VisibilityField",
    "VisibilityTierMapJSON" = EXCLUDED."VisibilityTierMapJSON",
    "DefaultMaxVisibilityTier" = EXCLUDED."DefaultMaxVisibilityTier",
    "InheritUpHierarchy" = EXCLUDED."InheritUpHierarchy",
    "PropagatesToLinked" = EXCLUDED."PropagatesToLinked",
    "CanRead" = EXCLUDED."CanRead",
    "CanUpdate" = EXCLUDED."CanUpdate",
    "CanDelete" = EXCLUDED."CanDelete",
    "CanShare" = EXCLUDED."CanShare",
    "ParentEntityField" = EXCLUDED."ParentEntityField",
    "ConditionRulesJSON" = EXCLUDED."ConditionRulesJSON",
    "IsActive" = EXCLUDED."IsActive",
    "Sequence" = EXCLUDED."Sequence";

INSERT INTO ${mjSchema}."EntityAccessPolicy" (
    "ID", "EntityID", "Name", "Description", "PolicyKind", "SourceEntityID",
    "TargetRecordField", "PrincipalSourceType", "PrincipalIDField",
    "VisibilityField", "VisibilityTierMapJSON", "DefaultMaxVisibilityTier",
    "InheritUpHierarchy", "PropagatesToLinked", "CanRead", "CanUpdate", "CanDelete", "CanShare",
    "ParentEntityField", "ConditionRulesJSON", "IsActive", "Sequence"
) VALUES (
    '17285E0D-9588-41A6-8677-9D7E79422972'::uuid, 'A3BFAA2D-3158-4EED-9934-76D1E35D20F6'::uuid, 'FormPages: Parent Form Inherit', 'Inherits access from the parent Form via FormID.', 'ParentInherit', 'C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8'::uuid,
    'ID', NULL, NULL,
    NULL, NULL, 1,
    FALSE, FALSE, TRUE, TRUE, FALSE, FALSE,
    'FormID', NULL, TRUE, 10
)
ON CONFLICT ("EntityID", "Name") DO UPDATE SET
    "Description" = EXCLUDED."Description",
    "PolicyKind" = EXCLUDED."PolicyKind",
    "SourceEntityID" = EXCLUDED."SourceEntityID",
    "TargetRecordField" = EXCLUDED."TargetRecordField",
    "PrincipalSourceType" = EXCLUDED."PrincipalSourceType",
    "PrincipalIDField" = EXCLUDED."PrincipalIDField",
    "VisibilityField" = EXCLUDED."VisibilityField",
    "VisibilityTierMapJSON" = EXCLUDED."VisibilityTierMapJSON",
    "DefaultMaxVisibilityTier" = EXCLUDED."DefaultMaxVisibilityTier",
    "InheritUpHierarchy" = EXCLUDED."InheritUpHierarchy",
    "PropagatesToLinked" = EXCLUDED."PropagatesToLinked",
    "CanRead" = EXCLUDED."CanRead",
    "CanUpdate" = EXCLUDED."CanUpdate",
    "CanDelete" = EXCLUDED."CanDelete",
    "CanShare" = EXCLUDED."CanShare",
    "ParentEntityField" = EXCLUDED."ParentEntityField",
    "ConditionRulesJSON" = EXCLUDED."ConditionRulesJSON",
    "IsActive" = EXCLUDED."IsActive",
    "Sequence" = EXCLUDED."Sequence";

INSERT INTO ${mjSchema}."EntityAccessPolicy" (
    "ID", "EntityID", "Name", "Description", "PolicyKind", "SourceEntityID",
    "TargetRecordField", "PrincipalSourceType", "PrincipalIDField",
    "VisibilityField", "VisibilityTierMapJSON", "DefaultMaxVisibilityTier",
    "InheritUpHierarchy", "PropagatesToLinked", "CanRead", "CanUpdate", "CanDelete", "CanShare",
    "ParentEntityField", "ConditionRulesJSON", "IsActive", "Sequence"
) VALUES (
    'CCCAF558-4E3B-4D00-8C9C-A7C832F83A56'::uuid, 'C396B99F-0677-47F8-BAEF-BCB08DE5CF97'::uuid, 'FormQuestions: Parent Form Inherit', 'Inherits access from the parent Form via FormID.', 'ParentInherit', 'C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8'::uuid,
    'ID', NULL, NULL,
    NULL, NULL, 1,
    FALSE, FALSE, TRUE, TRUE, FALSE, FALSE,
    'FormID', NULL, TRUE, 10
)
ON CONFLICT ("EntityID", "Name") DO UPDATE SET
    "Description" = EXCLUDED."Description",
    "PolicyKind" = EXCLUDED."PolicyKind",
    "SourceEntityID" = EXCLUDED."SourceEntityID",
    "TargetRecordField" = EXCLUDED."TargetRecordField",
    "PrincipalSourceType" = EXCLUDED."PrincipalSourceType",
    "PrincipalIDField" = EXCLUDED."PrincipalIDField",
    "VisibilityField" = EXCLUDED."VisibilityField",
    "VisibilityTierMapJSON" = EXCLUDED."VisibilityTierMapJSON",
    "DefaultMaxVisibilityTier" = EXCLUDED."DefaultMaxVisibilityTier",
    "InheritUpHierarchy" = EXCLUDED."InheritUpHierarchy",
    "PropagatesToLinked" = EXCLUDED."PropagatesToLinked",
    "CanRead" = EXCLUDED."CanRead",
    "CanUpdate" = EXCLUDED."CanUpdate",
    "CanDelete" = EXCLUDED."CanDelete",
    "CanShare" = EXCLUDED."CanShare",
    "ParentEntityField" = EXCLUDED."ParentEntityField",
    "ConditionRulesJSON" = EXCLUDED."ConditionRulesJSON",
    "IsActive" = EXCLUDED."IsActive",
    "Sequence" = EXCLUDED."Sequence";

INSERT INTO ${mjSchema}."EntityAccessPolicy" (
    "ID", "EntityID", "Name", "Description", "PolicyKind", "SourceEntityID",
    "TargetRecordField", "PrincipalSourceType", "PrincipalIDField",
    "VisibilityField", "VisibilityTierMapJSON", "DefaultMaxVisibilityTier",
    "InheritUpHierarchy", "PropagatesToLinked", "CanRead", "CanUpdate", "CanDelete", "CanShare",
    "ParentEntityField", "ConditionRulesJSON", "IsActive", "Sequence"
) VALUES (
    '274BA64E-0B55-4603-81F2-27DD3F645024'::uuid, (SELECT "ID" FROM ${mjSchema}."Entity" WHERE "BaseTable" = 'FormScreen' AND LOWER("SchemaName") = LOWER('${flyway:defaultSchema}') LIMIT 1), 'FormScreens: Parent Form Inherit', 'Inherits access from the parent Form via FormID.', 'ParentInherit', 'C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8'::uuid,
    'ID', NULL, NULL,
    NULL, NULL, 1,
    FALSE, FALSE, TRUE, TRUE, FALSE, FALSE,
    'FormID', NULL, TRUE, 10
)
ON CONFLICT ("EntityID", "Name") DO UPDATE SET
    "Description" = EXCLUDED."Description",
    "PolicyKind" = EXCLUDED."PolicyKind",
    "SourceEntityID" = EXCLUDED."SourceEntityID",
    "TargetRecordField" = EXCLUDED."TargetRecordField",
    "PrincipalSourceType" = EXCLUDED."PrincipalSourceType",
    "PrincipalIDField" = EXCLUDED."PrincipalIDField",
    "VisibilityField" = EXCLUDED."VisibilityField",
    "VisibilityTierMapJSON" = EXCLUDED."VisibilityTierMapJSON",
    "DefaultMaxVisibilityTier" = EXCLUDED."DefaultMaxVisibilityTier",
    "InheritUpHierarchy" = EXCLUDED."InheritUpHierarchy",
    "PropagatesToLinked" = EXCLUDED."PropagatesToLinked",
    "CanRead" = EXCLUDED."CanRead",
    "CanUpdate" = EXCLUDED."CanUpdate",
    "CanDelete" = EXCLUDED."CanDelete",
    "CanShare" = EXCLUDED."CanShare",
    "ParentEntityField" = EXCLUDED."ParentEntityField",
    "ConditionRulesJSON" = EXCLUDED."ConditionRulesJSON",
    "IsActive" = EXCLUDED."IsActive",
    "Sequence" = EXCLUDED."Sequence";

INSERT INTO ${mjSchema}."EntityAccessPolicy" (
    "ID", "EntityID", "Name", "Description", "PolicyKind", "SourceEntityID",
    "TargetRecordField", "PrincipalSourceType", "PrincipalIDField",
    "VisibilityField", "VisibilityTierMapJSON", "DefaultMaxVisibilityTier",
    "InheritUpHierarchy", "PropagatesToLinked", "CanRead", "CanUpdate", "CanDelete", "CanShare",
    "ParentEntityField", "ConditionRulesJSON", "IsActive", "Sequence"
) VALUES (
    '7BAA056B-F03A-4308-A8B2-52288C21906B'::uuid, 'B91DEFE0-A2C5-4462-BBC3-D3BFD01D631A'::uuid, 'FormAutomations: Parent Form Inherit', 'Inherits access from the parent Form via FormID.', 'ParentInherit', 'C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8'::uuid,
    'ID', NULL, NULL,
    NULL, NULL, 1,
    FALSE, FALSE, TRUE, TRUE, FALSE, FALSE,
    'FormID', NULL, TRUE, 10
)
ON CONFLICT ("EntityID", "Name") DO UPDATE SET
    "Description" = EXCLUDED."Description",
    "PolicyKind" = EXCLUDED."PolicyKind",
    "SourceEntityID" = EXCLUDED."SourceEntityID",
    "TargetRecordField" = EXCLUDED."TargetRecordField",
    "PrincipalSourceType" = EXCLUDED."PrincipalSourceType",
    "PrincipalIDField" = EXCLUDED."PrincipalIDField",
    "VisibilityField" = EXCLUDED."VisibilityField",
    "VisibilityTierMapJSON" = EXCLUDED."VisibilityTierMapJSON",
    "DefaultMaxVisibilityTier" = EXCLUDED."DefaultMaxVisibilityTier",
    "InheritUpHierarchy" = EXCLUDED."InheritUpHierarchy",
    "PropagatesToLinked" = EXCLUDED."PropagatesToLinked",
    "CanRead" = EXCLUDED."CanRead",
    "CanUpdate" = EXCLUDED."CanUpdate",
    "CanDelete" = EXCLUDED."CanDelete",
    "CanShare" = EXCLUDED."CanShare",
    "ParentEntityField" = EXCLUDED."ParentEntityField",
    "ConditionRulesJSON" = EXCLUDED."ConditionRulesJSON",
    "IsActive" = EXCLUDED."IsActive",
    "Sequence" = EXCLUDED."Sequence";

INSERT INTO ${mjSchema}."EntityAccessPolicy" (
    "ID", "EntityID", "Name", "Description", "PolicyKind", "SourceEntityID",
    "TargetRecordField", "PrincipalSourceType", "PrincipalIDField",
    "VisibilityField", "VisibilityTierMapJSON", "DefaultMaxVisibilityTier",
    "InheritUpHierarchy", "PropagatesToLinked", "CanRead", "CanUpdate", "CanDelete", "CanShare",
    "ParentEntityField", "ConditionRulesJSON", "IsActive", "Sequence"
) VALUES (
    'B640B904-85FC-4233-81A3-86E78B660E47'::uuid, 'C7F71A7D-FA84-45E8-BDE3-FE1CCC46A778'::uuid, 'FormEntityBindings: Parent Form Inherit', 'Inherits access from the parent Form via FormID.', 'ParentInherit', 'C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8'::uuid,
    'ID', NULL, NULL,
    NULL, NULL, 1,
    FALSE, FALSE, TRUE, TRUE, FALSE, FALSE,
    'FormID', NULL, TRUE, 10
)
ON CONFLICT ("EntityID", "Name") DO UPDATE SET
    "Description" = EXCLUDED."Description",
    "PolicyKind" = EXCLUDED."PolicyKind",
    "SourceEntityID" = EXCLUDED."SourceEntityID",
    "TargetRecordField" = EXCLUDED."TargetRecordField",
    "PrincipalSourceType" = EXCLUDED."PrincipalSourceType",
    "PrincipalIDField" = EXCLUDED."PrincipalIDField",
    "VisibilityField" = EXCLUDED."VisibilityField",
    "VisibilityTierMapJSON" = EXCLUDED."VisibilityTierMapJSON",
    "DefaultMaxVisibilityTier" = EXCLUDED."DefaultMaxVisibilityTier",
    "InheritUpHierarchy" = EXCLUDED."InheritUpHierarchy",
    "PropagatesToLinked" = EXCLUDED."PropagatesToLinked",
    "CanRead" = EXCLUDED."CanRead",
    "CanUpdate" = EXCLUDED."CanUpdate",
    "CanDelete" = EXCLUDED."CanDelete",
    "CanShare" = EXCLUDED."CanShare",
    "ParentEntityField" = EXCLUDED."ParentEntityField",
    "ConditionRulesJSON" = EXCLUDED."ConditionRulesJSON",
    "IsActive" = EXCLUDED."IsActive",
    "Sequence" = EXCLUDED."Sequence";

INSERT INTO ${mjSchema}."EntityAccessPolicy" (
    "ID", "EntityID", "Name", "Description", "PolicyKind", "SourceEntityID",
    "TargetRecordField", "PrincipalSourceType", "PrincipalIDField",
    "VisibilityField", "VisibilityTierMapJSON", "DefaultMaxVisibilityTier",
    "InheritUpHierarchy", "PropagatesToLinked", "CanRead", "CanUpdate", "CanDelete", "CanShare",
    "ParentEntityField", "ConditionRulesJSON", "IsActive", "Sequence"
) VALUES (
    '507088AD-0A2B-4AA5-AD1F-50FEA2A8D1AF'::uuid, 'BF3016E2-8BA7-4975-83B6-02C9435C1441'::uuid, 'FormQuestionOptions: Parent FormQuestion Inherit', 'Inherits access from the parent FormQuestion (and enclosing Form).', 'ParentInherit', 'C396B99F-0677-47F8-BAEF-BCB08DE5CF97'::uuid,
    'ID', NULL, NULL,
    NULL, NULL, 1,
    FALSE, FALSE, TRUE, TRUE, FALSE, FALSE,
    'QuestionID', NULL, TRUE, 10
)
ON CONFLICT ("EntityID", "Name") DO UPDATE SET
    "Description" = EXCLUDED."Description",
    "PolicyKind" = EXCLUDED."PolicyKind",
    "SourceEntityID" = EXCLUDED."SourceEntityID",
    "TargetRecordField" = EXCLUDED."TargetRecordField",
    "PrincipalSourceType" = EXCLUDED."PrincipalSourceType",
    "PrincipalIDField" = EXCLUDED."PrincipalIDField",
    "VisibilityField" = EXCLUDED."VisibilityField",
    "VisibilityTierMapJSON" = EXCLUDED."VisibilityTierMapJSON",
    "DefaultMaxVisibilityTier" = EXCLUDED."DefaultMaxVisibilityTier",
    "InheritUpHierarchy" = EXCLUDED."InheritUpHierarchy",
    "PropagatesToLinked" = EXCLUDED."PropagatesToLinked",
    "CanRead" = EXCLUDED."CanRead",
    "CanUpdate" = EXCLUDED."CanUpdate",
    "CanDelete" = EXCLUDED."CanDelete",
    "CanShare" = EXCLUDED."CanShare",
    "ParentEntityField" = EXCLUDED."ParentEntityField",
    "ConditionRulesJSON" = EXCLUDED."ConditionRulesJSON",
    "IsActive" = EXCLUDED."IsActive",
    "Sequence" = EXCLUDED."Sequence";

INSERT INTO ${mjSchema}."EntityAccessPolicy" (
    "ID", "EntityID", "Name", "Description", "PolicyKind", "SourceEntityID",
    "TargetRecordField", "PrincipalSourceType", "PrincipalIDField",
    "VisibilityField", "VisibilityTierMapJSON", "DefaultMaxVisibilityTier",
    "InheritUpHierarchy", "PropagatesToLinked", "CanRead", "CanUpdate", "CanDelete", "CanShare",
    "ParentEntityField", "ConditionRulesJSON", "IsActive", "Sequence"
) VALUES (
    '90EA5D50-7CF6-4827-AC85-9376671F0A52'::uuid, '1FC60BDA-25B8-473B-ACE5-1238670D3535'::uuid, 'FormDistributions: Parent Form Inherit', 'Inherits Form owner/shared grants via FormID.', 'ParentInherit', 'C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8'::uuid,
    'ID', NULL, NULL,
    NULL, NULL, 1,
    FALSE, TRUE, TRUE, TRUE, FALSE, FALSE,
    'FormID', NULL, TRUE, 10
)
ON CONFLICT ("EntityID", "Name") DO UPDATE SET
    "Description" = EXCLUDED."Description",
    "PolicyKind" = EXCLUDED."PolicyKind",
    "SourceEntityID" = EXCLUDED."SourceEntityID",
    "TargetRecordField" = EXCLUDED."TargetRecordField",
    "PrincipalSourceType" = EXCLUDED."PrincipalSourceType",
    "PrincipalIDField" = EXCLUDED."PrincipalIDField",
    "VisibilityField" = EXCLUDED."VisibilityField",
    "VisibilityTierMapJSON" = EXCLUDED."VisibilityTierMapJSON",
    "DefaultMaxVisibilityTier" = EXCLUDED."DefaultMaxVisibilityTier",
    "InheritUpHierarchy" = EXCLUDED."InheritUpHierarchy",
    "PropagatesToLinked" = EXCLUDED."PropagatesToLinked",
    "CanRead" = EXCLUDED."CanRead",
    "CanUpdate" = EXCLUDED."CanUpdate",
    "CanDelete" = EXCLUDED."CanDelete",
    "CanShare" = EXCLUDED."CanShare",
    "ParentEntityField" = EXCLUDED."ParentEntityField",
    "ConditionRulesJSON" = EXCLUDED."ConditionRulesJSON",
    "IsActive" = EXCLUDED."IsActive",
    "Sequence" = EXCLUDED."Sequence";

INSERT INTO ${mjSchema}."EntityAccessPolicy" (
    "ID", "EntityID", "Name", "Description", "PolicyKind", "SourceEntityID",
    "TargetRecordField", "PrincipalSourceType", "PrincipalIDField",
    "VisibilityField", "VisibilityTierMapJSON", "DefaultMaxVisibilityTier",
    "InheritUpHierarchy", "PropagatesToLinked", "CanRead", "CanUpdate", "CanDelete", "CanShare",
    "ParentEntityField", "ConditionRulesJSON", "IsActive", "Sequence"
) VALUES (
    '0E2704FA-E233-46F9-B328-2F0DD2E55C63'::uuid, '1FC60BDA-25B8-473B-ACE5-1238670D3535'::uuid, 'FormDistributions: Active Recipient TeamJoin', 'Grants non-revoked identified recipients Read access to their FormDistribution.', 'TeamJoin', (SELECT "ID" FROM ${mjSchema}."Entity" WHERE "BaseTable" = 'FormDistributionRecipient' AND LOWER("SchemaName") = LOWER('${flyway:defaultSchema}') LIMIT 1),
    'FormDistributionID', 'Person', 'PersonID',
    NULL, NULL, 2,
    FALSE, FALSE, TRUE, FALSE, FALSE, FALSE,
    NULL, '[{"Field":"Status","Op":"<>","Values":["Revoked"]}]', TRUE, 20
)
ON CONFLICT ("EntityID", "Name") DO UPDATE SET
    "Description" = EXCLUDED."Description",
    "PolicyKind" = EXCLUDED."PolicyKind",
    "SourceEntityID" = EXCLUDED."SourceEntityID",
    "TargetRecordField" = EXCLUDED."TargetRecordField",
    "PrincipalSourceType" = EXCLUDED."PrincipalSourceType",
    "PrincipalIDField" = EXCLUDED."PrincipalIDField",
    "VisibilityField" = EXCLUDED."VisibilityField",
    "VisibilityTierMapJSON" = EXCLUDED."VisibilityTierMapJSON",
    "DefaultMaxVisibilityTier" = EXCLUDED."DefaultMaxVisibilityTier",
    "InheritUpHierarchy" = EXCLUDED."InheritUpHierarchy",
    "PropagatesToLinked" = EXCLUDED."PropagatesToLinked",
    "CanRead" = EXCLUDED."CanRead",
    "CanUpdate" = EXCLUDED."CanUpdate",
    "CanDelete" = EXCLUDED."CanDelete",
    "CanShare" = EXCLUDED."CanShare",
    "ParentEntityField" = EXCLUDED."ParentEntityField",
    "ConditionRulesJSON" = EXCLUDED."ConditionRulesJSON",
    "IsActive" = EXCLUDED."IsActive",
    "Sequence" = EXCLUDED."Sequence";

INSERT INTO ${mjSchema}."EntityAccessPolicy" (
    "ID", "EntityID", "Name", "Description", "PolicyKind", "SourceEntityID",
    "TargetRecordField", "PrincipalSourceType", "PrincipalIDField",
    "VisibilityField", "VisibilityTierMapJSON", "DefaultMaxVisibilityTier",
    "InheritUpHierarchy", "PropagatesToLinked", "CanRead", "CanUpdate", "CanDelete", "CanShare",
    "ParentEntityField", "ConditionRulesJSON", "IsActive", "Sequence"
) VALUES (
    'B12F7D0B-5DC4-4EDF-B161-C4C190D82B87'::uuid, (SELECT "ID" FROM ${mjSchema}."Entity" WHERE "BaseTable" = 'FormDistributionRecipient' AND LOWER("SchemaName") = LOWER('${flyway:defaultSchema}') LIMIT 1), 'FormDistributionRecipients: Subject Person', 'Grants a non-revoked recipient Read access to their own recipient record.', 'Owner', (SELECT "ID" FROM ${mjSchema}."Entity" WHERE "BaseTable" = 'FormDistributionRecipient' AND LOWER("SchemaName") = LOWER('${flyway:defaultSchema}') LIMIT 1),
    'ID', 'Person', 'PersonID',
    NULL, NULL, 0,
    FALSE, FALSE, TRUE, FALSE, FALSE, FALSE,
    NULL, '[{"Field":"Status","Op":"<>","Values":["Revoked"]}]', TRUE, 10
)
ON CONFLICT ("EntityID", "Name") DO UPDATE SET
    "Description" = EXCLUDED."Description",
    "PolicyKind" = EXCLUDED."PolicyKind",
    "SourceEntityID" = EXCLUDED."SourceEntityID",
    "TargetRecordField" = EXCLUDED."TargetRecordField",
    "PrincipalSourceType" = EXCLUDED."PrincipalSourceType",
    "PrincipalIDField" = EXCLUDED."PrincipalIDField",
    "VisibilityField" = EXCLUDED."VisibilityField",
    "VisibilityTierMapJSON" = EXCLUDED."VisibilityTierMapJSON",
    "DefaultMaxVisibilityTier" = EXCLUDED."DefaultMaxVisibilityTier",
    "InheritUpHierarchy" = EXCLUDED."InheritUpHierarchy",
    "PropagatesToLinked" = EXCLUDED."PropagatesToLinked",
    "CanRead" = EXCLUDED."CanRead",
    "CanUpdate" = EXCLUDED."CanUpdate",
    "CanDelete" = EXCLUDED."CanDelete",
    "CanShare" = EXCLUDED."CanShare",
    "ParentEntityField" = EXCLUDED."ParentEntityField",
    "ConditionRulesJSON" = EXCLUDED."ConditionRulesJSON",
    "IsActive" = EXCLUDED."IsActive",
    "Sequence" = EXCLUDED."Sequence";

INSERT INTO ${mjSchema}."EntityAccessPolicy" (
    "ID", "EntityID", "Name", "Description", "PolicyKind", "SourceEntityID",
    "TargetRecordField", "PrincipalSourceType", "PrincipalIDField",
    "VisibilityField", "VisibilityTierMapJSON", "DefaultMaxVisibilityTier",
    "InheritUpHierarchy", "PropagatesToLinked", "CanRead", "CanUpdate", "CanDelete", "CanShare",
    "ParentEntityField", "ConditionRulesJSON", "IsActive", "Sequence"
) VALUES (
    'F542580A-E5EE-44E0-B795-49CAB978FAAC'::uuid, (SELECT "ID" FROM ${mjSchema}."Entity" WHERE "BaseTable" = 'FormDistributionRecipient' AND LOWER("SchemaName") = LOWER('${flyway:defaultSchema}') LIMIT 1), 'FormDistributionRecipients: Parent Distribution Inherit', 'Inherits access from the parent FormDistribution.', 'ParentInherit', '1FC60BDA-25B8-473B-ACE5-1238670D3535'::uuid,
    'ID', NULL, NULL,
    NULL, NULL, 1,
    FALSE, FALSE, TRUE, TRUE, FALSE, FALSE,
    'FormDistributionID', NULL, TRUE, 20
)
ON CONFLICT ("EntityID", "Name") DO UPDATE SET
    "Description" = EXCLUDED."Description",
    "PolicyKind" = EXCLUDED."PolicyKind",
    "SourceEntityID" = EXCLUDED."SourceEntityID",
    "TargetRecordField" = EXCLUDED."TargetRecordField",
    "PrincipalSourceType" = EXCLUDED."PrincipalSourceType",
    "PrincipalIDField" = EXCLUDED."PrincipalIDField",
    "VisibilityField" = EXCLUDED."VisibilityField",
    "VisibilityTierMapJSON" = EXCLUDED."VisibilityTierMapJSON",
    "DefaultMaxVisibilityTier" = EXCLUDED."DefaultMaxVisibilityTier",
    "InheritUpHierarchy" = EXCLUDED."InheritUpHierarchy",
    "PropagatesToLinked" = EXCLUDED."PropagatesToLinked",
    "CanRead" = EXCLUDED."CanRead",
    "CanUpdate" = EXCLUDED."CanUpdate",
    "CanDelete" = EXCLUDED."CanDelete",
    "CanShare" = EXCLUDED."CanShare",
    "ParentEntityField" = EXCLUDED."ParentEntityField",
    "ConditionRulesJSON" = EXCLUDED."ConditionRulesJSON",
    "IsActive" = EXCLUDED."IsActive",
    "Sequence" = EXCLUDED."Sequence";

INSERT INTO ${mjSchema}."EntityAccessPolicy" (
    "ID", "EntityID", "Name", "Description", "PolicyKind", "SourceEntityID",
    "TargetRecordField", "PrincipalSourceType", "PrincipalIDField",
    "VisibilityField", "VisibilityTierMapJSON", "DefaultMaxVisibilityTier",
    "InheritUpHierarchy", "PropagatesToLinked", "CanRead", "CanUpdate", "CanDelete", "CanShare",
    "ParentEntityField", "ConditionRulesJSON", "IsActive", "Sequence"
) VALUES (
    '6FA9886A-D2DB-4075-8701-296AC5211EBD'::uuid, '63600739-7165-4BDC-B7D7-19A1B1951DFA'::uuid, 'FormResponses: Respondent Person Owner', 'Grants the identified respondent Read/Update access to their own FormResponse.', 'Owner', '63600739-7165-4BDC-B7D7-19A1B1951DFA'::uuid,
    'ID', 'Person', 'RespondentPersonID',
    NULL, NULL, 0,
    FALSE, TRUE, TRUE, TRUE, FALSE, FALSE,
    NULL, NULL, TRUE, 10
)
ON CONFLICT ("EntityID", "Name") DO UPDATE SET
    "Description" = EXCLUDED."Description",
    "PolicyKind" = EXCLUDED."PolicyKind",
    "SourceEntityID" = EXCLUDED."SourceEntityID",
    "TargetRecordField" = EXCLUDED."TargetRecordField",
    "PrincipalSourceType" = EXCLUDED."PrincipalSourceType",
    "PrincipalIDField" = EXCLUDED."PrincipalIDField",
    "VisibilityField" = EXCLUDED."VisibilityField",
    "VisibilityTierMapJSON" = EXCLUDED."VisibilityTierMapJSON",
    "DefaultMaxVisibilityTier" = EXCLUDED."DefaultMaxVisibilityTier",
    "InheritUpHierarchy" = EXCLUDED."InheritUpHierarchy",
    "PropagatesToLinked" = EXCLUDED."PropagatesToLinked",
    "CanRead" = EXCLUDED."CanRead",
    "CanUpdate" = EXCLUDED."CanUpdate",
    "CanDelete" = EXCLUDED."CanDelete",
    "CanShare" = EXCLUDED."CanShare",
    "ParentEntityField" = EXCLUDED."ParentEntityField",
    "ConditionRulesJSON" = EXCLUDED."ConditionRulesJSON",
    "IsActive" = EXCLUDED."IsActive",
    "Sequence" = EXCLUDED."Sequence";

INSERT INTO ${mjSchema}."EntityAccessPolicy" (
    "ID", "EntityID", "Name", "Description", "PolicyKind", "SourceEntityID",
    "TargetRecordField", "PrincipalSourceType", "PrincipalIDField",
    "VisibilityField", "VisibilityTierMapJSON", "DefaultMaxVisibilityTier",
    "InheritUpHierarchy", "PropagatesToLinked", "CanRead", "CanUpdate", "CanDelete", "CanShare",
    "ParentEntityField", "ConditionRulesJSON", "IsActive", "Sequence"
) VALUES (
    '39B8A206-2FDE-4E39-86DE-A50C00D87674'::uuid, '63600739-7165-4BDC-B7D7-19A1B1951DFA'::uuid, 'FormResponses: Recipient Person TeamJoin', 'Grants a non-revoked FormDistributionRecipient Read/Update access to their linked FormResponse.', 'TeamJoin', (SELECT "ID" FROM ${mjSchema}."Entity" WHERE "BaseTable" = 'FormDistributionRecipient' AND LOWER("SchemaName") = LOWER('${flyway:defaultSchema}') LIMIT 1),
    'FormResponseID', 'Person', 'PersonID',
    NULL, NULL, 0,
    FALSE, TRUE, TRUE, TRUE, FALSE, FALSE,
    NULL, '[{"Field":"Status","Op":"<>","Values":["Revoked"]}]', TRUE, 20
)
ON CONFLICT ("EntityID", "Name") DO UPDATE SET
    "Description" = EXCLUDED."Description",
    "PolicyKind" = EXCLUDED."PolicyKind",
    "SourceEntityID" = EXCLUDED."SourceEntityID",
    "TargetRecordField" = EXCLUDED."TargetRecordField",
    "PrincipalSourceType" = EXCLUDED."PrincipalSourceType",
    "PrincipalIDField" = EXCLUDED."PrincipalIDField",
    "VisibilityField" = EXCLUDED."VisibilityField",
    "VisibilityTierMapJSON" = EXCLUDED."VisibilityTierMapJSON",
    "DefaultMaxVisibilityTier" = EXCLUDED."DefaultMaxVisibilityTier",
    "InheritUpHierarchy" = EXCLUDED."InheritUpHierarchy",
    "PropagatesToLinked" = EXCLUDED."PropagatesToLinked",
    "CanRead" = EXCLUDED."CanRead",
    "CanUpdate" = EXCLUDED."CanUpdate",
    "CanDelete" = EXCLUDED."CanDelete",
    "CanShare" = EXCLUDED."CanShare",
    "ParentEntityField" = EXCLUDED."ParentEntityField",
    "ConditionRulesJSON" = EXCLUDED."ConditionRulesJSON",
    "IsActive" = EXCLUDED."IsActive",
    "Sequence" = EXCLUDED."Sequence";

INSERT INTO ${mjSchema}."EntityAccessPolicy" (
    "ID", "EntityID", "Name", "Description", "PolicyKind", "SourceEntityID",
    "TargetRecordField", "PrincipalSourceType", "PrincipalIDField",
    "VisibilityField", "VisibilityTierMapJSON", "DefaultMaxVisibilityTier",
    "InheritUpHierarchy", "PropagatesToLinked", "CanRead", "CanUpdate", "CanDelete", "CanShare",
    "ParentEntityField", "ConditionRulesJSON", "IsActive", "Sequence"
) VALUES (
    '61695554-1AF2-4BA2-9569-92F0EF199903'::uuid, '63600739-7165-4BDC-B7D7-19A1B1951DFA'::uuid, 'FormResponses: Parent Form Inherit', 'Inherits Form owner/shared grants via FormID.', 'ParentInherit', 'C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8'::uuid,
    'ID', NULL, NULL,
    NULL, NULL, 1,
    FALSE, TRUE, TRUE, TRUE, FALSE, FALSE,
    'FormID', NULL, TRUE, 30
)
ON CONFLICT ("EntityID", "Name") DO UPDATE SET
    "Description" = EXCLUDED."Description",
    "PolicyKind" = EXCLUDED."PolicyKind",
    "SourceEntityID" = EXCLUDED."SourceEntityID",
    "TargetRecordField" = EXCLUDED."TargetRecordField",
    "PrincipalSourceType" = EXCLUDED."PrincipalSourceType",
    "PrincipalIDField" = EXCLUDED."PrincipalIDField",
    "VisibilityField" = EXCLUDED."VisibilityField",
    "VisibilityTierMapJSON" = EXCLUDED."VisibilityTierMapJSON",
    "DefaultMaxVisibilityTier" = EXCLUDED."DefaultMaxVisibilityTier",
    "InheritUpHierarchy" = EXCLUDED."InheritUpHierarchy",
    "PropagatesToLinked" = EXCLUDED."PropagatesToLinked",
    "CanRead" = EXCLUDED."CanRead",
    "CanUpdate" = EXCLUDED."CanUpdate",
    "CanDelete" = EXCLUDED."CanDelete",
    "CanShare" = EXCLUDED."CanShare",
    "ParentEntityField" = EXCLUDED."ParentEntityField",
    "ConditionRulesJSON" = EXCLUDED."ConditionRulesJSON",
    "IsActive" = EXCLUDED."IsActive",
    "Sequence" = EXCLUDED."Sequence";

INSERT INTO ${mjSchema}."EntityAccessPolicy" (
    "ID", "EntityID", "Name", "Description", "PolicyKind", "SourceEntityID",
    "TargetRecordField", "PrincipalSourceType", "PrincipalIDField",
    "VisibilityField", "VisibilityTierMapJSON", "DefaultMaxVisibilityTier",
    "InheritUpHierarchy", "PropagatesToLinked", "CanRead", "CanUpdate", "CanDelete", "CanShare",
    "ParentEntityField", "ConditionRulesJSON", "IsActive", "Sequence"
) VALUES (
    '08F95CA1-2971-4B8D-879C-E58AB5D75067'::uuid, 'D03BCDF5-0B32-4EA8-88E8-F73D70A90810'::uuid, 'FormResponseAnswers: Parent Response Inherit', 'Inherits access from the parent FormResponse (and enclosing Form).', 'ParentInherit', '63600739-7165-4BDC-B7D7-19A1B1951DFA'::uuid,
    'ID', NULL, NULL,
    NULL, NULL, 1,
    FALSE, FALSE, TRUE, TRUE, FALSE, FALSE,
    'ResponseID', NULL, TRUE, 10
)
ON CONFLICT ("EntityID", "Name") DO UPDATE SET
    "Description" = EXCLUDED."Description",
    "PolicyKind" = EXCLUDED."PolicyKind",
    "SourceEntityID" = EXCLUDED."SourceEntityID",
    "TargetRecordField" = EXCLUDED."TargetRecordField",
    "PrincipalSourceType" = EXCLUDED."PrincipalSourceType",
    "PrincipalIDField" = EXCLUDED."PrincipalIDField",
    "VisibilityField" = EXCLUDED."VisibilityField",
    "VisibilityTierMapJSON" = EXCLUDED."VisibilityTierMapJSON",
    "DefaultMaxVisibilityTier" = EXCLUDED."DefaultMaxVisibilityTier",
    "InheritUpHierarchy" = EXCLUDED."InheritUpHierarchy",
    "PropagatesToLinked" = EXCLUDED."PropagatesToLinked",
    "CanRead" = EXCLUDED."CanRead",
    "CanUpdate" = EXCLUDED."CanUpdate",
    "CanDelete" = EXCLUDED."CanDelete",
    "CanShare" = EXCLUDED."CanShare",
    "ParentEntityField" = EXCLUDED."ParentEntityField",
    "ConditionRulesJSON" = EXCLUDED."ConditionRulesJSON",
    "IsActive" = EXCLUDED."IsActive",
    "Sequence" = EXCLUDED."Sequence";

INSERT INTO ${mjSchema}."EntityAccessPolicy" (
    "ID", "EntityID", "Name", "Description", "PolicyKind", "SourceEntityID",
    "TargetRecordField", "PrincipalSourceType", "PrincipalIDField",
    "VisibilityField", "VisibilityTierMapJSON", "DefaultMaxVisibilityTier",
    "InheritUpHierarchy", "PropagatesToLinked", "CanRead", "CanUpdate", "CanDelete", "CanShare",
    "ParentEntityField", "ConditionRulesJSON", "IsActive", "Sequence"
) VALUES (
    'C6185C19-2A33-4FCF-A21B-A846A29A5702'::uuid, '890AE739-1A57-4070-9358-D1788CC2C4C0'::uuid, 'FormUploads: Uploader User Owner', 'Grants the uploader and reporting-chain managers Read access.', 'Owner', '890AE739-1A57-4070-9358-D1788CC2C4C0'::uuid,
    'ID', 'User', 'UploadedByUserID',
    NULL, NULL, 0,
    TRUE, FALSE, TRUE, FALSE, FALSE, FALSE,
    NULL, NULL, TRUE, 10
)
ON CONFLICT ("EntityID", "Name") DO UPDATE SET
    "Description" = EXCLUDED."Description",
    "PolicyKind" = EXCLUDED."PolicyKind",
    "SourceEntityID" = EXCLUDED."SourceEntityID",
    "TargetRecordField" = EXCLUDED."TargetRecordField",
    "PrincipalSourceType" = EXCLUDED."PrincipalSourceType",
    "PrincipalIDField" = EXCLUDED."PrincipalIDField",
    "VisibilityField" = EXCLUDED."VisibilityField",
    "VisibilityTierMapJSON" = EXCLUDED."VisibilityTierMapJSON",
    "DefaultMaxVisibilityTier" = EXCLUDED."DefaultMaxVisibilityTier",
    "InheritUpHierarchy" = EXCLUDED."InheritUpHierarchy",
    "PropagatesToLinked" = EXCLUDED."PropagatesToLinked",
    "CanRead" = EXCLUDED."CanRead",
    "CanUpdate" = EXCLUDED."CanUpdate",
    "CanDelete" = EXCLUDED."CanDelete",
    "CanShare" = EXCLUDED."CanShare",
    "ParentEntityField" = EXCLUDED."ParentEntityField",
    "ConditionRulesJSON" = EXCLUDED."ConditionRulesJSON",
    "IsActive" = EXCLUDED."IsActive",
    "Sequence" = EXCLUDED."Sequence";

INSERT INTO ${mjSchema}."EntityAccessPolicy" (
    "ID", "EntityID", "Name", "Description", "PolicyKind", "SourceEntityID",
    "TargetRecordField", "PrincipalSourceType", "PrincipalIDField",
    "VisibilityField", "VisibilityTierMapJSON", "DefaultMaxVisibilityTier",
    "InheritUpHierarchy", "PropagatesToLinked", "CanRead", "CanUpdate", "CanDelete", "CanShare",
    "ParentEntityField", "ConditionRulesJSON", "IsActive", "Sequence"
) VALUES (
    'E72809F7-18CC-4313-B967-802B310F74D1'::uuid, '890AE739-1A57-4070-9358-D1788CC2C4C0'::uuid, 'FormUploads: Parent Form Inherit', 'Inherits access from the parent Form via FormID.', 'ParentInherit', 'C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8'::uuid,
    'ID', NULL, NULL,
    NULL, NULL, 1,
    FALSE, FALSE, TRUE, FALSE, FALSE, FALSE,
    'FormID', NULL, TRUE, 20
)
ON CONFLICT ("EntityID", "Name") DO UPDATE SET
    "Description" = EXCLUDED."Description",
    "PolicyKind" = EXCLUDED."PolicyKind",
    "SourceEntityID" = EXCLUDED."SourceEntityID",
    "TargetRecordField" = EXCLUDED."TargetRecordField",
    "PrincipalSourceType" = EXCLUDED."PrincipalSourceType",
    "PrincipalIDField" = EXCLUDED."PrincipalIDField",
    "VisibilityField" = EXCLUDED."VisibilityField",
    "VisibilityTierMapJSON" = EXCLUDED."VisibilityTierMapJSON",
    "DefaultMaxVisibilityTier" = EXCLUDED."DefaultMaxVisibilityTier",
    "InheritUpHierarchy" = EXCLUDED."InheritUpHierarchy",
    "PropagatesToLinked" = EXCLUDED."PropagatesToLinked",
    "CanRead" = EXCLUDED."CanRead",
    "CanUpdate" = EXCLUDED."CanUpdate",
    "CanDelete" = EXCLUDED."CanDelete",
    "CanShare" = EXCLUDED."CanShare",
    "ParentEntityField" = EXCLUDED."ParentEntityField",
    "ConditionRulesJSON" = EXCLUDED."ConditionRulesJSON",
    "IsActive" = EXCLUDED."IsActive",
    "Sequence" = EXCLUDED."Sequence";

INSERT INTO ${mjSchema}."EntityAccessPolicy" (
    "ID", "EntityID", "Name", "Description", "PolicyKind", "SourceEntityID",
    "TargetRecordField", "PrincipalSourceType", "PrincipalIDField",
    "VisibilityField", "VisibilityTierMapJSON", "DefaultMaxVisibilityTier",
    "InheritUpHierarchy", "PropagatesToLinked", "CanRead", "CanUpdate", "CanDelete", "CanShare",
    "ParentEntityField", "ConditionRulesJSON", "IsActive", "Sequence"
) VALUES (
    '8558F762-BF9D-4CEF-8305-2713841B0C2F'::uuid, (SELECT "ID" FROM ${mjSchema}."Entity" WHERE "BaseTable" = 'FormAutomationEvent' AND LOWER("SchemaName") = LOWER('${flyway:defaultSchema}') LIMIT 1), 'FormAutomationEvents: Parent Response Inherit', 'Inherits access from the parent FormResponse (and enclosing Form).', 'ParentInherit', '63600739-7165-4BDC-B7D7-19A1B1951DFA'::uuid,
    'ID', NULL, NULL,
    NULL, NULL, 1,
    FALSE, FALSE, TRUE, FALSE, FALSE, FALSE,
    'FormResponseID', NULL, TRUE, 10
)
ON CONFLICT ("EntityID", "Name") DO UPDATE SET
    "Description" = EXCLUDED."Description",
    "PolicyKind" = EXCLUDED."PolicyKind",
    "SourceEntityID" = EXCLUDED."SourceEntityID",
    "TargetRecordField" = EXCLUDED."TargetRecordField",
    "PrincipalSourceType" = EXCLUDED."PrincipalSourceType",
    "PrincipalIDField" = EXCLUDED."PrincipalIDField",
    "VisibilityField" = EXCLUDED."VisibilityField",
    "VisibilityTierMapJSON" = EXCLUDED."VisibilityTierMapJSON",
    "DefaultMaxVisibilityTier" = EXCLUDED."DefaultMaxVisibilityTier",
    "InheritUpHierarchy" = EXCLUDED."InheritUpHierarchy",
    "PropagatesToLinked" = EXCLUDED."PropagatesToLinked",
    "CanRead" = EXCLUDED."CanRead",
    "CanUpdate" = EXCLUDED."CanUpdate",
    "CanDelete" = EXCLUDED."CanDelete",
    "CanShare" = EXCLUDED."CanShare",
    "ParentEntityField" = EXCLUDED."ParentEntityField",
    "ConditionRulesJSON" = EXCLUDED."ConditionRulesJSON",
    "IsActive" = EXCLUDED."IsActive",
    "Sequence" = EXCLUDED."Sequence";

INSERT INTO ${mjSchema}."EntityAccessPolicy" (
    "ID", "EntityID", "Name", "Description", "PolicyKind", "SourceEntityID",
    "TargetRecordField", "PrincipalSourceType", "PrincipalIDField",
    "VisibilityField", "VisibilityTierMapJSON", "DefaultMaxVisibilityTier",
    "InheritUpHierarchy", "PropagatesToLinked", "CanRead", "CanUpdate", "CanDelete", "CanShare",
    "ParentEntityField", "ConditionRulesJSON", "IsActive", "Sequence"
) VALUES (
    'AA168FB7-2FEE-44FD-BE19-69B2CCA1E393'::uuid, 'DC399B21-517E-4E71-9571-037AB9E2641E'::uuid, 'FormAutomationRuns: Parent Response Inherit', 'Inherits access from the parent FormResponse (and enclosing Form).', 'ParentInherit', '63600739-7165-4BDC-B7D7-19A1B1951DFA'::uuid,
    'ID', NULL, NULL,
    NULL, NULL, 1,
    FALSE, FALSE, TRUE, FALSE, FALSE, FALSE,
    'FormResponseID', NULL, TRUE, 10
)
ON CONFLICT ("EntityID", "Name") DO UPDATE SET
    "Description" = EXCLUDED."Description",
    "PolicyKind" = EXCLUDED."PolicyKind",
    "SourceEntityID" = EXCLUDED."SourceEntityID",
    "TargetRecordField" = EXCLUDED."TargetRecordField",
    "PrincipalSourceType" = EXCLUDED."PrincipalSourceType",
    "PrincipalIDField" = EXCLUDED."PrincipalIDField",
    "VisibilityField" = EXCLUDED."VisibilityField",
    "VisibilityTierMapJSON" = EXCLUDED."VisibilityTierMapJSON",
    "DefaultMaxVisibilityTier" = EXCLUDED."DefaultMaxVisibilityTier",
    "InheritUpHierarchy" = EXCLUDED."InheritUpHierarchy",
    "PropagatesToLinked" = EXCLUDED."PropagatesToLinked",
    "CanRead" = EXCLUDED."CanRead",
    "CanUpdate" = EXCLUDED."CanUpdate",
    "CanDelete" = EXCLUDED."CanDelete",
    "CanShare" = EXCLUDED."CanShare",
    "ParentEntityField" = EXCLUDED."ParentEntityField",
    "ConditionRulesJSON" = EXCLUDED."ConditionRulesJSON",
    "IsActive" = EXCLUDED."IsActive",
    "Sequence" = EXCLUDED."Sequence";

INSERT INTO ${mjSchema}."EntityAccessPolicy" (
    "ID", "EntityID", "Name", "Description", "PolicyKind", "SourceEntityID",
    "TargetRecordField", "PrincipalSourceType", "PrincipalIDField",
    "VisibilityField", "VisibilityTierMapJSON", "DefaultMaxVisibilityTier",
    "InheritUpHierarchy", "PropagatesToLinked", "CanRead", "CanUpdate", "CanDelete", "CanShare",
    "ParentEntityField", "ConditionRulesJSON", "IsActive", "Sequence"
) VALUES (
    '6AA72B77-E838-42BA-85B2-EEB4D97850AB'::uuid, 'ED974050-6DA2-40DA-813B-38927002246B'::uuid, 'FormEntityBindingRecords: Parent Response Inherit', 'Inherits access from the parent FormResponse (and enclosing Form) plus linked target.', 'ParentInherit', '63600739-7165-4BDC-B7D7-19A1B1951DFA'::uuid,
    'ID', NULL, NULL,
    NULL, NULL, 1,
    FALSE, FALSE, TRUE, FALSE, FALSE, FALSE,
    'FormResponseID', NULL, TRUE, 10
)
ON CONFLICT ("EntityID", "Name") DO UPDATE SET
    "Description" = EXCLUDED."Description",
    "PolicyKind" = EXCLUDED."PolicyKind",
    "SourceEntityID" = EXCLUDED."SourceEntityID",
    "TargetRecordField" = EXCLUDED."TargetRecordField",
    "PrincipalSourceType" = EXCLUDED."PrincipalSourceType",
    "PrincipalIDField" = EXCLUDED."PrincipalIDField",
    "VisibilityField" = EXCLUDED."VisibilityField",
    "VisibilityTierMapJSON" = EXCLUDED."VisibilityTierMapJSON",
    "DefaultMaxVisibilityTier" = EXCLUDED."DefaultMaxVisibilityTier",
    "InheritUpHierarchy" = EXCLUDED."InheritUpHierarchy",
    "PropagatesToLinked" = EXCLUDED."PropagatesToLinked",
    "CanRead" = EXCLUDED."CanRead",
    "CanUpdate" = EXCLUDED."CanUpdate",
    "CanDelete" = EXCLUDED."CanDelete",
    "CanShare" = EXCLUDED."CanShare",
    "ParentEntityField" = EXCLUDED."ParentEntityField",
    "ConditionRulesJSON" = EXCLUDED."ConditionRulesJSON",
    "IsActive" = EXCLUDED."IsActive",
    "Sequence" = EXCLUDED."Sequence";


-- 3. Native / Native RowLevelSecurityFilter definitions

DO $mj_flt$
BEGIN
    IF EXISTS (SELECT 1 FROM ${mjSchema}."RowLevelSecurityFilter" WHERE "ID" = '7F0E0001-A1B2-4C3D-8E4F-000000000001'::uuid OR "Name" = 'MJ Forms: Respondent Gate Only, Never A Writer') THEN
        UPDATE ${mjSchema}."RowLevelSecurityFilter"
        SET "Name" = 'MJ Forms: Respondent Gate Only, Never A Writer',
            "Description" = 'Fail-closed deny filter for anonymous Form Respondent generic Create mutations (real submits execute through the server pipeline).',
            "FilterText" = '(1 = 0)',
            "PlatformVariants" = '{"FilterText":{"postgresql":"(FALSE)"},"_meta":{"translatedBy":"generator","sourceDialect":"sqlserver","verified":true}}'
        WHERE "ID" = '7F0E0001-A1B2-4C3D-8E4F-000000000001'::uuid OR "Name" = 'MJ Forms: Respondent Gate Only, Never A Writer';
    ELSE
        INSERT INTO ${mjSchema}."RowLevelSecurityFilter" ("ID", "Name", "Description", "FilterText", "PlatformVariants")
        VALUES ('7F0E0001-A1B2-4C3D-8E4F-000000000001'::uuid, 'MJ Forms: Respondent Gate Only, Never A Writer', 'Fail-closed deny filter for anonymous Form Respondent generic Create mutations (real submits execute through the server pipeline).', '(1 = 0)', '{"FilterText":{"postgresql":"(FALSE)"},"_meta":{"translatedBy":"generator","sourceDialect":"sqlserver","verified":true}}');
    END IF;
END $mj_flt$;

DO $mj_flt$
BEGIN
    IF EXISTS (SELECT 1 FROM ${mjSchema}."RowLevelSecurityFilter" WHERE "ID" = '7F0E0002-A1B2-4C3D-8E4F-000000000002'::uuid OR "Name" = 'MJ Forms: Respondent Own Distribution') THEN
        UPDATE ${mjSchema}."RowLevelSecurityFilter"
        SET "Name" = 'MJ Forms: Respondent Own Distribution',
            "Description" = 'Base-table Native/Native filter scoping an anonymous Form Respondent session strictly to the distribution referenced by ScopeResourceID (public link, resume response, or non-revoked recipient).',
            "FilterText" = '(CAST([ID] AS NVARCHAR(450)) = ''{{ScopeResourceID}}'' OR [ID] IN (SELECT [fr].[FormDistributionID] FROM [__mj_BizAppsForms].[FormResponse] AS [fr] WHERE CAST([fr].[ID] AS NVARCHAR(450)) = ''{{ScopeResourceID}}'') OR [ID] IN (SELECT [fdr].[FormDistributionID] FROM [__mj_BizAppsForms].[FormDistributionRecipient] AS [fdr] WHERE CAST([fdr].[ID] AS NVARCHAR(450)) = ''{{ScopeResourceID}}'' AND [fdr].[Status] <> N''Revoked''))',
            "PlatformVariants" = '{"FilterText":{"postgresql":"((CAST(\"ID\" AS TEXT) = ''{{ScopeResourceID}}'') OR \"ID\" IN (SELECT fr.\"FormDistributionID\" FROM \"${flyway:defaultSchema}\".\"FormResponse\" AS fr WHERE CAST(fr.\"ID\" AS TEXT) = ''{{ScopeResourceID}}'') OR \"ID\" IN (SELECT fdr.\"FormDistributionID\" FROM \"${flyway:defaultSchema}\".\"FormDistributionRecipient\" AS fdr WHERE CAST(fdr.\"ID\" AS TEXT) = ''{{ScopeResourceID}}'' AND fdr.\"Status\" <> ''Revoked''))"},"_meta":{"translatedBy":"generator","sourceDialect":"sqlserver","verified":true}}'
        WHERE "ID" = '7F0E0002-A1B2-4C3D-8E4F-000000000002'::uuid OR "Name" = 'MJ Forms: Respondent Own Distribution';
    ELSE
        INSERT INTO ${mjSchema}."RowLevelSecurityFilter" ("ID", "Name", "Description", "FilterText", "PlatformVariants")
        VALUES ('7F0E0002-A1B2-4C3D-8E4F-000000000002'::uuid, 'MJ Forms: Respondent Own Distribution', 'Base-table Native/Native filter scoping an anonymous Form Respondent session strictly to the distribution referenced by ScopeResourceID (public link, resume response, or non-revoked recipient).', '(CAST([ID] AS NVARCHAR(450)) = ''{{ScopeResourceID}}'' OR [ID] IN (SELECT [fr].[FormDistributionID] FROM [__mj_BizAppsForms].[FormResponse] AS [fr] WHERE CAST([fr].[ID] AS NVARCHAR(450)) = ''{{ScopeResourceID}}'') OR [ID] IN (SELECT [fdr].[FormDistributionID] FROM [__mj_BizAppsForms].[FormDistributionRecipient] AS [fdr] WHERE CAST([fdr].[ID] AS NVARCHAR(450)) = ''{{ScopeResourceID}}'' AND [fdr].[Status] <> N''Revoked''))', '{"FilterText":{"postgresql":"((CAST(\"ID\" AS TEXT) = ''{{ScopeResourceID}}'') OR \"ID\" IN (SELECT fr.\"FormDistributionID\" FROM \"${flyway:defaultSchema}\".\"FormResponse\" AS fr WHERE CAST(fr.\"ID\" AS TEXT) = ''{{ScopeResourceID}}'') OR \"ID\" IN (SELECT fdr.\"FormDistributionID\" FROM \"${flyway:defaultSchema}\".\"FormDistributionRecipient\" AS fdr WHERE CAST(fdr.\"ID\" AS TEXT) = ''{{ScopeResourceID}}'' AND fdr.\"Status\" <> ''Revoked''))"},"_meta":{"translatedBy":"generator","sourceDialect":"sqlserver","verified":true}}');
    END IF;
END $mj_flt$;

DO $mj_flt$
BEGIN
    IF EXISTS (SELECT 1 FROM ${mjSchema}."RowLevelSecurityFilter" WHERE "ID" = '7F0E0004-A1B2-4C3D-8E4F-000000000004'::uuid OR "Name" = 'MJ Forms: Respondent Own Response') THEN
        UPDATE ${mjSchema}."RowLevelSecurityFilter"
        SET "Name" = 'MJ Forms: Respondent Own Response',
            "Description" = 'Base-table Native/Native filter scoping an anonymous Form Respondent session strictly to their own resumed or non-revoked recipient FormResponse.',
            "FilterText" = '(CAST([ID] AS NVARCHAR(450)) = ''{{ScopeResourceID}}'' OR [ID] IN (SELECT [fdr].[FormResponseID] FROM [__mj_BizAppsForms].[FormDistributionRecipient] AS [fdr] WHERE CAST([fdr].[ID] AS NVARCHAR(450)) = ''{{ScopeResourceID}}'' AND [fdr].[Status] <> N''Revoked''))',
            "PlatformVariants" = '{"FilterText":{"postgresql":"((CAST(\"ID\" AS TEXT) = ''{{ScopeResourceID}}'') OR \"ID\" IN (SELECT fdr.\"FormResponseID\" FROM \"${flyway:defaultSchema}\".\"FormDistributionRecipient\" AS fdr WHERE CAST(fdr.\"ID\" AS TEXT) = ''{{ScopeResourceID}}'' AND fdr.\"Status\" <> ''Revoked''))"},"_meta":{"translatedBy":"generator","sourceDialect":"sqlserver","verified":true}}'
        WHERE "ID" = '7F0E0004-A1B2-4C3D-8E4F-000000000004'::uuid OR "Name" = 'MJ Forms: Respondent Own Response';
    ELSE
        INSERT INTO ${mjSchema}."RowLevelSecurityFilter" ("ID", "Name", "Description", "FilterText", "PlatformVariants")
        VALUES ('7F0E0004-A1B2-4C3D-8E4F-000000000004'::uuid, 'MJ Forms: Respondent Own Response', 'Base-table Native/Native filter scoping an anonymous Form Respondent session strictly to their own resumed or non-revoked recipient FormResponse.', '(CAST([ID] AS NVARCHAR(450)) = ''{{ScopeResourceID}}'' OR [ID] IN (SELECT [fdr].[FormResponseID] FROM [__mj_BizAppsForms].[FormDistributionRecipient] AS [fdr] WHERE CAST([fdr].[ID] AS NVARCHAR(450)) = ''{{ScopeResourceID}}'' AND [fdr].[Status] <> N''Revoked''))', '{"FilterText":{"postgresql":"((CAST(\"ID\" AS TEXT) = ''{{ScopeResourceID}}'') OR \"ID\" IN (SELECT fdr.\"FormResponseID\" FROM \"${flyway:defaultSchema}\".\"FormDistributionRecipient\" AS fdr WHERE CAST(fdr.\"ID\" AS TEXT) = ''{{ScopeResourceID}}'' AND fdr.\"Status\" <> ''Revoked''))"},"_meta":{"translatedBy":"generator","sourceDialect":"sqlserver","verified":true}}');
    END IF;
END $mj_flt$;

DO $mj_flt$
BEGIN
    IF EXISTS (SELECT 1 FROM ${mjSchema}."RowLevelSecurityFilter" WHERE "ID" = '7F0E0005-A1B2-4C3D-8E4F-000000000005'::uuid OR "Name" = 'MJ Forms: Respondent Own Response Answers') THEN
        UPDATE ${mjSchema}."RowLevelSecurityFilter"
        SET "Name" = 'MJ Forms: Respondent Own Response Answers',
            "Description" = 'Base-table Native/Native filter scoping an anonymous Form Respondent session strictly to answers belonging to their own FormResponse.',
            "FilterText" = '(CAST([ResponseID] AS NVARCHAR(450)) = ''{{ScopeResourceID}}'' OR [ResponseID] IN (SELECT [fdr].[FormResponseID] FROM [__mj_BizAppsForms].[FormDistributionRecipient] AS [fdr] WHERE CAST([fdr].[ID] AS NVARCHAR(450)) = ''{{ScopeResourceID}}'' AND [fdr].[Status] <> N''Revoked''))',
            "PlatformVariants" = '{"FilterText":{"postgresql":"((CAST(\"ResponseID\" AS TEXT) = ''{{ScopeResourceID}}'') OR \"ResponseID\" IN (SELECT fdr.\"FormResponseID\" FROM \"${flyway:defaultSchema}\".\"FormDistributionRecipient\" AS fdr WHERE CAST(fdr.\"ID\" AS TEXT) = ''{{ScopeResourceID}}'' AND fdr.\"Status\" <> ''Revoked''))"},"_meta":{"translatedBy":"generator","sourceDialect":"sqlserver","verified":true}}'
        WHERE "ID" = '7F0E0005-A1B2-4C3D-8E4F-000000000005'::uuid OR "Name" = 'MJ Forms: Respondent Own Response Answers';
    ELSE
        INSERT INTO ${mjSchema}."RowLevelSecurityFilter" ("ID", "Name", "Description", "FilterText", "PlatformVariants")
        VALUES ('7F0E0005-A1B2-4C3D-8E4F-000000000005'::uuid, 'MJ Forms: Respondent Own Response Answers', 'Base-table Native/Native filter scoping an anonymous Form Respondent session strictly to answers belonging to their own FormResponse.', '(CAST([ResponseID] AS NVARCHAR(450)) = ''{{ScopeResourceID}}'' OR [ResponseID] IN (SELECT [fdr].[FormResponseID] FROM [__mj_BizAppsForms].[FormDistributionRecipient] AS [fdr] WHERE CAST([fdr].[ID] AS NVARCHAR(450)) = ''{{ScopeResourceID}}'' AND [fdr].[Status] <> N''Revoked''))', '{"FilterText":{"postgresql":"((CAST(\"ResponseID\" AS TEXT) = ''{{ScopeResourceID}}'') OR \"ResponseID\" IN (SELECT fdr.\"FormResponseID\" FROM \"${flyway:defaultSchema}\".\"FormDistributionRecipient\" AS fdr WHERE CAST(fdr.\"ID\" AS TEXT) = ''{{ScopeResourceID}}'' AND fdr.\"Status\" <> ''Revoked''))"},"_meta":{"translatedBy":"generator","sourceDialect":"sqlserver","verified":true}}');
    END IF;
END $mj_flt$;

DO $mj_flt$
BEGIN
    IF EXISTS (SELECT 1 FROM ${mjSchema}."RowLevelSecurityFilter" WHERE "ID" = '79853A4E-A176-4798-ACE6-EBC859B92B89'::uuid OR "Name" = 'UI: Accessible Forms') THEN
        UPDATE ${mjSchema}."RowLevelSecurityFilter"
        SET "Name" = 'UI: Accessible Forms',
            "Description" = 'Native RecordAccessGrant read access for MJ_BizApps_Forms: Forms.',
            "FilterText" = '(
    [ID] IN (
        SELECT [rag].[RecordUUID]
        FROM [__mj].[RecordAccessGrant] AS [rag]
        INNER JOIN [__mj].[vwUserEffectivePrincipals] AS [uep]
            ON [uep].[PrincipalType] = [rag].[PrincipalType]
           AND [uep].[PrincipalID] = [rag].[PrincipalID]
        WHERE [rag].[EntityID] = ''C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8''
          AND [rag].[RecordUUID] IS NOT NULL
          AND [uep].[UserID] = ''{{UserID}}''
          AND [rag].[CanRead] = 1
          AND [uep].[MaxVisibilityTier] <= [rag].[MaxVisibilityTier]
          AND ([rag].[InheritUpHierarchy] = 1 OR [uep].[ViaHierarchy] = 0)
          AND ([rag].[ExpiresAt] IS NULL OR [rag].[ExpiresAt] > GETUTCDATE())
    )
    OR     [ID] IN (
        SELECT [rag_b].[RecordUUID]
        FROM [__mj].[RecordAccessGrant] AS [rag_b]
        WHERE [rag_b].[EntityID] = ''C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8''
          AND [rag_b].[RecordUUID] IS NOT NULL
          AND [rag_b].[CanRead] = 1
          AND ([rag_b].[ExpiresAt] IS NULL OR [rag_b].[ExpiresAt] > GETUTCDATE())
          AND (
              [rag_b].[PrincipalType] = N''Public''
              OR (
                  [rag_b].[PrincipalType] = N''Everyone''
                  AND EXISTS (
                      SELECT 1
                      FROM [__mj].[User] AS [eu]
                      WHERE [eu].[ID] = ''{{UserID}}''
                        AND [eu].[ID] <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''
                        AND ''{{IsAnonymous}}'' <> ''1''
                  )
              )
          )
    )
)',
            "PlatformVariants" = '{"FilterText":{"postgresql":"(\n    \"ID\" IN (\n        SELECT rag.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag\n        INNER JOIN \"__mj\".\"vwUserEffectivePrincipals\" AS uep\n            ON uep.\"PrincipalType\" = rag.\"PrincipalType\"\n           AND uep.\"PrincipalID\" = rag.\"PrincipalID\"\n        WHERE rag.\"EntityID\" = ''C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8''\n          AND rag.\"RecordUUID\" IS NOT NULL\n          AND uep.\"UserID\" = ''{{UserID}}''\n          AND rag.\"CanRead\" = TRUE\n          AND uep.\"MaxVisibilityTier\" <= rag.\"MaxVisibilityTier\"\n          AND (rag.\"InheritUpHierarchy\" = TRUE OR uep.\"ViaHierarchy\" = FALSE)\n          AND (rag.\"ExpiresAt\" IS NULL OR rag.\"ExpiresAt\" > NOW())\n    )\n    OR     \"ID\" IN (\n        SELECT rag_b.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag_b\n        WHERE rag_b.\"EntityID\" = ''C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8''\n          AND rag_b.\"RecordUUID\" IS NOT NULL\n          AND rag_b.\"CanRead\" = TRUE\n          AND (rag_b.\"ExpiresAt\" IS NULL OR rag_b.\"ExpiresAt\" > NOW())\n          AND (\n              rag_b.\"PrincipalType\" = ''Public''\n              OR (\n                  rag_b.\"PrincipalType\" = ''Everyone''\n                  AND EXISTS (\n                      SELECT 1\n                      FROM \"__mj\".\"User\" AS eu\n                      WHERE eu.\"ID\" = ''{{UserID}}''\n                        AND eu.\"ID\" <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''\n                        AND ''{{IsAnonymous}}'' <> ''1''\n                  )\n              )\n          )\n    )\n)"},"_meta":{"translatedBy":"generator","sourceDialect":"sqlserver","verified":true}}'
        WHERE "ID" = '79853A4E-A176-4798-ACE6-EBC859B92B89'::uuid OR "Name" = 'UI: Accessible Forms';
    ELSE
        INSERT INTO ${mjSchema}."RowLevelSecurityFilter" ("ID", "Name", "Description", "FilterText", "PlatformVariants")
        VALUES ('79853A4E-A176-4798-ACE6-EBC859B92B89'::uuid, 'UI: Accessible Forms', 'Native RecordAccessGrant read access for MJ_BizApps_Forms: Forms.', '(
    [ID] IN (
        SELECT [rag].[RecordUUID]
        FROM [__mj].[RecordAccessGrant] AS [rag]
        INNER JOIN [__mj].[vwUserEffectivePrincipals] AS [uep]
            ON [uep].[PrincipalType] = [rag].[PrincipalType]
           AND [uep].[PrincipalID] = [rag].[PrincipalID]
        WHERE [rag].[EntityID] = ''C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8''
          AND [rag].[RecordUUID] IS NOT NULL
          AND [uep].[UserID] = ''{{UserID}}''
          AND [rag].[CanRead] = 1
          AND [uep].[MaxVisibilityTier] <= [rag].[MaxVisibilityTier]
          AND ([rag].[InheritUpHierarchy] = 1 OR [uep].[ViaHierarchy] = 0)
          AND ([rag].[ExpiresAt] IS NULL OR [rag].[ExpiresAt] > GETUTCDATE())
    )
    OR     [ID] IN (
        SELECT [rag_b].[RecordUUID]
        FROM [__mj].[RecordAccessGrant] AS [rag_b]
        WHERE [rag_b].[EntityID] = ''C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8''
          AND [rag_b].[RecordUUID] IS NOT NULL
          AND [rag_b].[CanRead] = 1
          AND ([rag_b].[ExpiresAt] IS NULL OR [rag_b].[ExpiresAt] > GETUTCDATE())
          AND (
              [rag_b].[PrincipalType] = N''Public''
              OR (
                  [rag_b].[PrincipalType] = N''Everyone''
                  AND EXISTS (
                      SELECT 1
                      FROM [__mj].[User] AS [eu]
                      WHERE [eu].[ID] = ''{{UserID}}''
                        AND [eu].[ID] <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''
                        AND ''{{IsAnonymous}}'' <> ''1''
                  )
              )
          )
    )
)', '{"FilterText":{"postgresql":"(\n    \"ID\" IN (\n        SELECT rag.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag\n        INNER JOIN \"__mj\".\"vwUserEffectivePrincipals\" AS uep\n            ON uep.\"PrincipalType\" = rag.\"PrincipalType\"\n           AND uep.\"PrincipalID\" = rag.\"PrincipalID\"\n        WHERE rag.\"EntityID\" = ''C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8''\n          AND rag.\"RecordUUID\" IS NOT NULL\n          AND uep.\"UserID\" = ''{{UserID}}''\n          AND rag.\"CanRead\" = TRUE\n          AND uep.\"MaxVisibilityTier\" <= rag.\"MaxVisibilityTier\"\n          AND (rag.\"InheritUpHierarchy\" = TRUE OR uep.\"ViaHierarchy\" = FALSE)\n          AND (rag.\"ExpiresAt\" IS NULL OR rag.\"ExpiresAt\" > NOW())\n    )\n    OR     \"ID\" IN (\n        SELECT rag_b.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag_b\n        WHERE rag_b.\"EntityID\" = ''C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8''\n          AND rag_b.\"RecordUUID\" IS NOT NULL\n          AND rag_b.\"CanRead\" = TRUE\n          AND (rag_b.\"ExpiresAt\" IS NULL OR rag_b.\"ExpiresAt\" > NOW())\n          AND (\n              rag_b.\"PrincipalType\" = ''Public''\n              OR (\n                  rag_b.\"PrincipalType\" = ''Everyone''\n                  AND EXISTS (\n                      SELECT 1\n                      FROM \"__mj\".\"User\" AS eu\n                      WHERE eu.\"ID\" = ''{{UserID}}''\n                        AND eu.\"ID\" <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''\n                        AND ''{{IsAnonymous}}'' <> ''1''\n                  )\n              )\n          )\n    )\n)"},"_meta":{"translatedBy":"generator","sourceDialect":"sqlserver","verified":true}}');
    END IF;
END $mj_flt$;

DO $mj_flt$
BEGIN
    IF EXISTS (SELECT 1 FROM ${mjSchema}."RowLevelSecurityFilter" WHERE "ID" = '06C2A59F-09D5-4924-8F00-6B4513CDA010'::uuid OR "Name" = 'UI: Accessible Form Versions') THEN
        UPDATE ${mjSchema}."RowLevelSecurityFilter"
        SET "Name" = 'UI: Accessible Form Versions',
            "Description" = 'Native RecordAccessGrant read access for MJ_BizApps_Forms: Form Versions.',
            "FilterText" = '(
    [ID] IN (
        SELECT [rag].[RecordUUID]
        FROM [__mj].[RecordAccessGrant] AS [rag]
        INNER JOIN [__mj].[vwUserEffectivePrincipals] AS [uep]
            ON [uep].[PrincipalType] = [rag].[PrincipalType]
           AND [uep].[PrincipalID] = [rag].[PrincipalID]
        WHERE [rag].[EntityID] = ''622E2804-5B6D-4B43-92A4-294ADC538F50''
          AND [rag].[RecordUUID] IS NOT NULL
          AND [uep].[UserID] = ''{{UserID}}''
          AND [rag].[CanRead] = 1
          AND [uep].[MaxVisibilityTier] <= [rag].[MaxVisibilityTier]
          AND ([rag].[InheritUpHierarchy] = 1 OR [uep].[ViaHierarchy] = 0)
          AND ([rag].[ExpiresAt] IS NULL OR [rag].[ExpiresAt] > GETUTCDATE())
    )
    OR     [ID] IN (
        SELECT [rag_b].[RecordUUID]
        FROM [__mj].[RecordAccessGrant] AS [rag_b]
        WHERE [rag_b].[EntityID] = ''622E2804-5B6D-4B43-92A4-294ADC538F50''
          AND [rag_b].[RecordUUID] IS NOT NULL
          AND [rag_b].[CanRead] = 1
          AND ([rag_b].[ExpiresAt] IS NULL OR [rag_b].[ExpiresAt] > GETUTCDATE())
          AND (
              [rag_b].[PrincipalType] = N''Public''
              OR (
                  [rag_b].[PrincipalType] = N''Everyone''
                  AND EXISTS (
                      SELECT 1
                      FROM [__mj].[User] AS [eu]
                      WHERE [eu].[ID] = ''{{UserID}}''
                        AND [eu].[ID] <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''
                        AND ''{{IsAnonymous}}'' <> ''1''
                  )
              )
          )
    )
    OR     (
        [FormID] IS NOT NULL
        AND     [FormID] IN (
            SELECT [rag].[RecordUUID]
            FROM [__mj].[RecordAccessGrant] AS [rag]
            INNER JOIN [__mj].[vwUserEffectivePrincipals] AS [uep]
                ON [uep].[PrincipalType] = [rag].[PrincipalType]
               AND [uep].[PrincipalID] = [rag].[PrincipalID]
            WHERE [rag].[EntityID] = ''C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8''
              AND [rag].[RecordUUID] IS NOT NULL
              AND [uep].[UserID] = ''{{UserID}}''
              AND [rag].[CanRead] = 1
              AND [uep].[MaxVisibilityTier] <= [rag].[MaxVisibilityTier]
              AND ([rag].[InheritUpHierarchy] = 1 OR [uep].[ViaHierarchy] = 0)
              AND ([rag].[ExpiresAt] IS NULL OR [rag].[ExpiresAt] > GETUTCDATE())
        )
    )
    OR     (
        [FormID] IS NOT NULL
        AND     [FormID] IN (
            SELECT [rag_b].[RecordUUID]
            FROM [__mj].[RecordAccessGrant] AS [rag_b]
            WHERE [rag_b].[EntityID] = ''C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8''
              AND [rag_b].[RecordUUID] IS NOT NULL
              AND [rag_b].[CanRead] = 1
              AND ([rag_b].[ExpiresAt] IS NULL OR [rag_b].[ExpiresAt] > GETUTCDATE())
              AND (
                  [rag_b].[PrincipalType] = N''Public''
                  OR (
                      [rag_b].[PrincipalType] = N''Everyone''
                      AND EXISTS (
                          SELECT 1
                          FROM [__mj].[User] AS [eu]
                          WHERE [eu].[ID] = ''{{UserID}}''
                            AND [eu].[ID] <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''
                            AND ''{{IsAnonymous}}'' <> ''1''
                      )
                  )
              )
        )
    )
)',
            "PlatformVariants" = '{"FilterText":{"postgresql":"(\n    \"ID\" IN (\n        SELECT rag.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag\n        INNER JOIN \"__mj\".\"vwUserEffectivePrincipals\" AS uep\n            ON uep.\"PrincipalType\" = rag.\"PrincipalType\"\n           AND uep.\"PrincipalID\" = rag.\"PrincipalID\"\n        WHERE rag.\"EntityID\" = ''622E2804-5B6D-4B43-92A4-294ADC538F50''\n          AND rag.\"RecordUUID\" IS NOT NULL\n          AND uep.\"UserID\" = ''{{UserID}}''\n          AND rag.\"CanRead\" = TRUE\n          AND uep.\"MaxVisibilityTier\" <= rag.\"MaxVisibilityTier\"\n          AND (rag.\"InheritUpHierarchy\" = TRUE OR uep.\"ViaHierarchy\" = FALSE)\n          AND (rag.\"ExpiresAt\" IS NULL OR rag.\"ExpiresAt\" > NOW())\n    )\n    OR     \"ID\" IN (\n        SELECT rag_b.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag_b\n        WHERE rag_b.\"EntityID\" = ''622E2804-5B6D-4B43-92A4-294ADC538F50''\n          AND rag_b.\"RecordUUID\" IS NOT NULL\n          AND rag_b.\"CanRead\" = TRUE\n          AND (rag_b.\"ExpiresAt\" IS NULL OR rag_b.\"ExpiresAt\" > NOW())\n          AND (\n              rag_b.\"PrincipalType\" = ''Public''\n              OR (\n                  rag_b.\"PrincipalType\" = ''Everyone''\n                  AND EXISTS (\n                      SELECT 1\n                      FROM \"__mj\".\"User\" AS eu\n                      WHERE eu.\"ID\" = ''{{UserID}}''\n                        AND eu.\"ID\" <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''\n                        AND ''{{IsAnonymous}}'' <> ''1''\n                  )\n              )\n          )\n    )\n    OR     (\n        \"FormID\" IS NOT NULL\n        AND     \"FormID\" IN (\n            SELECT rag.\"RecordUUID\"\n            FROM \"__mj\".\"RecordAccessGrant\" AS rag\n            INNER JOIN \"__mj\".\"vwUserEffectivePrincipals\" AS uep\n                ON uep.\"PrincipalType\" = rag.\"PrincipalType\"\n               AND uep.\"PrincipalID\" = rag.\"PrincipalID\"\n            WHERE rag.\"EntityID\" = ''C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8''\n              AND rag.\"RecordUUID\" IS NOT NULL\n              AND uep.\"UserID\" = ''{{UserID}}''\n              AND rag.\"CanRead\" = TRUE\n              AND uep.\"MaxVisibilityTier\" <= rag.\"MaxVisibilityTier\"\n              AND (rag.\"InheritUpHierarchy\" = TRUE OR uep.\"ViaHierarchy\" = FALSE)\n              AND (rag.\"ExpiresAt\" IS NULL OR rag.\"ExpiresAt\" > NOW())\n        )\n    )\n    OR     (\n        \"FormID\" IS NOT NULL\n        AND     \"FormID\" IN (\n            SELECT rag_b.\"RecordUUID\"\n            FROM \"__mj\".\"RecordAccessGrant\" AS rag_b\n            WHERE rag_b.\"EntityID\" = ''C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8''\n              AND rag_b.\"RecordUUID\" IS NOT NULL\n              AND rag_b.\"CanRead\" = TRUE\n              AND (rag_b.\"ExpiresAt\" IS NULL OR rag_b.\"ExpiresAt\" > NOW())\n              AND (\n                  rag_b.\"PrincipalType\" = ''Public''\n                  OR (\n                      rag_b.\"PrincipalType\" = ''Everyone''\n                      AND EXISTS (\n                          SELECT 1\n                          FROM \"__mj\".\"User\" AS eu\n                          WHERE eu.\"ID\" = ''{{UserID}}''\n                            AND eu.\"ID\" <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''\n                            AND ''{{IsAnonymous}}'' <> ''1''\n                      )\n                  )\n              )\n        )\n    )\n)"},"_meta":{"translatedBy":"generator","sourceDialect":"sqlserver","verified":true}}'
        WHERE "ID" = '06C2A59F-09D5-4924-8F00-6B4513CDA010'::uuid OR "Name" = 'UI: Accessible Form Versions';
    ELSE
        INSERT INTO ${mjSchema}."RowLevelSecurityFilter" ("ID", "Name", "Description", "FilterText", "PlatformVariants")
        VALUES ('06C2A59F-09D5-4924-8F00-6B4513CDA010'::uuid, 'UI: Accessible Form Versions', 'Native RecordAccessGrant read access for MJ_BizApps_Forms: Form Versions.', '(
    [ID] IN (
        SELECT [rag].[RecordUUID]
        FROM [__mj].[RecordAccessGrant] AS [rag]
        INNER JOIN [__mj].[vwUserEffectivePrincipals] AS [uep]
            ON [uep].[PrincipalType] = [rag].[PrincipalType]
           AND [uep].[PrincipalID] = [rag].[PrincipalID]
        WHERE [rag].[EntityID] = ''622E2804-5B6D-4B43-92A4-294ADC538F50''
          AND [rag].[RecordUUID] IS NOT NULL
          AND [uep].[UserID] = ''{{UserID}}''
          AND [rag].[CanRead] = 1
          AND [uep].[MaxVisibilityTier] <= [rag].[MaxVisibilityTier]
          AND ([rag].[InheritUpHierarchy] = 1 OR [uep].[ViaHierarchy] = 0)
          AND ([rag].[ExpiresAt] IS NULL OR [rag].[ExpiresAt] > GETUTCDATE())
    )
    OR     [ID] IN (
        SELECT [rag_b].[RecordUUID]
        FROM [__mj].[RecordAccessGrant] AS [rag_b]
        WHERE [rag_b].[EntityID] = ''622E2804-5B6D-4B43-92A4-294ADC538F50''
          AND [rag_b].[RecordUUID] IS NOT NULL
          AND [rag_b].[CanRead] = 1
          AND ([rag_b].[ExpiresAt] IS NULL OR [rag_b].[ExpiresAt] > GETUTCDATE())
          AND (
              [rag_b].[PrincipalType] = N''Public''
              OR (
                  [rag_b].[PrincipalType] = N''Everyone''
                  AND EXISTS (
                      SELECT 1
                      FROM [__mj].[User] AS [eu]
                      WHERE [eu].[ID] = ''{{UserID}}''
                        AND [eu].[ID] <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''
                        AND ''{{IsAnonymous}}'' <> ''1''
                  )
              )
          )
    )
    OR     (
        [FormID] IS NOT NULL
        AND     [FormID] IN (
            SELECT [rag].[RecordUUID]
            FROM [__mj].[RecordAccessGrant] AS [rag]
            INNER JOIN [__mj].[vwUserEffectivePrincipals] AS [uep]
                ON [uep].[PrincipalType] = [rag].[PrincipalType]
               AND [uep].[PrincipalID] = [rag].[PrincipalID]
            WHERE [rag].[EntityID] = ''C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8''
              AND [rag].[RecordUUID] IS NOT NULL
              AND [uep].[UserID] = ''{{UserID}}''
              AND [rag].[CanRead] = 1
              AND [uep].[MaxVisibilityTier] <= [rag].[MaxVisibilityTier]
              AND ([rag].[InheritUpHierarchy] = 1 OR [uep].[ViaHierarchy] = 0)
              AND ([rag].[ExpiresAt] IS NULL OR [rag].[ExpiresAt] > GETUTCDATE())
        )
    )
    OR     (
        [FormID] IS NOT NULL
        AND     [FormID] IN (
            SELECT [rag_b].[RecordUUID]
            FROM [__mj].[RecordAccessGrant] AS [rag_b]
            WHERE [rag_b].[EntityID] = ''C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8''
              AND [rag_b].[RecordUUID] IS NOT NULL
              AND [rag_b].[CanRead] = 1
              AND ([rag_b].[ExpiresAt] IS NULL OR [rag_b].[ExpiresAt] > GETUTCDATE())
              AND (
                  [rag_b].[PrincipalType] = N''Public''
                  OR (
                      [rag_b].[PrincipalType] = N''Everyone''
                      AND EXISTS (
                          SELECT 1
                          FROM [__mj].[User] AS [eu]
                          WHERE [eu].[ID] = ''{{UserID}}''
                            AND [eu].[ID] <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''
                            AND ''{{IsAnonymous}}'' <> ''1''
                      )
                  )
              )
        )
    )
)', '{"FilterText":{"postgresql":"(\n    \"ID\" IN (\n        SELECT rag.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag\n        INNER JOIN \"__mj\".\"vwUserEffectivePrincipals\" AS uep\n            ON uep.\"PrincipalType\" = rag.\"PrincipalType\"\n           AND uep.\"PrincipalID\" = rag.\"PrincipalID\"\n        WHERE rag.\"EntityID\" = ''622E2804-5B6D-4B43-92A4-294ADC538F50''\n          AND rag.\"RecordUUID\" IS NOT NULL\n          AND uep.\"UserID\" = ''{{UserID}}''\n          AND rag.\"CanRead\" = TRUE\n          AND uep.\"MaxVisibilityTier\" <= rag.\"MaxVisibilityTier\"\n          AND (rag.\"InheritUpHierarchy\" = TRUE OR uep.\"ViaHierarchy\" = FALSE)\n          AND (rag.\"ExpiresAt\" IS NULL OR rag.\"ExpiresAt\" > NOW())\n    )\n    OR     \"ID\" IN (\n        SELECT rag_b.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag_b\n        WHERE rag_b.\"EntityID\" = ''622E2804-5B6D-4B43-92A4-294ADC538F50''\n          AND rag_b.\"RecordUUID\" IS NOT NULL\n          AND rag_b.\"CanRead\" = TRUE\n          AND (rag_b.\"ExpiresAt\" IS NULL OR rag_b.\"ExpiresAt\" > NOW())\n          AND (\n              rag_b.\"PrincipalType\" = ''Public''\n              OR (\n                  rag_b.\"PrincipalType\" = ''Everyone''\n                  AND EXISTS (\n                      SELECT 1\n                      FROM \"__mj\".\"User\" AS eu\n                      WHERE eu.\"ID\" = ''{{UserID}}''\n                        AND eu.\"ID\" <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''\n                        AND ''{{IsAnonymous}}'' <> ''1''\n                  )\n              )\n          )\n    )\n    OR     (\n        \"FormID\" IS NOT NULL\n        AND     \"FormID\" IN (\n            SELECT rag.\"RecordUUID\"\n            FROM \"__mj\".\"RecordAccessGrant\" AS rag\n            INNER JOIN \"__mj\".\"vwUserEffectivePrincipals\" AS uep\n                ON uep.\"PrincipalType\" = rag.\"PrincipalType\"\n               AND uep.\"PrincipalID\" = rag.\"PrincipalID\"\n            WHERE rag.\"EntityID\" = ''C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8''\n              AND rag.\"RecordUUID\" IS NOT NULL\n              AND uep.\"UserID\" = ''{{UserID}}''\n              AND rag.\"CanRead\" = TRUE\n              AND uep.\"MaxVisibilityTier\" <= rag.\"MaxVisibilityTier\"\n              AND (rag.\"InheritUpHierarchy\" = TRUE OR uep.\"ViaHierarchy\" = FALSE)\n              AND (rag.\"ExpiresAt\" IS NULL OR rag.\"ExpiresAt\" > NOW())\n        )\n    )\n    OR     (\n        \"FormID\" IS NOT NULL\n        AND     \"FormID\" IN (\n            SELECT rag_b.\"RecordUUID\"\n            FROM \"__mj\".\"RecordAccessGrant\" AS rag_b\n            WHERE rag_b.\"EntityID\" = ''C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8''\n              AND rag_b.\"RecordUUID\" IS NOT NULL\n              AND rag_b.\"CanRead\" = TRUE\n              AND (rag_b.\"ExpiresAt\" IS NULL OR rag_b.\"ExpiresAt\" > NOW())\n              AND (\n                  rag_b.\"PrincipalType\" = ''Public''\n                  OR (\n                      rag_b.\"PrincipalType\" = ''Everyone''\n                      AND EXISTS (\n                          SELECT 1\n                          FROM \"__mj\".\"User\" AS eu\n                          WHERE eu.\"ID\" = ''{{UserID}}''\n                            AND eu.\"ID\" <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''\n                            AND ''{{IsAnonymous}}'' <> ''1''\n                      )\n                  )\n              )\n        )\n    )\n)"},"_meta":{"translatedBy":"generator","sourceDialect":"sqlserver","verified":true}}');
    END IF;
END $mj_flt$;

DO $mj_flt$
BEGIN
    IF EXISTS (SELECT 1 FROM ${mjSchema}."RowLevelSecurityFilter" WHERE "ID" = 'DDA723B6-C72A-4EB4-AAF5-31AC4D51DB80'::uuid OR "Name" = 'UI: Accessible Form Pages') THEN
        UPDATE ${mjSchema}."RowLevelSecurityFilter"
        SET "Name" = 'UI: Accessible Form Pages',
            "Description" = 'Native RecordAccessGrant read access for MJ_BizApps_Forms: Form Pages.',
            "FilterText" = '(
    [ID] IN (
        SELECT [rag].[RecordUUID]
        FROM [__mj].[RecordAccessGrant] AS [rag]
        INNER JOIN [__mj].[vwUserEffectivePrincipals] AS [uep]
            ON [uep].[PrincipalType] = [rag].[PrincipalType]
           AND [uep].[PrincipalID] = [rag].[PrincipalID]
        WHERE [rag].[EntityID] = ''A3BFAA2D-3158-4EED-9934-76D1E35D20F6''
          AND [rag].[RecordUUID] IS NOT NULL
          AND [uep].[UserID] = ''{{UserID}}''
          AND [rag].[CanRead] = 1
          AND [uep].[MaxVisibilityTier] <= [rag].[MaxVisibilityTier]
          AND ([rag].[InheritUpHierarchy] = 1 OR [uep].[ViaHierarchy] = 0)
          AND ([rag].[ExpiresAt] IS NULL OR [rag].[ExpiresAt] > GETUTCDATE())
    )
    OR     [ID] IN (
        SELECT [rag_b].[RecordUUID]
        FROM [__mj].[RecordAccessGrant] AS [rag_b]
        WHERE [rag_b].[EntityID] = ''A3BFAA2D-3158-4EED-9934-76D1E35D20F6''
          AND [rag_b].[RecordUUID] IS NOT NULL
          AND [rag_b].[CanRead] = 1
          AND ([rag_b].[ExpiresAt] IS NULL OR [rag_b].[ExpiresAt] > GETUTCDATE())
          AND (
              [rag_b].[PrincipalType] = N''Public''
              OR (
                  [rag_b].[PrincipalType] = N''Everyone''
                  AND EXISTS (
                      SELECT 1
                      FROM [__mj].[User] AS [eu]
                      WHERE [eu].[ID] = ''{{UserID}}''
                        AND [eu].[ID] <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''
                        AND ''{{IsAnonymous}}'' <> ''1''
                  )
              )
          )
    )
    OR     (
        [FormID] IS NOT NULL
        AND     [FormID] IN (
            SELECT [rag].[RecordUUID]
            FROM [__mj].[RecordAccessGrant] AS [rag]
            INNER JOIN [__mj].[vwUserEffectivePrincipals] AS [uep]
                ON [uep].[PrincipalType] = [rag].[PrincipalType]
               AND [uep].[PrincipalID] = [rag].[PrincipalID]
            WHERE [rag].[EntityID] = ''C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8''
              AND [rag].[RecordUUID] IS NOT NULL
              AND [uep].[UserID] = ''{{UserID}}''
              AND [rag].[CanRead] = 1
              AND [uep].[MaxVisibilityTier] <= [rag].[MaxVisibilityTier]
              AND ([rag].[InheritUpHierarchy] = 1 OR [uep].[ViaHierarchy] = 0)
              AND ([rag].[ExpiresAt] IS NULL OR [rag].[ExpiresAt] > GETUTCDATE())
        )
    )
    OR     (
        [FormID] IS NOT NULL
        AND     [FormID] IN (
            SELECT [rag_b].[RecordUUID]
            FROM [__mj].[RecordAccessGrant] AS [rag_b]
            WHERE [rag_b].[EntityID] = ''C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8''
              AND [rag_b].[RecordUUID] IS NOT NULL
              AND [rag_b].[CanRead] = 1
              AND ([rag_b].[ExpiresAt] IS NULL OR [rag_b].[ExpiresAt] > GETUTCDATE())
              AND (
                  [rag_b].[PrincipalType] = N''Public''
                  OR (
                      [rag_b].[PrincipalType] = N''Everyone''
                      AND EXISTS (
                          SELECT 1
                          FROM [__mj].[User] AS [eu]
                          WHERE [eu].[ID] = ''{{UserID}}''
                            AND [eu].[ID] <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''
                            AND ''{{IsAnonymous}}'' <> ''1''
                      )
                  )
              )
        )
    )
)',
            "PlatformVariants" = '{"FilterText":{"postgresql":"(\n    \"ID\" IN (\n        SELECT rag.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag\n        INNER JOIN \"__mj\".\"vwUserEffectivePrincipals\" AS uep\n            ON uep.\"PrincipalType\" = rag.\"PrincipalType\"\n           AND uep.\"PrincipalID\" = rag.\"PrincipalID\"\n        WHERE rag.\"EntityID\" = ''A3BFAA2D-3158-4EED-9934-76D1E35D20F6''\n          AND rag.\"RecordUUID\" IS NOT NULL\n          AND uep.\"UserID\" = ''{{UserID}}''\n          AND rag.\"CanRead\" = TRUE\n          AND uep.\"MaxVisibilityTier\" <= rag.\"MaxVisibilityTier\"\n          AND (rag.\"InheritUpHierarchy\" = TRUE OR uep.\"ViaHierarchy\" = FALSE)\n          AND (rag.\"ExpiresAt\" IS NULL OR rag.\"ExpiresAt\" > NOW())\n    )\n    OR     \"ID\" IN (\n        SELECT rag_b.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag_b\n        WHERE rag_b.\"EntityID\" = ''A3BFAA2D-3158-4EED-9934-76D1E35D20F6''\n          AND rag_b.\"RecordUUID\" IS NOT NULL\n          AND rag_b.\"CanRead\" = TRUE\n          AND (rag_b.\"ExpiresAt\" IS NULL OR rag_b.\"ExpiresAt\" > NOW())\n          AND (\n              rag_b.\"PrincipalType\" = ''Public''\n              OR (\n                  rag_b.\"PrincipalType\" = ''Everyone''\n                  AND EXISTS (\n                      SELECT 1\n                      FROM \"__mj\".\"User\" AS eu\n                      WHERE eu.\"ID\" = ''{{UserID}}''\n                        AND eu.\"ID\" <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''\n                        AND ''{{IsAnonymous}}'' <> ''1''\n                  )\n              )\n          )\n    )\n    OR     (\n        \"FormID\" IS NOT NULL\n        AND     \"FormID\" IN (\n            SELECT rag.\"RecordUUID\"\n            FROM \"__mj\".\"RecordAccessGrant\" AS rag\n            INNER JOIN \"__mj\".\"vwUserEffectivePrincipals\" AS uep\n                ON uep.\"PrincipalType\" = rag.\"PrincipalType\"\n               AND uep.\"PrincipalID\" = rag.\"PrincipalID\"\n            WHERE rag.\"EntityID\" = ''C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8''\n              AND rag.\"RecordUUID\" IS NOT NULL\n              AND uep.\"UserID\" = ''{{UserID}}''\n              AND rag.\"CanRead\" = TRUE\n              AND uep.\"MaxVisibilityTier\" <= rag.\"MaxVisibilityTier\"\n              AND (rag.\"InheritUpHierarchy\" = TRUE OR uep.\"ViaHierarchy\" = FALSE)\n              AND (rag.\"ExpiresAt\" IS NULL OR rag.\"ExpiresAt\" > NOW())\n        )\n    )\n    OR     (\n        \"FormID\" IS NOT NULL\n        AND     \"FormID\" IN (\n            SELECT rag_b.\"RecordUUID\"\n            FROM \"__mj\".\"RecordAccessGrant\" AS rag_b\n            WHERE rag_b.\"EntityID\" = ''C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8''\n              AND rag_b.\"RecordUUID\" IS NOT NULL\n              AND rag_b.\"CanRead\" = TRUE\n              AND (rag_b.\"ExpiresAt\" IS NULL OR rag_b.\"ExpiresAt\" > NOW())\n              AND (\n                  rag_b.\"PrincipalType\" = ''Public''\n                  OR (\n                      rag_b.\"PrincipalType\" = ''Everyone''\n                      AND EXISTS (\n                          SELECT 1\n                          FROM \"__mj\".\"User\" AS eu\n                          WHERE eu.\"ID\" = ''{{UserID}}''\n                            AND eu.\"ID\" <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''\n                            AND ''{{IsAnonymous}}'' <> ''1''\n                      )\n                  )\n              )\n        )\n    )\n)"},"_meta":{"translatedBy":"generator","sourceDialect":"sqlserver","verified":true}}'
        WHERE "ID" = 'DDA723B6-C72A-4EB4-AAF5-31AC4D51DB80'::uuid OR "Name" = 'UI: Accessible Form Pages';
    ELSE
        INSERT INTO ${mjSchema}."RowLevelSecurityFilter" ("ID", "Name", "Description", "FilterText", "PlatformVariants")
        VALUES ('DDA723B6-C72A-4EB4-AAF5-31AC4D51DB80'::uuid, 'UI: Accessible Form Pages', 'Native RecordAccessGrant read access for MJ_BizApps_Forms: Form Pages.', '(
    [ID] IN (
        SELECT [rag].[RecordUUID]
        FROM [__mj].[RecordAccessGrant] AS [rag]
        INNER JOIN [__mj].[vwUserEffectivePrincipals] AS [uep]
            ON [uep].[PrincipalType] = [rag].[PrincipalType]
           AND [uep].[PrincipalID] = [rag].[PrincipalID]
        WHERE [rag].[EntityID] = ''A3BFAA2D-3158-4EED-9934-76D1E35D20F6''
          AND [rag].[RecordUUID] IS NOT NULL
          AND [uep].[UserID] = ''{{UserID}}''
          AND [rag].[CanRead] = 1
          AND [uep].[MaxVisibilityTier] <= [rag].[MaxVisibilityTier]
          AND ([rag].[InheritUpHierarchy] = 1 OR [uep].[ViaHierarchy] = 0)
          AND ([rag].[ExpiresAt] IS NULL OR [rag].[ExpiresAt] > GETUTCDATE())
    )
    OR     [ID] IN (
        SELECT [rag_b].[RecordUUID]
        FROM [__mj].[RecordAccessGrant] AS [rag_b]
        WHERE [rag_b].[EntityID] = ''A3BFAA2D-3158-4EED-9934-76D1E35D20F6''
          AND [rag_b].[RecordUUID] IS NOT NULL
          AND [rag_b].[CanRead] = 1
          AND ([rag_b].[ExpiresAt] IS NULL OR [rag_b].[ExpiresAt] > GETUTCDATE())
          AND (
              [rag_b].[PrincipalType] = N''Public''
              OR (
                  [rag_b].[PrincipalType] = N''Everyone''
                  AND EXISTS (
                      SELECT 1
                      FROM [__mj].[User] AS [eu]
                      WHERE [eu].[ID] = ''{{UserID}}''
                        AND [eu].[ID] <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''
                        AND ''{{IsAnonymous}}'' <> ''1''
                  )
              )
          )
    )
    OR     (
        [FormID] IS NOT NULL
        AND     [FormID] IN (
            SELECT [rag].[RecordUUID]
            FROM [__mj].[RecordAccessGrant] AS [rag]
            INNER JOIN [__mj].[vwUserEffectivePrincipals] AS [uep]
                ON [uep].[PrincipalType] = [rag].[PrincipalType]
               AND [uep].[PrincipalID] = [rag].[PrincipalID]
            WHERE [rag].[EntityID] = ''C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8''
              AND [rag].[RecordUUID] IS NOT NULL
              AND [uep].[UserID] = ''{{UserID}}''
              AND [rag].[CanRead] = 1
              AND [uep].[MaxVisibilityTier] <= [rag].[MaxVisibilityTier]
              AND ([rag].[InheritUpHierarchy] = 1 OR [uep].[ViaHierarchy] = 0)
              AND ([rag].[ExpiresAt] IS NULL OR [rag].[ExpiresAt] > GETUTCDATE())
        )
    )
    OR     (
        [FormID] IS NOT NULL
        AND     [FormID] IN (
            SELECT [rag_b].[RecordUUID]
            FROM [__mj].[RecordAccessGrant] AS [rag_b]
            WHERE [rag_b].[EntityID] = ''C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8''
              AND [rag_b].[RecordUUID] IS NOT NULL
              AND [rag_b].[CanRead] = 1
              AND ([rag_b].[ExpiresAt] IS NULL OR [rag_b].[ExpiresAt] > GETUTCDATE())
              AND (
                  [rag_b].[PrincipalType] = N''Public''
                  OR (
                      [rag_b].[PrincipalType] = N''Everyone''
                      AND EXISTS (
                          SELECT 1
                          FROM [__mj].[User] AS [eu]
                          WHERE [eu].[ID] = ''{{UserID}}''
                            AND [eu].[ID] <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''
                            AND ''{{IsAnonymous}}'' <> ''1''
                      )
                  )
              )
        )
    )
)', '{"FilterText":{"postgresql":"(\n    \"ID\" IN (\n        SELECT rag.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag\n        INNER JOIN \"__mj\".\"vwUserEffectivePrincipals\" AS uep\n            ON uep.\"PrincipalType\" = rag.\"PrincipalType\"\n           AND uep.\"PrincipalID\" = rag.\"PrincipalID\"\n        WHERE rag.\"EntityID\" = ''A3BFAA2D-3158-4EED-9934-76D1E35D20F6''\n          AND rag.\"RecordUUID\" IS NOT NULL\n          AND uep.\"UserID\" = ''{{UserID}}''\n          AND rag.\"CanRead\" = TRUE\n          AND uep.\"MaxVisibilityTier\" <= rag.\"MaxVisibilityTier\"\n          AND (rag.\"InheritUpHierarchy\" = TRUE OR uep.\"ViaHierarchy\" = FALSE)\n          AND (rag.\"ExpiresAt\" IS NULL OR rag.\"ExpiresAt\" > NOW())\n    )\n    OR     \"ID\" IN (\n        SELECT rag_b.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag_b\n        WHERE rag_b.\"EntityID\" = ''A3BFAA2D-3158-4EED-9934-76D1E35D20F6''\n          AND rag_b.\"RecordUUID\" IS NOT NULL\n          AND rag_b.\"CanRead\" = TRUE\n          AND (rag_b.\"ExpiresAt\" IS NULL OR rag_b.\"ExpiresAt\" > NOW())\n          AND (\n              rag_b.\"PrincipalType\" = ''Public''\n              OR (\n                  rag_b.\"PrincipalType\" = ''Everyone''\n                  AND EXISTS (\n                      SELECT 1\n                      FROM \"__mj\".\"User\" AS eu\n                      WHERE eu.\"ID\" = ''{{UserID}}''\n                        AND eu.\"ID\" <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''\n                        AND ''{{IsAnonymous}}'' <> ''1''\n                  )\n              )\n          )\n    )\n    OR     (\n        \"FormID\" IS NOT NULL\n        AND     \"FormID\" IN (\n            SELECT rag.\"RecordUUID\"\n            FROM \"__mj\".\"RecordAccessGrant\" AS rag\n            INNER JOIN \"__mj\".\"vwUserEffectivePrincipals\" AS uep\n                ON uep.\"PrincipalType\" = rag.\"PrincipalType\"\n               AND uep.\"PrincipalID\" = rag.\"PrincipalID\"\n            WHERE rag.\"EntityID\" = ''C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8''\n              AND rag.\"RecordUUID\" IS NOT NULL\n              AND uep.\"UserID\" = ''{{UserID}}''\n              AND rag.\"CanRead\" = TRUE\n              AND uep.\"MaxVisibilityTier\" <= rag.\"MaxVisibilityTier\"\n              AND (rag.\"InheritUpHierarchy\" = TRUE OR uep.\"ViaHierarchy\" = FALSE)\n              AND (rag.\"ExpiresAt\" IS NULL OR rag.\"ExpiresAt\" > NOW())\n        )\n    )\n    OR     (\n        \"FormID\" IS NOT NULL\n        AND     \"FormID\" IN (\n            SELECT rag_b.\"RecordUUID\"\n            FROM \"__mj\".\"RecordAccessGrant\" AS rag_b\n            WHERE rag_b.\"EntityID\" = ''C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8''\n              AND rag_b.\"RecordUUID\" IS NOT NULL\n              AND rag_b.\"CanRead\" = TRUE\n              AND (rag_b.\"ExpiresAt\" IS NULL OR rag_b.\"ExpiresAt\" > NOW())\n              AND (\n                  rag_b.\"PrincipalType\" = ''Public''\n                  OR (\n                      rag_b.\"PrincipalType\" = ''Everyone''\n                      AND EXISTS (\n                          SELECT 1\n                          FROM \"__mj\".\"User\" AS eu\n                          WHERE eu.\"ID\" = ''{{UserID}}''\n                            AND eu.\"ID\" <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''\n                            AND ''{{IsAnonymous}}'' <> ''1''\n                      )\n                  )\n              )\n        )\n    )\n)"},"_meta":{"translatedBy":"generator","sourceDialect":"sqlserver","verified":true}}');
    END IF;
END $mj_flt$;

DO $mj_flt$
BEGIN
    IF EXISTS (SELECT 1 FROM ${mjSchema}."RowLevelSecurityFilter" WHERE "ID" = '920894ED-C1B8-46A2-854B-974C8D68CCE2'::uuid OR "Name" = 'UI: Accessible Form Questions') THEN
        UPDATE ${mjSchema}."RowLevelSecurityFilter"
        SET "Name" = 'UI: Accessible Form Questions',
            "Description" = 'Native RecordAccessGrant read access for MJ_BizApps_Forms: Form Questions.',
            "FilterText" = '(
    [ID] IN (
        SELECT [rag].[RecordUUID]
        FROM [__mj].[RecordAccessGrant] AS [rag]
        INNER JOIN [__mj].[vwUserEffectivePrincipals] AS [uep]
            ON [uep].[PrincipalType] = [rag].[PrincipalType]
           AND [uep].[PrincipalID] = [rag].[PrincipalID]
        WHERE [rag].[EntityID] = ''C396B99F-0677-47F8-BAEF-BCB08DE5CF97''
          AND [rag].[RecordUUID] IS NOT NULL
          AND [uep].[UserID] = ''{{UserID}}''
          AND [rag].[CanRead] = 1
          AND [uep].[MaxVisibilityTier] <= [rag].[MaxVisibilityTier]
          AND ([rag].[InheritUpHierarchy] = 1 OR [uep].[ViaHierarchy] = 0)
          AND ([rag].[ExpiresAt] IS NULL OR [rag].[ExpiresAt] > GETUTCDATE())
    )
    OR     [ID] IN (
        SELECT [rag_b].[RecordUUID]
        FROM [__mj].[RecordAccessGrant] AS [rag_b]
        WHERE [rag_b].[EntityID] = ''C396B99F-0677-47F8-BAEF-BCB08DE5CF97''
          AND [rag_b].[RecordUUID] IS NOT NULL
          AND [rag_b].[CanRead] = 1
          AND ([rag_b].[ExpiresAt] IS NULL OR [rag_b].[ExpiresAt] > GETUTCDATE())
          AND (
              [rag_b].[PrincipalType] = N''Public''
              OR (
                  [rag_b].[PrincipalType] = N''Everyone''
                  AND EXISTS (
                      SELECT 1
                      FROM [__mj].[User] AS [eu]
                      WHERE [eu].[ID] = ''{{UserID}}''
                        AND [eu].[ID] <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''
                        AND ''{{IsAnonymous}}'' <> ''1''
                  )
              )
          )
    )
    OR     (
        [FormID] IS NOT NULL
        AND     [FormID] IN (
            SELECT [rag].[RecordUUID]
            FROM [__mj].[RecordAccessGrant] AS [rag]
            INNER JOIN [__mj].[vwUserEffectivePrincipals] AS [uep]
                ON [uep].[PrincipalType] = [rag].[PrincipalType]
               AND [uep].[PrincipalID] = [rag].[PrincipalID]
            WHERE [rag].[EntityID] = ''C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8''
              AND [rag].[RecordUUID] IS NOT NULL
              AND [uep].[UserID] = ''{{UserID}}''
              AND [rag].[CanRead] = 1
              AND [uep].[MaxVisibilityTier] <= [rag].[MaxVisibilityTier]
              AND ([rag].[InheritUpHierarchy] = 1 OR [uep].[ViaHierarchy] = 0)
              AND ([rag].[ExpiresAt] IS NULL OR [rag].[ExpiresAt] > GETUTCDATE())
        )
    )
    OR     (
        [FormID] IS NOT NULL
        AND     [FormID] IN (
            SELECT [rag_b].[RecordUUID]
            FROM [__mj].[RecordAccessGrant] AS [rag_b]
            WHERE [rag_b].[EntityID] = ''C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8''
              AND [rag_b].[RecordUUID] IS NOT NULL
              AND [rag_b].[CanRead] = 1
              AND ([rag_b].[ExpiresAt] IS NULL OR [rag_b].[ExpiresAt] > GETUTCDATE())
              AND (
                  [rag_b].[PrincipalType] = N''Public''
                  OR (
                      [rag_b].[PrincipalType] = N''Everyone''
                      AND EXISTS (
                          SELECT 1
                          FROM [__mj].[User] AS [eu]
                          WHERE [eu].[ID] = ''{{UserID}}''
                            AND [eu].[ID] <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''
                            AND ''{{IsAnonymous}}'' <> ''1''
                      )
                  )
              )
        )
    )
)',
            "PlatformVariants" = '{"FilterText":{"postgresql":"(\n    \"ID\" IN (\n        SELECT rag.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag\n        INNER JOIN \"__mj\".\"vwUserEffectivePrincipals\" AS uep\n            ON uep.\"PrincipalType\" = rag.\"PrincipalType\"\n           AND uep.\"PrincipalID\" = rag.\"PrincipalID\"\n        WHERE rag.\"EntityID\" = ''C396B99F-0677-47F8-BAEF-BCB08DE5CF97''\n          AND rag.\"RecordUUID\" IS NOT NULL\n          AND uep.\"UserID\" = ''{{UserID}}''\n          AND rag.\"CanRead\" = TRUE\n          AND uep.\"MaxVisibilityTier\" <= rag.\"MaxVisibilityTier\"\n          AND (rag.\"InheritUpHierarchy\" = TRUE OR uep.\"ViaHierarchy\" = FALSE)\n          AND (rag.\"ExpiresAt\" IS NULL OR rag.\"ExpiresAt\" > NOW())\n    )\n    OR     \"ID\" IN (\n        SELECT rag_b.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag_b\n        WHERE rag_b.\"EntityID\" = ''C396B99F-0677-47F8-BAEF-BCB08DE5CF97''\n          AND rag_b.\"RecordUUID\" IS NOT NULL\n          AND rag_b.\"CanRead\" = TRUE\n          AND (rag_b.\"ExpiresAt\" IS NULL OR rag_b.\"ExpiresAt\" > NOW())\n          AND (\n              rag_b.\"PrincipalType\" = ''Public''\n              OR (\n                  rag_b.\"PrincipalType\" = ''Everyone''\n                  AND EXISTS (\n                      SELECT 1\n                      FROM \"__mj\".\"User\" AS eu\n                      WHERE eu.\"ID\" = ''{{UserID}}''\n                        AND eu.\"ID\" <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''\n                        AND ''{{IsAnonymous}}'' <> ''1''\n                  )\n              )\n          )\n    )\n    OR     (\n        \"FormID\" IS NOT NULL\n        AND     \"FormID\" IN (\n            SELECT rag.\"RecordUUID\"\n            FROM \"__mj\".\"RecordAccessGrant\" AS rag\n            INNER JOIN \"__mj\".\"vwUserEffectivePrincipals\" AS uep\n                ON uep.\"PrincipalType\" = rag.\"PrincipalType\"\n               AND uep.\"PrincipalID\" = rag.\"PrincipalID\"\n            WHERE rag.\"EntityID\" = ''C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8''\n              AND rag.\"RecordUUID\" IS NOT NULL\n              AND uep.\"UserID\" = ''{{UserID}}''\n              AND rag.\"CanRead\" = TRUE\n              AND uep.\"MaxVisibilityTier\" <= rag.\"MaxVisibilityTier\"\n              AND (rag.\"InheritUpHierarchy\" = TRUE OR uep.\"ViaHierarchy\" = FALSE)\n              AND (rag.\"ExpiresAt\" IS NULL OR rag.\"ExpiresAt\" > NOW())\n        )\n    )\n    OR     (\n        \"FormID\" IS NOT NULL\n        AND     \"FormID\" IN (\n            SELECT rag_b.\"RecordUUID\"\n            FROM \"__mj\".\"RecordAccessGrant\" AS rag_b\n            WHERE rag_b.\"EntityID\" = ''C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8''\n              AND rag_b.\"RecordUUID\" IS NOT NULL\n              AND rag_b.\"CanRead\" = TRUE\n              AND (rag_b.\"ExpiresAt\" IS NULL OR rag_b.\"ExpiresAt\" > NOW())\n              AND (\n                  rag_b.\"PrincipalType\" = ''Public''\n                  OR (\n                      rag_b.\"PrincipalType\" = ''Everyone''\n                      AND EXISTS (\n                          SELECT 1\n                          FROM \"__mj\".\"User\" AS eu\n                          WHERE eu.\"ID\" = ''{{UserID}}''\n                            AND eu.\"ID\" <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''\n                            AND ''{{IsAnonymous}}'' <> ''1''\n                      )\n                  )\n              )\n        )\n    )\n)"},"_meta":{"translatedBy":"generator","sourceDialect":"sqlserver","verified":true}}'
        WHERE "ID" = '920894ED-C1B8-46A2-854B-974C8D68CCE2'::uuid OR "Name" = 'UI: Accessible Form Questions';
    ELSE
        INSERT INTO ${mjSchema}."RowLevelSecurityFilter" ("ID", "Name", "Description", "FilterText", "PlatformVariants")
        VALUES ('920894ED-C1B8-46A2-854B-974C8D68CCE2'::uuid, 'UI: Accessible Form Questions', 'Native RecordAccessGrant read access for MJ_BizApps_Forms: Form Questions.', '(
    [ID] IN (
        SELECT [rag].[RecordUUID]
        FROM [__mj].[RecordAccessGrant] AS [rag]
        INNER JOIN [__mj].[vwUserEffectivePrincipals] AS [uep]
            ON [uep].[PrincipalType] = [rag].[PrincipalType]
           AND [uep].[PrincipalID] = [rag].[PrincipalID]
        WHERE [rag].[EntityID] = ''C396B99F-0677-47F8-BAEF-BCB08DE5CF97''
          AND [rag].[RecordUUID] IS NOT NULL
          AND [uep].[UserID] = ''{{UserID}}''
          AND [rag].[CanRead] = 1
          AND [uep].[MaxVisibilityTier] <= [rag].[MaxVisibilityTier]
          AND ([rag].[InheritUpHierarchy] = 1 OR [uep].[ViaHierarchy] = 0)
          AND ([rag].[ExpiresAt] IS NULL OR [rag].[ExpiresAt] > GETUTCDATE())
    )
    OR     [ID] IN (
        SELECT [rag_b].[RecordUUID]
        FROM [__mj].[RecordAccessGrant] AS [rag_b]
        WHERE [rag_b].[EntityID] = ''C396B99F-0677-47F8-BAEF-BCB08DE5CF97''
          AND [rag_b].[RecordUUID] IS NOT NULL
          AND [rag_b].[CanRead] = 1
          AND ([rag_b].[ExpiresAt] IS NULL OR [rag_b].[ExpiresAt] > GETUTCDATE())
          AND (
              [rag_b].[PrincipalType] = N''Public''
              OR (
                  [rag_b].[PrincipalType] = N''Everyone''
                  AND EXISTS (
                      SELECT 1
                      FROM [__mj].[User] AS [eu]
                      WHERE [eu].[ID] = ''{{UserID}}''
                        AND [eu].[ID] <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''
                        AND ''{{IsAnonymous}}'' <> ''1''
                  )
              )
          )
    )
    OR     (
        [FormID] IS NOT NULL
        AND     [FormID] IN (
            SELECT [rag].[RecordUUID]
            FROM [__mj].[RecordAccessGrant] AS [rag]
            INNER JOIN [__mj].[vwUserEffectivePrincipals] AS [uep]
                ON [uep].[PrincipalType] = [rag].[PrincipalType]
               AND [uep].[PrincipalID] = [rag].[PrincipalID]
            WHERE [rag].[EntityID] = ''C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8''
              AND [rag].[RecordUUID] IS NOT NULL
              AND [uep].[UserID] = ''{{UserID}}''
              AND [rag].[CanRead] = 1
              AND [uep].[MaxVisibilityTier] <= [rag].[MaxVisibilityTier]
              AND ([rag].[InheritUpHierarchy] = 1 OR [uep].[ViaHierarchy] = 0)
              AND ([rag].[ExpiresAt] IS NULL OR [rag].[ExpiresAt] > GETUTCDATE())
        )
    )
    OR     (
        [FormID] IS NOT NULL
        AND     [FormID] IN (
            SELECT [rag_b].[RecordUUID]
            FROM [__mj].[RecordAccessGrant] AS [rag_b]
            WHERE [rag_b].[EntityID] = ''C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8''
              AND [rag_b].[RecordUUID] IS NOT NULL
              AND [rag_b].[CanRead] = 1
              AND ([rag_b].[ExpiresAt] IS NULL OR [rag_b].[ExpiresAt] > GETUTCDATE())
              AND (
                  [rag_b].[PrincipalType] = N''Public''
                  OR (
                      [rag_b].[PrincipalType] = N''Everyone''
                      AND EXISTS (
                          SELECT 1
                          FROM [__mj].[User] AS [eu]
                          WHERE [eu].[ID] = ''{{UserID}}''
                            AND [eu].[ID] <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''
                            AND ''{{IsAnonymous}}'' <> ''1''
                      )
                  )
              )
        )
    )
)', '{"FilterText":{"postgresql":"(\n    \"ID\" IN (\n        SELECT rag.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag\n        INNER JOIN \"__mj\".\"vwUserEffectivePrincipals\" AS uep\n            ON uep.\"PrincipalType\" = rag.\"PrincipalType\"\n           AND uep.\"PrincipalID\" = rag.\"PrincipalID\"\n        WHERE rag.\"EntityID\" = ''C396B99F-0677-47F8-BAEF-BCB08DE5CF97''\n          AND rag.\"RecordUUID\" IS NOT NULL\n          AND uep.\"UserID\" = ''{{UserID}}''\n          AND rag.\"CanRead\" = TRUE\n          AND uep.\"MaxVisibilityTier\" <= rag.\"MaxVisibilityTier\"\n          AND (rag.\"InheritUpHierarchy\" = TRUE OR uep.\"ViaHierarchy\" = FALSE)\n          AND (rag.\"ExpiresAt\" IS NULL OR rag.\"ExpiresAt\" > NOW())\n    )\n    OR     \"ID\" IN (\n        SELECT rag_b.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag_b\n        WHERE rag_b.\"EntityID\" = ''C396B99F-0677-47F8-BAEF-BCB08DE5CF97''\n          AND rag_b.\"RecordUUID\" IS NOT NULL\n          AND rag_b.\"CanRead\" = TRUE\n          AND (rag_b.\"ExpiresAt\" IS NULL OR rag_b.\"ExpiresAt\" > NOW())\n          AND (\n              rag_b.\"PrincipalType\" = ''Public''\n              OR (\n                  rag_b.\"PrincipalType\" = ''Everyone''\n                  AND EXISTS (\n                      SELECT 1\n                      FROM \"__mj\".\"User\" AS eu\n                      WHERE eu.\"ID\" = ''{{UserID}}''\n                        AND eu.\"ID\" <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''\n                        AND ''{{IsAnonymous}}'' <> ''1''\n                  )\n              )\n          )\n    )\n    OR     (\n        \"FormID\" IS NOT NULL\n        AND     \"FormID\" IN (\n            SELECT rag.\"RecordUUID\"\n            FROM \"__mj\".\"RecordAccessGrant\" AS rag\n            INNER JOIN \"__mj\".\"vwUserEffectivePrincipals\" AS uep\n                ON uep.\"PrincipalType\" = rag.\"PrincipalType\"\n               AND uep.\"PrincipalID\" = rag.\"PrincipalID\"\n            WHERE rag.\"EntityID\" = ''C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8''\n              AND rag.\"RecordUUID\" IS NOT NULL\n              AND uep.\"UserID\" = ''{{UserID}}''\n              AND rag.\"CanRead\" = TRUE\n              AND uep.\"MaxVisibilityTier\" <= rag.\"MaxVisibilityTier\"\n              AND (rag.\"InheritUpHierarchy\" = TRUE OR uep.\"ViaHierarchy\" = FALSE)\n              AND (rag.\"ExpiresAt\" IS NULL OR rag.\"ExpiresAt\" > NOW())\n        )\n    )\n    OR     (\n        \"FormID\" IS NOT NULL\n        AND     \"FormID\" IN (\n            SELECT rag_b.\"RecordUUID\"\n            FROM \"__mj\".\"RecordAccessGrant\" AS rag_b\n            WHERE rag_b.\"EntityID\" = ''C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8''\n              AND rag_b.\"RecordUUID\" IS NOT NULL\n              AND rag_b.\"CanRead\" = TRUE\n              AND (rag_b.\"ExpiresAt\" IS NULL OR rag_b.\"ExpiresAt\" > NOW())\n              AND (\n                  rag_b.\"PrincipalType\" = ''Public''\n                  OR (\n                      rag_b.\"PrincipalType\" = ''Everyone''\n                      AND EXISTS (\n                          SELECT 1\n                          FROM \"__mj\".\"User\" AS eu\n                          WHERE eu.\"ID\" = ''{{UserID}}''\n                            AND eu.\"ID\" <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''\n                            AND ''{{IsAnonymous}}'' <> ''1''\n                      )\n                  )\n              )\n        )\n    )\n)"},"_meta":{"translatedBy":"generator","sourceDialect":"sqlserver","verified":true}}');
    END IF;
END $mj_flt$;

DO $mj_flt$
BEGIN
    IF EXISTS (SELECT 1 FROM ${mjSchema}."RowLevelSecurityFilter" WHERE "ID" = 'C4B3C2A8-702B-476C-872C-9BDB5AB926C8'::uuid OR "Name" = 'UI: Accessible Form Question Options') THEN
        UPDATE ${mjSchema}."RowLevelSecurityFilter"
        SET "Name" = 'UI: Accessible Form Question Options',
            "Description" = 'Native RecordAccessGrant read access for MJ_BizApps_Forms: Form Question Options.',
            "FilterText" = '(
(
    [ID] IN (
        SELECT [rag].[RecordUUID]
        FROM [__mj].[RecordAccessGrant] AS [rag]
        INNER JOIN [__mj].[vwUserEffectivePrincipals] AS [uep]
            ON [uep].[PrincipalType] = [rag].[PrincipalType]
           AND [uep].[PrincipalID] = [rag].[PrincipalID]
        WHERE [rag].[EntityID] = ''BF3016E2-8BA7-4975-83B6-02C9435C1441''
          AND [rag].[RecordUUID] IS NOT NULL
          AND [uep].[UserID] = ''{{UserID}}''
          AND [rag].[CanRead] = 1
          AND [uep].[MaxVisibilityTier] <= [rag].[MaxVisibilityTier]
          AND ([rag].[InheritUpHierarchy] = 1 OR [uep].[ViaHierarchy] = 0)
          AND ([rag].[ExpiresAt] IS NULL OR [rag].[ExpiresAt] > GETUTCDATE())
    )
    OR     [ID] IN (
        SELECT [rag_b].[RecordUUID]
        FROM [__mj].[RecordAccessGrant] AS [rag_b]
        WHERE [rag_b].[EntityID] = ''BF3016E2-8BA7-4975-83B6-02C9435C1441''
          AND [rag_b].[RecordUUID] IS NOT NULL
          AND [rag_b].[CanRead] = 1
          AND ([rag_b].[ExpiresAt] IS NULL OR [rag_b].[ExpiresAt] > GETUTCDATE())
          AND (
              [rag_b].[PrincipalType] = N''Public''
              OR (
                  [rag_b].[PrincipalType] = N''Everyone''
                  AND EXISTS (
                      SELECT 1
                      FROM [__mj].[User] AS [eu]
                      WHERE [eu].[ID] = ''{{UserID}}''
                        AND [eu].[ID] <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''
                        AND ''{{IsAnonymous}}'' <> ''1''
                  )
              )
          )
    )
    OR     (
        [QuestionID] IS NOT NULL
        AND     [QuestionID] IN (
            SELECT [rag].[RecordUUID]
            FROM [__mj].[RecordAccessGrant] AS [rag]
            INNER JOIN [__mj].[vwUserEffectivePrincipals] AS [uep]
                ON [uep].[PrincipalType] = [rag].[PrincipalType]
               AND [uep].[PrincipalID] = [rag].[PrincipalID]
            WHERE [rag].[EntityID] = ''C396B99F-0677-47F8-BAEF-BCB08DE5CF97''
              AND [rag].[RecordUUID] IS NOT NULL
              AND [uep].[UserID] = ''{{UserID}}''
              AND [rag].[CanRead] = 1
              AND [uep].[MaxVisibilityTier] <= [rag].[MaxVisibilityTier]
              AND ([rag].[InheritUpHierarchy] = 1 OR [uep].[ViaHierarchy] = 0)
              AND ([rag].[ExpiresAt] IS NULL OR [rag].[ExpiresAt] > GETUTCDATE())
        )
    )
    OR     (
        [QuestionID] IS NOT NULL
        AND     [QuestionID] IN (
            SELECT [rag_b].[RecordUUID]
            FROM [__mj].[RecordAccessGrant] AS [rag_b]
            WHERE [rag_b].[EntityID] = ''C396B99F-0677-47F8-BAEF-BCB08DE5CF97''
              AND [rag_b].[RecordUUID] IS NOT NULL
              AND [rag_b].[CanRead] = 1
              AND ([rag_b].[ExpiresAt] IS NULL OR [rag_b].[ExpiresAt] > GETUTCDATE())
              AND (
                  [rag_b].[PrincipalType] = N''Public''
                  OR (
                      [rag_b].[PrincipalType] = N''Everyone''
                      AND EXISTS (
                          SELECT 1
                          FROM [__mj].[User] AS [eu]
                          WHERE [eu].[ID] = ''{{UserID}}''
                            AND [eu].[ID] <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''
                            AND ''{{IsAnonymous}}'' <> ''1''
                      )
                  )
              )
        )
    )
)
    OR [QuestionID] IN (
    SELECT [mp].[ID]
    FROM [__mj_BizAppsForms].[FormQuestion] AS [mp]
    WHERE [mp].[FormID] IN (
        SELECT [rag].[RecordUUID]
        FROM [__mj].[RecordAccessGrant] AS [rag]
        INNER JOIN [__mj].[vwUserEffectivePrincipals] AS [uep]
            ON [uep].[PrincipalType] = [rag].[PrincipalType]
           AND [uep].[PrincipalID] = [rag].[PrincipalID]
        WHERE [rag].[EntityID] = ''C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8''
          AND [rag].[RecordUUID] IS NOT NULL
          AND [uep].[UserID] = ''{{UserID}}''
          AND [rag].[CanRead] = 1
          AND [uep].[MaxVisibilityTier] <= [rag].[MaxVisibilityTier]
          AND ([rag].[InheritUpHierarchy] = 1 OR [uep].[ViaHierarchy] = 0)
          AND ([rag].[ExpiresAt] IS NULL OR [rag].[ExpiresAt] > GETUTCDATE())
    )
       OR [mp].[FormID] IN (
        SELECT [rag_b].[RecordUUID]
        FROM [__mj].[RecordAccessGrant] AS [rag_b]
        WHERE [rag_b].[EntityID] = ''C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8''
          AND [rag_b].[RecordUUID] IS NOT NULL
          AND [rag_b].[CanRead] = 1
          AND ([rag_b].[ExpiresAt] IS NULL OR [rag_b].[ExpiresAt] > GETUTCDATE())
          AND (
              [rag_b].[PrincipalType] = N''Public''
              OR (
                  [rag_b].[PrincipalType] = N''Everyone''
                  AND EXISTS (
                      SELECT 1 FROM [__mj].[User] AS [eu]
                      WHERE [eu].[ID] = ''{{UserID}}''
                        AND [eu].[ID] <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''
                        AND ''{{IsAnonymous}}'' <> ''1''
                  )
              )
          )
    )
)
)',
            "PlatformVariants" = '{"FilterText":{"postgresql":"(\n(\n    \"ID\" IN (\n        SELECT rag.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag\n        INNER JOIN \"__mj\".\"vwUserEffectivePrincipals\" AS uep\n            ON uep.\"PrincipalType\" = rag.\"PrincipalType\"\n           AND uep.\"PrincipalID\" = rag.\"PrincipalID\"\n        WHERE rag.\"EntityID\" = ''BF3016E2-8BA7-4975-83B6-02C9435C1441''\n          AND rag.\"RecordUUID\" IS NOT NULL\n          AND uep.\"UserID\" = ''{{UserID}}''\n          AND rag.\"CanRead\" = TRUE\n          AND uep.\"MaxVisibilityTier\" <= rag.\"MaxVisibilityTier\"\n          AND (rag.\"InheritUpHierarchy\" = TRUE OR uep.\"ViaHierarchy\" = FALSE)\n          AND (rag.\"ExpiresAt\" IS NULL OR rag.\"ExpiresAt\" > NOW())\n    )\n    OR     \"ID\" IN (\n        SELECT rag_b.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag_b\n        WHERE rag_b.\"EntityID\" = ''BF3016E2-8BA7-4975-83B6-02C9435C1441''\n          AND rag_b.\"RecordUUID\" IS NOT NULL\n          AND rag_b.\"CanRead\" = TRUE\n          AND (rag_b.\"ExpiresAt\" IS NULL OR rag_b.\"ExpiresAt\" > NOW())\n          AND (\n              rag_b.\"PrincipalType\" = ''Public''\n              OR (\n                  rag_b.\"PrincipalType\" = ''Everyone''\n                  AND EXISTS (\n                      SELECT 1\n                      FROM \"__mj\".\"User\" AS eu\n                      WHERE eu.\"ID\" = ''{{UserID}}''\n                        AND eu.\"ID\" <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''\n                        AND ''{{IsAnonymous}}'' <> ''1''\n                  )\n              )\n          )\n    )\n    OR     (\n        \"QuestionID\" IS NOT NULL\n        AND     \"QuestionID\" IN (\n            SELECT rag.\"RecordUUID\"\n            FROM \"__mj\".\"RecordAccessGrant\" AS rag\n            INNER JOIN \"__mj\".\"vwUserEffectivePrincipals\" AS uep\n                ON uep.\"PrincipalType\" = rag.\"PrincipalType\"\n               AND uep.\"PrincipalID\" = rag.\"PrincipalID\"\n            WHERE rag.\"EntityID\" = ''C396B99F-0677-47F8-BAEF-BCB08DE5CF97''\n              AND rag.\"RecordUUID\" IS NOT NULL\n              AND uep.\"UserID\" = ''{{UserID}}''\n              AND rag.\"CanRead\" = TRUE\n              AND uep.\"MaxVisibilityTier\" <= rag.\"MaxVisibilityTier\"\n              AND (rag.\"InheritUpHierarchy\" = TRUE OR uep.\"ViaHierarchy\" = FALSE)\n              AND (rag.\"ExpiresAt\" IS NULL OR rag.\"ExpiresAt\" > NOW())\n        )\n    )\n    OR     (\n        \"QuestionID\" IS NOT NULL\n        AND     \"QuestionID\" IN (\n            SELECT rag_b.\"RecordUUID\"\n            FROM \"__mj\".\"RecordAccessGrant\" AS rag_b\n            WHERE rag_b.\"EntityID\" = ''C396B99F-0677-47F8-BAEF-BCB08DE5CF97''\n              AND rag_b.\"RecordUUID\" IS NOT NULL\n              AND rag_b.\"CanRead\" = TRUE\n              AND (rag_b.\"ExpiresAt\" IS NULL OR rag_b.\"ExpiresAt\" > NOW())\n              AND (\n                  rag_b.\"PrincipalType\" = ''Public''\n                  OR (\n                      rag_b.\"PrincipalType\" = ''Everyone''\n                      AND EXISTS (\n                          SELECT 1\n                          FROM \"__mj\".\"User\" AS eu\n                          WHERE eu.\"ID\" = ''{{UserID}}''\n                            AND eu.\"ID\" <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''\n                            AND ''{{IsAnonymous}}'' <> ''1''\n                      )\n                  )\n              )\n        )\n    )\n)\n    OR \"QuestionID\" IN (\n    SELECT mp.\"ID\"\n    FROM \"${flyway:defaultSchema}\".\"FormQuestion\" AS mp\n    WHERE mp.\"FormID\" IN (\n        SELECT rag.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag\n        INNER JOIN \"__mj\".\"vwUserEffectivePrincipals\" AS uep\n            ON uep.\"PrincipalType\" = rag.\"PrincipalType\"\n           AND uep.\"PrincipalID\" = rag.\"PrincipalID\"\n        WHERE rag.\"EntityID\" = ''C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8''\n          AND rag.\"RecordUUID\" IS NOT NULL\n          AND uep.\"UserID\" = ''{{UserID}}''\n          AND rag.\"CanRead\" = TRUE\n          AND uep.\"MaxVisibilityTier\" <= rag.\"MaxVisibilityTier\"\n          AND (rag.\"InheritUpHierarchy\" = TRUE OR uep.\"ViaHierarchy\" = FALSE)\n          AND (rag.\"ExpiresAt\" IS NULL OR rag.\"ExpiresAt\" > NOW())\n    )\n       OR mp.\"FormID\" IN (\n        SELECT rag_b.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag_b\n        WHERE rag_b.\"EntityID\" = ''C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8''\n          AND rag_b.\"RecordUUID\" IS NOT NULL\n          AND rag_b.\"CanRead\" = TRUE\n          AND (rag_b.\"ExpiresAt\" IS NULL OR rag_b.\"ExpiresAt\" > NOW())\n          AND (\n              rag_b.\"PrincipalType\" = ''Public''\n              OR (\n                  rag_b.\"PrincipalType\" = ''Everyone''\n                  AND EXISTS (\n                      SELECT 1 FROM \"__mj\".\"User\" AS eu\n                      WHERE eu.\"ID\" = ''{{UserID}}''\n                        AND eu.\"ID\" <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''\n                        AND ''{{IsAnonymous}}'' <> ''1''\n                  )\n              )\n          )\n    )\n)\n)"},"_meta":{"translatedBy":"generator","sourceDialect":"sqlserver","verified":true}}'
        WHERE "ID" = 'C4B3C2A8-702B-476C-872C-9BDB5AB926C8'::uuid OR "Name" = 'UI: Accessible Form Question Options';
    ELSE
        INSERT INTO ${mjSchema}."RowLevelSecurityFilter" ("ID", "Name", "Description", "FilterText", "PlatformVariants")
        VALUES ('C4B3C2A8-702B-476C-872C-9BDB5AB926C8'::uuid, 'UI: Accessible Form Question Options', 'Native RecordAccessGrant read access for MJ_BizApps_Forms: Form Question Options.', '(
(
    [ID] IN (
        SELECT [rag].[RecordUUID]
        FROM [__mj].[RecordAccessGrant] AS [rag]
        INNER JOIN [__mj].[vwUserEffectivePrincipals] AS [uep]
            ON [uep].[PrincipalType] = [rag].[PrincipalType]
           AND [uep].[PrincipalID] = [rag].[PrincipalID]
        WHERE [rag].[EntityID] = ''BF3016E2-8BA7-4975-83B6-02C9435C1441''
          AND [rag].[RecordUUID] IS NOT NULL
          AND [uep].[UserID] = ''{{UserID}}''
          AND [rag].[CanRead] = 1
          AND [uep].[MaxVisibilityTier] <= [rag].[MaxVisibilityTier]
          AND ([rag].[InheritUpHierarchy] = 1 OR [uep].[ViaHierarchy] = 0)
          AND ([rag].[ExpiresAt] IS NULL OR [rag].[ExpiresAt] > GETUTCDATE())
    )
    OR     [ID] IN (
        SELECT [rag_b].[RecordUUID]
        FROM [__mj].[RecordAccessGrant] AS [rag_b]
        WHERE [rag_b].[EntityID] = ''BF3016E2-8BA7-4975-83B6-02C9435C1441''
          AND [rag_b].[RecordUUID] IS NOT NULL
          AND [rag_b].[CanRead] = 1
          AND ([rag_b].[ExpiresAt] IS NULL OR [rag_b].[ExpiresAt] > GETUTCDATE())
          AND (
              [rag_b].[PrincipalType] = N''Public''
              OR (
                  [rag_b].[PrincipalType] = N''Everyone''
                  AND EXISTS (
                      SELECT 1
                      FROM [__mj].[User] AS [eu]
                      WHERE [eu].[ID] = ''{{UserID}}''
                        AND [eu].[ID] <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''
                        AND ''{{IsAnonymous}}'' <> ''1''
                  )
              )
          )
    )
    OR     (
        [QuestionID] IS NOT NULL
        AND     [QuestionID] IN (
            SELECT [rag].[RecordUUID]
            FROM [__mj].[RecordAccessGrant] AS [rag]
            INNER JOIN [__mj].[vwUserEffectivePrincipals] AS [uep]
                ON [uep].[PrincipalType] = [rag].[PrincipalType]
               AND [uep].[PrincipalID] = [rag].[PrincipalID]
            WHERE [rag].[EntityID] = ''C396B99F-0677-47F8-BAEF-BCB08DE5CF97''
              AND [rag].[RecordUUID] IS NOT NULL
              AND [uep].[UserID] = ''{{UserID}}''
              AND [rag].[CanRead] = 1
              AND [uep].[MaxVisibilityTier] <= [rag].[MaxVisibilityTier]
              AND ([rag].[InheritUpHierarchy] = 1 OR [uep].[ViaHierarchy] = 0)
              AND ([rag].[ExpiresAt] IS NULL OR [rag].[ExpiresAt] > GETUTCDATE())
        )
    )
    OR     (
        [QuestionID] IS NOT NULL
        AND     [QuestionID] IN (
            SELECT [rag_b].[RecordUUID]
            FROM [__mj].[RecordAccessGrant] AS [rag_b]
            WHERE [rag_b].[EntityID] = ''C396B99F-0677-47F8-BAEF-BCB08DE5CF97''
              AND [rag_b].[RecordUUID] IS NOT NULL
              AND [rag_b].[CanRead] = 1
              AND ([rag_b].[ExpiresAt] IS NULL OR [rag_b].[ExpiresAt] > GETUTCDATE())
              AND (
                  [rag_b].[PrincipalType] = N''Public''
                  OR (
                      [rag_b].[PrincipalType] = N''Everyone''
                      AND EXISTS (
                          SELECT 1
                          FROM [__mj].[User] AS [eu]
                          WHERE [eu].[ID] = ''{{UserID}}''
                            AND [eu].[ID] <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''
                            AND ''{{IsAnonymous}}'' <> ''1''
                      )
                  )
              )
        )
    )
)
    OR [QuestionID] IN (
    SELECT [mp].[ID]
    FROM [__mj_BizAppsForms].[FormQuestion] AS [mp]
    WHERE [mp].[FormID] IN (
        SELECT [rag].[RecordUUID]
        FROM [__mj].[RecordAccessGrant] AS [rag]
        INNER JOIN [__mj].[vwUserEffectivePrincipals] AS [uep]
            ON [uep].[PrincipalType] = [rag].[PrincipalType]
           AND [uep].[PrincipalID] = [rag].[PrincipalID]
        WHERE [rag].[EntityID] = ''C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8''
          AND [rag].[RecordUUID] IS NOT NULL
          AND [uep].[UserID] = ''{{UserID}}''
          AND [rag].[CanRead] = 1
          AND [uep].[MaxVisibilityTier] <= [rag].[MaxVisibilityTier]
          AND ([rag].[InheritUpHierarchy] = 1 OR [uep].[ViaHierarchy] = 0)
          AND ([rag].[ExpiresAt] IS NULL OR [rag].[ExpiresAt] > GETUTCDATE())
    )
       OR [mp].[FormID] IN (
        SELECT [rag_b].[RecordUUID]
        FROM [__mj].[RecordAccessGrant] AS [rag_b]
        WHERE [rag_b].[EntityID] = ''C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8''
          AND [rag_b].[RecordUUID] IS NOT NULL
          AND [rag_b].[CanRead] = 1
          AND ([rag_b].[ExpiresAt] IS NULL OR [rag_b].[ExpiresAt] > GETUTCDATE())
          AND (
              [rag_b].[PrincipalType] = N''Public''
              OR (
                  [rag_b].[PrincipalType] = N''Everyone''
                  AND EXISTS (
                      SELECT 1 FROM [__mj].[User] AS [eu]
                      WHERE [eu].[ID] = ''{{UserID}}''
                        AND [eu].[ID] <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''
                        AND ''{{IsAnonymous}}'' <> ''1''
                  )
              )
          )
    )
)
)', '{"FilterText":{"postgresql":"(\n(\n    \"ID\" IN (\n        SELECT rag.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag\n        INNER JOIN \"__mj\".\"vwUserEffectivePrincipals\" AS uep\n            ON uep.\"PrincipalType\" = rag.\"PrincipalType\"\n           AND uep.\"PrincipalID\" = rag.\"PrincipalID\"\n        WHERE rag.\"EntityID\" = ''BF3016E2-8BA7-4975-83B6-02C9435C1441''\n          AND rag.\"RecordUUID\" IS NOT NULL\n          AND uep.\"UserID\" = ''{{UserID}}''\n          AND rag.\"CanRead\" = TRUE\n          AND uep.\"MaxVisibilityTier\" <= rag.\"MaxVisibilityTier\"\n          AND (rag.\"InheritUpHierarchy\" = TRUE OR uep.\"ViaHierarchy\" = FALSE)\n          AND (rag.\"ExpiresAt\" IS NULL OR rag.\"ExpiresAt\" > NOW())\n    )\n    OR     \"ID\" IN (\n        SELECT rag_b.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag_b\n        WHERE rag_b.\"EntityID\" = ''BF3016E2-8BA7-4975-83B6-02C9435C1441''\n          AND rag_b.\"RecordUUID\" IS NOT NULL\n          AND rag_b.\"CanRead\" = TRUE\n          AND (rag_b.\"ExpiresAt\" IS NULL OR rag_b.\"ExpiresAt\" > NOW())\n          AND (\n              rag_b.\"PrincipalType\" = ''Public''\n              OR (\n                  rag_b.\"PrincipalType\" = ''Everyone''\n                  AND EXISTS (\n                      SELECT 1\n                      FROM \"__mj\".\"User\" AS eu\n                      WHERE eu.\"ID\" = ''{{UserID}}''\n                        AND eu.\"ID\" <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''\n                        AND ''{{IsAnonymous}}'' <> ''1''\n                  )\n              )\n          )\n    )\n    OR     (\n        \"QuestionID\" IS NOT NULL\n        AND     \"QuestionID\" IN (\n            SELECT rag.\"RecordUUID\"\n            FROM \"__mj\".\"RecordAccessGrant\" AS rag\n            INNER JOIN \"__mj\".\"vwUserEffectivePrincipals\" AS uep\n                ON uep.\"PrincipalType\" = rag.\"PrincipalType\"\n               AND uep.\"PrincipalID\" = rag.\"PrincipalID\"\n            WHERE rag.\"EntityID\" = ''C396B99F-0677-47F8-BAEF-BCB08DE5CF97''\n              AND rag.\"RecordUUID\" IS NOT NULL\n              AND uep.\"UserID\" = ''{{UserID}}''\n              AND rag.\"CanRead\" = TRUE\n              AND uep.\"MaxVisibilityTier\" <= rag.\"MaxVisibilityTier\"\n              AND (rag.\"InheritUpHierarchy\" = TRUE OR uep.\"ViaHierarchy\" = FALSE)\n              AND (rag.\"ExpiresAt\" IS NULL OR rag.\"ExpiresAt\" > NOW())\n        )\n    )\n    OR     (\n        \"QuestionID\" IS NOT NULL\n        AND     \"QuestionID\" IN (\n            SELECT rag_b.\"RecordUUID\"\n            FROM \"__mj\".\"RecordAccessGrant\" AS rag_b\n            WHERE rag_b.\"EntityID\" = ''C396B99F-0677-47F8-BAEF-BCB08DE5CF97''\n              AND rag_b.\"RecordUUID\" IS NOT NULL\n              AND rag_b.\"CanRead\" = TRUE\n              AND (rag_b.\"ExpiresAt\" IS NULL OR rag_b.\"ExpiresAt\" > NOW())\n              AND (\n                  rag_b.\"PrincipalType\" = ''Public''\n                  OR (\n                      rag_b.\"PrincipalType\" = ''Everyone''\n                      AND EXISTS (\n                          SELECT 1\n                          FROM \"__mj\".\"User\" AS eu\n                          WHERE eu.\"ID\" = ''{{UserID}}''\n                            AND eu.\"ID\" <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''\n                            AND ''{{IsAnonymous}}'' <> ''1''\n                      )\n                  )\n              )\n        )\n    )\n)\n    OR \"QuestionID\" IN (\n    SELECT mp.\"ID\"\n    FROM \"${flyway:defaultSchema}\".\"FormQuestion\" AS mp\n    WHERE mp.\"FormID\" IN (\n        SELECT rag.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag\n        INNER JOIN \"__mj\".\"vwUserEffectivePrincipals\" AS uep\n            ON uep.\"PrincipalType\" = rag.\"PrincipalType\"\n           AND uep.\"PrincipalID\" = rag.\"PrincipalID\"\n        WHERE rag.\"EntityID\" = ''C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8''\n          AND rag.\"RecordUUID\" IS NOT NULL\n          AND uep.\"UserID\" = ''{{UserID}}''\n          AND rag.\"CanRead\" = TRUE\n          AND uep.\"MaxVisibilityTier\" <= rag.\"MaxVisibilityTier\"\n          AND (rag.\"InheritUpHierarchy\" = TRUE OR uep.\"ViaHierarchy\" = FALSE)\n          AND (rag.\"ExpiresAt\" IS NULL OR rag.\"ExpiresAt\" > NOW())\n    )\n       OR mp.\"FormID\" IN (\n        SELECT rag_b.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag_b\n        WHERE rag_b.\"EntityID\" = ''C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8''\n          AND rag_b.\"RecordUUID\" IS NOT NULL\n          AND rag_b.\"CanRead\" = TRUE\n          AND (rag_b.\"ExpiresAt\" IS NULL OR rag_b.\"ExpiresAt\" > NOW())\n          AND (\n              rag_b.\"PrincipalType\" = ''Public''\n              OR (\n                  rag_b.\"PrincipalType\" = ''Everyone''\n                  AND EXISTS (\n                      SELECT 1 FROM \"__mj\".\"User\" AS eu\n                      WHERE eu.\"ID\" = ''{{UserID}}''\n                        AND eu.\"ID\" <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''\n                        AND ''{{IsAnonymous}}'' <> ''1''\n                  )\n              )\n          )\n    )\n)\n)"},"_meta":{"translatedBy":"generator","sourceDialect":"sqlserver","verified":true}}');
    END IF;
END $mj_flt$;

DO $mj_flt$
BEGIN
    IF EXISTS (SELECT 1 FROM ${mjSchema}."RowLevelSecurityFilter" WHERE "ID" = 'CED06902-AE7F-4CCF-A150-BBCBBFC30461'::uuid OR "Name" = 'UI: Accessible Form Screens') THEN
        UPDATE ${mjSchema}."RowLevelSecurityFilter"
        SET "Name" = 'UI: Accessible Form Screens',
            "Description" = 'Native RecordAccessGrant read access for MJ_BizApps_Forms: Form Screens.',
            "FilterText" = '(
    [ID] IN (
        SELECT [rag].[RecordUUID]
        FROM [__mj].[RecordAccessGrant] AS [rag]
        INNER JOIN [__mj].[vwUserEffectivePrincipals] AS [uep]
            ON [uep].[PrincipalType] = [rag].[PrincipalType]
           AND [uep].[PrincipalID] = [rag].[PrincipalID]
        WHERE [rag].[EntityID] = (SELECT TOP 1 [ID] FROM [${mjSchema}].[Entity] WHERE [BaseTable] = N''FormScreen'' AND [SchemaName] = N''${flyway:defaultSchema}'')
          AND [rag].[RecordUUID] IS NOT NULL
          AND [uep].[UserID] = ''{{UserID}}''
          AND [rag].[CanRead] = 1
          AND [uep].[MaxVisibilityTier] <= [rag].[MaxVisibilityTier]
          AND ([rag].[InheritUpHierarchy] = 1 OR [uep].[ViaHierarchy] = 0)
          AND ([rag].[ExpiresAt] IS NULL OR [rag].[ExpiresAt] > GETUTCDATE())
    )
    OR     [ID] IN (
        SELECT [rag_b].[RecordUUID]
        FROM [__mj].[RecordAccessGrant] AS [rag_b]
        WHERE [rag_b].[EntityID] = (SELECT TOP 1 [ID] FROM [${mjSchema}].[Entity] WHERE [BaseTable] = N''FormScreen'' AND [SchemaName] = N''${flyway:defaultSchema}'')
          AND [rag_b].[RecordUUID] IS NOT NULL
          AND [rag_b].[CanRead] = 1
          AND ([rag_b].[ExpiresAt] IS NULL OR [rag_b].[ExpiresAt] > GETUTCDATE())
          AND (
              [rag_b].[PrincipalType] = N''Public''
              OR (
                  [rag_b].[PrincipalType] = N''Everyone''
                  AND EXISTS (
                      SELECT 1
                      FROM [__mj].[User] AS [eu]
                      WHERE [eu].[ID] = ''{{UserID}}''
                        AND [eu].[ID] <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''
                        AND ''{{IsAnonymous}}'' <> ''1''
                  )
              )
          )
    )
    OR     (
        [FormID] IS NOT NULL
        AND     [FormID] IN (
            SELECT [rag].[RecordUUID]
            FROM [__mj].[RecordAccessGrant] AS [rag]
            INNER JOIN [__mj].[vwUserEffectivePrincipals] AS [uep]
                ON [uep].[PrincipalType] = [rag].[PrincipalType]
               AND [uep].[PrincipalID] = [rag].[PrincipalID]
            WHERE [rag].[EntityID] = ''C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8''
              AND [rag].[RecordUUID] IS NOT NULL
              AND [uep].[UserID] = ''{{UserID}}''
              AND [rag].[CanRead] = 1
              AND [uep].[MaxVisibilityTier] <= [rag].[MaxVisibilityTier]
              AND ([rag].[InheritUpHierarchy] = 1 OR [uep].[ViaHierarchy] = 0)
              AND ([rag].[ExpiresAt] IS NULL OR [rag].[ExpiresAt] > GETUTCDATE())
        )
    )
    OR     (
        [FormID] IS NOT NULL
        AND     [FormID] IN (
            SELECT [rag_b].[RecordUUID]
            FROM [__mj].[RecordAccessGrant] AS [rag_b]
            WHERE [rag_b].[EntityID] = ''C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8''
              AND [rag_b].[RecordUUID] IS NOT NULL
              AND [rag_b].[CanRead] = 1
              AND ([rag_b].[ExpiresAt] IS NULL OR [rag_b].[ExpiresAt] > GETUTCDATE())
              AND (
                  [rag_b].[PrincipalType] = N''Public''
                  OR (
                      [rag_b].[PrincipalType] = N''Everyone''
                      AND EXISTS (
                          SELECT 1
                          FROM [__mj].[User] AS [eu]
                          WHERE [eu].[ID] = ''{{UserID}}''
                            AND [eu].[ID] <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''
                            AND ''{{IsAnonymous}}'' <> ''1''
                      )
                  )
              )
        )
    )
)',
            "PlatformVariants" = '{"FilterText":{"postgresql":"(\n    \"ID\" IN (\n        SELECT rag.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag\n        INNER JOIN \"__mj\".\"vwUserEffectivePrincipals\" AS uep\n            ON uep.\"PrincipalType\" = rag.\"PrincipalType\"\n           AND uep.\"PrincipalID\" = rag.\"PrincipalID\"\n        WHERE rag.\"EntityID\" = (SELECT \"ID\" FROM \"${mjSchema}\".\"Entity\" WHERE \"BaseTable\" = ''FormScreen'' AND \"SchemaName\" = ''${flyway:defaultSchema}'' LIMIT 1)\n          AND rag.\"RecordUUID\" IS NOT NULL\n          AND uep.\"UserID\" = ''{{UserID}}''\n          AND rag.\"CanRead\" = TRUE\n          AND uep.\"MaxVisibilityTier\" <= rag.\"MaxVisibilityTier\"\n          AND (rag.\"InheritUpHierarchy\" = TRUE OR uep.\"ViaHierarchy\" = FALSE)\n          AND (rag.\"ExpiresAt\" IS NULL OR rag.\"ExpiresAt\" > NOW())\n    )\n    OR     \"ID\" IN (\n        SELECT rag_b.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag_b\n        WHERE rag_b.\"EntityID\" = (SELECT \"ID\" FROM \"${mjSchema}\".\"Entity\" WHERE \"BaseTable\" = ''FormScreen'' AND \"SchemaName\" = ''${flyway:defaultSchema}'' LIMIT 1)\n          AND rag_b.\"RecordUUID\" IS NOT NULL\n          AND rag_b.\"CanRead\" = TRUE\n          AND (rag_b.\"ExpiresAt\" IS NULL OR rag_b.\"ExpiresAt\" > NOW())\n          AND (\n              rag_b.\"PrincipalType\" = ''Public''\n              OR (\n                  rag_b.\"PrincipalType\" = ''Everyone''\n                  AND EXISTS (\n                      SELECT 1\n                      FROM \"__mj\".\"User\" AS eu\n                      WHERE eu.\"ID\" = ''{{UserID}}''\n                        AND eu.\"ID\" <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''\n                        AND ''{{IsAnonymous}}'' <> ''1''\n                  )\n              )\n          )\n    )\n    OR     (\n        \"FormID\" IS NOT NULL\n        AND     \"FormID\" IN (\n            SELECT rag.\"RecordUUID\"\n            FROM \"__mj\".\"RecordAccessGrant\" AS rag\n            INNER JOIN \"__mj\".\"vwUserEffectivePrincipals\" AS uep\n                ON uep.\"PrincipalType\" = rag.\"PrincipalType\"\n               AND uep.\"PrincipalID\" = rag.\"PrincipalID\"\n            WHERE rag.\"EntityID\" = ''C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8''\n              AND rag.\"RecordUUID\" IS NOT NULL\n              AND uep.\"UserID\" = ''{{UserID}}''\n              AND rag.\"CanRead\" = TRUE\n              AND uep.\"MaxVisibilityTier\" <= rag.\"MaxVisibilityTier\"\n              AND (rag.\"InheritUpHierarchy\" = TRUE OR uep.\"ViaHierarchy\" = FALSE)\n              AND (rag.\"ExpiresAt\" IS NULL OR rag.\"ExpiresAt\" > NOW())\n        )\n    )\n    OR     (\n        \"FormID\" IS NOT NULL\n        AND     \"FormID\" IN (\n            SELECT rag_b.\"RecordUUID\"\n            FROM \"__mj\".\"RecordAccessGrant\" AS rag_b\n            WHERE rag_b.\"EntityID\" = ''C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8''\n              AND rag_b.\"RecordUUID\" IS NOT NULL\n              AND rag_b.\"CanRead\" = TRUE\n              AND (rag_b.\"ExpiresAt\" IS NULL OR rag_b.\"ExpiresAt\" > NOW())\n              AND (\n                  rag_b.\"PrincipalType\" = ''Public''\n                  OR (\n                      rag_b.\"PrincipalType\" = ''Everyone''\n                      AND EXISTS (\n                          SELECT 1\n                          FROM \"__mj\".\"User\" AS eu\n                          WHERE eu.\"ID\" = ''{{UserID}}''\n                            AND eu.\"ID\" <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''\n                            AND ''{{IsAnonymous}}'' <> ''1''\n                      )\n                  )\n              )\n        )\n    )\n)"},"_meta":{"translatedBy":"generator","sourceDialect":"sqlserver","verified":true}}'
        WHERE "ID" = 'CED06902-AE7F-4CCF-A150-BBCBBFC30461'::uuid OR "Name" = 'UI: Accessible Form Screens';
    ELSE
        INSERT INTO ${mjSchema}."RowLevelSecurityFilter" ("ID", "Name", "Description", "FilterText", "PlatformVariants")
        VALUES ('CED06902-AE7F-4CCF-A150-BBCBBFC30461'::uuid, 'UI: Accessible Form Screens', 'Native RecordAccessGrant read access for MJ_BizApps_Forms: Form Screens.', '(
    [ID] IN (
        SELECT [rag].[RecordUUID]
        FROM [__mj].[RecordAccessGrant] AS [rag]
        INNER JOIN [__mj].[vwUserEffectivePrincipals] AS [uep]
            ON [uep].[PrincipalType] = [rag].[PrincipalType]
           AND [uep].[PrincipalID] = [rag].[PrincipalID]
        WHERE [rag].[EntityID] = (SELECT TOP 1 [ID] FROM [${mjSchema}].[Entity] WHERE [BaseTable] = N''FormScreen'' AND [SchemaName] = N''${flyway:defaultSchema}'')
          AND [rag].[RecordUUID] IS NOT NULL
          AND [uep].[UserID] = ''{{UserID}}''
          AND [rag].[CanRead] = 1
          AND [uep].[MaxVisibilityTier] <= [rag].[MaxVisibilityTier]
          AND ([rag].[InheritUpHierarchy] = 1 OR [uep].[ViaHierarchy] = 0)
          AND ([rag].[ExpiresAt] IS NULL OR [rag].[ExpiresAt] > GETUTCDATE())
    )
    OR     [ID] IN (
        SELECT [rag_b].[RecordUUID]
        FROM [__mj].[RecordAccessGrant] AS [rag_b]
        WHERE [rag_b].[EntityID] = (SELECT TOP 1 [ID] FROM [${mjSchema}].[Entity] WHERE [BaseTable] = N''FormScreen'' AND [SchemaName] = N''${flyway:defaultSchema}'')
          AND [rag_b].[RecordUUID] IS NOT NULL
          AND [rag_b].[CanRead] = 1
          AND ([rag_b].[ExpiresAt] IS NULL OR [rag_b].[ExpiresAt] > GETUTCDATE())
          AND (
              [rag_b].[PrincipalType] = N''Public''
              OR (
                  [rag_b].[PrincipalType] = N''Everyone''
                  AND EXISTS (
                      SELECT 1
                      FROM [__mj].[User] AS [eu]
                      WHERE [eu].[ID] = ''{{UserID}}''
                        AND [eu].[ID] <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''
                        AND ''{{IsAnonymous}}'' <> ''1''
                  )
              )
          )
    )
    OR     (
        [FormID] IS NOT NULL
        AND     [FormID] IN (
            SELECT [rag].[RecordUUID]
            FROM [__mj].[RecordAccessGrant] AS [rag]
            INNER JOIN [__mj].[vwUserEffectivePrincipals] AS [uep]
                ON [uep].[PrincipalType] = [rag].[PrincipalType]
               AND [uep].[PrincipalID] = [rag].[PrincipalID]
            WHERE [rag].[EntityID] = ''C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8''
              AND [rag].[RecordUUID] IS NOT NULL
              AND [uep].[UserID] = ''{{UserID}}''
              AND [rag].[CanRead] = 1
              AND [uep].[MaxVisibilityTier] <= [rag].[MaxVisibilityTier]
              AND ([rag].[InheritUpHierarchy] = 1 OR [uep].[ViaHierarchy] = 0)
              AND ([rag].[ExpiresAt] IS NULL OR [rag].[ExpiresAt] > GETUTCDATE())
        )
    )
    OR     (
        [FormID] IS NOT NULL
        AND     [FormID] IN (
            SELECT [rag_b].[RecordUUID]
            FROM [__mj].[RecordAccessGrant] AS [rag_b]
            WHERE [rag_b].[EntityID] = ''C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8''
              AND [rag_b].[RecordUUID] IS NOT NULL
              AND [rag_b].[CanRead] = 1
              AND ([rag_b].[ExpiresAt] IS NULL OR [rag_b].[ExpiresAt] > GETUTCDATE())
              AND (
                  [rag_b].[PrincipalType] = N''Public''
                  OR (
                      [rag_b].[PrincipalType] = N''Everyone''
                      AND EXISTS (
                          SELECT 1
                          FROM [__mj].[User] AS [eu]
                          WHERE [eu].[ID] = ''{{UserID}}''
                            AND [eu].[ID] <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''
                            AND ''{{IsAnonymous}}'' <> ''1''
                      )
                  )
              )
        )
    )
)', '{"FilterText":{"postgresql":"(\n    \"ID\" IN (\n        SELECT rag.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag\n        INNER JOIN \"__mj\".\"vwUserEffectivePrincipals\" AS uep\n            ON uep.\"PrincipalType\" = rag.\"PrincipalType\"\n           AND uep.\"PrincipalID\" = rag.\"PrincipalID\"\n        WHERE rag.\"EntityID\" = (SELECT \"ID\" FROM \"${mjSchema}\".\"Entity\" WHERE \"BaseTable\" = ''FormScreen'' AND \"SchemaName\" = ''${flyway:defaultSchema}'' LIMIT 1)\n          AND rag.\"RecordUUID\" IS NOT NULL\n          AND uep.\"UserID\" = ''{{UserID}}''\n          AND rag.\"CanRead\" = TRUE\n          AND uep.\"MaxVisibilityTier\" <= rag.\"MaxVisibilityTier\"\n          AND (rag.\"InheritUpHierarchy\" = TRUE OR uep.\"ViaHierarchy\" = FALSE)\n          AND (rag.\"ExpiresAt\" IS NULL OR rag.\"ExpiresAt\" > NOW())\n    )\n    OR     \"ID\" IN (\n        SELECT rag_b.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag_b\n        WHERE rag_b.\"EntityID\" = (SELECT \"ID\" FROM \"${mjSchema}\".\"Entity\" WHERE \"BaseTable\" = ''FormScreen'' AND \"SchemaName\" = ''${flyway:defaultSchema}'' LIMIT 1)\n          AND rag_b.\"RecordUUID\" IS NOT NULL\n          AND rag_b.\"CanRead\" = TRUE\n          AND (rag_b.\"ExpiresAt\" IS NULL OR rag_b.\"ExpiresAt\" > NOW())\n          AND (\n              rag_b.\"PrincipalType\" = ''Public''\n              OR (\n                  rag_b.\"PrincipalType\" = ''Everyone''\n                  AND EXISTS (\n                      SELECT 1\n                      FROM \"__mj\".\"User\" AS eu\n                      WHERE eu.\"ID\" = ''{{UserID}}''\n                        AND eu.\"ID\" <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''\n                        AND ''{{IsAnonymous}}'' <> ''1''\n                  )\n              )\n          )\n    )\n    OR     (\n        \"FormID\" IS NOT NULL\n        AND     \"FormID\" IN (\n            SELECT rag.\"RecordUUID\"\n            FROM \"__mj\".\"RecordAccessGrant\" AS rag\n            INNER JOIN \"__mj\".\"vwUserEffectivePrincipals\" AS uep\n                ON uep.\"PrincipalType\" = rag.\"PrincipalType\"\n               AND uep.\"PrincipalID\" = rag.\"PrincipalID\"\n            WHERE rag.\"EntityID\" = ''C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8''\n              AND rag.\"RecordUUID\" IS NOT NULL\n              AND uep.\"UserID\" = ''{{UserID}}''\n              AND rag.\"CanRead\" = TRUE\n              AND uep.\"MaxVisibilityTier\" <= rag.\"MaxVisibilityTier\"\n              AND (rag.\"InheritUpHierarchy\" = TRUE OR uep.\"ViaHierarchy\" = FALSE)\n              AND (rag.\"ExpiresAt\" IS NULL OR rag.\"ExpiresAt\" > NOW())\n        )\n    )\n    OR     (\n        \"FormID\" IS NOT NULL\n        AND     \"FormID\" IN (\n            SELECT rag_b.\"RecordUUID\"\n            FROM \"__mj\".\"RecordAccessGrant\" AS rag_b\n            WHERE rag_b.\"EntityID\" = ''C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8''\n              AND rag_b.\"RecordUUID\" IS NOT NULL\n              AND rag_b.\"CanRead\" = TRUE\n              AND (rag_b.\"ExpiresAt\" IS NULL OR rag_b.\"ExpiresAt\" > NOW())\n              AND (\n                  rag_b.\"PrincipalType\" = ''Public''\n                  OR (\n                      rag_b.\"PrincipalType\" = ''Everyone''\n                      AND EXISTS (\n                          SELECT 1\n                          FROM \"__mj\".\"User\" AS eu\n                          WHERE eu.\"ID\" = ''{{UserID}}''\n                            AND eu.\"ID\" <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''\n                            AND ''{{IsAnonymous}}'' <> ''1''\n                      )\n                  )\n              )\n        )\n    )\n)"},"_meta":{"translatedBy":"generator","sourceDialect":"sqlserver","verified":true}}');
    END IF;
END $mj_flt$;

DO $mj_flt$
BEGIN
    IF EXISTS (SELECT 1 FROM ${mjSchema}."RowLevelSecurityFilter" WHERE "ID" = 'F4A87FA3-F6C6-4A6C-9842-C6BB6686979B'::uuid OR "Name" = 'UI: Accessible Form Distributions') THEN
        UPDATE ${mjSchema}."RowLevelSecurityFilter"
        SET "Name" = 'UI: Accessible Form Distributions',
            "Description" = 'Native RecordAccessGrant read access for MJ_BizApps_Forms: Form Distributions.',
            "FilterText" = '(
    [ID] IN (
        SELECT [rag].[RecordUUID]
        FROM [__mj].[RecordAccessGrant] AS [rag]
        INNER JOIN [__mj].[vwUserEffectivePrincipals] AS [uep]
            ON [uep].[PrincipalType] = [rag].[PrincipalType]
           AND [uep].[PrincipalID] = [rag].[PrincipalID]
        WHERE [rag].[EntityID] = ''1FC60BDA-25B8-473B-ACE5-1238670D3535''
          AND [rag].[RecordUUID] IS NOT NULL
          AND [uep].[UserID] = ''{{UserID}}''
          AND [rag].[CanRead] = 1
          AND [uep].[MaxVisibilityTier] <= [rag].[MaxVisibilityTier]
          AND ([rag].[InheritUpHierarchy] = 1 OR [uep].[ViaHierarchy] = 0)
          AND ([rag].[ExpiresAt] IS NULL OR [rag].[ExpiresAt] > GETUTCDATE())
    )
    OR     [ID] IN (
        SELECT [rag_b].[RecordUUID]
        FROM [__mj].[RecordAccessGrant] AS [rag_b]
        WHERE [rag_b].[EntityID] = ''1FC60BDA-25B8-473B-ACE5-1238670D3535''
          AND [rag_b].[RecordUUID] IS NOT NULL
          AND [rag_b].[CanRead] = 1
          AND ([rag_b].[ExpiresAt] IS NULL OR [rag_b].[ExpiresAt] > GETUTCDATE())
          AND (
              [rag_b].[PrincipalType] = N''Public''
              OR (
                  [rag_b].[PrincipalType] = N''Everyone''
                  AND EXISTS (
                      SELECT 1
                      FROM [__mj].[User] AS [eu]
                      WHERE [eu].[ID] = ''{{UserID}}''
                        AND [eu].[ID] <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''
                        AND ''{{IsAnonymous}}'' <> ''1''
                  )
              )
          )
    )
    OR     (
        [FormID] IS NOT NULL
        AND     [FormID] IN (
            SELECT [rag].[RecordUUID]
            FROM [__mj].[RecordAccessGrant] AS [rag]
            INNER JOIN [__mj].[vwUserEffectivePrincipals] AS [uep]
                ON [uep].[PrincipalType] = [rag].[PrincipalType]
               AND [uep].[PrincipalID] = [rag].[PrincipalID]
            WHERE [rag].[EntityID] = ''C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8''
              AND [rag].[RecordUUID] IS NOT NULL
              AND [uep].[UserID] = ''{{UserID}}''
              AND [rag].[CanRead] = 1
              AND [uep].[MaxVisibilityTier] <= [rag].[MaxVisibilityTier]
              AND ([rag].[InheritUpHierarchy] = 1 OR [uep].[ViaHierarchy] = 0)
              AND ([rag].[ExpiresAt] IS NULL OR [rag].[ExpiresAt] > GETUTCDATE())
        )
    )
    OR     (
        [FormID] IS NOT NULL
        AND     [FormID] IN (
            SELECT [rag_b].[RecordUUID]
            FROM [__mj].[RecordAccessGrant] AS [rag_b]
            WHERE [rag_b].[EntityID] = ''C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8''
              AND [rag_b].[RecordUUID] IS NOT NULL
              AND [rag_b].[CanRead] = 1
              AND ([rag_b].[ExpiresAt] IS NULL OR [rag_b].[ExpiresAt] > GETUTCDATE())
              AND (
                  [rag_b].[PrincipalType] = N''Public''
                  OR (
                      [rag_b].[PrincipalType] = N''Everyone''
                      AND EXISTS (
                          SELECT 1
                          FROM [__mj].[User] AS [eu]
                          WHERE [eu].[ID] = ''{{UserID}}''
                            AND [eu].[ID] <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''
                            AND ''{{IsAnonymous}}'' <> ''1''
                      )
                  )
              )
        )
    )
)',
            "PlatformVariants" = '{"FilterText":{"postgresql":"(\n    \"ID\" IN (\n        SELECT rag.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag\n        INNER JOIN \"__mj\".\"vwUserEffectivePrincipals\" AS uep\n            ON uep.\"PrincipalType\" = rag.\"PrincipalType\"\n           AND uep.\"PrincipalID\" = rag.\"PrincipalID\"\n        WHERE rag.\"EntityID\" = ''1FC60BDA-25B8-473B-ACE5-1238670D3535''\n          AND rag.\"RecordUUID\" IS NOT NULL\n          AND uep.\"UserID\" = ''{{UserID}}''\n          AND rag.\"CanRead\" = TRUE\n          AND uep.\"MaxVisibilityTier\" <= rag.\"MaxVisibilityTier\"\n          AND (rag.\"InheritUpHierarchy\" = TRUE OR uep.\"ViaHierarchy\" = FALSE)\n          AND (rag.\"ExpiresAt\" IS NULL OR rag.\"ExpiresAt\" > NOW())\n    )\n    OR     \"ID\" IN (\n        SELECT rag_b.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag_b\n        WHERE rag_b.\"EntityID\" = ''1FC60BDA-25B8-473B-ACE5-1238670D3535''\n          AND rag_b.\"RecordUUID\" IS NOT NULL\n          AND rag_b.\"CanRead\" = TRUE\n          AND (rag_b.\"ExpiresAt\" IS NULL OR rag_b.\"ExpiresAt\" > NOW())\n          AND (\n              rag_b.\"PrincipalType\" = ''Public''\n              OR (\n                  rag_b.\"PrincipalType\" = ''Everyone''\n                  AND EXISTS (\n                      SELECT 1\n                      FROM \"__mj\".\"User\" AS eu\n                      WHERE eu.\"ID\" = ''{{UserID}}''\n                        AND eu.\"ID\" <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''\n                        AND ''{{IsAnonymous}}'' <> ''1''\n                  )\n              )\n          )\n    )\n    OR     (\n        \"FormID\" IS NOT NULL\n        AND     \"FormID\" IN (\n            SELECT rag.\"RecordUUID\"\n            FROM \"__mj\".\"RecordAccessGrant\" AS rag\n            INNER JOIN \"__mj\".\"vwUserEffectivePrincipals\" AS uep\n                ON uep.\"PrincipalType\" = rag.\"PrincipalType\"\n               AND uep.\"PrincipalID\" = rag.\"PrincipalID\"\n            WHERE rag.\"EntityID\" = ''C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8''\n              AND rag.\"RecordUUID\" IS NOT NULL\n              AND uep.\"UserID\" = ''{{UserID}}''\n              AND rag.\"CanRead\" = TRUE\n              AND uep.\"MaxVisibilityTier\" <= rag.\"MaxVisibilityTier\"\n              AND (rag.\"InheritUpHierarchy\" = TRUE OR uep.\"ViaHierarchy\" = FALSE)\n              AND (rag.\"ExpiresAt\" IS NULL OR rag.\"ExpiresAt\" > NOW())\n        )\n    )\n    OR     (\n        \"FormID\" IS NOT NULL\n        AND     \"FormID\" IN (\n            SELECT rag_b.\"RecordUUID\"\n            FROM \"__mj\".\"RecordAccessGrant\" AS rag_b\n            WHERE rag_b.\"EntityID\" = ''C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8''\n              AND rag_b.\"RecordUUID\" IS NOT NULL\n              AND rag_b.\"CanRead\" = TRUE\n              AND (rag_b.\"ExpiresAt\" IS NULL OR rag_b.\"ExpiresAt\" > NOW())\n              AND (\n                  rag_b.\"PrincipalType\" = ''Public''\n                  OR (\n                      rag_b.\"PrincipalType\" = ''Everyone''\n                      AND EXISTS (\n                          SELECT 1\n                          FROM \"__mj\".\"User\" AS eu\n                          WHERE eu.\"ID\" = ''{{UserID}}''\n                            AND eu.\"ID\" <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''\n                            AND ''{{IsAnonymous}}'' <> ''1''\n                      )\n                  )\n              )\n        )\n    )\n)"},"_meta":{"translatedBy":"generator","sourceDialect":"sqlserver","verified":true}}'
        WHERE "ID" = 'F4A87FA3-F6C6-4A6C-9842-C6BB6686979B'::uuid OR "Name" = 'UI: Accessible Form Distributions';
    ELSE
        INSERT INTO ${mjSchema}."RowLevelSecurityFilter" ("ID", "Name", "Description", "FilterText", "PlatformVariants")
        VALUES ('F4A87FA3-F6C6-4A6C-9842-C6BB6686979B'::uuid, 'UI: Accessible Form Distributions', 'Native RecordAccessGrant read access for MJ_BizApps_Forms: Form Distributions.', '(
    [ID] IN (
        SELECT [rag].[RecordUUID]
        FROM [__mj].[RecordAccessGrant] AS [rag]
        INNER JOIN [__mj].[vwUserEffectivePrincipals] AS [uep]
            ON [uep].[PrincipalType] = [rag].[PrincipalType]
           AND [uep].[PrincipalID] = [rag].[PrincipalID]
        WHERE [rag].[EntityID] = ''1FC60BDA-25B8-473B-ACE5-1238670D3535''
          AND [rag].[RecordUUID] IS NOT NULL
          AND [uep].[UserID] = ''{{UserID}}''
          AND [rag].[CanRead] = 1
          AND [uep].[MaxVisibilityTier] <= [rag].[MaxVisibilityTier]
          AND ([rag].[InheritUpHierarchy] = 1 OR [uep].[ViaHierarchy] = 0)
          AND ([rag].[ExpiresAt] IS NULL OR [rag].[ExpiresAt] > GETUTCDATE())
    )
    OR     [ID] IN (
        SELECT [rag_b].[RecordUUID]
        FROM [__mj].[RecordAccessGrant] AS [rag_b]
        WHERE [rag_b].[EntityID] = ''1FC60BDA-25B8-473B-ACE5-1238670D3535''
          AND [rag_b].[RecordUUID] IS NOT NULL
          AND [rag_b].[CanRead] = 1
          AND ([rag_b].[ExpiresAt] IS NULL OR [rag_b].[ExpiresAt] > GETUTCDATE())
          AND (
              [rag_b].[PrincipalType] = N''Public''
              OR (
                  [rag_b].[PrincipalType] = N''Everyone''
                  AND EXISTS (
                      SELECT 1
                      FROM [__mj].[User] AS [eu]
                      WHERE [eu].[ID] = ''{{UserID}}''
                        AND [eu].[ID] <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''
                        AND ''{{IsAnonymous}}'' <> ''1''
                  )
              )
          )
    )
    OR     (
        [FormID] IS NOT NULL
        AND     [FormID] IN (
            SELECT [rag].[RecordUUID]
            FROM [__mj].[RecordAccessGrant] AS [rag]
            INNER JOIN [__mj].[vwUserEffectivePrincipals] AS [uep]
                ON [uep].[PrincipalType] = [rag].[PrincipalType]
               AND [uep].[PrincipalID] = [rag].[PrincipalID]
            WHERE [rag].[EntityID] = ''C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8''
              AND [rag].[RecordUUID] IS NOT NULL
              AND [uep].[UserID] = ''{{UserID}}''
              AND [rag].[CanRead] = 1
              AND [uep].[MaxVisibilityTier] <= [rag].[MaxVisibilityTier]
              AND ([rag].[InheritUpHierarchy] = 1 OR [uep].[ViaHierarchy] = 0)
              AND ([rag].[ExpiresAt] IS NULL OR [rag].[ExpiresAt] > GETUTCDATE())
        )
    )
    OR     (
        [FormID] IS NOT NULL
        AND     [FormID] IN (
            SELECT [rag_b].[RecordUUID]
            FROM [__mj].[RecordAccessGrant] AS [rag_b]
            WHERE [rag_b].[EntityID] = ''C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8''
              AND [rag_b].[RecordUUID] IS NOT NULL
              AND [rag_b].[CanRead] = 1
              AND ([rag_b].[ExpiresAt] IS NULL OR [rag_b].[ExpiresAt] > GETUTCDATE())
              AND (
                  [rag_b].[PrincipalType] = N''Public''
                  OR (
                      [rag_b].[PrincipalType] = N''Everyone''
                      AND EXISTS (
                          SELECT 1
                          FROM [__mj].[User] AS [eu]
                          WHERE [eu].[ID] = ''{{UserID}}''
                            AND [eu].[ID] <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''
                            AND ''{{IsAnonymous}}'' <> ''1''
                      )
                  )
              )
        )
    )
)', '{"FilterText":{"postgresql":"(\n    \"ID\" IN (\n        SELECT rag.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag\n        INNER JOIN \"__mj\".\"vwUserEffectivePrincipals\" AS uep\n            ON uep.\"PrincipalType\" = rag.\"PrincipalType\"\n           AND uep.\"PrincipalID\" = rag.\"PrincipalID\"\n        WHERE rag.\"EntityID\" = ''1FC60BDA-25B8-473B-ACE5-1238670D3535''\n          AND rag.\"RecordUUID\" IS NOT NULL\n          AND uep.\"UserID\" = ''{{UserID}}''\n          AND rag.\"CanRead\" = TRUE\n          AND uep.\"MaxVisibilityTier\" <= rag.\"MaxVisibilityTier\"\n          AND (rag.\"InheritUpHierarchy\" = TRUE OR uep.\"ViaHierarchy\" = FALSE)\n          AND (rag.\"ExpiresAt\" IS NULL OR rag.\"ExpiresAt\" > NOW())\n    )\n    OR     \"ID\" IN (\n        SELECT rag_b.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag_b\n        WHERE rag_b.\"EntityID\" = ''1FC60BDA-25B8-473B-ACE5-1238670D3535''\n          AND rag_b.\"RecordUUID\" IS NOT NULL\n          AND rag_b.\"CanRead\" = TRUE\n          AND (rag_b.\"ExpiresAt\" IS NULL OR rag_b.\"ExpiresAt\" > NOW())\n          AND (\n              rag_b.\"PrincipalType\" = ''Public''\n              OR (\n                  rag_b.\"PrincipalType\" = ''Everyone''\n                  AND EXISTS (\n                      SELECT 1\n                      FROM \"__mj\".\"User\" AS eu\n                      WHERE eu.\"ID\" = ''{{UserID}}''\n                        AND eu.\"ID\" <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''\n                        AND ''{{IsAnonymous}}'' <> ''1''\n                  )\n              )\n          )\n    )\n    OR     (\n        \"FormID\" IS NOT NULL\n        AND     \"FormID\" IN (\n            SELECT rag.\"RecordUUID\"\n            FROM \"__mj\".\"RecordAccessGrant\" AS rag\n            INNER JOIN \"__mj\".\"vwUserEffectivePrincipals\" AS uep\n                ON uep.\"PrincipalType\" = rag.\"PrincipalType\"\n               AND uep.\"PrincipalID\" = rag.\"PrincipalID\"\n            WHERE rag.\"EntityID\" = ''C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8''\n              AND rag.\"RecordUUID\" IS NOT NULL\n              AND uep.\"UserID\" = ''{{UserID}}''\n              AND rag.\"CanRead\" = TRUE\n              AND uep.\"MaxVisibilityTier\" <= rag.\"MaxVisibilityTier\"\n              AND (rag.\"InheritUpHierarchy\" = TRUE OR uep.\"ViaHierarchy\" = FALSE)\n              AND (rag.\"ExpiresAt\" IS NULL OR rag.\"ExpiresAt\" > NOW())\n        )\n    )\n    OR     (\n        \"FormID\" IS NOT NULL\n        AND     \"FormID\" IN (\n            SELECT rag_b.\"RecordUUID\"\n            FROM \"__mj\".\"RecordAccessGrant\" AS rag_b\n            WHERE rag_b.\"EntityID\" = ''C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8''\n              AND rag_b.\"RecordUUID\" IS NOT NULL\n              AND rag_b.\"CanRead\" = TRUE\n              AND (rag_b.\"ExpiresAt\" IS NULL OR rag_b.\"ExpiresAt\" > NOW())\n              AND (\n                  rag_b.\"PrincipalType\" = ''Public''\n                  OR (\n                      rag_b.\"PrincipalType\" = ''Everyone''\n                      AND EXISTS (\n                          SELECT 1\n                          FROM \"__mj\".\"User\" AS eu\n                          WHERE eu.\"ID\" = ''{{UserID}}''\n                            AND eu.\"ID\" <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''\n                            AND ''{{IsAnonymous}}'' <> ''1''\n                      )\n                  )\n              )\n        )\n    )\n)"},"_meta":{"translatedBy":"generator","sourceDialect":"sqlserver","verified":true}}');
    END IF;
END $mj_flt$;

DO $mj_flt$
BEGIN
    IF EXISTS (SELECT 1 FROM ${mjSchema}."RowLevelSecurityFilter" WHERE "ID" = 'E35D3639-52A2-4B62-8F74-2A74E794F7E5'::uuid OR "Name" = 'UI: Accessible Form Distribution Recipients') THEN
        UPDATE ${mjSchema}."RowLevelSecurityFilter"
        SET "Name" = 'UI: Accessible Form Distribution Recipients',
            "Description" = 'Native RecordAccessGrant read access for MJ_BizApps_Forms: Form Distribution Recipients.',
            "FilterText" = '(
(
    [ID] IN (
        SELECT [rag].[RecordUUID]
        FROM [__mj].[RecordAccessGrant] AS [rag]
        INNER JOIN [__mj].[vwUserEffectivePrincipals] AS [uep]
            ON [uep].[PrincipalType] = [rag].[PrincipalType]
           AND [uep].[PrincipalID] = [rag].[PrincipalID]
        WHERE [rag].[EntityID] = (SELECT TOP 1 [ID] FROM [${mjSchema}].[Entity] WHERE [BaseTable] = N''FormDistributionRecipient'' AND [SchemaName] = N''${flyway:defaultSchema}'')
          AND [rag].[RecordUUID] IS NOT NULL
          AND [uep].[UserID] = ''{{UserID}}''
          AND [rag].[CanRead] = 1
          AND [uep].[MaxVisibilityTier] <= [rag].[MaxVisibilityTier]
          AND ([rag].[InheritUpHierarchy] = 1 OR [uep].[ViaHierarchy] = 0)
          AND ([rag].[ExpiresAt] IS NULL OR [rag].[ExpiresAt] > GETUTCDATE())
    )
    OR     [ID] IN (
        SELECT [rag_b].[RecordUUID]
        FROM [__mj].[RecordAccessGrant] AS [rag_b]
        WHERE [rag_b].[EntityID] = (SELECT TOP 1 [ID] FROM [${mjSchema}].[Entity] WHERE [BaseTable] = N''FormDistributionRecipient'' AND [SchemaName] = N''${flyway:defaultSchema}'')
          AND [rag_b].[RecordUUID] IS NOT NULL
          AND [rag_b].[CanRead] = 1
          AND ([rag_b].[ExpiresAt] IS NULL OR [rag_b].[ExpiresAt] > GETUTCDATE())
          AND (
              [rag_b].[PrincipalType] = N''Public''
              OR (
                  [rag_b].[PrincipalType] = N''Everyone''
                  AND EXISTS (
                      SELECT 1
                      FROM [__mj].[User] AS [eu]
                      WHERE [eu].[ID] = ''{{UserID}}''
                        AND [eu].[ID] <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''
                        AND ''{{IsAnonymous}}'' <> ''1''
                  )
              )
          )
    )
    OR     (
        [FormDistributionID] IS NOT NULL
        AND     [FormDistributionID] IN (
            SELECT [rag].[RecordUUID]
            FROM [__mj].[RecordAccessGrant] AS [rag]
            INNER JOIN [__mj].[vwUserEffectivePrincipals] AS [uep]
                ON [uep].[PrincipalType] = [rag].[PrincipalType]
               AND [uep].[PrincipalID] = [rag].[PrincipalID]
            WHERE [rag].[EntityID] = ''1FC60BDA-25B8-473B-ACE5-1238670D3535''
              AND [rag].[RecordUUID] IS NOT NULL
              AND [uep].[UserID] = ''{{UserID}}''
              AND [rag].[CanRead] = 1
              AND [uep].[MaxVisibilityTier] <= [rag].[MaxVisibilityTier]
              AND ([rag].[InheritUpHierarchy] = 1 OR [uep].[ViaHierarchy] = 0)
              AND ([rag].[ExpiresAt] IS NULL OR [rag].[ExpiresAt] > GETUTCDATE())
        )
    )
    OR     (
        [FormDistributionID] IS NOT NULL
        AND     [FormDistributionID] IN (
            SELECT [rag_b].[RecordUUID]
            FROM [__mj].[RecordAccessGrant] AS [rag_b]
            WHERE [rag_b].[EntityID] = ''1FC60BDA-25B8-473B-ACE5-1238670D3535''
              AND [rag_b].[RecordUUID] IS NOT NULL
              AND [rag_b].[CanRead] = 1
              AND ([rag_b].[ExpiresAt] IS NULL OR [rag_b].[ExpiresAt] > GETUTCDATE())
              AND (
                  [rag_b].[PrincipalType] = N''Public''
                  OR (
                      [rag_b].[PrincipalType] = N''Everyone''
                      AND EXISTS (
                          SELECT 1
                          FROM [__mj].[User] AS [eu]
                          WHERE [eu].[ID] = ''{{UserID}}''
                            AND [eu].[ID] <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''
                            AND ''{{IsAnonymous}}'' <> ''1''
                      )
                  )
              )
        )
    )
)
    OR [FormDistributionID] IN (
    SELECT [mp].[ID]
    FROM [__mj_BizAppsForms].[FormDistribution] AS [mp]
    WHERE [mp].[FormID] IN (
        SELECT [rag].[RecordUUID]
        FROM [__mj].[RecordAccessGrant] AS [rag]
        INNER JOIN [__mj].[vwUserEffectivePrincipals] AS [uep]
            ON [uep].[PrincipalType] = [rag].[PrincipalType]
           AND [uep].[PrincipalID] = [rag].[PrincipalID]
        WHERE [rag].[EntityID] = ''C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8''
          AND [rag].[RecordUUID] IS NOT NULL
          AND [uep].[UserID] = ''{{UserID}}''
          AND [rag].[CanRead] = 1
          AND [uep].[MaxVisibilityTier] <= [rag].[MaxVisibilityTier]
          AND ([rag].[InheritUpHierarchy] = 1 OR [uep].[ViaHierarchy] = 0)
          AND ([rag].[ExpiresAt] IS NULL OR [rag].[ExpiresAt] > GETUTCDATE())
    )
       OR [mp].[FormID] IN (
        SELECT [rag_b].[RecordUUID]
        FROM [__mj].[RecordAccessGrant] AS [rag_b]
        WHERE [rag_b].[EntityID] = ''C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8''
          AND [rag_b].[RecordUUID] IS NOT NULL
          AND [rag_b].[CanRead] = 1
          AND ([rag_b].[ExpiresAt] IS NULL OR [rag_b].[ExpiresAt] > GETUTCDATE())
          AND (
              [rag_b].[PrincipalType] = N''Public''
              OR (
                  [rag_b].[PrincipalType] = N''Everyone''
                  AND EXISTS (
                      SELECT 1 FROM [__mj].[User] AS [eu]
                      WHERE [eu].[ID] = ''{{UserID}}''
                        AND [eu].[ID] <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''
                        AND ''{{IsAnonymous}}'' <> ''1''
                  )
              )
          )
    )
)
)',
            "PlatformVariants" = '{"FilterText":{"postgresql":"(\n(\n    \"ID\" IN (\n        SELECT rag.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag\n        INNER JOIN \"__mj\".\"vwUserEffectivePrincipals\" AS uep\n            ON uep.\"PrincipalType\" = rag.\"PrincipalType\"\n           AND uep.\"PrincipalID\" = rag.\"PrincipalID\"\n        WHERE rag.\"EntityID\" = (SELECT \"ID\" FROM \"${mjSchema}\".\"Entity\" WHERE \"BaseTable\" = ''FormDistributionRecipient'' AND \"SchemaName\" = ''${flyway:defaultSchema}'' LIMIT 1)\n          AND rag.\"RecordUUID\" IS NOT NULL\n          AND uep.\"UserID\" = ''{{UserID}}''\n          AND rag.\"CanRead\" = TRUE\n          AND uep.\"MaxVisibilityTier\" <= rag.\"MaxVisibilityTier\"\n          AND (rag.\"InheritUpHierarchy\" = TRUE OR uep.\"ViaHierarchy\" = FALSE)\n          AND (rag.\"ExpiresAt\" IS NULL OR rag.\"ExpiresAt\" > NOW())\n    )\n    OR     \"ID\" IN (\n        SELECT rag_b.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag_b\n        WHERE rag_b.\"EntityID\" = (SELECT \"ID\" FROM \"${mjSchema}\".\"Entity\" WHERE \"BaseTable\" = ''FormDistributionRecipient'' AND \"SchemaName\" = ''${flyway:defaultSchema}'' LIMIT 1)\n          AND rag_b.\"RecordUUID\" IS NOT NULL\n          AND rag_b.\"CanRead\" = TRUE\n          AND (rag_b.\"ExpiresAt\" IS NULL OR rag_b.\"ExpiresAt\" > NOW())\n          AND (\n              rag_b.\"PrincipalType\" = ''Public''\n              OR (\n                  rag_b.\"PrincipalType\" = ''Everyone''\n                  AND EXISTS (\n                      SELECT 1\n                      FROM \"__mj\".\"User\" AS eu\n                      WHERE eu.\"ID\" = ''{{UserID}}''\n                        AND eu.\"ID\" <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''\n                        AND ''{{IsAnonymous}}'' <> ''1''\n                  )\n              )\n          )\n    )\n    OR     (\n        \"FormDistributionID\" IS NOT NULL\n        AND     \"FormDistributionID\" IN (\n            SELECT rag.\"RecordUUID\"\n            FROM \"__mj\".\"RecordAccessGrant\" AS rag\n            INNER JOIN \"__mj\".\"vwUserEffectivePrincipals\" AS uep\n                ON uep.\"PrincipalType\" = rag.\"PrincipalType\"\n               AND uep.\"PrincipalID\" = rag.\"PrincipalID\"\n            WHERE rag.\"EntityID\" = ''1FC60BDA-25B8-473B-ACE5-1238670D3535''\n              AND rag.\"RecordUUID\" IS NOT NULL\n              AND uep.\"UserID\" = ''{{UserID}}''\n              AND rag.\"CanRead\" = TRUE\n              AND uep.\"MaxVisibilityTier\" <= rag.\"MaxVisibilityTier\"\n              AND (rag.\"InheritUpHierarchy\" = TRUE OR uep.\"ViaHierarchy\" = FALSE)\n              AND (rag.\"ExpiresAt\" IS NULL OR rag.\"ExpiresAt\" > NOW())\n        )\n    )\n    OR     (\n        \"FormDistributionID\" IS NOT NULL\n        AND     \"FormDistributionID\" IN (\n            SELECT rag_b.\"RecordUUID\"\n            FROM \"__mj\".\"RecordAccessGrant\" AS rag_b\n            WHERE rag_b.\"EntityID\" = ''1FC60BDA-25B8-473B-ACE5-1238670D3535''\n              AND rag_b.\"RecordUUID\" IS NOT NULL\n              AND rag_b.\"CanRead\" = TRUE\n              AND (rag_b.\"ExpiresAt\" IS NULL OR rag_b.\"ExpiresAt\" > NOW())\n              AND (\n                  rag_b.\"PrincipalType\" = ''Public''\n                  OR (\n                      rag_b.\"PrincipalType\" = ''Everyone''\n                      AND EXISTS (\n                          SELECT 1\n                          FROM \"__mj\".\"User\" AS eu\n                          WHERE eu.\"ID\" = ''{{UserID}}''\n                            AND eu.\"ID\" <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''\n                            AND ''{{IsAnonymous}}'' <> ''1''\n                      )\n                  )\n              )\n        )\n    )\n)\n    OR \"FormDistributionID\" IN (\n    SELECT mp.\"ID\"\n    FROM \"${flyway:defaultSchema}\".\"FormDistribution\" AS mp\n    WHERE mp.\"FormID\" IN (\n        SELECT rag.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag\n        INNER JOIN \"__mj\".\"vwUserEffectivePrincipals\" AS uep\n            ON uep.\"PrincipalType\" = rag.\"PrincipalType\"\n           AND uep.\"PrincipalID\" = rag.\"PrincipalID\"\n        WHERE rag.\"EntityID\" = ''C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8''\n          AND rag.\"RecordUUID\" IS NOT NULL\n          AND uep.\"UserID\" = ''{{UserID}}''\n          AND rag.\"CanRead\" = TRUE\n          AND uep.\"MaxVisibilityTier\" <= rag.\"MaxVisibilityTier\"\n          AND (rag.\"InheritUpHierarchy\" = TRUE OR uep.\"ViaHierarchy\" = FALSE)\n          AND (rag.\"ExpiresAt\" IS NULL OR rag.\"ExpiresAt\" > NOW())\n    )\n       OR mp.\"FormID\" IN (\n        SELECT rag_b.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag_b\n        WHERE rag_b.\"EntityID\" = ''C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8''\n          AND rag_b.\"RecordUUID\" IS NOT NULL\n          AND rag_b.\"CanRead\" = TRUE\n          AND (rag_b.\"ExpiresAt\" IS NULL OR rag_b.\"ExpiresAt\" > NOW())\n          AND (\n              rag_b.\"PrincipalType\" = ''Public''\n              OR (\n                  rag_b.\"PrincipalType\" = ''Everyone''\n                  AND EXISTS (\n                      SELECT 1 FROM \"__mj\".\"User\" AS eu\n                      WHERE eu.\"ID\" = ''{{UserID}}''\n                        AND eu.\"ID\" <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''\n                        AND ''{{IsAnonymous}}'' <> ''1''\n                  )\n              )\n          )\n    )\n)\n)"},"_meta":{"translatedBy":"generator","sourceDialect":"sqlserver","verified":true}}'
        WHERE "ID" = 'E35D3639-52A2-4B62-8F74-2A74E794F7E5'::uuid OR "Name" = 'UI: Accessible Form Distribution Recipients';
    ELSE
        INSERT INTO ${mjSchema}."RowLevelSecurityFilter" ("ID", "Name", "Description", "FilterText", "PlatformVariants")
        VALUES ('E35D3639-52A2-4B62-8F74-2A74E794F7E5'::uuid, 'UI: Accessible Form Distribution Recipients', 'Native RecordAccessGrant read access for MJ_BizApps_Forms: Form Distribution Recipients.', '(
(
    [ID] IN (
        SELECT [rag].[RecordUUID]
        FROM [__mj].[RecordAccessGrant] AS [rag]
        INNER JOIN [__mj].[vwUserEffectivePrincipals] AS [uep]
            ON [uep].[PrincipalType] = [rag].[PrincipalType]
           AND [uep].[PrincipalID] = [rag].[PrincipalID]
        WHERE [rag].[EntityID] = (SELECT TOP 1 [ID] FROM [${mjSchema}].[Entity] WHERE [BaseTable] = N''FormDistributionRecipient'' AND [SchemaName] = N''${flyway:defaultSchema}'')
          AND [rag].[RecordUUID] IS NOT NULL
          AND [uep].[UserID] = ''{{UserID}}''
          AND [rag].[CanRead] = 1
          AND [uep].[MaxVisibilityTier] <= [rag].[MaxVisibilityTier]
          AND ([rag].[InheritUpHierarchy] = 1 OR [uep].[ViaHierarchy] = 0)
          AND ([rag].[ExpiresAt] IS NULL OR [rag].[ExpiresAt] > GETUTCDATE())
    )
    OR     [ID] IN (
        SELECT [rag_b].[RecordUUID]
        FROM [__mj].[RecordAccessGrant] AS [rag_b]
        WHERE [rag_b].[EntityID] = (SELECT TOP 1 [ID] FROM [${mjSchema}].[Entity] WHERE [BaseTable] = N''FormDistributionRecipient'' AND [SchemaName] = N''${flyway:defaultSchema}'')
          AND [rag_b].[RecordUUID] IS NOT NULL
          AND [rag_b].[CanRead] = 1
          AND ([rag_b].[ExpiresAt] IS NULL OR [rag_b].[ExpiresAt] > GETUTCDATE())
          AND (
              [rag_b].[PrincipalType] = N''Public''
              OR (
                  [rag_b].[PrincipalType] = N''Everyone''
                  AND EXISTS (
                      SELECT 1
                      FROM [__mj].[User] AS [eu]
                      WHERE [eu].[ID] = ''{{UserID}}''
                        AND [eu].[ID] <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''
                        AND ''{{IsAnonymous}}'' <> ''1''
                  )
              )
          )
    )
    OR     (
        [FormDistributionID] IS NOT NULL
        AND     [FormDistributionID] IN (
            SELECT [rag].[RecordUUID]
            FROM [__mj].[RecordAccessGrant] AS [rag]
            INNER JOIN [__mj].[vwUserEffectivePrincipals] AS [uep]
                ON [uep].[PrincipalType] = [rag].[PrincipalType]
               AND [uep].[PrincipalID] = [rag].[PrincipalID]
            WHERE [rag].[EntityID] = ''1FC60BDA-25B8-473B-ACE5-1238670D3535''
              AND [rag].[RecordUUID] IS NOT NULL
              AND [uep].[UserID] = ''{{UserID}}''
              AND [rag].[CanRead] = 1
              AND [uep].[MaxVisibilityTier] <= [rag].[MaxVisibilityTier]
              AND ([rag].[InheritUpHierarchy] = 1 OR [uep].[ViaHierarchy] = 0)
              AND ([rag].[ExpiresAt] IS NULL OR [rag].[ExpiresAt] > GETUTCDATE())
        )
    )
    OR     (
        [FormDistributionID] IS NOT NULL
        AND     [FormDistributionID] IN (
            SELECT [rag_b].[RecordUUID]
            FROM [__mj].[RecordAccessGrant] AS [rag_b]
            WHERE [rag_b].[EntityID] = ''1FC60BDA-25B8-473B-ACE5-1238670D3535''
              AND [rag_b].[RecordUUID] IS NOT NULL
              AND [rag_b].[CanRead] = 1
              AND ([rag_b].[ExpiresAt] IS NULL OR [rag_b].[ExpiresAt] > GETUTCDATE())
              AND (
                  [rag_b].[PrincipalType] = N''Public''
                  OR (
                      [rag_b].[PrincipalType] = N''Everyone''
                      AND EXISTS (
                          SELECT 1
                          FROM [__mj].[User] AS [eu]
                          WHERE [eu].[ID] = ''{{UserID}}''
                            AND [eu].[ID] <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''
                            AND ''{{IsAnonymous}}'' <> ''1''
                      )
                  )
              )
        )
    )
)
    OR [FormDistributionID] IN (
    SELECT [mp].[ID]
    FROM [__mj_BizAppsForms].[FormDistribution] AS [mp]
    WHERE [mp].[FormID] IN (
        SELECT [rag].[RecordUUID]
        FROM [__mj].[RecordAccessGrant] AS [rag]
        INNER JOIN [__mj].[vwUserEffectivePrincipals] AS [uep]
            ON [uep].[PrincipalType] = [rag].[PrincipalType]
           AND [uep].[PrincipalID] = [rag].[PrincipalID]
        WHERE [rag].[EntityID] = ''C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8''
          AND [rag].[RecordUUID] IS NOT NULL
          AND [uep].[UserID] = ''{{UserID}}''
          AND [rag].[CanRead] = 1
          AND [uep].[MaxVisibilityTier] <= [rag].[MaxVisibilityTier]
          AND ([rag].[InheritUpHierarchy] = 1 OR [uep].[ViaHierarchy] = 0)
          AND ([rag].[ExpiresAt] IS NULL OR [rag].[ExpiresAt] > GETUTCDATE())
    )
       OR [mp].[FormID] IN (
        SELECT [rag_b].[RecordUUID]
        FROM [__mj].[RecordAccessGrant] AS [rag_b]
        WHERE [rag_b].[EntityID] = ''C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8''
          AND [rag_b].[RecordUUID] IS NOT NULL
          AND [rag_b].[CanRead] = 1
          AND ([rag_b].[ExpiresAt] IS NULL OR [rag_b].[ExpiresAt] > GETUTCDATE())
          AND (
              [rag_b].[PrincipalType] = N''Public''
              OR (
                  [rag_b].[PrincipalType] = N''Everyone''
                  AND EXISTS (
                      SELECT 1 FROM [__mj].[User] AS [eu]
                      WHERE [eu].[ID] = ''{{UserID}}''
                        AND [eu].[ID] <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''
                        AND ''{{IsAnonymous}}'' <> ''1''
                  )
              )
          )
    )
)
)', '{"FilterText":{"postgresql":"(\n(\n    \"ID\" IN (\n        SELECT rag.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag\n        INNER JOIN \"__mj\".\"vwUserEffectivePrincipals\" AS uep\n            ON uep.\"PrincipalType\" = rag.\"PrincipalType\"\n           AND uep.\"PrincipalID\" = rag.\"PrincipalID\"\n        WHERE rag.\"EntityID\" = (SELECT \"ID\" FROM \"${mjSchema}\".\"Entity\" WHERE \"BaseTable\" = ''FormDistributionRecipient'' AND \"SchemaName\" = ''${flyway:defaultSchema}'' LIMIT 1)\n          AND rag.\"RecordUUID\" IS NOT NULL\n          AND uep.\"UserID\" = ''{{UserID}}''\n          AND rag.\"CanRead\" = TRUE\n          AND uep.\"MaxVisibilityTier\" <= rag.\"MaxVisibilityTier\"\n          AND (rag.\"InheritUpHierarchy\" = TRUE OR uep.\"ViaHierarchy\" = FALSE)\n          AND (rag.\"ExpiresAt\" IS NULL OR rag.\"ExpiresAt\" > NOW())\n    )\n    OR     \"ID\" IN (\n        SELECT rag_b.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag_b\n        WHERE rag_b.\"EntityID\" = (SELECT \"ID\" FROM \"${mjSchema}\".\"Entity\" WHERE \"BaseTable\" = ''FormDistributionRecipient'' AND \"SchemaName\" = ''${flyway:defaultSchema}'' LIMIT 1)\n          AND rag_b.\"RecordUUID\" IS NOT NULL\n          AND rag_b.\"CanRead\" = TRUE\n          AND (rag_b.\"ExpiresAt\" IS NULL OR rag_b.\"ExpiresAt\" > NOW())\n          AND (\n              rag_b.\"PrincipalType\" = ''Public''\n              OR (\n                  rag_b.\"PrincipalType\" = ''Everyone''\n                  AND EXISTS (\n                      SELECT 1\n                      FROM \"__mj\".\"User\" AS eu\n                      WHERE eu.\"ID\" = ''{{UserID}}''\n                        AND eu.\"ID\" <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''\n                        AND ''{{IsAnonymous}}'' <> ''1''\n                  )\n              )\n          )\n    )\n    OR     (\n        \"FormDistributionID\" IS NOT NULL\n        AND     \"FormDistributionID\" IN (\n            SELECT rag.\"RecordUUID\"\n            FROM \"__mj\".\"RecordAccessGrant\" AS rag\n            INNER JOIN \"__mj\".\"vwUserEffectivePrincipals\" AS uep\n                ON uep.\"PrincipalType\" = rag.\"PrincipalType\"\n               AND uep.\"PrincipalID\" = rag.\"PrincipalID\"\n            WHERE rag.\"EntityID\" = ''1FC60BDA-25B8-473B-ACE5-1238670D3535''\n              AND rag.\"RecordUUID\" IS NOT NULL\n              AND uep.\"UserID\" = ''{{UserID}}''\n              AND rag.\"CanRead\" = TRUE\n              AND uep.\"MaxVisibilityTier\" <= rag.\"MaxVisibilityTier\"\n              AND (rag.\"InheritUpHierarchy\" = TRUE OR uep.\"ViaHierarchy\" = FALSE)\n              AND (rag.\"ExpiresAt\" IS NULL OR rag.\"ExpiresAt\" > NOW())\n        )\n    )\n    OR     (\n        \"FormDistributionID\" IS NOT NULL\n        AND     \"FormDistributionID\" IN (\n            SELECT rag_b.\"RecordUUID\"\n            FROM \"__mj\".\"RecordAccessGrant\" AS rag_b\n            WHERE rag_b.\"EntityID\" = ''1FC60BDA-25B8-473B-ACE5-1238670D3535''\n              AND rag_b.\"RecordUUID\" IS NOT NULL\n              AND rag_b.\"CanRead\" = TRUE\n              AND (rag_b.\"ExpiresAt\" IS NULL OR rag_b.\"ExpiresAt\" > NOW())\n              AND (\n                  rag_b.\"PrincipalType\" = ''Public''\n                  OR (\n                      rag_b.\"PrincipalType\" = ''Everyone''\n                      AND EXISTS (\n                          SELECT 1\n                          FROM \"__mj\".\"User\" AS eu\n                          WHERE eu.\"ID\" = ''{{UserID}}''\n                            AND eu.\"ID\" <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''\n                            AND ''{{IsAnonymous}}'' <> ''1''\n                      )\n                  )\n              )\n        )\n    )\n)\n    OR \"FormDistributionID\" IN (\n    SELECT mp.\"ID\"\n    FROM \"${flyway:defaultSchema}\".\"FormDistribution\" AS mp\n    WHERE mp.\"FormID\" IN (\n        SELECT rag.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag\n        INNER JOIN \"__mj\".\"vwUserEffectivePrincipals\" AS uep\n            ON uep.\"PrincipalType\" = rag.\"PrincipalType\"\n           AND uep.\"PrincipalID\" = rag.\"PrincipalID\"\n        WHERE rag.\"EntityID\" = ''C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8''\n          AND rag.\"RecordUUID\" IS NOT NULL\n          AND uep.\"UserID\" = ''{{UserID}}''\n          AND rag.\"CanRead\" = TRUE\n          AND uep.\"MaxVisibilityTier\" <= rag.\"MaxVisibilityTier\"\n          AND (rag.\"InheritUpHierarchy\" = TRUE OR uep.\"ViaHierarchy\" = FALSE)\n          AND (rag.\"ExpiresAt\" IS NULL OR rag.\"ExpiresAt\" > NOW())\n    )\n       OR mp.\"FormID\" IN (\n        SELECT rag_b.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag_b\n        WHERE rag_b.\"EntityID\" = ''C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8''\n          AND rag_b.\"RecordUUID\" IS NOT NULL\n          AND rag_b.\"CanRead\" = TRUE\n          AND (rag_b.\"ExpiresAt\" IS NULL OR rag_b.\"ExpiresAt\" > NOW())\n          AND (\n              rag_b.\"PrincipalType\" = ''Public''\n              OR (\n                  rag_b.\"PrincipalType\" = ''Everyone''\n                  AND EXISTS (\n                      SELECT 1 FROM \"__mj\".\"User\" AS eu\n                      WHERE eu.\"ID\" = ''{{UserID}}''\n                        AND eu.\"ID\" <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''\n                        AND ''{{IsAnonymous}}'' <> ''1''\n                  )\n              )\n          )\n    )\n)\n)"},"_meta":{"translatedBy":"generator","sourceDialect":"sqlserver","verified":true}}');
    END IF;
END $mj_flt$;

DO $mj_flt$
BEGIN
    IF EXISTS (SELECT 1 FROM ${mjSchema}."RowLevelSecurityFilter" WHERE "ID" = 'F6D0744A-BC5D-4A18-B5D6-5BCA95103B9A'::uuid OR "Name" = 'UI: Accessible Form Responses') THEN
        UPDATE ${mjSchema}."RowLevelSecurityFilter"
        SET "Name" = 'UI: Accessible Form Responses',
            "Description" = 'Native RecordAccessGrant read access for MJ_BizApps_Forms: Form Responses.',
            "FilterText" = '(
    [ID] IN (
        SELECT [rag].[RecordUUID]
        FROM [__mj].[RecordAccessGrant] AS [rag]
        INNER JOIN [__mj].[vwUserEffectivePrincipals] AS [uep]
            ON [uep].[PrincipalType] = [rag].[PrincipalType]
           AND [uep].[PrincipalID] = [rag].[PrincipalID]
        WHERE [rag].[EntityID] = ''63600739-7165-4BDC-B7D7-19A1B1951DFA''
          AND [rag].[RecordUUID] IS NOT NULL
          AND [uep].[UserID] = ''{{UserID}}''
          AND [rag].[CanRead] = 1
          AND [uep].[MaxVisibilityTier] <= [rag].[MaxVisibilityTier]
          AND ([rag].[InheritUpHierarchy] = 1 OR [uep].[ViaHierarchy] = 0)
          AND ([rag].[ExpiresAt] IS NULL OR [rag].[ExpiresAt] > GETUTCDATE())
    )
    OR     [ID] IN (
        SELECT [rag_b].[RecordUUID]
        FROM [__mj].[RecordAccessGrant] AS [rag_b]
        WHERE [rag_b].[EntityID] = ''63600739-7165-4BDC-B7D7-19A1B1951DFA''
          AND [rag_b].[RecordUUID] IS NOT NULL
          AND [rag_b].[CanRead] = 1
          AND ([rag_b].[ExpiresAt] IS NULL OR [rag_b].[ExpiresAt] > GETUTCDATE())
          AND (
              [rag_b].[PrincipalType] = N''Public''
              OR (
                  [rag_b].[PrincipalType] = N''Everyone''
                  AND EXISTS (
                      SELECT 1
                      FROM [__mj].[User] AS [eu]
                      WHERE [eu].[ID] = ''{{UserID}}''
                        AND [eu].[ID] <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''
                        AND ''{{IsAnonymous}}'' <> ''1''
                  )
              )
          )
    )
    OR     (
        [FormID] IS NOT NULL
        AND     [FormID] IN (
            SELECT [rag].[RecordUUID]
            FROM [__mj].[RecordAccessGrant] AS [rag]
            INNER JOIN [__mj].[vwUserEffectivePrincipals] AS [uep]
                ON [uep].[PrincipalType] = [rag].[PrincipalType]
               AND [uep].[PrincipalID] = [rag].[PrincipalID]
            WHERE [rag].[EntityID] = ''C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8''
              AND [rag].[RecordUUID] IS NOT NULL
              AND [uep].[UserID] = ''{{UserID}}''
              AND [rag].[CanRead] = 1
              AND [uep].[MaxVisibilityTier] <= [rag].[MaxVisibilityTier]
              AND ([rag].[InheritUpHierarchy] = 1 OR [uep].[ViaHierarchy] = 0)
              AND ([rag].[ExpiresAt] IS NULL OR [rag].[ExpiresAt] > GETUTCDATE())
        )
    )
    OR     (
        [FormID] IS NOT NULL
        AND     [FormID] IN (
            SELECT [rag_b].[RecordUUID]
            FROM [__mj].[RecordAccessGrant] AS [rag_b]
            WHERE [rag_b].[EntityID] = ''C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8''
              AND [rag_b].[RecordUUID] IS NOT NULL
              AND [rag_b].[CanRead] = 1
              AND ([rag_b].[ExpiresAt] IS NULL OR [rag_b].[ExpiresAt] > GETUTCDATE())
              AND (
                  [rag_b].[PrincipalType] = N''Public''
                  OR (
                      [rag_b].[PrincipalType] = N''Everyone''
                      AND EXISTS (
                          SELECT 1
                          FROM [__mj].[User] AS [eu]
                          WHERE [eu].[ID] = ''{{UserID}}''
                            AND [eu].[ID] <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''
                            AND ''{{IsAnonymous}}'' <> ''1''
                      )
                  )
              )
        )
    )
)',
            "PlatformVariants" = '{"FilterText":{"postgresql":"(\n    \"ID\" IN (\n        SELECT rag.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag\n        INNER JOIN \"__mj\".\"vwUserEffectivePrincipals\" AS uep\n            ON uep.\"PrincipalType\" = rag.\"PrincipalType\"\n           AND uep.\"PrincipalID\" = rag.\"PrincipalID\"\n        WHERE rag.\"EntityID\" = ''63600739-7165-4BDC-B7D7-19A1B1951DFA''\n          AND rag.\"RecordUUID\" IS NOT NULL\n          AND uep.\"UserID\" = ''{{UserID}}''\n          AND rag.\"CanRead\" = TRUE\n          AND uep.\"MaxVisibilityTier\" <= rag.\"MaxVisibilityTier\"\n          AND (rag.\"InheritUpHierarchy\" = TRUE OR uep.\"ViaHierarchy\" = FALSE)\n          AND (rag.\"ExpiresAt\" IS NULL OR rag.\"ExpiresAt\" > NOW())\n    )\n    OR     \"ID\" IN (\n        SELECT rag_b.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag_b\n        WHERE rag_b.\"EntityID\" = ''63600739-7165-4BDC-B7D7-19A1B1951DFA''\n          AND rag_b.\"RecordUUID\" IS NOT NULL\n          AND rag_b.\"CanRead\" = TRUE\n          AND (rag_b.\"ExpiresAt\" IS NULL OR rag_b.\"ExpiresAt\" > NOW())\n          AND (\n              rag_b.\"PrincipalType\" = ''Public''\n              OR (\n                  rag_b.\"PrincipalType\" = ''Everyone''\n                  AND EXISTS (\n                      SELECT 1\n                      FROM \"__mj\".\"User\" AS eu\n                      WHERE eu.\"ID\" = ''{{UserID}}''\n                        AND eu.\"ID\" <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''\n                        AND ''{{IsAnonymous}}'' <> ''1''\n                  )\n              )\n          )\n    )\n    OR     (\n        \"FormID\" IS NOT NULL\n        AND     \"FormID\" IN (\n            SELECT rag.\"RecordUUID\"\n            FROM \"__mj\".\"RecordAccessGrant\" AS rag\n            INNER JOIN \"__mj\".\"vwUserEffectivePrincipals\" AS uep\n                ON uep.\"PrincipalType\" = rag.\"PrincipalType\"\n               AND uep.\"PrincipalID\" = rag.\"PrincipalID\"\n            WHERE rag.\"EntityID\" = ''C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8''\n              AND rag.\"RecordUUID\" IS NOT NULL\n              AND uep.\"UserID\" = ''{{UserID}}''\n              AND rag.\"CanRead\" = TRUE\n              AND uep.\"MaxVisibilityTier\" <= rag.\"MaxVisibilityTier\"\n              AND (rag.\"InheritUpHierarchy\" = TRUE OR uep.\"ViaHierarchy\" = FALSE)\n              AND (rag.\"ExpiresAt\" IS NULL OR rag.\"ExpiresAt\" > NOW())\n        )\n    )\n    OR     (\n        \"FormID\" IS NOT NULL\n        AND     \"FormID\" IN (\n            SELECT rag_b.\"RecordUUID\"\n            FROM \"__mj\".\"RecordAccessGrant\" AS rag_b\n            WHERE rag_b.\"EntityID\" = ''C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8''\n              AND rag_b.\"RecordUUID\" IS NOT NULL\n              AND rag_b.\"CanRead\" = TRUE\n              AND (rag_b.\"ExpiresAt\" IS NULL OR rag_b.\"ExpiresAt\" > NOW())\n              AND (\n                  rag_b.\"PrincipalType\" = ''Public''\n                  OR (\n                      rag_b.\"PrincipalType\" = ''Everyone''\n                      AND EXISTS (\n                          SELECT 1\n                          FROM \"__mj\".\"User\" AS eu\n                          WHERE eu.\"ID\" = ''{{UserID}}''\n                            AND eu.\"ID\" <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''\n                            AND ''{{IsAnonymous}}'' <> ''1''\n                      )\n                  )\n              )\n        )\n    )\n)"},"_meta":{"translatedBy":"generator","sourceDialect":"sqlserver","verified":true}}'
        WHERE "ID" = 'F6D0744A-BC5D-4A18-B5D6-5BCA95103B9A'::uuid OR "Name" = 'UI: Accessible Form Responses';
    ELSE
        INSERT INTO ${mjSchema}."RowLevelSecurityFilter" ("ID", "Name", "Description", "FilterText", "PlatformVariants")
        VALUES ('F6D0744A-BC5D-4A18-B5D6-5BCA95103B9A'::uuid, 'UI: Accessible Form Responses', 'Native RecordAccessGrant read access for MJ_BizApps_Forms: Form Responses.', '(
    [ID] IN (
        SELECT [rag].[RecordUUID]
        FROM [__mj].[RecordAccessGrant] AS [rag]
        INNER JOIN [__mj].[vwUserEffectivePrincipals] AS [uep]
            ON [uep].[PrincipalType] = [rag].[PrincipalType]
           AND [uep].[PrincipalID] = [rag].[PrincipalID]
        WHERE [rag].[EntityID] = ''63600739-7165-4BDC-B7D7-19A1B1951DFA''
          AND [rag].[RecordUUID] IS NOT NULL
          AND [uep].[UserID] = ''{{UserID}}''
          AND [rag].[CanRead] = 1
          AND [uep].[MaxVisibilityTier] <= [rag].[MaxVisibilityTier]
          AND ([rag].[InheritUpHierarchy] = 1 OR [uep].[ViaHierarchy] = 0)
          AND ([rag].[ExpiresAt] IS NULL OR [rag].[ExpiresAt] > GETUTCDATE())
    )
    OR     [ID] IN (
        SELECT [rag_b].[RecordUUID]
        FROM [__mj].[RecordAccessGrant] AS [rag_b]
        WHERE [rag_b].[EntityID] = ''63600739-7165-4BDC-B7D7-19A1B1951DFA''
          AND [rag_b].[RecordUUID] IS NOT NULL
          AND [rag_b].[CanRead] = 1
          AND ([rag_b].[ExpiresAt] IS NULL OR [rag_b].[ExpiresAt] > GETUTCDATE())
          AND (
              [rag_b].[PrincipalType] = N''Public''
              OR (
                  [rag_b].[PrincipalType] = N''Everyone''
                  AND EXISTS (
                      SELECT 1
                      FROM [__mj].[User] AS [eu]
                      WHERE [eu].[ID] = ''{{UserID}}''
                        AND [eu].[ID] <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''
                        AND ''{{IsAnonymous}}'' <> ''1''
                  )
              )
          )
    )
    OR     (
        [FormID] IS NOT NULL
        AND     [FormID] IN (
            SELECT [rag].[RecordUUID]
            FROM [__mj].[RecordAccessGrant] AS [rag]
            INNER JOIN [__mj].[vwUserEffectivePrincipals] AS [uep]
                ON [uep].[PrincipalType] = [rag].[PrincipalType]
               AND [uep].[PrincipalID] = [rag].[PrincipalID]
            WHERE [rag].[EntityID] = ''C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8''
              AND [rag].[RecordUUID] IS NOT NULL
              AND [uep].[UserID] = ''{{UserID}}''
              AND [rag].[CanRead] = 1
              AND [uep].[MaxVisibilityTier] <= [rag].[MaxVisibilityTier]
              AND ([rag].[InheritUpHierarchy] = 1 OR [uep].[ViaHierarchy] = 0)
              AND ([rag].[ExpiresAt] IS NULL OR [rag].[ExpiresAt] > GETUTCDATE())
        )
    )
    OR     (
        [FormID] IS NOT NULL
        AND     [FormID] IN (
            SELECT [rag_b].[RecordUUID]
            FROM [__mj].[RecordAccessGrant] AS [rag_b]
            WHERE [rag_b].[EntityID] = ''C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8''
              AND [rag_b].[RecordUUID] IS NOT NULL
              AND [rag_b].[CanRead] = 1
              AND ([rag_b].[ExpiresAt] IS NULL OR [rag_b].[ExpiresAt] > GETUTCDATE())
              AND (
                  [rag_b].[PrincipalType] = N''Public''
                  OR (
                      [rag_b].[PrincipalType] = N''Everyone''
                      AND EXISTS (
                          SELECT 1
                          FROM [__mj].[User] AS [eu]
                          WHERE [eu].[ID] = ''{{UserID}}''
                            AND [eu].[ID] <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''
                            AND ''{{IsAnonymous}}'' <> ''1''
                      )
                  )
              )
        )
    )
)', '{"FilterText":{"postgresql":"(\n    \"ID\" IN (\n        SELECT rag.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag\n        INNER JOIN \"__mj\".\"vwUserEffectivePrincipals\" AS uep\n            ON uep.\"PrincipalType\" = rag.\"PrincipalType\"\n           AND uep.\"PrincipalID\" = rag.\"PrincipalID\"\n        WHERE rag.\"EntityID\" = ''63600739-7165-4BDC-B7D7-19A1B1951DFA''\n          AND rag.\"RecordUUID\" IS NOT NULL\n          AND uep.\"UserID\" = ''{{UserID}}''\n          AND rag.\"CanRead\" = TRUE\n          AND uep.\"MaxVisibilityTier\" <= rag.\"MaxVisibilityTier\"\n          AND (rag.\"InheritUpHierarchy\" = TRUE OR uep.\"ViaHierarchy\" = FALSE)\n          AND (rag.\"ExpiresAt\" IS NULL OR rag.\"ExpiresAt\" > NOW())\n    )\n    OR     \"ID\" IN (\n        SELECT rag_b.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag_b\n        WHERE rag_b.\"EntityID\" = ''63600739-7165-4BDC-B7D7-19A1B1951DFA''\n          AND rag_b.\"RecordUUID\" IS NOT NULL\n          AND rag_b.\"CanRead\" = TRUE\n          AND (rag_b.\"ExpiresAt\" IS NULL OR rag_b.\"ExpiresAt\" > NOW())\n          AND (\n              rag_b.\"PrincipalType\" = ''Public''\n              OR (\n                  rag_b.\"PrincipalType\" = ''Everyone''\n                  AND EXISTS (\n                      SELECT 1\n                      FROM \"__mj\".\"User\" AS eu\n                      WHERE eu.\"ID\" = ''{{UserID}}''\n                        AND eu.\"ID\" <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''\n                        AND ''{{IsAnonymous}}'' <> ''1''\n                  )\n              )\n          )\n    )\n    OR     (\n        \"FormID\" IS NOT NULL\n        AND     \"FormID\" IN (\n            SELECT rag.\"RecordUUID\"\n            FROM \"__mj\".\"RecordAccessGrant\" AS rag\n            INNER JOIN \"__mj\".\"vwUserEffectivePrincipals\" AS uep\n                ON uep.\"PrincipalType\" = rag.\"PrincipalType\"\n               AND uep.\"PrincipalID\" = rag.\"PrincipalID\"\n            WHERE rag.\"EntityID\" = ''C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8''\n              AND rag.\"RecordUUID\" IS NOT NULL\n              AND uep.\"UserID\" = ''{{UserID}}''\n              AND rag.\"CanRead\" = TRUE\n              AND uep.\"MaxVisibilityTier\" <= rag.\"MaxVisibilityTier\"\n              AND (rag.\"InheritUpHierarchy\" = TRUE OR uep.\"ViaHierarchy\" = FALSE)\n              AND (rag.\"ExpiresAt\" IS NULL OR rag.\"ExpiresAt\" > NOW())\n        )\n    )\n    OR     (\n        \"FormID\" IS NOT NULL\n        AND     \"FormID\" IN (\n            SELECT rag_b.\"RecordUUID\"\n            FROM \"__mj\".\"RecordAccessGrant\" AS rag_b\n            WHERE rag_b.\"EntityID\" = ''C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8''\n              AND rag_b.\"RecordUUID\" IS NOT NULL\n              AND rag_b.\"CanRead\" = TRUE\n              AND (rag_b.\"ExpiresAt\" IS NULL OR rag_b.\"ExpiresAt\" > NOW())\n              AND (\n                  rag_b.\"PrincipalType\" = ''Public''\n                  OR (\n                      rag_b.\"PrincipalType\" = ''Everyone''\n                      AND EXISTS (\n                          SELECT 1\n                          FROM \"__mj\".\"User\" AS eu\n                          WHERE eu.\"ID\" = ''{{UserID}}''\n                            AND eu.\"ID\" <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''\n                            AND ''{{IsAnonymous}}'' <> ''1''\n                      )\n                  )\n              )\n        )\n    )\n)"},"_meta":{"translatedBy":"generator","sourceDialect":"sqlserver","verified":true}}');
    END IF;
END $mj_flt$;

DO $mj_flt$
BEGIN
    IF EXISTS (SELECT 1 FROM ${mjSchema}."RowLevelSecurityFilter" WHERE "ID" = '36FF8E56-2BE8-4FDF-B14B-996FC8AB557A'::uuid OR "Name" = 'UI: Accessible Form Response Answers') THEN
        UPDATE ${mjSchema}."RowLevelSecurityFilter"
        SET "Name" = 'UI: Accessible Form Response Answers',
            "Description" = 'Native RecordAccessGrant read access for MJ_BizApps_Forms: Form Response Answers.',
            "FilterText" = '(
(
    [ID] IN (
        SELECT [rag].[RecordUUID]
        FROM [__mj].[RecordAccessGrant] AS [rag]
        INNER JOIN [__mj].[vwUserEffectivePrincipals] AS [uep]
            ON [uep].[PrincipalType] = [rag].[PrincipalType]
           AND [uep].[PrincipalID] = [rag].[PrincipalID]
        WHERE [rag].[EntityID] = ''D03BCDF5-0B32-4EA8-88E8-F73D70A90810''
          AND [rag].[RecordUUID] IS NOT NULL
          AND [uep].[UserID] = ''{{UserID}}''
          AND [rag].[CanRead] = 1
          AND [uep].[MaxVisibilityTier] <= [rag].[MaxVisibilityTier]
          AND ([rag].[InheritUpHierarchy] = 1 OR [uep].[ViaHierarchy] = 0)
          AND ([rag].[ExpiresAt] IS NULL OR [rag].[ExpiresAt] > GETUTCDATE())
    )
    OR     [ID] IN (
        SELECT [rag_b].[RecordUUID]
        FROM [__mj].[RecordAccessGrant] AS [rag_b]
        WHERE [rag_b].[EntityID] = ''D03BCDF5-0B32-4EA8-88E8-F73D70A90810''
          AND [rag_b].[RecordUUID] IS NOT NULL
          AND [rag_b].[CanRead] = 1
          AND ([rag_b].[ExpiresAt] IS NULL OR [rag_b].[ExpiresAt] > GETUTCDATE())
          AND (
              [rag_b].[PrincipalType] = N''Public''
              OR (
                  [rag_b].[PrincipalType] = N''Everyone''
                  AND EXISTS (
                      SELECT 1
                      FROM [__mj].[User] AS [eu]
                      WHERE [eu].[ID] = ''{{UserID}}''
                        AND [eu].[ID] <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''
                        AND ''{{IsAnonymous}}'' <> ''1''
                  )
              )
          )
    )
    OR     (
        [ResponseID] IS NOT NULL
        AND     [ResponseID] IN (
            SELECT [rag].[RecordUUID]
            FROM [__mj].[RecordAccessGrant] AS [rag]
            INNER JOIN [__mj].[vwUserEffectivePrincipals] AS [uep]
                ON [uep].[PrincipalType] = [rag].[PrincipalType]
               AND [uep].[PrincipalID] = [rag].[PrincipalID]
            WHERE [rag].[EntityID] = ''63600739-7165-4BDC-B7D7-19A1B1951DFA''
              AND [rag].[RecordUUID] IS NOT NULL
              AND [uep].[UserID] = ''{{UserID}}''
              AND [rag].[CanRead] = 1
              AND [uep].[MaxVisibilityTier] <= [rag].[MaxVisibilityTier]
              AND ([rag].[InheritUpHierarchy] = 1 OR [uep].[ViaHierarchy] = 0)
              AND ([rag].[ExpiresAt] IS NULL OR [rag].[ExpiresAt] > GETUTCDATE())
        )
    )
    OR     (
        [ResponseID] IS NOT NULL
        AND     [ResponseID] IN (
            SELECT [rag_b].[RecordUUID]
            FROM [__mj].[RecordAccessGrant] AS [rag_b]
            WHERE [rag_b].[EntityID] = ''63600739-7165-4BDC-B7D7-19A1B1951DFA''
              AND [rag_b].[RecordUUID] IS NOT NULL
              AND [rag_b].[CanRead] = 1
              AND ([rag_b].[ExpiresAt] IS NULL OR [rag_b].[ExpiresAt] > GETUTCDATE())
              AND (
                  [rag_b].[PrincipalType] = N''Public''
                  OR (
                      [rag_b].[PrincipalType] = N''Everyone''
                      AND EXISTS (
                          SELECT 1
                          FROM [__mj].[User] AS [eu]
                          WHERE [eu].[ID] = ''{{UserID}}''
                            AND [eu].[ID] <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''
                            AND ''{{IsAnonymous}}'' <> ''1''
                      )
                  )
              )
        )
    )
)
    OR [ResponseID] IN (
    SELECT [mp].[ID]
    FROM [__mj_BizAppsForms].[FormResponse] AS [mp]
    WHERE [mp].[FormID] IN (
        SELECT [rag].[RecordUUID]
        FROM [__mj].[RecordAccessGrant] AS [rag]
        INNER JOIN [__mj].[vwUserEffectivePrincipals] AS [uep]
            ON [uep].[PrincipalType] = [rag].[PrincipalType]
           AND [uep].[PrincipalID] = [rag].[PrincipalID]
        WHERE [rag].[EntityID] = ''C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8''
          AND [rag].[RecordUUID] IS NOT NULL
          AND [uep].[UserID] = ''{{UserID}}''
          AND [rag].[CanRead] = 1
          AND [uep].[MaxVisibilityTier] <= [rag].[MaxVisibilityTier]
          AND ([rag].[InheritUpHierarchy] = 1 OR [uep].[ViaHierarchy] = 0)
          AND ([rag].[ExpiresAt] IS NULL OR [rag].[ExpiresAt] > GETUTCDATE())
    )
       OR [mp].[FormID] IN (
        SELECT [rag_b].[RecordUUID]
        FROM [__mj].[RecordAccessGrant] AS [rag_b]
        WHERE [rag_b].[EntityID] = ''C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8''
          AND [rag_b].[RecordUUID] IS NOT NULL
          AND [rag_b].[CanRead] = 1
          AND ([rag_b].[ExpiresAt] IS NULL OR [rag_b].[ExpiresAt] > GETUTCDATE())
          AND (
              [rag_b].[PrincipalType] = N''Public''
              OR (
                  [rag_b].[PrincipalType] = N''Everyone''
                  AND EXISTS (
                      SELECT 1 FROM [__mj].[User] AS [eu]
                      WHERE [eu].[ID] = ''{{UserID}}''
                        AND [eu].[ID] <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''
                        AND ''{{IsAnonymous}}'' <> ''1''
                  )
              )
          )
    )
)
)',
            "PlatformVariants" = '{"FilterText":{"postgresql":"(\n(\n    \"ID\" IN (\n        SELECT rag.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag\n        INNER JOIN \"__mj\".\"vwUserEffectivePrincipals\" AS uep\n            ON uep.\"PrincipalType\" = rag.\"PrincipalType\"\n           AND uep.\"PrincipalID\" = rag.\"PrincipalID\"\n        WHERE rag.\"EntityID\" = ''D03BCDF5-0B32-4EA8-88E8-F73D70A90810''\n          AND rag.\"RecordUUID\" IS NOT NULL\n          AND uep.\"UserID\" = ''{{UserID}}''\n          AND rag.\"CanRead\" = TRUE\n          AND uep.\"MaxVisibilityTier\" <= rag.\"MaxVisibilityTier\"\n          AND (rag.\"InheritUpHierarchy\" = TRUE OR uep.\"ViaHierarchy\" = FALSE)\n          AND (rag.\"ExpiresAt\" IS NULL OR rag.\"ExpiresAt\" > NOW())\n    )\n    OR     \"ID\" IN (\n        SELECT rag_b.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag_b\n        WHERE rag_b.\"EntityID\" = ''D03BCDF5-0B32-4EA8-88E8-F73D70A90810''\n          AND rag_b.\"RecordUUID\" IS NOT NULL\n          AND rag_b.\"CanRead\" = TRUE\n          AND (rag_b.\"ExpiresAt\" IS NULL OR rag_b.\"ExpiresAt\" > NOW())\n          AND (\n              rag_b.\"PrincipalType\" = ''Public''\n              OR (\n                  rag_b.\"PrincipalType\" = ''Everyone''\n                  AND EXISTS (\n                      SELECT 1\n                      FROM \"__mj\".\"User\" AS eu\n                      WHERE eu.\"ID\" = ''{{UserID}}''\n                        AND eu.\"ID\" <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''\n                        AND ''{{IsAnonymous}}'' <> ''1''\n                  )\n              )\n          )\n    )\n    OR     (\n        \"ResponseID\" IS NOT NULL\n        AND     \"ResponseID\" IN (\n            SELECT rag.\"RecordUUID\"\n            FROM \"__mj\".\"RecordAccessGrant\" AS rag\n            INNER JOIN \"__mj\".\"vwUserEffectivePrincipals\" AS uep\n                ON uep.\"PrincipalType\" = rag.\"PrincipalType\"\n               AND uep.\"PrincipalID\" = rag.\"PrincipalID\"\n            WHERE rag.\"EntityID\" = ''63600739-7165-4BDC-B7D7-19A1B1951DFA''\n              AND rag.\"RecordUUID\" IS NOT NULL\n              AND uep.\"UserID\" = ''{{UserID}}''\n              AND rag.\"CanRead\" = TRUE\n              AND uep.\"MaxVisibilityTier\" <= rag.\"MaxVisibilityTier\"\n              AND (rag.\"InheritUpHierarchy\" = TRUE OR uep.\"ViaHierarchy\" = FALSE)\n              AND (rag.\"ExpiresAt\" IS NULL OR rag.\"ExpiresAt\" > NOW())\n        )\n    )\n    OR     (\n        \"ResponseID\" IS NOT NULL\n        AND     \"ResponseID\" IN (\n            SELECT rag_b.\"RecordUUID\"\n            FROM \"__mj\".\"RecordAccessGrant\" AS rag_b\n            WHERE rag_b.\"EntityID\" = ''63600739-7165-4BDC-B7D7-19A1B1951DFA''\n              AND rag_b.\"RecordUUID\" IS NOT NULL\n              AND rag_b.\"CanRead\" = TRUE\n              AND (rag_b.\"ExpiresAt\" IS NULL OR rag_b.\"ExpiresAt\" > NOW())\n              AND (\n                  rag_b.\"PrincipalType\" = ''Public''\n                  OR (\n                      rag_b.\"PrincipalType\" = ''Everyone''\n                      AND EXISTS (\n                          SELECT 1\n                          FROM \"__mj\".\"User\" AS eu\n                          WHERE eu.\"ID\" = ''{{UserID}}''\n                            AND eu.\"ID\" <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''\n                            AND ''{{IsAnonymous}}'' <> ''1''\n                      )\n                  )\n              )\n        )\n    )\n)\n    OR \"ResponseID\" IN (\n    SELECT mp.\"ID\"\n    FROM \"${flyway:defaultSchema}\".\"FormResponse\" AS mp\n    WHERE mp.\"FormID\" IN (\n        SELECT rag.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag\n        INNER JOIN \"__mj\".\"vwUserEffectivePrincipals\" AS uep\n            ON uep.\"PrincipalType\" = rag.\"PrincipalType\"\n           AND uep.\"PrincipalID\" = rag.\"PrincipalID\"\n        WHERE rag.\"EntityID\" = ''C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8''\n          AND rag.\"RecordUUID\" IS NOT NULL\n          AND uep.\"UserID\" = ''{{UserID}}''\n          AND rag.\"CanRead\" = TRUE\n          AND uep.\"MaxVisibilityTier\" <= rag.\"MaxVisibilityTier\"\n          AND (rag.\"InheritUpHierarchy\" = TRUE OR uep.\"ViaHierarchy\" = FALSE)\n          AND (rag.\"ExpiresAt\" IS NULL OR rag.\"ExpiresAt\" > NOW())\n    )\n       OR mp.\"FormID\" IN (\n        SELECT rag_b.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag_b\n        WHERE rag_b.\"EntityID\" = ''C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8''\n          AND rag_b.\"RecordUUID\" IS NOT NULL\n          AND rag_b.\"CanRead\" = TRUE\n          AND (rag_b.\"ExpiresAt\" IS NULL OR rag_b.\"ExpiresAt\" > NOW())\n          AND (\n              rag_b.\"PrincipalType\" = ''Public''\n              OR (\n                  rag_b.\"PrincipalType\" = ''Everyone''\n                  AND EXISTS (\n                      SELECT 1 FROM \"__mj\".\"User\" AS eu\n                      WHERE eu.\"ID\" = ''{{UserID}}''\n                        AND eu.\"ID\" <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''\n                        AND ''{{IsAnonymous}}'' <> ''1''\n                  )\n              )\n          )\n    )\n)\n)"},"_meta":{"translatedBy":"generator","sourceDialect":"sqlserver","verified":true}}'
        WHERE "ID" = '36FF8E56-2BE8-4FDF-B14B-996FC8AB557A'::uuid OR "Name" = 'UI: Accessible Form Response Answers';
    ELSE
        INSERT INTO ${mjSchema}."RowLevelSecurityFilter" ("ID", "Name", "Description", "FilterText", "PlatformVariants")
        VALUES ('36FF8E56-2BE8-4FDF-B14B-996FC8AB557A'::uuid, 'UI: Accessible Form Response Answers', 'Native RecordAccessGrant read access for MJ_BizApps_Forms: Form Response Answers.', '(
(
    [ID] IN (
        SELECT [rag].[RecordUUID]
        FROM [__mj].[RecordAccessGrant] AS [rag]
        INNER JOIN [__mj].[vwUserEffectivePrincipals] AS [uep]
            ON [uep].[PrincipalType] = [rag].[PrincipalType]
           AND [uep].[PrincipalID] = [rag].[PrincipalID]
        WHERE [rag].[EntityID] = ''D03BCDF5-0B32-4EA8-88E8-F73D70A90810''
          AND [rag].[RecordUUID] IS NOT NULL
          AND [uep].[UserID] = ''{{UserID}}''
          AND [rag].[CanRead] = 1
          AND [uep].[MaxVisibilityTier] <= [rag].[MaxVisibilityTier]
          AND ([rag].[InheritUpHierarchy] = 1 OR [uep].[ViaHierarchy] = 0)
          AND ([rag].[ExpiresAt] IS NULL OR [rag].[ExpiresAt] > GETUTCDATE())
    )
    OR     [ID] IN (
        SELECT [rag_b].[RecordUUID]
        FROM [__mj].[RecordAccessGrant] AS [rag_b]
        WHERE [rag_b].[EntityID] = ''D03BCDF5-0B32-4EA8-88E8-F73D70A90810''
          AND [rag_b].[RecordUUID] IS NOT NULL
          AND [rag_b].[CanRead] = 1
          AND ([rag_b].[ExpiresAt] IS NULL OR [rag_b].[ExpiresAt] > GETUTCDATE())
          AND (
              [rag_b].[PrincipalType] = N''Public''
              OR (
                  [rag_b].[PrincipalType] = N''Everyone''
                  AND EXISTS (
                      SELECT 1
                      FROM [__mj].[User] AS [eu]
                      WHERE [eu].[ID] = ''{{UserID}}''
                        AND [eu].[ID] <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''
                        AND ''{{IsAnonymous}}'' <> ''1''
                  )
              )
          )
    )
    OR     (
        [ResponseID] IS NOT NULL
        AND     [ResponseID] IN (
            SELECT [rag].[RecordUUID]
            FROM [__mj].[RecordAccessGrant] AS [rag]
            INNER JOIN [__mj].[vwUserEffectivePrincipals] AS [uep]
                ON [uep].[PrincipalType] = [rag].[PrincipalType]
               AND [uep].[PrincipalID] = [rag].[PrincipalID]
            WHERE [rag].[EntityID] = ''63600739-7165-4BDC-B7D7-19A1B1951DFA''
              AND [rag].[RecordUUID] IS NOT NULL
              AND [uep].[UserID] = ''{{UserID}}''
              AND [rag].[CanRead] = 1
              AND [uep].[MaxVisibilityTier] <= [rag].[MaxVisibilityTier]
              AND ([rag].[InheritUpHierarchy] = 1 OR [uep].[ViaHierarchy] = 0)
              AND ([rag].[ExpiresAt] IS NULL OR [rag].[ExpiresAt] > GETUTCDATE())
        )
    )
    OR     (
        [ResponseID] IS NOT NULL
        AND     [ResponseID] IN (
            SELECT [rag_b].[RecordUUID]
            FROM [__mj].[RecordAccessGrant] AS [rag_b]
            WHERE [rag_b].[EntityID] = ''63600739-7165-4BDC-B7D7-19A1B1951DFA''
              AND [rag_b].[RecordUUID] IS NOT NULL
              AND [rag_b].[CanRead] = 1
              AND ([rag_b].[ExpiresAt] IS NULL OR [rag_b].[ExpiresAt] > GETUTCDATE())
              AND (
                  [rag_b].[PrincipalType] = N''Public''
                  OR (
                      [rag_b].[PrincipalType] = N''Everyone''
                      AND EXISTS (
                          SELECT 1
                          FROM [__mj].[User] AS [eu]
                          WHERE [eu].[ID] = ''{{UserID}}''
                            AND [eu].[ID] <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''
                            AND ''{{IsAnonymous}}'' <> ''1''
                      )
                  )
              )
        )
    )
)
    OR [ResponseID] IN (
    SELECT [mp].[ID]
    FROM [__mj_BizAppsForms].[FormResponse] AS [mp]
    WHERE [mp].[FormID] IN (
        SELECT [rag].[RecordUUID]
        FROM [__mj].[RecordAccessGrant] AS [rag]
        INNER JOIN [__mj].[vwUserEffectivePrincipals] AS [uep]
            ON [uep].[PrincipalType] = [rag].[PrincipalType]
           AND [uep].[PrincipalID] = [rag].[PrincipalID]
        WHERE [rag].[EntityID] = ''C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8''
          AND [rag].[RecordUUID] IS NOT NULL
          AND [uep].[UserID] = ''{{UserID}}''
          AND [rag].[CanRead] = 1
          AND [uep].[MaxVisibilityTier] <= [rag].[MaxVisibilityTier]
          AND ([rag].[InheritUpHierarchy] = 1 OR [uep].[ViaHierarchy] = 0)
          AND ([rag].[ExpiresAt] IS NULL OR [rag].[ExpiresAt] > GETUTCDATE())
    )
       OR [mp].[FormID] IN (
        SELECT [rag_b].[RecordUUID]
        FROM [__mj].[RecordAccessGrant] AS [rag_b]
        WHERE [rag_b].[EntityID] = ''C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8''
          AND [rag_b].[RecordUUID] IS NOT NULL
          AND [rag_b].[CanRead] = 1
          AND ([rag_b].[ExpiresAt] IS NULL OR [rag_b].[ExpiresAt] > GETUTCDATE())
          AND (
              [rag_b].[PrincipalType] = N''Public''
              OR (
                  [rag_b].[PrincipalType] = N''Everyone''
                  AND EXISTS (
                      SELECT 1 FROM [__mj].[User] AS [eu]
                      WHERE [eu].[ID] = ''{{UserID}}''
                        AND [eu].[ID] <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''
                        AND ''{{IsAnonymous}}'' <> ''1''
                  )
              )
          )
    )
)
)', '{"FilterText":{"postgresql":"(\n(\n    \"ID\" IN (\n        SELECT rag.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag\n        INNER JOIN \"__mj\".\"vwUserEffectivePrincipals\" AS uep\n            ON uep.\"PrincipalType\" = rag.\"PrincipalType\"\n           AND uep.\"PrincipalID\" = rag.\"PrincipalID\"\n        WHERE rag.\"EntityID\" = ''D03BCDF5-0B32-4EA8-88E8-F73D70A90810''\n          AND rag.\"RecordUUID\" IS NOT NULL\n          AND uep.\"UserID\" = ''{{UserID}}''\n          AND rag.\"CanRead\" = TRUE\n          AND uep.\"MaxVisibilityTier\" <= rag.\"MaxVisibilityTier\"\n          AND (rag.\"InheritUpHierarchy\" = TRUE OR uep.\"ViaHierarchy\" = FALSE)\n          AND (rag.\"ExpiresAt\" IS NULL OR rag.\"ExpiresAt\" > NOW())\n    )\n    OR     \"ID\" IN (\n        SELECT rag_b.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag_b\n        WHERE rag_b.\"EntityID\" = ''D03BCDF5-0B32-4EA8-88E8-F73D70A90810''\n          AND rag_b.\"RecordUUID\" IS NOT NULL\n          AND rag_b.\"CanRead\" = TRUE\n          AND (rag_b.\"ExpiresAt\" IS NULL OR rag_b.\"ExpiresAt\" > NOW())\n          AND (\n              rag_b.\"PrincipalType\" = ''Public''\n              OR (\n                  rag_b.\"PrincipalType\" = ''Everyone''\n                  AND EXISTS (\n                      SELECT 1\n                      FROM \"__mj\".\"User\" AS eu\n                      WHERE eu.\"ID\" = ''{{UserID}}''\n                        AND eu.\"ID\" <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''\n                        AND ''{{IsAnonymous}}'' <> ''1''\n                  )\n              )\n          )\n    )\n    OR     (\n        \"ResponseID\" IS NOT NULL\n        AND     \"ResponseID\" IN (\n            SELECT rag.\"RecordUUID\"\n            FROM \"__mj\".\"RecordAccessGrant\" AS rag\n            INNER JOIN \"__mj\".\"vwUserEffectivePrincipals\" AS uep\n                ON uep.\"PrincipalType\" = rag.\"PrincipalType\"\n               AND uep.\"PrincipalID\" = rag.\"PrincipalID\"\n            WHERE rag.\"EntityID\" = ''63600739-7165-4BDC-B7D7-19A1B1951DFA''\n              AND rag.\"RecordUUID\" IS NOT NULL\n              AND uep.\"UserID\" = ''{{UserID}}''\n              AND rag.\"CanRead\" = TRUE\n              AND uep.\"MaxVisibilityTier\" <= rag.\"MaxVisibilityTier\"\n              AND (rag.\"InheritUpHierarchy\" = TRUE OR uep.\"ViaHierarchy\" = FALSE)\n              AND (rag.\"ExpiresAt\" IS NULL OR rag.\"ExpiresAt\" > NOW())\n        )\n    )\n    OR     (\n        \"ResponseID\" IS NOT NULL\n        AND     \"ResponseID\" IN (\n            SELECT rag_b.\"RecordUUID\"\n            FROM \"__mj\".\"RecordAccessGrant\" AS rag_b\n            WHERE rag_b.\"EntityID\" = ''63600739-7165-4BDC-B7D7-19A1B1951DFA''\n              AND rag_b.\"RecordUUID\" IS NOT NULL\n              AND rag_b.\"CanRead\" = TRUE\n              AND (rag_b.\"ExpiresAt\" IS NULL OR rag_b.\"ExpiresAt\" > NOW())\n              AND (\n                  rag_b.\"PrincipalType\" = ''Public''\n                  OR (\n                      rag_b.\"PrincipalType\" = ''Everyone''\n                      AND EXISTS (\n                          SELECT 1\n                          FROM \"__mj\".\"User\" AS eu\n                          WHERE eu.\"ID\" = ''{{UserID}}''\n                            AND eu.\"ID\" <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''\n                            AND ''{{IsAnonymous}}'' <> ''1''\n                      )\n                  )\n              )\n        )\n    )\n)\n    OR \"ResponseID\" IN (\n    SELECT mp.\"ID\"\n    FROM \"${flyway:defaultSchema}\".\"FormResponse\" AS mp\n    WHERE mp.\"FormID\" IN (\n        SELECT rag.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag\n        INNER JOIN \"__mj\".\"vwUserEffectivePrincipals\" AS uep\n            ON uep.\"PrincipalType\" = rag.\"PrincipalType\"\n           AND uep.\"PrincipalID\" = rag.\"PrincipalID\"\n        WHERE rag.\"EntityID\" = ''C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8''\n          AND rag.\"RecordUUID\" IS NOT NULL\n          AND uep.\"UserID\" = ''{{UserID}}''\n          AND rag.\"CanRead\" = TRUE\n          AND uep.\"MaxVisibilityTier\" <= rag.\"MaxVisibilityTier\"\n          AND (rag.\"InheritUpHierarchy\" = TRUE OR uep.\"ViaHierarchy\" = FALSE)\n          AND (rag.\"ExpiresAt\" IS NULL OR rag.\"ExpiresAt\" > NOW())\n    )\n       OR mp.\"FormID\" IN (\n        SELECT rag_b.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag_b\n        WHERE rag_b.\"EntityID\" = ''C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8''\n          AND rag_b.\"RecordUUID\" IS NOT NULL\n          AND rag_b.\"CanRead\" = TRUE\n          AND (rag_b.\"ExpiresAt\" IS NULL OR rag_b.\"ExpiresAt\" > NOW())\n          AND (\n              rag_b.\"PrincipalType\" = ''Public''\n              OR (\n                  rag_b.\"PrincipalType\" = ''Everyone''\n                  AND EXISTS (\n                      SELECT 1 FROM \"__mj\".\"User\" AS eu\n                      WHERE eu.\"ID\" = ''{{UserID}}''\n                        AND eu.\"ID\" <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''\n                        AND ''{{IsAnonymous}}'' <> ''1''\n                  )\n              )\n          )\n    )\n)\n)"},"_meta":{"translatedBy":"generator","sourceDialect":"sqlserver","verified":true}}');
    END IF;
END $mj_flt$;

DO $mj_flt$
BEGIN
    IF EXISTS (SELECT 1 FROM ${mjSchema}."RowLevelSecurityFilter" WHERE "ID" = '6660C407-94CC-479E-9BD8-E5B61E418E8E'::uuid OR "Name" = 'UI: Accessible Form Uploads') THEN
        UPDATE ${mjSchema}."RowLevelSecurityFilter"
        SET "Name" = 'UI: Accessible Form Uploads',
            "Description" = 'Native RecordAccessGrant read access for MJ_BizApps_Forms: Form Uploads.',
            "FilterText" = '(
    [ID] IN (
        SELECT [rag].[RecordUUID]
        FROM [__mj].[RecordAccessGrant] AS [rag]
        INNER JOIN [__mj].[vwUserEffectivePrincipals] AS [uep]
            ON [uep].[PrincipalType] = [rag].[PrincipalType]
           AND [uep].[PrincipalID] = [rag].[PrincipalID]
        WHERE [rag].[EntityID] = ''890AE739-1A57-4070-9358-D1788CC2C4C0''
          AND [rag].[RecordUUID] IS NOT NULL
          AND [uep].[UserID] = ''{{UserID}}''
          AND [rag].[CanRead] = 1
          AND [uep].[MaxVisibilityTier] <= [rag].[MaxVisibilityTier]
          AND ([rag].[InheritUpHierarchy] = 1 OR [uep].[ViaHierarchy] = 0)
          AND ([rag].[ExpiresAt] IS NULL OR [rag].[ExpiresAt] > GETUTCDATE())
    )
    OR     [ID] IN (
        SELECT [rag_b].[RecordUUID]
        FROM [__mj].[RecordAccessGrant] AS [rag_b]
        WHERE [rag_b].[EntityID] = ''890AE739-1A57-4070-9358-D1788CC2C4C0''
          AND [rag_b].[RecordUUID] IS NOT NULL
          AND [rag_b].[CanRead] = 1
          AND ([rag_b].[ExpiresAt] IS NULL OR [rag_b].[ExpiresAt] > GETUTCDATE())
          AND (
              [rag_b].[PrincipalType] = N''Public''
              OR (
                  [rag_b].[PrincipalType] = N''Everyone''
                  AND EXISTS (
                      SELECT 1
                      FROM [__mj].[User] AS [eu]
                      WHERE [eu].[ID] = ''{{UserID}}''
                        AND [eu].[ID] <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''
                        AND ''{{IsAnonymous}}'' <> ''1''
                  )
              )
          )
    )
    OR     (
        [FormID] IS NOT NULL
        AND     [FormID] IN (
            SELECT [rag].[RecordUUID]
            FROM [__mj].[RecordAccessGrant] AS [rag]
            INNER JOIN [__mj].[vwUserEffectivePrincipals] AS [uep]
                ON [uep].[PrincipalType] = [rag].[PrincipalType]
               AND [uep].[PrincipalID] = [rag].[PrincipalID]
            WHERE [rag].[EntityID] = ''C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8''
              AND [rag].[RecordUUID] IS NOT NULL
              AND [uep].[UserID] = ''{{UserID}}''
              AND [rag].[CanRead] = 1
              AND [uep].[MaxVisibilityTier] <= [rag].[MaxVisibilityTier]
              AND ([rag].[InheritUpHierarchy] = 1 OR [uep].[ViaHierarchy] = 0)
              AND ([rag].[ExpiresAt] IS NULL OR [rag].[ExpiresAt] > GETUTCDATE())
        )
    )
    OR     (
        [FormID] IS NOT NULL
        AND     [FormID] IN (
            SELECT [rag_b].[RecordUUID]
            FROM [__mj].[RecordAccessGrant] AS [rag_b]
            WHERE [rag_b].[EntityID] = ''C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8''
              AND [rag_b].[RecordUUID] IS NOT NULL
              AND [rag_b].[CanRead] = 1
              AND ([rag_b].[ExpiresAt] IS NULL OR [rag_b].[ExpiresAt] > GETUTCDATE())
              AND (
                  [rag_b].[PrincipalType] = N''Public''
                  OR (
                      [rag_b].[PrincipalType] = N''Everyone''
                      AND EXISTS (
                          SELECT 1
                          FROM [__mj].[User] AS [eu]
                          WHERE [eu].[ID] = ''{{UserID}}''
                            AND [eu].[ID] <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''
                            AND ''{{IsAnonymous}}'' <> ''1''
                      )
                  )
              )
        )
    )
)',
            "PlatformVariants" = '{"FilterText":{"postgresql":"(\n    \"ID\" IN (\n        SELECT rag.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag\n        INNER JOIN \"__mj\".\"vwUserEffectivePrincipals\" AS uep\n            ON uep.\"PrincipalType\" = rag.\"PrincipalType\"\n           AND uep.\"PrincipalID\" = rag.\"PrincipalID\"\n        WHERE rag.\"EntityID\" = ''890AE739-1A57-4070-9358-D1788CC2C4C0''\n          AND rag.\"RecordUUID\" IS NOT NULL\n          AND uep.\"UserID\" = ''{{UserID}}''\n          AND rag.\"CanRead\" = TRUE\n          AND uep.\"MaxVisibilityTier\" <= rag.\"MaxVisibilityTier\"\n          AND (rag.\"InheritUpHierarchy\" = TRUE OR uep.\"ViaHierarchy\" = FALSE)\n          AND (rag.\"ExpiresAt\" IS NULL OR rag.\"ExpiresAt\" > NOW())\n    )\n    OR     \"ID\" IN (\n        SELECT rag_b.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag_b\n        WHERE rag_b.\"EntityID\" = ''890AE739-1A57-4070-9358-D1788CC2C4C0''\n          AND rag_b.\"RecordUUID\" IS NOT NULL\n          AND rag_b.\"CanRead\" = TRUE\n          AND (rag_b.\"ExpiresAt\" IS NULL OR rag_b.\"ExpiresAt\" > NOW())\n          AND (\n              rag_b.\"PrincipalType\" = ''Public''\n              OR (\n                  rag_b.\"PrincipalType\" = ''Everyone''\n                  AND EXISTS (\n                      SELECT 1\n                      FROM \"__mj\".\"User\" AS eu\n                      WHERE eu.\"ID\" = ''{{UserID}}''\n                        AND eu.\"ID\" <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''\n                        AND ''{{IsAnonymous}}'' <> ''1''\n                  )\n              )\n          )\n    )\n    OR     (\n        \"FormID\" IS NOT NULL\n        AND     \"FormID\" IN (\n            SELECT rag.\"RecordUUID\"\n            FROM \"__mj\".\"RecordAccessGrant\" AS rag\n            INNER JOIN \"__mj\".\"vwUserEffectivePrincipals\" AS uep\n                ON uep.\"PrincipalType\" = rag.\"PrincipalType\"\n               AND uep.\"PrincipalID\" = rag.\"PrincipalID\"\n            WHERE rag.\"EntityID\" = ''C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8''\n              AND rag.\"RecordUUID\" IS NOT NULL\n              AND uep.\"UserID\" = ''{{UserID}}''\n              AND rag.\"CanRead\" = TRUE\n              AND uep.\"MaxVisibilityTier\" <= rag.\"MaxVisibilityTier\"\n              AND (rag.\"InheritUpHierarchy\" = TRUE OR uep.\"ViaHierarchy\" = FALSE)\n              AND (rag.\"ExpiresAt\" IS NULL OR rag.\"ExpiresAt\" > NOW())\n        )\n    )\n    OR     (\n        \"FormID\" IS NOT NULL\n        AND     \"FormID\" IN (\n            SELECT rag_b.\"RecordUUID\"\n            FROM \"__mj\".\"RecordAccessGrant\" AS rag_b\n            WHERE rag_b.\"EntityID\" = ''C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8''\n              AND rag_b.\"RecordUUID\" IS NOT NULL\n              AND rag_b.\"CanRead\" = TRUE\n              AND (rag_b.\"ExpiresAt\" IS NULL OR rag_b.\"ExpiresAt\" > NOW())\n              AND (\n                  rag_b.\"PrincipalType\" = ''Public''\n                  OR (\n                      rag_b.\"PrincipalType\" = ''Everyone''\n                      AND EXISTS (\n                          SELECT 1\n                          FROM \"__mj\".\"User\" AS eu\n                          WHERE eu.\"ID\" = ''{{UserID}}''\n                            AND eu.\"ID\" <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''\n                            AND ''{{IsAnonymous}}'' <> ''1''\n                      )\n                  )\n              )\n        )\n    )\n)"},"_meta":{"translatedBy":"generator","sourceDialect":"sqlserver","verified":true}}'
        WHERE "ID" = '6660C407-94CC-479E-9BD8-E5B61E418E8E'::uuid OR "Name" = 'UI: Accessible Form Uploads';
    ELSE
        INSERT INTO ${mjSchema}."RowLevelSecurityFilter" ("ID", "Name", "Description", "FilterText", "PlatformVariants")
        VALUES ('6660C407-94CC-479E-9BD8-E5B61E418E8E'::uuid, 'UI: Accessible Form Uploads', 'Native RecordAccessGrant read access for MJ_BizApps_Forms: Form Uploads.', '(
    [ID] IN (
        SELECT [rag].[RecordUUID]
        FROM [__mj].[RecordAccessGrant] AS [rag]
        INNER JOIN [__mj].[vwUserEffectivePrincipals] AS [uep]
            ON [uep].[PrincipalType] = [rag].[PrincipalType]
           AND [uep].[PrincipalID] = [rag].[PrincipalID]
        WHERE [rag].[EntityID] = ''890AE739-1A57-4070-9358-D1788CC2C4C0''
          AND [rag].[RecordUUID] IS NOT NULL
          AND [uep].[UserID] = ''{{UserID}}''
          AND [rag].[CanRead] = 1
          AND [uep].[MaxVisibilityTier] <= [rag].[MaxVisibilityTier]
          AND ([rag].[InheritUpHierarchy] = 1 OR [uep].[ViaHierarchy] = 0)
          AND ([rag].[ExpiresAt] IS NULL OR [rag].[ExpiresAt] > GETUTCDATE())
    )
    OR     [ID] IN (
        SELECT [rag_b].[RecordUUID]
        FROM [__mj].[RecordAccessGrant] AS [rag_b]
        WHERE [rag_b].[EntityID] = ''890AE739-1A57-4070-9358-D1788CC2C4C0''
          AND [rag_b].[RecordUUID] IS NOT NULL
          AND [rag_b].[CanRead] = 1
          AND ([rag_b].[ExpiresAt] IS NULL OR [rag_b].[ExpiresAt] > GETUTCDATE())
          AND (
              [rag_b].[PrincipalType] = N''Public''
              OR (
                  [rag_b].[PrincipalType] = N''Everyone''
                  AND EXISTS (
                      SELECT 1
                      FROM [__mj].[User] AS [eu]
                      WHERE [eu].[ID] = ''{{UserID}}''
                        AND [eu].[ID] <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''
                        AND ''{{IsAnonymous}}'' <> ''1''
                  )
              )
          )
    )
    OR     (
        [FormID] IS NOT NULL
        AND     [FormID] IN (
            SELECT [rag].[RecordUUID]
            FROM [__mj].[RecordAccessGrant] AS [rag]
            INNER JOIN [__mj].[vwUserEffectivePrincipals] AS [uep]
                ON [uep].[PrincipalType] = [rag].[PrincipalType]
               AND [uep].[PrincipalID] = [rag].[PrincipalID]
            WHERE [rag].[EntityID] = ''C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8''
              AND [rag].[RecordUUID] IS NOT NULL
              AND [uep].[UserID] = ''{{UserID}}''
              AND [rag].[CanRead] = 1
              AND [uep].[MaxVisibilityTier] <= [rag].[MaxVisibilityTier]
              AND ([rag].[InheritUpHierarchy] = 1 OR [uep].[ViaHierarchy] = 0)
              AND ([rag].[ExpiresAt] IS NULL OR [rag].[ExpiresAt] > GETUTCDATE())
        )
    )
    OR     (
        [FormID] IS NOT NULL
        AND     [FormID] IN (
            SELECT [rag_b].[RecordUUID]
            FROM [__mj].[RecordAccessGrant] AS [rag_b]
            WHERE [rag_b].[EntityID] = ''C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8''
              AND [rag_b].[RecordUUID] IS NOT NULL
              AND [rag_b].[CanRead] = 1
              AND ([rag_b].[ExpiresAt] IS NULL OR [rag_b].[ExpiresAt] > GETUTCDATE())
              AND (
                  [rag_b].[PrincipalType] = N''Public''
                  OR (
                      [rag_b].[PrincipalType] = N''Everyone''
                      AND EXISTS (
                          SELECT 1
                          FROM [__mj].[User] AS [eu]
                          WHERE [eu].[ID] = ''{{UserID}}''
                            AND [eu].[ID] <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''
                            AND ''{{IsAnonymous}}'' <> ''1''
                      )
                  )
              )
        )
    )
)', '{"FilterText":{"postgresql":"(\n    \"ID\" IN (\n        SELECT rag.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag\n        INNER JOIN \"__mj\".\"vwUserEffectivePrincipals\" AS uep\n            ON uep.\"PrincipalType\" = rag.\"PrincipalType\"\n           AND uep.\"PrincipalID\" = rag.\"PrincipalID\"\n        WHERE rag.\"EntityID\" = ''890AE739-1A57-4070-9358-D1788CC2C4C0''\n          AND rag.\"RecordUUID\" IS NOT NULL\n          AND uep.\"UserID\" = ''{{UserID}}''\n          AND rag.\"CanRead\" = TRUE\n          AND uep.\"MaxVisibilityTier\" <= rag.\"MaxVisibilityTier\"\n          AND (rag.\"InheritUpHierarchy\" = TRUE OR uep.\"ViaHierarchy\" = FALSE)\n          AND (rag.\"ExpiresAt\" IS NULL OR rag.\"ExpiresAt\" > NOW())\n    )\n    OR     \"ID\" IN (\n        SELECT rag_b.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag_b\n        WHERE rag_b.\"EntityID\" = ''890AE739-1A57-4070-9358-D1788CC2C4C0''\n          AND rag_b.\"RecordUUID\" IS NOT NULL\n          AND rag_b.\"CanRead\" = TRUE\n          AND (rag_b.\"ExpiresAt\" IS NULL OR rag_b.\"ExpiresAt\" > NOW())\n          AND (\n              rag_b.\"PrincipalType\" = ''Public''\n              OR (\n                  rag_b.\"PrincipalType\" = ''Everyone''\n                  AND EXISTS (\n                      SELECT 1\n                      FROM \"__mj\".\"User\" AS eu\n                      WHERE eu.\"ID\" = ''{{UserID}}''\n                        AND eu.\"ID\" <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''\n                        AND ''{{IsAnonymous}}'' <> ''1''\n                  )\n              )\n          )\n    )\n    OR     (\n        \"FormID\" IS NOT NULL\n        AND     \"FormID\" IN (\n            SELECT rag.\"RecordUUID\"\n            FROM \"__mj\".\"RecordAccessGrant\" AS rag\n            INNER JOIN \"__mj\".\"vwUserEffectivePrincipals\" AS uep\n                ON uep.\"PrincipalType\" = rag.\"PrincipalType\"\n               AND uep.\"PrincipalID\" = rag.\"PrincipalID\"\n            WHERE rag.\"EntityID\" = ''C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8''\n              AND rag.\"RecordUUID\" IS NOT NULL\n              AND uep.\"UserID\" = ''{{UserID}}''\n              AND rag.\"CanRead\" = TRUE\n              AND uep.\"MaxVisibilityTier\" <= rag.\"MaxVisibilityTier\"\n              AND (rag.\"InheritUpHierarchy\" = TRUE OR uep.\"ViaHierarchy\" = FALSE)\n              AND (rag.\"ExpiresAt\" IS NULL OR rag.\"ExpiresAt\" > NOW())\n        )\n    )\n    OR     (\n        \"FormID\" IS NOT NULL\n        AND     \"FormID\" IN (\n            SELECT rag_b.\"RecordUUID\"\n            FROM \"__mj\".\"RecordAccessGrant\" AS rag_b\n            WHERE rag_b.\"EntityID\" = ''C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8''\n              AND rag_b.\"RecordUUID\" IS NOT NULL\n              AND rag_b.\"CanRead\" = TRUE\n              AND (rag_b.\"ExpiresAt\" IS NULL OR rag_b.\"ExpiresAt\" > NOW())\n              AND (\n                  rag_b.\"PrincipalType\" = ''Public''\n                  OR (\n                      rag_b.\"PrincipalType\" = ''Everyone''\n                      AND EXISTS (\n                          SELECT 1\n                          FROM \"__mj\".\"User\" AS eu\n                          WHERE eu.\"ID\" = ''{{UserID}}''\n                            AND eu.\"ID\" <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''\n                            AND ''{{IsAnonymous}}'' <> ''1''\n                      )\n                  )\n              )\n        )\n    )\n)"},"_meta":{"translatedBy":"generator","sourceDialect":"sqlserver","verified":true}}');
    END IF;
END $mj_flt$;

DO $mj_flt$
BEGIN
    IF EXISTS (SELECT 1 FROM ${mjSchema}."RowLevelSecurityFilter" WHERE "ID" = '1F80C7AD-373C-410B-9C5D-3887EDD76660'::uuid OR "Name" = 'UI: Accessible Form Automations') THEN
        UPDATE ${mjSchema}."RowLevelSecurityFilter"
        SET "Name" = 'UI: Accessible Form Automations',
            "Description" = 'Native RecordAccessGrant read access for MJ_BizApps_Forms: Form Automations.',
            "FilterText" = '(
    [ID] IN (
        SELECT [rag].[RecordUUID]
        FROM [__mj].[RecordAccessGrant] AS [rag]
        INNER JOIN [__mj].[vwUserEffectivePrincipals] AS [uep]
            ON [uep].[PrincipalType] = [rag].[PrincipalType]
           AND [uep].[PrincipalID] = [rag].[PrincipalID]
        WHERE [rag].[EntityID] = ''B91DEFE0-A2C5-4462-BBC3-D3BFD01D631A''
          AND [rag].[RecordUUID] IS NOT NULL
          AND [uep].[UserID] = ''{{UserID}}''
          AND [rag].[CanRead] = 1
          AND [uep].[MaxVisibilityTier] <= [rag].[MaxVisibilityTier]
          AND ([rag].[InheritUpHierarchy] = 1 OR [uep].[ViaHierarchy] = 0)
          AND ([rag].[ExpiresAt] IS NULL OR [rag].[ExpiresAt] > GETUTCDATE())
    )
    OR     [ID] IN (
        SELECT [rag_b].[RecordUUID]
        FROM [__mj].[RecordAccessGrant] AS [rag_b]
        WHERE [rag_b].[EntityID] = ''B91DEFE0-A2C5-4462-BBC3-D3BFD01D631A''
          AND [rag_b].[RecordUUID] IS NOT NULL
          AND [rag_b].[CanRead] = 1
          AND ([rag_b].[ExpiresAt] IS NULL OR [rag_b].[ExpiresAt] > GETUTCDATE())
          AND (
              [rag_b].[PrincipalType] = N''Public''
              OR (
                  [rag_b].[PrincipalType] = N''Everyone''
                  AND EXISTS (
                      SELECT 1
                      FROM [__mj].[User] AS [eu]
                      WHERE [eu].[ID] = ''{{UserID}}''
                        AND [eu].[ID] <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''
                        AND ''{{IsAnonymous}}'' <> ''1''
                  )
              )
          )
    )
    OR     (
        [FormID] IS NOT NULL
        AND     [FormID] IN (
            SELECT [rag].[RecordUUID]
            FROM [__mj].[RecordAccessGrant] AS [rag]
            INNER JOIN [__mj].[vwUserEffectivePrincipals] AS [uep]
                ON [uep].[PrincipalType] = [rag].[PrincipalType]
               AND [uep].[PrincipalID] = [rag].[PrincipalID]
            WHERE [rag].[EntityID] = ''C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8''
              AND [rag].[RecordUUID] IS NOT NULL
              AND [uep].[UserID] = ''{{UserID}}''
              AND [rag].[CanRead] = 1
              AND [uep].[MaxVisibilityTier] <= [rag].[MaxVisibilityTier]
              AND ([rag].[InheritUpHierarchy] = 1 OR [uep].[ViaHierarchy] = 0)
              AND ([rag].[ExpiresAt] IS NULL OR [rag].[ExpiresAt] > GETUTCDATE())
        )
    )
    OR     (
        [FormID] IS NOT NULL
        AND     [FormID] IN (
            SELECT [rag_b].[RecordUUID]
            FROM [__mj].[RecordAccessGrant] AS [rag_b]
            WHERE [rag_b].[EntityID] = ''C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8''
              AND [rag_b].[RecordUUID] IS NOT NULL
              AND [rag_b].[CanRead] = 1
              AND ([rag_b].[ExpiresAt] IS NULL OR [rag_b].[ExpiresAt] > GETUTCDATE())
              AND (
                  [rag_b].[PrincipalType] = N''Public''
                  OR (
                      [rag_b].[PrincipalType] = N''Everyone''
                      AND EXISTS (
                          SELECT 1
                          FROM [__mj].[User] AS [eu]
                          WHERE [eu].[ID] = ''{{UserID}}''
                            AND [eu].[ID] <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''
                            AND ''{{IsAnonymous}}'' <> ''1''
                      )
                  )
              )
        )
    )
)',
            "PlatformVariants" = '{"FilterText":{"postgresql":"(\n    \"ID\" IN (\n        SELECT rag.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag\n        INNER JOIN \"__mj\".\"vwUserEffectivePrincipals\" AS uep\n            ON uep.\"PrincipalType\" = rag.\"PrincipalType\"\n           AND uep.\"PrincipalID\" = rag.\"PrincipalID\"\n        WHERE rag.\"EntityID\" = ''B91DEFE0-A2C5-4462-BBC3-D3BFD01D631A''\n          AND rag.\"RecordUUID\" IS NOT NULL\n          AND uep.\"UserID\" = ''{{UserID}}''\n          AND rag.\"CanRead\" = TRUE\n          AND uep.\"MaxVisibilityTier\" <= rag.\"MaxVisibilityTier\"\n          AND (rag.\"InheritUpHierarchy\" = TRUE OR uep.\"ViaHierarchy\" = FALSE)\n          AND (rag.\"ExpiresAt\" IS NULL OR rag.\"ExpiresAt\" > NOW())\n    )\n    OR     \"ID\" IN (\n        SELECT rag_b.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag_b\n        WHERE rag_b.\"EntityID\" = ''B91DEFE0-A2C5-4462-BBC3-D3BFD01D631A''\n          AND rag_b.\"RecordUUID\" IS NOT NULL\n          AND rag_b.\"CanRead\" = TRUE\n          AND (rag_b.\"ExpiresAt\" IS NULL OR rag_b.\"ExpiresAt\" > NOW())\n          AND (\n              rag_b.\"PrincipalType\" = ''Public''\n              OR (\n                  rag_b.\"PrincipalType\" = ''Everyone''\n                  AND EXISTS (\n                      SELECT 1\n                      FROM \"__mj\".\"User\" AS eu\n                      WHERE eu.\"ID\" = ''{{UserID}}''\n                        AND eu.\"ID\" <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''\n                        AND ''{{IsAnonymous}}'' <> ''1''\n                  )\n              )\n          )\n    )\n    OR     (\n        \"FormID\" IS NOT NULL\n        AND     \"FormID\" IN (\n            SELECT rag.\"RecordUUID\"\n            FROM \"__mj\".\"RecordAccessGrant\" AS rag\n            INNER JOIN \"__mj\".\"vwUserEffectivePrincipals\" AS uep\n                ON uep.\"PrincipalType\" = rag.\"PrincipalType\"\n               AND uep.\"PrincipalID\" = rag.\"PrincipalID\"\n            WHERE rag.\"EntityID\" = ''C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8''\n              AND rag.\"RecordUUID\" IS NOT NULL\n              AND uep.\"UserID\" = ''{{UserID}}''\n              AND rag.\"CanRead\" = TRUE\n              AND uep.\"MaxVisibilityTier\" <= rag.\"MaxVisibilityTier\"\n              AND (rag.\"InheritUpHierarchy\" = TRUE OR uep.\"ViaHierarchy\" = FALSE)\n              AND (rag.\"ExpiresAt\" IS NULL OR rag.\"ExpiresAt\" > NOW())\n        )\n    )\n    OR     (\n        \"FormID\" IS NOT NULL\n        AND     \"FormID\" IN (\n            SELECT rag_b.\"RecordUUID\"\n            FROM \"__mj\".\"RecordAccessGrant\" AS rag_b\n            WHERE rag_b.\"EntityID\" = ''C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8''\n              AND rag_b.\"RecordUUID\" IS NOT NULL\n              AND rag_b.\"CanRead\" = TRUE\n              AND (rag_b.\"ExpiresAt\" IS NULL OR rag_b.\"ExpiresAt\" > NOW())\n              AND (\n                  rag_b.\"PrincipalType\" = ''Public''\n                  OR (\n                      rag_b.\"PrincipalType\" = ''Everyone''\n                      AND EXISTS (\n                          SELECT 1\n                          FROM \"__mj\".\"User\" AS eu\n                          WHERE eu.\"ID\" = ''{{UserID}}''\n                            AND eu.\"ID\" <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''\n                            AND ''{{IsAnonymous}}'' <> ''1''\n                      )\n                  )\n              )\n        )\n    )\n)"},"_meta":{"translatedBy":"generator","sourceDialect":"sqlserver","verified":true}}'
        WHERE "ID" = '1F80C7AD-373C-410B-9C5D-3887EDD76660'::uuid OR "Name" = 'UI: Accessible Form Automations';
    ELSE
        INSERT INTO ${mjSchema}."RowLevelSecurityFilter" ("ID", "Name", "Description", "FilterText", "PlatformVariants")
        VALUES ('1F80C7AD-373C-410B-9C5D-3887EDD76660'::uuid, 'UI: Accessible Form Automations', 'Native RecordAccessGrant read access for MJ_BizApps_Forms: Form Automations.', '(
    [ID] IN (
        SELECT [rag].[RecordUUID]
        FROM [__mj].[RecordAccessGrant] AS [rag]
        INNER JOIN [__mj].[vwUserEffectivePrincipals] AS [uep]
            ON [uep].[PrincipalType] = [rag].[PrincipalType]
           AND [uep].[PrincipalID] = [rag].[PrincipalID]
        WHERE [rag].[EntityID] = ''B91DEFE0-A2C5-4462-BBC3-D3BFD01D631A''
          AND [rag].[RecordUUID] IS NOT NULL
          AND [uep].[UserID] = ''{{UserID}}''
          AND [rag].[CanRead] = 1
          AND [uep].[MaxVisibilityTier] <= [rag].[MaxVisibilityTier]
          AND ([rag].[InheritUpHierarchy] = 1 OR [uep].[ViaHierarchy] = 0)
          AND ([rag].[ExpiresAt] IS NULL OR [rag].[ExpiresAt] > GETUTCDATE())
    )
    OR     [ID] IN (
        SELECT [rag_b].[RecordUUID]
        FROM [__mj].[RecordAccessGrant] AS [rag_b]
        WHERE [rag_b].[EntityID] = ''B91DEFE0-A2C5-4462-BBC3-D3BFD01D631A''
          AND [rag_b].[RecordUUID] IS NOT NULL
          AND [rag_b].[CanRead] = 1
          AND ([rag_b].[ExpiresAt] IS NULL OR [rag_b].[ExpiresAt] > GETUTCDATE())
          AND (
              [rag_b].[PrincipalType] = N''Public''
              OR (
                  [rag_b].[PrincipalType] = N''Everyone''
                  AND EXISTS (
                      SELECT 1
                      FROM [__mj].[User] AS [eu]
                      WHERE [eu].[ID] = ''{{UserID}}''
                        AND [eu].[ID] <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''
                        AND ''{{IsAnonymous}}'' <> ''1''
                  )
              )
          )
    )
    OR     (
        [FormID] IS NOT NULL
        AND     [FormID] IN (
            SELECT [rag].[RecordUUID]
            FROM [__mj].[RecordAccessGrant] AS [rag]
            INNER JOIN [__mj].[vwUserEffectivePrincipals] AS [uep]
                ON [uep].[PrincipalType] = [rag].[PrincipalType]
               AND [uep].[PrincipalID] = [rag].[PrincipalID]
            WHERE [rag].[EntityID] = ''C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8''
              AND [rag].[RecordUUID] IS NOT NULL
              AND [uep].[UserID] = ''{{UserID}}''
              AND [rag].[CanRead] = 1
              AND [uep].[MaxVisibilityTier] <= [rag].[MaxVisibilityTier]
              AND ([rag].[InheritUpHierarchy] = 1 OR [uep].[ViaHierarchy] = 0)
              AND ([rag].[ExpiresAt] IS NULL OR [rag].[ExpiresAt] > GETUTCDATE())
        )
    )
    OR     (
        [FormID] IS NOT NULL
        AND     [FormID] IN (
            SELECT [rag_b].[RecordUUID]
            FROM [__mj].[RecordAccessGrant] AS [rag_b]
            WHERE [rag_b].[EntityID] = ''C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8''
              AND [rag_b].[RecordUUID] IS NOT NULL
              AND [rag_b].[CanRead] = 1
              AND ([rag_b].[ExpiresAt] IS NULL OR [rag_b].[ExpiresAt] > GETUTCDATE())
              AND (
                  [rag_b].[PrincipalType] = N''Public''
                  OR (
                      [rag_b].[PrincipalType] = N''Everyone''
                      AND EXISTS (
                          SELECT 1
                          FROM [__mj].[User] AS [eu]
                          WHERE [eu].[ID] = ''{{UserID}}''
                            AND [eu].[ID] <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''
                            AND ''{{IsAnonymous}}'' <> ''1''
                      )
                  )
              )
        )
    )
)', '{"FilterText":{"postgresql":"(\n    \"ID\" IN (\n        SELECT rag.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag\n        INNER JOIN \"__mj\".\"vwUserEffectivePrincipals\" AS uep\n            ON uep.\"PrincipalType\" = rag.\"PrincipalType\"\n           AND uep.\"PrincipalID\" = rag.\"PrincipalID\"\n        WHERE rag.\"EntityID\" = ''B91DEFE0-A2C5-4462-BBC3-D3BFD01D631A''\n          AND rag.\"RecordUUID\" IS NOT NULL\n          AND uep.\"UserID\" = ''{{UserID}}''\n          AND rag.\"CanRead\" = TRUE\n          AND uep.\"MaxVisibilityTier\" <= rag.\"MaxVisibilityTier\"\n          AND (rag.\"InheritUpHierarchy\" = TRUE OR uep.\"ViaHierarchy\" = FALSE)\n          AND (rag.\"ExpiresAt\" IS NULL OR rag.\"ExpiresAt\" > NOW())\n    )\n    OR     \"ID\" IN (\n        SELECT rag_b.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag_b\n        WHERE rag_b.\"EntityID\" = ''B91DEFE0-A2C5-4462-BBC3-D3BFD01D631A''\n          AND rag_b.\"RecordUUID\" IS NOT NULL\n          AND rag_b.\"CanRead\" = TRUE\n          AND (rag_b.\"ExpiresAt\" IS NULL OR rag_b.\"ExpiresAt\" > NOW())\n          AND (\n              rag_b.\"PrincipalType\" = ''Public''\n              OR (\n                  rag_b.\"PrincipalType\" = ''Everyone''\n                  AND EXISTS (\n                      SELECT 1\n                      FROM \"__mj\".\"User\" AS eu\n                      WHERE eu.\"ID\" = ''{{UserID}}''\n                        AND eu.\"ID\" <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''\n                        AND ''{{IsAnonymous}}'' <> ''1''\n                  )\n              )\n          )\n    )\n    OR     (\n        \"FormID\" IS NOT NULL\n        AND     \"FormID\" IN (\n            SELECT rag.\"RecordUUID\"\n            FROM \"__mj\".\"RecordAccessGrant\" AS rag\n            INNER JOIN \"__mj\".\"vwUserEffectivePrincipals\" AS uep\n                ON uep.\"PrincipalType\" = rag.\"PrincipalType\"\n               AND uep.\"PrincipalID\" = rag.\"PrincipalID\"\n            WHERE rag.\"EntityID\" = ''C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8''\n              AND rag.\"RecordUUID\" IS NOT NULL\n              AND uep.\"UserID\" = ''{{UserID}}''\n              AND rag.\"CanRead\" = TRUE\n              AND uep.\"MaxVisibilityTier\" <= rag.\"MaxVisibilityTier\"\n              AND (rag.\"InheritUpHierarchy\" = TRUE OR uep.\"ViaHierarchy\" = FALSE)\n              AND (rag.\"ExpiresAt\" IS NULL OR rag.\"ExpiresAt\" > NOW())\n        )\n    )\n    OR     (\n        \"FormID\" IS NOT NULL\n        AND     \"FormID\" IN (\n            SELECT rag_b.\"RecordUUID\"\n            FROM \"__mj\".\"RecordAccessGrant\" AS rag_b\n            WHERE rag_b.\"EntityID\" = ''C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8''\n              AND rag_b.\"RecordUUID\" IS NOT NULL\n              AND rag_b.\"CanRead\" = TRUE\n              AND (rag_b.\"ExpiresAt\" IS NULL OR rag_b.\"ExpiresAt\" > NOW())\n              AND (\n                  rag_b.\"PrincipalType\" = ''Public''\n                  OR (\n                      rag_b.\"PrincipalType\" = ''Everyone''\n                      AND EXISTS (\n                          SELECT 1\n                          FROM \"__mj\".\"User\" AS eu\n                          WHERE eu.\"ID\" = ''{{UserID}}''\n                            AND eu.\"ID\" <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''\n                            AND ''{{IsAnonymous}}'' <> ''1''\n                      )\n                  )\n              )\n        )\n    )\n)"},"_meta":{"translatedBy":"generator","sourceDialect":"sqlserver","verified":true}}');
    END IF;
END $mj_flt$;

DO $mj_flt$
BEGIN
    IF EXISTS (SELECT 1 FROM ${mjSchema}."RowLevelSecurityFilter" WHERE "ID" = 'A0E85854-FA63-417C-9B7E-9828A0D47ACC'::uuid OR "Name" = 'UI: Accessible Form Automation Events') THEN
        UPDATE ${mjSchema}."RowLevelSecurityFilter"
        SET "Name" = 'UI: Accessible Form Automation Events',
            "Description" = 'Native RecordAccessGrant read access for MJ_BizApps_Forms: Form Automation Events.',
            "FilterText" = '(
(
    [ID] IN (
        SELECT [rag].[RecordUUID]
        FROM [__mj].[RecordAccessGrant] AS [rag]
        INNER JOIN [__mj].[vwUserEffectivePrincipals] AS [uep]
            ON [uep].[PrincipalType] = [rag].[PrincipalType]
           AND [uep].[PrincipalID] = [rag].[PrincipalID]
        WHERE [rag].[EntityID] = (SELECT TOP 1 [ID] FROM [${mjSchema}].[Entity] WHERE [BaseTable] = N''FormAutomationEvent'' AND [SchemaName] = N''${flyway:defaultSchema}'')
          AND [rag].[RecordUUID] IS NOT NULL
          AND [uep].[UserID] = ''{{UserID}}''
          AND [rag].[CanRead] = 1
          AND [uep].[MaxVisibilityTier] <= [rag].[MaxVisibilityTier]
          AND ([rag].[InheritUpHierarchy] = 1 OR [uep].[ViaHierarchy] = 0)
          AND ([rag].[ExpiresAt] IS NULL OR [rag].[ExpiresAt] > GETUTCDATE())
    )
    OR     [ID] IN (
        SELECT [rag_b].[RecordUUID]
        FROM [__mj].[RecordAccessGrant] AS [rag_b]
        WHERE [rag_b].[EntityID] = (SELECT TOP 1 [ID] FROM [${mjSchema}].[Entity] WHERE [BaseTable] = N''FormAutomationEvent'' AND [SchemaName] = N''${flyway:defaultSchema}'')
          AND [rag_b].[RecordUUID] IS NOT NULL
          AND [rag_b].[CanRead] = 1
          AND ([rag_b].[ExpiresAt] IS NULL OR [rag_b].[ExpiresAt] > GETUTCDATE())
          AND (
              [rag_b].[PrincipalType] = N''Public''
              OR (
                  [rag_b].[PrincipalType] = N''Everyone''
                  AND EXISTS (
                      SELECT 1
                      FROM [__mj].[User] AS [eu]
                      WHERE [eu].[ID] = ''{{UserID}}''
                        AND [eu].[ID] <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''
                        AND ''{{IsAnonymous}}'' <> ''1''
                  )
              )
          )
    )
    OR     (
        [FormResponseID] IS NOT NULL
        AND     [FormResponseID] IN (
            SELECT [rag].[RecordUUID]
            FROM [__mj].[RecordAccessGrant] AS [rag]
            INNER JOIN [__mj].[vwUserEffectivePrincipals] AS [uep]
                ON [uep].[PrincipalType] = [rag].[PrincipalType]
               AND [uep].[PrincipalID] = [rag].[PrincipalID]
            WHERE [rag].[EntityID] = ''63600739-7165-4BDC-B7D7-19A1B1951DFA''
              AND [rag].[RecordUUID] IS NOT NULL
              AND [uep].[UserID] = ''{{UserID}}''
              AND [rag].[CanRead] = 1
              AND [uep].[MaxVisibilityTier] <= [rag].[MaxVisibilityTier]
              AND ([rag].[InheritUpHierarchy] = 1 OR [uep].[ViaHierarchy] = 0)
              AND ([rag].[ExpiresAt] IS NULL OR [rag].[ExpiresAt] > GETUTCDATE())
        )
    )
    OR     (
        [FormResponseID] IS NOT NULL
        AND     [FormResponseID] IN (
            SELECT [rag_b].[RecordUUID]
            FROM [__mj].[RecordAccessGrant] AS [rag_b]
            WHERE [rag_b].[EntityID] = ''63600739-7165-4BDC-B7D7-19A1B1951DFA''
              AND [rag_b].[RecordUUID] IS NOT NULL
              AND [rag_b].[CanRead] = 1
              AND ([rag_b].[ExpiresAt] IS NULL OR [rag_b].[ExpiresAt] > GETUTCDATE())
              AND (
                  [rag_b].[PrincipalType] = N''Public''
                  OR (
                      [rag_b].[PrincipalType] = N''Everyone''
                      AND EXISTS (
                          SELECT 1
                          FROM [__mj].[User] AS [eu]
                          WHERE [eu].[ID] = ''{{UserID}}''
                            AND [eu].[ID] <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''
                            AND ''{{IsAnonymous}}'' <> ''1''
                      )
                  )
              )
        )
    )
)
    OR [FormResponseID] IN (
    SELECT [mp].[ID]
    FROM [__mj_BizAppsForms].[FormResponse] AS [mp]
    WHERE [mp].[FormID] IN (
        SELECT [rag].[RecordUUID]
        FROM [__mj].[RecordAccessGrant] AS [rag]
        INNER JOIN [__mj].[vwUserEffectivePrincipals] AS [uep]
            ON [uep].[PrincipalType] = [rag].[PrincipalType]
           AND [uep].[PrincipalID] = [rag].[PrincipalID]
        WHERE [rag].[EntityID] = ''C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8''
          AND [rag].[RecordUUID] IS NOT NULL
          AND [uep].[UserID] = ''{{UserID}}''
          AND [rag].[CanRead] = 1
          AND [uep].[MaxVisibilityTier] <= [rag].[MaxVisibilityTier]
          AND ([rag].[InheritUpHierarchy] = 1 OR [uep].[ViaHierarchy] = 0)
          AND ([rag].[ExpiresAt] IS NULL OR [rag].[ExpiresAt] > GETUTCDATE())
    )
       OR [mp].[FormID] IN (
        SELECT [rag_b].[RecordUUID]
        FROM [__mj].[RecordAccessGrant] AS [rag_b]
        WHERE [rag_b].[EntityID] = ''C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8''
          AND [rag_b].[RecordUUID] IS NOT NULL
          AND [rag_b].[CanRead] = 1
          AND ([rag_b].[ExpiresAt] IS NULL OR [rag_b].[ExpiresAt] > GETUTCDATE())
          AND (
              [rag_b].[PrincipalType] = N''Public''
              OR (
                  [rag_b].[PrincipalType] = N''Everyone''
                  AND EXISTS (
                      SELECT 1 FROM [__mj].[User] AS [eu]
                      WHERE [eu].[ID] = ''{{UserID}}''
                        AND [eu].[ID] <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''
                        AND ''{{IsAnonymous}}'' <> ''1''
                  )
              )
          )
    )
)
)',
            "PlatformVariants" = '{"FilterText":{"postgresql":"(\n(\n    \"ID\" IN (\n        SELECT rag.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag\n        INNER JOIN \"__mj\".\"vwUserEffectivePrincipals\" AS uep\n            ON uep.\"PrincipalType\" = rag.\"PrincipalType\"\n           AND uep.\"PrincipalID\" = rag.\"PrincipalID\"\n        WHERE rag.\"EntityID\" = (SELECT \"ID\" FROM \"${mjSchema}\".\"Entity\" WHERE \"BaseTable\" = ''FormAutomationEvent'' AND \"SchemaName\" = ''${flyway:defaultSchema}'' LIMIT 1)\n          AND rag.\"RecordUUID\" IS NOT NULL\n          AND uep.\"UserID\" = ''{{UserID}}''\n          AND rag.\"CanRead\" = TRUE\n          AND uep.\"MaxVisibilityTier\" <= rag.\"MaxVisibilityTier\"\n          AND (rag.\"InheritUpHierarchy\" = TRUE OR uep.\"ViaHierarchy\" = FALSE)\n          AND (rag.\"ExpiresAt\" IS NULL OR rag.\"ExpiresAt\" > NOW())\n    )\n    OR     \"ID\" IN (\n        SELECT rag_b.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag_b\n        WHERE rag_b.\"EntityID\" = (SELECT \"ID\" FROM \"${mjSchema}\".\"Entity\" WHERE \"BaseTable\" = ''FormAutomationEvent'' AND \"SchemaName\" = ''${flyway:defaultSchema}'' LIMIT 1)\n          AND rag_b.\"RecordUUID\" IS NOT NULL\n          AND rag_b.\"CanRead\" = TRUE\n          AND (rag_b.\"ExpiresAt\" IS NULL OR rag_b.\"ExpiresAt\" > NOW())\n          AND (\n              rag_b.\"PrincipalType\" = ''Public''\n              OR (\n                  rag_b.\"PrincipalType\" = ''Everyone''\n                  AND EXISTS (\n                      SELECT 1\n                      FROM \"__mj\".\"User\" AS eu\n                      WHERE eu.\"ID\" = ''{{UserID}}''\n                        AND eu.\"ID\" <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''\n                        AND ''{{IsAnonymous}}'' <> ''1''\n                  )\n              )\n          )\n    )\n    OR     (\n        \"FormResponseID\" IS NOT NULL\n        AND     \"FormResponseID\" IN (\n            SELECT rag.\"RecordUUID\"\n            FROM \"__mj\".\"RecordAccessGrant\" AS rag\n            INNER JOIN \"__mj\".\"vwUserEffectivePrincipals\" AS uep\n                ON uep.\"PrincipalType\" = rag.\"PrincipalType\"\n               AND uep.\"PrincipalID\" = rag.\"PrincipalID\"\n            WHERE rag.\"EntityID\" = ''63600739-7165-4BDC-B7D7-19A1B1951DFA''\n              AND rag.\"RecordUUID\" IS NOT NULL\n              AND uep.\"UserID\" = ''{{UserID}}''\n              AND rag.\"CanRead\" = TRUE\n              AND uep.\"MaxVisibilityTier\" <= rag.\"MaxVisibilityTier\"\n              AND (rag.\"InheritUpHierarchy\" = TRUE OR uep.\"ViaHierarchy\" = FALSE)\n              AND (rag.\"ExpiresAt\" IS NULL OR rag.\"ExpiresAt\" > NOW())\n        )\n    )\n    OR     (\n        \"FormResponseID\" IS NOT NULL\n        AND     \"FormResponseID\" IN (\n            SELECT rag_b.\"RecordUUID\"\n            FROM \"__mj\".\"RecordAccessGrant\" AS rag_b\n            WHERE rag_b.\"EntityID\" = ''63600739-7165-4BDC-B7D7-19A1B1951DFA''\n              AND rag_b.\"RecordUUID\" IS NOT NULL\n              AND rag_b.\"CanRead\" = TRUE\n              AND (rag_b.\"ExpiresAt\" IS NULL OR rag_b.\"ExpiresAt\" > NOW())\n              AND (\n                  rag_b.\"PrincipalType\" = ''Public''\n                  OR (\n                      rag_b.\"PrincipalType\" = ''Everyone''\n                      AND EXISTS (\n                          SELECT 1\n                          FROM \"__mj\".\"User\" AS eu\n                          WHERE eu.\"ID\" = ''{{UserID}}''\n                            AND eu.\"ID\" <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''\n                            AND ''{{IsAnonymous}}'' <> ''1''\n                      )\n                  )\n              )\n        )\n    )\n)\n    OR \"FormResponseID\" IN (\n    SELECT mp.\"ID\"\n    FROM \"${flyway:defaultSchema}\".\"FormResponse\" AS mp\n    WHERE mp.\"FormID\" IN (\n        SELECT rag.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag\n        INNER JOIN \"__mj\".\"vwUserEffectivePrincipals\" AS uep\n            ON uep.\"PrincipalType\" = rag.\"PrincipalType\"\n           AND uep.\"PrincipalID\" = rag.\"PrincipalID\"\n        WHERE rag.\"EntityID\" = ''C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8''\n          AND rag.\"RecordUUID\" IS NOT NULL\n          AND uep.\"UserID\" = ''{{UserID}}''\n          AND rag.\"CanRead\" = TRUE\n          AND uep.\"MaxVisibilityTier\" <= rag.\"MaxVisibilityTier\"\n          AND (rag.\"InheritUpHierarchy\" = TRUE OR uep.\"ViaHierarchy\" = FALSE)\n          AND (rag.\"ExpiresAt\" IS NULL OR rag.\"ExpiresAt\" > NOW())\n    )\n       OR mp.\"FormID\" IN (\n        SELECT rag_b.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag_b\n        WHERE rag_b.\"EntityID\" = ''C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8''\n          AND rag_b.\"RecordUUID\" IS NOT NULL\n          AND rag_b.\"CanRead\" = TRUE\n          AND (rag_b.\"ExpiresAt\" IS NULL OR rag_b.\"ExpiresAt\" > NOW())\n          AND (\n              rag_b.\"PrincipalType\" = ''Public''\n              OR (\n                  rag_b.\"PrincipalType\" = ''Everyone''\n                  AND EXISTS (\n                      SELECT 1 FROM \"__mj\".\"User\" AS eu\n                      WHERE eu.\"ID\" = ''{{UserID}}''\n                        AND eu.\"ID\" <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''\n                        AND ''{{IsAnonymous}}'' <> ''1''\n                  )\n              )\n          )\n    )\n)\n)"},"_meta":{"translatedBy":"generator","sourceDialect":"sqlserver","verified":true}}'
        WHERE "ID" = 'A0E85854-FA63-417C-9B7E-9828A0D47ACC'::uuid OR "Name" = 'UI: Accessible Form Automation Events';
    ELSE
        INSERT INTO ${mjSchema}."RowLevelSecurityFilter" ("ID", "Name", "Description", "FilterText", "PlatformVariants")
        VALUES ('A0E85854-FA63-417C-9B7E-9828A0D47ACC'::uuid, 'UI: Accessible Form Automation Events', 'Native RecordAccessGrant read access for MJ_BizApps_Forms: Form Automation Events.', '(
(
    [ID] IN (
        SELECT [rag].[RecordUUID]
        FROM [__mj].[RecordAccessGrant] AS [rag]
        INNER JOIN [__mj].[vwUserEffectivePrincipals] AS [uep]
            ON [uep].[PrincipalType] = [rag].[PrincipalType]
           AND [uep].[PrincipalID] = [rag].[PrincipalID]
        WHERE [rag].[EntityID] = (SELECT TOP 1 [ID] FROM [${mjSchema}].[Entity] WHERE [BaseTable] = N''FormAutomationEvent'' AND [SchemaName] = N''${flyway:defaultSchema}'')
          AND [rag].[RecordUUID] IS NOT NULL
          AND [uep].[UserID] = ''{{UserID}}''
          AND [rag].[CanRead] = 1
          AND [uep].[MaxVisibilityTier] <= [rag].[MaxVisibilityTier]
          AND ([rag].[InheritUpHierarchy] = 1 OR [uep].[ViaHierarchy] = 0)
          AND ([rag].[ExpiresAt] IS NULL OR [rag].[ExpiresAt] > GETUTCDATE())
    )
    OR     [ID] IN (
        SELECT [rag_b].[RecordUUID]
        FROM [__mj].[RecordAccessGrant] AS [rag_b]
        WHERE [rag_b].[EntityID] = (SELECT TOP 1 [ID] FROM [${mjSchema}].[Entity] WHERE [BaseTable] = N''FormAutomationEvent'' AND [SchemaName] = N''${flyway:defaultSchema}'')
          AND [rag_b].[RecordUUID] IS NOT NULL
          AND [rag_b].[CanRead] = 1
          AND ([rag_b].[ExpiresAt] IS NULL OR [rag_b].[ExpiresAt] > GETUTCDATE())
          AND (
              [rag_b].[PrincipalType] = N''Public''
              OR (
                  [rag_b].[PrincipalType] = N''Everyone''
                  AND EXISTS (
                      SELECT 1
                      FROM [__mj].[User] AS [eu]
                      WHERE [eu].[ID] = ''{{UserID}}''
                        AND [eu].[ID] <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''
                        AND ''{{IsAnonymous}}'' <> ''1''
                  )
              )
          )
    )
    OR     (
        [FormResponseID] IS NOT NULL
        AND     [FormResponseID] IN (
            SELECT [rag].[RecordUUID]
            FROM [__mj].[RecordAccessGrant] AS [rag]
            INNER JOIN [__mj].[vwUserEffectivePrincipals] AS [uep]
                ON [uep].[PrincipalType] = [rag].[PrincipalType]
               AND [uep].[PrincipalID] = [rag].[PrincipalID]
            WHERE [rag].[EntityID] = ''63600739-7165-4BDC-B7D7-19A1B1951DFA''
              AND [rag].[RecordUUID] IS NOT NULL
              AND [uep].[UserID] = ''{{UserID}}''
              AND [rag].[CanRead] = 1
              AND [uep].[MaxVisibilityTier] <= [rag].[MaxVisibilityTier]
              AND ([rag].[InheritUpHierarchy] = 1 OR [uep].[ViaHierarchy] = 0)
              AND ([rag].[ExpiresAt] IS NULL OR [rag].[ExpiresAt] > GETUTCDATE())
        )
    )
    OR     (
        [FormResponseID] IS NOT NULL
        AND     [FormResponseID] IN (
            SELECT [rag_b].[RecordUUID]
            FROM [__mj].[RecordAccessGrant] AS [rag_b]
            WHERE [rag_b].[EntityID] = ''63600739-7165-4BDC-B7D7-19A1B1951DFA''
              AND [rag_b].[RecordUUID] IS NOT NULL
              AND [rag_b].[CanRead] = 1
              AND ([rag_b].[ExpiresAt] IS NULL OR [rag_b].[ExpiresAt] > GETUTCDATE())
              AND (
                  [rag_b].[PrincipalType] = N''Public''
                  OR (
                      [rag_b].[PrincipalType] = N''Everyone''
                      AND EXISTS (
                          SELECT 1
                          FROM [__mj].[User] AS [eu]
                          WHERE [eu].[ID] = ''{{UserID}}''
                            AND [eu].[ID] <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''
                            AND ''{{IsAnonymous}}'' <> ''1''
                      )
                  )
              )
        )
    )
)
    OR [FormResponseID] IN (
    SELECT [mp].[ID]
    FROM [__mj_BizAppsForms].[FormResponse] AS [mp]
    WHERE [mp].[FormID] IN (
        SELECT [rag].[RecordUUID]
        FROM [__mj].[RecordAccessGrant] AS [rag]
        INNER JOIN [__mj].[vwUserEffectivePrincipals] AS [uep]
            ON [uep].[PrincipalType] = [rag].[PrincipalType]
           AND [uep].[PrincipalID] = [rag].[PrincipalID]
        WHERE [rag].[EntityID] = ''C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8''
          AND [rag].[RecordUUID] IS NOT NULL
          AND [uep].[UserID] = ''{{UserID}}''
          AND [rag].[CanRead] = 1
          AND [uep].[MaxVisibilityTier] <= [rag].[MaxVisibilityTier]
          AND ([rag].[InheritUpHierarchy] = 1 OR [uep].[ViaHierarchy] = 0)
          AND ([rag].[ExpiresAt] IS NULL OR [rag].[ExpiresAt] > GETUTCDATE())
    )
       OR [mp].[FormID] IN (
        SELECT [rag_b].[RecordUUID]
        FROM [__mj].[RecordAccessGrant] AS [rag_b]
        WHERE [rag_b].[EntityID] = ''C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8''
          AND [rag_b].[RecordUUID] IS NOT NULL
          AND [rag_b].[CanRead] = 1
          AND ([rag_b].[ExpiresAt] IS NULL OR [rag_b].[ExpiresAt] > GETUTCDATE())
          AND (
              [rag_b].[PrincipalType] = N''Public''
              OR (
                  [rag_b].[PrincipalType] = N''Everyone''
                  AND EXISTS (
                      SELECT 1 FROM [__mj].[User] AS [eu]
                      WHERE [eu].[ID] = ''{{UserID}}''
                        AND [eu].[ID] <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''
                        AND ''{{IsAnonymous}}'' <> ''1''
                  )
              )
          )
    )
)
)', '{"FilterText":{"postgresql":"(\n(\n    \"ID\" IN (\n        SELECT rag.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag\n        INNER JOIN \"__mj\".\"vwUserEffectivePrincipals\" AS uep\n            ON uep.\"PrincipalType\" = rag.\"PrincipalType\"\n           AND uep.\"PrincipalID\" = rag.\"PrincipalID\"\n        WHERE rag.\"EntityID\" = (SELECT \"ID\" FROM \"${mjSchema}\".\"Entity\" WHERE \"BaseTable\" = ''FormAutomationEvent'' AND \"SchemaName\" = ''${flyway:defaultSchema}'' LIMIT 1)\n          AND rag.\"RecordUUID\" IS NOT NULL\n          AND uep.\"UserID\" = ''{{UserID}}''\n          AND rag.\"CanRead\" = TRUE\n          AND uep.\"MaxVisibilityTier\" <= rag.\"MaxVisibilityTier\"\n          AND (rag.\"InheritUpHierarchy\" = TRUE OR uep.\"ViaHierarchy\" = FALSE)\n          AND (rag.\"ExpiresAt\" IS NULL OR rag.\"ExpiresAt\" > NOW())\n    )\n    OR     \"ID\" IN (\n        SELECT rag_b.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag_b\n        WHERE rag_b.\"EntityID\" = (SELECT \"ID\" FROM \"${mjSchema}\".\"Entity\" WHERE \"BaseTable\" = ''FormAutomationEvent'' AND \"SchemaName\" = ''${flyway:defaultSchema}'' LIMIT 1)\n          AND rag_b.\"RecordUUID\" IS NOT NULL\n          AND rag_b.\"CanRead\" = TRUE\n          AND (rag_b.\"ExpiresAt\" IS NULL OR rag_b.\"ExpiresAt\" > NOW())\n          AND (\n              rag_b.\"PrincipalType\" = ''Public''\n              OR (\n                  rag_b.\"PrincipalType\" = ''Everyone''\n                  AND EXISTS (\n                      SELECT 1\n                      FROM \"__mj\".\"User\" AS eu\n                      WHERE eu.\"ID\" = ''{{UserID}}''\n                        AND eu.\"ID\" <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''\n                        AND ''{{IsAnonymous}}'' <> ''1''\n                  )\n              )\n          )\n    )\n    OR     (\n        \"FormResponseID\" IS NOT NULL\n        AND     \"FormResponseID\" IN (\n            SELECT rag.\"RecordUUID\"\n            FROM \"__mj\".\"RecordAccessGrant\" AS rag\n            INNER JOIN \"__mj\".\"vwUserEffectivePrincipals\" AS uep\n                ON uep.\"PrincipalType\" = rag.\"PrincipalType\"\n               AND uep.\"PrincipalID\" = rag.\"PrincipalID\"\n            WHERE rag.\"EntityID\" = ''63600739-7165-4BDC-B7D7-19A1B1951DFA''\n              AND rag.\"RecordUUID\" IS NOT NULL\n              AND uep.\"UserID\" = ''{{UserID}}''\n              AND rag.\"CanRead\" = TRUE\n              AND uep.\"MaxVisibilityTier\" <= rag.\"MaxVisibilityTier\"\n              AND (rag.\"InheritUpHierarchy\" = TRUE OR uep.\"ViaHierarchy\" = FALSE)\n              AND (rag.\"ExpiresAt\" IS NULL OR rag.\"ExpiresAt\" > NOW())\n        )\n    )\n    OR     (\n        \"FormResponseID\" IS NOT NULL\n        AND     \"FormResponseID\" IN (\n            SELECT rag_b.\"RecordUUID\"\n            FROM \"__mj\".\"RecordAccessGrant\" AS rag_b\n            WHERE rag_b.\"EntityID\" = ''63600739-7165-4BDC-B7D7-19A1B1951DFA''\n              AND rag_b.\"RecordUUID\" IS NOT NULL\n              AND rag_b.\"CanRead\" = TRUE\n              AND (rag_b.\"ExpiresAt\" IS NULL OR rag_b.\"ExpiresAt\" > NOW())\n              AND (\n                  rag_b.\"PrincipalType\" = ''Public''\n                  OR (\n                      rag_b.\"PrincipalType\" = ''Everyone''\n                      AND EXISTS (\n                          SELECT 1\n                          FROM \"__mj\".\"User\" AS eu\n                          WHERE eu.\"ID\" = ''{{UserID}}''\n                            AND eu.\"ID\" <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''\n                            AND ''{{IsAnonymous}}'' <> ''1''\n                      )\n                  )\n              )\n        )\n    )\n)\n    OR \"FormResponseID\" IN (\n    SELECT mp.\"ID\"\n    FROM \"${flyway:defaultSchema}\".\"FormResponse\" AS mp\n    WHERE mp.\"FormID\" IN (\n        SELECT rag.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag\n        INNER JOIN \"__mj\".\"vwUserEffectivePrincipals\" AS uep\n            ON uep.\"PrincipalType\" = rag.\"PrincipalType\"\n           AND uep.\"PrincipalID\" = rag.\"PrincipalID\"\n        WHERE rag.\"EntityID\" = ''C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8''\n          AND rag.\"RecordUUID\" IS NOT NULL\n          AND uep.\"UserID\" = ''{{UserID}}''\n          AND rag.\"CanRead\" = TRUE\n          AND uep.\"MaxVisibilityTier\" <= rag.\"MaxVisibilityTier\"\n          AND (rag.\"InheritUpHierarchy\" = TRUE OR uep.\"ViaHierarchy\" = FALSE)\n          AND (rag.\"ExpiresAt\" IS NULL OR rag.\"ExpiresAt\" > NOW())\n    )\n       OR mp.\"FormID\" IN (\n        SELECT rag_b.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag_b\n        WHERE rag_b.\"EntityID\" = ''C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8''\n          AND rag_b.\"RecordUUID\" IS NOT NULL\n          AND rag_b.\"CanRead\" = TRUE\n          AND (rag_b.\"ExpiresAt\" IS NULL OR rag_b.\"ExpiresAt\" > NOW())\n          AND (\n              rag_b.\"PrincipalType\" = ''Public''\n              OR (\n                  rag_b.\"PrincipalType\" = ''Everyone''\n                  AND EXISTS (\n                      SELECT 1 FROM \"__mj\".\"User\" AS eu\n                      WHERE eu.\"ID\" = ''{{UserID}}''\n                        AND eu.\"ID\" <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''\n                        AND ''{{IsAnonymous}}'' <> ''1''\n                  )\n              )\n          )\n    )\n)\n)"},"_meta":{"translatedBy":"generator","sourceDialect":"sqlserver","verified":true}}');
    END IF;
END $mj_flt$;

DO $mj_flt$
BEGIN
    IF EXISTS (SELECT 1 FROM ${mjSchema}."RowLevelSecurityFilter" WHERE "ID" = '6EE61454-2C28-45EF-9994-60A7EA77CE80'::uuid OR "Name" = 'UI: Accessible Form Automation Runs') THEN
        UPDATE ${mjSchema}."RowLevelSecurityFilter"
        SET "Name" = 'UI: Accessible Form Automation Runs',
            "Description" = 'Native RecordAccessGrant read access for MJ_BizApps_Forms: Form Automation Runs.',
            "FilterText" = '(
(
    [ID] IN (
        SELECT [rag].[RecordUUID]
        FROM [__mj].[RecordAccessGrant] AS [rag]
        INNER JOIN [__mj].[vwUserEffectivePrincipals] AS [uep]
            ON [uep].[PrincipalType] = [rag].[PrincipalType]
           AND [uep].[PrincipalID] = [rag].[PrincipalID]
        WHERE [rag].[EntityID] = ''DC399B21-517E-4E71-9571-037AB9E2641E''
          AND [rag].[RecordUUID] IS NOT NULL
          AND [uep].[UserID] = ''{{UserID}}''
          AND [rag].[CanRead] = 1
          AND [uep].[MaxVisibilityTier] <= [rag].[MaxVisibilityTier]
          AND ([rag].[InheritUpHierarchy] = 1 OR [uep].[ViaHierarchy] = 0)
          AND ([rag].[ExpiresAt] IS NULL OR [rag].[ExpiresAt] > GETUTCDATE())
    )
    OR     [ID] IN (
        SELECT [rag_b].[RecordUUID]
        FROM [__mj].[RecordAccessGrant] AS [rag_b]
        WHERE [rag_b].[EntityID] = ''DC399B21-517E-4E71-9571-037AB9E2641E''
          AND [rag_b].[RecordUUID] IS NOT NULL
          AND [rag_b].[CanRead] = 1
          AND ([rag_b].[ExpiresAt] IS NULL OR [rag_b].[ExpiresAt] > GETUTCDATE())
          AND (
              [rag_b].[PrincipalType] = N''Public''
              OR (
                  [rag_b].[PrincipalType] = N''Everyone''
                  AND EXISTS (
                      SELECT 1
                      FROM [__mj].[User] AS [eu]
                      WHERE [eu].[ID] = ''{{UserID}}''
                        AND [eu].[ID] <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''
                        AND ''{{IsAnonymous}}'' <> ''1''
                  )
              )
          )
    )
    OR     (
        [FormResponseID] IS NOT NULL
        AND     [FormResponseID] IN (
            SELECT [rag].[RecordUUID]
            FROM [__mj].[RecordAccessGrant] AS [rag]
            INNER JOIN [__mj].[vwUserEffectivePrincipals] AS [uep]
                ON [uep].[PrincipalType] = [rag].[PrincipalType]
               AND [uep].[PrincipalID] = [rag].[PrincipalID]
            WHERE [rag].[EntityID] = ''63600739-7165-4BDC-B7D7-19A1B1951DFA''
              AND [rag].[RecordUUID] IS NOT NULL
              AND [uep].[UserID] = ''{{UserID}}''
              AND [rag].[CanRead] = 1
              AND [uep].[MaxVisibilityTier] <= [rag].[MaxVisibilityTier]
              AND ([rag].[InheritUpHierarchy] = 1 OR [uep].[ViaHierarchy] = 0)
              AND ([rag].[ExpiresAt] IS NULL OR [rag].[ExpiresAt] > GETUTCDATE())
        )
    )
    OR     (
        [FormResponseID] IS NOT NULL
        AND     [FormResponseID] IN (
            SELECT [rag_b].[RecordUUID]
            FROM [__mj].[RecordAccessGrant] AS [rag_b]
            WHERE [rag_b].[EntityID] = ''63600739-7165-4BDC-B7D7-19A1B1951DFA''
              AND [rag_b].[RecordUUID] IS NOT NULL
              AND [rag_b].[CanRead] = 1
              AND ([rag_b].[ExpiresAt] IS NULL OR [rag_b].[ExpiresAt] > GETUTCDATE())
              AND (
                  [rag_b].[PrincipalType] = N''Public''
                  OR (
                      [rag_b].[PrincipalType] = N''Everyone''
                      AND EXISTS (
                          SELECT 1
                          FROM [__mj].[User] AS [eu]
                          WHERE [eu].[ID] = ''{{UserID}}''
                            AND [eu].[ID] <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''
                            AND ''{{IsAnonymous}}'' <> ''1''
                      )
                  )
              )
        )
    )
)
    OR [FormResponseID] IN (
    SELECT [mp].[ID]
    FROM [__mj_BizAppsForms].[FormResponse] AS [mp]
    WHERE [mp].[FormID] IN (
        SELECT [rag].[RecordUUID]
        FROM [__mj].[RecordAccessGrant] AS [rag]
        INNER JOIN [__mj].[vwUserEffectivePrincipals] AS [uep]
            ON [uep].[PrincipalType] = [rag].[PrincipalType]
           AND [uep].[PrincipalID] = [rag].[PrincipalID]
        WHERE [rag].[EntityID] = ''C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8''
          AND [rag].[RecordUUID] IS NOT NULL
          AND [uep].[UserID] = ''{{UserID}}''
          AND [rag].[CanRead] = 1
          AND [uep].[MaxVisibilityTier] <= [rag].[MaxVisibilityTier]
          AND ([rag].[InheritUpHierarchy] = 1 OR [uep].[ViaHierarchy] = 0)
          AND ([rag].[ExpiresAt] IS NULL OR [rag].[ExpiresAt] > GETUTCDATE())
    )
       OR [mp].[FormID] IN (
        SELECT [rag_b].[RecordUUID]
        FROM [__mj].[RecordAccessGrant] AS [rag_b]
        WHERE [rag_b].[EntityID] = ''C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8''
          AND [rag_b].[RecordUUID] IS NOT NULL
          AND [rag_b].[CanRead] = 1
          AND ([rag_b].[ExpiresAt] IS NULL OR [rag_b].[ExpiresAt] > GETUTCDATE())
          AND (
              [rag_b].[PrincipalType] = N''Public''
              OR (
                  [rag_b].[PrincipalType] = N''Everyone''
                  AND EXISTS (
                      SELECT 1 FROM [__mj].[User] AS [eu]
                      WHERE [eu].[ID] = ''{{UserID}}''
                        AND [eu].[ID] <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''
                        AND ''{{IsAnonymous}}'' <> ''1''
                  )
              )
          )
    )
)
)',
            "PlatformVariants" = '{"FilterText":{"postgresql":"(\n(\n    \"ID\" IN (\n        SELECT rag.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag\n        INNER JOIN \"__mj\".\"vwUserEffectivePrincipals\" AS uep\n            ON uep.\"PrincipalType\" = rag.\"PrincipalType\"\n           AND uep.\"PrincipalID\" = rag.\"PrincipalID\"\n        WHERE rag.\"EntityID\" = ''DC399B21-517E-4E71-9571-037AB9E2641E''\n          AND rag.\"RecordUUID\" IS NOT NULL\n          AND uep.\"UserID\" = ''{{UserID}}''\n          AND rag.\"CanRead\" = TRUE\n          AND uep.\"MaxVisibilityTier\" <= rag.\"MaxVisibilityTier\"\n          AND (rag.\"InheritUpHierarchy\" = TRUE OR uep.\"ViaHierarchy\" = FALSE)\n          AND (rag.\"ExpiresAt\" IS NULL OR rag.\"ExpiresAt\" > NOW())\n    )\n    OR     \"ID\" IN (\n        SELECT rag_b.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag_b\n        WHERE rag_b.\"EntityID\" = ''DC399B21-517E-4E71-9571-037AB9E2641E''\n          AND rag_b.\"RecordUUID\" IS NOT NULL\n          AND rag_b.\"CanRead\" = TRUE\n          AND (rag_b.\"ExpiresAt\" IS NULL OR rag_b.\"ExpiresAt\" > NOW())\n          AND (\n              rag_b.\"PrincipalType\" = ''Public''\n              OR (\n                  rag_b.\"PrincipalType\" = ''Everyone''\n                  AND EXISTS (\n                      SELECT 1\n                      FROM \"__mj\".\"User\" AS eu\n                      WHERE eu.\"ID\" = ''{{UserID}}''\n                        AND eu.\"ID\" <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''\n                        AND ''{{IsAnonymous}}'' <> ''1''\n                  )\n              )\n          )\n    )\n    OR     (\n        \"FormResponseID\" IS NOT NULL\n        AND     \"FormResponseID\" IN (\n            SELECT rag.\"RecordUUID\"\n            FROM \"__mj\".\"RecordAccessGrant\" AS rag\n            INNER JOIN \"__mj\".\"vwUserEffectivePrincipals\" AS uep\n                ON uep.\"PrincipalType\" = rag.\"PrincipalType\"\n               AND uep.\"PrincipalID\" = rag.\"PrincipalID\"\n            WHERE rag.\"EntityID\" = ''63600739-7165-4BDC-B7D7-19A1B1951DFA''\n              AND rag.\"RecordUUID\" IS NOT NULL\n              AND uep.\"UserID\" = ''{{UserID}}''\n              AND rag.\"CanRead\" = TRUE\n              AND uep.\"MaxVisibilityTier\" <= rag.\"MaxVisibilityTier\"\n              AND (rag.\"InheritUpHierarchy\" = TRUE OR uep.\"ViaHierarchy\" = FALSE)\n              AND (rag.\"ExpiresAt\" IS NULL OR rag.\"ExpiresAt\" > NOW())\n        )\n    )\n    OR     (\n        \"FormResponseID\" IS NOT NULL\n        AND     \"FormResponseID\" IN (\n            SELECT rag_b.\"RecordUUID\"\n            FROM \"__mj\".\"RecordAccessGrant\" AS rag_b\n            WHERE rag_b.\"EntityID\" = ''63600739-7165-4BDC-B7D7-19A1B1951DFA''\n              AND rag_b.\"RecordUUID\" IS NOT NULL\n              AND rag_b.\"CanRead\" = TRUE\n              AND (rag_b.\"ExpiresAt\" IS NULL OR rag_b.\"ExpiresAt\" > NOW())\n              AND (\n                  rag_b.\"PrincipalType\" = ''Public''\n                  OR (\n                      rag_b.\"PrincipalType\" = ''Everyone''\n                      AND EXISTS (\n                          SELECT 1\n                          FROM \"__mj\".\"User\" AS eu\n                          WHERE eu.\"ID\" = ''{{UserID}}''\n                            AND eu.\"ID\" <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''\n                            AND ''{{IsAnonymous}}'' <> ''1''\n                      )\n                  )\n              )\n        )\n    )\n)\n    OR \"FormResponseID\" IN (\n    SELECT mp.\"ID\"\n    FROM \"${flyway:defaultSchema}\".\"FormResponse\" AS mp\n    WHERE mp.\"FormID\" IN (\n        SELECT rag.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag\n        INNER JOIN \"__mj\".\"vwUserEffectivePrincipals\" AS uep\n            ON uep.\"PrincipalType\" = rag.\"PrincipalType\"\n           AND uep.\"PrincipalID\" = rag.\"PrincipalID\"\n        WHERE rag.\"EntityID\" = ''C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8''\n          AND rag.\"RecordUUID\" IS NOT NULL\n          AND uep.\"UserID\" = ''{{UserID}}''\n          AND rag.\"CanRead\" = TRUE\n          AND uep.\"MaxVisibilityTier\" <= rag.\"MaxVisibilityTier\"\n          AND (rag.\"InheritUpHierarchy\" = TRUE OR uep.\"ViaHierarchy\" = FALSE)\n          AND (rag.\"ExpiresAt\" IS NULL OR rag.\"ExpiresAt\" > NOW())\n    )\n       OR mp.\"FormID\" IN (\n        SELECT rag_b.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag_b\n        WHERE rag_b.\"EntityID\" = ''C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8''\n          AND rag_b.\"RecordUUID\" IS NOT NULL\n          AND rag_b.\"CanRead\" = TRUE\n          AND (rag_b.\"ExpiresAt\" IS NULL OR rag_b.\"ExpiresAt\" > NOW())\n          AND (\n              rag_b.\"PrincipalType\" = ''Public''\n              OR (\n                  rag_b.\"PrincipalType\" = ''Everyone''\n                  AND EXISTS (\n                      SELECT 1 FROM \"__mj\".\"User\" AS eu\n                      WHERE eu.\"ID\" = ''{{UserID}}''\n                        AND eu.\"ID\" <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''\n                        AND ''{{IsAnonymous}}'' <> ''1''\n                  )\n              )\n          )\n    )\n)\n)"},"_meta":{"translatedBy":"generator","sourceDialect":"sqlserver","verified":true}}'
        WHERE "ID" = '6EE61454-2C28-45EF-9994-60A7EA77CE80'::uuid OR "Name" = 'UI: Accessible Form Automation Runs';
    ELSE
        INSERT INTO ${mjSchema}."RowLevelSecurityFilter" ("ID", "Name", "Description", "FilterText", "PlatformVariants")
        VALUES ('6EE61454-2C28-45EF-9994-60A7EA77CE80'::uuid, 'UI: Accessible Form Automation Runs', 'Native RecordAccessGrant read access for MJ_BizApps_Forms: Form Automation Runs.', '(
(
    [ID] IN (
        SELECT [rag].[RecordUUID]
        FROM [__mj].[RecordAccessGrant] AS [rag]
        INNER JOIN [__mj].[vwUserEffectivePrincipals] AS [uep]
            ON [uep].[PrincipalType] = [rag].[PrincipalType]
           AND [uep].[PrincipalID] = [rag].[PrincipalID]
        WHERE [rag].[EntityID] = ''DC399B21-517E-4E71-9571-037AB9E2641E''
          AND [rag].[RecordUUID] IS NOT NULL
          AND [uep].[UserID] = ''{{UserID}}''
          AND [rag].[CanRead] = 1
          AND [uep].[MaxVisibilityTier] <= [rag].[MaxVisibilityTier]
          AND ([rag].[InheritUpHierarchy] = 1 OR [uep].[ViaHierarchy] = 0)
          AND ([rag].[ExpiresAt] IS NULL OR [rag].[ExpiresAt] > GETUTCDATE())
    )
    OR     [ID] IN (
        SELECT [rag_b].[RecordUUID]
        FROM [__mj].[RecordAccessGrant] AS [rag_b]
        WHERE [rag_b].[EntityID] = ''DC399B21-517E-4E71-9571-037AB9E2641E''
          AND [rag_b].[RecordUUID] IS NOT NULL
          AND [rag_b].[CanRead] = 1
          AND ([rag_b].[ExpiresAt] IS NULL OR [rag_b].[ExpiresAt] > GETUTCDATE())
          AND (
              [rag_b].[PrincipalType] = N''Public''
              OR (
                  [rag_b].[PrincipalType] = N''Everyone''
                  AND EXISTS (
                      SELECT 1
                      FROM [__mj].[User] AS [eu]
                      WHERE [eu].[ID] = ''{{UserID}}''
                        AND [eu].[ID] <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''
                        AND ''{{IsAnonymous}}'' <> ''1''
                  )
              )
          )
    )
    OR     (
        [FormResponseID] IS NOT NULL
        AND     [FormResponseID] IN (
            SELECT [rag].[RecordUUID]
            FROM [__mj].[RecordAccessGrant] AS [rag]
            INNER JOIN [__mj].[vwUserEffectivePrincipals] AS [uep]
                ON [uep].[PrincipalType] = [rag].[PrincipalType]
               AND [uep].[PrincipalID] = [rag].[PrincipalID]
            WHERE [rag].[EntityID] = ''63600739-7165-4BDC-B7D7-19A1B1951DFA''
              AND [rag].[RecordUUID] IS NOT NULL
              AND [uep].[UserID] = ''{{UserID}}''
              AND [rag].[CanRead] = 1
              AND [uep].[MaxVisibilityTier] <= [rag].[MaxVisibilityTier]
              AND ([rag].[InheritUpHierarchy] = 1 OR [uep].[ViaHierarchy] = 0)
              AND ([rag].[ExpiresAt] IS NULL OR [rag].[ExpiresAt] > GETUTCDATE())
        )
    )
    OR     (
        [FormResponseID] IS NOT NULL
        AND     [FormResponseID] IN (
            SELECT [rag_b].[RecordUUID]
            FROM [__mj].[RecordAccessGrant] AS [rag_b]
            WHERE [rag_b].[EntityID] = ''63600739-7165-4BDC-B7D7-19A1B1951DFA''
              AND [rag_b].[RecordUUID] IS NOT NULL
              AND [rag_b].[CanRead] = 1
              AND ([rag_b].[ExpiresAt] IS NULL OR [rag_b].[ExpiresAt] > GETUTCDATE())
              AND (
                  [rag_b].[PrincipalType] = N''Public''
                  OR (
                      [rag_b].[PrincipalType] = N''Everyone''
                      AND EXISTS (
                          SELECT 1
                          FROM [__mj].[User] AS [eu]
                          WHERE [eu].[ID] = ''{{UserID}}''
                            AND [eu].[ID] <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''
                            AND ''{{IsAnonymous}}'' <> ''1''
                      )
                  )
              )
        )
    )
)
    OR [FormResponseID] IN (
    SELECT [mp].[ID]
    FROM [__mj_BizAppsForms].[FormResponse] AS [mp]
    WHERE [mp].[FormID] IN (
        SELECT [rag].[RecordUUID]
        FROM [__mj].[RecordAccessGrant] AS [rag]
        INNER JOIN [__mj].[vwUserEffectivePrincipals] AS [uep]
            ON [uep].[PrincipalType] = [rag].[PrincipalType]
           AND [uep].[PrincipalID] = [rag].[PrincipalID]
        WHERE [rag].[EntityID] = ''C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8''
          AND [rag].[RecordUUID] IS NOT NULL
          AND [uep].[UserID] = ''{{UserID}}''
          AND [rag].[CanRead] = 1
          AND [uep].[MaxVisibilityTier] <= [rag].[MaxVisibilityTier]
          AND ([rag].[InheritUpHierarchy] = 1 OR [uep].[ViaHierarchy] = 0)
          AND ([rag].[ExpiresAt] IS NULL OR [rag].[ExpiresAt] > GETUTCDATE())
    )
       OR [mp].[FormID] IN (
        SELECT [rag_b].[RecordUUID]
        FROM [__mj].[RecordAccessGrant] AS [rag_b]
        WHERE [rag_b].[EntityID] = ''C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8''
          AND [rag_b].[RecordUUID] IS NOT NULL
          AND [rag_b].[CanRead] = 1
          AND ([rag_b].[ExpiresAt] IS NULL OR [rag_b].[ExpiresAt] > GETUTCDATE())
          AND (
              [rag_b].[PrincipalType] = N''Public''
              OR (
                  [rag_b].[PrincipalType] = N''Everyone''
                  AND EXISTS (
                      SELECT 1 FROM [__mj].[User] AS [eu]
                      WHERE [eu].[ID] = ''{{UserID}}''
                        AND [eu].[ID] <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''
                        AND ''{{IsAnonymous}}'' <> ''1''
                  )
              )
          )
    )
)
)', '{"FilterText":{"postgresql":"(\n(\n    \"ID\" IN (\n        SELECT rag.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag\n        INNER JOIN \"__mj\".\"vwUserEffectivePrincipals\" AS uep\n            ON uep.\"PrincipalType\" = rag.\"PrincipalType\"\n           AND uep.\"PrincipalID\" = rag.\"PrincipalID\"\n        WHERE rag.\"EntityID\" = ''DC399B21-517E-4E71-9571-037AB9E2641E''\n          AND rag.\"RecordUUID\" IS NOT NULL\n          AND uep.\"UserID\" = ''{{UserID}}''\n          AND rag.\"CanRead\" = TRUE\n          AND uep.\"MaxVisibilityTier\" <= rag.\"MaxVisibilityTier\"\n          AND (rag.\"InheritUpHierarchy\" = TRUE OR uep.\"ViaHierarchy\" = FALSE)\n          AND (rag.\"ExpiresAt\" IS NULL OR rag.\"ExpiresAt\" > NOW())\n    )\n    OR     \"ID\" IN (\n        SELECT rag_b.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag_b\n        WHERE rag_b.\"EntityID\" = ''DC399B21-517E-4E71-9571-037AB9E2641E''\n          AND rag_b.\"RecordUUID\" IS NOT NULL\n          AND rag_b.\"CanRead\" = TRUE\n          AND (rag_b.\"ExpiresAt\" IS NULL OR rag_b.\"ExpiresAt\" > NOW())\n          AND (\n              rag_b.\"PrincipalType\" = ''Public''\n              OR (\n                  rag_b.\"PrincipalType\" = ''Everyone''\n                  AND EXISTS (\n                      SELECT 1\n                      FROM \"__mj\".\"User\" AS eu\n                      WHERE eu.\"ID\" = ''{{UserID}}''\n                        AND eu.\"ID\" <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''\n                        AND ''{{IsAnonymous}}'' <> ''1''\n                  )\n              )\n          )\n    )\n    OR     (\n        \"FormResponseID\" IS NOT NULL\n        AND     \"FormResponseID\" IN (\n            SELECT rag.\"RecordUUID\"\n            FROM \"__mj\".\"RecordAccessGrant\" AS rag\n            INNER JOIN \"__mj\".\"vwUserEffectivePrincipals\" AS uep\n                ON uep.\"PrincipalType\" = rag.\"PrincipalType\"\n               AND uep.\"PrincipalID\" = rag.\"PrincipalID\"\n            WHERE rag.\"EntityID\" = ''63600739-7165-4BDC-B7D7-19A1B1951DFA''\n              AND rag.\"RecordUUID\" IS NOT NULL\n              AND uep.\"UserID\" = ''{{UserID}}''\n              AND rag.\"CanRead\" = TRUE\n              AND uep.\"MaxVisibilityTier\" <= rag.\"MaxVisibilityTier\"\n              AND (rag.\"InheritUpHierarchy\" = TRUE OR uep.\"ViaHierarchy\" = FALSE)\n              AND (rag.\"ExpiresAt\" IS NULL OR rag.\"ExpiresAt\" > NOW())\n        )\n    )\n    OR     (\n        \"FormResponseID\" IS NOT NULL\n        AND     \"FormResponseID\" IN (\n            SELECT rag_b.\"RecordUUID\"\n            FROM \"__mj\".\"RecordAccessGrant\" AS rag_b\n            WHERE rag_b.\"EntityID\" = ''63600739-7165-4BDC-B7D7-19A1B1951DFA''\n              AND rag_b.\"RecordUUID\" IS NOT NULL\n              AND rag_b.\"CanRead\" = TRUE\n              AND (rag_b.\"ExpiresAt\" IS NULL OR rag_b.\"ExpiresAt\" > NOW())\n              AND (\n                  rag_b.\"PrincipalType\" = ''Public''\n                  OR (\n                      rag_b.\"PrincipalType\" = ''Everyone''\n                      AND EXISTS (\n                          SELECT 1\n                          FROM \"__mj\".\"User\" AS eu\n                          WHERE eu.\"ID\" = ''{{UserID}}''\n                            AND eu.\"ID\" <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''\n                            AND ''{{IsAnonymous}}'' <> ''1''\n                      )\n                  )\n              )\n        )\n    )\n)\n    OR \"FormResponseID\" IN (\n    SELECT mp.\"ID\"\n    FROM \"${flyway:defaultSchema}\".\"FormResponse\" AS mp\n    WHERE mp.\"FormID\" IN (\n        SELECT rag.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag\n        INNER JOIN \"__mj\".\"vwUserEffectivePrincipals\" AS uep\n            ON uep.\"PrincipalType\" = rag.\"PrincipalType\"\n           AND uep.\"PrincipalID\" = rag.\"PrincipalID\"\n        WHERE rag.\"EntityID\" = ''C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8''\n          AND rag.\"RecordUUID\" IS NOT NULL\n          AND uep.\"UserID\" = ''{{UserID}}''\n          AND rag.\"CanRead\" = TRUE\n          AND uep.\"MaxVisibilityTier\" <= rag.\"MaxVisibilityTier\"\n          AND (rag.\"InheritUpHierarchy\" = TRUE OR uep.\"ViaHierarchy\" = FALSE)\n          AND (rag.\"ExpiresAt\" IS NULL OR rag.\"ExpiresAt\" > NOW())\n    )\n       OR mp.\"FormID\" IN (\n        SELECT rag_b.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag_b\n        WHERE rag_b.\"EntityID\" = ''C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8''\n          AND rag_b.\"RecordUUID\" IS NOT NULL\n          AND rag_b.\"CanRead\" = TRUE\n          AND (rag_b.\"ExpiresAt\" IS NULL OR rag_b.\"ExpiresAt\" > NOW())\n          AND (\n              rag_b.\"PrincipalType\" = ''Public''\n              OR (\n                  rag_b.\"PrincipalType\" = ''Everyone''\n                  AND EXISTS (\n                      SELECT 1 FROM \"__mj\".\"User\" AS eu\n                      WHERE eu.\"ID\" = ''{{UserID}}''\n                        AND eu.\"ID\" <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''\n                        AND ''{{IsAnonymous}}'' <> ''1''\n                  )\n              )\n          )\n    )\n)\n)"},"_meta":{"translatedBy":"generator","sourceDialect":"sqlserver","verified":true}}');
    END IF;
END $mj_flt$;

DO $mj_flt$
BEGIN
    IF EXISTS (SELECT 1 FROM ${mjSchema}."RowLevelSecurityFilter" WHERE "ID" = '08C728E3-0CAC-4F93-9BF8-329C1037C173'::uuid OR "Name" = 'UI: Accessible Form Entity Bindings') THEN
        UPDATE ${mjSchema}."RowLevelSecurityFilter"
        SET "Name" = 'UI: Accessible Form Entity Bindings',
            "Description" = 'Native RecordAccessGrant read access for MJ_BizApps_Forms: Form Entity Bindings.',
            "FilterText" = '(
    [ID] IN (
        SELECT [rag].[RecordUUID]
        FROM [__mj].[RecordAccessGrant] AS [rag]
        INNER JOIN [__mj].[vwUserEffectivePrincipals] AS [uep]
            ON [uep].[PrincipalType] = [rag].[PrincipalType]
           AND [uep].[PrincipalID] = [rag].[PrincipalID]
        WHERE [rag].[EntityID] = ''C7F71A7D-FA84-45E8-BDE3-FE1CCC46A778''
          AND [rag].[RecordUUID] IS NOT NULL
          AND [uep].[UserID] = ''{{UserID}}''
          AND [rag].[CanRead] = 1
          AND [uep].[MaxVisibilityTier] <= [rag].[MaxVisibilityTier]
          AND ([rag].[InheritUpHierarchy] = 1 OR [uep].[ViaHierarchy] = 0)
          AND ([rag].[ExpiresAt] IS NULL OR [rag].[ExpiresAt] > GETUTCDATE())
    )
    OR     [ID] IN (
        SELECT [rag_b].[RecordUUID]
        FROM [__mj].[RecordAccessGrant] AS [rag_b]
        WHERE [rag_b].[EntityID] = ''C7F71A7D-FA84-45E8-BDE3-FE1CCC46A778''
          AND [rag_b].[RecordUUID] IS NOT NULL
          AND [rag_b].[CanRead] = 1
          AND ([rag_b].[ExpiresAt] IS NULL OR [rag_b].[ExpiresAt] > GETUTCDATE())
          AND (
              [rag_b].[PrincipalType] = N''Public''
              OR (
                  [rag_b].[PrincipalType] = N''Everyone''
                  AND EXISTS (
                      SELECT 1
                      FROM [__mj].[User] AS [eu]
                      WHERE [eu].[ID] = ''{{UserID}}''
                        AND [eu].[ID] <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''
                        AND ''{{IsAnonymous}}'' <> ''1''
                  )
              )
          )
    )
    OR     (
        [FormID] IS NOT NULL
        AND     [FormID] IN (
            SELECT [rag].[RecordUUID]
            FROM [__mj].[RecordAccessGrant] AS [rag]
            INNER JOIN [__mj].[vwUserEffectivePrincipals] AS [uep]
                ON [uep].[PrincipalType] = [rag].[PrincipalType]
               AND [uep].[PrincipalID] = [rag].[PrincipalID]
            WHERE [rag].[EntityID] = ''C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8''
              AND [rag].[RecordUUID] IS NOT NULL
              AND [uep].[UserID] = ''{{UserID}}''
              AND [rag].[CanRead] = 1
              AND [uep].[MaxVisibilityTier] <= [rag].[MaxVisibilityTier]
              AND ([rag].[InheritUpHierarchy] = 1 OR [uep].[ViaHierarchy] = 0)
              AND ([rag].[ExpiresAt] IS NULL OR [rag].[ExpiresAt] > GETUTCDATE())
        )
    )
    OR     (
        [FormID] IS NOT NULL
        AND     [FormID] IN (
            SELECT [rag_b].[RecordUUID]
            FROM [__mj].[RecordAccessGrant] AS [rag_b]
            WHERE [rag_b].[EntityID] = ''C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8''
              AND [rag_b].[RecordUUID] IS NOT NULL
              AND [rag_b].[CanRead] = 1
              AND ([rag_b].[ExpiresAt] IS NULL OR [rag_b].[ExpiresAt] > GETUTCDATE())
              AND (
                  [rag_b].[PrincipalType] = N''Public''
                  OR (
                      [rag_b].[PrincipalType] = N''Everyone''
                      AND EXISTS (
                          SELECT 1
                          FROM [__mj].[User] AS [eu]
                          WHERE [eu].[ID] = ''{{UserID}}''
                            AND [eu].[ID] <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''
                            AND ''{{IsAnonymous}}'' <> ''1''
                      )
                  )
              )
        )
    )
)',
            "PlatformVariants" = '{"FilterText":{"postgresql":"(\n    \"ID\" IN (\n        SELECT rag.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag\n        INNER JOIN \"__mj\".\"vwUserEffectivePrincipals\" AS uep\n            ON uep.\"PrincipalType\" = rag.\"PrincipalType\"\n           AND uep.\"PrincipalID\" = rag.\"PrincipalID\"\n        WHERE rag.\"EntityID\" = ''C7F71A7D-FA84-45E8-BDE3-FE1CCC46A778''\n          AND rag.\"RecordUUID\" IS NOT NULL\n          AND uep.\"UserID\" = ''{{UserID}}''\n          AND rag.\"CanRead\" = TRUE\n          AND uep.\"MaxVisibilityTier\" <= rag.\"MaxVisibilityTier\"\n          AND (rag.\"InheritUpHierarchy\" = TRUE OR uep.\"ViaHierarchy\" = FALSE)\n          AND (rag.\"ExpiresAt\" IS NULL OR rag.\"ExpiresAt\" > NOW())\n    )\n    OR     \"ID\" IN (\n        SELECT rag_b.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag_b\n        WHERE rag_b.\"EntityID\" = ''C7F71A7D-FA84-45E8-BDE3-FE1CCC46A778''\n          AND rag_b.\"RecordUUID\" IS NOT NULL\n          AND rag_b.\"CanRead\" = TRUE\n          AND (rag_b.\"ExpiresAt\" IS NULL OR rag_b.\"ExpiresAt\" > NOW())\n          AND (\n              rag_b.\"PrincipalType\" = ''Public''\n              OR (\n                  rag_b.\"PrincipalType\" = ''Everyone''\n                  AND EXISTS (\n                      SELECT 1\n                      FROM \"__mj\".\"User\" AS eu\n                      WHERE eu.\"ID\" = ''{{UserID}}''\n                        AND eu.\"ID\" <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''\n                        AND ''{{IsAnonymous}}'' <> ''1''\n                  )\n              )\n          )\n    )\n    OR     (\n        \"FormID\" IS NOT NULL\n        AND     \"FormID\" IN (\n            SELECT rag.\"RecordUUID\"\n            FROM \"__mj\".\"RecordAccessGrant\" AS rag\n            INNER JOIN \"__mj\".\"vwUserEffectivePrincipals\" AS uep\n                ON uep.\"PrincipalType\" = rag.\"PrincipalType\"\n               AND uep.\"PrincipalID\" = rag.\"PrincipalID\"\n            WHERE rag.\"EntityID\" = ''C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8''\n              AND rag.\"RecordUUID\" IS NOT NULL\n              AND uep.\"UserID\" = ''{{UserID}}''\n              AND rag.\"CanRead\" = TRUE\n              AND uep.\"MaxVisibilityTier\" <= rag.\"MaxVisibilityTier\"\n              AND (rag.\"InheritUpHierarchy\" = TRUE OR uep.\"ViaHierarchy\" = FALSE)\n              AND (rag.\"ExpiresAt\" IS NULL OR rag.\"ExpiresAt\" > NOW())\n        )\n    )\n    OR     (\n        \"FormID\" IS NOT NULL\n        AND     \"FormID\" IN (\n            SELECT rag_b.\"RecordUUID\"\n            FROM \"__mj\".\"RecordAccessGrant\" AS rag_b\n            WHERE rag_b.\"EntityID\" = ''C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8''\n              AND rag_b.\"RecordUUID\" IS NOT NULL\n              AND rag_b.\"CanRead\" = TRUE\n              AND (rag_b.\"ExpiresAt\" IS NULL OR rag_b.\"ExpiresAt\" > NOW())\n              AND (\n                  rag_b.\"PrincipalType\" = ''Public''\n                  OR (\n                      rag_b.\"PrincipalType\" = ''Everyone''\n                      AND EXISTS (\n                          SELECT 1\n                          FROM \"__mj\".\"User\" AS eu\n                          WHERE eu.\"ID\" = ''{{UserID}}''\n                            AND eu.\"ID\" <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''\n                            AND ''{{IsAnonymous}}'' <> ''1''\n                      )\n                  )\n              )\n        )\n    )\n)"},"_meta":{"translatedBy":"generator","sourceDialect":"sqlserver","verified":true}}'
        WHERE "ID" = '08C728E3-0CAC-4F93-9BF8-329C1037C173'::uuid OR "Name" = 'UI: Accessible Form Entity Bindings';
    ELSE
        INSERT INTO ${mjSchema}."RowLevelSecurityFilter" ("ID", "Name", "Description", "FilterText", "PlatformVariants")
        VALUES ('08C728E3-0CAC-4F93-9BF8-329C1037C173'::uuid, 'UI: Accessible Form Entity Bindings', 'Native RecordAccessGrant read access for MJ_BizApps_Forms: Form Entity Bindings.', '(
    [ID] IN (
        SELECT [rag].[RecordUUID]
        FROM [__mj].[RecordAccessGrant] AS [rag]
        INNER JOIN [__mj].[vwUserEffectivePrincipals] AS [uep]
            ON [uep].[PrincipalType] = [rag].[PrincipalType]
           AND [uep].[PrincipalID] = [rag].[PrincipalID]
        WHERE [rag].[EntityID] = ''C7F71A7D-FA84-45E8-BDE3-FE1CCC46A778''
          AND [rag].[RecordUUID] IS NOT NULL
          AND [uep].[UserID] = ''{{UserID}}''
          AND [rag].[CanRead] = 1
          AND [uep].[MaxVisibilityTier] <= [rag].[MaxVisibilityTier]
          AND ([rag].[InheritUpHierarchy] = 1 OR [uep].[ViaHierarchy] = 0)
          AND ([rag].[ExpiresAt] IS NULL OR [rag].[ExpiresAt] > GETUTCDATE())
    )
    OR     [ID] IN (
        SELECT [rag_b].[RecordUUID]
        FROM [__mj].[RecordAccessGrant] AS [rag_b]
        WHERE [rag_b].[EntityID] = ''C7F71A7D-FA84-45E8-BDE3-FE1CCC46A778''
          AND [rag_b].[RecordUUID] IS NOT NULL
          AND [rag_b].[CanRead] = 1
          AND ([rag_b].[ExpiresAt] IS NULL OR [rag_b].[ExpiresAt] > GETUTCDATE())
          AND (
              [rag_b].[PrincipalType] = N''Public''
              OR (
                  [rag_b].[PrincipalType] = N''Everyone''
                  AND EXISTS (
                      SELECT 1
                      FROM [__mj].[User] AS [eu]
                      WHERE [eu].[ID] = ''{{UserID}}''
                        AND [eu].[ID] <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''
                        AND ''{{IsAnonymous}}'' <> ''1''
                  )
              )
          )
    )
    OR     (
        [FormID] IS NOT NULL
        AND     [FormID] IN (
            SELECT [rag].[RecordUUID]
            FROM [__mj].[RecordAccessGrant] AS [rag]
            INNER JOIN [__mj].[vwUserEffectivePrincipals] AS [uep]
                ON [uep].[PrincipalType] = [rag].[PrincipalType]
               AND [uep].[PrincipalID] = [rag].[PrincipalID]
            WHERE [rag].[EntityID] = ''C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8''
              AND [rag].[RecordUUID] IS NOT NULL
              AND [uep].[UserID] = ''{{UserID}}''
              AND [rag].[CanRead] = 1
              AND [uep].[MaxVisibilityTier] <= [rag].[MaxVisibilityTier]
              AND ([rag].[InheritUpHierarchy] = 1 OR [uep].[ViaHierarchy] = 0)
              AND ([rag].[ExpiresAt] IS NULL OR [rag].[ExpiresAt] > GETUTCDATE())
        )
    )
    OR     (
        [FormID] IS NOT NULL
        AND     [FormID] IN (
            SELECT [rag_b].[RecordUUID]
            FROM [__mj].[RecordAccessGrant] AS [rag_b]
            WHERE [rag_b].[EntityID] = ''C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8''
              AND [rag_b].[RecordUUID] IS NOT NULL
              AND [rag_b].[CanRead] = 1
              AND ([rag_b].[ExpiresAt] IS NULL OR [rag_b].[ExpiresAt] > GETUTCDATE())
              AND (
                  [rag_b].[PrincipalType] = N''Public''
                  OR (
                      [rag_b].[PrincipalType] = N''Everyone''
                      AND EXISTS (
                          SELECT 1
                          FROM [__mj].[User] AS [eu]
                          WHERE [eu].[ID] = ''{{UserID}}''
                            AND [eu].[ID] <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''
                            AND ''{{IsAnonymous}}'' <> ''1''
                      )
                  )
              )
        )
    )
)', '{"FilterText":{"postgresql":"(\n    \"ID\" IN (\n        SELECT rag.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag\n        INNER JOIN \"__mj\".\"vwUserEffectivePrincipals\" AS uep\n            ON uep.\"PrincipalType\" = rag.\"PrincipalType\"\n           AND uep.\"PrincipalID\" = rag.\"PrincipalID\"\n        WHERE rag.\"EntityID\" = ''C7F71A7D-FA84-45E8-BDE3-FE1CCC46A778''\n          AND rag.\"RecordUUID\" IS NOT NULL\n          AND uep.\"UserID\" = ''{{UserID}}''\n          AND rag.\"CanRead\" = TRUE\n          AND uep.\"MaxVisibilityTier\" <= rag.\"MaxVisibilityTier\"\n          AND (rag.\"InheritUpHierarchy\" = TRUE OR uep.\"ViaHierarchy\" = FALSE)\n          AND (rag.\"ExpiresAt\" IS NULL OR rag.\"ExpiresAt\" > NOW())\n    )\n    OR     \"ID\" IN (\n        SELECT rag_b.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag_b\n        WHERE rag_b.\"EntityID\" = ''C7F71A7D-FA84-45E8-BDE3-FE1CCC46A778''\n          AND rag_b.\"RecordUUID\" IS NOT NULL\n          AND rag_b.\"CanRead\" = TRUE\n          AND (rag_b.\"ExpiresAt\" IS NULL OR rag_b.\"ExpiresAt\" > NOW())\n          AND (\n              rag_b.\"PrincipalType\" = ''Public''\n              OR (\n                  rag_b.\"PrincipalType\" = ''Everyone''\n                  AND EXISTS (\n                      SELECT 1\n                      FROM \"__mj\".\"User\" AS eu\n                      WHERE eu.\"ID\" = ''{{UserID}}''\n                        AND eu.\"ID\" <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''\n                        AND ''{{IsAnonymous}}'' <> ''1''\n                  )\n              )\n          )\n    )\n    OR     (\n        \"FormID\" IS NOT NULL\n        AND     \"FormID\" IN (\n            SELECT rag.\"RecordUUID\"\n            FROM \"__mj\".\"RecordAccessGrant\" AS rag\n            INNER JOIN \"__mj\".\"vwUserEffectivePrincipals\" AS uep\n                ON uep.\"PrincipalType\" = rag.\"PrincipalType\"\n               AND uep.\"PrincipalID\" = rag.\"PrincipalID\"\n            WHERE rag.\"EntityID\" = ''C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8''\n              AND rag.\"RecordUUID\" IS NOT NULL\n              AND uep.\"UserID\" = ''{{UserID}}''\n              AND rag.\"CanRead\" = TRUE\n              AND uep.\"MaxVisibilityTier\" <= rag.\"MaxVisibilityTier\"\n              AND (rag.\"InheritUpHierarchy\" = TRUE OR uep.\"ViaHierarchy\" = FALSE)\n              AND (rag.\"ExpiresAt\" IS NULL OR rag.\"ExpiresAt\" > NOW())\n        )\n    )\n    OR     (\n        \"FormID\" IS NOT NULL\n        AND     \"FormID\" IN (\n            SELECT rag_b.\"RecordUUID\"\n            FROM \"__mj\".\"RecordAccessGrant\" AS rag_b\n            WHERE rag_b.\"EntityID\" = ''C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8''\n              AND rag_b.\"RecordUUID\" IS NOT NULL\n              AND rag_b.\"CanRead\" = TRUE\n              AND (rag_b.\"ExpiresAt\" IS NULL OR rag_b.\"ExpiresAt\" > NOW())\n              AND (\n                  rag_b.\"PrincipalType\" = ''Public''\n                  OR (\n                      rag_b.\"PrincipalType\" = ''Everyone''\n                      AND EXISTS (\n                          SELECT 1\n                          FROM \"__mj\".\"User\" AS eu\n                          WHERE eu.\"ID\" = ''{{UserID}}''\n                            AND eu.\"ID\" <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''\n                            AND ''{{IsAnonymous}}'' <> ''1''\n                      )\n                  )\n              )\n        )\n    )\n)"},"_meta":{"translatedBy":"generator","sourceDialect":"sqlserver","verified":true}}');
    END IF;
END $mj_flt$;

DO $mj_flt$
BEGIN
    IF EXISTS (SELECT 1 FROM ${mjSchema}."RowLevelSecurityFilter" WHERE "ID" = '0FF3CC13-67D8-4764-ADC2-A95E0A77F701'::uuid OR "Name" = 'UI: Accessible Form Entity Binding Records') THEN
        UPDATE ${mjSchema}."RowLevelSecurityFilter"
        SET "Name" = 'UI: Accessible Form Entity Binding Records',
            "Description" = 'Native RecordAccessGrant read access for MJ_BizApps_Forms: Form Entity Binding Records.',
            "FilterText" = '(
(
(
    [ID] IN (
        SELECT [rag].[RecordUUID]
        FROM [__mj].[RecordAccessGrant] AS [rag]
        INNER JOIN [__mj].[vwUserEffectivePrincipals] AS [uep]
            ON [uep].[PrincipalType] = [rag].[PrincipalType]
           AND [uep].[PrincipalID] = [rag].[PrincipalID]
        WHERE [rag].[EntityID] = ''ED974050-6DA2-40DA-813B-38927002246B''
          AND [rag].[RecordUUID] IS NOT NULL
          AND [uep].[UserID] = ''{{UserID}}''
          AND [rag].[CanRead] = 1
          AND [uep].[MaxVisibilityTier] <= [rag].[MaxVisibilityTier]
          AND ([rag].[InheritUpHierarchy] = 1 OR [uep].[ViaHierarchy] = 0)
          AND ([rag].[ExpiresAt] IS NULL OR [rag].[ExpiresAt] > GETUTCDATE())
    )
    OR     [ID] IN (
        SELECT [rag_b].[RecordUUID]
        FROM [__mj].[RecordAccessGrant] AS [rag_b]
        WHERE [rag_b].[EntityID] = ''ED974050-6DA2-40DA-813B-38927002246B''
          AND [rag_b].[RecordUUID] IS NOT NULL
          AND [rag_b].[CanRead] = 1
          AND ([rag_b].[ExpiresAt] IS NULL OR [rag_b].[ExpiresAt] > GETUTCDATE())
          AND (
              [rag_b].[PrincipalType] = N''Public''
              OR (
                  [rag_b].[PrincipalType] = N''Everyone''
                  AND EXISTS (
                      SELECT 1
                      FROM [__mj].[User] AS [eu]
                      WHERE [eu].[ID] = ''{{UserID}}''
                        AND [eu].[ID] <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''
                        AND ''{{IsAnonymous}}'' <> ''1''
                  )
              )
          )
    )
    OR     (
        [FormResponseID] IS NOT NULL
        AND     [FormResponseID] IN (
            SELECT [rag].[RecordUUID]
            FROM [__mj].[RecordAccessGrant] AS [rag]
            INNER JOIN [__mj].[vwUserEffectivePrincipals] AS [uep]
                ON [uep].[PrincipalType] = [rag].[PrincipalType]
               AND [uep].[PrincipalID] = [rag].[PrincipalID]
            WHERE [rag].[EntityID] = ''63600739-7165-4BDC-B7D7-19A1B1951DFA''
              AND [rag].[RecordUUID] IS NOT NULL
              AND [uep].[UserID] = ''{{UserID}}''
              AND [rag].[CanRead] = 1
              AND [uep].[MaxVisibilityTier] <= [rag].[MaxVisibilityTier]
              AND ([rag].[InheritUpHierarchy] = 1 OR [uep].[ViaHierarchy] = 0)
              AND ([rag].[ExpiresAt] IS NULL OR [rag].[ExpiresAt] > GETUTCDATE())
        )
    )
    OR     (
        [FormResponseID] IS NOT NULL
        AND     [FormResponseID] IN (
            SELECT [rag_b].[RecordUUID]
            FROM [__mj].[RecordAccessGrant] AS [rag_b]
            WHERE [rag_b].[EntityID] = ''63600739-7165-4BDC-B7D7-19A1B1951DFA''
              AND [rag_b].[RecordUUID] IS NOT NULL
              AND [rag_b].[CanRead] = 1
              AND ([rag_b].[ExpiresAt] IS NULL OR [rag_b].[ExpiresAt] > GETUTCDATE())
              AND (
                  [rag_b].[PrincipalType] = N''Public''
                  OR (
                      [rag_b].[PrincipalType] = N''Everyone''
                      AND EXISTS (
                          SELECT 1
                          FROM [__mj].[User] AS [eu]
                          WHERE [eu].[ID] = ''{{UserID}}''
                            AND [eu].[ID] <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''
                            AND ''{{IsAnonymous}}'' <> ''1''
                      )
                  )
              )
        )
    )
)
    OR [FormResponseID] IN (
    SELECT [mp].[ID]
    FROM [__mj_BizAppsForms].[FormResponse] AS [mp]
    WHERE [mp].[FormID] IN (
        SELECT [rag].[RecordUUID]
        FROM [__mj].[RecordAccessGrant] AS [rag]
        INNER JOIN [__mj].[vwUserEffectivePrincipals] AS [uep]
            ON [uep].[PrincipalType] = [rag].[PrincipalType]
           AND [uep].[PrincipalID] = [rag].[PrincipalID]
        WHERE [rag].[EntityID] = ''C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8''
          AND [rag].[RecordUUID] IS NOT NULL
          AND [uep].[UserID] = ''{{UserID}}''
          AND [rag].[CanRead] = 1
          AND [uep].[MaxVisibilityTier] <= [rag].[MaxVisibilityTier]
          AND ([rag].[InheritUpHierarchy] = 1 OR [uep].[ViaHierarchy] = 0)
          AND ([rag].[ExpiresAt] IS NULL OR [rag].[ExpiresAt] > GETUTCDATE())
    )
       OR [mp].[FormID] IN (
        SELECT [rag_b].[RecordUUID]
        FROM [__mj].[RecordAccessGrant] AS [rag_b]
        WHERE [rag_b].[EntityID] = ''C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8''
          AND [rag_b].[RecordUUID] IS NOT NULL
          AND [rag_b].[CanRead] = 1
          AND ([rag_b].[ExpiresAt] IS NULL OR [rag_b].[ExpiresAt] > GETUTCDATE())
          AND (
              [rag_b].[PrincipalType] = N''Public''
              OR (
                  [rag_b].[PrincipalType] = N''Everyone''
                  AND EXISTS (
                      SELECT 1 FROM [__mj].[User] AS [eu]
                      WHERE [eu].[ID] = ''{{UserID}}''
                        AND [eu].[ID] <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''
                        AND ''{{IsAnonymous}}'' <> ''1''
                  )
              )
          )
    )
)
)
    OR (
    [ID] IN (
        SELECT [rag].[RecordUUID]
        FROM [__mj].[RecordAccessGrant] AS [rag]
        INNER JOIN [__mj].[vwUserEffectivePrincipals] AS [uep]
            ON [uep].[PrincipalType] = [rag].[PrincipalType]
           AND [uep].[PrincipalID] = [rag].[PrincipalID]
        WHERE [rag].[EntityID] = ''ED974050-6DA2-40DA-813B-38927002246B''
          AND [rag].[RecordUUID] IS NOT NULL
          AND [uep].[UserID] = ''{{UserID}}''
          AND [rag].[CanRead] = 1
          AND [uep].[MaxVisibilityTier] <= [rag].[MaxVisibilityTier]
          AND ([rag].[InheritUpHierarchy] = 1 OR [uep].[ViaHierarchy] = 0)
          AND ([rag].[ExpiresAt] IS NULL OR [rag].[ExpiresAt] > GETUTCDATE())
    )
    OR     [ID] IN (
        SELECT [rag_b].[RecordUUID]
        FROM [__mj].[RecordAccessGrant] AS [rag_b]
        WHERE [rag_b].[EntityID] = ''ED974050-6DA2-40DA-813B-38927002246B''
          AND [rag_b].[RecordUUID] IS NOT NULL
          AND [rag_b].[CanRead] = 1
          AND ([rag_b].[ExpiresAt] IS NULL OR [rag_b].[ExpiresAt] > GETUTCDATE())
          AND (
              [rag_b].[PrincipalType] = N''Public''
              OR (
                  [rag_b].[PrincipalType] = N''Everyone''
                  AND EXISTS (
                      SELECT 1
                      FROM [__mj].[User] AS [eu]
                      WHERE [eu].[ID] = ''{{UserID}}''
                        AND [eu].[ID] <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''
                        AND ''{{IsAnonymous}}'' <> ''1''
                  )
              )
          )
    )
    OR     (
        [FormEntityBindingRecord].[TargetEntityID] IS NOT NULL
        AND EXISTS (
            SELECT 1
            FROM [__mj].[Entity] AS [te]
            WHERE [te].[ID] = [FormEntityBindingRecord].[TargetEntityID]
              AND (
                  (
                      [te].[RecordAccessModel] = N''RecordGrant''
                      AND (
                          EXISTS (
                              SELECT 1
                              FROM [__mj].[RecordAccessGrant] AS [rag]
                              INNER JOIN [__mj].[vwUserEffectivePrincipals] AS [uep]
                                  ON [uep].[PrincipalType] = [rag].[PrincipalType]
                                 AND [uep].[PrincipalID] = [rag].[PrincipalID]
                              WHERE [rag].[EntityID] = [te].[ID]
                                AND (
                                    ([FormEntityBindingRecord].[TargetRecordUUID] IS NOT NULL AND [rag].[RecordUUID] = [FormEntityBindingRecord].[TargetRecordUUID])
                                    OR ([FormEntityBindingRecord].[TargetRecordUUID] IS NULL AND [rag].[RecordKey] = (CASE WHEN LEN(TRIM(N'' '' + NCHAR(9) + NCHAR(10) + NCHAR(11) + NCHAR(12) + NCHAR(13) + NCHAR(160) FROM CONVERT(NVARCHAR(MAX), [FormEntityBindingRecord].[TargetRecordID]))) = 39 AND UPPER(LEFT(TRIM(N'' '' + NCHAR(9) + NCHAR(10) + NCHAR(11) + NCHAR(12) + NCHAR(13) + NCHAR(160) FROM CONVERT(NVARCHAR(MAX), [FormEntityBindingRecord].[TargetRecordID])), 3)) = N''ID|'' AND TRY_CONVERT(UNIQUEIDENTIFIER, SUBSTRING(TRIM(N'' '' + NCHAR(9) + NCHAR(10) + NCHAR(11) + NCHAR(12) + NCHAR(13) + NCHAR(160) FROM CONVERT(NVARCHAR(MAX), [FormEntityBindingRecord].[TargetRecordID])), 4, 36)) IS NOT NULL THEN LOWER(CONVERT(NVARCHAR(36), TRY_CONVERT(UNIQUEIDENTIFIER, SUBSTRING(TRIM(N'' '' + NCHAR(9) + NCHAR(10) + NCHAR(11) + NCHAR(12) + NCHAR(13) + NCHAR(160) FROM CONVERT(NVARCHAR(MAX), [FormEntityBindingRecord].[TargetRecordID])), 4, 36)))) WHEN DATALENGTH(LOWER(TRIM(N'' '' + NCHAR(9) + NCHAR(10) + NCHAR(11) + NCHAR(12) + NCHAR(13) + NCHAR(160) FROM CONVERT(NVARCHAR(MAX), [FormEntityBindingRecord].[TargetRecordID])))) <= 350 THEN CONVERT(NVARCHAR(350), LOWER(TRIM(N'' '' + NCHAR(9) + NCHAR(10) + NCHAR(11) + NCHAR(12) + NCHAR(13) + NCHAR(160) FROM CONVERT(NVARCHAR(MAX), [FormEntityBindingRecord].[TargetRecordID])))) WHEN LEN(LOWER(TRIM(N'' '' + NCHAR(9) + NCHAR(10) + NCHAR(11) + NCHAR(12) + NCHAR(13) + NCHAR(160) FROM CONVERT(NVARCHAR(MAX), [FormEntityBindingRecord].[TargetRecordID])))) > 350 AND PATINDEX(N''%['' + NCHAR(128) + N''-'' + NCHAR(65535) + N'']%'', LOWER(TRIM(N'' '' + NCHAR(9) + NCHAR(10) + NCHAR(11) + NCHAR(12) + NCHAR(13) + NCHAR(160) FROM CONVERT(NVARCHAR(MAX), [FormEntityBindingRecord].[TargetRecordID]))) COLLATE Latin1_General_100_BIN2) = 0 THEN CONVERT(NVARCHAR(350), N''sha256:'' + LOWER(CONVERT(NVARCHAR(64), HASHBYTES(''SHA2_256'', CONVERT(VARCHAR(MAX), LOWER(TRIM(N'' '' + NCHAR(9) + NCHAR(10) + NCHAR(11) + NCHAR(12) + NCHAR(13) + NCHAR(160) FROM CONVERT(NVARCHAR(MAX), [FormEntityBindingRecord].[TargetRecordID]))))), 2))) ELSE CONVERT(NVARCHAR(350), LOWER(TRIM(N'' '' + NCHAR(9) + NCHAR(10) + NCHAR(11) + NCHAR(12) + NCHAR(13) + NCHAR(160) FROM CONVERT(NVARCHAR(MAX), [FormEntityBindingRecord].[TargetRecordID])))) END))
                                )
                                AND [rag].[PropagatesToLinked] = 1
                                AND [rag].[CanRead] = 1
                                AND [uep].[UserID] = ''{{UserID}}''
                                AND [uep].[MaxVisibilityTier] <= [rag].[MaxVisibilityTier]
                                AND ([rag].[InheritUpHierarchy] = 1 OR [uep].[ViaHierarchy] = 0)
                                AND ([rag].[ExpiresAt] IS NULL OR [rag].[ExpiresAt] > GETUTCDATE())
                          )
                          OR (
                              [te].[HasContainmentClosure] = 1
                              AND [FormEntityBindingRecord].[TargetRecordUUID] IS NOT NULL
                              AND EXISTS (
                                  SELECT 1
                                  FROM [__mj].[RecordHierarchyClosure] AS [rhc_p]
                                  INNER JOIN [__mj].[RecordAccessGrant] AS [rag]
                                      ON [rag].[EntityID] = [rhc_p].[EntityID]
                                     AND [rag].[RecordUUID] = [rhc_p].[AncestorUUID]
                                  INNER JOIN [__mj].[vwUserEffectivePrincipals] AS [uep]
                                      ON [uep].[PrincipalType] = [rag].[PrincipalType]
                                     AND [uep].[PrincipalID] = [rag].[PrincipalID]
                                  WHERE [rhc_p].[EntityID] = [te].[ID]
                                    AND [rhc_p].[InheritanceScope] = N''Containment''
                                    AND [rhc_p].[DescendantUUID] = [FormEntityBindingRecord].[TargetRecordUUID]
                                    AND [rhc_p].[Depth] > 0
                                    AND [rag].[PropagatesToLinked] = 1
                                    AND [rag].[CanRead] = 1
                                    AND [uep].[UserID] = ''{{UserID}}''
                                    AND [uep].[MaxVisibilityTier] <= [rag].[MaxVisibilityTier]
                                    AND ([rag].[InheritUpHierarchy] = 1 OR [uep].[ViaHierarchy] = 0)
                                    AND ([rag].[ExpiresAt] IS NULL OR [rag].[ExpiresAt] > GETUTCDATE())
                              )
                          )
                          OR (
                              [te].[HasContainmentClosure] = 1
                              AND [FormEntityBindingRecord].[TargetRecordUUID] IS NOT NULL
                              AND EXISTS (
                                  SELECT 1
                                  FROM [__mj].[RecordHierarchyClosure] AS [rhc_p]
                                  INNER JOIN [__mj].[RecordAccessGrant] AS [rag_b]
                                      ON [rag_b].[EntityID] = [rhc_p].[EntityID]
                                     AND [rag_b].[RecordUUID] = [rhc_p].[AncestorUUID]
                                  WHERE [rhc_p].[EntityID] = [te].[ID]
                                    AND [rhc_p].[InheritanceScope] = N''Containment''
                                    AND [rhc_p].[DescendantUUID] = [FormEntityBindingRecord].[TargetRecordUUID]
                                    AND [rhc_p].[Depth] > 0
                                    AND [rag_b].[PropagatesToLinked] = 1
                                    AND [rag_b].[CanRead] = 1
                                    AND ([rag_b].[ExpiresAt] IS NULL OR [rag_b].[ExpiresAt] > GETUTCDATE())
                                    AND (
                                        [rag_b].[PrincipalType] = N''Public''
                                        OR (
                                            [rag_b].[PrincipalType] = N''Everyone''
                                            AND EXISTS (
                                                SELECT 1
                                                FROM [__mj].[User] AS [eu]
                                                WHERE [eu].[ID] = ''{{UserID}}''
                                                  AND [eu].[ID] <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''
                                                  AND ''{{IsAnonymous}}'' <> ''1''
                                            )
                                        )
                                    )
                              )
                          )
                          OR EXISTS (
                              SELECT 1
                              FROM [__mj].[RecordAccessGrant] AS [rag_b]
                              WHERE [rag_b].[EntityID] = [te].[ID]
                                AND (
                                    ([FormEntityBindingRecord].[TargetRecordUUID] IS NOT NULL AND [rag_b].[RecordUUID] = [FormEntityBindingRecord].[TargetRecordUUID])
                                    OR ([FormEntityBindingRecord].[TargetRecordUUID] IS NULL AND [rag_b].[RecordKey] = (CASE WHEN LEN(TRIM(N'' '' + NCHAR(9) + NCHAR(10) + NCHAR(11) + NCHAR(12) + NCHAR(13) + NCHAR(160) FROM CONVERT(NVARCHAR(MAX), [FormEntityBindingRecord].[TargetRecordID]))) = 39 AND UPPER(LEFT(TRIM(N'' '' + NCHAR(9) + NCHAR(10) + NCHAR(11) + NCHAR(12) + NCHAR(13) + NCHAR(160) FROM CONVERT(NVARCHAR(MAX), [FormEntityBindingRecord].[TargetRecordID])), 3)) = N''ID|'' AND TRY_CONVERT(UNIQUEIDENTIFIER, SUBSTRING(TRIM(N'' '' + NCHAR(9) + NCHAR(10) + NCHAR(11) + NCHAR(12) + NCHAR(13) + NCHAR(160) FROM CONVERT(NVARCHAR(MAX), [FormEntityBindingRecord].[TargetRecordID])), 4, 36)) IS NOT NULL THEN LOWER(CONVERT(NVARCHAR(36), TRY_CONVERT(UNIQUEIDENTIFIER, SUBSTRING(TRIM(N'' '' + NCHAR(9) + NCHAR(10) + NCHAR(11) + NCHAR(12) + NCHAR(13) + NCHAR(160) FROM CONVERT(NVARCHAR(MAX), [FormEntityBindingRecord].[TargetRecordID])), 4, 36)))) WHEN DATALENGTH(LOWER(TRIM(N'' '' + NCHAR(9) + NCHAR(10) + NCHAR(11) + NCHAR(12) + NCHAR(13) + NCHAR(160) FROM CONVERT(NVARCHAR(MAX), [FormEntityBindingRecord].[TargetRecordID])))) <= 350 THEN CONVERT(NVARCHAR(350), LOWER(TRIM(N'' '' + NCHAR(9) + NCHAR(10) + NCHAR(11) + NCHAR(12) + NCHAR(13) + NCHAR(160) FROM CONVERT(NVARCHAR(MAX), [FormEntityBindingRecord].[TargetRecordID])))) WHEN LEN(LOWER(TRIM(N'' '' + NCHAR(9) + NCHAR(10) + NCHAR(11) + NCHAR(12) + NCHAR(13) + NCHAR(160) FROM CONVERT(NVARCHAR(MAX), [FormEntityBindingRecord].[TargetRecordID])))) > 350 AND PATINDEX(N''%['' + NCHAR(128) + N''-'' + NCHAR(65535) + N'']%'', LOWER(TRIM(N'' '' + NCHAR(9) + NCHAR(10) + NCHAR(11) + NCHAR(12) + NCHAR(13) + NCHAR(160) FROM CONVERT(NVARCHAR(MAX), [FormEntityBindingRecord].[TargetRecordID]))) COLLATE Latin1_General_100_BIN2) = 0 THEN CONVERT(NVARCHAR(350), N''sha256:'' + LOWER(CONVERT(NVARCHAR(64), HASHBYTES(''SHA2_256'', CONVERT(VARCHAR(MAX), LOWER(TRIM(N'' '' + NCHAR(9) + NCHAR(10) + NCHAR(11) + NCHAR(12) + NCHAR(13) + NCHAR(160) FROM CONVERT(NVARCHAR(MAX), [FormEntityBindingRecord].[TargetRecordID]))))), 2))) ELSE CONVERT(NVARCHAR(350), LOWER(TRIM(N'' '' + NCHAR(9) + NCHAR(10) + NCHAR(11) + NCHAR(12) + NCHAR(13) + NCHAR(160) FROM CONVERT(NVARCHAR(MAX), [FormEntityBindingRecord].[TargetRecordID])))) END))
                                )
                                AND [rag_b].[PropagatesToLinked] = 1
                                AND [rag_b].[CanRead] = 1
                                AND ([rag_b].[ExpiresAt] IS NULL OR [rag_b].[ExpiresAt] > GETUTCDATE())
                                AND (
                                    [rag_b].[PrincipalType] = N''Public''
                                    OR (
                                        [rag_b].[PrincipalType] = N''Everyone''
                                        AND EXISTS (
                                            SELECT 1
                                            FROM [__mj].[User] AS [eu]
                                            WHERE [eu].[ID] = ''{{UserID}}''
                                              AND [eu].[ID] <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''
                                              AND ''{{IsAnonymous}}'' <> ''1''
                                        )
                                    )
                                )
                          )
                      )
                  )
                  OR     (
                      [te].[RecordAccessModel] = N''Catalog''
                      AND EXISTS (
                          SELECT 1
                          FROM [__mj].[EntityPermission] AS [ep]
                          INNER JOIN [__mj].[UserRole] AS [ur]
                              ON [ur].[RoleID] = [ep].[RoleID]
                          WHERE [ep].[EntityID] = [te].[ID]
                            AND [ur].[UserID] = ''{{UserID}}''
                            AND [ep].[CanRead] = 1
                            AND ([ep].[Type] IS NULL OR [ep].[Type] <> N''Deny'')
                      )
                      AND NOT EXISTS (
                          SELECT 1
                          FROM [__mj].[EntityPermission] AS [epd]
                          INNER JOIN [__mj].[UserRole] AS [urd]
                              ON [urd].[RoleID] = [epd].[RoleID]
                          WHERE [epd].[EntityID] = [te].[ID]
                            AND [urd].[UserID] = ''{{UserID}}''
                            AND [epd].[CanRead] = 1
                            AND [epd].[Type] = N''Deny''
                      )
                  )
              )
        )
    )
)
)',
            "PlatformVariants" = '{"FilterText":{"postgresql":"(\n(\n(\n    \"ID\" IN (\n        SELECT rag.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag\n        INNER JOIN \"__mj\".\"vwUserEffectivePrincipals\" AS uep\n            ON uep.\"PrincipalType\" = rag.\"PrincipalType\"\n           AND uep.\"PrincipalID\" = rag.\"PrincipalID\"\n        WHERE rag.\"EntityID\" = ''ED974050-6DA2-40DA-813B-38927002246B''\n          AND rag.\"RecordUUID\" IS NOT NULL\n          AND uep.\"UserID\" = ''{{UserID}}''\n          AND rag.\"CanRead\" = TRUE\n          AND uep.\"MaxVisibilityTier\" <= rag.\"MaxVisibilityTier\"\n          AND (rag.\"InheritUpHierarchy\" = TRUE OR uep.\"ViaHierarchy\" = FALSE)\n          AND (rag.\"ExpiresAt\" IS NULL OR rag.\"ExpiresAt\" > NOW())\n    )\n    OR     \"ID\" IN (\n        SELECT rag_b.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag_b\n        WHERE rag_b.\"EntityID\" = ''ED974050-6DA2-40DA-813B-38927002246B''\n          AND rag_b.\"RecordUUID\" IS NOT NULL\n          AND rag_b.\"CanRead\" = TRUE\n          AND (rag_b.\"ExpiresAt\" IS NULL OR rag_b.\"ExpiresAt\" > NOW())\n          AND (\n              rag_b.\"PrincipalType\" = ''Public''\n              OR (\n                  rag_b.\"PrincipalType\" = ''Everyone''\n                  AND EXISTS (\n                      SELECT 1\n                      FROM \"__mj\".\"User\" AS eu\n                      WHERE eu.\"ID\" = ''{{UserID}}''\n                        AND eu.\"ID\" <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''\n                        AND ''{{IsAnonymous}}'' <> ''1''\n                  )\n              )\n          )\n    )\n    OR     (\n        \"FormResponseID\" IS NOT NULL\n        AND     \"FormResponseID\" IN (\n            SELECT rag.\"RecordUUID\"\n            FROM \"__mj\".\"RecordAccessGrant\" AS rag\n            INNER JOIN \"__mj\".\"vwUserEffectivePrincipals\" AS uep\n                ON uep.\"PrincipalType\" = rag.\"PrincipalType\"\n               AND uep.\"PrincipalID\" = rag.\"PrincipalID\"\n            WHERE rag.\"EntityID\" = ''63600739-7165-4BDC-B7D7-19A1B1951DFA''\n              AND rag.\"RecordUUID\" IS NOT NULL\n              AND uep.\"UserID\" = ''{{UserID}}''\n              AND rag.\"CanRead\" = TRUE\n              AND uep.\"MaxVisibilityTier\" <= rag.\"MaxVisibilityTier\"\n              AND (rag.\"InheritUpHierarchy\" = TRUE OR uep.\"ViaHierarchy\" = FALSE)\n              AND (rag.\"ExpiresAt\" IS NULL OR rag.\"ExpiresAt\" > NOW())\n        )\n    )\n    OR     (\n        \"FormResponseID\" IS NOT NULL\n        AND     \"FormResponseID\" IN (\n            SELECT rag_b.\"RecordUUID\"\n            FROM \"__mj\".\"RecordAccessGrant\" AS rag_b\n            WHERE rag_b.\"EntityID\" = ''63600739-7165-4BDC-B7D7-19A1B1951DFA''\n              AND rag_b.\"RecordUUID\" IS NOT NULL\n              AND rag_b.\"CanRead\" = TRUE\n              AND (rag_b.\"ExpiresAt\" IS NULL OR rag_b.\"ExpiresAt\" > NOW())\n              AND (\n                  rag_b.\"PrincipalType\" = ''Public''\n                  OR (\n                      rag_b.\"PrincipalType\" = ''Everyone''\n                      AND EXISTS (\n                          SELECT 1\n                          FROM \"__mj\".\"User\" AS eu\n                          WHERE eu.\"ID\" = ''{{UserID}}''\n                            AND eu.\"ID\" <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''\n                            AND ''{{IsAnonymous}}'' <> ''1''\n                      )\n                  )\n              )\n        )\n    )\n)\n    OR \"FormResponseID\" IN (\n    SELECT mp.\"ID\"\n    FROM \"${flyway:defaultSchema}\".\"FormResponse\" AS mp\n    WHERE mp.\"FormID\" IN (\n        SELECT rag.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag\n        INNER JOIN \"__mj\".\"vwUserEffectivePrincipals\" AS uep\n            ON uep.\"PrincipalType\" = rag.\"PrincipalType\"\n           AND uep.\"PrincipalID\" = rag.\"PrincipalID\"\n        WHERE rag.\"EntityID\" = ''C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8''\n          AND rag.\"RecordUUID\" IS NOT NULL\n          AND uep.\"UserID\" = ''{{UserID}}''\n          AND rag.\"CanRead\" = TRUE\n          AND uep.\"MaxVisibilityTier\" <= rag.\"MaxVisibilityTier\"\n          AND (rag.\"InheritUpHierarchy\" = TRUE OR uep.\"ViaHierarchy\" = FALSE)\n          AND (rag.\"ExpiresAt\" IS NULL OR rag.\"ExpiresAt\" > NOW())\n    )\n       OR mp.\"FormID\" IN (\n        SELECT rag_b.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag_b\n        WHERE rag_b.\"EntityID\" = ''C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8''\n          AND rag_b.\"RecordUUID\" IS NOT NULL\n          AND rag_b.\"CanRead\" = TRUE\n          AND (rag_b.\"ExpiresAt\" IS NULL OR rag_b.\"ExpiresAt\" > NOW())\n          AND (\n              rag_b.\"PrincipalType\" = ''Public''\n              OR (\n                  rag_b.\"PrincipalType\" = ''Everyone''\n                  AND EXISTS (\n                      SELECT 1 FROM \"__mj\".\"User\" AS eu\n                      WHERE eu.\"ID\" = ''{{UserID}}''\n                        AND eu.\"ID\" <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''\n                        AND ''{{IsAnonymous}}'' <> ''1''\n                  )\n              )\n          )\n    )\n)\n)\n    OR (\n    \"ID\" IN (\n        SELECT rag.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag\n        INNER JOIN \"__mj\".\"vwUserEffectivePrincipals\" AS uep\n            ON uep.\"PrincipalType\" = rag.\"PrincipalType\"\n           AND uep.\"PrincipalID\" = rag.\"PrincipalID\"\n        WHERE rag.\"EntityID\" = ''ED974050-6DA2-40DA-813B-38927002246B''\n          AND rag.\"RecordUUID\" IS NOT NULL\n          AND uep.\"UserID\" = ''{{UserID}}''\n          AND rag.\"CanRead\" = TRUE\n          AND uep.\"MaxVisibilityTier\" <= rag.\"MaxVisibilityTier\"\n          AND (rag.\"InheritUpHierarchy\" = TRUE OR uep.\"ViaHierarchy\" = FALSE)\n          AND (rag.\"ExpiresAt\" IS NULL OR rag.\"ExpiresAt\" > NOW())\n    )\n    OR     \"ID\" IN (\n        SELECT rag_b.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag_b\n        WHERE rag_b.\"EntityID\" = ''ED974050-6DA2-40DA-813B-38927002246B''\n          AND rag_b.\"RecordUUID\" IS NOT NULL\n          AND rag_b.\"CanRead\" = TRUE\n          AND (rag_b.\"ExpiresAt\" IS NULL OR rag_b.\"ExpiresAt\" > NOW())\n          AND (\n              rag_b.\"PrincipalType\" = ''Public''\n              OR (\n                  rag_b.\"PrincipalType\" = ''Everyone''\n                  AND EXISTS (\n                      SELECT 1\n                      FROM \"__mj\".\"User\" AS eu\n                      WHERE eu.\"ID\" = ''{{UserID}}''\n                        AND eu.\"ID\" <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''\n                        AND ''{{IsAnonymous}}'' <> ''1''\n                  )\n              )\n          )\n    )\n    OR     (\n        \"FormEntityBindingRecord\".\"TargetEntityID\" IS NOT NULL\n        AND EXISTS (\n            SELECT 1\n            FROM \"__mj\".\"Entity\" AS te\n            WHERE te.\"ID\" = \"FormEntityBindingRecord\".\"TargetEntityID\"\n              AND (\n                  (\n                      te.\"RecordAccessModel\" = ''RecordGrant''\n                      AND (\n                          EXISTS (\n                              SELECT 1\n                              FROM \"__mj\".\"RecordAccessGrant\" AS rag\n                              INNER JOIN \"__mj\".\"vwUserEffectivePrincipals\" AS uep\n                                  ON uep.\"PrincipalType\" = rag.\"PrincipalType\"\n                                 AND uep.\"PrincipalID\" = rag.\"PrincipalID\"\n                              WHERE rag.\"EntityID\" = te.\"ID\"\n                                AND (\n                                    (\"FormEntityBindingRecord\".\"TargetRecordUUID\" IS NOT NULL AND rag.\"RecordUUID\" = \"FormEntityBindingRecord\".\"TargetRecordUUID\")\n                                    OR (\"FormEntityBindingRecord\".\"TargetRecordUUID\" IS NULL AND rag.\"RecordKey\" = (CASE WHEN btrim((\"FormEntityBindingRecord\".\"TargetRecordID\")::text, E'' \\t\\r\\n\\f\\v\\u00a0'') ~* ''^ID\\|[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'' THEN lower(substring(btrim((\"FormEntityBindingRecord\".\"TargetRecordID\")::text, E'' \\t\\r\\n\\f\\v\\u00a0'') FROM 4 FOR 36)) WHEN octet_length(convert_to(lower(btrim((\"FormEntityBindingRecord\".\"TargetRecordID\")::text, E'' \\t\\r\\n\\f\\v\\u00a0'')), ''UTF8'')) <= 350 THEN lower(btrim((\"FormEntityBindingRecord\".\"TargetRecordID\")::text, E'' \\t\\r\\n\\f\\v\\u00a0'')) ELSE ''sha256:'' || encode(sha256(convert_to(lower(btrim((\"FormEntityBindingRecord\".\"TargetRecordID\")::text, E'' \\t\\r\\n\\f\\v\\u00a0'')), ''UTF8'')), ''hex'') END))\n                                )\n                                AND rag.\"PropagatesToLinked\" = TRUE\n                                AND rag.\"CanRead\" = TRUE\n                                AND uep.\"UserID\" = ''{{UserID}}''\n                                AND uep.\"MaxVisibilityTier\" <= rag.\"MaxVisibilityTier\"\n                                AND (rag.\"InheritUpHierarchy\" = TRUE OR uep.\"ViaHierarchy\" = FALSE)\n                                AND (rag.\"ExpiresAt\" IS NULL OR rag.\"ExpiresAt\" > NOW())\n                          )\n                          OR (\n                              te.\"HasContainmentClosure\" = TRUE\n                              AND \"FormEntityBindingRecord\".\"TargetRecordUUID\" IS NOT NULL\n                              AND EXISTS (\n                                  SELECT 1\n                                  FROM \"__mj\".\"RecordHierarchyClosure\" AS rhc_p\n                                  INNER JOIN \"__mj\".\"RecordAccessGrant\" AS rag\n                                      ON rag.\"EntityID\" = rhc_p.\"EntityID\"\n                                     AND rag.\"RecordUUID\" = rhc_p.\"AncestorUUID\"\n                                  INNER JOIN \"__mj\".\"vwUserEffectivePrincipals\" AS uep\n                                      ON uep.\"PrincipalType\" = rag.\"PrincipalType\"\n                                     AND uep.\"PrincipalID\" = rag.\"PrincipalID\"\n                                  WHERE rhc_p.\"EntityID\" = te.\"ID\"\n                                    AND rhc_p.\"InheritanceScope\" = ''Containment''\n                                    AND rhc_p.\"DescendantUUID\" = \"FormEntityBindingRecord\".\"TargetRecordUUID\"\n                                    AND rhc_p.\"Depth\" > 0\n                                    AND rag.\"PropagatesToLinked\" = TRUE\n                                    AND rag.\"CanRead\" = TRUE\n                                    AND uep.\"UserID\" = ''{{UserID}}''\n                                    AND uep.\"MaxVisibilityTier\" <= rag.\"MaxVisibilityTier\"\n                                    AND (rag.\"InheritUpHierarchy\" = TRUE OR uep.\"ViaHierarchy\" = FALSE)\n                                    AND (rag.\"ExpiresAt\" IS NULL OR rag.\"ExpiresAt\" > NOW())\n                              )\n                          )\n                          OR (\n                              te.\"HasContainmentClosure\" = TRUE\n                              AND \"FormEntityBindingRecord\".\"TargetRecordUUID\" IS NOT NULL\n                              AND EXISTS (\n                                  SELECT 1\n                                  FROM \"__mj\".\"RecordHierarchyClosure\" AS rhc_p\n                                  INNER JOIN \"__mj\".\"RecordAccessGrant\" AS rag_b\n                                      ON rag_b.\"EntityID\" = rhc_p.\"EntityID\"\n                                     AND rag_b.\"RecordUUID\" = rhc_p.\"AncestorUUID\"\n                                  WHERE rhc_p.\"EntityID\" = te.\"ID\"\n                                    AND rhc_p.\"InheritanceScope\" = ''Containment''\n                                    AND rhc_p.\"DescendantUUID\" = \"FormEntityBindingRecord\".\"TargetRecordUUID\"\n                                    AND rhc_p.\"Depth\" > 0\n                                    AND rag_b.\"PropagatesToLinked\" = TRUE\n                                    AND rag_b.\"CanRead\" = TRUE\n                                    AND (rag_b.\"ExpiresAt\" IS NULL OR rag_b.\"ExpiresAt\" > NOW())\n                                    AND (\n                                        rag_b.\"PrincipalType\" = ''Public''\n                                        OR (\n                                            rag_b.\"PrincipalType\" = ''Everyone''\n                                            AND EXISTS (\n                                                SELECT 1\n                                                FROM \"__mj\".\"User\" AS eu\n                                                WHERE eu.\"ID\" = ''{{UserID}}''\n                                                  AND eu.\"ID\" <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''\n                                                  AND ''{{IsAnonymous}}'' <> ''1''\n                                            )\n                                        )\n                                    )\n                              )\n                          )\n                          OR EXISTS (\n                              SELECT 1\n                              FROM \"__mj\".\"RecordAccessGrant\" AS rag_b\n                              WHERE rag_b.\"EntityID\" = te.\"ID\"\n                                AND (\n                                    (\"FormEntityBindingRecord\".\"TargetRecordUUID\" IS NOT NULL AND rag_b.\"RecordUUID\" = \"FormEntityBindingRecord\".\"TargetRecordUUID\")\n                                    OR (\"FormEntityBindingRecord\".\"TargetRecordUUID\" IS NULL AND rag_b.\"RecordKey\" = (CASE WHEN btrim((\"FormEntityBindingRecord\".\"TargetRecordID\")::text, E'' \\t\\r\\n\\f\\v\\u00a0'') ~* ''^ID\\|[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'' THEN lower(substring(btrim((\"FormEntityBindingRecord\".\"TargetRecordID\")::text, E'' \\t\\r\\n\\f\\v\\u00a0'') FROM 4 FOR 36)) WHEN octet_length(convert_to(lower(btrim((\"FormEntityBindingRecord\".\"TargetRecordID\")::text, E'' \\t\\r\\n\\f\\v\\u00a0'')), ''UTF8'')) <= 350 THEN lower(btrim((\"FormEntityBindingRecord\".\"TargetRecordID\")::text, E'' \\t\\r\\n\\f\\v\\u00a0'')) ELSE ''sha256:'' || encode(sha256(convert_to(lower(btrim((\"FormEntityBindingRecord\".\"TargetRecordID\")::text, E'' \\t\\r\\n\\f\\v\\u00a0'')), ''UTF8'')), ''hex'') END))\n                                )\n                                AND rag_b.\"PropagatesToLinked\" = TRUE\n                                AND rag_b.\"CanRead\" = TRUE\n                                AND (rag_b.\"ExpiresAt\" IS NULL OR rag_b.\"ExpiresAt\" > NOW())\n                                AND (\n                                    rag_b.\"PrincipalType\" = ''Public''\n                                    OR (\n                                        rag_b.\"PrincipalType\" = ''Everyone''\n                                        AND EXISTS (\n                                            SELECT 1\n                                            FROM \"__mj\".\"User\" AS eu\n                                            WHERE eu.\"ID\" = ''{{UserID}}''\n                                              AND eu.\"ID\" <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''\n                                              AND ''{{IsAnonymous}}'' <> ''1''\n                                        )\n                                    )\n                                )\n                          )\n                      )\n                  )\n                  OR     (\n                      te.\"RecordAccessModel\" = ''Catalog''\n                      AND EXISTS (\n                          SELECT 1\n                          FROM \"__mj\".\"EntityPermission\" AS ep\n                          INNER JOIN \"__mj\".\"UserRole\" AS ur\n                              ON ur.\"RoleID\" = ep.\"RoleID\"\n                          WHERE ep.\"EntityID\" = te.\"ID\"\n                            AND ur.\"UserID\" = ''{{UserID}}''\n                            AND ep.\"CanRead\" = TRUE\n                            AND (ep.\"Type\" IS NULL OR ep.\"Type\" <> ''Deny'')\n                      )\n                      AND NOT EXISTS (\n                          SELECT 1\n                          FROM \"__mj\".\"EntityPermission\" AS epd\n                          INNER JOIN \"__mj\".\"UserRole\" AS urd\n                              ON urd.\"RoleID\" = epd.\"RoleID\"\n                          WHERE epd.\"EntityID\" = te.\"ID\"\n                            AND urd.\"UserID\" = ''{{UserID}}''\n                            AND epd.\"CanRead\" = TRUE\n                            AND epd.\"Type\" = ''Deny''\n                      )\n                  )\n              )\n        )\n    )\n)\n)"},"_meta":{"translatedBy":"generator","sourceDialect":"sqlserver","verified":true}}'
        WHERE "ID" = '0FF3CC13-67D8-4764-ADC2-A95E0A77F701'::uuid OR "Name" = 'UI: Accessible Form Entity Binding Records';
    ELSE
        INSERT INTO ${mjSchema}."RowLevelSecurityFilter" ("ID", "Name", "Description", "FilterText", "PlatformVariants")
        VALUES ('0FF3CC13-67D8-4764-ADC2-A95E0A77F701'::uuid, 'UI: Accessible Form Entity Binding Records', 'Native RecordAccessGrant read access for MJ_BizApps_Forms: Form Entity Binding Records.', '(
(
(
    [ID] IN (
        SELECT [rag].[RecordUUID]
        FROM [__mj].[RecordAccessGrant] AS [rag]
        INNER JOIN [__mj].[vwUserEffectivePrincipals] AS [uep]
            ON [uep].[PrincipalType] = [rag].[PrincipalType]
           AND [uep].[PrincipalID] = [rag].[PrincipalID]
        WHERE [rag].[EntityID] = ''ED974050-6DA2-40DA-813B-38927002246B''
          AND [rag].[RecordUUID] IS NOT NULL
          AND [uep].[UserID] = ''{{UserID}}''
          AND [rag].[CanRead] = 1
          AND [uep].[MaxVisibilityTier] <= [rag].[MaxVisibilityTier]
          AND ([rag].[InheritUpHierarchy] = 1 OR [uep].[ViaHierarchy] = 0)
          AND ([rag].[ExpiresAt] IS NULL OR [rag].[ExpiresAt] > GETUTCDATE())
    )
    OR     [ID] IN (
        SELECT [rag_b].[RecordUUID]
        FROM [__mj].[RecordAccessGrant] AS [rag_b]
        WHERE [rag_b].[EntityID] = ''ED974050-6DA2-40DA-813B-38927002246B''
          AND [rag_b].[RecordUUID] IS NOT NULL
          AND [rag_b].[CanRead] = 1
          AND ([rag_b].[ExpiresAt] IS NULL OR [rag_b].[ExpiresAt] > GETUTCDATE())
          AND (
              [rag_b].[PrincipalType] = N''Public''
              OR (
                  [rag_b].[PrincipalType] = N''Everyone''
                  AND EXISTS (
                      SELECT 1
                      FROM [__mj].[User] AS [eu]
                      WHERE [eu].[ID] = ''{{UserID}}''
                        AND [eu].[ID] <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''
                        AND ''{{IsAnonymous}}'' <> ''1''
                  )
              )
          )
    )
    OR     (
        [FormResponseID] IS NOT NULL
        AND     [FormResponseID] IN (
            SELECT [rag].[RecordUUID]
            FROM [__mj].[RecordAccessGrant] AS [rag]
            INNER JOIN [__mj].[vwUserEffectivePrincipals] AS [uep]
                ON [uep].[PrincipalType] = [rag].[PrincipalType]
               AND [uep].[PrincipalID] = [rag].[PrincipalID]
            WHERE [rag].[EntityID] = ''63600739-7165-4BDC-B7D7-19A1B1951DFA''
              AND [rag].[RecordUUID] IS NOT NULL
              AND [uep].[UserID] = ''{{UserID}}''
              AND [rag].[CanRead] = 1
              AND [uep].[MaxVisibilityTier] <= [rag].[MaxVisibilityTier]
              AND ([rag].[InheritUpHierarchy] = 1 OR [uep].[ViaHierarchy] = 0)
              AND ([rag].[ExpiresAt] IS NULL OR [rag].[ExpiresAt] > GETUTCDATE())
        )
    )
    OR     (
        [FormResponseID] IS NOT NULL
        AND     [FormResponseID] IN (
            SELECT [rag_b].[RecordUUID]
            FROM [__mj].[RecordAccessGrant] AS [rag_b]
            WHERE [rag_b].[EntityID] = ''63600739-7165-4BDC-B7D7-19A1B1951DFA''
              AND [rag_b].[RecordUUID] IS NOT NULL
              AND [rag_b].[CanRead] = 1
              AND ([rag_b].[ExpiresAt] IS NULL OR [rag_b].[ExpiresAt] > GETUTCDATE())
              AND (
                  [rag_b].[PrincipalType] = N''Public''
                  OR (
                      [rag_b].[PrincipalType] = N''Everyone''
                      AND EXISTS (
                          SELECT 1
                          FROM [__mj].[User] AS [eu]
                          WHERE [eu].[ID] = ''{{UserID}}''
                            AND [eu].[ID] <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''
                            AND ''{{IsAnonymous}}'' <> ''1''
                      )
                  )
              )
        )
    )
)
    OR [FormResponseID] IN (
    SELECT [mp].[ID]
    FROM [__mj_BizAppsForms].[FormResponse] AS [mp]
    WHERE [mp].[FormID] IN (
        SELECT [rag].[RecordUUID]
        FROM [__mj].[RecordAccessGrant] AS [rag]
        INNER JOIN [__mj].[vwUserEffectivePrincipals] AS [uep]
            ON [uep].[PrincipalType] = [rag].[PrincipalType]
           AND [uep].[PrincipalID] = [rag].[PrincipalID]
        WHERE [rag].[EntityID] = ''C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8''
          AND [rag].[RecordUUID] IS NOT NULL
          AND [uep].[UserID] = ''{{UserID}}''
          AND [rag].[CanRead] = 1
          AND [uep].[MaxVisibilityTier] <= [rag].[MaxVisibilityTier]
          AND ([rag].[InheritUpHierarchy] = 1 OR [uep].[ViaHierarchy] = 0)
          AND ([rag].[ExpiresAt] IS NULL OR [rag].[ExpiresAt] > GETUTCDATE())
    )
       OR [mp].[FormID] IN (
        SELECT [rag_b].[RecordUUID]
        FROM [__mj].[RecordAccessGrant] AS [rag_b]
        WHERE [rag_b].[EntityID] = ''C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8''
          AND [rag_b].[RecordUUID] IS NOT NULL
          AND [rag_b].[CanRead] = 1
          AND ([rag_b].[ExpiresAt] IS NULL OR [rag_b].[ExpiresAt] > GETUTCDATE())
          AND (
              [rag_b].[PrincipalType] = N''Public''
              OR (
                  [rag_b].[PrincipalType] = N''Everyone''
                  AND EXISTS (
                      SELECT 1 FROM [__mj].[User] AS [eu]
                      WHERE [eu].[ID] = ''{{UserID}}''
                        AND [eu].[ID] <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''
                        AND ''{{IsAnonymous}}'' <> ''1''
                  )
              )
          )
    )
)
)
    OR (
    [ID] IN (
        SELECT [rag].[RecordUUID]
        FROM [__mj].[RecordAccessGrant] AS [rag]
        INNER JOIN [__mj].[vwUserEffectivePrincipals] AS [uep]
            ON [uep].[PrincipalType] = [rag].[PrincipalType]
           AND [uep].[PrincipalID] = [rag].[PrincipalID]
        WHERE [rag].[EntityID] = ''ED974050-6DA2-40DA-813B-38927002246B''
          AND [rag].[RecordUUID] IS NOT NULL
          AND [uep].[UserID] = ''{{UserID}}''
          AND [rag].[CanRead] = 1
          AND [uep].[MaxVisibilityTier] <= [rag].[MaxVisibilityTier]
          AND ([rag].[InheritUpHierarchy] = 1 OR [uep].[ViaHierarchy] = 0)
          AND ([rag].[ExpiresAt] IS NULL OR [rag].[ExpiresAt] > GETUTCDATE())
    )
    OR     [ID] IN (
        SELECT [rag_b].[RecordUUID]
        FROM [__mj].[RecordAccessGrant] AS [rag_b]
        WHERE [rag_b].[EntityID] = ''ED974050-6DA2-40DA-813B-38927002246B''
          AND [rag_b].[RecordUUID] IS NOT NULL
          AND [rag_b].[CanRead] = 1
          AND ([rag_b].[ExpiresAt] IS NULL OR [rag_b].[ExpiresAt] > GETUTCDATE())
          AND (
              [rag_b].[PrincipalType] = N''Public''
              OR (
                  [rag_b].[PrincipalType] = N''Everyone''
                  AND EXISTS (
                      SELECT 1
                      FROM [__mj].[User] AS [eu]
                      WHERE [eu].[ID] = ''{{UserID}}''
                        AND [eu].[ID] <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''
                        AND ''{{IsAnonymous}}'' <> ''1''
                  )
              )
          )
    )
    OR     (
        [FormEntityBindingRecord].[TargetEntityID] IS NOT NULL
        AND EXISTS (
            SELECT 1
            FROM [__mj].[Entity] AS [te]
            WHERE [te].[ID] = [FormEntityBindingRecord].[TargetEntityID]
              AND (
                  (
                      [te].[RecordAccessModel] = N''RecordGrant''
                      AND (
                          EXISTS (
                              SELECT 1
                              FROM [__mj].[RecordAccessGrant] AS [rag]
                              INNER JOIN [__mj].[vwUserEffectivePrincipals] AS [uep]
                                  ON [uep].[PrincipalType] = [rag].[PrincipalType]
                                 AND [uep].[PrincipalID] = [rag].[PrincipalID]
                              WHERE [rag].[EntityID] = [te].[ID]
                                AND (
                                    ([FormEntityBindingRecord].[TargetRecordUUID] IS NOT NULL AND [rag].[RecordUUID] = [FormEntityBindingRecord].[TargetRecordUUID])
                                    OR ([FormEntityBindingRecord].[TargetRecordUUID] IS NULL AND [rag].[RecordKey] = (CASE WHEN LEN(TRIM(N'' '' + NCHAR(9) + NCHAR(10) + NCHAR(11) + NCHAR(12) + NCHAR(13) + NCHAR(160) FROM CONVERT(NVARCHAR(MAX), [FormEntityBindingRecord].[TargetRecordID]))) = 39 AND UPPER(LEFT(TRIM(N'' '' + NCHAR(9) + NCHAR(10) + NCHAR(11) + NCHAR(12) + NCHAR(13) + NCHAR(160) FROM CONVERT(NVARCHAR(MAX), [FormEntityBindingRecord].[TargetRecordID])), 3)) = N''ID|'' AND TRY_CONVERT(UNIQUEIDENTIFIER, SUBSTRING(TRIM(N'' '' + NCHAR(9) + NCHAR(10) + NCHAR(11) + NCHAR(12) + NCHAR(13) + NCHAR(160) FROM CONVERT(NVARCHAR(MAX), [FormEntityBindingRecord].[TargetRecordID])), 4, 36)) IS NOT NULL THEN LOWER(CONVERT(NVARCHAR(36), TRY_CONVERT(UNIQUEIDENTIFIER, SUBSTRING(TRIM(N'' '' + NCHAR(9) + NCHAR(10) + NCHAR(11) + NCHAR(12) + NCHAR(13) + NCHAR(160) FROM CONVERT(NVARCHAR(MAX), [FormEntityBindingRecord].[TargetRecordID])), 4, 36)))) WHEN DATALENGTH(LOWER(TRIM(N'' '' + NCHAR(9) + NCHAR(10) + NCHAR(11) + NCHAR(12) + NCHAR(13) + NCHAR(160) FROM CONVERT(NVARCHAR(MAX), [FormEntityBindingRecord].[TargetRecordID])))) <= 350 THEN CONVERT(NVARCHAR(350), LOWER(TRIM(N'' '' + NCHAR(9) + NCHAR(10) + NCHAR(11) + NCHAR(12) + NCHAR(13) + NCHAR(160) FROM CONVERT(NVARCHAR(MAX), [FormEntityBindingRecord].[TargetRecordID])))) WHEN LEN(LOWER(TRIM(N'' '' + NCHAR(9) + NCHAR(10) + NCHAR(11) + NCHAR(12) + NCHAR(13) + NCHAR(160) FROM CONVERT(NVARCHAR(MAX), [FormEntityBindingRecord].[TargetRecordID])))) > 350 AND PATINDEX(N''%['' + NCHAR(128) + N''-'' + NCHAR(65535) + N'']%'', LOWER(TRIM(N'' '' + NCHAR(9) + NCHAR(10) + NCHAR(11) + NCHAR(12) + NCHAR(13) + NCHAR(160) FROM CONVERT(NVARCHAR(MAX), [FormEntityBindingRecord].[TargetRecordID]))) COLLATE Latin1_General_100_BIN2) = 0 THEN CONVERT(NVARCHAR(350), N''sha256:'' + LOWER(CONVERT(NVARCHAR(64), HASHBYTES(''SHA2_256'', CONVERT(VARCHAR(MAX), LOWER(TRIM(N'' '' + NCHAR(9) + NCHAR(10) + NCHAR(11) + NCHAR(12) + NCHAR(13) + NCHAR(160) FROM CONVERT(NVARCHAR(MAX), [FormEntityBindingRecord].[TargetRecordID]))))), 2))) ELSE CONVERT(NVARCHAR(350), LOWER(TRIM(N'' '' + NCHAR(9) + NCHAR(10) + NCHAR(11) + NCHAR(12) + NCHAR(13) + NCHAR(160) FROM CONVERT(NVARCHAR(MAX), [FormEntityBindingRecord].[TargetRecordID])))) END))
                                )
                                AND [rag].[PropagatesToLinked] = 1
                                AND [rag].[CanRead] = 1
                                AND [uep].[UserID] = ''{{UserID}}''
                                AND [uep].[MaxVisibilityTier] <= [rag].[MaxVisibilityTier]
                                AND ([rag].[InheritUpHierarchy] = 1 OR [uep].[ViaHierarchy] = 0)
                                AND ([rag].[ExpiresAt] IS NULL OR [rag].[ExpiresAt] > GETUTCDATE())
                          )
                          OR (
                              [te].[HasContainmentClosure] = 1
                              AND [FormEntityBindingRecord].[TargetRecordUUID] IS NOT NULL
                              AND EXISTS (
                                  SELECT 1
                                  FROM [__mj].[RecordHierarchyClosure] AS [rhc_p]
                                  INNER JOIN [__mj].[RecordAccessGrant] AS [rag]
                                      ON [rag].[EntityID] = [rhc_p].[EntityID]
                                     AND [rag].[RecordUUID] = [rhc_p].[AncestorUUID]
                                  INNER JOIN [__mj].[vwUserEffectivePrincipals] AS [uep]
                                      ON [uep].[PrincipalType] = [rag].[PrincipalType]
                                     AND [uep].[PrincipalID] = [rag].[PrincipalID]
                                  WHERE [rhc_p].[EntityID] = [te].[ID]
                                    AND [rhc_p].[InheritanceScope] = N''Containment''
                                    AND [rhc_p].[DescendantUUID] = [FormEntityBindingRecord].[TargetRecordUUID]
                                    AND [rhc_p].[Depth] > 0
                                    AND [rag].[PropagatesToLinked] = 1
                                    AND [rag].[CanRead] = 1
                                    AND [uep].[UserID] = ''{{UserID}}''
                                    AND [uep].[MaxVisibilityTier] <= [rag].[MaxVisibilityTier]
                                    AND ([rag].[InheritUpHierarchy] = 1 OR [uep].[ViaHierarchy] = 0)
                                    AND ([rag].[ExpiresAt] IS NULL OR [rag].[ExpiresAt] > GETUTCDATE())
                              )
                          )
                          OR (
                              [te].[HasContainmentClosure] = 1
                              AND [FormEntityBindingRecord].[TargetRecordUUID] IS NOT NULL
                              AND EXISTS (
                                  SELECT 1
                                  FROM [__mj].[RecordHierarchyClosure] AS [rhc_p]
                                  INNER JOIN [__mj].[RecordAccessGrant] AS [rag_b]
                                      ON [rag_b].[EntityID] = [rhc_p].[EntityID]
                                     AND [rag_b].[RecordUUID] = [rhc_p].[AncestorUUID]
                                  WHERE [rhc_p].[EntityID] = [te].[ID]
                                    AND [rhc_p].[InheritanceScope] = N''Containment''
                                    AND [rhc_p].[DescendantUUID] = [FormEntityBindingRecord].[TargetRecordUUID]
                                    AND [rhc_p].[Depth] > 0
                                    AND [rag_b].[PropagatesToLinked] = 1
                                    AND [rag_b].[CanRead] = 1
                                    AND ([rag_b].[ExpiresAt] IS NULL OR [rag_b].[ExpiresAt] > GETUTCDATE())
                                    AND (
                                        [rag_b].[PrincipalType] = N''Public''
                                        OR (
                                            [rag_b].[PrincipalType] = N''Everyone''
                                            AND EXISTS (
                                                SELECT 1
                                                FROM [__mj].[User] AS [eu]
                                                WHERE [eu].[ID] = ''{{UserID}}''
                                                  AND [eu].[ID] <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''
                                                  AND ''{{IsAnonymous}}'' <> ''1''
                                            )
                                        )
                                    )
                              )
                          )
                          OR EXISTS (
                              SELECT 1
                              FROM [__mj].[RecordAccessGrant] AS [rag_b]
                              WHERE [rag_b].[EntityID] = [te].[ID]
                                AND (
                                    ([FormEntityBindingRecord].[TargetRecordUUID] IS NOT NULL AND [rag_b].[RecordUUID] = [FormEntityBindingRecord].[TargetRecordUUID])
                                    OR ([FormEntityBindingRecord].[TargetRecordUUID] IS NULL AND [rag_b].[RecordKey] = (CASE WHEN LEN(TRIM(N'' '' + NCHAR(9) + NCHAR(10) + NCHAR(11) + NCHAR(12) + NCHAR(13) + NCHAR(160) FROM CONVERT(NVARCHAR(MAX), [FormEntityBindingRecord].[TargetRecordID]))) = 39 AND UPPER(LEFT(TRIM(N'' '' + NCHAR(9) + NCHAR(10) + NCHAR(11) + NCHAR(12) + NCHAR(13) + NCHAR(160) FROM CONVERT(NVARCHAR(MAX), [FormEntityBindingRecord].[TargetRecordID])), 3)) = N''ID|'' AND TRY_CONVERT(UNIQUEIDENTIFIER, SUBSTRING(TRIM(N'' '' + NCHAR(9) + NCHAR(10) + NCHAR(11) + NCHAR(12) + NCHAR(13) + NCHAR(160) FROM CONVERT(NVARCHAR(MAX), [FormEntityBindingRecord].[TargetRecordID])), 4, 36)) IS NOT NULL THEN LOWER(CONVERT(NVARCHAR(36), TRY_CONVERT(UNIQUEIDENTIFIER, SUBSTRING(TRIM(N'' '' + NCHAR(9) + NCHAR(10) + NCHAR(11) + NCHAR(12) + NCHAR(13) + NCHAR(160) FROM CONVERT(NVARCHAR(MAX), [FormEntityBindingRecord].[TargetRecordID])), 4, 36)))) WHEN DATALENGTH(LOWER(TRIM(N'' '' + NCHAR(9) + NCHAR(10) + NCHAR(11) + NCHAR(12) + NCHAR(13) + NCHAR(160) FROM CONVERT(NVARCHAR(MAX), [FormEntityBindingRecord].[TargetRecordID])))) <= 350 THEN CONVERT(NVARCHAR(350), LOWER(TRIM(N'' '' + NCHAR(9) + NCHAR(10) + NCHAR(11) + NCHAR(12) + NCHAR(13) + NCHAR(160) FROM CONVERT(NVARCHAR(MAX), [FormEntityBindingRecord].[TargetRecordID])))) WHEN LEN(LOWER(TRIM(N'' '' + NCHAR(9) + NCHAR(10) + NCHAR(11) + NCHAR(12) + NCHAR(13) + NCHAR(160) FROM CONVERT(NVARCHAR(MAX), [FormEntityBindingRecord].[TargetRecordID])))) > 350 AND PATINDEX(N''%['' + NCHAR(128) + N''-'' + NCHAR(65535) + N'']%'', LOWER(TRIM(N'' '' + NCHAR(9) + NCHAR(10) + NCHAR(11) + NCHAR(12) + NCHAR(13) + NCHAR(160) FROM CONVERT(NVARCHAR(MAX), [FormEntityBindingRecord].[TargetRecordID]))) COLLATE Latin1_General_100_BIN2) = 0 THEN CONVERT(NVARCHAR(350), N''sha256:'' + LOWER(CONVERT(NVARCHAR(64), HASHBYTES(''SHA2_256'', CONVERT(VARCHAR(MAX), LOWER(TRIM(N'' '' + NCHAR(9) + NCHAR(10) + NCHAR(11) + NCHAR(12) + NCHAR(13) + NCHAR(160) FROM CONVERT(NVARCHAR(MAX), [FormEntityBindingRecord].[TargetRecordID]))))), 2))) ELSE CONVERT(NVARCHAR(350), LOWER(TRIM(N'' '' + NCHAR(9) + NCHAR(10) + NCHAR(11) + NCHAR(12) + NCHAR(13) + NCHAR(160) FROM CONVERT(NVARCHAR(MAX), [FormEntityBindingRecord].[TargetRecordID])))) END))
                                )
                                AND [rag_b].[PropagatesToLinked] = 1
                                AND [rag_b].[CanRead] = 1
                                AND ([rag_b].[ExpiresAt] IS NULL OR [rag_b].[ExpiresAt] > GETUTCDATE())
                                AND (
                                    [rag_b].[PrincipalType] = N''Public''
                                    OR (
                                        [rag_b].[PrincipalType] = N''Everyone''
                                        AND EXISTS (
                                            SELECT 1
                                            FROM [__mj].[User] AS [eu]
                                            WHERE [eu].[ID] = ''{{UserID}}''
                                              AND [eu].[ID] <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''
                                              AND ''{{IsAnonymous}}'' <> ''1''
                                        )
                                    )
                                )
                          )
                      )
                  )
                  OR     (
                      [te].[RecordAccessModel] = N''Catalog''
                      AND EXISTS (
                          SELECT 1
                          FROM [__mj].[EntityPermission] AS [ep]
                          INNER JOIN [__mj].[UserRole] AS [ur]
                              ON [ur].[RoleID] = [ep].[RoleID]
                          WHERE [ep].[EntityID] = [te].[ID]
                            AND [ur].[UserID] = ''{{UserID}}''
                            AND [ep].[CanRead] = 1
                            AND ([ep].[Type] IS NULL OR [ep].[Type] <> N''Deny'')
                      )
                      AND NOT EXISTS (
                          SELECT 1
                          FROM [__mj].[EntityPermission] AS [epd]
                          INNER JOIN [__mj].[UserRole] AS [urd]
                              ON [urd].[RoleID] = [epd].[RoleID]
                          WHERE [epd].[EntityID] = [te].[ID]
                            AND [urd].[UserID] = ''{{UserID}}''
                            AND [epd].[CanRead] = 1
                            AND [epd].[Type] = N''Deny''
                      )
                  )
              )
        )
    )
)
)', '{"FilterText":{"postgresql":"(\n(\n(\n    \"ID\" IN (\n        SELECT rag.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag\n        INNER JOIN \"__mj\".\"vwUserEffectivePrincipals\" AS uep\n            ON uep.\"PrincipalType\" = rag.\"PrincipalType\"\n           AND uep.\"PrincipalID\" = rag.\"PrincipalID\"\n        WHERE rag.\"EntityID\" = ''ED974050-6DA2-40DA-813B-38927002246B''\n          AND rag.\"RecordUUID\" IS NOT NULL\n          AND uep.\"UserID\" = ''{{UserID}}''\n          AND rag.\"CanRead\" = TRUE\n          AND uep.\"MaxVisibilityTier\" <= rag.\"MaxVisibilityTier\"\n          AND (rag.\"InheritUpHierarchy\" = TRUE OR uep.\"ViaHierarchy\" = FALSE)\n          AND (rag.\"ExpiresAt\" IS NULL OR rag.\"ExpiresAt\" > NOW())\n    )\n    OR     \"ID\" IN (\n        SELECT rag_b.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag_b\n        WHERE rag_b.\"EntityID\" = ''ED974050-6DA2-40DA-813B-38927002246B''\n          AND rag_b.\"RecordUUID\" IS NOT NULL\n          AND rag_b.\"CanRead\" = TRUE\n          AND (rag_b.\"ExpiresAt\" IS NULL OR rag_b.\"ExpiresAt\" > NOW())\n          AND (\n              rag_b.\"PrincipalType\" = ''Public''\n              OR (\n                  rag_b.\"PrincipalType\" = ''Everyone''\n                  AND EXISTS (\n                      SELECT 1\n                      FROM \"__mj\".\"User\" AS eu\n                      WHERE eu.\"ID\" = ''{{UserID}}''\n                        AND eu.\"ID\" <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''\n                        AND ''{{IsAnonymous}}'' <> ''1''\n                  )\n              )\n          )\n    )\n    OR     (\n        \"FormResponseID\" IS NOT NULL\n        AND     \"FormResponseID\" IN (\n            SELECT rag.\"RecordUUID\"\n            FROM \"__mj\".\"RecordAccessGrant\" AS rag\n            INNER JOIN \"__mj\".\"vwUserEffectivePrincipals\" AS uep\n                ON uep.\"PrincipalType\" = rag.\"PrincipalType\"\n               AND uep.\"PrincipalID\" = rag.\"PrincipalID\"\n            WHERE rag.\"EntityID\" = ''63600739-7165-4BDC-B7D7-19A1B1951DFA''\n              AND rag.\"RecordUUID\" IS NOT NULL\n              AND uep.\"UserID\" = ''{{UserID}}''\n              AND rag.\"CanRead\" = TRUE\n              AND uep.\"MaxVisibilityTier\" <= rag.\"MaxVisibilityTier\"\n              AND (rag.\"InheritUpHierarchy\" = TRUE OR uep.\"ViaHierarchy\" = FALSE)\n              AND (rag.\"ExpiresAt\" IS NULL OR rag.\"ExpiresAt\" > NOW())\n        )\n    )\n    OR     (\n        \"FormResponseID\" IS NOT NULL\n        AND     \"FormResponseID\" IN (\n            SELECT rag_b.\"RecordUUID\"\n            FROM \"__mj\".\"RecordAccessGrant\" AS rag_b\n            WHERE rag_b.\"EntityID\" = ''63600739-7165-4BDC-B7D7-19A1B1951DFA''\n              AND rag_b.\"RecordUUID\" IS NOT NULL\n              AND rag_b.\"CanRead\" = TRUE\n              AND (rag_b.\"ExpiresAt\" IS NULL OR rag_b.\"ExpiresAt\" > NOW())\n              AND (\n                  rag_b.\"PrincipalType\" = ''Public''\n                  OR (\n                      rag_b.\"PrincipalType\" = ''Everyone''\n                      AND EXISTS (\n                          SELECT 1\n                          FROM \"__mj\".\"User\" AS eu\n                          WHERE eu.\"ID\" = ''{{UserID}}''\n                            AND eu.\"ID\" <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''\n                            AND ''{{IsAnonymous}}'' <> ''1''\n                      )\n                  )\n              )\n        )\n    )\n)\n    OR \"FormResponseID\" IN (\n    SELECT mp.\"ID\"\n    FROM \"${flyway:defaultSchema}\".\"FormResponse\" AS mp\n    WHERE mp.\"FormID\" IN (\n        SELECT rag.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag\n        INNER JOIN \"__mj\".\"vwUserEffectivePrincipals\" AS uep\n            ON uep.\"PrincipalType\" = rag.\"PrincipalType\"\n           AND uep.\"PrincipalID\" = rag.\"PrincipalID\"\n        WHERE rag.\"EntityID\" = ''C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8''\n          AND rag.\"RecordUUID\" IS NOT NULL\n          AND uep.\"UserID\" = ''{{UserID}}''\n          AND rag.\"CanRead\" = TRUE\n          AND uep.\"MaxVisibilityTier\" <= rag.\"MaxVisibilityTier\"\n          AND (rag.\"InheritUpHierarchy\" = TRUE OR uep.\"ViaHierarchy\" = FALSE)\n          AND (rag.\"ExpiresAt\" IS NULL OR rag.\"ExpiresAt\" > NOW())\n    )\n       OR mp.\"FormID\" IN (\n        SELECT rag_b.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag_b\n        WHERE rag_b.\"EntityID\" = ''C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8''\n          AND rag_b.\"RecordUUID\" IS NOT NULL\n          AND rag_b.\"CanRead\" = TRUE\n          AND (rag_b.\"ExpiresAt\" IS NULL OR rag_b.\"ExpiresAt\" > NOW())\n          AND (\n              rag_b.\"PrincipalType\" = ''Public''\n              OR (\n                  rag_b.\"PrincipalType\" = ''Everyone''\n                  AND EXISTS (\n                      SELECT 1 FROM \"__mj\".\"User\" AS eu\n                      WHERE eu.\"ID\" = ''{{UserID}}''\n                        AND eu.\"ID\" <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''\n                        AND ''{{IsAnonymous}}'' <> ''1''\n                  )\n              )\n          )\n    )\n)\n)\n    OR (\n    \"ID\" IN (\n        SELECT rag.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag\n        INNER JOIN \"__mj\".\"vwUserEffectivePrincipals\" AS uep\n            ON uep.\"PrincipalType\" = rag.\"PrincipalType\"\n           AND uep.\"PrincipalID\" = rag.\"PrincipalID\"\n        WHERE rag.\"EntityID\" = ''ED974050-6DA2-40DA-813B-38927002246B''\n          AND rag.\"RecordUUID\" IS NOT NULL\n          AND uep.\"UserID\" = ''{{UserID}}''\n          AND rag.\"CanRead\" = TRUE\n          AND uep.\"MaxVisibilityTier\" <= rag.\"MaxVisibilityTier\"\n          AND (rag.\"InheritUpHierarchy\" = TRUE OR uep.\"ViaHierarchy\" = FALSE)\n          AND (rag.\"ExpiresAt\" IS NULL OR rag.\"ExpiresAt\" > NOW())\n    )\n    OR     \"ID\" IN (\n        SELECT rag_b.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag_b\n        WHERE rag_b.\"EntityID\" = ''ED974050-6DA2-40DA-813B-38927002246B''\n          AND rag_b.\"RecordUUID\" IS NOT NULL\n          AND rag_b.\"CanRead\" = TRUE\n          AND (rag_b.\"ExpiresAt\" IS NULL OR rag_b.\"ExpiresAt\" > NOW())\n          AND (\n              rag_b.\"PrincipalType\" = ''Public''\n              OR (\n                  rag_b.\"PrincipalType\" = ''Everyone''\n                  AND EXISTS (\n                      SELECT 1\n                      FROM \"__mj\".\"User\" AS eu\n                      WHERE eu.\"ID\" = ''{{UserID}}''\n                        AND eu.\"ID\" <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''\n                        AND ''{{IsAnonymous}}'' <> ''1''\n                  )\n              )\n          )\n    )\n    OR     (\n        \"FormEntityBindingRecord\".\"TargetEntityID\" IS NOT NULL\n        AND EXISTS (\n            SELECT 1\n            FROM \"__mj\".\"Entity\" AS te\n            WHERE te.\"ID\" = \"FormEntityBindingRecord\".\"TargetEntityID\"\n              AND (\n                  (\n                      te.\"RecordAccessModel\" = ''RecordGrant''\n                      AND (\n                          EXISTS (\n                              SELECT 1\n                              FROM \"__mj\".\"RecordAccessGrant\" AS rag\n                              INNER JOIN \"__mj\".\"vwUserEffectivePrincipals\" AS uep\n                                  ON uep.\"PrincipalType\" = rag.\"PrincipalType\"\n                                 AND uep.\"PrincipalID\" = rag.\"PrincipalID\"\n                              WHERE rag.\"EntityID\" = te.\"ID\"\n                                AND (\n                                    (\"FormEntityBindingRecord\".\"TargetRecordUUID\" IS NOT NULL AND rag.\"RecordUUID\" = \"FormEntityBindingRecord\".\"TargetRecordUUID\")\n                                    OR (\"FormEntityBindingRecord\".\"TargetRecordUUID\" IS NULL AND rag.\"RecordKey\" = (CASE WHEN btrim((\"FormEntityBindingRecord\".\"TargetRecordID\")::text, E'' \\t\\r\\n\\f\\v\\u00a0'') ~* ''^ID\\|[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'' THEN lower(substring(btrim((\"FormEntityBindingRecord\".\"TargetRecordID\")::text, E'' \\t\\r\\n\\f\\v\\u00a0'') FROM 4 FOR 36)) WHEN octet_length(convert_to(lower(btrim((\"FormEntityBindingRecord\".\"TargetRecordID\")::text, E'' \\t\\r\\n\\f\\v\\u00a0'')), ''UTF8'')) <= 350 THEN lower(btrim((\"FormEntityBindingRecord\".\"TargetRecordID\")::text, E'' \\t\\r\\n\\f\\v\\u00a0'')) ELSE ''sha256:'' || encode(sha256(convert_to(lower(btrim((\"FormEntityBindingRecord\".\"TargetRecordID\")::text, E'' \\t\\r\\n\\f\\v\\u00a0'')), ''UTF8'')), ''hex'') END))\n                                )\n                                AND rag.\"PropagatesToLinked\" = TRUE\n                                AND rag.\"CanRead\" = TRUE\n                                AND uep.\"UserID\" = ''{{UserID}}''\n                                AND uep.\"MaxVisibilityTier\" <= rag.\"MaxVisibilityTier\"\n                                AND (rag.\"InheritUpHierarchy\" = TRUE OR uep.\"ViaHierarchy\" = FALSE)\n                                AND (rag.\"ExpiresAt\" IS NULL OR rag.\"ExpiresAt\" > NOW())\n                          )\n                          OR (\n                              te.\"HasContainmentClosure\" = TRUE\n                              AND \"FormEntityBindingRecord\".\"TargetRecordUUID\" IS NOT NULL\n                              AND EXISTS (\n                                  SELECT 1\n                                  FROM \"__mj\".\"RecordHierarchyClosure\" AS rhc_p\n                                  INNER JOIN \"__mj\".\"RecordAccessGrant\" AS rag\n                                      ON rag.\"EntityID\" = rhc_p.\"EntityID\"\n                                     AND rag.\"RecordUUID\" = rhc_p.\"AncestorUUID\"\n                                  INNER JOIN \"__mj\".\"vwUserEffectivePrincipals\" AS uep\n                                      ON uep.\"PrincipalType\" = rag.\"PrincipalType\"\n                                     AND uep.\"PrincipalID\" = rag.\"PrincipalID\"\n                                  WHERE rhc_p.\"EntityID\" = te.\"ID\"\n                                    AND rhc_p.\"InheritanceScope\" = ''Containment''\n                                    AND rhc_p.\"DescendantUUID\" = \"FormEntityBindingRecord\".\"TargetRecordUUID\"\n                                    AND rhc_p.\"Depth\" > 0\n                                    AND rag.\"PropagatesToLinked\" = TRUE\n                                    AND rag.\"CanRead\" = TRUE\n                                    AND uep.\"UserID\" = ''{{UserID}}''\n                                    AND uep.\"MaxVisibilityTier\" <= rag.\"MaxVisibilityTier\"\n                                    AND (rag.\"InheritUpHierarchy\" = TRUE OR uep.\"ViaHierarchy\" = FALSE)\n                                    AND (rag.\"ExpiresAt\" IS NULL OR rag.\"ExpiresAt\" > NOW())\n                              )\n                          )\n                          OR (\n                              te.\"HasContainmentClosure\" = TRUE\n                              AND \"FormEntityBindingRecord\".\"TargetRecordUUID\" IS NOT NULL\n                              AND EXISTS (\n                                  SELECT 1\n                                  FROM \"__mj\".\"RecordHierarchyClosure\" AS rhc_p\n                                  INNER JOIN \"__mj\".\"RecordAccessGrant\" AS rag_b\n                                      ON rag_b.\"EntityID\" = rhc_p.\"EntityID\"\n                                     AND rag_b.\"RecordUUID\" = rhc_p.\"AncestorUUID\"\n                                  WHERE rhc_p.\"EntityID\" = te.\"ID\"\n                                    AND rhc_p.\"InheritanceScope\" = ''Containment''\n                                    AND rhc_p.\"DescendantUUID\" = \"FormEntityBindingRecord\".\"TargetRecordUUID\"\n                                    AND rhc_p.\"Depth\" > 0\n                                    AND rag_b.\"PropagatesToLinked\" = TRUE\n                                    AND rag_b.\"CanRead\" = TRUE\n                                    AND (rag_b.\"ExpiresAt\" IS NULL OR rag_b.\"ExpiresAt\" > NOW())\n                                    AND (\n                                        rag_b.\"PrincipalType\" = ''Public''\n                                        OR (\n                                            rag_b.\"PrincipalType\" = ''Everyone''\n                                            AND EXISTS (\n                                                SELECT 1\n                                                FROM \"__mj\".\"User\" AS eu\n                                                WHERE eu.\"ID\" = ''{{UserID}}''\n                                                  AND eu.\"ID\" <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''\n                                                  AND ''{{IsAnonymous}}'' <> ''1''\n                                            )\n                                        )\n                                    )\n                              )\n                          )\n                          OR EXISTS (\n                              SELECT 1\n                              FROM \"__mj\".\"RecordAccessGrant\" AS rag_b\n                              WHERE rag_b.\"EntityID\" = te.\"ID\"\n                                AND (\n                                    (\"FormEntityBindingRecord\".\"TargetRecordUUID\" IS NOT NULL AND rag_b.\"RecordUUID\" = \"FormEntityBindingRecord\".\"TargetRecordUUID\")\n                                    OR (\"FormEntityBindingRecord\".\"TargetRecordUUID\" IS NULL AND rag_b.\"RecordKey\" = (CASE WHEN btrim((\"FormEntityBindingRecord\".\"TargetRecordID\")::text, E'' \\t\\r\\n\\f\\v\\u00a0'') ~* ''^ID\\|[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'' THEN lower(substring(btrim((\"FormEntityBindingRecord\".\"TargetRecordID\")::text, E'' \\t\\r\\n\\f\\v\\u00a0'') FROM 4 FOR 36)) WHEN octet_length(convert_to(lower(btrim((\"FormEntityBindingRecord\".\"TargetRecordID\")::text, E'' \\t\\r\\n\\f\\v\\u00a0'')), ''UTF8'')) <= 350 THEN lower(btrim((\"FormEntityBindingRecord\".\"TargetRecordID\")::text, E'' \\t\\r\\n\\f\\v\\u00a0'')) ELSE ''sha256:'' || encode(sha256(convert_to(lower(btrim((\"FormEntityBindingRecord\".\"TargetRecordID\")::text, E'' \\t\\r\\n\\f\\v\\u00a0'')), ''UTF8'')), ''hex'') END))\n                                )\n                                AND rag_b.\"PropagatesToLinked\" = TRUE\n                                AND rag_b.\"CanRead\" = TRUE\n                                AND (rag_b.\"ExpiresAt\" IS NULL OR rag_b.\"ExpiresAt\" > NOW())\n                                AND (\n                                    rag_b.\"PrincipalType\" = ''Public''\n                                    OR (\n                                        rag_b.\"PrincipalType\" = ''Everyone''\n                                        AND EXISTS (\n                                            SELECT 1\n                                            FROM \"__mj\".\"User\" AS eu\n                                            WHERE eu.\"ID\" = ''{{UserID}}''\n                                              AND eu.\"ID\" <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''\n                                              AND ''{{IsAnonymous}}'' <> ''1''\n                                        )\n                                    )\n                                )\n                          )\n                      )\n                  )\n                  OR     (\n                      te.\"RecordAccessModel\" = ''Catalog''\n                      AND EXISTS (\n                          SELECT 1\n                          FROM \"__mj\".\"EntityPermission\" AS ep\n                          INNER JOIN \"__mj\".\"UserRole\" AS ur\n                              ON ur.\"RoleID\" = ep.\"RoleID\"\n                          WHERE ep.\"EntityID\" = te.\"ID\"\n                            AND ur.\"UserID\" = ''{{UserID}}''\n                            AND ep.\"CanRead\" = TRUE\n                            AND (ep.\"Type\" IS NULL OR ep.\"Type\" <> ''Deny'')\n                      )\n                      AND NOT EXISTS (\n                          SELECT 1\n                          FROM \"__mj\".\"EntityPermission\" AS epd\n                          INNER JOIN \"__mj\".\"UserRole\" AS urd\n                              ON urd.\"RoleID\" = epd.\"RoleID\"\n                          WHERE epd.\"EntityID\" = te.\"ID\"\n                            AND urd.\"UserID\" = ''{{UserID}}''\n                            AND epd.\"CanRead\" = TRUE\n                            AND epd.\"Type\" = ''Deny''\n                      )\n                  )\n              )\n        )\n    )\n)\n)"},"_meta":{"translatedBy":"generator","sourceDialect":"sqlserver","verified":true}}');
    END IF;
END $mj_flt$;


-- 4. Dual-DB Projection & Closure Triggers

CREATE OR REPLACE FUNCTION ${flyway:defaultSchema}."trgFormCategory_ParentID_HierarchyClosure_func"()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, ${mjSchema}, ${flyway:defaultSchema}, pg_temp
AS $fn$
-- @mj-rls-closure-hash: 1f41fcfe22cb60af9adfbd28734e9e328d446cc76be6bca1a829c7c6b14dea66
DECLARE
    v_deleted_ids UUID[] := ARRAY[]::uuid[];
    v_inserted_ids UUID[] := ARRAY[]::uuid[];
    v_inserted_parents UUID[] := ARRAY[]::uuid[];
    v_moved_ids UUID[] := ARRAY[]::uuid[];
    v_moved_parents UUID[] := ARRAY[]::uuid[];
BEGIN
    IF TG_OP IN ('INSERT', 'UPDATE') THEN
        IF EXISTS (SELECT 1 FROM new_tbl AS n WHERE n."ID" = n."ParentID") THEN
            RAISE EXCEPTION 'Hierarchy cycle detected in MJ_BizApps_Forms: Form Categories (ParentID): a record cannot be its own ancestor.'
                USING ERRCODE = 'check_violation';
        END IF;
    END IF;

    IF TG_OP = 'DELETE' THEN
        SELECT COALESCE(array_agg(o."ID"), ARRAY[]::uuid[])
        INTO v_deleted_ids
        FROM old_tbl AS o;
    ELSIF TG_OP = 'INSERT' THEN
        SELECT
            COALESCE(array_agg(n."ID"), ARRAY[]::uuid[]),
            COALESCE(array_agg(n."ParentID"), ARRAY[]::uuid[])
        INTO v_inserted_ids, v_inserted_parents
        FROM new_tbl AS n;
    ELSIF TG_OP = 'UPDATE' THEN
        IF NOT EXISTS (
            SELECT 1
            FROM new_tbl AS n
            INNER JOIN old_tbl AS o ON o."ID" = n."ID"
            WHERE (n."ParentID") IS DISTINCT FROM (o."ParentID")
        ) THEN
            RETURN NULL;
        END IF;

        SELECT COALESCE(array_agg(o."ID"), ARRAY[]::uuid[])
        INTO v_deleted_ids
        FROM old_tbl AS o
        WHERE NOT EXISTS (SELECT 1 FROM new_tbl AS n WHERE n."ID" = o."ID");

        SELECT
            COALESCE(array_agg(n."ID"), ARRAY[]::uuid[]),
            COALESCE(array_agg(n."ParentID"), ARRAY[]::uuid[])
        INTO v_inserted_ids, v_inserted_parents
        FROM new_tbl AS n
        WHERE NOT EXISTS (SELECT 1 FROM old_tbl AS o WHERE o."ID" = n."ID");

        SELECT
            COALESCE(array_agg(n."ID"), ARRAY[]::uuid[]),
            COALESCE(array_agg(n."ParentID"), ARRAY[]::uuid[])
        INTO v_moved_ids, v_moved_parents
        FROM new_tbl AS n
        INNER JOIN old_tbl AS o ON o."ID" = n."ID"
        WHERE (n."ParentID") IS DISTINCT FROM (o."ParentID");
    END IF;

    IF COALESCE(array_length(v_deleted_ids, 1), 0) = 0
       AND COALESCE(array_length(v_inserted_ids, 1), 0) = 0
       AND COALESCE(array_length(v_moved_ids, 1), 0) = 0 THEN
        RETURN NULL;
    END IF;

    PERFORM ${mjSchema}."fn_mj_rls_apply_hierarchy_closure_delta"(
        '43ECBEA3-6CFC-480C-823F-96B5DB201FE7'::uuid,
        'Containment',
        32,
        'MJ_BizApps_Forms: Form Categories (ParentID)',
        v_deleted_ids,
        v_inserted_ids,
        v_inserted_parents,
        v_moved_ids,
        v_moved_parents
    );

    RETURN NULL;
END;
$fn$;

COMMENT ON FUNCTION ${flyway:defaultSchema}."trgFormCategory_ParentID_HierarchyClosure_func"() IS '@mj-rls-closure-hash: 1f41fcfe22cb60af9adfbd28734e9e328d446cc76be6bca1a829c7c6b14dea66';

REVOKE ALL ON FUNCTION ${flyway:defaultSchema}."trgFormCategory_ParentID_HierarchyClosure_func"() FROM PUBLIC;

DROP TRIGGER IF EXISTS "trgFormCategory_MaintainHierarchyClosure" ON ${flyway:defaultSchema}."FormCategory";

DROP TRIGGER IF EXISTS "trgFormCategory_MaintainHierarchyClosure_ins" ON ${flyway:defaultSchema}."FormCategory";

DROP TRIGGER IF EXISTS "trgFormCategory_MaintainHierarchyClosure_upd" ON ${flyway:defaultSchema}."FormCategory";

DROP TRIGGER IF EXISTS "trgFormCategory_MaintainHierarchyClosure_del" ON ${flyway:defaultSchema}."FormCategory";

DROP TRIGGER IF EXISTS "trgFormCategory_ParentID_HierarchyClosure_ins" ON ${flyway:defaultSchema}."FormCategory";

DROP TRIGGER IF EXISTS "trgFormCategory_ParentID_HierarchyClosure_upd" ON ${flyway:defaultSchema}."FormCategory";

DROP TRIGGER IF EXISTS "trgFormCategory_ParentID_HierarchyClosure_del" ON ${flyway:defaultSchema}."FormCategory";

CREATE TRIGGER "trgFormCategory_ParentID_HierarchyClosure_ins"
AFTER INSERT ON ${flyway:defaultSchema}."FormCategory"
REFERENCING NEW TABLE AS new_tbl
FOR EACH STATEMENT
EXECUTE FUNCTION ${flyway:defaultSchema}."trgFormCategory_ParentID_HierarchyClosure_func"();

CREATE TRIGGER "trgFormCategory_ParentID_HierarchyClosure_upd"
AFTER UPDATE ON ${flyway:defaultSchema}."FormCategory"
REFERENCING OLD TABLE AS old_tbl NEW TABLE AS new_tbl
FOR EACH STATEMENT
EXECUTE FUNCTION ${flyway:defaultSchema}."trgFormCategory_ParentID_HierarchyClosure_func"();

CREATE TRIGGER "trgFormCategory_ParentID_HierarchyClosure_del"
AFTER DELETE ON ${flyway:defaultSchema}."FormCategory"
REFERENCING OLD TABLE AS old_tbl
FOR EACH STATEMENT
EXECUTE FUNCTION ${flyway:defaultSchema}."trgFormCategory_ParentID_HierarchyClosure_func"();

DO $mj_rls_priv$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = 'mj_rls_bypass') THEN
        GRANT USAGE ON SCHEMA ${flyway:defaultSchema} TO "mj_rls_bypass";
        GRANT SELECT ON ${flyway:defaultSchema}."FormCategory" TO "mj_rls_bypass";
        IF pg_has_role(current_user, 'mj_rls_bypass', 'MEMBER') THEN
            ALTER FUNCTION ${flyway:defaultSchema}."trgFormCategory_ParentID_HierarchyClosure_func"() OWNER TO "mj_rls_bypass";
        END IF;
    END IF;
END $mj_rls_priv$;

CREATE OR REPLACE FUNCTION ${flyway:defaultSchema}."trgForm_ProjectEntityAccessPolicy_func"()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, ${mjSchema}, ${flyway:defaultSchema}, pg_temp
AS $fn$
-- @mj-rls-policy-hash: d210c7272e6535ca0fec9e3c07436129d2f5a4c2955a0735892bc810dbd55504
BEGIN
    IF TG_OP = 'DELETE' THEN
        DELETE FROM ${mjSchema}."RecordAccessGrant" AS rag
        WHERE rag."SourceEntityID" = 'C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8'::uuid
          AND rag."SourceKind" IN ('Owner')
          AND rag."SourceRecordKey" IN (SELECT DISTINCT (o."ID")::text FROM old_tbl AS o);
        RETURN NULL;
    END IF;

    IF TG_OP = 'UPDATE' THEN
        IF NOT EXISTS (
            SELECT 1 FROM new_tbl AS n INNER JOIN old_tbl AS o ON n."ID" = o."ID" WHERE n."ID" IS DISTINCT FROM o."ID" OR n."IsTemplate" IS DISTINCT FROM o."IsTemplate" OR n."OwnerUserID" IS DISTINCT FROM o."OwnerUserID" OR n."Status" IS DISTINCT FROM o."Status"
        ) THEN
            RETURN NULL;
        END IF;
        DELETE FROM ${mjSchema}."RecordAccessGrant" AS rag
        WHERE rag."SourceEntityID" = 'C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8'::uuid
          AND rag."SourceKind" IN ('Owner')
          AND rag."SourceRecordKey" IN (
              SELECT (o."ID")::text FROM old_tbl AS o
              UNION
              SELECT (n."ID")::text FROM new_tbl AS n
          );
    ELSE
        DELETE FROM ${mjSchema}."RecordAccessGrant" AS rag
        WHERE rag."SourceEntityID" = 'C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8'::uuid
          AND rag."SourceKind" IN ('Owner')
          AND rag."SourceRecordKey" IN (SELECT DISTINCT (n."ID")::text FROM new_tbl AS n);
    END IF;

    INSERT INTO ${mjSchema}."RecordAccessGrant"
        ("EntityID", "RecordUUID", "RecordKey", "PrincipalType", "PrincipalID",
         "CanRead", "CanUpdate", "CanDelete", "CanShare",
         "MaxVisibilityTier", "InheritUpHierarchy", "PropagatesToLinked",
         "SourceKind", "SourceEntityID", "SourceRecordKey", "ExpiresAt")
    SELECT
        u."EntityID",
        u."RecordUUID",
        u."RecordKey",
        u."PrincipalType",
        u."PrincipalID",
        BOOL_OR(u."CanRead"),
        BOOL_OR(u."CanUpdate"),
        BOOL_OR(u."CanDelete"),
        BOOL_OR(u."CanShare"),
        CAST(MAX(u."MaxVisibilityTier") AS SMALLINT),
        BOOL_OR(u."InheritUpHierarchy"),
        BOOL_OR(u."PropagatesToLinked"),
        u."SourceKind",
        u."SourceEntityID",
        u."SourceRecordKey",
        MAX(u."ExpiresAt")
    FROM (
        SELECT
            'C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8'::uuid AS "EntityID",
            i."ID" AS "RecordUUID",
            (i."ID")::text::varchar(350) AS "RecordKey",
            'User'::varchar(50) AS "PrincipalType",
            (i."OwnerUserID")::uuid AS "PrincipalID",
            TRUE AS "CanRead",
            TRUE AS "CanUpdate",
            TRUE AS "CanDelete",
            TRUE AS "CanShare",
            CAST(CASE i."Status" WHEN 'Archived' THEN 1 WHEN 'Draft' THEN 0 WHEN 'Published' THEN 1 ELSE 0 END AS SMALLINT) AS "MaxVisibilityTier",
            TRUE AS "InheritUpHierarchy",
            TRUE AS "PropagatesToLinked",
            'Owner'::varchar(30) AS "SourceKind",
            'C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8'::uuid AS "SourceEntityID",
            (i."ID")::text::varchar(250) AS "SourceRecordKey",
            NULL::timestamptz AS "ExpiresAt"
        FROM new_tbl AS i
        WHERE i."ID" IS NOT NULL
  AND char_length((i."ID")::text) > 0
  AND (i."OwnerUserID")::uuid IS NOT NULL
        UNION ALL
        SELECT
            'C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8'::uuid AS "EntityID",
            i."ID" AS "RecordUUID",
            (i."ID")::text::varchar(350) AS "RecordKey",
            'Public'::varchar(50) AS "PrincipalType",
            NULL::uuid AS "PrincipalID",
            TRUE AS "CanRead",
            FALSE AS "CanUpdate",
            FALSE AS "CanDelete",
            FALSE AS "CanShare",
            CAST(3 AS SMALLINT) AS "MaxVisibilityTier",
            FALSE AS "InheritUpHierarchy",
            TRUE AS "PropagatesToLinked",
            'Owner'::varchar(30) AS "SourceKind",
            'C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8'::uuid AS "SourceEntityID",
            (i."ID")::text::varchar(250) AS "SourceRecordKey",
            NULL::timestamptz AS "ExpiresAt"
        FROM new_tbl AS i
        WHERE i."ID" IS NOT NULL
  AND char_length((i."ID")::text) > 0
  AND (i."IsTemplate" = TRUE AND i."Status" = 'Published')
    ) AS u
    GROUP BY u."EntityID", u."RecordUUID", u."RecordKey", u."PrincipalType", u."PrincipalID", u."SourceKind", u."SourceEntityID", u."SourceRecordKey";

    RETURN NULL;
END;
$fn$;

COMMENT ON FUNCTION ${flyway:defaultSchema}."trgForm_ProjectEntityAccessPolicy_func"() IS '@mj-rls-policy-hash: d210c7272e6535ca0fec9e3c07436129d2f5a4c2955a0735892bc810dbd55504';

REVOKE ALL ON FUNCTION ${flyway:defaultSchema}."trgForm_ProjectEntityAccessPolicy_func"() FROM PUBLIC;

DROP TRIGGER IF EXISTS "trgForm_ProjectEntityAccessPolicy_ins" ON ${flyway:defaultSchema}."Form";

DROP TRIGGER IF EXISTS "trgForm_ProjectEntityAccessPolicy_upd" ON ${flyway:defaultSchema}."Form";

DROP TRIGGER IF EXISTS "trgForm_ProjectEntityAccessPolicy_del" ON ${flyway:defaultSchema}."Form";

CREATE TRIGGER "trgForm_ProjectEntityAccessPolicy_ins"
AFTER INSERT ON ${flyway:defaultSchema}."Form"
REFERENCING NEW TABLE AS new_tbl
FOR EACH STATEMENT
EXECUTE FUNCTION ${flyway:defaultSchema}."trgForm_ProjectEntityAccessPolicy_func"();

CREATE TRIGGER "trgForm_ProjectEntityAccessPolicy_upd"
AFTER UPDATE ON ${flyway:defaultSchema}."Form"
REFERENCING OLD TABLE AS old_tbl NEW TABLE AS new_tbl
FOR EACH STATEMENT
EXECUTE FUNCTION ${flyway:defaultSchema}."trgForm_ProjectEntityAccessPolicy_func"();

CREATE TRIGGER "trgForm_ProjectEntityAccessPolicy_del"
AFTER DELETE ON ${flyway:defaultSchema}."Form"
REFERENCING OLD TABLE AS old_tbl
FOR EACH STATEMENT
EXECUTE FUNCTION ${flyway:defaultSchema}."trgForm_ProjectEntityAccessPolicy_func"();

DO $mj_rls_priv$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = 'mj_rls_bypass') THEN
        GRANT USAGE ON SCHEMA ${flyway:defaultSchema} TO "mj_rls_bypass";
        GRANT SELECT ON ${flyway:defaultSchema}."Form" TO "mj_rls_bypass";
        IF pg_has_role(current_user, 'mj_rls_bypass', 'MEMBER') THEN
            ALTER FUNCTION ${flyway:defaultSchema}."trgForm_ProjectEntityAccessPolicy_func"() OWNER TO "mj_rls_bypass";
        END IF;
    END IF;
END $mj_rls_priv$;

CREATE OR REPLACE FUNCTION ${flyway:defaultSchema}."trgFormDistributionRecipient_ProjectEntityAccessPolicy_func"()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, ${mjSchema}, ${flyway:defaultSchema}, pg_temp
AS $fn$
-- @mj-rls-policy-hash: 6182eda0bbfc5259a7df1fabf52b58cdb3b0062ce74e950149f2e696e5bf945d
BEGIN
    IF TG_OP = 'DELETE' THEN
        DELETE FROM ${mjSchema}."RecordAccessGrant" AS rag
        WHERE rag."SourceEntityID" = (SELECT "ID" FROM ${mjSchema}."Entity" WHERE "BaseTable" = 'FormDistributionRecipient' AND LOWER("SchemaName") = LOWER('${flyway:defaultSchema}') LIMIT 1)
          AND rag."SourceKind" IN ('Owner', 'Team')
          AND rag."SourceRecordKey" IN (SELECT DISTINCT (o."ID")::text FROM old_tbl AS o);
        RETURN NULL;
    END IF;

    IF TG_OP = 'UPDATE' THEN
        IF NOT EXISTS (
            SELECT 1 FROM new_tbl AS n INNER JOIN old_tbl AS o ON n."ID" = o."ID" WHERE n."FormDistributionID" IS DISTINCT FROM o."FormDistributionID" OR n."FormResponseID" IS DISTINCT FROM o."FormResponseID" OR n."ID" IS DISTINCT FROM o."ID" OR n."PersonID" IS DISTINCT FROM o."PersonID" OR n."Status" IS DISTINCT FROM o."Status"
        ) THEN
            RETURN NULL;
        END IF;
        DELETE FROM ${mjSchema}."RecordAccessGrant" AS rag
        WHERE rag."SourceEntityID" = (SELECT "ID" FROM ${mjSchema}."Entity" WHERE "BaseTable" = 'FormDistributionRecipient' AND LOWER("SchemaName") = LOWER('${flyway:defaultSchema}') LIMIT 1)
          AND rag."SourceKind" IN ('Owner', 'Team')
          AND rag."SourceRecordKey" IN (
              SELECT (o."ID")::text FROM old_tbl AS o
              UNION
              SELECT (n."ID")::text FROM new_tbl AS n
          );
    ELSE
        DELETE FROM ${mjSchema}."RecordAccessGrant" AS rag
        WHERE rag."SourceEntityID" = (SELECT "ID" FROM ${mjSchema}."Entity" WHERE "BaseTable" = 'FormDistributionRecipient' AND LOWER("SchemaName") = LOWER('${flyway:defaultSchema}') LIMIT 1)
          AND rag."SourceKind" IN ('Owner', 'Team')
          AND rag."SourceRecordKey" IN (SELECT DISTINCT (n."ID")::text FROM new_tbl AS n);
    END IF;

    INSERT INTO ${mjSchema}."RecordAccessGrant"
        ("EntityID", "RecordUUID", "RecordKey", "PrincipalType", "PrincipalID",
         "CanRead", "CanUpdate", "CanDelete", "CanShare",
         "MaxVisibilityTier", "InheritUpHierarchy", "PropagatesToLinked",
         "SourceKind", "SourceEntityID", "SourceRecordKey", "ExpiresAt")
    SELECT
        u."EntityID",
        u."RecordUUID",
        u."RecordKey",
        u."PrincipalType",
        u."PrincipalID",
        BOOL_OR(u."CanRead"),
        BOOL_OR(u."CanUpdate"),
        BOOL_OR(u."CanDelete"),
        BOOL_OR(u."CanShare"),
        CAST(MAX(u."MaxVisibilityTier") AS SMALLINT),
        BOOL_OR(u."InheritUpHierarchy"),
        BOOL_OR(u."PropagatesToLinked"),
        u."SourceKind",
        u."SourceEntityID",
        u."SourceRecordKey",
        MAX(u."ExpiresAt")
    FROM (
        SELECT
            (SELECT "ID" FROM ${mjSchema}."Entity" WHERE "BaseTable" = 'FormDistributionRecipient' AND LOWER("SchemaName") = LOWER('${flyway:defaultSchema}') LIMIT 1) AS "EntityID",
            i."ID" AS "RecordUUID",
            (i."ID")::text::varchar(350) AS "RecordKey",
            'Person'::varchar(50) AS "PrincipalType",
            (i."PersonID")::uuid AS "PrincipalID",
            TRUE AS "CanRead",
            FALSE AS "CanUpdate",
            FALSE AS "CanDelete",
            FALSE AS "CanShare",
            CAST(0 AS SMALLINT) AS "MaxVisibilityTier",
            FALSE AS "InheritUpHierarchy",
            FALSE AS "PropagatesToLinked",
            'Owner'::varchar(30) AS "SourceKind",
            (SELECT "ID" FROM ${mjSchema}."Entity" WHERE "BaseTable" = 'FormDistributionRecipient' AND LOWER("SchemaName") = LOWER('${flyway:defaultSchema}') LIMIT 1) AS "SourceEntityID",
            (i."ID")::text::varchar(250) AS "SourceRecordKey",
            NULL::timestamptz AS "ExpiresAt"
        FROM new_tbl AS i
        WHERE i."ID" IS NOT NULL
  AND char_length((i."ID")::text) > 0
  AND (i."PersonID")::uuid IS NOT NULL
  AND (i."Status" <> 'Revoked')
        UNION ALL
        SELECT
            '1FC60BDA-25B8-473B-ACE5-1238670D3535'::uuid AS "EntityID",
            i."FormDistributionID" AS "RecordUUID",
            (i."FormDistributionID")::text::varchar(350) AS "RecordKey",
            'Person'::varchar(50) AS "PrincipalType",
            (i."PersonID")::uuid AS "PrincipalID",
            TRUE AS "CanRead",
            FALSE AS "CanUpdate",
            FALSE AS "CanDelete",
            FALSE AS "CanShare",
            CAST(2 AS SMALLINT) AS "MaxVisibilityTier",
            FALSE AS "InheritUpHierarchy",
            FALSE AS "PropagatesToLinked",
            'Team'::varchar(30) AS "SourceKind",
            (SELECT "ID" FROM ${mjSchema}."Entity" WHERE "BaseTable" = 'FormDistributionRecipient' AND LOWER("SchemaName") = LOWER('${flyway:defaultSchema}') LIMIT 1) AS "SourceEntityID",
            (i."ID")::text::varchar(250) AS "SourceRecordKey",
            NULL::timestamptz AS "ExpiresAt"
        FROM new_tbl AS i
        WHERE i."FormDistributionID" IS NOT NULL
  AND char_length((i."FormDistributionID")::text) > 0
  AND (i."PersonID")::uuid IS NOT NULL
  AND (i."Status" <> 'Revoked')
        UNION ALL
        SELECT
            '63600739-7165-4BDC-B7D7-19A1B1951DFA'::uuid AS "EntityID",
            i."FormResponseID" AS "RecordUUID",
            (i."FormResponseID")::text::varchar(350) AS "RecordKey",
            'Person'::varchar(50) AS "PrincipalType",
            (i."PersonID")::uuid AS "PrincipalID",
            TRUE AS "CanRead",
            TRUE AS "CanUpdate",
            FALSE AS "CanDelete",
            FALSE AS "CanShare",
            CAST(0 AS SMALLINT) AS "MaxVisibilityTier",
            FALSE AS "InheritUpHierarchy",
            TRUE AS "PropagatesToLinked",
            'Team'::varchar(30) AS "SourceKind",
            (SELECT "ID" FROM ${mjSchema}."Entity" WHERE "BaseTable" = 'FormDistributionRecipient' AND LOWER("SchemaName") = LOWER('${flyway:defaultSchema}') LIMIT 1) AS "SourceEntityID",
            (i."ID")::text::varchar(250) AS "SourceRecordKey",
            NULL::timestamptz AS "ExpiresAt"
        FROM new_tbl AS i
        WHERE i."FormResponseID" IS NOT NULL
  AND char_length((i."FormResponseID")::text) > 0
  AND (i."PersonID")::uuid IS NOT NULL
  AND (i."Status" <> 'Revoked')
    ) AS u
    GROUP BY u."EntityID", u."RecordUUID", u."RecordKey", u."PrincipalType", u."PrincipalID", u."SourceKind", u."SourceEntityID", u."SourceRecordKey";

    RETURN NULL;
END;
$fn$;

COMMENT ON FUNCTION ${flyway:defaultSchema}."trgFormDistributionRecipient_ProjectEntityAccessPolicy_func"() IS '@mj-rls-policy-hash: 6182eda0bbfc5259a7df1fabf52b58cdb3b0062ce74e950149f2e696e5bf945d';

REVOKE ALL ON FUNCTION ${flyway:defaultSchema}."trgFormDistributionRecipient_ProjectEntityAccessPolicy_func"() FROM PUBLIC;

DROP TRIGGER IF EXISTS "trgFormDistributionRecipient_ProjectEntityAccessPolicy_ins" ON ${flyway:defaultSchema}."FormDistributionRecipient";

DROP TRIGGER IF EXISTS "trgFormDistributionRecipient_ProjectEntityAccessPolicy_upd" ON ${flyway:defaultSchema}."FormDistributionRecipient";

DROP TRIGGER IF EXISTS "trgFormDistributionRecipient_ProjectEntityAccessPolicy_del" ON ${flyway:defaultSchema}."FormDistributionRecipient";

CREATE TRIGGER "trgFormDistributionRecipient_ProjectEntityAccessPolicy_ins"
AFTER INSERT ON ${flyway:defaultSchema}."FormDistributionRecipient"
REFERENCING NEW TABLE AS new_tbl
FOR EACH STATEMENT
EXECUTE FUNCTION ${flyway:defaultSchema}."trgFormDistributionRecipient_ProjectEntityAccessPolicy_func"();

CREATE TRIGGER "trgFormDistributionRecipient_ProjectEntityAccessPolicy_upd"
AFTER UPDATE ON ${flyway:defaultSchema}."FormDistributionRecipient"
REFERENCING OLD TABLE AS old_tbl NEW TABLE AS new_tbl
FOR EACH STATEMENT
EXECUTE FUNCTION ${flyway:defaultSchema}."trgFormDistributionRecipient_ProjectEntityAccessPolicy_func"();

CREATE TRIGGER "trgFormDistributionRecipient_ProjectEntityAccessPolicy_del"
AFTER DELETE ON ${flyway:defaultSchema}."FormDistributionRecipient"
REFERENCING OLD TABLE AS old_tbl
FOR EACH STATEMENT
EXECUTE FUNCTION ${flyway:defaultSchema}."trgFormDistributionRecipient_ProjectEntityAccessPolicy_func"();

DO $mj_rls_priv$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = 'mj_rls_bypass') THEN
        GRANT USAGE ON SCHEMA ${flyway:defaultSchema} TO "mj_rls_bypass";
        GRANT SELECT ON ${flyway:defaultSchema}."FormDistributionRecipient" TO "mj_rls_bypass";
        IF pg_has_role(current_user, 'mj_rls_bypass', 'MEMBER') THEN
            ALTER FUNCTION ${flyway:defaultSchema}."trgFormDistributionRecipient_ProjectEntityAccessPolicy_func"() OWNER TO "mj_rls_bypass";
        END IF;
    END IF;
END $mj_rls_priv$;

CREATE OR REPLACE FUNCTION ${flyway:defaultSchema}."trgFormResponse_ProjectEntityAccessPolicy_func"()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, ${mjSchema}, ${flyway:defaultSchema}, pg_temp
AS $fn$
-- @mj-rls-policy-hash: 6002a7821b1d177c2ff7049b3b22abff89d45229b8fb94bd6104671b2bce5bbb
BEGIN
    IF TG_OP = 'DELETE' THEN
        DELETE FROM ${mjSchema}."RecordAccessGrant" AS rag
        WHERE rag."SourceEntityID" = '63600739-7165-4BDC-B7D7-19A1B1951DFA'::uuid
          AND rag."SourceKind" IN ('Owner')
          AND rag."SourceRecordKey" IN (SELECT DISTINCT (o."ID")::text FROM old_tbl AS o);
        RETURN NULL;
    END IF;

    IF TG_OP = 'UPDATE' THEN
        IF NOT EXISTS (
            SELECT 1 FROM new_tbl AS n INNER JOIN old_tbl AS o ON n."ID" = o."ID" WHERE n."ID" IS DISTINCT FROM o."ID" OR n."RespondentPersonID" IS DISTINCT FROM o."RespondentPersonID"
        ) THEN
            RETURN NULL;
        END IF;
        DELETE FROM ${mjSchema}."RecordAccessGrant" AS rag
        WHERE rag."SourceEntityID" = '63600739-7165-4BDC-B7D7-19A1B1951DFA'::uuid
          AND rag."SourceKind" IN ('Owner')
          AND rag."SourceRecordKey" IN (
              SELECT (o."ID")::text FROM old_tbl AS o
              UNION
              SELECT (n."ID")::text FROM new_tbl AS n
          );
    ELSE
        DELETE FROM ${mjSchema}."RecordAccessGrant" AS rag
        WHERE rag."SourceEntityID" = '63600739-7165-4BDC-B7D7-19A1B1951DFA'::uuid
          AND rag."SourceKind" IN ('Owner')
          AND rag."SourceRecordKey" IN (SELECT DISTINCT (n."ID")::text FROM new_tbl AS n);
    END IF;

    INSERT INTO ${mjSchema}."RecordAccessGrant"
        ("EntityID", "RecordUUID", "RecordKey", "PrincipalType", "PrincipalID",
         "CanRead", "CanUpdate", "CanDelete", "CanShare",
         "MaxVisibilityTier", "InheritUpHierarchy", "PropagatesToLinked",
         "SourceKind", "SourceEntityID", "SourceRecordKey", "ExpiresAt")
    SELECT
        u."EntityID",
        u."RecordUUID",
        u."RecordKey",
        u."PrincipalType",
        u."PrincipalID",
        BOOL_OR(u."CanRead"),
        BOOL_OR(u."CanUpdate"),
        BOOL_OR(u."CanDelete"),
        BOOL_OR(u."CanShare"),
        CAST(MAX(u."MaxVisibilityTier") AS SMALLINT),
        BOOL_OR(u."InheritUpHierarchy"),
        BOOL_OR(u."PropagatesToLinked"),
        u."SourceKind",
        u."SourceEntityID",
        u."SourceRecordKey",
        MAX(u."ExpiresAt")
    FROM (
        SELECT
            '63600739-7165-4BDC-B7D7-19A1B1951DFA'::uuid AS "EntityID",
            i."ID" AS "RecordUUID",
            (i."ID")::text::varchar(350) AS "RecordKey",
            'Person'::varchar(50) AS "PrincipalType",
            (i."RespondentPersonID")::uuid AS "PrincipalID",
            TRUE AS "CanRead",
            TRUE AS "CanUpdate",
            FALSE AS "CanDelete",
            FALSE AS "CanShare",
            CAST(0 AS SMALLINT) AS "MaxVisibilityTier",
            FALSE AS "InheritUpHierarchy",
            TRUE AS "PropagatesToLinked",
            'Owner'::varchar(30) AS "SourceKind",
            '63600739-7165-4BDC-B7D7-19A1B1951DFA'::uuid AS "SourceEntityID",
            (i."ID")::text::varchar(250) AS "SourceRecordKey",
            NULL::timestamptz AS "ExpiresAt"
        FROM new_tbl AS i
        WHERE i."ID" IS NOT NULL
  AND char_length((i."ID")::text) > 0
  AND (i."RespondentPersonID")::uuid IS NOT NULL
    ) AS u
    GROUP BY u."EntityID", u."RecordUUID", u."RecordKey", u."PrincipalType", u."PrincipalID", u."SourceKind", u."SourceEntityID", u."SourceRecordKey";

    RETURN NULL;
END;
$fn$;

COMMENT ON FUNCTION ${flyway:defaultSchema}."trgFormResponse_ProjectEntityAccessPolicy_func"() IS '@mj-rls-policy-hash: 6002a7821b1d177c2ff7049b3b22abff89d45229b8fb94bd6104671b2bce5bbb';

REVOKE ALL ON FUNCTION ${flyway:defaultSchema}."trgFormResponse_ProjectEntityAccessPolicy_func"() FROM PUBLIC;

DROP TRIGGER IF EXISTS "trgFormResponse_ProjectEntityAccessPolicy_ins" ON ${flyway:defaultSchema}."FormResponse";

DROP TRIGGER IF EXISTS "trgFormResponse_ProjectEntityAccessPolicy_upd" ON ${flyway:defaultSchema}."FormResponse";

DROP TRIGGER IF EXISTS "trgFormResponse_ProjectEntityAccessPolicy_del" ON ${flyway:defaultSchema}."FormResponse";

CREATE TRIGGER "trgFormResponse_ProjectEntityAccessPolicy_ins"
AFTER INSERT ON ${flyway:defaultSchema}."FormResponse"
REFERENCING NEW TABLE AS new_tbl
FOR EACH STATEMENT
EXECUTE FUNCTION ${flyway:defaultSchema}."trgFormResponse_ProjectEntityAccessPolicy_func"();

CREATE TRIGGER "trgFormResponse_ProjectEntityAccessPolicy_upd"
AFTER UPDATE ON ${flyway:defaultSchema}."FormResponse"
REFERENCING OLD TABLE AS old_tbl NEW TABLE AS new_tbl
FOR EACH STATEMENT
EXECUTE FUNCTION ${flyway:defaultSchema}."trgFormResponse_ProjectEntityAccessPolicy_func"();

CREATE TRIGGER "trgFormResponse_ProjectEntityAccessPolicy_del"
AFTER DELETE ON ${flyway:defaultSchema}."FormResponse"
REFERENCING OLD TABLE AS old_tbl
FOR EACH STATEMENT
EXECUTE FUNCTION ${flyway:defaultSchema}."trgFormResponse_ProjectEntityAccessPolicy_func"();

DO $mj_rls_priv$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = 'mj_rls_bypass') THEN
        GRANT USAGE ON SCHEMA ${flyway:defaultSchema} TO "mj_rls_bypass";
        GRANT SELECT ON ${flyway:defaultSchema}."FormResponse" TO "mj_rls_bypass";
        IF pg_has_role(current_user, 'mj_rls_bypass', 'MEMBER') THEN
            ALTER FUNCTION ${flyway:defaultSchema}."trgFormResponse_ProjectEntityAccessPolicy_func"() OWNER TO "mj_rls_bypass";
        END IF;
    END IF;
END $mj_rls_priv$;

CREATE OR REPLACE FUNCTION ${flyway:defaultSchema}."trgFormUpload_ProjectEntityAccessPolicy_func"()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, ${mjSchema}, ${flyway:defaultSchema}, pg_temp
AS $fn$
-- @mj-rls-policy-hash: 705ef013df7dbbfc54e59da100f43c65389100ea42a526c5e649af7197ac9345
BEGIN
    IF TG_OP = 'DELETE' THEN
        DELETE FROM ${mjSchema}."RecordAccessGrant" AS rag
        WHERE rag."SourceEntityID" = '890AE739-1A57-4070-9358-D1788CC2C4C0'::uuid
          AND rag."SourceKind" IN ('Owner')
          AND rag."SourceRecordKey" IN (SELECT DISTINCT (o."ID")::text FROM old_tbl AS o);
        RETURN NULL;
    END IF;

    IF TG_OP = 'UPDATE' THEN
        IF NOT EXISTS (
            SELECT 1 FROM new_tbl AS n INNER JOIN old_tbl AS o ON n."ID" = o."ID" WHERE n."ID" IS DISTINCT FROM o."ID" OR n."UploadedByUserID" IS DISTINCT FROM o."UploadedByUserID"
        ) THEN
            RETURN NULL;
        END IF;
        DELETE FROM ${mjSchema}."RecordAccessGrant" AS rag
        WHERE rag."SourceEntityID" = '890AE739-1A57-4070-9358-D1788CC2C4C0'::uuid
          AND rag."SourceKind" IN ('Owner')
          AND rag."SourceRecordKey" IN (
              SELECT (o."ID")::text FROM old_tbl AS o
              UNION
              SELECT (n."ID")::text FROM new_tbl AS n
          );
    ELSE
        DELETE FROM ${mjSchema}."RecordAccessGrant" AS rag
        WHERE rag."SourceEntityID" = '890AE739-1A57-4070-9358-D1788CC2C4C0'::uuid
          AND rag."SourceKind" IN ('Owner')
          AND rag."SourceRecordKey" IN (SELECT DISTINCT (n."ID")::text FROM new_tbl AS n);
    END IF;

    INSERT INTO ${mjSchema}."RecordAccessGrant"
        ("EntityID", "RecordUUID", "RecordKey", "PrincipalType", "PrincipalID",
         "CanRead", "CanUpdate", "CanDelete", "CanShare",
         "MaxVisibilityTier", "InheritUpHierarchy", "PropagatesToLinked",
         "SourceKind", "SourceEntityID", "SourceRecordKey", "ExpiresAt")
    SELECT
        u."EntityID",
        u."RecordUUID",
        u."RecordKey",
        u."PrincipalType",
        u."PrincipalID",
        BOOL_OR(u."CanRead"),
        BOOL_OR(u."CanUpdate"),
        BOOL_OR(u."CanDelete"),
        BOOL_OR(u."CanShare"),
        CAST(MAX(u."MaxVisibilityTier") AS SMALLINT),
        BOOL_OR(u."InheritUpHierarchy"),
        BOOL_OR(u."PropagatesToLinked"),
        u."SourceKind",
        u."SourceEntityID",
        u."SourceRecordKey",
        MAX(u."ExpiresAt")
    FROM (
        SELECT
            '890AE739-1A57-4070-9358-D1788CC2C4C0'::uuid AS "EntityID",
            i."ID" AS "RecordUUID",
            (i."ID")::text::varchar(350) AS "RecordKey",
            'User'::varchar(50) AS "PrincipalType",
            (i."UploadedByUserID")::uuid AS "PrincipalID",
            TRUE AS "CanRead",
            FALSE AS "CanUpdate",
            FALSE AS "CanDelete",
            FALSE AS "CanShare",
            CAST(0 AS SMALLINT) AS "MaxVisibilityTier",
            TRUE AS "InheritUpHierarchy",
            FALSE AS "PropagatesToLinked",
            'Owner'::varchar(30) AS "SourceKind",
            '890AE739-1A57-4070-9358-D1788CC2C4C0'::uuid AS "SourceEntityID",
            (i."ID")::text::varchar(250) AS "SourceRecordKey",
            NULL::timestamptz AS "ExpiresAt"
        FROM new_tbl AS i
        WHERE i."ID" IS NOT NULL
  AND char_length((i."ID")::text) > 0
  AND (i."UploadedByUserID")::uuid IS NOT NULL
    ) AS u
    GROUP BY u."EntityID", u."RecordUUID", u."RecordKey", u."PrincipalType", u."PrincipalID", u."SourceKind", u."SourceEntityID", u."SourceRecordKey";

    RETURN NULL;
END;
$fn$;

COMMENT ON FUNCTION ${flyway:defaultSchema}."trgFormUpload_ProjectEntityAccessPolicy_func"() IS '@mj-rls-policy-hash: 705ef013df7dbbfc54e59da100f43c65389100ea42a526c5e649af7197ac9345';

REVOKE ALL ON FUNCTION ${flyway:defaultSchema}."trgFormUpload_ProjectEntityAccessPolicy_func"() FROM PUBLIC;

DROP TRIGGER IF EXISTS "trgFormUpload_ProjectEntityAccessPolicy_ins" ON ${flyway:defaultSchema}."FormUpload";

DROP TRIGGER IF EXISTS "trgFormUpload_ProjectEntityAccessPolicy_upd" ON ${flyway:defaultSchema}."FormUpload";

DROP TRIGGER IF EXISTS "trgFormUpload_ProjectEntityAccessPolicy_del" ON ${flyway:defaultSchema}."FormUpload";

CREATE TRIGGER "trgFormUpload_ProjectEntityAccessPolicy_ins"
AFTER INSERT ON ${flyway:defaultSchema}."FormUpload"
REFERENCING NEW TABLE AS new_tbl
FOR EACH STATEMENT
EXECUTE FUNCTION ${flyway:defaultSchema}."trgFormUpload_ProjectEntityAccessPolicy_func"();

CREATE TRIGGER "trgFormUpload_ProjectEntityAccessPolicy_upd"
AFTER UPDATE ON ${flyway:defaultSchema}."FormUpload"
REFERENCING OLD TABLE AS old_tbl NEW TABLE AS new_tbl
FOR EACH STATEMENT
EXECUTE FUNCTION ${flyway:defaultSchema}."trgFormUpload_ProjectEntityAccessPolicy_func"();

CREATE TRIGGER "trgFormUpload_ProjectEntityAccessPolicy_del"
AFTER DELETE ON ${flyway:defaultSchema}."FormUpload"
REFERENCING OLD TABLE AS old_tbl
FOR EACH STATEMENT
EXECUTE FUNCTION ${flyway:defaultSchema}."trgFormUpload_ProjectEntityAccessPolicy_func"();

DO $mj_rls_priv$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = 'mj_rls_bypass') THEN
        GRANT USAGE ON SCHEMA ${flyway:defaultSchema} TO "mj_rls_bypass";
        GRANT SELECT ON ${flyway:defaultSchema}."FormUpload" TO "mj_rls_bypass";
        IF pg_has_role(current_user, 'mj_rls_bypass', 'MEMBER') THEN
            ALTER FUNCTION ${flyway:defaultSchema}."trgFormUpload_ProjectEntityAccessPolicy_func"() OWNER TO "mj_rls_bypass";
        END IF;
    END IF;
END $mj_rls_priv$;


-- 5. Atomic Backfill, Permission Binding & Fail-Closed RecordAccessModel Flip

DO $mj_backfill$
BEGIN

-- Backfill policy: Forms: Owner User
INSERT INTO ${mjSchema}."RecordAccessGrant"
    ("EntityID", "RecordUUID", "RecordKey", "PrincipalType", "PrincipalID",
     "CanRead", "CanUpdate", "CanDelete", "CanShare",
     "MaxVisibilityTier", "InheritUpHierarchy", "PropagatesToLinked",
     "SourceKind", "SourceEntityID", "SourceRecordKey", "ExpiresAt")
SELECT
    'C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8'::uuid,
    s."ID",
    LOWER(s."ID"::text),
    'User',
    s."OwnerUserID",
    TRUE, TRUE, TRUE, TRUE,
    CAST(CASE s."Status" WHEN 'Archived' THEN 1 WHEN 'Draft' THEN 0 WHEN 'Published' THEN 1 ELSE 0 END AS SMALLINT),
    TRUE, TRUE,
    'Owner',
    'C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8'::uuid,
    LOWER(s."ID"::text),
    NULL::timestamptz
FROM ${flyway:defaultSchema}."Form" AS s
WHERE s."ID" IS NOT NULL
  AND s."OwnerUserID" IS NOT NULL
  AND NOT EXISTS (
      SELECT 1 FROM ${mjSchema}."RecordAccessGrant" AS ex
      WHERE ex."EntityID" = 'C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8'::uuid
        AND ex."RecordKey" = LOWER(s."ID"::text)
        AND ex."PrincipalType" = 'User'
        AND ex."PrincipalID" = s."OwnerUserID"
        AND ex."SourceKind" = 'Owner'
        AND ex."SourceEntityID" = 'C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8'::uuid
        AND ex."SourceRecordKey" = LOWER(s."ID"::text)
  );

-- Backfill policy: Forms: Published Template Public
INSERT INTO ${mjSchema}."RecordAccessGrant"
    ("EntityID", "RecordUUID", "RecordKey", "PrincipalType", "PrincipalID",
     "CanRead", "CanUpdate", "CanDelete", "CanShare",
     "MaxVisibilityTier", "InheritUpHierarchy", "PropagatesToLinked",
     "SourceKind", "SourceEntityID", "SourceRecordKey", "ExpiresAt")
SELECT
    'C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8'::uuid,
    s."ID",
    LOWER(s."ID"::text),
    'Public',
    NULL::uuid,
    TRUE, FALSE, FALSE, FALSE,
    CAST(3 AS SMALLINT),
    FALSE, TRUE,
    'Owner',
    'C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8'::uuid,
    LOWER(s."ID"::text),
    NULL::timestamptz
FROM ${flyway:defaultSchema}."Form" AS s
WHERE s."ID" IS NOT NULL
  AND s."IsTemplate" = TRUE
  AND s."Status" = 'Published'
  AND NOT EXISTS (
      SELECT 1 FROM ${mjSchema}."RecordAccessGrant" AS ex
      WHERE ex."EntityID" = 'C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8'::uuid
        AND ex."RecordKey" = LOWER(s."ID"::text)
        AND ex."PrincipalType" = 'Public'
        AND ex."PrincipalID" IS NULL
        AND ex."SourceKind" = 'Owner'
        AND ex."SourceEntityID" = 'C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8'::uuid
        AND ex."SourceRecordKey" = LOWER(s."ID"::text)
  );

-- Backfill policy: FormDistributions: Active Recipient TeamJoin
INSERT INTO ${mjSchema}."RecordAccessGrant"
    ("EntityID", "RecordUUID", "RecordKey", "PrincipalType", "PrincipalID",
     "CanRead", "CanUpdate", "CanDelete", "CanShare",
     "MaxVisibilityTier", "InheritUpHierarchy", "PropagatesToLinked",
     "SourceKind", "SourceEntityID", "SourceRecordKey", "ExpiresAt")
SELECT
    '1FC60BDA-25B8-473B-ACE5-1238670D3535'::uuid,
    s."FormDistributionID",
    LOWER(s."FormDistributionID"::text),
    'Person',
    s."PersonID",
    TRUE, FALSE, FALSE, FALSE,
    CAST(2 AS SMALLINT),
    FALSE, FALSE,
    'Team',
    (SELECT "ID" FROM ${mjSchema}."Entity" WHERE "BaseTable" = 'FormDistributionRecipient' AND LOWER("SchemaName") = LOWER('${flyway:defaultSchema}') LIMIT 1),
    LOWER(s."ID"::text),
    NULL::timestamptz
FROM ${flyway:defaultSchema}."FormDistributionRecipient" AS s
WHERE s."FormDistributionID" IS NOT NULL
  AND s."PersonID" IS NOT NULL
  AND s."Status" <> 'Revoked'
  AND NOT EXISTS (
      SELECT 1 FROM ${mjSchema}."RecordAccessGrant" AS ex
      WHERE ex."EntityID" = '1FC60BDA-25B8-473B-ACE5-1238670D3535'::uuid
        AND ex."RecordKey" = LOWER(s."FormDistributionID"::text)
        AND ex."PrincipalType" = 'Person'
        AND ex."PrincipalID" = s."PersonID"
        AND ex."SourceKind" = 'Team'
        AND ex."SourceEntityID" = (SELECT "ID" FROM ${mjSchema}."Entity" WHERE "BaseTable" = 'FormDistributionRecipient' AND LOWER("SchemaName") = LOWER('${flyway:defaultSchema}') LIMIT 1)
        AND ex."SourceRecordKey" = LOWER(s."ID"::text)
  );

-- Backfill policy: FormDistributionRecipients: Subject Person
INSERT INTO ${mjSchema}."RecordAccessGrant"
    ("EntityID", "RecordUUID", "RecordKey", "PrincipalType", "PrincipalID",
     "CanRead", "CanUpdate", "CanDelete", "CanShare",
     "MaxVisibilityTier", "InheritUpHierarchy", "PropagatesToLinked",
     "SourceKind", "SourceEntityID", "SourceRecordKey", "ExpiresAt")
SELECT
    (SELECT "ID" FROM ${mjSchema}."Entity" WHERE "BaseTable" = 'FormDistributionRecipient' AND LOWER("SchemaName") = LOWER('${flyway:defaultSchema}') LIMIT 1),
    s."ID",
    LOWER(s."ID"::text),
    'Person',
    s."PersonID",
    TRUE, FALSE, FALSE, FALSE,
    CAST(0 AS SMALLINT),
    FALSE, FALSE,
    'Owner',
    (SELECT "ID" FROM ${mjSchema}."Entity" WHERE "BaseTable" = 'FormDistributionRecipient' AND LOWER("SchemaName") = LOWER('${flyway:defaultSchema}') LIMIT 1),
    LOWER(s."ID"::text),
    NULL::timestamptz
FROM ${flyway:defaultSchema}."FormDistributionRecipient" AS s
WHERE s."ID" IS NOT NULL
  AND s."PersonID" IS NOT NULL
  AND s."Status" <> 'Revoked'
  AND NOT EXISTS (
      SELECT 1 FROM ${mjSchema}."RecordAccessGrant" AS ex
      WHERE ex."EntityID" = (SELECT "ID" FROM ${mjSchema}."Entity" WHERE "BaseTable" = 'FormDistributionRecipient' AND LOWER("SchemaName") = LOWER('${flyway:defaultSchema}') LIMIT 1)
        AND ex."RecordKey" = LOWER(s."ID"::text)
        AND ex."PrincipalType" = 'Person'
        AND ex."PrincipalID" = s."PersonID"
        AND ex."SourceKind" = 'Owner'
        AND ex."SourceEntityID" = (SELECT "ID" FROM ${mjSchema}."Entity" WHERE "BaseTable" = 'FormDistributionRecipient' AND LOWER("SchemaName") = LOWER('${flyway:defaultSchema}') LIMIT 1)
        AND ex."SourceRecordKey" = LOWER(s."ID"::text)
  );

-- Backfill policy: FormResponses: Respondent Person Owner
INSERT INTO ${mjSchema}."RecordAccessGrant"
    ("EntityID", "RecordUUID", "RecordKey", "PrincipalType", "PrincipalID",
     "CanRead", "CanUpdate", "CanDelete", "CanShare",
     "MaxVisibilityTier", "InheritUpHierarchy", "PropagatesToLinked",
     "SourceKind", "SourceEntityID", "SourceRecordKey", "ExpiresAt")
SELECT
    '63600739-7165-4BDC-B7D7-19A1B1951DFA'::uuid,
    s."ID",
    LOWER(s."ID"::text),
    'Person',
    s."RespondentPersonID",
    TRUE, TRUE, FALSE, FALSE,
    CAST(0 AS SMALLINT),
    FALSE, TRUE,
    'Owner',
    '63600739-7165-4BDC-B7D7-19A1B1951DFA'::uuid,
    LOWER(s."ID"::text),
    NULL::timestamptz
FROM ${flyway:defaultSchema}."FormResponse" AS s
WHERE s."ID" IS NOT NULL
  AND s."RespondentPersonID" IS NOT NULL
  AND NOT EXISTS (
      SELECT 1 FROM ${mjSchema}."RecordAccessGrant" AS ex
      WHERE ex."EntityID" = '63600739-7165-4BDC-B7D7-19A1B1951DFA'::uuid
        AND ex."RecordKey" = LOWER(s."ID"::text)
        AND ex."PrincipalType" = 'Person'
        AND ex."PrincipalID" = s."RespondentPersonID"
        AND ex."SourceKind" = 'Owner'
        AND ex."SourceEntityID" = '63600739-7165-4BDC-B7D7-19A1B1951DFA'::uuid
        AND ex."SourceRecordKey" = LOWER(s."ID"::text)
  );

-- Backfill policy: FormResponses: Recipient Person TeamJoin
INSERT INTO ${mjSchema}."RecordAccessGrant"
    ("EntityID", "RecordUUID", "RecordKey", "PrincipalType", "PrincipalID",
     "CanRead", "CanUpdate", "CanDelete", "CanShare",
     "MaxVisibilityTier", "InheritUpHierarchy", "PropagatesToLinked",
     "SourceKind", "SourceEntityID", "SourceRecordKey", "ExpiresAt")
SELECT
    '63600739-7165-4BDC-B7D7-19A1B1951DFA'::uuid,
    s."FormResponseID",
    LOWER(s."FormResponseID"::text),
    'Person',
    s."PersonID",
    TRUE, TRUE, FALSE, FALSE,
    CAST(0 AS SMALLINT),
    FALSE, TRUE,
    'Team',
    (SELECT "ID" FROM ${mjSchema}."Entity" WHERE "BaseTable" = 'FormDistributionRecipient' AND LOWER("SchemaName") = LOWER('${flyway:defaultSchema}') LIMIT 1),
    LOWER(s."ID"::text),
    NULL::timestamptz
FROM ${flyway:defaultSchema}."FormDistributionRecipient" AS s
WHERE s."FormResponseID" IS NOT NULL
  AND s."PersonID" IS NOT NULL
  AND s."Status" <> 'Revoked'
  AND NOT EXISTS (
      SELECT 1 FROM ${mjSchema}."RecordAccessGrant" AS ex
      WHERE ex."EntityID" = '63600739-7165-4BDC-B7D7-19A1B1951DFA'::uuid
        AND ex."RecordKey" = LOWER(s."FormResponseID"::text)
        AND ex."PrincipalType" = 'Person'
        AND ex."PrincipalID" = s."PersonID"
        AND ex."SourceKind" = 'Team'
        AND ex."SourceEntityID" = (SELECT "ID" FROM ${mjSchema}."Entity" WHERE "BaseTable" = 'FormDistributionRecipient' AND LOWER("SchemaName") = LOWER('${flyway:defaultSchema}') LIMIT 1)
        AND ex."SourceRecordKey" = LOWER(s."ID"::text)
  );

-- Backfill policy: FormUploads: Uploader User Owner
INSERT INTO ${mjSchema}."RecordAccessGrant"
    ("EntityID", "RecordUUID", "RecordKey", "PrincipalType", "PrincipalID",
     "CanRead", "CanUpdate", "CanDelete", "CanShare",
     "MaxVisibilityTier", "InheritUpHierarchy", "PropagatesToLinked",
     "SourceKind", "SourceEntityID", "SourceRecordKey", "ExpiresAt")
SELECT
    '890AE739-1A57-4070-9358-D1788CC2C4C0'::uuid,
    s."ID",
    LOWER(s."ID"::text),
    'User',
    s."UploadedByUserID",
    TRUE, FALSE, FALSE, FALSE,
    CAST(0 AS SMALLINT),
    TRUE, FALSE,
    'Owner',
    '890AE739-1A57-4070-9358-D1788CC2C4C0'::uuid,
    LOWER(s."ID"::text),
    NULL::timestamptz
FROM ${flyway:defaultSchema}."FormUpload" AS s
WHERE s."ID" IS NOT NULL
  AND s."UploadedByUserID" IS NOT NULL
  AND NOT EXISTS (
      SELECT 1 FROM ${mjSchema}."RecordAccessGrant" AS ex
      WHERE ex."EntityID" = '890AE739-1A57-4070-9358-D1788CC2C4C0'::uuid
        AND ex."RecordKey" = LOWER(s."ID"::text)
        AND ex."PrincipalType" = 'User'
        AND ex."PrincipalID" = s."UploadedByUserID"
        AND ex."SourceKind" = 'Owner'
        AND ex."SourceEntityID" = '890AE739-1A57-4070-9358-D1788CC2C4C0'::uuid
        AND ex."SourceRecordKey" = LOWER(s."ID"::text)
  );

-- Backfill FormCategory Containment closure
WITH RECURSIVE _fc AS (
    SELECT "ID" AS ancestor_id, "ID" AS descendant_id, 0 AS depth
    FROM ${flyway:defaultSchema}."FormCategory"
    UNION ALL
    SELECT p.ancestor_id, c."ID" AS descendant_id, p.depth + 1
    FROM _fc AS p
    INNER JOIN ${flyway:defaultSchema}."FormCategory" AS c ON c."ParentID" = p.descendant_id
    WHERE p.depth < 32
)
INSERT INTO ${mjSchema}."RecordHierarchyClosure"
    ("EntityID", "AncestorUUID", "DescendantUUID", "AncestorKey", "DescendantKey", "Depth", "InheritanceScope")
SELECT
    '43ECBEA3-6CFC-480C-823F-96B5DB201FE7'::uuid, ancestor_id, descendant_id,
    LOWER(ancestor_id::text), LOWER(descendant_id::text),
    MIN(depth), 'Containment'
FROM _fc
GROUP BY ancestor_id, descendant_id
ON CONFLICT ("EntityID", "AncestorKey", "DescendantKey", "InheritanceScope") DO NOTHING;

UPDATE ${mjSchema}."EntityPermission"
SET "ReadRLSFilterID" = '79853A4E-A176-4798-ACE6-EBC859B92B89'::uuid
WHERE "EntityID" = 'C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8'::uuid
  AND "RoleID" = 'E0AFCCEC-6A37-EF11-86D4-000D3A4E707E'::uuid
  AND ("Type" IS NULL OR "Type" = 'Allow');

UPDATE ${mjSchema}."EntityPermission"
SET "ReadRLSFilterID" = '06C2A59F-09D5-4924-8F00-6B4513CDA010'::uuid
WHERE "EntityID" = '622E2804-5B6D-4B43-92A4-294ADC538F50'::uuid
  AND "RoleID" = 'E0AFCCEC-6A37-EF11-86D4-000D3A4E707E'::uuid
  AND ("Type" IS NULL OR "Type" = 'Allow');

UPDATE ${mjSchema}."EntityPermission"
SET "ReadRLSFilterID" = 'DDA723B6-C72A-4EB4-AAF5-31AC4D51DB80'::uuid
WHERE "EntityID" = 'A3BFAA2D-3158-4EED-9934-76D1E35D20F6'::uuid
  AND "RoleID" = 'E0AFCCEC-6A37-EF11-86D4-000D3A4E707E'::uuid
  AND ("Type" IS NULL OR "Type" = 'Allow');

UPDATE ${mjSchema}."EntityPermission"
SET "ReadRLSFilterID" = '920894ED-C1B8-46A2-854B-974C8D68CCE2'::uuid
WHERE "EntityID" = 'C396B99F-0677-47F8-BAEF-BCB08DE5CF97'::uuid
  AND "RoleID" = 'E0AFCCEC-6A37-EF11-86D4-000D3A4E707E'::uuid
  AND ("Type" IS NULL OR "Type" = 'Allow');

UPDATE ${mjSchema}."EntityPermission"
SET "ReadRLSFilterID" = 'C4B3C2A8-702B-476C-872C-9BDB5AB926C8'::uuid
WHERE "EntityID" = 'BF3016E2-8BA7-4975-83B6-02C9435C1441'::uuid
  AND "RoleID" = 'E0AFCCEC-6A37-EF11-86D4-000D3A4E707E'::uuid
  AND ("Type" IS NULL OR "Type" = 'Allow');

UPDATE ${mjSchema}."EntityPermission"
SET "ReadRLSFilterID" = 'CED06902-AE7F-4CCF-A150-BBCBBFC30461'::uuid
WHERE "EntityID" = (SELECT "ID" FROM ${mjSchema}."Entity" WHERE "BaseTable" = 'FormScreen' AND LOWER("SchemaName") = LOWER('${flyway:defaultSchema}') LIMIT 1)
  AND "RoleID" = 'E0AFCCEC-6A37-EF11-86D4-000D3A4E707E'::uuid
  AND ("Type" IS NULL OR "Type" = 'Allow');

UPDATE ${mjSchema}."EntityPermission"
SET "ReadRLSFilterID" = 'F4A87FA3-F6C6-4A6C-9842-C6BB6686979B'::uuid
WHERE "EntityID" = '1FC60BDA-25B8-473B-ACE5-1238670D3535'::uuid
  AND "RoleID" = 'E0AFCCEC-6A37-EF11-86D4-000D3A4E707E'::uuid
  AND ("Type" IS NULL OR "Type" = 'Allow');

UPDATE ${mjSchema}."EntityPermission"
SET "ReadRLSFilterID" = 'E35D3639-52A2-4B62-8F74-2A74E794F7E5'::uuid
WHERE "EntityID" = (SELECT "ID" FROM ${mjSchema}."Entity" WHERE "BaseTable" = 'FormDistributionRecipient' AND LOWER("SchemaName") = LOWER('${flyway:defaultSchema}') LIMIT 1)
  AND "RoleID" = 'E0AFCCEC-6A37-EF11-86D4-000D3A4E707E'::uuid
  AND ("Type" IS NULL OR "Type" = 'Allow');

UPDATE ${mjSchema}."EntityPermission"
SET "ReadRLSFilterID" = 'F6D0744A-BC5D-4A18-B5D6-5BCA95103B9A'::uuid
WHERE "EntityID" = '63600739-7165-4BDC-B7D7-19A1B1951DFA'::uuid
  AND "RoleID" = 'E0AFCCEC-6A37-EF11-86D4-000D3A4E707E'::uuid
  AND ("Type" IS NULL OR "Type" = 'Allow');

UPDATE ${mjSchema}."EntityPermission"
SET "ReadRLSFilterID" = '36FF8E56-2BE8-4FDF-B14B-996FC8AB557A'::uuid
WHERE "EntityID" = 'D03BCDF5-0B32-4EA8-88E8-F73D70A90810'::uuid
  AND "RoleID" = 'E0AFCCEC-6A37-EF11-86D4-000D3A4E707E'::uuid
  AND ("Type" IS NULL OR "Type" = 'Allow');

UPDATE ${mjSchema}."EntityPermission"
SET "ReadRLSFilterID" = '6660C407-94CC-479E-9BD8-E5B61E418E8E'::uuid
WHERE "EntityID" = '890AE739-1A57-4070-9358-D1788CC2C4C0'::uuid
  AND "RoleID" = 'E0AFCCEC-6A37-EF11-86D4-000D3A4E707E'::uuid
  AND ("Type" IS NULL OR "Type" = 'Allow');

UPDATE ${mjSchema}."EntityPermission"
SET "ReadRLSFilterID" = '1F80C7AD-373C-410B-9C5D-3887EDD76660'::uuid
WHERE "EntityID" = 'B91DEFE0-A2C5-4462-BBC3-D3BFD01D631A'::uuid
  AND "RoleID" = 'E0AFCCEC-6A37-EF11-86D4-000D3A4E707E'::uuid
  AND ("Type" IS NULL OR "Type" = 'Allow');

UPDATE ${mjSchema}."EntityPermission"
SET "ReadRLSFilterID" = 'A0E85854-FA63-417C-9B7E-9828A0D47ACC'::uuid
WHERE "EntityID" = (SELECT "ID" FROM ${mjSchema}."Entity" WHERE "BaseTable" = 'FormAutomationEvent' AND LOWER("SchemaName") = LOWER('${flyway:defaultSchema}') LIMIT 1)
  AND "RoleID" = 'E0AFCCEC-6A37-EF11-86D4-000D3A4E707E'::uuid
  AND ("Type" IS NULL OR "Type" = 'Allow');

UPDATE ${mjSchema}."EntityPermission"
SET "ReadRLSFilterID" = '6EE61454-2C28-45EF-9994-60A7EA77CE80'::uuid
WHERE "EntityID" = 'DC399B21-517E-4E71-9571-037AB9E2641E'::uuid
  AND "RoleID" = 'E0AFCCEC-6A37-EF11-86D4-000D3A4E707E'::uuid
  AND ("Type" IS NULL OR "Type" = 'Allow');

UPDATE ${mjSchema}."EntityPermission"
SET "ReadRLSFilterID" = '08C728E3-0CAC-4F93-9BF8-329C1037C173'::uuid
WHERE "EntityID" = 'C7F71A7D-FA84-45E8-BDE3-FE1CCC46A778'::uuid
  AND "RoleID" = 'E0AFCCEC-6A37-EF11-86D4-000D3A4E707E'::uuid
  AND ("Type" IS NULL OR "Type" = 'Allow');

UPDATE ${mjSchema}."EntityPermission"
SET "ReadRLSFilterID" = '0FF3CC13-67D8-4764-ADC2-A95E0A77F701'::uuid
WHERE "EntityID" = 'ED974050-6DA2-40DA-813B-38927002246B'::uuid
  AND "RoleID" = 'E0AFCCEC-6A37-EF11-86D4-000D3A4E707E'::uuid
  AND ("Type" IS NULL OR "Type" = 'Allow');

UPDATE ${mjSchema}."Entity"
SET "RecordAccessModel" = 'RecordGrant'
WHERE "ID" IN ('C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8'::uuid, '622E2804-5B6D-4B43-92A4-294ADC538F50'::uuid, 'A3BFAA2D-3158-4EED-9934-76D1E35D20F6'::uuid, 'C396B99F-0677-47F8-BAEF-BCB08DE5CF97'::uuid, 'BF3016E2-8BA7-4975-83B6-02C9435C1441'::uuid, (SELECT "ID" FROM ${mjSchema}."Entity" WHERE "BaseTable" = 'FormScreen' AND LOWER("SchemaName") = LOWER('${flyway:defaultSchema}') LIMIT 1), '1FC60BDA-25B8-473B-ACE5-1238670D3535'::uuid, (SELECT "ID" FROM ${mjSchema}."Entity" WHERE "BaseTable" = 'FormDistributionRecipient' AND LOWER("SchemaName") = LOWER('${flyway:defaultSchema}') LIMIT 1), '63600739-7165-4BDC-B7D7-19A1B1951DFA'::uuid, 'D03BCDF5-0B32-4EA8-88E8-F73D70A90810'::uuid, '890AE739-1A57-4070-9358-D1788CC2C4C0'::uuid, 'B91DEFE0-A2C5-4462-BBC3-D3BFD01D631A'::uuid, (SELECT "ID" FROM ${mjSchema}."Entity" WHERE "BaseTable" = 'FormAutomationEvent' AND LOWER("SchemaName") = LOWER('${flyway:defaultSchema}') LIMIT 1), 'DC399B21-517E-4E71-9571-037AB9E2641E'::uuid, 'C7F71A7D-FA84-45E8-BDE3-FE1CCC46A778'::uuid, 'ED974050-6DA2-40DA-813B-38927002246B'::uuid);

UPDATE ${mjSchema}."Entity"
SET "HasContainmentClosure" = TRUE
WHERE "ID" IN ('43ECBEA3-6CFC-480C-823F-96B5DB201FE7'::uuid);

END $mj_backfill$;
