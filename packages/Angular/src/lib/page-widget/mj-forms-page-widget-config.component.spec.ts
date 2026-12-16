/**
 * The Page Composer config panel for the `mj-forms-embed` widget, instantiated for real (no TestBed):
 * `runInInjectionContext` supplies the one `inject()` it makes, and a typed fake provider stands in
 * for the composer's connection. See `vitest.config.ts` for why `@angular/compiler` is imported.
 */
import '@angular/compiler';
import { ChangeDetectorRef, Injector, SimpleChange, runInInjectionContext } from '@angular/core';
import type {
  EntitySearchResult,
  FullTextSearchParams,
  FullTextSearchResult,
  IRunViewProvider,
  ProviderConfigDataBase,
  RunViewParams,
  RunViewResult,
  SearchEntityParams,
} from '@memberjunction/core';
import { GetClassName, MJGlobal } from '@memberjunction/global';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { FORMS_ENTITY } from '../shared/entity-names';
import { BasePageWidgetConfigComponent, type PageWidgetJsonObject } from './base-page-widget-config.component';
import {
  LoadMJFormsPageWidgetConfig,
  MJFormsPageWidgetConfigComponent,
  MJ_FORMS_PAGE_WIDGET_CONFIG_CLASS,
} from './mj-forms-page-widget-config.component';
import {
  BuildPageWidgetOptions,
  FilterPageWidgetOptions,
  PAGE_WIDGET_UNAVAILABLE_LABELS,
  ReadPageWidgetProps,
  ResolvePageWidgetSelection,
  type PageWidgetDistributionRow,
  type PageWidgetFormRow,
  type PageWidgetQuestionRow,
  type PageWidgetVersionRow,
} from './page-widget-options';

class FakeChangeDetectorRef extends ChangeDetectorRef {
  public markForCheck = vi.fn();
  public detectChanges = vi.fn();
  public detach = vi.fn();
  public checkNoChanges = vi.fn();
  public reattach = vi.fn();
}

type AnyRow = PageWidgetFormRow | PageWidgetDistributionRow | PageWidgetQuestionRow | PageWidgetVersionRow;

function ok<T>(rows: T[]): RunViewResult<T> {
  return { Success: true, Results: rows, RowCount: rows.length, TotalRowCount: rows.length, ExecutionTime: 0, ErrorMessage: '' };
}

function failed<T>(message: string): RunViewResult<T> {
  return { Success: false, Results: [], RowCount: 0, TotalRowCount: 0, ExecutionTime: 0, ErrorMessage: message };
}

/** The composer's provider: records every batch and answers with whatever the test queued. */
class FakeRunViewProvider implements IRunViewProvider {
  public readonly batches: RunViewParams[][] = [];
  public answer: RunViewResult<AnyRow>[] = [];

  public async RunViews<T>(params: RunViewParams[]): Promise<RunViewResult<T>[]> {
    this.batches.push(params);
    // The queued rows ARE the projections the component asked for; the generic is the caller's.
    return this.answer as RunViewResult<T>[];
  }
  public async RunView<T>(): Promise<RunViewResult<T>> {
    throw new Error('The picker must batch through RunViews, never a single RunView.');
  }
  public async Config(_configData: ProviderConfigDataBase): Promise<boolean> {
    return true;
  }
  public async FullTextSearch(_params: FullTextSearchParams): Promise<FullTextSearchResult> {
    throw new Error('not used');
  }
  public async SearchEntity(_params: SearchEntityParams): Promise<EntitySearchResult[]> {
    throw new Error('not used');
  }
  public async SearchEntities(_params: SearchEntityParams[]): Promise<EntitySearchResult[][]> {
    throw new Error('not used');
  }
}

const FORM_A = 'AAAAAAAA-0000-0000-0000-00000000000A';
const FORM_B = 'BBBBBBBB-0000-0000-0000-00000000000B';

const forms: PageWidgetFormRow[] = [
  { ID: FORM_A, Name: 'Volunteer Signup', Description: 'Join the cheese tasting crew', Status: 'Published', RenderMode: 'Scroll' },
  { ID: FORM_B, Name: 'Annual Survey', Description: null, Status: 'Published', RenderMode: 'OneQuestion' },
];

