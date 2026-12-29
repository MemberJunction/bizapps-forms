---
"@mj-biz-apps/forms-entities": minor
---

The Forms application now has exactly one default nav item, Forms. Both of its nav items (Forms, and Responses & Analytics) were marked `isDefault: true` in `metadata/applications/`, which breaks MJ's application-wiring contract (integration check `app-wiring.AW3`) that each application has one default.
