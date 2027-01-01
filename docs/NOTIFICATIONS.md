# MJ Forms — Notifications & Unified Inbox Guide

> **Developer reference for MJ Forms' integration with MemberJunction's Unified Inbox (`@memberjunction/notifications`), all 3 seeded notification types, form-level opt-in settings, deduplication rules, the internal `NotificationEngine` vs. external `CommunicationEngine` boundary, and testing.**

---

## 1. Overview & Architecture

MJ Forms separates **internal MJ user notifications** (form owners and version authors via `NotificationEngine`) from **external respondent communications** (confirmation emails, personal invitations, and reminders via `CommunicationEngine`).

All internal Unified Inbox notices flow through [`sendFormsNotification`](../packages/CoreEntitiesServer/src/shared/forms-notifications.ts) in `@mj-biz-apps/forms-core-entities-server`:

```mermaid
flowchart TB
    subgraph Internal["Internal MJ Users (NotificationEngine → Unified Inbox)"]
        DRAIN["Automation Outbox Drain\n(drain.ts → dead-letter-notice.ts)"]
        REVIEW["Publish Review Settlement\n(FormPublishReview.SettleReview)"]
        RESP["Human Response Submit\n(FormResponseEntityServer.Save)"]

        DRAIN -->|"Form Automation Failed\n(High · NeedsAction=true)"| HELPER["sendFormsNotification()\n(forms-notifications.ts)\nsourceApplicationId = Forms App ID"]
        REVIEW -->|"Forms: Publish Review Settled\n(Normal · NeedsAction=false)"| HELPER
        RESP -->|"Forms: Response Received\n(Low · NeedsAction=false,\nopt-in via Form.Settings)"| HELPER

        HELPER --> NE["NotificationEngine.Instance.SendNotification()"]
        NE --> INBOX["MJ Explorer Unified Inbox\n+ User-Preference Channels"]
    end

    subgraph Tasks["Publish Approver Requests (Delegated)"]
        REQ["FormPublishReview.RequestApproval()\n(TaskNode.Human · provider='BizAppsTasks')"] --> BT["BizApps Tasks\n(owns approver notifications)"]
    end

    subgraph External["External Respondents (CommunicationEngine)"]
        CONF["Forms: Send Confirmation Email\n(send-confirmation-email.action.ts\n→ CommunicationEngineConfirmationEmailSender)"]
        INV["Personal Invitations & Reminders\n(RecipientEmailSender.ts)"]
        CONF --> CE["CommunicationEngine.SendSingleMessage()\n(FORMS_EMAIL_PROVIDER / FORMS_EMAIL_FROM)"]
        INV --> CE
    end
```

### Key Architectural Properties

- **Shared forward-compatible dispatcher:** [`packages/CoreEntitiesServer/src/shared/forms-notifications.ts`](../packages/CoreEntitiesServer/src/shared/forms-notifications.ts) defines `ExtendedSendNotificationParams` extending `SendNotificationParams` with MJ 6.3 Edge 10 Unified Inbox fields (`priority`, `needsAction`, `sourceApplicationId`, `resourceEntityName`), stamps `FORMS_APPLICATION_ID = 'BFB97C57-4552-4643-8933-A0B2D76544D8'` (`metadata/applications/.applications.json`), configures `NotificationEngine.Instance.Config(false, contextUser)`, and calls `SendNotification`.
- **Best-effort & non-blocking:** Every emitter catches errors and logs `result.success === false` via `LogError` without ever throwing or rolling back a settled dead-letter event, a settled publish review, or a saved `FormResponse`.
- **Testable seams without DB/Engine:** Each emitter exposes an injectable `send?: SendFormsNotificationFn` seam (`DeadLetterNoticeSeams`, `PublishReviewNotificationSeams`, `FormResponseEntityServer.NotificationSeams`) so unit tests verify payloads, guards, and error isolation deterministically.

---

## 2. Notification Types

