-- =============================================================================================
-- MJ Forms v0.10.x — Form Respondent grant hardening (#39)
-- =============================================================================================

SET standard_conforming_strings = on;

DO $$
BEGIN
    IF (SELECT COUNT(*) FROM "${mjSchema}"."Role" WHERE "Name" = 'Form Respondent') <> 1 THEN
        RAISE EXCEPTION 'MJ Forms: expected exactly ONE role named ''Form Respondent''. The 0.8.0 metadata seed creates or adopts it, and forms-server''s magic-link minter resolves it by name — zero rows means the seed did not run or its role was removed, and this hardening migration would otherwise report success while silently matching nothing.';
    END IF;
END $$;

-- ── The three Forms-owned row-level-security filters ──────────────────────────────────────────

DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM "${mjSchema}"."RowLevelSecurityFilter" WHERE "ID" = '7F0E0001-A1B2-4C3D-8E4F-000000000001') THEN
        INSERT INTO "${mjSchema}"."RowLevelSecurityFilter" ("ID", "Name", "Description", "FilterText")
        VALUES ('7F0E0001-A1B2-4C3D-8E4F-000000000001', 'MJ Forms: Respondent Gate Only, Never A Writer', '', '');
    END IF;

    UPDATE "${mjSchema}"."RowLevelSecurityFilter"
    SET "Name"        = 'MJ Forms: Respondent Gate Only, Never A Writer',
        "Description" = 'Denies every direct create by the anonymous Form Respondent role. forms-server''s checkRespondentScope requires the CanCreate FLAG, and reads nothing else; the actual response write is performed by the system user (PublicFormResolver elevates via UserCache.Instance.GetSystemUser()), which is not subject to this role''s filters. So there is no legitimate anonymous create to permit, and permitting one re-opens MJ''s generic Create<Entity> mutation as a bypass of the whole submit pipeline (Turnstile, rate limit, quota, validation, open/close window). If a future release makes the respondent write its own response rows, REPLACE this with a scoped predicate — never simply remove it.',
        "FilterText"  = '1 = 0'
    WHERE "ID" = '7F0E0001-A1B2-4C3D-8E4F-000000000001';
END $$;

DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM "${mjSchema}"."RowLevelSecurityFilter" WHERE "ID" = '7F0E0002-A1B2-4C3D-8E4F-000000000002') THEN
        INSERT INTO "${mjSchema}"."RowLevelSecurityFilter" ("ID", "Name", "Description", "FilterText")
        VALUES ('7F0E0002-A1B2-4C3D-8E4F-000000000002', 'MJ Forms: Respondent Own Distribution', '', '');
    END IF;

    UPDATE "${mjSchema}"."RowLevelSecurityFilter"
    SET "Name"        = 'MJ Forms: Respondent Own Distribution',
        "Description" = 'The single Form Distribution this anonymous respondent''s magic-link invite was scoped to. forms sets the invite ResourceID to the distribution id (CoreEntitiesServer, magic-link/provision-runner.ts), so the scope claim IS the distribution. Cast to text deliberately: an absent scope substitutes the empty string, which against a uuid column is a conversion error rather than a non-match — the cast makes it fail CLOSED. Scopes one form from another; it does NOT separate two respondents to the same distribution, who share one scope value.',
        "FilterText"  = 'CAST("ID" AS TEXT) = ''{{ScopeResourceID}}'''
    WHERE "ID" = '7F0E0002-A1B2-4C3D-8E4F-000000000002';
END $$;

DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM "${mjSchema}"."RowLevelSecurityFilter" WHERE "ID" = '7F0E0003-A1B2-4C3D-8E4F-000000000003') THEN
        INSERT INTO "${mjSchema}"."RowLevelSecurityFilter" ("ID", "Name", "Description", "FilterText")
        VALUES ('7F0E0003-A1B2-4C3D-8E4F-000000000003', 'MJ Forms: Respondent Own Form Versions', '', '');
    END IF;

    UPDATE "${mjSchema}"."RowLevelSecurityFilter"
    SET "Name"        = 'MJ Forms: Respondent Own Form Versions',
        "Description" = 'Versions belonging to the form that this respondent''s scoped distribution points at. ANDed onto the definition loader''s own FormID + Status=Published predicate, so a session cannot reach another form''s published definition even by supplying a different FormID. Same deliberate cast-to-text as the distribution filter, for the same fail-closed reason.',
        "FilterText"  = '"FormID" IN (SELECT "FormID" FROM ${flyway:defaultSchema}."vwFormDistributions" WHERE CAST("ID" AS TEXT) = ''{{ScopeResourceID}}'')'
    WHERE "ID" = '7F0E0003-A1B2-4C3D-8E4F-000000000003';
END $$;

-- ── Attach filters, retire dead grants, update role description, assert postconditions ────────

DO $$
DECLARE
    v_missing    TEXT;
    v_unfiltered TEXT;
