// @vitest-environment jsdom
import '@angular/compiler';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ChangeDetectorRef, Injector, runInInjectionContext } from '@angular/core';
import {
  CompositeKey,
  EntityInfo,
  EntityUserPermissionInfo,
  ProviderBase,
  ProviderType,
  RunQueryParams,
  RunQueryResult,
  RunViewParams,
  RunViewResult,
  TransactionGroupBase,
  UserInfo,
  type DatasetItemFilterType,
  type DatasetResultType,
  type DatasetStatusResultType,
  type EntityMergeOptions,
  type EntityRecordNameInput,
  type EntityRecordNameResult,
  type GetRecordDependenciesOptions,
  type ILocalStorageProvider,
  type IMetadataProvider,
  type PotentialDuplicateRequest,
  type PotentialDuplicateResponse,
  type QueryExecutionSpec,
  type RecordDependency,
  type RecordMergeRequest,
  type RecordMergeResult,
} from '@memberjunction/core';
import { MJGlobal } from '@memberjunction/global';
import type { WidgetHostProps } from '@memberjunction/interactive-component-types';
import {
  BaseDashboardPart,
  DiscoverCompiledWidgets,
  type DashboardNavRequest,
  type DashboardPanel,
  type PartDataChangeEvent,
} from '@memberjunction/ng-dashboard-viewer';
import { NavigationService } from '@memberjunction/ng-shared';
import {
  ComputeBadgeProps,
  ComputeCardProps,
  ComputeStatTileProps,
} from '@memberjunction/ui-primitives-core/core';
import { describe, expect, it, vi } from 'vitest';
import { LoadBizAppsFormsClient, FormsOverviewWidgetComponent as PublicApiWidget } from '../../../public-api';
import { FORMS_ENTITY } from '../../shared/entity-names';
import {
  ComputeFormsOverviewSummary,
  FORMS_OVERVIEW_WIDGET_CLASS,
  FormsOverviewWidgetComponent,
  LoadFormsOverviewWidget,
  type FormOverviewFormRow,
  type FormOverviewResponseRow,
} from './forms-overview-widget.component';

const here = dirname(fileURLToPath(import.meta.url));
const widgetSource = readFileSync(resolve(here, 'forms-overview-widget.component.ts'), 'utf8');

class FakeChangeDetectorRef extends ChangeDetectorRef {
  public markForCheck = vi.fn();
  public detectChanges = vi.fn();
  public detach = vi.fn();
  public checkNoChanges = vi.fn();
  public reattach = vi.fn();
}

function makeFakeUser(): UserInfo {
  return new UserInfo(undefined, { ID: 'user-1', Name: 'Forms Ops', Email: 'ops@example.com' });
}

function makeEntityInfo(name: string, canRead = true): EntityInfo {
  const info = new EntityInfo({ Name: name, ID: `ent-${name}` });
  const permission = new EntityUserPermissionInfo();
  permission.Entity = info;
  permission.User = makeFakeUser();
  permission.CanCreate = false;
  permission.CanRead = canRead;
  permission.CanUpdate = false;
  permission.CanDelete = false;
  vi.spyOn(info, 'GetUserPermisions').mockReturnValue(permission);
  return info;
}

function makeRunViewResult<T>(
  results: T[],
  overrides: Partial<RunViewResult<T>> = {},
): RunViewResult<T> {
  return {
    Success: true,
    Results: results,
    RowCount: results.length,
    TotalRowCount: results.length,
    ExecutionTime: 1,
    ErrorMessage: '',
    ...overrides,
  };
}

class StubWidgetProvider extends ProviderBase {
  public readonly CapturedParams: RunViewParams[] = [];
  public readonly RunViewCalls = vi.fn();
  public readonly RunViewsCalls = vi.fn();

  private readonly fakeUser = makeFakeUser();
  private readonly entityMap = new Map<string, EntityInfo>();
  private readonly formsResult: RunViewResult<FormOverviewFormRow>;
  private readonly responsesResult: RunViewResult<FormOverviewResponseRow>;

