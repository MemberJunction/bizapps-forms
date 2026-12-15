/**
 * Which form version a save is judged against and stored under (identified-respondents plan Task A3).
 *
 * A response stays on the version it STARTED under. The Published version is what a NEW response
 * gets; once a row exists, its `FormVersionID` is the version every later save of it — and every
 * resume of it — uses, so a republish mid-way neither strands the respondent nor relabels answers
 * they gave to the older wording. This replaced the re-stamp of the resume design (decision 7 of
 * `2026-09-03-resume-a-partial-response-design.md`), which moved an open draft onto whatever
 * version was current at its next save.
 *
 * Two callers can prove a row is theirs, and only they are served an older version:
 *  - a SCOPED session (a resume link, or a personal link whose recipient has a response): the JWT
 *    names the row, so the row's own version is the pin whatever the widget sends;
 *  - an ordinary public-link session whose request names a non-current version AND a client
 *    response id that is its own row on that version (`findResponseById`'s client-id proof, then
 *    the one ownership rule) — the tab that started a draft before the republish.
 * Anyone else naming a non-current version is refused as `version-mismatch`, as before: an old
 * snapshot is never served to a caller who holds nothing on it.
 */
import type { UserInfo } from '@memberjunction/core';
import type {
  mjBizAppsFormsFormDistributionEntityType,
  mjBizAppsFormsFormVersionEntityType,
} from '@mj-biz-apps/forms-entities';

import { responseIsOurs } from './persistence.js';
import { resolveLinkVersion, sameGuid, type DefinitionLoadResult, type DefinitionRunViewProvider } from './published-link.js';
import { findResponseById, findResponseVersion } from './response-lookup.js';

/** What the save knows about the caller when it picks the version. */
export interface SaveVersionArgs {  // case-violation-ok-legacy-back-compat: Published exported type contract — preserved for zero-breakage rollout
  readonly slug: string;
  /** The version the widget rendered — it must be the one chosen. */
  readonly expectedVersionId: string;
  /** The response the verified scope names (a resume session's, or a recipient's linked one). */
  readonly scopedResponseId?: string;
  /** A personal-link session: its only response is the linked one, so no client-id pin applies. */
  readonly recipientScoped: boolean;
  readonly clientResponseId?: string;
  readonly sessionId: string;
  /** The Published version {@link resolveOpenLink} already read, reused when there is no pin. */
  readonly publishedVersion?: mjBizAppsFormsFormVersionEntityType | null;
}

/**
 * The definition this save runs against: the scoped response's version, else the Published version,
 * else — for a public-link tab holding its own draft on the version it names — that version.
 */
export async function resolveSaveVersion(  // case-violation-ok-legacy-back-compat: Legacy public API (>14d) — preserved for backwards compatibility
  provider: DefinitionRunViewProvider,
  distribution: mjBizAppsFormsFormDistributionEntityType,
  system: UserInfo,
  args: SaveVersionArgs,
): Promise<DefinitionLoadResult> {
  if (args.scopedResponseId) {
    const pinned = await findResponseVersion(provider, args.scopedResponseId, system);
    if (!pinned.ok) {
      return { ok: false, failure: 'pinned-version-unavailable' };
    }
    if (pinned.formVersionId) {
      return resolveLinkVersion(provider, distribution, system, { slug: args.slug, pinnedVersionId: pinned.formVersionId, expectedVersionId: args.expectedVersionId });
    }
  }
  const current = await resolveLinkVersion(provider, distribution, system, {
    slug: args.slug,
    publishedVersion: args.publishedVersion,
  });
  if (!current.ok || !current.value || sameGuid(args.expectedVersionId, current.value.version.ID)) {
    return current;
  }
  if (!args.scopedResponseId && !args.recipientScoped && (await callerHoldsResponseOn(provider, system, args))) {
    return resolveLinkVersion(provider, distribution, system, { slug: args.slug, pinnedVersionId: args.expectedVersionId, expectedVersionId: args.expectedVersionId });
  }
  return { ok: false, failure: 'version-mismatch' };
}

/**
 * Whether the caller's client response id is THEIR row on the version they name: the row must carry
 * that id in its `SourceMetadata` (the widget-minted capability) and pass the one ownership rule.
 * A failed read answers no — the save is then refused as a stale tab, never served an unproven pin.
 */
async function callerHoldsResponseOn(provider: DefinitionRunViewProvider, system: UserInfo, args: SaveVersionArgs): Promise<boolean> {
  if (!args.clientResponseId) {
    return false;
  }
  const found = await findResponseById(provider, { responseId: args.clientResponseId, formVersionId: args.expectedVersionId }, system);
  return found.ok && found.response !== undefined && responseIsOurs(found.response, { sessionId: args.sessionId });
}
