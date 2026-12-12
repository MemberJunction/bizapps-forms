-- ============================================================================
-- MemberJunction PostgreSQL Migration
-- Converted from SQL Server using TypeScript conversion pipeline
-- ============================================================================

-- Extensions
-- None required: UUID defaults use the built-in gen_random_uuid() (PostgreSQL 13+).

-- Schema
--
-- The schema name is emitted UNQUOTED, so PostgreSQL folds it to lowercase. That is deliberate and
-- self-consistent: everything downstream in a converted migration refers to it unquoted too, so
-- both definition and lookup land on the same folded name.
--
-- DOWNSTREAM NOTE for the build engineer: a PostgreSQL database that was populated by an EARLIER
-- converter — one that emitted a quoted, case-preserved name — already holds that mixed-case
-- schema: for a target named MySchema_Name, the quoted "MySchema_Name". Re-converting against
-- that database creates a SECOND, empty schema myschema_name rather than reusing the existing
-- one, because IF NOT EXISTS compares the folded name and finds no match. The repo's own committed
-- migrations-pg files are unaffected (the only quoted CREATE SCHEMAs there are the four pg_dump
-- baselines, which this path does not produce), so this is an open-app / downstream concern, not
-- one for this repo's Flyway history.
CREATE SCHEMA IF NOT EXISTS __mj_BizAppsForms;
SET search_path TO __mj_BizAppsForms, public;

-- Ensure backslashes in string literals are treated literally (not as escape sequences)
SET standard_conforming_strings = on;

-- NOTE: Earlier converter versions made INTEGER to BOOLEAN cast implicit by
-- modifying the system catalog so SS-style INSERT INTO bool_col VALUES (1)
-- would work. That modification required pg_catalog write privileges, which
-- managed PG (RDS, Aurora, Cloud SQL, Azure) does not grant. As of v5.30 all
-- bulk INSERTs are emitted with native TRUE/FALSE values directly, so the
-- cast modification is no longer needed. Removed to support managed-PG
-- installs out of the box.


-- ===================== DDL: Tables, PKs, Indexes =====================

-- Identified respondents, personal invitations, version pinning and edit-after-submit (one migration).
--
-- Six parts, applied in order. Each part keeps its own hand-written DDL and, where it changed the
-- schema, the CodeGen output (appended) it produced at that point — exactly the SQL that was applied
-- and verified part by part — so a fresh install and an upgrade end in the same state:
-- 1. Distribution Recipients
-- 2. Recipient Scope
-- 3. Submission Revisions
-- 4. Recipient Claims
-- 5. Magic Link Resource Types
-- 6. Recipient Claim Lease And Filter
--
-- EDGE-ONLY (release-lines.json next.edgeOnlyMigrations): the appended CodeGen output was generated
-- by MJ 6.3 and seeds MJ: Entity Unique Keys, a core table MJ 6.2 does not have. It waits for the 6.3 line.

-- =============================================================================================
-- PART 1 of 6: Distribution Recipients
-- =============================================================================================

