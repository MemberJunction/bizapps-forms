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
  type IRunViewProvider,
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
  BuildWidgetDiscoveryFromCompiledClass,
  type CompiledWidgetComponentInstance,
  type WidgetDiscoveryMetadata,
} from '@memberjunction/ng-dashboard-viewer';
import { NavigationService } from '@memberjunction/ng-shared';
import {
  MJBadgeComponent,
  MJCardBodyDirective,
  MJCardComponent,
  MJCardFooterDirective,
  MJCardHeaderDirective,
  MJIconComponent,
  MJStatTileComponent,
} from '@memberjunction/ui-primitives-core/angular';
import type { PrimitiveTone } from '@memberjunction/ui-primitives-core/core';
import type {
  mjBizAppsFormsFormEntityType,
  mjBizAppsFormsFormResponseEntityType,
} from '@mj-biz-apps/forms-entities';
import { FORMS_ENTITY } from '../../shared/entity-names';
import { failureMessage } from '../../shared/failure-message';
import { FORMS_UI_PRIMITIVES, FORMS_UI_TOKENS } from '../../shared/forms-ui';

/** Registered `BaseDashboardPart` ClassFactory key for {@link FormsOverviewWidgetComponent}. */
export const FORMS_OVERVIEW_WIDGET_CLASS = 'FormsOverviewWidget';

/** Forms entity lifecycle status derived from CodeGen entity metadata. */
export type FormOverviewStatus = mjBizAppsFormsFormEntityType['Status'];

/** Form response completion status derived from CodeGen entity metadata. */
export type FormResponseOverviewStatus = mjBizAppsFormsFormResponseEntityType['Status'];

/** Projected row returned by `RunView` on `MJ_BizApps_Forms: Forms` (`ResultType: 'simple'`). */
export interface FormOverviewFormRow {
  ID: string;
  Name: string;
  Status: FormOverviewStatus;
}

/** Projected row returned by `RunView` on `MJ_BizApps_Forms: Form Responses` (`ResultType: 'simple'`). */
export interface FormOverviewResponseRow {
  ID: string;
  FormID: string;
  Status: FormResponseOverviewStatus;
}

/** Computed overview KPI summary rendered by {@link FormsOverviewWidgetComponent}. */
export interface FormsOverviewSummary {
  TotalFormsCount: number;
  PublishedCount: number;
  DraftCount: number;
  ClosedCount: number;
  TotalResponsesCount: number | null;
  StatusLabel: string;
  StatusTone: PrimitiveTone;
}

/**
 * Extended discovery metadata descriptor satisfying both MJ Core {@link WidgetDiscoveryMetadata}
 * and the Wave S6 pluggable widget catalog descriptor contract.
 */
export interface FormsWidgetDiscoveryMetadata extends WidgetDiscoveryMetadata {  // case-violation-ok-legacy-back-compat: Legacy exported type contract (>14d) — renaming breaks consumers
  readonly id: string;
  readonly title: string;
  readonly description: string;
  readonly category: 'Forms';
  readonly icon: string;
  readonly kind: 'compiled-angular';
  readonly classRegistrationKey: string;
  readonly supportedSurfaces: readonly WidgetSurface[];
  readonly defaultSpan: {
    readonly colSpan: number;
    readonly rowSpan: number;
  };
  readonly sourceApp: 'mj-bizapps-forms';
}

const OVERVIEW_SUPPORTED_SURFACES: readonly WidgetSurface[] = ['home', 'dashboard', 'desktop-widget'];

const OVERVIEW_SETTINGS_SCHEMA: WidgetSettingsSchema = {
  type: 'object',
  title: 'Forms Overview Settings',
  properties: {
    showClosedSummary: {
      type: 'boolean',
      title: 'Show closed forms count',
      description: 'Displays the closed forms count badge on the Drafts KPI tile.',
      default: true,
    },
  },
  additionalProperties: false,
};

const BASE_DISCOVERY_METADATA = BuildWidgetDiscoveryFromCompiledClass(FORMS_OVERVIEW_WIDGET_CLASS, {
  Name: 'FormsOverview',
  Title: 'Forms Overview',
  Description: 'Summary KPIs for published forms, draft forms, and completed form responses.',
  Icon: 'fa-solid fa-file-lines',
  SupportedSurfaces: OVERVIEW_SUPPORTED_SURFACES,
  DefaultSizeClass: 'md',
  DefaultColSpan: 6,
  DefaultRowSpan: 2,
  Properties: [],
  SettingsSchema: OVERVIEW_SETTINGS_SCHEMA,
});

