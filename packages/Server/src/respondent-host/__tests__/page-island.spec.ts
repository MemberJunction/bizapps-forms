/**
 * `GET /forms/page-island.js` — the MJ Pages island module for the `mj-forms-embed` widget.
 *
 * Two halves: the ROUTE, through a real express app mounted in MJServer's order (so "fell through to
 * auth" shows up as the 401 it really is), and the MODULE, executed from the exact string the route
 * serves (`page-island-harness.ts`).
 */
import { describe, expect, it, vi } from 'vitest';

vi.mock('@memberjunction/server', () => ({
  BaseServerMiddleware: class {},
  configInfo: { magicLink: { enabled: true, grantableRoleNames: ['Form Respondent'] } },
}));

vi.mock('@memberjunction/generic-database-provider', () => ({
  UserCache: { Instance: { GetSystemUser: () => ({ ID: 'system-user-id' }) } },
}));

import express from 'express';
import compression from 'compression';
import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';

import { RespondentHostMiddleware } from '../RespondentHostMiddleware';
import { PAGE_ISLAND_ROUTE, renderPageIslandScript } from '../page-island';
import { loadIsland, type FakeElement, type IslandContext, type LoadedIsland } from './page-island-harness';

/** Pre-auth handlers behind compression, then a 401 standing in for MJ's authenticated routes. */
async function withServer(assertions: (get: (route: string, init?: RequestInit) => Promise<Response>) => Promise<void>): Promise<void> {
  const app = express();
  app.use(compression({ threshold: 1024, level: 6 }));
  for (const handler of new RespondentHostMiddleware().GetPreAuthMiddleware()) {
    app.use(handler);
  }
  app.use((_req, res) => {
    res.status(401).type('text/plain').send('Unauthorized');
  });
  const server: Server = app.listen(0);
  try {
    await new Promise<void>((resolve) => server.once('listening', () => resolve()));
    const { port } = server.address() as AddressInfo;
    await assertions((route, init) => fetch(`http://127.0.0.1:${port}${route}`, init));
  } finally {
    server.closeAllConnections();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
}

describe('GET /forms/page-island.js — served pre-auth', () => {
  it('is the route the widget type names', () => {
    expect(PAGE_ISLAND_ROUTE).toBe('/forms/page-island.js');
  });

  it('answers 200 with the module, as JavaScript, never sniffed, briefly cacheable', async () => {
    await withServer(async (get) => {
      const res = await get('/forms/page-island.js');
      expect(res.status).toBe(200);
      expect(res.headers.get('content-type')).toBe('application/javascript; charset=utf-8');
      expect(res.headers.get('cache-control')).toBe('public, max-age=60, must-revalidate');
      expect(res.headers.get('x-content-type-options')).toBe('nosniff');
      expect(await res.text()).toBe(renderPageIslandScript());
    });
  });

  it('is compressed like everything else MJAPI serves', async () => {
    await withServer(async (get) => {
      const res = await get('/forms/page-island.js', { headers: { 'accept-encoding': 'gzip' } });
      expect(res.headers.get('content-encoding')).toBe('gzip');
    });
  });

  it('answers HEAD with the same headers and no body', async () => {
    await withServer(async (get) => {
      const res = await get('/forms/page-island.js', { method: 'HEAD' });
      expect(res.status).toBe(200);
      expect(res.headers.get('content-type')).toBe('application/javascript; charset=utf-8');
      expect(res.headers.get('x-content-type-options')).toBe('nosniff');
      expect(await res.text()).toBe('');
    });
  });

  it.each([
    ['a POST', '/forms/page-island.js', 'POST'],
    ['a neighbouring path', '/forms/page-island.jsx', 'GET'],
  ])('leaves %s to the routes behind it', async (_label, route, method) => {
    await withServer(async (get) => {
      expect((await get(route, { method })).status).toBe(401);
    });
  });

  it('is a static string — the same bytes every time', () => {
    expect(renderPageIslandScript()).toBe(renderPageIslandScript());
  });
});

// ── The module ─────────────────────────────────────────────────────────────────────────────────

const PAGE = 'https://site.test';
const API = 'https://api.forms.test';

function frameOf(el: FakeElement): FakeElement {
  const frame = el.find('iframe');
  if (!frame) throw new Error('No <iframe> was rendered.');
  return frame;
}

async function mounted(ctx: IslandContext, attrs?: Record<string, string>, env?: Parameters<typeof loadIsland>[0]) {
  const page = loadIsland(env);
  const el = page.island(attrs);
  const cleanup = await page.mount(el, ctx);
  return { page, el, cleanup, frame: el.find('iframe') };
}

describe('page-island mount — what it renders', () => {
  it('renders the headline, subheadline and a frame onto the embed URL', async () => {
    const { el, frame } = await mounted({ ID: 'isl-1', Config: { FormSlug: 'volunteer sign/up', Headline: 'Join us', Subheadline: 'Two minutes.' } });
    expect(el.find('h2')?.textContent).toBe('Join us');
    expect(el.find('p')?.textContent).toBe('Two minutes.');
    expect(frame?.getAttribute('src')).toBe(`${PAGE}/f/volunteer%20sign%2Fup?embed=1`);
    expect(frame?.getAttribute('title')).toBe('Join us');
    expect(frame?.getAttribute('loading')).toBe('lazy');
    expect(frame?.getAttribute('width')).toBe('100%');
    expect(frame?.getAttribute('frameborder')).toBe('0');
    expect(frame?.getAttribute('data-form-slug')).toBe('volunteer sign/up');
  });

  it('renders authored text as text, never as markup', async () => {
    const { el } = await mounted({ Config: { FormSlug: 's', Headline: '<img src=x onerror=alert(1)>' } });
    const h2 = el.find('h2');
    expect(h2?.textContent).toBe('<img src=x onerror=alert(1)>');
    expect(h2?.children).toEqual([]);
  });

  it('titles the frame generically and renders no heading when none is authored', async () => {
    const { el, frame } = await mounted({ Config: { FormSlug: 's' } });
    expect(el.find('h2')).toBeUndefined();
    expect(el.find('p')).toBeUndefined();
    expect(frame?.getAttribute('title')).toBe('Embedded Form');
  });

  it.each([
    ['auto', '600'],
    ['compact', '420'],
    ['tall', '860'],
    ['something else', '600'],
  ])('sizes a %s frame at %s', async (mode, height) => {
    const { frame } = await mounted({ Config: { FormSlug: 's', HeightMode: mode } });
    expect(frame?.getAttribute('height')).toBe(height);
  });

  it.each([
    ['an origin', 'https://api.forms.test', API],
    ['a URL with path, query and fragment', 'https://api.forms.test:8443/graphql?x=1#y', 'https://api.forms.test:8443'],
    ['plain http', 'http://localhost:4121/', 'http://localhost:4121'],
  ])('frames the form from ApiBaseUrl given %s', async (_label, apiBaseUrl, origin) => {
    const { frame } = await mounted({ Config: { FormSlug: 's', ApiBaseUrl: apiBaseUrl } });
    expect(frame?.getAttribute('src')).toBe(`${origin}/f/s?embed=1`);
  });

  it.each([
    ['javascript:', 'javascript:alert(1)'],
    ['data:', 'data:text/html,hi'],
    ['a relative path', '/api'],
    ['garbage', 'not a url'],
    ['a non-string', 42],
  ])('ignores an unsafe or malformed ApiBaseUrl (%s) and uses the page origin', async (_label, apiBaseUrl) => {
    const { frame } = await mounted({ Config: { FormSlug: 's', ApiBaseUrl: apiBaseUrl } });
    expect(frame?.getAttribute('src')).toBe(`${PAGE}/f/s?embed=1`);
  });

  it.each([
    ['Config.FormSlug', { Key: 'from-key', Config: { FormSlug: 'from-config' } }, {}, 'from-config'],
    ['ctx.ResourceKey', { ResourceKey: 'from-resource', Key: 'from-key', Config: {} }, {}, 'from-resource'],
    ['ctx.Key (MJ Pages today)', { Key: 'from-key', Config: {} }, {}, 'from-key'],
    ['data-island-key', { Config: [] }, { 'data-island-key': 'from-attr' }, 'from-attr'],
  ])('reads the slug from %s first', async (_label, ctx, attrs, slug) => {
    const { frame } = await mounted(ctx, attrs);
    expect(frame?.getAttribute('data-form-slug')).toBe(slug);
  });

  it('renders an accessible empty state, built from DOM nodes, when there is no slug', async () => {
    const { el, cleanup, page } = await mounted({ Config: { Headline: 'x' } });
    const box = el.children[0];
    expect(box.className).toBe('mjp-forms-embed mjp-forms-embed--empty');
    expect(box.getAttribute('role')).toBe('status');
    expect(box.textContent.length).toBeGreaterThan(0);
    expect(el.find('iframe')).toBeUndefined();
    expect(page.window.messageListeners.size).toBe(0);
    expect(typeof cleanup).toBe('function');
  });

  it('adds one shared <style> to the head, carrying the page CSP nonce', async () => {
    const page = loadIsland();
    const carrier = page.document.createElement('script');
    carrier.setAttribute('nonce', 'abc123');
    carrier.nonce = 'abc123';
    page.document.head.appendChild(carrier);
    await page.mount(page.island(), { Config: { FormSlug: 'a' } });
    await page.mount(page.island(), { Config: { FormSlug: 'b' } });
    const styles = page.document.head.children.filter((c) => c.tagName === 'STYLE');
    expect(styles).toHaveLength(1);
    expect(styles[0].getAttribute('data-mjp-forms-island-style')).toBe('1');
    expect(styles[0].nonce).toBe('abc123');
    expect(styles[0].textContent).toContain('--mj-page-');
    expect(styles[0].textContent).not.toMatch(/#[0-9a-f]{3,8}\b|rgb\(/i);
  });
});

describe('page-island mount — messages from the frame', () => {
  const ctx = (extra: Partial<IslandContext> = {}): IslandContext => ({
    ID: 'isl-1',
    Config: { FormSlug: 'volunteer', HeightMode: 'auto' },
    ...extra,
  });
  const resize = (height: unknown) => ({ source: 'mj-forms', type: 'mjf-resize', slug: 'volunteer', height });
  const submitted = (responseId: unknown, slug: unknown = 'volunteer') => ({ source: 'mj-forms', type: 'mjf-submitted', slug, responseId });

  async function live(c: IslandContext = ctx()): Promise<{ page: LoadedIsland; el: FakeElement; frame: FakeElement }> {
    const page = loadIsland();
    const el = page.island();
    await page.mount(el, c);
    return { page, el, frame: frameOf(el) };
  }

  function submits(el: FakeElement): unknown[] {
    return el.dispatched.filter((e) => e.type === 'mj-page-form-submit').map((e) => (e as CustomEvent).detail);
  }

  it.each([
    [900, '900'],
    [100, '240'],
    [99999, '4000'],
    [612.6, '613'],
  ])('follows an mjf-resize of %s from its own frame, clamped', async (height, expected) => {
    const { page, frame } = await live();
    page.post(resize(height), PAGE, frame.contentWindow);
    expect(frame.getAttribute('height')).toBe(expected);
  });

  it.each([
    ['the wrong origin', 'https://evil.example', 'frame'],
    ['another window on the right origin', PAGE, 'other'],
  ])('ignores a resize from %s', async (_label, origin, sourceKind) => {
    const { page, frame } = await live();
    page.post(resize(900), origin, sourceKind === 'frame' ? frame.contentWindow : {});
    expect(frame.getAttribute('height')).toBe('600');
  });

  it.each([['NaN', Number.NaN], ['Infinity', Infinity], ['a string', '900']])('ignores a resize whose height is %s', async (_l, h) => {
    const { page, frame } = await live();
    page.post(resize(h), PAGE, frame.contentWindow);
    expect(frame.getAttribute('height')).toBe('600');
  });

  it('ignores resizes when the author fixed the height', async () => {
    const { page, frame } = await live(ctx({ Config: { FormSlug: 'volunteer', HeightMode: 'tall' } }));
    page.post(resize(900), PAGE, frame.contentWindow);
    expect(frame.getAttribute('height')).toBe('860');
  });

  it('ignores a message without the mj-forms envelope', async () => {
    const { page, el, frame } = await live();
    page.post({ type: 'mjf-submitted', responseId: 'R-1' }, PAGE, frame.contentWindow);
    page.post('mjf-submitted', PAGE, frame.contentWindow);
    page.post(null, PAGE, frame.contentWindow);
    expect(submits(el)).toEqual([]);
  });

  it('turns a submit into mj-page-form-submit and a Form Submit beacon through ctx.EmitBeacon', async () => {
    const EmitBeacon = vi.fn();
    const { page, el, frame } = await live(ctx({ EmitBeacon }));
    page.post(submitted('R-1'), PAGE, frame.contentWindow);
    const detail = { IslandID: 'isl-1', FormKey: 'volunteer', ResponseID: 'R-1' };
    expect(submits(el)).toEqual([detail]);
    expect(el.dispatched.find((e) => e.type === 'mj-page-form-submit')?.bubbles).toBe(true);
    expect(EmitBeacon).toHaveBeenCalledExactlyOnceWith('Form Submit', detail);
  });

  it('counts a response once, however many times the frame repeats it', async () => {
    const EmitBeacon = vi.fn();
    const { page, el, frame } = await live(ctx({ EmitBeacon }));
    page.post(submitted('R-1'), PAGE, frame.contentWindow);
    page.post(submitted('R-1'), PAGE, frame.contentWindow);
    page.post(submitted('R-2'), PAGE, frame.contentWindow);
    expect(submits(el)).toHaveLength(2);
    expect(EmitBeacon).toHaveBeenCalledTimes(2);
  });

  it('rejects a submit that names no slug — the respondent page always sends one', async () => {
    const { page, el, frame } = await live();
    page.post({ source: 'mj-forms', type: 'mjf-submitted', responseId: 'R-1' }, PAGE, frame.contentWindow);
    expect(submits(el)).toEqual([]);
  });

  it.each([
    ['names no slug', { source: 'mj-forms', type: 'mjf-resize', height: 900 }],
    ['names another form\'s slug', { source: 'mj-forms', type: 'mjf-resize', slug: 'other-form', height: 900 }],
    ['carries a non-string slug', { source: 'mj-forms', type: 'mjf-resize', slug: 7, height: 900 }],
  ])('ignores a resize that %s', async (_label, data) => {
    const { page, frame } = await live();
    page.post(data, PAGE, frame.contentWindow);
    expect(frame.getAttribute('height')).toBe('600');
  });

  it.each([
    ['the wrong origin', submitted('R-1'), 'https://evil.example', 'frame'],
    ['another window', submitted('R-1'), PAGE, 'other'],
    ['another form\'s slug', submitted('R-1', 'other-form'), PAGE, 'frame'],
    ['a non-string slug', submitted('R-1', 7), PAGE, 'frame'],
    ['an empty response id', submitted(''), PAGE, 'frame'],
    ['a non-string response id', submitted(42), PAGE, 'frame'],
  ])('ignores a spoofed submit from %s', async (_label, data, origin, sourceKind) => {
    const EmitBeacon = vi.fn();
    const { page, el, frame } = await live(ctx({ EmitBeacon }));
    page.post(data, origin, sourceKind === 'frame' ? frame.contentWindow : {});
    expect(submits(el)).toEqual([]);
    expect(EmitBeacon).not.toHaveBeenCalled();
  });

  it('checks messages against the ApiBaseUrl origin when one is set', async () => {
    const { page, el, frame } = await live(ctx({ Config: { FormSlug: 'volunteer', ApiBaseUrl: `${API}/graphql` } }));
    page.post(submitted('R-1'), PAGE, frame.contentWindow);
    expect(submits(el)).toEqual([]);
    page.post(submitted('R-1'), API, frame.contentWindow);
    expect(submits(el)).toHaveLength(1);
  });

  it('falls back to the page\'s <mj-pages-beacon> when the context has no EmitBeacon', async () => {
    const { page, frame } = await live();
    const marker = page.document.createElement('mj-pages-beacon');
    for (const [k, v] of Object.entries({
      'data-endpoint': '/api/pages/beacon',
      'data-page-id': 'P-1',
      'data-variant-key': 'b',
      'data-variant-id': 'V-1',
      'data-split-test-id': 'S-1',
      'data-session-id': 'sess-1',
    })) {
      marker.setAttribute(k, v);
    }
    page.document.body.appendChild(marker);
    page.post(submitted('R-1'), PAGE, frame.contentWindow);
    await page.flush();
    expect(page.beacons).toEqual([
      {
        url: '/api/pages/beacon',
        type: 'text/plain;charset=utf-8',
        body: {
          PageID: 'P-1',
          VariantKey: 'b',
          VariantID: 'V-1',
          SplitTestID: 'S-1',
          EventType: 'Form Submit',
          SessionID: 'sess-1',
          Properties: { IslandID: 'isl-1', FormKey: 'volunteer', ResponseID: 'R-1' },
        },
      },
    ]);
  });

  it('sends no beacon without consent (no <mj-pages-beacon>), but still fires the DOM event', async () => {
    const { page, el, frame } = await live();
    page.post(submitted('R-1'), PAGE, frame.contentWindow);
    await page.flush();
    expect(page.beacons).toEqual([]);
    expect(submits(el)).toHaveLength(1);
  });
});

describe('page-island mount — cleanup', () => {
  it('removes its window listener when the returned cleanup runs', async () => {
    const page = loadIsland();
    const cleanup = await page.mount(page.island(), { Config: { FormSlug: 's' } });
    expect(page.window.messageListeners.size).toBe(1);
    cleanup();
    expect(page.window.messageListeners.size).toBe(0);
  });

  it('replaces, rather than stacks, the listener when the same island is mounted again', async () => {
    const page = loadIsland();
    const el = page.island();
    const EmitBeacon = vi.fn();
    await page.mount(el, { Config: { FormSlug: 's' }, EmitBeacon });
    await page.mount(el, { Config: { FormSlug: 's' }, EmitBeacon });
    await page.mount(el, { Config: { FormSlug: 's' }, EmitBeacon });
    expect(page.window.messageListeners.size).toBe(1);
    expect(el.children).toHaveLength(1);
    page.post({ source: 'mj-forms', type: 'mjf-submitted', slug: 's', responseId: 'R-1' }, PAGE, frameOf(el).contentWindow);
    expect(EmitBeacon).toHaveBeenCalledTimes(1);
  });

  it('keeps separate islands independent', async () => {
    const page = loadIsland();
    const a = page.island();
    const b = page.island();
    const cleanupA = await page.mount(a, { Config: { FormSlug: 'a' } });
    await page.mount(b, { Config: { FormSlug: 'b' } });
    cleanupA();
    expect(page.window.messageListeners.size).toBe(1);
  });

  it('cleans up a previous live mount when the island is re-mounted empty', async () => {
    const page = loadIsland();
    const el = page.island();
    await page.mount(el, { Config: { FormSlug: 's' } });
    await page.mount(el, { Config: {} });
    expect(page.window.messageListeners.size).toBe(0);
  });
});

describe('page-island mount — an island removed from the page', () => {
  const submit = (slug: string, responseId: string) => ({ source: 'mj-forms', type: 'mjf-submitted', slug, responseId });

  // MJ Pages' bootstrap discards mount()'s return value, so nothing in these tests calls cleanup.
  it('drops its window listener when the island leaves the DOM, without the caller running cleanup', async () => {
    const page = loadIsland();
    const el = page.island();
    await page.mount(el, { Config: { FormSlug: 's' } });
    expect(page.window.messageListeners.size).toBe(1);
    expect(page.document.observers).toHaveLength(1);
    el.remove();
    await page.flush();
    expect(page.window.messageListeners.size).toBe(0);
    expect(page.document.observers).toHaveLength(0);
  });

  it('keeps the shared observer running while any island is still mounted', async () => {
    const page = loadIsland();
    const a = page.island();
    const b = page.island();
    await page.mount(a, { Config: { FormSlug: 'a' } });
    await page.mount(b, { Config: { FormSlug: 'b' } });
    expect(page.document.observers).toHaveLength(1);
    a.remove();
    await page.flush();
    expect(page.window.messageListeners.size).toBe(1);
    expect(page.document.observers).toHaveLength(1);
    b.remove();
    await page.flush();
    expect(page.window.messageListeners.size).toBe(0);
    expect(page.document.observers).toHaveLength(0);
  });

  it('stops the observer when the last island is cleaned up explicitly', async () => {
    const page = loadIsland();
    const cleanup = await page.mount(page.island(), { Config: { FormSlug: 's' } });
    cleanup();
    expect(page.document.observers).toHaveLength(0);
  });

  it('without MutationObserver, detaches at the first message after removal and reports nothing', async () => {
    const page = loadIsland({ mutationObserver: false });
    const el = page.island();
    const EmitBeacon = vi.fn();
    await page.mount(el, { Config: { FormSlug: 's' }, EmitBeacon });
    const frame = frameOf(el);
    el.remove();
    expect(page.window.messageListeners.size).toBe(1);
    page.post(submit('s', 'R-1'), PAGE, frame.contentWindow);
    expect(page.window.messageListeners.size).toBe(0);
    expect(EmitBeacon).not.toHaveBeenCalled();
  });
});

describe('page-island mount — conversions survive a remount', () => {
  const submit = (slug: string, responseId: string) => ({ source: 'mj-forms', type: 'mjf-submitted', slug, responseId });

  it('does not count a response again when the same island is remounted for the same form', async () => {
    const page = loadIsland();
    const el = page.island();
    const EmitBeacon = vi.fn();
    await page.mount(el, { ID: 'isl-1', Config: { FormSlug: 's' }, EmitBeacon });
    page.post(submit('s', 'R-1'), PAGE, frameOf(el).contentWindow);
    await page.mount(el, { ID: 'isl-1', Config: { FormSlug: 's' }, EmitBeacon });
    page.post(submit('s', 'R-1'), PAGE, frameOf(el).contentWindow);
    page.post(submit('s', 'R-2'), PAGE, frameOf(el).contentWindow);
    expect(EmitBeacon.mock.calls.map((c) => (c[1] as { ResponseID: string }).ResponseID)).toEqual(['R-1', 'R-2']);
  });

  it('does not count a response again after the caller ran cleanup and mounted afresh', async () => {
    const page = loadIsland();
    const el = page.island();
    const EmitBeacon = vi.fn();
    const cleanup = await page.mount(el, { Config: { FormSlug: 's' }, EmitBeacon });
    page.post(submit('s', 'R-1'), PAGE, frameOf(el).contentWindow);
    cleanup();
    await page.mount(el, { Config: { FormSlug: 's' }, EmitBeacon });
    page.post(submit('s', 'R-1'), PAGE, frameOf(el).contentWindow);
    expect(EmitBeacon).toHaveBeenCalledTimes(1);
  });

  it('keeps the record per slug, so a different form on the same island counts its own responses', async () => {
    const page = loadIsland();
    const el = page.island();
    const EmitBeacon = vi.fn();
    await page.mount(el, { Config: { FormSlug: 'a' }, EmitBeacon });
    page.post(submit('a', 'R-1'), PAGE, frameOf(el).contentWindow);
    await page.mount(el, { Config: { FormSlug: 'b' }, EmitBeacon });
    page.post(submit('b', 'R-1'), PAGE, frameOf(el).contentWindow);
    expect(EmitBeacon).toHaveBeenCalledTimes(2);
  });
});