  constructor(options: {
    formsResult?: RunViewResult<FormOverviewFormRow>;
    responsesResult?: RunViewResult<FormOverviewResponseRow>;
    canReadForms?: boolean;
    canReadResponses?: boolean;
    hasFormsEntity?: boolean;
    hasResponsesEntity?: boolean;
  }) {
    super();
    this.formsResult = options.formsResult ?? makeRunViewResult<FormOverviewFormRow>([]);
    this.responsesResult = options.responsesResult ?? makeRunViewResult<FormOverviewResponseRow>([]);
    if (options.hasFormsEntity !== false) {
      this.entityMap.set(
        FORMS_ENTITY.Form.toLowerCase(),
        makeEntityInfo(FORMS_ENTITY.Form, options.canReadForms !== false),
      );
    }
    if (options.hasResponsesEntity !== false) {
      this.entityMap.set(
        FORMS_ENTITY.FormResponse.toLowerCase(),
        makeEntityInfo(FORMS_ENTITY.FormResponse, options.canReadResponses !== false),
      );
    }
  }

  public override get CurrentUser(): UserInfo {
    return this.fakeUser;
  }

  public override EntityByName(entityName: string): EntityInfo | undefined {
    return this.entityMap.get(entityName.trim().toLowerCase());
  }

  public override async RunView<T>(
    params: RunViewParams,
    _contextUser?: UserInfo,
  ): Promise<RunViewResult<T>> {
    this.CapturedParams.push(params);
    this.RunViewCalls(params);
    return this.dispatchResult(params) as RunViewResult<T>;
  }

  public override async RunViews<T>(
    params: RunViewParams[],
    _contextUser?: UserInfo,
  ): Promise<RunViewResult<T>[]> {
    this.CapturedParams.push(...params);
    this.RunViewsCalls(params);
    return params.map((p) => this.dispatchResult(p) as RunViewResult<T>);
  }

  private dispatchResult(param: RunViewParams): RunViewResult<FormOverviewFormRow | FormOverviewResponseRow> {
    if (param.EntityName === FORMS_ENTITY.Form) {
      return this.formsResult;
    }
    return this.responsesResult;
  }

  protected get AllowRefresh(): boolean {
    return false;
  }
  public get ProviderType(): ProviderType {
    return ProviderType.Network;
  }
  public get DatabaseConnection(): never {
    throw new Error('No direct database connection in unit tests.');
  }
  protected async InternalGetEntityRecordName(): Promise<string> {
    return '';
  }
  protected async InternalGetEntityRecordNames(_info: EntityRecordNameInput[]): Promise<EntityRecordNameResult[]> {
    return [];
  }
  public async GetRecordFavoriteStatus(): Promise<boolean> {
    return false;
  }
  public async SetRecordFavoriteStatus(): Promise<void> {}
  protected async InternalRunView<T>(params: RunViewParams): Promise<RunViewResult<T>> {
    return this.RunView<T>(params);
  }
  protected async InternalRunViews<T>(params: RunViewParams[]): Promise<RunViewResult<T>[]> {
    return this.RunViews<T>(params);
  }
  protected async InternalRunQuery(_params: RunQueryParams): Promise<RunQueryResult> {
    return {
      Success: true,
      Results: [],
      QueryID: '',
      QueryName: '',
      RowCount: 0,
      TotalRowCount: 0,
      ExecutionTime: 0,
      ErrorMessage: '',
      AppliedParameters: {},
    };
  }
  protected async InternalRunQueries(params: RunQueryParams[]): Promise<RunQueryResult[]> {
    return Promise.all(params.map((p) => this.InternalRunQuery(p)));
  }
  protected async searchEntitiesSemanticPass(): Promise<never[]> {
    return [];
  }
  protected async InternalExecuteQueryFromSpec(_spec: QueryExecutionSpec): Promise<RunQueryResult> {
    return this.InternalRunQuery({});
  }
  protected async GetCurrentUser(): Promise<UserInfo> {
    return this.fakeUser;
  }
  public async GetRecordDependencies(
    _entityName: string,
    _compositeKey: CompositeKey,
    _contextUser?: UserInfo | GetRecordDependenciesOptions,
  ): Promise<RecordDependency[]> {
    return [];
  }
  public async GetRecordDuplicates(_params: PotentialDuplicateRequest): Promise<PotentialDuplicateResponse> {
    return { Status: 'Success', PotentialDuplicateResult: [] };
  }
  public async MergeRecords(
    request: RecordMergeRequest,
    _contextUser?: UserInfo,
    _options?: EntityMergeOptions,
  ): Promise<RecordMergeResult> {
    return {
      Success: true,
      OverallStatus: 'Success',
      RecordStatus: [],
      RecordMergeLogID: '',
      Request: request,
    };
  }
  public async GetDatasetByName(
    datasetName: string,
    _itemFilters?: DatasetItemFilterType[],
  ): Promise<DatasetResultType> {
    return {
      Success: true,
      Status: 'Success',
      Results: [],
      DatasetID: '',
      DatasetName: datasetName,
      LatestUpdateDate: new Date(),
    };
  }
  public async GetDatasetStatusByName(
    datasetName: string,
    _itemFilters?: DatasetItemFilterType[],
  ): Promise<DatasetStatusResultType> {
    return {
      Success: true,
      Status: 'Success',
      EntityUpdateDates: [],
      DatasetID: '',
      DatasetName: datasetName,
      LatestUpdateDate: new Date(),
    };
  }
  public get InstanceConnectionString(): string {
    return '';
  }
  public async CreateTransactionGroup(): Promise<TransactionGroupBase> {
    throw new Error('Transactions not supported in unit stub.');
  }
  get LocalStorageProvider(): ILocalStorageProvider {
    throw new Error('LocalStorageProvider not supported in unit stub.');
  }
  protected get Metadata(): IMetadataProvider {
    return this;
  }
}

