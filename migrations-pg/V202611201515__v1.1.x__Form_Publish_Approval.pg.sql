-- ============================================================================
-- MemberJunction PostgreSQL Migration
-- Converted from SQL Server using TypeScript conversion pipeline
-- ============================================================================

-- Extensions
-- None required: UUID defaults use the built-in gen_random_uuid() (PostgreSQL 13+).

-- Schema
--
-- The schema name is emitted UNQUOTED, so PostgreSQL folds it to lowercase. That is deliberate and
-- self-consistent: everything downstream in a converted migration refers to it unquoted too, so
-- both definition and lookup land on the same folded name.
--
-- DOWNSTREAM NOTE for the build engineer: a PostgreSQL database that was populated by an EARLIER
-- converter — one that emitted a quoted, case-preserved name — already holds that mixed-case
-- schema: for a target named MySchema_Name, the quoted "MySchema_Name". Re-converting against
-- that database creates a SECOND, empty schema myschema_name rather than reusing the existing
-- one, because IF NOT EXISTS compares the folded name and finds no match. The repo's own committed
-- migrations-pg files are unaffected (the only quoted CREATE SCHEMAs there are the four pg_dump
-- baselines, which this path does not produce), so this is an open-app / downstream concern, not
-- one for this repo's Flyway history.
CREATE SCHEMA IF NOT EXISTS __mj_BizAppsForms;
SET search_path TO __mj_BizAppsForms, public;

-- Ensure backslashes in string literals are treated literally (not as escape sequences)
SET standard_conforming_strings = on;

-- NOTE: Earlier converter versions made INTEGER to BOOLEAN cast implicit by
-- modifying the system catalog so SS-style INSERT INTO bool_col VALUES (1)
-- would work. That modification required pg_catalog write privileges, which
-- managed PG (RDS, Aurora, Cloud SQL, Azure) does not grant. As of v5.30 all
-- bulk INSERTs are emitted with native TRUE/FALSE values directly, so the
-- cast modification is no longer needed. Removed to support managed-PG
-- installs out of the box.


-- ===================== DDL: Tables, PKs, Indexes =====================

ALTER TABLE __mj_BizAppsForms."Form"
 ADD COLUMN IF NOT EXISTS "RequiresPublishApproval" BOOLEAN NOT NULL CONSTRAINT "DF_Form_RequiresPublishApproval" DEFAULT FALSE,
 ADD COLUMN IF NOT EXISTS "PublishApproverRoleID" UUID NULL
        CONSTRAINT "FK_Form_PublishApproverRole" REFERENCES ${mjSchema}."Role"("ID");

ALTER TABLE __mj_BizAppsForms."FormVersion"
 ADD COLUMN IF NOT EXISTS "ApprovalWorkflowTaskID" UUID NULL
        CONSTRAINT "FK_FormVersion_ApprovalWorkflowTask" REFERENCES ${mjSchema}."Task"("ID"),
 ADD COLUMN IF NOT EXISTS "ReviewNotes" VARCHAR(2000) NULL;

CREATE UNIQUE  INDEX IF NOT EXISTS "UQ_FormVersion_OneInReview"
    ON __mj_BizAppsForms."FormVersion" ("FormID") NULLS NOT DISTINCT
    WHERE "Status" = 'InReview';

CREATE INDEX IF NOT EXISTS "IDX_AUTO_MJ_FKEY_Form_CategoryID" ON __mj_BizAppsForms."Form" ("CategoryID");

CREATE INDEX IF NOT EXISTS "IDX_AUTO_MJ_FKEY_Form_StyleID" ON __mj_BizAppsForms."Form" ("StyleID");

CREATE INDEX IF NOT EXISTS "IDX_AUTO_MJ_FKEY_Form_OwnerUserID" ON __mj_BizAppsForms."Form" ("OwnerUserID");

CREATE INDEX IF NOT EXISTS "IDX_AUTO_MJ_FKEY_Form_TemplateSourceFormID" ON __mj_BizAppsForms."Form" ("TemplateSourceFormID");

CREATE INDEX IF NOT EXISTS "IDX_AUTO_MJ_FKEY_Form_PublishApproverRoleID" ON __mj_BizAppsForms."Form" ("PublishApproverRoleID");


-- ===================== Views =====================

DO $do$
DECLARE
  v_target_schema CONSTANT TEXT := '__mj_bizappsforms';
  v_target_name CONSTANT TEXT := 'vwFormVersions';
  vsql CONSTANT TEXT := $vsql$CREATE OR REPLACE VIEW __mj_BizAppsForms."vwFormVersions"
AS SELECT
    f.*,
    "mjBizAppsFormsForm_FormID"."Name" AS "Form",
    "MJTask_ApprovalWorkflowTaskID"."Name" AS "ApprovalWorkflowTask"
FROM
    __mj_BizAppsForms."FormVersion" AS f
LEFT OUTER JOIN
    __mj_BizAppsForms."Form" AS "mjBizAppsFormsForm_FormID"
  ON
    f."FormID" = "mjBizAppsFormsForm_FormID"."ID"
LEFT OUTER JOIN
    ${mjSchema}."Task" AS "MJTask_ApprovalWorkflowTaskID"
  ON
    f."ApprovalWorkflowTaskID" = "MJTask_ApprovalWorkflowTaskID"."ID"$vsql$;
  v_target_oid OID;
  v_dep RECORD;
  v_captured JSONB[] := ARRAY[]::JSONB[];
  v_n INTEGER;
BEGIN
  EXECUTE vsql;
EXCEPTION WHEN invalid_table_definition THEN
  -- Column list changed; need CASCADE. Preserve dependent views first.
  SELECT c.oid INTO v_target_oid
  FROM pg_class c JOIN pg_namespace n ON c.relnamespace = n.oid
  WHERE n.nspname = v_target_schema AND c.relname = v_target_name AND c.relkind = 'v';
  IF v_target_oid IS NOT NULL THEN
    FOR v_dep IN
      WITH RECURSIVE deps AS (
        SELECT c.oid, c.relname AS name, n.nspname AS schema, 1 AS depth
        FROM pg_rewrite r
        JOIN pg_depend d ON d.objid = r.oid
        JOIN pg_class c ON c.oid = r.ev_class
        JOIN pg_namespace n ON c.relnamespace = n.oid
        WHERE d.refobjid = v_target_oid AND d.deptype = 'n'
          AND c.oid <> v_target_oid AND c.relkind = 'v'
        UNION
        SELECT c.oid, c.relname, n.nspname, p.depth + 1
        FROM deps p
        JOIN pg_rewrite r ON TRUE
        JOIN pg_depend d ON d.objid = r.oid AND d.refobjid = p.oid
        JOIN pg_class c ON c.oid = r.ev_class
        JOIN pg_namespace n ON c.relnamespace = n.oid
        WHERE c.relkind = 'v' AND c.oid <> p.oid
      )
      SELECT oid, name, schema, MAX(depth) AS max_depth,
             pg_catalog.pg_get_viewdef(oid, true) AS viewdef
      FROM deps GROUP BY oid, name, schema
      ORDER BY MAX(depth) ASC
    LOOP
      v_captured := v_captured || jsonb_build_object(
        'schema', v_dep.schema, 'name', v_dep.name, 'def', v_dep.viewdef);
    END LOOP;
  END IF;
  EXECUTE format('DROP VIEW IF EXISTS %I.%I CASCADE', v_target_schema, v_target_name);
  EXECUTE vsql;
  IF v_captured IS NOT NULL AND array_length(v_captured, 1) > 0 THEN
    FOR v_n IN 1..array_length(v_captured, 1) LOOP
      BEGIN
        EXECUTE format('CREATE VIEW %I.%I AS %s',
          v_captured[v_n]->>'schema', v_captured[v_n]->>'name', v_captured[v_n]->>'def');
      EXCEPTION WHEN others THEN
        RAISE WARNING 'Could not restore dependent view %.%: %',
          v_captured[v_n]->>'schema', v_captured[v_n]->>'name', SQLERRM;
      END;
    END LOOP;
  END IF;
END;
$do$;

