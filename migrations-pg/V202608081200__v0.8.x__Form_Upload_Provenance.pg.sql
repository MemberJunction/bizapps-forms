-- ============================================================================
-- MemberJunction PostgreSQL Migration — V202608081200__v0.8.x__Form_Upload_Provenance.sql
-- Split-and-regenerate with INLINE NATIVE CodeGen baking: hand-written DDL transpiled
-- (AST dialect), metadata DML inline, and CodeGen objects (views/sprocs/triggers/grants)
-- baked natively from `mj codegen`. Applies standalone via `mj migrate` — no deploy codegen.
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS "pgcrypto";
CREATE SCHEMA IF NOT EXISTS __mj_bizappsforms;
SET search_path TO __mj_bizappsforms, public;
SET standard_conforming_strings = on;

/* ============================================================================= */
/* FormUpload — the upload provenance ledger */
/* Fulfils plans/UPLOAD_PROVENANCE_LEDGER_SPEC.md and closes F-SEC-1. */
/* WHY THIS EXISTS. `__mj.File` carries no owner column and no row-level security, so the foreign */
/* key on a submitted `fileId` proves the file EXISTS — not that the respondent submitting it is */
/* the one who uploaded it. Today that is contained, because a file id only reaches */
/* FormResponseAnswer. The moment a binding copies one onto a business record other users can read, */
/* "a respondent can name any file" becomes cross-tenant disclosure. This table is what lets the */
/* submit path and the binding executor tell those two apart. */
/* WHO WRITES IT (decision DG-12a). The Forms upload endpoint, under an elevated principal — never */
/* the anonymous respondent. The alternative on the table was granting the anonymous role */
/* CanCreate here, and that defeats the control entirely: every IncludeInAPI entity gets a */
/* generated GraphQL CreateRecord mutation gated on the session's synthesized roles, so an */
/* anonymous session holding that grant could mint its own provenance row for any file id it liked */
/* and the check would confirm the forgery. A ledger the anonymous role can write is not a ledger. */
/* The elevation is also strictly LESS privilege than today: the anonymous role currently holds no */
/* `MJ: Files` grant at all, so the upload path was failing default-deny on a clean install */
/* (F-SEC-2). Moving the File write to the endpoint's principal fixes that without granting the */
/* anonymous internet the ability to create File rows. */
/* ============================================================================= */
CREATE TABLE "__mj_bizappsforms"."FormUpload" (
  "ID" UUID NOT NULL DEFAULT GEN_RANDOM_UUID(),
  "FileID" UUID NOT NULL,
  "DistributionID" UUID NOT NULL,
  "FormID" UUID NOT NULL,
  "QuestionID" UUID NULL,
  "ResponseDraftID" UUID NULL,
  "AnonymousSessionID" VARCHAR(255) NULL,
  "UploadedByUserID" UUID NULL,
  "ProviderKey" VARCHAR(1000) NULL,
  "FileName" VARCHAR(500) NULL,
  "ContentType" VARCHAR(255) NULL,
  "SizeBytes" BIGINT NULL,
  "Status" VARCHAR(20) NOT NULL DEFAULT 'Active',
  CONSTRAINT "PK_FormUpload" PRIMARY KEY ("ID"),
  CONSTRAINT "FK_FormUpload_File" FOREIGN KEY ("FileID") REFERENCES "__mj"."File" (
    "ID"
  ),
  CONSTRAINT "FK_FormUpload_Distribution" FOREIGN KEY ("DistributionID") REFERENCES "__mj_bizappsforms"."FormDistribution" (
    "ID"
  ),
  CONSTRAINT "FK_FormUpload_Form" FOREIGN KEY ("FormID") REFERENCES "__mj_bizappsforms"."Form" (
    "ID"
  ),
  CONSTRAINT "FK_FormUpload_Question" FOREIGN KEY ("QuestionID") REFERENCES "__mj_bizappsforms"."FormQuestion" (
    "ID"
  ),
  CONSTRAINT "FK_FormUpload_UploadedByUser" FOREIGN KEY ("UploadedByUserID") REFERENCES "__mj"."User" (
    "ID"
  ),
  CONSTRAINT "CK_FormUpload_Status" CHECK ("Status" IN ('Active', 'Revoked'))
);

/* One ledger row per file. A second row for the same file would mean two different stories about */
/* where it came from, and the check has no way to choose between them. */
CREATE UNIQUE INDEX "UQ_FormUpload_File" ON "__mj_bizappsforms"."FormUpload"("FileID");

/* The verification lookup is by file; these two serve the correlation checks and the orphan sweep. */
CREATE INDEX "IX_FormUpload_ResponseDraft" ON "__mj_bizappsforms"."FormUpload"("ResponseDraftID");

CREATE INDEX "IX_FormUpload_Session" ON "__mj_bizappsforms"."FormUpload"("AnonymousSessionID");

COMMENT ON TABLE __mj_bizappsforms."FormUpload" IS 'Records that a file was uploaded through the Forms upload endpoint, for a specific distribution and draft response, so a submitted file id can be told apart from an arbitrary one. __mj.File has no owner column, so this is the only evidence of who produced a file';

COMMENT ON COLUMN __mj_bizappsforms."FormUpload"."FileID" IS 'The uploaded file';

COMMENT ON COLUMN __mj_bizappsforms."FormUpload"."DistributionID" IS 'The distribution the upload was made through. The hard scope every provenance check enforces';

COMMENT ON COLUMN __mj_bizappsforms."FormUpload"."FormID" IS 'The form the distribution belonged to at upload time, denormalized so the record survives a distribution being repointed';

COMMENT ON COLUMN __mj_bizappsforms."FormUpload"."QuestionID" IS 'The question the file answers';

COMMENT ON COLUMN __mj_bizappsforms."FormUpload"."ResponseDraftID" IS 'The client-minted response id the upload was made for. The primary correlation key, because the anonymous session id is documented to be blank in otherwise valid flows';

COMMENT ON COLUMN __mj_bizappsforms."FormUpload"."AnonymousSessionID" IS 'The anonymous session id at upload time. A fallback correlation key; blank is tolerated';

COMMENT ON COLUMN __mj_bizappsforms."FormUpload"."UploadedByUserID" IS 'The session principal that made the upload. Audit only — never a correlation key, since anonymous sessions share one user record';

COMMENT ON COLUMN __mj_bizappsforms."FormUpload"."ProviderKey" IS 'Storage key of the file, so the Forms path prefix can be checked without loading the file row';

COMMENT ON COLUMN __mj_bizappsforms."FormUpload"."FileName" IS 'Original sanitized filename';

COMMENT ON COLUMN __mj_bizappsforms."FormUpload"."ContentType" IS 'Stored content type';

COMMENT ON COLUMN __mj_bizappsforms."FormUpload"."SizeBytes" IS 'Size in bytes';

COMMENT ON COLUMN __mj_bizappsforms."FormUpload"."Status" IS 'Revoked means the upload was withdrawn or garbage-collected; a revoked row fails provenance';

