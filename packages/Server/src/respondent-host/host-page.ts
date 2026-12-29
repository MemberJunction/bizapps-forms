/**
 * The public respondent host page (TASK 2).
 *
 * A self-contained, shell-free HTML page that hosts the `<mj-form>` custom element for
 * an ANONYMOUS internet respondent — explicitly NOT the Explorer shell (no login, no MJ
 * global provider). It reads the distribution `slug` and the anonymous bearer `token`
 * from the URL (query string OR `#fragment`), then mounts `<mj-form>` with those plus the
 * GraphQL endpoint, so the widget loads the published form and submits via seam S1.
 *
 * WHY the token may arrive in the fragment: MJ core's magic-link redeem 302s to its
 * landing target with the session JWT in the URL `#fragment` (so the token never reaches
 * a server / proxy log). This page therefore reads `#token=` first, falling back to the
 * `?token=` query for manual testing and embeds.
 *
 * WHY the page posts to its parent: inside the builder's `<iframe>` embed, the widget's
 * `mjf-submitted` event cannot leave this frame, so the boot script forwards it to the embedding page
 * with `postMessage` (#372) — only to origins the distribution lists in `AllowedOrigins`.
 *
 * The page is intentionally a string template (no build step, no framework) so it can be
 * served by a tiny Express route. Its boot script is executed in tests by
 * `__tests__/boot-harness.ts`. All colors are `--mj-*` design tokens with safe
 * fallbacks, and it is mobile-first per FORMS_BUILD_PLAN §2.
 */

/** Inputs the host page needs baked in at serve time (everything else is read client-side). */
export interface RespondentHostPageOptions {
  /** Absolute URL of the MJAPI GraphQL endpoint the widget submits to. */
  graphqlUrl: string;
  /**
   * URL of the built `<mj-form>` custom-element bundle (the IIFE that calls
   * `registerMjFormElement()`). The element is registered by this script tag.
   */
  widgetBundleUrl: string;
  /**
   * The form's name. It is the tab title AND the `og:title` a link unfurler (Slack, Teams, iMessage)
   * shows on the preview card — nothing client-side ever updates it, so what is baked in here is
   * what a respondent sees before deciding to trust the link. Defaults to a generic "Form".
   */
  pageTitle?: string;
  /**
   * The form's description, for `og:description` / `<meta name="description">` — the second line of
   * the unfurl card. Omitted (no tags at all) when the form has none: a title-only card renders
   * fine everywhere, whereas an invented subtitle would be the "generic card" defect in new clothes.
   */
  pageDescription?: string;
  /**
   * Distribution slug from the route path (`/f/:slug`), baked in as the default. The page
   * still also reads a `?slug=` query param, so this may be empty for direct `?slug=` use.
   */
  defaultSlug?: string;
  /**
   * The anonymous session JWT, redeemed SERVER-SIDE by the route (see {@link redeemSlugToToken}).
   * Baked into a `data-token` attribute so `<mj-form>` receives it without the token ever being
   * in the URL or interpolated into an inline script. When present it takes precedence over any
   * `#fragment` / `?token=` value (which remain for manual testing / embeds).
   */
  token?: string;
  /**
   * Public Cloudflare Turnstile site key. Baked into a `data-turnstile-site-key` attribute and
   * forwarded to `<mj-form turnstile-site-key=…>` so captcha-required forms render the challenge.
   * Omitted when unconfigured (the widget then shows its config-gap message on a captcha-on form).
   */
  turnstileSiteKey?: string;
  /**
   * Whether this browser presented a resume pointer — PRESENCE ONLY, never the pointer itself.
   *
   * The GET that renders this page must stay side-effect-free (a mail scanner, a link preview or a
   * browser prefetch would otherwise spend one of a single-use invite's uses before its owner ever
   * clicked), so the page only learns that a cookie was there. The boot script POSTs to redeem it.
   */
  hasDraft?: boolean;
  /**
   * The page was opened through a recipient's PERSONAL link (`/f/:slug/i/:token`, identified-respondents plan
   * Task A2). That link already reopens the recipient's own response on any device, so the page wires
   * none of the same-device resume pointer (`/remember`, `/forget`): minting a second, device-bound
   * credential for a response the person's own link already reaches would only add live tokens.
   */
  personalLink?: boolean;
  /**
   * The exact origins this page tells, with `window.parent.postMessage`, when a response is sealed
   * (#372) — from `embedPermissions(distribution.AllowedOrigins)`. Empty or omitted posts nothing:
   * only an authored allowlist names a parent the browser can deliver to and nobody else.
   */
  parentMessageOrigins?: readonly string[];
}