const FORMS_OVERVIEW_DISCOVERY_METADATA: FormsWidgetDiscoveryMetadata = {
  ...BASE_DISCOVERY_METADATA,
  id: FORMS_OVERVIEW_WIDGET_CLASS,
  title: 'Forms Overview',
  description: 'Summary KPIs for published forms, draft forms, and completed form responses.',
  category: 'Forms',
  icon: 'fa-solid fa-file-lines',
  kind: 'compiled-angular',
  classRegistrationKey: FORMS_OVERVIEW_WIDGET_CLASS,
  supportedSurfaces: OVERVIEW_SUPPORTED_SURFACES,
  defaultSpan: {
    colSpan: 6,
    rowSpan: 2,
  },
  sourceApp: 'mj-bizapps-forms',
};

const EMPTY_SUMMARY: FormsOverviewSummary = {
  TotalFormsCount: 0,
  PublishedCount: 0,
  DraftCount: 0,
  ClosedCount: 0,
  TotalResponsesCount: 0,
  StatusLabel: 'No forms',
  StatusTone: 'neutral',
};

/**
 * Pure summary calculation from `RunView` (`ResultType: 'simple'`) form and response rows.
 * Only `Complete` responses are included in `TotalResponsesCount` so in-progress autosaves do not
 * inflate submission totals. When `totalCompleteRowCount` exceeds `responses.length` (e.g., server
 * `TotalRowCount` past `UserViewMaxRows`), the server total is preserved.
 */
export function ComputeFormsOverviewSummary(
  forms: readonly FormOverviewFormRow[],
  responses: readonly FormOverviewResponseRow[] | null,
  totalCompleteRowCount?: number | null,
): FormsOverviewSummary {
  let publishedCount = 0;
  let draftCount = 0;
  let closedCount = 0;

  for (const form of forms) {
    if (form.Status === 'Published') {
      publishedCount++;
    } else if (form.Status === 'Draft') {
      draftCount++;
    } else if (form.Status === 'Closed') {
      closedCount++;
    }
  }

  const totalResponsesCount = resolveCompleteResponseCount(responses, totalCompleteRowCount);
  const statusBadge = resolveOverviewStatusBadge(forms.length, publishedCount, draftCount);

  return {
    TotalFormsCount: forms.length,
    PublishedCount: publishedCount,
    DraftCount: draftCount,
    ClosedCount: closedCount,
    TotalResponsesCount: totalResponsesCount,
    StatusLabel: statusBadge.label,
    StatusTone: statusBadge.tone,
  };
}

function resolveCompleteResponseCount(
  responses: readonly FormOverviewResponseRow[] | null,
  totalCompleteRowCount?: number | null,
): number | null {
  if (responses === null) {
    return null;
  }
  const completeRows = responses.filter((r) => r.Status === 'Complete').length;
  if (
    typeof totalCompleteRowCount === 'number' &&
    Number.isInteger(totalCompleteRowCount) &&
    totalCompleteRowCount > responses.length
  ) {
    return totalCompleteRowCount;
  }
  return completeRows;
}

function resolveOverviewStatusBadge(
  totalForms: number,
  publishedCount: number,
  draftCount: number,
): { label: string; tone: PrimitiveTone } {
  if (totalForms === 0) {
    return { label: 'No forms', tone: 'neutral' };
  }
  if (publishedCount > 0) {
    return { label: `${publishedCount} live`, tone: 'success' };
  }
  if (draftCount > 0) {
    return { label: 'Drafts only', tone: 'info' };
  }
  return { label: 'All closed', tone: 'warning' };
}

