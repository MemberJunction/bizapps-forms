-- ============================================================================
-- MemberJunction PostgreSQL Migration — V202608191300__v0.11.x__Element_Parity_Metadata_Backfill.sql
-- Split-and-regenerate with INLINE NATIVE CodeGen baking: hand-written DDL transpiled
-- (AST dialect), metadata DML inline, and CodeGen objects (views/sprocs/triggers/grants)
-- baked natively from `mj codegen`. Applies standalone via `mj migrate` — no deploy codegen.
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS "pgcrypto";
CREATE SCHEMA IF NOT EXISTS __mj_bizappsforms;
SET search_path TO __mj_bizappsforms, public;
SET standard_conforming_strings = on;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM "__mj"."Entity" WHERE "BaseTable" = 'FormScreen' AND "SchemaName" = '__mj_bizappsforms') THEN
    /* SQL generated to create new entity MJ_BizApps_Forms: Form Screens */ INSERT INTO "__mj"."Entity" ("ID", "Name", "DisplayName", "Description", "NameSuffix", "BaseTable", "BaseView", "SchemaName", "IncludeInAPI", "AllowUserSearchAPI", "AllowCaching", "TrackRecordChanges", "AuditRecordAccess", "AuditViewRuns", "AllowAllRowsAPI", "AllowCreateAPI", "AllowUpdateAPI", "AllowDeleteAPI", "UserViewMaxRows", "__mj_CreatedAt", "__mj_UpdatedAt") VALUES ('6313b0b1-37e8-432f-aeb6-f35f218c5d22', 'MJ_BizApps_Forms: Form Screens', 'Form Screens', 'Welcome and Ending screens for a form. Distinct from questions: a screen is never answered, produces no FormResponseAnswer row, appears in no aggregation and cannot be referenced by a conditional rule. It brackets the intake rather than sitting inside it', NULL, 'FormScreen', 'vwFormScreens', '__mj_bizappsforms', TRUE, TRUE, FALSE, TRUE, FALSE, FALSE, FALSE, TRUE, TRUE, TRUE, 1000, NOW(), NOW());
/* SQL generated to add new entity MJ_BizApps_Forms: Form Screens to application ID: 'C2B2D4AF-0FC5-4301-A4FD-D59731AF33C8' */ INSERT INTO "__mj"."ApplicationEntity" ("ApplicationID", "EntityID", "Sequence", "__mj_CreatedAt", "__mj_UpdatedAt") VALUES ('C2B2D4AF-0FC5-4301-A4FD-D59731AF33C8', '6313b0b1-37e8-432f-aeb6-f35f218c5d22', (SELECT COALESCE(MAX("Sequence"), 0) + 1 FROM "__mj"."ApplicationEntity" WHERE "ApplicationID" = 'C2B2D4AF-0FC5-4301-A4FD-D59731AF33C8'), NOW(), NOW());
/* SQL generated to add new permission for entity MJ_BizApps_Forms: Form Screens for role UI */ INSERT INTO "__mj"."EntityPermission" ("EntityID", "RoleID", "CanRead", "CanCreate", "CanUpdate", "CanDelete", "__mj_CreatedAt", "__mj_UpdatedAt") VALUES ('6313b0b1-37e8-432f-aeb6-f35f218c5d22', 'E0AFCCEC-6A37-EF11-86D4-000D3A4E707E', TRUE, FALSE, FALSE, FALSE, NOW(), NOW());
/* SQL generated to add new permission for entity MJ_BizApps_Forms: Form Screens for role Developer */ INSERT INTO "__mj"."EntityPermission" ("EntityID", "RoleID", "CanRead", "CanCreate", "CanUpdate", "CanDelete", "__mj_CreatedAt", "__mj_UpdatedAt") VALUES ('6313b0b1-37e8-432f-aeb6-f35f218c5d22', 'DEAFCCEC-6A37-EF11-86D4-000D3A4E707E', TRUE, TRUE, TRUE, TRUE, NOW(), NOW());
/* SQL generated to add new permission for entity MJ_BizApps_Forms: Form Screens for role Integration */ INSERT INTO "__mj"."EntityPermission" ("EntityID", "RoleID", "CanRead", "CanCreate", "CanUpdate", "CanDelete", "__mj_CreatedAt", "__mj_UpdatedAt") VALUES ('6313b0b1-37e8-432f-aeb6-f35f218c5d22', 'DFAFCCEC-6A37-EF11-86D4-000D3A4E707E', TRUE, TRUE, TRUE, TRUE, NOW(), NOW());
  END IF;
END $$;

ALTER TABLE "__mj_bizappsforms"."FormScreen"
ADD COLUMN "__mj_CreatedAt" TIMESTAMPTZ NULL /* SQL text to update existing entities from schema */ /* SQL text to add special date field __mj_CreatedAt to entity __mj_bizappsforms.FormScreen */;

/* SQL text to add special date field __mj_CreatedAt to entity __mj_bizappsforms.FormScreen */
UPDATE "__mj_bizappsforms"."FormScreen" SET "__mj_CreatedAt" = NOW()
WHERE
  "__mj_CreatedAt" IS NULL;

DO $$
DECLARE r RECORD;
BEGIN
  FOR r IN
    SELECT DISTINCT ns.nspname AS sch, dv.relname AS vw
    FROM pg_depend d
    JOIN pg_rewrite rw ON rw.oid = d.objid
    JOIN pg_class dv ON dv.oid = rw.ev_class AND dv.relkind = 'v'
    JOIN pg_namespace ns ON ns.oid = dv.relnamespace
    JOIN pg_class tc ON tc.oid = d.refobjid
    JOIN pg_attribute a ON a.attrelid = tc.oid AND a.attnum = d.refobjsubid
    WHERE tc.relname = 'FormScreen' AND a.attname = '__mj_CreatedAt'
  LOOP
    EXECUTE format('DROP VIEW IF EXISTS %I.%I CASCADE', r.sch, r.vw);
  END LOOP;
END $$;
ALTER TABLE "__mj_bizappsforms"."FormScreen" ALTER COLUMN "__mj_CreatedAt" TYPE TIMESTAMPTZ, ALTER COLUMN "__mj_CreatedAt" SET NOT NULL;

ALTER TABLE "__mj_bizappsforms"."FormScreen" ALTER COLUMN "__mj_CreatedAt" SET DEFAULT NOW();

ALTER TABLE "__mj_bizappsforms"."FormScreen"
ADD COLUMN "__mj_UpdatedAt" TIMESTAMPTZ NULL /* SQL text to add special date field __mj_UpdatedAt to entity __mj_bizappsforms.FormScreen */;

/* SQL text to add special date field __mj_UpdatedAt to entity __mj_bizappsforms.FormScreen */
UPDATE "__mj_bizappsforms"."FormScreen" SET "__mj_UpdatedAt" = NOW()
WHERE
  "__mj_UpdatedAt" IS NULL;

DO $$
DECLARE r RECORD;
BEGIN
  FOR r IN
    SELECT DISTINCT ns.nspname AS sch, dv.relname AS vw
    FROM pg_depend d
    JOIN pg_rewrite rw ON rw.oid = d.objid
    JOIN pg_class dv ON dv.oid = rw.ev_class AND dv.relkind = 'v'
    JOIN pg_namespace ns ON ns.oid = dv.relnamespace
    JOIN pg_class tc ON tc.oid = d.refobjid
    JOIN pg_attribute a ON a.attrelid = tc.oid AND a.attnum = d.refobjsubid
    WHERE tc.relname = 'FormScreen' AND a.attname = '__mj_UpdatedAt'
  LOOP
    EXECUTE format('DROP VIEW IF EXISTS %I.%I CASCADE', r.sch, r.vw);
  END LOOP;
END $$;
ALTER TABLE "__mj_bizappsforms"."FormScreen" ALTER COLUMN "__mj_UpdatedAt" TYPE TIMESTAMPTZ, ALTER COLUMN "__mj_UpdatedAt" SET NOT NULL;

