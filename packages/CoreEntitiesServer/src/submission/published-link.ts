/**
 * Resolve a public distribution slug to its published form definition.
 *
 * Path (FORMS_BUILD_PLAN §4): `distributionSlug` -> FormDistribution -> Form ->
 * the Published FormVersion. The version's `DefinitionSnapshot` IS the immutable
 * `PublishedFormDefinition` captured at publish time (see the contract's
 * `form-definition.ts`), so the widget receives exactly what was published — it
 * does not drift if the underlying entity columns later change.
 *
 * The DISTRIBUTION read goes through the per-request `provider` with the anonymous `contextUser`,
 * so the magic-link read scope (the respondent role's `Respondent Own Distribution` row filter) is
 * enforced: that read is what binds the session to its own link. Everything after it is read as
 * `systemReader` — the system user — because the respondent role holds no grant on `Forms` (#303
 * Task 8) and, since #302, none on `Form Versions` either. The raw `DefinitionSnapshot` carries the
 * scoring table, every ending with its redirect URL and the knockout conditions, so a respondent
 * read grant made it one generic GraphQL query away; the respondent now gets only the allowlisted
 * projection the respondent operations build from it. The version read is still keyed on the
 * FormID the respondent-scoped distribution read returned, so no caller can name another form.
 * `RunView` results are checked for `.Success`; a missing/closed link yields a typed failure rather
 * than a throw.
 */
import { LogError, type RunViewParams, type RunViewResult, type UserInfo } from '@memberjunction/core';
import { quoteSqlString } from '@mj-biz-apps/forms-entities';
import type {
  mjBizAppsFormsFormDistributionEntityType,
  mjBizAppsFormsFormVersionEntityType,
  PublishedFormDefinition,
} from '@mj-biz-apps/forms-entities';
import { distributionWindowClosed } from './distribution-window.js';
import { FORMS_ENTITY } from '../shared/entity-names.js';
import { parsePublishedDefinition } from '../shared/snapshot-parser.js';

/**
 * The narrow slice of a data provider this flow uses — `RunView` plus optional `RunViews` batching.
 * Typed minimally (not the full `IRunViewProvider`) so BOTH the per-request `DatabaseProviderBase`
 * (submit pipeline) and a global `RunView` instance (upload endpoint) satisfy it without casts,
 * while unit-test fakes that only implement `RunView` continue to work.
 */
export interface DefinitionRunViewProvider {
  RunView<T = unknown>(params: RunViewParams, contextUser?: UserInfo): Promise<RunViewResult<T>>;
  RunViews?<T = unknown>(params: RunViewParams[], contextUser?: UserInfo): Promise<RunViewResult<T>[]>;
}

/** Why a slug could not be resolved to an open, published form. */
export type DefinitionLoadFailure =
  | 'distribution-not-found'
  | 'distribution-closed'
  | 'form-not-published'
  | 'form-unreadable'
  | 'no-published-version'
  | 'version-mismatch'
  | 'pinned-version-unavailable'
  | 'invalid-snapshot';

/** Successful resolution: the distribution row, version row, and parsed definition. */
export interface ResolvedDefinition {  // case-violation-ok-legacy-back-compat: Legacy exported type contract (>14d) — renaming breaks consumers
  distribution: mjBizAppsFormsFormDistributionEntityType;
  version: mjBizAppsFormsFormVersionEntityType;
  definition: PublishedFormDefinition;
}

/**
 * Load result. Flat (non-discriminated) shape so field access is safe under this
 * package's non-`strictNullChecks` compile (see persistence.service for rationale).
 */
export interface DefinitionLoadResult {  // case-violation-ok-legacy-back-compat: Legacy exported type contract (>14d) — renaming breaks consumers
  ok: boolean;
  value?: ResolvedDefinition;
  failure?: DefinitionLoadFailure;
}

/** Load the active distribution row for a slug, or `undefined` if none/closed. */
async function loadDistribution(
  provider: DefinitionRunViewProvider,
  slug: string,
  contextUser: UserInfo,
): Promise<mjBizAppsFormsFormDistributionEntityType | undefined> {
  const result = await provider.RunView<mjBizAppsFormsFormDistributionEntityType>(
    {
      EntityName: FORMS_ENTITY.FormDistribution,
      ExtraFilter: `Slug=${quoteSqlString(slug)}`,
      ResultType: 'simple',
    },
    contextUser,
  );
  if (!result.Success) {
    // Logged for the reason `loadPublishedVersion` logs: the caller reports `undefined` as
    // distribution-not-found, so only the log tells an outage from a slug that names nothing.
    LogError(`[Forms] distribution read failed for slug ${JSON.stringify(slug)}: ${result.ErrorMessage}`);
    return undefined;
  }
  return result.Results[0];
}

