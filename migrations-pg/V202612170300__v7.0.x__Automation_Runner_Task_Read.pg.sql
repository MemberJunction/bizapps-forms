-- =============================================================================================
-- MJ Forms v7.0.x — let `Forms Automation Runner` READ bizapps-tasks' Tasks (#401)
-- =============================================================================================
-- PostgreSQL twin of migrations/V202612170300__v7.0.x__Automation_Runner_Task_Read.sql; the
-- reasoning is in that file's header.

SET standard_conforming_strings = on;

DO $$
DECLARE
    v_runner_role_id  UUID;
    v_tasks_entity_id UUID;
BEGIN
    SELECT "ID" INTO v_runner_role_id
      FROM "${mjSchema}"."Role"
     WHERE "Name" = 'Forms Automation Runner';

    IF v_runner_role_id IS NULL THEN
        RAISE EXCEPTION 'MJ Forms v7.0.x: role "Forms Automation Runner" not found — the 0.8.x metadata seed has not run on this database.';
    END IF;

    SELECT "ID" INTO v_tasks_entity_id
      FROM "${mjSchema}"."Entity"
     WHERE "Name" = 'MJ_BizApps_Tasks: Tasks';

    IF v_tasks_entity_id IS NULL THEN
        RAISE NOTICE 'MJ Forms v7.0.x: SKIPPED the "Forms Automation Runner" Read grant on "MJ_BizApps_Tasks: Tasks" — this database has no such entity (provided by bizapps-tasks).';
        RETURN;
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM "${mjSchema}"."EntityPermission"
         WHERE "RoleID" = v_runner_role_id AND "EntityID" = v_tasks_entity_id AND "Type" = 'Allow'
    ) THEN
        INSERT INTO "${mjSchema}"."EntityPermission"
            ("ID", "EntityID", "RoleID", "CanCreate", "CanRead", "CanUpdate", "CanDelete")
        VALUES
            ('354FD02B-55B1-455E-8C56-B8EDDACC307F', v_tasks_entity_id, v_runner_role_id, TRUE, TRUE, FALSE, FALSE);
    ELSE
        UPDATE "${mjSchema}"."EntityPermission"
           SET "CanRead" = TRUE
         WHERE "RoleID" = v_runner_role_id AND "EntityID" = v_tasks_entity_id AND "Type" = 'Allow'
           AND "CanRead" = FALSE;
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM "${mjSchema}"."EntityPermission"
         WHERE "RoleID" = v_runner_role_id AND "EntityID" = v_tasks_entity_id AND "Type" = 'Allow'
           AND "CanRead" = TRUE
    ) THEN
        RAISE EXCEPTION 'MJ Forms v7.0.x: postcondition failed — "Forms Automation Runner" still lacks Read on "MJ_BizApps_Tasks: Tasks".';
    END IF;
END $$;
