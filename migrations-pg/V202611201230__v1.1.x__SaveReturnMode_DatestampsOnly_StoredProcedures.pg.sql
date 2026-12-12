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


-- ===================== Stored Procedures (sp*) =====================

DO $$ DECLARE r record;
BEGIN
  FOR r IN SELECT oid::regprocedure AS sig FROM pg_proc
           WHERE proname = 'spCreateFormAutomationRun'
             AND pronamespace = '__mj_bizappsforms'::regnamespace
  LOOP EXECUTE 'DROP FUNCTION IF EXISTS ' || r.sig || ' CASCADE';
  END LOOP;
END $$;
CREATE OR REPLACE FUNCTION __mj_BizAppsForms."spCreateFormAutomationRun"(
    IN p_ID UUID DEFAULT NULL,
    IN p_FormAutomationID UUID DEFAULT NULL,
    IN p_FormResponseID UUID DEFAULT NULL,
    IN p_Status VARCHAR(20) DEFAULT NULL,
    IN p_AttemptCount INTEGER DEFAULT NULL,
    IN p_StartedAt_Clear BOOLEAN DEFAULT FALSE,
    IN p_StartedAt TIMESTAMPTZ DEFAULT NULL,
    IN p_CompletedAt_Clear BOOLEAN DEFAULT FALSE,
    IN p_CompletedAt TIMESTAMPTZ DEFAULT NULL,
    IN p_ActionExecutionLogID_Clear BOOLEAN DEFAULT FALSE,
    IN p_ActionExecutionLogID UUID DEFAULT NULL,
    IN p_AIAgentRunID_Clear BOOLEAN DEFAULT FALSE,
    IN p_AIAgentRunID UUID DEFAULT NULL,
    IN p_ErrorMessage_Clear BOOLEAN DEFAULT FALSE,
    IN p_ErrorMessage TEXT DEFAULT NULL,
    IN p_OutputSummary_Clear BOOLEAN DEFAULT FALSE,
    IN p_OutputSummary TEXT DEFAULT NULL,
    IN p_FormAutomationEventID_Clear BOOLEAN DEFAULT FALSE,
    IN p_FormAutomationEventID UUID DEFAULT NULL
)
RETURNS TABLE("ID" UUID, "__mj_CreatedAt" TIMESTAMPTZ, "__mj_UpdatedAt" TIMESTAMPTZ) AS
$$
#variable_conflict use_column
DECLARE
    v_new_id UUID;
