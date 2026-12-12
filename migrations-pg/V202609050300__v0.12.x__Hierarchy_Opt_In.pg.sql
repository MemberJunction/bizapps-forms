-- ============================================================================
-- MemberJunction PostgreSQL Migration — V202609050300__v0.12.x__Hierarchy_Opt_In.sql
-- Split-and-regenerate with INLINE NATIVE CodeGen baking: hand-written DDL transpiled
-- (AST dialect), metadata DML inline, and CodeGen objects (views/sprocs/triggers/grants)
-- baked natively from `mj codegen`. Applies standalone via `mj migrate` — no deploy codegen.
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS "pgcrypto";
CREATE SCHEMA IF NOT EXISTS __mj_bizappsforms;
SET search_path TO __mj_bizappsforms, public;
SET standard_conforming_strings = on;

/* ================================================================================================= */
/* Adopt MJ 6.1's IsHierarchy opt-in — without it, Form Categories and Forms read as empty */
/* ================================================================================================= */
/* WHAT MJ CHANGED, AND WHERE. Through 6.1.0-edge.2 CodeGen treated every self-referencing foreign */
/* key as a tree and gave the entity's base view a hierarchy column for it, unasked. At 6.1.0-edge.3 */
/* that became an opt-in: `detectRecursiveForeignKeys` in CodeGenLib's `Database/sql_codegen.ts` now */
/* also demands `field.IsHierarchy === true`, and `EntityFieldInfo.IsHierarchy` (MJCore's */
/* `generic/entityInfo.ts`) reads that out of `__mj.EntityField.Configuration` as */
/* `{"Hierarchy":{"IsHierarchy":true}}`. A self-FK with no such row is now a plain pointer and gets */
/* no hierarchy view columns, no traversal functions and no entity-class methods. The gate is right: */
/* MergedIntoID and PreviousVersionID are self-FKs that never chain, and MJ was hanging a recursive */
/* CTE off their base views to answer a question nobody asks of them. */
/* WHAT IT DID TO US. Every CodeGen block in migrations/ was captured BEFORE that gate existed, so */
/* the chain ships base views that HAVE the hierarchy columns and entity metadata that does not know */
/* to keep them. The first `mj codegen` run against this schema — ours, or a fork's — regenerates */
/* `vwFormCategories` without `RootParentID` and `vwForms` without `RootTemplateSourceFormID`, and */
/* leaves both `__mj.EntityField` rows behind. From that moment every read of either entity is a */
/* SELECT naming a column the view no longer has. */
/* AND THE FAILURE IS SILENT, which is the reason this went a release unnoticed. `RunView` comes back */
/* `Success: false` with `Invalid column name 'RootParentID'`, and a grid renders a failed view as an */
/* empty one — so Form Categories and Forms read as "no data" on a host whose data is perfectly */
/* intact. CodeGen does say it out loud ("2 unreadable fields", "Integrity check FAILED: */
/* entityFieldsSequenceCheck ... position 11"), but nobody opens a CodeGen log to find out why a grid */
/* is empty. See #156. */
/* THE TWO DECISIONS — deliberately not the same answer. */
/*   FormCategory.ParentID -> IsHierarchy TRUE. Categories are a real tree: the builder nests them, */
/*   and `scripts/pg-objectmodel-test.mjs` asserts RootParentID walks to the root. Note that this */
/*   RESTORES MORE than the gate took: post-gate CodeGen emits FIVE view columns and FOUR TVFs per */
/*   hierarchy field, where the pre-gate run emitted one column and one function. Sequences 11-15 are */
/*   RootParentID, ParentIDDepth, ParentIDPath, ParentIDIsLeaf, ParentIDChildCount. */
/*   Form.TemplateSourceFormID -> IsHierarchy FALSE, written down rather than left unstated (the */
/*   bizapps-tasks precedent for Tasks.ParentID does the same). V202608211600's own header settles */
/*   it: the link lives on the TEMPLATE row, points at the form it was saved FROM, and is */
/*   deliberately never set on forms created from a template. That is a one-hop provenance pointer — */
/*   the MergedIntoID class the gate exists to suppress — and seeding it true would be worse than a */
/*   no-op, hanging a recursive-CTE OUTER APPLY on vwForms, the view every form load reads, to chase */
/*   a link that never chains. So RootTemplateSourceFormID goes: from the view, and from the metadata. */
/* THIS REPAIRS AS WELL AS PREVENTS. A host that has already run CodeGen lost the columns when it did; */
/* one that has not will lose them the first time it does. Both arrive at the same end state here, */
/* because every step is idempotent — the seed is guarded on its own value, the CodeGen block is */
/* DROP-then-CREATE, the EntityField inserts are guarded on the natural key, and the two removals are */
/* guarded on existence. Section 4 asserts that end state and throws rather than reporting success. */
/* ================================================================================================= */
/* ------------------------------------------------------------------------------------------------- */
/* 1. The opt-in itself: the two EntityField.Configuration seeds. */
/* ------------------------------------------------------------------------------------------------- */
/* This is the only part of the file that is a DECISION rather than its consequence; everything below */
/* is what CodeGen emits once these two rows say what they say. Section 2 ships that output verbatim */
/* rather than asking the host to run CodeGen, which it cannot: `mj app install` writes */
/* __mj_bizappsforms into the host's excludeSchemas, so the host's CodeGen never sees our entities. */
/* Matched on the entity's NATURAL KEY, never on a captured id. A host that ran CodeGen before our */
/* metadata seed reached it minted its own `__mj.Entity` ids for these tables, so a literal from this */
/* machine matches nothing there and the UPDATE reports success having changed no rows */
/* (migrations/README.md CHECK 4, and #155). Matched on SchemaName + BaseTable rather than */
/* Entity.Name because the entity-name prefix is host-configurable (`mj.config.cjs`), while the table */
/* this app creates is not. */
/* The JSON is written compact where MJ's own writer pretty-prints it. That is cosmetic and stays */
/* that way on purpose: `IsHierarchy` parses the value, MJ's CodeGenLib tests use exactly this */
/* compact literal, and a multi-line SQL string literal would carry whatever line endings the */
/* checkout happened to have. The release's consolidated Metadata_Sync will later rewrite these two */
/* rows in MJ's pretty form; that is a one-time no-op re-write, not a loop, because its version stamp */
/* sorts after this file's and neither artifact reads the other's formatting. */
UPDATE "__mj"."EntityField" AS "ef" SET "Configuration" = '{"Hierarchy":{"IsHierarchy":true}}'
FROM "__mj"."Entity" AS "e"
WHERE
  "e"."ID" = "ef"."EntityID"
  AND "e"."SchemaName" = '__mj_bizappsforms'
  AND "e"."BaseTable" = 'FormCategory'
  AND "ef"."Name" = 'ParentID'
  AND COALESCE("ef"."Configuration", '') <> '{"Hierarchy":{"IsHierarchy":true}}';

