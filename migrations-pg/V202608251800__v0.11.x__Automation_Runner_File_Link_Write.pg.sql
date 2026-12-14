-- =============================================================================================
-- MJ Forms v0.11.x — let `Forms Automation Runner` attach a response's files to the record it binds
-- =============================================================================================

SET standard_conforming_strings = on;

DO $$
DECLARE
    v_runner_role_id    UUID;
    v_file_link_ent_id  UUID;
BEGIN
    SELECT "ID" INTO v_runner_role_id
      FROM "${mjSchema}"."Role"
     WHERE "Name" = 'Forms Automation Runner';

    SELECT "ID" INTO v_file_link_ent_id
      FROM "${mjSchema}"."Entity"
     WHERE "Name" = 'MJ: File Entity Record Links';

    IF v_runner_role_id IS NULL THEN
        RAISE EXCEPTION 'MJ Forms v0.11.x: role "Forms Automation Runner" not found — the 0.8.x metadata seed has not run on this database.';
    END IF;

    IF v_file_link_ent_id IS NULL THEN
        RAISE EXCEPTION 'MJ Forms v0.11.x: entity "MJ: File Entity Record Links" not found — core MJ metadata is missing or behind; run the core migration first.';
    END IF;

    IF EXISTS (
        SELECT 1 FROM "${mjSchema}"."EntityPermission"
         WHERE "RoleID" = v_runner_role_id AND "EntityID" = v_file_link_ent_id
           AND "ID" <> 'BA109DE8-2DAA-4664-816A-743673002FCC'
    ) AND NOT EXISTS (
        SELECT 1 FROM "${mjSchema}"."EntityPermission"
         WHERE "ID" = 'BA109DE8-2DAA-4664-816A-743673002FCC'
    ) THEN
        UPDATE "${mjSchema}"."EntityPermission"
           SET "ID" = 'BA109DE8-2DAA-4664-816A-743673002FCC'
         WHERE "RoleID" = v_runner_role_id AND "EntityID" = v_file_link_ent_id;
    END IF;

    IF EXISTS (
        SELECT 1 FROM "${mjSchema}"."EntityPermission"
         WHERE "RoleID" = v_runner_role_id AND "EntityID" = v_file_link_ent_id
    ) THEN
        UPDATE "${mjSchema}"."EntityPermission"
           SET "CanRead" = TRUE, "CanCreate" = TRUE, "CanUpdate" = FALSE, "CanDelete" = TRUE
         WHERE "RoleID" = v_runner_role_id AND "EntityID" = v_file_link_ent_id
           AND ("CanRead" = FALSE OR "CanCreate" = FALSE OR "CanUpdate" = TRUE OR "CanDelete" = FALSE);
    ELSE
        INSERT INTO "${mjSchema}"."EntityPermission"
            ("ID", "EntityID", "RoleID", "CanCreate", "CanRead", "CanUpdate", "CanDelete")
        VALUES
            ('BA109DE8-2DAA-4664-816A-743673002FCC', v_file_link_ent_id, v_runner_role_id, TRUE, TRUE, FALSE, TRUE);
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM "${mjSchema}"."EntityPermission"
         WHERE "RoleID" = v_runner_role_id AND "EntityID" = v_file_link_ent_id
           AND "CanRead" = TRUE AND "CanCreate" = TRUE AND "CanDelete" = TRUE
    ) THEN
        RAISE EXCEPTION 'MJ Forms v0.11.x: postcondition failed — "Forms Automation Runner" still cannot attach a response file to a bound record.';
    END IF;

    IF EXISTS (
        SELECT 1 FROM "${mjSchema}"."EntityPermission"
         WHERE "RoleID" = v_runner_role_id AND "EntityID" = v_file_link_ent_id AND "CanUpdate" = TRUE
    ) THEN
        RAISE EXCEPTION 'MJ Forms v0.11.x: postcondition failed — "Forms Automation Runner" holds CanUpdate on "MJ: File Entity Record Links".';
    END IF;

    IF EXISTS (
        SELECT 1 FROM "${mjSchema}"."EntityPermission" p
        JOIN "${mjSchema}"."Entity" e ON e."ID" = p."EntityID"
        WHERE p."RoleID" = v_runner_role_id AND e."Name" = 'MJ: Files' AND p."CanDelete" = TRUE
    ) THEN
        RAISE EXCEPTION 'MJ Forms v0.11.x: postcondition failed — "Forms Automation Runner" holds CanDelete on "MJ: Files".';
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM "${mjSchema}"."EntityPermission"
         WHERE "RoleID" = v_runner_role_id AND "EntityID" = v_file_link_ent_id
           AND "ID" = 'BA109DE8-2DAA-4664-816A-743673002FCC'
    ) THEN
        RAISE EXCEPTION 'MJ Forms v0.11.x: postcondition failed — the grant exists but not under the id metadata/entity-permissions declares (BA109DE8-2DAA-4664-816A-743673002FCC).';
    END IF;
END $$;