BEGIN
IF p_ID IS NOT NULL THEN
        -- User provided a value, use it
        v_new_id := p_ID;
        INSERT INTO __mj_BizAppsForms."FormAutomationRun"
            (
                "ID",
                "FormAutomationID",
                "FormResponseID",
                "Status",
                "AttemptCount",
                "StartedAt",
                "CompletedAt",
                "ActionExecutionLogID",
                "AIAgentRunID",
                "ErrorMessage",
                "OutputSummary",
                "FormAutomationEventID"
            )
        VALUES
            (
                p_ID,
                p_FormAutomationID,
                p_FormResponseID,
                COALESCE(p_Status, 'Pending'),
                COALESCE(p_AttemptCount, 0),
                CASE WHEN p_StartedAt_Clear = TRUE THEN NULL ELSE COALESCE(p_StartedAt, NULL) END,
                CASE WHEN p_CompletedAt_Clear = TRUE THEN NULL ELSE COALESCE(p_CompletedAt, NULL) END,
                CASE WHEN p_ActionExecutionLogID_Clear = TRUE THEN NULL ELSE COALESCE(p_ActionExecutionLogID, NULL) END,
                CASE WHEN p_AIAgentRunID_Clear = TRUE THEN NULL ELSE COALESCE(p_AIAgentRunID, NULL) END,
                CASE WHEN p_ErrorMessage_Clear = TRUE THEN NULL ELSE COALESCE(p_ErrorMessage, NULL) END,
                CASE WHEN p_OutputSummary_Clear = TRUE THEN NULL ELSE COALESCE(p_OutputSummary, NULL) END,
                CASE WHEN p_FormAutomationEventID_Clear = TRUE THEN NULL ELSE COALESCE(p_FormAutomationEventID, NULL) END
            );
    ELSE
        -- No value provided, let database use its default (e.g., gen_random_uuid())
        INSERT INTO __mj_BizAppsForms."FormAutomationRun"
            (
                "FormAutomationID",
                "FormResponseID",
                "Status",
                "AttemptCount",
                "StartedAt",
                "CompletedAt",
                "ActionExecutionLogID",
                "AIAgentRunID",
                "ErrorMessage",
                "OutputSummary",
                "FormAutomationEventID"
            )
        VALUES
            (
                p_FormAutomationID,
                p_FormResponseID,
                COALESCE(p_Status, 'Pending'),
                COALESCE(p_AttemptCount, 0),
                CASE WHEN p_StartedAt_Clear = TRUE THEN NULL ELSE COALESCE(p_StartedAt, NULL) END,
                CASE WHEN p_CompletedAt_Clear = TRUE THEN NULL ELSE COALESCE(p_CompletedAt, NULL) END,
                CASE WHEN p_ActionExecutionLogID_Clear = TRUE THEN NULL ELSE COALESCE(p_ActionExecutionLogID, NULL) END,
                CASE WHEN p_AIAgentRunID_Clear = TRUE THEN NULL ELSE COALESCE(p_AIAgentRunID, NULL) END,
                CASE WHEN p_ErrorMessage_Clear = TRUE THEN NULL ELSE COALESCE(p_ErrorMessage, NULL) END,
                CASE WHEN p_OutputSummary_Clear = TRUE THEN NULL ELSE COALESCE(p_OutputSummary, NULL) END,
                CASE WHEN p_FormAutomationEventID_Clear = TRUE THEN NULL ELSE COALESCE(p_FormAutomationEventID, NULL) END
            )
        RETURNING "ID" INTO v_new_id;
    END IF;
    -- return only ID and timestamps (SaveReturnMode = datestamps_only)
    RETURN QUERY SELECT "ID", "__mj_CreatedAt", "__mj_UpdatedAt" FROM __mj_BizAppsForms."FormAutomationRun" WHERE "ID" = v_new_id;
END;
$$ LANGUAGE plpgsql;

DO $$ DECLARE r record;
BEGIN
  FOR r IN SELECT oid::regprocedure AS sig FROM pg_proc
           WHERE proname = 'spUpdateFormAutomationRun'
             AND pronamespace = '__mj_bizappsforms'::regnamespace
  LOOP EXECUTE 'DROP FUNCTION IF EXISTS ' || r.sig || ' CASCADE';
  END LOOP;
END $$;
CREATE OR REPLACE FUNCTION __mj_BizAppsForms."spUpdateFormAutomationRun"(
    IN p_ID UUID,
    IN p_FormAutomationID UUID DEFAULT NULL,
    IN p_FormResponseID UUID DEFAULT NULL,
    IN p_Status VARCHAR(20) DEFAULT NULL,
    IN p_AttemptCount INTEGER DEFAULT NULL,
    IN p_StartedAt_Clear BOOLEAN DEFAULT FALSE,
    IN p_StartedAt TIMESTAMPTZ DEFAULT NULL,
    IN p_CompletedAt_Clear BOOLEAN DEFAULT FALSE,
    IN p_CompletedAt TIMESTAMPTZ DEFAULT NULL,
    IN p_ActionExecutionLogID_Clear BOOLEAN DEFAULT FALSE,
    IN p_ActionExecutionLogID UUID DEFAULT NULL,
    IN p_AIAgentRunID_Clear BOOLEAN DEFAULT FALSE,
    IN p_AIAgentRunID UUID DEFAULT NULL,
    IN p_ErrorMessage_Clear BOOLEAN DEFAULT FALSE,
    IN p_ErrorMessage TEXT DEFAULT NULL,
    IN p_OutputSummary_Clear BOOLEAN DEFAULT FALSE,
    IN p_OutputSummary TEXT DEFAULT NULL,
    IN p_FormAutomationEventID_Clear BOOLEAN DEFAULT FALSE,
    IN p_FormAutomationEventID UUID DEFAULT NULL
)
RETURNS TABLE("ID" UUID, "__mj_CreatedAt" TIMESTAMPTZ, "__mj_UpdatedAt" TIMESTAMPTZ) AS
$$
#variable_conflict use_column
DECLARE
    _v_row_count INTEGER;