-- =============================================================================================
-- MJ Forms v1.1.x — identified respondents: distribution recipients and their personal links
-- =============================================================================================
-- WHY. An `Email` distribution is sent to named people, each through a PERSONAL link that opens
-- their own response on any device — the basis of identified surveys (who answered, who has not,
-- reminders until they do). Until now an `Email` distribution was just a channel label: it held
-- no list of recipients and no per-person credential.
--
-- SHAPE.
-- * `FormDistributionRecipient` — one row per person a distribution is sent to.
-- - `Email` is the address the invite goes to and, with `FormDistributionID`, the natural key
-- (`UQ_FormDistributionRecipient_Email`): adding the same address twice is a no-op, not a
-- second invitation. `PersonID` (bizapps-common Person) is optional: a host that knows
-- the person links them; one that only has an address still works. `ExternalKey` is the
-- caller's own id for the recipient (a member id, a CRM contact id), opaque here.
-- - `Status` moves forward only: Pending → Invited → Opened → Started → Submitted, with
-- Bounced / Declined / Revoked as terminal side exits. The forward-only rule lives in code
-- (recipients/recipient-status.ts); the CHECK only bounds the vocabulary.
-- - `MagicLinkInviteID` + `InviteToken` are the personal credential, the same pair a public
-- distribution holds in `MagicLinkInviteID` + `PublicLinkToken`. The raw token is stored
-- for the same reason `PublicLinkToken` is: reminders and "copy link" must hand out the
-- SAME link the first email did, and a hash cannot be turned back into a URL. The invite
-- is scoped to the RECIPIENT (`MagicLinkInvite.ResourceID` = this row's ID). No foreign key
-- on the invite id, matching `FormDistribution.MagicLinkInviteID`: core owns that table.
-- - `FormResponseID` is the one response this recipient owns, linked by the first save.
-- `UX_FormDistributionRecipient_Response` makes a response belong to at most one recipient.
-- - `InvitedAt` / `OpenedAt` / `StartedAt` / `SubmittedAt` stamp each status the first time
-- it is reached; `LastReminderAt` / `ReminderCount` drive the reminder schedule;
-- `LastSendError` records why the last email failed, so a resend can be targeted.
-- * `FormDistribution.ReminderIntervalDays` / `MaxReminders` — the reminder schedule. NULL
-- interval or 0 reminders = no reminders, the default for every existing distribution.
-- * NO range CHECKs on the integer columns (interval > 0, counts >= 0). CodeGen turns any CHECK
-- that is not a value list into an LLM-generated validator, which needs AI credentials at
-- CodeGen time and ships generated code nobody reviewed; the ranges are enforced by the
-- operations that write these columns instead. `Status` keeps its value-list CHECK, which
-- CodeGen turns into the entity's union type.
-- * `spFormDistributionSyncRecipientInviteExpiry` — personal links expire with the
-- distribution's `CloseAt`. When a save moves `CloseAt`, the distribution hook
-- (magic-link/FormDistributionEntityServer.ts) calls this procedure inside the save's own
-- transaction: ONE set-based UPDATE of every live invite whose `ResourceID` is one of this
-- distribution's recipients. Links are never re-minted for a date change, so the links already
-- in inboxes keep working. NULL = never expires, written as the same 9999-12-31 the minter
-- writes (core's `ExpiresAt` is NOT NULL). Static SQL, no dynamic SQL, so ownership chaining
-- lets an EXECUTE-only MJAPI login write core's invite table through it (#338's rationale).
--
-- ENTITY ROW. `__mj.Entity` for the new table is seeded here, in the CREATE's own file, with a
-- hardcoded id and guarded on the natural key (.claude/rules/migrations-codegen.md), together with
-- its Forms ApplicationEntity row and the three standard EntityPermission rows CodeGen would
-- otherwise have created when it minted the entity itself.
--
-- PostgreSQL: no twin. `migrations-pg/` is a converted mirror that stops at v0.8.x (its README).
-- =============================================================================================

CREATE TABLE __mj_BizAppsForms."FormDistributionRecipient" (
 "ID" UUID NOT NULL DEFAULT gen_random_uuid(),
 "FormDistributionID" UUID NOT NULL,
 "PersonID" UUID NULL,
 "Email" VARCHAR(320) NOT NULL,
 "Name" VARCHAR(300) NULL,
 "ExternalKey" VARCHAR(200) NULL,
 "Status" VARCHAR(20) NOT NULL DEFAULT 'Pending',
 "MagicLinkInviteID" UUID NULL,
 "InviteToken" VARCHAR(200) NULL,
 "FormResponseID" UUID NULL,
 "InvitedAt" TIMESTAMPTZ NULL,
 "OpenedAt" TIMESTAMPTZ NULL,
 "StartedAt" TIMESTAMPTZ NULL,
 "SubmittedAt" TIMESTAMPTZ NULL,
 "LastReminderAt" TIMESTAMPTZ NULL,
 "ReminderCount" INTEGER NOT NULL DEFAULT 0,
 "LastSendError" TEXT NULL,
 CONSTRAINT "PK_FormDistributionRecipient" PRIMARY KEY ("ID"),
 CONSTRAINT "FK_FormDistributionRecipient_Distribution" FOREIGN KEY ("FormDistributionID") REFERENCES __mj_BizAppsForms."FormDistribution"("ID"),
 CONSTRAINT "FK_FormDistributionRecipient_Person" FOREIGN KEY ("PersonID") REFERENCES __mj_BizAppsCommon."Person"("ID"),
 CONSTRAINT "FK_FormDistributionRecipient_Response" FOREIGN KEY ("FormResponseID") REFERENCES __mj_BizAppsForms."FormResponse"("ID"),
 CONSTRAINT "UQ_FormDistributionRecipient_Email" UNIQUE NULLS NOT DISTINCT ("FormDistributionID", "Email"),
 CONSTRAINT "CK_FormDistributionRecipient_Status" CHECK ("Status" IN ('Pending', 'Invited', 'Opened', 'Started', 'Submitted', 'Bounced', 'Declined', 'Revoked'))
);

CREATE UNIQUE INDEX IF NOT EXISTS "UX_FormDistributionRecipient_Response"
    ON __mj_BizAppsForms."FormDistributionRecipient" ("FormResponseID") NULLS NOT DISTINCT
    WHERE "FormResponseID" IS NOT NULL;

ALTER TABLE __mj_BizAppsForms."FormDistribution"
 ADD COLUMN IF NOT EXISTS "ReminderIntervalDays" INTEGER NULL,
 ADD COLUMN IF NOT EXISTS "MaxReminders" INTEGER NOT NULL CONSTRAINT "DF_FormDistribution_MaxReminders" DEFAULT 0;

-- =============================================================================================
-- CodeGen output (appended)
-- =============================================================================================
-- `codegen --skipfiles --skip-commands` (workspace MJ source CLI) against a throwaway database built
-- from shipped migrations only: MJ core (../MJ/migrations), bizapps-common and bizapps-tasks heads,
-- and Forms through V202611050328. A first CodeGen pass settled everything this file does not own;
-- this file was then applied and the second pass captured below, on 2026-11-22.
--
-- EDITS to CodeGen's raw output, all of them guards, none changing what a fresh install ends with:
--   1. Each EntityFieldValue INSERT is guarded on its id or (EntityFieldID, Value), and each
--      EntityUniqueKey INSERT on its id or (EntityID, Name) (lint:distribution).
--   2. Every reference to the new entity's id resolves it by natural key into `@RecipientEntityID`,
--      and the one reference to bizapps-common People into `@PersonEntityID`, each with a THROW
--      when the row is missing (the V202608252340 shape). The seed above is guarded, so a literal
--      would be wrong on any host that already held a row under that natural key (#155).
--   3. The view and CRUD blocks for the new entity come from a LATER pass over the applied file,
--      not the capture pass: that pass registers __mj_UpdatedAt only after generating
--      spUpdateFormDistributionRecipient, so its copy lacked the __mj_UpdatedAt SET and the
--      trgUpdateFormDistributionRecipient trigger. With these blocks the next CodeGen pass emits
--      nothing for this file.
--   4. FormResponseID ships with IncludeRelatedEntityNameFieldInBaseView = 0 — no FormResponse
--      virtual field and no join to vwFormResponses in vwFormDistributionRecipients — the same
--      choice every other foreign key to a response makes (metadata/entities/.entities.json;
--      response-record-name.metadata.spec.ts). The view and CRUD blocks are CodeGen's output after
--      that flag was set.
--   Form Distributions (1FC60BDA…) and Form Responses (63600739…) stay literal: the Forms baseline
--   seeds both unconditionally, as every earlier Forms migration assumes. The EntityField ids are
--   literal because this same file creates the table and its fields, so no host can hold different
--   ids for them.
-- =============================================================================================

/* SQL text to add special date field __mj_CreatedAt to entity __mj_BizAppsForms.FormDistributionRecipient */
ALTER TABLE __mj_BizAppsForms."FormDistributionRecipient"
 ADD COLUMN IF NOT EXISTS "__mj_CreatedAt" TIMESTAMPTZ NULL;

/* SQL text to add special date field __mj_UpdatedAt to entity __mj_BizAppsForms.FormDistributionRecipient */
ALTER TABLE __mj_BizAppsForms."FormDistributionRecipient"
 ADD COLUMN IF NOT EXISTS "__mj_UpdatedAt" TIMESTAMPTZ NULL;

CREATE INDEX IF NOT EXISTS "IDX_AUTO_MJ_FKEY_FormDistribution_FormID" ON __mj_BizAppsForms."FormDistribution" ("FormID");

-- =============================================================================================
-- PART 3 of 6: Submission Revisions
-- =============================================================================================

-- =============================================================================================
-- MJ Forms v1.1.x — a submitted response can be edited while its distribution is open
-- =============================================================================================
-- WHY. An identified respondent (a personal link, or the browser that submitted) may change a
-- submitted response until the distribution closes (identified-respondents plan Task A4). The response stays
-- `Complete` — counted once, with its sealed answers untouched — while the owner edits; the edit is
-- held in the widget and sent as ONE final save tied to the revision it was based on. Each accepted
-- resubmit is a new revision of the response, and the automations (comp ingestion among them) run
-- again for it.
--
-- WHAT.
--   * `FormResponse.SubmissionRevision` — which submission of the response the stored answers are.
--     1 for every existing row (the column default fills them: a Complete row is its first
--     submission; a draft's value is not read until it completes, and it completes as 1). An
--     accepted edit increments it under the response row lock.
--   * `FormResponse.EditOpenRevision` — set to `SubmissionRevision` by `Forms.ReopenResponse`, the
--     owner's explicit "Edit your response". A final save on a Complete row is accepted only while
--     it is set and the save names the same revision; the accepted save clears it. NULL = no edit
--     open, which is every existing row.
--   * `FormAutomationEvent.SubmissionRevision` — the revision whose completion the event announces.
--     A drain that finds the response already at a later revision settles the event as stale.
--   * `UQ_FormAutomationEvent_Final` is replaced: one OnComplete event per response AND revision,
--     instead of one per response. The submit path still writes one only for the write that made the
--     revision, so the index firing still means that invariant broke.
--   * NO range CHECKs on the integer columns: CodeGen turns a non-value-list CHECK into an
--     LLM-generated validator (see V202612021200's header). The engine is the only writer.
--
-- PostgreSQL: no twin. `migrations-pg/` is a converted mirror that stops at v0.8.x (its README).
-- =============================================================================================

ALTER TABLE __mj_BizAppsForms."FormResponse"
 ADD COLUMN IF NOT EXISTS "SubmissionRevision" INTEGER NOT NULL CONSTRAINT "DF_FormResponse_SubmissionRevision" DEFAULT 1,
 ADD COLUMN IF NOT EXISTS "EditOpenRevision" INTEGER NULL;

ALTER TABLE __mj_BizAppsForms."FormAutomationEvent"
 ADD COLUMN IF NOT EXISTS "SubmissionRevision" INTEGER NOT NULL CONSTRAINT "DF_FormAutomationEvent_SubmissionRevision" DEFAULT 1;

DROP INDEX IF EXISTS __mj_BizAppsForms."UQ_FormAutomationEvent_Final";

CREATE UNIQUE INDEX IF NOT EXISTS "UQ_FormAutomationEvent_Final"
    ON __mj_BizAppsForms."FormAutomationEvent" ("FormResponseID", "SubmissionRevision") NULLS NOT DISTINCT
    WHERE "Trigger" = 'OnComplete';

DO $$
DECLARE
    v_EventEntityID UUID;
BEGIN
    SELECT "ID" INTO v_EventEntityID
    FROM ${mjSchema}."Entity"
    WHERE "BaseTable" = 'FormAutomationEvent' AND LOWER("SchemaName") = LOWER('__mj_BizAppsForms')
    LIMIT 1;
    IF v_EventEntityID IS NULL THEN
        RAISE EXCEPTION 'V202612021200: no Entity row for FormAutomationEvent in this schema.';
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM ${mjSchema}."EntityField"
        WHERE "ID" = 'c600b0b0-1e32-48e0-9206-d9e0554293ec'
           OR ("EntityID" = v_EventEntityID AND "Name" = 'SubmissionRevision')
    ) THEN
        INSERT INTO ${mjSchema}."EntityField" (
            "ID", "EntityID", "Sequence", "Name", "DisplayName", "Description",
            "Type", "Length", "Precision", "Scale", "AllowsNull", "DefaultValue",
            "AutoIncrement", "AllowUpdateAPI", "IsVirtual", "IsComputed",
            "RelatedEntityID", "RelatedEntityFieldName", "IsNameField",
            "IncludeInUserSearchAPI", "IncludeRelatedEntityNameFieldInBaseView",
            "DefaultInView", "IsPrimaryKey", "IsUnique", "RelatedEntityDisplayType",
            "__mj_CreatedAt", "__mj_UpdatedAt"
        ) VALUES (
            'c600b0b0-1e32-48e0-9206-d9e0554293ec',
            v_EventEntityID,
            (SELECT COALESCE(MAX("Sequence"), 0) + 1 FROM ${mjSchema}."EntityField" WHERE "EntityID" = v_EventEntityID),
            'SubmissionRevision',
            'Submission Revision',
            'The response revision whose completion this event announces; an OnComplete event behind the response''s current revision settles as stale without running',
            'int', 4, 10, 0, FALSE, '(1)',
            FALSE, TRUE, FALSE, FALSE,
            NULL, NULL, FALSE,
            FALSE, FALSE,
            FALSE, FALSE, FALSE, 'Search',
            NOW(), NOW()
        );
    END IF;
END $$;

CREATE INDEX IF NOT EXISTS "IDX_AUTO_MJ_FKEY_FormAutomationEvent_FormResponseID" ON __mj_BizAppsForms."FormAutomationEvent" ("FormResponseID");

CREATE INDEX IF NOT EXISTS "IDX_AUTO_MJ_FKEY_FormResponse_FormID" ON __mj_BizAppsForms."FormResponse" ("FormID");

CREATE INDEX IF NOT EXISTS "IDX_AUTO_MJ_FKEY_FormResponse_FormVersionID" ON __mj_BizAppsForms."FormResponse" ("FormVersionID");

CREATE INDEX IF NOT EXISTS "IDX_AUTO_MJ_FKEY_FormResponse_RespondentPersonID" ON __mj_BizAppsForms."FormResponse" ("RespondentPersonID");

CREATE INDEX IF NOT EXISTS "IDX_AUTO_MJ_FKEY_FormResponse_FormDistributionID" ON __mj_BizAppsForms."FormResponse" ("FormDistributionID");

-- =============================================================================================
-- PART 6 of 6: Recipient Claim Lease And Filter
-- =============================================================================================

-- =============================================================================================
-- MJ Forms v1.1.x — recipient invite claim lease and server-side recipientIds filter
-- =============================================================================================
-- WHY.
--   1. F-027 (concurrent SendInvitations double-mint): `V202612021200`'s `spClaimRecipientsForSend`
--      re-claimed any row with `Status = 'Invited' AND (InviteToken IS NULL OR LastSendError IS NOT NULL)`
--      with no lease. That is the exact state a claim leaves a Pending row in until the caller mints
--      and saves the personal invite outside the claim, so two overlapping `SendInvitations` calls
--      both claimed, minted, and emailed the same recipient — leaving the losing invite live and
--      unrecorded.
--   2. F-032 (recipientIds filter applied after claim): `sendDistributionInvitations` claimed every
--      due recipient on the distribution and only filtered `recipientIds` afterwards, leaving
--      unrequested recipients stamped `Status = 'Invited'` with no token.
--
-- WHAT.
--   * Adds `FormDistributionRecipient.InviteClaimedAt TIMESTAMPTZ NULL` to record when the
--     latest invite send claimed a row.
--   * Replaces `spClaimRecipientsForSend` via `CREATE OR ALTER` with two new optional parameters:
--       - `@LeaseSeconds INT = 600` (10 minutes): the invite branch stamps `InviteClaimedAt = @Now`
--         on claim and only re-claims an `Invited` row with `InviteToken IS NULL` or
--         `LastSendError IS NOT NULL` once `InviteClaimedAt IS NULL` or older than `@LeaseSeconds`;
--         an Invited row whose claim was never released (the send never settled) is re-claimed
--         after the lease too, and its send reuses the recorded InviteToken.
--       - `@RecipientIDs TEXT = NULL`: optional JSON array of recipient GUIDs parsed via
--         `OPENJSON` so the claim only touches the requested subset when supplied.
--     It returns each claimed row's `ID`, its claim stamp `ClaimedAt` (the `@Now` it wrote into
--     `InviteClaimedAt` or `LastReminderAt`) and the row's pre-claim `LastReminderAt` / `ReminderCount`
--     (`PreviousLastReminderAt`, `PreviousReminderCount`), so each row's send can prove it still owns
--     the claim and a reminder that was not delivered can give its slot back.
--   * Adds `spFormDistributionRecipientLockRow(@ID)`: `UPDLOCK, ROWLOCK, HOLDLOCK` on one recipient
--     row, held to the end of the caller's transaction (as `spFormResponseLockRow` does for a
--     response). Each claimed row's send, a revoke and a reissue take it before reading the row, so a
--     revoke cannot interleave with a mint and a claim takeover is seen before anything is sent.
--
-- Static SQL with no dynamic SQL, preserving ownership chaining for EXECUTE-only logins (#338).
-- PostgreSQL: no twin (`migrations-pg/` stops at v0.8.x).
-- =============================================================================================

ALTER TABLE __mj_BizAppsForms."FormDistributionRecipient"
 ADD COLUMN IF NOT EXISTS "InviteClaimedAt" TIMESTAMPTZ NULL;


-- ===================== Views =====================

DO $do$
DECLARE
  v_target_schema CONSTANT TEXT := '__mj_bizappsforms';
  v_target_name CONSTANT TEXT := 'vwFormDistributionRecipients';
  vsql CONSTANT TEXT := $vsql$CREATE OR REPLACE VIEW __mj_BizAppsForms."vwFormDistributionRecipients"
AS SELECT
    f.*,
    "mjBizAppsFormsFormDistribution_FormDistributionID"."Name" AS "FormDistribution",
    "mjBizAppsCommonPerson_PersonID"."DisplayName" AS "Person"
FROM
    __mj_BizAppsForms."FormDistributionRecipient" AS f
LEFT OUTER JOIN
    __mj_BizAppsForms."FormDistribution" AS "mjBizAppsFormsFormDistribution_FormDistributionID"
  ON
    f."FormDistributionID" = "mjBizAppsFormsFormDistribution_FormDistributionID"."ID"
LEFT OUTER JOIN
    __mj_BizAppsCommon."Person" AS "mjBizAppsCommonPerson_PersonID"
  ON
    f."PersonID" = "mjBizAppsCommonPerson_PersonID"."ID"$vsql$;
  v_target_oid OID;
  v_dep RECORD;
  v_captured JSONB[] := ARRAY[]::JSONB[];
  v_n INTEGER;
BEGIN
  EXECUTE vsql;
EXCEPTION WHEN invalid_table_definition THEN
  -- Column list changed; need CASCADE. Preserve dependent views first.
  SELECT c.oid INTO v_target_oid
  FROM pg_class c JOIN pg_namespace n ON c.relnamespace = n.oid
  WHERE n.nspname = v_target_schema AND c.relname = v_target_name AND c.relkind = 'v';
  IF v_target_oid IS NOT NULL THEN
    FOR v_dep IN
      WITH RECURSIVE deps AS (
        SELECT c.oid, c.relname AS name, n.nspname AS schema, 1 AS depth
        FROM pg_rewrite r
        JOIN pg_depend d ON d.objid = r.oid
        JOIN pg_class c ON c.oid = r.ev_class
        JOIN pg_namespace n ON c.relnamespace = n.oid
        WHERE d.refobjid = v_target_oid AND d.deptype = 'n'
          AND c.oid <> v_target_oid AND c.relkind = 'v'
        UNION
        SELECT c.oid, c.relname, n.nspname, p.depth + 1
        FROM deps p
        JOIN pg_rewrite r ON TRUE
        JOIN pg_depend d ON d.objid = r.oid AND d.refobjid = p.oid
        JOIN pg_class c ON c.oid = r.ev_class
        JOIN pg_namespace n ON c.relnamespace = n.oid
        WHERE c.relkind = 'v' AND c.oid <> p.oid
      )
      SELECT oid, name, schema, MAX(depth) AS max_depth,
             pg_catalog.pg_get_viewdef(oid, true) AS viewdef
      FROM deps GROUP BY oid, name, schema
      ORDER BY MAX(depth) ASC
    LOOP
      v_captured := v_captured || jsonb_build_object(
        'schema', v_dep.schema, 'name', v_dep.name, 'def', v_dep.viewdef);
    END LOOP;
  END IF;
  EXECUTE format('DROP VIEW IF EXISTS %I.%I CASCADE', v_target_schema, v_target_name);
  EXECUTE vsql;
  IF v_captured IS NOT NULL AND array_length(v_captured, 1) > 0 THEN
    FOR v_n IN 1..array_length(v_captured, 1) LOOP
      BEGIN
        EXECUTE format('CREATE VIEW %I.%I AS %s',
          v_captured[v_n]->>'schema', v_captured[v_n]->>'name', v_captured[v_n]->>'def');
      EXCEPTION WHEN others THEN
        RAISE WARNING 'Could not restore dependent view %.%: %',
          v_captured[v_n]->>'schema', v_captured[v_n]->>'name', SQLERRM;
      END;
    END LOOP;
  END IF;
END;
$do$;

DO $do$
DECLARE
  v_target_schema CONSTANT TEXT := '__mj_bizappsforms';
  v_target_name CONSTANT TEXT := 'vwFormDistributions';
  vsql CONSTANT TEXT := $vsql$CREATE OR REPLACE VIEW __mj_BizAppsForms."vwFormDistributions"
AS SELECT
    f.*,
    "mjBizAppsFormsForm_FormID"."Name" AS "Form"
FROM
    __mj_BizAppsForms."FormDistribution" AS f
LEFT OUTER JOIN
    __mj_BizAppsForms."Form" AS "mjBizAppsFormsForm_FormID"
  ON
    f."FormID" = "mjBizAppsFormsForm_FormID"."ID"$vsql$;
  v_target_oid OID;
  v_dep RECORD;
  v_captured JSONB[] := ARRAY[]::JSONB[];
  v_n INTEGER;
BEGIN
  EXECUTE vsql;
EXCEPTION WHEN invalid_table_definition THEN
  -- Column list changed; need CASCADE. Preserve dependent views first.
  SELECT c.oid INTO v_target_oid
  FROM pg_class c JOIN pg_namespace n ON c.relnamespace = n.oid
  WHERE n.nspname = v_target_schema AND c.relname = v_target_name AND c.relkind = 'v';
  IF v_target_oid IS NOT NULL THEN
    FOR v_dep IN
      WITH RECURSIVE deps AS (
        SELECT c.oid, c.relname AS name, n.nspname AS schema, 1 AS depth
        FROM pg_rewrite r
        JOIN pg_depend d ON d.objid = r.oid
        JOIN pg_class c ON c.oid = r.ev_class
        JOIN pg_namespace n ON c.relnamespace = n.oid
        WHERE d.refobjid = v_target_oid AND d.deptype = 'n'
          AND c.oid <> v_target_oid AND c.relkind = 'v'
        UNION
        SELECT c.oid, c.relname, n.nspname, p.depth + 1
        FROM deps p
        JOIN pg_rewrite r ON TRUE
        JOIN pg_depend d ON d.objid = r.oid AND d.refobjid = p.oid
        JOIN pg_class c ON c.oid = r.ev_class
        JOIN pg_namespace n ON c.relnamespace = n.oid
        WHERE c.relkind = 'v' AND c.oid <> p.oid
      )
      SELECT oid, name, schema, MAX(depth) AS max_depth,
             pg_catalog.pg_get_viewdef(oid, true) AS viewdef
      FROM deps GROUP BY oid, name, schema
      ORDER BY MAX(depth) ASC
    LOOP
      v_captured := v_captured || jsonb_build_object(
        'schema', v_dep.schema, 'name', v_dep.name, 'def', v_dep.viewdef);
    END LOOP;
  END IF;
  EXECUTE format('DROP VIEW IF EXISTS %I.%I CASCADE', v_target_schema, v_target_name);
  EXECUTE vsql;
  IF v_captured IS NOT NULL AND array_length(v_captured, 1) > 0 THEN
    FOR v_n IN 1..array_length(v_captured, 1) LOOP
      BEGIN
        EXECUTE format('CREATE VIEW %I.%I AS %s',
          v_captured[v_n]->>'schema', v_captured[v_n]->>'name', v_captured[v_n]->>'def');
      EXCEPTION WHEN others THEN
        RAISE WARNING 'Could not restore dependent view %.%: %',
          v_captured[v_n]->>'schema', v_captured[v_n]->>'name', SQLERRM;
      END;
    END LOOP;
  END IF;
END;
$do$;

DO $do$
DECLARE
  v_target_schema CONSTANT TEXT := '__mj_bizappsforms';
  v_target_name CONSTANT TEXT := 'vwFormAutomationEvents';
  vsql CONSTANT TEXT := $vsql$CREATE OR REPLACE VIEW __mj_BizAppsForms."vwFormAutomationEvents"
AS SELECT
    f.*
FROM
    __mj_BizAppsForms."FormAutomationEvent" AS f$vsql$;
  v_target_oid OID;
  v_dep RECORD;
  v_captured JSONB[] := ARRAY[]::JSONB[];
  v_n INTEGER;
BEGIN
  EXECUTE vsql;
EXCEPTION WHEN invalid_table_definition THEN
  -- Column list changed; need CASCADE. Preserve dependent views first.
  SELECT c.oid INTO v_target_oid
  FROM pg_class c JOIN pg_namespace n ON c.relnamespace = n.oid
  WHERE n.nspname = v_target_schema AND c.relname = v_target_name AND c.relkind = 'v';
  IF v_target_oid IS NOT NULL THEN
    FOR v_dep IN
      WITH RECURSIVE deps AS (
        SELECT c.oid, c.relname AS name, n.nspname AS schema, 1 AS depth
        FROM pg_rewrite r
        JOIN pg_depend d ON d.objid = r.oid
        JOIN pg_class c ON c.oid = r.ev_class
        JOIN pg_namespace n ON c.relnamespace = n.oid
        WHERE d.refobjid = v_target_oid AND d.deptype = 'n'
          AND c.oid <> v_target_oid AND c.relkind = 'v'
        UNION
        SELECT c.oid, c.relname, n.nspname, p.depth + 1
        FROM deps p
        JOIN pg_rewrite r ON TRUE
        JOIN pg_depend d ON d.objid = r.oid AND d.refobjid = p.oid
        JOIN pg_class c ON c.oid = r.ev_class
        JOIN pg_namespace n ON c.relnamespace = n.oid
        WHERE c.relkind = 'v' AND c.oid <> p.oid
      )
      SELECT oid, name, schema, MAX(depth) AS max_depth,
             pg_catalog.pg_get_viewdef(oid, true) AS viewdef
      FROM deps GROUP BY oid, name, schema
      ORDER BY MAX(depth) ASC
    LOOP
      v_captured := v_captured || jsonb_build_object(
        'schema', v_dep.schema, 'name', v_dep.name, 'def', v_dep.viewdef);
    END LOOP;
  END IF;
  EXECUTE format('DROP VIEW IF EXISTS %I.%I CASCADE', v_target_schema, v_target_name);
  EXECUTE vsql;
  IF v_captured IS NOT NULL AND array_length(v_captured, 1) > 0 THEN
    FOR v_n IN 1..array_length(v_captured, 1) LOOP
      BEGIN
        EXECUTE format('CREATE VIEW %I.%I AS %s',
          v_captured[v_n]->>'schema', v_captured[v_n]->>'name', v_captured[v_n]->>'def');
      EXCEPTION WHEN others THEN
        RAISE WARNING 'Could not restore dependent view %.%: %',
          v_captured[v_n]->>'schema', v_captured[v_n]->>'name', SQLERRM;
      END;
    END LOOP;
  END IF;
END;
$do$;

DO $do$
DECLARE
  v_target_schema CONSTANT TEXT := '__mj_bizappsforms';
  v_target_name CONSTANT TEXT := 'vwFormResponses';
  vsql CONSTANT TEXT := $vsql$CREATE OR REPLACE VIEW __mj_BizAppsForms."vwFormResponses"
AS SELECT
    f.*,
    "mjBizAppsFormsForm_FormID"."Name" AS "Form",
    "mjBizAppsCommonPerson_RespondentPersonID"."DisplayName" AS "RespondentPerson",
    "mjBizAppsFormsFormDistribution_FormDistributionID"."Name" AS "FormDistribution"
FROM
    __mj_BizAppsForms."FormResponse" AS f
LEFT OUTER JOIN
    __mj_BizAppsForms."Form" AS "mjBizAppsFormsForm_FormID"
  ON
    f."FormID" = "mjBizAppsFormsForm_FormID"."ID"
LEFT OUTER JOIN
    ${mjSchema}_BizAppsCommon."Person" AS "mjBizAppsCommonPerson_RespondentPersonID"
  ON
    f."RespondentPersonID" = "mjBizAppsCommonPerson_RespondentPersonID"."ID"
LEFT OUTER JOIN
    __mj_BizAppsForms."FormDistribution" AS "mjBizAppsFormsFormDistribution_FormDistributionID"
  ON
    f."FormDistributionID" = "mjBizAppsFormsFormDistribution_FormDistributionID"."ID"$vsql$;
  v_target_oid OID;
  v_dep RECORD;
  v_captured JSONB[] := ARRAY[]::JSONB[];
  v_n INTEGER;
BEGIN
  EXECUTE vsql;
EXCEPTION WHEN invalid_table_definition THEN
  -- Column list changed; need CASCADE. Preserve dependent views first.
  SELECT c.oid INTO v_target_oid
  FROM pg_class c JOIN pg_namespace n ON c.relnamespace = n.oid
  WHERE n.nspname = v_target_schema AND c.relname = v_target_name AND c.relkind = 'v';
  IF v_target_oid IS NOT NULL THEN
    FOR v_dep IN
      WITH RECURSIVE deps AS (
        SELECT c.oid, c.relname AS name, n.nspname AS schema, 1 AS depth
        FROM pg_rewrite r
        JOIN pg_depend d ON d.objid = r.oid
        JOIN pg_class c ON c.oid = r.ev_class
        JOIN pg_namespace n ON c.relnamespace = n.oid
        WHERE d.refobjid = v_target_oid AND d.deptype = 'n'
          AND c.oid <> v_target_oid AND c.relkind = 'v'
        UNION
        SELECT c.oid, c.relname, n.nspname, p.depth + 1
        FROM deps p
        JOIN pg_rewrite r ON TRUE
        JOIN pg_depend d ON d.objid = r.oid AND d.refobjid = p.oid
        JOIN pg_class c ON c.oid = r.ev_class
        JOIN pg_namespace n ON c.relnamespace = n.oid
        WHERE c.relkind = 'v' AND c.oid <> p.oid
      )
      SELECT oid, name, schema, MAX(depth) AS max_depth,
             pg_catalog.pg_get_viewdef(oid, true) AS viewdef
      FROM deps GROUP BY oid, name, schema
      ORDER BY MAX(depth) ASC
    LOOP
      v_captured := v_captured || jsonb_build_object(
        'schema', v_dep.schema, 'name', v_dep.name, 'def', v_dep.viewdef);
    END LOOP;
  END IF;
  EXECUTE format('DROP VIEW IF EXISTS %I.%I CASCADE', v_target_schema, v_target_name);
  EXECUTE vsql;
  IF v_captured IS NOT NULL AND array_length(v_captured, 1) > 0 THEN
    FOR v_n IN 1..array_length(v_captured, 1) LOOP
      BEGIN
        EXECUTE format('CREATE VIEW %I.%I AS %s',
          v_captured[v_n]->>'schema', v_captured[v_n]->>'name', v_captured[v_n]->>'def');
      EXCEPTION WHEN others THEN
        RAISE WARNING 'Could not restore dependent view %.%: %',
          v_captured[v_n]->>'schema', v_captured[v_n]->>'name', SQLERRM;
      END;
    END LOOP;
  END IF;
END;
$do$;

DO $do$
DECLARE
  v_target_schema CONSTANT TEXT := '__mj_bizappsforms';
  v_target_name CONSTANT TEXT := 'vwFormDistributionRecipients';
  vsql CONSTANT TEXT := $vsql$CREATE OR REPLACE VIEW __mj_BizAppsForms."vwFormDistributionRecipients"
AS SELECT
    f.*,
    "mjBizAppsFormsFormDistribution_FormDistributionID"."Name" AS "FormDistribution",
    "mjBizAppsCommonPerson_PersonID"."DisplayName" AS "Person"
FROM
    __mj_BizAppsForms."FormDistributionRecipient" AS f
LEFT OUTER JOIN
    __mj_BizAppsForms."FormDistribution" AS "mjBizAppsFormsFormDistribution_FormDistributionID"
  ON
    f."FormDistributionID" = "mjBizAppsFormsFormDistribution_FormDistributionID"."ID"
LEFT OUTER JOIN
    __mj_BizAppsCommon."Person" AS "mjBizAppsCommonPerson_PersonID"
  ON
    f."PersonID" = "mjBizAppsCommonPerson_PersonID"."ID"$vsql$;
  v_target_oid OID;
  v_dep RECORD;
  v_captured JSONB[] := ARRAY[]::JSONB[];
  v_n INTEGER;
BEGIN
  EXECUTE vsql;
EXCEPTION WHEN invalid_table_definition THEN
  -- Column list changed; need CASCADE. Preserve dependent views first.
  SELECT c.oid INTO v_target_oid
  FROM pg_class c JOIN pg_namespace n ON c.relnamespace = n.oid
  WHERE n.nspname = v_target_schema AND c.relname = v_target_name AND c.relkind = 'v';
  IF v_target_oid IS NOT NULL THEN
    FOR v_dep IN
      WITH RECURSIVE deps AS (
        SELECT c.oid, c.relname AS name, n.nspname AS schema, 1 AS depth
        FROM pg_rewrite r
        JOIN pg_depend d ON d.objid = r.oid
        JOIN pg_class c ON c.oid = r.ev_class
        JOIN pg_namespace n ON c.relnamespace = n.oid
        WHERE d.refobjid = v_target_oid AND d.deptype = 'n'
          AND c.oid <> v_target_oid AND c.relkind = 'v'
        UNION
        SELECT c.oid, c.relname, n.nspname, p.depth + 1
        FROM deps p
        JOIN pg_rewrite r ON TRUE
        JOIN pg_depend d ON d.objid = r.oid AND d.refobjid = p.oid
        JOIN pg_class c ON c.oid = r.ev_class
        JOIN pg_namespace n ON c.relnamespace = n.oid
        WHERE c.relkind = 'v' AND c.oid <> p.oid
      )
      SELECT oid, name, schema, MAX(depth) AS max_depth,
             pg_catalog.pg_get_viewdef(oid, true) AS viewdef
      FROM deps GROUP BY oid, name, schema
      ORDER BY MAX(depth) ASC
    LOOP
      v_captured := v_captured || jsonb_build_object(
        'schema', v_dep.schema, 'name', v_dep.name, 'def', v_dep.viewdef);
    END LOOP;
  END IF;
  EXECUTE format('DROP VIEW IF EXISTS %I.%I CASCADE', v_target_schema, v_target_name);
  EXECUTE vsql;
  IF v_captured IS NOT NULL AND array_length(v_captured, 1) > 0 THEN
    FOR v_n IN 1..array_length(v_captured, 1) LOOP
      BEGIN
        EXECUTE format('CREATE VIEW %I.%I AS %s',
          v_captured[v_n]->>'schema', v_captured[v_n]->>'name', v_captured[v_n]->>'def');
      EXCEPTION WHEN others THEN
        RAISE WARNING 'Could not restore dependent view %.%: %',
          v_captured[v_n]->>'schema', v_captured[v_n]->>'name', SQLERRM;
      END;
    END LOOP;
  END IF;
END;
$do$;


-- ===================== Stored Procedures (sp*) =====================

CREATE OR REPLACE FUNCTION __mj_BizAppsForms."spFormDistributionSyncRecipientInviteExpiry"(
    IN p_DistributionID UUID,
    IN p_ExpiresAt TIMESTAMPTZ DEFAULT NULL
)
RETURNS TABLE ("AffectedRows" INTEGER) AS
$$
DECLARE
    v_Target TIMESTAMPTZ := COALESCE(p_ExpiresAt, '9999-12-31T00:00:00+00:00'::TIMESTAMPTZ);
    v_Count INTEGER;
BEGIN
    UPDATE ${mjSchema}."MagicLinkInvite" AS i
    SET "ExpiresAt" = v_Target,
        "__mj_UpdatedAt" = NOW()
    FROM __mj_BizAppsForms."FormDistributionRecipient" AS r
    WHERE i."ResourceID" = r."ID"::TEXT
      AND r."FormDistributionID" = p_DistributionID
      AND i."Status" = 'Active'
      AND i."ExpiresAt" <> v_Target;
    GET DIAGNOSTICS v_Count = ROW_COUNT;
    RETURN QUERY SELECT v_Count AS "AffectedRows";
END;
$$ LANGUAGE plpgsql;

DO $$ DECLARE r record;
BEGIN
  FOR r IN SELECT oid::regprocedure AS sig FROM pg_proc
           WHERE proname = 'spCreateFormDistributionRecipient'
             AND pronamespace = '__mj_bizappsforms'::regnamespace
  LOOP EXECUTE 'DROP FUNCTION IF EXISTS ' || r.sig || ' CASCADE';
  END LOOP;
END $$;
CREATE OR REPLACE FUNCTION __mj_BizAppsForms."spCreateFormDistributionRecipient"(
    IN p_ID UUID DEFAULT NULL,
    IN p_FormDistributionID UUID DEFAULT NULL,
    IN p_PersonID_Clear BOOLEAN DEFAULT FALSE,
    IN p_PersonID UUID DEFAULT NULL,
    IN p_Email VARCHAR(320) DEFAULT NULL,
    IN p_Name_Clear BOOLEAN DEFAULT FALSE,
    IN p_Name VARCHAR(300) DEFAULT NULL,
    IN p_ExternalKey_Clear BOOLEAN DEFAULT FALSE,
    IN p_ExternalKey VARCHAR(200) DEFAULT NULL,
    IN p_Status VARCHAR(20) DEFAULT NULL,
    IN p_MagicLinkInviteID_Clear BOOLEAN DEFAULT FALSE,
    IN p_MagicLinkInviteID UUID DEFAULT NULL,
    IN p_InviteToken_Clear BOOLEAN DEFAULT FALSE,
    IN p_InviteToken VARCHAR(200) DEFAULT NULL,
    IN p_FormResponseID_Clear BOOLEAN DEFAULT FALSE,
    IN p_FormResponseID UUID DEFAULT NULL,
    IN p_InvitedAt_Clear BOOLEAN DEFAULT FALSE,
    IN p_InvitedAt TIMESTAMPTZ DEFAULT NULL,
    IN p_OpenedAt_Clear BOOLEAN DEFAULT FALSE,
    IN p_OpenedAt TIMESTAMPTZ DEFAULT NULL,
    IN p_StartedAt_Clear BOOLEAN DEFAULT FALSE,
    IN p_StartedAt TIMESTAMPTZ DEFAULT NULL,
    IN p_SubmittedAt_Clear BOOLEAN DEFAULT FALSE,
    IN p_SubmittedAt TIMESTAMPTZ DEFAULT NULL,
    IN p_LastReminderAt_Clear BOOLEAN DEFAULT FALSE,
    IN p_LastReminderAt TIMESTAMPTZ DEFAULT NULL,
    IN p_ReminderCount INTEGER DEFAULT NULL,
    IN p_LastSendError_Clear BOOLEAN DEFAULT FALSE,
    IN p_LastSendError TEXT DEFAULT NULL
)
RETURNS SETOF __mj_BizAppsForms."vwFormDistributionRecipients" AS
$$
BEGIN
IF p_ID IS NOT NULL THEN
        -- User provided a value, use it
        INSERT INTO __mj_BizAppsForms."FormDistributionRecipient"
            (
                "ID",
                "FormDistributionID",
                "PersonID",
                "Email",
                "Name",
                "ExternalKey",
                "Status",
                "MagicLinkInviteID",
                "InviteToken",
                "FormResponseID",
                "InvitedAt",
                "OpenedAt",
                "StartedAt",
                "SubmittedAt",
                "LastReminderAt",
                "ReminderCount",
                "LastSendError"
            )
        VALUES
            (
                p_ID,
                p_FormDistributionID,
                CASE WHEN p_PersonID_Clear = TRUE THEN NULL ELSE COALESCE(p_PersonID, NULL) END,
                p_Email,
                CASE WHEN p_Name_Clear = TRUE THEN NULL ELSE COALESCE(p_Name, NULL) END,
                CASE WHEN p_ExternalKey_Clear = TRUE THEN NULL ELSE COALESCE(p_ExternalKey, NULL) END,
                COALESCE(p_Status, 'Pending'),
                CASE WHEN p_MagicLinkInviteID_Clear = TRUE THEN NULL ELSE COALESCE(p_MagicLinkInviteID, NULL) END,
                CASE WHEN p_InviteToken_Clear = TRUE THEN NULL ELSE COALESCE(p_InviteToken, NULL) END,
                CASE WHEN p_FormResponseID_Clear = TRUE THEN NULL ELSE COALESCE(p_FormResponseID, NULL) END,
                CASE WHEN p_InvitedAt_Clear = TRUE THEN NULL ELSE COALESCE(p_InvitedAt, NULL) END,
                CASE WHEN p_OpenedAt_Clear = TRUE THEN NULL ELSE COALESCE(p_OpenedAt, NULL) END,
                CASE WHEN p_StartedAt_Clear = TRUE THEN NULL ELSE COALESCE(p_StartedAt, NULL) END,
                CASE WHEN p_SubmittedAt_Clear = TRUE THEN NULL ELSE COALESCE(p_SubmittedAt, NULL) END,
                CASE WHEN p_LastReminderAt_Clear = TRUE THEN NULL ELSE COALESCE(p_LastReminderAt, NULL) END,
                COALESCE(p_ReminderCount, 0),
                CASE WHEN p_LastSendError_Clear = TRUE THEN NULL ELSE COALESCE(p_LastSendError, NULL) END
            );
    ELSE
        -- No value provided, let database use its default (e.g., gen_random_uuid())
        INSERT INTO __mj_BizAppsForms."FormDistributionRecipient"
            (
                "FormDistributionID",
                "PersonID",
                "Email",
                "Name",
                "ExternalKey",
                "Status",
                "MagicLinkInviteID",
                "InviteToken",
                "FormResponseID",
                "InvitedAt",
                "OpenedAt",
                "StartedAt",
                "SubmittedAt",
                "LastReminderAt",
                "ReminderCount",
                "LastSendError"
            )
        VALUES
            (
                p_FormDistributionID,
                CASE WHEN p_PersonID_Clear = TRUE THEN NULL ELSE COALESCE(p_PersonID, NULL) END,
                p_Email,
                CASE WHEN p_Name_Clear = TRUE THEN NULL ELSE COALESCE(p_Name, NULL) END,
                CASE WHEN p_ExternalKey_Clear = TRUE THEN NULL ELSE COALESCE(p_ExternalKey, NULL) END,
                COALESCE(p_Status, 'Pending'),
                CASE WHEN p_MagicLinkInviteID_Clear = TRUE THEN NULL ELSE COALESCE(p_MagicLinkInviteID, NULL) END,
                CASE WHEN p_InviteToken_Clear = TRUE THEN NULL ELSE COALESCE(p_InviteToken, NULL) END,
                CASE WHEN p_FormResponseID_Clear = TRUE THEN NULL ELSE COALESCE(p_FormResponseID, NULL) END,
                CASE WHEN p_InvitedAt_Clear = TRUE THEN NULL ELSE COALESCE(p_InvitedAt, NULL) END,
                CASE WHEN p_OpenedAt_Clear = TRUE THEN NULL ELSE COALESCE(p_OpenedAt, NULL) END,
                CASE WHEN p_StartedAt_Clear = TRUE THEN NULL ELSE COALESCE(p_StartedAt, NULL) END,
                CASE WHEN p_SubmittedAt_Clear = TRUE THEN NULL ELSE COALESCE(p_SubmittedAt, NULL) END,
                CASE WHEN p_LastReminderAt_Clear = TRUE THEN NULL ELSE COALESCE(p_LastReminderAt, NULL) END,
                COALESCE(p_ReminderCount, 0),
                CASE WHEN p_LastSendError_Clear = TRUE THEN NULL ELSE COALESCE(p_LastSendError, NULL) END
            );
    END IF;
    -- return the new record from the base view, which might have some calculated fields
    RETURN QUERY SELECT * FROM __mj_BizAppsForms."vwFormDistributionRecipients" WHERE "ID" = p_ID;
END;
$$ LANGUAGE plpgsql;

DO $$ DECLARE r record;
BEGIN
  FOR r IN SELECT oid::regprocedure AS sig FROM pg_proc
           WHERE proname = 'spUpdateFormDistributionRecipient'
             AND pronamespace = '__mj_bizappsforms'::regnamespace
  LOOP EXECUTE 'DROP FUNCTION IF EXISTS ' || r.sig || ' CASCADE';
  END LOOP;
END $$;
CREATE OR REPLACE FUNCTION __mj_BizAppsForms."spUpdateFormDistributionRecipient"(
    IN p_ID UUID,
    IN p_FormDistributionID UUID DEFAULT NULL,
    IN p_PersonID_Clear BOOLEAN DEFAULT FALSE,
    IN p_PersonID UUID DEFAULT NULL,
    IN p_Email VARCHAR(320) DEFAULT NULL,
    IN p_Name_Clear BOOLEAN DEFAULT FALSE,
    IN p_Name VARCHAR(300) DEFAULT NULL,
    IN p_ExternalKey_Clear BOOLEAN DEFAULT FALSE,
    IN p_ExternalKey VARCHAR(200) DEFAULT NULL,
    IN p_Status VARCHAR(20) DEFAULT NULL,
    IN p_MagicLinkInviteID_Clear BOOLEAN DEFAULT FALSE,
    IN p_MagicLinkInviteID UUID DEFAULT NULL,
    IN p_InviteToken_Clear BOOLEAN DEFAULT FALSE,
    IN p_InviteToken VARCHAR(200) DEFAULT NULL,
    IN p_FormResponseID_Clear BOOLEAN DEFAULT FALSE,
    IN p_FormResponseID UUID DEFAULT NULL,
    IN p_InvitedAt_Clear BOOLEAN DEFAULT FALSE,
    IN p_InvitedAt TIMESTAMPTZ DEFAULT NULL,
    IN p_OpenedAt_Clear BOOLEAN DEFAULT FALSE,
    IN p_OpenedAt TIMESTAMPTZ DEFAULT NULL,
    IN p_StartedAt_Clear BOOLEAN DEFAULT FALSE,
    IN p_StartedAt TIMESTAMPTZ DEFAULT NULL,
    IN p_SubmittedAt_Clear BOOLEAN DEFAULT FALSE,
    IN p_SubmittedAt TIMESTAMPTZ DEFAULT NULL,
    IN p_LastReminderAt_Clear BOOLEAN DEFAULT FALSE,
    IN p_LastReminderAt TIMESTAMPTZ DEFAULT NULL,
    IN p_ReminderCount INTEGER DEFAULT NULL,
    IN p_LastSendError_Clear BOOLEAN DEFAULT FALSE,
    IN p_LastSendError TEXT DEFAULT NULL
)
RETURNS SETOF __mj_BizAppsForms."vwFormDistributionRecipients" AS
$$
DECLARE
    _v_row_count INTEGER;
BEGIN
UPDATE
        __mj_BizAppsForms."FormDistributionRecipient"
    SET
        "FormDistributionID" = COALESCE(p_FormDistributionID, "FormDistributionID"),
        "PersonID" = CASE WHEN p_PersonID_Clear = TRUE THEN NULL ELSE COALESCE(p_PersonID, "PersonID") END,
        "Email" = COALESCE(p_Email, "Email"),
        "Name" = CASE WHEN p_Name_Clear = TRUE THEN NULL ELSE COALESCE(p_Name, "Name") END,
        "ExternalKey" = CASE WHEN p_ExternalKey_Clear = TRUE THEN NULL ELSE COALESCE(p_ExternalKey, "ExternalKey") END,
        "Status" = COALESCE(p_Status, "Status"),
        "MagicLinkInviteID" = CASE WHEN p_MagicLinkInviteID_Clear = TRUE THEN NULL ELSE COALESCE(p_MagicLinkInviteID, "MagicLinkInviteID") END,
        "InviteToken" = CASE WHEN p_InviteToken_Clear = TRUE THEN NULL ELSE COALESCE(p_InviteToken, "InviteToken") END,
        "FormResponseID" = CASE WHEN p_FormResponseID_Clear = TRUE THEN NULL ELSE COALESCE(p_FormResponseID, "FormResponseID") END,
        "InvitedAt" = CASE WHEN p_InvitedAt_Clear = TRUE THEN NULL ELSE COALESCE(p_InvitedAt, "InvitedAt") END,
        "OpenedAt" = CASE WHEN p_OpenedAt_Clear = TRUE THEN NULL ELSE COALESCE(p_OpenedAt, "OpenedAt") END,
        "StartedAt" = CASE WHEN p_StartedAt_Clear = TRUE THEN NULL ELSE COALESCE(p_StartedAt, "StartedAt") END,
        "SubmittedAt" = CASE WHEN p_SubmittedAt_Clear = TRUE THEN NULL ELSE COALESCE(p_SubmittedAt, "SubmittedAt") END,
        "LastReminderAt" = CASE WHEN p_LastReminderAt_Clear = TRUE THEN NULL ELSE COALESCE(p_LastReminderAt, "LastReminderAt") END,
        "ReminderCount" = COALESCE(p_ReminderCount, "ReminderCount"),
        "LastSendError" = CASE WHEN p_LastSendError_Clear = TRUE THEN NULL ELSE COALESCE(p_LastSendError, "LastSendError") END,
        "__mj_UpdatedAt" = NOW()
    WHERE
        "ID" = p_ID;

    GET DIAGNOSTICS _v_row_count = ROW_COUNT;

    IF _v_row_count = 0 THEN
        RETURN QUERY SELECT * FROM __mj_BizAppsForms."vwFormDistributionRecipients" WHERE 1=0;
    ELSE
        RETURN QUERY SELECT * FROM __mj_BizAppsForms."vwFormDistributionRecipients" WHERE "ID" = p_ID;
    END IF;
END;
$$ LANGUAGE plpgsql;

DO $$ DECLARE r record;
BEGIN
  FOR r IN SELECT oid::regprocedure AS sig FROM pg_proc
           WHERE proname = 'spDeleteFormDistributionRecipient'
             AND pronamespace = '__mj_bizappsforms'::regnamespace
  LOOP EXECUTE 'DROP FUNCTION IF EXISTS ' || r.sig || ' CASCADE';
  END LOOP;
END $$;
CREATE OR REPLACE FUNCTION __mj_BizAppsForms."spDeleteFormDistributionRecipient"(
    IN p_ID UUID
)
RETURNS TABLE("_result_id" UUID) AS
$$
DECLARE
    _v_row_count INTEGER;
BEGIN
DELETE FROM
        __mj_BizAppsForms."FormDistributionRecipient"
    WHERE
        "ID" = p_ID;

    GET DIAGNOSTICS _v_row_count = ROW_COUNT;

    IF _v_row_count = 0 THEN
        RETURN QUERY SELECT NULL::UUID AS "_result_id";
    ELSE
        RETURN QUERY SELECT p_ID::UUID AS "_result_id";
    END IF;
END;
$$ LANGUAGE plpgsql;

DO $$ DECLARE r record;
BEGIN
  FOR r IN SELECT oid::regprocedure AS sig FROM pg_proc
           WHERE proname = 'spCreateFormDistribution'
             AND pronamespace = '__mj_bizappsforms'::regnamespace
  LOOP EXECUTE 'DROP FUNCTION IF EXISTS ' || r.sig || ' CASCADE';
  END LOOP;
END $$;
CREATE OR REPLACE FUNCTION __mj_BizAppsForms."spCreateFormDistribution"(
    IN p_ID UUID DEFAULT NULL,
    IN p_FormID UUID DEFAULT NULL,
    IN p_Name VARCHAR(255) DEFAULT NULL,
    IN p_Slug_Clear BOOLEAN DEFAULT FALSE,
    IN p_Slug VARCHAR(255) DEFAULT NULL,
    IN p_ChannelType VARCHAR(20) DEFAULT NULL,
    IN p_Status VARCHAR(20) DEFAULT NULL,
    IN p_OpenAt_Clear BOOLEAN DEFAULT FALSE,
    IN p_OpenAt TIMESTAMPTZ DEFAULT NULL,
    IN p_CloseAt_Clear BOOLEAN DEFAULT FALSE,
    IN p_CloseAt TIMESTAMPTZ DEFAULT NULL,
    IN p_MaxResponses_Clear BOOLEAN DEFAULT FALSE,
    IN p_MaxResponses INTEGER DEFAULT NULL,
    IN p_ResponseCount INTEGER DEFAULT NULL,
    IN p_MagicLinkInviteID_Clear BOOLEAN DEFAULT FALSE,
    IN p_MagicLinkInviteID UUID DEFAULT NULL,
    IN p_CaptchaRequired BOOLEAN DEFAULT NULL,
    IN p_IsActive BOOLEAN DEFAULT NULL,
    IN p_PublicLinkToken_Clear BOOLEAN DEFAULT FALSE,
    IN p_PublicLinkToken VARCHAR(255) DEFAULT NULL,
    IN p_AllowDeviceResume BOOLEAN DEFAULT NULL,
    IN p_AllowedOrigins_Clear BOOLEAN DEFAULT FALSE,
    IN p_AllowedOrigins TEXT DEFAULT NULL,
    IN p_ReminderIntervalDays_Clear BOOLEAN DEFAULT FALSE,
    IN p_ReminderIntervalDays INTEGER DEFAULT NULL,
    IN p_MaxReminders INTEGER DEFAULT NULL
)
RETURNS SETOF __mj_BizAppsForms."vwFormDistributions" AS
$$
BEGIN
IF p_ID IS NOT NULL THEN
        -- User provided a value, use it
        INSERT INTO __mj_BizAppsForms."FormDistribution"
            (
                "ID",
                "FormID",
                "Name",
                "Slug",
                "ChannelType",
                "Status",
                "OpenAt",
                "CloseAt",
                "MaxResponses",
                "ResponseCount",
                "MagicLinkInviteID",
                "CaptchaRequired",
                "IsActive",
                "PublicLinkToken",
                "AllowDeviceResume",
                "AllowedOrigins",
                "ReminderIntervalDays",
                "MaxReminders"
            )
        VALUES
            (
                p_ID,
                p_FormID,
                p_Name,
                CASE WHEN p_Slug_Clear = TRUE THEN NULL ELSE COALESCE(p_Slug, NULL) END,
                COALESCE(p_ChannelType, 'PublicLink'),
                COALESCE(p_Status, 'Draft'),
                CASE WHEN p_OpenAt_Clear = TRUE THEN NULL ELSE COALESCE(p_OpenAt, NULL) END,
                CASE WHEN p_CloseAt_Clear = TRUE THEN NULL ELSE COALESCE(p_CloseAt, NULL) END,
                CASE WHEN p_MaxResponses_Clear = TRUE THEN NULL ELSE COALESCE(p_MaxResponses, NULL) END,
                COALESCE(p_ResponseCount, 0),
                CASE WHEN p_MagicLinkInviteID_Clear = TRUE THEN NULL ELSE COALESCE(p_MagicLinkInviteID, NULL) END,
                COALESCE(p_CaptchaRequired, FALSE),
                COALESCE(p_IsActive, TRUE),
                CASE WHEN p_PublicLinkToken_Clear = TRUE THEN NULL ELSE COALESCE(p_PublicLinkToken, NULL) END,
                COALESCE(p_AllowDeviceResume, TRUE),
                CASE WHEN p_AllowedOrigins_Clear = TRUE THEN NULL ELSE COALESCE(p_AllowedOrigins, NULL) END,
                CASE WHEN p_ReminderIntervalDays_Clear = TRUE THEN NULL ELSE COALESCE(p_ReminderIntervalDays, NULL) END,
                COALESCE(p_MaxReminders, 0)
            );
    ELSE
        -- No value provided, let database use its default (e.g., gen_random_uuid())
        INSERT INTO __mj_BizAppsForms."FormDistribution"
            (
                "FormID",
                "Name",
                "Slug",
                "ChannelType",
                "Status",
                "OpenAt",
                "CloseAt",
                "MaxResponses",
                "ResponseCount",
                "MagicLinkInviteID",
                "CaptchaRequired",
                "IsActive",
                "PublicLinkToken",
                "AllowDeviceResume",
                "AllowedOrigins",
                "ReminderIntervalDays",
                "MaxReminders"
            )
        VALUES
            (
                p_FormID,
                p_Name,
                CASE WHEN p_Slug_Clear = TRUE THEN NULL ELSE COALESCE(p_Slug, NULL) END,
                COALESCE(p_ChannelType, 'PublicLink'),
                COALESCE(p_Status, 'Draft'),
                CASE WHEN p_OpenAt_Clear = TRUE THEN NULL ELSE COALESCE(p_OpenAt, NULL) END,
                CASE WHEN p_CloseAt_Clear = TRUE THEN NULL ELSE COALESCE(p_CloseAt, NULL) END,
                CASE WHEN p_MaxResponses_Clear = TRUE THEN NULL ELSE COALESCE(p_MaxResponses, NULL) END,
                COALESCE(p_ResponseCount, 0),
                CASE WHEN p_MagicLinkInviteID_Clear = TRUE THEN NULL ELSE COALESCE(p_MagicLinkInviteID, NULL) END,
                COALESCE(p_CaptchaRequired, FALSE),
                COALESCE(p_IsActive, TRUE),
                CASE WHEN p_PublicLinkToken_Clear = TRUE THEN NULL ELSE COALESCE(p_PublicLinkToken, NULL) END,
                COALESCE(p_AllowDeviceResume, TRUE),
                CASE WHEN p_AllowedOrigins_Clear = TRUE THEN NULL ELSE COALESCE(p_AllowedOrigins, NULL) END,
                CASE WHEN p_ReminderIntervalDays_Clear = TRUE THEN NULL ELSE COALESCE(p_ReminderIntervalDays, NULL) END,
                COALESCE(p_MaxReminders, 0)
            );
    END IF;
    -- return the new record from the base view, which might have some calculated fields
    RETURN QUERY SELECT * FROM __mj_BizAppsForms."vwFormDistributions" WHERE "ID" = p_ID;
END;
$$ LANGUAGE plpgsql;

DO $$ DECLARE r record;
BEGIN
  FOR r IN SELECT oid::regprocedure AS sig FROM pg_proc
           WHERE proname = 'spUpdateFormDistribution'
             AND pronamespace = '__mj_bizappsforms'::regnamespace
  LOOP EXECUTE 'DROP FUNCTION IF EXISTS ' || r.sig || ' CASCADE';
  END LOOP;
END $$;
CREATE OR REPLACE FUNCTION __mj_BizAppsForms."spUpdateFormDistribution"(
    IN p_ID UUID,
    IN p_FormID UUID DEFAULT NULL,
    IN p_Name VARCHAR(255) DEFAULT NULL,
    IN p_Slug_Clear BOOLEAN DEFAULT FALSE,
    IN p_Slug VARCHAR(255) DEFAULT NULL,
    IN p_ChannelType VARCHAR(20) DEFAULT NULL,
    IN p_Status VARCHAR(20) DEFAULT NULL,
    IN p_OpenAt_Clear BOOLEAN DEFAULT FALSE,
    IN p_OpenAt TIMESTAMPTZ DEFAULT NULL,
    IN p_CloseAt_Clear BOOLEAN DEFAULT FALSE,
    IN p_CloseAt TIMESTAMPTZ DEFAULT NULL,
    IN p_MaxResponses_Clear BOOLEAN DEFAULT FALSE,
    IN p_MaxResponses INTEGER DEFAULT NULL,
    IN p_ResponseCount INTEGER DEFAULT NULL,
    IN p_MagicLinkInviteID_Clear BOOLEAN DEFAULT FALSE,
    IN p_MagicLinkInviteID UUID DEFAULT NULL,
    IN p_CaptchaRequired BOOLEAN DEFAULT NULL,
    IN p_IsActive BOOLEAN DEFAULT NULL,
    IN p_PublicLinkToken_Clear BOOLEAN DEFAULT FALSE,
    IN p_PublicLinkToken VARCHAR(255) DEFAULT NULL,
    IN p_AllowDeviceResume BOOLEAN DEFAULT NULL,
    IN p_AllowedOrigins_Clear BOOLEAN DEFAULT FALSE,
    IN p_AllowedOrigins TEXT DEFAULT NULL,
    IN p_ReminderIntervalDays_Clear BOOLEAN DEFAULT FALSE,
    IN p_ReminderIntervalDays INTEGER DEFAULT NULL,
    IN p_MaxReminders INTEGER DEFAULT NULL
)
RETURNS SETOF __mj_BizAppsForms."vwFormDistributions" AS
$$
DECLARE
    _v_row_count INTEGER;
BEGIN
UPDATE
        __mj_BizAppsForms."FormDistribution"
    SET
        "FormID" = COALESCE(p_FormID, "FormID"),
        "Name" = COALESCE(p_Name, "Name"),
        "Slug" = CASE WHEN p_Slug_Clear = TRUE THEN NULL ELSE COALESCE(p_Slug, "Slug") END,
        "ChannelType" = COALESCE(p_ChannelType, "ChannelType"),
        "Status" = COALESCE(p_Status, "Status"),
        "OpenAt" = CASE WHEN p_OpenAt_Clear = TRUE THEN NULL ELSE COALESCE(p_OpenAt, "OpenAt") END,
        "CloseAt" = CASE WHEN p_CloseAt_Clear = TRUE THEN NULL ELSE COALESCE(p_CloseAt, "CloseAt") END,
        "MaxResponses" = CASE WHEN p_MaxResponses_Clear = TRUE THEN NULL ELSE COALESCE(p_MaxResponses, "MaxResponses") END,
        "ResponseCount" = COALESCE(p_ResponseCount, "ResponseCount"),
        "MagicLinkInviteID" = CASE WHEN p_MagicLinkInviteID_Clear = TRUE THEN NULL ELSE COALESCE(p_MagicLinkInviteID, "MagicLinkInviteID") END,
        "CaptchaRequired" = COALESCE(p_CaptchaRequired, "CaptchaRequired"),
        "IsActive" = COALESCE(p_IsActive, "IsActive"),
        "PublicLinkToken" = CASE WHEN p_PublicLinkToken_Clear = TRUE THEN NULL ELSE COALESCE(p_PublicLinkToken, "PublicLinkToken") END,
        "AllowDeviceResume" = COALESCE(p_AllowDeviceResume, "AllowDeviceResume"),
        "AllowedOrigins" = CASE WHEN p_AllowedOrigins_Clear = TRUE THEN NULL ELSE COALESCE(p_AllowedOrigins, "AllowedOrigins") END,
        "ReminderIntervalDays" = CASE WHEN p_ReminderIntervalDays_Clear = TRUE THEN NULL ELSE COALESCE(p_ReminderIntervalDays, "ReminderIntervalDays") END,
        "MaxReminders" = COALESCE(p_MaxReminders, "MaxReminders"),
        "__mj_UpdatedAt" = NOW()
    WHERE
        "ID" = p_ID;

    GET DIAGNOSTICS _v_row_count = ROW_COUNT;

    IF _v_row_count = 0 THEN
        RETURN QUERY SELECT * FROM __mj_BizAppsForms."vwFormDistributions" WHERE 1=0;
    ELSE
        RETURN QUERY SELECT * FROM __mj_BizAppsForms."vwFormDistributions" WHERE "ID" = p_ID;
    END IF;
END;
$$ LANGUAGE plpgsql;

DO $$ DECLARE r record;
BEGIN
  FOR r IN SELECT oid::regprocedure AS sig FROM pg_proc
           WHERE proname = 'spDeleteFormDistribution'
             AND pronamespace = '__mj_bizappsforms'::regnamespace
  LOOP EXECUTE 'DROP FUNCTION IF EXISTS ' || r.sig || ' CASCADE';
  END LOOP;
END $$;
CREATE OR REPLACE FUNCTION __mj_BizAppsForms."spDeleteFormDistribution"(
    IN p_ID UUID
)
RETURNS TABLE("_result_id" UUID) AS
$$
DECLARE
    _v_row_count INTEGER;
BEGIN
DELETE FROM
        __mj_BizAppsForms."FormDistribution"
    WHERE
        "ID" = p_ID;

    GET DIAGNOSTICS _v_row_count = ROW_COUNT;

    IF _v_row_count = 0 THEN
        RETURN QUERY SELECT NULL::UUID AS "_result_id";
    ELSE
        RETURN QUERY SELECT p_ID::UUID AS "_result_id";
    END IF;
END;
$$ LANGUAGE plpgsql;

CREATE OR REPLACE FUNCTION __mj_BizAppsForms."spClaimRecipientResponse"(
    IN p_RecipientID UUID,
    IN p_ResponseID UUID DEFAULT NULL
)
RETURNS TABLE ("FormResponseID" UUID, "Status" VARCHAR(20)) AS
$$
DECLARE
    v_Linked UUID;
    v_Status VARCHAR(20);
BEGIN
    SELECT r."FormResponseID", r."Status"
    INTO v_Linked, v_Status
    FROM __mj_BizAppsForms."FormDistributionRecipient" AS r
    WHERE r."ID" = p_RecipientID
    FOR UPDATE;

    IF NOT FOUND THEN
        RETURN;
    END IF;

    IF v_Linked IS NULL AND p_ResponseID IS NOT NULL AND v_Status <> 'Revoked' THEN
        UPDATE __mj_BizAppsForms."FormDistributionRecipient"
        SET "FormResponseID" = p_ResponseID,
            "__mj_UpdatedAt" = NOW()
        WHERE "ID" = p_RecipientID AND "FormResponseID" IS NULL;
        v_Linked := p_ResponseID;
    END IF;

    RETURN QUERY SELECT v_Linked AS "FormResponseID", v_Status AS "Status";
END;
$$ LANGUAGE plpgsql;

CREATE OR REPLACE FUNCTION __mj_BizAppsForms."spFormDistributionRecipientMarkOpened"(
    IN p_RecipientID UUID
)
RETURNS TABLE ("AffectedRows" INTEGER) AS
$$
DECLARE
    v_Count INTEGER;
BEGIN
    UPDATE __mj_BizAppsForms."FormDistributionRecipient"
    SET "Status" = 'Opened',
        "OpenedAt" = COALESCE("OpenedAt", NOW()),
        "__mj_UpdatedAt" = NOW()
    WHERE "ID" = p_RecipientID AND "Status" IN ('Pending', 'Invited');
    GET DIAGNOSTICS v_Count = ROW_COUNT;
    RETURN QUERY SELECT v_Count AS "AffectedRows";
END;
$$ LANGUAGE plpgsql;

DO $$ DECLARE r record;
BEGIN
  FOR r IN SELECT oid::regprocedure AS sig FROM pg_proc
           WHERE proname = 'spCreateFormAutomationEvent'
             AND pronamespace = '__mj_bizappsforms'::regnamespace
  LOOP EXECUTE 'DROP FUNCTION IF EXISTS ' || r.sig || ' CASCADE';
  END LOOP;
END $$;
CREATE OR REPLACE FUNCTION __mj_BizAppsForms."spCreateFormAutomationEvent"(
    IN p_ID UUID DEFAULT NULL,
    IN p_FormResponseID UUID DEFAULT NULL,
    IN p_Trigger VARCHAR(20) DEFAULT NULL,
    IN p_PartialSaveKey_Clear BOOLEAN DEFAULT FALSE,
    IN p_PartialSaveKey VARCHAR(64) DEFAULT NULL,
    IN p_Status VARCHAR(20) DEFAULT NULL,
    IN p_AttemptCount INTEGER DEFAULT NULL,
    IN p_NextAttemptAt TIMESTAMPTZ DEFAULT NULL,
    IN p_LockedBy_Clear BOOLEAN DEFAULT FALSE,
    IN p_LockedBy VARCHAR(100) DEFAULT NULL,
    IN p_LockedUntil_Clear BOOLEAN DEFAULT FALSE,
    IN p_LockedUntil TIMESTAMPTZ DEFAULT NULL,
    IN p_IsReplay BOOLEAN DEFAULT NULL,
    IN p_LastError_Clear BOOLEAN DEFAULT FALSE,
    IN p_LastError TEXT DEFAULT NULL,
    IN p_CompletedAt_Clear BOOLEAN DEFAULT FALSE,
    IN p_CompletedAt TIMESTAMPTZ DEFAULT NULL,
    IN p_SubmissionRevision INTEGER DEFAULT NULL
)
RETURNS SETOF __mj_BizAppsForms."vwFormAutomationEvents" AS
$$
BEGIN
IF p_ID IS NOT NULL THEN
        -- User provided a value, use it
        INSERT INTO __mj_BizAppsForms."FormAutomationEvent"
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
                "CompletedAt",
                "SubmissionRevision"
            )
        VALUES
            (
                p_ID,
                p_FormResponseID,
                p_Trigger,
                CASE WHEN p_PartialSaveKey_Clear = TRUE THEN NULL ELSE COALESCE(p_PartialSaveKey, NULL) END,
                COALESCE(p_Status, 'Pending'),
                COALESCE(p_AttemptCount, 0),
                COALESCE(p_NextAttemptAt, NOW()),
                CASE WHEN p_LockedBy_Clear = TRUE THEN NULL ELSE COALESCE(p_LockedBy, NULL) END,
                CASE WHEN p_LockedUntil_Clear = TRUE THEN NULL ELSE COALESCE(p_LockedUntil, NULL) END,
                COALESCE(p_IsReplay, FALSE),
                CASE WHEN p_LastError_Clear = TRUE THEN NULL ELSE COALESCE(p_LastError, NULL) END,
                CASE WHEN p_CompletedAt_Clear = TRUE THEN NULL ELSE COALESCE(p_CompletedAt, NULL) END,
                COALESCE(p_SubmissionRevision, 1)
            );
    ELSE
        -- No value provided, let database use its default (e.g., gen_random_uuid())
        INSERT INTO __mj_BizAppsForms."FormAutomationEvent"
            (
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
                "CompletedAt",
                "SubmissionRevision"
            )
        VALUES
            (
                p_FormResponseID,
                p_Trigger,
                CASE WHEN p_PartialSaveKey_Clear = TRUE THEN NULL ELSE COALESCE(p_PartialSaveKey, NULL) END,
                COALESCE(p_Status, 'Pending'),
                COALESCE(p_AttemptCount, 0),
                COALESCE(p_NextAttemptAt, NOW()),
                CASE WHEN p_LockedBy_Clear = TRUE THEN NULL ELSE COALESCE(p_LockedBy, NULL) END,
                CASE WHEN p_LockedUntil_Clear = TRUE THEN NULL ELSE COALESCE(p_LockedUntil, NULL) END,
                COALESCE(p_IsReplay, FALSE),
                CASE WHEN p_LastError_Clear = TRUE THEN NULL ELSE COALESCE(p_LastError, NULL) END,
                CASE WHEN p_CompletedAt_Clear = TRUE THEN NULL ELSE COALESCE(p_CompletedAt, NULL) END,
                COALESCE(p_SubmissionRevision, 1)
            );
    END IF;
    -- return the new record from the base view, which might have some calculated fields
    RETURN QUERY SELECT * FROM __mj_BizAppsForms."vwFormAutomationEvents" WHERE "ID" = p_ID;
END;
$$ LANGUAGE plpgsql;

DO $$ DECLARE r record;
BEGIN
  FOR r IN SELECT oid::regprocedure AS sig FROM pg_proc
           WHERE proname = 'spUpdateFormAutomationEvent'
             AND pronamespace = '__mj_bizappsforms'::regnamespace
  LOOP EXECUTE 'DROP FUNCTION IF EXISTS ' || r.sig || ' CASCADE';
  END LOOP;
END $$;
CREATE OR REPLACE FUNCTION __mj_BizAppsForms."spUpdateFormAutomationEvent"(
    IN p_ID UUID,
    IN p_FormResponseID UUID DEFAULT NULL,
    IN p_Trigger VARCHAR(20) DEFAULT NULL,
    IN p_PartialSaveKey_Clear BOOLEAN DEFAULT FALSE,
    IN p_PartialSaveKey VARCHAR(64) DEFAULT NULL,
    IN p_Status VARCHAR(20) DEFAULT NULL,
    IN p_AttemptCount INTEGER DEFAULT NULL,
    IN p_NextAttemptAt TIMESTAMPTZ DEFAULT NULL,
    IN p_LockedBy_Clear BOOLEAN DEFAULT FALSE,
    IN p_LockedBy VARCHAR(100) DEFAULT NULL,
    IN p_LockedUntil_Clear BOOLEAN DEFAULT FALSE,
    IN p_LockedUntil TIMESTAMPTZ DEFAULT NULL,
    IN p_IsReplay BOOLEAN DEFAULT NULL,
    IN p_LastError_Clear BOOLEAN DEFAULT FALSE,
    IN p_LastError TEXT DEFAULT NULL,
    IN p_CompletedAt_Clear BOOLEAN DEFAULT FALSE,
    IN p_CompletedAt TIMESTAMPTZ DEFAULT NULL,
    IN p_SubmissionRevision INTEGER DEFAULT NULL
)
RETURNS SETOF __mj_BizAppsForms."vwFormAutomationEvents" AS
$$
DECLARE
    _v_row_count INTEGER;
BEGIN
UPDATE
        __mj_BizAppsForms."FormAutomationEvent"
    SET
        "FormResponseID" = COALESCE(p_FormResponseID, "FormResponseID"),
        "Trigger" = COALESCE(p_Trigger, "Trigger"),
        "PartialSaveKey" = CASE WHEN p_PartialSaveKey_Clear = TRUE THEN NULL ELSE COALESCE(p_PartialSaveKey, "PartialSaveKey") END,
        "Status" = COALESCE(p_Status, "Status"),
        "AttemptCount" = COALESCE(p_AttemptCount, "AttemptCount"),
        "NextAttemptAt" = COALESCE(p_NextAttemptAt, "NextAttemptAt"),
        "LockedBy" = CASE WHEN p_LockedBy_Clear = TRUE THEN NULL ELSE COALESCE(p_LockedBy, "LockedBy") END,
        "LockedUntil" = CASE WHEN p_LockedUntil_Clear = TRUE THEN NULL ELSE COALESCE(p_LockedUntil, "LockedUntil") END,
        "IsReplay" = COALESCE(p_IsReplay, "IsReplay"),
        "LastError" = CASE WHEN p_LastError_Clear = TRUE THEN NULL ELSE COALESCE(p_LastError, "LastError") END,
        "CompletedAt" = CASE WHEN p_CompletedAt_Clear = TRUE THEN NULL ELSE COALESCE(p_CompletedAt, "CompletedAt") END,
        "SubmissionRevision" = COALESCE(p_SubmissionRevision, "SubmissionRevision"),
        "__mj_UpdatedAt" = NOW()
    WHERE
        "ID" = p_ID;

    GET DIAGNOSTICS _v_row_count = ROW_COUNT;

    IF _v_row_count = 0 THEN
        RETURN QUERY SELECT * FROM __mj_BizAppsForms."vwFormAutomationEvents" WHERE 1=0;
    ELSE
        RETURN QUERY SELECT * FROM __mj_BizAppsForms."vwFormAutomationEvents" WHERE "ID" = p_ID;
    END IF;
END;
$$ LANGUAGE plpgsql;

DO $$ DECLARE r record;
BEGIN
  FOR r IN SELECT oid::regprocedure AS sig FROM pg_proc
           WHERE proname = 'spDeleteFormAutomationEvent'
             AND pronamespace = '__mj_bizappsforms'::regnamespace
  LOOP EXECUTE 'DROP FUNCTION IF EXISTS ' || r.sig || ' CASCADE';
  END LOOP;
END $$;
CREATE OR REPLACE FUNCTION __mj_BizAppsForms."spDeleteFormAutomationEvent"(
    IN p_ID UUID
)
RETURNS TABLE("_result_id" UUID) AS
$$
DECLARE
    _v_row_count INTEGER;
BEGIN
DELETE FROM
        __mj_BizAppsForms."FormAutomationEvent"
    WHERE
        "ID" = p_ID;

    GET DIAGNOSTICS _v_row_count = ROW_COUNT;

    IF _v_row_count = 0 THEN
        RETURN QUERY SELECT NULL::UUID AS "_result_id";
    ELSE
        RETURN QUERY SELECT p_ID::UUID AS "_result_id";
    END IF;
END;
$$ LANGUAGE plpgsql;

DO $$ DECLARE r record;
BEGIN
  FOR r IN SELECT oid::regprocedure AS sig FROM pg_proc
           WHERE proname = 'spCreateFormResponse'
             AND pronamespace = '__mj_bizappsforms'::regnamespace
  LOOP EXECUTE 'DROP FUNCTION IF EXISTS ' || r.sig || ' CASCADE';
  END LOOP;
END $$;
CREATE OR REPLACE FUNCTION __mj_BizAppsForms."spCreateFormResponse"(
    IN p_ID UUID DEFAULT NULL,
    IN p_FormID UUID DEFAULT NULL,
    IN p_FormVersionID UUID DEFAULT NULL,
    IN p_Status VARCHAR(20) DEFAULT NULL,
    IN p_AnonymousSessionID_Clear BOOLEAN DEFAULT FALSE,
    IN p_AnonymousSessionID VARCHAR(255) DEFAULT NULL,
    IN p_RespondentPersonID_Clear BOOLEAN DEFAULT FALSE,
    IN p_RespondentPersonID UUID DEFAULT NULL,
    IN p_StartedAt_Clear BOOLEAN DEFAULT FALSE,
    IN p_StartedAt TIMESTAMPTZ DEFAULT NULL,
    IN p_SubmittedAt_Clear BOOLEAN DEFAULT FALSE,
    IN p_SubmittedAt TIMESTAMPTZ DEFAULT NULL,
    IN p_SourceMetadata_Clear BOOLEAN DEFAULT FALSE,
    IN p_SourceMetadata TEXT DEFAULT NULL,
    IN p_FormDistributionID_Clear BOOLEAN DEFAULT FALSE,
    IN p_FormDistributionID UUID DEFAULT NULL,
    IN p_SubmissionRevision INTEGER DEFAULT NULL,
    IN p_EditOpenRevision_Clear BOOLEAN DEFAULT FALSE,
    IN p_EditOpenRevision INTEGER DEFAULT NULL
)
RETURNS SETOF __mj_BizAppsForms."vwFormResponses" AS
$$
BEGIN
IF p_ID IS NOT NULL THEN
        -- User provided a value, use it
        INSERT INTO __mj_BizAppsForms."FormResponse"
            (
                "ID",
                "FormID",
                "FormVersionID",
                "Status",
                "AnonymousSessionID",
                "RespondentPersonID",
                "StartedAt",
                "SubmittedAt",
                "SourceMetadata",
                "FormDistributionID",
                "SubmissionRevision",
                "EditOpenRevision"
            )
        VALUES
            (
                p_ID,
                p_FormID,
                p_FormVersionID,
                COALESCE(p_Status, 'Partial'),
                CASE WHEN p_AnonymousSessionID_Clear = TRUE THEN NULL ELSE COALESCE(p_AnonymousSessionID, NULL) END,
                CASE WHEN p_RespondentPersonID_Clear = TRUE THEN NULL ELSE COALESCE(p_RespondentPersonID, NULL) END,
                CASE WHEN p_StartedAt_Clear = TRUE THEN NULL ELSE COALESCE(p_StartedAt, NULL) END,
                CASE WHEN p_SubmittedAt_Clear = TRUE THEN NULL ELSE COALESCE(p_SubmittedAt, NULL) END,
                CASE WHEN p_SourceMetadata_Clear = TRUE THEN NULL ELSE COALESCE(p_SourceMetadata, NULL) END,
                CASE WHEN p_FormDistributionID_Clear = TRUE THEN NULL ELSE COALESCE(p_FormDistributionID, NULL) END,
                COALESCE(p_SubmissionRevision, 1),
                CASE WHEN p_EditOpenRevision_Clear = TRUE THEN NULL ELSE COALESCE(p_EditOpenRevision, NULL) END
            );
    ELSE
        -- No value provided, let database use its default (e.g., gen_random_uuid())
        INSERT INTO __mj_BizAppsForms."FormResponse"
            (
                "FormID",
                "FormVersionID",
                "Status",
                "AnonymousSessionID",
                "RespondentPersonID",
                "StartedAt",
                "SubmittedAt",
                "SourceMetadata",
                "FormDistributionID",
                "SubmissionRevision",
                "EditOpenRevision"
            )
        VALUES
            (
                p_FormID,
                p_FormVersionID,
                COALESCE(p_Status, 'Partial'),
                CASE WHEN p_AnonymousSessionID_Clear = TRUE THEN NULL ELSE COALESCE(p_AnonymousSessionID, NULL) END,
                CASE WHEN p_RespondentPersonID_Clear = TRUE THEN NULL ELSE COALESCE(p_RespondentPersonID, NULL) END,
                CASE WHEN p_StartedAt_Clear = TRUE THEN NULL ELSE COALESCE(p_StartedAt, NULL) END,
                CASE WHEN p_SubmittedAt_Clear = TRUE THEN NULL ELSE COALESCE(p_SubmittedAt, NULL) END,
                CASE WHEN p_SourceMetadata_Clear = TRUE THEN NULL ELSE COALESCE(p_SourceMetadata, NULL) END,
                CASE WHEN p_FormDistributionID_Clear = TRUE THEN NULL ELSE COALESCE(p_FormDistributionID, NULL) END,
                COALESCE(p_SubmissionRevision, 1),
                CASE WHEN p_EditOpenRevision_Clear = TRUE THEN NULL ELSE COALESCE(p_EditOpenRevision, NULL) END
            );
    END IF;
    -- return the new record from the base view, which might have some calculated fields
    RETURN QUERY SELECT * FROM __mj_BizAppsForms."vwFormResponses" WHERE "ID" = p_ID;
END;
$$ LANGUAGE plpgsql;

DO $$ DECLARE r record;
BEGIN
  FOR r IN SELECT oid::regprocedure AS sig FROM pg_proc
           WHERE proname = 'spUpdateFormResponse'
             AND pronamespace = '__mj_bizappsforms'::regnamespace
  LOOP EXECUTE 'DROP FUNCTION IF EXISTS ' || r.sig || ' CASCADE';
  END LOOP;
END $$;
CREATE OR REPLACE FUNCTION __mj_BizAppsForms."spUpdateFormResponse"(
    IN p_ID UUID,
    IN p_FormID UUID DEFAULT NULL,
    IN p_FormVersionID UUID DEFAULT NULL,
    IN p_Status VARCHAR(20) DEFAULT NULL,
    IN p_AnonymousSessionID_Clear BOOLEAN DEFAULT FALSE,
    IN p_AnonymousSessionID VARCHAR(255) DEFAULT NULL,
    IN p_RespondentPersonID_Clear BOOLEAN DEFAULT FALSE,
    IN p_RespondentPersonID UUID DEFAULT NULL,
    IN p_StartedAt_Clear BOOLEAN DEFAULT FALSE,
    IN p_StartedAt TIMESTAMPTZ DEFAULT NULL,
    IN p_SubmittedAt_Clear BOOLEAN DEFAULT FALSE,
    IN p_SubmittedAt TIMESTAMPTZ DEFAULT NULL,
    IN p_SourceMetadata_Clear BOOLEAN DEFAULT FALSE,
    IN p_SourceMetadata TEXT DEFAULT NULL,
    IN p_FormDistributionID_Clear BOOLEAN DEFAULT FALSE,
    IN p_FormDistributionID UUID DEFAULT NULL,
    IN p_SubmissionRevision INTEGER DEFAULT NULL,
    IN p_EditOpenRevision_Clear BOOLEAN DEFAULT FALSE,
    IN p_EditOpenRevision INTEGER DEFAULT NULL
)
RETURNS SETOF __mj_BizAppsForms."vwFormResponses" AS
$$
DECLARE
    _v_row_count INTEGER;
BEGIN
UPDATE
        __mj_BizAppsForms."FormResponse"
    SET
        "FormID" = COALESCE(p_FormID, "FormID"),
        "FormVersionID" = COALESCE(p_FormVersionID, "FormVersionID"),
        "Status" = COALESCE(p_Status, "Status"),
        "AnonymousSessionID" = CASE WHEN p_AnonymousSessionID_Clear = TRUE THEN NULL ELSE COALESCE(p_AnonymousSessionID, "AnonymousSessionID") END,
        "RespondentPersonID" = CASE WHEN p_RespondentPersonID_Clear = TRUE THEN NULL ELSE COALESCE(p_RespondentPersonID, "RespondentPersonID") END,
        "StartedAt" = CASE WHEN p_StartedAt_Clear = TRUE THEN NULL ELSE COALESCE(p_StartedAt, "StartedAt") END,
        "SubmittedAt" = CASE WHEN p_SubmittedAt_Clear = TRUE THEN NULL ELSE COALESCE(p_SubmittedAt, "SubmittedAt") END,
        "SourceMetadata" = CASE WHEN p_SourceMetadata_Clear = TRUE THEN NULL ELSE COALESCE(p_SourceMetadata, "SourceMetadata") END,
        "FormDistributionID" = CASE WHEN p_FormDistributionID_Clear = TRUE THEN NULL ELSE COALESCE(p_FormDistributionID, "FormDistributionID") END,
        "SubmissionRevision" = COALESCE(p_SubmissionRevision, "SubmissionRevision"),
        "EditOpenRevision" = CASE WHEN p_EditOpenRevision_Clear = TRUE THEN NULL ELSE COALESCE(p_EditOpenRevision, "EditOpenRevision") END,
        "__mj_UpdatedAt" = NOW()
    WHERE
        "ID" = p_ID;

    GET DIAGNOSTICS _v_row_count = ROW_COUNT;

    IF _v_row_count = 0 THEN
        RETURN QUERY SELECT * FROM __mj_BizAppsForms."vwFormResponses" WHERE 1=0;
    ELSE
        RETURN QUERY SELECT * FROM __mj_BizAppsForms."vwFormResponses" WHERE "ID" = p_ID;
    END IF;
END;
$$ LANGUAGE plpgsql;

DO $$ DECLARE r record;
BEGIN
  FOR r IN SELECT oid::regprocedure AS sig FROM pg_proc
           WHERE proname = 'spDeleteFormResponse'
             AND pronamespace = '__mj_bizappsforms'::regnamespace
  LOOP EXECUTE 'DROP FUNCTION IF EXISTS ' || r.sig || ' CASCADE';
  END LOOP;
END $$;
CREATE OR REPLACE FUNCTION __mj_BizAppsForms."spDeleteFormResponse"(
    IN p_ID UUID
)
RETURNS TABLE("_result_id" UUID) AS
$$
DECLARE
    _v_row_count INTEGER;
BEGIN
DELETE FROM
        __mj_BizAppsForms."FormResponse"
    WHERE
        "ID" = p_ID;

    GET DIAGNOSTICS _v_row_count = ROW_COUNT;

    IF _v_row_count = 0 THEN
        RETURN QUERY SELECT NULL::UUID AS "_result_id";
    ELSE
        RETURN QUERY SELECT p_ID::UUID AS "_result_id";
    END IF;
END;
$$ LANGUAGE plpgsql;

CREATE OR REPLACE FUNCTION __mj_BizAppsForms."spFormDistributionRecipientLockRow"(
    IN p_ID UUID
)
RETURNS TABLE ("ID" UUID) AS
$$
BEGIN
    RETURN QUERY
    SELECT r."ID"
    FROM __mj_BizAppsForms."FormDistributionRecipient" AS r
    WHERE r."ID" = p_ID
    FOR UPDATE;
END;
$$ LANGUAGE plpgsql;

DO $$ DECLARE r record;
BEGIN
  FOR r IN SELECT oid::regprocedure AS sig FROM pg_proc
           WHERE proname = 'spCreateFormDistributionRecipient'
             AND pronamespace = '__mj_bizappsforms'::regnamespace
  LOOP EXECUTE 'DROP FUNCTION IF EXISTS ' || r.sig || ' CASCADE';
  END LOOP;
END $$;
CREATE OR REPLACE FUNCTION __mj_BizAppsForms."spCreateFormDistributionRecipient"(
    IN p_ID UUID DEFAULT NULL,
    IN p_FormDistributionID UUID DEFAULT NULL,
    IN p_PersonID_Clear BOOLEAN DEFAULT FALSE,
    IN p_PersonID UUID DEFAULT NULL,
    IN p_Email VARCHAR(320) DEFAULT NULL,
    IN p_Name_Clear BOOLEAN DEFAULT FALSE,
    IN p_Name VARCHAR(300) DEFAULT NULL,
    IN p_ExternalKey_Clear BOOLEAN DEFAULT FALSE,
    IN p_ExternalKey VARCHAR(200) DEFAULT NULL,
    IN p_Status VARCHAR(20) DEFAULT NULL,
    IN p_MagicLinkInviteID_Clear BOOLEAN DEFAULT FALSE,
    IN p_MagicLinkInviteID UUID DEFAULT NULL,
    IN p_InviteToken_Clear BOOLEAN DEFAULT FALSE,
    IN p_InviteToken VARCHAR(200) DEFAULT NULL,
    IN p_FormResponseID_Clear BOOLEAN DEFAULT FALSE,
    IN p_FormResponseID UUID DEFAULT NULL,
    IN p_InvitedAt_Clear BOOLEAN DEFAULT FALSE,
    IN p_InvitedAt TIMESTAMPTZ DEFAULT NULL,
    IN p_OpenedAt_Clear BOOLEAN DEFAULT FALSE,
    IN p_OpenedAt TIMESTAMPTZ DEFAULT NULL,
    IN p_StartedAt_Clear BOOLEAN DEFAULT FALSE,
    IN p_StartedAt TIMESTAMPTZ DEFAULT NULL,
    IN p_SubmittedAt_Clear BOOLEAN DEFAULT FALSE,
    IN p_SubmittedAt TIMESTAMPTZ DEFAULT NULL,
    IN p_LastReminderAt_Clear BOOLEAN DEFAULT FALSE,
    IN p_LastReminderAt TIMESTAMPTZ DEFAULT NULL,
    IN p_ReminderCount INTEGER DEFAULT NULL,
    IN p_LastSendError_Clear BOOLEAN DEFAULT FALSE,
    IN p_LastSendError TEXT DEFAULT NULL,
    IN p_InviteClaimedAt_Clear BOOLEAN DEFAULT FALSE,
    IN p_InviteClaimedAt TIMESTAMPTZ DEFAULT NULL
)
RETURNS SETOF __mj_BizAppsForms."vwFormDistributionRecipients" AS
$$
BEGIN
IF p_ID IS NOT NULL THEN
        -- User provided a value, use it
        INSERT INTO __mj_BizAppsForms."FormDistributionRecipient"
            (
                "ID",
                "FormDistributionID",
                "PersonID",
                "Email",
                "Name",
                "ExternalKey",
                "Status",
                "MagicLinkInviteID",
                "InviteToken",
                "FormResponseID",
                "InvitedAt",
                "OpenedAt",
                "StartedAt",
                "SubmittedAt",
                "LastReminderAt",
                "ReminderCount",
                "LastSendError",
                "InviteClaimedAt"
            )
        VALUES
            (
                p_ID,
                p_FormDistributionID,
                CASE WHEN p_PersonID_Clear = TRUE THEN NULL ELSE COALESCE(p_PersonID, NULL) END,
                p_Email,
                CASE WHEN p_Name_Clear = TRUE THEN NULL ELSE COALESCE(p_Name, NULL) END,
                CASE WHEN p_ExternalKey_Clear = TRUE THEN NULL ELSE COALESCE(p_ExternalKey, NULL) END,
                COALESCE(p_Status, 'Pending'),
                CASE WHEN p_MagicLinkInviteID_Clear = TRUE THEN NULL ELSE COALESCE(p_MagicLinkInviteID, NULL) END,
                CASE WHEN p_InviteToken_Clear = TRUE THEN NULL ELSE COALESCE(p_InviteToken, NULL) END,
                CASE WHEN p_FormResponseID_Clear = TRUE THEN NULL ELSE COALESCE(p_FormResponseID, NULL) END,
                CASE WHEN p_InvitedAt_Clear = TRUE THEN NULL ELSE COALESCE(p_InvitedAt, NULL) END,
                CASE WHEN p_OpenedAt_Clear = TRUE THEN NULL ELSE COALESCE(p_OpenedAt, NULL) END,
                CASE WHEN p_StartedAt_Clear = TRUE THEN NULL ELSE COALESCE(p_StartedAt, NULL) END,
                CASE WHEN p_SubmittedAt_Clear = TRUE THEN NULL ELSE COALESCE(p_SubmittedAt, NULL) END,
                CASE WHEN p_LastReminderAt_Clear = TRUE THEN NULL ELSE COALESCE(p_LastReminderAt, NULL) END,
                COALESCE(p_ReminderCount, 0),
                CASE WHEN p_LastSendError_Clear = TRUE THEN NULL ELSE COALESCE(p_LastSendError, NULL) END,
                CASE WHEN p_InviteClaimedAt_Clear = TRUE THEN NULL ELSE COALESCE(p_InviteClaimedAt, NULL) END
            );
    ELSE
        -- No value provided, let database use its default (e.g., gen_random_uuid())
        INSERT INTO __mj_BizAppsForms."FormDistributionRecipient"
            (
                "FormDistributionID",
                "PersonID",
                "Email",
                "Name",
                "ExternalKey",
                "Status",
                "MagicLinkInviteID",
                "InviteToken",
                "FormResponseID",
                "InvitedAt",
                "OpenedAt",
                "StartedAt",
                "SubmittedAt",
                "LastReminderAt",
                "ReminderCount",
                "LastSendError",
                "InviteClaimedAt"
            )
        VALUES
            (
                p_FormDistributionID,
                CASE WHEN p_PersonID_Clear = TRUE THEN NULL ELSE COALESCE(p_PersonID, NULL) END,
                p_Email,
                CASE WHEN p_Name_Clear = TRUE THEN NULL ELSE COALESCE(p_Name, NULL) END,
                CASE WHEN p_ExternalKey_Clear = TRUE THEN NULL ELSE COALESCE(p_ExternalKey, NULL) END,
                COALESCE(p_Status, 'Pending'),
                CASE WHEN p_MagicLinkInviteID_Clear = TRUE THEN NULL ELSE COALESCE(p_MagicLinkInviteID, NULL) END,
                CASE WHEN p_InviteToken_Clear = TRUE THEN NULL ELSE COALESCE(p_InviteToken, NULL) END,
                CASE WHEN p_FormResponseID_Clear = TRUE THEN NULL ELSE COALESCE(p_FormResponseID, NULL) END,
                CASE WHEN p_InvitedAt_Clear = TRUE THEN NULL ELSE COALESCE(p_InvitedAt, NULL) END,
                CASE WHEN p_OpenedAt_Clear = TRUE THEN NULL ELSE COALESCE(p_OpenedAt, NULL) END,
                CASE WHEN p_StartedAt_Clear = TRUE THEN NULL ELSE COALESCE(p_StartedAt, NULL) END,
                CASE WHEN p_SubmittedAt_Clear = TRUE THEN NULL ELSE COALESCE(p_SubmittedAt, NULL) END,
                CASE WHEN p_LastReminderAt_Clear = TRUE THEN NULL ELSE COALESCE(p_LastReminderAt, NULL) END,
                COALESCE(p_ReminderCount, 0),
                CASE WHEN p_LastSendError_Clear = TRUE THEN NULL ELSE COALESCE(p_LastSendError, NULL) END,
                CASE WHEN p_InviteClaimedAt_Clear = TRUE THEN NULL ELSE COALESCE(p_InviteClaimedAt, NULL) END
            );
    END IF;
    -- return the new record from the base view, which might have some calculated fields
    RETURN QUERY SELECT * FROM __mj_BizAppsForms."vwFormDistributionRecipients" WHERE "ID" = p_ID;
END;
$$ LANGUAGE plpgsql;

DO $$ DECLARE r record;
BEGIN
  FOR r IN SELECT oid::regprocedure AS sig FROM pg_proc
           WHERE proname = 'spUpdateFormDistributionRecipient'
             AND pronamespace = '__mj_bizappsforms'::regnamespace
  LOOP EXECUTE 'DROP FUNCTION IF EXISTS ' || r.sig || ' CASCADE';
  END LOOP;
END $$;
CREATE OR REPLACE FUNCTION __mj_BizAppsForms."spUpdateFormDistributionRecipient"(
    IN p_ID UUID,
    IN p_FormDistributionID UUID DEFAULT NULL,
    IN p_PersonID_Clear BOOLEAN DEFAULT FALSE,
    IN p_PersonID UUID DEFAULT NULL,
    IN p_Email VARCHAR(320) DEFAULT NULL,
    IN p_Name_Clear BOOLEAN DEFAULT FALSE,
    IN p_Name VARCHAR(300) DEFAULT NULL,
    IN p_ExternalKey_Clear BOOLEAN DEFAULT FALSE,
    IN p_ExternalKey VARCHAR(200) DEFAULT NULL,
    IN p_Status VARCHAR(20) DEFAULT NULL,
    IN p_MagicLinkInviteID_Clear BOOLEAN DEFAULT FALSE,
    IN p_MagicLinkInviteID UUID DEFAULT NULL,
    IN p_InviteToken_Clear BOOLEAN DEFAULT FALSE,
    IN p_InviteToken VARCHAR(200) DEFAULT NULL,
    IN p_FormResponseID_Clear BOOLEAN DEFAULT FALSE,
    IN p_FormResponseID UUID DEFAULT NULL,
    IN p_InvitedAt_Clear BOOLEAN DEFAULT FALSE,
    IN p_InvitedAt TIMESTAMPTZ DEFAULT NULL,
    IN p_OpenedAt_Clear BOOLEAN DEFAULT FALSE,
    IN p_OpenedAt TIMESTAMPTZ DEFAULT NULL,
    IN p_StartedAt_Clear BOOLEAN DEFAULT FALSE,
    IN p_StartedAt TIMESTAMPTZ DEFAULT NULL,
    IN p_SubmittedAt_Clear BOOLEAN DEFAULT FALSE,
    IN p_SubmittedAt TIMESTAMPTZ DEFAULT NULL,
    IN p_LastReminderAt_Clear BOOLEAN DEFAULT FALSE,
    IN p_LastReminderAt TIMESTAMPTZ DEFAULT NULL,
    IN p_ReminderCount INTEGER DEFAULT NULL,
    IN p_LastSendError_Clear BOOLEAN DEFAULT FALSE,
    IN p_LastSendError TEXT DEFAULT NULL,
    IN p_InviteClaimedAt_Clear BOOLEAN DEFAULT FALSE,
    IN p_InviteClaimedAt TIMESTAMPTZ DEFAULT NULL
)
RETURNS SETOF __mj_BizAppsForms."vwFormDistributionRecipients" AS
$$
DECLARE
    _v_row_count INTEGER;
BEGIN
UPDATE
        __mj_BizAppsForms."FormDistributionRecipient"
    SET
        "FormDistributionID" = COALESCE(p_FormDistributionID, "FormDistributionID"),
        "PersonID" = CASE WHEN p_PersonID_Clear = TRUE THEN NULL ELSE COALESCE(p_PersonID, "PersonID") END,
        "Email" = COALESCE(p_Email, "Email"),
        "Name" = CASE WHEN p_Name_Clear = TRUE THEN NULL ELSE COALESCE(p_Name, "Name") END,
        "ExternalKey" = CASE WHEN p_ExternalKey_Clear = TRUE THEN NULL ELSE COALESCE(p_ExternalKey, "ExternalKey") END,
        "Status" = COALESCE(p_Status, "Status"),
        "MagicLinkInviteID" = CASE WHEN p_MagicLinkInviteID_Clear = TRUE THEN NULL ELSE COALESCE(p_MagicLinkInviteID, "MagicLinkInviteID") END,
        "InviteToken" = CASE WHEN p_InviteToken_Clear = TRUE THEN NULL ELSE COALESCE(p_InviteToken, "InviteToken") END,
        "FormResponseID" = CASE WHEN p_FormResponseID_Clear = TRUE THEN NULL ELSE COALESCE(p_FormResponseID, "FormResponseID") END,
        "InvitedAt" = CASE WHEN p_InvitedAt_Clear = TRUE THEN NULL ELSE COALESCE(p_InvitedAt, "InvitedAt") END,
        "OpenedAt" = CASE WHEN p_OpenedAt_Clear = TRUE THEN NULL ELSE COALESCE(p_OpenedAt, "OpenedAt") END,
        "StartedAt" = CASE WHEN p_StartedAt_Clear = TRUE THEN NULL ELSE COALESCE(p_StartedAt, "StartedAt") END,
        "SubmittedAt" = CASE WHEN p_SubmittedAt_Clear = TRUE THEN NULL ELSE COALESCE(p_SubmittedAt, "SubmittedAt") END,
        "LastReminderAt" = CASE WHEN p_LastReminderAt_Clear = TRUE THEN NULL ELSE COALESCE(p_LastReminderAt, "LastReminderAt") END,
        "ReminderCount" = COALESCE(p_ReminderCount, "ReminderCount"),
        "LastSendError" = CASE WHEN p_LastSendError_Clear = TRUE THEN NULL ELSE COALESCE(p_LastSendError, "LastSendError") END,
        "InviteClaimedAt" = CASE WHEN p_InviteClaimedAt_Clear = TRUE THEN NULL ELSE COALESCE(p_InviteClaimedAt, "InviteClaimedAt") END,
        "__mj_UpdatedAt" = NOW()
    WHERE
        "ID" = p_ID;

    GET DIAGNOSTICS _v_row_count = ROW_COUNT;

    IF _v_row_count = 0 THEN
        RETURN QUERY SELECT * FROM __mj_BizAppsForms."vwFormDistributionRecipients" WHERE 1=0;
    ELSE
        RETURN QUERY SELECT * FROM __mj_BizAppsForms."vwFormDistributionRecipients" WHERE "ID" = p_ID;
    END IF;
END;
$$ LANGUAGE plpgsql;

DO $$ DECLARE r record;
BEGIN
  FOR r IN SELECT oid::regprocedure AS sig FROM pg_proc
           WHERE proname = 'spDeleteFormDistributionRecipient'
             AND pronamespace = '__mj_bizappsforms'::regnamespace
  LOOP EXECUTE 'DROP FUNCTION IF EXISTS ' || r.sig || ' CASCADE';
  END LOOP;
END $$;
CREATE OR REPLACE FUNCTION __mj_BizAppsForms."spDeleteFormDistributionRecipient"(
    IN p_ID UUID
)
RETURNS TABLE("_result_id" UUID) AS
$$
DECLARE
    _v_row_count INTEGER;
BEGIN
DELETE FROM
        __mj_BizAppsForms."FormDistributionRecipient"
    WHERE
        "ID" = p_ID;

    GET DIAGNOSTICS _v_row_count = ROW_COUNT;

    IF _v_row_count = 0 THEN
        RETURN QUERY SELECT NULL::UUID AS "_result_id";
    ELSE
        RETURN QUERY SELECT p_ID::UUID AS "_result_id";
    END IF;
END;
$$ LANGUAGE plpgsql;


-- ===================== Triggers =====================

CREATE OR REPLACE FUNCTION __mj_BizAppsForms."trgUpdateFormDistributionRecipient_func"()
RETURNS TRIGGER AS $$
BEGIN
    NEW."__mj_UpdatedAt" = NOW();
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS "trgUpdateFormDistributionRecipient" ON __mj_BizAppsForms."FormDistributionRecipient";
CREATE TRIGGER "trgUpdateFormDistributionRecipient"
    BEFORE UPDATE ON __mj_BizAppsForms."FormDistributionRecipient"
    FOR EACH ROW
    EXECUTE FUNCTION __mj_BizAppsForms."trgUpdateFormDistributionRecipient_func"();

CREATE OR REPLACE FUNCTION __mj_BizAppsForms."trgUpdateFormDistribution_func"()
RETURNS TRIGGER AS $$
BEGIN
    NEW."__mj_UpdatedAt" = NOW();
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS "trgUpdateFormDistribution" ON __mj_BizAppsForms."FormDistribution";
CREATE TRIGGER "trgUpdateFormDistribution"
    BEFORE UPDATE ON __mj_BizAppsForms."FormDistribution"
    FOR EACH ROW
    EXECUTE FUNCTION __mj_BizAppsForms."trgUpdateFormDistribution_func"();

CREATE OR REPLACE FUNCTION __mj_BizAppsForms."trgUpdateFormAutomationEvent_func"()
RETURNS TRIGGER AS $$
BEGIN
    NEW."__mj_UpdatedAt" = NOW();
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS "trgUpdateFormAutomationEvent" ON __mj_BizAppsForms."FormAutomationEvent";
CREATE TRIGGER "trgUpdateFormAutomationEvent"
    BEFORE UPDATE ON __mj_BizAppsForms."FormAutomationEvent"
    FOR EACH ROW
    EXECUTE FUNCTION __mj_BizAppsForms."trgUpdateFormAutomationEvent_func"();

CREATE OR REPLACE FUNCTION __mj_BizAppsForms."trgUpdateFormResponse_func"()
RETURNS TRIGGER AS $$
BEGIN
    NEW."__mj_UpdatedAt" = NOW();
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS "trgUpdateFormResponse" ON __mj_BizAppsForms."FormResponse";
CREATE TRIGGER "trgUpdateFormResponse"
    BEFORE UPDATE ON __mj_BizAppsForms."FormResponse"
    FOR EACH ROW
    EXECUTE FUNCTION __mj_BizAppsForms."trgUpdateFormResponse_func"();

CREATE OR REPLACE FUNCTION __mj_BizAppsForms."trgUpdateFormDistributionRecipient_func"()
RETURNS TRIGGER AS $$
BEGIN
    NEW."__mj_UpdatedAt" = NOW();
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS "trgUpdateFormDistributionRecipient" ON __mj_BizAppsForms."FormDistributionRecipient";
CREATE TRIGGER "trgUpdateFormDistributionRecipient"
    BEFORE UPDATE ON __mj_BizAppsForms."FormDistributionRecipient"
    FOR EACH ROW
    EXECUTE FUNCTION __mj_BizAppsForms."trgUpdateFormDistributionRecipient_func"();


-- ===================== Data (INSERT/UPDATE/DELETE) =====================

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM ${mjSchema}."Entity"
        WHERE "BaseTable" = 'FormDistributionRecipient' AND LOWER("SchemaName") = LOWER('__mj_BizAppsForms')
    ) THEN
        INSERT INTO ${mjSchema}."Entity" (
        "ID", "Name", "DisplayName", "Description", "NameSuffix", "BaseTable", "BaseView", "SchemaName",
        "IncludeInAPI", "AllowUserSearchAPI", "AllowCaching", "TrackRecordChanges", "AuditRecordAccess",
        "AuditViewRuns", "AllowAllRowsAPI", "AllowCreateAPI", "AllowUpdateAPI", "AllowDeleteAPI",
        "UserViewMaxRows", "__mj_CreatedAt", "__mj_UpdatedAt"
        )
        VALUES (
        '2f7db9c6-8f48-431e-84dc-15a204ab1e07',
        'MJ_BizApps_Forms: Form Distribution Recipients',
        'Form Distribution Recipients',
        'One person an Email distribution is sent to, with their personal link, the response they own and where they are in the invitation lifecycle',
        NULL, 'FormDistributionRecipient', 'vwFormDistributionRecipients', '__mj_BizAppsForms',
        TRUE, TRUE, FALSE, TRUE, FALSE, FALSE, FALSE, TRUE, TRUE, TRUE, 1000, NOW(), NOW()
        );
        
        INSERT INTO ${mjSchema}."ApplicationEntity" ("ApplicationID", "EntityID", "Sequence", "__mj_CreatedAt", "__mj_UpdatedAt")
        VALUES ('C2B2D4AF-0FC5-4301-A4FD-D59731AF33C8', '2f7db9c6-8f48-431e-84dc-15a204ab1e07',
        (SELECT COALESCE(MAX("Sequence"), 0) + 1 FROM ${mjSchema}."ApplicationEntity" WHERE "ApplicationID" = 'C2B2D4AF-0FC5-4301-A4FD-D59731AF33C8'),
        NOW(), NOW());
        
        -- "UI": read only. "Developer" and "Integration": full.
        INSERT INTO ${mjSchema}."EntityPermission" ("EntityID", "RoleID", "Type", "CanRead", "CanCreate", "CanUpdate", "CanDelete", "__mj_CreatedAt", "__mj_UpdatedAt")
        VALUES
        ('2f7db9c6-8f48-431e-84dc-15a204ab1e07', 'E0AFCCEC-6A37-EF11-86D4-000D3A4E707E', 'Allow', TRUE, FALSE, FALSE, FALSE, NOW(), NOW()),
        ('2f7db9c6-8f48-431e-84dc-15a204ab1e07', 'DEAFCCEC-6A37-EF11-86D4-000D3A4E707E', 'Allow', TRUE, TRUE, TRUE, TRUE, NOW(), NOW()),
        ('2f7db9c6-8f48-431e-84dc-15a204ab1e07', 'DFAFCCEC-6A37-EF11-86D4-000D3A4E707E', 'Allow', TRUE, TRUE, TRUE, TRUE, NOW(), NOW());
    END IF;
