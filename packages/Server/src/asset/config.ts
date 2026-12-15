/**
 * Configuration for the authoring-asset routes (`POST /forms/asset`, `GET /forms/asset/:id`).
 *
 * Separate from `upload/config.ts` on purpose: that endpoint serves ANONYMOUS RESPONDENTS
 * uploading answers, this one serves AUTHENTICATED AUTHORS uploading form artwork. The two
 * differ in who may call them, what they accept, and — the load-bearing difference — whether
 * what they store is readable without a login.
 *
 * ── The public-prefix invariant ─────────────────────────────────────────────────────────────
 * A welcome-screen image has to load for an anonymous respondent on the public internet, from a
 * URL that keeps working for as long as the form is published. That rules out a pre-signed
 * provider URL (they expire) and rules out serving every `MJ: Files` record by id (that would
 * hand out every résumé a respondent ever uploaded). So the guard is WHERE THE BYTES LIVE:
 *
 *     everything under `forms-assets/` is world-readable through `GET /forms/asset/:id`,
 *     and nothing else is.
 *
 * {@link ASSET_STORAGE_PREFIX} is therefore a CONSTANT, not an env var — an operator who could
 * point it at the respondent-upload prefix would publish every uploaded file, and that is not a
 * knob worth offering. For the same reason {@link assertUploadPrefixIsPrivate} rejects a
 * `FORMS_UPLOAD_PATH_PREFIX` that lands under it.
 *
 * Env vars:
 *  - `FORMS_ASSET_ENABLED`         `false` to turn both routes off. Default on.
 *  - `FORMS_ASSET_MAX_BYTES`       Max accepted image size in bytes. Default 5242880 (5 MiB).
 *  - `FORMS_ASSET_ALLOWED_TYPES`   Comma-separated content-type allowlist. Default: PNG, JPEG,
 *                                  GIF and WebP. See the SVG note below before adding it.
 *  - `FORMS_ASSET_STORAGE_ACCOUNT` Optional FileStorageAccount ID. Uploads go through it; reads try it
 *                                  FIRST among the file's provider's accounts, then every other
 *                                  account on that provider. Unset uses the first account (#290).
 *                                  Once this process has read a file, the account that served it
 *                                  is tried ahead of the pin. (A key without a per-upload UUID is
 *                                  read through one account only; no released asset key lacks it.)
 *  - `MJAPI_PUBLIC_URL`            Origin the returned absolute asset URL is built against
 *                                  (shared with the respondent host page). That URL is a
 *                                  convenience; forms store `/forms/asset/<id>` (#270).
 */

import { randomUUID } from 'node:crypto';
import { ASSET_ROUTE } from '@mj-biz-apps/forms-entities';

/**
 * Storage path prefix that MEANS "publicly readable". Deliberately not configurable — see the
 * public-prefix invariant above.
 */
export const ASSET_STORAGE_PREFIX = 'forms-assets';

const DEFAULT_MAX_BYTES = 5 * 1024 * 1024;

/**
 * Raster image types only.
 *
 * SVG is excluded by default even though it is the obvious logo format: we serve these bytes
 * from the MJAPI origin, and an SVG is a document that can carry `<script>`. In an `<img>` tag
 * that script is inert, but a respondent who opens the asset URL directly is running author
 * -supplied markup on the API origin. An operator who accepts that can add `image/svg+xml` to
 * `FORMS_ASSET_ALLOWED_TYPES`; the response headers ({@link ASSET_RESPONSE_HEADERS}) already
 * carry the CSP and nosniff that make it survivable.
 */
const DEFAULT_ALLOWED_TYPES: readonly string[] = ['image/png', 'image/jpeg', 'image/gif', 'image/webp'];

/**
 * Headers every asset response carries.
 *
 * `immutable` is honest here rather than optimistic: an asset URL names one `MJ: Files` record,
 * and replacing a screen's image mints a NEW file with a NEW id, so the bytes behind a given URL
 * never change. The CSP + nosniff pair is what keeps a stored document from being treated as an
 * active one on our origin.
 */
export const ASSET_RESPONSE_HEADERS: Readonly<Record<string, string>> = Object.freeze({
  'Cache-Control': 'public, max-age=31536000, immutable',
  'Content-Disposition': 'inline',
  'X-Content-Type-Options': 'nosniff',
  'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; sandbox",
});

/** Frozen, validated configuration for the asset routes. */
export interface AssetConfig {  // case-violation-ok-legacy-back-compat: Legacy exported type contract (>14d) — renaming breaks consumers
  enabled: boolean;
  maxBytes: number;
  allowedTypes: readonly string[];
  storageAccountId: string | undefined;
}

let cached: AssetConfig | undefined;

