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
  type IMetadataProvider,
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
import {
  quoteSqlString,
  type mjBizAppsFormsFormResponseEntityType,
} from '@mj-biz-apps/forms-entities';
import { FormsSummaryStatsComponent } from '../../dashboard/components/summary-stats.component';
import type { FormSummaryStats } from '../../dashboard/models/reporting.model';
import { FORMS_ENTITY } from '../../shared/entity-names';
import { failureMessage } from '../../shared/failure-message';
import { FORMS_UI_PRIMITIVES, FORMS_UI_TOKENS } from '../../shared/forms-ui';
import { toDate } from '../../shared/runview-dates';
import type { FormsWidgetDiscoveryMetadata } from './forms-overview-widget.component';
import {
  BuildFormsWidgetDiscovery,
  FORMS_WIDGET_SHELL_CSS,
  canReadFormsEntity,
  hasRunViews,
} from './forms-widget-shared';

/** Registered `BaseDashboardPart` ClassFactory key for {@link FormsResponseStatsWidgetComponent}. */
export const FORMS_RESPONSE_STATS_WIDGET_CLASS = 'FormsResponseStatsWidget';

/** Response status derived from CodeGen entity metadata. */
export type ResponseStatsStatus = mjBizAppsFormsFormResponseEntityType['Status'];

/** Projected row returned by `RunView` on `MJ_BizApps_Forms: Form Responses` (`ResultType: 'simple'`). */
export interface ResponseStatsRow {
  ID: string;
  FormID: string;
  Status: ResponseStatsStatus;
  StartedAt: Date | string | null;
  SubmittedAt: Date | string | null;
}

/** Lightweight option for the optional per-form filter picker. */
export interface ResponseStatsFormOption {
  ID: string;
  Name: string;
}

const MAX_PLAUSIBLE_DURATION_SECONDS = 24 * 60 * 60;
const SUPPORTED_SURFACES: readonly WidgetSurface[] = ['home', 'dashboard', 'desktop-widget'];

const RESPONSE_STATS_SETTINGS_SCHEMA: WidgetSettingsSchema = {
  type: 'object',
  title: 'Response Summary Stats Settings',
  properties: {
    formId: {
      type: 'string',
      title: 'Form ID',
      description: 'Optional form ID to scope stats to a single form; leave blank for all forms.',
      default: '',
    },
  },
  additionalProperties: false,
};

const RESPONSE_STATS_DISCOVERY_METADATA: FormsWidgetDiscoveryMetadata = BuildFormsWidgetDiscovery({
  className: FORMS_RESPONSE_STATS_WIDGET_CLASS,
  name: 'FormsResponseStats',
  title: 'Response Summary Stats',
  description: 'Completion breakdown, median time to finish, and recency powered by the Forms summary stats band.',
  icon: 'fa-solid fa-chart-simple',
  supportedSurfaces: SUPPORTED_SURFACES,
  defaultColSpan: 6,
  defaultRowSpan: 2,
  settingsSchema: RESPONSE_STATS_SETTINGS_SCHEMA,
});

const EMPTY_STATS: FormSummaryStats = {
  totalResponses: 0,
  completeResponses: 0,
  partialResponses: 0,
  disqualifiedResponses: 0,
  completionRate: 0,
  typicalCompletionSeconds: null,
  lastSubmittedAt: null,
};

/**
 * Computes the median completion duration (in seconds) over `Complete` rows whose
 * `SubmittedAt - StartedAt` gap is plausible (`0..24h`), matching `Forms.GetResponseSummary` semantics.
 */
export function ComputeMedianCompletionSeconds(rows: readonly ResponseStatsRow[]): number | null {
  const durations: number[] = [];
  for (const row of rows) {
    if (row.Status !== 'Complete') {
      continue;
    }
    const started = toDate(row.StartedAt);
    const submitted = toDate(row.SubmittedAt);
    if (!started || !submitted) {
      continue;
    }
    const seconds = (submitted.getTime() - started.getTime()) / 1000;
    if (Number.isFinite(seconds) && seconds >= 0 && seconds <= MAX_PLAUSIBLE_DURATION_SECONDS) {
      durations.push(seconds);
    }
  }
  if (durations.length === 0) {
    return null;
  }
  durations.sort((a, b) => a - b);
  const mid = Math.floor(durations.length / 2);
  if (durations.length % 2 === 1) {
    return durations[mid];
  }
  return (durations[mid - 1] + durations[mid]) / 2;
}