END $$;

/* SQL text to add special date field __mj_CreatedAt to entity __mj_BizAppsForms.FormDistributionRecipient */
UPDATE __mj_BizAppsForms."FormDistributionRecipient" SET "__mj_CreatedAt" = NOW() WHERE "__mj_CreatedAt" IS NULL;

/* SQL text to add special date field __mj_CreatedAt to entity __mj_BizAppsForms.FormDistributionRecipient */
ALTER TABLE __mj_BizAppsForms."FormDistributionRecipient" ALTER COLUMN "__mj_CreatedAt" SET NOT NULL;

ALTER TABLE __mj_BizAppsForms."FormDistributionRecipient"
  ALTER COLUMN "__mj_CreatedAt" SET DEFAULT NOW();

/* SQL text to add special date field __mj_UpdatedAt to entity __mj_BizAppsForms.FormDistributionRecipient */
UPDATE __mj_BizAppsForms."FormDistributionRecipient" SET "__mj_UpdatedAt" = NOW() WHERE "__mj_UpdatedAt" IS NULL;

/* SQL text to add special date field __mj_UpdatedAt to entity __mj_BizAppsForms.FormDistributionRecipient */
ALTER TABLE __mj_BizAppsForms."FormDistributionRecipient" ALTER COLUMN "__mj_UpdatedAt" SET NOT NULL;

