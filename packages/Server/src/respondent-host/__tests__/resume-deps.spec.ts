/**
 * Provider threading through the device-resume dependency adapter (#265).
 *
 * `makeDeviceResumeDeps` is the seam between the pure route bodies (`device-resume.service.ts`) and
 * the database — every dependency that touches it must run on `ResumeDepsContext.acquireProvider()`'s
 * instance, never on the process-global provider a concurrent unit of work (Common.LogActivity)
 * could hold a transaction open on. This spec proves that threading by identity (`toBe`), and that a
 * failed `acquireProvider()` is never swallowed into a falsy/"disabled" outcome — it must reject, so
 * `/resume` cannot mistake an isolation failure for proof that a pointer is dead.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import type { DatabaseProviderBase, IRunViewProvider, RunViewParams, RunViewResult, UserInfo } from '@memberjunction/core';

import type { ResumeDepsContext } from '../resume-deps';

/** The provider every dependency in this spec must reach — identity-compared. */
const isolated = { name: 'isolated' } as unknown as DatabaseProviderBase;
const SYSTEM_USER = { ID: 'system-user-id' } as unknown as UserInfo;

const { mintSpy, revokeSpy, inviteForSpy, revokeInviteSpy, recordedProviders, scripted, loggedErrors } = vi.hoisted(() => ({
  mintSpy: vi.fn(),
  revokeSpy: vi.fn(),
  inviteForSpy: vi.fn(),
  revokeInviteSpy: vi.fn(),
  recordedProviders: [] as unknown[],
  scripted: { rows: [] as unknown[], success: true, errorMessage: '' },
  loggedErrors: [] as string[],
}));

vi.mock('../../magic-link/resume-invites.service', () => ({
  mintResponseInvite: mintSpy,
  findInviteByRawToken: inviteForSpy,
  revokeInviteById: revokeInviteSpy,
}));
// `revokeResponseInvites` moved to forms-core-entities-server with #303 Task 8 (the submit engine
// revokes a sealed response's links too); the rest of that package is the real thing.
vi.mock('@mj-biz-apps/forms-core-entities-server', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@mj-biz-apps/forms-core-entities-server')>()),
  revokeResponseInvites: revokeSpy,
}));

vi.mock('@memberjunction/core', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@memberjunction/core')>();
  /** Records the constructor argument it was built with — the seam for provider threading. */
  class FakeRunView {
    constructor(provider?: IRunViewProvider | null) {
      recordedProviders.push(provider);
    }
    async RunView<T>(_params: RunViewParams, _user?: UserInfo): Promise<RunViewResult<T>> {
      return {
        Success: scripted.success,
        Results: (scripted.success ? scripted.rows : []) as T[],
        RowCount: scripted.success ? scripted.rows.length : 0,
        TotalRowCount: scripted.success ? scripted.rows.length : 0,
        ExecutionTime: 0,
        ErrorMessage: scripted.errorMessage,
      } as RunViewResult<T>;
    }
  }
  return {
    ...actual,
    RunView: FakeRunView,
    LogError: (message: string) => {
      loggedErrors.push(message);
    },
  };
});

import { runResume } from '../device-resume.service';
import { makeDeviceResumeDeps } from '../resume-deps';

function buildCtx(acquireProvider: () => Promise<DatabaseProviderBase>): ResumeDepsContext {
  return { systemUser: SYSTEM_USER, slug: 's', callerKey: 'k', acquireProvider };
}

beforeEach(() => {
  mintSpy.mockReset().mockResolvedValue({ ok: true });
  revokeSpy.mockReset().mockResolvedValue({ revoked: 0, failed: 0 });
  inviteForSpy.mockReset().mockResolvedValue({ ok: true });
  revokeInviteSpy.mockReset().mockResolvedValue(undefined);
  recordedProviders.length = 0;
  loggedErrors.length = 0;
  scripted.rows = [];
  scripted.success = true;
  scripted.errorMessage = '';
});

