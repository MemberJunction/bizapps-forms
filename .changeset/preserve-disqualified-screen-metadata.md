---
"@mj-biz-apps/forms-core-entities-server": patch
---

Disqualified responses now always record `disqualifiedByScreenId` in `SourceMetadata`, including when the respondent autosaved a partial response before reaching the knockout screen or resumed a draft in a later sitting. First-sitting provenance fields (`sessionHash`, `distributionId`, `clientResponseId`, `userAgent`, `referrer`) remain sticky across subsequent saves and resumed sittings, while `AnonymousSessionID` and `StartedAt` remain write-once.
