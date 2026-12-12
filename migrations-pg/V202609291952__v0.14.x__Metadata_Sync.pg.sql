SET standard_conforming_strings = on;


-- ===================== Data (INSERT/UPDATE/DELETE) =====================

-- MJ Forms v0.14.x — the consolidated release metadata seed.
--
-- ONE seed per release (#105). v0.13.x shipped V202609262310; that file is append-only history now
-- and is untouched here. This is a DELTA beside it, and it folds in no retired per-PR seed — there
-- were none outstanding. `npm run check:seed-cadence` asked for it: one record file moved since
-- v0.13.1, metadata/entity-permissions/.entity-permissions.json, which gained the three
-- `Forms Automation Runner` grants of #269 (metadata/users/README.md also moved; it is prose, not a
-- record, and the check does not count it).
--
-- WHY THIS FILE CARRIES NONE OF THOSE THREE. They already ship, under the SAME ids, in the feature
-- migration V202609280149__v0.14.x__Automation_Runner_Indirect_Write_Grants.sql, which has to carry
-- them itself: it skips a grant with a PRINT when its sibling entity is absent, and widens an
-- existing row without lowering anything an operator granted — neither of which a push can express.
-- The push against a database that ran that migration reported
--   metadata/entity-permissions — 27 records, no changes
-- which is the proof that the migration writes exactly what metadata/ declares. Coverage agrees:
-- `npm run check:release-seed` finds all three ids in shipped SQL. So the delta a push owes for this
-- release is empty, and this file is that delta, generated rather than asserted.
--
-- GENERATED AGAINST THE SHIPPED CHAIN AT HEAD. MJ_Forms_SeedGen_v0140 is the v0.12.0 generation
-- baseline (/var/opt/mssql/data/seedgen_v0120.bak: migrations-only, zero business rows) migrated to
-- what a host installing today holds: core __mj at MJ 6.1.4's frontier 202609191819, bizapps-common
-- at v5.47.0 (202609282100), bizapps-tasks at v1.6.1 (202609202350), Forms at head 202609280149.
-- No unreleased seed had to be held back — v0.13.1 released every seed in the tree.
-- Pushed with the PINNED CLI (@memberjunction/cli 6.1.4, installed disposably), not the workspace
-- `mj`, which links MJ source.
--
-- WHY THE spUpdateUserView IS HERE, and why it is the only statement. It writes the All Forms view
-- back with the values it already has; all four earlier seeds carry exactly one for the same reason,
-- and it is a generator artifact rather than a change. It is kept rather than hand-deleted because
-- editing generated output by hand is how a seed stops matching what a push produces. The push also
-- reported one template and one application as "updated": those wrote no SQL — they were
-- `lastModified`/`checksum` writebacks into metadata/ sync blocks, which ship nowhere.
--
-- THE SUBSTITUTION. The one core SP call was written as __mj_bizappsforms and is rewritten to
-- "${mjSchema}". There is no non-EXEC site: nothing below is prose that names a schema.


-- Save MJ: User Views (core SP call only)
DO $mj$
DECLARE
  p_UserID_c9c04ad15183 UUID;
  p_EntityID_c9c04ad15183 UUID;
  p_Name_c9c04ad15183 VARCHAR(100);
  p_Description_c9c04ad15183 TEXT;
  p_CategoryID_c9c04ad15183 UUID;
  p_IsShared_c9c04ad15183 BOOLEAN;
  p_IsDefault_c9c04ad15183 BOOLEAN;
  p_GridState_c9c04ad15183 TEXT;
  p_FilterState_c9c04ad15183 TEXT;
  p_CustomFilterState_c9c04ad15183 BOOLEAN;
  p_SmartFilterEnabled_c9c04ad15183 BOOLEAN;
  p_SmartFilterPrompt_c9c04ad15183 TEXT;
  p_SmartFilterWhereClause_c9c04ad15183 TEXT;
  p_SmartFilterExplanation_c9c04ad15183 TEXT;
  p_WhereClause_c9c04ad15183 TEXT;
  p_CustomWhereClause_c9c04ad15183 BOOLEAN;
  p_SortState_c9c04ad15183 TEXT;
  p_Thumbnail_c9c04ad15183 TEXT;
  p_CardState_c9c04ad15183 TEXT;
  p_DisplayState_c9c04ad15183 TEXT;
  p_ViewTypeID_c9c04ad15183 UUID;
  p_ID_c9c04ad15183 UUID;