ALTER TABLE __mj_BizAppsForms."FormDistributionRecipient"
  ALTER COLUMN "__mj_UpdatedAt" SET DEFAULT NOW();

DO $$
DECLARE
    v_RecipientEntityID UUID;
    v_PersonEntityID UUID;
BEGIN
    SELECT "ID" INTO v_RecipientEntityID
    FROM ${mjSchema}."Entity"
    WHERE "BaseTable" = 'FormDistributionRecipient' AND LOWER("SchemaName") = LOWER('__mj_BizAppsForms')
    LIMIT 1;
    IF v_RecipientEntityID IS NULL THEN
        RAISE EXCEPTION 'V202612021200: no Entity row for FormDistributionRecipient in this schema. Run the migrations in order.';
    END IF;

    SELECT "ID" INTO v_PersonEntityID
    FROM ${mjSchema}."Entity"
    WHERE "BaseTable" = 'Person' AND LOWER("SchemaName") = LOWER('__mj_BizAppsCommon')
    LIMIT 1;
    IF v_PersonEntityID IS NULL THEN
        RAISE EXCEPTION 'V202612021200: no Entity row for Person in this schema. Run the migrations in order.';
    END IF;







/* SQL text to insert 19 new entity field(s) */

      IF NOT EXISTS (SELECT 1 FROM ${mjSchema}."EntityField" WHERE "ID" = 'a895cdad-e364-4b7e-bc81-50bcaea6be7e' OR ("EntityID" = '1FC60BDA-25B8-473B-ACE5-1238670D3535' AND "Name" = 'ReminderIntervalDays')) THEN
         INSERT INTO ${mjSchema}."EntityField"
         (
            "ID",
            "EntityID",
            "Sequence",
            "Name",
            "DisplayName",
            "Description",
            "Type",
            "Length",
            "Precision",
            "Scale",
            "AllowsNull",
            "DefaultValue",
            "AutoIncrement",
            "AllowUpdateAPI",
            "IsVirtual",
            "IsComputed",
            "RelatedEntityID",
            "RelatedEntityFieldName",
            "IsNameField",
            "IncludeInUserSearchAPI",
            "IncludeRelatedEntityNameFieldInBaseView",
            "DefaultInView",
            "IsPrimaryKey",
            "IsUnique",
            "RelatedEntityDisplayType",
            "__mj_CreatedAt",
            "__mj_UpdatedAt"
         )
         VALUES
         (
            'a895cdad-e364-4b7e-bc81-50bcaea6be7e',
            '1FC60BDA-25B8-473B-ACE5-1238670D3535', -- Entity: MJ_BizApps_Forms: Form Distributions
            (SELECT COALESCE(MAX("Sequence"), 0) + 1 FROM ${mjSchema}."EntityField" WHERE "EntityID" = '1FC60BDA-25B8-473B-ACE5-1238670D3535'),
            'ReminderIntervalDays',
            'Reminder Interval Days',
            'Email distributions: days between reminders to recipients who have not submitted. NULL = no reminders',
            'int',
            4,
            10,
            0,
            TRUE,
            NULL,
            FALSE,
            TRUE,
            FALSE,
            FALSE,
            NULL,
            NULL,
            FALSE,
            FALSE,
            FALSE,
            FALSE,
            FALSE,
            FALSE,
            'Search',
            NOW(),
            NOW()
         );
      END IF;

      IF NOT EXISTS (SELECT 1 FROM ${mjSchema}."EntityField" WHERE "ID" = '4be9e81a-cc42-4c0a-921c-3f4bfd4a5f50' OR ("EntityID" = '1FC60BDA-25B8-473B-ACE5-1238670D3535' AND "Name" = 'MaxReminders')) THEN
         INSERT INTO ${mjSchema}."EntityField"
         (
            "ID",
            "EntityID",
            "Sequence",
            "Name",
            "DisplayName",
            "Description",
            "Type",
            "Length",
            "Precision",
            "Scale",
            "AllowsNull",
            "DefaultValue",
            "AutoIncrement",
            "AllowUpdateAPI",
            "IsVirtual",
            "IsComputed",
            "RelatedEntityID",
            "RelatedEntityFieldName",
            "IsNameField",
            "IncludeInUserSearchAPI",
            "IncludeRelatedEntityNameFieldInBaseView",
            "DefaultInView",
            "IsPrimaryKey",
            "IsUnique",
            "RelatedEntityDisplayType",
            "__mj_CreatedAt",
            "__mj_UpdatedAt"
         )
         VALUES
         (
            '4be9e81a-cc42-4c0a-921c-3f4bfd4a5f50',
            '1FC60BDA-25B8-473B-ACE5-1238670D3535', -- Entity: MJ_BizApps_Forms: Form Distributions
            (SELECT COALESCE(MAX("Sequence"), 0) + 1 FROM ${mjSchema}."EntityField" WHERE "EntityID" = '1FC60BDA-25B8-473B-ACE5-1238670D3535'),
            'MaxReminders',
            'Max Reminders',
            'Email distributions: the most reminders any one recipient is sent. 0 = no reminders',
            'int',
            4,
            10,
            0,
            FALSE,
            '(0)',
            FALSE,
            TRUE,
            FALSE,
            FALSE,
            NULL,
            NULL,
            FALSE,
            FALSE,
            FALSE,
            FALSE,
            FALSE,
            FALSE,
            'Search',
            NOW(),
            NOW()
         );
      END IF;

      IF NOT EXISTS (SELECT 1 FROM ${mjSchema}."EntityField" WHERE "ID" = '9ad5a968-06df-4ce6-8d3f-ade4a8b987b1' OR ("EntityID" = v_RecipientEntityID AND "Name" = 'ID')) THEN
         INSERT INTO ${mjSchema}."EntityField"
         (
            "ID",
            "EntityID",
            "Sequence",
            "Name",
            "DisplayName",
            "Description",
            "Type",
            "Length",
            "Precision",
            "Scale",
            "AllowsNull",
            "DefaultValue",
            "AutoIncrement",
            "AllowUpdateAPI",
            "IsVirtual",
            "IsComputed",
            "RelatedEntityID",
            "RelatedEntityFieldName",
            "IsNameField",
            "IncludeInUserSearchAPI",
            "IncludeRelatedEntityNameFieldInBaseView",
            "DefaultInView",
            "IsPrimaryKey",
            "IsUnique",
            "RelatedEntityDisplayType",
            "__mj_CreatedAt",
            "__mj_UpdatedAt"
         )
         VALUES
         (
            '9ad5a968-06df-4ce6-8d3f-ade4a8b987b1',
            v_RecipientEntityID, -- Entity: MJ_BizApps_Forms: Form Distribution Recipients
            (SELECT COALESCE(MAX("Sequence"), 0) + 1 FROM ${mjSchema}."EntityField" WHERE "EntityID" = v_RecipientEntityID),
            'ID',
            'ID',
            NULL,
            'uniqueidentifier',
            16,
            0,
            0,
            FALSE,
            'newsequentialid()',
            FALSE,
            FALSE,
            FALSE,
            FALSE,
            NULL,
            NULL,
            FALSE,
            FALSE,
            FALSE,
            FALSE,
            TRUE,
            TRUE,
            'Search',
            NOW(),
            NOW()
         );
      END IF;

      IF NOT EXISTS (SELECT 1 FROM ${mjSchema}."EntityField" WHERE "ID" = 'd202b133-81ad-41e5-84bd-d96869fbdc9c' OR ("EntityID" = v_RecipientEntityID AND "Name" = 'FormDistributionID')) THEN
         INSERT INTO ${mjSchema}."EntityField"
         (
            "ID",
            "EntityID",
            "Sequence",
            "Name",
            "DisplayName",
            "Description",
            "Type",
            "Length",
            "Precision",
            "Scale",
            "AllowsNull",
            "DefaultValue",
            "AutoIncrement",
            "AllowUpdateAPI",
            "IsVirtual",
            "IsComputed",
            "RelatedEntityID",
            "RelatedEntityFieldName",
            "IsNameField",
            "IncludeInUserSearchAPI",
            "IncludeRelatedEntityNameFieldInBaseView",
            "DefaultInView",
            "IsPrimaryKey",
            "IsUnique",
            "RelatedEntityDisplayType",
            "__mj_CreatedAt",
            "__mj_UpdatedAt"
         )
         VALUES
         (
            'd202b133-81ad-41e5-84bd-d96869fbdc9c',
            v_RecipientEntityID, -- Entity: MJ_BizApps_Forms: Form Distribution Recipients
            (SELECT COALESCE(MAX("Sequence"), 0) + 1 FROM ${mjSchema}."EntityField" WHERE "EntityID" = v_RecipientEntityID),
            'FormDistributionID',
            'Form Distribution ID',
            'The Email distribution this recipient belongs to',
            'uniqueidentifier',
            16,
            0,
            0,
            FALSE,
            NULL,
            FALSE,
            TRUE,
            FALSE,
            FALSE,
            '1FC60BDA-25B8-473B-ACE5-1238670D3535',
            'ID',
            FALSE,
            FALSE,
            TRUE,
            FALSE,
            FALSE,
            FALSE,
            'Search',
            NOW(),
            NOW()
         );
      END IF;

      IF NOT EXISTS (SELECT 1 FROM ${mjSchema}."EntityField" WHERE "ID" = 'cd706927-f35f-434d-ab10-d799c5c54403' OR ("EntityID" = v_RecipientEntityID AND "Name" = 'PersonID')) THEN
         INSERT INTO ${mjSchema}."EntityField"
         (
            "ID",
            "EntityID",
            "Sequence",
            "Name",
            "DisplayName",
            "Description",
            "Type",
            "Length",
            "Precision",
            "Scale",
            "AllowsNull",
            "DefaultValue",
            "AutoIncrement",
            "AllowUpdateAPI",
            "IsVirtual",
            "IsComputed",
            "RelatedEntityID",
            "RelatedEntityFieldName",
            "IsNameField",
            "IncludeInUserSearchAPI",
            "IncludeRelatedEntityNameFieldInBaseView",
            "DefaultInView",
            "IsPrimaryKey",
            "IsUnique",
            "RelatedEntityDisplayType",
            "__mj_CreatedAt",
            "__mj_UpdatedAt"
         )
         VALUES
         (
            'cd706927-f35f-434d-ab10-d799c5c54403',
            v_RecipientEntityID, -- Entity: MJ_BizApps_Forms: Form Distribution Recipients
            (SELECT COALESCE(MAX("Sequence"), 0) + 1 FROM ${mjSchema}."EntityField" WHERE "EntityID" = v_RecipientEntityID),
            'PersonID',
            'Person ID',
            'The bizapps-common Person this recipient is, when the host knows them; their responses are attributed to this person',
            'uniqueidentifier',
            16,
            0,
            0,
            TRUE,
            NULL,
            FALSE,
            TRUE,
            FALSE,
            FALSE,
            v_PersonEntityID,
            'ID',
            FALSE,
            FALSE,
            TRUE,
            FALSE,
            FALSE,
            FALSE,
            'Search',
            NOW(),
            NOW()
         );
      END IF;

      IF NOT EXISTS (SELECT 1 FROM ${mjSchema}."EntityField" WHERE "ID" = '979ca575-5f5f-464a-8682-e5765e198b1a' OR ("EntityID" = v_RecipientEntityID AND "Name" = 'Email')) THEN
         INSERT INTO ${mjSchema}."EntityField"
         (
            "ID",
            "EntityID",
            "Sequence",
            "Name",
            "DisplayName",
            "Description",
            "Type",
            "Length",
            "Precision",
            "Scale",
            "AllowsNull",
            "DefaultValue",
            "AutoIncrement",
            "AllowUpdateAPI",
            "IsVirtual",
            "IsComputed",
            "RelatedEntityID",
            "RelatedEntityFieldName",
            "IsNameField",
            "IncludeInUserSearchAPI",
            "IncludeRelatedEntityNameFieldInBaseView",
            "DefaultInView",
            "IsPrimaryKey",
            "IsUnique",
            "RelatedEntityDisplayType",
            "__mj_CreatedAt",
            "__mj_UpdatedAt"
         )
         VALUES
         (
            '979ca575-5f5f-464a-8682-e5765e198b1a',
            v_RecipientEntityID, -- Entity: MJ_BizApps_Forms: Form Distribution Recipients
            (SELECT COALESCE(MAX("Sequence"), 0) + 1 FROM ${mjSchema}."EntityField" WHERE "EntityID" = v_RecipientEntityID),
            'Email',
            'Email',
            'The address the invitation and reminders go to; unique within the distribution, so adding it twice is a no-op',
            'nvarchar',
            640,
            0,
            0,
            FALSE,
            NULL,
            FALSE,
            TRUE,
            FALSE,
            FALSE,
            NULL,
            NULL,
            FALSE,
            FALSE,
            FALSE,
            TRUE,
            FALSE,
            FALSE,
            'Search',
            NOW(),
            NOW()
         );
      END IF;

      IF NOT EXISTS (SELECT 1 FROM ${mjSchema}."EntityField" WHERE "ID" = '5503dd2c-341d-4656-82e1-aa5278745682' OR ("EntityID" = v_RecipientEntityID AND "Name" = 'Name')) THEN
         INSERT INTO ${mjSchema}."EntityField"
         (
            "ID",
            "EntityID",
            "Sequence",
            "Name",
            "DisplayName",
            "Description",
            "Type",
            "Length",
            "Precision",
            "Scale",
            "AllowsNull",
            "DefaultValue",
            "AutoIncrement",
            "AllowUpdateAPI",
            "IsVirtual",
            "IsComputed",
            "RelatedEntityID",
            "RelatedEntityFieldName",
            "IsNameField",
            "IncludeInUserSearchAPI",
            "IncludeRelatedEntityNameFieldInBaseView",
            "DefaultInView",
            "IsPrimaryKey",
            "IsUnique",
            "RelatedEntityDisplayType",
            "__mj_CreatedAt",
            "__mj_UpdatedAt"
         )
         VALUES
         (
            '5503dd2c-341d-4656-82e1-aa5278745682',
            v_RecipientEntityID, -- Entity: MJ_BizApps_Forms: Form Distribution Recipients
            (SELECT COALESCE(MAX("Sequence"), 0) + 1 FROM ${mjSchema}."EntityField" WHERE "EntityID" = v_RecipientEntityID),
            'Name',
            'Name',
            'The name used to greet the recipient in emails',
            'nvarchar',
            600,
            0,
            0,
            TRUE,
            NULL,
            FALSE,
            TRUE,
            FALSE,
            FALSE,
            NULL,
            NULL,
            TRUE,
            TRUE,
            FALSE,
            TRUE,
            FALSE,
            FALSE,
            'Search',
            NOW(),
            NOW()
         );
      END IF;

      IF NOT EXISTS (SELECT 1 FROM ${mjSchema}."EntityField" WHERE "ID" = '19382fee-8e03-4bef-a430-789ce1f4cb5e' OR ("EntityID" = v_RecipientEntityID AND "Name" = 'ExternalKey')) THEN
         INSERT INTO ${mjSchema}."EntityField"
         (
            "ID",
            "EntityID",
            "Sequence",
            "Name",
            "DisplayName",
            "Description",
            "Type",
            "Length",
            "Precision",
            "Scale",
            "AllowsNull",
            "DefaultValue",
            "AutoIncrement",
            "AllowUpdateAPI",
            "IsVirtual",
            "IsComputed",
            "RelatedEntityID",
            "RelatedEntityFieldName",
            "IsNameField",
            "IncludeInUserSearchAPI",
            "IncludeRelatedEntityNameFieldInBaseView",
            "DefaultInView",
            "IsPrimaryKey",
            "IsUnique",
            "RelatedEntityDisplayType",
            "__mj_CreatedAt",
            "__mj_UpdatedAt"
         )
         VALUES
         (
            '19382fee-8e03-4bef-a430-789ce1f4cb5e',
            v_RecipientEntityID, -- Entity: MJ_BizApps_Forms: Form Distribution Recipients
            (SELECT COALESCE(MAX("Sequence"), 0) + 1 FROM ${mjSchema}."EntityField" WHERE "EntityID" = v_RecipientEntityID),
            'ExternalKey',
            'External Key',
            'The caller''s own identifier for this recipient (for example a member or CRM contact id); opaque to Forms',
            'nvarchar',
            400,
            0,
            0,
            TRUE,
            NULL,
            FALSE,
            TRUE,
            FALSE,
            FALSE,
            NULL,
            NULL,
            FALSE,
            FALSE,
            FALSE,
            FALSE,
            FALSE,
            FALSE,
            'Search',
            NOW(),
            NOW()
         );
      END IF;

      IF NOT EXISTS (SELECT 1 FROM ${mjSchema}."EntityField" WHERE "ID" = '52c3b723-898d-452f-ad5c-f937f22c681e' OR ("EntityID" = v_RecipientEntityID AND "Name" = 'Status')) THEN
         INSERT INTO ${mjSchema}."EntityField"
         (
            "ID",
            "EntityID",
            "Sequence",
            "Name",
            "DisplayName",
            "Description",
            "Type",
            "Length",
            "Precision",
            "Scale",
            "AllowsNull",
            "DefaultValue",
            "AutoIncrement",
            "AllowUpdateAPI",
            "IsVirtual",
            "IsComputed",
            "RelatedEntityID",
            "RelatedEntityFieldName",
            "IsNameField",
            "IncludeInUserSearchAPI",
            "IncludeRelatedEntityNameFieldInBaseView",
            "DefaultInView",
            "IsPrimaryKey",
            "IsUnique",
            "RelatedEntityDisplayType",
            "__mj_CreatedAt",
            "__mj_UpdatedAt"
         )
         VALUES
         (
            '52c3b723-898d-452f-ad5c-f937f22c681e',
            v_RecipientEntityID, -- Entity: MJ_BizApps_Forms: Form Distribution Recipients
            (SELECT COALESCE(MAX("Sequence"), 0) + 1 FROM ${mjSchema}."EntityField" WHERE "EntityID" = v_RecipientEntityID),
            'Status',
            'Status',
            'Where the recipient is: Pending (not yet invited), Invited, Opened, Started, Submitted, or the terminal Bounced, Declined or Revoked. Moves forward only',
            'nvarchar',
            40,
            0,
            0,
            FALSE,
            'Pending',
            FALSE,
            TRUE,
            FALSE,
            FALSE,
            NULL,
            NULL,
            FALSE,
            FALSE,
            FALSE,
            FALSE,
            FALSE,
            FALSE,
            'Search',
            NOW(),
            NOW()
         );
      END IF;

      IF NOT EXISTS (SELECT 1 FROM ${mjSchema}."EntityField" WHERE "ID" = 'fc1e79a1-bf6f-46af-aa57-e0bb95ed22f1' OR ("EntityID" = v_RecipientEntityID AND "Name" = 'MagicLinkInviteID')) THEN
         INSERT INTO ${mjSchema}."EntityField"
         (
            "ID",
            "EntityID",
            "Sequence",
            "Name",
            "DisplayName",
            "Description",
            "Type",
            "Length",
            "Precision",
            "Scale",
            "AllowsNull",
            "DefaultValue",
            "AutoIncrement",
            "AllowUpdateAPI",
            "IsVirtual",
            "IsComputed",
            "RelatedEntityID",
            "RelatedEntityFieldName",
            "IsNameField",
            "IncludeInUserSearchAPI",
            "IncludeRelatedEntityNameFieldInBaseView",
            "DefaultInView",
            "IsPrimaryKey",
            "IsUnique",
            "RelatedEntityDisplayType",
            "__mj_CreatedAt",
            "__mj_UpdatedAt"
         )
         VALUES
         (
            'fc1e79a1-bf6f-46af-aa57-e0bb95ed22f1',
            v_RecipientEntityID, -- Entity: MJ_BizApps_Forms: Form Distribution Recipients
            (SELECT COALESCE(MAX("Sequence"), 0) + 1 FROM ${mjSchema}."EntityField" WHERE "EntityID" = v_RecipientEntityID),
            'MagicLinkInviteID',
            'Magic Link Invite ID',
            'The core magic-link invite behind the personal link, scoped to this recipient (its ResourceID is this row''s ID). Written only by the recipient invitation flow',
            'uniqueidentifier',
            16,
            0,
            0,
            TRUE,
            NULL,
            FALSE,
            TRUE,
            FALSE,
            FALSE,
            NULL,
            NULL,
            FALSE,
            FALSE,
            FALSE,
            FALSE,
            FALSE,
            FALSE,
            'Search',
            NOW(),
            NOW()
         );
      END IF;

      IF NOT EXISTS (SELECT 1 FROM ${mjSchema}."EntityField" WHERE "ID" = '40abcc84-6c45-4255-a316-22f2a088e58b' OR ("EntityID" = v_RecipientEntityID AND "Name" = 'InviteToken')) THEN
         INSERT INTO ${mjSchema}."EntityField"
         (
            "ID",
            "EntityID",
            "Sequence",
            "Name",
            "DisplayName",
            "Description",
            "Type",
            "Length",
            "Precision",
            "Scale",
            "AllowsNull",
            "DefaultValue",
            "AutoIncrement",
            "AllowUpdateAPI",
            "IsVirtual",
            "IsComputed",
            "RelatedEntityID",
            "RelatedEntityFieldName",
            "IsNameField",
            "IncludeInUserSearchAPI",
            "IncludeRelatedEntityNameFieldInBaseView",
            "DefaultInView",
            "IsPrimaryKey",
            "IsUnique",
            "RelatedEntityDisplayType",
            "__mj_CreatedAt",
            "__mj_UpdatedAt"
         )
         VALUES
         (
            '40abcc84-6c45-4255-a316-22f2a088e58b',
            v_RecipientEntityID, -- Entity: MJ_BizApps_Forms: Form Distribution Recipients
            (SELECT COALESCE(MAX("Sequence"), 0) + 1 FROM ${mjSchema}."EntityField" WHERE "EntityID" = v_RecipientEntityID),
            'InviteToken',
            'Invite Token',
            'The raw personal-link token, kept (as FormDistribution.PublicLinkToken is) so reminders and copy-link hand out the same link as the first invitation. Replaced only by an explicit reissue',
            'nvarchar',
            400,
            0,
            0,
            TRUE,
            NULL,
            FALSE,
            TRUE,
            FALSE,
            FALSE,
            NULL,
            NULL,
            FALSE,
            FALSE,
            FALSE,
            FALSE,
            FALSE,
            FALSE,
            'Search',
            NOW(),
            NOW()
         );
      END IF;

      IF NOT EXISTS (SELECT 1 FROM ${mjSchema}."EntityField" WHERE "ID" = 'e226a53c-3c3d-40df-9dac-fa57541503ee' OR ("EntityID" = v_RecipientEntityID AND "Name" = 'FormResponseID')) THEN
         INSERT INTO ${mjSchema}."EntityField"
         (
            "ID",
            "EntityID",
            "Sequence",
            "Name",
            "DisplayName",
            "Description",
            "Type",
            "Length",
            "Precision",
            "Scale",
            "AllowsNull",
            "DefaultValue",
            "AutoIncrement",
            "AllowUpdateAPI",
            "IsVirtual",
            "IsComputed",
            "RelatedEntityID",
            "RelatedEntityFieldName",
            "IsNameField",
            "IncludeInUserSearchAPI",
            "IncludeRelatedEntityNameFieldInBaseView",
            "DefaultInView",
            "IsPrimaryKey",
            "IsUnique",
            "RelatedEntityDisplayType",
            "__mj_CreatedAt",
            "__mj_UpdatedAt"
         )
         VALUES
         (
            'e226a53c-3c3d-40df-9dac-fa57541503ee',
            v_RecipientEntityID, -- Entity: MJ_BizApps_Forms: Form Distribution Recipients
            (SELECT COALESCE(MAX("Sequence"), 0) + 1 FROM ${mjSchema}."EntityField" WHERE "EntityID" = v_RecipientEntityID),
            'FormResponseID',
            'Form Response ID',
            'The one response this recipient owns, linked by their first save; any device opening their link resumes it',
            'uniqueidentifier',
            16,
            0,
            0,
            TRUE,
            NULL,
            FALSE,
            TRUE,
            FALSE,
            FALSE,
            '63600739-7165-4BDC-B7D7-19A1B1951DFA',
            'ID',
            FALSE,
            FALSE,
            FALSE,
            FALSE,
            FALSE,
            FALSE,
            'Search',
            NOW(),
            NOW()
         );
      END IF;

      IF NOT EXISTS (SELECT 1 FROM ${mjSchema}."EntityField" WHERE "ID" = '9a960a75-7868-4ba3-b35b-34583bafc087' OR ("EntityID" = v_RecipientEntityID AND "Name" = 'InvitedAt')) THEN
         INSERT INTO ${mjSchema}."EntityField"
         (
            "ID",
            "EntityID",
            "Sequence",
            "Name",
            "DisplayName",
            "Description",
            "Type",
            "Length",
            "Precision",
            "Scale",
            "AllowsNull",
            "DefaultValue",
            "AutoIncrement",
            "AllowUpdateAPI",
            "IsVirtual",
            "IsComputed",
            "RelatedEntityID",
            "RelatedEntityFieldName",
            "IsNameField",
            "IncludeInUserSearchAPI",
            "IncludeRelatedEntityNameFieldInBaseView",
            "DefaultInView",
            "IsPrimaryKey",
            "IsUnique",
            "RelatedEntityDisplayType",
            "__mj_CreatedAt",
            "__mj_UpdatedAt"
         )
         VALUES
         (
            '9a960a75-7868-4ba3-b35b-34583bafc087',
            v_RecipientEntityID, -- Entity: MJ_BizApps_Forms: Form Distribution Recipients
            (SELECT COALESCE(MAX("Sequence"), 0) + 1 FROM ${mjSchema}."EntityField" WHERE "EntityID" = v_RecipientEntityID),
            'InvitedAt',
            'Invited At',
            'When the recipient was first invited',
            'datetimeoffset',
            10,
            34,
            7,
            TRUE,
            NULL,
            FALSE,
            TRUE,
            FALSE,
            FALSE,
            NULL,
            NULL,
            FALSE,
            FALSE,
            FALSE,
            FALSE,
            FALSE,
            FALSE,
            'Search',
            NOW(),
            NOW()
         );
      END IF;

      IF NOT EXISTS (SELECT 1 FROM ${mjSchema}."EntityField" WHERE "ID" = '804eeed9-d75f-4fe2-822d-f15b3a3ab0b0' OR ("EntityID" = v_RecipientEntityID AND "Name" = 'OpenedAt')) THEN
         INSERT INTO ${mjSchema}."EntityField"
         (
            "ID",
            "EntityID",
            "Sequence",
            "Name",
            "DisplayName",
            "Description",
            "Type",
            "Length",
            "Precision",
            "Scale",
            "AllowsNull",
            "DefaultValue",
            "AutoIncrement",
            "AllowUpdateAPI",
            "IsVirtual",
            "IsComputed",
            "RelatedEntityID",
            "RelatedEntityFieldName",
            "IsNameField",
            "IncludeInUserSearchAPI",
            "IncludeRelatedEntityNameFieldInBaseView",
            "DefaultInView",
            "IsPrimaryKey",
            "IsUnique",
            "RelatedEntityDisplayType",
            "__mj_CreatedAt",
            "__mj_UpdatedAt"
         )
         VALUES
         (
            '804eeed9-d75f-4fe2-822d-f15b3a3ab0b0',
            v_RecipientEntityID, -- Entity: MJ_BizApps_Forms: Form Distribution Recipients
            (SELECT COALESCE(MAX("Sequence"), 0) + 1 FROM ${mjSchema}."EntityField" WHERE "EntityID" = v_RecipientEntityID),
            'OpenedAt',
            'Opened At',
            'When the recipient first opened the form through their link',
            'datetimeoffset',
            10,
            34,
            7,
            TRUE,
            NULL,
            FALSE,
            TRUE,
            FALSE,
            FALSE,
            NULL,
            NULL,
            FALSE,
            FALSE,
            FALSE,
            FALSE,
            FALSE,
            FALSE,
            'Search',
            NOW(),
            NOW()
         );
      END IF;

      IF NOT EXISTS (SELECT 1 FROM ${mjSchema}."EntityField" WHERE "ID" = '19a27062-3f84-486e-b319-d52062fca83c' OR ("EntityID" = v_RecipientEntityID AND "Name" = 'StartedAt')) THEN
         INSERT INTO ${mjSchema}."EntityField"
         (
            "ID",
            "EntityID",
            "Sequence",
            "Name",
            "DisplayName",
            "Description",
            "Type",
            "Length",
            "Precision",
            "Scale",
            "AllowsNull",
            "DefaultValue",
            "AutoIncrement",
            "AllowUpdateAPI",
            "IsVirtual",
            "IsComputed",
            "RelatedEntityID",
            "RelatedEntityFieldName",
            "IsNameField",
            "IncludeInUserSearchAPI",
            "IncludeRelatedEntityNameFieldInBaseView",
            "DefaultInView",
            "IsPrimaryKey",
            "IsUnique",
            "RelatedEntityDisplayType",
            "__mj_CreatedAt",
            "__mj_UpdatedAt"
         )
         VALUES
         (
            '19a27062-3f84-486e-b319-d52062fca83c',
            v_RecipientEntityID, -- Entity: MJ_BizApps_Forms: Form Distribution Recipients
            (SELECT COALESCE(MAX("Sequence"), 0) + 1 FROM ${mjSchema}."EntityField" WHERE "EntityID" = v_RecipientEntityID),
            'StartedAt',
            'Started At',
            'When the recipient first saved an answer',
            'datetimeoffset',
            10,
            34,
            7,
            TRUE,
            NULL,
            FALSE,
            TRUE,
            FALSE,
            FALSE,
            NULL,
            NULL,
            FALSE,
            FALSE,
            FALSE,
            FALSE,
            FALSE,
            FALSE,
            'Search',
            NOW(),
            NOW()
         );
      END IF;

      IF NOT EXISTS (SELECT 1 FROM ${mjSchema}."EntityField" WHERE "ID" = 'f04dec7a-a7e5-4503-af47-ddf50f860660' OR ("EntityID" = v_RecipientEntityID AND "Name" = 'SubmittedAt')) THEN
         INSERT INTO ${mjSchema}."EntityField"
         (
            "ID",
            "EntityID",
            "Sequence",
            "Name",
            "DisplayName",
            "Description",
            "Type",
            "Length",
            "Precision",
            "Scale",
            "AllowsNull",
            "DefaultValue",
            "AutoIncrement",
            "AllowUpdateAPI",
            "IsVirtual",
            "IsComputed",
            "RelatedEntityID",
            "RelatedEntityFieldName",
            "IsNameField",
            "IncludeInUserSearchAPI",
            "IncludeRelatedEntityNameFieldInBaseView",
            "DefaultInView",
            "IsPrimaryKey",
            "IsUnique",
            "RelatedEntityDisplayType",
            "__mj_CreatedAt",
            "__mj_UpdatedAt"
         )
         VALUES
         (
            'f04dec7a-a7e5-4503-af47-ddf50f860660',
            v_RecipientEntityID, -- Entity: MJ_BizApps_Forms: Form Distribution Recipients
            (SELECT COALESCE(MAX("Sequence"), 0) + 1 FROM ${mjSchema}."EntityField" WHERE "EntityID" = v_RecipientEntityID),
            'SubmittedAt',
            'Submitted At',
            'When the recipient first submitted their response',
            'datetimeoffset',
            10,
            34,
            7,
            TRUE,
            NULL,
            FALSE,
            TRUE,
            FALSE,
            FALSE,
            NULL,
            NULL,
            FALSE,
            FALSE,
            FALSE,
            FALSE,
            FALSE,
            FALSE,
            'Search',
            NOW(),
            NOW()
         );
      END IF;

      IF NOT EXISTS (SELECT 1 FROM ${mjSchema}."EntityField" WHERE "ID" = '25b04edc-7b72-46e7-8017-8f213db51dc5' OR ("EntityID" = v_RecipientEntityID AND "Name" = 'LastReminderAt')) THEN
         INSERT INTO ${mjSchema}."EntityField"
         (
            "ID",
            "EntityID",
            "Sequence",
            "Name",
            "DisplayName",
            "Description",
            "Type",
            "Length",
            "Precision",
            "Scale",
            "AllowsNull",
            "DefaultValue",
            "AutoIncrement",
            "AllowUpdateAPI",
            "IsVirtual",
            "IsComputed",
            "RelatedEntityID",
            "RelatedEntityFieldName",
            "IsNameField",
            "IncludeInUserSearchAPI",
            "IncludeRelatedEntityNameFieldInBaseView",
            "DefaultInView",
            "IsPrimaryKey",
            "IsUnique",
            "RelatedEntityDisplayType",
            "__mj_CreatedAt",
            "__mj_UpdatedAt"
         )
         VALUES
         (
            '25b04edc-7b72-46e7-8017-8f213db51dc5',
            v_RecipientEntityID, -- Entity: MJ_BizApps_Forms: Form Distribution Recipients
            (SELECT COALESCE(MAX("Sequence"), 0) + 1 FROM ${mjSchema}."EntityField" WHERE "EntityID" = v_RecipientEntityID),
            'LastReminderAt',
            'Last Reminder At',
            'When the last reminder was sent; the next is due ReminderIntervalDays after it',
            'datetimeoffset',
            10,
            34,
            7,
            TRUE,
            NULL,
            FALSE,
            TRUE,
            FALSE,
            FALSE,
            NULL,
            NULL,
            FALSE,
            FALSE,
            FALSE,
            FALSE,
            FALSE,
            FALSE,
            'Search',
            NOW(),
            NOW()
         );
      END IF;

      IF NOT EXISTS (SELECT 1 FROM ${mjSchema}."EntityField" WHERE "ID" = '1e2e9ae4-9ac9-490d-b925-1d89729359d6' OR ("EntityID" = v_RecipientEntityID AND "Name" = 'ReminderCount')) THEN
         INSERT INTO ${mjSchema}."EntityField"
         (
            "ID",
            "EntityID",
            "Sequence",
            "Name",
            "DisplayName",
            "Description",
            "Type",
            "Length",
            "Precision",
            "Scale",
            "AllowsNull",
            "DefaultValue",
            "AutoIncrement",
            "AllowUpdateAPI",
            "IsVirtual",
            "IsComputed",
            "RelatedEntityID",
            "RelatedEntityFieldName",
            "IsNameField",
            "IncludeInUserSearchAPI",
            "IncludeRelatedEntityNameFieldInBaseView",
            "DefaultInView",
            "IsPrimaryKey",
            "IsUnique",
            "RelatedEntityDisplayType",
            "__mj_CreatedAt",
            "__mj_UpdatedAt"
         )
         VALUES
         (
            '1e2e9ae4-9ac9-490d-b925-1d89729359d6',
            v_RecipientEntityID, -- Entity: MJ_BizApps_Forms: Form Distribution Recipients
            (SELECT COALESCE(MAX("Sequence"), 0) + 1 FROM ${mjSchema}."EntityField" WHERE "EntityID" = v_RecipientEntityID),
            'ReminderCount',
            'Reminder Count',
            'How many reminders have been sent; reminders stop at the distribution''s MaxReminders',
            'int',
            4,
            10,
            0,
            FALSE,
            '(0)',
            FALSE,
            TRUE,
            FALSE,
            FALSE,
            NULL,
            NULL,
            FALSE,
            FALSE,
            FALSE,
            FALSE,
            FALSE,
            FALSE,
            'Search',
            NOW(),
            NOW()
         );
      END IF;

      IF NOT EXISTS (SELECT 1 FROM ${mjSchema}."EntityField" WHERE "ID" = 'ea77feda-912e-4682-b762-e282e3162cb9' OR ("EntityID" = v_RecipientEntityID AND "Name" = 'LastSendError')) THEN
         INSERT INTO ${mjSchema}."EntityField"
         (
            "ID",
            "EntityID",
            "Sequence",
            "Name",
            "DisplayName",
            "Description",
            "Type",
            "Length",
            "Precision",
            "Scale",
            "AllowsNull",
            "DefaultValue",
            "AutoIncrement",
            "AllowUpdateAPI",
            "IsVirtual",
            "IsComputed",
            "RelatedEntityID",
            "RelatedEntityFieldName",
            "IsNameField",
            "IncludeInUserSearchAPI",
            "IncludeRelatedEntityNameFieldInBaseView",
            "DefaultInView",
            "IsPrimaryKey",
            "IsUnique",
            "RelatedEntityDisplayType",
            "__mj_CreatedAt",
            "__mj_UpdatedAt"
         )
         VALUES
         (
            'ea77feda-912e-4682-b762-e282e3162cb9',
            v_RecipientEntityID, -- Entity: MJ_BizApps_Forms: Form Distribution Recipients
            (SELECT COALESCE(MAX("Sequence"), 0) + 1 FROM ${mjSchema}."EntityField" WHERE "EntityID" = v_RecipientEntityID),
            'LastSendError',
            'Last Send Error',
            'Why the last invitation or reminder email failed to send; cleared by the next successful send',
            'nvarchar',
            -1,
            0,
            0,
            TRUE,
            NULL,
            FALSE,
            TRUE,
            FALSE,
            FALSE,
            NULL,
            NULL,
            FALSE,
            FALSE,
            FALSE,
            FALSE,
            FALSE,
            FALSE,
            'Search',
            NOW(),
            NOW()
         );
      END IF;