/**
 * The `ExtraFilter` that means "a Published version of this form".
 *
 * Exported because the respondent-host door refuses a link whose form has none (bizapps-forms#118)
 * with an existence read of its own — it needs a yes/no, not the snapshot — and the two gates must
 * mean the same thing by "published". Sharing the filter is what guarantees that.
 *
 * It guarantees agreement about PUBLISHED, and deliberately not about SERVABLE. This gate does one
 * more thing the door's ID-only read cannot: {@link parsePublishedDefinition} on the row's
 * `DefinitionSnapshot`, which still fails as `invalid-snapshot` below. A Published version whose
 * snapshot does not parse therefore still reaches the door's admitted path and dead-ends in the
 * widget — the same symptom #118 fixed for the missing-version case, from a different cause. Making
 * the door see it would mean reading and parsing the whole snapshot on every open of every link,
 * which is the cost this narrow read exists to avoid; it is a separate change with a separate
 * trade-off, not an oversight in this filter.
 */
export function publishedVersionFilter(formId: string): string {  // case-violation-ok-legacy-back-compat: Legacy public API (>14d) — preserved for backwards compatibility
  return `FormID=${quoteSqlString(formId)} AND Status='Published'`;
}

/**
 * Load the single Published version for a form, or `undefined`.
 *
 * "Single" is now true of the data: publishing retires the incumbent in the same transaction and
 * `UQ_FormVersion_OnePublishedPerForm` keeps a second one unrepresentable (#82). It used to be an
 * assumption the data contradicted — one dev form carried three simultaneously-Published versions
 * — and this `ORDER BY` was the only reason the newest one was the one being served.
 *
 * The ordering stays for exactly that reason: it is what makes this correct on a host whose
 * database has not yet run the backfill migration.
 */
async function loadPublishedVersion(
  provider: DefinitionRunViewProvider,
  formId: string,
  systemReader: UserInfo,
  slug: string,
): Promise<mjBizAppsFormsFormVersionEntityType | undefined> {
  const result = await provider.RunView<mjBizAppsFormsFormVersionEntityType>(
    {
      EntityName: FORMS_ENTITY.FormVersion,
      ExtraFilter: publishedVersionFilter(formId),
      OrderBy: 'VersionNumber DESC',
      ResultType: 'simple',
    },
    systemReader,
  );
  if (!result.Success) {
    // Still answered as `no-published-version` (the caller refuses either way), but never silently:
    // an outage must be told apart from an unpublished form in the log.
    LogError(`[Forms] Could not read the published version of form ${formId} (link '${slug}'): ${result.ErrorMessage}`);
    return undefined;
  }
  return result.Results[0];
}

/** What a read of a form's own `Status` found. */
export type FormPublication = 'published' | 'not-published' | 'unreadable';

/**
 * Whether the FORM itself is Published — read as `formReader` (the system user), because the
 * respondent role has no grant on `Forms`. Shared by every door a respondent comes through: the
 * respondent operations and the upload route (via {@link resolvePublishedDefinition}), and the
 * `/f/:slug` host page (forms-server's `redeem.service.ts`), so "published" means one thing at all.
 *
 * New with #303 Task 8. The link's own window and a Published version used to be the whole gate,
 * and neither says anything about the form: archiving sets `Form.Status = 'Closed'` and keeps the
 * Published version (a restore brings it back). Archive also closes every Active link in the same
 * transaction (`FormEntityServer`), so this is the second layer, not the only one — it is what still
 * refuses when a link's status was written by something that never went through that rule.
 *
 * A failed READ is `unreadable`, never `not-published`: an outage must not read as "archived" in the
 * log or to the caller. It is logged here, with the form and what it was read for.
 */
export async function readFormPublication(  // case-violation-ok-legacy-back-compat: Legacy public API (>14d) — preserved for backwards compatibility
  provider: DefinitionRunViewProvider,
  formId: string,
  formReader: UserInfo,
  readFor: string,
): Promise<FormPublication> {
  const result = await provider.RunView<{ Status: string }>(
    {
      EntityName: FORMS_ENTITY.Form,
      ExtraFilter: `ID=${quoteSqlString(formId)}`,
      Fields: ['ID', 'Status'],
      ResultType: 'simple',
      MaxRows: 1,
    },
    formReader,
  );
  if (!result.Success) {
    LogError(`[Forms] Could not read the status of form ${formId} (${readFor}): ${result.ErrorMessage}`);
    return 'unreadable';
  }
  return result.Results[0]?.Status === 'Published' ? 'published' : 'not-published';
}

/**
 * Compare two `uniqueidentifier` values for identity.
 *
 * A GUID is case-insensitive, but the two sides of this comparison reliably disagree
 * on case: MJ mints the PK client-side at `NewRecord()` and the publish snapshot
 * embeds THAT spelling (lowercase) as `formVersionId`, while SQL Server returns the
 * stored column uppercased. The respondent widget echoes the snapshot's spelling back
 * on submit, so a case-sensitive `!==` rejected every single anonymous submission with
 * `version-mismatch` — the one path the whole product exists to serve.
 *
 * Trimmed because the value arrives from a JSON payload over the wire.
 */
