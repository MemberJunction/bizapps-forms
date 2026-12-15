/**
 * "Is there anything to publish?", answered by comparison rather than by a flag.
 *
 * THE BUG THIS REPLACES. The builder tracked unpublished work with a boolean latch: any
 * edit set `dirty = true`, and only a successful publish cleared it. A latch cannot answer the
 * question it is standing in for — add a question, delete that same question, and the form
 * is byte-identical to what is already live while the UI still insists you have changes to
 * publish. The state is one-way; the user's edits are not.
 *
 * THE METHOD. This is the standard "dirty checking by baseline comparison": keep a
 * canonical representation of the last known-good state, derive the same representation
 * from the current state, and compare. It is what MJ already does one level down —
 * `BaseEntity.Dirty` is `_Fields.some(f => f.Dirty)`, and a field is dirty only while
 * `OldValue !== Value`, so reverting an edit correctly un-dirties the record. It is also
 * what React Hook Form's `isDirty` does against `defaultValues`, what an HTTP ETag does
 * for a resource, and what git does with content-addressed objects. Angular's own
 * `AbstractControl.dirty` is NOT this — it is a latch cleared only by `markAsPristine()`,
 * which is exactly the trap we fell into.
 *
 * WHY IT IS CHEAP HERE. We are not inventing a representation: `buildPublishedDefinition`
 * already produces the exact snapshot a publish writes, and `FormVersion.DefinitionSnapshot`
 * stores it. Comparing those two is comparing what actually ships, so a change that cannot
 * affect a respondent cannot report as publishable. Snapshots are a few KB and the
 * comparison runs once per edit, so the string itself is the fingerprint — hashing it
 * (FNV-1a, xxhash) would only start to pay off if these grew large enough that holding two
 * copies mattered.
 *
 * CANONICALIZATION IS THE LOAD-BEARING PART. One side is built in memory, the other is
 * parsed from JSON stored months ago. `JSON.stringify` preserves insertion order, so two
 * semantically identical snapshots serialize differently whenever key order differs, and a
 * naive comparison reports "unpublished changes" forever. Sorting keys recursively (the
 * same idea as RFC 8785 JSON Canonicalization) removes that whole class of false positive.
 */
import { LogError } from '@memberjunction/core';
import type { PublishedFormDefinition } from '@mj-biz-apps/forms-entities';
import {
  mapDefinitionAssets,
  toAssetRef,
  type PublishedDefinitionBuild,
} from '@mj-biz-apps/forms-entities/contracts';

/**
 * Keys excluded from the comparison.
 *
 * `formVersionId` identifies the snapshot, not its content — a fresh GUID every publish, so
 * including it would make every form permanently dirty.
 *
 * `automations` USED TO BE excluded here, on the reasoning that the Automate tab did not report
 * its changes to the builder shell so there was nothing to refresh the value. That reasoning
 * inverted the risk. Automations are real publishable content — the automation drain
 * plans from the snapshot's `automations` array, never from the live `FormAutomation` rows — so
 * ignoring them meant an author could add, reorder or disable an automation on a Published form
 * and get a static "Published" badge with NO publish control, leaving the change permanently
 * unable to reach a respondent. The missing refresh was the thing to fix, and the builder now
 * does it: it reads the authored automations into the draft definition and re-reads them on
 * `BaseEntity` save/delete events for the automation entity.
 */
const IGNORED_TOP_LEVEL_KEYS: ReadonlySet<string> = new Set(['formVersionId']);

/**
 * Deterministic JSON: object keys sorted at every depth, array order preserved.
 *
 * Array order is meaningful here — pages and questions are ordered by DisplayOrder and
 * reordering them IS a publishable change — so only object keys get sorted.
 */
export function canonicalJson(value: unknown): string {  // case-violation-ok-legacy-back-compat: Legacy public API (>14d) — preserved for backwards compatibility
  return JSON.stringify(sortKeysDeep(value));
}