BEGIN
    CREATE TEMP TABLE _forms_respondent_contract (
        "EntityName" VARCHAR(255) NOT NULL,
        "Capability" CHAR(1)      NOT NULL,
        "FilterID"   UUID         NOT NULL,
        "Fact"       VARCHAR(200) NOT NULL,
        PRIMARY KEY ("EntityName", "Capability")
    ) ON COMMIT DROP;

    INSERT INTO _forms_respondent_contract ("EntityName", "Capability", "FilterID", "Fact") VALUES
        ('MJ_BizApps_Forms: Form Responses',        'C', '7F0E0001-A1B2-4C3D-8E4F-000000000001', 'DENY-FILTERED CREATE on Form Responses'),
        ('MJ_BizApps_Forms: Form Response Answers', 'C', '7F0E0001-A1B2-4C3D-8E4F-000000000001', 'DENY-FILTERED CREATE on Form Response Answers'),
        ('MJ_BizApps_Forms: Form Distributions',    'R', '7F0E0002-A1B2-4C3D-8E4F-000000000002', 'SCOPE-FILTERED READ on Form Distributions'),
        ('MJ_BizApps_Forms: Form Versions',         'R', '7F0E0003-A1B2-4C3D-8E4F-000000000003', 'SCOPE-FILTERED READ on Form Versions');

    CREATE TEMP TABLE _forms_respondent_retired (
        "EntityName" VARCHAR(255) NOT NULL PRIMARY KEY
    ) ON COMMIT DROP;

    INSERT INTO _forms_respondent_retired ("EntityName") VALUES
        ('MJ_BizApps_Forms: Forms'),
        ('MJ_BizApps_Forms: Form Questions'),
        ('MJ_BizApps_Forms: Form Question Options'),
        ('MJ_BizApps_Forms: Form Pages'),
        ('MJ_BizApps_Forms: Form Styles');

    -- Attach create filters
    UPDATE "${mjSchema}"."EntityPermission" p
    SET "CreateRLSFilterID" = c."FilterID"
    FROM "${mjSchema}"."Entity" e
    JOIN _forms_respondent_contract c ON c."EntityName" = e."Name" AND c."Capability" = 'C',
         "${mjSchema}"."Role" r
    WHERE p."EntityID" = e."ID"
      AND p."RoleID"   = r."ID"
      AND r."Name"     = 'Form Respondent';

    -- Attach read filters
    UPDATE "${mjSchema}"."EntityPermission" p
    SET "ReadRLSFilterID" = c."FilterID"
    FROM "${mjSchema}"."Entity" e
    JOIN _forms_respondent_contract c ON c."EntityName" = e."Name" AND c."Capability" = 'R',
         "${mjSchema}"."Role" r
    WHERE p."EntityID" = e."ID"
      AND p."RoleID"   = r."ID"
      AND r."Name"     = 'Form Respondent';

    -- Retire the five dead read grants
    DELETE FROM "${mjSchema}"."EntityPermission" p
    USING "${mjSchema}"."Entity" e,
          "${mjSchema}"."Role" r,
          _forms_respondent_retired x
    WHERE p."EntityID" = e."ID"
      AND p."RoleID"   = r."ID"
      AND x."EntityName" = e."Name"
      AND r."Name"     = 'Form Respondent';

    -- Correct the role description (only where Forms minted the row)
    UPDATE "${mjSchema}"."Role"
    SET "Description" = 'Restricted role for anonymous/external respondents who reach a published MJ Form via a scoped magic-link distribution. The ONE deliberate exception to the magic-link read-only convention. It grants exactly four things and nothing else: CanCreate on Form Responses and Form Response Answers, each carrying a DENY-ALL create filter — forms-server''s checkRespondentScope reads only the CanCreate flag, while the real write is performed by the system user, so an unfiltered grant would buy nothing but a bypass of the submit pipeline via MJ''s generic Create mutation; and scope-filtered read on Form Distributions and Form Versions, filtered to the distribution the session''s own invite names. It holds NO read on the two response entities (one shared anonymous principal backs every respondent, so no filter can make that read safe) and NOTHING on Forms, Form Questions, Form Question Options, Form Pages or Form Styles — the published version''s DefinitionSnapshot already carries all of that, so no anonymous code path reads them. This is a SHARED role: co-installed apps may add their own grants to it, and this app asserts only its own four facts. Authorization is enforced server-side from the session''s mj_scopes union; this role is the entity-permission boundary. Never assign to internal/SSO users.'
    WHERE "Name" = 'Form Respondent'
      AND "ID"   = 'A18E13FC-B2C1-4E77-A3D7-EE775BDE098C';

    -- Postcondition 1: Every required grant is present AND filtered
    SELECT STRING_AGG(c."Fact", '; ')
      INTO v_missing
      FROM _forms_respondent_contract c
     WHERE NOT EXISTS (
        SELECT 1
        FROM "${mjSchema}"."EntityPermission" p
        JOIN "${mjSchema}"."Entity" e ON e."ID" = p."EntityID"
        JOIN "${mjSchema}"."Role"   r ON r."ID" = p."RoleID"
        WHERE r."Name" = 'Form Respondent'
          AND e."Name" = c."EntityName"
          AND ((c."Capability" = 'C' AND p."CanCreate" = TRUE AND p."CreateRLSFilterID" IS NOT NULL)
            OR (c."Capability" = 'R' AND p."CanRead"   = TRUE AND p."ReadRLSFilterID"   IS NOT NULL))
     );

    IF v_missing IS NOT NULL THEN
        RAISE EXCEPTION 'MJ Forms: the Form Respondent role is missing a required grant, or holds it unfiltered — %. A missing grant fails at a respondent''s submit rather than here; an unfiltered one lets MJ''s generic Create mutation write past the submit pipeline entirely, or exposes every form''s definition to every respondent.', v_missing;
    END IF;

    -- Postcondition 2: No unfiltered create or read on ANY Forms entity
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
        RAISE EXCEPTION 'MJ Forms: the Form Respondent role holds an UNFILTERED grant on a Forms entity — %. ONE shared anonymous principal backs every respondent, so an unfiltered read is an instance-wide read and an unfiltered create is a write that never enters the submit pipeline.', v_unfiltered;
    END IF;
END $$;