/* ============================================================================= */
/* CodeGen output for FormUpload (view, CRUD procedures, and the __mj metadata rows). */
/* Appended per migrations/CLAUDE.md so a fresh environment gets the entity, not just */
/* the table. Generated by `npm run mj:codegen` after applying the DDL above. */
/* ============================================================================= */
/* SQL generated to create new entity MJ_BizApps_Forms: Form Uploads */
INSERT INTO "__mj"."Entity" (
  "ID",
  "Name",
  "DisplayName",
  "Description",
  "NameSuffix",
  "BaseTable",
  "BaseView",
  "SchemaName",
  "IncludeInAPI",
  "AllowUserSearchAPI",
  "AllowCaching",
  "TrackRecordChanges",
  "AuditRecordAccess",
  "AuditViewRuns",
  "AllowAllRowsAPI",
  "AllowCreateAPI",
  "AllowUpdateAPI",
  "AllowDeleteAPI",
  "UserViewMaxRows",
  "__mj_CreatedAt",
  "__mj_UpdatedAt"
)
VALUES
  (
    '890ae739-1a57-4070-9358-d1788cc2c4c0',
    'MJ_BizApps_Forms: Form Uploads',
    'Form Uploads',
    'Records that a file was uploaded through the Forms upload endpoint, for a specific distribution and draft response, so a submitted file id can be told apart from an arbitrary one. __mj.File has no owner column, so this is the only evidence of who produced a file',
    NULL,
    'FormUpload',
    'vwFormUploads',
    '__mj_bizappsforms',
    TRUE,
    TRUE,
    FALSE,
    TRUE,
    FALSE,
    FALSE,
    FALSE,
    TRUE,
    TRUE,
    TRUE,
    1000,
    NOW(),
    NOW()
  );
/* SQL generated to add new entity MJ_BizApps_Forms: Form Uploads to application ID: 'C2B2D4AF-0FC5-4301-A4FD-D59731AF33C8' */
INSERT INTO "__mj"."ApplicationEntity" (
  "ApplicationID",
  "EntityID",
  "Sequence",
  "__mj_CreatedAt",
  "__mj_UpdatedAt"
)
VALUES
  (
    'C2B2D4AF-0FC5-4301-A4FD-D59731AF33C8',
    '890ae739-1a57-4070-9358-d1788cc2c4c0',
    (
      SELECT
        COALESCE(MAX("Sequence"), 0) + 1
      FROM "__mj"."ApplicationEntity"
      WHERE
        "ApplicationID" = 'C2B2D4AF-0FC5-4301-A4FD-D59731AF33C8'
    ),
    NOW(),
    NOW()
  );
/* SQL generated to add new permission for entity MJ_BizApps_Forms: Form Uploads for role UI */
INSERT INTO "__mj"."EntityPermission" (
  "EntityID",
  "RoleID",
  "CanRead",
  "CanCreate",
  "CanUpdate",
  "CanDelete",
  "__mj_CreatedAt",
  "__mj_UpdatedAt"
)
VALUES
  (
    '890ae739-1a57-4070-9358-d1788cc2c4c0',
    'E0AFCCEC-6A37-EF11-86D4-000D3A4E707E',
    TRUE,
    FALSE,
    FALSE,
    FALSE,
    NOW(),
    NOW()
  );
/* SQL generated to add new permission for entity MJ_BizApps_Forms: Form Uploads for role Developer */
INSERT INTO "__mj"."EntityPermission" (
  "EntityID",
  "RoleID",
  "CanRead",
  "CanCreate",
  "CanUpdate",
  "CanDelete",
  "__mj_CreatedAt",
  "__mj_UpdatedAt"
)
VALUES
  (
    '890ae739-1a57-4070-9358-d1788cc2c4c0',
    'DEAFCCEC-6A37-EF11-86D4-000D3A4E707E',
    TRUE,
    TRUE,
    TRUE,
    TRUE,
    NOW(),
    NOW()
  );
/* SQL generated to add new permission for entity MJ_BizApps_Forms: Form Uploads for role Integration */
INSERT INTO "__mj"."EntityPermission" (
  "EntityID",
  "RoleID",
  "CanRead",
  "CanCreate",
  "CanUpdate",
  "CanDelete",
  "__mj_CreatedAt",
  "__mj_UpdatedAt"
)
VALUES
  (
    '890ae739-1a57-4070-9358-d1788cc2c4c0',
    'DFAFCCEC-6A37-EF11-86D4-000D3A4E707E',
    TRUE,
    TRUE,
    TRUE,
    TRUE,
    NOW(),
    NOW()
  );
ALTER TABLE __mj_bizappsforms."FormUpload"
ADD COLUMN "__mj_CreatedAt" TIMESTAMPTZ NULL /* SQL text to update existing entities from schema */ /* SQL text to add special date field __mj_CreatedAt to entity __mj_bizappsforms.FormUpload */;

/* SQL text to add special date field __mj_CreatedAt to entity __mj_bizappsforms.FormUpload */
UPDATE __mj_bizappsforms."FormUpload" SET "__mj_CreatedAt" = NOW()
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
    WHERE tc.relname = 'FormUpload' AND a.attname = '__mj_CreatedAt'
  LOOP
    EXECUTE format('DROP VIEW IF EXISTS %I.%I CASCADE', r.sch, r.vw);
  END LOOP;
END $$;
ALTER TABLE __mj_bizappsforms."FormUpload" ALTER COLUMN "__mj_CreatedAt" TYPE TIMESTAMPTZ, ALTER COLUMN "__mj_CreatedAt" SET NOT NULL;

ALTER TABLE __mj_bizappsforms."FormUpload" ALTER COLUMN "__mj_CreatedAt" SET DEFAULT NOW();

ALTER TABLE __mj_bizappsforms."FormUpload"
ADD COLUMN "__mj_UpdatedAt" TIMESTAMPTZ NULL /* SQL text to add special date field __mj_UpdatedAt to entity __mj_bizappsforms.FormUpload */;

/* SQL text to add special date field __mj_UpdatedAt to entity __mj_bizappsforms.FormUpload */
UPDATE __mj_bizappsforms."FormUpload" SET "__mj_UpdatedAt" = NOW()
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
    WHERE tc.relname = 'FormUpload' AND a.attname = '__mj_UpdatedAt'
  LOOP
    EXECUTE format('DROP VIEW IF EXISTS %I.%I CASCADE', r.sch, r.vw);
  END LOOP;
END $$;
ALTER TABLE __mj_bizappsforms."FormUpload" ALTER COLUMN "__mj_UpdatedAt" TYPE TIMESTAMPTZ, ALTER COLUMN "__mj_UpdatedAt" SET NOT NULL;

