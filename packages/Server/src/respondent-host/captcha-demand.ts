/**
 * Boot-time probe: does anything on this host ask for a captcha?
 *
 * The Turnstile readiness check (`host-readiness.ts`) can only say "captcha is required but
 * Turnstile is unconfigured" if something tells it what requires one, and that is data, not
 * config: an active distribution with `CaptchaRequired = 1`, or a published version whose snapshot
 * says `settings.captchaRequired: true`. This is that read — one `RunViews` batch of two bounded,
 * dialect-neutral questions, run once at startup under the system user.
 *
 * It answers with a result, never a throw. It runs inside `ConfigureExpressApp`, i.e. inside the
 * boot of an MJAPI that may be serving other apps too, and its only purpose is a warning line; a
 * failure here is a logged line for the operator, not a dead host. It also does not log itself —
 * the middleware owns the log format, so the failure text travels back to it.
 *
 * The snapshot filter is a LIKE on the compact spelling `JSON.stringify` produces, which is what
 * the publisher writes. That keeps the read free of `JSON_VALUE` / `jsonb` operators, so the same
 * filter runs on SQL Server and PostgreSQL. A snapshot written some other way (pretty-printed by
 * hand) would be missed here — and would only cost the boot warning, since the submit pipeline
 * reads the parsed snapshot and enforces on its own.
 */
import type { RunViewParams, RunViewResult, UserInfo } from '@memberjunction/core';
import type { CaptchaDemand } from './host-readiness.js';
import { FORMS_ENTITY } from '@mj-biz-apps/forms-core-entities-server';

/**
 * The one method this probe needs from a provider. `new RunView()` satisfies it (the global
 * data provider — what the middleware's boot-time probe passes, since it runs once before any
 * request), and so does a per-request `DatabaseProviderBase`. The page's own slug read is NOT on the
 * global provider: it runs on a per-request isolated instance (#265).
 */
export interface CaptchaDemandProvider {
  RunViews<T = unknown>(params: RunViewParams[], contextUser?: UserInfo): Promise<RunViewResult<T>[]>;
}

/** The probe's answer: the demand, or why it could not be read. */
export type CaptchaDemandRead = { ok: true; demand: CaptchaDemand } | { ok: false; error: string };  // case-violation-ok-legacy-back-compat: Legacy exported type contract (>14d) — renaming breaks consumers

/** Two questions, each needing only a yes/no — so one row is enough and `simple` is the shape. */
const ACTIVE_LINKS_REQUIRING_CAPTCHA: RunViewParams = {
  EntityName: FORMS_ENTITY.FormDistribution,
  ExtraFilter: `Status='Active' AND IsActive=1 AND CaptchaRequired=1`,
  Fields: ['ID'],
  MaxRows: 1,
  ResultType: 'simple',
};
const PUBLISHED_FORMS_REQUIRING_CAPTCHA: RunViewParams = {
  EntityName: FORMS_ENTITY.FormVersion,
  ExtraFilter: `Status='Published' AND DefinitionSnapshot LIKE '%"captchaRequired":true%'`,
  Fields: ['ID'],
  MaxRows: 1,
  ResultType: 'simple',
};

/**
 * Read what on this host requires a captcha. See the file header for why this never throws.
 *
 * `contextUser` is typed as possibly absent on purpose. `UserCache.GetSystemUser()` is declared
 * `(): UserInfo`, but core's own comment on it says it returns undefined when the cache has not
 * been refreshed or the system-user row is missing — the type is an `as UserInfo` assertion, and
 * the middleware already disbelieves it elsewhere (`this.systemUser()?.Name`). Taking the declared
 * type at face value here would send `undefined` into an unscoped read at boot; refusing is the
 * same fail-closed shape as every other outcome in this file, and costs the operator one line.
 */
export async function readCaptchaDemand(  // case-violation-ok-legacy-back-compat: Legacy public API (>14d) — preserved for backwards compatibility
  provider: CaptchaDemandProvider,
  contextUser: UserInfo | undefined,
): Promise<CaptchaDemandRead> {
  if (contextUser === undefined) {
    return {
      ok: false,
      error:
        'captcha-demand read skipped: this host has no resolvable system user, so the read would ' +
        'run without one. Check that the MJ user cache loaded and the system user row exists.',
    };
  }
  const reads = [ACTIVE_LINKS_REQUIRING_CAPTCHA, PUBLISHED_FORMS_REQUIRING_CAPTCHA];
  let results: RunViewResult<{ ID: string }>[];
  try {
    results = await provider.RunViews<{ ID: string }>(reads, contextUser);
  } catch (e: unknown) {
    return { ok: false, error: `captcha-demand read threw: ${e instanceof Error ? e.message : String(e)}` };
  }
  for (const [i, result] of results.entries()) {
    if (!result?.Success) {
      return {
        ok: false,
        error: `captcha-demand read of ${reads[i].EntityName} failed: ${result?.ErrorMessage ?? 'no result returned'}`,
      };
    }
  }
  const [distributions, versions] = results;
  return {
    ok: true,
    demand: {
      activeDistributions: distributions.Results.length > 0,
      publishedForms: versions.Results.length > 0,
    },
  };
}
