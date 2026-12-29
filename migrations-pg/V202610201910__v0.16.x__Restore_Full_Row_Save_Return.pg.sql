-- =============================================================================================
-- MJ Forms v0.16.x — restore the full-row return of the four save procedures (#315)
-- =============================================================================================
-- No-op on PostgreSQL: V202610171645 was a no-op on PostgreSQL, so the PG CRUD
-- functions for FormAutomationRun (updated with FormAutomationEventID in V202610172100)
-- and FormResponseAnswer already return full base-view rows.
-- =============================================================================================

DO $$ BEGIN END $$;
