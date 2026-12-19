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
  FormsGetResponseSummaryOperation,
  type FormsGetResponseSummaryOutput,
} from '@mj-biz-apps/forms-entities';
import { FormsFunnelChartComponent } from '../../dashboard/components/funnel-chart.component';
import type { FunnelStep, ReportableForm } from '../../dashboard/models/reporting.model';
import { percent } from '../../dashboard/reporting-view-model';
import { SUMMARY_UNAVAILABLE_TO_YOU } from '../../dashboard/services/forms-reporting.service';
import { toFormReport } from '../../dashboard/services/report-view';
import { FORMS_ENTITY } from '../../shared/entity-names';
import { failureMessage } from '../../shared/failure-message';
import { FORMS_UI_PRIMITIVES, FORMS_UI_TOKENS } from '../../shared/forms-ui';
import { runOperation, type OperationOutcome } from '../../shared/remote-operation';
import type { FormsWidgetDiscoveryMetadata } from './forms-overview-widget.component';
import {
  BuildFormsWidgetDiscovery,
  FORMS_WIDGET_SHELL_CSS,
  canReadFormsEntity,
  hasRunViews,
} from './forms-widget-shared';

/** Registered `BaseDashboardPart` ClassFactory key for {@link FormsCompletionFunnelWidgetComponent}. */
export const FORMS_COMPLETION_FUNNEL_WIDGET_CLASS = 'FormsCompletionFunnelWidget';

/** Projected form row from `MJ_BizApps_Forms: Forms` (`ResultType: 'simple'`). */
export interface FunnelFormRow {
  ID: string;
  Name: string;
}

/** Projected published version row from `MJ_BizApps_Forms: Form Versions` (`ResultType: 'simple'`). */
export interface FunnelFormVersionRow {
  ID: string;
  FormID: string;
  VersionNumber: number;
}

/** Function seam for fetching a form's server-computed response summary (injectable in tests). */
export type FunnelSummaryLoader = (
  formId: string,
) => Promise<OperationOutcome<FormsGetResponseSummaryOutput>>;

const SUPPORTED_SURFACES: readonly WidgetSurface[] = ['home', 'dashboard'];

const FUNNEL_SETTINGS_SCHEMA: WidgetSettingsSchema = {
  type: 'object',
  title: 'Form Completion Funnel Settings',
  properties: {
    formId: {
      type: 'string',
      title: 'Form ID',
      description: 'Published form ID to chart; defaults to the first published form alphabetically.',
      default: '',
    },
  },
  additionalProperties: false,
};

const COMPLETION_FUNNEL_DISCOVERY_METADATA: FormsWidgetDiscoveryMetadata = BuildFormsWidgetDiscovery({
  className: FORMS_COMPLETION_FUNNEL_WIDGET_CLASS,
  name: 'FormsCompletionFunnel',
  title: 'Form Completion Funnel',
  description: 'Page-by-page reach, retention, and drop-off funnel for a published form.',
  icon: 'fa-solid fa-filter',
  supportedSurfaces: SUPPORTED_SURFACES,
  defaultColSpan: 6,
  defaultRowSpan: 3,
  settingsSchema: FUNNEL_SETTINGS_SCHEMA,
});

/**
 * Pairs non-template forms with their latest published version (highest `VersionNumber`),
 * preserving alphabetical form order.
 */
export function BuildPublishedFunnelForms(
  forms: readonly FunnelFormRow[],
  versions: readonly FunnelFormVersionRow[],
): ReportableForm[] {
  const latestVersionByForm = new Map<string, { id: string; versionNumber: number }>();
  for (const version of versions) {
    const existing = latestVersionByForm.get(version.FormID);
    if (!existing || version.VersionNumber > existing.versionNumber) {
      latestVersionByForm.set(version.FormID, {
        id: version.ID,
        versionNumber: version.VersionNumber,
      });
    }
  }

  const reportable: ReportableForm[] = [];
  for (const form of forms) {
    const version = latestVersionByForm.get(form.ID);
    if (version) {
      reportable.push({
        formId: form.ID,
        formVersionId: version.id,
        name: form.Name,
        responseCount: 0,
      });
    }
  }
  return reportable;
}

