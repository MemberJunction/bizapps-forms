/**
 * The working copy behind the "Edit logic" dialog — an item's whole rule, edited as one thing.
 *
 * An item's logic is two things at once: an optional "show this when…" gate, and an ORDERED list
 * of "if … then go to …" rules. They used to be authored one verb at a time behind a card
 * picker, which made the commonest question — "what does this question do?" — unanswerable
 * without opening two dialogs.
 *
 * ORDER IS THE SEMANTICS. `resolveFlow` takes the first jump whose conditions pass, so rule 1
 * beating rule 2 is not a display detail; it is what the author is deciding. Hence
 * {@link moveJumpRule} and the numbering in the dialog.
 *
 * Nothing here mutates its input. The dialog holds a draft, the item is written only on Save,
 * and "dirty" is value equality rather than touched-ness — so editing a value and putting it
 * back closes silently.
 */
import {
  MAX_JUMP_RULES,
  type ConditionalCondition,
  type ConditionalGroup,
  type ConditionalJumpRule,
  type ConditionalRule,
  type JumpTarget,
} from '@mj-biz-apps/forms-entities';
import { operatorNeedsValue } from '@mj-biz-apps/forms-entities/contracts';

/**
 * One row in the dialog. Its target is optional ONLY here: a row exists from the moment the
 * author adds it, before they have said where it goes, and a half-authored row must never reach
 * the item — see {@link ruleFromLogicDraft}.
 */
export interface JumpDraft {  // case-violation-ok-legacy-back-compat: Legacy exported type contract (>14d) — renaming breaks consumers
  when: ConditionalGroup;
  target?: JumpTarget;
}

/**
 * Everything the dialog edits, for one item.
 *
 * ONE ITEM, deliberately. The dialog also SHOWS the form's catch-all ending, but only as a
 * sentence — it is authored on the Endings strip, which is the single place that writes it. A
 * form-level value carried in here would need seeding, comparing and clearing alongside the
 * item's own rule, and would make `ruleFromLogicDraft` able to reach something it must not.
 */
export interface LogicDraft {  // case-violation-ok-legacy-back-compat: Legacy exported type contract (>14d) — renaming breaks consumers
  /** The show gate; absent means the item always shows. */
  show: ConditionalGroup | undefined;
  jumps: JumpDraft[];
}

/** The jump rules an item carries, in order. */
export function jumpRules(rule: ConditionalRule | undefined): ConditionalJumpRule[] {  // case-violation-ok-legacy-back-compat: Legacy public API (>14d) — preserved for backwards compatibility
  return [...(rule?.jump ?? [])];
}

export function emptyLogicDraft(): LogicDraft {  // case-violation-ok-legacy-back-compat: Legacy public API (>14d) — preserved for backwards compatibility
  return { show: undefined, jumps: [] };
}

/** A draft of what this item currently holds. */
export function logicDraftOf(rule: ConditionalRule | undefined): LogicDraft {  // case-violation-ok-legacy-back-compat: Legacy public API (>14d) — preserved for backwards compatibility
  return {
    show: rule?.show,
    jumps: jumpRules(rule).map((j) => ({ when: j.when, target: j.target })),
  };
}

/**
 * The rule this draft would write, or `undefined` when it says nothing.
 *
 * UNFINISHED WORK IS DROPPED, NEVER STORED. Three things go, and each would otherwise be
 * dangerous in its own direction:
 *
 *  - a CONDITION with no value yet reads as `equals ""`, which no answer matches, so a gate the
 *    author never finished writing would hide the item from everyone. Since the dialog now opens
 *    a rule with a row already filled in, reaching Save in that state takes no effort at all.
 *  - a ROW with no conditions left fires for everyone, because `evaluateGroup({})` is vacuously
 *    true. A half-finished row silently becoming "always" is the worst thing an unfinished edit
 *    can do, and pruning conditions is a new way to arrive at one.
 *  - a ROW with no TARGET is a rule that goes nowhere.
 *
 * The effect an author sees is that an abandoned edit leaves the form as it was, rather than
 * quietly turning a gate all the way on or all the way off.
 *
 * An empty result collapses to `undefined` rather than `{}` — an empty rule object serializes as
 * a phantom "has a rule" marker every consumer then has to see through.
 */
