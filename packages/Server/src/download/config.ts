/**
 * Configuration for the response-file download route (`GET /forms/files/:fileId`).
 *
 * Its own module rather than a corner of `asset/config.ts`, because the two answer opposite
 * questions. The asset route serves bytes that are PUBLIC BY LOCATION — anything under
 * `forms-assets/` renders for a respondent with no session at all. This route serves the exact
 * opposite: respondent-uploaded answers, a résumé or a drawing, which must never be readable
 * without a session. Keeping the two configurations apart keeps the two invariants apart.
 *
 * Env vars:
 *  - `FORMS_DOWNLOAD_ENABLED`         `false` to turn the route off. Default on.
 *  - `FORMS_DOWNLOAD_STORAGE_ACCOUNT` Optional FileStorageAccount ID, a read HINT rather than an
 *                                     override. Reads try `FORMS_UPLOAD_STORAGE_ACCOUNT` (where
 *                                     respondent files are written), then this, then every other
 *                                     account on the file's provider (#290). A pin on another
 *                                     provider than the file's is skipped, unless the file's
 *                                     provider has no account at all: then every pin that
 *                                     resolves is tried in that order, whatever its provider.
 *                                     Once this process has read a file, the account that served
 *                                     it is tried first. A file uploaded before v0.11.0 (no
 *                                     per-upload UUID in its key) is read as before #290: the
 *                                     provider's first account, else this pin, and nothing else.
 */

/** Base path the download route hangs off; the file id is the next path segment. */
export const DOWNLOAD_ROUTE = '/forms/files';

/** What this route sends back. */
export interface DownloadConfig {  // case-violation-ok-legacy-back-compat: Legacy exported type contract (>14d) — renaming breaks consumers
  enabled: boolean;
  storageAccountId?: string;
}

let cached: Readonly<DownloadConfig> | undefined;

/** Read (and memoize) the download configuration from the environment. */
export function getDownloadConfig(): Readonly<DownloadConfig> {  // case-violation-ok-legacy-back-compat: Legacy public API (>14d) — preserved for backwards compatibility
  if (!cached) {
    cached = Object.freeze({
      enabled: (process.env.FORMS_DOWNLOAD_ENABLED ?? 'true').trim().toLowerCase() !== 'false',
      storageAccountId: process.env.FORMS_DOWNLOAD_STORAGE_ACCOUNT?.trim() || undefined,
    });
  }
  return cached;
}

/** Test seam: drop the memoized configuration. */
export function resetDownloadConfigCache(): void {  // case-violation-ok-legacy-back-compat: Legacy public API (>14d) — preserved for backwards compatibility
  cached = undefined;
}

/**
 * Response headers for a served file.
 *
 * `no-store` because these are one person's answers and a shared cache has no business holding
 * them. `nosniff` because the stored content type is respondent-supplied at heart: without it a
 * browser may sniff a text/plain upload into HTML and run it on the API origin.
 */
export const DOWNLOAD_RESPONSE_HEADERS: Readonly<Record<string, string>> = Object.freeze({
  'Cache-Control': 'no-store, private',
  'X-Content-Type-Options': 'nosniff',
});

/**
 * The file id from `/forms/files/<id>`, or undefined when the path is not this route.
 *
 * Lives here rather than beside the handler so it can be tested at all: importing the middleware
 * pulls in `@memberjunction/server`, which loads and validates MJ's configuration at import time
 * and throws without a database. Route shape is exactly the kind of thing worth a test, so it
 * belongs in a module a test can import.
 *
 * A single trailing segment is all that is accepted: `/forms/files/a/b` is not a request for `a`,
 * and treating it as one is how a route that looks strict starts matching things nobody intended.
 *
 * A segment that cannot be percent-decoded declines too — the same rule as
 * `matchSingleSegmentRoute` (`http/route-match.ts`). This runs outside the handler's `.catch`, so a
 * `URIError` here would leave through Express's error path instead of the route's uniform 404.
 */
export function fileIdFromPath(path: string): string | undefined {  // case-violation-ok-legacy-back-compat: Legacy public API (>14d) — preserved for backwards compatibility
  if (!path.startsWith(`${DOWNLOAD_ROUTE}/`)) {
    return undefined;
  }
  const rest = path.slice(DOWNLOAD_ROUTE.length + 1);
  if (rest.length === 0 || rest.includes('/')) {
    return undefined;
  }
  try {
    return decodeURIComponent(rest);
  } catch (e) {
    if (e instanceof URIError) {
      return undefined;
    }
    throw e;
  }
}
