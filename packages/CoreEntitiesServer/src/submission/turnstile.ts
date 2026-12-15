/**
 * Cloudflare Turnstile verification (DG-4).
 *
 * Captcha is per-form / per-distribution: a submission is only challenged when the
 * form's `FormSettings.captchaRequired` OR the `FormDistribution.CaptchaRequired`
 * flag is on. When required, the respondent's `turnstileToken` is verified against
 * Cloudflare's siteverify endpoint using the server-side secret.
 *
 * Fail-closed: if captcha is required but the secret is unconfigured, verification
 * fails (we never silently let a challenged form through unverified). That outcome is
 * {@link TURNSTILE_NOT_CONFIGURED}, and it is the one code here that is the SERVER's fault, not the
 * respondent's — the pipeline words it accordingly (#122).
 *
 * Two hardening signals ride the verify beyond secret+token:
 *
 *  - `remoteip` — the caller's resolved peer address, when the request-identity layer produced
 *    one. Cloudflare then binds the token to the address that solved the challenge, so a token
 *    harvested on one machine cannot be replayed from another. Optional on purpose: the peer can
 *    be unresolvable (no middleware, exotic proxy), and a verify without it is the pre-hardening
 *    behaviour, not a new failure mode.
 *  - `hostname` — the host of the page the challenge was solved on, echoed back by Cloudflare.
 *    Checked against the hostnames a legitimate solve can report (this API's own public host plus
 *    the distribution's authored embed origins) and REFUSED on a mismatch by default — this is
 *    what closes the token-farming hole where a challenge solved on an attacker's own page
 *    (embedding this deployment's public sitekey) verifies here; `remoteip` above is the other
 *    enforcement half. The expected set is derived from `MJAPI_PUBLIC_URL` and `AllowedOrigins`,
 *    and neither is guaranteed to name every hostname a legitimate deployment answers on
 *    (multi-host proxies, internal names) — a deployment in that position sets
 *    `FORMS_TURNSTILE_ENFORCE_HOSTNAME=false` to log the mismatch for the operator instead of
 *    refusing, until it can enumerate its hosts.
 */
import { LogError } from '@memberjunction/core';
import { getPublicSubmitConfig } from './config.js';

/** Captcha was required but `FORMS_TURNSTILE_SECRET` is unset: a host misconfiguration, not a failed check. */
export const TURNSTILE_NOT_CONFIGURED = 'turnstile-not-configured';

/** Outcome of a Turnstile check; `errorCode` is set only on failure. */
export interface TurnstileResult {  // case-violation-ok-legacy-back-compat: Legacy exported type contract (>14d) — renaming breaks consumers
  success: boolean;
  errorCode?: string;
}

/** Shape of the Cloudflare siteverify JSON response we consume. */
interface SiteVerifyResponse {
  success: boolean;
  'error-codes'?: string[];
  /** Hostname of the site the challenge was solved on, when Cloudflare reports one. */
  hostname?: string;
}

/** Optional context for a Turnstile verify — everything beyond "required + token". */
export interface TurnstileVerifyOptions {  // case-violation-ok-legacy-back-compat: Legacy exported type contract (>14d) — renaming breaks consumers
  /**
   * The caller's resolved peer address, forwarded to Cloudflare as `remoteip` so the token is
   * bound to the machine that solved the challenge. Pass only a value screened by
   * `forwardableAddress` (http/request-identity.ts): this leaves the process as a claim about
   * the world, not an opaque key.
   */
  remoteIp?: string;
  /**
   * Hostnames a legitimate solve can report (lowercase). A reported `hostname` outside this set
   * is REFUSED by default, or only logged when the deployment opted out with
   * `FORMS_TURNSTILE_ENFORCE_HOSTNAME=false` — see the module header.
   * Empty/absent means "nothing to compare against": no check runs.
   */
  expectedHostnames?: readonly string[];
  /** The HTTP call is injectable so tests run without network; defaults to global fetch. */
  fetchImpl?: typeof fetch;
}

/** Whether a submission must pass a captcha, given the resolved form/distribution flags. */
export function captchaRequired(formCaptcha: boolean, distributionCaptcha: boolean): boolean {  // case-violation-ok-legacy-back-compat: Legacy public API (>14d) — preserved for backwards compatibility
  return formCaptcha || distributionCaptcha;
}

/**
 * The lowercase hostnames of the given origin/URL strings, for {@link TurnstileVerifyOptions}'
 * `expectedHostnames`. Unparseable and absent entries are skipped rather than refused: a malformed
 * source narrows the expected set rather than erroring. Under the enforcing default a narrowed set
 * can refuse solves from the host it failed to name — the operator remedy is to fix the source
 * origin, or opt out to warn-only (`FORMS_TURNSTILE_ENFORCE_HOSTNAME=false`) meanwhile.
 */