DO $do$
DECLARE
  v_target_schema CONSTANT TEXT := '__mj_bizappsforms';
  v_target_name CONSTANT TEXT := 'vwForms';
  vsql CONSTANT TEXT := $vsql$CREATE OR REPLACE VIEW __mj_BizAppsForms."vwForms"
AS SELECT
    f.*,
    "mjBizAppsFormsFormCategory_CategoryID"."Name" AS "Category",
    "mjBizAppsFormsFormStyle_StyleID"."Name" AS "Style",
    "MJUser_OwnerUserID"."Name" AS "OwnerUser",
    "mjBizAppsFormsForm_TemplateSourceFormID"."Name" AS "TemplateSourceForm",
    "MJRole_PublishApproverRoleID"."Name" AS "PublishApproverRole"
FROM
    __mj_BizAppsForms."Form" AS f
LEFT OUTER JOIN
    __mj_BizAppsForms."FormCategory" AS "mjBizAppsFormsFormCategory_CategoryID"
  ON
    f."CategoryID" = "mjBizAppsFormsFormCategory_CategoryID"."ID"
LEFT OUTER JOIN
    __mj_BizAppsForms."FormStyle" AS "mjBizAppsFormsFormStyle_StyleID"
  ON
    f."StyleID" = "mjBizAppsFormsFormStyle_StyleID"."ID"
LEFT OUTER JOIN
    ${mjSchema}."User" AS "MJUser_OwnerUserID"
  ON
    f."OwnerUserID" = "MJUser_OwnerUserID"."ID"
LEFT OUTER JOIN
    __mj_BizAppsForms."Form" AS "mjBizAppsFormsForm_TemplateSourceFormID"
  ON
    f."TemplateSourceFormID" = "mjBizAppsFormsForm_TemplateSourceFormID"."ID"
LEFT OUTER JOIN
    ${mjSchema}."Role" AS "MJRole_PublishApproverRoleID"
  ON
    f."PublishApproverRoleID" = "MJRole_PublishApproverRoleID"."ID"$vsql$;
  v_target_oid OID;
  v_dep RECORD;
  v_captured JSONB[] := ARRAY[]::JSONB[];
  v_n INTEGER;
BEGIN
  EXECUTE vsql;
EXCEPTION WHEN invalid_table_definition THEN
  -- Column list changed; need CASCADE. Preserve dependent views first.
  SELECT c.oid INTO v_target_oid
  FROM pg_class c JOIN pg_namespace n ON c.relnamespace = n.oid
  WHERE n.nspname = v_target_schema AND c.relname = v_target_name AND c.relkind = 'v';
  IF v_target_oid IS NOT NULL THEN
    FOR v_dep IN
      WITH RECURSIVE deps AS (
        SELECT c.oid, c.relname AS name, n.nspname AS schema, 1 AS depth
        FROM pg_rewrite r
        JOIN pg_depend d ON d.objid = r.oid
        JOIN pg_class c ON c.oid = r.ev_class
        JOIN pg_namespace n ON c.relnamespace = n.oid
        WHERE d.refobjid = v_target_oid AND d.deptype = 'n'
          AND c.oid <> v_target_oid AND c.relkind = 'v'
        UNION
        SELECT c.oid, c.relname, n.nspname, p.depth + 1
        FROM deps p
        JOIN pg_rewrite r ON TRUE
        JOIN pg_depend d ON d.objid = r.oid AND d.refobjid = p.oid
        JOIN pg_class c ON c.oid = r.ev_class
        JOIN pg_namespace n ON c.relnamespace = n.oid
        WHERE c.relkind = 'v' AND c.oid <> p.oid
      )
      SELECT oid, name, schema, MAX(depth) AS max_depth,
             pg_catalog.pg_get_viewdef(oid, true) AS viewdef
      FROM deps GROUP BY oid, name, schema
      ORDER BY MAX(depth) ASC
    LOOP
      v_captured := v_captured || jsonb_build_object(
        'schema', v_dep.schema, 'name', v_dep.name, 'def', v_dep.viewdef);
    END LOOP;
  END IF;
  EXECUTE format('DROP VIEW IF EXISTS %I.%I CASCADE', v_target_schema, v_target_name);
  EXECUTE vsql;
  IF v_captured IS NOT NULL AND array_length(v_captured, 1) > 0 THEN
    FOR v_n IN 1..array_length(v_captured, 1) LOOP
      BEGIN
        EXECUTE format('CREATE VIEW %I.%I AS %s',
          v_captured[v_n]->>'schema', v_captured[v_n]->>'name', v_captured[v_n]->>'def');
      EXCEPTION WHEN others THEN
        RAISE WARNING 'Could not restore dependent view %.%: %',
          v_captured[v_n]->>'schema', v_captured[v_n]->>'name', SQLERRM;
      END;
    END LOOP;
  END IF;
END;
$do$;


-- ===================== Stored Procedures (sp*) =====================

DO $$ DECLARE r record;
BEGIN
  FOR r IN SELECT oid::regprocedure AS sig FROM pg_proc
           WHERE proname = 'spCreateFormVersion'
             AND pronamespace = '__mj_bizappsforms'::regnamespace
  LOOP EXECUTE 'DROP FUNCTION IF EXISTS ' || r.sig || ' CASCADE';
  END LOOP;
END $$;
CREATE OR REPLACE FUNCTION __mj_BizAppsForms."spCreateFormVersion"(
    IN p_ID UUID DEFAULT NULL,
    IN p_FormID UUID DEFAULT NULL,
    IN p_VersionNumber INTEGER DEFAULT NULL,
    IN p_Status VARCHAR(20) DEFAULT NULL,
    IN p_PublishedAt_Clear BOOLEAN DEFAULT FALSE,
    IN p_PublishedAt TIMESTAMPTZ DEFAULT NULL,
    IN p_DefinitionSnapshot_Clear BOOLEAN DEFAULT FALSE,
    IN p_DefinitionSnapshot TEXT DEFAULT NULL,
    IN p_ApprovalWorkflowTaskID_Clear BOOLEAN DEFAULT FALSE,
    IN p_ApprovalWorkflowTaskID UUID DEFAULT NULL,
    IN p_ReviewNotes_Clear BOOLEAN DEFAULT FALSE,
    IN p_ReviewNotes VARCHAR(2000) DEFAULT NULL
)
RETURNS SETOF __mj_BizAppsForms."vwFormVersions" AS
$$
BEGIN
IF p_ID IS NOT NULL THEN
        -- User provided a value, use it
        INSERT INTO __mj_BizAppsForms."FormVersion"
            (
                "ID",
                "FormID",
                "VersionNumber",
                "Status",
                "PublishedAt",
                "DefinitionSnapshot",
                "ApprovalWorkflowTaskID",
                "ReviewNotes"
            )
        VALUES
            (
                p_ID,
                p_FormID,
                p_VersionNumber,
                COALESCE(p_Status, 'Draft'),
                CASE WHEN p_PublishedAt_Clear = TRUE THEN NULL ELSE COALESCE(p_PublishedAt, NULL) END,
                CASE WHEN p_DefinitionSnapshot_Clear = TRUE THEN NULL ELSE COALESCE(p_DefinitionSnapshot, NULL) END,
                CASE WHEN p_ApprovalWorkflowTaskID_Clear = TRUE THEN NULL ELSE COALESCE(p_ApprovalWorkflowTaskID, NULL) END,
                CASE WHEN p_ReviewNotes_Clear = TRUE THEN NULL ELSE COALESCE(p_ReviewNotes, NULL) END
            );
    ELSE
        -- No value provided, let database use its default (e.g., gen_random_uuid())
        INSERT INTO __mj_BizAppsForms."FormVersion"
            (
                "FormID",
                "VersionNumber",
                "Status",
                "PublishedAt",
                "DefinitionSnapshot",
                "ApprovalWorkflowTaskID",
                "ReviewNotes"
            )
        VALUES
            (
                p_FormID,
                p_VersionNumber,
                COALESCE(p_Status, 'Draft'),
                CASE WHEN p_PublishedAt_Clear = TRUE THEN NULL ELSE COALESCE(p_PublishedAt, NULL) END,
                CASE WHEN p_DefinitionSnapshot_Clear = TRUE THEN NULL ELSE COALESCE(p_DefinitionSnapshot, NULL) END,
                CASE WHEN p_ApprovalWorkflowTaskID_Clear = TRUE THEN NULL ELSE COALESCE(p_ApprovalWorkflowTaskID, NULL) END,
                CASE WHEN p_ReviewNotes_Clear = TRUE THEN NULL ELSE COALESCE(p_ReviewNotes, NULL) END
            );
    END IF;
    -- return the new record from the base view, which might have some calculated fields
    RETURN QUERY SELECT * FROM __mj_BizAppsForms."vwFormVersions" WHERE "ID" = p_ID;
