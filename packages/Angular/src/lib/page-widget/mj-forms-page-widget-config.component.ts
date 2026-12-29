/**
 * The Page Composer configuration panel for the `mj-forms-embed` Page Widget Type
 * (`ConfigDriverClass: 'MJFormsPageWidgetConfig'`, `metadata/page-widget-types/`).
 *
 * An author picks a published form AND the active public link it is reached through — the link is
 * what the page embeds (`/f/<slug>?embed=1`), so a form with two links is two choices — and sets the
 * optional heading, intro copy and sizing. Everything else about the embed lives server-side, in the
 * island module (`GET /forms/page-island.js`, forms-server).
 *
 * Reads are one batched `RunViews` through the composer's provider: published non-template forms,
 * their active non-email links, the question rows to count, and the published versions (a form row
 * can say Published while no version is). Nothing is cached — the panel is opened briefly and the
 * lists are short-lived by nature. When the composer swaps `Provider`, the panel reloads through the
 * new one and discards anything the old one was still answering.
 *
 * Links that `/f/:slug` would refuse right now (scheduled, expired, at their cap, never provisioned,
 * or with no published version behind them) are listed DISABLED with the reason, so an author cannot
 * put a broken form on a live page and is not left wondering where an expected link went.
 */
import {
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  OnChanges,
  OnInit,
  SimpleChanges,
  inject,
} from '@angular/core';
import { RunView, type RunViewParams, type RunViewResult } from '@memberjunction/core';
import { RegisterClass } from '@memberjunction/global';

import { FORMS_ENTITY } from '../shared/entity-names';
import { failureMessage } from '../shared/failure-message';
import { FORMS_UI_PRIMITIVES, FORMS_UI_TOKENS } from '../shared/forms-ui';
import {
  BasePageWidgetConfigComponent,
  type MJFormsPageWidgetHeightMode,
  type MJFormsPageWidgetProps,
} from './base-page-widget-config.component';
import {
  BuildPageWidgetOptions,
  FilterPageWidgetOptions,
  PAGE_WIDGET_HEIGHT_MODES,
  PAGE_WIDGET_UNAVAILABLE_LABELS,
  ReadPageWidgetProps,
  ResolvePageWidgetSelection,
  WritePageWidgetProps,
  ToPageWidgetHeightMode,
  type MJFormsPageWidgetOption,
  type PageWidgetDistributionRow,
  type PageWidgetFormRow,
  type PageWidgetQuestionRow,
  type PageWidgetSelection,
  type PageWidgetVersionRow,
} from './page-widget-options';

/** ClassFactory key — must equal the widget type's `ConfigDriverClass`. */
export const MJ_FORMS_PAGE_WIDGET_CONFIG_CLASS = 'MJFormsPageWidgetConfig';

/** The four reads behind the picker, in the order {@link MJFormsPageWidgetConfigComponent} batches them. */
export const PAGE_WIDGET_PICKER_QUERIES: readonly RunViewParams[] = [
  {
    EntityName: FORMS_ENTITY.Form,
    ExtraFilter: "Status = 'Published' AND IsTemplate = 0",
    Fields: ['ID', 'Name', 'Description', 'Status', 'RenderMode'],
    OrderBy: 'Name ASC',
    ResultType: 'simple',
  },
  {
    EntityName: FORMS_ENTITY.FormDistribution,
    ExtraFilter: "Status = 'Active' AND IsActive = 1 AND ChannelType <> 'Email' AND Slug IS NOT NULL",
    // MagicLinkInviteID, never PublicLinkToken: the picker needs to know a credential exists, not read it.
    Fields: [
      'ID',
      'FormID',
      'Name',
      'Slug',
      'ChannelType',
      'Status',
      'ResponseCount',
      'MaxResponses',
      'OpenAt',
      'CloseAt',
      'MagicLinkInviteID',
    ],
    OrderBy: 'Name ASC',
    ResultType: 'simple',
  },
  {
    EntityName: FORMS_ENTITY.FormQuestion,
    Fields: ['ID', 'FormID'],
    ResultType: 'simple',
  },
  {
    EntityName: FORMS_ENTITY.FormVersion,
    ExtraFilter: "Status = 'Published'",
    Fields: ['ID', 'FormID'],
    ResultType: 'simple',
  },
];

/** The controls whose DOM ids are minted per instance. */
export type PageWidgetControl = 'search' | 'headline' | 'subheadline' | 'height';

/** Per-instance id counter, so two panels on one page never share an `id`. */
let nextInstanceNumber = 0;

/** Human labels for {@link MJFormsPageWidgetHeightMode}. */
const HEIGHT_MODE_LABELS: Record<MJFormsPageWidgetHeightMode, string> = {
  auto: 'Auto — grow with the form',
  compact: 'Compact',
  tall: 'Tall',
};

