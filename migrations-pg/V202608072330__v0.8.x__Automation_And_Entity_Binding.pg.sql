-- ============================================================================
-- MemberJunction PostgreSQL Migration — V202608072330__v0.8.x__Automation_And_Entity_Binding.sql
-- Split-and-regenerate with INLINE NATIVE CodeGen baking: hand-written DDL transpiled
-- (AST dialect), metadata DML inline, and CodeGen objects (views/sprocs/triggers/grants)
-- baked natively from `mj codegen`. Applies standalone via `mj migrate` — no deploy codegen.
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS "pgcrypto";
CREATE SCHEMA IF NOT EXISTS __mj_bizappsforms;
SET search_path TO __mj_bizappsforms, public;
SET standard_conforming_strings = on;

/* ============================================================================= */
/* On-submit automation layer + entity binding */
/* Fulfils plans/ON_SUBMIT_AUTOMATION_SPEC.md §3 and plans/ENTITY_BINDING_SPEC.md §4. */
/* Both land together because the settled v1 scope is the full layer (binding spec §13.1): */
/* FormAutomation carries `EntityBinding` as a target type from the start, so splitting them */
/* would mean shipping a CHECK constraint and an FK we already know we are about to widen. */
/* Conventions (migrations/CLAUDE.md): hardcoded UUIDs are not needed here (no seed rows); */
/* no __mj_* timestamp columns and no FK indexes — CodeGen adds both; sp_addextendedproperty */
/* on every business column, because CodeGen turns those into entity-field descriptions; */
/* CHECK constraints on value-list columns, because CodeGen parses them into value lists. */
/* Creation order is FK order: FormEntityBinding precedes FormAutomation, which references it. */
/* ============================================================================= */
/* ------------------------------------------------------------------------- */
/* FormEntityBinding: "submissions to this form create/update a record of entity X" */
/* ------------------------------------------------------------------------- */
CREATE TABLE "__mj_bizappsforms"."FormEntityBinding" (
  "ID" UUID NOT NULL DEFAULT GEN_RANDOM_UUID(),
  "FormID" UUID NOT NULL,
  "Name" VARCHAR(255) NOT NULL,
  "Description" TEXT NULL,
  "TargetEntityID" UUID NOT NULL,
  "TargetEntityName" VARCHAR(500) NOT NULL,
  "FieldMappings" TEXT NOT NULL,
  "IdentityRule" TEXT NOT NULL,
  "MergePolicy" TEXT NULL,
  "Status" VARCHAR(20) NOT NULL DEFAULT 'Active',
  CONSTRAINT "PK_FormEntityBinding" PRIMARY KEY ("ID"),
  CONSTRAINT "FK_FormEntityBinding_Form" FOREIGN KEY ("FormID") REFERENCES "__mj_bizappsforms"."Form" (
    "ID"
  ),
  CONSTRAINT "FK_FormEntityBinding_TargetEntity" FOREIGN KEY ("TargetEntityID") REFERENCES "__mj"."Entity" (
    "ID"
  ),
  CONSTRAINT "CK_FormEntityBinding_Status" CHECK ("Status" IN ('Active', 'Disabled'))
);

/* ------------------------------------------------------------------------- */
/* FormAutomation: per-form on-submit configuration (the authoring store) */
/* ------------------------------------------------------------------------- */
CREATE TABLE "__mj_bizappsforms"."FormAutomation" (
  "ID" UUID NOT NULL DEFAULT GEN_RANDOM_UUID(),
  "FormID" UUID NOT NULL,
  "Name" VARCHAR(255) NOT NULL,
  "Description" TEXT NULL,
  "TargetType" VARCHAR(20) NOT NULL,
  "ActionID" UUID NULL,
  "AgentID" UUID NULL,
  "BindingID" UUID NULL,
  "Trigger" VARCHAR(30) NOT NULL DEFAULT 'OnComplete',
  "ExecutionMode" VARCHAR(10) NOT NULL DEFAULT 'Async',
  "DisplayOrder" INT NOT NULL DEFAULT 0,
  "ConditionalRule" TEXT NULL,
  "ParameterMapping" TEXT NULL,
  "ContinueOnError" BOOLEAN NOT NULL DEFAULT TRUE,
  "TimeoutMS" INT NULL,
  "IsActive" BOOLEAN NOT NULL DEFAULT TRUE,
  CONSTRAINT "PK_FormAutomation" PRIMARY KEY ("ID"),
  CONSTRAINT "FK_FormAutomation_Form" FOREIGN KEY ("FormID") REFERENCES "__mj_bizappsforms"."Form" (
    "ID"
  ),
  CONSTRAINT "FK_FormAutomation_Action" FOREIGN KEY ("ActionID") REFERENCES "__mj"."Action" (
    "ID"
  ),
  CONSTRAINT "FK_FormAutomation_Agent" FOREIGN KEY ("AgentID") REFERENCES "__mj"."AIAgent" (
    "ID"
  ),
  CONSTRAINT "FK_FormAutomation_Binding" FOREIGN KEY ("BindingID") REFERENCES "__mj_bizappsforms"."FormEntityBinding" (
    "ID"
  ),
  CONSTRAINT "CK_FormAutomation_TargetType" CHECK ("TargetType" IN ('Action', 'Agent', 'EntityBinding')),
  CONSTRAINT "CK_FormAutomation_Trigger" CHECK ("Trigger" IN ('OnComplete', 'OnPartial', 'OnCompleteOrPartial')),
  CONSTRAINT "CK_FormAutomation_ExecutionMode" CHECK ("ExecutionMode" IN ('Sync', 'Async')),
  CONSTRAINT "CK_FormAutomation_SingleTarget" CHECK ((
    "TargetType" = 'Action'
    AND NOT "ActionID" IS NULL
    AND "AgentID" IS NULL
    AND "BindingID" IS NULL
  )
  OR (
    "TargetType" = 'Agent'
    AND NOT "AgentID" IS NULL
    AND "ActionID" IS NULL
    AND "BindingID" IS NULL
  )
  OR (
    "TargetType" = 'EntityBinding'
    AND NOT "BindingID" IS NULL
    AND "ActionID" IS NULL
    AND "AgentID" IS NULL
  ))
);

/* ------------------------------------------------------------------------- */
/* FormAutomationRun: one execution attempt (observability + the retry watermark) */
/* ------------------------------------------------------------------------- */
CREATE TABLE "__mj_bizappsforms"."FormAutomationRun" (
  "ID" UUID NOT NULL DEFAULT GEN_RANDOM_UUID(),
  "FormAutomationID" UUID NOT NULL,
  "FormResponseID" UUID NOT NULL,
  "Status" VARCHAR(20) NOT NULL DEFAULT 'Pending',
  "AttemptCount" INT NOT NULL DEFAULT 0,
  "StartedAt" TIMESTAMPTZ NULL,
  "CompletedAt" TIMESTAMPTZ NULL,
  "ActionExecutionLogID" UUID NULL,
  "AIAgentRunID" UUID NULL,
  "ErrorMessage" TEXT NULL,
  "OutputSummary" TEXT NULL,
  CONSTRAINT "PK_FormAutomationRun" PRIMARY KEY ("ID"),
  CONSTRAINT "FK_FormAutomationRun_Automation" FOREIGN KEY ("FormAutomationID") REFERENCES "__mj_bizappsforms"."FormAutomation" (
    "ID"
  ),
  CONSTRAINT "FK_FormAutomationRun_Response" FOREIGN KEY ("FormResponseID") REFERENCES "__mj_bizappsforms"."FormResponse" (
    "ID"
  ),
  CONSTRAINT "FK_FormAutomationRun_ActionExecutionLog" FOREIGN KEY ("ActionExecutionLogID") REFERENCES "__mj"."ActionExecutionLog" (
    "ID"
  ),
  CONSTRAINT "FK_FormAutomationRun_AIAgentRun" FOREIGN KEY ("AIAgentRunID") REFERENCES "__mj"."AIAgentRun" (
    "ID"
  ),
  CONSTRAINT "CK_FormAutomationRun_Status" CHECK ("Status" IN ('Pending', 'Running', 'Succeeded', 'Failed', 'Skipped'))
);

/* ------------------------------------------------------------------------- */
/* FormEntityBindingRecord: which record a submission produced (the identity ledger) */
/* ------------------------------------------------------------------------- */
CREATE TABLE "__mj_bizappsforms"."FormEntityBindingRecord" (
  "ID" UUID NOT NULL DEFAULT GEN_RANDOM_UUID(),
  "BindingID" UUID NOT NULL,
  "FormResponseID" UUID NOT NULL,
  "TargetEntityID" UUID NOT NULL,
  "TargetRecordID" VARCHAR(750) NULL,
  "Outcome" VARCHAR(20) NOT NULL,
  "WrittenFields" TEXT NULL,
  CONSTRAINT "PK_FormEntityBindingRecord" PRIMARY KEY ("ID"),
  CONSTRAINT "FK_FormEntityBindingRecord_Binding" FOREIGN KEY ("BindingID") REFERENCES "__mj_bizappsforms"."FormEntityBinding" (
    "ID"
  ),
  CONSTRAINT "FK_FormEntityBindingRecord_Response" FOREIGN KEY ("FormResponseID") REFERENCES "__mj_bizappsforms"."FormResponse" (
    "ID"
  ),
  CONSTRAINT "CK_FormEntityBindingRecord_Outcome" CHECK ("Outcome" IN ('Created', 'Merged', 'Unchanged', 'Skipped'))
);

/* The idempotency backstop. App-side "look for an existing row, then insert" loses the race */
/* between an inline execution and the recovery sweep re-driving the same response; this makes */
/* the second writer fail rather than produce a duplicate record silently. Not an FK index, so */
/* CodeGen will not add it. */
CREATE UNIQUE INDEX "UQ_FormEntityBindingRecord_Binding_Response" ON "__mj_bizappsforms"."FormEntityBindingRecord"("BindingID", "FormResponseID");

COMMENT ON TABLE __mj_bizappsforms."FormEntityBinding" IS 'Declares that submissions to a form create or update a record of a target entity, via a field mapping, an identity rule and a merge policy';

COMMENT ON COLUMN __mj_bizappsforms."FormEntityBinding"."Name" IS 'Author-facing label for this binding, e.g. "Create CRM Lead"';

COMMENT ON COLUMN __mj_bizappsforms."FormEntityBinding"."Description" IS 'What this binding is for';

COMMENT ON COLUMN __mj_bizappsforms."FormEntityBinding"."TargetEntityID" IS 'Entity whose records this binding writes';

COMMENT ON COLUMN __mj_bizappsforms."FormEntityBinding"."TargetEntityName" IS 'Name of the target entity, stored alongside the ID because a runtime-created entity has a different ID in each environment and the name is the only portable handle';

COMMENT ON COLUMN __mj_bizappsforms."FormEntityBinding"."FieldMappings" IS 'JSON mapping of question GUIDs to target entity fields, with optional per-field transforms and conditions';

COMMENT ON COLUMN __mj_bizappsforms."FormEntityBinding"."IdentityRule" IS 'JSON rule deciding whether a submission updates an existing record or creates one: match fields, tenant scope, and what to do on no match or several';

COMMENT ON COLUMN __mj_bizappsforms."FormEntityBinding"."MergePolicy" IS 'JSON per-field merge policy (neverBlank, latestWins, writeOnce). Null means neverBlank throughout';

COMMENT ON COLUMN __mj_bizappsforms."FormEntityBinding"."Status" IS 'Whether this binding is eligible to run';

COMMENT ON TABLE __mj_bizappsforms."FormAutomation" IS 'One configured on-submit automation for a form: an Action, an Agent or an entity binding, with its trigger, ordering, condition and execution mode';

COMMENT ON COLUMN __mj_bizappsforms."FormAutomation"."Name" IS 'Author-facing label, e.g. "Email confirmation"';

COMMENT ON COLUMN __mj_bizappsforms."FormAutomation"."Description" IS 'What this automation is for';

COMMENT ON COLUMN __mj_bizappsforms."FormAutomation"."TargetType" IS 'Which kind of target runs: Action, Agent or EntityBinding';

COMMENT ON COLUMN __mj_bizappsforms."FormAutomation"."ActionID" IS 'The MJ Action to run; set only when TargetType is Action';

COMMENT ON COLUMN __mj_bizappsforms."FormAutomation"."AgentID" IS 'The MJ AI Agent to run; set only when TargetType is Agent';

COMMENT ON COLUMN __mj_bizappsforms."FormAutomation"."BindingID" IS 'The entity binding to execute; set only when TargetType is EntityBinding';

COMMENT ON COLUMN __mj_bizappsforms."FormAutomation"."Trigger" IS 'Which save fires this automation: a completed submission, a partial autosave, or both';

COMMENT ON COLUMN __mj_bizappsforms."FormAutomation"."ExecutionMode" IS 'Sync automations are awaited before the respondent sees a confirmation; Async are dispatched without waiting';

COMMENT ON COLUMN __mj_bizappsforms."FormAutomation"."DisplayOrder" IS 'Run order within an execution mode; Sync automations always run before Async ones regardless';

COMMENT ON COLUMN __mj_bizappsforms."FormAutomation"."ConditionalRule" IS 'JSON condition over the response answers; when it does not hold the automation is recorded as skipped rather than run. Null means always run';

COMMENT ON COLUMN __mj_bizappsforms."FormAutomation"."ParameterMapping" IS 'JSON describing how the target''s inputs are built from response context, static values and specific answers. Null means the standard response context ids';

COMMENT ON COLUMN __mj_bizappsforms."FormAutomation"."ContinueOnError" IS 'When false, a failure halts the remaining Sync automations for that response';

COMMENT ON COLUMN __mj_bizappsforms."FormAutomation"."TimeoutMS" IS 'Optional per-automation execution cap in milliseconds';

COMMENT ON COLUMN __mj_bizappsforms."FormAutomation"."IsActive" IS 'Whether this automation is eligible to run';

COMMENT ON TABLE __mj_bizappsforms."FormAutomationRun" IS 'One execution attempt of an automation against one response, linking out to the MJ action or agent log that holds the detail';

COMMENT ON COLUMN __mj_bizappsforms."FormAutomationRun"."Status" IS 'Outcome of this attempt. Skipped means a condition did not hold, which the MJ logs cannot record';

COMMENT ON COLUMN __mj_bizappsforms."FormAutomationRun"."AttemptCount" IS 'How many times this automation has been attempted for this response; the recovery sweep stops re-driving at the configured cap';

COMMENT ON COLUMN __mj_bizappsforms."FormAutomationRun"."StartedAt" IS 'When this attempt began';

COMMENT ON COLUMN __mj_bizappsforms."FormAutomationRun"."CompletedAt" IS 'When this attempt finished, successfully or not';

COMMENT ON COLUMN __mj_bizappsforms."FormAutomationRun"."ActionExecutionLogID" IS 'The MJ action execution log for this attempt, when an Action ran';

COMMENT ON COLUMN __mj_bizappsforms."FormAutomationRun"."AIAgentRunID" IS 'The MJ agent run for this attempt, when an Agent ran';

COMMENT ON COLUMN __mj_bizappsforms."FormAutomationRun"."ErrorMessage" IS 'Why this attempt failed';

COMMENT ON COLUMN __mj_bizappsforms."FormAutomationRun"."OutputSummary" IS 'JSON digest of the result, small enough to show in an activity view';

COMMENT ON TABLE __mj_bizappsforms."FormEntityBindingRecord" IS 'Durable record of which target record a submission produced, making re-execution idempotent and the lineage queryable';

COMMENT ON COLUMN __mj_bizappsforms."FormEntityBindingRecord"."TargetEntityID" IS 'Entity the record belongs to, captured at execution time';

COMMENT ON COLUMN __mj_bizappsforms."FormEntityBindingRecord"."TargetRecordID" IS 'Primary key of the record written, pipe-joined for a composite key. Null when the binding was skipped';

COMMENT ON COLUMN __mj_bizappsforms."FormEntityBindingRecord"."Outcome" IS 'What the binding did: created a record, merged into an existing one, changed nothing, or skipped';

COMMENT ON COLUMN __mj_bizappsforms."FormEntityBindingRecord"."WrittenFields" IS 'JSON list of the field names actually written by this execution';

/* ============================================================================= */
/* CodeGen output for the four entities above (views, CRUD procedures, and the */
/* __mj metadata rows). Appended per migrations/CLAUDE.md so another environment */
/* gets the entities themselves, not just the tables: without this a fresh install */
/* would have the schema and no way to read or write it through MJ. */
/* Generated by `npm run mj:codegen` after applying the DDL above. */
/* ============================================================================= */
/* SQL generated to create new entity MJ_BizApps_Forms: Form Entity Bindings */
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
    'c7f71a7d-fa84-45e8-bde3-fe1ccc46a778',
    'MJ_BizApps_Forms: Form Entity Bindings',
    'Form Entity Bindings',
    'Declares that submissions to a form create or update a record of a target entity, via a field mapping, an identity rule and a merge policy',
    NULL,
    'FormEntityBinding',
    'vwFormEntityBindings',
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
/* SQL generated to add new entity MJ_BizApps_Forms: Form Entity Bindings to application ID: 'C2B2D4AF-0FC5-4301-A4FD-D59731AF33C8' */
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
    'c7f71a7d-fa84-45e8-bde3-fe1ccc46a778',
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
/* SQL generated to add new permission for entity MJ_BizApps_Forms: Form Entity Bindings for role UI */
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
    'c7f71a7d-fa84-45e8-bde3-fe1ccc46a778',
    'E0AFCCEC-6A37-EF11-86D4-000D3A4E707E',
    TRUE,
    FALSE,
    FALSE,
    FALSE,
    NOW(),
    NOW()
  );
/* SQL generated to add new permission for entity MJ_BizApps_Forms: Form Entity Bindings for role Developer */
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
    'c7f71a7d-fa84-45e8-bde3-fe1ccc46a778',
    'DEAFCCEC-6A37-EF11-86D4-000D3A4E707E',
    TRUE,
    TRUE,
    TRUE,
    TRUE,
    NOW(),
    NOW()
  );
/* SQL generated to add new permission for entity MJ_BizApps_Forms: Form Entity Bindings for role Integration */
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
    'c7f71a7d-fa84-45e8-bde3-fe1ccc46a778',
    'DFAFCCEC-6A37-EF11-86D4-000D3A4E707E',
    TRUE,
    TRUE,
    TRUE,
    TRUE,
    NOW(),
    NOW()
  );
/* SQL generated to create new entity MJ_BizApps_Forms: Form Automations */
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
    'b91defe0-a2c5-4462-bbc3-d3bfd01d631a',
    'MJ_BizApps_Forms: Form Automations',
    'Form Automations',
    'One configured on-submit automation for a form: an Action, an Agent or an entity binding, with its trigger, ordering, condition and execution mode',
    NULL,
    'FormAutomation',
    'vwFormAutomations',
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
/* SQL generated to add new entity MJ_BizApps_Forms: Form Automations to application ID: 'C2B2D4AF-0FC5-4301-A4FD-D59731AF33C8' */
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
    'b91defe0-a2c5-4462-bbc3-d3bfd01d631a',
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
/* SQL generated to add new permission for entity MJ_BizApps_Forms: Form Automations for role UI */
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
    'b91defe0-a2c5-4462-bbc3-d3bfd01d631a',
    'E0AFCCEC-6A37-EF11-86D4-000D3A4E707E',
    TRUE,
    FALSE,
    FALSE,
    FALSE,
    NOW(),
    NOW()
  );
/* SQL generated to add new permission for entity MJ_BizApps_Forms: Form Automations for role Developer */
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
    'b91defe0-a2c5-4462-bbc3-d3bfd01d631a',
    'DEAFCCEC-6A37-EF11-86D4-000D3A4E707E',
    TRUE,
    TRUE,
    TRUE,
    TRUE,
    NOW(),
    NOW()
  );
/* SQL generated to add new permission for entity MJ_BizApps_Forms: Form Automations for role Integration */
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
    'b91defe0-a2c5-4462-bbc3-d3bfd01d631a',
    'DFAFCCEC-6A37-EF11-86D4-000D3A4E707E',
    TRUE,
    TRUE,
    TRUE,
    TRUE,
    NOW(),
    NOW()
  );
/* SQL generated to create new entity MJ_BizApps_Forms: Form Automation Runs */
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
    'dc399b21-517e-4e71-9571-037ab9e2641e',
    'MJ_BizApps_Forms: Form Automation Runs',
    'Form Automation Runs',
    'One execution attempt of an automation against one response, linking out to the MJ action or agent log that holds the detail',
    NULL,
    'FormAutomationRun',
    'vwFormAutomationRuns',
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
/* SQL generated to add new entity MJ_BizApps_Forms: Form Automation Runs to application ID: 'C2B2D4AF-0FC5-4301-A4FD-D59731AF33C8' */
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
    'dc399b21-517e-4e71-9571-037ab9e2641e',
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
/* SQL generated to add new permission for entity MJ_BizApps_Forms: Form Automation Runs for role UI */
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
    'dc399b21-517e-4e71-9571-037ab9e2641e',
    'E0AFCCEC-6A37-EF11-86D4-000D3A4E707E',
    TRUE,
    FALSE,
    FALSE,
    FALSE,
    NOW(),
    NOW()
  );
/* SQL generated to add new permission for entity MJ_BizApps_Forms: Form Automation Runs for role Developer */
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
    'dc399b21-517e-4e71-9571-037ab9e2641e',
    'DEAFCCEC-6A37-EF11-86D4-000D3A4E707E',
    TRUE,
    TRUE,
    TRUE,
    TRUE,
    NOW(),
    NOW()
  );
/* SQL generated to add new permission for entity MJ_BizApps_Forms: Form Automation Runs for role Integration */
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
    'dc399b21-517e-4e71-9571-037ab9e2641e',
    'DFAFCCEC-6A37-EF11-86D4-000D3A4E707E',
    TRUE,
    TRUE,
    TRUE,
    TRUE,
    NOW(),
    NOW()
  );
