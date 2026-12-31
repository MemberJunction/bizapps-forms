---
"@mj-biz-apps/forms-core-entities-server": minor
"@mj-biz-apps/forms-actions": minor
"@mj-biz-apps/forms-server": minor
"@mj-biz-apps/forms-ng": minor
---

Connect `Forms: Finalize TimePoll` to canonical `MJ_BizApps_Tasks: Meetings` creation by default when `@mj-biz-apps/forms-server` loads (`DefaultTimePollCalendarBridge`), add `RequireInviteDispatch` / `InviteDeliveryStatus` / `INVITE_BRIDGE_UNCONFIGURED` / `FINALIZE_LOCK_ACQUIRE_FAILED` action metadata (with `LogValue: false` on `AttendeeEmailsJSON`), and display persisted delivery outcomes in the MJ Explorer `TimePoll` workspace.

**What operators should know before upgrading:**
- `@mj-biz-apps/forms-server` now automatically installs `DefaultTimePollCalendarBridge` unless a host already called `setTimePollCalendarBridge(...)`. Creating a canonical Tasks meeting requires the finalizing user to resolve to a `MJ_BizApps_Common: People` record (with user-person linkage for non-admin callers to satisfy Tasks organizer validation) and hold create/read access on `MJ_BizApps_Tasks: Meetings`, `Meeting Links`, and `Meeting Attendees`.
- Existing hosts that use only an `ITimePollInviteBridge` or `OnFinalize` automations without Tasks meetings can opt out by calling `setTimePollCalendarBridge(null)`.
- Recording attendees on the canonical meeting does not by itself send synchronous email invitations; direct email delivery still requires configuring `setTimePollInviteBridge(...)`, and callers that require email delivery before locking the poll can pass `RequireInviteDispatch=true`.
- Direct persistence of `Meetings.ICalUID` activates once a host runs both the Wave 1 Tasks migration and an upgraded `@mj-biz-apps/tasks-entities` package exposing the generated `ICalUID` accessor; until then, correlation uses the `TimePollICalUID` marker in `Meeting.Description` and `MeetingLink.Description`.
- In production (`NODE_ENV=production`), configure `FORMS_TIME_POLL_DIGEST_SECRET` consistently across all MJAPI replicas to key recipient digests persisted in `FormFinalizeRun.PayloadJSON` (or explicitly set `FORMS_ALLOW_UNKEYED_TIME_POLL_DIGESTS=true` only after restricting `FormFinalizeRun` read permissions to form owners/admins).