/* The negative twin. `false` and "no row at all" mean the same thing to CodeGen, so this row buys no */
/* behaviour — it buys the RECORD. An absent Configuration is indistinguishable from an oversight, */
/* and the next person to notice that Forms has an ungated self-FK would otherwise have to */
/* re-derive the argument in V202608211600's header from scratch, or worse, "fix" it. */
UPDATE "__mj"."EntityField" AS "ef" SET "Configuration" = '{"Hierarchy":{"IsHierarchy":false}}'
FROM "__mj"."Entity" AS "e"
WHERE
  "e"."ID" = "ef"."EntityID"
  AND "e"."SchemaName" = '__mj_bizappsforms'
  AND "e"."BaseTable" = 'Form'
  AND "ef"."Name" = 'TemplateSourceFormID'
  AND COALESCE("ef"."Configuration", '') <> '{"Hierarchy":{"IsHierarchy":false}}';

-- ===================== CodeGen (native PG, baked) =====================

-- ============================================================
-- PostgreSQL Generated SQL for Entity: MJ_BizApps_Forms: Form Categories
-- Item: Index for Foreign Keys
-- ============================================================
CREATE INDEX IF NOT EXISTS "idx_auto_mj_fkey_form_category_parent_id"
    ON "__mj_bizappsforms"."FormCategory" ("ParentID");

-- ============================================================
-- PostgreSQL Generated SQL for Entity: MJ_BizApps_Forms: Form Categories
-- Item: fn_form_category_parent_id_get_hierarchy_meta
-- ============================================================

------------------------------------------------------------
----- HIERARCHY METADATA FUNCTION FOR: FormCategory.ParentID
------------------------------------------------------------
CREATE OR REPLACE FUNCTION "__mj_bizappsforms"."fn_form_category_parent_id_get_hierarchy_meta"(
    p_record_id UUID,
    p_parent_id UUID
) RETURNS TABLE (
    "RootID" UUID,
    "Depth" INTEGER,
    "Path" TEXT,
    "IsLeaf" BOOLEAN,
    "ChildCount" INTEGER
) AS $$
    WITH RECURSIVE cte_ancestors AS (
        SELECT
            "ID",
            "ParentID",
            0 AS depth,
            '/' || "ID"::TEXT || '/' AS path
        FROM
            "__mj_bizappsforms"."FormCategory"
        WHERE
            "ID" = p_record_id

        UNION ALL

        SELECT
            p."ID",
            p."ParentID",
            c.depth + 1 AS depth,
            '/' || p."ID"::TEXT || c.path AS path
        FROM
            "__mj_bizappsforms"."FormCategory" p
        INNER JOIN
            cte_ancestors c ON p."ID" = c."ParentID"
        WHERE
            c.depth < 100
    )
    SELECT
        a."ID" AS "RootID",
        (SELECT MAX(depth) FROM cte_ancestors)::INTEGER AS "Depth",
        (SELECT path FROM cte_ancestors ORDER BY depth DESC LIMIT 1)::TEXT AS "Path",
        (NOT EXISTS (SELECT 1 FROM "__mj_bizappsforms"."FormCategory" WHERE "ParentID" = p_record_id))::BOOLEAN AS "IsLeaf",
        (SELECT COUNT(1)::INTEGER FROM "__mj_bizappsforms"."FormCategory" WHERE "ParentID" = p_record_id) AS "ChildCount"
    FROM
        cte_ancestors a
    WHERE
        a."ParentID" IS NULL OR p_parent_id IS NULL
    ORDER BY
        a.depth DESC
    LIMIT 1;