/* SQL generated to create new entity MJ_BizApps_Forms: Form Entity Binding Records */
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
    'ed974050-6da2-40da-813b-38927002246b',
    'MJ_BizApps_Forms: Form Entity Binding Records',
    'Form Entity Binding Records',
    'Durable record of which target record a submission produced, making re-execution idempotent and the lineage queryable',
    NULL,
    'FormEntityBindingRecord',
    'vwFormEntityBindingRecords',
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
/* SQL generated to add new entity MJ_BizApps_Forms: Form Entity Binding Records to application ID: 'C2B2D4AF-0FC5-4301-A4FD-D59731AF33C8' */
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
    'ed974050-6da2-40da-813b-38927002246b',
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
/* SQL generated to add new permission for entity MJ_BizApps_Forms: Form Entity Binding Records for role UI */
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
    'ed974050-6da2-40da-813b-38927002246b',
    'E0AFCCEC-6A37-EF11-86D4-000D3A4E707E',
    TRUE,
    FALSE,
    FALSE,
    FALSE,
    NOW(),
    NOW()
  );
/* SQL generated to add new permission for entity MJ_BizApps_Forms: Form Entity Binding Records for role Developer */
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
    'ed974050-6da2-40da-813b-38927002246b',
    'DEAFCCEC-6A37-EF11-86D4-000D3A4E707E',
    TRUE,
    TRUE,
    TRUE,
    TRUE,
    NOW(),
    NOW()
  );
/* SQL generated to add new permission for entity MJ_BizApps_Forms: Form Entity Binding Records for role Integration */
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
    'ed974050-6da2-40da-813b-38927002246b',
    'DFAFCCEC-6A37-EF11-86D4-000D3A4E707E',
    TRUE,
    TRUE,
    TRUE,
    TRUE,
    NOW(),
    NOW()
  );
ALTER TABLE __mj_bizappsforms."FormAutomationRun"
ADD COLUMN "__mj_CreatedAt" TIMESTAMPTZ NULL /* SQL text to update existing entities from schema */ /* SQL text to add special date field __mj_CreatedAt to entity __mj_bizappsforms.FormAutomationRun */;

/* SQL text to add special date field __mj_CreatedAt to entity __mj_bizappsforms.FormAutomationRun */
UPDATE __mj_bizappsforms."FormAutomationRun" SET "__mj_CreatedAt" = NOW()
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
    WHERE tc.relname = 'FormAutomationRun' AND a.attname = '__mj_CreatedAt'
  LOOP
    EXECUTE format('DROP VIEW IF EXISTS %I.%I CASCADE', r.sch, r.vw);
  END LOOP;
END $$;
ALTER TABLE __mj_bizappsforms."FormAutomationRun" ALTER COLUMN "__mj_CreatedAt" TYPE TIMESTAMPTZ, ALTER COLUMN "__mj_CreatedAt" SET NOT NULL;

ALTER TABLE __mj_bizappsforms."FormAutomationRun" ALTER COLUMN "__mj_CreatedAt" SET DEFAULT NOW();

ALTER TABLE __mj_bizappsforms."FormAutomationRun"
ADD COLUMN "__mj_UpdatedAt" TIMESTAMPTZ NULL /* SQL text to add special date field __mj_UpdatedAt to entity __mj_bizappsforms.FormAutomationRun */;

/* SQL text to add special date field __mj_UpdatedAt to entity __mj_bizappsforms.FormAutomationRun */
UPDATE __mj_bizappsforms."FormAutomationRun" SET "__mj_UpdatedAt" = NOW()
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
    WHERE tc.relname = 'FormAutomationRun' AND a.attname = '__mj_UpdatedAt'
  LOOP
    EXECUTE format('DROP VIEW IF EXISTS %I.%I CASCADE', r.sch, r.vw);
  END LOOP;
END $$;
ALTER TABLE __mj_bizappsforms."FormAutomationRun" ALTER COLUMN "__mj_UpdatedAt" TYPE TIMESTAMPTZ, ALTER COLUMN "__mj_UpdatedAt" SET NOT NULL;

ALTER TABLE __mj_bizappsforms."FormAutomationRun" ALTER COLUMN "__mj_UpdatedAt" SET DEFAULT NOW();

ALTER TABLE __mj_bizappsforms."FormEntityBindingRecord"
ADD COLUMN "__mj_CreatedAt" TIMESTAMPTZ NULL /* SQL text to add special date field __mj_CreatedAt to entity __mj_bizappsforms.FormEntityBindingRecord */;

/* SQL text to add special date field __mj_CreatedAt to entity __mj_bizappsforms.FormEntityBindingRecord */
UPDATE __mj_bizappsforms."FormEntityBindingRecord" SET "__mj_CreatedAt" = NOW()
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
    WHERE tc.relname = 'FormEntityBindingRecord' AND a.attname = '__mj_CreatedAt'
  LOOP
    EXECUTE format('DROP VIEW IF EXISTS %I.%I CASCADE', r.sch, r.vw);
  END LOOP;
END $$;
ALTER TABLE __mj_bizappsforms."FormEntityBindingRecord" ALTER COLUMN "__mj_CreatedAt" TYPE TIMESTAMPTZ, ALTER COLUMN "__mj_CreatedAt" SET NOT NULL;

ALTER TABLE __mj_bizappsforms."FormEntityBindingRecord" ALTER COLUMN "__mj_CreatedAt" SET DEFAULT NOW();

ALTER TABLE __mj_bizappsforms."FormEntityBindingRecord"
ADD COLUMN "__mj_UpdatedAt" TIMESTAMPTZ NULL /* SQL text to add special date field __mj_UpdatedAt to entity __mj_bizappsforms.FormEntityBindingRecord */;

/* SQL text to add special date field __mj_UpdatedAt to entity __mj_bizappsforms.FormEntityBindingRecord */
UPDATE __mj_bizappsforms."FormEntityBindingRecord" SET "__mj_UpdatedAt" = NOW()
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
    WHERE tc.relname = 'FormEntityBindingRecord' AND a.attname = '__mj_UpdatedAt'
  LOOP
    EXECUTE format('DROP VIEW IF EXISTS %I.%I CASCADE', r.sch, r.vw);
  END LOOP;
END $$;
ALTER TABLE __mj_bizappsforms."FormEntityBindingRecord" ALTER COLUMN "__mj_UpdatedAt" TYPE TIMESTAMPTZ, ALTER COLUMN "__mj_UpdatedAt" SET NOT NULL;

ALTER TABLE __mj_bizappsforms."FormEntityBindingRecord" ALTER COLUMN "__mj_UpdatedAt" SET DEFAULT NOW();

ALTER TABLE __mj_bizappsforms."FormAutomation"
ADD COLUMN "__mj_CreatedAt" TIMESTAMPTZ NULL /* SQL text to add special date field __mj_CreatedAt to entity __mj_bizappsforms.FormAutomation */;

/* SQL text to add special date field __mj_CreatedAt to entity __mj_bizappsforms.FormAutomation */
UPDATE __mj_bizappsforms."FormAutomation" SET "__mj_CreatedAt" = NOW()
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
    WHERE tc.relname = 'FormAutomation' AND a.attname = '__mj_CreatedAt'
  LOOP
    EXECUTE format('DROP VIEW IF EXISTS %I.%I CASCADE', r.sch, r.vw);
  END LOOP;
END $$;
ALTER TABLE __mj_bizappsforms."FormAutomation" ALTER COLUMN "__mj_CreatedAt" TYPE TIMESTAMPTZ, ALTER COLUMN "__mj_CreatedAt" SET NOT NULL;

ALTER TABLE __mj_bizappsforms."FormAutomation" ALTER COLUMN "__mj_CreatedAt" SET DEFAULT NOW();

ALTER TABLE __mj_bizappsforms."FormAutomation"
ADD COLUMN "__mj_UpdatedAt" TIMESTAMPTZ NULL /* SQL text to add special date field __mj_UpdatedAt to entity __mj_bizappsforms.FormAutomation */;

/* SQL text to add special date field __mj_UpdatedAt to entity __mj_bizappsforms.FormAutomation */
UPDATE __mj_bizappsforms."FormAutomation" SET "__mj_UpdatedAt" = NOW()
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
    WHERE tc.relname = 'FormAutomation' AND a.attname = '__mj_UpdatedAt'
  LOOP
    EXECUTE format('DROP VIEW IF EXISTS %I.%I CASCADE', r.sch, r.vw);
  END LOOP;
END $$;
ALTER TABLE __mj_bizappsforms."FormAutomation" ALTER COLUMN "__mj_UpdatedAt" TYPE TIMESTAMPTZ, ALTER COLUMN "__mj_UpdatedAt" SET NOT NULL;

ALTER TABLE __mj_bizappsforms."FormAutomation" ALTER COLUMN "__mj_UpdatedAt" SET DEFAULT NOW();

ALTER TABLE __mj_bizappsforms."FormEntityBinding"
ADD COLUMN "__mj_CreatedAt" TIMESTAMPTZ NULL /* SQL text to add special date field __mj_CreatedAt to entity __mj_bizappsforms.FormEntityBinding */;

/* SQL text to add special date field __mj_CreatedAt to entity __mj_bizappsforms.FormEntityBinding */
UPDATE __mj_bizappsforms."FormEntityBinding" SET "__mj_CreatedAt" = NOW()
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
    WHERE tc.relname = 'FormEntityBinding' AND a.attname = '__mj_CreatedAt'
  LOOP
    EXECUTE format('DROP VIEW IF EXISTS %I.%I CASCADE', r.sch, r.vw);
  END LOOP;
END $$;
ALTER TABLE __mj_bizappsforms."FormEntityBinding" ALTER COLUMN "__mj_CreatedAt" TYPE TIMESTAMPTZ, ALTER COLUMN "__mj_CreatedAt" SET NOT NULL;

ALTER TABLE __mj_bizappsforms."FormEntityBinding" ALTER COLUMN "__mj_CreatedAt" SET DEFAULT NOW();

ALTER TABLE __mj_bizappsforms."FormEntityBinding"
ADD COLUMN "__mj_UpdatedAt" TIMESTAMPTZ NULL /* SQL text to add special date field __mj_UpdatedAt to entity __mj_bizappsforms.FormEntityBinding */;

/* SQL text to add special date field __mj_UpdatedAt to entity __mj_bizappsforms.FormEntityBinding */
UPDATE __mj_bizappsforms."FormEntityBinding" SET "__mj_UpdatedAt" = NOW()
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
    WHERE tc.relname = 'FormEntityBinding' AND a.attname = '__mj_UpdatedAt'
  LOOP
    EXECUTE format('DROP VIEW IF EXISTS %I.%I CASCADE', r.sch, r.vw);
  END LOOP;
END $$;
ALTER TABLE __mj_bizappsforms."FormEntityBinding" ALTER COLUMN "__mj_UpdatedAt" TYPE TIMESTAMPTZ, ALTER COLUMN "__mj_UpdatedAt" SET NOT NULL;

