import { beforeEach, describe, expect, it, vi } from 'vitest';

const logged: string[] = [];

beforeEach(() => {
  logged.length = 0;
});

vi.mock('@memberjunction/core', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@memberjunction/core')>();
  return {
    ...actual,
    LogError: (message: string) => {
      logged.push(message);
    },
  };
});

import {
  runForget,
  runRemember,
  runResume,
  type DeviceResumeDeps,
  type ResumeDistribution,
  type ResumeDistributionLookup,
  type ResumeResponseRow,
} from '../device-resume.service';
import { matchResumeRoute } from '../resume-routes';

const SLUG = 'share-link-3gc41';
const DIST_ID = 'd1111111-0000-4000-8000-000000000001';
const ROW_ID = '9da322e6-0000-4000-8000-000000000001';
const OTHER_ROW_ID = '33910b9e-0000-4000-8000-000000000002';
const TOKEN = 'mj_ml_cookie';
const EMAILED_TOKEN = 'mj_ml_emailed';
const OWNER_SESSION = 'sess-first';
const HELD_INVITE_ID = 'e7c1b0a2-0000-4000-8000-0000000000aa';

interface Recorder {
  redeems: string[];
  mints: string[];
  revokes: { responseId: string; deviceOnly: boolean }[];
  revokedInvites: { inviteId: string; responseId: string }[];
}

interface DepsConfig {
  distribution?: Partial<ResumeDistribution> | null | 'unavailable';
  response?: Partial<ResumeResponseRow> | null;
  /** The response a second, differently-scoped lookup returns (the cookie-conflict case). */
  otherResponse?: Partial<ResumeResponseRow> | null;
  redeem?: { ok?: boolean; errorCode?: string; status?: number };
  mintFails?: boolean;
  inviteResourceId?: string;
  scopeOf?: string;
  allow?: boolean;
  /** `/forget` failure-tolerance tests: reject `inviteFor` instead of resolving it. */
  inviteForRejects?: Error;
  /** `/forget` failure-tolerance tests: reject `revoke` instead of resolving it. */
  revokeRejects?: Error;
}

function makeDeps(config: DepsConfig = {}): { deps: DeviceResumeDeps; rec: Recorder } {
  const rec: Recorder = { redeems: [], mints: [], revokes: [], revokedInvites: [] };
  const distributionLookup: ResumeDistributionLookup =
    config.distribution === 'unavailable'
      ? { lookup: 'unavailable' }
      : config.distribution === null
        ? { lookup: 'absent' }
        : {
            lookup: 'found',
            distribution: { id: DIST_ID, allowDeviceResume: true, closeAt: null, ...config.distribution },
          };
  const response: ResumeResponseRow | undefined =
    config.response === null
      ? undefined
      : {
          id: ROW_ID,
          status: 'Partial',
          anonymousSessionId: OWNER_SESSION,
          formDistributionId: DIST_ID,
          clientIdProven: false,
          ...config.response,
        };
  const other: ResumeResponseRow | undefined =
    config.otherResponse === undefined
      ? undefined
      : config.otherResponse === null
        ? undefined
        : {
            id: OTHER_ROW_ID,
            status: 'Partial',
            anonymousSessionId: OWNER_SESSION,
            formDistributionId: DIST_ID,
            clientIdProven: false,
            ...config.otherResponse,
          };

  const deps: DeviceResumeDeps = {
    loadDistribution: async () => distributionLookup,
    loadResponse: async (id) => (id === ROW_ID ? response : other),
    redeem: async (token) => {
      rec.redeems.push(token);
      const r = config.redeem ?? {};
      return r.ok === false || r.errorCode || r.status
        ? { ok: false, errorCode: r.errorCode, status: r.status }
        : { ok: true, token: 'JWT-2' };
    },
    mint: async ({ responseId }) => {
      rec.mints.push(responseId);
      return config.mintFails
        ? { ok: false }
        : { ok: true, rawToken: 'mj_ml_rotated', expiresAt: new Date(Date.now() + 86_400_000) };
    },
    revoke: async (args) => {
      if (config.revokeRejects) {
        throw config.revokeRejects;
      }
      rec.revokes.push(args);
    },
    inviteFor: async () => {
      if (config.inviteForRejects) {
        throw config.inviteForRejects;
      }
      return {
        ok: true,
        resourceId: config.inviteResourceId,
        inviteId: config.inviteResourceId ? HELD_INVITE_ID : undefined,
      };
    },
    revokeInvite: async (args) => {
      rec.revokedInvites.push(args);
    },
    scopeOf: () => config.scopeOf ?? ROW_ID,
    allowRequest: async () => config.allow !== false,
    cookieFor: (token, maxAge) => `mjf_resume=${token}; Max-Age=${maxAge}`,
    clearCookie: () => 'mjf_resume=; Max-Age=0',
    callerKey: 'ip-hash',
  };
  return { deps, rec };
}

