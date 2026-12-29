-- =============================================================================================
-- MJ Forms v7.1.x — Consolidated Release Metadata Sync (PostgreSQL, MJ 6.3 line)
-- =============================================================================================
-- This release's seed writes nothing, on purpose. The SQL Server twin's header gives the full
-- reasoning: the only metadata record edited since v7.0.0 (the Forms Automation Runner's Tasks
-- permission, 354FD02B) already ships in V202612170300__v7.0.x__Automation_Runner_Task_Read,
-- and a generated update of that row would overwrite an operator's Deny with Allow.
-- =============================================================================================
DO $$
BEGIN
    RAISE NOTICE 'MJ Forms v7.1.x Metadata_Sync: no metadata records to write (see header).';
END $$;
