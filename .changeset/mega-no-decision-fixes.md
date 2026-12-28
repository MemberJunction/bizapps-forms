---
"@mj-biz-apps/forms-core-entities-server": minor
"@mj-biz-apps/forms-server": minor
"@mj-biz-apps/forms-ng": minor
---

Security, reliability, UX, and tooling fixes:

- **Security (#366):** Revoke direct `UI`-role `QueryPermission` grants from the three server-internal reporting queries (`Forms: Response Completion Stats`, `Forms: Question Answer Value Counts`, `Forms: Page Funnel Reach`) in metadata and via migration `V202612281400__v7.1.x__Revoke_UI_Reporting_Query_Permissions.sql`. `FormReportingEngine` continues to run them under the System user after its own `Authorize()` and per-form access check.
- **Security (#141):** Sanitize respondent-facing scope-refusal messages so internal MJ entity names and "Privilege accretion detected" wording never reach anonymous respondents; full diagnostics remain in server `LogError` logs.
- **Cross-site embed resume (#209):** Emit CHIPS partitioned cookies (`SameSite=None; Secure; Partitioned`) for distributions that opt into cross-site embedding via `AllowedOrigins`, paired with an explicit `checkEmbedOrigin` CSRF gate before redeeming.
- **Reliability (#192, #189, #146):** Preserve `disqualifiedByScreenId` in `SourceMetadata` when a respondent autosaved a `Partial` before hitting a knockout screen; keep the browser's resume cookie intact when a transient distribution read fails; validate `DefinitionSnapshot` parseability before minting a respondent session JWT.
- **Builder UX & styling (#344, #343, #342, #308):** Derive default share-link slugs from the form name when the link uses a provisional placeholder name; insert palette-clicked questions directly after the selected question; rename the `"Date"` palette group to `"Date & time"` so it does not collide with the `"Date"` item; replace undefined `--mj-*` CSS custom properties with real MJ design tokens and expand `lint:ui`.
- **Distribution gate & release tooling (#170, #172, #229, #166):** Model PostgreSQL dollar-quoting in `maskSql`, guard post-watershed migrations against hardcoded host-local `EntityFieldID` literals, clear checkout's persisted `extraheader` so `publish.yml` pushes back-merge branches as the GitHub App, and remove dead `packages/Server/src/config.ts`.