END;
$$ LANGUAGE plpgsql;

DO $$ DECLARE r record;
BEGIN
  FOR r IN SELECT oid::regprocedure AS sig FROM pg_proc
           WHERE proname = 'spUpdateFormVersion'
             AND pronamespace = '__mj_bizappsforms'::regnamespace
  LOOP EXECUTE 'DROP FUNCTION IF EXISTS ' || r.sig || ' CASCADE';
  END LOOP;
END $$;
CREATE OR REPLACE FUNCTION __mj_BizAppsForms."spUpdateFormVersion"(
    IN p_ID UUID,
    IN p_FormID UUID DEFAULT NULL,
    IN p_VersionNumber INTEGER DEFAULT NULL,
    IN p_Status VARCHAR(20) DEFAULT NULL,
    IN p_PublishedAt_Clear BOOLEAN DEFAULT FALSE,
    IN p_PublishedAt TIMESTAMPTZ DEFAULT NULL,
    IN p_DefinitionSnapshot_Clear BOOLEAN DEFAULT FALSE,
    IN p_DefinitionSnapshot TEXT DEFAULT NULL,
    IN p_ApprovalWorkflowTaskID_Clear BOOLEAN DEFAULT FALSE,
    IN p_ApprovalWorkflowTaskID UUID DEFAULT NULL,
    IN p_ReviewNotes_Clear BOOLEAN DEFAULT FALSE,
    IN p_ReviewNotes VARCHAR(2000) DEFAULT NULL
)
RETURNS SETOF __mj_BizAppsForms."vwFormVersions" AS
$$
DECLARE
    _v_row_count INTEGER;
BEGIN
UPDATE
        __mj_BizAppsForms."FormVersion"
    SET
        "FormID" = COALESCE(p_FormID, "FormID"),
        "VersionNumber" = COALESCE(p_VersionNumber, "VersionNumber"),
        "Status" = COALESCE(p_Status, "Status"),
        "PublishedAt" = CASE WHEN p_PublishedAt_Clear = TRUE THEN NULL ELSE COALESCE(p_PublishedAt, "PublishedAt") END,
        "DefinitionSnapshot" = CASE WHEN p_DefinitionSnapshot_Clear = TRUE THEN NULL ELSE COALESCE(p_DefinitionSnapshot, "DefinitionSnapshot") END,
        "ApprovalWorkflowTaskID" = CASE WHEN p_ApprovalWorkflowTaskID_Clear = TRUE THEN NULL ELSE COALESCE(p_ApprovalWorkflowTaskID, "ApprovalWorkflowTaskID") END,
        "ReviewNotes" = CASE WHEN p_ReviewNotes_Clear = TRUE THEN NULL ELSE COALESCE(p_ReviewNotes, "ReviewNotes") END,
        "__mj_UpdatedAt" = NOW()
    WHERE
        "ID" = p_ID;

    GET DIAGNOSTICS _v_row_count = ROW_COUNT;

    IF _v_row_count = 0 THEN
        RETURN QUERY SELECT * FROM __mj_BizAppsForms."vwFormVersions" WHERE 1=0;
    ELSE
        RETURN QUERY SELECT * FROM __mj_BizAppsForms."vwFormVersions" WHERE "ID" = p_ID;
    END IF;
END;
$$ LANGUAGE plpgsql;

DO $$ DECLARE r record;
BEGIN
  FOR r IN SELECT oid::regprocedure AS sig FROM pg_proc
           WHERE proname = 'spDeleteFormVersion'
             AND pronamespace = '__mj_bizappsforms'::regnamespace
  LOOP EXECUTE 'DROP FUNCTION IF EXISTS ' || r.sig || ' CASCADE';
  END LOOP;
END $$;
CREATE OR REPLACE FUNCTION __mj_BizAppsForms."spDeleteFormVersion"(
    IN p_ID UUID
)
RETURNS TABLE("_result_id" UUID) AS
$$
DECLARE
    _v_row_count INTEGER;
BEGIN
DELETE FROM
        __mj_BizAppsForms."FormVersion"
    WHERE
        "ID" = p_ID;

    GET DIAGNOSTICS _v_row_count = ROW_COUNT;

    IF _v_row_count = 0 THEN
        RETURN QUERY SELECT NULL::UUID AS "_result_id";
    ELSE
        RETURN QUERY SELECT p_ID::UUID AS "_result_id";
    END IF;
END;
$$ LANGUAGE plpgsql;

DO $$ DECLARE r record;
BEGIN
  FOR r IN SELECT oid::regprocedure AS sig FROM pg_proc
           WHERE proname = 'spCreateForm'
             AND pronamespace = '__mj_bizappsforms'::regnamespace
  LOOP EXECUTE 'DROP FUNCTION IF EXISTS ' || r.sig || ' CASCADE';
  END LOOP;
END $$;
CREATE OR REPLACE FUNCTION __mj_BizAppsForms."spCreateForm"(
    IN p_ID UUID DEFAULT NULL,
    IN p_Name VARCHAR(255) DEFAULT NULL,
    IN p_Description_Clear BOOLEAN DEFAULT FALSE,
    IN p_Description TEXT DEFAULT NULL,
    IN p_CategoryID_Clear BOOLEAN DEFAULT FALSE,
    IN p_CategoryID UUID DEFAULT NULL,
    IN p_StyleID_Clear BOOLEAN DEFAULT FALSE,
    IN p_StyleID UUID DEFAULT NULL,
    IN p_Status VARCHAR(20) DEFAULT NULL,
    IN p_OwnerUserID_Clear BOOLEAN DEFAULT FALSE,
    IN p_OwnerUserID UUID DEFAULT NULL,
    IN p_RenderMode VARCHAR(20) DEFAULT NULL,
    IN p_Settings_Clear BOOLEAN DEFAULT FALSE,
    IN p_Settings TEXT DEFAULT NULL,
    IN p_IsTemplate BOOLEAN DEFAULT NULL,
    IN p_TemplateSourceFormID_Clear BOOLEAN DEFAULT FALSE,
    IN p_TemplateSourceFormID UUID DEFAULT NULL,
    IN p_RequiresPublishApproval BOOLEAN DEFAULT NULL,
    IN p_PublishApproverRoleID_Clear BOOLEAN DEFAULT FALSE,
    IN p_PublishApproverRoleID UUID DEFAULT NULL
)
RETURNS SETOF __mj_BizAppsForms."vwForms" AS
$$
BEGIN
IF p_ID IS NOT NULL THEN
        -- User provided a value, use it
        INSERT INTO __mj_BizAppsForms."Form"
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
                "TemplateSourceFormID",
                "RequiresPublishApproval",
                "PublishApproverRoleID"
            )
        VALUES
            (
                p_ID,
                p_Name,
                CASE WHEN p_Description_Clear = TRUE THEN NULL ELSE COALESCE(p_Description, NULL) END,
                CASE WHEN p_CategoryID_Clear = TRUE THEN NULL ELSE COALESCE(p_CategoryID, NULL) END,
                CASE WHEN p_StyleID_Clear = TRUE THEN NULL ELSE COALESCE(p_StyleID, NULL) END,
                COALESCE(p_Status, 'Draft'),
                CASE WHEN p_OwnerUserID_Clear = TRUE THEN NULL ELSE COALESCE(p_OwnerUserID, NULL) END,
                COALESCE(p_RenderMode, 'Scroll'),
                CASE WHEN p_Settings_Clear = TRUE THEN NULL ELSE COALESCE(p_Settings, NULL) END,
                COALESCE(p_IsTemplate, FALSE),
                CASE WHEN p_TemplateSourceFormID_Clear = TRUE THEN NULL ELSE COALESCE(p_TemplateSourceFormID, NULL) END,
                COALESCE(p_RequiresPublishApproval, FALSE),
                CASE WHEN p_PublishApproverRoleID_Clear = TRUE THEN NULL ELSE COALESCE(p_PublishApproverRoleID, NULL) END
            );
    ELSE
        -- No value provided, let database use its default (e.g., gen_random_uuid())
        INSERT INTO __mj_BizAppsForms."Form"
            (
                "Name",
                "Description",
                "CategoryID",
                "StyleID",
                "Status",
                "OwnerUserID",
                "RenderMode",
                "Settings",
                "IsTemplate",
                "TemplateSourceFormID",
                "RequiresPublishApproval",
                "PublishApproverRoleID"
            )
        VALUES
            (
                p_Name,
                CASE WHEN p_Description_Clear = TRUE THEN NULL ELSE COALESCE(p_Description, NULL) END,
                CASE WHEN p_CategoryID_Clear = TRUE THEN NULL ELSE COALESCE(p_CategoryID, NULL) END,
                CASE WHEN p_StyleID_Clear = TRUE THEN NULL ELSE COALESCE(p_StyleID, NULL) END,
                COALESCE(p_Status, 'Draft'),
                CASE WHEN p_OwnerUserID_Clear = TRUE THEN NULL ELSE COALESCE(p_OwnerUserID, NULL) END,
                COALESCE(p_RenderMode, 'Scroll'),
                CASE WHEN p_Settings_Clear = TRUE THEN NULL ELSE COALESCE(p_Settings, NULL) END,
                COALESCE(p_IsTemplate, FALSE),
                CASE WHEN p_TemplateSourceFormID_Clear = TRUE THEN NULL ELSE COALESCE(p_TemplateSourceFormID, NULL) END,
                COALESCE(p_RequiresPublishApproval, FALSE),
                CASE WHEN p_PublishApproverRoleID_Clear = TRUE THEN NULL ELSE COALESCE(p_PublishApproverRoleID, NULL) END
            );
    END IF;
    -- return the new record from the base view, which might have some calculated fields
    RETURN QUERY SELECT * FROM __mj_BizAppsForms."vwForms" WHERE "ID" = p_ID;
