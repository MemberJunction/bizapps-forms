/**
 * The host page's boot script, executed (see `boot-harness.ts` for why and how).
 */
import { describe, expect, it } from 'vitest';

import { RESUME_WIDGET_EVENTS } from '../resume-boot';
import { bootHostPage } from './boot-harness';

const base = {
  graphqlUrl: 'https://api.test/graphql',
  widgetBundleUrl: '/w.js',
  defaultSlug: 'share-1',
  token: 'jwt-1',
};
const topLevel = { framed: false };

describe('boot script — mounting', () => {
  it('mounts <mj-form> with the slug, endpoint and server-redeemed token', async () => {
    const page = await bootHostPage({ ...base, turnstileSiteKey: 'site-key' }, topLevel);
    expect(page.mountedAttributes()).toEqual({
      slug: 'share-1',
      'api-url': 'https://api.test/graphql',
      token: 'jwt-1',
      'turnstile-site-key': 'site-key',
    });
  });

  it('shows an error instead of mounting when the link carries no slug', async () => {
    const page = await bootHostPage({ ...base, defaultSlug: '' }, topLevel);
    expect(page.mountedAttributes()).toBeUndefined();
    expect(page.errorText()).toMatch(/missing its form reference/);
  });

  it('reopens a draft BEFORE mounting, and mounts with the token the reopen returned', async () => {
    const page = await bootHostPage(
      { ...base, hasDraft: true },
      { framed: false, resumeResponse: { ok: true, body: { token: 'jwt-resumed' } } },
    );
    expect(page.fetched.map((f) => f.url)).toEqual(['/f/share-1/resume']);
    expect(page.mountedAttributes()?.token).toBe('jwt-resumed');
  });

  it('still mounts, with a neutral notice, when the reopen is refused', async () => {
    const page = await bootHostPage(
      { ...base, hasDraft: true },
      { framed: false, resumeResponse: { ok: false, body: { reason: 'dead-pointer' } } },
    );
    expect(page.mountedAttributes()?.token).toBe('jwt-1');
    expect(page.mountedAttributes()?.['resume-notice']).toMatch(/couldn't reopen your saved answers/);
  });
});

describe('boot script — widget events (#138 resume pointer)', () => {
  it('subscribes to exactly the events resume-boot.ts declares, so the two cannot drift', async () => {
    const page = await bootHostPage(base, topLevel);
    expect(page.subscribedEvents().sort()).toEqual([...RESUME_WIDGET_EVENTS].sort());
  });

  it('remembers a first save, with both correlators the route needs', async () => {
    const page = await bootHostPage(base, topLevel);
    await page.emit('mjf-partial-saved', { responseId: 'R-1', sessionId: 'S-1' });
    expect(page.fetched).toEqual([
      {
        url: '/f/share-1/remember',
        method: 'POST',
        headers: { 'content-type': 'application/json', Authorization: 'Bearer jwt-1', 'x-session-id': 'S-1' },
        body: { responseId: 'R-1', sessionId: 'S-1' },
      },
    ]);
  });

  it('ignores a partial save that lacks either correlator', async () => {
    const page = await bootHostPage(base, topLevel);
    await page.emit('mjf-partial-saved', { responseId: 'R-1' });
    expect(page.fetched).toEqual([]);
  });

  it('forgets the pointer on submit', async () => {
    const page = await bootHostPage(base, topLevel);
    await page.emit('mjf-submitted', { responseId: 'R-1' });
    expect(page.fetched.map((f) => f.url)).toEqual(['/f/share-1/forget']);
    expect(page.reloads).toBe(0);
  });

  it('forgets the pointer and reloads on start-over', async () => {
    const page = await bootHostPage(base, topLevel);
    await page.emit('mjf-start-over', {});
    expect(page.fetched.map((f) => f.url)).toEqual(['/f/share-1/forget']);
    expect(page.reloads).toBe(1);
  });
});