/* SQL text to sync entity unique keys (2 added, 0 updated, 0 removed) */
IF NOT EXISTS (SELECT 1 FROM ${mjSchema}."EntityUniqueKey" WHERE "ID" = 'f5ca0fc4-424d-4edf-befd-04ad0f86117a' OR ("EntityID" = v_RecipientEntityID AND "Name" = 'UQ_FormDistributionRecipient_Email')) THEN
    INSERT INTO ${mjSchema}."EntityUniqueKey" ("ID", "EntityID", "Name", "FieldNames", "FilterDefinition") VALUES ('f5ca0fc4-424d-4edf-befd-04ad0f86117a', v_RecipientEntityID, 'UQ_FormDistributionRecipient_Email', 'FormDistributionID,Email', NULL);
END IF;
IF NOT EXISTS (SELECT 1 FROM ${mjSchema}."EntityUniqueKey" WHERE "ID" = '93616996-5117-456e-bfc9-0514915f2316' OR ("EntityID" = v_RecipientEntityID AND "Name" = 'UX_FormDistributionRecipient_Response')) THEN
    INSERT INTO ${mjSchema}."EntityUniqueKey" ("ID", "EntityID", "Name", "FieldNames", "FilterDefinition") VALUES ('93616996-5117-456e-bfc9-0514915f2316', v_RecipientEntityID, 'UX_FormDistributionRecipient_Response', 'FormResponseID', '("FormResponseID" IS NOT NULL)');