function makeWidget(navigationService?: Pick<NavigationService, 'SwitchToApp'>): {
  widget: FormsOverviewWidgetComponent;
  cdr: FakeChangeDetectorRef;
} {
  const cdr = new FakeChangeDetectorRef();
  const injector = Injector.create({
    providers: [
      { provide: ChangeDetectorRef, useValue: cdr },
      ...(navigationService ? [{ provide: NavigationService, useValue: navigationService }] : []),
    ],
  });
  const widget = runInInjectionContext(injector, () => new FormsOverviewWidgetComponent(cdr));
  return { widget, cdr };
}

function makeHostProps(overrides: Partial<WidgetHostProps> = {}): WidgetHostProps {
  return {
    componentRole: 'widget',
    surface: 'dashboard',
    placementId: 'forms-overview-1',
    sizeClass: 'md',
    hostContext: {},
    userSettings: {},
    onOpenRecord: vi.fn(),
    onInvokeAction: vi.fn(async () => ({ success: true })),
    onNotify: vi.fn(),
    onSaveUserSettings: vi.fn(),
    ...overrides,
  };
}

describe('FormsOverviewWidgetComponent', () => {
  it('registers under BaseDashboardPart in MJGlobal.ClassFactory and exports from public-api', () => {
    LoadFormsOverviewWidget();
    LoadBizAppsFormsClient();

    expect(PublicApiWidget).toBe(FormsOverviewWidgetComponent);

    const registration = MJGlobal.Instance.ClassFactory.GetRegistration(
      BaseDashboardPart,
      FORMS_OVERVIEW_WIDGET_CLASS,
    );
    expect(registration).toBeDefined();
    expect(registration?.SubClass).toBe(FormsOverviewWidgetComponent);

    const compiled = DiscoverCompiledWidgets(BaseDashboardPart);
    const hit = compiled.find((w) => w.CompiledWidgetClassName === 'FormsOverviewWidget');
    expect(hit).toBeDefined();
    expect(hit?.Icon).toBe('fa-solid fa-file-lines');
    expect(hit?.Kind).toBe('compiled-angular');
    expect(hit?.SupportedSurfaces).toEqual(['home', 'dashboard', 'desktop-widget']);
  });

  it('exposes complete Wave S6 WidgetDiscoveryMetadata and supports home, dashboard, desktop-widget surfaces', async () => {
    const meta = FormsOverviewWidgetComponent.WidgetDiscoveryMetadata;

    expect(meta.id).toBe('FormsOverviewWidget');
    expect(meta.WidgetId).toBe('FormsOverviewWidget');
    expect(meta.title).toBe('Forms Overview');
    expect(meta.Title).toBe('Forms Overview');
    expect(meta.description.length).toBeGreaterThan(10);
    expect(meta.category).toBe('Forms');
    expect(meta.icon).toBe('fa-solid fa-file-lines');
    expect(meta.Icon).toBe('fa-solid fa-file-lines');
    expect(meta.kind).toBe('compiled-angular');
    expect(meta.Kind).toBe('compiled-angular');
    expect(meta.classRegistrationKey).toBe('FormsOverviewWidget');
    expect(meta.CompiledWidgetClassName).toBe('FormsOverviewWidget');
    expect(meta.supportedSurfaces).toEqual(['home', 'dashboard', 'desktop-widget']);
    expect(meta.SupportedSurfaces).toEqual(['home', 'dashboard', 'desktop-widget']);
    expect(meta.defaultSpan).toEqual({ colSpan: 6, rowSpan: 2 });
    expect(meta.DefaultColSpan).toBe(6);
    expect(meta.DefaultRowSpan).toBe(2);
    expect(meta.sourceApp).toBe('mj-bizapps-forms');

    // Verify FA6 Free Solid prefix (never FA Pro prefixes like fa-light/fa-duotone/fa-thin)
    expect(meta.icon).toMatch(/^fa-solid fa-/);

    const compiledWidgets = DiscoverCompiledWidgets(BaseDashboardPart);
    const homeWidgets = compiledWidgets.filter((w) => w.SupportedSurfaces.includes('home'));
    const dashboardWidgets = compiledWidgets.filter((w) => w.SupportedSurfaces.includes('dashboard'));
    const desktopWidgets = compiledWidgets.filter((w) => w.SupportedSurfaces.includes('desktop-widget'));
    const trayWidgets = compiledWidgets.filter((w) => w.SupportedSurfaces.includes('tray'));

    expect(homeWidgets.some((w) => w.CompiledWidgetClassName === 'FormsOverviewWidget')).toBe(true);
    expect(dashboardWidgets.some((w) => w.CompiledWidgetClassName === 'FormsOverviewWidget')).toBe(true);
    expect(desktopWidgets.some((w) => w.CompiledWidgetClassName === 'FormsOverviewWidget')).toBe(true);
    expect(trayWidgets.some((w) => w.CompiledWidgetClassName === 'FormsOverviewWidget')).toBe(false);
  });

  it('computes published, draft, closed, and complete response totals accurately', () => {
    const forms: FormOverviewFormRow[] = [
      { ID: 'f1', Name: 'Customer Intake', Status: 'Published' },
      { ID: 'f2', Name: 'Event RSVP', Status: 'Published' },
      { ID: 'f3', Name: 'Q4 Feedback', Status: 'Draft' },
      { ID: 'f4', Name: 'Legacy Survey', Status: 'Closed' },
    ];
    const responses: FormOverviewResponseRow[] = [
      { ID: 'r1', FormID: 'f1', Status: 'Complete' },
      { ID: 'r2', FormID: 'f1', Status: 'Complete' },
      { ID: 'r3', FormID: 'f2', Status: 'Partial' },
      { ID: 'r4', FormID: 'f2', Status: 'Disqualified' },
      { ID: 'r5', FormID: 'f2', Status: 'Complete' },
    ];

    const summary = ComputeFormsOverviewSummary(forms, responses);
    expect(summary.TotalFormsCount).toBe(4);
    expect(summary.PublishedCount).toBe(2);
    expect(summary.DraftCount).toBe(1);
    expect(summary.ClosedCount).toBe(1);
    expect(summary.TotalResponsesCount).toBe(3);
    expect(summary.StatusLabel).toBe('2 live');
    expect(summary.StatusTone).toBe('success');

    // Preserves TotalRowCount when server truncates Results past UserViewMaxRows
    const truncated = ComputeFormsOverviewSummary(forms, responses, 1420);
    expect(truncated.TotalResponsesCount).toBe(1420);

    // Boundary states: drafts only, all closed, empty, unavailable responses
    expect(ComputeFormsOverviewSummary([{ ID: 'd1', Name: 'Draft', Status: 'Draft' }], [])).toMatchObject({
      PublishedCount: 0,
      DraftCount: 1,
      StatusLabel: 'Drafts only',
      StatusTone: 'info',
    });
    expect(ComputeFormsOverviewSummary([{ ID: 'c1', Name: 'Old', Status: 'Closed' }], [])).toMatchObject({
      ClosedCount: 1,
      StatusLabel: 'All closed',
      StatusTone: 'warning',
    });
    expect(ComputeFormsOverviewSummary([], null)).toMatchObject({
      TotalFormsCount: 0,
      TotalResponsesCount: null,
      StatusLabel: 'No forms',
      StatusTone: 'neutral',
    });
  });

  it('loads forms and complete responses via RunView ResultType simple and updates summary', async () => {
    const provider = new StubWidgetProvider({
      formsResult: makeRunViewResult<FormOverviewFormRow>([
        { ID: 'f1', Name: 'Intake', Status: 'Published' },
        { ID: 'f2', Name: 'Survey', Status: 'Draft' },
        { ID: 'f3', Name: 'Onboarding', Status: 'Published' },
      ]),
      responsesResult: makeRunViewResult<FormOverviewResponseRow>([
        { ID: 'r1', FormID: 'f1', Status: 'Complete' },
        { ID: 'r2', FormID: 'f1', Status: 'Complete' },
        { ID: 'r3', FormID: 'f3', Status: 'Complete' },
        { ID: 'r4', FormID: 'f3', Status: 'Complete' },
      ]),
    });

    const panel: DashboardPanel = {
      id: 'panel-1',
      title: 'Forms Overview',
      partTypeId: 'part-type-1',
      config: { type: 'Component', compiledWidgetClassName: 'FormsOverviewWidget' },
    };
    const { widget } = makeWidget();
    widget.Panel = panel;
    widget.Provider = provider;

    const dataEvents: PartDataChangeEvent[] = [];
    widget.DataChanged.subscribe((evt) => dataEvents.push(evt));

    await widget.loadContent();

    expect(provider.RunViewsCalls).toHaveBeenCalledTimes(1);
    expect(provider.CapturedParams).toHaveLength(2);
    expect(provider.CapturedParams[0]).toMatchObject({
      EntityName: FORMS_ENTITY.Form,
      ExtraFilter: 'IsTemplate = 0',
      Fields: ['ID', 'Name', 'Status'],
      ResultType: 'simple',
    });
    expect(provider.CapturedParams[1]).toMatchObject({
      EntityName: FORMS_ENTITY.FormResponse,
      ExtraFilter: "Status = 'Complete' AND Origin = 'Human'",
      Fields: ['ID', 'FormID', 'Status'],
      ResultType: 'simple',
    });

    expect(widget.ErrorMessage).toBeNull();
    expect(widget.IsLoading).toBe(false);
    expect(widget.HasLoadedOnce).toBe(true);
    expect(widget.Summary).toEqual({
      TotalFormsCount: 3,
      PublishedCount: 2,
      DraftCount: 1,
      ClosedCount: 0,
      TotalResponsesCount: 4,
      StatusLabel: '2 live',
      StatusTone: 'success',
    });
    expect(widget.ResponseDisplayValue).toBe(4);
    expect(widget.HeaderBadgeText).toBe('2 live');
    expect(widget.HeaderBadgeTone).toBe('success');
    expect(dataEvents).toHaveLength(1);
    expect(dataEvents[0].Data).toEqual(widget.Summary);
  });

  it('handles RunView failure, partial response failure, empty results, and permission constraints cleanly', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined);

    // 1. Forms query failure sets ErrorMessage and resets Summary
    const failedForms = new StubWidgetProvider({
      formsResult: makeRunViewResult<FormOverviewFormRow>([], {
        Success: false,
        ErrorMessage: 'Database timeout',
      }),
    });
    const { widget } = makeWidget();
    widget.Provider = failedForms;
    await widget.loadContent();

    expect(widget.ErrorMessage).toBe('Database timeout');
    expect(widget.HeaderBadgeText).toBe('Error');
    expect(widget.HeaderBadgeTone).toBe('error');
    expect(widget.Summary.TotalFormsCount).toBe(0);

    // 2. Partial response failure keeps form counts and displays unavailable response count ('—')
    const partialFail = new StubWidgetProvider({
      formsResult: makeRunViewResult<FormOverviewFormRow>([
        { ID: 'f1', Name: 'Live Form', Status: 'Published' },
      ]),
      responsesResult: makeRunViewResult<FormOverviewResponseRow>([], {
        Success: false,
        ErrorMessage: 'Responses denied',
      }),
    });
    widget.Provider = partialFail;
    await widget.loadContent();

    expect(widget.ErrorMessage).toBeNull();
    expect(widget.Summary.PublishedCount).toBe(1);
    expect(widget.Summary.TotalResponsesCount).toBeNull();
    expect(widget.ResponseDisplayValue).toBe('—');

    // 3. Permission denial on Forms entity avoids calling RunView
    const denied = new StubWidgetProvider({ canReadForms: false });
    widget.Provider = denied;
    await widget.loadContent();
    expect(denied.RunViewsCalls).not.toHaveBeenCalled();
    expect(widget.Summary.TotalFormsCount).toBe(0);

    consoleError.mockRestore();
  });

  it('implements WidgetHostProps, adapts to desktop-widget compact mode, and routes navigation intents', async () => {
    const switchToApp = vi.fn<NavigationService['SwitchToApp']>();
    const { widget } = makeWidget({ SwitchToApp: switchToApp });

    const hostProps = makeHostProps({
      surface: 'desktop-widget',
      sizeClass: 'sm',
      userSettings: { showClosedSummary: false },
    });
    widget.WidgetHostProps = hostProps;

    expect(widget.componentRole).toBe('widget');
    expect(widget.surface).toBe('desktop-widget');
    expect(widget.placementId).toBe('forms-overview-1');
    expect(widget.IsCompactSurface).toBe(true);
    expect(widget.ShowClosedSummary).toBe(false);
    expect(widget.DraftTileBadgeText).toBeNull();

    // Fallback navigation via NavigationService when no Panel listener is attached
    widget.OnOpenFormsApp();
    expect(switchToApp).toHaveBeenCalledWith('Forms');

    // When Panel + NavigationRequested observer exist, emits RequestOpenNavItem instead
    const navEvents: DashboardNavRequest[] = [];
    widget.NavigationRequested.subscribe((evt) => navEvents.push(evt.request));
    const panel: DashboardPanel = {
      id: 'p1',
      title: 'Forms Overview',
      partTypeId: 'part-type-1',
      config: { type: 'Component', compiledWidgetClassName: 'FormsOverviewWidget' },
    };
    widget.Panel = panel;
    widget.OnOpenFormsApp();
    expect(navEvents).toEqual([
      {
        type: 'OpenNavItem',
        sourcePanelId: 'p1',
        appName: 'Forms',
        navItemName: 'Forms',
        queryParams: undefined,
        openInNewTab: false,
      },
    ]);
  });

  it('renders <mj-card>, <mj-stat-tile>, and <mj-badge> with valid UI Primitives props and strict hygiene', () => {
    for (const tag of ['<mj-card', 'mjCardHeader', 'mjCardBody', '<mj-stat-tile', '<mj-badge', '<mj-icon']) {
      expect(widgetSource).toContain(tag);
    }

    const cardProps = ComputeCardProps({
      Level: 'elevated',
      Elevation: 'sm',
      Padding: 'md',
      Gap: 'md',
      Radius: 'surface',
      AriaLabel: 'Forms Overview',
    });
    expect(cardProps.ClassName).toContain('mj-card');

    const publishedTile = ComputeStatTileProps({
      Label: 'Published',
      Value: 5,
      IconName: 'check',
      IconTone: 'success',
      Tone: 'success',
      Size: 'sm',
      Level: 'sunken',
      Elevation: 'none',
      BadgeText: '8 total',
      BadgeTone: 'neutral',
      BadgeVariant: 'subtle',
    });
    expect(publishedTile.Metric.FormattedValue).toBe('5');
    expect(publishedTile.Icon?.SafeName).toBe('check');

    const draftTile = ComputeStatTileProps({
      Label: 'Drafts',
      Value: 3,
      IconName: 'info',
      IconTone: 'info',
      Tone: 'neutral',
      Size: 'sm',
      Level: 'sunken',
      Elevation: 'none',
      BadgeText: '1 closed',
      BadgeTone: 'neutral',
      BadgeVariant: 'subtle',
    });
    expect(draftTile.Metric.FormattedValue).toBe('3');
    expect(draftTile.BadgeText).toBe('1 closed');

    const responsesTile = ComputeStatTileProps({
      Label: 'Responses',
      Value: 42,
      IconName: 'chart-line',
      IconTone: 'info',
      Tone: 'neutral',
      Size: 'sm',
      Level: 'sunken',
      Elevation: 'none',
      BadgeText: 'Complete',
      BadgeTone: 'info',
      BadgeVariant: 'subtle',
    });
    expect(responsesTile.Metric.FormattedValue).toBe('42');
    expect(responsesTile.Icon?.SafeName).toBe('chart-line');

    const headerBadge = ComputeBadgeProps({
      Tone: 'success',
      Variant: 'subtle',
      Size: 'sm',
      Pill: true,
    });
    expect(headerBadge.ClassName).toContain('mj-badge');
    expect(headerBadge.IsPill).toBe(true);

    // Strict TypeScript, data-access, and FA6 Free hygiene checks
    expect(widgetSource).not.toMatch(/:\s*any\b|\bas\s+any\b|<any>/);
    expect(widgetSource).not.toMatch(/\bas\s+unknown\b/);
    expect(widgetSource).not.toMatch(/\.(Get|Set)\s*\(/);
    expect(widgetSource).not.toMatch(/localStorage|sessionStorage/);
    expect(widgetSource).not.toMatch(/\bfa-(light|duotone|thin|sharp)\b/);
  });
});