All 3 MJ Forms notification types ship declaratively in [`metadata/notification-types/`](../metadata/notification-types/) (configured by [`metadata/notification-types/.mj-sync.json`](../metadata/notification-types/.mj-sync.json) and ordered in [`metadata/.mj-sync.json`](../metadata/.mj-sync.json)).

| Type Name | Trigger | Recipients | Priority | NeedsAction | Default Channels | Card Driver | Code Location |
|---|---|---|---|---|---|---|---|
| `Form Automation Failed` | The automation outbox drain (`runAndSettle`) settles a `FormAutomationEvent` as `DeadLetter` (exhausted retries / non-retryable failure) after `store.Settle()` succeeds. | Form owner (`Form.OwnerUserID`), resolved from the dead-lettered `FormResponse.FormID` via an isolated provider read. Skipped with a status log if the response/form is missing or `OwnerUserID` is null. | `High` | `true` | In-App: `true`, Email: `true`, SMS: `false` | Default Unified Inbox card *(no custom `CardDriver`)* | `packages/CoreEntitiesServer/src/automation/outbox/dead-letter-notice.ts`, `packages/CoreEntitiesServer/src/automation/outbox/drain.ts`, `packages/CoreEntitiesServer/src/shared/forms-notifications.ts` |
| `Forms: Publish Review Settled` | `FormPublishReview.SettleReview()` transitions an `InReview` `FormVersion` to `Published` or `Rejected` (`!result.alreadySettled`), classified as `Approved`, `Rejected`, or `Expired`. | **Version author only** (never approvers): `reviewStep.UserID` → workflow parent task `UserID` / `InputPayload.submittedByUserID` → fallback `Form.OwnerUserID`. | `Normal` | `false` | In-App: `true`, Email: `true`, SMS: `false` | Default Unified Inbox card *(no custom `CardDriver`)* | `packages/CoreEntitiesServer/src/engines/FormPublishReview.ts`, `packages/CoreEntitiesServer/src/shared/forms-notifications.ts` |
| `Forms: Response Received` | `FormResponseEntityServer.Save()` persists a human response (`Origin === 'Human'`) transitioning into `Status === 'Complete'` (`!wasSaved \|\| priorStatus !== 'Complete'`) **and** `Form.Settings.notifyOwnerOnResponse === true`. | Form owner (`Form.OwnerUserID`). Skipped silently when `notifyOwnerOnResponse` is absent/`false`/unparseable or `OwnerUserID` is null. | `Low` | `false` | In-App: `true`, Email: `false`, SMS: `false` | Default Unified Inbox card *(no custom `CardDriver`)* | `packages/CoreEntitiesServer/src/entities/FormResponseEntityServer.ts`, `packages/Entities/src/contracts/form-definition.ts`, `packages/Entities/src/contracts/schemas.ts`, `packages/CoreEntitiesServer/src/shared/forms-notifications.ts` |

### Seeded Metadata Reference

| Type Name | Metadata File | Seeded Primary Key (`ID`) | `AllowUserPreference` | `AutoExpireDays` | Sort `Priority` | `Icon` | `Color` | `WrapInBrandKit` |
|---|---|---|---|---|---|---|---|---|
| `Form Automation Failed` | `metadata/notification-types/.form-automation-failed-type.json` | `231405B3-CA10-4E78-9213-F15493CFD855` | `true` | `30` | `5` | `fa-triangle-exclamation` | `#D32F2F` | `true` |
| `Forms: Publish Review Settled` | `metadata/notification-types/.forms-publish-review-settled-type.json` | `69E4037F-853A-42FC-BF23-B38002987B57` | `true` | `30` | `20` | `fa-file-circle-check` | `#2E7D32` | `true` |
| `Forms: Response Received` | `metadata/notification-types/.forms-response-received-type.json` | `F24C3FF2-994A-46A5-AE71-CFE6081594BE` | `true` | `14` | `30` | `fa-clipboard-list` | `#264FAF` | `true` |

---

## 3. App-Specific Deep Dives

### 3.1 `Form Automation Failed` (Outbox Dead-Letter Notice)

