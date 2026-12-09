-- ============================================================================
-- MemberJunction PostgreSQL Migration — V202609121200__v0.12.x__Distribution_Allowed_Origins.sql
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
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = '__mj_bizappsforms' AND table_name = 'FormDistribution' AND column_name = 'AllowedOrigins') THEN
    ALTER TABLE "__mj_bizappsforms"."FormDistribution" ADD COLUMN "AllowedOrigins" TEXT NULL;
  END IF;
END $$;

COMMENT ON COLUMN __mj_bizappsforms."FormDistribution"."AllowedOrigins" IS 'JSON array of the browser ORIGINS permitted to embed this distribution and call the public form API with its link — e.g. ["https://careers.acme.com","https://acme.com:8443"]. Values are full origins exactly as a browser sends them (scheme, host, optional port), matched EXACTLY after case-normalising scheme and host. No wildcards and no subdomain implication: "acme.com" does not admit "https://careers.acme.com", and an author needing three subdomains names three origins — a pattern is refused at authoring time rather than accepted and ignored. Plain http is accepted only for loopback hosts, so a local harness is authorable without a proxy. NULL or an empty array (the default, and every distribution until an author sets one) means UNRESTRICTED, so no existing embed changes behaviour. Once ANY origin is authored the distribution is fail-closed: the respondent host page is served with a Content-Security-Policy frame-ancestors directive naming exactly these origins, and a public API call whose Origin is neither this API''s own origin nor one of them is refused. An authored value that parses to nothing usable is a refusal of everything, never a fall back to unrestricted. Defense in depth behind the magic link, not a replacement for it: it bounds where a leaked multi-use link can be replayed. The array container differs deliberately from the keyed object bizapps-caliber uses for Step.AllowedOrigins, which is keyed only because Caliber steps inherit and must tombstone an inherited origin; a Forms distribution is a leaf and inherits from nothing. The per-entry grammar is identical.';

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM "__mj"."EntityField" WHERE "ID" = 'a6472dd2-acf7-49ec-9957-cfa83f30fcb6' OR ("EntityID" = '1FC60BDA-25B8-473B-ACE5-1238670D3535' AND "Name" = 'AllowDeviceResume')) THEN
    INSERT INTO "__mj"."EntityField" ("ID", "EntityID", "Sequence", "Name", "DisplayName", "Description", "Type", "Length", "Precision", "Scale", "AllowsNull", "DefaultValue", "AutoIncrement", "AllowUpdateAPI", "IsVirtual", "IsComputed", "RelatedEntityID", "RelatedEntityFieldName", "IsNameField", "IncludeInUserSearchAPI", "IncludeRelatedEntityNameFieldInBaseView", "DefaultInView", "IsPrimaryKey", "IsUnique", "RelatedEntityDisplayType", "__mj_CreatedAt", "__mj_UpdatedAt") VALUES ('a6472dd2-acf7-49ec-9957-cfa83f30fcb6', '1FC60BDA-25B8-473B-ACE5-1238670D3535' /* Entity: MJ_BizApps_Forms: Form Distributions */, (SELECT COALESCE(MAX("Sequence"), 0) + 1 FROM "__mj"."EntityField" WHERE "EntityID" = '1FC60BDA-25B8-473B-ACE5-1238670D3535'), 'AllowDeviceResume', 'Allow Device Resume', 'Owner switch for same-device resume on this link. When 1 (the default) the respondent host mints a single-use device invite after the first partial save and holds its raw token in an HttpOnly cookie scoped to that form''s route, so reopening the link in the same browser restores the draft; every resume rotates the token. Set 0 for kiosks and shared devices: no device invite is minted, and any cookie a browser still holds is cleared without being redeemed. It does not affect the emailed resume link, which works on any device.', 'bit', 1, 1, 0, FALSE, '(1)', FALSE, TRUE, FALSE, FALSE, NULL, NULL, FALSE, FALSE, FALSE, FALSE, FALSE, FALSE, 'Search', NOW(), NOW());
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM "__mj"."EntityField" WHERE "ID" = '4ac66338-e47e-465c-82ac-21061ed92df5' OR ("EntityID" = '1FC60BDA-25B8-473B-ACE5-1238670D3535' AND "Name" = 'AllowedOrigins')) THEN
    INSERT INTO "__mj"."EntityField" ("ID", "EntityID", "Sequence", "Name", "DisplayName", "Description", "Type", "Length", "Precision", "Scale", "AllowsNull", "DefaultValue", "AutoIncrement", "AllowUpdateAPI", "IsVirtual", "IsComputed", "RelatedEntityID", "RelatedEntityFieldName", "IsNameField", "IncludeInUserSearchAPI", "IncludeRelatedEntityNameFieldInBaseView", "DefaultInView", "IsPrimaryKey", "IsUnique", "RelatedEntityDisplayType", "__mj_CreatedAt", "__mj_UpdatedAt") VALUES ('4ac66338-e47e-465c-82ac-21061ed92df5', '1FC60BDA-25B8-473B-ACE5-1238670D3535' /* Entity: MJ_BizApps_Forms: Form Distributions */, (SELECT COALESCE(MAX("Sequence"), 0) + 1 FROM "__mj"."EntityField" WHERE "EntityID" = '1FC60BDA-25B8-473B-ACE5-1238670D3535'), 'AllowedOrigins', 'Allowed Origins', 'JSON array of the browser ORIGINS permitted to embed this distribution and call the public form API with its link — e.g. ["https://careers.acme.com","https://acme.com:8443"]. Values are full origins exactly as a browser sends them (scheme, host, optional port), matched EXACTLY after case-normalising scheme and host. No wildcards and no subdomain implication: "acme.com" does not admit "https://careers.acme.com", and an author needing three subdomains names three origins — a pattern is refused at authoring time rather than accepted and ignored. Plain http is accepted only for loopback hosts, so a local harness is authorable without a proxy. NULL or an empty array (the default, and every distribution until an author sets one) means UNRESTRICTED, so no existing embed changes behaviour. Once ANY origin is authored the distribution is fail-closed: the respondent host page is served with a Content-Security-Policy frame-ancestors directive naming exactly these origins, and a public API call whose Origin is neither this API''s own origin nor one of them is refused. An authored value that parses to nothing usable is a refusal of everything, never a fall back to unrestricted. Defense in depth behind the magic link, not a replacement for it: it bounds where a leaked multi-use link can be replayed. The array container differs deliberately from the keyed object bizapps-caliber uses for Step.AllowedOrigins, which is keyed only because Caliber steps inherit and must tombstone an inherited origin; a Forms distribution is a leaf and inherits from nothing. The per-entry grammar is identical.', 'nvarchar', -1, 0, 0, TRUE, NULL, FALSE, TRUE, FALSE, FALSE, NULL, NULL, FALSE, FALSE, FALSE, FALSE, FALSE, FALSE, 'Search', NOW(), NOW());
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM "__mj"."EntityField" WHERE "ID" = '28a7247c-d780-488f-a6e4-5da898da715c' OR ("EntityID" = '63600739-7165-4BDC-B7D7-19A1B1951DFA' AND "Name" = 'FormDistributionID')) THEN
    INSERT INTO "__mj"."EntityField" ("ID", "EntityID", "Sequence", "Name", "DisplayName", "Description", "Type", "Length", "Precision", "Scale", "AllowsNull", "DefaultValue", "AutoIncrement", "AllowUpdateAPI", "IsVirtual", "IsComputed", "RelatedEntityID", "RelatedEntityFieldName", "IsNameField", "IncludeInUserSearchAPI", "IncludeRelatedEntityNameFieldInBaseView", "DefaultInView", "IsPrimaryKey", "IsUnique", "RelatedEntityDisplayType", "__mj_CreatedAt", "__mj_UpdatedAt") VALUES ('28a7247c-d780-488f-a6e4-5da898da715c', '63600739-7165-4BDC-B7D7-19A1B1951DFA' /* Entity: MJ_BizApps_Forms: Form Responses */, (SELECT COALESCE(MAX("Sequence"), 0) + 1 FROM "__mj"."EntityField" WHERE "EntityID" = '63600739-7165-4BDC-B7D7-19A1B1951DFA'), 'FormDistributionID', 'Form Distribution ID', 'The distribution this response was submitted through, stamped once when the row is created and never rewritten. A resume session is scoped to one FormResponse, and it must still be able to load the definition of the link it came through — so the row-level-security filter that permits that read needs a real column to name. Putting it on JSON_VALUE(SourceMetadata) instead would make a free-form JSON blob the authorization key. NULL on rows created before resume shipped; those rows are not resumable by either channel.', 'uniqueidentifier', 16, 0, 0, TRUE, NULL, FALSE, TRUE, FALSE, FALSE, '1FC60BDA-25B8-473B-ACE5-1238670D3535', 'ID', FALSE, FALSE, TRUE, FALSE, FALSE, FALSE, 'Search', NOW(), NOW());
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM "__mj"."EntityField" WHERE "ID" = '0fce1dbc-5bc4-4ae1-87ed-866e41f1147e' OR ("EntityID" = '63600739-7165-4BDC-B7D7-19A1B1951DFA' AND "Name" = 'FormDistribution')) THEN
    INSERT INTO "__mj"."EntityField" ("ID", "EntityID", "Sequence", "Name", "DisplayName", "Description", "Type", "Length", "Precision", "Scale", "AllowsNull", "DefaultValue", "AutoIncrement", "AllowUpdateAPI", "IsVirtual", "IsComputed", "RelatedEntityID", "RelatedEntityFieldName", "IsNameField", "IncludeInUserSearchAPI", "IncludeRelatedEntityNameFieldInBaseView", "DefaultInView", "IsPrimaryKey", "IsUnique", "RelatedEntityDisplayType", "__mj_CreatedAt", "__mj_UpdatedAt") VALUES ('0fce1dbc-5bc4-4ae1-87ed-866e41f1147e', '63600739-7165-4BDC-B7D7-19A1B1951DFA' /* Entity: MJ_BizApps_Forms: Form Responses */, (SELECT COALESCE(MAX("Sequence"), 0) + 1 FROM "__mj"."EntityField" WHERE "EntityID" = '63600739-7165-4BDC-B7D7-19A1B1951DFA'), 'FormDistribution', 'Form Distribution', NULL, 'nvarchar', 510, 0, 0, TRUE, NULL, FALSE, FALSE, TRUE, FALSE, NULL, NULL, FALSE, FALSE, FALSE, FALSE, FALSE, FALSE, 'Search', NOW(), NOW());
  END IF;