ALTER TABLE __mj_bizappsforms."FormEntityBinding" ALTER COLUMN "__mj_UpdatedAt" SET DEFAULT NOW();

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM "__mj"."EntityField" WHERE "ID" = 'c3251afc-4358-4e5f-8154-22e8aa62e273' OR ("EntityID" = 'DC399B21-517E-4E71-9571-037AB9E2641E' AND "Name" = 'ID')) THEN
    INSERT INTO "__mj"."EntityField" ("ID", "EntityID", "Sequence", "Name", "DisplayName", "Description", "Type", "Length", "Precision", "Scale", "AllowsNull", "DefaultValue", "AutoIncrement", "AllowUpdateAPI", "IsVirtual", "IsComputed", "RelatedEntityID", "RelatedEntityFieldName", "IsNameField", "IncludeInUserSearchAPI", "IncludeRelatedEntityNameFieldInBaseView", "DefaultInView", "IsPrimaryKey", "IsUnique", "RelatedEntityDisplayType", "__mj_CreatedAt", "__mj_UpdatedAt") VALUES ('c3251afc-4358-4e5f-8154-22e8aa62e273', 'DC399B21-517E-4E71-9571-037AB9E2641E' /* Entity: MJ_BizApps_Forms: Form Automation Runs */, 100001, 'ID', 'ID', NULL, 'uniqueidentifier', 16, 0, 0, FALSE, 'newsequentialid()', FALSE, FALSE, FALSE, FALSE, NULL, NULL, FALSE, TRUE, FALSE, FALSE, TRUE, TRUE, 'Search', NOW(), NOW());
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM "__mj"."EntityField" WHERE "ID" = '2ac71eeb-871a-4f09-9b72-1f351ab7a305' OR ("EntityID" = 'DC399B21-517E-4E71-9571-037AB9E2641E' AND "Name" = 'FormAutomationID')) THEN
    INSERT INTO "__mj"."EntityField" ("ID", "EntityID", "Sequence", "Name", "DisplayName", "Description", "Type", "Length", "Precision", "Scale", "AllowsNull", "DefaultValue", "AutoIncrement", "AllowUpdateAPI", "IsVirtual", "IsComputed", "RelatedEntityID", "RelatedEntityFieldName", "IsNameField", "IncludeInUserSearchAPI", "IncludeRelatedEntityNameFieldInBaseView", "DefaultInView", "IsPrimaryKey", "IsUnique", "RelatedEntityDisplayType", "__mj_CreatedAt", "__mj_UpdatedAt") VALUES ('2ac71eeb-871a-4f09-9b72-1f351ab7a305', 'DC399B21-517E-4E71-9571-037AB9E2641E' /* Entity: MJ_BizApps_Forms: Form Automation Runs */, 100002, 'FormAutomationID', 'Form Automation ID', NULL, 'uniqueidentifier', 16, 0, 0, FALSE, NULL, FALSE, TRUE, FALSE, FALSE, 'B91DEFE0-A2C5-4462-BBC3-D3BFD01D631A', 'ID', FALSE, FALSE, TRUE, FALSE, FALSE, FALSE, 'Search', NOW(), NOW());
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM "__mj"."EntityField" WHERE "ID" = '4b524be8-6c81-49ed-9aa5-b6e3c9d54635' OR ("EntityID" = 'DC399B21-517E-4E71-9571-037AB9E2641E' AND "Name" = 'FormResponseID')) THEN
    INSERT INTO "__mj"."EntityField" ("ID", "EntityID", "Sequence", "Name", "DisplayName", "Description", "Type", "Length", "Precision", "Scale", "AllowsNull", "DefaultValue", "AutoIncrement", "AllowUpdateAPI", "IsVirtual", "IsComputed", "RelatedEntityID", "RelatedEntityFieldName", "IsNameField", "IncludeInUserSearchAPI", "IncludeRelatedEntityNameFieldInBaseView", "DefaultInView", "IsPrimaryKey", "IsUnique", "RelatedEntityDisplayType", "__mj_CreatedAt", "__mj_UpdatedAt") VALUES ('4b524be8-6c81-49ed-9aa5-b6e3c9d54635', 'DC399B21-517E-4E71-9571-037AB9E2641E' /* Entity: MJ_BizApps_Forms: Form Automation Runs */, 100003, 'FormResponseID', 'Form Response ID', NULL, 'uniqueidentifier', 16, 0, 0, FALSE, NULL, FALSE, TRUE, FALSE, FALSE, '63600739-7165-4BDC-B7D7-19A1B1951DFA', 'ID', FALSE, FALSE, TRUE, FALSE, FALSE, FALSE, 'Search', NOW(), NOW());
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM "__mj"."EntityField" WHERE "ID" = '49c59e16-6142-4146-913b-e409d3b6a52e' OR ("EntityID" = 'DC399B21-517E-4E71-9571-037AB9E2641E' AND "Name" = 'Status')) THEN
    INSERT INTO "__mj"."EntityField" ("ID", "EntityID", "Sequence", "Name", "DisplayName", "Description", "Type", "Length", "Precision", "Scale", "AllowsNull", "DefaultValue", "AutoIncrement", "AllowUpdateAPI", "IsVirtual", "IsComputed", "RelatedEntityID", "RelatedEntityFieldName", "IsNameField", "IncludeInUserSearchAPI", "IncludeRelatedEntityNameFieldInBaseView", "DefaultInView", "IsPrimaryKey", "IsUnique", "RelatedEntityDisplayType", "__mj_CreatedAt", "__mj_UpdatedAt") VALUES ('49c59e16-6142-4146-913b-e409d3b6a52e', 'DC399B21-517E-4E71-9571-037AB9E2641E' /* Entity: MJ_BizApps_Forms: Form Automation Runs */, 100004, 'Status', 'Status', 'Outcome of this attempt. Skipped means a condition did not hold, which the MJ logs cannot record', 'nvarchar', 40, 0, 0, FALSE, 'Pending', FALSE, TRUE, FALSE, FALSE, NULL, NULL, FALSE, FALSE, FALSE, FALSE, FALSE, FALSE, 'Search', NOW(), NOW());
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM "__mj"."EntityField" WHERE "ID" = 'c441c916-1d67-4621-9ea9-e0782d0cbdf3' OR ("EntityID" = 'DC399B21-517E-4E71-9571-037AB9E2641E' AND "Name" = 'AttemptCount')) THEN
    INSERT INTO "__mj"."EntityField" ("ID", "EntityID", "Sequence", "Name", "DisplayName", "Description", "Type", "Length", "Precision", "Scale", "AllowsNull", "DefaultValue", "AutoIncrement", "AllowUpdateAPI", "IsVirtual", "IsComputed", "RelatedEntityID", "RelatedEntityFieldName", "IsNameField", "IncludeInUserSearchAPI", "IncludeRelatedEntityNameFieldInBaseView", "DefaultInView", "IsPrimaryKey", "IsUnique", "RelatedEntityDisplayType", "__mj_CreatedAt", "__mj_UpdatedAt") VALUES ('c441c916-1d67-4621-9ea9-e0782d0cbdf3', 'DC399B21-517E-4E71-9571-037AB9E2641E' /* Entity: MJ_BizApps_Forms: Form Automation Runs */, 100005, 'AttemptCount', 'Attempt Count', 'How many times this automation has been attempted for this response; the recovery sweep stops re-driving at the configured cap', 'int', 4, 10, 0, FALSE, '(0)', FALSE, TRUE, FALSE, FALSE, NULL, NULL, FALSE, FALSE, FALSE, FALSE, FALSE, FALSE, 'Search', NOW(), NOW());
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM "__mj"."EntityField" WHERE "ID" = 'df958a16-1158-446c-8937-502e05416adb' OR ("EntityID" = 'DC399B21-517E-4E71-9571-037AB9E2641E' AND "Name" = 'StartedAt')) THEN
    INSERT INTO "__mj"."EntityField" ("ID", "EntityID", "Sequence", "Name", "DisplayName", "Description", "Type", "Length", "Precision", "Scale", "AllowsNull", "DefaultValue", "AutoIncrement", "AllowUpdateAPI", "IsVirtual", "IsComputed", "RelatedEntityID", "RelatedEntityFieldName", "IsNameField", "IncludeInUserSearchAPI", "IncludeRelatedEntityNameFieldInBaseView", "DefaultInView", "IsPrimaryKey", "IsUnique", "RelatedEntityDisplayType", "__mj_CreatedAt", "__mj_UpdatedAt") VALUES ('df958a16-1158-446c-8937-502e05416adb', 'DC399B21-517E-4E71-9571-037AB9E2641E' /* Entity: MJ_BizApps_Forms: Form Automation Runs */, 100006, 'StartedAt', 'Started At', 'When this attempt began', 'datetimeoffset', 10, 34, 7, TRUE, NULL, FALSE, TRUE, FALSE, FALSE, NULL, NULL, FALSE, FALSE, FALSE, FALSE, FALSE, FALSE, 'Search', NOW(), NOW());
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM "__mj"."EntityField" WHERE "ID" = '5f6e63be-35c1-40f1-b995-2dc52179bf37' OR ("EntityID" = 'DC399B21-517E-4E71-9571-037AB9E2641E' AND "Name" = 'CompletedAt')) THEN
    INSERT INTO "__mj"."EntityField" ("ID", "EntityID", "Sequence", "Name", "DisplayName", "Description", "Type", "Length", "Precision", "Scale", "AllowsNull", "DefaultValue", "AutoIncrement", "AllowUpdateAPI", "IsVirtual", "IsComputed", "RelatedEntityID", "RelatedEntityFieldName", "IsNameField", "IncludeInUserSearchAPI", "IncludeRelatedEntityNameFieldInBaseView", "DefaultInView", "IsPrimaryKey", "IsUnique", "RelatedEntityDisplayType", "__mj_CreatedAt", "__mj_UpdatedAt") VALUES ('5f6e63be-35c1-40f1-b995-2dc52179bf37', 'DC399B21-517E-4E71-9571-037AB9E2641E' /* Entity: MJ_BizApps_Forms: Form Automation Runs */, 100007, 'CompletedAt', 'Completed At', 'When this attempt finished, successfully or not', 'datetimeoffset', 10, 34, 7, TRUE, NULL, FALSE, TRUE, FALSE, FALSE, NULL, NULL, FALSE, FALSE, FALSE, FALSE, FALSE, FALSE, 'Search', NOW(), NOW());
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM "__mj"."EntityField" WHERE "ID" = '6da010c3-b2e7-4634-88eb-33469f97f463' OR ("EntityID" = 'DC399B21-517E-4E71-9571-037AB9E2641E' AND "Name" = 'ActionExecutionLogID')) THEN
    INSERT INTO "__mj"."EntityField" ("ID", "EntityID", "Sequence", "Name", "DisplayName", "Description", "Type", "Length", "Precision", "Scale", "AllowsNull", "DefaultValue", "AutoIncrement", "AllowUpdateAPI", "IsVirtual", "IsComputed", "RelatedEntityID", "RelatedEntityFieldName", "IsNameField", "IncludeInUserSearchAPI", "IncludeRelatedEntityNameFieldInBaseView", "DefaultInView", "IsPrimaryKey", "IsUnique", "RelatedEntityDisplayType", "__mj_CreatedAt", "__mj_UpdatedAt") VALUES ('6da010c3-b2e7-4634-88eb-33469f97f463', 'DC399B21-517E-4E71-9571-037AB9E2641E' /* Entity: MJ_BizApps_Forms: Form Automation Runs */, 100008, 'ActionExecutionLogID', 'Action Execution Log ID', 'The MJ action execution log for this attempt, when an Action ran', 'uniqueidentifier', 16, 0, 0, TRUE, NULL, FALSE, TRUE, FALSE, FALSE, '3E248F34-2837-EF11-86D4-6045BDEE16E6', 'ID', FALSE, FALSE, TRUE, FALSE, FALSE, FALSE, 'Search', NOW(), NOW());
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM "__mj"."EntityField" WHERE "ID" = '9d5a556e-da8b-497f-be0b-e79ad04b1456' OR ("EntityID" = 'DC399B21-517E-4E71-9571-037AB9E2641E' AND "Name" = 'AIAgentRunID')) THEN
    INSERT INTO "__mj"."EntityField" ("ID", "EntityID", "Sequence", "Name", "DisplayName", "Description", "Type", "Length", "Precision", "Scale", "AllowsNull", "DefaultValue", "AutoIncrement", "AllowUpdateAPI", "IsVirtual", "IsComputed", "RelatedEntityID", "RelatedEntityFieldName", "IsNameField", "IncludeInUserSearchAPI", "IncludeRelatedEntityNameFieldInBaseView", "DefaultInView", "IsPrimaryKey", "IsUnique", "RelatedEntityDisplayType", "__mj_CreatedAt", "__mj_UpdatedAt") VALUES ('9d5a556e-da8b-497f-be0b-e79ad04b1456', 'DC399B21-517E-4E71-9571-037AB9E2641E' /* Entity: MJ_BizApps_Forms: Form Automation Runs */, 100009, 'AIAgentRunID', 'AI Agent Run ID', 'The MJ agent run for this attempt, when an Agent ran', 'uniqueidentifier', 16, 0, 0, TRUE, NULL, FALSE, TRUE, FALSE, FALSE, '5190AF93-4C39-4429-BDAA-0AEB492A0256', 'ID', FALSE, FALSE, TRUE, FALSE, FALSE, FALSE, 'Search', NOW(), NOW());
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM "__mj"."EntityField" WHERE "ID" = 'ac070fce-be4a-475c-82c9-604b8e2033be' OR ("EntityID" = 'DC399B21-517E-4E71-9571-037AB9E2641E' AND "Name" = 'ErrorMessage')) THEN
    INSERT INTO "__mj"."EntityField" ("ID", "EntityID", "Sequence", "Name", "DisplayName", "Description", "Type", "Length", "Precision", "Scale", "AllowsNull", "DefaultValue", "AutoIncrement", "AllowUpdateAPI", "IsVirtual", "IsComputed", "RelatedEntityID", "RelatedEntityFieldName", "IsNameField", "IncludeInUserSearchAPI", "IncludeRelatedEntityNameFieldInBaseView", "DefaultInView", "IsPrimaryKey", "IsUnique", "RelatedEntityDisplayType", "__mj_CreatedAt", "__mj_UpdatedAt") VALUES ('ac070fce-be4a-475c-82c9-604b8e2033be', 'DC399B21-517E-4E71-9571-037AB9E2641E' /* Entity: MJ_BizApps_Forms: Form Automation Runs */, 100010, 'ErrorMessage', 'Error Message', 'Why this attempt failed', 'nvarchar', -1, 0, 0, TRUE, NULL, FALSE, TRUE, FALSE, FALSE, NULL, NULL, FALSE, FALSE, FALSE, FALSE, FALSE, FALSE, 'Search', NOW(), NOW());
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM "__mj"."EntityField" WHERE "ID" = '78b90006-03e0-40f7-bbfa-0d6065a710a8' OR ("EntityID" = 'DC399B21-517E-4E71-9571-037AB9E2641E' AND "Name" = 'OutputSummary')) THEN
    INSERT INTO "__mj"."EntityField" ("ID", "EntityID", "Sequence", "Name", "DisplayName", "Description", "Type", "Length", "Precision", "Scale", "AllowsNull", "DefaultValue", "AutoIncrement", "AllowUpdateAPI", "IsVirtual", "IsComputed", "RelatedEntityID", "RelatedEntityFieldName", "IsNameField", "IncludeInUserSearchAPI", "IncludeRelatedEntityNameFieldInBaseView", "DefaultInView", "IsPrimaryKey", "IsUnique", "RelatedEntityDisplayType", "__mj_CreatedAt", "__mj_UpdatedAt") VALUES ('78b90006-03e0-40f7-bbfa-0d6065a710a8', 'DC399B21-517E-4E71-9571-037AB9E2641E' /* Entity: MJ_BizApps_Forms: Form Automation Runs */, 100011, 'OutputSummary', 'Output Summary', 'JSON digest of the result, small enough to show in an activity view', 'nvarchar', -1, 0, 0, TRUE, NULL, FALSE, TRUE, FALSE, FALSE, NULL, NULL, FALSE, FALSE, FALSE, FALSE, FALSE, FALSE, 'Search', NOW(), NOW());
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM "__mj"."EntityField" WHERE "ID" = '06ef5452-05cb-4754-a6e5-191a0b9229e8' OR ("EntityID" = 'DC399B21-517E-4E71-9571-037AB9E2641E' AND "Name" = '__mj_CreatedAt')) THEN
    INSERT INTO "__mj"."EntityField" ("ID", "EntityID", "Sequence", "Name", "DisplayName", "Description", "Type", "Length", "Precision", "Scale", "AllowsNull", "DefaultValue", "AutoIncrement", "AllowUpdateAPI", "IsVirtual", "IsComputed", "RelatedEntityID", "RelatedEntityFieldName", "IsNameField", "IncludeInUserSearchAPI", "IncludeRelatedEntityNameFieldInBaseView", "DefaultInView", "IsPrimaryKey", "IsUnique", "RelatedEntityDisplayType", "__mj_CreatedAt", "__mj_UpdatedAt") VALUES ('06ef5452-05cb-4754-a6e5-191a0b9229e8', 'DC399B21-517E-4E71-9571-037AB9E2641E' /* Entity: MJ_BizApps_Forms: Form Automation Runs */, 100012, '__mj_CreatedAt', 'Created At', NULL, 'datetimeoffset', 10, 34, 7, FALSE, 'getutcdate()', FALSE, FALSE, FALSE, FALSE, NULL, NULL, FALSE, FALSE, FALSE, FALSE, FALSE, FALSE, 'Search', NOW(), NOW());
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM "__mj"."EntityField" WHERE "ID" = 'ee11fca7-37ae-4357-96ea-b427ae97c4eb' OR ("EntityID" = 'DC399B21-517E-4E71-9571-037AB9E2641E' AND "Name" = '__mj_UpdatedAt')) THEN
    INSERT INTO "__mj"."EntityField" ("ID", "EntityID", "Sequence", "Name", "DisplayName", "Description", "Type", "Length", "Precision", "Scale", "AllowsNull", "DefaultValue", "AutoIncrement", "AllowUpdateAPI", "IsVirtual", "IsComputed", "RelatedEntityID", "RelatedEntityFieldName", "IsNameField", "IncludeInUserSearchAPI", "IncludeRelatedEntityNameFieldInBaseView", "DefaultInView", "IsPrimaryKey", "IsUnique", "RelatedEntityDisplayType", "__mj_CreatedAt", "__mj_UpdatedAt") VALUES ('ee11fca7-37ae-4357-96ea-b427ae97c4eb', 'DC399B21-517E-4E71-9571-037AB9E2641E' /* Entity: MJ_BizApps_Forms: Form Automation Runs */, 100013, '__mj_UpdatedAt', 'Updated At', NULL, 'datetimeoffset', 10, 34, 7, FALSE, 'getutcdate()', FALSE, FALSE, FALSE, FALSE, NULL, NULL, FALSE, FALSE, FALSE, FALSE, FALSE, FALSE, 'Search', NOW(), NOW());
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM "__mj"."EntityField" WHERE "ID" = 'e9d25b10-7929-4a19-a194-11db2af72f49' OR ("EntityID" = 'ED974050-6DA2-40DA-813B-38927002246B' AND "Name" = 'ID')) THEN
    INSERT INTO "__mj"."EntityField" ("ID", "EntityID", "Sequence", "Name", "DisplayName", "Description", "Type", "Length", "Precision", "Scale", "AllowsNull", "DefaultValue", "AutoIncrement", "AllowUpdateAPI", "IsVirtual", "IsComputed", "RelatedEntityID", "RelatedEntityFieldName", "IsNameField", "IncludeInUserSearchAPI", "IncludeRelatedEntityNameFieldInBaseView", "DefaultInView", "IsPrimaryKey", "IsUnique", "RelatedEntityDisplayType", "__mj_CreatedAt", "__mj_UpdatedAt") VALUES ('e9d25b10-7929-4a19-a194-11db2af72f49', 'ED974050-6DA2-40DA-813B-38927002246B' /* Entity: MJ_BizApps_Forms: Form Entity Binding Records */, 100001, 'ID', 'ID', NULL, 'uniqueidentifier', 16, 0, 0, FALSE, 'newsequentialid()', FALSE, FALSE, FALSE, FALSE, NULL, NULL, FALSE, TRUE, FALSE, FALSE, TRUE, TRUE, 'Search', NOW(), NOW());
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM "__mj"."EntityField" WHERE "ID" = '8dbd2922-11ec-4873-ac7e-f0805cda5c01' OR ("EntityID" = 'ED974050-6DA2-40DA-813B-38927002246B' AND "Name" = 'BindingID')) THEN
    INSERT INTO "__mj"."EntityField" ("ID", "EntityID", "Sequence", "Name", "DisplayName", "Description", "Type", "Length", "Precision", "Scale", "AllowsNull", "DefaultValue", "AutoIncrement", "AllowUpdateAPI", "IsVirtual", "IsComputed", "RelatedEntityID", "RelatedEntityFieldName", "IsNameField", "IncludeInUserSearchAPI", "IncludeRelatedEntityNameFieldInBaseView", "DefaultInView", "IsPrimaryKey", "IsUnique", "RelatedEntityDisplayType", "__mj_CreatedAt", "__mj_UpdatedAt") VALUES ('8dbd2922-11ec-4873-ac7e-f0805cda5c01', 'ED974050-6DA2-40DA-813B-38927002246B' /* Entity: MJ_BizApps_Forms: Form Entity Binding Records */, 100002, 'BindingID', 'Binding ID', NULL, 'uniqueidentifier', 16, 0, 0, FALSE, NULL, FALSE, TRUE, FALSE, FALSE, 'C7F71A7D-FA84-45E8-BDE3-FE1CCC46A778', 'ID', FALSE, FALSE, TRUE, FALSE, FALSE, TRUE, 'Search', NOW(), NOW());
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM "__mj"."EntityField" WHERE "ID" = 'ba8e088c-65bd-4fa6-870e-4e3ab919c38b' OR ("EntityID" = 'ED974050-6DA2-40DA-813B-38927002246B' AND "Name" = 'FormResponseID')) THEN
    INSERT INTO "__mj"."EntityField" ("ID", "EntityID", "Sequence", "Name", "DisplayName", "Description", "Type", "Length", "Precision", "Scale", "AllowsNull", "DefaultValue", "AutoIncrement", "AllowUpdateAPI", "IsVirtual", "IsComputed", "RelatedEntityID", "RelatedEntityFieldName", "IsNameField", "IncludeInUserSearchAPI", "IncludeRelatedEntityNameFieldInBaseView", "DefaultInView", "IsPrimaryKey", "IsUnique", "RelatedEntityDisplayType", "__mj_CreatedAt", "__mj_UpdatedAt") VALUES ('ba8e088c-65bd-4fa6-870e-4e3ab919c38b', 'ED974050-6DA2-40DA-813B-38927002246B' /* Entity: MJ_BizApps_Forms: Form Entity Binding Records */, 100003, 'FormResponseID', 'Form Response ID', NULL, 'uniqueidentifier', 16, 0, 0, FALSE, NULL, FALSE, TRUE, FALSE, FALSE, '63600739-7165-4BDC-B7D7-19A1B1951DFA', 'ID', FALSE, FALSE, TRUE, FALSE, FALSE, TRUE, 'Search', NOW(), NOW());
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM "__mj"."EntityField" WHERE "ID" = '5c0e24ef-7307-45af-aa8a-ccc1f27a5e3d' OR ("EntityID" = 'ED974050-6DA2-40DA-813B-38927002246B' AND "Name" = 'TargetEntityID')) THEN
    INSERT INTO "__mj"."EntityField" ("ID", "EntityID", "Sequence", "Name", "DisplayName", "Description", "Type", "Length", "Precision", "Scale", "AllowsNull", "DefaultValue", "AutoIncrement", "AllowUpdateAPI", "IsVirtual", "IsComputed", "RelatedEntityID", "RelatedEntityFieldName", "IsNameField", "IncludeInUserSearchAPI", "IncludeRelatedEntityNameFieldInBaseView", "DefaultInView", "IsPrimaryKey", "IsUnique", "RelatedEntityDisplayType", "__mj_CreatedAt", "__mj_UpdatedAt") VALUES ('5c0e24ef-7307-45af-aa8a-ccc1f27a5e3d', 'ED974050-6DA2-40DA-813B-38927002246B' /* Entity: MJ_BizApps_Forms: Form Entity Binding Records */, 100004, 'TargetEntityID', 'Target Entity ID', 'Entity the record belongs to, captured at execution time', 'uniqueidentifier', 16, 0, 0, FALSE, NULL, FALSE, TRUE, FALSE, FALSE, NULL, NULL, FALSE, FALSE, FALSE, FALSE, FALSE, FALSE, 'Search', NOW(), NOW());
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM "__mj"."EntityField" WHERE "ID" = 'd8664c7d-c78e-40aa-9e42-94cdf189dcb6' OR ("EntityID" = 'ED974050-6DA2-40DA-813B-38927002246B' AND "Name" = 'TargetRecordID')) THEN
    INSERT INTO "__mj"."EntityField" ("ID", "EntityID", "Sequence", "Name", "DisplayName", "Description", "Type", "Length", "Precision", "Scale", "AllowsNull", "DefaultValue", "AutoIncrement", "AllowUpdateAPI", "IsVirtual", "IsComputed", "RelatedEntityID", "RelatedEntityFieldName", "IsNameField", "IncludeInUserSearchAPI", "IncludeRelatedEntityNameFieldInBaseView", "DefaultInView", "IsPrimaryKey", "IsUnique", "RelatedEntityDisplayType", "__mj_CreatedAt", "__mj_UpdatedAt") VALUES ('d8664c7d-c78e-40aa-9e42-94cdf189dcb6', 'ED974050-6DA2-40DA-813B-38927002246B' /* Entity: MJ_BizApps_Forms: Form Entity Binding Records */, 100005, 'TargetRecordID', 'Target Record ID', 'Primary key of the record written, pipe-joined for a composite key. Null when the binding was skipped', 'nvarchar', 1500, 0, 0, TRUE, NULL, FALSE, TRUE, FALSE, FALSE, NULL, NULL, FALSE, FALSE, FALSE, FALSE, FALSE, FALSE, 'Search', NOW(), NOW());
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM "__mj"."EntityField" WHERE "ID" = 'cbffd659-71f2-47f5-b41e-e680e7bcc329' OR ("EntityID" = 'ED974050-6DA2-40DA-813B-38927002246B' AND "Name" = 'Outcome')) THEN
    INSERT INTO "__mj"."EntityField" ("ID", "EntityID", "Sequence", "Name", "DisplayName", "Description", "Type", "Length", "Precision", "Scale", "AllowsNull", "DefaultValue", "AutoIncrement", "AllowUpdateAPI", "IsVirtual", "IsComputed", "RelatedEntityID", "RelatedEntityFieldName", "IsNameField", "IncludeInUserSearchAPI", "IncludeRelatedEntityNameFieldInBaseView", "DefaultInView", "IsPrimaryKey", "IsUnique", "RelatedEntityDisplayType", "__mj_CreatedAt", "__mj_UpdatedAt") VALUES ('cbffd659-71f2-47f5-b41e-e680e7bcc329', 'ED974050-6DA2-40DA-813B-38927002246B' /* Entity: MJ_BizApps_Forms: Form Entity Binding Records */, 100006, 'Outcome', 'Outcome', 'What the binding did: created a record, merged into an existing one, changed nothing, or skipped', 'nvarchar', 40, 0, 0, FALSE, NULL, FALSE, TRUE, FALSE, FALSE, NULL, NULL, FALSE, FALSE, FALSE, FALSE, FALSE, FALSE, 'Search', NOW(), NOW());
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM "__mj"."EntityField" WHERE "ID" = 'efae5ed9-4fac-4c04-b553-f926d58a6d2d' OR ("EntityID" = 'ED974050-6DA2-40DA-813B-38927002246B' AND "Name" = 'WrittenFields')) THEN
    INSERT INTO "__mj"."EntityField" ("ID", "EntityID", "Sequence", "Name", "DisplayName", "Description", "Type", "Length", "Precision", "Scale", "AllowsNull", "DefaultValue", "AutoIncrement", "AllowUpdateAPI", "IsVirtual", "IsComputed", "RelatedEntityID", "RelatedEntityFieldName", "IsNameField", "IncludeInUserSearchAPI", "IncludeRelatedEntityNameFieldInBaseView", "DefaultInView", "IsPrimaryKey", "IsUnique", "RelatedEntityDisplayType", "__mj_CreatedAt", "__mj_UpdatedAt") VALUES ('efae5ed9-4fac-4c04-b553-f926d58a6d2d', 'ED974050-6DA2-40DA-813B-38927002246B' /* Entity: MJ_BizApps_Forms: Form Entity Binding Records */, 100007, 'WrittenFields', 'Written Fields', 'JSON list of the field names actually written by this execution', 'nvarchar', -1, 0, 0, TRUE, NULL, FALSE, TRUE, FALSE, FALSE, NULL, NULL, FALSE, FALSE, FALSE, FALSE, FALSE, FALSE, 'Search', NOW(), NOW());
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM "__mj"."EntityField" WHERE "ID" = '3263248f-8c5d-427e-97dd-ce246e6c9096' OR ("EntityID" = 'ED974050-6DA2-40DA-813B-38927002246B' AND "Name" = '__mj_CreatedAt')) THEN
    INSERT INTO "__mj"."EntityField" ("ID", "EntityID", "Sequence", "Name", "DisplayName", "Description", "Type", "Length", "Precision", "Scale", "AllowsNull", "DefaultValue", "AutoIncrement", "AllowUpdateAPI", "IsVirtual", "IsComputed", "RelatedEntityID", "RelatedEntityFieldName", "IsNameField", "IncludeInUserSearchAPI", "IncludeRelatedEntityNameFieldInBaseView", "DefaultInView", "IsPrimaryKey", "IsUnique", "RelatedEntityDisplayType", "__mj_CreatedAt", "__mj_UpdatedAt") VALUES ('3263248f-8c5d-427e-97dd-ce246e6c9096', 'ED974050-6DA2-40DA-813B-38927002246B' /* Entity: MJ_BizApps_Forms: Form Entity Binding Records */, 100008, '__mj_CreatedAt', 'Created At', NULL, 'datetimeoffset', 10, 34, 7, FALSE, 'getutcdate()', FALSE, FALSE, FALSE, FALSE, NULL, NULL, FALSE, FALSE, FALSE, FALSE, FALSE, FALSE, 'Search', NOW(), NOW());
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM "__mj"."EntityField" WHERE "ID" = 'cfd49358-2ab3-46c6-bc2c-18a62d4fdfb5' OR ("EntityID" = 'ED974050-6DA2-40DA-813B-38927002246B' AND "Name" = '__mj_UpdatedAt')) THEN
    INSERT INTO "__mj"."EntityField" ("ID", "EntityID", "Sequence", "Name", "DisplayName", "Description", "Type", "Length", "Precision", "Scale", "AllowsNull", "DefaultValue", "AutoIncrement", "AllowUpdateAPI", "IsVirtual", "IsComputed", "RelatedEntityID", "RelatedEntityFieldName", "IsNameField", "IncludeInUserSearchAPI", "IncludeRelatedEntityNameFieldInBaseView", "DefaultInView", "IsPrimaryKey", "IsUnique", "RelatedEntityDisplayType", "__mj_CreatedAt", "__mj_UpdatedAt") VALUES ('cfd49358-2ab3-46c6-bc2c-18a62d4fdfb5', 'ED974050-6DA2-40DA-813B-38927002246B' /* Entity: MJ_BizApps_Forms: Form Entity Binding Records */, 100009, '__mj_UpdatedAt', 'Updated At', NULL, 'datetimeoffset', 10, 34, 7, FALSE, 'getutcdate()', FALSE, FALSE, FALSE, FALSE, NULL, NULL, FALSE, FALSE, FALSE, FALSE, FALSE, FALSE, 'Search', NOW(), NOW());
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM "__mj"."EntityField" WHERE "ID" = 'eebb828b-ef0d-485c-89e5-1568efe4de52' OR ("EntityID" = 'B91DEFE0-A2C5-4462-BBC3-D3BFD01D631A' AND "Name" = 'ID')) THEN
    INSERT INTO "__mj"."EntityField" ("ID", "EntityID", "Sequence", "Name", "DisplayName", "Description", "Type", "Length", "Precision", "Scale", "AllowsNull", "DefaultValue", "AutoIncrement", "AllowUpdateAPI", "IsVirtual", "IsComputed", "RelatedEntityID", "RelatedEntityFieldName", "IsNameField", "IncludeInUserSearchAPI", "IncludeRelatedEntityNameFieldInBaseView", "DefaultInView", "IsPrimaryKey", "IsUnique", "RelatedEntityDisplayType", "__mj_CreatedAt", "__mj_UpdatedAt") VALUES ('eebb828b-ef0d-485c-89e5-1568efe4de52', 'B91DEFE0-A2C5-4462-BBC3-D3BFD01D631A' /* Entity: MJ_BizApps_Forms: Form Automations */, 100001, 'ID', 'ID', NULL, 'uniqueidentifier', 16, 0, 0, FALSE, 'newsequentialid()', FALSE, FALSE, FALSE, FALSE, NULL, NULL, FALSE, TRUE, FALSE, FALSE, TRUE, TRUE, 'Search', NOW(), NOW());
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM "__mj"."EntityField" WHERE "ID" = '8aedf24a-8cb6-43be-8f4e-77ad166118e0' OR ("EntityID" = 'B91DEFE0-A2C5-4462-BBC3-D3BFD01D631A' AND "Name" = 'FormID')) THEN
    INSERT INTO "__mj"."EntityField" ("ID", "EntityID", "Sequence", "Name", "DisplayName", "Description", "Type", "Length", "Precision", "Scale", "AllowsNull", "DefaultValue", "AutoIncrement", "AllowUpdateAPI", "IsVirtual", "IsComputed", "RelatedEntityID", "RelatedEntityFieldName", "IsNameField", "IncludeInUserSearchAPI", "IncludeRelatedEntityNameFieldInBaseView", "DefaultInView", "IsPrimaryKey", "IsUnique", "RelatedEntityDisplayType", "__mj_CreatedAt", "__mj_UpdatedAt") VALUES ('8aedf24a-8cb6-43be-8f4e-77ad166118e0', 'B91DEFE0-A2C5-4462-BBC3-D3BFD01D631A' /* Entity: MJ_BizApps_Forms: Form Automations */, 100002, 'FormID', 'Form ID', NULL, 'uniqueidentifier', 16, 0, 0, FALSE, NULL, FALSE, TRUE, FALSE, FALSE, 'C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8', 'ID', FALSE, FALSE, TRUE, FALSE, FALSE, FALSE, 'Search', NOW(), NOW());
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM "__mj"."EntityField" WHERE "ID" = '5d49b5ef-0752-47a9-9eda-1d46b2e4860a' OR ("EntityID" = 'B91DEFE0-A2C5-4462-BBC3-D3BFD01D631A' AND "Name" = 'Name')) THEN
    INSERT INTO "__mj"."EntityField" ("ID", "EntityID", "Sequence", "Name", "DisplayName", "Description", "Type", "Length", "Precision", "Scale", "AllowsNull", "DefaultValue", "AutoIncrement", "AllowUpdateAPI", "IsVirtual", "IsComputed", "RelatedEntityID", "RelatedEntityFieldName", "IsNameField", "IncludeInUserSearchAPI", "IncludeRelatedEntityNameFieldInBaseView", "DefaultInView", "IsPrimaryKey", "IsUnique", "RelatedEntityDisplayType", "__mj_CreatedAt", "__mj_UpdatedAt") VALUES ('5d49b5ef-0752-47a9-9eda-1d46b2e4860a', 'B91DEFE0-A2C5-4462-BBC3-D3BFD01D631A' /* Entity: MJ_BizApps_Forms: Form Automations */, 100003, 'Name', 'Name', 'Author-facing label, e.g. "Email confirmation"', 'nvarchar', 510, 0, 0, FALSE, NULL, FALSE, TRUE, FALSE, FALSE, NULL, NULL, TRUE, TRUE, FALSE, TRUE, FALSE, FALSE, 'Search', NOW(), NOW());
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM "__mj"."EntityField" WHERE "ID" = 'a7f6dfbc-d242-4288-8251-74d7fe1e1bb0' OR ("EntityID" = 'B91DEFE0-A2C5-4462-BBC3-D3BFD01D631A' AND "Name" = 'Description')) THEN
    INSERT INTO "__mj"."EntityField" ("ID", "EntityID", "Sequence", "Name", "DisplayName", "Description", "Type", "Length", "Precision", "Scale", "AllowsNull", "DefaultValue", "AutoIncrement", "AllowUpdateAPI", "IsVirtual", "IsComputed", "RelatedEntityID", "RelatedEntityFieldName", "IsNameField", "IncludeInUserSearchAPI", "IncludeRelatedEntityNameFieldInBaseView", "DefaultInView", "IsPrimaryKey", "IsUnique", "RelatedEntityDisplayType", "__mj_CreatedAt", "__mj_UpdatedAt") VALUES ('a7f6dfbc-d242-4288-8251-74d7fe1e1bb0', 'B91DEFE0-A2C5-4462-BBC3-D3BFD01D631A' /* Entity: MJ_BizApps_Forms: Form Automations */, 100004, 'Description', 'Description', 'What this automation is for', 'nvarchar', -1, 0, 0, TRUE, NULL, FALSE, TRUE, FALSE, FALSE, NULL, NULL, FALSE, FALSE, FALSE, FALSE, FALSE, FALSE, 'Search', NOW(), NOW());
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM "__mj"."EntityField" WHERE "ID" = '68929541-8a1c-4b91-b179-06517447c2b9' OR ("EntityID" = 'B91DEFE0-A2C5-4462-BBC3-D3BFD01D631A' AND "Name" = 'TargetType')) THEN
    INSERT INTO "__mj"."EntityField" ("ID", "EntityID", "Sequence", "Name", "DisplayName", "Description", "Type", "Length", "Precision", "Scale", "AllowsNull", "DefaultValue", "AutoIncrement", "AllowUpdateAPI", "IsVirtual", "IsComputed", "RelatedEntityID", "RelatedEntityFieldName", "IsNameField", "IncludeInUserSearchAPI", "IncludeRelatedEntityNameFieldInBaseView", "DefaultInView", "IsPrimaryKey", "IsUnique", "RelatedEntityDisplayType", "__mj_CreatedAt", "__mj_UpdatedAt") VALUES ('68929541-8a1c-4b91-b179-06517447c2b9', 'B91DEFE0-A2C5-4462-BBC3-D3BFD01D631A' /* Entity: MJ_BizApps_Forms: Form Automations */, 100005, 'TargetType', 'Target Type', 'Which kind of target runs: Action, Agent or EntityBinding', 'nvarchar', 40, 0, 0, FALSE, NULL, FALSE, TRUE, FALSE, FALSE, NULL, NULL, FALSE, FALSE, FALSE, FALSE, FALSE, FALSE, 'Search', NOW(), NOW());
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM "__mj"."EntityField" WHERE "ID" = 'd6dcca02-37b8-4b58-83cf-be56c880dbfa' OR ("EntityID" = 'B91DEFE0-A2C5-4462-BBC3-D3BFD01D631A' AND "Name" = 'ActionID')) THEN
    INSERT INTO "__mj"."EntityField" ("ID", "EntityID", "Sequence", "Name", "DisplayName", "Description", "Type", "Length", "Precision", "Scale", "AllowsNull", "DefaultValue", "AutoIncrement", "AllowUpdateAPI", "IsVirtual", "IsComputed", "RelatedEntityID", "RelatedEntityFieldName", "IsNameField", "IncludeInUserSearchAPI", "IncludeRelatedEntityNameFieldInBaseView", "DefaultInView", "IsPrimaryKey", "IsUnique", "RelatedEntityDisplayType", "__mj_CreatedAt", "__mj_UpdatedAt") VALUES ('d6dcca02-37b8-4b58-83cf-be56c880dbfa', 'B91DEFE0-A2C5-4462-BBC3-D3BFD01D631A' /* Entity: MJ_BizApps_Forms: Form Automations */, 100006, 'ActionID', 'Action ID', 'The MJ Action to run; set only when TargetType is Action', 'uniqueidentifier', 16, 0, 0, TRUE, NULL, FALSE, TRUE, FALSE, FALSE, '38248F34-2837-EF11-86D4-6045BDEE16E6', 'ID', FALSE, FALSE, TRUE, FALSE, FALSE, FALSE, 'Search', NOW(), NOW());
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM "__mj"."EntityField" WHERE "ID" = '047bb79d-9ab2-47d3-b7a7-cb0bc3fbb856' OR ("EntityID" = 'B91DEFE0-A2C5-4462-BBC3-D3BFD01D631A' AND "Name" = 'AgentID')) THEN
    INSERT INTO "__mj"."EntityField" ("ID", "EntityID", "Sequence", "Name", "DisplayName", "Description", "Type", "Length", "Precision", "Scale", "AllowsNull", "DefaultValue", "AutoIncrement", "AllowUpdateAPI", "IsVirtual", "IsComputed", "RelatedEntityID", "RelatedEntityFieldName", "IsNameField", "IncludeInUserSearchAPI", "IncludeRelatedEntityNameFieldInBaseView", "DefaultInView", "IsPrimaryKey", "IsUnique", "RelatedEntityDisplayType", "__mj_CreatedAt", "__mj_UpdatedAt") VALUES ('047bb79d-9ab2-47d3-b7a7-cb0bc3fbb856', 'B91DEFE0-A2C5-4462-BBC3-D3BFD01D631A' /* Entity: MJ_BizApps_Forms: Form Automations */, 100007, 'AgentID', 'Agent ID', 'The MJ AI Agent to run; set only when TargetType is Agent', 'uniqueidentifier', 16, 0, 0, TRUE, NULL, FALSE, TRUE, FALSE, FALSE, 'CDB135CC-6D3C-480B-90AE-25B7805F82C1', 'ID', FALSE, FALSE, TRUE, FALSE, FALSE, FALSE, 'Search', NOW(), NOW());
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM "__mj"."EntityField" WHERE "ID" = '299d07c0-8a27-4134-9317-a8050e57b0f8' OR ("EntityID" = 'B91DEFE0-A2C5-4462-BBC3-D3BFD01D631A' AND "Name" = 'BindingID')) THEN
    INSERT INTO "__mj"."EntityField" ("ID", "EntityID", "Sequence", "Name", "DisplayName", "Description", "Type", "Length", "Precision", "Scale", "AllowsNull", "DefaultValue", "AutoIncrement", "AllowUpdateAPI", "IsVirtual", "IsComputed", "RelatedEntityID", "RelatedEntityFieldName", "IsNameField", "IncludeInUserSearchAPI", "IncludeRelatedEntityNameFieldInBaseView", "DefaultInView", "IsPrimaryKey", "IsUnique", "RelatedEntityDisplayType", "__mj_CreatedAt", "__mj_UpdatedAt") VALUES ('299d07c0-8a27-4134-9317-a8050e57b0f8', 'B91DEFE0-A2C5-4462-BBC3-D3BFD01D631A' /* Entity: MJ_BizApps_Forms: Form Automations */, 100008, 'BindingID', 'Binding ID', 'The entity binding to execute; set only when TargetType is EntityBinding', 'uniqueidentifier', 16, 0, 0, TRUE, NULL, FALSE, TRUE, FALSE, FALSE, 'C7F71A7D-FA84-45E8-BDE3-FE1CCC46A778', 'ID', FALSE, FALSE, TRUE, FALSE, FALSE, FALSE, 'Search', NOW(), NOW());
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM "__mj"."EntityField" WHERE "ID" = '1546a699-24af-45ba-8601-9226aea943a6' OR ("EntityID" = 'B91DEFE0-A2C5-4462-BBC3-D3BFD01D631A' AND "Name" = 'Trigger')) THEN
    INSERT INTO "__mj"."EntityField" ("ID", "EntityID", "Sequence", "Name", "DisplayName", "Description", "Type", "Length", "Precision", "Scale", "AllowsNull", "DefaultValue", "AutoIncrement", "AllowUpdateAPI", "IsVirtual", "IsComputed", "RelatedEntityID", "RelatedEntityFieldName", "IsNameField", "IncludeInUserSearchAPI", "IncludeRelatedEntityNameFieldInBaseView", "DefaultInView", "IsPrimaryKey", "IsUnique", "RelatedEntityDisplayType", "__mj_CreatedAt", "__mj_UpdatedAt") VALUES ('1546a699-24af-45ba-8601-9226aea943a6', 'B91DEFE0-A2C5-4462-BBC3-D3BFD01D631A' /* Entity: MJ_BizApps_Forms: Form Automations */, 100009, 'Trigger', 'Trigger', 'Which save fires this automation: a completed submission, a partial autosave, or both', 'nvarchar', 60, 0, 0, FALSE, 'OnComplete', FALSE, TRUE, FALSE, FALSE, NULL, NULL, FALSE, FALSE, FALSE, FALSE, FALSE, FALSE, 'Search', NOW(), NOW());
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM "__mj"."EntityField" WHERE "ID" = 'fae87806-34b8-4d3d-a283-997e2a42fffd' OR ("EntityID" = 'B91DEFE0-A2C5-4462-BBC3-D3BFD01D631A' AND "Name" = 'ExecutionMode')) THEN
    INSERT INTO "__mj"."EntityField" ("ID", "EntityID", "Sequence", "Name", "DisplayName", "Description", "Type", "Length", "Precision", "Scale", "AllowsNull", "DefaultValue", "AutoIncrement", "AllowUpdateAPI", "IsVirtual", "IsComputed", "RelatedEntityID", "RelatedEntityFieldName", "IsNameField", "IncludeInUserSearchAPI", "IncludeRelatedEntityNameFieldInBaseView", "DefaultInView", "IsPrimaryKey", "IsUnique", "RelatedEntityDisplayType", "__mj_CreatedAt", "__mj_UpdatedAt") VALUES ('fae87806-34b8-4d3d-a283-997e2a42fffd', 'B91DEFE0-A2C5-4462-BBC3-D3BFD01D631A' /* Entity: MJ_BizApps_Forms: Form Automations */, 100010, 'ExecutionMode', 'Execution Mode', 'Sync automations are awaited before the respondent sees a confirmation; Async are dispatched without waiting', 'nvarchar', 20, 0, 0, FALSE, 'Async', FALSE, TRUE, FALSE, FALSE, NULL, NULL, FALSE, FALSE, FALSE, FALSE, FALSE, FALSE, 'Search', NOW(), NOW());
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM "__mj"."EntityField" WHERE "ID" = '57c81864-5aba-48a4-8a07-a9131c548ded' OR ("EntityID" = 'B91DEFE0-A2C5-4462-BBC3-D3BFD01D631A' AND "Name" = 'DisplayOrder')) THEN
    INSERT INTO "__mj"."EntityField" ("ID", "EntityID", "Sequence", "Name", "DisplayName", "Description", "Type", "Length", "Precision", "Scale", "AllowsNull", "DefaultValue", "AutoIncrement", "AllowUpdateAPI", "IsVirtual", "IsComputed", "RelatedEntityID", "RelatedEntityFieldName", "IsNameField", "IncludeInUserSearchAPI", "IncludeRelatedEntityNameFieldInBaseView", "DefaultInView", "IsPrimaryKey", "IsUnique", "RelatedEntityDisplayType", "__mj_CreatedAt", "__mj_UpdatedAt") VALUES ('57c81864-5aba-48a4-8a07-a9131c548ded', 'B91DEFE0-A2C5-4462-BBC3-D3BFD01D631A' /* Entity: MJ_BizApps_Forms: Form Automations */, 100011, 'DisplayOrder', 'Display Order', 'Run order within an execution mode; Sync automations always run before Async ones regardless', 'int', 4, 10, 0, FALSE, '(0)', FALSE, TRUE, FALSE, FALSE, NULL, NULL, FALSE, FALSE, FALSE, FALSE, FALSE, FALSE, 'Search', NOW(), NOW());
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM "__mj"."EntityField" WHERE "ID" = 'c0fc8e25-e3c1-4cf8-944b-ca7b54667cc6' OR ("EntityID" = 'B91DEFE0-A2C5-4462-BBC3-D3BFD01D631A' AND "Name" = 'ConditionalRule')) THEN
    INSERT INTO "__mj"."EntityField" ("ID", "EntityID", "Sequence", "Name", "DisplayName", "Description", "Type", "Length", "Precision", "Scale", "AllowsNull", "DefaultValue", "AutoIncrement", "AllowUpdateAPI", "IsVirtual", "IsComputed", "RelatedEntityID", "RelatedEntityFieldName", "IsNameField", "IncludeInUserSearchAPI", "IncludeRelatedEntityNameFieldInBaseView", "DefaultInView", "IsPrimaryKey", "IsUnique", "RelatedEntityDisplayType", "__mj_CreatedAt", "__mj_UpdatedAt") VALUES ('c0fc8e25-e3c1-4cf8-944b-ca7b54667cc6', 'B91DEFE0-A2C5-4462-BBC3-D3BFD01D631A' /* Entity: MJ_BizApps_Forms: Form Automations */, 100012, 'ConditionalRule', 'Conditional Rule', 'JSON condition over the response answers; when it does not hold the automation is recorded as skipped rather than run. Null means always run', 'nvarchar', -1, 0, 0, TRUE, NULL, FALSE, TRUE, FALSE, FALSE, NULL, NULL, FALSE, FALSE, FALSE, FALSE, FALSE, FALSE, 'Search', NOW(), NOW());
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM "__mj"."EntityField" WHERE "ID" = 'fdcdc7bc-cbda-4573-9dd6-c9a5a3b6ee78' OR ("EntityID" = 'B91DEFE0-A2C5-4462-BBC3-D3BFD01D631A' AND "Name" = 'ParameterMapping')) THEN
    INSERT INTO "__mj"."EntityField" ("ID", "EntityID", "Sequence", "Name", "DisplayName", "Description", "Type", "Length", "Precision", "Scale", "AllowsNull", "DefaultValue", "AutoIncrement", "AllowUpdateAPI", "IsVirtual", "IsComputed", "RelatedEntityID", "RelatedEntityFieldName", "IsNameField", "IncludeInUserSearchAPI", "IncludeRelatedEntityNameFieldInBaseView", "DefaultInView", "IsPrimaryKey", "IsUnique", "RelatedEntityDisplayType", "__mj_CreatedAt", "__mj_UpdatedAt") VALUES ('fdcdc7bc-cbda-4573-9dd6-c9a5a3b6ee78', 'B91DEFE0-A2C5-4462-BBC3-D3BFD01D631A' /* Entity: MJ_BizApps_Forms: Form Automations */, 100013, 'ParameterMapping', 'Parameter Mapping', 'JSON describing how the target''s inputs are built from response context, static values and specific answers. Null means the standard response context ids', 'nvarchar', -1, 0, 0, TRUE, NULL, FALSE, TRUE, FALSE, FALSE, NULL, NULL, FALSE, FALSE, FALSE, FALSE, FALSE, FALSE, 'Search', NOW(), NOW());
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM "__mj"."EntityField" WHERE "ID" = 'f70eddb9-d06d-4094-9007-43b771b531f1' OR ("EntityID" = 'B91DEFE0-A2C5-4462-BBC3-D3BFD01D631A' AND "Name" = 'ContinueOnError')) THEN
    INSERT INTO "__mj"."EntityField" ("ID", "EntityID", "Sequence", "Name", "DisplayName", "Description", "Type", "Length", "Precision", "Scale", "AllowsNull", "DefaultValue", "AutoIncrement", "AllowUpdateAPI", "IsVirtual", "IsComputed", "RelatedEntityID", "RelatedEntityFieldName", "IsNameField", "IncludeInUserSearchAPI", "IncludeRelatedEntityNameFieldInBaseView", "DefaultInView", "IsPrimaryKey", "IsUnique", "RelatedEntityDisplayType", "__mj_CreatedAt", "__mj_UpdatedAt") VALUES ('f70eddb9-d06d-4094-9007-43b771b531f1', 'B91DEFE0-A2C5-4462-BBC3-D3BFD01D631A' /* Entity: MJ_BizApps_Forms: Form Automations */, 100014, 'ContinueOnError', 'Continue On Error', 'When false, a failure halts the remaining Sync automations for that response', 'bit', 1, 1, 0, FALSE, '(1)', FALSE, TRUE, FALSE, FALSE, NULL, NULL, FALSE, FALSE, FALSE, FALSE, FALSE, FALSE, 'Search', NOW(), NOW());
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM "__mj"."EntityField" WHERE "ID" = 'ca7bdc83-a9e0-4372-882f-a3f349a78f3c' OR ("EntityID" = 'B91DEFE0-A2C5-4462-BBC3-D3BFD01D631A' AND "Name" = 'TimeoutMS')) THEN
    INSERT INTO "__mj"."EntityField" ("ID", "EntityID", "Sequence", "Name", "DisplayName", "Description", "Type", "Length", "Precision", "Scale", "AllowsNull", "DefaultValue", "AutoIncrement", "AllowUpdateAPI", "IsVirtual", "IsComputed", "RelatedEntityID", "RelatedEntityFieldName", "IsNameField", "IncludeInUserSearchAPI", "IncludeRelatedEntityNameFieldInBaseView", "DefaultInView", "IsPrimaryKey", "IsUnique", "RelatedEntityDisplayType", "__mj_CreatedAt", "__mj_UpdatedAt") VALUES ('ca7bdc83-a9e0-4372-882f-a3f349a78f3c', 'B91DEFE0-A2C5-4462-BBC3-D3BFD01D631A' /* Entity: MJ_BizApps_Forms: Form Automations */, 100015, 'TimeoutMS', 'Timeout MS', 'Optional per-automation execution cap in milliseconds', 'int', 4, 10, 0, TRUE, NULL, FALSE, TRUE, FALSE, FALSE, NULL, NULL, FALSE, FALSE, FALSE, FALSE, FALSE, FALSE, 'Search', NOW(), NOW());
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM "__mj"."EntityField" WHERE "ID" = '00e2d1ee-d335-482e-9f08-0cfb82ed6506' OR ("EntityID" = 'B91DEFE0-A2C5-4462-BBC3-D3BFD01D631A' AND "Name" = 'IsActive')) THEN
    INSERT INTO "__mj"."EntityField" ("ID", "EntityID", "Sequence", "Name", "DisplayName", "Description", "Type", "Length", "Precision", "Scale", "AllowsNull", "DefaultValue", "AutoIncrement", "AllowUpdateAPI", "IsVirtual", "IsComputed", "RelatedEntityID", "RelatedEntityFieldName", "IsNameField", "IncludeInUserSearchAPI", "IncludeRelatedEntityNameFieldInBaseView", "DefaultInView", "IsPrimaryKey", "IsUnique", "RelatedEntityDisplayType", "__mj_CreatedAt", "__mj_UpdatedAt") VALUES ('00e2d1ee-d335-482e-9f08-0cfb82ed6506', 'B91DEFE0-A2C5-4462-BBC3-D3BFD01D631A' /* Entity: MJ_BizApps_Forms: Form Automations */, 100016, 'IsActive', 'Is Active', 'Whether this automation is eligible to run', 'bit', 1, 1, 0, FALSE, '(1)', FALSE, TRUE, FALSE, FALSE, NULL, NULL, FALSE, FALSE, FALSE, FALSE, FALSE, FALSE, 'Search', NOW(), NOW());
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM "__mj"."EntityField" WHERE "ID" = '46de2666-3d81-4f32-ac46-d176b3a1c5f2' OR ("EntityID" = 'B91DEFE0-A2C5-4462-BBC3-D3BFD01D631A' AND "Name" = '__mj_CreatedAt')) THEN
    INSERT INTO "__mj"."EntityField" ("ID", "EntityID", "Sequence", "Name", "DisplayName", "Description", "Type", "Length", "Precision", "Scale", "AllowsNull", "DefaultValue", "AutoIncrement", "AllowUpdateAPI", "IsVirtual", "IsComputed", "RelatedEntityID", "RelatedEntityFieldName", "IsNameField", "IncludeInUserSearchAPI", "IncludeRelatedEntityNameFieldInBaseView", "DefaultInView", "IsPrimaryKey", "IsUnique", "RelatedEntityDisplayType", "__mj_CreatedAt", "__mj_UpdatedAt") VALUES ('46de2666-3d81-4f32-ac46-d176b3a1c5f2', 'B91DEFE0-A2C5-4462-BBC3-D3BFD01D631A' /* Entity: MJ_BizApps_Forms: Form Automations */, 100017, '__mj_CreatedAt', 'Created At', NULL, 'datetimeoffset', 10, 34, 7, FALSE, 'getutcdate()', FALSE, FALSE, FALSE, FALSE, NULL, NULL, FALSE, FALSE, FALSE, FALSE, FALSE, FALSE, 'Search', NOW(), NOW());
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM "__mj"."EntityField" WHERE "ID" = '33ee0833-e6a0-4585-8fc3-471886315c00' OR ("EntityID" = 'B91DEFE0-A2C5-4462-BBC3-D3BFD01D631A' AND "Name" = '__mj_UpdatedAt')) THEN
    INSERT INTO "__mj"."EntityField" ("ID", "EntityID", "Sequence", "Name", "DisplayName", "Description", "Type", "Length", "Precision", "Scale", "AllowsNull", "DefaultValue", "AutoIncrement", "AllowUpdateAPI", "IsVirtual", "IsComputed", "RelatedEntityID", "RelatedEntityFieldName", "IsNameField", "IncludeInUserSearchAPI", "IncludeRelatedEntityNameFieldInBaseView", "DefaultInView", "IsPrimaryKey", "IsUnique", "RelatedEntityDisplayType", "__mj_CreatedAt", "__mj_UpdatedAt") VALUES ('33ee0833-e6a0-4585-8fc3-471886315c00', 'B91DEFE0-A2C5-4462-BBC3-D3BFD01D631A' /* Entity: MJ_BizApps_Forms: Form Automations */, 100018, '__mj_UpdatedAt', 'Updated At', NULL, 'datetimeoffset', 10, 34, 7, FALSE, 'getutcdate()', FALSE, FALSE, FALSE, FALSE, NULL, NULL, FALSE, FALSE, FALSE, FALSE, FALSE, FALSE, 'Search', NOW(), NOW());
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM "__mj"."EntityField" WHERE "ID" = '12a1d241-395d-4b2b-8298-03e16d743a6b' OR ("EntityID" = 'C7F71A7D-FA84-45E8-BDE3-FE1CCC46A778' AND "Name" = 'ID')) THEN
    INSERT INTO "__mj"."EntityField" ("ID", "EntityID", "Sequence", "Name", "DisplayName", "Description", "Type", "Length", "Precision", "Scale", "AllowsNull", "DefaultValue", "AutoIncrement", "AllowUpdateAPI", "IsVirtual", "IsComputed", "RelatedEntityID", "RelatedEntityFieldName", "IsNameField", "IncludeInUserSearchAPI", "IncludeRelatedEntityNameFieldInBaseView", "DefaultInView", "IsPrimaryKey", "IsUnique", "RelatedEntityDisplayType", "__mj_CreatedAt", "__mj_UpdatedAt") VALUES ('12a1d241-395d-4b2b-8298-03e16d743a6b', 'C7F71A7D-FA84-45E8-BDE3-FE1CCC46A778' /* Entity: MJ_BizApps_Forms: Form Entity Bindings */, 100001, 'ID', 'ID', NULL, 'uniqueidentifier', 16, 0, 0, FALSE, 'newsequentialid()', FALSE, FALSE, FALSE, FALSE, NULL, NULL, FALSE, TRUE, FALSE, FALSE, TRUE, TRUE, 'Search', NOW(), NOW());
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM "__mj"."EntityField" WHERE "ID" = '28cf168e-f4e7-4d5a-a55e-faf754f0b992' OR ("EntityID" = 'C7F71A7D-FA84-45E8-BDE3-FE1CCC46A778' AND "Name" = 'FormID')) THEN
    INSERT INTO "__mj"."EntityField" ("ID", "EntityID", "Sequence", "Name", "DisplayName", "Description", "Type", "Length", "Precision", "Scale", "AllowsNull", "DefaultValue", "AutoIncrement", "AllowUpdateAPI", "IsVirtual", "IsComputed", "RelatedEntityID", "RelatedEntityFieldName", "IsNameField", "IncludeInUserSearchAPI", "IncludeRelatedEntityNameFieldInBaseView", "DefaultInView", "IsPrimaryKey", "IsUnique", "RelatedEntityDisplayType", "__mj_CreatedAt", "__mj_UpdatedAt") VALUES ('28cf168e-f4e7-4d5a-a55e-faf754f0b992', 'C7F71A7D-FA84-45E8-BDE3-FE1CCC46A778' /* Entity: MJ_BizApps_Forms: Form Entity Bindings */, 100002, 'FormID', 'Form ID', NULL, 'uniqueidentifier', 16, 0, 0, FALSE, NULL, FALSE, TRUE, FALSE, FALSE, 'C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8', 'ID', FALSE, FALSE, TRUE, FALSE, FALSE, FALSE, 'Search', NOW(), NOW());
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM "__mj"."EntityField" WHERE "ID" = '301c6966-9dbc-4724-8f70-d823f2be8a87' OR ("EntityID" = 'C7F71A7D-FA84-45E8-BDE3-FE1CCC46A778' AND "Name" = 'Name')) THEN
    INSERT INTO "__mj"."EntityField" ("ID", "EntityID", "Sequence", "Name", "DisplayName", "Description", "Type", "Length", "Precision", "Scale", "AllowsNull", "DefaultValue", "AutoIncrement", "AllowUpdateAPI", "IsVirtual", "IsComputed", "RelatedEntityID", "RelatedEntityFieldName", "IsNameField", "IncludeInUserSearchAPI", "IncludeRelatedEntityNameFieldInBaseView", "DefaultInView", "IsPrimaryKey", "IsUnique", "RelatedEntityDisplayType", "__mj_CreatedAt", "__mj_UpdatedAt") VALUES ('301c6966-9dbc-4724-8f70-d823f2be8a87', 'C7F71A7D-FA84-45E8-BDE3-FE1CCC46A778' /* Entity: MJ_BizApps_Forms: Form Entity Bindings */, 100003, 'Name', 'Name', 'Author-facing label for this binding, e.g. "Create CRM Lead"', 'nvarchar', 510, 0, 0, FALSE, NULL, FALSE, TRUE, FALSE, FALSE, NULL, NULL, TRUE, TRUE, FALSE, TRUE, FALSE, FALSE, 'Search', NOW(), NOW());
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM "__mj"."EntityField" WHERE "ID" = '7f1d141c-dce4-4f85-8391-aa77396a8e38' OR ("EntityID" = 'C7F71A7D-FA84-45E8-BDE3-FE1CCC46A778' AND "Name" = 'Description')) THEN
    INSERT INTO "__mj"."EntityField" ("ID", "EntityID", "Sequence", "Name", "DisplayName", "Description", "Type", "Length", "Precision", "Scale", "AllowsNull", "DefaultValue", "AutoIncrement", "AllowUpdateAPI", "IsVirtual", "IsComputed", "RelatedEntityID", "RelatedEntityFieldName", "IsNameField", "IncludeInUserSearchAPI", "IncludeRelatedEntityNameFieldInBaseView", "DefaultInView", "IsPrimaryKey", "IsUnique", "RelatedEntityDisplayType", "__mj_CreatedAt", "__mj_UpdatedAt") VALUES ('7f1d141c-dce4-4f85-8391-aa77396a8e38', 'C7F71A7D-FA84-45E8-BDE3-FE1CCC46A778' /* Entity: MJ_BizApps_Forms: Form Entity Bindings */, 100004, 'Description', 'Description', 'What this binding is for', 'nvarchar', -1, 0, 0, TRUE, NULL, FALSE, TRUE, FALSE, FALSE, NULL, NULL, FALSE, FALSE, FALSE, FALSE, FALSE, FALSE, 'Search', NOW(), NOW());
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM "__mj"."EntityField" WHERE "ID" = 'ed441c06-7545-4f5f-9f60-e133eda4b996' OR ("EntityID" = 'C7F71A7D-FA84-45E8-BDE3-FE1CCC46A778' AND "Name" = 'TargetEntityID')) THEN
    INSERT INTO "__mj"."EntityField" ("ID", "EntityID", "Sequence", "Name", "DisplayName", "Description", "Type", "Length", "Precision", "Scale", "AllowsNull", "DefaultValue", "AutoIncrement", "AllowUpdateAPI", "IsVirtual", "IsComputed", "RelatedEntityID", "RelatedEntityFieldName", "IsNameField", "IncludeInUserSearchAPI", "IncludeRelatedEntityNameFieldInBaseView", "DefaultInView", "IsPrimaryKey", "IsUnique", "RelatedEntityDisplayType", "__mj_CreatedAt", "__mj_UpdatedAt") VALUES ('ed441c06-7545-4f5f-9f60-e133eda4b996', 'C7F71A7D-FA84-45E8-BDE3-FE1CCC46A778' /* Entity: MJ_BizApps_Forms: Form Entity Bindings */, 100005, 'TargetEntityID', 'Target Entity ID', 'Entity whose records this binding writes', 'uniqueidentifier', 16, 0, 0, FALSE, NULL, FALSE, TRUE, FALSE, FALSE, 'E0238F34-2837-EF11-86D4-6045BDEE16E6', 'ID', FALSE, FALSE, TRUE, FALSE, FALSE, FALSE, 'Search', NOW(), NOW());
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM "__mj"."EntityField" WHERE "ID" = '8a3cc693-4427-4dc3-b8c4-891968f1a682' OR ("EntityID" = 'C7F71A7D-FA84-45E8-BDE3-FE1CCC46A778' AND "Name" = 'TargetEntityName')) THEN
    INSERT INTO "__mj"."EntityField" ("ID", "EntityID", "Sequence", "Name", "DisplayName", "Description", "Type", "Length", "Precision", "Scale", "AllowsNull", "DefaultValue", "AutoIncrement", "AllowUpdateAPI", "IsVirtual", "IsComputed", "RelatedEntityID", "RelatedEntityFieldName", "IsNameField", "IncludeInUserSearchAPI", "IncludeRelatedEntityNameFieldInBaseView", "DefaultInView", "IsPrimaryKey", "IsUnique", "RelatedEntityDisplayType", "__mj_CreatedAt", "__mj_UpdatedAt") VALUES ('8a3cc693-4427-4dc3-b8c4-891968f1a682', 'C7F71A7D-FA84-45E8-BDE3-FE1CCC46A778' /* Entity: MJ_BizApps_Forms: Form Entity Bindings */, 100006, 'TargetEntityName', 'Target Entity Name', 'Name of the target entity, stored alongside the ID because a runtime-created entity has a different ID in each environment and the name is the only portable handle', 'nvarchar', 1000, 0, 0, FALSE, NULL, FALSE, TRUE, FALSE, FALSE, NULL, NULL, FALSE, FALSE, FALSE, FALSE, FALSE, FALSE, 'Search', NOW(), NOW());
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM "__mj"."EntityField" WHERE "ID" = '6e505c53-e248-402c-80a3-6a6128c437cf' OR ("EntityID" = 'C7F71A7D-FA84-45E8-BDE3-FE1CCC46A778' AND "Name" = 'FieldMappings')) THEN
    INSERT INTO "__mj"."EntityField" ("ID", "EntityID", "Sequence", "Name", "DisplayName", "Description", "Type", "Length", "Precision", "Scale", "AllowsNull", "DefaultValue", "AutoIncrement", "AllowUpdateAPI", "IsVirtual", "IsComputed", "RelatedEntityID", "RelatedEntityFieldName", "IsNameField", "IncludeInUserSearchAPI", "IncludeRelatedEntityNameFieldInBaseView", "DefaultInView", "IsPrimaryKey", "IsUnique", "RelatedEntityDisplayType", "__mj_CreatedAt", "__mj_UpdatedAt") VALUES ('6e505c53-e248-402c-80a3-6a6128c437cf', 'C7F71A7D-FA84-45E8-BDE3-FE1CCC46A778' /* Entity: MJ_BizApps_Forms: Form Entity Bindings */, 100007, 'FieldMappings', 'Field Mappings', 'JSON mapping of question GUIDs to target entity fields, with optional per-field transforms and conditions', 'nvarchar', -1, 0, 0, FALSE, NULL, FALSE, TRUE, FALSE, FALSE, NULL, NULL, FALSE, FALSE, FALSE, FALSE, FALSE, FALSE, 'Search', NOW(), NOW());
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM "__mj"."EntityField" WHERE "ID" = '9ed22796-73b7-44fb-a224-a6584ad16fd9' OR ("EntityID" = 'C7F71A7D-FA84-45E8-BDE3-FE1CCC46A778' AND "Name" = 'IdentityRule')) THEN
    INSERT INTO "__mj"."EntityField" ("ID", "EntityID", "Sequence", "Name", "DisplayName", "Description", "Type", "Length", "Precision", "Scale", "AllowsNull", "DefaultValue", "AutoIncrement", "AllowUpdateAPI", "IsVirtual", "IsComputed", "RelatedEntityID", "RelatedEntityFieldName", "IsNameField", "IncludeInUserSearchAPI", "IncludeRelatedEntityNameFieldInBaseView", "DefaultInView", "IsPrimaryKey", "IsUnique", "RelatedEntityDisplayType", "__mj_CreatedAt", "__mj_UpdatedAt") VALUES ('9ed22796-73b7-44fb-a224-a6584ad16fd9', 'C7F71A7D-FA84-45E8-BDE3-FE1CCC46A778' /* Entity: MJ_BizApps_Forms: Form Entity Bindings */, 100008, 'IdentityRule', 'Identity Rule', 'JSON rule deciding whether a submission updates an existing record or creates one: match fields, tenant scope, and what to do on no match or several', 'nvarchar', -1, 0, 0, FALSE, NULL, FALSE, TRUE, FALSE, FALSE, NULL, NULL, FALSE, FALSE, FALSE, FALSE, FALSE, FALSE, 'Search', NOW(), NOW());
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM "__mj"."EntityField" WHERE "ID" = '9520208e-1ccd-49ba-a7df-340d81755943' OR ("EntityID" = 'C7F71A7D-FA84-45E8-BDE3-FE1CCC46A778' AND "Name" = 'MergePolicy')) THEN
    INSERT INTO "__mj"."EntityField" ("ID", "EntityID", "Sequence", "Name", "DisplayName", "Description", "Type", "Length", "Precision", "Scale", "AllowsNull", "DefaultValue", "AutoIncrement", "AllowUpdateAPI", "IsVirtual", "IsComputed", "RelatedEntityID", "RelatedEntityFieldName", "IsNameField", "IncludeInUserSearchAPI", "IncludeRelatedEntityNameFieldInBaseView", "DefaultInView", "IsPrimaryKey", "IsUnique", "RelatedEntityDisplayType", "__mj_CreatedAt", "__mj_UpdatedAt") VALUES ('9520208e-1ccd-49ba-a7df-340d81755943', 'C7F71A7D-FA84-45E8-BDE3-FE1CCC46A778' /* Entity: MJ_BizApps_Forms: Form Entity Bindings */, 100009, 'MergePolicy', 'Merge Policy', 'JSON per-field merge policy (neverBlank, latestWins, writeOnce). Null means neverBlank throughout', 'nvarchar', -1, 0, 0, TRUE, NULL, FALSE, TRUE, FALSE, FALSE, NULL, NULL, FALSE, FALSE, FALSE, FALSE, FALSE, FALSE, 'Search', NOW(), NOW());
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM "__mj"."EntityField" WHERE "ID" = 'f3c877c9-197a-435d-983f-e4cc902ed0e7' OR ("EntityID" = 'C7F71A7D-FA84-45E8-BDE3-FE1CCC46A778' AND "Name" = 'Status')) THEN
    INSERT INTO "__mj"."EntityField" ("ID", "EntityID", "Sequence", "Name", "DisplayName", "Description", "Type", "Length", "Precision", "Scale", "AllowsNull", "DefaultValue", "AutoIncrement", "AllowUpdateAPI", "IsVirtual", "IsComputed", "RelatedEntityID", "RelatedEntityFieldName", "IsNameField", "IncludeInUserSearchAPI", "IncludeRelatedEntityNameFieldInBaseView", "DefaultInView", "IsPrimaryKey", "IsUnique", "RelatedEntityDisplayType", "__mj_CreatedAt", "__mj_UpdatedAt") VALUES ('f3c877c9-197a-435d-983f-e4cc902ed0e7', 'C7F71A7D-FA84-45E8-BDE3-FE1CCC46A778' /* Entity: MJ_BizApps_Forms: Form Entity Bindings */, 100010, 'Status', 'Status', 'Whether this binding is eligible to run', 'nvarchar', 40, 0, 0, FALSE, 'Active', FALSE, TRUE, FALSE, FALSE, NULL, NULL, FALSE, FALSE, FALSE, FALSE, FALSE, FALSE, 'Search', NOW(), NOW());
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM "__mj"."EntityField" WHERE "ID" = 'f0d5db34-57cf-434c-b007-165cae3c3ad3' OR ("EntityID" = 'C7F71A7D-FA84-45E8-BDE3-FE1CCC46A778' AND "Name" = '__mj_CreatedAt')) THEN
    INSERT INTO "__mj"."EntityField" ("ID", "EntityID", "Sequence", "Name", "DisplayName", "Description", "Type", "Length", "Precision", "Scale", "AllowsNull", "DefaultValue", "AutoIncrement", "AllowUpdateAPI", "IsVirtual", "IsComputed", "RelatedEntityID", "RelatedEntityFieldName", "IsNameField", "IncludeInUserSearchAPI", "IncludeRelatedEntityNameFieldInBaseView", "DefaultInView", "IsPrimaryKey", "IsUnique", "RelatedEntityDisplayType", "__mj_CreatedAt", "__mj_UpdatedAt") VALUES ('f0d5db34-57cf-434c-b007-165cae3c3ad3', 'C7F71A7D-FA84-45E8-BDE3-FE1CCC46A778' /* Entity: MJ_BizApps_Forms: Form Entity Bindings */, 100011, '__mj_CreatedAt', 'Created At', NULL, 'datetimeoffset', 10, 34, 7, FALSE, 'getutcdate()', FALSE, FALSE, FALSE, FALSE, NULL, NULL, FALSE, FALSE, FALSE, FALSE, FALSE, FALSE, 'Search', NOW(), NOW());
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM "__mj"."EntityField" WHERE "ID" = 'e29d7694-bde2-4e30-9f37-6b7d181b069e' OR ("EntityID" = 'C7F71A7D-FA84-45E8-BDE3-FE1CCC46A778' AND "Name" = '__mj_UpdatedAt')) THEN
    INSERT INTO "__mj"."EntityField" ("ID", "EntityID", "Sequence", "Name", "DisplayName", "Description", "Type", "Length", "Precision", "Scale", "AllowsNull", "DefaultValue", "AutoIncrement", "AllowUpdateAPI", "IsVirtual", "IsComputed", "RelatedEntityID", "RelatedEntityFieldName", "IsNameField", "IncludeInUserSearchAPI", "IncludeRelatedEntityNameFieldInBaseView", "DefaultInView", "IsPrimaryKey", "IsUnique", "RelatedEntityDisplayType", "__mj_CreatedAt", "__mj_UpdatedAt") VALUES ('e29d7694-bde2-4e30-9f37-6b7d181b069e', 'C7F71A7D-FA84-45E8-BDE3-FE1CCC46A778' /* Entity: MJ_BizApps_Forms: Form Entity Bindings */, 100012, '__mj_UpdatedAt', 'Updated At', NULL, 'datetimeoffset', 10, 34, 7, FALSE, 'getutcdate()', FALSE, FALSE, FALSE, FALSE, NULL, NULL, FALSE, FALSE, FALSE, FALSE, FALSE, FALSE, 'Search', NOW(), NOW());
  END IF;