const FORMS_OVERVIEW_WIDGET_CSS = /* css */ `
:host {
  display: block;
  height: 100%;
  min-width: 0;
  font-family: var(--mj-font-family);
}

.fow-card {
  height: 100%;
  box-sizing: border-box;
}

.fow-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--mjf-gap-sm);
  width: 100%;
}

.fow-title-group {
  display: flex;
  align-items: center;
  gap: var(--mjf-gap-sm);
  min-width: 0;
}

.fow-title-icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 32px;
  height: 32px;
  flex: none;
  border-radius: var(--mjf-radius-sm);
  background: color-mix(in srgb, var(--mj-brand-primary) 12%, var(--mj-bg-surface));
  color: var(--mj-brand-primary);
  font-size: var(--mjf-icon);
}

.fow-title-text {
  display: flex;
  flex-direction: column;
  gap: var(--mjf-gap-xs);
  min-width: 0;
}

.fow-title {
  margin: 0;
  font-size: var(--mjf-section);
  font-weight: 600;
  color: var(--mj-text-primary);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.fow-subtitle {
  margin: 0;
  font-size: var(--mjf-label);
  color: var(--mj-text-muted);
}

.fow-header-actions {
  display: flex;
  align-items: center;
  gap: var(--mjf-gap-xs);
  flex: none;
}

.fow-kpi-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: var(--mjf-gap-md);
  width: 100%;
}

.fow-card.is-compact .fow-kpi-grid {
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: var(--mjf-gap-sm);
}

.fow-tile {
  min-width: 0;
}

.fow-state {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--mjf-gap-sm);
  padding: var(--mjf-gap-md);
  border-radius: var(--mjf-radius-sm);
  background: var(--mj-bg-surface-sunken);
  color: var(--mj-text-secondary);
  font-size: var(--mjf-meta);
}

.fow-state--error {
  border: 1px solid var(--mj-status-error-border);
  background: var(--mj-status-error-bg);
  color: var(--mj-status-error-text);
}

.fow-state-lead {
  display: flex;
  align-items: center;
  gap: var(--mjf-gap-sm);
  min-width: 0;
}

.fow-footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--mjf-gap-sm);
  width: 100%;
}

.fow-footer-meta {
  font-size: var(--mjf-label);
  color: var(--mj-text-muted);
}

@media (max-width: 560px) {
  .fow-kpi-grid,
  .fow-card.is-compact .fow-kpi-grid {
    grid-template-columns: 1fr;
  }
}
`;

/**
 * Standalone compiled Angular dashboard widget rendering Forms Overview KPIs
 * (published form count, draft form count, and completed response total) across
 * `home`, `dashboard`, and `desktop-widget` surfaces.
 */