$$ LANGUAGE sql STABLE;


-- ============================================================
-- PostgreSQL Generated SQL for Entity: MJ_BizApps_Forms: Form Categories
-- Item: fn_form_category_parent_id_get_descendants
-- ============================================================

------------------------------------------------------------
----- DESCENDANTS FUNCTION FOR: FormCategory.ParentID
------------------------------------------------------------
CREATE OR REPLACE FUNCTION "__mj_bizappsforms"."fn_form_category_parent_id_get_descendants"(
    p_root_id UUID,
    p_max_depth INTEGER DEFAULT NULL
) RETURNS TABLE (
    "ID" UUID,
    "Depth" INTEGER,
    "Path" TEXT,
    "IsLeaf" BOOLEAN,
    "ChildCount" INTEGER
) AS $$
    WITH RECURSIVE cte_descendants AS (
        SELECT
            "ID",
            "ParentID",
            0 AS relative_depth,
            '/' || "ID"::TEXT || '/' AS path
        FROM
            "__mj_bizappsforms"."FormCategory"
        WHERE
            "ID" = p_root_id

        UNION ALL

        SELECT
            c."ID",
            c."ParentID",
            p.relative_depth + 1 AS relative_depth,
            p.path || c."ID"::TEXT || '/' AS path
        FROM
            "__mj_bizappsforms"."FormCategory" c
        INNER JOIN
            cte_descendants p ON c."ParentID" = p."ID"
        WHERE
            (p_max_depth IS NULL OR p.relative_depth < p_max_depth)
            AND p.relative_depth < 100
    )
    SELECT
        d."ID" AS "ID",
        d.relative_depth AS "Depth",
        d.path AS "Path",
        (NOT EXISTS (SELECT 1 FROM "__mj_bizappsforms"."FormCategory" WHERE "ParentID" = d."ID"))::BOOLEAN AS "IsLeaf",
        (SELECT COUNT(1)::INTEGER FROM "__mj_bizappsforms"."FormCategory" WHERE "ParentID" = d."ID") AS "ChildCount"
    FROM
        cte_descendants d;
$$ LANGUAGE sql STABLE;


-- ============================================================
-- PostgreSQL Generated SQL for Entity: MJ_BizApps_Forms: Form Categories
-- Item: fn_form_category_parent_id_get_ancestors
-- ============================================================

------------------------------------------------------------
----- ANCESTORS FUNCTION FOR: FormCategory.ParentID
------------------------------------------------------------
CREATE OR REPLACE FUNCTION "__mj_bizappsforms"."fn_form_category_parent_id_get_ancestors"(
    p_record_id UUID
) RETURNS TABLE (
    "ID" UUID,
    "LevelUp" INTEGER,
    "Path" TEXT
) AS $$
    WITH RECURSIVE cte_ancestors AS (
        SELECT
            "ID",
            "ParentID",
            0 AS level_up,
            '/' || "ID"::TEXT || '/' AS path
        FROM
            "__mj_bizappsforms"."FormCategory"
        WHERE
            "ID" = p_record_id

        UNION ALL

        SELECT
            p."ID",
            p."ParentID",
            c.level_up + 1 AS level_up,
            '/' || p."ID"::TEXT || c.path AS path
        FROM
            "__mj_bizappsforms"."FormCategory" p
        INNER JOIN
            cte_ancestors c ON p."ID" = c."ParentID"
        WHERE
            c.level_up < 100
    )
    SELECT
        a."ID" AS "ID",
        a.level_up AS "LevelUp",
        a.path AS "Path"
    FROM
        cte_ancestors a;
$$ LANGUAGE sql STABLE;


-- ============================================================
-- PostgreSQL Generated SQL for Entity: MJ_BizApps_Forms: Form Categories
-- Item: fn_form_category_parent_id_get_root_id
-- ============================================================

