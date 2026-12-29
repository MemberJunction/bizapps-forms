-- =============================================================================
-- BizApps Forms (__mj_bizappsforms) — SaveReturnMode = datestamps_only Stored Procedures
-- =============================================================================
-- No-op on PostgreSQL: V202610171645 changed T-SQL spCreate/spUpdate for
-- FormAutomationRun and FormResponseAnswer to datestamps_only, which was
-- reverted three days later by V202610201910__v0.16.x__Restore_Full_Row_Save_Return.sql
-- because MJ 6.2.x expects full base-view rows from CRUD functions. PostgreSQL
-- retains the full-row returning CRUD functions throughout.
-- =============================================================================

DO $$ BEGIN END $$;