END IF;

/* SQL text to sync 8 entity field value row(s) for entity field ID 52C3B723-898D-452F-AD5C-F937F22C681E */
IF NOT EXISTS (SELECT 1 FROM ${mjSchema}."EntityFieldValue" WHERE "ID" = '269c3707-7ac4-4a31-afbd-a5461bd27aad' OR ("EntityFieldID" = '52C3B723-898D-452F-AD5C-F937F22C681E' AND "Value" = 'Bounced')) THEN
    INSERT INTO ${mjSchema}."EntityFieldValue" ("ID", "EntityFieldID", "Sequence", "Value", "Code", "Source", "__mj_CreatedAt", "__mj_UpdatedAt")
    VALUES ('269c3707-7ac4-4a31-afbd-a5461bd27aad', '52C3B723-898D-452F-AD5C-F937F22C681E', 1, 'Bounced', 'Bounced', 'Check', NOW(), NOW());
END IF;
IF NOT EXISTS (SELECT 1 FROM ${mjSchema}."EntityFieldValue" WHERE "ID" = '3e35bad0-f2da-4d35-95fc-ec914c9039fa' OR ("EntityFieldID" = '52C3B723-898D-452F-AD5C-F937F22C681E' AND "Value" = 'Declined')) THEN
    INSERT INTO ${mjSchema}."EntityFieldValue" ("ID", "EntityFieldID", "Sequence", "Value", "Code", "Source", "__mj_CreatedAt", "__mj_UpdatedAt")
    VALUES ('3e35bad0-f2da-4d35-95fc-ec914c9039fa', '52C3B723-898D-452F-AD5C-F937F22C681E', 2, 'Declined', 'Declined', 'Check', NOW(), NOW());
END IF;
IF NOT EXISTS (SELECT 1 FROM ${mjSchema}."EntityFieldValue" WHERE "ID" = 'af76804f-c82f-471b-b403-3b0f16d71889' OR ("EntityFieldID" = '52C3B723-898D-452F-AD5C-F937F22C681E' AND "Value" = 'Invited')) THEN
    INSERT INTO ${mjSchema}."EntityFieldValue" ("ID", "EntityFieldID", "Sequence", "Value", "Code", "Source", "__mj_CreatedAt", "__mj_UpdatedAt")
    VALUES ('af76804f-c82f-471b-b403-3b0f16d71889', '52C3B723-898D-452F-AD5C-F937F22C681E', 3, 'Invited', 'Invited', 'Check', NOW(), NOW());
END IF;
IF NOT EXISTS (SELECT 1 FROM ${mjSchema}."EntityFieldValue" WHERE "ID" = 'cdf8a518-4e76-4045-9a93-1ab81c010f76' OR ("EntityFieldID" = '52C3B723-898D-452F-AD5C-F937F22C681E' AND "Value" = 'Opened')) THEN
    INSERT INTO ${mjSchema}."EntityFieldValue" ("ID", "EntityFieldID", "Sequence", "Value", "Code", "Source", "__mj_CreatedAt", "__mj_UpdatedAt")
    VALUES ('cdf8a518-4e76-4045-9a93-1ab81c010f76', '52C3B723-898D-452F-AD5C-F937F22C681E', 4, 'Opened', 'Opened', 'Check', NOW(), NOW());
END IF;
IF NOT EXISTS (SELECT 1 FROM ${mjSchema}."EntityFieldValue" WHERE "ID" = '2848dc37-2e53-4913-b8d0-b169c1ba5900' OR ("EntityFieldID" = '52C3B723-898D-452F-AD5C-F937F22C681E' AND "Value" = 'Pending')) THEN
    INSERT INTO ${mjSchema}."EntityFieldValue" ("ID", "EntityFieldID", "Sequence", "Value", "Code", "Source", "__mj_CreatedAt", "__mj_UpdatedAt")
    VALUES ('2848dc37-2e53-4913-b8d0-b169c1ba5900', '52C3B723-898D-452F-AD5C-F937F22C681E', 5, 'Pending', 'Pending', 'Check', NOW(), NOW());
END IF;
IF NOT EXISTS (SELECT 1 FROM ${mjSchema}."EntityFieldValue" WHERE "ID" = 'cd4c95b6-50fe-400b-950c-33f37d94f92f' OR ("EntityFieldID" = '52C3B723-898D-452F-AD5C-F937F22C681E' AND "Value" = 'Revoked')) THEN
    INSERT INTO ${mjSchema}."EntityFieldValue" ("ID", "EntityFieldID", "Sequence", "Value", "Code", "Source", "__mj_CreatedAt", "__mj_UpdatedAt")
    VALUES ('cd4c95b6-50fe-400b-950c-33f37d94f92f', '52C3B723-898D-452F-AD5C-F937F22C681E', 6, 'Revoked', 'Revoked', 'Check', NOW(), NOW());
END IF;
IF NOT EXISTS (SELECT 1 FROM ${mjSchema}."EntityFieldValue" WHERE "ID" = '1adc184a-ab15-453f-a89f-55f8aac53089' OR ("EntityFieldID" = '52C3B723-898D-452F-AD5C-F937F22C681E' AND "Value" = 'Started')) THEN
    INSERT INTO ${mjSchema}."EntityFieldValue" ("ID", "EntityFieldID", "Sequence", "Value", "Code", "Source", "__mj_CreatedAt", "__mj_UpdatedAt")
    VALUES ('1adc184a-ab15-453f-a89f-55f8aac53089', '52C3B723-898D-452F-AD5C-F937F22C681E', 7, 'Started', 'Started', 'Check', NOW(), NOW());
END IF;
IF NOT EXISTS (SELECT 1 FROM ${mjSchema}."EntityFieldValue" WHERE "ID" = '73865e66-a128-407e-a322-3f4e0dfe6499' OR ("EntityFieldID" = '52C3B723-898D-452F-AD5C-F937F22C681E' AND "Value" = 'Submitted')) THEN
    INSERT INTO ${mjSchema}."EntityFieldValue" ("ID", "EntityFieldID", "Sequence", "Value", "Code", "Source", "__mj_CreatedAt", "__mj_UpdatedAt")
    VALUES ('73865e66-a128-407e-a322-3f4e0dfe6499', '52C3B723-898D-452F-AD5C-F937F22C681E', 8, 'Submitted', 'Submitted', 'Check', NOW(), NOW());
END IF;

/* SQL text to update ValueListType for entity field ID 52C3B723-898D-452F-AD5C-F937F22C681E */
UPDATE ${mjSchema}."EntityField" SET "ValueListType"='List' WHERE "ID"='52C3B723-898D-452F-AD5C-F937F22C681E';


/* Create Entity Relationship: MJ_BizApps_Forms: Form Distributions -> MJ_BizApps_Forms: Form Distribution Recipients (One To Many via FormDistributionID) */
   IF NOT EXISTS (
      SELECT 1 FROM ${mjSchema}."EntityRelationship" WHERE "ID" = '25058b9c-7e28-4179-8180-15456cdd0238' OR ("EntityID" = '1FC60BDA-25B8-473B-ACE5-1238670D3535' AND "RelatedEntityID" = v_RecipientEntityID AND "RelatedEntityJoinField" = 'FormDistributionID')
   ) THEN
      INSERT INTO ${mjSchema}."EntityRelationship" ("ID", "EntityID", "RelatedEntityID", "RelatedEntityJoinField", "Type", "BundleInAPI", "DisplayInForm", "Sequence", "__mj_CreatedAt", "__mj_UpdatedAt")
                    VALUES ('25058b9c-7e28-4179-8180-15456cdd0238', '1FC60BDA-25B8-473B-ACE5-1238670D3535', v_RecipientEntityID, 'FormDistributionID', 'One To Many', TRUE, TRUE, 3, NOW(), NOW());
   END IF;


/* Create Entity Relationship: MJ_BizApps_Forms: Form Responses -> MJ_BizApps_Forms: Form Distribution Recipients (One To Many via FormResponseID) */
   IF NOT EXISTS (
      SELECT 1 FROM ${mjSchema}."EntityRelationship" WHERE "ID" = '3a88a03d-326c-49d7-ade7-75f1616b5b1e' OR ("EntityID" = '63600739-7165-4BDC-B7D7-19A1B1951DFA' AND "RelatedEntityID" = v_RecipientEntityID AND "RelatedEntityJoinField" = 'FormResponseID')
   ) THEN
      INSERT INTO ${mjSchema}."EntityRelationship" ("ID", "EntityID", "RelatedEntityID", "RelatedEntityJoinField", "Type", "BundleInAPI", "DisplayInForm", "Sequence", "__mj_CreatedAt", "__mj_UpdatedAt")
                    VALUES ('3a88a03d-326c-49d7-ade7-75f1616b5b1e', '63600739-7165-4BDC-B7D7-19A1B1951DFA', v_RecipientEntityID, 'FormResponseID', 'One To Many', TRUE, TRUE, 5, NOW(), NOW());
   END IF;


/* Create Entity Relationship: MJ_BizApps_Common: People -> MJ_BizApps_Forms: Form Distribution Recipients (One To Many via PersonID) */
   IF NOT EXISTS (
      SELECT 1 FROM ${mjSchema}."EntityRelationship" WHERE "ID" = '663447d9-0825-4b57-9d51-bb7ea7285fdf' OR ("EntityID" = v_PersonEntityID AND "RelatedEntityID" = v_RecipientEntityID AND "RelatedEntityJoinField" = 'PersonID')
   ) THEN
      INSERT INTO ${mjSchema}."EntityRelationship" ("ID", "EntityID", "RelatedEntityID", "RelatedEntityJoinField", "Type", "BundleInAPI", "DisplayInForm", "Sequence", "__mj_CreatedAt", "__mj_UpdatedAt")
                    VALUES ('663447d9-0825-4b57-9d51-bb7ea7285fdf', v_PersonEntityID, v_RecipientEntityID, 'PersonID', 'One To Many', TRUE, TRUE, 21, NOW(), NOW());
   END IF;

/* SQL text to update entity field related entity name field map for entity field ID D202B133-81AD-41E5-84BD-D96869FBDC9C */
PERFORM ${mjSchema}."spUpdateEntityFieldRelatedEntityNameFieldMap"(p_EntityFieldID := 'D202B133-81AD-41E5-84BD-D96869FBDC9C', p_RelatedEntityNameFieldMap := 'FormDistribution');

/* SQL text to update entity field related entity name field map for entity field ID CD706927-F35F-434D-AB10-D799C5C54403 */

END $$;
DO $mj$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace WHERE n.nspname = '${mjSchema}' AND p.proname = 'spUpdateEntityFieldRelatedEntityNameFieldMap' AND p.pronargs = 1 AND p.proargtypes[0] = 'jsonb'::regtype) THEN
    PERFORM ${mjSchema}."spUpdateEntityFieldRelatedEntityNameFieldMap"(p_data := jsonb_build_object(
    'EntityFieldID', 'CD706927-F35F-434D-AB10-D799C5C54403',
    'RelatedEntityNameFieldMap', 'Person'
  ));
  ELSE
    PERFORM ${mjSchema}."spUpdateEntityFieldRelatedEntityNameFieldMap"(p_EntityFieldID := 'CD706927-F35F-434D-AB10-D799C5C54403', p_RelatedEntityNameFieldMap := 'Person');
  END IF;
END $mj$;

DO $$
BEGIN
    PERFORM ${mjSchema}."spUpdateEntityFieldRelatedEntityNameFieldMap"(
        p_EntityFieldID := 'E226A53C-3C3D-40DF-9DAC-FA57541503EE',
        p_RelatedEntityNameFieldMap := 'FormResponse'
    );
END $$;

CREATE INDEX IF NOT EXISTS "IDX_AUTO_MJ_FKEY_FormDistributionRecipient_FormDistributionID" ON __mj_BizAppsForms."FormDistributionRecipient" ("FormDistributionID");
CREATE INDEX IF NOT EXISTS "IDX_AUTO_MJ_FKEY_FormDistributionRecipient_PersonID" ON __mj_BizAppsForms."FormDistributionRecipient" ("PersonID");
CREATE INDEX IF NOT EXISTS "IDX_AUTO_MJ_FKEY_FormDistributionRecipient_FormResponseID" ON __mj_BizAppsForms."FormDistributionRecipient" ("FormResponseID");
DO $mj$
DECLARE
  v_RecipientEntityID UUID;
BEGIN
  SELECT "ID" INTO v_RecipientEntityID FROM ${mjSchema}."Entity"
  WHERE "BaseTable" = 'FormDistributionRecipient' AND LOWER("SchemaName") = LOWER('__mj_BizAppsForms')
  LIMIT 1;
  IF v_RecipientEntityID IS NULL THEN
    RAISE EXCEPTION 'V202612021200: no Entity row for FormDistributionRecipient in this schema. Run the migrations in order.';
  END IF;
  /* SQL text to insert 5 new entity field(s) */
  IF NOT EXISTS (SELECT 1 FROM ${mjSchema}."EntityField" WHERE "ID" = '095adcef-e5fe-4105-a4b2-d0f4455fdf71' OR ("EntityID" = v_RecipientEntityID AND "Name" = '__mj_CreatedAt')) THEN
  INSERT INTO ${mjSchema}."EntityField"
  (
  "ID",
  "EntityID",
  "Sequence",
  "Name",
  "DisplayName",
  "Description",
  "Type",
  "Length",
  "Precision",
  "Scale",
  "AllowsNull",
  "DefaultValue",
  "AutoIncrement",
  "AllowUpdateAPI",
  "IsVirtual",
  "IsComputed",
  "RelatedEntityID",
  "RelatedEntityFieldName",
  "IsNameField",
  "IncludeInUserSearchAPI",
  "IncludeRelatedEntityNameFieldInBaseView",
  "DefaultInView",
  "IsPrimaryKey",
  "IsUnique",
  "RelatedEntityDisplayType",
  "__mj_CreatedAt",
  "__mj_UpdatedAt"
  )
  VALUES
  (
  '095adcef-e5fe-4105-a4b2-d0f4455fdf71',
  v_RecipientEntityID, -- Entity: MJ_BizApps_Forms: Form Distribution Recipients
  (SELECT COALESCE(MAX("Sequence"), 0) + 1 FROM ${mjSchema}."EntityField" WHERE "EntityID" = v_RecipientEntityID),
  '__mj_CreatedAt',
  'Created At',
  NULL,
  'datetimeoffset',
  10,
  34,
  7,
  FALSE,
  'NOW()',
  FALSE,
  FALSE,
  FALSE,
  FALSE,
  NULL,
  NULL,
  FALSE,
  FALSE,
  FALSE,
  FALSE,
  FALSE,
  FALSE,
  'Search',
  NOW(),
  NOW()
  );
  END IF;
  IF NOT EXISTS (SELECT 1 FROM ${mjSchema}."EntityField" WHERE "ID" = 'd719d603-252c-4ce2-8860-48bc9cab482a' OR ("EntityID" = v_RecipientEntityID AND "Name" = '__mj_UpdatedAt')) THEN
  INSERT INTO ${mjSchema}."EntityField"
  (
  "ID",
  "EntityID",
  "Sequence",
  "Name",
  "DisplayName",
  "Description",
  "Type",
  "Length",
  "Precision",
  "Scale",
  "AllowsNull",
  "DefaultValue",
  "AutoIncrement",
  "AllowUpdateAPI",
  "IsVirtual",
  "IsComputed",
  "RelatedEntityID",
  "RelatedEntityFieldName",
  "IsNameField",
  "IncludeInUserSearchAPI",
  "IncludeRelatedEntityNameFieldInBaseView",
  "DefaultInView",
  "IsPrimaryKey",
  "IsUnique",
  "RelatedEntityDisplayType",
  "__mj_CreatedAt",
  "__mj_UpdatedAt"
  )
  VALUES
  (
  'd719d603-252c-4ce2-8860-48bc9cab482a',
  v_RecipientEntityID, -- Entity: MJ_BizApps_Forms: Form Distribution Recipients
  (SELECT COALESCE(MAX("Sequence"), 0) + 1 FROM ${mjSchema}."EntityField" WHERE "EntityID" = v_RecipientEntityID),
  '__mj_UpdatedAt',
  'Updated At',
  NULL,
  'datetimeoffset',
  10,
  34,
  7,
  FALSE,
  'NOW()',
  FALSE,
  FALSE,
  FALSE,
  FALSE,
  NULL,
  NULL,
  FALSE,
  FALSE,
  FALSE,
  FALSE,
  FALSE,
  FALSE,
  'Search',
  NOW(),
  NOW()
  );
  END IF;
  IF NOT EXISTS (SELECT 1 FROM ${mjSchema}."EntityField" WHERE "ID" = 'eeedf333-9412-4849-a39f-8df441a29fd8' OR ("EntityID" = v_RecipientEntityID AND "Name" = 'FormDistribution')) THEN
  INSERT INTO ${mjSchema}."EntityField"
  (
  "ID",
  "EntityID",
  "Sequence",
  "Name",
  "DisplayName",
  "Description",
  "Type",
  "Length",
  "Precision",
  "Scale",
  "AllowsNull",
  "DefaultValue",
  "AutoIncrement",
  "AllowUpdateAPI",
  "IsVirtual",
  "IsComputed",
  "RelatedEntityID",
  "RelatedEntityFieldName",
  "IsNameField",
  "IncludeInUserSearchAPI",
  "IncludeRelatedEntityNameFieldInBaseView",
  "DefaultInView",
  "IsPrimaryKey",
  "IsUnique",
  "RelatedEntityDisplayType",
  "__mj_CreatedAt",
  "__mj_UpdatedAt"
  )
  VALUES
  (
  'eeedf333-9412-4849-a39f-8df441a29fd8',
  v_RecipientEntityID, -- Entity: MJ_BizApps_Forms: Form Distribution Recipients
  (SELECT COALESCE(MAX("Sequence"), 0) + 1 FROM ${mjSchema}."EntityField" WHERE "EntityID" = v_RecipientEntityID),
  'FormDistribution',
  'Form Distribution',
  NULL,
  'nvarchar',
  510,
  0,
  0,
  TRUE,
  NULL,
  FALSE,
  FALSE,
  TRUE,
  FALSE,
  NULL,
  NULL,
  FALSE,
  FALSE,
  FALSE,
  FALSE,
  FALSE,
  FALSE,
  'Search',
  NOW(),
  NOW()
  );
  END IF;
  IF NOT EXISTS (SELECT 1 FROM ${mjSchema}."EntityField" WHERE "ID" = 'b22a8f6c-2a77-426d-82a8-9fe217513f29' OR ("EntityID" = v_RecipientEntityID AND "Name" = 'Person')) THEN
  INSERT INTO ${mjSchema}."EntityField"
  (
  "ID",
  "EntityID",
  "Sequence",
  "Name",
  "DisplayName",
  "Description",
  "Type",
  "Length",
  "Precision",
  "Scale",
  "AllowsNull",
  "DefaultValue",
  "AutoIncrement",
  "AllowUpdateAPI",
  "IsVirtual",
  "IsComputed",
  "RelatedEntityID",
  "RelatedEntityFieldName",
  "IsNameField",
  "IncludeInUserSearchAPI",
  "IncludeRelatedEntityNameFieldInBaseView",
  "DefaultInView",
  "IsPrimaryKey",
  "IsUnique",
  "RelatedEntityDisplayType",
  "__mj_CreatedAt",
  "__mj_UpdatedAt"
  )
  VALUES
  (
  'b22a8f6c-2a77-426d-82a8-9fe217513f29',
  v_RecipientEntityID, -- Entity: MJ_BizApps_Forms: Form Distribution Recipients
  (SELECT COALESCE(MAX("Sequence"), 0) + 1 FROM ${mjSchema}."EntityField" WHERE "EntityID" = v_RecipientEntityID),
  'Person',
  'Person',
  NULL,
  'nvarchar',
  500,
  0,
  0,
  TRUE,
  NULL,
  FALSE,
  FALSE,
  TRUE,
  FALSE,
  NULL,
  NULL,
  FALSE,
  FALSE,
  FALSE,
  FALSE,
  FALSE,
  FALSE,
  'Search',
  NOW(),
  NOW()
  );
  END IF;
END $mj$;

-- =============================================================================================
-- PART 2 of 6: Recipient Scope
-- =============================================================================================