ALTER TABLE __mj_bizappsforms."FormUpload" ALTER COLUMN "__mj_UpdatedAt" SET DEFAULT NOW();

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM "__mj"."EntityField" WHERE "ID" = 'c148decf-f6f8-444d-aac7-ef9c4a05459c' OR ("EntityID" = '890AE739-1A57-4070-9358-D1788CC2C4C0' AND "Name" = 'ID')) THEN
    INSERT INTO "__mj"."EntityField" ("ID", "EntityID", "Sequence", "Name", "DisplayName", "Description", "Type", "Length", "Precision", "Scale", "AllowsNull", "DefaultValue", "AutoIncrement", "AllowUpdateAPI", "IsVirtual", "IsComputed", "RelatedEntityID", "RelatedEntityFieldName", "IsNameField", "IncludeInUserSearchAPI", "IncludeRelatedEntityNameFieldInBaseView", "DefaultInView", "IsPrimaryKey", "IsUnique", "RelatedEntityDisplayType", "__mj_CreatedAt", "__mj_UpdatedAt") VALUES ('c148decf-f6f8-444d-aac7-ef9c4a05459c', '890AE739-1A57-4070-9358-D1788CC2C4C0' /* Entity: MJ_BizApps_Forms: Form Uploads */, 100001, 'ID', 'ID', NULL, 'uniqueidentifier', 16, 0, 0, FALSE, 'newsequentialid()', FALSE, FALSE, FALSE, FALSE, NULL, NULL, FALSE, TRUE, FALSE, FALSE, TRUE, TRUE, 'Search', NOW(), NOW());
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM "__mj"."EntityField" WHERE "ID" = '42cb99dc-8808-4841-b796-44342b63319d' OR ("EntityID" = '890AE739-1A57-4070-9358-D1788CC2C4C0' AND "Name" = 'FileID')) THEN
    INSERT INTO "__mj"."EntityField" ("ID", "EntityID", "Sequence", "Name", "DisplayName", "Description", "Type", "Length", "Precision", "Scale", "AllowsNull", "DefaultValue", "AutoIncrement", "AllowUpdateAPI", "IsVirtual", "IsComputed", "RelatedEntityID", "RelatedEntityFieldName", "IsNameField", "IncludeInUserSearchAPI", "IncludeRelatedEntityNameFieldInBaseView", "DefaultInView", "IsPrimaryKey", "IsUnique", "RelatedEntityDisplayType", "__mj_CreatedAt", "__mj_UpdatedAt") VALUES ('42cb99dc-8808-4841-b796-44342b63319d', '890AE739-1A57-4070-9358-D1788CC2C4C0' /* Entity: MJ_BizApps_Forms: Form Uploads */, 100002, 'FileID', 'File ID', 'The uploaded file', 'uniqueidentifier', 16, 0, 0, FALSE, NULL, FALSE, TRUE, FALSE, FALSE, '29248F34-2837-EF11-86D4-6045BDEE16E6', 'ID', FALSE, FALSE, TRUE, FALSE, FALSE, TRUE, 'Search', NOW(), NOW());
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM "__mj"."EntityField" WHERE "ID" = '1e1b7555-7da3-4ebc-82f9-69cfb6054381' OR ("EntityID" = '890AE739-1A57-4070-9358-D1788CC2C4C0' AND "Name" = 'DistributionID')) THEN
    INSERT INTO "__mj"."EntityField" ("ID", "EntityID", "Sequence", "Name", "DisplayName", "Description", "Type", "Length", "Precision", "Scale", "AllowsNull", "DefaultValue", "AutoIncrement", "AllowUpdateAPI", "IsVirtual", "IsComputed", "RelatedEntityID", "RelatedEntityFieldName", "IsNameField", "IncludeInUserSearchAPI", "IncludeRelatedEntityNameFieldInBaseView", "DefaultInView", "IsPrimaryKey", "IsUnique", "RelatedEntityDisplayType", "__mj_CreatedAt", "__mj_UpdatedAt") VALUES ('1e1b7555-7da3-4ebc-82f9-69cfb6054381', '890AE739-1A57-4070-9358-D1788CC2C4C0' /* Entity: MJ_BizApps_Forms: Form Uploads */, 100003, 'DistributionID', 'Distribution ID', 'The distribution the upload was made through. The hard scope every provenance check enforces', 'uniqueidentifier', 16, 0, 0, FALSE, NULL, FALSE, TRUE, FALSE, FALSE, '1FC60BDA-25B8-473B-ACE5-1238670D3535', 'ID', FALSE, FALSE, TRUE, FALSE, FALSE, FALSE, 'Search', NOW(), NOW());
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM "__mj"."EntityField" WHERE "ID" = '6130fd61-5262-4eaa-98bd-43b98941012c' OR ("EntityID" = '890AE739-1A57-4070-9358-D1788CC2C4C0' AND "Name" = 'FormID')) THEN
    INSERT INTO "__mj"."EntityField" ("ID", "EntityID", "Sequence", "Name", "DisplayName", "Description", "Type", "Length", "Precision", "Scale", "AllowsNull", "DefaultValue", "AutoIncrement", "AllowUpdateAPI", "IsVirtual", "IsComputed", "RelatedEntityID", "RelatedEntityFieldName", "IsNameField", "IncludeInUserSearchAPI", "IncludeRelatedEntityNameFieldInBaseView", "DefaultInView", "IsPrimaryKey", "IsUnique", "RelatedEntityDisplayType", "__mj_CreatedAt", "__mj_UpdatedAt") VALUES ('6130fd61-5262-4eaa-98bd-43b98941012c', '890AE739-1A57-4070-9358-D1788CC2C4C0' /* Entity: MJ_BizApps_Forms: Form Uploads */, 100004, 'FormID', 'Form ID', 'The form the distribution belonged to at upload time, denormalized so the record survives a distribution being repointed', 'uniqueidentifier', 16, 0, 0, FALSE, NULL, FALSE, TRUE, FALSE, FALSE, 'C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8', 'ID', FALSE, FALSE, TRUE, FALSE, FALSE, FALSE, 'Search', NOW(), NOW());
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM "__mj"."EntityField" WHERE "ID" = '746f2f72-c1f6-4f4a-9da6-60fa354d6c6e' OR ("EntityID" = '890AE739-1A57-4070-9358-D1788CC2C4C0' AND "Name" = 'QuestionID')) THEN
    INSERT INTO "__mj"."EntityField" ("ID", "EntityID", "Sequence", "Name", "DisplayName", "Description", "Type", "Length", "Precision", "Scale", "AllowsNull", "DefaultValue", "AutoIncrement", "AllowUpdateAPI", "IsVirtual", "IsComputed", "RelatedEntityID", "RelatedEntityFieldName", "IsNameField", "IncludeInUserSearchAPI", "IncludeRelatedEntityNameFieldInBaseView", "DefaultInView", "IsPrimaryKey", "IsUnique", "RelatedEntityDisplayType", "__mj_CreatedAt", "__mj_UpdatedAt") VALUES ('746f2f72-c1f6-4f4a-9da6-60fa354d6c6e', '890AE739-1A57-4070-9358-D1788CC2C4C0' /* Entity: MJ_BizApps_Forms: Form Uploads */, 100005, 'QuestionID', 'Question ID', 'The question the file answers', 'uniqueidentifier', 16, 0, 0, TRUE, NULL, FALSE, TRUE, FALSE, FALSE, 'C396B99F-0677-47F8-BAEF-BCB08DE5CF97', 'ID', FALSE, FALSE, TRUE, FALSE, FALSE, FALSE, 'Search', NOW(), NOW());
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM "__mj"."EntityField" WHERE "ID" = 'db577f23-8a40-4db1-9ecf-664dd79836c8' OR ("EntityID" = '890AE739-1A57-4070-9358-D1788CC2C4C0' AND "Name" = 'ResponseDraftID')) THEN
    INSERT INTO "__mj"."EntityField" ("ID", "EntityID", "Sequence", "Name", "DisplayName", "Description", "Type", "Length", "Precision", "Scale", "AllowsNull", "DefaultValue", "AutoIncrement", "AllowUpdateAPI", "IsVirtual", "IsComputed", "RelatedEntityID", "RelatedEntityFieldName", "IsNameField", "IncludeInUserSearchAPI", "IncludeRelatedEntityNameFieldInBaseView", "DefaultInView", "IsPrimaryKey", "IsUnique", "RelatedEntityDisplayType", "__mj_CreatedAt", "__mj_UpdatedAt") VALUES ('db577f23-8a40-4db1-9ecf-664dd79836c8', '890AE739-1A57-4070-9358-D1788CC2C4C0' /* Entity: MJ_BizApps_Forms: Form Uploads */, 100006, 'ResponseDraftID', 'Response Draft ID', 'The client-minted response id the upload was made for. The primary correlation key, because the anonymous session id is documented to be blank in otherwise valid flows', 'uniqueidentifier', 16, 0, 0, TRUE, NULL, FALSE, TRUE, FALSE, FALSE, NULL, NULL, FALSE, FALSE, FALSE, FALSE, FALSE, FALSE, 'Search', NOW(), NOW());
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM "__mj"."EntityField" WHERE "ID" = '467428dc-3a6e-4ced-a0ea-eeab2c7ecedf' OR ("EntityID" = '890AE739-1A57-4070-9358-D1788CC2C4C0' AND "Name" = 'AnonymousSessionID')) THEN
    INSERT INTO "__mj"."EntityField" ("ID", "EntityID", "Sequence", "Name", "DisplayName", "Description", "Type", "Length", "Precision", "Scale", "AllowsNull", "DefaultValue", "AutoIncrement", "AllowUpdateAPI", "IsVirtual", "IsComputed", "RelatedEntityID", "RelatedEntityFieldName", "IsNameField", "IncludeInUserSearchAPI", "IncludeRelatedEntityNameFieldInBaseView", "DefaultInView", "IsPrimaryKey", "IsUnique", "RelatedEntityDisplayType", "__mj_CreatedAt", "__mj_UpdatedAt") VALUES ('467428dc-3a6e-4ced-a0ea-eeab2c7ecedf', '890AE739-1A57-4070-9358-D1788CC2C4C0' /* Entity: MJ_BizApps_Forms: Form Uploads */, 100007, 'AnonymousSessionID', 'Anonymous Session ID', 'The anonymous session id at upload time. A fallback correlation key; blank is tolerated', 'nvarchar', 510, 0, 0, TRUE, NULL, FALSE, TRUE, FALSE, FALSE, NULL, NULL, FALSE, FALSE, FALSE, FALSE, FALSE, FALSE, 'Search', NOW(), NOW());
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM "__mj"."EntityField" WHERE "ID" = '01b65515-ad70-413d-8917-4c2423341f15' OR ("EntityID" = '890AE739-1A57-4070-9358-D1788CC2C4C0' AND "Name" = 'UploadedByUserID')) THEN
    INSERT INTO "__mj"."EntityField" ("ID", "EntityID", "Sequence", "Name", "DisplayName", "Description", "Type", "Length", "Precision", "Scale", "AllowsNull", "DefaultValue", "AutoIncrement", "AllowUpdateAPI", "IsVirtual", "IsComputed", "RelatedEntityID", "RelatedEntityFieldName", "IsNameField", "IncludeInUserSearchAPI", "IncludeRelatedEntityNameFieldInBaseView", "DefaultInView", "IsPrimaryKey", "IsUnique", "RelatedEntityDisplayType", "__mj_CreatedAt", "__mj_UpdatedAt") VALUES ('01b65515-ad70-413d-8917-4c2423341f15', '890AE739-1A57-4070-9358-D1788CC2C4C0' /* Entity: MJ_BizApps_Forms: Form Uploads */, 100008, 'UploadedByUserID', 'Uploaded By User ID', 'The session principal that made the upload. Audit only — never a correlation key, since anonymous sessions share one user record', 'uniqueidentifier', 16, 0, 0, TRUE, NULL, FALSE, TRUE, FALSE, FALSE, 'E1238F34-2837-EF11-86D4-6045BDEE16E6', 'ID', FALSE, FALSE, TRUE, FALSE, FALSE, FALSE, 'Search', NOW(), NOW());
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM "__mj"."EntityField" WHERE "ID" = 'd8670159-ce1a-4bb1-98ae-eea73ad81a1a' OR ("EntityID" = '890AE739-1A57-4070-9358-D1788CC2C4C0' AND "Name" = 'ProviderKey')) THEN
    INSERT INTO "__mj"."EntityField" ("ID", "EntityID", "Sequence", "Name", "DisplayName", "Description", "Type", "Length", "Precision", "Scale", "AllowsNull", "DefaultValue", "AutoIncrement", "AllowUpdateAPI", "IsVirtual", "IsComputed", "RelatedEntityID", "RelatedEntityFieldName", "IsNameField", "IncludeInUserSearchAPI", "IncludeRelatedEntityNameFieldInBaseView", "DefaultInView", "IsPrimaryKey", "IsUnique", "RelatedEntityDisplayType", "__mj_CreatedAt", "__mj_UpdatedAt") VALUES ('d8670159-ce1a-4bb1-98ae-eea73ad81a1a', '890AE739-1A57-4070-9358-D1788CC2C4C0' /* Entity: MJ_BizApps_Forms: Form Uploads */, 100009, 'ProviderKey', 'Provider Key', 'Storage key of the file, so the Forms path prefix can be checked without loading the file row', 'nvarchar', 2000, 0, 0, TRUE, NULL, FALSE, TRUE, FALSE, FALSE, NULL, NULL, FALSE, FALSE, FALSE, FALSE, FALSE, FALSE, 'Search', NOW(), NOW());
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM "__mj"."EntityField" WHERE "ID" = '666f4e03-791c-4503-9bb0-357b39cf0b57' OR ("EntityID" = '890AE739-1A57-4070-9358-D1788CC2C4C0' AND "Name" = 'FileName')) THEN
    INSERT INTO "__mj"."EntityField" ("ID", "EntityID", "Sequence", "Name", "DisplayName", "Description", "Type", "Length", "Precision", "Scale", "AllowsNull", "DefaultValue", "AutoIncrement", "AllowUpdateAPI", "IsVirtual", "IsComputed", "RelatedEntityID", "RelatedEntityFieldName", "IsNameField", "IncludeInUserSearchAPI", "IncludeRelatedEntityNameFieldInBaseView", "DefaultInView", "IsPrimaryKey", "IsUnique", "RelatedEntityDisplayType", "__mj_CreatedAt", "__mj_UpdatedAt") VALUES ('666f4e03-791c-4503-9bb0-357b39cf0b57', '890AE739-1A57-4070-9358-D1788CC2C4C0' /* Entity: MJ_BizApps_Forms: Form Uploads */, 100010, 'FileName', 'File Name', 'Original sanitized filename', 'nvarchar', 1000, 0, 0, TRUE, NULL, FALSE, TRUE, FALSE, FALSE, NULL, NULL, FALSE, FALSE, FALSE, FALSE, FALSE, FALSE, 'Search', NOW(), NOW());
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM "__mj"."EntityField" WHERE "ID" = 'fe8fafbb-9c27-44f8-a2a0-91c95d39a23a' OR ("EntityID" = '890AE739-1A57-4070-9358-D1788CC2C4C0' AND "Name" = 'ContentType')) THEN
    INSERT INTO "__mj"."EntityField" ("ID", "EntityID", "Sequence", "Name", "DisplayName", "Description", "Type", "Length", "Precision", "Scale", "AllowsNull", "DefaultValue", "AutoIncrement", "AllowUpdateAPI", "IsVirtual", "IsComputed", "RelatedEntityID", "RelatedEntityFieldName", "IsNameField", "IncludeInUserSearchAPI", "IncludeRelatedEntityNameFieldInBaseView", "DefaultInView", "IsPrimaryKey", "IsUnique", "RelatedEntityDisplayType", "__mj_CreatedAt", "__mj_UpdatedAt") VALUES ('fe8fafbb-9c27-44f8-a2a0-91c95d39a23a', '890AE739-1A57-4070-9358-D1788CC2C4C0' /* Entity: MJ_BizApps_Forms: Form Uploads */, 100011, 'ContentType', 'Content Type', 'Stored content type', 'nvarchar', 510, 0, 0, TRUE, NULL, FALSE, TRUE, FALSE, FALSE, NULL, NULL, FALSE, FALSE, FALSE, FALSE, FALSE, FALSE, 'Search', NOW(), NOW());
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM "__mj"."EntityField" WHERE "ID" = 'f27a930f-26f8-428d-b1eb-5802efc78e5f' OR ("EntityID" = '890AE739-1A57-4070-9358-D1788CC2C4C0' AND "Name" = 'SizeBytes')) THEN
    INSERT INTO "__mj"."EntityField" ("ID", "EntityID", "Sequence", "Name", "DisplayName", "Description", "Type", "Length", "Precision", "Scale", "AllowsNull", "DefaultValue", "AutoIncrement", "AllowUpdateAPI", "IsVirtual", "IsComputed", "RelatedEntityID", "RelatedEntityFieldName", "IsNameField", "IncludeInUserSearchAPI", "IncludeRelatedEntityNameFieldInBaseView", "DefaultInView", "IsPrimaryKey", "IsUnique", "RelatedEntityDisplayType", "__mj_CreatedAt", "__mj_UpdatedAt") VALUES ('f27a930f-26f8-428d-b1eb-5802efc78e5f', '890AE739-1A57-4070-9358-D1788CC2C4C0' /* Entity: MJ_BizApps_Forms: Form Uploads */, 100012, 'SizeBytes', 'Size Bytes', 'Size in bytes', 'bigint', 8, 19, 0, TRUE, NULL, FALSE, TRUE, FALSE, FALSE, NULL, NULL, FALSE, FALSE, FALSE, FALSE, FALSE, FALSE, 'Search', NOW(), NOW());
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM "__mj"."EntityField" WHERE "ID" = 'c104492a-2da5-4627-bbae-6f25128be23d' OR ("EntityID" = '890AE739-1A57-4070-9358-D1788CC2C4C0' AND "Name" = 'Status')) THEN
    INSERT INTO "__mj"."EntityField" ("ID", "EntityID", "Sequence", "Name", "DisplayName", "Description", "Type", "Length", "Precision", "Scale", "AllowsNull", "DefaultValue", "AutoIncrement", "AllowUpdateAPI", "IsVirtual", "IsComputed", "RelatedEntityID", "RelatedEntityFieldName", "IsNameField", "IncludeInUserSearchAPI", "IncludeRelatedEntityNameFieldInBaseView", "DefaultInView", "IsPrimaryKey", "IsUnique", "RelatedEntityDisplayType", "__mj_CreatedAt", "__mj_UpdatedAt") VALUES ('c104492a-2da5-4627-bbae-6f25128be23d', '890AE739-1A57-4070-9358-D1788CC2C4C0' /* Entity: MJ_BizApps_Forms: Form Uploads */, 100013, 'Status', 'Status', 'Revoked means the upload was withdrawn or garbage-collected; a revoked row fails provenance', 'nvarchar', 40, 0, 0, FALSE, 'Active', FALSE, TRUE, FALSE, FALSE, NULL, NULL, FALSE, FALSE, FALSE, FALSE, FALSE, FALSE, 'Search', NOW(), NOW());
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM "__mj"."EntityField" WHERE "ID" = '452a1ee1-95e8-414f-b5c2-b651c8d6ce89' OR ("EntityID" = '890AE739-1A57-4070-9358-D1788CC2C4C0' AND "Name" = '__mj_CreatedAt')) THEN
    INSERT INTO "__mj"."EntityField" ("ID", "EntityID", "Sequence", "Name", "DisplayName", "Description", "Type", "Length", "Precision", "Scale", "AllowsNull", "DefaultValue", "AutoIncrement", "AllowUpdateAPI", "IsVirtual", "IsComputed", "RelatedEntityID", "RelatedEntityFieldName", "IsNameField", "IncludeInUserSearchAPI", "IncludeRelatedEntityNameFieldInBaseView", "DefaultInView", "IsPrimaryKey", "IsUnique", "RelatedEntityDisplayType", "__mj_CreatedAt", "__mj_UpdatedAt") VALUES ('452a1ee1-95e8-414f-b5c2-b651c8d6ce89', '890AE739-1A57-4070-9358-D1788CC2C4C0' /* Entity: MJ_BizApps_Forms: Form Uploads */, 100014, '__mj_CreatedAt', 'Created At', NULL, 'datetimeoffset', 10, 34, 7, FALSE, 'getutcdate()', FALSE, FALSE, FALSE, FALSE, NULL, NULL, FALSE, FALSE, FALSE, FALSE, FALSE, FALSE, 'Search', NOW(), NOW());
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM "__mj"."EntityField" WHERE "ID" = '65fddb3d-8ef1-4d0d-bacc-569312e8ddc6' OR ("EntityID" = '890AE739-1A57-4070-9358-D1788CC2C4C0' AND "Name" = '__mj_UpdatedAt')) THEN
    INSERT INTO "__mj"."EntityField" ("ID", "EntityID", "Sequence", "Name", "DisplayName", "Description", "Type", "Length", "Precision", "Scale", "AllowsNull", "DefaultValue", "AutoIncrement", "AllowUpdateAPI", "IsVirtual", "IsComputed", "RelatedEntityID", "RelatedEntityFieldName", "IsNameField", "IncludeInUserSearchAPI", "IncludeRelatedEntityNameFieldInBaseView", "DefaultInView", "IsPrimaryKey", "IsUnique", "RelatedEntityDisplayType", "__mj_CreatedAt", "__mj_UpdatedAt") VALUES ('65fddb3d-8ef1-4d0d-bacc-569312e8ddc6', '890AE739-1A57-4070-9358-D1788CC2C4C0' /* Entity: MJ_BizApps_Forms: Form Uploads */, 100015, '__mj_UpdatedAt', 'Updated At', NULL, 'datetimeoffset', 10, 34, 7, FALSE, 'getutcdate()', FALSE, FALSE, FALSE, FALSE, NULL, NULL, FALSE, FALSE, FALSE, FALSE, FALSE, FALSE, 'Search', NOW(), NOW());
  END IF;
