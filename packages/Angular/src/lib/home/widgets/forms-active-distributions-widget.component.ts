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
import type { mjBizAppsFormsFormDistributionEntityType } from '@mj-biz-apps/forms-entities';
import { FormsDistributionChartComponent } from '../../dashboard/components/distribution-chart.component';
import type { DistributionBucket } from '../../dashboard/models/reporting.model';
import { plural } from '../../dashboard/reporting-view-model';
import { FORMS_ENTITY } from '../../shared/entity-names';
import { failureMessage } from '../../shared/failure-message';
import { FORMS_UI_PRIMITIVES, FORMS_UI_TOKENS } from '../../shared/forms-ui';
import type { FormsWidgetDiscoveryMetadata } from './forms-overview-widget.component';
import {
  BuildFormsWidgetDiscovery,
  FORMS_WIDGET_SHELL_CSS,
  canReadFormsEntity,
  clampWidgetMaxRows,
} from './forms-widget-shared';

/** Registered `BaseDashboardPart` ClassFactory key for {@link FormsActiveDistributionsWidgetComponent}. */
export const FORMS_ACTIVE_DISTRIBUTIONS_WIDGET_CLASS = 'FormsActiveDistributionsWidget';

/** Distribution channel type derived from CodeGen entity metadata. */
export type DistributionChannelType = mjBizAppsFormsFormDistributionEntityType['ChannelType'];

/** Distribution status derived from CodeGen entity metadata. */
export type DistributionStatusType = mjBizAppsFormsFormDistributionEntityType['Status'];

/** Projected row returned by `RunView` on `MJ_BizApps_Forms: Form Distributions` (`ResultType: 'simple'`). */
export interface ActiveDistributionRow {
  ID: string;
  FormID: string;
  Form: string | null;
  Name: string;
  ChannelType: DistributionChannelType;
  Status: DistributionStatusType;
  ResponseCount: number;
  MaxResponses: number | null;
  CloseAt: Date | string | null;
  IsActive: boolean;
}

/** Display item for a distribution row rendered in the top-links list. */
export interface ActiveDistributionItem {
  readonly id: string;
  readonly formId: string;
  readonly name: string;
  readonly formName: string;
  readonly channelLabel: string;
  readonly statusLabel: string;
  readonly statusTone: PrimitiveTone;
  readonly responseCount: number;
  readonly countLabel: string;
}

/** Computed distribution summary rendered by {@link FormsActiveDistributionsWidgetComponent}. */
export interface ActiveDistributionsSummary {
  readonly TotalCount: number;
  readonly ActiveCount: number;
  readonly TotalResponses: number;
  readonly ChannelBuckets: DistributionBucket[];
  readonly TopDistributions: ActiveDistributionItem[];
}

const DEFAULT_MAX_ROWS = 5;
const SUPPORTED_SURFACES: readonly WidgetSurface[] = ['home', 'dashboard', 'desktop-widget'];

const CHANNEL_LABELS: Record<DistributionChannelType, string> = {
  PublicLink: 'Public link',
  Embed: 'Embed',
  QR: 'QR code',
  Email: 'Email',
};

const STATUS_TONES: Record<DistributionStatusType, PrimitiveTone> = {
  Active: 'success',
  Draft: 'info',
  Closed: 'warning',
};

const ACTIVE_DISTRIBUTIONS_SETTINGS_SCHEMA: WidgetSettingsSchema = {
  type: 'object',
  title: 'Active Distributions Settings',
  properties: {
    maxRows: {
      type: 'number',
      title: 'Maximum links shown',
      description: 'Number of top distribution channels to list below the chart (1 to 20).',
      default: DEFAULT_MAX_ROWS,
      minimum: 1,
      maximum: 20,
    },
    includeClosed: {
      type: 'boolean',
      title: 'Include closed & draft links',
      description: 'Includes Draft and Closed distributions alongside Active links.',
      default: false,
    },
  },
  additionalProperties: false,
};

