import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { RunViewParams, RunViewResult, UserInfo } from '@memberjunction/core';
import {
  LINK_PRECEDENCE_CASES,
  type LinkPrecedenceFacts,
  type RelativeInstant,
} from '@mj-biz-apps/forms-entities';
import type { mjBizAppsFormsFormDistributionEntityType } from '@mj-biz-apps/forms-entities';
import { FORMS_SELF_CALL_HEADER } from '../../http/request-identity';

/**
 * `LogError` is captured with `vi.mock` + `vi.hoisted`, NOT `vi.spyOn(core, 'LogError')`. A spy on
 * a module export passes here and fails in CI, and the difference is invisible from this file: in
 * this dev workspace `@memberjunction/core` resolves to MJ's linked source, which Vitest transforms
 * into a redefinable namespace; on a clean install it resolves to the published tarball,
 * externalised as real ESM, whose namespace object is frozen — `Cannot redefine property:
 * LogError`. See `default-salt-warning.spec.ts` for the same reasoning at length.
 */
const { logError, logStatus } = vi.hoisted(() => ({ logError: vi.fn(), logStatus: vi.fn() }));

vi.mock('@memberjunction/core', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@memberjunction/core')>()),
  LogError: logError,
  LogStatus: logStatus,
}));

import {
  redeemSlugToToken,
  redeemPersonalLinkToToken,
  redeemRawToken,
  type RedeemDeps,
  type RedeemRunViewProvider,
} from '../redeem.service';
import { publishedVersionFilter } from '@mj-biz-apps/forms-core-entities-server';

/** A minimal anonymous/system context user — only `.ID` is touched by the flow. */
const SYSTEM_USER = { ID: 'system-user-id' } as unknown as UserInfo;

/** Build a fake distribution row with sensible "open" defaults, overridable per test. */
function fakeDistribution(
  overrides: Partial<mjBizAppsFormsFormDistributionEntityType> = {},
): mjBizAppsFormsFormDistributionEntityType {
  const base: Partial<mjBizAppsFormsFormDistributionEntityType> = {
    ID: 'dist-1',
    FormID: 'form-1',
    Name: 'Test Distribution',
    Slug: 'customer-survey',
    ChannelType: 'PublicLink',
    Status: 'Active',
    OpenAt: null,
    CloseAt: null,
    MaxResponses: null,
    ResponseCount: 0,
    MagicLinkInviteID: 'invite-1',
    CaptchaRequired: false,
    IsActive: true,
    PublicLinkToken: 'raw-public-token',
    Form: 'Test Form',
  };
  return { ...base, ...overrides } as mjBizAppsFormsFormDistributionEntityType;
}

const FORM_DISTRIBUTION_ENTITY = 'MJ_BizApps_Forms: Form Distributions';
const FORM_VERSION_ENTITY = 'MJ_BizApps_Forms: Form Versions';
const FORM_ENTITY = 'MJ_BizApps_Forms: Forms';

const VALID_SNAPSHOT = JSON.stringify({
  formId: 'form-1',
  formVersionId: 'version-1',
  name: 'Customer Survey',
  renderMode: 'Scroll',
  settings: { anonymousAllowed: true, captchaRequired: false },
  styleTokens: {},
  pages: [],
});

/**
 * A RunView provider fake that answers per entity: the distribution row(s) for the slug read and
 * the published-version row(s) for the door's existence read. The default is one published
 * version with a parseable snapshot, so a test that says nothing about publishing exercises an
 * ordinary open link.
 */
function fakeProvider(opts: {
  success?: boolean;
  rows?: mjBizAppsFormsFormDistributionEntityType[];
  /** Rows the version read returns; `[]` means the form has no published version. */
  versions?: Array<{ ID: string; DefinitionSnapshot?: string | null }>;
  /** Make the version read fail (`Success: false`) while the distribution read succeeds. */
  versionReadFails?: boolean;
  /** The form's own `Status` (#303 Task 8 fix round 1); defaults to Published. */
  formStatus?: string;
  /** Make the form-status read fail. */
  formReadFails?: boolean;
}): { provider: RedeemRunViewProvider; calls: RunViewParams[]; readers: (UserInfo | undefined)[] } {
  const calls: RunViewParams[] = [];
  const readers: (UserInfo | undefined)[] = [];
  const provider: RedeemRunViewProvider = {
    async RunView<T = mjBizAppsFormsFormDistributionEntityType>(
      params: RunViewParams,
      user?: UserInfo,
    ): Promise<RunViewResult<T>> {
      calls.push(params);
      readers.push(user);
      const isVersionRead = params.EntityName === FORM_VERSION_ENTITY;
      const isFormRead = params.EntityName === FORM_ENTITY;
      const success = isVersionRead
        ? !(opts.versionReadFails ?? false)
        : isFormRead
          ? !(opts.formReadFails ?? false)
          : (opts.success ?? true);
      const rows: unknown[] = isVersionRead
        ? (opts.versions ?? [{ ID: 'version-1', DefinitionSnapshot: VALID_SNAPSHOT }])
        : isFormRead
          ? [{ ID: 'form-1', Status: opts.formStatus ?? 'Published' }]
          : (opts.rows ?? []);
      return {
        Success: success,
        Results: rows as T[],
        RowCount: rows.length,
        TotalRowCount: rows.length,
        ExecutionTime: 0,
        ErrorMessage: success ? '' : 'forced failure',
      } as RunViewResult<T>;
    },
  };
  return { provider, calls, readers };
}

/**
 * A `fetch` stub returning the given JSON body, status and headers.
 *
 * Status and headers matter since bizapps-forms#139: core spells a rate-limit refusal in the HTTP
 * status and two headers, not only in the body. `ok` still defaults from the status so every
 * pre-existing caller reads as an ordinary 200.
 */
function fakeFetch(
  body: unknown,
  init: { ok?: boolean; status?: number; headers?: Record<string, string> } = {},
): typeof fetch {
  const status = init.status ?? 200;
  return vi.fn(async () => {
    return {
      ok: init.ok ?? status < 400,
      status,
      headers: new Headers(init.headers ?? {}),
      json: async () => body,
    } as Response;
  }) as unknown as typeof fetch;
}

/**
 * A `fetch` stub that also RECORDS what it was called with.
 *
 * `fakeFetch` above asserts only on what core answers, which is why the door shipped for months
 * sending core no client identity at all: every test passed because every test looked the other
 * way (bizapps-forms register row 29). Anything asserting on the REQUEST uses this.
 */