END $$;

/* SQL text to update existing entity fields from schema */
/* SQL text to set default column width where needed */
/* SQL text to insert entity field value with ID b31a33e8-e104-4aaf-a337-788fa5021bf7 */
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
    'b31a33e8-e104-4aaf-a337-788fa5021bf7',
    'F3C877C9-197A-435D-983F-E4CC902ED0E7',
    1,
    'Active',
    'Active',
    NOW(),
    NOW()
  );
/* SQL text to insert entity field value with ID fc54b33a-fb70-4dc9-afd6-56f5b949bc3c */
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
    'fc54b33a-fb70-4dc9-afd6-56f5b949bc3c',
    'F3C877C9-197A-435D-983F-E4CC902ED0E7',
    2,
    'Disabled',
    'Disabled',
    NOW(),
    NOW()
  );
/* SQL text to update ValueListType for entity field ID F3C877C9-197A-435D-983F-E4CC902ED0E7 */
UPDATE "__mj"."EntityField" SET "ValueListType" = 'List'
WHERE
  "ID" = 'F3C877C9-197A-435D-983F-E4CC902ED0E7';
/* SQL text to insert entity field value with ID 647068b5-787a-4c2b-8127-ec2db1e87dae */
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
    '647068b5-787a-4c2b-8127-ec2db1e87dae',
    '68929541-8A1C-4B91-B179-06517447C2B9',
    1,
    'Action',
    'Action',
    NOW(),
    NOW()
  );