END;
$$ LANGUAGE plpgsql;

DO $$ DECLARE r record;
BEGIN
  FOR r IN SELECT oid::regprocedure AS sig FROM pg_proc
           WHERE proname = 'spUpdateForm'
             AND pronamespace = '__mj_bizappsforms'::regnamespace
  LOOP EXECUTE 'DROP FUNCTION IF EXISTS ' || r.sig || ' CASCADE';
  END LOOP;
END $$;
CREATE OR REPLACE FUNCTION __mj_BizAppsForms."spUpdateForm"(
    IN p_ID UUID,
    IN p_Name VARCHAR(255) DEFAULT NULL,
    IN p_Description_Clear BOOLEAN DEFAULT FALSE,
    IN p_Description TEXT DEFAULT NULL,
    IN p_CategoryID_Clear BOOLEAN DEFAULT FALSE,
    IN p_CategoryID UUID DEFAULT NULL,
    IN p_StyleID_Clear BOOLEAN DEFAULT FALSE,
    IN p_StyleID UUID DEFAULT NULL,
    IN p_Status VARCHAR(20) DEFAULT NULL,
    IN p_OwnerUserID_Clear BOOLEAN DEFAULT FALSE,
    IN p_OwnerUserID UUID DEFAULT NULL,
    IN p_RenderMode VARCHAR(20) DEFAULT NULL,
    IN p_Settings_Clear BOOLEAN DEFAULT FALSE,
    IN p_Settings TEXT DEFAULT NULL,
    IN p_IsTemplate BOOLEAN DEFAULT NULL,
    IN p_TemplateSourceFormID_Clear BOOLEAN DEFAULT FALSE,
    IN p_TemplateSourceFormID UUID DEFAULT NULL,
    IN p_RequiresPublishApproval BOOLEAN DEFAULT NULL,
    IN p_PublishApproverRoleID_Clear BOOLEAN DEFAULT FALSE,
    IN p_PublishApproverRoleID UUID DEFAULT NULL
)
RETURNS SETOF __mj_BizAppsForms."vwForms" AS
$$
DECLARE
    _v_row_count INTEGER;
BEGIN
UPDATE
        __mj_BizAppsForms."Form"
    SET
        "Name" = COALESCE(p_Name, "Name"),
        "Description" = CASE WHEN p_Description_Clear = TRUE THEN NULL ELSE COALESCE(p_Description, "Description") END,
        "CategoryID" = CASE WHEN p_CategoryID_Clear = TRUE THEN NULL ELSE COALESCE(p_CategoryID, "CategoryID") END,
        "StyleID" = CASE WHEN p_StyleID_Clear = TRUE THEN NULL ELSE COALESCE(p_StyleID, "StyleID") END,
        "Status" = COALESCE(p_Status, "Status"),
        "OwnerUserID" = CASE WHEN p_OwnerUserID_Clear = TRUE THEN NULL ELSE COALESCE(p_OwnerUserID, "OwnerUserID") END,
        "RenderMode" = COALESCE(p_RenderMode, "RenderMode"),
        "Settings" = CASE WHEN p_Settings_Clear = TRUE THEN NULL ELSE COALESCE(p_Settings, "Settings") END,
        "IsTemplate" = COALESCE(p_IsTemplate, "IsTemplate"),
        "TemplateSourceFormID" = CASE WHEN p_TemplateSourceFormID_Clear = TRUE THEN NULL ELSE COALESCE(p_TemplateSourceFormID, "TemplateSourceFormID") END,
        "RequiresPublishApproval" = COALESCE(p_RequiresPublishApproval, "RequiresPublishApproval"),
        "PublishApproverRoleID" = CASE WHEN p_PublishApproverRoleID_Clear = TRUE THEN NULL ELSE COALESCE(p_PublishApproverRoleID, "PublishApproverRoleID") END,
        "__mj_UpdatedAt" = NOW()
    WHERE
        "ID" = p_ID;

    GET DIAGNOSTICS _v_row_count = ROW_COUNT;

    IF _v_row_count = 0 THEN
        RETURN QUERY SELECT * FROM __mj_BizAppsForms."vwForms" WHERE 1=0;
    ELSE
        RETURN QUERY SELECT * FROM __mj_BizAppsForms."vwForms" WHERE "ID" = p_ID;
    END IF;
END;
$$ LANGUAGE plpgsql;

DO $$ DECLARE r record;
BEGIN
  FOR r IN SELECT oid::regprocedure AS sig FROM pg_proc
           WHERE proname = 'spDeleteForm'
             AND pronamespace = '__mj_bizappsforms'::regnamespace
  LOOP EXECUTE 'DROP FUNCTION IF EXISTS ' || r.sig || ' CASCADE';
  END LOOP;
END $$;
CREATE OR REPLACE FUNCTION __mj_BizAppsForms."spDeleteForm"(
    IN p_ID UUID
)
RETURNS TABLE("_result_id" UUID) AS
$$
DECLARE
    _v_row_count INTEGER;
BEGIN
DELETE FROM
        __mj_BizAppsForms."Form"
    WHERE
        "ID" = p_ID;

    GET DIAGNOSTICS _v_row_count = ROW_COUNT;

    IF _v_row_count = 0 THEN
        RETURN QUERY SELECT NULL::UUID AS "_result_id";
    ELSE
        RETURN QUERY SELECT p_ID::UUID AS "_result_id";
    END IF;
END;
$$ LANGUAGE plpgsql;


-- ===================== Triggers =====================

CREATE OR REPLACE FUNCTION __mj_BizAppsForms."trgUpdateFormVersion_func"()
RETURNS TRIGGER AS $$
BEGIN
    NEW."__mj_UpdatedAt" = NOW();
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS "trgUpdateFormVersion" ON __mj_BizAppsForms."FormVersion";
CREATE TRIGGER "trgUpdateFormVersion"
    BEFORE UPDATE ON __mj_BizAppsForms."FormVersion"
    FOR EACH ROW
    EXECUTE FUNCTION __mj_BizAppsForms."trgUpdateFormVersion_func"();

