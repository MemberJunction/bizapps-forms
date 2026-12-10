---
"@mj-biz-apps/forms-server": patch
---

Remove the browser Angular package `@mj-biz-apps/forms-ng` from `@mj-biz-apps/forms-server`'s `dependencies`. `packages/Server/src/` has no static imports of `@mj-biz-apps/forms-ng` (`WidgetBundleMiddleware` resolves the widget bundle via `FORMS_WIDGET_BUNDLE_PATH`, runtime `require.resolve`, or monorepo fallback), and declaring an Angular package as a hard server dependency pulls browser peer dependencies into MJAPI during `mj app install`.