@RegisterClass(BaseDashboardPart, FORMS_OVERVIEW_WIDGET_CLASS)
@Component({
  standalone: true,
  selector: 'mj-forms-overview-widget',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    MJCardComponent,
    MJCardHeaderDirective,
    MJCardBodyDirective,
    MJCardFooterDirective,
    MJStatTileComponent,
    MJBadgeComponent,
    MJIconComponent,
  ],
  template: `
    <mj-card
      class="fow-card"
      [class.is-compact]="IsCompactSurface"
      Level="elevated"
      [Elevation]="IsCompactSurface ? 'none' : 'sm'"
      [Padding]="IsCompactSurface ? 'sm' : 'md'"
      Gap="md"
      Radius="surface"
      [attr.data-surface]="surface"
      [attr.data-size]="sizeClass"
      AriaLabel="Forms Overview"
    >
      <header mjCardHeader class="fow-header">
        <div class="fow-title-group">
          <span class="fow-title-icon" aria-hidden="true">
            <i class="fa-solid fa-file-lines"></i>
          </span>
          <div class="fow-title-text">
            <h3 class="fow-title">Forms Overview</h3>
            @if (!IsCompactSurface) {
              <p class="fow-subtitle">{{ Summary.TotalFormsCount }} total forms</p>
            }
          </div>
        </div>
        <div class="fow-header-actions">
          <mj-badge
            [Tone]="HeaderBadgeTone"
            Variant="subtle"
            Size="sm"
            Pill
          >
            {{ HeaderBadgeText }}
          </mj-badge>
          <button
            type="button"
            class="mjf-btn mjf-btn--quiet mjf-btn--sm mjf-btn--icon"
            [disabled]="IsLoading"
            aria-label="Refresh Forms overview"
            title="Refresh"
            (click)="OnRefresh()"
          >
            <i class="fa-solid fa-rotate-right" aria-hidden="true"></i>
          </button>
        </div>
      </header>

      <div mjCardBody>
        @if (IsLoading && !HasLoadedOnce) {
          <div class="fow-state" role="status">
            <span class="fow-state-lead">
              <mj-icon Name="activity" Size="sm" Tone="info" [Decorative]="true" />
              <span>Loading forms overview...</span>
            </span>
          </div>
        } @else if (ErrorMessage) {
          <div class="fow-state fow-state--error" role="alert">
            <span class="fow-state-lead">
              <mj-icon Name="alert-triangle" Size="sm" Tone="error" [Decorative]="true" />
              <span>{{ ErrorMessage }}</span>
            </span>
            <button type="button" class="mjf-btn mjf-btn--ghost mjf-btn--sm" (click)="OnRefresh()">
              Retry
            </button>
          </div>
        } @else if (Summary.TotalFormsCount === 0) {
          <div class="fow-state">
            <span class="fow-state-lead">
              <mj-icon Name="info" Size="sm" Tone="neutral" [Decorative]="true" />
              <span>No forms created yet. Open Forms to create or generate a form.</span>
            </span>
            <button type="button" class="mjf-btn mjf-btn--ghost mjf-btn--sm" (click)="OnOpenFormsApp()">
              Open Forms
            </button>
          </div>
        } @else {
          <div class="fow-kpi-grid" aria-label="Forms overview KPI metrics">
            <mj-stat-tile
              class="fow-tile"
              Label="Published"
              [Value]="Summary.PublishedCount"
              IconName="check"
              [IconTone]="Summary.PublishedCount > 0 ? 'success' : 'neutral'"
              [Tone]="Summary.PublishedCount > 0 ? 'success' : 'neutral'"
              Size="sm"
              Level="sunken"
              Elevation="none"
              [BadgeText]="Summary.TotalFormsCount + ' total'"
              BadgeTone="neutral"
              BadgeVariant="subtle"
            />
            <mj-stat-tile
              class="fow-tile"
              Label="Drafts"
              [Value]="Summary.DraftCount"
              IconName="info"
              IconTone="info"
              Tone="neutral"
              Size="sm"
              Level="sunken"
              Elevation="none"
              [BadgeText]="DraftTileBadgeText"
              BadgeTone="neutral"
              BadgeVariant="subtle"
            />
            <mj-stat-tile
              class="fow-tile"
              Label="Responses"
              [Value]="ResponseDisplayValue"
              IconName="chart-line"
              IconTone="info"
              Tone="neutral"
              Size="sm"
              Level="sunken"
              Elevation="none"
              [BadgeText]="Summary.TotalResponsesCount === null ? 'Unavailable' : 'Complete'"
              [BadgeTone]="Summary.TotalResponsesCount === null ? 'warning' : 'info'"
              BadgeVariant="subtle"
            />
          </div>
        }
      </div>

      @if (!IsCompactSurface && Summary.TotalFormsCount > 0 && !ErrorMessage) {
        <footer mjCardFooter class="fow-footer">
          <span class="fow-footer-meta">Excludes reusable templates</span>
          <button type="button" class="mjf-btn mjf-btn--quiet mjf-btn--sm" (click)="OnOpenFormsApp()">
            Open Forms
            <i class="fa-solid fa-arrow-up-right-from-square" aria-hidden="true"></i>
          </button>
        </footer>
      }
    </mj-card>
  `,
  styles: [FORMS_UI_TOKENS, FORMS_UI_PRIMITIVES, FORMS_OVERVIEW_WIDGET_CSS],
})
export class FormsOverviewWidgetComponent
  extends BaseDashboardPart
  implements WidgetHostProps, CompiledWidgetComponentInstance
{
  public static readonly WidgetDiscoveryMetadata: FormsWidgetDiscoveryMetadata =
    FORMS_OVERVIEW_DISCOVERY_METADATA;

  @Input() public componentRole: 'widget' = 'widget';  // case-violation-ok-legacy-back-compat: Legacy public API (>14d) — preserved for backwards compatibility
  @Input() public surface: WidgetSurface = 'dashboard';  // case-violation-ok-legacy-back-compat: Legacy public API (>14d) — preserved for backwards compatibility
  @Input() public placementId = '';  // case-violation-ok-legacy-back-compat: Legacy public API (>14d) — preserved for backwards compatibility
  @Input() public sizeClass: WidgetSizeClass = 'md';  // case-violation-ok-legacy-back-compat: Legacy public API (>14d) — preserved for backwards compatibility
  @Input() public hostContext: WidgetHostContext = {};  // case-violation-ok-legacy-back-compat: Legacy public API (>14d) — preserved for backwards compatibility
  @Input() public userSettings: Readonly<JsonObject> = {};  // case-violation-ok-legacy-back-compat: Legacy public API (>14d) — preserved for backwards compatibility
  @Input() public settingsSchema?: WidgetSettingsSchema = OVERVIEW_SETTINGS_SCHEMA;  // case-violation-ok-legacy-back-compat: Legacy public API (>14d) — preserved for backwards compatibility
  @Input() public onOpenRecord: (request: WidgetOpenRecordRequest) => void | Promise<void> = () => undefined;  // case-violation-ok-legacy-back-compat: Legacy public API (>14d) — preserved for backwards compatibility
  @Input() public onInvokeAction: (  // case-violation-ok-legacy-back-compat: Legacy public API (>14d) — preserved for backwards compatibility
    request: WidgetInvokeActionRequest,
  ) => Promise<WidgetInvokeActionResult> = async () => ({
    success: false,
    message: 'No action host handler attached.',
  });
  @Input() public onNotify: (request: WidgetNotifyRequest) => void = () => undefined;  // case-violation-ok-legacy-back-compat: Legacy public API (>14d) — preserved for backwards compatibility
  @Input() public onSaveUserSettings: (settings: JsonObject) => Promise<void> | void = () => undefined;  // case-violation-ok-legacy-back-compat: Legacy public API (>14d) — preserved for backwards compatibility

  @Input() public UserStateScope: string | null = null;
  @Output() public UserSettingsChanged = new EventEmitter<JsonObject>();

  private _widgetHostProps: WidgetHostProps | null = null;
  private hasInitialized = false;
  private loadGeneration = 0;
  private readonly navigationService = inject(NavigationService, { optional: true });

  public Summary: FormsOverviewSummary = EMPTY_SUMMARY;
  public HasLoadedOnce = false;

  /**
   * Unified P13 host contract bound by `ComponentPartComponent`. Mirrors host surface,
   * placement, settings, and intent callbacks onto the component inputs.
   */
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

  /** True when mounted in a compact shell surface (`desktop-widget`, `tray`, `companion`, or `sm`). */
  public get IsCompactSurface(): boolean {
    return (
      this.surface === 'desktop-widget' ||
      this.surface === 'tray' ||
      this.surface === 'companion' ||
      this.sizeClass === 'sm' ||
      this.hostContext?.isCompact === true
    );
  }

  /** Whether the Drafts tile displays the closed-forms badge based on placement settings. */
  public get ShowClosedSummary(): boolean {
    const setting = this.WidgetHostProps?.userSettings?.['showClosedSummary'] ?? this.userSettings['showClosedSummary'];
    return typeof setting === 'boolean' ? setting : true;
  }

  public get DraftTileBadgeText(): string | null {
    if (!this.ShowClosedSummary) {
      return null;
    }
    return this.Summary.ClosedCount > 0 ? `${this.Summary.ClosedCount} closed` : 'Active';
  }

  public get ResponseDisplayValue(): number | string {
    return this.Summary.TotalResponsesCount === null ? '—' : this.Summary.TotalResponsesCount;
  }

  public get HeaderBadgeText(): string {
    if (this.IsLoading && !this.HasLoadedOnce) {
      return 'Loading';
    }
    if (this.ErrorMessage) {
      return 'Error';
    }
    return this.Summary.StatusLabel;
  }

  public get HeaderBadgeTone(): PrimitiveTone {
    if (this.IsLoading && !this.HasLoadedOnce) {
      return 'info';
    }
    if (this.ErrorMessage) {
      return 'error';
    }
    return this.Summary.StatusTone;
  }

  protected override initialize(): void {
    this.hasInitialized = true;
    // Defer async RunView kick-off out of synchronous ngOnInit to avoid NG0100.
    queueMicrotask(() => {
      if (this.loadGeneration === 0) {
        void this.loadContent();
      }
    });
  }

  public OnRefresh(): void {
    void this.loadContent();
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
   * Loads non-template Forms and Complete Form Responses via `RunView` (`ResultType: 'simple'`),
   * computing published, draft, closed, and response counts.
   */
  public async loadContent(): Promise<void> {  // case-violation-ok-legacy-back-compat: Legacy public API (>14d) — preserved for backwards compatibility
    const generation = ++this.loadGeneration;
    this.ErrorMessage = null;

    const provider = this.ProviderToUse;
    if (!provider || typeof provider.EntityByName !== 'function') {
      this.resetSummary();
      return;
    }

    if (!this.canReadEntity(provider, FORMS_ENTITY.Form)) {
      this.resetSummary();
      return;
    }

    this.IsLoading = true;
    this.cdr.markForCheck();

    try {
      const canReadResponses = this.canReadEntity(provider, FORMS_ENTITY.FormResponse);
      const { formsRes, responsesRes } = await this.fetchOverviewRows(provider, canReadResponses);
      if (generation !== this.loadGeneration) {
        return;
      }

      if (!formsRes.Success) {
        this.ErrorMessage = formsRes.ErrorMessage || 'Failed to load forms overview.';
        this.Summary = EMPTY_SUMMARY;
        return;
      }

      const forms = formsRes.Results;
      const responses = this.extractResponses(responsesRes);
      const totalCompleteRowCount = responsesRes?.Success ? responsesRes.TotalRowCount : null;
      this.Summary = ComputeFormsOverviewSummary(forms, responses, totalCompleteRowCount);
      this.HasLoadedOnce = true;
      this.emitDataChanged(this.Summary);
    } catch (err) {
      if (generation !== this.loadGeneration) {
        return;
      }
      this.ErrorMessage = failureMessage(err, 'Unable to load forms overview');
      LogError(`FormsOverviewWidgetComponent failed to load overview: ${this.ErrorMessage}`);
      this.Summary = EMPTY_SUMMARY;
    } finally {
      if (generation === this.loadGeneration) {
        this.IsLoading = false;
        this.cdr.markForCheck();
      }
    }
  }

  private canReadEntity(provider: IMetadataProvider, entityName: string): boolean {
    const entity = provider.EntityByName(entityName);
    if (!entity) {
      return false;
    }
    if (provider.CurrentUser && typeof entity.GetUserPermisions === 'function') {
      return entity.GetUserPermisions(provider.CurrentUser)?.CanRead !== false;
    }
    return true;
  }

  private async fetchOverviewRows(
    provider: IMetadataProvider,
    includeResponses: boolean,
  ): Promise<{
    formsRes: RunViewResult<FormOverviewFormRow>;
    responsesRes: RunViewResult<FormOverviewResponseRow> | null;
  }> {
    const formsQuery: RunViewParams = {
      EntityName: FORMS_ENTITY.Form,
      ExtraFilter: 'IsTemplate = 0',
      Fields: ['ID', 'Name', 'Status'],
      OrderBy: 'Name ASC',
      ResultType: 'simple',
    };
    const responsesQuery: RunViewParams = {
      EntityName: FORMS_ENTITY.FormResponse,
      ExtraFilter: "Status = 'Complete'",
      Fields: ['ID', 'FormID', 'Status'],
      ResultType: 'simple',
    };

    const rv = RunView.FromMetadataProvider(provider);
    if (includeResponses && hasRunViews(provider)) {
      const [formsRes, responsesRes] = await rv.RunViews([formsQuery, responsesQuery], provider.CurrentUser);
      return {
        formsRes: formsRes as RunViewResult<FormOverviewFormRow>,
        responsesRes: responsesRes as RunViewResult<FormOverviewResponseRow>,
      };
    }

    const formsRes = await rv.RunView<FormOverviewFormRow>(formsQuery, provider.CurrentUser);
    if (!includeResponses) {
      return { formsRes, responsesRes: null };
    }
    const responsesRes = await rv.RunView<FormOverviewResponseRow>(responsesQuery, provider.CurrentUser);
    return { formsRes, responsesRes };
  }

  private extractResponses(
    responsesRes: RunViewResult<FormOverviewResponseRow> | null,
  ): readonly FormOverviewResponseRow[] | null {
    if (!responsesRes) {
      return null;
    }
    if (!responsesRes.Success) {
      LogError(
        `FormsOverviewWidgetComponent failed to count responses: ${responsesRes.ErrorMessage || 'unknown error'}`,
      );
      return null;
    }
    return responsesRes.Results;
  }

  private resetSummary(): void {
    this.Summary = EMPTY_SUMMARY;
    this.HasLoadedOnce = true;
    this.IsLoading = false;
    this.cdr.markForCheck();
  }
}

function hasRunViews(provider: IMetadataProvider): provider is IMetadataProvider & Pick<IRunViewProvider, 'RunViews'> {
  return 'RunViews' in provider && typeof provider.RunViews === 'function';
}

/**
 * Tree-shaking retention helper so `@RegisterClass(BaseDashboardPart, 'FormsOverviewWidget')`
 * stays active in production ESBuild bundles.
 */
export function LoadFormsOverviewWidget(): void {
  void FormsOverviewWidgetComponent;
}