/** Read (and memoize) the asset configuration from the environment. */
export function getAssetConfig(): AssetConfig {  // case-violation-ok-legacy-back-compat: Legacy public API (>14d) — preserved for backwards compatibility
  if (cached) {
    return cached;
  }
  cached = Object.freeze({
    enabled: process.env.FORMS_ASSET_ENABLED?.trim() !== 'false',
    maxBytes: positiveNumberFromEnv('FORMS_ASSET_MAX_BYTES', DEFAULT_MAX_BYTES),
    allowedTypes: allowedTypesFromEnv(),
    storageAccountId: process.env.FORMS_ASSET_STORAGE_ACCOUNT?.trim() || undefined,
  });
  return cached;
}

/**
 * The storage path an asset for `formId` is written under. Keeping the form id in the path makes
 * a bucket listing legible and gives a future cleanup job something to select on; it is NOT an
 * access control — {@link ASSET_STORAGE_PREFIX} is what decides readability.
 *
 * The trailing UUID is load-bearing, not decoration. MJ composes the object key as
 * `<pathPrefix>/<fileName>`, and two of a form's images can honestly share a file name: a welcome
 * screen's `logo.png` and an ending screen's, or four picture-choice options that all arrived off
 * a phone as `IMG_0001.jpg`. Without it the second write overwrites the first while its own
 * `MJ: Files` row is created happily, so one id serves another id's bytes — and because the asset
 * route answers `immutable` for a year, every respondent who already loaded the original keeps the
 * wrong image until that expires. A fresh segment per asset is what makes the `immutable` promise
 * at {@link ASSET_RESPONSE_HEADERS} true.
 */
export function assetPathPrefix(formId: string): string {  // case-violation-ok-legacy-back-compat: Legacy public API (>14d) — preserved for backwards compatibility
  return `${ASSET_STORAGE_PREFIX}/${formId}/${randomUUID()}`;
}

/**
 * Room for the multipart envelope around the file: boundaries, part headers, the `formId` field.
 *
 * Generous on purpose. This is not a second size limit — {@link getAssetConfig}'s `maxBytes` is
 * the one an author is told about and the one {@link validateImage} enforces. This only has to be
 * large enough that the envelope never decides the verdict.
 */
const MULTIPART_ENVELOPE_HEADROOM = 64 * 1024;

/**
 * Byte cap for the raw request body, deliberately ABOVE the file cap.
 *
 * The body reader is a memory guard, not the size policy. Capping the body at exactly `maxBytes`
 * made it the policy by accident: it fired before the file was ever inspected, so an author who
 * picked a slightly-too-big photo read "Upload exceeds the maximum size of 5242880 bytes" and
 * `validateImage`'s "Image exceeds the maximum size of 5 MB." was unreachable through the route.
 * It also rejected a file of exactly 5 MB, because the envelope pushed the body past the cap —
 * making the advertised limit a lie by a few hundred bytes.
 *
 * With headroom, the file cap is judged by the code that knows it is judging a file, and the
 * body reader only stops a body too large to be one of ours at all.
 */
export function assetBodyCap(): number {  // case-violation-ok-legacy-back-compat: Legacy public API (>14d) — preserved for backwards compatibility
  return getAssetConfig().maxBytes + MULTIPART_ENVELOPE_HEADROOM;
}

/**
 * The one wording for "too big", shared by the body reader and the file check.
 *
 * Both can reject an oversized upload, at different layers and against different numbers, and an
 * author should not be able to tell which one fired — the limit they were told about is the same
 * either way. Two copies of this sentence is how they came to disagree in the first place.
 */
export function assetTooLargeMessage(): string {  // case-violation-ok-legacy-back-compat: Legacy public API (>14d) — preserved for backwards compatibility
  return `Image exceeds the maximum size of ${formatBytes(getAssetConfig().maxBytes)}.`;
}

/**
 * Byte cap rendered for a person: authors read "5 MB", not "5242880 bytes".
 *
 * Exported so the public upload endpoint shares it rather than growing a second copy —
 * both routes refuse oversized files, and a respondent deserves the same sentence an
 * author gets.
 */
export function formatBytes(bytes: number): string {  // case-violation-ok-legacy-back-compat: Legacy public API (>14d) — preserved for backwards compatibility
  const mb = bytes / (1024 * 1024);
  return mb >= 1 ? `${Number(mb.toFixed(mb % 1 === 0 ? 0 : 1))} MB` : `${Math.round(bytes / 1024)} KB`;
}

/**
 * True when a stored object's provider key sits under the public asset prefix — and STAYS there.
 *
 * A prefix test alone passes `forms-assets/../uploads/resume.pdf`, which a path-resolving driver
 * (local disk, for one) reads from outside the asset tree. Reads probe the same key on every
 * account of the file's provider (#290), so one such driver anywhere is enough. Hence: no `.` or
 * `..` segment, and no backslash at all, since some drivers treat it as a separator. Forms never
 * writes such a key: the prefix is its own, and MJ's UploadFile strips leading dots from the file
 * name and turns any slash or backslash in it into `_`.
 */
