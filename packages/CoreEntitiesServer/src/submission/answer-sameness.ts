/**
 * Whether a submission's answers are the ones a response already stores — the test that tells a
 * RETRY of an accepted edit (same answers, the old revision: an idempotent no-op) from a CONFLICT
 * (the old revision with different answers: another device changed the response meanwhile).
 * Identified-respondents plan Task A4.
 *
 * Both sides are collapsed with the contract's `collapseAnswer`, the one reader every consumer of a
 * stored answer uses, so a date stored as `DATETIMEOFFSET` and sent as text compare as the same
 * instant, and a JSON answer compares by value rather than by spelling. Question ids are folded:
 * SQL Server hands GUIDs back upper-cased.
 */
import {
  collapseAnswer,
  dateAnswerInstant,
  foldQuestionId,
  type StoredAnswerColumns,
  type StoredAnswerRow,
  type ValidatedAnswer,
} from '@mj-biz-apps/forms-entities';

/** The stored columns a validated answer would be written as (persistence's `applyAnswerValue`). */
function columnsOf({ question, input }: ValidatedAnswer): StoredAnswerColumns {
  return {
    TextValue: input.textValue ?? null,
    NumericValue: input.numericValue ?? null,
    DateValue: input.dateValue != null ? (dateAnswerInstant(question.type, input.dateValue) ?? input.dateValue) : null,
    BooleanValue: input.booleanValue ?? null,
    JSONValue: input.jsonValue != null ? JSON.stringify(input.jsonValue) : null,
    FileID: input.fileId ?? null,
  };
}

/** One comparable spelling per answered question; an answer that holds no value is no answer. */
function keyed(entries: { questionId: string; columns: StoredAnswerColumns }[]): Map<string, string> {
  const map = new Map<string, string>();
  for (const { questionId, columns } of entries) {
    const value = collapseAnswer(columns);
    if (value !== undefined) {
      map.set(foldQuestionId(questionId), JSON.stringify(value));
    }
  }
  return map;
}

/** True when `answers` would store exactly what `stored` holds — the same questions, the same values. */
export function answersMatchStored(answers: readonly ValidatedAnswer[], stored: readonly StoredAnswerRow[]): boolean {  // case-violation-ok-legacy-back-compat: Legacy public API (>14d) — preserved for backwards compatibility
  const incoming = keyed(answers.map((a) => ({ questionId: a.question.id, columns: columnsOf(a) })));
  const current = keyed(stored.map((row) => ({ questionId: row.QuestionID, columns: row })));
  if (incoming.size !== current.size) {
    return false;
  }
  for (const [questionId, value] of incoming) {
    if (current.get(questionId) !== value) {
      return false;
    }
  }
  return true;
}
