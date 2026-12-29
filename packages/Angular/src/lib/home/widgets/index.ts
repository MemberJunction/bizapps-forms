/**
 * Pluggable compiled Angular widgets for the MJ Forms Home, Dashboard, and Desktop Widget surfaces.
 */
export {
  ComputeFormsOverviewSummary,
  FORMS_OVERVIEW_WIDGET_CLASS,
  FormsOverviewWidgetComponent,
  LoadFormsOverviewWidget,
  type FormOverviewFormRow,
  type FormOverviewResponseRow,
  type FormOverviewStatus,
  type FormResponseOverviewStatus,
  type FormsOverviewSummary,
  type FormsWidgetDiscoveryMetadata,
} from './forms-overview-widget.component';

export {
  BuildFormsWidgetDiscovery,
  FORMS_WIDGET_SHELL_CSS,
  canReadFormsEntity,
  clampWidgetMaxRows,
  hasRunViews,
  type BuildFormsWidgetDiscoveryOptions,
} from './forms-widget-shared';

export {
  BuildRecentSubmissionItems,
  FORMS_RECENT_SUBMISSIONS_WIDGET_CLASS,
  FormsRecentSubmissionsWidgetComponent,
  LoadFormsRecentSubmissionsWidget,
  normalizeRecentSubmissionFilter,
  type RecentSubmissionItem,
  type RecentSubmissionRow,
  type RecentSubmissionStatus,
  type RecentSubmissionStatusFilter,
} from './forms-recent-submissions-widget.component';

export {
  ComputeFormResponseSummaryStats,
  ComputeMedianCompletionSeconds,
  FORMS_RESPONSE_STATS_WIDGET_CLASS,
  FormsResponseStatsWidgetComponent,
  LoadFormsResponseStatsWidget,
  type ResponseStatsFormOption,
  type ResponseStatsRow,
  type ResponseStatsStatus,
} from './forms-response-stats-widget.component';

export {
  BuildPublishedFunnelForms,
  FORMS_COMPLETION_FUNNEL_WIDGET_CLASS,
  FormsCompletionFunnelWidgetComponent,
  LoadFormsCompletionFunnelWidget,
  SelectFunnelForm,
  type FunnelFormRow,
  type FunnelFormVersionRow,
  type FunnelSummaryLoader,
} from './forms-completion-funnel-widget.component';

export {
  ComputeActiveDistributionsSummary,
  FORMS_ACTIVE_DISTRIBUTIONS_WIDGET_CLASS,
  FormsActiveDistributionsWidgetComponent,
  LoadFormsActiveDistributionsWidget,
  type ActiveDistributionItem,
  type ActiveDistributionRow,
  type ActiveDistributionsSummary,
  type DistributionChannelType,
  type DistributionStatusType,
} from './forms-active-distributions-widget.component';