END $$;

-- ===================== CodeGen (native PG, baked) =====================

-- ============================================================
-- PostgreSQL Generated SQL for Entity: MJ_BizApps_Forms: Form Distributions
-- Item: Index for Foreign Keys
-- ============================================================
CREATE INDEX IF NOT EXISTS "idx_auto_mj_fkey_form_distribution_form_id"
    ON "__mj_bizappsforms"."FormDistribution" ("FormID");

-- ============================================================
-- PostgreSQL Generated SQL for Entity: MJ_BizApps_Forms: Form Distributions
-- Item: vwFormDistributions
-- ============================================================

------------------------------------------------------------
----- BASE VIEW FOR ENTITY:      MJ_BizApps_Forms: Form Distributions
-----               SCHEMA:      __mj_bizappsforms
-----               BASE TABLE:  FormDistribution
-----               PRIMARY KEY: ID
------------------------------------------------------------
DO $vw_regen$
DECLARE
  vsql CONSTANT TEXT := $vsql$CREATE OR REPLACE VIEW "__mj_bizappsforms"."vwFormDistributions"
AS
SELECT
    f.*,
    mjbizappsformsForm_FormID."Name" AS "Form"
FROM
    "__mj_bizappsforms"."FormDistribution" AS f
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
        AND tc.relname = 'vwFormDistributions'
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
                           AND tc.relname = 'vwFormDistributions'
                           AND tc.relkind IN ('v', 'm')))
        AND (pp.prorettype = c.reltype
             OR EXISTS (SELECT 1 FROM pg_depend d
                        WHERE d.classid = 'pg_proc'::regclass
                          AND d.objid = pp.oid
                          AND d.refobjid = c.oid))
  );

  DROP VIEW IF EXISTS "__mj_bizappsforms"."vwFormDistributions" CASCADE;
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
GRANT SELECT ON "__mj_bizappsforms"."vwFormDistributions" TO "cdp_UI";
GRANT SELECT ON "__mj_bizappsforms"."vwFormDistributions" TO "cdp_Developer";
GRANT SELECT ON "__mj_bizappsforms"."vwFormDistributions" TO "cdp_Integration";

