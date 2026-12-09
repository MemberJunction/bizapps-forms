-- ============================================================================
-- MemberJunction PostgreSQL Migration — V202610172100__v0.16.x__Form_Automation_Event_Outbox.sql
-- Split-and-regenerate with INLINE NATIVE CodeGen baking: hand-written DDL transpiled
-- (AST dialect), metadata DML inline, and CodeGen objects (views/sprocs/triggers/grants)
-- baked natively from `mj codegen`. Applies standalone via `mj migrate` — no deploy codegen.
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS "pgcrypto";
CREATE SCHEMA IF NOT EXISTS __mj_bizappsforms;
SET search_path TO __mj_bizappsforms, public;
SET standard_conforming_strings = on;

/* ============================================================================================= */
/* MJ Forms v0.16.x — the on-submit automation outbox (#303) */
/* ============================================================================================= */
/* WHY. A submitted response's automations must run even if the process that saved it dies a */
/* millisecond later. The submit path used to fire them on a detached promise, which a restart lost */
/* for good. The response and the work it owes now commit TOGETHER: the submit transaction inserts */
/* one `FormAutomationEvent` row per owed run (one per final submit; one per partial save of a */
/* version with OnPartial steps), and a drain claims and runs those rows after commit — at once, */
/* from the submitting process, and every 30 seconds from a scheduled job as the safety net. */
/* WHY A TABLE OF ITS OWN, not pending `FormAutomationRun` rows: `FormAutomationRun.FormAutomationID` */
/* is NOT NULL, so a form that runs the four legacy on-submit hooks has no automation row to name, and */
/* which steps fire is decided from the published snapshot AFTER the save. One event per save is what */
/* the transaction can write without deciding any of that. */
/* SHAPE. */
/*   * `Status` is the claim state machine: Pending → Running → Complete, or back to Pending with a */
/*     later `NextAttemptAt` (retry), or DeadLetter (a final submit that cannot succeed) / Abandoned */
/*     (a partial save that cannot; it must never block the final behind it). */
/*   * `LockedBy` / `LockedUntil` are the lease: a run in flight renews it, a drain that dies mid-run */
/*     leaves a Running row whose lease expires, and the next drain reclaims it. Settling and renewing */
/*     are fenced on `LockedBy`. */
/*   * `IsReplay` is set by an operator who re-queues a DeadLetter event, so the run reopens the */
/*     steps that dead-lettering closed. */
/*   * `UQ_FormAutomationEvent_Final`: a response completes once, so it owes at most one OnComplete */
/*     event. The submit path writes one only for the save that newly completed the row, so the */
/*     index firing means that invariant broke: the save is refused and its transaction rolls back. */
/*   * `IX_FormAutomationEvent_Due` serves the claim's `Status` + `NextAttemptAt` scan. */
/*   * `FormAutomationRun.FormAutomationEventID`: the event a run belongs to — a run is the step's */
/*     idempotency record, so a re-run of the same event re-runs only steps with no terminal run for */
/*     it. NULL on runs written before this column. A real foreign key: an event is never purged */
/*     before the runs that name it. */
/* PostgreSQL: no twin. `migrations-pg/` is a converted mirror that stops at v0.8.x (its README). */
/* ============================================================================================= */
CREATE TABLE "__mj_bizappsforms"."FormAutomationEvent" (
  "ID" UUID NOT NULL DEFAULT GEN_RANDOM_UUID(),
  "FormResponseID" UUID NOT NULL,
  "Trigger" VARCHAR(20) NOT NULL,
  "PartialSaveKey" VARCHAR(64) NULL,
  "Status" VARCHAR(20) NOT NULL DEFAULT 'Pending',
  "AttemptCount" INT NOT NULL DEFAULT 0,
  "NextAttemptAt" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  "LockedBy" VARCHAR(100) NULL,
  "LockedUntil" TIMESTAMPTZ NULL,
  "IsReplay" BOOLEAN NOT NULL DEFAULT FALSE,
  "LastError" TEXT NULL,
  "CompletedAt" TIMESTAMPTZ NULL,
  CONSTRAINT "PK_FormAutomationEvent" PRIMARY KEY ("ID"),
  CONSTRAINT "FK_FormAutomationEvent_Response" FOREIGN KEY ("FormResponseID") REFERENCES "__mj_bizappsforms"."FormResponse" (
    "ID"
  ),
  CONSTRAINT "CK_FormAutomationEvent_Trigger" CHECK ("Trigger" IN ('OnComplete', 'OnPartial')),
  CONSTRAINT "CK_FormAutomationEvent_Status" CHECK ("Status" IN ('Pending', 'Running', 'Complete', 'DeadLetter', 'Abandoned')),
  CONSTRAINT "CK_FormAutomationEvent_PartialSaveKey" CHECK ((
    "Trigger" = 'OnPartial' AND NOT "PartialSaveKey" IS NULL
  )
  OR (
    "Trigger" = 'OnComplete' AND "PartialSaveKey" IS NULL
  ))
);

CREATE UNIQUE INDEX "UQ_FormAutomationEvent_Final" ON "__mj_bizappsforms"."FormAutomationEvent"("FormResponseID")
WHERE
  "Trigger" = 'OnComplete';

CREATE INDEX "IX_FormAutomationEvent_Due" ON "__mj_bizappsforms"."FormAutomationEvent"("Status", "NextAttemptAt") INCLUDE ("FormResponseID", "LockedUntil");

ALTER TABLE "__mj_bizappsforms"."FormAutomationRun"
  ADD COLUMN "FormAutomationEventID" UUID NULL CONSTRAINT "FK_FormAutomationRun_Event" REFERENCES "__mj_bizappsforms"."FormAutomationEvent" (
    "ID"
  );

COMMENT ON TABLE __mj_bizappsforms."FormAutomationEvent" IS 'The on-submit automation outbox: one row per run a response save owes (one per final submit, one per partial save of a version with OnPartial steps), written in the save''s own transaction and claimed by the automation drain after commit';

COMMENT ON COLUMN __mj_bizappsforms."FormAutomationEvent"."FormResponseID" IS 'The response whose save owes this run';

COMMENT ON COLUMN __mj_bizappsforms."FormAutomationEvent"."Trigger" IS 'Which save this event announces, and so which steps it runs: OnComplete (the final submit) or OnPartial (a partial save)';

COMMENT ON COLUMN __mj_bizappsforms."FormAutomationEvent"."PartialSaveKey" IS 'OnPartial only: a hash of the answers the partial save stored, so an autosave that changed nothing since the previous partial event queues no second run';

COMMENT ON COLUMN __mj_bizappsforms."FormAutomationEvent"."Status" IS 'Pending (waiting for a drain), Running (claimed under a lease), Complete, DeadLetter (a final submit that cannot succeed; an operator may re-queue it) or Abandoned (a partial save that cannot; never blocks the final)';

COMMENT ON COLUMN __mj_bizappsforms."FormAutomationEvent"."AttemptCount" IS 'How many times a drain has claimed this event; the drain gives up after its attempt cap';

COMMENT ON COLUMN __mj_bizappsforms."FormAutomationEvent"."NextAttemptAt" IS 'The earliest time a drain may claim this Pending event: the save time, then later after each retryable failure (exponential backoff)';

COMMENT ON COLUMN __mj_bizappsforms."FormAutomationEvent"."LockedBy" IS 'The drain that holds the current lease; settling the event is refused to any other drain';

COMMENT ON COLUMN __mj_bizappsforms."FormAutomationEvent"."LockedUntil" IS 'When the current lease expires; a Running event past it is reclaimed by the next drain';

COMMENT ON COLUMN __mj_bizappsforms."FormAutomationEvent"."IsReplay" IS 'Set by an operator who re-queues a DeadLetter event, so its next run reopens the steps dead-lettering closed; cleared when the run settles';

COMMENT ON COLUMN __mj_bizappsforms."FormAutomationEvent"."LastError" IS 'Why the last attempt did not complete, as a fixed sentence; provider detail goes to the server log only';

COMMENT ON COLUMN __mj_bizappsforms."FormAutomationEvent"."CompletedAt" IS 'When the event reached Complete, DeadLetter or Abandoned';

COMMENT ON COLUMN __mj_bizappsforms."FormAutomationRun"."FormAutomationEventID" IS 'The outbox event whose drain ran this step: the run''s identity for at-least-once delivery. A re-run of the same event re-runs only the steps with no terminal run carrying it, and reuses a step''s open row. NULL on runs written before this column';

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM "__mj"."Entity" WHERE "BaseTable" = 'FormAutomationEvent' AND "SchemaName" = '__mj_bizappsforms') THEN
    /* SQL generated to create new entity MJ_BizApps_Forms: Form Automation Events */ INSERT INTO "__mj"."Entity" ("ID", "Name", "DisplayName", "Description", "NameSuffix", "BaseTable", "BaseView", "SchemaName", "IncludeInAPI", "AllowUserSearchAPI", "AllowCaching", "TrackRecordChanges", "AuditRecordAccess", "AuditViewRuns", "AllowAllRowsAPI", "AllowCreateAPI", "AllowUpdateAPI", "AllowDeleteAPI", "UserViewMaxRows", "__mj_CreatedAt", "__mj_UpdatedAt") VALUES ('0dba2ee2-89f7-4120-bd1b-7aa3672b7def', 'MJ_BizApps_Forms: Form Automation Events', 'Form Automation Events', 'The on-submit automation outbox: one row per run a response save owes (one per final submit, one per partial save of a version with OnPartial steps), written in the save''s own transaction and claimed by the automation drain after commit', NULL, 'FormAutomationEvent', 'vwFormAutomationEvents', '__mj_bizappsforms', TRUE, TRUE, FALSE, TRUE, FALSE, FALSE, FALSE, TRUE, TRUE, TRUE, 1000, NOW(), NOW());
