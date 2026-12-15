/**
 * Where MJAPI lives, and the token to talk to it with, as seen from the builder.
 *
 * The builder runs inside Explorer, which is a DIFFERENT origin from MJAPI. Anything the builder
 * addresses on MJAPI — a `/f/:slug` respondent link, an asset upload, an image preview, a
 * response-file download — must be built from the configured API, never `window.location.origin`.
 * Using the latter is what once produced `http://localhost:4321/f/:slug`, an Explorer login page
 * where a form should have been.
 *
 * Two answers live here, and they differ on purpose: {@link resolveApiOrigin} (the bare origin,
 * used only for the respondent link) and {@link resolveApiBase} (origin plus any path prefix, used
 * for every request to a `/forms/*` route). What a form STORES for an uploaded image is neither —
 * it is the host-independent `/forms/asset/<id>`, resolved against `resolveApiBase()` only when the
 * builder renders it (#270; see `asset-ref.ts` in `@mj-biz-apps/forms-entities/contracts`).
 *
 * Extracted from `DistributionManagerComponent` so there is one resolution rule rather than two that
 * can disagree about where the API is. Moved out of `builder/` when the Responses tab needed it
 * too — a `responses/` module reaching into `builder/` would have made a sibling look like a
 * dependency.
 */
import { GraphQLDataProvider } from '@memberjunction/graphql-dataprovider';
import { apiBaseOf } from '@mj-biz-apps/forms-entities/contracts';

/**
 * Origin of the configured MJAPI GraphQL endpoint, or `''` when it cannot be determined.
 *
 * Returns `''` rather than guessing: a caller that needs a fallback (the browser origin, an
 * explicit input) can apply its own, and one that has no sensible fallback needs to know.
 */
export function resolveApiOrigin(): string {  // case-violation-ok-legacy-back-compat: Legacy public API (>14d) — preserved for backwards compatibility
  try {
    const url = GraphQLDataProvider.Instance?.ConfigData?.URL;
    return url ? new URL(url).origin : '';
  } catch {
    // A malformed configured URL. Nothing here can fix that, and throwing would take down a
    // component that has a perfectly good fallback of its own.
    return '';
  }
}

/**
 * The configured MJAPI's BASE — origin plus any path prefix it is deployed under — or `''`.
 *
 * Deliberately not {@link resolveApiOrigin}: an MJAPI reverse-proxied at `https://h/api/graphql`
 * serves uploaded images at `/api/forms/asset/<id>`, so resolving a stored `/forms/asset/<id>`
 * against the bare origin would 404 (#270). The same holds for every request the builder makes to
 * an MJAPI route — the asset upload and the response-file download use this too. It is a second
 * function rather than a change to that one because the respondent link is built by
 * `DistributionManagerComponent` against the origin, and #270 does not touch that link.
 * `apiBaseOf` already maps an empty or malformed URL to `''`, so no try/catch is needed here.
 * Which path prefixes that supports (a reverse-proxy prefix yes, a bare `GRAPHQL_ROOT_PATH` no) is
 * documented on `apiBaseOf`.
 */
export function resolveApiBase(): string {  // case-violation-ok-legacy-back-compat: Legacy public API (>14d) — preserved for backwards compatibility
  return apiBaseOf(GraphQLDataProvider.Instance?.ConfigData?.URL ?? '');
}

/** The Explorer session's bearer token, or `''` when there is none (unauthenticated preview). */
export function resolveApiToken(): string {  // case-violation-ok-legacy-back-compat: Legacy public API (>14d) — preserved for backwards compatibility
  return GraphQLDataProvider.Instance?.ConfigData?.Token ?? '';
}
