/**
 * Core logic for the authoring-asset routes, factored out of the Express middleware so both
 * halves are unit-testable with auth, metadata and storage injected.
 *
 * WRITE (`POST /forms/asset`) — an authenticated author uploads artwork for one form:
 *   1. The caller must hold **Update on `MJ_BizApps_Forms: Forms`**. That single check is also
 *      what rejects an anonymous respondent session, which reaches this route holding a valid
 *      JWT: the Form Respondent role grants CanCreate on the two response entities and nothing
 *      else, so it fails here. Checking the permission rather than the identity mode means a
 *      future role gets the right answer without this code learning about it.
 *   2. `formId` must be a GUID naming a form the caller can actually see (RunView under the
 *      CALLER's context, so row-level visibility is enforced, not bypassed).
 *   3. The bytes must be present, within the cap, and of an allowed image type.
 *   4. Store via {@link FileStorageEngine.UploadFile} under the public asset prefix.
 *
 * READ (`GET /forms/asset/:id`) — ANONYMOUS, because a published form's welcome image has to
 * load for a respondent who has no session at all. The guard is the storage prefix and nothing
 * else: a file whose `ProviderKey` is not under `forms-assets/` is a 404 here, so the route
 * cannot be turned into a reader for the résumés the respondent-upload endpoint stores.
 * Bytes are served from the process-wide `AssetByteCache` once read; the guard runs on every
 * request first.
 */
import { LogError, LogErrorEx } from '@memberjunction/core';
import type { EntityInfo, RunViewParams, RunViewResult, UserInfo } from '@memberjunction/core';

import {
  assetPathPrefix,
  assetTooLargeMessage,
  assetTypeAllowed,
  getAssetConfig,
  isPublicAssetKey,
} from './config.js';
import type { ParsedFile } from '../upload/multipart.js';
import { MAX_CACHED_ASSET_ENTRY_BYTES } from './asset-byte-cache.js';
import type { ByteBudgetCache } from './asset-byte-cache.js';
import { describeReadFallback, readStoredObject, type StorageReadEngine } from '../storage/read-object.js';
import { FORMS_ENTITY } from '@mj-biz-apps/forms-core-entities-server';

/** Entity-definition lookup — satisfied by a global `Metadata` and by a per-request provider. */
export interface AssetMetadataProvider {
  EntityByName(entityName: string): EntityInfo | undefined;
}

/** The narrow RunView surface the form-existence check needs (matches `DefinitionRunViewProvider`). */
export interface AssetRunViewProvider {
  RunView<T = unknown>(params: RunViewParams, contextUser?: UserInfo): Promise<RunViewResult<T>>;
}

/** The slice of `FileStorageEngine` the write path depends on. */
export interface AssetUploadStorage {
  Config(forceRefresh?: boolean, contextUser?: UserInfo): Promise<void>;
  /** False when the instance has no `MJ: File Storage Accounts` row at all. */
  readonly HasStorageAccounts: boolean;
  UploadFile(options: {
    content: Buffer;
    fileName: string;
    mimeType: string;
    contextUser: UserInfo;
    storageAccountId?: string;
    pathPrefix?: string;
  }): Promise<{ FileID: string; StoragePath?: string; Provider?: { ID: string; Name: string } }>;
}

/**
 * The slice of `FileStorageEngine` the read path depends on.
 *
 * An alias rather than its own declaration: the response-file download needs exactly the same
 * slice, and two structurally identical interfaces are two things to keep in step.
 */
export type AssetReadStorage = StorageReadEngine;

/** The stored-file facts the read path needs, however the caller chooses to load them. */
export interface StoredAssetRecord {
  ID: string;
  Name: string | null;
  ContentType: string | null;
  ProviderID: string;
  ProviderKey: string | null;
  Status: string;
}

/** What the write path receives from the parsed multipart body. */
export interface AssetUploadRequest {  // case-violation-ok-legacy-back-compat: Legacy exported type contract (>14d) — renaming breaks consumers
  file: ParsedFile | undefined;
  formId: string | undefined;
}