ALTER TABLE "__mj_bizappsforms"."FormScreen" ALTER COLUMN "__mj_UpdatedAt" SET DEFAULT NOW();

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM "__mj"."EntityField" WHERE "ID" = 'e0719ece-ceda-45c9-b02f-18d856c7e402' OR ("EntityID" = 'BF3016E2-8BA7-4975-83B6-02C9435C1441' AND "Name" = 'ImageURL')) THEN
    INSERT INTO "__mj"."EntityField" ("ID", "EntityID", "Sequence", "Name", "DisplayName", "Description", "Type", "Length", "Precision", "Scale", "AllowsNull", "DefaultValue", "AutoIncrement", "AllowUpdateAPI", "IsVirtual", "IsComputed", "RelatedEntityID", "RelatedEntityFieldName", "IsNameField", "IncludeInUserSearchAPI", "IncludeRelatedEntityNameFieldInBaseView", "DefaultInView", "IsPrimaryKey", "IsUnique", "RelatedEntityDisplayType", "__mj_CreatedAt", "__mj_UpdatedAt") VALUES ('e0719ece-ceda-45c9-b02f-18d856c7e402', 'BF3016E2-8BA7-4975-83B6-02C9435C1441' /* Entity: MJ_BizApps_Forms: Form Question Options */, (SELECT COALESCE(MAX("Sequence"), 0) FROM "__mj"."EntityField" WHERE "EntityID" = 'BF3016E2-8BA7-4975-83B6-02C9435C1441') + 9, 'ImageURL', 'Image URL', 'PictureChoice only: image shown above the option label. Ignored by every other question type', 'nvarchar', 2000, 0, 0, TRUE, NULL, FALSE, TRUE, FALSE, FALSE, NULL, NULL, FALSE, FALSE, FALSE, FALSE, FALSE, FALSE, 'Search', NOW(), NOW());
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM "__mj"."EntityField" WHERE "ID" = '2aedeba3-97e7-4a5c-ae73-63d110da037c' OR ("EntityID" = 'BF3016E2-8BA7-4975-83B6-02C9435C1441' AND "Name" = 'MatrixAxis')) THEN
    INSERT INTO "__mj"."EntityField" ("ID", "EntityID", "Sequence", "Name", "DisplayName", "Description", "Type", "Length", "Precision", "Scale", "AllowsNull", "DefaultValue", "AutoIncrement", "AllowUpdateAPI", "IsVirtual", "IsComputed", "RelatedEntityID", "RelatedEntityFieldName", "IsNameField", "IncludeInUserSearchAPI", "IncludeRelatedEntityNameFieldInBaseView", "DefaultInView", "IsPrimaryKey", "IsUnique", "RelatedEntityDisplayType", "__mj_CreatedAt", "__mj_UpdatedAt") VALUES ('2aedeba3-97e7-4a5c-ae73-63d110da037c', 'BF3016E2-8BA7-4975-83B6-02C9435C1441' /* Entity: MJ_BizApps_Forms: Form Question Options */, (SELECT COALESCE(MAX("Sequence"), 0) FROM "__mj"."EntityField" WHERE "EntityID" = 'BF3016E2-8BA7-4975-83B6-02C9435C1441') + 10, 'MatrixAxis', 'Matrix Axis', 'Matrix only: whether this option is a Row or a Column of the grid. NULL for every other question type, and read as Row if left NULL on a Matrix', 'nvarchar', 40, 0, 0, TRUE, NULL, FALSE, TRUE, FALSE, FALSE, NULL, NULL, FALSE, FALSE, FALSE, FALSE, FALSE, FALSE, 'Search', NOW(), NOW());
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM "__mj"."EntityField" WHERE "ID" = 'ab148e9f-a1b9-48ea-8b27-1a60b9148a14' OR ("EntityID" = 'A3BFAA2D-3158-4EED-9934-76D1E35D20F6' AND "Name" = 'IsPartialSubmitPoint')) THEN
    INSERT INTO "__mj"."EntityField" ("ID", "EntityID", "Sequence", "Name", "DisplayName", "Description", "Type", "Length", "Precision", "Scale", "AllowsNull", "DefaultValue", "AutoIncrement", "AllowUpdateAPI", "IsVirtual", "IsComputed", "RelatedEntityID", "RelatedEntityFieldName", "IsNameField", "IncludeInUserSearchAPI", "IncludeRelatedEntityNameFieldInBaseView", "DefaultInView", "IsPrimaryKey", "IsUnique", "RelatedEntityDisplayType", "__mj_CreatedAt", "__mj_UpdatedAt") VALUES ('ab148e9f-a1b9-48ea-8b27-1a60b9148a14', 'A3BFAA2D-3158-4EED-9934-76D1E35D20F6' /* Entity: MJ_BizApps_Forms: Form Pages */, (SELECT COALESCE(MAX("Sequence"), 0) FROM "__mj"."EntityField" WHERE "EntityID" = 'A3BFAA2D-3158-4EED-9934-76D1E35D20F6') + 9, 'IsPartialSubmitPoint', 'Is Partial Submit Point', 'When set, advancing past this page banks a Partial response immediately instead of waiting for the autosave debounce', 'bit', 1, 1, 0, FALSE, '(0)', FALSE, TRUE, FALSE, FALSE, NULL, NULL, FALSE, FALSE, FALSE, FALSE, FALSE, FALSE, 'Search', NOW(), NOW());
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM "__mj"."EntityField" WHERE "ID" = 'c51e4c9e-a081-47e8-aad6-0beb98c1ee05' OR ("EntityID" = (SELECT "ID" FROM "__mj"."Entity" WHERE "BaseTable" = 'FormScreen' AND "SchemaName" = '__mj_bizappsforms' LIMIT 1) AND "Name" = 'ID')) THEN
    INSERT INTO "__mj"."EntityField" ("ID", "EntityID", "Sequence", "Name", "DisplayName", "Description", "Type", "Length", "Precision", "Scale", "AllowsNull", "DefaultValue", "AutoIncrement", "AllowUpdateAPI", "IsVirtual", "IsComputed", "RelatedEntityID", "RelatedEntityFieldName", "IsNameField", "IncludeInUserSearchAPI", "IncludeRelatedEntityNameFieldInBaseView", "DefaultInView", "IsPrimaryKey", "IsUnique", "RelatedEntityDisplayType", "__mj_CreatedAt", "__mj_UpdatedAt") VALUES ('c51e4c9e-a081-47e8-aad6-0beb98c1ee05', (SELECT "ID" FROM "__mj"."Entity" WHERE "BaseTable" = 'FormScreen' AND "SchemaName" = '__mj_bizappsforms' LIMIT 1) /* Entity: MJ_BizApps_Forms: Form Screens */, (SELECT COALESCE(MAX("Sequence"), 0) FROM "__mj"."EntityField" WHERE "EntityID" = (SELECT "ID" FROM "__mj"."Entity" WHERE "BaseTable" = 'FormScreen' AND "SchemaName" = '__mj_bizappsforms' LIMIT 1)) + 1, 'ID', 'ID', NULL, 'uniqueidentifier', 16, 0, 0, FALSE, 'newsequentialid()', FALSE, FALSE, FALSE, FALSE, NULL, NULL, FALSE, TRUE, FALSE, FALSE, TRUE, TRUE, 'Search', NOW(), NOW());
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM "__mj"."EntityField" WHERE "ID" = 'ed6c3d61-fbd9-40ce-95f3-535772bc0969' OR ("EntityID" = (SELECT "ID" FROM "__mj"."Entity" WHERE "BaseTable" = 'FormScreen' AND "SchemaName" = '__mj_bizappsforms' LIMIT 1) AND "Name" = 'FormID')) THEN
    INSERT INTO "__mj"."EntityField" ("ID", "EntityID", "Sequence", "Name", "DisplayName", "Description", "Type", "Length", "Precision", "Scale", "AllowsNull", "DefaultValue", "AutoIncrement", "AllowUpdateAPI", "IsVirtual", "IsComputed", "RelatedEntityID", "RelatedEntityFieldName", "IsNameField", "IncludeInUserSearchAPI", "IncludeRelatedEntityNameFieldInBaseView", "DefaultInView", "IsPrimaryKey", "IsUnique", "RelatedEntityDisplayType", "__mj_CreatedAt", "__mj_UpdatedAt") VALUES ('ed6c3d61-fbd9-40ce-95f3-535772bc0969', (SELECT "ID" FROM "__mj"."Entity" WHERE "BaseTable" = 'FormScreen' AND "SchemaName" = '__mj_bizappsforms' LIMIT 1) /* Entity: MJ_BizApps_Forms: Form Screens */, (SELECT COALESCE(MAX("Sequence"), 0) FROM "__mj"."EntityField" WHERE "EntityID" = (SELECT "ID" FROM "__mj"."Entity" WHERE "BaseTable" = 'FormScreen' AND "SchemaName" = '__mj_bizappsforms' LIMIT 1)) + 2, 'FormID', 'Form ID', NULL, 'uniqueidentifier', 16, 0, 0, FALSE, NULL, FALSE, TRUE, FALSE, FALSE, 'C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8', 'ID', FALSE, FALSE, TRUE, FALSE, FALSE, TRUE, 'Search', NOW(), NOW());
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM "__mj"."EntityField" WHERE "ID" = 'dd5623e5-abf9-479f-980f-a878f58f878a' OR ("EntityID" = (SELECT "ID" FROM "__mj"."Entity" WHERE "BaseTable" = 'FormScreen' AND "SchemaName" = '__mj_bizappsforms' LIMIT 1) AND "Name" = 'ScreenType')) THEN
    INSERT INTO "__mj"."EntityField" ("ID", "EntityID", "Sequence", "Name", "DisplayName", "Description", "Type", "Length", "Precision", "Scale", "AllowsNull", "DefaultValue", "AutoIncrement", "AllowUpdateAPI", "IsVirtual", "IsComputed", "RelatedEntityID", "RelatedEntityFieldName", "IsNameField", "IncludeInUserSearchAPI", "IncludeRelatedEntityNameFieldInBaseView", "DefaultInView", "IsPrimaryKey", "IsUnique", "RelatedEntityDisplayType", "__mj_CreatedAt", "__mj_UpdatedAt") VALUES ('dd5623e5-abf9-479f-980f-a878f58f878a', (SELECT "ID" FROM "__mj"."Entity" WHERE "BaseTable" = 'FormScreen' AND "SchemaName" = '__mj_bizappsforms' LIMIT 1) /* Entity: MJ_BizApps_Forms: Form Screens */, (SELECT COALESCE(MAX("Sequence"), 0) FROM "__mj"."EntityField" WHERE "EntityID" = (SELECT "ID" FROM "__mj"."Entity" WHERE "BaseTable" = 'FormScreen' AND "SchemaName" = '__mj_bizappsforms' LIMIT 1)) + 3, 'ScreenType', 'Screen Type', 'Whether this screen is shown before intake begins (Welcome) or after a successful submit (Ending)', 'nvarchar', 40, 0, 0, FALSE, NULL, FALSE, TRUE, FALSE, FALSE, NULL, NULL, FALSE, FALSE, FALSE, FALSE, FALSE, FALSE, 'Search', NOW(), NOW());
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM "__mj"."EntityField" WHERE "ID" = '0d777b61-d720-4d6a-81db-8833a7c7bff4' OR ("EntityID" = (SELECT "ID" FROM "__mj"."Entity" WHERE "BaseTable" = 'FormScreen' AND "SchemaName" = '__mj_bizappsforms' LIMIT 1) AND "Name" = 'Title')) THEN
    INSERT INTO "__mj"."EntityField" ("ID", "EntityID", "Sequence", "Name", "DisplayName", "Description", "Type", "Length", "Precision", "Scale", "AllowsNull", "DefaultValue", "AutoIncrement", "AllowUpdateAPI", "IsVirtual", "IsComputed", "RelatedEntityID", "RelatedEntityFieldName", "IsNameField", "IncludeInUserSearchAPI", "IncludeRelatedEntityNameFieldInBaseView", "DefaultInView", "IsPrimaryKey", "IsUnique", "RelatedEntityDisplayType", "__mj_CreatedAt", "__mj_UpdatedAt") VALUES ('0d777b61-d720-4d6a-81db-8833a7c7bff4', (SELECT "ID" FROM "__mj"."Entity" WHERE "BaseTable" = 'FormScreen' AND "SchemaName" = '__mj_bizappsforms' LIMIT 1) /* Entity: MJ_BizApps_Forms: Form Screens */, (SELECT COALESCE(MAX("Sequence"), 0) FROM "__mj"."EntityField" WHERE "EntityID" = (SELECT "ID" FROM "__mj"."Entity" WHERE "BaseTable" = 'FormScreen' AND "SchemaName" = '__mj_bizappsforms' LIMIT 1)) + 4, 'Title', 'Title', 'Headline shown on the screen', 'nvarchar', 1000, 0, 0, FALSE, NULL, FALSE, TRUE, FALSE, FALSE, NULL, NULL, FALSE, FALSE, FALSE, FALSE, FALSE, FALSE, 'Search', NOW(), NOW());
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM "__mj"."EntityField" WHERE "ID" = 'ae0569d6-7b7d-4866-8a43-7a32742083d0' OR ("EntityID" = (SELECT "ID" FROM "__mj"."Entity" WHERE "BaseTable" = 'FormScreen' AND "SchemaName" = '__mj_bizappsforms' LIMIT 1) AND "Name" = 'Body')) THEN
    INSERT INTO "__mj"."EntityField" ("ID", "EntityID", "Sequence", "Name", "DisplayName", "Description", "Type", "Length", "Precision", "Scale", "AllowsNull", "DefaultValue", "AutoIncrement", "AllowUpdateAPI", "IsVirtual", "IsComputed", "RelatedEntityID", "RelatedEntityFieldName", "IsNameField", "IncludeInUserSearchAPI", "IncludeRelatedEntityNameFieldInBaseView", "DefaultInView", "IsPrimaryKey", "IsUnique", "RelatedEntityDisplayType", "__mj_CreatedAt", "__mj_UpdatedAt") VALUES ('ae0569d6-7b7d-4866-8a43-7a32742083d0', (SELECT "ID" FROM "__mj"."Entity" WHERE "BaseTable" = 'FormScreen' AND "SchemaName" = '__mj_bizappsforms' LIMIT 1) /* Entity: MJ_BizApps_Forms: Form Screens */, (SELECT COALESCE(MAX("Sequence"), 0) FROM "__mj"."EntityField" WHERE "EntityID" = (SELECT "ID" FROM "__mj"."Entity" WHERE "BaseTable" = 'FormScreen' AND "SchemaName" = '__mj_bizappsforms' LIMIT 1)) + 5, 'Body', 'Body', 'Body copy shown under the title. Plain text — the widget does not render HTML from this column', 'nvarchar', -1, 0, 0, TRUE, NULL, FALSE, TRUE, FALSE, FALSE, NULL, NULL, FALSE, FALSE, FALSE, FALSE, FALSE, FALSE, 'Search', NOW(), NOW());
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM "__mj"."EntityField" WHERE "ID" = '33293d30-0c67-477f-b21e-a737ff3860b0' OR ("EntityID" = (SELECT "ID" FROM "__mj"."Entity" WHERE "BaseTable" = 'FormScreen' AND "SchemaName" = '__mj_bizappsforms' LIMIT 1) AND "Name" = 'ButtonLabel')) THEN
    INSERT INTO "__mj"."EntityField" ("ID", "EntityID", "Sequence", "Name", "DisplayName", "Description", "Type", "Length", "Precision", "Scale", "AllowsNull", "DefaultValue", "AutoIncrement", "AllowUpdateAPI", "IsVirtual", "IsComputed", "RelatedEntityID", "RelatedEntityFieldName", "IsNameField", "IncludeInUserSearchAPI", "IncludeRelatedEntityNameFieldInBaseView", "DefaultInView", "IsPrimaryKey", "IsUnique", "RelatedEntityDisplayType", "__mj_CreatedAt", "__mj_UpdatedAt") VALUES ('33293d30-0c67-477f-b21e-a737ff3860b0', (SELECT "ID" FROM "__mj"."Entity" WHERE "BaseTable" = 'FormScreen' AND "SchemaName" = '__mj_bizappsforms' LIMIT 1) /* Entity: MJ_BizApps_Forms: Form Screens */, (SELECT COALESCE(MAX("Sequence"), 0) FROM "__mj"."EntityField" WHERE "EntityID" = (SELECT "ID" FROM "__mj"."Entity" WHERE "BaseTable" = 'FormScreen' AND "SchemaName" = '__mj_bizappsforms' LIMIT 1)) + 6, 'ButtonLabel', 'Button Label', 'Label for the screens single button. The widget supplies Start / Done when this is blank', 'nvarchar', 200, 0, 0, TRUE, NULL, FALSE, TRUE, FALSE, FALSE, NULL, NULL, FALSE, FALSE, FALSE, FALSE, FALSE, FALSE, 'Search', NOW(), NOW());
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM "__mj"."EntityField" WHERE "ID" = '1c327b5b-24da-42e4-ad5e-82c27eae804d' OR ("EntityID" = (SELECT "ID" FROM "__mj"."Entity" WHERE "BaseTable" = 'FormScreen' AND "SchemaName" = '__mj_bizappsforms' LIMIT 1) AND "Name" = 'MediaURL')) THEN
    INSERT INTO "__mj"."EntityField" ("ID", "EntityID", "Sequence", "Name", "DisplayName", "Description", "Type", "Length", "Precision", "Scale", "AllowsNull", "DefaultValue", "AutoIncrement", "AllowUpdateAPI", "IsVirtual", "IsComputed", "RelatedEntityID", "RelatedEntityFieldName", "IsNameField", "IncludeInUserSearchAPI", "IncludeRelatedEntityNameFieldInBaseView", "DefaultInView", "IsPrimaryKey", "IsUnique", "RelatedEntityDisplayType", "__mj_CreatedAt", "__mj_UpdatedAt") VALUES ('1c327b5b-24da-42e4-ad5e-82c27eae804d', (SELECT "ID" FROM "__mj"."Entity" WHERE "BaseTable" = 'FormScreen' AND "SchemaName" = '__mj_bizappsforms' LIMIT 1) /* Entity: MJ_BizApps_Forms: Form Screens */, (SELECT COALESCE(MAX("Sequence"), 0) FROM "__mj"."EntityField" WHERE "EntityID" = (SELECT "ID" FROM "__mj"."Entity" WHERE "BaseTable" = 'FormScreen' AND "SchemaName" = '__mj_bizappsforms' LIMIT 1)) + 7, 'MediaURL', 'Media URL', 'Optional image shown above the title', 'nvarchar', 2000, 0, 0, TRUE, NULL, FALSE, TRUE, FALSE, FALSE, NULL, NULL, FALSE, FALSE, FALSE, FALSE, FALSE, FALSE, 'Search', NOW(), NOW());
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM "__mj"."EntityField" WHERE "ID" = '672bf4fe-4673-4912-902b-b8a1e41a9806' OR ("EntityID" = (SELECT "ID" FROM "__mj"."Entity" WHERE "BaseTable" = 'FormScreen' AND "SchemaName" = '__mj_bizappsforms' LIMIT 1) AND "Name" = 'RedirectURL')) THEN
    INSERT INTO "__mj"."EntityField" ("ID", "EntityID", "Sequence", "Name", "DisplayName", "Description", "Type", "Length", "Precision", "Scale", "AllowsNull", "DefaultValue", "AutoIncrement", "AllowUpdateAPI", "IsVirtual", "IsComputed", "RelatedEntityID", "RelatedEntityFieldName", "IsNameField", "IncludeInUserSearchAPI", "IncludeRelatedEntityNameFieldInBaseView", "DefaultInView", "IsPrimaryKey", "IsUnique", "RelatedEntityDisplayType", "__mj_CreatedAt", "__mj_UpdatedAt") VALUES ('672bf4fe-4673-4912-902b-b8a1e41a9806', (SELECT "ID" FROM "__mj"."Entity" WHERE "BaseTable" = 'FormScreen' AND "SchemaName" = '__mj_bizappsforms' LIMIT 1) /* Entity: MJ_BizApps_Forms: Form Screens */, (SELECT COALESCE(MAX("Sequence"), 0) FROM "__mj"."EntityField" WHERE "EntityID" = (SELECT "ID" FROM "__mj"."Entity" WHERE "BaseTable" = 'FormScreen' AND "SchemaName" = '__mj_bizappsforms' LIMIT 1)) + 8, 'RedirectURL', 'Redirect URL', 'Ending only: send the respondent here instead of showing this screen. Takes precedence over the form-wide redirect in Form.Settings', 'nvarchar', 2000, 0, 0, TRUE, NULL, FALSE, TRUE, FALSE, FALSE, NULL, NULL, FALSE, FALSE, FALSE, FALSE, FALSE, FALSE, 'Search', NOW(), NOW());
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM "__mj"."EntityField" WHERE "ID" = '56d1a7d1-394e-477a-9e03-79be9dba1598' OR ("EntityID" = (SELECT "ID" FROM "__mj"."Entity" WHERE "BaseTable" = 'FormScreen' AND "SchemaName" = '__mj_bizappsforms' LIMIT 1) AND "Name" = 'DisplayOrder')) THEN
    INSERT INTO "__mj"."EntityField" ("ID", "EntityID", "Sequence", "Name", "DisplayName", "Description", "Type", "Length", "Precision", "Scale", "AllowsNull", "DefaultValue", "AutoIncrement", "AllowUpdateAPI", "IsVirtual", "IsComputed", "RelatedEntityID", "RelatedEntityFieldName", "IsNameField", "IncludeInUserSearchAPI", "IncludeRelatedEntityNameFieldInBaseView", "DefaultInView", "IsPrimaryKey", "IsUnique", "RelatedEntityDisplayType", "__mj_CreatedAt", "__mj_UpdatedAt") VALUES ('56d1a7d1-394e-477a-9e03-79be9dba1598', (SELECT "ID" FROM "__mj"."Entity" WHERE "BaseTable" = 'FormScreen' AND "SchemaName" = '__mj_bizappsforms' LIMIT 1) /* Entity: MJ_BizApps_Forms: Form Screens */, (SELECT COALESCE(MAX("Sequence"), 0) FROM "__mj"."EntityField" WHERE "EntityID" = (SELECT "ID" FROM "__mj"."Entity" WHERE "BaseTable" = 'FormScreen' AND "SchemaName" = '__mj_bizappsforms' LIMIT 1)) + 9, 'DisplayOrder', 'Display Order', 'Order among the forms Ending screens. Resolution walks them in this order and takes the first whose ConditionalRule the answers satisfy', 'int', 4, 10, 0, FALSE, '(0)', FALSE, TRUE, FALSE, FALSE, NULL, NULL, FALSE, FALSE, FALSE, FALSE, FALSE, FALSE, 'Search', NOW(), NOW());
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM "__mj"."EntityField" WHERE "ID" = 'a415fc2e-31ee-4817-98ae-457d21527cef' OR ("EntityID" = (SELECT "ID" FROM "__mj"."Entity" WHERE "BaseTable" = 'FormScreen' AND "SchemaName" = '__mj_bizappsforms' LIMIT 1) AND "Name" = 'ConditionalRule')) THEN
    INSERT INTO "__mj"."EntityField" ("ID", "EntityID", "Sequence", "Name", "DisplayName", "Description", "Type", "Length", "Precision", "Scale", "AllowsNull", "DefaultValue", "AutoIncrement", "AllowUpdateAPI", "IsVirtual", "IsComputed", "RelatedEntityID", "RelatedEntityFieldName", "IsNameField", "IncludeInUserSearchAPI", "IncludeRelatedEntityNameFieldInBaseView", "DefaultInView", "IsPrimaryKey", "IsUnique", "RelatedEntityDisplayType", "__mj_CreatedAt", "__mj_UpdatedAt") VALUES ('a415fc2e-31ee-4817-98ae-457d21527cef', (SELECT "ID" FROM "__mj"."Entity" WHERE "BaseTable" = 'FormScreen' AND "SchemaName" = '__mj_bizappsforms' LIMIT 1) /* Entity: MJ_BizApps_Forms: Form Screens */, (SELECT COALESCE(MAX("Sequence"), 0) FROM "__mj"."EntityField" WHERE "EntityID" = (SELECT "ID" FROM "__mj"."Entity" WHERE "BaseTable" = 'FormScreen' AND "SchemaName" = '__mj_bizappsforms' LIMIT 1)) + 10, 'ConditionalRule', 'Conditional Rule', 'Ending only: JSON ConditionalRule deciding whether this ending applies to a given response. Unlike a page rule, a blank rule here does NOT mean always — it means this screen is only reachable as the default', 'nvarchar', -1, 0, 0, TRUE, NULL, FALSE, TRUE, FALSE, FALSE, NULL, NULL, FALSE, FALSE, FALSE, FALSE, FALSE, FALSE, 'Search', NOW(), NOW());
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM "__mj"."EntityField" WHERE "ID" = '2448e280-b435-4b75-9c68-4db2af63d664' OR ("EntityID" = (SELECT "ID" FROM "__mj"."Entity" WHERE "BaseTable" = 'FormScreen' AND "SchemaName" = '__mj_bizappsforms' LIMIT 1) AND "Name" = 'IsDefault')) THEN
    INSERT INTO "__mj"."EntityField" ("ID", "EntityID", "Sequence", "Name", "DisplayName", "Description", "Type", "Length", "Precision", "Scale", "AllowsNull", "DefaultValue", "AutoIncrement", "AllowUpdateAPI", "IsVirtual", "IsComputed", "RelatedEntityID", "RelatedEntityFieldName", "IsNameField", "IncludeInUserSearchAPI", "IncludeRelatedEntityNameFieldInBaseView", "DefaultInView", "IsPrimaryKey", "IsUnique", "RelatedEntityDisplayType", "__mj_CreatedAt", "__mj_UpdatedAt") VALUES ('2448e280-b435-4b75-9c68-4db2af63d664', (SELECT "ID" FROM "__mj"."Entity" WHERE "BaseTable" = 'FormScreen' AND "SchemaName" = '__mj_bizappsforms' LIMIT 1) /* Entity: MJ_BizApps_Forms: Form Screens */, (SELECT COALESCE(MAX("Sequence"), 0) FROM "__mj"."EntityField" WHERE "EntityID" = (SELECT "ID" FROM "__mj"."Entity" WHERE "BaseTable" = 'FormScreen' AND "SchemaName" = '__mj_bizappsforms' LIMIT 1)) + 11, 'IsDefault', 'Is Default', 'Ending only: the fallback shown when no conditional ending matched', 'bit', 1, 1, 0, FALSE, '(0)', FALSE, TRUE, FALSE, FALSE, NULL, NULL, FALSE, FALSE, FALSE, FALSE, FALSE, FALSE, 'Search', NOW(), NOW());
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM "__mj"."EntityField" WHERE "ID" = '47a0fbd1-6905-474f-a7bc-fab6c4a4378d' OR ("EntityID" = (SELECT "ID" FROM "__mj"."Entity" WHERE "BaseTable" = 'FormScreen' AND "SchemaName" = '__mj_bizappsforms' LIMIT 1) AND "Name" = '__mj_CreatedAt')) THEN
    INSERT INTO "__mj"."EntityField" ("ID", "EntityID", "Sequence", "Name", "DisplayName", "Description", "Type", "Length", "Precision", "Scale", "AllowsNull", "DefaultValue", "AutoIncrement", "AllowUpdateAPI", "IsVirtual", "IsComputed", "RelatedEntityID", "RelatedEntityFieldName", "IsNameField", "IncludeInUserSearchAPI", "IncludeRelatedEntityNameFieldInBaseView", "DefaultInView", "IsPrimaryKey", "IsUnique", "RelatedEntityDisplayType", "__mj_CreatedAt", "__mj_UpdatedAt") VALUES ('47a0fbd1-6905-474f-a7bc-fab6c4a4378d', (SELECT "ID" FROM "__mj"."Entity" WHERE "BaseTable" = 'FormScreen' AND "SchemaName" = '__mj_bizappsforms' LIMIT 1) /* Entity: MJ_BizApps_Forms: Form Screens */, (SELECT COALESCE(MAX("Sequence"), 0) FROM "__mj"."EntityField" WHERE "EntityID" = (SELECT "ID" FROM "__mj"."Entity" WHERE "BaseTable" = 'FormScreen' AND "SchemaName" = '__mj_bizappsforms' LIMIT 1)) + 12, '__mj_CreatedAt', 'Created At', NULL, 'datetimeoffset', 10, 34, 7, FALSE, 'getutcdate()', FALSE, FALSE, FALSE, FALSE, NULL, NULL, FALSE, FALSE, FALSE, FALSE, FALSE, FALSE, 'Search', NOW(), NOW());
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM "__mj"."EntityField" WHERE "ID" = 'd20e07ae-275a-4fe2-9aa4-a761dc65d543' OR ("EntityID" = (SELECT "ID" FROM "__mj"."Entity" WHERE "BaseTable" = 'FormScreen' AND "SchemaName" = '__mj_bizappsforms' LIMIT 1) AND "Name" = '__mj_UpdatedAt')) THEN
    INSERT INTO "__mj"."EntityField" ("ID", "EntityID", "Sequence", "Name", "DisplayName", "Description", "Type", "Length", "Precision", "Scale", "AllowsNull", "DefaultValue", "AutoIncrement", "AllowUpdateAPI", "IsVirtual", "IsComputed", "RelatedEntityID", "RelatedEntityFieldName", "IsNameField", "IncludeInUserSearchAPI", "IncludeRelatedEntityNameFieldInBaseView", "DefaultInView", "IsPrimaryKey", "IsUnique", "RelatedEntityDisplayType", "__mj_CreatedAt", "__mj_UpdatedAt") VALUES ('d20e07ae-275a-4fe2-9aa4-a761dc65d543', (SELECT "ID" FROM "__mj"."Entity" WHERE "BaseTable" = 'FormScreen' AND "SchemaName" = '__mj_bizappsforms' LIMIT 1) /* Entity: MJ_BizApps_Forms: Form Screens */, (SELECT COALESCE(MAX("Sequence"), 0) FROM "__mj"."EntityField" WHERE "EntityID" = (SELECT "ID" FROM "__mj"."Entity" WHERE "BaseTable" = 'FormScreen' AND "SchemaName" = '__mj_bizappsforms' LIMIT 1)) + 13, '__mj_UpdatedAt', 'Updated At', NULL, 'datetimeoffset', 10, 34, 7, FALSE, 'getutcdate()', FALSE, FALSE, FALSE, FALSE, NULL, NULL, FALSE, FALSE, FALSE, FALSE, FALSE, FALSE, 'Search', NOW(), NOW());
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM "__mj"."EntityFieldValue" WHERE "ID" = 'a3807a5d-b745-4aa1-8c9c-97a37c3f0651') THEN
    INSERT INTO "__mj"."EntityFieldValue" ("ID", "EntityFieldID", "Sequence", "Value", "Code", "__mj_CreatedAt", "__mj_UpdatedAt") VALUES ('a3807a5d-b745-4aa1-8c9c-97a37c3f0651', '0A4FF448-80DF-4D5D-94EC-E315822A1B45', 1, 'Address', 'Address', NOW(), NOW());
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM "__mj"."EntityFieldValue" WHERE "ID" = 'fa2bf74b-24ac-4d96-9f10-27346bab97da') THEN
    INSERT INTO "__mj"."EntityFieldValue" ("ID", "EntityFieldID", "Sequence", "Value", "Code", "__mj_CreatedAt", "__mj_UpdatedAt") VALUES ('fa2bf74b-24ac-4d96-9f10-27346bab97da', '0A4FF448-80DF-4D5D-94EC-E315822A1B45', 2, 'Checkbox', 'Checkbox', NOW(), NOW());
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM "__mj"."EntityFieldValue" WHERE "ID" = 'dbc3c8c1-1dff-4f02-9763-c13cbc45b1e2') THEN
    INSERT INTO "__mj"."EntityFieldValue" ("ID", "EntityFieldID", "Sequence", "Value", "Code", "__mj_CreatedAt", "__mj_UpdatedAt") VALUES ('dbc3c8c1-1dff-4f02-9763-c13cbc45b1e2', '0A4FF448-80DF-4D5D-94EC-E315822A1B45', 3, 'ContactInfo', 'ContactInfo', NOW(), NOW());
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM "__mj"."EntityFieldValue" WHERE "ID" = '8495c7f4-b9b7-4cc4-86dc-f3aacdbb5d47') THEN
    INSERT INTO "__mj"."EntityFieldValue" ("ID", "EntityFieldID", "Sequence", "Value", "Code", "__mj_CreatedAt", "__mj_UpdatedAt") VALUES ('8495c7f4-b9b7-4cc4-86dc-f3aacdbb5d47', '0A4FF448-80DF-4D5D-94EC-E315822A1B45', 8, 'Legal', 'Legal', NOW(), NOW());
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM "__mj"."EntityFieldValue" WHERE "ID" = '04098387-4e62-4e1f-ae86-cd23a64d2c10') THEN
    INSERT INTO "__mj"."EntityFieldValue" ("ID", "EntityFieldID", "Sequence", "Value", "Code", "__mj_CreatedAt", "__mj_UpdatedAt") VALUES ('04098387-4e62-4e1f-ae86-cd23a64d2c10', '0A4FF448-80DF-4D5D-94EC-E315822A1B45', 10, 'Matrix', 'Matrix', NOW(), NOW());
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM "__mj"."EntityFieldValue" WHERE "ID" = '31b4c610-bd86-4eb8-bca1-7928d32bc7e4') THEN
    INSERT INTO "__mj"."EntityFieldValue" ("ID", "EntityFieldID", "Sequence", "Value", "Code", "__mj_CreatedAt", "__mj_UpdatedAt") VALUES ('31b4c610-bd86-4eb8-bca1-7928d32bc7e4', '0A4FF448-80DF-4D5D-94EC-E315822A1B45', 14, 'OpinionScale', 'OpinionScale', NOW(), NOW());
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM "__mj"."EntityFieldValue" WHERE "ID" = '5586b396-3160-41ee-9957-f6cafc8246b7') THEN
    INSERT INTO "__mj"."EntityFieldValue" ("ID", "EntityFieldID", "Sequence", "Value", "Code", "__mj_CreatedAt", "__mj_UpdatedAt") VALUES ('5586b396-3160-41ee-9957-f6cafc8246b7', '0A4FF448-80DF-4D5D-94EC-E315822A1B45', 16, 'PictureChoice', 'PictureChoice', NOW(), NOW());
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM "__mj"."EntityFieldValue" WHERE "ID" = '38150e25-0f5c-43b1-b583-8d3e678ce2b8') THEN
    INSERT INTO "__mj"."EntityFieldValue" ("ID", "EntityFieldID", "Sequence", "Value", "Code", "__mj_CreatedAt", "__mj_UpdatedAt") VALUES ('38150e25-0f5c-43b1-b583-8d3e678ce2b8', '0A4FF448-80DF-4D5D-94EC-E315822A1B45', 17, 'Ranking', 'Ranking', NOW(), NOW());
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM "__mj"."EntityFieldValue" WHERE "ID" = 'd4a3d852-21ca-41e5-977d-6297b1f33b11') THEN
    INSERT INTO "__mj"."EntityFieldValue" ("ID", "EntityFieldID", "Sequence", "Value", "Code", "__mj_CreatedAt", "__mj_UpdatedAt") VALUES ('d4a3d852-21ca-41e5-977d-6297b1f33b11', '0A4FF448-80DF-4D5D-94EC-E315822A1B45', 20, 'Signature', 'Signature', NOW(), NOW());
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM "__mj"."EntityFieldValue" WHERE "ID" = '9a56b49b-d201-4e20-9a88-2c0fb57e2bfc') THEN
    INSERT INTO "__mj"."EntityFieldValue" ("ID", "EntityFieldID", "Sequence", "Value", "Code", "__mj_CreatedAt", "__mj_UpdatedAt") VALUES ('9a56b49b-d201-4e20-9a88-2c0fb57e2bfc', '0A4FF448-80DF-4D5D-94EC-E315822A1B45', 24, 'Website', 'Website', NOW(), NOW());
  END IF;