export function isPublicAssetKey(providerKey: string | null | undefined): providerKey is string {  // case-violation-ok-legacy-back-compat: Legacy public API (>14d) — preserved for backwards compatibility
  if (typeof providerKey !== 'string' || !providerKey.startsWith(`${ASSET_STORAGE_PREFIX}/`)) return false;
  if (providerKey.includes('\\')) return false;
  return !providerKey.split('/').some((segment) => segment === '.' || segment === '..');
}

/**
 * Absolute URL for one stored asset — returned in the upload response as a CONVENIENCE (it is
 * clickable and loads on its own), not as what the form stores.
 *
 * The builder stores the host-independent `/forms/asset/<id>` (`toAssetRef` in
 * `@mj-biz-apps/forms-entities/contracts`), and every renderer resolves that against the API it is actually
 * talking to — the `<mj-form>` widget against its own `api-url`, the builder against its
 * configured MJAPI (#270). Storing this absolute URL instead is what broke every form authored on
 * one host and served from another: it names whichever MJAPI took the upload, and a published
 * snapshot is immutable. The response keeps the absolute form because it is the upload route's
 * existing contract: a caller that opens or displays it directly runs on some other origin (the
 * builder on Explorer's), where a bare `/forms/asset/…` would resolve to the wrong host and 404.
 *
 * `MJAPI_PUBLIC_URL` is the same setting the respondent host page builds its links from;
 * `requestOrigin` is the fallback for a host that has not set it — the upload request reached this
 * process, so its origin reaches the asset route too. With neither this throws rather than naming
 * a dev port (#238) — a convenience URL that points nowhere is worse than none. The upload route's
 * catch turns the throw into a logged 500.
 */
export function assetPublicUrl(fileId: string, requestOrigin: string | undefined): string {  // case-violation-ok-legacy-back-compat: Legacy public API (>14d) — preserved for backwards compatibility
  const base = (process.env.MJAPI_PUBLIC_URL?.trim() || requestOrigin)?.replace(/\/+$/, '');
  if (!base) {
    throw new Error(
      `Cannot build a public URL for asset ${fileId}: MJAPI_PUBLIC_URL is unset and the upload ` +
        'request carried no Host header to derive an origin from.',
    );
  }
  return `${base}${ASSET_ROUTE}/${encodeURIComponent(fileId)}`;
}

/**
 * Guard the public-prefix invariant against the one configuration that would break it: a
 * respondent-upload prefix pointing into the asset tree, which would make every uploaded answer
 * file world-readable. Returns the prefix to use — the caller's, or `undefined` to fall back to
 * the default — and the reason when one was refused.
 */
export function assertUploadPrefixIsPrivate(prefix: string | undefined): { prefix: string | undefined; refused?: string } {  // case-violation-ok-legacy-back-compat: Legacy public API (>14d) — preserved for backwards compatibility
  if (prefix && (prefix === ASSET_STORAGE_PREFIX || prefix.startsWith(`${ASSET_STORAGE_PREFIX}/`))) {
    return {
      prefix: undefined,
      refused:
        `FORMS_UPLOAD_PATH_PREFIX may not sit under "${ASSET_STORAGE_PREFIX}/" — everything there is ` +
        'served without authentication. Falling back to the default respondent-upload prefix.',
    };
  }
  return { prefix };
}

/**
 * Whether `contentType` is permitted. Matches exact types and `family/*` wildcards
 * (case-insensitive); a blank content type is rejected (fail-closed).
 */
export function assetTypeAllowed(contentType: string | undefined, allowed: readonly string[]): boolean {  // case-violation-ok-legacy-back-compat: Legacy public API (>14d) — preserved for backwards compatibility
  const bare = contentType?.split(';')[0].trim().toLowerCase();
  if (!bare) {
    return false;
  }
  const family = bare.split('/')[0];
  return allowed.some((entry) => (entry.endsWith('/*') ? entry.slice(0, -2) === family : entry === bare));
}

function positiveNumberFromEnv(key: string, fallback: number): number {
  const raw = process.env[key];
  if (raw === undefined || raw.trim() === '') {
    return fallback;
  }
  const parsed = Number(raw);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

function allowedTypesFromEnv(): readonly string[] {
  const raw = process.env.FORMS_ASSET_ALLOWED_TYPES?.trim();
  if (!raw) {
    return DEFAULT_ALLOWED_TYPES;
  }
  const parsed = raw
    .split(',')
    .map((t) => t.trim().toLowerCase())
    .filter((t) => t.length > 0);
  return parsed.length > 0 ? parsed : DEFAULT_ALLOWED_TYPES;
}

/** Test-only: clear the memoized config so env changes take effect. */
export function resetAssetConfigForTests(): void {  // case-violation-ok-legacy-back-compat: Legacy public API (>14d) — preserved for backwards compatibility
  cached = undefined;
}