/* SQL generated to add new entity MJ_BizApps_Forms: Form Automation Events to application ID: 'C2B2D4AF-0FC5-4301-A4FD-D59731AF33C8' */ INSERT INTO "__mj"."ApplicationEntity" ("ApplicationID", "EntityID", "Sequence", "__mj_CreatedAt", "__mj_UpdatedAt") VALUES ('C2B2D4AF-0FC5-4301-A4FD-D59731AF33C8', '0dba2ee2-89f7-4120-bd1b-7aa3672b7def', (SELECT COALESCE(MAX("Sequence"), 0) + 1 FROM "__mj"."ApplicationEntity" WHERE "ApplicationID" = 'C2B2D4AF-0FC5-4301-A4FD-D59731AF33C8'), NOW(), NOW());
/* SQL generated to add new permission for entity MJ_BizApps_Forms: Form Automation Events for role UI */ INSERT INTO "__mj"."EntityPermission" ("EntityID", "RoleID", "Type", "CanRead", "CanCreate", "CanUpdate", "CanDelete", "__mj_CreatedAt", "__mj_UpdatedAt") VALUES (CAST('0dba2ee2-89f7-4120-bd1b-7aa3672b7def' AS UUID), CAST('E0AFCCEC-6A37-EF11-86D4-000D3A4E707E' AS UUID), 'Allow', TRUE, FALSE, FALSE, FALSE, NOW(), NOW());
/* SQL generated to add new permission for entity MJ_BizApps_Forms: Form Automation Events for role Developer */ INSERT INTO "__mj"."EntityPermission" ("EntityID", "RoleID", "Type", "CanRead", "CanCreate", "CanUpdate", "CanDelete", "__mj_CreatedAt", "__mj_UpdatedAt") VALUES (CAST('0dba2ee2-89f7-4120-bd1b-7aa3672b7def' AS UUID), CAST('DEAFCCEC-6A37-EF11-86D4-000D3A4E707E' AS UUID), 'Allow', TRUE, TRUE, TRUE, TRUE, NOW(), NOW());
/* SQL generated to add new permission for entity MJ_BizApps_Forms: Form Automation Events for role Integration */ INSERT INTO "__mj"."EntityPermission" ("EntityID", "RoleID", "Type", "CanRead", "CanCreate", "CanUpdate", "CanDelete", "__mj_CreatedAt", "__mj_UpdatedAt") VALUES (CAST('0dba2ee2-89f7-4120-bd1b-7aa3672b7def' AS UUID), CAST('DFAFCCEC-6A37-EF11-86D4-000D3A4E707E' AS UUID), 'Allow', TRUE, TRUE, TRUE, TRUE, NOW(), NOW());
  END IF;
END $$;

ALTER TABLE "__mj_bizappsforms"."FormAutomationEvent"
ADD COLUMN "__mj_CreatedAt" TIMESTAMPTZ NULL /* SQL text to add special date field __mj_CreatedAt to entity __mj_bizappsforms.FormAutomationEvent */;

/* SQL text to add special date field __mj_CreatedAt to entity __mj_bizappsforms.FormAutomationEvent */
UPDATE "__mj_bizappsforms"."FormAutomationEvent" SET "__mj_CreatedAt" = NOW()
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
    WHERE tc.relname = 'FormAutomationEvent' AND a.attname = '__mj_CreatedAt'
  LOOP
    EXECUTE format('DROP VIEW IF EXISTS %I.%I CASCADE', r.sch, r.vw);
  END LOOP;
END $$;
ALTER TABLE "__mj_bizappsforms"."FormAutomationEvent" ALTER COLUMN "__mj_CreatedAt" TYPE TIMESTAMPTZ, ALTER COLUMN "__mj_CreatedAt" SET NOT NULL;

ALTER TABLE "__mj_bizappsforms"."FormAutomationEvent" ALTER COLUMN "__mj_CreatedAt" SET DEFAULT NOW();

ALTER TABLE "__mj_bizappsforms"."FormAutomationEvent"
ADD COLUMN "__mj_UpdatedAt" TIMESTAMPTZ NULL /* SQL text to add special date field __mj_UpdatedAt to entity __mj_bizappsforms.FormAutomationEvent */;

/* SQL text to add special date field __mj_UpdatedAt to entity __mj_bizappsforms.FormAutomationEvent */
UPDATE "__mj_bizappsforms"."FormAutomationEvent" SET "__mj_UpdatedAt" = NOW()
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
    WHERE tc.relname = 'FormAutomationEvent' AND a.attname = '__mj_UpdatedAt'
  LOOP
    EXECUTE format('DROP VIEW IF EXISTS %I.%I CASCADE', r.sch, r.vw);
  END LOOP;
END $$;
ALTER TABLE "__mj_bizappsforms"."FormAutomationEvent" ALTER COLUMN "__mj_UpdatedAt" TYPE TIMESTAMPTZ, ALTER COLUMN "__mj_UpdatedAt" SET NOT NULL;