END $$;

/* SQL text to update entity field value sequence */
UPDATE "__mj"."EntityFieldValue" SET "Sequence" = 4
WHERE
  "ID" = 'B603B9EE-E9F1-41A8-8D9C-500160F70C92';
/* SQL text to update entity field value sequence */
UPDATE "__mj"."EntityFieldValue" SET "Sequence" = 5
WHERE
  "ID" = '6E88EEEC-0C44-413B-9ADD-C1DD8D325215';
/* SQL text to update entity field value sequence */
UPDATE "__mj"."EntityFieldValue" SET "Sequence" = 6
WHERE
  "ID" = '2D1336BF-066E-402B-A823-8D94AB544EA2';
/* SQL text to update entity field value sequence */
UPDATE "__mj"."EntityFieldValue" SET "Sequence" = 7
WHERE
  "ID" = 'F7963BB8-B712-40DD-A7B5-9B18A5B14AE1';
/* SQL text to update entity field value sequence */
UPDATE "__mj"."EntityFieldValue" SET "Sequence" = 9
WHERE
  "ID" = 'BEF3DC65-2DBE-4D98-8675-696A2BE17A59';
/* SQL text to update entity field value sequence */
UPDATE "__mj"."EntityFieldValue" SET "Sequence" = 11
WHERE
  "ID" = '7C8BE7C9-6A4F-454C-A855-81751FB8955E';