/**
 * Aggregates `RunView` (`ResultType: 'simple'`) response rows into {@link FormSummaryStats}
 * for rendering by {@link FormsSummaryStatsComponent}.
 */
export function ComputeFormResponseSummaryStats(rows: readonly ResponseStatsRow[]): FormSummaryStats {
  let completeResponses = 0;
  let partialResponses = 0;
  let disqualifiedResponses = 0;
  let lastSubmittedAt: Date | null = null;

  for (const row of rows) {
    if (row.Status === 'Complete') {
      completeResponses++;
      const submitted = toDate(row.SubmittedAt);
      if (submitted && (!lastSubmittedAt || submitted.getTime() > lastSubmittedAt.getTime())) {
        lastSubmittedAt = submitted;
      }
    } else if (row.Status === 'Partial') {
      partialResponses++;
    } else if (row.Status === 'Disqualified') {
      disqualifiedResponses++;
    }
  }

  const startedTotal = completeResponses + partialResponses + disqualifiedResponses;
  return {
    totalResponses: completeResponses,
    completeResponses,
    partialResponses,
    disqualifiedResponses,
    completionRate: startedTotal > 0 ? completeResponses / startedTotal : 0,
    typicalCompletionSeconds: ComputeMedianCompletionSeconds(rows),
    lastSubmittedAt,
  };
}

/**
 * Standalone compiled Angular dashboard widget wrapping {@link FormsSummaryStatsComponent}
 * (`<mj-forms-summary-stats>`), displaying response volume, completion proportion bar,
 * median completion time, and recency across all forms or one selected form.
 */
