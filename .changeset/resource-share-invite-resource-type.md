---
"@mj-biz-apps/forms-server": patch
"@mj-biz-apps/forms-core-entities-server": patch
---

When Forms refuses to mint a public or draft-resume link because the `MJ: Resource Types` row for the scoped record cannot be resolved, the refusal now says why. A failed read of `MJ: Resource Types` is reported as a failed read; before, it was reported as "not found, apply Forms' latest migrations", the same as a missing row. A missing row names the entity and the migration that registers it (`V202612021200` Part 5), and an entity absent from the host's metadata is its own message. The refusal itself is unchanged: Forms already refused to mint such a link. This change adds no migration and no metadata.