END $$;

/* SQL text to update existing entity fields from schema */
/* SQL text to set default column width where needed */
/* SQL text to insert entity field value with ID 21c5eaf7-4dba-4717-9986-0f563aef9c53 */
INSERT INTO "__mj"."EntityFieldValue" (
  "ID",
  "EntityFieldID",
  "Sequence",
  "Value",
  "Code",
  "__mj_CreatedAt",
  "__mj_UpdatedAt"
)
VALUES
  (
    '21c5eaf7-4dba-4717-9986-0f563aef9c53',
    'C104492A-2DA5-4627-BBAE-6F25128BE23D',
    1,
    'Active',
    'Active',
    NOW(),
    NOW()
  );
/* SQL text to insert entity field value with ID 0ec13542-d3bd-40ce-b1bb-676235daa3f5 */
INSERT INTO "__mj"."EntityFieldValue" (
  "ID",
  "EntityFieldID",
  "Sequence",
  "Value",
  "Code",
  "__mj_CreatedAt",
  "__mj_UpdatedAt"
)
VALUES
  (
    '0ec13542-d3bd-40ce-b1bb-676235daa3f5',
    'C104492A-2DA5-4627-BBAE-6F25128BE23D',
    2,
    'Revoked',
    'Revoked',
    NOW(),
    NOW()
  );