const COMPONENT_CSS = /* css */ `
:host { display: block; color: var(--mj-text-primary); font-size: var(--mjf-body); }
.pw { display: flex; flex-direction: column; gap: var(--mjf-gap); }
.pw-options { display: flex; flex-direction: column; gap: var(--mjf-gap-sm); max-height: 360px; overflow-y: auto; margin: 0; padding: 0; }
.pw-option { width: 100%; min-height: var(--mjf-tap); align-items: flex-start; text-align: left; font: inherit; cursor: pointer; }
.pw-option:focus-visible { outline: 2px solid var(--mjf-focus-ring); outline-offset: 2px; }
.pw-option:disabled { cursor: not-allowed; opacity: 0.7; }
.pw-option.is-selected {
  border-color: var(--mj-brand-primary);
  background: color-mix(in srgb, var(--mj-brand-primary) 8%, var(--mj-bg-surface));
  box-shadow: 0 0 0 1px var(--mj-brand-primary);
}
.pw-option-main { display: flex; flex-direction: column; gap: var(--mjf-gap-xs); min-width: 0; flex: 1 1 auto; }
.pw-option-title { font-weight: 600; color: var(--mj-text-primary); }
.pw-option-slug { font-family: var(--mj-font-family-mono, monospace); font-size: var(--mjf-meta); color: var(--mj-text-secondary); }
.pw-option-desc { font-size: var(--mjf-meta); color: var(--mj-text-muted); }
.pw-option-badges { display: flex; flex-wrap: wrap; gap: var(--mjf-gap-xs); justify-content: flex-end; }
.pw-check { color: var(--mj-brand-primary); }
.pw-fields { display: flex; flex-direction: column; gap: var(--mjf-gap-md); }
.pw-alert-body { display: flex; flex-direction: column; gap: var(--mjf-gap-sm); align-items: flex-start; }
.pw-notice {
  border-color: var(--mj-status-warning-border);
  background: var(--mj-status-warning-bg);
  color: var(--mj-status-warning-text);
}
`;

