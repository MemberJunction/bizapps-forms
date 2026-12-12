-- =============================================================================================
-- MJ Forms v7.0.x — Consolidated Release Metadata Sync (PostgreSQL, MJ 6.3 line)
-- =============================================================================================
DO $$
DECLARE
    v_ActionCatID UUID;
    v_SystemUserID UUID;
    v_CosAgentID UUID;
    v_ActID UUID;
    v_RemoteOpCatID UUID;
    v_ReminderJobTypeID UUID;
BEGIN
    SELECT "ID" INTO v_ActionCatID FROM ${mjSchema}."ActionCategory" WHERE "Name" = 'Forms' LIMIT 1;
    IF NOT EXISTS (SELECT 1 FROM ${mjSchema}."Action" WHERE "ID" = '45695031-6941-4250-A22E-347FFEFBF175') THEN
        INSERT INTO ${mjSchema}."Action" ("ID", "Name", "Description", "DriverClass", "Type", "CategoryID", "Status", "IconClass", "IsIdempotent", "__mj_CreatedAt", "__mj_UpdatedAt")
        VALUES ('45695031-6941-4250-A22E-347FFEFBF175', 'Forms: Settle Publish Review', 'The last step of a form''s publish-approval workflow. Reads the reviewer''s decision from the workflow''s own approval step and publishes the version under review, or marks it Rejected. It takes only the version: the decision is never an input, so invoking it directly cannot publish an unapproved version. Idempotent — a version already settled reports its outcome again.', 'Forms: Settle Publish Review', 'Custom', v_ActionCatID, 'Active', 'fa-solid fa-stamp', TRUE, NOW(), NOW());
    ELSE
        UPDATE ${mjSchema}."Action" SET "Description" = 'The last step of a form''s publish-approval workflow. Reads the reviewer''s decision from the workflow''s own approval step and publishes the version under review, or marks it Rejected. It takes only the version: the decision is never an input, so invoking it directly cannot publish an unapproved version. Idempotent — a version already settled reports its outcome again.', "Status" = 'Active', "IconClass" = 'fa-solid fa-stamp', "IsIdempotent" = TRUE, "__mj_UpdatedAt" = NOW() WHERE "ID" = '45695031-6941-4250-A22E-347FFEFBF175';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM ${mjSchema}."ActionParam" WHERE "ID" = '07671A21-A238-4879-9425-93A5C45FEB21') THEN
        INSERT INTO ${mjSchema}."ActionParam" ("ID", "ActionID", "Name", "Type", "ValueType", "IsArray", "IsRequired", "Description", "__mj_CreatedAt", "__mj_UpdatedAt")
        VALUES ('07671A21-A238-4879-9425-93A5C45FEB21', '45695031-6941-4250-A22E-347FFEFBF175', 'FormVersionID', 'Input', 'Scalar', FALSE, TRUE, 'The MJ_BizApps_Forms: Form Versions row under review.', NOW(), NOW());
    END IF;
    IF NOT EXISTS (SELECT 1 FROM ${mjSchema}."ActionParam" WHERE "ID" = '3242AEE3-59C2-4880-994E-93172206FE20') THEN
        INSERT INTO ${mjSchema}."ActionParam" ("ID", "ActionID", "Name", "Type", "ValueType", "IsArray", "IsRequired", "Description", "__mj_CreatedAt", "__mj_UpdatedAt")
        VALUES ('3242AEE3-59C2-4880-994E-93172206FE20', '45695031-6941-4250-A22E-347FFEFBF175', 'Outcome', 'Output', 'Scalar', FALSE, FALSE, 'Published or Rejected.', NOW(), NOW());
    END IF;
    IF NOT EXISTS (SELECT 1 FROM ${mjSchema}."ActionResultCode" WHERE "ID" = 'F3537CD2-6251-4419-969C-21AAFAA980F5') THEN
        INSERT INTO ${mjSchema}."ActionResultCode" ("ID", "ActionID", "ResultCode", "IsSuccess", "Description", "__mj_CreatedAt", "__mj_UpdatedAt")
        VALUES ('F3537CD2-6251-4419-969C-21AAFAA980F5', '45695031-6941-4250-A22E-347FFEFBF175', 'SUCCESS', TRUE, 'The version was published or rejected (or already had been).', NOW(), NOW());
    END IF;
    IF NOT EXISTS (SELECT 1 FROM ${mjSchema}."ActionResultCode" WHERE "ID" = 'BD3D76E1-686D-4B49-A422-5740D1B087C3') THEN
        INSERT INTO ${mjSchema}."ActionResultCode" ("ID", "ActionID", "ResultCode", "IsSuccess", "Description", "__mj_CreatedAt", "__mj_UpdatedAt")
        VALUES ('BD3D76E1-686D-4B49-A422-5740D1B087C3', '45695031-6941-4250-A22E-347FFEFBF175', 'NOT_DECIDED', FALSE, 'The workflow''s approval step has not been decided, so there is nothing to settle.', NOW(), NOW());
    END IF;
    IF NOT EXISTS (SELECT 1 FROM ${mjSchema}."ActionResultCode" WHERE "ID" = 'F3DD2632-E783-42E3-9DAF-876735465092') THEN
        INSERT INTO ${mjSchema}."ActionResultCode" ("ID", "ActionID", "ResultCode", "IsSuccess", "Description", "__mj_CreatedAt", "__mj_UpdatedAt")
        VALUES ('F3DD2632-E783-42E3-9DAF-876735465092', '45695031-6941-4250-A22E-347FFEFBF175', 'MISSING_PARAMETERS', FALSE, 'FormVersionID was not given.', NOW(), NOW());
    END IF;
    IF NOT EXISTS (SELECT 1 FROM ${mjSchema}."ActionResultCode" WHERE "ID" = 'FEA65235-3808-40A9-9230-6B624A137F99') THEN
        INSERT INTO ${mjSchema}."ActionResultCode" ("ID", "ActionID", "ResultCode", "IsSuccess", "Description", "__mj_CreatedAt", "__mj_UpdatedAt")
        VALUES ('FEA65235-3808-40A9-9230-6B624A137F99', '45695031-6941-4250-A22E-347FFEFBF175', 'FAILED', FALSE, 'The version could not be settled; the message says why.', NOW(), NOW());
    END IF;
    UPDATE ${mjSchema}."Application" SET "DefaultForNewUser" = FALSE, "DefaultSequence" = 410, "__mj_UpdatedAt" = NOW() WHERE "ID" = 'BFB97C57-4552-4643-8933-A0B2D76544D8';
    UPDATE ${mjSchema}."Application" SET "Status" = 'Disabled', "DefaultForNewUser" = FALSE, "__mj_UpdatedAt" = NOW() WHERE LOWER("Name") = LOWER('__mj_BizAppsForms');
    IF NOT EXISTS (SELECT 1 FROM ${mjSchema}."Component" WHERE "ID" = '27E62AC0-ECA6-4F6B-8471-0805FAA21D6B') THEN
        INSERT INTO ${mjSchema}."Component" ("ID", "ApplicationID", "Name", "Namespace", "Version", "Title", "Description", "Type", "Status", "ApprovalStatus", "ExecutionMode", "DriverClass", "Icon", "Category", "SupportedSurfaces", "Specification", "__mj_CreatedAt", "__mj_UpdatedAt")
        VALUES ('27E62AC0-ECA6-4F6B-8471-0805FAA21D6B', 'BFB97C57-4552-4643-8933-A0B2D76544D8', 'FormsOverview', 'Forms/Widgets', '1.0.0', 'Forms Overview', 'Summary KPIs for published forms, draft forms, and completed form responses.', 'Widget', 'Published', 'Approved', 'Compiled', 'FormsOverviewWidget', 'fa-solid fa-file-lines', 'Forms', 'home,dashboard,desktop-widget', '{"name":"FormsOverview","namespace":"Forms/Widgets","version":"1.0.0","title":"Forms Overview","description":"Summary KPIs for published forms, draft forms, and completed form responses.","type":"widget","driverClass":"FormsOverviewWidget","defaultColSpan":6,"supportedSurfaces":["home","dashboard","desktop-widget"]}', NOW(), NOW());
    ELSE
        UPDATE ${mjSchema}."Component" SET "Title" = 'Forms Overview', "Description" = 'Summary KPIs for published forms, draft forms, and completed form responses.', "Status" = 'Published', "SupportedSurfaces" = 'home,dashboard,desktop-widget', "Specification" = '{"name":"FormsOverview","namespace":"Forms/Widgets","version":"1.0.0","title":"Forms Overview","description":"Summary KPIs for published forms, draft forms, and completed form responses.","type":"widget","driverClass":"FormsOverviewWidget","defaultColSpan":6,"supportedSurfaces":["home","dashboard","desktop-widget"]}', "__mj_UpdatedAt" = NOW() WHERE "ID" = '27E62AC0-ECA6-4F6B-8471-0805FAA21D6B';
    END IF;
    SELECT "ID" INTO v_SystemUserID FROM ${mjSchema}."User" WHERE "Name" = 'System' LIMIT 1;
    IF v_SystemUserID IS NOT NULL THEN
        IF NOT EXISTS (SELECT 1 FROM ${mjSchema}."AISkill" WHERE "ID" = 'AB3DD123-75A2-473D-829A-1258CD872F4D') THEN
            INSERT INTO ${mjSchema}."AISkill" ("ID", "Name", "Description", "Instructions", "Status", "ActivationMode", "Category", "IconClass", "Color", "CreatedByUserID", "__mj_CreatedAt", "__mj_UpdatedAt")
            VALUES ('AB3DD123-75A2-473D-829A-1258CD872F4D', 'Forms', 'Author forms from briefs or starter templates, inspect form definitions, distributions, responses, scores, and automation runs in MJ Forms with strict role- and RLS-scoped visibility. Installed by the MJ Forms app.', '# MJ Forms Skill

**MJ Forms** (`mj-bizapps-forms`) is installed in this MemberJunction workspace. Use this skill whenever the user wants to draft or inspect forms, surveys, or intake workflows; check distribution links and response volume; summarize respondent submissions and written-response scores; or review form automation and entity-binding outcomes.

## 1. Core Data Access, Authorization & RLS Rules

- **Always read through `RunView` or the bound typed authoring actions under the caller''s `ContextUser` — NEVER execute raw SQL.**
- Row-Level Security and entity permissions strictly isolate form data per caller:
  - `Form Respondent` sessions are scoped by `MJ Forms: Respondent Own Response` (`CAST(ID AS NVARCHAR(450)) = ''{{ScopeResourceID}}''`), `MJ Forms: Respondent Own Response Answers`, and `MJ Forms: Respondent Own Distribution`, and may never read other respondents'' submissions or author forms.
  - Interactive form authoring (`Forms: Generate Form From Brief` and `Forms: Create Form From Template`) checks caller authoring permissions before invoking the model or writing records, and saves using the caller''s own permissions.
  - On-submit automation hooks (`Forms: Upsert Respondent Person`, `Forms: Send Confirmation Email`, `Forms: Create Followup Task`, `Forms: Analyze Written Responses`, `Forms: Bind Response To Entity`) run under the `Forms Automation Runner` service role rather than direct user calls.
- Never claim or infer responses, distributions, or forms outside what `RunView` returns for the caller.

## 2. Core Entities & Key Fields

| Entity Name | Purpose & Key Fields |
| --- | --- |
| `MJ_BizApps_Forms: Forms` | Form definitions: `Name`, `Description`, `CategoryID`, `StyleID`, `Status` (`Draft`, `Published`, `Closed`), `OwnerUserID`, `RenderMode` (`OneQuestion`, `Scroll`), `IsTemplate`, `RequiresPublishApproval`, `PublishApproverRoleID`. |
| `MJ_BizApps_Forms: Form Versions` | Immutable published snapshots of a form used to anchor responses. |
| `MJ_BizApps_Forms: Form Pages`, `Form Questions`, `Form Question Options`, `Form Screens` | Form structure: page `DisplayOrder` / `ConditionalRule`, question `QuestionType` (`ShortText`, `LongText`, `SingleChoice`, `MultiChoice`, `Dropdown`, `NPS`, `Rating`, `OpinionScale`, `Matrix`, `Date`, `Email`, `Phone`, `FileUpload`, `YesNo`, etc.), `Prompt`, `IsRequired`, `ScoringConfig`, and Welcome/Ending screens. |
| `MJ_BizApps_Forms: Form Distributions` | Publishing channels & links: `FormID`, `Name`, `Slug`, `ChannelType` (`PublicLink`, `Email`, `Embed`, `QR`), `Status` (`Draft`, `Active`, `Closed`), `OpenAt`, `CloseAt`, `MaxResponses`, `ResponseCount`, `AllowDeviceResume`, `IsActive`. |
| `MJ_BizApps_Forms: Form Responses` | Submitted or in-progress responses: `FormID`, `FormVersionID`, `FormDistributionID`, `Status` (`Partial`, `Complete`, `Disqualified`), `RespondentPersonID`, `StartedAt`, `SubmittedAt`. |
| `MJ_BizApps_Forms: Form Response Answers` | Per-question answers: `ResponseID`, `QuestionID`, `TextValue`, `NumericValue`, `DateValue`, `BooleanValue`, `JSONValue`, `FileID`, `Score`, `ScoreRationale`. |
| `MJ_BizApps_Forms: Form Automations`, `Form Automation Events`, `Form Automation Runs` | Post-submit automation definitions (`TargetType`: `Action`, `Agent`, `EntityBinding`; `Trigger`: `OnComplete`, `OnPartial`, `OnCompleteOrPartial`) and run logs (`Status`: `Pending`, `Running`, `Succeeded`, `Failed`, `Skipped`, `ErrorMessage`). |
| `MJ_BizApps_Forms: Form Entity Bindings` & `Form Entity Binding Records` | Declarative mapping from form answers into target MJ entities (`TargetEntityName`, `Outcome`: `Created`, `Merged`, `Skipped`, `Unchanged`). |
| `MJ_BizApps_Forms: Form Uploads` | Upload provenance ledger for `FileUpload` answers. |
| `MJ_BizApps_Forms: Form Categories` & `Form Styles` | Taxonomy (`Name`, `ParentID`, `IsActive`) and visual themes. |

## 3. Bound Typed Actions Playbook

1. **Draft a new form from a description (`Forms: Generate Form From Brief`):**
   - Pass `Brief` (required natural-language description), optional `OwnerUserID` (defaulting to caller), optional `OnSubmitMode` (`Legacy` or `Configured`), optional `Automations`, and optional `PublishImmediately` (default `false` — confirm with the user before setting `PublishImmediately = true`).
   - Note that the Designer LLM authors questions only and never wires side-effect automations on its own.
2. **Instantiate a starter template (`Forms: Create Form From Template`):**
   - Pass `TemplateKey` (e.g. Contact, RSVP, NPS/feedback, Lead capture, Application), optional `OwnerUserID`, and optional `PublishImmediately` (default `false`).

## 4. Common Chief of Staff Workflows

- **Response & NPS digest:** Query `MJ_BizApps_Forms: Form Responses` (`Status = ''Complete''`, ordered by `SubmittedAt DESC`) and join answers from `MJ_BizApps_Forms: Form Response Answers` to summarize completion volume, numeric/NPS averages, and AI-scored `Score` / `ScoreRationale` highlights.
- **Distribution & intake health:** Query `MJ_BizApps_Forms: Form Distributions` (`Status = ''Active''`) to flag forms approaching `MaxResponses` or `CloseAt`, and check `MJ_BizApps_Forms: Form Automation Runs` where `Status = ''Failed''` to surface broken downstream workflows.
- **Publish-approval queue:** Query `MJ_BizApps_Forms: Forms` where `RequiresPublishApproval = 1` and `Status = ''Draft''` to help owners see forms awaiting review.
', 'Active', 'Auto', 'Productivity', 'fa-solid fa-list-check', '#2563EB', v_SystemUserID, NOW(), NOW());
        ELSE
            UPDATE ${mjSchema}."AISkill" SET "Description" = 'Author forms from briefs or starter templates, inspect form definitions, distributions, responses, scores, and automation runs in MJ Forms with strict role- and RLS-scoped visibility. Installed by the MJ Forms app.', "Instructions" = '# MJ Forms Skill

**MJ Forms** (`mj-bizapps-forms`) is installed in this MemberJunction workspace. Use this skill whenever the user wants to draft or inspect forms, surveys, or intake workflows; check distribution links and response volume; summarize respondent submissions and written-response scores; or review form automation and entity-binding outcomes.

## 1. Core Data Access, Authorization & RLS Rules

- **Always read through `RunView` or the bound typed authoring actions under the caller''s `ContextUser` — NEVER execute raw SQL.**
- Row-Level Security and entity permissions strictly isolate form data per caller:
  - `Form Respondent` sessions are scoped by `MJ Forms: Respondent Own Response` (`CAST(ID AS NVARCHAR(450)) = ''{{ScopeResourceID}}''`), `MJ Forms: Respondent Own Response Answers`, and `MJ Forms: Respondent Own Distribution`, and may never read other respondents'' submissions or author forms.
  - Interactive form authoring (`Forms: Generate Form From Brief` and `Forms: Create Form From Template`) checks caller authoring permissions before invoking the model or writing records, and saves using the caller''s own permissions.
  - On-submit automation hooks (`Forms: Upsert Respondent Person`, `Forms: Send Confirmation Email`, `Forms: Create Followup Task`, `Forms: Analyze Written Responses`, `Forms: Bind Response To Entity`) run under the `Forms Automation Runner` service role rather than direct user calls.
- Never claim or infer responses, distributions, or forms outside what `RunView` returns for the caller.

## 2. Core Entities & Key Fields

| Entity Name | Purpose & Key Fields |
| --- | --- |
| `MJ_BizApps_Forms: Forms` | Form definitions: `Name`, `Description`, `CategoryID`, `StyleID`, `Status` (`Draft`, `Published`, `Closed`), `OwnerUserID`, `RenderMode` (`OneQuestion`, `Scroll`), `IsTemplate`, `RequiresPublishApproval`, `PublishApproverRoleID`. |
| `MJ_BizApps_Forms: Form Versions` | Immutable published snapshots of a form used to anchor responses. |
| `MJ_BizApps_Forms: Form Pages`, `Form Questions`, `Form Question Options`, `Form Screens` | Form structure: page `DisplayOrder` / `ConditionalRule`, question `QuestionType` (`ShortText`, `LongText`, `SingleChoice`, `MultiChoice`, `Dropdown`, `NPS`, `Rating`, `OpinionScale`, `Matrix`, `Date`, `Email`, `Phone`, `FileUpload`, `YesNo`, etc.), `Prompt`, `IsRequired`, `ScoringConfig`, and Welcome/Ending screens. |
| `MJ_BizApps_Forms: Form Distributions` | Publishing channels & links: `FormID`, `Name`, `Slug`, `ChannelType` (`PublicLink`, `Email`, `Embed`, `QR`), `Status` (`Draft`, `Active`, `Closed`), `OpenAt`, `CloseAt`, `MaxResponses`, `ResponseCount`, `AllowDeviceResume`, `IsActive`. |
| `MJ_BizApps_Forms: Form Responses` | Submitted or in-progress responses: `FormID`, `FormVersionID`, `FormDistributionID`, `Status` (`Partial`, `Complete`, `Disqualified`), `RespondentPersonID`, `StartedAt`, `SubmittedAt`. |
| `MJ_BizApps_Forms: Form Response Answers` | Per-question answers: `ResponseID`, `QuestionID`, `TextValue`, `NumericValue`, `DateValue`, `BooleanValue`, `JSONValue`, `FileID`, `Score`, `ScoreRationale`. |
| `MJ_BizApps_Forms: Form Automations`, `Form Automation Events`, `Form Automation Runs` | Post-submit automation definitions (`TargetType`: `Action`, `Agent`, `EntityBinding`; `Trigger`: `OnComplete`, `OnPartial`, `OnCompleteOrPartial`) and run logs (`Status`: `Pending`, `Running`, `Succeeded`, `Failed`, `Skipped`, `ErrorMessage`). |
| `MJ_BizApps_Forms: Form Entity Bindings` & `Form Entity Binding Records` | Declarative mapping from form answers into target MJ entities (`TargetEntityName`, `Outcome`: `Created`, `Merged`, `Skipped`, `Unchanged`). |
| `MJ_BizApps_Forms: Form Uploads` | Upload provenance ledger for `FileUpload` answers. |
| `MJ_BizApps_Forms: Form Categories` & `Form Styles` | Taxonomy (`Name`, `ParentID`, `IsActive`) and visual themes. |

## 3. Bound Typed Actions Playbook

1. **Draft a new form from a description (`Forms: Generate Form From Brief`):**
   - Pass `Brief` (required natural-language description), optional `OwnerUserID` (defaulting to caller), optional `OnSubmitMode` (`Legacy` or `Configured`), optional `Automations`, and optional `PublishImmediately` (default `false` — confirm with the user before setting `PublishImmediately = true`).
   - Note that the Designer LLM authors questions only and never wires side-effect automations on its own.
2. **Instantiate a starter template (`Forms: Create Form From Template`):**
   - Pass `TemplateKey` (e.g. Contact, RSVP, NPS/feedback, Lead capture, Application), optional `OwnerUserID`, and optional `PublishImmediately` (default `false`).

## 4. Common Chief of Staff Workflows

- **Response & NPS digest:** Query `MJ_BizApps_Forms: Form Responses` (`Status = ''Complete''`, ordered by `SubmittedAt DESC`) and join answers from `MJ_BizApps_Forms: Form Response Answers` to summarize completion volume, numeric/NPS averages, and AI-scored `Score` / `ScoreRationale` highlights.
- **Distribution & intake health:** Query `MJ_BizApps_Forms: Form Distributions` (`Status = ''Active''`) to flag forms approaching `MaxResponses` or `CloseAt`, and check `MJ_BizApps_Forms: Form Automation Runs` where `Status = ''Failed''` to surface broken downstream workflows.
- **Publish-approval queue:** Query `MJ_BizApps_Forms: Forms` where `RequiresPublishApproval = 1` and `Status = ''Draft''` to help owners see forms awaiting review.
', "Status" = 'Active', "ActivationMode" = 'Auto', "__mj_UpdatedAt" = NOW() WHERE "ID" = 'AB3DD123-75A2-473D-829A-1258CD872F4D';
        END IF;
        SELECT "ID" INTO v_CosAgentID FROM ${mjSchema}."AIAgent" WHERE "Name" = 'Chief of Staff' LIMIT 1;
        IF v_CosAgentID IS NOT NULL AND NOT EXISTS (SELECT 1 FROM ${mjSchema}."AIAgentSkill" WHERE "ID" = '57AF0F5A-1D90-4DF6-8D88-1A71E04C85F1' OR ("AgentID" = v_CosAgentID AND "SkillID" = 'AB3DD123-75A2-473D-829A-1258CD872F4D')) THEN
            INSERT INTO ${mjSchema}."AIAgentSkill" ("ID", "AgentID", "SkillID", "Status", "__mj_CreatedAt", "__mj_UpdatedAt")
            VALUES ('57AF0F5A-1D90-4DF6-8D88-1A71E04C85F1', v_CosAgentID, 'AB3DD123-75A2-473D-829A-1258CD872F4D', 'Active', NOW(), NOW());
        END IF;
        SELECT "ID" INTO v_ActID FROM ${mjSchema}."Action" WHERE "Name" = 'Forms: Generate Form From Brief' LIMIT 1;
        IF v_ActID IS NOT NULL AND NOT EXISTS (SELECT 1 FROM ${mjSchema}."AISkillAction" WHERE "ID" = 'B39D3BD2-E4B4-44E8-B3D1-97B8AF7B1A0D' OR ("SkillID" = 'AB3DD123-75A2-473D-829A-1258CD872F4D' AND "ActionID" = v_ActID)) THEN
            INSERT INTO ${mjSchema}."AISkillAction" ("ID", "SkillID", "ActionID", "Role", "ExposeToModel", "__mj_CreatedAt", "__mj_UpdatedAt")
            VALUES ('B39D3BD2-E4B4-44E8-B3D1-97B8AF7B1A0D', 'AB3DD123-75A2-473D-829A-1258CD872F4D', v_ActID, 'Tool', TRUE, NOW(), NOW());
        END IF;
        SELECT "ID" INTO v_ActID FROM ${mjSchema}."Action" WHERE "Name" = 'Forms: Create Form From Template' LIMIT 1;
        IF v_ActID IS NOT NULL AND NOT EXISTS (SELECT 1 FROM ${mjSchema}."AISkillAction" WHERE "ID" = '1A772C88-512A-4D60-A384-CCCEFA5AD748' OR ("SkillID" = 'AB3DD123-75A2-473D-829A-1258CD872F4D' AND "ActionID" = v_ActID)) THEN
            INSERT INTO ${mjSchema}."AISkillAction" ("ID", "SkillID", "ActionID", "Role", "ExposeToModel", "__mj_CreatedAt", "__mj_UpdatedAt")
            VALUES ('1A772C88-512A-4D60-A384-CCCEFA5AD748', 'AB3DD123-75A2-473D-829A-1258CD872F4D', v_ActID, 'Tool', TRUE, NOW(), NOW());
        END IF;
        SELECT "ID" INTO v_ActID FROM ${mjSchema}."Action" WHERE "Name" = 'Get Records' LIMIT 1;
        IF v_ActID IS NOT NULL AND NOT EXISTS (SELECT 1 FROM ${mjSchema}."AISkillAction" WHERE "ID" = '4F8A9C12-3D5E-4B7A-9E12-8C4D6E7F9011' OR ("SkillID" = 'AB3DD123-75A2-473D-829A-1258CD872F4D' AND "ActionID" = v_ActID)) THEN
            INSERT INTO ${mjSchema}."AISkillAction" ("ID", "SkillID", "ActionID", "Role", "ExposeToModel", "__mj_CreatedAt", "__mj_UpdatedAt")
            VALUES ('4F8A9C12-3D5E-4B7A-9E12-8C4D6E7F9011', 'AB3DD123-75A2-473D-829A-1258CD872F4D', v_ActID, 'Tool', TRUE, NOW(), NOW());
        END IF;
        SELECT "ID" INTO v_ActID FROM ${mjSchema}."Action" WHERE "Name" = 'Get Record' LIMIT 1;
        IF v_ActID IS NOT NULL AND NOT EXISTS (SELECT 1 FROM ${mjSchema}."AISkillAction" WHERE "ID" = '4F8A9C12-3D5E-4B7A-9E12-8C4D6E7F9012' OR ("SkillID" = 'AB3DD123-75A2-473D-829A-1258CD872F4D' AND "ActionID" = v_ActID)) THEN
            INSERT INTO ${mjSchema}."AISkillAction" ("ID", "SkillID", "ActionID", "Role", "ExposeToModel", "__mj_CreatedAt", "__mj_UpdatedAt")
            VALUES ('4F8A9C12-3D5E-4B7A-9E12-8C4D6E7F9012', 'AB3DD123-75A2-473D-829A-1258CD872F4D', v_ActID, 'Tool', TRUE, NOW(), NOW());
        END IF;
    END IF;
    UPDATE ${mjSchema}."EntityField" ef SET "IncludeRelatedEntityNameFieldInBaseView" = FALSE, "__mj_UpdatedAt" = NOW()
    FROM ${mjSchema}."Entity" e WHERE e."ID" = ef."EntityID" AND e."Name" = 'MJ_BizApps_Forms: Form Distribution Recipients' AND ef."Name" = 'FormResponseID';
    UPDATE ${mjSchema}."EntityField" ef SET "Configuration" = '{"Hierarchy":{"IsHierarchy":true,"MaintainClosure":true,"ClosureInheritanceScope":"Containment","MaxClosureDepth":32}}', "__mj_UpdatedAt" = NOW()
    FROM ${mjSchema}."Entity" e WHERE e."ID" = ef."EntityID" AND e."Name" = 'MJ_BizApps_Forms: Form Categories' AND ef."Name" = 'ParentID';
    SELECT "ID" INTO v_RemoteOpCatID FROM ${mjSchema}."RemoteOperationCategory" WHERE "Name" = 'Forms' LIMIT 1;
    IF NOT EXISTS (SELECT 1 FROM ${mjSchema}."RemoteOperation" WHERE "ID" = 'D7B3DC32-40BF-4CC5-9A0A-229B71ECC865' OR "OperationKey" = 'Forms.RequestPublishApproval') THEN
        INSERT INTO ${mjSchema}."RemoteOperation" ("ID", "Name", "OperationKey", "CategoryID", "Description", "InputTypeName", "InputTypeDefinition", "InputTypeIsArray", "OutputTypeName", "OutputTypeDefinition", "OutputTypeIsArray", "ExecutionMode", "RequiredScope", "RequiresSystemUser", "GenerationType", "CodeApprovalStatus", "Status", "__mj_CreatedAt", "__mj_UpdatedAt")
        VALUES ('D7B3DC32-40BF-4CC5-9A0A-229B71ECC865', 'Request Publish Approval', 'Forms.RequestPublishApproval', v_RemoteOpCatID, 'For a form that requires publish approval: build the snapshot of its current authored structure as a new version under review, and start the review workflow — a reviewer from the form''s approver role approves or rejects it as a Tasks approval, and the workflow publishes or rejects exactly that version. Refused for a form that does not require approval, has no approver role, or already has a version under review.', 'FormsRequestPublishApprovalInput', '/**
 * Input for `Forms.RequestPublishApproval`.
 *
 * For a form whose `RequiresPublishApproval` is on: the server builds the snapshot of the form''s
 * CURRENT authored structure as a new version with status `InReview`, then starts the review
 * workflow. The reviewer approves exactly that snapshot — edits made to the form afterwards are not
 * in it. Nothing the client holds is trusted, so the only input is which form.
 *
 * NO import statements — definitions are emitted verbatim into remote_operations.ts.
 */
export interface FormsRequestPublishApprovalInput {
    /** The `MJ_BizApps_Forms: Forms` row to send for review. */
    FormID: string;
}
', FALSE, 'FormsRequestPublishApprovalOutput', '/**
 * Output for `Forms.RequestPublishApproval`.
 *
 * NO import statements — definitions are emitted verbatim into remote_operations.ts.
 */
export interface FormsRequestPublishApprovalOutput {
    /** The new `MJ_BizApps_Forms: Form Versions` row, now `InReview`. It goes live only if approved. */
    FormVersionID: string;
    /** Its version number: the form''s highest existing VersionNumber plus one. */
    VersionNumber: number;
    /** The review workflow run (the parent `MJ: Tasks` row), also stored on the version. */
    WorkflowTaskID: string;
}
', FALSE, 'Sync', 'forms:write', FALSE, 'Manual', 'Approved', 'Active', NOW(), NOW());
    ELSE
        UPDATE ${mjSchema}."RemoteOperation" SET "Description" = 'For a form that requires publish approval: build the snapshot of its current authored structure as a new version under review, and start the review workflow — a reviewer from the form''s approver role approves or rejects it as a Tasks approval, and the workflow publishes or rejects exactly that version. Refused for a form that does not require approval, has no approver role, or already has a version under review.', "InputTypeDefinition" = '/**
 * Input for `Forms.RequestPublishApproval`.
 *
 * For a form whose `RequiresPublishApproval` is on: the server builds the snapshot of the form''s
 * CURRENT authored structure as a new version with status `InReview`, then starts the review
 * workflow. The reviewer approves exactly that snapshot — edits made to the form afterwards are not
 * in it. Nothing the client holds is trusted, so the only input is which form.
 *
 * NO import statements — definitions are emitted verbatim into remote_operations.ts.
 */
export interface FormsRequestPublishApprovalInput {
    /** The `MJ_BizApps_Forms: Forms` row to send for review. */
    FormID: string;
}
', "OutputTypeDefinition" = '/**
 * Output for `Forms.RequestPublishApproval`.
 *
 * NO import statements — definitions are emitted verbatim into remote_operations.ts.
 */
export interface FormsRequestPublishApprovalOutput {
    /** The new `MJ_BizApps_Forms: Form Versions` row, now `InReview`. It goes live only if approved. */
    FormVersionID: string;
    /** Its version number: the form''s highest existing VersionNumber plus one. */
    VersionNumber: number;
    /** The review workflow run (the parent `MJ: Tasks` row), also stored on the version. */
    WorkflowTaskID: string;
}
', "RequiredScope" = 'forms:write', "Status" = 'Active', "__mj_UpdatedAt" = NOW() WHERE "ID" = 'D7B3DC32-40BF-4CC5-9A0A-229B71ECC865' OR "OperationKey" = 'Forms.RequestPublishApproval';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM ${mjSchema}."RemoteOperation" WHERE "ID" = 'C18293AE-FB6F-4EEA-8755-012D96E5AA6D' OR "OperationKey" = 'Forms.ReopenResponse') THEN
        INSERT INTO ${mjSchema}."RemoteOperation" ("ID", "Name", "OperationKey", "CategoryID", "Description", "InputTypeName", "InputTypeDefinition", "InputTypeIsArray", "OutputTypeName", "OutputTypeDefinition", "OutputTypeIsArray", "ExecutionMode", "RequiredScope", "RequiresSystemUser", "GenerationType", "CodeApprovalStatus", "Status", "__mj_CreatedAt", "__mj_UpdatedAt")
        VALUES ('C18293AE-FB6F-4EEA-8755-012D96E5AA6D', 'Reopen Response', 'Forms.ReopenResponse', v_RemoteOpCatID, 'Edit after submit: the owner of a submitted response opens an edit on it while its distribution is open. Ownership needs explicit proof (a personal-link session whose recipient links the response, or the non-empty session id that submitted it); under the response row lock it records the revision being edited and returns it. No answers change: the response stays Complete and counted until one final Forms.SaveResponse naming that revision replaces them. No RequiredScope: its Authorize() admits only a magic-link session scoped to the link, which is never an API key.', 'FormsReopenResponseInput', '/**
 * Input for `Forms.ReopenResponse`: the owner of a submitted response asks to edit it while its
 * distribution is open ("Edit your response").
 *
 * Authorized only for a magic-link session scoped to the slug''s link, like `Forms.SaveResponse`; the
 * server then demands explicit proof that the caller owns the response — a personal-link (recipient)
 * session whose recipient links it, or a non-empty `x-session-id` equal to the one that submitted it.
 *
 * NO import statements — definitions are emitted verbatim into remote_operations.ts.
 */
export interface FormsReopenResponseInput {
    /** The share link''s slug; the response must have been submitted through this link. */
    Slug: string;
    /** The submitted (`Complete`) response to reopen. */
    ResponseID: string;
}
', FALSE, 'FormsReopenResponseOutput', '/**
 * Output for `Forms.ReopenResponse`.
 *
 * Reopening changes no answers: the response stays `Complete` and counted, and its sealed answers
 * stand until ONE final save naming `SubmissionRevision` (as `Forms.SaveResponse`''s
 * `EditingRevision`) replaces them. Abandoning the edit changes nothing.
 *
 * A refusal (not the owner, not submitted, the distribution closed) is `Success: false` with one
 * Message — the same sentence for every reason, so a caller holding a guessed id learns nothing.
 *
 * NO import statements — definitions are emitted verbatim into remote_operations.ts.
 */
export interface FormsReopenResponseOutput {
    /** Whether an edit is now open on the response. */
    Success: boolean;
    /** The revision being edited: send it back as `EditingRevision` on the final save. `null` when refused. */
    SubmissionRevision: number | null;
    /** Why the reopen was refused; `null` on success. */
    Message: string | null;
}
', FALSE, 'Sync', NULL, FALSE, 'Manual', 'Approved', 'Active', NOW(), NOW());
    ELSE
        UPDATE ${mjSchema}."RemoteOperation" SET "Description" = 'Edit after submit: the owner of a submitted response opens an edit on it while its distribution is open. Ownership needs explicit proof (a personal-link session whose recipient links the response, or the non-empty session id that submitted it); under the response row lock it records the revision being edited and returns it. No answers change: the response stays Complete and counted until one final Forms.SaveResponse naming that revision replaces them. No RequiredScope: its Authorize() admits only a magic-link session scoped to the link, which is never an API key.', "InputTypeDefinition" = '/**
 * Input for `Forms.ReopenResponse`: the owner of a submitted response asks to edit it while its
 * distribution is open ("Edit your response").
 *
 * Authorized only for a magic-link session scoped to the slug''s link, like `Forms.SaveResponse`; the
 * server then demands explicit proof that the caller owns the response — a personal-link (recipient)
 * session whose recipient links it, or a non-empty `x-session-id` equal to the one that submitted it.
 *
 * NO import statements — definitions are emitted verbatim into remote_operations.ts.
 */
export interface FormsReopenResponseInput {
    /** The share link''s slug; the response must have been submitted through this link. */
    Slug: string;
    /** The submitted (`Complete`) response to reopen. */
    ResponseID: string;
}
', "OutputTypeDefinition" = '/**
 * Output for `Forms.ReopenResponse`.
 *
 * Reopening changes no answers: the response stays `Complete` and counted, and its sealed answers
 * stand until ONE final save naming `SubmissionRevision` (as `Forms.SaveResponse`''s
 * `EditingRevision`) replaces them. Abandoning the edit changes nothing.
 *
 * A refusal (not the owner, not submitted, the distribution closed) is `Success: false` with one
 * Message — the same sentence for every reason, so a caller holding a guessed id learns nothing.
 *
 * NO import statements — definitions are emitted verbatim into remote_operations.ts.
 */
export interface FormsReopenResponseOutput {
    /** Whether an edit is now open on the response. */
    Success: boolean;
    /** The revision being edited: send it back as `EditingRevision` on the final save. `null` when refused. */
    SubmissionRevision: number | null;
    /** Why the reopen was refused; `null` on success. */
    Message: string | null;
}
', "RequiredScope" = NULL, "Status" = 'Active', "__mj_UpdatedAt" = NOW() WHERE "ID" = 'C18293AE-FB6F-4EEA-8755-012D96E5AA6D' OR "OperationKey" = 'Forms.ReopenResponse';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM ${mjSchema}."RemoteOperation" WHERE "ID" = 'E8A12C45-6B3F-4D89-9A1E-52C40B7E9101' OR "OperationKey" = 'Forms.AddRecipients') THEN
        INSERT INTO ${mjSchema}."RemoteOperation" ("ID", "Name", "OperationKey", "CategoryID", "Description", "InputTypeName", "InputTypeDefinition", "InputTypeIsArray", "OutputTypeName", "OutputTypeDefinition", "OutputTypeIsArray", "ExecutionMode", "RequiredScope", "RequiresSystemUser", "GenerationType", "CodeApprovalStatus", "Status", "__mj_CreatedAt", "__mj_UpdatedAt")
        VALUES ('E8A12C45-6B3F-4D89-9A1E-52C40B7E9101', 'Add Recipients', 'Forms.AddRecipients', v_RemoteOpCatID, 'Add one or more recipients to a distribution row by row; duplicate email addresses on the distribution are skipped rather than failing the batch.', 'FormsAddRecipientsInput', '/**
 * Input for `Forms.AddRecipients`: add one or more recipients to an Email distribution.
 *
 * Evaluated row by row; a duplicate email (already on the distribution, or repeated in the same call)
 * counts as skipped rather than failing the batch.
 *
 * NO import statements — definitions are emitted verbatim into remote_operations.ts.
 */
export interface FormsRecipientToAdd {
    /** The recipient''s email address; unique within the distribution. */
    Email: string;
    /** Optional display name used to greet the recipient in invitation and reminder emails. */
    Name?: string | null;
    /** Optional `MJ_BizApps_Common: People` row ID; responses from this recipient are attributed to this person. */
    PersonID?: string | null;
    /** Optional caller-owned identifier (for example a member or CRM contact ID), opaque to Forms. */
    ExternalKey?: string | null;
}

export interface FormsAddRecipientsInput {
    /** The `MJ_BizApps_Forms: Form Distributions` row to add recipients to. */
    FormDistributionID: string;
    /** Recipients to add to the distribution. */
    Recipients: FormsRecipientToAdd[];
}
', FALSE, 'FormsAddRecipientsOutput', '/**
 * Output for `Forms.AddRecipients`.
 *
 * NO import statements — definitions are emitted verbatim into remote_operations.ts.
 */
export interface FormsAddRecipientsOutput {
    /** How many new recipient rows were added. */
    Added: number;
    /** How many entries were skipped because that email is already on the distribution. */
    Skipped: number;
}
', FALSE, 'Sync', 'forms:write', FALSE, 'Manual', 'Approved', 'Active', NOW(), NOW());
    ELSE
        UPDATE ${mjSchema}."RemoteOperation" SET "Description" = 'Add one or more recipients to a distribution row by row; duplicate email addresses on the distribution are skipped rather than failing the batch.', "InputTypeDefinition" = '/**
 * Input for `Forms.AddRecipients`: add one or more recipients to an Email distribution.
 *
 * Evaluated row by row; a duplicate email (already on the distribution, or repeated in the same call)
 * counts as skipped rather than failing the batch.
 *
 * NO import statements — definitions are emitted verbatim into remote_operations.ts.
 */
export interface FormsRecipientToAdd {
    /** The recipient''s email address; unique within the distribution. */
    Email: string;
    /** Optional display name used to greet the recipient in invitation and reminder emails. */
    Name?: string | null;
    /** Optional `MJ_BizApps_Common: People` row ID; responses from this recipient are attributed to this person. */
    PersonID?: string | null;
    /** Optional caller-owned identifier (for example a member or CRM contact ID), opaque to Forms. */
    ExternalKey?: string | null;
}

export interface FormsAddRecipientsInput {
    /** The `MJ_BizApps_Forms: Form Distributions` row to add recipients to. */
    FormDistributionID: string;
    /** Recipients to add to the distribution. */
    Recipients: FormsRecipientToAdd[];
}
', "OutputTypeDefinition" = '/**
 * Output for `Forms.AddRecipients`.
 *
 * NO import statements — definitions are emitted verbatim into remote_operations.ts.
 */
export interface FormsAddRecipientsOutput {
    /** How many new recipient rows were added. */
    Added: number;
    /** How many entries were skipped because that email is already on the distribution. */
    Skipped: number;
}
', "RequiredScope" = 'forms:write', "Status" = 'Active', "__mj_UpdatedAt" = NOW() WHERE "ID" = 'E8A12C45-6B3F-4D89-9A1E-52C40B7E9101' OR "OperationKey" = 'Forms.AddRecipients';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM ${mjSchema}."RemoteOperation" WHERE "ID" = 'E8A12C45-6B3F-4D89-9A1E-52C40B7E9102' OR "OperationKey" = 'Forms.SendInvitations') THEN
        INSERT INTO ${mjSchema}."RemoteOperation" ("ID", "Name", "OperationKey", "CategoryID", "Description", "InputTypeName", "InputTypeDefinition", "InputTypeIsArray", "OutputTypeName", "OutputTypeDefinition", "OutputTypeIsArray", "ExecutionMode", "RequiredScope", "RequiresSystemUser", "GenerationType", "CodeApprovalStatus", "Status", "__mj_CreatedAt", "__mj_UpdatedAt")
        VALUES ('E8A12C45-6B3F-4D89-9A1E-52C40B7E9102', 'Send Invitations', 'Forms.SendInvitations', v_RemoteOpCatID, 'Claim due recipients on a distribution, mint and record each personal invite before sending, and deliver invitation emails after commit (or log locally and return the copyable personal links when no email provider is configured).', 'FormsSendInvitationsInput', '/**
 * Input for `Forms.SendInvitations`: mint personal links and send invitation emails for due
 * recipients of a distribution.
 *
 * NO import statements — definitions are emitted verbatim into remote_operations.ts.
 */
export interface FormsSendInvitationsInput {
    /** The `MJ_BizApps_Forms: Form Distributions` row whose recipients should be invited. */
    FormDistributionID: string;
    /** Optional subset of recipient IDs on this distribution to invite; omitted invites every due recipient. */
    RecipientIDs?: string[] | null;
}
', FALSE, 'FormsSendInvitationsOutput', '/**
 * Output for `Forms.SendInvitations`.
 *
 * Every due recipient has their personal invite minted and recorded before any email is sent. With
 * no email provider configured (`FORMS_EMAIL_PROVIDER` unset), invitations still mint, mark
 * `Invited`, log locally and return the copyable personal links in `Links`.
 *
 * NO import statements — definitions are emitted verbatim into remote_operations.ts.
 */
export interface FormsRecipientPersonalLink {
    /** The `MJ_BizApps_Forms: Form Distribution Recipients` row ID. */
    RecipientID: string;
    /** The recipient''s personal link (`$' || '{publicUrl}/f/<slug>/i/<InviteToken>`). */
    URL: string;
}

export interface FormsRecipientSendFailure {
    /** The `MJ_BizApps_Forms: Form Distribution Recipients` row ID whose email failed. */
    RecipientID: string;
    /** The recipient''s email address. */
    Email: string;
    /** Why email delivery failed (also recorded in `FormDistributionRecipient.LastSendError`). */
    Error: string;
}

export interface FormsSendInvitationsOutput {
    /** How many invitation emails were delivered by a configured email provider. */
    Sent: number;
    /** How many personal links were minted locally without email delivery (no email provider configured). */
    LinkOnly: number;
    /** Recipients whose email delivery failed; their personal link is still minted and recorded, and `LastSendError` holds the failure for retry. */
    Failed: FormsRecipientSendFailure[];
    /** The personal link for every recipient processed in this run. */
    Links: FormsRecipientPersonalLink[];
}
', FALSE, 'Sync', 'forms:write', FALSE, 'Manual', 'Approved', 'Active', NOW(), NOW());
    ELSE
        UPDATE ${mjSchema}."RemoteOperation" SET "Description" = 'Claim due recipients on a distribution, mint and record each personal invite before sending, and deliver invitation emails after commit (or log locally and return the copyable personal links when no email provider is configured).', "InputTypeDefinition" = '/**
 * Input for `Forms.SendInvitations`: mint personal links and send invitation emails for due
 * recipients of a distribution.
 *
 * NO import statements — definitions are emitted verbatim into remote_operations.ts.
 */
export interface FormsSendInvitationsInput {
    /** The `MJ_BizApps_Forms: Form Distributions` row whose recipients should be invited. */
    FormDistributionID: string;
    /** Optional subset of recipient IDs on this distribution to invite; omitted invites every due recipient. */
    RecipientIDs?: string[] | null;
}
', "OutputTypeDefinition" = '/**
 * Output for `Forms.SendInvitations`.
 *
 * Every due recipient has their personal invite minted and recorded before any email is sent. With
 * no email provider configured (`FORMS_EMAIL_PROVIDER` unset), invitations still mint, mark
 * `Invited`, log locally and return the copyable personal links in `Links`.
 *
 * NO import statements — definitions are emitted verbatim into remote_operations.ts.
 */
export interface FormsRecipientPersonalLink {
    /** The `MJ_BizApps_Forms: Form Distribution Recipients` row ID. */
    RecipientID: string;
    /** The recipient''s personal link (`$' || '{publicUrl}/f/<slug>/i/<InviteToken>`). */
    URL: string;
}

export interface FormsRecipientSendFailure {
    /** The `MJ_BizApps_Forms: Form Distribution Recipients` row ID whose email failed. */
    RecipientID: string;
    /** The recipient''s email address. */
    Email: string;
    /** Why email delivery failed (also recorded in `FormDistributionRecipient.LastSendError`). */
    Error: string;
}

export interface FormsSendInvitationsOutput {
    /** How many invitation emails were delivered by a configured email provider. */
    Sent: number;
    /** How many personal links were minted locally without email delivery (no email provider configured). */
    LinkOnly: number;
    /** Recipients whose email delivery failed; their personal link is still minted and recorded, and `LastSendError` holds the failure for retry. */
    Failed: FormsRecipientSendFailure[];
    /** The personal link for every recipient processed in this run. */
    Links: FormsRecipientPersonalLink[];
}
', "RequiredScope" = 'forms:write', "Status" = 'Active', "__mj_UpdatedAt" = NOW() WHERE "ID" = 'E8A12C45-6B3F-4D89-9A1E-52C40B7E9102' OR "OperationKey" = 'Forms.SendInvitations';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM ${mjSchema}."RemoteOperation" WHERE "ID" = 'E8A12C45-6B3F-4D89-9A1E-52C40B7E9103' OR "OperationKey" = 'Forms.SendReminders') THEN
        INSERT INTO ${mjSchema}."RemoteOperation" ("ID", "Name", "OperationKey", "CategoryID", "Description", "InputTypeName", "InputTypeDefinition", "InputTypeIsArray", "OutputTypeName", "OutputTypeDefinition", "OutputTypeIsArray", "ExecutionMode", "RequiredScope", "RequiresSystemUser", "GenerationType", "CodeApprovalStatus", "Status", "__mj_CreatedAt", "__mj_UpdatedAt")
        VALUES ('E8A12C45-6B3F-4D89-9A1E-52C40B7E9103', 'Send Reminders', 'Forms.SendReminders', v_RemoteOpCatID, 'Atomically claim due non-responders on an open Email distribution (Invited, Opened or Started, linked response not Complete, LastReminderAt older than ReminderIntervalDays, ReminderCount below MaxReminders) and send reminder emails reusing each recipient''s personal link.', 'FormsSendRemindersInput', '/**
 * Input for `Forms.SendReminders`: claim and remind due non-responders of an open Email distribution.
 *
 * NO import statements — definitions are emitted verbatim into remote_operations.ts.
 */
export interface FormsSendRemindersInput {
    /** The `MJ_BizApps_Forms: Form Distributions` row whose due recipients should be reminded. */
    FormDistributionID: string;
}
', FALSE, 'FormsSendRemindersOutput', '/**
 * Output for `Forms.SendReminders`.
 *
 * NO import statements — definitions are emitted verbatim into remote_operations.ts.
 */
export interface FormsSendRemindersOutput {
    /** How many reminder emails were delivered by a configured email provider. */
    Sent: number;
    /** How many reminders were logged locally without email delivery (no email provider configured). */
    LinkOnly: number;
    /** How many reminders were not delivered (email provider failure or an error on the recipient row); each gave its reminder slot back. */
    Failed: number;
}
', FALSE, 'Sync', 'forms:write', FALSE, 'Manual', 'Approved', 'Active', NOW(), NOW());
    ELSE
        UPDATE ${mjSchema}."RemoteOperation" SET "Description" = 'Atomically claim due non-responders on an open Email distribution (Invited, Opened or Started, linked response not Complete, LastReminderAt older than ReminderIntervalDays, ReminderCount below MaxReminders) and send reminder emails reusing each recipient''s personal link.', "InputTypeDefinition" = '/**
 * Input for `Forms.SendReminders`: claim and remind due non-responders of an open Email distribution.
 *
 * NO import statements — definitions are emitted verbatim into remote_operations.ts.
 */
export interface FormsSendRemindersInput {
    /** The `MJ_BizApps_Forms: Form Distributions` row whose due recipients should be reminded. */
    FormDistributionID: string;
}
', "OutputTypeDefinition" = '/**
 * Output for `Forms.SendReminders`.
 *
 * NO import statements — definitions are emitted verbatim into remote_operations.ts.
 */
export interface FormsSendRemindersOutput {
    /** How many reminder emails were delivered by a configured email provider. */
    Sent: number;
    /** How many reminders were logged locally without email delivery (no email provider configured). */
    LinkOnly: number;
    /** How many reminders were not delivered (email provider failure or an error on the recipient row); each gave its reminder slot back. */
    Failed: number;
}
', "RequiredScope" = 'forms:write', "Status" = 'Active', "__mj_UpdatedAt" = NOW() WHERE "ID" = 'E8A12C45-6B3F-4D89-9A1E-52C40B7E9103' OR "OperationKey" = 'Forms.SendReminders';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM ${mjSchema}."RemoteOperation" WHERE "ID" = 'E8A12C45-6B3F-4D89-9A1E-52C40B7E9104' OR "OperationKey" = 'Forms.ReissueRecipientLink') THEN
        INSERT INTO ${mjSchema}."RemoteOperation" ("ID", "Name", "OperationKey", "CategoryID", "Description", "InputTypeName", "InputTypeDefinition", "InputTypeIsArray", "OutputTypeName", "OutputTypeDefinition", "OutputTypeIsArray", "ExecutionMode", "RequiredScope", "RequiresSystemUser", "GenerationType", "CodeApprovalStatus", "Status", "__mj_CreatedAt", "__mj_UpdatedAt")
        VALUES ('E8A12C45-6B3F-4D89-9A1E-52C40B7E9104', 'Reissue Recipient Link', 'Forms.ReissueRecipientLink', v_RemoteOpCatID, 'Revoke a recipient''s previous magic-link invite and mint a fresh personal link token in the same unit of work, returning the new personal URL.', 'FormsRecipientVerbInput', '/**
 * Input for `Forms.ReissueRecipientLink` and `Forms.RevokeRecipient`: each acts on one
 * `FormDistributionRecipient` row.
 *
 * NO import statements — definitions are emitted verbatim into remote_operations.ts.
 */
export interface FormsRecipientVerbInput {
    /** The `MJ_BizApps_Forms: Form Distribution Recipients` row to act on. */
    RecipientID: string;
}
', FALSE, 'FormsReissueRecipientLinkOutput', '/**
 * Output for `Forms.ReissueRecipientLink`: revokes the recipient''s previous magic-link invite and
 * replaces `InviteToken` in the same unit of work.
 *
 * NO import statements — definitions are emitted verbatim into remote_operations.ts.
 */
export interface FormsReissueRecipientLinkOutput {
    /** The recipient whose personal link was reissued. */
    RecipientID: string;
    /** The new personal link (`$' || '{publicUrl}/f/<slug>/i/<InviteToken>`). */
    URL: string;
}
', FALSE, 'Sync', 'forms:write', FALSE, 'Manual', 'Approved', 'Active', NOW(), NOW());
    ELSE
        UPDATE ${mjSchema}."RemoteOperation" SET "Description" = 'Revoke a recipient''s previous magic-link invite and mint a fresh personal link token in the same unit of work, returning the new personal URL.', "InputTypeDefinition" = '/**
 * Input for `Forms.ReissueRecipientLink` and `Forms.RevokeRecipient`: each acts on one
 * `FormDistributionRecipient` row.
 *
 * NO import statements — definitions are emitted verbatim into remote_operations.ts.
 */
export interface FormsRecipientVerbInput {
    /** The `MJ_BizApps_Forms: Form Distribution Recipients` row to act on. */
    RecipientID: string;
}
', "OutputTypeDefinition" = '/**
 * Output for `Forms.ReissueRecipientLink`: revokes the recipient''s previous magic-link invite and
 * replaces `InviteToken` in the same unit of work.
 *
 * NO import statements — definitions are emitted verbatim into remote_operations.ts.
 */
export interface FormsReissueRecipientLinkOutput {
    /** The recipient whose personal link was reissued. */
    RecipientID: string;
    /** The new personal link (`$' || '{publicUrl}/f/<slug>/i/<InviteToken>`). */
    URL: string;
}
', "RequiredScope" = 'forms:write', "Status" = 'Active', "__mj_UpdatedAt" = NOW() WHERE "ID" = 'E8A12C45-6B3F-4D89-9A1E-52C40B7E9104' OR "OperationKey" = 'Forms.ReissueRecipientLink';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM ${mjSchema}."RemoteOperation" WHERE "ID" = 'E8A12C45-6B3F-4D89-9A1E-52C40B7E9105' OR "OperationKey" = 'Forms.RevokeRecipient') THEN
        INSERT INTO ${mjSchema}."RemoteOperation" ("ID", "Name", "OperationKey", "CategoryID", "Description", "InputTypeName", "InputTypeDefinition", "InputTypeIsArray", "OutputTypeName", "OutputTypeDefinition", "OutputTypeIsArray", "ExecutionMode", "RequiredScope", "RequiresSystemUser", "GenerationType", "CodeApprovalStatus", "Status", "__mj_CreatedAt", "__mj_UpdatedAt")
        VALUES ('E8A12C45-6B3F-4D89-9A1E-52C40B7E9105', 'Revoke Recipient', 'Forms.RevokeRecipient', v_RemoteOpCatID, 'Revoke a recipient''s personal magic-link invite, clear their stored token and mark the recipient Revoked in the same unit of work.', 'FormsRecipientVerbInput', '/**
 * Input for `Forms.ReissueRecipientLink` and `Forms.RevokeRecipient`: each acts on one
 * `FormDistributionRecipient` row.
 *
 * NO import statements — definitions are emitted verbatim into remote_operations.ts.
 */
export interface FormsRecipientVerbInput {
    /** The `MJ_BizApps_Forms: Form Distribution Recipients` row to act on. */
    RecipientID: string;
}
', FALSE, 'FormsRevokeRecipientOutput', '/**
 * Output for `Forms.RevokeRecipient`: revokes the recipient''s magic-link invite, clears their token
 * and marks the recipient `Revoked`.
 *
 * NO import statements — definitions are emitted verbatim into remote_operations.ts.
 */
export interface FormsRevokeRecipientOutput {
    /** The recipient whose personal link was revoked. */
    RecipientID: string;
    /** The recipient''s status after revocation. */
    Status: ''Revoked'';
}
', FALSE, 'Sync', 'forms:write', FALSE, 'Manual', 'Approved', 'Active', NOW(), NOW());
    ELSE
        UPDATE ${mjSchema}."RemoteOperation" SET "Description" = 'Revoke a recipient''s personal magic-link invite, clear their stored token and mark the recipient Revoked in the same unit of work.', "InputTypeDefinition" = '/**
 * Input for `Forms.ReissueRecipientLink` and `Forms.RevokeRecipient`: each acts on one
 * `FormDistributionRecipient` row.
 *
 * NO import statements — definitions are emitted verbatim into remote_operations.ts.
 */
export interface FormsRecipientVerbInput {
    /** The `MJ_BizApps_Forms: Form Distribution Recipients` row to act on. */
    RecipientID: string;
}
', "OutputTypeDefinition" = '/**
 * Output for `Forms.RevokeRecipient`: revokes the recipient''s magic-link invite, clears their token
 * and marks the recipient `Revoked`.
 *
 * NO import statements — definitions are emitted verbatim into remote_operations.ts.
 */
export interface FormsRevokeRecipientOutput {
    /** The recipient whose personal link was revoked. */
    RecipientID: string;
    /** The recipient''s status after revocation. */
    Status: ''Revoked'';
}
', "RequiredScope" = 'forms:write', "Status" = 'Active', "__mj_UpdatedAt" = NOW() WHERE "ID" = 'E8A12C45-6B3F-4D89-9A1E-52C40B7E9105' OR "OperationKey" = 'Forms.RevokeRecipient';
    END IF;
    UPDATE ${mjSchema}."RemoteOperation" SET "InputTypeDefinition" = '/**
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
    /**
     * Edit after submit: the `SubmissionRevision` `Forms.ReopenResponse` returned. A `final` save
     * carrying it replaces a submitted response''s answers when that revision is still the one open
     * for editing; absent on every ordinary save.
     */
    EditingRevision?: number;
}
', "OutputTypeDefinition" = '/**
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
    /** True when the response was already submitted and this save wrote nothing (a personal link met its submitted response). */
    AlreadySubmitted?: boolean;
    /** True when the caller may reopen this submitted response (`Forms.ReopenResponse`): they own it and the distribution is open. */
    Editable?: boolean;
    /** The response''s stored revision when it is Complete: 1 on first submission, incremented by each accepted edit. */
    SubmissionRevision?: number;
    /**
     * True when an edit was refused because the response was changed elsewhere since it was reopened
     * (another device submitted a newer revision with different answers). Nothing was written; the
     * widget reloads the response.
     */
    Conflict?: boolean;
}
', "__mj_UpdatedAt" = NOW() WHERE "OperationKey" = 'Forms.SaveResponse';
    IF NOT EXISTS (SELECT 1 FROM ${mjSchema}."ScheduledJobType" WHERE "ID" = '7B4E8A12-3D6C-4F90-B2A1-8E5F0C1D3A77' OR "DriverClass" = 'FormsRecipientReminderDriver') THEN
        INSERT INTO ${mjSchema}."ScheduledJobType" ("ID", "Name", "Description", "DriverClass", "DomainRunEntity", "DomainRunEntityFKey", "NotificationsAvailable", "__mj_CreatedAt", "__mj_UpdatedAt")
        VALUES ('7B4E8A12-3D6C-4F90-B2A1-8E5F0C1D3A77', 'Forms Recipient Reminder Sweep', 'Sweeps open Email distributions that configure ReminderIntervalDays and MaxReminders, atomically claiming due non-responders and sending reminder emails reusing their personal links. Takes no Configuration.', 'FormsRecipientReminderDriver', 'MJ_BizApps_Forms: Form Distribution Recipients', NULL, FALSE, NOW(), NOW());
    END IF;
    SELECT "ID" INTO v_ReminderJobTypeID FROM ${mjSchema}."ScheduledJobType" WHERE "DriverClass" = 'FormsRecipientReminderDriver' LIMIT 1;
    IF v_ReminderJobTypeID IS NOT NULL AND NOT EXISTS (SELECT 1 FROM ${mjSchema}."ScheduledJob" WHERE "ID" = 'A5C91E34-8B2D-4C67-9F01-3E7A6D4B8219') THEN
        INSERT INTO ${mjSchema}."ScheduledJob" ("ID", "Name", "Description", "JobTypeID", "CronExpression", "Timezone", "Status", "ConcurrencyMode", "MissedRunPolicy", "RunImmediatelyIfNeverRun", "NotifyOnSuccess", "NotifyOnFailure", "NotifyViaEmail", "NotifyViaInApp", "Configuration", "__mj_CreatedAt", "__mj_UpdatedAt")
        VALUES ('A5C91E34-8B2D-4C67-9F01-3E7A6D4B8219', 'Forms — Recipient Reminder Sweep (hourly)', 'Sends scheduled reminder emails to invited recipients on open Email distributions who have not yet submitted a Complete response.', v_ReminderJobTypeID, '0 0 * * * *', 'UTC', 'Active', 'Skip', 'RunOnce', FALSE, FALSE, FALSE, FALSE, FALSE, '{}', NOW(), NOW());
    END IF;
END $$;