BEGIN
UPDATE
        __mj_BizAppsForms."FormAutomationRun"
    SET
        "FormAutomationID" = COALESCE(p_FormAutomationID, "FormAutomationID"),
        "FormResponseID" = COALESCE(p_FormResponseID, "FormResponseID"),
        "Status" = COALESCE(p_Status, "Status"),
        "AttemptCount" = COALESCE(p_AttemptCount, "AttemptCount"),
        "StartedAt" = CASE WHEN p_StartedAt_Clear = TRUE THEN NULL ELSE COALESCE(p_StartedAt, "StartedAt") END,
        "CompletedAt" = CASE WHEN p_CompletedAt_Clear = TRUE THEN NULL ELSE COALESCE(p_CompletedAt, "CompletedAt") END,
        "ActionExecutionLogID" = CASE WHEN p_ActionExecutionLogID_Clear = TRUE THEN NULL ELSE COALESCE(p_ActionExecutionLogID, "ActionExecutionLogID") END,
        "AIAgentRunID" = CASE WHEN p_AIAgentRunID_Clear = TRUE THEN NULL ELSE COALESCE(p_AIAgentRunID, "AIAgentRunID") END,
        "ErrorMessage" = CASE WHEN p_ErrorMessage_Clear = TRUE THEN NULL ELSE COALESCE(p_ErrorMessage, "ErrorMessage") END,
        "OutputSummary" = CASE WHEN p_OutputSummary_Clear = TRUE THEN NULL ELSE COALESCE(p_OutputSummary, "OutputSummary") END,
        "FormAutomationEventID" = CASE WHEN p_FormAutomationEventID_Clear = TRUE THEN NULL ELSE COALESCE(p_FormAutomationEventID, "FormAutomationEventID") END
    WHERE
        "ID" = p_ID;

    GET DIAGNOSTICS _v_row_count = ROW_COUNT;

    IF _v_row_count = 0 THEN
        RETURN;
    END IF;

    RETURN QUERY SELECT "ID", "__mj_CreatedAt", "__mj_UpdatedAt" FROM __mj_BizAppsForms."FormAutomationRun" WHERE "ID" = p_ID;
END;
$$ LANGUAGE plpgsql;

DO $$ DECLARE r record;
BEGIN
  FOR r IN SELECT oid::regprocedure AS sig FROM pg_proc
           WHERE proname = 'spCreateFormResponseAnswer'
             AND pronamespace = '__mj_bizappsforms'::regnamespace
  LOOP EXECUTE 'DROP FUNCTION IF EXISTS ' || r.sig || ' CASCADE';
  END LOOP;
END $$;
CREATE OR REPLACE FUNCTION __mj_BizAppsForms."spCreateFormResponseAnswer"(
    IN p_ID UUID DEFAULT NULL,
    IN p_ResponseID UUID DEFAULT NULL,
    IN p_QuestionID UUID DEFAULT NULL,
    IN p_TextValue_Clear BOOLEAN DEFAULT FALSE,
    IN p_TextValue TEXT DEFAULT NULL,
    IN p_NumericValue_Clear BOOLEAN DEFAULT FALSE,
    IN p_NumericValue NUMERIC(18,4) DEFAULT NULL,
    IN p_DateValue_Clear BOOLEAN DEFAULT FALSE,
    IN p_DateValue TIMESTAMPTZ DEFAULT NULL,
    IN p_BooleanValue_Clear BOOLEAN DEFAULT FALSE,
    IN p_BooleanValue BOOLEAN DEFAULT NULL,
    IN p_JSONValue_Clear BOOLEAN DEFAULT FALSE,
    IN p_JSONValue TEXT DEFAULT NULL,
    IN p_FileID_Clear BOOLEAN DEFAULT FALSE,
    IN p_FileID UUID DEFAULT NULL,
    IN p_Score_Clear BOOLEAN DEFAULT FALSE,
    IN p_Score NUMERIC(18,4) DEFAULT NULL,
    IN p_ScoreRationale_Clear BOOLEAN DEFAULT FALSE,
    IN p_ScoreRationale TEXT DEFAULT NULL
)
RETURNS TABLE("ID" UUID, "__mj_CreatedAt" TIMESTAMPTZ, "__mj_UpdatedAt" TIMESTAMPTZ) AS
$$
#variable_conflict use_column
DECLARE
    v_new_id UUID;
