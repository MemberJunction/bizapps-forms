-- ============================================================================
-- MemberJunction PostgreSQL Migration — V202608191400__v0.11.x__Form_Screen_Social_Links_Metadata.sql
-- Split-and-regenerate with INLINE NATIVE CodeGen baking: hand-written DDL transpiled
-- (AST dialect), metadata DML inline, and CodeGen objects (views/sprocs/triggers/grants)
-- baked natively from `mj codegen`. Applies standalone via `mj migrate` — no deploy codegen.
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS "pgcrypto";
CREATE SCHEMA IF NOT EXISTS __mj_bizappsforms;
SET search_path TO __mj_bizappsforms, public;
SET standard_conforming_strings = on;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM "__mj"."EntityField" WHERE "ID" = '73dc2267-fe69-4cff-8aad-d522511d053c' OR ("EntityID" = (SELECT "ID" FROM "__mj"."Entity" WHERE "BaseTable" = 'FormScreen' AND "SchemaName" = '__mj_bizappsforms' LIMIT 1) AND "Name" = 'SocialLinks')) THEN
    INSERT INTO "__mj"."EntityField" ("ID", "EntityID", "Sequence", "Name", "DisplayName", "Description", "Type", "Length", "Precision", "Scale", "AllowsNull", "DefaultValue", "AutoIncrement", "AllowUpdateAPI", "IsVirtual", "IsComputed", "RelatedEntityID", "RelatedEntityFieldName", "IsNameField", "IncludeInUserSearchAPI", "IncludeRelatedEntityNameFieldInBaseView", "DefaultInView", "IsPrimaryKey", "IsUnique", "RelatedEntityDisplayType", "__mj_CreatedAt", "__mj_UpdatedAt") VALUES ('73dc2267-fe69-4cff-8aad-d522511d053c', (SELECT "ID" FROM "__mj"."Entity" WHERE "BaseTable" = 'FormScreen' AND "SchemaName" = '__mj_bizappsforms' LIMIT 1) /* Entity: MJ_BizApps_Forms: Form Screens */, (SELECT COALESCE(MAX("Sequence"), 0) FROM "__mj"."EntityField" WHERE "EntityID" = (SELECT "ID" FROM "__mj"."Entity" WHERE "BaseTable" = 'FormScreen' AND "SchemaName" = '__mj_bizappsforms' LIMIT 1)) + 14, 'SocialLinks', 'Social Links', 'Ending screens only: JSON array of { platform, url } social links rendered as icons under the ending message. Absent or empty means no social links are shown; there is no separate enabled flag', 'nvarchar', -1, 0, 0, TRUE, NULL, FALSE, TRUE, FALSE, FALSE, NULL, NULL, FALSE, FALSE, FALSE, FALSE, FALSE, FALSE, 'Search', NOW(), NOW());
  END IF;
END $$;

-- ===================== CodeGen (native PG, baked) =====================

-- ============================================================
-- PostgreSQL Generated SQL for Entity: MJ_BizApps_Forms: Form Screens
-- Item: Index for Foreign Keys
-- ============================================================
CREATE INDEX IF NOT EXISTS "idx_auto_mj_fkey_form_screen_form_id"
    ON "__mj_bizappsforms"."FormScreen" ("FormID");

-- ============================================================
-- PostgreSQL Generated SQL for Entity: MJ_BizApps_Forms: Form Screens
-- Item: vwFormScreens
-- ============================================================

------------------------------------------------------------
----- BASE VIEW FOR ENTITY:      MJ_BizApps_Forms: Form Screens
-----               SCHEMA:      __mj_bizappsforms
-----               BASE TABLE:  FormScreen
-----               PRIMARY KEY: ID
------------------------------------------------------------
DO $vw_regen$
DECLARE
  vsql CONSTANT TEXT := $vsql$CREATE OR REPLACE VIEW "__mj_bizappsforms"."vwFormScreens"
AS
SELECT
    f.*,
    mjbizappsformsForm_FormID."Name" AS "Form"
FROM
    "__mj_bizappsforms"."FormScreen" AS f
INNER JOIN
    "__mj_bizappsforms"."Form" AS mjbizappsformsForm_FormID
  ON
    "f"."FormID" = mjbizappsformsForm_FormID."ID"
$vsql$;
  rec RECORD;
BEGIN
  EXECUTE vsql;