function capturingFetch(
  body: unknown,
  init: { status?: number; headers?: Record<string, string> } = {},
): { fetchImpl: typeof fetch; sent: Array<{ url: string; headers: Record<string, string> }> } {
  const status = init.status ?? 200;
  const sent: Array<{ url: string; headers: Record<string, string> }> = [];
  const fetchImpl = (async (input: RequestInfo | URL, options?: RequestInit) => {
    // Normalised through `Headers` so a test asserts on the header NAME, not on whichever casing
    // the caller happened to type. `forEach` rather than `.entries()`/spread: this package's
    // `lib` set (`tsconfig.server.json`) is `dom` without `dom.iterable`, under which `Headers`
    // has no iterator — only `forEach` is declared on the base interface.
    const requestHeaders: Record<string, string> = {};
    new Headers(options?.headers ?? {}).forEach((value, key) => {
      requestHeaders[key] = value;
    });
    sent.push({ url: String(input), headers: requestHeaders });
    return {
      ok: status < 400,
      status,
      headers: new Headers(init.headers ?? {}),
      json: async () => body,
    } as Response;
  }) as typeof fetch;
  return { fetchImpl, sent };
}

/** Every line `LogError` was handed, joined — for asserting what a log does and does not contain. */
function loggedLines(): string {
  return logError.mock.calls.map((c) => String(c[0])).join('\n');
}

/** Every line `LogStatus` was handed, joined. Severity is asserted, not just presence. */
function statusLines(): string {
  return logStatus.mock.calls.map((c) => String(c[0])).join('\n');
}

/**
 * A `fetch` stub whose body is RAW TEXT, so `response.json()` rejects the way it does against a
 * hop that answered with its own HTML page. `fakeFetch` above always hands back parseable JSON and
 * therefore cannot reach the door's body-parse failure path at all.
 */
function fakeFetchRaw(
  body: string,
  init: { status?: number; headers?: Record<string, string> } = {},
): typeof fetch {
  const status = init.status ?? 200;
  return vi.fn(async () => {
    return {
      ok: status < 400,
      status,
      headers: new Headers(init.headers ?? {}),
      json: async () => JSON.parse(body),
    } as Response;
  }) as unknown as typeof fetch;
}

/** A `fetch` stub that rejects (network failure). */
function throwingFetch(): typeof fetch {
  return vi.fn(async () => {
    throw new Error('network down');
  }) as unknown as typeof fetch;
}

function deps(over: Partial<RedeemDeps>): RedeemDeps {
  return {
    provider: fakeProvider({ rows: [fakeDistribution()] }).provider,
    contextUser: SYSTEM_USER,
    redeemUrl: 'http://localhost:4121/magic-link/redeem',
    fetchImpl: fakeFetch({ success: true, token: 'redeemed-jwt' }),
    ...over,
  };
}

