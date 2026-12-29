/**
 * The Page Composer picker's view model, as pure functions: which published forms can be embedded,
 * through which public link, and what a selection writes into the block's props.
 *
 * Kept out of the component so every decision here is testable without Angular — and so the rule for
 * "what may be embedded" lives in one place rather than in a template condition.
 */
import type {
  mjBizAppsFormsFormDistributionEntityType,
  mjBizAppsFormsFormEntityType,
  mjBizAppsFormsFormQuestionEntityType,
  mjBizAppsFormsFormVersionEntityType,
} from '@mj-biz-apps/forms-entities';

import { toDate } from '../shared/runview-dates';

import type {
  MJFormsPageWidgetHeightMode,
  MJFormsPageWidgetProps,
  PageWidgetJsonObject,
} from './base-page-widget-config.component';

/** `MJ_BizApps_Forms: Forms` projection the picker reads (`ResultType: 'simple'`). */
export type PageWidgetFormRow = Pick<mjBizAppsFormsFormEntityType, 'ID' | 'Name' | 'Description' | 'Status' | 'RenderMode'>;

/**
 * `MJ_BizApps_Forms: Form Distributions` projection the picker reads.
 *
 * `MagicLinkInviteID` — never `PublicLinkToken` — is what says the link has been provisioned: the
 * picker needs to know THAT a credential exists, and has no business reading the credential itself.
 * The two datetimes accept a string too, because a `'simple'` read over GraphQL returns them as one.
 */
export interface PageWidgetDistributionRow
  extends Pick<
    mjBizAppsFormsFormDistributionEntityType,
    'ID' | 'FormID' | 'Name' | 'Slug' | 'ChannelType' | 'Status' | 'ResponseCount' | 'MaxResponses' | 'MagicLinkInviteID'
  > {
  OpenAt: Date | string | null;
  CloseAt: Date | string | null;
}

/** `MJ_BizApps_Forms: Form Versions` projection — published versions only, to know which forms have one. */
export type PageWidgetVersionRow = Pick<mjBizAppsFormsFormVersionEntityType, 'ID' | 'FormID'>;

/**
 * Why a link cannot be embedded right now. Each one is a reason `/f/:slug` would refuse the
 * respondent, so offering the link would put a broken form on a live page.
 */
export type PageWidgetUnavailableReason = 'unpublished' | 'pending' | 'expired' | 'scheduled' | 'full';

/** Badge text for each {@link PageWidgetUnavailableReason}. */
export const PAGE_WIDGET_UNAVAILABLE_LABELS: Readonly<Record<PageWidgetUnavailableReason, string>> = {
  unpublished: 'No published version',
  pending: 'Link pending',
  expired: 'Expired',
  scheduled: 'Scheduled',
  full: 'Response limit reached',
};

/** `MJ_BizApps_Forms: Form Questions` projection the picker counts. */
export type PageWidgetQuestionRow = Pick<mjBizAppsFormsFormQuestionEntityType, 'ID' | 'FormID'>;

/** One embeddable choice: a published form reached through one active public link. */
export interface MJFormsPageWidgetOption {
  /** Unique per option — the distribution id, normalised. */
  Key: string;
  FormID: string;
  FormName: string;
  FormDescription: string;
  FormStatus: PageWidgetFormRow['Status'];
  DistributionID: string;
  DistributionName: string;
  DistributionStatus: PageWidgetDistributionRow['Status'];
  ChannelType: PageWidgetDistributionRow['ChannelType'];
  Slug: string;
  QuestionCount: number;
  ResponseCount: number;
  /** Whether `/f/<Slug>` would accept a respondent right now. Unavailable options render disabled. */
  Available: boolean;
  /** Why not, when {@link Available} is false; `null` otherwise. */
  UnavailableReason: PageWidgetUnavailableReason | null;
}

/** What the block's saved props resolve to against the loaded options. */
export interface PageWidgetSelection {
  /** The {@link MJFormsPageWidgetOption.Key} the block points at, or `null`. */
  SelectedKey: string | null;
  /**
   * `ambiguous` — an id-only block whose form has several eligible links, so which one is unknown.
   * `stale` — the block names a form or link that is not among the eligible options any more.
   */
  Warning: 'ambiguous' | 'stale' | null;
}