describe('makeDeviceResumeDeps — each DB-touching dependency runs on the request\'s isolated provider', () => {
  const acquireIsolated = vi.fn(async () => isolated);

  it('loadDistribution reads through it', async () => {
    scripted.rows = [
      { ID: 'd1', Slug: 's', AllowDeviceResume: true, CloseAt: null, Status: 'Active', IsActive: true, OpenAt: null, MaxResponses: null, ResponseCount: 0 },
    ];
    const deps = makeDeviceResumeDeps(buildCtx(acquireIsolated));

    await deps.loadDistribution('s');

    expect(recordedProviders).toEqual([isolated]);
  });

  it('loadResponse reads through it', async () => {
    scripted.rows = [{ ID: 'r1', Status: 'Partial', AnonymousSessionID: 'sid', FormDistributionID: null }];
    const deps = makeDeviceResumeDeps(buildCtx(acquireIsolated));

    await deps.loadResponse('r1');

    expect(recordedProviders).toEqual([isolated]);
  });

  it('loadResponse runs the UNOWNED-row client-id proof lookup, and through it too', async () => {
    // A blank-owner row triggers the second read — `findResumableResponseById`'s SourceMetadata
    // proof, the capability `/remember` demands before minting for an unowned draft.
    scripted.rows = [{ ID: 'r1', Status: 'Partial', AnonymousSessionID: '', FormVersionID: 'v1', FormDistributionID: null }];
    const deps = makeDeviceResumeDeps(buildCtx(acquireIsolated));

    const row = await deps.loadResponse('r1');

    expect(row?.clientIdProven).toBe(true);
    expect(recordedProviders).toEqual([isolated, isolated]);
  });

  it('mint mints through it', async () => {
    const deps = makeDeviceResumeDeps(buildCtx(acquireIsolated));

    await deps.mint({ responseId: 'r1', closeAt: null });

    expect(mintSpy).toHaveBeenCalledTimes(1);
    expect(mintSpy.mock.calls[0][2]).toBe(isolated);
  });

  it('revoke revokes through it', async () => {
    const deps = makeDeviceResumeDeps(buildCtx(acquireIsolated));

    await deps.revoke({ responseId: 'r1', deviceOnly: true });

    expect(revokeSpy).toHaveBeenCalledTimes(1);
    expect(revokeSpy.mock.calls[0][3]).toBe(isolated);
  });

  it('inviteFor looks up through it', async () => {
    const deps = makeDeviceResumeDeps(buildCtx(acquireIsolated));

    await deps.inviteFor('mj_ml_token');

    expect(inviteForSpy).toHaveBeenCalledTimes(1);
    expect(inviteForSpy.mock.calls[0][2]).toBe(isolated);
  });

  it('revokeInvite revokes through it', async () => {
    const deps = makeDeviceResumeDeps(buildCtx(acquireIsolated));

    await deps.revokeInvite({ inviteId: 'inv-1', responseId: 'r1' });

    expect(revokeInviteSpy).toHaveBeenCalledTimes(1);
    expect(revokeInviteSpy.mock.calls[0][3]).toBe(isolated);
  });
});

describe('makeDeviceResumeDeps — an isolation failure is never swallowed', () => {
  it('propagates acquireProvider()\'s rejection and never calls the helper', async () => {
    const outage = new Error('isolated provider outage');
    const acquireFails = vi.fn(async (): Promise<DatabaseProviderBase> => {
      throw outage;
    });
    const deps = makeDeviceResumeDeps(buildCtx(acquireFails));

    // Catching this here (turning it into `{ ok: false }`) is exactly the defect #265 rules out:
    // `/resume` would read that as "no live pointer" and clear a cookie a real outage says nothing
    // about. The dependency must reject, and the ROUTE decides what a rejection means.
    await expect(deps.inviteFor('mj_ml_token')).rejects.toBe(outage);
    expect(inviteForSpy).not.toHaveBeenCalled();
  });
});

describe('makeDeviceResumeDeps — a failed distribution read never clears the browser pointer (#189)', () => {
  const acquireIsolated = vi.fn(async () => isolated);

  it('distinguishes a failed RunView from an absent slug, and leaves the cookie intact in runResume', async () => {
    scripted.success = false;
    scripted.errorMessage = 'Transaction was deadlocked and has been chosen as the deadlock victim';
    const deps = makeDeviceResumeDeps(buildCtx(acquireIsolated));

    expect(await deps.loadDistribution('s')).toEqual({ lookup: 'unavailable' });

    const outcome = await runResume(deps, { slug: 's', cookieToken: 'mj_ml_live_pointer' });

    expect(outcome.status).toBe(410);
    expect(outcome.reason).toBe('redeem-failed');
    expect(outcome.setCookie).toBeUndefined();
    expect(loggedErrors.some((message) => message.includes('"s"') && message.includes('deadlock victim'))).toBe(true);
  });

  it('still clears the cookie when RunView succeeds with no matching distribution row', async () => {
    scripted.success = true;
    scripted.rows = [];
    const deps = makeDeviceResumeDeps(buildCtx(acquireIsolated));

    expect(await deps.loadDistribution('s')).toEqual({ lookup: 'absent' });

    const outcome = await runResume(deps, { slug: 's', cookieToken: 'mj_ml_live_pointer' });

    expect(outcome.status).toBe(410);
    expect(outcome.reason).toBe('disabled');
    expect(outcome.setCookie).toContain('Max-Age=0');
  });

  it('returns found with the distribution facts when RunView succeeds with a row', async () => {
    scripted.success = true;
    scripted.rows = [
      { ID: 'd1', Slug: 's', AllowDeviceResume: true, CloseAt: null, Status: 'Active', IsActive: true, OpenAt: null, MaxResponses: null, ResponseCount: 0 },
    ];
    const deps = makeDeviceResumeDeps(buildCtx(acquireIsolated));

    const found = await deps.loadDistribution('s');

    expect(found).toEqual({
      lookup: 'found',
      distribution: expect.objectContaining({ id: 'd1', allowDeviceResume: true, closeAt: null }),
    });
  });
});