@RegisterClass(BasePageWidgetConfigComponent, MJ_FORMS_PAGE_WIDGET_CONFIG_CLASS)
@Component({
  selector: 'mjf-forms-page-widget-config',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: [FORMS_UI_TOKENS, FORMS_UI_PRIMITIVES, COMPONENT_CSS],
  template: `
    <div class="pw">
      <div class="mjf-field">
        <label class="mjf-field-label" [attr.for]="ControlId('search')">Published form</label>
        <div class="mjf-search">
          <i class="fa-solid fa-magnifying-glass" aria-hidden="true"></i>
          <input
            #searchInput
            [id]="ControlId('search')"
            class="mjf-input"
            type="search"
            placeholder="Search by form, link name or slug"
            [value]="SearchText"
            (input)="OnSearchInput(searchInput.value)"
          />
        </div>
      </div>

      @if (IsLoading) {
        <div class="mjf-state" role="status" aria-live="polite">
          <i class="fa-solid fa-spinner fa-spin" aria-hidden="true"></i> Loading published forms…
        </div>
      } @else if (ErrorMessage) {
        <div class="mjf-alert" role="alert">
          <i class="fa-solid fa-triangle-exclamation" aria-hidden="true"></i>
          <div class="pw-alert-body">
            <span>{{ ErrorMessage }}</span>
            <button type="button" class="mjf-btn mjf-btn--sm" (click)="Load()">Retry</button>
          </div>
        </div>
      } @else {
        @if (SelectionWarning) {
          <div class="mjf-alert pw-notice" role="alert">
            <i class="fa-solid fa-circle-exclamation" aria-hidden="true"></i>
            <span>{{ SelectionWarning }}</span>
          </div>
        }
        @if (Options.length === 0) {
          <div class="mjf-empty">
            <div class="mjf-empty-icon"><i class="fa-solid fa-clipboard-list" aria-hidden="true"></i></div>
            <div class="mjf-empty-title">No embeddable forms yet</div>
            <p class="mjf-empty-body">Publish a form and give it an active public link, then come back to place it on this page.</p>
          </div>
        } @else if (FilteredOptions.length === 0) {
          <div class="mjf-state" role="status">No published form matches “{{ SearchText }}”.</div>
        } @else {
          <div class="pw-options" role="group" aria-label="Published forms">
            @for (option of FilteredOptions; track option.Key) {
              <button
                type="button"
                class="mjf-row pw-option"
                [class.is-selected]="IsSelected(option)"
                [attr.aria-pressed]="IsSelected(option)"
                [disabled]="Readonly || !option.Available"
                (click)="SelectOption(option)"
              >
                <span class="pw-option-main">
                  <span class="pw-option-title mjf-truncate">{{ option.FormName }}</span>
                  <span class="pw-option-slug mjf-truncate">/f/{{ option.Slug }} · {{ option.DistributionName }}</span>
                  @if (option.FormDescription) {
                    <span class="pw-option-desc mjf-truncate">{{ option.FormDescription }}</span>
                  }
                </span>
                <span class="pw-option-badges">
                  <span class="mjf-badge">{{ option.QuestionCount }} {{ option.QuestionCount === 1 ? 'question' : 'questions' }}</span>
                  @if (option.Available) {
                    <span class="mjf-badge mjf-badge--success">{{ option.FormStatus }}</span>
                    <span class="mjf-badge mjf-badge--info">{{ option.DistributionStatus }}</span>
                  } @else {
                    <span class="mjf-badge mjf-badge--warning">{{ UnavailableLabel(option) }}</span>
                  }
                  @if (IsSelected(option)) {
                    <i class="fa-solid fa-circle-check pw-check" aria-hidden="true"></i>
                  }
                </span>
              </button>
            }
          </div>
        }
      }

      <div class="pw-fields">
        <div class="mjf-field">
          <label class="mjf-field-label" [attr.for]="ControlId('headline')">Headline</label>
          <input
            #headlineInput
            [id]="ControlId('headline')"
            class="mjf-input"
            type="text"
            maxlength="200"
            placeholder="Optional heading above the form"
            [value]="Current.Headline"
            [disabled]="Readonly"
            (input)="OnHeadlineInput(headlineInput.value)"
          />
        </div>
        <div class="mjf-field">
          <label class="mjf-field-label" [attr.for]="ControlId('subheadline')">Subheadline</label>
          <textarea
            #subheadlineInput
            [id]="ControlId('subheadline')"
            class="mjf-textarea"
            maxlength="600"
            placeholder="Optional introductory copy"
            [value]="Current.Subheadline"
            [disabled]="Readonly"
            (input)="OnSubheadlineInput(subheadlineInput.value)"
          ></textarea>
        </div>
        <div class="mjf-field">
          <label class="mjf-field-label" [attr.for]="ControlId('height')">Height</label>
          <select
            #heightSelect
            [id]="ControlId('height')"
            class="mjf-select"
            [value]="Current.HeightMode"
            [disabled]="Readonly"
            (change)="OnHeightModeChange(heightSelect.value)"
          >
            @for (mode of HeightModes; track mode) {
              <option [value]="mode" [selected]="mode === Current.HeightMode">{{ HeightModeLabel(mode) }}</option>
            }
          </select>
          <span class="mjf-field-hint">Auto resizes the frame to fit the form as the respondent moves through it.</span>
        </div>
      </div>
    </div>
  `,
})
export class MJFormsPageWidgetConfigComponent extends BasePageWidgetConfigComponent implements OnInit, OnChanges {
  private readonly cdr = inject(ChangeDetectorRef);
  private readonly idPrefix = `mjf-page-widget-${++nextInstanceNumber}`;
  private loadSequence = 0;
  private initialized = false;
  /** {@link Selection}, memoised on its three inputs — the template asks once per option per check. */
  private selectionCache: { options: MJFormsPageWidgetOption[]; slug: string; formId: string; result: PageWidgetSelection } | null = null;

  public IsLoading = false;
  public ErrorMessage = '';
  public Options: MJFormsPageWidgetOption[] = [];
  public SearchText = '';
  public readonly HeightModes = PAGE_WIDGET_HEIGHT_MODES;

  public ngOnInit(): void {
    this.initialized = true;
    void this.Load();
  }

  /**
   * A new `Provider` after init reloads through it. The first binding is left to `ngOnInit`, which
   * Angular runs after it, so the initial load happens once rather than twice.
   */
  public ngOnChanges(changes: SimpleChanges): void {
    const provider = changes['Provider'];
    if (!provider || provider.firstChange || !this.initialized) return;
    this.Options = [];
    this.ErrorMessage = '';
    void this.Load();
  }

  /** This instance's DOM id for `control` — unique per panel, so labels never bind to another panel's input. */
  public ControlId(control: PageWidgetControl): string {
    return `${this.idPrefix}-${control}`;
  }

  /** The block's props as the widget reads them. */
  public get Current(): MJFormsPageWidgetProps {
    return ReadPageWidgetProps(this.Props);
  }

  public get FilteredOptions(): MJFormsPageWidgetOption[] {
    return FilterPageWidgetOptions(this.Options, this.SearchText);
  }