ALTER TABLE "__mj_bizappsforms"."FormAutomationEvent" ALTER COLUMN "__mj_UpdatedAt" SET DEFAULT NOW();

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM "__mj"."EntityField" WHERE "ID" = '3b47977c-3e01-4101-b662-344886efe69f' OR ("EntityID" = 'DC399B21-517E-4E71-9571-037AB9E2641E' AND "Name" = 'FormAutomationEventID')) THEN
    INSERT INTO "__mj"."EntityField" ("ID", "EntityID", "Sequence", "Name", "DisplayName", "Description", "Type", "Length", "Precision", "Scale", "AllowsNull", "DefaultValue", "AutoIncrement", "AllowUpdateAPI", "IsVirtual", "IsComputed", "RelatedEntityID", "RelatedEntityFieldName", "IsNameField", "IncludeInUserSearchAPI", "IncludeRelatedEntityNameFieldInBaseView", "DefaultInView", "IsPrimaryKey", "IsUnique", "RelatedEntityDisplayType", "__mj_CreatedAt", "__mj_UpdatedAt") VALUES ('3b47977c-3e01-4101-b662-344886efe69f', 'DC399B21-517E-4E71-9571-037AB9E2641E' /* Entity: MJ_BizApps_Forms: Form Automation Runs */, (SELECT COALESCE(MAX("Sequence"), 0) + 1 FROM "__mj"."EntityField" WHERE "EntityID" = 'DC399B21-517E-4E71-9571-037AB9E2641E'), 'FormAutomationEventID', 'Form Automation Event ID', 'The outbox event whose drain ran this step: the run''s identity for at-least-once delivery. A re-run of the same event re-runs only the steps with no terminal run carrying it, and reuses a step''s open row. NULL on runs written before this column', 'uniqueidentifier', 16, 0, 0, TRUE, NULL, FALSE, TRUE, FALSE, FALSE, (SELECT "ID" FROM "__mj"."Entity" WHERE "BaseTable" = 'FormAutomationEvent' AND LOWER("SchemaName") = LOWER('${flyway:defaultSchema}') LIMIT 1), 'ID', FALSE, FALSE, TRUE, FALSE, FALSE, FALSE, 'Search', NOW(), NOW());
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM "__mj"."EntityField" WHERE "ID" = '61adbaca-3e86-47d8-944d-b2bf6ada0d38' OR ("EntityID" = (SELECT "ID" FROM "__mj"."Entity" WHERE "BaseTable" = 'FormAutomationEvent' AND LOWER("SchemaName") = LOWER('${flyway:defaultSchema}') LIMIT 1) AND "Name" = 'ID')) THEN
    INSERT INTO "__mj"."EntityField" ("ID", "EntityID", "Sequence", "Name", "DisplayName", "Description", "Type", "Length", "Precision", "Scale", "AllowsNull", "DefaultValue", "AutoIncrement", "AllowUpdateAPI", "IsVirtual", "IsComputed", "RelatedEntityID", "RelatedEntityFieldName", "IsNameField", "IncludeInUserSearchAPI", "IncludeRelatedEntityNameFieldInBaseView", "DefaultInView", "IsPrimaryKey", "IsUnique", "RelatedEntityDisplayType", "__mj_CreatedAt", "__mj_UpdatedAt") VALUES ('61adbaca-3e86-47d8-944d-b2bf6ada0d38', (SELECT "ID" FROM "__mj"."Entity" WHERE "BaseTable" = 'FormAutomationEvent' AND LOWER("SchemaName") = LOWER('${flyway:defaultSchema}') LIMIT 1) /* Entity: MJ_BizApps_Forms: Form Automation Events */, (SELECT COALESCE(MAX("Sequence"), 0) + 1 FROM "__mj"."EntityField" WHERE "EntityID" = (SELECT "ID" FROM "__mj"."Entity" WHERE "BaseTable" = 'FormAutomationEvent' AND LOWER("SchemaName") = LOWER('${flyway:defaultSchema}') LIMIT 1)), 'ID', 'ID', NULL, 'uniqueidentifier', 16, 0, 0, FALSE, 'newsequentialid()', FALSE, FALSE, FALSE, FALSE, NULL, NULL, FALSE, FALSE, FALSE, FALSE, TRUE, TRUE, 'Search', NOW(), NOW());
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM "__mj"."EntityField" WHERE "ID" = '5046ac5f-aac6-4723-a481-406bfdcf0937' OR ("EntityID" = (SELECT "ID" FROM "__mj"."Entity" WHERE "BaseTable" = 'FormAutomationEvent' AND LOWER("SchemaName") = LOWER('${flyway:defaultSchema}') LIMIT 1) AND "Name" = 'FormResponseID')) THEN
    INSERT INTO "__mj"."EntityField" ("ID", "EntityID", "Sequence", "Name", "DisplayName", "Description", "Type", "Length", "Precision", "Scale", "AllowsNull", "DefaultValue", "AutoIncrement", "AllowUpdateAPI", "IsVirtual", "IsComputed", "RelatedEntityID", "RelatedEntityFieldName", "IsNameField", "IncludeInUserSearchAPI", "IncludeRelatedEntityNameFieldInBaseView", "DefaultInView", "IsPrimaryKey", "IsUnique", "RelatedEntityDisplayType", "__mj_CreatedAt", "__mj_UpdatedAt") VALUES ('5046ac5f-aac6-4723-a481-406bfdcf0937', (SELECT "ID" FROM "__mj"."Entity" WHERE "BaseTable" = 'FormAutomationEvent' AND LOWER("SchemaName") = LOWER('${flyway:defaultSchema}') LIMIT 1) /* Entity: MJ_BizApps_Forms: Form Automation Events */, (SELECT COALESCE(MAX("Sequence"), 0) + 1 FROM "__mj"."EntityField" WHERE "EntityID" = (SELECT "ID" FROM "__mj"."Entity" WHERE "BaseTable" = 'FormAutomationEvent' AND LOWER("SchemaName") = LOWER('${flyway:defaultSchema}') LIMIT 1)), 'FormResponseID', 'Form Response ID', 'The response whose save owes this run', 'uniqueidentifier', 16, 0, 0, FALSE, NULL, FALSE, TRUE, FALSE, FALSE, '63600739-7165-4BDC-B7D7-19A1B1951DFA', 'ID', FALSE, FALSE, TRUE, FALSE, FALSE, TRUE, 'Search', NOW(), NOW());
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM "__mj"."EntityField" WHERE "ID" = '1386313a-63a1-4385-9055-6c140606d69e' OR ("EntityID" = (SELECT "ID" FROM "__mj"."Entity" WHERE "BaseTable" = 'FormAutomationEvent' AND LOWER("SchemaName") = LOWER('${flyway:defaultSchema}') LIMIT 1) AND "Name" = 'Trigger')) THEN
    INSERT INTO "__mj"."EntityField" ("ID", "EntityID", "Sequence", "Name", "DisplayName", "Description", "Type", "Length", "Precision", "Scale", "AllowsNull", "DefaultValue", "AutoIncrement", "AllowUpdateAPI", "IsVirtual", "IsComputed", "RelatedEntityID", "RelatedEntityFieldName", "IsNameField", "IncludeInUserSearchAPI", "IncludeRelatedEntityNameFieldInBaseView", "DefaultInView", "IsPrimaryKey", "IsUnique", "RelatedEntityDisplayType", "__mj_CreatedAt", "__mj_UpdatedAt") VALUES ('1386313a-63a1-4385-9055-6c140606d69e', (SELECT "ID" FROM "__mj"."Entity" WHERE "BaseTable" = 'FormAutomationEvent' AND LOWER("SchemaName") = LOWER('${flyway:defaultSchema}') LIMIT 1) /* Entity: MJ_BizApps_Forms: Form Automation Events */, (SELECT COALESCE(MAX("Sequence"), 0) + 1 FROM "__mj"."EntityField" WHERE "EntityID" = (SELECT "ID" FROM "__mj"."Entity" WHERE "BaseTable" = 'FormAutomationEvent' AND LOWER("SchemaName") = LOWER('${flyway:defaultSchema}') LIMIT 1)), 'Trigger', 'Trigger', 'Which save this event announces, and so which steps it runs: OnComplete (the final submit) or OnPartial (a partial save)', 'nvarchar', 40, 0, 0, FALSE, NULL, FALSE, TRUE, FALSE, FALSE, NULL, NULL, FALSE, FALSE, FALSE, TRUE, FALSE, FALSE, 'Search', NOW(), NOW());
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM "__mj"."EntityField" WHERE "ID" = '309a0499-5cb2-47c2-a081-25241fac717b' OR ("EntityID" = (SELECT "ID" FROM "__mj"."Entity" WHERE "BaseTable" = 'FormAutomationEvent' AND LOWER("SchemaName") = LOWER('${flyway:defaultSchema}') LIMIT 1) AND "Name" = 'PartialSaveKey')) THEN
    INSERT INTO "__mj"."EntityField" ("ID", "EntityID", "Sequence", "Name", "DisplayName", "Description", "Type", "Length", "Precision", "Scale", "AllowsNull", "DefaultValue", "AutoIncrement", "AllowUpdateAPI", "IsVirtual", "IsComputed", "RelatedEntityID", "RelatedEntityFieldName", "IsNameField", "IncludeInUserSearchAPI", "IncludeRelatedEntityNameFieldInBaseView", "DefaultInView", "IsPrimaryKey", "IsUnique", "RelatedEntityDisplayType", "__mj_CreatedAt", "__mj_UpdatedAt") VALUES ('309a0499-5cb2-47c2-a081-25241fac717b', (SELECT "ID" FROM "__mj"."Entity" WHERE "BaseTable" = 'FormAutomationEvent' AND LOWER("SchemaName") = LOWER('${flyway:defaultSchema}') LIMIT 1) /* Entity: MJ_BizApps_Forms: Form Automation Events */, (SELECT COALESCE(MAX("Sequence"), 0) + 1 FROM "__mj"."EntityField" WHERE "EntityID" = (SELECT "ID" FROM "__mj"."Entity" WHERE "BaseTable" = 'FormAutomationEvent' AND LOWER("SchemaName") = LOWER('${flyway:defaultSchema}') LIMIT 1)), 'PartialSaveKey', 'Partial Save Key', 'OnPartial only: a hash of the answers the partial save stored, so an autosave that changed nothing since the previous partial event queues no second run', 'nvarchar', 128, 0, 0, TRUE, NULL, FALSE, TRUE, FALSE, FALSE, NULL, NULL, FALSE, FALSE, FALSE, TRUE, FALSE, FALSE, 'Search', NOW(), NOW());
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM "__mj"."EntityField" WHERE "ID" = '190a252a-950f-4bc2-beb1-5f9cb2664b6f' OR ("EntityID" = (SELECT "ID" FROM "__mj"."Entity" WHERE "BaseTable" = 'FormAutomationEvent' AND LOWER("SchemaName") = LOWER('${flyway:defaultSchema}') LIMIT 1) AND "Name" = 'Status')) THEN
    INSERT INTO "__mj"."EntityField" ("ID", "EntityID", "Sequence", "Name", "DisplayName", "Description", "Type", "Length", "Precision", "Scale", "AllowsNull", "DefaultValue", "AutoIncrement", "AllowUpdateAPI", "IsVirtual", "IsComputed", "RelatedEntityID", "RelatedEntityFieldName", "IsNameField", "IncludeInUserSearchAPI", "IncludeRelatedEntityNameFieldInBaseView", "DefaultInView", "IsPrimaryKey", "IsUnique", "RelatedEntityDisplayType", "__mj_CreatedAt", "__mj_UpdatedAt") VALUES ('190a252a-950f-4bc2-beb1-5f9cb2664b6f', (SELECT "ID" FROM "__mj"."Entity" WHERE "BaseTable" = 'FormAutomationEvent' AND LOWER("SchemaName") = LOWER('${flyway:defaultSchema}') LIMIT 1) /* Entity: MJ_BizApps_Forms: Form Automation Events */, (SELECT COALESCE(MAX("Sequence"), 0) + 1 FROM "__mj"."EntityField" WHERE "EntityID" = (SELECT "ID" FROM "__mj"."Entity" WHERE "BaseTable" = 'FormAutomationEvent' AND LOWER("SchemaName") = LOWER('${flyway:defaultSchema}') LIMIT 1)), 'Status', 'Status', 'Pending (waiting for a drain), Running (claimed under a lease), Complete, DeadLetter (a final submit that cannot succeed; an operator may re-queue it) or Abandoned (a partial save that cannot; never blocks the final)', 'nvarchar', 40, 0, 0, FALSE, 'Pending', FALSE, TRUE, FALSE, FALSE, NULL, NULL, FALSE, FALSE, FALSE, TRUE, FALSE, FALSE, 'Search', NOW(), NOW());
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM "__mj"."EntityField" WHERE "ID" = 'b483107a-787e-4cb6-a045-ef5ac23fc58c' OR ("EntityID" = (SELECT "ID" FROM "__mj"."Entity" WHERE "BaseTable" = 'FormAutomationEvent' AND LOWER("SchemaName") = LOWER('${flyway:defaultSchema}') LIMIT 1) AND "Name" = 'AttemptCount')) THEN
    INSERT INTO "__mj"."EntityField" ("ID", "EntityID", "Sequence", "Name", "DisplayName", "Description", "Type", "Length", "Precision", "Scale", "AllowsNull", "DefaultValue", "AutoIncrement", "AllowUpdateAPI", "IsVirtual", "IsComputed", "RelatedEntityID", "RelatedEntityFieldName", "IsNameField", "IncludeInUserSearchAPI", "IncludeRelatedEntityNameFieldInBaseView", "DefaultInView", "IsPrimaryKey", "IsUnique", "RelatedEntityDisplayType", "__mj_CreatedAt", "__mj_UpdatedAt") VALUES ('b483107a-787e-4cb6-a045-ef5ac23fc58c', (SELECT "ID" FROM "__mj"."Entity" WHERE "BaseTable" = 'FormAutomationEvent' AND LOWER("SchemaName") = LOWER('${flyway:defaultSchema}') LIMIT 1) /* Entity: MJ_BizApps_Forms: Form Automation Events */, (SELECT COALESCE(MAX("Sequence"), 0) + 1 FROM "__mj"."EntityField" WHERE "EntityID" = (SELECT "ID" FROM "__mj"."Entity" WHERE "BaseTable" = 'FormAutomationEvent' AND LOWER("SchemaName") = LOWER('${flyway:defaultSchema}') LIMIT 1)), 'AttemptCount', 'Attempt Count', 'How many times a drain has claimed this event; the drain gives up after its attempt cap', 'int', 4, 10, 0, FALSE, '(0)', FALSE, TRUE, FALSE, FALSE, NULL, NULL, FALSE, FALSE, FALSE, FALSE, FALSE, FALSE, 'Search', NOW(), NOW());
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM "__mj"."EntityField" WHERE "ID" = '3cde442c-7e88-4dfd-8aef-3f028d981132' OR ("EntityID" = (SELECT "ID" FROM "__mj"."Entity" WHERE "BaseTable" = 'FormAutomationEvent' AND LOWER("SchemaName") = LOWER('${flyway:defaultSchema}') LIMIT 1) AND "Name" = 'NextAttemptAt')) THEN
    INSERT INTO "__mj"."EntityField" ("ID", "EntityID", "Sequence", "Name", "DisplayName", "Description", "Type", "Length", "Precision", "Scale", "AllowsNull", "DefaultValue", "AutoIncrement", "AllowUpdateAPI", "IsVirtual", "IsComputed", "RelatedEntityID", "RelatedEntityFieldName", "IsNameField", "IncludeInUserSearchAPI", "IncludeRelatedEntityNameFieldInBaseView", "DefaultInView", "IsPrimaryKey", "IsUnique", "RelatedEntityDisplayType", "__mj_CreatedAt", "__mj_UpdatedAt") VALUES ('3cde442c-7e88-4dfd-8aef-3f028d981132', (SELECT "ID" FROM "__mj"."Entity" WHERE "BaseTable" = 'FormAutomationEvent' AND LOWER("SchemaName") = LOWER('${flyway:defaultSchema}') LIMIT 1) /* Entity: MJ_BizApps_Forms: Form Automation Events */, (SELECT COALESCE(MAX("Sequence"), 0) + 1 FROM "__mj"."EntityField" WHERE "EntityID" = (SELECT "ID" FROM "__mj"."Entity" WHERE "BaseTable" = 'FormAutomationEvent' AND LOWER("SchemaName") = LOWER('${flyway:defaultSchema}') LIMIT 1)), 'NextAttemptAt', 'Next Attempt At', 'The earliest time a drain may claim this Pending event: the save time, then later after each retryable failure (exponential backoff)', 'datetimeoffset', 10, 34, 7, FALSE, 'sysdatetimeoffset()', FALSE, TRUE, FALSE, FALSE, NULL, NULL, FALSE, FALSE, FALSE, FALSE, FALSE, FALSE, 'Search', NOW(), NOW());
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM "__mj"."EntityField" WHERE "ID" = 'b05ba440-9334-46a0-b2f4-7a2188145370' OR ("EntityID" = (SELECT "ID" FROM "__mj"."Entity" WHERE "BaseTable" = 'FormAutomationEvent' AND LOWER("SchemaName") = LOWER('${flyway:defaultSchema}') LIMIT 1) AND "Name" = 'LockedBy')) THEN
    INSERT INTO "__mj"."EntityField" ("ID", "EntityID", "Sequence", "Name", "DisplayName", "Description", "Type", "Length", "Precision", "Scale", "AllowsNull", "DefaultValue", "AutoIncrement", "AllowUpdateAPI", "IsVirtual", "IsComputed", "RelatedEntityID", "RelatedEntityFieldName", "IsNameField", "IncludeInUserSearchAPI", "IncludeRelatedEntityNameFieldInBaseView", "DefaultInView", "IsPrimaryKey", "IsUnique", "RelatedEntityDisplayType", "__mj_CreatedAt", "__mj_UpdatedAt") VALUES ('b05ba440-9334-46a0-b2f4-7a2188145370', (SELECT "ID" FROM "__mj"."Entity" WHERE "BaseTable" = 'FormAutomationEvent' AND LOWER("SchemaName") = LOWER('${flyway:defaultSchema}') LIMIT 1) /* Entity: MJ_BizApps_Forms: Form Automation Events */, (SELECT COALESCE(MAX("Sequence"), 0) + 1 FROM "__mj"."EntityField" WHERE "EntityID" = (SELECT "ID" FROM "__mj"."Entity" WHERE "BaseTable" = 'FormAutomationEvent' AND LOWER("SchemaName") = LOWER('${flyway:defaultSchema}') LIMIT 1)), 'LockedBy', 'Locked By', 'The drain that holds the current lease; settling the event is refused to any other drain', 'nvarchar', 200, 0, 0, TRUE, NULL, FALSE, TRUE, FALSE, FALSE, NULL, NULL, FALSE, FALSE, FALSE, FALSE, FALSE, FALSE, 'Search', NOW(), NOW());
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM "__mj"."EntityField" WHERE "ID" = '22c3ccf8-f795-4ad1-abee-77dcd61a0ccf' OR ("EntityID" = (SELECT "ID" FROM "__mj"."Entity" WHERE "BaseTable" = 'FormAutomationEvent' AND LOWER("SchemaName") = LOWER('${flyway:defaultSchema}') LIMIT 1) AND "Name" = 'LockedUntil')) THEN
    INSERT INTO "__mj"."EntityField" ("ID", "EntityID", "Sequence", "Name", "DisplayName", "Description", "Type", "Length", "Precision", "Scale", "AllowsNull", "DefaultValue", "AutoIncrement", "AllowUpdateAPI", "IsVirtual", "IsComputed", "RelatedEntityID", "RelatedEntityFieldName", "IsNameField", "IncludeInUserSearchAPI", "IncludeRelatedEntityNameFieldInBaseView", "DefaultInView", "IsPrimaryKey", "IsUnique", "RelatedEntityDisplayType", "__mj_CreatedAt", "__mj_UpdatedAt") VALUES ('22c3ccf8-f795-4ad1-abee-77dcd61a0ccf', (SELECT "ID" FROM "__mj"."Entity" WHERE "BaseTable" = 'FormAutomationEvent' AND LOWER("SchemaName") = LOWER('${flyway:defaultSchema}') LIMIT 1) /* Entity: MJ_BizApps_Forms: Form Automation Events */, (SELECT COALESCE(MAX("Sequence"), 0) + 1 FROM "__mj"."EntityField" WHERE "EntityID" = (SELECT "ID" FROM "__mj"."Entity" WHERE "BaseTable" = 'FormAutomationEvent' AND LOWER("SchemaName") = LOWER('${flyway:defaultSchema}') LIMIT 1)), 'LockedUntil', 'Locked Until', 'When the current lease expires; a Running event past it is reclaimed by the next drain', 'datetimeoffset', 10, 34, 7, TRUE, NULL, FALSE, TRUE, FALSE, FALSE, NULL, NULL, FALSE, FALSE, FALSE, FALSE, FALSE, FALSE, 'Search', NOW(), NOW());
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM "__mj"."EntityField" WHERE "ID" = '50d87d9d-69df-4be9-b2a2-a78aec00ff08' OR ("EntityID" = (SELECT "ID" FROM "__mj"."Entity" WHERE "BaseTable" = 'FormAutomationEvent' AND LOWER("SchemaName") = LOWER('${flyway:defaultSchema}') LIMIT 1) AND "Name" = 'IsReplay')) THEN
    INSERT INTO "__mj"."EntityField" ("ID", "EntityID", "Sequence", "Name", "DisplayName", "Description", "Type", "Length", "Precision", "Scale", "AllowsNull", "DefaultValue", "AutoIncrement", "AllowUpdateAPI", "IsVirtual", "IsComputed", "RelatedEntityID", "RelatedEntityFieldName", "IsNameField", "IncludeInUserSearchAPI", "IncludeRelatedEntityNameFieldInBaseView", "DefaultInView", "IsPrimaryKey", "IsUnique", "RelatedEntityDisplayType", "__mj_CreatedAt", "__mj_UpdatedAt") VALUES ('50d87d9d-69df-4be9-b2a2-a78aec00ff08', (SELECT "ID" FROM "__mj"."Entity" WHERE "BaseTable" = 'FormAutomationEvent' AND LOWER("SchemaName") = LOWER('${flyway:defaultSchema}') LIMIT 1) /* Entity: MJ_BizApps_Forms: Form Automation Events */, (SELECT COALESCE(MAX("Sequence"), 0) + 1 FROM "__mj"."EntityField" WHERE "EntityID" = (SELECT "ID" FROM "__mj"."Entity" WHERE "BaseTable" = 'FormAutomationEvent' AND LOWER("SchemaName") = LOWER('${flyway:defaultSchema}') LIMIT 1)), 'IsReplay', 'Is Replay', 'Set by an operator who re-queues a DeadLetter event, so its next run reopens the steps dead-lettering closed; cleared when the run settles', 'bit', 1, 1, 0, FALSE, '(0)', FALSE, TRUE, FALSE, FALSE, NULL, NULL, FALSE, FALSE, FALSE, FALSE, FALSE, FALSE, 'Search', NOW(), NOW());
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM "__mj"."EntityField" WHERE "ID" = 'f164e6ad-4eaa-429c-8a89-4e7b0580ceff' OR ("EntityID" = (SELECT "ID" FROM "__mj"."Entity" WHERE "BaseTable" = 'FormAutomationEvent' AND LOWER("SchemaName") = LOWER('${flyway:defaultSchema}') LIMIT 1) AND "Name" = 'LastError')) THEN
    INSERT INTO "__mj"."EntityField" ("ID", "EntityID", "Sequence", "Name", "DisplayName", "Description", "Type", "Length", "Precision", "Scale", "AllowsNull", "DefaultValue", "AutoIncrement", "AllowUpdateAPI", "IsVirtual", "IsComputed", "RelatedEntityID", "RelatedEntityFieldName", "IsNameField", "IncludeInUserSearchAPI", "IncludeRelatedEntityNameFieldInBaseView", "DefaultInView", "IsPrimaryKey", "IsUnique", "RelatedEntityDisplayType", "__mj_CreatedAt", "__mj_UpdatedAt") VALUES ('f164e6ad-4eaa-429c-8a89-4e7b0580ceff', (SELECT "ID" FROM "__mj"."Entity" WHERE "BaseTable" = 'FormAutomationEvent' AND LOWER("SchemaName") = LOWER('${flyway:defaultSchema}') LIMIT 1) /* Entity: MJ_BizApps_Forms: Form Automation Events */, (SELECT COALESCE(MAX("Sequence"), 0) + 1 FROM "__mj"."EntityField" WHERE "EntityID" = (SELECT "ID" FROM "__mj"."Entity" WHERE "BaseTable" = 'FormAutomationEvent' AND LOWER("SchemaName") = LOWER('${flyway:defaultSchema}') LIMIT 1)), 'LastError', 'Last Error', 'Why the last attempt did not complete, as a fixed sentence; provider detail goes to the server log only', 'nvarchar', -1, 0, 0, TRUE, NULL, FALSE, TRUE, FALSE, FALSE, NULL, NULL, FALSE, FALSE, FALSE, FALSE, FALSE, FALSE, 'Search', NOW(), NOW());
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM "__mj"."EntityField" WHERE "ID" = '2ef1c925-0d4a-4f51-acb0-d494f2713682' OR ("EntityID" = (SELECT "ID" FROM "__mj"."Entity" WHERE "BaseTable" = 'FormAutomationEvent' AND LOWER("SchemaName") = LOWER('${flyway:defaultSchema}') LIMIT 1) AND "Name" = 'CompletedAt')) THEN
    INSERT INTO "__mj"."EntityField" ("ID", "EntityID", "Sequence", "Name", "DisplayName", "Description", "Type", "Length", "Precision", "Scale", "AllowsNull", "DefaultValue", "AutoIncrement", "AllowUpdateAPI", "IsVirtual", "IsComputed", "RelatedEntityID", "RelatedEntityFieldName", "IsNameField", "IncludeInUserSearchAPI", "IncludeRelatedEntityNameFieldInBaseView", "DefaultInView", "IsPrimaryKey", "IsUnique", "RelatedEntityDisplayType", "__mj_CreatedAt", "__mj_UpdatedAt") VALUES ('2ef1c925-0d4a-4f51-acb0-d494f2713682', (SELECT "ID" FROM "__mj"."Entity" WHERE "BaseTable" = 'FormAutomationEvent' AND LOWER("SchemaName") = LOWER('${flyway:defaultSchema}') LIMIT 1) /* Entity: MJ_BizApps_Forms: Form Automation Events */, (SELECT COALESCE(MAX("Sequence"), 0) + 1 FROM "__mj"."EntityField" WHERE "EntityID" = (SELECT "ID" FROM "__mj"."Entity" WHERE "BaseTable" = 'FormAutomationEvent' AND LOWER("SchemaName") = LOWER('${flyway:defaultSchema}') LIMIT 1)), 'CompletedAt', 'Completed At', 'When the event reached Complete, DeadLetter or Abandoned', 'datetimeoffset', 10, 34, 7, TRUE, NULL, FALSE, TRUE, FALSE, FALSE, NULL, NULL, FALSE, FALSE, FALSE, FALSE, FALSE, FALSE, 'Search', NOW(), NOW());
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM "__mj"."EntityField" WHERE "ID" = '10b51e07-62e4-4329-b492-59468817b771' OR ("EntityID" = (SELECT "ID" FROM "__mj"."Entity" WHERE "BaseTable" = 'FormAutomationEvent' AND LOWER("SchemaName") = LOWER('${flyway:defaultSchema}') LIMIT 1) AND "Name" = '__mj_CreatedAt')) THEN
    INSERT INTO "__mj"."EntityField" ("ID", "EntityID", "Sequence", "Name", "DisplayName", "Description", "Type", "Length", "Precision", "Scale", "AllowsNull", "DefaultValue", "AutoIncrement", "AllowUpdateAPI", "IsVirtual", "IsComputed", "RelatedEntityID", "RelatedEntityFieldName", "IsNameField", "IncludeInUserSearchAPI", "IncludeRelatedEntityNameFieldInBaseView", "DefaultInView", "IsPrimaryKey", "IsUnique", "RelatedEntityDisplayType", "__mj_CreatedAt", "__mj_UpdatedAt") VALUES ('10b51e07-62e4-4329-b492-59468817b771', (SELECT "ID" FROM "__mj"."Entity" WHERE "BaseTable" = 'FormAutomationEvent' AND LOWER("SchemaName") = LOWER('${flyway:defaultSchema}') LIMIT 1) /* Entity: MJ_BizApps_Forms: Form Automation Events */, (SELECT COALESCE(MAX("Sequence"), 0) + 1 FROM "__mj"."EntityField" WHERE "EntityID" = (SELECT "ID" FROM "__mj"."Entity" WHERE "BaseTable" = 'FormAutomationEvent' AND LOWER("SchemaName") = LOWER('${flyway:defaultSchema}') LIMIT 1)), '__mj_CreatedAt', 'Created At', NULL, 'datetimeoffset', 10, 34, 7, FALSE, 'getutcdate()', FALSE, FALSE, FALSE, FALSE, NULL, NULL, FALSE, FALSE, FALSE, FALSE, FALSE, FALSE, 'Search', NOW(), NOW());
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM "__mj"."EntityField" WHERE "ID" = '2803125c-4fa4-47b4-a49c-8353d1651453' OR ("EntityID" = (SELECT "ID" FROM "__mj"."Entity" WHERE "BaseTable" = 'FormAutomationEvent' AND LOWER("SchemaName") = LOWER('${flyway:defaultSchema}') LIMIT 1) AND "Name" = '__mj_UpdatedAt')) THEN
    INSERT INTO "__mj"."EntityField" ("ID", "EntityID", "Sequence", "Name", "DisplayName", "Description", "Type", "Length", "Precision", "Scale", "AllowsNull", "DefaultValue", "AutoIncrement", "AllowUpdateAPI", "IsVirtual", "IsComputed", "RelatedEntityID", "RelatedEntityFieldName", "IsNameField", "IncludeInUserSearchAPI", "IncludeRelatedEntityNameFieldInBaseView", "DefaultInView", "IsPrimaryKey", "IsUnique", "RelatedEntityDisplayType", "__mj_CreatedAt", "__mj_UpdatedAt") VALUES ('2803125c-4fa4-47b4-a49c-8353d1651453', (SELECT "ID" FROM "__mj"."Entity" WHERE "BaseTable" = 'FormAutomationEvent' AND LOWER("SchemaName") = LOWER('${flyway:defaultSchema}') LIMIT 1) /* Entity: MJ_BizApps_Forms: Form Automation Events */, (SELECT COALESCE(MAX("Sequence"), 0) + 1 FROM "__mj"."EntityField" WHERE "EntityID" = (SELECT "ID" FROM "__mj"."Entity" WHERE "BaseTable" = 'FormAutomationEvent' AND LOWER("SchemaName") = LOWER('${flyway:defaultSchema}') LIMIT 1)), '__mj_UpdatedAt', 'Updated At', NULL, 'datetimeoffset', 10, 34, 7, FALSE, 'getutcdate()', FALSE, FALSE, FALSE, FALSE, NULL, NULL, FALSE, FALSE, FALSE, FALSE, FALSE, FALSE, 'Search', NOW(), NOW());
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM "__mj"."EntityFieldValue" WHERE "ID" = 'bf007d60-4ddf-485a-af6e-df3c8991ea45' OR ("EntityFieldID" = '1386313A-63A1-4385-9055-6C140606D69E' AND "Value" = 'OnComplete')) THEN
    INSERT INTO "__mj"."EntityFieldValue" ("ID", "EntityFieldID", "Sequence", "Value", "Code", "__mj_CreatedAt", "__mj_UpdatedAt") VALUES ('bf007d60-4ddf-485a-af6e-df3c8991ea45', '1386313A-63A1-4385-9055-6C140606D69E', 1, 'OnComplete', 'OnComplete', NOW(), NOW());
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM "__mj"."EntityFieldValue" WHERE "ID" = '9a4f0a57-8673-4841-be13-1b7150c58346' OR ("EntityFieldID" = '1386313A-63A1-4385-9055-6C140606D69E' AND "Value" = 'OnPartial')) THEN
    INSERT INTO "__mj"."EntityFieldValue" ("ID", "EntityFieldID", "Sequence", "Value", "Code", "__mj_CreatedAt", "__mj_UpdatedAt") VALUES ('9a4f0a57-8673-4841-be13-1b7150c58346', '1386313A-63A1-4385-9055-6C140606D69E', 2, 'OnPartial', 'OnPartial', NOW(), NOW());
  END IF;
