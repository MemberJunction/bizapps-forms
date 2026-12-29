/**
 * Whether a respondent-facing redirect URL may be followed.
 *
 * An ending-screen or disqualification `redirectURL` is AUTHOR-controlled content, and the widget
 * follows it with `window.location.assign` **on whatever third-party site embeds the form**. So a
 * `javascript:` (or `data:`) URL here is not a redirect at all — it is script execution in the
 * embedding page's origin, reachable from a compromised builder account and landing on careers
 * pages and customer sites that never see our code.
 *
 * The server drops these too: `safeRedirectUrl` in CoreEntitiesServer's `respondent-ending.ts` judges
 * every ending a `Forms.SaveResponse` returns, and the live widget follows only that returned URL —
 * the respondent projection carries no endings. This half is still load-bearing rather than
 * belt-and-braces on two counts: it is the embedding page's last line of defence, and builder
 * Preview validates `outcome.screen.redirectURL` read straight from the author's DRAFT (rendering
 * an inline preview notice instead of navigating the host window) without asking the server.
 *
 * Lives here, as a pure function, because the alternative is a private method on a component that
 * cannot be instantiated without the whole widget runtime — which is how it came to ship untested.
 */

/** Schemes a respondent redirect may use. Everything else — including relative — is judged below. */
const ALLOWED_PROTOCOLS: readonly string[] = ['http:', 'https:'];

/** Why a URL was refused, for the log line. `null` means it is safe to follow. */
export type RedirectRefusal = { reason: 'unparseable' } | { reason: 'scheme'; protocol: string } | null;

/**
 * Judge `url` as resolved against `baseHref` (the page the widget is running in).
 *
 * Parsed WITH the base so a RELATIVE url is judged too rather than waved through: the WHATWG
 * parser strips tabs, newlines and leading control characters and lower-cases the scheme before
 * it decides anything, so `java<TAB>script:` and `JAVASCRIPT:` both resolve to the `javascript:`
 * protocol here instead of sliding past as "no scheme, must be relative".
 */
export function judgeRedirect(url: string, baseHref: string): RedirectRefusal {
  let parsed: URL;
  try {
    parsed = new URL(url, baseHref);
  } catch {
    return { reason: 'unparseable' };
  }
  return ALLOWED_PROTOCOLS.includes(parsed.protocol) ? null : { reason: 'scheme', protocol: parsed.protocol };
}

/** The sentence written to the console when a redirect is refused. */
export function redirectRefusalMessage(url: string, refusal: NonNullable<RedirectRefusal>): string {
  return refusal.reason === 'unparseable'
    ? `[mj-form] ignoring an unparseable redirect URL: ${url}`
    : `[mj-form] ignoring a redirect URL with a disallowed scheme (${refusal.protocol}); only http(s) redirects are followed.`;
}

/**
 * Return a canonical `http:` or `https:` URL safe to render as an external preview link
 * (`target="_blank" rel="noopener noreferrer"`), or `null` for any relative, unparseable, or
 * non-http(s) URL (such as `javascript:`, `data:`, `vbscript:`, or `file:`).
 *
 * Parsed WITHOUT a base URL on purpose: inside MJ Explorer or an Electron Desktop `BrowserWindow`,
 * a relative URL like `/thanks` would resolve against the Explorer/Desktop origin rather than the
 * author's published host.
 */
export function safeExternalRedirectHref(url: string): string | null {
  try {
    const parsed = new URL(url);
    return ALLOWED_PROTOCOLS.includes(parsed.protocol) ? parsed.href : null;
  } catch {
    return null;
  }
}
