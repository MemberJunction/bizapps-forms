-- =============================================================================================
-- MJ Forms v7.0.x — let `Forms Automation Runner` READ the bizapps-tasks Tasks nobody shares (#401)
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
-- bizapps-tasks 1.4.3 (#239). It is needed now.
--
-- WHY A FILTER, AND WHY THIS ONE. An unfiltered Read would let the runner read every task on the
-- host, and the runner's grants are a ceiling a form author can borrow: `SaveAutomation` accepts any
-- Action or Agent, and dispatch runs it AS THIS RUNNER on every submission (service-principal.ts
-- calls the runner's grants "precisely the ceiling" of what a form may do). So the read is limited
-- to tasks nobody has been given access to:
--   * `CreatedByPersonID IS NULL` — no person created it. This runner has no Person, so its own
--     tasks qualify; a task a person created does not.
--   * no RecordAccessGrant row on it — the grant table is how bizapps-tasks shares a task (its
--     `Tasks: Visible Tasks` filter reads exactly that table).
--   * `ParentID IS NULL` — no parent task. `Tasks: Visible Tasks` also admits a task whose ANCESTOR
--     carries a grant (RecordHierarchyClosure, Containment, Depth > 0), and bizapps-tasks maintains
--     that closure on `Task.ParentID` alone. So a subtask of a shared task is visible to users with
--     no grant of its own; requiring no parent shuts that out without depending on the closure
--     table being current. Measured: without this condition the runner read such a subtask.
-- A followup task has none of the three, so the runner can read the task it just created and none
-- a user can see. It can still read OTHER apps' tasks that also have neither (an unassigned task a service
-- created); that is the remaining cost, accepted over an unfiltered read (decided on #402).
-- `Tasks: Visible Tasks` itself is no use here: it admits only tasks granted to the caller, so the
-- runner could not see its own followup task through it (measured: refused exactly as with no Read).
--
-- ⚠️ NOT IN, NOT NOT EXISTS. Inside a correlated `NOT EXISTS (… WHERE rag.RecordUUID = [ID])` the
-- bare [ID] binds to the GRANT row's own ID, not the task's, and the filter admits every task. NOT IN
-- needs its `RecordUUID IS NOT NULL` guard: one NULL in the list makes NOT IN match nothing, which
-- fails closed but breaks the followup task again.
--
-- The Tasks entity id is read here, not typed: bizapps-tasks ships it as a literal (B348FFA2-…), so
-- the two agree on every host, but this keeps the filter right even where they do not.
--
-- Same shape as V202609251200 (see its header for each rule): role and entity matched by NAME; an
-- absent bizapps-tasks is SKIPPED with a PRINT, not an error; the insert uses the metadata record's
-- id (354FD02B-…, shipped by V202609251200) so a regenerated seed reproduces this row; the
-- postcondition checks this pair only.
--
-- WHAT THE GRANT STEP DOES TO EACH STATE OF THE RUNNER'S TASKS PERMISSION:
--   * an Allow row without Read (every v7.0.0 host) -> Read, with this filter. Nothing else changes.
--   * an Allow row that already has Read            -> untouched. A Read there is an operator's
--                                                      grant; narrowing it is not a migration's call.
--   * a Deny row                                    -> untouched, and the grant is skipped with a
--                                                      PRINT. The operator refused it; the boot
--                                                      readiness report names the missing Read.
--                                                      (Before this, the insert below ran here and
--                                                      failed on the primary key, halting the chain.)
--   * no row at all                                 -> inserted with Create AND the filtered Read.
--                                                      An operator who deleted the row on purpose
--                                                      gets Create back too: Create is what the
--                                                      followup action has needed since 0.13.

-- The filter record: guarded INSERT, then an absolute UPDATE, because Forms owns this row's text and
-- a re-run should restore it (the V202608131600 pattern). Written only when bizapps-tasks is present,
-- because the text names that app's entity.
DECLARE @TasksEntityID UNIQUEIDENTIFIER = (
    SELECT ID FROM [${mjSchema}].[Entity] WHERE Name = N'MJ_BizApps_Tasks: Tasks');

IF @TasksEntityID IS NOT NULL
BEGIN
    IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[RowLevelSecurityFilter] WHERE ID = '33209843-4953-474D-BA23-697A9ADE6832')
        INSERT INTO [${mjSchema}].[RowLevelSecurityFilter] (ID, Name, Description, FilterText)
        VALUES ('33209843-4953-474D-BA23-697A9ADE6832', N'MJ Forms: Automation Runner Unshared Tasks', N'', N'1 = 0');

    UPDATE [${mjSchema}].[RowLevelSecurityFilter]
    SET Name        = N'MJ Forms: Automation Runner Unshared Tasks',
        Description = N'Top-level tasks no person created and nobody holds a RecordAccessGrant on. Scopes the Forms Automation Runner''s Read on bizapps-tasks'' Tasks to the followup tasks it creates (bizapps-tasks 7 requires reading the parent task before linking it), and keeps every task a user can see out of reach of the Actions and Agents a form runs as that runner.',
        FilterText  = N'[CreatedByPersonID] IS NULL AND [ParentID] IS NULL AND [ID] NOT IN (SELECT [rag].[RecordUUID] FROM [${mjSchema}].[RecordAccessGrant] AS [rag] WHERE [rag].[EntityID] = '''
                      + CAST(@TasksEntityID AS NVARCHAR(36))
                      + N''' AND [rag].[RecordUUID] IS NOT NULL)'
    WHERE ID = '33209843-4953-474D-BA23-697A9ADE6832';
END
GO

DECLARE @RunnerRoleID UNIQUEIDENTIFIER = (
    SELECT ID FROM [${mjSchema}].[Role] WHERE Name = N'Forms Automation Runner');
DECLARE @TasksEntityID UNIQUEIDENTIFIER = (
    SELECT ID FROM [${mjSchema}].[Entity] WHERE Name = N'MJ_BizApps_Tasks: Tasks');
DECLARE @FilterID UNIQUEIDENTIFIER = '33209843-4953-474D-BA23-697A9ADE6832';

IF @RunnerRoleID IS NULL
    THROW 51240, 'MJ Forms v7.0.x: role "Forms Automation Runner" not found — the 0.8.x metadata seed has not run on this database.', 1;

IF @TasksEntityID IS NULL
BEGIN
    PRINT N'MJ Forms v7.0.x: SKIPPED the "Forms Automation Runner" Read grant on "MJ_BizApps_Tasks: Tasks" — ' +
          N'this database has no such entity (provided by bizapps-tasks). If that app is installed later, ' +
          N'Forms'' boot-time automation readiness report will name this missing grant until it is applied.';
END
ELSE IF EXISTS (
    SELECT 1 FROM [${mjSchema}].[EntityPermission]
    WHERE RoleID = @RunnerRoleID AND EntityID = @TasksEntityID AND Type = N'Deny')
BEGIN
    PRINT N'MJ Forms v7.0.x: SKIPPED the "Forms Automation Runner" Read grant on "MJ_BizApps_Tasks: Tasks" — ' +
          N'an operator''s Deny row exists for that pair and is left as it is. Forms: Create Followup Task ' +
          N'cannot link its task until the runner can read it; the boot readiness report names the missing Read.';
END
ELSE IF NOT EXISTS (
    SELECT 1 FROM [${mjSchema}].[EntityPermission]
    WHERE RoleID = @RunnerRoleID AND EntityID = @TasksEntityID AND Type = N'Allow')
BEGIN
    INSERT INTO [${mjSchema}].[EntityPermission]
        (ID, EntityID, RoleID, CanCreate, CanRead, CanUpdate, CanDelete, ReadRLSFilterID)
    VALUES
        ('354FD02B-55B1-455E-8C56-B8EDDACC307F', @TasksEntityID, @RunnerRoleID, 1, 1, 0, 0, @FilterID);
END
ELSE
BEGIN
    UPDATE [${mjSchema}].[EntityPermission]
    SET CanRead = 1, ReadRLSFilterID = @FilterID
    WHERE RoleID = @RunnerRoleID AND EntityID = @TasksEntityID AND Type = N'Allow' AND CanRead = 0;
END

-- Postcondition, for this pair only. A Deny row is the one state allowed to end without Read.
IF @TasksEntityID IS NOT NULL
   AND NOT EXISTS (
        SELECT 1 FROM [${mjSchema}].[EntityPermission]
        WHERE RoleID = @RunnerRoleID AND EntityID = @TasksEntityID AND Type = N'Deny')
   AND NOT EXISTS (
        SELECT 1 FROM [${mjSchema}].[EntityPermission]
        WHERE RoleID = @RunnerRoleID AND EntityID = @TasksEntityID AND Type = N'Allow' AND CanRead = 1)
    THROW 51241, 'MJ Forms v7.0.x: postcondition failed — "Forms Automation Runner" still lacks Read on "MJ_BizApps_Tasks: Tasks".', 1;