BEGIN
  p_UserID_c9c04ad15183 := 'ECAFCCEC-6A37-EF11-86D4-000D3A4E707E';
  p_EntityID_c9c04ad15183 := 'C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8';
  p_Name_c9c04ad15183 := 'All Forms';
  p_Description_c9c04ad15183 := '';
  p_IsShared_c9c04ad15183 := TRUE;
  p_IsDefault_c9c04ad15183 := FALSE;
  p_GridState_c9c04ad15183 := '{}';
  p_FilterState_c9c04ad15183 := '{"logic":"and","filters":[]}';
  p_CustomFilterState_c9c04ad15183 := FALSE;
  p_SmartFilterEnabled_c9c04ad15183 := FALSE;
  p_WhereClause_c9c04ad15183 := '';
  p_CustomWhereClause_c9c04ad15183 := FALSE;
  p_ID_c9c04ad15183 := '7F0D0001-A1B2-4C3D-8E4F-000000000001';
  IF EXISTS (
    SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
     WHERE n.nspname = '${mjSchema}' AND p.proname = 'spUpdateUserView'
       AND p.pronargs = 1 AND p.proargtypes[0] = 'jsonb'::regtype
  ) THEN
    PERFORM "${mjSchema}"."spUpdateUserView"(p_data := jsonb_build_object(
    'UserID', p_UserID_c9c04ad15183,
    'EntityID', p_EntityID_c9c04ad15183,
    'Name', p_Name_c9c04ad15183,
    'Description', p_Description_c9c04ad15183,
    'CategoryID', p_CategoryID_c9c04ad15183,
    'IsShared', p_IsShared_c9c04ad15183,
    'IsDefault', p_IsDefault_c9c04ad15183,
    'GridState', p_GridState_c9c04ad15183,
    'FilterState', p_FilterState_c9c04ad15183,
    'CustomFilterState', p_CustomFilterState_c9c04ad15183,
    'SmartFilterEnabled', p_SmartFilterEnabled_c9c04ad15183,
    'SmartFilterPrompt', p_SmartFilterPrompt_c9c04ad15183,
    'SmartFilterWhereClause', p_SmartFilterWhereClause_c9c04ad15183,
    'SmartFilterExplanation', p_SmartFilterExplanation_c9c04ad15183,
    'WhereClause', p_WhereClause_c9c04ad15183,
    'CustomWhereClause', p_CustomWhereClause_c9c04ad15183,
    'SortState', p_SortState_c9c04ad15183,
    'Thumbnail', p_Thumbnail_c9c04ad15183,
    'CardState', p_CardState_c9c04ad15183,
    'DisplayState', p_DisplayState_c9c04ad15183,
    'ViewTypeID', p_ViewTypeID_c9c04ad15183,
    'ID', p_ID_c9c04ad15183
  ));
  ELSE
    PERFORM "${mjSchema}"."spUpdateUserView"(p_UserID := p_UserID_c9c04ad15183, p_EntityID := p_EntityID_c9c04ad15183, p_Name := p_Name_c9c04ad15183, p_Description := p_Description_c9c04ad15183, p_CategoryID := p_CategoryID_c9c04ad15183, p_CategoryID_Clear := TRUE, p_IsShared := p_IsShared_c9c04ad15183, p_IsDefault := p_IsDefault_c9c04ad15183, p_GridState := p_GridState_c9c04ad15183, p_FilterState := p_FilterState_c9c04ad15183, p_CustomFilterState := p_CustomFilterState_c9c04ad15183, p_SmartFilterEnabled := p_SmartFilterEnabled_c9c04ad15183, p_SmartFilterPrompt := p_SmartFilterPrompt_c9c04ad15183, p_SmartFilterPrompt_Clear := TRUE, p_SmartFilterWhereClause := p_SmartFilterWhereClause_c9c04ad15183, p_SmartFilterWhereClause_Clear := TRUE, p_SmartFilterExplanation := p_SmartFilterExplanation_c9c04ad15183, p_SmartFilterExplanation_Clear := TRUE, p_WhereClause := p_WhereClause_c9c04ad15183, p_CustomWhereClause := p_CustomWhereClause_c9c04ad15183, p_SortState := p_SortState_c9c04ad15183, p_SortState_Clear := TRUE, p_Thumbnail := p_Thumbnail_c9c04ad15183, p_Thumbnail_Clear := TRUE, p_CardState := p_CardState_c9c04ad15183, p_CardState_Clear := TRUE, p_DisplayState := p_DisplayState_c9c04ad15183, p_DisplayState_Clear := TRUE, p_ViewTypeID := p_ViewTypeID_c9c04ad15183, p_ViewTypeID_Clear := TRUE, p_ID := p_ID_c9c04ad15183);
  END IF;
END $mj$;