/** A live, provisioned, uncapped link; each fixture overrides only what it is about. */
function dist(row: Pick<PageWidgetDistributionRow, 'ID' | 'FormID' | 'Name' | 'Slug' | 'ChannelType'> & Partial<PageWidgetDistributionRow>): PageWidgetDistributionRow {
  return {
    Status: 'Active',
    ResponseCount: 0,
    MaxResponses: null,
    OpenAt: null,
    CloseAt: null,
    MagicLinkInviteID: `invite-${row.ID}`,
    ...row,
  };
}

// Lowercase FormIDs on purpose: SQL Server answers uppercase, the browser mints lowercase.
const distributions: PageWidgetDistributionRow[] = [
  dist({ ID: 'D-1', FormID: FORM_A.toLowerCase(), Name: 'Website', Slug: 'volunteer', ChannelType: 'PublicLink', ResponseCount: 12 }),
  dist({ ID: 'D-2', FormID: FORM_A, Name: 'Newsletter embed', Slug: 'volunteer-news', ChannelType: 'Embed', ResponseCount: 3 }),
  dist({ ID: 'D-3', FormID: FORM_B, Name: 'Members', Slug: 'survey-2026', ChannelType: 'QR', ResponseCount: 40 }),
  dist({ ID: 'D-4', FormID: 'CCCCCCCC-0000-0000-0000-00000000000C', Name: 'Orphan', Slug: 'orphan', ChannelType: 'PublicLink' }),
  dist({ ID: 'D-5', FormID: FORM_B, Name: 'Blank slug', Slug: '  ', ChannelType: 'PublicLink' }),
];

const versions: PageWidgetVersionRow[] = [
  { ID: 'V-A', FormID: FORM_A.toLowerCase() },
  { ID: 'V-B', FormID: FORM_B },
];

/** The four reads answering in the order the component batches them. */
function answers(
  d: PageWidgetDistributionRow[] = distributions,
  v: PageWidgetVersionRow[] = versions,
): RunViewResult<AnyRow>[] {
  return [ok<AnyRow>(forms), ok<AnyRow>(d), ok<AnyRow>(questions), ok<AnyRow>(v)];
}

const questions: PageWidgetQuestionRow[] = [
  { ID: 'Q-1', FormID: FORM_A },
  { ID: 'Q-2', FormID: FORM_A.toLowerCase() },
  { ID: 'Q-3', FormID: ` ${FORM_A} ` },
  { ID: 'Q-4', FormID: FORM_B.toLowerCase() },
];

function create(provider: FakeRunViewProvider | null = new FakeRunViewProvider()): MJFormsPageWidgetConfigComponent {
  const injector = Injector.create({ providers: [{ provide: ChangeDetectorRef, useValue: new FakeChangeDetectorRef() }] });
  const component = runInInjectionContext(injector, () => new MJFormsPageWidgetConfigComponent());
  component.Provider = provider;
  return component;
}

function emitted(component: MJFormsPageWidgetConfigComponent): PageWidgetJsonObject[] {
  const out: PageWidgetJsonObject[] = [];
  component.PropsChange.subscribe((p) => out.push(p));
  return out;
}

describe('MJFormsPageWidgetConfig — registration', () => {
  it('registers under BasePageWidgetConfigComponent with the widget type\'s ConfigDriverClass', () => {
    LoadMJFormsPageWidgetConfig();
    const registration = MJGlobal.Instance.ClassFactory.GetRegistration(BasePageWidgetConfigComponent, 'MJFormsPageWidgetConfig');
    expect(MJ_FORMS_PAGE_WIDGET_CONFIG_CLASS).toBe('MJFormsPageWidgetConfig');
    expect(registration?.SubClass).toBe(MJFormsPageWidgetConfigComponent);
  });

  it('stamps the base class name, so a minified build still matches core\'s class', () => {
    expect(GetClassName(BasePageWidgetConfigComponent)).toBe('BasePageWidgetConfigComponent');
  });
});

