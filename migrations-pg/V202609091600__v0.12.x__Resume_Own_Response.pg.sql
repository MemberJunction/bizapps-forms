-- ============================================================================
-- MemberJunction PostgreSQL Migration — V202609091600__v0.12.x__Resume_Own_Response.sql
-- Split-and-regenerate with INLINE NATIVE CodeGen baking: hand-written DDL transpiled
-- (AST dialect), metadata DML inline, and CodeGen objects (views/sprocs/triggers/grants)
-- baked natively from `mj codegen`. Applies standalone via `mj migrate` — no deploy codegen.
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS "pgcrypto";
CREATE SCHEMA IF NOT EXISTS __mj_bizappsforms;
SET search_path TO __mj_bizappsforms, public;
SET standard_conforming_strings = on;

ALTER TABLE "__mj_bizappsforms"."FormResponse"
  ADD COLUMN "FormDistributionID" UUID NULL CONSTRAINT "FK_FormResponse_FormDistribution" REFERENCES "__mj_bizappsforms"."FormDistribution" (
    "ID"
  );

ALTER TABLE "__mj_bizappsforms"."FormDistribution"
ADD COLUMN "AllowDeviceResume" BOOLEAN NOT NULL DEFAULT TRUE;

-- ── Column descriptions ───────────────────────────────────────────────────────────────────────
COMMENT ON COLUMN ${flyway:defaultSchema}."FormResponse"."FormDistributionID" IS 'The distribution this response was submitted through, stamped once when the row is created and never rewritten. A resume session is scoped to one FormResponse, and it must still be able to load the definition of the link it came through — so the row-level-security filter that permits that read needs a real column to name. Putting it on JSON_VALUE(SourceMetadata) instead would make a free-form JSON blob the authorization key. NULL on rows created before resume shipped; those rows are not resumable by either channel.';

COMMENT ON COLUMN ${flyway:defaultSchema}."FormDistribution"."AllowDeviceResume" IS 'Owner switch for same-device resume on this link. When 1 (the default) the respondent host mints a single-use device invite after the first partial save and holds its raw token in an HttpOnly cookie scoped to that form''s route, so reopening the link in the same browser restores the draft; every resume rotates the token. Set 0 for kiosks and shared devices: no device invite is minted, and any cookie a browser still holds is cleared without being redeemed. It does not affect the emailed resume link, which works on any device.';

-- ── Role precondition & RLS filters & grants ──────────────────────────────────────────────────
DO $$
DECLARE
    v_missing    TEXT;
    v_unfiltered TEXT;