/** Injected context for the write path. */
export interface AssetUploadContext {  // case-violation-ok-legacy-back-compat: Legacy exported type contract (>14d) — renaming breaks consumers
  /** The authenticated author. Eligibility is checked against this principal. */
  contextUser: UserInfo;
  metadataProvider: AssetMetadataProvider;
  runViewProvider: AssetRunViewProvider;
  storage: AssetUploadStorage;
  /**
   * The principal the `MJ: Files` row is written as. Separate from `contextUser` for the same
   * reason the respondent path separates them: eligibility is the caller's, the WRITE is
   * elevated, because an ordinary author role carries no `MJ: Files` grant on a clean install.
   */
  elevatedUser?: UserInfo;
  /** The same cache the read route uses; a successful upload warms it. */
  cache: ByteBudgetCache;
}

/** Injected context for the read path. */
export interface AssetReadContext {  // case-violation-ok-legacy-back-compat: Legacy exported type contract (>14d) — renaming breaks consumers
  /** Server-side principal — this route has no request user by design. */
  systemUser: UserInfo;
  storage: AssetReadStorage;
  /** Loads the `MJ: Files` row, or undefined when there is none. */
  loadFile: (fileId: string, user: UserInfo) => Promise<StoredAssetRecord | undefined>;
  /** Process-wide copy of served bytes; consulted only after the guard. */
  cache: ByteBudgetCache;
}

/** The write route's JSON success body (the builder's contract). */
export interface AssetUploadSuccess {  // case-violation-ok-legacy-back-compat: Legacy exported type contract (>14d) — renaming breaks consumers
  fileId: string;
  name: string;
  size: number;
  contentType: string;
}

/** The read route's payload. */
export interface AssetBytes {  // case-violation-ok-legacy-back-compat: Legacy exported type contract (>14d) — renaming breaks consumers
  content: Buffer;
  contentType: string;
  fileName: string;
}

/** A typed failure carrying the HTTP status the middleware should return. */
export interface AssetFailure {  // case-violation-ok-legacy-back-compat: Legacy exported type contract (>14d) — renaming breaks consumers
  status: number;
  error: string;
}

/** Flat result union (non-discriminated) — safe field access under non-strictNullChecks. */
export interface AssetUploadResult {  // case-violation-ok-legacy-back-compat: Legacy exported type contract (>14d) — renaming breaks consumers
  ok: boolean;
  success?: AssetUploadSuccess;
  failure?: AssetFailure;
}

/** Flat result union for the read path. */
export interface AssetReadResult {  // case-violation-ok-legacy-back-compat: Legacy exported type contract (>14d) — renaming breaks consumers
  ok: boolean;
  asset?: AssetBytes;
  failure?: AssetFailure;
}

/**
 * Pure. The cache key for one asset: its id plus WHERE its row says the bytes are now. The row is
 * read on every request, so a row re-pointed at another object or provider is never answered with
 * the old bytes.
 */
export function assetCacheKey(fileId: string, providerId: string, providerKey: string): string {  // case-violation-ok-legacy-back-compat: Legacy public API (>14d) — preserved for backwards compatibility
  return `${fileId.toUpperCase()}|${providerId.toUpperCase()}|${providerKey}`;
}

const GUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function failUpload(status: number, error: string): AssetUploadResult {
  return { ok: false, failure: { status, error } };
}

function failRead(status: number, error: string): AssetReadResult {
  return { ok: false, failure: { status, error } };
}

/** Run the full authoring-asset upload. Pure of Express — the middleware maps the result. */
export async function runAssetUpload(  // case-violation-ok-legacy-back-compat: Legacy public API (>14d) — preserved for backwards compatibility
  ctx: AssetUploadContext,
  req: AssetUploadRequest,
): Promise<AssetUploadResult> {
  const authorized = checkAuthorScope(ctx.metadataProvider, ctx.contextUser);
  if (!authorized.ok) {
    return authorized;
  }

  const fileCheck = validateImage(req.file);
  if (!fileCheck.ok) {
    return fileCheck;
  }
  const file = req.file as ParsedFile;

  const formCheck = await resolveForm(ctx, req.formId);
  if (!formCheck.ok || !formCheck.formId) {
    return formCheck;
  }

  return storeAsset(ctx, file, formCheck.formId);
}

/**
 * Authorize an ASSET AUTHOR: Update on Forms. Deliberately a permission check and not an
 * identity-mode check — see the file header for why an anonymous session fails it.
 */