describe('MJFormsPageWidgetConfig — loading', () => {
  let provider: FakeRunViewProvider;

  beforeEach(() => {
    provider = new FakeRunViewProvider();
    provider.answer = answers();
  });

  it('reads forms, public links, questions and published versions in ONE batch through the composer\'s provider', async () => {
    const component = create(provider);
    await component.Load();
    expect(provider.batches).toHaveLength(1);
    const [formsQ, distQ, questionsQ, versionsQ] = provider.batches[0];
    expect(formsQ).toMatchObject({ EntityName: FORMS_ENTITY.Form, ExtraFilter: "Status = 'Published' AND IsTemplate = 0", ResultType: 'simple' });
    expect(distQ).toMatchObject({
      EntityName: FORMS_ENTITY.FormDistribution,
      ExtraFilter: "Status = 'Active' AND IsActive = 1 AND ChannelType <> 'Email' AND Slug IS NOT NULL",
      ResultType: 'simple',
    });
    expect(questionsQ).toMatchObject({ EntityName: FORMS_ENTITY.FormQuestion, Fields: ['ID', 'FormID'], ResultType: 'simple' });
    expect(versionsQ).toEqual({
      EntityName: FORMS_ENTITY.FormVersion,
      ExtraFilter: "Status = 'Published'",
      Fields: ['ID', 'FormID'],
      ResultType: 'simple',
    });
  });

  it('asks whether a link is provisioned through MagicLinkInviteID, and never reads the token itself', async () => {
    const component = create(provider);
    await component.Load();
    const fields = provider.batches[0][1].Fields ?? [];
    expect(fields).toEqual(expect.arrayContaining(['OpenAt', 'CloseAt', 'MaxResponses', 'ResponseCount', 'MagicLinkInviteID']));
    expect(fields).not.toContain('PublicLinkToken');
  });

  it('offers one choice per active public link, joined case-insensitively, with question counts', async () => {
    const component = create(provider);
    await component.Load();
    expect(component.IsLoading).toBe(false);
    expect(component.ErrorMessage).toBe('');
    expect(component.Options.map((o) => [o.FormName, o.Slug, o.QuestionCount])).toEqual([
      ['Annual Survey', 'survey-2026', 1],
      ['Volunteer Signup', 'volunteer-news', 3],
      ['Volunteer Signup', 'volunteer', 3],
    ]);
  });

  it('drops links whose form is not published and links with a blank slug', () => {
    const options = BuildPageWidgetOptions(forms, distributions, questions, versions);
    expect(options.map((o) => o.Slug)).not.toContain('orphan');
    expect(options.some((o) => o.DistributionName === 'Blank slug')).toBe(false);
  });

  it('shows an error, not an empty list, when any read fails — and Retry reloads', async () => {
    provider.answer = [ok<AnyRow>(forms), failed<AnyRow>('permission denied'), ok<AnyRow>(questions), ok<AnyRow>(versions)];
    const component = create(provider);
    await component.Load();
    expect(component.Options).toEqual([]);
    expect(component.ErrorMessage).toMatch(/Could not load published forms.*public links.*permission denied/);

    provider.answer = answers();
    await component.Load();
    expect(component.ErrorMessage).toBe('');
    expect(component.Options).toHaveLength(3);
  });

  it('lands in the empty state when nothing is embeddable', async () => {
    provider.answer = answers([]);
    const component = create(provider);
    await component.Load();
    expect(component.ErrorMessage).toBe('');
    expect(component.Options).toEqual([]);
  });
});

describe('MJFormsPageWidgetConfig — search', () => {
  const options = BuildPageWidgetOptions(forms, distributions, questions, versions);

  it.each([
    ['form name', 'annual', ['survey-2026']],
    ['slug', 'volunteer-news', ['volunteer-news']],
    ['link name', 'newsletter', ['volunteer-news']],
    ['description', 'cheese', ['volunteer-news', 'volunteer']],
    ['several words, all required', 'volunteer website', ['volunteer']],
    ['nothing', 'nope', []],
  ])('filters by %s', (_label, query, slugs) => {
    expect(FilterPageWidgetOptions(options, query).map((o) => o.Slug)).toEqual(slugs);
  });

  it('shows everything for a blank query', () => {
    expect(FilterPageWidgetOptions(options, '   ')).toHaveLength(options.length);
  });

  it('applies the search box to the visible list', async () => {
    const provider = new FakeRunViewProvider();
    provider.answer = answers();
    const component = create(provider);
    await component.Load();
    component.OnSearchInput('survey');
    expect(component.FilteredOptions.map((o) => o.Slug)).toEqual(['survey-2026']);
  });
});