@RegisterClass(BaseDashboardPart, FORMS_RESPONSE_STATS_WIDGET_CLASS)
@Component({
  standalone: true,
  selector: 'mj-forms-response-stats-widget',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    MJCardComponent,
    MJCardHeaderDirective,
    MJCardBodyDirective,
    MJCardFooterDirective,
    MJBadgeComponent,
    MJIconComponent,
    FormsSummaryStatsComponent,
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
      AriaLabel="Response Summary Stats"
    >
      <header mjCardHeader class="fwt-header">
        <div class="fwt-title-group">
          <span class="fwt-title-icon" aria-hidden="true">
            <i class="fa-solid fa-chart-simple"></i>
          </span>
          <div class="fwt-title-text">
            <h3 class="fwt-title">Response Summary Stats</h3>
            @if (!IsCompactSurface) {
              <p class="fwt-subtitle">{{ ScopeLabel }}</p>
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
            aria-label="Refresh response summary stats"
            title="Refresh"
            (click)="OnRefresh()"
          >
            <i class="fa-solid fa-rotate-right" aria-hidden="true"></i>
          </button>
        </div>
      </header>

      <div mjCardBody>
        @if (!IsCompactSurface && FormOptions.length > 0 && !ErrorMessage) {
          <div class="fwt-picker">
            <label class="fwt-picker-label" [attr.for]="PickerElementId">Form</label>
            <select
              class="mjf-select fwt-picker-select"
              [id]="PickerElementId"
              [value]="SelectedFormId"
              (change)="OnFormSelectionChange($event)"
            >
              <option value="">All forms</option>
              @for (form of FormOptions; track form.ID) {
                <option [value]="form.ID">{{ form.Name }}</option>
              }
            </select>
          </div>
        }

        @if (IsLoading && !HasLoadedOnce) {
          <div class="fwt-state" role="status">
            <span class="fwt-state-lead">
              <mj-icon Name="activity" Size="sm" Tone="info" [Decorative]="true" />
              <span>Loading response stats...</span>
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
        } @else {
          <mj-forms-summary-stats [stats]="Stats" [now]="LoadedAt" />
        }
      </div>

      @if (!IsCompactSurface && !ErrorMessage) {
        <footer mjCardFooter class="fwt-footer">
          <span class="fwt-footer-meta">
            {{ StatsTruncated ? 'Showing summary from latest server batch' : 'Median excludes durations over 24h' }}
          </span>
          <button type="button" class="mjf-btn mjf-btn--quiet mjf-btn--sm" (click)="OnOpenAnalytics()">
            Open analytics
            <i class="fa-solid fa-arrow-up-right-from-square" aria-hidden="true"></i>
          </button>
        </footer>
      }
    </mj-card>
  `,
  styles: [FORMS_UI_TOKENS, FORMS_UI_PRIMITIVES, FORMS_WIDGET_SHELL_CSS],
})
export class FormsResponseStatsWidgetComponent
  extends BaseDashboardPart
  implements WidgetHostProps, CompiledWidgetComponentInstance
{
  public static readonly WidgetDiscoveryMetadata: FormsWidgetDiscoveryMetadata =
    RESPONSE_STATS_DISCOVERY_METADATA;

  @Input() public componentRole: 'widget' = 'widget';
  @Input() public surface: WidgetSurface = 'dashboard';
  @Input() public placementId = '';
  @Input() public sizeClass: WidgetSizeClass = 'md';
  @Input() public hostContext: WidgetHostContext = {};
  @Input() public userSettings: Readonly<JsonObject> = {};
  @Input() public settingsSchema?: WidgetSettingsSchema = RESPONSE_STATS_SETTINGS_SCHEMA;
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
  private selectedFormOverride: string | null = null;
  private readonly navigationService = inject(NavigationService, { optional: true });

  public FormOptions: ResponseStatsFormOption[] = [];
  public Stats: FormSummaryStats = EMPTY_STATS;
  public StatsTruncated = false;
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

  public get PickerElementId(): string {
    return this.placementId ? `fwt-stats-form-${this.placementId}` : 'fwt-stats-form';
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

  public get SelectedFormId(): string {
    if (this.selectedFormOverride !== null) {
      return this.selectedFormOverride;
    }
    const raw = this.WidgetHostProps?.userSettings?.['formId'] ?? this.userSettings['formId'];
    return typeof raw === 'string' ? raw.trim() : '';
  }

  public get ScopeLabel(): string {
    if (!this.SelectedFormId) {
      return 'Across all forms';
    }
    const match = this.FormOptions.find((f) => f.ID.toLowerCase() === this.SelectedFormId.toLowerCase());
    return match ? match.Name : 'Selected form';
  }

  public get HeaderBadgeText(): string {
    if (this.IsLoading && !this.HasLoadedOnce) {
      return 'Loading';
    }
    if (this.ErrorMessage) {
      return 'Error';
    }
    const started =
      this.Stats.completeResponses + this.Stats.partialResponses + this.Stats.disqualifiedResponses;
    if (started === 0) {
      return 'No activity';
    }
    return `${Math.round(this.Stats.completionRate * 100)}% complete`;
  }

  public get HeaderBadgeTone(): PrimitiveTone {
    if (this.IsLoading && !this.HasLoadedOnce) {
      return 'info';
    }
    if (this.ErrorMessage) {
      return 'error';
    }
    const started =
      this.Stats.completeResponses + this.Stats.partialResponses + this.Stats.disqualifiedResponses;
    if (started === 0) {
      return 'neutral';
    }
    return this.Stats.completionRate >= 0.7 ? 'success' : 'warning';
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

  public OnFormSelectionChange(event: Event): void {
    const target = event.target;
    if (!(target instanceof HTMLSelectElement)) {
      return;
    }
    this.selectedFormOverride = target.value;
    const nextSettings: JsonObject = {
      ...this.userSettings,
      formId: target.value,
    };
    this.userSettings = nextSettings;
    this.UserSettingsChanged.emit(nextSettings);
    void this.onSaveUserSettings(nextSettings);
    void this.loadContent();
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
   * Loads non-template forms (for the picker) and `Form Responses` rows via `RunView`,
   * computing {@link FormSummaryStats} for `<mj-forms-summary-stats>`.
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
      const canReadForms = canReadFormsEntity(provider, FORMS_ENTITY.Form);
      const { responsesRes, formsRes } = await this.fetchRows(provider, canReadForms, this.SelectedFormId);
      if (generation !== this.loadGeneration) {
        return;
      }

      if (formsRes?.Success) {
        this.FormOptions = formsRes.Results;
      }

      if (!responsesRes.Success) {
        this.ErrorMessage = responsesRes.ErrorMessage || 'Failed to load response stats.';
        this.Stats = EMPTY_STATS;
        this.StatsTruncated = false;
        return;
      }

      this.LoadedAt = new Date();
      this.Stats = ComputeFormResponseSummaryStats(responsesRes.Results);
      this.StatsTruncated =
        typeof responsesRes.TotalRowCount === 'number' &&
        responsesRes.TotalRowCount > responsesRes.Results.length;
      this.HasLoadedOnce = true;
      this.emitDataChanged({ stats: this.Stats, truncated: this.StatsTruncated });
    } catch (err) {
      if (generation !== this.loadGeneration) {
        return;
      }
      this.ErrorMessage = failureMessage(err, 'Unable to load response summary stats');
      LogError(`FormsResponseStatsWidgetComponent failed to load stats: ${this.ErrorMessage}`);
      this.Stats = EMPTY_STATS;
      this.StatsTruncated = false;
    } finally {
      if (generation === this.loadGeneration) {
        this.IsLoading = false;
        this.cdr.markForCheck();
      }
    }
  }

  private async fetchRows(
    provider: IMetadataProvider,
    includeForms: boolean,
    selectedFormId: string,
  ): Promise<{
    responsesRes: RunViewResult<ResponseStatsRow>;
    formsRes: RunViewResult<ResponseStatsFormOption> | null;
  }> {
    const responsesQuery: RunViewParams = {
      EntityName: FORMS_ENTITY.FormResponse,
      ExtraFilter: selectedFormId ? `FormID = ${quoteSqlString(selectedFormId)} AND Origin = 'Human'` : "Origin = 'Human'",
      Fields: ['ID', 'FormID', 'Status', 'StartedAt', 'SubmittedAt'],
      ResultType: 'simple',
    };
    const formsQuery: RunViewParams = {
      EntityName: FORMS_ENTITY.Form,
      ExtraFilter: 'IsTemplate = 0',
      Fields: ['ID', 'Name'],
      OrderBy: 'Name ASC',
      ResultType: 'simple',
    };

    const rv = RunView.FromMetadataProvider(provider);
    if (includeForms && hasRunViews(provider)) {
      const [responsesRes, formsRes] = await rv.RunViews([responsesQuery, formsQuery], provider.CurrentUser);
      return {
        responsesRes: responsesRes as RunViewResult<ResponseStatsRow>,
        formsRes: formsRes as RunViewResult<ResponseStatsFormOption>,
      };
    }

    const responsesRes = await rv.RunView<ResponseStatsRow>(responsesQuery, provider.CurrentUser);
    if (!includeForms) {
      return { responsesRes, formsRes: null };
    }
    const formsRes = await rv.RunView<ResponseStatsFormOption>(formsQuery, provider.CurrentUser);
    return { responsesRes, formsRes };
  }

  private resetEmpty(): void {
    this.Stats = EMPTY_STATS;
    this.StatsTruncated = false;
    this.HasLoadedOnce = true;
    this.IsLoading = false;
    this.cdr.markForCheck();
  }
}

/**
 * Tree-shaking retention helper so `@RegisterClass(BaseDashboardPart, 'FormsResponseStatsWidget')`
 * stays active in production ESBuild bundles.
 */
export function LoadFormsResponseStatsWidget(): void {
  void FormsResponseStatsWidgetComponent;
}