export function sameGuid(a: string, b: string): boolean {  // case-violation-ok-legacy-back-compat: Legacy public API (>14d) — preserved for backwards compatibility
  return a.trim().toLowerCase() === b.trim().toLowerCase();
}

/**
 * Load one version of a form BY ID, as `systemReader` — the version a response is pinned to (identified-respondents
 * plan Task A3). Keyed on the link's `FormID` as well, so an id from another form names nothing, and
 * limited to versions that were ever served (`Published` or the `Retired` versions a republish left
 * behind) — a Draft is never shown to a respondent, pinned or not.
 */
async function loadVersionById(
  provider: DefinitionRunViewProvider,
  formId: string,
  versionId: string,
  systemReader: UserInfo,
): Promise<mjBizAppsFormsFormVersionEntityType | undefined> {
  const result = await provider.RunView<mjBizAppsFormsFormVersionEntityType>(
    {
      EntityName: FORMS_ENTITY.FormVersion,
      ExtraFilter: `ID=${quoteSqlString(versionId)} AND FormID=${quoteSqlString(formId)} AND Status IN ('Published', 'Retired')`,
      ResultType: 'simple',
      MaxRows: 1,
    },
    systemReader,
  );
  if (!result.Success) {
    LogError(`[Forms] Could not read pinned version ${versionId} of form ${formId}: ${result.ErrorMessage}`);
    return undefined;
  }
  const version = result.Results[0];
  return version && sameGuid(version.ID, versionId) ? version : undefined;
}

/** A link resolved as far as its distribution: open, and its form Published. Flat, like the result above. */
export interface OpenLinkResult {  // case-violation-ok-legacy-back-compat: Published exported type contract — preserved for zero-breakage rollout
  ok: boolean;
  distribution?: mjBizAppsFormsFormDistributionEntityType;
  /**
   * The form's Published version, read with the publication check: `null` when that read found none
   * (or failed — already logged), so the caller does not read it a second time.
   */
  publishedVersion?: mjBizAppsFormsFormVersionEntityType | null;
  failure?: DefinitionLoadFailure;
}

/**
 * The first half of {@link resolvePublishedDefinition}: the distribution behind `slug` (read as the
 * respondent, so its row filter binds the session to its own link), inside its window, on a form that
 * is Published. Split out so the save can settle WHICH response the session names — and so which
 * version it is pinned to — before any version is chosen.
 */
export async function resolveOpenLink(  // case-violation-ok-legacy-back-compat: Legacy public API (>14d) — preserved for backwards compatibility
  provider: DefinitionRunViewProvider,
  slug: string,
  contextUser: UserInfo,
  systemReader: UserInfo,
  now: Date = new Date(),
): Promise<OpenLinkResult> {
  const distribution = await loadDistribution(provider, slug, contextUser);
  if (!distribution) {
    return { ok: false, failure: 'distribution-not-found' };
  }
  // The window only — deliberately not the response cap, unlike the respondent-host door, which
  // refuses a full link outright (bizapps-forms#81). This gate runs for EVERY submit, including a
  // partial save and a disqualifying knockout, neither of which consumes a slot; folding the cap
  // in here would strand a respondent already mid-form and would replace `checkQuotas`' specific
  // "(quota reached)" message with a generic closure. The cap belongs where that gate applies it:
  // on a terminal completion, as the authority for the last-slot race between two respondents.
  if (distributionWindowClosed(distribution, now)) {
    return { ok: false, failure: 'distribution-closed' };
  }
  // Publication and the Published version travel in one batched read; the version rides along so the
  // common (unpinned) path does not read it again in resolveLinkVersion.
  const { publication, version } = await loadPublicationAndVersion(provider, distribution.FormID, systemReader, slug);
  if (publication !== 'published') {
    return { ok: false, failure: publication === 'unreadable' ? 'form-unreadable' : 'form-not-published' };
  }
  return { ok: true, distribution, publishedVersion: version ?? null };
}

/**
 * The second half: the version an open link serves, and its parsed definition.
 *
 * `pinnedVersionId` — the version the caller's response already carries (identified-respondents plan Task A3) —
 * is served instead of the Published one: a response stays on the version it started under, so a
 * republish mid-way neither strands the respondent nor relabels their answers. Without a pin it is the
 * form's Published version. `expectedVersionId` (the version the widget rendered, on a save) must
 * match whichever was chosen, so a tab can never submit against a version it did not render.
 */
