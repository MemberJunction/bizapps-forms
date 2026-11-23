---
"@mj-biz-apps/forms-entities": minor
"@mj-biz-apps/forms-core-entities-server": minor
"@mj-biz-apps/forms-server": minor
"@mj-biz-apps/forms-ng": minor
---

Identified respondents, personal invitation links, version pinning, and edit-after-submit while a distribution is open:

- **Distribution recipients and personal links (A1, A2):** Adds `FormDistributionRecipient` (`MJ_BizApps_Forms: Form Distribution Recipients`) with forward-only status tracking (`Pending` → `Invited` → `Opened` → `Started` → `Submitted`, plus `Bounced`, `Declined`, `Revoked`), personal magic-link tokens (`GET /f/:slug/i/:token`), cross-device resume scoped to the recipient, and automatic expiry synchronization when `FormDistribution.CloseAt` changes. `Email` distributions never provision a shared public token.
- **Version pinning (A3):** Responses remain pinned to the `FormVersion` they started under across partial saves, resumes, and final submissions, even if the form is republished while a respondent is mid-way.
- **Edit after submit while open (A4):** Adds `FormResponse.SubmissionRevision` and `EditOpenRevision`, `FormAutomationEvent.SubmissionRevision`, and `Forms.ReopenResponse`. Respondents who own a submitted response (via personal link or owning session) can reopen and resubmit while the distribution window is open without re-counting against quotas, re-firing `OnComplete` automations for each new revision while superseding stale events.
- **Invitations, reminders, and builder UI (A5, A6):** Adds `spClaimRecipientsForSend`, `Forms.AddRecipients`, `Forms.SendInvitations`, `Forms.SendReminders`, `Forms.ReissueRecipientLink`, `Forms.RevokeRecipient`, the hourly `FormsRecipientReminderDriver` scheduled job, and personal-invitation (`Email`) distribution management in the Distribute tab of the builder.