BEGIN
    IF (SELECT COUNT(*) FROM "${mjSchema}"."Role" WHERE "Name" = 'Form Respondent') <> 1 THEN
        RAISE EXCEPTION 'MJ Forms: expected exactly ONE role named ''Form Respondent''.';
    END IF;

    -- Two NEW row-level-security filters
    IF NOT EXISTS (SELECT 1 FROM "${mjSchema}"."RowLevelSecurityFilter" WHERE "ID" = '7F0E0004-A1B2-4C3D-8E4F-000000000004') THEN
        INSERT INTO "${mjSchema}"."RowLevelSecurityFilter" ("ID", "Name", "Description", "FilterText")
        VALUES ('7F0E0004-A1B2-4C3D-8E4F-000000000004', 'MJ Forms: Respondent Own Response', '', '');
    END IF;
    UPDATE "${mjSchema}"."RowLevelSecurityFilter"
    SET "Name"        = 'MJ Forms: Respondent Own Response',
        "Description" = 'The single Form Response a resume session''s magic-link invite was scoped to. Unlike the distribution filter beside it, this one isolates one RESPONDENT rather than one form: a resume invite''s ResourceID is a FormResponse primary key, so the scope claim names exactly one row. A public-link session''s scope is a distribution id — the primary key of a different table — so it matches no response row and reads zero. Cast to text on purpose so an absent scope fails CLOSED.',
        "FilterText"  = '(CAST("ID" AS TEXT) = ''{{ScopeResourceID}}'')'
    WHERE "ID" = '7F0E0004-A1B2-4C3D-8E4F-000000000004';

    IF NOT EXISTS (SELECT 1 FROM "${mjSchema}"."RowLevelSecurityFilter" WHERE "ID" = '7F0E0005-A1B2-4C3D-8E4F-000000000005') THEN
        INSERT INTO "${mjSchema}"."RowLevelSecurityFilter" ("ID", "Name", "Description", "FilterText")
        VALUES ('7F0E0005-A1B2-4C3D-8E4F-000000000005', 'MJ Forms: Respondent Own Response Answers', '', '');
    END IF;
    UPDATE "${mjSchema}"."RowLevelSecurityFilter"
    SET "Name"        = 'MJ Forms: Respondent Own Response Answers',
        "Description" = 'The answers of the one Form Response a resume session is scoped to. Keyed on ResponseID, which is the same scope value the response filter matches on ID, so the two cannot disagree about which draft a session may read. Same deliberate cast to text, for the same fail-closed reason.',
        "FilterText"  = '(CAST("ResponseID" AS TEXT) = ''{{ScopeResourceID}}'')'
    WHERE "ID" = '7F0E0005-A1B2-4C3D-8E4F-000000000005';

    -- Two EXTENDED filters
    UPDATE "${mjSchema}"."RowLevelSecurityFilter"
    SET "Description" = 'The distribution this anonymous respondent may read: the one their public link was minted for, OR the one their resumed response was submitted through.',
        "FilterText"  = '(CAST("ID" AS TEXT) = ''{{ScopeResourceID}}'' OR "ID" IN (SELECT "FormDistributionID" FROM ${flyway:defaultSchema}."vwFormResponses" WHERE CAST("ID" AS TEXT) = ''{{ScopeResourceID}}''))'
    WHERE "ID" = '7F0E0002-A1B2-4C3D-8E4F-000000000002';

    UPDATE "${mjSchema}"."RowLevelSecurityFilter"
    SET "Description" = 'Versions the respondent may read: every version of the form their scoped distribution points at, OR the single version their resumed response was created on.',
        "FilterText"  = '("FormID" IN (SELECT "FormID" FROM ${flyway:defaultSchema}."vwFormDistributions" WHERE CAST("ID" AS TEXT) = ''{{ScopeResourceID}}'') OR "ID" IN (SELECT "FormVersionID" FROM ${flyway:defaultSchema}."vwFormResponses" WHERE CAST("ID" AS TEXT) = ''{{ScopeResourceID}}''))'
    WHERE "ID" = '7F0E0003-A1B2-4C3D-8E4F-000000000003';

    -- Attach the read grants
    CREATE TEMP TABLE _forms_read_contract (
        "EntityName" VARCHAR(255) NOT NULL PRIMARY KEY,
        "FilterID"   UUID         NOT NULL,
        "Fact"       VARCHAR(200) NOT NULL
    ) ON COMMIT DROP;

    INSERT INTO _forms_read_contract ("EntityName", "FilterID", "Fact") VALUES
        ('MJ_BizApps_Forms: Form Responses',        '7F0E0004-A1B2-4C3D-8E4F-000000000004', 'SCOPE-FILTERED READ on Form Responses'),
        ('MJ_BizApps_Forms: Form Response Answers', '7F0E0005-A1B2-4C3D-8E4F-000000000005', 'SCOPE-FILTERED READ on Form Response Answers');

    UPDATE "${mjSchema}"."EntityPermission" p
    SET "CanRead" = TRUE, "ReadRLSFilterID" = c."FilterID"
    FROM "${mjSchema}"."Entity" e
    JOIN _forms_read_contract c ON c."EntityName" = e."Name",
         "${mjSchema}"."Role" r
    WHERE p."EntityID" = e."ID"
      AND p."RoleID"   = r."ID"
      AND r."Name"     = 'Form Respondent';

    -- Postcondition 1
    SELECT STRING_AGG(c."Fact", '; ')
      INTO v_missing
      FROM _forms_read_contract c
     WHERE NOT EXISTS (
        SELECT 1
        FROM "${mjSchema}"."EntityPermission" p
        JOIN "${mjSchema}"."Entity" e ON e."ID" = p."EntityID"
        JOIN "${mjSchema}"."Role"   r ON r."ID" = p."RoleID"
        WHERE r."Name" = 'Form Respondent'
          AND e."Name" = c."EntityName"
          AND p."CanRead" = TRUE
          AND p."ReadRLSFilterID" IS NOT NULL
     );

    IF v_missing IS NOT NULL THEN
        RAISE EXCEPTION 'MJ Forms: the Form Respondent role is missing a required read grant, or holds it unfiltered — %.', v_missing;
    END IF;

    -- Postcondition 2
    SELECT STRING_AGG(d."Detail", '; ')
      INTO v_unfiltered
      FROM (
        SELECT DISTINCT e."Name" || CASE WHEN p."CanCreate" = TRUE AND p."CreateRLSFilterID" IS NULL
                                         THEN ' (unfiltered CREATE)' ELSE ' (unfiltered READ)' END AS "Detail"
        FROM "${mjSchema}"."EntityPermission" p
        JOIN "${mjSchema}"."Entity" e ON e."ID" = p."EntityID"
        JOIN "${mjSchema}"."Role"   r ON r."ID" = p."RoleID"
        WHERE r."Name" = 'Form Respondent'
          AND e."Name" LIKE 'MJ\_BizApps\_Forms: %' ESCAPE '\'
          AND ((p."CanCreate" = TRUE AND p."CreateRLSFilterID" IS NULL)
            OR (p."CanRead"   = TRUE AND p."ReadRLSFilterID"   IS NULL))
      ) d;

    IF v_unfiltered IS NOT NULL THEN
        RAISE EXCEPTION 'MJ Forms: the Form Respondent role holds an UNFILTERED grant on a Forms entity — %.', v_unfiltered;
    END IF;
