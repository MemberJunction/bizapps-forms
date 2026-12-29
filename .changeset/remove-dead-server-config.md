---
"@mj-biz-apps/forms-server": patch
---

Remove the unused top-level `config.ts` module and its `mj_core_schema` constant from `@mj-biz-apps/forms-server`. Nothing in the repository or generated GraphQL resolvers imported it, and `index.ts` never re-exported it; `dist/config.js` and `dist/config.d.ts` are no longer emitted.
