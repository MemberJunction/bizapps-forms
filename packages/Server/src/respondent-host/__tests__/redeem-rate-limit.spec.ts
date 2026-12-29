/**
 * The `/f/:slug` meter — the per-caller half, and the ordering property it silently depends on.
 *
 * The ordering test is the important one, and since #181 it guards a different thing than it used
 * to. `GET /f/:slug` no longer registers through `ConfigureExpressApp` — it is contributed by
 * `GetPreAuthMiddleware`, in the same `app.use` chain as the global identity handler. What makes
 * the global copy arrive FIRST is only import order in `packages/Server/src/index.ts`, since
 * ClassFactory order is import order. So the harness below deliberately builds the adverse order —
 * the route in the stack before the identity handler — and requires the ceiling to bite anyway,
 * which is what proves the route's own `requestIdentityHandler()` mount is load-bearing rather
 * than decorative.
 *
 * That order is also still literally MJ's for anything left in the old hook: `ConfigureExpressApp`
 * runs inside MJServer's middleware-collection loop (`index.ts:824`), while the pre-auth handlers
 * it gathers are not `app.use`-d until `index.ts:1158`. Express dispatches layers in registration
 * order, so a route contributed through `ConfigureExpressApp` — `POST /f/:slug/resume` is now the
 * only Forms one — is registered BEFORE the identity middleware and never sees it.
 *
 * That is not a hypothetical: it is why the meter admitted every request at
 * `FORMS_REDEEM_IP_MAX=3`. `currentRequestIdentity()` returned undefined, `abuseIdentity`
 * returned undefined, and `checkRedeemRateLimit` took its deliberate "cannot identify the
 * caller, admit everything" branch on every call — a gate that reported itself installed and
 * was not. These tests pin the real order so the seam cannot regress back into it.
 *
 * `@memberjunction/server` is mocked because importing it for real runs `loadConfig()` at module
 * load and throws without a live MJ config (same reason `RequestIdentityMiddleware.spec.ts` and
 * `WidgetBundleMiddleware.spec.ts` do it).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@memberjunction/server', () => ({
  BaseServerMiddleware: class {
    GetPreAuthMiddleware(): unknown[] {
      return [];
    }
  },
  configInfo: { magicLink: {}, userHandling: {} },
}));

// The middleware's boot-time readiness probe reads the database and core config. None of that is
// what these tests are about, and leaving it real would make the wiring test need a live host.
vi.mock('@memberjunction/core', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@memberjunction/core')>()),
  RunView: class {},
}));
vi.mock('@memberjunction/generic-database-provider', () => ({
  UserCache: { Instance: { GetSystemUser: () => undefined, UserByName: () => undefined } },
}));
vi.mock('@mj-biz-apps/forms-core-entities-server', async (importOriginal) => ({
  // The rate limiter, the request-identity store and the in-flight limiter live here now (#303
  // Task 8) and are the real ones — they are what this file is about.
  ...(await importOriginal<typeof import('@mj-biz-apps/forms-core-entities-server')>()),
  getMagicLinkProvisioningConfig: () => ({ roleName: 'Form Respondent' }),
  // The middleware's isolated-provider helpers and the automation principal moved into this package
  // (#303); pass-throughs, because provider isolation is not what this file is about.
  withLazyIsolatedProvider: async <T>(_purpose: string, work: (acquire: () => Promise<Record<string, never>>) => Promise<T>): Promise<T> =>
    work(async () => ({})),
  withIsolatedProvider: async <T>(_purpose: string, work: (provider: Record<string, never>) => Promise<T>): Promise<T> => work({}),
  resolveAutomationPrincipal: () => null,
}));
vi.mock('../captcha-demand', () => ({ readCaptchaDemand: async () => ({ ok: true, demand: undefined }) }));
vi.mock('../host-readiness', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../host-readiness')>()),
  assessRespondentReadiness: () => [],
}));

/** The caller key the resume route built for its rate limiter — the fact under test. */
let capturedCallerKey: string | undefined;

vi.mock('../resume-deps', () => ({
  makeDeviceResumeDeps: (ctx: { callerKey: string }) => {
    capturedCallerKey = ctx.callerKey;
    // Every member of `DeviceResumeDeps`, read off the interface rather than guessed — the build
    // typechecks specs, and an incomplete stub fails there rather than here.
    return {
      loadDistribution: async () => ({ lookup: 'absent' as const }),
      loadResponse: async () => undefined,
      redeem: async () => ({ ok: false }),
      mint: async () => ({ ok: false }),
      revoke: async () => undefined,
      inviteFor: async () => ({ ok: false }),
      revokeInvite: async () => undefined,
      scopeOf: () => undefined,
      allowRequest: async () => true,
      cookieFor: () => '',
      clearCookie: () => '',
      callerKey: ctx.callerKey,
    };
  },
}));