-- ============================================================
-- PostgreSQL Generated SQL for Entity: MJ_BizApps_Forms: Form Distributions
-- Item: spCreateFormDistribution
-- ============================================================

------------------------------------------------------------
----- CREATE FUNCTION FOR FormDistribution
------------------------------------------------------------
DO $do$
DECLARE r RECORD;
BEGIN
    FOR r IN SELECT oid::regprocedure AS sig
             FROM pg_proc
             WHERE proname = 'spCreateFormDistribution'
               AND pronamespace = '__mj_bizappsforms'::regnamespace
    LOOP
        EXECUTE 'DROP FUNCTION ' || r.sig::text;
    END LOOP;
END
$do$;

CREATE OR REPLACE FUNCTION "__mj_bizappsforms"."spCreateFormDistribution"(
    p_id UUID DEFAULT NULL,
    p_formid UUID DEFAULT NULL,
    p_name varchar(255) DEFAULT NULL,
    p_slug_clear boolean DEFAULT false,
    p_slug varchar(255) DEFAULT NULL,
    p_channeltype varchar(20) DEFAULT NULL,
    p_status varchar(20) DEFAULT NULL,
    p_openat_clear boolean DEFAULT false,
    p_openat TIMESTAMPTZ DEFAULT NULL,
    p_closeat_clear boolean DEFAULT false,
    p_closeat TIMESTAMPTZ DEFAULT NULL,
    p_maxresponses_clear boolean DEFAULT false,
    p_maxresponses int DEFAULT NULL,
    p_responsecount int DEFAULT NULL,
    p_magiclinkinviteid_clear boolean DEFAULT false,
    p_magiclinkinviteid UUID DEFAULT NULL,
    p_captcharequired BOOLEAN DEFAULT NULL,
    p_isactive BOOLEAN DEFAULT NULL,
    p_publiclinktoken_clear boolean DEFAULT false,
    p_publiclinktoken varchar(255) DEFAULT NULL,
    p_allowdeviceresume BOOLEAN DEFAULT NULL,
    p_allowedorigins_clear boolean DEFAULT false,
    p_allowedorigins TEXT DEFAULT NULL
) RETURNS SETOF "__mj_bizappsforms"."vwFormDistributions" AS $$
DECLARE
    v_new_id UUID;