const ACTIVE_DISTRIBUTIONS_DISCOVERY_METADATA: FormsWidgetDiscoveryMetadata = BuildFormsWidgetDiscovery({
  className: FORMS_ACTIVE_DISTRIBUTIONS_WIDGET_CLASS,
  name: 'FormsActiveDistributions',
  title: 'Active Distributions',
  description: 'Response volume by distribution channel (public link, embed, QR, email) and top active links.',
  icon: 'fa-solid fa-share-nodes',
  supportedSurfaces: SUPPORTED_SURFACES,
  defaultColSpan: 6,
  defaultRowSpan: 3,
  settingsSchema: ACTIVE_DISTRIBUTIONS_SETTINGS_SCHEMA,
});

const EMPTY_SUMMARY: ActiveDistributionsSummary = {
  TotalCount: 0,
  ActiveCount: 0,
  TotalResponses: 0,
  ChannelBuckets: [],
  TopDistributions: [],
};

/**
 * Pure summary calculation producing channel {@link DistributionBucket}s (for `<mj-forms-distribution-chart>`)
 * and the top `maxRows` distribution rows ordered by response count descending.
 */
export function ComputeActiveDistributionsSummary(
  rows: readonly ActiveDistributionRow[],
  maxRows: number = DEFAULT_MAX_ROWS,
): ActiveDistributionsSummary {
  const countsByChannel = new Map<DistributionChannelType, number>();
  let totalResponses = 0;
  let activeCount = 0;

  for (const row of rows) {
    const safeCount = Number.isFinite(row.ResponseCount) && row.ResponseCount > 0 ? row.ResponseCount : 0;
    totalResponses += safeCount;
    if (row.Status === 'Active' && row.IsActive) {
      activeCount++;
    }
    countsByChannel.set(row.ChannelType, (countsByChannel.get(row.ChannelType) ?? 0) + safeCount);
  }

  const channelBuckets: DistributionBucket[] = [...countsByChannel.entries()]
    .map(([channel, count]) => ({
      label: CHANNEL_LABELS[channel] ?? channel,
      count,
      fraction: totalResponses > 0 ? count / totalResponses : 0,
    }))
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));

  const sortedRows = [...rows].sort((a, b) => b.ResponseCount - a.ResponseCount || a.Name.localeCompare(b.Name));
  const limit = clampWidgetMaxRows(maxRows, DEFAULT_MAX_ROWS, 1, 20);
  const topDistributions: ActiveDistributionItem[] = sortedRows.slice(0, limit).map((row) => {
    const safeCount = Number.isFinite(row.ResponseCount) && row.ResponseCount > 0 ? row.ResponseCount : 0;
    const countLabel =
      typeof row.MaxResponses === 'number' && row.MaxResponses > 0
        ? `${safeCount} / ${row.MaxResponses}`
        : `${safeCount}`;
    const trimmedForm = row.Form?.trim();
    return {
      id: row.ID,
      formId: row.FormID,
      name: row.Name,
      formName: trimmedForm && trimmedForm.length > 0 ? trimmedForm : 'Untitled form',
      channelLabel: CHANNEL_LABELS[row.ChannelType] ?? row.ChannelType,
      statusLabel: row.Status,
      statusTone: STATUS_TONES[row.Status] ?? 'neutral',
      responseCount: safeCount,
      countLabel,
    };
  });

  return {
    TotalCount: rows.length,
    ActiveCount: activeCount,
    TotalResponses: totalResponses,
    ChannelBuckets: channelBuckets,
    TopDistributions: topDistributions,
  };
}

/**
 * Standalone compiled Angular dashboard widget wrapping {@link FormsDistributionChartComponent}
 * (`<mj-forms-distribution-chart>`) over `MJ_BizApps_Forms: Form Distributions`, showing channel
 * mix and top distribution links across `home`, `dashboard`, and `desktop-widget` surfaces.
 */