describe('matchResumeRoute', () => {
  it.each([
    ['POST', `/f/${SLUG}/resume`, 'resume'],
    ['POST', `/f/${SLUG}/remember`, 'remember'],
    ['POST', `/f/${SLUG}/forget`, 'forget'],
  ])('matches %s %s', (method, path, action) => {
    expect(matchResumeRoute(method, path)).toEqual({ action, slug: SLUG });
  });

  it.each([
    ['GET', `/f/${SLUG}/resume`],
    ['POST', `/f/${SLUG}`],
    ['POST', '/f//resume'],
    ['POST', '/f/a/b/resume'],
    ['POST', `/f/${SLUG}/something-else`],
  ])('does not match %s %s', (method, path) => {
    expect(matchResumeRoute(method, path)).toBeUndefined();
  });
});

describe('runResume', () => {
  it('refuses a closed distribution BEFORE redeeming, so no use is burned', async () => {
    const { deps, rec } = makeDeps({ distribution: { doorRefusal: 'distribution-closed' } });

    const out = await runResume(deps, { slug: SLUG, cookieToken: TOKEN });

    expect(out.status).toBe(410);
    expect(out.reason).toBe('door-closed');
    expect(rec.redeems).toHaveLength(0);
  });

  it('rotates the pointer on success and returns the response-scoped session', async () => {
    const { deps, rec } = makeDeps();

    const out = await runResume(deps, { slug: SLUG, cookieToken: TOKEN });

    expect(out.status).toBe(200);
    expect(out.body).toEqual({ token: 'JWT-2' });
    expect(out.setCookie).toContain('mjf_resume=mj_ml_rotated');
    expect(rec.mints).toEqual([ROW_ID]);
  });

  it('does NOT clear the cookie when core says the token was already consumed', async () => {
    // Two tabs, or a restored session. The other tab won the compare-and-swap and has ALREADY
    // rotated this jar's cookie — there is one jar per profile. Clearing here discards the
    // winner's fresh pointer, and the loser then starts a SECOND draft that the next reopen
    // resumes, orphaning the real one.
    const { deps } = makeDeps({ redeem: { errorCode: 'consumed' } });

    const out = await runResume(deps, { slug: SLUG, cookieToken: TOKEN });

    expect(out.status).toBe(410);
    expect(out.reason).toBe('open-elsewhere');
    expect(out.setCookie).toBeUndefined();
  });

  it('does NOT clear the cookie when core REFUSED THE REDEEM FOR RATE LIMITING', async () => {
    // Core answers its redeem rate limit with HTTP 429 and body
    // `{ success:false, errorCode:'invalid', error:'Too many redemption attempts...' }`
    // (MJServer/src/auth/magicLink/MagicLinkRouter.ts). `invalid` is OVERLOADED — core also sends
    // it, at 410, for a malformed, unknown or revoked invite. Only the STATUS separates them, and
    // clearing on the transient one destroys the browser's single pointer to a live draft because
    // of a refusal that clears itself in sixty seconds.
    const { deps } = makeDeps({ redeem: { ok: false, errorCode: 'invalid', status: 429 } });

    const out = await runResume(deps, { slug: SLUG, cookieToken: TOKEN });

    expect(out.reason).toBe('rate-limited');
    expect(out.setCookie).toBeUndefined();
  });

  it('refuses cross-site resume from an unlisted Origin BEFORE redeeming when embeddable (#209)', async () => {
    const { deps, rec } = makeDeps({
      distribution: { embeddable: true, allowedOrigins: '["https://careers.acme.com"]' },
    });

    const out = await runResume(deps, {
      slug: SLUG,
      cookieToken: TOKEN,
      requestOrigin: 'https://evil.example',
    });

    expect(out.status).toBe(403);
    expect(out.setCookie).toBeUndefined();
    expect(rec.redeems).toHaveLength(0);
  });

  it('allows cross-site resume from an authored Origin and rotates with partitioned cookie (#209)', async () => {
    const seenPartitioned: Array<boolean | undefined> = [];
    const { deps } = makeDeps({
      distribution: { embeddable: true, allowedOrigins: '["https://careers.acme.com"]' },
    });
    const origCookieFor = deps.cookieFor;
    deps.cookieFor = (token, maxAge, partitioned) => {
      seenPartitioned.push(partitioned);
      return origCookieFor(token, maxAge, partitioned);
    };

    const out = await runResume(deps, {
      slug: SLUG,
      cookieToken: TOKEN,
      requestOrigin: 'https://careers.acme.com',
    });

    expect(out.status).toBe(200);
    expect(seenPartitioned).toEqual([true]);
  });

  it('does NOT clear the cookie when the redeem failed for a reason that may not last', async () => {
    // 5xx and a transport failure are the same shape of mistake as the rate limit: the pointer has
    // not been shown to be dead, so destroying it is a guess in the destructive direction. Only a
    // refusal that PROVES the pointer is dead may clear it.
    const { deps } = makeDeps({ redeem: { ok: false, errorCode: 'server_error', status: 500 } });

    const out = await runResume(deps, { slug: SLUG, cookieToken: TOKEN });

    expect(out.setCookie).toBeUndefined();
  });

  it.each(['expired', 'revoked', 'not-found', undefined])(
    'clears the cookie when the pointer is genuinely dead (%s)',
    async (errorCode) => {
      const { deps } = makeDeps({ redeem: { ok: false, errorCode, status: 410 } });

      const out = await runResume(deps, { slug: SLUG, cookieToken: TOKEN });

      expect(out.reason).toBe('dead-pointer');
      expect(out.setCookie).toContain('Max-Age=0');
    },
  );

  it('clears the cookie without redeeming when the owner turned device resume off', async () => {
    const { deps, rec } = makeDeps({ distribution: { allowDeviceResume: false } });

    const out = await runResume(deps, { slug: SLUG, cookieToken: TOKEN });

    expect(out.reason).toBe('disabled');
    expect(out.setCookie).toContain('Max-Age=0');
    expect(rec.redeems).toHaveLength(0);
  });

  it('clears the cookie without redeeming when the distribution does not exist', async () => {
    const { deps, rec } = makeDeps({ distribution: null });

    const out = await runResume(deps, { slug: SLUG, cookieToken: TOKEN });

    expect(out.status).toBe(410);
    expect(out.reason).toBe('disabled');
    expect(out.setCookie).toContain('Max-Age=0');
    expect(rec.redeems).toHaveLength(0);
  });

  it('does NOT clear the cookie when reading the distribution failed (#189)', async () => {
    // A transient RunView failure (connection blip, deadlock victim) proves nothing about the
    // pointer. Clearing here destroys the browser's only copy of the raw resume token and orphans
    // the respondent's live draft.
    const { deps, rec } = makeDeps({ distribution: 'unavailable' });

    const out = await runResume(deps, { slug: SLUG, cookieToken: TOKEN });

    expect(out.status).toBe(410);
    expect(out.reason).toBe('redeem-failed');
    expect(out.setCookie).toBeUndefined();
    expect(rec.redeems).toHaveLength(0);
  });

  it('still resumes when the rotation mint fails, and clears the spent pointer', async () => {
    const { deps } = makeDeps({ mintFails: true });

    const out = await runResume(deps, { slug: SLUG, cookieToken: TOKEN });

    expect(out.status).toBe(200);
    expect(out.body).toEqual({ token: 'JWT-2' });
    expect(out.setCookie).toContain('Max-Age=0');
  });

  it("accepts the emailed link's token from the body, and gives that device a pointer too", async () => {
    // The rule that unifies the channels: EVERY successful response-scoped redeem on the host ends
    // by minting a device invite, so opening the emailed link on a new device earns same-device
    // resume there with no further step.
    const { deps, rec } = makeDeps();

    const out = await runResume(deps, { slug: SLUG, bodyToken: EMAILED_TOKEN });

    expect(rec.redeems).toEqual([EMAILED_TOKEN]);
    expect(out.setCookie).toContain('mjf_resume=mj_ml_rotated');
  });

  it('prefers the body token over the cookie when both arrive', async () => {
    const { deps, rec } = makeDeps();

    await runResume(deps, { slug: SLUG, cookieToken: TOKEN, bodyToken: EMAILED_TOKEN });

    expect(rec.redeems).toEqual([EMAILED_TOKEN]);
  });

  it('refuses with no pointer at all, and never calls core', async () => {
    const { deps, rec } = makeDeps();

    const out = await runResume(deps, { slug: SLUG });

    expect(out.status).toBe(410);
    expect(out.reason).toBe('no-pointer');
    expect(rec.redeems).toHaveLength(0);
  });

  it('refuses a rate-limited caller before touching the database', async () => {
    const { deps, rec } = makeDeps({ allow: false });

    const out = await runResume(deps, { slug: SLUG, cookieToken: TOKEN });

    expect(out.status).toBe(429);
    expect(rec.redeems).toHaveLength(0);
  });
});

