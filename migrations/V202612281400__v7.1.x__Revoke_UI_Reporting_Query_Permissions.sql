-- =============================================================================================
-- MJ Forms v7.1.x — revoke direct UI-role RunQuery access from server-internal reporting queries (#366)
-- =============================================================================================
-- The three reporting queries used by FormReportingEngine (Forms.GetResponseSummary) take only
-- FormID (and optional FormVersionID) and have no per-form predicate. FormReportingEngine runs
-- them under the System user after its own Authorize() and per-form access check.
--
-- V202611050328__v0.16.x__Metadata_Sync.sql seeded QueryPermission rows granting all three queries
-- to Developer, Integration, and UI. Granting UI allowed any signed-in user to call RunQuery
-- directly with an arbitrary FormID and read response statistics and free-text answer values.
--
-- Remove the three UI-role QueryPermission rows while keeping Developer and Integration (a query
-- with NO permission rows is open to every role). Idempotent: safe to re-run.

DELETE FROM [${mjSchema}].[QueryPermission]
WHERE [ID] IN (
    'C8768CAF-4613-46D6-B0F8-0624EE8D5B79',
    '7633BEFC-1941-43A6-84BA-D4F14FB19AF8',
    '94B1BFDB-6521-48D3-A5F1-A786FBCF15C2'
);