/* SQL text to update ValueListType for entity field ID C104492A-2DA5-4627-BBAE-6F25128BE23D */
UPDATE "__mj"."EntityField" SET "ValueListType" = 'List'
WHERE
  "ID" = 'C104492A-2DA5-4627-BBAE-6F25128BE23D';
/* Create Entity Relationship: MJ_BizApps_Forms: Form Distributions -> MJ_BizApps_Forms: Form Uploads (One To Many via DistributionID) */;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM "__mj"."EntityRelationship" WHERE "ID" = '17c58082-ab7e-41f3-b898-b659eb732828') THEN
    INSERT INTO "__mj"."EntityRelationship" ("ID", "EntityID", "RelatedEntityID", "RelatedEntityJoinField", "Type", "BundleInAPI", "DisplayInForm", "Sequence", "__mj_CreatedAt", "__mj_UpdatedAt") VALUES ('17c58082-ab7e-41f3-b898-b659eb732828', '1FC60BDA-25B8-473B-ACE5-1238670D3535', '890AE739-1A57-4070-9358-D1788CC2C4C0', 'DistributionID', 'One To Many', TRUE, TRUE, 1, NOW(), NOW());
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM "__mj"."EntityRelationship" WHERE "ID" = '0e14af4a-72fe-43a7-bae7-b1ab9545e8d9') THEN
    INSERT INTO "__mj"."EntityRelationship" ("ID", "EntityID", "RelatedEntityID", "RelatedEntityJoinField", "Type", "BundleInAPI", "DisplayInForm", "Sequence", "__mj_CreatedAt", "__mj_UpdatedAt") VALUES ('0e14af4a-72fe-43a7-bae7-b1ab9545e8d9', 'E1238F34-2837-EF11-86D4-6045BDEE16E6', '890AE739-1A57-4070-9358-D1788CC2C4C0', 'UploadedByUserID', 'One To Many', TRUE, TRUE, 113, NOW(), NOW());
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM "__mj"."EntityRelationship" WHERE "ID" = '87910a4f-de28-41c0-b9b2-8be59909cf70') THEN
    INSERT INTO "__mj"."EntityRelationship" ("ID", "EntityID", "RelatedEntityID", "RelatedEntityJoinField", "Type", "BundleInAPI", "DisplayInForm", "Sequence", "__mj_CreatedAt", "__mj_UpdatedAt") VALUES ('87910a4f-de28-41c0-b9b2-8be59909cf70', '29248F34-2837-EF11-86D4-6045BDEE16E6', '890AE739-1A57-4070-9358-D1788CC2C4C0', 'FileID', 'One To Many', TRUE, TRUE, 10, NOW(), NOW());
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM "__mj"."EntityRelationship" WHERE "ID" = '82809106-4d66-4eb7-9d7a-29f2f131260f') THEN
    INSERT INTO "__mj"."EntityRelationship" ("ID", "EntityID", "RelatedEntityID", "RelatedEntityJoinField", "Type", "BundleInAPI", "DisplayInForm", "Sequence", "__mj_CreatedAt", "__mj_UpdatedAt") VALUES ('82809106-4d66-4eb7-9d7a-29f2f131260f', 'C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8', '890AE739-1A57-4070-9358-D1788CC2C4C0', 'FormID', 'One To Many', TRUE, TRUE, 8, NOW(), NOW());
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM "__mj"."EntityRelationship" WHERE "ID" = '76684696-dae3-4f4d-9247-d6de16af2d70') THEN
    INSERT INTO "__mj"."EntityRelationship" ("ID", "EntityID", "RelatedEntityID", "RelatedEntityJoinField", "Type", "BundleInAPI", "DisplayInForm", "Sequence", "__mj_CreatedAt", "__mj_UpdatedAt") VALUES ('76684696-dae3-4f4d-9247-d6de16af2d70', 'C396B99F-0677-47F8-BAEF-BCB08DE5CF97', '890AE739-1A57-4070-9358-D1788CC2C4C0', 'QuestionID', 'One To Many', TRUE, TRUE, 3, NOW(), NOW());
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM "__mj"."EntityField" WHERE "ID" = '44514475-afec-4b0f-931a-7ef6d29f9556' OR ("EntityID" = '890AE739-1A57-4070-9358-D1788CC2C4C0' AND "Name" = 'File')) THEN
    INSERT INTO "__mj"."EntityField" ("ID", "EntityID", "Sequence", "Name", "DisplayName", "Description", "Type", "Length", "Precision", "Scale", "AllowsNull", "DefaultValue", "AutoIncrement", "AllowUpdateAPI", "IsVirtual", "IsComputed", "RelatedEntityID", "RelatedEntityFieldName", "IsNameField", "IncludeInUserSearchAPI", "IncludeRelatedEntityNameFieldInBaseView", "DefaultInView", "IsPrimaryKey", "IsUnique", "RelatedEntityDisplayType", "__mj_CreatedAt", "__mj_UpdatedAt") VALUES ('44514475-afec-4b0f-931a-7ef6d29f9556', '890AE739-1A57-4070-9358-D1788CC2C4C0' /* Entity: MJ_BizApps_Forms: Form Uploads */, 100031, 'File', 'File', NULL, 'nvarchar', 1000, 0, 0, FALSE, NULL, FALSE, FALSE, TRUE, FALSE, NULL, NULL, FALSE, FALSE, FALSE, FALSE, FALSE, FALSE, 'Search', NOW(), NOW());
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM "__mj"."EntityField" WHERE "ID" = 'cd0bf4f2-cb1f-477a-990c-874648b2e8e5' OR ("EntityID" = '890AE739-1A57-4070-9358-D1788CC2C4C0' AND "Name" = 'Distribution')) THEN
    INSERT INTO "__mj"."EntityField" ("ID", "EntityID", "Sequence", "Name", "DisplayName", "Description", "Type", "Length", "Precision", "Scale", "AllowsNull", "DefaultValue", "AutoIncrement", "AllowUpdateAPI", "IsVirtual", "IsComputed", "RelatedEntityID", "RelatedEntityFieldName", "IsNameField", "IncludeInUserSearchAPI", "IncludeRelatedEntityNameFieldInBaseView", "DefaultInView", "IsPrimaryKey", "IsUnique", "RelatedEntityDisplayType", "__mj_CreatedAt", "__mj_UpdatedAt") VALUES ('cd0bf4f2-cb1f-477a-990c-874648b2e8e5', '890AE739-1A57-4070-9358-D1788CC2C4C0' /* Entity: MJ_BizApps_Forms: Form Uploads */, 100032, 'Distribution', 'Distribution', NULL, 'nvarchar', 510, 0, 0, FALSE, NULL, FALSE, FALSE, TRUE, FALSE, NULL, NULL, FALSE, FALSE, FALSE, FALSE, FALSE, FALSE, 'Search', NOW(), NOW());
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM "__mj"."EntityField" WHERE "ID" = 'e0f16358-d0c3-4b96-97aa-16b5b1e88ed2' OR ("EntityID" = '890AE739-1A57-4070-9358-D1788CC2C4C0' AND "Name" = 'Form')) THEN
    INSERT INTO "__mj"."EntityField" ("ID", "EntityID", "Sequence", "Name", "DisplayName", "Description", "Type", "Length", "Precision", "Scale", "AllowsNull", "DefaultValue", "AutoIncrement", "AllowUpdateAPI", "IsVirtual", "IsComputed", "RelatedEntityID", "RelatedEntityFieldName", "IsNameField", "IncludeInUserSearchAPI", "IncludeRelatedEntityNameFieldInBaseView", "DefaultInView", "IsPrimaryKey", "IsUnique", "RelatedEntityDisplayType", "__mj_CreatedAt", "__mj_UpdatedAt") VALUES ('e0f16358-d0c3-4b96-97aa-16b5b1e88ed2', '890AE739-1A57-4070-9358-D1788CC2C4C0' /* Entity: MJ_BizApps_Forms: Form Uploads */, 100033, 'Form', 'Form', NULL, 'nvarchar', 510, 0, 0, FALSE, NULL, FALSE, FALSE, TRUE, FALSE, NULL, NULL, FALSE, FALSE, FALSE, FALSE, FALSE, FALSE, 'Search', NOW(), NOW());
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM "__mj"."EntityField" WHERE "ID" = '06d26ec3-9c48-42e4-a77b-cda5b004eccd' OR ("EntityID" = '890AE739-1A57-4070-9358-D1788CC2C4C0' AND "Name" = 'UploadedByUser')) THEN
    INSERT INTO "__mj"."EntityField" ("ID", "EntityID", "Sequence", "Name", "DisplayName", "Description", "Type", "Length", "Precision", "Scale", "AllowsNull", "DefaultValue", "AutoIncrement", "AllowUpdateAPI", "IsVirtual", "IsComputed", "RelatedEntityID", "RelatedEntityFieldName", "IsNameField", "IncludeInUserSearchAPI", "IncludeRelatedEntityNameFieldInBaseView", "DefaultInView", "IsPrimaryKey", "IsUnique", "RelatedEntityDisplayType", "__mj_CreatedAt", "__mj_UpdatedAt") VALUES ('06d26ec3-9c48-42e4-a77b-cda5b004eccd', '890AE739-1A57-4070-9358-D1788CC2C4C0' /* Entity: MJ_BizApps_Forms: Form Uploads */, 100034, 'UploadedByUser', 'Uploaded By User', NULL, 'nvarchar', 200, 0, 0, TRUE, NULL, FALSE, FALSE, TRUE, FALSE, NULL, NULL, FALSE, FALSE, FALSE, FALSE, FALSE, FALSE, 'Search', NOW(), NOW());
  END IF;