describe('runRemember', () => {
  const args = { slug: SLUG, responseId: ROW_ID, sessionId: OWNER_SESSION, scopeId: DIST_ID };

  it('mints a pointer for a draft the caller owns', async () => {
    const { deps, rec } = makeDeps();

    const out = await runRemember(deps, args);

    expect(out.status).toBe(204);
    expect(out.setCookie).toContain('mjf_resume=mj_ml_rotated');
    expect(rec.mints).toEqual([ROW_ID]);
  });

  it('mints nothing without the owning session id, however valid the JWT and the row', async () => {
    // The review's second must-fix. Without the header there is no ownership proof at all on a
    // first sitting, and minting on a bare response id hands a bearer to anyone who can name one.
    const { deps, rec } = makeDeps();

    const out = await runRemember(deps, { ...args, sessionId: '   ' });

    expect(out.status).toBe(400);
    expect(rec.mints).toHaveLength(0);
  });

  it('mints nothing for a row owned by a different session', async () => {
    const { deps, rec } = makeDeps({ response: { anonymousSessionId: 'somebody-else' } });

    const out = await runRemember(deps, args);

    expect(out.status).toBe(403);
    expect(rec.mints).toHaveLength(0);
  });

  it('mints nothing for an UNOWNED row without the client-id proof', async () => {
    // `responseIsOurs` answers "ours" for ANY caller on a blank-owner row — safe at the write,
    // where the lookups demand the SourceMetadata proof to find the row at all, and not here,
    // where the response id arrived in a request body. Without the proof, naming the UUID must
    // not be enough to mint a bearer credential.
    const { deps, rec } = makeDeps({ response: { anonymousSessionId: '', clientIdProven: false } });

    const out = await runRemember(deps, args);

    expect(out.status).toBe(403);
    expect(rec.mints).toHaveLength(0);
  });

  it('mints for an unowned row that carries the client-id proof (the genuinely headerless flow)', async () => {
    // The widget-minted 122-bit id recorded in SourceMetadata is the only capability a headerless
    // sitting has — the same one `findResumableResponseById` accepts on the submit path.
    const { deps, rec } = makeDeps({ response: { anonymousSessionId: '', clientIdProven: true } });

    const out = await runRemember(deps, args);

    expect(out.status).toBe(204);
    expect(rec.mints).toEqual([ROW_ID]);
  });

  it('still mints for a RESUMED session on an unowned row with no proof — the scope names the row', async () => {
    // A verified response-scoped JWT was minted from an invite naming this very row: strictly
    // stronger evidence than the SourceMetadata proof, and what keeps pre-client-id drafts
    // resumable.
    const { deps, rec } = makeDeps({ response: { anonymousSessionId: '', clientIdProven: false } });

    const out = await runRemember(deps, { ...args, sessionId: 'sess-second', scopeId: ROW_ID });

    expect(out.status).toBe(204);
    expect(rec.mints).toEqual([ROW_ID]);
  });

  it('mints nothing when the row came through a DIFFERENT link than the JWT names', async () => {
    const { deps, rec } = makeDeps({ response: { formDistributionId: 'another-link' } });

    expect((await runRemember(deps, args)).status).toBe(403);
    expect(rec.mints).toHaveLength(0);
  });

  it('mints nothing when the row does not say which link it came through', async () => {
    // "Cannot tell" is a refusal, never a pass — which is also what makes the CodeGen-blocked
    // column fail closed rather than silently skipping the guard.
    const { deps, rec } = makeDeps({ response: { formDistributionId: undefined } });

    expect((await runRemember(deps, args)).status).toBe(403);
    expect(rec.mints).toHaveLength(0);
  });

  it('mints nothing for a row that is not a live draft', async () => {
    const { deps, rec } = makeDeps({ response: { status: 'Complete' } });

    expect((await runRemember(deps, args)).status).toBe(409);
    expect(rec.mints).toHaveLength(0);
  });

  it('refuses to replace a cookie that names a DIFFERENT live draft', async () => {
    // The other half of the two-tab fix: the loser tab's first autosave arrives holding the
    // winner's rotated pointer, and overwriting it abandons the real draft.
    const { deps, rec } = makeDeps({ inviteResourceId: OTHER_ROW_ID, otherResponse: {} });

    const out = await runRemember(deps, { ...args, cookieToken: TOKEN });

    expect(out.status).toBe(409);
    expect(out.setCookie).toBeUndefined();
    expect(rec.mints).toHaveLength(0);
  });

  it('replaces a cookie that names a draft which is no longer live', async () => {
    const { deps, rec } = makeDeps({ inviteResourceId: OTHER_ROW_ID, otherResponse: { status: 'Complete' } });

    const out = await runRemember(deps, { ...args, cookieToken: TOKEN });

    expect(out.status).toBe(204);
    expect(rec.mints).toEqual([ROW_ID]);
  });

  it('re-mints happily when the cookie already names THIS draft', async () => {
    const { deps, rec } = makeDeps({ inviteResourceId: ROW_ID });

    const out = await runRemember(deps, { ...args, cookieToken: TOKEN });

    expect(out.status).toBe(204);
    expect(rec.mints).toEqual([ROW_ID]);
  });

  it('mints nothing and sets no cookie when the switch is off, and says nothing went wrong', async () => {
    const { deps, rec } = makeDeps({ distribution: { allowDeviceResume: false } });

    const out = await runRemember(deps, args);

    expect(out.status).toBe(204);
    expect(out.setCookie).toBeUndefined();
    expect(rec.mints).toHaveLength(0);
  });

  it('mints nothing and leaves any existing cookie untouched when reading the distribution failed (#189)', async () => {
    const { deps, rec } = makeDeps({ distribution: 'unavailable' });

    const out = await runRemember(deps, { ...args, cookieToken: TOKEN });

    expect(out.status).toBe(204);
    expect(out.setCookie).toBeUndefined();
    expect(rec.mints).toHaveLength(0);
  });

  it('leaves the respondent unaffected when the mint itself fails', async () => {
    const { deps } = makeDeps({ mintFails: true });

    const out = await runRemember(deps, args);

    expect(out.status).toBe(204);
    expect(out.setCookie).toBeUndefined();
  });

  it('mints a pointer for a RESUMED session, whose JWT names the row rather than the link', async () => {
    // #193. After `/resume` the page swaps in the RESPONSE-scoped session, and the widget mints a
    // new `x-session-id` on every page load — so on the ordinary happy path NEITHER of the old
    // clauses could match, and a completely normal fill was logged as an ownership violation once
    // per resumed sitting.
    const { deps, rec } = makeDeps();

    const out = await runRemember(deps, { ...args, sessionId: 'sess-second', scopeId: ROW_ID });

    expect(out.status).toBe(204);
    expect(rec.mints).toEqual([ROW_ID]);
  });

  it("mints nothing for a session scoped to somebody ELSE's row", async () => {
    // The refusal that has to survive #193: a verified scope is only ever proof about the row it
    // names, so naming a different row is exactly as foreign as naming none.
    const { deps, rec } = makeDeps();

    const out = await runRemember(deps, { ...args, sessionId: 'sess-second', scopeId: OTHER_ROW_ID });

    expect(out.status).toBe(403);
    expect(rec.mints).toHaveLength(0);
  });

  it('still refuses a DISTRIBUTION-scoped caller whose link does not match the row', async () => {
    // Unchanged by #193, and restated beside it: widening the rule for a response-scoped caller
    // must not widen it for the link-scoped one the design review's finding 2 was about.
    const { deps, rec } = makeDeps({ response: { formDistributionId: 'another-link' } });

    const out = await runRemember(deps, { ...args, sessionId: 'sess-second', scopeId: DIST_ID });

    expect(out.status).toBe(403);
    expect(rec.mints).toHaveLength(0);
  });

  it('folds the case of the scoped id, which SQL Server hands back uppercased', async () => {
    // MJ mints primary keys client-side in lowercase and SQL Server returns them uppercased, so a
    // case-sensitive comparison would pass here and refuse every resumed fill on a real host.
    const { deps, rec } = makeDeps();

    const out = await runRemember(deps, {
      ...args,
      sessionId: 'sess-second',
      scopeId: ROW_ID.toUpperCase(),
    });

    expect(out.status).toBe(204);
    expect(rec.mints).toEqual([ROW_ID]);
  });

  it('refuses a draft that came through a DIFFERENT link than the slug in the URL', async () => {
    // The slug's distribution decides two things — `allowDeviceResume` and the invite's `closeAt` —
    // while the only link check compared the row against the caller's JWT scope, never against the
    // distribution actually in hand. Nothing upstream binds the JWT's scope to the URL's slug, so a
    // draft belonging to link A, reached at link B's URL with A's own JWT, was minted under B's
    // switch and B's expiry: A's `AllowDeviceResume=0` bypassed, and a credential outliving A.
    const { deps, rec } = makeDeps({ distribution: { id: 'a-different-link' } });

    const out = await runRemember(deps, { ...args, scopeId: DIST_ID });

    expect(out.status).toBe(403);
    expect(rec.mints).toHaveLength(0);
  });

  it('refuses the cross-link draft even for a RESUMED session, whose scope names the row', async () => {
    // The response-scoped exemption is about which SESSION may act, not about which FORM this is.
    // A verified scope proves the caller owns the row; it says nothing about the slug they arrived at.
    const { deps, rec } = makeDeps({ distribution: { id: 'a-different-link' } });

    const out = await runRemember(deps, { ...args, sessionId: 'sess-second', scopeId: ROW_ID });

    expect(out.status).toBe(403);
    expect(rec.mints).toHaveLength(0);
  });

  it('still mints for a resumed session on a row whose link was never recorded', async () => {
    // NO REGRESSION FOR HISTORICAL ROWS. `FormDistributionID` is nullable and was added by the #138
    // migration, so every draft created before it has no link at all — 1484 of 1487 rows in the dev
    // database at the time of writing. Demanding a link match from those would refuse virtually
    // every existing draft and re-break #193 far more widely than the bug it fixed. An unknown link
    // stays exactly as it was: refused for a link-scoped caller, allowed for one the row names.
    const { deps, rec } = makeDeps({
      distribution: { id: 'a-different-link' },
      response: { formDistributionId: undefined },
    });

    const out = await runRemember(deps, { ...args, sessionId: 'sess-second', scopeId: ROW_ID });

    expect(out.status).toBe(204);
    expect(rec.mints).toEqual([ROW_ID]);
  });

  it('retires the pointer it supersedes, leaving ONE live invite per draft', async () => {
    // `pointerConflict` calls the cookie naming THIS draft "the ordinary re-mint" and waves it
    // through — but the mint that follows only ever INSERTED, so the invite the cookie held stayed
    // Active, UseCount=0, and genuinely redeemable for up to 15 days. The owner never spends it
    // again, so a copy of it redeems invisibly instead of surfacing as the "visible failure at the
    // owner's next reopen" that the one-use rotation is supposed to buy (resume-deps.ts:65-67).
    const { deps, rec } = makeDeps({ inviteResourceId: ROW_ID });

    const out = await runRemember(deps, {
      ...args,
      sessionId: 'sess-second',
      scopeId: ROW_ID,
      cookieToken: TOKEN,
    });

    expect(out.status).toBe(204);
    expect(rec.mints).toEqual([ROW_ID]);
    expect(rec.revokedInvites).toEqual([{ inviteId: HELD_INVITE_ID, responseId: ROW_ID }]);
  });

  it('retires nothing when the mint fails, so a failed re-mint cannot strand the device', async () => {
    // ORDER IS THE SECURITY DECISION. Retiring the held pointer BEFORE minting would, on a mint
    // failure, leave the browser holding a cookie that is already dead — and the route's existing
    // fail-soft deliberately keeps the old pointer alive in exactly that case.
    const { deps, rec } = makeDeps({ inviteResourceId: ROW_ID, mintFails: true });

    const out = await runRemember(deps, {
      ...args,
      sessionId: 'sess-second',
      scopeId: ROW_ID,
      cookieToken: TOKEN,
    });

    expect(out.status).toBe(204);
    expect(out.setCookie).toBeUndefined();
    expect(rec.revokedInvites).toHaveLength(0);
  });

  it('refuses /remember from an unlisted Origin when the distribution is embeddable (#209)', async () => {
    const { deps, rec } = makeDeps({
      distribution: { embeddable: true, allowedOrigins: '["https://careers.acme.com"]' },
    });

    const out = await runRemember(deps, { ...args, requestOrigin: 'https://evil.example' });

    expect(out.status).toBe(403);
    expect(out.setCookie).toBeUndefined();
    expect(rec.mints).toHaveLength(0);
  });
});