EXCEPTION WHEN invalid_table_definition THEN
  -- 42P16: column rename/reorder/type change. CREATE OR REPLACE can't handle
  -- non-additive shape changes — must DROP CASCADE + recreate. CASCADE drops
  -- every dependent view (anything that JOINs this view in its body), so we
  -- capture each dependent's definition + grants BEFORE the drop and replay
  -- them afterward (best-effort). Without this, on a fresh-DB replay where
  -- one entity's wrapper triggers (e.g. vwAIModelTypes shape changed since
  -- baseline V202605021056), CASCADE wipes downstream views (vwAIModels)
  -- that the wrapper for this entity doesn't know how to recreate, and
  -- those views stay permanently missing.
  CREATE TEMP TABLE IF NOT EXISTS _vw_regen_deps (
    schema_name TEXT,
    view_name   TEXT,
    relkind     CHAR(1),
    definition  TEXT,
    grants_sql  TEXT,
    depth       INT
  ) ON COMMIT DROP;
  DELETE FROM _vw_regen_deps;

  -- Every view that DROP ... CASCADE removes: direct dependents AND theirs, transitively.
  -- Capturing only direct dependents restored vwTestRuns after a vwTestSuiteRuns regen but
  -- not vwConversations / vwConversationDetails, which select from vwTestRuns — they and their
  -- CRUD functions stayed permanently missing. depth is the LONGEST path from the target, so
  -- replaying in depth order always recreates a view after every view it reads.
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
      WHERE tn.nspname = '__mj_bizappsforms'
        AND tc.relname = 'vwFormScreens'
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

  -- Capture dependent FUNCTIONS too. CASCADE drops every function with
  -- RETURNS SETOF <view> (the codegen-emitted spCreate/spUpdate/spDelete
  -- pattern) when the target view is dropped. Without restoring them,
  -- post-codegen CRUD validation reports those routines as missing —
  -- e.g. "MJ: Recommendation Items → missing create routine
  -- spCreateRecommendationItem" — even though the next codegen pass
  -- emits them. The restored definitions are pg_get_functiondef() output
  -- which is a complete CREATE OR REPLACE FUNCTION statement plus a
  -- trailing semicolon; replaying them verbatim recreates the function
  -- with its original body, parameter list, and return type.
  CREATE TEMP TABLE IF NOT EXISTS _vw_regen_fn_deps (
    schema_name TEXT,
    fn_name     TEXT,
    fn_oid      OID,
    definition  TEXT
  ) ON COMMIT DROP;
  DELETE FROM _vw_regen_fn_deps;

  -- Capture dependents. NOTES on the grants_sql build:
  --   - Resolve role name via pg_get_userbyid(oid) — returns the bare,
  --     unquoted role name (or 'unknown (OID=N)' if the oid no longer
  --     exists). pg_get_userbyid is a public catalog function available to
  --     every database user, including unprivileged accounts on managed
  --     PostgreSQL services (Amazon RDS, Azure Database for PostgreSQL,
  --     Cloud SQL) where pg_authid is restricted to the rds_superuser /
  --     azure_pg_admin / cloudsqlsuperuser group. Earlier revisions joined
  --     to pg_authid which works on self-hosted PG but fails with
  --     "permission denied for table pg_authid" on managed services.
  --   - The earlier (broken) approach cast (aclexplode).grantee::regrole::text
  --     which RETURNS the role name pre-quoted when it contains uppercase
  --     (e.g. cdp_Developer comes back already wrapped); calling quote_ident
  --     on the already-quoted string double-wrapped and the GRANT failed at
  --     replay with "role does not exist". Using
  --     pg_get_userbyid returns a bare name and lets quote_ident wrap it
  --     correctly exactly once.
  --   - PUBLIC is grantee oid 0; pg_get_userbyid(0) returns 'unknown
  --     (OID=0)' so handle the PUBLIC case explicitly and use it as the
  --     literal 'PUBLIC' rather than quote_ident on the synthetic name.
  INSERT INTO _vw_regen_deps (schema_name, view_name, relkind, definition, grants_sql, depth)
  SELECT
      dn.nspname,
      dc.relname,
      dc.relkind,
      pg_get_viewdef(dc.oid),
      (SELECT string_agg(
          'GRANT ' || g.privilege || ' ON ' || quote_ident(dn.nspname) || '.' || quote_ident(dc.relname) ||
          ' TO ' || (CASE WHEN g.grantee_oid = 0 THEN 'PUBLIC' ELSE quote_ident(pg_get_userbyid(g.grantee_oid)) END) || ';',
          E'
')
       FROM (
           SELECT (aclexplode(dc.relacl)).grantee AS grantee_oid,
                  (aclexplode(dc.relacl)).privilege_type AS privilege
       ) g
       WHERE g.privilege IN ('SELECT', 'INSERT', 'UPDATE', 'DELETE', 'TRUNCATE', 'REFERENCES', 'TRIGGER')),
      o.depth
  FROM _vw_regen_dep_oids o
  JOIN pg_class dc ON dc.oid = o.view_oid
  JOIN pg_namespace dn ON dn.oid = dc.relnamespace;

  -- Capture dependent functions. Two paths matter on PG:
  --   1. Functions whose RETURN type references the view (RETURNS SETOF
  --      <view>) — pg_depend records this as type=pg_type → pg_class.
  --   2. Functions whose body references the view (used by sql functions
  --      and by some plpgsql edge cases) — pg_depend records this as
  --      pg_proc → pg_class.
  -- pg_get_functiondef returns a complete CREATE OR REPLACE FUNCTION
  -- statement that we replay verbatim. We DO include RETURNS-only
  -- references because that's the dominant codegen pattern (sp* CRUD
  -- functions all RETURNS SETOF the matching vwX).
  -- The set is the target view plus every view captured above, because CASCADE drops the
  -- functions of each of them, not only the target's.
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
                         WHERE tn.nspname = '__mj_bizappsforms'
                           AND tc.relname = 'vwFormScreens'
                           AND tc.relkind IN ('v', 'm')))
        AND (pp.prorettype = c.reltype
             OR EXISTS (SELECT 1 FROM pg_depend d
                        WHERE d.classid = 'pg_proc'::regclass
                          AND d.objid = pp.oid
                          AND d.refobjid = c.oid))
  );

  DROP VIEW IF EXISTS "__mj_bizappsforms"."vwFormScreens" CASCADE;
  EXECUTE vsql;

  -- Replay captured dependents. Best-effort: log + continue on failure.
  -- IMPORTANT: the CREATE VIEW and the GRANTs run in SEPARATE inner BEGIN
  -- blocks. PL/pgSQL's BEGIN ... EXCEPTION creates an implicit savepoint
  -- and rolls back EVERY statement in the block on any exception. If we
  -- combined CREATE+GRANT in one block and a GRANT failed (e.g. role not
  -- present in target environment), the just-recreated VIEW would also
  -- get rolled back and stay missing — the exact failure mode this
  -- wrapper exists to prevent.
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

  -- Replay captured dependent functions AFTER all dependent views are
  -- restored — most codegen-emitted sp* functions reference both the
  -- target view AND the dependent views in their bodies/return types.
  -- Wrapped per-function in its own savepoint so a single failure
  -- doesn't poison subsequent restores or the just-recreated target.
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
GRANT SELECT ON "__mj_bizappsforms"."vwFormScreens" TO "cdp_UI";
GRANT SELECT ON "__mj_bizappsforms"."vwFormScreens" TO "cdp_Developer";
GRANT SELECT ON "__mj_bizappsforms"."vwFormScreens" TO "cdp_Integration";

