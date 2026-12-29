---
"@mj-biz-apps/forms-ng": minor
---

Expose four additional compiled Forms dashboard widgets for Home, Dashboard, and Desktop Widget discovery and register them as `MJ: Components` metadata records under the Forms application:

- `FormsRecentSubmissionsWidget` — recent `MJ_BizApps_Forms: Form Responses` with status filter, relative timestamps, and click-to-open record intent.
- `FormsResponseStatsWidget` — wraps `FormsSummaryStatsComponent` (`<mj-forms-summary-stats>`) with completion breakdown, median duration, recency indicator, and optional per-form filter.
- `FormsCompletionFunnelWidget` — wraps `FormsFunnelChartComponent` (`<mj-forms-funnel-chart>`) backed by `Forms.GetResponseSummary`, with published form picker and graceful `FORBIDDEN` handling.
- `FormsActiveDistributionsWidget` — wraps `FormsDistributionChartComponent` (`<mj-forms-distribution-chart>`) over `MJ_BizApps_Forms: Form Distributions` with channel mix and top active links.