describe('MJFormsPageWidgetConfig — editing', () => {
  async function loaded(props: PageWidgetJsonObject = {}): Promise<MJFormsPageWidgetConfigComponent> {
    const provider = new FakeRunViewProvider();
    provider.answer = answers();
    const component = create(provider);
    component.Props = props;
    await component.Load();
    return component;
  }

  it('selecting a link emits the complete props, and marks only that link selected', async () => {
    const component = await loaded({ Headline: 'Join us', HeightMode: 'tall' });
    const out = emitted(component);
    const newsletter = component.Options.find((o) => o.Slug === 'volunteer-news');
    if (!newsletter) throw new Error('fixture missing');
    component.SelectOption(newsletter);
    expect(out).toEqual([{ FormID: FORM_A, FormSlug: 'volunteer-news', Headline: 'Join us', Subheadline: '', HeightMode: 'tall' }]);
    expect(component.Options.filter((o) => component.IsSelected(o)).map((o) => o.Slug)).toEqual(['volunteer-news']);
  });

  it('edits headline, subheadline and height mode, each emitting the whole set', async () => {
    const component = await loaded({ FormID: FORM_B, FormSlug: 'survey-2026' });
    const out = emitted(component);
    component.OnHeadlineInput('Tell us');
    component.OnSubheadlineInput('Two minutes, tops.');
    component.OnHeightModeChange('compact');
    expect(out.at(-1)).toEqual({
      FormID: FORM_B,
      FormSlug: 'survey-2026',
      Headline: 'Tell us',
      Subheadline: 'Two minutes, tops.',
      HeightMode: 'compact',
    });
    expect(out).toHaveLength(3);
  });

  it('coerces an unknown height mode to auto rather than emitting it', async () => {
    const component = await loaded();
    const out = emitted(component);
    component.OnHeightModeChange('enormous');
    expect(out[0]['HeightMode']).toBe('auto');
  });

  it('keeps an author\'s ApiBaseUrl through every edit, and never invents one', async () => {
    const withApi = await loaded({ ApiBaseUrl: 'https://api.example.org' });
    const out = emitted(withApi);
    withApi.OnHeadlineInput('Hi');
    expect(out[0]['ApiBaseUrl']).toBe('https://api.example.org');

    const without = await loaded();
    const out2 = emitted(without);
    without.OnHeadlineInput('Hi');
    expect('ApiBaseUrl' in out2[0]).toBe(false);
  });

  it('selects by FormID when the block has no slug yet', async () => {
    const component = await loaded({ FormID: FORM_B.toLowerCase() });
    expect(component.Options.filter((o) => component.IsSelected(o)).map((o) => o.Slug)).toEqual(['survey-2026']);
  });

  it('changes nothing and emits nothing when Readonly', async () => {
    const component = await loaded({ FormSlug: 'volunteer', Headline: 'Keep' });
    component.Readonly = true;
    const out = emitted(component);
    component.SelectOption(component.Options[0]);
    component.OnHeadlineInput('Changed');
    component.OnSubheadlineInput('Changed');
    component.OnHeightModeChange('tall');
    expect(out).toEqual([]);
    expect(ReadPageWidgetProps(component.Props)).toMatchObject({ FormSlug: 'volunteer', Headline: 'Keep', HeightMode: 'auto' });
  });
});