-- ============================================================
-- PostgreSQL Generated SQL for Entity: MJ_BizApps_Forms: Form Screens
-- Item: spCreateFormScreen
-- ============================================================

------------------------------------------------------------
----- CREATE FUNCTION FOR FormScreen
------------------------------------------------------------
DO $do$
DECLARE r RECORD;
BEGIN
    FOR r IN SELECT oid::regprocedure AS sig
             FROM pg_proc
             WHERE proname = 'spCreateFormScreen'
               AND pronamespace = '__mj_bizappsforms'::regnamespace
    LOOP
        EXECUTE 'DROP FUNCTION ' || r.sig::text;
    END LOOP;
END
$do$;

CREATE OR REPLACE FUNCTION "__mj_bizappsforms"."spCreateFormScreen"(
    p_id UUID DEFAULT NULL,
    p_formid UUID DEFAULT NULL,
    p_screentype varchar(20) DEFAULT NULL,
    p_title varchar(500) DEFAULT NULL,
    p_body_clear boolean DEFAULT false,
    p_body TEXT DEFAULT NULL,
    p_buttonlabel_clear boolean DEFAULT false,
    p_buttonlabel varchar(100) DEFAULT NULL,
    p_mediaurl_clear boolean DEFAULT false,
    p_mediaurl varchar(1000) DEFAULT NULL,
    p_redirecturl_clear boolean DEFAULT false,
    p_redirecturl varchar(1000) DEFAULT NULL,
    p_displayorder int DEFAULT NULL,
    p_conditionalrule_clear boolean DEFAULT false,
    p_conditionalrule TEXT DEFAULT NULL,
    p_isdefault BOOLEAN DEFAULT NULL,
    p_sociallinks_clear boolean DEFAULT false,
    p_sociallinks TEXT DEFAULT NULL
) RETURNS SETOF "__mj_bizappsforms"."vwFormScreens" AS $$
DECLARE
    v_new_id UUID;