------------------------------------------------------------
----- ROOT ID FUNCTION FOR: FormCategory.ParentID
------------------------------------------------------------
CREATE OR REPLACE FUNCTION "__mj_bizappsforms"."fn_form_category_parent_id_get_root_id"(
    p_record_id UUID,
    p_parent_id UUID
) RETURNS UUID AS $$
    WITH RECURSIVE cte_root_parent AS (
        -- Anchor: Start from p_parent_id if not null, otherwise start from p_record_id
        SELECT
            "ID",
            "ParentID",
            "ID" AS root_parent_id,
            0 AS depth
        FROM
            "__mj_bizappsforms"."FormCategory"
        WHERE
            "ID" = COALESCE(p_parent_id, p_record_id)

        UNION ALL

        -- Recursive: Keep going up the hierarchy
        SELECT
            c."ID",
            c."ParentID",
            c."ID" AS root_parent_id,
            p.depth + 1 AS depth
        FROM
            "__mj_bizappsforms"."FormCategory" c
        INNER JOIN
            cte_root_parent p ON c."ID" = p."ParentID"
        WHERE
            p.depth < 100  -- Prevent infinite loops
    )
    SELECT root_parent_id
    FROM cte_root_parent
    WHERE "ParentID" IS NULL
    ORDER BY root_parent_id
    LIMIT 1;
$$ LANGUAGE sql STABLE;


-- ============================================================
-- PostgreSQL Generated SQL for Entity: MJ_BizApps_Forms: Form Categories
-- Item: vwFormCategories
-- ============================================================

------------------------------------------------------------
----- BASE VIEW FOR ENTITY:      MJ_BizApps_Forms: Form Categories
-----               SCHEMA:      __mj_bizappsforms
-----               BASE TABLE:  FormCategory
-----               PRIMARY KEY: ID
------------------------------------------------------------
DO $vw_regen$
DECLARE
  vsql CONSTANT TEXT := $vsql$CREATE OR REPLACE VIEW "__mj_bizappsforms"."vwFormCategories"
AS
SELECT
    f.*,
    mjbizappsformsFormCategory_ParentID."Name" AS "Parent",
    hier_ParentID."RootID" AS "RootParentID",
    hier_ParentID."Depth" AS "ParentIDDepth",
    hier_ParentID."Path" AS "ParentIDPath",
    hier_ParentID."IsLeaf" AS "ParentIDIsLeaf",
    hier_ParentID."ChildCount" AS "ParentIDChildCount"
FROM
    "__mj_bizappsforms"."FormCategory" AS f
LEFT OUTER JOIN
    "__mj_bizappsforms"."FormCategory" AS mjbizappsformsFormCategory_ParentID
  ON
    "f"."ParentID" = mjbizappsformsFormCategory_ParentID."ID"

LEFT JOIN LATERAL "__mj_bizappsforms"."fn_form_category_parent_id_get_hierarchy_meta"(f."ID", f."ParentID") AS hier_ParentID ON true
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
        AND tc.relname = 'vwFormCategories'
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
                           AND tc.relname = 'vwFormCategories'
                           AND tc.relkind IN ('v', 'm')))
        AND (pp.prorettype = c.reltype
             OR EXISTS (SELECT 1 FROM pg_depend d
                        WHERE d.classid = 'pg_proc'::regclass
                          AND d.objid = pp.oid
                          AND d.refobjid = c.oid))
  );

  DROP VIEW IF EXISTS "__mj_bizappsforms"."vwFormCategories" CASCADE;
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
GRANT SELECT ON "__mj_bizappsforms"."vwFormCategories" TO "cdp_UI";
GRANT SELECT ON "__mj_bizappsforms"."vwFormCategories" TO "cdp_Developer";
GRANT SELECT ON "__mj_bizappsforms"."vwFormCategories" TO "cdp_Integration";

-- ============================================================
-- PostgreSQL Generated SQL for Entity: MJ_BizApps_Forms: Form Categories
-- Item: spCreateFormCategory
-- ============================================================

------------------------------------------------------------
----- CREATE FUNCTION FOR FormCategory
------------------------------------------------------------
DO $do$
DECLARE r RECORD;
BEGIN
    FOR r IN SELECT oid::regprocedure AS sig
             FROM pg_proc
             WHERE proname = 'spCreateFormCategory'
               AND pronamespace = '__mj_bizappsforms'::regnamespace
    LOOP
        EXECUTE 'DROP FUNCTION ' || r.sig::text;
    END LOOP;
END
$do$;

CREATE OR REPLACE FUNCTION "__mj_bizappsforms"."spCreateFormCategory"(
    p_id UUID DEFAULT NULL,
    p_name varchar(255) DEFAULT NULL,
    p_description_clear boolean DEFAULT false,
    p_description TEXT DEFAULT NULL,
    p_parentid_clear boolean DEFAULT false,
    p_parentid UUID DEFAULT NULL,
    p_iconclass_clear boolean DEFAULT false,
    p_iconclass varchar(100) DEFAULT NULL,
    p_displayrank int DEFAULT NULL,
    p_isactive BOOLEAN DEFAULT NULL
) RETURNS SETOF "__mj_bizappsforms"."vwFormCategories" AS $$
DECLARE
    v_new_id UUID;
