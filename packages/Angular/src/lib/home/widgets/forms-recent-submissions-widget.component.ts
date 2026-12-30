import {
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  EventEmitter,
  Input,
  Output,
  inject,
} from '@angular/core';
import {
  LogError,
  RunView,
  type RunViewParams,
  type RunViewResult,
} from '@memberjunction/core';
import { RegisterClass } from '@memberjunction/global';
import type {
  JsonObject,
  WidgetHostContext,
  WidgetHostProps,
  WidgetInvokeActionRequest,
  WidgetInvokeActionResult,
  WidgetNotifyRequest,
  WidgetOpenRecordRequest,
  WidgetSettingsSchema,
  WidgetSizeClass,
  WidgetSurface,
} from '@memberjunction/interactive-component-types';
import {
  BaseDashboardPart,
  type CompiledWidgetComponentInstance,
} from '@memberjunction/ng-dashboard-viewer';
import { NavigationService } from '@memberjunction/ng-shared';
import {
  MJBadgeComponent,
  MJCardBodyDirective,
  MJCardComponent,
  MJCardFooterDirective,
  MJCardHeaderDirective,
  MJIconComponent,
} from '@memberjunction/ui-primitives-core/angular';
import type { PrimitiveTone } from '@memberjunction/ui-primitives-core/core';
import type { mjBizAppsFormsFormResponseEntityType } from '@mj-biz-apps/forms-entities';
import { plural, relativeTime } from '../../dashboard/reporting-view-model';
import { FORMS_ENTITY } from '../../shared/entity-names';
import { failureMessage } from '../../shared/failure-message';
import { FORMS_UI_PRIMITIVES, FORMS_UI_TOKENS } from '../../shared/forms-ui';
import { toDate } from '../../shared/runview-dates';
import type { FormsWidgetDiscoveryMetadata } from './forms-overview-widget.component';
import {
  BuildFormsWidgetDiscovery,
  FORMS_WIDGET_SHELL_CSS,
  canReadFormsEntity,
  clampWidgetMaxRows,
} from './forms-widget-shared';

/** Registered `BaseDashboardPart` ClassFactory key for {@link FormsRecentSubmissionsWidgetComponent}. */
export const FORMS_RECENT_SUBMISSIONS_WIDGET_CLASS = 'FormsRecentSubmissionsWidget';

/** Form response status derived from CodeGen entity metadata. */
export type RecentSubmissionStatus = mjBizAppsFormsFormResponseEntityType['Status'];

/** Status filter accepted by the widget placement settings. */
export type RecentSubmissionStatusFilter = 'All' | RecentSubmissionStatus;

/** Projected row returned by `RunView` on `MJ_BizApps_Forms: Form Responses` (`ResultType: 'simple'`). */
export interface RecentSubmissionRow {
  ID: string;
  FormID: string;
  Form: string | null;
  Status: RecentSubmissionStatus;
  StartedAt: Date | string | null;
  SubmittedAt: Date | string | null;
  __mj_CreatedAt: Date | string;
}

/** Display model for a single row rendered by {@link FormsRecentSubmissionsWidgetComponent}. */
export interface RecentSubmissionItem {
  readonly id: string;
  readonly formId: string;
  readonly formName: string;
  readonly status: RecentSubmissionStatus;
  readonly statusLabel: string;
  readonly statusTone: PrimitiveTone;
  readonly timestamp: Date | null;
  readonly relativeTimeLabel: string;
}

const DEFAULT_MAX_ROWS = 6;
const SUPPORTED_SURFACES: readonly WidgetSurface[] = ['home', 'dashboard', 'desktop-widget'];

const STATUS_META: Record<RecentSubmissionStatus, { readonly label: string; readonly tone: PrimitiveTone }> = {
  Complete: { label: 'Complete', tone: 'success' },
  Partial: { label: 'In progress', tone: 'warning' },
  Disqualified: { label: 'Screened out', tone: 'neutral' },
};

const VALID_STATUS_FILTERS: readonly RecentSubmissionStatusFilter[] = [
  'All',
  'Complete',
  'Partial',
  'Disqualified',
];