export async function resolveLinkVersion(  // case-violation-ok-legacy-back-compat: Legacy public API (>14d) — preserved for backwards compatibility
  provider: DefinitionRunViewProvider,
  distribution: mjBizAppsFormsFormDistributionEntityType,
  systemReader: UserInfo,
  options: {
    slug: string;
    pinnedVersionId?: string;
    expectedVersionId?: string;
    /**
     * The Published version {@link resolveOpenLink} already read, reused when there is no pin;
     * `null` means it was read and there is none. Omitted means it was not read yet.
     */
    publishedVersion?: mjBizAppsFormsFormVersionEntityType | null;
  },
): Promise<DefinitionLoadResult> {
  const version = options.pinnedVersionId
    ? await loadVersionById(provider, distribution.FormID, options.pinnedVersionId, systemReader)
    : options.publishedVersion !== undefined
      ? (options.publishedVersion ?? undefined)
      : await loadPublishedVersion(provider, distribution.FormID, systemReader, options.slug);
  if (!version) {
    return { ok: false, failure: options.pinnedVersionId ? 'pinned-version-unavailable' : 'no-published-version' };
  }
  if (options.expectedVersionId && !sameGuid(options.expectedVersionId, version.ID)) {
    return { ok: false, failure: 'version-mismatch' };
  }
  const definition = parsePublishedDefinition(version.DefinitionSnapshot);
  if (!definition) {
    return { ok: false, failure: 'invalid-snapshot' };
  }
  return { ok: true, value: { distribution, version, definition } };
}

/**
 * Resolve a slug to its published definition: {@link resolveOpenLink}, then the Published version
 * through {@link resolveLinkVersion}.
 *
 * `contextUser` is the respondent (its row filter binds the distribution read to the session's own
 * link); `systemReader` reads the form's `Status` and its Published version, neither of which the
 * respondent role can read (#302). `expectedVersionId`, when supplied, must be the Published
 * version; a mismatch is reported so a stale tab cannot submit against a re-published form. The
 * respondent save does not come through here — it pins to its response's version first.
 */
export async function resolvePublishedDefinition(  // case-violation-ok-legacy-back-compat: Legacy public API (>14d) — preserved for backwards compatibility
  provider: DefinitionRunViewProvider,
  slug: string,
  contextUser: UserInfo,
  systemReader: UserInfo,
  options: { expectedVersionId?: string; now?: Date } = {},
): Promise<DefinitionLoadResult> {
  const link = await resolveOpenLink(provider, slug, contextUser, systemReader, options.now);
  if (!link.ok || !link.distribution) {
    return { ok: false, failure: link.failure };
  }
  return resolveLinkVersion(provider, link.distribution, systemReader, {
    slug,
    expectedVersionId: options.expectedVersionId,
    publishedVersion: link.publishedVersion,
  });
}

/**
 * Load the form's publication status and its Published version in a single `RunViews` batch when
 * the provider supports batching, falling back to sequential `RunView`s for minimal test fakes.
 */
async function loadPublicationAndVersion(
  provider: DefinitionRunViewProvider,
  formId: string,
  systemReader: UserInfo,
  slug: string,
): Promise<{ publication: FormPublication; version: mjBizAppsFormsFormVersionEntityType | undefined }> {
  if (typeof provider.RunViews === 'function') {
    const [formResult, versionResult] = await provider.RunViews(
      [
        {
          EntityName: FORMS_ENTITY.Form,
          ExtraFilter: `ID=${quoteSqlString(formId)}`,
          Fields: ['ID', 'Status'],
          ResultType: 'simple',
          MaxRows: 1,
        },
        {
          EntityName: FORMS_ENTITY.FormVersion,
          ExtraFilter: publishedVersionFilter(formId),
          OrderBy: 'VersionNumber DESC',
          ResultType: 'simple',
        },
      ],
      systemReader,
    );
    if (!formResult?.Success) {
      LogError(`[Forms] Could not read the status of form ${formId} (link '${slug}'): ${formResult?.ErrorMessage}`);
      return { publication: 'unreadable', version: undefined };
    }
    const formRow = (formResult.Results as { Status: string }[] | undefined)?.[0];
    if (formRow?.Status !== 'Published') {
      return { publication: 'not-published', version: undefined };
    }
    if (!versionResult?.Success) {
      LogError(`[Forms] Could not read the published version of form ${formId} (link '${slug}'): ${versionResult?.ErrorMessage}`);
      return { publication: 'published', version: undefined };
    }
    const version = (versionResult.Results as mjBizAppsFormsFormVersionEntityType[] | undefined)?.[0];
    return { publication: 'published', version };
  }

  const publication = await readFormPublication(provider, formId, systemReader, `link '${slug}'`);
  if (publication !== 'published') {
    return { publication, version: undefined };
  }
  const version = await loadPublishedVersion(provider, formId, systemReader, slug);
  return { publication, version };
}
