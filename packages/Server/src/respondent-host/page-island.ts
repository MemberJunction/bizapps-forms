/**
 * The MJ Pages island adapter for the `mj-forms-embed` Page Widget Type (`GET /forms/page-island.js`).
 *
 * ── What MJ Pages does with this file ────────────────────────────────────────────────────────────
 * A Web Studio page that places the "MJ Form" widget renders an `<mj-page-island>` whose
 * `data-island-src` is this route. MJ Pages' island bootstrap (`PAGE_ISLAND_BOOTSTRAP_SCRIPT` in
 * `@memberjunction/public-pages-core`) loads it with `import()`, clears the island, and awaits the
 * exported `mount(el, ctx)` with `ctx = { Kind, ID, Key, Config }`. When `mount` resolves the island
 * is marked hydrated; when it throws, the bootstrap paints its own error state with a Retry.
 *
 * ── What the module does ────────────────────────────────────────────────────────────────────────
 * It frames the public respondent page (`/f/<slug>?embed=1`) rather than mounting `<mj-form>` into
 * the page itself. The respondent page is the one surface that redeems the distribution's anonymous
 * session server-side, enforces `AllowedOrigins` with `frame-ancestors`, and carries the resume
 * pointer — reproducing any of that on a customer's Pages site would be a second, weaker copy. The
 * frame then reports back over `postMessage` (`mjf-resize`, `mjf-submitted`; see `host-page.ts`),
 * and this module turns a submit into MJ Pages' own conversion signals: the `mj-page-form-submit`
 * DOM event and the `Form Submit` beacon.
 *
 * ── Why it is a static string ──────────────────────────────────────────────────────────────────
 * Same rule as the host page's `BOOT_SCRIPT`: nothing per-request is interpolated, so nothing a
 * caller controls can reach the script. Every value it acts on is read at runtime from `ctx` and the
 * island element, and rendered with `textContent` / `setAttribute` only — island config is authored
 * by whoever can edit the page, and is untrusted here. Executed in tests by
 * `__tests__/page-island.spec.ts`, against the string this module exports.
 *
 * ── What a host must configure ───────────────────────────────────────────────────────────────────
 * MJ Pages' CSP is `style-src 'nonce-…'` and `frame-src <AllowedIslandOrigins>` (or `'none'`). The
 * module copies the page nonce onto its one `<style>`, and sizes the frame with the HTML `height`
 * attribute rather than an inline style, so it needs no CSP relaxation of its own. But the frame
 * loads only when the MJAPI origin serving this file is in the page's `AllowedIslandOrigins` — which
 * is also what lets MJ Pages import the module in the first place.
 */

/** Where the island module is served. Must equal the `IslandScriptPath` of the Page Widget Type. */
export const PAGE_ISLAND_ROUTE = '/forms/page-island.js';

/** Response headers for {@link PAGE_ISLAND_ROUTE}. Short-lived public cache: it changes per release. */
export const PAGE_ISLAND_HEADERS: Readonly<Record<string, string>> = {
  'Content-Type': 'application/javascript; charset=utf-8',
  'Cache-Control': 'public, max-age=60, must-revalidate',
  'X-Content-Type-Options': 'nosniff',
};

/** The island module source. Pure and static: the same string on every call. */
export function renderPageIslandScript(): string {
  return PAGE_ISLAND_SCRIPT;
}

/**
 * The ES module. Written WITHOUT backticks, `${` or backslashes, because it lives inside a template
 * literal where each of those would be interpreted on the server rather than shipped.
 */