describe('MJFormsPageWidgetConfig — availability', () => {
  const NOW = new Date('2026-12-16T12:00:00Z');
  const base = { ID: 'D-X', FormID: FORM_A, Name: 'Link', Slug: 'link', ChannelType: 'PublicLink' as const };

  function only(row: PageWidgetDistributionRow, v: PageWidgetVersionRow[] = versions) {
    const [option] = BuildPageWidgetOptions(forms, [row], questions, v, NOW);
    return option;
  }

  it.each([
    ['scheduled (OpenAt in the future)', dist({ ...base, OpenAt: '2026-12-17T00:00:00Z' }), 'scheduled', 'Scheduled'],
    ['expired (CloseAt in the past)', dist({ ...base, CloseAt: new Date('2026-12-01T00:00:00Z') }), 'expired', 'Expired'],
    ['expired at the exact closing instant', dist({ ...base, CloseAt: NOW.toISOString() }), 'expired', 'Expired'],
    ['at its response cap', dist({ ...base, MaxResponses: 10, ResponseCount: 10 }), 'full', 'Response limit reached'],
    ['never provisioned (no MagicLinkInviteID)', dist({ ...base, MagicLinkInviteID: null }), 'pending', 'Link pending'],
  ])('marks a link %s unavailable, with its reason', (_label, row, reason, label) => {
    const option = only(row);
    expect(option.Available).toBe(false);
    expect(option.UnavailableReason).toBe(reason);
    expect(PAGE_WIDGET_UNAVAILABLE_LABELS[option.UnavailableReason ?? 'pending']).toBe(label);
  });

  it('marks every link of a form with no published version unavailable', () => {
    const option = only(dist(base), [{ ID: 'V-B', FormID: FORM_B }]);
    expect(option.Available).toBe(false);
    expect(option.UnavailableReason).toBe('unpublished');
    expect(PAGE_WIDGET_UNAVAILABLE_LABELS.unpublished).toBe('No published version');
  });

  it.each([
    ['opened in the past', dist({ ...base, OpenAt: '2026-12-01T00:00:00Z' })],
    ['closing in the future', dist({ ...base, CloseAt: '2027-01-01T00:00:00Z' })],
    ['under its cap', dist({ ...base, MaxResponses: 10, ResponseCount: 9 })],
  ])('keeps a link %s available', (_label, row) => {
    expect(only(row)).toMatchObject({ Available: true, UnavailableReason: null });
  });

  it('refuses to select an unavailable link, even when called directly', async () => {
    const provider = new FakeRunViewProvider();
    provider.answer = answers([dist({ ...base, MagicLinkInviteID: null })]);
    const component = create(provider);
    await component.Load();
    const out = emitted(component);
    component.SelectOption(component.Options[0]);
    expect(out).toEqual([]);
    expect(component.UnavailableLabel(component.Options[0])).toBe('Link pending');
  });
});

describe('MJFormsPageWidgetConfig — saved selections that no longer resolve', () => {
  async function loaded(props: PageWidgetJsonObject, d: PageWidgetDistributionRow[] = distributions) {
    const provider = new FakeRunViewProvider();
    provider.answer = answers(d);
    const component = create(provider);
    component.Props = props;
    await component.Load();
    return component;
  }

  it('selects nothing for an id-only block whose form has two eligible links, and asks the author to pick', async () => {
    const component = await loaded({ FormID: FORM_A });
    expect(component.Options.filter((o) => component.IsSelected(o))).toEqual([]);
    expect(component.Selection.Warning).toBe('ambiguous');
    expect(component.SelectionWarning).toMatch(/more than one active link/);
  });

  it('resolves an id-only block when exactly one of its links is eligible', async () => {
    const d = distributions.map((row) => (row.ID === 'D-2' ? { ...row, MagicLinkInviteID: null } : row));
    const component = await loaded({ FormID: FORM_A }, d);
    expect(component.Options.filter((o) => component.IsSelected(o)).map((o) => o.Slug)).toEqual(['volunteer']);
    expect(component.SelectionWarning).toBe('');
  });

  it.each([
    ['a slug that no longer exists', { FormID: FORM_A, FormSlug: 'deleted-link' }],
    ['a slug whose link has expired', { FormID: FORM_A, FormSlug: 'volunteer' }],
    ['a form id with no eligible link', { FormID: 'DDDDDDDD-0000-0000-0000-00000000000D' }],
  ])('warns about %s instead of looking unconfigured', async (_label, props) => {
    const d = distributions.map((row) => (row.ID === 'D-1' ? { ...row, CloseAt: '2000-01-01T00:00:00Z' } : row));
    const component = await loaded(props, d);
    expect(component.Options.some((o) => component.IsSelected(o))).toBe(false);
    expect(component.Selection.Warning).toBe('stale');
    expect(component.SelectionWarning).toMatch(/no longer available/);
  });

  it('says nothing for an unconfigured block, or while loading', async () => {
    const component = await loaded({});
    expect(component.SelectionWarning).toBe('');
    component.Props = { FormSlug: 'gone' };
    component.IsLoading = true;
    expect(component.SelectionWarning).toBe('');
  });

  it('is case-insensitive on the slug, and judges only eligible options', () => {
    const options = BuildPageWidgetOptions(forms, distributions, questions, versions);
    expect(ResolvePageWidgetSelection(options, ReadPageWidgetProps({ FormSlug: 'VOLUNTEER' }))).toEqual({ SelectedKey: 'd-1', Warning: null });
  });
});

