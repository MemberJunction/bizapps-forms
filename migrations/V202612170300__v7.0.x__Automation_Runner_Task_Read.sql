-- =============================================================================================
-- MJ Forms v7.0.x — let `Forms Automation Runner` READ bizapps-tasks' Tasks (#401)
-- =============================================================================================
-- WHAT WAS WRONG. On bizapps-tasks 7.0 every on-submit `Forms: Create Followup Task` failed half
-- way: the task was written, and its link to the form response was refused:
--
--     Task <id> created but failed to link it to the response: Cannot create this record: parent
--     task access could not be verified (User forms-automation@localhost.invalid does not have read
--     permissions on MJ_BizApps_Tasks: Tasks).
--
-- bizapps-tasks 7.0 (its #271, `TaskAccessGuard.CheckTaskChildAccess`) lets a principal create a
-- task-scoped child row — a Task Link, and the task server's own 'Created' Task Activity — only when
-- a RunView over `MJ_BizApps_Tasks: Tasks` AS THAT PRINCIPAL returns the parent task.
-- V202609251200 granted this runner Create ONLY on Tasks, because Read was measured as unneeded on
-- bizapps-tasks 1.4.3 (#239). It is needed now. Measured on an MJ 6.3.0-edge.4 host with Forms,
-- bizapps-tasks and bizapps-common v7: with this grant the link is written; without it, refused.
--
-- WHY UNFILTERED. bizapps-tasks ships `Tasks: Visible Tasks`, which admits a task through a
-- RecordAccessGrant to one of the caller's principals. A followup task has no assignee and no
-- grant, and this runner has no Person, so through that filter the runner cannot see the task it
-- just created — measured, it is refused exactly as with no Read at all. The runner is a
-- server-only principal that nobody signs in as; every row it reads is one Forms' own actions ask
-- for. No Update and no Delete.
--
-- Same shape as V202609251200 (see its header for each rule): role matched by NAME; an absent
-- bizapps-tasks is SKIPPED with a PRINT, not an error; WIDEN-ONLY on existing ALLOW rows (raise
-- Read, lower nothing; a Deny row is the operator's and is never touched); insert under the
-- metadata record's id when no Allow row exists; assert the postcondition for this pair only.
-- The record is `metadata/entity-permissions/.entity-permissions.json` id 354FD02B-…, already
-- shipped by V202609251200, so a regenerated seed reproduces this row instead of a duplicate.

DECLARE @RunnerRoleID UNIQUEIDENTIFIER = (
    SELECT ID FROM [${mjSchema}].[Role] WHERE Name = N'Forms Automation Runner');
DECLARE @TasksEntityID UNIQUEIDENTIFIER = (
    SELECT ID FROM [${mjSchema}].[Entity] WHERE Name = N'MJ_BizApps_Tasks: Tasks');

IF @RunnerRoleID IS NULL
    THROW 51240, 'MJ Forms v7.0.x: role "Forms Automation Runner" not found — the 0.8.x metadata seed has not run on this database.', 1;

IF @TasksEntityID IS NULL
BEGIN
    PRINT N'MJ Forms v7.0.x: SKIPPED the "Forms Automation Runner" Read grant on "MJ_BizApps_Tasks: Tasks" — ' +
          N'this database has no such entity (provided by bizapps-tasks). If that app is installed later, ' +
          N'Forms'' boot-time automation readiness report will name this missing grant until it is applied.';
END
ELSE IF NOT EXISTS (
    SELECT 1 FROM [${mjSchema}].[EntityPermission]
    WHERE RoleID = @RunnerRoleID AND EntityID = @TasksEntityID AND Type = N'Allow')
BEGIN
    INSERT INTO [${mjSchema}].[EntityPermission]
        (ID, EntityID, RoleID, CanCreate, CanRead, CanUpdate, CanDelete)
    VALUES
        ('354FD02B-55B1-455E-8C56-B8EDDACC307F', @TasksEntityID, @RunnerRoleID, 1, 1, 0, 0);
END
ELSE
BEGIN
    UPDATE [${mjSchema}].[EntityPermission]
    SET CanRead = 1
    WHERE RoleID = @RunnerRoleID AND EntityID = @TasksEntityID AND Type = N'Allow' AND CanRead = 0;
END

IF @TasksEntityID IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM [${mjSchema}].[EntityPermission]
    WHERE RoleID = @RunnerRoleID AND EntityID = @TasksEntityID AND Type = N'Allow' AND CanRead = 1)
    THROW 51241, 'MJ Forms v7.0.x: postcondition failed — "Forms Automation Runner" still lacks Read on "MJ_BizApps_Tasks: Tasks".', 1;
