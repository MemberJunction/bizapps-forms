-- =============================================================================================
-- MJ Forms v7.0.x — let `Forms Automation Runner` READ the bizapps-tasks Tasks nobody shares (#401)
-- =============================================================================================
-- PostgreSQL twin of migrations/V202612170300__v7.0.x__Automation_Runner_Task_Read.sql; the
-- reasoning, the filter's three conditions and what happens to each state of the permission row are
-- in that file's header. Same NOT IN rule: no correlated NOT EXISTS, and keep the IS NOT NULL guard.

SET standard_conforming_strings = on;

DO $$
DECLARE
    v_runner_role_id  UUID;
    v_tasks_entity_id UUID;
    v_filter_id       UUID := '33209843-4953-474D-BA23-697A9ADE6832';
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

    -- The filter record: guarded insert, then an absolute update (Forms owns its text).
    IF NOT EXISTS (SELECT 1 FROM "${mjSchema}"."RowLevelSecurityFilter" WHERE "ID" = v_filter_id) THEN
        INSERT INTO "${mjSchema}"."RowLevelSecurityFilter" ("ID", "Name", "Description", "FilterText")
        VALUES (v_filter_id, 'MJ Forms: Automation Runner Unshared Tasks', '', '1 = 0');
    END IF;

    UPDATE "${mjSchema}"."RowLevelSecurityFilter"
       SET "Name"        = 'MJ Forms: Automation Runner Unshared Tasks',
           "Description" = 'Top-level tasks no person created and nobody holds a RecordAccessGrant on. Scopes the Forms Automation Runner''s Read on bizapps-tasks'' Tasks to the followup tasks it creates (bizapps-tasks 7 requires reading the parent task before linking it), and keeps every task a user can see out of reach of the Actions and Agents a form runs as that runner.',
           "FilterText"  = '"CreatedByPersonID" IS NULL AND "ParentID" IS NULL AND "ID" NOT IN (SELECT rag."RecordUUID" FROM "${mjSchema}"."RecordAccessGrant" AS rag WHERE rag."EntityID" = '''
                           || v_tasks_entity_id::TEXT
                           || ''' AND rag."RecordUUID" IS NOT NULL)'
     WHERE "ID" = v_filter_id;

    IF EXISTS (
        SELECT 1 FROM "${mjSchema}"."EntityPermission"
         WHERE "RoleID" = v_runner_role_id AND "EntityID" = v_tasks_entity_id AND "Type" = 'Deny'
    ) THEN
        RAISE NOTICE 'MJ Forms v7.0.x: SKIPPED the "Forms Automation Runner" Read grant on "MJ_BizApps_Tasks: Tasks" — an operator''s Deny row exists for that pair and is left as it is.';
        RETURN;
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM "${mjSchema}"."EntityPermission"
         WHERE "RoleID" = v_runner_role_id AND "EntityID" = v_tasks_entity_id AND "Type" = 'Allow'
    ) THEN
        INSERT INTO "${mjSchema}"."EntityPermission"
            ("ID", "EntityID", "RoleID", "CanCreate", "CanRead", "CanUpdate", "CanDelete", "ReadRLSFilterID")
        VALUES
            ('354FD02B-55B1-455E-8C56-B8EDDACC307F', v_tasks_entity_id, v_runner_role_id, TRUE, TRUE, FALSE, FALSE, v_filter_id);
    ELSE
        UPDATE "${mjSchema}"."EntityPermission"
           SET "CanRead" = TRUE, "ReadRLSFilterID" = v_filter_id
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
