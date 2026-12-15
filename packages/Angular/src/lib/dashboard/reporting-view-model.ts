/**
 * The reporting dashboard's presentation logic, kept Angular-free so it is testable.
 *
 * Everything here answers a question the READER has, not one the data has: "is this form
 * still alive?", "is that drop-off worth my attention?", "how many of the people who
 * started actually finished?". The service layer builds the numbers; this decides what
 * they mean and how they read.
 *
 * The dashboard component holds selection state and calls these; nothing here reads data,
 * calls `Date.now()` (the clock is always passed in) or touches the DOM.
 */
import { OFF_LIST_LABEL } from '@mj-biz-apps/forms-entities';
import type { DistributionBucket, FormSummaryStats, MatrixCellCount, ReportableForm } from './models/reporting.model';

/** A segment of a proportional bar: a share of a whole, with the role that colours it. */
export interface ProportionSegment {  // case-violation-ok-legacy-back-compat: Legacy exported type contract (>14d) — renaming breaks consumers
  label: string;
  count: number;
  /** Share of the whole, 0..1. */
  fraction: number;
  /** A `mjf-viz-*` role class — meaning, not a rotation position. */
  vizClass: string;
}

/** The cross-form line the dashboard header carries. */
export interface PortfolioSummary {  // case-violation-ok-legacy-back-compat: Legacy exported type contract (>14d) — renaming breaks consumers
  formCount: number;
  responseCount: number;
}

/**
 * How loudly a funnel step's drop-off should be called out.
 *
 * Three levels rather than a number on every step, because a page that loses 4% of
 * readers is normal attrition and marking it "drop-off" in warning orange teaches the
 * reader to ignore the colour by the third step. Only `severe` gets the warning hue; the
 * rest state the figure plainly or say nothing at all.
 */
export type DropOffSeverity = 'none' | 'notable' | 'severe';

/** Below this, a step's loss is ordinary attrition and goes unremarked. */
const DROPOFF_NOTABLE = 0.15;
/** At or above this, a step is losing so many people it is the story of the funnel. */
const DROPOFF_SEVERE = 0.35;

export function dropOffSeverity(fraction: number): DropOffSeverity {  // case-violation-ok-legacy-back-compat: Legacy public API (>14d) — preserved for backwards compatibility
  if (!Number.isFinite(fraction) || fraction < DROPOFF_NOTABLE) return 'none';
  return fraction >= DROPOFF_SEVERE ? 'severe' : 'notable';
}

/**
 * "2 hours ago" for a timestamp, falling back to a date once relative time stops being
 * the more useful reading.
 *
 * Recency is the single fact that tells a form owner whether a form is still collecting,
 * and a bare `3/14/2026` makes them do the subtraction. Past about a week the relative
 * form loses to the absolute one ("47 days ago" is worse than the date), so it switches.
 *
 * `now` is a parameter, not `Date.now()`, so the boundaries are testable and so a caller
 * that renders a list of these can hold one clock for all of them rather than letting
 * rows disagree about what "now" was.
 */
export function relativeTime(when: Date | null, now: Date): string {  // case-violation-ok-legacy-back-compat: Legacy public API (>14d) — preserved for backwards compatibility
  if (!when) return '—';
  const seconds = (now.getTime() - when.getTime()) / 1000;
  // A timestamp in the future is clock skew between the browser and the server, not a
  // prediction. Reading it as "in 3 minutes" would be a bug report; "just now" is true
  // enough and is what the reader means by it.
  if (seconds < 60) return 'just now';
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return plural(minutes, 'minute') + ' ago';
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return plural(hours, 'hour') + ' ago';
  const days = Math.floor(hours / 24);
  if (days < 7) return plural(days, 'day') + ' ago';
  return when.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
}

/**
 * A duration as the coarsest unit that still says something — "45s", "2m 30s", "1h 12m".
 *
 * Two units, never three: the reader is judging whether a form is quick or a slog, and
 * the seconds on a 71-minute average are noise dressed as precision.
 */
export function formatDuration(seconds: number | null): string {  // case-violation-ok-legacy-back-compat: Legacy public API (>14d) — preserved for backwards compatibility
  if (seconds === null || !Number.isFinite(seconds) || seconds < 0) return '—';
  // Round ONCE, up front, then divide the whole number into units.
  //
  // Rounding the leftover independently of the units above it is what produced "1m 60s" and
  // "59m 60s": 119.6s floors to 1 minute, and its 59.6s remainder rounds to 60 — a remainder
  // that has already been counted. The median of two durations is fractional whenever they
  // differ by an odd number of seconds, so this was not a rare input.
  const total = Math.round(seconds);
  if (total < 60) return `${total}s`;
  const totalMinutes = Math.floor(total / 60);
  if (totalMinutes < 60) {
    const rest = total % 60;
    return rest > 0 ? `${totalMinutes}m ${rest}s` : `${totalMinutes}m`;
  }
  const hours = Math.floor(totalMinutes / 60);
  const restMinutes = totalMinutes % 60;
  return restMinutes > 0 ? `${hours}h ${restMinutes}m` : `${hours}h`;
}

