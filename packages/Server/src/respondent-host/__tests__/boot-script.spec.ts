/**
 * The host page's boot script, executed (see `boot-harness.ts` for why and how).
 */
import { describe, expect, it } from 'vitest';

import { FORMS_PARENT_MESSAGE_SOURCE, FORMS_SUBMITTED_MESSAGE_TYPE, isFormsParentMessage } from '@mj-biz-apps/forms-entities';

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
  const submitted = { source: FORMS_PARENT_MESSAGE_SOURCE, type: FORMS_SUBMITTED_MESSAGE_TYPE, slug: 'share-1', responseId: 'R-1' };

  it('delivers exactly one message to a listed parent', async () => {
    const page = await bootHostPage(
      { ...base, parentMessageOrigins: [listed] },
      { framed: true, parentOrigin: listed, ancestorOrigin: listed },
    );
    await page.emit('mjf-submitted', { responseId: 'R-1' });
    expect(page.delivered).toEqual([submitted]);
    expect(page.posted).toEqual([{ message: submitted, targetOrigin: listed }]);
    // The drift check against forms-entities: a host app's guard must accept what the script posts.
    expect(isFormsParentMessage(page.delivered[0])).toBe(true);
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

  it('falls back to the listed origins when the parent is an opaque origin (a sandboxed frame)', async () => {
    // ancestorOrigins reports "null" for an opaque parent — measured in Chromium and WebKit
    // 2026-12-01. A referrer policy does NOT do this: no-referrer leaves the real origin there.
    const page = await bootHostPage(
      { ...base, parentMessageOrigins: [listed] },
      { framed: true, parentOrigin: listed, ancestorOrigin: 'null' },
    );
    await page.emit('mjf-submitted', { responseId: 'R-1' });
    expect(page.posted.map((p) => p.targetOrigin)).toEqual([listed]);
    expect(page.delivered).toEqual([submitted]);
  });

  it.each([
    ['an unlisted site', 'https://evil.example'],
    ['our own origin (CSP \'self\' lets us frame ourselves)', 'http://localhost:4131'],
  ])('posts nothing when the browser names %s as the parent', async (_label, ancestorOrigin) => {
    // A named, concrete parent that is not listed can match none of the listed targets, so posting
    // to them would only make WebKit log "Unable to post message to <origin>" once per entry.
    const page = await bootHostPage(
      { ...base, parentMessageOrigins: [other, listed] },
      { framed: true, parentOrigin: ancestorOrigin, ancestorOrigin },
    );
    await page.emit('mjf-submitted', { responseId: 'R-1' });
    expect(page.posted).toEqual([]);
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

  it('never posts to a wildcard or a non-origin, whatever the attribute holds', async () => {
    // The middleware only ever writes normalised origins, but the page is the last place that can
    // hold the "never '*'" rule, so it holds it too.
    const page = await bootHostPage(
      { ...base, parentMessageOrigins: [listed] },
      {
        framed: true,
        parentOrigin: listed,
        hostAttributes: { 'data-parent-origins': JSON.stringify(['*', 'https://*.acme.com', '/', 'https://ok.example/path', 42, null, 'javascript:x', listed]) },
      },
    );
    await page.emit('mjf-submitted', { responseId: 'R-1' });
    expect(page.posted.map((p) => p.targetOrigin)).toEqual([listed]);
  });

  it.each([
    ['is not JSON', '[not json', true],
    ['is not an array', '{"origin":"https://careers.acme.com"}', false],
  ])('posts nothing when data-parent-origins %s', async (_label, raw, warns) => {
    const page = await bootHostPage(base, {
      framed: true,
      parentOrigin: listed,
      ancestorOrigin: listed,
      hostAttributes: { 'data-parent-origins': raw },
    });
    await page.emit('mjf-submitted', { responseId: 'R-1' });
    expect(page.posted).toEqual([]);
    expect(page.warnings.some((w) => String(w[0]).includes('data-parent-origins'))).toBe(warns);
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

describe('boot script — a failed resume-pointer call is logged, not swallowed', () => {
  it('logs a failed forget on submit, naming the link', async () => {
    const page = await bootHostPage(base, { framed: false, fetchRejects: true });
    await page.emit('mjf-submitted', { responseId: 'R-1' });
    expect(page.warnings.map((w) => String(w[0]))).toEqual([
      '[mj-forms] could not clear the saved-draft pointer for share-1',
    ]);
  });

  it('logs a failed remember on a first save, naming the draft and the link', async () => {
    const page = await bootHostPage(base, { framed: false, fetchRejects: true });
    await page.emit('mjf-partial-saved', { responseId: 'R-1', sessionId: 'S-1' });
    expect(page.warnings.map((w) => String(w[0]))).toEqual([
      '[mj-forms] could not remember draft R-1 on this device for share-1',
    ]);
  });
});
