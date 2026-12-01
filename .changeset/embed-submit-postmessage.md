---
"@mj-biz-apps/forms-entities": patch
"@mj-biz-apps/forms-server": patch
"@mj-biz-apps/forms-ng": patch
---

An embedded form now tells the page that frames it when a response is submitted (#372). The `/f/:slug` page posts `{ source: 'mj-forms', type: 'mjf-submitted', slug, responseId }` to `window.parent`, only when the share link lists allowed sites, and only to those exact origins. Links with no list post nothing. Host apps can type their `message` listener with `isFormsParentMessage` from `@mj-biz-apps/forms-entities`, and the builder's embed view shows a copyable listener script.