/* SQL text to insert entity field value with ID 0f9ebd2d-d0bf-4aa0-a54f-ff3826f9f403 */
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
    '0f9ebd2d-d0bf-4aa0-a54f-ff3826f9f403',
    '68929541-8A1C-4B91-B179-06517447C2B9',
    2,
    'Agent',
    'Agent',
    NOW(),
    NOW()
  );
/* SQL text to insert entity field value with ID 807748f6-3f33-4ba8-981c-eaafe85216aa */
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
    '807748f6-3f33-4ba8-981c-eaafe85216aa',
    '68929541-8A1C-4B91-B179-06517447C2B9',
    3,
    'EntityBinding',
    'EntityBinding',
    NOW(),
    NOW()
  );
/* SQL text to update ValueListType for entity field ID 68929541-8A1C-4B91-B179-06517447C2B9 */
UPDATE "__mj"."EntityField" SET "ValueListType" = 'List'
WHERE
  "ID" = '68929541-8A1C-4B91-B179-06517447C2B9';
/* SQL text to insert entity field value with ID 453f5cd2-7f4d-45a4-866c-1ce93450554e */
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
    '453f5cd2-7f4d-45a4-866c-1ce93450554e',
    '1546A699-24AF-45BA-8601-9226AEA943A6',
    1,
    'OnComplete',
    'OnComplete',
    NOW(),
    NOW()
  );
