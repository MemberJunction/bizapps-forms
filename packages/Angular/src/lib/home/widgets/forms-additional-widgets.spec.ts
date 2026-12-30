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
import { BaseDashboardPart, DiscoverCompiledWidgets } from '@memberjunction/ng-dashboard-viewer';
import { NavigationService } from '@memberjunction/ng-shared';
import type { FormsGetResponseSummaryOutput } from '@mj-biz-apps/forms-entities';
import { describe, expect, it, vi } from 'vitest';
import {
  FormsActiveDistributionsWidgetComponent as PublicActiveDistributions,
  FormsCompletionFunnelWidgetComponent as PublicCompletionFunnel,
  FormsRecentSubmissionsWidgetComponent as PublicRecentSubmissions,
  FormsResponseStatsWidgetComponent as PublicResponseStats,
  LoadBizAppsFormsClient,
} from '../../../public-api';
import { SUMMARY_UNAVAILABLE_TO_YOU } from '../../dashboard/services/forms-reporting.service';
import { FORMS_ENTITY } from '../../shared/entity-names';
import {
  ComputeActiveDistributionsSummary,
  FORMS_ACTIVE_DISTRIBUTIONS_WIDGET_CLASS,
  FormsActiveDistributionsWidgetComponent,
  LoadFormsActiveDistributionsWidget,
  type ActiveDistributionRow,
} from './forms-active-distributions-widget.component';
import {
  BuildPublishedFunnelForms,
  FORMS_COMPLETION_FUNNEL_WIDGET_CLASS,
  FormsCompletionFunnelWidgetComponent,
  LoadFormsCompletionFunnelWidget,
  SelectFunnelForm,
  type FunnelFormRow,
  type FunnelFormVersionRow,
} from './forms-completion-funnel-widget.component';
import {
  BuildRecentSubmissionItems,
  FORMS_RECENT_SUBMISSIONS_WIDGET_CLASS,
  FormsRecentSubmissionsWidgetComponent,
  LoadFormsRecentSubmissionsWidget,
  normalizeRecentSubmissionFilter,
  type RecentSubmissionRow,
} from './forms-recent-submissions-widget.component';
import {
  ComputeFormResponseSummaryStats,
  ComputeMedianCompletionSeconds,
  FORMS_RESPONSE_STATS_WIDGET_CLASS,
  FormsResponseStatsWidgetComponent,
  LoadFormsResponseStatsWidget,
  type ResponseStatsRow,
} from './forms-response-stats-widget.component';
import { clampWidgetMaxRows } from './forms-widget-shared';

const here = dirname(fileURLToPath(import.meta.url));
const repoRoot = resolve(here, '../../../../../../');

class FakeChangeDetectorRef extends ChangeDetectorRef {
  public markForCheck = vi.fn();
  public detectChanges = vi.fn();
  public detach = vi.fn();
  public checkNoChanges = vi.fn();
  public reattach = vi.fn();
}

