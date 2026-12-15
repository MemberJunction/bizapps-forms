/**
 * Environment-driven configuration for the respondent path — `FormSubmissionEngine` (`Forms.SaveResponse`)
 * and the public HTTP doors that share its rate limiter (upload, redeem, resume).
 *
 * All knobs are read from `process.env` ONCE and frozen. The defaults are safe
 * for local dev; production overrides them via the MJAPI `.env`.
 *
 * Env vars:
 *  - `FORMS_TURNSTILE_SECRET`         Cloudflare Turnstile secret key (server side).
 *                                     When unset, captcha verification is treated as
 *                                     mis-configured and any captcha-required form is
 *                                     rejected (fail-closed).
 *  - `FORMS_TURNSTILE_VERIFY_URL`     Override the Turnstile siteverify endpoint
 *                                     (default Cloudflare production URL).
 *  - `FORMS_TURNSTILE_ENFORCE_HOSTNAME` Refuse (not just log) a verified token solved on a
 *                                     hostname outside the expected set. ON by default — this is
 *                                     what closes the token-farming hole. Set to 'false'/'0' to
 *                                     fall back to warn-only on a deployment whose expected set
 *                                     cannot name every host it answers on.
 *  - `FORMS_RATELIMIT_MAX`            Max FINAL submits (completions and knockouts) per window
 *                                     per (session, distribution) key. Default 10. An autosave
 *                                     never charges this bucket — see `FORMS_AUTOSAVE_RATELIMIT_MAX`.
 *  - `FORMS_AUTOSAVE_RATELIMIT_MAX`   Max AUTOSAVES (partial saves) per window per
 *                                     (session, distribution) key. Default 60. Its own bucket,
 *                                     separate from `FORMS_RATELIMIT_MAX`, so a respondent's
 *                                     typing can never spend the budget their own Submit press
 *                                     needs (#271) — sharing one counter meant a session that
 *                                     autosaved a handful of times had nothing left when it
 *                                     actually pressed Submit.
 *  - `FORMS_RATELIMIT_IP_MAX`         Max AUTOSAVES per window per (client IP, distribution).
 *                                     Default 120. This is the cap that actually bounds autosave
 *                                     abuse: the keys above are derived from a header the caller
 *                                     sets, this one from the peer address they cannot choose.
 *                                     Final submits are bounded per address by
 *                                     `FORMS_COMPLETION_MAX` / `FORMS_KNOCKOUT_MAX` instead, so
 *                                     neighbours' typing can never refuse a Submit.
 *  - `FORMS_COMPLETION_MAX`           Max COMPLETED submissions per window per (client IP,
 *                                     distribution). Default 20. Separate from the save caps
 *                                     because a completion fires the on-submit automations.
 *  - `FORMS_RATELIMIT_WINDOW_MS`      Sliding-window length in ms. Default 60000 (1 min).
 *  - `FORMS_RATELIMIT_MAX_KEYS`       How many buckets the in-memory window store may retain
 *                                     before evicting the least recently charged. Default 50000.
 *  - `FORMS_SUBMIT_MAX_IN_FLIGHT`     Max simultaneous in-flight respondent saves
 *                                     (process-wide). Default 50. Bounds CONCURRENT work rather
 *                                     than rate, which no sliding window can do at any setting —
 *                                     a caller inside every limit can still open many requests at
 *                                     once. Orthogonal to the ceilings above, not a substitute.
 *  - `FORMS_KNOCKOUT_MAX`             Per (caller, distribution) ceiling on DISQUALIFYING submits
 *                                     per window. Defaults to `FORMS_COMPLETION_MAX`. A knockout
 *                                     may not share the completion bucket — it fires none of the
 *                                     work that bucket is tight for, and a burst of ineligible
 *                                     respondents behind one NAT would lock real completions out
 *                                     — but it must not be unthrottled either: each one leaves a
 *                                     PERMANENT row, so with only the save ceiling above it the
 *                                     durable row ceiling below falls an order of magnitude
 *                                     faster. Its own bucket is the only answer that is not one
 *                                     of those two mistakes.
 *  - `FORMS_MAX_PARTIALS_PER_VERSION` Hard ceiling on the rows a single published version may
 *                                     accumulate that NO QUOTA bounds — `Partial` autosaves and
 *                                     `Disqualified` knockouts alike, since the response quota
 *                                     counts completions and a knockout is not one. Default
 *                                     10000. Raise it on a high-rejection screener: knockout
 *                                     rows are permanent, so a form that rejects most applicants
 *                                     will approach this over its life, and reaching it stops
 *                                     new drafts AND new knockout records for that version.
 *                                     The only DURABLE bound here: the caps above are per-window
 *                                     (and per-process without Redis), so a caller pacing themselves under all of
 *                                     them, or spread across addresses, still accumulates rows
 *                                     forever. This counts what is actually in the table.
 *
 * `FORMS_HOOKS_BLOCKING` is gone (#303 Task 8): on-submit automations are no longer run from the
 * request at all — the submit commits a `FormAutomationEvent` row in the same transaction as the
 * response, and the automation drain runs them.
 */