/**
 * Render the respondent host page HTML. Pure: given the same options it returns the same
 * string, so it is trivially unit-testable.
 */
export function renderRespondentHostPage(options: RespondentHostPageOptions): string {
  const pageTitle = options.pageTitle ?? 'Form';
  const title = escapeHtml(pageTitle);
  // The name and description are AUTHOR-controlled text landing in attributes, so they go through
  // escapeAttr like every other per-request value on this page.
  const ogTitle = escapeAttr(pageTitle);
  const description = options.pageDescription ? escapeAttr(options.pageDescription) : '';
  const descriptionMeta = description
    ? `\n  <meta name="description" content="${description}" />` +
      `\n  <meta property="og:description" content="${description}" />`
    : '';
  // The slug (and graphql url) reach the boot script via HTML-escaped data-* attributes,
  // NOT by interpolation into the inline <script>. The slug comes from the URL path
  // (attacker-controlled); routing it through escapeAttr — and reading it with
  // dataset.* at runtime — removes the inline-script-injection (`</script>`) surface
  // entirely. The bundle src is likewise attribute-escaped.
  const graphqlUrl = escapeAttr(options.graphqlUrl);
  const bundleUrl = escapeAttr(options.widgetBundleUrl);
  const defaultSlug = escapeAttr(options.defaultSlug ?? '');
  // The server-redeemed JWT reaches the boot script the same XSS-safe way as everything else:
  // an HTML-escaped data-* attribute read with dataset.* at runtime — never spliced into the
  // inline <script>. Emit the attribute only when a token was redeemed.
  const tokenAttr = options.token ? ` data-token="${escapeAttr(options.token)}"` : '';
  // Public site key (safe to expose); routed through an escaped data-* attr like everything else.
  const siteKeyAttr = options.turnstileSiteKey
    ? ` data-turnstile-site-key="${escapeAttr(options.turnstileSiteKey)}"`
    : '';
  // A flag, not a value: the cookie is HttpOnly and its token never reaches this page.
  const draftAttr = options.hasDraft ? ' data-has-draft="1"' : '';
  const personalAttr = options.personalLink ? ' data-personal-link="1"' : '';
  // A JSON array in an escaped attribute, read with JSON.parse at runtime — the same no-interpolation
  // rule as every other value here. Omitted when empty, so an unrestricted link's page is unchanged.
  const parentOriginsAttr = options.parentMessageOrigins?.length
    ? ` data-parent-origins="${escapeAttr(JSON.stringify(options.parentMessageOrigins))}"`
    : '';
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
  <meta name="robots" content="noindex" />
  <title>${title}</title>
  <meta property="og:title" content="${ogTitle}" />${descriptionMeta}
  <style>${PAGE_CSS}</style>
</head>
<body>
  <main
    class="mjf-host"
    id="mjf-host"
    data-graphql-url="${graphqlUrl}"
    data-default-slug="${defaultSlug}"${tokenAttr}${siteKeyAttr}${draftAttr}${personalAttr}${parentOriginsAttr}
  >
    <div class="mjf-host__loading" role="status" aria-live="polite">Loading…</div>
  </main>
  <script>${BOOT_SCRIPT}</script>
  <script src="${bundleUrl}" defer onerror="window.__mjFormBundleError && window.__mjFormBundleError()"></script>
</body>
</html>`;
}

/** A respondent-facing error to render in place of the form (server-side redeem failed, etc.). */
export interface RespondentHostErrorOptions {
  /** Human-readable message shown to the respondent. Plain text — HTML-escaped at render time. */
  message: string;
  /** Optional page title shown in the browser tab. */
  pageTitle?: string;
  /**
   * `'notice'` for a refusal that is not a failure — a form awaiting publication, or one that opens
   * on a date. Those are painted in the page's ordinary ink and announced politely; only a real
   * failure gets error red and an assertive `role="alert"`. Default `'error'`.
   */
  tone?: 'error' | 'notice';
}

/**
 * Render a friendly, shell-free error page reusing the host page's styling. Static (no boot
 * script, no bundle) so it cannot itself fail to load. Pure: same options → same string.
 */
export function renderRespondentHostErrorPage(options: RespondentHostErrorOptions): string {
  const title = escapeHtml(options.pageTitle ?? 'Form unavailable');
  const message = escapeHtml(options.message);
  const isNotice = options.tone === 'notice';
  const cls = isNotice ? 'mjf-host__notice' : 'mjf-host__error';
  // `alert` interrupts a screen reader for something wrong; `status` announces politely at the next
  // opportunity, which is what "it opens on Thursday" is.
  const role = isNotice ? 'status' : 'alert';
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
  <meta name="robots" content="noindex" />
  <title>${title}</title>
  <style>${PAGE_CSS}</style>
</head>
<body>
  <main class="mjf-host">
    <p class="${cls}" role="${role}">${message}</p>
  </main>
</body>
</html>`;
}