-- =============================================================================================
-- MJ Forms v1.1.x — a personal link's session reads its own recipient's response
-- =============================================================================================
-- WHY. A recipient's personal link (`GET /f/:slug/i/:token`) mints a magic-link session whose scope
-- claim ({{ScopeResourceID}}) is the `FormDistributionRecipient` row's ID — the third kind of id the
-- claim carries, beside a distribution id (public link) and a response id (resume link). The
-- respondent role's three live row filters only knew the first two, so a recipient session could
-- read neither the form's link nor the answers it had already saved on another device.
--
-- WHAT.
--   * The three live `{{ScopeResourceID}}` filters each gain ONE clause that follows the recipient
--     row to what it names — its distribution (7F0E0002) or its one response (7F0E0004, 7F0E0005).
--     7F0E0003 (versions) is not touched: V202610172102 retired it. The existing clauses are kept
--     verbatim, so a public-link and a resume session read exactly what they read before.
--     Each predicate stays wholly parenthesised (MJ ANDs it onto the caller's own filter) and keeps
--     the cast to text, so an absent scope (the empty string) is a non-match, not a conversion error.
--     A recipient with no response yet (`FormResponseID IS NULL`) contributes NULL to the IN list,
--     which matches nothing — fail closed.
--   * `spClaimRecipientResponse(@RecipientID, @ResponseID)` serialises a recipient's FIRST save. The
--     save calls it inside its transaction BEFORE any insert with @ResponseID = NULL: that takes
--     UPDLOCK + HOLDLOCK on the recipient row (held to the end of the caller's transaction) and
--     returns the response already linked, if any — which the save then adopts instead of creating a
--     second row. When none is linked, the save inserts its response and calls again with its id:
--     the link is written only while FormResponseID is still NULL, and the linked id is returned
--     either way, so the caller can confirm it won. Two devices racing the first save therefore end
--     on ONE response; `UX_FormDistributionRecipient_Response` (V202612021200) is the backstop.
--   * `spFormDistributionRecipientMarkOpened(@RecipientID)` — the respondent operation that loads
--     the form under a recipient session marks the recipient `Opened` (stamping `OpenedAt` once).
--     Forward-only by its WHERE clause: only `Pending` / `Invited` move, so a recipient who has
--     already Started, Submitted, Bounced, Declined or been Revoked is left exactly as they are.
--     The personal-link GET deliberately does NOT call it — mail scanners fetch every link in an
--     inbox; the widget's own form load is the interaction.
--   Both procedures are static SQL with no dynamic SQL, so an EXECUTE-only MJAPI login reaches the
--   base table through ownership chaining (#338's rationale), as `spFormResponseLockRow` does.
--
-- No entity, column or view changes, so CodeGen has nothing to emit for this file.
-- PostgreSQL: no twin. `migrations-pg/` is a converted mirror that stops at v0.8.x (its README).
-- =============================================================================================

UPDATE ${mjSchema}."RowLevelSecurityFilter"
SET "Description" = 'The distribution this anonymous respondent may read: the one their public link was minted for, OR the one their resumed response was submitted through, OR the one their personal (recipient) link belongs to (when that recipient is not Revoked). Forms sets a public link''s invite ResourceID to the distribution id, a resume invite''s to a FormResponse id, and a personal invite''s to a FormDistributionRecipient id; the second and third clauses follow that row back to its link, excluding Revoked recipients so a revoked recipient''s open session stops reading. Cast to text deliberately: an absent scope substitutes the empty string, which against a uniqueidentifier column is a conversion error rather than a non-match — the cast makes it fail CLOSED. The whole predicate is parenthesised because MJ ANDs this onto the caller''s own filter, and an unparenthesised OR would bind as (caller AND first) OR second. The first clause scopes one form from another and does NOT separate two respondents to the same distribution, who share one scope value; the second and third each name exactly one row.',
    "FilterText"  = '(CAST(ID AS VARCHAR(450)) = ''{{ScopeResourceID}}'' OR ID IN (SELECT FormDistributionID FROM [__mj_BizAppsForms].vwFormResponses WHERE CAST(ID AS VARCHAR(450)) = ''{{ScopeResourceID}}'') OR ID IN (SELECT FormDistributionID FROM [__mj_BizAppsForms].vwFormDistributionRecipients WHERE CAST(ID AS VARCHAR(450)) = ''{{ScopeResourceID}}'' AND Status <> ''Revoked''))'
WHERE "ID" = '7F0E0002-A1B2-4C3D-8E4F-000000000002';

UPDATE ${mjSchema}."RowLevelSecurityFilter"
SET "Description" = 'The single Form Response a session may read: the one a resume invite was scoped to (its ResourceID is the FormResponse primary key), OR the one response owned by the non-revoked recipient a personal invite was scoped to (its ResourceID is a FormDistributionRecipient id with Status <> ''Revoked''; FormResponseID is that recipient''s response, linked by their first save). A public-link session''s scope is a distribution id — the primary key of a different table — so it matches no response row and reads zero. Note this grant also makes MJ''s generated Form Responses query answerable by the anonymous role, filtered to that one row, forensics columns (AnonymousSessionID, SourceMetadata with the salted IP hash) included; that is more than the resumeJSON field exposes and is accepted deliberately. Cast to text on purpose: an absent scope substitutes the EMPTY STRING, which against a uniqueidentifier column is a conversion error rather than a non-match, so the cast is what makes this fail CLOSED. Parenthesised as a whole for the same reason as the distribution filter.',
    "FilterText"  = '(CAST(ID AS VARCHAR(450)) = ''{{ScopeResourceID}}'' OR ID IN (SELECT FormResponseID FROM [__mj_BizAppsForms].vwFormDistributionRecipients WHERE CAST(ID AS VARCHAR(450)) = ''{{ScopeResourceID}}'' AND Status <> ''Revoked''))'
WHERE "ID" = '7F0E0004-A1B2-4C3D-8E4F-000000000004';

UPDATE ${mjSchema}."RowLevelSecurityFilter"
SET "Description" = 'The answers of the one Form Response a session may read: the response a resume session is scoped to, OR the response owned by the non-revoked recipient (Status <> ''Revoked'') a personal-link session is scoped to. Keyed on ResponseID by the same two rules the response filter applies to ID, so the two cannot disagree about which response a session may read. Same deliberate cast to text, and the same parenthesisation, for the same fail-closed reason.',
    "FilterText"  = '(CAST(ResponseID AS VARCHAR(450)) = ''{{ScopeResourceID}}'' OR ResponseID IN (SELECT FormResponseID FROM [__mj_BizAppsForms].vwFormDistributionRecipients WHERE CAST(ID AS VARCHAR(450)) = ''{{ScopeResourceID}}'' AND Status <> ''Revoked''))'
WHERE "ID" = '7F0E0005-A1B2-4C3D-8E4F-000000000005';

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM ${mjSchema}."EntityField" WHERE "ID" = '5fedbe1a-ea43-4e51-8dfe-89e1c6cf7d17' OR ("EntityID" = '63600739-7165-4BDC-B7D7-19A1B1951DFA' AND "Name" = 'SubmissionRevision')
    ) THEN
        INSERT INTO ${mjSchema}."EntityField"
        (
        "ID",
        "EntityID",
        "Sequence",
        "Name",
        "DisplayName",
        "Description",
        "Type",
        "Length",
        "Precision",
        "Scale",
        "AllowsNull",
        "DefaultValue",
        "AutoIncrement",
        "AllowUpdateAPI",
        "IsVirtual",
        "IsComputed",
        "RelatedEntityID",
        "RelatedEntityFieldName",
        "IsNameField",
        "IncludeInUserSearchAPI",
        "IncludeRelatedEntityNameFieldInBaseView",
        "DefaultInView",
        "IsPrimaryKey",
        "IsUnique",
        "RelatedEntityDisplayType",
        "__mj_CreatedAt",
        "__mj_UpdatedAt"
        )
        VALUES
        (
        '5fedbe1a-ea43-4e51-8dfe-89e1c6cf7d17',
        '63600739-7165-4BDC-B7D7-19A1B1951DFA', -- "Entity": "MJ_BizApps_Forms": "Form" "Responses"
        (SELECT COALESCE(MAX("Sequence"), 0) + 1 FROM ${mjSchema}."EntityField" WHERE "EntityID" = '63600739-7165-4BDC-B7D7-19A1B1951DFA'),
        'SubmissionRevision',
        'Submission Revision',
        'Which submission of this response the stored answers are: 1 on first completion, incremented by each accepted edit-after-submit while the distribution is open. Never re-counted against a quota',
        'int',
        4,
        10,
        0,
        FALSE,
        '(1)',
        FALSE,
        TRUE,
        FALSE,
        FALSE,
        NULL,
        NULL,
        FALSE,
        FALSE,
        FALSE,
        FALSE,
        FALSE,
        FALSE,
        'Search',
        NOW(),
        NOW()
        );
    END IF;
END $$;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM ${mjSchema}."EntityField" WHERE "ID" = '36ceb848-0971-43e3-bdbf-6003fc35b105' OR ("EntityID" = '63600739-7165-4BDC-B7D7-19A1B1951DFA' AND "Name" = 'EditOpenRevision')
    ) THEN
        INSERT INTO ${mjSchema}."EntityField"
        (
        "ID",
        "EntityID",
        "Sequence",
        "Name",
        "DisplayName",
        "Description",
        "Type",
        "Length",
        "Precision",
        "Scale",
        "AllowsNull",
        "DefaultValue",
        "AutoIncrement",
        "AllowUpdateAPI",
        "IsVirtual",
        "IsComputed",
        "RelatedEntityID",
        "RelatedEntityFieldName",
        "IsNameField",
        "IncludeInUserSearchAPI",
        "IncludeRelatedEntityNameFieldInBaseView",
        "DefaultInView",
        "IsPrimaryKey",
        "IsUnique",
        "RelatedEntityDisplayType",
        "__mj_CreatedAt",
        "__mj_UpdatedAt"
        )
        VALUES
        (
        '36ceb848-0971-43e3-bdbf-6003fc35b105',
        '63600739-7165-4BDC-B7D7-19A1B1951DFA', -- "Entity": "MJ_BizApps_Forms": "Form" "Responses"
        (SELECT COALESCE(MAX("Sequence"), 0) + 1 FROM ${mjSchema}."EntityField" WHERE "EntityID" = '63600739-7165-4BDC-B7D7-19A1B1951DFA'),
        'EditOpenRevision',
        'Edit Open Revision',
        'The revision an owner reopened for editing (Forms.ReopenResponse); a final save naming this revision replaces the answers and clears it. NULL when no edit is open',
        'int',
        4,
        10,
        0,
        TRUE,
        NULL,
        FALSE,
        TRUE,
        FALSE,
        FALSE,
        NULL,
        NULL,
        FALSE,
        FALSE,
        FALSE,
        FALSE,
        FALSE,
        FALSE,
        'Search',
        NOW(),
        NOW()
        );
    END IF;
END $$;

/* SubmissionRevision EntityField inserted idempotently above */

/* SQL text to sync entity unique keys (0 added, 1 updated, 0 removed) */
-- @EventEntityID (T-SQL batch variable) is inlined below as its SELECT

DO $$
DECLARE
    v_EventEntityID UUID;
BEGIN
    SELECT "ID" INTO v_EventEntityID
    FROM ${mjSchema}."Entity"
    WHERE "BaseTable" = 'FormAutomationEvent' AND LOWER("SchemaName") = LOWER('__mj_BizAppsForms')
    LIMIT 1;
    IF v_EventEntityID IS NULL THEN
        RAISE EXCEPTION 'V202612021200: no Entity row for FormAutomationEvent in this schema.';
    END IF;

    UPDATE ${mjSchema}."EntityUniqueKey"
    SET "FieldNames" = 'FormResponseID,SubmissionRevision',
        "FilterDefinition" = '([Trigger]=''OnComplete'')',
        "__mj_UpdatedAt" = NOW()
    WHERE "EntityID" = v_EventEntityID AND "Name" = 'UQ_FormAutomationEvent_Final';

    IF NOT EXISTS (
        SELECT 1 FROM ${mjSchema}."EntityUniqueKey"
        WHERE "ID" = 'E1A94BB6-F420-4742-8BFC-8592E23F232F'
           OR ("EntityID" = v_EventEntityID AND "Name" = 'UQ_FormAutomationEvent_Final')
    ) THEN
        INSERT INTO ${mjSchema}."EntityUniqueKey" ("ID", "EntityID", "Name", "FieldNames", "FilterDefinition")
        VALUES ('E1A94BB6-F420-4742-8BFC-8592E23F232F', v_EventEntityID, 'UQ_FormAutomationEvent_Final', 'FormResponseID,SubmissionRevision', '([Trigger]=''OnComplete'')');
    END IF;
END $$;

DO $mj$
DECLARE
  v_DistEntityID UUID;
  v_RecipEntityID UUID;
  v_RespEntityID UUID;
  v_DistResourceTypeID UUID;
  v_RecipResourceTypeID UUID;
  v_RespResourceTypeID UUID;
BEGIN
  SELECT "ID" INTO v_DistEntityID FROM ${mjSchema}."Entity"
  WHERE "BaseTable" = 'FormDistribution' AND LOWER("SchemaName") = LOWER('__mj_BizAppsForms') LIMIT 1;
  SELECT "ID" INTO v_RecipEntityID FROM ${mjSchema}."Entity"
  WHERE "BaseTable" = 'FormDistributionRecipient' AND LOWER("SchemaName") = LOWER('__mj_BizAppsForms') LIMIT 1;
  SELECT "ID" INTO v_RespEntityID FROM ${mjSchema}."Entity"
  WHERE "BaseTable" = 'FormResponse' AND LOWER("SchemaName") = LOWER('__mj_BizAppsForms') LIMIT 1;

  IF v_DistEntityID IS NULL OR v_RecipEntityID IS NULL OR v_RespEntityID IS NULL THEN
    RAISE EXCEPTION 'MJ Forms: expected Forms Entity rows (Form Distributions, Form Distribution Recipients, Form Responses) before seeding ResourceType rows.';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM ${mjSchema}."ResourceType" WHERE "Name" = 'Form Distributions') THEN
    INSERT INTO ${mjSchema}."ResourceType" ("ID", "Name", "DisplayName", "Description", "Icon", "EntityID")
    VALUES ('61D89B64-6F0A-49F8-B4E7-35A20D19AF3D', 'Form Distributions', 'Form Distributions', 'MJ Forms distribution links scoped to anonymous public magic-link sessions', 'fa-solid fa-share-nodes', v_DistEntityID);
  END IF;

  IF NOT EXISTS (SELECT 1 FROM ${mjSchema}."ResourceType" WHERE "Name" = 'Form Distribution Recipients') THEN
    INSERT INTO ${mjSchema}."ResourceType" ("ID", "Name", "DisplayName", "Description", "Icon", "EntityID")
    VALUES ('0538E30E-82C2-4E65-8200-9B4EA1D5737A', 'Form Distribution Recipients', 'Form Distribution Recipients', 'MJ Forms invited recipients scoped to personal magic-link sessions', 'fa-solid fa-envelope-open-text', v_RecipEntityID);
  END IF;

  IF NOT EXISTS (SELECT 1 FROM ${mjSchema}."ResourceType" WHERE "Name" = 'Form Responses') THEN
    INSERT INTO ${mjSchema}."ResourceType" ("ID", "Name", "DisplayName", "Description", "Icon", "EntityID")
    VALUES ('9B96B7E6-1DB7-44F5-9236-7AAA12D9DD82', 'Form Responses', 'Form Responses', 'MJ Forms responses scoped to device-resume magic-link sessions', 'fa-solid fa-clipboard-check', v_RespEntityID);
  END IF;

  SELECT "ID" INTO v_DistResourceTypeID FROM ${mjSchema}."ResourceType" WHERE "EntityID" = v_DistEntityID LIMIT 1;
  SELECT "ID" INTO v_RecipResourceTypeID FROM ${mjSchema}."ResourceType" WHERE "EntityID" = v_RecipEntityID LIMIT 1;
  SELECT "ID" INTO v_RespResourceTypeID FROM ${mjSchema}."ResourceType" WHERE "EntityID" = v_RespEntityID LIMIT 1;

  IF v_DistResourceTypeID IS NULL OR v_RecipResourceTypeID IS NULL OR v_RespResourceTypeID IS NULL THEN
    RAISE EXCEPTION 'MJ Forms: all three Forms ResourceType rows must resolve by EntityID after seeding.';
  END IF;

  UPDATE ${mjSchema}."MagicLinkInvite" AS i SET "ResourceTypeID" = v_DistResourceTypeID
  FROM __mj_BizAppsForms."FormDistribution" d
  WHERE i."ResourceID" = d."ID"::TEXT
    AND i."Kind" = 'resource-share'
    AND i."ResourceTypeID" IS NULL;

  UPDATE ${mjSchema}."MagicLinkInvite" AS i SET "ResourceTypeID" = v_RecipResourceTypeID
  FROM __mj_BizAppsForms."FormDistributionRecipient" r
  WHERE i."ResourceID" = r."ID"::TEXT
    AND i."Kind" = 'resource-share'
    AND i."ResourceTypeID" IS NULL;

  UPDATE ${mjSchema}."MagicLinkInvite" AS i SET "ResourceTypeID" = v_RespResourceTypeID
  FROM __mj_BizAppsForms."FormResponse" resp
  WHERE i."ResourceID" = resp."ID"::TEXT
    AND i."Kind" = 'resource-share'
    AND i."ResourceTypeID" IS NULL;
END $mj$;

DO $mj$
DECLARE
  v_RecipientEntityID UUID;
BEGIN
  SELECT "ID" INTO v_RecipientEntityID
  FROM ${mjSchema}."Entity"
  WHERE "BaseTable" = 'FormDistributionRecipient' AND LOWER("SchemaName") = LOWER('__mj_BizAppsForms')
  LIMIT 1;
  IF v_RecipientEntityID IS NULL THEN
    RAISE EXCEPTION 'V202612021200: no Entity row for FormDistributionRecipient in this schema.';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM ${mjSchema}."EntityField" WHERE "ID" = '431132e0-4ef4-4221-a804-f1ea6c456afd' OR ("EntityID" = v_RecipientEntityID AND "Name" = 'InviteClaimedAt')) THEN
  INSERT INTO ${mjSchema}."EntityField"
  (
  "ID",
  "EntityID",
  "Sequence",
  "Name",
  "DisplayName",
  "Description",
  "Type",
  "Length",
  "Precision",
  "Scale",
  "AllowsNull",
  "DefaultValue",
  "AutoIncrement",
  "AllowUpdateAPI",
  "IsVirtual",
  "IsComputed",
  "RelatedEntityID",
  "RelatedEntityFieldName",
  "IsNameField",
  "IncludeInUserSearchAPI",
  "IncludeRelatedEntityNameFieldInBaseView",
  "DefaultInView",
  "IsPrimaryKey",
  "IsUnique",
  "RelatedEntityDisplayType",
  "__mj_CreatedAt",
  "__mj_UpdatedAt"
  )
  VALUES
  (
  '431132e0-4ef4-4221-a804-f1ea6c456afd',
  v_RecipientEntityID, -- Entity: MJ_BizApps_Forms: Form Distribution Recipients
  (SELECT COALESCE(MAX("Sequence"), 0) + 1 FROM ${mjSchema}."EntityField" WHERE "EntityID" = v_RecipientEntityID),
  'InviteClaimedAt',
  'Invite Claimed At',
  'When the latest invitation send claimed this row; prevents overlapping SendInvitations calls from re-claiming a token-less or failed row until the claim lease expires',
  'datetimeoffset',
  10,
  34,
  7,
  TRUE,
  NULL,
  FALSE,
  TRUE,
  FALSE,
  FALSE,
  NULL,
  NULL,
  FALSE,
  FALSE,
  FALSE,
  FALSE,
  FALSE,
  FALSE,
  'Search',
  NOW(),
  NOW()
  );
  END IF;
END $mj$;


-- ===================== Grants =====================

DO $$ BEGIN GRANT EXECUTE ON FUNCTION __mj_BizAppsForms."spFormDistributionSyncRecipientInviteExpiry" TO "cdp_Developer", "cdp_Integration"; EXCEPTION WHEN others THEN NULL; END $$;
DO $$ BEGIN REVOKE SELECT ON __mj_BizAppsForms."vwFormDistributionRecipients" FROM "cdp_Developer"; EXCEPTION WHEN others THEN NULL; END $$;
DO $$ BEGIN REVOKE SELECT ON __mj_BizAppsForms."vwFormDistributionRecipients" FROM "cdp_Integration"; EXCEPTION WHEN others THEN NULL; END $$;
DO $$ BEGIN REVOKE SELECT ON __mj_BizAppsForms."vwFormDistributionRecipients" FROM "cdp_UI"; EXCEPTION WHEN others THEN NULL; END $$;
DO $$ BEGIN GRANT SELECT ON __mj_BizAppsForms."vwFormDistributionRecipients" TO "cdp_UI", "cdp_Developer", "cdp_Integration"; EXCEPTION WHEN others THEN NULL; END $$;
/* Base View Permissions SQL for MJ_BizApps_Forms: Form Distribution Recipients */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Forms: Form Distribution Recipients
-- Item: Permissions for vwFormDistributionRecipients
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------;

DO $$ BEGIN REVOKE SELECT ON __mj_BizAppsForms."vwFormDistributionRecipients" FROM "cdp_Developer"; EXCEPTION WHEN others THEN NULL; END $$;
DO $$ BEGIN REVOKE SELECT ON __mj_BizAppsForms."vwFormDistributionRecipients" FROM "cdp_Integration"; EXCEPTION WHEN others THEN NULL; END $$;
DO $$ BEGIN REVOKE SELECT ON __mj_BizAppsForms."vwFormDistributionRecipients" FROM "cdp_UI"; EXCEPTION WHEN others THEN NULL; END $$;
DO $$ BEGIN GRANT SELECT ON __mj_BizAppsForms."vwFormDistributionRecipients" TO "cdp_UI", "cdp_Developer", "cdp_Integration"; EXCEPTION WHEN others THEN NULL; END $$;
/* spCreate SQL for MJ_BizApps_Forms: Form Distribution Recipients */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Forms: Form Distribution Recipients
-- Item: spCreateFormDistributionRecipient
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- CREATE PROCEDURE FOR FormDistributionRecipient
------------------------------------------------------------;

DO $$ BEGIN REVOKE EXECUTE ON FUNCTION __mj_BizAppsForms."spCreateFormDistributionRecipient" FROM "cdp_Integration"; EXCEPTION WHEN others THEN NULL; END $$;
DO $$ BEGIN REVOKE EXECUTE ON FUNCTION __mj_BizAppsForms."spCreateFormDistributionRecipient" FROM "cdp_Developer"; EXCEPTION WHEN others THEN NULL; END $$;
DO $$ BEGIN GRANT EXECUTE ON FUNCTION __mj_BizAppsForms."spCreateFormDistributionRecipient" TO "cdp_Developer", "cdp_Integration"; EXCEPTION WHEN others THEN NULL; END $$;
/* spCreate Permissions for MJ_BizApps_Forms: Form Distribution Recipients */

DO $$ BEGIN REVOKE EXECUTE ON FUNCTION __mj_BizAppsForms."spCreateFormDistributionRecipient" FROM "cdp_Integration"; EXCEPTION WHEN others THEN NULL; END $$;
DO $$ BEGIN REVOKE EXECUTE ON FUNCTION __mj_BizAppsForms."spCreateFormDistributionRecipient" FROM "cdp_Developer"; EXCEPTION WHEN others THEN NULL; END $$;
DO $$ BEGIN GRANT EXECUTE ON FUNCTION __mj_BizAppsForms."spCreateFormDistributionRecipient" TO "cdp_Developer", "cdp_Integration"; EXCEPTION WHEN others THEN NULL; END $$;
/* spUpdate SQL for MJ_BizApps_Forms: Form Distribution Recipients */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Forms: Form Distribution Recipients
-- Item: spUpdateFormDistributionRecipient
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- UPDATE PROCEDURE FOR FormDistributionRecipient
------------------------------------------------------------;

DO $$ BEGIN REVOKE EXECUTE ON FUNCTION __mj_BizAppsForms."spUpdateFormDistributionRecipient" FROM "cdp_Integration"; EXCEPTION WHEN others THEN NULL; END $$;
DO $$ BEGIN REVOKE EXECUTE ON FUNCTION __mj_BizAppsForms."spUpdateFormDistributionRecipient" FROM "cdp_Developer"; EXCEPTION WHEN others THEN NULL; END $$;
DO $$ BEGIN GRANT EXECUTE ON FUNCTION __mj_BizAppsForms."spUpdateFormDistributionRecipient" TO "cdp_Developer", "cdp_Integration"; EXCEPTION WHEN others THEN NULL; END $$;
DO $$ BEGIN REVOKE EXECUTE ON FUNCTION __mj_BizAppsForms."spUpdateFormDistributionRecipient" FROM "cdp_Integration"; EXCEPTION WHEN others THEN NULL; END $$;
DO $$ BEGIN REVOKE EXECUTE ON FUNCTION __mj_BizAppsForms."spUpdateFormDistributionRecipient" FROM "cdp_Developer"; EXCEPTION WHEN others THEN NULL; END $$;
DO $$ BEGIN GRANT EXECUTE ON FUNCTION __mj_BizAppsForms."spUpdateFormDistributionRecipient" TO "cdp_Developer", "cdp_Integration"; EXCEPTION WHEN others THEN NULL; END $$;
/* spDelete SQL for MJ_BizApps_Forms: Form Distribution Recipients */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Forms: Form Distribution Recipients
-- Item: spDeleteFormDistributionRecipient
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- DELETE PROCEDURE FOR FormDistributionRecipient
------------------------------------------------------------;

DO $$ BEGIN REVOKE EXECUTE ON FUNCTION __mj_BizAppsForms."spDeleteFormDistributionRecipient" FROM "cdp_Developer"; EXCEPTION WHEN others THEN NULL; END $$;
DO $$ BEGIN REVOKE EXECUTE ON FUNCTION __mj_BizAppsForms."spDeleteFormDistributionRecipient" FROM "cdp_Integration"; EXCEPTION WHEN others THEN NULL; END $$;
DO $$ BEGIN GRANT EXECUTE ON FUNCTION __mj_BizAppsForms."spDeleteFormDistributionRecipient" TO "cdp_Developer", "cdp_Integration"; EXCEPTION WHEN others THEN NULL; END $$;
/* spDelete Permissions for MJ_BizApps_Forms: Form Distribution Recipients */

DO $$ BEGIN REVOKE EXECUTE ON FUNCTION __mj_BizAppsForms."spDeleteFormDistributionRecipient" FROM "cdp_Developer"; EXCEPTION WHEN others THEN NULL; END $$;
DO $$ BEGIN REVOKE EXECUTE ON FUNCTION __mj_BizAppsForms."spDeleteFormDistributionRecipient" FROM "cdp_Integration"; EXCEPTION WHEN others THEN NULL; END $$;
DO $$ BEGIN GRANT EXECUTE ON FUNCTION __mj_BizAppsForms."spDeleteFormDistributionRecipient" TO "cdp_Developer", "cdp_Integration"; EXCEPTION WHEN others THEN NULL; END $$;
/* Index for Foreign Keys for FormDistribution */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Forms: Form Distributions
-- Item: Index for Foreign Keys
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------
-- Index for foreign key FormID in table FormDistribution
-- Skipped when the index exists or another unfiltered index already leads with the column.;

DO $$ BEGIN REVOKE SELECT ON __mj_BizAppsForms."vwFormDistributions" FROM "cdp_Developer"; EXCEPTION WHEN others THEN NULL; END $$;
DO $$ BEGIN REVOKE SELECT ON __mj_BizAppsForms."vwFormDistributions" FROM "cdp_Integration"; EXCEPTION WHEN others THEN NULL; END $$;
DO $$ BEGIN REVOKE SELECT ON __mj_BizAppsForms."vwFormDistributions" FROM "cdp_UI"; EXCEPTION WHEN others THEN NULL; END $$;
DO $$ BEGIN GRANT SELECT ON __mj_BizAppsForms."vwFormDistributions" TO "cdp_UI", "cdp_Developer", "cdp_Integration"; EXCEPTION WHEN others THEN NULL; END $$;
/* Base View Permissions SQL for MJ_BizApps_Forms: Form Distributions */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Forms: Form Distributions
-- Item: Permissions for vwFormDistributions
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------;

DO $$ BEGIN REVOKE SELECT ON __mj_BizAppsForms."vwFormDistributions" FROM "cdp_Developer"; EXCEPTION WHEN others THEN NULL; END $$;
DO $$ BEGIN REVOKE SELECT ON __mj_BizAppsForms."vwFormDistributions" FROM "cdp_Integration"; EXCEPTION WHEN others THEN NULL; END $$;
DO $$ BEGIN REVOKE SELECT ON __mj_BizAppsForms."vwFormDistributions" FROM "cdp_UI"; EXCEPTION WHEN others THEN NULL; END $$;
DO $$ BEGIN GRANT SELECT ON __mj_BizAppsForms."vwFormDistributions" TO "cdp_UI", "cdp_Developer", "cdp_Integration"; EXCEPTION WHEN others THEN NULL; END $$;
/* spCreate SQL for MJ_BizApps_Forms: Form Distributions */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Forms: Form Distributions
-- Item: spCreateFormDistribution
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- CREATE PROCEDURE FOR FormDistribution
------------------------------------------------------------;

DO $$ BEGIN REVOKE EXECUTE ON FUNCTION __mj_BizAppsForms."spCreateFormDistribution" FROM "cdp_Developer"; EXCEPTION WHEN others THEN NULL; END $$;
DO $$ BEGIN REVOKE EXECUTE ON FUNCTION __mj_BizAppsForms."spCreateFormDistribution" FROM "cdp_Integration"; EXCEPTION WHEN others THEN NULL; END $$;
DO $$ BEGIN GRANT EXECUTE ON FUNCTION __mj_BizAppsForms."spCreateFormDistribution" TO "cdp_Developer", "cdp_Integration"; EXCEPTION WHEN others THEN NULL; END $$;
/* spCreate Permissions for MJ_BizApps_Forms: Form Distributions */

DO $$ BEGIN REVOKE EXECUTE ON FUNCTION __mj_BizAppsForms."spCreateFormDistribution" FROM "cdp_Developer"; EXCEPTION WHEN others THEN NULL; END $$;
DO $$ BEGIN REVOKE EXECUTE ON FUNCTION __mj_BizAppsForms."spCreateFormDistribution" FROM "cdp_Integration"; EXCEPTION WHEN others THEN NULL; END $$;
DO $$ BEGIN GRANT EXECUTE ON FUNCTION __mj_BizAppsForms."spCreateFormDistribution" TO "cdp_Developer", "cdp_Integration"; EXCEPTION WHEN others THEN NULL; END $$;
/* spUpdate SQL for MJ_BizApps_Forms: Form Distributions */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Forms: Form Distributions
-- Item: spUpdateFormDistribution
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- UPDATE PROCEDURE FOR FormDistribution
------------------------------------------------------------;