END $$;

-- ===================== CodeGen (native PG, baked) =====================

-- ============================================================
-- PostgreSQL Generated SQL for Entity: MJ_BizApps_Forms: Form Uploads
-- Item: Index for Foreign Keys
-- ============================================================
CREATE INDEX IF NOT EXISTS "idx_auto_mj_fkey_form_upload_file_id"
    ON "__mj_bizappsforms"."FormUpload" ("FileID");

CREATE INDEX IF NOT EXISTS "idx_auto_mj_fkey_form_upload_distribution_id"
    ON "__mj_bizappsforms"."FormUpload" ("DistributionID");

CREATE INDEX IF NOT EXISTS "idx_auto_mj_fkey_form_upload_form_id"
    ON "__mj_bizappsforms"."FormUpload" ("FormID");

CREATE INDEX IF NOT EXISTS "idx_auto_mj_fkey_form_upload_question_id"
    ON "__mj_bizappsforms"."FormUpload" ("QuestionID");

CREATE INDEX IF NOT EXISTS "idx_auto_mj_fkey_form_upload_uploaded_by_user_id"
    ON "__mj_bizappsforms"."FormUpload" ("UploadedByUserID");

-- ============================================================
-- PostgreSQL Generated SQL for Entity: MJ_BizApps_Forms: Form Uploads
-- Item: vwFormUploads
-- ============================================================