/* SQL text to update entity field value sequence */
UPDATE "__mj"."EntityFieldValue" SET "Sequence" = 12
WHERE
  "ID" = '7AF7260D-177F-413F-AABC-A07121C4F538';
/* SQL text to update entity field value sequence */
UPDATE "__mj"."EntityFieldValue" SET "Sequence" = 13
WHERE
  "ID" = '236665A7-F0CA-4254-92E7-106DCD6DFD35';
/* SQL text to update entity field value sequence */
UPDATE "__mj"."EntityFieldValue" SET "Sequence" = 15
WHERE
  "ID" = '47B88450-FDA8-4A13-BEC7-38C6A7F2DAEE';
/* SQL text to update entity field value sequence */
UPDATE "__mj"."EntityFieldValue" SET "Sequence" = 18
WHERE
  "ID" = '5A836273-74FD-4D37-8918-A1CB0F5DEE57';
/* SQL text to update entity field value sequence */
UPDATE "__mj"."EntityFieldValue" SET "Sequence" = 19
WHERE
  "ID" = '753C2962-6D2A-4081-8869-231CF37A15C8';
/* SQL text to update entity field value sequence */
UPDATE "__mj"."EntityFieldValue" SET "Sequence" = 21
WHERE
  "ID" = '4B4B6B5E-54F8-433F-BB63-CD271191D464';
/* SQL text to update entity field value sequence */
UPDATE "__mj"."EntityFieldValue" SET "Sequence" = 22
WHERE
  "ID" = 'D17F31F1-CFDA-4684-9F76-CA0C8C17129B';
/* SQL text to update entity field value sequence */
UPDATE "__mj"."EntityFieldValue" SET "Sequence" = 23
WHERE
  "ID" = 'F99A1046-5229-43FB-B95B-394208573996';
/* SQL text to update entity field value sequence */
UPDATE "__mj"."EntityFieldValue" SET "Sequence" = 25
WHERE
  "ID" = '00CD7332-1881-48DE-AE14-16D3A89C7835';
/* SQL text to insert entity field value with ID a2456d01-1dcf-4f55-a6e9-8561f334c910 */;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM "__mj"."EntityFieldValue" WHERE "ID" = 'a2456d01-1dcf-4f55-a6e9-8561f334c910') THEN
    INSERT INTO "__mj"."EntityFieldValue" ("ID", "EntityFieldID", "Sequence", "Value", "Code", "__mj_CreatedAt", "__mj_UpdatedAt") VALUES ('a2456d01-1dcf-4f55-a6e9-8561f334c910', '2AEDEBA3-97E7-4A5C-AE73-63D110DA037C', 1, 'Column', 'Column', NOW(), NOW());
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM "__mj"."EntityFieldValue" WHERE "ID" = '8a3347c9-b0de-4f78-b376-8416ac8fac42') THEN
    INSERT INTO "__mj"."EntityFieldValue" ("ID", "EntityFieldID", "Sequence", "Value", "Code", "__mj_CreatedAt", "__mj_UpdatedAt") VALUES ('8a3347c9-b0de-4f78-b376-8416ac8fac42', '2AEDEBA3-97E7-4A5C-AE73-63D110DA037C', 2, 'Row', 'Row', NOW(), NOW());
  END IF;
END $$;

/* SQL text to update ValueListType for entity field ID 2AEDEBA3-97E7-4A5C-AE73-63D110DA037C */
UPDATE "__mj"."EntityField" SET "ValueListType" = 'List'
WHERE
  "ID" = '2AEDEBA3-97E7-4A5C-AE73-63D110DA037C';
/* SQL text to insert entity field value with ID 5f0484e2-b2b6-4e5c-9783-e97120b0ee2e */;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM "__mj"."EntityFieldValue" WHERE "ID" = '5f0484e2-b2b6-4e5c-9783-e97120b0ee2e') THEN
    INSERT INTO "__mj"."EntityFieldValue" ("ID", "EntityFieldID", "Sequence", "Value", "Code", "__mj_CreatedAt", "__mj_UpdatedAt") VALUES ('5f0484e2-b2b6-4e5c-9783-e97120b0ee2e', 'DD5623E5-ABF9-479F-980F-A878F58F878A', 1, 'Ending', 'Ending', NOW(), NOW());
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM "__mj"."EntityFieldValue" WHERE "ID" = 'f47fcce7-8640-466d-9117-e919a72f9135') THEN
    INSERT INTO "__mj"."EntityFieldValue" ("ID", "EntityFieldID", "Sequence", "Value", "Code", "__mj_CreatedAt", "__mj_UpdatedAt") VALUES ('f47fcce7-8640-466d-9117-e919a72f9135', 'DD5623E5-ABF9-479F-980F-A878F58F878A', 2, 'Welcome', 'Welcome', NOW(), NOW());
  END IF;
END $$;

/* SQL text to update ValueListType for entity field ID DD5623E5-ABF9-479F-980F-A878F58F878A */
UPDATE "__mj"."EntityField" SET "ValueListType" = 'List'
WHERE
  "ID" = 'DD5623E5-ABF9-479F-980F-A878F58F878A';
/* Create Entity Relationship: MJ_BizApps_Forms: Forms -> MJ_BizApps_Forms: Form Screens (One To Many via FormID) */;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM "__mj"."EntityRelationship" WHERE "ID" = '6729890a-d62c-4806-8fd3-3ce466fd0395') THEN
    INSERT INTO "__mj"."EntityRelationship" ("ID", "EntityID", "RelatedEntityID", "RelatedEntityJoinField", "Type", "BundleInAPI", "DisplayInForm", "Sequence", "__mj_CreatedAt", "__mj_UpdatedAt") VALUES ('6729890a-d62c-4806-8fd3-3ce466fd0395', 'C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8', (SELECT "ID" FROM "__mj"."Entity" WHERE "BaseTable" = 'FormScreen' AND "SchemaName" = '__mj_bizappsforms' LIMIT 1), 'FormID', 'One To Many', TRUE, TRUE, 9, NOW(), NOW());
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM "__mj"."EntityField" WHERE "ID" = '3cc65fc2-7770-407a-96f0-12e9482cb6ad' OR ("EntityID" = (SELECT "ID" FROM "__mj"."Entity" WHERE "BaseTable" = 'FormScreen' AND "SchemaName" = '__mj_bizappsforms' LIMIT 1) AND "Name" = 'Form')) THEN
    INSERT INTO "__mj"."EntityField" ("ID", "EntityID", "Sequence", "Name", "DisplayName", "Description", "Type", "Length", "Precision", "Scale", "AllowsNull", "DefaultValue", "AutoIncrement", "AllowUpdateAPI", "IsVirtual", "IsComputed", "RelatedEntityID", "RelatedEntityFieldName", "IsNameField", "IncludeInUserSearchAPI", "IncludeRelatedEntityNameFieldInBaseView", "DefaultInView", "IsPrimaryKey", "IsUnique", "RelatedEntityDisplayType", "__mj_CreatedAt", "__mj_UpdatedAt") VALUES ('3cc65fc2-7770-407a-96f0-12e9482cb6ad', (SELECT "ID" FROM "__mj"."Entity" WHERE "BaseTable" = 'FormScreen' AND "SchemaName" = '__mj_bizappsforms' LIMIT 1) /* Entity: MJ_BizApps_Forms: Form Screens */, (SELECT COALESCE(MAX("Sequence"), 0) FROM "__mj"."EntityField" WHERE "EntityID" = (SELECT "ID" FROM "__mj"."Entity" WHERE "BaseTable" = 'FormScreen' AND "SchemaName" = '__mj_bizappsforms' LIMIT 1)) + 14, 'Form', 'Form', NULL, 'nvarchar', 510, 0, 0, FALSE, NULL, FALSE, FALSE, TRUE, FALSE, NULL, NULL, FALSE, FALSE, FALSE, FALSE, FALSE, FALSE, 'Search', NOW(), NOW());
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM "__mj"."EntitySetting" WHERE "ID" = 'b2299181-df86-4e81-adaf-6eb05fc8cd34') THEN
    INSERT INTO "__mj"."EntitySetting" ("ID", "EntityID", "Name", "Value", "__mj_CreatedAt", "__mj_UpdatedAt") VALUES ('b2299181-df86-4e81-adaf-6eb05fc8cd34', (SELECT "ID" FROM "__mj"."Entity" WHERE "BaseTable" = 'FormScreen' AND "SchemaName" = '__mj_bizappsforms' LIMIT 1), 'FieldCategoryInfo', '{"Form Association":{"icon":"fa fa-link","description":"Links the screen to its parent form entity"},"Screen Configuration":{"icon":"fa fa-sliders-h","description":"Basic configuration settings for the screen type"},"Screen Content":{"icon":"fa fa-align-left","description":"Visual content and text displayed on the screen"},"Behavioral Rules":{"icon":"fa fa-code-branch","description":"Logic governing redirects, conditional display, and ordering"},"System Metadata":{"icon":"fa fa-cog","description":"System-managed audit and tracking fields"}}', NOW(), NOW());
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM "__mj"."EntitySetting" WHERE "ID" = '697cc89e-0c85-4902-831a-b60f80c2fd88') THEN
    INSERT INTO "__mj"."EntitySetting" ("ID", "EntityID", "Name", "Value", "__mj_CreatedAt", "__mj_UpdatedAt") VALUES ('697cc89e-0c85-4902-831a-b60f80c2fd88', (SELECT "ID" FROM "__mj"."Entity" WHERE "BaseTable" = 'FormScreen' AND "SchemaName" = '__mj_bizappsforms' LIMIT 1), 'FieldCategoryIcons', '{"Form Association":"fa fa-link","Screen Configuration":"fa fa-sliders-h","Screen Content":"fa fa-align-left","Behavioral Rules":"fa fa-code-branch","System Metadata":"fa fa-cog"}', NOW(), NOW());
  END IF;
END $$;

-- ===================== CodeGen (native PG, baked) =====================

-- ============================================================
-- PostgreSQL Generated SQL for Entity: MJ_BizApps_Forms: Form Pages
-- Item: Index for Foreign Keys
-- ============================================================
CREATE INDEX IF NOT EXISTS "idx_auto_mj_fkey_form_page_form_id"
    ON "__mj_bizappsforms"."FormPage" ("FormID");

-- ============================================================
-- PostgreSQL Generated SQL for Entity: MJ_BizApps_Forms: Form Pages
-- Item: vwFormPages
-- ============================================================

------------------------------------------------------------
----- BASE VIEW FOR ENTITY:      MJ_BizApps_Forms: Form Pages
-----               SCHEMA:      __mj_bizappsforms
-----               BASE TABLE:  FormPage
-----               PRIMARY KEY: ID
------------------------------------------------------------
DO $vw_regen$
DECLARE
  vsql CONSTANT TEXT := $vsql$CREATE OR REPLACE VIEW "__mj_bizappsforms"."vwFormPages"
AS
SELECT
    f.*,
    mjbizappsformsForm_FormID."Name" AS "Form"
FROM
    "__mj_bizappsforms"."FormPage" AS f
INNER JOIN
    "__mj_bizappsforms"."Form" AS mjbizappsformsForm_FormID
  ON
    "f"."FormID" = mjbizappsformsForm_FormID."ID"
$vsql$;
  rec RECORD;
BEGIN
  EXECUTE vsql;