/* SQL text to insert entity field value with ID 12baae6c-faec-4c4d-8e1b-c6edc7ffbd4c */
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
    '12baae6c-faec-4c4d-8e1b-c6edc7ffbd4c',
    '1546A699-24AF-45BA-8601-9226AEA943A6',
    2,
    'OnCompleteOrPartial',
    'OnCompleteOrPartial',
    NOW(),
    NOW()
  );
/* SQL text to insert entity field value with ID abab7c57-9b99-468a-9e5f-c18421a4deb3 */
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
    'abab7c57-9b99-468a-9e5f-c18421a4deb3',
    '1546A699-24AF-45BA-8601-9226AEA943A6',
    3,
    'OnPartial',
    'OnPartial',
    NOW(),
    NOW()
  );
/* SQL text to update ValueListType for entity field ID 1546A699-24AF-45BA-8601-9226AEA943A6 */
UPDATE "__mj"."EntityField" SET "ValueListType" = 'List'
WHERE
  "ID" = '1546A699-24AF-45BA-8601-9226AEA943A6';
/* SQL text to insert entity field value with ID 87d1e19a-fa0c-485c-8ffe-9bbfeeab2da8 */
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
    '87d1e19a-fa0c-485c-8ffe-9bbfeeab2da8',
    'FAE87806-34B8-4D3D-A283-997E2A42FFFD',
    1,
    'Async',
    'Async',
    NOW(),
    NOW()
  );
/* SQL text to insert entity field value with ID 8f2c1add-d5bf-4f2d-9223-43ec2e753c36 */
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
    '8f2c1add-d5bf-4f2d-9223-43ec2e753c36',
    'FAE87806-34B8-4D3D-A283-997E2A42FFFD',
    2,
    'Sync',
    'Sync',
    NOW(),
    NOW()
  );
/* SQL text to update ValueListType for entity field ID FAE87806-34B8-4D3D-A283-997E2A42FFFD */
UPDATE "__mj"."EntityField" SET "ValueListType" = 'List'
WHERE
  "ID" = 'FAE87806-34B8-4D3D-A283-997E2A42FFFD';
/* SQL text to insert entity field value with ID b6249419-2aea-4ca0-ae3e-6d0921ea56c8 */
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
    'b6249419-2aea-4ca0-ae3e-6d0921ea56c8',
    '49C59E16-6142-4146-913B-E409D3B6A52E',
    1,
    'Failed',
    'Failed',
    NOW(),
    NOW()
  );
/* SQL text to insert entity field value with ID 14c2396b-5501-4e9f-98bb-0ef20fe47e5b */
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
    '14c2396b-5501-4e9f-98bb-0ef20fe47e5b',
    '49C59E16-6142-4146-913B-E409D3B6A52E',
    2,
    'Pending',
    'Pending',
    NOW(),
    NOW()
  );
/* SQL text to insert entity field value with ID 74c8f1cc-8248-46d7-bcc8-9742fb3575c9 */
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
    '74c8f1cc-8248-46d7-bcc8-9742fb3575c9',
    '49C59E16-6142-4146-913B-E409D3B6A52E',
    3,
    'Running',
    'Running',
    NOW(),
    NOW()
  );
/* SQL text to insert entity field value with ID fa3cd6f3-23d8-46f0-902c-42e6794d7d37 */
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
    'fa3cd6f3-23d8-46f0-902c-42e6794d7d37',
    '49C59E16-6142-4146-913B-E409D3B6A52E',
    4,
    'Skipped',
    'Skipped',
    NOW(),
    NOW()
  );
/* SQL text to insert entity field value with ID 4b2ae59a-5164-4c31-b0c5-ef4eef9926e6 */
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
    '4b2ae59a-5164-4c31-b0c5-ef4eef9926e6',
    '49C59E16-6142-4146-913B-E409D3B6A52E',
    5,
    'Succeeded',
    'Succeeded',
    NOW(),
    NOW()
  );
/* SQL text to update ValueListType for entity field ID 49C59E16-6142-4146-913B-E409D3B6A52E */
UPDATE "__mj"."EntityField" SET "ValueListType" = 'List'
WHERE
  "ID" = '49C59E16-6142-4146-913B-E409D3B6A52E';
/* SQL text to insert entity field value with ID 9fd66541-c04b-4388-842f-0fd5dd37897e */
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
    '9fd66541-c04b-4388-842f-0fd5dd37897e',
    'CBFFD659-71F2-47F5-B41E-E680E7BCC329',
    1,
    'Created',
    'Created',
    NOW(),
    NOW()
  );
/* SQL text to insert entity field value with ID 615dc147-fdf6-42a2-bd9f-af72c692aee4 */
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
    '615dc147-fdf6-42a2-bd9f-af72c692aee4',
    'CBFFD659-71F2-47F5-B41E-E680E7BCC329',
    2,
    'Merged',
    'Merged',
    NOW(),
    NOW()
  );
/* SQL text to insert entity field value with ID 4320724f-581f-4dbb-b123-9c001b6dde83 */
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
    '4320724f-581f-4dbb-b123-9c001b6dde83',
    'CBFFD659-71F2-47F5-B41E-E680E7BCC329',
    3,
    'Skipped',
    'Skipped',
    NOW(),
    NOW()
  );
/* SQL text to insert entity field value with ID 1d1f3166-9622-481c-8ba9-df3c702c0fb8 */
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
    '1d1f3166-9622-481c-8ba9-df3c702c0fb8',
    'CBFFD659-71F2-47F5-B41E-E680E7BCC329',
    4,
    'Unchanged',
    'Unchanged',
    NOW(),
    NOW()
  );
/* SQL text to update ValueListType for entity field ID CBFFD659-71F2-47F5-B41E-E680E7BCC329 */
UPDATE "__mj"."EntityField" SET "ValueListType" = 'List'
WHERE
  "ID" = 'CBFFD659-71F2-47F5-B41E-E680E7BCC329';
/* Create Entity Relationship: MJ: AI Agent Runs -> MJ_BizApps_Forms: Form Automation Runs (One To Many via AIAgentRunID) */;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM "__mj"."EntityRelationship" WHERE "ID" = '07f69516-3be3-4c2d-8f49-251e04537d5f') THEN
    INSERT INTO "__mj"."EntityRelationship" ("ID", "EntityID", "RelatedEntityID", "RelatedEntityJoinField", "Type", "BundleInAPI", "DisplayInForm", "Sequence", "__mj_CreatedAt", "__mj_UpdatedAt") VALUES ('07f69516-3be3-4c2d-8f49-251e04537d5f', '5190AF93-4C39-4429-BDAA-0AEB492A0256', 'DC399B21-517E-4E71-9571-037AB9E2641E', 'AIAgentRunID', 'One To Many', TRUE, TRUE, 14, NOW(), NOW());
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM "__mj"."EntityRelationship" WHERE "ID" = '3f5aea01-5da7-42bb-a9c1-a85113a6a8eb') THEN
    INSERT INTO "__mj"."EntityRelationship" ("ID", "EntityID", "RelatedEntityID", "RelatedEntityJoinField", "Type", "BundleInAPI", "DisplayInForm", "Sequence", "__mj_CreatedAt", "__mj_UpdatedAt") VALUES ('3f5aea01-5da7-42bb-a9c1-a85113a6a8eb', '63600739-7165-4BDC-B7D7-19A1B1951DFA', 'ED974050-6DA2-40DA-813B-38927002246B', 'FormResponseID', 'One To Many', TRUE, TRUE, 2, NOW(), NOW());
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM "__mj"."EntityRelationship" WHERE "ID" = '82e358d1-44e4-4838-854a-b7274cc1fb77') THEN
    INSERT INTO "__mj"."EntityRelationship" ("ID", "EntityID", "RelatedEntityID", "RelatedEntityJoinField", "Type", "BundleInAPI", "DisplayInForm", "Sequence", "__mj_CreatedAt", "__mj_UpdatedAt") VALUES ('82e358d1-44e4-4838-854a-b7274cc1fb77', '63600739-7165-4BDC-B7D7-19A1B1951DFA', 'DC399B21-517E-4E71-9571-037AB9E2641E', 'FormResponseID', 'One To Many', TRUE, TRUE, 3, NOW(), NOW());
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM "__mj"."EntityRelationship" WHERE "ID" = '1277404c-bcbf-4205-b84a-a34412da235e') THEN
    INSERT INTO "__mj"."EntityRelationship" ("ID", "EntityID", "RelatedEntityID", "RelatedEntityJoinField", "Type", "BundleInAPI", "DisplayInForm", "Sequence", "__mj_CreatedAt", "__mj_UpdatedAt") VALUES ('1277404c-bcbf-4205-b84a-a34412da235e', 'CDB135CC-6D3C-480B-90AE-25B7805F82C1', 'B91DEFE0-A2C5-4462-BBC3-D3BFD01D631A', 'AgentID', 'One To Many', TRUE, TRUE, 38, NOW(), NOW());
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM "__mj"."EntityRelationship" WHERE "ID" = 'a5180cde-f95b-478a-be95-e0d0f551bda6') THEN
    INSERT INTO "__mj"."EntityRelationship" ("ID", "EntityID", "RelatedEntityID", "RelatedEntityJoinField", "Type", "BundleInAPI", "DisplayInForm", "Sequence", "__mj_CreatedAt", "__mj_UpdatedAt") VALUES ('a5180cde-f95b-478a-be95-e0d0f551bda6', 'E0238F34-2837-EF11-86D4-6045BDEE16E6', 'C7F71A7D-FA84-45E8-BDE3-FE1CCC46A778', 'TargetEntityID', 'One To Many', TRUE, TRUE, 75, NOW(), NOW());
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM "__mj"."EntityRelationship" WHERE "ID" = 'a84a44b3-b50a-4bf3-bc77-d3dad2320526') THEN
    INSERT INTO "__mj"."EntityRelationship" ("ID", "EntityID", "RelatedEntityID", "RelatedEntityJoinField", "Type", "BundleInAPI", "DisplayInForm", "Sequence", "__mj_CreatedAt", "__mj_UpdatedAt") VALUES ('a84a44b3-b50a-4bf3-bc77-d3dad2320526', '38248F34-2837-EF11-86D4-6045BDEE16E6', 'B91DEFE0-A2C5-4462-BBC3-D3BFD01D631A', 'ActionID', 'One To Many', TRUE, TRUE, 22, NOW(), NOW());
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM "__mj"."EntityRelationship" WHERE "ID" = 'bd2f8814-454d-4d24-a038-81d991f551c3') THEN
    INSERT INTO "__mj"."EntityRelationship" ("ID", "EntityID", "RelatedEntityID", "RelatedEntityJoinField", "Type", "BundleInAPI", "DisplayInForm", "Sequence", "__mj_CreatedAt", "__mj_UpdatedAt") VALUES ('bd2f8814-454d-4d24-a038-81d991f551c3', '3E248F34-2837-EF11-86D4-6045BDEE16E6', 'DC399B21-517E-4E71-9571-037AB9E2641E', 'ActionExecutionLogID', 'One To Many', TRUE, TRUE, 3, NOW(), NOW());
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM "__mj"."EntityRelationship" WHERE "ID" = 'abb41ff6-7f31-4e4e-96b7-0593565e67a8') THEN
    INSERT INTO "__mj"."EntityRelationship" ("ID", "EntityID", "RelatedEntityID", "RelatedEntityJoinField", "Type", "BundleInAPI", "DisplayInForm", "Sequence", "__mj_CreatedAt", "__mj_UpdatedAt") VALUES ('abb41ff6-7f31-4e4e-96b7-0593565e67a8', 'C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8', 'B91DEFE0-A2C5-4462-BBC3-D3BFD01D631A', 'FormID', 'One To Many', TRUE, TRUE, 6, NOW(), NOW());
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM "__mj"."EntityRelationship" WHERE "ID" = 'd0854c08-76e1-44a8-baca-99c3e867b24f') THEN
    INSERT INTO "__mj"."EntityRelationship" ("ID", "EntityID", "RelatedEntityID", "RelatedEntityJoinField", "Type", "BundleInAPI", "DisplayInForm", "Sequence", "__mj_CreatedAt", "__mj_UpdatedAt") VALUES ('d0854c08-76e1-44a8-baca-99c3e867b24f', 'C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8', 'C7F71A7D-FA84-45E8-BDE3-FE1CCC46A778', 'FormID', 'One To Many', TRUE, TRUE, 7, NOW(), NOW());
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM "__mj"."EntityRelationship" WHERE "ID" = '98d6958e-9c4f-42a4-92ff-6de7bea766d5') THEN
    INSERT INTO "__mj"."EntityRelationship" ("ID", "EntityID", "RelatedEntityID", "RelatedEntityJoinField", "Type", "BundleInAPI", "DisplayInForm", "Sequence", "__mj_CreatedAt", "__mj_UpdatedAt") VALUES ('98d6958e-9c4f-42a4-92ff-6de7bea766d5', 'B91DEFE0-A2C5-4462-BBC3-D3BFD01D631A', 'DC399B21-517E-4E71-9571-037AB9E2641E', 'FormAutomationID', 'One To Many', TRUE, TRUE, 1, NOW(), NOW());
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM "__mj"."EntityRelationship" WHERE "ID" = 'dbb1abaf-f640-44a9-9224-afefd3d9821a') THEN
    INSERT INTO "__mj"."EntityRelationship" ("ID", "EntityID", "RelatedEntityID", "RelatedEntityJoinField", "Type", "BundleInAPI", "DisplayInForm", "Sequence", "__mj_CreatedAt", "__mj_UpdatedAt") VALUES ('dbb1abaf-f640-44a9-9224-afefd3d9821a', 'C7F71A7D-FA84-45E8-BDE3-FE1CCC46A778', 'B91DEFE0-A2C5-4462-BBC3-D3BFD01D631A', 'BindingID', 'One To Many', TRUE, TRUE, 1, NOW(), NOW());
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM "__mj"."EntityRelationship" WHERE "ID" = '7d692aab-0c16-4e51-9972-2a7614ae3d36') THEN
    INSERT INTO "__mj"."EntityRelationship" ("ID", "EntityID", "RelatedEntityID", "RelatedEntityJoinField", "Type", "BundleInAPI", "DisplayInForm", "Sequence", "__mj_CreatedAt", "__mj_UpdatedAt") VALUES ('7d692aab-0c16-4e51-9972-2a7614ae3d36', 'C7F71A7D-FA84-45E8-BDE3-FE1CCC46A778', 'ED974050-6DA2-40DA-813B-38927002246B', 'BindingID', 'One To Many', TRUE, TRUE, 2, NOW(), NOW());
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM "__mj"."EntityField" WHERE "ID" = 'c9b4c2ca-7cc0-41c9-a0c9-d97d9584b168' OR ("EntityID" = 'DC399B21-517E-4E71-9571-037AB9E2641E' AND "Name" = 'FormAutomation')) THEN
    INSERT INTO "__mj"."EntityField" ("ID", "EntityID", "Sequence", "Name", "DisplayName", "Description", "Type", "Length", "Precision", "Scale", "AllowsNull", "DefaultValue", "AutoIncrement", "AllowUpdateAPI", "IsVirtual", "IsComputed", "RelatedEntityID", "RelatedEntityFieldName", "IsNameField", "IncludeInUserSearchAPI", "IncludeRelatedEntityNameFieldInBaseView", "DefaultInView", "IsPrimaryKey", "IsUnique", "RelatedEntityDisplayType", "__mj_CreatedAt", "__mj_UpdatedAt") VALUES ('c9b4c2ca-7cc0-41c9-a0c9-d97d9584b168', 'DC399B21-517E-4E71-9571-037AB9E2641E' /* Entity: MJ_BizApps_Forms: Form Automation Runs */, 100027, 'FormAutomation', 'Form Automation', NULL, 'nvarchar', 510, 0, 0, FALSE, NULL, FALSE, FALSE, TRUE, FALSE, NULL, NULL, FALSE, FALSE, FALSE, FALSE, FALSE, FALSE, 'Search', NOW(), NOW());
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM "__mj"."EntityField" WHERE "ID" = '87d582a3-d8e4-4905-a4e1-ce89cdde2f4d' OR ("EntityID" = 'DC399B21-517E-4E71-9571-037AB9E2641E' AND "Name" = 'ActionExecutionLog')) THEN
    INSERT INTO "__mj"."EntityField" ("ID", "EntityID", "Sequence", "Name", "DisplayName", "Description", "Type", "Length", "Precision", "Scale", "AllowsNull", "DefaultValue", "AutoIncrement", "AllowUpdateAPI", "IsVirtual", "IsComputed", "RelatedEntityID", "RelatedEntityFieldName", "IsNameField", "IncludeInUserSearchAPI", "IncludeRelatedEntityNameFieldInBaseView", "DefaultInView", "IsPrimaryKey", "IsUnique", "RelatedEntityDisplayType", "__mj_CreatedAt", "__mj_UpdatedAt") VALUES ('87d582a3-d8e4-4905-a4e1-ce89cdde2f4d', 'DC399B21-517E-4E71-9571-037AB9E2641E' /* Entity: MJ_BizApps_Forms: Form Automation Runs */, 100028, 'ActionExecutionLog', 'Action Execution Log', NULL, 'nvarchar', 850, 0, 0, TRUE, NULL, FALSE, FALSE, TRUE, FALSE, NULL, NULL, FALSE, FALSE, FALSE, FALSE, FALSE, FALSE, 'Search', NOW(), NOW());
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM "__mj"."EntityField" WHERE "ID" = '4186f0eb-18b2-4a59-bc94-86f87b063734' OR ("EntityID" = 'DC399B21-517E-4E71-9571-037AB9E2641E' AND "Name" = 'AIAgentRun')) THEN
    INSERT INTO "__mj"."EntityField" ("ID", "EntityID", "Sequence", "Name", "DisplayName", "Description", "Type", "Length", "Precision", "Scale", "AllowsNull", "DefaultValue", "AutoIncrement", "AllowUpdateAPI", "IsVirtual", "IsComputed", "RelatedEntityID", "RelatedEntityFieldName", "IsNameField", "IncludeInUserSearchAPI", "IncludeRelatedEntityNameFieldInBaseView", "DefaultInView", "IsPrimaryKey", "IsUnique", "RelatedEntityDisplayType", "__mj_CreatedAt", "__mj_UpdatedAt") VALUES ('4186f0eb-18b2-4a59-bc94-86f87b063734', 'DC399B21-517E-4E71-9571-037AB9E2641E' /* Entity: MJ_BizApps_Forms: Form Automation Runs */, 100029, 'AIAgentRun', 'AI Agent Run', NULL, 'nvarchar', 510, 0, 0, TRUE, NULL, FALSE, FALSE, TRUE, FALSE, NULL, NULL, FALSE, FALSE, FALSE, FALSE, FALSE, FALSE, 'Search', NOW(), NOW());
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM "__mj"."EntityField" WHERE "ID" = 'e97753e7-966a-4fc7-a0e9-f8ca31b648f2' OR ("EntityID" = 'ED974050-6DA2-40DA-813B-38927002246B' AND "Name" = 'Binding')) THEN
    INSERT INTO "__mj"."EntityField" ("ID", "EntityID", "Sequence", "Name", "DisplayName", "Description", "Type", "Length", "Precision", "Scale", "AllowsNull", "DefaultValue", "AutoIncrement", "AllowUpdateAPI", "IsVirtual", "IsComputed", "RelatedEntityID", "RelatedEntityFieldName", "IsNameField", "IncludeInUserSearchAPI", "IncludeRelatedEntityNameFieldInBaseView", "DefaultInView", "IsPrimaryKey", "IsUnique", "RelatedEntityDisplayType", "__mj_CreatedAt", "__mj_UpdatedAt") VALUES ('e97753e7-966a-4fc7-a0e9-f8ca31b648f2', 'ED974050-6DA2-40DA-813B-38927002246B' /* Entity: MJ_BizApps_Forms: Form Entity Binding Records */, 100019, 'Binding', 'Binding', NULL, 'nvarchar', 510, 0, 0, FALSE, NULL, FALSE, FALSE, TRUE, FALSE, NULL, NULL, FALSE, FALSE, FALSE, FALSE, FALSE, FALSE, 'Search', NOW(), NOW());
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM "__mj"."EntityField" WHERE "ID" = '6ea5a667-3d04-475d-bb15-87ead76bcb5c' OR ("EntityID" = 'B91DEFE0-A2C5-4462-BBC3-D3BFD01D631A' AND "Name" = 'Form')) THEN
    INSERT INTO "__mj"."EntityField" ("ID", "EntityID", "Sequence", "Name", "DisplayName", "Description", "Type", "Length", "Precision", "Scale", "AllowsNull", "DefaultValue", "AutoIncrement", "AllowUpdateAPI", "IsVirtual", "IsComputed", "RelatedEntityID", "RelatedEntityFieldName", "IsNameField", "IncludeInUserSearchAPI", "IncludeRelatedEntityNameFieldInBaseView", "DefaultInView", "IsPrimaryKey", "IsUnique", "RelatedEntityDisplayType", "__mj_CreatedAt", "__mj_UpdatedAt") VALUES ('6ea5a667-3d04-475d-bb15-87ead76bcb5c', 'B91DEFE0-A2C5-4462-BBC3-D3BFD01D631A' /* Entity: MJ_BizApps_Forms: Form Automations */, 100037, 'Form', 'Form', NULL, 'nvarchar', 510, 0, 0, FALSE, NULL, FALSE, FALSE, TRUE, FALSE, NULL, NULL, FALSE, FALSE, FALSE, FALSE, FALSE, FALSE, 'Search', NOW(), NOW());
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM "__mj"."EntityField" WHERE "ID" = '7ce3226e-0aa3-41ce-b8d4-1574daf9d995' OR ("EntityID" = 'B91DEFE0-A2C5-4462-BBC3-D3BFD01D631A' AND "Name" = 'Action')) THEN
    INSERT INTO "__mj"."EntityField" ("ID", "EntityID", "Sequence", "Name", "DisplayName", "Description", "Type", "Length", "Precision", "Scale", "AllowsNull", "DefaultValue", "AutoIncrement", "AllowUpdateAPI", "IsVirtual", "IsComputed", "RelatedEntityID", "RelatedEntityFieldName", "IsNameField", "IncludeInUserSearchAPI", "IncludeRelatedEntityNameFieldInBaseView", "DefaultInView", "IsPrimaryKey", "IsUnique", "RelatedEntityDisplayType", "__mj_CreatedAt", "__mj_UpdatedAt") VALUES ('7ce3226e-0aa3-41ce-b8d4-1574daf9d995', 'B91DEFE0-A2C5-4462-BBC3-D3BFD01D631A' /* Entity: MJ_BizApps_Forms: Form Automations */, 100038, 'Action', 'Action', NULL, 'nvarchar', 850, 0, 0, TRUE, NULL, FALSE, FALSE, TRUE, FALSE, NULL, NULL, FALSE, FALSE, FALSE, FALSE, FALSE, FALSE, 'Search', NOW(), NOW());
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM "__mj"."EntityField" WHERE "ID" = '80ffa65a-161e-4418-9a44-5da1d2152c51' OR ("EntityID" = 'B91DEFE0-A2C5-4462-BBC3-D3BFD01D631A' AND "Name" = 'Agent')) THEN
    INSERT INTO "__mj"."EntityField" ("ID", "EntityID", "Sequence", "Name", "DisplayName", "Description", "Type", "Length", "Precision", "Scale", "AllowsNull", "DefaultValue", "AutoIncrement", "AllowUpdateAPI", "IsVirtual", "IsComputed", "RelatedEntityID", "RelatedEntityFieldName", "IsNameField", "IncludeInUserSearchAPI", "IncludeRelatedEntityNameFieldInBaseView", "DefaultInView", "IsPrimaryKey", "IsUnique", "RelatedEntityDisplayType", "__mj_CreatedAt", "__mj_UpdatedAt") VALUES ('80ffa65a-161e-4418-9a44-5da1d2152c51', 'B91DEFE0-A2C5-4462-BBC3-D3BFD01D631A' /* Entity: MJ_BizApps_Forms: Form Automations */, 100039, 'Agent', 'Agent', NULL, 'nvarchar', 510, 0, 0, TRUE, NULL, FALSE, FALSE, TRUE, FALSE, NULL, NULL, FALSE, FALSE, FALSE, FALSE, FALSE, FALSE, 'Search', NOW(), NOW());
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM "__mj"."EntityField" WHERE "ID" = 'eb0e2fde-fd7c-4db0-a401-91edab05f87c' OR ("EntityID" = 'B91DEFE0-A2C5-4462-BBC3-D3BFD01D631A' AND "Name" = 'Binding')) THEN
    INSERT INTO "__mj"."EntityField" ("ID", "EntityID", "Sequence", "Name", "DisplayName", "Description", "Type", "Length", "Precision", "Scale", "AllowsNull", "DefaultValue", "AutoIncrement", "AllowUpdateAPI", "IsVirtual", "IsComputed", "RelatedEntityID", "RelatedEntityFieldName", "IsNameField", "IncludeInUserSearchAPI", "IncludeRelatedEntityNameFieldInBaseView", "DefaultInView", "IsPrimaryKey", "IsUnique", "RelatedEntityDisplayType", "__mj_CreatedAt", "__mj_UpdatedAt") VALUES ('eb0e2fde-fd7c-4db0-a401-91edab05f87c', 'B91DEFE0-A2C5-4462-BBC3-D3BFD01D631A' /* Entity: MJ_BizApps_Forms: Form Automations */, 100040, 'Binding', 'Binding', NULL, 'nvarchar', 510, 0, 0, TRUE, NULL, FALSE, FALSE, TRUE, FALSE, NULL, NULL, FALSE, FALSE, FALSE, FALSE, FALSE, FALSE, 'Search', NOW(), NOW());
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM "__mj"."EntityField" WHERE "ID" = '464efedb-f301-4358-9b06-e33d5696b406' OR ("EntityID" = 'C7F71A7D-FA84-45E8-BDE3-FE1CCC46A778' AND "Name" = 'Form')) THEN
    INSERT INTO "__mj"."EntityField" ("ID", "EntityID", "Sequence", "Name", "DisplayName", "Description", "Type", "Length", "Precision", "Scale", "AllowsNull", "DefaultValue", "AutoIncrement", "AllowUpdateAPI", "IsVirtual", "IsComputed", "RelatedEntityID", "RelatedEntityFieldName", "IsNameField", "IncludeInUserSearchAPI", "IncludeRelatedEntityNameFieldInBaseView", "DefaultInView", "IsPrimaryKey", "IsUnique", "RelatedEntityDisplayType", "__mj_CreatedAt", "__mj_UpdatedAt") VALUES ('464efedb-f301-4358-9b06-e33d5696b406', 'C7F71A7D-FA84-45E8-BDE3-FE1CCC46A778' /* Entity: MJ_BizApps_Forms: Form Entity Bindings */, 100025, 'Form', 'Form', NULL, 'nvarchar', 510, 0, 0, FALSE, NULL, FALSE, FALSE, TRUE, FALSE, NULL, NULL, FALSE, FALSE, FALSE, FALSE, FALSE, FALSE, 'Search', NOW(), NOW());
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM "__mj"."EntityField" WHERE "ID" = 'c67bce01-f222-44ef-8b1e-da711b744122' OR ("EntityID" = 'C7F71A7D-FA84-45E8-BDE3-FE1CCC46A778' AND "Name" = 'TargetEntity')) THEN
    INSERT INTO "__mj"."EntityField" ("ID", "EntityID", "Sequence", "Name", "DisplayName", "Description", "Type", "Length", "Precision", "Scale", "AllowsNull", "DefaultValue", "AutoIncrement", "AllowUpdateAPI", "IsVirtual", "IsComputed", "RelatedEntityID", "RelatedEntityFieldName", "IsNameField", "IncludeInUserSearchAPI", "IncludeRelatedEntityNameFieldInBaseView", "DefaultInView", "IsPrimaryKey", "IsUnique", "RelatedEntityDisplayType", "__mj_CreatedAt", "__mj_UpdatedAt") VALUES ('c67bce01-f222-44ef-8b1e-da711b744122', 'C7F71A7D-FA84-45E8-BDE3-FE1CCC46A778' /* Entity: MJ_BizApps_Forms: Form Entity Bindings */, 100026, 'TargetEntity', 'Target Entity', NULL, 'nvarchar', 510, 0, 0, FALSE, NULL, FALSE, FALSE, TRUE, FALSE, NULL, NULL, FALSE, FALSE, FALSE, FALSE, FALSE, FALSE, 'Search', NOW(), NOW());
  END IF;