function sortKeysDeep(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(sortKeysDeep);
  }
  if (value === null || typeof value !== 'object') {
    return value;
  }
  const source = value as Record<string, unknown>;
  const out: Record<string, unknown> = {};
  for (const key of Object.keys(source).sort()) {
    // `undefined` is dropped by JSON.stringify on the built side but simply absent on the
    // parsed side; normalizing here keeps an optional field from reading as a difference.
    if (source[key] === undefined) {
      continue;
    }
    out[key] = sortKeysDeep(source[key]);
  }
  return out;
}

/**
 * The comparable content of a published-form snapshot.
 *
 * Takes `unknown` because one caller passes a freshly built {@link PublishedFormDefinition}
 * and the other passes whatever `JSON.parse` returned from the database. Both are compared
 * as data; neither is trusted to have a particular shape.
 */
export function definitionFingerprint(definition: PublishedFormDefinition | unknown): string {  // case-violation-ok-legacy-back-compat: Legacy public API (>14d) — preserved for backwards compatibility
  if (definition === null || typeof definition !== 'object') {
    return '';
  }
  // Asset references are compared in their host-independent form (#270). `buildPublishedDefinition`
  // now relativises them, but a snapshot published before that still holds the absolute
  // `http://<host>/forms/asset/<id>` — the same image, spelled differently — so without this every
  // untouched legacy form with an uploaded image would claim unpublished changes forever. Done
  // HERE, on the one path both sides of the comparison take (a stored snapshot reaches it through
  // `storedSnapshotFingerprint`), so the draft and the baseline can never disagree about the rule.
  const source = (
    hasAssetBearingShape(definition) ? mapDefinitionAssets(definition, toAssetRef) : definition
  ) as Record<string, unknown>;
  const comparable: Record<string, unknown> = {};
  for (const key of Object.keys(source)) {
    if (!IGNORED_TOP_LEVEL_KEYS.has(key)) {
      comparable[key] = source[key];
    }
  }
  return canonicalJson(comparable);
}

/**
 * Whether `value` has every collection `mapDefinitionAssets` walks, so relativising it cannot throw.
 *
 * A stored snapshot is whatever `JSON.parse` returned, and one written by an older builder can lack
 * a collection the mapper expects (`endScreens`, say). Such a snapshot is fingerprinted as it
 * stands — its current behaviour — rather than crashing the comparison: it differs from any
 * current draft anyway, because the draft always emits those collections.
 *
 * Only the COLLECTIONS are checked here. The leaf values the mapper reads (`mediaURL`, `imageURL`,
 * `logoURL`, each `cssVariables` value, `customCSS`) need no check: the mappers in `asset-ref.ts`
 * leave a non-string leaf untouched rather than throwing, so a corrupt leaf is compared as found.
 */
function hasAssetBearingShape(value: object): value is PublishedFormDefinition {
  const def = value as Partial<Record<keyof PublishedFormDefinition, unknown>>;
  return (
    isRecordArray(def.endScreens) &&
    isRecord(def.styleTokens) &&
    isRecord(def.styleTokens['cssVariables']) &&
    isRecordArray(def.pages) &&
    def.pages.every(
      (page) =>
        isRecordArray(page['questions']) &&
        page['questions'].every((question) => isRecordArray(question['options'])),
    )
  );
}

type JsonRecord = Record<string, unknown>;