/** Page-level CSS. Semantic `--mj-*` tokens with fallbacks so it works with or without a theme. */
const PAGE_CSS = `
:root {
  color-scheme: light dark;
}
* { box-sizing: border-box; }
html, body {
  margin: 0;
  padding: 0;
  min-height: 100%;
}
body {
  background: var(--mj-bg-page, #f6f7f9);
  color: var(--mj-text-primary, #1a1a1a);
  font-family: var(--mj-font-family, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif);
  -webkit-text-size-adjust: 100%;
}
/* The host is full-bleed: the mounted form element paints the FormStyle page background
   (--mjf-page-bg via its :host) across the whole viewport and centers its own content
   internally (.mjf-shell max-width), so there's no unthemed white gutter around a themed
   (e.g. dark) form. The narrow-column loading/error states get their own centered padding. */
.mjf-host {
  display: block;
  width: 100%;
  min-height: 100vh;
}
.mjf-host__loading,
.mjf-host__error,
.mjf-host__notice {
  max-width: 44rem;
  margin: 0 auto;
  padding: clamp(1.5rem, 5vw, 3rem) clamp(1rem, 4vw, 2rem);
  font-size: 1.0625rem;
  line-height: 1.5;
}
.mjf-host__error {
  color: var(--mj-status-error-text, #b3261e);
}
.mjf-host__notice {
  color: var(--mj-text-primary, #1a1a1a);
}
mj-form {
  display: block;
  width: 100%;
  min-height: 100vh;
}
/* ?embed=1 — framed inside a section of someone else's page (the MJ Pages island). The frame's
   height follows the form (mjf-resize), so a viewport-tall floor would only add a gap below it. */
.mjf-host--embed,
.mjf-host--embed body,
.mjf-host--embed .mjf-host,
.mjf-host--embed mj-form {
  min-height: 0;
}
`;

/**
 * The boot script: read config from `#mjf-host` data-* attributes, parse slug + token,
 * surface clear errors, and create `<mj-form>` once the bundle has registered the element.
 *
 * It is a STATIC string with no interpolation — all per-request values arrive via HTML
 * data-* attributes (escaped by {@link escapeAttr} at render time), so nothing
 * attacker-controlled is ever spliced into this `<script>` block. Inlined so the page is
 * fully self-contained.
 */