BEGIN
    v_new_id := COALESCE(p_id, gen_random_uuid());
    INSERT INTO "__mj_bizappsforms"."FormScreen"
        (
            "ID",
            "FormID",
                "ScreenType",
                "Title",
                "Body",
                "ButtonLabel",
                "MediaURL",
                "RedirectURL",
                "DisplayOrder",
                "ConditionalRule",
                "IsDefault",
                "SocialLinks"
        )
    VALUES
        (
            v_new_id,
            p_formid,
                p_screentype,
                p_title,
                CASE WHEN p_body_clear = true THEN NULL ELSE COALESCE(p_body, NULL) END,
                CASE WHEN p_buttonlabel_clear = true THEN NULL ELSE COALESCE(p_buttonlabel, NULL) END,
                CASE WHEN p_mediaurl_clear = true THEN NULL ELSE COALESCE(p_mediaurl, NULL) END,
                CASE WHEN p_redirecturl_clear = true THEN NULL ELSE COALESCE(p_redirecturl, NULL) END,
                COALESCE(p_displayorder, 0),
                CASE WHEN p_conditionalrule_clear = true THEN NULL ELSE COALESCE(p_conditionalrule, NULL) END,
                COALESCE(p_isdefault, FALSE),
                CASE WHEN p_sociallinks_clear = true THEN NULL ELSE COALESCE(p_sociallinks, NULL) END
        )
    ;

    RETURN QUERY
    SELECT * FROM "__mj_bizappsforms"."vwFormScreens"
    WHERE "ID" = v_new_id;
END;
$$ LANGUAGE plpgsql;
GRANT EXECUTE ON FUNCTION "__mj_bizappsforms"."spCreateFormScreen" TO "cdp_Developer";
GRANT EXECUTE ON FUNCTION "__mj_bizappsforms"."spCreateFormScreen" TO "cdp_Integration";


-- ============================================================
-- PostgreSQL Generated SQL for Entity: MJ_BizApps_Forms: Form Screens
-- Item: spUpdateFormScreen
-- ============================================================

------------------------------------------------------------
----- UPDATE FUNCTION FOR FormScreen
------------------------------------------------------------
DO $do$
DECLARE r RECORD;
BEGIN
    FOR r IN SELECT oid::regprocedure AS sig
             FROM pg_proc
             WHERE proname = 'spUpdateFormScreen'
               AND pronamespace = '__mj_bizappsforms'::regnamespace
    LOOP
        EXECUTE 'DROP FUNCTION ' || r.sig::text;
    END LOOP;
END
$do$;

CREATE OR REPLACE FUNCTION "__mj_bizappsforms"."spUpdateFormScreen"(
    p_id UUID,
    p_formid UUID DEFAULT NULL,
    p_screentype varchar(20) DEFAULT NULL,
    p_title varchar(500) DEFAULT NULL,
    p_body_clear boolean DEFAULT false,
    p_body TEXT DEFAULT NULL,
    p_buttonlabel_clear boolean DEFAULT false,
    p_buttonlabel varchar(100) DEFAULT NULL,
    p_mediaurl_clear boolean DEFAULT false,
    p_mediaurl varchar(1000) DEFAULT NULL,
    p_redirecturl_clear boolean DEFAULT false,
    p_redirecturl varchar(1000) DEFAULT NULL,
    p_displayorder int DEFAULT NULL,
    p_conditionalrule_clear boolean DEFAULT false,
    p_conditionalrule TEXT DEFAULT NULL,
    p_isdefault BOOLEAN DEFAULT NULL,
    p_sociallinks_clear boolean DEFAULT false,
    p_sociallinks TEXT DEFAULT NULL
) RETURNS SETOF "__mj_bizappsforms"."vwFormScreens" AS $$
DECLARE
    v_updated_count INTEGER;