const RECENT_SUBMISSIONS_SETTINGS_SCHEMA: WidgetSettingsSchema = {
  type: 'object',
  title: 'Recent Submissions Settings',
  properties: {
    maxRows: {
      type: 'number',
      title: 'Maximum rows',
      description: 'Number of recent submissions to display (1 to 20).',
      default: DEFAULT_MAX_ROWS,
      minimum: 1,
      maximum: 20,
    },
    statusFilter: {
      type: 'string',
      title: 'Status filter',
      description: 'Filter submissions by completion status.',
      default: 'All',
      enum: ['All', 'Complete', 'Partial', 'Disqualified'],
    },
  },
  additionalProperties: false,
};

const RECENT_SUBMISSIONS_DISCOVERY_METADATA: FormsWidgetDiscoveryMetadata = BuildFormsWidgetDiscovery({
  className: FORMS_RECENT_SUBMISSIONS_WIDGET_CLASS,
  name: 'FormsRecentSubmissions',
  title: 'Recent Submissions',
  description: 'Latest form responses with completion status and relative submission time.',
  icon: 'fa-solid fa-inbox',
  supportedSurfaces: SUPPORTED_SURFACES,
  defaultColSpan: 6,
  defaultRowSpan: 3,
  settingsSchema: RECENT_SUBMISSIONS_SETTINGS_SCHEMA,
});

/**
 * Pure mapper turning `RunView` (`ResultType: 'simple'`) form response rows into
 * display-ready items using a caller-supplied clock for deterministic relative timestamps.
 */
export function BuildRecentSubmissionItems(
  rows: readonly RecentSubmissionRow[],
  now: Date,
): RecentSubmissionItem[] {
  return rows.map((row) => {
    const statusMeta = STATUS_META[row.Status] ?? { label: row.Status, tone: 'neutral' as const };
    const timestamp = toDate(row.SubmittedAt) ?? toDate(row.__mj_CreatedAt) ?? toDate(row.StartedAt);
    const trimmedForm = row.Form?.trim();
    return {
      id: row.ID,
      formId: row.FormID,
      formName: trimmedForm && trimmedForm.length > 0 ? trimmedForm : 'Untitled form',
      status: row.Status,
      statusLabel: statusMeta.label,
      statusTone: statusMeta.tone,
      timestamp,
      relativeTimeLabel: relativeTime(timestamp, now),
    };
  });
}

/** Validates a placement status filter value, falling back to `'All'`. */
export function normalizeRecentSubmissionFilter(value: unknown): RecentSubmissionStatusFilter {
  if (typeof value === 'string') {
    const match = VALID_STATUS_FILTERS.find((candidate) => candidate === value);
    if (match) {
      return match;
    }
  }
  return 'All';
}

/**
 * Standalone compiled Angular dashboard widget displaying the most recent
 * `MJ_BizApps_Forms: Form Responses` across `home`, `dashboard`, and `desktop-widget` surfaces.
 */
