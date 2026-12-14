-- =============================================================================================
-- MJ Forms v0.14.x — give `Forms Automation Runner` the three indirect writes its own shipped hooks
-- trigger, WITHOUT the core task-graph writes issue #269 asked for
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
        RAISE EXCEPTION 'MJ Forms v0.14.x: role "Forms Automation Runner" not found — the 0.8.x metadata seed has not run on this database.';
    END IF;

    CREATE TEMP TABLE _v014_grants (
        "Seq"        INT          NOT NULL PRIMARY KEY,
        "EntityName" VARCHAR(255) NOT NULL,
        "NeedRead"   BOOLEAN      NOT NULL,
        "NeedCreate" BOOLEAN      NOT NULL,
        "NeedUpdate" BOOLEAN      NOT NULL,
        "InsertID"   UUID         NOT NULL,
        "ProvidedBy" VARCHAR(100) NOT NULL,
        "EntityID"   UUID         NULL
    ) ON COMMIT DROP;

    INSERT INTO _v014_grants ("Seq", "EntityName", "NeedRead", "NeedCreate", "NeedUpdate", "InsertID", "ProvidedBy") VALUES
        (1, 'MJ_BizApps_Tasks: Task Type Status', TRUE,  FALSE, FALSE, 'F039DBBD-F6CA-40C2-B747-94D4F22EC87C', 'bizapps-tasks'),
        (2, 'MJ: Record Geo Codes',               TRUE,  TRUE,  TRUE,  'F6FE151E-BEE5-42A2-BF2A-A788887046C5', 'MJ core geocoding'),
        (3, 'MJ_BizApps_Tasks: Task Activities',  FALSE, TRUE,  FALSE, 'F6E07485-3089-4423-85BC-CA732DF41981', 'bizapps-tasks');

    UPDATE _v014_grants g
       SET "EntityID" = e."ID"
      FROM "${mjSchema}"."Entity" e
     WHERE e."Name" = g."EntityName";

    FOR v_rec IN SELECT * FROM _v014_grants ORDER BY "Seq" LOOP
        IF v_rec."EntityID" IS NULL THEN
            RAISE NOTICE 'MJ Forms v0.14.x: SKIPPED the "Forms Automation Runner" grant on "%" — this database has no such entity (provided by %).', v_rec."EntityName", v_rec."ProvidedBy";
        ELSIF NOT EXISTS (
            SELECT 1 FROM "${mjSchema}"."EntityPermission"
             WHERE "RoleID" = v_runner_role_id AND "EntityID" = v_rec."EntityID" AND "Type" = 'Allow'
        ) THEN
            INSERT INTO "${mjSchema}"."EntityPermission"
                ("ID", "EntityID", "RoleID", "CanCreate", "CanRead", "CanUpdate", "CanDelete")
            VALUES
                (v_rec."InsertID", v_rec."EntityID", v_runner_role_id, v_rec."NeedCreate", v_rec."NeedRead", v_rec."NeedUpdate", FALSE);
        ELSE
            UPDATE "${mjSchema}"."EntityPermission"
               SET "CanRead"   = CASE WHEN v_rec."NeedRead"   THEN TRUE ELSE "CanRead"   END,
                   "CanCreate" = CASE WHEN v_rec."NeedCreate" THEN TRUE ELSE "CanCreate" END,
                   "CanUpdate" = CASE WHEN v_rec."NeedUpdate" THEN TRUE ELSE "CanUpdate" END
             WHERE "RoleID" = v_runner_role_id AND "EntityID" = v_rec."EntityID" AND "Type" = 'Allow'
               AND ((v_rec."NeedRead" AND "CanRead" = FALSE)
                 OR (v_rec."NeedCreate" AND "CanCreate" = FALSE)
                 OR (v_rec."NeedUpdate" AND "CanUpdate" = FALSE));
        END IF;
    END LOOP;

    SELECT STRING_AGG(g."EntityName", ', ')
      INTO v_unmet
      FROM _v014_grants g
     WHERE g."EntityID" IS NOT NULL
       AND NOT EXISTS (
           SELECT 1 FROM "${mjSchema}"."EntityPermission" ep
            WHERE ep."RoleID" = v_runner_role_id AND ep."EntityID" = g."EntityID" AND ep."Type" = 'Allow'
              AND (NOT g."NeedRead"   OR ep."CanRead"   = TRUE)
              AND (NOT g."NeedCreate" OR ep."CanCreate" = TRUE)
              AND (NOT g."NeedUpdate" OR ep."CanUpdate" = TRUE)
       );

    IF v_unmet IS NOT NULL THEN
        RAISE EXCEPTION 'MJ Forms v0.14.x: postcondition failed — "Forms Automation Runner" still lacks its needed grant on: %', v_unmet;
    END IF;
END $$;