const BOOT_SCRIPT = `
(function () {
  var host = document.getElementById('mjf-host');
  var GRAPHQL_URL = host.getAttribute('data-graphql-url') || '';
  var DEFAULT_SLUG = host.getAttribute('data-default-slug') || '';
  // Server-redeemed anonymous session JWT (see redeem.service). When present it WINS over any
  // URL-supplied token, so the respondent never has to carry a raw token in the link.
  var SERVER_TOKEN = host.getAttribute('data-token') || '';
  var TURNSTILE_SITE_KEY = host.getAttribute('data-turnstile-site-key') || '';

  function showError(msg) {
    host.innerHTML = '';
    var p = document.createElement('p');
    p.className = 'mjf-host__error';
    p.setAttribute('role', 'alert');
    p.textContent = msg;
    host.appendChild(p);
  }

  // Read a param from BOTH the query string and the URL fragment. The magic-link redeem
  // puts the session JWT in the fragment (#token=...); manual/embed use puts it in ?query.
  function readParam(name) {
    var q = new URLSearchParams(window.location.search);
    if (q.get(name)) { return q.get(name); }
    var hash = window.location.hash.replace(/^#/, '');
    var f = new URLSearchParams(hash);
    return f.get(name);
  }

  // Slug: the path-supplied default (/f/:slug) wins; ?slug= is a direct-test fallback.
  var slug = DEFAULT_SLUG || readParam('slug');
  // Token: the server-redeemed JWT wins; #fragment / ?token= remain a manual-testing fallback.
  var token = SERVER_TOKEN || readParam('token');
  // Resume (#138). The page knows only that a pointer was PRESENT — the cookie is HttpOnly and
  // nothing here can read it. Everything cookie-shaped happens on the host routes below; the
  // widget never learns any of it exists, which is why an embedded widget (a page without this
  // script) simply makes none of these calls.
  var HAS_DRAFT = host.getAttribute('data-has-draft') === '1';
  var PERSONAL_LINK = host.getAttribute('data-personal-link') === '1';
  var RESUME_NOTICE =
    "We couldn't reopen your saved answers on this device. Start fresh, or request a link by email.";
  var OPEN_ELSEWHERE_NOTICE = 'This form is already open in another tab. Continue there, or start fresh here.';
  var resumeNotice = '';

  // ?embed=1 — the page is framed by the MJ Pages island (/forms/page-island.js), which is served
  // from this same origin. Embed mode drops the viewport-tall floor and lets the page talk to a
  // parent on ITS OWN origin; it widens nothing toward any other origin.
  // Read from the QUERY only, never the #fragment that readParam also consults: the island always
  // frames /f/<slug>?embed=1, and a fragment is something any link-sharer can append, so it must not
  // be able to switch a top-level or foreign-framed page into embed mode.
  var IS_EMBED = new URLSearchParams(window.location.search).get('embed') === '1';
  if (IS_EMBED) {
    host.className += ' mjf-host--embed';
    if (document.documentElement) { document.documentElement.className += ' mjf-host--embed'; }
  }

  if (!slug) {
    showError('This form link is missing its form reference. Please check the link and try again.');
    return;
  }

  window.__mjFormBundleError = function () {
    showError('Could not load the form. Please refresh the page or try again later.');
  };

  function mount() {
    host.innerHTML = '';
    var el = document.createElement('mj-form');
    el.setAttribute('slug', slug);
    el.setAttribute('api-url', GRAPHQL_URL);
    if (token) { el.setAttribute('token', token); }
    if (TURNSTILE_SITE_KEY) { el.setAttribute('turnstile-site-key', TURNSTILE_SITE_KEY); }
    if (resumeNotice) { el.setAttribute('resume-notice', resumeNotice); }
    wireResumeEvents(el);
    host.appendChild(el);
    reportHeight(el);
  }

  // Same-origin so the path-scoped cookie rides; the page can never read it either way.
  function postHost(action, body) {
    return fetch('/f/' + encodeURIComponent(slug) + '/' + action, {
      method: 'POST',
      credentials: 'same-origin',
      headers: headersFor(body),
      body: body ? JSON.stringify(body) : undefined
    });
  }

  // The widget's own two correlators travel with /remember: the JWT it is mounted with, and the
  // x-session-id it sends on every GraphQL call. Both are needed there — the route has to prove the
  // draft belongs to this caller before it mints a credential for it, and on a first sitting the
  // header is the only proof that exists.
  function headersFor(body) {
    var h = { 'content-type': 'application/json' };
    if (token) { h['Authorization'] = 'Bearer ' + token; }
    if (body && body.sessionId) { h['x-session-id'] = body.sessionId; }
    return h;
  }

  function wireResumeEvents(el) {
    // A personal link is its own cross-device resume: no device pointer to remember or forget. Its
    // start-over can only reload — the link always names the same person's response.
    // It also never tells a parent about a submit, ?embed=1 or not. That is deliberate: a personal
    // link is an invitation bound to one recipient, not an anonymous form placed on a page, so it
    // has no page conversion to report (boot-script.spec.ts pins this).
    if (PERSONAL_LINK) {
      el.addEventListener('mjf-start-over', reload);
      return;
    }
    el.addEventListener('mjf-partial-saved', function (e) {
      var d = (e && e.detail) || {};
      if (!d.responseId || !d.sessionId) { return; }
      postHost('remember', { responseId: d.responseId, sessionId: d.sessionId }).catch(function (err) {
        console.warn('[mj-forms] could not remember draft ' + d.responseId + ' on this device for ' + slug, err);
      });
    });
    el.addEventListener('mjf-submitted', function (e) {
      postHost('forget', null).catch(function (err) {
        console.warn('[mj-forms] could not clear the saved-draft pointer for ' + slug, err);
      });
      notifyParent(((e && e.detail) || {}).responseId);
    });
    el.addEventListener('mjf-start-over', function () {
      // The reload is the point: under a response-scoped session the pipeline would UPDATE the
      // scoped row rather than create a new one, so a genuine start-over needs a fresh
      // distribution session — and only a new page load mints one.
      postHost('forget', null).then(reload, reload);
    });
  }

  function reload() { window.location.reload(); }

  // Tell the embedding page that a response was sealed (#372). The widget's mjf-submitted event
  // cannot leave this frame, so the page forwards it. Only to origins the author listed, each as the
  // exact targetOrigin: the browser then delivers to a listed parent and to nobody else. The shape is
  // FormsSubmittedParentMessage in forms-entities; boot-script.spec.ts holds the two together.
  var PARENT_ORIGINS = readParentOrigins();

  function readParentOrigins() {
    var raw = host.getAttribute('data-parent-origins');
    if (!raw) { return []; }
    try {
      var list = JSON.parse(raw);
      // Only a concrete http(s) origin may become a targetOrigin. The middleware writes nothing else,
      // but this is the last place the "never '*'" rule can be held, so it is held here too.
      return Array.isArray(list) ? list.filter(isConcreteOrigin) : [];
    } catch (err) {
      console.warn('[mj-forms] data-parent-origins is unreadable, so the embedding page will not be told about submits', err);
      return [];
    }
  }

  // scheme://host[:port] and nothing else: http(s), no wildcard, no path. Written without a regex
  // literal because this script lives in a template string, where a backslash escape is eaten.
  function isConcreteOrigin(value) {
    if (typeof value !== 'string' || value.indexOf('*') !== -1 || value.indexOf(' ') !== -1) { return false; }
    var isHttp = value.indexOf('http://') === 0 || value.indexOf('https://') === 0;
    return isHttp && value.split('/').length === 3 && value.split('/')[2].length > 0;
  }

  function notifyParent(responseId) {
    if (window.parent === window || !responseId) { return; }
    var message = { source: 'mj-forms', type: 'mjf-submitted', slug: slug, responseId: responseId };
    var targets = parentTargets();
    var self = selfTarget();
    if (self && targets.indexOf(self) === -1) { targets = targets.concat([self]); }
    for (var i = 0; i < targets.length; i++) {
      try {
        window.parent.postMessage(message, targets[i]);
      } catch (err) {
        console.warn('[mj-forms] could not tell the embedding page at ' + targets[i] + ' that response ' + responseId + ' was submitted', err);
      }
    }
  }

  // Chromium and WebKit name the parent in location.ancestorOrigins. A named, listed parent gets the
  // one post; a named parent that is NOT listed (our own origin, which CSP 'self' admits, or anything
  // else) can match no listed target, so it gets none — posting anyway only makes WebKit log "Unable
  // to post message to <origin>" once per entry (measured 2026-12-01; Chromium logs nothing). Every
  // listed origin is tried only when the browser cannot name the parent: Firefox has no
  // ancestorOrigins, and an opaque parent (a sandboxed frame) is reported as "null". A referrer
  // policy does not hide it. The name only CHOOSES targets; delivery is still decided by the browser
  // against targetOrigin, so a wrong name can drop a message but never leak one.
  function parentTargets() {
    var named = window.location.ancestorOrigins && window.location.ancestorOrigins[0];
    if (!named || named === 'null') { return PARENT_ORIGINS; }
    return PARENT_ORIGINS.indexOf(named) !== -1 ? [named] : [];
  }

  // This page's own origin, when it is a concrete http(s) origin. The only origin embed mode adds.
  var SELF_ORIGIN = window.location && typeof window.location.origin === 'string' && isConcreteOrigin(window.location.origin)
    ? window.location.origin
    : '';

  // The same-origin parent embed mode may address: ours, exactly, and only when the browser either
  // names our origin as the parent or cannot name the parent at all (no ancestorOrigins, or an
  // opaque "null"). A parent the browser names as some OTHER origin gets nothing from this path —
  // delivery is decided against targetOrigin anyway, so this only spares WebKit's console noise.
  // Never '*'. Without ?embed=1 this is always empty, so the #372 rules above stand unchanged.
  function selfTarget() {
    if (!IS_EMBED || !SELF_ORIGIN) { return ''; }
    var named = window.location.ancestorOrigins && window.location.ancestorOrigins[0];
    return !named || named === 'null' || named === SELF_ORIGIN ? SELF_ORIGIN : '';
  }

  // Tell a same-origin embedding parent how tall the form is, so its frame can follow the content
  // instead of scrolling inside a fixed box. Once at mount, then on every size change the browser
  // reports — coalesced to one measurement per animation frame, and posted only when the measured
  // height actually changed. Everything is torn down when the page goes away.
  function reportHeight(el) {
    var target = selfTarget();
    if (!target || window.parent === window) { return; }
    var last = -1;
    var post = function () {
      var height = measureHeight(el);
      if (!(height > 0) || height === last) { return; }
      last = height;
      try {
        window.parent.postMessage({ source: 'mj-forms', type: 'mjf-resize', slug: slug, height: height }, target);
      } catch (err) {
        console.warn('[mj-forms] could not tell the embedding page at ' + target + ' the height of ' + slug, err);
      }
    };
    post();
    var schedule = coalesce(post);
    var observer = observeSize(el, schedule.request);
    onPageExit(function () {
      if (observer) { observer.disconnect(); observer = null; }
      schedule.cancel();
    });
  }

  // A burst of size changes (a whole page of questions laying out) becomes one measurement on the
  // next frame. Without requestAnimationFrame, each change is measured directly.
  function coalesce(fn) {
    var hasRaf = typeof window.requestAnimationFrame === 'function';
    var pending = null;
    return {
      request: function () {
        if (!hasRaf) { fn(); return; }
        if (pending !== null) { return; }
        pending = window.requestAnimationFrame(function () { pending = null; fn(); });
      },
      cancel: function () {
        if (pending !== null && typeof window.cancelAnimationFrame === 'function') { window.cancelAnimationFrame(pending); }
        pending = null;
      }
    };
  }

  // A ResizeObserver, or null where the browser has none or refuses to create one: the mount-time
  // height still went out, so a page that cannot observe degrades to a fixed frame, not a broken one.
  function observeSize(el, callback) {
    if (typeof window.ResizeObserver !== 'function') { return null; }
    try {
      var observer = new window.ResizeObserver(callback);
      observer.observe(el);
      return observer;
    } catch (err) {
      console.warn('[mj-forms] cannot watch the size of ' + slug + '; the embedding frame will not resize', err);
      return null;
    }
  }

  function onPageExit(fn) {
    if (typeof window.addEventListener !== 'function') { return; }
    window.addEventListener('pagehide', fn);
    window.addEventListener('beforeunload', fn);
  }

  function measureHeight(el) {
    var rect = el.getBoundingClientRect ? el.getBoundingClientRect() : null;
    return Math.ceil(Math.max(rect ? rect.height : 0, el.scrollHeight || 0));
  }

  // Reopen before mounting, so the widget is built once, with the right session. On ANY failure the
  // respondent still gets a form — with the distribution token they already have — because a
  // resume that cannot happen is not a reason to show somebody an error page.
  function resumeThenMount() {
    if (!HAS_DRAFT) { mount(); return; }
    postHost('resume', null).then(function (res) {
      if (!res.ok) {
        return res.json().catch(function () { return {}; }).then(function (b) { noticed(b && b.reason); });
      }
      return res.json().then(function (b) { if (b && b.token) { token = b.token; } });
    }).catch(function () {
      noticed('network');
    }).then(mount, mount);
  }

  function noticed(reason) {
    resumeNotice = reason === 'open-elsewhere' ? OPEN_ELSEWHERE_NOTICE : RESUME_NOTICE;
  }

  // The bundle registers <mj-form>. Wait for the custom element to be defined, then mount.
  if (window.customElements && customElements.whenDefined) {
    customElements.whenDefined('mj-form').then(resumeThenMount);
    // Safety timeout: if the element never registers (bundle missing/old), show an error.
    setTimeout(function () {
      if (!customElements.get('mj-form')) { window.__mjFormBundleError(); }
    }, 10000);
  } else {
    showError('Your browser does not support this form. Please use a modern browser.');
  }
})();
`;

/** Escape a string for safe insertion into HTML text content. */
export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

/** Escape a string for safe insertion into a double-quoted HTML attribute. */
export function escapeAttr(value: string): string {
  return escapeHtml(value).replace(/"/g, '&quot;');
}
