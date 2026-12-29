-- =============================================================================================
-- MJ Forms v0.11.x — grant `Forms Automation Runner` update on Form Response Answers
-- =============================================================================================

SET standard_conforming_strings = on;

DO $$
DECLARE
    v_runner_role_id  UUID;
    v_answers_ent_id  UUID;
BEGIN
    SELECT "ID" INTO v_runner_role_id
      FROM "${mjSchema}"."Role"
     WHERE "Name" = 'Forms Automation Runner';

    SELECT "ID" INTO v_answers_ent_id
      FROM "${mjSchema}"."Entity"
     WHERE "Name" = 'MJ_BizApps_Forms: Form Response Answers';

    IF v_runner_role_id IS NULL THEN
        RAISE EXCEPTION 'MJ Forms v0.11.x: role "Forms Automation Runner" not found — the 0.8.x metadata seed has not run on this database.';
    END IF;

    IF v_answers_ent_id IS NULL THEN
        RAISE EXCEPTION 'MJ Forms v0.11.x: entity "MJ_BizApps_Forms: Form Response Answers" not found — the baseline schema migration has not run on this database.';
    END IF;

    IF EXISTS (
        SELECT 1 FROM "${mjSchema}"."EntityPermission"
         WHERE "RoleID" = v_runner_role_id AND "EntityID" = v_answers_ent_id
    ) THEN
        UPDATE "${mjSchema}"."EntityPermission"
           SET "CanRead" = TRUE, "CanUpdate" = TRUE, "CanCreate" = FALSE, "CanDelete" = FALSE
         WHERE "RoleID" = v_runner_role_id AND "EntityID" = v_answers_ent_id
           AND ("CanRead" = FALSE OR "CanUpdate" = FALSE OR "CanCreate" = TRUE OR "CanDelete" = TRUE);
    ELSE
        INSERT INTO "${mjSchema}"."EntityPermission"
            ("ID", "EntityID", "RoleID", "CanCreate", "CanRead", "CanUpdate", "CanDelete")
        VALUES
            ('3E2FAFDD-5A3E-4FAA-93E2-DFA006F226CF', v_answers_ent_id, v_runner_role_id, FALSE, TRUE, TRUE, FALSE);
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM "${mjSchema}"."EntityPermission"
         WHERE "RoleID" = v_runner_role_id AND "EntityID" = v_answers_ent_id AND "CanUpdate" = TRUE AND "CanRead" = TRUE
    ) THEN
        RAISE EXCEPTION 'MJ Forms v0.11.x: postcondition failed — "Forms Automation Runner" still cannot read+update "MJ_BizApps_Forms: Form Response Answers"; AI scores will continue to be discarded.';
    END IF;

    IF EXISTS (
        SELECT 1 FROM "${mjSchema}"."EntityPermission"
         WHERE "RoleID" = v_runner_role_id AND "EntityID" = v_answers_ent_id AND "CanCreate" = TRUE
    ) THEN
        RAISE EXCEPTION 'MJ Forms v0.11.x: postcondition failed — "Forms Automation Runner" holds CanCreate on "MJ_BizApps_Forms: Form Response Answers"; a runner that can create answers can fabricate a response.';
    END IF;

    IF EXISTS (
        SELECT 1 FROM "${mjSchema}"."EntityPermission"
         WHERE "RoleID" = v_runner_role_id AND "EntityID" = v_answers_ent_id AND "CanDelete" = TRUE
    ) THEN
        RAISE EXCEPTION 'MJ Forms v0.11.x: postcondition failed — "Forms Automation Runner" holds CanDelete on "MJ_BizApps_Forms: Form Response Answers"; a runner that can delete answers can erase a submission.';
    END IF;
END $$;