- **Files:** [`packages/CoreEntitiesServer/src/automation/outbox/dead-letter-notice.ts`](../packages/CoreEntitiesServer/src/automation/outbox/dead-letter-notice.ts) and [`packages/CoreEntitiesServer/src/automation/outbox/drain.ts`](../packages/CoreEntitiesServer/src/automation/outbox/drain.ts)
- **Lease-safe emission:** `runAndSettle` calls `sendDeadLetterNotice` **only after** `store.Settle(event.ID, workerId, written.settlement)` returns `true` with `settlement.status === 'DeadLetter'`. If a worker loses its lease before settling, no dead-letter notice is sent (preventing duplicate alerts across concurrent drain workers).
- **Isolated provider read:** `findFormOwner` runs inside `withIsolatedProvider(...)` so the read of `FormResponse` and `Form` releases cleanly before `NotificationEngine` executes on the process provider.
- **Deep link & payload:**
  - `resourceEntityName`: `'MJ_BizApps_Forms: Form Responses'` (`FORMS_ENTITY.FormResponse`)
  - `resourceRecordId`: `notice.responseId`
  - `resourceConfiguration`: `{ FormResponseID: notice.responseId, FormAutomationEventID: notice.eventId }`
  - `message`: Includes the dead-letter `reason` and the closed step summary (`stepsClosed(notice.stepsClosed)`).

### 3.2 `Forms: Publish Review Settled` (Author-Only Settlement Notice)

- **File:** [`packages/CoreEntitiesServer/src/engines/FormPublishReview.ts`](../packages/CoreEntitiesServer/src/engines/FormPublishReview.ts)
- **Why approvers are NOT notified here:** When `FormPublishReview.RequestApproval()` submits a two-step `TaskGraphSpec` (`BuildPublishReviewSpec`), the `review` step is a `TaskNode.Human` with `provider: 'BizAppsTasks'` (`taskType: 'APPROVAL_REQUEST'`, `expiresInHours: 24 * 14`). **BizApps Tasks** owns notifying members of the form's approver role. `FormPublishReview.SettleReview()` intentionally notifies **only the version author** once the decision settles, avoiding any duplication with BizApps Tasks.
- **Outcome classification (`ClassifyReviewSettlement`):**
  - `outcome === 'Published'` → `'Approved'`
  - `step?.Status === 'Failed'` with empty error or `/expir|timeout|timed\s*out/i` → `'Expired'`
  - Otherwise → `'Rejected'`
