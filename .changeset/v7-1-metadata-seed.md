---
"@mj-biz-apps/forms-server": minor
---

Ship the release's consolidated `Metadata_Sync` seed. It writes nothing: the only metadata record edited since v7.0.0, the Forms Automation Runner's read permission on bizapps-tasks' Tasks, already ships in the `Automation_Runner_Task_Read` migration, which leaves an operator's Deny row alone.
