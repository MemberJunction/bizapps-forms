---
"@mj-biz-apps/forms-entities": minor
"@mj-biz-apps/forms-core-entities-server": minor
"@mj-biz-apps/forms-ng": minor
---

Distinguish actually delivered recipient emails from link-only local mints in `Forms.SendInvitations` and `Forms.SendReminders`:

- `SendInvitationsResult` and `SendRemindersResult` (and their remote operation outputs `FormsSendInvitationsOutput` / `FormsSendRemindersOutput`) now report `linkOnly` / `LinkOnly` separately from `sent` / `Sent`, keeping `sent` strictly for messages handed off to a configured communication provider.
- The builder's recipient manager now reports link-only invitation and reminder runs accurately instead of claiming emails were sent when `FORMS_EMAIL_PROVIDER` is unset.