export function ruleFromLogicDraft(draft: LogicDraft): ConditionalRule | undefined {  // case-violation-ok-legacy-back-compat: Legacy public API (>14d) — preserved for backwards compatibility
  const rule: ConditionalRule = {};
  const show = finishedConditions(draft.show);
  if (show !== undefined) {
    rule.show = show;
  }
  const jump: ConditionalJumpRule[] = [];
  for (const row of draft.jumps) {
    const committed = committedJump(row);
    if (committed !== undefined) {
      jump.push(committed);
    }
  }
  if (jump.length > 0) {
    rule.jump = jump;
  }
  return Object.keys(rule).length > 0 ? rule : undefined;
}

/** Whether this row is finished enough to store — see {@link ruleFromLogicDraft}. */
export function isCommittableJump(draft: JumpDraft): boolean {  // case-violation-ok-legacy-back-compat: Legacy public API (>14d) — preserved for backwards compatibility
  return committedJump(draft) !== undefined;
}

/**
 * The stored form of one row, or `undefined` when it must not be stored. The single decision
 * behind both {@link ruleFromLogicDraft} and {@link isCommittableJump}, so the dialog cannot
 * promise to keep a row that saving then drops.
 */
function committedJump(draft: JumpDraft): ConditionalJumpRule | undefined {
  const when = finishedConditions(draft.when);
  if (when === undefined || draft.target === undefined) {
    return undefined;
  }
  return { when, target: draft.target };
}

/**
 * A group with its unfinished conditions removed, or `undefined` if none survive.
 *
 * The combinator is carried across rather than rebuilt: pruning an `any` group must leave an
 * `any` group, or two conditions the author joined with "or" quietly become "and".
 */
function finishedConditions(group: ConditionalGroup | undefined): ConditionalGroup | undefined {
  if (group === undefined) {
    return undefined;
  }
  const kept = (group.any ?? group.all ?? []).filter(isFinishedCondition);
  if (kept.length === 0) {
    return undefined;
  }
  return group.any ? { any: kept } : { all: kept };
}

/**
 * Whether one condition says something a respondent's answer could actually be tested against.
 *
 * Emptiness is checked value by value rather than by truthiness: `0` and `false` are answers an
 * author means, and `!value` would throw both away along with the blanks.
 */
function isFinishedCondition(condition: ConditionalCondition): boolean {
  // A question condition naming no question is malformed, not merely unfinished: the server
  // parses stored rules with zod, which rejects the whole rule — and a rule it cannot read
  // becomes "no rule", so the gate is not applied at all.
  if ((condition.source ?? 'question') === 'question' && !condition.questionId) {
    return false;
  }
  if (!operatorNeedsValue(condition.op)) {
    return true;
  }
  if (Array.isArray(condition.value)) {
    return condition.value.length > 0;
  }
  return condition.value !== undefined && condition.value !== '';
}

/** Whether another rule may be added — the contract's cap, enforced where an author can see it. */
export function canAddJumpRule(draft: LogicDraft): boolean {  // case-violation-ok-legacy-back-compat: Legacy public API (>14d) — preserved for backwards compatibility
  return draft.jumps.length < MAX_JUMP_RULES;
}

/**
 * Append a rule, optionally opening it on a condition the caller has already chosen.
 *
 * The seed is passed in rather than derived: which question a new rule should read is a
 * question about the form's shape, and this module deliberately knows nothing about that. An
 * unseeded rule is still legal — it is what a caller with no sources to offer produces.
 */
export function addJumpRule(draft: LogicDraft, when: ConditionalGroup = {}): LogicDraft {  // case-violation-ok-legacy-back-compat: Legacy public API (>14d) — preserved for backwards compatibility
  if (!canAddJumpRule(draft)) {
    return draft;
  }
  return { ...draft, jumps: [...draft.jumps, { when }] };
}

