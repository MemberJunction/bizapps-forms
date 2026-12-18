# `@mj-biz-apps/forms-ng`

Angular 21 client package for **MJ Forms** — providing the Explorer studio dashboards, visual form builder, response & analytics surfaces, entity form panels, and the standalone `<mj-form>` custom element widget.

## Key Surfaces

- **Forms Home Dashboard (`FormsHomeDashboardComponent`)**: Registered as `@RegisterClass(BaseDashboard, 'FormsHomeDashboard')` (`BaseDashboard` extends `BaseResourceComponent`). Provides the Explorer studio home listing forms, KPI metrics, search/archive filtering (synced via `NavigationService` tab query params), template gallery, and AI brief authoring.
- **Reporting & Analytics Dashboard (`FormsReportingDashboardComponent`)**: Cross-form response insights, drop-off funnels, question breakdowns, and export controls.
- **Visual Form Builder (`lib/builder/`)**: Multi-page question authoring, conditional branching rules, design theming, distribution link management, and publish/approval flows.
- **Standalone Respondent Widget (`lib/widget/`)**: Bundled via `ngc` + `esbuild` (`dist/widget/mj-form.js`) as a framework-free `<mj-form>` custom element.
- **Pluggable Overview Widget (`FormsOverviewWidgetComponent`)**: Registered as `@RegisterClass(BaseDashboardPart, 'FormsOverviewWidget')` in `lib/home/widgets/` and exported from `public-api.ts` (retained via `LoadFormsOverviewWidget()` inside `LoadBizAppsFormsClient()`).
- **Additional Pluggable Widgets (`lib/home/widgets/`)**:
  - `FormsRecentSubmissionsWidget` — latest `MJ_BizApps_Forms: Form Responses` with status filter, relative timestamps, and click-to-open record intent.
  - `FormsResponseStatsWidget` — wraps `FormsSummaryStatsComponent` (`<mj-forms-summary-stats>`) with completion breakdown, median duration, recency indicator, and optional per-form filter.
  - `FormsCompletionFunnelWidget` — wraps `FormsFunnelChartComponent` (`<mj-forms-funnel-chart>`) backed by `Forms.GetResponseSummary`, with published form picker and graceful `FORBIDDEN` handling (`home`, `dashboard`).
  - `FormsActiveDistributionsWidget` — wraps `FormsDistributionChartComponent` (`<mj-forms-distribution-chart>`) over `MJ_BizApps_Forms: Form Distributions` with channel mix and top active links.

## Pluggable Dashboard Widgets (`FormsOverviewWidgetComponent`)

`FormsOverviewWidgetComponent` implements `BaseDashboardPart` and `WidgetHostProps` to surface standalone Forms KPIs (published forms, draft forms, and completed response totals) on `home`, `dashboard`, and `desktop-widget` surfaces.

- **ClassFactory Key**: `'FormsOverviewWidget'` (`FORMS_OVERVIEW_WIDGET_CLASS`)
- **Discovery Metadata (`FormsOverviewWidgetComponent.WidgetDiscoveryMetadata`)**:
  - `id` / `WidgetId`: `'FormsOverviewWidget'`
  - `title` / `Title`: `'Forms Overview'`
  - `category`: `'Forms'`, `sourceApp`: `'mj-bizapps-forms'`
  - `icon` / `Icon`: `'fa-solid fa-file-lines'`
  - `kind` / `Kind`: `'compiled-angular'`
  - `classRegistrationKey` / `CompiledWidgetClassName`: `'FormsOverviewWidget'`
  - `supportedSurfaces` / `SupportedSurfaces`: `['home', 'dashboard', 'desktop-widget']`
  - `defaultSpan`: `{ colSpan: 6, rowSpan: 2 }` (`DefaultColSpan: 6`, `DefaultRowSpan: 2`)
- **Data Access & UI Primitives**: Queries `MJ_BizApps_Forms: Forms` (`IsTemplate = 0`) and `MJ_BizApps_Forms: Form Responses` (`Status = 'Complete'`) using `RunView` with `ResultType: 'simple'`, and renders via `<mj-card>` (`mjCardHeader`, `mjCardBody`, `mjCardFooter`), `<mj-stat-tile>`, `<mj-badge>`, and `<mj-icon>`.

## MJ UI Primitives Adoption (Wave S6)

`FormsHomeDashboardComponent` composes shared layout and display primitives from `@memberjunction/ui-primitives-core/angular`:

- `<mj-surface>` (`mjSurfaceHeader`, `mjSurfaceBody`, `mjSurfaceFooter`) for the KPI strip and main Forms directory container.
- `<mj-stat-tile>` for summary KPI cards (**Total Forms**, **Published**, **Total Responses**).
- `<mj-card>` (`mjCardHeader`, `mjCardBody`, `mjCardFooter`) for authoring panels (`Author with AI`, `Start from a template`), state/empty/alert banners, and form list cards.
- `<mj-row>` (`mjRowLeading`, `mjRowContent`, `mjRowTrailing`) with `RowActivateDirective` (`mjfRowActivate`) so clicking a row opens the form while keeping the inner `.mjf-row-primary` button as the sole keyboard tab stop (avoiding WCAG 4.1.2 nested-interactive controls).
- `<mj-badge>` and `<mj-icon>` driven by exhaustive `FormStatus` tone and icon-slug maps (`STATUS_TONE`, `STATUS_ICON`).

All component styles (`forms-home-dashboard.styles.ts`) rely exclusively on semantic `--mj-*` and `--mjf-*` design tokens for light/dark theme compatibility.

## Peer Dependencies

In line with the BizApps Open App dependency model, MemberJunction packages are declared in `peerDependencies` using caret ranges (`^6.3.0-edge.1`), including:

- `@memberjunction/ui-primitives-core`
- `@memberjunction/ng-dashboard-viewer`
- `@memberjunction/ng-shared`, `@memberjunction/ng-base-forms`, `@memberjunction/ng-entity-viewer`, `@memberjunction/ng-export-service`, `@memberjunction/ng-hierarchy-tree`, `@memberjunction/ng-link-directives`

## Commands

```bash
# Build (AOT ngc + <mj-form> custom element bundle)
pnpm --filter @mj-biz-apps/forms-ng run build

# Type-check source and Vitest specs
pnpm --filter @mj-biz-apps/forms-ng run typecheck

# Run unit tests
pnpm --filter @mj-biz-apps/forms-ng run test
```