const PAGE_ISLAND_SCRIPT = `// MJ Forms — MJ Pages island adapter for the mj-forms-embed widget. Served by @mj-biz-apps/forms-server.
const MESSAGE_SOURCE = 'mj-forms';
const RESIZE_TYPE = 'mjf-resize';
const SUBMITTED_TYPE = 'mjf-submitted';
const SUBMIT_EVENT = 'mj-page-form-submit';
const BEACON_EVENT = 'Form Submit';
const STYLE_MARKER = 'data-mjp-forms-island-style';
const INITIAL_HEIGHTS = { auto: 600, compact: 420, tall: 860 };
const MIN_HEIGHT = 240;
const MAX_HEIGHT = 4000;
const MOUNTS = new WeakMap();
// Responses already reported, per island element and slug: el -> Map<slug, Set<responseId>>. Kept
// apart from the listener's lifecycle on purpose, so re-mounting the same island for the same form
// (which MJ Pages does on Retry and re-hydration) cannot count one response twice.
const SEEN_RESPONSES = new WeakMap();
// Islands with a live listener, for the shared disconnect sweep below. Strong references, but each
// entry is dropped by its own cleanup — and the sweep exists to run that cleanup.
const ACTIVE = new Set();
let disconnectObserver = null;

const ISLAND_CSS = [
  '.mjp-forms-embed{display:block;width:100%;color:var(--mj-page-text,inherit);font-family:var(--mj-page-font-body,inherit);}',
  '.mjp-forms-embed__headline{margin:0 0 0.5rem;font-family:var(--mj-page-font-heading,inherit);color:var(--mj-page-text,inherit);font-size:1.5rem;line-height:1.25;}',
  '.mjp-forms-embed__subheadline{margin:0 0 1rem;color:var(--mj-page-text-muted,inherit);line-height:1.5;}',
  '.mjp-forms-embed__frame{display:block;width:100%;border:0;background:transparent;border-radius:var(--mj-page-radius,0);}',
  '.mjp-forms-embed--empty{padding:1rem;border:1px dashed var(--mj-page-border,currentColor);border-radius:var(--mj-page-radius,0);background:var(--mj-page-surface,transparent);color:var(--mj-page-text-muted,inherit);}'
].join('');

function isPlainObject(value) {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

function text(value) {
  return typeof value === 'string' ? value.trim() : '';
}

function firstText(values) {
  for (let i = 0; i < values.length; i++) {
    const v = text(values[i]);
    if (v) { return v; }
  }
  return '';
}

function heightModeOf(value) {
  return value === 'compact' || value === 'tall' ? value : 'auto';
}

// An http(s) origin, and only the origin: path, query and fragment are dropped, and anything else
// (javascript:, data:, a relative path, garbage) falls back to the page's own origin.
function originOf(value, fallback) {
  const raw = text(value);
  if (!raw) { return fallback; }
  try {
    const url = new URL(raw);
    return url.protocol === 'http:' || url.protocol === 'https:' ? url.origin : fallback;
  } catch (_err) {
    return fallback;
  }
}

function readConfig(el, ctx) {
  const cfg = ctx && isPlainObject(ctx.Config) ? ctx.Config : {};
  const data = (el && el.dataset) || {};
  return {
    slug: firstText([cfg.FormSlug, ctx && ctx.ResourceKey, ctx && ctx.Key, data.islandKey]),
    islandId: firstText([ctx && ctx.ID, ctx && ctx.IslandID, data.islandId]),
    headline: text(cfg.Headline),
    subheadline: text(cfg.Subheadline),
    heightMode: heightModeOf(cfg.HeightMode),
    origin: originOf(cfg.ApiBaseUrl, window.location.origin)
  };
}

function clear(el) {
  while (el.firstChild) { el.removeChild(el.firstChild); }
}

function pageNonce(doc) {
  const carrier = doc.querySelector('style[nonce]') || doc.querySelector('script[nonce]');
  return carrier ? (carrier.nonce || carrier.getAttribute('nonce') || '') : '';
}

function ensureStyle(doc) {
  if (!doc.head || doc.querySelector('style[' + STYLE_MARKER + ']')) { return; }
  const style = doc.createElement('style');
  style.setAttribute(STYLE_MARKER, '1');
  const nonce = pageNonce(doc);
  if (nonce) { style.nonce = nonce; style.setAttribute('nonce', nonce); }
  style.textContent = ISLAND_CSS;
  doc.head.appendChild(style);
}

function renderEmpty(el, doc) {
  const box = doc.createElement('div');
  box.className = 'mjp-forms-embed mjp-forms-embed--empty';
  box.setAttribute('role', 'status');
  box.textContent = 'Choose a published form for this section.';
  el.appendChild(box);
}

function frameSrc(config) {
  return config.origin + '/f/' + encodeURIComponent(config.slug) + '?embed=1';
}

function renderEmbed(el, doc, config) {
  const wrap = doc.createElement('div');
  wrap.className = 'mjp-forms-embed';
  if (config.headline) {
    const h = doc.createElement('h2');
    h.className = 'mjp-forms-embed__headline';
    h.textContent = config.headline;
    wrap.appendChild(h);
  }
  if (config.subheadline) {
    const p = doc.createElement('p');
    p.className = 'mjp-forms-embed__subheadline';
    p.textContent = config.subheadline;
    wrap.appendChild(p);
  }
  const frame = doc.createElement('iframe');
  frame.className = 'mjp-forms-embed__frame';
  frame.setAttribute('src', frameSrc(config));
  frame.setAttribute('title', config.headline || 'Embedded Form');
  frame.setAttribute('loading', 'lazy');
  frame.setAttribute('width', '100%');
  frame.setAttribute('height', String(INITIAL_HEIGHTS[config.heightMode]));
  frame.setAttribute('frameborder', '0');
  frame.setAttribute('data-form-slug', config.slug);
  frame.setAttribute('data-height-mode', config.heightMode);
  wrap.appendChild(frame);
  el.appendChild(wrap);
  return frame;
}

function clampHeight(height) {
  return Math.min(MAX_HEIGHT, Math.max(MIN_HEIGHT, Math.round(height)));
}

function beaconFromPage(doc, properties) {
  const marker = doc.querySelector('mj-pages-beacon[data-endpoint]');
  if (!marker || typeof navigator === 'undefined' || typeof navigator.sendBeacon !== 'function') { return; }
  const d = marker.dataset || {};
  const body = JSON.stringify({
    PageID: d.pageId || null,
    VariantKey: d.variantKey || null,
    VariantID: d.variantId || null,
    SplitTestID: d.splitTestId || null,
    EventType: BEACON_EVENT,
    SessionID: d.sessionId || null,
    Properties: properties
  });
  try {
    navigator.sendBeacon(d.endpoint, new Blob([body], { type: 'text/plain;charset=UTF-8' }));
  } catch (_err) {
    // A beacon is best-effort by definition; the DOM event above has already fired.
  }
}

function reportSubmit(el, doc, ctx, config, responseId) {
  const detail = { IslandID: config.islandId, FormKey: config.slug, ResponseID: responseId };
  el.dispatchEvent(new CustomEvent(SUBMIT_EVENT, { bubbles: true, detail: detail }));
  const properties = { IslandID: config.islandId, FormKey: config.slug, ResponseID: responseId };
  if (ctx && typeof ctx.EmitBeacon === 'function') {
    ctx.EmitBeacon(BEACON_EVENT, properties);
  } else {
    beaconFromPage(doc, properties);
  }
}

function seenFor(el, slug) {
  let bySlug = SEEN_RESPONSES.get(el);
  if (!bySlug) { bySlug = new Map(); SEEN_RESPONSES.set(el, bySlug); }
  let seen = bySlug.get(slug);
  if (!seen) { seen = new Set(); bySlug.set(slug, seen); }
  return seen;
}

// Every check, in order, before a message is believed: the island is still on the page, the frame's
// exact origin, the frame's own window, the mj-forms envelope, and this island's own slug. Anything
// else on the page can post to window; none of it counts.
function messageHandler(el, doc, ctx, config, frame, cleanup) {
  const seen = seenFor(el, config.slug);
  return function (event) {
    // MJ Pages discards mount()'s return value, so nobody may ever call cleanup for us. An island
    // that has left the DOM stops listening at the first message it hears.
    if (el.isConnected === false) { cleanup(); return; }
    if (event.origin !== config.origin || event.source !== frame.contentWindow) { return; }
    const data = event.data;
    if (!isPlainObject(data) || data.source !== MESSAGE_SOURCE) { return; }
    if (typeof data.slug !== 'string' || data.slug !== config.slug) { return; }
    if (data.type === RESIZE_TYPE) {
      if (config.heightMode === 'auto' && typeof data.height === 'number' && Number.isFinite(data.height)) {
        frame.setAttribute('height', String(clampHeight(data.height)));
      }
      return;
    }
    if (data.type !== SUBMITTED_TYPE) { return; }
    if (typeof data.responseId !== 'string' || data.responseId.length === 0) { return; }
    if (seen.has(data.responseId)) { return; }
    seen.add(data.responseId);
    reportSubmit(el, doc, ctx, config, data.responseId);
  };
}

// One document-level MutationObserver for every live island, started with the first and stopped with
// the last. On any childList change it cleans up each island no longer connected, so a section
// removed by the page releases its window listener without waiting for a message to arrive.
function sweepDisconnected() {
  ACTIVE.forEach(function (entry) {
    if (entry.el.isConnected === false) { entry.cleanup(); }
  });
}

function watchForRemoval(doc) {
  if (disconnectObserver || typeof MutationObserver !== 'function') { return; }
  const root = doc.documentElement || doc.body;
  if (!root) { return; }
  try {
    disconnectObserver = new MutationObserver(sweepDisconnected);
    disconnectObserver.observe(root, { childList: true, subtree: true });
  } catch (_err) {
    disconnectObserver = null;
  }
}

function stopWatchingIfIdle() {
  if (ACTIVE.size > 0 || !disconnectObserver) { return; }
  disconnectObserver.disconnect();
  disconnectObserver = null;
}

function noop() {}

export async function mount(el, ctx) {
  const previous = MOUNTS.get(el);
  if (previous) { previous(); }
  const doc = el.ownerDocument || document;
  const config = readConfig(el, ctx);
  clear(el);
  if (!config.slug) {
    renderEmpty(el, doc);
    return noop;
  }
  ensureStyle(doc);
  const frame = renderEmbed(el, doc, config);
  let onMessage = null;
  const entry = { el: el, cleanup: null };
  const cleanup = function () {
    if (onMessage) { window.removeEventListener('message', onMessage); onMessage = null; }
    ACTIVE.delete(entry);
    if (MOUNTS.get(el) === cleanup) { MOUNTS.delete(el); }
    stopWatchingIfIdle();
  };
  entry.cleanup = cleanup;
  onMessage = messageHandler(el, doc, ctx, config, frame, cleanup);
  window.addEventListener('message', onMessage);
  MOUNTS.set(el, cleanup);
  ACTIVE.add(entry);
  watchForRemoval(doc);
  return cleanup;
}
`;
