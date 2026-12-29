-- =============================================================================================
-- MJ Forms v0.13.x — let `Forms Automation Runner` run the followup-task and person-activity paths
-- =============================================================================================

SET standard_conforming_strings = on;

DO $$
DECLARE
    v_runner_role_id UUID;
    v_rec            RECORD;
    v_unmet          TEXT;
BEGIN
    SELECT "ID" INTO v_runner_role_id
      FROM "${mjSchema}"."Role"
     WHERE "Name" = 'Forms Automation Runner';

    IF v_runner_role_id IS NULL THEN
        RAISE EXCEPTION 'MJ Forms v0.13.x: role "Forms Automation Runner" not found — the 0.8.x metadata seed has not run on this database.';
    END IF;

    IF NOT EXISTS (SELECT 1 FROM "${mjSchema}"."Entity" WHERE "Name" = 'MJ: Actions') THEN
        RAISE EXCEPTION 'MJ Forms v0.13.x: entity "MJ: Actions" not found — core MJ metadata is missing or behind; run the core migration first.';
    END IF;

    CREATE TEMP TABLE _v013_grants (
        "Seq"        INT          NOT NULL PRIMARY KEY,
        "EntityName" VARCHAR(255) NOT NULL,
        "NeedRead"   BOOLEAN      NOT NULL,
        "NeedCreate" BOOLEAN      NOT NULL,
        "InsertID"   UUID         NOT NULL,
        "ProvidedBy" VARCHAR(100) NOT NULL,
        "EntityID"   UUID         NULL
    ) ON COMMIT DROP;

    INSERT INTO _v013_grants ("Seq", "EntityName", "NeedRead", "NeedCreate", "InsertID", "ProvidedBy") VALUES
        (1, 'MJ_BizApps_Tasks: Task Types',      TRUE,  FALSE, 'BB7D52C9-4DF6-4D65-87DD-A2B2FF991D35', 'bizapps-tasks'),
        (2, 'MJ_BizApps_Tasks: Tasks',           FALSE, TRUE,  '354FD02B-55B1-455E-8C56-B8EDDACC307F', 'bizapps-tasks'),
        (3, 'MJ_BizApps_Tasks: Task Links',      FALSE, TRUE,  '299CEC61-B47E-4A30-9F31-E018588CAA7A', 'bizapps-tasks'),
        (4, 'MJ: Actions',                       TRUE,  FALSE, 'B415C9FE-FF65-4D6D-A3E2-6D2F72C343CA', 'MJ core'),
        (5, 'MJ_BizApps_Common: Activity Types', TRUE,  FALSE, '986DF264-F17F-4678-BDC4-72139738E3DB', 'bizapps-common >= 5.35'),
        (6, 'MJ_BizApps_Common: Activities',     TRUE,  TRUE,  'FDBABDF8-090F-404F-A0B2-18D713EE7D35', 'bizapps-common >= 5.35'),
        (7, 'MJ_BizApps_Common: Activity Links', FALSE, TRUE,  '1E1A1369-B200-4948-A653-10FAACCC1ACA', 'bizapps-common >= 5.35');

    UPDATE _v013_grants g
       SET "EntityID" = e."ID"
      FROM "${mjSchema}"."Entity" e
     WHERE e."Name" = g."EntityName";

    FOR v_rec IN SELECT * FROM _v013_grants ORDER BY "Seq" LOOP
        IF v_rec."EntityID" IS NULL THEN
            RAISE NOTICE 'MJ Forms v0.13.x: SKIPPED the "Forms Automation Runner" grant on "%" — this database has no such entity (provided by %).', v_rec."EntityName", v_rec."ProvidedBy";
        ELSIF NOT EXISTS (
            SELECT 1 FROM "${mjSchema}"."EntityPermission"
             WHERE "RoleID" = v_runner_role_id AND "EntityID" = v_rec."EntityID" AND "Type" = 'Allow'
        ) THEN
            INSERT INTO "${mjSchema}"."EntityPermission"
                ("ID", "EntityID", "RoleID", "CanCreate", "CanRead", "CanUpdate", "CanDelete")
            VALUES
                (v_rec."InsertID", v_rec."EntityID", v_runner_role_id, v_rec."NeedCreate", v_rec."NeedRead", FALSE, FALSE);
        ELSE
            UPDATE "${mjSchema}"."EntityPermission"
               SET "CanRead"   = CASE WHEN v_rec."NeedRead"   THEN TRUE ELSE "CanRead"   END,
                   "CanCreate" = CASE WHEN v_rec."NeedCreate" THEN TRUE ELSE "CanCreate" END
             WHERE "RoleID" = v_runner_role_id AND "EntityID" = v_rec."EntityID" AND "Type" = 'Allow'
               AND ((v_rec."NeedRead" AND "CanRead" = FALSE) OR (v_rec."NeedCreate" AND "CanCreate" = FALSE));
        END IF;
    END LOOP;

    SELECT STRING_AGG(g."EntityName", ', ')
      INTO v_unmet
      FROM _v013_grants g
     WHERE g."EntityID" IS NOT NULL
       AND NOT EXISTS (
           SELECT 1 FROM "${mjSchema}"."EntityPermission" ep
            WHERE ep."RoleID" = v_runner_role_id AND ep."EntityID" = g."EntityID" AND ep."Type" = 'Allow'
              AND (NOT g."NeedRead"   OR ep."CanRead"   = TRUE)
              AND (NOT g."NeedCreate" OR ep."CanCreate" = TRUE)
       );

    IF v_unmet IS NOT NULL THEN
        RAISE EXCEPTION 'MJ Forms v0.13.x: postcondition failed — "Forms Automation Runner" still lacks its needed grant on: %', v_unmet;
    END IF;
END $$;