BEGIN
IF p_ID IS NOT NULL THEN
        -- User provided a value, use it
        v_new_id := p_ID;
        INSERT INTO __mj_BizAppsForms."FormResponseAnswer"
            (
                "ID",
                "ResponseID",
                "QuestionID",
                "TextValue",
                "NumericValue",
                "DateValue",
                "BooleanValue",
                "JSONValue",
                "FileID",
                "Score",
                "ScoreRationale"
            )
        VALUES
            (
                p_ID,
                p_ResponseID,
                p_QuestionID,
                CASE WHEN p_TextValue_Clear = TRUE THEN NULL ELSE COALESCE(p_TextValue, NULL) END,
                CASE WHEN p_NumericValue_Clear = TRUE THEN NULL ELSE COALESCE(p_NumericValue, NULL) END,
                CASE WHEN p_DateValue_Clear = TRUE THEN NULL ELSE COALESCE(p_DateValue, NULL) END,
                CASE WHEN p_BooleanValue_Clear = TRUE THEN NULL ELSE COALESCE(p_BooleanValue, NULL) END,
                CASE WHEN p_JSONValue_Clear = TRUE THEN NULL ELSE COALESCE(p_JSONValue, NULL) END,
                CASE WHEN p_FileID_Clear = TRUE THEN NULL ELSE COALESCE(p_FileID, NULL) END,
                CASE WHEN p_Score_Clear = TRUE THEN NULL ELSE COALESCE(p_Score, NULL) END,
                CASE WHEN p_ScoreRationale_Clear = TRUE THEN NULL ELSE COALESCE(p_ScoreRationale, NULL) END
            );
    ELSE
        -- No value provided, let database use its default (e.g., gen_random_uuid())
        INSERT INTO __mj_BizAppsForms."FormResponseAnswer"
            (
                "ResponseID",
                "QuestionID",
                "TextValue",
                "NumericValue",
                "DateValue",
                "BooleanValue",
                "JSONValue",
                "FileID",
                "Score",
                "ScoreRationale"
            )
        VALUES
            (
                p_ResponseID,
                p_QuestionID,
                CASE WHEN p_TextValue_Clear = TRUE THEN NULL ELSE COALESCE(p_TextValue, NULL) END,
                CASE WHEN p_NumericValue_Clear = TRUE THEN NULL ELSE COALESCE(p_NumericValue, NULL) END,
                CASE WHEN p_DateValue_Clear = TRUE THEN NULL ELSE COALESCE(p_DateValue, NULL) END,
                CASE WHEN p_BooleanValue_Clear = TRUE THEN NULL ELSE COALESCE(p_BooleanValue, NULL) END,
                CASE WHEN p_JSONValue_Clear = TRUE THEN NULL ELSE COALESCE(p_JSONValue, NULL) END,
                CASE WHEN p_FileID_Clear = TRUE THEN NULL ELSE COALESCE(p_FileID, NULL) END,
                CASE WHEN p_Score_Clear = TRUE THEN NULL ELSE COALESCE(p_Score, NULL) END,
                CASE WHEN p_ScoreRationale_Clear = TRUE THEN NULL ELSE COALESCE(p_ScoreRationale, NULL) END
            )
        RETURNING "ID" INTO v_new_id;
    END IF;
    -- return only ID and timestamps (SaveReturnMode = datestamps_only)
    RETURN QUERY SELECT "ID", "__mj_CreatedAt", "__mj_UpdatedAt" FROM __mj_BizAppsForms."FormResponseAnswer" WHERE "ID" = v_new_id;
END;
$$ LANGUAGE plpgsql;

DO $$ DECLARE r record;
BEGIN
  FOR r IN SELECT oid::regprocedure AS sig FROM pg_proc
           WHERE proname = 'spUpdateFormResponseAnswer'
             AND pronamespace = '__mj_bizappsforms'::regnamespace
  LOOP EXECUTE 'DROP FUNCTION IF EXISTS ' || r.sig || ' CASCADE';
  END LOOP;
