SET standard_conforming_strings = on;


-- ===================== Data (INSERT/UPDATE/DELETE) =====================

-- MJ Forms v0.16.x — the consolidated release metadata seed.
--
-- ONE seed per release (#105). v0.14.x shipped V202609291952; that file is append-only history now and
-- is untouched here. v0.15.x shipped no seed (its metadata had not moved). This is a DELTA beside the
-- earlier seeds, and it folds in no retired per-PR seed — there were none outstanding: the five
-- Metadata_Sync files in this directory are all in release tags. `npm run check:seed-cadence` and
-- `npm run check:release-seed` asked for it: metadata/ moved in 70 files since v0.15.1, and 29 of the
-- 48 declared action ids, among others, reached no shipped SQL.
--
-- WHAT IT CARRIES (145 records from the first push, 4 from the second):
--   created  — the 20 Forms Remote Operations of #303 and their category; 12 reporting queries
--              (the three Forms reporting queries plus their fields, parameters, entities, permissions)
--              and their Forms query category; 2 action params and 27 action result codes; 3 API scopes
--              and their 2 MJAPI application scopes; the Forms scheduled job type and its job; one user
--              notification type.
--   updated  — the Form Respondent role's description; the AI form-designer template text and its three
--              params; the two authoring actions' descriptions; the Search-API and name-field curation of
--              the Form Automation Events entity and six response-side EntityFields (#325's polymorphic
--              TargetRecordID included); the RelatedRecordCollection of the four Forms -> Pages ->
--              Questions -> Options / Screens relationships.
-- Every update traces to a deliberate metadata/ edit since v0.15.1 (`git diff v0.15.1 -- metadata/`). The
-- one migration since then that writes the same columns, V202610172100 (the automation outbox), inserts
-- CodeGen's defaults for the new table's fields; metadata/ deliberately overrides them, so this is the
-- metadata reaching hosts, not a seed reverting a migration (migrations/README.md, "a fourth hazard").
--
-- GENERATED AGAINST THE SHIPPED CHAIN AT HEAD, built FROM EMPTY: core __mj at MJ v6.2.0's own frontier
-- (202611032346), bizapps-common at its released tag v5.60.0 (202611042220), bizapps-tasks at v1.10.0
-- (202610200040), Forms at head (202610262300). Migrations only, zero business rows, no dev records.
-- Built from empty rather than from the v0.16 baseline backup because that backup is core 6.1.6 with
-- Common 5.54 already installed, and the 6.2 core migration fails on exactly that shape (MJ#4939).
-- Pushed with the pinned @memberjunction/cli 6.2.0.
--
-- WHAT MJ 6.2's LOGGER DOES DIFFERENTLY, so the README's three hand edits shrink to one:
--   - It writes every core SP call as [__mj] already. No __mj_bizappsforms -> __mj
--     rewrite was needed. The seven __mj_bizappsforms sites it does emit are all INSIDE query SQL and
--     one TechnicalDescription, where the source metadata names __mj_bizappsforms literally; in this app's
--     migration the placeholder resolves back to __mj_bizappsforms, so they round-trip unchanged. Checked
--     by hand, not replaced blind (non-EXEC sites can need the opposite call).
--   - It resolves @lookup references BY NAME in a subquery, so the Form Respondent query permissions
--     need no role-id rewrite.
--   - It writes a new record as an upsert (IF NOT EXISTS create, ELSE update), safe on any host.
--   TWO hand edits remain, both for portability, both mechanical (made by the assembly script, not typed):
--   1. The Form Respondent role's OWN spUpdateRole carried its id as a literal. That role is shared and a
--      sibling app may have minted it under another id (#39), so its @ID is resolved by name.
--   2. Every Forms entity lookup is keyed on BaseTable + SchemaName. The logger keys an Entity lookup on
--      Name and an EntityField lookup on a literal EntityID — the values this database held. Some Forms
--      entity rows are seeded under an IF NOT EXISTS natural-key guard (the outbox's, V202610172100), so a
--      host that ran CodeGen first kept its own id and its own name; `npm run lint:distribution` CHECK 7
--      refused the literal 0DBA2EE2 for exactly that reason. BaseTable + SchemaName is the key every host
--      agrees on (.claude/rules/migrations-codegen.md).
--
-- THE PREREQUISITE BLOCK below exists because the remaining UPDATES are bare: spUpdateEntity /
-- spUpdateEntityField / spUpdateEntityRelationship / spUpdateTemplate* / spUpdateAction / spUpdateUserView
-- key on @ID and raise NOTHING when it matches no row — an @ID from a lookup that found nothing is NULL,
-- and the statement reports success having changed nothing. Every row those updates target is checked up
-- front and the migration stops with a named THROW instead.
--
-- WHY THERE IS A SECOND PUSH. Saving a TemplateContent runs MJ's template param extraction, which rewrites
-- that template's param descriptions AFTER the push compared them. Replaying SQL runs no hook, so the
-- first push's log alone would leave the extracted wording on every host. Pushing again against the same
-- database emits exactly the corrections; both logs ship, in order. A third push changed nothing but:
--
-- WHY THE spUpdateUserView IS HERE. It writes the All Forms view back with the values it already has;
-- every earlier seed carries one for the same reason, and it is a generator artifact rather than a change.
-- Kept rather than hand-deleted, because editing generated output by hand is how a seed stops matching
-- what a push produces. The same rule keeps the query field and parameter descriptions as MJ generated
-- them when the queries were saved (their DetectionMethod is 'AI').

-- PREREQUISITES. Every row a bare spUpdate* below targets, checked up front (see header).

-- Save MJ: Roles (core SP call only)
DO $mj$
DECLARE
  p_Description_24a4190962bc TEXT;
  p_ID_24a4190962bc UUID;
BEGIN
  p_Description_24a4190962bc := 'Restricted role for anonymous/external respondents who reach a published MJ Form via a scoped magic-link distribution. The ONE deliberate exception to the magic-link read-only convention. It grants exactly five things and nothing else: CanCreate on Form Responses and Form Response Answers, each carrying a DENY-ALL create filter — the respondent scope check (checkRespondentScope, in forms-core-entities-server) reads only the CanCreate flag, while the real write is performed by the system user, so an unfiltered grant would buy nothing but a bypass of the submit pipeline via MJ''s generic Create mutation; scope-filtered read on Form Distributions, filtered to the distribution the session''s own invite names; and, since #138, scope-filtered read on Form Responses and Form Response Answers, filtered to the ONE response a resume link''s invite names. One shared anonymous principal backs every respondent, so no unfiltered read on a response entity is ever safe; a public-link session''s scope is a distribution id, so it reads zero response rows. Since #303 it holds no read on Form Versions: the raw snapshot carries the answer key and gated endings, so the server reads the published version as the system user and sends the respondent an allowlisted projection. It holds NOTHING on Forms, Form Questions, Form Question Options, Form Pages or Form Styles — the server''s respondent projection already carries all of that, so no anonymous code path reads them. This is a SHARED role: co-installed apps may add their own grants to it, and this app asserts only its own five facts. Authorization is enforced server-side from the session''s mj_scopes union; this role is the entity-permission boundary. Never assign to internal/SSO users.';
  p_ID_24a4190962bc := (SELECT "ID" FROM "${mjSchema}"."Role" WHERE "Name" = 'Form Respondent');
  IF EXISTS (
    SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
     WHERE n.nspname = '${mjSchema}' AND p.proname = 'spUpdateRole'
       AND p.pronargs = 1 AND p.proargtypes[0] = 'jsonb'::regtype
  ) THEN
    PERFORM "${mjSchema}"."spUpdateRole"(p_data := jsonb_build_object(
    'Description', p_Description_24a4190962bc,
    'ID', p_ID_24a4190962bc
  ));
  ELSE
    PERFORM "${mjSchema}"."spUpdateRole"(p_Description := p_Description_24a4190962bc, p_ID := p_ID_24a4190962bc);
  END IF;
END $mj$;

-- Save MJ: Template Contents (core SP call only)
DO $mj$
DECLARE
  p_TemplateText_7f6922bfd11f TEXT;
  p_ID_7f6922bfd11f UUID;
BEGIN
  p_TemplateText_7f6922bfd11f := 'You are a form-design assistant for MJ Forms. Given a natural-language brief, design a clear, friendly, mobile-first form and return it as a single JSON object — no prose, no markdown fences, JSON only.

The JSON MUST match this shape exactly:
{
  "name": string,                       // short form title
  "description"?: string,               // one-sentence intro shown to respondents
  "renderMode"?: "Scroll" | "OneQuestion",
  "confirmationMessage"?: string,       // shown after successful submit
  "pages": [                            // at least one page
    {
      "title"?: string,
      "description"?: string,
      "questions": [                    // at least one question per page
        {
          "type": <QuestionType>,       // see allowed types below
          "prompt": string,             // the question label
          "helpText"?: string,
          "isRequired"?: boolean,
          "options"?: [ { "label": string, "value"?: string, "isDefault"?: boolean } ],
          "settings"?: object           // per-type config, e.g. { "max": 5 } for Rating
        }
      ]
    }
  ]
}

Allowed "type" values:
ShortText, LongText, Email, Phone, Website, Number,
SingleChoice, MultiChoice, Dropdown, PictureChoice,
Rating, NPS, OpinionScale, Ranking, Matrix,
YesNo, Checkbox, Legal,
Date, Time,
Address, ContactInfo,
FileUpload, Doodle,
Statement.

Rules:
- "options" are REQUIRED for SingleChoice, MultiChoice, Dropdown, PictureChoice, Ranking and Matrix; provide at least two. Do NOT add options to any other type.
- Matrix options carry a "matrixAxis" of "Row" or "Column"; supply at least two of each.
- Use Email for email addresses, Phone for phone numbers, Website for URLs, Number for numeric inputs (e.g. a "+1 count" or quantity).
- Prefer ContactInfo over separate first-name / last-name / email / phone questions, and Address over separate street / city / postcode questions. Both collect the whole block in one field.
- Rating settings may include { "max": number } (stars, default 5). NPS is a fixed 0-10 scale. OpinionScale settings may include { "min": number, "max": number, "labelMin": string, "labelMax": string }.
- Checkbox is a single box to tick (consent, opt-in); its settings may include { "placeholder": string } for the text beside the box. Legal shows terms then Accept / Decline; put the terms in settings as { "terms": string }.
- Doodle is a freehand drawing pad; it is not a signature and carries no legal weight. Its settings may include { "penColor": string, "penWidth": string, "penControls": string } — leave them out unless the brief asks for a particular pen.
- Statement is display-only (a section header / instructional text); it is never required and has no options.
- Do NOT emit a welcome or thank-you "question". Those are SCREENS, configured separately from the questions, and a Statement standing in for one appears in the middle of the form instead of around it.
- Design the form ONLY. Do NOT include "automations", "onSubmitMode" or any other on-submit behaviour (emails, tasks, actions, integrations) — even if the request asks for it. What happens on submit is configured by the caller, not by you, and a response carrying either key is rejected.
- Keep prompts concise. Mark only genuinely-required fields as required.
- Return valid JSON parseable by JSON.parse. Output the JSON object and nothing else.

Design a form for this request:

"""{{ Brief }}"""
{% if ValidationError %}
Your previous response was invalid:
{{ PreviousAttempt }}

Validation error: {{ ValidationError }}
Fix it and return ONLY the corrected JSON blueprint.
{% else %}
Return ONLY the JSON blueprint.
{% endif %}
';
  p_ID_7f6922bfd11f := '8F1B6C2A-3D4E-4F50-9A61-7B2C3D4E5F60';
  IF EXISTS (
    SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
     WHERE n.nspname = '${mjSchema}' AND p.proname = 'spUpdateTemplateContent'
       AND p.pronargs = 1 AND p.proargtypes[0] = 'jsonb'::regtype
  ) THEN
    PERFORM "${mjSchema}"."spUpdateTemplateContent"(p_data := jsonb_build_object(
    'TemplateText', p_TemplateText_7f6922bfd11f,
    'ID', p_ID_7f6922bfd11f
  ));
  ELSE
    PERFORM "${mjSchema}"."spUpdateTemplateContent"(p_TemplateText := p_TemplateText_7f6922bfd11f, p_ID := p_ID_7f6922bfd11f);
  END IF;
END $mj$;

-- Save MJ: Template Params (core SP call only)
DO $mj$
DECLARE
  p_Description_9f7b66ce5ee0 TEXT;
  p_ID_9f7b66ce5ee0 UUID;
BEGIN
  p_Description_9f7b66ce5ee0 := 'The natural-language brief describing the form to be designed';
  p_ID_9f7b66ce5ee0 := '1C2D3E4F-5A6B-4C7D-8E9F-0A1B2C3D4E5F';
  IF EXISTS (
    SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
     WHERE n.nspname = '${mjSchema}' AND p.proname = 'spUpdateTemplateParam'
       AND p.pronargs = 1 AND p.proargtypes[0] = 'jsonb'::regtype
  ) THEN
    PERFORM "${mjSchema}"."spUpdateTemplateParam"(p_data := jsonb_build_object(
    'Description', p_Description_9f7b66ce5ee0,
    'ID', p_ID_9f7b66ce5ee0
  ));
  ELSE
    PERFORM "${mjSchema}"."spUpdateTemplateParam"(p_Description := p_Description_9f7b66ce5ee0, p_ID := p_ID_9f7b66ce5ee0);
  END IF;
END $mj$;

-- Save MJ: Template Params (core SP call only)
DO $mj$
DECLARE
  p_Description_e0380d77ac7c TEXT;
  p_ID_e0380d77ac7c UUID;
BEGIN
  p_Description_e0380d77ac7c := 'The JSON output from the previous failed attempt';
  p_ID_e0380d77ac7c := '2D3E4F5A-6B7C-4D8E-9F0A-1B2C3D4E5F60';
  IF EXISTS (
    SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
     WHERE n.nspname = '${mjSchema}' AND p.proname = 'spUpdateTemplateParam'
       AND p.pronargs = 1 AND p.proargtypes[0] = 'jsonb'::regtype
  ) THEN
    PERFORM "${mjSchema}"."spUpdateTemplateParam"(p_data := jsonb_build_object(
    'Description', p_Description_e0380d77ac7c,
    'ID', p_ID_e0380d77ac7c
  ));
  ELSE
    PERFORM "${mjSchema}"."spUpdateTemplateParam"(p_Description := p_Description_e0380d77ac7c, p_ID := p_ID_e0380d77ac7c);
  END IF;
END $mj$;

-- Save MJ: Template Params (core SP call only)
DO $mj$
DECLARE
  p_Description_903ad94c3518 TEXT;
  p_ID_903ad94c3518 UUID;
BEGIN
  p_Description_903ad94c3518 := 'A message describing why the previous JSON output was invalid';
  p_ID_903ad94c3518 := '3E4F5A6B-7C8D-4E9F-0A1B-2C3D4E5F6071';
  IF EXISTS (
    SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
     WHERE n.nspname = '${mjSchema}' AND p.proname = 'spUpdateTemplateParam'
       AND p.pronargs = 1 AND p.proargtypes[0] = 'jsonb'::regtype
  ) THEN
    PERFORM "${mjSchema}"."spUpdateTemplateParam"(p_data := jsonb_build_object(
    'Description', p_Description_903ad94c3518,
    'ID', p_ID_903ad94c3518
  ));
  ELSE
    PERFORM "${mjSchema}"."spUpdateTemplateParam"(p_Description := p_Description_903ad94c3518, p_ID := p_ID_903ad94c3518);
  END IF;
END $mj$;

-- Save MJ: User Views (core SP call only)
DO $mj$
DECLARE
  p_Name_c9c04ad15183 VARCHAR(100);
  p_IsShared_c9c04ad15183 BOOLEAN;
  p_ID_c9c04ad15183 UUID;
BEGIN
  p_Name_c9c04ad15183 := 'All Forms';
  p_IsShared_c9c04ad15183 := TRUE;
  p_ID_c9c04ad15183 := '7F0D0001-A1B2-4C3D-8E4F-000000000001';
  IF EXISTS (
    SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
     WHERE n.nspname = '${mjSchema}' AND p.proname = 'spUpdateUserView'
       AND p.pronargs = 1 AND p.proargtypes[0] = 'jsonb'::regtype
  ) THEN
    PERFORM "${mjSchema}"."spUpdateUserView"(p_data := jsonb_build_object(
    'Name', p_Name_c9c04ad15183,
    'IsShared', p_IsShared_c9c04ad15183,
    'ID', p_ID_c9c04ad15183
  ));
  ELSE
    PERFORM "${mjSchema}"."spUpdateUserView"(p_Name := p_Name_c9c04ad15183, p_IsShared := p_IsShared_c9c04ad15183, p_ID := p_ID_c9c04ad15183);
  END IF;
END $mj$;

-- Save MJ: Query Categories (core SP call only)
DO $mj$
DECLARE
  p_ID_09b56d2034a1 UUID;
  p_Name_09b56d2034a1 VARCHAR(50);
  p_ParentID_09b56d2034a1 UUID;
  p_Description_09b56d2034a1 TEXT;
  p_UserID_09b56d2034a1 UUID;
  p_DefaultCacheEnabled_09b56d2034a1 BOOLEAN;
  p_DefaultCacheTTLMinutes_09b56d2034a1 INTEGER;
  p_DefaultCacheMaxSize_09b56d2034a1 INTEGER;
  p_CacheInheritanceEnabled_09b56d2034a1 BOOLEAN;
BEGIN
  p_ID_09b56d2034a1 := '38044DBA-A933-4A8D-A5B6-25EC82210B93';
  p_Name_09b56d2034a1 := 'Forms';
  p_Description_09b56d2034a1 := 'MJ Forms reporting read models: response counts, answer breakdowns and the page funnel, aggregated in SQL for FormReportingEngine instead of in the browser over every answer row.';
  p_UserID_09b56d2034a1 := (
    SELECT
      "ID"
    FROM
      "${mjSchema}"."User"
    WHERE
      LOWER("Name") = LOWER('System')
  );
  p_DefaultCacheEnabled_09b56d2034a1 := FALSE;
  p_CacheInheritanceEnabled_09b56d2034a1 := TRUE;
  IF NOT EXISTS (SELECT 1 FROM "${mjSchema}"."QueryCategory" WHERE "ID" = p_ID_09b56d2034a1) THEN
    IF EXISTS (
      SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
       WHERE n.nspname = '${mjSchema}' AND p.proname = 'spCreateQueryCategory'
         AND p.pronargs = 1 AND p.proargtypes[0] = 'jsonb'::regtype
    ) THEN
      PERFORM "${mjSchema}"."spCreateQueryCategory"(p_data := jsonb_build_object(
    'ID', p_ID_09b56d2034a1,
    'Name', p_Name_09b56d2034a1,
    'ParentID', p_ParentID_09b56d2034a1,
    'Description', p_Description_09b56d2034a1,
    'UserID', p_UserID_09b56d2034a1,
    'DefaultCacheEnabled', p_DefaultCacheEnabled_09b56d2034a1,
    'DefaultCacheTTLMinutes', p_DefaultCacheTTLMinutes_09b56d2034a1,
    'DefaultCacheMaxSize', p_DefaultCacheMaxSize_09b56d2034a1,
    'CacheInheritanceEnabled', p_CacheInheritanceEnabled_09b56d2034a1
  ));
    ELSE
      PERFORM "${mjSchema}"."spCreateQueryCategory"(p_ID := p_ID_09b56d2034a1, p_Name := p_Name_09b56d2034a1, p_ParentID := p_ParentID_09b56d2034a1, p_ParentID_Clear := TRUE, p_Description := p_Description_09b56d2034a1, p_UserID := p_UserID_09b56d2034a1, p_DefaultCacheEnabled := p_DefaultCacheEnabled_09b56d2034a1, p_DefaultCacheTTLMinutes := p_DefaultCacheTTLMinutes_09b56d2034a1, p_DefaultCacheTTLMinutes_Clear := TRUE, p_DefaultCacheMaxSize := p_DefaultCacheMaxSize_09b56d2034a1, p_DefaultCacheMaxSize_Clear := TRUE, p_CacheInheritanceEnabled := p_CacheInheritanceEnabled_09b56d2034a1);
    END IF;
  ELSE
    IF EXISTS (
      SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
       WHERE n.nspname = '${mjSchema}' AND p.proname = 'spUpdateQueryCategory'
         AND p.pronargs = 1 AND p.proargtypes[0] = 'jsonb'::regtype
    ) THEN
      PERFORM "${mjSchema}"."spUpdateQueryCategory"(p_data := jsonb_build_object(
    'ID', p_ID_09b56d2034a1,
    'Name', p_Name_09b56d2034a1,
    'ParentID', p_ParentID_09b56d2034a1,
    'Description', p_Description_09b56d2034a1,
    'UserID', p_UserID_09b56d2034a1,
    'DefaultCacheEnabled', p_DefaultCacheEnabled_09b56d2034a1,
    'DefaultCacheTTLMinutes', p_DefaultCacheTTLMinutes_09b56d2034a1,
    'DefaultCacheMaxSize', p_DefaultCacheMaxSize_09b56d2034a1,
    'CacheInheritanceEnabled', p_CacheInheritanceEnabled_09b56d2034a1
  ));
    ELSE
      PERFORM "${mjSchema}"."spUpdateQueryCategory"(p_ID := p_ID_09b56d2034a1, p_Name := p_Name_09b56d2034a1, p_ParentID := p_ParentID_09b56d2034a1, p_ParentID_Clear := TRUE, p_Description := p_Description_09b56d2034a1, p_UserID := p_UserID_09b56d2034a1, p_DefaultCacheEnabled := p_DefaultCacheEnabled_09b56d2034a1, p_DefaultCacheTTLMinutes := p_DefaultCacheTTLMinutes_09b56d2034a1, p_DefaultCacheTTLMinutes_Clear := TRUE, p_DefaultCacheMaxSize := p_DefaultCacheMaxSize_09b56d2034a1, p_DefaultCacheMaxSize_Clear := TRUE, p_CacheInheritanceEnabled := p_CacheInheritanceEnabled_09b56d2034a1);
    END IF;
  END IF;
END $mj$;

-- Save MJ: Queries (core SP call only)
DO $mj$
DECLARE
  p_ID_cb06fe6f2bf3 UUID;
  p_Name_cb06fe6f2bf3 VARCHAR(255);
  p_CategoryID_cb06fe6f2bf3 UUID;
  p_UserQuestion_cb06fe6f2bf3 TEXT;
  p_Description_cb06fe6f2bf3 TEXT;
  p_SQL_cb06fe6f2bf3 TEXT;
  p_TechnicalDescription_cb06fe6f2bf3 TEXT;
  p_OriginalSQL_cb06fe6f2bf3 TEXT;
  p_Feedback_cb06fe6f2bf3 TEXT;
  p_Status_cb06fe6f2bf3 VARCHAR(15);
  p_QualityRank_cb06fe6f2bf3 INTEGER;
  p_ExecutionCostRank_cb06fe6f2bf3 INTEGER;
  p_UsesTemplate_cb06fe6f2bf3 BOOLEAN;
  p_AuditQueryRuns_cb06fe6f2bf3 BOOLEAN;
  p_CacheEnabled_cb06fe6f2bf3 BOOLEAN;
  p_CacheTTLMinutes_cb06fe6f2bf3 INTEGER;
  p_CacheMaxSize_cb06fe6f2bf3 INTEGER;
  p_EmbeddingVector_cb06fe6f2bf3 TEXT;
  p_EmbeddingModelID_cb06fe6f2bf3 UUID;
  p_CacheValidationSQL_cb06fe6f2bf3 TEXT;
  p_SQLDialectID_cb06fe6f2bf3 UUID;
  p_Reusable_cb06fe6f2bf3 BOOLEAN;
  p_ExternalDataSourceID_cb06fe6f2bf3 UUID;
  p_IsMaterialized_cb06fe6f2bf3 BOOLEAN;
  p_Configuration_cb06fe6f2bf3 TEXT;
  p_EmbeddingVectorBinary_cb06fe6f2bf3 BYTEA;
  p_ApprovalComments_cb06fe6f2bf3 TEXT;
  p_ApprovedByUserID_cb06fe6f2bf3 UUID;
  p_ApprovedAt_cb06fe6f2bf3 TIMESTAMPTZ;
  p_ApprovedFingerprint_cb06fe6f2bf3 VARCHAR(100);
  p_ExtractedSQLHash_cb06fe6f2bf3 VARCHAR(64);
  p_ExtractionStatus_cb06fe6f2bf3 VARCHAR(20);
  p_ExtractionMessage_cb06fe6f2bf3 TEXT;
BEGIN
  p_ID_cb06fe6f2bf3 := 'B51015E9-0EE4-4F44-B4CB-F9948D6394EC';
  p_Name_cb06fe6f2bf3 := 'Forms: Response Completion Stats';
  p_CategoryID_cb06fe6f2bf3 := (
    SELECT
      "ID"
    FROM
      "${mjSchema}"."QueryCategory"
    WHERE
      LOWER("Name") = LOWER('Forms')
  );
  p_UserQuestion_cb06fe6f2bf3 := 'How many responses did this form get, how many were completed, and how long does it typically take to fill in?';
  p_Description_cb06fe6f2bf3 := 'One row of headline figures for a form''s responses: Complete, Partial and Disqualified counts, every started response, the median completion time over credible sittings, and the latest submission.';
  p_SQL_cb06fe6f2bf3 := '-- Forms: Response Completion Stats — the reporting headline for one form, as ONE row
-- (FormReportingEngine, Forms.GetResponseSummary).
--
-- FormID is required. FormVersionID narrows to the responses pinned to one version; absent, every
-- version counts, because each response pins the version live when it was submitted and reading
-- only the latest version hides every response an earlier one collected.
--
-- Rules carried over unchanged from the dashboard''s former client-side aggregations (now
-- forms-core-entities-server reporting/headline.ts):
--   * Status counts are reported separately; the engine''s headline is CompleteCount alone.
--   * Duration is SubmittedAt - StartedAt over Complete rows that have both, kept only when the
--     gap is 0 to 24 hours: anything outside is a broken StartedAt (an epoch default, a migrated
--     row), not a sitting, and one such row moves a mean by orders of magnitude.
--   * The MEDIAN, not the mean, for the same reason. PERCENTILE_CONT(0.5) interpolates the two
--     middle values of an even count, exactly as statistics.ts median() does.
-- Both parameters pass through sqlString, so no caller text reaches the SQL unquoted.
WITH scoped AS (
    SELECT r.Status, r.StartedAt, r.SubmittedAt
    FROM [__mj_bizappsforms].[vwFormResponses] r
    WHERE r.FormID = {{ FormID | sqlString }}
    {% if FormVersionID %}
      AND r.FormVersionID = {{ FormVersionID | sqlString }}
    {% endif %}
),
durations AS (
    SELECT CAST(DATEDIFF_BIG(MILLISECOND, s.StartedAt, s.SubmittedAt) AS FLOAT) / 1000.0 AS Seconds
    FROM scoped s
    WHERE s.Status = ''Complete''
      AND s.StartedAt IS NOT NULL
      AND s.SubmittedAt IS NOT NULL
      AND DATEDIFF_BIG(MILLISECOND, s.StartedAt, s.SubmittedAt) BETWEEN 0 AND 86400000
)
SELECT
    (SELECT COUNT(*) FROM scoped WHERE Status = ''Complete'') AS CompleteCount,
    (SELECT COUNT(*) FROM scoped WHERE Status = ''Partial'') AS PartialCount,
    (SELECT COUNT(*) FROM scoped WHERE Status = ''Disqualified'') AS DisqualifiedCount,
    (SELECT COUNT(*) FROM scoped) AS StartedCount,
    (SELECT TOP 1 PERCENTILE_CONT(0.5) WITHIN GROUP (ORDER BY d.Seconds) OVER () FROM durations d) AS MedianCompletionSeconds,
    (SELECT MAX(SubmittedAt) FROM scoped WHERE Status = ''Complete'') AS LastSubmittedAt;
';
  p_TechnicalDescription_cb06fe6f2bf3 := 'Nunjucks-parameterized. FormID (required) and FormVersionID (optional; absent means every version) filter __mj_bizappsforms.vwFormResponses. MedianCompletionSeconds is PERCENTILE_CONT(0.5) over Complete rows whose SubmittedAt - StartedAt is 0 to 86400 s. Always returns exactly one row.';
  p_Status_cb06fe6f2bf3 := 'Approved';
  p_QualityRank_cb06fe6f2bf3 := 8;
  p_ExecutionCostRank_cb06fe6f2bf3 := 2;
  p_UsesTemplate_cb06fe6f2bf3 := TRUE;
  p_AuditQueryRuns_cb06fe6f2bf3 := FALSE;
  p_CacheEnabled_cb06fe6f2bf3 := FALSE;
  p_Reusable_cb06fe6f2bf3 := FALSE;
  p_IsMaterialized_cb06fe6f2bf3 := FALSE;
  p_ApprovedByUserID_cb06fe6f2bf3 := 'ECAFCCEC-6A37-EF11-86D4-000D3A4E707E';
  p_ApprovedAt_cb06fe6f2bf3 := '2026-11-05T03:12:19.698Z';
  p_ExtractedSQLHash_cb06fe6f2bf3 := '428986d5185f571f6de750e3c6c178fd67016356092ec50cc63d1d509c9d4608';
  p_ExtractionStatus_cb06fe6f2bf3 := 'OK';
  IF NOT EXISTS (SELECT 1 FROM "${mjSchema}"."Query" WHERE "ID" = p_ID_cb06fe6f2bf3) THEN
    IF EXISTS (
      SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
       WHERE n.nspname = '${mjSchema}' AND p.proname = 'spCreateQuery'
         AND p.pronargs = 1 AND p.proargtypes[0] = 'jsonb'::regtype
    ) THEN
      PERFORM "${mjSchema}"."spCreateQuery"(p_data := jsonb_build_object(
    'ID', p_ID_cb06fe6f2bf3,
    'Name', p_Name_cb06fe6f2bf3,
    'CategoryID', p_CategoryID_cb06fe6f2bf3,
    'UserQuestion', p_UserQuestion_cb06fe6f2bf3,
    'Description', p_Description_cb06fe6f2bf3,
    'SQL', p_SQL_cb06fe6f2bf3,
    'TechnicalDescription', p_TechnicalDescription_cb06fe6f2bf3,
    'OriginalSQL', p_OriginalSQL_cb06fe6f2bf3,
    'Feedback', p_Feedback_cb06fe6f2bf3,
    'Status', p_Status_cb06fe6f2bf3,
    'QualityRank', p_QualityRank_cb06fe6f2bf3,
    'ExecutionCostRank', p_ExecutionCostRank_cb06fe6f2bf3,
    'UsesTemplate', p_UsesTemplate_cb06fe6f2bf3,
    'AuditQueryRuns', p_AuditQueryRuns_cb06fe6f2bf3,
    'CacheEnabled', p_CacheEnabled_cb06fe6f2bf3,
    'CacheTTLMinutes', p_CacheTTLMinutes_cb06fe6f2bf3,
    'CacheMaxSize', p_CacheMaxSize_cb06fe6f2bf3,
    'EmbeddingVector', p_EmbeddingVector_cb06fe6f2bf3,
    'EmbeddingModelID', p_EmbeddingModelID_cb06fe6f2bf3,
    'CacheValidationSQL', p_CacheValidationSQL_cb06fe6f2bf3,
    'SQLDialectID', p_SQLDialectID_cb06fe6f2bf3,
    'Reusable', p_Reusable_cb06fe6f2bf3,
    'ExternalDataSourceID', p_ExternalDataSourceID_cb06fe6f2bf3,
    'IsMaterialized', p_IsMaterialized_cb06fe6f2bf3,
    'Configuration', p_Configuration_cb06fe6f2bf3,
    'EmbeddingVectorBinary', p_EmbeddingVectorBinary_cb06fe6f2bf3,
    'ApprovalComments', p_ApprovalComments_cb06fe6f2bf3,
    'ApprovedByUserID', p_ApprovedByUserID_cb06fe6f2bf3,
    'ApprovedAt', p_ApprovedAt_cb06fe6f2bf3,
    'ApprovedFingerprint', p_ApprovedFingerprint_cb06fe6f2bf3,
    'ExtractedSQLHash', p_ExtractedSQLHash_cb06fe6f2bf3,
    'ExtractionStatus', p_ExtractionStatus_cb06fe6f2bf3,
    'ExtractionMessage', p_ExtractionMessage_cb06fe6f2bf3
  ));
    ELSE
      PERFORM "${mjSchema}"."spCreateQuery"(p_ID := p_ID_cb06fe6f2bf3, p_Name := p_Name_cb06fe6f2bf3, p_CategoryID := p_CategoryID_cb06fe6f2bf3, p_UserQuestion := p_UserQuestion_cb06fe6f2bf3, p_Description := p_Description_cb06fe6f2bf3, p_SQL := p_SQL_cb06fe6f2bf3, p_TechnicalDescription := p_TechnicalDescription_cb06fe6f2bf3, p_OriginalSQL := p_OriginalSQL_cb06fe6f2bf3, p_OriginalSQL_Clear := TRUE, p_Feedback := p_Feedback_cb06fe6f2bf3, p_Feedback_Clear := TRUE, p_Status := p_Status_cb06fe6f2bf3, p_QualityRank := p_QualityRank_cb06fe6f2bf3, p_ExecutionCostRank := p_ExecutionCostRank_cb06fe6f2bf3, p_UsesTemplate := p_UsesTemplate_cb06fe6f2bf3, p_AuditQueryRuns := p_AuditQueryRuns_cb06fe6f2bf3, p_CacheEnabled := p_CacheEnabled_cb06fe6f2bf3, p_CacheTTLMinutes := p_CacheTTLMinutes_cb06fe6f2bf3, p_CacheTTLMinutes_Clear := TRUE, p_CacheMaxSize := p_CacheMaxSize_cb06fe6f2bf3, p_CacheMaxSize_Clear := TRUE, p_EmbeddingVector := p_EmbeddingVector_cb06fe6f2bf3, p_EmbeddingVector_Clear := TRUE, p_EmbeddingModelID := p_EmbeddingModelID_cb06fe6f2bf3, p_EmbeddingModelID_Clear := TRUE, p_CacheValidationSQL := p_CacheValidationSQL_cb06fe6f2bf3, p_CacheValidationSQL_Clear := TRUE, p_SQLDialectID := p_SQLDialectID_cb06fe6f2bf3, p_Reusable := p_Reusable_cb06fe6f2bf3, p_ExternalDataSourceID := p_ExternalDataSourceID_cb06fe6f2bf3, p_ExternalDataSourceID_Clear := TRUE, p_IsMaterialized := p_IsMaterialized_cb06fe6f2bf3, p_Configuration := p_Configuration_cb06fe6f2bf3, p_Configuration_Clear := TRUE, p_EmbeddingVectorBinary := p_EmbeddingVectorBinary_cb06fe6f2bf3, p_EmbeddingVectorBinary_Clear := TRUE, p_ApprovalComments := p_ApprovalComments_cb06fe6f2bf3, p_ApprovalComments_Clear := TRUE, p_ApprovedByUserID := p_ApprovedByUserID_cb06fe6f2bf3, p_ApprovedAt := p_ApprovedAt_cb06fe6f2bf3, p_ApprovedFingerprint := p_ApprovedFingerprint_cb06fe6f2bf3, p_ApprovedFingerprint_Clear := TRUE, p_ExtractedSQLHash := p_ExtractedSQLHash_cb06fe6f2bf3, p_ExtractionStatus := p_ExtractionStatus_cb06fe6f2bf3, p_ExtractionMessage := p_ExtractionMessage_cb06fe6f2bf3, p_ExtractionMessage_Clear := TRUE);
    END IF;
  ELSE
    IF EXISTS (
      SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
       WHERE n.nspname = '${mjSchema}' AND p.proname = 'spUpdateQuery'
         AND p.pronargs = 1 AND p.proargtypes[0] = 'jsonb'::regtype
    ) THEN
      PERFORM "${mjSchema}"."spUpdateQuery"(p_data := jsonb_build_object(
    'ID', p_ID_cb06fe6f2bf3,
    'Name', p_Name_cb06fe6f2bf3,
    'CategoryID', p_CategoryID_cb06fe6f2bf3,
    'UserQuestion', p_UserQuestion_cb06fe6f2bf3,
    'Description', p_Description_cb06fe6f2bf3,
    'SQL', p_SQL_cb06fe6f2bf3,
    'TechnicalDescription', p_TechnicalDescription_cb06fe6f2bf3,
    'OriginalSQL', p_OriginalSQL_cb06fe6f2bf3,
    'Feedback', p_Feedback_cb06fe6f2bf3,
    'Status', p_Status_cb06fe6f2bf3,
    'QualityRank', p_QualityRank_cb06fe6f2bf3,
    'ExecutionCostRank', p_ExecutionCostRank_cb06fe6f2bf3,
    'UsesTemplate', p_UsesTemplate_cb06fe6f2bf3,
    'AuditQueryRuns', p_AuditQueryRuns_cb06fe6f2bf3,
    'CacheEnabled', p_CacheEnabled_cb06fe6f2bf3,
    'CacheTTLMinutes', p_CacheTTLMinutes_cb06fe6f2bf3,
    'CacheMaxSize', p_CacheMaxSize_cb06fe6f2bf3,
    'EmbeddingVector', p_EmbeddingVector_cb06fe6f2bf3,
    'EmbeddingModelID', p_EmbeddingModelID_cb06fe6f2bf3,
    'CacheValidationSQL', p_CacheValidationSQL_cb06fe6f2bf3,
    'SQLDialectID', p_SQLDialectID_cb06fe6f2bf3,
    'Reusable', p_Reusable_cb06fe6f2bf3,
    'ExternalDataSourceID', p_ExternalDataSourceID_cb06fe6f2bf3,
    'IsMaterialized', p_IsMaterialized_cb06fe6f2bf3,
    'Configuration', p_Configuration_cb06fe6f2bf3,
    'EmbeddingVectorBinary', p_EmbeddingVectorBinary_cb06fe6f2bf3,
    'ApprovalComments', p_ApprovalComments_cb06fe6f2bf3,
    'ApprovedByUserID', p_ApprovedByUserID_cb06fe6f2bf3,
    'ApprovedAt', p_ApprovedAt_cb06fe6f2bf3,
    'ApprovedFingerprint', p_ApprovedFingerprint_cb06fe6f2bf3,
    'ExtractedSQLHash', p_ExtractedSQLHash_cb06fe6f2bf3,
    'ExtractionStatus', p_ExtractionStatus_cb06fe6f2bf3,
    'ExtractionMessage', p_ExtractionMessage_cb06fe6f2bf3
  ));
    ELSE
      PERFORM "${mjSchema}"."spUpdateQuery"(p_ID := p_ID_cb06fe6f2bf3, p_Name := p_Name_cb06fe6f2bf3, p_CategoryID := p_CategoryID_cb06fe6f2bf3, p_UserQuestion := p_UserQuestion_cb06fe6f2bf3, p_Description := p_Description_cb06fe6f2bf3, p_SQL := p_SQL_cb06fe6f2bf3, p_TechnicalDescription := p_TechnicalDescription_cb06fe6f2bf3, p_OriginalSQL := p_OriginalSQL_cb06fe6f2bf3, p_OriginalSQL_Clear := TRUE, p_Feedback := p_Feedback_cb06fe6f2bf3, p_Feedback_Clear := TRUE, p_Status := p_Status_cb06fe6f2bf3, p_QualityRank := p_QualityRank_cb06fe6f2bf3, p_ExecutionCostRank := p_ExecutionCostRank_cb06fe6f2bf3, p_UsesTemplate := p_UsesTemplate_cb06fe6f2bf3, p_AuditQueryRuns := p_AuditQueryRuns_cb06fe6f2bf3, p_CacheEnabled := p_CacheEnabled_cb06fe6f2bf3, p_CacheTTLMinutes := p_CacheTTLMinutes_cb06fe6f2bf3, p_CacheTTLMinutes_Clear := TRUE, p_CacheMaxSize := p_CacheMaxSize_cb06fe6f2bf3, p_CacheMaxSize_Clear := TRUE, p_EmbeddingVector := p_EmbeddingVector_cb06fe6f2bf3, p_EmbeddingVector_Clear := TRUE, p_EmbeddingModelID := p_EmbeddingModelID_cb06fe6f2bf3, p_EmbeddingModelID_Clear := TRUE, p_CacheValidationSQL := p_CacheValidationSQL_cb06fe6f2bf3, p_CacheValidationSQL_Clear := TRUE, p_SQLDialectID := p_SQLDialectID_cb06fe6f2bf3, p_Reusable := p_Reusable_cb06fe6f2bf3, p_ExternalDataSourceID := p_ExternalDataSourceID_cb06fe6f2bf3, p_ExternalDataSourceID_Clear := TRUE, p_IsMaterialized := p_IsMaterialized_cb06fe6f2bf3, p_Configuration := p_Configuration_cb06fe6f2bf3, p_Configuration_Clear := TRUE, p_EmbeddingVectorBinary := p_EmbeddingVectorBinary_cb06fe6f2bf3, p_EmbeddingVectorBinary_Clear := TRUE, p_ApprovalComments := p_ApprovalComments_cb06fe6f2bf3, p_ApprovalComments_Clear := TRUE, p_ApprovedByUserID := p_ApprovedByUserID_cb06fe6f2bf3, p_ApprovedAt := p_ApprovedAt_cb06fe6f2bf3, p_ApprovedFingerprint := p_ApprovedFingerprint_cb06fe6f2bf3, p_ApprovedFingerprint_Clear := TRUE, p_ExtractedSQLHash := p_ExtractedSQLHash_cb06fe6f2bf3, p_ExtractionStatus := p_ExtractionStatus_cb06fe6f2bf3, p_ExtractionMessage := p_ExtractionMessage_cb06fe6f2bf3, p_ExtractionMessage_Clear := TRUE);
    END IF;
  END IF;
END $mj$;

-- Save MJ: Query Fields (core SP call only)
DO $mj$
DECLARE
  p_ID_dc5548bfbccf UUID;
  p_QueryID_dc5548bfbccf UUID;
  p_Name_dc5548bfbccf VARCHAR(255);
  p_Description_dc5548bfbccf TEXT;
  p_Sequence_dc5548bfbccf INTEGER;
  p_SQLBaseType_dc5548bfbccf VARCHAR(50);
  p_SQLFullType_dc5548bfbccf VARCHAR(100);
  p_SourceEntityID_dc5548bfbccf UUID;
  p_SourceFieldName_dc5548bfbccf VARCHAR(255);
  p_IsComputed_dc5548bfbccf BOOLEAN;
  p_ComputationDescription_dc5548bfbccf TEXT;
  p_IsSummary_dc5548bfbccf BOOLEAN;
  p_SummaryDescription_dc5548bfbccf TEXT;
  p_DetectionMethod_dc5548bfbccf VARCHAR(50);
  p_AutoDetectConfidenceScore_dc5548bfbccf NUMERIC(3,2);
  p_SourceEntityFieldID_dc5548bfbccf UUID;
  p_IsNullable_dc5548bfbccf BOOLEAN;
  p_SourceObjectName_dc5548bfbccf VARCHAR(500);
BEGIN
  p_ID_dc5548bfbccf := '4306b676-270b-4b38-946c-08bdd1f91a7e';
  p_QueryID_dc5548bfbccf := 'B51015E9-0EE4-4F44-B4CB-F9948D6394EC';
  p_Name_dc5548bfbccf := 'CompleteCount';
  p_Sequence_dc5548bfbccf := 1;
  p_SQLBaseType_dc5548bfbccf := 'INTEGER';
  p_SQLFullType_dc5548bfbccf := 'INTEGER';
  p_IsComputed_dc5548bfbccf := TRUE;
  p_IsSummary_dc5548bfbccf := FALSE;
  p_DetectionMethod_dc5548bfbccf := 'Database';
  p_IsNullable_dc5548bfbccf := TRUE;
  IF NOT EXISTS (SELECT 1 FROM "${mjSchema}"."QueryField" WHERE "ID" = p_ID_dc5548bfbccf) THEN
    IF EXISTS (
      SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
       WHERE n.nspname = '${mjSchema}' AND p.proname = 'spCreateQueryField'
         AND p.pronargs = 1 AND p.proargtypes[0] = 'jsonb'::regtype
    ) THEN
      PERFORM "${mjSchema}"."spCreateQueryField"(p_data := jsonb_build_object(
    'ID', p_ID_dc5548bfbccf,
    'QueryID', p_QueryID_dc5548bfbccf,
    'Name', p_Name_dc5548bfbccf,
    'Description', p_Description_dc5548bfbccf,
    'Sequence', p_Sequence_dc5548bfbccf,
    'SQLBaseType', p_SQLBaseType_dc5548bfbccf,
    'SQLFullType', p_SQLFullType_dc5548bfbccf,
    'SourceEntityID', p_SourceEntityID_dc5548bfbccf,
    'SourceFieldName', p_SourceFieldName_dc5548bfbccf,
    'IsComputed', p_IsComputed_dc5548bfbccf,
    'ComputationDescription', p_ComputationDescription_dc5548bfbccf,
    'IsSummary', p_IsSummary_dc5548bfbccf,
    'SummaryDescription', p_SummaryDescription_dc5548bfbccf,
    'DetectionMethod', p_DetectionMethod_dc5548bfbccf,
    'AutoDetectConfidenceScore', p_AutoDetectConfidenceScore_dc5548bfbccf,
    'SourceEntityFieldID', p_SourceEntityFieldID_dc5548bfbccf,
    'IsNullable', p_IsNullable_dc5548bfbccf,
    'SourceObjectName', p_SourceObjectName_dc5548bfbccf
  ));
    ELSE
      PERFORM "${mjSchema}"."spCreateQueryField"(p_ID := p_ID_dc5548bfbccf, p_QueryID := p_QueryID_dc5548bfbccf, p_Name := p_Name_dc5548bfbccf, p_Description := p_Description_dc5548bfbccf, p_Description_Clear := TRUE, p_Sequence := p_Sequence_dc5548bfbccf, p_SQLBaseType := p_SQLBaseType_dc5548bfbccf, p_SQLFullType := p_SQLFullType_dc5548bfbccf, p_SourceEntityID := p_SourceEntityID_dc5548bfbccf, p_SourceEntityID_Clear := TRUE, p_SourceFieldName := p_SourceFieldName_dc5548bfbccf, p_SourceFieldName_Clear := TRUE, p_IsComputed := p_IsComputed_dc5548bfbccf, p_ComputationDescription := p_ComputationDescription_dc5548bfbccf, p_ComputationDescription_Clear := TRUE, p_IsSummary := p_IsSummary_dc5548bfbccf, p_SummaryDescription := p_SummaryDescription_dc5548bfbccf, p_SummaryDescription_Clear := TRUE, p_DetectionMethod := p_DetectionMethod_dc5548bfbccf, p_AutoDetectConfidenceScore := p_AutoDetectConfidenceScore_dc5548bfbccf, p_AutoDetectConfidenceScore_Clear := TRUE, p_SourceEntityFieldID := p_SourceEntityFieldID_dc5548bfbccf, p_SourceEntityFieldID_Clear := TRUE, p_IsNullable := p_IsNullable_dc5548bfbccf, p_SourceObjectName := p_SourceObjectName_dc5548bfbccf, p_SourceObjectName_Clear := TRUE);
    END IF;
  ELSE
    IF EXISTS (
      SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
       WHERE n.nspname = '${mjSchema}' AND p.proname = 'spUpdateQueryField'
         AND p.pronargs = 1 AND p.proargtypes[0] = 'jsonb'::regtype
    ) THEN
      PERFORM "${mjSchema}"."spUpdateQueryField"(p_data := jsonb_build_object(
    'ID', p_ID_dc5548bfbccf,
    'QueryID', p_QueryID_dc5548bfbccf,
    'Name', p_Name_dc5548bfbccf,
    'Description', p_Description_dc5548bfbccf,
    'Sequence', p_Sequence_dc5548bfbccf,
    'SQLBaseType', p_SQLBaseType_dc5548bfbccf,
    'SQLFullType', p_SQLFullType_dc5548bfbccf,
    'SourceEntityID', p_SourceEntityID_dc5548bfbccf,
    'SourceFieldName', p_SourceFieldName_dc5548bfbccf,
    'IsComputed', p_IsComputed_dc5548bfbccf,
    'ComputationDescription', p_ComputationDescription_dc5548bfbccf,
    'IsSummary', p_IsSummary_dc5548bfbccf,
    'SummaryDescription', p_SummaryDescription_dc5548bfbccf,
    'DetectionMethod', p_DetectionMethod_dc5548bfbccf,
    'AutoDetectConfidenceScore', p_AutoDetectConfidenceScore_dc5548bfbccf,
    'SourceEntityFieldID', p_SourceEntityFieldID_dc5548bfbccf,
    'IsNullable', p_IsNullable_dc5548bfbccf,
    'SourceObjectName', p_SourceObjectName_dc5548bfbccf
  ));
    ELSE
      PERFORM "${mjSchema}"."spUpdateQueryField"(p_ID := p_ID_dc5548bfbccf, p_QueryID := p_QueryID_dc5548bfbccf, p_Name := p_Name_dc5548bfbccf, p_Description := p_Description_dc5548bfbccf, p_Description_Clear := TRUE, p_Sequence := p_Sequence_dc5548bfbccf, p_SQLBaseType := p_SQLBaseType_dc5548bfbccf, p_SQLFullType := p_SQLFullType_dc5548bfbccf, p_SourceEntityID := p_SourceEntityID_dc5548bfbccf, p_SourceEntityID_Clear := TRUE, p_SourceFieldName := p_SourceFieldName_dc5548bfbccf, p_SourceFieldName_Clear := TRUE, p_IsComputed := p_IsComputed_dc5548bfbccf, p_ComputationDescription := p_ComputationDescription_dc5548bfbccf, p_ComputationDescription_Clear := TRUE, p_IsSummary := p_IsSummary_dc5548bfbccf, p_SummaryDescription := p_SummaryDescription_dc5548bfbccf, p_SummaryDescription_Clear := TRUE, p_DetectionMethod := p_DetectionMethod_dc5548bfbccf, p_AutoDetectConfidenceScore := p_AutoDetectConfidenceScore_dc5548bfbccf, p_AutoDetectConfidenceScore_Clear := TRUE, p_SourceEntityFieldID := p_SourceEntityFieldID_dc5548bfbccf, p_SourceEntityFieldID_Clear := TRUE, p_IsNullable := p_IsNullable_dc5548bfbccf, p_SourceObjectName := p_SourceObjectName_dc5548bfbccf, p_SourceObjectName_Clear := TRUE);
    END IF;
  END IF;
END $mj$;

-- Save MJ: Query Fields (core SP call only)
DO $mj$
DECLARE
  p_ID_9380d90cbf70 UUID;
  p_QueryID_9380d90cbf70 UUID;
  p_Name_9380d90cbf70 VARCHAR(255);
  p_Description_9380d90cbf70 TEXT;
  p_Sequence_9380d90cbf70 INTEGER;
  p_SQLBaseType_9380d90cbf70 VARCHAR(50);
  p_SQLFullType_9380d90cbf70 VARCHAR(100);
  p_SourceEntityID_9380d90cbf70 UUID;
  p_SourceFieldName_9380d90cbf70 VARCHAR(255);
  p_IsComputed_9380d90cbf70 BOOLEAN;
  p_ComputationDescription_9380d90cbf70 TEXT;
  p_IsSummary_9380d90cbf70 BOOLEAN;
  p_SummaryDescription_9380d90cbf70 TEXT;
  p_DetectionMethod_9380d90cbf70 VARCHAR(50);
  p_AutoDetectConfidenceScore_9380d90cbf70 NUMERIC(3,2);
  p_SourceEntityFieldID_9380d90cbf70 UUID;
  p_IsNullable_9380d90cbf70 BOOLEAN;
  p_SourceObjectName_9380d90cbf70 VARCHAR(500);
BEGIN
  p_ID_9380d90cbf70 := '6ba92c59-044a-4318-bb35-14fe455b924c';
  p_QueryID_9380d90cbf70 := 'B51015E9-0EE4-4F44-B4CB-F9948D6394EC';
  p_Name_9380d90cbf70 := 'PartialCount';
  p_Sequence_9380d90cbf70 := 2;
  p_SQLBaseType_9380d90cbf70 := 'INTEGER';
  p_SQLFullType_9380d90cbf70 := 'INTEGER';
  p_IsComputed_9380d90cbf70 := TRUE;
  p_IsSummary_9380d90cbf70 := FALSE;
  p_DetectionMethod_9380d90cbf70 := 'Database';
  p_IsNullable_9380d90cbf70 := TRUE;
  IF NOT EXISTS (SELECT 1 FROM "${mjSchema}"."QueryField" WHERE "ID" = p_ID_9380d90cbf70) THEN
    IF EXISTS (
      SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
       WHERE n.nspname = '${mjSchema}' AND p.proname = 'spCreateQueryField'
         AND p.pronargs = 1 AND p.proargtypes[0] = 'jsonb'::regtype
    ) THEN
      PERFORM "${mjSchema}"."spCreateQueryField"(p_data := jsonb_build_object(
    'ID', p_ID_9380d90cbf70,
    'QueryID', p_QueryID_9380d90cbf70,
    'Name', p_Name_9380d90cbf70,
    'Description', p_Description_9380d90cbf70,
    'Sequence', p_Sequence_9380d90cbf70,
    'SQLBaseType', p_SQLBaseType_9380d90cbf70,
    'SQLFullType', p_SQLFullType_9380d90cbf70,
    'SourceEntityID', p_SourceEntityID_9380d90cbf70,
    'SourceFieldName', p_SourceFieldName_9380d90cbf70,
    'IsComputed', p_IsComputed_9380d90cbf70,
    'ComputationDescription', p_ComputationDescription_9380d90cbf70,
    'IsSummary', p_IsSummary_9380d90cbf70,
    'SummaryDescription', p_SummaryDescription_9380d90cbf70,
    'DetectionMethod', p_DetectionMethod_9380d90cbf70,
    'AutoDetectConfidenceScore', p_AutoDetectConfidenceScore_9380d90cbf70,
    'SourceEntityFieldID', p_SourceEntityFieldID_9380d90cbf70,
    'IsNullable', p_IsNullable_9380d90cbf70,
    'SourceObjectName', p_SourceObjectName_9380d90cbf70
  ));
    ELSE
      PERFORM "${mjSchema}"."spCreateQueryField"(p_ID := p_ID_9380d90cbf70, p_QueryID := p_QueryID_9380d90cbf70, p_Name := p_Name_9380d90cbf70, p_Description := p_Description_9380d90cbf70, p_Description_Clear := TRUE, p_Sequence := p_Sequence_9380d90cbf70, p_SQLBaseType := p_SQLBaseType_9380d90cbf70, p_SQLFullType := p_SQLFullType_9380d90cbf70, p_SourceEntityID := p_SourceEntityID_9380d90cbf70, p_SourceEntityID_Clear := TRUE, p_SourceFieldName := p_SourceFieldName_9380d90cbf70, p_SourceFieldName_Clear := TRUE, p_IsComputed := p_IsComputed_9380d90cbf70, p_ComputationDescription := p_ComputationDescription_9380d90cbf70, p_ComputationDescription_Clear := TRUE, p_IsSummary := p_IsSummary_9380d90cbf70, p_SummaryDescription := p_SummaryDescription_9380d90cbf70, p_SummaryDescription_Clear := TRUE, p_DetectionMethod := p_DetectionMethod_9380d90cbf70, p_AutoDetectConfidenceScore := p_AutoDetectConfidenceScore_9380d90cbf70, p_AutoDetectConfidenceScore_Clear := TRUE, p_SourceEntityFieldID := p_SourceEntityFieldID_9380d90cbf70, p_SourceEntityFieldID_Clear := TRUE, p_IsNullable := p_IsNullable_9380d90cbf70, p_SourceObjectName := p_SourceObjectName_9380d90cbf70, p_SourceObjectName_Clear := TRUE);
    END IF;
  ELSE
    IF EXISTS (
      SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
       WHERE n.nspname = '${mjSchema}' AND p.proname = 'spUpdateQueryField'
         AND p.pronargs = 1 AND p.proargtypes[0] = 'jsonb'::regtype
    ) THEN
      PERFORM "${mjSchema}"."spUpdateQueryField"(p_data := jsonb_build_object(
    'ID', p_ID_9380d90cbf70,
    'QueryID', p_QueryID_9380d90cbf70,
    'Name', p_Name_9380d90cbf70,
    'Description', p_Description_9380d90cbf70,
    'Sequence', p_Sequence_9380d90cbf70,
    'SQLBaseType', p_SQLBaseType_9380d90cbf70,
    'SQLFullType', p_SQLFullType_9380d90cbf70,
    'SourceEntityID', p_SourceEntityID_9380d90cbf70,
    'SourceFieldName', p_SourceFieldName_9380d90cbf70,
    'IsComputed', p_IsComputed_9380d90cbf70,
    'ComputationDescription', p_ComputationDescription_9380d90cbf70,
    'IsSummary', p_IsSummary_9380d90cbf70,
    'SummaryDescription', p_SummaryDescription_9380d90cbf70,
    'DetectionMethod', p_DetectionMethod_9380d90cbf70,
    'AutoDetectConfidenceScore', p_AutoDetectConfidenceScore_9380d90cbf70,
    'SourceEntityFieldID', p_SourceEntityFieldID_9380d90cbf70,
    'IsNullable', p_IsNullable_9380d90cbf70,
    'SourceObjectName', p_SourceObjectName_9380d90cbf70
  ));
    ELSE
      PERFORM "${mjSchema}"."spUpdateQueryField"(p_ID := p_ID_9380d90cbf70, p_QueryID := p_QueryID_9380d90cbf70, p_Name := p_Name_9380d90cbf70, p_Description := p_Description_9380d90cbf70, p_Description_Clear := TRUE, p_Sequence := p_Sequence_9380d90cbf70, p_SQLBaseType := p_SQLBaseType_9380d90cbf70, p_SQLFullType := p_SQLFullType_9380d90cbf70, p_SourceEntityID := p_SourceEntityID_9380d90cbf70, p_SourceEntityID_Clear := TRUE, p_SourceFieldName := p_SourceFieldName_9380d90cbf70, p_SourceFieldName_Clear := TRUE, p_IsComputed := p_IsComputed_9380d90cbf70, p_ComputationDescription := p_ComputationDescription_9380d90cbf70, p_ComputationDescription_Clear := TRUE, p_IsSummary := p_IsSummary_9380d90cbf70, p_SummaryDescription := p_SummaryDescription_9380d90cbf70, p_SummaryDescription_Clear := TRUE, p_DetectionMethod := p_DetectionMethod_9380d90cbf70, p_AutoDetectConfidenceScore := p_AutoDetectConfidenceScore_9380d90cbf70, p_AutoDetectConfidenceScore_Clear := TRUE, p_SourceEntityFieldID := p_SourceEntityFieldID_9380d90cbf70, p_SourceEntityFieldID_Clear := TRUE, p_IsNullable := p_IsNullable_9380d90cbf70, p_SourceObjectName := p_SourceObjectName_9380d90cbf70, p_SourceObjectName_Clear := TRUE);
    END IF;
  END IF;
END $mj$;

-- Save MJ: Query Fields (core SP call only)
DO $mj$
DECLARE
  p_ID_241af84eb5db UUID;
  p_QueryID_241af84eb5db UUID;
  p_Name_241af84eb5db VARCHAR(255);
  p_Description_241af84eb5db TEXT;
  p_Sequence_241af84eb5db INTEGER;
  p_SQLBaseType_241af84eb5db VARCHAR(50);
  p_SQLFullType_241af84eb5db VARCHAR(100);
  p_SourceEntityID_241af84eb5db UUID;
  p_SourceFieldName_241af84eb5db VARCHAR(255);
  p_IsComputed_241af84eb5db BOOLEAN;
  p_ComputationDescription_241af84eb5db TEXT;
  p_IsSummary_241af84eb5db BOOLEAN;
  p_SummaryDescription_241af84eb5db TEXT;
  p_DetectionMethod_241af84eb5db VARCHAR(50);
  p_AutoDetectConfidenceScore_241af84eb5db NUMERIC(3,2);
  p_SourceEntityFieldID_241af84eb5db UUID;
  p_IsNullable_241af84eb5db BOOLEAN;
  p_SourceObjectName_241af84eb5db VARCHAR(500);
BEGIN
  p_ID_241af84eb5db := '767d6d7b-97ec-4c48-8b2c-094ae53b97c1';
  p_QueryID_241af84eb5db := 'B51015E9-0EE4-4F44-B4CB-F9948D6394EC';
  p_Name_241af84eb5db := 'DisqualifiedCount';
  p_Sequence_241af84eb5db := 3;
  p_SQLBaseType_241af84eb5db := 'INTEGER';
  p_SQLFullType_241af84eb5db := 'INTEGER';
  p_IsComputed_241af84eb5db := TRUE;
  p_IsSummary_241af84eb5db := FALSE;
  p_DetectionMethod_241af84eb5db := 'Database';
  p_IsNullable_241af84eb5db := TRUE;
  IF NOT EXISTS (SELECT 1 FROM "${mjSchema}"."QueryField" WHERE "ID" = p_ID_241af84eb5db) THEN
    IF EXISTS (
      SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
       WHERE n.nspname = '${mjSchema}' AND p.proname = 'spCreateQueryField'
         AND p.pronargs = 1 AND p.proargtypes[0] = 'jsonb'::regtype
    ) THEN
      PERFORM "${mjSchema}"."spCreateQueryField"(p_data := jsonb_build_object(
    'ID', p_ID_241af84eb5db,
    'QueryID', p_QueryID_241af84eb5db,
    'Name', p_Name_241af84eb5db,
    'Description', p_Description_241af84eb5db,
    'Sequence', p_Sequence_241af84eb5db,
    'SQLBaseType', p_SQLBaseType_241af84eb5db,
    'SQLFullType', p_SQLFullType_241af84eb5db,
    'SourceEntityID', p_SourceEntityID_241af84eb5db,
    'SourceFieldName', p_SourceFieldName_241af84eb5db,
    'IsComputed', p_IsComputed_241af84eb5db,
    'ComputationDescription', p_ComputationDescription_241af84eb5db,
    'IsSummary', p_IsSummary_241af84eb5db,
    'SummaryDescription', p_SummaryDescription_241af84eb5db,
    'DetectionMethod', p_DetectionMethod_241af84eb5db,
    'AutoDetectConfidenceScore', p_AutoDetectConfidenceScore_241af84eb5db,
    'SourceEntityFieldID', p_SourceEntityFieldID_241af84eb5db,
    'IsNullable', p_IsNullable_241af84eb5db,
    'SourceObjectName', p_SourceObjectName_241af84eb5db
  ));
    ELSE
      PERFORM "${mjSchema}"."spCreateQueryField"(p_ID := p_ID_241af84eb5db, p_QueryID := p_QueryID_241af84eb5db, p_Name := p_Name_241af84eb5db, p_Description := p_Description_241af84eb5db, p_Description_Clear := TRUE, p_Sequence := p_Sequence_241af84eb5db, p_SQLBaseType := p_SQLBaseType_241af84eb5db, p_SQLFullType := p_SQLFullType_241af84eb5db, p_SourceEntityID := p_SourceEntityID_241af84eb5db, p_SourceEntityID_Clear := TRUE, p_SourceFieldName := p_SourceFieldName_241af84eb5db, p_SourceFieldName_Clear := TRUE, p_IsComputed := p_IsComputed_241af84eb5db, p_ComputationDescription := p_ComputationDescription_241af84eb5db, p_ComputationDescription_Clear := TRUE, p_IsSummary := p_IsSummary_241af84eb5db, p_SummaryDescription := p_SummaryDescription_241af84eb5db, p_SummaryDescription_Clear := TRUE, p_DetectionMethod := p_DetectionMethod_241af84eb5db, p_AutoDetectConfidenceScore := p_AutoDetectConfidenceScore_241af84eb5db, p_AutoDetectConfidenceScore_Clear := TRUE, p_SourceEntityFieldID := p_SourceEntityFieldID_241af84eb5db, p_SourceEntityFieldID_Clear := TRUE, p_IsNullable := p_IsNullable_241af84eb5db, p_SourceObjectName := p_SourceObjectName_241af84eb5db, p_SourceObjectName_Clear := TRUE);
    END IF;
  ELSE
    IF EXISTS (
      SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
       WHERE n.nspname = '${mjSchema}' AND p.proname = 'spUpdateQueryField'
         AND p.pronargs = 1 AND p.proargtypes[0] = 'jsonb'::regtype
    ) THEN
      PERFORM "${mjSchema}"."spUpdateQueryField"(p_data := jsonb_build_object(
    'ID', p_ID_241af84eb5db,
    'QueryID', p_QueryID_241af84eb5db,
    'Name', p_Name_241af84eb5db,
    'Description', p_Description_241af84eb5db,
    'Sequence', p_Sequence_241af84eb5db,
    'SQLBaseType', p_SQLBaseType_241af84eb5db,
    'SQLFullType', p_SQLFullType_241af84eb5db,
    'SourceEntityID', p_SourceEntityID_241af84eb5db,
    'SourceFieldName', p_SourceFieldName_241af84eb5db,
    'IsComputed', p_IsComputed_241af84eb5db,
    'ComputationDescription', p_ComputationDescription_241af84eb5db,
    'IsSummary', p_IsSummary_241af84eb5db,
    'SummaryDescription', p_SummaryDescription_241af84eb5db,
    'DetectionMethod', p_DetectionMethod_241af84eb5db,
    'AutoDetectConfidenceScore', p_AutoDetectConfidenceScore_241af84eb5db,
    'SourceEntityFieldID', p_SourceEntityFieldID_241af84eb5db,
    'IsNullable', p_IsNullable_241af84eb5db,
    'SourceObjectName', p_SourceObjectName_241af84eb5db
  ));
    ELSE
      PERFORM "${mjSchema}"."spUpdateQueryField"(p_ID := p_ID_241af84eb5db, p_QueryID := p_QueryID_241af84eb5db, p_Name := p_Name_241af84eb5db, p_Description := p_Description_241af84eb5db, p_Description_Clear := TRUE, p_Sequence := p_Sequence_241af84eb5db, p_SQLBaseType := p_SQLBaseType_241af84eb5db, p_SQLFullType := p_SQLFullType_241af84eb5db, p_SourceEntityID := p_SourceEntityID_241af84eb5db, p_SourceEntityID_Clear := TRUE, p_SourceFieldName := p_SourceFieldName_241af84eb5db, p_SourceFieldName_Clear := TRUE, p_IsComputed := p_IsComputed_241af84eb5db, p_ComputationDescription := p_ComputationDescription_241af84eb5db, p_ComputationDescription_Clear := TRUE, p_IsSummary := p_IsSummary_241af84eb5db, p_SummaryDescription := p_SummaryDescription_241af84eb5db, p_SummaryDescription_Clear := TRUE, p_DetectionMethod := p_DetectionMethod_241af84eb5db, p_AutoDetectConfidenceScore := p_AutoDetectConfidenceScore_241af84eb5db, p_AutoDetectConfidenceScore_Clear := TRUE, p_SourceEntityFieldID := p_SourceEntityFieldID_241af84eb5db, p_SourceEntityFieldID_Clear := TRUE, p_IsNullable := p_IsNullable_241af84eb5db, p_SourceObjectName := p_SourceObjectName_241af84eb5db, p_SourceObjectName_Clear := TRUE);
    END IF;
  END IF;
END $mj$;

-- Save MJ: Query Fields (core SP call only)
DO $mj$
DECLARE
  p_ID_cc51f7bd9a16 UUID;
  p_QueryID_cc51f7bd9a16 UUID;
  p_Name_cc51f7bd9a16 VARCHAR(255);
  p_Description_cc51f7bd9a16 TEXT;
  p_Sequence_cc51f7bd9a16 INTEGER;
  p_SQLBaseType_cc51f7bd9a16 VARCHAR(50);
  p_SQLFullType_cc51f7bd9a16 VARCHAR(100);
  p_SourceEntityID_cc51f7bd9a16 UUID;
  p_SourceFieldName_cc51f7bd9a16 VARCHAR(255);
  p_IsComputed_cc51f7bd9a16 BOOLEAN;
  p_ComputationDescription_cc51f7bd9a16 TEXT;
  p_IsSummary_cc51f7bd9a16 BOOLEAN;
  p_SummaryDescription_cc51f7bd9a16 TEXT;
  p_DetectionMethod_cc51f7bd9a16 VARCHAR(50);
  p_AutoDetectConfidenceScore_cc51f7bd9a16 NUMERIC(3,2);
  p_SourceEntityFieldID_cc51f7bd9a16 UUID;
  p_IsNullable_cc51f7bd9a16 BOOLEAN;
  p_SourceObjectName_cc51f7bd9a16 VARCHAR(500);
BEGIN
  p_ID_cc51f7bd9a16 := '2ca5dd0c-4e43-4cff-bc06-be44fee0ea38';
  p_QueryID_cc51f7bd9a16 := 'B51015E9-0EE4-4F44-B4CB-F9948D6394EC';
  p_Name_cc51f7bd9a16 := 'StartedCount';
  p_Sequence_cc51f7bd9a16 := 4;
  p_SQLBaseType_cc51f7bd9a16 := 'INTEGER';
  p_SQLFullType_cc51f7bd9a16 := 'INTEGER';
  p_IsComputed_cc51f7bd9a16 := TRUE;
  p_IsSummary_cc51f7bd9a16 := FALSE;
  p_DetectionMethod_cc51f7bd9a16 := 'Database';
  p_IsNullable_cc51f7bd9a16 := TRUE;
  IF NOT EXISTS (SELECT 1 FROM "${mjSchema}"."QueryField" WHERE "ID" = p_ID_cc51f7bd9a16) THEN
    IF EXISTS (
      SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
       WHERE n.nspname = '${mjSchema}' AND p.proname = 'spCreateQueryField'
         AND p.pronargs = 1 AND p.proargtypes[0] = 'jsonb'::regtype
    ) THEN
      PERFORM "${mjSchema}"."spCreateQueryField"(p_data := jsonb_build_object(
    'ID', p_ID_cc51f7bd9a16,
    'QueryID', p_QueryID_cc51f7bd9a16,
    'Name', p_Name_cc51f7bd9a16,
    'Description', p_Description_cc51f7bd9a16,
    'Sequence', p_Sequence_cc51f7bd9a16,
    'SQLBaseType', p_SQLBaseType_cc51f7bd9a16,
    'SQLFullType', p_SQLFullType_cc51f7bd9a16,
    'SourceEntityID', p_SourceEntityID_cc51f7bd9a16,
    'SourceFieldName', p_SourceFieldName_cc51f7bd9a16,
    'IsComputed', p_IsComputed_cc51f7bd9a16,
    'ComputationDescription', p_ComputationDescription_cc51f7bd9a16,
    'IsSummary', p_IsSummary_cc51f7bd9a16,
    'SummaryDescription', p_SummaryDescription_cc51f7bd9a16,
    'DetectionMethod', p_DetectionMethod_cc51f7bd9a16,
    'AutoDetectConfidenceScore', p_AutoDetectConfidenceScore_cc51f7bd9a16,
    'SourceEntityFieldID', p_SourceEntityFieldID_cc51f7bd9a16,
    'IsNullable', p_IsNullable_cc51f7bd9a16,
    'SourceObjectName', p_SourceObjectName_cc51f7bd9a16
  ));
    ELSE
      PERFORM "${mjSchema}"."spCreateQueryField"(p_ID := p_ID_cc51f7bd9a16, p_QueryID := p_QueryID_cc51f7bd9a16, p_Name := p_Name_cc51f7bd9a16, p_Description := p_Description_cc51f7bd9a16, p_Description_Clear := TRUE, p_Sequence := p_Sequence_cc51f7bd9a16, p_SQLBaseType := p_SQLBaseType_cc51f7bd9a16, p_SQLFullType := p_SQLFullType_cc51f7bd9a16, p_SourceEntityID := p_SourceEntityID_cc51f7bd9a16, p_SourceEntityID_Clear := TRUE, p_SourceFieldName := p_SourceFieldName_cc51f7bd9a16, p_SourceFieldName_Clear := TRUE, p_IsComputed := p_IsComputed_cc51f7bd9a16, p_ComputationDescription := p_ComputationDescription_cc51f7bd9a16, p_ComputationDescription_Clear := TRUE, p_IsSummary := p_IsSummary_cc51f7bd9a16, p_SummaryDescription := p_SummaryDescription_cc51f7bd9a16, p_SummaryDescription_Clear := TRUE, p_DetectionMethod := p_DetectionMethod_cc51f7bd9a16, p_AutoDetectConfidenceScore := p_AutoDetectConfidenceScore_cc51f7bd9a16, p_AutoDetectConfidenceScore_Clear := TRUE, p_SourceEntityFieldID := p_SourceEntityFieldID_cc51f7bd9a16, p_SourceEntityFieldID_Clear := TRUE, p_IsNullable := p_IsNullable_cc51f7bd9a16, p_SourceObjectName := p_SourceObjectName_cc51f7bd9a16, p_SourceObjectName_Clear := TRUE);
    END IF;
  ELSE
    IF EXISTS (
      SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
       WHERE n.nspname = '${mjSchema}' AND p.proname = 'spUpdateQueryField'
         AND p.pronargs = 1 AND p.proargtypes[0] = 'jsonb'::regtype
    ) THEN
      PERFORM "${mjSchema}"."spUpdateQueryField"(p_data := jsonb_build_object(
    'ID', p_ID_cc51f7bd9a16,
    'QueryID', p_QueryID_cc51f7bd9a16,
    'Name', p_Name_cc51f7bd9a16,
    'Description', p_Description_cc51f7bd9a16,
    'Sequence', p_Sequence_cc51f7bd9a16,
    'SQLBaseType', p_SQLBaseType_cc51f7bd9a16,
    'SQLFullType', p_SQLFullType_cc51f7bd9a16,
    'SourceEntityID', p_SourceEntityID_cc51f7bd9a16,
    'SourceFieldName', p_SourceFieldName_cc51f7bd9a16,
    'IsComputed', p_IsComputed_cc51f7bd9a16,
    'ComputationDescription', p_ComputationDescription_cc51f7bd9a16,
    'IsSummary', p_IsSummary_cc51f7bd9a16,
    'SummaryDescription', p_SummaryDescription_cc51f7bd9a16,
    'DetectionMethod', p_DetectionMethod_cc51f7bd9a16,
    'AutoDetectConfidenceScore', p_AutoDetectConfidenceScore_cc51f7bd9a16,
    'SourceEntityFieldID', p_SourceEntityFieldID_cc51f7bd9a16,
    'IsNullable', p_IsNullable_cc51f7bd9a16,
    'SourceObjectName', p_SourceObjectName_cc51f7bd9a16
  ));
    ELSE
      PERFORM "${mjSchema}"."spUpdateQueryField"(p_ID := p_ID_cc51f7bd9a16, p_QueryID := p_QueryID_cc51f7bd9a16, p_Name := p_Name_cc51f7bd9a16, p_Description := p_Description_cc51f7bd9a16, p_Description_Clear := TRUE, p_Sequence := p_Sequence_cc51f7bd9a16, p_SQLBaseType := p_SQLBaseType_cc51f7bd9a16, p_SQLFullType := p_SQLFullType_cc51f7bd9a16, p_SourceEntityID := p_SourceEntityID_cc51f7bd9a16, p_SourceEntityID_Clear := TRUE, p_SourceFieldName := p_SourceFieldName_cc51f7bd9a16, p_SourceFieldName_Clear := TRUE, p_IsComputed := p_IsComputed_cc51f7bd9a16, p_ComputationDescription := p_ComputationDescription_cc51f7bd9a16, p_ComputationDescription_Clear := TRUE, p_IsSummary := p_IsSummary_cc51f7bd9a16, p_SummaryDescription := p_SummaryDescription_cc51f7bd9a16, p_SummaryDescription_Clear := TRUE, p_DetectionMethod := p_DetectionMethod_cc51f7bd9a16, p_AutoDetectConfidenceScore := p_AutoDetectConfidenceScore_cc51f7bd9a16, p_AutoDetectConfidenceScore_Clear := TRUE, p_SourceEntityFieldID := p_SourceEntityFieldID_cc51f7bd9a16, p_SourceEntityFieldID_Clear := TRUE, p_IsNullable := p_IsNullable_cc51f7bd9a16, p_SourceObjectName := p_SourceObjectName_cc51f7bd9a16, p_SourceObjectName_Clear := TRUE);
    END IF;
  END IF;
END $mj$;

-- Save MJ: Query Fields (core SP call only)
DO $mj$
DECLARE
  p_ID_95383a931af1 UUID;
  p_QueryID_95383a931af1 UUID;
  p_Name_95383a931af1 VARCHAR(255);
  p_Description_95383a931af1 TEXT;
  p_Sequence_95383a931af1 INTEGER;
  p_SQLBaseType_95383a931af1 VARCHAR(50);
  p_SQLFullType_95383a931af1 VARCHAR(100);
  p_SourceEntityID_95383a931af1 UUID;
  p_SourceFieldName_95383a931af1 VARCHAR(255);
  p_IsComputed_95383a931af1 BOOLEAN;
  p_ComputationDescription_95383a931af1 TEXT;
  p_IsSummary_95383a931af1 BOOLEAN;
  p_SummaryDescription_95383a931af1 TEXT;
  p_DetectionMethod_95383a931af1 VARCHAR(50);
  p_AutoDetectConfidenceScore_95383a931af1 NUMERIC(3,2);
  p_SourceEntityFieldID_95383a931af1 UUID;
  p_IsNullable_95383a931af1 BOOLEAN;
  p_SourceObjectName_95383a931af1 VARCHAR(500);
BEGIN
  p_ID_95383a931af1 := '5a80f30a-94a1-401b-9a90-f618504ba786';
  p_QueryID_95383a931af1 := 'B51015E9-0EE4-4F44-B4CB-F9948D6394EC';
  p_Name_95383a931af1 := 'MedianCompletionSeconds';
  p_Sequence_95383a931af1 := 5;
  p_SQLBaseType_95383a931af1 := 'float';
  p_SQLFullType_95383a931af1 := 'float';
  p_IsComputed_95383a931af1 := TRUE;
  p_IsSummary_95383a931af1 := FALSE;
  p_DetectionMethod_95383a931af1 := 'Database';
  p_IsNullable_95383a931af1 := TRUE;
  IF NOT EXISTS (SELECT 1 FROM "${mjSchema}"."QueryField" WHERE "ID" = p_ID_95383a931af1) THEN
    IF EXISTS (
      SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
       WHERE n.nspname = '${mjSchema}' AND p.proname = 'spCreateQueryField'
         AND p.pronargs = 1 AND p.proargtypes[0] = 'jsonb'::regtype
    ) THEN
      PERFORM "${mjSchema}"."spCreateQueryField"(p_data := jsonb_build_object(
    'ID', p_ID_95383a931af1,
    'QueryID', p_QueryID_95383a931af1,
    'Name', p_Name_95383a931af1,
    'Description', p_Description_95383a931af1,
    'Sequence', p_Sequence_95383a931af1,
    'SQLBaseType', p_SQLBaseType_95383a931af1,
    'SQLFullType', p_SQLFullType_95383a931af1,
    'SourceEntityID', p_SourceEntityID_95383a931af1,
    'SourceFieldName', p_SourceFieldName_95383a931af1,
    'IsComputed', p_IsComputed_95383a931af1,
    'ComputationDescription', p_ComputationDescription_95383a931af1,
    'IsSummary', p_IsSummary_95383a931af1,
    'SummaryDescription', p_SummaryDescription_95383a931af1,
    'DetectionMethod', p_DetectionMethod_95383a931af1,
    'AutoDetectConfidenceScore', p_AutoDetectConfidenceScore_95383a931af1,
    'SourceEntityFieldID', p_SourceEntityFieldID_95383a931af1,
    'IsNullable', p_IsNullable_95383a931af1,
    'SourceObjectName', p_SourceObjectName_95383a931af1
  ));
    ELSE
      PERFORM "${mjSchema}"."spCreateQueryField"(p_ID := p_ID_95383a931af1, p_QueryID := p_QueryID_95383a931af1, p_Name := p_Name_95383a931af1, p_Description := p_Description_95383a931af1, p_Description_Clear := TRUE, p_Sequence := p_Sequence_95383a931af1, p_SQLBaseType := p_SQLBaseType_95383a931af1, p_SQLFullType := p_SQLFullType_95383a931af1, p_SourceEntityID := p_SourceEntityID_95383a931af1, p_SourceEntityID_Clear := TRUE, p_SourceFieldName := p_SourceFieldName_95383a931af1, p_SourceFieldName_Clear := TRUE, p_IsComputed := p_IsComputed_95383a931af1, p_ComputationDescription := p_ComputationDescription_95383a931af1, p_ComputationDescription_Clear := TRUE, p_IsSummary := p_IsSummary_95383a931af1, p_SummaryDescription := p_SummaryDescription_95383a931af1, p_SummaryDescription_Clear := TRUE, p_DetectionMethod := p_DetectionMethod_95383a931af1, p_AutoDetectConfidenceScore := p_AutoDetectConfidenceScore_95383a931af1, p_AutoDetectConfidenceScore_Clear := TRUE, p_SourceEntityFieldID := p_SourceEntityFieldID_95383a931af1, p_SourceEntityFieldID_Clear := TRUE, p_IsNullable := p_IsNullable_95383a931af1, p_SourceObjectName := p_SourceObjectName_95383a931af1, p_SourceObjectName_Clear := TRUE);
    END IF;
  ELSE
    IF EXISTS (
      SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
       WHERE n.nspname = '${mjSchema}' AND p.proname = 'spUpdateQueryField'
         AND p.pronargs = 1 AND p.proargtypes[0] = 'jsonb'::regtype
    ) THEN
      PERFORM "${mjSchema}"."spUpdateQueryField"(p_data := jsonb_build_object(
    'ID', p_ID_95383a931af1,
    'QueryID', p_QueryID_95383a931af1,
    'Name', p_Name_95383a931af1,
    'Description', p_Description_95383a931af1,
    'Sequence', p_Sequence_95383a931af1,
    'SQLBaseType', p_SQLBaseType_95383a931af1,
    'SQLFullType', p_SQLFullType_95383a931af1,
    'SourceEntityID', p_SourceEntityID_95383a931af1,
    'SourceFieldName', p_SourceFieldName_95383a931af1,
    'IsComputed', p_IsComputed_95383a931af1,
    'ComputationDescription', p_ComputationDescription_95383a931af1,
    'IsSummary', p_IsSummary_95383a931af1,
    'SummaryDescription', p_SummaryDescription_95383a931af1,
    'DetectionMethod', p_DetectionMethod_95383a931af1,
    'AutoDetectConfidenceScore', p_AutoDetectConfidenceScore_95383a931af1,
    'SourceEntityFieldID', p_SourceEntityFieldID_95383a931af1,
    'IsNullable', p_IsNullable_95383a931af1,
    'SourceObjectName', p_SourceObjectName_95383a931af1
  ));
    ELSE
      PERFORM "${mjSchema}"."spUpdateQueryField"(p_ID := p_ID_95383a931af1, p_QueryID := p_QueryID_95383a931af1, p_Name := p_Name_95383a931af1, p_Description := p_Description_95383a931af1, p_Description_Clear := TRUE, p_Sequence := p_Sequence_95383a931af1, p_SQLBaseType := p_SQLBaseType_95383a931af1, p_SQLFullType := p_SQLFullType_95383a931af1, p_SourceEntityID := p_SourceEntityID_95383a931af1, p_SourceEntityID_Clear := TRUE, p_SourceFieldName := p_SourceFieldName_95383a931af1, p_SourceFieldName_Clear := TRUE, p_IsComputed := p_IsComputed_95383a931af1, p_ComputationDescription := p_ComputationDescription_95383a931af1, p_ComputationDescription_Clear := TRUE, p_IsSummary := p_IsSummary_95383a931af1, p_SummaryDescription := p_SummaryDescription_95383a931af1, p_SummaryDescription_Clear := TRUE, p_DetectionMethod := p_DetectionMethod_95383a931af1, p_AutoDetectConfidenceScore := p_AutoDetectConfidenceScore_95383a931af1, p_AutoDetectConfidenceScore_Clear := TRUE, p_SourceEntityFieldID := p_SourceEntityFieldID_95383a931af1, p_SourceEntityFieldID_Clear := TRUE, p_IsNullable := p_IsNullable_95383a931af1, p_SourceObjectName := p_SourceObjectName_95383a931af1, p_SourceObjectName_Clear := TRUE);
    END IF;
  END IF;
END $mj$;

-- Save MJ: Query Fields (core SP call only)
DO $mj$
DECLARE
  p_ID_f133eb6c1818 UUID;
  p_QueryID_f133eb6c1818 UUID;
  p_Name_f133eb6c1818 VARCHAR(255);
  p_Description_f133eb6c1818 TEXT;
  p_Sequence_f133eb6c1818 INTEGER;
  p_SQLBaseType_f133eb6c1818 VARCHAR(50);
  p_SQLFullType_f133eb6c1818 VARCHAR(100);
  p_SourceEntityID_f133eb6c1818 UUID;
  p_SourceFieldName_f133eb6c1818 VARCHAR(255);
  p_IsComputed_f133eb6c1818 BOOLEAN;
  p_ComputationDescription_f133eb6c1818 TEXT;
  p_IsSummary_f133eb6c1818 BOOLEAN;
  p_SummaryDescription_f133eb6c1818 TEXT;
  p_DetectionMethod_f133eb6c1818 VARCHAR(50);
  p_AutoDetectConfidenceScore_f133eb6c1818 NUMERIC(3,2);
  p_SourceEntityFieldID_f133eb6c1818 UUID;
  p_IsNullable_f133eb6c1818 BOOLEAN;
  p_SourceObjectName_f133eb6c1818 VARCHAR(500);
BEGIN
  p_ID_f133eb6c1818 := '6c53716d-96bd-481e-8a43-f1c2a4305853';
  p_QueryID_f133eb6c1818 := 'B51015E9-0EE4-4F44-B4CB-F9948D6394EC';
  p_Name_f133eb6c1818 := 'LastSubmittedAt';
  p_Sequence_f133eb6c1818 := 6;
  p_SQLBaseType_f133eb6c1818 := 'datetimeoffset';
  p_SQLFullType_f133eb6c1818 := 'datetimeoffset(7)';
  p_IsComputed_f133eb6c1818 := TRUE;
  p_IsSummary_f133eb6c1818 := FALSE;
  p_DetectionMethod_f133eb6c1818 := 'Database';
  p_IsNullable_f133eb6c1818 := TRUE;
  IF NOT EXISTS (SELECT 1 FROM "${mjSchema}"."QueryField" WHERE "ID" = p_ID_f133eb6c1818) THEN
    IF EXISTS (
      SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
       WHERE n.nspname = '${mjSchema}' AND p.proname = 'spCreateQueryField'
         AND p.pronargs = 1 AND p.proargtypes[0] = 'jsonb'::regtype
    ) THEN
      PERFORM "${mjSchema}"."spCreateQueryField"(p_data := jsonb_build_object(
    'ID', p_ID_f133eb6c1818,
    'QueryID', p_QueryID_f133eb6c1818,
    'Name', p_Name_f133eb6c1818,
    'Description', p_Description_f133eb6c1818,
    'Sequence', p_Sequence_f133eb6c1818,
    'SQLBaseType', p_SQLBaseType_f133eb6c1818,
    'SQLFullType', p_SQLFullType_f133eb6c1818,
    'SourceEntityID', p_SourceEntityID_f133eb6c1818,
    'SourceFieldName', p_SourceFieldName_f133eb6c1818,
    'IsComputed', p_IsComputed_f133eb6c1818,
    'ComputationDescription', p_ComputationDescription_f133eb6c1818,
    'IsSummary', p_IsSummary_f133eb6c1818,
    'SummaryDescription', p_SummaryDescription_f133eb6c1818,
    'DetectionMethod', p_DetectionMethod_f133eb6c1818,
    'AutoDetectConfidenceScore', p_AutoDetectConfidenceScore_f133eb6c1818,
    'SourceEntityFieldID', p_SourceEntityFieldID_f133eb6c1818,
    'IsNullable', p_IsNullable_f133eb6c1818,
    'SourceObjectName', p_SourceObjectName_f133eb6c1818
  ));
    ELSE
      PERFORM "${mjSchema}"."spCreateQueryField"(p_ID := p_ID_f133eb6c1818, p_QueryID := p_QueryID_f133eb6c1818, p_Name := p_Name_f133eb6c1818, p_Description := p_Description_f133eb6c1818, p_Description_Clear := TRUE, p_Sequence := p_Sequence_f133eb6c1818, p_SQLBaseType := p_SQLBaseType_f133eb6c1818, p_SQLFullType := p_SQLFullType_f133eb6c1818, p_SourceEntityID := p_SourceEntityID_f133eb6c1818, p_SourceEntityID_Clear := TRUE, p_SourceFieldName := p_SourceFieldName_f133eb6c1818, p_SourceFieldName_Clear := TRUE, p_IsComputed := p_IsComputed_f133eb6c1818, p_ComputationDescription := p_ComputationDescription_f133eb6c1818, p_ComputationDescription_Clear := TRUE, p_IsSummary := p_IsSummary_f133eb6c1818, p_SummaryDescription := p_SummaryDescription_f133eb6c1818, p_SummaryDescription_Clear := TRUE, p_DetectionMethod := p_DetectionMethod_f133eb6c1818, p_AutoDetectConfidenceScore := p_AutoDetectConfidenceScore_f133eb6c1818, p_AutoDetectConfidenceScore_Clear := TRUE, p_SourceEntityFieldID := p_SourceEntityFieldID_f133eb6c1818, p_SourceEntityFieldID_Clear := TRUE, p_IsNullable := p_IsNullable_f133eb6c1818, p_SourceObjectName := p_SourceObjectName_f133eb6c1818, p_SourceObjectName_Clear := TRUE);
    END IF;
  ELSE
    IF EXISTS (
      SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
       WHERE n.nspname = '${mjSchema}' AND p.proname = 'spUpdateQueryField'
         AND p.pronargs = 1 AND p.proargtypes[0] = 'jsonb'::regtype
    ) THEN
      PERFORM "${mjSchema}"."spUpdateQueryField"(p_data := jsonb_build_object(
    'ID', p_ID_f133eb6c1818,
    'QueryID', p_QueryID_f133eb6c1818,
    'Name', p_Name_f133eb6c1818,
    'Description', p_Description_f133eb6c1818,
    'Sequence', p_Sequence_f133eb6c1818,
    'SQLBaseType', p_SQLBaseType_f133eb6c1818,
    'SQLFullType', p_SQLFullType_f133eb6c1818,
    'SourceEntityID', p_SourceEntityID_f133eb6c1818,
    'SourceFieldName', p_SourceFieldName_f133eb6c1818,
    'IsComputed', p_IsComputed_f133eb6c1818,
    'ComputationDescription', p_ComputationDescription_f133eb6c1818,
    'IsSummary', p_IsSummary_f133eb6c1818,
    'SummaryDescription', p_SummaryDescription_f133eb6c1818,
    'DetectionMethod', p_DetectionMethod_f133eb6c1818,
    'AutoDetectConfidenceScore', p_AutoDetectConfidenceScore_f133eb6c1818,
    'SourceEntityFieldID', p_SourceEntityFieldID_f133eb6c1818,
    'IsNullable', p_IsNullable_f133eb6c1818,
    'SourceObjectName', p_SourceObjectName_f133eb6c1818
  ));
    ELSE
      PERFORM "${mjSchema}"."spUpdateQueryField"(p_ID := p_ID_f133eb6c1818, p_QueryID := p_QueryID_f133eb6c1818, p_Name := p_Name_f133eb6c1818, p_Description := p_Description_f133eb6c1818, p_Description_Clear := TRUE, p_Sequence := p_Sequence_f133eb6c1818, p_SQLBaseType := p_SQLBaseType_f133eb6c1818, p_SQLFullType := p_SQLFullType_f133eb6c1818, p_SourceEntityID := p_SourceEntityID_f133eb6c1818, p_SourceEntityID_Clear := TRUE, p_SourceFieldName := p_SourceFieldName_f133eb6c1818, p_SourceFieldName_Clear := TRUE, p_IsComputed := p_IsComputed_f133eb6c1818, p_ComputationDescription := p_ComputationDescription_f133eb6c1818, p_ComputationDescription_Clear := TRUE, p_IsSummary := p_IsSummary_f133eb6c1818, p_SummaryDescription := p_SummaryDescription_f133eb6c1818, p_SummaryDescription_Clear := TRUE, p_DetectionMethod := p_DetectionMethod_f133eb6c1818, p_AutoDetectConfidenceScore := p_AutoDetectConfidenceScore_f133eb6c1818, p_AutoDetectConfidenceScore_Clear := TRUE, p_SourceEntityFieldID := p_SourceEntityFieldID_f133eb6c1818, p_SourceEntityFieldID_Clear := TRUE, p_IsNullable := p_IsNullable_f133eb6c1818, p_SourceObjectName := p_SourceObjectName_f133eb6c1818, p_SourceObjectName_Clear := TRUE);
    END IF;
  END IF;
END $mj$;

-- Save MJ: Query Parameters (core SP call only)
DO $mj$
DECLARE
  p_ID_fb60b4ed7767 UUID;
  p_QueryID_fb60b4ed7767 UUID;
  p_Name_fb60b4ed7767 VARCHAR(255);
  p_Type_fb60b4ed7767 VARCHAR(50);
  p_IsRequired_fb60b4ed7767 BOOLEAN;
  p_DefaultValue_fb60b4ed7767 TEXT;
  p_Description_fb60b4ed7767 TEXT;
  p_SampleValue_fb60b4ed7767 TEXT;
  p_ValidationFilters_fb60b4ed7767 TEXT;
  p_DetectionMethod_fb60b4ed7767 VARCHAR(50);
  p_AutoDetectConfidenceScore_fb60b4ed7767 NUMERIC(3,2);
  p_IsServerSet_fb60b4ed7767 BOOLEAN;
BEGIN
  p_ID_fb60b4ed7767 := '5669dfbb-93e5-4041-8bce-d331b025c592';
  p_QueryID_fb60b4ed7767 := 'B51015E9-0EE4-4F44-B4CB-F9948D6394EC';
  p_Name_fb60b4ed7767 := 'FormID';
  p_Type_fb60b4ed7767 := 'string';
  p_IsRequired_fb60b4ed7767 := TRUE;
  p_DetectionMethod_fb60b4ed7767 := 'Parser';
  p_IsServerSet_fb60b4ed7767 := FALSE;
  IF NOT EXISTS (SELECT 1 FROM "${mjSchema}"."QueryParameter" WHERE "ID" = p_ID_fb60b4ed7767) THEN
    IF EXISTS (
      SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
       WHERE n.nspname = '${mjSchema}' AND p.proname = 'spCreateQueryParameter'
         AND p.pronargs = 1 AND p.proargtypes[0] = 'jsonb'::regtype
    ) THEN
      PERFORM "${mjSchema}"."spCreateQueryParameter"(p_data := jsonb_build_object(
    'ID', p_ID_fb60b4ed7767,
    'QueryID', p_QueryID_fb60b4ed7767,
    'Name', p_Name_fb60b4ed7767,
    'Type', p_Type_fb60b4ed7767,
    'IsRequired', p_IsRequired_fb60b4ed7767,
    'DefaultValue', p_DefaultValue_fb60b4ed7767,
    'Description', p_Description_fb60b4ed7767,
    'SampleValue', p_SampleValue_fb60b4ed7767,
    'ValidationFilters', p_ValidationFilters_fb60b4ed7767,
    'DetectionMethod', p_DetectionMethod_fb60b4ed7767,
    'AutoDetectConfidenceScore', p_AutoDetectConfidenceScore_fb60b4ed7767,
    'IsServerSet', p_IsServerSet_fb60b4ed7767
  ));
    ELSE
      PERFORM "${mjSchema}"."spCreateQueryParameter"(p_ID := p_ID_fb60b4ed7767, p_QueryID := p_QueryID_fb60b4ed7767, p_Name := p_Name_fb60b4ed7767, p_Type := p_Type_fb60b4ed7767, p_IsRequired := p_IsRequired_fb60b4ed7767, p_DefaultValue := p_DefaultValue_fb60b4ed7767, p_DefaultValue_Clear := TRUE, p_Description := p_Description_fb60b4ed7767, p_Description_Clear := TRUE, p_SampleValue := p_SampleValue_fb60b4ed7767, p_SampleValue_Clear := TRUE, p_ValidationFilters := p_ValidationFilters_fb60b4ed7767, p_ValidationFilters_Clear := TRUE, p_DetectionMethod := p_DetectionMethod_fb60b4ed7767, p_AutoDetectConfidenceScore := p_AutoDetectConfidenceScore_fb60b4ed7767, p_AutoDetectConfidenceScore_Clear := TRUE, p_IsServerSet := p_IsServerSet_fb60b4ed7767);
    END IF;
  ELSE
    IF EXISTS (
      SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
       WHERE n.nspname = '${mjSchema}' AND p.proname = 'spUpdateQueryParameter'
         AND p.pronargs = 1 AND p.proargtypes[0] = 'jsonb'::regtype
    ) THEN
      PERFORM "${mjSchema}"."spUpdateQueryParameter"(p_data := jsonb_build_object(
    'ID', p_ID_fb60b4ed7767,
    'QueryID', p_QueryID_fb60b4ed7767,
    'Name', p_Name_fb60b4ed7767,
    'Type', p_Type_fb60b4ed7767,
    'IsRequired', p_IsRequired_fb60b4ed7767,
    'DefaultValue', p_DefaultValue_fb60b4ed7767,
    'Description', p_Description_fb60b4ed7767,
    'SampleValue', p_SampleValue_fb60b4ed7767,
    'ValidationFilters', p_ValidationFilters_fb60b4ed7767,
    'DetectionMethod', p_DetectionMethod_fb60b4ed7767,
    'AutoDetectConfidenceScore', p_AutoDetectConfidenceScore_fb60b4ed7767,
    'IsServerSet', p_IsServerSet_fb60b4ed7767
  ));
    ELSE
      PERFORM "${mjSchema}"."spUpdateQueryParameter"(p_ID := p_ID_fb60b4ed7767, p_QueryID := p_QueryID_fb60b4ed7767, p_Name := p_Name_fb60b4ed7767, p_Type := p_Type_fb60b4ed7767, p_IsRequired := p_IsRequired_fb60b4ed7767, p_DefaultValue := p_DefaultValue_fb60b4ed7767, p_DefaultValue_Clear := TRUE, p_Description := p_Description_fb60b4ed7767, p_Description_Clear := TRUE, p_SampleValue := p_SampleValue_fb60b4ed7767, p_SampleValue_Clear := TRUE, p_ValidationFilters := p_ValidationFilters_fb60b4ed7767, p_ValidationFilters_Clear := TRUE, p_DetectionMethod := p_DetectionMethod_fb60b4ed7767, p_AutoDetectConfidenceScore := p_AutoDetectConfidenceScore_fb60b4ed7767, p_AutoDetectConfidenceScore_Clear := TRUE, p_IsServerSet := p_IsServerSet_fb60b4ed7767);
    END IF;
  END IF;
END $mj$;

-- Save MJ: Query Parameters (core SP call only)
DO $mj$
DECLARE
  p_ID_4e43225a7105 UUID;
  p_QueryID_4e43225a7105 UUID;
  p_Name_4e43225a7105 VARCHAR(255);
  p_Type_4e43225a7105 VARCHAR(50);
  p_IsRequired_4e43225a7105 BOOLEAN;
  p_DefaultValue_4e43225a7105 TEXT;
  p_Description_4e43225a7105 TEXT;
  p_SampleValue_4e43225a7105 TEXT;
  p_ValidationFilters_4e43225a7105 TEXT;
  p_DetectionMethod_4e43225a7105 VARCHAR(50);
  p_AutoDetectConfidenceScore_4e43225a7105 NUMERIC(3,2);
  p_IsServerSet_4e43225a7105 BOOLEAN;
BEGIN
  p_ID_4e43225a7105 := '7ef57c7b-b5d8-4956-94d3-25aa3221655e';
  p_QueryID_4e43225a7105 := 'B51015E9-0EE4-4F44-B4CB-F9948D6394EC';
  p_Name_4e43225a7105 := 'FormVersionID';
  p_Type_4e43225a7105 := 'string';
  p_IsRequired_4e43225a7105 := FALSE;
  p_DetectionMethod_4e43225a7105 := 'Parser';
  p_IsServerSet_4e43225a7105 := FALSE;
  IF NOT EXISTS (SELECT 1 FROM "${mjSchema}"."QueryParameter" WHERE "ID" = p_ID_4e43225a7105) THEN
    IF EXISTS (
      SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
       WHERE n.nspname = '${mjSchema}' AND p.proname = 'spCreateQueryParameter'
         AND p.pronargs = 1 AND p.proargtypes[0] = 'jsonb'::regtype
    ) THEN
      PERFORM "${mjSchema}"."spCreateQueryParameter"(p_data := jsonb_build_object(
    'ID', p_ID_4e43225a7105,
    'QueryID', p_QueryID_4e43225a7105,
    'Name', p_Name_4e43225a7105,
    'Type', p_Type_4e43225a7105,
    'IsRequired', p_IsRequired_4e43225a7105,
    'DefaultValue', p_DefaultValue_4e43225a7105,
    'Description', p_Description_4e43225a7105,
    'SampleValue', p_SampleValue_4e43225a7105,
    'ValidationFilters', p_ValidationFilters_4e43225a7105,
    'DetectionMethod', p_DetectionMethod_4e43225a7105,
    'AutoDetectConfidenceScore', p_AutoDetectConfidenceScore_4e43225a7105,
    'IsServerSet', p_IsServerSet_4e43225a7105
  ));
    ELSE
      PERFORM "${mjSchema}"."spCreateQueryParameter"(p_ID := p_ID_4e43225a7105, p_QueryID := p_QueryID_4e43225a7105, p_Name := p_Name_4e43225a7105, p_Type := p_Type_4e43225a7105, p_IsRequired := p_IsRequired_4e43225a7105, p_DefaultValue := p_DefaultValue_4e43225a7105, p_DefaultValue_Clear := TRUE, p_Description := p_Description_4e43225a7105, p_Description_Clear := TRUE, p_SampleValue := p_SampleValue_4e43225a7105, p_SampleValue_Clear := TRUE, p_ValidationFilters := p_ValidationFilters_4e43225a7105, p_ValidationFilters_Clear := TRUE, p_DetectionMethod := p_DetectionMethod_4e43225a7105, p_AutoDetectConfidenceScore := p_AutoDetectConfidenceScore_4e43225a7105, p_AutoDetectConfidenceScore_Clear := TRUE, p_IsServerSet := p_IsServerSet_4e43225a7105);
    END IF;
  ELSE
    IF EXISTS (
      SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
       WHERE n.nspname = '${mjSchema}' AND p.proname = 'spUpdateQueryParameter'
         AND p.pronargs = 1 AND p.proargtypes[0] = 'jsonb'::regtype
    ) THEN
      PERFORM "${mjSchema}"."spUpdateQueryParameter"(p_data := jsonb_build_object(
    'ID', p_ID_4e43225a7105,
    'QueryID', p_QueryID_4e43225a7105,
    'Name', p_Name_4e43225a7105,
    'Type', p_Type_4e43225a7105,
    'IsRequired', p_IsRequired_4e43225a7105,
    'DefaultValue', p_DefaultValue_4e43225a7105,
    'Description', p_Description_4e43225a7105,
    'SampleValue', p_SampleValue_4e43225a7105,
    'ValidationFilters', p_ValidationFilters_4e43225a7105,
    'DetectionMethod', p_DetectionMethod_4e43225a7105,
    'AutoDetectConfidenceScore', p_AutoDetectConfidenceScore_4e43225a7105,
    'IsServerSet', p_IsServerSet_4e43225a7105
  ));
    ELSE
      PERFORM "${mjSchema}"."spUpdateQueryParameter"(p_ID := p_ID_4e43225a7105, p_QueryID := p_QueryID_4e43225a7105, p_Name := p_Name_4e43225a7105, p_Type := p_Type_4e43225a7105, p_IsRequired := p_IsRequired_4e43225a7105, p_DefaultValue := p_DefaultValue_4e43225a7105, p_DefaultValue_Clear := TRUE, p_Description := p_Description_4e43225a7105, p_Description_Clear := TRUE, p_SampleValue := p_SampleValue_4e43225a7105, p_SampleValue_Clear := TRUE, p_ValidationFilters := p_ValidationFilters_4e43225a7105, p_ValidationFilters_Clear := TRUE, p_DetectionMethod := p_DetectionMethod_4e43225a7105, p_AutoDetectConfidenceScore := p_AutoDetectConfidenceScore_4e43225a7105, p_AutoDetectConfidenceScore_Clear := TRUE, p_IsServerSet := p_IsServerSet_4e43225a7105);
    END IF;
  END IF;
END $mj$;

-- Save MJ: Query Entities (core SP call only)
DO $mj$
DECLARE
  p_ID_c47dc92f0ad8 UUID;
  p_QueryID_c47dc92f0ad8 UUID;
  p_EntityID_c47dc92f0ad8 UUID;
  p_DetectionMethod_c47dc92f0ad8 VARCHAR(50);
  p_AutoDetectConfidenceScore_c47dc92f0ad8 NUMERIC(3,2);
  p_AlternateBaseViewID_c47dc92f0ad8 UUID;
BEGIN
  p_ID_c47dc92f0ad8 := 'fe196a4e-223a-47aa-8398-2448bbb08902';
  p_QueryID_c47dc92f0ad8 := 'B51015E9-0EE4-4F44-B4CB-F9948D6394EC';
  p_EntityID_c47dc92f0ad8 := '63600739-7165-4BDC-B7D7-19A1B1951DFA';
  p_DetectionMethod_c47dc92f0ad8 := 'Parser';
  p_AutoDetectConfidenceScore_c47dc92f0ad8 := 1;
  IF NOT EXISTS (SELECT 1 FROM "${mjSchema}"."QueryEntity" WHERE "ID" = p_ID_c47dc92f0ad8) THEN
    IF EXISTS (
      SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
       WHERE n.nspname = '${mjSchema}' AND p.proname = 'spCreateQueryEntity'
         AND p.pronargs = 1 AND p.proargtypes[0] = 'jsonb'::regtype
    ) THEN
      PERFORM "${mjSchema}"."spCreateQueryEntity"(p_data := jsonb_build_object(
    'ID', p_ID_c47dc92f0ad8,
    'QueryID', p_QueryID_c47dc92f0ad8,
    'EntityID', p_EntityID_c47dc92f0ad8,
    'DetectionMethod', p_DetectionMethod_c47dc92f0ad8,
    'AutoDetectConfidenceScore', p_AutoDetectConfidenceScore_c47dc92f0ad8,
    'AlternateBaseViewID', p_AlternateBaseViewID_c47dc92f0ad8
  ));
    ELSE
      PERFORM "${mjSchema}"."spCreateQueryEntity"(p_ID := p_ID_c47dc92f0ad8, p_QueryID := p_QueryID_c47dc92f0ad8, p_EntityID := p_EntityID_c47dc92f0ad8, p_DetectionMethod := p_DetectionMethod_c47dc92f0ad8, p_AutoDetectConfidenceScore := p_AutoDetectConfidenceScore_c47dc92f0ad8, p_AlternateBaseViewID := p_AlternateBaseViewID_c47dc92f0ad8, p_AlternateBaseViewID_Clear := TRUE);
    END IF;
  ELSE
    IF EXISTS (
      SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
       WHERE n.nspname = '${mjSchema}' AND p.proname = 'spUpdateQueryEntity'
         AND p.pronargs = 1 AND p.proargtypes[0] = 'jsonb'::regtype
    ) THEN
      PERFORM "${mjSchema}"."spUpdateQueryEntity"(p_data := jsonb_build_object(
    'ID', p_ID_c47dc92f0ad8,
    'QueryID', p_QueryID_c47dc92f0ad8,
    'EntityID', p_EntityID_c47dc92f0ad8,
    'DetectionMethod', p_DetectionMethod_c47dc92f0ad8,
    'AutoDetectConfidenceScore', p_AutoDetectConfidenceScore_c47dc92f0ad8,
    'AlternateBaseViewID', p_AlternateBaseViewID_c47dc92f0ad8
  ));
    ELSE
      PERFORM "${mjSchema}"."spUpdateQueryEntity"(p_ID := p_ID_c47dc92f0ad8, p_QueryID := p_QueryID_c47dc92f0ad8, p_EntityID := p_EntityID_c47dc92f0ad8, p_DetectionMethod := p_DetectionMethod_c47dc92f0ad8, p_AutoDetectConfidenceScore := p_AutoDetectConfidenceScore_c47dc92f0ad8, p_AlternateBaseViewID := p_AlternateBaseViewID_c47dc92f0ad8, p_AlternateBaseViewID_Clear := TRUE);
    END IF;
  END IF;
END $mj$;

-- Save MJ: Queries (core SP call only)
DO $mj$
DECLARE
  p_ApprovedFingerprint_cb06fe6f2bf3 VARCHAR(100);
  p_ID_cb06fe6f2bf3 UUID;
BEGIN
  p_ApprovedFingerprint_cb06fe6f2bf3 := 'd9c7d791123959e1de646a607b3a25d75c516d15f5c57fbe441b02383e9c6eb6';
  p_ID_cb06fe6f2bf3 := 'B51015E9-0EE4-4F44-B4CB-F9948D6394EC';
  IF EXISTS (
    SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
     WHERE n.nspname = '${mjSchema}' AND p.proname = 'spUpdateQuery'
       AND p.pronargs = 1 AND p.proargtypes[0] = 'jsonb'::regtype
  ) THEN
    PERFORM "${mjSchema}"."spUpdateQuery"(p_data := jsonb_build_object(
    'ApprovedFingerprint', p_ApprovedFingerprint_cb06fe6f2bf3,
    'ID', p_ID_cb06fe6f2bf3
  ));
  ELSE
    PERFORM "${mjSchema}"."spUpdateQuery"(p_ApprovedFingerprint := p_ApprovedFingerprint_cb06fe6f2bf3, p_ID := p_ID_cb06fe6f2bf3);
  END IF;
END $mj$;

-- Save MJ: Queries (core SP call only)
DO $mj$
DECLARE
  p_ID_d181d21344e2 UUID;
  p_Name_d181d21344e2 VARCHAR(255);
  p_CategoryID_d181d21344e2 UUID;
  p_UserQuestion_d181d21344e2 TEXT;
  p_Description_d181d21344e2 TEXT;
  p_SQL_d181d21344e2 TEXT;
  p_TechnicalDescription_d181d21344e2 TEXT;
  p_OriginalSQL_d181d21344e2 TEXT;
  p_Feedback_d181d21344e2 TEXT;
  p_Status_d181d21344e2 VARCHAR(15);
  p_QualityRank_d181d21344e2 INTEGER;
  p_ExecutionCostRank_d181d21344e2 INTEGER;
  p_UsesTemplate_d181d21344e2 BOOLEAN;
  p_AuditQueryRuns_d181d21344e2 BOOLEAN;
  p_CacheEnabled_d181d21344e2 BOOLEAN;
  p_CacheTTLMinutes_d181d21344e2 INTEGER;
  p_CacheMaxSize_d181d21344e2 INTEGER;
  p_EmbeddingVector_d181d21344e2 TEXT;
  p_EmbeddingModelID_d181d21344e2 UUID;
  p_CacheValidationSQL_d181d21344e2 TEXT;
  p_SQLDialectID_d181d21344e2 UUID;
  p_Reusable_d181d21344e2 BOOLEAN;
  p_ExternalDataSourceID_d181d21344e2 UUID;
  p_IsMaterialized_d181d21344e2 BOOLEAN;
  p_Configuration_d181d21344e2 TEXT;
  p_EmbeddingVectorBinary_d181d21344e2 BYTEA;
  p_ApprovalComments_d181d21344e2 TEXT;
  p_ApprovedByUserID_d181d21344e2 UUID;
  p_ApprovedAt_d181d21344e2 TIMESTAMPTZ;
  p_ApprovedFingerprint_d181d21344e2 VARCHAR(100);
  p_ExtractedSQLHash_d181d21344e2 VARCHAR(64);
  p_ExtractionStatus_d181d21344e2 VARCHAR(20);
  p_ExtractionMessage_d181d21344e2 TEXT;
BEGIN
  p_ID_d181d21344e2 := '2D37244B-05F6-4B7C-8A33-B3537C2F0851';
  p_Name_d181d21344e2 := 'Forms: Question Answer Value Counts';
  p_CategoryID_d181d21344e2 := (
    SELECT
      "ID"
    FROM
      "${mjSchema}"."QueryCategory"
    WHERE
      LOWER("Name") = LOWER('Forms')
  );
  p_UserQuestion_d181d21344e2 := 'For each question on this form, how many completed responses chose each answer?';
  p_Description_d181d21344e2 := 'Per question, per stored value, the number of Complete responses'' answers carrying it: choice values (multi-select arrays expanded), numbers, yes/no and dates, plus the exact count of responses that answered the question. Unbounded; read server-side by FormReportingEngine, which returns aggregates only.';
  p_SQL_d181d21344e2 := '-- Forms: Question Answer Value Counts — per question, how many Complete responses chose each
-- stored value (FormReportingEngine, Forms.GetResponseSummary breakdowns). One row per
-- (QuestionID, ValueKind, Value).
--
-- FormID is required. FormVersionID narrows to the responses pinned to one version; absent, every
-- version counts (answers map back to questions by QuestionID).
--
-- Complete responses only: breakdowns describe the same population as the headline, and mixing in
-- partial autosaves produced counts larger than the denominator they were shown against.
--
-- Value extraction mirrors answer-values.ts extractChoiceValues():
--   * a JSONValue that is a JSON ARRAY contributes one value per non-null, non-blank element, and
--     then its TextValue is ignored (an empty array contributes nothing);
--   * otherwise a non-blank TextValue is the value;
--   * NumericValue, BooleanValue and DateValue contribute their own kinds, so scale, consent and
--     date breakdowns come from the same query.
-- A nested array or object element is counted by its JSON text; no choice control writes one.
-- A JSON OBJECT (Matrix, Address, ContactInfo) contributes nothing here: those are aggregated by
-- the engine from the rows themselves (Matrix cells, the respondent profile).
--
-- UNBOUNDED, deliberately. The dashboard truncates no choice, scale, yes/no or date distribution,
-- so neither may this. Free-text values come back too (the query cannot tell a ShortText from a
-- SingleChoice without the type table it must not duplicate); the engine uses only the rows of
-- charted questions, and nothing here ever reaches a client: the operation returns aggregates.
-- AnsweredResponses is distinct Complete responses with a value of this ValueKind for the question.
-- A question may change type across versions; older incompatible kinds must not inflate its card.
--
-- OPENJSON gets only text that already passed the array guard: the guard is INSIDE the call
-- (CASE ... END yields NULL otherwise, and OPENJSON(NULL) returns no rows), because SQL Server
-- does not promise to filter rows before evaluating a CROSS APPLY, and OPENJSON throws on
-- invalid JSON.
WITH scoped AS (
    SELECT r.ID
    FROM [__mj_bizappsforms].[vwFormResponses] r
    WHERE r.FormID = {{ FormID | sqlString }}
      AND r.Status = ''Complete''
    {% if FormVersionID %}
      AND r.FormVersionID = {{ FormVersionID | sqlString }}
    {% endif %}
),
answers AS (
    SELECT
        a.QuestionID,
        a.ResponseID,
        a.TextValue,
        a.NumericValue,
        a.BooleanValue,
        a.DateValue,
        a.JSONValue,
        CASE WHEN ISJSON(a.JSONValue) = 1 AND LEFT(LTRIM(a.JSONValue), 1) = ''['' THEN 1 ELSE 0 END AS IsJSONArray
    FROM [__mj_bizappsforms].[vwFormResponseAnswers] a
    INNER JOIN scoped s ON s.ID = a.ResponseID
),
vals AS (
    SELECT a.QuestionID, a.ResponseID, ''Text'' AS ValueKind, LTRIM(RTRIM(j.[value])) AS Value, CAST(NULL AS DECIMAL(18, 4)) AS NumericValue
    FROM answers a
    CROSS APPLY OPENJSON(CASE WHEN a.IsJSONArray = 1 THEN a.JSONValue END) j
    WHERE a.IsJSONArray = 1 AND j.[type] <> 0 AND LTRIM(RTRIM(j.[value])) <> ''''
    UNION ALL
    SELECT a.QuestionID, a.ResponseID, ''Text'', a.TextValue, NULL
    FROM answers a
    WHERE a.IsJSONArray = 0 AND a.TextValue IS NOT NULL AND LTRIM(RTRIM(a.TextValue)) <> ''''
    UNION ALL
    SELECT a.QuestionID, a.ResponseID, ''Numeric'', CONVERT(VARCHAR(64), a.NumericValue), a.NumericValue
    FROM answers a
    WHERE a.NumericValue IS NOT NULL
    UNION ALL
    SELECT a.QuestionID, a.ResponseID, ''Boolean'', CASE WHEN a.BooleanValue = 1 THEN ''true'' ELSE ''false'' END, NULL
    FROM answers a
    WHERE a.BooleanValue IS NOT NULL
    UNION ALL
    SELECT a.QuestionID, a.ResponseID, ''Date'', CONVERT(VARCHAR(40), a.DateValue, 127), NULL
    FROM answers a
    WHERE a.DateValue IS NOT NULL
),
answered AS (
    SELECT v.QuestionID, v.ValueKind, COUNT(DISTINCT v.ResponseID) AS AnsweredResponses
    FROM vals v
    GROUP BY v.QuestionID, v.ValueKind
),
counted AS (
    -- Grouped on the value''s BYTES, not its text: the database collation is case- and trailing-space-
    -- insensitive, so GROUP BY v.Value would put ''g'', ''G'' and ''g '' in one group and return whichever
    -- spelling came first — moving a whole option''s count into "Other", or an off-list variant into
    -- the option, depending on row order. The browser compared values exactly; so does this. Every
    -- row of a group has the same bytes, so MAX(v.Value) is that one value, deterministically.
    SELECT v.QuestionID, v.ValueKind, MAX(v.Value) AS Value, v.NumericValue, COUNT(*) AS ValueCount
    FROM vals v
    GROUP BY v.QuestionID, v.ValueKind, CONVERT(BYTEA(MAX), v.Value), v.NumericValue
)
SELECT
    c.QuestionID,
    q.AnsweredResponses,
    c.ValueKind,
    c.Value,
    c.NumericValue,
    c.ValueCount
FROM counted c
INNER JOIN answered q ON q.QuestionID = c.QuestionID AND q.ValueKind = c.ValueKind
ORDER BY c.QuestionID, c.ValueKind, c.ValueCount DESC, c.Value;
';
  p_TechnicalDescription_d181d21344e2 := 'Nunjucks-parameterized. FormID (required) and FormVersionID (optional) scope Complete rows of vwFormResponses; answers from vwFormResponseAnswers. A JSON-array JSONValue yields one Text value per non-blank element and suppresses TextValue (answer-values.ts extractChoiceValues); JSON objects contribute nothing; NumericValue, BooleanValue and DateValue yield Numeric, Boolean and Date kinds. Values are grouped on their bytes (CONVERT(BYTEA(MAX), Value)), so case and trailing-space variants are counted apart, as the dashboard compared them. Columns: QuestionID, AnsweredResponses, ValueKind, Value, NumericValue, ValueCount.';
  p_Status_d181d21344e2 := 'Approved';
  p_QualityRank_d181d21344e2 := 8;
  p_ExecutionCostRank_d181d21344e2 := 4;
  p_UsesTemplate_d181d21344e2 := TRUE;
  p_AuditQueryRuns_d181d21344e2 := FALSE;
  p_CacheEnabled_d181d21344e2 := FALSE;
  p_Reusable_d181d21344e2 := FALSE;
  p_IsMaterialized_d181d21344e2 := FALSE;
  p_ApprovedByUserID_d181d21344e2 := 'ECAFCCEC-6A37-EF11-86D4-000D3A4E707E';
  p_ApprovedAt_d181d21344e2 := '2026-11-05T03:12:20.011Z';
  p_ExtractedSQLHash_d181d21344e2 := '37bc88e2c8ae0aa9b75e1e913b959929640aaf04d42ac9d76a7105384411e96e';
  p_ExtractionStatus_d181d21344e2 := 'OK';
  IF NOT EXISTS (SELECT 1 FROM "${mjSchema}"."Query" WHERE "ID" = p_ID_d181d21344e2) THEN
    IF EXISTS (
      SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
       WHERE n.nspname = '${mjSchema}' AND p.proname = 'spCreateQuery'
         AND p.pronargs = 1 AND p.proargtypes[0] = 'jsonb'::regtype
    ) THEN
      PERFORM "${mjSchema}"."spCreateQuery"(p_data := jsonb_build_object(
    'ID', p_ID_d181d21344e2,
    'Name', p_Name_d181d21344e2,
    'CategoryID', p_CategoryID_d181d21344e2,
    'UserQuestion', p_UserQuestion_d181d21344e2,
    'Description', p_Description_d181d21344e2,
    'SQL', p_SQL_d181d21344e2,
    'TechnicalDescription', p_TechnicalDescription_d181d21344e2,
    'OriginalSQL', p_OriginalSQL_d181d21344e2,
    'Feedback', p_Feedback_d181d21344e2,
    'Status', p_Status_d181d21344e2,
    'QualityRank', p_QualityRank_d181d21344e2,
    'ExecutionCostRank', p_ExecutionCostRank_d181d21344e2,
    'UsesTemplate', p_UsesTemplate_d181d21344e2,
    'AuditQueryRuns', p_AuditQueryRuns_d181d21344e2,
    'CacheEnabled', p_CacheEnabled_d181d21344e2,
    'CacheTTLMinutes', p_CacheTTLMinutes_d181d21344e2,
    'CacheMaxSize', p_CacheMaxSize_d181d21344e2,
    'EmbeddingVector', p_EmbeddingVector_d181d21344e2,
    'EmbeddingModelID', p_EmbeddingModelID_d181d21344e2,
    'CacheValidationSQL', p_CacheValidationSQL_d181d21344e2,
    'SQLDialectID', p_SQLDialectID_d181d21344e2,
    'Reusable', p_Reusable_d181d21344e2,
    'ExternalDataSourceID', p_ExternalDataSourceID_d181d21344e2,
    'IsMaterialized', p_IsMaterialized_d181d21344e2,
    'Configuration', p_Configuration_d181d21344e2,
    'EmbeddingVectorBinary', p_EmbeddingVectorBinary_d181d21344e2,
    'ApprovalComments', p_ApprovalComments_d181d21344e2,
    'ApprovedByUserID', p_ApprovedByUserID_d181d21344e2,
    'ApprovedAt', p_ApprovedAt_d181d21344e2,
    'ApprovedFingerprint', p_ApprovedFingerprint_d181d21344e2,
    'ExtractedSQLHash', p_ExtractedSQLHash_d181d21344e2,
    'ExtractionStatus', p_ExtractionStatus_d181d21344e2,
    'ExtractionMessage', p_ExtractionMessage_d181d21344e2
  ));
    ELSE
      PERFORM "${mjSchema}"."spCreateQuery"(p_ID := p_ID_d181d21344e2, p_Name := p_Name_d181d21344e2, p_CategoryID := p_CategoryID_d181d21344e2, p_UserQuestion := p_UserQuestion_d181d21344e2, p_Description := p_Description_d181d21344e2, p_SQL := p_SQL_d181d21344e2, p_TechnicalDescription := p_TechnicalDescription_d181d21344e2, p_OriginalSQL := p_OriginalSQL_d181d21344e2, p_OriginalSQL_Clear := TRUE, p_Feedback := p_Feedback_d181d21344e2, p_Feedback_Clear := TRUE, p_Status := p_Status_d181d21344e2, p_QualityRank := p_QualityRank_d181d21344e2, p_ExecutionCostRank := p_ExecutionCostRank_d181d21344e2, p_UsesTemplate := p_UsesTemplate_d181d21344e2, p_AuditQueryRuns := p_AuditQueryRuns_d181d21344e2, p_CacheEnabled := p_CacheEnabled_d181d21344e2, p_CacheTTLMinutes := p_CacheTTLMinutes_d181d21344e2, p_CacheTTLMinutes_Clear := TRUE, p_CacheMaxSize := p_CacheMaxSize_d181d21344e2, p_CacheMaxSize_Clear := TRUE, p_EmbeddingVector := p_EmbeddingVector_d181d21344e2, p_EmbeddingVector_Clear := TRUE, p_EmbeddingModelID := p_EmbeddingModelID_d181d21344e2, p_EmbeddingModelID_Clear := TRUE, p_CacheValidationSQL := p_CacheValidationSQL_d181d21344e2, p_CacheValidationSQL_Clear := TRUE, p_SQLDialectID := p_SQLDialectID_d181d21344e2, p_Reusable := p_Reusable_d181d21344e2, p_ExternalDataSourceID := p_ExternalDataSourceID_d181d21344e2, p_ExternalDataSourceID_Clear := TRUE, p_IsMaterialized := p_IsMaterialized_d181d21344e2, p_Configuration := p_Configuration_d181d21344e2, p_Configuration_Clear := TRUE, p_EmbeddingVectorBinary := p_EmbeddingVectorBinary_d181d21344e2, p_EmbeddingVectorBinary_Clear := TRUE, p_ApprovalComments := p_ApprovalComments_d181d21344e2, p_ApprovalComments_Clear := TRUE, p_ApprovedByUserID := p_ApprovedByUserID_d181d21344e2, p_ApprovedAt := p_ApprovedAt_d181d21344e2, p_ApprovedFingerprint := p_ApprovedFingerprint_d181d21344e2, p_ApprovedFingerprint_Clear := TRUE, p_ExtractedSQLHash := p_ExtractedSQLHash_d181d21344e2, p_ExtractionStatus := p_ExtractionStatus_d181d21344e2, p_ExtractionMessage := p_ExtractionMessage_d181d21344e2, p_ExtractionMessage_Clear := TRUE);
    END IF;
  ELSE
    IF EXISTS (
      SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
       WHERE n.nspname = '${mjSchema}' AND p.proname = 'spUpdateQuery'
         AND p.pronargs = 1 AND p.proargtypes[0] = 'jsonb'::regtype
    ) THEN
      PERFORM "${mjSchema}"."spUpdateQuery"(p_data := jsonb_build_object(
    'ID', p_ID_d181d21344e2,
    'Name', p_Name_d181d21344e2,
    'CategoryID', p_CategoryID_d181d21344e2,
    'UserQuestion', p_UserQuestion_d181d21344e2,
    'Description', p_Description_d181d21344e2,
    'SQL', p_SQL_d181d21344e2,
    'TechnicalDescription', p_TechnicalDescription_d181d21344e2,
    'OriginalSQL', p_OriginalSQL_d181d21344e2,
    'Feedback', p_Feedback_d181d21344e2,
    'Status', p_Status_d181d21344e2,
    'QualityRank', p_QualityRank_d181d21344e2,
    'ExecutionCostRank', p_ExecutionCostRank_d181d21344e2,
    'UsesTemplate', p_UsesTemplate_d181d21344e2,
    'AuditQueryRuns', p_AuditQueryRuns_d181d21344e2,
    'CacheEnabled', p_CacheEnabled_d181d21344e2,
    'CacheTTLMinutes', p_CacheTTLMinutes_d181d21344e2,
    'CacheMaxSize', p_CacheMaxSize_d181d21344e2,
    'EmbeddingVector', p_EmbeddingVector_d181d21344e2,
    'EmbeddingModelID', p_EmbeddingModelID_d181d21344e2,
    'CacheValidationSQL', p_CacheValidationSQL_d181d21344e2,
    'SQLDialectID', p_SQLDialectID_d181d21344e2,
    'Reusable', p_Reusable_d181d21344e2,
    'ExternalDataSourceID', p_ExternalDataSourceID_d181d21344e2,
    'IsMaterialized', p_IsMaterialized_d181d21344e2,
    'Configuration', p_Configuration_d181d21344e2,
    'EmbeddingVectorBinary', p_EmbeddingVectorBinary_d181d21344e2,
    'ApprovalComments', p_ApprovalComments_d181d21344e2,
    'ApprovedByUserID', p_ApprovedByUserID_d181d21344e2,
    'ApprovedAt', p_ApprovedAt_d181d21344e2,
    'ApprovedFingerprint', p_ApprovedFingerprint_d181d21344e2,
    'ExtractedSQLHash', p_ExtractedSQLHash_d181d21344e2,
    'ExtractionStatus', p_ExtractionStatus_d181d21344e2,
    'ExtractionMessage', p_ExtractionMessage_d181d21344e2
  ));
    ELSE
      PERFORM "${mjSchema}"."spUpdateQuery"(p_ID := p_ID_d181d21344e2, p_Name := p_Name_d181d21344e2, p_CategoryID := p_CategoryID_d181d21344e2, p_UserQuestion := p_UserQuestion_d181d21344e2, p_Description := p_Description_d181d21344e2, p_SQL := p_SQL_d181d21344e2, p_TechnicalDescription := p_TechnicalDescription_d181d21344e2, p_OriginalSQL := p_OriginalSQL_d181d21344e2, p_OriginalSQL_Clear := TRUE, p_Feedback := p_Feedback_d181d21344e2, p_Feedback_Clear := TRUE, p_Status := p_Status_d181d21344e2, p_QualityRank := p_QualityRank_d181d21344e2, p_ExecutionCostRank := p_ExecutionCostRank_d181d21344e2, p_UsesTemplate := p_UsesTemplate_d181d21344e2, p_AuditQueryRuns := p_AuditQueryRuns_d181d21344e2, p_CacheEnabled := p_CacheEnabled_d181d21344e2, p_CacheTTLMinutes := p_CacheTTLMinutes_d181d21344e2, p_CacheTTLMinutes_Clear := TRUE, p_CacheMaxSize := p_CacheMaxSize_d181d21344e2, p_CacheMaxSize_Clear := TRUE, p_EmbeddingVector := p_EmbeddingVector_d181d21344e2, p_EmbeddingVector_Clear := TRUE, p_EmbeddingModelID := p_EmbeddingModelID_d181d21344e2, p_EmbeddingModelID_Clear := TRUE, p_CacheValidationSQL := p_CacheValidationSQL_d181d21344e2, p_CacheValidationSQL_Clear := TRUE, p_SQLDialectID := p_SQLDialectID_d181d21344e2, p_Reusable := p_Reusable_d181d21344e2, p_ExternalDataSourceID := p_ExternalDataSourceID_d181d21344e2, p_ExternalDataSourceID_Clear := TRUE, p_IsMaterialized := p_IsMaterialized_d181d21344e2, p_Configuration := p_Configuration_d181d21344e2, p_Configuration_Clear := TRUE, p_EmbeddingVectorBinary := p_EmbeddingVectorBinary_d181d21344e2, p_EmbeddingVectorBinary_Clear := TRUE, p_ApprovalComments := p_ApprovalComments_d181d21344e2, p_ApprovalComments_Clear := TRUE, p_ApprovedByUserID := p_ApprovedByUserID_d181d21344e2, p_ApprovedAt := p_ApprovedAt_d181d21344e2, p_ApprovedFingerprint := p_ApprovedFingerprint_d181d21344e2, p_ApprovedFingerprint_Clear := TRUE, p_ExtractedSQLHash := p_ExtractedSQLHash_d181d21344e2, p_ExtractionStatus := p_ExtractionStatus_d181d21344e2, p_ExtractionMessage := p_ExtractionMessage_d181d21344e2, p_ExtractionMessage_Clear := TRUE);
    END IF;
  END IF;
END $mj$;

-- Save MJ: Query Fields (core SP call only)
DO $mj$
DECLARE
  p_ID_5536e0dc5fea UUID;
  p_QueryID_5536e0dc5fea UUID;
  p_Name_5536e0dc5fea VARCHAR(255);
  p_Description_5536e0dc5fea TEXT;
  p_Sequence_5536e0dc5fea INTEGER;
  p_SQLBaseType_5536e0dc5fea VARCHAR(50);
  p_SQLFullType_5536e0dc5fea VARCHAR(100);
  p_SourceEntityID_5536e0dc5fea UUID;
  p_SourceFieldName_5536e0dc5fea VARCHAR(255);
  p_IsComputed_5536e0dc5fea BOOLEAN;
  p_ComputationDescription_5536e0dc5fea TEXT;
  p_IsSummary_5536e0dc5fea BOOLEAN;
  p_SummaryDescription_5536e0dc5fea TEXT;
  p_DetectionMethod_5536e0dc5fea VARCHAR(50);
  p_AutoDetectConfidenceScore_5536e0dc5fea NUMERIC(3,2);
  p_SourceEntityFieldID_5536e0dc5fea UUID;
  p_IsNullable_5536e0dc5fea BOOLEAN;
  p_SourceObjectName_5536e0dc5fea VARCHAR(500);
BEGIN
  p_ID_5536e0dc5fea := '9ebae504-0019-4814-aa9c-01f964b1b839';
  p_QueryID_5536e0dc5fea := '2D37244B-05F6-4B7C-8A33-B3537C2F0851';
  p_Name_5536e0dc5fea := 'QuestionID';
  p_Sequence_5536e0dc5fea := 1;
  p_SQLBaseType_5536e0dc5fea := 'UUID';
  p_SQLFullType_5536e0dc5fea := 'UUID';
  p_IsComputed_5536e0dc5fea := TRUE;
  p_IsSummary_5536e0dc5fea := FALSE;
  p_DetectionMethod_5536e0dc5fea := 'Database';
  p_IsNullable_5536e0dc5fea := FALSE;
  IF NOT EXISTS (SELECT 1 FROM "${mjSchema}"."QueryField" WHERE "ID" = p_ID_5536e0dc5fea) THEN
    IF EXISTS (
      SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
       WHERE n.nspname = '${mjSchema}' AND p.proname = 'spCreateQueryField'
         AND p.pronargs = 1 AND p.proargtypes[0] = 'jsonb'::regtype
    ) THEN
      PERFORM "${mjSchema}"."spCreateQueryField"(p_data := jsonb_build_object(
    'ID', p_ID_5536e0dc5fea,
    'QueryID', p_QueryID_5536e0dc5fea,
    'Name', p_Name_5536e0dc5fea,
    'Description', p_Description_5536e0dc5fea,
    'Sequence', p_Sequence_5536e0dc5fea,
    'SQLBaseType', p_SQLBaseType_5536e0dc5fea,
    'SQLFullType', p_SQLFullType_5536e0dc5fea,
    'SourceEntityID', p_SourceEntityID_5536e0dc5fea,
    'SourceFieldName', p_SourceFieldName_5536e0dc5fea,
    'IsComputed', p_IsComputed_5536e0dc5fea,
    'ComputationDescription', p_ComputationDescription_5536e0dc5fea,
    'IsSummary', p_IsSummary_5536e0dc5fea,
    'SummaryDescription', p_SummaryDescription_5536e0dc5fea,
    'DetectionMethod', p_DetectionMethod_5536e0dc5fea,
    'AutoDetectConfidenceScore', p_AutoDetectConfidenceScore_5536e0dc5fea,
    'SourceEntityFieldID', p_SourceEntityFieldID_5536e0dc5fea,
    'IsNullable', p_IsNullable_5536e0dc5fea,
    'SourceObjectName', p_SourceObjectName_5536e0dc5fea
  ));
    ELSE
      PERFORM "${mjSchema}"."spCreateQueryField"(p_ID := p_ID_5536e0dc5fea, p_QueryID := p_QueryID_5536e0dc5fea, p_Name := p_Name_5536e0dc5fea, p_Description := p_Description_5536e0dc5fea, p_Description_Clear := TRUE, p_Sequence := p_Sequence_5536e0dc5fea, p_SQLBaseType := p_SQLBaseType_5536e0dc5fea, p_SQLFullType := p_SQLFullType_5536e0dc5fea, p_SourceEntityID := p_SourceEntityID_5536e0dc5fea, p_SourceEntityID_Clear := TRUE, p_SourceFieldName := p_SourceFieldName_5536e0dc5fea, p_SourceFieldName_Clear := TRUE, p_IsComputed := p_IsComputed_5536e0dc5fea, p_ComputationDescription := p_ComputationDescription_5536e0dc5fea, p_ComputationDescription_Clear := TRUE, p_IsSummary := p_IsSummary_5536e0dc5fea, p_SummaryDescription := p_SummaryDescription_5536e0dc5fea, p_SummaryDescription_Clear := TRUE, p_DetectionMethod := p_DetectionMethod_5536e0dc5fea, p_AutoDetectConfidenceScore := p_AutoDetectConfidenceScore_5536e0dc5fea, p_AutoDetectConfidenceScore_Clear := TRUE, p_SourceEntityFieldID := p_SourceEntityFieldID_5536e0dc5fea, p_SourceEntityFieldID_Clear := TRUE, p_IsNullable := p_IsNullable_5536e0dc5fea, p_SourceObjectName := p_SourceObjectName_5536e0dc5fea, p_SourceObjectName_Clear := TRUE);
    END IF;
  ELSE
    IF EXISTS (
      SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
       WHERE n.nspname = '${mjSchema}' AND p.proname = 'spUpdateQueryField'
         AND p.pronargs = 1 AND p.proargtypes[0] = 'jsonb'::regtype
    ) THEN
      PERFORM "${mjSchema}"."spUpdateQueryField"(p_data := jsonb_build_object(
    'ID', p_ID_5536e0dc5fea,
    'QueryID', p_QueryID_5536e0dc5fea,
    'Name', p_Name_5536e0dc5fea,
    'Description', p_Description_5536e0dc5fea,
    'Sequence', p_Sequence_5536e0dc5fea,
    'SQLBaseType', p_SQLBaseType_5536e0dc5fea,
    'SQLFullType', p_SQLFullType_5536e0dc5fea,
    'SourceEntityID', p_SourceEntityID_5536e0dc5fea,
    'SourceFieldName', p_SourceFieldName_5536e0dc5fea,
    'IsComputed', p_IsComputed_5536e0dc5fea,
    'ComputationDescription', p_ComputationDescription_5536e0dc5fea,
    'IsSummary', p_IsSummary_5536e0dc5fea,
    'SummaryDescription', p_SummaryDescription_5536e0dc5fea,
    'DetectionMethod', p_DetectionMethod_5536e0dc5fea,
    'AutoDetectConfidenceScore', p_AutoDetectConfidenceScore_5536e0dc5fea,
    'SourceEntityFieldID', p_SourceEntityFieldID_5536e0dc5fea,
    'IsNullable', p_IsNullable_5536e0dc5fea,
    'SourceObjectName', p_SourceObjectName_5536e0dc5fea
  ));
    ELSE
      PERFORM "${mjSchema}"."spUpdateQueryField"(p_ID := p_ID_5536e0dc5fea, p_QueryID := p_QueryID_5536e0dc5fea, p_Name := p_Name_5536e0dc5fea, p_Description := p_Description_5536e0dc5fea, p_Description_Clear := TRUE, p_Sequence := p_Sequence_5536e0dc5fea, p_SQLBaseType := p_SQLBaseType_5536e0dc5fea, p_SQLFullType := p_SQLFullType_5536e0dc5fea, p_SourceEntityID := p_SourceEntityID_5536e0dc5fea, p_SourceEntityID_Clear := TRUE, p_SourceFieldName := p_SourceFieldName_5536e0dc5fea, p_SourceFieldName_Clear := TRUE, p_IsComputed := p_IsComputed_5536e0dc5fea, p_ComputationDescription := p_ComputationDescription_5536e0dc5fea, p_ComputationDescription_Clear := TRUE, p_IsSummary := p_IsSummary_5536e0dc5fea, p_SummaryDescription := p_SummaryDescription_5536e0dc5fea, p_SummaryDescription_Clear := TRUE, p_DetectionMethod := p_DetectionMethod_5536e0dc5fea, p_AutoDetectConfidenceScore := p_AutoDetectConfidenceScore_5536e0dc5fea, p_AutoDetectConfidenceScore_Clear := TRUE, p_SourceEntityFieldID := p_SourceEntityFieldID_5536e0dc5fea, p_SourceEntityFieldID_Clear := TRUE, p_IsNullable := p_IsNullable_5536e0dc5fea, p_SourceObjectName := p_SourceObjectName_5536e0dc5fea, p_SourceObjectName_Clear := TRUE);
    END IF;
  END IF;
END $mj$;

-- Save MJ: Query Fields (core SP call only)
DO $mj$
DECLARE
  p_ID_8b840164046b UUID;
  p_QueryID_8b840164046b UUID;
  p_Name_8b840164046b VARCHAR(255);
  p_Description_8b840164046b TEXT;
  p_Sequence_8b840164046b INTEGER;
  p_SQLBaseType_8b840164046b VARCHAR(50);
  p_SQLFullType_8b840164046b VARCHAR(100);
  p_SourceEntityID_8b840164046b UUID;
  p_SourceFieldName_8b840164046b VARCHAR(255);
  p_IsComputed_8b840164046b BOOLEAN;
  p_ComputationDescription_8b840164046b TEXT;
  p_IsSummary_8b840164046b BOOLEAN;
  p_SummaryDescription_8b840164046b TEXT;
  p_DetectionMethod_8b840164046b VARCHAR(50);
  p_AutoDetectConfidenceScore_8b840164046b NUMERIC(3,2);
  p_SourceEntityFieldID_8b840164046b UUID;
  p_IsNullable_8b840164046b BOOLEAN;
  p_SourceObjectName_8b840164046b VARCHAR(500);
BEGIN
  p_ID_8b840164046b := 'e0a9a4cd-30cc-43dc-963e-e6f5ccf73bc9';
  p_QueryID_8b840164046b := '2D37244B-05F6-4B7C-8A33-B3537C2F0851';
  p_Name_8b840164046b := 'AnsweredResponses';
  p_Sequence_8b840164046b := 2;
  p_SQLBaseType_8b840164046b := 'INTEGER';
  p_SQLFullType_8b840164046b := 'INTEGER';
  p_IsComputed_8b840164046b := TRUE;
  p_IsSummary_8b840164046b := FALSE;
  p_DetectionMethod_8b840164046b := 'Database';
  p_IsNullable_8b840164046b := TRUE;
  IF NOT EXISTS (SELECT 1 FROM "${mjSchema}"."QueryField" WHERE "ID" = p_ID_8b840164046b) THEN
    IF EXISTS (
      SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
       WHERE n.nspname = '${mjSchema}' AND p.proname = 'spCreateQueryField'
         AND p.pronargs = 1 AND p.proargtypes[0] = 'jsonb'::regtype
    ) THEN
      PERFORM "${mjSchema}"."spCreateQueryField"(p_data := jsonb_build_object(
    'ID', p_ID_8b840164046b,
    'QueryID', p_QueryID_8b840164046b,
    'Name', p_Name_8b840164046b,
    'Description', p_Description_8b840164046b,
    'Sequence', p_Sequence_8b840164046b,
    'SQLBaseType', p_SQLBaseType_8b840164046b,
    'SQLFullType', p_SQLFullType_8b840164046b,
    'SourceEntityID', p_SourceEntityID_8b840164046b,
    'SourceFieldName', p_SourceFieldName_8b840164046b,
    'IsComputed', p_IsComputed_8b840164046b,
    'ComputationDescription', p_ComputationDescription_8b840164046b,
    'IsSummary', p_IsSummary_8b840164046b,
    'SummaryDescription', p_SummaryDescription_8b840164046b,
    'DetectionMethod', p_DetectionMethod_8b840164046b,
    'AutoDetectConfidenceScore', p_AutoDetectConfidenceScore_8b840164046b,
    'SourceEntityFieldID', p_SourceEntityFieldID_8b840164046b,
    'IsNullable', p_IsNullable_8b840164046b,
    'SourceObjectName', p_SourceObjectName_8b840164046b
  ));
    ELSE
      PERFORM "${mjSchema}"."spCreateQueryField"(p_ID := p_ID_8b840164046b, p_QueryID := p_QueryID_8b840164046b, p_Name := p_Name_8b840164046b, p_Description := p_Description_8b840164046b, p_Description_Clear := TRUE, p_Sequence := p_Sequence_8b840164046b, p_SQLBaseType := p_SQLBaseType_8b840164046b, p_SQLFullType := p_SQLFullType_8b840164046b, p_SourceEntityID := p_SourceEntityID_8b840164046b, p_SourceEntityID_Clear := TRUE, p_SourceFieldName := p_SourceFieldName_8b840164046b, p_SourceFieldName_Clear := TRUE, p_IsComputed := p_IsComputed_8b840164046b, p_ComputationDescription := p_ComputationDescription_8b840164046b, p_ComputationDescription_Clear := TRUE, p_IsSummary := p_IsSummary_8b840164046b, p_SummaryDescription := p_SummaryDescription_8b840164046b, p_SummaryDescription_Clear := TRUE, p_DetectionMethod := p_DetectionMethod_8b840164046b, p_AutoDetectConfidenceScore := p_AutoDetectConfidenceScore_8b840164046b, p_AutoDetectConfidenceScore_Clear := TRUE, p_SourceEntityFieldID := p_SourceEntityFieldID_8b840164046b, p_SourceEntityFieldID_Clear := TRUE, p_IsNullable := p_IsNullable_8b840164046b, p_SourceObjectName := p_SourceObjectName_8b840164046b, p_SourceObjectName_Clear := TRUE);
    END IF;
  ELSE
    IF EXISTS (
      SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
       WHERE n.nspname = '${mjSchema}' AND p.proname = 'spUpdateQueryField'
         AND p.pronargs = 1 AND p.proargtypes[0] = 'jsonb'::regtype
    ) THEN
      PERFORM "${mjSchema}"."spUpdateQueryField"(p_data := jsonb_build_object(
    'ID', p_ID_8b840164046b,
    'QueryID', p_QueryID_8b840164046b,
    'Name', p_Name_8b840164046b,
    'Description', p_Description_8b840164046b,
    'Sequence', p_Sequence_8b840164046b,
    'SQLBaseType', p_SQLBaseType_8b840164046b,
    'SQLFullType', p_SQLFullType_8b840164046b,
    'SourceEntityID', p_SourceEntityID_8b840164046b,
    'SourceFieldName', p_SourceFieldName_8b840164046b,
    'IsComputed', p_IsComputed_8b840164046b,
    'ComputationDescription', p_ComputationDescription_8b840164046b,
    'IsSummary', p_IsSummary_8b840164046b,
    'SummaryDescription', p_SummaryDescription_8b840164046b,
    'DetectionMethod', p_DetectionMethod_8b840164046b,
    'AutoDetectConfidenceScore', p_AutoDetectConfidenceScore_8b840164046b,
    'SourceEntityFieldID', p_SourceEntityFieldID_8b840164046b,
    'IsNullable', p_IsNullable_8b840164046b,
    'SourceObjectName', p_SourceObjectName_8b840164046b
  ));
    ELSE
      PERFORM "${mjSchema}"."spUpdateQueryField"(p_ID := p_ID_8b840164046b, p_QueryID := p_QueryID_8b840164046b, p_Name := p_Name_8b840164046b, p_Description := p_Description_8b840164046b, p_Description_Clear := TRUE, p_Sequence := p_Sequence_8b840164046b, p_SQLBaseType := p_SQLBaseType_8b840164046b, p_SQLFullType := p_SQLFullType_8b840164046b, p_SourceEntityID := p_SourceEntityID_8b840164046b, p_SourceEntityID_Clear := TRUE, p_SourceFieldName := p_SourceFieldName_8b840164046b, p_SourceFieldName_Clear := TRUE, p_IsComputed := p_IsComputed_8b840164046b, p_ComputationDescription := p_ComputationDescription_8b840164046b, p_ComputationDescription_Clear := TRUE, p_IsSummary := p_IsSummary_8b840164046b, p_SummaryDescription := p_SummaryDescription_8b840164046b, p_SummaryDescription_Clear := TRUE, p_DetectionMethod := p_DetectionMethod_8b840164046b, p_AutoDetectConfidenceScore := p_AutoDetectConfidenceScore_8b840164046b, p_AutoDetectConfidenceScore_Clear := TRUE, p_SourceEntityFieldID := p_SourceEntityFieldID_8b840164046b, p_SourceEntityFieldID_Clear := TRUE, p_IsNullable := p_IsNullable_8b840164046b, p_SourceObjectName := p_SourceObjectName_8b840164046b, p_SourceObjectName_Clear := TRUE);
    END IF;
  END IF;
END $mj$;

-- Save MJ: Query Fields (core SP call only)
DO $mj$
DECLARE
  p_ID_29732f670d03 UUID;
  p_QueryID_29732f670d03 UUID;
  p_Name_29732f670d03 VARCHAR(255);
  p_Description_29732f670d03 TEXT;
  p_Sequence_29732f670d03 INTEGER;
  p_SQLBaseType_29732f670d03 VARCHAR(50);
  p_SQLFullType_29732f670d03 VARCHAR(100);
  p_SourceEntityID_29732f670d03 UUID;
  p_SourceFieldName_29732f670d03 VARCHAR(255);
  p_IsComputed_29732f670d03 BOOLEAN;
  p_ComputationDescription_29732f670d03 TEXT;
  p_IsSummary_29732f670d03 BOOLEAN;
  p_SummaryDescription_29732f670d03 TEXT;
  p_DetectionMethod_29732f670d03 VARCHAR(50);
  p_AutoDetectConfidenceScore_29732f670d03 NUMERIC(3,2);
  p_SourceEntityFieldID_29732f670d03 UUID;
  p_IsNullable_29732f670d03 BOOLEAN;
  p_SourceObjectName_29732f670d03 VARCHAR(500);
BEGIN
  p_ID_29732f670d03 := '105c0101-bbf5-42eb-8f59-96798b0747e1';
  p_QueryID_29732f670d03 := '2D37244B-05F6-4B7C-8A33-B3537C2F0851';
  p_Name_29732f670d03 := 'ValueKind';
  p_Sequence_29732f670d03 := 3;
  p_SQLBaseType_29732f670d03 := 'TEXT';
  p_SQLFullType_29732f670d03 := 'VARCHAR(7)';
  p_IsComputed_29732f670d03 := TRUE;
  p_IsSummary_29732f670d03 := FALSE;
  p_DetectionMethod_29732f670d03 := 'Database';
  p_IsNullable_29732f670d03 := FALSE;
  IF NOT EXISTS (SELECT 1 FROM "${mjSchema}"."QueryField" WHERE "ID" = p_ID_29732f670d03) THEN
    IF EXISTS (
      SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
       WHERE n.nspname = '${mjSchema}' AND p.proname = 'spCreateQueryField'
         AND p.pronargs = 1 AND p.proargtypes[0] = 'jsonb'::regtype
    ) THEN
      PERFORM "${mjSchema}"."spCreateQueryField"(p_data := jsonb_build_object(
    'ID', p_ID_29732f670d03,
    'QueryID', p_QueryID_29732f670d03,
    'Name', p_Name_29732f670d03,
    'Description', p_Description_29732f670d03,
    'Sequence', p_Sequence_29732f670d03,
    'SQLBaseType', p_SQLBaseType_29732f670d03,
    'SQLFullType', p_SQLFullType_29732f670d03,
    'SourceEntityID', p_SourceEntityID_29732f670d03,
    'SourceFieldName', p_SourceFieldName_29732f670d03,
    'IsComputed', p_IsComputed_29732f670d03,
    'ComputationDescription', p_ComputationDescription_29732f670d03,
    'IsSummary', p_IsSummary_29732f670d03,
    'SummaryDescription', p_SummaryDescription_29732f670d03,
    'DetectionMethod', p_DetectionMethod_29732f670d03,
    'AutoDetectConfidenceScore', p_AutoDetectConfidenceScore_29732f670d03,
    'SourceEntityFieldID', p_SourceEntityFieldID_29732f670d03,
    'IsNullable', p_IsNullable_29732f670d03,
    'SourceObjectName', p_SourceObjectName_29732f670d03
  ));
    ELSE
      PERFORM "${mjSchema}"."spCreateQueryField"(p_ID := p_ID_29732f670d03, p_QueryID := p_QueryID_29732f670d03, p_Name := p_Name_29732f670d03, p_Description := p_Description_29732f670d03, p_Description_Clear := TRUE, p_Sequence := p_Sequence_29732f670d03, p_SQLBaseType := p_SQLBaseType_29732f670d03, p_SQLFullType := p_SQLFullType_29732f670d03, p_SourceEntityID := p_SourceEntityID_29732f670d03, p_SourceEntityID_Clear := TRUE, p_SourceFieldName := p_SourceFieldName_29732f670d03, p_SourceFieldName_Clear := TRUE, p_IsComputed := p_IsComputed_29732f670d03, p_ComputationDescription := p_ComputationDescription_29732f670d03, p_ComputationDescription_Clear := TRUE, p_IsSummary := p_IsSummary_29732f670d03, p_SummaryDescription := p_SummaryDescription_29732f670d03, p_SummaryDescription_Clear := TRUE, p_DetectionMethod := p_DetectionMethod_29732f670d03, p_AutoDetectConfidenceScore := p_AutoDetectConfidenceScore_29732f670d03, p_AutoDetectConfidenceScore_Clear := TRUE, p_SourceEntityFieldID := p_SourceEntityFieldID_29732f670d03, p_SourceEntityFieldID_Clear := TRUE, p_IsNullable := p_IsNullable_29732f670d03, p_SourceObjectName := p_SourceObjectName_29732f670d03, p_SourceObjectName_Clear := TRUE);
    END IF;
  ELSE
    IF EXISTS (
      SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
       WHERE n.nspname = '${mjSchema}' AND p.proname = 'spUpdateQueryField'
         AND p.pronargs = 1 AND p.proargtypes[0] = 'jsonb'::regtype
    ) THEN
      PERFORM "${mjSchema}"."spUpdateQueryField"(p_data := jsonb_build_object(
    'ID', p_ID_29732f670d03,
    'QueryID', p_QueryID_29732f670d03,
    'Name', p_Name_29732f670d03,
    'Description', p_Description_29732f670d03,
    'Sequence', p_Sequence_29732f670d03,
    'SQLBaseType', p_SQLBaseType_29732f670d03,
    'SQLFullType', p_SQLFullType_29732f670d03,
    'SourceEntityID', p_SourceEntityID_29732f670d03,
    'SourceFieldName', p_SourceFieldName_29732f670d03,
    'IsComputed', p_IsComputed_29732f670d03,
    'ComputationDescription', p_ComputationDescription_29732f670d03,
    'IsSummary', p_IsSummary_29732f670d03,
    'SummaryDescription', p_SummaryDescription_29732f670d03,
    'DetectionMethod', p_DetectionMethod_29732f670d03,
    'AutoDetectConfidenceScore', p_AutoDetectConfidenceScore_29732f670d03,
    'SourceEntityFieldID', p_SourceEntityFieldID_29732f670d03,
    'IsNullable', p_IsNullable_29732f670d03,
    'SourceObjectName', p_SourceObjectName_29732f670d03
  ));
    ELSE
      PERFORM "${mjSchema}"."spUpdateQueryField"(p_ID := p_ID_29732f670d03, p_QueryID := p_QueryID_29732f670d03, p_Name := p_Name_29732f670d03, p_Description := p_Description_29732f670d03, p_Description_Clear := TRUE, p_Sequence := p_Sequence_29732f670d03, p_SQLBaseType := p_SQLBaseType_29732f670d03, p_SQLFullType := p_SQLFullType_29732f670d03, p_SourceEntityID := p_SourceEntityID_29732f670d03, p_SourceEntityID_Clear := TRUE, p_SourceFieldName := p_SourceFieldName_29732f670d03, p_SourceFieldName_Clear := TRUE, p_IsComputed := p_IsComputed_29732f670d03, p_ComputationDescription := p_ComputationDescription_29732f670d03, p_ComputationDescription_Clear := TRUE, p_IsSummary := p_IsSummary_29732f670d03, p_SummaryDescription := p_SummaryDescription_29732f670d03, p_SummaryDescription_Clear := TRUE, p_DetectionMethod := p_DetectionMethod_29732f670d03, p_AutoDetectConfidenceScore := p_AutoDetectConfidenceScore_29732f670d03, p_AutoDetectConfidenceScore_Clear := TRUE, p_SourceEntityFieldID := p_SourceEntityFieldID_29732f670d03, p_SourceEntityFieldID_Clear := TRUE, p_IsNullable := p_IsNullable_29732f670d03, p_SourceObjectName := p_SourceObjectName_29732f670d03, p_SourceObjectName_Clear := TRUE);
    END IF;
  END IF;
END $mj$;

-- Save MJ: Query Fields (core SP call only)
DO $mj$
DECLARE
  p_ID_ccdc0c34f109 UUID;
  p_QueryID_ccdc0c34f109 UUID;
  p_Name_ccdc0c34f109 VARCHAR(255);
  p_Description_ccdc0c34f109 TEXT;
  p_Sequence_ccdc0c34f109 INTEGER;
  p_SQLBaseType_ccdc0c34f109 VARCHAR(50);
  p_SQLFullType_ccdc0c34f109 VARCHAR(100);
  p_SourceEntityID_ccdc0c34f109 UUID;
  p_SourceFieldName_ccdc0c34f109 VARCHAR(255);
  p_IsComputed_ccdc0c34f109 BOOLEAN;
  p_ComputationDescription_ccdc0c34f109 TEXT;
  p_IsSummary_ccdc0c34f109 BOOLEAN;
  p_SummaryDescription_ccdc0c34f109 TEXT;
  p_DetectionMethod_ccdc0c34f109 VARCHAR(50);
  p_AutoDetectConfidenceScore_ccdc0c34f109 NUMERIC(3,2);
  p_SourceEntityFieldID_ccdc0c34f109 UUID;
  p_IsNullable_ccdc0c34f109 BOOLEAN;
  p_SourceObjectName_ccdc0c34f109 VARCHAR(500);
BEGIN
  p_ID_ccdc0c34f109 := '75259ca6-221f-41b1-9f67-c40a68617855';
  p_QueryID_ccdc0c34f109 := '2D37244B-05F6-4B7C-8A33-B3537C2F0851';
  p_Name_ccdc0c34f109 := 'Value';
  p_Sequence_ccdc0c34f109 := 4;
  p_SQLBaseType_ccdc0c34f109 := 'TEXT';
  p_SQLFullType_ccdc0c34f109 := 'TEXT';
  p_IsComputed_ccdc0c34f109 := TRUE;
  p_IsSummary_ccdc0c34f109 := FALSE;
  p_DetectionMethod_ccdc0c34f109 := 'Database';
  p_IsNullable_ccdc0c34f109 := TRUE;
  IF NOT EXISTS (SELECT 1 FROM "${mjSchema}"."QueryField" WHERE "ID" = p_ID_ccdc0c34f109) THEN
    IF EXISTS (
      SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
       WHERE n.nspname = '${mjSchema}' AND p.proname = 'spCreateQueryField'
         AND p.pronargs = 1 AND p.proargtypes[0] = 'jsonb'::regtype
    ) THEN
      PERFORM "${mjSchema}"."spCreateQueryField"(p_data := jsonb_build_object(
    'ID', p_ID_ccdc0c34f109,
    'QueryID', p_QueryID_ccdc0c34f109,
    'Name', p_Name_ccdc0c34f109,
    'Description', p_Description_ccdc0c34f109,
    'Sequence', p_Sequence_ccdc0c34f109,
    'SQLBaseType', p_SQLBaseType_ccdc0c34f109,
    'SQLFullType', p_SQLFullType_ccdc0c34f109,
    'SourceEntityID', p_SourceEntityID_ccdc0c34f109,
    'SourceFieldName', p_SourceFieldName_ccdc0c34f109,
    'IsComputed', p_IsComputed_ccdc0c34f109,
    'ComputationDescription', p_ComputationDescription_ccdc0c34f109,
    'IsSummary', p_IsSummary_ccdc0c34f109,
    'SummaryDescription', p_SummaryDescription_ccdc0c34f109,
    'DetectionMethod', p_DetectionMethod_ccdc0c34f109,
    'AutoDetectConfidenceScore', p_AutoDetectConfidenceScore_ccdc0c34f109,
    'SourceEntityFieldID', p_SourceEntityFieldID_ccdc0c34f109,
    'IsNullable', p_IsNullable_ccdc0c34f109,
    'SourceObjectName', p_SourceObjectName_ccdc0c34f109
  ));
    ELSE
      PERFORM "${mjSchema}"."spCreateQueryField"(p_ID := p_ID_ccdc0c34f109, p_QueryID := p_QueryID_ccdc0c34f109, p_Name := p_Name_ccdc0c34f109, p_Description := p_Description_ccdc0c34f109, p_Description_Clear := TRUE, p_Sequence := p_Sequence_ccdc0c34f109, p_SQLBaseType := p_SQLBaseType_ccdc0c34f109, p_SQLFullType := p_SQLFullType_ccdc0c34f109, p_SourceEntityID := p_SourceEntityID_ccdc0c34f109, p_SourceEntityID_Clear := TRUE, p_SourceFieldName := p_SourceFieldName_ccdc0c34f109, p_SourceFieldName_Clear := TRUE, p_IsComputed := p_IsComputed_ccdc0c34f109, p_ComputationDescription := p_ComputationDescription_ccdc0c34f109, p_ComputationDescription_Clear := TRUE, p_IsSummary := p_IsSummary_ccdc0c34f109, p_SummaryDescription := p_SummaryDescription_ccdc0c34f109, p_SummaryDescription_Clear := TRUE, p_DetectionMethod := p_DetectionMethod_ccdc0c34f109, p_AutoDetectConfidenceScore := p_AutoDetectConfidenceScore_ccdc0c34f109, p_AutoDetectConfidenceScore_Clear := TRUE, p_SourceEntityFieldID := p_SourceEntityFieldID_ccdc0c34f109, p_SourceEntityFieldID_Clear := TRUE, p_IsNullable := p_IsNullable_ccdc0c34f109, p_SourceObjectName := p_SourceObjectName_ccdc0c34f109, p_SourceObjectName_Clear := TRUE);
    END IF;
  ELSE
    IF EXISTS (
      SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
       WHERE n.nspname = '${mjSchema}' AND p.proname = 'spUpdateQueryField'
         AND p.pronargs = 1 AND p.proargtypes[0] = 'jsonb'::regtype
    ) THEN
      PERFORM "${mjSchema}"."spUpdateQueryField"(p_data := jsonb_build_object(
    'ID', p_ID_ccdc0c34f109,
    'QueryID', p_QueryID_ccdc0c34f109,
    'Name', p_Name_ccdc0c34f109,
    'Description', p_Description_ccdc0c34f109,
    'Sequence', p_Sequence_ccdc0c34f109,
    'SQLBaseType', p_SQLBaseType_ccdc0c34f109,
    'SQLFullType', p_SQLFullType_ccdc0c34f109,
    'SourceEntityID', p_SourceEntityID_ccdc0c34f109,
    'SourceFieldName', p_SourceFieldName_ccdc0c34f109,
    'IsComputed', p_IsComputed_ccdc0c34f109,
    'ComputationDescription', p_ComputationDescription_ccdc0c34f109,
    'IsSummary', p_IsSummary_ccdc0c34f109,
    'SummaryDescription', p_SummaryDescription_ccdc0c34f109,
    'DetectionMethod', p_DetectionMethod_ccdc0c34f109,
    'AutoDetectConfidenceScore', p_AutoDetectConfidenceScore_ccdc0c34f109,
    'SourceEntityFieldID', p_SourceEntityFieldID_ccdc0c34f109,
    'IsNullable', p_IsNullable_ccdc0c34f109,
    'SourceObjectName', p_SourceObjectName_ccdc0c34f109
  ));
    ELSE
      PERFORM "${mjSchema}"."spUpdateQueryField"(p_ID := p_ID_ccdc0c34f109, p_QueryID := p_QueryID_ccdc0c34f109, p_Name := p_Name_ccdc0c34f109, p_Description := p_Description_ccdc0c34f109, p_Description_Clear := TRUE, p_Sequence := p_Sequence_ccdc0c34f109, p_SQLBaseType := p_SQLBaseType_ccdc0c34f109, p_SQLFullType := p_SQLFullType_ccdc0c34f109, p_SourceEntityID := p_SourceEntityID_ccdc0c34f109, p_SourceEntityID_Clear := TRUE, p_SourceFieldName := p_SourceFieldName_ccdc0c34f109, p_SourceFieldName_Clear := TRUE, p_IsComputed := p_IsComputed_ccdc0c34f109, p_ComputationDescription := p_ComputationDescription_ccdc0c34f109, p_ComputationDescription_Clear := TRUE, p_IsSummary := p_IsSummary_ccdc0c34f109, p_SummaryDescription := p_SummaryDescription_ccdc0c34f109, p_SummaryDescription_Clear := TRUE, p_DetectionMethod := p_DetectionMethod_ccdc0c34f109, p_AutoDetectConfidenceScore := p_AutoDetectConfidenceScore_ccdc0c34f109, p_AutoDetectConfidenceScore_Clear := TRUE, p_SourceEntityFieldID := p_SourceEntityFieldID_ccdc0c34f109, p_SourceEntityFieldID_Clear := TRUE, p_IsNullable := p_IsNullable_ccdc0c34f109, p_SourceObjectName := p_SourceObjectName_ccdc0c34f109, p_SourceObjectName_Clear := TRUE);
    END IF;
  END IF;
END $mj$;

-- Save MJ: Query Fields (core SP call only)
DO $mj$
DECLARE
  p_ID_7ba1b2a93fdb UUID;
  p_QueryID_7ba1b2a93fdb UUID;
  p_Name_7ba1b2a93fdb VARCHAR(255);
  p_Description_7ba1b2a93fdb TEXT;
  p_Sequence_7ba1b2a93fdb INTEGER;
  p_SQLBaseType_7ba1b2a93fdb VARCHAR(50);
  p_SQLFullType_7ba1b2a93fdb VARCHAR(100);
  p_SourceEntityID_7ba1b2a93fdb UUID;
  p_SourceFieldName_7ba1b2a93fdb VARCHAR(255);
  p_IsComputed_7ba1b2a93fdb BOOLEAN;
  p_ComputationDescription_7ba1b2a93fdb TEXT;
  p_IsSummary_7ba1b2a93fdb BOOLEAN;
  p_SummaryDescription_7ba1b2a93fdb TEXT;
  p_DetectionMethod_7ba1b2a93fdb VARCHAR(50);
  p_AutoDetectConfidenceScore_7ba1b2a93fdb NUMERIC(3,2);
  p_SourceEntityFieldID_7ba1b2a93fdb UUID;
  p_IsNullable_7ba1b2a93fdb BOOLEAN;
  p_SourceObjectName_7ba1b2a93fdb VARCHAR(500);
BEGIN
  p_ID_7ba1b2a93fdb := '1e91e652-31b5-476b-aab2-e9ebc162f4aa';
  p_QueryID_7ba1b2a93fdb := '2D37244B-05F6-4B7C-8A33-B3537C2F0851';
  p_Name_7ba1b2a93fdb := 'NumericValue';
  p_Sequence_7ba1b2a93fdb := 5;
  p_SQLBaseType_7ba1b2a93fdb := 'decimal';
  p_SQLFullType_7ba1b2a93fdb := 'decimal(18,4)';
  p_IsComputed_7ba1b2a93fdb := TRUE;
  p_IsSummary_7ba1b2a93fdb := FALSE;
  p_DetectionMethod_7ba1b2a93fdb := 'Database';
  p_IsNullable_7ba1b2a93fdb := TRUE;
  IF NOT EXISTS (SELECT 1 FROM "${mjSchema}"."QueryField" WHERE "ID" = p_ID_7ba1b2a93fdb) THEN
    IF EXISTS (
      SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
       WHERE n.nspname = '${mjSchema}' AND p.proname = 'spCreateQueryField'
         AND p.pronargs = 1 AND p.proargtypes[0] = 'jsonb'::regtype
    ) THEN
      PERFORM "${mjSchema}"."spCreateQueryField"(p_data := jsonb_build_object(
    'ID', p_ID_7ba1b2a93fdb,
    'QueryID', p_QueryID_7ba1b2a93fdb,
    'Name', p_Name_7ba1b2a93fdb,
    'Description', p_Description_7ba1b2a93fdb,
    'Sequence', p_Sequence_7ba1b2a93fdb,
    'SQLBaseType', p_SQLBaseType_7ba1b2a93fdb,
    'SQLFullType', p_SQLFullType_7ba1b2a93fdb,
    'SourceEntityID', p_SourceEntityID_7ba1b2a93fdb,
    'SourceFieldName', p_SourceFieldName_7ba1b2a93fdb,
    'IsComputed', p_IsComputed_7ba1b2a93fdb,
    'ComputationDescription', p_ComputationDescription_7ba1b2a93fdb,
    'IsSummary', p_IsSummary_7ba1b2a93fdb,
    'SummaryDescription', p_SummaryDescription_7ba1b2a93fdb,
    'DetectionMethod', p_DetectionMethod_7ba1b2a93fdb,
    'AutoDetectConfidenceScore', p_AutoDetectConfidenceScore_7ba1b2a93fdb,
    'SourceEntityFieldID', p_SourceEntityFieldID_7ba1b2a93fdb,
    'IsNullable', p_IsNullable_7ba1b2a93fdb,
    'SourceObjectName', p_SourceObjectName_7ba1b2a93fdb
  ));
    ELSE
      PERFORM "${mjSchema}"."spCreateQueryField"(p_ID := p_ID_7ba1b2a93fdb, p_QueryID := p_QueryID_7ba1b2a93fdb, p_Name := p_Name_7ba1b2a93fdb, p_Description := p_Description_7ba1b2a93fdb, p_Description_Clear := TRUE, p_Sequence := p_Sequence_7ba1b2a93fdb, p_SQLBaseType := p_SQLBaseType_7ba1b2a93fdb, p_SQLFullType := p_SQLFullType_7ba1b2a93fdb, p_SourceEntityID := p_SourceEntityID_7ba1b2a93fdb, p_SourceEntityID_Clear := TRUE, p_SourceFieldName := p_SourceFieldName_7ba1b2a93fdb, p_SourceFieldName_Clear := TRUE, p_IsComputed := p_IsComputed_7ba1b2a93fdb, p_ComputationDescription := p_ComputationDescription_7ba1b2a93fdb, p_ComputationDescription_Clear := TRUE, p_IsSummary := p_IsSummary_7ba1b2a93fdb, p_SummaryDescription := p_SummaryDescription_7ba1b2a93fdb, p_SummaryDescription_Clear := TRUE, p_DetectionMethod := p_DetectionMethod_7ba1b2a93fdb, p_AutoDetectConfidenceScore := p_AutoDetectConfidenceScore_7ba1b2a93fdb, p_AutoDetectConfidenceScore_Clear := TRUE, p_SourceEntityFieldID := p_SourceEntityFieldID_7ba1b2a93fdb, p_SourceEntityFieldID_Clear := TRUE, p_IsNullable := p_IsNullable_7ba1b2a93fdb, p_SourceObjectName := p_SourceObjectName_7ba1b2a93fdb, p_SourceObjectName_Clear := TRUE);
    END IF;
  ELSE
    IF EXISTS (
      SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
       WHERE n.nspname = '${mjSchema}' AND p.proname = 'spUpdateQueryField'
         AND p.pronargs = 1 AND p.proargtypes[0] = 'jsonb'::regtype
    ) THEN
      PERFORM "${mjSchema}"."spUpdateQueryField"(p_data := jsonb_build_object(
    'ID', p_ID_7ba1b2a93fdb,
    'QueryID', p_QueryID_7ba1b2a93fdb,
    'Name', p_Name_7ba1b2a93fdb,
    'Description', p_Description_7ba1b2a93fdb,
    'Sequence', p_Sequence_7ba1b2a93fdb,
    'SQLBaseType', p_SQLBaseType_7ba1b2a93fdb,
    'SQLFullType', p_SQLFullType_7ba1b2a93fdb,
    'SourceEntityID', p_SourceEntityID_7ba1b2a93fdb,
    'SourceFieldName', p_SourceFieldName_7ba1b2a93fdb,
    'IsComputed', p_IsComputed_7ba1b2a93fdb,
    'ComputationDescription', p_ComputationDescription_7ba1b2a93fdb,
    'IsSummary', p_IsSummary_7ba1b2a93fdb,
    'SummaryDescription', p_SummaryDescription_7ba1b2a93fdb,
    'DetectionMethod', p_DetectionMethod_7ba1b2a93fdb,
    'AutoDetectConfidenceScore', p_AutoDetectConfidenceScore_7ba1b2a93fdb,
    'SourceEntityFieldID', p_SourceEntityFieldID_7ba1b2a93fdb,
    'IsNullable', p_IsNullable_7ba1b2a93fdb,
    'SourceObjectName', p_SourceObjectName_7ba1b2a93fdb
  ));
    ELSE
      PERFORM "${mjSchema}"."spUpdateQueryField"(p_ID := p_ID_7ba1b2a93fdb, p_QueryID := p_QueryID_7ba1b2a93fdb, p_Name := p_Name_7ba1b2a93fdb, p_Description := p_Description_7ba1b2a93fdb, p_Description_Clear := TRUE, p_Sequence := p_Sequence_7ba1b2a93fdb, p_SQLBaseType := p_SQLBaseType_7ba1b2a93fdb, p_SQLFullType := p_SQLFullType_7ba1b2a93fdb, p_SourceEntityID := p_SourceEntityID_7ba1b2a93fdb, p_SourceEntityID_Clear := TRUE, p_SourceFieldName := p_SourceFieldName_7ba1b2a93fdb, p_SourceFieldName_Clear := TRUE, p_IsComputed := p_IsComputed_7ba1b2a93fdb, p_ComputationDescription := p_ComputationDescription_7ba1b2a93fdb, p_ComputationDescription_Clear := TRUE, p_IsSummary := p_IsSummary_7ba1b2a93fdb, p_SummaryDescription := p_SummaryDescription_7ba1b2a93fdb, p_SummaryDescription_Clear := TRUE, p_DetectionMethod := p_DetectionMethod_7ba1b2a93fdb, p_AutoDetectConfidenceScore := p_AutoDetectConfidenceScore_7ba1b2a93fdb, p_AutoDetectConfidenceScore_Clear := TRUE, p_SourceEntityFieldID := p_SourceEntityFieldID_7ba1b2a93fdb, p_SourceEntityFieldID_Clear := TRUE, p_IsNullable := p_IsNullable_7ba1b2a93fdb, p_SourceObjectName := p_SourceObjectName_7ba1b2a93fdb, p_SourceObjectName_Clear := TRUE);
    END IF;
  END IF;
END $mj$;

-- Save MJ: Query Fields (core SP call only)
DO $mj$
DECLARE
  p_ID_3f47202490a8 UUID;
  p_QueryID_3f47202490a8 UUID;
  p_Name_3f47202490a8 VARCHAR(255);
  p_Description_3f47202490a8 TEXT;
  p_Sequence_3f47202490a8 INTEGER;
  p_SQLBaseType_3f47202490a8 VARCHAR(50);
  p_SQLFullType_3f47202490a8 VARCHAR(100);
  p_SourceEntityID_3f47202490a8 UUID;
  p_SourceFieldName_3f47202490a8 VARCHAR(255);
  p_IsComputed_3f47202490a8 BOOLEAN;
  p_ComputationDescription_3f47202490a8 TEXT;
  p_IsSummary_3f47202490a8 BOOLEAN;
  p_SummaryDescription_3f47202490a8 TEXT;
  p_DetectionMethod_3f47202490a8 VARCHAR(50);
  p_AutoDetectConfidenceScore_3f47202490a8 NUMERIC(3,2);
  p_SourceEntityFieldID_3f47202490a8 UUID;
  p_IsNullable_3f47202490a8 BOOLEAN;
  p_SourceObjectName_3f47202490a8 VARCHAR(500);
BEGIN
  p_ID_3f47202490a8 := '845b37af-cd09-4d7a-bece-a795bb6a8740';
  p_QueryID_3f47202490a8 := '2D37244B-05F6-4B7C-8A33-B3537C2F0851';
  p_Name_3f47202490a8 := 'ValueCount';
  p_Sequence_3f47202490a8 := 6;
  p_SQLBaseType_3f47202490a8 := 'INTEGER';
  p_SQLFullType_3f47202490a8 := 'INTEGER';
  p_IsComputed_3f47202490a8 := TRUE;
  p_IsSummary_3f47202490a8 := FALSE;
  p_DetectionMethod_3f47202490a8 := 'Database';
  p_IsNullable_3f47202490a8 := TRUE;
  IF NOT EXISTS (SELECT 1 FROM "${mjSchema}"."QueryField" WHERE "ID" = p_ID_3f47202490a8) THEN
    IF EXISTS (
      SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
       WHERE n.nspname = '${mjSchema}' AND p.proname = 'spCreateQueryField'
         AND p.pronargs = 1 AND p.proargtypes[0] = 'jsonb'::regtype
    ) THEN
      PERFORM "${mjSchema}"."spCreateQueryField"(p_data := jsonb_build_object(
    'ID', p_ID_3f47202490a8,
    'QueryID', p_QueryID_3f47202490a8,
    'Name', p_Name_3f47202490a8,
    'Description', p_Description_3f47202490a8,
    'Sequence', p_Sequence_3f47202490a8,
    'SQLBaseType', p_SQLBaseType_3f47202490a8,
    'SQLFullType', p_SQLFullType_3f47202490a8,
    'SourceEntityID', p_SourceEntityID_3f47202490a8,
    'SourceFieldName', p_SourceFieldName_3f47202490a8,
    'IsComputed', p_IsComputed_3f47202490a8,
    'ComputationDescription', p_ComputationDescription_3f47202490a8,
    'IsSummary', p_IsSummary_3f47202490a8,
    'SummaryDescription', p_SummaryDescription_3f47202490a8,
    'DetectionMethod', p_DetectionMethod_3f47202490a8,
    'AutoDetectConfidenceScore', p_AutoDetectConfidenceScore_3f47202490a8,
    'SourceEntityFieldID', p_SourceEntityFieldID_3f47202490a8,
    'IsNullable', p_IsNullable_3f47202490a8,
    'SourceObjectName', p_SourceObjectName_3f47202490a8
  ));
    ELSE
      PERFORM "${mjSchema}"."spCreateQueryField"(p_ID := p_ID_3f47202490a8, p_QueryID := p_QueryID_3f47202490a8, p_Name := p_Name_3f47202490a8, p_Description := p_Description_3f47202490a8, p_Description_Clear := TRUE, p_Sequence := p_Sequence_3f47202490a8, p_SQLBaseType := p_SQLBaseType_3f47202490a8, p_SQLFullType := p_SQLFullType_3f47202490a8, p_SourceEntityID := p_SourceEntityID_3f47202490a8, p_SourceEntityID_Clear := TRUE, p_SourceFieldName := p_SourceFieldName_3f47202490a8, p_SourceFieldName_Clear := TRUE, p_IsComputed := p_IsComputed_3f47202490a8, p_ComputationDescription := p_ComputationDescription_3f47202490a8, p_ComputationDescription_Clear := TRUE, p_IsSummary := p_IsSummary_3f47202490a8, p_SummaryDescription := p_SummaryDescription_3f47202490a8, p_SummaryDescription_Clear := TRUE, p_DetectionMethod := p_DetectionMethod_3f47202490a8, p_AutoDetectConfidenceScore := p_AutoDetectConfidenceScore_3f47202490a8, p_AutoDetectConfidenceScore_Clear := TRUE, p_SourceEntityFieldID := p_SourceEntityFieldID_3f47202490a8, p_SourceEntityFieldID_Clear := TRUE, p_IsNullable := p_IsNullable_3f47202490a8, p_SourceObjectName := p_SourceObjectName_3f47202490a8, p_SourceObjectName_Clear := TRUE);
    END IF;
  ELSE
    IF EXISTS (
      SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
       WHERE n.nspname = '${mjSchema}' AND p.proname = 'spUpdateQueryField'
         AND p.pronargs = 1 AND p.proargtypes[0] = 'jsonb'::regtype
    ) THEN
      PERFORM "${mjSchema}"."spUpdateQueryField"(p_data := jsonb_build_object(
    'ID', p_ID_3f47202490a8,
    'QueryID', p_QueryID_3f47202490a8,
    'Name', p_Name_3f47202490a8,
    'Description', p_Description_3f47202490a8,
    'Sequence', p_Sequence_3f47202490a8,
    'SQLBaseType', p_SQLBaseType_3f47202490a8,
    'SQLFullType', p_SQLFullType_3f47202490a8,
    'SourceEntityID', p_SourceEntityID_3f47202490a8,
    'SourceFieldName', p_SourceFieldName_3f47202490a8,
    'IsComputed', p_IsComputed_3f47202490a8,
    'ComputationDescription', p_ComputationDescription_3f47202490a8,
    'IsSummary', p_IsSummary_3f47202490a8,
    'SummaryDescription', p_SummaryDescription_3f47202490a8,
    'DetectionMethod', p_DetectionMethod_3f47202490a8,
    'AutoDetectConfidenceScore', p_AutoDetectConfidenceScore_3f47202490a8,
    'SourceEntityFieldID', p_SourceEntityFieldID_3f47202490a8,
    'IsNullable', p_IsNullable_3f47202490a8,
    'SourceObjectName', p_SourceObjectName_3f47202490a8
  ));
    ELSE
      PERFORM "${mjSchema}"."spUpdateQueryField"(p_ID := p_ID_3f47202490a8, p_QueryID := p_QueryID_3f47202490a8, p_Name := p_Name_3f47202490a8, p_Description := p_Description_3f47202490a8, p_Description_Clear := TRUE, p_Sequence := p_Sequence_3f47202490a8, p_SQLBaseType := p_SQLBaseType_3f47202490a8, p_SQLFullType := p_SQLFullType_3f47202490a8, p_SourceEntityID := p_SourceEntityID_3f47202490a8, p_SourceEntityID_Clear := TRUE, p_SourceFieldName := p_SourceFieldName_3f47202490a8, p_SourceFieldName_Clear := TRUE, p_IsComputed := p_IsComputed_3f47202490a8, p_ComputationDescription := p_ComputationDescription_3f47202490a8, p_ComputationDescription_Clear := TRUE, p_IsSummary := p_IsSummary_3f47202490a8, p_SummaryDescription := p_SummaryDescription_3f47202490a8, p_SummaryDescription_Clear := TRUE, p_DetectionMethod := p_DetectionMethod_3f47202490a8, p_AutoDetectConfidenceScore := p_AutoDetectConfidenceScore_3f47202490a8, p_AutoDetectConfidenceScore_Clear := TRUE, p_SourceEntityFieldID := p_SourceEntityFieldID_3f47202490a8, p_SourceEntityFieldID_Clear := TRUE, p_IsNullable := p_IsNullable_3f47202490a8, p_SourceObjectName := p_SourceObjectName_3f47202490a8, p_SourceObjectName_Clear := TRUE);
    END IF;
  END IF;
END $mj$;

-- Save MJ: Query Parameters (core SP call only)
DO $mj$
DECLARE
  p_ID_bcde681a74e8 UUID;
  p_QueryID_bcde681a74e8 UUID;
  p_Name_bcde681a74e8 VARCHAR(255);
  p_Type_bcde681a74e8 VARCHAR(50);
  p_IsRequired_bcde681a74e8 BOOLEAN;
  p_DefaultValue_bcde681a74e8 TEXT;
  p_Description_bcde681a74e8 TEXT;
  p_SampleValue_bcde681a74e8 TEXT;
  p_ValidationFilters_bcde681a74e8 TEXT;
  p_DetectionMethod_bcde681a74e8 VARCHAR(50);
  p_AutoDetectConfidenceScore_bcde681a74e8 NUMERIC(3,2);
  p_IsServerSet_bcde681a74e8 BOOLEAN;
BEGIN
  p_ID_bcde681a74e8 := 'ad97d8d3-4b7b-440d-875e-2a04b4cb7aeb';
  p_QueryID_bcde681a74e8 := '2D37244B-05F6-4B7C-8A33-B3537C2F0851';
  p_Name_bcde681a74e8 := 'FormID';
  p_Type_bcde681a74e8 := 'string';
  p_IsRequired_bcde681a74e8 := TRUE;
  p_DetectionMethod_bcde681a74e8 := 'Parser';
  p_IsServerSet_bcde681a74e8 := FALSE;
  IF NOT EXISTS (SELECT 1 FROM "${mjSchema}"."QueryParameter" WHERE "ID" = p_ID_bcde681a74e8) THEN
    IF EXISTS (
      SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
       WHERE n.nspname = '${mjSchema}' AND p.proname = 'spCreateQueryParameter'
         AND p.pronargs = 1 AND p.proargtypes[0] = 'jsonb'::regtype
    ) THEN
      PERFORM "${mjSchema}"."spCreateQueryParameter"(p_data := jsonb_build_object(
    'ID', p_ID_bcde681a74e8,
    'QueryID', p_QueryID_bcde681a74e8,
    'Name', p_Name_bcde681a74e8,
    'Type', p_Type_bcde681a74e8,
    'IsRequired', p_IsRequired_bcde681a74e8,
    'DefaultValue', p_DefaultValue_bcde681a74e8,
    'Description', p_Description_bcde681a74e8,
    'SampleValue', p_SampleValue_bcde681a74e8,
    'ValidationFilters', p_ValidationFilters_bcde681a74e8,
    'DetectionMethod', p_DetectionMethod_bcde681a74e8,
    'AutoDetectConfidenceScore', p_AutoDetectConfidenceScore_bcde681a74e8,
    'IsServerSet', p_IsServerSet_bcde681a74e8
  ));
    ELSE
      PERFORM "${mjSchema}"."spCreateQueryParameter"(p_ID := p_ID_bcde681a74e8, p_QueryID := p_QueryID_bcde681a74e8, p_Name := p_Name_bcde681a74e8, p_Type := p_Type_bcde681a74e8, p_IsRequired := p_IsRequired_bcde681a74e8, p_DefaultValue := p_DefaultValue_bcde681a74e8, p_DefaultValue_Clear := TRUE, p_Description := p_Description_bcde681a74e8, p_Description_Clear := TRUE, p_SampleValue := p_SampleValue_bcde681a74e8, p_SampleValue_Clear := TRUE, p_ValidationFilters := p_ValidationFilters_bcde681a74e8, p_ValidationFilters_Clear := TRUE, p_DetectionMethod := p_DetectionMethod_bcde681a74e8, p_AutoDetectConfidenceScore := p_AutoDetectConfidenceScore_bcde681a74e8, p_AutoDetectConfidenceScore_Clear := TRUE, p_IsServerSet := p_IsServerSet_bcde681a74e8);
    END IF;
  ELSE
    IF EXISTS (
      SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
       WHERE n.nspname = '${mjSchema}' AND p.proname = 'spUpdateQueryParameter'
         AND p.pronargs = 1 AND p.proargtypes[0] = 'jsonb'::regtype
    ) THEN
      PERFORM "${mjSchema}"."spUpdateQueryParameter"(p_data := jsonb_build_object(
    'ID', p_ID_bcde681a74e8,
    'QueryID', p_QueryID_bcde681a74e8,
    'Name', p_Name_bcde681a74e8,
    'Type', p_Type_bcde681a74e8,
    'IsRequired', p_IsRequired_bcde681a74e8,
    'DefaultValue', p_DefaultValue_bcde681a74e8,
    'Description', p_Description_bcde681a74e8,
    'SampleValue', p_SampleValue_bcde681a74e8,
    'ValidationFilters', p_ValidationFilters_bcde681a74e8,
    'DetectionMethod', p_DetectionMethod_bcde681a74e8,
    'AutoDetectConfidenceScore', p_AutoDetectConfidenceScore_bcde681a74e8,
    'IsServerSet', p_IsServerSet_bcde681a74e8
  ));
    ELSE
      PERFORM "${mjSchema}"."spUpdateQueryParameter"(p_ID := p_ID_bcde681a74e8, p_QueryID := p_QueryID_bcde681a74e8, p_Name := p_Name_bcde681a74e8, p_Type := p_Type_bcde681a74e8, p_IsRequired := p_IsRequired_bcde681a74e8, p_DefaultValue := p_DefaultValue_bcde681a74e8, p_DefaultValue_Clear := TRUE, p_Description := p_Description_bcde681a74e8, p_Description_Clear := TRUE, p_SampleValue := p_SampleValue_bcde681a74e8, p_SampleValue_Clear := TRUE, p_ValidationFilters := p_ValidationFilters_bcde681a74e8, p_ValidationFilters_Clear := TRUE, p_DetectionMethod := p_DetectionMethod_bcde681a74e8, p_AutoDetectConfidenceScore := p_AutoDetectConfidenceScore_bcde681a74e8, p_AutoDetectConfidenceScore_Clear := TRUE, p_IsServerSet := p_IsServerSet_bcde681a74e8);
    END IF;
  END IF;
END $mj$;

-- Save MJ: Query Parameters (core SP call only)
DO $mj$
DECLARE
  p_ID_a409a701b022 UUID;
  p_QueryID_a409a701b022 UUID;
  p_Name_a409a701b022 VARCHAR(255);
  p_Type_a409a701b022 VARCHAR(50);
  p_IsRequired_a409a701b022 BOOLEAN;
  p_DefaultValue_a409a701b022 TEXT;
  p_Description_a409a701b022 TEXT;
  p_SampleValue_a409a701b022 TEXT;
  p_ValidationFilters_a409a701b022 TEXT;
  p_DetectionMethod_a409a701b022 VARCHAR(50);
  p_AutoDetectConfidenceScore_a409a701b022 NUMERIC(3,2);
  p_IsServerSet_a409a701b022 BOOLEAN;
BEGIN
  p_ID_a409a701b022 := 'bd1a4f78-cf41-4ae3-a410-afe84b2db78b';
  p_QueryID_a409a701b022 := '2D37244B-05F6-4B7C-8A33-B3537C2F0851';
  p_Name_a409a701b022 := 'FormVersionID';
  p_Type_a409a701b022 := 'string';
  p_IsRequired_a409a701b022 := FALSE;
  p_DetectionMethod_a409a701b022 := 'Parser';
  p_IsServerSet_a409a701b022 := FALSE;
  IF NOT EXISTS (SELECT 1 FROM "${mjSchema}"."QueryParameter" WHERE "ID" = p_ID_a409a701b022) THEN
    IF EXISTS (
      SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
       WHERE n.nspname = '${mjSchema}' AND p.proname = 'spCreateQueryParameter'
         AND p.pronargs = 1 AND p.proargtypes[0] = 'jsonb'::regtype
    ) THEN
      PERFORM "${mjSchema}"."spCreateQueryParameter"(p_data := jsonb_build_object(
    'ID', p_ID_a409a701b022,
    'QueryID', p_QueryID_a409a701b022,
    'Name', p_Name_a409a701b022,
    'Type', p_Type_a409a701b022,
    'IsRequired', p_IsRequired_a409a701b022,
    'DefaultValue', p_DefaultValue_a409a701b022,
    'Description', p_Description_a409a701b022,
    'SampleValue', p_SampleValue_a409a701b022,
    'ValidationFilters', p_ValidationFilters_a409a701b022,
    'DetectionMethod', p_DetectionMethod_a409a701b022,
    'AutoDetectConfidenceScore', p_AutoDetectConfidenceScore_a409a701b022,
    'IsServerSet', p_IsServerSet_a409a701b022
  ));
    ELSE
      PERFORM "${mjSchema}"."spCreateQueryParameter"(p_ID := p_ID_a409a701b022, p_QueryID := p_QueryID_a409a701b022, p_Name := p_Name_a409a701b022, p_Type := p_Type_a409a701b022, p_IsRequired := p_IsRequired_a409a701b022, p_DefaultValue := p_DefaultValue_a409a701b022, p_DefaultValue_Clear := TRUE, p_Description := p_Description_a409a701b022, p_Description_Clear := TRUE, p_SampleValue := p_SampleValue_a409a701b022, p_SampleValue_Clear := TRUE, p_ValidationFilters := p_ValidationFilters_a409a701b022, p_ValidationFilters_Clear := TRUE, p_DetectionMethod := p_DetectionMethod_a409a701b022, p_AutoDetectConfidenceScore := p_AutoDetectConfidenceScore_a409a701b022, p_AutoDetectConfidenceScore_Clear := TRUE, p_IsServerSet := p_IsServerSet_a409a701b022);
    END IF;
  ELSE
    IF EXISTS (
      SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
       WHERE n.nspname = '${mjSchema}' AND p.proname = 'spUpdateQueryParameter'
         AND p.pronargs = 1 AND p.proargtypes[0] = 'jsonb'::regtype
    ) THEN
      PERFORM "${mjSchema}"."spUpdateQueryParameter"(p_data := jsonb_build_object(
    'ID', p_ID_a409a701b022,
    'QueryID', p_QueryID_a409a701b022,
    'Name', p_Name_a409a701b022,
    'Type', p_Type_a409a701b022,
    'IsRequired', p_IsRequired_a409a701b022,
    'DefaultValue', p_DefaultValue_a409a701b022,
    'Description', p_Description_a409a701b022,
    'SampleValue', p_SampleValue_a409a701b022,
    'ValidationFilters', p_ValidationFilters_a409a701b022,
    'DetectionMethod', p_DetectionMethod_a409a701b022,
    'AutoDetectConfidenceScore', p_AutoDetectConfidenceScore_a409a701b022,
    'IsServerSet', p_IsServerSet_a409a701b022
  ));
    ELSE
      PERFORM "${mjSchema}"."spUpdateQueryParameter"(p_ID := p_ID_a409a701b022, p_QueryID := p_QueryID_a409a701b022, p_Name := p_Name_a409a701b022, p_Type := p_Type_a409a701b022, p_IsRequired := p_IsRequired_a409a701b022, p_DefaultValue := p_DefaultValue_a409a701b022, p_DefaultValue_Clear := TRUE, p_Description := p_Description_a409a701b022, p_Description_Clear := TRUE, p_SampleValue := p_SampleValue_a409a701b022, p_SampleValue_Clear := TRUE, p_ValidationFilters := p_ValidationFilters_a409a701b022, p_ValidationFilters_Clear := TRUE, p_DetectionMethod := p_DetectionMethod_a409a701b022, p_AutoDetectConfidenceScore := p_AutoDetectConfidenceScore_a409a701b022, p_AutoDetectConfidenceScore_Clear := TRUE, p_IsServerSet := p_IsServerSet_a409a701b022);
    END IF;
  END IF;
END $mj$;

-- Save MJ: Query Entities (core SP call only)
DO $mj$
DECLARE
  p_ID_dbf5904ea850 UUID;
  p_QueryID_dbf5904ea850 UUID;
  p_EntityID_dbf5904ea850 UUID;
  p_DetectionMethod_dbf5904ea850 VARCHAR(50);
  p_AutoDetectConfidenceScore_dbf5904ea850 NUMERIC(3,2);
  p_AlternateBaseViewID_dbf5904ea850 UUID;
BEGIN
  p_ID_dbf5904ea850 := 'a905403a-f07f-4be7-90d9-fd5eae7dd4a2';
  p_QueryID_dbf5904ea850 := '2D37244B-05F6-4B7C-8A33-B3537C2F0851';
  p_EntityID_dbf5904ea850 := '63600739-7165-4BDC-B7D7-19A1B1951DFA';
  p_DetectionMethod_dbf5904ea850 := 'Parser';
  p_AutoDetectConfidenceScore_dbf5904ea850 := 1;
  IF NOT EXISTS (SELECT 1 FROM "${mjSchema}"."QueryEntity" WHERE "ID" = p_ID_dbf5904ea850) THEN
    IF EXISTS (
      SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
       WHERE n.nspname = '${mjSchema}' AND p.proname = 'spCreateQueryEntity'
         AND p.pronargs = 1 AND p.proargtypes[0] = 'jsonb'::regtype
    ) THEN
      PERFORM "${mjSchema}"."spCreateQueryEntity"(p_data := jsonb_build_object(
    'ID', p_ID_dbf5904ea850,
    'QueryID', p_QueryID_dbf5904ea850,
    'EntityID', p_EntityID_dbf5904ea850,
    'DetectionMethod', p_DetectionMethod_dbf5904ea850,
    'AutoDetectConfidenceScore', p_AutoDetectConfidenceScore_dbf5904ea850,
    'AlternateBaseViewID', p_AlternateBaseViewID_dbf5904ea850
  ));
    ELSE
      PERFORM "${mjSchema}"."spCreateQueryEntity"(p_ID := p_ID_dbf5904ea850, p_QueryID := p_QueryID_dbf5904ea850, p_EntityID := p_EntityID_dbf5904ea850, p_DetectionMethod := p_DetectionMethod_dbf5904ea850, p_AutoDetectConfidenceScore := p_AutoDetectConfidenceScore_dbf5904ea850, p_AlternateBaseViewID := p_AlternateBaseViewID_dbf5904ea850, p_AlternateBaseViewID_Clear := TRUE);
    END IF;
  ELSE
    IF EXISTS (
      SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
       WHERE n.nspname = '${mjSchema}' AND p.proname = 'spUpdateQueryEntity'
         AND p.pronargs = 1 AND p.proargtypes[0] = 'jsonb'::regtype
    ) THEN
      PERFORM "${mjSchema}"."spUpdateQueryEntity"(p_data := jsonb_build_object(
    'ID', p_ID_dbf5904ea850,
    'QueryID', p_QueryID_dbf5904ea850,
    'EntityID', p_EntityID_dbf5904ea850,
    'DetectionMethod', p_DetectionMethod_dbf5904ea850,
    'AutoDetectConfidenceScore', p_AutoDetectConfidenceScore_dbf5904ea850,
    'AlternateBaseViewID', p_AlternateBaseViewID_dbf5904ea850
  ));
    ELSE
      PERFORM "${mjSchema}"."spUpdateQueryEntity"(p_ID := p_ID_dbf5904ea850, p_QueryID := p_QueryID_dbf5904ea850, p_EntityID := p_EntityID_dbf5904ea850, p_DetectionMethod := p_DetectionMethod_dbf5904ea850, p_AutoDetectConfidenceScore := p_AutoDetectConfidenceScore_dbf5904ea850, p_AlternateBaseViewID := p_AlternateBaseViewID_dbf5904ea850, p_AlternateBaseViewID_Clear := TRUE);
    END IF;
  END IF;
END $mj$;

-- Save MJ: Query Entities (core SP call only)
DO $mj$
DECLARE
  p_ID_ac6d021b1085 UUID;
  p_QueryID_ac6d021b1085 UUID;
  p_EntityID_ac6d021b1085 UUID;
  p_DetectionMethod_ac6d021b1085 VARCHAR(50);
  p_AutoDetectConfidenceScore_ac6d021b1085 NUMERIC(3,2);
  p_AlternateBaseViewID_ac6d021b1085 UUID;
BEGIN
  p_ID_ac6d021b1085 := '301fe019-9dcf-4e75-a81a-4feeb47618a0';
  p_QueryID_ac6d021b1085 := '2D37244B-05F6-4B7C-8A33-B3537C2F0851';
  p_EntityID_ac6d021b1085 := 'D03BCDF5-0B32-4EA8-88E8-F73D70A90810';
  p_DetectionMethod_ac6d021b1085 := 'Parser';
  p_AutoDetectConfidenceScore_ac6d021b1085 := 1;
  IF NOT EXISTS (SELECT 1 FROM "${mjSchema}"."QueryEntity" WHERE "ID" = p_ID_ac6d021b1085) THEN
    IF EXISTS (
      SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
       WHERE n.nspname = '${mjSchema}' AND p.proname = 'spCreateQueryEntity'
         AND p.pronargs = 1 AND p.proargtypes[0] = 'jsonb'::regtype
    ) THEN
      PERFORM "${mjSchema}"."spCreateQueryEntity"(p_data := jsonb_build_object(
    'ID', p_ID_ac6d021b1085,
    'QueryID', p_QueryID_ac6d021b1085,
    'EntityID', p_EntityID_ac6d021b1085,
    'DetectionMethod', p_DetectionMethod_ac6d021b1085,
    'AutoDetectConfidenceScore', p_AutoDetectConfidenceScore_ac6d021b1085,
    'AlternateBaseViewID', p_AlternateBaseViewID_ac6d021b1085
  ));
    ELSE
      PERFORM "${mjSchema}"."spCreateQueryEntity"(p_ID := p_ID_ac6d021b1085, p_QueryID := p_QueryID_ac6d021b1085, p_EntityID := p_EntityID_ac6d021b1085, p_DetectionMethod := p_DetectionMethod_ac6d021b1085, p_AutoDetectConfidenceScore := p_AutoDetectConfidenceScore_ac6d021b1085, p_AlternateBaseViewID := p_AlternateBaseViewID_ac6d021b1085, p_AlternateBaseViewID_Clear := TRUE);
    END IF;
  ELSE
    IF EXISTS (
      SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
       WHERE n.nspname = '${mjSchema}' AND p.proname = 'spUpdateQueryEntity'
         AND p.pronargs = 1 AND p.proargtypes[0] = 'jsonb'::regtype
    ) THEN
      PERFORM "${mjSchema}"."spUpdateQueryEntity"(p_data := jsonb_build_object(
    'ID', p_ID_ac6d021b1085,
    'QueryID', p_QueryID_ac6d021b1085,
    'EntityID', p_EntityID_ac6d021b1085,
    'DetectionMethod', p_DetectionMethod_ac6d021b1085,
    'AutoDetectConfidenceScore', p_AutoDetectConfidenceScore_ac6d021b1085,
    'AlternateBaseViewID', p_AlternateBaseViewID_ac6d021b1085
  ));
    ELSE
      PERFORM "${mjSchema}"."spUpdateQueryEntity"(p_ID := p_ID_ac6d021b1085, p_QueryID := p_QueryID_ac6d021b1085, p_EntityID := p_EntityID_ac6d021b1085, p_DetectionMethod := p_DetectionMethod_ac6d021b1085, p_AutoDetectConfidenceScore := p_AutoDetectConfidenceScore_ac6d021b1085, p_AlternateBaseViewID := p_AlternateBaseViewID_ac6d021b1085, p_AlternateBaseViewID_Clear := TRUE);
    END IF;
  END IF;
END $mj$;

-- Save MJ: Queries (core SP call only)
DO $mj$
DECLARE
  p_ApprovedFingerprint_d181d21344e2 VARCHAR(100);
  p_ID_d181d21344e2 UUID;
BEGIN
  p_ApprovedFingerprint_d181d21344e2 := 'fa95ca1ae48f22a26079b5652faf22d4ff6933f88b04966f4b4d24ce88f37b44';
  p_ID_d181d21344e2 := '2D37244B-05F6-4B7C-8A33-B3537C2F0851';
  IF EXISTS (
    SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
     WHERE n.nspname = '${mjSchema}' AND p.proname = 'spUpdateQuery'
       AND p.pronargs = 1 AND p.proargtypes[0] = 'jsonb'::regtype
  ) THEN
    PERFORM "${mjSchema}"."spUpdateQuery"(p_data := jsonb_build_object(
    'ApprovedFingerprint', p_ApprovedFingerprint_d181d21344e2,
    'ID', p_ID_d181d21344e2
  ));
  ELSE
    PERFORM "${mjSchema}"."spUpdateQuery"(p_ApprovedFingerprint := p_ApprovedFingerprint_d181d21344e2, p_ID := p_ID_d181d21344e2);
  END IF;
END $mj$;

-- Save MJ: Queries (core SP call only)
DO $mj$
DECLARE
  p_ID_4729458b1444 UUID;
  p_Name_4729458b1444 VARCHAR(255);
  p_CategoryID_4729458b1444 UUID;
  p_UserQuestion_4729458b1444 TEXT;
  p_Description_4729458b1444 TEXT;
  p_SQL_4729458b1444 TEXT;
  p_TechnicalDescription_4729458b1444 TEXT;
  p_OriginalSQL_4729458b1444 TEXT;
  p_Feedback_4729458b1444 TEXT;
  p_Status_4729458b1444 VARCHAR(15);
  p_QualityRank_4729458b1444 INTEGER;
  p_ExecutionCostRank_4729458b1444 INTEGER;
  p_UsesTemplate_4729458b1444 BOOLEAN;
  p_AuditQueryRuns_4729458b1444 BOOLEAN;
  p_CacheEnabled_4729458b1444 BOOLEAN;
  p_CacheTTLMinutes_4729458b1444 INTEGER;
  p_CacheMaxSize_4729458b1444 INTEGER;
  p_EmbeddingVector_4729458b1444 TEXT;
  p_EmbeddingModelID_4729458b1444 UUID;
  p_CacheValidationSQL_4729458b1444 TEXT;
  p_SQLDialectID_4729458b1444 UUID;
  p_Reusable_4729458b1444 BOOLEAN;
  p_ExternalDataSourceID_4729458b1444 UUID;
  p_IsMaterialized_4729458b1444 BOOLEAN;
  p_Configuration_4729458b1444 TEXT;
  p_EmbeddingVectorBinary_4729458b1444 BYTEA;
  p_ApprovalComments_4729458b1444 TEXT;
  p_ApprovedByUserID_4729458b1444 UUID;
  p_ApprovedAt_4729458b1444 TIMESTAMPTZ;
  p_ApprovedFingerprint_4729458b1444 VARCHAR(100);
  p_ExtractedSQLHash_4729458b1444 VARCHAR(64);
  p_ExtractionStatus_4729458b1444 VARCHAR(20);
  p_ExtractionMessage_4729458b1444 TEXT;
BEGIN
  p_ID_4729458b1444 := 'A49D124C-056D-422E-B2FD-95131B546E84';
  p_Name_4729458b1444 := 'Forms: Page Funnel Reach';
  p_CategoryID_4729458b1444 := (
    SELECT
      "ID"
    FROM
      "${mjSchema}"."QueryCategory"
    WHERE
      LOWER("Name") = LOWER('Forms')
  );
  p_UserQuestion_4729458b1444 := 'How far through this form do respondents get, page by page?';
  p_Description_4729458b1444 := 'Per page of the form''s published layout, how many responses (any status) answered at least one of its questions, with the page''s question types so pages that ask nothing can be dropped from the funnel.';
  p_SQL_4729458b1444 := '-- Forms: Page Funnel Reach — per page, how many responses answered at least one of its questions
-- (FormReportingEngine, Forms.GetResponseSummary funnel). One row per page of the labelling version.
--
-- The page layout comes from the published SNAPSHOT (FormVersion.DefinitionSnapshot, pages[] and
-- their questions[]), not from the live FormPage/FormQuestion rows, which an author may have edited
-- since. The labelling version is FormVersionID when given, else the form''s one Published version.
--
-- Responses: every STATUS counts, deliberately: drop-off is a fact about the people who abandoned,
-- so excluding partials would measure only the respondents who never dropped off. FormVersionID
-- also narrows the responses to that version; absent, every version''s responses count, mapped onto
-- the labelling version''s pages by QuestionID.
--
-- "Answered" means an answer row exists, as in forms-core-entities-server reporting/funnel.ts buildFunnel(). Pages with
-- no answerable question are returned with their QuestionTypes so the engine can drop them using
-- the contracts'' answerable-type table rather than a second copy of it here.
--
-- OPENJSON gets only a snapshot that already passed ISJSON: the guard is INSIDE the call
-- (CASE ... END yields NULL otherwise, and OPENJSON(NULL) returns no rows), because SQL Server
-- does not promise to filter rows before evaluating a CROSS APPLY, and OPENJSON throws on
-- invalid JSON.
WITH version AS (
    -- ORDER BY rather than resting on the one-Published-version invariant
    -- (UQ_FormVersion_OnePublishedPerForm) alone: TOP 1 without it is arbitrary by definition.
    SELECT TOP 1 v.DefinitionSnapshot
    FROM [__mj_bizappsforms].[vwFormVersions] v
    WHERE v.FormID = {{ FormID | sqlString }}
    {% if FormVersionID %}
      AND v.ID = {{ FormVersionID | sqlString }}
    {% else %}
      AND v.Status = ''Published''
    {% endif %}
    ORDER BY v.VersionNumber DESC
),
pages AS (
    -- Every JSON_VALUE / OPENJSON input below is gated by its element type INSIDE the call
    -- (5 = object), for the same evaluation-order reason as the snapshot guard above: a stray
    -- non-object element yields NULLs and no rows instead of an error.
    SELECT
        JSON_VALUE(CASE WHEN p.[type] = 5 THEN p.[value] END, ''$.id'') AS PageID,
        JSON_VALUE(CASE WHEN p.[type] = 5 THEN p.[value] END, ''$.title'') AS Title,
        TRY_CONVERT(INTEGER, JSON_VALUE(CASE WHEN p.[type] = 5 THEN p.[value] END, ''$.displayOrder'')) AS DisplayOrder,
        CASE WHEN p.[type] = 5 THEN p.[value] END AS PageJSON
    FROM version v
    CROSS APPLY OPENJSON(CASE WHEN ISJSON(v.DefinitionSnapshot) = 1 THEN v.DefinitionSnapshot END, ''$.pages'') p
    WHERE p.[type] = 5
),
page_questions AS (
    SELECT
        pg.PageID,
        TRY_CONVERT(UUID, JSON_VALUE(CASE WHEN q.[type] = 5 THEN q.[value] END, ''$.id'')) AS QuestionID,
        JSON_VALUE(CASE WHEN q.[type] = 5 THEN q.[value] END, ''$.type'') AS QuestionType
    FROM pages pg
    CROSS APPLY OPENJSON(pg.PageJSON, ''$.questions'') q
    WHERE q.[type] = 5
),
scoped AS (
    SELECT r.ID
    FROM [__mj_bizappsforms].[vwFormResponses] r
    WHERE r.FormID = {{ FormID | sqlString }}
    {% if FormVersionID %}
      AND r.FormVersionID = {{ FormVersionID | sqlString }}
    {% endif %}
),
reached AS (
    SELECT pq.PageID, COUNT(DISTINCT a.ResponseID) AS ReachedCount
    FROM page_questions pq
    INNER JOIN [__mj_bizappsforms].[vwFormResponseAnswers] a ON a.QuestionID = pq.QuestionID
    INNER JOIN scoped s ON s.ID = a.ResponseID
    GROUP BY pq.PageID
)
SELECT
    pg.PageID,
    pg.Title,
    pg.DisplayOrder,
    COALESCE(rc.ReachedCount, 0) AS ReachedCount,
    (SELECT STRING_AGG(pq.QuestionType, '','') FROM page_questions pq WHERE pq.PageID = pg.PageID) AS QuestionTypes
FROM pages pg
LEFT JOIN reached rc ON rc.PageID = pg.PageID
ORDER BY pg.DisplayOrder, pg.PageID;
';
  p_TechnicalDescription_4729458b1444 := 'Nunjucks-parameterized. The page layout is read from FormVersion.DefinitionSnapshot (pages[].questions[]) of FormVersionID, or of the form''s highest-numbered Published version when it is absent; FormVersionID also narrows the responses. Every response status counts. Columns: PageID, Title, DisplayOrder, ReachedCount, QuestionTypes (comma-separated snapshot types).';
  p_Status_4729458b1444 := 'Approved';
  p_QualityRank_4729458b1444 := 8;
  p_ExecutionCostRank_4729458b1444 := 3;
  p_UsesTemplate_4729458b1444 := TRUE;
  p_AuditQueryRuns_4729458b1444 := FALSE;
  p_CacheEnabled_4729458b1444 := FALSE;
  p_Reusable_4729458b1444 := FALSE;
  p_IsMaterialized_4729458b1444 := FALSE;
  p_ApprovedByUserID_4729458b1444 := 'ECAFCCEC-6A37-EF11-86D4-000D3A4E707E';
  p_ApprovedAt_4729458b1444 := '2026-11-05T03:12:20.190Z';
  p_ExtractedSQLHash_4729458b1444 := '7737f4b32f889f09a7938251b56945ec9fb925fcba56605abf02da75ceb75c70';
  p_ExtractionStatus_4729458b1444 := 'OK';
  IF NOT EXISTS (SELECT 1 FROM "${mjSchema}"."Query" WHERE "ID" = p_ID_4729458b1444) THEN
    IF EXISTS (
      SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
       WHERE n.nspname = '${mjSchema}' AND p.proname = 'spCreateQuery'
         AND p.pronargs = 1 AND p.proargtypes[0] = 'jsonb'::regtype
    ) THEN
      PERFORM "${mjSchema}"."spCreateQuery"(p_data := jsonb_build_object(
    'ID', p_ID_4729458b1444,
    'Name', p_Name_4729458b1444,
    'CategoryID', p_CategoryID_4729458b1444,
    'UserQuestion', p_UserQuestion_4729458b1444,
    'Description', p_Description_4729458b1444,
    'SQL', p_SQL_4729458b1444,
    'TechnicalDescription', p_TechnicalDescription_4729458b1444,
    'OriginalSQL', p_OriginalSQL_4729458b1444,
    'Feedback', p_Feedback_4729458b1444,
    'Status', p_Status_4729458b1444,
    'QualityRank', p_QualityRank_4729458b1444,
    'ExecutionCostRank', p_ExecutionCostRank_4729458b1444,
    'UsesTemplate', p_UsesTemplate_4729458b1444,
    'AuditQueryRuns', p_AuditQueryRuns_4729458b1444,
    'CacheEnabled', p_CacheEnabled_4729458b1444,
    'CacheTTLMinutes', p_CacheTTLMinutes_4729458b1444,
    'CacheMaxSize', p_CacheMaxSize_4729458b1444,
    'EmbeddingVector', p_EmbeddingVector_4729458b1444,
    'EmbeddingModelID', p_EmbeddingModelID_4729458b1444,
    'CacheValidationSQL', p_CacheValidationSQL_4729458b1444,
    'SQLDialectID', p_SQLDialectID_4729458b1444,
    'Reusable', p_Reusable_4729458b1444,
    'ExternalDataSourceID', p_ExternalDataSourceID_4729458b1444,
    'IsMaterialized', p_IsMaterialized_4729458b1444,
    'Configuration', p_Configuration_4729458b1444,
    'EmbeddingVectorBinary', p_EmbeddingVectorBinary_4729458b1444,
    'ApprovalComments', p_ApprovalComments_4729458b1444,
    'ApprovedByUserID', p_ApprovedByUserID_4729458b1444,
    'ApprovedAt', p_ApprovedAt_4729458b1444,
    'ApprovedFingerprint', p_ApprovedFingerprint_4729458b1444,
    'ExtractedSQLHash', p_ExtractedSQLHash_4729458b1444,
    'ExtractionStatus', p_ExtractionStatus_4729458b1444,
    'ExtractionMessage', p_ExtractionMessage_4729458b1444
  ));
    ELSE
      PERFORM "${mjSchema}"."spCreateQuery"(p_ID := p_ID_4729458b1444, p_Name := p_Name_4729458b1444, p_CategoryID := p_CategoryID_4729458b1444, p_UserQuestion := p_UserQuestion_4729458b1444, p_Description := p_Description_4729458b1444, p_SQL := p_SQL_4729458b1444, p_TechnicalDescription := p_TechnicalDescription_4729458b1444, p_OriginalSQL := p_OriginalSQL_4729458b1444, p_OriginalSQL_Clear := TRUE, p_Feedback := p_Feedback_4729458b1444, p_Feedback_Clear := TRUE, p_Status := p_Status_4729458b1444, p_QualityRank := p_QualityRank_4729458b1444, p_ExecutionCostRank := p_ExecutionCostRank_4729458b1444, p_UsesTemplate := p_UsesTemplate_4729458b1444, p_AuditQueryRuns := p_AuditQueryRuns_4729458b1444, p_CacheEnabled := p_CacheEnabled_4729458b1444, p_CacheTTLMinutes := p_CacheTTLMinutes_4729458b1444, p_CacheTTLMinutes_Clear := TRUE, p_CacheMaxSize := p_CacheMaxSize_4729458b1444, p_CacheMaxSize_Clear := TRUE, p_EmbeddingVector := p_EmbeddingVector_4729458b1444, p_EmbeddingVector_Clear := TRUE, p_EmbeddingModelID := p_EmbeddingModelID_4729458b1444, p_EmbeddingModelID_Clear := TRUE, p_CacheValidationSQL := p_CacheValidationSQL_4729458b1444, p_CacheValidationSQL_Clear := TRUE, p_SQLDialectID := p_SQLDialectID_4729458b1444, p_Reusable := p_Reusable_4729458b1444, p_ExternalDataSourceID := p_ExternalDataSourceID_4729458b1444, p_ExternalDataSourceID_Clear := TRUE, p_IsMaterialized := p_IsMaterialized_4729458b1444, p_Configuration := p_Configuration_4729458b1444, p_Configuration_Clear := TRUE, p_EmbeddingVectorBinary := p_EmbeddingVectorBinary_4729458b1444, p_EmbeddingVectorBinary_Clear := TRUE, p_ApprovalComments := p_ApprovalComments_4729458b1444, p_ApprovalComments_Clear := TRUE, p_ApprovedByUserID := p_ApprovedByUserID_4729458b1444, p_ApprovedAt := p_ApprovedAt_4729458b1444, p_ApprovedFingerprint := p_ApprovedFingerprint_4729458b1444, p_ApprovedFingerprint_Clear := TRUE, p_ExtractedSQLHash := p_ExtractedSQLHash_4729458b1444, p_ExtractionStatus := p_ExtractionStatus_4729458b1444, p_ExtractionMessage := p_ExtractionMessage_4729458b1444, p_ExtractionMessage_Clear := TRUE);
    END IF;
  ELSE
    IF EXISTS (
      SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
       WHERE n.nspname = '${mjSchema}' AND p.proname = 'spUpdateQuery'
         AND p.pronargs = 1 AND p.proargtypes[0] = 'jsonb'::regtype
    ) THEN
      PERFORM "${mjSchema}"."spUpdateQuery"(p_data := jsonb_build_object(
    'ID', p_ID_4729458b1444,
    'Name', p_Name_4729458b1444,
    'CategoryID', p_CategoryID_4729458b1444,
    'UserQuestion', p_UserQuestion_4729458b1444,
    'Description', p_Description_4729458b1444,
    'SQL', p_SQL_4729458b1444,
    'TechnicalDescription', p_TechnicalDescription_4729458b1444,
    'OriginalSQL', p_OriginalSQL_4729458b1444,
    'Feedback', p_Feedback_4729458b1444,
    'Status', p_Status_4729458b1444,
    'QualityRank', p_QualityRank_4729458b1444,
    'ExecutionCostRank', p_ExecutionCostRank_4729458b1444,
    'UsesTemplate', p_UsesTemplate_4729458b1444,
    'AuditQueryRuns', p_AuditQueryRuns_4729458b1444,
    'CacheEnabled', p_CacheEnabled_4729458b1444,
    'CacheTTLMinutes', p_CacheTTLMinutes_4729458b1444,
    'CacheMaxSize', p_CacheMaxSize_4729458b1444,
    'EmbeddingVector', p_EmbeddingVector_4729458b1444,
    'EmbeddingModelID', p_EmbeddingModelID_4729458b1444,
    'CacheValidationSQL', p_CacheValidationSQL_4729458b1444,
    'SQLDialectID', p_SQLDialectID_4729458b1444,
    'Reusable', p_Reusable_4729458b1444,
    'ExternalDataSourceID', p_ExternalDataSourceID_4729458b1444,
    'IsMaterialized', p_IsMaterialized_4729458b1444,
    'Configuration', p_Configuration_4729458b1444,
    'EmbeddingVectorBinary', p_EmbeddingVectorBinary_4729458b1444,
    'ApprovalComments', p_ApprovalComments_4729458b1444,
    'ApprovedByUserID', p_ApprovedByUserID_4729458b1444,
    'ApprovedAt', p_ApprovedAt_4729458b1444,
    'ApprovedFingerprint', p_ApprovedFingerprint_4729458b1444,
    'ExtractedSQLHash', p_ExtractedSQLHash_4729458b1444,
    'ExtractionStatus', p_ExtractionStatus_4729458b1444,
    'ExtractionMessage', p_ExtractionMessage_4729458b1444
  ));
    ELSE
      PERFORM "${mjSchema}"."spUpdateQuery"(p_ID := p_ID_4729458b1444, p_Name := p_Name_4729458b1444, p_CategoryID := p_CategoryID_4729458b1444, p_UserQuestion := p_UserQuestion_4729458b1444, p_Description := p_Description_4729458b1444, p_SQL := p_SQL_4729458b1444, p_TechnicalDescription := p_TechnicalDescription_4729458b1444, p_OriginalSQL := p_OriginalSQL_4729458b1444, p_OriginalSQL_Clear := TRUE, p_Feedback := p_Feedback_4729458b1444, p_Feedback_Clear := TRUE, p_Status := p_Status_4729458b1444, p_QualityRank := p_QualityRank_4729458b1444, p_ExecutionCostRank := p_ExecutionCostRank_4729458b1444, p_UsesTemplate := p_UsesTemplate_4729458b1444, p_AuditQueryRuns := p_AuditQueryRuns_4729458b1444, p_CacheEnabled := p_CacheEnabled_4729458b1444, p_CacheTTLMinutes := p_CacheTTLMinutes_4729458b1444, p_CacheTTLMinutes_Clear := TRUE, p_CacheMaxSize := p_CacheMaxSize_4729458b1444, p_CacheMaxSize_Clear := TRUE, p_EmbeddingVector := p_EmbeddingVector_4729458b1444, p_EmbeddingVector_Clear := TRUE, p_EmbeddingModelID := p_EmbeddingModelID_4729458b1444, p_EmbeddingModelID_Clear := TRUE, p_CacheValidationSQL := p_CacheValidationSQL_4729458b1444, p_CacheValidationSQL_Clear := TRUE, p_SQLDialectID := p_SQLDialectID_4729458b1444, p_Reusable := p_Reusable_4729458b1444, p_ExternalDataSourceID := p_ExternalDataSourceID_4729458b1444, p_ExternalDataSourceID_Clear := TRUE, p_IsMaterialized := p_IsMaterialized_4729458b1444, p_Configuration := p_Configuration_4729458b1444, p_Configuration_Clear := TRUE, p_EmbeddingVectorBinary := p_EmbeddingVectorBinary_4729458b1444, p_EmbeddingVectorBinary_Clear := TRUE, p_ApprovalComments := p_ApprovalComments_4729458b1444, p_ApprovalComments_Clear := TRUE, p_ApprovedByUserID := p_ApprovedByUserID_4729458b1444, p_ApprovedAt := p_ApprovedAt_4729458b1444, p_ApprovedFingerprint := p_ApprovedFingerprint_4729458b1444, p_ApprovedFingerprint_Clear := TRUE, p_ExtractedSQLHash := p_ExtractedSQLHash_4729458b1444, p_ExtractionStatus := p_ExtractionStatus_4729458b1444, p_ExtractionMessage := p_ExtractionMessage_4729458b1444, p_ExtractionMessage_Clear := TRUE);
    END IF;
  END IF;
END $mj$;

-- Save MJ: Query Fields (core SP call only)
DO $mj$
DECLARE
  p_ID_a7c30bb963dc UUID;
  p_QueryID_a7c30bb963dc UUID;
  p_Name_a7c30bb963dc VARCHAR(255);
  p_Description_a7c30bb963dc TEXT;
  p_Sequence_a7c30bb963dc INTEGER;
  p_SQLBaseType_a7c30bb963dc VARCHAR(50);
  p_SQLFullType_a7c30bb963dc VARCHAR(100);
  p_SourceEntityID_a7c30bb963dc UUID;
  p_SourceFieldName_a7c30bb963dc VARCHAR(255);
  p_IsComputed_a7c30bb963dc BOOLEAN;
  p_ComputationDescription_a7c30bb963dc TEXT;
  p_IsSummary_a7c30bb963dc BOOLEAN;
  p_SummaryDescription_a7c30bb963dc TEXT;
  p_DetectionMethod_a7c30bb963dc VARCHAR(50);
  p_AutoDetectConfidenceScore_a7c30bb963dc NUMERIC(3,2);
  p_SourceEntityFieldID_a7c30bb963dc UUID;
  p_IsNullable_a7c30bb963dc BOOLEAN;
  p_SourceObjectName_a7c30bb963dc VARCHAR(500);
BEGIN
  p_ID_a7c30bb963dc := 'b4a36ea3-6c8d-4732-8b3f-622bf45cf471';
  p_QueryID_a7c30bb963dc := 'A49D124C-056D-422E-B2FD-95131B546E84';
  p_Name_a7c30bb963dc := 'PageID';
  p_Sequence_a7c30bb963dc := 1;
  p_SQLBaseType_a7c30bb963dc := 'TEXT';
  p_SQLFullType_a7c30bb963dc := 'VARCHAR(4000)';
  p_IsComputed_a7c30bb963dc := TRUE;
  p_IsSummary_a7c30bb963dc := FALSE;
  p_DetectionMethod_a7c30bb963dc := 'Database';
  p_IsNullable_a7c30bb963dc := TRUE;
  IF NOT EXISTS (SELECT 1 FROM "${mjSchema}"."QueryField" WHERE "ID" = p_ID_a7c30bb963dc) THEN
    IF EXISTS (
      SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
       WHERE n.nspname = '${mjSchema}' AND p.proname = 'spCreateQueryField'
         AND p.pronargs = 1 AND p.proargtypes[0] = 'jsonb'::regtype
    ) THEN
      PERFORM "${mjSchema}"."spCreateQueryField"(p_data := jsonb_build_object(
    'ID', p_ID_a7c30bb963dc,
    'QueryID', p_QueryID_a7c30bb963dc,
    'Name', p_Name_a7c30bb963dc,
    'Description', p_Description_a7c30bb963dc,
    'Sequence', p_Sequence_a7c30bb963dc,
    'SQLBaseType', p_SQLBaseType_a7c30bb963dc,
    'SQLFullType', p_SQLFullType_a7c30bb963dc,
    'SourceEntityID', p_SourceEntityID_a7c30bb963dc,
    'SourceFieldName', p_SourceFieldName_a7c30bb963dc,
    'IsComputed', p_IsComputed_a7c30bb963dc,
    'ComputationDescription', p_ComputationDescription_a7c30bb963dc,
    'IsSummary', p_IsSummary_a7c30bb963dc,
    'SummaryDescription', p_SummaryDescription_a7c30bb963dc,
    'DetectionMethod', p_DetectionMethod_a7c30bb963dc,
    'AutoDetectConfidenceScore', p_AutoDetectConfidenceScore_a7c30bb963dc,
    'SourceEntityFieldID', p_SourceEntityFieldID_a7c30bb963dc,
    'IsNullable', p_IsNullable_a7c30bb963dc,
    'SourceObjectName', p_SourceObjectName_a7c30bb963dc
  ));
    ELSE
      PERFORM "${mjSchema}"."spCreateQueryField"(p_ID := p_ID_a7c30bb963dc, p_QueryID := p_QueryID_a7c30bb963dc, p_Name := p_Name_a7c30bb963dc, p_Description := p_Description_a7c30bb963dc, p_Description_Clear := TRUE, p_Sequence := p_Sequence_a7c30bb963dc, p_SQLBaseType := p_SQLBaseType_a7c30bb963dc, p_SQLFullType := p_SQLFullType_a7c30bb963dc, p_SourceEntityID := p_SourceEntityID_a7c30bb963dc, p_SourceEntityID_Clear := TRUE, p_SourceFieldName := p_SourceFieldName_a7c30bb963dc, p_SourceFieldName_Clear := TRUE, p_IsComputed := p_IsComputed_a7c30bb963dc, p_ComputationDescription := p_ComputationDescription_a7c30bb963dc, p_ComputationDescription_Clear := TRUE, p_IsSummary := p_IsSummary_a7c30bb963dc, p_SummaryDescription := p_SummaryDescription_a7c30bb963dc, p_SummaryDescription_Clear := TRUE, p_DetectionMethod := p_DetectionMethod_a7c30bb963dc, p_AutoDetectConfidenceScore := p_AutoDetectConfidenceScore_a7c30bb963dc, p_AutoDetectConfidenceScore_Clear := TRUE, p_SourceEntityFieldID := p_SourceEntityFieldID_a7c30bb963dc, p_SourceEntityFieldID_Clear := TRUE, p_IsNullable := p_IsNullable_a7c30bb963dc, p_SourceObjectName := p_SourceObjectName_a7c30bb963dc, p_SourceObjectName_Clear := TRUE);
    END IF;
  ELSE
    IF EXISTS (
      SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
       WHERE n.nspname = '${mjSchema}' AND p.proname = 'spUpdateQueryField'
         AND p.pronargs = 1 AND p.proargtypes[0] = 'jsonb'::regtype
    ) THEN
      PERFORM "${mjSchema}"."spUpdateQueryField"(p_data := jsonb_build_object(
    'ID', p_ID_a7c30bb963dc,
    'QueryID', p_QueryID_a7c30bb963dc,
    'Name', p_Name_a7c30bb963dc,
    'Description', p_Description_a7c30bb963dc,
    'Sequence', p_Sequence_a7c30bb963dc,
    'SQLBaseType', p_SQLBaseType_a7c30bb963dc,
    'SQLFullType', p_SQLFullType_a7c30bb963dc,
    'SourceEntityID', p_SourceEntityID_a7c30bb963dc,
    'SourceFieldName', p_SourceFieldName_a7c30bb963dc,
    'IsComputed', p_IsComputed_a7c30bb963dc,
    'ComputationDescription', p_ComputationDescription_a7c30bb963dc,
    'IsSummary', p_IsSummary_a7c30bb963dc,
    'SummaryDescription', p_SummaryDescription_a7c30bb963dc,
    'DetectionMethod', p_DetectionMethod_a7c30bb963dc,
    'AutoDetectConfidenceScore', p_AutoDetectConfidenceScore_a7c30bb963dc,
    'SourceEntityFieldID', p_SourceEntityFieldID_a7c30bb963dc,
    'IsNullable', p_IsNullable_a7c30bb963dc,
    'SourceObjectName', p_SourceObjectName_a7c30bb963dc
  ));
    ELSE
      PERFORM "${mjSchema}"."spUpdateQueryField"(p_ID := p_ID_a7c30bb963dc, p_QueryID := p_QueryID_a7c30bb963dc, p_Name := p_Name_a7c30bb963dc, p_Description := p_Description_a7c30bb963dc, p_Description_Clear := TRUE, p_Sequence := p_Sequence_a7c30bb963dc, p_SQLBaseType := p_SQLBaseType_a7c30bb963dc, p_SQLFullType := p_SQLFullType_a7c30bb963dc, p_SourceEntityID := p_SourceEntityID_a7c30bb963dc, p_SourceEntityID_Clear := TRUE, p_SourceFieldName := p_SourceFieldName_a7c30bb963dc, p_SourceFieldName_Clear := TRUE, p_IsComputed := p_IsComputed_a7c30bb963dc, p_ComputationDescription := p_ComputationDescription_a7c30bb963dc, p_ComputationDescription_Clear := TRUE, p_IsSummary := p_IsSummary_a7c30bb963dc, p_SummaryDescription := p_SummaryDescription_a7c30bb963dc, p_SummaryDescription_Clear := TRUE, p_DetectionMethod := p_DetectionMethod_a7c30bb963dc, p_AutoDetectConfidenceScore := p_AutoDetectConfidenceScore_a7c30bb963dc, p_AutoDetectConfidenceScore_Clear := TRUE, p_SourceEntityFieldID := p_SourceEntityFieldID_a7c30bb963dc, p_SourceEntityFieldID_Clear := TRUE, p_IsNullable := p_IsNullable_a7c30bb963dc, p_SourceObjectName := p_SourceObjectName_a7c30bb963dc, p_SourceObjectName_Clear := TRUE);
    END IF;
  END IF;
END $mj$;

-- Save MJ: Query Fields (core SP call only)
DO $mj$
DECLARE
  p_ID_bedadd8c5fd4 UUID;
  p_QueryID_bedadd8c5fd4 UUID;
  p_Name_bedadd8c5fd4 VARCHAR(255);
  p_Description_bedadd8c5fd4 TEXT;
  p_Sequence_bedadd8c5fd4 INTEGER;
  p_SQLBaseType_bedadd8c5fd4 VARCHAR(50);
  p_SQLFullType_bedadd8c5fd4 VARCHAR(100);
  p_SourceEntityID_bedadd8c5fd4 UUID;
  p_SourceFieldName_bedadd8c5fd4 VARCHAR(255);
  p_IsComputed_bedadd8c5fd4 BOOLEAN;
  p_ComputationDescription_bedadd8c5fd4 TEXT;
  p_IsSummary_bedadd8c5fd4 BOOLEAN;
  p_SummaryDescription_bedadd8c5fd4 TEXT;
  p_DetectionMethod_bedadd8c5fd4 VARCHAR(50);
  p_AutoDetectConfidenceScore_bedadd8c5fd4 NUMERIC(3,2);
  p_SourceEntityFieldID_bedadd8c5fd4 UUID;
  p_IsNullable_bedadd8c5fd4 BOOLEAN;
  p_SourceObjectName_bedadd8c5fd4 VARCHAR(500);
BEGIN
  p_ID_bedadd8c5fd4 := 'f8dc53e9-a1f0-4d43-8a6b-64318520a95e';
  p_QueryID_bedadd8c5fd4 := 'A49D124C-056D-422E-B2FD-95131B546E84';
  p_Name_bedadd8c5fd4 := 'Title';
  p_Sequence_bedadd8c5fd4 := 2;
  p_SQLBaseType_bedadd8c5fd4 := 'TEXT';
  p_SQLFullType_bedadd8c5fd4 := 'VARCHAR(4000)';
  p_IsComputed_bedadd8c5fd4 := TRUE;
  p_IsSummary_bedadd8c5fd4 := FALSE;
  p_DetectionMethod_bedadd8c5fd4 := 'Database';
  p_IsNullable_bedadd8c5fd4 := TRUE;
  IF NOT EXISTS (SELECT 1 FROM "${mjSchema}"."QueryField" WHERE "ID" = p_ID_bedadd8c5fd4) THEN
    IF EXISTS (
      SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
       WHERE n.nspname = '${mjSchema}' AND p.proname = 'spCreateQueryField'
         AND p.pronargs = 1 AND p.proargtypes[0] = 'jsonb'::regtype
    ) THEN
      PERFORM "${mjSchema}"."spCreateQueryField"(p_data := jsonb_build_object(
    'ID', p_ID_bedadd8c5fd4,
    'QueryID', p_QueryID_bedadd8c5fd4,
    'Name', p_Name_bedadd8c5fd4,
    'Description', p_Description_bedadd8c5fd4,
    'Sequence', p_Sequence_bedadd8c5fd4,
    'SQLBaseType', p_SQLBaseType_bedadd8c5fd4,
    'SQLFullType', p_SQLFullType_bedadd8c5fd4,
    'SourceEntityID', p_SourceEntityID_bedadd8c5fd4,
    'SourceFieldName', p_SourceFieldName_bedadd8c5fd4,
    'IsComputed', p_IsComputed_bedadd8c5fd4,
    'ComputationDescription', p_ComputationDescription_bedadd8c5fd4,
    'IsSummary', p_IsSummary_bedadd8c5fd4,
    'SummaryDescription', p_SummaryDescription_bedadd8c5fd4,
    'DetectionMethod', p_DetectionMethod_bedadd8c5fd4,
    'AutoDetectConfidenceScore', p_AutoDetectConfidenceScore_bedadd8c5fd4,
    'SourceEntityFieldID', p_SourceEntityFieldID_bedadd8c5fd4,
    'IsNullable', p_IsNullable_bedadd8c5fd4,
    'SourceObjectName', p_SourceObjectName_bedadd8c5fd4
  ));
    ELSE
      PERFORM "${mjSchema}"."spCreateQueryField"(p_ID := p_ID_bedadd8c5fd4, p_QueryID := p_QueryID_bedadd8c5fd4, p_Name := p_Name_bedadd8c5fd4, p_Description := p_Description_bedadd8c5fd4, p_Description_Clear := TRUE, p_Sequence := p_Sequence_bedadd8c5fd4, p_SQLBaseType := p_SQLBaseType_bedadd8c5fd4, p_SQLFullType := p_SQLFullType_bedadd8c5fd4, p_SourceEntityID := p_SourceEntityID_bedadd8c5fd4, p_SourceEntityID_Clear := TRUE, p_SourceFieldName := p_SourceFieldName_bedadd8c5fd4, p_SourceFieldName_Clear := TRUE, p_IsComputed := p_IsComputed_bedadd8c5fd4, p_ComputationDescription := p_ComputationDescription_bedadd8c5fd4, p_ComputationDescription_Clear := TRUE, p_IsSummary := p_IsSummary_bedadd8c5fd4, p_SummaryDescription := p_SummaryDescription_bedadd8c5fd4, p_SummaryDescription_Clear := TRUE, p_DetectionMethod := p_DetectionMethod_bedadd8c5fd4, p_AutoDetectConfidenceScore := p_AutoDetectConfidenceScore_bedadd8c5fd4, p_AutoDetectConfidenceScore_Clear := TRUE, p_SourceEntityFieldID := p_SourceEntityFieldID_bedadd8c5fd4, p_SourceEntityFieldID_Clear := TRUE, p_IsNullable := p_IsNullable_bedadd8c5fd4, p_SourceObjectName := p_SourceObjectName_bedadd8c5fd4, p_SourceObjectName_Clear := TRUE);
    END IF;
  ELSE
    IF EXISTS (
      SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
       WHERE n.nspname = '${mjSchema}' AND p.proname = 'spUpdateQueryField'
         AND p.pronargs = 1 AND p.proargtypes[0] = 'jsonb'::regtype
    ) THEN
      PERFORM "${mjSchema}"."spUpdateQueryField"(p_data := jsonb_build_object(
    'ID', p_ID_bedadd8c5fd4,
    'QueryID', p_QueryID_bedadd8c5fd4,
    'Name', p_Name_bedadd8c5fd4,
    'Description', p_Description_bedadd8c5fd4,
    'Sequence', p_Sequence_bedadd8c5fd4,
    'SQLBaseType', p_SQLBaseType_bedadd8c5fd4,
    'SQLFullType', p_SQLFullType_bedadd8c5fd4,
    'SourceEntityID', p_SourceEntityID_bedadd8c5fd4,
    'SourceFieldName', p_SourceFieldName_bedadd8c5fd4,
    'IsComputed', p_IsComputed_bedadd8c5fd4,
    'ComputationDescription', p_ComputationDescription_bedadd8c5fd4,
    'IsSummary', p_IsSummary_bedadd8c5fd4,
    'SummaryDescription', p_SummaryDescription_bedadd8c5fd4,
    'DetectionMethod', p_DetectionMethod_bedadd8c5fd4,
    'AutoDetectConfidenceScore', p_AutoDetectConfidenceScore_bedadd8c5fd4,
    'SourceEntityFieldID', p_SourceEntityFieldID_bedadd8c5fd4,
    'IsNullable', p_IsNullable_bedadd8c5fd4,
    'SourceObjectName', p_SourceObjectName_bedadd8c5fd4
  ));
    ELSE
      PERFORM "${mjSchema}"."spUpdateQueryField"(p_ID := p_ID_bedadd8c5fd4, p_QueryID := p_QueryID_bedadd8c5fd4, p_Name := p_Name_bedadd8c5fd4, p_Description := p_Description_bedadd8c5fd4, p_Description_Clear := TRUE, p_Sequence := p_Sequence_bedadd8c5fd4, p_SQLBaseType := p_SQLBaseType_bedadd8c5fd4, p_SQLFullType := p_SQLFullType_bedadd8c5fd4, p_SourceEntityID := p_SourceEntityID_bedadd8c5fd4, p_SourceEntityID_Clear := TRUE, p_SourceFieldName := p_SourceFieldName_bedadd8c5fd4, p_SourceFieldName_Clear := TRUE, p_IsComputed := p_IsComputed_bedadd8c5fd4, p_ComputationDescription := p_ComputationDescription_bedadd8c5fd4, p_ComputationDescription_Clear := TRUE, p_IsSummary := p_IsSummary_bedadd8c5fd4, p_SummaryDescription := p_SummaryDescription_bedadd8c5fd4, p_SummaryDescription_Clear := TRUE, p_DetectionMethod := p_DetectionMethod_bedadd8c5fd4, p_AutoDetectConfidenceScore := p_AutoDetectConfidenceScore_bedadd8c5fd4, p_AutoDetectConfidenceScore_Clear := TRUE, p_SourceEntityFieldID := p_SourceEntityFieldID_bedadd8c5fd4, p_SourceEntityFieldID_Clear := TRUE, p_IsNullable := p_IsNullable_bedadd8c5fd4, p_SourceObjectName := p_SourceObjectName_bedadd8c5fd4, p_SourceObjectName_Clear := TRUE);
    END IF;
  END IF;
END $mj$;

-- Save MJ: Query Fields (core SP call only)
DO $mj$
DECLARE
  p_ID_06a9778f2603 UUID;
  p_QueryID_06a9778f2603 UUID;
  p_Name_06a9778f2603 VARCHAR(255);
  p_Description_06a9778f2603 TEXT;
  p_Sequence_06a9778f2603 INTEGER;
  p_SQLBaseType_06a9778f2603 VARCHAR(50);
  p_SQLFullType_06a9778f2603 VARCHAR(100);
  p_SourceEntityID_06a9778f2603 UUID;
  p_SourceFieldName_06a9778f2603 VARCHAR(255);
  p_IsComputed_06a9778f2603 BOOLEAN;
  p_ComputationDescription_06a9778f2603 TEXT;
  p_IsSummary_06a9778f2603 BOOLEAN;
  p_SummaryDescription_06a9778f2603 TEXT;
  p_DetectionMethod_06a9778f2603 VARCHAR(50);
  p_AutoDetectConfidenceScore_06a9778f2603 NUMERIC(3,2);
  p_SourceEntityFieldID_06a9778f2603 UUID;
  p_IsNullable_06a9778f2603 BOOLEAN;
  p_SourceObjectName_06a9778f2603 VARCHAR(500);
BEGIN
  p_ID_06a9778f2603 := '643d7c3e-538e-4e12-930d-c85c4fa35233';
  p_QueryID_06a9778f2603 := 'A49D124C-056D-422E-B2FD-95131B546E84';
  p_Name_06a9778f2603 := 'DisplayOrder';
  p_Sequence_06a9778f2603 := 3;
  p_SQLBaseType_06a9778f2603 := 'INTEGER';
  p_SQLFullType_06a9778f2603 := 'INTEGER';
  p_IsComputed_06a9778f2603 := TRUE;
  p_IsSummary_06a9778f2603 := FALSE;
  p_DetectionMethod_06a9778f2603 := 'Database';
  p_IsNullable_06a9778f2603 := TRUE;
  IF NOT EXISTS (SELECT 1 FROM "${mjSchema}"."QueryField" WHERE "ID" = p_ID_06a9778f2603) THEN
    IF EXISTS (
      SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
       WHERE n.nspname = '${mjSchema}' AND p.proname = 'spCreateQueryField'
         AND p.pronargs = 1 AND p.proargtypes[0] = 'jsonb'::regtype
    ) THEN
      PERFORM "${mjSchema}"."spCreateQueryField"(p_data := jsonb_build_object(
    'ID', p_ID_06a9778f2603,
    'QueryID', p_QueryID_06a9778f2603,
    'Name', p_Name_06a9778f2603,
    'Description', p_Description_06a9778f2603,
    'Sequence', p_Sequence_06a9778f2603,
    'SQLBaseType', p_SQLBaseType_06a9778f2603,
    'SQLFullType', p_SQLFullType_06a9778f2603,
    'SourceEntityID', p_SourceEntityID_06a9778f2603,
    'SourceFieldName', p_SourceFieldName_06a9778f2603,
    'IsComputed', p_IsComputed_06a9778f2603,
    'ComputationDescription', p_ComputationDescription_06a9778f2603,
    'IsSummary', p_IsSummary_06a9778f2603,
    'SummaryDescription', p_SummaryDescription_06a9778f2603,
    'DetectionMethod', p_DetectionMethod_06a9778f2603,
    'AutoDetectConfidenceScore', p_AutoDetectConfidenceScore_06a9778f2603,
    'SourceEntityFieldID', p_SourceEntityFieldID_06a9778f2603,
    'IsNullable', p_IsNullable_06a9778f2603,
    'SourceObjectName', p_SourceObjectName_06a9778f2603
  ));
    ELSE
      PERFORM "${mjSchema}"."spCreateQueryField"(p_ID := p_ID_06a9778f2603, p_QueryID := p_QueryID_06a9778f2603, p_Name := p_Name_06a9778f2603, p_Description := p_Description_06a9778f2603, p_Description_Clear := TRUE, p_Sequence := p_Sequence_06a9778f2603, p_SQLBaseType := p_SQLBaseType_06a9778f2603, p_SQLFullType := p_SQLFullType_06a9778f2603, p_SourceEntityID := p_SourceEntityID_06a9778f2603, p_SourceEntityID_Clear := TRUE, p_SourceFieldName := p_SourceFieldName_06a9778f2603, p_SourceFieldName_Clear := TRUE, p_IsComputed := p_IsComputed_06a9778f2603, p_ComputationDescription := p_ComputationDescription_06a9778f2603, p_ComputationDescription_Clear := TRUE, p_IsSummary := p_IsSummary_06a9778f2603, p_SummaryDescription := p_SummaryDescription_06a9778f2603, p_SummaryDescription_Clear := TRUE, p_DetectionMethod := p_DetectionMethod_06a9778f2603, p_AutoDetectConfidenceScore := p_AutoDetectConfidenceScore_06a9778f2603, p_AutoDetectConfidenceScore_Clear := TRUE, p_SourceEntityFieldID := p_SourceEntityFieldID_06a9778f2603, p_SourceEntityFieldID_Clear := TRUE, p_IsNullable := p_IsNullable_06a9778f2603, p_SourceObjectName := p_SourceObjectName_06a9778f2603, p_SourceObjectName_Clear := TRUE);
    END IF;
  ELSE
    IF EXISTS (
      SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
       WHERE n.nspname = '${mjSchema}' AND p.proname = 'spUpdateQueryField'
         AND p.pronargs = 1 AND p.proargtypes[0] = 'jsonb'::regtype
    ) THEN
      PERFORM "${mjSchema}"."spUpdateQueryField"(p_data := jsonb_build_object(
    'ID', p_ID_06a9778f2603,
    'QueryID', p_QueryID_06a9778f2603,
    'Name', p_Name_06a9778f2603,
    'Description', p_Description_06a9778f2603,
    'Sequence', p_Sequence_06a9778f2603,
    'SQLBaseType', p_SQLBaseType_06a9778f2603,
    'SQLFullType', p_SQLFullType_06a9778f2603,
    'SourceEntityID', p_SourceEntityID_06a9778f2603,
    'SourceFieldName', p_SourceFieldName_06a9778f2603,
    'IsComputed', p_IsComputed_06a9778f2603,
    'ComputationDescription', p_ComputationDescription_06a9778f2603,
    'IsSummary', p_IsSummary_06a9778f2603,
    'SummaryDescription', p_SummaryDescription_06a9778f2603,
    'DetectionMethod', p_DetectionMethod_06a9778f2603,
    'AutoDetectConfidenceScore', p_AutoDetectConfidenceScore_06a9778f2603,
    'SourceEntityFieldID', p_SourceEntityFieldID_06a9778f2603,
    'IsNullable', p_IsNullable_06a9778f2603,
    'SourceObjectName', p_SourceObjectName_06a9778f2603
  ));
    ELSE
      PERFORM "${mjSchema}"."spUpdateQueryField"(p_ID := p_ID_06a9778f2603, p_QueryID := p_QueryID_06a9778f2603, p_Name := p_Name_06a9778f2603, p_Description := p_Description_06a9778f2603, p_Description_Clear := TRUE, p_Sequence := p_Sequence_06a9778f2603, p_SQLBaseType := p_SQLBaseType_06a9778f2603, p_SQLFullType := p_SQLFullType_06a9778f2603, p_SourceEntityID := p_SourceEntityID_06a9778f2603, p_SourceEntityID_Clear := TRUE, p_SourceFieldName := p_SourceFieldName_06a9778f2603, p_SourceFieldName_Clear := TRUE, p_IsComputed := p_IsComputed_06a9778f2603, p_ComputationDescription := p_ComputationDescription_06a9778f2603, p_ComputationDescription_Clear := TRUE, p_IsSummary := p_IsSummary_06a9778f2603, p_SummaryDescription := p_SummaryDescription_06a9778f2603, p_SummaryDescription_Clear := TRUE, p_DetectionMethod := p_DetectionMethod_06a9778f2603, p_AutoDetectConfidenceScore := p_AutoDetectConfidenceScore_06a9778f2603, p_AutoDetectConfidenceScore_Clear := TRUE, p_SourceEntityFieldID := p_SourceEntityFieldID_06a9778f2603, p_SourceEntityFieldID_Clear := TRUE, p_IsNullable := p_IsNullable_06a9778f2603, p_SourceObjectName := p_SourceObjectName_06a9778f2603, p_SourceObjectName_Clear := TRUE);
    END IF;
  END IF;
END $mj$;

-- Save MJ: Query Fields (core SP call only)
DO $mj$
DECLARE
  p_ID_77cba32875c9 UUID;
  p_QueryID_77cba32875c9 UUID;
  p_Name_77cba32875c9 VARCHAR(255);
  p_Description_77cba32875c9 TEXT;
  p_Sequence_77cba32875c9 INTEGER;
  p_SQLBaseType_77cba32875c9 VARCHAR(50);
  p_SQLFullType_77cba32875c9 VARCHAR(100);
  p_SourceEntityID_77cba32875c9 UUID;
  p_SourceFieldName_77cba32875c9 VARCHAR(255);
  p_IsComputed_77cba32875c9 BOOLEAN;
  p_ComputationDescription_77cba32875c9 TEXT;
  p_IsSummary_77cba32875c9 BOOLEAN;
  p_SummaryDescription_77cba32875c9 TEXT;
  p_DetectionMethod_77cba32875c9 VARCHAR(50);
  p_AutoDetectConfidenceScore_77cba32875c9 NUMERIC(3,2);
  p_SourceEntityFieldID_77cba32875c9 UUID;
  p_IsNullable_77cba32875c9 BOOLEAN;
  p_SourceObjectName_77cba32875c9 VARCHAR(500);
BEGIN
  p_ID_77cba32875c9 := 'd19342fe-45f8-44c0-aaeb-5510f96c44f2';
  p_QueryID_77cba32875c9 := 'A49D124C-056D-422E-B2FD-95131B546E84';
  p_Name_77cba32875c9 := 'ReachedCount';
  p_Sequence_77cba32875c9 := 4;
  p_SQLBaseType_77cba32875c9 := 'INTEGER';
  p_SQLFullType_77cba32875c9 := 'INTEGER';
  p_IsComputed_77cba32875c9 := TRUE;
  p_IsSummary_77cba32875c9 := FALSE;
  p_DetectionMethod_77cba32875c9 := 'Database';
  p_IsNullable_77cba32875c9 := FALSE;
  IF NOT EXISTS (SELECT 1 FROM "${mjSchema}"."QueryField" WHERE "ID" = p_ID_77cba32875c9) THEN
    IF EXISTS (
      SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
       WHERE n.nspname = '${mjSchema}' AND p.proname = 'spCreateQueryField'
         AND p.pronargs = 1 AND p.proargtypes[0] = 'jsonb'::regtype
    ) THEN
      PERFORM "${mjSchema}"."spCreateQueryField"(p_data := jsonb_build_object(
    'ID', p_ID_77cba32875c9,
    'QueryID', p_QueryID_77cba32875c9,
    'Name', p_Name_77cba32875c9,
    'Description', p_Description_77cba32875c9,
    'Sequence', p_Sequence_77cba32875c9,
    'SQLBaseType', p_SQLBaseType_77cba32875c9,
    'SQLFullType', p_SQLFullType_77cba32875c9,
    'SourceEntityID', p_SourceEntityID_77cba32875c9,
    'SourceFieldName', p_SourceFieldName_77cba32875c9,
    'IsComputed', p_IsComputed_77cba32875c9,
    'ComputationDescription', p_ComputationDescription_77cba32875c9,
    'IsSummary', p_IsSummary_77cba32875c9,
    'SummaryDescription', p_SummaryDescription_77cba32875c9,
    'DetectionMethod', p_DetectionMethod_77cba32875c9,
    'AutoDetectConfidenceScore', p_AutoDetectConfidenceScore_77cba32875c9,
    'SourceEntityFieldID', p_SourceEntityFieldID_77cba32875c9,
    'IsNullable', p_IsNullable_77cba32875c9,
    'SourceObjectName', p_SourceObjectName_77cba32875c9
  ));
    ELSE
      PERFORM "${mjSchema}"."spCreateQueryField"(p_ID := p_ID_77cba32875c9, p_QueryID := p_QueryID_77cba32875c9, p_Name := p_Name_77cba32875c9, p_Description := p_Description_77cba32875c9, p_Description_Clear := TRUE, p_Sequence := p_Sequence_77cba32875c9, p_SQLBaseType := p_SQLBaseType_77cba32875c9, p_SQLFullType := p_SQLFullType_77cba32875c9, p_SourceEntityID := p_SourceEntityID_77cba32875c9, p_SourceEntityID_Clear := TRUE, p_SourceFieldName := p_SourceFieldName_77cba32875c9, p_SourceFieldName_Clear := TRUE, p_IsComputed := p_IsComputed_77cba32875c9, p_ComputationDescription := p_ComputationDescription_77cba32875c9, p_ComputationDescription_Clear := TRUE, p_IsSummary := p_IsSummary_77cba32875c9, p_SummaryDescription := p_SummaryDescription_77cba32875c9, p_SummaryDescription_Clear := TRUE, p_DetectionMethod := p_DetectionMethod_77cba32875c9, p_AutoDetectConfidenceScore := p_AutoDetectConfidenceScore_77cba32875c9, p_AutoDetectConfidenceScore_Clear := TRUE, p_SourceEntityFieldID := p_SourceEntityFieldID_77cba32875c9, p_SourceEntityFieldID_Clear := TRUE, p_IsNullable := p_IsNullable_77cba32875c9, p_SourceObjectName := p_SourceObjectName_77cba32875c9, p_SourceObjectName_Clear := TRUE);
    END IF;
  ELSE
    IF EXISTS (
      SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
       WHERE n.nspname = '${mjSchema}' AND p.proname = 'spUpdateQueryField'
         AND p.pronargs = 1 AND p.proargtypes[0] = 'jsonb'::regtype
    ) THEN
      PERFORM "${mjSchema}"."spUpdateQueryField"(p_data := jsonb_build_object(
    'ID', p_ID_77cba32875c9,
    'QueryID', p_QueryID_77cba32875c9,
    'Name', p_Name_77cba32875c9,
    'Description', p_Description_77cba32875c9,
    'Sequence', p_Sequence_77cba32875c9,
    'SQLBaseType', p_SQLBaseType_77cba32875c9,
    'SQLFullType', p_SQLFullType_77cba32875c9,
    'SourceEntityID', p_SourceEntityID_77cba32875c9,
    'SourceFieldName', p_SourceFieldName_77cba32875c9,
    'IsComputed', p_IsComputed_77cba32875c9,
    'ComputationDescription', p_ComputationDescription_77cba32875c9,
    'IsSummary', p_IsSummary_77cba32875c9,
    'SummaryDescription', p_SummaryDescription_77cba32875c9,
    'DetectionMethod', p_DetectionMethod_77cba32875c9,
    'AutoDetectConfidenceScore', p_AutoDetectConfidenceScore_77cba32875c9,
    'SourceEntityFieldID', p_SourceEntityFieldID_77cba32875c9,
    'IsNullable', p_IsNullable_77cba32875c9,
    'SourceObjectName', p_SourceObjectName_77cba32875c9
  ));
    ELSE
      PERFORM "${mjSchema}"."spUpdateQueryField"(p_ID := p_ID_77cba32875c9, p_QueryID := p_QueryID_77cba32875c9, p_Name := p_Name_77cba32875c9, p_Description := p_Description_77cba32875c9, p_Description_Clear := TRUE, p_Sequence := p_Sequence_77cba32875c9, p_SQLBaseType := p_SQLBaseType_77cba32875c9, p_SQLFullType := p_SQLFullType_77cba32875c9, p_SourceEntityID := p_SourceEntityID_77cba32875c9, p_SourceEntityID_Clear := TRUE, p_SourceFieldName := p_SourceFieldName_77cba32875c9, p_SourceFieldName_Clear := TRUE, p_IsComputed := p_IsComputed_77cba32875c9, p_ComputationDescription := p_ComputationDescription_77cba32875c9, p_ComputationDescription_Clear := TRUE, p_IsSummary := p_IsSummary_77cba32875c9, p_SummaryDescription := p_SummaryDescription_77cba32875c9, p_SummaryDescription_Clear := TRUE, p_DetectionMethod := p_DetectionMethod_77cba32875c9, p_AutoDetectConfidenceScore := p_AutoDetectConfidenceScore_77cba32875c9, p_AutoDetectConfidenceScore_Clear := TRUE, p_SourceEntityFieldID := p_SourceEntityFieldID_77cba32875c9, p_SourceEntityFieldID_Clear := TRUE, p_IsNullable := p_IsNullable_77cba32875c9, p_SourceObjectName := p_SourceObjectName_77cba32875c9, p_SourceObjectName_Clear := TRUE);
    END IF;
  END IF;
END $mj$;

-- Save MJ: Query Fields (core SP call only)
DO $mj$
DECLARE
  p_ID_4c4885454343 UUID;
  p_QueryID_4c4885454343 UUID;
  p_Name_4c4885454343 VARCHAR(255);
  p_Description_4c4885454343 TEXT;
  p_Sequence_4c4885454343 INTEGER;
  p_SQLBaseType_4c4885454343 VARCHAR(50);
  p_SQLFullType_4c4885454343 VARCHAR(100);
  p_SourceEntityID_4c4885454343 UUID;
  p_SourceFieldName_4c4885454343 VARCHAR(255);
  p_IsComputed_4c4885454343 BOOLEAN;
  p_ComputationDescription_4c4885454343 TEXT;
  p_IsSummary_4c4885454343 BOOLEAN;
  p_SummaryDescription_4c4885454343 TEXT;
  p_DetectionMethod_4c4885454343 VARCHAR(50);
  p_AutoDetectConfidenceScore_4c4885454343 NUMERIC(3,2);
  p_SourceEntityFieldID_4c4885454343 UUID;
  p_IsNullable_4c4885454343 BOOLEAN;
  p_SourceObjectName_4c4885454343 VARCHAR(500);
BEGIN
  p_ID_4c4885454343 := 'e7a70ec4-8edf-44d7-bc76-082d2749dfe2';
  p_QueryID_4c4885454343 := 'A49D124C-056D-422E-B2FD-95131B546E84';
  p_Name_4c4885454343 := 'QuestionTypes';
  p_Sequence_4c4885454343 := 5;
  p_SQLBaseType_4c4885454343 := 'TEXT';
  p_SQLFullType_4c4885454343 := 'VARCHAR(4000)';
  p_IsComputed_4c4885454343 := TRUE;
  p_IsSummary_4c4885454343 := FALSE;
  p_DetectionMethod_4c4885454343 := 'Database';
  p_IsNullable_4c4885454343 := TRUE;
  IF NOT EXISTS (SELECT 1 FROM "${mjSchema}"."QueryField" WHERE "ID" = p_ID_4c4885454343) THEN
    IF EXISTS (
      SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
       WHERE n.nspname = '${mjSchema}' AND p.proname = 'spCreateQueryField'
         AND p.pronargs = 1 AND p.proargtypes[0] = 'jsonb'::regtype
    ) THEN
      PERFORM "${mjSchema}"."spCreateQueryField"(p_data := jsonb_build_object(
    'ID', p_ID_4c4885454343,
    'QueryID', p_QueryID_4c4885454343,
    'Name', p_Name_4c4885454343,
    'Description', p_Description_4c4885454343,
    'Sequence', p_Sequence_4c4885454343,
    'SQLBaseType', p_SQLBaseType_4c4885454343,
    'SQLFullType', p_SQLFullType_4c4885454343,
    'SourceEntityID', p_SourceEntityID_4c4885454343,
    'SourceFieldName', p_SourceFieldName_4c4885454343,
    'IsComputed', p_IsComputed_4c4885454343,
    'ComputationDescription', p_ComputationDescription_4c4885454343,
    'IsSummary', p_IsSummary_4c4885454343,
    'SummaryDescription', p_SummaryDescription_4c4885454343,
    'DetectionMethod', p_DetectionMethod_4c4885454343,
    'AutoDetectConfidenceScore', p_AutoDetectConfidenceScore_4c4885454343,
    'SourceEntityFieldID', p_SourceEntityFieldID_4c4885454343,
    'IsNullable', p_IsNullable_4c4885454343,
    'SourceObjectName', p_SourceObjectName_4c4885454343
  ));
    ELSE
      PERFORM "${mjSchema}"."spCreateQueryField"(p_ID := p_ID_4c4885454343, p_QueryID := p_QueryID_4c4885454343, p_Name := p_Name_4c4885454343, p_Description := p_Description_4c4885454343, p_Description_Clear := TRUE, p_Sequence := p_Sequence_4c4885454343, p_SQLBaseType := p_SQLBaseType_4c4885454343, p_SQLFullType := p_SQLFullType_4c4885454343, p_SourceEntityID := p_SourceEntityID_4c4885454343, p_SourceEntityID_Clear := TRUE, p_SourceFieldName := p_SourceFieldName_4c4885454343, p_SourceFieldName_Clear := TRUE, p_IsComputed := p_IsComputed_4c4885454343, p_ComputationDescription := p_ComputationDescription_4c4885454343, p_ComputationDescription_Clear := TRUE, p_IsSummary := p_IsSummary_4c4885454343, p_SummaryDescription := p_SummaryDescription_4c4885454343, p_SummaryDescription_Clear := TRUE, p_DetectionMethod := p_DetectionMethod_4c4885454343, p_AutoDetectConfidenceScore := p_AutoDetectConfidenceScore_4c4885454343, p_AutoDetectConfidenceScore_Clear := TRUE, p_SourceEntityFieldID := p_SourceEntityFieldID_4c4885454343, p_SourceEntityFieldID_Clear := TRUE, p_IsNullable := p_IsNullable_4c4885454343, p_SourceObjectName := p_SourceObjectName_4c4885454343, p_SourceObjectName_Clear := TRUE);
    END IF;
  ELSE
    IF EXISTS (
      SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
       WHERE n.nspname = '${mjSchema}' AND p.proname = 'spUpdateQueryField'
         AND p.pronargs = 1 AND p.proargtypes[0] = 'jsonb'::regtype
    ) THEN
      PERFORM "${mjSchema}"."spUpdateQueryField"(p_data := jsonb_build_object(
    'ID', p_ID_4c4885454343,
    'QueryID', p_QueryID_4c4885454343,
    'Name', p_Name_4c4885454343,
    'Description', p_Description_4c4885454343,
    'Sequence', p_Sequence_4c4885454343,
    'SQLBaseType', p_SQLBaseType_4c4885454343,
    'SQLFullType', p_SQLFullType_4c4885454343,
    'SourceEntityID', p_SourceEntityID_4c4885454343,
    'SourceFieldName', p_SourceFieldName_4c4885454343,
    'IsComputed', p_IsComputed_4c4885454343,
    'ComputationDescription', p_ComputationDescription_4c4885454343,
    'IsSummary', p_IsSummary_4c4885454343,
    'SummaryDescription', p_SummaryDescription_4c4885454343,
    'DetectionMethod', p_DetectionMethod_4c4885454343,
    'AutoDetectConfidenceScore', p_AutoDetectConfidenceScore_4c4885454343,
    'SourceEntityFieldID', p_SourceEntityFieldID_4c4885454343,
    'IsNullable', p_IsNullable_4c4885454343,
    'SourceObjectName', p_SourceObjectName_4c4885454343
  ));
    ELSE
      PERFORM "${mjSchema}"."spUpdateQueryField"(p_ID := p_ID_4c4885454343, p_QueryID := p_QueryID_4c4885454343, p_Name := p_Name_4c4885454343, p_Description := p_Description_4c4885454343, p_Description_Clear := TRUE, p_Sequence := p_Sequence_4c4885454343, p_SQLBaseType := p_SQLBaseType_4c4885454343, p_SQLFullType := p_SQLFullType_4c4885454343, p_SourceEntityID := p_SourceEntityID_4c4885454343, p_SourceEntityID_Clear := TRUE, p_SourceFieldName := p_SourceFieldName_4c4885454343, p_SourceFieldName_Clear := TRUE, p_IsComputed := p_IsComputed_4c4885454343, p_ComputationDescription := p_ComputationDescription_4c4885454343, p_ComputationDescription_Clear := TRUE, p_IsSummary := p_IsSummary_4c4885454343, p_SummaryDescription := p_SummaryDescription_4c4885454343, p_SummaryDescription_Clear := TRUE, p_DetectionMethod := p_DetectionMethod_4c4885454343, p_AutoDetectConfidenceScore := p_AutoDetectConfidenceScore_4c4885454343, p_AutoDetectConfidenceScore_Clear := TRUE, p_SourceEntityFieldID := p_SourceEntityFieldID_4c4885454343, p_SourceEntityFieldID_Clear := TRUE, p_IsNullable := p_IsNullable_4c4885454343, p_SourceObjectName := p_SourceObjectName_4c4885454343, p_SourceObjectName_Clear := TRUE);
    END IF;
  END IF;
END $mj$;

-- Save MJ: Query Parameters (core SP call only)
DO $mj$
DECLARE
  p_ID_2e112cec9cb1 UUID;
  p_QueryID_2e112cec9cb1 UUID;
  p_Name_2e112cec9cb1 VARCHAR(255);
  p_Type_2e112cec9cb1 VARCHAR(50);
  p_IsRequired_2e112cec9cb1 BOOLEAN;
  p_DefaultValue_2e112cec9cb1 TEXT;
  p_Description_2e112cec9cb1 TEXT;
  p_SampleValue_2e112cec9cb1 TEXT;
  p_ValidationFilters_2e112cec9cb1 TEXT;
  p_DetectionMethod_2e112cec9cb1 VARCHAR(50);
  p_AutoDetectConfidenceScore_2e112cec9cb1 NUMERIC(3,2);
  p_IsServerSet_2e112cec9cb1 BOOLEAN;
BEGIN
  p_ID_2e112cec9cb1 := 'e5fa99a8-6733-4ce4-9e1f-1fa2ebb61f36';
  p_QueryID_2e112cec9cb1 := 'A49D124C-056D-422E-B2FD-95131B546E84';
  p_Name_2e112cec9cb1 := 'FormID';
  p_Type_2e112cec9cb1 := 'string';
  p_IsRequired_2e112cec9cb1 := TRUE;
  p_DetectionMethod_2e112cec9cb1 := 'Parser';
  p_IsServerSet_2e112cec9cb1 := FALSE;
  IF NOT EXISTS (SELECT 1 FROM "${mjSchema}"."QueryParameter" WHERE "ID" = p_ID_2e112cec9cb1) THEN
    IF EXISTS (
      SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
       WHERE n.nspname = '${mjSchema}' AND p.proname = 'spCreateQueryParameter'
         AND p.pronargs = 1 AND p.proargtypes[0] = 'jsonb'::regtype
    ) THEN
      PERFORM "${mjSchema}"."spCreateQueryParameter"(p_data := jsonb_build_object(
    'ID', p_ID_2e112cec9cb1,
    'QueryID', p_QueryID_2e112cec9cb1,
    'Name', p_Name_2e112cec9cb1,
    'Type', p_Type_2e112cec9cb1,
    'IsRequired', p_IsRequired_2e112cec9cb1,
    'DefaultValue', p_DefaultValue_2e112cec9cb1,
    'Description', p_Description_2e112cec9cb1,
    'SampleValue', p_SampleValue_2e112cec9cb1,
    'ValidationFilters', p_ValidationFilters_2e112cec9cb1,
    'DetectionMethod', p_DetectionMethod_2e112cec9cb1,
    'AutoDetectConfidenceScore', p_AutoDetectConfidenceScore_2e112cec9cb1,
    'IsServerSet', p_IsServerSet_2e112cec9cb1
  ));
    ELSE
      PERFORM "${mjSchema}"."spCreateQueryParameter"(p_ID := p_ID_2e112cec9cb1, p_QueryID := p_QueryID_2e112cec9cb1, p_Name := p_Name_2e112cec9cb1, p_Type := p_Type_2e112cec9cb1, p_IsRequired := p_IsRequired_2e112cec9cb1, p_DefaultValue := p_DefaultValue_2e112cec9cb1, p_DefaultValue_Clear := TRUE, p_Description := p_Description_2e112cec9cb1, p_Description_Clear := TRUE, p_SampleValue := p_SampleValue_2e112cec9cb1, p_SampleValue_Clear := TRUE, p_ValidationFilters := p_ValidationFilters_2e112cec9cb1, p_ValidationFilters_Clear := TRUE, p_DetectionMethod := p_DetectionMethod_2e112cec9cb1, p_AutoDetectConfidenceScore := p_AutoDetectConfidenceScore_2e112cec9cb1, p_AutoDetectConfidenceScore_Clear := TRUE, p_IsServerSet := p_IsServerSet_2e112cec9cb1);
    END IF;
  ELSE
    IF EXISTS (
      SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
       WHERE n.nspname = '${mjSchema}' AND p.proname = 'spUpdateQueryParameter'
         AND p.pronargs = 1 AND p.proargtypes[0] = 'jsonb'::regtype
    ) THEN
      PERFORM "${mjSchema}"."spUpdateQueryParameter"(p_data := jsonb_build_object(
    'ID', p_ID_2e112cec9cb1,
    'QueryID', p_QueryID_2e112cec9cb1,
    'Name', p_Name_2e112cec9cb1,
    'Type', p_Type_2e112cec9cb1,
    'IsRequired', p_IsRequired_2e112cec9cb1,
    'DefaultValue', p_DefaultValue_2e112cec9cb1,
    'Description', p_Description_2e112cec9cb1,
    'SampleValue', p_SampleValue_2e112cec9cb1,
    'ValidationFilters', p_ValidationFilters_2e112cec9cb1,
    'DetectionMethod', p_DetectionMethod_2e112cec9cb1,
    'AutoDetectConfidenceScore', p_AutoDetectConfidenceScore_2e112cec9cb1,
    'IsServerSet', p_IsServerSet_2e112cec9cb1
  ));
    ELSE
      PERFORM "${mjSchema}"."spUpdateQueryParameter"(p_ID := p_ID_2e112cec9cb1, p_QueryID := p_QueryID_2e112cec9cb1, p_Name := p_Name_2e112cec9cb1, p_Type := p_Type_2e112cec9cb1, p_IsRequired := p_IsRequired_2e112cec9cb1, p_DefaultValue := p_DefaultValue_2e112cec9cb1, p_DefaultValue_Clear := TRUE, p_Description := p_Description_2e112cec9cb1, p_Description_Clear := TRUE, p_SampleValue := p_SampleValue_2e112cec9cb1, p_SampleValue_Clear := TRUE, p_ValidationFilters := p_ValidationFilters_2e112cec9cb1, p_ValidationFilters_Clear := TRUE, p_DetectionMethod := p_DetectionMethod_2e112cec9cb1, p_AutoDetectConfidenceScore := p_AutoDetectConfidenceScore_2e112cec9cb1, p_AutoDetectConfidenceScore_Clear := TRUE, p_IsServerSet := p_IsServerSet_2e112cec9cb1);
    END IF;
  END IF;
END $mj$;

-- Save MJ: Query Parameters (core SP call only)
DO $mj$
DECLARE
  p_ID_e70e6b1aeda4 UUID;
  p_QueryID_e70e6b1aeda4 UUID;
  p_Name_e70e6b1aeda4 VARCHAR(255);
  p_Type_e70e6b1aeda4 VARCHAR(50);
  p_IsRequired_e70e6b1aeda4 BOOLEAN;
  p_DefaultValue_e70e6b1aeda4 TEXT;
  p_Description_e70e6b1aeda4 TEXT;
  p_SampleValue_e70e6b1aeda4 TEXT;
  p_ValidationFilters_e70e6b1aeda4 TEXT;
  p_DetectionMethod_e70e6b1aeda4 VARCHAR(50);
  p_AutoDetectConfidenceScore_e70e6b1aeda4 NUMERIC(3,2);
  p_IsServerSet_e70e6b1aeda4 BOOLEAN;
BEGIN
  p_ID_e70e6b1aeda4 := '2152f93e-c190-49c6-8a18-1bdfd516b875';
  p_QueryID_e70e6b1aeda4 := 'A49D124C-056D-422E-B2FD-95131B546E84';
  p_Name_e70e6b1aeda4 := 'FormVersionID';
  p_Type_e70e6b1aeda4 := 'string';
  p_IsRequired_e70e6b1aeda4 := FALSE;
  p_DetectionMethod_e70e6b1aeda4 := 'Parser';
  p_IsServerSet_e70e6b1aeda4 := FALSE;
  IF NOT EXISTS (SELECT 1 FROM "${mjSchema}"."QueryParameter" WHERE "ID" = p_ID_e70e6b1aeda4) THEN
    IF EXISTS (
      SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
       WHERE n.nspname = '${mjSchema}' AND p.proname = 'spCreateQueryParameter'
         AND p.pronargs = 1 AND p.proargtypes[0] = 'jsonb'::regtype
    ) THEN
      PERFORM "${mjSchema}"."spCreateQueryParameter"(p_data := jsonb_build_object(
    'ID', p_ID_e70e6b1aeda4,
    'QueryID', p_QueryID_e70e6b1aeda4,
    'Name', p_Name_e70e6b1aeda4,
    'Type', p_Type_e70e6b1aeda4,
    'IsRequired', p_IsRequired_e70e6b1aeda4,
    'DefaultValue', p_DefaultValue_e70e6b1aeda4,
    'Description', p_Description_e70e6b1aeda4,
    'SampleValue', p_SampleValue_e70e6b1aeda4,
    'ValidationFilters', p_ValidationFilters_e70e6b1aeda4,
    'DetectionMethod', p_DetectionMethod_e70e6b1aeda4,
    'AutoDetectConfidenceScore', p_AutoDetectConfidenceScore_e70e6b1aeda4,
    'IsServerSet', p_IsServerSet_e70e6b1aeda4
  ));
    ELSE
      PERFORM "${mjSchema}"."spCreateQueryParameter"(p_ID := p_ID_e70e6b1aeda4, p_QueryID := p_QueryID_e70e6b1aeda4, p_Name := p_Name_e70e6b1aeda4, p_Type := p_Type_e70e6b1aeda4, p_IsRequired := p_IsRequired_e70e6b1aeda4, p_DefaultValue := p_DefaultValue_e70e6b1aeda4, p_DefaultValue_Clear := TRUE, p_Description := p_Description_e70e6b1aeda4, p_Description_Clear := TRUE, p_SampleValue := p_SampleValue_e70e6b1aeda4, p_SampleValue_Clear := TRUE, p_ValidationFilters := p_ValidationFilters_e70e6b1aeda4, p_ValidationFilters_Clear := TRUE, p_DetectionMethod := p_DetectionMethod_e70e6b1aeda4, p_AutoDetectConfidenceScore := p_AutoDetectConfidenceScore_e70e6b1aeda4, p_AutoDetectConfidenceScore_Clear := TRUE, p_IsServerSet := p_IsServerSet_e70e6b1aeda4);
    END IF;
  ELSE
    IF EXISTS (
      SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
       WHERE n.nspname = '${mjSchema}' AND p.proname = 'spUpdateQueryParameter'
         AND p.pronargs = 1 AND p.proargtypes[0] = 'jsonb'::regtype
    ) THEN
      PERFORM "${mjSchema}"."spUpdateQueryParameter"(p_data := jsonb_build_object(
    'ID', p_ID_e70e6b1aeda4,
    'QueryID', p_QueryID_e70e6b1aeda4,
    'Name', p_Name_e70e6b1aeda4,
    'Type', p_Type_e70e6b1aeda4,
    'IsRequired', p_IsRequired_e70e6b1aeda4,
    'DefaultValue', p_DefaultValue_e70e6b1aeda4,
    'Description', p_Description_e70e6b1aeda4,
    'SampleValue', p_SampleValue_e70e6b1aeda4,
    'ValidationFilters', p_ValidationFilters_e70e6b1aeda4,
    'DetectionMethod', p_DetectionMethod_e70e6b1aeda4,
    'AutoDetectConfidenceScore', p_AutoDetectConfidenceScore_e70e6b1aeda4,
    'IsServerSet', p_IsServerSet_e70e6b1aeda4
  ));
    ELSE
      PERFORM "${mjSchema}"."spUpdateQueryParameter"(p_ID := p_ID_e70e6b1aeda4, p_QueryID := p_QueryID_e70e6b1aeda4, p_Name := p_Name_e70e6b1aeda4, p_Type := p_Type_e70e6b1aeda4, p_IsRequired := p_IsRequired_e70e6b1aeda4, p_DefaultValue := p_DefaultValue_e70e6b1aeda4, p_DefaultValue_Clear := TRUE, p_Description := p_Description_e70e6b1aeda4, p_Description_Clear := TRUE, p_SampleValue := p_SampleValue_e70e6b1aeda4, p_SampleValue_Clear := TRUE, p_ValidationFilters := p_ValidationFilters_e70e6b1aeda4, p_ValidationFilters_Clear := TRUE, p_DetectionMethod := p_DetectionMethod_e70e6b1aeda4, p_AutoDetectConfidenceScore := p_AutoDetectConfidenceScore_e70e6b1aeda4, p_AutoDetectConfidenceScore_Clear := TRUE, p_IsServerSet := p_IsServerSet_e70e6b1aeda4);
    END IF;
  END IF;
END $mj$;

-- Save MJ: Query Entities (core SP call only)
DO $mj$
DECLARE
  p_ID_4db2a5bc1363 UUID;
  p_QueryID_4db2a5bc1363 UUID;
  p_EntityID_4db2a5bc1363 UUID;
  p_DetectionMethod_4db2a5bc1363 VARCHAR(50);
  p_AutoDetectConfidenceScore_4db2a5bc1363 NUMERIC(3,2);
  p_AlternateBaseViewID_4db2a5bc1363 UUID;
BEGIN
  p_ID_4db2a5bc1363 := 'e1e85cf1-695a-4c3c-aab5-36d8f1665e7e';
  p_QueryID_4db2a5bc1363 := 'A49D124C-056D-422E-B2FD-95131B546E84';
  p_EntityID_4db2a5bc1363 := '622E2804-5B6D-4B43-92A4-294ADC538F50';
  p_DetectionMethod_4db2a5bc1363 := 'Parser';
  p_AutoDetectConfidenceScore_4db2a5bc1363 := 1;
  IF NOT EXISTS (SELECT 1 FROM "${mjSchema}"."QueryEntity" WHERE "ID" = p_ID_4db2a5bc1363) THEN
    IF EXISTS (
      SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
       WHERE n.nspname = '${mjSchema}' AND p.proname = 'spCreateQueryEntity'
         AND p.pronargs = 1 AND p.proargtypes[0] = 'jsonb'::regtype
    ) THEN
      PERFORM "${mjSchema}"."spCreateQueryEntity"(p_data := jsonb_build_object(
    'ID', p_ID_4db2a5bc1363,
    'QueryID', p_QueryID_4db2a5bc1363,
    'EntityID', p_EntityID_4db2a5bc1363,
    'DetectionMethod', p_DetectionMethod_4db2a5bc1363,
    'AutoDetectConfidenceScore', p_AutoDetectConfidenceScore_4db2a5bc1363,
    'AlternateBaseViewID', p_AlternateBaseViewID_4db2a5bc1363
  ));
    ELSE
      PERFORM "${mjSchema}"."spCreateQueryEntity"(p_ID := p_ID_4db2a5bc1363, p_QueryID := p_QueryID_4db2a5bc1363, p_EntityID := p_EntityID_4db2a5bc1363, p_DetectionMethod := p_DetectionMethod_4db2a5bc1363, p_AutoDetectConfidenceScore := p_AutoDetectConfidenceScore_4db2a5bc1363, p_AlternateBaseViewID := p_AlternateBaseViewID_4db2a5bc1363, p_AlternateBaseViewID_Clear := TRUE);
    END IF;
  ELSE
    IF EXISTS (
      SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
       WHERE n.nspname = '${mjSchema}' AND p.proname = 'spUpdateQueryEntity'
         AND p.pronargs = 1 AND p.proargtypes[0] = 'jsonb'::regtype
    ) THEN
      PERFORM "${mjSchema}"."spUpdateQueryEntity"(p_data := jsonb_build_object(
    'ID', p_ID_4db2a5bc1363,
    'QueryID', p_QueryID_4db2a5bc1363,
    'EntityID', p_EntityID_4db2a5bc1363,
    'DetectionMethod', p_DetectionMethod_4db2a5bc1363,
    'AutoDetectConfidenceScore', p_AutoDetectConfidenceScore_4db2a5bc1363,
    'AlternateBaseViewID', p_AlternateBaseViewID_4db2a5bc1363
  ));
    ELSE
      PERFORM "${mjSchema}"."spUpdateQueryEntity"(p_ID := p_ID_4db2a5bc1363, p_QueryID := p_QueryID_4db2a5bc1363, p_EntityID := p_EntityID_4db2a5bc1363, p_DetectionMethod := p_DetectionMethod_4db2a5bc1363, p_AutoDetectConfidenceScore := p_AutoDetectConfidenceScore_4db2a5bc1363, p_AlternateBaseViewID := p_AlternateBaseViewID_4db2a5bc1363, p_AlternateBaseViewID_Clear := TRUE);
    END IF;
  END IF;
END $mj$;

-- Save MJ: Query Entities (core SP call only)
DO $mj$
DECLARE
  p_ID_dd55cbf0af77 UUID;
  p_QueryID_dd55cbf0af77 UUID;
  p_EntityID_dd55cbf0af77 UUID;
  p_DetectionMethod_dd55cbf0af77 VARCHAR(50);
  p_AutoDetectConfidenceScore_dd55cbf0af77 NUMERIC(3,2);
  p_AlternateBaseViewID_dd55cbf0af77 UUID;
BEGIN
  p_ID_dd55cbf0af77 := 'b6f2ca15-7bb7-4e5b-b986-d11069809ce3';
  p_QueryID_dd55cbf0af77 := 'A49D124C-056D-422E-B2FD-95131B546E84';
  p_EntityID_dd55cbf0af77 := '63600739-7165-4BDC-B7D7-19A1B1951DFA';
  p_DetectionMethod_dd55cbf0af77 := 'Parser';
  p_AutoDetectConfidenceScore_dd55cbf0af77 := 1;
  IF NOT EXISTS (SELECT 1 FROM "${mjSchema}"."QueryEntity" WHERE "ID" = p_ID_dd55cbf0af77) THEN
    IF EXISTS (
      SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
       WHERE n.nspname = '${mjSchema}' AND p.proname = 'spCreateQueryEntity'
         AND p.pronargs = 1 AND p.proargtypes[0] = 'jsonb'::regtype
    ) THEN
      PERFORM "${mjSchema}"."spCreateQueryEntity"(p_data := jsonb_build_object(
    'ID', p_ID_dd55cbf0af77,
    'QueryID', p_QueryID_dd55cbf0af77,
    'EntityID', p_EntityID_dd55cbf0af77,
    'DetectionMethod', p_DetectionMethod_dd55cbf0af77,
    'AutoDetectConfidenceScore', p_AutoDetectConfidenceScore_dd55cbf0af77,
    'AlternateBaseViewID', p_AlternateBaseViewID_dd55cbf0af77
  ));
    ELSE
      PERFORM "${mjSchema}"."spCreateQueryEntity"(p_ID := p_ID_dd55cbf0af77, p_QueryID := p_QueryID_dd55cbf0af77, p_EntityID := p_EntityID_dd55cbf0af77, p_DetectionMethod := p_DetectionMethod_dd55cbf0af77, p_AutoDetectConfidenceScore := p_AutoDetectConfidenceScore_dd55cbf0af77, p_AlternateBaseViewID := p_AlternateBaseViewID_dd55cbf0af77, p_AlternateBaseViewID_Clear := TRUE);
    END IF;
  ELSE
    IF EXISTS (
      SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
       WHERE n.nspname = '${mjSchema}' AND p.proname = 'spUpdateQueryEntity'
         AND p.pronargs = 1 AND p.proargtypes[0] = 'jsonb'::regtype
    ) THEN
      PERFORM "${mjSchema}"."spUpdateQueryEntity"(p_data := jsonb_build_object(
    'ID', p_ID_dd55cbf0af77,
    'QueryID', p_QueryID_dd55cbf0af77,
    'EntityID', p_EntityID_dd55cbf0af77,
    'DetectionMethod', p_DetectionMethod_dd55cbf0af77,
    'AutoDetectConfidenceScore', p_AutoDetectConfidenceScore_dd55cbf0af77,
    'AlternateBaseViewID', p_AlternateBaseViewID_dd55cbf0af77
  ));
    ELSE
      PERFORM "${mjSchema}"."spUpdateQueryEntity"(p_ID := p_ID_dd55cbf0af77, p_QueryID := p_QueryID_dd55cbf0af77, p_EntityID := p_EntityID_dd55cbf0af77, p_DetectionMethod := p_DetectionMethod_dd55cbf0af77, p_AutoDetectConfidenceScore := p_AutoDetectConfidenceScore_dd55cbf0af77, p_AlternateBaseViewID := p_AlternateBaseViewID_dd55cbf0af77, p_AlternateBaseViewID_Clear := TRUE);
    END IF;
  END IF;
END $mj$;

-- Save MJ: Query Entities (core SP call only)
DO $mj$
DECLARE
  p_ID_f15df39853da UUID;
  p_QueryID_f15df39853da UUID;
  p_EntityID_f15df39853da UUID;
  p_DetectionMethod_f15df39853da VARCHAR(50);
  p_AutoDetectConfidenceScore_f15df39853da NUMERIC(3,2);
  p_AlternateBaseViewID_f15df39853da UUID;
BEGIN
  p_ID_f15df39853da := 'ca5e3b6e-b9bf-413b-b7a7-654d10d2f323';
  p_QueryID_f15df39853da := 'A49D124C-056D-422E-B2FD-95131B546E84';
  p_EntityID_f15df39853da := 'D03BCDF5-0B32-4EA8-88E8-F73D70A90810';
  p_DetectionMethod_f15df39853da := 'Parser';
  p_AutoDetectConfidenceScore_f15df39853da := 1;
  IF NOT EXISTS (SELECT 1 FROM "${mjSchema}"."QueryEntity" WHERE "ID" = p_ID_f15df39853da) THEN
    IF EXISTS (
      SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
       WHERE n.nspname = '${mjSchema}' AND p.proname = 'spCreateQueryEntity'
         AND p.pronargs = 1 AND p.proargtypes[0] = 'jsonb'::regtype
    ) THEN
      PERFORM "${mjSchema}"."spCreateQueryEntity"(p_data := jsonb_build_object(
    'ID', p_ID_f15df39853da,
    'QueryID', p_QueryID_f15df39853da,
    'EntityID', p_EntityID_f15df39853da,
    'DetectionMethod', p_DetectionMethod_f15df39853da,
    'AutoDetectConfidenceScore', p_AutoDetectConfidenceScore_f15df39853da,
    'AlternateBaseViewID', p_AlternateBaseViewID_f15df39853da
  ));
    ELSE
      PERFORM "${mjSchema}"."spCreateQueryEntity"(p_ID := p_ID_f15df39853da, p_QueryID := p_QueryID_f15df39853da, p_EntityID := p_EntityID_f15df39853da, p_DetectionMethod := p_DetectionMethod_f15df39853da, p_AutoDetectConfidenceScore := p_AutoDetectConfidenceScore_f15df39853da, p_AlternateBaseViewID := p_AlternateBaseViewID_f15df39853da, p_AlternateBaseViewID_Clear := TRUE);
    END IF;
  ELSE
    IF EXISTS (
      SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
       WHERE n.nspname = '${mjSchema}' AND p.proname = 'spUpdateQueryEntity'
         AND p.pronargs = 1 AND p.proargtypes[0] = 'jsonb'::regtype
    ) THEN
      PERFORM "${mjSchema}"."spUpdateQueryEntity"(p_data := jsonb_build_object(
    'ID', p_ID_f15df39853da,
    'QueryID', p_QueryID_f15df39853da,
    'EntityID', p_EntityID_f15df39853da,
    'DetectionMethod', p_DetectionMethod_f15df39853da,
    'AutoDetectConfidenceScore', p_AutoDetectConfidenceScore_f15df39853da,
    'AlternateBaseViewID', p_AlternateBaseViewID_f15df39853da
  ));
    ELSE
      PERFORM "${mjSchema}"."spUpdateQueryEntity"(p_ID := p_ID_f15df39853da, p_QueryID := p_QueryID_f15df39853da, p_EntityID := p_EntityID_f15df39853da, p_DetectionMethod := p_DetectionMethod_f15df39853da, p_AutoDetectConfidenceScore := p_AutoDetectConfidenceScore_f15df39853da, p_AlternateBaseViewID := p_AlternateBaseViewID_f15df39853da, p_AlternateBaseViewID_Clear := TRUE);
    END IF;
  END IF;
END $mj$;

-- Save MJ: Queries (core SP call only)
DO $mj$
DECLARE
  p_ApprovedFingerprint_4729458b1444 VARCHAR(100);
  p_ID_4729458b1444 UUID;
BEGIN
  p_ApprovedFingerprint_4729458b1444 := '671d837b72966c0d8587e1ab10e6a8d776087c2ee78daba35a8b1f94082f55b6';
  p_ID_4729458b1444 := 'A49D124C-056D-422E-B2FD-95131B546E84';
  IF EXISTS (
    SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
     WHERE n.nspname = '${mjSchema}' AND p.proname = 'spUpdateQuery'
       AND p.pronargs = 1 AND p.proargtypes[0] = 'jsonb'::regtype
  ) THEN
    PERFORM "${mjSchema}"."spUpdateQuery"(p_data := jsonb_build_object(
    'ApprovedFingerprint', p_ApprovedFingerprint_4729458b1444,
    'ID', p_ID_4729458b1444
  ));
  ELSE
    PERFORM "${mjSchema}"."spUpdateQuery"(p_ApprovedFingerprint := p_ApprovedFingerprint_4729458b1444, p_ID := p_ID_4729458b1444);
  END IF;
END $mj$;

-- Save MJ: Query Permissions (core SP call only)
DO $mj$
DECLARE
  p_ID_cc652908f056 UUID;
  p_QueryID_cc652908f056 UUID;
  p_RoleID_cc652908f056 UUID;
BEGIN
  p_ID_cc652908f056 := '0F071145-C1C6-4C63-BBE3-44F3A74C39DA';
  p_QueryID_cc652908f056 := 'B51015E9-0EE4-4F44-B4CB-F9948D6394EC';
  p_RoleID_cc652908f056 := (
    SELECT
      "ID"
    FROM
      "${mjSchema}"."Role"
    WHERE
      LOWER("Name") = LOWER('Developer')
  );
  IF NOT EXISTS (SELECT 1 FROM "${mjSchema}"."QueryPermission" WHERE "ID" = p_ID_cc652908f056) THEN
    IF EXISTS (
      SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
       WHERE n.nspname = '${mjSchema}' AND p.proname = 'spCreateQueryPermission'
         AND p.pronargs = 1 AND p.proargtypes[0] = 'jsonb'::regtype
    ) THEN
      PERFORM "${mjSchema}"."spCreateQueryPermission"(p_data := jsonb_build_object(
    'ID', p_ID_cc652908f056,
    'QueryID', p_QueryID_cc652908f056,
    'RoleID', p_RoleID_cc652908f056
  ));
    ELSE
      PERFORM "${mjSchema}"."spCreateQueryPermission"(p_ID := p_ID_cc652908f056, p_QueryID := p_QueryID_cc652908f056, p_RoleID := p_RoleID_cc652908f056);
    END IF;
  ELSE
    IF EXISTS (
      SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
       WHERE n.nspname = '${mjSchema}' AND p.proname = 'spUpdateQueryPermission'
         AND p.pronargs = 1 AND p.proargtypes[0] = 'jsonb'::regtype
    ) THEN
      PERFORM "${mjSchema}"."spUpdateQueryPermission"(p_data := jsonb_build_object(
    'ID', p_ID_cc652908f056,
    'QueryID', p_QueryID_cc652908f056,
    'RoleID', p_RoleID_cc652908f056
  ));
    ELSE
      PERFORM "${mjSchema}"."spUpdateQueryPermission"(p_ID := p_ID_cc652908f056, p_QueryID := p_QueryID_cc652908f056, p_RoleID := p_RoleID_cc652908f056);
    END IF;
  END IF;
END $mj$;

-- Save MJ: Query Permissions (core SP call only)
DO $mj$
DECLARE
  p_ID_c211c02753b1 UUID;
  p_QueryID_c211c02753b1 UUID;
  p_RoleID_c211c02753b1 UUID;
BEGIN
  p_ID_c211c02753b1 := '67760AF4-07FC-4CC8-8B51-AE3A3F1AF725';
  p_QueryID_c211c02753b1 := 'B51015E9-0EE4-4F44-B4CB-F9948D6394EC';
  p_RoleID_c211c02753b1 := (
    SELECT
      "ID"
    FROM
      "${mjSchema}"."Role"
    WHERE
      LOWER("Name") = LOWER('Integration')
  );
  IF NOT EXISTS (SELECT 1 FROM "${mjSchema}"."QueryPermission" WHERE "ID" = p_ID_c211c02753b1) THEN
    IF EXISTS (
      SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
       WHERE n.nspname = '${mjSchema}' AND p.proname = 'spCreateQueryPermission'
         AND p.pronargs = 1 AND p.proargtypes[0] = 'jsonb'::regtype
    ) THEN
      PERFORM "${mjSchema}"."spCreateQueryPermission"(p_data := jsonb_build_object(
    'ID', p_ID_c211c02753b1,
    'QueryID', p_QueryID_c211c02753b1,
    'RoleID', p_RoleID_c211c02753b1
  ));
    ELSE
      PERFORM "${mjSchema}"."spCreateQueryPermission"(p_ID := p_ID_c211c02753b1, p_QueryID := p_QueryID_c211c02753b1, p_RoleID := p_RoleID_c211c02753b1);
    END IF;
  ELSE
    IF EXISTS (
      SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
       WHERE n.nspname = '${mjSchema}' AND p.proname = 'spUpdateQueryPermission'
         AND p.pronargs = 1 AND p.proargtypes[0] = 'jsonb'::regtype
    ) THEN
      PERFORM "${mjSchema}"."spUpdateQueryPermission"(p_data := jsonb_build_object(
    'ID', p_ID_c211c02753b1,
    'QueryID', p_QueryID_c211c02753b1,
    'RoleID', p_RoleID_c211c02753b1
  ));
    ELSE
      PERFORM "${mjSchema}"."spUpdateQueryPermission"(p_ID := p_ID_c211c02753b1, p_QueryID := p_QueryID_c211c02753b1, p_RoleID := p_RoleID_c211c02753b1);
    END IF;
  END IF;
END $mj$;

-- Save MJ: Query Permissions (core SP call only)
DO $mj$
DECLARE
  p_ID_f0f50aea3247 UUID;
  p_QueryID_f0f50aea3247 UUID;
  p_RoleID_f0f50aea3247 UUID;
BEGIN
  p_ID_f0f50aea3247 := 'C8768CAF-4613-46D6-B0F8-0624EE8D5B79';
  p_QueryID_f0f50aea3247 := 'B51015E9-0EE4-4F44-B4CB-F9948D6394EC';
  p_RoleID_f0f50aea3247 := (
    SELECT
      "ID"
    FROM
      "${mjSchema}"."Role"
    WHERE
      LOWER("Name") = LOWER('UI')
  );
  IF NOT EXISTS (SELECT 1 FROM "${mjSchema}"."QueryPermission" WHERE "ID" = p_ID_f0f50aea3247) THEN
    IF EXISTS (
      SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
       WHERE n.nspname = '${mjSchema}' AND p.proname = 'spCreateQueryPermission'
         AND p.pronargs = 1 AND p.proargtypes[0] = 'jsonb'::regtype
    ) THEN
      PERFORM "${mjSchema}"."spCreateQueryPermission"(p_data := jsonb_build_object(
    'ID', p_ID_f0f50aea3247,
    'QueryID', p_QueryID_f0f50aea3247,
    'RoleID', p_RoleID_f0f50aea3247
  ));
    ELSE
      PERFORM "${mjSchema}"."spCreateQueryPermission"(p_ID := p_ID_f0f50aea3247, p_QueryID := p_QueryID_f0f50aea3247, p_RoleID := p_RoleID_f0f50aea3247);
    END IF;
  ELSE
    IF EXISTS (
      SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
       WHERE n.nspname = '${mjSchema}' AND p.proname = 'spUpdateQueryPermission'
         AND p.pronargs = 1 AND p.proargtypes[0] = 'jsonb'::regtype
    ) THEN
      PERFORM "${mjSchema}"."spUpdateQueryPermission"(p_data := jsonb_build_object(
    'ID', p_ID_f0f50aea3247,
    'QueryID', p_QueryID_f0f50aea3247,
    'RoleID', p_RoleID_f0f50aea3247
  ));
    ELSE
      PERFORM "${mjSchema}"."spUpdateQueryPermission"(p_ID := p_ID_f0f50aea3247, p_QueryID := p_QueryID_f0f50aea3247, p_RoleID := p_RoleID_f0f50aea3247);
    END IF;
  END IF;
END $mj$;

-- Save MJ: Query Permissions (core SP call only)
DO $mj$
DECLARE
  p_ID_6ff1245aecb8 UUID;
  p_QueryID_6ff1245aecb8 UUID;
  p_RoleID_6ff1245aecb8 UUID;
BEGIN
  p_ID_6ff1245aecb8 := '5C571EC4-F923-4A11-B975-1DDA08F87E2D';
  p_QueryID_6ff1245aecb8 := '2D37244B-05F6-4B7C-8A33-B3537C2F0851';
  p_RoleID_6ff1245aecb8 := (
    SELECT
      "ID"
    FROM
      "${mjSchema}"."Role"
    WHERE
      LOWER("Name") = LOWER('Developer')
  );
  IF NOT EXISTS (SELECT 1 FROM "${mjSchema}"."QueryPermission" WHERE "ID" = p_ID_6ff1245aecb8) THEN
    IF EXISTS (
      SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
       WHERE n.nspname = '${mjSchema}' AND p.proname = 'spCreateQueryPermission'
         AND p.pronargs = 1 AND p.proargtypes[0] = 'jsonb'::regtype
    ) THEN
      PERFORM "${mjSchema}"."spCreateQueryPermission"(p_data := jsonb_build_object(
    'ID', p_ID_6ff1245aecb8,
    'QueryID', p_QueryID_6ff1245aecb8,
    'RoleID', p_RoleID_6ff1245aecb8
  ));
    ELSE
      PERFORM "${mjSchema}"."spCreateQueryPermission"(p_ID := p_ID_6ff1245aecb8, p_QueryID := p_QueryID_6ff1245aecb8, p_RoleID := p_RoleID_6ff1245aecb8);
    END IF;
  ELSE
    IF EXISTS (
      SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
       WHERE n.nspname = '${mjSchema}' AND p.proname = 'spUpdateQueryPermission'
         AND p.pronargs = 1 AND p.proargtypes[0] = 'jsonb'::regtype
    ) THEN
      PERFORM "${mjSchema}"."spUpdateQueryPermission"(p_data := jsonb_build_object(
    'ID', p_ID_6ff1245aecb8,
    'QueryID', p_QueryID_6ff1245aecb8,
    'RoleID', p_RoleID_6ff1245aecb8
  ));
    ELSE
      PERFORM "${mjSchema}"."spUpdateQueryPermission"(p_ID := p_ID_6ff1245aecb8, p_QueryID := p_QueryID_6ff1245aecb8, p_RoleID := p_RoleID_6ff1245aecb8);
    END IF;
  END IF;
END $mj$;

-- Save MJ: Query Permissions (core SP call only)
DO $mj$
DECLARE
  p_ID_da34224bcaeb UUID;
  p_QueryID_da34224bcaeb UUID;
  p_RoleID_da34224bcaeb UUID;
BEGIN
  p_ID_da34224bcaeb := 'F4C56BD9-FC37-4C66-8F22-2B467B53E550';
  p_QueryID_da34224bcaeb := '2D37244B-05F6-4B7C-8A33-B3537C2F0851';
  p_RoleID_da34224bcaeb := (
    SELECT
      "ID"
    FROM
      "${mjSchema}"."Role"
    WHERE
      LOWER("Name") = LOWER('Integration')
  );
  IF NOT EXISTS (SELECT 1 FROM "${mjSchema}"."QueryPermission" WHERE "ID" = p_ID_da34224bcaeb) THEN
    IF EXISTS (
      SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
       WHERE n.nspname = '${mjSchema}' AND p.proname = 'spCreateQueryPermission'
         AND p.pronargs = 1 AND p.proargtypes[0] = 'jsonb'::regtype
    ) THEN
      PERFORM "${mjSchema}"."spCreateQueryPermission"(p_data := jsonb_build_object(
    'ID', p_ID_da34224bcaeb,
    'QueryID', p_QueryID_da34224bcaeb,
    'RoleID', p_RoleID_da34224bcaeb
  ));
    ELSE
      PERFORM "${mjSchema}"."spCreateQueryPermission"(p_ID := p_ID_da34224bcaeb, p_QueryID := p_QueryID_da34224bcaeb, p_RoleID := p_RoleID_da34224bcaeb);
    END IF;
  ELSE
    IF EXISTS (
      SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
       WHERE n.nspname = '${mjSchema}' AND p.proname = 'spUpdateQueryPermission'
         AND p.pronargs = 1 AND p.proargtypes[0] = 'jsonb'::regtype
    ) THEN
      PERFORM "${mjSchema}"."spUpdateQueryPermission"(p_data := jsonb_build_object(
    'ID', p_ID_da34224bcaeb,
    'QueryID', p_QueryID_da34224bcaeb,
    'RoleID', p_RoleID_da34224bcaeb
  ));
    ELSE
      PERFORM "${mjSchema}"."spUpdateQueryPermission"(p_ID := p_ID_da34224bcaeb, p_QueryID := p_QueryID_da34224bcaeb, p_RoleID := p_RoleID_da34224bcaeb);
    END IF;
  END IF;
END $mj$;

-- Save MJ: Query Permissions (core SP call only)
DO $mj$
DECLARE
  p_ID_8f37f37341c7 UUID;
  p_QueryID_8f37f37341c7 UUID;
  p_RoleID_8f37f37341c7 UUID;
BEGIN
  p_ID_8f37f37341c7 := '7633BEFC-1941-43A6-84BA-D4F14FB19AF8';
  p_QueryID_8f37f37341c7 := '2D37244B-05F6-4B7C-8A33-B3537C2F0851';
  p_RoleID_8f37f37341c7 := (
    SELECT
      "ID"
    FROM
      "${mjSchema}"."Role"
    WHERE
      LOWER("Name") = LOWER('UI')
  );
  IF NOT EXISTS (SELECT 1 FROM "${mjSchema}"."QueryPermission" WHERE "ID" = p_ID_8f37f37341c7) THEN
    IF EXISTS (
      SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
       WHERE n.nspname = '${mjSchema}' AND p.proname = 'spCreateQueryPermission'
         AND p.pronargs = 1 AND p.proargtypes[0] = 'jsonb'::regtype
    ) THEN
      PERFORM "${mjSchema}"."spCreateQueryPermission"(p_data := jsonb_build_object(
    'ID', p_ID_8f37f37341c7,
    'QueryID', p_QueryID_8f37f37341c7,
    'RoleID', p_RoleID_8f37f37341c7
  ));
    ELSE
      PERFORM "${mjSchema}"."spCreateQueryPermission"(p_ID := p_ID_8f37f37341c7, p_QueryID := p_QueryID_8f37f37341c7, p_RoleID := p_RoleID_8f37f37341c7);
    END IF;
  ELSE
    IF EXISTS (
      SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
       WHERE n.nspname = '${mjSchema}' AND p.proname = 'spUpdateQueryPermission'
         AND p.pronargs = 1 AND p.proargtypes[0] = 'jsonb'::regtype
    ) THEN
      PERFORM "${mjSchema}"."spUpdateQueryPermission"(p_data := jsonb_build_object(
    'ID', p_ID_8f37f37341c7,
    'QueryID', p_QueryID_8f37f37341c7,
    'RoleID', p_RoleID_8f37f37341c7
  ));
    ELSE
      PERFORM "${mjSchema}"."spUpdateQueryPermission"(p_ID := p_ID_8f37f37341c7, p_QueryID := p_QueryID_8f37f37341c7, p_RoleID := p_RoleID_8f37f37341c7);
    END IF;
  END IF;
END $mj$;

-- Save MJ: Query Permissions (core SP call only)
DO $mj$
DECLARE
  p_ID_3559f5ea1487 UUID;
  p_QueryID_3559f5ea1487 UUID;
  p_RoleID_3559f5ea1487 UUID;
BEGIN
  p_ID_3559f5ea1487 := '2DD55B24-4082-417A-A4A9-3A36CB9FEE23';
  p_QueryID_3559f5ea1487 := 'A49D124C-056D-422E-B2FD-95131B546E84';
  p_RoleID_3559f5ea1487 := (
    SELECT
      "ID"
    FROM
      "${mjSchema}"."Role"
    WHERE
      LOWER("Name") = LOWER('Developer')
  );
  IF NOT EXISTS (SELECT 1 FROM "${mjSchema}"."QueryPermission" WHERE "ID" = p_ID_3559f5ea1487) THEN
    IF EXISTS (
      SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
       WHERE n.nspname = '${mjSchema}' AND p.proname = 'spCreateQueryPermission'
         AND p.pronargs = 1 AND p.proargtypes[0] = 'jsonb'::regtype
    ) THEN
      PERFORM "${mjSchema}"."spCreateQueryPermission"(p_data := jsonb_build_object(
    'ID', p_ID_3559f5ea1487,
    'QueryID', p_QueryID_3559f5ea1487,
    'RoleID', p_RoleID_3559f5ea1487
  ));
    ELSE
      PERFORM "${mjSchema}"."spCreateQueryPermission"(p_ID := p_ID_3559f5ea1487, p_QueryID := p_QueryID_3559f5ea1487, p_RoleID := p_RoleID_3559f5ea1487);
    END IF;
  ELSE
    IF EXISTS (
      SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
       WHERE n.nspname = '${mjSchema}' AND p.proname = 'spUpdateQueryPermission'
         AND p.pronargs = 1 AND p.proargtypes[0] = 'jsonb'::regtype
    ) THEN
      PERFORM "${mjSchema}"."spUpdateQueryPermission"(p_data := jsonb_build_object(
    'ID', p_ID_3559f5ea1487,
    'QueryID', p_QueryID_3559f5ea1487,
    'RoleID', p_RoleID_3559f5ea1487
  ));
    ELSE
      PERFORM "${mjSchema}"."spUpdateQueryPermission"(p_ID := p_ID_3559f5ea1487, p_QueryID := p_QueryID_3559f5ea1487, p_RoleID := p_RoleID_3559f5ea1487);
    END IF;
  END IF;
END $mj$;

-- Save MJ: Query Permissions (core SP call only)
DO $mj$
DECLARE
  p_ID_b15f3245b51f UUID;
  p_QueryID_b15f3245b51f UUID;
  p_RoleID_b15f3245b51f UUID;
BEGIN
  p_ID_b15f3245b51f := '3BDE1A93-2798-4962-A1D1-DEF5E373BA6D';
  p_QueryID_b15f3245b51f := 'A49D124C-056D-422E-B2FD-95131B546E84';
  p_RoleID_b15f3245b51f := (
    SELECT
      "ID"
    FROM
      "${mjSchema}"."Role"
    WHERE
      LOWER("Name") = LOWER('Integration')
  );
  IF NOT EXISTS (SELECT 1 FROM "${mjSchema}"."QueryPermission" WHERE "ID" = p_ID_b15f3245b51f) THEN
    IF EXISTS (
      SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
       WHERE n.nspname = '${mjSchema}' AND p.proname = 'spCreateQueryPermission'
         AND p.pronargs = 1 AND p.proargtypes[0] = 'jsonb'::regtype
    ) THEN
      PERFORM "${mjSchema}"."spCreateQueryPermission"(p_data := jsonb_build_object(
    'ID', p_ID_b15f3245b51f,
    'QueryID', p_QueryID_b15f3245b51f,
    'RoleID', p_RoleID_b15f3245b51f
  ));
    ELSE
      PERFORM "${mjSchema}"."spCreateQueryPermission"(p_ID := p_ID_b15f3245b51f, p_QueryID := p_QueryID_b15f3245b51f, p_RoleID := p_RoleID_b15f3245b51f);
    END IF;
  ELSE
    IF EXISTS (
      SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
       WHERE n.nspname = '${mjSchema}' AND p.proname = 'spUpdateQueryPermission'
         AND p.pronargs = 1 AND p.proargtypes[0] = 'jsonb'::regtype
    ) THEN
      PERFORM "${mjSchema}"."spUpdateQueryPermission"(p_data := jsonb_build_object(
    'ID', p_ID_b15f3245b51f,
    'QueryID', p_QueryID_b15f3245b51f,
    'RoleID', p_RoleID_b15f3245b51f
  ));
    ELSE
      PERFORM "${mjSchema}"."spUpdateQueryPermission"(p_ID := p_ID_b15f3245b51f, p_QueryID := p_QueryID_b15f3245b51f, p_RoleID := p_RoleID_b15f3245b51f);
    END IF;
  END IF;
END $mj$;

-- Save MJ: Query Permissions (core SP call only)
DO $mj$
DECLARE
  p_ID_74f1a4b86273 UUID;
  p_QueryID_74f1a4b86273 UUID;
  p_RoleID_74f1a4b86273 UUID;
BEGIN
  p_ID_74f1a4b86273 := '94B1BFDB-6521-48D3-A5F1-A786FBCF15C2';
  p_QueryID_74f1a4b86273 := 'A49D124C-056D-422E-B2FD-95131B546E84';
  p_RoleID_74f1a4b86273 := (
    SELECT
      "ID"
    FROM
      "${mjSchema}"."Role"
    WHERE
      LOWER("Name") = LOWER('UI')
  );
  IF NOT EXISTS (SELECT 1 FROM "${mjSchema}"."QueryPermission" WHERE "ID" = p_ID_74f1a4b86273) THEN
    IF EXISTS (
      SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
       WHERE n.nspname = '${mjSchema}' AND p.proname = 'spCreateQueryPermission'
         AND p.pronargs = 1 AND p.proargtypes[0] = 'jsonb'::regtype
    ) THEN
      PERFORM "${mjSchema}"."spCreateQueryPermission"(p_data := jsonb_build_object(
    'ID', p_ID_74f1a4b86273,
    'QueryID', p_QueryID_74f1a4b86273,
    'RoleID', p_RoleID_74f1a4b86273
  ));
    ELSE
      PERFORM "${mjSchema}"."spCreateQueryPermission"(p_ID := p_ID_74f1a4b86273, p_QueryID := p_QueryID_74f1a4b86273, p_RoleID := p_RoleID_74f1a4b86273);
    END IF;
  ELSE
    IF EXISTS (
      SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
       WHERE n.nspname = '${mjSchema}' AND p.proname = 'spUpdateQueryPermission'
         AND p.pronargs = 1 AND p.proargtypes[0] = 'jsonb'::regtype
    ) THEN
      PERFORM "${mjSchema}"."spUpdateQueryPermission"(p_data := jsonb_build_object(
    'ID', p_ID_74f1a4b86273,
    'QueryID', p_QueryID_74f1a4b86273,
    'RoleID', p_RoleID_74f1a4b86273
  ));
    ELSE
      PERFORM "${mjSchema}"."spUpdateQueryPermission"(p_ID := p_ID_74f1a4b86273, p_QueryID := p_QueryID_74f1a4b86273, p_RoleID := p_RoleID_74f1a4b86273);
    END IF;
  END IF;
END $mj$;

-- Save MJ: Entities (core SP call only)
DO $mj$
DECLARE
  p_AutoUpdateAllowUserSearchAPI_5ea7e6abd541 BOOLEAN;
  p_ID_5ea7e6abd541 UUID;
BEGIN
  p_AutoUpdateAllowUserSearchAPI_5ea7e6abd541 := FALSE;
  p_ID_5ea7e6abd541 := (
    SELECT
      "ID"
    FROM
      "${mjSchema}"."Entity"
    WHERE
      "BaseTable" = 'FormAutomationEvent' AND "SchemaName" = '__mj_bizappsforms'
  );
  IF EXISTS (
    SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
     WHERE n.nspname = '${mjSchema}' AND p.proname = 'spUpdateEntity'
       AND p.pronargs = 1 AND p.proargtypes[0] = 'jsonb'::regtype
  ) THEN
    PERFORM "${mjSchema}"."spUpdateEntity"(p_data := jsonb_build_object(
    'AutoUpdateAllowUserSearchAPI', p_AutoUpdateAllowUserSearchAPI_5ea7e6abd541,
    'ID', p_ID_5ea7e6abd541
  ));
  ELSE
    PERFORM "${mjSchema}"."spUpdateEntity"(p_AutoUpdateAllowUserSearchAPI := p_AutoUpdateAllowUserSearchAPI_5ea7e6abd541, p_ID := p_ID_5ea7e6abd541);
  END IF;
END $mj$;

-- Save MJ: Entity Fields (core SP call only)
DO $mj$
DECLARE
  p_IncludeRelatedEntityNameFieldInBaseView_ee757dd2f38e BOOLEAN;
  p_ID_ee757dd2f38e UUID;
BEGIN
  p_IncludeRelatedEntityNameFieldInBaseView_ee757dd2f38e := FALSE;
  p_ID_ee757dd2f38e := (
    SELECT
      "ID"
    FROM
      "${mjSchema}"."EntityField"
    WHERE
      LOWER("Name") = LOWER('FormResponseID')
      AND "EntityID" = (SELECT "ID" FROM "${mjSchema}"."Entity" WHERE "BaseTable" = 'FormAutomationEvent' AND "SchemaName" = '__mj_bizappsforms')
  );
  IF EXISTS (
    SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
     WHERE n.nspname = '${mjSchema}' AND p.proname = 'spUpdateEntityField'
       AND p.pronargs = 1 AND p.proargtypes[0] = 'jsonb'::regtype
  ) THEN
    PERFORM "${mjSchema}"."spUpdateEntityField"(p_data := jsonb_build_object(
    'IncludeRelatedEntityNameFieldInBaseView', p_IncludeRelatedEntityNameFieldInBaseView_ee757dd2f38e,
    'ID', p_ID_ee757dd2f38e
  ));
  ELSE
    PERFORM "${mjSchema}"."spUpdateEntityField"(p_IncludeRelatedEntityNameFieldInBaseView := p_IncludeRelatedEntityNameFieldInBaseView_ee757dd2f38e, p_ID := p_ID_ee757dd2f38e);
  END IF;
END $mj$;

-- Save MJ: Entity Fields (core SP call only)
DO $mj$
DECLARE
  p_IncludeRelatedEntityNameFieldInBaseView_4f3ab01f9db0 BOOLEAN;
  p_ID_4f3ab01f9db0 UUID;
BEGIN
  p_IncludeRelatedEntityNameFieldInBaseView_4f3ab01f9db0 := FALSE;
  p_ID_4f3ab01f9db0 := (
    SELECT
      "ID"
    FROM
      "${mjSchema}"."EntityField"
    WHERE
      LOWER("Name") = LOWER('FormResponseID')
      AND "EntityID" = (SELECT "ID" FROM "${mjSchema}"."Entity" WHERE "BaseTable" = 'FormAutomationRun' AND "SchemaName" = '__mj_bizappsforms')
  );
  IF EXISTS (
    SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
     WHERE n.nspname = '${mjSchema}' AND p.proname = 'spUpdateEntityField'
       AND p.pronargs = 1 AND p.proargtypes[0] = 'jsonb'::regtype
  ) THEN
    PERFORM "${mjSchema}"."spUpdateEntityField"(p_data := jsonb_build_object(
    'IncludeRelatedEntityNameFieldInBaseView', p_IncludeRelatedEntityNameFieldInBaseView_4f3ab01f9db0,
    'ID', p_ID_4f3ab01f9db0
  ));
  ELSE
    PERFORM "${mjSchema}"."spUpdateEntityField"(p_IncludeRelatedEntityNameFieldInBaseView := p_IncludeRelatedEntityNameFieldInBaseView_4f3ab01f9db0, p_ID := p_ID_4f3ab01f9db0);
  END IF;
END $mj$;

-- Save MJ: Entity Fields (core SP call only)
DO $mj$
DECLARE
  p_IncludeRelatedEntityNameFieldInBaseView_142ee16f9bd5 BOOLEAN;
  p_ID_142ee16f9bd5 UUID;
BEGIN
  p_IncludeRelatedEntityNameFieldInBaseView_142ee16f9bd5 := FALSE;
  p_ID_142ee16f9bd5 := (
    SELECT
      "ID"
    FROM
      "${mjSchema}"."EntityField"
    WHERE
      LOWER("Name") = LOWER('FormResponseID')
      AND "EntityID" = (SELECT "ID" FROM "${mjSchema}"."Entity" WHERE "BaseTable" = 'FormEntityBindingRecord' AND "SchemaName" = '__mj_bizappsforms')
  );
  IF EXISTS (
    SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
     WHERE n.nspname = '${mjSchema}' AND p.proname = 'spUpdateEntityField'
       AND p.pronargs = 1 AND p.proargtypes[0] = 'jsonb'::regtype
  ) THEN
    PERFORM "${mjSchema}"."spUpdateEntityField"(p_data := jsonb_build_object(
    'IncludeRelatedEntityNameFieldInBaseView', p_IncludeRelatedEntityNameFieldInBaseView_142ee16f9bd5,
    'ID', p_ID_142ee16f9bd5
  ));
  ELSE
    PERFORM "${mjSchema}"."spUpdateEntityField"(p_IncludeRelatedEntityNameFieldInBaseView := p_IncludeRelatedEntityNameFieldInBaseView_142ee16f9bd5, p_ID := p_ID_142ee16f9bd5);
  END IF;
END $mj$;

-- Save MJ: Entity Fields (core SP call only)
DO $mj$
DECLARE
  p_IncludeRelatedEntityNameFieldInBaseView_980580dcbe83 BOOLEAN;
  p_ID_980580dcbe83 UUID;
BEGIN
  p_IncludeRelatedEntityNameFieldInBaseView_980580dcbe83 := FALSE;
  p_ID_980580dcbe83 := (
    SELECT
      "ID"
    FROM
      "${mjSchema}"."EntityField"
    WHERE
      LOWER("Name") = LOWER('ResponseID')
      AND "EntityID" = (SELECT "ID" FROM "${mjSchema}"."Entity" WHERE "BaseTable" = 'FormResponseAnswer' AND "SchemaName" = '__mj_bizappsforms')
  );
  IF EXISTS (
    SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
     WHERE n.nspname = '${mjSchema}' AND p.proname = 'spUpdateEntityField'
       AND p.pronargs = 1 AND p.proargtypes[0] = 'jsonb'::regtype
  ) THEN
    PERFORM "${mjSchema}"."spUpdateEntityField"(p_data := jsonb_build_object(
    'IncludeRelatedEntityNameFieldInBaseView', p_IncludeRelatedEntityNameFieldInBaseView_980580dcbe83,
    'ID', p_ID_980580dcbe83
  ));
  ELSE
    PERFORM "${mjSchema}"."spUpdateEntityField"(p_IncludeRelatedEntityNameFieldInBaseView := p_IncludeRelatedEntityNameFieldInBaseView_980580dcbe83, p_ID := p_ID_980580dcbe83);
  END IF;
END $mj$;

-- Save MJ: Entity Fields (core SP call only)
DO $mj$
DECLARE
  p_IsNameField_af90f6299da0 BOOLEAN;
  p_AutoUpdateIsNameField_af90f6299da0 BOOLEAN;
  p_ID_af90f6299da0 UUID;
BEGIN
  p_IsNameField_af90f6299da0 := TRUE;
  p_AutoUpdateIsNameField_af90f6299da0 := FALSE;
  p_ID_af90f6299da0 := (
    SELECT
      "ID"
    FROM
      "${mjSchema}"."EntityField"
    WHERE
      LOWER("Name") = LOWER('Form')
      AND "EntityID" = (SELECT "ID" FROM "${mjSchema}"."Entity" WHERE "BaseTable" = 'FormResponse' AND "SchemaName" = '__mj_bizappsforms')
  );
  IF EXISTS (
    SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
     WHERE n.nspname = '${mjSchema}' AND p.proname = 'spUpdateEntityField'
       AND p.pronargs = 1 AND p.proargtypes[0] = 'jsonb'::regtype
  ) THEN
    PERFORM "${mjSchema}"."spUpdateEntityField"(p_data := jsonb_build_object(
    'IsNameField', p_IsNameField_af90f6299da0,
    'AutoUpdateIsNameField', p_AutoUpdateIsNameField_af90f6299da0,
    'ID', p_ID_af90f6299da0
  ));
  ELSE
    PERFORM "${mjSchema}"."spUpdateEntityField"(p_IsNameField := p_IsNameField_af90f6299da0, p_AutoUpdateIsNameField := p_AutoUpdateIsNameField_af90f6299da0, p_ID := p_ID_af90f6299da0);
  END IF;
END $mj$;

-- Save MJ: Entity Fields (core SP call only)
DO $mj$
DECLARE
  p_EntityIDFieldName_c4797657cff5 VARCHAR(100);
  p_ID_c4797657cff5 UUID;
BEGIN
  p_EntityIDFieldName_c4797657cff5 := 'TargetEntityID';
  p_ID_c4797657cff5 := (
    SELECT
      "ID"
    FROM
      "${mjSchema}"."EntityField"
    WHERE
      LOWER("Name") = LOWER('TargetRecordID')
      AND "EntityID" = (SELECT "ID" FROM "${mjSchema}"."Entity" WHERE "BaseTable" = 'FormEntityBindingRecord' AND "SchemaName" = '__mj_bizappsforms')
  );
  IF EXISTS (
    SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
     WHERE n.nspname = '${mjSchema}' AND p.proname = 'spUpdateEntityField'
       AND p.pronargs = 1 AND p.proargtypes[0] = 'jsonb'::regtype
  ) THEN
    PERFORM "${mjSchema}"."spUpdateEntityField"(p_data := jsonb_build_object(
    'EntityIDFieldName', p_EntityIDFieldName_c4797657cff5,
    'ID', p_ID_c4797657cff5
  ));
  ELSE
    PERFORM "${mjSchema}"."spUpdateEntityField"(p_EntityIDFieldName := p_EntityIDFieldName_c4797657cff5, p_ID := p_ID_c4797657cff5);
  END IF;
END $mj$;

-- Save MJ: Entity Relationships (core SP call only)
DO $mj$
DECLARE
  p_RelatedRecordCollection_9279cae5c157 TEXT;
  p_ID_9279cae5c157 UUID;
BEGIN
  p_RelatedRecordCollection_9279cae5c157 := '{
  "Name": "Pages",
  "Source": "database",
  "ReadOnly": false,
  "Load": "immediate",
  "OnRemove": "delete",
  "OrderBy": "DisplayOrder ASC",
  "Sequence": {
    "Field": "DisplayOrder",
    "From": 0
  },
  "ClearAfterSave": false
}';
  p_ID_9279cae5c157 := (
    SELECT
      "ID"
    FROM
      "${mjSchema}"."EntityRelationship"
    WHERE
      "EntityID" = (
        SELECT
          "ID"
        FROM
          "${mjSchema}"."Entity"
        WHERE
          "BaseTable" = 'Form' AND "SchemaName" = '__mj_bizappsforms'
      )
      AND "RelatedEntityID" = (
        SELECT
          "ID"
        FROM
          "${mjSchema}"."Entity"
        WHERE
          "BaseTable" = 'FormPage' AND "SchemaName" = '__mj_bizappsforms'
      )
      AND LOWER("RelatedEntityJoinField") = LOWER('FormID')
  );
  IF EXISTS (
    SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
     WHERE n.nspname = '${mjSchema}' AND p.proname = 'spUpdateEntityRelationship'
       AND p.pronargs = 1 AND p.proargtypes[0] = 'jsonb'::regtype
  ) THEN
    PERFORM "${mjSchema}"."spUpdateEntityRelationship"(p_data := jsonb_build_object(
    'RelatedRecordCollection', p_RelatedRecordCollection_9279cae5c157,
    'ID', p_ID_9279cae5c157
  ));
  ELSE
    PERFORM "${mjSchema}"."spUpdateEntityRelationship"(p_RelatedRecordCollection := p_RelatedRecordCollection_9279cae5c157, p_ID := p_ID_9279cae5c157);
  END IF;
END $mj$;

-- Save MJ: Entity Relationships (core SP call only)
DO $mj$
DECLARE
  p_RelatedRecordCollection_5c144ef5bad3 TEXT;
  p_ID_5c144ef5bad3 UUID;
BEGIN
  p_RelatedRecordCollection_5c144ef5bad3 := '{
  "Name": "Screens",
  "Source": "database",
  "ReadOnly": false,
  "Load": "immediate",
  "OnRemove": "delete",
  "OrderBy": "DisplayOrder ASC",
  "ClearAfterSave": false
}';
  p_ID_5c144ef5bad3 := (
    SELECT
      "ID"
    FROM
      "${mjSchema}"."EntityRelationship"
    WHERE
      "EntityID" = (
        SELECT
          "ID"
        FROM
          "${mjSchema}"."Entity"
        WHERE
          "BaseTable" = 'Form' AND "SchemaName" = '__mj_bizappsforms'
      )
      AND "RelatedEntityID" = (
        SELECT
          "ID"
        FROM
          "${mjSchema}"."Entity"
        WHERE
          "BaseTable" = 'FormScreen' AND "SchemaName" = '__mj_bizappsforms'
      )
      AND LOWER("RelatedEntityJoinField") = LOWER('FormID')
  );
  IF EXISTS (
    SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
     WHERE n.nspname = '${mjSchema}' AND p.proname = 'spUpdateEntityRelationship'
       AND p.pronargs = 1 AND p.proargtypes[0] = 'jsonb'::regtype
  ) THEN
    PERFORM "${mjSchema}"."spUpdateEntityRelationship"(p_data := jsonb_build_object(
    'RelatedRecordCollection', p_RelatedRecordCollection_5c144ef5bad3,
    'ID', p_ID_5c144ef5bad3
  ));
  ELSE
    PERFORM "${mjSchema}"."spUpdateEntityRelationship"(p_RelatedRecordCollection := p_RelatedRecordCollection_5c144ef5bad3, p_ID := p_ID_5c144ef5bad3);
  END IF;
END $mj$;

-- Save MJ: Entity Relationships (core SP call only)
DO $mj$
DECLARE
  p_RelatedRecordCollection_ce025202a2ff TEXT;
  p_ID_ce025202a2ff UUID;
BEGIN
  p_RelatedRecordCollection_ce025202a2ff := '{
  "Name": "Questions",
  "Source": "database",
  "ReadOnly": false,
  "Load": "immediate",
  "OnRemove": "delete",
  "OrderBy": "DisplayOrder ASC",
  "Sequence": {
    "Field": "DisplayOrder",
    "From": 0
  },
  "ClearAfterSave": false
}';
  p_ID_ce025202a2ff := (
    SELECT
      "ID"
    FROM
      "${mjSchema}"."EntityRelationship"
    WHERE
      "EntityID" = (
        SELECT
          "ID"
        FROM
          "${mjSchema}"."Entity"
        WHERE
          "BaseTable" = 'FormPage' AND "SchemaName" = '__mj_bizappsforms'
      )
      AND "RelatedEntityID" = (
        SELECT
          "ID"
        FROM
          "${mjSchema}"."Entity"
        WHERE
          "BaseTable" = 'FormQuestion' AND "SchemaName" = '__mj_bizappsforms'
      )
      AND LOWER("RelatedEntityJoinField") = LOWER('PageID')
  );
  IF EXISTS (
    SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
     WHERE n.nspname = '${mjSchema}' AND p.proname = 'spUpdateEntityRelationship'
       AND p.pronargs = 1 AND p.proargtypes[0] = 'jsonb'::regtype
  ) THEN
    PERFORM "${mjSchema}"."spUpdateEntityRelationship"(p_data := jsonb_build_object(
    'RelatedRecordCollection', p_RelatedRecordCollection_ce025202a2ff,
    'ID', p_ID_ce025202a2ff
  ));
  ELSE
    PERFORM "${mjSchema}"."spUpdateEntityRelationship"(p_RelatedRecordCollection := p_RelatedRecordCollection_ce025202a2ff, p_ID := p_ID_ce025202a2ff);
  END IF;
END $mj$;

-- Save MJ: Entity Relationships (core SP call only)
DO $mj$
DECLARE
  p_RelatedRecordCollection_99ed7dcf754b TEXT;
  p_ID_99ed7dcf754b UUID;
BEGIN
  p_RelatedRecordCollection_99ed7dcf754b := '{
  "Name": "Options",
  "Source": "database",
  "ReadOnly": false,
  "Load": "immediate",
  "OnRemove": "delete",
  "OrderBy": "DisplayOrder ASC",
  "Sequence": {
    "Field": "DisplayOrder",
    "From": 0
  },
  "ClearAfterSave": false
}';
  p_ID_99ed7dcf754b := (
    SELECT
      "ID"
    FROM
      "${mjSchema}"."EntityRelationship"
    WHERE
      "EntityID" = (
        SELECT
          "ID"
        FROM
          "${mjSchema}"."Entity"
        WHERE
          "BaseTable" = 'FormQuestion' AND "SchemaName" = '__mj_bizappsforms'
      )
      AND "RelatedEntityID" = (
        SELECT
          "ID"
        FROM
          "${mjSchema}"."Entity"
        WHERE
          "BaseTable" = 'FormQuestionOption' AND "SchemaName" = '__mj_bizappsforms'
      )
      AND LOWER("RelatedEntityJoinField") = LOWER('QuestionID')
  );
  IF EXISTS (
    SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
     WHERE n.nspname = '${mjSchema}' AND p.proname = 'spUpdateEntityRelationship'
       AND p.pronargs = 1 AND p.proargtypes[0] = 'jsonb'::regtype
  ) THEN
    PERFORM "${mjSchema}"."spUpdateEntityRelationship"(p_data := jsonb_build_object(
    'RelatedRecordCollection', p_RelatedRecordCollection_99ed7dcf754b,
    'ID', p_ID_99ed7dcf754b
  ));
  ELSE
    PERFORM "${mjSchema}"."spUpdateEntityRelationship"(p_RelatedRecordCollection := p_RelatedRecordCollection_99ed7dcf754b, p_ID := p_ID_99ed7dcf754b);
  END IF;
END $mj$;

-- Save MJ: Actions (core SP call only)
DO $mj$
DECLARE
  p_Description_9eed791439d5 TEXT;
  p_ID_9eed791439d5 UUID;
BEGIN
  p_Description_9eed791439d5 := 'AI form authoring — turns a natural-language brief (for example ''a 5-question event RSVP with dietary restrictions and a +1 count'') into a draft Form with pages, questions, and options (or, with PublishImmediately, a published one), using the highest-power Claude model with a zod-validated blueprint.';
  p_ID_9eed791439d5 := '7F0A0001-A1B2-4C3D-8E4F-000000000001';
  IF EXISTS (
    SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
     WHERE n.nspname = '${mjSchema}' AND p.proname = 'spUpdateAction'
       AND p.pronargs = 1 AND p.proargtypes[0] = 'jsonb'::regtype
  ) THEN
    PERFORM "${mjSchema}"."spUpdateAction"(p_data := jsonb_build_object(
    'Description', p_Description_9eed791439d5,
    'ID', p_ID_9eed791439d5
  ));
  ELSE
    PERFORM "${mjSchema}"."spUpdateAction"(p_Description := p_Description_9eed791439d5, p_ID := p_ID_9eed791439d5);
  END IF;
END $mj$;

-- Save MJ: Actions (core SP call only)
DO $mj$
DECLARE
  p_Description_ffd784d813c0 TEXT;
  p_ID_ffd784d813c0 UUID;
BEGIN
  p_Description_ffd784d813c0 := 'No-AI authoring — instantiates a starter-gallery template (Contact, RSVP, NPS/feedback, Lead capture, Application) into a draft Form (or, with PublishImmediately, a published one).';
  p_ID_ffd784d813c0 := '7F0A0002-A1B2-4C3D-8E4F-000000000002';
  IF EXISTS (
    SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
     WHERE n.nspname = '${mjSchema}' AND p.proname = 'spUpdateAction'
       AND p.pronargs = 1 AND p.proargtypes[0] = 'jsonb'::regtype
  ) THEN
    PERFORM "${mjSchema}"."spUpdateAction"(p_data := jsonb_build_object(
    'Description', p_Description_ffd784d813c0,
    'ID', p_ID_ffd784d813c0
  ));
  ELSE
    PERFORM "${mjSchema}"."spUpdateAction"(p_Description := p_Description_ffd784d813c0, p_ID := p_ID_ffd784d813c0);
  END IF;
END $mj$;

-- Save MJ: Action Params (core SP call only)
DO $mj$
DECLARE
  p_ID_b4c318d0c80c UUID;
  p_ActionID_b4c318d0c80c UUID;
  p_Name_b4c318d0c80c VARCHAR(255);
  p_DefaultValue_b4c318d0c80c TEXT;
  p_Type_b4c318d0c80c CHAR(10);
  p_ValueType_b4c318d0c80c VARCHAR(30);
  p_IsArray_b4c318d0c80c BOOLEAN;
  p_Description_b4c318d0c80c TEXT;
  p_IsRequired_b4c318d0c80c BOOLEAN;
  p_MediaModality_b4c318d0c80c VARCHAR(20);
  p_LogValue_b4c318d0c80c BOOLEAN;
  p_ValueSchema_b4c318d0c80c TEXT;
BEGIN
  p_ID_b4c318d0c80c := '6BE06A2B-6244-488C-A046-5ECE3094D3EA';
  p_ActionID_b4c318d0c80c := '7F0A0001-A1B2-4C3D-8E4F-000000000001';
  p_Name_b4c318d0c80c := 'PublishImmediately';
  p_Type_b4c318d0c80c := 'Input';
  p_ValueType_b4c318d0c80c := 'Scalar';
  p_IsArray_b4c318d0c80c := FALSE;
  p_Description_b4c318d0c80c := 'Publish the form as soon as it is built, in the same transaction: the caller gets a published form (version 1) or, if the publish is refused, no form at all. Default false leaves a draft. Must be true or false; any other value is refused.';
  p_IsRequired_b4c318d0c80c := FALSE;
  p_LogValue_b4c318d0c80c := TRUE;
  IF NOT EXISTS (SELECT 1 FROM "${mjSchema}"."ActionParam" WHERE "ID" = p_ID_b4c318d0c80c) THEN
    IF EXISTS (
      SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
       WHERE n.nspname = '${mjSchema}' AND p.proname = 'spCreateActionParam'
         AND p.pronargs = 1 AND p.proargtypes[0] = 'jsonb'::regtype
    ) THEN
      PERFORM "${mjSchema}"."spCreateActionParam"(p_data := jsonb_build_object(
    'ID', p_ID_b4c318d0c80c,
    'ActionID', p_ActionID_b4c318d0c80c,
    'Name', p_Name_b4c318d0c80c,
    'DefaultValue', p_DefaultValue_b4c318d0c80c,
    'Type', p_Type_b4c318d0c80c,
    'ValueType', p_ValueType_b4c318d0c80c,
    'IsArray', p_IsArray_b4c318d0c80c,
    'Description', p_Description_b4c318d0c80c,
    'IsRequired', p_IsRequired_b4c318d0c80c,
    'MediaModality', p_MediaModality_b4c318d0c80c,
    'LogValue', p_LogValue_b4c318d0c80c,
    'ValueSchema', p_ValueSchema_b4c318d0c80c
  ));
    ELSE
      PERFORM "${mjSchema}"."spCreateActionParam"(p_ID := p_ID_b4c318d0c80c, p_ActionID := p_ActionID_b4c318d0c80c, p_Name := p_Name_b4c318d0c80c, p_DefaultValue := p_DefaultValue_b4c318d0c80c, p_DefaultValue_Clear := TRUE, p_Type := p_Type_b4c318d0c80c, p_ValueType := p_ValueType_b4c318d0c80c, p_IsArray := p_IsArray_b4c318d0c80c, p_Description := p_Description_b4c318d0c80c, p_IsRequired := p_IsRequired_b4c318d0c80c, p_MediaModality := p_MediaModality_b4c318d0c80c, p_MediaModality_Clear := TRUE, p_LogValue := p_LogValue_b4c318d0c80c, p_ValueSchema := p_ValueSchema_b4c318d0c80c, p_ValueSchema_Clear := TRUE);
    END IF;
  ELSE
    IF EXISTS (
      SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
       WHERE n.nspname = '${mjSchema}' AND p.proname = 'spUpdateActionParam'
         AND p.pronargs = 1 AND p.proargtypes[0] = 'jsonb'::regtype
    ) THEN
      PERFORM "${mjSchema}"."spUpdateActionParam"(p_data := jsonb_build_object(
    'ID', p_ID_b4c318d0c80c,
    'ActionID', p_ActionID_b4c318d0c80c,
    'Name', p_Name_b4c318d0c80c,
    'DefaultValue', p_DefaultValue_b4c318d0c80c,
    'Type', p_Type_b4c318d0c80c,
    'ValueType', p_ValueType_b4c318d0c80c,
    'IsArray', p_IsArray_b4c318d0c80c,
    'Description', p_Description_b4c318d0c80c,
    'IsRequired', p_IsRequired_b4c318d0c80c,
    'MediaModality', p_MediaModality_b4c318d0c80c,
    'LogValue', p_LogValue_b4c318d0c80c,
    'ValueSchema', p_ValueSchema_b4c318d0c80c
  ));
    ELSE
      PERFORM "${mjSchema}"."spUpdateActionParam"(p_ID := p_ID_b4c318d0c80c, p_ActionID := p_ActionID_b4c318d0c80c, p_Name := p_Name_b4c318d0c80c, p_DefaultValue := p_DefaultValue_b4c318d0c80c, p_DefaultValue_Clear := TRUE, p_Type := p_Type_b4c318d0c80c, p_ValueType := p_ValueType_b4c318d0c80c, p_IsArray := p_IsArray_b4c318d0c80c, p_Description := p_Description_b4c318d0c80c, p_IsRequired := p_IsRequired_b4c318d0c80c, p_MediaModality := p_MediaModality_b4c318d0c80c, p_MediaModality_Clear := TRUE, p_LogValue := p_LogValue_b4c318d0c80c, p_ValueSchema := p_ValueSchema_b4c318d0c80c, p_ValueSchema_Clear := TRUE);
    END IF;
  END IF;
END $mj$;

-- Save MJ: Action Params (core SP call only)
DO $mj$
DECLARE
  p_ID_70c7fcf9b20d UUID;
  p_ActionID_70c7fcf9b20d UUID;
  p_Name_70c7fcf9b20d VARCHAR(255);
  p_DefaultValue_70c7fcf9b20d TEXT;
  p_Type_70c7fcf9b20d CHAR(10);
  p_ValueType_70c7fcf9b20d VARCHAR(30);
  p_IsArray_70c7fcf9b20d BOOLEAN;
  p_Description_70c7fcf9b20d TEXT;
  p_IsRequired_70c7fcf9b20d BOOLEAN;
  p_MediaModality_70c7fcf9b20d VARCHAR(20);
  p_LogValue_70c7fcf9b20d BOOLEAN;
  p_ValueSchema_70c7fcf9b20d TEXT;
BEGIN
  p_ID_70c7fcf9b20d := '915294F3-4365-44E8-B277-5DB62B4DE19D';
  p_ActionID_70c7fcf9b20d := '7F0A0002-A1B2-4C3D-8E4F-000000000002';
  p_Name_70c7fcf9b20d := 'PublishImmediately';
  p_Type_70c7fcf9b20d := 'Input';
  p_ValueType_70c7fcf9b20d := 'Scalar';
  p_IsArray_70c7fcf9b20d := FALSE;
  p_Description_70c7fcf9b20d := 'Publish the form as soon as it is built, in the same transaction: the caller gets a published form (version 1) or, if the publish is refused, no form at all. Default false leaves a draft. Must be true or false; any other value is refused.';
  p_IsRequired_70c7fcf9b20d := FALSE;
  p_LogValue_70c7fcf9b20d := TRUE;
  IF NOT EXISTS (SELECT 1 FROM "${mjSchema}"."ActionParam" WHERE "ID" = p_ID_70c7fcf9b20d) THEN
    IF EXISTS (
      SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
       WHERE n.nspname = '${mjSchema}' AND p.proname = 'spCreateActionParam'
         AND p.pronargs = 1 AND p.proargtypes[0] = 'jsonb'::regtype
    ) THEN
      PERFORM "${mjSchema}"."spCreateActionParam"(p_data := jsonb_build_object(
    'ID', p_ID_70c7fcf9b20d,
    'ActionID', p_ActionID_70c7fcf9b20d,
    'Name', p_Name_70c7fcf9b20d,
    'DefaultValue', p_DefaultValue_70c7fcf9b20d,
    'Type', p_Type_70c7fcf9b20d,
    'ValueType', p_ValueType_70c7fcf9b20d,
    'IsArray', p_IsArray_70c7fcf9b20d,
    'Description', p_Description_70c7fcf9b20d,
    'IsRequired', p_IsRequired_70c7fcf9b20d,
    'MediaModality', p_MediaModality_70c7fcf9b20d,
    'LogValue', p_LogValue_70c7fcf9b20d,
    'ValueSchema', p_ValueSchema_70c7fcf9b20d
  ));
    ELSE
      PERFORM "${mjSchema}"."spCreateActionParam"(p_ID := p_ID_70c7fcf9b20d, p_ActionID := p_ActionID_70c7fcf9b20d, p_Name := p_Name_70c7fcf9b20d, p_DefaultValue := p_DefaultValue_70c7fcf9b20d, p_DefaultValue_Clear := TRUE, p_Type := p_Type_70c7fcf9b20d, p_ValueType := p_ValueType_70c7fcf9b20d, p_IsArray := p_IsArray_70c7fcf9b20d, p_Description := p_Description_70c7fcf9b20d, p_IsRequired := p_IsRequired_70c7fcf9b20d, p_MediaModality := p_MediaModality_70c7fcf9b20d, p_MediaModality_Clear := TRUE, p_LogValue := p_LogValue_70c7fcf9b20d, p_ValueSchema := p_ValueSchema_70c7fcf9b20d, p_ValueSchema_Clear := TRUE);
    END IF;
  ELSE
    IF EXISTS (
      SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
       WHERE n.nspname = '${mjSchema}' AND p.proname = 'spUpdateActionParam'
         AND p.pronargs = 1 AND p.proargtypes[0] = 'jsonb'::regtype
    ) THEN
      PERFORM "${mjSchema}"."spUpdateActionParam"(p_data := jsonb_build_object(
    'ID', p_ID_70c7fcf9b20d,
    'ActionID', p_ActionID_70c7fcf9b20d,
    'Name', p_Name_70c7fcf9b20d,
    'DefaultValue', p_DefaultValue_70c7fcf9b20d,
    'Type', p_Type_70c7fcf9b20d,
    'ValueType', p_ValueType_70c7fcf9b20d,
    'IsArray', p_IsArray_70c7fcf9b20d,
    'Description', p_Description_70c7fcf9b20d,
    'IsRequired', p_IsRequired_70c7fcf9b20d,
    'MediaModality', p_MediaModality_70c7fcf9b20d,
    'LogValue', p_LogValue_70c7fcf9b20d,
    'ValueSchema', p_ValueSchema_70c7fcf9b20d
  ));
    ELSE
      PERFORM "${mjSchema}"."spUpdateActionParam"(p_ID := p_ID_70c7fcf9b20d, p_ActionID := p_ActionID_70c7fcf9b20d, p_Name := p_Name_70c7fcf9b20d, p_DefaultValue := p_DefaultValue_70c7fcf9b20d, p_DefaultValue_Clear := TRUE, p_Type := p_Type_70c7fcf9b20d, p_ValueType := p_ValueType_70c7fcf9b20d, p_IsArray := p_IsArray_70c7fcf9b20d, p_Description := p_Description_70c7fcf9b20d, p_IsRequired := p_IsRequired_70c7fcf9b20d, p_MediaModality := p_MediaModality_70c7fcf9b20d, p_MediaModality_Clear := TRUE, p_LogValue := p_LogValue_70c7fcf9b20d, p_ValueSchema := p_ValueSchema_70c7fcf9b20d, p_ValueSchema_Clear := TRUE);
    END IF;
  END IF;
END $mj$;

-- Save MJ: Action Result Codes (core SP call only)
DO $mj$
DECLARE
  p_ID_177f9af9d264 UUID;
  p_ActionID_177f9af9d264 UUID;
  p_ResultCode_177f9af9d264 VARCHAR(255);
  p_IsSuccess_177f9af9d264 BOOLEAN;
  p_Description_177f9af9d264 TEXT;
BEGIN
  p_ID_177f9af9d264 := '2BE58582-9AC8-43D6-B84A-A08991911AA6';
  p_ActionID_177f9af9d264 := '7F0A0003-A1B2-4C3D-8E4F-000000000003';
  p_ResultCode_177f9af9d264 := 'SUCCESS';
  p_IsSuccess_177f9af9d264 := TRUE;
  p_Description_177f9af9d264 := 'The action completed and did its work.';
  IF NOT EXISTS (SELECT 1 FROM "${mjSchema}"."ActionResultCode" WHERE "ID" = p_ID_177f9af9d264) THEN
    IF EXISTS (
      SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
       WHERE n.nspname = '${mjSchema}' AND p.proname = 'spCreateActionResultCode'
         AND p.pronargs = 1 AND p.proargtypes[0] = 'jsonb'::regtype
    ) THEN
      PERFORM "${mjSchema}"."spCreateActionResultCode"(p_data := jsonb_build_object(
    'ID', p_ID_177f9af9d264,
    'ActionID', p_ActionID_177f9af9d264,
    'ResultCode', p_ResultCode_177f9af9d264,
    'IsSuccess', p_IsSuccess_177f9af9d264,
    'Description', p_Description_177f9af9d264
  ));
    ELSE
      PERFORM "${mjSchema}"."spCreateActionResultCode"(p_ID := p_ID_177f9af9d264, p_ActionID := p_ActionID_177f9af9d264, p_ResultCode := p_ResultCode_177f9af9d264, p_IsSuccess := p_IsSuccess_177f9af9d264, p_Description := p_Description_177f9af9d264);
    END IF;
  ELSE
    IF EXISTS (
      SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
       WHERE n.nspname = '${mjSchema}' AND p.proname = 'spUpdateActionResultCode'
         AND p.pronargs = 1 AND p.proargtypes[0] = 'jsonb'::regtype
    ) THEN
      PERFORM "${mjSchema}"."spUpdateActionResultCode"(p_data := jsonb_build_object(
    'ID', p_ID_177f9af9d264,
    'ActionID', p_ActionID_177f9af9d264,
    'ResultCode', p_ResultCode_177f9af9d264,
    'IsSuccess', p_IsSuccess_177f9af9d264,
    'Description', p_Description_177f9af9d264
  ));
    ELSE
      PERFORM "${mjSchema}"."spUpdateActionResultCode"(p_ID := p_ID_177f9af9d264, p_ActionID := p_ActionID_177f9af9d264, p_ResultCode := p_ResultCode_177f9af9d264, p_IsSuccess := p_IsSuccess_177f9af9d264, p_Description := p_Description_177f9af9d264);
    END IF;
  END IF;
END $mj$;

-- Save MJ: Action Result Codes (core SP call only)
DO $mj$
DECLARE
  p_ID_7326d969a7d9 UUID;
  p_ActionID_7326d969a7d9 UUID;
  p_ResultCode_7326d969a7d9 VARCHAR(255);
  p_IsSuccess_7326d969a7d9 BOOLEAN;
  p_Description_7326d969a7d9 TEXT;
BEGIN
  p_ID_7326d969a7d9 := '5EA57777-B89D-48BF-8C41-8651E680BC4C';
  p_ActionID_7326d969a7d9 := '7F0A0003-A1B2-4C3D-8E4F-000000000003';
  p_ResultCode_7326d969a7d9 := 'SKIPPED';
  p_IsSuccess_7326d969a7d9 := TRUE;
  p_Description_7326d969a7d9 := 'Nothing to do for this response, so the action intentionally did nothing.';
  IF NOT EXISTS (SELECT 1 FROM "${mjSchema}"."ActionResultCode" WHERE "ID" = p_ID_7326d969a7d9) THEN
    IF EXISTS (
      SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
       WHERE n.nspname = '${mjSchema}' AND p.proname = 'spCreateActionResultCode'
         AND p.pronargs = 1 AND p.proargtypes[0] = 'jsonb'::regtype
    ) THEN
      PERFORM "${mjSchema}"."spCreateActionResultCode"(p_data := jsonb_build_object(
    'ID', p_ID_7326d969a7d9,
    'ActionID', p_ActionID_7326d969a7d9,
    'ResultCode', p_ResultCode_7326d969a7d9,
    'IsSuccess', p_IsSuccess_7326d969a7d9,
    'Description', p_Description_7326d969a7d9
  ));
    ELSE
      PERFORM "${mjSchema}"."spCreateActionResultCode"(p_ID := p_ID_7326d969a7d9, p_ActionID := p_ActionID_7326d969a7d9, p_ResultCode := p_ResultCode_7326d969a7d9, p_IsSuccess := p_IsSuccess_7326d969a7d9, p_Description := p_Description_7326d969a7d9);
    END IF;
  ELSE
    IF EXISTS (
      SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
       WHERE n.nspname = '${mjSchema}' AND p.proname = 'spUpdateActionResultCode'
         AND p.pronargs = 1 AND p.proargtypes[0] = 'jsonb'::regtype
    ) THEN
      PERFORM "${mjSchema}"."spUpdateActionResultCode"(p_data := jsonb_build_object(
    'ID', p_ID_7326d969a7d9,
    'ActionID', p_ActionID_7326d969a7d9,
    'ResultCode', p_ResultCode_7326d969a7d9,
    'IsSuccess', p_IsSuccess_7326d969a7d9,
    'Description', p_Description_7326d969a7d9
  ));
    ELSE
      PERFORM "${mjSchema}"."spUpdateActionResultCode"(p_ID := p_ID_7326d969a7d9, p_ActionID := p_ActionID_7326d969a7d9, p_ResultCode := p_ResultCode_7326d969a7d9, p_IsSuccess := p_IsSuccess_7326d969a7d9, p_Description := p_Description_7326d969a7d9);
    END IF;
  END IF;
END $mj$;

-- Save MJ: Action Result Codes (core SP call only)
DO $mj$
DECLARE
  p_ID_48f8f7564405 UUID;
  p_ActionID_48f8f7564405 UUID;
  p_ResultCode_48f8f7564405 VARCHAR(255);
  p_IsSuccess_48f8f7564405 BOOLEAN;
  p_Description_48f8f7564405 TEXT;
BEGIN
  p_ID_48f8f7564405 := '5D85B493-EB91-4F8C-9D6B-542422C6B382';
  p_ActionID_48f8f7564405 := '7F0A0003-A1B2-4C3D-8E4F-000000000003';
  p_ResultCode_48f8f7564405 := 'MISSING_PARAMETERS';
  p_IsSuccess_48f8f7564405 := FALSE;
  p_Description_48f8f7564405 := 'The required FormResponseID parameter was not provided.';
  IF NOT EXISTS (SELECT 1 FROM "${mjSchema}"."ActionResultCode" WHERE "ID" = p_ID_48f8f7564405) THEN
    IF EXISTS (
      SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
       WHERE n.nspname = '${mjSchema}' AND p.proname = 'spCreateActionResultCode'
         AND p.pronargs = 1 AND p.proargtypes[0] = 'jsonb'::regtype
    ) THEN
      PERFORM "${mjSchema}"."spCreateActionResultCode"(p_data := jsonb_build_object(
    'ID', p_ID_48f8f7564405,
    'ActionID', p_ActionID_48f8f7564405,
    'ResultCode', p_ResultCode_48f8f7564405,
    'IsSuccess', p_IsSuccess_48f8f7564405,
    'Description', p_Description_48f8f7564405
  ));
    ELSE
      PERFORM "${mjSchema}"."spCreateActionResultCode"(p_ID := p_ID_48f8f7564405, p_ActionID := p_ActionID_48f8f7564405, p_ResultCode := p_ResultCode_48f8f7564405, p_IsSuccess := p_IsSuccess_48f8f7564405, p_Description := p_Description_48f8f7564405);
    END IF;
  ELSE
    IF EXISTS (
      SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
       WHERE n.nspname = '${mjSchema}' AND p.proname = 'spUpdateActionResultCode'
         AND p.pronargs = 1 AND p.proargtypes[0] = 'jsonb'::regtype
    ) THEN
      PERFORM "${mjSchema}"."spUpdateActionResultCode"(p_data := jsonb_build_object(
    'ID', p_ID_48f8f7564405,
    'ActionID', p_ActionID_48f8f7564405,
    'ResultCode', p_ResultCode_48f8f7564405,
    'IsSuccess', p_IsSuccess_48f8f7564405,
    'Description', p_Description_48f8f7564405
  ));
    ELSE
      PERFORM "${mjSchema}"."spUpdateActionResultCode"(p_ID := p_ID_48f8f7564405, p_ActionID := p_ActionID_48f8f7564405, p_ResultCode := p_ResultCode_48f8f7564405, p_IsSuccess := p_IsSuccess_48f8f7564405, p_Description := p_Description_48f8f7564405);
    END IF;
  END IF;
END $mj$;

-- Save MJ: Action Result Codes (core SP call only)
DO $mj$
DECLARE
  p_ID_834f6efe9f34 UUID;
  p_ActionID_834f6efe9f34 UUID;
  p_ResultCode_834f6efe9f34 VARCHAR(255);
  p_IsSuccess_834f6efe9f34 BOOLEAN;
  p_Description_834f6efe9f34 TEXT;
BEGIN
  p_ID_834f6efe9f34 := '9CACC2AC-DCE3-46AE-ADBB-677D45760B6B';
  p_ActionID_834f6efe9f34 := '7F0A0003-A1B2-4C3D-8E4F-000000000003';
  p_ResultCode_834f6efe9f34 := 'ENTITY_CLASS_UNREGISTERED';
  p_IsSuccess_834f6efe9f34 := FALSE;
  p_Description_834f6efe9f34 := 'A sibling-app entity class the action needs is not registered in this process (the host did not load that app''s server package).';
  IF NOT EXISTS (SELECT 1 FROM "${mjSchema}"."ActionResultCode" WHERE "ID" = p_ID_834f6efe9f34) THEN
    IF EXISTS (
      SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
       WHERE n.nspname = '${mjSchema}' AND p.proname = 'spCreateActionResultCode'
         AND p.pronargs = 1 AND p.proargtypes[0] = 'jsonb'::regtype
    ) THEN
      PERFORM "${mjSchema}"."spCreateActionResultCode"(p_data := jsonb_build_object(
    'ID', p_ID_834f6efe9f34,
    'ActionID', p_ActionID_834f6efe9f34,
    'ResultCode', p_ResultCode_834f6efe9f34,
    'IsSuccess', p_IsSuccess_834f6efe9f34,
    'Description', p_Description_834f6efe9f34
  ));
    ELSE
      PERFORM "${mjSchema}"."spCreateActionResultCode"(p_ID := p_ID_834f6efe9f34, p_ActionID := p_ActionID_834f6efe9f34, p_ResultCode := p_ResultCode_834f6efe9f34, p_IsSuccess := p_IsSuccess_834f6efe9f34, p_Description := p_Description_834f6efe9f34);
    END IF;
  ELSE
    IF EXISTS (
      SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
       WHERE n.nspname = '${mjSchema}' AND p.proname = 'spUpdateActionResultCode'
         AND p.pronargs = 1 AND p.proargtypes[0] = 'jsonb'::regtype
    ) THEN
      PERFORM "${mjSchema}"."spUpdateActionResultCode"(p_data := jsonb_build_object(
    'ID', p_ID_834f6efe9f34,
    'ActionID', p_ActionID_834f6efe9f34,
    'ResultCode', p_ResultCode_834f6efe9f34,
    'IsSuccess', p_IsSuccess_834f6efe9f34,
    'Description', p_Description_834f6efe9f34
  ));
    ELSE
      PERFORM "${mjSchema}"."spUpdateActionResultCode"(p_ID := p_ID_834f6efe9f34, p_ActionID := p_ActionID_834f6efe9f34, p_ResultCode := p_ResultCode_834f6efe9f34, p_IsSuccess := p_IsSuccess_834f6efe9f34, p_Description := p_Description_834f6efe9f34);
    END IF;
  END IF;
END $mj$;

-- Save MJ: Action Result Codes (core SP call only)
DO $mj$
DECLARE
  p_ID_2688e093400b UUID;
  p_ActionID_2688e093400b UUID;
  p_ResultCode_2688e093400b VARCHAR(255);
  p_IsSuccess_2688e093400b BOOLEAN;
  p_Description_2688e093400b TEXT;
BEGIN
  p_ID_2688e093400b := '11F61C38-E1F8-413B-867B-01054E751308';
  p_ActionID_2688e093400b := '7F0A0003-A1B2-4C3D-8E4F-000000000003';
  p_ResultCode_2688e093400b := 'RESPONSE_LOAD_FAILED';
  p_IsSuccess_2688e093400b := FALSE;
  p_Description_2688e093400b := 'The FormResponse could not be loaded.';
  IF NOT EXISTS (SELECT 1 FROM "${mjSchema}"."ActionResultCode" WHERE "ID" = p_ID_2688e093400b) THEN
    IF EXISTS (
      SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
       WHERE n.nspname = '${mjSchema}' AND p.proname = 'spCreateActionResultCode'
         AND p.pronargs = 1 AND p.proargtypes[0] = 'jsonb'::regtype
    ) THEN
      PERFORM "${mjSchema}"."spCreateActionResultCode"(p_data := jsonb_build_object(
    'ID', p_ID_2688e093400b,
    'ActionID', p_ActionID_2688e093400b,
    'ResultCode', p_ResultCode_2688e093400b,
    'IsSuccess', p_IsSuccess_2688e093400b,
    'Description', p_Description_2688e093400b
  ));
    ELSE
      PERFORM "${mjSchema}"."spCreateActionResultCode"(p_ID := p_ID_2688e093400b, p_ActionID := p_ActionID_2688e093400b, p_ResultCode := p_ResultCode_2688e093400b, p_IsSuccess := p_IsSuccess_2688e093400b, p_Description := p_Description_2688e093400b);
    END IF;
  ELSE
    IF EXISTS (
      SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
       WHERE n.nspname = '${mjSchema}' AND p.proname = 'spUpdateActionResultCode'
         AND p.pronargs = 1 AND p.proargtypes[0] = 'jsonb'::regtype
    ) THEN
      PERFORM "${mjSchema}"."spUpdateActionResultCode"(p_data := jsonb_build_object(
    'ID', p_ID_2688e093400b,
    'ActionID', p_ActionID_2688e093400b,
    'ResultCode', p_ResultCode_2688e093400b,
    'IsSuccess', p_IsSuccess_2688e093400b,
    'Description', p_Description_2688e093400b
  ));
    ELSE
      PERFORM "${mjSchema}"."spUpdateActionResultCode"(p_ID := p_ID_2688e093400b, p_ActionID := p_ActionID_2688e093400b, p_ResultCode := p_ResultCode_2688e093400b, p_IsSuccess := p_IsSuccess_2688e093400b, p_Description := p_Description_2688e093400b);
    END IF;
  END IF;
END $mj$;

-- Save MJ: Action Result Codes (core SP call only)
DO $mj$
DECLARE
  p_ID_4ed29dcfab6a UUID;
  p_ActionID_4ed29dcfab6a UUID;
  p_ResultCode_4ed29dcfab6a VARCHAR(255);
  p_IsSuccess_4ed29dcfab6a BOOLEAN;
  p_Description_4ed29dcfab6a TEXT;
BEGIN
  p_ID_4ed29dcfab6a := '5950F3C6-C5FB-4F59-8364-A7713533D38B';
  p_ActionID_4ed29dcfab6a := '7F0A0003-A1B2-4C3D-8E4F-000000000003';
  p_ResultCode_4ed29dcfab6a := 'PERSON_LOOKUP_FAILED';
  p_IsSuccess_4ed29dcfab6a := FALSE;
  p_Description_4ed29dcfab6a := 'The Person records could not be read to match the respondent.';
  IF NOT EXISTS (SELECT 1 FROM "${mjSchema}"."ActionResultCode" WHERE "ID" = p_ID_4ed29dcfab6a) THEN
    IF EXISTS (
      SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
       WHERE n.nspname = '${mjSchema}' AND p.proname = 'spCreateActionResultCode'
         AND p.pronargs = 1 AND p.proargtypes[0] = 'jsonb'::regtype
    ) THEN
      PERFORM "${mjSchema}"."spCreateActionResultCode"(p_data := jsonb_build_object(
    'ID', p_ID_4ed29dcfab6a,
    'ActionID', p_ActionID_4ed29dcfab6a,
    'ResultCode', p_ResultCode_4ed29dcfab6a,
    'IsSuccess', p_IsSuccess_4ed29dcfab6a,
    'Description', p_Description_4ed29dcfab6a
  ));
    ELSE
      PERFORM "${mjSchema}"."spCreateActionResultCode"(p_ID := p_ID_4ed29dcfab6a, p_ActionID := p_ActionID_4ed29dcfab6a, p_ResultCode := p_ResultCode_4ed29dcfab6a, p_IsSuccess := p_IsSuccess_4ed29dcfab6a, p_Description := p_Description_4ed29dcfab6a);
    END IF;
  ELSE
    IF EXISTS (
      SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
       WHERE n.nspname = '${mjSchema}' AND p.proname = 'spUpdateActionResultCode'
         AND p.pronargs = 1 AND p.proargtypes[0] = 'jsonb'::regtype
    ) THEN
      PERFORM "${mjSchema}"."spUpdateActionResultCode"(p_data := jsonb_build_object(
    'ID', p_ID_4ed29dcfab6a,
    'ActionID', p_ActionID_4ed29dcfab6a,
    'ResultCode', p_ResultCode_4ed29dcfab6a,
    'IsSuccess', p_IsSuccess_4ed29dcfab6a,
    'Description', p_Description_4ed29dcfab6a
  ));
    ELSE
      PERFORM "${mjSchema}"."spUpdateActionResultCode"(p_ID := p_ID_4ed29dcfab6a, p_ActionID := p_ActionID_4ed29dcfab6a, p_ResultCode := p_ResultCode_4ed29dcfab6a, p_IsSuccess := p_IsSuccess_4ed29dcfab6a, p_Description := p_Description_4ed29dcfab6a);
    END IF;
  END IF;
END $mj$;

-- Save MJ: Action Result Codes (core SP call only)
DO $mj$
DECLARE
  p_ID_d3678adb5b1b UUID;
  p_ActionID_d3678adb5b1b UUID;
  p_ResultCode_d3678adb5b1b VARCHAR(255);
  p_IsSuccess_d3678adb5b1b BOOLEAN;
  p_Description_d3678adb5b1b TEXT;
BEGIN
  p_ID_d3678adb5b1b := '7432A8EC-A31F-4D03-98A2-EDEBB722BBFF';
  p_ActionID_d3678adb5b1b := '7F0A0003-A1B2-4C3D-8E4F-000000000003';
  p_ResultCode_d3678adb5b1b := 'PERSON_SAVE_FAILED';
  p_IsSuccess_d3678adb5b1b := FALSE;
  p_Description_d3678adb5b1b := 'The new Person record could not be saved.';
  IF NOT EXISTS (SELECT 1 FROM "${mjSchema}"."ActionResultCode" WHERE "ID" = p_ID_d3678adb5b1b) THEN
    IF EXISTS (
      SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
       WHERE n.nspname = '${mjSchema}' AND p.proname = 'spCreateActionResultCode'
         AND p.pronargs = 1 AND p.proargtypes[0] = 'jsonb'::regtype
    ) THEN
      PERFORM "${mjSchema}"."spCreateActionResultCode"(p_data := jsonb_build_object(
    'ID', p_ID_d3678adb5b1b,
    'ActionID', p_ActionID_d3678adb5b1b,
    'ResultCode', p_ResultCode_d3678adb5b1b,
    'IsSuccess', p_IsSuccess_d3678adb5b1b,
    'Description', p_Description_d3678adb5b1b
  ));
    ELSE
      PERFORM "${mjSchema}"."spCreateActionResultCode"(p_ID := p_ID_d3678adb5b1b, p_ActionID := p_ActionID_d3678adb5b1b, p_ResultCode := p_ResultCode_d3678adb5b1b, p_IsSuccess := p_IsSuccess_d3678adb5b1b, p_Description := p_Description_d3678adb5b1b);
    END IF;
  ELSE
    IF EXISTS (
      SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
       WHERE n.nspname = '${mjSchema}' AND p.proname = 'spUpdateActionResultCode'
         AND p.pronargs = 1 AND p.proargtypes[0] = 'jsonb'::regtype
    ) THEN
      PERFORM "${mjSchema}"."spUpdateActionResultCode"(p_data := jsonb_build_object(
    'ID', p_ID_d3678adb5b1b,
    'ActionID', p_ActionID_d3678adb5b1b,
    'ResultCode', p_ResultCode_d3678adb5b1b,
    'IsSuccess', p_IsSuccess_d3678adb5b1b,
    'Description', p_Description_d3678adb5b1b
  ));
    ELSE
      PERFORM "${mjSchema}"."spUpdateActionResultCode"(p_ID := p_ID_d3678adb5b1b, p_ActionID := p_ActionID_d3678adb5b1b, p_ResultCode := p_ResultCode_d3678adb5b1b, p_IsSuccess := p_IsSuccess_d3678adb5b1b, p_Description := p_Description_d3678adb5b1b);
    END IF;
  END IF;
END $mj$;

-- Save MJ: Action Result Codes (core SP call only)
DO $mj$
DECLARE
  p_ID_665e1aebf4c4 UUID;
  p_ActionID_665e1aebf4c4 UUID;
  p_ResultCode_665e1aebf4c4 VARCHAR(255);
  p_IsSuccess_665e1aebf4c4 BOOLEAN;
  p_Description_665e1aebf4c4 TEXT;
BEGIN
  p_ID_665e1aebf4c4 := '08AECF9C-7951-4404-B9C3-62AFF51148ED';
  p_ActionID_665e1aebf4c4 := '7F0A0003-A1B2-4C3D-8E4F-000000000003';
  p_ResultCode_665e1aebf4c4 := 'RESPONSE_SAVE_FAILED';
  p_IsSuccess_665e1aebf4c4 := FALSE;
  p_Description_665e1aebf4c4 := 'The Person was resolved but FormResponse.RespondentPersonID could not be saved.';
  IF NOT EXISTS (SELECT 1 FROM "${mjSchema}"."ActionResultCode" WHERE "ID" = p_ID_665e1aebf4c4) THEN
    IF EXISTS (
      SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
       WHERE n.nspname = '${mjSchema}' AND p.proname = 'spCreateActionResultCode'
         AND p.pronargs = 1 AND p.proargtypes[0] = 'jsonb'::regtype
    ) THEN
      PERFORM "${mjSchema}"."spCreateActionResultCode"(p_data := jsonb_build_object(
    'ID', p_ID_665e1aebf4c4,
    'ActionID', p_ActionID_665e1aebf4c4,
    'ResultCode', p_ResultCode_665e1aebf4c4,
    'IsSuccess', p_IsSuccess_665e1aebf4c4,
    'Description', p_Description_665e1aebf4c4
  ));
    ELSE
      PERFORM "${mjSchema}"."spCreateActionResultCode"(p_ID := p_ID_665e1aebf4c4, p_ActionID := p_ActionID_665e1aebf4c4, p_ResultCode := p_ResultCode_665e1aebf4c4, p_IsSuccess := p_IsSuccess_665e1aebf4c4, p_Description := p_Description_665e1aebf4c4);
    END IF;
  ELSE
    IF EXISTS (
      SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
       WHERE n.nspname = '${mjSchema}' AND p.proname = 'spUpdateActionResultCode'
         AND p.pronargs = 1 AND p.proargtypes[0] = 'jsonb'::regtype
    ) THEN
      PERFORM "${mjSchema}"."spUpdateActionResultCode"(p_data := jsonb_build_object(
    'ID', p_ID_665e1aebf4c4,
    'ActionID', p_ActionID_665e1aebf4c4,
    'ResultCode', p_ResultCode_665e1aebf4c4,
    'IsSuccess', p_IsSuccess_665e1aebf4c4,
    'Description', p_Description_665e1aebf4c4
  ));
    ELSE
      PERFORM "${mjSchema}"."spUpdateActionResultCode"(p_ID := p_ID_665e1aebf4c4, p_ActionID := p_ActionID_665e1aebf4c4, p_ResultCode := p_ResultCode_665e1aebf4c4, p_IsSuccess := p_IsSuccess_665e1aebf4c4, p_Description := p_Description_665e1aebf4c4);
    END IF;
  END IF;
END $mj$;

-- Save MJ: Action Result Codes (core SP call only)
DO $mj$
DECLARE
  p_ID_bb6a734bdaf8 UUID;
  p_ActionID_bb6a734bdaf8 UUID;
  p_ResultCode_bb6a734bdaf8 VARCHAR(255);
  p_IsSuccess_bb6a734bdaf8 BOOLEAN;
  p_Description_bb6a734bdaf8 TEXT;
BEGIN
  p_ID_bb6a734bdaf8 := '41599C79-6164-4098-905A-90B4D3E66680';
  p_ActionID_bb6a734bdaf8 := '7F0A0004-A1B2-4C3D-8E4F-000000000004';
  p_ResultCode_bb6a734bdaf8 := 'SUCCESS';
  p_IsSuccess_bb6a734bdaf8 := TRUE;
  p_Description_bb6a734bdaf8 := 'The action completed and did its work.';
  IF NOT EXISTS (SELECT 1 FROM "${mjSchema}"."ActionResultCode" WHERE "ID" = p_ID_bb6a734bdaf8) THEN
    IF EXISTS (
      SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
       WHERE n.nspname = '${mjSchema}' AND p.proname = 'spCreateActionResultCode'
         AND p.pronargs = 1 AND p.proargtypes[0] = 'jsonb'::regtype
    ) THEN
      PERFORM "${mjSchema}"."spCreateActionResultCode"(p_data := jsonb_build_object(
    'ID', p_ID_bb6a734bdaf8,
    'ActionID', p_ActionID_bb6a734bdaf8,
    'ResultCode', p_ResultCode_bb6a734bdaf8,
    'IsSuccess', p_IsSuccess_bb6a734bdaf8,
    'Description', p_Description_bb6a734bdaf8
  ));
    ELSE
      PERFORM "${mjSchema}"."spCreateActionResultCode"(p_ID := p_ID_bb6a734bdaf8, p_ActionID := p_ActionID_bb6a734bdaf8, p_ResultCode := p_ResultCode_bb6a734bdaf8, p_IsSuccess := p_IsSuccess_bb6a734bdaf8, p_Description := p_Description_bb6a734bdaf8);
    END IF;
  ELSE
    IF EXISTS (
      SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
       WHERE n.nspname = '${mjSchema}' AND p.proname = 'spUpdateActionResultCode'
         AND p.pronargs = 1 AND p.proargtypes[0] = 'jsonb'::regtype
    ) THEN
      PERFORM "${mjSchema}"."spUpdateActionResultCode"(p_data := jsonb_build_object(
    'ID', p_ID_bb6a734bdaf8,
    'ActionID', p_ActionID_bb6a734bdaf8,
    'ResultCode', p_ResultCode_bb6a734bdaf8,
    'IsSuccess', p_IsSuccess_bb6a734bdaf8,
    'Description', p_Description_bb6a734bdaf8
  ));
    ELSE
      PERFORM "${mjSchema}"."spUpdateActionResultCode"(p_ID := p_ID_bb6a734bdaf8, p_ActionID := p_ActionID_bb6a734bdaf8, p_ResultCode := p_ResultCode_bb6a734bdaf8, p_IsSuccess := p_IsSuccess_bb6a734bdaf8, p_Description := p_Description_bb6a734bdaf8);
    END IF;
  END IF;
END $mj$;

-- Save MJ: Action Result Codes (core SP call only)
DO $mj$
DECLARE
  p_ID_290ac6f3c9e2 UUID;
  p_ActionID_290ac6f3c9e2 UUID;
  p_ResultCode_290ac6f3c9e2 VARCHAR(255);
  p_IsSuccess_290ac6f3c9e2 BOOLEAN;
  p_Description_290ac6f3c9e2 TEXT;
BEGIN
  p_ID_290ac6f3c9e2 := '476C38A7-DFC5-4F6F-AD49-573F1CBB85D3';
  p_ActionID_290ac6f3c9e2 := '7F0A0004-A1B2-4C3D-8E4F-000000000004';
  p_ResultCode_290ac6f3c9e2 := 'SKIPPED';
  p_IsSuccess_290ac6f3c9e2 := TRUE;
  p_Description_290ac6f3c9e2 := 'Nothing to do for this response, so the action intentionally did nothing.';
  IF NOT EXISTS (SELECT 1 FROM "${mjSchema}"."ActionResultCode" WHERE "ID" = p_ID_290ac6f3c9e2) THEN
    IF EXISTS (
      SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
       WHERE n.nspname = '${mjSchema}' AND p.proname = 'spCreateActionResultCode'
         AND p.pronargs = 1 AND p.proargtypes[0] = 'jsonb'::regtype
    ) THEN
      PERFORM "${mjSchema}"."spCreateActionResultCode"(p_data := jsonb_build_object(
    'ID', p_ID_290ac6f3c9e2,
    'ActionID', p_ActionID_290ac6f3c9e2,
    'ResultCode', p_ResultCode_290ac6f3c9e2,
    'IsSuccess', p_IsSuccess_290ac6f3c9e2,
    'Description', p_Description_290ac6f3c9e2
  ));
    ELSE
      PERFORM "${mjSchema}"."spCreateActionResultCode"(p_ID := p_ID_290ac6f3c9e2, p_ActionID := p_ActionID_290ac6f3c9e2, p_ResultCode := p_ResultCode_290ac6f3c9e2, p_IsSuccess := p_IsSuccess_290ac6f3c9e2, p_Description := p_Description_290ac6f3c9e2);
    END IF;
  ELSE
    IF EXISTS (
      SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
       WHERE n.nspname = '${mjSchema}' AND p.proname = 'spUpdateActionResultCode'
         AND p.pronargs = 1 AND p.proargtypes[0] = 'jsonb'::regtype
    ) THEN
      PERFORM "${mjSchema}"."spUpdateActionResultCode"(p_data := jsonb_build_object(
    'ID', p_ID_290ac6f3c9e2,
    'ActionID', p_ActionID_290ac6f3c9e2,
    'ResultCode', p_ResultCode_290ac6f3c9e2,
    'IsSuccess', p_IsSuccess_290ac6f3c9e2,
    'Description', p_Description_290ac6f3c9e2
  ));
    ELSE
      PERFORM "${mjSchema}"."spUpdateActionResultCode"(p_ID := p_ID_290ac6f3c9e2, p_ActionID := p_ActionID_290ac6f3c9e2, p_ResultCode := p_ResultCode_290ac6f3c9e2, p_IsSuccess := p_IsSuccess_290ac6f3c9e2, p_Description := p_Description_290ac6f3c9e2);
    END IF;
  END IF;
END $mj$;

-- Save MJ: Action Result Codes (core SP call only)
DO $mj$
DECLARE
  p_ID_1a93e865574d UUID;
  p_ActionID_1a93e865574d UUID;
  p_ResultCode_1a93e865574d VARCHAR(255);
  p_IsSuccess_1a93e865574d BOOLEAN;
  p_Description_1a93e865574d TEXT;
BEGIN
  p_ID_1a93e865574d := '1789ADFE-2CA8-4B6D-922C-D5E80DF183DF';
  p_ActionID_1a93e865574d := '7F0A0004-A1B2-4C3D-8E4F-000000000004';
  p_ResultCode_1a93e865574d := 'NOT_SENT';
  p_IsSuccess_1a93e865574d := TRUE;
  p_Description_1a93e865574d := 'The action succeeded but sent nothing: the configured sender declined or could not deliver the email (the default logging sender never delivers).';
  IF NOT EXISTS (SELECT 1 FROM "${mjSchema}"."ActionResultCode" WHERE "ID" = p_ID_1a93e865574d) THEN
    IF EXISTS (
      SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
       WHERE n.nspname = '${mjSchema}' AND p.proname = 'spCreateActionResultCode'
         AND p.pronargs = 1 AND p.proargtypes[0] = 'jsonb'::regtype
    ) THEN
      PERFORM "${mjSchema}"."spCreateActionResultCode"(p_data := jsonb_build_object(
    'ID', p_ID_1a93e865574d,
    'ActionID', p_ActionID_1a93e865574d,
    'ResultCode', p_ResultCode_1a93e865574d,
    'IsSuccess', p_IsSuccess_1a93e865574d,
    'Description', p_Description_1a93e865574d
  ));
    ELSE
      PERFORM "${mjSchema}"."spCreateActionResultCode"(p_ID := p_ID_1a93e865574d, p_ActionID := p_ActionID_1a93e865574d, p_ResultCode := p_ResultCode_1a93e865574d, p_IsSuccess := p_IsSuccess_1a93e865574d, p_Description := p_Description_1a93e865574d);
    END IF;
  ELSE
    IF EXISTS (
      SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
       WHERE n.nspname = '${mjSchema}' AND p.proname = 'spUpdateActionResultCode'
         AND p.pronargs = 1 AND p.proargtypes[0] = 'jsonb'::regtype
    ) THEN
      PERFORM "${mjSchema}"."spUpdateActionResultCode"(p_data := jsonb_build_object(
    'ID', p_ID_1a93e865574d,
    'ActionID', p_ActionID_1a93e865574d,
    'ResultCode', p_ResultCode_1a93e865574d,
    'IsSuccess', p_IsSuccess_1a93e865574d,
    'Description', p_Description_1a93e865574d
  ));
    ELSE
      PERFORM "${mjSchema}"."spUpdateActionResultCode"(p_ID := p_ID_1a93e865574d, p_ActionID := p_ActionID_1a93e865574d, p_ResultCode := p_ResultCode_1a93e865574d, p_IsSuccess := p_IsSuccess_1a93e865574d, p_Description := p_Description_1a93e865574d);
    END IF;
  END IF;
END $mj$;

-- Save MJ: Action Result Codes (core SP call only)
DO $mj$
DECLARE
  p_ID_3afc0b44fdeb UUID;
  p_ActionID_3afc0b44fdeb UUID;
  p_ResultCode_3afc0b44fdeb VARCHAR(255);
  p_IsSuccess_3afc0b44fdeb BOOLEAN;
  p_Description_3afc0b44fdeb TEXT;
BEGIN
  p_ID_3afc0b44fdeb := '20C69144-A90D-4477-9F5F-04FA050E68FA';
  p_ActionID_3afc0b44fdeb := '7F0A0004-A1B2-4C3D-8E4F-000000000004';
  p_ResultCode_3afc0b44fdeb := 'MISSING_PARAMETERS';
  p_IsSuccess_3afc0b44fdeb := FALSE;
  p_Description_3afc0b44fdeb := 'The required FormResponseID parameter was not provided.';
  IF NOT EXISTS (SELECT 1 FROM "${mjSchema}"."ActionResultCode" WHERE "ID" = p_ID_3afc0b44fdeb) THEN
    IF EXISTS (
      SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
       WHERE n.nspname = '${mjSchema}' AND p.proname = 'spCreateActionResultCode'
         AND p.pronargs = 1 AND p.proargtypes[0] = 'jsonb'::regtype
    ) THEN
      PERFORM "${mjSchema}"."spCreateActionResultCode"(p_data := jsonb_build_object(
    'ID', p_ID_3afc0b44fdeb,
    'ActionID', p_ActionID_3afc0b44fdeb,
    'ResultCode', p_ResultCode_3afc0b44fdeb,
    'IsSuccess', p_IsSuccess_3afc0b44fdeb,
    'Description', p_Description_3afc0b44fdeb
  ));
    ELSE
      PERFORM "${mjSchema}"."spCreateActionResultCode"(p_ID := p_ID_3afc0b44fdeb, p_ActionID := p_ActionID_3afc0b44fdeb, p_ResultCode := p_ResultCode_3afc0b44fdeb, p_IsSuccess := p_IsSuccess_3afc0b44fdeb, p_Description := p_Description_3afc0b44fdeb);
    END IF;
  ELSE
    IF EXISTS (
      SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
       WHERE n.nspname = '${mjSchema}' AND p.proname = 'spUpdateActionResultCode'
         AND p.pronargs = 1 AND p.proargtypes[0] = 'jsonb'::regtype
    ) THEN
      PERFORM "${mjSchema}"."spUpdateActionResultCode"(p_data := jsonb_build_object(
    'ID', p_ID_3afc0b44fdeb,
    'ActionID', p_ActionID_3afc0b44fdeb,
    'ResultCode', p_ResultCode_3afc0b44fdeb,
    'IsSuccess', p_IsSuccess_3afc0b44fdeb,
    'Description', p_Description_3afc0b44fdeb
  ));
    ELSE
      PERFORM "${mjSchema}"."spUpdateActionResultCode"(p_ID := p_ID_3afc0b44fdeb, p_ActionID := p_ActionID_3afc0b44fdeb, p_ResultCode := p_ResultCode_3afc0b44fdeb, p_IsSuccess := p_IsSuccess_3afc0b44fdeb, p_Description := p_Description_3afc0b44fdeb);
    END IF;
  END IF;
END $mj$;

-- Save MJ: Action Result Codes (core SP call only)
DO $mj$
DECLARE
  p_ID_5faf883e4b1a UUID;
  p_ActionID_5faf883e4b1a UUID;
  p_ResultCode_5faf883e4b1a VARCHAR(255);
  p_IsSuccess_5faf883e4b1a BOOLEAN;
  p_Description_5faf883e4b1a TEXT;
BEGIN
  p_ID_5faf883e4b1a := 'B9658328-6898-4A58-B8B9-BF2CB120C22A';
  p_ActionID_5faf883e4b1a := '7F0A0004-A1B2-4C3D-8E4F-000000000004';
  p_ResultCode_5faf883e4b1a := 'RESPONSE_LOAD_FAILED';
  p_IsSuccess_5faf883e4b1a := FALSE;
  p_Description_5faf883e4b1a := 'The FormResponse could not be loaded.';
  IF NOT EXISTS (SELECT 1 FROM "${mjSchema}"."ActionResultCode" WHERE "ID" = p_ID_5faf883e4b1a) THEN
    IF EXISTS (
      SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
       WHERE n.nspname = '${mjSchema}' AND p.proname = 'spCreateActionResultCode'
         AND p.pronargs = 1 AND p.proargtypes[0] = 'jsonb'::regtype
    ) THEN
      PERFORM "${mjSchema}"."spCreateActionResultCode"(p_data := jsonb_build_object(
    'ID', p_ID_5faf883e4b1a,
    'ActionID', p_ActionID_5faf883e4b1a,
    'ResultCode', p_ResultCode_5faf883e4b1a,
    'IsSuccess', p_IsSuccess_5faf883e4b1a,
    'Description', p_Description_5faf883e4b1a
  ));
    ELSE
      PERFORM "${mjSchema}"."spCreateActionResultCode"(p_ID := p_ID_5faf883e4b1a, p_ActionID := p_ActionID_5faf883e4b1a, p_ResultCode := p_ResultCode_5faf883e4b1a, p_IsSuccess := p_IsSuccess_5faf883e4b1a, p_Description := p_Description_5faf883e4b1a);
    END IF;
  ELSE
    IF EXISTS (
      SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
       WHERE n.nspname = '${mjSchema}' AND p.proname = 'spUpdateActionResultCode'
         AND p.pronargs = 1 AND p.proargtypes[0] = 'jsonb'::regtype
    ) THEN
      PERFORM "${mjSchema}"."spUpdateActionResultCode"(p_data := jsonb_build_object(
    'ID', p_ID_5faf883e4b1a,
    'ActionID', p_ActionID_5faf883e4b1a,
    'ResultCode', p_ResultCode_5faf883e4b1a,
    'IsSuccess', p_IsSuccess_5faf883e4b1a,
    'Description', p_Description_5faf883e4b1a
  ));
    ELSE
      PERFORM "${mjSchema}"."spUpdateActionResultCode"(p_ID := p_ID_5faf883e4b1a, p_ActionID := p_ActionID_5faf883e4b1a, p_ResultCode := p_ResultCode_5faf883e4b1a, p_IsSuccess := p_IsSuccess_5faf883e4b1a, p_Description := p_Description_5faf883e4b1a);
    END IF;
  END IF;
END $mj$;

-- Save MJ: Action Result Codes (core SP call only)
DO $mj$
DECLARE
  p_ID_38fee91f77e1 UUID;
  p_ActionID_38fee91f77e1 UUID;
  p_ResultCode_38fee91f77e1 VARCHAR(255);
  p_IsSuccess_38fee91f77e1 BOOLEAN;
  p_Description_38fee91f77e1 TEXT;
BEGIN
  p_ID_38fee91f77e1 := 'F842660C-2A55-48A8-A18A-68F57AA146AA';
  p_ActionID_38fee91f77e1 := '7F0A0005-A1B2-4C3D-8E4F-000000000005';
  p_ResultCode_38fee91f77e1 := 'SUCCESS';
  p_IsSuccess_38fee91f77e1 := TRUE;
  p_Description_38fee91f77e1 := 'The action completed and did its work.';
  IF NOT EXISTS (SELECT 1 FROM "${mjSchema}"."ActionResultCode" WHERE "ID" = p_ID_38fee91f77e1) THEN
    IF EXISTS (
      SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
       WHERE n.nspname = '${mjSchema}' AND p.proname = 'spCreateActionResultCode'
         AND p.pronargs = 1 AND p.proargtypes[0] = 'jsonb'::regtype
    ) THEN
      PERFORM "${mjSchema}"."spCreateActionResultCode"(p_data := jsonb_build_object(
    'ID', p_ID_38fee91f77e1,
    'ActionID', p_ActionID_38fee91f77e1,
    'ResultCode', p_ResultCode_38fee91f77e1,
    'IsSuccess', p_IsSuccess_38fee91f77e1,
    'Description', p_Description_38fee91f77e1
  ));
    ELSE
      PERFORM "${mjSchema}"."spCreateActionResultCode"(p_ID := p_ID_38fee91f77e1, p_ActionID := p_ActionID_38fee91f77e1, p_ResultCode := p_ResultCode_38fee91f77e1, p_IsSuccess := p_IsSuccess_38fee91f77e1, p_Description := p_Description_38fee91f77e1);
    END IF;
  ELSE
    IF EXISTS (
      SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
       WHERE n.nspname = '${mjSchema}' AND p.proname = 'spUpdateActionResultCode'
         AND p.pronargs = 1 AND p.proargtypes[0] = 'jsonb'::regtype
    ) THEN
      PERFORM "${mjSchema}"."spUpdateActionResultCode"(p_data := jsonb_build_object(
    'ID', p_ID_38fee91f77e1,
    'ActionID', p_ActionID_38fee91f77e1,
    'ResultCode', p_ResultCode_38fee91f77e1,
    'IsSuccess', p_IsSuccess_38fee91f77e1,
    'Description', p_Description_38fee91f77e1
  ));
    ELSE
      PERFORM "${mjSchema}"."spUpdateActionResultCode"(p_ID := p_ID_38fee91f77e1, p_ActionID := p_ActionID_38fee91f77e1, p_ResultCode := p_ResultCode_38fee91f77e1, p_IsSuccess := p_IsSuccess_38fee91f77e1, p_Description := p_Description_38fee91f77e1);
    END IF;
  END IF;
END $mj$;

-- Save MJ: Action Result Codes (core SP call only)
DO $mj$
DECLARE
  p_ID_82669173550b UUID;
  p_ActionID_82669173550b UUID;
  p_ResultCode_82669173550b VARCHAR(255);
  p_IsSuccess_82669173550b BOOLEAN;
  p_Description_82669173550b TEXT;
BEGIN
  p_ID_82669173550b := 'AEC1F6DE-0624-4279-9FFE-C53AF0023435';
  p_ActionID_82669173550b := '7F0A0005-A1B2-4C3D-8E4F-000000000005';
  p_ResultCode_82669173550b := 'SKIPPED';
  p_IsSuccess_82669173550b := TRUE;
  p_Description_82669173550b := 'Nothing to do for this response, so the action intentionally did nothing.';
  IF NOT EXISTS (SELECT 1 FROM "${mjSchema}"."ActionResultCode" WHERE "ID" = p_ID_82669173550b) THEN
    IF EXISTS (
      SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
       WHERE n.nspname = '${mjSchema}' AND p.proname = 'spCreateActionResultCode'
         AND p.pronargs = 1 AND p.proargtypes[0] = 'jsonb'::regtype
    ) THEN
      PERFORM "${mjSchema}"."spCreateActionResultCode"(p_data := jsonb_build_object(
    'ID', p_ID_82669173550b,
    'ActionID', p_ActionID_82669173550b,
    'ResultCode', p_ResultCode_82669173550b,
    'IsSuccess', p_IsSuccess_82669173550b,
    'Description', p_Description_82669173550b
  ));
    ELSE
      PERFORM "${mjSchema}"."spCreateActionResultCode"(p_ID := p_ID_82669173550b, p_ActionID := p_ActionID_82669173550b, p_ResultCode := p_ResultCode_82669173550b, p_IsSuccess := p_IsSuccess_82669173550b, p_Description := p_Description_82669173550b);
    END IF;
  ELSE
    IF EXISTS (
      SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
       WHERE n.nspname = '${mjSchema}' AND p.proname = 'spUpdateActionResultCode'
         AND p.pronargs = 1 AND p.proargtypes[0] = 'jsonb'::regtype
    ) THEN
      PERFORM "${mjSchema}"."spUpdateActionResultCode"(p_data := jsonb_build_object(
    'ID', p_ID_82669173550b,
    'ActionID', p_ActionID_82669173550b,
    'ResultCode', p_ResultCode_82669173550b,
    'IsSuccess', p_IsSuccess_82669173550b,
    'Description', p_Description_82669173550b
  ));
    ELSE
      PERFORM "${mjSchema}"."spUpdateActionResultCode"(p_ID := p_ID_82669173550b, p_ActionID := p_ActionID_82669173550b, p_ResultCode := p_ResultCode_82669173550b, p_IsSuccess := p_IsSuccess_82669173550b, p_Description := p_Description_82669173550b);
    END IF;
  END IF;
END $mj$;

-- Save MJ: Action Result Codes (core SP call only)
DO $mj$
DECLARE
  p_ID_f16f3d95f167 UUID;
  p_ActionID_f16f3d95f167 UUID;
  p_ResultCode_f16f3d95f167 VARCHAR(255);
  p_IsSuccess_f16f3d95f167 BOOLEAN;
  p_Description_f16f3d95f167 TEXT;
BEGIN
  p_ID_f16f3d95f167 := '08262F7D-BB73-46DC-80A4-82CD7194A7E8';
  p_ActionID_f16f3d95f167 := '7F0A0005-A1B2-4C3D-8E4F-000000000005';
  p_ResultCode_f16f3d95f167 := 'MISSING_PARAMETERS';
  p_IsSuccess_f16f3d95f167 := FALSE;
  p_Description_f16f3d95f167 := 'The required FormResponseID parameter was not provided.';
  IF NOT EXISTS (SELECT 1 FROM "${mjSchema}"."ActionResultCode" WHERE "ID" = p_ID_f16f3d95f167) THEN
    IF EXISTS (
      SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
       WHERE n.nspname = '${mjSchema}' AND p.proname = 'spCreateActionResultCode'
         AND p.pronargs = 1 AND p.proargtypes[0] = 'jsonb'::regtype
    ) THEN
      PERFORM "${mjSchema}"."spCreateActionResultCode"(p_data := jsonb_build_object(
    'ID', p_ID_f16f3d95f167,
    'ActionID', p_ActionID_f16f3d95f167,
    'ResultCode', p_ResultCode_f16f3d95f167,
    'IsSuccess', p_IsSuccess_f16f3d95f167,
    'Description', p_Description_f16f3d95f167
  ));
    ELSE
      PERFORM "${mjSchema}"."spCreateActionResultCode"(p_ID := p_ID_f16f3d95f167, p_ActionID := p_ActionID_f16f3d95f167, p_ResultCode := p_ResultCode_f16f3d95f167, p_IsSuccess := p_IsSuccess_f16f3d95f167, p_Description := p_Description_f16f3d95f167);
    END IF;
  ELSE
    IF EXISTS (
      SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
       WHERE n.nspname = '${mjSchema}' AND p.proname = 'spUpdateActionResultCode'
         AND p.pronargs = 1 AND p.proargtypes[0] = 'jsonb'::regtype
    ) THEN
      PERFORM "${mjSchema}"."spUpdateActionResultCode"(p_data := jsonb_build_object(
    'ID', p_ID_f16f3d95f167,
    'ActionID', p_ActionID_f16f3d95f167,
    'ResultCode', p_ResultCode_f16f3d95f167,
    'IsSuccess', p_IsSuccess_f16f3d95f167,
    'Description', p_Description_f16f3d95f167
  ));
    ELSE
      PERFORM "${mjSchema}"."spUpdateActionResultCode"(p_ID := p_ID_f16f3d95f167, p_ActionID := p_ActionID_f16f3d95f167, p_ResultCode := p_ResultCode_f16f3d95f167, p_IsSuccess := p_IsSuccess_f16f3d95f167, p_Description := p_Description_f16f3d95f167);
    END IF;
  END IF;
END $mj$;

-- Save MJ: Action Result Codes (core SP call only)
DO $mj$
DECLARE
  p_ID_b466672f540c UUID;
  p_ActionID_b466672f540c UUID;
  p_ResultCode_b466672f540c VARCHAR(255);
  p_IsSuccess_b466672f540c BOOLEAN;
  p_Description_b466672f540c TEXT;
BEGIN
  p_ID_b466672f540c := 'EF46E671-D52E-4187-B756-7720D086790F';
  p_ActionID_b466672f540c := '7F0A0005-A1B2-4C3D-8E4F-000000000005';
  p_ResultCode_b466672f540c := 'ENTITY_CLASS_UNREGISTERED';
  p_IsSuccess_b466672f540c := FALSE;
  p_Description_b466672f540c := 'A sibling-app entity class the action needs is not registered in this process (the host did not load that app''s server package).';
  IF NOT EXISTS (SELECT 1 FROM "${mjSchema}"."ActionResultCode" WHERE "ID" = p_ID_b466672f540c) THEN
    IF EXISTS (
      SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
       WHERE n.nspname = '${mjSchema}' AND p.proname = 'spCreateActionResultCode'
         AND p.pronargs = 1 AND p.proargtypes[0] = 'jsonb'::regtype
    ) THEN
      PERFORM "${mjSchema}"."spCreateActionResultCode"(p_data := jsonb_build_object(
    'ID', p_ID_b466672f540c,
    'ActionID', p_ActionID_b466672f540c,
    'ResultCode', p_ResultCode_b466672f540c,
    'IsSuccess', p_IsSuccess_b466672f540c,
    'Description', p_Description_b466672f540c
  ));
    ELSE
      PERFORM "${mjSchema}"."spCreateActionResultCode"(p_ID := p_ID_b466672f540c, p_ActionID := p_ActionID_b466672f540c, p_ResultCode := p_ResultCode_b466672f540c, p_IsSuccess := p_IsSuccess_b466672f540c, p_Description := p_Description_b466672f540c);
    END IF;
  ELSE
    IF EXISTS (
      SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
       WHERE n.nspname = '${mjSchema}' AND p.proname = 'spUpdateActionResultCode'
         AND p.pronargs = 1 AND p.proargtypes[0] = 'jsonb'::regtype
    ) THEN
      PERFORM "${mjSchema}"."spUpdateActionResultCode"(p_data := jsonb_build_object(
    'ID', p_ID_b466672f540c,
    'ActionID', p_ActionID_b466672f540c,
    'ResultCode', p_ResultCode_b466672f540c,
    'IsSuccess', p_IsSuccess_b466672f540c,
    'Description', p_Description_b466672f540c
  ));
    ELSE
      PERFORM "${mjSchema}"."spUpdateActionResultCode"(p_ID := p_ID_b466672f540c, p_ActionID := p_ActionID_b466672f540c, p_ResultCode := p_ResultCode_b466672f540c, p_IsSuccess := p_IsSuccess_b466672f540c, p_Description := p_Description_b466672f540c);
    END IF;
  END IF;
END $mj$;

-- Save MJ: Action Result Codes (core SP call only)
DO $mj$
DECLARE
  p_ID_9d444fa9642c UUID;
  p_ActionID_9d444fa9642c UUID;
  p_ResultCode_9d444fa9642c VARCHAR(255);
  p_IsSuccess_9d444fa9642c BOOLEAN;
  p_Description_9d444fa9642c TEXT;
BEGIN
  p_ID_9d444fa9642c := '21040D42-B46D-448F-9D1D-14223A49347A';
  p_ActionID_9d444fa9642c := '7F0A0005-A1B2-4C3D-8E4F-000000000005';
  p_ResultCode_9d444fa9642c := 'RESPONSE_LOAD_FAILED';
  p_IsSuccess_9d444fa9642c := FALSE;
  p_Description_9d444fa9642c := 'The FormResponse could not be loaded.';
  IF NOT EXISTS (SELECT 1 FROM "${mjSchema}"."ActionResultCode" WHERE "ID" = p_ID_9d444fa9642c) THEN
    IF EXISTS (
      SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
       WHERE n.nspname = '${mjSchema}' AND p.proname = 'spCreateActionResultCode'
         AND p.pronargs = 1 AND p.proargtypes[0] = 'jsonb'::regtype
    ) THEN
      PERFORM "${mjSchema}"."spCreateActionResultCode"(p_data := jsonb_build_object(
    'ID', p_ID_9d444fa9642c,
    'ActionID', p_ActionID_9d444fa9642c,
    'ResultCode', p_ResultCode_9d444fa9642c,
    'IsSuccess', p_IsSuccess_9d444fa9642c,
    'Description', p_Description_9d444fa9642c
  ));
    ELSE
      PERFORM "${mjSchema}"."spCreateActionResultCode"(p_ID := p_ID_9d444fa9642c, p_ActionID := p_ActionID_9d444fa9642c, p_ResultCode := p_ResultCode_9d444fa9642c, p_IsSuccess := p_IsSuccess_9d444fa9642c, p_Description := p_Description_9d444fa9642c);
    END IF;
  ELSE
    IF EXISTS (
      SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
       WHERE n.nspname = '${mjSchema}' AND p.proname = 'spUpdateActionResultCode'
         AND p.pronargs = 1 AND p.proargtypes[0] = 'jsonb'::regtype
    ) THEN
      PERFORM "${mjSchema}"."spUpdateActionResultCode"(p_data := jsonb_build_object(
    'ID', p_ID_9d444fa9642c,
    'ActionID', p_ActionID_9d444fa9642c,
    'ResultCode', p_ResultCode_9d444fa9642c,
    'IsSuccess', p_IsSuccess_9d444fa9642c,
    'Description', p_Description_9d444fa9642c
  ));
    ELSE
      PERFORM "${mjSchema}"."spUpdateActionResultCode"(p_ID := p_ID_9d444fa9642c, p_ActionID := p_ActionID_9d444fa9642c, p_ResultCode := p_ResultCode_9d444fa9642c, p_IsSuccess := p_IsSuccess_9d444fa9642c, p_Description := p_Description_9d444fa9642c);
    END IF;
  END IF;
END $mj$;

-- Save MJ: Action Result Codes (core SP call only)
DO $mj$
DECLARE
  p_ID_af2e99ab5b16 UUID;
  p_ActionID_af2e99ab5b16 UUID;
  p_ResultCode_af2e99ab5b16 VARCHAR(255);
  p_IsSuccess_af2e99ab5b16 BOOLEAN;
  p_Description_af2e99ab5b16 TEXT;
BEGIN
  p_ID_af2e99ab5b16 := '22572923-3744-4451-A5FA-24FA0E239746';
  p_ActionID_af2e99ab5b16 := '7F0A0005-A1B2-4C3D-8E4F-000000000005';
  p_ResultCode_af2e99ab5b16 := 'TASK_TYPE_LOOKUP_FAILED';
  p_IsSuccess_af2e99ab5b16 := FALSE;
  p_Description_af2e99ab5b16 := 'The Task Types could not be read.';
  IF NOT EXISTS (SELECT 1 FROM "${mjSchema}"."ActionResultCode" WHERE "ID" = p_ID_af2e99ab5b16) THEN
    IF EXISTS (
      SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
       WHERE n.nspname = '${mjSchema}' AND p.proname = 'spCreateActionResultCode'
         AND p.pronargs = 1 AND p.proargtypes[0] = 'jsonb'::regtype
    ) THEN
      PERFORM "${mjSchema}"."spCreateActionResultCode"(p_data := jsonb_build_object(
    'ID', p_ID_af2e99ab5b16,
    'ActionID', p_ActionID_af2e99ab5b16,
    'ResultCode', p_ResultCode_af2e99ab5b16,
    'IsSuccess', p_IsSuccess_af2e99ab5b16,
    'Description', p_Description_af2e99ab5b16
  ));
    ELSE
      PERFORM "${mjSchema}"."spCreateActionResultCode"(p_ID := p_ID_af2e99ab5b16, p_ActionID := p_ActionID_af2e99ab5b16, p_ResultCode := p_ResultCode_af2e99ab5b16, p_IsSuccess := p_IsSuccess_af2e99ab5b16, p_Description := p_Description_af2e99ab5b16);
    END IF;
  ELSE
    IF EXISTS (
      SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
       WHERE n.nspname = '${mjSchema}' AND p.proname = 'spUpdateActionResultCode'
         AND p.pronargs = 1 AND p.proargtypes[0] = 'jsonb'::regtype
    ) THEN
      PERFORM "${mjSchema}"."spUpdateActionResultCode"(p_data := jsonb_build_object(
    'ID', p_ID_af2e99ab5b16,
    'ActionID', p_ActionID_af2e99ab5b16,
    'ResultCode', p_ResultCode_af2e99ab5b16,
    'IsSuccess', p_IsSuccess_af2e99ab5b16,
    'Description', p_Description_af2e99ab5b16
  ));
    ELSE
      PERFORM "${mjSchema}"."spUpdateActionResultCode"(p_ID := p_ID_af2e99ab5b16, p_ActionID := p_ActionID_af2e99ab5b16, p_ResultCode := p_ResultCode_af2e99ab5b16, p_IsSuccess := p_IsSuccess_af2e99ab5b16, p_Description := p_Description_af2e99ab5b16);
    END IF;
  END IF;
END $mj$;

-- Save MJ: Action Result Codes (core SP call only)
DO $mj$
DECLARE
  p_ID_f144d4f81e8e UUID;
  p_ActionID_f144d4f81e8e UUID;
  p_ResultCode_f144d4f81e8e VARCHAR(255);
  p_IsSuccess_f144d4f81e8e BOOLEAN;
  p_Description_f144d4f81e8e TEXT;
BEGIN
  p_ID_f144d4f81e8e := '73327BA8-C516-4B17-891C-B2CCB3BC4E3B';
  p_ActionID_f144d4f81e8e := '7F0A0005-A1B2-4C3D-8E4F-000000000005';
  p_ResultCode_f144d4f81e8e := 'NO_TASK_TYPE';
  p_IsSuccess_f144d4f81e8e := FALSE;
  p_Description_f144d4f81e8e := 'No Task Type was available to assign to the follow-up task.';
  IF NOT EXISTS (SELECT 1 FROM "${mjSchema}"."ActionResultCode" WHERE "ID" = p_ID_f144d4f81e8e) THEN
    IF EXISTS (
      SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
       WHERE n.nspname = '${mjSchema}' AND p.proname = 'spCreateActionResultCode'
         AND p.pronargs = 1 AND p.proargtypes[0] = 'jsonb'::regtype
    ) THEN
      PERFORM "${mjSchema}"."spCreateActionResultCode"(p_data := jsonb_build_object(
    'ID', p_ID_f144d4f81e8e,
    'ActionID', p_ActionID_f144d4f81e8e,
    'ResultCode', p_ResultCode_f144d4f81e8e,
    'IsSuccess', p_IsSuccess_f144d4f81e8e,
    'Description', p_Description_f144d4f81e8e
  ));
    ELSE
      PERFORM "${mjSchema}"."spCreateActionResultCode"(p_ID := p_ID_f144d4f81e8e, p_ActionID := p_ActionID_f144d4f81e8e, p_ResultCode := p_ResultCode_f144d4f81e8e, p_IsSuccess := p_IsSuccess_f144d4f81e8e, p_Description := p_Description_f144d4f81e8e);
    END IF;
  ELSE
    IF EXISTS (
      SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
       WHERE n.nspname = '${mjSchema}' AND p.proname = 'spUpdateActionResultCode'
         AND p.pronargs = 1 AND p.proargtypes[0] = 'jsonb'::regtype
    ) THEN
      PERFORM "${mjSchema}"."spUpdateActionResultCode"(p_data := jsonb_build_object(
    'ID', p_ID_f144d4f81e8e,
    'ActionID', p_ActionID_f144d4f81e8e,
    'ResultCode', p_ResultCode_f144d4f81e8e,
    'IsSuccess', p_IsSuccess_f144d4f81e8e,
    'Description', p_Description_f144d4f81e8e
  ));
    ELSE
      PERFORM "${mjSchema}"."spUpdateActionResultCode"(p_ID := p_ID_f144d4f81e8e, p_ActionID := p_ActionID_f144d4f81e8e, p_ResultCode := p_ResultCode_f144d4f81e8e, p_IsSuccess := p_IsSuccess_f144d4f81e8e, p_Description := p_Description_f144d4f81e8e);
    END IF;
  END IF;
END $mj$;

-- Save MJ: Action Result Codes (core SP call only)
DO $mj$
DECLARE
  p_ID_6587dd2f3591 UUID;
  p_ActionID_6587dd2f3591 UUID;
  p_ResultCode_6587dd2f3591 VARCHAR(255);
  p_IsSuccess_6587dd2f3591 BOOLEAN;
  p_Description_6587dd2f3591 TEXT;
BEGIN
  p_ID_6587dd2f3591 := '21E7DE8E-EC01-49F0-B474-C1A9DA3239FF';
  p_ActionID_6587dd2f3591 := '7F0A0005-A1B2-4C3D-8E4F-000000000005';
  p_ResultCode_6587dd2f3591 := 'TASK_SAVE_FAILED';
  p_IsSuccess_6587dd2f3591 := FALSE;
  p_Description_6587dd2f3591 := 'The follow-up Task could not be saved.';
  IF NOT EXISTS (SELECT 1 FROM "${mjSchema}"."ActionResultCode" WHERE "ID" = p_ID_6587dd2f3591) THEN
    IF EXISTS (
      SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
       WHERE n.nspname = '${mjSchema}' AND p.proname = 'spCreateActionResultCode'
         AND p.pronargs = 1 AND p.proargtypes[0] = 'jsonb'::regtype
    ) THEN
      PERFORM "${mjSchema}"."spCreateActionResultCode"(p_data := jsonb_build_object(
    'ID', p_ID_6587dd2f3591,
    'ActionID', p_ActionID_6587dd2f3591,
    'ResultCode', p_ResultCode_6587dd2f3591,
    'IsSuccess', p_IsSuccess_6587dd2f3591,
    'Description', p_Description_6587dd2f3591
  ));
    ELSE
      PERFORM "${mjSchema}"."spCreateActionResultCode"(p_ID := p_ID_6587dd2f3591, p_ActionID := p_ActionID_6587dd2f3591, p_ResultCode := p_ResultCode_6587dd2f3591, p_IsSuccess := p_IsSuccess_6587dd2f3591, p_Description := p_Description_6587dd2f3591);
    END IF;
  ELSE
    IF EXISTS (
      SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
       WHERE n.nspname = '${mjSchema}' AND p.proname = 'spUpdateActionResultCode'
         AND p.pronargs = 1 AND p.proargtypes[0] = 'jsonb'::regtype
    ) THEN
      PERFORM "${mjSchema}"."spUpdateActionResultCode"(p_data := jsonb_build_object(
    'ID', p_ID_6587dd2f3591,
    'ActionID', p_ActionID_6587dd2f3591,
    'ResultCode', p_ResultCode_6587dd2f3591,
    'IsSuccess', p_IsSuccess_6587dd2f3591,
    'Description', p_Description_6587dd2f3591
  ));
    ELSE
      PERFORM "${mjSchema}"."spUpdateActionResultCode"(p_ID := p_ID_6587dd2f3591, p_ActionID := p_ActionID_6587dd2f3591, p_ResultCode := p_ResultCode_6587dd2f3591, p_IsSuccess := p_IsSuccess_6587dd2f3591, p_Description := p_Description_6587dd2f3591);
    END IF;
  END IF;
END $mj$;

-- Save MJ: Action Result Codes (core SP call only)
DO $mj$
DECLARE
  p_ID_e4fbd79ac20c UUID;
  p_ActionID_e4fbd79ac20c UUID;
  p_ResultCode_e4fbd79ac20c VARCHAR(255);
  p_IsSuccess_e4fbd79ac20c BOOLEAN;
  p_Description_e4fbd79ac20c TEXT;
BEGIN
  p_ID_e4fbd79ac20c := '2E58E51C-28F5-4907-B35A-4DF90A62B565';
  p_ActionID_e4fbd79ac20c := '7F0A0005-A1B2-4C3D-8E4F-000000000005';
  p_ResultCode_e4fbd79ac20c := 'TASK_LINK_FAILED';
  p_IsSuccess_e4fbd79ac20c := FALSE;
  p_Description_e4fbd79ac20c := 'The Task was saved but its link to the FormResponse could not be saved.';
  IF NOT EXISTS (SELECT 1 FROM "${mjSchema}"."ActionResultCode" WHERE "ID" = p_ID_e4fbd79ac20c) THEN
    IF EXISTS (
      SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
       WHERE n.nspname = '${mjSchema}' AND p.proname = 'spCreateActionResultCode'
         AND p.pronargs = 1 AND p.proargtypes[0] = 'jsonb'::regtype
    ) THEN
      PERFORM "${mjSchema}"."spCreateActionResultCode"(p_data := jsonb_build_object(
    'ID', p_ID_e4fbd79ac20c,
    'ActionID', p_ActionID_e4fbd79ac20c,
    'ResultCode', p_ResultCode_e4fbd79ac20c,
    'IsSuccess', p_IsSuccess_e4fbd79ac20c,
    'Description', p_Description_e4fbd79ac20c
  ));
    ELSE
      PERFORM "${mjSchema}"."spCreateActionResultCode"(p_ID := p_ID_e4fbd79ac20c, p_ActionID := p_ActionID_e4fbd79ac20c, p_ResultCode := p_ResultCode_e4fbd79ac20c, p_IsSuccess := p_IsSuccess_e4fbd79ac20c, p_Description := p_Description_e4fbd79ac20c);
    END IF;
  ELSE
    IF EXISTS (
      SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
       WHERE n.nspname = '${mjSchema}' AND p.proname = 'spUpdateActionResultCode'
         AND p.pronargs = 1 AND p.proargtypes[0] = 'jsonb'::regtype
    ) THEN
      PERFORM "${mjSchema}"."spUpdateActionResultCode"(p_data := jsonb_build_object(
    'ID', p_ID_e4fbd79ac20c,
    'ActionID', p_ActionID_e4fbd79ac20c,
    'ResultCode', p_ResultCode_e4fbd79ac20c,
    'IsSuccess', p_IsSuccess_e4fbd79ac20c,
    'Description', p_Description_e4fbd79ac20c
  ));
    ELSE
      PERFORM "${mjSchema}"."spUpdateActionResultCode"(p_ID := p_ID_e4fbd79ac20c, p_ActionID := p_ActionID_e4fbd79ac20c, p_ResultCode := p_ResultCode_e4fbd79ac20c, p_IsSuccess := p_IsSuccess_e4fbd79ac20c, p_Description := p_Description_e4fbd79ac20c);
    END IF;
  END IF;
END $mj$;

-- Save MJ: Action Result Codes (core SP call only)
DO $mj$
DECLARE
  p_ID_e6a8935b9f2f UUID;
  p_ActionID_e6a8935b9f2f UUID;
  p_ResultCode_e6a8935b9f2f VARCHAR(255);
  p_IsSuccess_e6a8935b9f2f BOOLEAN;
  p_Description_e6a8935b9f2f TEXT;
BEGIN
  p_ID_e6a8935b9f2f := '933A0E0B-48F6-45F5-88C0-EAF61800E131';
  p_ActionID_e6a8935b9f2f := '7F0A0006-A1B2-4C3D-8E4F-000000000006';
  p_ResultCode_e6a8935b9f2f := 'SUCCESS';
  p_IsSuccess_e6a8935b9f2f := TRUE;
  p_Description_e6a8935b9f2f := 'The action completed and did its work.';
  IF NOT EXISTS (SELECT 1 FROM "${mjSchema}"."ActionResultCode" WHERE "ID" = p_ID_e6a8935b9f2f) THEN
    IF EXISTS (
      SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
       WHERE n.nspname = '${mjSchema}' AND p.proname = 'spCreateActionResultCode'
         AND p.pronargs = 1 AND p.proargtypes[0] = 'jsonb'::regtype
    ) THEN
      PERFORM "${mjSchema}"."spCreateActionResultCode"(p_data := jsonb_build_object(
    'ID', p_ID_e6a8935b9f2f,
    'ActionID', p_ActionID_e6a8935b9f2f,
    'ResultCode', p_ResultCode_e6a8935b9f2f,
    'IsSuccess', p_IsSuccess_e6a8935b9f2f,
    'Description', p_Description_e6a8935b9f2f
  ));
    ELSE
      PERFORM "${mjSchema}"."spCreateActionResultCode"(p_ID := p_ID_e6a8935b9f2f, p_ActionID := p_ActionID_e6a8935b9f2f, p_ResultCode := p_ResultCode_e6a8935b9f2f, p_IsSuccess := p_IsSuccess_e6a8935b9f2f, p_Description := p_Description_e6a8935b9f2f);
    END IF;
  ELSE
    IF EXISTS (
      SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
       WHERE n.nspname = '${mjSchema}' AND p.proname = 'spUpdateActionResultCode'
         AND p.pronargs = 1 AND p.proargtypes[0] = 'jsonb'::regtype
    ) THEN
      PERFORM "${mjSchema}"."spUpdateActionResultCode"(p_data := jsonb_build_object(
    'ID', p_ID_e6a8935b9f2f,
    'ActionID', p_ActionID_e6a8935b9f2f,
    'ResultCode', p_ResultCode_e6a8935b9f2f,
    'IsSuccess', p_IsSuccess_e6a8935b9f2f,
    'Description', p_Description_e6a8935b9f2f
  ));
    ELSE
      PERFORM "${mjSchema}"."spUpdateActionResultCode"(p_ID := p_ID_e6a8935b9f2f, p_ActionID := p_ActionID_e6a8935b9f2f, p_ResultCode := p_ResultCode_e6a8935b9f2f, p_IsSuccess := p_IsSuccess_e6a8935b9f2f, p_Description := p_Description_e6a8935b9f2f);
    END IF;
  END IF;
END $mj$;

-- Save MJ: Action Result Codes (core SP call only)
DO $mj$
DECLARE
  p_ID_aaf0e1fb738f UUID;
  p_ActionID_aaf0e1fb738f UUID;
  p_ResultCode_aaf0e1fb738f VARCHAR(255);
  p_IsSuccess_aaf0e1fb738f BOOLEAN;
  p_Description_aaf0e1fb738f TEXT;
BEGIN
  p_ID_aaf0e1fb738f := '791B9A46-89AB-4A25-AE73-871A44E468D5';
  p_ActionID_aaf0e1fb738f := '7F0A0006-A1B2-4C3D-8E4F-000000000006';
  p_ResultCode_aaf0e1fb738f := 'SKIPPED';
  p_IsSuccess_aaf0e1fb738f := TRUE;
  p_Description_aaf0e1fb738f := 'Nothing to do for this response, so the action intentionally did nothing.';
  IF NOT EXISTS (SELECT 1 FROM "${mjSchema}"."ActionResultCode" WHERE "ID" = p_ID_aaf0e1fb738f) THEN
    IF EXISTS (
      SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
       WHERE n.nspname = '${mjSchema}' AND p.proname = 'spCreateActionResultCode'
         AND p.pronargs = 1 AND p.proargtypes[0] = 'jsonb'::regtype
    ) THEN
      PERFORM "${mjSchema}"."spCreateActionResultCode"(p_data := jsonb_build_object(
    'ID', p_ID_aaf0e1fb738f,
    'ActionID', p_ActionID_aaf0e1fb738f,
    'ResultCode', p_ResultCode_aaf0e1fb738f,
    'IsSuccess', p_IsSuccess_aaf0e1fb738f,
    'Description', p_Description_aaf0e1fb738f
  ));
    ELSE
      PERFORM "${mjSchema}"."spCreateActionResultCode"(p_ID := p_ID_aaf0e1fb738f, p_ActionID := p_ActionID_aaf0e1fb738f, p_ResultCode := p_ResultCode_aaf0e1fb738f, p_IsSuccess := p_IsSuccess_aaf0e1fb738f, p_Description := p_Description_aaf0e1fb738f);
    END IF;
  ELSE
    IF EXISTS (
      SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
       WHERE n.nspname = '${mjSchema}' AND p.proname = 'spUpdateActionResultCode'
         AND p.pronargs = 1 AND p.proargtypes[0] = 'jsonb'::regtype
    ) THEN
      PERFORM "${mjSchema}"."spUpdateActionResultCode"(p_data := jsonb_build_object(
    'ID', p_ID_aaf0e1fb738f,
    'ActionID', p_ActionID_aaf0e1fb738f,
    'ResultCode', p_ResultCode_aaf0e1fb738f,
    'IsSuccess', p_IsSuccess_aaf0e1fb738f,
    'Description', p_Description_aaf0e1fb738f
  ));
    ELSE
      PERFORM "${mjSchema}"."spUpdateActionResultCode"(p_ID := p_ID_aaf0e1fb738f, p_ActionID := p_ActionID_aaf0e1fb738f, p_ResultCode := p_ResultCode_aaf0e1fb738f, p_IsSuccess := p_IsSuccess_aaf0e1fb738f, p_Description := p_Description_aaf0e1fb738f);
    END IF;
  END IF;
END $mj$;

-- Save MJ: Action Result Codes (core SP call only)
DO $mj$
DECLARE
  p_ID_bb5af7757913 UUID;
  p_ActionID_bb5af7757913 UUID;
  p_ResultCode_bb5af7757913 VARCHAR(255);
  p_IsSuccess_bb5af7757913 BOOLEAN;
  p_Description_bb5af7757913 TEXT;
BEGIN
  p_ID_bb5af7757913 := '3BECFA1B-9352-4D6F-A3F4-2F75164A82B5';
  p_ActionID_bb5af7757913 := '7F0A0006-A1B2-4C3D-8E4F-000000000006';
  p_ResultCode_bb5af7757913 := 'MISSING_PARAMETERS';
  p_IsSuccess_bb5af7757913 := FALSE;
  p_Description_bb5af7757913 := 'The required FormResponseID parameter was not provided.';
  IF NOT EXISTS (SELECT 1 FROM "${mjSchema}"."ActionResultCode" WHERE "ID" = p_ID_bb5af7757913) THEN
    IF EXISTS (
      SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
       WHERE n.nspname = '${mjSchema}' AND p.proname = 'spCreateActionResultCode'
         AND p.pronargs = 1 AND p.proargtypes[0] = 'jsonb'::regtype
    ) THEN
      PERFORM "${mjSchema}"."spCreateActionResultCode"(p_data := jsonb_build_object(
    'ID', p_ID_bb5af7757913,
    'ActionID', p_ActionID_bb5af7757913,
    'ResultCode', p_ResultCode_bb5af7757913,
    'IsSuccess', p_IsSuccess_bb5af7757913,
    'Description', p_Description_bb5af7757913
  ));
    ELSE
      PERFORM "${mjSchema}"."spCreateActionResultCode"(p_ID := p_ID_bb5af7757913, p_ActionID := p_ActionID_bb5af7757913, p_ResultCode := p_ResultCode_bb5af7757913, p_IsSuccess := p_IsSuccess_bb5af7757913, p_Description := p_Description_bb5af7757913);
    END IF;
  ELSE
    IF EXISTS (
      SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
       WHERE n.nspname = '${mjSchema}' AND p.proname = 'spUpdateActionResultCode'
         AND p.pronargs = 1 AND p.proargtypes[0] = 'jsonb'::regtype
    ) THEN
      PERFORM "${mjSchema}"."spUpdateActionResultCode"(p_data := jsonb_build_object(
    'ID', p_ID_bb5af7757913,
    'ActionID', p_ActionID_bb5af7757913,
    'ResultCode', p_ResultCode_bb5af7757913,
    'IsSuccess', p_IsSuccess_bb5af7757913,
    'Description', p_Description_bb5af7757913
  ));
    ELSE
      PERFORM "${mjSchema}"."spUpdateActionResultCode"(p_ID := p_ID_bb5af7757913, p_ActionID := p_ActionID_bb5af7757913, p_ResultCode := p_ResultCode_bb5af7757913, p_IsSuccess := p_IsSuccess_bb5af7757913, p_Description := p_Description_bb5af7757913);
    END IF;
  END IF;
END $mj$;

-- Save MJ: Action Result Codes (core SP call only)
DO $mj$
DECLARE
  p_ID_3c4276736517 UUID;
  p_ActionID_3c4276736517 UUID;
  p_ResultCode_3c4276736517 VARCHAR(255);
  p_IsSuccess_3c4276736517 BOOLEAN;
  p_Description_3c4276736517 TEXT;
BEGIN
  p_ID_3c4276736517 := '03865682-2AC2-40A2-8860-4886A6FBB071';
  p_ActionID_3c4276736517 := '7F0A0006-A1B2-4C3D-8E4F-000000000006';
  p_ResultCode_3c4276736517 := 'RESPONSE_LOAD_FAILED';
  p_IsSuccess_3c4276736517 := FALSE;
  p_Description_3c4276736517 := 'The FormResponse could not be loaded.';
  IF NOT EXISTS (SELECT 1 FROM "${mjSchema}"."ActionResultCode" WHERE "ID" = p_ID_3c4276736517) THEN
    IF EXISTS (
      SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
       WHERE n.nspname = '${mjSchema}' AND p.proname = 'spCreateActionResultCode'
         AND p.pronargs = 1 AND p.proargtypes[0] = 'jsonb'::regtype
    ) THEN
      PERFORM "${mjSchema}"."spCreateActionResultCode"(p_data := jsonb_build_object(
    'ID', p_ID_3c4276736517,
    'ActionID', p_ActionID_3c4276736517,
    'ResultCode', p_ResultCode_3c4276736517,
    'IsSuccess', p_IsSuccess_3c4276736517,
    'Description', p_Description_3c4276736517
  ));
    ELSE
      PERFORM "${mjSchema}"."spCreateActionResultCode"(p_ID := p_ID_3c4276736517, p_ActionID := p_ActionID_3c4276736517, p_ResultCode := p_ResultCode_3c4276736517, p_IsSuccess := p_IsSuccess_3c4276736517, p_Description := p_Description_3c4276736517);
    END IF;
  ELSE
    IF EXISTS (
      SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
       WHERE n.nspname = '${mjSchema}' AND p.proname = 'spUpdateActionResultCode'
         AND p.pronargs = 1 AND p.proargtypes[0] = 'jsonb'::regtype
    ) THEN
      PERFORM "${mjSchema}"."spUpdateActionResultCode"(p_data := jsonb_build_object(
    'ID', p_ID_3c4276736517,
    'ActionID', p_ActionID_3c4276736517,
    'ResultCode', p_ResultCode_3c4276736517,
    'IsSuccess', p_IsSuccess_3c4276736517,
    'Description', p_Description_3c4276736517
  ));
    ELSE
      PERFORM "${mjSchema}"."spUpdateActionResultCode"(p_ID := p_ID_3c4276736517, p_ActionID := p_ActionID_3c4276736517, p_ResultCode := p_ResultCode_3c4276736517, p_IsSuccess := p_IsSuccess_3c4276736517, p_Description := p_Description_3c4276736517);
    END IF;
  END IF;
END $mj$;

-- Save MJ: Action Result Codes (core SP call only)
DO $mj$
DECLARE
  p_ID_60013db8fce1 UUID;
  p_ActionID_60013db8fce1 UUID;
  p_ResultCode_60013db8fce1 VARCHAR(255);
  p_IsSuccess_60013db8fce1 BOOLEAN;
  p_Description_60013db8fce1 TEXT;
BEGIN
  p_ID_60013db8fce1 := '1C49B74C-DC90-487B-994F-58772DF287C9';
  p_ActionID_60013db8fce1 := '7F0A0006-A1B2-4C3D-8E4F-000000000006';
  p_ResultCode_60013db8fce1 := 'SCORES_NOT_SAVED';
  p_IsSuccess_60013db8fce1 := FALSE;
  p_Description_60013db8fce1 := 'The analysis ran but none of the per-answer scores could be saved.';
  IF NOT EXISTS (SELECT 1 FROM "${mjSchema}"."ActionResultCode" WHERE "ID" = p_ID_60013db8fce1) THEN
    IF EXISTS (
      SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
       WHERE n.nspname = '${mjSchema}' AND p.proname = 'spCreateActionResultCode'
         AND p.pronargs = 1 AND p.proargtypes[0] = 'jsonb'::regtype
    ) THEN
      PERFORM "${mjSchema}"."spCreateActionResultCode"(p_data := jsonb_build_object(
    'ID', p_ID_60013db8fce1,
    'ActionID', p_ActionID_60013db8fce1,
    'ResultCode', p_ResultCode_60013db8fce1,
    'IsSuccess', p_IsSuccess_60013db8fce1,
    'Description', p_Description_60013db8fce1
  ));
    ELSE
      PERFORM "${mjSchema}"."spCreateActionResultCode"(p_ID := p_ID_60013db8fce1, p_ActionID := p_ActionID_60013db8fce1, p_ResultCode := p_ResultCode_60013db8fce1, p_IsSuccess := p_IsSuccess_60013db8fce1, p_Description := p_Description_60013db8fce1);
    END IF;
  ELSE
    IF EXISTS (
      SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
       WHERE n.nspname = '${mjSchema}' AND p.proname = 'spUpdateActionResultCode'
         AND p.pronargs = 1 AND p.proargtypes[0] = 'jsonb'::regtype
    ) THEN
      PERFORM "${mjSchema}"."spUpdateActionResultCode"(p_data := jsonb_build_object(
    'ID', p_ID_60013db8fce1,
    'ActionID', p_ActionID_60013db8fce1,
    'ResultCode', p_ResultCode_60013db8fce1,
    'IsSuccess', p_IsSuccess_60013db8fce1,
    'Description', p_Description_60013db8fce1
  ));
    ELSE
      PERFORM "${mjSchema}"."spUpdateActionResultCode"(p_ID := p_ID_60013db8fce1, p_ActionID := p_ActionID_60013db8fce1, p_ResultCode := p_ResultCode_60013db8fce1, p_IsSuccess := p_IsSuccess_60013db8fce1, p_Description := p_Description_60013db8fce1);
    END IF;
  END IF;
END $mj$;

-- Save MJ: API Scopes (core SP call only)
DO $mj$
DECLARE
  p_ID_3062b0c97736 UUID;
  p_Name_3062b0c97736 VARCHAR(100);
  p_Category_3062b0c97736 VARCHAR(100);
  p_Description_3062b0c97736 VARCHAR(500);
  p_ParentID_3062b0c97736 UUID;
  p_FullPath_3062b0c97736 VARCHAR(500);
  p_ResourceType_3062b0c97736 VARCHAR(50);
  p_IsActive_3062b0c97736 BOOLEAN;
  p_UIConfig_3062b0c97736 TEXT;
BEGIN
  p_ID_3062b0c97736 := 'C03D0945-22A2-400E-8711-2F9B2C30F449';
  p_Name_3062b0c97736 := 'forms';
  p_Category_3062b0c97736 := 'Forms';
  p_Description_3062b0c97736 := 'Parent scope for the MJ Forms Remote Operations (forms, share links, automations and responses).';
  p_FullPath_3062b0c97736 := 'forms';
  p_IsActive_3062b0c97736 := TRUE;
  p_UIConfig_3062b0c97736 := '{
  "icon": "fa-solid fa-clipboard-list",
  "color": "#0f766e"
}';
  IF NOT EXISTS (SELECT 1 FROM "${mjSchema}"."APIScope" WHERE "ID" = p_ID_3062b0c97736) THEN
    IF EXISTS (
      SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
       WHERE n.nspname = '${mjSchema}' AND p.proname = 'spCreateAPIScope'
         AND p.pronargs = 1 AND p.proargtypes[0] = 'jsonb'::regtype
    ) THEN
      PERFORM "${mjSchema}"."spCreateAPIScope"(p_data := jsonb_build_object(
    'ID', p_ID_3062b0c97736,
    'Name', p_Name_3062b0c97736,
    'Category', p_Category_3062b0c97736,
    'Description', p_Description_3062b0c97736,
    'ParentID', p_ParentID_3062b0c97736,
    'FullPath', p_FullPath_3062b0c97736,
    'ResourceType', p_ResourceType_3062b0c97736,
    'IsActive', p_IsActive_3062b0c97736,
    'UIConfig', p_UIConfig_3062b0c97736
  ));
    ELSE
      PERFORM "${mjSchema}"."spCreateAPIScope"(p_ID := p_ID_3062b0c97736, p_Name := p_Name_3062b0c97736, p_Category := p_Category_3062b0c97736, p_Description := p_Description_3062b0c97736, p_ParentID := p_ParentID_3062b0c97736, p_ParentID_Clear := TRUE, p_FullPath := p_FullPath_3062b0c97736, p_ResourceType := p_ResourceType_3062b0c97736, p_ResourceType_Clear := TRUE, p_IsActive := p_IsActive_3062b0c97736, p_UIConfig := p_UIConfig_3062b0c97736);
    END IF;
  ELSE
    IF EXISTS (
      SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
       WHERE n.nspname = '${mjSchema}' AND p.proname = 'spUpdateAPIScope'
         AND p.pronargs = 1 AND p.proargtypes[0] = 'jsonb'::regtype
    ) THEN
      PERFORM "${mjSchema}"."spUpdateAPIScope"(p_data := jsonb_build_object(
    'ID', p_ID_3062b0c97736,
    'Name', p_Name_3062b0c97736,
    'Category', p_Category_3062b0c97736,
    'Description', p_Description_3062b0c97736,
    'ParentID', p_ParentID_3062b0c97736,
    'FullPath', p_FullPath_3062b0c97736,
    'ResourceType', p_ResourceType_3062b0c97736,
    'IsActive', p_IsActive_3062b0c97736,
    'UIConfig', p_UIConfig_3062b0c97736
  ));
    ELSE
      PERFORM "${mjSchema}"."spUpdateAPIScope"(p_ID := p_ID_3062b0c97736, p_Name := p_Name_3062b0c97736, p_Category := p_Category_3062b0c97736, p_Description := p_Description_3062b0c97736, p_ParentID := p_ParentID_3062b0c97736, p_ParentID_Clear := TRUE, p_FullPath := p_FullPath_3062b0c97736, p_ResourceType := p_ResourceType_3062b0c97736, p_ResourceType_Clear := TRUE, p_IsActive := p_IsActive_3062b0c97736, p_UIConfig := p_UIConfig_3062b0c97736);
    END IF;
  END IF;
END $mj$;

-- Save MJ: API Scopes (core SP call only)
DO $mj$
DECLARE
  p_ID_d2c5c5180b90 UUID;
  p_Name_d2c5c5180b90 VARCHAR(100);
  p_Category_d2c5c5180b90 VARCHAR(100);
  p_Description_d2c5c5180b90 VARCHAR(500);
  p_ParentID_d2c5c5180b90 UUID;
  p_FullPath_d2c5c5180b90 VARCHAR(500);
  p_ResourceType_d2c5c5180b90 VARCHAR(50);
  p_IsActive_d2c5c5180b90 BOOLEAN;
  p_UIConfig_d2c5c5180b90 TEXT;
BEGIN
  p_ID_d2c5c5180b90 := '72BABE5C-ABD9-428A-8E4F-825E2DA8C238';
  p_Name_d2c5c5180b90 := 'read';
  p_Category_d2c5c5180b90 := 'Forms';
  p_Description_d2c5c5180b90 := 'Read Forms data through the Forms Remote Operations: response lists, response detail, response summaries and share-link claims. Resource: the operation key, e.g. Forms.ListResponses.';
  p_ParentID_d2c5c5180b90 := (
    SELECT
      "ID"
    FROM
      "${mjSchema}"."APIScope"
    WHERE
      LOWER("FullPath") = LOWER('forms')
  );
  p_FullPath_d2c5c5180b90 := 'forms:read';
  p_IsActive_d2c5c5180b90 := TRUE;
  IF NOT EXISTS (SELECT 1 FROM "${mjSchema}"."APIScope" WHERE "ID" = p_ID_d2c5c5180b90) THEN
    IF EXISTS (
      SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
       WHERE n.nspname = '${mjSchema}' AND p.proname = 'spCreateAPIScope'
         AND p.pronargs = 1 AND p.proargtypes[0] = 'jsonb'::regtype
    ) THEN
      PERFORM "${mjSchema}"."spCreateAPIScope"(p_data := jsonb_build_object(
    'ID', p_ID_d2c5c5180b90,
    'Name', p_Name_d2c5c5180b90,
    'Category', p_Category_d2c5c5180b90,
    'Description', p_Description_d2c5c5180b90,
    'ParentID', p_ParentID_d2c5c5180b90,
    'FullPath', p_FullPath_d2c5c5180b90,
    'ResourceType', p_ResourceType_d2c5c5180b90,
    'IsActive', p_IsActive_d2c5c5180b90,
    'UIConfig', p_UIConfig_d2c5c5180b90
  ));
    ELSE
      PERFORM "${mjSchema}"."spCreateAPIScope"(p_ID := p_ID_d2c5c5180b90, p_Name := p_Name_d2c5c5180b90, p_Category := p_Category_d2c5c5180b90, p_Description := p_Description_d2c5c5180b90, p_ParentID := p_ParentID_d2c5c5180b90, p_FullPath := p_FullPath_d2c5c5180b90, p_ResourceType := p_ResourceType_d2c5c5180b90, p_ResourceType_Clear := TRUE, p_IsActive := p_IsActive_d2c5c5180b90, p_UIConfig := p_UIConfig_d2c5c5180b90, p_UIConfig_Clear := TRUE);
    END IF;
  ELSE
    IF EXISTS (
      SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
       WHERE n.nspname = '${mjSchema}' AND p.proname = 'spUpdateAPIScope'
         AND p.pronargs = 1 AND p.proargtypes[0] = 'jsonb'::regtype
    ) THEN
      PERFORM "${mjSchema}"."spUpdateAPIScope"(p_data := jsonb_build_object(
    'ID', p_ID_d2c5c5180b90,
    'Name', p_Name_d2c5c5180b90,
    'Category', p_Category_d2c5c5180b90,
    'Description', p_Description_d2c5c5180b90,
    'ParentID', p_ParentID_d2c5c5180b90,
    'FullPath', p_FullPath_d2c5c5180b90,
    'ResourceType', p_ResourceType_d2c5c5180b90,
    'IsActive', p_IsActive_d2c5c5180b90,
    'UIConfig', p_UIConfig_d2c5c5180b90
  ));
    ELSE
      PERFORM "${mjSchema}"."spUpdateAPIScope"(p_ID := p_ID_d2c5c5180b90, p_Name := p_Name_d2c5c5180b90, p_Category := p_Category_d2c5c5180b90, p_Description := p_Description_d2c5c5180b90, p_ParentID := p_ParentID_d2c5c5180b90, p_FullPath := p_FullPath_d2c5c5180b90, p_ResourceType := p_ResourceType_d2c5c5180b90, p_ResourceType_Clear := TRUE, p_IsActive := p_IsActive_d2c5c5180b90, p_UIConfig := p_UIConfig_d2c5c5180b90, p_UIConfig_Clear := TRUE);
    END IF;
  END IF;
END $mj$;

-- Save MJ: API Scopes (core SP call only)
DO $mj$
DECLARE
  p_ID_e6bdbe8a9664 UUID;
  p_Name_e6bdbe8a9664 VARCHAR(100);
  p_Category_e6bdbe8a9664 VARCHAR(100);
  p_Description_e6bdbe8a9664 VARCHAR(500);
  p_ParentID_e6bdbe8a9664 UUID;
  p_FullPath_e6bdbe8a9664 VARCHAR(500);
  p_ResourceType_e6bdbe8a9664 VARCHAR(50);
  p_IsActive_e6bdbe8a9664 BOOLEAN;
  p_UIConfig_e6bdbe8a9664 TEXT;
BEGIN
  p_ID_e6bdbe8a9664 := 'E816B2EA-F669-40B2-895B-3928245AF1B6';
  p_Name_e6bdbe8a9664 := 'write';
  p_Category_e6bdbe8a9664 := 'Forms';
  p_Description_e6bdbe8a9664 := 'Change Forms through the Forms Remote Operations: publish, clone, create from template, archive, restore, share-link verbs and automation edits. Resource: the operation key, e.g. Forms.PublishForm.';
  p_ParentID_e6bdbe8a9664 := (
    SELECT
      "ID"
    FROM
      "${mjSchema}"."APIScope"
    WHERE
      LOWER("FullPath") = LOWER('forms')
  );
  p_FullPath_e6bdbe8a9664 := 'forms:write';
  p_IsActive_e6bdbe8a9664 := TRUE;
  IF NOT EXISTS (SELECT 1 FROM "${mjSchema}"."APIScope" WHERE "ID" = p_ID_e6bdbe8a9664) THEN
    IF EXISTS (
      SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
       WHERE n.nspname = '${mjSchema}' AND p.proname = 'spCreateAPIScope'
         AND p.pronargs = 1 AND p.proargtypes[0] = 'jsonb'::regtype
    ) THEN
      PERFORM "${mjSchema}"."spCreateAPIScope"(p_data := jsonb_build_object(
    'ID', p_ID_e6bdbe8a9664,
    'Name', p_Name_e6bdbe8a9664,
    'Category', p_Category_e6bdbe8a9664,
    'Description', p_Description_e6bdbe8a9664,
    'ParentID', p_ParentID_e6bdbe8a9664,
    'FullPath', p_FullPath_e6bdbe8a9664,
    'ResourceType', p_ResourceType_e6bdbe8a9664,
    'IsActive', p_IsActive_e6bdbe8a9664,
    'UIConfig', p_UIConfig_e6bdbe8a9664
  ));
    ELSE
      PERFORM "${mjSchema}"."spCreateAPIScope"(p_ID := p_ID_e6bdbe8a9664, p_Name := p_Name_e6bdbe8a9664, p_Category := p_Category_e6bdbe8a9664, p_Description := p_Description_e6bdbe8a9664, p_ParentID := p_ParentID_e6bdbe8a9664, p_FullPath := p_FullPath_e6bdbe8a9664, p_ResourceType := p_ResourceType_e6bdbe8a9664, p_ResourceType_Clear := TRUE, p_IsActive := p_IsActive_e6bdbe8a9664, p_UIConfig := p_UIConfig_e6bdbe8a9664, p_UIConfig_Clear := TRUE);
    END IF;
  ELSE
    IF EXISTS (
      SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
       WHERE n.nspname = '${mjSchema}' AND p.proname = 'spUpdateAPIScope'
         AND p.pronargs = 1 AND p.proargtypes[0] = 'jsonb'::regtype
    ) THEN
      PERFORM "${mjSchema}"."spUpdateAPIScope"(p_data := jsonb_build_object(
    'ID', p_ID_e6bdbe8a9664,
    'Name', p_Name_e6bdbe8a9664,
    'Category', p_Category_e6bdbe8a9664,
    'Description', p_Description_e6bdbe8a9664,
    'ParentID', p_ParentID_e6bdbe8a9664,
    'FullPath', p_FullPath_e6bdbe8a9664,
    'ResourceType', p_ResourceType_e6bdbe8a9664,
    'IsActive', p_IsActive_e6bdbe8a9664,
    'UIConfig', p_UIConfig_e6bdbe8a9664
  ));
    ELSE
      PERFORM "${mjSchema}"."spUpdateAPIScope"(p_ID := p_ID_e6bdbe8a9664, p_Name := p_Name_e6bdbe8a9664, p_Category := p_Category_e6bdbe8a9664, p_Description := p_Description_e6bdbe8a9664, p_ParentID := p_ParentID_e6bdbe8a9664, p_FullPath := p_FullPath_e6bdbe8a9664, p_ResourceType := p_ResourceType_e6bdbe8a9664, p_ResourceType_Clear := TRUE, p_IsActive := p_IsActive_e6bdbe8a9664, p_UIConfig := p_UIConfig_e6bdbe8a9664, p_UIConfig_Clear := TRUE);
    END IF;
  END IF;
END $mj$;

-- Save MJ: API Application Scopes (core SP call only)
DO $mj$
DECLARE
  p_ID_13aa9c28bfb1 UUID;
  p_ApplicationID_13aa9c28bfb1 UUID;
  p_ScopeID_13aa9c28bfb1 UUID;
  p_ResourcePattern_13aa9c28bfb1 VARCHAR(750);
  p_PatternType_13aa9c28bfb1 VARCHAR(20);
  p_IsDeny_13aa9c28bfb1 BOOLEAN;
  p_Priority_13aa9c28bfb1 INTEGER;
  p_RowFilterID_13aa9c28bfb1 UUID;
BEGIN
  p_ID_13aa9c28bfb1 := '8DBCDC79-062E-48D1-B665-29AF4D1E2A0E';
  p_ApplicationID_13aa9c28bfb1 := (
    SELECT
      "ID"
    FROM
      "${mjSchema}"."APIApplication"
    WHERE
      LOWER("Name") = LOWER('MJAPI')
  );
  p_ScopeID_13aa9c28bfb1 := (
    SELECT
      "ID"
    FROM
      "${mjSchema}"."APIScope"
    WHERE
      LOWER("FullPath") = LOWER('forms:read')
  );
  p_ResourcePattern_13aa9c28bfb1 := '*';
  p_PatternType_13aa9c28bfb1 := 'Include';
  p_IsDeny_13aa9c28bfb1 := FALSE;
  p_Priority_13aa9c28bfb1 := 0;
  IF NOT EXISTS (SELECT 1 FROM "${mjSchema}"."APIApplicationScope" WHERE "ID" = p_ID_13aa9c28bfb1) THEN
    IF EXISTS (
      SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
       WHERE n.nspname = '${mjSchema}' AND p.proname = 'spCreateAPIApplicationScope'
         AND p.pronargs = 1 AND p.proargtypes[0] = 'jsonb'::regtype
    ) THEN
      PERFORM "${mjSchema}"."spCreateAPIApplicationScope"(p_data := jsonb_build_object(
    'ID', p_ID_13aa9c28bfb1,
    'ApplicationID', p_ApplicationID_13aa9c28bfb1,
    'ScopeID', p_ScopeID_13aa9c28bfb1,
    'ResourcePattern', p_ResourcePattern_13aa9c28bfb1,
    'PatternType', p_PatternType_13aa9c28bfb1,
    'IsDeny', p_IsDeny_13aa9c28bfb1,
    'Priority', p_Priority_13aa9c28bfb1,
    'RowFilterID', p_RowFilterID_13aa9c28bfb1
  ));
    ELSE
      PERFORM "${mjSchema}"."spCreateAPIApplicationScope"(p_ID := p_ID_13aa9c28bfb1, p_ApplicationID := p_ApplicationID_13aa9c28bfb1, p_ScopeID := p_ScopeID_13aa9c28bfb1, p_ResourcePattern := p_ResourcePattern_13aa9c28bfb1, p_PatternType := p_PatternType_13aa9c28bfb1, p_IsDeny := p_IsDeny_13aa9c28bfb1, p_Priority := p_Priority_13aa9c28bfb1, p_RowFilterID := p_RowFilterID_13aa9c28bfb1, p_RowFilterID_Clear := TRUE);
    END IF;
  ELSE
    IF EXISTS (
      SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
       WHERE n.nspname = '${mjSchema}' AND p.proname = 'spUpdateAPIApplicationScope'
         AND p.pronargs = 1 AND p.proargtypes[0] = 'jsonb'::regtype
    ) THEN
      PERFORM "${mjSchema}"."spUpdateAPIApplicationScope"(p_data := jsonb_build_object(
    'ID', p_ID_13aa9c28bfb1,
    'ApplicationID', p_ApplicationID_13aa9c28bfb1,
    'ScopeID', p_ScopeID_13aa9c28bfb1,
    'ResourcePattern', p_ResourcePattern_13aa9c28bfb1,
    'PatternType', p_PatternType_13aa9c28bfb1,
    'IsDeny', p_IsDeny_13aa9c28bfb1,
    'Priority', p_Priority_13aa9c28bfb1,
    'RowFilterID', p_RowFilterID_13aa9c28bfb1
  ));
    ELSE
      PERFORM "${mjSchema}"."spUpdateAPIApplicationScope"(p_ID := p_ID_13aa9c28bfb1, p_ApplicationID := p_ApplicationID_13aa9c28bfb1, p_ScopeID := p_ScopeID_13aa9c28bfb1, p_ResourcePattern := p_ResourcePattern_13aa9c28bfb1, p_PatternType := p_PatternType_13aa9c28bfb1, p_IsDeny := p_IsDeny_13aa9c28bfb1, p_Priority := p_Priority_13aa9c28bfb1, p_RowFilterID := p_RowFilterID_13aa9c28bfb1, p_RowFilterID_Clear := TRUE);
    END IF;
  END IF;
END $mj$;

-- Save MJ: API Application Scopes (core SP call only)
DO $mj$
DECLARE
  p_ID_55d42bd7b44f UUID;
  p_ApplicationID_55d42bd7b44f UUID;
  p_ScopeID_55d42bd7b44f UUID;
  p_ResourcePattern_55d42bd7b44f VARCHAR(750);
  p_PatternType_55d42bd7b44f VARCHAR(20);
  p_IsDeny_55d42bd7b44f BOOLEAN;
  p_Priority_55d42bd7b44f INTEGER;
  p_RowFilterID_55d42bd7b44f UUID;
BEGIN
  p_ID_55d42bd7b44f := '11DCD8CF-FF3A-403D-90A4-DFB788CC0364';
  p_ApplicationID_55d42bd7b44f := (
    SELECT
      "ID"
    FROM
      "${mjSchema}"."APIApplication"
    WHERE
      LOWER("Name") = LOWER('MJAPI')
  );
  p_ScopeID_55d42bd7b44f := (
    SELECT
      "ID"
    FROM
      "${mjSchema}"."APIScope"
    WHERE
      LOWER("FullPath") = LOWER('forms:write')
  );
  p_ResourcePattern_55d42bd7b44f := '*';
  p_PatternType_55d42bd7b44f := 'Include';
  p_IsDeny_55d42bd7b44f := FALSE;
  p_Priority_55d42bd7b44f := 0;
  IF NOT EXISTS (SELECT 1 FROM "${mjSchema}"."APIApplicationScope" WHERE "ID" = p_ID_55d42bd7b44f) THEN
    IF EXISTS (
      SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
       WHERE n.nspname = '${mjSchema}' AND p.proname = 'spCreateAPIApplicationScope'
         AND p.pronargs = 1 AND p.proargtypes[0] = 'jsonb'::regtype
    ) THEN
      PERFORM "${mjSchema}"."spCreateAPIApplicationScope"(p_data := jsonb_build_object(
    'ID', p_ID_55d42bd7b44f,
    'ApplicationID', p_ApplicationID_55d42bd7b44f,
    'ScopeID', p_ScopeID_55d42bd7b44f,
    'ResourcePattern', p_ResourcePattern_55d42bd7b44f,
    'PatternType', p_PatternType_55d42bd7b44f,
    'IsDeny', p_IsDeny_55d42bd7b44f,
    'Priority', p_Priority_55d42bd7b44f,
    'RowFilterID', p_RowFilterID_55d42bd7b44f
  ));
    ELSE
      PERFORM "${mjSchema}"."spCreateAPIApplicationScope"(p_ID := p_ID_55d42bd7b44f, p_ApplicationID := p_ApplicationID_55d42bd7b44f, p_ScopeID := p_ScopeID_55d42bd7b44f, p_ResourcePattern := p_ResourcePattern_55d42bd7b44f, p_PatternType := p_PatternType_55d42bd7b44f, p_IsDeny := p_IsDeny_55d42bd7b44f, p_Priority := p_Priority_55d42bd7b44f, p_RowFilterID := p_RowFilterID_55d42bd7b44f, p_RowFilterID_Clear := TRUE);
    END IF;
  ELSE
    IF EXISTS (
      SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
       WHERE n.nspname = '${mjSchema}' AND p.proname = 'spUpdateAPIApplicationScope'
         AND p.pronargs = 1 AND p.proargtypes[0] = 'jsonb'::regtype
    ) THEN
      PERFORM "${mjSchema}"."spUpdateAPIApplicationScope"(p_data := jsonb_build_object(
    'ID', p_ID_55d42bd7b44f,
    'ApplicationID', p_ApplicationID_55d42bd7b44f,
    'ScopeID', p_ScopeID_55d42bd7b44f,
    'ResourcePattern', p_ResourcePattern_55d42bd7b44f,
    'PatternType', p_PatternType_55d42bd7b44f,
    'IsDeny', p_IsDeny_55d42bd7b44f,
    'Priority', p_Priority_55d42bd7b44f,
    'RowFilterID', p_RowFilterID_55d42bd7b44f
  ));
    ELSE
      PERFORM "${mjSchema}"."spUpdateAPIApplicationScope"(p_ID := p_ID_55d42bd7b44f, p_ApplicationID := p_ApplicationID_55d42bd7b44f, p_ScopeID := p_ScopeID_55d42bd7b44f, p_ResourcePattern := p_ResourcePattern_55d42bd7b44f, p_PatternType := p_PatternType_55d42bd7b44f, p_IsDeny := p_IsDeny_55d42bd7b44f, p_Priority := p_Priority_55d42bd7b44f, p_RowFilterID := p_RowFilterID_55d42bd7b44f, p_RowFilterID_Clear := TRUE);
    END IF;
  END IF;
END $mj$;

-- Save MJ: Remote Operation Categories (core SP call only)
DO $mj$
DECLARE
  p_ID_9ab2e10693f8 UUID;
  p_Name_9ab2e10693f8 VARCHAR(255);
  p_Description_9ab2e10693f8 TEXT;
  p_ParentID_9ab2e10693f8 UUID;
BEGIN
  p_ID_9ab2e10693f8 := '180A2931-7AAE-4545-9F2C-FD933176DC3D';
  p_Name_9ab2e10693f8 := 'Forms';
  p_Description_9ab2e10693f8 := 'MJ Forms: publish, clone, template, archive and restore forms; issue and manage share links; configure on-submit automations; report on responses; and the respondent read and save path.';
  IF NOT EXISTS (SELECT 1 FROM "${mjSchema}"."RemoteOperationCategory" WHERE "ID" = p_ID_9ab2e10693f8) THEN
    IF EXISTS (
      SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
       WHERE n.nspname = '${mjSchema}' AND p.proname = 'spCreateRemoteOperationCategory'
         AND p.pronargs = 1 AND p.proargtypes[0] = 'jsonb'::regtype
    ) THEN
      PERFORM "${mjSchema}"."spCreateRemoteOperationCategory"(p_data := jsonb_build_object(
    'ID', p_ID_9ab2e10693f8,
    'Name', p_Name_9ab2e10693f8,
    'Description', p_Description_9ab2e10693f8,
    'ParentID', p_ParentID_9ab2e10693f8
  ));
    ELSE
      PERFORM "${mjSchema}"."spCreateRemoteOperationCategory"(p_ID := p_ID_9ab2e10693f8, p_Name := p_Name_9ab2e10693f8, p_Description := p_Description_9ab2e10693f8, p_ParentID := p_ParentID_9ab2e10693f8, p_ParentID_Clear := TRUE);
    END IF;
  ELSE
    IF EXISTS (
      SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
       WHERE n.nspname = '${mjSchema}' AND p.proname = 'spUpdateRemoteOperationCategory'
         AND p.pronargs = 1 AND p.proargtypes[0] = 'jsonb'::regtype
    ) THEN
      PERFORM "${mjSchema}"."spUpdateRemoteOperationCategory"(p_data := jsonb_build_object(
    'ID', p_ID_9ab2e10693f8,
    'Name', p_Name_9ab2e10693f8,
    'Description', p_Description_9ab2e10693f8,
    'ParentID', p_ParentID_9ab2e10693f8
  ));
    ELSE
      PERFORM "${mjSchema}"."spUpdateRemoteOperationCategory"(p_ID := p_ID_9ab2e10693f8, p_Name := p_Name_9ab2e10693f8, p_Description := p_Description_9ab2e10693f8, p_ParentID := p_ParentID_9ab2e10693f8, p_ParentID_Clear := TRUE);
    END IF;
  END IF;
END $mj$;

-- Save MJ: Remote Operations (core SP call only)
DO $mj$
DECLARE
  p_ID_04faee29678c UUID;
  p_Name_04faee29678c VARCHAR(255);
  p_OperationKey_04faee29678c VARCHAR(255);
  p_CategoryID_04faee29678c UUID;
  p_Description_04faee29678c TEXT;
  p_InputTypeName_04faee29678c VARCHAR(255);
  p_InputTypeDefinition_04faee29678c TEXT;
  p_InputTypeIsArray_04faee29678c BOOLEAN;
  p_OutputTypeName_04faee29678c VARCHAR(255);
  p_OutputTypeDefinition_04faee29678c TEXT;
  p_OutputTypeIsArray_04faee29678c BOOLEAN;
  p_ExecutionMode_04faee29678c VARCHAR(20);
  p_RequiredScope_04faee29678c VARCHAR(255);
  p_RequiresSystemUser_04faee29678c BOOLEAN;
  p_GenerationType_04faee29678c VARCHAR(20);
  p_Code_04faee29678c TEXT;
  p_CodeApprovalStatus_04faee29678c VARCHAR(20);
  p_CodeApprovedByUserID_04faee29678c UUID;
  p_CodeApprovedAt_04faee29678c TIMESTAMPTZ;
  p_ContractFingerprint_04faee29678c VARCHAR(100);
  p_Status_04faee29678c VARCHAR(20);
  p_CacheTTLSeconds_04faee29678c INTEGER;
  p_TimeoutMS_04faee29678c INTEGER;
  p_MaxConcurrency_04faee29678c INTEGER;
  p_CodeLocked_04faee29678c BOOLEAN;
  p_CodeComments_04faee29678c TEXT;
  p_Libraries_04faee29678c TEXT;
BEGIN
  p_ID_04faee29678c := 'A4E84F51-2A3B-4258-B041-24ABBA7EDBFE';
  p_Name_04faee29678c := 'Publish Form';
  p_OperationKey_04faee29678c := 'Forms.PublishForm';
  p_CategoryID_04faee29678c := (
    SELECT
      "ID"
    FROM
      "${mjSchema}"."RemoteOperationCategory"
    WHERE
      LOWER("Name") = LOWER('Forms')
  );
  p_Description_04faee29678c := 'Publish a form''s current authored structure as a new version, server-side and in one transaction: read the live rows, build the snapshot with the contracts builder, refuse it if any rule fails the strict parsers, retire the incumbent Published version, insert the new one and mark the form Published. Template forms are refused.';
  p_InputTypeName_04faee29678c := 'FormsPublishFormInput';
  p_InputTypeDefinition_04faee29678c := '/**
 * Input for `Forms.PublishForm`.
 *
 * Publishes the form''s CURRENT authored structure as a new version: the server reads the live rows,
 * builds the snapshot with the contracts builder, gates it on the strict rule parsers, retires the
 * incumbent and inserts the new Published version in one transaction. Nothing the client holds is
 * trusted, so the only input is which form.
 *
 * NO import statements — definitions are emitted verbatim into remote_operations.ts.
 */
export interface FormsPublishFormInput {
    /** The `MJ_BizApps_Forms: Forms` row to publish. Template forms are refused. */
    FormID: string;
}
';
  p_InputTypeIsArray_04faee29678c := FALSE;
  p_OutputTypeName_04faee29678c := 'FormsPublishFormOutput';
  p_OutputTypeDefinition_04faee29678c := '/**
 * Output for `Forms.PublishForm`.
 *
 * NO import statements — definitions are emitted verbatim into remote_operations.ts.
 */
export interface FormsPublishFormOutput {
    /** The new `MJ_BizApps_Forms: Form Versions` row, now the form''s one Published version. */
    FormVersionID: string;
    /** Its version number: the form''s highest existing VersionNumber plus one. */
    VersionNumber: number;
    /** Versions this publish moved from Published to Retired (empty on a first publish). */
    RetiredVersionIDs: string[];
}
';
  p_OutputTypeIsArray_04faee29678c := FALSE;
  p_ExecutionMode_04faee29678c := 'Sync';
  p_RequiredScope_04faee29678c := 'forms:write';
  p_RequiresSystemUser_04faee29678c := FALSE;
  p_GenerationType_04faee29678c := 'Manual';
  p_CodeApprovalStatus_04faee29678c := 'Approved';
  p_Status_04faee29678c := 'Active';
  p_CodeLocked_04faee29678c := FALSE;
  IF NOT EXISTS (SELECT 1 FROM "${mjSchema}"."RemoteOperation" WHERE "ID" = p_ID_04faee29678c) THEN
    IF EXISTS (
      SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
       WHERE n.nspname = '${mjSchema}' AND p.proname = 'spCreateRemoteOperation'
         AND p.pronargs = 1 AND p.proargtypes[0] = 'jsonb'::regtype
    ) THEN
      PERFORM "${mjSchema}"."spCreateRemoteOperation"(p_data := jsonb_build_object(
    'ID', p_ID_04faee29678c,
    'Name', p_Name_04faee29678c,
    'OperationKey', p_OperationKey_04faee29678c,
    'CategoryID', p_CategoryID_04faee29678c,
    'Description', p_Description_04faee29678c,
    'InputTypeName', p_InputTypeName_04faee29678c,
    'InputTypeDefinition', p_InputTypeDefinition_04faee29678c,
    'InputTypeIsArray', p_InputTypeIsArray_04faee29678c,
    'OutputTypeName', p_OutputTypeName_04faee29678c,
    'OutputTypeDefinition', p_OutputTypeDefinition_04faee29678c,
    'OutputTypeIsArray', p_OutputTypeIsArray_04faee29678c,
    'ExecutionMode', p_ExecutionMode_04faee29678c,
    'RequiredScope', p_RequiredScope_04faee29678c,
    'RequiresSystemUser', p_RequiresSystemUser_04faee29678c,
    'GenerationType', p_GenerationType_04faee29678c,
    'Code', p_Code_04faee29678c,
    'CodeApprovalStatus', p_CodeApprovalStatus_04faee29678c,
    'CodeApprovedByUserID', p_CodeApprovedByUserID_04faee29678c,
    'CodeApprovedAt', p_CodeApprovedAt_04faee29678c,
    'ContractFingerprint', p_ContractFingerprint_04faee29678c,
    'Status', p_Status_04faee29678c,
    'CacheTTLSeconds', p_CacheTTLSeconds_04faee29678c,
    'TimeoutMS', p_TimeoutMS_04faee29678c,
    'MaxConcurrency', p_MaxConcurrency_04faee29678c,
    'CodeLocked', p_CodeLocked_04faee29678c,
    'CodeComments', p_CodeComments_04faee29678c,
    'Libraries', p_Libraries_04faee29678c
  ));
    ELSE
      PERFORM "${mjSchema}"."spCreateRemoteOperation"(p_ID := p_ID_04faee29678c, p_Name := p_Name_04faee29678c, p_OperationKey := p_OperationKey_04faee29678c, p_CategoryID := p_CategoryID_04faee29678c, p_Description := p_Description_04faee29678c, p_InputTypeName := p_InputTypeName_04faee29678c, p_InputTypeDefinition := p_InputTypeDefinition_04faee29678c, p_InputTypeIsArray := p_InputTypeIsArray_04faee29678c, p_OutputTypeName := p_OutputTypeName_04faee29678c, p_OutputTypeDefinition := p_OutputTypeDefinition_04faee29678c, p_OutputTypeIsArray := p_OutputTypeIsArray_04faee29678c, p_ExecutionMode := p_ExecutionMode_04faee29678c, p_RequiredScope := p_RequiredScope_04faee29678c, p_RequiresSystemUser := p_RequiresSystemUser_04faee29678c, p_GenerationType := p_GenerationType_04faee29678c, p_Code := p_Code_04faee29678c, p_Code_Clear := TRUE, p_CodeApprovalStatus := p_CodeApprovalStatus_04faee29678c, p_CodeApprovedByUserID := p_CodeApprovedByUserID_04faee29678c, p_CodeApprovedByUserID_Clear := TRUE, p_CodeApprovedAt := p_CodeApprovedAt_04faee29678c, p_CodeApprovedAt_Clear := TRUE, p_ContractFingerprint := p_ContractFingerprint_04faee29678c, p_ContractFingerprint_Clear := TRUE, p_Status := p_Status_04faee29678c, p_CacheTTLSeconds := p_CacheTTLSeconds_04faee29678c, p_CacheTTLSeconds_Clear := TRUE, p_TimeoutMS := p_TimeoutMS_04faee29678c, p_TimeoutMS_Clear := TRUE, p_MaxConcurrency := p_MaxConcurrency_04faee29678c, p_MaxConcurrency_Clear := TRUE, p_CodeLocked := p_CodeLocked_04faee29678c, p_CodeComments := p_CodeComments_04faee29678c, p_CodeComments_Clear := TRUE, p_Libraries := p_Libraries_04faee29678c, p_Libraries_Clear := TRUE);
    END IF;
  ELSE
    IF EXISTS (
      SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
       WHERE n.nspname = '${mjSchema}' AND p.proname = 'spUpdateRemoteOperation'
         AND p.pronargs = 1 AND p.proargtypes[0] = 'jsonb'::regtype
    ) THEN
      PERFORM "${mjSchema}"."spUpdateRemoteOperation"(p_data := jsonb_build_object(
    'ID', p_ID_04faee29678c,
    'Name', p_Name_04faee29678c,
    'OperationKey', p_OperationKey_04faee29678c,
    'CategoryID', p_CategoryID_04faee29678c,
    'Description', p_Description_04faee29678c,
    'InputTypeName', p_InputTypeName_04faee29678c,
    'InputTypeDefinition', p_InputTypeDefinition_04faee29678c,
    'InputTypeIsArray', p_InputTypeIsArray_04faee29678c,
    'OutputTypeName', p_OutputTypeName_04faee29678c,
    'OutputTypeDefinition', p_OutputTypeDefinition_04faee29678c,
    'OutputTypeIsArray', p_OutputTypeIsArray_04faee29678c,
    'ExecutionMode', p_ExecutionMode_04faee29678c,
    'RequiredScope', p_RequiredScope_04faee29678c,
    'RequiresSystemUser', p_RequiresSystemUser_04faee29678c,
    'GenerationType', p_GenerationType_04faee29678c,
    'Code', p_Code_04faee29678c,
    'CodeApprovalStatus', p_CodeApprovalStatus_04faee29678c,
    'CodeApprovedByUserID', p_CodeApprovedByUserID_04faee29678c,
    'CodeApprovedAt', p_CodeApprovedAt_04faee29678c,
    'ContractFingerprint', p_ContractFingerprint_04faee29678c,
    'Status', p_Status_04faee29678c,
    'CacheTTLSeconds', p_CacheTTLSeconds_04faee29678c,
    'TimeoutMS', p_TimeoutMS_04faee29678c,
    'MaxConcurrency', p_MaxConcurrency_04faee29678c,
    'CodeLocked', p_CodeLocked_04faee29678c,
    'CodeComments', p_CodeComments_04faee29678c,
    'Libraries', p_Libraries_04faee29678c
  ));
    ELSE
      PERFORM "${mjSchema}"."spUpdateRemoteOperation"(p_ID := p_ID_04faee29678c, p_Name := p_Name_04faee29678c, p_OperationKey := p_OperationKey_04faee29678c, p_CategoryID := p_CategoryID_04faee29678c, p_Description := p_Description_04faee29678c, p_InputTypeName := p_InputTypeName_04faee29678c, p_InputTypeDefinition := p_InputTypeDefinition_04faee29678c, p_InputTypeIsArray := p_InputTypeIsArray_04faee29678c, p_OutputTypeName := p_OutputTypeName_04faee29678c, p_OutputTypeDefinition := p_OutputTypeDefinition_04faee29678c, p_OutputTypeIsArray := p_OutputTypeIsArray_04faee29678c, p_ExecutionMode := p_ExecutionMode_04faee29678c, p_RequiredScope := p_RequiredScope_04faee29678c, p_RequiresSystemUser := p_RequiresSystemUser_04faee29678c, p_GenerationType := p_GenerationType_04faee29678c, p_Code := p_Code_04faee29678c, p_Code_Clear := TRUE, p_CodeApprovalStatus := p_CodeApprovalStatus_04faee29678c, p_CodeApprovedByUserID := p_CodeApprovedByUserID_04faee29678c, p_CodeApprovedByUserID_Clear := TRUE, p_CodeApprovedAt := p_CodeApprovedAt_04faee29678c, p_CodeApprovedAt_Clear := TRUE, p_ContractFingerprint := p_ContractFingerprint_04faee29678c, p_ContractFingerprint_Clear := TRUE, p_Status := p_Status_04faee29678c, p_CacheTTLSeconds := p_CacheTTLSeconds_04faee29678c, p_CacheTTLSeconds_Clear := TRUE, p_TimeoutMS := p_TimeoutMS_04faee29678c, p_TimeoutMS_Clear := TRUE, p_MaxConcurrency := p_MaxConcurrency_04faee29678c, p_MaxConcurrency_Clear := TRUE, p_CodeLocked := p_CodeLocked_04faee29678c, p_CodeComments := p_CodeComments_04faee29678c, p_CodeComments_Clear := TRUE, p_Libraries := p_Libraries_04faee29678c, p_Libraries_Clear := TRUE);
    END IF;
  END IF;
END $mj$;

-- Save MJ: Remote Operations (core SP call only)
DO $mj$
DECLARE
  p_ID_97dd7bce9c45 UUID;
  p_Name_97dd7bce9c45 VARCHAR(255);
  p_OperationKey_97dd7bce9c45 VARCHAR(255);
  p_CategoryID_97dd7bce9c45 UUID;
  p_Description_97dd7bce9c45 TEXT;
  p_InputTypeName_97dd7bce9c45 VARCHAR(255);
  p_InputTypeDefinition_97dd7bce9c45 TEXT;
  p_InputTypeIsArray_97dd7bce9c45 BOOLEAN;
  p_OutputTypeName_97dd7bce9c45 VARCHAR(255);
  p_OutputTypeDefinition_97dd7bce9c45 TEXT;
  p_OutputTypeIsArray_97dd7bce9c45 BOOLEAN;
  p_ExecutionMode_97dd7bce9c45 VARCHAR(20);
  p_RequiredScope_97dd7bce9c45 VARCHAR(255);
  p_RequiresSystemUser_97dd7bce9c45 BOOLEAN;
  p_GenerationType_97dd7bce9c45 VARCHAR(20);
  p_Code_97dd7bce9c45 TEXT;
  p_CodeApprovalStatus_97dd7bce9c45 VARCHAR(20);
  p_CodeApprovedByUserID_97dd7bce9c45 UUID;
  p_CodeApprovedAt_97dd7bce9c45 TIMESTAMPTZ;
  p_ContractFingerprint_97dd7bce9c45 VARCHAR(100);
  p_Status_97dd7bce9c45 VARCHAR(20);
  p_CacheTTLSeconds_97dd7bce9c45 INTEGER;
  p_TimeoutMS_97dd7bce9c45 INTEGER;
  p_MaxConcurrency_97dd7bce9c45 INTEGER;
  p_CodeLocked_97dd7bce9c45 BOOLEAN;
  p_CodeComments_97dd7bce9c45 TEXT;
  p_Libraries_97dd7bce9c45 TEXT;
BEGIN
  p_ID_97dd7bce9c45 := 'AE3999C9-EA19-4301-8F19-AA3D53B928EF';
  p_Name_97dd7bce9c45 := 'Clone Form';
  p_OperationKey_97dd7bce9c45 := 'Forms.CloneForm';
  p_CategoryID_97dd7bce9c45 := (
    SELECT
      "ID"
    FROM
      "${mjSchema}"."RemoteOperationCategory"
    WHERE
      LOWER("Name") = LOWER('Forms')
  );
  p_Description_97dd7bce9c45 := 'Copy a form''s whole authored tree (pages, questions, options, screens, bindings, automations) into a new Draft form or a template in one transaction, rewriting every rule and field mapping that named a copied question or page. Nothing is left behind on failure. Also the save-as-template verb.';
  p_InputTypeName_97dd7bce9c45 := 'FormsCloneFormInput';
  p_InputTypeDefinition_97dd7bce9c45 := '/**
 * Input for `Forms.CloneForm`.
 *
 * Copies a form''s whole authored tree (pages, questions, options, screens, entity bindings,
 * automations) into a new form or template in one transaction, then rewrites every rule and field
 * mapping that referenced a copied question or page by id. Also the "save as template" verb.
 *
 * NO import statements — definitions are emitted verbatim into remote_operations.ts.
 */
export interface FormsCloneFormInput {
    /** The form (or template) to copy. */
    SourceFormID: string;
    /** Name for the copy. Omitted or blank: the server derives one from the source''s name. */
    Name?: string;
    /** Description for the copy. Omitted: the source''s carries over. `null` clears it. */
    Description?: string | null;
    /** `true` produces a template (`IsTemplate = 1`) whose `TemplateSourceFormID` is SourceFormID, which is what the builder''s "Saved as template" indicator looks up; `false` a working Draft form. */
    AsTemplate: boolean;
}
';
  p_InputTypeIsArray_97dd7bce9c45 := FALSE;
  p_OutputTypeName_97dd7bce9c45 := 'FormsCloneFormOutput';
  p_OutputTypeDefinition_97dd7bce9c45 := '/**
 * Output for `Forms.CloneForm`. The counts describe what was copied, so a caller can confirm the
 * copy is whole without re-reading it.
 *
 * NO import statements — definitions are emitted verbatim into remote_operations.ts.
 */
export interface FormsCloneFormOutput {
    /** The new form''s (or template''s) id. */
    FormID: string;
    /** The copy''s `TemplateSourceFormID`: the input''s SourceFormID when AsTemplate, else `null`. */
    TemplateSourceFormID: string | null;
    /** Pages copied. */
    PageCount: number;
    /** Questions copied. */
    QuestionCount: number;
    /** Question options copied. */
    OptionCount: number;
    /** Welcome and ending screens copied. */
    ScreenCount: number;
    /** Automations copied. */
    AutomationCount: number;
    /** Entity bindings copied. */
    BindingCount: number;
    /** References that could not be carried over (a rule naming a question the source no longer has). Usually empty. */
    Warnings: string[];
}
';
  p_OutputTypeIsArray_97dd7bce9c45 := FALSE;
  p_ExecutionMode_97dd7bce9c45 := 'Sync';
  p_RequiredScope_97dd7bce9c45 := 'forms:write';
  p_RequiresSystemUser_97dd7bce9c45 := FALSE;
  p_GenerationType_97dd7bce9c45 := 'Manual';
  p_CodeApprovalStatus_97dd7bce9c45 := 'Approved';
  p_Status_97dd7bce9c45 := 'Active';
  p_CodeLocked_97dd7bce9c45 := FALSE;
  IF NOT EXISTS (SELECT 1 FROM "${mjSchema}"."RemoteOperation" WHERE "ID" = p_ID_97dd7bce9c45) THEN
    IF EXISTS (
      SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
       WHERE n.nspname = '${mjSchema}' AND p.proname = 'spCreateRemoteOperation'
         AND p.pronargs = 1 AND p.proargtypes[0] = 'jsonb'::regtype
    ) THEN
      PERFORM "${mjSchema}"."spCreateRemoteOperation"(p_data := jsonb_build_object(
    'ID', p_ID_97dd7bce9c45,
    'Name', p_Name_97dd7bce9c45,
    'OperationKey', p_OperationKey_97dd7bce9c45,
    'CategoryID', p_CategoryID_97dd7bce9c45,
    'Description', p_Description_97dd7bce9c45,
    'InputTypeName', p_InputTypeName_97dd7bce9c45,
    'InputTypeDefinition', p_InputTypeDefinition_97dd7bce9c45,
    'InputTypeIsArray', p_InputTypeIsArray_97dd7bce9c45,
    'OutputTypeName', p_OutputTypeName_97dd7bce9c45,
    'OutputTypeDefinition', p_OutputTypeDefinition_97dd7bce9c45,
    'OutputTypeIsArray', p_OutputTypeIsArray_97dd7bce9c45,
    'ExecutionMode', p_ExecutionMode_97dd7bce9c45,
    'RequiredScope', p_RequiredScope_97dd7bce9c45,
    'RequiresSystemUser', p_RequiresSystemUser_97dd7bce9c45,
    'GenerationType', p_GenerationType_97dd7bce9c45,
    'Code', p_Code_97dd7bce9c45,
    'CodeApprovalStatus', p_CodeApprovalStatus_97dd7bce9c45,
    'CodeApprovedByUserID', p_CodeApprovedByUserID_97dd7bce9c45,
    'CodeApprovedAt', p_CodeApprovedAt_97dd7bce9c45,
    'ContractFingerprint', p_ContractFingerprint_97dd7bce9c45,
    'Status', p_Status_97dd7bce9c45,
    'CacheTTLSeconds', p_CacheTTLSeconds_97dd7bce9c45,
    'TimeoutMS', p_TimeoutMS_97dd7bce9c45,
    'MaxConcurrency', p_MaxConcurrency_97dd7bce9c45,
    'CodeLocked', p_CodeLocked_97dd7bce9c45,
    'CodeComments', p_CodeComments_97dd7bce9c45,
    'Libraries', p_Libraries_97dd7bce9c45
  ));
    ELSE
      PERFORM "${mjSchema}"."spCreateRemoteOperation"(p_ID := p_ID_97dd7bce9c45, p_Name := p_Name_97dd7bce9c45, p_OperationKey := p_OperationKey_97dd7bce9c45, p_CategoryID := p_CategoryID_97dd7bce9c45, p_Description := p_Description_97dd7bce9c45, p_InputTypeName := p_InputTypeName_97dd7bce9c45, p_InputTypeDefinition := p_InputTypeDefinition_97dd7bce9c45, p_InputTypeIsArray := p_InputTypeIsArray_97dd7bce9c45, p_OutputTypeName := p_OutputTypeName_97dd7bce9c45, p_OutputTypeDefinition := p_OutputTypeDefinition_97dd7bce9c45, p_OutputTypeIsArray := p_OutputTypeIsArray_97dd7bce9c45, p_ExecutionMode := p_ExecutionMode_97dd7bce9c45, p_RequiredScope := p_RequiredScope_97dd7bce9c45, p_RequiresSystemUser := p_RequiresSystemUser_97dd7bce9c45, p_GenerationType := p_GenerationType_97dd7bce9c45, p_Code := p_Code_97dd7bce9c45, p_Code_Clear := TRUE, p_CodeApprovalStatus := p_CodeApprovalStatus_97dd7bce9c45, p_CodeApprovedByUserID := p_CodeApprovedByUserID_97dd7bce9c45, p_CodeApprovedByUserID_Clear := TRUE, p_CodeApprovedAt := p_CodeApprovedAt_97dd7bce9c45, p_CodeApprovedAt_Clear := TRUE, p_ContractFingerprint := p_ContractFingerprint_97dd7bce9c45, p_ContractFingerprint_Clear := TRUE, p_Status := p_Status_97dd7bce9c45, p_CacheTTLSeconds := p_CacheTTLSeconds_97dd7bce9c45, p_CacheTTLSeconds_Clear := TRUE, p_TimeoutMS := p_TimeoutMS_97dd7bce9c45, p_TimeoutMS_Clear := TRUE, p_MaxConcurrency := p_MaxConcurrency_97dd7bce9c45, p_MaxConcurrency_Clear := TRUE, p_CodeLocked := p_CodeLocked_97dd7bce9c45, p_CodeComments := p_CodeComments_97dd7bce9c45, p_CodeComments_Clear := TRUE, p_Libraries := p_Libraries_97dd7bce9c45, p_Libraries_Clear := TRUE);
    END IF;
  ELSE
    IF EXISTS (
      SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
       WHERE n.nspname = '${mjSchema}' AND p.proname = 'spUpdateRemoteOperation'
         AND p.pronargs = 1 AND p.proargtypes[0] = 'jsonb'::regtype
    ) THEN
      PERFORM "${mjSchema}"."spUpdateRemoteOperation"(p_data := jsonb_build_object(
    'ID', p_ID_97dd7bce9c45,
    'Name', p_Name_97dd7bce9c45,
    'OperationKey', p_OperationKey_97dd7bce9c45,
    'CategoryID', p_CategoryID_97dd7bce9c45,
    'Description', p_Description_97dd7bce9c45,
    'InputTypeName', p_InputTypeName_97dd7bce9c45,
    'InputTypeDefinition', p_InputTypeDefinition_97dd7bce9c45,
    'InputTypeIsArray', p_InputTypeIsArray_97dd7bce9c45,
    'OutputTypeName', p_OutputTypeName_97dd7bce9c45,
    'OutputTypeDefinition', p_OutputTypeDefinition_97dd7bce9c45,
    'OutputTypeIsArray', p_OutputTypeIsArray_97dd7bce9c45,
    'ExecutionMode', p_ExecutionMode_97dd7bce9c45,
    'RequiredScope', p_RequiredScope_97dd7bce9c45,
    'RequiresSystemUser', p_RequiresSystemUser_97dd7bce9c45,
    'GenerationType', p_GenerationType_97dd7bce9c45,
    'Code', p_Code_97dd7bce9c45,
    'CodeApprovalStatus', p_CodeApprovalStatus_97dd7bce9c45,
    'CodeApprovedByUserID', p_CodeApprovedByUserID_97dd7bce9c45,
    'CodeApprovedAt', p_CodeApprovedAt_97dd7bce9c45,
    'ContractFingerprint', p_ContractFingerprint_97dd7bce9c45,
    'Status', p_Status_97dd7bce9c45,
    'CacheTTLSeconds', p_CacheTTLSeconds_97dd7bce9c45,
    'TimeoutMS', p_TimeoutMS_97dd7bce9c45,
    'MaxConcurrency', p_MaxConcurrency_97dd7bce9c45,
    'CodeLocked', p_CodeLocked_97dd7bce9c45,
    'CodeComments', p_CodeComments_97dd7bce9c45,
    'Libraries', p_Libraries_97dd7bce9c45
  ));
    ELSE
      PERFORM "${mjSchema}"."spUpdateRemoteOperation"(p_ID := p_ID_97dd7bce9c45, p_Name := p_Name_97dd7bce9c45, p_OperationKey := p_OperationKey_97dd7bce9c45, p_CategoryID := p_CategoryID_97dd7bce9c45, p_Description := p_Description_97dd7bce9c45, p_InputTypeName := p_InputTypeName_97dd7bce9c45, p_InputTypeDefinition := p_InputTypeDefinition_97dd7bce9c45, p_InputTypeIsArray := p_InputTypeIsArray_97dd7bce9c45, p_OutputTypeName := p_OutputTypeName_97dd7bce9c45, p_OutputTypeDefinition := p_OutputTypeDefinition_97dd7bce9c45, p_OutputTypeIsArray := p_OutputTypeIsArray_97dd7bce9c45, p_ExecutionMode := p_ExecutionMode_97dd7bce9c45, p_RequiredScope := p_RequiredScope_97dd7bce9c45, p_RequiresSystemUser := p_RequiresSystemUser_97dd7bce9c45, p_GenerationType := p_GenerationType_97dd7bce9c45, p_Code := p_Code_97dd7bce9c45, p_Code_Clear := TRUE, p_CodeApprovalStatus := p_CodeApprovalStatus_97dd7bce9c45, p_CodeApprovedByUserID := p_CodeApprovedByUserID_97dd7bce9c45, p_CodeApprovedByUserID_Clear := TRUE, p_CodeApprovedAt := p_CodeApprovedAt_97dd7bce9c45, p_CodeApprovedAt_Clear := TRUE, p_ContractFingerprint := p_ContractFingerprint_97dd7bce9c45, p_ContractFingerprint_Clear := TRUE, p_Status := p_Status_97dd7bce9c45, p_CacheTTLSeconds := p_CacheTTLSeconds_97dd7bce9c45, p_CacheTTLSeconds_Clear := TRUE, p_TimeoutMS := p_TimeoutMS_97dd7bce9c45, p_TimeoutMS_Clear := TRUE, p_MaxConcurrency := p_MaxConcurrency_97dd7bce9c45, p_MaxConcurrency_Clear := TRUE, p_CodeLocked := p_CodeLocked_97dd7bce9c45, p_CodeComments := p_CodeComments_97dd7bce9c45, p_CodeComments_Clear := TRUE, p_Libraries := p_Libraries_97dd7bce9c45, p_Libraries_Clear := TRUE);
    END IF;
  END IF;
END $mj$;

-- Save MJ: Remote Operations (core SP call only)
DO $mj$
DECLARE
  p_ID_0d90c1c0485f UUID;
  p_Name_0d90c1c0485f VARCHAR(255);
  p_OperationKey_0d90c1c0485f VARCHAR(255);
  p_CategoryID_0d90c1c0485f UUID;
  p_Description_0d90c1c0485f TEXT;
  p_InputTypeName_0d90c1c0485f VARCHAR(255);
  p_InputTypeDefinition_0d90c1c0485f TEXT;
  p_InputTypeIsArray_0d90c1c0485f BOOLEAN;
  p_OutputTypeName_0d90c1c0485f VARCHAR(255);
  p_OutputTypeDefinition_0d90c1c0485f TEXT;
  p_OutputTypeIsArray_0d90c1c0485f BOOLEAN;
  p_ExecutionMode_0d90c1c0485f VARCHAR(20);
  p_RequiredScope_0d90c1c0485f VARCHAR(255);
  p_RequiresSystemUser_0d90c1c0485f BOOLEAN;
  p_GenerationType_0d90c1c0485f VARCHAR(20);
  p_Code_0d90c1c0485f TEXT;
  p_CodeApprovalStatus_0d90c1c0485f VARCHAR(20);
  p_CodeApprovedByUserID_0d90c1c0485f UUID;
  p_CodeApprovedAt_0d90c1c0485f TIMESTAMPTZ;
  p_ContractFingerprint_0d90c1c0485f VARCHAR(100);
  p_Status_0d90c1c0485f VARCHAR(20);
  p_CacheTTLSeconds_0d90c1c0485f INTEGER;
  p_TimeoutMS_0d90c1c0485f INTEGER;
  p_MaxConcurrency_0d90c1c0485f INTEGER;
  p_CodeLocked_0d90c1c0485f BOOLEAN;
  p_CodeComments_0d90c1c0485f TEXT;
  p_Libraries_0d90c1c0485f TEXT;
BEGIN
  p_ID_0d90c1c0485f := 'E1393600-D93C-43D7-A550-470876E2A4E5';
  p_Name_0d90c1c0485f := 'Create Form From Template';
  p_OperationKey_0d90c1c0485f := 'Forms.CreateFormFromTemplate';
  p_CategoryID_0d90c1c0485f := (
    SELECT
      "ID"
    FROM
      "${mjSchema}"."RemoteOperationCategory"
    WHERE
      LOWER("Name") = LOWER('Forms')
  );
  p_Description_0d90c1c0485f := 'Create a new Draft form from a saved template or a starter gallery blueprint, in one transaction.';
  p_InputTypeName_0d90c1c0485f := 'FormsCreateFormFromTemplateInput';
  p_InputTypeDefinition_0d90c1c0485f := '/**
 * Input for `Forms.CreateFormFromTemplate`.
 *
 * Exactly one source: a SAVED template (a form row with `IsTemplate = 1`) or a STARTER blueprint
 * from the built-in gallery. The union makes "both" and "neither" unrepresentable to a typed caller;
 * the server still refuses them, because the wire is JSON.
 *
 * NO import statements — definitions are emitted verbatim into remote_operations.ts.
 */
export type FormsCreateFormFromTemplateInput =
    | {
          /** A saved template''s form id. */
          TemplateFormID: string;
          TemplateKey?: never;
          /** Name for the new form. Omitted or blank: the template''s name. */
          Name?: string;
      }
    | {
          TemplateFormID?: never;
          /** A starter gallery key (`STARTER_TEMPLATE_KEYS` in the contracts). Unknown keys are refused. */
          TemplateKey: string;
          /** Name for the new form. Omitted or blank: the starter''s name. */
          Name?: string;
      };
';
  p_InputTypeIsArray_0d90c1c0485f := FALSE;
  p_OutputTypeName_0d90c1c0485f := 'FormsCreateFormFromTemplateOutput';
  p_OutputTypeDefinition_0d90c1c0485f := '/**
 * Output for `Forms.CreateFormFromTemplate`. The new form is a Draft; publishing is a separate verb.
 *
 * NO import statements — definitions are emitted verbatim into remote_operations.ts.
 */
export interface FormsCreateFormFromTemplateOutput {
    /** The new Draft form''s id. */
    FormID: string;
    /** References a saved template''s copy could not carry over (a rule naming a question the template no longer has), for the author to fix. Always empty for a starter key. */
    Warnings: string[];
}
';
  p_OutputTypeIsArray_0d90c1c0485f := FALSE;
  p_ExecutionMode_0d90c1c0485f := 'Sync';
  p_RequiredScope_0d90c1c0485f := 'forms:write';
  p_RequiresSystemUser_0d90c1c0485f := FALSE;
  p_GenerationType_0d90c1c0485f := 'Manual';
  p_CodeApprovalStatus_0d90c1c0485f := 'Approved';
  p_Status_0d90c1c0485f := 'Active';
  p_CodeLocked_0d90c1c0485f := FALSE;
  IF NOT EXISTS (SELECT 1 FROM "${mjSchema}"."RemoteOperation" WHERE "ID" = p_ID_0d90c1c0485f) THEN
    IF EXISTS (
      SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
       WHERE n.nspname = '${mjSchema}' AND p.proname = 'spCreateRemoteOperation'
         AND p.pronargs = 1 AND p.proargtypes[0] = 'jsonb'::regtype
    ) THEN
      PERFORM "${mjSchema}"."spCreateRemoteOperation"(p_data := jsonb_build_object(
    'ID', p_ID_0d90c1c0485f,
    'Name', p_Name_0d90c1c0485f,
    'OperationKey', p_OperationKey_0d90c1c0485f,
    'CategoryID', p_CategoryID_0d90c1c0485f,
    'Description', p_Description_0d90c1c0485f,
    'InputTypeName', p_InputTypeName_0d90c1c0485f,
    'InputTypeDefinition', p_InputTypeDefinition_0d90c1c0485f,
    'InputTypeIsArray', p_InputTypeIsArray_0d90c1c0485f,
    'OutputTypeName', p_OutputTypeName_0d90c1c0485f,
    'OutputTypeDefinition', p_OutputTypeDefinition_0d90c1c0485f,
    'OutputTypeIsArray', p_OutputTypeIsArray_0d90c1c0485f,
    'ExecutionMode', p_ExecutionMode_0d90c1c0485f,
    'RequiredScope', p_RequiredScope_0d90c1c0485f,
    'RequiresSystemUser', p_RequiresSystemUser_0d90c1c0485f,
    'GenerationType', p_GenerationType_0d90c1c0485f,
    'Code', p_Code_0d90c1c0485f,
    'CodeApprovalStatus', p_CodeApprovalStatus_0d90c1c0485f,
    'CodeApprovedByUserID', p_CodeApprovedByUserID_0d90c1c0485f,
    'CodeApprovedAt', p_CodeApprovedAt_0d90c1c0485f,
    'ContractFingerprint', p_ContractFingerprint_0d90c1c0485f,
    'Status', p_Status_0d90c1c0485f,
    'CacheTTLSeconds', p_CacheTTLSeconds_0d90c1c0485f,
    'TimeoutMS', p_TimeoutMS_0d90c1c0485f,
    'MaxConcurrency', p_MaxConcurrency_0d90c1c0485f,
    'CodeLocked', p_CodeLocked_0d90c1c0485f,
    'CodeComments', p_CodeComments_0d90c1c0485f,
    'Libraries', p_Libraries_0d90c1c0485f
  ));
    ELSE
      PERFORM "${mjSchema}"."spCreateRemoteOperation"(p_ID := p_ID_0d90c1c0485f, p_Name := p_Name_0d90c1c0485f, p_OperationKey := p_OperationKey_0d90c1c0485f, p_CategoryID := p_CategoryID_0d90c1c0485f, p_Description := p_Description_0d90c1c0485f, p_InputTypeName := p_InputTypeName_0d90c1c0485f, p_InputTypeDefinition := p_InputTypeDefinition_0d90c1c0485f, p_InputTypeIsArray := p_InputTypeIsArray_0d90c1c0485f, p_OutputTypeName := p_OutputTypeName_0d90c1c0485f, p_OutputTypeDefinition := p_OutputTypeDefinition_0d90c1c0485f, p_OutputTypeIsArray := p_OutputTypeIsArray_0d90c1c0485f, p_ExecutionMode := p_ExecutionMode_0d90c1c0485f, p_RequiredScope := p_RequiredScope_0d90c1c0485f, p_RequiresSystemUser := p_RequiresSystemUser_0d90c1c0485f, p_GenerationType := p_GenerationType_0d90c1c0485f, p_Code := p_Code_0d90c1c0485f, p_Code_Clear := TRUE, p_CodeApprovalStatus := p_CodeApprovalStatus_0d90c1c0485f, p_CodeApprovedByUserID := p_CodeApprovedByUserID_0d90c1c0485f, p_CodeApprovedByUserID_Clear := TRUE, p_CodeApprovedAt := p_CodeApprovedAt_0d90c1c0485f, p_CodeApprovedAt_Clear := TRUE, p_ContractFingerprint := p_ContractFingerprint_0d90c1c0485f, p_ContractFingerprint_Clear := TRUE, p_Status := p_Status_0d90c1c0485f, p_CacheTTLSeconds := p_CacheTTLSeconds_0d90c1c0485f, p_CacheTTLSeconds_Clear := TRUE, p_TimeoutMS := p_TimeoutMS_0d90c1c0485f, p_TimeoutMS_Clear := TRUE, p_MaxConcurrency := p_MaxConcurrency_0d90c1c0485f, p_MaxConcurrency_Clear := TRUE, p_CodeLocked := p_CodeLocked_0d90c1c0485f, p_CodeComments := p_CodeComments_0d90c1c0485f, p_CodeComments_Clear := TRUE, p_Libraries := p_Libraries_0d90c1c0485f, p_Libraries_Clear := TRUE);
    END IF;
  ELSE
    IF EXISTS (
      SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
       WHERE n.nspname = '${mjSchema}' AND p.proname = 'spUpdateRemoteOperation'
         AND p.pronargs = 1 AND p.proargtypes[0] = 'jsonb'::regtype
    ) THEN
      PERFORM "${mjSchema}"."spUpdateRemoteOperation"(p_data := jsonb_build_object(
    'ID', p_ID_0d90c1c0485f,
    'Name', p_Name_0d90c1c0485f,
    'OperationKey', p_OperationKey_0d90c1c0485f,
    'CategoryID', p_CategoryID_0d90c1c0485f,
    'Description', p_Description_0d90c1c0485f,
    'InputTypeName', p_InputTypeName_0d90c1c0485f,
    'InputTypeDefinition', p_InputTypeDefinition_0d90c1c0485f,
    'InputTypeIsArray', p_InputTypeIsArray_0d90c1c0485f,
    'OutputTypeName', p_OutputTypeName_0d90c1c0485f,
    'OutputTypeDefinition', p_OutputTypeDefinition_0d90c1c0485f,
    'OutputTypeIsArray', p_OutputTypeIsArray_0d90c1c0485f,
    'ExecutionMode', p_ExecutionMode_0d90c1c0485f,
    'RequiredScope', p_RequiredScope_0d90c1c0485f,
    'RequiresSystemUser', p_RequiresSystemUser_0d90c1c0485f,
    'GenerationType', p_GenerationType_0d90c1c0485f,
    'Code', p_Code_0d90c1c0485f,
    'CodeApprovalStatus', p_CodeApprovalStatus_0d90c1c0485f,
    'CodeApprovedByUserID', p_CodeApprovedByUserID_0d90c1c0485f,
    'CodeApprovedAt', p_CodeApprovedAt_0d90c1c0485f,
    'ContractFingerprint', p_ContractFingerprint_0d90c1c0485f,
    'Status', p_Status_0d90c1c0485f,
    'CacheTTLSeconds', p_CacheTTLSeconds_0d90c1c0485f,
    'TimeoutMS', p_TimeoutMS_0d90c1c0485f,
    'MaxConcurrency', p_MaxConcurrency_0d90c1c0485f,
    'CodeLocked', p_CodeLocked_0d90c1c0485f,
    'CodeComments', p_CodeComments_0d90c1c0485f,
    'Libraries', p_Libraries_0d90c1c0485f
  ));
    ELSE
      PERFORM "${mjSchema}"."spUpdateRemoteOperation"(p_ID := p_ID_0d90c1c0485f, p_Name := p_Name_0d90c1c0485f, p_OperationKey := p_OperationKey_0d90c1c0485f, p_CategoryID := p_CategoryID_0d90c1c0485f, p_Description := p_Description_0d90c1c0485f, p_InputTypeName := p_InputTypeName_0d90c1c0485f, p_InputTypeDefinition := p_InputTypeDefinition_0d90c1c0485f, p_InputTypeIsArray := p_InputTypeIsArray_0d90c1c0485f, p_OutputTypeName := p_OutputTypeName_0d90c1c0485f, p_OutputTypeDefinition := p_OutputTypeDefinition_0d90c1c0485f, p_OutputTypeIsArray := p_OutputTypeIsArray_0d90c1c0485f, p_ExecutionMode := p_ExecutionMode_0d90c1c0485f, p_RequiredScope := p_RequiredScope_0d90c1c0485f, p_RequiresSystemUser := p_RequiresSystemUser_0d90c1c0485f, p_GenerationType := p_GenerationType_0d90c1c0485f, p_Code := p_Code_0d90c1c0485f, p_Code_Clear := TRUE, p_CodeApprovalStatus := p_CodeApprovalStatus_0d90c1c0485f, p_CodeApprovedByUserID := p_CodeApprovedByUserID_0d90c1c0485f, p_CodeApprovedByUserID_Clear := TRUE, p_CodeApprovedAt := p_CodeApprovedAt_0d90c1c0485f, p_CodeApprovedAt_Clear := TRUE, p_ContractFingerprint := p_ContractFingerprint_0d90c1c0485f, p_ContractFingerprint_Clear := TRUE, p_Status := p_Status_0d90c1c0485f, p_CacheTTLSeconds := p_CacheTTLSeconds_0d90c1c0485f, p_CacheTTLSeconds_Clear := TRUE, p_TimeoutMS := p_TimeoutMS_0d90c1c0485f, p_TimeoutMS_Clear := TRUE, p_MaxConcurrency := p_MaxConcurrency_0d90c1c0485f, p_MaxConcurrency_Clear := TRUE, p_CodeLocked := p_CodeLocked_0d90c1c0485f, p_CodeComments := p_CodeComments_0d90c1c0485f, p_CodeComments_Clear := TRUE, p_Libraries := p_Libraries_0d90c1c0485f, p_Libraries_Clear := TRUE);
    END IF;
  END IF;
END $mj$;

-- Save MJ: Remote Operations (core SP call only)
DO $mj$
DECLARE
  p_ID_ec9d249b759c UUID;
  p_Name_ec9d249b759c VARCHAR(255);
  p_OperationKey_ec9d249b759c VARCHAR(255);
  p_CategoryID_ec9d249b759c UUID;
  p_Description_ec9d249b759c TEXT;
  p_InputTypeName_ec9d249b759c VARCHAR(255);
  p_InputTypeDefinition_ec9d249b759c TEXT;
  p_InputTypeIsArray_ec9d249b759c BOOLEAN;
  p_OutputTypeName_ec9d249b759c VARCHAR(255);
  p_OutputTypeDefinition_ec9d249b759c TEXT;
  p_OutputTypeIsArray_ec9d249b759c BOOLEAN;
  p_ExecutionMode_ec9d249b759c VARCHAR(20);
  p_RequiredScope_ec9d249b759c VARCHAR(255);
  p_RequiresSystemUser_ec9d249b759c BOOLEAN;
  p_GenerationType_ec9d249b759c VARCHAR(20);
  p_Code_ec9d249b759c TEXT;
  p_CodeApprovalStatus_ec9d249b759c VARCHAR(20);
  p_CodeApprovedByUserID_ec9d249b759c UUID;
  p_CodeApprovedAt_ec9d249b759c TIMESTAMPTZ;
  p_ContractFingerprint_ec9d249b759c VARCHAR(100);
  p_Status_ec9d249b759c VARCHAR(20);
  p_CacheTTLSeconds_ec9d249b759c INTEGER;
  p_TimeoutMS_ec9d249b759c INTEGER;
  p_MaxConcurrency_ec9d249b759c INTEGER;
  p_CodeLocked_ec9d249b759c BOOLEAN;
  p_CodeComments_ec9d249b759c TEXT;
  p_Libraries_ec9d249b759c TEXT;
BEGIN
  p_ID_ec9d249b759c := '72871573-D420-479B-923E-39862EBC0B98';
  p_Name_ec9d249b759c := 'Archive Form';
  p_OperationKey_ec9d249b759c := 'Forms.ArchiveForm';
  p_CategoryID_ec9d249b759c := (
    SELECT
      "ID"
    FROM
      "${mjSchema}"."RemoteOperationCategory"
    WHERE
      LOWER("Name") = LOWER('Forms')
  );
  p_Description_ec9d249b759c := 'Archive a form: move it to Closed and close every Active share link in the same transaction, so the public path stops accepting responses.';
  p_InputTypeName_ec9d249b759c := 'FormsFormLifecycleInput';
  p_InputTypeDefinition_ec9d249b759c := '/**
 * Input for `Forms.ArchiveForm` and `Forms.RestoreForm` — one shape, because both name one form and
 * let the server''s status machine decide the rest.
 *
 * NO import statements — definitions are emitted verbatim into remote_operations.ts.
 */
export interface FormsFormLifecycleInput {
    /** The form to archive or restore. */
    FormID: string;
}
';
  p_InputTypeIsArray_ec9d249b759c := FALSE;
  p_OutputTypeName_ec9d249b759c := 'FormsFormLifecycleOutput';
  p_OutputTypeDefinition_ec9d249b759c := '/**
 * Output for `Forms.ArchiveForm` and `Forms.RestoreForm`.
 *
 * Archive moves the form to `Closed` and closes every Active distribution in the same transaction.
 * Restore moves it back to `Published` when it has a Published version, else to `Draft` — so the
 * caller learns which, rather than assuming.
 *
 * NO import statements — definitions are emitted verbatim into remote_operations.ts.
 */
export interface FormsFormLifecycleOutput {
    /** The form acted on. */
    FormID: string;
    /** The form''s status after the verb (the `Form.Status` CHECK values). */
    Status: ''Draft'' | ''Published'' | ''Closed'';
}
';
  p_OutputTypeIsArray_ec9d249b759c := FALSE;
  p_ExecutionMode_ec9d249b759c := 'Sync';
  p_RequiredScope_ec9d249b759c := 'forms:write';
  p_RequiresSystemUser_ec9d249b759c := FALSE;
  p_GenerationType_ec9d249b759c := 'Manual';
  p_CodeApprovalStatus_ec9d249b759c := 'Approved';
  p_Status_ec9d249b759c := 'Active';
  p_CodeLocked_ec9d249b759c := FALSE;
  IF NOT EXISTS (SELECT 1 FROM "${mjSchema}"."RemoteOperation" WHERE "ID" = p_ID_ec9d249b759c) THEN
    IF EXISTS (
      SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
       WHERE n.nspname = '${mjSchema}' AND p.proname = 'spCreateRemoteOperation'
         AND p.pronargs = 1 AND p.proargtypes[0] = 'jsonb'::regtype
    ) THEN
      PERFORM "${mjSchema}"."spCreateRemoteOperation"(p_data := jsonb_build_object(
    'ID', p_ID_ec9d249b759c,
    'Name', p_Name_ec9d249b759c,
    'OperationKey', p_OperationKey_ec9d249b759c,
    'CategoryID', p_CategoryID_ec9d249b759c,
    'Description', p_Description_ec9d249b759c,
    'InputTypeName', p_InputTypeName_ec9d249b759c,
    'InputTypeDefinition', p_InputTypeDefinition_ec9d249b759c,
    'InputTypeIsArray', p_InputTypeIsArray_ec9d249b759c,
    'OutputTypeName', p_OutputTypeName_ec9d249b759c,
    'OutputTypeDefinition', p_OutputTypeDefinition_ec9d249b759c,
    'OutputTypeIsArray', p_OutputTypeIsArray_ec9d249b759c,
    'ExecutionMode', p_ExecutionMode_ec9d249b759c,
    'RequiredScope', p_RequiredScope_ec9d249b759c,
    'RequiresSystemUser', p_RequiresSystemUser_ec9d249b759c,
    'GenerationType', p_GenerationType_ec9d249b759c,
    'Code', p_Code_ec9d249b759c,
    'CodeApprovalStatus', p_CodeApprovalStatus_ec9d249b759c,
    'CodeApprovedByUserID', p_CodeApprovedByUserID_ec9d249b759c,
    'CodeApprovedAt', p_CodeApprovedAt_ec9d249b759c,
    'ContractFingerprint', p_ContractFingerprint_ec9d249b759c,
    'Status', p_Status_ec9d249b759c,
    'CacheTTLSeconds', p_CacheTTLSeconds_ec9d249b759c,
    'TimeoutMS', p_TimeoutMS_ec9d249b759c,
    'MaxConcurrency', p_MaxConcurrency_ec9d249b759c,
    'CodeLocked', p_CodeLocked_ec9d249b759c,
    'CodeComments', p_CodeComments_ec9d249b759c,
    'Libraries', p_Libraries_ec9d249b759c
  ));
    ELSE
      PERFORM "${mjSchema}"."spCreateRemoteOperation"(p_ID := p_ID_ec9d249b759c, p_Name := p_Name_ec9d249b759c, p_OperationKey := p_OperationKey_ec9d249b759c, p_CategoryID := p_CategoryID_ec9d249b759c, p_Description := p_Description_ec9d249b759c, p_InputTypeName := p_InputTypeName_ec9d249b759c, p_InputTypeDefinition := p_InputTypeDefinition_ec9d249b759c, p_InputTypeIsArray := p_InputTypeIsArray_ec9d249b759c, p_OutputTypeName := p_OutputTypeName_ec9d249b759c, p_OutputTypeDefinition := p_OutputTypeDefinition_ec9d249b759c, p_OutputTypeIsArray := p_OutputTypeIsArray_ec9d249b759c, p_ExecutionMode := p_ExecutionMode_ec9d249b759c, p_RequiredScope := p_RequiredScope_ec9d249b759c, p_RequiresSystemUser := p_RequiresSystemUser_ec9d249b759c, p_GenerationType := p_GenerationType_ec9d249b759c, p_Code := p_Code_ec9d249b759c, p_Code_Clear := TRUE, p_CodeApprovalStatus := p_CodeApprovalStatus_ec9d249b759c, p_CodeApprovedByUserID := p_CodeApprovedByUserID_ec9d249b759c, p_CodeApprovedByUserID_Clear := TRUE, p_CodeApprovedAt := p_CodeApprovedAt_ec9d249b759c, p_CodeApprovedAt_Clear := TRUE, p_ContractFingerprint := p_ContractFingerprint_ec9d249b759c, p_ContractFingerprint_Clear := TRUE, p_Status := p_Status_ec9d249b759c, p_CacheTTLSeconds := p_CacheTTLSeconds_ec9d249b759c, p_CacheTTLSeconds_Clear := TRUE, p_TimeoutMS := p_TimeoutMS_ec9d249b759c, p_TimeoutMS_Clear := TRUE, p_MaxConcurrency := p_MaxConcurrency_ec9d249b759c, p_MaxConcurrency_Clear := TRUE, p_CodeLocked := p_CodeLocked_ec9d249b759c, p_CodeComments := p_CodeComments_ec9d249b759c, p_CodeComments_Clear := TRUE, p_Libraries := p_Libraries_ec9d249b759c, p_Libraries_Clear := TRUE);
    END IF;
  ELSE
    IF EXISTS (
      SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
       WHERE n.nspname = '${mjSchema}' AND p.proname = 'spUpdateRemoteOperation'
         AND p.pronargs = 1 AND p.proargtypes[0] = 'jsonb'::regtype
    ) THEN
      PERFORM "${mjSchema}"."spUpdateRemoteOperation"(p_data := jsonb_build_object(
    'ID', p_ID_ec9d249b759c,
    'Name', p_Name_ec9d249b759c,
    'OperationKey', p_OperationKey_ec9d249b759c,
    'CategoryID', p_CategoryID_ec9d249b759c,
    'Description', p_Description_ec9d249b759c,
    'InputTypeName', p_InputTypeName_ec9d249b759c,
    'InputTypeDefinition', p_InputTypeDefinition_ec9d249b759c,
    'InputTypeIsArray', p_InputTypeIsArray_ec9d249b759c,
    'OutputTypeName', p_OutputTypeName_ec9d249b759c,
    'OutputTypeDefinition', p_OutputTypeDefinition_ec9d249b759c,
    'OutputTypeIsArray', p_OutputTypeIsArray_ec9d249b759c,
    'ExecutionMode', p_ExecutionMode_ec9d249b759c,
    'RequiredScope', p_RequiredScope_ec9d249b759c,
    'RequiresSystemUser', p_RequiresSystemUser_ec9d249b759c,
    'GenerationType', p_GenerationType_ec9d249b759c,
    'Code', p_Code_ec9d249b759c,
    'CodeApprovalStatus', p_CodeApprovalStatus_ec9d249b759c,
    'CodeApprovedByUserID', p_CodeApprovedByUserID_ec9d249b759c,
    'CodeApprovedAt', p_CodeApprovedAt_ec9d249b759c,
    'ContractFingerprint', p_ContractFingerprint_ec9d249b759c,
    'Status', p_Status_ec9d249b759c,
    'CacheTTLSeconds', p_CacheTTLSeconds_ec9d249b759c,
    'TimeoutMS', p_TimeoutMS_ec9d249b759c,
    'MaxConcurrency', p_MaxConcurrency_ec9d249b759c,
    'CodeLocked', p_CodeLocked_ec9d249b759c,
    'CodeComments', p_CodeComments_ec9d249b759c,
    'Libraries', p_Libraries_ec9d249b759c
  ));
    ELSE
      PERFORM "${mjSchema}"."spUpdateRemoteOperation"(p_ID := p_ID_ec9d249b759c, p_Name := p_Name_ec9d249b759c, p_OperationKey := p_OperationKey_ec9d249b759c, p_CategoryID := p_CategoryID_ec9d249b759c, p_Description := p_Description_ec9d249b759c, p_InputTypeName := p_InputTypeName_ec9d249b759c, p_InputTypeDefinition := p_InputTypeDefinition_ec9d249b759c, p_InputTypeIsArray := p_InputTypeIsArray_ec9d249b759c, p_OutputTypeName := p_OutputTypeName_ec9d249b759c, p_OutputTypeDefinition := p_OutputTypeDefinition_ec9d249b759c, p_OutputTypeIsArray := p_OutputTypeIsArray_ec9d249b759c, p_ExecutionMode := p_ExecutionMode_ec9d249b759c, p_RequiredScope := p_RequiredScope_ec9d249b759c, p_RequiresSystemUser := p_RequiresSystemUser_ec9d249b759c, p_GenerationType := p_GenerationType_ec9d249b759c, p_Code := p_Code_ec9d249b759c, p_Code_Clear := TRUE, p_CodeApprovalStatus := p_CodeApprovalStatus_ec9d249b759c, p_CodeApprovedByUserID := p_CodeApprovedByUserID_ec9d249b759c, p_CodeApprovedByUserID_Clear := TRUE, p_CodeApprovedAt := p_CodeApprovedAt_ec9d249b759c, p_CodeApprovedAt_Clear := TRUE, p_ContractFingerprint := p_ContractFingerprint_ec9d249b759c, p_ContractFingerprint_Clear := TRUE, p_Status := p_Status_ec9d249b759c, p_CacheTTLSeconds := p_CacheTTLSeconds_ec9d249b759c, p_CacheTTLSeconds_Clear := TRUE, p_TimeoutMS := p_TimeoutMS_ec9d249b759c, p_TimeoutMS_Clear := TRUE, p_MaxConcurrency := p_MaxConcurrency_ec9d249b759c, p_MaxConcurrency_Clear := TRUE, p_CodeLocked := p_CodeLocked_ec9d249b759c, p_CodeComments := p_CodeComments_ec9d249b759c, p_CodeComments_Clear := TRUE, p_Libraries := p_Libraries_ec9d249b759c, p_Libraries_Clear := TRUE);
    END IF;
  END IF;
END $mj$;

-- Save MJ: Remote Operations (core SP call only)
DO $mj$
DECLARE
  p_ID_83ad4b6e2081 UUID;
  p_Name_83ad4b6e2081 VARCHAR(255);
  p_OperationKey_83ad4b6e2081 VARCHAR(255);
  p_CategoryID_83ad4b6e2081 UUID;
  p_Description_83ad4b6e2081 TEXT;
  p_InputTypeName_83ad4b6e2081 VARCHAR(255);
  p_InputTypeDefinition_83ad4b6e2081 TEXT;
  p_InputTypeIsArray_83ad4b6e2081 BOOLEAN;
  p_OutputTypeName_83ad4b6e2081 VARCHAR(255);
  p_OutputTypeDefinition_83ad4b6e2081 TEXT;
  p_OutputTypeIsArray_83ad4b6e2081 BOOLEAN;
  p_ExecutionMode_83ad4b6e2081 VARCHAR(20);
  p_RequiredScope_83ad4b6e2081 VARCHAR(255);
  p_RequiresSystemUser_83ad4b6e2081 BOOLEAN;
  p_GenerationType_83ad4b6e2081 VARCHAR(20);
  p_Code_83ad4b6e2081 TEXT;
  p_CodeApprovalStatus_83ad4b6e2081 VARCHAR(20);
  p_CodeApprovedByUserID_83ad4b6e2081 UUID;
  p_CodeApprovedAt_83ad4b6e2081 TIMESTAMPTZ;
  p_ContractFingerprint_83ad4b6e2081 VARCHAR(100);
  p_Status_83ad4b6e2081 VARCHAR(20);
  p_CacheTTLSeconds_83ad4b6e2081 INTEGER;
  p_TimeoutMS_83ad4b6e2081 INTEGER;
  p_MaxConcurrency_83ad4b6e2081 INTEGER;
  p_CodeLocked_83ad4b6e2081 BOOLEAN;
  p_CodeComments_83ad4b6e2081 TEXT;
  p_Libraries_83ad4b6e2081 TEXT;
BEGIN
  p_ID_83ad4b6e2081 := 'B67534D8-F319-4D02-812B-A687F56B42E0';
  p_Name_83ad4b6e2081 := 'Restore Form';
  p_OperationKey_83ad4b6e2081 := 'Forms.RestoreForm';
  p_CategoryID_83ad4b6e2081 := (
    SELECT
      "ID"
    FROM
      "${mjSchema}"."RemoteOperationCategory"
    WHERE
      LOWER("Name") = LOWER('Forms')
  );
  p_Description_83ad4b6e2081 := 'Restore an archived form: back to Published when it has a Published version, else to Draft. Share links stay closed until reopened.';
  p_InputTypeName_83ad4b6e2081 := 'FormsFormLifecycleInput';
  p_InputTypeDefinition_83ad4b6e2081 := '/**
 * Input for `Forms.ArchiveForm` and `Forms.RestoreForm` — one shape, because both name one form and
 * let the server''s status machine decide the rest.
 *
 * NO import statements — definitions are emitted verbatim into remote_operations.ts.
 */
export interface FormsFormLifecycleInput {
    /** The form to archive or restore. */
    FormID: string;
}
';
  p_InputTypeIsArray_83ad4b6e2081 := FALSE;
  p_OutputTypeName_83ad4b6e2081 := 'FormsFormLifecycleOutput';
  p_OutputTypeDefinition_83ad4b6e2081 := '/**
 * Output for `Forms.ArchiveForm` and `Forms.RestoreForm`.
 *
 * Archive moves the form to `Closed` and closes every Active distribution in the same transaction.
 * Restore moves it back to `Published` when it has a Published version, else to `Draft` — so the
 * caller learns which, rather than assuming.
 *
 * NO import statements — definitions are emitted verbatim into remote_operations.ts.
 */
export interface FormsFormLifecycleOutput {
    /** The form acted on. */
    FormID: string;
    /** The form''s status after the verb (the `Form.Status` CHECK values). */
    Status: ''Draft'' | ''Published'' | ''Closed'';
}
';
  p_OutputTypeIsArray_83ad4b6e2081 := FALSE;
  p_ExecutionMode_83ad4b6e2081 := 'Sync';
  p_RequiredScope_83ad4b6e2081 := 'forms:write';
  p_RequiresSystemUser_83ad4b6e2081 := FALSE;
  p_GenerationType_83ad4b6e2081 := 'Manual';
  p_CodeApprovalStatus_83ad4b6e2081 := 'Approved';
  p_Status_83ad4b6e2081 := 'Active';
  p_CodeLocked_83ad4b6e2081 := FALSE;
  IF NOT EXISTS (SELECT 1 FROM "${mjSchema}"."RemoteOperation" WHERE "ID" = p_ID_83ad4b6e2081) THEN
    IF EXISTS (
      SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
       WHERE n.nspname = '${mjSchema}' AND p.proname = 'spCreateRemoteOperation'
         AND p.pronargs = 1 AND p.proargtypes[0] = 'jsonb'::regtype
    ) THEN
      PERFORM "${mjSchema}"."spCreateRemoteOperation"(p_data := jsonb_build_object(
    'ID', p_ID_83ad4b6e2081,
    'Name', p_Name_83ad4b6e2081,
    'OperationKey', p_OperationKey_83ad4b6e2081,
    'CategoryID', p_CategoryID_83ad4b6e2081,
    'Description', p_Description_83ad4b6e2081,
    'InputTypeName', p_InputTypeName_83ad4b6e2081,
    'InputTypeDefinition', p_InputTypeDefinition_83ad4b6e2081,
    'InputTypeIsArray', p_InputTypeIsArray_83ad4b6e2081,
    'OutputTypeName', p_OutputTypeName_83ad4b6e2081,
    'OutputTypeDefinition', p_OutputTypeDefinition_83ad4b6e2081,
    'OutputTypeIsArray', p_OutputTypeIsArray_83ad4b6e2081,
    'ExecutionMode', p_ExecutionMode_83ad4b6e2081,
    'RequiredScope', p_RequiredScope_83ad4b6e2081,
    'RequiresSystemUser', p_RequiresSystemUser_83ad4b6e2081,
    'GenerationType', p_GenerationType_83ad4b6e2081,
    'Code', p_Code_83ad4b6e2081,
    'CodeApprovalStatus', p_CodeApprovalStatus_83ad4b6e2081,
    'CodeApprovedByUserID', p_CodeApprovedByUserID_83ad4b6e2081,
    'CodeApprovedAt', p_CodeApprovedAt_83ad4b6e2081,
    'ContractFingerprint', p_ContractFingerprint_83ad4b6e2081,
    'Status', p_Status_83ad4b6e2081,
    'CacheTTLSeconds', p_CacheTTLSeconds_83ad4b6e2081,
    'TimeoutMS', p_TimeoutMS_83ad4b6e2081,
    'MaxConcurrency', p_MaxConcurrency_83ad4b6e2081,
    'CodeLocked', p_CodeLocked_83ad4b6e2081,
    'CodeComments', p_CodeComments_83ad4b6e2081,
    'Libraries', p_Libraries_83ad4b6e2081
  ));
    ELSE
      PERFORM "${mjSchema}"."spCreateRemoteOperation"(p_ID := p_ID_83ad4b6e2081, p_Name := p_Name_83ad4b6e2081, p_OperationKey := p_OperationKey_83ad4b6e2081, p_CategoryID := p_CategoryID_83ad4b6e2081, p_Description := p_Description_83ad4b6e2081, p_InputTypeName := p_InputTypeName_83ad4b6e2081, p_InputTypeDefinition := p_InputTypeDefinition_83ad4b6e2081, p_InputTypeIsArray := p_InputTypeIsArray_83ad4b6e2081, p_OutputTypeName := p_OutputTypeName_83ad4b6e2081, p_OutputTypeDefinition := p_OutputTypeDefinition_83ad4b6e2081, p_OutputTypeIsArray := p_OutputTypeIsArray_83ad4b6e2081, p_ExecutionMode := p_ExecutionMode_83ad4b6e2081, p_RequiredScope := p_RequiredScope_83ad4b6e2081, p_RequiresSystemUser := p_RequiresSystemUser_83ad4b6e2081, p_GenerationType := p_GenerationType_83ad4b6e2081, p_Code := p_Code_83ad4b6e2081, p_Code_Clear := TRUE, p_CodeApprovalStatus := p_CodeApprovalStatus_83ad4b6e2081, p_CodeApprovedByUserID := p_CodeApprovedByUserID_83ad4b6e2081, p_CodeApprovedByUserID_Clear := TRUE, p_CodeApprovedAt := p_CodeApprovedAt_83ad4b6e2081, p_CodeApprovedAt_Clear := TRUE, p_ContractFingerprint := p_ContractFingerprint_83ad4b6e2081, p_ContractFingerprint_Clear := TRUE, p_Status := p_Status_83ad4b6e2081, p_CacheTTLSeconds := p_CacheTTLSeconds_83ad4b6e2081, p_CacheTTLSeconds_Clear := TRUE, p_TimeoutMS := p_TimeoutMS_83ad4b6e2081, p_TimeoutMS_Clear := TRUE, p_MaxConcurrency := p_MaxConcurrency_83ad4b6e2081, p_MaxConcurrency_Clear := TRUE, p_CodeLocked := p_CodeLocked_83ad4b6e2081, p_CodeComments := p_CodeComments_83ad4b6e2081, p_CodeComments_Clear := TRUE, p_Libraries := p_Libraries_83ad4b6e2081, p_Libraries_Clear := TRUE);
    END IF;
  ELSE
    IF EXISTS (
      SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
       WHERE n.nspname = '${mjSchema}' AND p.proname = 'spUpdateRemoteOperation'
         AND p.pronargs = 1 AND p.proargtypes[0] = 'jsonb'::regtype
    ) THEN
      PERFORM "${mjSchema}"."spUpdateRemoteOperation"(p_data := jsonb_build_object(
    'ID', p_ID_83ad4b6e2081,
    'Name', p_Name_83ad4b6e2081,
    'OperationKey', p_OperationKey_83ad4b6e2081,
    'CategoryID', p_CategoryID_83ad4b6e2081,
    'Description', p_Description_83ad4b6e2081,
    'InputTypeName', p_InputTypeName_83ad4b6e2081,
    'InputTypeDefinition', p_InputTypeDefinition_83ad4b6e2081,
    'InputTypeIsArray', p_InputTypeIsArray_83ad4b6e2081,
    'OutputTypeName', p_OutputTypeName_83ad4b6e2081,
    'OutputTypeDefinition', p_OutputTypeDefinition_83ad4b6e2081,
    'OutputTypeIsArray', p_OutputTypeIsArray_83ad4b6e2081,
    'ExecutionMode', p_ExecutionMode_83ad4b6e2081,
    'RequiredScope', p_RequiredScope_83ad4b6e2081,
    'RequiresSystemUser', p_RequiresSystemUser_83ad4b6e2081,
    'GenerationType', p_GenerationType_83ad4b6e2081,
    'Code', p_Code_83ad4b6e2081,
    'CodeApprovalStatus', p_CodeApprovalStatus_83ad4b6e2081,
    'CodeApprovedByUserID', p_CodeApprovedByUserID_83ad4b6e2081,
    'CodeApprovedAt', p_CodeApprovedAt_83ad4b6e2081,
    'ContractFingerprint', p_ContractFingerprint_83ad4b6e2081,
    'Status', p_Status_83ad4b6e2081,
    'CacheTTLSeconds', p_CacheTTLSeconds_83ad4b6e2081,
    'TimeoutMS', p_TimeoutMS_83ad4b6e2081,
    'MaxConcurrency', p_MaxConcurrency_83ad4b6e2081,
    'CodeLocked', p_CodeLocked_83ad4b6e2081,
    'CodeComments', p_CodeComments_83ad4b6e2081,
    'Libraries', p_Libraries_83ad4b6e2081
  ));
    ELSE
      PERFORM "${mjSchema}"."spUpdateRemoteOperation"(p_ID := p_ID_83ad4b6e2081, p_Name := p_Name_83ad4b6e2081, p_OperationKey := p_OperationKey_83ad4b6e2081, p_CategoryID := p_CategoryID_83ad4b6e2081, p_Description := p_Description_83ad4b6e2081, p_InputTypeName := p_InputTypeName_83ad4b6e2081, p_InputTypeDefinition := p_InputTypeDefinition_83ad4b6e2081, p_InputTypeIsArray := p_InputTypeIsArray_83ad4b6e2081, p_OutputTypeName := p_OutputTypeName_83ad4b6e2081, p_OutputTypeDefinition := p_OutputTypeDefinition_83ad4b6e2081, p_OutputTypeIsArray := p_OutputTypeIsArray_83ad4b6e2081, p_ExecutionMode := p_ExecutionMode_83ad4b6e2081, p_RequiredScope := p_RequiredScope_83ad4b6e2081, p_RequiresSystemUser := p_RequiresSystemUser_83ad4b6e2081, p_GenerationType := p_GenerationType_83ad4b6e2081, p_Code := p_Code_83ad4b6e2081, p_Code_Clear := TRUE, p_CodeApprovalStatus := p_CodeApprovalStatus_83ad4b6e2081, p_CodeApprovedByUserID := p_CodeApprovedByUserID_83ad4b6e2081, p_CodeApprovedByUserID_Clear := TRUE, p_CodeApprovedAt := p_CodeApprovedAt_83ad4b6e2081, p_CodeApprovedAt_Clear := TRUE, p_ContractFingerprint := p_ContractFingerprint_83ad4b6e2081, p_ContractFingerprint_Clear := TRUE, p_Status := p_Status_83ad4b6e2081, p_CacheTTLSeconds := p_CacheTTLSeconds_83ad4b6e2081, p_CacheTTLSeconds_Clear := TRUE, p_TimeoutMS := p_TimeoutMS_83ad4b6e2081, p_TimeoutMS_Clear := TRUE, p_MaxConcurrency := p_MaxConcurrency_83ad4b6e2081, p_MaxConcurrency_Clear := TRUE, p_CodeLocked := p_CodeLocked_83ad4b6e2081, p_CodeComments := p_CodeComments_83ad4b6e2081, p_CodeComments_Clear := TRUE, p_Libraries := p_Libraries_83ad4b6e2081, p_Libraries_Clear := TRUE);
    END IF;
  END IF;
END $mj$;

-- Save MJ: Remote Operations (core SP call only)
DO $mj$
DECLARE
  p_ID_e7723c3bf3a5 UUID;
  p_Name_e7723c3bf3a5 VARCHAR(255);
  p_OperationKey_e7723c3bf3a5 VARCHAR(255);
  p_CategoryID_e7723c3bf3a5 UUID;
  p_Description_e7723c3bf3a5 TEXT;
  p_InputTypeName_e7723c3bf3a5 VARCHAR(255);
  p_InputTypeDefinition_e7723c3bf3a5 TEXT;
  p_InputTypeIsArray_e7723c3bf3a5 BOOLEAN;
  p_OutputTypeName_e7723c3bf3a5 VARCHAR(255);
  p_OutputTypeDefinition_e7723c3bf3a5 TEXT;
  p_OutputTypeIsArray_e7723c3bf3a5 BOOLEAN;
  p_ExecutionMode_e7723c3bf3a5 VARCHAR(20);
  p_RequiredScope_e7723c3bf3a5 VARCHAR(255);
  p_RequiresSystemUser_e7723c3bf3a5 BOOLEAN;
  p_GenerationType_e7723c3bf3a5 VARCHAR(20);
  p_Code_e7723c3bf3a5 TEXT;
  p_CodeApprovalStatus_e7723c3bf3a5 VARCHAR(20);
  p_CodeApprovedByUserID_e7723c3bf3a5 UUID;
  p_CodeApprovedAt_e7723c3bf3a5 TIMESTAMPTZ;
  p_ContractFingerprint_e7723c3bf3a5 VARCHAR(100);
  p_Status_e7723c3bf3a5 VARCHAR(20);
  p_CacheTTLSeconds_e7723c3bf3a5 INTEGER;
  p_TimeoutMS_e7723c3bf3a5 INTEGER;
  p_MaxConcurrency_e7723c3bf3a5 INTEGER;
  p_CodeLocked_e7723c3bf3a5 BOOLEAN;
  p_CodeComments_e7723c3bf3a5 TEXT;
  p_Libraries_e7723c3bf3a5 TEXT;
BEGIN
  p_ID_e7723c3bf3a5 := '2C94EA26-8DF3-4D01-88D2-37923FE349BC';
  p_Name_e7723c3bf3a5 := 'Issue Distribution Link';
  p_OperationKey_e7723c3bf3a5 := 'Forms.IssueDistributionLink';
  p_CategoryID_e7723c3bf3a5 := (
    SELECT
      "ID"
    FROM
      "${mjSchema}"."RemoteOperationCategory"
    WHERE
      LOWER("Name") = LOWER('Forms')
  );
  p_Description_e7723c3bf3a5 := 'Create and open a share link for a form. Slug generation and its uniqueness retry, and the anonymous magic-link provisioning, all happen server-side.';
  p_InputTypeName_e7723c3bf3a5 := 'FormsIssueDistributionLinkInput';
  p_InputTypeDefinition_e7723c3bf3a5 := '/**
 * Input for `Forms.IssueDistributionLink`.
 *
 * Creates a share link for a form and opens it. Slug generation, its uniqueness retry and the
 * magic-link provisioning all happen server-side; a caller supplies a preferred slug at most.
 *
 * NO import statements — definitions are emitted verbatim into remote_operations.ts.
 */
export interface FormsIssueDistributionLinkInput {
    /** The form the link serves. */
    FormID: string;
    /** The channel this link is shared through (the `FormDistribution.ChannelType` CHECK values). Omitted: `PublicLink`. */
    ChannelType?: ''Email'' | ''Embed'' | ''PublicLink'' | ''QR'';
    /** Display name for the link. Omitted or blank: the server derives one from the form and channel. */
    Name?: string;
    /** Preferred URL slug. Omitted: derived from the name. Taken: a random suffix is appended. */
    Slug?: string;
    /** Response cap for this link. Omitted or `null`: uncapped. */
    MaxResponses?: number | null;
    /** ISO-8601 instant the link starts accepting responses. Omitted or `null`: immediately. */
    OpenAt?: string | null;
    /** ISO-8601 instant the link stops accepting responses. Omitted or `null`: never. */
    CloseAt?: string | null;
    /** Require a Turnstile check on submit. Omitted: `false` (captcha is opt-in). */
    CaptchaRequired?: boolean;
}
';
  p_InputTypeIsArray_e7723c3bf3a5 := FALSE;
  p_OutputTypeName_e7723c3bf3a5 := 'FormsDistributionLinkOutput';
  p_OutputTypeDefinition_e7723c3bf3a5 := '/**
 * Output for every distribution verb: `Forms.IssueDistributionLink`, `Forms.ReissueDistributionLink`,
 * `Forms.OpenDistribution` and `Forms.CloseDistribution`.
 *
 * The link''s state AFTER the verb, read back from the database inside the same server call — the
 * provisioning hook writes the token on the server, so a client copy of the row is stale by design.
 *
 * NO import statements — definitions are emitted verbatim into remote_operations.ts.
 */
export interface FormsDistributionLinkOutput {
    /** The distribution acted on (the new one, for an issue). */
    FormDistributionID: string;
    /** Its slug; `null` for a row that has none (the column is nullable). Reissue keeps it, so every shared URL keeps working; only the credential changes. */
    Slug: string | null;
    /** Its status after the verb (the `FormDistribution.Status` CHECK values). */
    Status: ''Active'' | ''Closed'' | ''Draft'';
    /** The public URL a respondent opens. `null` while the link is closed or no access token could be provisioned. */
    RespondentURL: string | null;
}
';
  p_OutputTypeIsArray_e7723c3bf3a5 := FALSE;
  p_ExecutionMode_e7723c3bf3a5 := 'Sync';
  p_RequiredScope_e7723c3bf3a5 := 'forms:write';
  p_RequiresSystemUser_e7723c3bf3a5 := FALSE;
  p_GenerationType_e7723c3bf3a5 := 'Manual';
  p_CodeApprovalStatus_e7723c3bf3a5 := 'Approved';
  p_Status_e7723c3bf3a5 := 'Active';
  p_CodeLocked_e7723c3bf3a5 := FALSE;
  IF NOT EXISTS (SELECT 1 FROM "${mjSchema}"."RemoteOperation" WHERE "ID" = p_ID_e7723c3bf3a5) THEN
    IF EXISTS (
      SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
       WHERE n.nspname = '${mjSchema}' AND p.proname = 'spCreateRemoteOperation'
         AND p.pronargs = 1 AND p.proargtypes[0] = 'jsonb'::regtype
    ) THEN
      PERFORM "${mjSchema}"."spCreateRemoteOperation"(p_data := jsonb_build_object(
    'ID', p_ID_e7723c3bf3a5,
    'Name', p_Name_e7723c3bf3a5,
    'OperationKey', p_OperationKey_e7723c3bf3a5,
    'CategoryID', p_CategoryID_e7723c3bf3a5,
    'Description', p_Description_e7723c3bf3a5,
    'InputTypeName', p_InputTypeName_e7723c3bf3a5,
    'InputTypeDefinition', p_InputTypeDefinition_e7723c3bf3a5,
    'InputTypeIsArray', p_InputTypeIsArray_e7723c3bf3a5,
    'OutputTypeName', p_OutputTypeName_e7723c3bf3a5,
    'OutputTypeDefinition', p_OutputTypeDefinition_e7723c3bf3a5,
    'OutputTypeIsArray', p_OutputTypeIsArray_e7723c3bf3a5,
    'ExecutionMode', p_ExecutionMode_e7723c3bf3a5,
    'RequiredScope', p_RequiredScope_e7723c3bf3a5,
    'RequiresSystemUser', p_RequiresSystemUser_e7723c3bf3a5,
    'GenerationType', p_GenerationType_e7723c3bf3a5,
    'Code', p_Code_e7723c3bf3a5,
    'CodeApprovalStatus', p_CodeApprovalStatus_e7723c3bf3a5,
    'CodeApprovedByUserID', p_CodeApprovedByUserID_e7723c3bf3a5,
    'CodeApprovedAt', p_CodeApprovedAt_e7723c3bf3a5,
    'ContractFingerprint', p_ContractFingerprint_e7723c3bf3a5,
    'Status', p_Status_e7723c3bf3a5,
    'CacheTTLSeconds', p_CacheTTLSeconds_e7723c3bf3a5,
    'TimeoutMS', p_TimeoutMS_e7723c3bf3a5,
    'MaxConcurrency', p_MaxConcurrency_e7723c3bf3a5,
    'CodeLocked', p_CodeLocked_e7723c3bf3a5,
    'CodeComments', p_CodeComments_e7723c3bf3a5,
    'Libraries', p_Libraries_e7723c3bf3a5
  ));
    ELSE
      PERFORM "${mjSchema}"."spCreateRemoteOperation"(p_ID := p_ID_e7723c3bf3a5, p_Name := p_Name_e7723c3bf3a5, p_OperationKey := p_OperationKey_e7723c3bf3a5, p_CategoryID := p_CategoryID_e7723c3bf3a5, p_Description := p_Description_e7723c3bf3a5, p_InputTypeName := p_InputTypeName_e7723c3bf3a5, p_InputTypeDefinition := p_InputTypeDefinition_e7723c3bf3a5, p_InputTypeIsArray := p_InputTypeIsArray_e7723c3bf3a5, p_OutputTypeName := p_OutputTypeName_e7723c3bf3a5, p_OutputTypeDefinition := p_OutputTypeDefinition_e7723c3bf3a5, p_OutputTypeIsArray := p_OutputTypeIsArray_e7723c3bf3a5, p_ExecutionMode := p_ExecutionMode_e7723c3bf3a5, p_RequiredScope := p_RequiredScope_e7723c3bf3a5, p_RequiresSystemUser := p_RequiresSystemUser_e7723c3bf3a5, p_GenerationType := p_GenerationType_e7723c3bf3a5, p_Code := p_Code_e7723c3bf3a5, p_Code_Clear := TRUE, p_CodeApprovalStatus := p_CodeApprovalStatus_e7723c3bf3a5, p_CodeApprovedByUserID := p_CodeApprovedByUserID_e7723c3bf3a5, p_CodeApprovedByUserID_Clear := TRUE, p_CodeApprovedAt := p_CodeApprovedAt_e7723c3bf3a5, p_CodeApprovedAt_Clear := TRUE, p_ContractFingerprint := p_ContractFingerprint_e7723c3bf3a5, p_ContractFingerprint_Clear := TRUE, p_Status := p_Status_e7723c3bf3a5, p_CacheTTLSeconds := p_CacheTTLSeconds_e7723c3bf3a5, p_CacheTTLSeconds_Clear := TRUE, p_TimeoutMS := p_TimeoutMS_e7723c3bf3a5, p_TimeoutMS_Clear := TRUE, p_MaxConcurrency := p_MaxConcurrency_e7723c3bf3a5, p_MaxConcurrency_Clear := TRUE, p_CodeLocked := p_CodeLocked_e7723c3bf3a5, p_CodeComments := p_CodeComments_e7723c3bf3a5, p_CodeComments_Clear := TRUE, p_Libraries := p_Libraries_e7723c3bf3a5, p_Libraries_Clear := TRUE);
    END IF;
  ELSE
    IF EXISTS (
      SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
       WHERE n.nspname = '${mjSchema}' AND p.proname = 'spUpdateRemoteOperation'
         AND p.pronargs = 1 AND p.proargtypes[0] = 'jsonb'::regtype
    ) THEN
      PERFORM "${mjSchema}"."spUpdateRemoteOperation"(p_data := jsonb_build_object(
    'ID', p_ID_e7723c3bf3a5,
    'Name', p_Name_e7723c3bf3a5,
    'OperationKey', p_OperationKey_e7723c3bf3a5,
    'CategoryID', p_CategoryID_e7723c3bf3a5,
    'Description', p_Description_e7723c3bf3a5,
    'InputTypeName', p_InputTypeName_e7723c3bf3a5,
    'InputTypeDefinition', p_InputTypeDefinition_e7723c3bf3a5,
    'InputTypeIsArray', p_InputTypeIsArray_e7723c3bf3a5,
    'OutputTypeName', p_OutputTypeName_e7723c3bf3a5,
    'OutputTypeDefinition', p_OutputTypeDefinition_e7723c3bf3a5,
    'OutputTypeIsArray', p_OutputTypeIsArray_e7723c3bf3a5,
    'ExecutionMode', p_ExecutionMode_e7723c3bf3a5,
    'RequiredScope', p_RequiredScope_e7723c3bf3a5,
    'RequiresSystemUser', p_RequiresSystemUser_e7723c3bf3a5,
    'GenerationType', p_GenerationType_e7723c3bf3a5,
    'Code', p_Code_e7723c3bf3a5,
    'CodeApprovalStatus', p_CodeApprovalStatus_e7723c3bf3a5,
    'CodeApprovedByUserID', p_CodeApprovedByUserID_e7723c3bf3a5,
    'CodeApprovedAt', p_CodeApprovedAt_e7723c3bf3a5,
    'ContractFingerprint', p_ContractFingerprint_e7723c3bf3a5,
    'Status', p_Status_e7723c3bf3a5,
    'CacheTTLSeconds', p_CacheTTLSeconds_e7723c3bf3a5,
    'TimeoutMS', p_TimeoutMS_e7723c3bf3a5,
    'MaxConcurrency', p_MaxConcurrency_e7723c3bf3a5,
    'CodeLocked', p_CodeLocked_e7723c3bf3a5,
    'CodeComments', p_CodeComments_e7723c3bf3a5,
    'Libraries', p_Libraries_e7723c3bf3a5
  ));
    ELSE
      PERFORM "${mjSchema}"."spUpdateRemoteOperation"(p_ID := p_ID_e7723c3bf3a5, p_Name := p_Name_e7723c3bf3a5, p_OperationKey := p_OperationKey_e7723c3bf3a5, p_CategoryID := p_CategoryID_e7723c3bf3a5, p_Description := p_Description_e7723c3bf3a5, p_InputTypeName := p_InputTypeName_e7723c3bf3a5, p_InputTypeDefinition := p_InputTypeDefinition_e7723c3bf3a5, p_InputTypeIsArray := p_InputTypeIsArray_e7723c3bf3a5, p_OutputTypeName := p_OutputTypeName_e7723c3bf3a5, p_OutputTypeDefinition := p_OutputTypeDefinition_e7723c3bf3a5, p_OutputTypeIsArray := p_OutputTypeIsArray_e7723c3bf3a5, p_ExecutionMode := p_ExecutionMode_e7723c3bf3a5, p_RequiredScope := p_RequiredScope_e7723c3bf3a5, p_RequiresSystemUser := p_RequiresSystemUser_e7723c3bf3a5, p_GenerationType := p_GenerationType_e7723c3bf3a5, p_Code := p_Code_e7723c3bf3a5, p_Code_Clear := TRUE, p_CodeApprovalStatus := p_CodeApprovalStatus_e7723c3bf3a5, p_CodeApprovedByUserID := p_CodeApprovedByUserID_e7723c3bf3a5, p_CodeApprovedByUserID_Clear := TRUE, p_CodeApprovedAt := p_CodeApprovedAt_e7723c3bf3a5, p_CodeApprovedAt_Clear := TRUE, p_ContractFingerprint := p_ContractFingerprint_e7723c3bf3a5, p_ContractFingerprint_Clear := TRUE, p_Status := p_Status_e7723c3bf3a5, p_CacheTTLSeconds := p_CacheTTLSeconds_e7723c3bf3a5, p_CacheTTLSeconds_Clear := TRUE, p_TimeoutMS := p_TimeoutMS_e7723c3bf3a5, p_TimeoutMS_Clear := TRUE, p_MaxConcurrency := p_MaxConcurrency_e7723c3bf3a5, p_MaxConcurrency_Clear := TRUE, p_CodeLocked := p_CodeLocked_e7723c3bf3a5, p_CodeComments := p_CodeComments_e7723c3bf3a5, p_CodeComments_Clear := TRUE, p_Libraries := p_Libraries_e7723c3bf3a5, p_Libraries_Clear := TRUE);
    END IF;
  END IF;
END $mj$;

-- Save MJ: Remote Operations (core SP call only)
DO $mj$
DECLARE
  p_ID_3662cdcfca09 UUID;
  p_Name_3662cdcfca09 VARCHAR(255);
  p_OperationKey_3662cdcfca09 VARCHAR(255);
  p_CategoryID_3662cdcfca09 UUID;
  p_Description_3662cdcfca09 TEXT;
  p_InputTypeName_3662cdcfca09 VARCHAR(255);
  p_InputTypeDefinition_3662cdcfca09 TEXT;
  p_InputTypeIsArray_3662cdcfca09 BOOLEAN;
  p_OutputTypeName_3662cdcfca09 VARCHAR(255);
  p_OutputTypeDefinition_3662cdcfca09 TEXT;
  p_OutputTypeIsArray_3662cdcfca09 BOOLEAN;
  p_ExecutionMode_3662cdcfca09 VARCHAR(20);
  p_RequiredScope_3662cdcfca09 VARCHAR(255);
  p_RequiresSystemUser_3662cdcfca09 BOOLEAN;
  p_GenerationType_3662cdcfca09 VARCHAR(20);
  p_Code_3662cdcfca09 TEXT;
  p_CodeApprovalStatus_3662cdcfca09 VARCHAR(20);
  p_CodeApprovedByUserID_3662cdcfca09 UUID;
  p_CodeApprovedAt_3662cdcfca09 TIMESTAMPTZ;
  p_ContractFingerprint_3662cdcfca09 VARCHAR(100);
  p_Status_3662cdcfca09 VARCHAR(20);
  p_CacheTTLSeconds_3662cdcfca09 INTEGER;
  p_TimeoutMS_3662cdcfca09 INTEGER;
  p_MaxConcurrency_3662cdcfca09 INTEGER;
  p_CodeLocked_3662cdcfca09 BOOLEAN;
  p_CodeComments_3662cdcfca09 TEXT;
  p_Libraries_3662cdcfca09 TEXT;
BEGIN
  p_ID_3662cdcfca09 := 'FB420DC8-36C9-465C-BBFF-C4AE3F6DC82F';
  p_Name_3662cdcfca09 := 'Reissue Distribution Link';
  p_OperationKey_3662cdcfca09 := 'Forms.ReissueDistributionLink';
  p_CategoryID_3662cdcfca09 := (
    SELECT
      "ID"
    FROM
      "${mjSchema}"."RemoteOperationCategory"
    WHERE
      LOWER("Name") = LOWER('Forms')
  );
  p_Description_3662cdcfca09 := 'Give a share link a brand-new access credential while keeping its slug, so every shared URL keeps working and a leaked credential stops being redeemable.';
  p_InputTypeName_3662cdcfca09 := 'FormsDistributionVerbInput';
  p_InputTypeDefinition_3662cdcfca09 := '/**
 * Input for `Forms.ReissueDistributionLink`, `Forms.OpenDistribution` and `Forms.CloseDistribution`:
 * each acts on one existing share link and nothing else.
 *
 * NO import statements — definitions are emitted verbatim into remote_operations.ts.
 */
export interface FormsDistributionVerbInput {
    /** The `MJ_BizApps_Forms: Form Distributions` row to act on. */
    FormDistributionID: string;
}
';
  p_InputTypeIsArray_3662cdcfca09 := FALSE;
  p_OutputTypeName_3662cdcfca09 := 'FormsDistributionLinkOutput';
  p_OutputTypeDefinition_3662cdcfca09 := '/**
 * Output for every distribution verb: `Forms.IssueDistributionLink`, `Forms.ReissueDistributionLink`,
 * `Forms.OpenDistribution` and `Forms.CloseDistribution`.
 *
 * The link''s state AFTER the verb, read back from the database inside the same server call — the
 * provisioning hook writes the token on the server, so a client copy of the row is stale by design.
 *
 * NO import statements — definitions are emitted verbatim into remote_operations.ts.
 */
export interface FormsDistributionLinkOutput {
    /** The distribution acted on (the new one, for an issue). */
    FormDistributionID: string;
    /** Its slug; `null` for a row that has none (the column is nullable). Reissue keeps it, so every shared URL keeps working; only the credential changes. */
    Slug: string | null;
    /** Its status after the verb (the `FormDistribution.Status` CHECK values). */
    Status: ''Active'' | ''Closed'' | ''Draft'';
    /** The public URL a respondent opens. `null` while the link is closed or no access token could be provisioned. */
    RespondentURL: string | null;
}
';
  p_OutputTypeIsArray_3662cdcfca09 := FALSE;
  p_ExecutionMode_3662cdcfca09 := 'Sync';
  p_RequiredScope_3662cdcfca09 := 'forms:write';
  p_RequiresSystemUser_3662cdcfca09 := FALSE;
  p_GenerationType_3662cdcfca09 := 'Manual';
  p_CodeApprovalStatus_3662cdcfca09 := 'Approved';
  p_Status_3662cdcfca09 := 'Active';
  p_CodeLocked_3662cdcfca09 := FALSE;
  IF NOT EXISTS (SELECT 1 FROM "${mjSchema}"."RemoteOperation" WHERE "ID" = p_ID_3662cdcfca09) THEN
    IF EXISTS (
      SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
       WHERE n.nspname = '${mjSchema}' AND p.proname = 'spCreateRemoteOperation'
         AND p.pronargs = 1 AND p.proargtypes[0] = 'jsonb'::regtype
    ) THEN
      PERFORM "${mjSchema}"."spCreateRemoteOperation"(p_data := jsonb_build_object(
    'ID', p_ID_3662cdcfca09,
    'Name', p_Name_3662cdcfca09,
    'OperationKey', p_OperationKey_3662cdcfca09,
    'CategoryID', p_CategoryID_3662cdcfca09,
    'Description', p_Description_3662cdcfca09,
    'InputTypeName', p_InputTypeName_3662cdcfca09,
    'InputTypeDefinition', p_InputTypeDefinition_3662cdcfca09,
    'InputTypeIsArray', p_InputTypeIsArray_3662cdcfca09,
    'OutputTypeName', p_OutputTypeName_3662cdcfca09,
    'OutputTypeDefinition', p_OutputTypeDefinition_3662cdcfca09,
    'OutputTypeIsArray', p_OutputTypeIsArray_3662cdcfca09,
    'ExecutionMode', p_ExecutionMode_3662cdcfca09,
    'RequiredScope', p_RequiredScope_3662cdcfca09,
    'RequiresSystemUser', p_RequiresSystemUser_3662cdcfca09,
    'GenerationType', p_GenerationType_3662cdcfca09,
    'Code', p_Code_3662cdcfca09,
    'CodeApprovalStatus', p_CodeApprovalStatus_3662cdcfca09,
    'CodeApprovedByUserID', p_CodeApprovedByUserID_3662cdcfca09,
    'CodeApprovedAt', p_CodeApprovedAt_3662cdcfca09,
    'ContractFingerprint', p_ContractFingerprint_3662cdcfca09,
    'Status', p_Status_3662cdcfca09,
    'CacheTTLSeconds', p_CacheTTLSeconds_3662cdcfca09,
    'TimeoutMS', p_TimeoutMS_3662cdcfca09,
    'MaxConcurrency', p_MaxConcurrency_3662cdcfca09,
    'CodeLocked', p_CodeLocked_3662cdcfca09,
    'CodeComments', p_CodeComments_3662cdcfca09,
    'Libraries', p_Libraries_3662cdcfca09
  ));
    ELSE
      PERFORM "${mjSchema}"."spCreateRemoteOperation"(p_ID := p_ID_3662cdcfca09, p_Name := p_Name_3662cdcfca09, p_OperationKey := p_OperationKey_3662cdcfca09, p_CategoryID := p_CategoryID_3662cdcfca09, p_Description := p_Description_3662cdcfca09, p_InputTypeName := p_InputTypeName_3662cdcfca09, p_InputTypeDefinition := p_InputTypeDefinition_3662cdcfca09, p_InputTypeIsArray := p_InputTypeIsArray_3662cdcfca09, p_OutputTypeName := p_OutputTypeName_3662cdcfca09, p_OutputTypeDefinition := p_OutputTypeDefinition_3662cdcfca09, p_OutputTypeIsArray := p_OutputTypeIsArray_3662cdcfca09, p_ExecutionMode := p_ExecutionMode_3662cdcfca09, p_RequiredScope := p_RequiredScope_3662cdcfca09, p_RequiresSystemUser := p_RequiresSystemUser_3662cdcfca09, p_GenerationType := p_GenerationType_3662cdcfca09, p_Code := p_Code_3662cdcfca09, p_Code_Clear := TRUE, p_CodeApprovalStatus := p_CodeApprovalStatus_3662cdcfca09, p_CodeApprovedByUserID := p_CodeApprovedByUserID_3662cdcfca09, p_CodeApprovedByUserID_Clear := TRUE, p_CodeApprovedAt := p_CodeApprovedAt_3662cdcfca09, p_CodeApprovedAt_Clear := TRUE, p_ContractFingerprint := p_ContractFingerprint_3662cdcfca09, p_ContractFingerprint_Clear := TRUE, p_Status := p_Status_3662cdcfca09, p_CacheTTLSeconds := p_CacheTTLSeconds_3662cdcfca09, p_CacheTTLSeconds_Clear := TRUE, p_TimeoutMS := p_TimeoutMS_3662cdcfca09, p_TimeoutMS_Clear := TRUE, p_MaxConcurrency := p_MaxConcurrency_3662cdcfca09, p_MaxConcurrency_Clear := TRUE, p_CodeLocked := p_CodeLocked_3662cdcfca09, p_CodeComments := p_CodeComments_3662cdcfca09, p_CodeComments_Clear := TRUE, p_Libraries := p_Libraries_3662cdcfca09, p_Libraries_Clear := TRUE);
    END IF;
  ELSE
    IF EXISTS (
      SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
       WHERE n.nspname = '${mjSchema}' AND p.proname = 'spUpdateRemoteOperation'
         AND p.pronargs = 1 AND p.proargtypes[0] = 'jsonb'::regtype
    ) THEN
      PERFORM "${mjSchema}"."spUpdateRemoteOperation"(p_data := jsonb_build_object(
    'ID', p_ID_3662cdcfca09,
    'Name', p_Name_3662cdcfca09,
    'OperationKey', p_OperationKey_3662cdcfca09,
    'CategoryID', p_CategoryID_3662cdcfca09,
    'Description', p_Description_3662cdcfca09,
    'InputTypeName', p_InputTypeName_3662cdcfca09,
    'InputTypeDefinition', p_InputTypeDefinition_3662cdcfca09,
    'InputTypeIsArray', p_InputTypeIsArray_3662cdcfca09,
    'OutputTypeName', p_OutputTypeName_3662cdcfca09,
    'OutputTypeDefinition', p_OutputTypeDefinition_3662cdcfca09,
    'OutputTypeIsArray', p_OutputTypeIsArray_3662cdcfca09,
    'ExecutionMode', p_ExecutionMode_3662cdcfca09,
    'RequiredScope', p_RequiredScope_3662cdcfca09,
    'RequiresSystemUser', p_RequiresSystemUser_3662cdcfca09,
    'GenerationType', p_GenerationType_3662cdcfca09,
    'Code', p_Code_3662cdcfca09,
    'CodeApprovalStatus', p_CodeApprovalStatus_3662cdcfca09,
    'CodeApprovedByUserID', p_CodeApprovedByUserID_3662cdcfca09,
    'CodeApprovedAt', p_CodeApprovedAt_3662cdcfca09,
    'ContractFingerprint', p_ContractFingerprint_3662cdcfca09,
    'Status', p_Status_3662cdcfca09,
    'CacheTTLSeconds', p_CacheTTLSeconds_3662cdcfca09,
    'TimeoutMS', p_TimeoutMS_3662cdcfca09,
    'MaxConcurrency', p_MaxConcurrency_3662cdcfca09,
    'CodeLocked', p_CodeLocked_3662cdcfca09,
    'CodeComments', p_CodeComments_3662cdcfca09,
    'Libraries', p_Libraries_3662cdcfca09
  ));
    ELSE
      PERFORM "${mjSchema}"."spUpdateRemoteOperation"(p_ID := p_ID_3662cdcfca09, p_Name := p_Name_3662cdcfca09, p_OperationKey := p_OperationKey_3662cdcfca09, p_CategoryID := p_CategoryID_3662cdcfca09, p_Description := p_Description_3662cdcfca09, p_InputTypeName := p_InputTypeName_3662cdcfca09, p_InputTypeDefinition := p_InputTypeDefinition_3662cdcfca09, p_InputTypeIsArray := p_InputTypeIsArray_3662cdcfca09, p_OutputTypeName := p_OutputTypeName_3662cdcfca09, p_OutputTypeDefinition := p_OutputTypeDefinition_3662cdcfca09, p_OutputTypeIsArray := p_OutputTypeIsArray_3662cdcfca09, p_ExecutionMode := p_ExecutionMode_3662cdcfca09, p_RequiredScope := p_RequiredScope_3662cdcfca09, p_RequiresSystemUser := p_RequiresSystemUser_3662cdcfca09, p_GenerationType := p_GenerationType_3662cdcfca09, p_Code := p_Code_3662cdcfca09, p_Code_Clear := TRUE, p_CodeApprovalStatus := p_CodeApprovalStatus_3662cdcfca09, p_CodeApprovedByUserID := p_CodeApprovedByUserID_3662cdcfca09, p_CodeApprovedByUserID_Clear := TRUE, p_CodeApprovedAt := p_CodeApprovedAt_3662cdcfca09, p_CodeApprovedAt_Clear := TRUE, p_ContractFingerprint := p_ContractFingerprint_3662cdcfca09, p_ContractFingerprint_Clear := TRUE, p_Status := p_Status_3662cdcfca09, p_CacheTTLSeconds := p_CacheTTLSeconds_3662cdcfca09, p_CacheTTLSeconds_Clear := TRUE, p_TimeoutMS := p_TimeoutMS_3662cdcfca09, p_TimeoutMS_Clear := TRUE, p_MaxConcurrency := p_MaxConcurrency_3662cdcfca09, p_MaxConcurrency_Clear := TRUE, p_CodeLocked := p_CodeLocked_3662cdcfca09, p_CodeComments := p_CodeComments_3662cdcfca09, p_CodeComments_Clear := TRUE, p_Libraries := p_Libraries_3662cdcfca09, p_Libraries_Clear := TRUE);
    END IF;
  END IF;
END $mj$;

-- Save MJ: Remote Operations (core SP call only)
DO $mj$
DECLARE
  p_ID_815b06422f54 UUID;
  p_Name_815b06422f54 VARCHAR(255);
  p_OperationKey_815b06422f54 VARCHAR(255);
  p_CategoryID_815b06422f54 UUID;
  p_Description_815b06422f54 TEXT;
  p_InputTypeName_815b06422f54 VARCHAR(255);
  p_InputTypeDefinition_815b06422f54 TEXT;
  p_InputTypeIsArray_815b06422f54 BOOLEAN;
  p_OutputTypeName_815b06422f54 VARCHAR(255);
  p_OutputTypeDefinition_815b06422f54 TEXT;
  p_OutputTypeIsArray_815b06422f54 BOOLEAN;
  p_ExecutionMode_815b06422f54 VARCHAR(20);
  p_RequiredScope_815b06422f54 VARCHAR(255);
  p_RequiresSystemUser_815b06422f54 BOOLEAN;
  p_GenerationType_815b06422f54 VARCHAR(20);
  p_Code_815b06422f54 TEXT;
  p_CodeApprovalStatus_815b06422f54 VARCHAR(20);
  p_CodeApprovedByUserID_815b06422f54 UUID;
  p_CodeApprovedAt_815b06422f54 TIMESTAMPTZ;
  p_ContractFingerprint_815b06422f54 VARCHAR(100);
  p_Status_815b06422f54 VARCHAR(20);
  p_CacheTTLSeconds_815b06422f54 INTEGER;
  p_TimeoutMS_815b06422f54 INTEGER;
  p_MaxConcurrency_815b06422f54 INTEGER;
  p_CodeLocked_815b06422f54 BOOLEAN;
  p_CodeComments_815b06422f54 TEXT;
  p_Libraries_815b06422f54 TEXT;
BEGIN
  p_ID_815b06422f54 := '98D39998-22AD-4B84-A6E0-666EA3EB55E0';
  p_Name_815b06422f54 := 'Open Distribution';
  p_OperationKey_815b06422f54 := 'Forms.OpenDistribution';
  p_CategoryID_815b06422f54 := (
    SELECT
      "ID"
    FROM
      "${mjSchema}"."RemoteOperationCategory"
    WHERE
      LOWER("Name") = LOWER('Forms')
  );
  p_Description_815b06422f54 := 'Open a share link to responses (Status Active and IsActive), provisioning a fresh access credential on the way.';
  p_InputTypeName_815b06422f54 := 'FormsDistributionVerbInput';
  p_InputTypeDefinition_815b06422f54 := '/**
 * Input for `Forms.ReissueDistributionLink`, `Forms.OpenDistribution` and `Forms.CloseDistribution`:
 * each acts on one existing share link and nothing else.
 *
 * NO import statements — definitions are emitted verbatim into remote_operations.ts.
 */
export interface FormsDistributionVerbInput {
    /** The `MJ_BizApps_Forms: Form Distributions` row to act on. */
    FormDistributionID: string;
}
';
  p_InputTypeIsArray_815b06422f54 := FALSE;
  p_OutputTypeName_815b06422f54 := 'FormsDistributionLinkOutput';
  p_OutputTypeDefinition_815b06422f54 := '/**
 * Output for every distribution verb: `Forms.IssueDistributionLink`, `Forms.ReissueDistributionLink`,
 * `Forms.OpenDistribution` and `Forms.CloseDistribution`.
 *
 * The link''s state AFTER the verb, read back from the database inside the same server call — the
 * provisioning hook writes the token on the server, so a client copy of the row is stale by design.
 *
 * NO import statements — definitions are emitted verbatim into remote_operations.ts.
 */
export interface FormsDistributionLinkOutput {
    /** The distribution acted on (the new one, for an issue). */
    FormDistributionID: string;
    /** Its slug; `null` for a row that has none (the column is nullable). Reissue keeps it, so every shared URL keeps working; only the credential changes. */
    Slug: string | null;
    /** Its status after the verb (the `FormDistribution.Status` CHECK values). */
    Status: ''Active'' | ''Closed'' | ''Draft'';
    /** The public URL a respondent opens. `null` while the link is closed or no access token could be provisioned. */
    RespondentURL: string | null;
}
';
  p_OutputTypeIsArray_815b06422f54 := FALSE;
  p_ExecutionMode_815b06422f54 := 'Sync';
  p_RequiredScope_815b06422f54 := 'forms:write';
  p_RequiresSystemUser_815b06422f54 := FALSE;
  p_GenerationType_815b06422f54 := 'Manual';
  p_CodeApprovalStatus_815b06422f54 := 'Approved';
  p_Status_815b06422f54 := 'Active';
  p_CodeLocked_815b06422f54 := FALSE;
  IF NOT EXISTS (SELECT 1 FROM "${mjSchema}"."RemoteOperation" WHERE "ID" = p_ID_815b06422f54) THEN
    IF EXISTS (
      SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
       WHERE n.nspname = '${mjSchema}' AND p.proname = 'spCreateRemoteOperation'
         AND p.pronargs = 1 AND p.proargtypes[0] = 'jsonb'::regtype
    ) THEN
      PERFORM "${mjSchema}"."spCreateRemoteOperation"(p_data := jsonb_build_object(
    'ID', p_ID_815b06422f54,
    'Name', p_Name_815b06422f54,
    'OperationKey', p_OperationKey_815b06422f54,
    'CategoryID', p_CategoryID_815b06422f54,
    'Description', p_Description_815b06422f54,
    'InputTypeName', p_InputTypeName_815b06422f54,
    'InputTypeDefinition', p_InputTypeDefinition_815b06422f54,
    'InputTypeIsArray', p_InputTypeIsArray_815b06422f54,
    'OutputTypeName', p_OutputTypeName_815b06422f54,
    'OutputTypeDefinition', p_OutputTypeDefinition_815b06422f54,
    'OutputTypeIsArray', p_OutputTypeIsArray_815b06422f54,
    'ExecutionMode', p_ExecutionMode_815b06422f54,
    'RequiredScope', p_RequiredScope_815b06422f54,
    'RequiresSystemUser', p_RequiresSystemUser_815b06422f54,
    'GenerationType', p_GenerationType_815b06422f54,
    'Code', p_Code_815b06422f54,
    'CodeApprovalStatus', p_CodeApprovalStatus_815b06422f54,
    'CodeApprovedByUserID', p_CodeApprovedByUserID_815b06422f54,
    'CodeApprovedAt', p_CodeApprovedAt_815b06422f54,
    'ContractFingerprint', p_ContractFingerprint_815b06422f54,
    'Status', p_Status_815b06422f54,
    'CacheTTLSeconds', p_CacheTTLSeconds_815b06422f54,
    'TimeoutMS', p_TimeoutMS_815b06422f54,
    'MaxConcurrency', p_MaxConcurrency_815b06422f54,
    'CodeLocked', p_CodeLocked_815b06422f54,
    'CodeComments', p_CodeComments_815b06422f54,
    'Libraries', p_Libraries_815b06422f54
  ));
    ELSE
      PERFORM "${mjSchema}"."spCreateRemoteOperation"(p_ID := p_ID_815b06422f54, p_Name := p_Name_815b06422f54, p_OperationKey := p_OperationKey_815b06422f54, p_CategoryID := p_CategoryID_815b06422f54, p_Description := p_Description_815b06422f54, p_InputTypeName := p_InputTypeName_815b06422f54, p_InputTypeDefinition := p_InputTypeDefinition_815b06422f54, p_InputTypeIsArray := p_InputTypeIsArray_815b06422f54, p_OutputTypeName := p_OutputTypeName_815b06422f54, p_OutputTypeDefinition := p_OutputTypeDefinition_815b06422f54, p_OutputTypeIsArray := p_OutputTypeIsArray_815b06422f54, p_ExecutionMode := p_ExecutionMode_815b06422f54, p_RequiredScope := p_RequiredScope_815b06422f54, p_RequiresSystemUser := p_RequiresSystemUser_815b06422f54, p_GenerationType := p_GenerationType_815b06422f54, p_Code := p_Code_815b06422f54, p_Code_Clear := TRUE, p_CodeApprovalStatus := p_CodeApprovalStatus_815b06422f54, p_CodeApprovedByUserID := p_CodeApprovedByUserID_815b06422f54, p_CodeApprovedByUserID_Clear := TRUE, p_CodeApprovedAt := p_CodeApprovedAt_815b06422f54, p_CodeApprovedAt_Clear := TRUE, p_ContractFingerprint := p_ContractFingerprint_815b06422f54, p_ContractFingerprint_Clear := TRUE, p_Status := p_Status_815b06422f54, p_CacheTTLSeconds := p_CacheTTLSeconds_815b06422f54, p_CacheTTLSeconds_Clear := TRUE, p_TimeoutMS := p_TimeoutMS_815b06422f54, p_TimeoutMS_Clear := TRUE, p_MaxConcurrency := p_MaxConcurrency_815b06422f54, p_MaxConcurrency_Clear := TRUE, p_CodeLocked := p_CodeLocked_815b06422f54, p_CodeComments := p_CodeComments_815b06422f54, p_CodeComments_Clear := TRUE, p_Libraries := p_Libraries_815b06422f54, p_Libraries_Clear := TRUE);
    END IF;
  ELSE
    IF EXISTS (
      SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
       WHERE n.nspname = '${mjSchema}' AND p.proname = 'spUpdateRemoteOperation'
         AND p.pronargs = 1 AND p.proargtypes[0] = 'jsonb'::regtype
    ) THEN
      PERFORM "${mjSchema}"."spUpdateRemoteOperation"(p_data := jsonb_build_object(
    'ID', p_ID_815b06422f54,
    'Name', p_Name_815b06422f54,
    'OperationKey', p_OperationKey_815b06422f54,
    'CategoryID', p_CategoryID_815b06422f54,
    'Description', p_Description_815b06422f54,
    'InputTypeName', p_InputTypeName_815b06422f54,
    'InputTypeDefinition', p_InputTypeDefinition_815b06422f54,
    'InputTypeIsArray', p_InputTypeIsArray_815b06422f54,
    'OutputTypeName', p_OutputTypeName_815b06422f54,
    'OutputTypeDefinition', p_OutputTypeDefinition_815b06422f54,
    'OutputTypeIsArray', p_OutputTypeIsArray_815b06422f54,
    'ExecutionMode', p_ExecutionMode_815b06422f54,
    'RequiredScope', p_RequiredScope_815b06422f54,
    'RequiresSystemUser', p_RequiresSystemUser_815b06422f54,
    'GenerationType', p_GenerationType_815b06422f54,
    'Code', p_Code_815b06422f54,
    'CodeApprovalStatus', p_CodeApprovalStatus_815b06422f54,
    'CodeApprovedByUserID', p_CodeApprovedByUserID_815b06422f54,
    'CodeApprovedAt', p_CodeApprovedAt_815b06422f54,
    'ContractFingerprint', p_ContractFingerprint_815b06422f54,
    'Status', p_Status_815b06422f54,
    'CacheTTLSeconds', p_CacheTTLSeconds_815b06422f54,
    'TimeoutMS', p_TimeoutMS_815b06422f54,
    'MaxConcurrency', p_MaxConcurrency_815b06422f54,
    'CodeLocked', p_CodeLocked_815b06422f54,
    'CodeComments', p_CodeComments_815b06422f54,
    'Libraries', p_Libraries_815b06422f54
  ));
    ELSE
      PERFORM "${mjSchema}"."spUpdateRemoteOperation"(p_ID := p_ID_815b06422f54, p_Name := p_Name_815b06422f54, p_OperationKey := p_OperationKey_815b06422f54, p_CategoryID := p_CategoryID_815b06422f54, p_Description := p_Description_815b06422f54, p_InputTypeName := p_InputTypeName_815b06422f54, p_InputTypeDefinition := p_InputTypeDefinition_815b06422f54, p_InputTypeIsArray := p_InputTypeIsArray_815b06422f54, p_OutputTypeName := p_OutputTypeName_815b06422f54, p_OutputTypeDefinition := p_OutputTypeDefinition_815b06422f54, p_OutputTypeIsArray := p_OutputTypeIsArray_815b06422f54, p_ExecutionMode := p_ExecutionMode_815b06422f54, p_RequiredScope := p_RequiredScope_815b06422f54, p_RequiresSystemUser := p_RequiresSystemUser_815b06422f54, p_GenerationType := p_GenerationType_815b06422f54, p_Code := p_Code_815b06422f54, p_Code_Clear := TRUE, p_CodeApprovalStatus := p_CodeApprovalStatus_815b06422f54, p_CodeApprovedByUserID := p_CodeApprovedByUserID_815b06422f54, p_CodeApprovedByUserID_Clear := TRUE, p_CodeApprovedAt := p_CodeApprovedAt_815b06422f54, p_CodeApprovedAt_Clear := TRUE, p_ContractFingerprint := p_ContractFingerprint_815b06422f54, p_ContractFingerprint_Clear := TRUE, p_Status := p_Status_815b06422f54, p_CacheTTLSeconds := p_CacheTTLSeconds_815b06422f54, p_CacheTTLSeconds_Clear := TRUE, p_TimeoutMS := p_TimeoutMS_815b06422f54, p_TimeoutMS_Clear := TRUE, p_MaxConcurrency := p_MaxConcurrency_815b06422f54, p_MaxConcurrency_Clear := TRUE, p_CodeLocked := p_CodeLocked_815b06422f54, p_CodeComments := p_CodeComments_815b06422f54, p_CodeComments_Clear := TRUE, p_Libraries := p_Libraries_815b06422f54, p_Libraries_Clear := TRUE);
    END IF;
  END IF;
END $mj$;

-- Save MJ: Remote Operations (core SP call only)
DO $mj$
DECLARE
  p_ID_e7008710a52f UUID;
  p_Name_e7008710a52f VARCHAR(255);
  p_OperationKey_e7008710a52f VARCHAR(255);
  p_CategoryID_e7008710a52f UUID;
  p_Description_e7008710a52f TEXT;
  p_InputTypeName_e7008710a52f VARCHAR(255);
  p_InputTypeDefinition_e7008710a52f TEXT;
  p_InputTypeIsArray_e7008710a52f BOOLEAN;
  p_OutputTypeName_e7008710a52f VARCHAR(255);
  p_OutputTypeDefinition_e7008710a52f TEXT;
  p_OutputTypeIsArray_e7008710a52f BOOLEAN;
  p_ExecutionMode_e7008710a52f VARCHAR(20);
  p_RequiredScope_e7008710a52f VARCHAR(255);
  p_RequiresSystemUser_e7008710a52f BOOLEAN;
  p_GenerationType_e7008710a52f VARCHAR(20);
  p_Code_e7008710a52f TEXT;
  p_CodeApprovalStatus_e7008710a52f VARCHAR(20);
  p_CodeApprovedByUserID_e7008710a52f UUID;
  p_CodeApprovedAt_e7008710a52f TIMESTAMPTZ;
  p_ContractFingerprint_e7008710a52f VARCHAR(100);
  p_Status_e7008710a52f VARCHAR(20);
  p_CacheTTLSeconds_e7008710a52f INTEGER;
  p_TimeoutMS_e7008710a52f INTEGER;
  p_MaxConcurrency_e7008710a52f INTEGER;
  p_CodeLocked_e7008710a52f BOOLEAN;
  p_CodeComments_e7008710a52f TEXT;
  p_Libraries_e7008710a52f TEXT;
BEGIN
  p_ID_e7008710a52f := 'B3AEE29C-29E3-41EC-A3DC-BA684EEC9FF9';
  p_Name_e7008710a52f := 'Close Distribution';
  p_OperationKey_e7008710a52f := 'Forms.CloseDistribution';
  p_CategoryID_e7008710a52f := (
    SELECT
      "ID"
    FROM
      "${mjSchema}"."RemoteOperationCategory"
    WHERE
      LOWER("Name") = LOWER('Forms')
  );
  p_Description_e7008710a52f := 'Close a share link to responses and revoke its access credential in the same save.';
  p_InputTypeName_e7008710a52f := 'FormsDistributionVerbInput';
  p_InputTypeDefinition_e7008710a52f := '/**
 * Input for `Forms.ReissueDistributionLink`, `Forms.OpenDistribution` and `Forms.CloseDistribution`:
 * each acts on one existing share link and nothing else.
 *
 * NO import statements — definitions are emitted verbatim into remote_operations.ts.
 */
export interface FormsDistributionVerbInput {
    /** The `MJ_BizApps_Forms: Form Distributions` row to act on. */
    FormDistributionID: string;
}
';
  p_InputTypeIsArray_e7008710a52f := FALSE;
  p_OutputTypeName_e7008710a52f := 'FormsDistributionLinkOutput';
  p_OutputTypeDefinition_e7008710a52f := '/**
 * Output for every distribution verb: `Forms.IssueDistributionLink`, `Forms.ReissueDistributionLink`,
 * `Forms.OpenDistribution` and `Forms.CloseDistribution`.
 *
 * The link''s state AFTER the verb, read back from the database inside the same server call — the
 * provisioning hook writes the token on the server, so a client copy of the row is stale by design.
 *
 * NO import statements — definitions are emitted verbatim into remote_operations.ts.
 */
export interface FormsDistributionLinkOutput {
    /** The distribution acted on (the new one, for an issue). */
    FormDistributionID: string;
    /** Its slug; `null` for a row that has none (the column is nullable). Reissue keeps it, so every shared URL keeps working; only the credential changes. */
    Slug: string | null;
    /** Its status after the verb (the `FormDistribution.Status` CHECK values). */
    Status: ''Active'' | ''Closed'' | ''Draft'';
    /** The public URL a respondent opens. `null` while the link is closed or no access token could be provisioned. */
    RespondentURL: string | null;
}
';
  p_OutputTypeIsArray_e7008710a52f := FALSE;
  p_ExecutionMode_e7008710a52f := 'Sync';
  p_RequiredScope_e7008710a52f := 'forms:write';
  p_RequiresSystemUser_e7008710a52f := FALSE;
  p_GenerationType_e7008710a52f := 'Manual';
  p_CodeApprovalStatus_e7008710a52f := 'Approved';
  p_Status_e7008710a52f := 'Active';
  p_CodeLocked_e7008710a52f := FALSE;
  IF NOT EXISTS (SELECT 1 FROM "${mjSchema}"."RemoteOperation" WHERE "ID" = p_ID_e7008710a52f) THEN
    IF EXISTS (
      SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
       WHERE n.nspname = '${mjSchema}' AND p.proname = 'spCreateRemoteOperation'
         AND p.pronargs = 1 AND p.proargtypes[0] = 'jsonb'::regtype
    ) THEN
      PERFORM "${mjSchema}"."spCreateRemoteOperation"(p_data := jsonb_build_object(
    'ID', p_ID_e7008710a52f,
    'Name', p_Name_e7008710a52f,
    'OperationKey', p_OperationKey_e7008710a52f,
    'CategoryID', p_CategoryID_e7008710a52f,
    'Description', p_Description_e7008710a52f,
    'InputTypeName', p_InputTypeName_e7008710a52f,
    'InputTypeDefinition', p_InputTypeDefinition_e7008710a52f,
    'InputTypeIsArray', p_InputTypeIsArray_e7008710a52f,
    'OutputTypeName', p_OutputTypeName_e7008710a52f,
    'OutputTypeDefinition', p_OutputTypeDefinition_e7008710a52f,
    'OutputTypeIsArray', p_OutputTypeIsArray_e7008710a52f,
    'ExecutionMode', p_ExecutionMode_e7008710a52f,
    'RequiredScope', p_RequiredScope_e7008710a52f,
    'RequiresSystemUser', p_RequiresSystemUser_e7008710a52f,
    'GenerationType', p_GenerationType_e7008710a52f,
    'Code', p_Code_e7008710a52f,
    'CodeApprovalStatus', p_CodeApprovalStatus_e7008710a52f,
    'CodeApprovedByUserID', p_CodeApprovedByUserID_e7008710a52f,
    'CodeApprovedAt', p_CodeApprovedAt_e7008710a52f,
    'ContractFingerprint', p_ContractFingerprint_e7008710a52f,
    'Status', p_Status_e7008710a52f,
    'CacheTTLSeconds', p_CacheTTLSeconds_e7008710a52f,
    'TimeoutMS', p_TimeoutMS_e7008710a52f,
    'MaxConcurrency', p_MaxConcurrency_e7008710a52f,
    'CodeLocked', p_CodeLocked_e7008710a52f,
    'CodeComments', p_CodeComments_e7008710a52f,
    'Libraries', p_Libraries_e7008710a52f
  ));
    ELSE
      PERFORM "${mjSchema}"."spCreateRemoteOperation"(p_ID := p_ID_e7008710a52f, p_Name := p_Name_e7008710a52f, p_OperationKey := p_OperationKey_e7008710a52f, p_CategoryID := p_CategoryID_e7008710a52f, p_Description := p_Description_e7008710a52f, p_InputTypeName := p_InputTypeName_e7008710a52f, p_InputTypeDefinition := p_InputTypeDefinition_e7008710a52f, p_InputTypeIsArray := p_InputTypeIsArray_e7008710a52f, p_OutputTypeName := p_OutputTypeName_e7008710a52f, p_OutputTypeDefinition := p_OutputTypeDefinition_e7008710a52f, p_OutputTypeIsArray := p_OutputTypeIsArray_e7008710a52f, p_ExecutionMode := p_ExecutionMode_e7008710a52f, p_RequiredScope := p_RequiredScope_e7008710a52f, p_RequiresSystemUser := p_RequiresSystemUser_e7008710a52f, p_GenerationType := p_GenerationType_e7008710a52f, p_Code := p_Code_e7008710a52f, p_Code_Clear := TRUE, p_CodeApprovalStatus := p_CodeApprovalStatus_e7008710a52f, p_CodeApprovedByUserID := p_CodeApprovedByUserID_e7008710a52f, p_CodeApprovedByUserID_Clear := TRUE, p_CodeApprovedAt := p_CodeApprovedAt_e7008710a52f, p_CodeApprovedAt_Clear := TRUE, p_ContractFingerprint := p_ContractFingerprint_e7008710a52f, p_ContractFingerprint_Clear := TRUE, p_Status := p_Status_e7008710a52f, p_CacheTTLSeconds := p_CacheTTLSeconds_e7008710a52f, p_CacheTTLSeconds_Clear := TRUE, p_TimeoutMS := p_TimeoutMS_e7008710a52f, p_TimeoutMS_Clear := TRUE, p_MaxConcurrency := p_MaxConcurrency_e7008710a52f, p_MaxConcurrency_Clear := TRUE, p_CodeLocked := p_CodeLocked_e7008710a52f, p_CodeComments := p_CodeComments_e7008710a52f, p_CodeComments_Clear := TRUE, p_Libraries := p_Libraries_e7008710a52f, p_Libraries_Clear := TRUE);
    END IF;
  ELSE
    IF EXISTS (
      SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
       WHERE n.nspname = '${mjSchema}' AND p.proname = 'spUpdateRemoteOperation'
         AND p.pronargs = 1 AND p.proargtypes[0] = 'jsonb'::regtype
    ) THEN
      PERFORM "${mjSchema}"."spUpdateRemoteOperation"(p_data := jsonb_build_object(
    'ID', p_ID_e7008710a52f,
    'Name', p_Name_e7008710a52f,
    'OperationKey', p_OperationKey_e7008710a52f,
    'CategoryID', p_CategoryID_e7008710a52f,
    'Description', p_Description_e7008710a52f,
    'InputTypeName', p_InputTypeName_e7008710a52f,
    'InputTypeDefinition', p_InputTypeDefinition_e7008710a52f,
    'InputTypeIsArray', p_InputTypeIsArray_e7008710a52f,
    'OutputTypeName', p_OutputTypeName_e7008710a52f,
    'OutputTypeDefinition', p_OutputTypeDefinition_e7008710a52f,
    'OutputTypeIsArray', p_OutputTypeIsArray_e7008710a52f,
    'ExecutionMode', p_ExecutionMode_e7008710a52f,
    'RequiredScope', p_RequiredScope_e7008710a52f,
    'RequiresSystemUser', p_RequiresSystemUser_e7008710a52f,
    'GenerationType', p_GenerationType_e7008710a52f,
    'Code', p_Code_e7008710a52f,
    'CodeApprovalStatus', p_CodeApprovalStatus_e7008710a52f,
    'CodeApprovedByUserID', p_CodeApprovedByUserID_e7008710a52f,
    'CodeApprovedAt', p_CodeApprovedAt_e7008710a52f,
    'ContractFingerprint', p_ContractFingerprint_e7008710a52f,
    'Status', p_Status_e7008710a52f,
    'CacheTTLSeconds', p_CacheTTLSeconds_e7008710a52f,
    'TimeoutMS', p_TimeoutMS_e7008710a52f,
    'MaxConcurrency', p_MaxConcurrency_e7008710a52f,
    'CodeLocked', p_CodeLocked_e7008710a52f,
    'CodeComments', p_CodeComments_e7008710a52f,
    'Libraries', p_Libraries_e7008710a52f
  ));
    ELSE
      PERFORM "${mjSchema}"."spUpdateRemoteOperation"(p_ID := p_ID_e7008710a52f, p_Name := p_Name_e7008710a52f, p_OperationKey := p_OperationKey_e7008710a52f, p_CategoryID := p_CategoryID_e7008710a52f, p_Description := p_Description_e7008710a52f, p_InputTypeName := p_InputTypeName_e7008710a52f, p_InputTypeDefinition := p_InputTypeDefinition_e7008710a52f, p_InputTypeIsArray := p_InputTypeIsArray_e7008710a52f, p_OutputTypeName := p_OutputTypeName_e7008710a52f, p_OutputTypeDefinition := p_OutputTypeDefinition_e7008710a52f, p_OutputTypeIsArray := p_OutputTypeIsArray_e7008710a52f, p_ExecutionMode := p_ExecutionMode_e7008710a52f, p_RequiredScope := p_RequiredScope_e7008710a52f, p_RequiresSystemUser := p_RequiresSystemUser_e7008710a52f, p_GenerationType := p_GenerationType_e7008710a52f, p_Code := p_Code_e7008710a52f, p_Code_Clear := TRUE, p_CodeApprovalStatus := p_CodeApprovalStatus_e7008710a52f, p_CodeApprovedByUserID := p_CodeApprovedByUserID_e7008710a52f, p_CodeApprovedByUserID_Clear := TRUE, p_CodeApprovedAt := p_CodeApprovedAt_e7008710a52f, p_CodeApprovedAt_Clear := TRUE, p_ContractFingerprint := p_ContractFingerprint_e7008710a52f, p_ContractFingerprint_Clear := TRUE, p_Status := p_Status_e7008710a52f, p_CacheTTLSeconds := p_CacheTTLSeconds_e7008710a52f, p_CacheTTLSeconds_Clear := TRUE, p_TimeoutMS := p_TimeoutMS_e7008710a52f, p_TimeoutMS_Clear := TRUE, p_MaxConcurrency := p_MaxConcurrency_e7008710a52f, p_MaxConcurrency_Clear := TRUE, p_CodeLocked := p_CodeLocked_e7008710a52f, p_CodeComments := p_CodeComments_e7008710a52f, p_CodeComments_Clear := TRUE, p_Libraries := p_Libraries_e7008710a52f, p_Libraries_Clear := TRUE);
    END IF;
  END IF;
END $mj$;

-- Save MJ: Remote Operations (core SP call only)
DO $mj$
DECLARE
  p_ID_6e539bd8b828 UUID;
  p_Name_6e539bd8b828 VARCHAR(255);
  p_OperationKey_6e539bd8b828 VARCHAR(255);
  p_CategoryID_6e539bd8b828 UUID;
  p_Description_6e539bd8b828 TEXT;
  p_InputTypeName_6e539bd8b828 VARCHAR(255);
  p_InputTypeDefinition_6e539bd8b828 TEXT;
  p_InputTypeIsArray_6e539bd8b828 BOOLEAN;
  p_OutputTypeName_6e539bd8b828 VARCHAR(255);
  p_OutputTypeDefinition_6e539bd8b828 TEXT;
  p_OutputTypeIsArray_6e539bd8b828 BOOLEAN;
  p_ExecutionMode_6e539bd8b828 VARCHAR(20);
  p_RequiredScope_6e539bd8b828 VARCHAR(255);
  p_RequiresSystemUser_6e539bd8b828 BOOLEAN;
  p_GenerationType_6e539bd8b828 VARCHAR(20);
  p_Code_6e539bd8b828 TEXT;
  p_CodeApprovalStatus_6e539bd8b828 VARCHAR(20);
  p_CodeApprovedByUserID_6e539bd8b828 UUID;
  p_CodeApprovedAt_6e539bd8b828 TIMESTAMPTZ;
  p_ContractFingerprint_6e539bd8b828 VARCHAR(100);
  p_Status_6e539bd8b828 VARCHAR(20);
  p_CacheTTLSeconds_6e539bd8b828 INTEGER;
  p_TimeoutMS_6e539bd8b828 INTEGER;
  p_MaxConcurrency_6e539bd8b828 INTEGER;
  p_CodeLocked_6e539bd8b828 BOOLEAN;
  p_CodeComments_6e539bd8b828 TEXT;
  p_Libraries_6e539bd8b828 TEXT;
BEGIN
  p_ID_6e539bd8b828 := '3E0331F7-E0EF-439B-BE53-A12B7062AE86';
  p_Name_6e539bd8b828 := 'Get Distribution Claims';
  p_OperationKey_6e539bd8b828 := 'Forms.GetDistributionClaims';
  p_CategoryID_6e539bd8b828 := (
    SELECT
      "ID"
    FROM
      "${mjSchema}"."RemoteOperationCategory"
    WHERE
      LOWER("Name") = LOWER('Forms')
  );
  p_Description_6e539bd8b828 := 'Report which of a form''s share-link slugs other installed apps own, and which claimant apps could not be consulted. Read-only.';
  p_InputTypeName_6e539bd8b828 := 'FormsGetDistributionClaimsInput';
  p_InputTypeDefinition_6e539bd8b828 := '/**
 * Input for `Forms.GetDistributionClaims`: which of a form''s share-link slugs other installed apps
 * own (for example an interview step in another app that publishes the link itself).
 *
 * NO import statements — definitions are emitted verbatim into remote_operations.ts.
 */
export interface FormsGetDistributionClaimsInput {
    /** The form whose share-link slugs are checked. */
    FormID: string;
}
';
  p_InputTypeIsArray_6e539bd8b828 := FALSE;
  p_OutputTypeName_6e539bd8b828 := 'FormsGetDistributionClaimsOutput';
  p_OutputTypeDefinition_6e539bd8b828 := '/**
 * Output for `Forms.GetDistributionClaims`.
 *
 * A claimant that could not be consulted is a FAILURE entry, not a thrown error: one app being down
 * must not hide the claims the others reported.
 *
 * NO import statements — definitions are emitted verbatim into remote_operations.ts.
 */

/** One share-link slug another app owns. */
export interface FormsDistributionClaim {
    /** The app that owns the slug, for example "Caliber". */
    AppName: string;
    /** The claimed slug; always one of the form''s own. */
    Slug: string;
    /** What inside the app owns the slug, for example an interview step name. */
    OwnerLabel: string;
    /** The owning app''s own public link, or `null` when it must not be published. */
    RespondentURL: string | null;
}

/** An app that could not be consulted, or whose answer was partly refused. */
export interface FormsDistributionClaimFailure {
    /** The app that failed. */
    AppName: string;
    /** What went wrong, fit to show an author. */
    Message: string;
}

export interface FormsGetDistributionClaimsOutput {
    /** Every claimed slug, across all claimant apps. */
    Claims: FormsDistributionClaim[];
    /** Claimants that could not answer in full. */
    Failures: FormsDistributionClaimFailure[];
}
';
  p_OutputTypeIsArray_6e539bd8b828 := FALSE;
  p_ExecutionMode_6e539bd8b828 := 'Sync';
  p_RequiredScope_6e539bd8b828 := 'forms:read';
  p_RequiresSystemUser_6e539bd8b828 := FALSE;
  p_GenerationType_6e539bd8b828 := 'Manual';
  p_CodeApprovalStatus_6e539bd8b828 := 'Approved';
  p_Status_6e539bd8b828 := 'Active';
  p_CodeLocked_6e539bd8b828 := FALSE;
  IF NOT EXISTS (SELECT 1 FROM "${mjSchema}"."RemoteOperation" WHERE "ID" = p_ID_6e539bd8b828) THEN
    IF EXISTS (
      SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
       WHERE n.nspname = '${mjSchema}' AND p.proname = 'spCreateRemoteOperation'
         AND p.pronargs = 1 AND p.proargtypes[0] = 'jsonb'::regtype
    ) THEN
      PERFORM "${mjSchema}"."spCreateRemoteOperation"(p_data := jsonb_build_object(
    'ID', p_ID_6e539bd8b828,
    'Name', p_Name_6e539bd8b828,
    'OperationKey', p_OperationKey_6e539bd8b828,
    'CategoryID', p_CategoryID_6e539bd8b828,
    'Description', p_Description_6e539bd8b828,
    'InputTypeName', p_InputTypeName_6e539bd8b828,
    'InputTypeDefinition', p_InputTypeDefinition_6e539bd8b828,
    'InputTypeIsArray', p_InputTypeIsArray_6e539bd8b828,
    'OutputTypeName', p_OutputTypeName_6e539bd8b828,
    'OutputTypeDefinition', p_OutputTypeDefinition_6e539bd8b828,
    'OutputTypeIsArray', p_OutputTypeIsArray_6e539bd8b828,
    'ExecutionMode', p_ExecutionMode_6e539bd8b828,
    'RequiredScope', p_RequiredScope_6e539bd8b828,
    'RequiresSystemUser', p_RequiresSystemUser_6e539bd8b828,
    'GenerationType', p_GenerationType_6e539bd8b828,
    'Code', p_Code_6e539bd8b828,
    'CodeApprovalStatus', p_CodeApprovalStatus_6e539bd8b828,
    'CodeApprovedByUserID', p_CodeApprovedByUserID_6e539bd8b828,
    'CodeApprovedAt', p_CodeApprovedAt_6e539bd8b828,
    'ContractFingerprint', p_ContractFingerprint_6e539bd8b828,
    'Status', p_Status_6e539bd8b828,
    'CacheTTLSeconds', p_CacheTTLSeconds_6e539bd8b828,
    'TimeoutMS', p_TimeoutMS_6e539bd8b828,
    'MaxConcurrency', p_MaxConcurrency_6e539bd8b828,
    'CodeLocked', p_CodeLocked_6e539bd8b828,
    'CodeComments', p_CodeComments_6e539bd8b828,
    'Libraries', p_Libraries_6e539bd8b828
  ));
    ELSE
      PERFORM "${mjSchema}"."spCreateRemoteOperation"(p_ID := p_ID_6e539bd8b828, p_Name := p_Name_6e539bd8b828, p_OperationKey := p_OperationKey_6e539bd8b828, p_CategoryID := p_CategoryID_6e539bd8b828, p_Description := p_Description_6e539bd8b828, p_InputTypeName := p_InputTypeName_6e539bd8b828, p_InputTypeDefinition := p_InputTypeDefinition_6e539bd8b828, p_InputTypeIsArray := p_InputTypeIsArray_6e539bd8b828, p_OutputTypeName := p_OutputTypeName_6e539bd8b828, p_OutputTypeDefinition := p_OutputTypeDefinition_6e539bd8b828, p_OutputTypeIsArray := p_OutputTypeIsArray_6e539bd8b828, p_ExecutionMode := p_ExecutionMode_6e539bd8b828, p_RequiredScope := p_RequiredScope_6e539bd8b828, p_RequiresSystemUser := p_RequiresSystemUser_6e539bd8b828, p_GenerationType := p_GenerationType_6e539bd8b828, p_Code := p_Code_6e539bd8b828, p_Code_Clear := TRUE, p_CodeApprovalStatus := p_CodeApprovalStatus_6e539bd8b828, p_CodeApprovedByUserID := p_CodeApprovedByUserID_6e539bd8b828, p_CodeApprovedByUserID_Clear := TRUE, p_CodeApprovedAt := p_CodeApprovedAt_6e539bd8b828, p_CodeApprovedAt_Clear := TRUE, p_ContractFingerprint := p_ContractFingerprint_6e539bd8b828, p_ContractFingerprint_Clear := TRUE, p_Status := p_Status_6e539bd8b828, p_CacheTTLSeconds := p_CacheTTLSeconds_6e539bd8b828, p_CacheTTLSeconds_Clear := TRUE, p_TimeoutMS := p_TimeoutMS_6e539bd8b828, p_TimeoutMS_Clear := TRUE, p_MaxConcurrency := p_MaxConcurrency_6e539bd8b828, p_MaxConcurrency_Clear := TRUE, p_CodeLocked := p_CodeLocked_6e539bd8b828, p_CodeComments := p_CodeComments_6e539bd8b828, p_CodeComments_Clear := TRUE, p_Libraries := p_Libraries_6e539bd8b828, p_Libraries_Clear := TRUE);
    END IF;
  ELSE
    IF EXISTS (
      SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
       WHERE n.nspname = '${mjSchema}' AND p.proname = 'spUpdateRemoteOperation'
         AND p.pronargs = 1 AND p.proargtypes[0] = 'jsonb'::regtype
    ) THEN
      PERFORM "${mjSchema}"."spUpdateRemoteOperation"(p_data := jsonb_build_object(
    'ID', p_ID_6e539bd8b828,
    'Name', p_Name_6e539bd8b828,
    'OperationKey', p_OperationKey_6e539bd8b828,
    'CategoryID', p_CategoryID_6e539bd8b828,
    'Description', p_Description_6e539bd8b828,
    'InputTypeName', p_InputTypeName_6e539bd8b828,
    'InputTypeDefinition', p_InputTypeDefinition_6e539bd8b828,
    'InputTypeIsArray', p_InputTypeIsArray_6e539bd8b828,
    'OutputTypeName', p_OutputTypeName_6e539bd8b828,
    'OutputTypeDefinition', p_OutputTypeDefinition_6e539bd8b828,
    'OutputTypeIsArray', p_OutputTypeIsArray_6e539bd8b828,
    'ExecutionMode', p_ExecutionMode_6e539bd8b828,
    'RequiredScope', p_RequiredScope_6e539bd8b828,
    'RequiresSystemUser', p_RequiresSystemUser_6e539bd8b828,
    'GenerationType', p_GenerationType_6e539bd8b828,
    'Code', p_Code_6e539bd8b828,
    'CodeApprovalStatus', p_CodeApprovalStatus_6e539bd8b828,
    'CodeApprovedByUserID', p_CodeApprovedByUserID_6e539bd8b828,
    'CodeApprovedAt', p_CodeApprovedAt_6e539bd8b828,
    'ContractFingerprint', p_ContractFingerprint_6e539bd8b828,
    'Status', p_Status_6e539bd8b828,
    'CacheTTLSeconds', p_CacheTTLSeconds_6e539bd8b828,
    'TimeoutMS', p_TimeoutMS_6e539bd8b828,
    'MaxConcurrency', p_MaxConcurrency_6e539bd8b828,
    'CodeLocked', p_CodeLocked_6e539bd8b828,
    'CodeComments', p_CodeComments_6e539bd8b828,
    'Libraries', p_Libraries_6e539bd8b828
  ));
    ELSE
      PERFORM "${mjSchema}"."spUpdateRemoteOperation"(p_ID := p_ID_6e539bd8b828, p_Name := p_Name_6e539bd8b828, p_OperationKey := p_OperationKey_6e539bd8b828, p_CategoryID := p_CategoryID_6e539bd8b828, p_Description := p_Description_6e539bd8b828, p_InputTypeName := p_InputTypeName_6e539bd8b828, p_InputTypeDefinition := p_InputTypeDefinition_6e539bd8b828, p_InputTypeIsArray := p_InputTypeIsArray_6e539bd8b828, p_OutputTypeName := p_OutputTypeName_6e539bd8b828, p_OutputTypeDefinition := p_OutputTypeDefinition_6e539bd8b828, p_OutputTypeIsArray := p_OutputTypeIsArray_6e539bd8b828, p_ExecutionMode := p_ExecutionMode_6e539bd8b828, p_RequiredScope := p_RequiredScope_6e539bd8b828, p_RequiresSystemUser := p_RequiresSystemUser_6e539bd8b828, p_GenerationType := p_GenerationType_6e539bd8b828, p_Code := p_Code_6e539bd8b828, p_Code_Clear := TRUE, p_CodeApprovalStatus := p_CodeApprovalStatus_6e539bd8b828, p_CodeApprovedByUserID := p_CodeApprovedByUserID_6e539bd8b828, p_CodeApprovedByUserID_Clear := TRUE, p_CodeApprovedAt := p_CodeApprovedAt_6e539bd8b828, p_CodeApprovedAt_Clear := TRUE, p_ContractFingerprint := p_ContractFingerprint_6e539bd8b828, p_ContractFingerprint_Clear := TRUE, p_Status := p_Status_6e539bd8b828, p_CacheTTLSeconds := p_CacheTTLSeconds_6e539bd8b828, p_CacheTTLSeconds_Clear := TRUE, p_TimeoutMS := p_TimeoutMS_6e539bd8b828, p_TimeoutMS_Clear := TRUE, p_MaxConcurrency := p_MaxConcurrency_6e539bd8b828, p_MaxConcurrency_Clear := TRUE, p_CodeLocked := p_CodeLocked_6e539bd8b828, p_CodeComments := p_CodeComments_6e539bd8b828, p_CodeComments_Clear := TRUE, p_Libraries := p_Libraries_6e539bd8b828, p_Libraries_Clear := TRUE);
    END IF;
  END IF;
END $mj$;

-- Save MJ: Remote Operations (core SP call only)
DO $mj$
DECLARE
  p_ID_1d85b9d6f52a UUID;
  p_Name_1d85b9d6f52a VARCHAR(255);
  p_OperationKey_1d85b9d6f52a VARCHAR(255);
  p_CategoryID_1d85b9d6f52a UUID;
  p_Description_1d85b9d6f52a TEXT;
  p_InputTypeName_1d85b9d6f52a VARCHAR(255);
  p_InputTypeDefinition_1d85b9d6f52a TEXT;
  p_InputTypeIsArray_1d85b9d6f52a BOOLEAN;
  p_OutputTypeName_1d85b9d6f52a VARCHAR(255);
  p_OutputTypeDefinition_1d85b9d6f52a TEXT;
  p_OutputTypeIsArray_1d85b9d6f52a BOOLEAN;
  p_ExecutionMode_1d85b9d6f52a VARCHAR(20);
  p_RequiredScope_1d85b9d6f52a VARCHAR(255);
  p_RequiresSystemUser_1d85b9d6f52a BOOLEAN;
  p_GenerationType_1d85b9d6f52a VARCHAR(20);
  p_Code_1d85b9d6f52a TEXT;
  p_CodeApprovalStatus_1d85b9d6f52a VARCHAR(20);
  p_CodeApprovedByUserID_1d85b9d6f52a UUID;
  p_CodeApprovedAt_1d85b9d6f52a TIMESTAMPTZ;
  p_ContractFingerprint_1d85b9d6f52a VARCHAR(100);
  p_Status_1d85b9d6f52a VARCHAR(20);
  p_CacheTTLSeconds_1d85b9d6f52a INTEGER;
  p_TimeoutMS_1d85b9d6f52a INTEGER;
  p_MaxConcurrency_1d85b9d6f52a INTEGER;
  p_CodeLocked_1d85b9d6f52a BOOLEAN;
  p_CodeComments_1d85b9d6f52a TEXT;
  p_Libraries_1d85b9d6f52a TEXT;
BEGIN
  p_ID_1d85b9d6f52a := 'FAFBF717-C07C-4D39-A777-7ED64068FFE5';
  p_Name_1d85b9d6f52a := 'Save Automation';
  p_OperationKey_1d85b9d6f52a := 'Forms.SaveAutomation';
  p_CategoryID_1d85b9d6f52a := (
    SELECT
      "ID"
    FROM
      "${mjSchema}"."RemoteOperationCategory"
    WHERE
      LOWER("Name") = LOWER('Forms')
  );
  p_Description_1d85b9d6f52a := 'Create or update one on-submit step and the entity binding it runs, in one transaction with the built-in steps seeded on a form''s first configured step and the form-settings mark that makes the form''s own automations authoritative.';
  p_InputTypeName_1d85b9d6f52a := 'FormsSaveAutomationInput';
  p_InputTypeDefinition_1d85b9d6f52a := '/**
 * Input for `Forms.SaveAutomation`: create or update one on-submit step, together with the entity
 * binding it runs when it is a "send responses to a record" step.
 *
 * One transaction covers everything the builder used to do in separate saves: the binding, the four
 * built-in steps seeded when this is the form''s first configured step, the step itself, and the
 * form-settings mark that makes the form''s own automations authoritative.
 *
 * CREATE versus UPDATE is the presence of `ID`, and each has its own shape so the fields a create
 * needs cannot be forgotten. On create an omitted optional field takes the default named on it; on
 * update an omitted field keeps its stored value. JSON-bearing fields are JSON TEXT, parsed and
 * validated server-side with the contracts'' strict parsers, so this contract does not depend on the
 * contracts types.
 *
 * NO import statements — definitions are emitted verbatim into remote_operations.ts.
 */

/** Step fields that may be set on create or changed on update. */
export interface FormsAutomationFields {
    /** Author''s note. `null` clears it. */
    Description?: string | null;
    /** The `MJ: Actions` row to run. Required when TargetType is Action. */
    ActionID?: string | null;
    /** The `MJ: AI Agents` row to run. Required when TargetType is Agent. */
    AgentID?: string | null;
    /** Which submissions fire it (the `FormAutomation.Trigger` CHECK values). Default on create: OnComplete. */
    Trigger?: ''OnComplete'' | ''OnCompleteOrPartial'' | ''OnPartial'';
    /** Sequential (Sync) steps always run before background (Async) ones. Default on create: Sync. */
    ExecutionMode?: ''Sync'' | ''Async'';
    /** JSON text of a ConditionalRule gating the step. `null` clears it (always runs). */
    ConditionalRule?: string | null;
    /** JSON text mapping answers to the target''s parameters. `null` clears it. */
    ParameterMapping?: string | null;
    /** Whether a failure lets later steps run. Default on create: true. */
    ContinueOnError?: boolean;
    /** Per-step timeout in milliseconds. `null`: the runner''s default. */
    TimeoutMS?: number | null;
    /** Whether the step runs at all. Default on create: true. */
    IsActive?: boolean;
}

/** A new step, ordered one past the form''s highest DisplayOrder. */
export interface FormsNewAutomation extends FormsAutomationFields {
    /** Absent: this is a create. */
    ID?: never;
    /** Display name. */
    Name: string;
    /** What the step runs (the `FormAutomation.TargetType` CHECK values). Fixed once created. */
    TargetType: ''Action'' | ''Agent'' | ''EntityBinding'';
}

/** A change to an existing step of the same form. */
export interface FormsAutomationUpdate extends FormsAutomationFields {
    /** The step to update. */
    ID: string;
    /** New display name. Omitted: unchanged. */
    Name?: string;
    /** Not changeable: remove the step and add another instead. */
    TargetType?: never;
}

/** The automation step to write (a `MJ_BizApps_Forms: Form Automations` row). */
export type FormsAutomationDraft = FormsNewAutomation | FormsAutomationUpdate;

/** Binding fields that may be set on create or changed on update. */
export interface FormsEntityBindingFields {
    /** Author''s note. `null` clears it. */
    Description?: string | null;
    /** JSON text of the per-field merge policy. `null` clears it. */
    MergePolicy?: string | null;
    /** Kill switch read at run time (the `FormEntityBinding.Status` CHECK values). Default on create: Active. */
    Status?: ''Active'' | ''Disabled'';
}

/** A new binding for this form. */
export interface FormsNewEntityBinding extends FormsEntityBindingFields {
    /** Absent: this is a create. */
    ID?: never;
    /** Display name. Omitted: derived from the target entity. */
    Name?: string;
    /** The MJ entity name records are written to; the server resolves and stores its id. */
    TargetEntityName: string;
    /** JSON text of the answer-to-field mappings. */
    FieldMappings: string;
    /** JSON text of the identity rule (AlwaysCreate, or MatchThenCreate on named fields). */
    IdentityRule: string;
}

/** A change to the binding the step already runs. */
export interface FormsEntityBindingUpdate extends FormsEntityBindingFields {
    /** The binding to update; must be the one the step runs. */
    ID: string;
    /** New display name. Omitted: unchanged. */
    Name?: string;
    /** Not changeable: a binding writes to one entity for life. */
    TargetEntityName?: never;
    /** New JSON text of the answer-to-field mappings. Omitted: unchanged. */
    FieldMappings?: string;
    /** New JSON text of the identity rule. Omitted: unchanged. */
    IdentityRule?: string;
}

/** The entity binding an EntityBinding step runs (a `MJ_BizApps_Forms: Form Entity Bindings` row). */
export type FormsEntityBindingDraft = FormsNewEntityBinding | FormsEntityBindingUpdate;

export interface FormsSaveAutomationInput {
    /** The form that owns the step. An update to a step of a different form is refused. */
    FormID: string;
    /** The step to create or update. */
    Automation: FormsAutomationDraft;
    /** Required to create an EntityBinding step; refused for Action and Agent steps. Omitted on update: the step keeps its binding. */
    Binding?: FormsEntityBindingDraft;
}
';
  p_InputTypeIsArray_1d85b9d6f52a := FALSE;
  p_OutputTypeName_1d85b9d6f52a := 'FormsSaveAutomationOutput';
  p_OutputTypeDefinition_1d85b9d6f52a := '/**
 * Output for `Forms.SaveAutomation`.
 *
 * NO import statements — definitions are emitted verbatim into remote_operations.ts.
 */
export interface FormsSaveAutomationOutput {
    /** The step written. */
    FormAutomationID: string;
    /** The binding the step runs, or `null` for an Action or Agent step. */
    FormEntityBindingID: string | null;
    /** The step''s DisplayOrder after the save. */
    DisplayOrder: number;
    /** Built-in steps seeded in the same transaction because this was the form''s first configured step. Usually empty. */
    SeededAutomationIDs: string[];
}
';
  p_OutputTypeIsArray_1d85b9d6f52a := FALSE;
  p_ExecutionMode_1d85b9d6f52a := 'Sync';
  p_RequiredScope_1d85b9d6f52a := 'forms:write';
  p_RequiresSystemUser_1d85b9d6f52a := FALSE;
  p_GenerationType_1d85b9d6f52a := 'Manual';
  p_CodeApprovalStatus_1d85b9d6f52a := 'Approved';
  p_Status_1d85b9d6f52a := 'Active';
  p_CodeLocked_1d85b9d6f52a := FALSE;
  IF NOT EXISTS (SELECT 1 FROM "${mjSchema}"."RemoteOperation" WHERE "ID" = p_ID_1d85b9d6f52a) THEN
    IF EXISTS (
      SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
       WHERE n.nspname = '${mjSchema}' AND p.proname = 'spCreateRemoteOperation'
         AND p.pronargs = 1 AND p.proargtypes[0] = 'jsonb'::regtype
    ) THEN
      PERFORM "${mjSchema}"."spCreateRemoteOperation"(p_data := jsonb_build_object(
    'ID', p_ID_1d85b9d6f52a,
    'Name', p_Name_1d85b9d6f52a,
    'OperationKey', p_OperationKey_1d85b9d6f52a,
    'CategoryID', p_CategoryID_1d85b9d6f52a,
    'Description', p_Description_1d85b9d6f52a,
    'InputTypeName', p_InputTypeName_1d85b9d6f52a,
    'InputTypeDefinition', p_InputTypeDefinition_1d85b9d6f52a,
    'InputTypeIsArray', p_InputTypeIsArray_1d85b9d6f52a,
    'OutputTypeName', p_OutputTypeName_1d85b9d6f52a,
    'OutputTypeDefinition', p_OutputTypeDefinition_1d85b9d6f52a,
    'OutputTypeIsArray', p_OutputTypeIsArray_1d85b9d6f52a,
    'ExecutionMode', p_ExecutionMode_1d85b9d6f52a,
    'RequiredScope', p_RequiredScope_1d85b9d6f52a,
    'RequiresSystemUser', p_RequiresSystemUser_1d85b9d6f52a,
    'GenerationType', p_GenerationType_1d85b9d6f52a,
    'Code', p_Code_1d85b9d6f52a,
    'CodeApprovalStatus', p_CodeApprovalStatus_1d85b9d6f52a,
    'CodeApprovedByUserID', p_CodeApprovedByUserID_1d85b9d6f52a,
    'CodeApprovedAt', p_CodeApprovedAt_1d85b9d6f52a,
    'ContractFingerprint', p_ContractFingerprint_1d85b9d6f52a,
    'Status', p_Status_1d85b9d6f52a,
    'CacheTTLSeconds', p_CacheTTLSeconds_1d85b9d6f52a,
    'TimeoutMS', p_TimeoutMS_1d85b9d6f52a,
    'MaxConcurrency', p_MaxConcurrency_1d85b9d6f52a,
    'CodeLocked', p_CodeLocked_1d85b9d6f52a,
    'CodeComments', p_CodeComments_1d85b9d6f52a,
    'Libraries', p_Libraries_1d85b9d6f52a
  ));
    ELSE
      PERFORM "${mjSchema}"."spCreateRemoteOperation"(p_ID := p_ID_1d85b9d6f52a, p_Name := p_Name_1d85b9d6f52a, p_OperationKey := p_OperationKey_1d85b9d6f52a, p_CategoryID := p_CategoryID_1d85b9d6f52a, p_Description := p_Description_1d85b9d6f52a, p_InputTypeName := p_InputTypeName_1d85b9d6f52a, p_InputTypeDefinition := p_InputTypeDefinition_1d85b9d6f52a, p_InputTypeIsArray := p_InputTypeIsArray_1d85b9d6f52a, p_OutputTypeName := p_OutputTypeName_1d85b9d6f52a, p_OutputTypeDefinition := p_OutputTypeDefinition_1d85b9d6f52a, p_OutputTypeIsArray := p_OutputTypeIsArray_1d85b9d6f52a, p_ExecutionMode := p_ExecutionMode_1d85b9d6f52a, p_RequiredScope := p_RequiredScope_1d85b9d6f52a, p_RequiresSystemUser := p_RequiresSystemUser_1d85b9d6f52a, p_GenerationType := p_GenerationType_1d85b9d6f52a, p_Code := p_Code_1d85b9d6f52a, p_Code_Clear := TRUE, p_CodeApprovalStatus := p_CodeApprovalStatus_1d85b9d6f52a, p_CodeApprovedByUserID := p_CodeApprovedByUserID_1d85b9d6f52a, p_CodeApprovedByUserID_Clear := TRUE, p_CodeApprovedAt := p_CodeApprovedAt_1d85b9d6f52a, p_CodeApprovedAt_Clear := TRUE, p_ContractFingerprint := p_ContractFingerprint_1d85b9d6f52a, p_ContractFingerprint_Clear := TRUE, p_Status := p_Status_1d85b9d6f52a, p_CacheTTLSeconds := p_CacheTTLSeconds_1d85b9d6f52a, p_CacheTTLSeconds_Clear := TRUE, p_TimeoutMS := p_TimeoutMS_1d85b9d6f52a, p_TimeoutMS_Clear := TRUE, p_MaxConcurrency := p_MaxConcurrency_1d85b9d6f52a, p_MaxConcurrency_Clear := TRUE, p_CodeLocked := p_CodeLocked_1d85b9d6f52a, p_CodeComments := p_CodeComments_1d85b9d6f52a, p_CodeComments_Clear := TRUE, p_Libraries := p_Libraries_1d85b9d6f52a, p_Libraries_Clear := TRUE);
    END IF;
  ELSE
    IF EXISTS (
      SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
       WHERE n.nspname = '${mjSchema}' AND p.proname = 'spUpdateRemoteOperation'
         AND p.pronargs = 1 AND p.proargtypes[0] = 'jsonb'::regtype
    ) THEN
      PERFORM "${mjSchema}"."spUpdateRemoteOperation"(p_data := jsonb_build_object(
    'ID', p_ID_1d85b9d6f52a,
    'Name', p_Name_1d85b9d6f52a,
    'OperationKey', p_OperationKey_1d85b9d6f52a,
    'CategoryID', p_CategoryID_1d85b9d6f52a,
    'Description', p_Description_1d85b9d6f52a,
    'InputTypeName', p_InputTypeName_1d85b9d6f52a,
    'InputTypeDefinition', p_InputTypeDefinition_1d85b9d6f52a,
    'InputTypeIsArray', p_InputTypeIsArray_1d85b9d6f52a,
    'OutputTypeName', p_OutputTypeName_1d85b9d6f52a,
    'OutputTypeDefinition', p_OutputTypeDefinition_1d85b9d6f52a,
    'OutputTypeIsArray', p_OutputTypeIsArray_1d85b9d6f52a,
    'ExecutionMode', p_ExecutionMode_1d85b9d6f52a,
    'RequiredScope', p_RequiredScope_1d85b9d6f52a,
    'RequiresSystemUser', p_RequiresSystemUser_1d85b9d6f52a,
    'GenerationType', p_GenerationType_1d85b9d6f52a,
    'Code', p_Code_1d85b9d6f52a,
    'CodeApprovalStatus', p_CodeApprovalStatus_1d85b9d6f52a,
    'CodeApprovedByUserID', p_CodeApprovedByUserID_1d85b9d6f52a,
    'CodeApprovedAt', p_CodeApprovedAt_1d85b9d6f52a,
    'ContractFingerprint', p_ContractFingerprint_1d85b9d6f52a,
    'Status', p_Status_1d85b9d6f52a,
    'CacheTTLSeconds', p_CacheTTLSeconds_1d85b9d6f52a,
    'TimeoutMS', p_TimeoutMS_1d85b9d6f52a,
    'MaxConcurrency', p_MaxConcurrency_1d85b9d6f52a,
    'CodeLocked', p_CodeLocked_1d85b9d6f52a,
    'CodeComments', p_CodeComments_1d85b9d6f52a,
    'Libraries', p_Libraries_1d85b9d6f52a
  ));
    ELSE
      PERFORM "${mjSchema}"."spUpdateRemoteOperation"(p_ID := p_ID_1d85b9d6f52a, p_Name := p_Name_1d85b9d6f52a, p_OperationKey := p_OperationKey_1d85b9d6f52a, p_CategoryID := p_CategoryID_1d85b9d6f52a, p_Description := p_Description_1d85b9d6f52a, p_InputTypeName := p_InputTypeName_1d85b9d6f52a, p_InputTypeDefinition := p_InputTypeDefinition_1d85b9d6f52a, p_InputTypeIsArray := p_InputTypeIsArray_1d85b9d6f52a, p_OutputTypeName := p_OutputTypeName_1d85b9d6f52a, p_OutputTypeDefinition := p_OutputTypeDefinition_1d85b9d6f52a, p_OutputTypeIsArray := p_OutputTypeIsArray_1d85b9d6f52a, p_ExecutionMode := p_ExecutionMode_1d85b9d6f52a, p_RequiredScope := p_RequiredScope_1d85b9d6f52a, p_RequiresSystemUser := p_RequiresSystemUser_1d85b9d6f52a, p_GenerationType := p_GenerationType_1d85b9d6f52a, p_Code := p_Code_1d85b9d6f52a, p_Code_Clear := TRUE, p_CodeApprovalStatus := p_CodeApprovalStatus_1d85b9d6f52a, p_CodeApprovedByUserID := p_CodeApprovedByUserID_1d85b9d6f52a, p_CodeApprovedByUserID_Clear := TRUE, p_CodeApprovedAt := p_CodeApprovedAt_1d85b9d6f52a, p_CodeApprovedAt_Clear := TRUE, p_ContractFingerprint := p_ContractFingerprint_1d85b9d6f52a, p_ContractFingerprint_Clear := TRUE, p_Status := p_Status_1d85b9d6f52a, p_CacheTTLSeconds := p_CacheTTLSeconds_1d85b9d6f52a, p_CacheTTLSeconds_Clear := TRUE, p_TimeoutMS := p_TimeoutMS_1d85b9d6f52a, p_TimeoutMS_Clear := TRUE, p_MaxConcurrency := p_MaxConcurrency_1d85b9d6f52a, p_MaxConcurrency_Clear := TRUE, p_CodeLocked := p_CodeLocked_1d85b9d6f52a, p_CodeComments := p_CodeComments_1d85b9d6f52a, p_CodeComments_Clear := TRUE, p_Libraries := p_Libraries_1d85b9d6f52a, p_Libraries_Clear := TRUE);
    END IF;
  END IF;
END $mj$;

-- Save MJ: Remote Operations (core SP call only)
DO $mj$
DECLARE
  p_ID_e034f02d1e30 UUID;
  p_Name_e034f02d1e30 VARCHAR(255);
  p_OperationKey_e034f02d1e30 VARCHAR(255);
  p_CategoryID_e034f02d1e30 UUID;
  p_Description_e034f02d1e30 TEXT;
  p_InputTypeName_e034f02d1e30 VARCHAR(255);
  p_InputTypeDefinition_e034f02d1e30 TEXT;
  p_InputTypeIsArray_e034f02d1e30 BOOLEAN;
  p_OutputTypeName_e034f02d1e30 VARCHAR(255);
  p_OutputTypeDefinition_e034f02d1e30 TEXT;
  p_OutputTypeIsArray_e034f02d1e30 BOOLEAN;
  p_ExecutionMode_e034f02d1e30 VARCHAR(20);
  p_RequiredScope_e034f02d1e30 VARCHAR(255);
  p_RequiresSystemUser_e034f02d1e30 BOOLEAN;
  p_GenerationType_e034f02d1e30 VARCHAR(20);
  p_Code_e034f02d1e30 TEXT;
  p_CodeApprovalStatus_e034f02d1e30 VARCHAR(20);
  p_CodeApprovedByUserID_e034f02d1e30 UUID;
  p_CodeApprovedAt_e034f02d1e30 TIMESTAMPTZ;
  p_ContractFingerprint_e034f02d1e30 VARCHAR(100);
  p_Status_e034f02d1e30 VARCHAR(20);
  p_CacheTTLSeconds_e034f02d1e30 INTEGER;
  p_TimeoutMS_e034f02d1e30 INTEGER;
  p_MaxConcurrency_e034f02d1e30 INTEGER;
  p_CodeLocked_e034f02d1e30 BOOLEAN;
  p_CodeComments_e034f02d1e30 TEXT;
  p_Libraries_e034f02d1e30 TEXT;
BEGIN
  p_ID_e034f02d1e30 := '37752C2C-12BB-45FC-998C-D4123A09EE3C';
  p_Name_e034f02d1e30 := 'Reorder Automations';
  p_OperationKey_e034f02d1e30 := 'Forms.ReorderAutomations';
  p_CategoryID_e034f02d1e30 := (
    SELECT
      "ID"
    FROM
      "${mjSchema}"."RemoteOperationCategory"
    WHERE
      LOWER("Name") = LOWER('Forms')
  );
  p_Description_e034f02d1e30 := 'Rewrite the run order of every on-submit step of a form in one transaction. Sync steps always precede Async ones, so an order that contradicts that is refused.';
  p_InputTypeName_e034f02d1e30 := 'FormsReorderAutomationsInput';
  p_InputTypeDefinition_e034f02d1e30 := '/**
 * Input for `Forms.ReorderAutomations`.
 *
 * The COMPLETE desired order, not a single move: the server rewrites DisplayOrder for every step in
 * one transaction, so there is no half-applied swap to compensate for. Sync steps always run before
 * Async ones whatever DisplayOrder says, so an order placing an Async step ahead of a Sync step is
 * refused rather than saved and silently ignored by the runner.
 *
 * NO import statements — definitions are emitted verbatim into remote_operations.ts.
 */
export interface FormsReorderAutomationsInput {
    /** The form whose steps are reordered. */
    FormID: string;
    /** Every one of the form''s automation ids exactly once, in run order. */
    OrderedAutomationIDs: string[];
}
';
  p_InputTypeIsArray_e034f02d1e30 := FALSE;
  p_OutputTypeName_e034f02d1e30 := 'FormsReorderAutomationsOutput';
  p_OutputTypeDefinition_e034f02d1e30 := '/**
 * Output for `Forms.ReorderAutomations`.
 *
 * NO import statements — definitions are emitted verbatim into remote_operations.ts.
 */

/** One step''s position after the reorder. */
export interface FormsAutomationPosition {
    /** The step. */
    FormAutomationID: string;
    /** Its stored DisplayOrder. */
    DisplayOrder: number;
}

export interface FormsReorderAutomationsOutput {
    /** Every step of the form, in run order. */
    Automations: FormsAutomationPosition[];
}
';
  p_OutputTypeIsArray_e034f02d1e30 := FALSE;
  p_ExecutionMode_e034f02d1e30 := 'Sync';
  p_RequiredScope_e034f02d1e30 := 'forms:write';
  p_RequiresSystemUser_e034f02d1e30 := FALSE;
  p_GenerationType_e034f02d1e30 := 'Manual';
  p_CodeApprovalStatus_e034f02d1e30 := 'Approved';
  p_Status_e034f02d1e30 := 'Active';
  p_CodeLocked_e034f02d1e30 := FALSE;
  IF NOT EXISTS (SELECT 1 FROM "${mjSchema}"."RemoteOperation" WHERE "ID" = p_ID_e034f02d1e30) THEN
    IF EXISTS (
      SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
       WHERE n.nspname = '${mjSchema}' AND p.proname = 'spCreateRemoteOperation'
         AND p.pronargs = 1 AND p.proargtypes[0] = 'jsonb'::regtype
    ) THEN
      PERFORM "${mjSchema}"."spCreateRemoteOperation"(p_data := jsonb_build_object(
    'ID', p_ID_e034f02d1e30,
    'Name', p_Name_e034f02d1e30,
    'OperationKey', p_OperationKey_e034f02d1e30,
    'CategoryID', p_CategoryID_e034f02d1e30,
    'Description', p_Description_e034f02d1e30,
    'InputTypeName', p_InputTypeName_e034f02d1e30,
    'InputTypeDefinition', p_InputTypeDefinition_e034f02d1e30,
    'InputTypeIsArray', p_InputTypeIsArray_e034f02d1e30,
    'OutputTypeName', p_OutputTypeName_e034f02d1e30,
    'OutputTypeDefinition', p_OutputTypeDefinition_e034f02d1e30,
    'OutputTypeIsArray', p_OutputTypeIsArray_e034f02d1e30,
    'ExecutionMode', p_ExecutionMode_e034f02d1e30,
    'RequiredScope', p_RequiredScope_e034f02d1e30,
    'RequiresSystemUser', p_RequiresSystemUser_e034f02d1e30,
    'GenerationType', p_GenerationType_e034f02d1e30,
    'Code', p_Code_e034f02d1e30,
    'CodeApprovalStatus', p_CodeApprovalStatus_e034f02d1e30,
    'CodeApprovedByUserID', p_CodeApprovedByUserID_e034f02d1e30,
    'CodeApprovedAt', p_CodeApprovedAt_e034f02d1e30,
    'ContractFingerprint', p_ContractFingerprint_e034f02d1e30,
    'Status', p_Status_e034f02d1e30,
    'CacheTTLSeconds', p_CacheTTLSeconds_e034f02d1e30,
    'TimeoutMS', p_TimeoutMS_e034f02d1e30,
    'MaxConcurrency', p_MaxConcurrency_e034f02d1e30,
    'CodeLocked', p_CodeLocked_e034f02d1e30,
    'CodeComments', p_CodeComments_e034f02d1e30,
    'Libraries', p_Libraries_e034f02d1e30
  ));
    ELSE
      PERFORM "${mjSchema}"."spCreateRemoteOperation"(p_ID := p_ID_e034f02d1e30, p_Name := p_Name_e034f02d1e30, p_OperationKey := p_OperationKey_e034f02d1e30, p_CategoryID := p_CategoryID_e034f02d1e30, p_Description := p_Description_e034f02d1e30, p_InputTypeName := p_InputTypeName_e034f02d1e30, p_InputTypeDefinition := p_InputTypeDefinition_e034f02d1e30, p_InputTypeIsArray := p_InputTypeIsArray_e034f02d1e30, p_OutputTypeName := p_OutputTypeName_e034f02d1e30, p_OutputTypeDefinition := p_OutputTypeDefinition_e034f02d1e30, p_OutputTypeIsArray := p_OutputTypeIsArray_e034f02d1e30, p_ExecutionMode := p_ExecutionMode_e034f02d1e30, p_RequiredScope := p_RequiredScope_e034f02d1e30, p_RequiresSystemUser := p_RequiresSystemUser_e034f02d1e30, p_GenerationType := p_GenerationType_e034f02d1e30, p_Code := p_Code_e034f02d1e30, p_Code_Clear := TRUE, p_CodeApprovalStatus := p_CodeApprovalStatus_e034f02d1e30, p_CodeApprovedByUserID := p_CodeApprovedByUserID_e034f02d1e30, p_CodeApprovedByUserID_Clear := TRUE, p_CodeApprovedAt := p_CodeApprovedAt_e034f02d1e30, p_CodeApprovedAt_Clear := TRUE, p_ContractFingerprint := p_ContractFingerprint_e034f02d1e30, p_ContractFingerprint_Clear := TRUE, p_Status := p_Status_e034f02d1e30, p_CacheTTLSeconds := p_CacheTTLSeconds_e034f02d1e30, p_CacheTTLSeconds_Clear := TRUE, p_TimeoutMS := p_TimeoutMS_e034f02d1e30, p_TimeoutMS_Clear := TRUE, p_MaxConcurrency := p_MaxConcurrency_e034f02d1e30, p_MaxConcurrency_Clear := TRUE, p_CodeLocked := p_CodeLocked_e034f02d1e30, p_CodeComments := p_CodeComments_e034f02d1e30, p_CodeComments_Clear := TRUE, p_Libraries := p_Libraries_e034f02d1e30, p_Libraries_Clear := TRUE);
    END IF;
  ELSE
    IF EXISTS (
      SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
       WHERE n.nspname = '${mjSchema}' AND p.proname = 'spUpdateRemoteOperation'
         AND p.pronargs = 1 AND p.proargtypes[0] = 'jsonb'::regtype
    ) THEN
      PERFORM "${mjSchema}"."spUpdateRemoteOperation"(p_data := jsonb_build_object(
    'ID', p_ID_e034f02d1e30,
    'Name', p_Name_e034f02d1e30,
    'OperationKey', p_OperationKey_e034f02d1e30,
    'CategoryID', p_CategoryID_e034f02d1e30,
    'Description', p_Description_e034f02d1e30,
    'InputTypeName', p_InputTypeName_e034f02d1e30,
    'InputTypeDefinition', p_InputTypeDefinition_e034f02d1e30,
    'InputTypeIsArray', p_InputTypeIsArray_e034f02d1e30,
    'OutputTypeName', p_OutputTypeName_e034f02d1e30,
    'OutputTypeDefinition', p_OutputTypeDefinition_e034f02d1e30,
    'OutputTypeIsArray', p_OutputTypeIsArray_e034f02d1e30,
    'ExecutionMode', p_ExecutionMode_e034f02d1e30,
    'RequiredScope', p_RequiredScope_e034f02d1e30,
    'RequiresSystemUser', p_RequiresSystemUser_e034f02d1e30,
    'GenerationType', p_GenerationType_e034f02d1e30,
    'Code', p_Code_e034f02d1e30,
    'CodeApprovalStatus', p_CodeApprovalStatus_e034f02d1e30,
    'CodeApprovedByUserID', p_CodeApprovedByUserID_e034f02d1e30,
    'CodeApprovedAt', p_CodeApprovedAt_e034f02d1e30,
    'ContractFingerprint', p_ContractFingerprint_e034f02d1e30,
    'Status', p_Status_e034f02d1e30,
    'CacheTTLSeconds', p_CacheTTLSeconds_e034f02d1e30,
    'TimeoutMS', p_TimeoutMS_e034f02d1e30,
    'MaxConcurrency', p_MaxConcurrency_e034f02d1e30,
    'CodeLocked', p_CodeLocked_e034f02d1e30,
    'CodeComments', p_CodeComments_e034f02d1e30,
    'Libraries', p_Libraries_e034f02d1e30
  ));
    ELSE
      PERFORM "${mjSchema}"."spUpdateRemoteOperation"(p_ID := p_ID_e034f02d1e30, p_Name := p_Name_e034f02d1e30, p_OperationKey := p_OperationKey_e034f02d1e30, p_CategoryID := p_CategoryID_e034f02d1e30, p_Description := p_Description_e034f02d1e30, p_InputTypeName := p_InputTypeName_e034f02d1e30, p_InputTypeDefinition := p_InputTypeDefinition_e034f02d1e30, p_InputTypeIsArray := p_InputTypeIsArray_e034f02d1e30, p_OutputTypeName := p_OutputTypeName_e034f02d1e30, p_OutputTypeDefinition := p_OutputTypeDefinition_e034f02d1e30, p_OutputTypeIsArray := p_OutputTypeIsArray_e034f02d1e30, p_ExecutionMode := p_ExecutionMode_e034f02d1e30, p_RequiredScope := p_RequiredScope_e034f02d1e30, p_RequiresSystemUser := p_RequiresSystemUser_e034f02d1e30, p_GenerationType := p_GenerationType_e034f02d1e30, p_Code := p_Code_e034f02d1e30, p_Code_Clear := TRUE, p_CodeApprovalStatus := p_CodeApprovalStatus_e034f02d1e30, p_CodeApprovedByUserID := p_CodeApprovedByUserID_e034f02d1e30, p_CodeApprovedByUserID_Clear := TRUE, p_CodeApprovedAt := p_CodeApprovedAt_e034f02d1e30, p_CodeApprovedAt_Clear := TRUE, p_ContractFingerprint := p_ContractFingerprint_e034f02d1e30, p_ContractFingerprint_Clear := TRUE, p_Status := p_Status_e034f02d1e30, p_CacheTTLSeconds := p_CacheTTLSeconds_e034f02d1e30, p_CacheTTLSeconds_Clear := TRUE, p_TimeoutMS := p_TimeoutMS_e034f02d1e30, p_TimeoutMS_Clear := TRUE, p_MaxConcurrency := p_MaxConcurrency_e034f02d1e30, p_MaxConcurrency_Clear := TRUE, p_CodeLocked := p_CodeLocked_e034f02d1e30, p_CodeComments := p_CodeComments_e034f02d1e30, p_CodeComments_Clear := TRUE, p_Libraries := p_Libraries_e034f02d1e30, p_Libraries_Clear := TRUE);
    END IF;
  END IF;
END $mj$;

-- Save MJ: Remote Operations (core SP call only)
DO $mj$
DECLARE
  p_ID_7a5d91e58541 UUID;
  p_Name_7a5d91e58541 VARCHAR(255);
  p_OperationKey_7a5d91e58541 VARCHAR(255);
  p_CategoryID_7a5d91e58541 UUID;
  p_Description_7a5d91e58541 TEXT;
  p_InputTypeName_7a5d91e58541 VARCHAR(255);
  p_InputTypeDefinition_7a5d91e58541 TEXT;
  p_InputTypeIsArray_7a5d91e58541 BOOLEAN;
  p_OutputTypeName_7a5d91e58541 VARCHAR(255);
  p_OutputTypeDefinition_7a5d91e58541 TEXT;
  p_OutputTypeIsArray_7a5d91e58541 BOOLEAN;
  p_ExecutionMode_7a5d91e58541 VARCHAR(20);
  p_RequiredScope_7a5d91e58541 VARCHAR(255);
  p_RequiresSystemUser_7a5d91e58541 BOOLEAN;
  p_GenerationType_7a5d91e58541 VARCHAR(20);
  p_Code_7a5d91e58541 TEXT;
  p_CodeApprovalStatus_7a5d91e58541 VARCHAR(20);
  p_CodeApprovedByUserID_7a5d91e58541 UUID;
  p_CodeApprovedAt_7a5d91e58541 TIMESTAMPTZ;
  p_ContractFingerprint_7a5d91e58541 VARCHAR(100);
  p_Status_7a5d91e58541 VARCHAR(20);
  p_CacheTTLSeconds_7a5d91e58541 INTEGER;
  p_TimeoutMS_7a5d91e58541 INTEGER;
  p_MaxConcurrency_7a5d91e58541 INTEGER;
  p_CodeLocked_7a5d91e58541 BOOLEAN;
  p_CodeComments_7a5d91e58541 TEXT;
  p_Libraries_7a5d91e58541 TEXT;
BEGIN
  p_ID_7a5d91e58541 := 'B662E9A2-F200-46E1-9788-235C3D429FC4';
  p_Name_7a5d91e58541 := 'Remove Automation';
  p_OperationKey_7a5d91e58541 := 'Forms.RemoveAutomation';
  p_CategoryID_7a5d91e58541 := (
    SELECT
      "ID"
    FROM
      "${mjSchema}"."RemoteOperationCategory"
    WHERE
      LOWER("Name") = LOWER('Forms')
  );
  p_Description_7a5d91e58541 := 'Remove one on-submit step. The binding it ran is kept, and the form stays marked as owning its automation list so removing the last step cannot restore the legacy built-ins.';
  p_InputTypeName_7a5d91e58541 := 'FormsRemoveAutomationInput';
  p_InputTypeDefinition_7a5d91e58541 := '/**
 * Input for `Forms.RemoveAutomation`.
 *
 * Removing a step never deletes the binding it ran: a binding''s ledger of written records outlives
 * the step. The form is marked as owning its automation list in the same transaction, so removing
 * the last step cannot bring the legacy built-ins back.
 *
 * NO import statements — definitions are emitted verbatim into remote_operations.ts.
 */
export interface FormsRemoveAutomationInput {
    /** The step to remove. */
    FormAutomationID: string;
}
';
  p_InputTypeIsArray_7a5d91e58541 := FALSE;
  p_OutputTypeName_7a5d91e58541 := 'FormsRemoveAutomationOutput';
  p_OutputTypeDefinition_7a5d91e58541 := '/**
 * Output for `Forms.RemoveAutomation`.
 *
 * NO import statements — definitions are emitted verbatim into remote_operations.ts.
 */
export interface FormsRemoveAutomationOutput {
    /** The step removed. */
    FormAutomationID: string;
    /** The form it belonged to. */
    FormID: string;
    /** The binding the step ran, left in place; `null` when it ran an Action or Agent. */
    RetainedBindingID: string | null;
    /**
     * Built-in steps seeded in the same transaction, because the removal is what turned the form''s
     * own steps on (a form still on Legacy dispatch). Usually empty.
     */
    SeededAutomationIDs: string[];
}
';
  p_OutputTypeIsArray_7a5d91e58541 := FALSE;
  p_ExecutionMode_7a5d91e58541 := 'Sync';
  p_RequiredScope_7a5d91e58541 := 'forms:write';
  p_RequiresSystemUser_7a5d91e58541 := FALSE;
  p_GenerationType_7a5d91e58541 := 'Manual';
  p_CodeApprovalStatus_7a5d91e58541 := 'Approved';
  p_Status_7a5d91e58541 := 'Active';
  p_CodeLocked_7a5d91e58541 := FALSE;
  IF NOT EXISTS (SELECT 1 FROM "${mjSchema}"."RemoteOperation" WHERE "ID" = p_ID_7a5d91e58541) THEN
    IF EXISTS (
      SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
       WHERE n.nspname = '${mjSchema}' AND p.proname = 'spCreateRemoteOperation'
         AND p.pronargs = 1 AND p.proargtypes[0] = 'jsonb'::regtype
    ) THEN
      PERFORM "${mjSchema}"."spCreateRemoteOperation"(p_data := jsonb_build_object(
    'ID', p_ID_7a5d91e58541,
    'Name', p_Name_7a5d91e58541,
    'OperationKey', p_OperationKey_7a5d91e58541,
    'CategoryID', p_CategoryID_7a5d91e58541,
    'Description', p_Description_7a5d91e58541,
    'InputTypeName', p_InputTypeName_7a5d91e58541,
    'InputTypeDefinition', p_InputTypeDefinition_7a5d91e58541,
    'InputTypeIsArray', p_InputTypeIsArray_7a5d91e58541,
    'OutputTypeName', p_OutputTypeName_7a5d91e58541,
    'OutputTypeDefinition', p_OutputTypeDefinition_7a5d91e58541,
    'OutputTypeIsArray', p_OutputTypeIsArray_7a5d91e58541,
    'ExecutionMode', p_ExecutionMode_7a5d91e58541,
    'RequiredScope', p_RequiredScope_7a5d91e58541,
    'RequiresSystemUser', p_RequiresSystemUser_7a5d91e58541,
    'GenerationType', p_GenerationType_7a5d91e58541,
    'Code', p_Code_7a5d91e58541,
    'CodeApprovalStatus', p_CodeApprovalStatus_7a5d91e58541,
    'CodeApprovedByUserID', p_CodeApprovedByUserID_7a5d91e58541,
    'CodeApprovedAt', p_CodeApprovedAt_7a5d91e58541,
    'ContractFingerprint', p_ContractFingerprint_7a5d91e58541,
    'Status', p_Status_7a5d91e58541,
    'CacheTTLSeconds', p_CacheTTLSeconds_7a5d91e58541,
    'TimeoutMS', p_TimeoutMS_7a5d91e58541,
    'MaxConcurrency', p_MaxConcurrency_7a5d91e58541,
    'CodeLocked', p_CodeLocked_7a5d91e58541,
    'CodeComments', p_CodeComments_7a5d91e58541,
    'Libraries', p_Libraries_7a5d91e58541
  ));
    ELSE
      PERFORM "${mjSchema}"."spCreateRemoteOperation"(p_ID := p_ID_7a5d91e58541, p_Name := p_Name_7a5d91e58541, p_OperationKey := p_OperationKey_7a5d91e58541, p_CategoryID := p_CategoryID_7a5d91e58541, p_Description := p_Description_7a5d91e58541, p_InputTypeName := p_InputTypeName_7a5d91e58541, p_InputTypeDefinition := p_InputTypeDefinition_7a5d91e58541, p_InputTypeIsArray := p_InputTypeIsArray_7a5d91e58541, p_OutputTypeName := p_OutputTypeName_7a5d91e58541, p_OutputTypeDefinition := p_OutputTypeDefinition_7a5d91e58541, p_OutputTypeIsArray := p_OutputTypeIsArray_7a5d91e58541, p_ExecutionMode := p_ExecutionMode_7a5d91e58541, p_RequiredScope := p_RequiredScope_7a5d91e58541, p_RequiresSystemUser := p_RequiresSystemUser_7a5d91e58541, p_GenerationType := p_GenerationType_7a5d91e58541, p_Code := p_Code_7a5d91e58541, p_Code_Clear := TRUE, p_CodeApprovalStatus := p_CodeApprovalStatus_7a5d91e58541, p_CodeApprovedByUserID := p_CodeApprovedByUserID_7a5d91e58541, p_CodeApprovedByUserID_Clear := TRUE, p_CodeApprovedAt := p_CodeApprovedAt_7a5d91e58541, p_CodeApprovedAt_Clear := TRUE, p_ContractFingerprint := p_ContractFingerprint_7a5d91e58541, p_ContractFingerprint_Clear := TRUE, p_Status := p_Status_7a5d91e58541, p_CacheTTLSeconds := p_CacheTTLSeconds_7a5d91e58541, p_CacheTTLSeconds_Clear := TRUE, p_TimeoutMS := p_TimeoutMS_7a5d91e58541, p_TimeoutMS_Clear := TRUE, p_MaxConcurrency := p_MaxConcurrency_7a5d91e58541, p_MaxConcurrency_Clear := TRUE, p_CodeLocked := p_CodeLocked_7a5d91e58541, p_CodeComments := p_CodeComments_7a5d91e58541, p_CodeComments_Clear := TRUE, p_Libraries := p_Libraries_7a5d91e58541, p_Libraries_Clear := TRUE);
    END IF;
  ELSE
    IF EXISTS (
      SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
       WHERE n.nspname = '${mjSchema}' AND p.proname = 'spUpdateRemoteOperation'
         AND p.pronargs = 1 AND p.proargtypes[0] = 'jsonb'::regtype
    ) THEN
      PERFORM "${mjSchema}"."spUpdateRemoteOperation"(p_data := jsonb_build_object(
    'ID', p_ID_7a5d91e58541,
    'Name', p_Name_7a5d91e58541,
    'OperationKey', p_OperationKey_7a5d91e58541,
    'CategoryID', p_CategoryID_7a5d91e58541,
    'Description', p_Description_7a5d91e58541,
    'InputTypeName', p_InputTypeName_7a5d91e58541,
    'InputTypeDefinition', p_InputTypeDefinition_7a5d91e58541,
    'InputTypeIsArray', p_InputTypeIsArray_7a5d91e58541,
    'OutputTypeName', p_OutputTypeName_7a5d91e58541,
    'OutputTypeDefinition', p_OutputTypeDefinition_7a5d91e58541,
    'OutputTypeIsArray', p_OutputTypeIsArray_7a5d91e58541,
    'ExecutionMode', p_ExecutionMode_7a5d91e58541,
    'RequiredScope', p_RequiredScope_7a5d91e58541,
    'RequiresSystemUser', p_RequiresSystemUser_7a5d91e58541,
    'GenerationType', p_GenerationType_7a5d91e58541,
    'Code', p_Code_7a5d91e58541,
    'CodeApprovalStatus', p_CodeApprovalStatus_7a5d91e58541,
    'CodeApprovedByUserID', p_CodeApprovedByUserID_7a5d91e58541,
    'CodeApprovedAt', p_CodeApprovedAt_7a5d91e58541,
    'ContractFingerprint', p_ContractFingerprint_7a5d91e58541,
    'Status', p_Status_7a5d91e58541,
    'CacheTTLSeconds', p_CacheTTLSeconds_7a5d91e58541,
    'TimeoutMS', p_TimeoutMS_7a5d91e58541,
    'MaxConcurrency', p_MaxConcurrency_7a5d91e58541,
    'CodeLocked', p_CodeLocked_7a5d91e58541,
    'CodeComments', p_CodeComments_7a5d91e58541,
    'Libraries', p_Libraries_7a5d91e58541
  ));
    ELSE
      PERFORM "${mjSchema}"."spUpdateRemoteOperation"(p_ID := p_ID_7a5d91e58541, p_Name := p_Name_7a5d91e58541, p_OperationKey := p_OperationKey_7a5d91e58541, p_CategoryID := p_CategoryID_7a5d91e58541, p_Description := p_Description_7a5d91e58541, p_InputTypeName := p_InputTypeName_7a5d91e58541, p_InputTypeDefinition := p_InputTypeDefinition_7a5d91e58541, p_InputTypeIsArray := p_InputTypeIsArray_7a5d91e58541, p_OutputTypeName := p_OutputTypeName_7a5d91e58541, p_OutputTypeDefinition := p_OutputTypeDefinition_7a5d91e58541, p_OutputTypeIsArray := p_OutputTypeIsArray_7a5d91e58541, p_ExecutionMode := p_ExecutionMode_7a5d91e58541, p_RequiredScope := p_RequiredScope_7a5d91e58541, p_RequiresSystemUser := p_RequiresSystemUser_7a5d91e58541, p_GenerationType := p_GenerationType_7a5d91e58541, p_Code := p_Code_7a5d91e58541, p_Code_Clear := TRUE, p_CodeApprovalStatus := p_CodeApprovalStatus_7a5d91e58541, p_CodeApprovedByUserID := p_CodeApprovedByUserID_7a5d91e58541, p_CodeApprovedByUserID_Clear := TRUE, p_CodeApprovedAt := p_CodeApprovedAt_7a5d91e58541, p_CodeApprovedAt_Clear := TRUE, p_ContractFingerprint := p_ContractFingerprint_7a5d91e58541, p_ContractFingerprint_Clear := TRUE, p_Status := p_Status_7a5d91e58541, p_CacheTTLSeconds := p_CacheTTLSeconds_7a5d91e58541, p_CacheTTLSeconds_Clear := TRUE, p_TimeoutMS := p_TimeoutMS_7a5d91e58541, p_TimeoutMS_Clear := TRUE, p_MaxConcurrency := p_MaxConcurrency_7a5d91e58541, p_MaxConcurrency_Clear := TRUE, p_CodeLocked := p_CodeLocked_7a5d91e58541, p_CodeComments := p_CodeComments_7a5d91e58541, p_CodeComments_Clear := TRUE, p_Libraries := p_Libraries_7a5d91e58541, p_Libraries_Clear := TRUE);
    END IF;
  END IF;
END $mj$;

-- Save MJ: Remote Operations (core SP call only)
DO $mj$
DECLARE
  p_ID_9e2ec47969cd UUID;
  p_Name_9e2ec47969cd VARCHAR(255);
  p_OperationKey_9e2ec47969cd VARCHAR(255);
  p_CategoryID_9e2ec47969cd UUID;
  p_Description_9e2ec47969cd TEXT;
  p_InputTypeName_9e2ec47969cd VARCHAR(255);
  p_InputTypeDefinition_9e2ec47969cd TEXT;
  p_InputTypeIsArray_9e2ec47969cd BOOLEAN;
  p_OutputTypeName_9e2ec47969cd VARCHAR(255);
  p_OutputTypeDefinition_9e2ec47969cd TEXT;
  p_OutputTypeIsArray_9e2ec47969cd BOOLEAN;
  p_ExecutionMode_9e2ec47969cd VARCHAR(20);
  p_RequiredScope_9e2ec47969cd VARCHAR(255);
  p_RequiresSystemUser_9e2ec47969cd BOOLEAN;
  p_GenerationType_9e2ec47969cd VARCHAR(20);
  p_Code_9e2ec47969cd TEXT;
  p_CodeApprovalStatus_9e2ec47969cd VARCHAR(20);
  p_CodeApprovedByUserID_9e2ec47969cd UUID;
  p_CodeApprovedAt_9e2ec47969cd TIMESTAMPTZ;
  p_ContractFingerprint_9e2ec47969cd VARCHAR(100);
  p_Status_9e2ec47969cd VARCHAR(20);
  p_CacheTTLSeconds_9e2ec47969cd INTEGER;
  p_TimeoutMS_9e2ec47969cd INTEGER;
  p_MaxConcurrency_9e2ec47969cd INTEGER;
  p_CodeLocked_9e2ec47969cd BOOLEAN;
  p_CodeComments_9e2ec47969cd TEXT;
  p_Libraries_9e2ec47969cd TEXT;
BEGIN
  p_ID_9e2ec47969cd := '64C43464-03CB-471F-8207-E8246BA103BA';
  p_Name_9e2ec47969cd := 'Get Response Summary';
  p_OperationKey_9e2ec47969cd := 'Forms.GetResponseSummary';
  p_CategoryID_9e2ec47969cd := (
    SELECT
      "ID"
    FROM
      "${mjSchema}"."RemoteOperationCategory"
    WHERE
      LOWER("Name") = LOWER('Forms')
  );
  p_Description_9e2ec47969cd := 'Every section of the reporting dashboard for a form (headline counts and typical duration, who responded, per-question charts, written-answer insights, the page funnel), computed server-side from every answer. Returns counts, rates and groupings, never an email, phone, name or written answer (numeric min/max and grouping labels such as countries, organisations and email domains do come from answers; see the output type). Read-only.';
  p_InputTypeName_9e2ec47969cd := 'FormsGetResponseSummaryInput';
  p_InputTypeDefinition_9e2ec47969cd := '/**
 * Input for `Forms.GetResponseSummary`.
 *
 * Responses are scoped by FORM, across every version, unless a version is named: each response pins
 * the version that was live when it was submitted, so filtering to the latest version alone hides
 * every response an earlier one collected. Question and page labels come from the named version, or
 * from the form''s Published version when none is named.
 *
 * NO import statements — definitions are emitted verbatim into remote_operations.ts.
 */
export interface FormsGetResponseSummaryInput {
    /** The form to report on. */
    FormID: string;
    /** Narrow to the responses of one version, and label from it. Omitted or `null`: every version. */
    FormVersionID?: string | null;
}
';
  p_InputTypeIsArray_9e2ec47969cd := FALSE;
  p_OutputTypeName_9e2ec47969cd := 'FormsGetResponseSummaryOutput';
  p_OutputTypeDefinition_9e2ec47969cd := '/**
 * Output for `Forms.GetResponseSummary`: every section of the reporting dashboard
 * (`FormReportData` in forms-ng: summary, profile, breakdowns, open text, funnel), computed on the
 * server instead of in the browser over every answer row.
 *
 * AGGREGATES, NOT ANSWERS. The server reads every value and returns counts, rates, medians and
 * groupings. What it does NOT return: an email address, phone number, street address, name, written
 * answer, rendered Matrix answer, or a choice value outside the question''s options (counted in one
 * "Other (not an option)" bucket instead, since such a value can be anything a client sent).
 *
 * What it DOES return that comes from answers, stated exactly so nobody reads more into "aggregate":
 *  - a Number/Rating/NPS question''s `Min` and `Max`, which are stored values verbatim;
 *  - grouping labels taken verbatim from answers: countries and organisation names (as typed) and
 *    email DOMAINS (local parts never read), each folded to the top six plus "Other (n more)";
 *    month and time-of-day buckets of Date and Time answers; LongText theme terms used in at least
 *    two answers;
 *  - any of those groupings at a count of 1 — a single respondent''s country, organisation, personal
 *    email domain or birth month can appear as its own bucket. No minimum-count threshold applies.
 * That is acceptable because every caller of this operation is authorized to read each answer in
 * full through `Forms.ListResponses` and `Forms.GetResponseDetail` (the same reading rule, enforced
 * by row filters there; the summary refuses a caller whose reads of responses are row-filtered). The
 * summary limits what a dashboard puts on screen; it is not an anonymisation boundary.
 *
 * Population rules (applied in forms-core-entities-server''s `reporting/` module and the Forms
 * reporting queries; the browser dashboard computed them until #303): the headline, the breakdowns, the
 * profile and the open-text section describe COMPLETE responses; the funnel counts every response,
 * because drop-off is a fact about the people who abandoned. Instants are ISO-8601 strings.
 *
 * NO import statements — definitions are emitted verbatim into remote_operations.ts.
 */

/** Headline figures. */
export interface FormsResponseSummaryStats {
    /** Complete responses: the headline count. A Partial row is an in-progress autosave, not a response. */
    TotalResponses: number;
    /** Responses with Status Complete (equal to TotalResponses; kept so the two meanings stay distinct). */
    CompleteResponses: number;
    /** Responses with Status Partial. */
    PartialResponses: number;
    /** Responses with Status Disqualified (ended by a knockout). */
    DisqualifiedResponses: number;
    /** Complete divided by every started response (Complete + Partial + Disqualified), 0..1; 0 when none. */
    CompletionRate: number;
    /** MEDIAN seconds from StartedAt to SubmittedAt over Complete responses whose gap is 0..24 h; `null` when none qualify. */
    TypicalCompletionSeconds: number | null;
    /** Latest SubmittedAt over Complete responses; `null` when none. */
    LastSubmittedAt: string | null;
}

/** One bucket of a distribution. */
export interface FormsAnswerBucket {
    /** Display label: an option label, "Other (not an option)", Yes/No, a period, a domain, or "Other (n more)". */
    Label: string;
    /** Answers (or, for profile groupings, addresses or responses) in this bucket. */
    Count: number;
    /** Count divided by the distribution''s total, 0..1. */
    Fraction: number;
}

/** Counts of NPS segments. */
export interface FormsNPSSegments {
    /** Ratings 0..6. */
    Detractors: number;
    /** Ratings 7..8. */
    Passives: number;
    /** Ratings 9..10. */
    Promoters: number;
}

/** Aggregates for numeric questions (Number, Rating, NPS, OpinionScale). */
export interface FormsNumericAggregate {
    /** Answers carrying a number. */
    Answered: number;
    /** Smallest answer; `null` when none. */
    Min: number | null;
    /** Largest answer; `null` when none. */
    Max: number | null;
    /** Mean answer; `null` when none. */
    Average: number | null;
    /** NPS score -100..100 over ratings within 0..10 only; `null` unless an NPS question with such ratings. */
    NPSScore: number | null;
    /** Segment counts behind NPSScore; `null` unless NPSScore is set. */
    NPSSegments: FormsNPSSegments | null;
}

/** One (row, column) cell of a Matrix question: how many answers chose that column for that row. */
export interface FormsMatrixCell {
    /** The row option''s label. */
    RowLabel: string;
    /** The column option''s label. */
    ColumnLabel: string;
    /** Answers that chose this column for this row. */
    Count: number;
}

/** One CHARTED question''s breakdown (roles choice, scale, sentiment, consent, temporal, composite). */
export interface FormsQuestionBreakdown {
    /** The question. */
    QuestionID: string;
    /** Its prompt, from the labelling version. */
    Prompt: string;
    /** Its type: a `FormQuestionType` key from the contracts (validate with `isFormQuestionType`). */
    QuestionType: string;
    /** Which card renders it (the dashboard''s insight role; identity, open text and attachment questions are reported elsewhere). */
    Role: ''choice'' | ''scale'' | ''sentiment'' | ''consent'' | ''temporal'' | ''composite'';
    /** Complete responses that stored a value for it: a blank row, a choice answer that selected nothing, or a Matrix answer with no cell chosen does not count. */
    AnsweredCount: number;
    /** choice: every option (plus "Other (not an option)" when an answer held a value outside them), most chosen first. sentiment and consent: Yes then No. temporal: periods in order, never re-sorted. Otherwise empty. */
    Buckets: FormsAnswerBucket[];
    /** scale only; `null` otherwise. */
    Numeric: FormsNumericAggregate | null;
    /** composite (Matrix) only: every row x column cell with a count, in option order; empty otherwise. */
    MatrixCells: FormsMatrixCell[];
}

/** One counted fact about the respondent population, formatted as the profile panel shows it. */
export interface FormsProfileMetric {
    /** What is counted, for example "Contactable". */
    Label: string;
    /** The figure, already formatted, for example "31" or "61%". */
    Value: string;
    /** The reading under it, for example "of 40 responses gave an email"; empty when the value says it all. */
    Detail: string;
    /** 0..1 when the metric is a share, for the inline meter; `null` otherwise. */
    Fraction: number | null;
}

/** A named grouping of the population, folded to the top six plus "Other". */
export interface FormsProfileDistribution {
    /** For example "Email domains", "Countries", "Organisations". */
    Title: string;
    /** What the grouping means and its caveat. */
    Caption: string;
    /** Biggest first. */
    Buckets: FormsAnswerBucket[];
}

/** The "Who responded" section: identity and attachment questions, counted and never quoted. */
export interface FormsRespondentProfile {
    /** True when the form asks nothing that profiles a respondent; the section is then omitted. */
    IsEmpty: boolean;
    /** Contactable, distinct people, work addresses, phone/website/address/drawing/file coverage. */
    Metrics: FormsProfileMetric[];
    /** Email domains (local parts never read), countries, organisations. */
    Distributions: FormsProfileDistribution[];
}

/** One recurring term across a LongText question''s answers. */
export interface FormsTextTheme {
    /** The term, lowercased. */
    Term: string;
    /** Answers containing it (at least 2), not occurrences. */
    Answers: number;
    /** Answers divided by the question''s Answered, 0..1. */
    Fraction: number;
}

/** What can be said about one written question (ShortText, LongText) without quoting it. */
export interface FormsOpenTextInsight {
    /** The question. */
    QuestionID: string;
    /** Its prompt. */
    Prompt: string;
    /** Its type: a `FormQuestionType` key; the client maps it to its display label. */
    QuestionType: string;
    /** Complete responses that wrote something, de-duplicated by response. */
    Answered: number;
    /** Complete responses that did not, clamped at 0. */
    Skipped: number;
    /** Answered divided by Complete responses, 0..1; `null` when there are none. */
    ResponseRate: number | null;
    /** Median characters across non-empty answers, rounded; `null` when nothing was written. */
    MedianLength: number | null;
    /** Up to 8 recurring terms, most common first. Always empty when ThemesApply is false. */
    Themes: FormsTextTheme[];
    /** Whether themes are mined for this type at all (LongText only, so names typed into a ShortText never become themes). */
    ThemesApply: boolean;
}

/** One step of the page completion funnel. */
export interface FormsFunnelStep {
    /** The page. */
    PageID: string;
    /** Its title, or a positional fallback ("Page 2") when it has none. */
    Title: string;
    /** Its DisplayOrder in the labelling version. */
    DisplayOrder: number;
    /** Responses (any status) that answered at least one question on the page. */
    Reached: number;
    /** Reached divided by the first step''s Reached, 0..1. */
    Retention: number;
    /** Drop relative to the previous step, 0..1. */
    DropOff: number;
}

export interface FormsGetResponseSummaryOutput {
    /** The form reported on. */
    FormID: string;
    /** The version the labels came from; `null` when the form has never been published. */
    LabelVersionID: string | null;
    /** Headline figures. */
    Summary: FormsResponseSummaryStats;
    /** Who responded. */
    Profile: FormsRespondentProfile;
    /** One entry per charted question of the labelling version, in page then question order. */
    Questions: FormsQuestionBreakdown[];
    /** One entry per ShortText or LongText question, in page then question order. */
    OpenText: FormsOpenTextInsight[];
    /** One step per page that asks at least one answerable question, in DisplayOrder. */
    Funnel: FormsFunnelStep[];
    /**
     * True when the form holds more identity, written-answer and Matrix answers than one summary
     * reads (a fixed server ceiling). Profile, OpenText and the Matrix cells then describe only the
     * answers read, and the dashboard must say so; every other section is exact either way.
     */
    InsightAnswersCapped: boolean;
}
';
  p_OutputTypeIsArray_9e2ec47969cd := FALSE;
  p_ExecutionMode_9e2ec47969cd := 'Sync';
  p_RequiredScope_9e2ec47969cd := 'forms:read';
  p_RequiresSystemUser_9e2ec47969cd := FALSE;
  p_GenerationType_9e2ec47969cd := 'Manual';
  p_CodeApprovalStatus_9e2ec47969cd := 'Approved';
  p_Status_9e2ec47969cd := 'Active';
  p_CodeLocked_9e2ec47969cd := FALSE;
  IF NOT EXISTS (SELECT 1 FROM "${mjSchema}"."RemoteOperation" WHERE "ID" = p_ID_9e2ec47969cd) THEN
    IF EXISTS (
      SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
       WHERE n.nspname = '${mjSchema}' AND p.proname = 'spCreateRemoteOperation'
         AND p.pronargs = 1 AND p.proargtypes[0] = 'jsonb'::regtype
    ) THEN
      PERFORM "${mjSchema}"."spCreateRemoteOperation"(p_data := jsonb_build_object(
    'ID', p_ID_9e2ec47969cd,
    'Name', p_Name_9e2ec47969cd,
    'OperationKey', p_OperationKey_9e2ec47969cd,
    'CategoryID', p_CategoryID_9e2ec47969cd,
    'Description', p_Description_9e2ec47969cd,
    'InputTypeName', p_InputTypeName_9e2ec47969cd,
    'InputTypeDefinition', p_InputTypeDefinition_9e2ec47969cd,
    'InputTypeIsArray', p_InputTypeIsArray_9e2ec47969cd,
    'OutputTypeName', p_OutputTypeName_9e2ec47969cd,
    'OutputTypeDefinition', p_OutputTypeDefinition_9e2ec47969cd,
    'OutputTypeIsArray', p_OutputTypeIsArray_9e2ec47969cd,
    'ExecutionMode', p_ExecutionMode_9e2ec47969cd,
    'RequiredScope', p_RequiredScope_9e2ec47969cd,
    'RequiresSystemUser', p_RequiresSystemUser_9e2ec47969cd,
    'GenerationType', p_GenerationType_9e2ec47969cd,
    'Code', p_Code_9e2ec47969cd,
    'CodeApprovalStatus', p_CodeApprovalStatus_9e2ec47969cd,
    'CodeApprovedByUserID', p_CodeApprovedByUserID_9e2ec47969cd,
    'CodeApprovedAt', p_CodeApprovedAt_9e2ec47969cd,
    'ContractFingerprint', p_ContractFingerprint_9e2ec47969cd,
    'Status', p_Status_9e2ec47969cd,
    'CacheTTLSeconds', p_CacheTTLSeconds_9e2ec47969cd,
    'TimeoutMS', p_TimeoutMS_9e2ec47969cd,
    'MaxConcurrency', p_MaxConcurrency_9e2ec47969cd,
    'CodeLocked', p_CodeLocked_9e2ec47969cd,
    'CodeComments', p_CodeComments_9e2ec47969cd,
    'Libraries', p_Libraries_9e2ec47969cd
  ));
    ELSE
      PERFORM "${mjSchema}"."spCreateRemoteOperation"(p_ID := p_ID_9e2ec47969cd, p_Name := p_Name_9e2ec47969cd, p_OperationKey := p_OperationKey_9e2ec47969cd, p_CategoryID := p_CategoryID_9e2ec47969cd, p_Description := p_Description_9e2ec47969cd, p_InputTypeName := p_InputTypeName_9e2ec47969cd, p_InputTypeDefinition := p_InputTypeDefinition_9e2ec47969cd, p_InputTypeIsArray := p_InputTypeIsArray_9e2ec47969cd, p_OutputTypeName := p_OutputTypeName_9e2ec47969cd, p_OutputTypeDefinition := p_OutputTypeDefinition_9e2ec47969cd, p_OutputTypeIsArray := p_OutputTypeIsArray_9e2ec47969cd, p_ExecutionMode := p_ExecutionMode_9e2ec47969cd, p_RequiredScope := p_RequiredScope_9e2ec47969cd, p_RequiresSystemUser := p_RequiresSystemUser_9e2ec47969cd, p_GenerationType := p_GenerationType_9e2ec47969cd, p_Code := p_Code_9e2ec47969cd, p_Code_Clear := TRUE, p_CodeApprovalStatus := p_CodeApprovalStatus_9e2ec47969cd, p_CodeApprovedByUserID := p_CodeApprovedByUserID_9e2ec47969cd, p_CodeApprovedByUserID_Clear := TRUE, p_CodeApprovedAt := p_CodeApprovedAt_9e2ec47969cd, p_CodeApprovedAt_Clear := TRUE, p_ContractFingerprint := p_ContractFingerprint_9e2ec47969cd, p_ContractFingerprint_Clear := TRUE, p_Status := p_Status_9e2ec47969cd, p_CacheTTLSeconds := p_CacheTTLSeconds_9e2ec47969cd, p_CacheTTLSeconds_Clear := TRUE, p_TimeoutMS := p_TimeoutMS_9e2ec47969cd, p_TimeoutMS_Clear := TRUE, p_MaxConcurrency := p_MaxConcurrency_9e2ec47969cd, p_MaxConcurrency_Clear := TRUE, p_CodeLocked := p_CodeLocked_9e2ec47969cd, p_CodeComments := p_CodeComments_9e2ec47969cd, p_CodeComments_Clear := TRUE, p_Libraries := p_Libraries_9e2ec47969cd, p_Libraries_Clear := TRUE);
    END IF;
  ELSE
    IF EXISTS (
      SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
       WHERE n.nspname = '${mjSchema}' AND p.proname = 'spUpdateRemoteOperation'
         AND p.pronargs = 1 AND p.proargtypes[0] = 'jsonb'::regtype
    ) THEN
      PERFORM "${mjSchema}"."spUpdateRemoteOperation"(p_data := jsonb_build_object(
    'ID', p_ID_9e2ec47969cd,
    'Name', p_Name_9e2ec47969cd,
    'OperationKey', p_OperationKey_9e2ec47969cd,
    'CategoryID', p_CategoryID_9e2ec47969cd,
    'Description', p_Description_9e2ec47969cd,
    'InputTypeName', p_InputTypeName_9e2ec47969cd,
    'InputTypeDefinition', p_InputTypeDefinition_9e2ec47969cd,
    'InputTypeIsArray', p_InputTypeIsArray_9e2ec47969cd,
    'OutputTypeName', p_OutputTypeName_9e2ec47969cd,
    'OutputTypeDefinition', p_OutputTypeDefinition_9e2ec47969cd,
    'OutputTypeIsArray', p_OutputTypeIsArray_9e2ec47969cd,
    'ExecutionMode', p_ExecutionMode_9e2ec47969cd,
    'RequiredScope', p_RequiredScope_9e2ec47969cd,
    'RequiresSystemUser', p_RequiresSystemUser_9e2ec47969cd,
    'GenerationType', p_GenerationType_9e2ec47969cd,
    'Code', p_Code_9e2ec47969cd,
    'CodeApprovalStatus', p_CodeApprovalStatus_9e2ec47969cd,
    'CodeApprovedByUserID', p_CodeApprovedByUserID_9e2ec47969cd,
    'CodeApprovedAt', p_CodeApprovedAt_9e2ec47969cd,
    'ContractFingerprint', p_ContractFingerprint_9e2ec47969cd,
    'Status', p_Status_9e2ec47969cd,
    'CacheTTLSeconds', p_CacheTTLSeconds_9e2ec47969cd,
    'TimeoutMS', p_TimeoutMS_9e2ec47969cd,
    'MaxConcurrency', p_MaxConcurrency_9e2ec47969cd,
    'CodeLocked', p_CodeLocked_9e2ec47969cd,
    'CodeComments', p_CodeComments_9e2ec47969cd,
    'Libraries', p_Libraries_9e2ec47969cd
  ));
    ELSE
      PERFORM "${mjSchema}"."spUpdateRemoteOperation"(p_ID := p_ID_9e2ec47969cd, p_Name := p_Name_9e2ec47969cd, p_OperationKey := p_OperationKey_9e2ec47969cd, p_CategoryID := p_CategoryID_9e2ec47969cd, p_Description := p_Description_9e2ec47969cd, p_InputTypeName := p_InputTypeName_9e2ec47969cd, p_InputTypeDefinition := p_InputTypeDefinition_9e2ec47969cd, p_InputTypeIsArray := p_InputTypeIsArray_9e2ec47969cd, p_OutputTypeName := p_OutputTypeName_9e2ec47969cd, p_OutputTypeDefinition := p_OutputTypeDefinition_9e2ec47969cd, p_OutputTypeIsArray := p_OutputTypeIsArray_9e2ec47969cd, p_ExecutionMode := p_ExecutionMode_9e2ec47969cd, p_RequiredScope := p_RequiredScope_9e2ec47969cd, p_RequiresSystemUser := p_RequiresSystemUser_9e2ec47969cd, p_GenerationType := p_GenerationType_9e2ec47969cd, p_Code := p_Code_9e2ec47969cd, p_Code_Clear := TRUE, p_CodeApprovalStatus := p_CodeApprovalStatus_9e2ec47969cd, p_CodeApprovedByUserID := p_CodeApprovedByUserID_9e2ec47969cd, p_CodeApprovedByUserID_Clear := TRUE, p_CodeApprovedAt := p_CodeApprovedAt_9e2ec47969cd, p_CodeApprovedAt_Clear := TRUE, p_ContractFingerprint := p_ContractFingerprint_9e2ec47969cd, p_ContractFingerprint_Clear := TRUE, p_Status := p_Status_9e2ec47969cd, p_CacheTTLSeconds := p_CacheTTLSeconds_9e2ec47969cd, p_CacheTTLSeconds_Clear := TRUE, p_TimeoutMS := p_TimeoutMS_9e2ec47969cd, p_TimeoutMS_Clear := TRUE, p_MaxConcurrency := p_MaxConcurrency_9e2ec47969cd, p_MaxConcurrency_Clear := TRUE, p_CodeLocked := p_CodeLocked_9e2ec47969cd, p_CodeComments := p_CodeComments_9e2ec47969cd, p_CodeComments_Clear := TRUE, p_Libraries := p_Libraries_9e2ec47969cd, p_Libraries_Clear := TRUE);
    END IF;
  END IF;
END $mj$;

-- Save MJ: Remote Operations (core SP call only)
DO $mj$
DECLARE
  p_ID_7594f627451e UUID;
  p_Name_7594f627451e VARCHAR(255);
  p_OperationKey_7594f627451e VARCHAR(255);
  p_CategoryID_7594f627451e UUID;
  p_Description_7594f627451e TEXT;
  p_InputTypeName_7594f627451e VARCHAR(255);
  p_InputTypeDefinition_7594f627451e TEXT;
  p_InputTypeIsArray_7594f627451e BOOLEAN;
  p_OutputTypeName_7594f627451e VARCHAR(255);
  p_OutputTypeDefinition_7594f627451e TEXT;
  p_OutputTypeIsArray_7594f627451e BOOLEAN;
  p_ExecutionMode_7594f627451e VARCHAR(20);
  p_RequiredScope_7594f627451e VARCHAR(255);
  p_RequiresSystemUser_7594f627451e BOOLEAN;
  p_GenerationType_7594f627451e VARCHAR(20);
  p_Code_7594f627451e TEXT;
  p_CodeApprovalStatus_7594f627451e VARCHAR(20);
  p_CodeApprovedByUserID_7594f627451e UUID;
  p_CodeApprovedAt_7594f627451e TIMESTAMPTZ;
  p_ContractFingerprint_7594f627451e VARCHAR(100);
  p_Status_7594f627451e VARCHAR(20);
  p_CacheTTLSeconds_7594f627451e INTEGER;
  p_TimeoutMS_7594f627451e INTEGER;
  p_MaxConcurrency_7594f627451e INTEGER;
  p_CodeLocked_7594f627451e BOOLEAN;
  p_CodeComments_7594f627451e TEXT;
  p_Libraries_7594f627451e TEXT;
BEGIN
  p_ID_7594f627451e := '4E98ADC2-73E2-4296-8E79-3380C3F9EF65';
  p_Name_7594f627451e := 'List Responses';
  p_OperationKey_7594f627451e := 'Forms.ListResponses';
  p_CategoryID_7594f627451e := (
    SELECT
      "ID"
    FROM
      "${mjSchema}"."RemoteOperationCategory"
    WHERE
      LOWER("Name") = LOWER('Forms')
  );
  p_Description_7594f627451e := 'One page of a form''s responses with the total row count, filterable by version and status; with IncludeAnswers, each row''s stored answers and the labelling definition, which is how the export reads every response page by page. Read-only.';
  p_InputTypeName_7594f627451e := 'FormsListResponsesInput';
  p_InputTypeDefinition_7594f627451e := '/**
 * Input for `Forms.ListResponses`: one page of a form''s responses, newest first by default.
 *
 * Two callers: the Responses list, which pages through rows only, and the dashboard''s CSV/Excel
 * export, which pages through EVERY response with its stored answers (`IncludeAnswers: true`)
 * and pivots them response x question. The export reads the whole form this way, page by page,
 * because no single page is allowed to be unbounded.
 *
 * NO import statements — definitions are emitted verbatim into remote_operations.ts.
 */
export interface FormsListResponsesInput {
    /** The form whose responses are listed. */
    FormID: string;
    /** Only responses pinned to this version. Omitted or `null`: every version. */
    FormVersionID?: string | null;
    /** Only responses in this status (the `FormResponse.Status` CHECK values). Omitted: every status. */
    Status?: ''Complete'' | ''Disqualified'' | ''Partial'';
    /** Zero-based index of the first row to return. */
    StartRow: number;
    /** Rows to return; the server caps it. */
    MaxRows: number;
    /** Sort order, from a fixed set so no caller-supplied SQL reaches the view. Default: SubmittedAt DESC. */
    OrderBy?: ''SubmittedAt DESC'' | ''SubmittedAt ASC'' | ''StartedAt DESC'' | ''StartedAt ASC'';
    /** Attach each row''s stored answers, and the labelling definition, for the export. */
    IncludeAnswers: boolean;
    /**
     * Only responses whose linked person''s name, or any text answer the caller may read, contains
     * this, matched literally. Blank or omitted: no narrowing. At most 100 characters.
     */
    Search?: string | null;
}
';
  p_InputTypeIsArray_7594f627451e := FALSE;
  p_OutputTypeName_7594f627451e := 'FormsListResponsesOutput';
  p_OutputTypeDefinition_7594f627451e := '/**
 * Output for `Forms.ListResponses`. Instants are ISO-8601 strings.
 *
 * NO import statements — definitions are emitted verbatim into remote_operations.ts.
 */

/**
 * One stored answer, exactly as the `FormResponseAnswer` row holds it (one typed column used per
 * answer; the rest `null`). Shared by `Forms.ListResponses` (export) and `Forms.GetResponseDetail`.
 *
 * `Score` and `ScoreRationale` are deliberately absent: neither the export nor the detail view
 * shows them (the scoring automation scores every ShortText answer, so a first name got
 * "Score: 100" beside it), and a value nobody renders is not worth sending.
 */
export interface FormsStoredAnswer {
    /** The `MJ_BizApps_Forms: Form Response Answers` row. */
    ID: string;
    /** The question answered. */
    QuestionID: string;
    /** Text and single-choice answers. */
    TextValue: string | null;
    /** Number, rating and NPS answers. */
    NumericValue: number | null;
    /** Date answers, ISO-8601. */
    DateValue: string | null;
    /** Yes/no and consent answers. */
    BooleanValue: boolean | null;
    /** JSON text of multi-select and composite answers. */
    JSONValue: string | null;
    /** The `MJ: Files` id of a file answer. */
    FileID: string | null;
}

/** One response in the list. */
export interface FormsResponseListRow {
    /** The `MJ_BizApps_Forms: Form Responses` row. */
    ResponseID: string;
    /** Its status (the `FormResponse.Status` CHECK values). */
    Status: ''Complete'' | ''Disqualified'' | ''Partial'';
    /** The version it was submitted against. */
    FormVersionID: string;
    /** When the respondent began; `null` when unrecorded. */
    StartedAt: string | null;
    /** When it was submitted; `null` for a Partial. */
    SubmittedAt: string | null;
    /** The linked Person, when one was matched; `null` for an anonymous response. */
    RespondentPersonID: string | null;
    /** Who responded, for display: the linked Person''s name, else a name or email answer, else "Anonymous". */
    Respondent: string;
    /** Questions this response stored an answer for. */
    AnsweredCount: number;
    /** Every stored answer of the response. Present only when the input''s IncludeAnswers is true. */
    Answers?: FormsStoredAnswer[];
}

export interface FormsListResponsesOutput {
    /** The requested page of rows. */
    Rows: FormsResponseListRow[];
    /** Rows matching the filters across all pages. */
    TotalRowCount: number;
    /** The version whose questions labelled Respondent (and that the export pivots onto): the input''s FormVersionID when given, else the form''s Published version; `null` if neither exists. */
    LabelVersionID: string | null;
    /** JSON text of LabelVersionID''s `PublishedFormDefinition` snapshot, for export columns. Present only when IncludeAnswers is true and LabelVersionID is set. */
    DefinitionJSON?: string;
}
';
  p_OutputTypeIsArray_7594f627451e := FALSE;
  p_ExecutionMode_7594f627451e := 'Sync';
  p_RequiredScope_7594f627451e := 'forms:read';
  p_RequiresSystemUser_7594f627451e := FALSE;
  p_GenerationType_7594f627451e := 'Manual';
  p_CodeApprovalStatus_7594f627451e := 'Approved';
  p_Status_7594f627451e := 'Active';
  p_CodeLocked_7594f627451e := FALSE;
  IF NOT EXISTS (SELECT 1 FROM "${mjSchema}"."RemoteOperation" WHERE "ID" = p_ID_7594f627451e) THEN
    IF EXISTS (
      SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
       WHERE n.nspname = '${mjSchema}' AND p.proname = 'spCreateRemoteOperation'
         AND p.pronargs = 1 AND p.proargtypes[0] = 'jsonb'::regtype
    ) THEN
      PERFORM "${mjSchema}"."spCreateRemoteOperation"(p_data := jsonb_build_object(
    'ID', p_ID_7594f627451e,
    'Name', p_Name_7594f627451e,
    'OperationKey', p_OperationKey_7594f627451e,
    'CategoryID', p_CategoryID_7594f627451e,
    'Description', p_Description_7594f627451e,
    'InputTypeName', p_InputTypeName_7594f627451e,
    'InputTypeDefinition', p_InputTypeDefinition_7594f627451e,
    'InputTypeIsArray', p_InputTypeIsArray_7594f627451e,
    'OutputTypeName', p_OutputTypeName_7594f627451e,
    'OutputTypeDefinition', p_OutputTypeDefinition_7594f627451e,
    'OutputTypeIsArray', p_OutputTypeIsArray_7594f627451e,
    'ExecutionMode', p_ExecutionMode_7594f627451e,
    'RequiredScope', p_RequiredScope_7594f627451e,
    'RequiresSystemUser', p_RequiresSystemUser_7594f627451e,
    'GenerationType', p_GenerationType_7594f627451e,
    'Code', p_Code_7594f627451e,
    'CodeApprovalStatus', p_CodeApprovalStatus_7594f627451e,
    'CodeApprovedByUserID', p_CodeApprovedByUserID_7594f627451e,
    'CodeApprovedAt', p_CodeApprovedAt_7594f627451e,
    'ContractFingerprint', p_ContractFingerprint_7594f627451e,
    'Status', p_Status_7594f627451e,
    'CacheTTLSeconds', p_CacheTTLSeconds_7594f627451e,
    'TimeoutMS', p_TimeoutMS_7594f627451e,
    'MaxConcurrency', p_MaxConcurrency_7594f627451e,
    'CodeLocked', p_CodeLocked_7594f627451e,
    'CodeComments', p_CodeComments_7594f627451e,
    'Libraries', p_Libraries_7594f627451e
  ));
    ELSE
      PERFORM "${mjSchema}"."spCreateRemoteOperation"(p_ID := p_ID_7594f627451e, p_Name := p_Name_7594f627451e, p_OperationKey := p_OperationKey_7594f627451e, p_CategoryID := p_CategoryID_7594f627451e, p_Description := p_Description_7594f627451e, p_InputTypeName := p_InputTypeName_7594f627451e, p_InputTypeDefinition := p_InputTypeDefinition_7594f627451e, p_InputTypeIsArray := p_InputTypeIsArray_7594f627451e, p_OutputTypeName := p_OutputTypeName_7594f627451e, p_OutputTypeDefinition := p_OutputTypeDefinition_7594f627451e, p_OutputTypeIsArray := p_OutputTypeIsArray_7594f627451e, p_ExecutionMode := p_ExecutionMode_7594f627451e, p_RequiredScope := p_RequiredScope_7594f627451e, p_RequiresSystemUser := p_RequiresSystemUser_7594f627451e, p_GenerationType := p_GenerationType_7594f627451e, p_Code := p_Code_7594f627451e, p_Code_Clear := TRUE, p_CodeApprovalStatus := p_CodeApprovalStatus_7594f627451e, p_CodeApprovedByUserID := p_CodeApprovedByUserID_7594f627451e, p_CodeApprovedByUserID_Clear := TRUE, p_CodeApprovedAt := p_CodeApprovedAt_7594f627451e, p_CodeApprovedAt_Clear := TRUE, p_ContractFingerprint := p_ContractFingerprint_7594f627451e, p_ContractFingerprint_Clear := TRUE, p_Status := p_Status_7594f627451e, p_CacheTTLSeconds := p_CacheTTLSeconds_7594f627451e, p_CacheTTLSeconds_Clear := TRUE, p_TimeoutMS := p_TimeoutMS_7594f627451e, p_TimeoutMS_Clear := TRUE, p_MaxConcurrency := p_MaxConcurrency_7594f627451e, p_MaxConcurrency_Clear := TRUE, p_CodeLocked := p_CodeLocked_7594f627451e, p_CodeComments := p_CodeComments_7594f627451e, p_CodeComments_Clear := TRUE, p_Libraries := p_Libraries_7594f627451e, p_Libraries_Clear := TRUE);
    END IF;
  ELSE
    IF EXISTS (
      SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
       WHERE n.nspname = '${mjSchema}' AND p.proname = 'spUpdateRemoteOperation'
         AND p.pronargs = 1 AND p.proargtypes[0] = 'jsonb'::regtype
    ) THEN
      PERFORM "${mjSchema}"."spUpdateRemoteOperation"(p_data := jsonb_build_object(
    'ID', p_ID_7594f627451e,
    'Name', p_Name_7594f627451e,
    'OperationKey', p_OperationKey_7594f627451e,
    'CategoryID', p_CategoryID_7594f627451e,
    'Description', p_Description_7594f627451e,
    'InputTypeName', p_InputTypeName_7594f627451e,
    'InputTypeDefinition', p_InputTypeDefinition_7594f627451e,
    'InputTypeIsArray', p_InputTypeIsArray_7594f627451e,
    'OutputTypeName', p_OutputTypeName_7594f627451e,
    'OutputTypeDefinition', p_OutputTypeDefinition_7594f627451e,
    'OutputTypeIsArray', p_OutputTypeIsArray_7594f627451e,
    'ExecutionMode', p_ExecutionMode_7594f627451e,
    'RequiredScope', p_RequiredScope_7594f627451e,
    'RequiresSystemUser', p_RequiresSystemUser_7594f627451e,
    'GenerationType', p_GenerationType_7594f627451e,
    'Code', p_Code_7594f627451e,
    'CodeApprovalStatus', p_CodeApprovalStatus_7594f627451e,
    'CodeApprovedByUserID', p_CodeApprovedByUserID_7594f627451e,
    'CodeApprovedAt', p_CodeApprovedAt_7594f627451e,
    'ContractFingerprint', p_ContractFingerprint_7594f627451e,
    'Status', p_Status_7594f627451e,
    'CacheTTLSeconds', p_CacheTTLSeconds_7594f627451e,
    'TimeoutMS', p_TimeoutMS_7594f627451e,
    'MaxConcurrency', p_MaxConcurrency_7594f627451e,
    'CodeLocked', p_CodeLocked_7594f627451e,
    'CodeComments', p_CodeComments_7594f627451e,
    'Libraries', p_Libraries_7594f627451e
  ));
    ELSE
      PERFORM "${mjSchema}"."spUpdateRemoteOperation"(p_ID := p_ID_7594f627451e, p_Name := p_Name_7594f627451e, p_OperationKey := p_OperationKey_7594f627451e, p_CategoryID := p_CategoryID_7594f627451e, p_Description := p_Description_7594f627451e, p_InputTypeName := p_InputTypeName_7594f627451e, p_InputTypeDefinition := p_InputTypeDefinition_7594f627451e, p_InputTypeIsArray := p_InputTypeIsArray_7594f627451e, p_OutputTypeName := p_OutputTypeName_7594f627451e, p_OutputTypeDefinition := p_OutputTypeDefinition_7594f627451e, p_OutputTypeIsArray := p_OutputTypeIsArray_7594f627451e, p_ExecutionMode := p_ExecutionMode_7594f627451e, p_RequiredScope := p_RequiredScope_7594f627451e, p_RequiresSystemUser := p_RequiresSystemUser_7594f627451e, p_GenerationType := p_GenerationType_7594f627451e, p_Code := p_Code_7594f627451e, p_Code_Clear := TRUE, p_CodeApprovalStatus := p_CodeApprovalStatus_7594f627451e, p_CodeApprovedByUserID := p_CodeApprovedByUserID_7594f627451e, p_CodeApprovedByUserID_Clear := TRUE, p_CodeApprovedAt := p_CodeApprovedAt_7594f627451e, p_CodeApprovedAt_Clear := TRUE, p_ContractFingerprint := p_ContractFingerprint_7594f627451e, p_ContractFingerprint_Clear := TRUE, p_Status := p_Status_7594f627451e, p_CacheTTLSeconds := p_CacheTTLSeconds_7594f627451e, p_CacheTTLSeconds_Clear := TRUE, p_TimeoutMS := p_TimeoutMS_7594f627451e, p_TimeoutMS_Clear := TRUE, p_MaxConcurrency := p_MaxConcurrency_7594f627451e, p_MaxConcurrency_Clear := TRUE, p_CodeLocked := p_CodeLocked_7594f627451e, p_CodeComments := p_CodeComments_7594f627451e, p_CodeComments_Clear := TRUE, p_Libraries := p_Libraries_7594f627451e, p_Libraries_Clear := TRUE);
    END IF;
  END IF;
END $mj$;

-- Save MJ: Remote Operations (core SP call only)
DO $mj$
DECLARE
  p_ID_49a8255d8662 UUID;
  p_Name_49a8255d8662 VARCHAR(255);
  p_OperationKey_49a8255d8662 VARCHAR(255);
  p_CategoryID_49a8255d8662 UUID;
  p_Description_49a8255d8662 TEXT;
  p_InputTypeName_49a8255d8662 VARCHAR(255);
  p_InputTypeDefinition_49a8255d8662 TEXT;
  p_InputTypeIsArray_49a8255d8662 BOOLEAN;
  p_OutputTypeName_49a8255d8662 VARCHAR(255);
  p_OutputTypeDefinition_49a8255d8662 TEXT;
  p_OutputTypeIsArray_49a8255d8662 BOOLEAN;
  p_ExecutionMode_49a8255d8662 VARCHAR(20);
  p_RequiredScope_49a8255d8662 VARCHAR(255);
  p_RequiresSystemUser_49a8255d8662 BOOLEAN;
  p_GenerationType_49a8255d8662 VARCHAR(20);
  p_Code_49a8255d8662 TEXT;
  p_CodeApprovalStatus_49a8255d8662 VARCHAR(20);
  p_CodeApprovedByUserID_49a8255d8662 UUID;
  p_CodeApprovedAt_49a8255d8662 TIMESTAMPTZ;
  p_ContractFingerprint_49a8255d8662 VARCHAR(100);
  p_Status_49a8255d8662 VARCHAR(20);
  p_CacheTTLSeconds_49a8255d8662 INTEGER;
  p_TimeoutMS_49a8255d8662 INTEGER;
  p_MaxConcurrency_49a8255d8662 INTEGER;
  p_CodeLocked_49a8255d8662 BOOLEAN;
  p_CodeComments_49a8255d8662 TEXT;
  p_Libraries_49a8255d8662 TEXT;
BEGIN
  p_ID_49a8255d8662 := '80AF1E01-3A05-46E7-BE39-5B803B52FDA7';
  p_Name_49a8255d8662 := 'Get Response Detail';
  p_OperationKey_49a8255d8662 := 'Forms.GetResponseDetail';
  p_CategoryID_49a8255d8662 := (
    SELECT
      "ID"
    FROM
      "${mjSchema}"."RemoteOperationCategory"
    WHERE
      LOWER("Name") = LOWER('Forms')
  );
  p_Description_49a8255d8662 := 'One response with everything its detail view shows: the response row, its stored answers, the provenance of the files they reference, the automation events its saves queued (with their status and last error), the automation runs it triggered and the business records those wrote, plus the published definition that labels the answers. Sections the caller may not read are reported as unavailable rather than empty. Read-only.';
  p_InputTypeName_49a8255d8662 := 'FormsGetResponseDetailInput';
  p_InputTypeDefinition_49a8255d8662 := '/**
 * Input for `Forms.GetResponseDetail`: one response with everything its detail view shows — its
 * stored answers, the files behind file answers, the automation runs it triggered and the
 * business records those wrote. Replaces `ResponsesDataService.loadResponseDetail` and the
 * definition reads beside it.
 *
 * NO import statements — definitions are emitted verbatim into remote_operations.ts.
 */
export interface FormsGetResponseDetailInput {
    /** The `MJ_BizApps_Forms: Form Responses` row. */
    ResponseID: string;
    /**
     * The version whose questions label the answers. Omitted or `null`: the version the response
     * was submitted against (the Form Response record view''s choice). The Responses tab and the
     * dashboard pass the form''s Published version so every response reads against one set of labels.
     */
    LabelFormVersionID?: string | null;
}
';
  p_InputTypeIsArray_49a8255d8662 := FALSE;
  p_OutputTypeName_49a8255d8662 := 'FormsGetResponseDetailOutput';
  p_OutputTypeDefinition_49a8255d8662 := '/**
 * Output for `Forms.GetResponseDetail`. Instants are ISO-8601 strings.
 *
 * The STORED rows, not a rendered view model: the client labels answers against
 * `DefinitionJSON` with the same pure builder it uses today (`buildResponseDetail`), so the
 * rendering rules stay in one place. `FormsStoredAnswer` is declared in
 * `forms-list-responses.output.ts`; CodeGen emits every type into one module, so it resolves.
 *
 * NO import statements — definitions are emitted verbatim into remote_operations.ts.
 */

/** The response row''s own fields. */
export interface FormsResponseDetailRecord {
    /** The response. */
    ID: string;
    /** Its form. */
    FormID: string;
    /** The version it was submitted against. */
    FormVersionID: string;
    /** Its status (the `FormResponse.Status` CHECK values). */
    Status: ''Complete'' | ''Disqualified'' | ''Partial'';
    /** When the respondent began; `null` when unrecorded. */
    StartedAt: string | null;
    /** When it was submitted; `null` for a Partial. */
    SubmittedAt: string | null;
    /** The linked Person; `null` when none was matched. */
    RespondentPersonID: string | null;
    /** The linked Person''s display name (the base view''s denormalised field); `null` when none. */
    RespondentPerson: string | null;
}

/** The provenance row of one uploaded file a file answer references. */
export interface FormsResponseUpload {
    /** The `MJ_BizApps_Forms: Form Uploads` row. */
    ID: string;
    /** The `MJ: Files` id the answer holds. */
    FileID: string;
    /** The file name as uploaded; `null` when unrecorded. */
    FileName: string | null;
    /** Its MIME type; `null` when unrecorded. */
    ContentType: string | null;
    /** Its size; `null` when unrecorded. */
    SizeBytes: number | null;
    /** `Revoked` means the file is no longer retrievable (the `FormUpload.Status` CHECK values). */
    Status: ''Active'' | ''Revoked'';
}

/** One on-submit automation attempt this response triggered. */
export interface FormsResponseAutomationRun {
    /** The `MJ_BizApps_Forms: Form Automation Runs` row. */
    ID: string;
    /** The automation that ran. */
    FormAutomationID: string;
    /** Its name (the base view''s denormalised field). */
    FormAutomation: string;
    /** Outcome of the attempt (the `FormAutomationRun.Status` CHECK values). */
    Status: ''Failed'' | ''Pending'' | ''Running'' | ''Skipped'' | ''Succeeded'';
    /** The attempt at its automation event that last opened this row (1-based); not a count of runs. */
    AttemptCount: number;
    /**
     * The `FormAutomationEvent` (the outbox row a save queued) whose run ran this step — the exact link
     * from a run to the submit event that caused it. `null` for runs written before the column existed.
     */
    FormAutomationEventID: string | null;
    /** When it began; `null` if it never started. */
    StartedAt: string | null;
    /** When it finished; `null` while in flight. */
    CompletedAt: string | null;
    /** Why it failed; `null` otherwise. */
    ErrorMessage: string | null;
    /** JSON digest of the result; `null` when none. */
    OutputSummary: string | null;
    /** The `MJ: Action Execution Logs` row when an Action ran. */
    ActionExecutionLogID: string | null;
    /** The `MJ: AI Agent Runs` row when an Agent ran. */
    AIAgentRunID: string | null;
}

/** One automation event (an outbox row a save queued) this response owes or has run. */
export interface FormsResponseAutomationEvent {
    /** The `MJ_BizApps_Forms: Form Automation Events` row; a run''s `FormAutomationEventID` names it. */
    ID: string;
    /** Which save queued it (the `FormAutomationEvent.Trigger` CHECK values). */
    Trigger: ''OnComplete'' | ''OnPartial'';
    /** Where it stands; `DeadLetter` is the one a replay can re-queue (the `FormAutomationEvent.Status` CHECK values). */
    Status: ''Pending'' | ''Running'' | ''Complete'' | ''DeadLetter'' | ''Abandoned'';
    /** How many times a drain has attempted it. */
    AttemptCount: number;
    /** Why the last attempt failed; `null` when none did. */
    LastError: string | null;
    /** When it settled; `null` while it is still open. */
    CompletedAt: string | null;
}

/** One business record this response''s entity bindings created or merged into. */
export interface FormsResponseBindingRecord {
    /** The `MJ_BizApps_Forms: Form Entity Binding Records` ledger row. */
    ID: string;
    /** The binding that wrote it. */
    BindingID: string;
    /** The binding''s name (the base view''s denormalised field). */
    Binding: string;
    /** The entity written to. */
    TargetEntityID: string;
    /** That entity''s canonical name, resolved server-side for deep links; `null` when metadata has none. */
    TargetEntityName: string | null;
    /** The record written; `null` when none was. */
    TargetRecordID: string | null;
    /** What happened (the `FormEntityBindingRecord.Outcome` CHECK values). */
    Outcome: ''Created'' | ''Merged'' | ''Skipped'' | ''Unchanged'';
    /** JSON text of the field names written; `null` when none. */
    WrittenFields: string | null;
}

export interface FormsGetResponseDetailOutput {
    /** The response. */
    Response: FormsResponseDetailRecord;
    /** Every stored answer of the response. */
    Answers: FormsStoredAnswer[];
    /** Provenance of the files the answers reference. Empty when no answer holds a file. */
    Uploads: FormsResponseUpload[];
    /** Automation attempts, oldest first. */
    AutomationRuns: FormsResponseAutomationRun[];
    /** Automation events the response''s saves queued, oldest first. */
    AutomationEvents: FormsResponseAutomationEvent[];
    /** Binding ledger rows, oldest first. */
    BindingRecords: FormsResponseBindingRecord[];
    /** The version that labelled the answers. When none was named, this is the version the response was submitted against, even if it could not be read. */
    LabelFormVersionID: string;
    /**
     * JSON text of the labelling version''s `PublishedFormDefinition` snapshot, or `null`.
     * It is `null` when that version has no snapshot, and also when no label version was named and the
     * version the response was submitted against could not be read: a missing row, no Read on Form
     * Versions, or a version of another form. That case is reported in `UnavailableSections` as
     * "question labels", and the rest of the detail is still returned. A label version the caller
     * NAMES that cannot be read refuses the call instead.
     */
    DefinitionJSON: string | null;
    /** Sections the caller may not read, for example "automation runs" or "question labels": reported as missing, never as empty. */
    UnavailableSections: string[];
}
';
  p_OutputTypeIsArray_49a8255d8662 := FALSE;
  p_ExecutionMode_49a8255d8662 := 'Sync';
  p_RequiredScope_49a8255d8662 := 'forms:read';
  p_RequiresSystemUser_49a8255d8662 := FALSE;
  p_GenerationType_49a8255d8662 := 'Manual';
  p_CodeApprovalStatus_49a8255d8662 := 'Approved';
  p_Status_49a8255d8662 := 'Active';
  p_CodeLocked_49a8255d8662 := FALSE;
  IF NOT EXISTS (SELECT 1 FROM "${mjSchema}"."RemoteOperation" WHERE "ID" = p_ID_49a8255d8662) THEN
    IF EXISTS (
      SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
       WHERE n.nspname = '${mjSchema}' AND p.proname = 'spCreateRemoteOperation'
         AND p.pronargs = 1 AND p.proargtypes[0] = 'jsonb'::regtype
    ) THEN
      PERFORM "${mjSchema}"."spCreateRemoteOperation"(p_data := jsonb_build_object(
    'ID', p_ID_49a8255d8662,
    'Name', p_Name_49a8255d8662,
    'OperationKey', p_OperationKey_49a8255d8662,
    'CategoryID', p_CategoryID_49a8255d8662,
    'Description', p_Description_49a8255d8662,
    'InputTypeName', p_InputTypeName_49a8255d8662,
    'InputTypeDefinition', p_InputTypeDefinition_49a8255d8662,
    'InputTypeIsArray', p_InputTypeIsArray_49a8255d8662,
    'OutputTypeName', p_OutputTypeName_49a8255d8662,
    'OutputTypeDefinition', p_OutputTypeDefinition_49a8255d8662,
    'OutputTypeIsArray', p_OutputTypeIsArray_49a8255d8662,
    'ExecutionMode', p_ExecutionMode_49a8255d8662,
    'RequiredScope', p_RequiredScope_49a8255d8662,
    'RequiresSystemUser', p_RequiresSystemUser_49a8255d8662,
    'GenerationType', p_GenerationType_49a8255d8662,
    'Code', p_Code_49a8255d8662,
    'CodeApprovalStatus', p_CodeApprovalStatus_49a8255d8662,
    'CodeApprovedByUserID', p_CodeApprovedByUserID_49a8255d8662,
    'CodeApprovedAt', p_CodeApprovedAt_49a8255d8662,
    'ContractFingerprint', p_ContractFingerprint_49a8255d8662,
    'Status', p_Status_49a8255d8662,
    'CacheTTLSeconds', p_CacheTTLSeconds_49a8255d8662,
    'TimeoutMS', p_TimeoutMS_49a8255d8662,
    'MaxConcurrency', p_MaxConcurrency_49a8255d8662,
    'CodeLocked', p_CodeLocked_49a8255d8662,
    'CodeComments', p_CodeComments_49a8255d8662,
    'Libraries', p_Libraries_49a8255d8662
  ));
    ELSE
      PERFORM "${mjSchema}"."spCreateRemoteOperation"(p_ID := p_ID_49a8255d8662, p_Name := p_Name_49a8255d8662, p_OperationKey := p_OperationKey_49a8255d8662, p_CategoryID := p_CategoryID_49a8255d8662, p_Description := p_Description_49a8255d8662, p_InputTypeName := p_InputTypeName_49a8255d8662, p_InputTypeDefinition := p_InputTypeDefinition_49a8255d8662, p_InputTypeIsArray := p_InputTypeIsArray_49a8255d8662, p_OutputTypeName := p_OutputTypeName_49a8255d8662, p_OutputTypeDefinition := p_OutputTypeDefinition_49a8255d8662, p_OutputTypeIsArray := p_OutputTypeIsArray_49a8255d8662, p_ExecutionMode := p_ExecutionMode_49a8255d8662, p_RequiredScope := p_RequiredScope_49a8255d8662, p_RequiresSystemUser := p_RequiresSystemUser_49a8255d8662, p_GenerationType := p_GenerationType_49a8255d8662, p_Code := p_Code_49a8255d8662, p_Code_Clear := TRUE, p_CodeApprovalStatus := p_CodeApprovalStatus_49a8255d8662, p_CodeApprovedByUserID := p_CodeApprovedByUserID_49a8255d8662, p_CodeApprovedByUserID_Clear := TRUE, p_CodeApprovedAt := p_CodeApprovedAt_49a8255d8662, p_CodeApprovedAt_Clear := TRUE, p_ContractFingerprint := p_ContractFingerprint_49a8255d8662, p_ContractFingerprint_Clear := TRUE, p_Status := p_Status_49a8255d8662, p_CacheTTLSeconds := p_CacheTTLSeconds_49a8255d8662, p_CacheTTLSeconds_Clear := TRUE, p_TimeoutMS := p_TimeoutMS_49a8255d8662, p_TimeoutMS_Clear := TRUE, p_MaxConcurrency := p_MaxConcurrency_49a8255d8662, p_MaxConcurrency_Clear := TRUE, p_CodeLocked := p_CodeLocked_49a8255d8662, p_CodeComments := p_CodeComments_49a8255d8662, p_CodeComments_Clear := TRUE, p_Libraries := p_Libraries_49a8255d8662, p_Libraries_Clear := TRUE);
    END IF;
  ELSE
    IF EXISTS (
      SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
       WHERE n.nspname = '${mjSchema}' AND p.proname = 'spUpdateRemoteOperation'
         AND p.pronargs = 1 AND p.proargtypes[0] = 'jsonb'::regtype
    ) THEN
      PERFORM "${mjSchema}"."spUpdateRemoteOperation"(p_data := jsonb_build_object(
    'ID', p_ID_49a8255d8662,
    'Name', p_Name_49a8255d8662,
    'OperationKey', p_OperationKey_49a8255d8662,
    'CategoryID', p_CategoryID_49a8255d8662,
    'Description', p_Description_49a8255d8662,
    'InputTypeName', p_InputTypeName_49a8255d8662,
    'InputTypeDefinition', p_InputTypeDefinition_49a8255d8662,
    'InputTypeIsArray', p_InputTypeIsArray_49a8255d8662,
    'OutputTypeName', p_OutputTypeName_49a8255d8662,
    'OutputTypeDefinition', p_OutputTypeDefinition_49a8255d8662,
    'OutputTypeIsArray', p_OutputTypeIsArray_49a8255d8662,
    'ExecutionMode', p_ExecutionMode_49a8255d8662,
    'RequiredScope', p_RequiredScope_49a8255d8662,
    'RequiresSystemUser', p_RequiresSystemUser_49a8255d8662,
    'GenerationType', p_GenerationType_49a8255d8662,
    'Code', p_Code_49a8255d8662,
    'CodeApprovalStatus', p_CodeApprovalStatus_49a8255d8662,
    'CodeApprovedByUserID', p_CodeApprovedByUserID_49a8255d8662,
    'CodeApprovedAt', p_CodeApprovedAt_49a8255d8662,
    'ContractFingerprint', p_ContractFingerprint_49a8255d8662,
    'Status', p_Status_49a8255d8662,
    'CacheTTLSeconds', p_CacheTTLSeconds_49a8255d8662,
    'TimeoutMS', p_TimeoutMS_49a8255d8662,
    'MaxConcurrency', p_MaxConcurrency_49a8255d8662,
    'CodeLocked', p_CodeLocked_49a8255d8662,
    'CodeComments', p_CodeComments_49a8255d8662,
    'Libraries', p_Libraries_49a8255d8662
  ));
    ELSE
      PERFORM "${mjSchema}"."spUpdateRemoteOperation"(p_ID := p_ID_49a8255d8662, p_Name := p_Name_49a8255d8662, p_OperationKey := p_OperationKey_49a8255d8662, p_CategoryID := p_CategoryID_49a8255d8662, p_Description := p_Description_49a8255d8662, p_InputTypeName := p_InputTypeName_49a8255d8662, p_InputTypeDefinition := p_InputTypeDefinition_49a8255d8662, p_InputTypeIsArray := p_InputTypeIsArray_49a8255d8662, p_OutputTypeName := p_OutputTypeName_49a8255d8662, p_OutputTypeDefinition := p_OutputTypeDefinition_49a8255d8662, p_OutputTypeIsArray := p_OutputTypeIsArray_49a8255d8662, p_ExecutionMode := p_ExecutionMode_49a8255d8662, p_RequiredScope := p_RequiredScope_49a8255d8662, p_RequiresSystemUser := p_RequiresSystemUser_49a8255d8662, p_GenerationType := p_GenerationType_49a8255d8662, p_Code := p_Code_49a8255d8662, p_Code_Clear := TRUE, p_CodeApprovalStatus := p_CodeApprovalStatus_49a8255d8662, p_CodeApprovedByUserID := p_CodeApprovedByUserID_49a8255d8662, p_CodeApprovedByUserID_Clear := TRUE, p_CodeApprovedAt := p_CodeApprovedAt_49a8255d8662, p_CodeApprovedAt_Clear := TRUE, p_ContractFingerprint := p_ContractFingerprint_49a8255d8662, p_ContractFingerprint_Clear := TRUE, p_Status := p_Status_49a8255d8662, p_CacheTTLSeconds := p_CacheTTLSeconds_49a8255d8662, p_CacheTTLSeconds_Clear := TRUE, p_TimeoutMS := p_TimeoutMS_49a8255d8662, p_TimeoutMS_Clear := TRUE, p_MaxConcurrency := p_MaxConcurrency_49a8255d8662, p_MaxConcurrency_Clear := TRUE, p_CodeLocked := p_CodeLocked_49a8255d8662, p_CodeComments := p_CodeComments_49a8255d8662, p_CodeComments_Clear := TRUE, p_Libraries := p_Libraries_49a8255d8662, p_Libraries_Clear := TRUE);
    END IF;
  END IF;
END $mj$;

-- Save MJ: Remote Operations (core SP call only)
DO $mj$
DECLARE
  p_ID_371f9a114c0c UUID;
  p_Name_371f9a114c0c VARCHAR(255);
  p_OperationKey_371f9a114c0c VARCHAR(255);
  p_CategoryID_371f9a114c0c UUID;
  p_Description_371f9a114c0c TEXT;
  p_InputTypeName_371f9a114c0c VARCHAR(255);
  p_InputTypeDefinition_371f9a114c0c TEXT;
  p_InputTypeIsArray_371f9a114c0c BOOLEAN;
  p_OutputTypeName_371f9a114c0c VARCHAR(255);
  p_OutputTypeDefinition_371f9a114c0c TEXT;
  p_OutputTypeIsArray_371f9a114c0c BOOLEAN;
  p_ExecutionMode_371f9a114c0c VARCHAR(20);
  p_RequiredScope_371f9a114c0c VARCHAR(255);
  p_RequiresSystemUser_371f9a114c0c BOOLEAN;
  p_GenerationType_371f9a114c0c VARCHAR(20);
  p_Code_371f9a114c0c TEXT;
  p_CodeApprovalStatus_371f9a114c0c VARCHAR(20);
  p_CodeApprovedByUserID_371f9a114c0c UUID;
  p_CodeApprovedAt_371f9a114c0c TIMESTAMPTZ;
  p_ContractFingerprint_371f9a114c0c VARCHAR(100);
  p_Status_371f9a114c0c VARCHAR(20);
  p_CacheTTLSeconds_371f9a114c0c INTEGER;
  p_TimeoutMS_371f9a114c0c INTEGER;
  p_MaxConcurrency_371f9a114c0c INTEGER;
  p_CodeLocked_371f9a114c0c BOOLEAN;
  p_CodeComments_371f9a114c0c TEXT;
  p_Libraries_371f9a114c0c TEXT;
BEGIN
  p_ID_371f9a114c0c := 'B8B91983-F8A1-492B-BD42-882AD4746561';
  p_Name_371f9a114c0c := 'Replay Automation Event';
  p_OperationKey_371f9a114c0c := 'Forms.ReplayAutomationEvent';
  p_CategoryID_371f9a114c0c := (
    SELECT
      "ID"
    FROM
      "${mjSchema}"."RemoteOperationCategory"
    WHERE
      LOWER("Name") = LOWER('Forms')
  );
  p_Description_371f9a114c0c := 'Run a dead-lettered final submit''s automations again. Re-queues one event only while it is DeadLetter and runs it once, now; an event in any other state is refused and nothing is written. A replay reopens only that event''s Dead-lettered: rows, so steps that succeeded never run twice. Needs the forms:write scope.';
  p_InputTypeName_371f9a114c0c := 'FormsReplayAutomationEventInput';
  p_InputTypeDefinition_371f9a114c0c := '/**
 * Input for `Forms.ReplayAutomationEvent` — names one dead-lettered automation event to run again.
 *
 * NO import statements — definitions are emitted verbatim into remote_operations.ts.
 */
export interface FormsReplayAutomationEventInput {
    /** The `FormAutomationEvent` to replay; it must be `DeadLetter`, or the call is refused and nothing is written. */
    FormAutomationEventID: string;
}
';
  p_InputTypeIsArray_371f9a114c0c := FALSE;
  p_OutputTypeName_371f9a114c0c := 'FormsReplayAutomationEventOutput';
  p_OutputTypeDefinition_371f9a114c0c := '/**
 * Output for `Forms.ReplayAutomationEvent`.
 *
 * The event is re-queued, then its response is drained once, now. A replay reopens only that event''s
 * `Dead-lettered: ` run rows, so a step that already succeeded does not run a second time. `Status` is
 * the state the replay WROTE, not the outcome of the run: the caller reloads the response detail to
 * see how the drain ended.
 *
 * NO import statements — definitions are emitted verbatim into remote_operations.ts.
 */
export interface FormsReplayAutomationEventOutput {
    /** The event replayed. */
    FormAutomationEventID: string;
    /** The status the replay wrote: always `Pending`, the re-queued state. */
    Status: ''Pending'';
}
';
  p_OutputTypeIsArray_371f9a114c0c := FALSE;
  p_ExecutionMode_371f9a114c0c := 'Sync';
  p_RequiredScope_371f9a114c0c := 'forms:write';
  p_RequiresSystemUser_371f9a114c0c := FALSE;
  p_GenerationType_371f9a114c0c := 'Manual';
  p_CodeApprovalStatus_371f9a114c0c := 'Approved';
  p_Status_371f9a114c0c := 'Active';
  p_CodeLocked_371f9a114c0c := FALSE;
  IF NOT EXISTS (SELECT 1 FROM "${mjSchema}"."RemoteOperation" WHERE "ID" = p_ID_371f9a114c0c) THEN
    IF EXISTS (
      SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
       WHERE n.nspname = '${mjSchema}' AND p.proname = 'spCreateRemoteOperation'
         AND p.pronargs = 1 AND p.proargtypes[0] = 'jsonb'::regtype
    ) THEN
      PERFORM "${mjSchema}"."spCreateRemoteOperation"(p_data := jsonb_build_object(
    'ID', p_ID_371f9a114c0c,
    'Name', p_Name_371f9a114c0c,
    'OperationKey', p_OperationKey_371f9a114c0c,
    'CategoryID', p_CategoryID_371f9a114c0c,
    'Description', p_Description_371f9a114c0c,
    'InputTypeName', p_InputTypeName_371f9a114c0c,
    'InputTypeDefinition', p_InputTypeDefinition_371f9a114c0c,
    'InputTypeIsArray', p_InputTypeIsArray_371f9a114c0c,
    'OutputTypeName', p_OutputTypeName_371f9a114c0c,
    'OutputTypeDefinition', p_OutputTypeDefinition_371f9a114c0c,
    'OutputTypeIsArray', p_OutputTypeIsArray_371f9a114c0c,
    'ExecutionMode', p_ExecutionMode_371f9a114c0c,
    'RequiredScope', p_RequiredScope_371f9a114c0c,
    'RequiresSystemUser', p_RequiresSystemUser_371f9a114c0c,
    'GenerationType', p_GenerationType_371f9a114c0c,
    'Code', p_Code_371f9a114c0c,
    'CodeApprovalStatus', p_CodeApprovalStatus_371f9a114c0c,
    'CodeApprovedByUserID', p_CodeApprovedByUserID_371f9a114c0c,
    'CodeApprovedAt', p_CodeApprovedAt_371f9a114c0c,
    'ContractFingerprint', p_ContractFingerprint_371f9a114c0c,
    'Status', p_Status_371f9a114c0c,
    'CacheTTLSeconds', p_CacheTTLSeconds_371f9a114c0c,
    'TimeoutMS', p_TimeoutMS_371f9a114c0c,
    'MaxConcurrency', p_MaxConcurrency_371f9a114c0c,
    'CodeLocked', p_CodeLocked_371f9a114c0c,
    'CodeComments', p_CodeComments_371f9a114c0c,
    'Libraries', p_Libraries_371f9a114c0c
  ));
    ELSE
      PERFORM "${mjSchema}"."spCreateRemoteOperation"(p_ID := p_ID_371f9a114c0c, p_Name := p_Name_371f9a114c0c, p_OperationKey := p_OperationKey_371f9a114c0c, p_CategoryID := p_CategoryID_371f9a114c0c, p_Description := p_Description_371f9a114c0c, p_InputTypeName := p_InputTypeName_371f9a114c0c, p_InputTypeDefinition := p_InputTypeDefinition_371f9a114c0c, p_InputTypeIsArray := p_InputTypeIsArray_371f9a114c0c, p_OutputTypeName := p_OutputTypeName_371f9a114c0c, p_OutputTypeDefinition := p_OutputTypeDefinition_371f9a114c0c, p_OutputTypeIsArray := p_OutputTypeIsArray_371f9a114c0c, p_ExecutionMode := p_ExecutionMode_371f9a114c0c, p_RequiredScope := p_RequiredScope_371f9a114c0c, p_RequiresSystemUser := p_RequiresSystemUser_371f9a114c0c, p_GenerationType := p_GenerationType_371f9a114c0c, p_Code := p_Code_371f9a114c0c, p_Code_Clear := TRUE, p_CodeApprovalStatus := p_CodeApprovalStatus_371f9a114c0c, p_CodeApprovedByUserID := p_CodeApprovedByUserID_371f9a114c0c, p_CodeApprovedByUserID_Clear := TRUE, p_CodeApprovedAt := p_CodeApprovedAt_371f9a114c0c, p_CodeApprovedAt_Clear := TRUE, p_ContractFingerprint := p_ContractFingerprint_371f9a114c0c, p_ContractFingerprint_Clear := TRUE, p_Status := p_Status_371f9a114c0c, p_CacheTTLSeconds := p_CacheTTLSeconds_371f9a114c0c, p_CacheTTLSeconds_Clear := TRUE, p_TimeoutMS := p_TimeoutMS_371f9a114c0c, p_TimeoutMS_Clear := TRUE, p_MaxConcurrency := p_MaxConcurrency_371f9a114c0c, p_MaxConcurrency_Clear := TRUE, p_CodeLocked := p_CodeLocked_371f9a114c0c, p_CodeComments := p_CodeComments_371f9a114c0c, p_CodeComments_Clear := TRUE, p_Libraries := p_Libraries_371f9a114c0c, p_Libraries_Clear := TRUE);
    END IF;
  ELSE
    IF EXISTS (
      SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
       WHERE n.nspname = '${mjSchema}' AND p.proname = 'spUpdateRemoteOperation'
         AND p.pronargs = 1 AND p.proargtypes[0] = 'jsonb'::regtype
    ) THEN
      PERFORM "${mjSchema}"."spUpdateRemoteOperation"(p_data := jsonb_build_object(
    'ID', p_ID_371f9a114c0c,
    'Name', p_Name_371f9a114c0c,
    'OperationKey', p_OperationKey_371f9a114c0c,
    'CategoryID', p_CategoryID_371f9a114c0c,
    'Description', p_Description_371f9a114c0c,
    'InputTypeName', p_InputTypeName_371f9a114c0c,
    'InputTypeDefinition', p_InputTypeDefinition_371f9a114c0c,
    'InputTypeIsArray', p_InputTypeIsArray_371f9a114c0c,
    'OutputTypeName', p_OutputTypeName_371f9a114c0c,
    'OutputTypeDefinition', p_OutputTypeDefinition_371f9a114c0c,
    'OutputTypeIsArray', p_OutputTypeIsArray_371f9a114c0c,
    'ExecutionMode', p_ExecutionMode_371f9a114c0c,
    'RequiredScope', p_RequiredScope_371f9a114c0c,
    'RequiresSystemUser', p_RequiresSystemUser_371f9a114c0c,
    'GenerationType', p_GenerationType_371f9a114c0c,
    'Code', p_Code_371f9a114c0c,
    'CodeApprovalStatus', p_CodeApprovalStatus_371f9a114c0c,
    'CodeApprovedByUserID', p_CodeApprovedByUserID_371f9a114c0c,
    'CodeApprovedAt', p_CodeApprovedAt_371f9a114c0c,
    'ContractFingerprint', p_ContractFingerprint_371f9a114c0c,
    'Status', p_Status_371f9a114c0c,
    'CacheTTLSeconds', p_CacheTTLSeconds_371f9a114c0c,
    'TimeoutMS', p_TimeoutMS_371f9a114c0c,
    'MaxConcurrency', p_MaxConcurrency_371f9a114c0c,
    'CodeLocked', p_CodeLocked_371f9a114c0c,
    'CodeComments', p_CodeComments_371f9a114c0c,
    'Libraries', p_Libraries_371f9a114c0c
  ));
    ELSE
      PERFORM "${mjSchema}"."spUpdateRemoteOperation"(p_ID := p_ID_371f9a114c0c, p_Name := p_Name_371f9a114c0c, p_OperationKey := p_OperationKey_371f9a114c0c, p_CategoryID := p_CategoryID_371f9a114c0c, p_Description := p_Description_371f9a114c0c, p_InputTypeName := p_InputTypeName_371f9a114c0c, p_InputTypeDefinition := p_InputTypeDefinition_371f9a114c0c, p_InputTypeIsArray := p_InputTypeIsArray_371f9a114c0c, p_OutputTypeName := p_OutputTypeName_371f9a114c0c, p_OutputTypeDefinition := p_OutputTypeDefinition_371f9a114c0c, p_OutputTypeIsArray := p_OutputTypeIsArray_371f9a114c0c, p_ExecutionMode := p_ExecutionMode_371f9a114c0c, p_RequiredScope := p_RequiredScope_371f9a114c0c, p_RequiresSystemUser := p_RequiresSystemUser_371f9a114c0c, p_GenerationType := p_GenerationType_371f9a114c0c, p_Code := p_Code_371f9a114c0c, p_Code_Clear := TRUE, p_CodeApprovalStatus := p_CodeApprovalStatus_371f9a114c0c, p_CodeApprovedByUserID := p_CodeApprovedByUserID_371f9a114c0c, p_CodeApprovedByUserID_Clear := TRUE, p_CodeApprovedAt := p_CodeApprovedAt_371f9a114c0c, p_CodeApprovedAt_Clear := TRUE, p_ContractFingerprint := p_ContractFingerprint_371f9a114c0c, p_ContractFingerprint_Clear := TRUE, p_Status := p_Status_371f9a114c0c, p_CacheTTLSeconds := p_CacheTTLSeconds_371f9a114c0c, p_CacheTTLSeconds_Clear := TRUE, p_TimeoutMS := p_TimeoutMS_371f9a114c0c, p_TimeoutMS_Clear := TRUE, p_MaxConcurrency := p_MaxConcurrency_371f9a114c0c, p_MaxConcurrency_Clear := TRUE, p_CodeLocked := p_CodeLocked_371f9a114c0c, p_CodeComments := p_CodeComments_371f9a114c0c, p_CodeComments_Clear := TRUE, p_Libraries := p_Libraries_371f9a114c0c, p_Libraries_Clear := TRUE);
    END IF;
  END IF;
END $mj$;

-- Save MJ: Remote Operations (core SP call only)
DO $mj$
DECLARE
  p_ID_67c7b27443b3 UUID;
  p_Name_67c7b27443b3 VARCHAR(255);
  p_OperationKey_67c7b27443b3 VARCHAR(255);
  p_CategoryID_67c7b27443b3 UUID;
  p_Description_67c7b27443b3 TEXT;
  p_InputTypeName_67c7b27443b3 VARCHAR(255);
  p_InputTypeDefinition_67c7b27443b3 TEXT;
  p_InputTypeIsArray_67c7b27443b3 BOOLEAN;
  p_OutputTypeName_67c7b27443b3 VARCHAR(255);
  p_OutputTypeDefinition_67c7b27443b3 TEXT;
  p_OutputTypeIsArray_67c7b27443b3 BOOLEAN;
  p_ExecutionMode_67c7b27443b3 VARCHAR(20);
  p_RequiredScope_67c7b27443b3 VARCHAR(255);
  p_RequiresSystemUser_67c7b27443b3 BOOLEAN;
  p_GenerationType_67c7b27443b3 VARCHAR(20);
  p_Code_67c7b27443b3 TEXT;
  p_CodeApprovalStatus_67c7b27443b3 VARCHAR(20);
  p_CodeApprovedByUserID_67c7b27443b3 UUID;
  p_CodeApprovedAt_67c7b27443b3 TIMESTAMPTZ;
  p_ContractFingerprint_67c7b27443b3 VARCHAR(100);
  p_Status_67c7b27443b3 VARCHAR(20);
  p_CacheTTLSeconds_67c7b27443b3 INTEGER;
  p_TimeoutMS_67c7b27443b3 INTEGER;
  p_MaxConcurrency_67c7b27443b3 INTEGER;
  p_CodeLocked_67c7b27443b3 BOOLEAN;
  p_CodeComments_67c7b27443b3 TEXT;
  p_Libraries_67c7b27443b3 TEXT;
BEGIN
  p_ID_67c7b27443b3 := '00DC6D34-937F-48C2-9AA8-34DC06468A38';
  p_Name_67c7b27443b3 := 'Get Respondent Form';
  p_OperationKey_67c7b27443b3 := 'Forms.GetRespondentForm';
  p_CategoryID_67c7b27443b3 := (
    SELECT
      "ID"
    FROM
      "${mjSchema}"."RemoteOperationCategory"
    WHERE
      LOWER("Name") = LOWER('Forms')
  );
  p_Description_67c7b27443b3 := 'What an anonymous respondent loads to render a form: an allowlisted projection of the published definition (no answer key, ending screens, knockout conditions, automations or quota), the resume snapshot for a resumed draft, and the captcha flag. Authorized only for a magic-link session scoped to the slug''s distribution. No RequiredScope: its Authorize() admits only a magic-link session scoped to the link, which is never an API key, so an API-key scope would gate nothing.';
  p_InputTypeName_67c7b27443b3 := 'FormsGetRespondentFormInput';
  p_InputTypeDefinition_67c7b27443b3 := '/**
 * Input for `Forms.GetRespondentForm`: what an anonymous respondent loads to render a form.
 *
 * Authorized only for a magic-link session scoped to the distribution the slug resolves to (or, on a
 * resume, to the response being resumed).
 *
 * NO import statements — definitions are emitted verbatim into remote_operations.ts.
 */
export interface FormsGetRespondentFormInput {
    /** The share link''s slug (the `/f/:slug` path segment). */
    Slug: string;
}
';
  p_InputTypeIsArray_67c7b27443b3 := FALSE;
  p_OutputTypeName_67c7b27443b3 := 'FormsGetRespondentFormOutput';
  p_OutputTypeDefinition_67c7b27443b3 := '/**
 * Output for `Forms.GetRespondentForm`.
 *
 * The definition is an ALLOWLIST projection of the published snapshot, built field by field
 * (`toRespondentDefinition` in the contracts): it carries what is needed to render and to validate
 * client-side, and never the answer key, the ending screens, score or knockout conditions, the
 * automations, the quota or the redirect URL. It travels as JSON text so this contract does not
 * duplicate, and then drift from, the contracts tree; the widget parses it with the contracts zod
 * schema.
 *
 * NO import statements — definitions are emitted verbatim into remote_operations.ts.
 */
export interface FormsGetRespondentFormOutput {
    /** The Published version being served. Sent back on every `Forms.SaveResponse` to pin the response. */
    FormVersionID: string;
    /** JSON text of the `RespondentFormDefinition`: name, render mode, welcome screen, pages, questions, options, rules, style tokens. */
    DefinitionJSON: string;
    /** JSON text of a `ResumeSnapshot` when this session is scoped to one draft response; `null` for an ordinary public-link session. */
    ResumeJSON: string | null;
    /** Whether a final submit must carry a Turnstile token. */
    CaptchaRequired: boolean;
}
';
  p_OutputTypeIsArray_67c7b27443b3 := FALSE;
  p_ExecutionMode_67c7b27443b3 := 'Sync';
  p_RequiresSystemUser_67c7b27443b3 := FALSE;
  p_GenerationType_67c7b27443b3 := 'Manual';
  p_CodeApprovalStatus_67c7b27443b3 := 'Approved';
  p_Status_67c7b27443b3 := 'Active';
  p_CodeLocked_67c7b27443b3 := FALSE;
  IF NOT EXISTS (SELECT 1 FROM "${mjSchema}"."RemoteOperation" WHERE "ID" = p_ID_67c7b27443b3) THEN
    IF EXISTS (
      SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
       WHERE n.nspname = '${mjSchema}' AND p.proname = 'spCreateRemoteOperation'
         AND p.pronargs = 1 AND p.proargtypes[0] = 'jsonb'::regtype
    ) THEN
      PERFORM "${mjSchema}"."spCreateRemoteOperation"(p_data := jsonb_build_object(
    'ID', p_ID_67c7b27443b3,
    'Name', p_Name_67c7b27443b3,
    'OperationKey', p_OperationKey_67c7b27443b3,
    'CategoryID', p_CategoryID_67c7b27443b3,
    'Description', p_Description_67c7b27443b3,
    'InputTypeName', p_InputTypeName_67c7b27443b3,
    'InputTypeDefinition', p_InputTypeDefinition_67c7b27443b3,
    'InputTypeIsArray', p_InputTypeIsArray_67c7b27443b3,
    'OutputTypeName', p_OutputTypeName_67c7b27443b3,
    'OutputTypeDefinition', p_OutputTypeDefinition_67c7b27443b3,
    'OutputTypeIsArray', p_OutputTypeIsArray_67c7b27443b3,
    'ExecutionMode', p_ExecutionMode_67c7b27443b3,
    'RequiredScope', p_RequiredScope_67c7b27443b3,
    'RequiresSystemUser', p_RequiresSystemUser_67c7b27443b3,
    'GenerationType', p_GenerationType_67c7b27443b3,
    'Code', p_Code_67c7b27443b3,
    'CodeApprovalStatus', p_CodeApprovalStatus_67c7b27443b3,
    'CodeApprovedByUserID', p_CodeApprovedByUserID_67c7b27443b3,
    'CodeApprovedAt', p_CodeApprovedAt_67c7b27443b3,
    'ContractFingerprint', p_ContractFingerprint_67c7b27443b3,
    'Status', p_Status_67c7b27443b3,
    'CacheTTLSeconds', p_CacheTTLSeconds_67c7b27443b3,
    'TimeoutMS', p_TimeoutMS_67c7b27443b3,
    'MaxConcurrency', p_MaxConcurrency_67c7b27443b3,
    'CodeLocked', p_CodeLocked_67c7b27443b3,
    'CodeComments', p_CodeComments_67c7b27443b3,
    'Libraries', p_Libraries_67c7b27443b3
  ));
    ELSE
      PERFORM "${mjSchema}"."spCreateRemoteOperation"(p_ID := p_ID_67c7b27443b3, p_Name := p_Name_67c7b27443b3, p_OperationKey := p_OperationKey_67c7b27443b3, p_CategoryID := p_CategoryID_67c7b27443b3, p_Description := p_Description_67c7b27443b3, p_InputTypeName := p_InputTypeName_67c7b27443b3, p_InputTypeDefinition := p_InputTypeDefinition_67c7b27443b3, p_InputTypeIsArray := p_InputTypeIsArray_67c7b27443b3, p_OutputTypeName := p_OutputTypeName_67c7b27443b3, p_OutputTypeDefinition := p_OutputTypeDefinition_67c7b27443b3, p_OutputTypeIsArray := p_OutputTypeIsArray_67c7b27443b3, p_ExecutionMode := p_ExecutionMode_67c7b27443b3, p_RequiredScope := p_RequiredScope_67c7b27443b3, p_RequiredScope_Clear := TRUE, p_RequiresSystemUser := p_RequiresSystemUser_67c7b27443b3, p_GenerationType := p_GenerationType_67c7b27443b3, p_Code := p_Code_67c7b27443b3, p_Code_Clear := TRUE, p_CodeApprovalStatus := p_CodeApprovalStatus_67c7b27443b3, p_CodeApprovedByUserID := p_CodeApprovedByUserID_67c7b27443b3, p_CodeApprovedByUserID_Clear := TRUE, p_CodeApprovedAt := p_CodeApprovedAt_67c7b27443b3, p_CodeApprovedAt_Clear := TRUE, p_ContractFingerprint := p_ContractFingerprint_67c7b27443b3, p_ContractFingerprint_Clear := TRUE, p_Status := p_Status_67c7b27443b3, p_CacheTTLSeconds := p_CacheTTLSeconds_67c7b27443b3, p_CacheTTLSeconds_Clear := TRUE, p_TimeoutMS := p_TimeoutMS_67c7b27443b3, p_TimeoutMS_Clear := TRUE, p_MaxConcurrency := p_MaxConcurrency_67c7b27443b3, p_MaxConcurrency_Clear := TRUE, p_CodeLocked := p_CodeLocked_67c7b27443b3, p_CodeComments := p_CodeComments_67c7b27443b3, p_CodeComments_Clear := TRUE, p_Libraries := p_Libraries_67c7b27443b3, p_Libraries_Clear := TRUE);
    END IF;
  ELSE
    IF EXISTS (
      SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
       WHERE n.nspname = '${mjSchema}' AND p.proname = 'spUpdateRemoteOperation'
         AND p.pronargs = 1 AND p.proargtypes[0] = 'jsonb'::regtype
    ) THEN
      PERFORM "${mjSchema}"."spUpdateRemoteOperation"(p_data := jsonb_build_object(
    'ID', p_ID_67c7b27443b3,
    'Name', p_Name_67c7b27443b3,
    'OperationKey', p_OperationKey_67c7b27443b3,
    'CategoryID', p_CategoryID_67c7b27443b3,
    'Description', p_Description_67c7b27443b3,
    'InputTypeName', p_InputTypeName_67c7b27443b3,
    'InputTypeDefinition', p_InputTypeDefinition_67c7b27443b3,
    'InputTypeIsArray', p_InputTypeIsArray_67c7b27443b3,
    'OutputTypeName', p_OutputTypeName_67c7b27443b3,
    'OutputTypeDefinition', p_OutputTypeDefinition_67c7b27443b3,
    'OutputTypeIsArray', p_OutputTypeIsArray_67c7b27443b3,
    'ExecutionMode', p_ExecutionMode_67c7b27443b3,
    'RequiredScope', p_RequiredScope_67c7b27443b3,
    'RequiresSystemUser', p_RequiresSystemUser_67c7b27443b3,
    'GenerationType', p_GenerationType_67c7b27443b3,
    'Code', p_Code_67c7b27443b3,
    'CodeApprovalStatus', p_CodeApprovalStatus_67c7b27443b3,
    'CodeApprovedByUserID', p_CodeApprovedByUserID_67c7b27443b3,
    'CodeApprovedAt', p_CodeApprovedAt_67c7b27443b3,
    'ContractFingerprint', p_ContractFingerprint_67c7b27443b3,
    'Status', p_Status_67c7b27443b3,
    'CacheTTLSeconds', p_CacheTTLSeconds_67c7b27443b3,
    'TimeoutMS', p_TimeoutMS_67c7b27443b3,
    'MaxConcurrency', p_MaxConcurrency_67c7b27443b3,
    'CodeLocked', p_CodeLocked_67c7b27443b3,
    'CodeComments', p_CodeComments_67c7b27443b3,
    'Libraries', p_Libraries_67c7b27443b3
  ));
    ELSE
      PERFORM "${mjSchema}"."spUpdateRemoteOperation"(p_ID := p_ID_67c7b27443b3, p_Name := p_Name_67c7b27443b3, p_OperationKey := p_OperationKey_67c7b27443b3, p_CategoryID := p_CategoryID_67c7b27443b3, p_Description := p_Description_67c7b27443b3, p_InputTypeName := p_InputTypeName_67c7b27443b3, p_InputTypeDefinition := p_InputTypeDefinition_67c7b27443b3, p_InputTypeIsArray := p_InputTypeIsArray_67c7b27443b3, p_OutputTypeName := p_OutputTypeName_67c7b27443b3, p_OutputTypeDefinition := p_OutputTypeDefinition_67c7b27443b3, p_OutputTypeIsArray := p_OutputTypeIsArray_67c7b27443b3, p_ExecutionMode := p_ExecutionMode_67c7b27443b3, p_RequiredScope := p_RequiredScope_67c7b27443b3, p_RequiredScope_Clear := TRUE, p_RequiresSystemUser := p_RequiresSystemUser_67c7b27443b3, p_GenerationType := p_GenerationType_67c7b27443b3, p_Code := p_Code_67c7b27443b3, p_Code_Clear := TRUE, p_CodeApprovalStatus := p_CodeApprovalStatus_67c7b27443b3, p_CodeApprovedByUserID := p_CodeApprovedByUserID_67c7b27443b3, p_CodeApprovedByUserID_Clear := TRUE, p_CodeApprovedAt := p_CodeApprovedAt_67c7b27443b3, p_CodeApprovedAt_Clear := TRUE, p_ContractFingerprint := p_ContractFingerprint_67c7b27443b3, p_ContractFingerprint_Clear := TRUE, p_Status := p_Status_67c7b27443b3, p_CacheTTLSeconds := p_CacheTTLSeconds_67c7b27443b3, p_CacheTTLSeconds_Clear := TRUE, p_TimeoutMS := p_TimeoutMS_67c7b27443b3, p_TimeoutMS_Clear := TRUE, p_MaxConcurrency := p_MaxConcurrency_67c7b27443b3, p_MaxConcurrency_Clear := TRUE, p_CodeLocked := p_CodeLocked_67c7b27443b3, p_CodeComments := p_CodeComments_67c7b27443b3, p_CodeComments_Clear := TRUE, p_Libraries := p_Libraries_67c7b27443b3, p_Libraries_Clear := TRUE);
    END IF;
  END IF;
END $mj$;

-- Save MJ: Remote Operations (core SP call only)
DO $mj$
DECLARE
  p_ID_c0f0a489b7a8 UUID;
  p_Name_c0f0a489b7a8 VARCHAR(255);
  p_OperationKey_c0f0a489b7a8 VARCHAR(255);
  p_CategoryID_c0f0a489b7a8 UUID;
  p_Description_c0f0a489b7a8 TEXT;
  p_InputTypeName_c0f0a489b7a8 VARCHAR(255);
  p_InputTypeDefinition_c0f0a489b7a8 TEXT;
  p_InputTypeIsArray_c0f0a489b7a8 BOOLEAN;
  p_OutputTypeName_c0f0a489b7a8 VARCHAR(255);
  p_OutputTypeDefinition_c0f0a489b7a8 TEXT;
  p_OutputTypeIsArray_c0f0a489b7a8 BOOLEAN;
  p_ExecutionMode_c0f0a489b7a8 VARCHAR(20);
  p_RequiredScope_c0f0a489b7a8 VARCHAR(255);
  p_RequiresSystemUser_c0f0a489b7a8 BOOLEAN;
  p_GenerationType_c0f0a489b7a8 VARCHAR(20);
  p_Code_c0f0a489b7a8 TEXT;
  p_CodeApprovalStatus_c0f0a489b7a8 VARCHAR(20);
  p_CodeApprovedByUserID_c0f0a489b7a8 UUID;
  p_CodeApprovedAt_c0f0a489b7a8 TIMESTAMPTZ;
  p_ContractFingerprint_c0f0a489b7a8 VARCHAR(100);
  p_Status_c0f0a489b7a8 VARCHAR(20);
  p_CacheTTLSeconds_c0f0a489b7a8 INTEGER;
  p_TimeoutMS_c0f0a489b7a8 INTEGER;
  p_MaxConcurrency_c0f0a489b7a8 INTEGER;
  p_CodeLocked_c0f0a489b7a8 BOOLEAN;
  p_CodeComments_c0f0a489b7a8 TEXT;
  p_Libraries_c0f0a489b7a8 TEXT;
BEGIN
  p_ID_c0f0a489b7a8 := '8D4E68A9-73CA-4C10-95F1-A8BD76806E58';
  p_Name_c0f0a489b7a8 := 'Save Response';
  p_OperationKey_c0f0a489b7a8 := 'Forms.SaveResponse';
  p_CategoryID_c0f0a489b7a8 := (
    SELECT
      "ID"
    FROM
      "${mjSchema}"."RemoteOperationCategory"
    WHERE
      LOWER("Name") = LOWER('Forms')
  );
  p_Description_c0f0a489b7a8 := 'Every respondent write, partial autosave and final submit alike. Validates and settles visibility with the contracts rules, enforces the quota atomically, writes the response and answers and, on a final submit, enqueues the on-submit automations in the same transaction. The server decides whether the form has ended and which ending screen shows. No RequiredScope: its Authorize() admits only a magic-link session scoped to the link, which is never an API key, so an API-key scope would gate nothing.';
  p_InputTypeName_c0f0a489b7a8 := 'FormsSaveResponseInput';
  p_InputTypeDefinition_c0f0a489b7a8 := '/**
 * Input for `Forms.SaveResponse`: every respondent write, partial autosave and final submit alike.
 *
 * Carries everything the retired `SubmitFormResponse` mutation accepted (`FormSubmissionInputType`),
 * renamed to PascalCase: `distributionSlug` is `Slug`, `formVersionId` is `FormVersionID`,
 * `partial` is `Mode`, `responseId` is `ClientResponseID`, and the answer fields keep their meaning.
 *
 * NO import statements — definitions are emitted verbatim into remote_operations.ts.
 */

/**
 * One answer. Exactly one typed value (or JSONValue) is expected per question, matching the
 * `FormResponseAnswer` typed-column layout; absent and `null` both mean "this answer does not use
 * this column", because a client may send an explicit `null` for any of them.
 */
export interface FormsAnswerInput {
    /** The question answered. Unknown questions are refused. */
    QuestionID: string;
    /** Text and single-choice answers. */
    TextValue?: string | null;
    /** Number, rating and NPS answers. */
    NumericValue?: number | null;
    /** Date answers, ISO-8601. */
    DateValue?: string | null;
    /** Yes/no and consent answers. */
    BooleanValue?: boolean | null;
    /** JSON text for multi-select and other structured answers (a JSON array of values for multi-select). */
    JSONValue?: string | null;
    /** The uploaded file''s `MJ: Files` id for a file answer; proved against the upload ledger for this link and ClientResponseID. */
    FileID?: string | null;
}

/** Lightweight client telemetry; the IP hash is derived server-side and never sent. */
export interface FormsClientMeta {
    /** `document.referrer` of the embedding page. */
    Referrer?: string;
    /** The browser''s user agent. */
    UserAgent?: string;
}

export interface FormsSaveResponseInput {
    /** The share link''s slug; resolves the distribution, form and published version. */
    Slug: string;
    /** Echoed from `Forms.GetRespondentForm`; pins the response to the version the respondent saw. */
    FormVersionID: string;
    /** `partial` banks a Partial draft (and may end it on a knockout); `final` submits it as Complete. */
    Mode: ''partial'' | ''final'';
    /** Client-minted v4 UUID, stable across every save of one sitting: adopted as the response''s primary key and the idempotency key. */
    ClientResponseID: string;
    /** ISO-8601 instant the respondent began; kept from the first save on later ones. */
    StartedAt?: string;
    /** Cloudflare Turnstile token; required on a final submit when the form or link has captcha on. */
    TurnstileToken?: string;
    /** Client telemetry. */
    ClientMeta?: FormsClientMeta;
    /** Every answer the respondent currently has; the server reconciles stored answers to this set. */
    Answers: FormsAnswerInput[];
}
';
  p_InputTypeIsArray_c0f0a489b7a8 := FALSE;
  p_OutputTypeName_c0f0a489b7a8 := 'FormsSaveResponseOutput';
  p_OutputTypeDefinition_c0f0a489b7a8 := '/**
 * Output for `Forms.SaveResponse`.
 *
 * Carries every field the retired `SubmitFormResponse` result had (`FormSubmissionResult`), in
 * PascalCase, plus the server-resolved outcome. The SERVER now decides whether the form ends and
 * which ending shows: a partial save that trips a knockout returns `ended` with the disqualification
 * screen, and a final submit returns the matched ending. The widget no longer evaluates scoring or
 * ending rules on the live path, because the respondent never receives them.
 *
 * A refusal the respondent can act on (validation, captcha, quota, a closed link) is a RESULT with
 * `Success: false` and Errors, not a thrown error; a thrown error is a failure of the system.
 *
 * NO import statements — definitions are emitted verbatim into remote_operations.ts.
 */

/** One social link under an ending screen. */
export interface FormsEndingSocialLink {
    /** A `SocialPlatformId` from the contracts; a platform the widget cannot draw is skipped. */
    Platform: string;
    /** The link target. */
    URL: string;
}

/** The ending screen the server chose, with the content the widget renders. */
export interface FormsRespondentEnding {
    /** The `MJ_BizApps_Forms: Form Screens` row. */
    ID: string;
    /** Headline. */
    Title: string;
    /** Body copy under the title; plain text. `null` when none. */
    Body: string | null;
    /** The single button''s label. `null`: the widget''s default. */
    ButtonLabel: string | null;
    /** Image above the title, possibly a `/forms/asset/<id>` path relative to the API base. `null` when none. */
    MediaURL: string | null;
    /** Where to send the respondent instead of showing the screen; already checked safe. `null` when none. */
    RedirectURL: string | null;
    /** Social links shown under the message. Empty when none. */
    SocialLinks: FormsEndingSocialLink[];
    /** True when this ending is a knockout (the response is stored as Disqualified). */
    IsDisqualification: boolean;
}

/** A validation or processing error, tied to a question when it is about one. */
export interface FormsFieldError {
    /** The question the error is about; `null` for a form-level refusal (captcha, quota, closed link). */
    QuestionID: string | null;
    /** What to show the respondent. */
    Message: string;
}

export interface FormsSaveResponseOutput {
    /** Whether the save was accepted. `false` means nothing was stored and Errors says why. */
    Success: boolean;
    /** The response row written (equal to the input''s ClientResponseID once adopted); `null` when nothing was stored. */
    ResponseID: string | null;
    /** The stored status (the `FormResponse.Status` CHECK values); `null` when nothing was stored. */
    Status: ''Complete'' | ''Disqualified'' | ''Partial'' | null;
    /** `continue`: keep answering. `ended`: show the final screen (a final submit, or a knockout on a partial save). */
    Outcome: ''continue'' | ''ended'';
    /** The ending screen to show when Outcome is `ended` and an ending screen matched; absent otherwise. */
    Ending?: FormsRespondentEnding;
    /** Resolved confirmation text when ended with no redirect: the ending''s body, else the form''s confirmation message. */
    ConfirmationMessage?: string;
    /** Resolved, safety-checked redirect when ended: the ending''s, else the form-wide fallback. */
    RedirectURL?: string;
    /** Why the save was refused, or problems with individual answers. Empty on success. */
    Errors: FormsFieldError[];
}
';
  p_OutputTypeIsArray_c0f0a489b7a8 := FALSE;
  p_ExecutionMode_c0f0a489b7a8 := 'Sync';
  p_RequiresSystemUser_c0f0a489b7a8 := FALSE;
  p_GenerationType_c0f0a489b7a8 := 'Manual';
  p_CodeApprovalStatus_c0f0a489b7a8 := 'Approved';
  p_Status_c0f0a489b7a8 := 'Active';
  p_CodeLocked_c0f0a489b7a8 := FALSE;
  IF NOT EXISTS (SELECT 1 FROM "${mjSchema}"."RemoteOperation" WHERE "ID" = p_ID_c0f0a489b7a8) THEN
    IF EXISTS (
      SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
       WHERE n.nspname = '${mjSchema}' AND p.proname = 'spCreateRemoteOperation'
         AND p.pronargs = 1 AND p.proargtypes[0] = 'jsonb'::regtype
    ) THEN
      PERFORM "${mjSchema}"."spCreateRemoteOperation"(p_data := jsonb_build_object(
    'ID', p_ID_c0f0a489b7a8,
    'Name', p_Name_c0f0a489b7a8,
    'OperationKey', p_OperationKey_c0f0a489b7a8,
    'CategoryID', p_CategoryID_c0f0a489b7a8,
    'Description', p_Description_c0f0a489b7a8,
    'InputTypeName', p_InputTypeName_c0f0a489b7a8,
    'InputTypeDefinition', p_InputTypeDefinition_c0f0a489b7a8,
    'InputTypeIsArray', p_InputTypeIsArray_c0f0a489b7a8,
    'OutputTypeName', p_OutputTypeName_c0f0a489b7a8,
    'OutputTypeDefinition', p_OutputTypeDefinition_c0f0a489b7a8,
    'OutputTypeIsArray', p_OutputTypeIsArray_c0f0a489b7a8,
    'ExecutionMode', p_ExecutionMode_c0f0a489b7a8,
    'RequiredScope', p_RequiredScope_c0f0a489b7a8,
    'RequiresSystemUser', p_RequiresSystemUser_c0f0a489b7a8,
    'GenerationType', p_GenerationType_c0f0a489b7a8,
    'Code', p_Code_c0f0a489b7a8,
    'CodeApprovalStatus', p_CodeApprovalStatus_c0f0a489b7a8,
    'CodeApprovedByUserID', p_CodeApprovedByUserID_c0f0a489b7a8,
    'CodeApprovedAt', p_CodeApprovedAt_c0f0a489b7a8,
    'ContractFingerprint', p_ContractFingerprint_c0f0a489b7a8,
    'Status', p_Status_c0f0a489b7a8,
    'CacheTTLSeconds', p_CacheTTLSeconds_c0f0a489b7a8,
    'TimeoutMS', p_TimeoutMS_c0f0a489b7a8,
    'MaxConcurrency', p_MaxConcurrency_c0f0a489b7a8,
    'CodeLocked', p_CodeLocked_c0f0a489b7a8,
    'CodeComments', p_CodeComments_c0f0a489b7a8,
    'Libraries', p_Libraries_c0f0a489b7a8
  ));
    ELSE
      PERFORM "${mjSchema}"."spCreateRemoteOperation"(p_ID := p_ID_c0f0a489b7a8, p_Name := p_Name_c0f0a489b7a8, p_OperationKey := p_OperationKey_c0f0a489b7a8, p_CategoryID := p_CategoryID_c0f0a489b7a8, p_Description := p_Description_c0f0a489b7a8, p_InputTypeName := p_InputTypeName_c0f0a489b7a8, p_InputTypeDefinition := p_InputTypeDefinition_c0f0a489b7a8, p_InputTypeIsArray := p_InputTypeIsArray_c0f0a489b7a8, p_OutputTypeName := p_OutputTypeName_c0f0a489b7a8, p_OutputTypeDefinition := p_OutputTypeDefinition_c0f0a489b7a8, p_OutputTypeIsArray := p_OutputTypeIsArray_c0f0a489b7a8, p_ExecutionMode := p_ExecutionMode_c0f0a489b7a8, p_RequiredScope := p_RequiredScope_c0f0a489b7a8, p_RequiredScope_Clear := TRUE, p_RequiresSystemUser := p_RequiresSystemUser_c0f0a489b7a8, p_GenerationType := p_GenerationType_c0f0a489b7a8, p_Code := p_Code_c0f0a489b7a8, p_Code_Clear := TRUE, p_CodeApprovalStatus := p_CodeApprovalStatus_c0f0a489b7a8, p_CodeApprovedByUserID := p_CodeApprovedByUserID_c0f0a489b7a8, p_CodeApprovedByUserID_Clear := TRUE, p_CodeApprovedAt := p_CodeApprovedAt_c0f0a489b7a8, p_CodeApprovedAt_Clear := TRUE, p_ContractFingerprint := p_ContractFingerprint_c0f0a489b7a8, p_ContractFingerprint_Clear := TRUE, p_Status := p_Status_c0f0a489b7a8, p_CacheTTLSeconds := p_CacheTTLSeconds_c0f0a489b7a8, p_CacheTTLSeconds_Clear := TRUE, p_TimeoutMS := p_TimeoutMS_c0f0a489b7a8, p_TimeoutMS_Clear := TRUE, p_MaxConcurrency := p_MaxConcurrency_c0f0a489b7a8, p_MaxConcurrency_Clear := TRUE, p_CodeLocked := p_CodeLocked_c0f0a489b7a8, p_CodeComments := p_CodeComments_c0f0a489b7a8, p_CodeComments_Clear := TRUE, p_Libraries := p_Libraries_c0f0a489b7a8, p_Libraries_Clear := TRUE);
    END IF;
  ELSE
    IF EXISTS (
      SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
       WHERE n.nspname = '${mjSchema}' AND p.proname = 'spUpdateRemoteOperation'
         AND p.pronargs = 1 AND p.proargtypes[0] = 'jsonb'::regtype
    ) THEN
      PERFORM "${mjSchema}"."spUpdateRemoteOperation"(p_data := jsonb_build_object(
    'ID', p_ID_c0f0a489b7a8,
    'Name', p_Name_c0f0a489b7a8,
    'OperationKey', p_OperationKey_c0f0a489b7a8,
    'CategoryID', p_CategoryID_c0f0a489b7a8,
    'Description', p_Description_c0f0a489b7a8,
    'InputTypeName', p_InputTypeName_c0f0a489b7a8,
    'InputTypeDefinition', p_InputTypeDefinition_c0f0a489b7a8,
    'InputTypeIsArray', p_InputTypeIsArray_c0f0a489b7a8,
    'OutputTypeName', p_OutputTypeName_c0f0a489b7a8,
    'OutputTypeDefinition', p_OutputTypeDefinition_c0f0a489b7a8,
    'OutputTypeIsArray', p_OutputTypeIsArray_c0f0a489b7a8,
    'ExecutionMode', p_ExecutionMode_c0f0a489b7a8,
    'RequiredScope', p_RequiredScope_c0f0a489b7a8,
    'RequiresSystemUser', p_RequiresSystemUser_c0f0a489b7a8,
    'GenerationType', p_GenerationType_c0f0a489b7a8,
    'Code', p_Code_c0f0a489b7a8,
    'CodeApprovalStatus', p_CodeApprovalStatus_c0f0a489b7a8,
    'CodeApprovedByUserID', p_CodeApprovedByUserID_c0f0a489b7a8,
    'CodeApprovedAt', p_CodeApprovedAt_c0f0a489b7a8,
    'ContractFingerprint', p_ContractFingerprint_c0f0a489b7a8,
    'Status', p_Status_c0f0a489b7a8,
    'CacheTTLSeconds', p_CacheTTLSeconds_c0f0a489b7a8,
    'TimeoutMS', p_TimeoutMS_c0f0a489b7a8,
    'MaxConcurrency', p_MaxConcurrency_c0f0a489b7a8,
    'CodeLocked', p_CodeLocked_c0f0a489b7a8,
    'CodeComments', p_CodeComments_c0f0a489b7a8,
    'Libraries', p_Libraries_c0f0a489b7a8
  ));
    ELSE
      PERFORM "${mjSchema}"."spUpdateRemoteOperation"(p_ID := p_ID_c0f0a489b7a8, p_Name := p_Name_c0f0a489b7a8, p_OperationKey := p_OperationKey_c0f0a489b7a8, p_CategoryID := p_CategoryID_c0f0a489b7a8, p_Description := p_Description_c0f0a489b7a8, p_InputTypeName := p_InputTypeName_c0f0a489b7a8, p_InputTypeDefinition := p_InputTypeDefinition_c0f0a489b7a8, p_InputTypeIsArray := p_InputTypeIsArray_c0f0a489b7a8, p_OutputTypeName := p_OutputTypeName_c0f0a489b7a8, p_OutputTypeDefinition := p_OutputTypeDefinition_c0f0a489b7a8, p_OutputTypeIsArray := p_OutputTypeIsArray_c0f0a489b7a8, p_ExecutionMode := p_ExecutionMode_c0f0a489b7a8, p_RequiredScope := p_RequiredScope_c0f0a489b7a8, p_RequiredScope_Clear := TRUE, p_RequiresSystemUser := p_RequiresSystemUser_c0f0a489b7a8, p_GenerationType := p_GenerationType_c0f0a489b7a8, p_Code := p_Code_c0f0a489b7a8, p_Code_Clear := TRUE, p_CodeApprovalStatus := p_CodeApprovalStatus_c0f0a489b7a8, p_CodeApprovedByUserID := p_CodeApprovedByUserID_c0f0a489b7a8, p_CodeApprovedByUserID_Clear := TRUE, p_CodeApprovedAt := p_CodeApprovedAt_c0f0a489b7a8, p_CodeApprovedAt_Clear := TRUE, p_ContractFingerprint := p_ContractFingerprint_c0f0a489b7a8, p_ContractFingerprint_Clear := TRUE, p_Status := p_Status_c0f0a489b7a8, p_CacheTTLSeconds := p_CacheTTLSeconds_c0f0a489b7a8, p_CacheTTLSeconds_Clear := TRUE, p_TimeoutMS := p_TimeoutMS_c0f0a489b7a8, p_TimeoutMS_Clear := TRUE, p_MaxConcurrency := p_MaxConcurrency_c0f0a489b7a8, p_MaxConcurrency_Clear := TRUE, p_CodeLocked := p_CodeLocked_c0f0a489b7a8, p_CodeComments := p_CodeComments_c0f0a489b7a8, p_CodeComments_Clear := TRUE, p_Libraries := p_Libraries_c0f0a489b7a8, p_Libraries_Clear := TRUE);
    END IF;
  END IF;
END $mj$;

-- Save MJ: Remote Operations (core SP call only)
DO $mj$
DECLARE
  p_ID_a53fff5103a7 UUID;
  p_Name_a53fff5103a7 VARCHAR(255);
  p_OperationKey_a53fff5103a7 VARCHAR(255);
  p_CategoryID_a53fff5103a7 UUID;
  p_Description_a53fff5103a7 TEXT;
  p_InputTypeName_a53fff5103a7 VARCHAR(255);
  p_InputTypeDefinition_a53fff5103a7 TEXT;
  p_InputTypeIsArray_a53fff5103a7 BOOLEAN;
  p_OutputTypeName_a53fff5103a7 VARCHAR(255);
  p_OutputTypeDefinition_a53fff5103a7 TEXT;
  p_OutputTypeIsArray_a53fff5103a7 BOOLEAN;
  p_ExecutionMode_a53fff5103a7 VARCHAR(20);
  p_RequiredScope_a53fff5103a7 VARCHAR(255);
  p_RequiresSystemUser_a53fff5103a7 BOOLEAN;
  p_GenerationType_a53fff5103a7 VARCHAR(20);
  p_Code_a53fff5103a7 TEXT;
  p_CodeApprovalStatus_a53fff5103a7 VARCHAR(20);
  p_CodeApprovedByUserID_a53fff5103a7 UUID;
  p_CodeApprovedAt_a53fff5103a7 TIMESTAMPTZ;
  p_ContractFingerprint_a53fff5103a7 VARCHAR(100);
  p_Status_a53fff5103a7 VARCHAR(20);
  p_CacheTTLSeconds_a53fff5103a7 INTEGER;
  p_TimeoutMS_a53fff5103a7 INTEGER;
  p_MaxConcurrency_a53fff5103a7 INTEGER;
  p_CodeLocked_a53fff5103a7 BOOLEAN;
  p_CodeComments_a53fff5103a7 TEXT;
  p_Libraries_a53fff5103a7 TEXT;
BEGIN
  p_ID_a53fff5103a7 := '2A8946C7-0045-4B58-9B34-5E030D9D0DF0';
  p_Name_a53fff5103a7 := 'Delete Template';
  p_OperationKey_a53fff5103a7 := 'Forms.DeleteTemplate';
  p_CategoryID_a53fff5103a7 := (
    SELECT
      "ID"
    FROM
      "${mjSchema}"."RemoteOperationCategory"
    WHERE
      LOWER("Name") = LOWER('Forms')
  );
  p_Description_a53fff5103a7 := 'Permanently delete a saved template and everything under it (pages, questions, options, screens, automations, bindings) in one transaction. Only a template can be deleted, and only one with no responses, versions or share links; a working form is archived instead.';
  p_InputTypeName_a53fff5103a7 := 'FormsDeleteTemplateInput';
  p_InputTypeDefinition_a53fff5103a7 := '/**
 * Input for `Forms.DeleteTemplate`: permanently delete one SAVED template (a `Form` row with
 * `IsTemplate = 1`) and everything under it.
 *
 * Deletion is real only for templates. A working form is archived (`Forms.ArchiveForm`), never
 * deleted, because a form that collected responses must keep them; a template provably has none.
 *
 * NO import statements — definitions are emitted verbatim into remote_operations.ts.
 */
export interface FormsDeleteTemplateInput {
    /** The template to delete. A form that is not a template is refused. */
    TemplateFormID: string;
}
';
  p_InputTypeIsArray_a53fff5103a7 := FALSE;
  p_OutputTypeName_a53fff5103a7 := 'FormsDeleteTemplateOutput';
  p_OutputTypeDefinition_a53fff5103a7 := '/**
 * Output for `Forms.DeleteTemplate`. The counts say what went with the template, all in one
 * transaction: either all of it is gone or none of it is.
 *
 * NO import statements — definitions are emitted verbatim into remote_operations.ts.
 */
export interface FormsDeleteTemplateOutput {
    /** The template deleted. */
    TemplateFormID: string;
    /** Pages deleted with it. */
    PageCount: number;
    /** Questions deleted with it. */
    QuestionCount: number;
    /** Question options deleted with it. */
    OptionCount: number;
    /** Welcome and ending screens deleted with it. */
    ScreenCount: number;
    /** Automations deleted with it. */
    AutomationCount: number;
    /** Entity bindings deleted with it. */
    BindingCount: number;
}
';
  p_OutputTypeIsArray_a53fff5103a7 := FALSE;
  p_ExecutionMode_a53fff5103a7 := 'Sync';
  p_RequiredScope_a53fff5103a7 := 'forms:write';
  p_RequiresSystemUser_a53fff5103a7 := FALSE;
  p_GenerationType_a53fff5103a7 := 'Manual';
  p_CodeApprovalStatus_a53fff5103a7 := 'Approved';
  p_Status_a53fff5103a7 := 'Active';
  p_CodeLocked_a53fff5103a7 := FALSE;
  IF NOT EXISTS (SELECT 1 FROM "${mjSchema}"."RemoteOperation" WHERE "ID" = p_ID_a53fff5103a7) THEN
    IF EXISTS (
      SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
       WHERE n.nspname = '${mjSchema}' AND p.proname = 'spCreateRemoteOperation'
         AND p.pronargs = 1 AND p.proargtypes[0] = 'jsonb'::regtype
    ) THEN
      PERFORM "${mjSchema}"."spCreateRemoteOperation"(p_data := jsonb_build_object(
    'ID', p_ID_a53fff5103a7,
    'Name', p_Name_a53fff5103a7,
    'OperationKey', p_OperationKey_a53fff5103a7,
    'CategoryID', p_CategoryID_a53fff5103a7,
    'Description', p_Description_a53fff5103a7,
    'InputTypeName', p_InputTypeName_a53fff5103a7,
    'InputTypeDefinition', p_InputTypeDefinition_a53fff5103a7,
    'InputTypeIsArray', p_InputTypeIsArray_a53fff5103a7,
    'OutputTypeName', p_OutputTypeName_a53fff5103a7,
    'OutputTypeDefinition', p_OutputTypeDefinition_a53fff5103a7,
    'OutputTypeIsArray', p_OutputTypeIsArray_a53fff5103a7,
    'ExecutionMode', p_ExecutionMode_a53fff5103a7,
    'RequiredScope', p_RequiredScope_a53fff5103a7,
    'RequiresSystemUser', p_RequiresSystemUser_a53fff5103a7,
    'GenerationType', p_GenerationType_a53fff5103a7,
    'Code', p_Code_a53fff5103a7,
    'CodeApprovalStatus', p_CodeApprovalStatus_a53fff5103a7,
    'CodeApprovedByUserID', p_CodeApprovedByUserID_a53fff5103a7,
    'CodeApprovedAt', p_CodeApprovedAt_a53fff5103a7,
    'ContractFingerprint', p_ContractFingerprint_a53fff5103a7,
    'Status', p_Status_a53fff5103a7,
    'CacheTTLSeconds', p_CacheTTLSeconds_a53fff5103a7,
    'TimeoutMS', p_TimeoutMS_a53fff5103a7,
    'MaxConcurrency', p_MaxConcurrency_a53fff5103a7,
    'CodeLocked', p_CodeLocked_a53fff5103a7,
    'CodeComments', p_CodeComments_a53fff5103a7,
    'Libraries', p_Libraries_a53fff5103a7
  ));
    ELSE
      PERFORM "${mjSchema}"."spCreateRemoteOperation"(p_ID := p_ID_a53fff5103a7, p_Name := p_Name_a53fff5103a7, p_OperationKey := p_OperationKey_a53fff5103a7, p_CategoryID := p_CategoryID_a53fff5103a7, p_Description := p_Description_a53fff5103a7, p_InputTypeName := p_InputTypeName_a53fff5103a7, p_InputTypeDefinition := p_InputTypeDefinition_a53fff5103a7, p_InputTypeIsArray := p_InputTypeIsArray_a53fff5103a7, p_OutputTypeName := p_OutputTypeName_a53fff5103a7, p_OutputTypeDefinition := p_OutputTypeDefinition_a53fff5103a7, p_OutputTypeIsArray := p_OutputTypeIsArray_a53fff5103a7, p_ExecutionMode := p_ExecutionMode_a53fff5103a7, p_RequiredScope := p_RequiredScope_a53fff5103a7, p_RequiresSystemUser := p_RequiresSystemUser_a53fff5103a7, p_GenerationType := p_GenerationType_a53fff5103a7, p_Code := p_Code_a53fff5103a7, p_Code_Clear := TRUE, p_CodeApprovalStatus := p_CodeApprovalStatus_a53fff5103a7, p_CodeApprovedByUserID := p_CodeApprovedByUserID_a53fff5103a7, p_CodeApprovedByUserID_Clear := TRUE, p_CodeApprovedAt := p_CodeApprovedAt_a53fff5103a7, p_CodeApprovedAt_Clear := TRUE, p_ContractFingerprint := p_ContractFingerprint_a53fff5103a7, p_ContractFingerprint_Clear := TRUE, p_Status := p_Status_a53fff5103a7, p_CacheTTLSeconds := p_CacheTTLSeconds_a53fff5103a7, p_CacheTTLSeconds_Clear := TRUE, p_TimeoutMS := p_TimeoutMS_a53fff5103a7, p_TimeoutMS_Clear := TRUE, p_MaxConcurrency := p_MaxConcurrency_a53fff5103a7, p_MaxConcurrency_Clear := TRUE, p_CodeLocked := p_CodeLocked_a53fff5103a7, p_CodeComments := p_CodeComments_a53fff5103a7, p_CodeComments_Clear := TRUE, p_Libraries := p_Libraries_a53fff5103a7, p_Libraries_Clear := TRUE);
    END IF;
  ELSE
    IF EXISTS (
      SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
       WHERE n.nspname = '${mjSchema}' AND p.proname = 'spUpdateRemoteOperation'
         AND p.pronargs = 1 AND p.proargtypes[0] = 'jsonb'::regtype
    ) THEN
      PERFORM "${mjSchema}"."spUpdateRemoteOperation"(p_data := jsonb_build_object(
    'ID', p_ID_a53fff5103a7,
    'Name', p_Name_a53fff5103a7,
    'OperationKey', p_OperationKey_a53fff5103a7,
    'CategoryID', p_CategoryID_a53fff5103a7,
    'Description', p_Description_a53fff5103a7,
    'InputTypeName', p_InputTypeName_a53fff5103a7,
    'InputTypeDefinition', p_InputTypeDefinition_a53fff5103a7,
    'InputTypeIsArray', p_InputTypeIsArray_a53fff5103a7,
    'OutputTypeName', p_OutputTypeName_a53fff5103a7,
    'OutputTypeDefinition', p_OutputTypeDefinition_a53fff5103a7,
    'OutputTypeIsArray', p_OutputTypeIsArray_a53fff5103a7,
    'ExecutionMode', p_ExecutionMode_a53fff5103a7,
    'RequiredScope', p_RequiredScope_a53fff5103a7,
    'RequiresSystemUser', p_RequiresSystemUser_a53fff5103a7,
    'GenerationType', p_GenerationType_a53fff5103a7,
    'Code', p_Code_a53fff5103a7,
    'CodeApprovalStatus', p_CodeApprovalStatus_a53fff5103a7,
    'CodeApprovedByUserID', p_CodeApprovedByUserID_a53fff5103a7,
    'CodeApprovedAt', p_CodeApprovedAt_a53fff5103a7,
    'ContractFingerprint', p_ContractFingerprint_a53fff5103a7,
    'Status', p_Status_a53fff5103a7,
    'CacheTTLSeconds', p_CacheTTLSeconds_a53fff5103a7,
    'TimeoutMS', p_TimeoutMS_a53fff5103a7,
    'MaxConcurrency', p_MaxConcurrency_a53fff5103a7,
    'CodeLocked', p_CodeLocked_a53fff5103a7,
    'CodeComments', p_CodeComments_a53fff5103a7,
    'Libraries', p_Libraries_a53fff5103a7
  ));
    ELSE
      PERFORM "${mjSchema}"."spUpdateRemoteOperation"(p_ID := p_ID_a53fff5103a7, p_Name := p_Name_a53fff5103a7, p_OperationKey := p_OperationKey_a53fff5103a7, p_CategoryID := p_CategoryID_a53fff5103a7, p_Description := p_Description_a53fff5103a7, p_InputTypeName := p_InputTypeName_a53fff5103a7, p_InputTypeDefinition := p_InputTypeDefinition_a53fff5103a7, p_InputTypeIsArray := p_InputTypeIsArray_a53fff5103a7, p_OutputTypeName := p_OutputTypeName_a53fff5103a7, p_OutputTypeDefinition := p_OutputTypeDefinition_a53fff5103a7, p_OutputTypeIsArray := p_OutputTypeIsArray_a53fff5103a7, p_ExecutionMode := p_ExecutionMode_a53fff5103a7, p_RequiredScope := p_RequiredScope_a53fff5103a7, p_RequiresSystemUser := p_RequiresSystemUser_a53fff5103a7, p_GenerationType := p_GenerationType_a53fff5103a7, p_Code := p_Code_a53fff5103a7, p_Code_Clear := TRUE, p_CodeApprovalStatus := p_CodeApprovalStatus_a53fff5103a7, p_CodeApprovedByUserID := p_CodeApprovedByUserID_a53fff5103a7, p_CodeApprovedByUserID_Clear := TRUE, p_CodeApprovedAt := p_CodeApprovedAt_a53fff5103a7, p_CodeApprovedAt_Clear := TRUE, p_ContractFingerprint := p_ContractFingerprint_a53fff5103a7, p_ContractFingerprint_Clear := TRUE, p_Status := p_Status_a53fff5103a7, p_CacheTTLSeconds := p_CacheTTLSeconds_a53fff5103a7, p_CacheTTLSeconds_Clear := TRUE, p_TimeoutMS := p_TimeoutMS_a53fff5103a7, p_TimeoutMS_Clear := TRUE, p_MaxConcurrency := p_MaxConcurrency_a53fff5103a7, p_MaxConcurrency_Clear := TRUE, p_CodeLocked := p_CodeLocked_a53fff5103a7, p_CodeComments := p_CodeComments_a53fff5103a7, p_CodeComments_Clear := TRUE, p_Libraries := p_Libraries_a53fff5103a7, p_Libraries_Clear := TRUE);
    END IF;
  END IF;
END $mj$;

-- Save MJ: Scheduled Job Types (core SP call only)
DO $mj$
DECLARE
  p_ID_644e59b8738c UUID;
  p_Name_644e59b8738c VARCHAR(100);
  p_Description_644e59b8738c TEXT;
  p_DriverClass_644e59b8738c VARCHAR(255);
  p_DomainRunEntity_644e59b8738c VARCHAR(255);
  p_DomainRunEntityFKey_644e59b8738c VARCHAR(100);
  p_NotificationsAvailable_644e59b8738c BOOLEAN;
BEGIN
  p_ID_644e59b8738c := '13CCEF27-0BE4-4194-945C-53FAD408F69A';
  p_Name_644e59b8738c := 'Forms Automation Outbox Drain';
  p_Description_644e59b8738c := 'Runs the on-submit automations MJ Forms queued in its FormAutomationEvent outbox: claims due events under a lease (one drain per event, oldest first per response), runs their steps, and settles each as Complete, a backed-off retry, DeadLetter or Abandoned. Takes no Configuration.';
  p_DriverClass_644e59b8738c := 'FormsAutomationDrainDriver';
  p_DomainRunEntity_644e59b8738c := 'MJ_BizApps_Forms: Form Automation Events';
  p_NotificationsAvailable_644e59b8738c := FALSE;
  IF NOT EXISTS (SELECT 1 FROM "${mjSchema}"."ScheduledJobType" WHERE "ID" = p_ID_644e59b8738c) THEN
    IF EXISTS (
      SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
       WHERE n.nspname = '${mjSchema}' AND p.proname = 'spCreateScheduledJobType'
         AND p.pronargs = 1 AND p.proargtypes[0] = 'jsonb'::regtype
    ) THEN
      PERFORM "${mjSchema}"."spCreateScheduledJobType"(p_data := jsonb_build_object(
    'ID', p_ID_644e59b8738c,
    'Name', p_Name_644e59b8738c,
    'Description', p_Description_644e59b8738c,
    'DriverClass', p_DriverClass_644e59b8738c,
    'DomainRunEntity', p_DomainRunEntity_644e59b8738c,
    'DomainRunEntityFKey', p_DomainRunEntityFKey_644e59b8738c,
    'NotificationsAvailable', p_NotificationsAvailable_644e59b8738c
  ));
    ELSE
      PERFORM "${mjSchema}"."spCreateScheduledJobType"(p_ID := p_ID_644e59b8738c, p_Name := p_Name_644e59b8738c, p_Description := p_Description_644e59b8738c, p_DriverClass := p_DriverClass_644e59b8738c, p_DomainRunEntity := p_DomainRunEntity_644e59b8738c, p_DomainRunEntityFKey := p_DomainRunEntityFKey_644e59b8738c, p_DomainRunEntityFKey_Clear := TRUE, p_NotificationsAvailable := p_NotificationsAvailable_644e59b8738c);
    END IF;
  ELSE
    IF EXISTS (
      SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
       WHERE n.nspname = '${mjSchema}' AND p.proname = 'spUpdateScheduledJobType'
         AND p.pronargs = 1 AND p.proargtypes[0] = 'jsonb'::regtype
    ) THEN
      PERFORM "${mjSchema}"."spUpdateScheduledJobType"(p_data := jsonb_build_object(
    'ID', p_ID_644e59b8738c,
    'Name', p_Name_644e59b8738c,
    'Description', p_Description_644e59b8738c,
    'DriverClass', p_DriverClass_644e59b8738c,
    'DomainRunEntity', p_DomainRunEntity_644e59b8738c,
    'DomainRunEntityFKey', p_DomainRunEntityFKey_644e59b8738c,
    'NotificationsAvailable', p_NotificationsAvailable_644e59b8738c
  ));
    ELSE
      PERFORM "${mjSchema}"."spUpdateScheduledJobType"(p_ID := p_ID_644e59b8738c, p_Name := p_Name_644e59b8738c, p_Description := p_Description_644e59b8738c, p_DriverClass := p_DriverClass_644e59b8738c, p_DomainRunEntity := p_DomainRunEntity_644e59b8738c, p_DomainRunEntityFKey := p_DomainRunEntityFKey_644e59b8738c, p_DomainRunEntityFKey_Clear := TRUE, p_NotificationsAvailable := p_NotificationsAvailable_644e59b8738c);
    END IF;
  END IF;
END $mj$;

-- Save MJ: Scheduled Jobs (core SP call only)
DO $mj$
DECLARE
  p_ID_c909b78228cb UUID;
  p_JobTypeID_c909b78228cb UUID;
  p_Name_c909b78228cb VARCHAR(200);
  p_Description_c909b78228cb TEXT;
  p_CronExpression_c909b78228cb VARCHAR(120);
  p_Timezone_c909b78228cb VARCHAR(64);
  p_StartAt_c909b78228cb TIMESTAMPTZ;
  p_EndAt_c909b78228cb TIMESTAMPTZ;
  p_Status_c909b78228cb VARCHAR(20);
  p_Configuration_c909b78228cb TEXT;
  p_OwnerUserID_c909b78228cb UUID;
  p_LastRunAt_c909b78228cb TIMESTAMPTZ;
  p_NextRunAt_c909b78228cb TIMESTAMPTZ;
  p_RunCount_c909b78228cb INTEGER;
  p_SuccessCount_c909b78228cb INTEGER;
  p_FailureCount_c909b78228cb INTEGER;
  p_NotifyOnSuccess_c909b78228cb BOOLEAN;
  p_NotifyOnFailure_c909b78228cb BOOLEAN;
  p_NotifyUserID_c909b78228cb UUID;
  p_NotifyViaEmail_c909b78228cb BOOLEAN;
  p_NotifyViaInApp_c909b78228cb BOOLEAN;
  p_LockToken_c909b78228cb UUID;
  p_LockedAt_c909b78228cb TIMESTAMPTZ;
  p_LockedByInstance_c909b78228cb VARCHAR(255);
  p_ExpectedCompletionAt_c909b78228cb TIMESTAMPTZ;
  p_ConcurrencyMode_c909b78228cb VARCHAR(20);
  p_RunImmediatelyIfNeverRun_c909b78228cb BOOLEAN;
  p_MaxRuntimeMinutes_c909b78228cb INTEGER;
  p_MissedRunPolicy_c909b78228cb VARCHAR(20);
BEGIN
  p_ID_c909b78228cb := '918925E8-CB7C-43AF-A743-A5AB3998E106';
  p_JobTypeID_c909b78228cb := (
    SELECT
      "ID"
    FROM
      "${mjSchema}"."ScheduledJobType"
    WHERE
      LOWER("DriverClass") = LOWER('FormsAutomationDrainDriver')
  );
  p_Name_c909b78228cb := 'Forms — Automation Outbox Sweep (every 30 s)';
  p_Description_c909b78228cb := 'Runs MJ Forms on-submit automations that are due: retries after their backoff, and events a stopped process left behind. First attempts run in the submitting process right after commit and do not wait for this sweep.';
  p_CronExpression_c909b78228cb := '*/30 * * * * *';
  p_Timezone_c909b78228cb := 'UTC';
  p_Status_c909b78228cb := 'Active';
  p_Configuration_c909b78228cb := '{}';
  p_RunCount_c909b78228cb := 0;
  p_SuccessCount_c909b78228cb := 0;
  p_FailureCount_c909b78228cb := 0;
  p_NotifyOnSuccess_c909b78228cb := FALSE;
  p_NotifyOnFailure_c909b78228cb := FALSE;
  p_NotifyViaEmail_c909b78228cb := FALSE;
  p_NotifyViaInApp_c909b78228cb := FALSE;
  p_ConcurrencyMode_c909b78228cb := 'Skip';
  p_RunImmediatelyIfNeverRun_c909b78228cb := TRUE;
  p_MissedRunPolicy_c909b78228cb := 'RunOnce';
  IF NOT EXISTS (SELECT 1 FROM "${mjSchema}"."ScheduledJob" WHERE "ID" = p_ID_c909b78228cb) THEN
    IF EXISTS (
      SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
       WHERE n.nspname = '${mjSchema}' AND p.proname = 'spCreateScheduledJob'
         AND p.pronargs = 1 AND p.proargtypes[0] = 'jsonb'::regtype
    ) THEN
      PERFORM "${mjSchema}"."spCreateScheduledJob"(p_data := jsonb_build_object(
    'ID', p_ID_c909b78228cb,
    'JobTypeID', p_JobTypeID_c909b78228cb,
    'Name', p_Name_c909b78228cb,
    'Description', p_Description_c909b78228cb,
    'CronExpression', p_CronExpression_c909b78228cb,
    'Timezone', p_Timezone_c909b78228cb,
    'StartAt', p_StartAt_c909b78228cb,
    'EndAt', p_EndAt_c909b78228cb,
    'Status', p_Status_c909b78228cb,
    'Configuration', p_Configuration_c909b78228cb,
    'OwnerUserID', p_OwnerUserID_c909b78228cb,
    'LastRunAt', p_LastRunAt_c909b78228cb,
    'NextRunAt', p_NextRunAt_c909b78228cb,
    'RunCount', p_RunCount_c909b78228cb,
    'SuccessCount', p_SuccessCount_c909b78228cb,
    'FailureCount', p_FailureCount_c909b78228cb,
    'NotifyOnSuccess', p_NotifyOnSuccess_c909b78228cb,
    'NotifyOnFailure', p_NotifyOnFailure_c909b78228cb,
    'NotifyUserID', p_NotifyUserID_c909b78228cb,
    'NotifyViaEmail', p_NotifyViaEmail_c909b78228cb,
    'NotifyViaInApp', p_NotifyViaInApp_c909b78228cb,
    'LockToken', p_LockToken_c909b78228cb,
    'LockedAt', p_LockedAt_c909b78228cb,
    'LockedByInstance', p_LockedByInstance_c909b78228cb,
    'ExpectedCompletionAt', p_ExpectedCompletionAt_c909b78228cb,
    'ConcurrencyMode', p_ConcurrencyMode_c909b78228cb,
    'RunImmediatelyIfNeverRun', p_RunImmediatelyIfNeverRun_c909b78228cb,
    'MaxRuntimeMinutes', p_MaxRuntimeMinutes_c909b78228cb,
    'MissedRunPolicy', p_MissedRunPolicy_c909b78228cb
  ));
    ELSE
      PERFORM "${mjSchema}"."spCreateScheduledJob"(p_ID := p_ID_c909b78228cb, p_JobTypeID := p_JobTypeID_c909b78228cb, p_Name := p_Name_c909b78228cb, p_Description := p_Description_c909b78228cb, p_CronExpression := p_CronExpression_c909b78228cb, p_Timezone := p_Timezone_c909b78228cb, p_StartAt := p_StartAt_c909b78228cb, p_StartAt_Clear := TRUE, p_EndAt := p_EndAt_c909b78228cb, p_EndAt_Clear := TRUE, p_Status := p_Status_c909b78228cb, p_Configuration := p_Configuration_c909b78228cb, p_OwnerUserID := p_OwnerUserID_c909b78228cb, p_OwnerUserID_Clear := TRUE, p_LastRunAt := p_LastRunAt_c909b78228cb, p_LastRunAt_Clear := TRUE, p_NextRunAt := p_NextRunAt_c909b78228cb, p_NextRunAt_Clear := TRUE, p_RunCount := p_RunCount_c909b78228cb, p_SuccessCount := p_SuccessCount_c909b78228cb, p_FailureCount := p_FailureCount_c909b78228cb, p_NotifyOnSuccess := p_NotifyOnSuccess_c909b78228cb, p_NotifyOnFailure := p_NotifyOnFailure_c909b78228cb, p_NotifyUserID := p_NotifyUserID_c909b78228cb, p_NotifyUserID_Clear := TRUE, p_NotifyViaEmail := p_NotifyViaEmail_c909b78228cb, p_NotifyViaInApp := p_NotifyViaInApp_c909b78228cb, p_LockToken := p_LockToken_c909b78228cb, p_LockToken_Clear := TRUE, p_LockedAt := p_LockedAt_c909b78228cb, p_LockedAt_Clear := TRUE, p_LockedByInstance := p_LockedByInstance_c909b78228cb, p_LockedByInstance_Clear := TRUE, p_ExpectedCompletionAt := p_ExpectedCompletionAt_c909b78228cb, p_ExpectedCompletionAt_Clear := TRUE, p_ConcurrencyMode := p_ConcurrencyMode_c909b78228cb, p_RunImmediatelyIfNeverRun := p_RunImmediatelyIfNeverRun_c909b78228cb, p_MaxRuntimeMinutes := p_MaxRuntimeMinutes_c909b78228cb, p_MaxRuntimeMinutes_Clear := TRUE, p_MissedRunPolicy := p_MissedRunPolicy_c909b78228cb);
    END IF;
  ELSE
    IF EXISTS (
      SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
       WHERE n.nspname = '${mjSchema}' AND p.proname = 'spUpdateScheduledJob'
         AND p.pronargs = 1 AND p.proargtypes[0] = 'jsonb'::regtype
    ) THEN
      PERFORM "${mjSchema}"."spUpdateScheduledJob"(p_data := jsonb_build_object(
    'ID', p_ID_c909b78228cb,
    'JobTypeID', p_JobTypeID_c909b78228cb,
    'Name', p_Name_c909b78228cb,
    'Description', p_Description_c909b78228cb,
    'CronExpression', p_CronExpression_c909b78228cb,
    'Timezone', p_Timezone_c909b78228cb,
    'StartAt', p_StartAt_c909b78228cb,
    'EndAt', p_EndAt_c909b78228cb,
    'Status', p_Status_c909b78228cb,
    'Configuration', p_Configuration_c909b78228cb,
    'OwnerUserID', p_OwnerUserID_c909b78228cb,
    'LastRunAt', p_LastRunAt_c909b78228cb,
    'NextRunAt', p_NextRunAt_c909b78228cb,
    'RunCount', p_RunCount_c909b78228cb,
    'SuccessCount', p_SuccessCount_c909b78228cb,
    'FailureCount', p_FailureCount_c909b78228cb,
    'NotifyOnSuccess', p_NotifyOnSuccess_c909b78228cb,
    'NotifyOnFailure', p_NotifyOnFailure_c909b78228cb,
    'NotifyUserID', p_NotifyUserID_c909b78228cb,
    'NotifyViaEmail', p_NotifyViaEmail_c909b78228cb,
    'NotifyViaInApp', p_NotifyViaInApp_c909b78228cb,
    'LockToken', p_LockToken_c909b78228cb,
    'LockedAt', p_LockedAt_c909b78228cb,
    'LockedByInstance', p_LockedByInstance_c909b78228cb,
    'ExpectedCompletionAt', p_ExpectedCompletionAt_c909b78228cb,
    'ConcurrencyMode', p_ConcurrencyMode_c909b78228cb,
    'RunImmediatelyIfNeverRun', p_RunImmediatelyIfNeverRun_c909b78228cb,
    'MaxRuntimeMinutes', p_MaxRuntimeMinutes_c909b78228cb,
    'MissedRunPolicy', p_MissedRunPolicy_c909b78228cb
  ));
    ELSE
      PERFORM "${mjSchema}"."spUpdateScheduledJob"(p_ID := p_ID_c909b78228cb, p_JobTypeID := p_JobTypeID_c909b78228cb, p_Name := p_Name_c909b78228cb, p_Description := p_Description_c909b78228cb, p_CronExpression := p_CronExpression_c909b78228cb, p_Timezone := p_Timezone_c909b78228cb, p_StartAt := p_StartAt_c909b78228cb, p_StartAt_Clear := TRUE, p_EndAt := p_EndAt_c909b78228cb, p_EndAt_Clear := TRUE, p_Status := p_Status_c909b78228cb, p_Configuration := p_Configuration_c909b78228cb, p_OwnerUserID := p_OwnerUserID_c909b78228cb, p_OwnerUserID_Clear := TRUE, p_LastRunAt := p_LastRunAt_c909b78228cb, p_LastRunAt_Clear := TRUE, p_NextRunAt := p_NextRunAt_c909b78228cb, p_NextRunAt_Clear := TRUE, p_RunCount := p_RunCount_c909b78228cb, p_SuccessCount := p_SuccessCount_c909b78228cb, p_FailureCount := p_FailureCount_c909b78228cb, p_NotifyOnSuccess := p_NotifyOnSuccess_c909b78228cb, p_NotifyOnFailure := p_NotifyOnFailure_c909b78228cb, p_NotifyUserID := p_NotifyUserID_c909b78228cb, p_NotifyUserID_Clear := TRUE, p_NotifyViaEmail := p_NotifyViaEmail_c909b78228cb, p_NotifyViaInApp := p_NotifyViaInApp_c909b78228cb, p_LockToken := p_LockToken_c909b78228cb, p_LockToken_Clear := TRUE, p_LockedAt := p_LockedAt_c909b78228cb, p_LockedAt_Clear := TRUE, p_LockedByInstance := p_LockedByInstance_c909b78228cb, p_LockedByInstance_Clear := TRUE, p_ExpectedCompletionAt := p_ExpectedCompletionAt_c909b78228cb, p_ExpectedCompletionAt_Clear := TRUE, p_ConcurrencyMode := p_ConcurrencyMode_c909b78228cb, p_RunImmediatelyIfNeverRun := p_RunImmediatelyIfNeverRun_c909b78228cb, p_MaxRuntimeMinutes := p_MaxRuntimeMinutes_c909b78228cb, p_MaxRuntimeMinutes_Clear := TRUE, p_MissedRunPolicy := p_MissedRunPolicy_c909b78228cb);
    END IF;
  END IF;
END $mj$;

-- Save MJ: User Notification Types (core SP call only)
DO $mj$
DECLARE
  p_ID_095a68d3fee7 UUID;
  p_Name_095a68d3fee7 VARCHAR(100);
  p_Description_095a68d3fee7 VARCHAR(500);
  p_DefaultInApp_095a68d3fee7 BOOLEAN;
  p_DefaultEmail_095a68d3fee7 BOOLEAN;
  p_DefaultSMS_095a68d3fee7 BOOLEAN;
  p_AllowUserPreference_095a68d3fee7 BOOLEAN;
  p_EmailTemplateID_095a68d3fee7 UUID;
  p_SMSTemplateID_095a68d3fee7 UUID;
  p_Icon_095a68d3fee7 VARCHAR(100);
  p_Color_095a68d3fee7 VARCHAR(50);
  p_AutoExpireDays_095a68d3fee7 INTEGER;
  p_Priority_095a68d3fee7 INTEGER;
BEGIN
  p_ID_095a68d3fee7 := '231405B3-CA10-4E78-9213-F15493CFD855';
  p_Name_095a68d3fee7 := 'Form Automation Failed';
  p_Description_095a68d3fee7 := 'Sent to a form''s owner when the automations of a submitted response will not be retried (the event dead-lettered); the response''s automation runs carry each step''s error.';
  p_DefaultInApp_095a68d3fee7 := TRUE;
  p_DefaultEmail_095a68d3fee7 := FALSE;
  p_DefaultSMS_095a68d3fee7 := FALSE;
  p_AllowUserPreference_095a68d3fee7 := TRUE;
  p_Icon_095a68d3fee7 := 'fa-triangle-exclamation';
  p_Color_095a68d3fee7 := '#D32F2F';
  p_AutoExpireDays_095a68d3fee7 := 30;
  p_Priority_095a68d3fee7 := 5;
  IF NOT EXISTS (SELECT 1 FROM "${mjSchema}"."UserNotificationType" WHERE "ID" = p_ID_095a68d3fee7) THEN
    IF EXISTS (
      SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
       WHERE n.nspname = '${mjSchema}' AND p.proname = 'spCreateUserNotificationType'
         AND p.pronargs = 1 AND p.proargtypes[0] = 'jsonb'::regtype
    ) THEN
      PERFORM "${mjSchema}"."spCreateUserNotificationType"(p_data := jsonb_build_object(
    'ID', p_ID_095a68d3fee7,
    'Name', p_Name_095a68d3fee7,
    'Description', p_Description_095a68d3fee7,
    'DefaultInApp', p_DefaultInApp_095a68d3fee7,
    'DefaultEmail', p_DefaultEmail_095a68d3fee7,
    'DefaultSMS', p_DefaultSMS_095a68d3fee7,
    'AllowUserPreference', p_AllowUserPreference_095a68d3fee7,
    'EmailTemplateID', p_EmailTemplateID_095a68d3fee7,
    'SMSTemplateID', p_SMSTemplateID_095a68d3fee7,
    'Icon', p_Icon_095a68d3fee7,
    'Color', p_Color_095a68d3fee7,
    'AutoExpireDays', p_AutoExpireDays_095a68d3fee7,
    'Priority', p_Priority_095a68d3fee7
  ));
    ELSE
      PERFORM "${mjSchema}"."spCreateUserNotificationType"(p_ID := p_ID_095a68d3fee7, p_Name := p_Name_095a68d3fee7, p_Description := p_Description_095a68d3fee7, p_DefaultInApp := p_DefaultInApp_095a68d3fee7, p_DefaultEmail := p_DefaultEmail_095a68d3fee7, p_DefaultSMS := p_DefaultSMS_095a68d3fee7, p_AllowUserPreference := p_AllowUserPreference_095a68d3fee7, p_EmailTemplateID := p_EmailTemplateID_095a68d3fee7, p_EmailTemplateID_Clear := TRUE, p_SMSTemplateID := p_SMSTemplateID_095a68d3fee7, p_SMSTemplateID_Clear := TRUE, p_Icon := p_Icon_095a68d3fee7, p_Color := p_Color_095a68d3fee7, p_AutoExpireDays := p_AutoExpireDays_095a68d3fee7, p_Priority := p_Priority_095a68d3fee7);
    END IF;
  ELSE
    IF EXISTS (
      SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
       WHERE n.nspname = '${mjSchema}' AND p.proname = 'spUpdateUserNotificationType'
         AND p.pronargs = 1 AND p.proargtypes[0] = 'jsonb'::regtype
    ) THEN
      PERFORM "${mjSchema}"."spUpdateUserNotificationType"(p_data := jsonb_build_object(
    'ID', p_ID_095a68d3fee7,
    'Name', p_Name_095a68d3fee7,
    'Description', p_Description_095a68d3fee7,
    'DefaultInApp', p_DefaultInApp_095a68d3fee7,
    'DefaultEmail', p_DefaultEmail_095a68d3fee7,
    'DefaultSMS', p_DefaultSMS_095a68d3fee7,
    'AllowUserPreference', p_AllowUserPreference_095a68d3fee7,
    'EmailTemplateID', p_EmailTemplateID_095a68d3fee7,
    'SMSTemplateID', p_SMSTemplateID_095a68d3fee7,
    'Icon', p_Icon_095a68d3fee7,
    'Color', p_Color_095a68d3fee7,
    'AutoExpireDays', p_AutoExpireDays_095a68d3fee7,
    'Priority', p_Priority_095a68d3fee7
  ));
    ELSE
      PERFORM "${mjSchema}"."spUpdateUserNotificationType"(p_ID := p_ID_095a68d3fee7, p_Name := p_Name_095a68d3fee7, p_Description := p_Description_095a68d3fee7, p_DefaultInApp := p_DefaultInApp_095a68d3fee7, p_DefaultEmail := p_DefaultEmail_095a68d3fee7, p_DefaultSMS := p_DefaultSMS_095a68d3fee7, p_AllowUserPreference := p_AllowUserPreference_095a68d3fee7, p_EmailTemplateID := p_EmailTemplateID_095a68d3fee7, p_EmailTemplateID_Clear := TRUE, p_SMSTemplateID := p_SMSTemplateID_095a68d3fee7, p_SMSTemplateID_Clear := TRUE, p_Icon := p_Icon_095a68d3fee7, p_Color := p_Color_095a68d3fee7, p_AutoExpireDays := p_AutoExpireDays_095a68d3fee7, p_Priority := p_Priority_095a68d3fee7);
    END IF;
  END IF;
END $mj$;

-- Save MJ: Query Fields (core SP call only)
DO $mj$
DECLARE
  p_Description_dc5548bfbccf TEXT;
  p_DetectionMethod_dc5548bfbccf VARCHAR(50);
  p_ID_dc5548bfbccf UUID;
BEGIN
  p_Description_dc5548bfbccf := 'Total number of fully completed form responses.';
  p_DetectionMethod_dc5548bfbccf := 'AI';
  p_ID_dc5548bfbccf := '4306B676-270B-4B38-946C-08BDD1F91A7E';
  IF EXISTS (
    SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
     WHERE n.nspname = '${mjSchema}' AND p.proname = 'spUpdateQueryField'
       AND p.pronargs = 1 AND p.proargtypes[0] = 'jsonb'::regtype
  ) THEN
    PERFORM "${mjSchema}"."spUpdateQueryField"(p_data := jsonb_build_object(
    'Description', p_Description_dc5548bfbccf,
    'DetectionMethod', p_DetectionMethod_dc5548bfbccf,
    'ID', p_ID_dc5548bfbccf
  ));
  ELSE
    PERFORM "${mjSchema}"."spUpdateQueryField"(p_Description := p_Description_dc5548bfbccf, p_DetectionMethod := p_DetectionMethod_dc5548bfbccf, p_ID := p_ID_dc5548bfbccf);
  END IF;
END $mj$;

-- Save MJ: Query Fields (core SP call only)
DO $mj$
DECLARE
  p_Description_241af84eb5db TEXT;
  p_DetectionMethod_241af84eb5db VARCHAR(50);
  p_ID_241af84eb5db UUID;
BEGIN
  p_Description_241af84eb5db := 'Total number of form responses marked as disqualified.';
  p_DetectionMethod_241af84eb5db := 'AI';
  p_ID_241af84eb5db := '767D6D7B-97EC-4C48-8B2C-094AE53B97C1';
  IF EXISTS (
    SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
     WHERE n.nspname = '${mjSchema}' AND p.proname = 'spUpdateQueryField'
       AND p.pronargs = 1 AND p.proargtypes[0] = 'jsonb'::regtype
  ) THEN
    PERFORM "${mjSchema}"."spUpdateQueryField"(p_data := jsonb_build_object(
    'Description', p_Description_241af84eb5db,
    'DetectionMethod', p_DetectionMethod_241af84eb5db,
    'ID', p_ID_241af84eb5db
  ));
  ELSE
    PERFORM "${mjSchema}"."spUpdateQueryField"(p_Description := p_Description_241af84eb5db, p_DetectionMethod := p_DetectionMethod_241af84eb5db, p_ID := p_ID_241af84eb5db);
  END IF;
END $mj$;

-- Save MJ: Query Fields (core SP call only)
DO $mj$
DECLARE
  p_Description_9380d90cbf70 TEXT;
  p_DetectionMethod_9380d90cbf70 VARCHAR(50);
  p_ID_9380d90cbf70 UUID;
BEGIN
  p_Description_9380d90cbf70 := 'Total number of partially completed form responses.';
  p_DetectionMethod_9380d90cbf70 := 'AI';
  p_ID_9380d90cbf70 := '6BA92C59-044A-4318-BB35-14FE455B924C';
  IF EXISTS (
    SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
     WHERE n.nspname = '${mjSchema}' AND p.proname = 'spUpdateQueryField'
       AND p.pronargs = 1 AND p.proargtypes[0] = 'jsonb'::regtype
  ) THEN
    PERFORM "${mjSchema}"."spUpdateQueryField"(p_data := jsonb_build_object(
    'Description', p_Description_9380d90cbf70,
    'DetectionMethod', p_DetectionMethod_9380d90cbf70,
    'ID', p_ID_9380d90cbf70
  ));
  ELSE
    PERFORM "${mjSchema}"."spUpdateQueryField"(p_Description := p_Description_9380d90cbf70, p_DetectionMethod := p_DetectionMethod_9380d90cbf70, p_ID := p_ID_9380d90cbf70);
  END IF;
END $mj$;

-- Save MJ: Query Fields (core SP call only)
DO $mj$
DECLARE
  p_Description_cc51f7bd9a16 TEXT;
  p_DetectionMethod_cc51f7bd9a16 VARCHAR(50);
  p_ID_cc51f7bd9a16 UUID;
BEGIN
  p_Description_cc51f7bd9a16 := 'Total number of form responses created, regardless of status.';
  p_DetectionMethod_cc51f7bd9a16 := 'AI';
  p_ID_cc51f7bd9a16 := '2CA5DD0C-4E43-4CFF-BC06-BE44FEE0EA38';
  IF EXISTS (
    SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
     WHERE n.nspname = '${mjSchema}' AND p.proname = 'spUpdateQueryField'
       AND p.pronargs = 1 AND p.proargtypes[0] = 'jsonb'::regtype
  ) THEN
    PERFORM "${mjSchema}"."spUpdateQueryField"(p_data := jsonb_build_object(
    'Description', p_Description_cc51f7bd9a16,
    'DetectionMethod', p_DetectionMethod_cc51f7bd9a16,
    'ID', p_ID_cc51f7bd9a16
  ));
  ELSE
    PERFORM "${mjSchema}"."spUpdateQueryField"(p_Description := p_Description_cc51f7bd9a16, p_DetectionMethod := p_DetectionMethod_cc51f7bd9a16, p_ID := p_ID_cc51f7bd9a16);
  END IF;
END $mj$;

-- Save MJ: Query Fields (core SP call only)
DO $mj$
DECLARE
  p_Description_f133eb6c1818 TEXT;
  p_DetectionMethod_f133eb6c1818 VARCHAR(50);
  p_ID_f133eb6c1818 UUID;
BEGIN
  p_Description_f133eb6c1818 := 'Timestamp when the most recent completed form response was submitted.';
  p_DetectionMethod_f133eb6c1818 := 'AI';
  p_ID_f133eb6c1818 := '6C53716D-96BD-481E-8A43-F1C2A4305853';
  IF EXISTS (
    SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
     WHERE n.nspname = '${mjSchema}' AND p.proname = 'spUpdateQueryField'
       AND p.pronargs = 1 AND p.proargtypes[0] = 'jsonb'::regtype
  ) THEN
    PERFORM "${mjSchema}"."spUpdateQueryField"(p_data := jsonb_build_object(
    'Description', p_Description_f133eb6c1818,
    'DetectionMethod', p_DetectionMethod_f133eb6c1818,
    'ID', p_ID_f133eb6c1818
  ));
  ELSE
    PERFORM "${mjSchema}"."spUpdateQueryField"(p_Description := p_Description_f133eb6c1818, p_DetectionMethod := p_DetectionMethod_f133eb6c1818, p_ID := p_ID_f133eb6c1818);
  END IF;
END $mj$;

-- Save MJ: Query Fields (core SP call only)
DO $mj$
DECLARE
  p_Description_95383a931af1 TEXT;
  p_DetectionMethod_95383a931af1 VARCHAR(50);
  p_ID_95383a931af1 UUID;
BEGIN
  p_Description_95383a931af1 := 'Median duration in seconds taken to complete the form for submissions completed within 24 hours.';
  p_DetectionMethod_95383a931af1 := 'AI';
  p_ID_95383a931af1 := '5A80F30A-94A1-401B-9A90-F618504BA786';
  IF EXISTS (
    SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
     WHERE n.nspname = '${mjSchema}' AND p.proname = 'spUpdateQueryField'
       AND p.pronargs = 1 AND p.proargtypes[0] = 'jsonb'::regtype
  ) THEN
    PERFORM "${mjSchema}"."spUpdateQueryField"(p_data := jsonb_build_object(
    'Description', p_Description_95383a931af1,
    'DetectionMethod', p_DetectionMethod_95383a931af1,
    'ID', p_ID_95383a931af1
  ));
  ELSE
    PERFORM "${mjSchema}"."spUpdateQueryField"(p_Description := p_Description_95383a931af1, p_DetectionMethod := p_DetectionMethod_95383a931af1, p_ID := p_ID_95383a931af1);
  END IF;
END $mj$;

-- Save MJ: Query Parameters (core SP call only)
DO $mj$
DECLARE
  p_Description_4e43225a7105 TEXT;
  p_ID_4e43225a7105 UUID;
BEGIN
  p_Description_4e43225a7105 := 'Filters response metrics to a specific version of the form; if omitted, responses across all versions are included.';
  p_ID_4e43225a7105 := '7EF57C7B-B5D8-4956-94D3-25AA3221655E';
  IF EXISTS (
    SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
     WHERE n.nspname = '${mjSchema}' AND p.proname = 'spUpdateQueryParameter'
       AND p.pronargs = 1 AND p.proargtypes[0] = 'jsonb'::regtype
  ) THEN
    PERFORM "${mjSchema}"."spUpdateQueryParameter"(p_data := jsonb_build_object(
    'Description', p_Description_4e43225a7105,
    'ID', p_ID_4e43225a7105
  ));
  ELSE
    PERFORM "${mjSchema}"."spUpdateQueryParameter"(p_Description := p_Description_4e43225a7105, p_ID := p_ID_4e43225a7105);
  END IF;
END $mj$;

-- Save MJ: Query Parameters (core SP call only)
DO $mj$
DECLARE
  p_Description_fb60b4ed7767 TEXT;
  p_ID_fb60b4ed7767 UUID;
BEGIN
  p_Description_fb60b4ed7767 := 'The unique identifier of the form for which to aggregate completion statistics.';
  p_ID_fb60b4ed7767 := '5669DFBB-93E5-4041-8BCE-D331B025C592';
  IF EXISTS (
    SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
     WHERE n.nspname = '${mjSchema}' AND p.proname = 'spUpdateQueryParameter'
       AND p.pronargs = 1 AND p.proargtypes[0] = 'jsonb'::regtype
  ) THEN
    PERFORM "${mjSchema}"."spUpdateQueryParameter"(p_data := jsonb_build_object(
    'Description', p_Description_fb60b4ed7767,
    'ID', p_ID_fb60b4ed7767
  ));
  ELSE
    PERFORM "${mjSchema}"."spUpdateQueryParameter"(p_Description := p_Description_fb60b4ed7767, p_ID := p_ID_fb60b4ed7767);
  END IF;
END $mj$;

-- Save MJ: Query Fields (core SP call only)
DO $mj$
DECLARE
  p_Description_5536e0dc5fea TEXT;
  p_DetectionMethod_5536e0dc5fea VARCHAR(50);
  p_ID_5536e0dc5fea UUID;
BEGIN
  p_Description_5536e0dc5fea := 'Unique identifier of the form question associated with the summarized answer values.';
  p_DetectionMethod_5536e0dc5fea := 'AI';
  p_ID_5536e0dc5fea := '9EBAE504-0019-4814-AA9C-01F964B1B839';
  IF EXISTS (
    SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
     WHERE n.nspname = '${mjSchema}' AND p.proname = 'spUpdateQueryField'
       AND p.pronargs = 1 AND p.proargtypes[0] = 'jsonb'::regtype
  ) THEN
    PERFORM "${mjSchema}"."spUpdateQueryField"(p_data := jsonb_build_object(
    'Description', p_Description_5536e0dc5fea,
    'DetectionMethod', p_DetectionMethod_5536e0dc5fea,
    'ID', p_ID_5536e0dc5fea
  ));
  ELSE
    PERFORM "${mjSchema}"."spUpdateQueryField"(p_Description := p_Description_5536e0dc5fea, p_DetectionMethod := p_DetectionMethod_5536e0dc5fea, p_ID := p_ID_5536e0dc5fea);
  END IF;
END $mj$;

-- Save MJ: Query Fields (core SP call only)
DO $mj$
DECLARE
  p_Description_29732f670d03 TEXT;
  p_DetectionMethod_29732f670d03 VARCHAR(50);
  p_ID_29732f670d03 UUID;
BEGIN
  p_Description_29732f670d03 := 'Category of the submitted answer value, such as Text, Numeric, Boolean, or Date.';
  p_DetectionMethod_29732f670d03 := 'AI';
  p_ID_29732f670d03 := '105C0101-BBF5-42EB-8F59-96798B0747E1';
  IF EXISTS (
    SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
     WHERE n.nspname = '${mjSchema}' AND p.proname = 'spUpdateQueryField'
       AND p.pronargs = 1 AND p.proargtypes[0] = 'jsonb'::regtype
  ) THEN
    PERFORM "${mjSchema}"."spUpdateQueryField"(p_data := jsonb_build_object(
    'Description', p_Description_29732f670d03,
    'DetectionMethod', p_DetectionMethod_29732f670d03,
    'ID', p_ID_29732f670d03
  ));
  ELSE
    PERFORM "${mjSchema}"."spUpdateQueryField"(p_Description := p_Description_29732f670d03, p_DetectionMethod := p_DetectionMethod_29732f670d03, p_ID := p_ID_29732f670d03);
  END IF;
END $mj$;

-- Save MJ: Query Fields (core SP call only)
DO $mj$
DECLARE
  p_Description_3f47202490a8 TEXT;
  p_DetectionMethod_3f47202490a8 VARCHAR(50);
  p_ID_3f47202490a8 UUID;
BEGIN
  p_Description_3f47202490a8 := 'Total number of times this specific answer value was submitted across all completed form responses.';
  p_DetectionMethod_3f47202490a8 := 'AI';
  p_ID_3f47202490a8 := '845B37AF-CD09-4D7A-BECE-A795BB6A8740';
  IF EXISTS (
    SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
     WHERE n.nspname = '${mjSchema}' AND p.proname = 'spUpdateQueryField'
       AND p.pronargs = 1 AND p.proargtypes[0] = 'jsonb'::regtype
  ) THEN
    PERFORM "${mjSchema}"."spUpdateQueryField"(p_data := jsonb_build_object(
    'Description', p_Description_3f47202490a8,
    'DetectionMethod', p_DetectionMethod_3f47202490a8,
    'ID', p_ID_3f47202490a8
  ));
  ELSE
    PERFORM "${mjSchema}"."spUpdateQueryField"(p_Description := p_Description_3f47202490a8, p_DetectionMethod := p_DetectionMethod_3f47202490a8, p_ID := p_ID_3f47202490a8);
  END IF;
END $mj$;

-- Save MJ: Query Fields (core SP call only)
DO $mj$
DECLARE
  p_Description_ccdc0c34f109 TEXT;
  p_DetectionMethod_ccdc0c34f109 VARCHAR(50);
  p_ID_ccdc0c34f109 UUID;
BEGIN
  p_Description_ccdc0c34f109 := 'Text representation of the specific answer choice or value selected by respondents.';
  p_DetectionMethod_ccdc0c34f109 := 'AI';
  p_ID_ccdc0c34f109 := '75259CA6-221F-41B1-9F67-C40A68617855';
  IF EXISTS (
    SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
     WHERE n.nspname = '${mjSchema}' AND p.proname = 'spUpdateQueryField'
       AND p.pronargs = 1 AND p.proargtypes[0] = 'jsonb'::regtype
  ) THEN
    PERFORM "${mjSchema}"."spUpdateQueryField"(p_data := jsonb_build_object(
    'Description', p_Description_ccdc0c34f109,
    'DetectionMethod', p_DetectionMethod_ccdc0c34f109,
    'ID', p_ID_ccdc0c34f109
  ));
  ELSE
    PERFORM "${mjSchema}"."spUpdateQueryField"(p_Description := p_Description_ccdc0c34f109, p_DetectionMethod := p_DetectionMethod_ccdc0c34f109, p_ID := p_ID_ccdc0c34f109);
  END IF;
END $mj$;

-- Save MJ: Query Fields (core SP call only)
DO $mj$
DECLARE
  p_Description_8b840164046b TEXT;
  p_DetectionMethod_8b840164046b VARCHAR(50);
  p_ID_8b840164046b UUID;
BEGIN
  p_Description_8b840164046b := 'Total number of distinct complete form responses that provided an answer of this data type for the question.';
  p_DetectionMethod_8b840164046b := 'AI';
  p_ID_8b840164046b := 'E0A9A4CD-30CC-43DC-963E-E6F5CCF73BC9';
  IF EXISTS (
    SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
     WHERE n.nspname = '${mjSchema}' AND p.proname = 'spUpdateQueryField'
       AND p.pronargs = 1 AND p.proargtypes[0] = 'jsonb'::regtype
  ) THEN
    PERFORM "${mjSchema}"."spUpdateQueryField"(p_data := jsonb_build_object(
    'Description', p_Description_8b840164046b,
    'DetectionMethod', p_DetectionMethod_8b840164046b,
    'ID', p_ID_8b840164046b
  ));
  ELSE
    PERFORM "${mjSchema}"."spUpdateQueryField"(p_Description := p_Description_8b840164046b, p_DetectionMethod := p_DetectionMethod_8b840164046b, p_ID := p_ID_8b840164046b);
  END IF;
END $mj$;

-- Save MJ: Query Fields (core SP call only)
DO $mj$
DECLARE
  p_Description_7ba1b2a93fdb TEXT;
  p_DetectionMethod_7ba1b2a93fdb VARCHAR(50);
  p_ID_7ba1b2a93fdb UUID;
BEGIN
  p_Description_7ba1b2a93fdb := 'Raw numeric value of the answer when the data type is numeric, used for sorting or scale calculations.';
  p_DetectionMethod_7ba1b2a93fdb := 'AI';
  p_ID_7ba1b2a93fdb := '1E91E652-31B5-476B-AAB2-E9EBC162F4AA';
  IF EXISTS (
    SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
     WHERE n.nspname = '${mjSchema}' AND p.proname = 'spUpdateQueryField'
       AND p.pronargs = 1 AND p.proargtypes[0] = 'jsonb'::regtype
  ) THEN
    PERFORM "${mjSchema}"."spUpdateQueryField"(p_data := jsonb_build_object(
    'Description', p_Description_7ba1b2a93fdb,
    'DetectionMethod', p_DetectionMethod_7ba1b2a93fdb,
    'ID', p_ID_7ba1b2a93fdb
  ));
  ELSE
    PERFORM "${mjSchema}"."spUpdateQueryField"(p_Description := p_Description_7ba1b2a93fdb, p_DetectionMethod := p_DetectionMethod_7ba1b2a93fdb, p_ID := p_ID_7ba1b2a93fdb);
  END IF;
END $mj$;

-- Save MJ: Query Parameters (core SP call only)
DO $mj$
DECLARE
  p_Description_bcde681a74e8 TEXT;
  p_ID_bcde681a74e8 UUID;
BEGIN
  p_Description_bcde681a74e8 := 'Unique identifier of the form for which answer summaries and value counts are generated.';
  p_ID_bcde681a74e8 := 'AD97D8D3-4B7B-440D-875E-2A04B4CB7AEB';
  IF EXISTS (
    SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
     WHERE n.nspname = '${mjSchema}' AND p.proname = 'spUpdateQueryParameter'
       AND p.pronargs = 1 AND p.proargtypes[0] = 'jsonb'::regtype
  ) THEN
    PERFORM "${mjSchema}"."spUpdateQueryParameter"(p_data := jsonb_build_object(
    'Description', p_Description_bcde681a74e8,
    'ID', p_ID_bcde681a74e8
  ));
  ELSE
    PERFORM "${mjSchema}"."spUpdateQueryParameter"(p_Description := p_Description_bcde681a74e8, p_ID := p_ID_bcde681a74e8);
  END IF;
END $mj$;

-- Save MJ: Query Parameters (core SP call only)
DO $mj$
DECLARE
  p_Description_a409a701b022 TEXT;
  p_ID_a409a701b022 UUID;
BEGIN
  p_Description_a409a701b022 := 'Optional identifier to filter answers to a specific version of the form; if omitted, responses across all versions are included.';
  p_ID_a409a701b022 := 'BD1A4F78-CF41-4AE3-A410-AFE84B2DB78B';
  IF EXISTS (
    SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
     WHERE n.nspname = '${mjSchema}' AND p.proname = 'spUpdateQueryParameter'
       AND p.pronargs = 1 AND p.proargtypes[0] = 'jsonb'::regtype
  ) THEN
    PERFORM "${mjSchema}"."spUpdateQueryParameter"(p_data := jsonb_build_object(
    'Description', p_Description_a409a701b022,
    'ID', p_ID_a409a701b022
  ));
  ELSE
    PERFORM "${mjSchema}"."spUpdateQueryParameter"(p_Description := p_Description_a409a701b022, p_ID := p_ID_a409a701b022);
  END IF;
END $mj$;

-- Save MJ: Query Fields (core SP call only)
DO $mj$
DECLARE
  p_Description_4c4885454343 TEXT;
  p_DetectionMethod_4c4885454343 VARCHAR(50);
  p_ID_4c4885454343 UUID;
BEGIN
  p_Description_4c4885454343 := 'Comma-separated list of all question types present on the page.';
  p_DetectionMethod_4c4885454343 := 'AI';
  p_ID_4c4885454343 := 'E7A70EC4-8EDF-44D7-BC76-082D2749DFE2';
  IF EXISTS (
    SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
     WHERE n.nspname = '${mjSchema}' AND p.proname = 'spUpdateQueryField'
       AND p.pronargs = 1 AND p.proargtypes[0] = 'jsonb'::regtype
  ) THEN
    PERFORM "${mjSchema}"."spUpdateQueryField"(p_data := jsonb_build_object(
    'Description', p_Description_4c4885454343,
    'DetectionMethod', p_DetectionMethod_4c4885454343,
    'ID', p_ID_4c4885454343
  ));
  ELSE
    PERFORM "${mjSchema}"."spUpdateQueryField"(p_Description := p_Description_4c4885454343, p_DetectionMethod := p_DetectionMethod_4c4885454343, p_ID := p_ID_4c4885454343);
  END IF;
END $mj$;

-- Save MJ: Query Fields (core SP call only)
DO $mj$
DECLARE
  p_Description_77cba32875c9 TEXT;
  p_DetectionMethod_77cba32875c9 VARCHAR(50);
  p_ID_77cba32875c9 UUID;
BEGIN
  p_Description_77cba32875c9 := 'Total number of unique form responses that included an answer to at least one question on this page.';
  p_DetectionMethod_77cba32875c9 := 'AI';
  p_ID_77cba32875c9 := 'D19342FE-45F8-44C0-AAEB-5510F96C44F2';
  IF EXISTS (
    SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
     WHERE n.nspname = '${mjSchema}' AND p.proname = 'spUpdateQueryField'
       AND p.pronargs = 1 AND p.proargtypes[0] = 'jsonb'::regtype
  ) THEN
    PERFORM "${mjSchema}"."spUpdateQueryField"(p_data := jsonb_build_object(
    'Description', p_Description_77cba32875c9,
    'DetectionMethod', p_DetectionMethod_77cba32875c9,
    'ID', p_ID_77cba32875c9
  ));
  ELSE
    PERFORM "${mjSchema}"."spUpdateQueryField"(p_Description := p_Description_77cba32875c9, p_DetectionMethod := p_DetectionMethod_77cba32875c9, p_ID := p_ID_77cba32875c9);
  END IF;
END $mj$;

-- Save MJ: Query Fields (core SP call only)
DO $mj$
DECLARE
  p_Description_a7c30bb963dc TEXT;
  p_DetectionMethod_a7c30bb963dc VARCHAR(50);
  p_ID_a7c30bb963dc UUID;
BEGIN
  p_Description_a7c30bb963dc := 'Unique identifier of the form page defined in the form version snapshot.';
  p_DetectionMethod_a7c30bb963dc := 'AI';
  p_ID_a7c30bb963dc := 'B4A36EA3-6C8D-4732-8B3F-622BF45CF471';
  IF EXISTS (
    SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
     WHERE n.nspname = '${mjSchema}' AND p.proname = 'spUpdateQueryField'
       AND p.pronargs = 1 AND p.proargtypes[0] = 'jsonb'::regtype
  ) THEN
    PERFORM "${mjSchema}"."spUpdateQueryField"(p_data := jsonb_build_object(
    'Description', p_Description_a7c30bb963dc,
    'DetectionMethod', p_DetectionMethod_a7c30bb963dc,
    'ID', p_ID_a7c30bb963dc
  ));
  ELSE
    PERFORM "${mjSchema}"."spUpdateQueryField"(p_Description := p_Description_a7c30bb963dc, p_DetectionMethod := p_DetectionMethod_a7c30bb963dc, p_ID := p_ID_a7c30bb963dc);
  END IF;
END $mj$;

-- Save MJ: Query Fields (core SP call only)
DO $mj$
DECLARE
  p_Description_bedadd8c5fd4 TEXT;
  p_DetectionMethod_bedadd8c5fd4 VARCHAR(50);
  p_ID_bedadd8c5fd4 UUID;
BEGIN
  p_Description_bedadd8c5fd4 := 'Title or heading displayed for the page.';
  p_DetectionMethod_bedadd8c5fd4 := 'AI';
  p_ID_bedadd8c5fd4 := 'F8DC53E9-A1F0-4D43-8A6B-64318520A95E';
  IF EXISTS (
    SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
     WHERE n.nspname = '${mjSchema}' AND p.proname = 'spUpdateQueryField'
       AND p.pronargs = 1 AND p.proargtypes[0] = 'jsonb'::regtype
  ) THEN
    PERFORM "${mjSchema}"."spUpdateQueryField"(p_data := jsonb_build_object(
    'Description', p_Description_bedadd8c5fd4,
    'DetectionMethod', p_DetectionMethod_bedadd8c5fd4,
    'ID', p_ID_bedadd8c5fd4
  ));
  ELSE
    PERFORM "${mjSchema}"."spUpdateQueryField"(p_Description := p_Description_bedadd8c5fd4, p_DetectionMethod := p_DetectionMethod_bedadd8c5fd4, p_ID := p_ID_bedadd8c5fd4);
  END IF;
END $mj$;

-- Save MJ: Query Fields (core SP call only)
DO $mj$
DECLARE
  p_Description_06a9778f2603 TEXT;
  p_DetectionMethod_06a9778f2603 VARCHAR(50);
  p_ID_06a9778f2603 UUID;
BEGIN
  p_Description_06a9778f2603 := 'Numerical position specifying the order in which the page is displayed.';
  p_DetectionMethod_06a9778f2603 := 'AI';
  p_ID_06a9778f2603 := '643D7C3E-538E-4E12-930D-C85C4FA35233';
  IF EXISTS (
    SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
     WHERE n.nspname = '${mjSchema}' AND p.proname = 'spUpdateQueryField'
       AND p.pronargs = 1 AND p.proargtypes[0] = 'jsonb'::regtype
  ) THEN
    PERFORM "${mjSchema}"."spUpdateQueryField"(p_data := jsonb_build_object(
    'Description', p_Description_06a9778f2603,
    'DetectionMethod', p_DetectionMethod_06a9778f2603,
    'ID', p_ID_06a9778f2603
  ));
  ELSE
    PERFORM "${mjSchema}"."spUpdateQueryField"(p_Description := p_Description_06a9778f2603, p_DetectionMethod := p_DetectionMethod_06a9778f2603, p_ID := p_ID_06a9778f2603);
  END IF;
END $mj$;

-- Save MJ: Query Parameters (core SP call only)
DO $mj$
DECLARE
  p_Description_e70e6b1aeda4 TEXT;
  p_ID_e70e6b1aeda4 UUID;
BEGIN
  p_Description_e70e6b1aeda4 := 'Filters the layout and response counts to a specific form version; if omitted, the query defaults to the currently published form version layout and aggregates responses across all versions.';
  p_ID_e70e6b1aeda4 := '2152F93E-C190-49C6-8A18-1BDFD516B875';
  IF EXISTS (
    SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
     WHERE n.nspname = '${mjSchema}' AND p.proname = 'spUpdateQueryParameter'
       AND p.pronargs = 1 AND p.proargtypes[0] = 'jsonb'::regtype
  ) THEN
    PERFORM "${mjSchema}"."spUpdateQueryParameter"(p_data := jsonb_build_object(
    'Description', p_Description_e70e6b1aeda4,
    'ID', p_ID_e70e6b1aeda4
  ));
  ELSE
    PERFORM "${mjSchema}"."spUpdateQueryParameter"(p_Description := p_Description_e70e6b1aeda4, p_ID := p_ID_e70e6b1aeda4);
  END IF;
END $mj$;

-- Save MJ: Query Parameters (core SP call only)
DO $mj$
DECLARE
  p_Description_2e112cec9cb1 TEXT;
  p_ID_2e112cec9cb1 UUID;
BEGIN
  p_Description_2e112cec9cb1 := 'Unique identifier of the form to generate page reach statistics for.';
  p_ID_2e112cec9cb1 := 'E5FA99A8-6733-4CE4-9E1F-1FA2EBB61F36';
  IF EXISTS (
    SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
     WHERE n.nspname = '${mjSchema}' AND p.proname = 'spUpdateQueryParameter'
       AND p.pronargs = 1 AND p.proargtypes[0] = 'jsonb'::regtype
  ) THEN
    PERFORM "${mjSchema}"."spUpdateQueryParameter"(p_data := jsonb_build_object(
    'Description', p_Description_2e112cec9cb1,
    'ID', p_ID_2e112cec9cb1
  ));
  ELSE
    PERFORM "${mjSchema}"."spUpdateQueryParameter"(p_Description := p_Description_2e112cec9cb1, p_ID := p_ID_2e112cec9cb1);
  END IF;
END $mj$;

-- ---- Second push: the corrections MJ's template param extraction made necessary (see header). ----

-- Save MJ: Template Params (core SP call only)
DO $mj$
DECLARE
  p_Description_9f7b66ce5ee0 TEXT;
  p_ID_9f7b66ce5ee0 UUID;
BEGIN
  p_Description_9f7b66ce5ee0 := 'The natural-language description of the form to design.';
  p_ID_9f7b66ce5ee0 := '1C2D3E4F-5A6B-4C7D-8E9F-0A1B2C3D4E5F';
  IF EXISTS (
    SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
     WHERE n.nspname = '${mjSchema}' AND p.proname = 'spUpdateTemplateParam'
       AND p.pronargs = 1 AND p.proargtypes[0] = 'jsonb'::regtype
  ) THEN
    PERFORM "${mjSchema}"."spUpdateTemplateParam"(p_data := jsonb_build_object(
    'Description', p_Description_9f7b66ce5ee0,
    'ID', p_ID_9f7b66ce5ee0
  ));
  ELSE
    PERFORM "${mjSchema}"."spUpdateTemplateParam"(p_Description := p_Description_9f7b66ce5ee0, p_ID := p_ID_9f7b66ce5ee0);
  END IF;
END $mj$;
