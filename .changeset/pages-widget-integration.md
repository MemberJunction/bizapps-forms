---
"@mj-biz-apps/forms-server": minor
"@mj-biz-apps/forms-ng": minor
---

Published MJ Forms can now be placed on MJ Pages / Web Studio pages as the **MJ Form** page widget (`Code: 'mj-forms-embed'`). It ships as new declarative metadata under `metadata/page-widget-types/`, which reaches a host in the release's consolidated Metadata_Sync, and it needs a host whose MJ core defines the `MJ: Page Widget Types` entity.

- **forms-server** serves the widget's island module at `GET /forms/page-island.js`, before auth and with a 60-second public cache. The module frames the form's public link at `/f/<slug>?embed=1`. It resizes the frame to fit the form, and turns each submit into MJ Pages' `mj-page-form-submit` event and a single `Form Submit` conversion beacon per response. The beacon goes through `ctx.EmitBeacon` when the host provides one, and otherwise through the page's consented `<mj-pages-beacon>`.
- **Respondent page behaviour change, `?embed=1` only** (read from the query string, never the `#fragment`): the page drops its full-viewport minimum height. It also posts `mjf-resize` and `mjf-submitted` messages to a parent on **its own origin**, even when the link lists no `AllowedOrigins`, and never to `'*'`. Without `?embed=1` nothing changes, and messages to cross-origin parents still follow the `AllowedOrigins` rules from #372.
- **forms-ng** registers the Page Composer config panel `MJFormsPageWidgetConfig`. An author searches published forms, picks the active public link to embed, and sets an optional headline, subheadline and height mode. Links that `/f/<slug>` would refuse right now are listed but disabled, with the reason: *Scheduled*, *Expired*, *Response limit reached*, *Link pending*, or *No published version*. A block whose saved form or link is no longer available shows a warning, and so does an older id-only block whose form has several links.

**Cross-origin deployments.** When the MJAPI that serves the form is on a different origin from the Pages site, automatic height resizing does not work, because the respondent page reports its height only to a same-origin parent. The frame keeps the initial height of its height mode. Submit notifications, and with them the `mj-page-form-submit` event and the conversion beacon, reach a cross-origin page only when the distribution's `AllowedOrigins` allowlist lists that page's origin.

**What a host must configure:** MJ Pages' CSP allows frames only from the page's `AllowedIslandOrigins`. Add the MJAPI origin that serves the forms to that list, or the island module will not load and the form frame will be blocked.