BEGIN
    v_new_id := COALESCE(p_id, gen_random_uuid());
    INSERT INTO "__mj_bizappsforms"."FormCategory"
        (
            "ID",
            "Name",
                "Description",
                "ParentID",
                "IconClass",
                "DisplayRank",
                "IsActive"
        )
    VALUES
        (
            v_new_id,
            p_name,
                CASE WHEN p_description_clear = true THEN NULL ELSE COALESCE(p_description, NULL) END,
                CASE WHEN p_parentid_clear = true THEN NULL ELSE COALESCE(p_parentid, NULL) END,
                CASE WHEN p_iconclass_clear = true THEN NULL ELSE COALESCE(p_iconclass, NULL) END,
                COALESCE(p_displayrank, 0),
                COALESCE(p_isactive, TRUE)
        )
    ;

    RETURN QUERY
    SELECT * FROM "__mj_bizappsforms"."vwFormCategories"
    WHERE "ID" = v_new_id;
END;
$$ LANGUAGE plpgsql;
GRANT EXECUTE ON FUNCTION "__mj_bizappsforms"."spCreateFormCategory" TO "cdp_Developer";
GRANT EXECUTE ON FUNCTION "__mj_bizappsforms"."spCreateFormCategory" TO "cdp_Integration";


-- ============================================================
-- PostgreSQL Generated SQL for Entity: MJ_BizApps_Forms: Form Categories
-- Item: spUpdateFormCategory
-- ============================================================

------------------------------------------------------------
----- UPDATE FUNCTION FOR FormCategory
------------------------------------------------------------
DO $do$
DECLARE r RECORD;
BEGIN
    FOR r IN SELECT oid::regprocedure AS sig
             FROM pg_proc
             WHERE proname = 'spUpdateFormCategory'
               AND pronamespace = '__mj_bizappsforms'::regnamespace
    LOOP
        EXECUTE 'DROP FUNCTION ' || r.sig::text;
    END LOOP;
END
$do$;

CREATE OR REPLACE FUNCTION "__mj_bizappsforms"."spUpdateFormCategory"(
    p_id UUID,
    p_name varchar(255) DEFAULT NULL,
    p_description_clear boolean DEFAULT false,
    p_description TEXT DEFAULT NULL,
    p_parentid_clear boolean DEFAULT false,
    p_parentid UUID DEFAULT NULL,
    p_iconclass_clear boolean DEFAULT false,
    p_iconclass varchar(100) DEFAULT NULL,
    p_displayrank int DEFAULT NULL,
    p_isactive BOOLEAN DEFAULT NULL
) RETURNS SETOF "__mj_bizappsforms"."vwFormCategories" AS $$
DECLARE
    v_updated_count INTEGER;
BEGIN
    UPDATE "__mj_bizappsforms"."FormCategory"
    SET
        "Name" = COALESCE(p_name, "Name"),
        "Description" = CASE WHEN p_description_clear = true THEN NULL ELSE COALESCE(p_description, "Description") END,
        "ParentID" = CASE WHEN p_parentid_clear = true THEN NULL ELSE COALESCE(p_parentid, "ParentID") END,
        "IconClass" = CASE WHEN p_iconclass_clear = true THEN NULL ELSE COALESCE(p_iconclass, "IconClass") END,
        "DisplayRank" = COALESCE(p_displayrank, "DisplayRank"),
        "IsActive" = COALESCE(p_isactive, "IsActive")
    WHERE
        "ID" = p_id;

    GET DIAGNOSTICS v_updated_count = ROW_COUNT;

    IF v_updated_count = 0 THEN
        -- Nothing was updated, return empty result set
        RETURN;
    END IF;

    -- Return the updated record from the base view
    RETURN QUERY
    SELECT * FROM "__mj_bizappsforms"."vwFormCategories"
    WHERE "ID" = p_id;
END;
$$ LANGUAGE plpgsql;
GRANT EXECUTE ON FUNCTION "__mj_bizappsforms"."spUpdateFormCategory" TO "cdp_Developer";
GRANT EXECUTE ON FUNCTION "__mj_bizappsforms"."spUpdateFormCategory" TO "cdp_Integration";


------------------------------------------------------------
----- TRIGGER FOR __mj_UpdatedAt field for the FormCategory table
------------------------------------------------------------
CREATE OR REPLACE FUNCTION "__mj_bizappsforms"."fn_trg_update_form_category"()
RETURNS TRIGGER AS $$
BEGIN
    NEW."__mj_UpdatedAt" := NOW() AT TIME ZONE 'UTC';
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS "trg_update_form_category" ON "__mj_bizappsforms"."FormCategory";

CREATE TRIGGER "trg_update_form_category"
BEFORE UPDATE ON "__mj_bizappsforms"."FormCategory"
FOR EACH ROW
EXECUTE FUNCTION "__mj_bizappsforms"."fn_trg_update_form_category"();



-- ============================================================
-- PostgreSQL Generated SQL for Entity: MJ_BizApps_Forms: Form Categories
-- Item: spDeleteFormCategory
-- ============================================================