/** A fraction as a whole-number percent. */
export function percent(fraction: number): string {  // case-violation-ok-legacy-back-compat: Legacy public API (>14d) — preserved for backwards compatibility
  if (!Number.isFinite(fraction)) return '—';
  return `${Math.round(fraction * 100)}%`;
}

/**
 * The completion bar's segments: what became of everyone who started this form.
 *
 * A percentage tells you the ratio; the bar tells you the size of the group it is a ratio
 * OF, which is the part that decides whether 60% is a problem or a rounding error on five
 * responses. Three outcomes, kept apart because they mean different things: finished, still
 * unfinished (an abandoned or in-progress autosave), and screened out by a knockout question —
 * which is the form working as designed, not a leak, so it takes the neutral hue rather than
 * the caution one. Zero-count segments are dropped so a form nobody abandoned renders as one
 * unbroken bar rather than a bar with an invisible sliver claiming a category.
 */
export function completionSegments(stats: FormSummaryStats): ProportionSegment[] {  // case-violation-ok-legacy-back-compat: Legacy public API (>14d) — preserved for backwards compatibility
  const started = stats.completeResponses + stats.partialResponses + stats.disqualifiedResponses;
  if (started === 0) return [];
  const segments: ProportionSegment[] = [
    {
      label: 'Completed',
      count: stats.completeResponses,
      fraction: stats.completeResponses / started,
      vizClass: 'mjf-viz-positive',
    },
    {
      label: 'Started, not finished',
      count: stats.partialResponses,
      fraction: stats.partialResponses / started,
      vizClass: 'mjf-viz-caution',
    },
    {
      label: 'Screened out',
      count: stats.disqualifiedResponses,
      fraction: stats.disqualifiedResponses / started,
      vizClass: 'mjf-viz-neutral',
    },
  ];
  return segments.filter((s) => s.count > 0);
}

/** Whether a bucket is the server's fold of answers outside the question's options. */
export function isOffListLabel(label: string): boolean {  // case-violation-ok-legacy-back-compat: Legacy public API (>14d) — preserved for backwards compatibility
  return label === OFF_LIST_LABEL;
}

/** A Matrix question's counts as a grid: one row per row option, one column per column option. */
export interface MatrixGrid {  // case-violation-ok-legacy-back-compat: Legacy exported type contract (>14d) — renaming breaks consumers
  columns: string[];
  rows: { label: string; counts: number[]; total: number }[];
}

/**
 * Lays a Matrix question's cell counts out as rows × columns, in the order the server sent them
 * (option order, with any "Other (not an option)" row or column last).
 *
 * A row or column whose every count is zero is dropped when it is the off-list fold — that label
 * exists to catch values a client sent outside the options, and an empty one says nothing — but an
 * AUTHORED row or column with no answers stays: "nobody chose Poor for Food" is a finding.
 */
export function matrixGrid(cells: readonly MatrixCellCount[]): MatrixGrid {  // case-violation-ok-legacy-back-compat: Legacy public API (>14d) — preserved for backwards compatibility
  const columns: string[] = [];
  const rowLabels: string[] = [];
  const counts = new Map<string, number>();
  for (const cell of cells) {
    if (!columns.includes(cell.columnLabel)) columns.push(cell.columnLabel);
    if (!rowLabels.includes(cell.rowLabel)) rowLabels.push(cell.rowLabel);
    counts.set(`${cell.rowLabel}\u0000${cell.columnLabel}`, cell.count);
  }
  const countOf = (row: string, column: string): number => counts.get(`${row}\u0000${column}`) ?? 0;
  const keptColumns = columns.filter((c) => !isOffListLabel(c) || rowLabels.some((r) => countOf(r, c) > 0));
  const rows = rowLabels
    .map((label) => {
      const rowCounts = keptColumns.map((c) => countOf(label, c));
      return { label, counts: rowCounts, total: rowCounts.reduce((sum, n) => sum + n, 0) };
    })
    .filter((row) => !isOffListLabel(row.label) || row.total > 0);
  return { columns: keptColumns, rows };
}