export function checkAuthorScope(provider: AssetMetadataProvider, user: UserInfo): AssetUploadResult {  // case-violation-ok-legacy-back-compat: Legacy public API (>14d) — preserved for backwards compatibility
  const entity = provider.EntityByName(FORMS_ENTITY.Form);
  if (!entity) {
    return failUpload(500, `Entity "${FORMS_ENTITY.Form}" is not present in metadata.`);
  }
  if (!entity.GetUserPermisions(user).CanUpdate) {
    return failUpload(403, 'You do not have permission to upload images for this form.');
  }
  return { ok: true };
}

/** Presence, size cap and image-type allowlist, all fail-closed. */
export function validateImage(file: ParsedFile | undefined): AssetUploadResult {  // case-violation-ok-legacy-back-compat: Legacy public API (>14d) — preserved for backwards compatibility
  if (!file) {
    return failUpload(400, 'No file part found in the upload.');
  }
  const cfg = getAssetConfig();
  if (file.data.length === 0) {
    return failUpload(400, 'The selected file is empty.');
  }
  if (file.data.length > cfg.maxBytes) {
    return failUpload(413, assetTooLargeMessage());
  }
  if (!assetTypeAllowed(file.contentType, cfg.allowedTypes)) {
    return failUpload(415, `"${bareContentType(file.contentType)}" is not an accepted image type.`);
  }
  return { ok: true };
}

/**
 * The form must exist and be visible to the CALLER. Run under the caller's context on purpose:
 * an elevated read here would let any author write assets into any tenant's form folder.
 */
async function resolveForm(
  ctx: AssetUploadContext,
  formId: string | undefined,
): Promise<AssetUploadResult & { formId?: string }> {
  const wanted = formId?.trim();
  if (!wanted) {
    return failUpload(400, 'Missing required field "formId".');
  }
  if (!GUID_PATTERN.test(wanted)) {
    return failUpload(400, 'Field "formId" is not a valid id.');
  }
  // The GUID check above IS the injection guard — a value matching that pattern cannot carry a
  // quote — so the filter interpolates it directly rather than adding a second escaping rule.
  const view = await ctx.runViewProvider.RunView<{ ID: string }>(
    {
      EntityName: FORMS_ENTITY.Form,
      ExtraFilter: `ID = '${wanted}'`,
      ResultType: 'simple',
      Fields: ['ID'],
      MaxRows: 1,
    },
    ctx.contextUser,
  );
  if (!view.Success) {
    return failUpload(500, `Could not look up the form: ${view.ErrorMessage ?? 'unknown error'}.`);
  }
  const found = view.Results?.[0];
  if (!found) {
    return failUpload(404, 'Form not found.');
  }
  // The DATABASE's spelling of the id, not the caller's — the storage path must not be able to
  // disagree with the row about which form an asset belongs to.
  return { ok: true, formId: found.ID };
}

/** Store the bytes under the public asset prefix and shape the success body. */
async function storeAsset(
  ctx: AssetUploadContext,
  file: ParsedFile,
  formId: string,
): Promise<AssetUploadResult> {
  const cfg = getAssetConfig();
  const writer = ctx.elevatedUser ?? ctx.contextUser;
  const fileName = safeFileName(file.filename);
  try {
    await ctx.storage.Config(false, writer);
    // Checked explicitly rather than left to the engine's throw. A brand-new MJ instance has
    // providers but no ACCOUNT, so this is the single likeliest failure here — and the engine's
    // own message ("FileStorageEngine.UploadFile: no file storage accounts configured") tells an
    // author writing a thank-you screen nothing about what to do next.
    if (!ctx.storage.HasStorageAccounts) {
      return failUpload(
        503,
        'Image uploads are not set up on this MemberJunction instance yet — an administrator ' +
          'needs to add a File Storage Account. You can paste an image URL instead.',
      );
    }
    const stored = await ctx.storage.UploadFile({
      content: file.data,
      fileName,
      mimeType: bareContentType(file.contentType),
      contextUser: writer,
      storageAccountId: cfg.storageAccountId,
      pathPrefix: assetPathPrefix(formId),
    });
    // Warm the read cache with bytes already in hand, so the author's preview and the first
    // respondent on this host skip the provider round trip (#291). A copy: `file.data` is a view
    // into the whole multipart body. No path or provider reported → no key → nothing kept. An
    // oversize body is skipped before the copy, since the cache would refuse it anyway.
    if (stored.StoragePath && stored.Provider?.ID && file.data.length <= MAX_CACHED_ASSET_ENTRY_BYTES) {
      ctx.cache.Put(assetCacheKey(stored.FileID, stored.Provider.ID, stored.StoragePath), Buffer.from(file.data));
    }
    return {
      ok: true,
      success: {
        fileId: stored.FileID,
        name: fileName,
        size: file.data.length,
        contentType: bareContentType(file.contentType),
      },
    };
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    LogError(`[Forms] Asset upload failed for form ${formId}: ${detail}`);
    return failUpload(500, `File storage is not available: ${detail}`);
  }
}

