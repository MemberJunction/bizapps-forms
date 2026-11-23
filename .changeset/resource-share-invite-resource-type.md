---
"@mj-biz-apps/forms-server": minor
"@mj-biz-apps/forms-core-entities-server": minor
---

Public form links and draft-resume links redeem again on MemberJunction 6.3. MJ 6.3 refuses to redeem a `resource-share` magic-link invite that has no Resource Type ("Invite resource metadata is incomplete."), and every invite Forms minted carried a NULL one, because Forms never registered a Resource Type for the records its links are scoped to.

Migration `V202611231200` registers two `MJ: Resource Types` — `MJ_BizApps_Forms: Form Distributions` and `MJ_BizApps_Forms: Form Responses` (also declared under `metadata/resource-types/`) — and backfills the Resource Type onto every existing invite scoped to a form distribution or response, so links already shared start working without being re-issued. Forms now refuses to mint an anonymous link when the Resource Type cannot be resolved, instead of minting one MJ will not redeem; the distribution records the failure and retries on its next save. `mj app remove` now also retires the two Resource Types.
