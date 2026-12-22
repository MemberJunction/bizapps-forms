---
"@mj-biz-apps/forms-ng": patch
---

Prevent `<mj-form>` Preview mode from calling `window.location.assign()` when a form or ending screen configures a redirect URL, which previously navigated away from MJ Explorer and hijacked the Electron Desktop window. Preview now stays on the confirmation screen, displays an inline notice (`Preview mode: would redirect to <url>`) with a protocol-validated (`http:`/`https:`) external link (`target="_blank" rel="noopener noreferrer"`), and emits a `previewRedirect` output. Live published and embedded form submissions continue to follow validated redirect URLs normally.
