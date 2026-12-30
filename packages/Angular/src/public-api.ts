/**
 * Forms Angular Bootstrap
 *
 * Client-side bootstrap package for the Forms Open App.
 * Imports all entity classes and form components to ensure @RegisterClass
 * decorators fire and components are available to MJ's class factory.
 */

// Import entity package to trigger @RegisterClass decorators for entity subclasses
import '@mj-biz-apps/forms-entities';

// Import generated form components (triggers @RegisterClass for form components)
import './lib/generated/generated-forms.module';

// Import class registrations manifest
import { CLASS_REGISTRATIONS } from './lib/generated/class-registrations-manifest';

// Form Category hierarchy tree panel (side-effect @RegisterClass).
import './lib/form-panels/form-category-hierarchy.panel';
// Person "Forms" section on Common's People form (#285) — side-effect @RegisterClassEx(BaseFormPanel).
import './lib/form-panels/person-form-responses.panel';

// Individual-response surface: the side-effect import fires
// @RegisterClass(BaseFormComponent, 'MJ_BizApps_Forms: Form Responses', 10), which overrides the
// generated Form Response property grid with the rich detail view everywhere a response opens.
import './lib/responses';

// WP-F (reporting dashboard): side-effect import fires @RegisterClass(BaseDashboard, 'FormsReportingDashboard')
import './lib/dashboard';

// Re-export for consumers
export { CLASS_REGISTRATIONS } from './lib/generated/class-registrations-manifest';
export { GeneratedFormsModule } from './lib/generated/generated-forms.module';

// Cross-area primitives (entity-name table, answer-value helpers) — FORMS_ENTITY used to be
// exported from './lib/builder'; it moved here when the responses surface began sharing it.
export * from './lib/shared';

// Individual-response surface (list + detail + the operation reads behind them), shared by all three mounts.
export * from './lib/responses';

// WP-F (reporting dashboard) public surface
export * from './lib/dashboard';

// Forms home/studio dashboard — the first-class "Forms" Explorer surface (plan §3.2).
import './lib/home';
import {
    LoadFormsActiveDistributionsWidget,
    LoadFormsCompletionFunnelWidget,
    LoadFormsOverviewWidget,
    LoadFormsRecentSubmissionsWidget,
    LoadFormsResponseStatsWidget,
} from './lib/home/widgets';

// MJ Pages / Web Studio — side-effect import fires
// @RegisterClass(BasePageWidgetConfigComponent, 'MJFormsPageWidgetConfig') for the mj-forms-embed widget.
import './lib/page-widget';
import { LoadMJFormsPageWidgetConfig } from './lib/page-widget';
// Pillar 2 Research & Evaluation Suite — side-effect import fires @RegisterClass(BaseDashboard, 'FormsResearchSuiteDashboard')
import './lib/research';
import { LoadFormsResearchSuiteDashboard } from './lib/research';

/**
 * Bootstrap function called during MJExplorer initialization.
 * Static imports above handle all registration.
 */
export function LoadBizAppsFormsClient(): void {
    // Static imports ensure all classes are registered.
    LoadFormsOverviewWidget();
    LoadFormsRecentSubmissionsWidget();
    LoadFormsResponseStatsWidget();
    LoadFormsCompletionFunnelWidget();
    LoadFormsActiveDistributionsWidget();
    LoadMJFormsPageWidgetConfig();
    LoadFormsResearchSuiteDashboard();
}

// WP-C — respondent widget (<mj-form> custom element + S1 API seam + runtime)
export * from './lib/widget/index';
// WP-D builder — registers the Forms form-component override (visual builder) + re-exports.
export * from './lib/builder';
// Reusable form templates — gallery + deep copy, mounted by both home and the builder.
export * from './lib/templates';
export * from './lib/home';
export * from './lib/home/widgets';
// MJ Pages / Web Studio Page Composer config panel for the mj-forms-embed widget.
export * from './lib/page-widget';
// Pillar 2 Research & Evaluation Suite (L1/L2 Angular widget, L1R/L2R React parity, L3A Explorer surface).
export * from './lib/research';
// TimePoll ("Find a Time") Voter + Organizer Finalize L1/L2 UI widgets & Calendar Suggestions.
export { TimePollWorkspaceComponent } from './lib/time-poll/time-poll-workspace.component';
export { TimePollSlotAuthorComponent, TIME_POLL_DURATION_CHOICES } from './lib/time-poll/time-poll-slot-author.component';
export type { CalendarSuggestionLoader } from './lib/time-poll/time-poll-slot-author.component';
export {
  TimePollCalendarSuggestionService,
  CalendarListSourcesClientOperation,
  CalendarSuggestTimesClientOperation,
  InboxGetUnifiedAvailabilityClientOperation,
  TIME_POLL_CALENDAR_OP_EXECUTOR,
} from './lib/time-poll/time-poll-calendar-suggestions.service';
export type { CalendarRemoteOpExecutor } from './lib/time-poll/time-poll-calendar-suggestions.service';
export { BuildFormTimePollStateFromRows, loadFormTimePollState } from './lib/time-poll/time-poll-responses';
export type { LoadedFormTimePollState } from './lib/time-poll/time-poll-responses';