/** Numeric env read with a default; non-numeric/invalid falls back to the default. */
function numberFromEnv(key: string, fallback: number): number {
  const raw = process.env[key];
  if (raw === undefined || raw.trim() === '') {
    return fallback;
  }
  const parsed = Number(raw);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

/** Frozen, validated configuration for the public submit pipeline. */
export interface PublicSubmitConfig {  // case-violation-ok-legacy-back-compat: Legacy exported type contract (>14d) — renaming breaks consumers
  turnstileSecret: string | undefined;
  turnstileVerifyUrl: string;
  /**
   * When true (the DEFAULT), a verified Turnstile token whose reported solve hostname is OUTSIDE
   * the expected set (this API's public host + the distribution's allowed embed origins) is
   * REFUSED instead of only logged — a challenge solved on an attacker's own page embedding this
   * deployment's public sitekey must not verify here (the token-farming hole). The expected set is
   * derived from `MJAPI_PUBLIC_URL` and `AllowedOrigins`, so a deployment whose set cannot name
   * every host it legitimately answers on (multi-host proxies, internal names) opts out to
   * warn-only by setting the env var to 'false'/'0'.
   * Env: `FORMS_TURNSTILE_ENFORCE_HOSTNAME` (default on; 'false'/'0' = warn-only).
   */
  turnstileEnforceHostname: boolean;
  /**
   * Per-(session, distribution) ceiling on FINAL submits — completions and knockouts, i.e. every
   * save `rateLimitGatesFor` (`save-gates.ts`) sees as a completion or a sealing knockout.
   *
   * An autosave never charges this bucket; it has its own, {@link autosaveRateLimitMax}, right
   * beside it. Before that split the two shared one counter, and #271 is what that produced: a
   * respondent's own typing (partial saves) could spend the budget their eventual Submit press
   * needed, so the final submit was refused "Too many submissions" by traffic that was entirely
   * theirs.
   */
  rateLimitMax: number;
  /**
   * Per-(session, distribution) ceiling on AUTOSAVES (partial saves) — {@link rateLimitMax}'s
   * counterpart for everything that is not a final submit, so a respondent's typing can never
   * spend the budget their Submit needs (#271).
   *
   * The widget debounces autosaves 1.5s apart and never overlaps two in flight, so in practice a
   * session lands around 40/minute — not a hard ceiling: a submit-point checkpoint (`flushNow()`)
   * fires undebounced, and a failed save now retries itself on a capped backoff, so a session
   * working through a rough patch can exceed that naive arithmetic. 60 sits comfortably above the
   * in-practice rate (headroom for checkpoints/retries/jitter) and below {@link ipRateLimitMax}
   * (120 — the per-IP save ceiling that bounds a whole address, many respondents, not one
   * session's typing).
   */
  autosaveRateLimitMax: number;
  /**
   * Per-(client IP, distribution) ceiling on AUTOSAVES. Final submits never charge it: they are
   * bounded per address by {@link completionMax} and {@link knockoutMax} (gauntlet #272 — charged
   * by finals too, a few respondents typing behind one NAT could fill it and refuse the next
   * Submit from that address).
   *
   * Deliberately LOOSER than {@link rateLimitMax} and keyed differently: the per-session cap is
   * the fine-grained limit for a client that identifies itself honestly, and this is the ceiling
   * for one that does not. It must stay generous enough for a shared egress IP — an office or a
   * campus behind one NAT is many legitimate respondents, and autosave means each of them emits
   * several saves a minute.
   *
   * It is keyed per DISTRIBUTION *and* per IP on purpose. A cap keyed on the distribution alone
   * would be a bucket every respondent of a form shares, which turns a single abusive caller
   * into an outage for everyone filling that form in — trading a rate-limit bypass for a DoS.
   *
   * Sized generously because generosity is nearly free here. A respondent typing continuously
   * autosaves about 35-40 times a minute (measured, gauntlet #272), so 120/min is room for about
   * three respondents typing flat out behind one egress address at the same moment — far more
   * who are reading or thinking between answers. Past it, the extra autosaves are refused and
   * retried by the widget; nobody's Submit is. And the point of an IP key is not the number, it is
   * that abuse now costs the attacker ADDRESSES. Going from "unbounded via a header" to "bounded
   * per address" is the categorical change; picking a tight number only buys a refused office.
   */
  ipRateLimitMax: number;
  /**
   * Per-(client IP, distribution) ceiling on COMPLETIONS, charged only when a submission is
   * final.
   *
   * Separate from the save caps because the two requests cost unrelated amounts: an autosave
   * upserts one row, while a completion fires the on-submit automations — a confirmation email
   * to an address the submission chose, an LLM run, entity upserts. A single counter covering
   * both has to be either loose enough for a respondent still typing (and therefore no limit at
   * all on the expensive path) or tight enough to bound completions (and therefore a limit that
   * fires while someone fills the form in). This is the tight one.
   */
  completionMax: number;
  /** Per (caller, distribution) ceiling on disqualifying submits — see the env doc above. */
  knockoutMax: number;
  /**
   * Hard cap on how many buckets the in-memory window store retains.
   *
   * The store is keyed partly on values a public caller influences, so without a cap its key
   * space is itself a target: a caller minting a fresh key per request grows the map for as long
   * as they keep going, and expiry does not help — timestamps inside a bucket are pruned on
   * access, but nothing ever removes the bucket.
   *
   * Eviction is least-recently-USED, where a refusal counts as a use. That distinction is the
   * whole security property: evicting a bucket forgives what it had accumulated, and if only
   * successful charges kept a bucket alive then a saturated one would go stale FASTER than an
   * idle one — so the cap would hand a fresh budget to whoever had just exhausted theirs.
   */
  rateLimitMaxKeys: number;
  rateLimitWindowMs: number;
  /** Simultaneous in-flight respondent saves across the process — the concurrency bound. */
  maxInFlight: number;
  /** Hard ceiling on `Partial` rows per published version — bounds rotated-session partial spam. */
  maxPartialsPerVersion: number;
}

const DEFAULT_TURNSTILE_VERIFY_URL = 'https://challenges.cloudflare.com/turnstile/v0/siteverify';

let cached: PublicSubmitConfig | undefined;

/** Read (and memoize) the public-submit configuration from the environment. */
export function getPublicSubmitConfig(): PublicSubmitConfig {  // case-violation-ok-legacy-back-compat: Legacy public API (>14d) — preserved for backwards compatibility
  if (cached) {
    return cached;
  }
  cached = Object.freeze({
    turnstileSecret: process.env.FORMS_TURNSTILE_SECRET?.trim() || undefined,
    turnstileVerifyUrl: process.env.FORMS_TURNSTILE_VERIFY_URL?.trim() || DEFAULT_TURNSTILE_VERIFY_URL,
    turnstileEnforceHostname: !['false', '0'].includes((process.env.FORMS_TURNSTILE_ENFORCE_HOSTNAME ?? '').trim().toLowerCase()),
    rateLimitMax: numberFromEnv('FORMS_RATELIMIT_MAX', 10),
    autosaveRateLimitMax: numberFromEnv('FORMS_AUTOSAVE_RATELIMIT_MAX', 60),
    ipRateLimitMax: numberFromEnv('FORMS_RATELIMIT_IP_MAX', 120),
    completionMax: numberFromEnv('FORMS_COMPLETION_MAX', 20),
    rateLimitMaxKeys: numberFromEnv('FORMS_RATELIMIT_MAX_KEYS', 50_000),
    rateLimitWindowMs: numberFromEnv('FORMS_RATELIMIT_WINDOW_MS', 60_000),
    maxInFlight: numberFromEnv('FORMS_SUBMIT_MAX_IN_FLIGHT', 50),
    knockoutMax: numberFromEnv('FORMS_KNOCKOUT_MAX', numberFromEnv('FORMS_COMPLETION_MAX', 20)),
    maxPartialsPerVersion: numberFromEnv('FORMS_MAX_PARTIALS_PER_VERSION', 10_000),
  });
  return cached;
}

/** Test-only: clear the memoized config so env changes take effect. */
export function resetPublicSubmitConfigForTests(): void {  // case-violation-ok-legacy-back-compat: Legacy public API (>14d) — preserved for backwards compatibility
  cached = undefined;
}