@RegisterClass(BaseDashboardPart, FORMS_RECENT_SUBMISSIONS_WIDGET_CLASS)
@Component({
  standalone: true,
  selector: 'mj-forms-recent-submissions-widget',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    MJCardComponent,
    MJCardHeaderDirective,
    MJCardBodyDirective,
    MJCardFooterDirective,
    MJBadgeComponent,
    MJIconComponent,
  ],
  template: `
    <mj-card
      class="fwt-card"
      [class.is-compact]="IsCompactSurface"
      Level="elevated"
      [Elevation]="IsCompactSurface ? 'none' : 'sm'"
      [Padding]="IsCompactSurface ? 'sm' : 'md'"
      Gap="md"
      Radius="surface"
      [attr.data-surface]="surface"
      [attr.data-size]="sizeClass"
      AriaLabel="Recent Submissions"
    >
      <header mjCardHeader class="fwt-header">
        <div class="fwt-title-group">
          <span class="fwt-title-icon" aria-hidden="true">
            <i class="fa-solid fa-inbox"></i>
          </span>
          <div class="fwt-title-text">
            <h3 class="fwt-title">Recent Submissions</h3>
            @if (!IsCompactSurface) {
              <p class="fwt-subtitle">{{ SubtitleText }}</p>
            }
          </div>
        </div>
        <div class="fwt-header-actions">
          <mj-badge [Tone]="HeaderBadgeTone" Variant="subtle" Size="sm" Pill>
            {{ HeaderBadgeText }}
          </mj-badge>
          <button
            type="button"
            class="mjf-btn mjf-btn--quiet mjf-btn--sm mjf-btn--icon"
            [disabled]="IsLoading"
            aria-label="Refresh recent submissions"
            title="Refresh"
            (click)="OnRefresh()"
          >
            <i class="fa-solid fa-rotate-right" aria-hidden="true"></i>
          </button>
        </div>
      </header>

      <div mjCardBody>
        @if (IsLoading && !HasLoadedOnce) {
          <div class="fwt-state" role="status">
            <span class="fwt-state-lead">
              <mj-icon Name="activity" Size="sm" Tone="info" [Decorative]="true" />
              <span>Loading recent submissions...</span>
            </span>
          </div>
        } @else if (ErrorMessage) {
          <div class="fwt-state fwt-state--error" role="alert">
            <span class="fwt-state-lead">
              <mj-icon Name="alert-triangle" Size="sm" Tone="error" [Decorative]="true" />
              <span>{{ ErrorMessage }}</span>
            </span>
            <button type="button" class="mjf-btn mjf-btn--ghost mjf-btn--sm" (click)="OnRefresh()">
              Retry
            </button>
          </div>
        } @else if (Items.length === 0) {
          <div class="fwt-state">
            <span class="fwt-state-lead">
              <mj-icon Name="info" Size="sm" Tone="neutral" [Decorative]="true" />
              <span>{{ EmptyMessage }}</span>
            </span>
          </div>
        } @else {
          <ul class="fwt-list" aria-label="Recent form submissions">
            @for (item of Items; track item.id) {
              <li class="fwt-list-item">
                <button
                  type="button"
                  class="fwt-row-btn"
                  (click)="OnOpenSubmission(item)"
                >
                  <div class="fwt-row-main">
                    <span class="fwt-row-title">{{ item.formName }}</span>
                    <span class="fwt-row-meta">{{ item.relativeTimeLabel }}</span>
                  </div>
                  <div class="fwt-row-trailing">
                    <mj-badge [Tone]="item.statusTone" Variant="subtle" Size="sm" Pill>
                      {{ item.statusLabel }}
                    </mj-badge>
                  </div>
                </button>
              </li>
            }
          </ul>
        }
      </div>

      @if (!IsCompactSurface && Items.length > 0 && !ErrorMessage) {
        <footer mjCardFooter class="fwt-footer">
          <span class="fwt-footer-meta">{{ FooterSummaryText }}</span>
          <button type="button" class="mjf-btn mjf-btn--quiet mjf-btn--sm" (click)="OnOpenAnalytics()">
            View analytics
            <i class="fa-solid fa-arrow-up-right-from-square" aria-hidden="true"></i>
          </button>
        </footer>
      }
    </mj-card>
  `,
  styles: [FORMS_UI_TOKENS, FORMS_UI_PRIMITIVES, FORMS_WIDGET_SHELL_CSS],
})
export class FormsRecentSubmissionsWidgetComponent
  extends BaseDashboardPart
  implements WidgetHostProps, CompiledWidgetComponentInstance
{
  public static readonly WidgetDiscoveryMetadata: FormsWidgetDiscoveryMetadata =
    RECENT_SUBMISSIONS_DISCOVERY_METADATA;

  @Input() public componentRole: 'widget' = 'widget';
  @Input() public surface: WidgetSurface = 'dashboard';
  @Input() public placementId = '';
  @Input() public sizeClass: WidgetSizeClass = 'md';
  @Input() public hostContext: WidgetHostContext = {};
  @Input() public userSettings: Readonly<JsonObject> = {};
  @Input() public settingsSchema?: WidgetSettingsSchema = RECENT_SUBMISSIONS_SETTINGS_SCHEMA;
  @Input() public onOpenRecord: (request: WidgetOpenRecordRequest) => void | Promise<void> = () => undefined;
  @Input() public onInvokeAction: (
    request: WidgetInvokeActionRequest,
  ) => Promise<WidgetInvokeActionResult> = async () => ({
    success: false,
    message: 'No action host handler attached.',
  });
  @Input() public onNotify: (request: WidgetNotifyRequest) => void = () => undefined;
  @Input() public onSaveUserSettings: (settings: JsonObject) => Promise<void> | void = () => undefined;

  @Input() public UserStateScope: string | null = null;
  @Output() public UserSettingsChanged = new EventEmitter<JsonObject>();

  private _widgetHostProps: WidgetHostProps | null = null;
  private hasInitialized = false;
  private loadGeneration = 0;
  private readonly navigationService = inject(NavigationService, { optional: true });

  public Items: RecentSubmissionItem[] = [];
  public TotalMatchedCount = 0;
  public HasLoadedOnce = false;
  public LoadedAt = new Date();

  @Input()
  public set WidgetHostProps(value: WidgetHostProps | null) {
    this._widgetHostProps = value;
    if (value) {
      this.componentRole = value.componentRole;
      this.surface = value.surface;
      this.placementId = value.placementId;
      this.sizeClass = value.sizeClass;
      this.hostContext = value.hostContext;
      this.userSettings = value.userSettings;
      this.settingsSchema = value.settingsSchema;
      this.onOpenRecord = value.onOpenRecord;
      this.onInvokeAction = value.onInvokeAction;
      this.onNotify = value.onNotify;
      this.onSaveUserSettings = value.onSaveUserSettings;
      if (this.hasInitialized) {
        this.cdr.markForCheck();
      }
    }
  }
  public get WidgetHostProps(): WidgetHostProps | null {
    return this._widgetHostProps;
  }

  constructor(cdr: ChangeDetectorRef) {
    super(cdr);
  }

  public get IsCompactSurface(): boolean {
    return (
      this.surface === 'desktop-widget' ||
      this.surface === 'tray' ||
      this.surface === 'companion' ||
      this.sizeClass === 'sm' ||
      this.hostContext?.isCompact === true
    );
  }

  public get MaxRows(): number {
    const raw = this.WidgetHostProps?.userSettings?.['maxRows'] ?? this.userSettings['maxRows'];
    return clampWidgetMaxRows(raw, DEFAULT_MAX_ROWS, 1, 20);
  }

  public get StatusFilter(): RecentSubmissionStatusFilter {
    const raw = this.WidgetHostProps?.userSettings?.['statusFilter'] ?? this.userSettings['statusFilter'];
    return normalizeRecentSubmissionFilter(raw);
  }

  public get SubtitleText(): string {
    if (this.StatusFilter === 'All') {
      return `Latest ${this.MaxRows} responses across all forms`;
    }
    return `Latest ${this.MaxRows} ${STATUS_META[this.StatusFilter].label.toLowerCase()} responses`;
  }

  public get EmptyMessage(): string {
    if (this.StatusFilter === 'All') {
      return 'No form responses received yet.';
    }
    return `No ${STATUS_META[this.StatusFilter].label.toLowerCase()} responses found.`;
  }

  public get FooterSummaryText(): string {
    if (this.TotalMatchedCount > this.Items.length) {
      return `Showing ${this.Items.length} of ${this.TotalMatchedCount}`;
    }
    return plural(this.Items.length, 'submission');
  }

  public get HeaderBadgeText(): string {
    if (this.IsLoading && !this.HasLoadedOnce) {
      return 'Loading';
    }
    if (this.ErrorMessage) {
      return 'Error';
    }
    return `${this.TotalMatchedCount} total`;
  }

  public get HeaderBadgeTone(): PrimitiveTone {
    if (this.IsLoading && !this.HasLoadedOnce) {
      return 'info';
    }
    if (this.ErrorMessage) {
      return 'error';
    }
    return this.TotalMatchedCount > 0 ? 'success' : 'neutral';
  }

  protected override initialize(): void {
    this.hasInitialized = true;
    queueMicrotask(() => {
      if (this.loadGeneration === 0) {
        void this.loadContent();
      }
    });
  }

  public OnRefresh(): void {
    void this.loadContent();
  }

  public OnOpenSubmission(item: RecentSubmissionItem): void {
    void this.onOpenRecord({
      entityName: FORMS_ENTITY.FormResponse,
      primaryKey: { ID: item.id },
    });
  }

  public OnOpenAnalytics(): void {
    if (this.Panel && this.NavigationRequested.observers.length > 0) {
      this.RequestOpenNavItem('Forms', 'Responses & Analytics');
      return;
    }
    if (this.navigationService) {
      void this.navigationService.SwitchToApp('Forms');
    }
  }

  /**
   * Queries recent `MJ_BizApps_Forms: Form Responses` rows via `RunView` (`ResultType: 'simple'`).
   */
  public async loadContent(): Promise<void> {
    const generation = ++this.loadGeneration;
    this.ErrorMessage = null;

    const provider = this.ProviderToUse;
    if (!provider || typeof provider.EntityByName !== 'function') {
      this.resetEmpty();
      return;
    }

    if (!canReadFormsEntity(provider, FORMS_ENTITY.FormResponse)) {
      this.resetEmpty();
      return;
    }

    this.IsLoading = true;
    this.cdr.markForCheck();

    try {
      const statusFilter = this.StatusFilter;
      const query: RunViewParams = {
        EntityName: FORMS_ENTITY.FormResponse,
        ExtraFilter: statusFilter === 'All' ? "Origin = 'Human'" : `Status = '${statusFilter}' AND Origin = 'Human'`,
        Fields: ['ID', 'FormID', 'Form', 'Status', 'StartedAt', 'SubmittedAt', '__mj_CreatedAt'],
        OrderBy: '__mj_CreatedAt DESC',
        MaxRows: this.MaxRows,
        ResultType: 'simple',
      };

      const rv = RunView.FromMetadataProvider(provider);
      const result: RunViewResult<RecentSubmissionRow> = await rv.RunView<RecentSubmissionRow>(
        query,
        provider.CurrentUser,
      );
      if (generation !== this.loadGeneration) {
        return;
      }

      if (!result.Success) {
        this.ErrorMessage = result.ErrorMessage || 'Failed to load recent submissions.';
        this.Items = [];
        this.TotalMatchedCount = 0;
        return;
      }

      this.LoadedAt = new Date();
      this.Items = BuildRecentSubmissionItems(result.Results, this.LoadedAt);
      this.TotalMatchedCount =
        typeof result.TotalRowCount === 'number' && result.TotalRowCount >= result.Results.length
          ? result.TotalRowCount
          : result.Results.length;
      this.HasLoadedOnce = true;
      this.emitDataChanged({ items: this.Items, totalMatchedCount: this.TotalMatchedCount });
    } catch (err) {
      if (generation !== this.loadGeneration) {
        return;
      }
      this.ErrorMessage = failureMessage(err, 'Unable to load recent submissions');
      LogError(`FormsRecentSubmissionsWidgetComponent failed to load submissions: ${this.ErrorMessage}`);
      this.Items = [];
      this.TotalMatchedCount = 0;
    } finally {
      if (generation === this.loadGeneration) {
        this.IsLoading = false;
        this.cdr.markForCheck();
      }
    }
  }

  private resetEmpty(): void {
    this.Items = [];
    this.TotalMatchedCount = 0;
    this.HasLoadedOnce = true;
    this.IsLoading = false;
    this.cdr.markForCheck();
  }
}

/**
 * Tree-shaking retention helper so `@RegisterClass(BaseDashboardPart, 'FormsRecentSubmissionsWidget')`
 * stays active in production ESBuild bundles.
 */
export function LoadFormsRecentSubmissionsWidget(): void {
  void FormsRecentSubmissionsWidgetComponent;
}