describe('runForget', () => {
  it('revokes only the device invites, and clears the cookie', async () => {
    const { deps, rec } = makeDeps({ inviteResourceId: ROW_ID });

    const out = await runForget(deps, { slug: SLUG, cookieToken: TOKEN });

    expect(rec.revokes).toEqual([{ responseId: ROW_ID, deviceOnly: true }]);
    expect(out.setCookie).toContain('Max-Age=0');
  });

  it('still clears the cookie and logs the slug when inviteFor rejects (isolated provider could not be created)', async () => {
    // #265: the resume routes now open an isolated provider per request, so a dependency that used
    // to only ever resolve or answer `{ ok: false }` can now REJECT — an isolation failure or a DB
    // error surfaces as a rejected promise. The pointer clear is what the person pressing "start
    // over" can see, so it must happen regardless, but the failure must not vanish silently.
    const { deps, rec } = makeDeps({ inviteForRejects: new Error('could not create an isolated provider') });

    const out = await runForget(deps, { slug: SLUG, cookieToken: TOKEN });

    expect(out.status).toBe(204);
    expect(out.setCookie).toContain('Max-Age=0');
    expect(rec.revokes).toHaveLength(0);
    expect(logged.some((message) => message.includes(SLUG))).toBe(true);
  });

  it('still clears the cookie and logs the response id when revoke rejects after inviteFor resolves', async () => {
    const { deps, rec } = makeDeps({ inviteResourceId: 'r1', revokeRejects: new Error('transaction rolled back') });

    const out = await runForget(deps, { slug: SLUG, cookieToken: TOKEN });

    expect(out.status).toBe(204);
    expect(out.setCookie).toContain('Max-Age=0');
    expect(rec.revokes).toHaveLength(0);
    // The precise phrase the implementation logs, not a bare 'r1' — a loose substring match could
    // pass on text an earlier, unrelated test happened to log, since `logged` is a module-level
    // array cleared only by this file's own `beforeEach`.
    expect(logged.some((message) => message.includes('for response r1'))).toBe(true);
  });

  it('clears the cookie even when there is no pointer to revoke', async () => {
    const { deps, rec } = makeDeps();

    const out = await runForget(deps, { slug: SLUG });

    expect(out.status).toBe(204);
    expect(out.setCookie).toContain('Max-Age=0');
    expect(rec.revokes).toHaveLength(0);
  });

  it('clears BOTH unpartitioned and CHIPS partitioned cookie variants on a secure host (#209)', async () => {
    const { deps } = makeDeps({ inviteResourceId: ROW_ID });
    deps.clearCookie = (partitioned) =>
      partitioned
        ? 'mjf_resume=; Path=/f/s; Max-Age=0; HttpOnly; Secure; SameSite=None; Partitioned'
        : 'mjf_resume=; Path=/f/s; Max-Age=0; HttpOnly; Secure; SameSite=Lax';

    const out = await runForget(deps, { slug: SLUG, cookieToken: TOKEN });

    expect(out.status).toBe(204);
    expect(Array.isArray(out.setCookie)).toBe(true);
    expect(out.setCookie).toEqual([
      'mjf_resume=; Path=/f/s; Max-Age=0; HttpOnly; Secure; SameSite=Lax',
      'mjf_resume=; Path=/f/s; Max-Age=0; HttpOnly; Secure; SameSite=None; Partitioned',
    ]);
  });
});