BEGIN
    UPDATE "__mj_bizappsforms"."FormScreen"
    SET
        "FormID" = COALESCE(p_formid, "FormID"),
        "ScreenType" = COALESCE(p_screentype, "ScreenType"),
        "Title" = COALESCE(p_title, "Title"),
        "Body" = CASE WHEN p_body_clear = true THEN NULL ELSE COALESCE(p_body, "Body") END,
        "ButtonLabel" = CASE WHEN p_buttonlabel_clear = true THEN NULL ELSE COALESCE(p_buttonlabel, "ButtonLabel") END,
        "MediaURL" = CASE WHEN p_mediaurl_clear = true THEN NULL ELSE COALESCE(p_mediaurl, "MediaURL") END,
        "RedirectURL" = CASE WHEN p_redirecturl_clear = true THEN NULL ELSE COALESCE(p_redirecturl, "RedirectURL") END,
        "DisplayOrder" = COALESCE(p_displayorder, "DisplayOrder"),
        "ConditionalRule" = CASE WHEN p_conditionalrule_clear = true THEN NULL ELSE COALESCE(p_conditionalrule, "ConditionalRule") END,
        "IsDefault" = COALESCE(p_isdefault, "IsDefault"),
        "SocialLinks" = CASE WHEN p_sociallinks_clear = true THEN NULL ELSE COALESCE(p_sociallinks, "SocialLinks") END
    WHERE
        "ID" = p_id;

    GET DIAGNOSTICS v_updated_count = ROW_COUNT;

    IF v_updated_count = 0 THEN
        -- Nothing was updated, return empty result set
        RETURN;
    END IF;

    -- Return the updated record from the base view
    RETURN QUERY
    SELECT * FROM "__mj_bizappsforms"."vwFormScreens"
    WHERE "ID" = p_id;
END;
$$ LANGUAGE plpgsql;
GRANT EXECUTE ON FUNCTION "__mj_bizappsforms"."spUpdateFormScreen" TO "cdp_Developer";
GRANT EXECUTE ON FUNCTION "__mj_bizappsforms"."spUpdateFormScreen" TO "cdp_Integration";


------------------------------------------------------------
----- TRIGGER FOR __mj_UpdatedAt field for the FormScreen table
------------------------------------------------------------
CREATE OR REPLACE FUNCTION "__mj_bizappsforms"."fn_trg_update_form_screen"()
RETURNS TRIGGER AS $$
BEGIN
    NEW."__mj_UpdatedAt" := NOW() AT TIME ZONE 'UTC';
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS "trg_update_form_screen" ON "__mj_bizappsforms"."FormScreen";

CREATE TRIGGER "trg_update_form_screen"
BEFORE UPDATE ON "__mj_bizappsforms"."FormScreen"
FOR EACH ROW
EXECUTE FUNCTION "__mj_bizappsforms"."fn_trg_update_form_screen"();



-- ============================================================
-- PostgreSQL Generated SQL for Entity: MJ_BizApps_Forms: Form Screens
-- Item: spDeleteFormScreen
-- ============================================================

------------------------------------------------------------
----- DELETE FUNCTION FOR FormScreen
------------------------------------------------------------
DO $do$
DECLARE r RECORD;
BEGIN
    FOR r IN SELECT oid::regprocedure AS sig
             FROM pg_proc
             WHERE proname = 'spDeleteFormScreen'
               AND pronamespace = '__mj_bizappsforms'::regnamespace
    LOOP
        EXECUTE 'DROP FUNCTION ' || r.sig::text;
    END LOOP;
END
$do$;

CREATE OR REPLACE FUNCTION "__mj_bizappsforms"."spDeleteFormScreen"(
    p_id UUID
) RETURNS TABLE("ID" UUID) AS $$
#variable_conflict use_column
DECLARE
    v_affected_count INTEGER;
BEGIN

    DELETE FROM "__mj_bizappsforms"."FormScreen"
    WHERE "ID" = p_id;

    GET DIAGNOSTICS v_affected_count = ROW_COUNT;

    IF v_affected_count = 0 THEN
        RETURN QUERY SELECT NULL::UUID AS "ID";
    ELSE
        RETURN QUERY SELECT p_id AS "ID";
    END IF;
END;
$$ LANGUAGE plpgsql;
GRANT EXECUTE ON FUNCTION "__mj_bizappsforms"."spDeleteFormScreen" TO "cdp_Developer";
GRANT EXECUTE ON FUNCTION "__mj_bizappsforms"."spDeleteFormScreen" TO "cdp_Integration";