describe('MJFormsPageWidgetConfig — Provider changes', () => {
  /** A provider whose batch resolves only when the test says so. */
  class DeferredProvider extends FakeRunViewProvider {
    public release: () => void = () => undefined;
    public override async RunViews<T>(params: RunViewParams[]): Promise<RunViewResult<T>[]> {
      this.batches.push(params);
      await new Promise<void>((resolve) => (this.release = resolve));
      return this.answer as RunViewResult<T>[];
    }
  }

  function providerChange(previous: FakeRunViewProvider | null, current: FakeRunViewProvider, firstChange: boolean) {
    return { Provider: new SimpleChange(previous, current, firstChange) };
  }

  it('loads once on init when Provider was bound before ngOnInit', async () => {
    const provider = new FakeRunViewProvider();
    provider.answer = answers();
    const component = create(null);
    component.Provider = provider;
    component.ngOnChanges(providerChange(null, provider, true));
    component.ngOnInit();
    await vi.waitFor(() => expect(component.IsLoading).toBe(false));
    expect(provider.batches).toHaveLength(1);
    expect(component.Options).toHaveLength(3);
  });

  it('discards provider A\'s in-flight answer and loads through provider B', async () => {
    const a = new DeferredProvider();
    a.answer = answers();
    const b = new FakeRunViewProvider();
    b.answer = answers([distributions[2]]);
    const component = create(a);
    component.ngOnInit();
    await vi.waitFor(() => expect(a.batches).toHaveLength(1));

    component.Provider = b;
    component.ngOnChanges(providerChange(a, b, false));
    await vi.waitFor(() => expect(component.IsLoading).toBe(false));
    expect(b.batches).toHaveLength(1);
    expect(component.Options.map((o) => o.Slug)).toEqual(['survey-2026']);

    a.release();
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(component.Options.map((o) => o.Slug)).toEqual(['survey-2026']);
    expect(component.IsLoading).toBe(false);
    expect(a.batches).toHaveLength(1);
  });

  it('clears a stale error and options from the previous provider', async () => {
    const a = new FakeRunViewProvider();
    a.answer = [ok<AnyRow>(forms), failed<AnyRow>('denied'), ok<AnyRow>(questions), ok<AnyRow>(versions)];
    const b = new DeferredProvider();
    b.answer = answers();
    const component = create(a);
    component.ngOnInit();
    await vi.waitFor(() => expect(component.ErrorMessage).not.toBe(''));
    component.Provider = b;
    component.ngOnChanges(providerChange(a, b, false));
    expect(component.ErrorMessage).toBe('');
    expect(component.Options).toEqual([]);
    expect(component.IsLoading).toBe(true);
    b.release();
    await vi.waitFor(() => expect(component.Options).toHaveLength(3));
  });

  it('ignores changes to other inputs', async () => {
    const provider = new FakeRunViewProvider();
    provider.answer = answers();
    const component = create(provider);
    component.ngOnInit();
    await vi.waitFor(() => expect(component.IsLoading).toBe(false));
    component.ngOnChanges({ Readonly: new SimpleChange(false, true, false) });
    expect(provider.batches).toHaveLength(1);
  });
});

describe('MJFormsPageWidgetConfig — accessibility', () => {
  it('mints distinct control ids per instance, so two panels on a page never collide', () => {
    const first = create();
    const second = create();
    const controls = ['search', 'headline', 'subheadline', 'height'] as const;
    const firstIds = controls.map((c) => first.ControlId(c));
    const secondIds = controls.map((c) => second.ControlId(c));
    expect(new Set([...firstIds, ...secondIds]).size).toBe(8);
  });
});
