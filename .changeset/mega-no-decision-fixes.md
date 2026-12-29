---
"@mj-biz-apps/forms-core-entities-server": minor
"@mj-biz-apps/forms-server": minor
"@mj-biz-apps/forms-ng": minor
---

Security, UX, and tooling fixes:

- **Security (#366):** Revoke direct `UI`-role `QueryPermission` grants from the three server-internal reporting queries (`Forms: Response Completion Stats`, `Forms: Question Answer Value Counts`, `Forms: Page Funnel Reach`) in metadata and via migration `V202612281400__v7.1.x__Revoke_UI_Reporting_Query_Permissions.sql`. `FormReportingEngine` continues to run them under the System user after its own `Authorize()` and per-form access check.
- **Security (#141):** Sanitize respondent-facing scope-refusal messages so internal MJ entity names and "Privilege accretion detected" wording never reach anonymous respondents; full diagnostics remain in server `LogError` logs.
- **Cross-site embed resume (#209):** Emit CHIPS partitioned cookies (`SameSite=None; Secure; Partitioned`) for distributions that opt into cross-site embedding via `AllowedOrigins`, enforce `checkEmbedOrigin` on `/resume` and `/remember`, log when a non-`Secure` host falls back to `SameSite=Lax`, and clear both unpartitioned and partitioned cookie variants on `/forget`.
- **Builder UX (#343, #342):** Insert palette-clicked questions directly after the selected question, and rename the `"Date"` palette group to `"Date & time"` so it does not collide with the `"Date"` item.
- **Distribution gate & release tooling (#172, #229):** Guard post-watershed migrations and teardowns against hardcoded host-local `EntityFieldID` literals, and clear checkout's persisted `extraheader` so `publish.yml` pushes back-merge branches as the GitHub App.