  /** What the saved props resolve to against the loaded, eligible options. */
  public get Selection(): PageWidgetSelection {
    const current = this.Current;
    const cache = this.selectionCache;
    if (cache && cache.options === this.Options && cache.slug === current.FormSlug && cache.formId === current.FormID) {
      return cache.result;
    }
    const result = ResolvePageWidgetSelection(this.Options, current);
    this.selectionCache = { options: this.Options, slug: current.FormSlug, formId: current.FormID, result };
    return result;
  }

  /** The inline notice for a block that resolves to no eligible link, or `''` when there is nothing to say. */
  public get SelectionWarning(): string {
    if (this.IsLoading || this.ErrorMessage) return '';
    switch (this.Selection.Warning) {
      case 'ambiguous':
        return 'This form has more than one active link. Pick the specific link this page should embed.';
      case 'stale':
        return 'The form or link this section was set up with is no longer available — it may have been unpublished, closed, expired or deleted. Select an available link to keep this section working.';
      default:
        return '';
    }
  }

  public IsSelected(option: MJFormsPageWidgetOption): boolean {
    return this.Selection.SelectedKey === option.Key;
  }

  public UnavailableLabel(option: MJFormsPageWidgetOption): string {
    return option.UnavailableReason ? PAGE_WIDGET_UNAVAILABLE_LABELS[option.UnavailableReason] : '';
  }

  public HeightModeLabel(mode: MJFormsPageWidgetHeightMode): string {
    return HEIGHT_MODE_LABELS[mode];
  }

  /**
   * Load (or reload, from Retry or a `Provider` change) the embeddable forms in one batched round
   * trip. Each call supersedes every earlier one still in flight: their results are discarded.
   */
  public async Load(): Promise<void> {
    const sequence = ++this.loadSequence;
    this.IsLoading = true;
    this.ErrorMessage = '';
    this.cdr.markForCheck();
    try {
      const options = await this.fetchOptions();
      if (sequence !== this.loadSequence) return;
      this.Options = options;
    } catch (e) {
      if (sequence !== this.loadSequence) return;
      this.Options = [];
      this.ErrorMessage = failureMessage(e, 'Could not load published forms.');
    } finally {
      if (sequence === this.loadSequence) {
        this.IsLoading = false;
        this.cdr.markForCheck();
      }
    }
  }

  public OnSearchInput(value: string): void {
    this.SearchText = value;
    this.cdr.markForCheck();
  }

  public SelectOption(option: MJFormsPageWidgetOption): void {
    if (!option.Available) return;
    this.applyChange({ FormID: option.FormID, FormSlug: option.Slug });
  }

  public OnHeadlineInput(value: string): void {
    this.applyChange({ Headline: value });
  }

  public OnSubheadlineInput(value: string): void {
    this.applyChange({ Subheadline: value });
  }

  public OnHeightModeChange(value: string): void {
    this.applyChange({ HeightMode: ToPageWidgetHeightMode(value) });
  }

  /** Every edit goes through here, so `Readonly` is enforced in one place rather than per handler. */
  private applyChange(patch: Partial<MJFormsPageWidgetProps>): void {
    if (this.Readonly) return;
    const next = WritePageWidgetProps({ ...this.Current, ...patch });
    this.Props = next;
    this.PropsChange.emit(next);
    this.cdr.markForCheck();
  }

  private async fetchOptions(): Promise<MJFormsPageWidgetOption[]> {
    const rv = new RunView(this.Provider ?? undefined);
    const [formsRes, distributionsRes, questionsRes, versionsRes] = await rv.RunViews([...PAGE_WIDGET_PICKER_QUERIES]);
    const forms = rowsOf(formsRes as RunViewResult<PageWidgetFormRow> | undefined, 'forms');
    const distributions = rowsOf(distributionsRes as RunViewResult<PageWidgetDistributionRow> | undefined, 'public links');
    const questions = rowsOf(questionsRes as RunViewResult<PageWidgetQuestionRow> | undefined, 'questions');
    const versions = rowsOf(versionsRes as RunViewResult<PageWidgetVersionRow> | undefined, 'published versions');
    return BuildPageWidgetOptions(forms, distributions, questions, versions, new Date());
  }
}

/** A read's rows, or a thrown error naming what failed — a failed read is never an empty list. */
function rowsOf<T>(result: RunViewResult<T> | undefined, what: string): T[] {
  if (!result) {
    throw new Error(`The ${what} read returned no result.`);
  }
  if (!result.Success) {
    throw new Error(`Reading ${what} failed: ${result.ErrorMessage || 'unknown error'}`);
  }
  return result.Results ?? [];
}

/**
 * Tree-shaking retention helper so `@RegisterClass(BasePageWidgetConfigComponent, 'MJFormsPageWidgetConfig')`
 * survives production bundling — nothing else references the component class directly.
 */
export function LoadMJFormsPageWidgetConfig(): void {
  void MJFormsPageWidgetConfigComponent;
}