- **Author resolution fallback (`resolveVersionAuthorUserId`):**
  1. `reviewStep.UserID` (stamped by `TaskGraphService` with the requesting author's user ID)
  2. Parent workflow task `UserID` or `JSON.parse(InputPayload).submittedByUserID`
  3. `Form.OwnerUserID` if the workflow task carries no submitter
- **Deep link & payload:**
  - `resourceEntityName`: `'MJ_BizApps_Forms: Form Versions'` (`FORMS_ENTITY.FormVersion`)
  - `resourceRecordId`: `version.ID`
  - `resourceConfiguration`: `{ FormID, FormVersionID, VersionNumber, Outcome, VersionStatus, ApprovalWorkflowTaskID }`

### 3.3 `Forms: Response Received` (Opt-In Owner Alert & `FormSettings`)

- **Files:**
  - [`packages/CoreEntitiesServer/src/entities/FormResponseEntityServer.ts`](../packages/CoreEntitiesServer/src/entities/FormResponseEntityServer.ts) (`@RegisterClass(BaseEntity, 'MJ_BizApps_Forms: Form Responses')`)
  - [`packages/Entities/src/contracts/form-definition.ts`](../packages/Entities/src/contracts/form-definition.ts) (`FormSettings.notifyOwnerOnResponse?: boolean`)
  - [`packages/Entities/src/contracts/schemas.ts`](../packages/Entities/src/contracts/schemas.ts) (`formSettingsSchema`)
- **Opt-in by default (anti-spam):** `notifyOwnerOnResponse` is optional and defaults to off (`undefined` / `false`). In `formSettingsSchema`, it is intentionally declared as `z.boolean().optional().catch(undefined)` (tolerant, like `onSubmitMode`) because it governs a server-side side effect invisible to respondents — a malformed value never breaks snapshot parsing or takes a public form offline. `isOwnerResponseAlertEnabled(settingsRaw)` returns `true` **only** when `readStoredFormSettings(settingsRaw)` succeeds and `value.notifyOwnerOnResponse === true`.
- **Strict human-submission transition guard:** Inside `FormResponseEntityServer.Save()`, `newlySubmitted` is `true` **only** when:
  1. `origin === 'Human'` — `Origin = 'Simulated'` research/calibration responses **never** trigger alerts (and never trigger emails or automations).
  2. `nextStatus === 'Complete'` — `Partial` (save-progress checkpoints) and `Disqualified` responses do not alert.
  3. `!wasSaved || priorStatus !== 'Complete'` — subsequent updates/edits to an already-`Complete` response never re-fire the alert.
- **Deep link & payload:**
  - `resourceEntityName`: `'MJ_BizApps_Forms: Form Responses'`
  - `resourceRecordId`: `responseId`
  - `resourceConfiguration`: `{ FormID, FormResponseID, FormVersionID?, FormDistributionID? }`

---

## 4. Deduplication Rules & Internal vs. External Boundary

### Deduplication & Noise-Control Rules

| Notification Type | Guard / Deduplication Rule | Code Location |
|---|---|---|
| `Form Automation Failed` | Emitted **once per dead-lettered event**, strictly after `store.Settle(event.ID, workerId, { status: 'DeadLetter', ... })` succeeds. Lost leases return `'unsettled'` and suppress emission. | `packages/CoreEntitiesServer/src/automation/outbox/drain.ts` (`runAndSettle`) |
| `Forms: Publish Review Settled` | Guarded by `!result.alreadySettled` (and early return when `version.Status` is already `'Published'` or `'Rejected'`). Re-running `Forms: Settle Publish Review` is idempotent and emits zero duplicate alerts. Approver notifications are not duplicated because BizApps Tasks owns the human review step. | `packages/CoreEntitiesServer/src/engines/FormPublishReview.ts` (`SettleReview`) |
| `Forms: Response Received` | Opt-in only (`Form.Settings.notifyOwnerOnResponse === true`); fires only on the single transition into `Status === 'Complete'` (`!wasSaved \|\| priorStatus !== 'Complete'`); strictly excludes `Origin === 'Simulated'`, `Partial`, and `Disqualified` rows. | `packages/CoreEntitiesServer/src/entities/FormResponseEntityServer.ts` (`Save`, `isOwnerResponseAlertEnabled`) |

### Internal (`NotificationEngine`) vs. External (`CommunicationEngine`) Boundary

MJ Forms enforces a clean architectural split between internal MJ Users and external form respondents:

| Dimension | Internal MJ Users (`NotificationEngine`) | External Respondents (`CommunicationEngine`) |
|---|---|---|
| **Audience** | Authenticated MJ Users: form owners (`Form.OwnerUserID`) and form version authors | External or anonymous respondents (email addresses on submissions or `FormDistributionRecipient` rows) |
| **Delivery Engine** | `@memberjunction/notifications` (`NotificationEngine.Instance.SendNotification`) via `sendFormsNotification()` | `@memberjunction/communication-engine` (`CommunicationEngine.SendSingleMessage`) |
| **Use Cases** | `Form Automation Failed`, `Forms: Publish Review Settled`, `Forms: Response Received` | 1. **Respondent confirmation emails** via `SendConfirmationEmailAction` (`Forms: Send Confirmation Email`, `packages/Actions/src/custom/on-submit/send-confirmation-email.action.ts`) backed by `CommunicationEngineConfirmationEmailSender` (`packages/Actions/src/custom/on-submit/confirmation-email-sender.ts`), installed at server startup by `installConfirmationEmailSender()` (`packages/Server/src/confirmation-email/install-sender.ts`).<br>2. **Personal-invitation & reminder emails** for `Email` distributions via `RecipientEmailSender` (`packages/CoreEntitiesServer/src/recipients/RecipientEmailSender.ts`), driven by `Forms.SendInvitations`, `Forms.SendReminders`, and `FormsRecipientReminderDriver`. |
| **Configuration** | Seeded `MJ: User Notification Types` metadata + per-user MJ Explorer Notification Preferences (`AllowUserPreference = true`) | Deployment env vars selecting a metadata `CommunicationProvider` (never vendor-hardcoded): `FORMS_EMAIL_PROVIDER`, `FORMS_EMAIL_MESSAGE_TYPE` (default `'Email'`), `FORMS_EMAIL_FROM`, `FORMS_EMAIL_FROM_NAME`. When unset, both confirmation emails and recipient invitations gracefully skip without failing submission or link minting. |
| **Unified Inbox Visibility** | Appears in MJ Explorer Unified Inbox under the **Forms** application (`FORMS_APPLICATION_ID`) | Never enters MJ Explorer's Unified Inbox (external email recipients are not necessarily MJ Users) |

---

## 5. Testing & Verification in MJ Explorer

### 5.1 Sync & Verify Notification Type Metadata

Push the notification type metadata into a running host database:

```bash
npx mj sync push --dir ./metadata --include notification-types --ci
```

In **MJ Explorer**:
1. Open **Admin → Notifications → User Notification Types** (`MJ: User Notification Types`).
2. Confirm all 3 records exist with exact names and defaults:
   - `Form Automation Failed` (`High`, `NeedsAction = true`, In-App + Email)
   - `Forms: Publish Review Settled` (`Normal`, `NeedsAction = false`, In-App + Email)
   - `Forms: Response Received` (`Low`, `NeedsAction = false`, In-App only)

### 5.2 Trigger & Verify Each Notification Type in Unified Inbox

1. **`Form Automation Failed`**: Configure an on-submit automation step that fails non-retryably (or exhausts retries) on a form with a valid `OwnerUserID`, submit a human response, and allow `FormsAutomationDrainDriver` to settle the event as `DeadLetter`. Verify the form owner receives a `High`-priority, `NeedsAction = true` Unified Inbox card deep-linking to the `FormResponse`.
2. **`Forms: Publish Review Settled`**: Submit a form version on a form with `RequiresPublishApproval = true` (`FormPublishReview.RequestApproval`). Approve, reject, or let the BizApps Tasks review step expire so `Forms: Settle Publish Review` runs. Verify the **version author** receives one `Normal`-priority, `NeedsAction = false` card deep-linking to the `FormVersion` (and re-running settle produces no duplicate).
3. **`Forms: Response Received`**:
   - First verify **default-off behavior**: submit a human response to a form without `notifyOwnerOnResponse: true` in `Form.Settings` and confirm **no** notification is created.
   - Set `"notifyOwnerOnResponse": true` in `Form.Settings`, submit a `Complete` human response, and confirm the form owner receives a `Low`-priority, `NeedsAction = false` in-app card linking to the `FormResponse`. Updating that response again or saving a `Partial` / `Simulated` response must not emit another alert.

### 5.3 Local Unit Test Commands

Run all MJ Forms notification and settings contract tests from the repo root:

```bash
# CoreEntitiesServer: dead-letter notice, publish review settlement, and opt-in response received notifications
pnpm --filter @mj-biz-apps/forms-core-entities-server exec vitest run \
  src/automation/outbox/__tests__/dead-letter-notice.spec.ts \
  src/engines/__tests__/FormPublishReview.spec.ts \
  src/entities/FormResponseEntityServer.spec.ts

# Entities: FormSettings.notifyOwnerOnResponse Zod contract & tolerant parsing
pnpm --filter @mj-biz-apps/forms-entities exec vitest run src/contracts/form-settings-schema.spec.ts

# Actions: external CommunicationEngine confirmation email sender boundary
pnpm --filter @mj-biz-apps/forms-actions exec vitest run src/custom/on-submit/confirmation-email-sender.spec.ts

# Full repository unit test suite
pnpm run test
```