------------------------------------------------------------
----- BASE VIEW FOR ENTITY:      MJ_BizApps_Forms: Form Uploads
-----               SCHEMA:      __mj_bizappsforms
-----               BASE TABLE:  FormUpload
-----               PRIMARY KEY: ID
------------------------------------------------------------
DO $vw_regen$
DECLARE
  vsql CONSTANT TEXT := $vsql$CREATE OR REPLACE VIEW "__mj_bizappsforms"."vwFormUploads"
AS
SELECT
    f.*,
    MJFile_FileID."Name" AS "File",
    mjbizappsformsFormDistribution_DistributionID."Name" AS "Distribution",
    mjbizappsformsForm_FormID."Name" AS "Form",
    MJUser_UploadedByUserID."Name" AS "UploadedByUser"
FROM
    "__mj_bizappsforms"."FormUpload" AS f
INNER JOIN
    "__mj"."File" AS MJFile_FileID
  ON
    "f"."FileID" = MJFile_FileID."ID"
INNER JOIN
    "__mj_bizappsforms"."FormDistribution" AS mjbizappsformsFormDistribution_DistributionID
  ON
    "f"."DistributionID" = mjbizappsformsFormDistribution_DistributionID."ID"
INNER JOIN
    "__mj_bizappsforms"."Form" AS mjbizappsformsForm_FormID
  ON
    "f"."FormID" = mjbizappsformsForm_FormID."ID"
LEFT OUTER JOIN
    "__mj"."User" AS MJUser_UploadedByUserID
  ON
    "f"."UploadedByUserID" = MJUser_UploadedByUserID."ID"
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
        AND tc.relname = 'vwFormUploads'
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
                           AND tc.relname = 'vwFormUploads'
                           AND tc.relkind IN ('v', 'm')))
        AND (pp.prorettype = c.reltype
             OR EXISTS (SELECT 1 FROM pg_depend d
                        WHERE d.classid = 'pg_proc'::regclass
                          AND d.objid = pp.oid
                          AND d.refobjid = c.oid))
  );

  DROP VIEW IF EXISTS "__mj_bizappsforms"."vwFormUploads" CASCADE;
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
GRANT SELECT ON "__mj_bizappsforms"."vwFormUploads" TO "cdp_UI";
GRANT SELECT ON "__mj_bizappsforms"."vwFormUploads" TO "cdp_Developer";
GRANT SELECT ON "__mj_bizappsforms"."vwFormUploads" TO "cdp_Integration";

-- ============================================================
-- PostgreSQL Generated SQL for Entity: MJ_BizApps_Forms: Form Uploads
-- Item: spCreateFormUpload
-- ============================================================

------------------------------------------------------------
----- CREATE FUNCTION FOR FormUpload
------------------------------------------------------------
DO $do$
DECLARE r RECORD;
BEGIN
    FOR r IN SELECT oid::regprocedure AS sig
             FROM pg_proc
             WHERE proname = 'spCreateFormUpload'
               AND pronamespace = '__mj_bizappsforms'::regnamespace
    LOOP
        EXECUTE 'DROP FUNCTION ' || r.sig::text;
    END LOOP;
END
$do$;

CREATE OR REPLACE FUNCTION "__mj_bizappsforms"."spCreateFormUpload"(
    p_id UUID DEFAULT NULL,
    p_fileid UUID DEFAULT NULL,
    p_distributionid UUID DEFAULT NULL,
    p_formid UUID DEFAULT NULL,
    p_questionid_clear boolean DEFAULT false,
    p_questionid UUID DEFAULT NULL,
    p_responsedraftid_clear boolean DEFAULT false,
    p_responsedraftid UUID DEFAULT NULL,
    p_anonymoussessionid_clear boolean DEFAULT false,
    p_anonymoussessionid varchar(255) DEFAULT NULL,
    p_uploadedbyuserid_clear boolean DEFAULT false,
    p_uploadedbyuserid UUID DEFAULT NULL,
    p_providerkey_clear boolean DEFAULT false,
    p_providerkey varchar(1000) DEFAULT NULL,
    p_filename_clear boolean DEFAULT false,
    p_filename varchar(500) DEFAULT NULL,
    p_contenttype_clear boolean DEFAULT false,
    p_contenttype varchar(255) DEFAULT NULL,
    p_sizebytes_clear boolean DEFAULT false,
    p_sizebytes bigint DEFAULT NULL,
    p_status varchar(20) DEFAULT NULL
) RETURNS SETOF "__mj_bizappsforms"."vwFormUploads" AS $$
DECLARE
    v_new_id UUID;
BEGIN
    v_new_id := COALESCE(p_id, gen_random_uuid());
    INSERT INTO "__mj_bizappsforms"."FormUpload"
        (
            "ID",
            "FileID",
                "DistributionID",
                "FormID",
                "QuestionID",
                "ResponseDraftID",
                "AnonymousSessionID",
                "UploadedByUserID",
                "ProviderKey",
                "FileName",
                "ContentType",
                "SizeBytes",
                "Status"
        )
    VALUES
        (
            v_new_id,
            p_fileid,
                p_distributionid,
                p_formid,
                CASE WHEN p_questionid_clear = true THEN NULL ELSE COALESCE(p_questionid, NULL) END,
                CASE WHEN p_responsedraftid_clear = true THEN NULL ELSE COALESCE(p_responsedraftid, NULL) END,
                CASE WHEN p_anonymoussessionid_clear = true THEN NULL ELSE COALESCE(p_anonymoussessionid, NULL) END,
                CASE WHEN p_uploadedbyuserid_clear = true THEN NULL ELSE COALESCE(p_uploadedbyuserid, NULL) END,
                CASE WHEN p_providerkey_clear = true THEN NULL ELSE COALESCE(p_providerkey, NULL) END,
                CASE WHEN p_filename_clear = true THEN NULL ELSE COALESCE(p_filename, NULL) END,
                CASE WHEN p_contenttype_clear = true THEN NULL ELSE COALESCE(p_contenttype, NULL) END,
                CASE WHEN p_sizebytes_clear = true THEN NULL ELSE COALESCE(p_sizebytes, NULL) END,
                COALESCE(p_status, 'Active')
        )
    ;

    RETURN QUERY
    SELECT * FROM "__mj_bizappsforms"."vwFormUploads"
    WHERE "ID" = v_new_id;
