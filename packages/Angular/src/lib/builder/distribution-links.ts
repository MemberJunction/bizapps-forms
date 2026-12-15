/**
 * Pure helpers for deriving the public artifacts of a distribution (public URL, redeem URL, embed
 * snippet). Kept free of Angular/MJ so they are trivially unit-testable and reusable by
 * {@link DistributionService}.
 *
 * The respondent-URL RULE is the contracts' (`share-link.ts` in `@mj-biz-apps/forms-entities`),
 * and the server's `FormDistributionEngine` uses the same function, so the two cannot disagree
 * about the URL's SHAPE. They can still differ in its BASE: this builder passes its configured API
 * origin, the server `MJAPI_PUBLIC_URL` — different behind a path-prefixing proxy or a split
 * internal/public address — and the server returns no URL at all when `MJAPI_PUBLIC_URL` is unset,
 * which is why the builder keeps composing one for display. Slugs are the server's alone now
 * (`Forms.IssueDistributionLink`), so the slug helpers that lived here are gone.
 */
import {
  FORMS_PARENT_MESSAGE_SOURCE,
  FORMS_SUBMITTED_MESSAGE_TYPE,
  normalizeReportedOrigin,
  respondentUrl,
} from '@mj-biz-apps/forms-entities';

/** Strip trailing slashes from a base URL so path joins are clean. */
function trimBase(baseUrl: string): string {
  return baseUrl.replace(/\/+$/, '');
}

/** The slug-friendly respondent URL for a distribution (no anonymous session). */
export function publicUrl(slug: string, baseUrl: string): string {  // case-violation-ok-legacy-back-compat: Legacy public API (>14d) — preserved for backwards compatibility
  return respondentUrl(slug, baseUrl);
}

/**
 * The low-level core redeem URL for a raw token. NOTE: a browser hitting this is
 * 302-redirected by MJ core to the Explorer shell (`magicLink.explorerUrl`) with the
 * JWT in the fragment — WRONG for an anonymous respondent. So this is NOT the shared
 * link; the shareable link is {@link shareUrl} (`/f/:slug`), whose route performs the
 * redeem server-side and renders the shell-free widget. Kept only as a primitive.
 */
export function redeemUrl(token: string, baseUrl: string): string {  // case-violation-ok-legacy-back-compat: Legacy public API (>14d) — preserved for backwards compatibility
  return `${trimBase(baseUrl)}/magic-link/redeem?token=${encodeURIComponent(token)}`;
}

/**
 * The shareable public URL for a distribution: ALWAYS the `/f/:slug` host page. That
 * route resolves the distribution's `PublicLinkToken` and redeems it server-side, then
 * renders the anonymous `<mj-form>` widget — so the shared link must never be the raw
 * `/magic-link/redeem?token=` URL (which bounces to the Explorer login shell).
 */
export function shareUrl(slug: string, baseUrl: string): string {  // case-violation-ok-legacy-back-compat: Legacy public API (>14d) — preserved for backwards compatibility
  return publicUrl(slug, baseUrl);
}

/** An `<iframe>` embed snippet pointing at the shareable `/f/:slug` public URL. */
export function embedSnippet(slug: string, baseUrl: string): string {  // case-violation-ok-legacy-back-compat: Legacy public API (>14d) — preserved for backwards compatibility
  const url = shareUrl(slug, baseUrl);
  return (
    `<iframe src="${url}" title="Form" loading="lazy" ` +
    `style="width:100%;border:0;min-height:600px" allow="clipboard-write"></iframe>`
  );
}

/**
 * A copyable example of how the embedding page hears that THIS link's response was submitted (#372).
 *
 * The embedded `/f/:slug` page posts `{ source, type, slug, responseId }` to its parent, only when the
 * parent's site is in the link's allowed-sites list. The example checks three things before acting:
 *
 *   - `event.origin` is the FORM's origin (where the iframe's document comes from, `baseUrl`'s origin),
 *     because `source` names the protocol and does not prove who sent the message;
 *   - `source` and `type` are the Forms submitted message;
 *   - `slug` is this link, so a page that embeds two forms does not act on the other one's submits.
 *
 * The origin is read with the API's own `normalizeReportedOrigin`, so only an http(s) origin a browser
 * could report yields an example; anything else returns `undefined`, because an example whose
 * `event.origin` check can never match is worse than none. Every value is written as a JSON string
 * literal, never spliced between quotes — the author pastes the result into their own page.
 */
export function submitListenerSnippet(slug: string, baseUrl: string): string | undefined {  // case-violation-ok-legacy-back-compat: Published public API / selector binding — preserved for zero-breakage rollout
  const origin = normalizeReportedOrigin(baseUrl);
  if (origin === null) {
    return undefined;
  }
  return [
    `window.addEventListener('message', (event) => {`,
    `  const m = event.data;`,
    `  if (event.origin !== ${JSON.stringify(origin)} || !m) return;`,
    `  if (m.source !== ${JSON.stringify(FORMS_PARENT_MESSAGE_SOURCE)} || m.type !== ${JSON.stringify(FORMS_SUBMITTED_MESSAGE_TYPE)}) return;`,
    `  if (m.slug !== ${JSON.stringify(slug)}) return;`,
    `  // A response was submitted. Read it on your server by m.responseId.`,
    `  // A respondent screened out by a knockout rule is submitted too: check the response's status`,
    `  // before doing anything only a qualified respondent should get.`,
    `});`,
  ].join('\n');
}