/**
 * Read one stored asset's bytes for the anonymous route.
 *
 * Every rejection is a flat 404 with the same wording. That is deliberate: distinguishing
 * "no such file" from "that file is not an asset" would turn this route into an oracle telling
 * an anonymous caller which `MJ: Files` ids exist.
 */
export async function loadAssetBytes(ctx: AssetReadContext, fileId: string): Promise<AssetReadResult> {  // case-violation-ok-legacy-back-compat: Legacy public API (>14d) — preserved for backwards compatibility
  const wanted = fileId?.trim();
  if (!wanted || !GUID_PATTERN.test(wanted)) {
    return failRead(404, 'Not found.');
  }

  let file: StoredAssetRecord | undefined;
  try {
    file = await ctx.loadFile(wanted, ctx.systemUser);
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    LogError(`[Forms] Asset lookup failed for ${wanted}: ${detail}`);
    return failRead(500, 'Could not read the image.');
  }

  // THE GUARD. Nothing outside the public asset prefix is servable here, whatever it is.
  if (!file || !isPublicAssetKey(file.ProviderKey) || file.Status === 'Deleted') {
    return failRead(404, 'Not found.');
  }

  try {
    const providerKey = file.ProviderKey;
    const content = await ctx.cache.GetOrLoad(assetCacheKey(wanted, file.ProviderID, providerKey), () =>
      readAssetFromStorage(ctx, wanted, file.ProviderID, providerKey),
    );
    return {
      ok: true,
      asset: {
        content,
        contentType: file.ContentType?.trim() || 'application/octet-stream',
        fileName: file.Name?.trim() || 'image',
      },
    };
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    // Key kept on purpose; see the fallback warning in `readAssetFromStorage`.
    LogError(
      `[Forms] Asset read failed for ${wanted} (key ${file.ProviderKey}, provider ${file.ProviderID}): ${detail}`,
    );
    return failRead(500, 'Could not read the image.');
  }
}

/** One provider read, warning when an account other than the first one tried served it. */
async function readAssetFromStorage(
  ctx: AssetReadContext,
  fileId: string,
  providerId: string,
  providerKey: string,
): Promise<Buffer> {
  const pins = [{ envVar: 'FORMS_ASSET_STORAGE_ACCOUNT', value: getAssetConfig().storageAccountId, legacyFallback: true }];
  const read = await readStoredObject(ctx.storage, ctx.systemUser, { providerId, providerKey }, pins);
  // Set only when an account other than the first one tried served the bytes. A warning, not an
  // error: the image went out.
  // The key stays in the asset route's lines, unlike the download route's: asset keys sit under the
  // public `forms-assets/` prefix and are not respondent data, and they are the operator's main clue.
  const fallback = describeReadFallback('Asset', fileId, providerKey, read, pins);
  if (fallback) LogErrorEx({ severity: 'warning', message: fallback });
  return read.content;
}

/** Strip any `; charset=` parameter from a content type. */
function bareContentType(contentType: string): string {
  return contentType.split(';')[0].trim() || 'application/octet-stream';
}

/** Sanitize a client-supplied filename to a safe basename (no path traversal). */
function safeFileName(filename: string): string {
  const base = filename.replace(/\\/g, '/').split('/').pop() ?? '';
  const cleaned = base
    .replace(/[^A-Za-z0-9._ -]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  // `.` and `..` survive the character filter. MJ's UploadFile would store either as `file` (it
  // strips leading dots), so no dot-only segment ever reaches a key; mapping them here as well keeps
  // the name this returns to the author the same as the name that is stored.
  return cleaned === '' || cleaned === '.' || cleaned === '..' ? 'image' : cleaned;
}
