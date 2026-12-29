---
"@mj-biz-apps/forms-entities": patch
"@mj-biz-apps/forms-core-entities-server": patch
---

Derive the default URL slug from the form's name instead of the builder's provisional display name (`"Share link"`, `"Share link 2"`, `"Personal invitations"`, ...) when issuing a share link without an explicit slug (#344). Public URLs now identify the form (for example `/f/software-engineer-application` or `/f/software-engineer-application-xxxxx` on collision) instead of `/f/share-link-xxxxx`, while keeping `"Share link"` as the editable link name in the Distribute tab. Explicit slugs and meaningful custom link names continue to determine their own slugs unchanged.
