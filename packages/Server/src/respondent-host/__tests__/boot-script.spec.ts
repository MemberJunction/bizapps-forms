/**
 * The host page's boot script, executed (see `boot-harness.ts` for why and how).
 */
import { describe, expect, it } from 'vitest';

import { FORMS_PARENT_MESSAGE_SOURCE } from '@mj-biz-apps/forms-entities';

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

  it('arms the 10 s bundle-missing fallback', async () => {
    const page = await bootHostPage(base, topLevel);
    expect(page.timers).toEqual([10000]);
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
    // Same-origin credentials are what make the path-scoped, HttpOnly pointer cookie ride along.
    expect(page.fetched[0].credentials).toBe('same-origin');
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
        credentials: 'same-origin',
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

describe('boot script — tells an allowed embedding page about a submit (#372)', () => {
  const listed = 'https://careers.acme.com';
  const other = 'https://www.acme.com';
  const submitted = { source: FORMS_PARENT_MESSAGE_SOURCE, type: 'mjf-submitted', slug: 'share-1', responseId: 'R-1' };

  it('delivers exactly one message to a listed parent', async () => {
    const page = await bootHostPage(
      { ...base, parentMessageOrigins: [listed] },
      { framed: true, parentOrigin: listed, ancestorOrigin: listed },
    );
    await page.emit('mjf-submitted', { responseId: 'R-1' });
    expect(page.delivered).toEqual([submitted]);
    expect(page.posted).toEqual([{ message: submitted, targetOrigin: listed }]);
  });

  it('still forgets the resume pointer when it notifies the parent', async () => {
    const page = await bootHostPage(
      { ...base, parentMessageOrigins: [listed] },
      { framed: true, parentOrigin: listed, ancestorOrigin: listed },
    );
    await page.emit('mjf-submitted', { responseId: 'R-1' });
    expect(page.fetched.map((f) => f.url)).toEqual(['/f/share-1/forget']);
  });

  it('posts once, to the parent the browser names, when several origins are listed', async () => {
    // Chromium and WebKit expose location.ancestorOrigins. Posting to every listed origin would
    // still deliver once, but WebKit logs "Unable to post message to <origin>" for each of the others.
    const page = await bootHostPage(
      { ...base, parentMessageOrigins: [other, listed] },
      { framed: true, parentOrigin: listed, ancestorOrigin: listed },
    );
    await page.emit('mjf-submitted', { responseId: 'R-1' });
    expect(page.posted.map((p) => p.targetOrigin)).toEqual([listed]);
    expect(page.delivered).toEqual([submitted]);
  });

  it('posts to every listed origin when the browser cannot name the parent, and still delivers once', async () => {
    // Firefox has no ancestorOrigins. Each post names an exact targetOrigin, so the browser hands
    // the message only to the one that matches.
    const page = await bootHostPage(
      { ...base, parentMessageOrigins: [other, listed] },
      { framed: true, parentOrigin: listed },
    );
    await page.emit('mjf-submitted', { responseId: 'R-1' });
    expect(page.posted.map((p) => p.targetOrigin)).toEqual([other, listed]);
    expect(page.delivered).toEqual([submitted]);
  });

  it.each([
    ['is not listed', 'https://evil.example'],
    ['is hidden by a no-referrer policy', 'null'],
  ])('falls back to the listed origins when the named parent %s', async (_label, ancestorOrigin) => {
    const page = await bootHostPage(
      { ...base, parentMessageOrigins: [listed] },
      { framed: true, parentOrigin: listed, ancestorOrigin },
    );
    await page.emit('mjf-submitted', { responseId: 'R-1' });
    expect(page.posted.map((p) => p.targetOrigin)).toEqual([listed]);
    expect(page.delivered).toEqual([submitted]);
  });

  it('delivers nothing to a parent that is not listed', async () => {
    const page = await bootHostPage(
      { ...base, parentMessageOrigins: [listed] },
      { framed: true, parentOrigin: 'https://evil.example', ancestorOrigin: 'https://evil.example' },
    );
    await page.emit('mjf-submitted', { responseId: 'R-1' });
    expect(page.delivered).toEqual([]);
  });

  it('posts nothing when the link lists no origins (unrestricted or closed)', async () => {
    const page = await bootHostPage(base, { framed: true, parentOrigin: listed, ancestorOrigin: listed });
    await page.emit('mjf-submitted', { responseId: 'R-1' });
    expect(page.posted).toEqual([]);
  });

  it('posts nothing when the page is not framed', async () => {
    const page = await bootHostPage({ ...base, parentMessageOrigins: [listed] }, topLevel);
    await page.emit('mjf-submitted', { responseId: 'R-1' });
    expect(page.posted).toEqual([]);
  });

  it('posts nothing for a submit event that carries no response id', async () => {
    const page = await bootHostPage(
      { ...base, parentMessageOrigins: [listed] },
      { framed: true, parentOrigin: listed, ancestorOrigin: listed },
    );
    await page.emit('mjf-submitted', {});
    expect(page.posted).toEqual([]);
  });

  it.each(['mjf-partial-saved', 'mjf-start-over'])('does not forward %s (out of scope for #372)', async (name) => {
    const page = await bootHostPage(
      { ...base, parentMessageOrigins: [listed] },
      { framed: true, parentOrigin: listed, ancestorOrigin: listed },
    );
    await page.emit(name, { responseId: 'R-1', sessionId: 'S-1' });
    expect(page.posted).toEqual([]);
  });

  it('logs a failed post with context and carries on', async () => {
    const page = await bootHostPage(
      { ...base, parentMessageOrigins: [listed] },
      { framed: true, parentOrigin: listed, ancestorOrigin: listed, postMessageThrows: true },
    );
    await page.emit('mjf-submitted', { responseId: 'R-1' });
    expect(page.warnings).toHaveLength(1);
    expect(String(page.warnings[0][0])).toMatch(/\[mj-forms\].*embedding page.*https:\/\/careers\.acme\.com/);
    expect(page.fetched.map((f) => f.url)).toEqual(['/f/share-1/forget']);
  });
});