END;
$$ LANGUAGE plpgsql;
GRANT EXECUTE ON FUNCTION "__mj_bizappsforms"."spCreateFormUpload" TO "cdp_Developer";
GRANT EXECUTE ON FUNCTION "__mj_bizappsforms"."spCreateFormUpload" TO "cdp_Integration";


-- ============================================================
-- PostgreSQL Generated SQL for Entity: MJ_BizApps_Forms: Form Uploads
-- Item: spUpdateFormUpload
-- ============================================================

------------------------------------------------------------
----- UPDATE FUNCTION FOR FormUpload
------------------------------------------------------------
DO $do$
DECLARE r RECORD;
BEGIN
    FOR r IN SELECT oid::regprocedure AS sig
             FROM pg_proc
             WHERE proname = 'spUpdateFormUpload'
               AND pronamespace = '__mj_bizappsforms'::regnamespace
    LOOP
        EXECUTE 'DROP FUNCTION ' || r.sig::text;
    END LOOP;
END
$do$;

CREATE OR REPLACE FUNCTION "__mj_bizappsforms"."spUpdateFormUpload"(
    p_id UUID,
    p_fileid UUID DEFAULT NULL,
    p_distributionid UUID DEFAULT NULL,
    p_formid UUID DEFAULT NULL,
    p_questionid_clear boolean DEFAULT false,
    p_questionid UUID DEFAULT NULL,
    p_responsedraftid_clear boolean DEFAULT false,
    p_responsedraftid UUID DEFAULT NULL,
    p_anonymoussessionid_clear boolean DEFAULT false,
    p_anonymoussessionid varchar(255) DEFAULT NULL,
    p_uploadedbyuserid_clear boolean DEFAULT false,
    p_uploadedbyuserid UUID DEFAULT NULL,
    p_providerkey_clear boolean DEFAULT false,
    p_providerkey varchar(1000) DEFAULT NULL,
    p_filename_clear boolean DEFAULT false,
    p_filename varchar(500) DEFAULT NULL,
    p_contenttype_clear boolean DEFAULT false,
    p_contenttype varchar(255) DEFAULT NULL,
    p_sizebytes_clear boolean DEFAULT false,
    p_sizebytes bigint DEFAULT NULL,
    p_status varchar(20) DEFAULT NULL
) RETURNS SETOF "__mj_bizappsforms"."vwFormUploads" AS $$
DECLARE
    v_updated_count INTEGER;
BEGIN
    UPDATE "__mj_bizappsforms"."FormUpload"
    SET
        "FileID" = COALESCE(p_fileid, "FileID"),
        "DistributionID" = COALESCE(p_distributionid, "DistributionID"),
        "FormID" = COALESCE(p_formid, "FormID"),
        "QuestionID" = CASE WHEN p_questionid_clear = true THEN NULL ELSE COALESCE(p_questionid, "QuestionID") END,
        "ResponseDraftID" = CASE WHEN p_responsedraftid_clear = true THEN NULL ELSE COALESCE(p_responsedraftid, "ResponseDraftID") END,
        "AnonymousSessionID" = CASE WHEN p_anonymoussessionid_clear = true THEN NULL ELSE COALESCE(p_anonymoussessionid, "AnonymousSessionID") END,
        "UploadedByUserID" = CASE WHEN p_uploadedbyuserid_clear = true THEN NULL ELSE COALESCE(p_uploadedbyuserid, "UploadedByUserID") END,
        "ProviderKey" = CASE WHEN p_providerkey_clear = true THEN NULL ELSE COALESCE(p_providerkey, "ProviderKey") END,
        "FileName" = CASE WHEN p_filename_clear = true THEN NULL ELSE COALESCE(p_filename, "FileName") END,
        "ContentType" = CASE WHEN p_contenttype_clear = true THEN NULL ELSE COALESCE(p_contenttype, "ContentType") END,
        "SizeBytes" = CASE WHEN p_sizebytes_clear = true THEN NULL ELSE COALESCE(p_sizebytes, "SizeBytes") END,
        "Status" = COALESCE(p_status, "Status")
    WHERE
        "ID" = p_id;

    GET DIAGNOSTICS v_updated_count = ROW_COUNT;

    IF v_updated_count = 0 THEN
        -- Nothing was updated, return empty result set
        RETURN;
    END IF;

    -- Return the updated record from the base view
    RETURN QUERY
    SELECT * FROM "__mj_bizappsforms"."vwFormUploads"
    WHERE "ID" = p_id;
END;
$$ LANGUAGE plpgsql;
GRANT EXECUTE ON FUNCTION "__mj_bizappsforms"."spUpdateFormUpload" TO "cdp_Developer";
GRANT EXECUTE ON FUNCTION "__mj_bizappsforms"."spUpdateFormUpload" TO "cdp_Integration";


------------------------------------------------------------
----- TRIGGER FOR __mj_UpdatedAt field for the FormUpload table
------------------------------------------------------------
CREATE OR REPLACE FUNCTION "__mj_bizappsforms"."fn_trg_update_form_upload"()
RETURNS TRIGGER AS $$
BEGIN
    NEW."__mj_UpdatedAt" := NOW() AT TIME ZONE 'UTC';
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS "trg_update_form_upload" ON "__mj_bizappsforms"."FormUpload";

CREATE TRIGGER "trg_update_form_upload"
BEFORE UPDATE ON "__mj_bizappsforms"."FormUpload"
FOR EACH ROW
EXECUTE FUNCTION "__mj_bizappsforms"."fn_trg_update_form_upload"();



-- ============================================================
-- PostgreSQL Generated SQL for Entity: MJ_BizApps_Forms: Form Uploads
-- Item: spDeleteFormUpload
-- ============================================================

------------------------------------------------------------
----- DELETE FUNCTION FOR FormUpload
------------------------------------------------------------
DO $do$
DECLARE r RECORD;
BEGIN
    FOR r IN SELECT oid::regprocedure AS sig
             FROM pg_proc
             WHERE proname = 'spDeleteFormUpload'
               AND pronamespace = '__mj_bizappsforms'::regnamespace
    LOOP
        EXECUTE 'DROP FUNCTION ' || r.sig::text;
    END LOOP;
END
$do$;

CREATE OR REPLACE FUNCTION "__mj_bizappsforms"."spDeleteFormUpload"(
    p_id UUID
) RETURNS TABLE("ID" UUID) AS $$
#variable_conflict use_column
DECLARE
    v_affected_count INTEGER;
BEGIN

    DELETE FROM "__mj_bizappsforms"."FormUpload"
    WHERE "ID" = p_id;

    GET DIAGNOSTICS v_affected_count = ROW_COUNT;

    IF v_affected_count = 0 THEN
        RETURN QUERY SELECT NULL::UUID AS "ID";
    ELSE
        RETURN QUERY SELECT p_id AS "ID";
    END IF;
END;
$$ LANGUAGE plpgsql;
GRANT EXECUTE ON FUNCTION "__mj_bizappsforms"."spDeleteFormUpload" TO "cdp_Developer";
GRANT EXECUTE ON FUNCTION "__mj_bizappsforms"."spDeleteFormUpload" TO "cdp_Integration";