END $$;

/* SQL text to update ValueListType for entity field ID 1386313A-63A1-4385-9055-6C140606D69E */
UPDATE "__mj"."EntityField" SET "ValueListType" = 'List'
WHERE
  "ID" = '1386313A-63A1-4385-9055-6C140606D69E';
/* SQL text to insert entity field value with ID d0e5a18c-3246-4cc9-9b48-c68b11662fd1 */;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM "__mj"."EntityFieldValue" WHERE "ID" = 'd0e5a18c-3246-4cc9-9b48-c68b11662fd1' OR ("EntityFieldID" = '190A252A-950F-4BC2-BEB1-5F9CB2664B6F' AND "Value" = 'Abandoned')) THEN
    INSERT INTO "__mj"."EntityFieldValue" ("ID", "EntityFieldID", "Sequence", "Value", "Code", "__mj_CreatedAt", "__mj_UpdatedAt") VALUES ('d0e5a18c-3246-4cc9-9b48-c68b11662fd1', '190A252A-950F-4BC2-BEB1-5F9CB2664B6F', 1, 'Abandoned', 'Abandoned', NOW(), NOW());
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM "__mj"."EntityFieldValue" WHERE "ID" = '39e0bbed-8d87-4eae-b9e1-3d726ec8bc9f' OR ("EntityFieldID" = '190A252A-950F-4BC2-BEB1-5F9CB2664B6F' AND "Value" = 'Complete')) THEN
    INSERT INTO "__mj"."EntityFieldValue" ("ID", "EntityFieldID", "Sequence", "Value", "Code", "__mj_CreatedAt", "__mj_UpdatedAt") VALUES ('39e0bbed-8d87-4eae-b9e1-3d726ec8bc9f', '190A252A-950F-4BC2-BEB1-5F9CB2664B6F', 2, 'Complete', 'Complete', NOW(), NOW());
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM "__mj"."EntityFieldValue" WHERE "ID" = 'b4c10fd4-bd68-43c2-9ee1-5e12b7e05d8c' OR ("EntityFieldID" = '190A252A-950F-4BC2-BEB1-5F9CB2664B6F' AND "Value" = 'DeadLetter')) THEN
    INSERT INTO "__mj"."EntityFieldValue" ("ID", "EntityFieldID", "Sequence", "Value", "Code", "__mj_CreatedAt", "__mj_UpdatedAt") VALUES ('b4c10fd4-bd68-43c2-9ee1-5e12b7e05d8c', '190A252A-950F-4BC2-BEB1-5F9CB2664B6F', 3, 'DeadLetter', 'DeadLetter', NOW(), NOW());
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM "__mj"."EntityFieldValue" WHERE "ID" = 'bcd47f8e-0fe8-4d73-a187-8c08b951a508' OR ("EntityFieldID" = '190A252A-950F-4BC2-BEB1-5F9CB2664B6F' AND "Value" = 'Pending')) THEN
    INSERT INTO "__mj"."EntityFieldValue" ("ID", "EntityFieldID", "Sequence", "Value", "Code", "__mj_CreatedAt", "__mj_UpdatedAt") VALUES ('bcd47f8e-0fe8-4d73-a187-8c08b951a508', '190A252A-950F-4BC2-BEB1-5F9CB2664B6F', 4, 'Pending', 'Pending', NOW(), NOW());
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM "__mj"."EntityFieldValue" WHERE "ID" = 'dacceb44-a087-478a-8778-24de142a6746' OR ("EntityFieldID" = '190A252A-950F-4BC2-BEB1-5F9CB2664B6F' AND "Value" = 'Running')) THEN
    INSERT INTO "__mj"."EntityFieldValue" ("ID", "EntityFieldID", "Sequence", "Value", "Code", "__mj_CreatedAt", "__mj_UpdatedAt") VALUES ('dacceb44-a087-478a-8778-24de142a6746', '190A252A-950F-4BC2-BEB1-5F9CB2664B6F', 5, 'Running', 'Running', NOW(), NOW());
  END IF;