END $$;

-- ===================== CodeGen (native PG, baked) =====================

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
    p_outputsummary TEXT DEFAULT NULL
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
                "OutputSummary"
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
                CASE WHEN p_outputsummary_clear = true THEN NULL ELSE COALESCE(p_outputsummary, NULL) END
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
    p_outputsummary TEXT DEFAULT NULL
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
        "OutputSummary" = CASE WHEN p_outputsummary_clear = true THEN NULL ELSE COALESCE(p_outputsummary, "OutputSummary") END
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

-- ============================================================
-- PostgreSQL Generated SQL for Entity: MJ_BizApps_Forms: Form Automations
-- Item: Index for Foreign Keys
-- ============================================================
CREATE INDEX IF NOT EXISTS "idx_auto_mj_fkey_form_automation_form_id"
    ON "__mj_bizappsforms"."FormAutomation" ("FormID");

CREATE INDEX IF NOT EXISTS "idx_auto_mj_fkey_form_automation_action_id"
    ON "__mj_bizappsforms"."FormAutomation" ("ActionID");

CREATE INDEX IF NOT EXISTS "idx_auto_mj_fkey_form_automation_agent_id"
    ON "__mj_bizappsforms"."FormAutomation" ("AgentID");

CREATE INDEX IF NOT EXISTS "idx_auto_mj_fkey_form_automation_binding_id"
    ON "__mj_bizappsforms"."FormAutomation" ("BindingID");

-- ============================================================
-- PostgreSQL Generated SQL for Entity: MJ_BizApps_Forms: Form Automations
-- Item: vwFormAutomations
-- ============================================================

------------------------------------------------------------
----- BASE VIEW FOR ENTITY:      MJ_BizApps_Forms: Form Automations
-----               SCHEMA:      __mj_bizappsforms
-----               BASE TABLE:  FormAutomation
-----               PRIMARY KEY: ID
------------------------------------------------------------
DO $vw_regen$
DECLARE
  vsql CONSTANT TEXT := $vsql$CREATE OR REPLACE VIEW "__mj_bizappsforms"."vwFormAutomations"
AS
SELECT
    f.*,
    mjbizappsformsForm_FormID."Name" AS "Form",
    MJAction_ActionID."Name" AS "Action",
    MJAIAgent_AgentID."Name" AS "Agent",
    mjbizappsformsFormEntityBinding_BindingID."Name" AS "Binding"
FROM
    "__mj_bizappsforms"."FormAutomation" AS f
INNER JOIN
    "__mj_bizappsforms"."Form" AS mjbizappsformsForm_FormID
  ON
    "f"."FormID" = mjbizappsformsForm_FormID."ID"
LEFT OUTER JOIN
    "__mj"."Action" AS MJAction_ActionID
  ON
    "f"."ActionID" = MJAction_ActionID."ID"
LEFT OUTER JOIN
    "__mj"."AIAgent" AS MJAIAgent_AgentID
  ON
    "f"."AgentID" = MJAIAgent_AgentID."ID"
LEFT OUTER JOIN
    "__mj_bizappsforms"."FormEntityBinding" AS mjbizappsformsFormEntityBinding_BindingID
  ON
    "f"."BindingID" = mjbizappsformsFormEntityBinding_BindingID."ID"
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
        AND tc.relname = 'vwFormAutomations'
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
                           AND tc.relname = 'vwFormAutomations'
                           AND tc.relkind IN ('v', 'm')))
        AND (pp.prorettype = c.reltype
             OR EXISTS (SELECT 1 FROM pg_depend d
                        WHERE d.classid = 'pg_proc'::regclass
                          AND d.objid = pp.oid
                          AND d.refobjid = c.oid))
  );

  DROP VIEW IF EXISTS "__mj_bizappsforms"."vwFormAutomations" CASCADE;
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
GRANT SELECT ON "__mj_bizappsforms"."vwFormAutomations" TO "cdp_UI";
GRANT SELECT ON "__mj_bizappsforms"."vwFormAutomations" TO "cdp_Developer";
GRANT SELECT ON "__mj_bizappsforms"."vwFormAutomations" TO "cdp_Integration";

-- ============================================================
-- PostgreSQL Generated SQL for Entity: MJ_BizApps_Forms: Form Automations
-- Item: spCreateFormAutomation
-- ============================================================

------------------------------------------------------------
----- CREATE FUNCTION FOR FormAutomation
------------------------------------------------------------
DO $do$
DECLARE r RECORD;
BEGIN
    FOR r IN SELECT oid::regprocedure AS sig
             FROM pg_proc
             WHERE proname = 'spCreateFormAutomation'
               AND pronamespace = '__mj_bizappsforms'::regnamespace
    LOOP
        EXECUTE 'DROP FUNCTION ' || r.sig::text;
    END LOOP;
END
$do$;

CREATE OR REPLACE FUNCTION "__mj_bizappsforms"."spCreateFormAutomation"(
    p_id UUID DEFAULT NULL,
    p_formid UUID DEFAULT NULL,
    p_name varchar(255) DEFAULT NULL,
    p_description_clear boolean DEFAULT false,
    p_description TEXT DEFAULT NULL,
    p_targettype varchar(20) DEFAULT NULL,
    p_actionid_clear boolean DEFAULT false,
    p_actionid UUID DEFAULT NULL,
    p_agentid_clear boolean DEFAULT false,
    p_agentid UUID DEFAULT NULL,
    p_bindingid_clear boolean DEFAULT false,
    p_bindingid UUID DEFAULT NULL,
    p_trigger varchar(30) DEFAULT NULL,
    p_executionmode varchar(10) DEFAULT NULL,
    p_displayorder int DEFAULT NULL,
    p_conditionalrule_clear boolean DEFAULT false,
    p_conditionalrule TEXT DEFAULT NULL,
    p_parametermapping_clear boolean DEFAULT false,
    p_parametermapping TEXT DEFAULT NULL,
    p_continueonerror BOOLEAN DEFAULT NULL,
    p_timeoutms_clear boolean DEFAULT false,
    p_timeoutms int DEFAULT NULL,
    p_isactive BOOLEAN DEFAULT NULL
) RETURNS SETOF "__mj_bizappsforms"."vwFormAutomations" AS $$
DECLARE
    v_new_id UUID;
BEGIN
    v_new_id := COALESCE(p_id, gen_random_uuid());
    INSERT INTO "__mj_bizappsforms"."FormAutomation"
        (
            "ID",
            "FormID",
                "Name",
                "Description",
                "TargetType",
                "ActionID",
                "AgentID",
                "BindingID",
                "Trigger",
                "ExecutionMode",
                "DisplayOrder",
                "ConditionalRule",
                "ParameterMapping",
                "ContinueOnError",
                "TimeoutMS",
                "IsActive"
        )
    VALUES
        (
            v_new_id,
            p_formid,
                p_name,
                CASE WHEN p_description_clear = true THEN NULL ELSE COALESCE(p_description, NULL) END,
                p_targettype,
                CASE WHEN p_actionid_clear = true THEN NULL ELSE COALESCE(p_actionid, NULL) END,
                CASE WHEN p_agentid_clear = true THEN NULL ELSE COALESCE(p_agentid, NULL) END,
                CASE WHEN p_bindingid_clear = true THEN NULL ELSE COALESCE(p_bindingid, NULL) END,
                COALESCE(p_trigger, 'OnComplete'),
                COALESCE(p_executionmode, 'Async'),
                COALESCE(p_displayorder, 0),
                CASE WHEN p_conditionalrule_clear = true THEN NULL ELSE COALESCE(p_conditionalrule, NULL) END,
                CASE WHEN p_parametermapping_clear = true THEN NULL ELSE COALESCE(p_parametermapping, NULL) END,
                COALESCE(p_continueonerror, TRUE),
                CASE WHEN p_timeoutms_clear = true THEN NULL ELSE COALESCE(p_timeoutms, NULL) END,
                COALESCE(p_isactive, TRUE)
        )
    ;

    RETURN QUERY
    SELECT * FROM "__mj_bizappsforms"."vwFormAutomations"
    WHERE "ID" = v_new_id;
END;
$$ LANGUAGE plpgsql;
GRANT EXECUTE ON FUNCTION "__mj_bizappsforms"."spCreateFormAutomation" TO "cdp_Developer";
GRANT EXECUTE ON FUNCTION "__mj_bizappsforms"."spCreateFormAutomation" TO "cdp_Integration";


-- ============================================================
-- PostgreSQL Generated SQL for Entity: MJ_BizApps_Forms: Form Automations
-- Item: spUpdateFormAutomation
-- ============================================================

------------------------------------------------------------
----- UPDATE FUNCTION FOR FormAutomation
------------------------------------------------------------
DO $do$
DECLARE r RECORD;
BEGIN
    FOR r IN SELECT oid::regprocedure AS sig
             FROM pg_proc
             WHERE proname = 'spUpdateFormAutomation'
               AND pronamespace = '__mj_bizappsforms'::regnamespace
    LOOP
        EXECUTE 'DROP FUNCTION ' || r.sig::text;
    END LOOP;
END
$do$;

CREATE OR REPLACE FUNCTION "__mj_bizappsforms"."spUpdateFormAutomation"(
    p_id UUID,
    p_formid UUID DEFAULT NULL,
    p_name varchar(255) DEFAULT NULL,
    p_description_clear boolean DEFAULT false,
    p_description TEXT DEFAULT NULL,
    p_targettype varchar(20) DEFAULT NULL,
    p_actionid_clear boolean DEFAULT false,
    p_actionid UUID DEFAULT NULL,
    p_agentid_clear boolean DEFAULT false,
    p_agentid UUID DEFAULT NULL,
    p_bindingid_clear boolean DEFAULT false,
    p_bindingid UUID DEFAULT NULL,
    p_trigger varchar(30) DEFAULT NULL,
    p_executionmode varchar(10) DEFAULT NULL,
    p_displayorder int DEFAULT NULL,
    p_conditionalrule_clear boolean DEFAULT false,
    p_conditionalrule TEXT DEFAULT NULL,
    p_parametermapping_clear boolean DEFAULT false,
    p_parametermapping TEXT DEFAULT NULL,
    p_continueonerror BOOLEAN DEFAULT NULL,
    p_timeoutms_clear boolean DEFAULT false,
    p_timeoutms int DEFAULT NULL,
    p_isactive BOOLEAN DEFAULT NULL
) RETURNS SETOF "__mj_bizappsforms"."vwFormAutomations" AS $$
DECLARE
    v_updated_count INTEGER;
BEGIN
    UPDATE "__mj_bizappsforms"."FormAutomation"
    SET
        "FormID" = COALESCE(p_formid, "FormID"),
        "Name" = COALESCE(p_name, "Name"),
        "Description" = CASE WHEN p_description_clear = true THEN NULL ELSE COALESCE(p_description, "Description") END,
        "TargetType" = COALESCE(p_targettype, "TargetType"),
        "ActionID" = CASE WHEN p_actionid_clear = true THEN NULL ELSE COALESCE(p_actionid, "ActionID") END,
        "AgentID" = CASE WHEN p_agentid_clear = true THEN NULL ELSE COALESCE(p_agentid, "AgentID") END,
        "BindingID" = CASE WHEN p_bindingid_clear = true THEN NULL ELSE COALESCE(p_bindingid, "BindingID") END,
        "Trigger" = COALESCE(p_trigger, "Trigger"),
        "ExecutionMode" = COALESCE(p_executionmode, "ExecutionMode"),
        "DisplayOrder" = COALESCE(p_displayorder, "DisplayOrder"),
        "ConditionalRule" = CASE WHEN p_conditionalrule_clear = true THEN NULL ELSE COALESCE(p_conditionalrule, "ConditionalRule") END,
        "ParameterMapping" = CASE WHEN p_parametermapping_clear = true THEN NULL ELSE COALESCE(p_parametermapping, "ParameterMapping") END,
        "ContinueOnError" = COALESCE(p_continueonerror, "ContinueOnError"),
        "TimeoutMS" = CASE WHEN p_timeoutms_clear = true THEN NULL ELSE COALESCE(p_timeoutms, "TimeoutMS") END,
        "IsActive" = COALESCE(p_isactive, "IsActive")
    WHERE
        "ID" = p_id;

    GET DIAGNOSTICS v_updated_count = ROW_COUNT;

    IF v_updated_count = 0 THEN
        -- Nothing was updated, return empty result set
        RETURN;
    END IF;

    -- Return the updated record from the base view
    RETURN QUERY
    SELECT * FROM "__mj_bizappsforms"."vwFormAutomations"
    WHERE "ID" = p_id;
END;
$$ LANGUAGE plpgsql;
GRANT EXECUTE ON FUNCTION "__mj_bizappsforms"."spUpdateFormAutomation" TO "cdp_Developer";
GRANT EXECUTE ON FUNCTION "__mj_bizappsforms"."spUpdateFormAutomation" TO "cdp_Integration";


------------------------------------------------------------
----- TRIGGER FOR __mj_UpdatedAt field for the FormAutomation table
------------------------------------------------------------
CREATE OR REPLACE FUNCTION "__mj_bizappsforms"."fn_trg_update_form_automation"()
RETURNS TRIGGER AS $$
BEGIN
    NEW."__mj_UpdatedAt" := NOW() AT TIME ZONE 'UTC';
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS "trg_update_form_automation" ON "__mj_bizappsforms"."FormAutomation";

CREATE TRIGGER "trg_update_form_automation"
BEFORE UPDATE ON "__mj_bizappsforms"."FormAutomation"
FOR EACH ROW
EXECUTE FUNCTION "__mj_bizappsforms"."fn_trg_update_form_automation"();



-- ============================================================
-- PostgreSQL Generated SQL for Entity: MJ_BizApps_Forms: Form Automations
-- Item: spDeleteFormAutomation
-- ============================================================

------------------------------------------------------------
----- DELETE FUNCTION FOR FormAutomation
------------------------------------------------------------
DO $do$
DECLARE r RECORD;
BEGIN
    FOR r IN SELECT oid::regprocedure AS sig
             FROM pg_proc
             WHERE proname = 'spDeleteFormAutomation'
               AND pronamespace = '__mj_bizappsforms'::regnamespace
    LOOP
        EXECUTE 'DROP FUNCTION ' || r.sig::text;
    END LOOP;
END
$do$;

CREATE OR REPLACE FUNCTION "__mj_bizappsforms"."spDeleteFormAutomation"(
    p_id UUID
) RETURNS TABLE("ID" UUID) AS $$
#variable_conflict use_column
DECLARE
    v_affected_count INTEGER;
BEGIN

    DELETE FROM "__mj_bizappsforms"."FormAutomation"
    WHERE "ID" = p_id;

    GET DIAGNOSTICS v_affected_count = ROW_COUNT;

    IF v_affected_count = 0 THEN
        RETURN QUERY SELECT NULL::UUID AS "ID";
    ELSE
        RETURN QUERY SELECT p_id AS "ID";
    END IF;
