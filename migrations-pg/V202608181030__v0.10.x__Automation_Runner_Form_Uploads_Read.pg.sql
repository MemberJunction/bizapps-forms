-- =============================================================================================
-- MJ Forms v0.10.x — grant `Forms Automation Runner` read on the upload provenance ledger (#49)
-- =============================================================================================

SET standard_conforming_strings = on;

DO $$
DECLARE
    v_runner_role_id       UUID;
    v_form_uploads_ent_id  UUID;
BEGIN
    SELECT "ID" INTO v_runner_role_id
      FROM "${mjSchema}"."Role"
     WHERE "Name" = 'Forms Automation Runner';

    SELECT "ID" INTO v_form_uploads_ent_id
      FROM "${mjSchema}"."Entity"
     WHERE "Name" = 'MJ_BizApps_Forms: Form Uploads';

    IF v_runner_role_id IS NULL THEN
        RAISE EXCEPTION 'MJ Forms v0.10.x: role "Forms Automation Runner" not found — the 0.8.x metadata seed has not run on this database.';
    END IF;

    IF v_form_uploads_ent_id IS NULL THEN
        RAISE EXCEPTION 'MJ Forms v0.10.x: entity "MJ_BizApps_Forms: Form Uploads" not found — the 0.8.x upload provenance migration has not run on this database.';
    END IF;

    IF EXISTS (
        SELECT 1 FROM "${mjSchema}"."EntityPermission"
         WHERE "RoleID" = v_runner_role_id AND "EntityID" = v_form_uploads_ent_id
    ) THEN
        UPDATE "${mjSchema}"."EntityPermission"
           SET "CanRead" = TRUE, "CanCreate" = FALSE
         WHERE "RoleID" = v_runner_role_id AND "EntityID" = v_form_uploads_ent_id
           AND ("CanRead" = FALSE OR "CanCreate" = TRUE);
    ELSE
        INSERT INTO "${mjSchema}"."EntityPermission"
            ("ID", "EntityID", "RoleID", "CanCreate", "CanRead", "CanUpdate", "CanDelete")
        VALUES
            ('7A49C1D4-8E02-4F5B-9C63-D18B52E7A930', v_form_uploads_ent_id, v_runner_role_id, FALSE, TRUE, FALSE, FALSE);
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM "${mjSchema}"."EntityPermission"
         WHERE "RoleID" = v_runner_role_id AND "EntityID" = v_form_uploads_ent_id AND "CanRead" = TRUE
    ) THEN
        RAISE EXCEPTION 'MJ Forms v0.10.x: postcondition failed — "Forms Automation Runner" still cannot read "MJ_BizApps_Forms: Form Uploads".';
    END IF;

    IF EXISTS (
        SELECT 1 FROM "${mjSchema}"."EntityPermission"
         WHERE "RoleID" = v_runner_role_id AND "EntityID" = v_form_uploads_ent_id AND "CanCreate" = TRUE
    ) THEN
        RAISE EXCEPTION 'MJ Forms v0.10.x: postcondition failed — "Forms Automation Runner" holds CanCreate on "MJ_BizApps_Forms: Form Uploads"; a runner that can write the ledger can vouch for arbitrary files (DG-12a).';
    END IF;
END $$;
