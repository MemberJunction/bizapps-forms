-- =============================================================================================
-- MJ Forms v0.11.x — let `Forms Automation Runner` write the action execution log it generates
-- =============================================================================================

SET standard_conforming_strings = on;

DO $$
DECLARE
    v_runner_role_id       UUID;
    v_exec_log_ent_id      UUID;
BEGIN
    SELECT "ID" INTO v_runner_role_id
      FROM "${mjSchema}"."Role"
     WHERE "Name" = 'Forms Automation Runner';

    SELECT "ID" INTO v_exec_log_ent_id
      FROM "${mjSchema}"."Entity"
     WHERE "Name" = 'MJ: Action Execution Logs';

    IF v_runner_role_id IS NULL THEN
        RAISE EXCEPTION 'MJ Forms v0.11.x: role "Forms Automation Runner" not found — the 0.8.x metadata seed has not run on this database.';
    END IF;

    IF v_exec_log_ent_id IS NULL THEN
        RAISE EXCEPTION 'MJ Forms v0.11.x: entity "MJ: Action Execution Logs" not found — core MJ metadata is missing or behind; run the core migration first.';
    END IF;

    IF EXISTS (
        SELECT 1 FROM "${mjSchema}"."EntityPermission"
         WHERE "RoleID" = v_runner_role_id AND "EntityID" = v_exec_log_ent_id
    ) THEN
        UPDATE "${mjSchema}"."EntityPermission"
           SET "CanRead" = TRUE, "CanCreate" = TRUE, "CanUpdate" = TRUE, "CanDelete" = FALSE
         WHERE "RoleID" = v_runner_role_id AND "EntityID" = v_exec_log_ent_id
           AND ("CanRead" = FALSE OR "CanCreate" = FALSE OR "CanUpdate" = FALSE OR "CanDelete" = TRUE);
    ELSE
        INSERT INTO "${mjSchema}"."EntityPermission"
            ("ID", "EntityID", "RoleID", "CanCreate", "CanRead", "CanUpdate", "CanDelete")
        VALUES
            ('5BC1949A-60F7-4788-A87D-A2FA2C073E69', v_exec_log_ent_id, v_runner_role_id, TRUE, TRUE, TRUE, FALSE);
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM "${mjSchema}"."EntityPermission"
         WHERE "RoleID" = v_runner_role_id AND "EntityID" = v_exec_log_ent_id
           AND "CanRead" = TRUE AND "CanCreate" = TRUE AND "CanUpdate" = TRUE
    ) THEN
        RAISE EXCEPTION 'MJ Forms v0.11.x: postcondition failed — "Forms Automation Runner" still cannot record action executions.';
    END IF;

    IF EXISTS (
        SELECT 1 FROM "${mjSchema}"."EntityPermission"
         WHERE "RoleID" = v_runner_role_id AND "EntityID" = v_exec_log_ent_id AND "CanDelete" = TRUE
    ) THEN
        RAISE EXCEPTION 'MJ Forms v0.11.x: postcondition failed — "Forms Automation Runner" holds CanDelete on "MJ: Action Execution Logs"; a runner that can delete execution-log rows can erase the record of its own executions.';
    END IF;
END $$;