END $$;

-- ── CodeGen objects for FormResponse (new FormDistributionID column) ─────────────────────────
CREATE INDEX IF NOT EXISTS "IDX_AUTO_MJ_FKEY_FormResponse_FormDistributionID"
    ON ${flyway:defaultSchema}."FormResponse" ("FormDistributionID");

DO $$
DECLARE
    v_field_id UUID;
BEGIN
    SELECT ef."ID" INTO v_field_id
    FROM "${mjSchema}"."EntityField" ef
    JOIN "${mjSchema}"."Entity" e ON e."ID" = ef."EntityID"
    WHERE e."Name" = 'MJ_BizApps_Forms: Form Responses'
      AND ef."Name" = 'FormDistributionID';

    IF v_field_id IS NOT NULL THEN
        UPDATE "${mjSchema}"."EntityField"
        SET "RelatedEntityNameFieldMap" = 'FormDistribution'
        WHERE "ID" = v_field_id;
    END IF;
END $$;

DROP VIEW IF EXISTS ${flyway:defaultSchema}."vwFormResponses" CASCADE;

CREATE OR REPLACE VIEW ${flyway:defaultSchema}."vwFormResponses" AS
SELECT
    f.*,
    mjbizappsformsform_formid."Name" AS "Form",
    mjbizappscommonperson_respondentpersonid."DisplayName" AS "RespondentPerson",
    mjbizappsformsformdistribution_formdistributionid."Name" AS "FormDistribution"
FROM ${flyway:defaultSchema}."FormResponse" f
INNER JOIN ${flyway:defaultSchema}."Form" mjbizappsformsform_formid
    ON f."FormID" = mjbizappsformsform_formid."ID"
LEFT OUTER JOIN __mj_bizappscommon."Person" mjbizappscommonperson_respondentpersonid
    ON f."RespondentPersonID" = mjbizappscommonperson_respondentpersonid."ID"
LEFT OUTER JOIN ${flyway:defaultSchema}."FormDistribution" mjbizappsformsformdistribution_formdistributionid
    ON f."FormDistributionID" = mjbizappsformsformdistribution_formdistributionid."ID";

GRANT SELECT ON ${flyway:defaultSchema}."vwFormResponses" TO "cdp_UI", "cdp_Developer", "cdp_Integration";

DO $do$
DECLARE r RECORD;
BEGIN
    FOR r IN SELECT oid::regprocedure AS sig
             FROM pg_proc
             WHERE proname IN ('spCreateFormResponse', 'spUpdateFormResponse')
               AND pronamespace = '__mj_bizappsforms'::regnamespace
    LOOP
        EXECUTE 'DROP FUNCTION ' || r.sig::text;
    END LOOP;
END
$do$;

CREATE OR REPLACE FUNCTION ${flyway:defaultSchema}."spCreateFormResponse"(
    p_id uuid DEFAULT NULL::uuid,
    p_formid uuid DEFAULT NULL::uuid,
    p_formversionid uuid DEFAULT NULL::uuid,
    p_status character varying DEFAULT NULL::character varying,
    p_anonymoussessionid_clear boolean DEFAULT false,
    p_anonymoussessionid character varying DEFAULT NULL::character varying,
    p_respondentpersonid_clear boolean DEFAULT false,
    p_respondentpersonid uuid DEFAULT NULL::uuid,
    p_startedat_clear boolean DEFAULT false,
    p_startedat timestamp with time zone DEFAULT NULL::timestamp with time zone,
    p_submittedat_clear boolean DEFAULT false,
    p_submittedat timestamp with time zone DEFAULT NULL::timestamp with time zone,
    p_sourcemetadata_clear boolean DEFAULT false,
    p_sourcemetadata text DEFAULT NULL::text,
    p_formdistributionid_clear boolean DEFAULT false,
    p_formdistributionid uuid DEFAULT NULL::uuid
)
 RETURNS SETOF ${flyway:defaultSchema}."vwFormResponses"
 LANGUAGE plpgsql
AS $function$
DECLARE
    v_new_id UUID;
