/**
 * Pure mapping from a {@link RedeemFailureReason} to a respondent-facing error message + HTTP
 * status. Kept in its own dependency-free module (no `@memberjunction/server` import) so it is
 * unit-testable without booting server config.
 */
import { renderRespondentHostErrorPage } from './host-page.js';
import type { RedeemFailureReason } from './redeem.service.js';

/** A respondent-facing error message + HTTP status for a redeem failure. */
export interface RedeemErrorView {  // case-violation-ok-legacy-back-compat: Legacy exported type contract (>14d) — renaming breaks consumers
  status: number;
  message: string;
  /** `Retry-After` header value, when the refusal is temporary and the door knows until when. */
  retryAfter?: string;
  /**
   * The page's `<title>`, when the default "Form unavailable" would be untrue. Undefined means the
   * default is right. The title is the browser tab, the bookmark and the link preview, so a form
   * that merely has not started yet must not be announced there as unavailable — the same mistake
   * the 410 wording fix removed one layer down (bizapps-forms#118).
   */
  title?: string;
  /**
   * How the page should carry the sentence. `'notice'` for the two refusals that are not failures —
   * a form awaiting publication or its opening date is not broken, and painting either in error red
   * and announcing it with `role="alert"` contradicts the page's own title. Default `'error'`.
   */
  tone?: RespondentErrorTone;
}

/** Whether a refusal is a failure or merely news. See {@link RedeemErrorView.tone}. */
export type RespondentErrorTone = 'error' | 'notice';

/**
 * The reason-specific facts a view may name. One named bag rather than a growing positional list:
 * each field belongs to exactly one reason, and `RedeemOutcome` satisfies this shape structurally,
 * so the route hands over the whole outcome instead of picking fields out of it.
 */
export interface RedeemFailureDetails {  // case-violation-ok-legacy-back-compat: Legacy exported type contract (>14d) — renaming breaks consumers
  /** When the link opens — `distribution-not-yet-open` only. */
  opensAt?: Date;
  /** Seconds until the caller's budget refills — `rate-limited` only. */
  retryAfterSeconds?: number;
}

/**
 * Map a typed redeem failure to a friendly message + the right HTTP status.
 *
 * @param details The reason-specific facts this refusal can name. A `RedeemOutcome` satisfies it.
 * @param now Injected rather than read inside, so "is this opening time still ahead of us" is a
 *   testable decision instead of a hidden clock.
 */
export function redeemFailureToView(  // case-violation-ok-legacy-back-compat: Legacy public API (>14d) — preserved for backwards compatibility
  reason: RedeemFailureReason,
  details: RedeemFailureDetails = {},
  now: Date = new Date(),
): RedeemErrorView {
  switch (reason) {
    case 'distribution-not-found':
      return { status: 404, message: 'This form link was not found. Please check the link and try again.' };
    // Not 410: a form that opens on schedule has not been removed, and "no longer accepting
    // responses" told the holder the opposite of the truth (bizapps-forms#118). 503 + Retry-After
    // is the standard "not now, and here is when" — a monitor records a temporary condition, and
    // the copy names the time so the person can actually come back.
    case 'distribution-not-yet-open':
      return notYetOpenView(details.opensAt, now);
    case 'distribution-closed':
      return { status: 410, message: 'This form is no longer accepting responses.' };
    // Same 410 as 'closed' — the resource really is gone either way — but a different sentence.
    // "Closed" invites the reader to come back or ask for it to be reopened; a form that has had
    // every response it asked for has not been withdrawn, and saying so is the difference between
    // a respondent thinking they were unlucky and thinking something is broken.
    case 'distribution-full':
      return { status: 410, message: 'This form has reached its response limit and is no longer accepting responses.' };
    // Sharing a link before publishing is an ordinary authoring mistake, so say that — not "not
    // available" plus a retry that can never succeed. 409 like `no-token` below: the link exists,
    // nothing is behind it yet, and only the author can change that. Not 404 (the author testing
    // their own link must not be told it does not exist) and not 410 (nothing was removed).
    case 'form-unpublished':
      return {
        status: 409,
        title: 'Form not published yet',
        tone: 'notice',
        message: "This form hasn't been published yet. If you were sent this link, its author still needs to publish the form.",
      };
    case 'no-token':
      return { status: 409, message: 'This form link is not ready yet. Please try again later.' };
    // 502 says "the upstream server is broken". The truth is "this network asked more times in a
    // minute than the cap allows" — and the cap is keyed by IP, so the people who hit it are a
    // classroom, an office behind NAT or a conference wifi, not attackers (bizapps-forms#139).
    // 429 + Retry-After is what browsers, CDNs, monitors and humans already understand.
    case 'rate-limited':
      return rateLimitedView(details.retryAfterSeconds);
    // All three keep the generic 502. They are apart so the operator's LOG can tell an unreachable
    // endpoint from a refusal (bizapps-forms#140) — telling the RESPONDENT apart is a separate
    // decision, and the one case where it was worth making is the `rate-limited` arm above, which
    // was split out on its own evidence. Nothing below is something a respondent can act on: the
    // door could not ask, or core said no. Same sentence, same status, three different log lines.
    case 'redeem-failed':
    case 'redeem-unreachable':
    case 'redeem-refused':
      return redeemFailedView();
    default:
      // A reason with no `case` above is a decision nobody made. The assignment fails the BUILD so
      // it has to be made; the `return` still answers at runtime, because a value that reached here
      // anyway (an older caller, a hand-rolled string) must not crash the door. Assert-then-return,
      // not assert-instead-of-return.
      assertEveryReasonIsHandled(reason);
      return redeemFailedView();
  }
}

