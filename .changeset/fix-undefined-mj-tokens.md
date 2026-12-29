---
"@mj-biz-apps/forms-ng": patch
"@mj-biz-apps/forms-server": patch
---

Replace undefined MemberJunction `--mj-*` CSS custom properties with the semantic tokens MemberJunction defines so themed styles are no longer dropped or stuck on fallbacks:

- **forms-ng**: `.le-reach.is-warning` in the logic editor now reads `--mj-status-warning-text` instead of undefined `--mj-warning`, and `.pw-option-slug` in the Page Composer widget config panel now reads `--mj-font-family-mono` instead of undefined `--mj-font-mono`.
- **forms-server**: the public respondent host page now reads `--mj-bg-page`, `--mj-text-primary`, `--mj-font-family`, and `--mj-status-error-text` instead of undefined `--mj-bg`, `--mj-text`, `--mj-font-body`, and `--mj-error`, preserving all standalone fallbacks.