CREATE OR REPLACE FUNCTION __mj_BizAppsForms."trgUpdateForm_func"()
RETURNS TRIGGER AS $$
BEGIN
    NEW."__mj_UpdatedAt" = NOW();
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS "trgUpdateForm" ON __mj_BizAppsForms."Form";
CREATE TRIGGER "trgUpdateForm"
    BEFORE UPDATE ON __mj_BizAppsForms."Form"
    FOR EACH ROW
    EXECUTE FUNCTION __mj_BizAppsForms."trgUpdateForm_func"();


-- ===================== Data (INSERT/UPDATE/DELETE) =====================

DO $$
DECLARE
    v_RoleEntityID UUID;
    v_TaskEntityID UUID;
BEGIN
    SELECT "ID" INTO v_RoleEntityID
    FROM ${mjSchema}."Entity"
    WHERE "BaseTable" = 'Role' AND LOWER("SchemaName") = LOWER('${mjSchema}')
    LIMIT 1;
    IF v_RoleEntityID IS NULL THEN
        RAISE EXCEPTION 'V202611201515: no Entity row for the core Role table. Run the MJ core migrations first.';
    END IF;

    SELECT "ID" INTO v_TaskEntityID
    FROM ${mjSchema}."Entity"
    WHERE "BaseTable" = 'Task' AND LOWER("SchemaName") = LOWER('${mjSchema}')
    LIMIT 1;
    IF v_TaskEntityID IS NULL THEN
        RAISE EXCEPTION 'V202611201515: no Entity row for the core Task table. Run the MJ core migrations first.';
    END IF;

    /* SQL text to insert 4 new entity field(s) */
    IF NOT EXISTS (SELECT 1 FROM ${mjSchema}."EntityField" WHERE "ID" = '3185637d-7350-442b-8029-e21b2e8238c3' OR ("EntityID" = '622E2804-5B6D-4B43-92A4-294ADC538F50' AND "Name" = 'ApprovalWorkflowTaskID')) THEN
        INSERT INTO ${mjSchema}."EntityField" (
            "ID", "EntityID", "Sequence", "Name", "DisplayName", "Description",
            "Type", "Length", "Precision", "Scale", "AllowsNull", "DefaultValue",
            "AutoIncrement", "AllowUpdateAPI", "IsVirtual", "IsComputed",
            "RelatedEntityID", "RelatedEntityFieldName", "IsNameField",
            "IncludeInUserSearchAPI", "IncludeRelatedEntityNameFieldInBaseView",
            "DefaultInView", "IsPrimaryKey", "IsUnique", "RelatedEntityDisplayType",
            "__mj_CreatedAt", "__mj_UpdatedAt"
        ) VALUES (
            '3185637d-7350-442b-8029-e21b2e8238c3',
            '622E2804-5B6D-4B43-92A4-294ADC538F50',
            (SELECT COALESCE(MAX("Sequence"), 0) + 1 FROM ${mjSchema}."EntityField" WHERE "EntityID" = '622E2804-5B6D-4B43-92A4-294ADC538F50'),
            'ApprovalWorkflowTaskID',
            'Approval Workflow Task ID',
            'The workflow run (an MJ: Tasks row) reviewing this version. Set when approval is requested; null for a version published directly.',
            'uniqueidentifier', 16, 0, 0, TRUE, NULL,
            FALSE, TRUE, FALSE, FALSE,
            v_TaskEntityID, 'ID', FALSE,
            FALSE, TRUE,
            FALSE, FALSE, FALSE, 'Search',
            NOW(), NOW()
        );
    END IF;

    IF NOT EXISTS (SELECT 1 FROM ${mjSchema}."EntityField" WHERE "ID" = 'bd9248de-bb7e-4db1-a316-f9ebeab1186e' OR ("EntityID" = '622E2804-5B6D-4B43-92A4-294ADC538F50' AND "Name" = 'ReviewNotes')) THEN
        INSERT INTO ${mjSchema}."EntityField" (
            "ID", "EntityID", "Sequence", "Name", "DisplayName", "Description",
            "Type", "Length", "Precision", "Scale", "AllowsNull", "DefaultValue",
            "AutoIncrement", "AllowUpdateAPI", "IsVirtual", "IsComputed",
            "RelatedEntityID", "RelatedEntityFieldName", "IsNameField",
            "IncludeInUserSearchAPI", "IncludeRelatedEntityNameFieldInBaseView",
            "DefaultInView", "IsPrimaryKey", "IsUnique", "RelatedEntityDisplayType",
            "__mj_CreatedAt", "__mj_UpdatedAt"
        ) VALUES (
            'bd9248de-bb7e-4db1-a316-f9ebeab1186e',
            '622E2804-5B6D-4B43-92A4-294ADC538F50',
            (SELECT COALESCE(MAX("Sequence"), 0) + 1 FROM ${mjSchema}."EntityField" WHERE "EntityID" = '622E2804-5B6D-4B43-92A4-294ADC538F50'),
            'ReviewNotes',
            'Review Notes',
            'What the reviewer wrote when approving or rejecting this version.',
            'nvarchar', 4000, 0, 0, TRUE, NULL,
            FALSE, TRUE, FALSE, FALSE,
            NULL, NULL, FALSE,
            FALSE, FALSE,
            FALSE, FALSE, FALSE, 'Search',
            NOW(), NOW()
        );
    END IF;

    IF NOT EXISTS (SELECT 1 FROM ${mjSchema}."EntityField" WHERE "ID" = '9488528a-99c4-4ee9-8bff-72c5c69540fc' OR ("EntityID" = 'C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8' AND "Name" = 'RequiresPublishApproval')) THEN
        INSERT INTO ${mjSchema}."EntityField" (
            "ID", "EntityID", "Sequence", "Name", "DisplayName", "Description",
            "Type", "Length", "Precision", "Scale", "AllowsNull", "DefaultValue",
            "AutoIncrement", "AllowUpdateAPI", "IsVirtual", "IsComputed",
            "RelatedEntityID", "RelatedEntityFieldName", "IsNameField",
            "IncludeInUserSearchAPI", "IncludeRelatedEntityNameFieldInBaseView",
            "DefaultInView", "IsPrimaryKey", "IsUnique", "RelatedEntityDisplayType",
            "__mj_CreatedAt", "__mj_UpdatedAt"
        ) VALUES (
            '9488528a-99c4-4ee9-8bff-72c5c69540fc',
            'C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8',
            (SELECT COALESCE(MAX("Sequence"), 0) + 1 FROM ${mjSchema}."EntityField" WHERE "EntityID" = 'C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8'),
            'RequiresPublishApproval',
            'Requires Publish Approval',
            'When on, a new version of this form goes live only after a member of PublishApproverRoleID approves it. Publishing directly is refused; the author requests approval instead.',
            'bit', 1, 1, 0, FALSE, '(0)',
            FALSE, TRUE, FALSE, FALSE,
            NULL, NULL, FALSE,
            FALSE, FALSE,
            FALSE, FALSE, FALSE, 'Search',
            NOW(), NOW()
        );
    END IF;

    IF NOT EXISTS (SELECT 1 FROM ${mjSchema}."EntityField" WHERE "ID" = 'df8211e6-65ef-4fa3-a8f4-bbe870c2d0bd' OR ("EntityID" = 'C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8' AND "Name" = 'PublishApproverRoleID')) THEN
        INSERT INTO ${mjSchema}."EntityField" (
            "ID", "EntityID", "Sequence", "Name", "DisplayName", "Description",
            "Type", "Length", "Precision", "Scale", "AllowsNull", "DefaultValue",
            "AutoIncrement", "AllowUpdateAPI", "IsVirtual", "IsComputed",
            "RelatedEntityID", "RelatedEntityFieldName", "IsNameField",
            "IncludeInUserSearchAPI", "IncludeRelatedEntityNameFieldInBaseView",
            "DefaultInView", "IsPrimaryKey", "IsUnique", "RelatedEntityDisplayType",
            "__mj_CreatedAt", "__mj_UpdatedAt"
        ) VALUES (
            'df8211e6-65ef-4fa3-a8f4-bbe870c2d0bd',
            'C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8',
            (SELECT COALESCE(MAX("Sequence"), 0) + 1 FROM ${mjSchema}."EntityField" WHERE "EntityID" = 'C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8'),
            'PublishApproverRoleID',
            'Publish Approver Role ID',
            'The role whose members review a new version of this form before it is published. Required while RequiresPublishApproval is on.',
            'uniqueidentifier', 16, 0, 0, TRUE, NULL,
            FALSE, TRUE, FALSE, FALSE,
            v_RoleEntityID, 'ID', FALSE,
            FALSE, TRUE,
            FALSE, FALSE, FALSE, 'Search',
            NOW(), NOW()
        );
    END IF;

    /* SQL text to sync entity unique keys */
    IF NOT EXISTS (SELECT 1 FROM ${mjSchema}."EntityUniqueKey" WHERE "ID" = '9d1774b9-b010-4d4f-8c49-5171f69e260b' OR ("EntityID" = '622E2804-5B6D-4B43-92A4-294ADC538F50' AND "Name" = 'UQ_FormVersion_OneInReview')) THEN
        INSERT INTO ${mjSchema}."EntityUniqueKey" ("ID", "EntityID", "Name", "FieldNames", "FilterDefinition")
        VALUES ('9d1774b9-b010-4d4f-8c49-5171f69e260b', '622E2804-5B6D-4B43-92A4-294ADC538F50', 'UQ_FormVersion_OneInReview', 'FormID', '([Status]=''InReview'')');
    END IF;

    /* SQL text to sync entity field values for FormVersion.Status */
    IF NOT EXISTS (SELECT 1 FROM ${mjSchema}."EntityFieldValue" WHERE "ID" = '299c41af-16db-4f46-a1e1-4340e96a4241' OR ("EntityFieldID" = '36801486-E291-48F4-BC02-432BE04642F3' AND "Value" = 'InReview')) THEN
        INSERT INTO ${mjSchema}."EntityFieldValue" ("ID", "EntityFieldID", "Sequence", "Value", "Code", "Source", "__mj_CreatedAt", "__mj_UpdatedAt")
        VALUES ('299c41af-16db-4f46-a1e1-4340e96a4241', '36801486-E291-48F4-BC02-432BE04642F3', 2, 'InReview', 'InReview', 'Check', NOW(), NOW());
    END IF;
    IF NOT EXISTS (SELECT 1 FROM ${mjSchema}."EntityFieldValue" WHERE "ID" = '354a9676-826a-4fea-8d1a-a4b84f7f0b93' OR ("EntityFieldID" = '36801486-E291-48F4-BC02-432BE04642F3' AND "Value" = 'Rejected')) THEN
        INSERT INTO ${mjSchema}."EntityFieldValue" ("ID", "EntityFieldID", "Sequence", "Value", "Code", "Source", "__mj_CreatedAt", "__mj_UpdatedAt")
        VALUES ('354a9676-826a-4fea-8d1a-a4b84f7f0b93', '36801486-E291-48F4-BC02-432BE04642F3', 4, 'Rejected', 'Rejected', 'Check', NOW(), NOW());
    END IF;
    UPDATE ${mjSchema}."EntityFieldValue" SET "Sequence" = 3 WHERE "ID" = 'C7020CBB-CDB4-4DCF-87FD-F34CA7023EE3';
    UPDATE ${mjSchema}."EntityFieldValue" SET "Sequence" = 5 WHERE "ID" = '3D7C6481-453B-4DEF-A7FA-CFBD99A3665F';

    /* Entity Relationships */
    IF NOT EXISTS (
        SELECT 1 FROM ${mjSchema}."EntityRelationship"
        WHERE "ID" = 'c97d2677-358e-4e1a-b07f-4d0e9ecd8d6b'
           OR ("EntityID" = v_RoleEntityID AND "RelatedEntityID" = 'C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8' AND "RelatedEntityJoinField" = 'PublishApproverRoleID')
    ) THEN
        INSERT INTO ${mjSchema}."EntityRelationship" ("ID", "EntityID", "RelatedEntityID", "RelatedEntityJoinField", "Type", "BundleInAPI", "DisplayInForm", "Sequence", "__mj_CreatedAt", "__mj_UpdatedAt")
        VALUES ('c97d2677-358e-4e1a-b07f-4d0e9ecd8d6b', v_RoleEntityID, 'C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8', 'PublishApproverRoleID', 'One To Many', TRUE, TRUE, 19, NOW(), NOW());
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM ${mjSchema}."EntityRelationship"
        WHERE "ID" = 'fe123296-2d5d-413b-b9fd-520e9467ebac'
           OR ("EntityID" = v_TaskEntityID AND "RelatedEntityID" = '622E2804-5B6D-4B43-92A4-294ADC538F50' AND "RelatedEntityJoinField" = 'ApprovalWorkflowTaskID')
    ) THEN
        INSERT INTO ${mjSchema}."EntityRelationship" ("ID", "EntityID", "RelatedEntityID", "RelatedEntityJoinField", "Type", "BundleInAPI", "DisplayInForm", "Sequence", "__mj_CreatedAt", "__mj_UpdatedAt")
        VALUES ('fe123296-2d5d-413b-b9fd-520e9467ebac', v_TaskEntityID, '622E2804-5B6D-4B43-92A4-294ADC538F50', 'ApprovalWorkflowTaskID', 'One To Many', TRUE, TRUE, 6, NOW(), NOW());
    END IF;

    PERFORM ${mjSchema}."spUpdateEntityFieldRelatedEntityNameFieldMap"(
        p_EntityFieldID := '3185637D-7350-442B-8029-E21B2E8238C3',
        p_RelatedEntityNameFieldMap := 'ApprovalWorkflowTask'
    );