END $$;

/* SQL text to update ValueListType for entity field ID 190A252A-950F-4BC2-BEB1-5F9CB2664B6F */
UPDATE "__mj"."EntityField" SET "ValueListType" = 'List'
WHERE
  "ID" = '190A252A-950F-4BC2-BEB1-5F9CB2664B6F';
/* Create Entity Relationship: MJ_BizApps_Forms: Form Responses -> MJ_BizApps_Forms: Form Automation Events (One To Many via FormResponseID) */;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM "__mj"."EntityRelationship" WHERE "ID" = '918a6456-0922-412d-b368-4c925b31e697' OR ("EntityID" = '63600739-7165-4BDC-B7D7-19A1B1951DFA' AND "RelatedEntityID" = (SELECT "ID" FROM "__mj"."Entity" WHERE "BaseTable" = 'FormAutomationEvent' AND LOWER("SchemaName") = LOWER('${flyway:defaultSchema}') LIMIT 1) AND "RelatedEntityJoinField" = 'FormResponseID')) THEN
    INSERT INTO "__mj"."EntityRelationship" ("ID", "EntityID", "RelatedEntityID", "RelatedEntityJoinField", "Type", "BundleInAPI", "DisplayInForm", "Sequence", "__mj_CreatedAt", "__mj_UpdatedAt") VALUES ('918a6456-0922-412d-b368-4c925b31e697', '63600739-7165-4BDC-B7D7-19A1B1951DFA', (SELECT "ID" FROM "__mj"."Entity" WHERE "BaseTable" = 'FormAutomationEvent' AND LOWER("SchemaName") = LOWER('${flyway:defaultSchema}') LIMIT 1), 'FormResponseID', 'One To Many', TRUE, TRUE, 4, NOW(), NOW());
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM "__mj"."EntityRelationship" WHERE "ID" = 'f9206672-c90e-411c-b224-c972008e44d1' OR ("EntityID" = (SELECT "ID" FROM "__mj"."Entity" WHERE "BaseTable" = 'FormAutomationEvent' AND LOWER("SchemaName") = LOWER('${flyway:defaultSchema}') LIMIT 1) AND "RelatedEntityID" = 'DC399B21-517E-4E71-9571-037AB9E2641E' AND "RelatedEntityJoinField" = 'FormAutomationEventID')) THEN
    INSERT INTO "__mj"."EntityRelationship" ("ID", "EntityID", "RelatedEntityID", "RelatedEntityJoinField", "Type", "BundleInAPI", "DisplayInForm", "Sequence", "__mj_CreatedAt", "__mj_UpdatedAt") VALUES ('f9206672-c90e-411c-b224-c972008e44d1', (SELECT "ID" FROM "__mj"."Entity" WHERE "BaseTable" = 'FormAutomationEvent' AND LOWER("SchemaName") = LOWER('${flyway:defaultSchema}') LIMIT 1), 'DC399B21-517E-4E71-9571-037AB9E2641E', 'FormAutomationEventID', 'One To Many', TRUE, TRUE, 1, NOW(), NOW());
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM "__mj"."EntitySetting" WHERE "EntityID" = (SELECT "ID" FROM "__mj"."Entity" WHERE "BaseTable" = 'FormAutomationEvent' AND LOWER("SchemaName") = LOWER('${flyway:defaultSchema}') LIMIT 1) AND "Name" = 'FieldCategoryInfo') THEN
    INSERT INTO "__mj"."EntitySetting" ("ID", "EntityID", "Name", "Value", "__mj_CreatedAt", "__mj_UpdatedAt") VALUES ('65cccc39-68cc-565e-9f2a-9a9b9f08152d', (SELECT "ID" FROM "__mj"."Entity" WHERE "BaseTable" = 'FormAutomationEvent' AND LOWER("SchemaName") = LOWER('${flyway:defaultSchema}') LIMIT 1), 'FieldCategoryInfo', '{
  "Automation Context": {
    "description": "Core identification and trigger context for the automation event",
    "icon": "fa fa-info-circle"
  },
  "Execution Status": {
    "description": "Runtime state, retry tracking, and completion details",
    "icon": "fa fa-sync-alt"
  },
  "System Metadata": {
    "description": "System-managed audit and tracking fields",
    "icon": "fa fa-cog"
  }
}', NOW(), NOW());
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM "__mj"."EntitySetting" WHERE "EntityID" = (SELECT "ID" FROM "__mj"."Entity" WHERE "BaseTable" = 'FormAutomationEvent' AND LOWER("SchemaName") = LOWER('${flyway:defaultSchema}') LIMIT 1) AND "Name" = 'FieldCategoryIcons') THEN
    INSERT INTO "__mj"."EntitySetting" ("ID", "EntityID", "Name", "Value", "__mj_CreatedAt", "__mj_UpdatedAt") VALUES ('4d1f13c5-228c-52af-80cd-0dc4cc9d8f4d', (SELECT "ID" FROM "__mj"."Entity" WHERE "BaseTable" = 'FormAutomationEvent' AND LOWER("SchemaName") = LOWER('${flyway:defaultSchema}') LIMIT 1), 'FieldCategoryIcons', '{
  "Automation Context": "fa fa-info-circle",
  "Execution Status": "fa fa-sync-alt",
  "System Metadata": "fa fa-cog"
}', NOW(), NOW());
  END IF;
