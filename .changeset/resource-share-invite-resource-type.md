---
"@mj-biz-apps/forms-server": patch
"@mj-biz-apps/forms-core-entities-server": patch
---

Forms refuses to mint an anonymous public-link or draft-resume link when the `MJ: Resource Types` row for the scoped record cannot be resolved, and says which one is missing, instead of minting a link MemberJunction 6.3 will not redeem ("Invite resource metadata is incomplete."). The distribution records the failure and retries on its next save. The Resource Types themselves are the ones `V202612021200` Part 5 registers; this change adds no migration and no metadata.