------------------------------------------------------------
----- DELETE FUNCTION FOR FormCategory
------------------------------------------------------------
DO $do$
DECLARE r RECORD;
BEGIN
    FOR r IN SELECT oid::regprocedure AS sig
             FROM pg_proc
             WHERE proname = 'spDeleteFormCategory'
               AND pronamespace = '__mj_bizappsforms'::regnamespace
    LOOP
        EXECUTE 'DROP FUNCTION ' || r.sig::text;
    END LOOP;
END
$do$;

CREATE OR REPLACE FUNCTION "__mj_bizappsforms"."spDeleteFormCategory"(
    p_id UUID
) RETURNS TABLE("ID" UUID) AS $$
#variable_conflict use_column
DECLARE
    v_affected_count INTEGER;
BEGIN

    DELETE FROM "__mj_bizappsforms"."FormCategory"
    WHERE "ID" = p_id;

    GET DIAGNOSTICS v_affected_count = ROW_COUNT;

    IF v_affected_count = 0 THEN
        RETURN QUERY SELECT NULL::UUID AS "ID";
    ELSE
        RETURN QUERY SELECT p_id AS "ID";
    END IF;
END;
$$ LANGUAGE plpgsql;
GRANT EXECUTE ON FUNCTION "__mj_bizappsforms"."spDeleteFormCategory" TO "cdp_Developer";
GRANT EXECUTE ON FUNCTION "__mj_bizappsforms"."spDeleteFormCategory" TO "cdp_Integration";

-- ============================================================
-- PostgreSQL Generated SQL for Entity: MJ_BizApps_Forms: Forms
-- Item: Index for Foreign Keys
-- ============================================================
CREATE INDEX IF NOT EXISTS "idx_auto_mj_fkey_form_category_id"
    ON "__mj_bizappsforms"."Form" ("CategoryID");

CREATE INDEX IF NOT EXISTS "idx_auto_mj_fkey_form_style_id"
    ON "__mj_bizappsforms"."Form" ("StyleID");

CREATE INDEX IF NOT EXISTS "idx_auto_mj_fkey_form_owner_user_id"
    ON "__mj_bizappsforms"."Form" ("OwnerUserID");

CREATE INDEX IF NOT EXISTS "idx_auto_mj_fkey_form_template_source_form_id"
    ON "__mj_bizappsforms"."Form" ("TemplateSourceFormID");

-- ============================================================
-- PostgreSQL Generated SQL for Entity: MJ_BizApps_Forms: Forms
-- Item: vwForms
-- ============================================================

------------------------------------------------------------
----- BASE VIEW FOR ENTITY:      MJ_BizApps_Forms: Forms
-----               SCHEMA:      __mj_bizappsforms
-----               BASE TABLE:  Form
-----               PRIMARY KEY: ID
------------------------------------------------------------
DO $vw_regen$
DECLARE
  vsql CONSTANT TEXT := $vsql$CREATE OR REPLACE VIEW "__mj_bizappsforms"."vwForms"
AS
SELECT
    f.*,
    mjbizappsformsFormCategory_CategoryID."Name" AS "Category",
    mjbizappsformsFormStyle_StyleID."Name" AS "Style",
    MJUser_OwnerUserID."Name" AS "OwnerUser",
    mjbizappsformsForm_TemplateSourceFormID."Name" AS "TemplateSourceForm"
FROM
    "__mj_bizappsforms"."Form" AS f
LEFT OUTER JOIN
    "__mj_bizappsforms"."FormCategory" AS mjbizappsformsFormCategory_CategoryID
  ON
    "f"."CategoryID" = mjbizappsformsFormCategory_CategoryID."ID"
LEFT OUTER JOIN
    "__mj_bizappsforms"."FormStyle" AS mjbizappsformsFormStyle_StyleID
  ON
    "f"."StyleID" = mjbizappsformsFormStyle_StyleID."ID"
LEFT OUTER JOIN
    "__mj"."User" AS MJUser_OwnerUserID
  ON
    "f"."OwnerUserID" = MJUser_OwnerUserID."ID"
LEFT OUTER JOIN
    "__mj_bizappsforms"."Form" AS mjbizappsformsForm_TemplateSourceFormID
  ON
    "f"."TemplateSourceFormID" = mjbizappsformsForm_TemplateSourceFormID."ID"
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
        AND tc.relname = 'vwForms'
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
                           AND tc.relname = 'vwForms'
                           AND tc.relkind IN ('v', 'm')))
        AND (pp.prorettype = c.reltype
             OR EXISTS (SELECT 1 FROM pg_depend d
                        WHERE d.classid = 'pg_proc'::regclass
                          AND d.objid = pp.oid
                          AND d.refobjid = c.oid))
  );

  DROP VIEW IF EXISTS "__mj_bizappsforms"."vwForms" CASCADE;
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
GRANT SELECT ON "__mj_bizappsforms"."vwForms" TO "cdp_UI";
GRANT SELECT ON "__mj_bizappsforms"."vwForms" TO "cdp_Developer";
GRANT SELECT ON "__mj_bizappsforms"."vwForms" TO "cdp_Integration";