EXCEPTION WHEN invalid_table_definition THEN
  -- 42P16: column rename/reorder/type change. CREATE OR REPLACE can't handle
  -- non-additive shape changes — must DROP CASCADE + recreate. CASCADE drops
  -- every dependent view (anything that JOINs this view in its body), so we
  -- capture each dependent's definition + grants BEFORE the drop and replay
  -- them afterward (best-effort). Without this, on a fresh-DB replay where
  -- one entity's wrapper triggers (e.g. vwAIModelTypes shape changed since
  -- baseline V202605021056), CASCADE wipes downstream views (vwAIModels)
  -- that the wrapper for this entity doesn't know how to recreate, and
  -- those views stay permanently missing.
  CREATE TEMP TABLE IF NOT EXISTS _vw_regen_deps (
    schema_name TEXT,
    view_name   TEXT,
    relkind     CHAR(1),
    definition  TEXT,
    grants_sql  TEXT,
    depth       INT
  ) ON COMMIT DROP;
  DELETE FROM _vw_regen_deps;

  -- Every view that DROP ... CASCADE removes: direct dependents AND theirs, transitively.
  -- Capturing only direct dependents restored vwTestRuns after a vwTestSuiteRuns regen but
  -- not vwConversations / vwConversationDetails, which select from vwTestRuns — they and their
  -- CRUD functions stayed permanently missing. depth is the LONGEST path from the target, so
  -- replaying in depth order always recreates a view after every view it reads.
  CREATE TEMP TABLE IF NOT EXISTS _vw_regen_dep_oids (
    view_oid OID,
    depth    INT
  ) ON COMMIT DROP;
  DELETE FROM _vw_regen_dep_oids;
  INSERT INTO _vw_regen_dep_oids (view_oid, depth)
  WITH RECURSIVE deps(view_oid, depth) AS (
      SELECT DISTINCT dc.oid, 1
      FROM pg_depend d
      JOIN pg_rewrite r ON r.oid = d.objid AND d.classid = 'pg_rewrite'::regclass
      JOIN pg_class dc ON dc.oid = r.ev_class AND dc.relkind IN ('v', 'm')
      JOIN pg_class tc ON tc.oid = d.refobjid
      JOIN pg_namespace tn ON tn.oid = tc.relnamespace
      WHERE tn.nspname = '__mj_bizappsforms'
        AND tc.relname = 'vwFormPages'
        AND tc.relkind IN ('v', 'm')
        AND dc.oid <> tc.oid
    UNION
      SELECT dc.oid, deps.depth + 1
      FROM deps
      JOIN pg_depend d ON d.refobjid = deps.view_oid
      JOIN pg_rewrite r ON r.oid = d.objid AND d.classid = 'pg_rewrite'::regclass
      JOIN pg_class dc ON dc.oid = r.ev_class AND dc.relkind IN ('v', 'm')
      WHERE dc.oid <> deps.view_oid
        AND deps.depth < 50
  )
  SELECT view_oid, MAX(depth) FROM deps GROUP BY view_oid;

  -- Capture dependent FUNCTIONS too. CASCADE drops every function with
  -- RETURNS SETOF <view> (the codegen-emitted spCreate/spUpdate/spDelete
  -- pattern) when the target view is dropped. Without restoring them,
  -- post-codegen CRUD validation reports those routines as missing —
  -- e.g. "MJ: Recommendation Items → missing create routine
  -- spCreateRecommendationItem" — even though the next codegen pass
  -- emits them. The restored definitions are pg_get_functiondef() output
  -- which is a complete CREATE OR REPLACE FUNCTION statement plus a
  -- trailing semicolon; replaying them verbatim recreates the function
  -- with its original body, parameter list, and return type.
  CREATE TEMP TABLE IF NOT EXISTS _vw_regen_fn_deps (
    schema_name TEXT,
    fn_name     TEXT,
    fn_oid      OID,
    definition  TEXT
  ) ON COMMIT DROP;
  DELETE FROM _vw_regen_fn_deps;

  -- Capture dependents. NOTES on the grants_sql build:
  --   - Resolve role name via pg_get_userbyid(oid) — returns the bare,
  --     unquoted role name (or 'unknown (OID=N)' if the oid no longer
  --     exists). pg_get_userbyid is a public catalog function available to
  --     every database user, including unprivileged accounts on managed
  --     PostgreSQL services (Amazon RDS, Azure Database for PostgreSQL,
  --     Cloud SQL) where pg_authid is restricted to the rds_superuser /
  --     azure_pg_admin / cloudsqlsuperuser group. Earlier revisions joined
  --     to pg_authid which works on self-hosted PG but fails with
  --     "permission denied for table pg_authid" on managed services.
  --   - The earlier (broken) approach cast (aclexplode).grantee::regrole::text
  --     which RETURNS the role name pre-quoted when it contains uppercase
  --     (e.g. cdp_Developer comes back already wrapped); calling quote_ident
  --     on the already-quoted string double-wrapped and the GRANT failed at
  --     replay with "role does not exist". Using
  --     pg_get_userbyid returns a bare name and lets quote_ident wrap it
  --     correctly exactly once.
  --   - PUBLIC is grantee oid 0; pg_get_userbyid(0) returns 'unknown
  --     (OID=0)' so handle the PUBLIC case explicitly and use it as the
  --     literal 'PUBLIC' rather than quote_ident on the synthetic name.
  INSERT INTO _vw_regen_deps (schema_name, view_name, relkind, definition, grants_sql, depth)
  SELECT
      dn.nspname,
      dc.relname,
      dc.relkind,
      pg_get_viewdef(dc.oid),
      (SELECT string_agg(
          'GRANT ' || g.privilege || ' ON ' || quote_ident(dn.nspname) || '.' || quote_ident(dc.relname) ||
          ' TO ' || (CASE WHEN g.grantee_oid = 0 THEN 'PUBLIC' ELSE quote_ident(pg_get_userbyid(g.grantee_oid)) END) || ';',
          E'
')
       FROM (
           SELECT (aclexplode(dc.relacl)).grantee AS grantee_oid,
                  (aclexplode(dc.relacl)).privilege_type AS privilege
       ) g
       WHERE g.privilege IN ('SELECT', 'INSERT', 'UPDATE', 'DELETE', 'TRUNCATE', 'REFERENCES', 'TRIGGER')),
      o.depth
  FROM _vw_regen_dep_oids o
  JOIN pg_class dc ON dc.oid = o.view_oid
  JOIN pg_namespace dn ON dn.oid = dc.relnamespace;

  -- Capture dependent functions. Two paths matter on PG:
  --   1. Functions whose RETURN type references the view (RETURNS SETOF
  --      <view>) — pg_depend records this as type=pg_type → pg_class.
  --   2. Functions whose body references the view (used by sql functions
  --      and by some plpgsql edge cases) — pg_depend records this as
  --      pg_proc → pg_class.
  -- pg_get_functiondef returns a complete CREATE OR REPLACE FUNCTION
  -- statement that we replay verbatim. We DO include RETURNS-only
  -- references because that's the dominant codegen pattern (sp* CRUD
  -- functions all RETURNS SETOF the matching vwX).
  -- The set is the target view plus every view captured above, because CASCADE drops the
  -- functions of each of them, not only the target's.
  INSERT INTO _vw_regen_fn_deps (schema_name, fn_name, fn_oid, definition)
  SELECT DISTINCT
      pn.nspname,
      pp.proname,
      pp.oid,
      pg_get_functiondef(pp.oid)
  FROM pg_proc pp
  JOIN pg_namespace pn ON pn.oid = pp.pronamespace
  WHERE pp.prokind IN ('f', 'p')
    AND EXISTS (
      SELECT 1
      FROM pg_class c
      WHERE (c.oid IN (SELECT view_oid FROM _vw_regen_dep_oids)
             OR c.oid = (SELECT tc.oid FROM pg_class tc
                         JOIN pg_namespace tn ON tn.oid = tc.relnamespace
                         WHERE tn.nspname = '__mj_bizappsforms'
                           AND tc.relname = 'vwFormPages'
                           AND tc.relkind IN ('v', 'm')))
        AND (pp.prorettype = c.reltype
             OR EXISTS (SELECT 1 FROM pg_depend d
                        WHERE d.classid = 'pg_proc'::regclass
                          AND d.objid = pp.oid
                          AND d.refobjid = c.oid))
  );

  DROP VIEW IF EXISTS "__mj_bizappsforms"."vwFormPages" CASCADE;
  EXECUTE vsql;

  -- Replay captured dependents. Best-effort: log + continue on failure.
  -- IMPORTANT: the CREATE VIEW and the GRANTs run in SEPARATE inner BEGIN
  -- blocks. PL/pgSQL's BEGIN ... EXCEPTION creates an implicit savepoint
  -- and rolls back EVERY statement in the block on any exception. If we
  -- combined CREATE+GRANT in one block and a GRANT failed (e.g. role not
  -- present in target environment), the just-recreated VIEW would also
  -- get rolled back and stay missing — the exact failure mode this
  -- wrapper exists to prevent.
  FOR rec IN SELECT schema_name, view_name, relkind, definition, grants_sql FROM _vw_regen_deps ORDER BY depth, view_name LOOP
    BEGIN
      IF rec.relkind = 'm' THEN
        EXECUTE 'CREATE MATERIALIZED VIEW ' || quote_ident(rec.schema_name) || '.' || quote_ident(rec.view_name) || ' AS ' || rec.definition;
      ELSE
        EXECUTE 'CREATE VIEW ' || quote_ident(rec.schema_name) || '.' || quote_ident(rec.view_name) || ' AS ' || rec.definition;
      END IF;
    EXCEPTION WHEN OTHERS THEN
      RAISE NOTICE 'Best-effort restore skipped dependent %.%: %', rec.schema_name, rec.view_name, SQLERRM;
    END;

    IF rec.grants_sql IS NOT NULL THEN
      BEGIN
        EXECUTE rec.grants_sql;
      EXCEPTION WHEN OTHERS THEN
        RAISE NOTICE 'Best-effort grant restore skipped %.%: %', rec.schema_name, rec.view_name, SQLERRM;
      END;
    END IF;
  END LOOP;

  -- Replay captured dependent functions AFTER all dependent views are
  -- restored — most codegen-emitted sp* functions reference both the
  -- target view AND the dependent views in their bodies/return types.
  -- Wrapped per-function in its own savepoint so a single failure
  -- doesn't poison subsequent restores or the just-recreated target.
  FOR rec IN SELECT schema_name, fn_name, definition FROM _vw_regen_fn_deps LOOP
    BEGIN
      EXECUTE rec.definition;
    EXCEPTION WHEN OTHERS THEN
      RAISE NOTICE 'Best-effort restore skipped dependent function %.%: %', rec.schema_name, rec.fn_name, SQLERRM;
    END;
  END LOOP;

  DROP TABLE _vw_regen_deps;
  DROP TABLE _vw_regen_dep_oids;
  DROP TABLE _vw_regen_fn_deps;
END $vw_regen$;
GRANT SELECT ON "__mj_bizappsforms"."vwFormPages" TO "cdp_UI";
GRANT SELECT ON "__mj_bizappsforms"."vwFormPages" TO "cdp_Developer";
GRANT SELECT ON "__mj_bizappsforms"."vwFormPages" TO "cdp_Integration";

-- ============================================================
-- PostgreSQL Generated SQL for Entity: MJ_BizApps_Forms: Form Pages
-- Item: spCreateFormPage
-- ============================================================

------------------------------------------------------------
----- CREATE FUNCTION FOR FormPage
------------------------------------------------------------
DO $do$
DECLARE r RECORD;
BEGIN
    FOR r IN SELECT oid::regprocedure AS sig
             FROM pg_proc
             WHERE proname = 'spCreateFormPage'
               AND pronamespace = '__mj_bizappsforms'::regnamespace
    LOOP
        EXECUTE 'DROP FUNCTION ' || r.sig::text;
    END LOOP;
END
$do$;

CREATE OR REPLACE FUNCTION "__mj_bizappsforms"."spCreateFormPage"(
    p_id UUID DEFAULT NULL,
    p_formid UUID DEFAULT NULL,
    p_title_clear boolean DEFAULT false,
    p_title varchar(255) DEFAULT NULL,
    p_description_clear boolean DEFAULT false,
    p_description TEXT DEFAULT NULL,
    p_displayorder int DEFAULT NULL,
    p_conditionalrule_clear boolean DEFAULT false,
    p_conditionalrule TEXT DEFAULT NULL,
    p_ispartialsubmitpoint BOOLEAN DEFAULT NULL
) RETURNS SETOF "__mj_bizappsforms"."vwFormPages" AS $$
DECLARE
    v_new_id UUID;
BEGIN
    v_new_id := COALESCE(p_id, gen_random_uuid());
    INSERT INTO "__mj_bizappsforms"."FormPage"
        (
            "ID",
            "FormID",
                "Title",
                "Description",
                "DisplayOrder",
                "ConditionalRule",
                "IsPartialSubmitPoint"
        )
    VALUES
        (
            v_new_id,
            p_formid,
                CASE WHEN p_title_clear = true THEN NULL ELSE COALESCE(p_title, NULL) END,
                CASE WHEN p_description_clear = true THEN NULL ELSE COALESCE(p_description, NULL) END,
                COALESCE(p_displayorder, 0),
                CASE WHEN p_conditionalrule_clear = true THEN NULL ELSE COALESCE(p_conditionalrule, NULL) END,
                COALESCE(p_ispartialsubmitpoint, FALSE)
        )
    ;

    RETURN QUERY
    SELECT * FROM "__mj_bizappsforms"."vwFormPages"
    WHERE "ID" = v_new_id;
END;
$$ LANGUAGE plpgsql;
GRANT EXECUTE ON FUNCTION "__mj_bizappsforms"."spCreateFormPage" TO "cdp_Developer";
GRANT EXECUTE ON FUNCTION "__mj_bizappsforms"."spCreateFormPage" TO "cdp_Integration";


-- ============================================================
-- PostgreSQL Generated SQL for Entity: MJ_BizApps_Forms: Form Pages
-- Item: spUpdateFormPage
-- ============================================================

------------------------------------------------------------
----- UPDATE FUNCTION FOR FormPage
------------------------------------------------------------
DO $do$
DECLARE r RECORD;
BEGIN
    FOR r IN SELECT oid::regprocedure AS sig
             FROM pg_proc
             WHERE proname = 'spUpdateFormPage'
               AND pronamespace = '__mj_bizappsforms'::regnamespace
    LOOP
        EXECUTE 'DROP FUNCTION ' || r.sig::text;
    END LOOP;
END
$do$;

CREATE OR REPLACE FUNCTION "__mj_bizappsforms"."spUpdateFormPage"(
    p_id UUID,
    p_formid UUID DEFAULT NULL,
    p_title_clear boolean DEFAULT false,
    p_title varchar(255) DEFAULT NULL,
    p_description_clear boolean DEFAULT false,
    p_description TEXT DEFAULT NULL,
    p_displayorder int DEFAULT NULL,
    p_conditionalrule_clear boolean DEFAULT false,
    p_conditionalrule TEXT DEFAULT NULL,
    p_ispartialsubmitpoint BOOLEAN DEFAULT NULL
) RETURNS SETOF "__mj_bizappsforms"."vwFormPages" AS $$
DECLARE
    v_updated_count INTEGER;
BEGIN
    UPDATE "__mj_bizappsforms"."FormPage"
    SET
        "FormID" = COALESCE(p_formid, "FormID"),
        "Title" = CASE WHEN p_title_clear = true THEN NULL ELSE COALESCE(p_title, "Title") END,
        "Description" = CASE WHEN p_description_clear = true THEN NULL ELSE COALESCE(p_description, "Description") END,
        "DisplayOrder" = COALESCE(p_displayorder, "DisplayOrder"),
        "ConditionalRule" = CASE WHEN p_conditionalrule_clear = true THEN NULL ELSE COALESCE(p_conditionalrule, "ConditionalRule") END,
        "IsPartialSubmitPoint" = COALESCE(p_ispartialsubmitpoint, "IsPartialSubmitPoint")
    WHERE
        "ID" = p_id;

    GET DIAGNOSTICS v_updated_count = ROW_COUNT;

    IF v_updated_count = 0 THEN
        -- Nothing was updated, return empty result set
        RETURN;
    END IF;

    -- Return the updated record from the base view
    RETURN QUERY
    SELECT * FROM "__mj_bizappsforms"."vwFormPages"
    WHERE "ID" = p_id;
END;
$$ LANGUAGE plpgsql;
GRANT EXECUTE ON FUNCTION "__mj_bizappsforms"."spUpdateFormPage" TO "cdp_Developer";
GRANT EXECUTE ON FUNCTION "__mj_bizappsforms"."spUpdateFormPage" TO "cdp_Integration";


------------------------------------------------------------
----- TRIGGER FOR __mj_UpdatedAt field for the FormPage table
------------------------------------------------------------
CREATE OR REPLACE FUNCTION "__mj_bizappsforms"."fn_trg_update_form_page"()
RETURNS TRIGGER AS $$
BEGIN
    NEW."__mj_UpdatedAt" := NOW() AT TIME ZONE 'UTC';
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS "trg_update_form_page" ON "__mj_bizappsforms"."FormPage";

CREATE TRIGGER "trg_update_form_page"
BEFORE UPDATE ON "__mj_bizappsforms"."FormPage"
FOR EACH ROW
EXECUTE FUNCTION "__mj_bizappsforms"."fn_trg_update_form_page"();