import express, { type Application } from 'express';
import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';

import { RequestIdentityMiddleware, requestIdentityHandler } from '../../http/RequestIdentityMiddleware';
import {
  checkRedeemRateLimit,
  redeemInFlightLimiter,
  redeemRateLimitMax,
  resetRedeemInFlightForTests,
} from '../redeem-rate-limit';
// Type only: the class itself is imported dynamically inside the tests that need it, so that
// `vi.mock` is in place before the module is evaluated. `import type` is erased at compile time
// and does not load the module, so it cannot defeat that.
import type { RespondentHostMiddleware } from '../RespondentHostMiddleware';
import { FormsRateLimiter, currentRequestIdentity } from '@mj-biz-apps/forms-core-entities-server';

afterEach(() => {
  delete process.env.FORMS_REDEEM_IP_MAX;
  delete process.env.FORMS_REDEEM_MAX_IN_FLIGHT;
  delete process.env.FORMS_TRUSTED_PROXY_HOPS;
  resetRedeemInFlightForTests();
});

/**
 * Build an app the way MJServer does: routes contributed by `ConfigureExpressApp` FIRST, the
 * pre-auth identity handlers `app.use`-d only afterwards.
 */
async function withMjOrderedApp(
  addRoute: (app: Application) => void,
  run: (baseUrl: string) => Promise<void>,
): Promise<void> {
  const app = express();
  // 1. MJServer index.ts:824 — inside the collection loop.
  addRoute(app);
  // 2. MJServer index.ts:1158 — long after every ConfigureExpressApp route already exists.
  for (const handler of new RequestIdentityMiddleware().GetPreAuthMiddleware()) {
    app.use(handler);
  }
  const server: Server = await new Promise((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  try {
    await run(`http://127.0.0.1:${(server.address() as AddressInfo).port}`);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
}

/** MJServer's order — see the note in `RespondentHostMiddleware.spec.ts`. */
async function mountRespondentHostLikeMJServer(app: Application, middleware: RespondentHostMiddleware): Promise<void> {
  await middleware.ConfigureExpressApp?.(app);
  for (const handler of middleware.GetPreAuthMiddleware()) {
    app.use(handler);
  }
}

describe('the /f/:slug route in MJ\'s real registration order', () => {
  it('sees NO ambient identity from the globally mounted pre-auth middleware', async () => {
    // Documents the constraint the fix exists for. If this ever starts returning a hash, MJ has
    // changed its mounting order and `requestIdentityHandler` on the route may be redundant.
    await withMjOrderedApp(
      (app) => {
        app.get('/f/:slug', (_req, res) => {
          res.json({ ipHash: currentRequestIdentity()?.ipHash ?? null });
        });
      },
      async (baseUrl) => {
        const body = await (await fetch(`${baseUrl}/f/abc`)).json();
        expect(body.ipHash).toBeNull();
      },
    );
  });

  it('DOES get an identity when the route carries the handler itself', async () => {
    await withMjOrderedApp(
      (app) => {
        app.get('/f/:slug', requestIdentityHandler(), (_req, res) => {
          res.json({ ipHash: currentRequestIdentity()?.ipHash ?? null });
        });
      },
      async (baseUrl) => {
        const body = await (await fetch(`${baseUrl}/f/abc`)).json();
        expect(body.ipHash).toMatch(/^[0-9a-f]{64}$/);
      },
    );
  });

  it('keys that identity on the peer, not on a header the caller wrote', async () => {
    await withMjOrderedApp(
      (app) => {
        app.get('/f/:slug', requestIdentityHandler(), (_req, res) => {
          res.json({ ipHash: currentRequestIdentity()?.ipHash ?? null });
        });
      },
      async (baseUrl) => {
        const plain = await (await fetch(`${baseUrl}/f/abc`)).json();
        const spoofed = await (
          await fetch(`${baseUrl}/f/abc`, { headers: { 'x-forwarded-for': '9.9.9.9' } })
        ).json();
        expect(spoofed.ipHash).toBe(plain.ipHash);
      },
    );
  });
});

describe('checkRedeemRateLimit', () => {
  beforeEach(() => {
    // A fresh window per test: the limiter is a process-wide singleton, so a key reused across
    // tests would carry the previous test's hits and make the order of the file matter.
    FormsRateLimiter.Instance.resetForTests();
  });

  it('admits up to the ceiling and refuses the next request from the same caller', async () => {
    process.env.FORMS_REDEEM_IP_MAX = '3';
    const caller = 'a'.repeat(64);
    // Sequential on purpose: each charge must land before the next is consulted.
    const verdicts: boolean[] = [];
    for (let i = 0; i < 4; i++) {
      verdicts.push((await checkRedeemRateLimit(caller)).allowed);
    }
    expect(verdicts).toEqual([true, true, true, false]);
  });

  it('tells a refused caller how long to wait', async () => {
    process.env.FORMS_REDEEM_IP_MAX = '1';
    const caller = 'b'.repeat(64);
    await checkRedeemRateLimit(caller);
    const refused = await checkRedeemRateLimit(caller);
    expect(refused.allowed).toBe(false);
    expect(refused.retryAfterMs).toBeGreaterThan(0);
  });

  it('gives each caller their own budget', async () => {
    process.env.FORMS_REDEEM_IP_MAX = '1';
    await checkRedeemRateLimit('c'.repeat(64));
    // A different caller must not inherit the first one's spent budget: a shared bucket would let
    // one caller refuse the form for everyone, which is the failure the IP keying exists to avoid.
    expect((await checkRedeemRateLimit('d'.repeat(64))).allowed).toBe(true);
  });

  it('admits everything when the caller cannot be identified', async () => {
    process.env.FORMS_REDEEM_IP_MAX = '1';
    // Deliberate no-op rather than a shared bucket — see the module note. Two calls, both admitted.
    expect((await checkRedeemRateLimit(undefined)).allowed).toBe(true);
    expect((await checkRedeemRateLimit(undefined)).allowed).toBe(true);
  });
});

describe('redeemRateLimitMax', () => {
  // Core caps /magic-link/redeem at 20 per 60s per IP, and this gate sits in front of it ON THE
  // PAGE ROUTE: every `/f/:slug` open that gets past here spends a DB read and an outbound POST
  // to core's redeem, one-for-one. A default above core's made that route's meter unreachable —
  // core refused at 21 first, after the work was already done, so the friendlier 429 this door
  // composes could never fire on its own account.
  //
  // NOTE: this does not hold for a returning respondent. The host page auto-POSTs `/resume`
  // whenever a resume cookie is present, and that leg does a SECOND core redeem charged to its
  // own `resume:` bucket rather than to this meter — so for that caller core's cap binds first,
  // at half the opens this default implies (see `redeemRateLimitMax`'s docstring). This test only
  // pins the default value, not the "fronts core's" framing for that caller.
  it("defaults to core's own redeem cap", () => {
    expect(redeemRateLimitMax()).toBe(20);
  });

  it.each(['', '   ', '0', '-5', 'abc'])('falls back to 20 for %j', (raw) => {
    process.env.FORMS_REDEEM_IP_MAX = raw;
    expect(redeemRateLimitMax()).toBe(20);
  });

  it('honours a valid override', () => {
    process.env.FORMS_REDEEM_IP_MAX = '7';
    expect(redeemRateLimitMax()).toBe(7);
  });
});


describe('RespondentHostMiddleware wiring', () => {
  // The route used to be an `app.get` layer and this test used to count the handlers on it. It is
  // a pre-auth handler now, so there is no layer to inspect — and the structural assertion was
  // always a proxy for the thing that matters: that the per-IP meter can SEE a caller. A guard
  // mutation run showed nothing else covers the wiring, so it is asserted here behaviourally:
  // drop the ceiling to 1 and the second request from the same peer must be refused. With no
  // identity, `checkRedeemRateLimit(undefined)` admits everything and both come back 200-or-5xx.
  it('meters the page per caller, which needs the identity the route establishes', async () => {
    process.env.FORMS_REDEEM_IP_MAX = '1';
    FormsRateLimiter.Instance.resetForTests();
    const { RespondentHostMiddleware } = await import('../RespondentHostMiddleware');

    const app = express();
    await mountRespondentHostLikeMJServer(app, new RespondentHostMiddleware());
    // Mounted the way MJServer does it — and, for this test, the way that would NOT help.
    for (const handler of new RequestIdentityMiddleware().GetPreAuthMiddleware()) {
      app.use(handler);
    }
    const server: Server = await new Promise((resolve) => {
      const s = app.listen(0, '127.0.0.1', () => resolve(s));
    });
    try {
      const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
      const first = await fetch(`${base}/f/anything`);
      const second = await fetch(`${base}/f/anything`);

      expect(first.status).not.toBe(429);
      expect(second.status).toBe(429);
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });

  // The reason the route carries its own identity handler even though it is pre-auth now. The
  // global copy's position in the chain is ClassFactory registration order, which is module import
  // order in `packages/Server/src/index.ts` — it happens to be first today. This mounts it LAST,
  // the order that would leave a trusting route unmetered, and the meter must still bite.
  it('meters per caller even when the global identity handler is mounted after it', async () => {
    process.env.FORMS_REDEEM_IP_MAX = '1';
    FormsRateLimiter.Instance.resetForTests();
    const { RespondentHostMiddleware } = await import('../RespondentHostMiddleware');

    const app = express();
    // Deliberately inverted: the host's pre-auth handlers first, the identity middleware after.
    await mountRespondentHostLikeMJServer(app, new RespondentHostMiddleware());
    for (const handler of new RequestIdentityMiddleware().GetPreAuthMiddleware()) {
      app.use(handler);
    }
    const server: Server = await new Promise((resolve) => {
      const s = app.listen(0, '127.0.0.1', () => resolve(s));
    });
    try {
      const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
      await fetch(`${base}/f/anything`);
      expect((await fetch(`${base}/f/anything`)).status).toBe(429);
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });
});

describe('the process-wide in-flight cap', () => {
  it('defaults to 25', () => {
    expect(redeemInFlightLimiter().TryEnter()).toBe(true);
    for (let i = 1; i < 25; i += 1) {
      expect(redeemInFlightLimiter().TryEnter()).toBe(true);
    }
    // 26th is refused: the default really is 25, not "some number".
    expect(redeemInFlightLimiter().TryEnter()).toBe(false);
  });

  it('reads FORMS_REDEEM_MAX_IN_FLIGHT', () => {
    process.env.FORMS_REDEEM_MAX_IN_FLIGHT = '2';
    resetRedeemInFlightForTests();

    expect(redeemInFlightLimiter().TryEnter()).toBe(true);
    expect(redeemInFlightLimiter().TryEnter()).toBe(true);
    expect(redeemInFlightLimiter().TryEnter()).toBe(false);
  });

  it('is ONE limiter for the process, however many times it is asked for', () => {
    // Module-level rather than per-instance on purpose: ClassFactory may instantiate the
    // middleware more than once, and a per-instance cap would multiply the bound it exists to be.
    process.env.FORMS_REDEEM_MAX_IN_FLIGHT = '1';
    resetRedeemInFlightForTests();

    expect(redeemInFlightLimiter().TryEnter()).toBe(true);
    expect(redeemInFlightLimiter().TryEnter()).toBe(false);
  });

  it('releases a slot on the ERROR path, not only the happy one', async () => {
    // The `finally` is the whole safety of the cap: a slot leaked on an error path mints
    // permanent lost capacity, invisible until the day the cap is the thing standing between the
    // service and a flood. Here the redeem itself throws (no database in a unit test), so every
    // request takes the error path — and the route must still be usable afterwards.
    process.env.FORMS_REDEEM_MAX_IN_FLIGHT = '1';
    resetRedeemInFlightForTests();
    const { RespondentHostMiddleware } = await import('../RespondentHostMiddleware');

    const app = express();
    await mountRespondentHostLikeMJServer(app, new RespondentHostMiddleware());
    const server: Server = await new Promise((resolve) => {
      const s = app.listen(0, '127.0.0.1', () => resolve(s));
    });
    try {
      const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
      const first = await fetch(`${base}/f/anything`);
      const second = await fetch(`${base}/f/anything`);

      // Neither is 503: the first request's slot came back before the second asked for one.
      expect(first.status).not.toBe(503);
      expect(second.status).not.toBe(503);
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });
});

describe('POST /f/:slug/resume', () => {
  // Same root cause as #181's compression bug: a route registered through `ConfigureExpressApp`
  // never sees the globally mounted pre-auth identity handler, so `currentRequestIdentity()` was
  // always undefined here and the rate-limit key fell back to the slug. That is ONE bucket for the
  // whole form — one caller could spend every respondent's resume budget.
  it('keys its rate limit on the caller, not on the form', async () => {
    capturedCallerKey = undefined;
    const { RespondentHostMiddleware } = await import('../RespondentHostMiddleware');

    const app = express();
    await mountRespondentHostLikeMJServer(app, new RespondentHostMiddleware());
    for (const handler of new RequestIdentityMiddleware().GetPreAuthMiddleware()) {
      app.use(handler);
    }
    const server: Server = await new Promise((resolve) => {
      const s = app.listen(0, '127.0.0.1', () => resolve(s));
    });
    try {
      const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
      await fetch(`${base}/f/any-slug/resume`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', cookie: 'mjf_resume=pointer' },
        body: '{}',
      });

      // A 64-hex peer hash, not `slug:any-slug`.
      expect(capturedCallerKey).toMatch(/^[0-9a-f]{64}$/);
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });
});