END $$;

CREATE INDEX IF NOT EXISTS "IDX_AUTO_MJ_FKEY_FormVersion_FormID" ON __mj_BizAppsForms."FormVersion" ("FormID");
CREATE INDEX IF NOT EXISTS "IDX_AUTO_MJ_FKEY_FormVersion_ApprovalWorkflowTaskID" ON __mj_BizAppsForms."FormVersion" ("ApprovalWorkflowTaskID");

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM ${mjSchema}."EntityField" WHERE "ID" = 'd86d422f-42fe-4326-bd73-bfc19a2f0652' OR ("EntityID" = '622E2804-5B6D-4B43-92A4-294ADC538F50' AND "Name" = 'ApprovalWorkflowTask')
    ) THEN
        INSERT INTO ${mjSchema}."EntityField"
        (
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
        "IsVirtual",
        "IsComputed",
        "RelatedEntityID",
        "RelatedEntityFieldName",
        "IsNameField",
        "IncludeInUserSearchAPI",
        "IncludeRelatedEntityNameFieldInBaseView",
        "DefaultInView",
        "IsPrimaryKey",
        "IsUnique",
        "RelatedEntityDisplayType",
        "__mj_CreatedAt",
        "__mj_UpdatedAt"
        )
        VALUES
        (
        'd86d422f-42fe-4326-bd73-bfc19a2f0652',
        '622E2804-5B6D-4B43-92A4-294ADC538F50', -- "Entity": "MJ_BizApps_Forms": "Form" "Versions"
        (SELECT COALESCE(MAX("Sequence"), 0) + 1 FROM ${mjSchema}."EntityField" WHERE "EntityID" = '622E2804-5B6D-4B43-92A4-294ADC538F50'),
        'ApprovalWorkflowTask',
        'Approval Workflow Task',
        NULL,
        'nvarchar',
        510,
        0,
        0,
        TRUE,
        NULL,
        FALSE,
        FALSE,
        TRUE,
        FALSE,
        NULL,
        NULL,
        FALSE,
        FALSE,
        FALSE,
        FALSE,
        FALSE,
        FALSE,
        'Search',
        NOW(),
        NOW()
        );
    END IF;