END $$;
CREATE OR REPLACE FUNCTION __mj_BizAppsForms."spUpdateFormResponseAnswer"(
    IN p_ID UUID,
    IN p_ResponseID UUID DEFAULT NULL,
    IN p_QuestionID UUID DEFAULT NULL,
    IN p_TextValue_Clear BOOLEAN DEFAULT FALSE,
    IN p_TextValue TEXT DEFAULT NULL,
    IN p_NumericValue_Clear BOOLEAN DEFAULT FALSE,
    IN p_NumericValue NUMERIC(18,4) DEFAULT NULL,
    IN p_DateValue_Clear BOOLEAN DEFAULT FALSE,
    IN p_DateValue TIMESTAMPTZ DEFAULT NULL,
    IN p_BooleanValue_Clear BOOLEAN DEFAULT FALSE,
    IN p_BooleanValue BOOLEAN DEFAULT NULL,
    IN p_JSONValue_Clear BOOLEAN DEFAULT FALSE,
    IN p_JSONValue TEXT DEFAULT NULL,
    IN p_FileID_Clear BOOLEAN DEFAULT FALSE,
    IN p_FileID UUID DEFAULT NULL,
    IN p_Score_Clear BOOLEAN DEFAULT FALSE,
    IN p_Score NUMERIC(18,4) DEFAULT NULL,
    IN p_ScoreRationale_Clear BOOLEAN DEFAULT FALSE,
    IN p_ScoreRationale TEXT DEFAULT NULL
)
RETURNS TABLE("ID" UUID, "__mj_CreatedAt" TIMESTAMPTZ, "__mj_UpdatedAt" TIMESTAMPTZ) AS
$$
#variable_conflict use_column
DECLARE
    _v_row_count INTEGER;
BEGIN
UPDATE
        __mj_BizAppsForms."FormResponseAnswer"
    SET
        "ResponseID" = COALESCE(p_ResponseID, "ResponseID"),
        "QuestionID" = COALESCE(p_QuestionID, "QuestionID"),
        "TextValue" = CASE WHEN p_TextValue_Clear = TRUE THEN NULL ELSE COALESCE(p_TextValue, "TextValue") END,
        "NumericValue" = CASE WHEN p_NumericValue_Clear = TRUE THEN NULL ELSE COALESCE(p_NumericValue, "NumericValue") END,
        "DateValue" = CASE WHEN p_DateValue_Clear = TRUE THEN NULL ELSE COALESCE(p_DateValue, "DateValue") END,
        "BooleanValue" = CASE WHEN p_BooleanValue_Clear = TRUE THEN NULL ELSE COALESCE(p_BooleanValue, "BooleanValue") END,
        "JSONValue" = CASE WHEN p_JSONValue_Clear = TRUE THEN NULL ELSE COALESCE(p_JSONValue, "JSONValue") END,
        "FileID" = CASE WHEN p_FileID_Clear = TRUE THEN NULL ELSE COALESCE(p_FileID, "FileID") END,
        "Score" = CASE WHEN p_Score_Clear = TRUE THEN NULL ELSE COALESCE(p_Score, "Score") END,
        "ScoreRationale" = CASE WHEN p_ScoreRationale_Clear = TRUE THEN NULL ELSE COALESCE(p_ScoreRationale, "ScoreRationale") END
    WHERE
        "ID" = p_ID;

    GET DIAGNOSTICS _v_row_count = ROW_COUNT;

    IF _v_row_count = 0 THEN
        RETURN;
    END IF;

    RETURN QUERY SELECT "ID", "__mj_CreatedAt", "__mj_UpdatedAt" FROM __mj_BizAppsForms."FormResponseAnswer" WHERE "ID" = p_ID;
END;
$$ LANGUAGE plpgsql;


-- ===================== Data (INSERT/UPDATE/DELETE) =====================