BEGIN
    v_new_id := COALESCE(p_id, gen_random_uuid());
    INSERT INTO "__mj_bizappsforms"."FormDistribution"
        (
            "ID",
            "FormID",
                "Name",
                "Slug",
                "ChannelType",
                "Status",
                "OpenAt",
                "CloseAt",
                "MaxResponses",
                "ResponseCount",
                "MagicLinkInviteID",
                "CaptchaRequired",
                "IsActive",
                "PublicLinkToken",
                "AllowDeviceResume",
                "AllowedOrigins"
        )
    VALUES
        (
            v_new_id,
            p_formid,
                p_name,
                CASE WHEN p_slug_clear = true THEN NULL ELSE COALESCE(p_slug, NULL) END,
                COALESCE(p_channeltype, 'PublicLink'),
                COALESCE(p_status, 'Draft'),
                CASE WHEN p_openat_clear = true THEN NULL ELSE COALESCE(p_openat, NULL) END,
                CASE WHEN p_closeat_clear = true THEN NULL ELSE COALESCE(p_closeat, NULL) END,
                CASE WHEN p_maxresponses_clear = true THEN NULL ELSE COALESCE(p_maxresponses, NULL) END,
                COALESCE(p_responsecount, 0),
                CASE WHEN p_magiclinkinviteid_clear = true THEN NULL ELSE COALESCE(p_magiclinkinviteid, NULL) END,
                COALESCE(p_captcharequired, FALSE),
                COALESCE(p_isactive, TRUE),
                CASE WHEN p_publiclinktoken_clear = true THEN NULL ELSE COALESCE(p_publiclinktoken, NULL) END,
                COALESCE(p_allowdeviceresume, TRUE),
                CASE WHEN p_allowedorigins_clear = true THEN NULL ELSE COALESCE(p_allowedorigins, NULL) END
        )
    ;

    RETURN QUERY
    SELECT * FROM "__mj_bizappsforms"."vwFormDistributions"
    WHERE "ID" = v_new_id;