END $$;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM ${mjSchema}."EntityField" WHERE "ID" = 'cd8929ed-6578-4f94-8f81-205e87a88a8a' OR ("EntityID" = 'C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8' AND "Name" = 'PublishApproverRole')
    ) THEN
        INSERT INTO ${mjSchema}."EntityField"
        (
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
        "IsVirtual",
        "IsComputed",
        "RelatedEntityID",
        "RelatedEntityFieldName",
        "IsNameField",
        "IncludeInUserSearchAPI",
        "IncludeRelatedEntityNameFieldInBaseView",
        "DefaultInView",
        "IsPrimaryKey",
        "IsUnique",
        "RelatedEntityDisplayType",
        "__mj_CreatedAt",
        "__mj_UpdatedAt"
        )
        VALUES
        (
        'cd8929ed-6578-4f94-8f81-205e87a88a8a',
        'C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8', -- "Entity": "MJ_BizApps_Forms": "Forms"
        (SELECT COALESCE(MAX("Sequence"), 0) + 1 FROM ${mjSchema}."EntityField" WHERE "EntityID" = 'C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8'),
        'PublishApproverRole',
        'Publish Approver Role',
        NULL,
        'nvarchar',
        100,
        0,
        0,
        TRUE,
        NULL,
        FALSE,
        FALSE,
        TRUE,
        FALSE,
        NULL,
        NULL,
        FALSE,
        FALSE,
        FALSE,
        FALSE,
        FALSE,
        FALSE,
        'Search',
        NOW(),
        NOW()
        );
    END IF;
END $$;


-- ===================== FK & CHECK Constraints =====================


-- Flush any pending deferred trigger events from prior DML so DDL below can proceed.
SET CONSTRAINTS ALL IMMEDIATE;

-- Drop and recreate rather than add a second CHECK: SQL Server ANDs multiple CHECKs on one column,
-- so a second constraint could only narrow the list.
ALTER TABLE __mj_BizAppsForms."FormVersion" DROP CONSTRAINT "CK_FormVersion_Status";
ALTER TABLE __mj_BizAppsForms."FormVersion"
 ADD CONSTRAINT "CK_FormVersion_Status"
    CHECK ("Status" IN ('Draft', 'InReview', 'Published', 'Retired', 'Rejected')) NOT VALID;


-- ===================== Grants =====================

DO $$ BEGIN REVOKE SELECT ON __mj_BizAppsForms."vwFormVersions" FROM "cdp_Developer"; EXCEPTION WHEN others THEN NULL; END $$;
DO $$ BEGIN REVOKE SELECT ON __mj_BizAppsForms."vwFormVersions" FROM "cdp_Integration"; EXCEPTION WHEN others THEN NULL; END $$;
DO $$ BEGIN REVOKE SELECT ON __mj_BizAppsForms."vwFormVersions" FROM "cdp_UI"; EXCEPTION WHEN others THEN NULL; END $$;
DO $$ BEGIN GRANT SELECT ON __mj_BizAppsForms."vwFormVersions" TO "cdp_UI", "cdp_Developer", "cdp_Integration"; EXCEPTION WHEN others THEN NULL; END $$;
/* Base View Permissions SQL for MJ_BizApps_Forms: Form Versions */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Forms: Form Versions
-- Item: Permissions for vwFormVersions
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------;

DO $$ BEGIN REVOKE SELECT ON __mj_BizAppsForms."vwFormVersions" FROM "cdp_Developer"; EXCEPTION WHEN others THEN NULL; END $$;
DO $$ BEGIN REVOKE SELECT ON __mj_BizAppsForms."vwFormVersions" FROM "cdp_Integration"; EXCEPTION WHEN others THEN NULL; END $$;
DO $$ BEGIN REVOKE SELECT ON __mj_BizAppsForms."vwFormVersions" FROM "cdp_UI"; EXCEPTION WHEN others THEN NULL; END $$;
DO $$ BEGIN GRANT SELECT ON __mj_BizAppsForms."vwFormVersions" TO "cdp_UI", "cdp_Developer", "cdp_Integration"; EXCEPTION WHEN others THEN NULL; END $$;
/* spCreate SQL for MJ_BizApps_Forms: Form Versions */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Forms: Form Versions
-- Item: spCreateFormVersion
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- CREATE PROCEDURE FOR FormVersion
------------------------------------------------------------;

DO $$ BEGIN REVOKE EXECUTE ON FUNCTION __mj_BizAppsForms."spCreateFormVersion" FROM "cdp_Developer"; EXCEPTION WHEN others THEN NULL; END $$;
DO $$ BEGIN REVOKE EXECUTE ON FUNCTION __mj_BizAppsForms."spCreateFormVersion" FROM "cdp_Integration"; EXCEPTION WHEN others THEN NULL; END $$;
DO $$ BEGIN GRANT EXECUTE ON FUNCTION __mj_BizAppsForms."spCreateFormVersion" TO "cdp_Developer", "cdp_Integration"; EXCEPTION WHEN others THEN NULL; END $$;
/* spCreate Permissions for MJ_BizApps_Forms: Form Versions */

DO $$ BEGIN REVOKE EXECUTE ON FUNCTION __mj_BizAppsForms."spCreateFormVersion" FROM "cdp_Developer"; EXCEPTION WHEN others THEN NULL; END $$;
DO $$ BEGIN REVOKE EXECUTE ON FUNCTION __mj_BizAppsForms."spCreateFormVersion" FROM "cdp_Integration"; EXCEPTION WHEN others THEN NULL; END $$;
DO $$ BEGIN GRANT EXECUTE ON FUNCTION __mj_BizAppsForms."spCreateFormVersion" TO "cdp_Developer", "cdp_Integration"; EXCEPTION WHEN others THEN NULL; END $$;
/* spUpdate SQL for MJ_BizApps_Forms: Form Versions */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Forms: Form Versions
-- Item: spUpdateFormVersion
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- UPDATE PROCEDURE FOR FormVersion
------------------------------------------------------------;

DO $$ BEGIN REVOKE EXECUTE ON FUNCTION __mj_BizAppsForms."spUpdateFormVersion" FROM "cdp_Developer"; EXCEPTION WHEN others THEN NULL; END $$;
DO $$ BEGIN REVOKE EXECUTE ON FUNCTION __mj_BizAppsForms."spUpdateFormVersion" FROM "cdp_Integration"; EXCEPTION WHEN others THEN NULL; END $$;
DO $$ BEGIN GRANT EXECUTE ON FUNCTION __mj_BizAppsForms."spUpdateFormVersion" TO "cdp_Developer", "cdp_Integration"; EXCEPTION WHEN others THEN NULL; END $$;
DO $$ BEGIN REVOKE EXECUTE ON FUNCTION __mj_BizAppsForms."spUpdateFormVersion" FROM "cdp_Developer"; EXCEPTION WHEN others THEN NULL; END $$;
DO $$ BEGIN REVOKE EXECUTE ON FUNCTION __mj_BizAppsForms."spUpdateFormVersion" FROM "cdp_Integration"; EXCEPTION WHEN others THEN NULL; END $$;
DO $$ BEGIN GRANT EXECUTE ON FUNCTION __mj_BizAppsForms."spUpdateFormVersion" TO "cdp_Developer", "cdp_Integration"; EXCEPTION WHEN others THEN NULL; END $$;
/* spDelete SQL for MJ_BizApps_Forms: Form Versions */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Forms: Form Versions
-- Item: spDeleteFormVersion
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- DELETE PROCEDURE FOR FormVersion
------------------------------------------------------------;

DO $$ BEGIN REVOKE EXECUTE ON FUNCTION __mj_BizAppsForms."spDeleteFormVersion" FROM "cdp_Developer"; EXCEPTION WHEN others THEN NULL; END $$;
DO $$ BEGIN REVOKE EXECUTE ON FUNCTION __mj_BizAppsForms."spDeleteFormVersion" FROM "cdp_Integration"; EXCEPTION WHEN others THEN NULL; END $$;
DO $$ BEGIN GRANT EXECUTE ON FUNCTION __mj_BizAppsForms."spDeleteFormVersion" TO "cdp_Developer", "cdp_Integration"; EXCEPTION WHEN others THEN NULL; END $$;
/* spDelete Permissions for MJ_BizApps_Forms: Form Versions */

DO $$ BEGIN REVOKE EXECUTE ON FUNCTION __mj_BizAppsForms."spDeleteFormVersion" FROM "cdp_Developer"; EXCEPTION WHEN others THEN NULL; END $$;
DO $$ BEGIN REVOKE EXECUTE ON FUNCTION __mj_BizAppsForms."spDeleteFormVersion" FROM "cdp_Integration"; EXCEPTION WHEN others THEN NULL; END $$;
DO $$ BEGIN GRANT EXECUTE ON FUNCTION __mj_BizAppsForms."spDeleteFormVersion" TO "cdp_Developer", "cdp_Integration"; EXCEPTION WHEN others THEN NULL; END $$;
/* Index for Foreign Keys for Form */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Forms: Forms
-- Item: Index for Foreign Keys
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------
-- Index for foreign key CategoryID in table Form
-- Skipped when the index exists or another unfiltered index already leads with the column.;