-- =============================================================================================
-- MJ Forms v1.1.x — re-enable SaveReturnMode = datestamps_only on FormAutomationRun & FormResponseAnswer
-- =============================================================================================
-- SUPERSEDES the full-row spCreate/spUpdate definitions restored in V202610201910 (#320 / #315)
-- while MJ Forms was still pinned to MJ 6.1 LTS. Now that MJ Forms targets MJ 6.2
-- (mjVersionRange >=6.2.0-edge.8 <7.0.0, overrides 6.2.1 — all containing MJ commit f033cb970b /
-- MJ#5804), both SQLServerDataProvider and PostgreSQLDataProvider support SaveReturnMode =
-- datestamps_only natively.
--
-- WHY THE ENTITY METADATA UPDATE LANDS ATOMICALLY WITH THE STORED PROCEDURES:
--   1. No host running migrations-only upgrades ever executes a 3-column datestamps_only sproc
--      while Entity.Configuration is NULL (SaveReturnMode = full) or TrackRecordChanges = 1,
--      preventing SQL Server error 213 and preventing BaseEntity from overwriting in-memory fields.
--   2. Host-truth CodeGen convergence (host-truth-gate.yml, MJ 6.2.1) sees Entity.SaveReturnMode
--      = datestamps_only and matching 3-column sprocs in one pass, so mj codegen emits zero diff.
--   3. metadata/entities/.save-return-datestamps-only.json declares the identical values so the
--      next release Metadata_Sync push stays converged with zero drift.
--
-- ENTITIES COVERED (2):
--   - MJ_BizApps_Forms: Form Automation Runs ([FormAutomationRun]):
--     spCreateFormAutomationRun, spUpdateFormAutomationRun (preserving @FormAutomationEventID)
--   - MJ_BizApps_Forms: Form Response Answers ([FormResponseAnswer]):
--     spCreateFormResponseAnswer, spUpdateFormResponseAnswer
-- =============================================================================================

UPDATE ${mjSchema}."Entity"
SET
    "TrackRecordChanges" = FALSE,
    "Configuration" = CASE
        WHEN NULLIF(LTRIM(RTRIM(COALESCE("Configuration", ''))), '') IS NULL
            THEN '{
  "SaveReturnMode": "datestamps_only"
}'
        ELSE jsonb_set(("Configuration")::jsonb, '{SaveReturnMode}', to_jsonb('datestamps_only'::text), true)::text
    END
WHERE LOWER("SchemaName") = LOWER('${flyway:defaultSchema}')
  AND "BaseTable" IN ('FormAutomationRun', 'FormResponseAnswer');


-- ===================== Grants =====================

DO $$ BEGIN REVOKE EXECUTE ON FUNCTION __mj_BizAppsForms."spCreateFormAutomationRun" FROM "cdp_Developer"; EXCEPTION WHEN others THEN NULL; END $$;
DO $$ BEGIN REVOKE EXECUTE ON FUNCTION __mj_BizAppsForms."spCreateFormAutomationRun" FROM "cdp_Integration"; EXCEPTION WHEN others THEN NULL; END $$;
DO $$ BEGIN GRANT EXECUTE ON FUNCTION __mj_BizAppsForms."spCreateFormAutomationRun" TO "cdp_Developer", "cdp_Integration"; EXCEPTION WHEN others THEN NULL; END $$;
/* spCreate Permissions for MJ_BizApps_Forms: Form Automation Runs */

DO $$ BEGIN REVOKE EXECUTE ON FUNCTION __mj_BizAppsForms."spCreateFormAutomationRun" FROM "cdp_Developer"; EXCEPTION WHEN others THEN NULL; END $$;
DO $$ BEGIN REVOKE EXECUTE ON FUNCTION __mj_BizAppsForms."spCreateFormAutomationRun" FROM "cdp_Integration"; EXCEPTION WHEN others THEN NULL; END $$;
DO $$ BEGIN GRANT EXECUTE ON FUNCTION __mj_BizAppsForms."spCreateFormAutomationRun" TO "cdp_Developer", "cdp_Integration"; EXCEPTION WHEN others THEN NULL; END $$;
/* spUpdate SQL for MJ_BizApps_Forms: Form Automation Runs */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Forms: Form Automation Runs
-- Item: spUpdateFormAutomationRun
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- UPDATE PROCEDURE FOR FormAutomationRun
------------------------------------------------------------;

DO $$ BEGIN REVOKE EXECUTE ON FUNCTION __mj_BizAppsForms."spUpdateFormAutomationRun" FROM "cdp_Developer"; EXCEPTION WHEN others THEN NULL; END $$;
DO $$ BEGIN REVOKE EXECUTE ON FUNCTION __mj_BizAppsForms."spUpdateFormAutomationRun" FROM "cdp_Integration"; EXCEPTION WHEN others THEN NULL; END $$;
DO $$ BEGIN GRANT EXECUTE ON FUNCTION __mj_BizAppsForms."spUpdateFormAutomationRun" TO "cdp_Developer", "cdp_Integration"; EXCEPTION WHEN others THEN NULL; END $$;
DO $$ BEGIN REVOKE EXECUTE ON FUNCTION __mj_BizAppsForms."spUpdateFormAutomationRun" FROM "cdp_Developer"; EXCEPTION WHEN others THEN NULL; END $$;
DO $$ BEGIN REVOKE EXECUTE ON FUNCTION __mj_BizAppsForms."spUpdateFormAutomationRun" FROM "cdp_Integration"; EXCEPTION WHEN others THEN NULL; END $$;
DO $$ BEGIN GRANT EXECUTE ON FUNCTION __mj_BizAppsForms."spUpdateFormAutomationRun" TO "cdp_Developer", "cdp_Integration"; EXCEPTION WHEN others THEN NULL; END $$;
/* spCreate SQL for MJ_BizApps_Forms: Form Response Answers */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Forms: Form Response Answers
-- Item: spCreateFormResponseAnswer
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- CREATE PROCEDURE FOR FormResponseAnswer
------------------------------------------------------------;

DO $$ BEGIN REVOKE EXECUTE ON FUNCTION __mj_BizAppsForms."spCreateFormResponseAnswer" FROM "cdp_Developer"; EXCEPTION WHEN others THEN NULL; END $$;
DO $$ BEGIN REVOKE EXECUTE ON FUNCTION __mj_BizAppsForms."spCreateFormResponseAnswer" FROM "cdp_Integration"; EXCEPTION WHEN others THEN NULL; END $$;
DO $$ BEGIN GRANT EXECUTE ON FUNCTION __mj_BizAppsForms."spCreateFormResponseAnswer" TO "cdp_Developer", "cdp_Integration"; EXCEPTION WHEN others THEN NULL; END $$;
/* spCreate Permissions for MJ_BizApps_Forms: Form Response Answers */

DO $$ BEGIN REVOKE EXECUTE ON FUNCTION __mj_BizAppsForms."spCreateFormResponseAnswer" FROM "cdp_Developer"; EXCEPTION WHEN others THEN NULL; END $$;
DO $$ BEGIN REVOKE EXECUTE ON FUNCTION __mj_BizAppsForms."spCreateFormResponseAnswer" FROM "cdp_Integration"; EXCEPTION WHEN others THEN NULL; END $$;
DO $$ BEGIN GRANT EXECUTE ON FUNCTION __mj_BizAppsForms."spCreateFormResponseAnswer" TO "cdp_Developer", "cdp_Integration"; EXCEPTION WHEN others THEN NULL; END $$;
/* spUpdate SQL for MJ_BizApps_Forms: Form Response Answers */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Forms: Form Response Answers
-- Item: spUpdateFormResponseAnswer
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- UPDATE PROCEDURE FOR FormResponseAnswer
------------------------------------------------------------;

DO $$ BEGIN REVOKE EXECUTE ON FUNCTION __mj_BizAppsForms."spUpdateFormResponseAnswer" FROM "cdp_Developer"; EXCEPTION WHEN others THEN NULL; END $$;
DO $$ BEGIN REVOKE EXECUTE ON FUNCTION __mj_BizAppsForms."spUpdateFormResponseAnswer" FROM "cdp_Integration"; EXCEPTION WHEN others THEN NULL; END $$;
DO $$ BEGIN GRANT EXECUTE ON FUNCTION __mj_BizAppsForms."spUpdateFormResponseAnswer" TO "cdp_Developer", "cdp_Integration"; EXCEPTION WHEN others THEN NULL; END $$;
DO $$ BEGIN REVOKE EXECUTE ON FUNCTION __mj_BizAppsForms."spUpdateFormResponseAnswer" FROM "cdp_Developer"; EXCEPTION WHEN others THEN NULL; END $$;
DO $$ BEGIN REVOKE EXECUTE ON FUNCTION __mj_BizAppsForms."spUpdateFormResponseAnswer" FROM "cdp_Integration"; EXCEPTION WHEN others THEN NULL; END $$;
DO $$ BEGIN GRANT EXECUTE ON FUNCTION __mj_BizAppsForms."spUpdateFormResponseAnswer" TO "cdp_Developer", "cdp_Integration"; EXCEPTION WHEN others THEN NULL; END $$;
-- ===================== Other =====================

/* spUpdate Permissions for MJ_BizApps_Forms: Form Automation Runs */

/* spUpdate Permissions for MJ_BizApps_Forms: Form Response Answers */