END $$;

-- ===================== CodeGen (native PG, baked) =====================

-- ============================================================
-- PostgreSQL Generated SQL for Entity: MJ_BizApps_Forms: Form Automation Events
-- Item: Index for Foreign Keys
-- ============================================================
CREATE INDEX IF NOT EXISTS "idx_auto_mj_fkey_form_automation_event_form_response_id"
    ON "__mj_bizappsforms"."FormAutomationEvent" ("FormResponseID");

-- ============================================================
-- PostgreSQL Generated SQL for Entity: MJ_BizApps_Forms: Form Automation Events
-- Item: vwFormAutomationEvents
-- ============================================================

------------------------------------------------------------
----- BASE VIEW FOR ENTITY:      MJ_BizApps_Forms: Form Automation Events
-----               SCHEMA:      __mj_bizappsforms
-----               BASE TABLE:  FormAutomationEvent
-----               PRIMARY KEY: ID
------------------------------------------------------------
DO $vw_regen$
DECLARE
  vsql CONSTANT TEXT := $vsql$CREATE OR REPLACE VIEW "__mj_bizappsforms"."vwFormAutomationEvents"
AS
SELECT
    f.*
FROM
    "__mj_bizappsforms"."FormAutomationEvent" AS f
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
        AND tc.relname = 'vwFormAutomationEvents'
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
                           AND tc.relname = 'vwFormAutomationEvents'
                           AND tc.relkind IN ('v', 'm')))
        AND (pp.prorettype = c.reltype
             OR EXISTS (SELECT 1 FROM pg_depend d
                        WHERE d.classid = 'pg_proc'::regclass
                          AND d.objid = pp.oid
                          AND d.refobjid = c.oid))
  );

  DROP VIEW IF EXISTS "__mj_bizappsforms"."vwFormAutomationEvents" CASCADE;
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
GRANT SELECT ON "__mj_bizappsforms"."vwFormAutomationEvents" TO "cdp_UI";
GRANT SELECT ON "__mj_bizappsforms"."vwFormAutomationEvents" TO "cdp_Developer";
GRANT SELECT ON "__mj_bizappsforms"."vwFormAutomationEvents" TO "cdp_Integration";

-- ============================================================
-- PostgreSQL Generated SQL for Entity: MJ_BizApps_Forms: Form Automation Events
-- Item: spCreateFormAutomationEvent
-- ============================================================

------------------------------------------------------------
----- CREATE FUNCTION FOR FormAutomationEvent
------------------------------------------------------------
DO $do$
DECLARE r RECORD;
BEGIN
    FOR r IN SELECT oid::regprocedure AS sig
             FROM pg_proc
             WHERE proname = 'spCreateFormAutomationEvent'
               AND pronamespace = '__mj_bizappsforms'::regnamespace
    LOOP
        EXECUTE 'DROP FUNCTION ' || r.sig::text;
    END LOOP;
END
$do$;

CREATE OR REPLACE FUNCTION "__mj_bizappsforms"."spCreateFormAutomationEvent"(
    p_id UUID DEFAULT NULL,
    p_formresponseid UUID DEFAULT NULL,
    p_trigger varchar(20) DEFAULT NULL,
    p_partialsavekey_clear boolean DEFAULT false,
    p_partialsavekey varchar(64) DEFAULT NULL,
    p_status varchar(20) DEFAULT NULL,
    p_attemptcount int DEFAULT NULL,
    p_nextattemptat TIMESTAMPTZ DEFAULT NULL,
    p_lockedby_clear boolean DEFAULT false,
    p_lockedby varchar(100) DEFAULT NULL,
    p_lockeduntil_clear boolean DEFAULT false,
    p_lockeduntil TIMESTAMPTZ DEFAULT NULL,
    p_isreplay BOOLEAN DEFAULT NULL,
    p_lasterror_clear boolean DEFAULT false,
    p_lasterror TEXT DEFAULT NULL,
    p_completedat_clear boolean DEFAULT false,
    p_completedat TIMESTAMPTZ DEFAULT NULL
) RETURNS SETOF "__mj_bizappsforms"."vwFormAutomationEvents" AS $$
DECLARE
    v_new_id UUID;
BEGIN
    v_new_id := COALESCE(p_id, gen_random_uuid());
    INSERT INTO "__mj_bizappsforms"."FormAutomationEvent"
        (
            "ID",
            "FormResponseID",
                "Trigger",
                "PartialSaveKey",
                "Status",
                "AttemptCount",
                "NextAttemptAt",
                "LockedBy",
                "LockedUntil",
                "IsReplay",
                "LastError",
                "CompletedAt"
        )
    VALUES
        (
            v_new_id,
            p_formresponseid,
                p_trigger,
                CASE WHEN p_partialsavekey_clear = true THEN NULL ELSE COALESCE(p_partialsavekey, NULL) END,
                COALESCE(p_status, 'Pending'),
                COALESCE(p_attemptcount, 0),
                COALESCE(p_nextattemptat, NOW() AT TIME ZONE 'UTC'),
                CASE WHEN p_lockedby_clear = true THEN NULL ELSE COALESCE(p_lockedby, NULL) END,
                CASE WHEN p_lockeduntil_clear = true THEN NULL ELSE COALESCE(p_lockeduntil, NULL) END,
                COALESCE(p_isreplay, FALSE),
                CASE WHEN p_lasterror_clear = true THEN NULL ELSE COALESCE(p_lasterror, NULL) END,
                CASE WHEN p_completedat_clear = true THEN NULL ELSE COALESCE(p_completedat, NULL) END
        )
    ;

    RETURN QUERY
    SELECT * FROM "__mj_bizappsforms"."vwFormAutomationEvents"
    WHERE "ID" = v_new_id;
END;
$$ LANGUAGE plpgsql;
GRANT EXECUTE ON FUNCTION "__mj_bizappsforms"."spCreateFormAutomationEvent" TO "cdp_Developer";
GRANT EXECUTE ON FUNCTION "__mj_bizappsforms"."spCreateFormAutomationEvent" TO "cdp_Integration";


-- ============================================================
-- PostgreSQL Generated SQL for Entity: MJ_BizApps_Forms: Form Automation Events
-- Item: spUpdateFormAutomationEvent
-- ============================================================

