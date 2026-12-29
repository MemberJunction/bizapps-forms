/**
 * What may happen to a `FormVersion` row — decided here, once, as a pure function, and enforced by
 * `FormVersionEntityServer` for every writer (builder, AI action, import, `MJ.SaveEntityGraph`,
 * direct API).
 *
 * A published version is the record of what respondents answered. Every `FormResponse` points at
 * one, and the response viewer, the export and the automations all read a response's answers back
 * through that version's `DefinitionSnapshot`. So once a version has been published:
 *
 *  - its definition, number and form can never change — an edit would silently re-label every
 *    answer already collected against it;
 *  - it can only be retired, and only by the publishing engine, because retiring the live version
 *    without publishing its successor in the same unit of work takes the form's public link down;
 *  - it can never be deleted — responses reference it.
 *
 * And a version becomes published only through the engine (`FormPublishingEngine`), which builds
 * the snapshot from the authored rows and validates it before it lands. A browser that writes
 * `Status = 'Published'` with a snapshot of its own choosing is exactly what this refuses: the
 * engine signals itself with `FormVersionEntityServer.AuthorizedByEngine`, a transient field no
 * wire format carries.
 *
 * A form that requires publish approval adds two statuses. Its version is created `InReview`, with
 * the snapshot the reviewer approves, and the review settles it once: `Published` or `Rejected`.
 * Both are the engine's moves. A version in review has the same frozen identity as a published one —
 * the reviewer approves exactly that snapshot — and `Rejected` is terminal, like `Retired`. The two
 * review columns, the workflow that carries the review and the reviewer's notes, are written only by
 * the engine: settling reads the decision through that workflow, so pointing a version at another
 * workflow would let it borrow someone else's approval.
 */
import type { JSONValue, mjBizAppsFormsFormVersionEntityType } from '@mj-biz-apps/forms-entities';
import type { RuleViolation } from './entity-refusal.js';

export type FormVersionStatus = mjBizAppsFormsFormVersionEntityType['Status'];

/** The columns that identify what a published version IS. */
export const FROZEN_VERSION_FIELDS = ['DefinitionSnapshot', 'VersionNumber', 'FormID'] as const;

/** The columns only the publishing engine writes: the review's workflow and the reviewer's notes. */
export const ENGINE_ONLY_VERSION_FIELDS = ['ApprovalWorkflowTaskID', 'ReviewNotes'] as const;

/** The statuses after which a version's identity is fixed for good. */
const FROZEN_STATUSES: readonly FormVersionStatus[] = ['Published', 'Retired', 'InReview', 'Rejected'];

/** The statuses that can never change again. */
const TERMINAL_STATUSES: readonly FormVersionStatus[] = ['Retired', 'Rejected'];

/** The statuses a version that cannot be deleted holds: responses or a live review reference it. */
const UNDELETABLE_STATUSES: readonly FormVersionStatus[] = ['Published', 'Retired', 'InReview'];

/**
 * Whether `raw` is a non-empty JSON string whose top-level value is a plain JSON object.
 *
 * Used by both `form-version-rules` (the entity-level floor for any writer entering `Published` or
 * `InReview`) and `FormPublishingEngine.SettleReview` (before retiring the incumbent live version).
 * `FormPublishingEngine.Publish` / `SubmitForReview` additionally validate the full contract via
 * `parsePublishedDefinition` before the row is written (bizapps-forms#146).
 */
export function isJsonObjectSnapshot(raw: string | null | undefined): boolean {
  if (typeof raw !== 'string' || raw.trim().length === 0) {
    return false;
  }
  try {
    const parsed = JSON.parse(raw) as JSONValue;
    return parsed !== null && typeof parsed === 'object' && !Array.isArray(parsed);
  } catch {
    return false;
  }
}

/** A save of one `FormVersion`, reduced to what the rules read. */
export interface FormVersionWrite {
  /** True when the row does not exist yet. */
  isNew: boolean;
  /** The status the row holds in the database; `null` when it is new. */
  storedStatus: FormVersionStatus | null;
  /** The status this save writes. */
  status: FormVersionStatus;
  /** Which of {@link FROZEN_VERSION_FIELDS} this save changes. */
  changedFields: readonly string[];
  /** Which of {@link ENGINE_ONLY_VERSION_FIELDS} this save sets or changes. Omitted: none. */
  engineOnlyFields?: readonly string[];
  /** Whether the publishing engine is the writer. */
  authorizedByEngine: boolean;
  /**
   * The `DefinitionSnapshot` on the row being written, checked whenever a version enters
   * `Published` or `InReview` (bizapps-forms#146). Omitted only by status-matrix unit tests that
   * do not exercise snapshots.
   */
  definitionSnapshot?: string | null;
}