function makeFakeUser(): UserInfo {
  return new UserInfo(undefined, { ID: 'user-1', Name: 'Forms User', Email: 'forms@example.com' });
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

class StubProvider extends ProviderBase {
  public readonly CapturedParams: RunViewParams[] = [];
  private readonly fakeUser = makeFakeUser();
  private readonly entityMap = new Map<string, EntityInfo>();
  private readonly resultsByEntity: Map<string, RunViewResult<object>>;
  private readonly shouldThrow?: Error;

  constructor(options: {
    entities?: Record<string, boolean>;
    results?: Record<string, RunViewResult<object>>;
    shouldThrow?: Error;
  }) {
    super();
    this.shouldThrow = options.shouldThrow;
    const entities = options.entities ?? {
      [FORMS_ENTITY.Form]: true,
      [FORMS_ENTITY.FormResponse]: true,
      [FORMS_ENTITY.FormVersion]: true,
      [FORMS_ENTITY.FormDistribution]: true,
    };
    for (const [name, canRead] of Object.entries(entities)) {
      this.entityMap.set(name.trim().toLowerCase(), makeEntityInfo(name, canRead));
    }
    this.resultsByEntity = new Map();
    for (const [name, res] of Object.entries(options.results ?? {})) {
      this.resultsByEntity.set(name, res);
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
    if (this.shouldThrow) {
      throw this.shouldThrow;
    }
    const found = params.EntityName ? this.resultsByEntity.get(params.EntityName) : undefined;
    if (found) {
      return found as RunViewResult<T>;
    }
    return makeRunViewResult<T>([]);
  }

  public override async RunViews<T>(
    params: RunViewParams[],
    _contextUser?: UserInfo,
  ): Promise<RunViewResult<T>[]> {
    return Promise.all(params.map((p) => this.RunView<T>(p)));
  }

  protected get AllowRefresh(): boolean { return false; }
  public get ProviderType(): ProviderType { return ProviderType.Network; }
  public get DatabaseConnection(): never { throw new Error('unused'); }
  protected async InternalGetEntityRecordName(): Promise<string> { return ''; }
  protected async InternalGetEntityRecordNames(_info: EntityRecordNameInput[]): Promise<EntityRecordNameResult[]> { return []; }
  public async GetRecordFavoriteStatus(): Promise<boolean> { return false; }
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
  protected async searchEntitiesSemanticPass(): Promise<never[]> { return []; }
  protected async InternalExecuteQueryFromSpec(_spec: QueryExecutionSpec): Promise<RunQueryResult> {
    return this.InternalRunQuery({});
  }
  protected async GetCurrentUser(): Promise<UserInfo> { return this.fakeUser; }
  public async GetRecordDependencies(
    _entityName: string,
    _compositeKey: CompositeKey,
    _contextUser?: UserInfo | GetRecordDependenciesOptions,
  ): Promise<RecordDependency[]> { return []; }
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
  public get InstanceConnectionString(): string { return ''; }
  public async CreateTransactionGroup(): Promise<TransactionGroupBase> {
    throw new Error('Transactions not supported in unit stub.');
  }
  get LocalStorageProvider(): ILocalStorageProvider {
    throw new Error('LocalStorageProvider not supported in unit stub.');
  }
  protected get Metadata(): IMetadataProvider { return this; }
}

function createWidget<T>(factory: () => T): T {
  const navStub = { SwitchToApp: vi.fn(async () => undefined) };
  const injector = Injector.create({
    providers: [{ provide: NavigationService, useValue: navStub }],
  });
  return runInInjectionContext(injector, factory);
}

function makeHostProps(overrides: Partial<WidgetHostProps> = {}): WidgetHostProps {
  return {
    componentRole: 'widget',
    surface: 'home',
    placementId: 'place-1',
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

function makeSummaryOutput(overrides: Partial<FormsGetResponseSummaryOutput> = {}): FormsGetResponseSummaryOutput {
  return {
    FormID: 'f-b',
    LabelVersionID: 'v-b1',
    Summary: {
      TotalResponses: 40,
      CompleteResponses: 40,
      PartialResponses: 10,
      DisqualifiedResponses: 0,
      CompletionRate: 0.8,
      TypicalCompletionSeconds: 95,
      LastSubmittedAt: '2026-12-18T21:00:00.000Z',
    },
    Profile: { IsEmpty: true, Metrics: [], Distributions: [] },
    Questions: [],
    OpenText: [],
    Funnel: [
      { PageID: 'p1', Title: 'Contact Details', DisplayOrder: 1, Reached: 50, Retention: 1, DropOff: 0 },
      { PageID: 'p2', Title: 'Feedback', DisplayOrder: 2, Reached: 40, Retention: 0.8, DropOff: 0.2 },
    ],
    InsightAnswersCapped: false,
    ...overrides,
  };
}

interface ApplicationJsonComponent {
  fields: {
    Name: string;
    Namespace: string;
    Title: string;
    Description: string;
    Type: string;
    Status: string;
    ApprovalStatus: string;
    ExecutionMode: string;
    DriverClass: string;
    Icon: string;
    Category: string;
    SupportedSurfaces: string;
    Specification: {
      name: string;
      driverClass: string;
      defaultColSpan: number;
      supportedSurfaces: string[];
    };
  };
  primaryKey: {
    ID: string;
  };
}

interface ApplicationJsonEntry {
  fields: { Name: string };
  relatedEntities?: {
    'MJ: Components'?: ApplicationJsonComponent[];
  };
}

describe('Additional Forms Dashboard Widgets', () => {
  it('registers all four widgets under BaseDashboardPart and exports them from public-api', () => {
    LoadFormsRecentSubmissionsWidget();
    LoadFormsResponseStatsWidget();
    LoadFormsCompletionFunnelWidget();
    LoadFormsActiveDistributionsWidget();
    LoadBizAppsFormsClient();

    expect(PublicRecentSubmissions).toBe(FormsRecentSubmissionsWidgetComponent);
    expect(PublicResponseStats).toBe(FormsResponseStatsWidgetComponent);
    expect(PublicCompletionFunnel).toBe(FormsCompletionFunnelWidgetComponent);
    expect(PublicActiveDistributions).toBe(FormsActiveDistributionsWidgetComponent);

    const expected = [
      { key: FORMS_RECENT_SUBMISSIONS_WIDGET_CLASS, ctor: FormsRecentSubmissionsWidgetComponent, icon: 'fa-solid fa-inbox' },
      { key: FORMS_RESPONSE_STATS_WIDGET_CLASS, ctor: FormsResponseStatsWidgetComponent, icon: 'fa-solid fa-chart-simple' },
      { key: FORMS_COMPLETION_FUNNEL_WIDGET_CLASS, ctor: FormsCompletionFunnelWidgetComponent, icon: 'fa-solid fa-filter' },
      { key: FORMS_ACTIVE_DISTRIBUTIONS_WIDGET_CLASS, ctor: FormsActiveDistributionsWidgetComponent, icon: 'fa-solid fa-share-nodes' },
    ];

    const discovered = DiscoverCompiledWidgets(BaseDashboardPart);
    for (const item of expected) {
      const reg = MJGlobal.Instance.ClassFactory.GetRegistration(BaseDashboardPart, item.key);
      expect(reg?.SubClass).toBe(item.ctor);

      const hit = discovered.find((w) => w.CompiledWidgetClassName === item.key);
      expect(hit).toBeDefined();
      expect(hit?.Icon).toBe(item.icon);
      expect(hit?.Kind).toBe('compiled-angular');
    }
  });

  it('exposes complete discovery metadata and matches metadata/applications/.applications.json', () => {
    const raw = readFileSync(resolve(repoRoot, 'metadata/applications/.applications.json'), 'utf8');
    const apps = JSON.parse(raw) as ApplicationJsonEntry[];
    const formsApp = apps.find((a) => a.fields.Name === 'Forms');
    const components = formsApp?.relatedEntities?.['MJ: Components'] ?? [];

    expect(components.length).toBe(5);
    const ids = new Set(components.map((c) => c.primaryKey.ID));
    expect(ids.size).toBe(5);
    for (const id of ids) {
      expect(id).toMatch(/^[0-9A-F]{8}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{12}$/);
    }

    const metas = [
      FormsRecentSubmissionsWidgetComponent.WidgetDiscoveryMetadata,
      FormsResponseStatsWidgetComponent.WidgetDiscoveryMetadata,
      FormsCompletionFunnelWidgetComponent.WidgetDiscoveryMetadata,
      FormsActiveDistributionsWidgetComponent.WidgetDiscoveryMetadata,
    ];

    for (const meta of metas) {
      expect(meta.category).toBe('Forms');
      expect(meta.sourceApp).toBe('mj-bizapps-forms');
      expect(meta.kind).toBe('compiled-angular');
      expect(meta.icon).toMatch(/^fa-solid fa-/);
      expect(meta.id).toBe(meta.classRegistrationKey);
      expect(meta.WidgetId).toBe(meta.CompiledWidgetClassName);

      const record = components.find((c) => c.fields.DriverClass === meta.classRegistrationKey);
      expect(record).toBeDefined();
      expect(record?.fields.Type).toBe('Widget');
      expect(record?.fields.Status).toBe('Published');
      expect(record?.fields.ApprovalStatus).toBe('Approved');
      expect(record?.fields.ExecutionMode).toBe('Compiled');
      expect(record?.fields.Namespace).toBe('Forms/Widgets');
      expect(record?.fields.Icon).toBe(meta.icon);
      expect(record?.fields.SupportedSurfaces).toBe(meta.supportedSurfaces.join(','));
      expect(record?.fields.Specification.driverClass).toBe(meta.classRegistrationKey);
      expect(record?.fields.Specification.supportedSurfaces).toEqual(meta.supportedSurfaces);
      expect(record?.fields.Specification.defaultColSpan).toBe(meta.DefaultColSpan);
    }

    expect(FormsCompletionFunnelWidgetComponent.WidgetDiscoveryMetadata.supportedSurfaces).toEqual([
      'home',
      'dashboard',
    ]);
  });

  it('clamps maxRows and normalizes recent submission status filters', () => {
    expect(clampWidgetMaxRows(undefined, 6)).toBe(6);
    expect(clampWidgetMaxRows(Number.NaN, 6)).toBe(6);
    expect(clampWidgetMaxRows(0, 6)).toBe(1);
    expect(clampWidgetMaxRows(99, 6)).toBe(20);
    expect(clampWidgetMaxRows(7.8, 6)).toBe(7);

    expect(normalizeRecentSubmissionFilter(undefined)).toBe('All');
    expect(normalizeRecentSubmissionFilter('Invalid')).toBe('All');
    expect(normalizeRecentSubmissionFilter('Complete')).toBe('Complete');
    expect(normalizeRecentSubmissionFilter('Partial')).toBe('Partial');
    expect(normalizeRecentSubmissionFilter('Disqualified')).toBe('Disqualified');
  });

  it('maps recent submission rows with relative timestamps and handles load + open record', async () => {
    const now = new Date('2026-12-18T22:00:00.000Z');
    const rows: RecentSubmissionRow[] = [
      {
        ID: 'resp-1',
        FormID: 'form-1',
        Form: 'Customer Intake',
        Status: 'Complete',
        StartedAt: '2026-12-18T21:40:00.000Z',
        SubmittedAt: '2026-12-18T21:45:00.000Z',
        __mj_CreatedAt: '2026-12-18T21:40:00.000Z',
      },
      {
        ID: 'resp-2',
        FormID: 'form-2',
        Form: null,
        Status: 'Partial',
        StartedAt: '2026-12-18T20:00:00.000Z',
        SubmittedAt: null,
        __mj_CreatedAt: '2026-12-18T20:00:00.000Z',
      },
    ];

    const items = BuildRecentSubmissionItems(rows, now);
    expect(items[0]).toMatchObject({
      id: 'resp-1',
      formName: 'Customer Intake',
      statusLabel: 'Complete',
      statusTone: 'success',
      relativeTimeLabel: '15 minutes ago',
    });
    expect(items[1]).toMatchObject({
      id: 'resp-2',
      formName: 'Untitled form',
      statusLabel: 'In progress',
      statusTone: 'warning',
      relativeTimeLabel: '2 hours ago',
    });

    const provider = new StubProvider({
      results: {
        [FORMS_ENTITY.FormResponse]: makeRunViewResult(rows, { TotalRowCount: 12 }),
      },
    });
    const host = makeHostProps({ userSettings: { maxRows: 5, statusFilter: 'Complete' } });
    const widget = createWidget(() => new FormsRecentSubmissionsWidgetComponent(new FakeChangeDetectorRef()));
    widget.Provider = provider;
    widget.WidgetHostProps = host;

    await widget.loadContent();

    expect(provider.CapturedParams[0]).toMatchObject({
      EntityName: FORMS_ENTITY.FormResponse,
      ExtraFilter: "Status = 'Complete' AND Origin = 'Human'",
      OrderBy: '__mj_CreatedAt DESC',
      MaxRows: 5,
      ResultType: 'simple',
    });
    expect(widget.Items.length).toBe(2);
    expect(widget.TotalMatchedCount).toBe(12);
    expect(widget.FooterSummaryText).toBe('Showing 2 of 12');

    widget.OnOpenSubmission(widget.Items[0]);
    expect(host.onOpenRecord).toHaveBeenCalledWith({
      entityName: FORMS_ENTITY.FormResponse,
      primaryKey: { ID: 'resp-1' },
    });
  });

  it('computes response summary stats including plausible median duration and loads with form filter', async () => {
    const rows: ResponseStatsRow[] = [
      {
        ID: 'r1',
        FormID: 'f1',
        Status: 'Complete',
        StartedAt: '2026-12-18T21:00:00.000Z',
        SubmittedAt: '2026-12-18T21:01:00.000Z', // 60s
      },
      {
        ID: 'r2',
        FormID: 'f1',
        Status: 'Complete',
        StartedAt: '2026-12-18T21:00:00.000Z',
        SubmittedAt: '2026-12-18T21:03:00.000Z', // 180s
      },
      {
        ID: 'r3',
        FormID: 'f1',
        Status: 'Complete',
        StartedAt: '1970-01-01T00:00:00.000Z', // implausible -> ignored
        SubmittedAt: '2026-12-18T21:30:00.000Z',
      },
      {
        ID: 'r4',
        FormID: 'f1',
        Status: 'Partial',
        StartedAt: '2026-12-18T21:10:00.000Z',
        SubmittedAt: null,
      },
      {
        ID: 'r5',
        FormID: 'f1',
        Status: 'Disqualified',
        StartedAt: '2026-12-18T21:12:00.000Z',
        SubmittedAt: null,
      },
    ];

    expect(ComputeMedianCompletionSeconds(rows)).toBe(120);
    const stats = ComputeFormResponseSummaryStats(rows);
    expect(stats).toMatchObject({
      totalResponses: 3,
      completeResponses: 3,
      partialResponses: 1,
      disqualifiedResponses: 1,
      completionRate: 0.6,
      typicalCompletionSeconds: 120,
    });
    expect(stats.lastSubmittedAt?.toISOString()).toBe('2026-12-18T21:30:00.000Z');

    const provider = new StubProvider({
      results: {
        [FORMS_ENTITY.FormResponse]: makeRunViewResult(rows),
        [FORMS_ENTITY.Form]: makeRunViewResult([{ ID: 'f1', Name: 'Feedback' }]),
      },
    });
    const widget = createWidget(() => new FormsResponseStatsWidgetComponent(new FakeChangeDetectorRef()));
    widget.Provider = provider;
    widget.WidgetHostProps = makeHostProps({ userSettings: { formId: 'f1' } });

    await widget.loadContent();

    const responseQuery = provider.CapturedParams.find((p) => p.EntityName === FORMS_ENTITY.FormResponse);
    expect(responseQuery?.ExtraFilter).toBe("FormID = 'f1' AND Origin = 'Human'");
    expect(widget.Stats.totalResponses).toBe(3);
    expect(widget.FormOptions).toEqual([{ ID: 'f1', Name: 'Feedback' }]);
    expect(widget.HeaderBadgeText).toBe('60% complete');
    expect(widget.HeaderBadgeTone).toBe('warning');
  });

  it('builds published funnel forms, selects target form, and handles success + FORBIDDEN', async () => {
    const forms: FunnelFormRow[] = [
      { ID: 'f-draft', Name: 'Draft Only' },
      { ID: 'f-a', Name: 'Alpha Intake' },
      { ID: 'f-b', Name: 'Beta Survey' },
    ];
    const versions: FunnelFormVersionRow[] = [
      { ID: 'v-a1', FormID: 'f-a', VersionNumber: 1 },
      { ID: 'v-a2', FormID: 'f-a', VersionNumber: 2 },
      { ID: 'v-b1', FormID: 'f-b', VersionNumber: 1 },
    ];

    const published = BuildPublishedFunnelForms(forms, versions);
    expect(published.map((f) => [f.formId, f.formVersionId])).toEqual([
      ['f-a', 'v-a2'],
      ['f-b', 'v-b1'],
    ]);
    expect(SelectFunnelForm(published, 'F-B')?.formId).toBe('f-b');
    expect(SelectFunnelForm(published, 'missing')?.formId).toBe('f-a');
    expect(SelectFunnelForm([], 'f-a')).toBeNull();

    const provider = new StubProvider({
      results: {
        [FORMS_ENTITY.Form]: makeRunViewResult(forms),
        [FORMS_ENTITY.FormVersion]: makeRunViewResult(versions),
      },
    });
    const widget = createWidget(() => new FormsCompletionFunnelWidgetComponent(new FakeChangeDetectorRef()));
    widget.Provider = provider;
    widget.WidgetHostProps = makeHostProps({ userSettings: { formId: 'f-b' } });
    widget.SummaryLoader = vi.fn(async () => ({ ok: true as const, output: makeSummaryOutput() }));

    await widget.loadContent();

    expect(widget.SelectedForm?.formId).toBe('f-b');
    expect(widget.Steps.length).toBe(2);
    expect(widget.TotalStarted).toBe(50);
    expect(widget.HeaderBadgeText).toBe('80% finish');
    expect(widget.HeaderBadgeTone).toBe('success');

    widget.SummaryLoader = vi.fn(async () => ({
      ok: false as const,
      error: 'Denied',
      resultCode: 'FORBIDDEN',
    }));
    await widget.loadContent();

    expect(widget.ErrorMessage).toBeNull();
    expect(widget.UnavailableMessage).toBe(SUMMARY_UNAVAILABLE_TO_YOU);
    expect(widget.HeaderBadgeText).toBe('Restricted');
  });

  it('aggregates active distributions by channel, caps top rows, and opens distribution records', async () => {
    const rows: ActiveDistributionRow[] = [
      {
        ID: 'd1',
        FormID: 'f1',
        Form: 'Event Registration',
        Name: 'Main Website',
        ChannelType: 'Embed',
        Status: 'Active',
        ResponseCount: 30,
        MaxResponses: 100,
        CloseAt: null,
        IsActive: true,
      },
      {
        ID: 'd2',
        FormID: 'f1',
        Form: 'Event Registration',
        Name: 'Newsletter Blast',
        ChannelType: 'Email',
        Status: 'Active',
        ResponseCount: 50,
        MaxResponses: null,
        CloseAt: null,
        IsActive: true,
      },
      {
        ID: 'd3',
        FormID: 'f2',
        Form: 'Feedback',
        Name: 'Booth Poster',
        ChannelType: 'QR',
        Status: 'Active',
        ResponseCount: 20,
        MaxResponses: null,
        CloseAt: null,
        IsActive: true,
      },
    ];

    const summary = ComputeActiveDistributionsSummary(rows, 2);
    expect(summary.TotalCount).toBe(3);
    expect(summary.ActiveCount).toBe(3);
    expect(summary.TotalResponses).toBe(100);
    expect(summary.ChannelBuckets).toEqual([
      { label: 'Email', count: 50, fraction: 0.5 },
      { label: 'Embed', count: 30, fraction: 0.3 },
      { label: 'QR code', count: 20, fraction: 0.2 },
    ]);
    expect(summary.TopDistributions.map((d) => d.id)).toEqual(['d2', 'd1']);
    expect(summary.TopDistributions[1].countLabel).toBe('30 / 100');

    const provider = new StubProvider({
      results: {
        [FORMS_ENTITY.FormDistribution]: makeRunViewResult(rows),
      },
    });
    const host = makeHostProps({ userSettings: { maxRows: 2, includeClosed: false } });
    const widget = createWidget(() => new FormsActiveDistributionsWidgetComponent(new FakeChangeDetectorRef()));
    widget.Provider = provider;
    widget.WidgetHostProps = host;

    await widget.loadContent();

    expect(provider.CapturedParams[0]).toMatchObject({
      EntityName: FORMS_ENTITY.FormDistribution,
      ExtraFilter: "Status = 'Active' AND IsActive = 1",
      ResultType: 'simple',
    });
    expect(widget.Summary.TopDistributions.length).toBe(2);
    expect(widget.HeaderBadgeText).toBe('3 active');

    widget.OnOpenDistribution(widget.Summary.TopDistributions[0]);
    expect(host.onOpenRecord).toHaveBeenCalledWith({
      entityName: FORMS_ENTITY.FormDistribution,
      primaryKey: { ID: 'd2' },
    });
  });

  it('handles provider errors and compact surfaces gracefully without throwing', async () => {
    const throwingProvider = new StubProvider({ shouldThrow: new Error('network offline') });

    const recent = createWidget(() => new FormsRecentSubmissionsWidgetComponent(new FakeChangeDetectorRef()));
    recent.Provider = throwingProvider;
    recent.WidgetHostProps = makeHostProps({ surface: 'desktop-widget' });
    await recent.loadContent();
    expect(recent.IsCompactSurface).toBe(true);
    expect(recent.ErrorMessage).toContain('network offline');
    expect(recent.HeaderBadgeTone).toBe('error');

    const dist = createWidget(() => new FormsActiveDistributionsWidgetComponent(new FakeChangeDetectorRef()));
    dist.Provider = throwingProvider;
    await dist.loadContent();
    expect(dist.ErrorMessage).toContain('network offline');
  });
});
