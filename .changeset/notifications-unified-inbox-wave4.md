---
"@mj-biz-apps/forms-entities": minor
"@mj-biz-apps/forms-core-entities-server": minor
---

Wave 4A Unified Inbox notification support for MJ Forms:

- Updated `Form Automation Failed` (`metadata/notification-types/.form-automation-failed-type.json`) with MJ 6.3 Edge 10 Unified Inbox metadata (`DefaultPriority: "High"`, `DefaultNeedsAction: true`, `DefaultEmail: true`, `WrapInBrandKit: true`) and updated `sendDeadLetterNotice` to pass forward-compatible `ExtendedSendNotificationParams` (`priority`, `needsAction`, `sourceApplicationId`, `resourceEntityName`, `resourceRecordId`, `resourceConfiguration`).
- Added two `MJ: User Notification Types` metadata records:
  - `Forms: Publish Review Settled` (`DefaultPriority: "Normal"`, `DefaultNeedsAction: false`, `DefaultEmail: true`, `WrapInBrandKit: true`)
  - `Forms: Response Received` (`DefaultPriority: "Low"`, `DefaultNeedsAction: false`, `DefaultEmail: false`, `WrapInBrandKit: true`)
- Wired `FormPublishReview.SettleReview` to emit `Forms: Publish Review Settled` via `NotificationEngine` to the form version author only when a review settles as Approved, Rejected, or Expired (zero approver duplication; approver requests remain on `bizapps-tasks`).
- Added optional `FormSettings.notifyOwnerOnResponse` (default off) and wired `FormResponseEntityServer.Save` to emit `Forms: Response Received` via `NotificationEngine` on newly submitted human responses only when owner alerts are explicitly opted in on the form. External respondent emails remain strictly on `CommunicationEngine`.
