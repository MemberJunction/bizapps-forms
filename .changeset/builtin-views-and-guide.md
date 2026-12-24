---
"@mj-biz-apps/forms-entities": minor
---

Add five Layer 2 built-in Data Explorer views (`metadata/user-views/.builtin-views.json`) with paired `UI`-role `MJ: Resource Permissions` (`metadata/resource-permissions/.builtin-views-permissions.json`) and domain documentation (`docs/BUILT_IN_VIEWS.md`):

- **Forms — Catalog by Category** (`Cards` grouped by Category with Master-Detail Grid fallback)
- **Forms — Builder & Operations Console** (`Grid` Master-Detail expanding into Pages, Questions, Distributions, Responses, Automations, plus live `Forms: Response Completion Stats` and `Forms: Page Funnel Reach` queries)
- **Form Responses — Submission Intake Trend** (`Chart` daily stacked area by completion status with drill-down into Answers and Automation Runs)
- **Form Categories — Taxonomy Tree** (`Hierarchy` tree with recursive `self-hierarchy`, category forms list, and `form-panel:FormCategories:hierarchy` panel)
- **Form Automation Runs — Reliability Matrix** (`Pivot` with per-column data bars, outcome share %, and average attempts)
