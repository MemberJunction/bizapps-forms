-- =============================================================================================
-- MJ Forms v0.11.x — let `Forms Automation Runner` read and write the People it is asked to upsert
-- =============================================================================================

SET standard_conforming_strings = on;

DO $$
DECLARE
    v_runner_role_id  UUID;
    v_person_ent_id   UUID;
BEGIN
    SELECT "ID" INTO v_runner_role_id
      FROM "${mjSchema}"."Role"
     WHERE "Name" = 'Forms Automation Runner';

    SELECT "ID" INTO v_person_ent_id
      FROM "${mjSchema}"."Entity"
     WHERE "Name" = 'MJ_BizApps_Common: People';

    IF v_runner_role_id IS NULL THEN
        RAISE EXCEPTION 'MJ Forms v0.11.x: role "Forms Automation Runner" not found — the 0.8.x metadata seed has not run on this database.';
    END IF;

    IF v_person_ent_id IS NULL THEN
        RAISE EXCEPTION 'MJ Forms v0.11.x: entity "MJ_BizApps_Common: People" not found — bizapps-common is not installed, but Forms declares it as a hard dependency.';
    END IF;

    IF EXISTS (
        SELECT 1 FROM "${mjSchema}"."EntityPermission"
         WHERE "RoleID" = v_runner_role_id AND "EntityID" = v_person_ent_id
    ) THEN
        UPDATE "${mjSchema}"."EntityPermission"
           SET "CanRead" = TRUE, "CanCreate" = TRUE, "CanUpdate" = TRUE, "CanDelete" = FALSE
         WHERE "RoleID" = v_runner_role_id AND "EntityID" = v_person_ent_id
           AND ("CanRead" = FALSE OR "CanCreate" = FALSE OR "CanUpdate" = FALSE OR "CanDelete" = TRUE);
    ELSE
        INSERT INTO "${mjSchema}"."EntityPermission"
            ("ID", "EntityID", "RoleID", "CanCreate", "CanRead", "CanUpdate", "CanDelete")
        VALUES
            ('2F22F165-073D-45BB-AD26-6534BA222E59', v_person_ent_id, v_runner_role_id, TRUE, TRUE, TRUE, FALSE);
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM "${mjSchema}"."EntityPermission"
         WHERE "RoleID" = v_runner_role_id AND "EntityID" = v_person_ent_id
           AND "CanRead" = TRUE AND "CanCreate" = TRUE AND "CanUpdate" = TRUE
    ) THEN
        RAISE EXCEPTION 'MJ Forms v0.11.x: postcondition failed — "Forms Automation Runner" still cannot match or create a respondent Person.';
    END IF;

    IF EXISTS (
        SELECT 1 FROM "${mjSchema}"."EntityPermission"
         WHERE "RoleID" = v_runner_role_id AND "EntityID" = v_person_ent_id AND "CanDelete" = TRUE
    ) THEN
        RAISE EXCEPTION 'MJ Forms v0.11.x: postcondition failed — "Forms Automation Runner" holds CanDelete on "MJ_BizApps_Common: People"; an anonymous submission must never be able to destroy a subject record.';
    END IF;
END $$;