BEGIN
    v_new_id := COALESCE(p_id, gen_random_uuid());
    INSERT INTO ${flyway:defaultSchema}."FormResponse"
        (
            "ID",
            "FormID",
            "FormVersionID",
            "Status",
            "AnonymousSessionID",
            "RespondentPersonID",
            "StartedAt",
            "SubmittedAt",
            "SourceMetadata",
            "FormDistributionID"
        )
    VALUES
        (
            v_new_id,
            p_formid,
            p_formversionid,
            COALESCE(p_status, 'Partial'),
            CASE WHEN p_anonymoussessionid_clear = true THEN NULL ELSE COALESCE(p_anonymoussessionid, NULL) END,
            CASE WHEN p_respondentpersonid_clear = true THEN NULL ELSE COALESCE(p_respondentpersonid, NULL) END,
            CASE WHEN p_startedat_clear = true THEN NULL ELSE COALESCE(p_startedat, NULL) END,
            CASE WHEN p_submittedat_clear = true THEN NULL ELSE COALESCE(p_submittedat, NULL) END,
            CASE WHEN p_sourcemetadata_clear = true THEN NULL ELSE COALESCE(p_sourcemetadata, NULL) END,
            CASE WHEN p_formdistributionid_clear = true THEN NULL ELSE COALESCE(p_formdistributionid, NULL) END
        );

    RETURN QUERY
    SELECT * FROM ${flyway:defaultSchema}."vwFormResponses"
    WHERE "ID" = v_new_id;
END;
$function$;

GRANT EXECUTE ON FUNCTION ${flyway:defaultSchema}."spCreateFormResponse" TO "cdp_Developer", "cdp_Integration";

CREATE OR REPLACE FUNCTION ${flyway:defaultSchema}."spUpdateFormResponse"(
    p_id uuid,
    p_formid uuid DEFAULT NULL::uuid,
    p_formversionid uuid DEFAULT NULL::uuid,
    p_status character varying DEFAULT NULL::character varying,
    p_anonymoussessionid_clear boolean DEFAULT false,
    p_anonymoussessionid character varying DEFAULT NULL::character varying,
    p_respondentpersonid_clear boolean DEFAULT false,
    p_respondentpersonid uuid DEFAULT NULL::uuid,
    p_startedat_clear boolean DEFAULT false,
    p_startedat timestamp with time zone DEFAULT NULL::timestamp with time zone,
    p_submittedat_clear boolean DEFAULT false,
    p_submittedat timestamp with time zone DEFAULT NULL::timestamp with time zone,
    p_sourcemetadata_clear boolean DEFAULT false,
    p_sourcemetadata text DEFAULT NULL::text,
    p_formdistributionid_clear boolean DEFAULT false,
    p_formdistributionid uuid DEFAULT NULL::uuid
)
 RETURNS SETOF ${flyway:defaultSchema}."vwFormResponses"
 LANGUAGE plpgsql
AS $function$
DECLARE
    v_updated_count INTEGER;
BEGIN
    UPDATE ${flyway:defaultSchema}."FormResponse"
    SET
        "FormID" = COALESCE(p_formid, "FormID"),
        "FormVersionID" = COALESCE(p_formversionid, "FormVersionID"),
        "Status" = COALESCE(p_status, "Status"),
        "AnonymousSessionID" = CASE WHEN p_anonymoussessionid_clear = true THEN NULL ELSE COALESCE(p_anonymoussessionid, "AnonymousSessionID") END,
        "RespondentPersonID" = CASE WHEN p_respondentpersonid_clear = true THEN NULL ELSE COALESCE(p_respondentpersonid, "RespondentPersonID") END,
        "StartedAt" = CASE WHEN p_startedat_clear = true THEN NULL ELSE COALESCE(p_startedat, "StartedAt") END,
        "SubmittedAt" = CASE WHEN p_submittedat_clear = true THEN NULL ELSE COALESCE(p_submittedat, "SubmittedAt") END,
        "SourceMetadata" = CASE WHEN p_sourcemetadata_clear = true THEN NULL ELSE COALESCE(p_sourcemetadata, "SourceMetadata") END,
        "FormDistributionID" = CASE WHEN p_formdistributionid_clear = true THEN NULL ELSE COALESCE(p_formdistributionid, "FormDistributionID") END
    WHERE
        "ID" = p_id;

    GET DIAGNOSTICS v_updated_count = ROW_COUNT;

    IF v_updated_count = 0 THEN
        RETURN;
    END IF;

    RETURN QUERY
    SELECT * FROM ${flyway:defaultSchema}."vwFormResponses"
    WHERE "ID" = p_id;
END;
$function$;

GRANT EXECUTE ON FUNCTION ${flyway:defaultSchema}."spUpdateFormResponse" TO "cdp_Developer", "cdp_Integration";