/**
 * NPS segments in promoter → passive → detractor order.
 *
 * Deliberately not sorted by size: NPS is a SCALE, and reordering its three bands by
 * count destroys the only thing the bar is for — seeing where the mass sits along it.
 */
export function npsSegments(segments: {  // case-violation-ok-legacy-back-compat: Legacy public API (>14d) — preserved for backwards compatibility
  promoters: number;
  passives: number;
  detractors: number;
}): ProportionSegment[] {
  const total = segments.promoters + segments.passives + segments.detractors;
  if (total === 0) return [];
  return [
    { label: 'Promoters', count: segments.promoters, fraction: segments.promoters / total, vizClass: 'mjf-viz-positive' },
    { label: 'Passives', count: segments.passives, fraction: segments.passives / total, vizClass: 'mjf-viz-neutral' },
    { label: 'Detractors', count: segments.detractors, fraction: segments.detractors / total, vizClass: 'mjf-viz-negative' },
  ].filter((s) => s.count > 0);
}

/**
 * A Yes/No split as a two-part bar.
 *
 * Yes/No is not a categorical distribution and must not be coloured like one: the two
 * answers MEAN something, so they take the positive and neutral roles rather than the
 * first two hues of the rotation. Colouring "No" a cheerful green because it happened to
 * sort first is the failure this exists to prevent.
 *
 * "No" is neutral, not negative. Declining a question is an answer, not a fault, and the
 * warning hue is reserved for the funnel losses that actually need acting on.
 */
export function booleanSegments(buckets: readonly DistributionBucket[]): ProportionSegment[] {  // case-violation-ok-legacy-back-compat: Legacy public API (>14d) — preserved for backwards compatibility
  const roleFor = (label: string): string =>
    label.trim().toLowerCase() === 'yes' ? 'mjf-viz-positive' : 'mjf-viz-neutral';
  return buckets
    .filter((b) => b.count > 0)
    .map((b) => ({ label: b.label, count: b.count, fraction: b.fraction, vizClass: roleFor(b.label) }));
}

/**
 * A consent question read as an acceptance RATE, not as an opinion split.
 *
 * Checkbox and Legal store the same boolean YesNo does, and the previous view rendered all
 * three identically. Nobody reads a terms box as a fifty-fifty preference: the question is
 * "did they agree", the answer is a percentage, and on a legal question it is usually the
 * only number on the page anyone has to act on. Returns null when nobody answered, so the
 * card says so rather than reporting 0% agreement.
 */
export function consentRate(buckets: readonly DistributionBucket[]): number | null {  // case-violation-ok-legacy-back-compat: Legacy public API (>14d) — preserved for backwards compatibility
  let accepted = 0;
  let total = 0;
  // Whether these buckets are a yes/no split at all, rather than assuming it. `booleanBuckets`
  // is the only producer today and always labels them Yes and No — but if that ever changes,
  // an unrecognised label would silently make `accepted` zero and publish "0% accepted",
  // which reads as "nobody agreed to the terms". That is an alarming, actionable claim to
  // manufacture out of a label mismatch, so an unrecognised shape reports NO rate instead.
  let recognised = false;
  for (const b of buckets) {
    total += b.count;
    const label = b.label.trim().toLowerCase();
    if (label === 'yes') {
      recognised = true;
      accepted += b.count;
    } else if (label === 'no') {
      recognised = true;
    }
  }
  return recognised && total > 0 ? accepted / total : null;
}

/**
 * A consent split, coloured by whether agreement was given.
 *
 * Declining is `negative` here where a plain "No" is `neutral` elsewhere — on a consent
 * question a decline genuinely is the adverse outcome, and it is usually the row someone
 * needs to find.
 */
export function consentSegments(buckets: readonly DistributionBucket[]): ProportionSegment[] {  // case-violation-ok-legacy-back-compat: Legacy public API (>14d) — preserved for backwards compatibility
  return buckets
    .filter((b) => b.count > 0)
    .map((b) => {
      const accepted = b.label.trim().toLowerCase() === 'yes';
      return {
        label: accepted ? 'Accepted' : 'Declined',
        count: b.count,
        fraction: b.fraction,
        vizClass: accepted ? 'mjf-viz-positive' : 'mjf-viz-negative',
      };
    });
}

/**
 * How many of the form's responses answered a given question, 0..1.
 *
 * The question-level signal the dashboard never had: a distribution can look healthy while
 * two thirds of respondents skipped the question entirely, and the bars — which are
 * fractions of the people who DID answer — cannot show that. Null when there is nothing to
 * divide by, so the card omits the line rather than printing a confident 0%.
 */
