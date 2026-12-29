-- =============================================================================================
-- MJ Forms v0.11.x — let `Forms Automation Runner` record the AI prompt runs it performs
-- =============================================================================================

SET standard_conforming_strings = on;

DO $$
DECLARE
    v_runner_role_id     UUID;
    v_prompt_run_ent_id  UUID;
BEGIN
    SELECT "ID" INTO v_runner_role_id
      FROM "${mjSchema}"."Role"
     WHERE "Name" = 'Forms Automation Runner';

    SELECT "ID" INTO v_prompt_run_ent_id
      FROM "${mjSchema}"."Entity"
     WHERE "Name" = 'MJ: AI Prompt Runs';

    IF v_runner_role_id IS NULL THEN
        RAISE EXCEPTION 'MJ Forms v0.11.x: role "Forms Automation Runner" not found — the 0.8.x metadata seed has not run on this database.';
    END IF;

    IF v_prompt_run_ent_id IS NULL THEN
        RAISE EXCEPTION 'MJ Forms v0.11.x: entity "MJ: AI Prompt Runs" not found — core MJ metadata is missing or behind; run the core migration first.';
    END IF;

    IF EXISTS (
        SELECT 1 FROM "${mjSchema}"."EntityPermission"
         WHERE "RoleID" = v_runner_role_id AND "EntityID" = v_prompt_run_ent_id
    ) THEN
        UPDATE "${mjSchema}"."EntityPermission"
           SET "CanRead" = TRUE, "CanCreate" = TRUE, "CanUpdate" = TRUE, "CanDelete" = FALSE
         WHERE "RoleID" = v_runner_role_id AND "EntityID" = v_prompt_run_ent_id
           AND ("CanRead" = FALSE OR "CanCreate" = FALSE OR "CanUpdate" = FALSE OR "CanDelete" = TRUE);
    ELSE
        INSERT INTO "${mjSchema}"."EntityPermission"
            ("ID", "EntityID", "RoleID", "CanCreate", "CanRead", "CanUpdate", "CanDelete")
        VALUES
            ('4B1E7C93-2A85-4D67-B0F4-9E3C5A2D8176', v_prompt_run_ent_id, v_runner_role_id, TRUE, TRUE, TRUE, FALSE);
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM "${mjSchema}"."EntityPermission"
         WHERE "RoleID" = v_runner_role_id AND "EntityID" = v_prompt_run_ent_id
           AND "CanRead" = TRUE AND "CanCreate" = TRUE AND "CanUpdate" = TRUE
    ) THEN
        RAISE EXCEPTION 'MJ Forms v0.11.x: postcondition failed — "Forms Automation Runner" still cannot record AI prompt runs.';
    END IF;

    IF EXISTS (
        SELECT 1 FROM "${mjSchema}"."EntityPermission"
         WHERE "RoleID" = v_runner_role_id AND "EntityID" = v_prompt_run_ent_id AND "CanDelete" = TRUE
    ) THEN
        RAISE EXCEPTION 'MJ Forms v0.11.x: postcondition failed — "Forms Automation Runner" holds CanDelete on "MJ: AI Prompt Runs"; a runner that can delete prompt-run rows can erase the record of its own executions.';
    END IF;
END $$;