export function updateJumpRule(draft: LogicDraft, index: number, patch: Partial<JumpDraft>): LogicDraft {  // case-violation-ok-legacy-back-compat: Legacy public API (>14d) — preserved for backwards compatibility
  return { ...draft, jumps: draft.jumps.map((j, i) => (i === index ? { ...j, ...patch } : j)) };
}

export function removeJumpRule(draft: LogicDraft, index: number): LogicDraft {  // case-violation-ok-legacy-back-compat: Legacy public API (>14d) — preserved for backwards compatibility
  return { ...draft, jumps: draft.jumps.filter((_, i) => i !== index) };
}

/**
 * Move one rule up (`-1`) or down (`+1`), or return the draft untouched at either end.
 *
 * Untouched rather than clamped: a button that silently does nothing at the boundary is better
 * than one that reorders something else, and the dialog disables it there anyway.
 */
export function moveJumpRule(draft: LogicDraft, index: number, delta: -1 | 1): LogicDraft {  // case-violation-ok-legacy-back-compat: Legacy public API (>14d) — preserved for backwards compatibility
  const to = index + delta;
  if (to < 0 || to >= draft.jumps.length) {
    return draft;
  }
  const jumps = [...draft.jumps];
  [jumps[index], jumps[to]] = [jumps[to], jumps[index]];
  return { ...draft, jumps };
}

/**
 * Whether this draft differs from what the item had — the reason to warn on close.
 *
 * Compared through {@link ruleFromLogicDraft} rather than field by field, so the question asked
 * is the one that matters: would saving change anything? Adding an empty row and removing it
 * again is not a change, and neither is typing a value and typing it back.
 */
export function isLogicDraftDirty(draft: LogicDraft, baseline: LogicDraft): boolean {  // case-violation-ok-legacy-back-compat: Legacy public API (>14d) — preserved for backwards compatibility
  return !sameRule(ruleFromLogicDraft(draft), ruleFromLogicDraft(baseline));
}

/**
 * Structural equality for two rules.
 *
 * Deliberately not `JSON.stringify`: key order is an artifact of how an object was built, and
 * two rules that differ only in it are the same rule. A stringify comparison reported every
 * reopened dialog as dirty.
 */
function sameRule(a: ConditionalRule | undefined, b: ConditionalRule | undefined): boolean {
  if (a === undefined || b === undefined) {
    return a === b;
  }
  return sameGroupValue(a.show, b.show) && sameJumps(a.jump ?? [], b.jump ?? []);
}

function sameJumps(a: readonly ConditionalJumpRule[], b: readonly ConditionalJumpRule[]): boolean {
  return (
    a.length === b.length &&
    a.every((jump, i) => sameGroupValue(jump.when, b[i].when) && sameTarget(jump.target, b[i].target))
  );
}

function sameTarget(a: JumpTarget, b: JumpTarget): boolean {
  if (a.kind !== b.kind) {
    return false;
  }
  return a.kind === 'submit' || b.kind === 'submit' ? true : a.id === b.id;
}

function sameGroupValue(a: ConditionalGroup | undefined, b: ConditionalGroup | undefined): boolean {
  if (a === undefined || b === undefined) {
    return a === b;
  }
  return sameArm(a.all, b.all) && sameArm(a.any, b.any);
}

function sameArm(
  a: ConditionalGroup['all'] | undefined,
  b: ConditionalGroup['all'] | undefined,
): boolean {
  if (a === undefined || b === undefined) {
    return (a?.length ?? 0) === (b?.length ?? 0);
  }
  return (
    a.length === b.length &&
    a.every((c, i) => {
      const other = b[i];
      return (
        (c.source ?? 'question') === (other.source ?? 'question') &&
        c.questionId === other.questionId &&
        c.op === other.op &&
        String(c.value ?? '') === String(other.value ?? '')
      );
    })
  );
}