END;
$$ LANGUAGE plpgsql;
GRANT EXECUTE ON FUNCTION "__mj_bizappsforms"."spCreateFormDistribution" TO "cdp_Developer";
GRANT EXECUTE ON FUNCTION "__mj_bizappsforms"."spCreateFormDistribution" TO "cdp_Integration";


-- ============================================================
-- PostgreSQL Generated SQL for Entity: MJ_BizApps_Forms: Form Distributions
-- Item: spUpdateFormDistribution
-- ============================================================

------------------------------------------------------------
----- UPDATE FUNCTION FOR FormDistribution
------------------------------------------------------------
DO $do$
DECLARE r RECORD;
BEGIN
    FOR r IN SELECT oid::regprocedure AS sig
             FROM pg_proc
             WHERE proname = 'spUpdateFormDistribution'
               AND pronamespace = '__mj_bizappsforms'::regnamespace
    LOOP
        EXECUTE 'DROP FUNCTION ' || r.sig::text;
    END LOOP;
END
$do$;

CREATE OR REPLACE FUNCTION "__mj_bizappsforms"."spUpdateFormDistribution"(
    p_id UUID,
    p_formid UUID DEFAULT NULL,
    p_name varchar(255) DEFAULT NULL,
    p_slug_clear boolean DEFAULT false,
    p_slug varchar(255) DEFAULT NULL,
    p_channeltype varchar(20) DEFAULT NULL,
    p_status varchar(20) DEFAULT NULL,
    p_openat_clear boolean DEFAULT false,
    p_openat TIMESTAMPTZ DEFAULT NULL,
    p_closeat_clear boolean DEFAULT false,
    p_closeat TIMESTAMPTZ DEFAULT NULL,
    p_maxresponses_clear boolean DEFAULT false,
    p_maxresponses int DEFAULT NULL,
    p_responsecount int DEFAULT NULL,
    p_magiclinkinviteid_clear boolean DEFAULT false,
    p_magiclinkinviteid UUID DEFAULT NULL,
    p_captcharequired BOOLEAN DEFAULT NULL,
    p_isactive BOOLEAN DEFAULT NULL,
    p_publiclinktoken_clear boolean DEFAULT false,
    p_publiclinktoken varchar(255) DEFAULT NULL,
    p_allowdeviceresume BOOLEAN DEFAULT NULL,
    p_allowedorigins_clear boolean DEFAULT false,
    p_allowedorigins TEXT DEFAULT NULL
) RETURNS SETOF "__mj_bizappsforms"."vwFormDistributions" AS $$
DECLARE
    v_updated_count INTEGER;