@RegisterClass(BaseDashboardPart, FORMS_ACTIVE_DISTRIBUTIONS_WIDGET_CLASS)
@Component({
  standalone: true,
  selector: 'mj-forms-active-distributions-widget',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    MJCardComponent,
    MJCardHeaderDirective,
    MJCardBodyDirective,
    MJCardFooterDirective,
    MJBadgeComponent,
    MJIconComponent,
    FormsDistributionChartComponent,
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
      AriaLabel="Active Distributions"
    >
      <header mjCardHeader class="fwt-header">
        <div class="fwt-title-group">
          <span class="fwt-title-icon" aria-hidden="true">
            <i class="fa-solid fa-share-nodes"></i>
          </span>
          <div class="fwt-title-text">
            <h3 class="fwt-title">Active Distributions</h3>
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
            aria-label="Refresh active distributions"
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
              <span>Loading distributions...</span>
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
        } @else if (Summary.TotalCount === 0) {
          <div class="fwt-state">
            <span class="fwt-state-lead">
              <mj-icon Name="info" Size="sm" Tone="neutral" [Decorative]="true" />
              <span>No active form distributions yet.</span>
            </span>
          </div>
        } @else {
          @if (Summary.TotalResponses > 0) {
            <mj-forms-distribution-chart [buckets]="Summary.ChannelBuckets" />
          }

          @if (!IsCompactSurface || Summary.TotalResponses === 0) {
            <div [class.fwt-section-divider]="Summary.TotalResponses > 0">
              <ul class="fwt-list" aria-label="Top form distributions">
                @for (item of Summary.TopDistributions; track item.id) {
                  <li class="fwt-list-item">
                    <button
                      type="button"
                      class="fwt-row-btn"
                      (click)="OnOpenDistribution(item)"
                    >
                      <div class="fwt-row-main">
                        <span class="fwt-row-title">{{ item.name }}</span>
                        <span class="fwt-row-meta">{{ item.formName }} · {{ item.channelLabel }}</span>
                      </div>
                      <div class="fwt-row-trailing">
                        <span class="fwt-row-count">{{ item.countLabel }}</span>
                        <mj-badge [Tone]="item.statusTone" Variant="subtle" Size="sm" Pill>
                          {{ item.statusLabel }}
                        </mj-badge>
                      </div>
                    </button>
                  </li>
                }
              </ul>
            </div>
          }
        }
      </div>

      @if (!IsCompactSurface && Summary.TotalCount > 0 && !ErrorMessage) {
        <footer mjCardFooter class="fwt-footer">
          <span class="fwt-footer-meta">{{ FooterSummaryText }}</span>
          <button type="button" class="mjf-btn mjf-btn--quiet mjf-btn--sm" (click)="OnOpenFormsApp()">
            Open Forms
            <i class="fa-solid fa-arrow-up-right-from-square" aria-hidden="true"></i>
          </button>
        </footer>
      }
    </mj-card>
  `,
  styles: [FORMS_UI_TOKENS, FORMS_UI_PRIMITIVES, FORMS_WIDGET_SHELL_CSS],
})
export class FormsActiveDistributionsWidgetComponent
  extends BaseDashboardPart
  implements WidgetHostProps, CompiledWidgetComponentInstance
{
  public static readonly WidgetDiscoveryMetadata: FormsWidgetDiscoveryMetadata =
    ACTIVE_DISTRIBUTIONS_DISCOVERY_METADATA;

  @Input() public componentRole: 'widget' = 'widget';
  @Input() public surface: WidgetSurface = 'dashboard';
  @Input() public placementId = '';
  @Input() public sizeClass: WidgetSizeClass = 'md';
  @Input() public hostContext: WidgetHostContext = {};
  @Input() public userSettings: Readonly<JsonObject> = {};
  @Input() public settingsSchema?: WidgetSettingsSchema = ACTIVE_DISTRIBUTIONS_SETTINGS_SCHEMA;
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

  public Summary: ActiveDistributionsSummary = EMPTY_SUMMARY;
  public HasLoadedOnce = false;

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

  public get IncludeClosed(): boolean {
    const raw =
      this.WidgetHostProps?.userSettings?.['includeClosed'] ?? this.userSettings['includeClosed'];
    return raw === true;
  }

  public get SubtitleText(): string {
    return `${plural(this.Summary.TotalResponses, 'response')} across ${plural(this.Summary.TotalCount, 'link')}`;
  }

  public get FooterSummaryText(): string {
    return `Top ${this.Summary.TopDistributions.length} by response count`;
  }

  public get HeaderBadgeText(): string {
    if (this.IsLoading && !this.HasLoadedOnce) {
      return 'Loading';
    }
    if (this.ErrorMessage) {
      return 'Error';
    }
    return this.Summary.ActiveCount > 0 ? `${this.Summary.ActiveCount} active` : 'None active';
  }

  public get HeaderBadgeTone(): PrimitiveTone {
    if (this.IsLoading && !this.HasLoadedOnce) {
      return 'info';
    }
    if (this.ErrorMessage) {
      return 'error';
    }
    return this.Summary.ActiveCount > 0 ? 'success' : 'neutral';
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

  public OnOpenDistribution(item: ActiveDistributionItem): void {
    void this.onOpenRecord({
      entityName: FORMS_ENTITY.FormDistribution,
      primaryKey: { ID: item.id },
    });
  }

  public OnOpenFormsApp(): void {
    if (this.Panel && this.NavigationRequested.observers.length > 0) {
      this.RequestOpenNavItem('Forms', 'Forms');
      return;
    }
    if (this.navigationService) {
      void this.navigationService.SwitchToApp('Forms');
    }
  }

  /**
   * Loads `MJ_BizApps_Forms: Form Distributions` via `RunView` (`ResultType: 'simple'`).
   */
  public async loadContent(): Promise<void> {
    const generation = ++this.loadGeneration;
    this.ErrorMessage = null;

    const provider = this.ProviderToUse;
    if (!provider || typeof provider.EntityByName !== 'function') {
      this.resetEmpty();
      return;
    }

    if (!canReadFormsEntity(provider, FORMS_ENTITY.FormDistribution)) {
      this.resetEmpty();
      return;
    }

    this.IsLoading = true;
    this.cdr.markForCheck();

    try {
      const query: RunViewParams = {
        EntityName: FORMS_ENTITY.FormDistribution,
        ExtraFilter: this.IncludeClosed ? '' : "Status = 'Active' AND IsActive = 1",
        Fields: [
          'ID',
          'FormID',
          'Form',
          'Name',
          'ChannelType',
          'Status',
          'ResponseCount',
          'MaxResponses',
          'CloseAt',
          'IsActive',
        ],
        OrderBy: 'ResponseCount DESC, Name ASC',
        ResultType: 'simple',
      };

      const rv = RunView.FromMetadataProvider(provider);
      const result: RunViewResult<ActiveDistributionRow> = await rv.RunView<ActiveDistributionRow>(
        query,
        provider.CurrentUser,
      );
      if (generation !== this.loadGeneration) {
        return;
      }

      if (!result.Success) {
        this.ErrorMessage = result.ErrorMessage || 'Failed to load form distributions.';
        this.Summary = EMPTY_SUMMARY;
        return;
      }

      this.Summary = ComputeActiveDistributionsSummary(result.Results, this.MaxRows);
      this.HasLoadedOnce = true;
      this.emitDataChanged(this.Summary);
    } catch (err) {
      if (generation !== this.loadGeneration) {
        return;
      }
      this.ErrorMessage = failureMessage(err, 'Unable to load form distributions');
      LogError(`FormsActiveDistributionsWidgetComponent failed to load distributions: ${this.ErrorMessage}`);
      this.Summary = EMPTY_SUMMARY;
    } finally {
      if (generation === this.loadGeneration) {
        this.IsLoading = false;
        this.cdr.markForCheck();
      }
    }
  }

  private resetEmpty(): void {
    this.Summary = EMPTY_SUMMARY;
    this.HasLoadedOnce = true;
    this.IsLoading = false;
    this.cdr.markForCheck();
  }
}

/**
 * Tree-shaking retention helper so `@RegisterClass(BaseDashboardPart, 'FormsActiveDistributionsWidget')`
 * stays active in production ESBuild bundles.
 */
export function LoadFormsActiveDistributionsWidget(): void {
  void FormsActiveDistributionsWidgetComponent;
}
