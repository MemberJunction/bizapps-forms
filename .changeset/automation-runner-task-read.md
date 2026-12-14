---
"@mj-biz-apps/forms-entities": minor
"@mj-biz-apps/forms-core-entities-server": minor
"@mj-biz-apps/forms-actions": minor
"@mj-biz-apps/forms-server": minor
"@mj-biz-apps/forms-ng": minor
---

The on-submit "Create Followup Task" automation links its task to the response again on bizapps-tasks 7.0. Tasks 7.0 lets a principal create a Task Link only when it can read the parent task, and Forms gave its automation runner Create on Tasks but not Read, so every followup task was written without its link. A new migration (`V202612170300`) grants the runner Read on `MJ_BizApps_Tasks: Tasks`, limited by a new row-level security filter (`MJ Forms: Automation Runner Unshared Tasks`) to top-level tasks that no person created and nobody holds an access grant on. The runner can read the followup tasks it creates, but no task a user can see, so an Action or Agent a form runs as the runner cannot read other people's tasks. An operator's Deny row for that grant is left alone. The boot-time automation readiness report now names the grant when a host lacks it.