BEGIN
    UPDATE "__mj_bizappsforms"."FormDistribution"
    SET
        "FormID" = COALESCE(p_formid, "FormID"),
        "Name" = COALESCE(p_name, "Name"),
        "Slug" = CASE WHEN p_slug_clear = true THEN NULL ELSE COALESCE(p_slug, "Slug") END,
        "ChannelType" = COALESCE(p_channeltype, "ChannelType"),
        "Status" = COALESCE(p_status, "Status"),
        "OpenAt" = CASE WHEN p_openat_clear = true THEN NULL ELSE COALESCE(p_openat, "OpenAt") END,
        "CloseAt" = CASE WHEN p_closeat_clear = true THEN NULL ELSE COALESCE(p_closeat, "CloseAt") END,
        "MaxResponses" = CASE WHEN p_maxresponses_clear = true THEN NULL ELSE COALESCE(p_maxresponses, "MaxResponses") END,
        "ResponseCount" = COALESCE(p_responsecount, "ResponseCount"),
        "MagicLinkInviteID" = CASE WHEN p_magiclinkinviteid_clear = true THEN NULL ELSE COALESCE(p_magiclinkinviteid, "MagicLinkInviteID") END,
        "CaptchaRequired" = COALESCE(p_captcharequired, "CaptchaRequired"),
        "IsActive" = COALESCE(p_isactive, "IsActive"),
        "PublicLinkToken" = CASE WHEN p_publiclinktoken_clear = true THEN NULL ELSE COALESCE(p_publiclinktoken, "PublicLinkToken") END,
        "AllowDeviceResume" = COALESCE(p_allowdeviceresume, "AllowDeviceResume"),
        "AllowedOrigins" = CASE WHEN p_allowedorigins_clear = true THEN NULL ELSE COALESCE(p_allowedorigins, "AllowedOrigins") END
    WHERE
        "ID" = p_id;

    GET DIAGNOSTICS v_updated_count = ROW_COUNT;

    IF v_updated_count = 0 THEN
        -- Nothing was updated, return empty result set
        RETURN;
    END IF;

    -- Return the updated record from the base view
    RETURN QUERY
    SELECT * FROM "__mj_bizappsforms"."vwFormDistributions"
    WHERE "ID" = p_id;
END;
$$ LANGUAGE plpgsql;
GRANT EXECUTE ON FUNCTION "__mj_bizappsforms"."spUpdateFormDistribution" TO "cdp_Developer";
GRANT EXECUTE ON FUNCTION "__mj_bizappsforms"."spUpdateFormDistribution" TO "cdp_Integration";


------------------------------------------------------------
----- TRIGGER FOR __mj_UpdatedAt field for the FormDistribution table
------------------------------------------------------------
CREATE OR REPLACE FUNCTION "__mj_bizappsforms"."fn_trg_update_form_distribution"()
RETURNS TRIGGER AS $$
BEGIN
    NEW."__mj_UpdatedAt" := NOW() AT TIME ZONE 'UTC';
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS "trg_update_form_distribution" ON "__mj_bizappsforms"."FormDistribution";

CREATE TRIGGER "trg_update_form_distribution"
BEFORE UPDATE ON "__mj_bizappsforms"."FormDistribution"
FOR EACH ROW
EXECUTE FUNCTION "__mj_bizappsforms"."fn_trg_update_form_distribution"();



-- ============================================================
-- PostgreSQL Generated SQL for Entity: MJ_BizApps_Forms: Form Distributions
-- Item: spDeleteFormDistribution
-- ============================================================

------------------------------------------------------------
----- DELETE FUNCTION FOR FormDistribution
------------------------------------------------------------
DO $do$
DECLARE r RECORD;
BEGIN
    FOR r IN SELECT oid::regprocedure AS sig
             FROM pg_proc
             WHERE proname = 'spDeleteFormDistribution'
               AND pronamespace = '__mj_bizappsforms'::regnamespace
    LOOP
        EXECUTE 'DROP FUNCTION ' || r.sig::text;
    END LOOP;
END
$do$;

CREATE OR REPLACE FUNCTION "__mj_bizappsforms"."spDeleteFormDistribution"(
    p_id UUID
) RETURNS TABLE("ID" UUID) AS $$
#variable_conflict use_column
DECLARE
    v_affected_count INTEGER;
BEGIN

    DELETE FROM "__mj_bizappsforms"."FormDistribution"
    WHERE "ID" = p_id;

    GET DIAGNOSTICS v_affected_count = ROW_COUNT;

    IF v_affected_count = 0 THEN
        RETURN QUERY SELECT NULL::UUID AS "ID";
    ELSE
        RETURN QUERY SELECT p_id AS "ID";
    END IF;
END;
$$ LANGUAGE plpgsql;
GRANT EXECUTE ON FUNCTION "__mj_bizappsforms"."spDeleteFormDistribution" TO "cdp_Developer";
GRANT EXECUTE ON FUNCTION "__mj_bizappsforms"."spDeleteFormDistribution" TO "cdp_Integration";