-- ============================================================
-- PostgreSQL Generated SQL for Entity: MJ_BizApps_Forms: Forms
-- Item: spCreateForm
-- ============================================================

------------------------------------------------------------
----- CREATE FUNCTION FOR Form
------------------------------------------------------------
DO $do$
DECLARE r RECORD;
BEGIN
    FOR r IN SELECT oid::regprocedure AS sig
             FROM pg_proc
             WHERE proname = 'spCreateForm'
               AND pronamespace = '__mj_bizappsforms'::regnamespace
    LOOP
        EXECUTE 'DROP FUNCTION ' || r.sig::text;
    END LOOP;
END
$do$;

CREATE OR REPLACE FUNCTION "__mj_bizappsforms"."spCreateForm"(
    p_id UUID DEFAULT NULL,
    p_name varchar(255) DEFAULT NULL,
    p_description_clear boolean DEFAULT false,
    p_description TEXT DEFAULT NULL,
    p_categoryid_clear boolean DEFAULT false,
    p_categoryid UUID DEFAULT NULL,
    p_styleid_clear boolean DEFAULT false,
    p_styleid UUID DEFAULT NULL,
    p_status varchar(20) DEFAULT NULL,
    p_owneruserid_clear boolean DEFAULT false,
    p_owneruserid UUID DEFAULT NULL,
    p_rendermode varchar(20) DEFAULT NULL,
    p_settings_clear boolean DEFAULT false,
    p_settings TEXT DEFAULT NULL,
    p_istemplate BOOLEAN DEFAULT NULL,
    p_templatesourceformid_clear boolean DEFAULT false,
    p_templatesourceformid UUID DEFAULT NULL
) RETURNS SETOF "__mj_bizappsforms"."vwForms" AS $$
DECLARE
    v_new_id UUID;
BEGIN
    v_new_id := COALESCE(p_id, gen_random_uuid());
    INSERT INTO "__mj_bizappsforms"."Form"
        (
            "ID",
            "Name",
                "Description",
                "CategoryID",
                "StyleID",
                "Status",
                "OwnerUserID",
                "RenderMode",
                "Settings",
                "IsTemplate",
                "TemplateSourceFormID"
        )
    VALUES
        (
            v_new_id,
            p_name,
                CASE WHEN p_description_clear = true THEN NULL ELSE COALESCE(p_description, NULL) END,
                CASE WHEN p_categoryid_clear = true THEN NULL ELSE COALESCE(p_categoryid, NULL) END,
                CASE WHEN p_styleid_clear = true THEN NULL ELSE COALESCE(p_styleid, NULL) END,
                COALESCE(p_status, 'Draft'),
                CASE WHEN p_owneruserid_clear = true THEN NULL ELSE COALESCE(p_owneruserid, NULL) END,
                COALESCE(p_rendermode, 'Scroll'),
                CASE WHEN p_settings_clear = true THEN NULL ELSE COALESCE(p_settings, NULL) END,
                COALESCE(p_istemplate, FALSE),
                CASE WHEN p_templatesourceformid_clear = true THEN NULL ELSE COALESCE(p_templatesourceformid, NULL) END
        )
    ;

    RETURN QUERY
    SELECT * FROM "__mj_bizappsforms"."vwForms"
    WHERE "ID" = v_new_id;
END;
$$ LANGUAGE plpgsql;
GRANT EXECUTE ON FUNCTION "__mj_bizappsforms"."spCreateForm" TO "cdp_Developer";
GRANT EXECUTE ON FUNCTION "__mj_bizappsforms"."spCreateForm" TO "cdp_Integration";


-- ============================================================
-- PostgreSQL Generated SQL for Entity: MJ_BizApps_Forms: Forms
-- Item: spUpdateForm
-- ============================================================

------------------------------------------------------------
----- UPDATE FUNCTION FOR Form
------------------------------------------------------------
DO $do$
DECLARE r RECORD;
BEGIN
    FOR r IN SELECT oid::regprocedure AS sig
             FROM pg_proc
             WHERE proname = 'spUpdateForm'
               AND pronamespace = '__mj_bizappsforms'::regnamespace
    LOOP
        EXECUTE 'DROP FUNCTION ' || r.sig::text;
    END LOOP;
END
$do$;