-- ============================================================
-- PostgreSQL Generated SQL for Entity: MJ_BizApps_Forms: Form Pages
-- Item: spDeleteFormPage
-- ============================================================

------------------------------------------------------------
----- DELETE FUNCTION FOR FormPage
------------------------------------------------------------
DO $do$
DECLARE r RECORD;
BEGIN
    FOR r IN SELECT oid::regprocedure AS sig
             FROM pg_proc
             WHERE proname = 'spDeleteFormPage'
               AND pronamespace = '__mj_bizappsforms'::regnamespace
    LOOP
        EXECUTE 'DROP FUNCTION ' || r.sig::text;
    END LOOP;
END
$do$;

CREATE OR REPLACE FUNCTION "__mj_bizappsforms"."spDeleteFormPage"(
    p_id UUID
) RETURNS TABLE("ID" UUID) AS $$
#variable_conflict use_column
DECLARE
    v_affected_count INTEGER;
BEGIN

    DELETE FROM "__mj_bizappsforms"."FormPage"
    WHERE "ID" = p_id;

    GET DIAGNOSTICS v_affected_count = ROW_COUNT;

    IF v_affected_count = 0 THEN
        RETURN QUERY SELECT NULL::UUID AS "ID";
    ELSE
        RETURN QUERY SELECT p_id AS "ID";
    END IF;
END;
$$ LANGUAGE plpgsql;
GRANT EXECUTE ON FUNCTION "__mj_bizappsforms"."spDeleteFormPage" TO "cdp_Developer";
GRANT EXECUTE ON FUNCTION "__mj_bizappsforms"."spDeleteFormPage" TO "cdp_Integration";

-- ============================================================
-- PostgreSQL Generated SQL for Entity: MJ_BizApps_Forms: Form Question Options
-- Item: Index for Foreign Keys
-- ============================================================
CREATE INDEX IF NOT EXISTS "idx_auto_mj_fkey_form_question_option_question_id"
    ON "__mj_bizappsforms"."FormQuestionOption" ("QuestionID");

-- ============================================================
-- PostgreSQL Generated SQL for Entity: MJ_BizApps_Forms: Form Question Options
-- Item: vwFormQuestionOptions
-- ============================================================

------------------------------------------------------------
----- BASE VIEW FOR ENTITY:      MJ_BizApps_Forms: Form Question Options
-----               SCHEMA:      __mj_bizappsforms
-----               BASE TABLE:  FormQuestionOption
-----               PRIMARY KEY: ID
------------------------------------------------------------
DO $vw_regen$
DECLARE
  vsql CONSTANT TEXT := $vsql$CREATE OR REPLACE VIEW "__mj_bizappsforms"."vwFormQuestionOptions"
AS
SELECT
    f.*
FROM
    "__mj_bizappsforms"."FormQuestionOption" AS f
$vsql$;
  rec RECORD;
BEGIN
  EXECUTE vsql;
EXCEPTION WHEN invalid_table_definition THEN
  -- 42P16: column rename/reorder/type change. CREATE OR REPLACE can't handle
  -- non-additive shape changes — must DROP CASCADE + recreate. CASCADE drops
  -- every dependent view (anything that JOINs this view in its body), so we
  -- capture each dependent's definition + grants BEFORE the drop and replay
  -- them afterward (best-effort). Without this, on a fresh-DB replay where
  -- one entity's wrapper triggers (e.g. vwAIModelTypes shape changed since
  -- baseline V202605021056), CASCADE wipes downstream views (vwAIModels)
  -- that the wrapper for this entity doesn't know how to recreate, and
  -- those views stay permanently missing.
  CREATE TEMP TABLE IF NOT EXISTS _vw_regen_deps (
    schema_name TEXT,
    view_name   TEXT,
    relkind     CHAR(1),
    definition  TEXT,
    grants_sql  TEXT,
    depth       INT
  ) ON COMMIT DROP;
  DELETE FROM _vw_regen_deps;

  -- Every view that DROP ... CASCADE removes: direct dependents AND theirs, transitively.
  -- Capturing only direct dependents restored vwTestRuns after a vwTestSuiteRuns regen but
  -- not vwConversations / vwConversationDetails, which select from vwTestRuns — they and their
  -- CRUD functions stayed permanently missing. depth is the LONGEST path from the target, so
  -- replaying in depth order always recreates a view after every view it reads.
  CREATE TEMP TABLE IF NOT EXISTS _vw_regen_dep_oids (
    view_oid OID,
    depth    INT
  ) ON COMMIT DROP;
  DELETE FROM _vw_regen_dep_oids;
  INSERT INTO _vw_regen_dep_oids (view_oid, depth)
  WITH RECURSIVE deps(view_oid, depth) AS (
      SELECT DISTINCT dc.oid, 1
      FROM pg_depend d
      JOIN pg_rewrite r ON r.oid = d.objid AND d.classid = 'pg_rewrite'::regclass
      JOIN pg_class dc ON dc.oid = r.ev_class AND dc.relkind IN ('v', 'm')
      JOIN pg_class tc ON tc.oid = d.refobjid
      JOIN pg_namespace tn ON tn.oid = tc.relnamespace
      WHERE tn.nspname = '__mj_bizappsforms'
        AND tc.relname = 'vwFormQuestionOptions'
        AND tc.relkind IN ('v', 'm')
        AND dc.oid <> tc.oid
    UNION
      SELECT dc.oid, deps.depth + 1
      FROM deps
      JOIN pg_depend d ON d.refobjid = deps.view_oid
      JOIN pg_rewrite r ON r.oid = d.objid AND d.classid = 'pg_rewrite'::regclass
      JOIN pg_class dc ON dc.oid = r.ev_class AND dc.relkind IN ('v', 'm')
      WHERE dc.oid <> deps.view_oid
        AND deps.depth < 50
  )
  SELECT view_oid, MAX(depth) FROM deps GROUP BY view_oid;

  -- Capture dependent FUNCTIONS too. CASCADE drops every function with
  -- RETURNS SETOF <view> (the codegen-emitted spCreate/spUpdate/spDelete
  -- pattern) when the target view is dropped. Without restoring them,
  -- post-codegen CRUD validation reports those routines as missing —
  -- e.g. "MJ: Recommendation Items → missing create routine
  -- spCreateRecommendationItem" — even though the next codegen pass
  -- emits them. The restored definitions are pg_get_functiondef() output
  -- which is a complete CREATE OR REPLACE FUNCTION statement plus a
  -- trailing semicolon; replaying them verbatim recreates the function
  -- with its original body, parameter list, and return type.
  CREATE TEMP TABLE IF NOT EXISTS _vw_regen_fn_deps (
    schema_name TEXT,
    fn_name     TEXT,
    fn_oid      OID,
    definition  TEXT
  ) ON COMMIT DROP;
  DELETE FROM _vw_regen_fn_deps;

  -- Capture dependents. NOTES on the grants_sql build:
  --   - Resolve role name via pg_get_userbyid(oid) — returns the bare,
  --     unquoted role name (or 'unknown (OID=N)' if the oid no longer
  --     exists). pg_get_userbyid is a public catalog function available to
  --     every database user, including unprivileged accounts on managed
  --     PostgreSQL services (Amazon RDS, Azure Database for PostgreSQL,
  --     Cloud SQL) where pg_authid is restricted to the rds_superuser /
  --     azure_pg_admin / cloudsqlsuperuser group. Earlier revisions joined
  --     to pg_authid which works on self-hosted PG but fails with
  --     "permission denied for table pg_authid" on managed services.
  --   - The earlier (broken) approach cast (aclexplode).grantee::regrole::text
  --     which RETURNS the role name pre-quoted when it contains uppercase
  --     (e.g. cdp_Developer comes back already wrapped); calling quote_ident
  --     on the already-quoted string double-wrapped and the GRANT failed at
  --     replay with "role does not exist". Using
  --     pg_get_userbyid returns a bare name and lets quote_ident wrap it
  --     correctly exactly once.
  --   - PUBLIC is grantee oid 0; pg_get_userbyid(0) returns 'unknown
  --     (OID=0)' so handle the PUBLIC case explicitly and use it as the
  --     literal 'PUBLIC' rather than quote_ident on the synthetic name.
  INSERT INTO _vw_regen_deps (schema_name, view_name, relkind, definition, grants_sql, depth)
  SELECT
      dn.nspname,
      dc.relname,
      dc.relkind,
      pg_get_viewdef(dc.oid),
      (SELECT string_agg(
          'GRANT ' || g.privilege || ' ON ' || quote_ident(dn.nspname) || '.' || quote_ident(dc.relname) ||
          ' TO ' || (CASE WHEN g.grantee_oid = 0 THEN 'PUBLIC' ELSE quote_ident(pg_get_userbyid(g.grantee_oid)) END) || ';',
          E'
')
       FROM (
           SELECT (aclexplode(dc.relacl)).grantee AS grantee_oid,
                  (aclexplode(dc.relacl)).privilege_type AS privilege
       ) g
       WHERE g.privilege IN ('SELECT', 'INSERT', 'UPDATE', 'DELETE', 'TRUNCATE', 'REFERENCES', 'TRIGGER')),
      o.depth
  FROM _vw_regen_dep_oids o
  JOIN pg_class dc ON dc.oid = o.view_oid
  JOIN pg_namespace dn ON dn.oid = dc.relnamespace;

  -- Capture dependent functions. Two paths matter on PG:
  --   1. Functions whose RETURN type references the view (RETURNS SETOF
  --      <view>) — pg_depend records this as type=pg_type → pg_class.
  --   2. Functions whose body references the view (used by sql functions
  --      and by some plpgsql edge cases) — pg_depend records this as
  --      pg_proc → pg_class.
  -- pg_get_functiondef returns a complete CREATE OR REPLACE FUNCTION
  -- statement that we replay verbatim. We DO include RETURNS-only
  -- references because that's the dominant codegen pattern (sp* CRUD
  -- functions all RETURNS SETOF the matching vwX).
  -- The set is the target view plus every view captured above, because CASCADE drops the
  -- functions of each of them, not only the target's.
  INSERT INTO _vw_regen_fn_deps (schema_name, fn_name, fn_oid, definition)
  SELECT DISTINCT
      pn.nspname,
      pp.proname,
      pp.oid,
      pg_get_functiondef(pp.oid)
  FROM pg_proc pp
  JOIN pg_namespace pn ON pn.oid = pp.pronamespace
  WHERE pp.prokind IN ('f', 'p')
    AND EXISTS (
      SELECT 1
      FROM pg_class c
      WHERE (c.oid IN (SELECT view_oid FROM _vw_regen_dep_oids)
             OR c.oid = (SELECT tc.oid FROM pg_class tc
                         JOIN pg_namespace tn ON tn.oid = tc.relnamespace
                         WHERE tn.nspname = '__mj_bizappsforms'
                           AND tc.relname = 'vwFormQuestionOptions'
                           AND tc.relkind IN ('v', 'm')))
        AND (pp.prorettype = c.reltype
             OR EXISTS (SELECT 1 FROM pg_depend d
                        WHERE d.classid = 'pg_proc'::regclass
                          AND d.objid = pp.oid
                          AND d.refobjid = c.oid))
  );

  DROP VIEW IF EXISTS "__mj_bizappsforms"."vwFormQuestionOptions" CASCADE;
  EXECUTE vsql;

  -- Replay captured dependents. Best-effort: log + continue on failure.
  -- IMPORTANT: the CREATE VIEW and the GRANTs run in SEPARATE inner BEGIN
  -- blocks. PL/pgSQL's BEGIN ... EXCEPTION creates an implicit savepoint
  -- and rolls back EVERY statement in the block on any exception. If we
  -- combined CREATE+GRANT in one block and a GRANT failed (e.g. role not
  -- present in target environment), the just-recreated VIEW would also
  -- get rolled back and stay missing — the exact failure mode this
  -- wrapper exists to prevent.
  FOR rec IN SELECT schema_name, view_name, relkind, definition, grants_sql FROM _vw_regen_deps ORDER BY depth, view_name LOOP
    BEGIN
      IF rec.relkind = 'm' THEN
        EXECUTE 'CREATE MATERIALIZED VIEW ' || quote_ident(rec.schema_name) || '.' || quote_ident(rec.view_name) || ' AS ' || rec.definition;
      ELSE
        EXECUTE 'CREATE VIEW ' || quote_ident(rec.schema_name) || '.' || quote_ident(rec.view_name) || ' AS ' || rec.definition;
      END IF;
    EXCEPTION WHEN OTHERS THEN
      RAISE NOTICE 'Best-effort restore skipped dependent %.%: %', rec.schema_name, rec.view_name, SQLERRM;
    END;

    IF rec.grants_sql IS NOT NULL THEN
      BEGIN
        EXECUTE rec.grants_sql;
      EXCEPTION WHEN OTHERS THEN
        RAISE NOTICE 'Best-effort grant restore skipped %.%: %', rec.schema_name, rec.view_name, SQLERRM;
      END;
    END IF;
  END LOOP;

  -- Replay captured dependent functions AFTER all dependent views are
  -- restored — most codegen-emitted sp* functions reference both the
  -- target view AND the dependent views in their bodies/return types.
  -- Wrapped per-function in its own savepoint so a single failure
  -- doesn't poison subsequent restores or the just-recreated target.
  FOR rec IN SELECT schema_name, fn_name, definition FROM _vw_regen_fn_deps LOOP
    BEGIN
      EXECUTE rec.definition;
    EXCEPTION WHEN OTHERS THEN
      RAISE NOTICE 'Best-effort restore skipped dependent function %.%: %', rec.schema_name, rec.fn_name, SQLERRM;
    END;
  END LOOP;

  DROP TABLE _vw_regen_deps;
  DROP TABLE _vw_regen_dep_oids;
  DROP TABLE _vw_regen_fn_deps;
END $vw_regen$;
GRANT SELECT ON "__mj_bizappsforms"."vwFormQuestionOptions" TO "cdp_UI";
GRANT SELECT ON "__mj_bizappsforms"."vwFormQuestionOptions" TO "cdp_Developer";
GRANT SELECT ON "__mj_bizappsforms"."vwFormQuestionOptions" TO "cdp_Integration";

-- ============================================================
-- PostgreSQL Generated SQL for Entity: MJ_BizApps_Forms: Form Question Options
-- Item: spCreateFormQuestionOption
-- ============================================================

------------------------------------------------------------
----- CREATE FUNCTION FOR FormQuestionOption
------------------------------------------------------------
DO $do$
DECLARE r RECORD;
BEGIN
    FOR r IN SELECT oid::regprocedure AS sig
             FROM pg_proc
             WHERE proname = 'spCreateFormQuestionOption'
               AND pronamespace = '__mj_bizappsforms'::regnamespace
    LOOP
        EXECUTE 'DROP FUNCTION ' || r.sig::text;
    END LOOP;
END
$do$;