/** Every rule a `FormVersion` save breaks; empty when it may proceed. */
export function formVersionWriteViolations(write: FormVersionWrite): RuleViolation[] {
  const engineOnly = engineOnlyViolations(write);
  const snapshot = snapshotViolations(write);
  if (write.isNew || write.storedStatus === null) {
    return [...insertViolations(write), ...engineOnly, ...snapshot];
  }
  const stored = write.storedStatus;
  const violations: RuleViolation[] = [...engineOnly, ...snapshot];
  if (FROZEN_STATUSES.includes(stored)) {
    for (const field of write.changedFields) {
      violations.push({
        field,
        message:
          `${field} cannot change on a ${stored.toLowerCase()} form version: responses were collected against ` +
          `this exact definition. Publish a new version instead.`,
      });
    }
  }
  if (write.status !== stored) {
    const refusal = statusChangeRefusal(stored, write.status, write.authorizedByEngine);
    if (refusal) {
      violations.push({ field: 'Status', message: refusal });
    }
  }
  return violations;
}

/**
 * Refuse entering `Published` or `InReview` with a missing or malformed JSON snapshot, even for
 * the publishing engine (bizapps-forms#146). Retiring a corrupt `Published` row (`Published →
 * Retired`) is deliberately NOT blocked so a fresh publish can always replace it.
 */
function snapshotViolations(write: FormVersionWrite): RuleViolation[] {
  const enteringLiveOrReview =
    (write.status === 'Published' || write.status === 'InReview') &&
    (write.isNew || write.storedStatus === null || write.storedStatus !== write.status);
  if (!enteringLiveOrReview || write.definitionSnapshot === undefined || isJsonObjectSnapshot(write.definitionSnapshot)) {
    return [];
  }
  return [
    {
      field: 'DefinitionSnapshot',
      message:
        `A ${write.status.toLowerCase()} form version must carry a valid JSON object DefinitionSnapshot; ` +
        `an unparseable snapshot would leave the form unservable.`,
    },
  ];
}

/** Why a version in `stored` may not be deleted, or `null` when it may. */
export function formVersionDeleteRefusal(stored: FormVersionStatus): string | null {
  if (!UNDELETABLE_STATUSES.includes(stored)) {
    return null;
  }
  if (stored === 'InReview') {
    return 'A form version in review cannot be deleted: its approval is still open. It is settled when the reviewer decides.';
  }
  return (
    `A ${stored.toLowerCase()} form version cannot be deleted: responses reference it, and it is the record ` +
    `of what those respondents answered.`
  );
}

function insertViolations(write: FormVersionWrite): RuleViolation[] {
  if (write.status === 'Draft' || write.authorizedByEngine) {
    return [];
  }
  return [
    {
      field: 'Status',
      message:
        `A form version is created as Draft. Creating one as ${write.status} publishes it, and only the ` +
        `publishing engine may do that — publish the form instead.`,
    },
  ];
}

function engineOnlyViolations(write: FormVersionWrite): RuleViolation[] {
  if (write.authorizedByEngine) {
    return [];
  }
  return (write.engineOnlyFields ?? []).map((field) => ({
    field,
    message: `${field} records a publish review, and only the publishing engine writes it — request approval instead.`,
  }));
}

function statusChangeRefusal(stored: FormVersionStatus, next: FormVersionStatus, engine: boolean): string | null {
  if (TERMINAL_STATUSES.includes(stored)) {
    return `A ${stored.toLowerCase()} form version cannot change status (${stored} → ${next}). Publish a new version instead.`;
  }
  if (stored === 'Published' && next === 'Draft') {
    return 'A published form version cannot return to Draft. Publish a new version instead.';
  }
  if (stored === 'Published' && (next === 'InReview' || next === 'Rejected')) {
    return `A published form version cannot go back to review (Published → ${next}). Request approval for a new version instead.`;
  }
  if (stored === 'InReview' && next !== 'Published' && next !== 'Rejected') {
    return `A form version in review is settled by its review, as Published or Rejected — not ${next}.`;
  }
  if (next === 'InReview' && stored !== 'Draft') {
    return `Only a Draft form version can go to review, not a ${stored.toLowerCase()} one.`;
  }
  if (!engine) {
    return (
      `Changing a form version from ${stored} to ${next} publishes or retires it, and only the publishing ` +
      `engine may do that — publish the form instead.`
    );
  }
  return null;
}