/**
 * Picks the form to display in the funnel widget: prefers `requestedFormId` (case-insensitive)
 * when present in `forms`, otherwise falls back to the first available published form.
 */
export function SelectFunnelForm(
  forms: readonly ReportableForm[],
  requestedFormId: string | null | undefined,
): ReportableForm | null {
  if (forms.length === 0) {
    return null;
  }
  const needle = requestedFormId?.trim().toLowerCase();
  if (needle) {
    const match = forms.find((form) => form.formId.toLowerCase() === needle);
    if (match) {
      return match;
    }
  }
  return forms[0];
}

function defaultLoadSummary(formId: string): Promise<OperationOutcome<FormsGetResponseSummaryOutput>> {
  return runOperation(
    new FormsGetResponseSummaryOperation(),
    { FormID: formId },
    `reading the completion funnel of form ${formId}`,
  );
}

/**
 * Standalone compiled Angular dashboard widget wrapping {@link FormsFunnelChartComponent}
 * (`<mj-forms-funnel-chart>`), powered by the server-side `Forms.GetResponseSummary` operation.
 */
@RegisterClass(BaseDashboardPart, FORMS_COMPLETION_FUNNEL_WIDGET_CLASS)
@Component({
  standalone: true,
  selector: 'mj-forms-completion-funnel-widget',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    MJCardComponent,
    MJCardHeaderDirective,
    MJCardBodyDirective,
    MJCardFooterDirective,
    MJBadgeComponent,
    MJIconComponent,
    FormsFunnelChartComponent,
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
      AriaLabel="Form Completion Funnel"
    >
      <header mjCardHeader class="fwt-header">
        <div class="fwt-title-group">
          <span class="fwt-title-icon" aria-hidden="true">
            <i class="fa-solid fa-filter"></i>
          </span>
          <div class="fwt-title-text">
            <h3 class="fwt-title">Form Completion Funnel</h3>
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
            aria-label="Refresh completion funnel"
            title="Refresh"
            (click)="OnRefresh()"
          >
            <i class="fa-solid fa-rotate-right" aria-hidden="true"></i>
          </button>
        </div>
      </header>

      <div mjCardBody>
        @if (!IsCompactSurface && PublishedForms.length > 1 && !ErrorMessage) {
          <div class="fwt-picker">
            <label class="fwt-picker-label" [attr.for]="PickerElementId">Form</label>
            <select
              class="mjf-select fwt-picker-select"
              [id]="PickerElementId"
              [value]="SelectedForm?.formId ?? ''"
              (change)="OnFormSelectionChange($event)"
            >
              @for (form of PublishedForms; track form.formId) {
                <option [value]="form.formId">{{ form.name }}</option>
              }
            </select>
          </div>
        }

        @if (IsLoading && !HasLoadedOnce) {
          <div class="fwt-state" role="status">
            <span class="fwt-state-lead">
              <mj-icon Name="activity" Size="sm" Tone="info" [Decorative]="true" />
              <span>Loading completion funnel...</span>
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
        } @else if (UnavailableMessage) {
          <div class="fwt-state" role="status">
            <span class="fwt-state-lead">
              <mj-icon Name="info" Size="sm" Tone="neutral" [Decorative]="true" />
              <span>{{ UnavailableMessage }}</span>
            </span>
          </div>
        } @else if (!SelectedForm) {
          <div class="fwt-state">
            <span class="fwt-state-lead">
              <mj-icon Name="info" Size="sm" Tone="neutral" [Decorative]="true" />
              <span>Publish a form to track page-by-page drop-off.</span>
            </span>
          </div>
        } @else {
          <mj-forms-funnel-chart [steps]="Steps" />
        }
      </div>

      @if (!IsCompactSurface && SelectedForm && !ErrorMessage && !UnavailableMessage) {
        <footer mjCardFooter class="fwt-footer">
          <span class="fwt-footer-meta">{{ FooterSummaryText }}</span>
          <button type="button" class="mjf-btn mjf-btn--quiet mjf-btn--sm" (click)="OnOpenAnalytics()">
            Full report
            <i class="fa-solid fa-arrow-up-right-from-square" aria-hidden="true"></i>
          </button>
        </footer>
      }
    </mj-card>
  `,
  styles: [FORMS_UI_TOKENS, FORMS_UI_PRIMITIVES, FORMS_WIDGET_SHELL_CSS],
})
export class FormsCompletionFunnelWidgetComponent
  extends BaseDashboardPart
  implements WidgetHostProps, CompiledWidgetComponentInstance
{
  public static readonly WidgetDiscoveryMetadata: FormsWidgetDiscoveryMetadata =
    COMPLETION_FUNNEL_DISCOVERY_METADATA;

  @Input() public componentRole: 'widget' = 'widget';
  @Input() public surface: WidgetSurface = 'dashboard';
  @Input() public placementId = '';
  @Input() public sizeClass: WidgetSizeClass = 'md';
  @Input() public hostContext: WidgetHostContext = {};
  @Input() public userSettings: Readonly<JsonObject> = {};
  @Input() public settingsSchema?: WidgetSettingsSchema = FUNNEL_SETTINGS_SCHEMA;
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

  /** Optional loader seam for tests and custom hosts. */
  @Input() public SummaryLoader: FunnelSummaryLoader = defaultLoadSummary;

  private _widgetHostProps: WidgetHostProps | null = null;
  private hasInitialized = false;
  private loadGeneration = 0;
  private selectedFormOverride: string | null = null;
  private readonly navigationService = inject(NavigationService, { optional: true });

  public PublishedForms: ReportableForm[] = [];
  public SelectedForm: ReportableForm | null = null;
  public Steps: FunnelStep[] = [];
  public TotalStarted = 0;
  public CompletionRate = 0;
  public UnavailableMessage: string | null = null;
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

  public get PickerElementId(): string {
    return this.placementId ? `fwt-funnel-form-${this.placementId}` : 'fwt-funnel-form';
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

  public get RequestedFormId(): string {
    if (this.selectedFormOverride !== null) {
      return this.selectedFormOverride;
    }
    const raw = this.WidgetHostProps?.userSettings?.['formId'] ?? this.userSettings['formId'];
    return typeof raw === 'string' ? raw.trim() : '';
  }

  public get SubtitleText(): string {
    return this.SelectedForm ? this.SelectedForm.name : 'Page-by-page drop-off';
  }

  public get FooterSummaryText(): string {
    if (this.Steps.length === 0) {
      return 'Single-page form';
    }
    return `${this.Steps.length} pages · ${this.TotalStarted} started`;
  }

  public get HeaderBadgeText(): string {
    if (this.IsLoading && !this.HasLoadedOnce) {
      return 'Loading';
    }
    if (this.ErrorMessage) {
      return 'Error';
    }
    if (this.UnavailableMessage) {
      return 'Restricted';
    }
    if (!this.SelectedForm || this.TotalStarted === 0) {
      return 'No data';
    }
    return `${percent(this.CompletionRate)} finish`;
  }

  public get HeaderBadgeTone(): PrimitiveTone {
    if (this.IsLoading && !this.HasLoadedOnce) {
      return 'info';
    }
    if (this.ErrorMessage) {
      return 'error';
    }
    if (this.UnavailableMessage || !this.SelectedForm || this.TotalStarted === 0) {
      return 'neutral';
    }
    return this.CompletionRate >= 0.7 ? 'success' : 'warning';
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
   * Loads published forms and fetches the selected form's funnel via `Forms.GetResponseSummary`.
   */
  public async loadContent(): Promise<void> {
    const generation = ++this.loadGeneration;
    this.ErrorMessage = null;
    this.UnavailableMessage = null;

    const provider = this.ProviderToUse;
    if (!provider || typeof provider.EntityByName !== 'function') {
      this.resetEmpty();
      return;
    }

    if (
      !canReadFormsEntity(provider, FORMS_ENTITY.Form) ||
      !canReadFormsEntity(provider, FORMS_ENTITY.FormVersion)
    ) {
      this.resetEmpty();
      return;
    }

    this.IsLoading = true;
    this.cdr.markForCheck();

    try {
      const { formsRes, versionsRes } = await this.fetchPublishedForms(provider);
      if (generation !== this.loadGeneration) {
        return;
      }

      if (!formsRes.Success || !versionsRes.Success) {
        this.ErrorMessage =
          formsRes.ErrorMessage || versionsRes.ErrorMessage || 'Failed to load published forms.';
        this.PublishedForms = [];
        this.SelectedForm = null;
        this.Steps = [];
        return;
      }

      const published = BuildPublishedFunnelForms(formsRes.Results, versionsRes.Results);
      this.PublishedForms = published;
      const selected = SelectFunnelForm(published, this.RequestedFormId);
      this.SelectedForm = selected;

      if (!selected) {
        this.Steps = [];
        this.TotalStarted = 0;
        this.CompletionRate = 0;
        this.HasLoadedOnce = true;
        return;
      }

      const outcome = await this.SummaryLoader(selected.formId);
      if (generation !== this.loadGeneration) {
        return;
      }

      if (!outcome.ok) {
        if (outcome.resultCode === 'FORBIDDEN') {
          this.UnavailableMessage = SUMMARY_UNAVAILABLE_TO_YOU;
          this.Steps = [];
          this.TotalStarted = 0;
          this.CompletionRate = 0;
          this.HasLoadedOnce = true;
          return;
        }
        this.ErrorMessage = outcome.error;
        this.Steps = [];
        this.TotalStarted = 0;
        this.CompletionRate = 0;
        return;
      }

      const report = toFormReport(selected, outcome.output);
      this.Steps = report.funnel;
      this.TotalStarted =
        report.summary.completeResponses +
        report.summary.partialResponses +
        report.summary.disqualifiedResponses;
      this.CompletionRate = report.summary.completionRate;
      this.HasLoadedOnce = true;
      this.emitDataChanged({
        formId: selected.formId,
        steps: this.Steps,
        totalStarted: this.TotalStarted,
        completionRate: this.CompletionRate,
      });
    } catch (err) {
      if (generation !== this.loadGeneration) {
        return;
      }
      this.ErrorMessage = failureMessage(err, 'Unable to load completion funnel');
      LogError(`FormsCompletionFunnelWidgetComponent failed to load funnel: ${this.ErrorMessage}`);
      this.Steps = [];
      this.TotalStarted = 0;
      this.CompletionRate = 0;
    } finally {
      if (generation === this.loadGeneration) {
        this.IsLoading = false;
        this.cdr.markForCheck();
      }
    }
  }

  private async fetchPublishedForms(provider: IMetadataProvider): Promise<{
    formsRes: RunViewResult<FunnelFormRow>;
    versionsRes: RunViewResult<FunnelFormVersionRow>;
  }> {
    const formsQuery: RunViewParams = {
      EntityName: FORMS_ENTITY.Form,
      ExtraFilter: 'IsTemplate = 0',
      Fields: ['ID', 'Name'],
      OrderBy: 'Name ASC',
      ResultType: 'simple',
    };
    const versionsQuery: RunViewParams = {
      EntityName: FORMS_ENTITY.FormVersion,
      ExtraFilter: "Status = 'Published'",
      Fields: ['ID', 'FormID', 'VersionNumber'],
      OrderBy: 'VersionNumber DESC',
      ResultType: 'simple',
    };

    const rv = RunView.FromMetadataProvider(provider);
    if (hasRunViews(provider)) {
      const [formsRes, versionsRes] = await rv.RunViews([formsQuery, versionsQuery], provider.CurrentUser);
      return {
        formsRes: formsRes as RunViewResult<FunnelFormRow>,
        versionsRes: versionsRes as RunViewResult<FunnelFormVersionRow>,
      };
    }

    const formsRes = await rv.RunView<FunnelFormRow>(formsQuery, provider.CurrentUser);
    const versionsRes = await rv.RunView<FunnelFormVersionRow>(versionsQuery, provider.CurrentUser);
    return { formsRes, versionsRes };
  }

  private resetEmpty(): void {
    this.PublishedForms = [];
    this.SelectedForm = null;
    this.Steps = [];
    this.TotalStarted = 0;
    this.CompletionRate = 0;
    this.HasLoadedOnce = true;
    this.IsLoading = false;
    this.cdr.markForCheck();
  }
}

/**
 * Tree-shaking retention helper so `@RegisterClass(BaseDashboardPart, 'FormsCompletionFunnelWidget')`
 * stays active in production ESBuild bundles.
 */
export function LoadFormsCompletionFunnelWidget(): void {
  void FormsCompletionFunnelWidgetComponent;
}