CREATE OR REPLACE FUNCTION "__mj_bizappsforms"."spCreateFormQuestionOption"(
    p_id UUID DEFAULT NULL,
    p_questionid UUID DEFAULT NULL,
    p_label varchar(500) DEFAULT NULL,
    p_value_clear boolean DEFAULT false,
    p_value varchar(500) DEFAULT NULL,
    p_displayorder int DEFAULT NULL,
    p_isdefault BOOLEAN DEFAULT NULL,
    p_imageurl_clear boolean DEFAULT false,
    p_imageurl varchar(1000) DEFAULT NULL,
    p_matrixaxis_clear boolean DEFAULT false,
    p_matrixaxis varchar(20) DEFAULT NULL
) RETURNS SETOF "__mj_bizappsforms"."vwFormQuestionOptions" AS $$
DECLARE
    v_new_id UUID;
BEGIN
    v_new_id := COALESCE(p_id, gen_random_uuid());
    INSERT INTO "__mj_bizappsforms"."FormQuestionOption"
        (
            "ID",
            "QuestionID",
                "Label",
                "Value",
                "DisplayOrder",
                "IsDefault",
                "ImageURL",
                "MatrixAxis"
        )
    VALUES
        (
            v_new_id,
            p_questionid,
                p_label,
                CASE WHEN p_value_clear = true THEN NULL ELSE COALESCE(p_value, NULL) END,
                COALESCE(p_displayorder, 0),
                COALESCE(p_isdefault, FALSE),
                CASE WHEN p_imageurl_clear = true THEN NULL ELSE COALESCE(p_imageurl, NULL) END,
                CASE WHEN p_matrixaxis_clear = true THEN NULL ELSE COALESCE(p_matrixaxis, NULL) END
        )
    ;

    RETURN QUERY
    SELECT * FROM "__mj_bizappsforms"."vwFormQuestionOptions"
    WHERE "ID" = v_new_id;
END;
$$ LANGUAGE plpgsql;
GRANT EXECUTE ON FUNCTION "__mj_bizappsforms"."spCreateFormQuestionOption" TO "cdp_Developer";
GRANT EXECUTE ON FUNCTION "__mj_bizappsforms"."spCreateFormQuestionOption" TO "cdp_Integration";


-- ============================================================
-- PostgreSQL Generated SQL for Entity: MJ_BizApps_Forms: Form Question Options
-- Item: spUpdateFormQuestionOption
-- ============================================================

------------------------------------------------------------
----- UPDATE FUNCTION FOR FormQuestionOption
------------------------------------------------------------
DO $do$
DECLARE r RECORD;
BEGIN
    FOR r IN SELECT oid::regprocedure AS sig
             FROM pg_proc
             WHERE proname = 'spUpdateFormQuestionOption'
               AND pronamespace = '__mj_bizappsforms'::regnamespace
    LOOP
        EXECUTE 'DROP FUNCTION ' || r.sig::text;
    END LOOP;
END
$do$;

CREATE OR REPLACE FUNCTION "__mj_bizappsforms"."spUpdateFormQuestionOption"(
    p_id UUID,
    p_questionid UUID DEFAULT NULL,
    p_label varchar(500) DEFAULT NULL,
    p_value_clear boolean DEFAULT false,
    p_value varchar(500) DEFAULT NULL,
    p_displayorder int DEFAULT NULL,
    p_isdefault BOOLEAN DEFAULT NULL,
    p_imageurl_clear boolean DEFAULT false,
    p_imageurl varchar(1000) DEFAULT NULL,
    p_matrixaxis_clear boolean DEFAULT false,
    p_matrixaxis varchar(20) DEFAULT NULL
) RETURNS SETOF "__mj_bizappsforms"."vwFormQuestionOptions" AS $$
DECLARE
    v_updated_count INTEGER;
BEGIN
    UPDATE "__mj_bizappsforms"."FormQuestionOption"
    SET
        "QuestionID" = COALESCE(p_questionid, "QuestionID"),
        "Label" = COALESCE(p_label, "Label"),
        "Value" = CASE WHEN p_value_clear = true THEN NULL ELSE COALESCE(p_value, "Value") END,
        "DisplayOrder" = COALESCE(p_displayorder, "DisplayOrder"),
        "IsDefault" = COALESCE(p_isdefault, "IsDefault"),
        "ImageURL" = CASE WHEN p_imageurl_clear = true THEN NULL ELSE COALESCE(p_imageurl, "ImageURL") END,
        "MatrixAxis" = CASE WHEN p_matrixaxis_clear = true THEN NULL ELSE COALESCE(p_matrixaxis, "MatrixAxis") END
    WHERE
        "ID" = p_id;

    GET DIAGNOSTICS v_updated_count = ROW_COUNT;

    IF v_updated_count = 0 THEN
        -- Nothing was updated, return empty result set
        RETURN;
    END IF;

    -- Return the updated record from the base view
    RETURN QUERY
    SELECT * FROM "__mj_bizappsforms"."vwFormQuestionOptions"
    WHERE "ID" = p_id;
END;
$$ LANGUAGE plpgsql;
GRANT EXECUTE ON FUNCTION "__mj_bizappsforms"."spUpdateFormQuestionOption" TO "cdp_Developer";
GRANT EXECUTE ON FUNCTION "__mj_bizappsforms"."spUpdateFormQuestionOption" TO "cdp_Integration";


------------------------------------------------------------
----- TRIGGER FOR __mj_UpdatedAt field for the FormQuestionOption table
------------------------------------------------------------
CREATE OR REPLACE FUNCTION "__mj_bizappsforms"."fn_trg_update_form_question_option"()
RETURNS TRIGGER AS $$
BEGIN
    NEW."__mj_UpdatedAt" := NOW() AT TIME ZONE 'UTC';
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS "trg_update_form_question_option" ON "__mj_bizappsforms"."FormQuestionOption";

CREATE TRIGGER "trg_update_form_question_option"
BEFORE UPDATE ON "__mj_bizappsforms"."FormQuestionOption"
FOR EACH ROW
EXECUTE FUNCTION "__mj_bizappsforms"."fn_trg_update_form_question_option"();



-- ============================================================
-- PostgreSQL Generated SQL for Entity: MJ_BizApps_Forms: Form Question Options
-- Item: spDeleteFormQuestionOption
-- ============================================================

------------------------------------------------------------
----- DELETE FUNCTION FOR FormQuestionOption
------------------------------------------------------------
DO $do$
DECLARE r RECORD;
BEGIN
    FOR r IN SELECT oid::regprocedure AS sig
             FROM pg_proc
             WHERE proname = 'spDeleteFormQuestionOption'
               AND pronamespace = '__mj_bizappsforms'::regnamespace
    LOOP
        EXECUTE 'DROP FUNCTION ' || r.sig::text;
    END LOOP;
END
$do$;

CREATE OR REPLACE FUNCTION "__mj_bizappsforms"."spDeleteFormQuestionOption"(
    p_id UUID
) RETURNS TABLE("ID" UUID) AS $$
#variable_conflict use_column
DECLARE
    v_affected_count INTEGER;
BEGIN

    DELETE FROM "__mj_bizappsforms"."FormQuestionOption"
    WHERE "ID" = p_id;

    GET DIAGNOSTICS v_affected_count = ROW_COUNT;

    IF v_affected_count = 0 THEN
        RETURN QUERY SELECT NULL::UUID AS "ID";
    ELSE
        RETURN QUERY SELECT p_id AS "ID";
    END IF;
END;
$$ LANGUAGE plpgsql;
GRANT EXECUTE ON FUNCTION "__mj_bizappsforms"."spDeleteFormQuestionOption" TO "cdp_Developer";
GRANT EXECUTE ON FUNCTION "__mj_bizappsforms"."spDeleteFormQuestionOption" TO "cdp_Integration";

-- ============================================================
-- PostgreSQL Generated SQL for Entity: MJ_BizApps_Forms: Form Screens
-- Item: Index for Foreign Keys
-- ============================================================
CREATE INDEX IF NOT EXISTS "idx_auto_mj_fkey_form_screen_form_id"
    ON "__mj_bizappsforms"."FormScreen" ("FormID");

-- ============================================================
-- PostgreSQL Generated SQL for Entity: MJ_BizApps_Forms: Form Screens
-- Item: vwFormScreens
-- ============================================================

------------------------------------------------------------
----- BASE VIEW FOR ENTITY:      MJ_BizApps_Forms: Form Screens
-----               SCHEMA:      __mj_bizappsforms
-----               BASE TABLE:  FormScreen
-----               PRIMARY KEY: ID
------------------------------------------------------------
DO $vw_regen$
DECLARE
  vsql CONSTANT TEXT := $vsql$CREATE OR REPLACE VIEW "__mj_bizappsforms"."vwFormScreens"
AS
SELECT
    f.*,
    mjbizappsformsForm_FormID."Name" AS "Form"
FROM
    "__mj_bizappsforms"."FormScreen" AS f
INNER JOIN
    "__mj_bizappsforms"."Form" AS mjbizappsformsForm_FormID
  ON
    "f"."FormID" = mjbizappsformsForm_FormID."ID"
$vsql$;
  rec RECORD;
BEGIN
  EXECUTE vsql;
EXCEPTION WHEN invalid_table_definition THEN
  -- 42P16: column rename/reorder/type change. CREATE OR REPLACE can't handle
  -- non-additive shape changes — must DROP CASCADE + recreate. CASCADE drops
  -- every dependent view (anything that JOINs this view in its body), so we
  -- capture each dependent's definition + grants BEFORE the drop and replay
  -- them afterward (best-effort). Without this, on a fresh-DB replay where
  -- one entity's wrapper triggers (e.g. vwAIModelTypes shape changed since
  -- baseline V202605021056), CASCADE wipes downstream views (vwAIModels)
  -- that the wrapper for this entity doesn't know how to recreate, and
  -- those views stay permanently missing.
  CREATE TEMP TABLE IF NOT EXISTS _vw_regen_deps (
    schema_name TEXT,
    view_name   TEXT,
    relkind     CHAR(1),
    definition  TEXT,
    grants_sql  TEXT,
    depth       INT
  ) ON COMMIT DROP;
  DELETE FROM _vw_regen_deps;

  -- Every view that DROP ... CASCADE removes: direct dependents AND theirs, transitively.
  -- Capturing only direct dependents restored vwTestRuns after a vwTestSuiteRuns regen but
  -- not vwConversations / vwConversationDetails, which select from vwTestRuns — they and their
  -- CRUD functions stayed permanently missing. depth is the LONGEST path from the target, so
  -- replaying in depth order always recreates a view after every view it reads.
  CREATE TEMP TABLE IF NOT EXISTS _vw_regen_dep_oids (
    view_oid OID,
    depth    INT
  ) ON COMMIT DROP;
  DELETE FROM _vw_regen_dep_oids;
  INSERT INTO _vw_regen_dep_oids (view_oid, depth)
  WITH RECURSIVE deps(view_oid, depth) AS (
      SELECT DISTINCT dc.oid, 1
      FROM pg_depend d
      JOIN pg_rewrite r ON r.oid = d.objid AND d.classid = 'pg_rewrite'::regclass
      JOIN pg_class dc ON dc.oid = r.ev_class AND dc.relkind IN ('v', 'm')
      JOIN pg_class tc ON tc.oid = d.refobjid
      JOIN pg_namespace tn ON tn.oid = tc.relnamespace
      WHERE tn.nspname = '__mj_bizappsforms'
        AND tc.relname = 'vwFormScreens'
        AND tc.relkind IN ('v', 'm')
        AND dc.oid <> tc.oid
    UNION
      SELECT dc.oid, deps.depth + 1
      FROM deps
      JOIN pg_depend d ON d.refobjid = deps.view_oid
      JOIN pg_rewrite r ON r.oid = d.objid AND d.classid = 'pg_rewrite'::regclass
      JOIN pg_class dc ON dc.oid = r.ev_class AND dc.relkind IN ('v', 'm')
      WHERE dc.oid <> deps.view_oid
        AND deps.depth < 50
  )
  SELECT view_oid, MAX(depth) FROM deps GROUP BY view_oid;

  -- Capture dependent FUNCTIONS too. CASCADE drops every function with
  -- RETURNS SETOF <view> (the codegen-emitted spCreate/spUpdate/spDelete
  -- pattern) when the target view is dropped. Without restoring them,
  -- post-codegen CRUD validation reports those routines as missing —
  -- e.g. "MJ: Recommendation Items → missing create routine
  -- spCreateRecommendationItem" — even though the next codegen pass
  -- emits them. The restored definitions are pg_get_functiondef() output
  -- which is a complete CREATE OR REPLACE FUNCTION statement plus a
  -- trailing semicolon; replaying them verbatim recreates the function
  -- with its original body, parameter list, and return type.
  CREATE TEMP TABLE IF NOT EXISTS _vw_regen_fn_deps (
    schema_name TEXT,
    fn_name     TEXT,
    fn_oid      OID,
    definition  TEXT
  ) ON COMMIT DROP;
  DELETE FROM _vw_regen_fn_deps;

  -- Capture dependents. NOTES on the grants_sql build:
  --   - Resolve role name via pg_get_userbyid(oid) — returns the bare,
  --     unquoted role name (or 'unknown (OID=N)' if the oid no longer
  --     exists). pg_get_userbyid is a public catalog function available to
  --     every database user, including unprivileged accounts on managed
  --     PostgreSQL services (Amazon RDS, Azure Database for PostgreSQL,
  --     Cloud SQL) where pg_authid is restricted to the rds_superuser /
  --     azure_pg_admin / cloudsqlsuperuser group. Earlier revisions joined
  --     to pg_authid which works on self-hosted PG but fails with
  --     "permission denied for table pg_authid" on managed services.
  --   - The earlier (broken) approach cast (aclexplode).grantee::regrole::text
  --     which RETURNS the role name pre-quoted when it contains uppercase
  --     (e.g. cdp_Developer comes back already wrapped); calling quote_ident
  --     on the already-quoted string double-wrapped and the GRANT failed at
  --     replay with "role does not exist". Using
  --     pg_get_userbyid returns a bare name and lets quote_ident wrap it
  --     correctly exactly once.
  --   - PUBLIC is grantee oid 0; pg_get_userbyid(0) returns 'unknown
  --     (OID=0)' so handle the PUBLIC case explicitly and use it as the
  --     literal 'PUBLIC' rather than quote_ident on the synthetic name.
  INSERT INTO _vw_regen_deps (schema_name, view_name, relkind, definition, grants_sql, depth)
  SELECT
      dn.nspname,
      dc.relname,
      dc.relkind,
      pg_get_viewdef(dc.oid),
      (SELECT string_agg(
          'GRANT ' || g.privilege || ' ON ' || quote_ident(dn.nspname) || '.' || quote_ident(dc.relname) ||
          ' TO ' || (CASE WHEN g.grantee_oid = 0 THEN 'PUBLIC' ELSE quote_ident(pg_get_userbyid(g.grantee_oid)) END) || ';',
          E'
')
       FROM (
           SELECT (aclexplode(dc.relacl)).grantee AS grantee_oid,
                  (aclexplode(dc.relacl)).privilege_type AS privilege
       ) g
       WHERE g.privilege IN ('SELECT', 'INSERT', 'UPDATE', 'DELETE', 'TRUNCATE', 'REFERENCES', 'TRIGGER')),
      o.depth
  FROM _vw_regen_dep_oids o
  JOIN pg_class dc ON dc.oid = o.view_oid
  JOIN pg_namespace dn ON dn.oid = dc.relnamespace;

  -- Capture dependent functions. Two paths matter on PG:
  --   1. Functions whose RETURN type references the view (RETURNS SETOF
  --      <view>) — pg_depend records this as type=pg_type → pg_class.
  --   2. Functions whose body references the view (used by sql functions
  --      and by some plpgsql edge cases) — pg_depend records this as
  --      pg_proc → pg_class.
  -- pg_get_functiondef returns a complete CREATE OR REPLACE FUNCTION
  -- statement that we replay verbatim. We DO include RETURNS-only
  -- references because that's the dominant codegen pattern (sp* CRUD
  -- functions all RETURNS SETOF the matching vwX).
  -- The set is the target view plus every view captured above, because CASCADE drops the
  -- functions of each of them, not only the target's.
  INSERT INTO _vw_regen_fn_deps (schema_name, fn_name, fn_oid, definition)
  SELECT DISTINCT
      pn.nspname,
      pp.proname,
      pp.oid,
      pg_get_functiondef(pp.oid)
  FROM pg_proc pp
  JOIN pg_namespace pn ON pn.oid = pp.pronamespace
  WHERE pp.prokind IN ('f', 'p')
    AND EXISTS (
      SELECT 1
      FROM pg_class c
      WHERE (c.oid IN (SELECT view_oid FROM _vw_regen_dep_oids)
             OR c.oid = (SELECT tc.oid FROM pg_class tc
                         JOIN pg_namespace tn ON tn.oid = tc.relnamespace
                         WHERE tn.nspname = '__mj_bizappsforms'
                           AND tc.relname = 'vwFormScreens'
                           AND tc.relkind IN ('v', 'm')))
        AND (pp.prorettype = c.reltype
             OR EXISTS (SELECT 1 FROM pg_depend d
                        WHERE d.classid = 'pg_proc'::regclass
                          AND d.objid = pp.oid
                          AND d.refobjid = c.oid))
  );

  DROP VIEW IF EXISTS "__mj_bizappsforms"."vwFormScreens" CASCADE;
  EXECUTE vsql;

  -- Replay captured dependents. Best-effort: log + continue on failure.
  -- IMPORTANT: the CREATE VIEW and the GRANTs run in SEPARATE inner BEGIN
  -- blocks. PL/pgSQL's BEGIN ... EXCEPTION creates an implicit savepoint
  -- and rolls back EVERY statement in the block on any exception. If we
  -- combined CREATE+GRANT in one block and a GRANT failed (e.g. role not
  -- present in target environment), the just-recreated VIEW would also
  -- get rolled back and stay missing — the exact failure mode this
  -- wrapper exists to prevent.
  FOR rec IN SELECT schema_name, view_name, relkind, definition, grants_sql FROM _vw_regen_deps ORDER BY depth, view_name LOOP
    BEGIN
      IF rec.relkind = 'm' THEN
        EXECUTE 'CREATE MATERIALIZED VIEW ' || quote_ident(rec.schema_name) || '.' || quote_ident(rec.view_name) || ' AS ' || rec.definition;
      ELSE
        EXECUTE 'CREATE VIEW ' || quote_ident(rec.schema_name) || '.' || quote_ident(rec.view_name) || ' AS ' || rec.definition;
      END IF;
    EXCEPTION WHEN OTHERS THEN
      RAISE NOTICE 'Best-effort restore skipped dependent %.%: %', rec.schema_name, rec.view_name, SQLERRM;
    END;

    IF rec.grants_sql IS NOT NULL THEN
      BEGIN
        EXECUTE rec.grants_sql;
      EXCEPTION WHEN OTHERS THEN
        RAISE NOTICE 'Best-effort grant restore skipped %.%: %', rec.schema_name, rec.view_name, SQLERRM;
      END;
    END IF;
  END LOOP;

  -- Replay captured dependent functions AFTER all dependent views are
  -- restored — most codegen-emitted sp* functions reference both the
  -- target view AND the dependent views in their bodies/return types.
  -- Wrapped per-function in its own savepoint so a single failure
  -- doesn't poison subsequent restores or the just-recreated target.
  FOR rec IN SELECT schema_name, fn_name, definition FROM _vw_regen_fn_deps LOOP
    BEGIN
      EXECUTE rec.definition;
    EXCEPTION WHEN OTHERS THEN
      RAISE NOTICE 'Best-effort restore skipped dependent function %.%: %', rec.schema_name, rec.fn_name, SQLERRM;
    END;
  END LOOP;

  DROP TABLE _vw_regen_deps;
  DROP TABLE _vw_regen_dep_oids;
  DROP TABLE _vw_regen_fn_deps;
