---
"@mj-biz-apps/forms-server": patch
---

A transient `FormDistribution` read failure during `POST /f/:slug/resume` no longer clears the browser's `mjf_resume` cookie. Previously, a failed `RunView` collapsed to the same `undefined` result as a missing link, causing `runResume` to treat a temporary database outage or deadlock as if device resume had been turned off and to emit a `Max-Age=0` cookie deletion — orphaning the respondent's live draft on that device. A read failure now returns `{ reason: "redeem-failed" }` with no `Set-Cookie` header, leaving the pointer intact for the next load, while a genuinely absent link or a distribution with device resume switched off still clears the cookie with `{ reason: "disabled" }`. This change adds no migration and no metadata.