export function answerRate(answeredCount: number, totalResponses: number): number | null {  // case-violation-ok-legacy-back-compat: Legacy public API (>14d) — preserved for backwards compatibility
  if (totalResponses <= 0) return null;
  return Math.min(1, answeredCount / totalResponses);
}

/**
 * The order forms appear in the rail, and therefore which one opens by default.
 *
 * Busiest first, ties broken by name. The picker this replaced was alphabetical, so the
 * dashboard opened on whatever form happened to start with an "A" — usually one with no
 * responses, which made the first thing anyone saw an empty report. The form with the most
 * responses is the one a responses dashboard is most likely to be about, and the rail's
 * search covers the case where the reader already knows which form they want.
 *
 * Sorts a copy: the service's result is shared with the picker's own state.
 */
export function sortFormsForRail(forms: readonly ReportableForm[]): ReportableForm[] {  // case-violation-ok-legacy-back-compat: Legacy public API (>14d) — preserved for backwards compatibility
  return [...forms].sort(
    (a, b) => b.responseCount - a.responseCount || a.name.localeCompare(b.name),
  );
}

/** Totals across every reportable form — the header's one-line state of the world. */
export function portfolioSummary(forms: readonly ReportableForm[]): PortfolioSummary {  // case-violation-ok-legacy-back-compat: Legacy public API (>14d) — preserved for backwards compatibility
  return {
    formCount: forms.length,
    responseCount: forms.reduce((sum, f) => sum + f.responseCount, 0),
  };
}

/** What the report pane shows before a form is picked. */
export type RailState = 'loading' | 'failed' | 'empty' | 'ready';

/**
 * `failed` is its own state because a load that fails with no list to show would otherwise read
 * as "nothing published yet" — a claim about the data the page cannot make. A list already on
 * screen wins: a failed reload keeps it usable (the rail is drawn from it either way), and the
 * error banner in the ready pane reports the failure.
 */
export function railState(loading: boolean, loadError: string | null, formCount: number): RailState {  // case-violation-ok-legacy-back-compat: Legacy public API (>14d) — preserved for backwards compatibility
  if (loading) return 'loading';
  if (formCount > 0) return 'ready';
  return loadError !== null ? 'failed' : 'empty';
}

/** What the report pane shows for the selected form. `none`: no form selected or nothing read yet. */
export type ReportState = 'loading' | 'failed' | 'unavailable' | 'empty' | 'ready' | 'none';

export interface ReportStateInput {  // case-violation-ok-legacy-back-compat: Legacy exported type contract (>14d) — renaming breaks consumers
  loading: boolean;
  failed: boolean;
  /** Why the summary is refused to this reader, or null. */
  unavailable: string | null;
  hasReport: boolean;
  hasResponses: boolean;
}

/**
 * `failed` is its own state so the pane keeps a way out: without it a failed read left the pane
 * blank once the banner was dismissed. It outranks a refusal because a refusal left over from an
 * earlier form says nothing about the form whose read just failed.
 */
export function reportState(s: ReportStateInput): ReportState {  // case-violation-ok-legacy-back-compat: Legacy public API (>14d) — preserved for backwards compatibility
  if (s.loading) return 'loading';
  if (s.failed) return 'failed';
  if (s.unavailable !== null) return 'unavailable';
  if (!s.hasReport) return 'none';
  return s.hasResponses ? 'ready' : 'empty';
}

/** "12 forms · 1,204 responses" — or, with no list after a failed load, no totals rather than zeros. */
export function portfolioLine(forms: readonly ReportableForm[], loadError: string | null): string {  // case-violation-ok-legacy-back-compat: Legacy public API (>14d) — preserved for backwards compatibility
  if (forms.length === 0 && loadError !== null) return 'Forms could not be loaded';
  const { formCount, responseCount } = portfolioSummary(forms);
  return `${plural(formCount, 'form')} · ${plural(responseCount, 'response')}`;
}

/**
 * The rail's search. Matches on name only — the rail shows nothing else to match against,
 * and a hit the reader cannot see the reason for is worse than a miss.
 */
export function filterForms(forms: readonly ReportableForm[], query: string): ReportableForm[] {  // case-violation-ok-legacy-back-compat: Legacy public API (>14d) — preserved for backwards compatibility
  const needle = query.trim().toLowerCase();
  if (!needle) return [...forms];
  return forms.filter((f) => f.name.toLowerCase().includes(needle));
}

/** "1 response" / "12 responses". */
export function plural(count: number, one: string, many = `${one}s`): string {  // case-violation-ok-legacy-back-compat: Legacy public API (>14d) — preserved for backwards compatibility
  return `${count} ${count === 1 ? one : many}`;
}