END $vw_regen$;
GRANT SELECT ON "__mj_bizappsforms"."vwFormScreens" TO "cdp_UI";
GRANT SELECT ON "__mj_bizappsforms"."vwFormScreens" TO "cdp_Developer";
GRANT SELECT ON "__mj_bizappsforms"."vwFormScreens" TO "cdp_Integration";

-- ============================================================
-- PostgreSQL Generated SQL for Entity: MJ_BizApps_Forms: Form Screens
-- Item: spCreateFormScreen
-- ============================================================

------------------------------------------------------------
----- CREATE FUNCTION FOR FormScreen
------------------------------------------------------------
DO $do$
DECLARE r RECORD;
BEGIN
    FOR r IN SELECT oid::regprocedure AS sig
             FROM pg_proc
             WHERE proname = 'spCreateFormScreen'
               AND pronamespace = '__mj_bizappsforms'::regnamespace
    LOOP
        EXECUTE 'DROP FUNCTION ' || r.sig::text;
    END LOOP;
END
$do$;

CREATE OR REPLACE FUNCTION "__mj_bizappsforms"."spCreateFormScreen"(
    p_id UUID DEFAULT NULL,
    p_formid UUID DEFAULT NULL,
    p_screentype varchar(20) DEFAULT NULL,
    p_title varchar(500) DEFAULT NULL,
    p_body_clear boolean DEFAULT false,
    p_body TEXT DEFAULT NULL,
    p_buttonlabel_clear boolean DEFAULT false,
    p_buttonlabel varchar(100) DEFAULT NULL,
    p_mediaurl_clear boolean DEFAULT false,
    p_mediaurl varchar(1000) DEFAULT NULL,
    p_redirecturl_clear boolean DEFAULT false,
    p_redirecturl varchar(1000) DEFAULT NULL,
    p_displayorder int DEFAULT NULL,
    p_conditionalrule_clear boolean DEFAULT false,
    p_conditionalrule TEXT DEFAULT NULL,
    p_isdefault BOOLEAN DEFAULT NULL
) RETURNS SETOF "__mj_bizappsforms"."vwFormScreens" AS $$
DECLARE
    v_new_id UUID;
BEGIN
    v_new_id := COALESCE(p_id, gen_random_uuid());
    INSERT INTO "__mj_bizappsforms"."FormScreen"
        (
            "ID",
            "FormID",
                "ScreenType",
                "Title",
                "Body",
                "ButtonLabel",
                "MediaURL",
                "RedirectURL",
                "DisplayOrder",
                "ConditionalRule",
                "IsDefault"
        )
    VALUES
        (
            v_new_id,
            p_formid,
                p_screentype,
                p_title,
                CASE WHEN p_body_clear = true THEN NULL ELSE COALESCE(p_body, NULL) END,
                CASE WHEN p_buttonlabel_clear = true THEN NULL ELSE COALESCE(p_buttonlabel, NULL) END,
                CASE WHEN p_mediaurl_clear = true THEN NULL ELSE COALESCE(p_mediaurl, NULL) END,
                CASE WHEN p_redirecturl_clear = true THEN NULL ELSE COALESCE(p_redirecturl, NULL) END,
                COALESCE(p_displayorder, 0),
                CASE WHEN p_conditionalrule_clear = true THEN NULL ELSE COALESCE(p_conditionalrule, NULL) END,
                COALESCE(p_isdefault, FALSE)
        )
    ;

    RETURN QUERY
    SELECT * FROM "__mj_bizappsforms"."vwFormScreens"
    WHERE "ID" = v_new_id;
END;
$$ LANGUAGE plpgsql;
GRANT EXECUTE ON FUNCTION "__mj_bizappsforms"."spCreateFormScreen" TO "cdp_Developer";
GRANT EXECUTE ON FUNCTION "__mj_bizappsforms"."spCreateFormScreen" TO "cdp_Integration";


-- ============================================================
-- PostgreSQL Generated SQL for Entity: MJ_BizApps_Forms: Form Screens
-- Item: spUpdateFormScreen
-- ============================================================

------------------------------------------------------------
----- UPDATE FUNCTION FOR FormScreen
------------------------------------------------------------
DO $do$
DECLARE r RECORD;
BEGIN
    FOR r IN SELECT oid::regprocedure AS sig
             FROM pg_proc
             WHERE proname = 'spUpdateFormScreen'
               AND pronamespace = '__mj_bizappsforms'::regnamespace
    LOOP
        EXECUTE 'DROP FUNCTION ' || r.sig::text;
    END LOOP;
END
$do$;

CREATE OR REPLACE FUNCTION "__mj_bizappsforms"."spUpdateFormScreen"(
    p_id UUID,
    p_formid UUID DEFAULT NULL,
    p_screentype varchar(20) DEFAULT NULL,
    p_title varchar(500) DEFAULT NULL,
    p_body_clear boolean DEFAULT false,
    p_body TEXT DEFAULT NULL,
    p_buttonlabel_clear boolean DEFAULT false,
    p_buttonlabel varchar(100) DEFAULT NULL,
    p_mediaurl_clear boolean DEFAULT false,
    p_mediaurl varchar(1000) DEFAULT NULL,
    p_redirecturl_clear boolean DEFAULT false,
    p_redirecturl varchar(1000) DEFAULT NULL,
    p_displayorder int DEFAULT NULL,
    p_conditionalrule_clear boolean DEFAULT false,
    p_conditionalrule TEXT DEFAULT NULL,
    p_isdefault BOOLEAN DEFAULT NULL
) RETURNS SETOF "__mj_bizappsforms"."vwFormScreens" AS $$
DECLARE
    v_updated_count INTEGER;
BEGIN
    UPDATE "__mj_bizappsforms"."FormScreen"
    SET
        "FormID" = COALESCE(p_formid, "FormID"),
        "ScreenType" = COALESCE(p_screentype, "ScreenType"),
        "Title" = COALESCE(p_title, "Title"),
        "Body" = CASE WHEN p_body_clear = true THEN NULL ELSE COALESCE(p_body, "Body") END,
        "ButtonLabel" = CASE WHEN p_buttonlabel_clear = true THEN NULL ELSE COALESCE(p_buttonlabel, "ButtonLabel") END,
        "MediaURL" = CASE WHEN p_mediaurl_clear = true THEN NULL ELSE COALESCE(p_mediaurl, "MediaURL") END,
        "RedirectURL" = CASE WHEN p_redirecturl_clear = true THEN NULL ELSE COALESCE(p_redirecturl, "RedirectURL") END,
        "DisplayOrder" = COALESCE(p_displayorder, "DisplayOrder"),
        "ConditionalRule" = CASE WHEN p_conditionalrule_clear = true THEN NULL ELSE COALESCE(p_conditionalrule, "ConditionalRule") END,
        "IsDefault" = COALESCE(p_isdefault, "IsDefault")
    WHERE
        "ID" = p_id;

    GET DIAGNOSTICS v_updated_count = ROW_COUNT;

    IF v_updated_count = 0 THEN
        -- Nothing was updated, return empty result set
        RETURN;
    END IF;

    -- Return the updated record from the base view
    RETURN QUERY
    SELECT * FROM "__mj_bizappsforms"."vwFormScreens"
    WHERE "ID" = p_id;
END;
$$ LANGUAGE plpgsql;
GRANT EXECUTE ON FUNCTION "__mj_bizappsforms"."spUpdateFormScreen" TO "cdp_Developer";
GRANT EXECUTE ON FUNCTION "__mj_bizappsforms"."spUpdateFormScreen" TO "cdp_Integration";


------------------------------------------------------------
----- TRIGGER FOR __mj_UpdatedAt field for the FormScreen table
------------------------------------------------------------
CREATE OR REPLACE FUNCTION "__mj_bizappsforms"."fn_trg_update_form_screen"()
RETURNS TRIGGER AS $$
BEGIN
    NEW."__mj_UpdatedAt" := NOW() AT TIME ZONE 'UTC';
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS "trg_update_form_screen" ON "__mj_bizappsforms"."FormScreen";

CREATE TRIGGER "trg_update_form_screen"
BEFORE UPDATE ON "__mj_bizappsforms"."FormScreen"
FOR EACH ROW
EXECUTE FUNCTION "__mj_bizappsforms"."fn_trg_update_form_screen"();



-- ============================================================
-- PostgreSQL Generated SQL for Entity: MJ_BizApps_Forms: Form Screens
-- Item: spDeleteFormScreen
-- ============================================================

------------------------------------------------------------
----- DELETE FUNCTION FOR FormScreen
------------------------------------------------------------
DO $do$
DECLARE r RECORD;
BEGIN
    FOR r IN SELECT oid::regprocedure AS sig
             FROM pg_proc
             WHERE proname = 'spDeleteFormScreen'
               AND pronamespace = '__mj_bizappsforms'::regnamespace
    LOOP
        EXECUTE 'DROP FUNCTION ' || r.sig::text;
    END LOOP;
END
$do$;

CREATE OR REPLACE FUNCTION "__mj_bizappsforms"."spDeleteFormScreen"(
    p_id UUID
) RETURNS TABLE("ID" UUID) AS $$
#variable_conflict use_column
DECLARE
    v_affected_count INTEGER;
BEGIN

    DELETE FROM "__mj_bizappsforms"."FormScreen"
    WHERE "ID" = p_id;

    GET DIAGNOSTICS v_affected_count = ROW_COUNT;

    IF v_affected_count = 0 THEN
        RETURN QUERY SELECT NULL::UUID AS "ID";
    ELSE
        RETURN QUERY SELECT p_id AS "ID";
    END IF;
END;
$$ LANGUAGE plpgsql;
GRANT EXECUTE ON FUNCTION "__mj_bizappsforms"."spDeleteFormScreen" TO "cdp_Developer";
GRANT EXECUTE ON FUNCTION "__mj_bizappsforms"."spDeleteFormScreen" TO "cdp_Integration";