export function expectedTurnstileHostnames(origins: ReadonlyArray<string | undefined>): string[] {  // case-violation-ok-legacy-back-compat: Legacy public API (>14d) — preserved for backwards compatibility
  const hostnames = new Set<string>();
  for (const origin of origins) {
    if (!origin) {
      continue;
    }
    try {
      hostnames.add(new URL(origin).hostname.toLowerCase());
    } catch {
      // Not a URL — skip; the comparison simply has one fewer expected host.
    }
  }
  return [...hostnames];
}

/**
 * Verify a Turnstile token. Returns success immediately when captcha is not required.
 */
export async function verifyTurnstile(  // case-violation-ok-legacy-back-compat: Legacy public API (>14d) — preserved for backwards compatibility
  required: boolean,
  token: string | undefined,
  options: TurnstileVerifyOptions = {},
): Promise<TurnstileResult> {
  if (!required) {
    return { success: true };
  }
  const config = getPublicSubmitConfig();
  if (!config.turnstileSecret) {
    return { success: false, errorCode: TURNSTILE_NOT_CONFIGURED };
  }
  if (!token || token.trim() === '') {
    return { success: false, errorCode: 'missing-token' };
  }
  return callSiteVerify(config.turnstileVerifyUrl, config.turnstileSecret, token, options);
}

/** Perform the siteverify POST and normalize the response into a {@link TurnstileResult}. */
async function callSiteVerify(
  url: string,
  secret: string,
  token: string,
  options: TurnstileVerifyOptions,
): Promise<TurnstileResult> {
  const fetchImpl = options.fetchImpl ?? fetch;
  const body = new URLSearchParams({ secret, response: token });
  if (options.remoteIp) {
    body.set('remoteip', options.remoteIp);
  }
  try {
    const res = await fetchImpl(url, { method: 'POST', body });
    if (!res.ok) {
      return { success: false, errorCode: `http-${res.status}` };
    }
    const parsed = (await res.json()) as SiteVerifyResponse;
    if (parsed.success) {
      const mismatch = hostnameOutsideExpectedSet(parsed.hostname, options.expectedHostnames);
      if (mismatch && getPublicSubmitConfig().turnstileEnforceHostname) {
        LogError(
          `[Forms] Turnstile token REFUSED: it was solved on hostname "${parsed.hostname}", outside ` +
            `the expected set. Hostname enforcement is on by default; set ` +
            `FORMS_TURNSTILE_ENFORCE_HOSTNAME=false to log mismatches without refusing.`,
        );
        return { success: false, errorCode: 'hostname-mismatch' };
      }
      if (mismatch) {
        warnOnUnexpectedHostname(parsed.hostname, options.expectedHostnames);
      }
      return { success: true };
    }
    return { success: false, errorCode: parsed['error-codes']?.[0] ?? 'verification-failed' };
  } catch {
    return { success: false, errorCode: 'turnstile-unreachable' };
  }
}

/**
 * True when Cloudflare reported a solve hostname AND an expected set exists AND the hostname is
 * outside it. No report / no expected set is NOT a mismatch (nothing to judge against).
 */
function hostnameOutsideExpectedSet(
  reported: string | undefined,
  expected: readonly string[] | undefined,
): boolean {
  if (!reported || !expected || expected.length === 0) {
    return false;
  }
  return !expected.includes(reported.toLowerCase());
}

/**
 * Say so — to the operator, not the respondent — when a verified token was solved on a hostname
 * outside the expected set. This path runs only when the deployment opted OUT of the enforcing
 * default (`FORMS_TURNSTILE_ENFORCE_HOSTNAME=false` — the module header carries the reasoning),
 * so the log line is what stands between the operator and the token-farming hole.
 */
function warnOnUnexpectedHostname(
  reported: string | undefined,
  expected: readonly string[] | undefined,
): void {
  if (!reported || !expected || expected.length === 0) {
    return;
  }
  if (expected.includes(reported.toLowerCase())) {
    return;
  }
  LogError(
    `[Forms] Turnstile token verified, but it was solved on hostname "${reported}", which is not ` +
      `this API's public host or one of the distribution's allowed embed origins (${expected.join(', ')}). ` +
      `The submission was NOT refused because FORMS_TURNSTILE_ENFORCE_HOSTNAME is set to false — ` +
      `if this hostname is not yours, the token was minted on someone else's page; add your hosts ` +
      `to the expected set and remove the opt-out to refuse these.`,
  );
}