CREATE OR REPLACE FUNCTION "__mj_bizappsforms"."spUpdateForm"(
    p_id UUID,
    p_name varchar(255) DEFAULT NULL,
    p_description_clear boolean DEFAULT false,
    p_description TEXT DEFAULT NULL,
    p_categoryid_clear boolean DEFAULT false,
    p_categoryid UUID DEFAULT NULL,
    p_styleid_clear boolean DEFAULT false,
    p_styleid UUID DEFAULT NULL,
    p_status varchar(20) DEFAULT NULL,
    p_owneruserid_clear boolean DEFAULT false,
    p_owneruserid UUID DEFAULT NULL,
    p_rendermode varchar(20) DEFAULT NULL,
    p_settings_clear boolean DEFAULT false,
    p_settings TEXT DEFAULT NULL,
    p_istemplate BOOLEAN DEFAULT NULL,
    p_templatesourceformid_clear boolean DEFAULT false,
    p_templatesourceformid UUID DEFAULT NULL
) RETURNS SETOF "__mj_bizappsforms"."vwForms" AS $$
DECLARE
    v_updated_count INTEGER;
BEGIN
    UPDATE "__mj_bizappsforms"."Form"
    SET
        "Name" = COALESCE(p_name, "Name"),
        "Description" = CASE WHEN p_description_clear = true THEN NULL ELSE COALESCE(p_description, "Description") END,
        "CategoryID" = CASE WHEN p_categoryid_clear = true THEN NULL ELSE COALESCE(p_categoryid, "CategoryID") END,
        "StyleID" = CASE WHEN p_styleid_clear = true THEN NULL ELSE COALESCE(p_styleid, "StyleID") END,
        "Status" = COALESCE(p_status, "Status"),
        "OwnerUserID" = CASE WHEN p_owneruserid_clear = true THEN NULL ELSE COALESCE(p_owneruserid, "OwnerUserID") END,
        "RenderMode" = COALESCE(p_rendermode, "RenderMode"),
        "Settings" = CASE WHEN p_settings_clear = true THEN NULL ELSE COALESCE(p_settings, "Settings") END,
        "IsTemplate" = COALESCE(p_istemplate, "IsTemplate"),
        "TemplateSourceFormID" = CASE WHEN p_templatesourceformid_clear = true THEN NULL ELSE COALESCE(p_templatesourceformid, "TemplateSourceFormID") END
    WHERE
        "ID" = p_id;

    GET DIAGNOSTICS v_updated_count = ROW_COUNT;

    IF v_updated_count = 0 THEN
        -- Nothing was updated, return empty result set
        RETURN;
    END IF;

    -- Return the updated record from the base view
    RETURN QUERY
    SELECT * FROM "__mj_bizappsforms"."vwForms"
    WHERE "ID" = p_id;
END;
$$ LANGUAGE plpgsql;
GRANT EXECUTE ON FUNCTION "__mj_bizappsforms"."spUpdateForm" TO "cdp_Developer";
GRANT EXECUTE ON FUNCTION "__mj_bizappsforms"."spUpdateForm" TO "cdp_Integration";


------------------------------------------------------------
----- TRIGGER FOR __mj_UpdatedAt field for the Form table
------------------------------------------------------------
CREATE OR REPLACE FUNCTION "__mj_bizappsforms"."fn_trg_update_form"()
RETURNS TRIGGER AS $$
BEGIN
    NEW."__mj_UpdatedAt" := NOW() AT TIME ZONE 'UTC';
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS "trg_update_form" ON "__mj_bizappsforms"."Form";

CREATE TRIGGER "trg_update_form"
BEFORE UPDATE ON "__mj_bizappsforms"."Form"
FOR EACH ROW
EXECUTE FUNCTION "__mj_bizappsforms"."fn_trg_update_form"();



-- ============================================================
-- PostgreSQL Generated SQL for Entity: MJ_BizApps_Forms: Forms
-- Item: spDeleteForm
-- ============================================================

------------------------------------------------------------
----- DELETE FUNCTION FOR Form
------------------------------------------------------------
DO $do$
DECLARE r RECORD;
BEGIN
    FOR r IN SELECT oid::regprocedure AS sig
             FROM pg_proc
             WHERE proname = 'spDeleteForm'
               AND pronamespace = '__mj_bizappsforms'::regnamespace
    LOOP
        EXECUTE 'DROP FUNCTION ' || r.sig::text;
    END LOOP;
END
$do$;

CREATE OR REPLACE FUNCTION "__mj_bizappsforms"."spDeleteForm"(
    p_id UUID
) RETURNS TABLE("ID" UUID) AS $$
#variable_conflict use_column
DECLARE
    v_affected_count INTEGER;
BEGIN

    DELETE FROM "__mj_bizappsforms"."Form"
    WHERE "ID" = p_id;

    GET DIAGNOSTICS v_affected_count = ROW_COUNT;

    IF v_affected_count = 0 THEN
        RETURN QUERY SELECT NULL::UUID AS "ID";
    ELSE
        RETURN QUERY SELECT p_id AS "ID";
    END IF;
END;
$$ LANGUAGE plpgsql;
GRANT EXECUTE ON FUNCTION "__mj_bizappsforms"."spDeleteForm" TO "cdp_Developer";
GRANT EXECUTE ON FUNCTION "__mj_bizappsforms"."spDeleteForm" TO "cdp_Integration";