describe('redeemSlugToToken', () => {
  beforeEach(() => {
    logError.mockClear();
    logStatus.mockClear();
  });

  it('returns distribution-not-found for an empty slug (no DB read)', async () => {
    const out = await redeemSlugToToken(deps({}), '');
    expect(out.ok).toBe(false);
    expect(out.reason).toBe('distribution-not-found');
  });

  it('returns distribution-not-found when no row matches the slug', async () => {
    const out = await redeemSlugToToken(deps({ provider: fakeProvider({ rows: [] }).provider }), 'missing');
    expect(out.ok).toBe(false);
    expect(out.reason).toBe('distribution-not-found');
  });

  // bizapps-forms#194 review, F3. A failed READ is not a negative answer. `hasPublishedVersion`
  // ten lines below already documents this decision — "that is a database problem, not an
  // unpublished form, and the caller must not report it as one" — and logs where the context is.
  // `loadDistribution` was the lone holdout of the four `!result.Success` sites in this directory.
  it('reports a failed distribution read as a read failure, not as a missing link', async () => {
    const out = await redeemSlugToToken(
      deps({ provider: fakeProvider({ success: false }).provider }),
      'customer-survey',
    );
    expect(out.ok).toBe(false);
    // NOT distribution-not-found: that tells the holder of a perfectly good link to check it.
    expect(out.reason).toBe('redeem-failed');
  });

  it('logs a failed distribution read with the slug, in the frame that holds it', async () => {
    await redeemSlugToToken(deps({ provider: fakeProvider({ success: false }).provider }), 'customer-survey');
    expect(loggedLines()).toContain('customer-survey');
  });

  // Was `returns distribution-not-found when the RunView fails`. That expectation pinned the defect
  // the two tests above now fix: it asserted that a failed READ is reported as a missing link. The
  // half worth keeping is the fail-safe contract — this path must never throw, whatever it returns —
  // so that is what it pins now, with the reason asserted by the tests above (bizapps-forms#194).
  it('never throws when the distribution RunView fails, whatever reason it returns', async () => {
    const out = await redeemSlugToToken(
      deps({ provider: fakeProvider({ success: false }).provider }),
      'customer-survey',
    );
    expect(out.ok).toBe(false);
    expect(out.token).toBeUndefined();
    expect(out.reason).toBeDefined();
  });

  it('returns distribution-closed for a Closed distribution', async () => {
    const provider = fakeProvider({ rows: [fakeDistribution({ Status: 'Closed' })] }).provider;
    const out = await redeemSlugToToken(deps({ provider }), 'customer-survey');
    expect(out.ok).toBe(false);
    expect(out.reason).toBe('distribution-closed');
  });

  // A link that was Active once keeps its minted token forever — `provisioning-decision.ts`
  // mints only for `Status === 'Active'` but never un-mints — so "Draft has no token" is not the
  // gate it looks like. Draft is the COLUMN DEFAULT, the builder badges it "Paused / Turned off.
  // Anyone opening it is told the form is not taking responses", and the door served it in full.
  it('returns distribution-closed for a Draft distribution, minting no token', async () => {
    const provider = fakeProvider({ rows: [fakeDistribution({ Status: 'Draft' })] }).provider;
    const fetchImpl = fakeFetch({ success: true, token: 'redeemed-jwt' });
    const out = await redeemSlugToToken(deps({ provider, fetchImpl }), 'customer-survey');
    expect(out.ok).toBe(false);
    expect(out.reason).toBe('distribution-closed');
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('returns distribution-closed when IsActive is false', async () => {
    const provider = fakeProvider({ rows: [fakeDistribution({ IsActive: false })] }).provider;
    const out = await redeemSlugToToken(deps({ provider }), 'customer-survey');
    expect(out.ok).toBe(false);
    expect(out.reason).toBe('distribution-closed');
  });

  // A form that opens next Monday has not started; "no longer accepting responses" states the
  // opposite and sends the holder away for good (bizapps-forms#118). The door reports the
  // opening time so the page can say when to come back and send `Retry-After`.
  it('returns distribution-not-yet-open, carrying OpenAt, when the link has not opened yet', async () => {
    const future = new Date(Date.now() + 60_000);
    const provider = fakeProvider({ rows: [fakeDistribution({ OpenAt: future })] }).provider;
    const fetchImpl = fakeFetch({ success: true, token: 'redeemed-jwt' });
    const out = await redeemSlugToToken(deps({ provider, fetchImpl }), 'customer-survey');
    expect(out.ok).toBe(false);
    expect(out.reason).toBe('distribution-not-yet-open');
    expect(out.opensAt?.getTime()).toBe(future.getTime());
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('carries no opensAt on any other refusal', async () => {
    const provider = fakeProvider({ rows: [fakeDistribution({ Status: 'Closed' })] }).provider;
    const out = await redeemSlugToToken(deps({ provider }), 'customer-survey');
    expect(out.reason).toBe('distribution-closed');
    expect(out.opensAt).toBeUndefined();
  });

  // A distribution whose form has no published version used to mint a full anonymous session,
  // hand the widget a `null` definition, and offer a "Try again" that could never succeed. It is
  // exactly the work the door exists to refuse before inviting it (bizapps-forms#118).
  it('returns form-unpublished when the form has no Published version, minting no token', async () => {
    const provider = fakeProvider({ rows: [fakeDistribution()], versions: [] }).provider;
    const fetchImpl = fakeFetch({ success: true, token: 'redeemed-jwt' });
    const out = await redeemSlugToToken(deps({ provider, fetchImpl }), 'customer-survey');
    expect(out.ok).toBe(false);
    expect(out.reason).toBe('form-unpublished');
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  // #303 Task 8 fix round 1 (controller ruling 4). The door checked the link and the version but not
  // the FORM: archiving keeps the Published version (a restore brings it back), so a link whose status
  // escaped the archive rule still minted a session for a form the submit path then refused. Refused
  // exactly as a closed link is — same reason, so the same page and the same words.
  it('refuses a form that is not Published exactly as it refuses a closed link, minting no token', async () => {
    for (const formStatus of ['Closed', 'Draft']) {
      const provider = fakeProvider({ rows: [fakeDistribution()], formStatus }).provider;
      const fetchImpl = fakeFetch({ success: true, token: 'redeemed-jwt' });
      const out = await redeemSlugToToken(deps({ provider, fetchImpl }), 'customer-survey');
      expect(out.ok).toBe(false);
      expect(out.reason).toBe('distribution-closed');
      expect(fetchImpl).not.toHaveBeenCalled();
    }
  });

  it("reads the form's Status as the door's own (system) user, and answers a failed read as a failure, not a closure", async () => {
    const seen = fakeProvider({ rows: [fakeDistribution()] });
    await redeemSlugToToken(deps({ provider: seen.provider }), 'customer-survey');
    const formRead = seen.calls.findIndex((c) => c.EntityName === FORM_ENTITY);
    expect(formRead).toBeGreaterThanOrEqual(0);
    expect(seen.readers[formRead]).toBe(SYSTEM_USER);

    const failing = fakeProvider({ rows: [fakeDistribution()], formReadFails: true }).provider;
    const out = await redeemSlugToToken(deps({ provider: failing }), 'customer-survey');
    expect(out.reason).toBe('redeem-failed');
  });

  // The door checks both existence and snapshot parseability (#146), stopping at one row.
  it('checks for a published version and reads DefinitionSnapshot to verify parseability', async () => {
    const { provider, calls } = fakeProvider({ rows: [fakeDistribution()] });
    await redeemSlugToToken(deps({ provider }), 'customer-survey');
    const versionRead = calls.find((c) => c.EntityName === FORM_VERSION_ENTITY);
    expect(versionRead).toBeDefined();
    expect(versionRead?.ExtraFilter).toBe(publishedVersionFilter('form-1'));
    expect(versionRead?.Fields).toEqual(['ID', 'DefinitionSnapshot']);
    expect(versionRead?.MaxRows).toBe(1);
    expect(versionRead?.ResultType).toBe('simple');
  });

  it('refuses as redeem-failed without minting a token when the published snapshot does not parse (#146)', async () => {
    for (const bad of ['{', null, JSON.stringify({ formId: 'only-id' })]) {
      const provider = fakeProvider({
        rows: [fakeDistribution()],
        versions: [{ ID: 'version-1', DefinitionSnapshot: bad }],
      }).provider;
      const fetchImpl = fakeFetch({ success: true, token: 'redeemed-jwt' });
      const out = await redeemSlugToToken(deps({ provider, fetchImpl }), 'customer-survey');
      expect(out.ok).toBe(false);
      expect(out.reason).toBe('redeem-failed');
      expect(fetchImpl).not.toHaveBeenCalled();
    }
  });

  // The window and the cap are decided from the row already in hand; the version read costs a
  // round trip and is paid only by a link that is open and not full.
  it('does not read versions for a link its window or cap already refuses', async () => {
    for (const overrides of [
      { Status: 'Closed' as const },
      { OpenAt: new Date(Date.now() + 60_000) },
      { MaxResponses: 1, ResponseCount: 1 },
    ]) {
      const { provider, calls } = fakeProvider({ rows: [fakeDistribution(overrides)], versions: [] });
      const out = await redeemSlugToToken(deps({ provider }), 'customer-survey');
      expect(out.ok).toBe(false);
      expect(calls.map((c) => c.EntityName)).toEqual([FORM_DISTRIBUTION_ENTITY]);
    }
  });

  // Both true at once: the holder is told when it opens, which is the distribution's stated
  // intent and something they can act on; if it is still unpublished then, they are told that.
  it('reports not-yet-open, not unpublished, when both apply', async () => {
    const future = new Date(Date.now() + 60_000);
    const provider = fakeProvider({ rows: [fakeDistribution({ OpenAt: future })], versions: [] }).provider;
    const out = await redeemSlugToToken(deps({ provider }), 'customer-survey');
    expect(out.reason).toBe('distribution-not-yet-open');
  });

  // A database error is not "the author has not published"; it must not be reported as one.
  it('fails closed as redeem-failed, minting no token, when the version read fails', async () => {
    const provider = fakeProvider({ rows: [fakeDistribution()], versionReadFails: true }).provider;
    const fetchImpl = fakeFetch({ success: true, token: 'redeemed-jwt' });
    const out = await redeemSlugToToken(deps({ provider, fetchImpl }), 'customer-survey');
    expect(out.ok).toBe(false);
    expect(out.reason).toBe('redeem-failed');
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  // The expiry half of that window was checked but never exercised — the test above only ever
  // took the OpenAt branch, so a broken CloseAt comparison would have gone unnoticed at the door.
  it('returns distribution-closed once the closing date has passed', async () => {
    const past = new Date(Date.now() - 60_000);
    const provider = fakeProvider({ rows: [fakeDistribution({ CloseAt: past })] }).provider;
    const fetchImpl = fakeFetch({ success: true, token: 'redeemed-jwt' });
    const out = await redeemSlugToToken(deps({ provider, fetchImpl }), 'customer-survey');
    expect(out.ok).toBe(false);
    expect(out.reason).toBe('distribution-closed');
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('returns distribution-full when the response limit has been reached, minting no token', async () => {
    const provider = fakeProvider({
      rows: [fakeDistribution({ MaxResponses: 6, ResponseCount: 6 })],
    }).provider;
    const fetchImpl = fakeFetch({ success: true, token: 'redeemed-jwt' });
    const out = await redeemSlugToToken(deps({ provider, fetchImpl }), 'customer-survey');
    expect(out.ok).toBe(false);
    expect(out.reason).toBe('distribution-full');
    // The whole point of refusing at the door: no anonymous session is minted for a link
    // that cannot accept what it would invite the respondent to write.
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  // Documents the boundary rather than having driven it: paired with the test above, an
  // off-by-one in the cap breaks exactly one of the two, so the last slot stays claimable.
  it('still opens the form on the last remaining slot', async () => {
    const provider = fakeProvider({
      rows: [fakeDistribution({ MaxResponses: 6, ResponseCount: 5 })],
    }).provider;
    const out = await redeemSlugToToken(deps({ provider }), 'customer-survey');
    expect(out.ok).toBe(true);
    expect(out.token).toBe('redeemed-jwt');
  });

  it('returns no-token when the distribution has no PublicLinkToken', async () => {
    const provider = fakeProvider({ rows: [fakeDistribution({ PublicLinkToken: null })] }).provider;
    const out = await redeemSlugToToken(deps({ provider }), 'customer-survey');
    expect(out.ok).toBe(false);
    expect(out.reason).toBe('no-token');
  });

  // Adversarial review of #131. The builder puts a missing credential AHEAD of every calendar or
  // cap reason, and says why: "Telling someone their never-issued link is merely 'Scheduled' sends
  // them to edit a date when the actual problem is that the host never minted a token"
  // (`share-state.spec.ts`). The door had it last, so a tokenless scheduled link answered 503
  // "It opens on <date>" with a `Retry-After` naming that instant — a machine-readable promise the
  // same URL breaks the moment the date arrives, when it answers 409 instead.
  it('reports no-token, not not-yet-open, for a scheduled link that was never issued one', async () => {
    const provider = fakeProvider({
      rows: [fakeDistribution({ PublicLinkToken: null, OpenAt: new Date(Date.now() + 7 * 24 * 3600_000) })],
    }).provider;
    const out = await redeemSlugToToken(deps({ provider }), 'customer-survey');
    expect(out.reason).toBe('no-token');
    expect(out.opensAt).toBeUndefined();
  });

  // A link the author switched off is 'paused' to them whatever else is true of it, so the door
  // keeps reporting closed first — the one place its order is meant to outrank a missing token.
  it('still reports closed, not no-token, for a switched-off link that was never issued one', async () => {
    const provider = fakeProvider({
      rows: [fakeDistribution({ PublicLinkToken: null, Status: 'Closed' })],
    }).provider;
    const out = await redeemSlugToToken(deps({ provider }), 'customer-survey');
    expect(out.reason).toBe('distribution-closed');
  });

  // The version read costs a round trip; a link with no credential cannot be served whatever it
  // says, so it must not pay for one.
  it('does not read versions for a link that has no credential', async () => {
    const { provider, calls } = fakeProvider({ rows: [fakeDistribution({ PublicLinkToken: null })] });
    await redeemSlugToToken(deps({ provider }), 'customer-survey');
    expect(calls.map((c) => c.EntityName)).toEqual([FORM_DISTRIBUTION_ENTITY]);
  });

  it('redeems the token and returns the session JWT on success', async () => {
    const fetchImpl = fakeFetch({ success: true, token: 'redeemed-jwt' });
    const out = await redeemSlugToToken(deps({ fetchImpl }), 'customer-survey');
    expect(out.ok).toBe(true);
    expect(out.token).toBe('redeemed-jwt');
  });

  // The host page needs the form's identity (name, description) and the door has ALREADY read the
  // row that names the form. Handing it up is what keeps the route at one distribution read per
  // open instead of a second, identical one (bizapps-forms#120; the read cost is finding #6).
  it('hands the loaded distribution row up with the token, so the caller never re-reads it', async () => {
    const row = fakeDistribution({ Form: 'Customer Satisfaction Survey' });
    const provider = fakeProvider({ rows: [row] }).provider;
    const out = await redeemSlugToToken(deps({ provider }), 'customer-survey');
    expect(out.ok).toBe(true);
    expect(out.distribution).toBe(row);
  });

  it('POSTs the raw token to the redeem endpoint with format=json and a JSON body', async () => {
    const fetchImpl = fakeFetch({ success: true, token: 'redeemed-jwt' });
    await redeemSlugToToken(deps({ fetchImpl }), 'customer-survey');
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    const [url, init] = (fetchImpl as unknown as { mock: { calls: [string, RequestInit][] } }).mock.calls[0];
    expect(url).toBe('http://localhost:4121/magic-link/redeem?format=json');
    expect(init.method).toBe('POST');
    expect(JSON.parse(String(init.body))).toEqual({ token: 'raw-public-token' });
  });

  it('returns redeem-refused when core reports success=false', async () => {
    const fetchImpl = fakeFetch({ success: false, errorCode: 'expired' });
    const out = await redeemSlugToToken(deps({ fetchImpl }), 'customer-survey');
    expect(out.ok).toBe(false);
    expect(out.reason).toBe('redeem-refused');
  });

  it('returns redeem-refused when core succeeds but returns no token', async () => {
    const fetchImpl = fakeFetch({ success: true });
    const out = await redeemSlugToToken(deps({ fetchImpl }), 'customer-survey');
    expect(out.ok).toBe(false);
    expect(out.reason).toBe('redeem-refused');
  });

  it('returns redeem-unreachable when fetch throws (network down — fail-safe)', async () => {
    const out = await redeemSlugToToken(deps({ fetchImpl: throwingFetch() }), 'customer-survey');
    expect(out.ok).toBe(false);
    expect(out.reason).toBe('redeem-unreachable');
  });

  it('returns redeem-unreachable when the response body is not the expected shape', async () => {
    const fetchImpl = fakeFetch('not-an-object');
    const out = await redeemSlugToToken(deps({ fetchImpl }), 'customer-survey');
    expect(out.ok).toBe(false);
    expect(out.reason).toBe('redeem-unreachable');
  });

  // bizapps-forms#140. `/f/:slug` is the anonymous public entry point: a production failure has no
  // reproduction steps and no user to interview, so the log line IS the diagnosis. These assert
  // that one is emitted and what it carries — never that the source contains a `LogError` call.
  describe('says why the redeem failed', () => {
    /** A `fetch` stub that rejects the way a connect failure actually arrives. */
    function refusingFetch(): typeof fetch {
      return vi.fn(async () => {
        throw new Error('fetch failed: ECONNREFUSED 127.0.0.1:4121');
      }) as unknown as typeof fetch;
    }

    it('logs the slug, the endpoint and the error when the transport fails', async () => {
      const out = await redeemSlugToToken(deps({ fetchImpl: refusingFetch() }), 'customer-survey');
      expect(out.reason).toBe('redeem-unreachable');
      const logged = loggedLines();
      expect(logged).toContain('customer-survey');
      expect(logged).toContain('http://localhost:4121/magic-link/redeem');
      expect(logged).toContain('ECONNREFUSED');
    });

    it('logs the slug, the endpoint and the parse error when the body is not JSON', async () => {
      const out = await redeemSlugToToken(
        deps({ fetchImpl: fakeFetchRaw('<html>502 Bad Gateway</html>', { status: 502 }) }),
        'customer-survey',
      );
      expect(out.reason).toBe('redeem-unreachable');
      const logged = loggedLines();
      expect(logged).toContain('customer-survey');
      expect(logged).toContain('http://localhost:4121/magic-link/redeem');
      // The parser's own words, not a fixed sentence: Node has spelled this two ways across
      // versions ("Unexpected token < in JSON at position 0" and "Unexpected token '<', ..."),
      // and pinning either makes this test a Node-version assertion instead of a logging one.
      expect(logged).toContain('Unexpected token');
    });

    it('logs the slug and the endpoint when the body is JSON of some other shape', async () => {
      const out = await redeemSlugToToken(
        deps({ fetchImpl: fakeFetch({ notARedeemResult: true }) }),
        'customer-survey',
      );
      expect(out.reason).toBe('redeem-unreachable');
      const logged = loggedLines();
      expect(logged).toContain('customer-survey');
      expect(logged).toContain('http://localhost:4121/magic-link/redeem');
    });

    // The line whose absence cost a two-repository source read to learn that the answer had been
    // "Too many redemption attempts. Try again later." all along. Core sends the sentence; the door
    // threw it away unread.
    //
    // Since bizapps-forms#139 landed, THIS shape is the `rate-limited` reason rather than a plain
    // refusal — the respondent now gets a 429 with a wait instead of a 502. That does not retire
    // the log line: a door being throttled is a capacity signal the operator still needs, and it
    // is the only place core's own words appear. The refusal case gets its own test below.
    it("logs core's own errorCode and message when the redeem is rate-limited", async () => {
      const out = await redeemSlugToToken(
        deps({
          fetchImpl: fakeFetch(
            { success: false, errorCode: 'rate_limited', error: 'Too many redemption attempts. Try again later.' },
            { status: 429 },
          ),
        }),
        'customer-survey',
      );
      expect(out.reason).toBe('rate-limited');
      const logged = loggedLines();
      expect(logged).toContain('customer-survey');
      expect(logged).toContain('rate_limited');
      expect(logged).toContain('Too many redemption attempts. Try again later.');
    });

    it("logs core's own errorCode and message when the endpoint refuses on the token's merits", async () => {
      const out = await redeemSlugToToken(
        deps({
          fetchImpl: fakeFetch(
            { success: false, errorCode: 'invalid', error: 'This link has been revoked.' },
            { status: 410 },
          ),
        }),
        'customer-survey',
      );
      expect(out.reason).toBe('redeem-refused');
      const logged = loggedLines();
      expect(logged).toContain('customer-survey');
      expect(logged).toContain('invalid');
      expect(logged).toContain('This link has been revoked.');
      expect(logged).toContain('410');
    });

    it('logs the refusal when core reports success with no token', async () => {
      const out = await redeemSlugToToken(deps({ fetchImpl: fakeFetch({ success: true }) }), 'customer-survey');
      expect(out.reason).toBe('redeem-refused');
      expect(loggedLines()).toContain('customer-survey');
    });

    it('distinguishes an unreachable endpoint from a refusal', async () => {
      const unreachable = await redeemSlugToToken(deps({ fetchImpl: refusingFetch() }), 'customer-survey');
      const refused = await redeemSlugToToken(
        deps({ fetchImpl: fakeFetch({ success: false, errorCode: 'revoked', error: 'Revoked.' }) }),
        'customer-survey',
      );
      expect(unreachable.reason).not.toBe(refused.reason);
    });

    // bizapps-forms#194 review, F4. Severity is a property of the CALLER's expectation, and
    // `postRedeem` is a shared frame that cannot see which caller it serves. A resume pointer is
    // SINGLE-USE, so core answering `consumed` is the designed two-tab / restored-tab outcome, which
    // `refusedRedeem` handles as a benign 'open-elsewhere'. The door's PublicLinkToken is multi-use,
    // so `consumed` there is genuinely anomalous. The two must not share a severity.
    describe('a refusal the caller expects is news, not an error', () => {
      it('logs a consumed resume pointer at status level, never as an error', async () => {
        const fetchImpl = fakeFetch(
          { success: false, errorCode: 'consumed', error: 'Invite already redeemed or expired.' },
          { status: 410 },
        );
        const out = await redeemRawToken(
          { redeemUrl: 'http://localhost:4121/magic-link/redeem', fetchImpl },
          'raw-resume-pointer',
          'customer-survey',
        );
        // The contract its own callers judge is unchanged: they read errorCode and status.
        expect(out?.errorCode).toBe('consumed');
        expect(out?.status).toBe(410);
        // Still logged — losing the line would re-open bizapps-forms#140 on this path.
        expect(statusLines()).toContain('customer-survey');
        expect(statusLines()).toContain('consumed');
        // But not as an error. This is the whole assertion.
        expect(loggedLines()).not.toContain('consumed');
        expect(logError).not.toHaveBeenCalled();
      });

      it('still logs a refusal the caller does NOT expect as an error', async () => {
        const fetchImpl = fakeFetch(
          { success: false, errorCode: 'invalid', error: 'This link has been revoked.' },
          { status: 410 },
        );
        await redeemRawToken(
          { redeemUrl: 'http://localhost:4121/magic-link/redeem', fetchImpl },
          'raw-resume-pointer',
          'customer-survey',
        );
        expect(loggedLines()).toContain('invalid');
        expect(loggedLines()).toContain('This link has been revoked.');
      });

      it('keeps consumed an ERROR on the door, whose link is multi-use', async () => {
        const fetchImpl = fakeFetch(
          { success: false, errorCode: 'consumed', error: 'Invite already redeemed or expired.' },
          { status: 410 },
        );
        const out = await redeemSlugToToken(deps({ fetchImpl }), 'customer-survey');
        expect(out.reason).toBe('redeem-refused');
        expect(loggedLines()).toContain('consumed');
      });
    });

    // Both are credentials. A log line is durable, is shipped to aggregators, and outlives the
    // session — the one place a magic-link token must never be written.
    it('never writes the raw PublicLinkToken or the minted JWT to the log', async () => {
      const shapes: Array<typeof fetch> = [
        refusingFetch(),
        fakeFetchRaw('<html>502 Bad Gateway</html>', { status: 502 }),
        fakeFetch({ notARedeemResult: true }),
        fakeFetch({ success: false, errorCode: 'revoked', error: 'This link has been revoked.' }),
        fakeFetch({ success: true }),
        fakeFetch({ success: true, token: 'minted-session-jwt' }),
      ];
      for (const fetchImpl of shapes) {
        await redeemSlugToToken(deps({ fetchImpl }), 'customer-survey');
      }
      const logged = loggedLines();
      // First that there is a log at all: two `not.toContain` on an empty string pass for the
      // wrong reason, and this assertion is the whole point of the change above it.
      expect(logged.length).toBeGreaterThan(0);
      expect(logged).not.toContain('raw-public-token');
      expect(logged).not.toContain('minted-session-jwt');
    });
  });

  // bizapps-forms#139. Core rate-limits `/magic-link/redeem` by IP (20/min) and says so precisely:
  // 429, `Retry-After`, and a body naming the reason. Collapsing all of that into 'redeem-failed'
  // told a classroom, an office behind NAT or a conference wifi that the server was broken.
  describe('a rate-limited redeem', () => {
    const RATE_LIMIT_BODY = {
      success: false,
      errorCode: 'invalid',
      error: 'Too many redemption attempts. Try again later.',
    };

    it('is reported as rate-limited, not as a failed redeem', async () => {
      const fetchImpl = fakeFetch(RATE_LIMIT_BODY, { status: 429 });
      const out = await redeemSlugToToken(deps({ fetchImpl }), 'customer-survey');
      expect(out.ok).toBe(false);
      expect(out.reason).toBe('rate-limited');
    });

    it('carries the wait from Retry-After so the page can name it', async () => {
      const fetchImpl = fakeFetch(RATE_LIMIT_BODY, { status: 429, headers: { 'Retry-After': '54' } });
      const out = await redeemSlugToToken(deps({ fetchImpl }), 'customer-survey');
      expect(out.retryAfterSeconds).toBe(54);
    });

    // draft-7 is what MJ configures. `RateLimit: limit=20, remaining=0, reset=42` carries the same
    // number as `Retry-After`, so a hop that drops one still leaves the door something to say.
    it('falls back to the draft-7 RateLimit reset when Retry-After is absent', async () => {
      const fetchImpl = fakeFetch(RATE_LIMIT_BODY, {
        status: 429,
        headers: { RateLimit: 'limit=20, remaining=0, reset=42' },
      });
      const out = await redeemSlugToToken(deps({ fetchImpl }), 'customer-survey');
      expect(out.retryAfterSeconds).toBe(42);
    });

    it('still refuses, naming no wait, when neither header survives', async () => {
      const fetchImpl = fakeFetch(RATE_LIMIT_BODY, { status: 429 });
      const out = await redeemSlugToToken(deps({ fetchImpl }), 'customer-survey');
      expect(out.reason).toBe('rate-limited');
      expect(out.retryAfterSeconds).toBeUndefined();
    });

    it('reads the refusal from the body when the status did not survive the hop', async () => {
      const fetchImpl = fakeFetch(RATE_LIMIT_BODY, { status: 200 });
      const out = await redeemSlugToToken(deps({ fetchImpl }), 'customer-survey');
      expect(out.reason).toBe('rate-limited');
    });

    // The mirror of the case above, and the likelier hop of the two. A CDN, an nginx or an API
    // gateway that refuses on its own account answers 429 with ITS OWN page — HTML, or JSON of a
    // different shape — so the STATUS is intact and the body is gone. Reading the body FIRST and
    // giving up when it will not parse threw away a refusal the door had already been told about,
    // and the respondent landed back on the 502 outage page this whole change exists to remove.
    it('reads the refusal from the status when the BODY did not survive the hop', async () => {
      const fetchImpl = fakeFetchRaw('<html><body>429 Too Many Requests</body></html>', {
        status: 429,
        headers: { 'Retry-After': '54' },
      });
      const out = await redeemSlugToToken(deps({ fetchImpl }), 'customer-survey');
      expect(out.reason).toBe('rate-limited');
      expect(out.retryAfterSeconds).toBe(54);
    });

    // Same hop, a body that IS json but is the gateway's shape rather than core's.
    it('reads the refusal from the status when the body is JSON of the wrong shape', async () => {
      const fetchImpl = fakeFetch({ message: 'rate limit exceeded' }, { status: 429 });
      const out = await redeemSlugToToken(deps({ fetchImpl }), 'customer-survey');
      expect(out.reason).toBe('rate-limited');
    });

    // The other half of the rule, and the reason this cannot simply be "trust the status". An
    // unreadable body with a status that proves NOTHING must stay the generic failure: fabricating
    // a refusal out of a 500 or a 200 would be the same mistake in the opposite direction.
    it.each([500, 200, 410])('leaves an unreadable body on the generic failure at status %i', async (status) => {
      const fetchImpl = fakeFetchRaw('<html>not json</html>', { status });
      const out = await redeemSlugToToken(deps({ fetchImpl }), 'customer-survey');
      // `redeem-unreachable` since bizapps-forms#140 split the single reason: we asked and never
      // got a usable answer. It renders the same 502 page, which is what this test is about.
      expect(out.reason).toBe('redeem-unreachable');
    });

    // The trap: `errorCode: 'invalid'` is ALSO what core sends for a malformed token, an unknown or
    // revoked invite, and an inactive issuing user — all HTTP 410. Reading the code alone would
    // answer "too many attempts from this network" to someone holding a revoked link.
    it('does not mistake a revoked or malformed token for a rate limit', async () => {
      const fetchImpl = fakeFetch(
        { success: false, errorCode: 'invalid', error: 'Malformed token.' },
        { status: 410 },
      );
      const out = await redeemSlugToToken(deps({ fetchImpl }), 'customer-survey');
      // `redeem-refused` since bizapps-forms#140: core answered and said no. Still the 502 page,
      // still not the rate-limit page, which is the distinction this test defends.
      expect(out.reason).toBe('redeem-refused');
    });

    it('leaves an unreachable endpoint on the generic failure', async () => {
      const out = await redeemSlugToToken(deps({ fetchImpl: throwingFetch() }), 'customer-survey');
      expect(out.reason).toBe('redeem-unreachable');
    });

    // An upstream that ACCEPTS the connection and then says nothing is not the same failure as one
    // that refuses it: the first never rejects, so the door waits on it. `handleMetered` holds one
    // of `FORMS_REDEEM_MAX_IN_FLIGHT` process-wide slots for the whole request, so without a
    // deadline here the UPSTREAM's latency decides how long a slot is held — and a wedged core
    // turns a bounded resource into an exhausted one, which the door then reports as its own load
    // ("This form is receiving a lot of traffic right now"). Deleting the signal must fail a test.
    it('gives the redeem POST a deadline, so a stalled upstream cannot hold an in-flight slot', async () => {
      let seen: RequestInit | undefined;
      const fetchImpl = vi.fn(async (_url: string, init?: RequestInit) => {
        seen = init;
        return {
          ok: true,
          status: 200,
          headers: new Headers(),
          json: async () => ({ success: true, token: 'redeemed-jwt' }),
        } as Response;
      }) as unknown as typeof fetch;

      await redeemSlugToToken(deps({ fetchImpl }), 'customer-survey');

      expect(seen?.signal).toBeInstanceOf(AbortSignal);
      // Armed rather than already spent: a signal that arrives aborted would refuse every redeem.
      expect(seen?.signal?.aborted).toBe(false);
    });

    // A wait the door cannot stand behind is worse than none: `Retry-After: 0` invites an immediate
    // retry that refuses again, the header also permits an HTTP-date, and an absurd value would be
    // echoed onto the wire and park a monitor for the rest of the day.
    it('ignores a retry hint that is not a usable number of seconds', async () => {
      for (const value of ['0', '-5', 'Wed, 09 Sep 2026 14:17:25 GMT', '999999']) {
        const fetchImpl = fakeFetch(RATE_LIMIT_BODY, { status: 429, headers: { 'Retry-After': value } });
        const out = await redeemSlugToToken(deps({ fetchImpl }), 'customer-survey');
        expect(out.reason).toBe('rate-limited');
        expect(out.retryAfterSeconds).toBeUndefined();
      }
    });
  });
});

/**
 * The door's half of the shared refusal-precedence table (`contracts/link-precedence.ts`).
 *
 * The builder's half is asserted by `share-state.precedence.spec.ts` against the SAME cases, so a
 * change to either surface's ordering fails one of the two suites and names the case. This exists
 * because a review of #118 claimed the two agreed after checking one pair of states — see the
 * table's own header.
 */
describe('the door follows the shared refusal precedence', () => {
  const NOW = new Date('2026-06-15T12:00:00Z');
  const PAST = new Date('2026-01-01T00:00:00Z');
  const FUTURE = new Date('2027-01-01T00:00:00Z');
  const instant = (r: RelativeInstant): Date | null => (r === 'past' ? PAST : r === 'future' ? FUTURE : null);

  const distributionFor = (facts: LinkPrecedenceFacts): mjBizAppsFormsFormDistributionEntityType =>
    fakeDistribution({
      Status: facts.Status,
      IsActive: facts.IsActive,
      PublicLinkToken: facts.PublicLinkToken,
      OpenAt: instant(facts.OpenAt),
      CloseAt: instant(facts.CloseAt),
      MaxResponses: facts.MaxResponses,
      ResponseCount: facts.ResponseCount,
    });

  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(NOW);
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  for (const testCase of LINK_PRECEDENCE_CASES) {
    it(testCase.name, async () => {
      const provider = fakeProvider({ rows: [distributionFor(testCase.facts)] }).provider;
      const out = await redeemSlugToToken(deps({ provider }), 'customer-survey');

      if (testCase.respondentReason === null) {
        // The row raises no objection; the door goes on to the published-version check and, with a
        // published form and a working stub redeem, admits the link.
        expect(out.ok).toBe(true);
        return;
      }
      expect(out.ok).toBe(false);
      expect(out.reason).toBe(testCase.respondentReason);
    });
  }
});

// Core rate-limits /magic-link/redeem per `req.ip`, and this POST is made from inside the MJAPI
// process — so with no address forwarded, every respondent in the deployment shares one bucket and
// the 21st form open per minute is refused for everyone (bizapps-forms register row 29). Forms
// already sets `trust proxy` itself (http/RequestIdentityMiddleware.ts), so core honours what is
// forwarded here; nothing in MJ has to change.
describe('the address the door forwards to core', () => {
  it('sends the resolved respondent address as X-Forwarded-For', async () => {
    const { fetchImpl, sent } = capturingFetch({ success: true, token: 'redeemed-jwt' });

    await redeemSlugToToken(deps({ fetchImpl, clientIp: '198.51.100.7' }), 'customer-survey');

    expect(sent).toHaveLength(1);
    expect(sent[0].headers['x-forwarded-for']).toBe('198.51.100.7');
  });

  it('sends exactly one entry, so the hop arithmetic is the same at every trusted hop count', async () => {
    // Express's proxy-addr clamps to the LEFT-MOST address available, so a single entry resolves
    // to `req.ip` at trust-proxy 1, 2 and 3 alike. Appending to an inbound header instead would
    // make the result depend on FORMS_TRUSTED_PROXY_HOPS matching a chain this call never took.
    const { fetchImpl, sent } = capturingFetch({ success: true, token: 'redeemed-jwt' });

    await redeemSlugToToken(deps({ fetchImpl, clientIp: '198.51.100.7' }), 'customer-survey');

    expect(sent[0].headers['x-forwarded-for']).not.toContain(',');
  });

  // The call re-enters this same process's pre-auth chain, where the X-Forwarded-For-at-zero-hops
  // warning would otherwise read it as proof of a load balancer (gauntlet #272, F1).
  it('marks the call as Forms\' own, so the proxy-hops warning can tell it from a proxied request', async () => {
    const { fetchImpl, sent } = capturingFetch({ success: true, token: 'redeemed-jwt' });

    await redeemSlugToToken(deps({ fetchImpl, clientIp: '198.51.100.7' }), 'customer-survey');

    expect(sent[0].headers[FORMS_SELF_CALL_HEADER]).toBe('redeem');
  });

  it('omits the header when the caller could not be identified', async () => {
    // No address is a real, expected state: a socket already gone, or a deployment that has not
    // mounted the identity middleware. Forwarding an empty or invented value would be worse than
    // forwarding nothing — Express would parse it and core would bucket and AUDIT the fiction.
    const { fetchImpl, sent } = capturingFetch({ success: true, token: 'redeemed-jwt' });

    await redeemSlugToToken(deps({ fetchImpl, clientIp: undefined }), 'customer-survey');

    expect(sent[0].headers['x-forwarded-for']).toBeUndefined();
  });

  it('still sends content-type and accept', async () => {
    const { fetchImpl, sent } = capturingFetch({ success: true, token: 'redeemed-jwt' });

    await redeemSlugToToken(deps({ fetchImpl, clientIp: '198.51.100.7' }), 'customer-survey');

    expect(sent[0].headers['content-type']).toBe('application/json');
    expect(sent[0].headers.accept).toBe('application/json');
  });

  it('forwards the address on the resume path too', async () => {
    // `redeemRawToken` is the resume routes' redeem and goes through the same `postRedeem`, so it
    // had the identical defect. One door, one fix.
    const { fetchImpl, sent } = capturingFetch({ success: true, token: 'redeemed-jwt' });

    await redeemRawToken(
      { redeemUrl: 'http://localhost:4121/magic-link/redeem', fetchImpl, clientIp: '198.51.100.9' },
      'mj_ml_rawtoken',
      'customer-survey',
    );

    expect(sent[0].headers['x-forwarded-for']).toBe('198.51.100.9');
  });
});

// C-A (gauntlet #207). The door's own docstring promises that "an empty or invented value would be
// worse than silence, because Express would parse it and core would bucket and audit the fiction".
// Until now only the EMPTY half was enforced (`if (clientIp)`), so a value that was not an address
// went straight through. These pin the other half, on the wire, where core would read it.
describe('the door never hands core something that is not an address', () => {
  it('strips a source port before forwarding, keeping the address', async () => {
    // Core's limiter takes req.ip verbatim, so a port would give one caller a fresh bucket per
    // connection — the bypass `stripSourcePort` exists to close, one layer down.
    const { fetchImpl, sent } = capturingFetch({ success: true, token: 'redeemed-jwt' });

    await redeemSlugToToken(deps({ fetchImpl, clientIp: '203.0.113.7:52431' }), 'customer-survey');

    expect(sent[0].headers['x-forwarded-for']).toBe('203.0.113.7');
  });

  it('omits the header for an over-long value rather than costing core its audit row', async () => {
    // MagicLinkRedemption.IPAddress is NVARCHAR(64) and core's audit write is best-effort: it logs
    // the rejection and mints the session anyway, so the redemption leaves NO row at all.
    const { fetchImpl, sent } = capturingFetch({ success: true, token: 'redeemed-jwt' });

    await redeemSlugToToken(deps({ fetchImpl, clientIp: 'x'.repeat(300) }), 'customer-survey');

    expect(sent[0].headers['x-forwarded-for']).toBeUndefined();
  });

  it('omits the header for a value that is not an address at all', async () => {
    const { fetchImpl, sent } = capturingFetch({ success: true, token: 'redeemed-jwt' });

    await redeemSlugToToken(deps({ fetchImpl, clientIp: 'not-an-address' }), 'customer-survey');

    expect(sent[0].headers['x-forwarded-for']).toBeUndefined();
  });

  it('still forwards a clean address, so the fix it exists for keeps working', async () => {
    const { fetchImpl, sent } = capturingFetch({ success: true, token: 'redeemed-jwt' });

    await redeemSlugToToken(deps({ fetchImpl, clientIp: '198.51.100.7' }), 'customer-survey');

    expect(sent[0].headers['x-forwarded-for']).toBe('198.51.100.7');
  });

  it('applies the same guard on the RESUME leg — one door, one rule', async () => {
    const { fetchImpl, sent } = capturingFetch({ success: true, token: 'redeemed-jwt' });

    await redeemRawToken(
      { redeemUrl: 'http://127.0.0.1:4000/magic-link/redeem', fetchImpl, clientIp: '203.0.113.7:52431' },
      'mj_ml_raw',
      'customer-survey',
    );

    expect(sent[0].headers['x-forwarded-for']).toBe('203.0.113.7');
  });
});


/**
 * `GET /f/:slug/i/:token` — a recipient's PERSONAL link (identified-respondents plan Task A2). The token is the
 * recipient's own invite, not the distribution's shared one, and an `Email` distribution has no
 * shared token at all — so the door judges the link exactly as `/f/:slug` does, minus the
 * shared-token requirement, and redeems the token from the URL.
 */
describe('redeemPersonalLinkToToken', () => {
  beforeEach(() => {
    logError.mockClear();
    logStatus.mockClear();
  });

  const emailLink = (over: Partial<mjBizAppsFormsFormDistributionEntityType> = {}) =>
    fakeDistribution({ ChannelType: 'Email', PublicLinkToken: null, MagicLinkInviteID: null, ...over });

  it('redeems the personal token on an Email distribution that holds no shared token', async () => {
    const { fetchImpl, sent } = capturingFetch({ success: true, token: 'recipient-jwt' });
    const bodies: string[] = [];
    const recording = (async (input: RequestInfo | URL, options?: RequestInit) => {
      bodies.push(String(options?.body ?? ''));
      return fetchImpl(input, options);
    }) as typeof fetch;

    const outcome = await redeemPersonalLinkToToken(
      deps({ provider: fakeProvider({ rows: [emailLink()] }).provider, fetchImpl: recording }),
      'customer-survey',
      'personal-raw-token',
    );

    expect(outcome.ok).toBe(true);
    expect(outcome.token).toBe('recipient-jwt');
    expect(sent).toHaveLength(1);
    expect(JSON.parse(bodies[0])).toEqual({ token: 'personal-raw-token' });
  });

  it('refuses a closed link without spending the token', async () => {
    const fetchImpl = fakeFetch({ success: true, token: 'never' });

    const outcome = await redeemPersonalLinkToToken(
      deps({ provider: fakeProvider({ rows: [emailLink({ Status: 'Closed' })] }).provider, fetchImpl }),
      'customer-survey',
      'personal-raw-token',
    );

    expect(outcome.ok).toBe(false);
    expect(outcome.reason).toBe('distribution-closed');
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('refuses an empty token as a refused redeem, without calling core', async () => {
    const fetchImpl = fakeFetch({ success: true, token: 'never' });

    const outcome = await redeemPersonalLinkToToken(deps({ fetchImpl }), 'customer-survey', '   ');

    expect(outcome.ok).toBe(false);
    expect(outcome.reason).toBe('redeem-refused');
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('answers a token core refuses (revoked, exhausted) with the refused page', async () => {
    const outcome = await redeemPersonalLinkToToken(
      deps({ provider: fakeProvider({ rows: [emailLink()] }).provider, fetchImpl: fakeFetch({ success: false, errorCode: 'revoked' }) }),
      'customer-survey',
      'personal-raw-token',
    );

    expect(outcome.ok).toBe(false);
    expect(outcome.reason).toBe('redeem-refused');
  });

  it('GET of a personal link does not mark Opened: it reads the link and redeems, and touches no recipient', async () => {
    // A mail scanner or link preview fetches every URL in an email. If this GET moved the
    // recipient's status, "Opened" would mean "an anti-virus product read the inbox". The status is
    // marked by the widget's own form load (GetRespondentForm), which a scanner does not perform.
    const fake = fakeProvider({ rows: [emailLink()] });

    await redeemPersonalLinkToToken(deps({ provider: fake.provider }), 'customer-survey', 'personal-raw-token');

    expect(new Set(fake.calls.map((c) => c.EntityName))).toEqual(new Set([FORM_DISTRIBUTION_ENTITY, FORM_VERSION_ENTITY, FORM_ENTITY]));
    expect(fake.calls.every((c) => c.ResultType === 'simple')).toBe(true);
  });
});

describe('redeemSlugToToken — batched RunViews gate', () => {
  it('batches FormVersion and Form checks into a single RunViews call when the provider supports RunViews', async () => {
    const base = fakeProvider({ rows: [fakeDistribution()] });
    let runViewsCalls = 0;
    const provider: RedeemRunViewProvider = {
      RunView: base.provider.RunView,
      RunViews: async <T = unknown>(params: RunViewParams[], user?: UserInfo): Promise<RunViewResult<T>[]> => {
        runViewsCalls += 1;
        return Promise.all(params.map((p) => base.provider.RunView<T>(p, user)));
      },
    };
    const { fetchImpl } = capturingFetch({ success: true, token: 'batched-jwt' });

    const outcome = await redeemSlugToToken(deps({ provider, fetchImpl }), 'customer-survey');

    expect(outcome.ok).toBe(true);
    expect(outcome.token).toBe('batched-jwt');
    expect(runViewsCalls).toBe(1);
    expect(base.calls.map((c) => c.EntityName)).toEqual([
      FORM_DISTRIBUTION_ENTITY,
      FORM_VERSION_ENTITY,
      FORM_ENTITY,
    ]);
  });
});

