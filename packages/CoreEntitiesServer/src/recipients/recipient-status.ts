/**
 * Pure forward-only status transitions for `FormDistributionRecipient` (identified-respondents plan Task A5).
 *
 * A recipient moves forward along the invitation progression ladder:
 *   `Pending` -> `Invited` -> `Opened` -> `Started` -> `Submitted`
 * with `Bounced`, `Declined` and `Revoked` as terminal side exits. Once a recipient reaches any
 * higher step on the ladder — or any terminal exit — a lower progress event (`Invited`, `Opened`,
 * `Started`) is a no-op and never overwrites an existing timestamp.
 */
import type { mjBizAppsFormsFormDistributionRecipientEntityType } from '@mj-biz-apps/forms-entities';

/** The `FormDistributionRecipient.Status` union, derived from the CodeGen-emitted entity type. */
export type RecipientStatus = mjBizAppsFormsFormDistributionRecipientEntityType['Status'];

/** The forward progression ladder, in strict rank order. */
export const RECIPIENT_PROGRESS_ORDER = ['Pending', 'Invited', 'Opened', 'Started', 'Submitted'] as const;

/** A status on the forward progression ladder. */
export type RecipientProgressStatus = (typeof RECIPIENT_PROGRESS_ORDER)[number];

/** Statuses from which no automatic forward transition can occur. */
export const TERMINAL_RECIPIENT_STATUSES = ['Submitted', 'Bounced', 'Declined', 'Revoked'] as const;

/** A terminal recipient status. */
export type TerminalRecipientStatus = (typeof TERMINAL_RECIPIENT_STATUSES)[number];

/** The slice of a `FormDistributionRecipient` row that forward status transitions read and stamp. */
export interface RecipientStatusTarget {
  Status: RecipientStatus;
  InvitedAt?: Date | null;
  OpenedAt?: Date | null;
  StartedAt?: Date | null;
  SubmittedAt?: Date | null;
}

/** Rank on the forward ladder (`0..4`), or `-1` for a terminal side exit (`Bounced`, `Declined`, `Revoked`). */
function progressRank(status: RecipientStatus): number {
  return (RECIPIENT_PROGRESS_ORDER as readonly string[]).indexOf(status);
}

/** True when `status` is terminal (`Submitted`, `Bounced`, `Declined` or `Revoked`). */
export function isTerminalRecipientStatus(status: RecipientStatus): status is TerminalRecipientStatus {  // case-violation-ok-legacy-back-compat: Legacy public API (>14d) — preserved for backwards compatibility
  return (TERMINAL_RECIPIENT_STATUSES as readonly string[]).includes(status);
}

/**
 * True iff a recipient currently at `current` may move forward to `target`.
 *
 * Only statuses on the forward ladder strictly below `target` qualify; terminal side exits
 * (`Bounced`, `Declined`, `Revoked`) and statuses at or above `target` return `false`.
 */
export function canAdvanceRecipientStatus(current: RecipientStatus, target: RecipientProgressStatus): boolean {  // case-violation-ok-legacy-back-compat: Legacy public API (>14d) — preserved for backwards compatibility
  const from = progressRank(current);
  const to = progressRank(target);
  return from >= 0 && to > from;
}

/** The resulting status after observing `target` on a recipient currently at `current` (pure). */
export function nextRecipientStatus(current: RecipientStatus, target: RecipientProgressStatus): RecipientStatus {  // case-violation-ok-legacy-back-compat: Legacy public API (>14d) — preserved for backwards compatibility
  return canAdvanceRecipientStatus(current, target) ? target : current;
}

/**
 * Advance `row` to `target` if `target` is strictly ahead of `row.Status`, stamping the lifecycle
 * timestamp for `target` write-once. Returns `true` when `row.Status` moved, `false` when it was
 * already at or past `target` (or in a terminal side exit).
 */
export function advanceRecipientStatus(  // case-violation-ok-legacy-back-compat: Legacy public API (>14d) — preserved for backwards compatibility
  row: RecipientStatusTarget,
  target: RecipientProgressStatus,
  now: Date = new Date(),
): boolean {
  if (!canAdvanceRecipientStatus(row.Status, target)) {
    return false;
  }
  row.Status = target;
  stampStatusTimestamp(row, target, now);
  return true;
}

function stampStatusTimestamp(row: RecipientStatusTarget, target: RecipientProgressStatus, now: Date): void {
  if (target === 'Invited') {
    row.InvitedAt = row.InvitedAt ?? now;
  } else if (target === 'Opened') {
    row.OpenedAt = row.OpenedAt ?? now;
  } else if (target === 'Started') {
    row.StartedAt = row.StartedAt ?? now;
  } else if (target === 'Submitted') {
    row.StartedAt = row.StartedAt ?? now;
    row.SubmittedAt = row.SubmittedAt ?? now;
  }
}
