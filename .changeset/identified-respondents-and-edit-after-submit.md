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
- **Invitations, reminders, and builder UI (A5, A6):** Adds `Forms.AddRecipients`, `Forms.SendInvitations`, `Forms.SendReminders`, `Forms.ReissueRecipientLink`, `Forms.RevokeRecipient`, the hourly `FormsRecipientReminderDriver` scheduled job, and personal-invitation (`Email`) distribution management in the Distribute tab of the builder (Revoke and Reissue ask for confirmation first).
  - Overlapping sends (a second click, a retry, the hourly sweep) never invite, mint or email the same recipient twice; each recipient is handled on its own, so one failure is reported against that recipient and the rest still go out.
  - Results report `sent` (handed to a configured email provider), `linkOnly` (link minted, no provider configured) and `failed` separately. A reminder that is not delivered is reported as failed and does not use up one of the recipient's reminders.
  - The first reminder is due `ReminderIntervalDays` after the invitation, not at the next sweep.
  - `recipientIds` limits `Forms.SendInvitations` to those recipients.
- **Revocation:** revoking a recipient ends their access immediately, including a session already opened from their link (load, save, reopen and file upload are refused). Reissuing a link stops the old link from being redeemed; a session already opened from it continues until it expires.
