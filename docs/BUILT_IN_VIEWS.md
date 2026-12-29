# MJ Forms — Built-In Views Guide

> **Five out-of-the-box Data Explorer views covering portfolio browsing, visual builder operations, intake trend tracking, category taxonomy management, and post-submit automation reliability.**

These views follow MemberJunction's 3-layer Built-In Views Architecture (Layer 2 — BizApp Open App). They are 100% tenant-agnostic, owned by the platform `System` user, pre-approved, and shared read-only with the `UI` role while strictly honoring every viewer's Entity Permissions, Row-Level Security (RLS), and Field-Level Security (FLS).

> **Platform Architecture & Governance:** See MemberJunction's **[`guides/BUILT_IN_VIEWS_GUIDE.md`](https://github.com/MemberJunction/MJ/blob/next/guides/BUILT_IN_VIEWS_GUIDE.md)** for the full 3-layer architecture, ownership model, security guarantees, and authoring standard.

---

## Built-In Views Catalog

Declarative metadata lives in [`metadata/user-views/.builtin-views.json`](../metadata/user-views/.builtin-views.json) with paired `UI`-role permissions in [`metadata/resource-permissions/.builtin-views-permissions.json`](../metadata/resource-permissions/.builtin-views-permissions.json).

| # | Entity | View Name | Modality | Interactive Features Enabled | Business Workflow | Stable View ID |
|---|---|---|---|---|---|---|
| 1 | `MJ_BizApps_Forms: Forms` | **Forms — Catalog by Category** | `Cards` | Category-grouped masonry Cards (`Status` badges, render mode, theme style, owner footer) + `Grid` Master-Detail fallback (`Form Pages`, `Form Distributions`) | Browse published forms, drafts, and templates visually across categories and launch directly into authoring or distribution inspection | `7C004EE0-9843-45E8-954E-73B22BAB8F1F` |
| 2 | `MJ_BizApps_Forms: Forms` | **Forms — Builder & Operations Console** | `Grid` | Sticky count totals, status badges, Tabbed Master-Detail expanding into `Form Summary`, `Form Pages`, `Form Questions`, `Distributions`, `Responses`, `Automations`, plus live `Forms: Response Completion Stats` & `Forms: Page Funnel Reach` queries | Inspect end-to-end form structure, publishing channels, submission volume, completion medians, page drop-off funnels, and chained automations in one console | `80A438FA-9818-4A19-8021-9B54B057B953` |
| 3 | `MJ_BizApps_Forms: Form Responses` | **Form Responses — Submission Intake Trend** | `Chart` | Daily stacked `Area` chart grouped by `Status` (`Complete`, `Partial`, `Disqualified`) with click-to-drill-down `GridState` and Master-Detail (`Form Response Answers`, `Form Automation Runs`) | Track daily submission intake velocity and completion mix, then click any day or status slice to inspect respondent answers and automation outcomes | `16C7CD65-60E3-4BC0-B815-101E8B7B89B6` |
| 4 | `MJ_BizApps_Forms: Form Categories` | **Form Categories — Taxonomy Tree** | `Hierarchy` | Left-to-right `Hierarchy` card tree (`ParentID`, `IconClass`, search, depth=3) + `Grid` Master-Detail with recursive `self-hierarchy`, `Forms in Category`, and embedded `form-panel:FormCategories:hierarchy` panel | Govern multi-level form category hierarchies, inspect nesting depth and child counts, and review forms assigned to any branch | `CDE0A80F-28FC-43E9-932E-4BB19484CE1B` |
| 5 | `MJ_BizApps_Forms: Form Automation Runs` | **Form Automation Runs — Reliability Matrix** | `Pivot` | `FormAutomation × Status` Pivot with `databars`, `distinct-columns` color scale, `check-warn-x` icons, `% of Row` outcome share, and average retry attempts + status-badged drill-down `GridState` | Spot failing, retrying, or dead-lettered post-submit automations at a glance and drill straight into error messages and execution logs | `89593145-E024-4594-8E18-34029E238A59` |

---

## Stable Deep Links

Use these deterministic URLs to link directly to any MJ Forms built-in view from dashboards, notifications, or internal runbooks:

- **Forms — Catalog by Category:**
  `/app/data-explorer/Data?entity=MJ_BizApps_Forms%3A%20Forms&viewId=7C004EE0-9843-45E8-954E-73B22BAB8F1F`
- **Forms — Builder & Operations Console:**
  `/app/data-explorer/Data?entity=MJ_BizApps_Forms%3A%20Forms&viewId=80A438FA-9818-4A19-8021-9B54B057B953`
- **Form Responses — Submission Intake Trend:**
  `/app/data-explorer/Data?entity=MJ_BizApps_Forms%3A%20Form%20Responses&viewId=16C7CD65-60E3-4BC0-B815-101E8B7B89B6`
- **Form Categories — Taxonomy Tree:**
  `/app/data-explorer/Data?entity=MJ_BizApps_Forms%3A%20Form%20Categories&viewId=CDE0A80F-28FC-43E9-932E-4BB19484CE1B`
- **Form Automation Runs — Reliability Matrix:**
  `/app/data-explorer/Data?entity=MJ_BizApps_Forms%3A%20Form%20Automation%20Runs&viewId=89593145-E024-4594-8E18-34029E238A59`

---

## Operational Workflows

### 1. Portfolio Discovery & Publishing Readiness
Start in **Forms — Catalog by Category** to scan published surveys, active intake forms, and pending drafts grouped by taxonomy. Switch to **Forms — Builder & Operations Console** to expand any row and inspect its pages, questions, active `FormDistributions`, live `Forms: Response Completion Stats`, and `Forms: Page Funnel Reach` without leaving Data Explorer.

### 2. Intake Monitoring & Submission Triage
Open **Form Responses — Submission Intake Trend** to compare daily `Complete`, `Partial`, and `Disqualified` volume over time. Click any point or series in the chart to open the drill-down grid, then expand an individual response row to review its `Form Response Answers` and downstream `Form Automation Runs`.

### 3. Automation Operations & Taxonomy Governance
Use **Form Automation Runs — Reliability Matrix** to track per-automation success rates, `% of Row` failure shares, and average retry counts (`AttemptCount`). Use **Form Categories — Taxonomy Tree** to visualize and govern parent/child category structures alongside the forms categorized under each node.

---

## Administrator Controls: Hide, Restrict, or Customize

Every built-in view ships with `IsDefault = false` (preserving each entity's default grid) and grants read-only `View` permission to the `UI` role. Security policies (`Form Respondent` RLS, entity permissions, and FLS) always apply to both the parent view and every Master-Detail tab.

Administrators (`User.Type = 'Owner'`) can manage built-in views directly in MJ Explorer:

1. **Turn Off Globally (Hide):** Open the view in **Data Explorer → Configure View → Properties** and set **`IsShared = false`**. The view disappears immediately for non-owner users without deleting its record or breaking future upgrades.
2. **Restrict to Specific Roles:** Open **Configure View → Sharing** (`MJ: Resource Permissions`), remove the `UI` role grant, and assign `View` access only to operational roles (for example, form authors or operations admins).
3. **Customize Safely (`Save As`):** Click **Save As** on any built-in view to create a team-owned copy with custom columns, filters, or Master-Detail panels that will never be overwritten by future release metadata syncs. Optionally unshare (`IsShared = false`) the original built-in view if you prefer only your customized version to appear.