/** The height modes the widget supports, in the order the picker offers them. */
export const PAGE_WIDGET_HEIGHT_MODES: readonly MJFormsPageWidgetHeightMode[] = ['auto', 'compact', 'tall'];

/**
 * A UUID as one spelling. SQL Server returns uppercase, ids minted in the browser are lowercase, and
 * the two meet in every join here — compared raw, a form would find none of its own links.
 */
export function NormalizePageWidgetId(id: string | null | undefined): string {
  return (id ?? '').trim().toLowerCase();
}

/** Questions per form, keyed by normalised form id. */
export function CountQuestionsByForm(questions: readonly PageWidgetQuestionRow[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const q of questions) {
    const key = NormalizePageWidgetId(q.FormID);
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return counts;
}

/**
 * Join published forms to their active public links. A form with no such link cannot be embedded and
 * yields nothing; a form with several yields one option per link, so the author picks which link —
 * and therefore which response count and which `AllowedOrigins` — the page uses.
 *
 * Links that exist but would be refused right now (see {@link PageWidgetAvailabilityOf}) are still
 * returned, marked unavailable, so the author sees WHY a link they expected is not selectable.
 */
export function BuildPageWidgetOptions(
  forms: readonly PageWidgetFormRow[],
  distributions: readonly PageWidgetDistributionRow[],
  questions: readonly PageWidgetQuestionRow[],
  publishedVersions: readonly PageWidgetVersionRow[],
  now: Date = new Date(),
): MJFormsPageWidgetOption[] {
  const formsById = new Map(forms.map((f) => [NormalizePageWidgetId(f.ID), f]));
  const questionCounts = CountQuestionsByForm(questions);
  const published = new Set(publishedVersions.map((v) => NormalizePageWidgetId(v.FormID)));
  const options: MJFormsPageWidgetOption[] = [];
  for (const d of distributions) {
    const formKey = NormalizePageWidgetId(d.FormID);
    const form = formsById.get(formKey);
    const slug = (d.Slug ?? '').trim();
    if (!form || !slug) {
      continue;
    }
    const reason = PageWidgetAvailabilityOf(d, published.has(formKey), now);
    options.push(toOption(form, d, slug, questionCounts.get(formKey) ?? 0, reason));
  }
  return options.sort(compareOptions);
}

/**
 * Why `/f/:slug` would refuse this link at `now`, or `null` when it would serve it.
 *
 * The same facts the Distribute tab's `shareState` (`builder/share-state.ts`) and the server's
 * submit gates read — the read already excluded paused/closed links, so what is left is: no
 * published version to serve, no provisioned credential (`MagicLinkInviteID`), a passed closing
 * date, a future opening date, and a reached response cap. Ordered most-fundamental first, so the
 * badge names the thing the author must fix before anything else matters.
 */
export function PageWidgetAvailabilityOf(
  d: Pick<PageWidgetDistributionRow, 'OpenAt' | 'CloseAt' | 'MaxResponses' | 'ResponseCount' | 'MagicLinkInviteID'>,
  hasPublishedVersion: boolean,
  now: Date,
): PageWidgetUnavailableReason | null {
  if (!hasPublishedVersion) return 'unpublished';
  if (!d.MagicLinkInviteID) return 'pending';
  const closeAt = toDate(d.CloseAt);
  if (closeAt && closeAt.getTime() <= now.getTime()) return 'expired';
  const openAt = toDate(d.OpenAt);
  if (openAt && openAt.getTime() > now.getTime()) return 'scheduled';
  // `!= null`, as in share-state: a missing cell can reach JS as `undefined`.
  if (d.MaxResponses != null && d.ResponseCount >= d.MaxResponses) return 'full';
  return null;
}

function toOption(
  form: PageWidgetFormRow,
  d: PageWidgetDistributionRow,
  slug: string,
  questionCount: number,
  reason: PageWidgetUnavailableReason | null,
): MJFormsPageWidgetOption {
  return {
    Key: NormalizePageWidgetId(d.ID),
    FormID: form.ID,
    FormName: form.Name,
    FormDescription: form.Description ?? '',
    FormStatus: form.Status,
    DistributionID: d.ID,
    DistributionName: d.Name,
    DistributionStatus: d.Status,
    ChannelType: d.ChannelType,
    Slug: slug,
    QuestionCount: questionCount,
    ResponseCount: d.ResponseCount,
    Available: reason === null,
    UnavailableReason: reason,
  };
}

function compareOptions(a: MJFormsPageWidgetOption, b: MJFormsPageWidgetOption): number {
  return a.FormName.localeCompare(b.FormName) || a.DistributionName.localeCompare(b.DistributionName);
}

/** Options whose form name, description, link name or slug contains every word of `query`. */
export function FilterPageWidgetOptions(
  options: readonly MJFormsPageWidgetOption[],
  query: string,
): MJFormsPageWidgetOption[] {
  const words = query.trim().toLowerCase().split(/\s+/).filter((w) => w.length > 0);
  if (words.length === 0) {
    return [...options];
  }
  return options.filter((o) => {
    const haystack = [o.FormName, o.FormDescription, o.DistributionName, o.Slug].join(' ').toLowerCase();
    return words.every((w) => haystack.includes(w));
  });
}

/**
 * Which option the block points at, judged against ELIGIBLE (available) options only.
 *
 * The slug is what the page actually embeds, so when the block has one it decides. An id-only block
 * (from an older editor) resolves only when its form has exactly one eligible link; with two or more
 * the link the page would use is unknowable, so nothing is selected and the author is asked to pick.
 * A block naming something that is no longer eligible — unpublished, closed, expired, deleted — is
 * reported `stale` rather than silently shown as unconfigured.
 */
export function ResolvePageWidgetSelection(
  options: readonly MJFormsPageWidgetOption[],
  props: MJFormsPageWidgetProps,
): PageWidgetSelection {
  const eligible = options.filter((o) => o.Available);
  if (props.FormSlug) {
    const slug = props.FormSlug.toLowerCase();
    const match = eligible.find((o) => o.Slug.toLowerCase() === slug);
    return match ? { SelectedKey: match.Key, Warning: null } : { SelectedKey: null, Warning: 'stale' };
  }
  if (!props.FormID) {
    return { SelectedKey: null, Warning: null };
  }
  const formId = NormalizePageWidgetId(props.FormID);
  const matches = eligible.filter((o) => NormalizePageWidgetId(o.FormID) === formId);
  if (matches.length === 1) return { SelectedKey: matches[0].Key, Warning: null };
  return { SelectedKey: null, Warning: matches.length === 0 ? 'stale' : 'ambiguous' };
}

/** Read the widget's props out of a block's raw JSON, defaulting anything absent or mistyped. */
export function ReadPageWidgetProps(raw: PageWidgetJsonObject | null | undefined): MJFormsPageWidgetProps {
  const source = raw ?? {};
  const props: MJFormsPageWidgetProps = {
    FormID: stringProp(source, 'FormID'),
    FormSlug: stringProp(source, 'FormSlug'),
    Headline: stringProp(source, 'Headline'),
    Subheadline: stringProp(source, 'Subheadline'),
    HeightMode: ToPageWidgetHeightMode(source['HeightMode']),
  };
  const apiBaseUrl = stringProp(source, 'ApiBaseUrl');
  if (apiBaseUrl) {
    props.ApiBaseUrl = apiBaseUrl;
  }
  return props;
}

/** The block's complete next props: exactly the widget's own keys, with `ApiBaseUrl` only when set. */
export function WritePageWidgetProps(props: MJFormsPageWidgetProps): PageWidgetJsonObject {
  const out: PageWidgetJsonObject = {
    FormID: props.FormID,
    FormSlug: props.FormSlug,
    Headline: props.Headline,
    Subheadline: props.Subheadline,
    HeightMode: props.HeightMode,
  };
  if (props.ApiBaseUrl) {
    out['ApiBaseUrl'] = props.ApiBaseUrl;
  }
  return out;
}

/** Narrow an arbitrary value to a supported height mode, defaulting to `'auto'`. */
export function ToPageWidgetHeightMode(value: PageWidgetJsonObject[string] | undefined): MJFormsPageWidgetHeightMode {
  return value === 'compact' || value === 'tall' ? value : 'auto';
}

function stringProp(source: PageWidgetJsonObject, key: string): string {
  const value = source[key];
  return typeof value === 'string' ? value : '';
}