DO $$ BEGIN REVOKE EXECUTE ON FUNCTION __mj_BizAppsForms."spUpdateFormDistribution" FROM "cdp_Developer"; EXCEPTION WHEN others THEN NULL; END $$;
DO $$ BEGIN REVOKE EXECUTE ON FUNCTION __mj_BizAppsForms."spUpdateFormDistribution" FROM "cdp_Integration"; EXCEPTION WHEN others THEN NULL; END $$;
DO $$ BEGIN GRANT EXECUTE ON FUNCTION __mj_BizAppsForms."spUpdateFormDistribution" TO "cdp_Developer", "cdp_Integration"; EXCEPTION WHEN others THEN NULL; END $$;
DO $$ BEGIN REVOKE EXECUTE ON FUNCTION __mj_BizAppsForms."spUpdateFormDistribution" FROM "cdp_Developer"; EXCEPTION WHEN others THEN NULL; END $$;
DO $$ BEGIN REVOKE EXECUTE ON FUNCTION __mj_BizAppsForms."spUpdateFormDistribution" FROM "cdp_Integration"; EXCEPTION WHEN others THEN NULL; END $$;
DO $$ BEGIN GRANT EXECUTE ON FUNCTION __mj_BizAppsForms."spUpdateFormDistribution" TO "cdp_Developer", "cdp_Integration"; EXCEPTION WHEN others THEN NULL; END $$;
/* spDelete SQL for MJ_BizApps_Forms: Form Distributions */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Forms: Form Distributions
-- Item: spDeleteFormDistribution
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- DELETE PROCEDURE FOR FormDistribution
------------------------------------------------------------;

DO $$ BEGIN GRANT EXECUTE ON FUNCTION __mj_BizAppsForms."spClaimRecipientResponse" TO "cdp_Developer", "cdp_Integration"; EXCEPTION WHEN others THEN NULL; END $$;
DO $$ BEGIN GRANT EXECUTE ON FUNCTION __mj_BizAppsForms."spFormDistributionRecipientMarkOpened" TO "cdp_Developer", "cdp_Integration"; EXCEPTION WHEN others THEN NULL; END $$;
DO $$ BEGIN REVOKE SELECT ON __mj_BizAppsForms."vwFormAutomationEvents" FROM "cdp_Developer"; EXCEPTION WHEN others THEN NULL; END $$;
DO $$ BEGIN REVOKE SELECT ON __mj_BizAppsForms."vwFormAutomationEvents" FROM "cdp_Integration"; EXCEPTION WHEN others THEN NULL; END $$;
DO $$ BEGIN REVOKE SELECT ON __mj_BizAppsForms."vwFormAutomationEvents" FROM "cdp_UI"; EXCEPTION WHEN others THEN NULL; END $$;
DO $$ BEGIN GRANT SELECT ON __mj_BizAppsForms."vwFormAutomationEvents" TO "cdp_UI", "cdp_Developer", "cdp_Integration"; EXCEPTION WHEN others THEN NULL; END $$;
/* Base View Permissions SQL for MJ_BizApps_Forms: Form Automation Events */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Forms: Form Automation Events
-- Item: Permissions for vwFormAutomationEvents
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------;

DO $$ BEGIN REVOKE SELECT ON __mj_BizAppsForms."vwFormAutomationEvents" FROM "cdp_Developer"; EXCEPTION WHEN others THEN NULL; END $$;
DO $$ BEGIN REVOKE SELECT ON __mj_BizAppsForms."vwFormAutomationEvents" FROM "cdp_Integration"; EXCEPTION WHEN others THEN NULL; END $$;
DO $$ BEGIN REVOKE SELECT ON __mj_BizAppsForms."vwFormAutomationEvents" FROM "cdp_UI"; EXCEPTION WHEN others THEN NULL; END $$;
DO $$ BEGIN GRANT SELECT ON __mj_BizAppsForms."vwFormAutomationEvents" TO "cdp_UI", "cdp_Developer", "cdp_Integration"; EXCEPTION WHEN others THEN NULL; END $$;
/* spCreate SQL for MJ_BizApps_Forms: Form Automation Events */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Forms: Form Automation Events
-- Item: spCreateFormAutomationEvent
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- CREATE PROCEDURE FOR FormAutomationEvent
------------------------------------------------------------;

DO $$ BEGIN REVOKE EXECUTE ON FUNCTION __mj_BizAppsForms."spCreateFormAutomationEvent" FROM "cdp_Developer"; EXCEPTION WHEN others THEN NULL; END $$;
DO $$ BEGIN REVOKE EXECUTE ON FUNCTION __mj_BizAppsForms."spCreateFormAutomationEvent" FROM "cdp_Integration"; EXCEPTION WHEN others THEN NULL; END $$;
DO $$ BEGIN GRANT EXECUTE ON FUNCTION __mj_BizAppsForms."spCreateFormAutomationEvent" TO "cdp_Developer", "cdp_Integration"; EXCEPTION WHEN others THEN NULL; END $$;
/* spCreate Permissions for MJ_BizApps_Forms: Form Automation Events */

DO $$ BEGIN REVOKE EXECUTE ON FUNCTION __mj_BizAppsForms."spCreateFormAutomationEvent" FROM "cdp_Developer"; EXCEPTION WHEN others THEN NULL; END $$;
DO $$ BEGIN REVOKE EXECUTE ON FUNCTION __mj_BizAppsForms."spCreateFormAutomationEvent" FROM "cdp_Integration"; EXCEPTION WHEN others THEN NULL; END $$;
DO $$ BEGIN GRANT EXECUTE ON FUNCTION __mj_BizAppsForms."spCreateFormAutomationEvent" TO "cdp_Developer", "cdp_Integration"; EXCEPTION WHEN others THEN NULL; END $$;
/* spUpdate SQL for MJ_BizApps_Forms: Form Automation Events */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Forms: Form Automation Events
-- Item: spUpdateFormAutomationEvent
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- UPDATE PROCEDURE FOR FormAutomationEvent
------------------------------------------------------------;

DO $$ BEGIN REVOKE EXECUTE ON FUNCTION __mj_BizAppsForms."spUpdateFormAutomationEvent" FROM "cdp_Developer"; EXCEPTION WHEN others THEN NULL; END $$;
DO $$ BEGIN REVOKE EXECUTE ON FUNCTION __mj_BizAppsForms."spUpdateFormAutomationEvent" FROM "cdp_Integration"; EXCEPTION WHEN others THEN NULL; END $$;
DO $$ BEGIN GRANT EXECUTE ON FUNCTION __mj_BizAppsForms."spUpdateFormAutomationEvent" TO "cdp_Developer", "cdp_Integration"; EXCEPTION WHEN others THEN NULL; END $$;
DO $$ BEGIN REVOKE EXECUTE ON FUNCTION __mj_BizAppsForms."spUpdateFormAutomationEvent" FROM "cdp_Developer"; EXCEPTION WHEN others THEN NULL; END $$;
DO $$ BEGIN REVOKE EXECUTE ON FUNCTION __mj_BizAppsForms."spUpdateFormAutomationEvent" FROM "cdp_Integration"; EXCEPTION WHEN others THEN NULL; END $$;
DO $$ BEGIN GRANT EXECUTE ON FUNCTION __mj_BizAppsForms."spUpdateFormAutomationEvent" TO "cdp_Developer", "cdp_Integration"; EXCEPTION WHEN others THEN NULL; END $$;
/* spDelete SQL for MJ_BizApps_Forms: Form Automation Events */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Forms: Form Automation Events
-- Item: spDeleteFormAutomationEvent
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- DELETE PROCEDURE FOR FormAutomationEvent
------------------------------------------------------------;

DO $$ BEGIN REVOKE EXECUTE ON FUNCTION __mj_BizAppsForms."spDeleteFormAutomationEvent" FROM "cdp_Developer"; EXCEPTION WHEN others THEN NULL; END $$;
DO $$ BEGIN REVOKE EXECUTE ON FUNCTION __mj_BizAppsForms."spDeleteFormAutomationEvent" FROM "cdp_Integration"; EXCEPTION WHEN others THEN NULL; END $$;
DO $$ BEGIN GRANT EXECUTE ON FUNCTION __mj_BizAppsForms."spDeleteFormAutomationEvent" TO "cdp_Developer", "cdp_Integration"; EXCEPTION WHEN others THEN NULL; END $$;
/* spDelete Permissions for MJ_BizApps_Forms: Form Automation Events */

DO $$ BEGIN REVOKE EXECUTE ON FUNCTION __mj_BizAppsForms."spDeleteFormAutomationEvent" FROM "cdp_Developer"; EXCEPTION WHEN others THEN NULL; END $$;
DO $$ BEGIN REVOKE EXECUTE ON FUNCTION __mj_BizAppsForms."spDeleteFormAutomationEvent" FROM "cdp_Integration"; EXCEPTION WHEN others THEN NULL; END $$;
DO $$ BEGIN GRANT EXECUTE ON FUNCTION __mj_BizAppsForms."spDeleteFormAutomationEvent" TO "cdp_Developer", "cdp_Integration"; EXCEPTION WHEN others THEN NULL; END $$;
/* Index for Foreign Keys for FormResponse */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Forms: Form Responses
-- Item: Index for Foreign Keys
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------
-- Index for foreign key FormID in table FormResponse
-- Skipped when the index exists or another unfiltered index already leads with the column.;

DO $$ BEGIN REVOKE SELECT ON __mj_BizAppsForms."vwFormResponses" FROM "cdp_Integration"; EXCEPTION WHEN others THEN NULL; END $$;
DO $$ BEGIN REVOKE SELECT ON __mj_BizAppsForms."vwFormResponses" FROM "cdp_UI"; EXCEPTION WHEN others THEN NULL; END $$;
DO $$ BEGIN REVOKE SELECT ON __mj_BizAppsForms."vwFormResponses" FROM "cdp_Developer"; EXCEPTION WHEN others THEN NULL; END $$;
DO $$ BEGIN GRANT SELECT ON __mj_BizAppsForms."vwFormResponses" TO "cdp_UI", "cdp_Developer", "cdp_Integration"; EXCEPTION WHEN others THEN NULL; END $$;
/* Base View Permissions SQL for MJ_BizApps_Forms: Form Responses */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Forms: Form Responses
-- Item: Permissions for vwFormResponses
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------;

DO $$ BEGIN REVOKE SELECT ON __mj_BizAppsForms."vwFormResponses" FROM "cdp_Integration"; EXCEPTION WHEN others THEN NULL; END $$;
DO $$ BEGIN REVOKE SELECT ON __mj_BizAppsForms."vwFormResponses" FROM "cdp_UI"; EXCEPTION WHEN others THEN NULL; END $$;
DO $$ BEGIN REVOKE SELECT ON __mj_BizAppsForms."vwFormResponses" FROM "cdp_Developer"; EXCEPTION WHEN others THEN NULL; END $$;
DO $$ BEGIN GRANT SELECT ON __mj_BizAppsForms."vwFormResponses" TO "cdp_UI", "cdp_Developer", "cdp_Integration"; EXCEPTION WHEN others THEN NULL; END $$;
/* spCreate SQL for MJ_BizApps_Forms: Form Responses */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Forms: Form Responses
-- Item: spCreateFormResponse
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- CREATE PROCEDURE FOR FormResponse
------------------------------------------------------------;

DO $$ BEGIN REVOKE EXECUTE ON FUNCTION __mj_BizAppsForms."spCreateFormResponse" FROM "cdp_Developer"; EXCEPTION WHEN others THEN NULL; END $$;
DO $$ BEGIN REVOKE EXECUTE ON FUNCTION __mj_BizAppsForms."spCreateFormResponse" FROM "cdp_Integration"; EXCEPTION WHEN others THEN NULL; END $$;
DO $$ BEGIN GRANT EXECUTE ON FUNCTION __mj_BizAppsForms."spCreateFormResponse" TO "cdp_Developer", "cdp_Integration"; EXCEPTION WHEN others THEN NULL; END $$;
/* spCreate Permissions for MJ_BizApps_Forms: Form Responses */

DO $$ BEGIN REVOKE EXECUTE ON FUNCTION __mj_BizAppsForms."spCreateFormResponse" FROM "cdp_Developer"; EXCEPTION WHEN others THEN NULL; END $$;
DO $$ BEGIN REVOKE EXECUTE ON FUNCTION __mj_BizAppsForms."spCreateFormResponse" FROM "cdp_Integration"; EXCEPTION WHEN others THEN NULL; END $$;
DO $$ BEGIN GRANT EXECUTE ON FUNCTION __mj_BizAppsForms."spCreateFormResponse" TO "cdp_Developer", "cdp_Integration"; EXCEPTION WHEN others THEN NULL; END $$;
/* spUpdate SQL for MJ_BizApps_Forms: Form Responses */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Forms: Form Responses
-- Item: spUpdateFormResponse
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- UPDATE PROCEDURE FOR FormResponse
------------------------------------------------------------;

DO $$ BEGIN REVOKE EXECUTE ON FUNCTION __mj_BizAppsForms."spUpdateFormResponse" FROM "cdp_Developer"; EXCEPTION WHEN others THEN NULL; END $$;
DO $$ BEGIN REVOKE EXECUTE ON FUNCTION __mj_BizAppsForms."spUpdateFormResponse" FROM "cdp_Integration"; EXCEPTION WHEN others THEN NULL; END $$;
DO $$ BEGIN GRANT EXECUTE ON FUNCTION __mj_BizAppsForms."spUpdateFormResponse" TO "cdp_Developer", "cdp_Integration"; EXCEPTION WHEN others THEN NULL; END $$;
DO $$ BEGIN REVOKE EXECUTE ON FUNCTION __mj_BizAppsForms."spUpdateFormResponse" FROM "cdp_Developer"; EXCEPTION WHEN others THEN NULL; END $$;
DO $$ BEGIN REVOKE EXECUTE ON FUNCTION __mj_BizAppsForms."spUpdateFormResponse" FROM "cdp_Integration"; EXCEPTION WHEN others THEN NULL; END $$;
DO $$ BEGIN GRANT EXECUTE ON FUNCTION __mj_BizAppsForms."spUpdateFormResponse" TO "cdp_Developer", "cdp_Integration"; EXCEPTION WHEN others THEN NULL; END $$;
/* spDelete SQL for MJ_BizApps_Forms: Form Responses */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Forms: Form Responses
-- Item: spDeleteFormResponse
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- DELETE PROCEDURE FOR FormResponse
------------------------------------------------------------;

DO $$ BEGIN REVOKE EXECUTE ON FUNCTION __mj_BizAppsForms."spDeleteFormResponse" FROM "cdp_Developer"; EXCEPTION WHEN others THEN NULL; END $$;
DO $$ BEGIN REVOKE EXECUTE ON FUNCTION __mj_BizAppsForms."spDeleteFormResponse" FROM "cdp_Integration"; EXCEPTION WHEN others THEN NULL; END $$;
DO $$ BEGIN GRANT EXECUTE ON FUNCTION __mj_BizAppsForms."spDeleteFormResponse" TO "cdp_Developer", "cdp_Integration"; EXCEPTION WHEN others THEN NULL; END $$;
/* spDelete Permissions for MJ_BizApps_Forms: Form Responses */

DO $$ BEGIN REVOKE EXECUTE ON FUNCTION __mj_BizAppsForms."spDeleteFormResponse" FROM "cdp_Developer"; EXCEPTION WHEN others THEN NULL; END $$;
DO $$ BEGIN REVOKE EXECUTE ON FUNCTION __mj_BizAppsForms."spDeleteFormResponse" FROM "cdp_Integration"; EXCEPTION WHEN others THEN NULL; END $$;
DO $$ BEGIN GRANT EXECUTE ON FUNCTION __mj_BizAppsForms."spDeleteFormResponse" TO "cdp_Developer", "cdp_Integration"; EXCEPTION WHEN others THEN NULL; END $$;
DO $$ BEGIN GRANT EXECUTE ON FUNCTION __mj_BizAppsForms."spClaimRecipientsForSend" TO "cdp_Developer", "cdp_Integration"; EXCEPTION WHEN others THEN NULL; END $$;
DO $$ BEGIN GRANT EXECUTE ON FUNCTION __mj_BizAppsForms."spFormDistributionRecipientLockRow" TO "cdp_Developer", "cdp_Integration"; EXCEPTION WHEN others THEN NULL; END $$;
DO $$ BEGIN REVOKE SELECT ON __mj_BizAppsForms."vwFormDistributionRecipients" FROM "cdp_Integration"; EXCEPTION WHEN others THEN NULL; END $$;
DO $$ BEGIN REVOKE SELECT ON __mj_BizAppsForms."vwFormDistributionRecipients" FROM "cdp_UI"; EXCEPTION WHEN others THEN NULL; END $$;
DO $$ BEGIN REVOKE SELECT ON __mj_BizAppsForms."vwFormDistributionRecipients" FROM "cdp_Developer"; EXCEPTION WHEN others THEN NULL; END $$;
DO $$ BEGIN GRANT SELECT ON __mj_BizAppsForms."vwFormDistributionRecipients" TO "cdp_UI", "cdp_Developer", "cdp_Integration"; EXCEPTION WHEN others THEN NULL; END $$;
/* Base View Permissions SQL for MJ_BizApps_Forms: Form Distribution Recipients */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Forms: Form Distribution Recipients
-- Item: Permissions for vwFormDistributionRecipients
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------;

DO $$ BEGIN REVOKE SELECT ON __mj_BizAppsForms."vwFormDistributionRecipients" FROM "cdp_Integration"; EXCEPTION WHEN others THEN NULL; END $$;
DO $$ BEGIN REVOKE SELECT ON __mj_BizAppsForms."vwFormDistributionRecipients" FROM "cdp_UI"; EXCEPTION WHEN others THEN NULL; END $$;
DO $$ BEGIN REVOKE SELECT ON __mj_BizAppsForms."vwFormDistributionRecipients" FROM "cdp_Developer"; EXCEPTION WHEN others THEN NULL; END $$;
DO $$ BEGIN GRANT SELECT ON __mj_BizAppsForms."vwFormDistributionRecipients" TO "cdp_UI", "cdp_Developer", "cdp_Integration"; EXCEPTION WHEN others THEN NULL; END $$;
/* spCreate SQL for MJ_BizApps_Forms: Form Distribution Recipients */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Forms: Form Distribution Recipients
-- Item: spCreateFormDistributionRecipient
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- CREATE PROCEDURE FOR FormDistributionRecipient
------------------------------------------------------------;

DO $$ BEGIN REVOKE EXECUTE ON FUNCTION __mj_BizAppsForms."spCreateFormDistributionRecipient" FROM "cdp_Integration"; EXCEPTION WHEN others THEN NULL; END $$;
DO $$ BEGIN REVOKE EXECUTE ON FUNCTION __mj_BizAppsForms."spCreateFormDistributionRecipient" FROM "cdp_Developer"; EXCEPTION WHEN others THEN NULL; END $$;
DO $$ BEGIN GRANT EXECUTE ON FUNCTION __mj_BizAppsForms."spCreateFormDistributionRecipient" TO "cdp_Developer", "cdp_Integration"; EXCEPTION WHEN others THEN NULL; END $$;
/* spCreate Permissions for MJ_BizApps_Forms: Form Distribution Recipients */

DO $$ BEGIN REVOKE EXECUTE ON FUNCTION __mj_BizAppsForms."spCreateFormDistributionRecipient" FROM "cdp_Integration"; EXCEPTION WHEN others THEN NULL; END $$;
DO $$ BEGIN REVOKE EXECUTE ON FUNCTION __mj_BizAppsForms."spCreateFormDistributionRecipient" FROM "cdp_Developer"; EXCEPTION WHEN others THEN NULL; END $$;
DO $$ BEGIN GRANT EXECUTE ON FUNCTION __mj_BizAppsForms."spCreateFormDistributionRecipient" TO "cdp_Developer", "cdp_Integration"; EXCEPTION WHEN others THEN NULL; END $$;
/* spUpdate SQL for MJ_BizApps_Forms: Form Distribution Recipients */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Forms: Form Distribution Recipients
-- Item: spUpdateFormDistributionRecipient
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- UPDATE PROCEDURE FOR FormDistributionRecipient
------------------------------------------------------------;

DO $$ BEGIN REVOKE EXECUTE ON FUNCTION __mj_BizAppsForms."spUpdateFormDistributionRecipient" FROM "cdp_Developer"; EXCEPTION WHEN others THEN NULL; END $$;
DO $$ BEGIN REVOKE EXECUTE ON FUNCTION __mj_BizAppsForms."spUpdateFormDistributionRecipient" FROM "cdp_Integration"; EXCEPTION WHEN others THEN NULL; END $$;
DO $$ BEGIN GRANT EXECUTE ON FUNCTION __mj_BizAppsForms."spUpdateFormDistributionRecipient" TO "cdp_Developer", "cdp_Integration"; EXCEPTION WHEN others THEN NULL; END $$;
DO $$ BEGIN REVOKE EXECUTE ON FUNCTION __mj_BizAppsForms."spUpdateFormDistributionRecipient" FROM "cdp_Developer"; EXCEPTION WHEN others THEN NULL; END $$;
DO $$ BEGIN REVOKE EXECUTE ON FUNCTION __mj_BizAppsForms."spUpdateFormDistributionRecipient" FROM "cdp_Integration"; EXCEPTION WHEN others THEN NULL; END $$;
DO $$ BEGIN GRANT EXECUTE ON FUNCTION __mj_BizAppsForms."spUpdateFormDistributionRecipient" TO "cdp_Developer", "cdp_Integration"; EXCEPTION WHEN others THEN NULL; END $$;
/* spDelete SQL for MJ_BizApps_Forms: Form Distribution Recipients */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Forms: Form Distribution Recipients
-- Item: spDeleteFormDistributionRecipient
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- DELETE PROCEDURE FOR FormDistributionRecipient
------------------------------------------------------------;

DO $$ BEGIN REVOKE EXECUTE ON FUNCTION __mj_BizAppsForms."spDeleteFormDistributionRecipient" FROM "cdp_Developer"; EXCEPTION WHEN others THEN NULL; END $$;
DO $$ BEGIN REVOKE EXECUTE ON FUNCTION __mj_BizAppsForms."spDeleteFormDistributionRecipient" FROM "cdp_Integration"; EXCEPTION WHEN others THEN NULL; END $$;
DO $$ BEGIN GRANT EXECUTE ON FUNCTION __mj_BizAppsForms."spDeleteFormDistributionRecipient" TO "cdp_Developer", "cdp_Integration"; EXCEPTION WHEN others THEN NULL; END $$;
/* spDelete Permissions for MJ_BizApps_Forms: Form Distribution Recipients */

DO $$ BEGIN REVOKE EXECUTE ON FUNCTION __mj_BizAppsForms."spDeleteFormDistributionRecipient" FROM "cdp_Developer"; EXCEPTION WHEN others THEN NULL; END $$;
DO $$ BEGIN REVOKE EXECUTE ON FUNCTION __mj_BizAppsForms."spDeleteFormDistributionRecipient" FROM "cdp_Integration"; EXCEPTION WHEN others THEN NULL; END $$;
DO $$ BEGIN GRANT EXECUTE ON FUNCTION __mj_BizAppsForms."spDeleteFormDistributionRecipient" TO "cdp_Developer", "cdp_Integration"; EXCEPTION WHEN others THEN NULL; END $$;
-- ===================== Comments =====================

COMMENT ON TABLE __mj_BizAppsForms."FormDistributionRecipient" IS 'One person an Email distribution is sent to, with their personal link, the response they own and where they are in the invitation lifecycle';

COMMENT ON COLUMN __mj_BizAppsForms."FormDistributionRecipient"."FormDistributionID" IS 'The Email distribution this recipient belongs to';

COMMENT ON COLUMN __mj_BizAppsForms."FormDistributionRecipient"."PersonID" IS 'The bizapps-common Person this recipient is, when the host knows them; their responses are attributed to this person';

COMMENT ON COLUMN __mj_BizAppsForms."FormDistributionRecipient"."Email" IS 'The address the invitation and reminders go to; unique within the distribution, so adding it twice is a no-op';

COMMENT ON COLUMN __mj_BizAppsForms."FormDistributionRecipient"."Name" IS 'The name used to greet the recipient in emails';

COMMENT ON COLUMN __mj_BizAppsForms."FormDistributionRecipient"."ExternalKey" IS 'The caller''s own identifier for this recipient (for example a member or CRM contact id); opaque to Forms';

COMMENT ON COLUMN __mj_BizAppsForms."FormDistributionRecipient"."Status" IS 'Where the recipient is: Pending (not yet invited), Invited, Opened, Started, Submitted, or the terminal Bounced, Declined or Revoked. Moves forward only';

COMMENT ON COLUMN __mj_BizAppsForms."FormDistributionRecipient"."MagicLinkInviteID" IS 'The core magic-link invite behind the personal link, scoped to this recipient (its ResourceID is this row''s ID). Written only by the recipient invitation flow';

COMMENT ON COLUMN __mj_BizAppsForms."FormDistributionRecipient"."InviteToken" IS 'The raw personal-link token, kept (as FormDistribution.PublicLinkToken is) so reminders and copy-link hand out the same link as the first invitation. Replaced only by an explicit reissue';

COMMENT ON COLUMN __mj_BizAppsForms."FormDistributionRecipient"."FormResponseID" IS 'The one response this recipient owns, linked by their first save; any device opening their link resumes it';

COMMENT ON COLUMN __mj_BizAppsForms."FormDistributionRecipient"."InvitedAt" IS 'When the recipient was first invited';

COMMENT ON COLUMN __mj_BizAppsForms."FormDistributionRecipient"."OpenedAt" IS 'When the recipient first opened the form through their link';

COMMENT ON COLUMN __mj_BizAppsForms."FormDistributionRecipient"."StartedAt" IS 'When the recipient first saved an answer';

COMMENT ON COLUMN __mj_BizAppsForms."FormDistributionRecipient"."SubmittedAt" IS 'When the recipient first submitted their response';

COMMENT ON COLUMN __mj_BizAppsForms."FormDistributionRecipient"."LastReminderAt" IS 'When the last reminder was sent; the next is due ReminderIntervalDays after it';

COMMENT ON COLUMN __mj_BizAppsForms."FormDistributionRecipient"."ReminderCount" IS 'How many reminders have been sent; reminders stop at the distribution''s MaxReminders';

COMMENT ON COLUMN __mj_BizAppsForms."FormDistributionRecipient"."LastSendError" IS 'Why the last invitation or reminder email failed to send; cleared by the next successful send';

COMMENT ON COLUMN __mj_BizAppsForms."FormDistribution"."ReminderIntervalDays" IS 'Email distributions: days between reminders to recipients who have not submitted. NULL = no reminders';

COMMENT ON COLUMN __mj_BizAppsForms."FormDistribution"."MaxReminders" IS 'Email distributions: the most reminders any one recipient is sent. 0 = no reminders';

COMMENT ON COLUMN __mj_BizAppsForms."FormResponse"."SubmissionRevision" IS 'Which submission of this response the stored answers are: 1 on first completion, incremented by each accepted edit-after-submit while the distribution is open. Never re-counted against a quota';

COMMENT ON COLUMN __mj_BizAppsForms."FormResponse"."EditOpenRevision" IS 'The revision an owner reopened for editing (Forms.ReopenResponse); a final save naming this revision replaces the answers and clears it. NULL when no edit is open';

COMMENT ON COLUMN __mj_BizAppsForms."FormAutomationEvent"."SubmissionRevision" IS 'The response revision whose completion this event announces; an OnComplete event behind the response''s current revision settles as stale without running';

COMMENT ON COLUMN __mj_BizAppsForms."FormDistributionRecipient"."InviteClaimedAt" IS 'When the latest invitation send claimed this row; prevents overlapping SendInvitations calls from re-claiming a token-less or failed row until the claim lease expires';


-- ===================== Other =====================

/* spUpdate Permissions for MJ_BizApps_Forms: Form Distribution Recipients */

/* spUpdate Permissions for MJ_BizApps_Forms: Form Distributions */

-- =============================================================================================
-- CodeGen output (appended)
-- =============================================================================================
-- `codegen --skip-commands` (workspace MJ source CLI) against the throwaway database Forms_A1_verify
-- (MJ core, bizapps-common and bizapps-tasks heads, Forms through V202612021200, all from shipped
-- migrations) after this file was applied, on 2026-11-22. A second pass emitted nothing.
--
-- EDITS to CodeGen's raw output, none changing what a fresh install ends with:
--   1. The unique-key sync was an UPDATE by the id CodeGen minted for UQ_FormAutomationEvent_Final
--      on the generating database — a row no shipped SQL seeds, so it would match nothing on a host.
--      It is an UPDATE by natural key (the entity resolved by BaseTable + SchemaName, with a THROW)
--      plus a guarded INSERT for hosts that never registered the key.
--   2. The bizapps-common schema is written `${mjSchema}_BizAppsCommon`, as V202609091600 wrote it
--      in this same view, rather than the literal schema name.
-- =============================================================================================
/* SQL text to insert 3 new entity field(s) */

/* Index for Foreign Keys for FormAutomationEvent */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Forms: Form Automation Events
-- Item: Index for Foreign Keys
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------
-- Index for foreign key FormResponseID in table FormAutomationEvent
-- Skipped when the index exists or another unfiltered index already leads with the column.

/* spUpdate Permissions for MJ_BizApps_Forms: Form Automation Events */

/* spUpdate Permissions for MJ_BizApps_Forms: Form Responses */

/* spUpdate Permissions for MJ_BizApps_Forms: Form Distribution Recipients */