------------------------------------------------------------
----- UPDATE FUNCTION FOR FormAutomationEvent
------------------------------------------------------------
DO $do$
DECLARE r RECORD;
BEGIN
    FOR r IN SELECT oid::regprocedure AS sig
             FROM pg_proc
             WHERE proname = 'spUpdateFormAutomationEvent'
               AND pronamespace = '__mj_bizappsforms'::regnamespace
    LOOP
        EXECUTE 'DROP FUNCTION ' || r.sig::text;
    END LOOP;
END
$do$;

CREATE OR REPLACE FUNCTION "__mj_bizappsforms"."spUpdateFormAutomationEvent"(
    p_id UUID,
    p_formresponseid UUID DEFAULT NULL,
    p_trigger varchar(20) DEFAULT NULL,
    p_partialsavekey_clear boolean DEFAULT false,
    p_partialsavekey varchar(64) DEFAULT NULL,
    p_status varchar(20) DEFAULT NULL,
    p_attemptcount int DEFAULT NULL,
    p_nextattemptat TIMESTAMPTZ DEFAULT NULL,
    p_lockedby_clear boolean DEFAULT false,
    p_lockedby varchar(100) DEFAULT NULL,
    p_lockeduntil_clear boolean DEFAULT false,
    p_lockeduntil TIMESTAMPTZ DEFAULT NULL,
    p_isreplay BOOLEAN DEFAULT NULL,
    p_lasterror_clear boolean DEFAULT false,
    p_lasterror TEXT DEFAULT NULL,
    p_completedat_clear boolean DEFAULT false,
    p_completedat TIMESTAMPTZ DEFAULT NULL
) RETURNS SETOF "__mj_bizappsforms"."vwFormAutomationEvents" AS $$
DECLARE
    v_updated_count INTEGER;
BEGIN
    UPDATE "__mj_bizappsforms"."FormAutomationEvent"
    SET
        "FormResponseID" = COALESCE(p_formresponseid, "FormResponseID"),
        "Trigger" = COALESCE(p_trigger, "Trigger"),
        "PartialSaveKey" = CASE WHEN p_partialsavekey_clear = true THEN NULL ELSE COALESCE(p_partialsavekey, "PartialSaveKey") END,
        "Status" = COALESCE(p_status, "Status"),
        "AttemptCount" = COALESCE(p_attemptcount, "AttemptCount"),
        "NextAttemptAt" = COALESCE(p_nextattemptat, "NextAttemptAt"),
        "LockedBy" = CASE WHEN p_lockedby_clear = true THEN NULL ELSE COALESCE(p_lockedby, "LockedBy") END,
        "LockedUntil" = CASE WHEN p_lockeduntil_clear = true THEN NULL ELSE COALESCE(p_lockeduntil, "LockedUntil") END,
        "IsReplay" = COALESCE(p_isreplay, "IsReplay"),
        "LastError" = CASE WHEN p_lasterror_clear = true THEN NULL ELSE COALESCE(p_lasterror, "LastError") END,
        "CompletedAt" = CASE WHEN p_completedat_clear = true THEN NULL ELSE COALESCE(p_completedat, "CompletedAt") END
    WHERE
        "ID" = p_id;

    GET DIAGNOSTICS v_updated_count = ROW_COUNT;

    IF v_updated_count = 0 THEN
        -- Nothing was updated, return empty result set
        RETURN;
    END IF;

    -- Return the updated record from the base view
    RETURN QUERY
    SELECT * FROM "__mj_bizappsforms"."vwFormAutomationEvents"
    WHERE "ID" = p_id;
END;
$$ LANGUAGE plpgsql;
GRANT EXECUTE ON FUNCTION "__mj_bizappsforms"."spUpdateFormAutomationEvent" TO "cdp_Developer";
GRANT EXECUTE ON FUNCTION "__mj_bizappsforms"."spUpdateFormAutomationEvent" TO "cdp_Integration";


------------------------------------------------------------
----- TRIGGER FOR __mj_UpdatedAt field for the FormAutomationEvent table
------------------------------------------------------------
CREATE OR REPLACE FUNCTION "__mj_bizappsforms"."fn_trg_update_form_automation_event"()
RETURNS TRIGGER AS $$
BEGIN
    NEW."__mj_UpdatedAt" := NOW() AT TIME ZONE 'UTC';
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS "trg_update_form_automation_event" ON "__mj_bizappsforms"."FormAutomationEvent";

CREATE TRIGGER "trg_update_form_automation_event"
BEFORE UPDATE ON "__mj_bizappsforms"."FormAutomationEvent"
FOR EACH ROW
EXECUTE FUNCTION "__mj_bizappsforms"."fn_trg_update_form_automation_event"();



-- ============================================================
-- PostgreSQL Generated SQL for Entity: MJ_BizApps_Forms: Form Automation Events
-- Item: spDeleteFormAutomationEvent
-- ============================================================

------------------------------------------------------------
----- DELETE FUNCTION FOR FormAutomationEvent
------------------------------------------------------------
DO $do$
DECLARE r RECORD;
BEGIN
    FOR r IN SELECT oid::regprocedure AS sig
             FROM pg_proc
             WHERE proname = 'spDeleteFormAutomationEvent'
               AND pronamespace = '__mj_bizappsforms'::regnamespace
    LOOP
        EXECUTE 'DROP FUNCTION ' || r.sig::text;
    END LOOP;
END
$do$;

CREATE OR REPLACE FUNCTION "__mj_bizappsforms"."spDeleteFormAutomationEvent"(
    p_id UUID
) RETURNS TABLE("ID" UUID) AS $$
#variable_conflict use_column
DECLARE
    v_affected_count INTEGER;
BEGIN

    DELETE FROM "__mj_bizappsforms"."FormAutomationEvent"
    WHERE "ID" = p_id;

    GET DIAGNOSTICS v_affected_count = ROW_COUNT;

    IF v_affected_count = 0 THEN
        RETURN QUERY SELECT NULL::UUID AS "ID";
    ELSE
        RETURN QUERY SELECT p_id AS "ID";
    END IF;
END;
$$ LANGUAGE plpgsql;
GRANT EXECUTE ON FUNCTION "__mj_bizappsforms"."spDeleteFormAutomationEvent" TO "cdp_Developer";
GRANT EXECUTE ON FUNCTION "__mj_bizappsforms"."spDeleteFormAutomationEvent" TO "cdp_Integration";

-- ============================================================
-- PostgreSQL Generated SQL for Entity: MJ_BizApps_Forms: Form Automation Runs
-- Item: Index for Foreign Keys
-- ============================================================
CREATE INDEX IF NOT EXISTS "idx_auto_mj_fkey_form_automation_run_form_automation_id"
    ON "__mj_bizappsforms"."FormAutomationRun" ("FormAutomationID");

CREATE INDEX IF NOT EXISTS "idx_auto_mj_fkey_form_automation_run_form_response_id"
    ON "__mj_bizappsforms"."FormAutomationRun" ("FormResponseID");

CREATE INDEX IF NOT EXISTS "idx_auto_mj_fkey_form_automation_run_action_execution_log_id"
    ON "__mj_bizappsforms"."FormAutomationRun" ("ActionExecutionLogID");

CREATE INDEX IF NOT EXISTS "idx_auto_mj_fkey_form_automation_run_ai_agent_run_id"
    ON "__mj_bizappsforms"."FormAutomationRun" ("AIAgentRunID");

CREATE INDEX IF NOT EXISTS "idx_auto_mj_fkey_form_automation_run_form_automation_event_id"
    ON "__mj_bizappsforms"."FormAutomationRun" ("FormAutomationEventID");

-- ============================================================
-- PostgreSQL Generated SQL for Entity: MJ_BizApps_Forms: Form Automation Runs
-- Item: vwFormAutomationRuns
-- ============================================================

------------------------------------------------------------
----- BASE VIEW FOR ENTITY:      MJ_BizApps_Forms: Form Automation Runs
-----               SCHEMA:      __mj_bizappsforms
-----               BASE TABLE:  FormAutomationRun
-----               PRIMARY KEY: ID
------------------------------------------------------------
DO $vw_regen$
DECLARE
  vsql CONSTANT TEXT := $vsql$CREATE OR REPLACE VIEW "__mj_bizappsforms"."vwFormAutomationRuns"
AS
SELECT
    f.*,
    mjbizappsformsFormAutomation_FormAutomationID."Name" AS "FormAutomation",
    MJActionExecutionLog_ActionExecutionLogID."Action" AS "ActionExecutionLog",
    MJAIAgentRun_AIAgentRunID."RunName" AS "AIAgentRun"
FROM
    "__mj_bizappsforms"."FormAutomationRun" AS f
INNER JOIN
    "__mj_bizappsforms"."FormAutomation" AS mjbizappsformsFormAutomation_FormAutomationID
  ON
    "f"."FormAutomationID" = mjbizappsformsFormAutomation_FormAutomationID."ID"
LEFT OUTER JOIN
    "__mj"."vwActionExecutionLogs" AS MJActionExecutionLog_ActionExecutionLogID
  ON
    "f"."ActionExecutionLogID" = MJActionExecutionLog_ActionExecutionLogID."ID"
LEFT OUTER JOIN
    "__mj"."AIAgentRun" AS MJAIAgentRun_AIAgentRunID
  ON
    "f"."AIAgentRunID" = MJAIAgentRun_AIAgentRunID."ID"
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
        AND tc.relname = 'vwFormAutomationRuns'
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
                           AND tc.relname = 'vwFormAutomationRuns'
                           AND tc.relkind IN ('v', 'm')))
        AND (pp.prorettype = c.reltype
             OR EXISTS (SELECT 1 FROM pg_depend d
                        WHERE d.classid = 'pg_proc'::regclass
                          AND d.objid = pp.oid
                          AND d.refobjid = c.oid))
  );

  DROP VIEW IF EXISTS "__mj_bizappsforms"."vwFormAutomationRuns" CASCADE;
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
GRANT SELECT ON "__mj_bizappsforms"."vwFormAutomationRuns" TO "cdp_UI";
GRANT SELECT ON "__mj_bizappsforms"."vwFormAutomationRuns" TO "cdp_Developer";
GRANT SELECT ON "__mj_bizappsforms"."vwFormAutomationRuns" TO "cdp_Integration";

-- ============================================================
-- PostgreSQL Generated SQL for Entity: MJ_BizApps_Forms: Form Automation Runs
-- Item: spCreateFormAutomationRun
-- ============================================================