function isRecord(value: unknown): value is JsonRecord {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isRecordArray(value: unknown): value is JsonRecord[] {
  return Array.isArray(value) && value.every(isRecord);
}

/**
 * The fingerprint of a stored snapshot, or `null` when there is nothing to compare against.
 *
 * `null` means "never published" — a distinct state from "published and identical", and the
 * caller needs the difference: one offers Publish, the other says Published. `formId` is only
 * context for the log line written when the snapshot cannot be parsed.
 */
export function storedSnapshotFingerprint(  // case-violation-ok-legacy-back-compat: Legacy public API (>14d) — preserved for backwards compatibility
  snapshotJson: string | null | undefined,
  formId?: string,
): string | null {
  if (!snapshotJson) {
    return null;
  }
  try {
    return definitionFingerprint(JSON.parse(snapshotJson));
  } catch (error) {
    // A snapshot we cannot parse cannot be compared against. Reporting "no baseline" makes
    // the builder offer Publish, which is the safe direction: the worst case is republishing
    // something already live, versus hiding changes that never reach a respondent. Logged,
    // because a live snapshot that no longer parses is corrupt data someone needs to hear about.
    LogError(
      `Could not read the published snapshot of form ${formId ?? '<unknown>'} ` +
        `(${snapshotJson.length} chars) for the unpublished-changes check; treating it as never ` +
        `published: ${error instanceof Error ? error.message : String(error)}`,
    );
    return null;
  }
}

/**
 * The draft side of the change check: its fingerprint, or the stored column that stops it being
 * built at all.
 *
 * Not `string | null`. A null fingerprint used to mean both "no draft loaded" and "the draft has a
 * column the snapshot builder refuses" — and the second then read as "no unpublished changes", so
 * a published form showed the Published chip and hid the one control that would explain the
 * problem. Keeping the reason is what lets the toolbar say it.
 */
export type DraftComparand =  // case-violation-ok-legacy-back-compat: Legacy exported type contract (>14d) — renaming breaks consumers
  | { readonly kind: 'built'; readonly fingerprint: string }
  | { readonly kind: 'unreadable'; readonly column: string; readonly reason: string };

/** The comparand for one attempt to build the draft. */
export function draftComparand(build: PublishedDefinitionBuild): DraftComparand {  // case-violation-ok-legacy-back-compat: Legacy public API (>14d) — preserved for backwards compatibility
  return build.ok
    ? { kind: 'built', fingerprint: definitionFingerprint(build.definition) }
    : { kind: 'unreadable', column: build.error.column, reason: build.error.reason };
}

/**
 * Whether the draft differs from the published baseline.
 *
 * An UNREADABLE draft differs: it cannot be shown to match what is live, and claiming it does would
 * put the static Published chip where the Update button — and the refusal pressing it produces —
 * belongs. The same rule the builder applies to an unreadable automation list. Without a baseline
 * (never published, or unreadable) nothing is claimed either way; {@link publishControlState}
 * already offers Publish then.
 */
export function draftDiffers(publishedFingerprint: string | null, draft: DraftComparand | null): boolean {  // case-violation-ok-legacy-back-compat: Legacy public API (>14d) — preserved for backwards compatibility
  if (publishedFingerprint === null || draft === null) {
    return false;
  }
  return draft.kind === 'unreadable' || draft.fingerprint !== publishedFingerprint;
}

/** What the publish control should offer the author. */
export type PublishControlState = 'publish' | 'update' | 'current';

/** What {@link publishControlState} needs to decide. */
export interface PublishControlInputs {  // case-violation-ok-legacy-back-compat: Legacy exported type contract (>14d) — renaming breaks consumers
  /** The draft differs from the published baseline. Requires both fingerprints to be known. */
  dirty: boolean;
  /**
   * Whether a published baseline was actually READ.
   *
   * False covers three different situations that used to be indistinguishable: the form has
   * never been published, the `FormVersion` read failed, and the stored snapshot would not
   * parse. Only the first is benign.
   */
  hasPublishedBaseline: boolean;
  /** `Form.Status` — what the record claims about itself. */
  status: string | null | undefined;
}

/**
 * Which publish control to show.
 *
 * `'current'` renders as a static "Published" badge with NO BUTTON, so it is the one answer the
 * builder cannot afford to get wrong: it tells the author their edits are live and removes the
 * only control that would make them live.
 *
 * Claiming it requires a baseline. Without one there is nothing to compare the draft against, so
 * `dirty` is false for lack of evidence rather than because the form is up to date — and a
 * Published form whose version row could not be read therefore rendered "Published" over a draft
 * full of unpublished edits, with no way to publish them. `storedSnapshotFingerprint` already
 * documents the intended safe direction ("makes the builder offer Publish… the worst case is
 * republishing something already live, versus hiding changes that never reach a respondent");
 * this is where that intent has to be honoured, because the status check was overriding it.
 */
export function publishControlState(inputs: PublishControlInputs): PublishControlState {  // case-violation-ok-legacy-back-compat: Legacy public API (>14d) — preserved for backwards compatibility
  if (inputs.dirty) {
    return 'update';
  }
  if (!inputs.hasPublishedBaseline) {
    return 'publish';
  }
  return inputs.status === 'Published' ? 'current' : 'publish';
}