/** The generic failure view, shared by the three 502 reasons and the unreachable default. */
function redeemFailedView(): RedeemErrorView {
  return { status: 502, message: 'We could not open this form right now. Please try again later.' };
}

/**
 * The over-budget view. Names the wait when the refusal carried one and hedges to the window the
 * cap actually uses (a minute) when it did not — the same knows-when/doesn't-know-when shape
 * {@link notYetOpenView} uses, for the same reason: a number the door cannot stand behind is worse
 * than no number at all. `tone` stays the default `'error'`: unlike a form awaiting its opening
 * date, this refusal IS a failure of the request, and the respondent has to act on it.
 */
function rateLimitedView(retryAfterSeconds: number | undefined): RedeemErrorView {
  const opening = 'Too many attempts from this network.';
  if (retryAfterSeconds === undefined) {
    return { status: 429, message: `${opening} Please try again in a minute.` };
  }
  return {
    status: 429,
    message: `${opening} Please try again in about ${formatWait(retryAfterSeconds)}.`,
    // Delta-seconds, the form `express-rate-limit` itself sends. `Retry-After` accepts either that
    // or an HTTP-date; the not-yet-open view above sends a date because it names an absolute
    // instant, whereas this is a countdown and a date would go stale in a proxy cache.
    retryAfter: String(retryAfterSeconds),
  };
}

/** "45 seconds" / "3 minutes" — seconds stop being readable past a minute, and `Retry-After` carries the exact value regardless. */
function formatWait(seconds: number): string {
  if (seconds < 60) {
    return `${seconds} second${seconds === 1 ? '' : 's'}`;
  }
  const minutes = Math.ceil(seconds / 60);
  return `${minutes} minute${minutes === 1 ? '' : 's'}`;
}

/**
 * Compile-time proof that the switch above covers every {@link RedeemFailureReason}.
 *
 * The `default` arm used to share a line with `case 'redeem-failed'`, so adding a reason to the
 * union compiled cleanly and shipped that reason to respondents as a generic 502. This PR adds two
 * reasons to that union; the next one gets no such review.
 */
function assertEveryReasonIsHandled(reason: never): void {
  void reason;
}

/**
 * The not-yet-open view; without a usable opening time it still refuses, just without naming one.
 *
 * "It opens on X" is only true while X is still ahead of the person reading it, so that — not
 * merely "is a Date" — is the test. It also catches the way a missing value actually arrives here:
 * `redeem.service.ts` builds this from the distribution's `OpenAt`, in a package compiled without
 * `strictNullChecks`, and `new Date(null)` is the EPOCH — `getTime()` is 0, not NaN, and the value
 * is not falsy, so a null column used to be announced as "It opens on January 1, 1970" with a 1970
 * `Retry-After`. A `Retry-After` in the past is worse than none: it invites an immediate retry that
 * will refuse again.
 */
function notYetOpenView(opensAt: Date | undefined, now: Date): RedeemErrorView {
  const knowsWhen = opensAt !== undefined && !Number.isNaN(opensAt.getTime()) && opensAt > now;
  if (!knowsWhen) {
    return {
      status: 503,
      title: NOT_YET_OPEN_TITLE,
      tone: 'notice',
      message: "This form isn't open yet. Please check back later.",
    };
  }
  return {
    status: 503,
    title: NOT_YET_OPEN_TITLE,
    tone: 'notice',
    message: `This form isn't open yet. It opens on ${formatOpensAt(opensAt)}.`,
    retryAfter: opensAt.toUTCString(),
  };
}

const NOT_YET_OPEN_TITLE = 'Form opens later';

/**
 * "September 8, 2026 at 6:41 PM UTC". Rendered in UTC and labelled as such: the error page is
 * static and the server does not know the holder's time zone, and an unambiguous instant beats a
 * plausible-looking wrong local time.
 */
function formatOpensAt(opensAt: Date): string {
  const formatted = new Intl.DateTimeFormat('en-US', {
    dateStyle: 'long',
    timeStyle: 'short',
    timeZone: 'UTC',
  }).format(opensAt);
  return `${formatted} UTC`;
}

/** Everything the route must put on the wire for a refusal. Pure, so it can be asserted whole. */
export interface RedeemErrorResponse {  // case-violation-ok-legacy-back-compat: Legacy exported type contract (>14d) — renaming breaks consumers
  status: number;
  headers: Record<string, string>;
  html: string;
}

/**
 * Turn a view into the complete response.
 *
 * Extracted from `RespondentHostMiddleware.sendError`, where it was inline express calls that no
 * test could reach: deleting the `Retry-After` line or the `pageTitle` argument left the entire
 * suite green, which is exactly the shape `.claude/rules/testing.md` says a load-bearing guard must
 * not have. The middleware now only applies what this decides.
 *
 * `Cache-Control: no-store` on every refusal, not just the ones carrying a session: a cached 503
 * would outlive the condition that caused it.
 */
export function respondentErrorResponse(view: RedeemErrorView): RedeemErrorResponse {  // case-violation-ok-legacy-back-compat: Legacy public API (>14d) — preserved for backwards compatibility
  const headers: Record<string, string> = { 'Cache-Control': 'no-store' };
  if (view.retryAfter) {
    // The header the HTTP spec reserves for "not now, and here is when", so a monitor or crawler
    // records "later" rather than "gone".
    headers['Retry-After'] = view.retryAfter;
  }
  return {
    status: view.status,
    headers,
    html: renderRespondentHostErrorPage({
      message: view.message,
      pageTitle: view.title,
      tone: view.tone,
    }),
  };
}