------------------------------------------------------------
----- CREATE FUNCTION FOR FormAutomationRun
------------------------------------------------------------
DO $do$
DECLARE r RECORD;
BEGIN
    FOR r IN SELECT oid::regprocedure AS sig
             FROM pg_proc
             WHERE proname = 'spCreateFormAutomationRun'
               AND pronamespace = '__mj_bizappsforms'::regnamespace
    LOOP
        EXECUTE 'DROP FUNCTION ' || r.sig::text;
    END LOOP;
END
$do$;

CREATE OR REPLACE FUNCTION "__mj_bizappsforms"."spCreateFormAutomationRun"(
    p_id UUID DEFAULT NULL,
    p_formautomationid UUID DEFAULT NULL,
    p_formresponseid UUID DEFAULT NULL,
    p_status varchar(20) DEFAULT NULL,
    p_attemptcount int DEFAULT NULL,
    p_startedat_clear boolean DEFAULT false,
    p_startedat TIMESTAMPTZ DEFAULT NULL,
    p_completedat_clear boolean DEFAULT false,
    p_completedat TIMESTAMPTZ DEFAULT NULL,
    p_actionexecutionlogid_clear boolean DEFAULT false,
    p_actionexecutionlogid UUID DEFAULT NULL,
    p_aiagentrunid_clear boolean DEFAULT false,
    p_aiagentrunid UUID DEFAULT NULL,
    p_errormessage_clear boolean DEFAULT false,
    p_errormessage TEXT DEFAULT NULL,
    p_outputsummary_clear boolean DEFAULT false,
    p_outputsummary TEXT DEFAULT NULL,
    p_formautomationeventid_clear boolean DEFAULT false,
    p_formautomationeventid UUID DEFAULT NULL
) RETURNS SETOF "__mj_bizappsforms"."vwFormAutomationRuns" AS $$
DECLARE
    v_new_id UUID;
BEGIN
    v_new_id := COALESCE(p_id, gen_random_uuid());
    INSERT INTO "__mj_bizappsforms"."FormAutomationRun"
        (
            "ID",
            "FormAutomationID",
                "FormResponseID",
                "Status",
                "AttemptCount",
                "StartedAt",
                "CompletedAt",
                "ActionExecutionLogID",
                "AIAgentRunID",
                "ErrorMessage",
                "OutputSummary",
                "FormAutomationEventID"
        )
    VALUES
        (
            v_new_id,
            p_formautomationid,
                p_formresponseid,
                COALESCE(p_status, 'Pending'),
                COALESCE(p_attemptcount, 0),
                CASE WHEN p_startedat_clear = true THEN NULL ELSE COALESCE(p_startedat, NULL) END,
                CASE WHEN p_completedat_clear = true THEN NULL ELSE COALESCE(p_completedat, NULL) END,
                CASE WHEN p_actionexecutionlogid_clear = true THEN NULL ELSE COALESCE(p_actionexecutionlogid, NULL) END,
                CASE WHEN p_aiagentrunid_clear = true THEN NULL ELSE COALESCE(p_aiagentrunid, NULL) END,
                CASE WHEN p_errormessage_clear = true THEN NULL ELSE COALESCE(p_errormessage, NULL) END,
                CASE WHEN p_outputsummary_clear = true THEN NULL ELSE COALESCE(p_outputsummary, NULL) END,
                CASE WHEN p_formautomationeventid_clear = true THEN NULL ELSE COALESCE(p_formautomationeventid, NULL) END
        )
    ;

    RETURN QUERY
    SELECT * FROM "__mj_bizappsforms"."vwFormAutomationRuns"
    WHERE "ID" = v_new_id;
END;
$$ LANGUAGE plpgsql;
GRANT EXECUTE ON FUNCTION "__mj_bizappsforms"."spCreateFormAutomationRun" TO "cdp_Developer";
GRANT EXECUTE ON FUNCTION "__mj_bizappsforms"."spCreateFormAutomationRun" TO "cdp_Integration";


-- ============================================================
-- PostgreSQL Generated SQL for Entity: MJ_BizApps_Forms: Form Automation Runs
-- Item: spUpdateFormAutomationRun
-- ============================================================

------------------------------------------------------------
----- UPDATE FUNCTION FOR FormAutomationRun
------------------------------------------------------------
DO $do$
DECLARE r RECORD;
BEGIN
    FOR r IN SELECT oid::regprocedure AS sig
             FROM pg_proc
             WHERE proname = 'spUpdateFormAutomationRun'
               AND pronamespace = '__mj_bizappsforms'::regnamespace
    LOOP
        EXECUTE 'DROP FUNCTION ' || r.sig::text;
    END LOOP;
END
$do$;

CREATE OR REPLACE FUNCTION "__mj_bizappsforms"."spUpdateFormAutomationRun"(
    p_id UUID,
    p_formautomationid UUID DEFAULT NULL,
    p_formresponseid UUID DEFAULT NULL,
    p_status varchar(20) DEFAULT NULL,
    p_attemptcount int DEFAULT NULL,
    p_startedat_clear boolean DEFAULT false,
    p_startedat TIMESTAMPTZ DEFAULT NULL,
    p_completedat_clear boolean DEFAULT false,
    p_completedat TIMESTAMPTZ DEFAULT NULL,
    p_actionexecutionlogid_clear boolean DEFAULT false,
    p_actionexecutionlogid UUID DEFAULT NULL,
    p_aiagentrunid_clear boolean DEFAULT false,
    p_aiagentrunid UUID DEFAULT NULL,
    p_errormessage_clear boolean DEFAULT false,
    p_errormessage TEXT DEFAULT NULL,
    p_outputsummary_clear boolean DEFAULT false,
    p_outputsummary TEXT DEFAULT NULL,
    p_formautomationeventid_clear boolean DEFAULT false,
    p_formautomationeventid UUID DEFAULT NULL
) RETURNS SETOF "__mj_bizappsforms"."vwFormAutomationRuns" AS $$
DECLARE
    v_updated_count INTEGER;
BEGIN
    UPDATE "__mj_bizappsforms"."FormAutomationRun"
    SET
        "FormAutomationID" = COALESCE(p_formautomationid, "FormAutomationID"),
        "FormResponseID" = COALESCE(p_formresponseid, "FormResponseID"),
        "Status" = COALESCE(p_status, "Status"),
        "AttemptCount" = COALESCE(p_attemptcount, "AttemptCount"),
        "StartedAt" = CASE WHEN p_startedat_clear = true THEN NULL ELSE COALESCE(p_startedat, "StartedAt") END,
        "CompletedAt" = CASE WHEN p_completedat_clear = true THEN NULL ELSE COALESCE(p_completedat, "CompletedAt") END,
        "ActionExecutionLogID" = CASE WHEN p_actionexecutionlogid_clear = true THEN NULL ELSE COALESCE(p_actionexecutionlogid, "ActionExecutionLogID") END,
        "AIAgentRunID" = CASE WHEN p_aiagentrunid_clear = true THEN NULL ELSE COALESCE(p_aiagentrunid, "AIAgentRunID") END,
        "ErrorMessage" = CASE WHEN p_errormessage_clear = true THEN NULL ELSE COALESCE(p_errormessage, "ErrorMessage") END,
        "OutputSummary" = CASE WHEN p_outputsummary_clear = true THEN NULL ELSE COALESCE(p_outputsummary, "OutputSummary") END,
        "FormAutomationEventID" = CASE WHEN p_formautomationeventid_clear = true THEN NULL ELSE COALESCE(p_formautomationeventid, "FormAutomationEventID") END
    WHERE
        "ID" = p_id;

    GET DIAGNOSTICS v_updated_count = ROW_COUNT;

    IF v_updated_count = 0 THEN
        -- Nothing was updated, return empty result set
        RETURN;
    END IF;

    -- Return the updated record from the base view
    RETURN QUERY
    SELECT * FROM "__mj_bizappsforms"."vwFormAutomationRuns"
    WHERE "ID" = p_id;
END;
$$ LANGUAGE plpgsql;
GRANT EXECUTE ON FUNCTION "__mj_bizappsforms"."spUpdateFormAutomationRun" TO "cdp_Developer";
GRANT EXECUTE ON FUNCTION "__mj_bizappsforms"."spUpdateFormAutomationRun" TO "cdp_Integration";


------------------------------------------------------------
----- TRIGGER FOR __mj_UpdatedAt field for the FormAutomationRun table
------------------------------------------------------------
CREATE OR REPLACE FUNCTION "__mj_bizappsforms"."fn_trg_update_form_automation_run"()
RETURNS TRIGGER AS $$
BEGIN
    NEW."__mj_UpdatedAt" := NOW() AT TIME ZONE 'UTC';
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS "trg_update_form_automation_run" ON "__mj_bizappsforms"."FormAutomationRun";

CREATE TRIGGER "trg_update_form_automation_run"
BEFORE UPDATE ON "__mj_bizappsforms"."FormAutomationRun"
FOR EACH ROW
EXECUTE FUNCTION "__mj_bizappsforms"."fn_trg_update_form_automation_run"();



-- ============================================================
-- PostgreSQL Generated SQL for Entity: MJ_BizApps_Forms: Form Automation Runs
-- Item: spDeleteFormAutomationRun
-- ============================================================

------------------------------------------------------------
----- DELETE FUNCTION FOR FormAutomationRun
------------------------------------------------------------
DO $do$
DECLARE r RECORD;
BEGIN
    FOR r IN SELECT oid::regprocedure AS sig
             FROM pg_proc
             WHERE proname = 'spDeleteFormAutomationRun'
               AND pronamespace = '__mj_bizappsforms'::regnamespace
    LOOP
        EXECUTE 'DROP FUNCTION ' || r.sig::text;
    END LOOP;
END
$do$;

CREATE OR REPLACE FUNCTION "__mj_bizappsforms"."spDeleteFormAutomationRun"(
    p_id UUID
) RETURNS TABLE("ID" UUID) AS $$
#variable_conflict use_column
DECLARE
    v_affected_count INTEGER;
BEGIN

    DELETE FROM "__mj_bizappsforms"."FormAutomationRun"
    WHERE "ID" = p_id;

    GET DIAGNOSTICS v_affected_count = ROW_COUNT;

    IF v_affected_count = 0 THEN
        RETURN QUERY SELECT NULL::UUID AS "ID";
    ELSE
        RETURN QUERY SELECT p_id AS "ID";
    END IF;
END;
$$ LANGUAGE plpgsql;
GRANT EXECUTE ON FUNCTION "__mj_bizappsforms"."spDeleteFormAutomationRun" TO "cdp_Developer";
GRANT EXECUTE ON FUNCTION "__mj_bizappsforms"."spDeleteFormAutomationRun" TO "cdp_Integration";