DO $$ BEGIN REVOKE SELECT ON __mj_BizAppsForms."vwForms" FROM "cdp_Developer"; EXCEPTION WHEN others THEN NULL; END $$;
DO $$ BEGIN REVOKE SELECT ON __mj_BizAppsForms."vwForms" FROM "cdp_Integration"; EXCEPTION WHEN others THEN NULL; END $$;
DO $$ BEGIN REVOKE SELECT ON __mj_BizAppsForms."vwForms" FROM "cdp_UI"; EXCEPTION WHEN others THEN NULL; END $$;
DO $$ BEGIN GRANT SELECT ON __mj_BizAppsForms."vwForms" TO "cdp_UI", "cdp_Developer", "cdp_Integration"; EXCEPTION WHEN others THEN NULL; END $$;
/* Base View Permissions SQL for MJ_BizApps_Forms: Forms */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Forms: Forms
-- Item: Permissions for vwForms
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------;

DO $$ BEGIN REVOKE SELECT ON __mj_BizAppsForms."vwForms" FROM "cdp_Developer"; EXCEPTION WHEN others THEN NULL; END $$;
DO $$ BEGIN REVOKE SELECT ON __mj_BizAppsForms."vwForms" FROM "cdp_Integration"; EXCEPTION WHEN others THEN NULL; END $$;
DO $$ BEGIN REVOKE SELECT ON __mj_BizAppsForms."vwForms" FROM "cdp_UI"; EXCEPTION WHEN others THEN NULL; END $$;
DO $$ BEGIN GRANT SELECT ON __mj_BizAppsForms."vwForms" TO "cdp_UI", "cdp_Developer", "cdp_Integration"; EXCEPTION WHEN others THEN NULL; END $$;
/* spCreate SQL for MJ_BizApps_Forms: Forms */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Forms: Forms
-- Item: spCreateForm
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- CREATE PROCEDURE FOR Form
------------------------------------------------------------;

DO $$ BEGIN REVOKE EXECUTE ON FUNCTION __mj_BizAppsForms."spCreateForm" FROM "cdp_Developer"; EXCEPTION WHEN others THEN NULL; END $$;
DO $$ BEGIN REVOKE EXECUTE ON FUNCTION __mj_BizAppsForms."spCreateForm" FROM "cdp_Integration"; EXCEPTION WHEN others THEN NULL; END $$;
DO $$ BEGIN GRANT EXECUTE ON FUNCTION __mj_BizAppsForms."spCreateForm" TO "cdp_Developer", "cdp_Integration"; EXCEPTION WHEN others THEN NULL; END $$;
/* spCreate Permissions for MJ_BizApps_Forms: Forms */

DO $$ BEGIN REVOKE EXECUTE ON FUNCTION __mj_BizAppsForms."spCreateForm" FROM "cdp_Developer"; EXCEPTION WHEN others THEN NULL; END $$;
DO $$ BEGIN REVOKE EXECUTE ON FUNCTION __mj_BizAppsForms."spCreateForm" FROM "cdp_Integration"; EXCEPTION WHEN others THEN NULL; END $$;
DO $$ BEGIN GRANT EXECUTE ON FUNCTION __mj_BizAppsForms."spCreateForm" TO "cdp_Developer", "cdp_Integration"; EXCEPTION WHEN others THEN NULL; END $$;
/* spUpdate SQL for MJ_BizApps_Forms: Forms */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Forms: Forms
-- Item: spUpdateForm
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- UPDATE PROCEDURE FOR Form
------------------------------------------------------------;

DO $$ BEGIN REVOKE EXECUTE ON FUNCTION __mj_BizAppsForms."spUpdateForm" FROM "cdp_Developer"; EXCEPTION WHEN others THEN NULL; END $$;
DO $$ BEGIN REVOKE EXECUTE ON FUNCTION __mj_BizAppsForms."spUpdateForm" FROM "cdp_Integration"; EXCEPTION WHEN others THEN NULL; END $$;
DO $$ BEGIN GRANT EXECUTE ON FUNCTION __mj_BizAppsForms."spUpdateForm" TO "cdp_Developer", "cdp_Integration"; EXCEPTION WHEN others THEN NULL; END $$;
DO $$ BEGIN REVOKE EXECUTE ON FUNCTION __mj_BizAppsForms."spUpdateForm" FROM "cdp_Developer"; EXCEPTION WHEN others THEN NULL; END $$;
DO $$ BEGIN REVOKE EXECUTE ON FUNCTION __mj_BizAppsForms."spUpdateForm" FROM "cdp_Integration"; EXCEPTION WHEN others THEN NULL; END $$;
DO $$ BEGIN GRANT EXECUTE ON FUNCTION __mj_BizAppsForms."spUpdateForm" TO "cdp_Developer", "cdp_Integration"; EXCEPTION WHEN others THEN NULL; END $$;
/* spDelete SQL for MJ_BizApps_Forms: Forms */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Forms: Forms
-- Item: spDeleteForm
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- DELETE PROCEDURE FOR Form
------------------------------------------------------------;

DO $$ BEGIN REVOKE EXECUTE ON FUNCTION __mj_BizAppsForms."spDeleteForm" FROM "cdp_Developer"; EXCEPTION WHEN others THEN NULL; END $$;
DO $$ BEGIN REVOKE EXECUTE ON FUNCTION __mj_BizAppsForms."spDeleteForm" FROM "cdp_Integration"; EXCEPTION WHEN others THEN NULL; END $$;
DO $$ BEGIN GRANT EXECUTE ON FUNCTION __mj_BizAppsForms."spDeleteForm" TO "cdp_Developer", "cdp_Integration"; EXCEPTION WHEN others THEN NULL; END $$;
/* spDelete Permissions for MJ_BizApps_Forms: Forms */

DO $$ BEGIN REVOKE EXECUTE ON FUNCTION __mj_BizAppsForms."spDeleteForm" FROM "cdp_Developer"; EXCEPTION WHEN others THEN NULL; END $$;
DO $$ BEGIN REVOKE EXECUTE ON FUNCTION __mj_BizAppsForms."spDeleteForm" FROM "cdp_Integration"; EXCEPTION WHEN others THEN NULL; END $$;
DO $$ BEGIN GRANT EXECUTE ON FUNCTION __mj_BizAppsForms."spDeleteForm" TO "cdp_Developer", "cdp_Integration"; EXCEPTION WHEN others THEN NULL; END $$;
/* SQL text to insert 2 new entity field(s) */


-- ===================== Comments =====================

COMMENT ON COLUMN __mj_BizAppsForms."Form"."RequiresPublishApproval" IS 'When on, a new version of this form goes live only after a member of PublishApproverRoleID approves it. Publishing directly is refused; the author requests approval instead.';

COMMENT ON COLUMN __mj_BizAppsForms."Form"."PublishApproverRoleID" IS 'The role whose members review a new version of this form before it is published. Required while RequiresPublishApproval is on.';

COMMENT ON COLUMN __mj_BizAppsForms."FormVersion"."ApprovalWorkflowTaskID" IS 'The workflow run (an MJ: Tasks row) reviewing this version. Set when approval is requested; null for a version published directly.';

COMMENT ON COLUMN __mj_BizAppsForms."FormVersion"."ReviewNotes" IS 'What the reviewer wrote when approving or rejecting this version.';

COMMENT ON COLUMN __mj_BizAppsForms."FormVersion"."Status" IS 'Draft while being built; InReview while a reviewer decides on it; Published while live; Retired once a newer version is published; Rejected when a reviewer declined it. The snapshot of an InReview, Published, Retired or Rejected version never changes.';


-- ===================== Other =====================

/* spUpdate Permissions for MJ_BizApps_Forms: Form Versions */

/* spUpdate Permissions for MJ_BizApps_Forms: Forms */