END;
$$ LANGUAGE plpgsql;
GRANT EXECUTE ON FUNCTION "__mj_bizappsforms"."spDeleteFormAutomation" TO "cdp_Developer";
GRANT EXECUTE ON FUNCTION "__mj_bizappsforms"."spDeleteFormAutomation" TO "cdp_Integration";

-- ============================================================
-- PostgreSQL Generated SQL for Entity: MJ_BizApps_Forms: Form Entity Binding Records
-- Item: Index for Foreign Keys
-- ============================================================
CREATE INDEX IF NOT EXISTS "idx_auto_mj_fkey_form_entity_binding_record_binding_id"
    ON "__mj_bizappsforms"."FormEntityBindingRecord" ("BindingID");

CREATE INDEX IF NOT EXISTS "idx_auto_mj_fkey_form_entity_binding_record_form_response_id"
    ON "__mj_bizappsforms"."FormEntityBindingRecord" ("FormResponseID");

-- ============================================================
-- PostgreSQL Generated SQL for Entity: MJ_BizApps_Forms: Form Entity Binding Records
-- Item: vwFormEntityBindingRecords
-- ============================================================

------------------------------------------------------------
----- BASE VIEW FOR ENTITY:      MJ_BizApps_Forms: Form Entity Binding Records
-----               SCHEMA:      __mj_bizappsforms
-----               BASE TABLE:  FormEntityBindingRecord
-----               PRIMARY KEY: ID
------------------------------------------------------------
DO $vw_regen$
DECLARE
  vsql CONSTANT TEXT := $vsql$CREATE OR REPLACE VIEW "__mj_bizappsforms"."vwFormEntityBindingRecords"
AS
SELECT
    f.*,
    mjbizappsformsFormEntityBinding_BindingID."Name" AS "Binding"
FROM
    "__mj_bizappsforms"."FormEntityBindingRecord" AS f
INNER JOIN
    "__mj_bizappsforms"."FormEntityBinding" AS mjbizappsformsFormEntityBinding_BindingID
  ON
    "f"."BindingID" = mjbizappsformsFormEntityBinding_BindingID."ID"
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
        AND tc.relname = 'vwFormEntityBindingRecords'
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
                           AND tc.relname = 'vwFormEntityBindingRecords'
                           AND tc.relkind IN ('v', 'm')))
        AND (pp.prorettype = c.reltype
             OR EXISTS (SELECT 1 FROM pg_depend d
                        WHERE d.classid = 'pg_proc'::regclass
                          AND d.objid = pp.oid
                          AND d.refobjid = c.oid))
  );

  DROP VIEW IF EXISTS "__mj_bizappsforms"."vwFormEntityBindingRecords" CASCADE;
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
GRANT SELECT ON "__mj_bizappsforms"."vwFormEntityBindingRecords" TO "cdp_UI";
GRANT SELECT ON "__mj_bizappsforms"."vwFormEntityBindingRecords" TO "cdp_Developer";
GRANT SELECT ON "__mj_bizappsforms"."vwFormEntityBindingRecords" TO "cdp_Integration";

-- ============================================================
-- PostgreSQL Generated SQL for Entity: MJ_BizApps_Forms: Form Entity Binding Records
-- Item: spCreateFormEntityBindingRecord
-- ============================================================

------------------------------------------------------------
----- CREATE FUNCTION FOR FormEntityBindingRecord
------------------------------------------------------------
DO $do$
DECLARE r RECORD;
BEGIN
    FOR r IN SELECT oid::regprocedure AS sig
             FROM pg_proc
             WHERE proname = 'spCreateFormEntityBindingRecord'
               AND pronamespace = '__mj_bizappsforms'::regnamespace
    LOOP
        EXECUTE 'DROP FUNCTION ' || r.sig::text;
    END LOOP;
END
$do$;

CREATE OR REPLACE FUNCTION "__mj_bizappsforms"."spCreateFormEntityBindingRecord"(
    p_id UUID DEFAULT NULL,
    p_bindingid UUID DEFAULT NULL,
    p_formresponseid UUID DEFAULT NULL,
    p_targetentityid UUID DEFAULT NULL,
    p_targetrecordid_clear boolean DEFAULT false,
    p_targetrecordid varchar(750) DEFAULT NULL,
    p_outcome varchar(20) DEFAULT NULL,
    p_writtenfields_clear boolean DEFAULT false,
    p_writtenfields TEXT DEFAULT NULL
) RETURNS SETOF "__mj_bizappsforms"."vwFormEntityBindingRecords" AS $$
DECLARE
    v_new_id UUID;
BEGIN
    v_new_id := COALESCE(p_id, gen_random_uuid());
    INSERT INTO "__mj_bizappsforms"."FormEntityBindingRecord"
        (
            "ID",
            "BindingID",
                "FormResponseID",
                "TargetEntityID",
                "TargetRecordID",
                "Outcome",
                "WrittenFields"
        )
    VALUES
        (
            v_new_id,
            p_bindingid,
                p_formresponseid,
                p_targetentityid,
                CASE WHEN p_targetrecordid_clear = true THEN NULL ELSE COALESCE(p_targetrecordid, NULL) END,
                p_outcome,
                CASE WHEN p_writtenfields_clear = true THEN NULL ELSE COALESCE(p_writtenfields, NULL) END
        )
    ;

    RETURN QUERY
    SELECT * FROM "__mj_bizappsforms"."vwFormEntityBindingRecords"
    WHERE "ID" = v_new_id;
END;
$$ LANGUAGE plpgsql;
GRANT EXECUTE ON FUNCTION "__mj_bizappsforms"."spCreateFormEntityBindingRecord" TO "cdp_Developer";
GRANT EXECUTE ON FUNCTION "__mj_bizappsforms"."spCreateFormEntityBindingRecord" TO "cdp_Integration";


-- ============================================================
-- PostgreSQL Generated SQL for Entity: MJ_BizApps_Forms: Form Entity Binding Records
-- Item: spUpdateFormEntityBindingRecord
-- ============================================================

------------------------------------------------------------
----- UPDATE FUNCTION FOR FormEntityBindingRecord
------------------------------------------------------------
DO $do$
DECLARE r RECORD;
BEGIN
    FOR r IN SELECT oid::regprocedure AS sig
             FROM pg_proc
             WHERE proname = 'spUpdateFormEntityBindingRecord'
               AND pronamespace = '__mj_bizappsforms'::regnamespace
    LOOP
        EXECUTE 'DROP FUNCTION ' || r.sig::text;
    END LOOP;
END
$do$;

CREATE OR REPLACE FUNCTION "__mj_bizappsforms"."spUpdateFormEntityBindingRecord"(
    p_id UUID,
    p_bindingid UUID DEFAULT NULL,
    p_formresponseid UUID DEFAULT NULL,
    p_targetentityid UUID DEFAULT NULL,
    p_targetrecordid_clear boolean DEFAULT false,
    p_targetrecordid varchar(750) DEFAULT NULL,
    p_outcome varchar(20) DEFAULT NULL,
    p_writtenfields_clear boolean DEFAULT false,
    p_writtenfields TEXT DEFAULT NULL
) RETURNS SETOF "__mj_bizappsforms"."vwFormEntityBindingRecords" AS $$
DECLARE
    v_updated_count INTEGER;
BEGIN
    UPDATE "__mj_bizappsforms"."FormEntityBindingRecord"
    SET
        "BindingID" = COALESCE(p_bindingid, "BindingID"),
        "FormResponseID" = COALESCE(p_formresponseid, "FormResponseID"),
        "TargetEntityID" = COALESCE(p_targetentityid, "TargetEntityID"),
        "TargetRecordID" = CASE WHEN p_targetrecordid_clear = true THEN NULL ELSE COALESCE(p_targetrecordid, "TargetRecordID") END,
        "Outcome" = COALESCE(p_outcome, "Outcome"),
        "WrittenFields" = CASE WHEN p_writtenfields_clear = true THEN NULL ELSE COALESCE(p_writtenfields, "WrittenFields") END
    WHERE
        "ID" = p_id;

    GET DIAGNOSTICS v_updated_count = ROW_COUNT;

    IF v_updated_count = 0 THEN
        -- Nothing was updated, return empty result set
        RETURN;
    END IF;

    -- Return the updated record from the base view
    RETURN QUERY
    SELECT * FROM "__mj_bizappsforms"."vwFormEntityBindingRecords"
    WHERE "ID" = p_id;
END;
$$ LANGUAGE plpgsql;
GRANT EXECUTE ON FUNCTION "__mj_bizappsforms"."spUpdateFormEntityBindingRecord" TO "cdp_Developer";
GRANT EXECUTE ON FUNCTION "__mj_bizappsforms"."spUpdateFormEntityBindingRecord" TO "cdp_Integration";


------------------------------------------------------------
----- TRIGGER FOR __mj_UpdatedAt field for the FormEntityBindingRecord table
------------------------------------------------------------
CREATE OR REPLACE FUNCTION "__mj_bizappsforms"."fn_trg_update_form_entity_binding_record"()
RETURNS TRIGGER AS $$
BEGIN
    NEW."__mj_UpdatedAt" := NOW() AT TIME ZONE 'UTC';
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS "trg_update_form_entity_binding_record" ON "__mj_bizappsforms"."FormEntityBindingRecord";

CREATE TRIGGER "trg_update_form_entity_binding_record"
BEFORE UPDATE ON "__mj_bizappsforms"."FormEntityBindingRecord"
FOR EACH ROW
EXECUTE FUNCTION "__mj_bizappsforms"."fn_trg_update_form_entity_binding_record"();



-- ============================================================
-- PostgreSQL Generated SQL for Entity: MJ_BizApps_Forms: Form Entity Binding Records
-- Item: spDeleteFormEntityBindingRecord
-- ============================================================

------------------------------------------------------------
----- DELETE FUNCTION FOR FormEntityBindingRecord
------------------------------------------------------------
DO $do$
DECLARE r RECORD;
BEGIN
    FOR r IN SELECT oid::regprocedure AS sig
             FROM pg_proc
             WHERE proname = 'spDeleteFormEntityBindingRecord'
               AND pronamespace = '__mj_bizappsforms'::regnamespace
    LOOP
        EXECUTE 'DROP FUNCTION ' || r.sig::text;
    END LOOP;
END
$do$;

CREATE OR REPLACE FUNCTION "__mj_bizappsforms"."spDeleteFormEntityBindingRecord"(
    p_id UUID
) RETURNS TABLE("ID" UUID) AS $$
#variable_conflict use_column
DECLARE
    v_affected_count INTEGER;
BEGIN

    DELETE FROM "__mj_bizappsforms"."FormEntityBindingRecord"
    WHERE "ID" = p_id;

    GET DIAGNOSTICS v_affected_count = ROW_COUNT;

    IF v_affected_count = 0 THEN
        RETURN QUERY SELECT NULL::UUID AS "ID";
    ELSE
        RETURN QUERY SELECT p_id AS "ID";
    END IF;
END;
$$ LANGUAGE plpgsql;
GRANT EXECUTE ON FUNCTION "__mj_bizappsforms"."spDeleteFormEntityBindingRecord" TO "cdp_Developer";
GRANT EXECUTE ON FUNCTION "__mj_bizappsforms"."spDeleteFormEntityBindingRecord" TO "cdp_Integration";

-- ============================================================
-- PostgreSQL Generated SQL for Entity: MJ_BizApps_Forms: Form Entity Bindings
-- Item: Index for Foreign Keys
-- ============================================================
CREATE INDEX IF NOT EXISTS "idx_auto_mj_fkey_form_entity_binding_form_id"
    ON "__mj_bizappsforms"."FormEntityBinding" ("FormID");

CREATE INDEX IF NOT EXISTS "idx_auto_mj_fkey_form_entity_binding_target_entity_id"
    ON "__mj_bizappsforms"."FormEntityBinding" ("TargetEntityID");

-- ============================================================
-- PostgreSQL Generated SQL for Entity: MJ_BizApps_Forms: Form Entity Bindings
-- Item: vwFormEntityBindings
-- ============================================================

------------------------------------------------------------
----- BASE VIEW FOR ENTITY:      MJ_BizApps_Forms: Form Entity Bindings
-----               SCHEMA:      __mj_bizappsforms
-----               BASE TABLE:  FormEntityBinding
-----               PRIMARY KEY: ID
------------------------------------------------------------
DO $vw_regen$
DECLARE
  vsql CONSTANT TEXT := $vsql$CREATE OR REPLACE VIEW "__mj_bizappsforms"."vwFormEntityBindings"
AS
SELECT
    f.*,
    mjbizappsformsForm_FormID."Name" AS "Form",
    MJEntity_TargetEntityID."Name" AS "TargetEntity"
FROM
    "__mj_bizappsforms"."FormEntityBinding" AS f
INNER JOIN
    "__mj_bizappsforms"."Form" AS mjbizappsformsForm_FormID
  ON
    "f"."FormID" = mjbizappsformsForm_FormID."ID"
INNER JOIN
    "__mj"."Entity" AS MJEntity_TargetEntityID
  ON
    "f"."TargetEntityID" = MJEntity_TargetEntityID."ID"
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
        AND tc.relname = 'vwFormEntityBindings'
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
                           AND tc.relname = 'vwFormEntityBindings'
                           AND tc.relkind IN ('v', 'm')))
        AND (pp.prorettype = c.reltype
             OR EXISTS (SELECT 1 FROM pg_depend d
                        WHERE d.classid = 'pg_proc'::regclass
                          AND d.objid = pp.oid
                          AND d.refobjid = c.oid))
  );

  DROP VIEW IF EXISTS "__mj_bizappsforms"."vwFormEntityBindings" CASCADE;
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
GRANT SELECT ON "__mj_bizappsforms"."vwFormEntityBindings" TO "cdp_UI";
GRANT SELECT ON "__mj_bizappsforms"."vwFormEntityBindings" TO "cdp_Developer";
GRANT SELECT ON "__mj_bizappsforms"."vwFormEntityBindings" TO "cdp_Integration";

-- ============================================================
-- PostgreSQL Generated SQL for Entity: MJ_BizApps_Forms: Form Entity Bindings
-- Item: spCreateFormEntityBinding
-- ============================================================

------------------------------------------------------------
----- CREATE FUNCTION FOR FormEntityBinding
------------------------------------------------------------
DO $do$
DECLARE r RECORD;
BEGIN
    FOR r IN SELECT oid::regprocedure AS sig
             FROM pg_proc
             WHERE proname = 'spCreateFormEntityBinding'
               AND pronamespace = '__mj_bizappsforms'::regnamespace
    LOOP
        EXECUTE 'DROP FUNCTION ' || r.sig::text;
    END LOOP;
END
$do$;

CREATE OR REPLACE FUNCTION "__mj_bizappsforms"."spCreateFormEntityBinding"(
    p_id UUID DEFAULT NULL,
    p_formid UUID DEFAULT NULL,
    p_name varchar(255) DEFAULT NULL,
    p_description_clear boolean DEFAULT false,
    p_description TEXT DEFAULT NULL,
    p_targetentityid UUID DEFAULT NULL,
    p_targetentityname varchar(500) DEFAULT NULL,
    p_fieldmappings TEXT DEFAULT NULL,
    p_identityrule TEXT DEFAULT NULL,
    p_mergepolicy_clear boolean DEFAULT false,
    p_mergepolicy TEXT DEFAULT NULL,
    p_status varchar(20) DEFAULT NULL
) RETURNS SETOF "__mj_bizappsforms"."vwFormEntityBindings" AS $$
DECLARE
    v_new_id UUID;
BEGIN
    v_new_id := COALESCE(p_id, gen_random_uuid());
    INSERT INTO "__mj_bizappsforms"."FormEntityBinding"
        (
            "ID",
            "FormID",
                "Name",
                "Description",
                "TargetEntityID",
                "TargetEntityName",
                "FieldMappings",
                "IdentityRule",
                "MergePolicy",
                "Status"
        )
    VALUES
        (
            v_new_id,
            p_formid,
                p_name,
                CASE WHEN p_description_clear = true THEN NULL ELSE COALESCE(p_description, NULL) END,
                p_targetentityid,
                p_targetentityname,
                p_fieldmappings,
                p_identityrule,
                CASE WHEN p_mergepolicy_clear = true THEN NULL ELSE COALESCE(p_mergepolicy, NULL) END,
                COALESCE(p_status, 'Active')
        )
    ;

    RETURN QUERY
    SELECT * FROM "__mj_bizappsforms"."vwFormEntityBindings"
    WHERE "ID" = v_new_id;
END;
$$ LANGUAGE plpgsql;
GRANT EXECUTE ON FUNCTION "__mj_bizappsforms"."spCreateFormEntityBinding" TO "cdp_Developer";
GRANT EXECUTE ON FUNCTION "__mj_bizappsforms"."spCreateFormEntityBinding" TO "cdp_Integration";


-- ============================================================
-- PostgreSQL Generated SQL for Entity: MJ_BizApps_Forms: Form Entity Bindings
-- Item: spUpdateFormEntityBinding
-- ============================================================

------------------------------------------------------------
----- UPDATE FUNCTION FOR FormEntityBinding
------------------------------------------------------------
DO $do$
DECLARE r RECORD;
BEGIN
    FOR r IN SELECT oid::regprocedure AS sig
             FROM pg_proc
             WHERE proname = 'spUpdateFormEntityBinding'
               AND pronamespace = '__mj_bizappsforms'::regnamespace
    LOOP
        EXECUTE 'DROP FUNCTION ' || r.sig::text;
    END LOOP;
END
$do$;

CREATE OR REPLACE FUNCTION "__mj_bizappsforms"."spUpdateFormEntityBinding"(
    p_id UUID,
    p_formid UUID DEFAULT NULL,
    p_name varchar(255) DEFAULT NULL,
    p_description_clear boolean DEFAULT false,
    p_description TEXT DEFAULT NULL,
    p_targetentityid UUID DEFAULT NULL,
    p_targetentityname varchar(500) DEFAULT NULL,
    p_fieldmappings TEXT DEFAULT NULL,
    p_identityrule TEXT DEFAULT NULL,
    p_mergepolicy_clear boolean DEFAULT false,
    p_mergepolicy TEXT DEFAULT NULL,
    p_status varchar(20) DEFAULT NULL
) RETURNS SETOF "__mj_bizappsforms"."vwFormEntityBindings" AS $$
DECLARE
    v_updated_count INTEGER;
BEGIN
    UPDATE "__mj_bizappsforms"."FormEntityBinding"
    SET
        "FormID" = COALESCE(p_formid, "FormID"),
        "Name" = COALESCE(p_name, "Name"),
        "Description" = CASE WHEN p_description_clear = true THEN NULL ELSE COALESCE(p_description, "Description") END,
        "TargetEntityID" = COALESCE(p_targetentityid, "TargetEntityID"),
        "TargetEntityName" = COALESCE(p_targetentityname, "TargetEntityName"),
        "FieldMappings" = COALESCE(p_fieldmappings, "FieldMappings"),
        "IdentityRule" = COALESCE(p_identityrule, "IdentityRule"),
        "MergePolicy" = CASE WHEN p_mergepolicy_clear = true THEN NULL ELSE COALESCE(p_mergepolicy, "MergePolicy") END,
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
    SELECT * FROM "__mj_bizappsforms"."vwFormEntityBindings"
    WHERE "ID" = p_id;
END;
$$ LANGUAGE plpgsql;
GRANT EXECUTE ON FUNCTION "__mj_bizappsforms"."spUpdateFormEntityBinding" TO "cdp_Developer";
GRANT EXECUTE ON FUNCTION "__mj_bizappsforms"."spUpdateFormEntityBinding" TO "cdp_Integration";


------------------------------------------------------------
----- TRIGGER FOR __mj_UpdatedAt field for the FormEntityBinding table
------------------------------------------------------------
CREATE OR REPLACE FUNCTION "__mj_bizappsforms"."fn_trg_update_form_entity_binding"()
RETURNS TRIGGER AS $$
BEGIN
    NEW."__mj_UpdatedAt" := NOW() AT TIME ZONE 'UTC';
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS "trg_update_form_entity_binding" ON "__mj_bizappsforms"."FormEntityBinding";

CREATE TRIGGER "trg_update_form_entity_binding"
BEFORE UPDATE ON "__mj_bizappsforms"."FormEntityBinding"
FOR EACH ROW
EXECUTE FUNCTION "__mj_bizappsforms"."fn_trg_update_form_entity_binding"();



-- ============================================================
-- PostgreSQL Generated SQL for Entity: MJ_BizApps_Forms: Form Entity Bindings
-- Item: spDeleteFormEntityBinding
-- ============================================================

------------------------------------------------------------
----- DELETE FUNCTION FOR FormEntityBinding
------------------------------------------------------------
DO $do$
DECLARE r RECORD;
BEGIN
    FOR r IN SELECT oid::regprocedure AS sig
             FROM pg_proc
             WHERE proname = 'spDeleteFormEntityBinding'
               AND pronamespace = '__mj_bizappsforms'::regnamespace
    LOOP
        EXECUTE 'DROP FUNCTION ' || r.sig::text;
    END LOOP;
END
$do$;

CREATE OR REPLACE FUNCTION "__mj_bizappsforms"."spDeleteFormEntityBinding"(
    p_id UUID
) RETURNS TABLE("ID" UUID) AS $$
#variable_conflict use_column
DECLARE
    v_affected_count INTEGER;
BEGIN

    DELETE FROM "__mj_bizappsforms"."FormEntityBinding"
    WHERE "ID" = p_id;

    GET DIAGNOSTICS v_affected_count = ROW_COUNT;

    IF v_affected_count = 0 THEN
        RETURN QUERY SELECT NULL::UUID AS "ID";
    ELSE
        RETURN QUERY SELECT p_id AS "ID";
    END IF;
END;
$$ LANGUAGE plpgsql;
GRANT EXECUTE ON FUNCTION "__mj_bizappsforms"."spDeleteFormEntityBinding" TO "cdp_Developer";
GRANT EXECUTE ON FUNCTION "__mj_bizappsforms"."spDeleteFormEntityBinding" TO "cdp_Integration";
