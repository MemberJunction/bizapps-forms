---
"@mj-biz-apps/forms-entities": patch
"@mj-biz-apps/forms-core-entities-server": patch
"@mj-biz-apps/forms-actions": patch
"@mj-biz-apps/forms-server": patch
"@mj-biz-apps/forms-ng": patch
---

Respondents can load, save and reopen forms again on MJ 6.3 hosts. MJ 6.3 refuses magic-link sessions any remote operation that does not opt in, which blocked every public and personal link. `Forms.GetRespondentForm`, `Forms.SaveResponse` and `Forms.ReopenResponse` now opt in; each already confirms the session is scoped to the link it names before doing anything. No other Forms operation opts in. The supported host range (`>=6.3.0-edge.4 <6.4.0`) does not change: every build in it has the opt-in.
