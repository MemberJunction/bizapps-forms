/**
 * Type-derived format validation for an answered question — the check that follows from a
 * question's TYPE rather than from an author-supplied `ValidationRule`.
 *
 * WHY THIS IS SHARED. The widget and the server must reach the same verdict on the same
 * answer, and they did not: the widget carried its own type-format check (`Email`, `Number`,
 * `Rating`, `NPS`) while the server's `validateValue` consulted only the declarative rule. An
 * `Email` question authored without a `pattern` therefore looked validated in the browser (the
 * `<input type="email">` and the widget both rejected it) yet accepted anything posted straight
 * at the GraphQL mutation, persisting `not-an-email` as a `Complete` response. That is precisely
 * the fork this package's contract exists to prevent, so the check lives here and both sides
 * call it.
 *
 * `Phone` and `Date` are validated by neither side before this module existed — the widget's
 * switch fell through to `default: return VALID` for both — so they are new enforcement here,
 * not a one-sided gap being closed. `Time` joined them later still (#116): it fell through this
 * module's own `default` too, and the value it let past could not be stored.
 *
 * Runs BEFORE the declarative rule and does not replace it: an explicit `ValidationRule`
 * still applies on top, so an author who supplies their own `pattern` keeps full control and can
 * constrain a type further, never loosen it. The one case where most of this check does not run
 * is an autosave draft — see `validateDraft` in forms-server, which holds a draft to upper
 * bounds, plus the `Date` / `Time` cases here, because those are the one column the row cannot
 * store an unparsed value in. A draft can never reach `Complete` without the full check.
 */
import { dateAnswerInstant, isZonelessDateTime } from './answer-date';
import { isAnswerSupplied } from './conditional-rule';
import type { AnswerValue } from './conditional-rule';
import { ADDRESS_FIELDS, CONTACT_INFO_FIELDS, matrixAxisOf, questionTypeBehavior } from './question-types';
import type { FormQuestionType, MatrixAxis } from './question-types';
import { ContainsForbiddenTimePollOverlayKey, NormalizeTimePollQuestionSettings } from '../time-poll/time-poll';
import type { JSONValue } from './json-value';

/**
 * What a question must tell this module about itself.
 *
 * Structurally a subset of `PublishedFormQuestion`, so both callers pass their question straight
 * in — deliberately NOT importing that type, because `form-definition.ts` imports this module's
 * sibling and a cycle here would be a hard one to unpick.
 *
 * The signature takes the QUESTION rather than its `type` for one reason: an option-based answer
 * cannot be validated without the options, and a parameter you can omit is a parameter that gets
 * omitted. Passing the type alone was the whole defect below.
 */
export interface AnswerFormatQuestion {
  type: FormQuestionType;
  /** Authored options. Absent or empty means membership cannot be checked, so it is not. */
  options?: readonly AnswerFormatOption[];
  /** Per-type open settings — `min`/`max` for `OpinionScale`. */
  settings?: Record<string, JSONValue>;
}

/** The parts of an authored option this module reads. */
export interface AnswerFormatOption {
  value: string;
  matrixAxis?: MatrixAxis;
}

/** Default `OpinionScale` bounds when the author set none. Must match what the widget renders. */
const OPINION_SCALE_DEFAULT_MIN = 1;
const OPINION_SCALE_DEFAULT_MAX = 10;

/**
 * The discrete points an `OpinionScale` offers, from its authored settings.
 *
 * Exported and shared because the widget renders the scale from these bounds and the server
 * validates against them: derived twice, they drift, and the respondent gets told that the number
 * they were just shown and allowed to click is out of range.
 *
 * A `max` at or below `min` would render an empty scale — nothing to click, and no way to answer a
 * required question — so it is widened to `min + 1` rather than left unanswerable.
 */
export function opinionScaleBounds(settings?: Record<string, JSONValue>): { min: number; max: number } {
  const rawMin = settings?.['min'];
  const min = typeof rawMin === 'number' ? Math.trunc(rawMin) : OPINION_SCALE_DEFAULT_MIN;
  const rawMax = settings?.['max'];
  const parsedMax = typeof rawMax === 'number' ? Math.trunc(rawMax) : OPINION_SCALE_DEFAULT_MAX;
  return { min, max: parsedMax > min ? parsedMax : min + 1 };
}

/**
 * The most points any implied answer set may carry.
 *
 * Every point becomes something rendered — a clickable star in the widget, an `<option>` in the
 * condition editor — and the bound comes from `Settings`, which is an open JSON blob reachable
 * by paste, by API and by typo. Without a cap, `{"max": 1000000}` is a form that hangs the
 * respondent's browser and a rule dropdown that hangs the author's. Well above any real scale
 * (NPS, the widest fixed one, is eleven points).
 */
export const MAX_IMPLIED_SCALE_POINTS = 101;

/** Default `Rating` star count when the author set none. Must match what the widget renders. */
const RATING_DEFAULT_MAX = 5;

/** `NPS` is 0–10 by definition, not by configuration — the scale IS the question. */
const NPS_MIN = 0;
const NPS_MAX = 10;

/**
 * How many stars a `Rating` offers.
 *
 * Shared for the same reason {@link opinionScaleBounds} is: the widget renders this many stars
 * and the condition editor offers this many values to compare against, and a rule naming a star
 * the form does not render can never fire. A non-positive setting falls back rather than
 * pinning the scale to zero — `question-settings.ts` deletes a blank key precisely so the
 * default applies, and a zero-star rating renders nothing to click.
 */
export function ratingScaleMax(settings?: Record<string, JSONValue>): number {
  const raw = settings?.['max'];
  if (typeof raw !== 'number' || !Number.isFinite(raw) || raw < 1) {
    return RATING_DEFAULT_MAX;
  }
  return Math.min(Math.trunc(raw), MAX_IMPLIED_SCALE_POINTS);
}

/**
 * The discrete numbers a scale question can be answered with, or `undefined` for a type that
 * does not answer on a scale.
 *
 * `Number` is deliberately absent: any number is an answer to it, so there is nothing to offer.
 * That absence is what the condition editor reads to decide between a picker and a number box.
 */
export function numericScalePoints(
  type: FormQuestionType,
  settings?: Record<string, JSONValue>,
): readonly number[] | undefined {
  switch (type) {
    case 'Rating':
      return countFrom(1, ratingScaleMax(settings));
    case 'NPS':
      return countFrom(NPS_MIN, NPS_MAX);
    case 'OpinionScale': {
      const { min, max } = opinionScaleBounds(settings);
      return countFrom(min, max);
    }
    default:
      return undefined;
  }
}

/** The integers from `min` to `max` inclusive, never more than the cap allows. */
function countFrom(min: number, max: number): readonly number[] {
  const length = Math.min(max - min + 1, MAX_IMPLIED_SCALE_POINTS);
  return Array.from({ length }, (_, i) => min + i);
}

/**
 * Every value a question of this type can be answered with — when the TYPE fixes them.
 *
 * The point is the distinction, not the list: a question whose answers are fixed is one whose
 * comparison value should be PICKED, and a question whose answers are open is one where it must
 * be typed. Until this existed only AUTHORED options carried that signal (`optionMode`), so a
 * `Rating` and a `ShortText` looked identical to anything asking "is this answer set known?" —
 * which is why the condition editor offered a free-text box for a five-star rating and let an
 * author compare it against `"excellent"`.
 *
 * Values come back in the type the answer is STORED as — `5` and `true`, never `'5'` and
 * `'true'` — because that is what an `equals` condition has to hold to ever match. Their LABELS
 * are not here: "Yes" / "Accepted" / "Checked" are presentation, and belong with the rest of the
 * chrome in `forms-ng`.
 *
 * Returns `undefined`, not `[]`, for a type with no implied set. An empty array would read as
 * "this question has no possible answers", which is a different and much stranger claim.
 */
export function impliedAnswerValues(
  type: FormQuestionType,
  settings?: Record<string, JSONValue>,
): readonly (number | boolean)[] | undefined {
  if (questionTypeBehavior(type).answerColumn === 'boolean') {
    return BOOLEAN_ANSWER_VALUES;
  }
  return numericScalePoints(type, settings);
}

/** True before false, so a picker reads "Yes / No" rather than "No / Yes". */
const BOOLEAN_ANSWER_VALUES: readonly boolean[] = [true, false];

/**
 * Check an answered value against the format its question TYPE implies.
 *
 * @param question the question as authored — its type, its options and its settings
 * @param value    the answered value
 * @returns a human-readable message when the value does not fit the type, else `undefined`
 */
export function validateAnswerFormat(
  question: AnswerFormatQuestion,
  value: AnswerValue,
): string | undefined {
  const { type } = question;
  // An unanswered question has no format to be wrong about — that is the `isRequired` check's
  // business. Enforced here rather than left as a precondition on callers, because getting it
  // wrong is silent and plausible: `String(null)` is `'null'`, a non-empty string that fails
  // every format test, so a blank optional email would report "Enter a valid email address."
  if (!isAnswerSupplied(value)) {
    return undefined;
  }
  switch (type) {
    case 'Email':
      return isEmail(String(value)) ? undefined : 'Enter a valid email address.';
    case 'Number':
    case 'Rating':
    case 'NPS':
      return coerceAnswerToNumber(value) === undefined ? NOT_A_NUMBER_MESSAGE : undefined;
    case 'OpinionScale':
      return validateOpinionScale(question, value);
    case 'SingleChoice':
    case 'Dropdown':
    case 'PictureChoice':
      return validateSingleChoice(question, value);
    case 'MultiChoice':
      return validateMultiChoice(question, value);
    case 'Phone':
      return isPhone(String(value)) ? undefined : 'Enter a valid phone number.';
    case 'Website':
      return isWebUrl(String(value)) ? undefined : 'Enter a valid web address.';
    case 'Date':
      return isStorableDate(type, value) ? undefined : dateRefusal(value);
    case 'Time':
      return isStorableDate(type, value) ? undefined : 'Enter a valid time.';
    case 'Checkbox':
    case 'Legal':
      // Distinct from `isRequired`: a REQUIRED consent box must be TICKED, which is the
      // required check's job (an unticked box is `false`, and `false` is a supplied answer).
      // All this asks is that the value is actually a boolean and not, say, the string
      // "false" that a caller posting straight at the mutation would send.
      return typeof value === 'boolean' ? undefined : 'Select yes or no.';
    case 'Ranking':
      return validateRanking(question, value);
    case 'Address':
      return isStringRecord(value) ? undefined : 'Enter an address.';
    case 'ContactInfo':
      return validateContactInfo(value);
    case 'Matrix':
      return validateMatrix(question, value);
    case 'TimePoll':
      return validateTimePollVotes(question, value);
    default:
      return undefined;
  }
}

function validateTimePollVotes(question: AnswerFormatQuestion, value: AnswerValue): string | undefined {
  if (value === null || value === undefined || typeof value !== 'object' || Array.isArray(value)) {
    return 'Select availability for at least one candidate time slot.';
  }
  const forbiddenHit = ContainsForbiddenTimePollOverlayKey(value);
  if (forbiddenHit) {
    return `Private calendar overlay field '${forbiddenHit}' cannot be saved in a TimePoll answer.`;
  }

  const obj = value as Record<string, unknown>;
  const hasNestedVotes = obj['Votes'] !== undefined;
  const rawVotes = hasNestedVotes ? obj['Votes'] : obj;
  if (!rawVotes || typeof rawVotes !== 'object' || Array.isArray(rawVotes)) {
    return 'Select availability for at least one candidate time slot.';
  }

  const config = NormalizeTimePollQuestionSettings(question.settings as Record<string, unknown> | undefined);
  const allowedSlotIds = config ? new Set(config.Slots.map((s) => s.SlotID)) : null;
  const allowIfNeeded = config ? config.AllowIfNeeded : true;

  let voteCount = 0;
  for (const [k, v] of Object.entries(rawVotes as Record<string, unknown>)) {
    if (!hasNestedVotes && (k === 'RespondentTimeZone' || k === 'SubmittedAtUtc')) {
      continue;
    }
    if (v === '') {
      continue;
    }
    if (v !== 'Yes' && v !== 'IfNeeded' && v !== 'No') {
      return 'Each TimePoll slot vote must be Yes, IfNeeded, or No.';
    }
    if (allowedSlotIds && !allowedSlotIds.has(k)) {
      return `Unknown TimePoll slot '${k}'.`;
    }
    if (v === 'IfNeeded' && !allowIfNeeded) {
      return "Vote choice 'IfNeeded' is disabled for this TimePoll.";
    }
    voteCount += 1;
  }
  if (voteCount === 0) {
    return 'Select availability for at least one candidate time slot.';
  }
  return undefined;
}

/**
 * A web address a browser would actually navigate to.
 *
 * Requires an explicit `http`/`https` scheme rather than inferring one. Inferring is tempting
 * — respondents type `example.com` — but the value is stored and later rendered as a link, and
 * a scheme-less href resolves RELATIVE to whatever page renders it, so `example.com` becomes a
 * dead link on the form owner's own domain. The widget prefills `https://` in the input so the
 * respondent rarely meets this message; a caller posting at the mutation directly does.
 *
 * `new URL()` rather than a regex: it is the same parser the browser will use on the stored
 * value, so anything it accepts here resolves there. Non-web schemes are excluded explicitly
 * — `javascript:alert(1)` is a URL `new URL()` parses happily, and this value ends up in an
 * `href`.
 */
function isWebUrl(text: string): boolean {
  let parsed: URL;
  try {
    parsed = new URL(text.trim());
  } catch {
    return false;
  }
  return (parsed.protocol === 'http:' || parsed.protocol === 'https:') && parsed.hostname.includes('.');
}

/** A plain string array — the stored shape of a `Ranking` answer (option values, best first). */
function isStringArray(value: AnswerValue): value is string[] {
  return Array.isArray(value) && value.every((v) => typeof v === 'string');
}

/** A flat object whose every value is a string — the stored shape of `Address` / `ContactInfo`. */
function isStringRecord(value: AnswerValue): boolean {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    return false;
  }
  return Object.values(value).every((v) => typeof v === 'string');
}

/**
 * A `ContactInfo` answer, with its email part held to the same standard a standalone `Email`
 * question is.
 *
 * Without this the composite is a hole in the type floor: an author who replaces a pair of
 * Email + Phone questions with one ContactInfo field would silently lose the format checks
 * both had, and the whole point of {@link validateAnswerFormat} is that a type's guarantees
 * hold wherever the type appears.
 */
function validateContactInfo(value: AnswerValue): string | undefined {
  if (!isStringRecord(value)) {
    return 'Enter your contact details.';
  }
  const messages = Object.values(validateCompositeParts('ContactInfo', value));
  return messages.length > 0 ? messages.join(' ') : undefined;
}

/**
 * Whether a REQUIRED question is actually satisfied by `value`.
 *
 * For nearly every type this is just "is there an answer", but consent is the exception that
 * makes the function necessary: an unticked box is `false`, `false` is a supplied answer, and so
 * the plain required check waved it straight through. A form could carry a required "I agree to
 * the terms" and be submitted — client AND server, which used the same test — without anyone
 * ever agreeing to anything. The comment on the `Checkbox` / `Legal` branch of
 * {@link validateAnswerFormat} asserted that the required check was handling this. It was not.
 *
 * Deliberately narrow: only `Checkbox` and `Legal` demand `true`. `YesNo` is a genuine choice
 * where "No" is an answer, and a `Rating` or `NPS` of 0 is a real score — treating either as
 * unanswered would force respondents to give a reading they do not mean.
 *
 * Shared, because a rule enforced only in the browser is not enforced: the public submit
 * mutation is reachable without the widget.
 */
export function isRequiredSatisfied(type: FormQuestionType, value: AnswerValue): boolean {
  if (type === 'Checkbox' || type === 'Legal') {
    return value === true;
  }
  return isAnswerSupplied(value);
}

/**
 * The rows of a `Matrix` answer that have no answer yet, as row VALUES in author order.
 *
 * Exists because "required" and "answered" mean different things for a Matrix. Logic rules ask
 * {@link isAnswerSupplied}, which counts a Matrix answered once ANY row has a value — and that has to
 * stay, or every published "if Q3 is answered" rule would change meaning. A REQUIRED Matrix, though,
 * accepted one row of five, which no respondent or author reads as "answered the question".
 *
 * Empty — "nothing missing" — for any other type, and for a Matrix with no columns or no rows: such
 * a question cannot be completed at all, and the plain required check already refuses it empty.
 */
export function missingMatrixRows(question: AnswerFormatQuestion, value: AnswerValue): string[] {
  if (question.type !== 'Matrix') {
    return [];
  }
  const options = question.options ?? [];
  const rows = options.filter((o) => matrixAxisOf(o) === 'Row').map((o) => o.value);
  if (rows.length === 0 || !options.some((o) => matrixAxisOf(o) === 'Column')) {
    return [];
  }
  const answered = isMatrixAnswer(value) ? (value as Record<string, string | string[]>) : {};
  return rows.filter((row) => !isAnswerSupplied(answered[row]));
}

/**
 * How much of one question is filled in, 0..1.
 *
 * All-or-nothing for a scalar question, and PER SUB-FIELD for a composite. That distinction is
 * the whole reason this exists: `isAnswerSupplied` calls a ContactInfo answered as soon as any
 * one of its five parts has a value, so a respondent typing first name, last name, email, phone
 * and company watched the progress bar move once and then sit still through four more fields —
 * three consecutive actions with no feedback, which teaches them their input is not registering.
 *
 * A Matrix is credited PER AUTHORED ROW, for the reason {@link missingMatrixRows} exists: a
 * required Matrix is complete only when every row is answered, and a bar that read 100% after one
 * row of five would contradict the Next refusal that follows it.
 *
 * Progress is the only caller. Validation deliberately keeps the coarser test: a partly-filled
 * ContactInfo IS an answer, and the form is submittable on it.
 */
export function answerCompleteness(question: AnswerFormatQuestion, value: AnswerValue): number {
  const fields = compositeFieldsFor(question.type);
  if (fields && isStringRecord(value)) {
    const parts = value as Record<string, string>;
    const filled = fields.filter((f) => isAnswerSupplied(parts[f])).length;
    return filled / fields.length;
  }
  if (!isRequiredSatisfied(question.type, value)) {
    return 0;
  }
  const rows = (question.options ?? []).filter((o) => matrixAxisOf(o) === 'Row').length;
  return question.type === 'Matrix' && rows > 0 ? (rows - missingMatrixRows(question, value).length) / rows : 1;
}

/** The fixed sub-field list of a composite type, or undefined for everything else. */
function compositeFieldsFor(type: FormQuestionType): readonly string[] | undefined {
  if (type === 'Address') {
    return ADDRESS_FIELDS;
  }
  if (type === 'ContactInfo') {
    return CONTACT_INFO_FIELDS;
  }
  return undefined;
}

/**
 * Per-SUB-FIELD verdicts for a composite answer: `{ email: '…', phone: '…' }`, empty when the
 * whole thing is fine.
 *
 * Exists because a composite is several fields wearing one question's clothes, and a single
 * `string | null` cannot say WHICH of them is wrong. The widget used to render that one string
 * beneath the whole group and mark every input invalid, so a bad email lit up all five boxes
 * and parked its message under `Phone` — respondents read it as a phone error. It also stopped
 * at the first failure, so fixing the email revealed a phone error that had been there all
 * along: one round trip per mistake.
 *
 * {@link validateAnswerFormat} derives its single message from this, so the two can never
 * disagree about whether a composite is valid — the summary is literally these messages joined.
 * Returns `{}` for non-composite types and for `Address`, which has no per-part format rules
 * (its parts are free text); callers can treat "no parts" as "fall back to the summary".
 */
export function validateCompositeParts(
  type: FormQuestionType,
  value: AnswerValue,
): Record<string, string> {
  if (type !== 'ContactInfo' || !isStringRecord(value)) {
    return {};
  }
  const parts = value as Record<string, string>;
  const errors: Record<string, string> = {};
  if (parts.email?.trim() && !isEmail(parts.email)) {
    errors.email = 'Enter a valid email address.';
  }
  if (parts.phone?.trim() && !isPhone(parts.phone)) {
    errors.phone = 'Enter a valid phone number.';
  }
  return errors;
}

/**
 * A `Matrix` answer: row value -> the column value(s) chosen for it.
 *
 * Both spellings are accepted because the row's own single/multi setting can change after
 * responses exist, and a form that stops reading its old answers on a settings change is worse
 * than one that accepts both.
 */
/**
 * The values the author actually offered on an axis, or null when there are none to check against.
 *
 * Null and empty set are the same thing here and both mean "do not check": a question authored
 * without options yet, or imported from a source that did not carry them, must not have every
 * answer rejected. Membership checking is a floor on top of a populated option list, never a
 * requirement that one exists.
 */
function offeredValues(
  question: AnswerFormatQuestion,
  axis?: MatrixAxis,
): ReadonlySet<string> | null {
  const options = question.options ?? [];
  const matching = axis
    ? options.filter((o) => matrixAxisOf(o) === axis)
    : options;
  return matching.length > 0 ? new Set(matching.map((o) => o.value)) : null;
}

/** One value, and it has to be one the author offered. */
function validateSingleChoice(question: AnswerFormatQuestion, value: AnswerValue): string | undefined {
  if (typeof value !== 'string') {
    return 'Choose one of the offered options.';
  }
  const offered = offeredValues(question);
  return !offered || offered.has(value) ? undefined : 'Choose one of the offered options.';
}

/** Any number of values, each offered, none repeated. */
function validateMultiChoice(question: AnswerFormatQuestion, value: AnswerValue): string | undefined {
  if (!isStringArray(value)) {
    return 'Choose only from the offered options.';
  }
  const offered = offeredValues(question);
  if (offered && value.some((v) => !offered.has(v))) {
    return 'Choose only from the offered options.';
  }
  return new Set(value).size === value.length ? undefined : 'Each option may be chosen only once.';
}

/**
 * An ordering of offered options, each appearing at most once.
 *
 * Deliberately does NOT require every option to be ranked: a partial ranking is a real answer
 * shape, and inventing a completeness rule here would reject respondents the widget let through.
 * A duplicate is different — it makes the ordering self-contradictory, since one option cannot be
 * both first and second.
 */
function validateRanking(question: AnswerFormatQuestion, value: AnswerValue): string | undefined {
  if (!isStringArray(value)) {
    return 'Rank the options in order.';
  }
  const offered = offeredValues(question);
  if (offered && value.some((v) => !offered.has(v))) {
    return 'Rank only the offered options.';
  }
  return new Set(value).size === value.length ? undefined : 'Each option may be ranked only once.';
}

/**
 * A row-keyed map whose keys are authored rows and whose cells are authored columns.
 *
 * Array cells are tolerated for the same reason `form-question.component.ts` tolerates them: a
 * form switched between multi- and single-select after collecting answers must still be able to
 * read what those respondents chose.
 */
function validateMatrix(question: AnswerFormatQuestion, value: AnswerValue): string | undefined {
  if (!isMatrixAnswer(value)) {
    return 'Answer each row.';
  }
  const rows = offeredValues(question, 'Row');
  const columns = offeredValues(question, 'Column');
  const answered = value as Record<string, string | string[]>;
  for (const [row, picked] of Object.entries(answered)) {
    if (rows && !rows.has(row)) {
      return 'Answer only the rows shown.';
    }
    const cells = Array.isArray(picked) ? picked : [picked];
    if (columns && cells.some((cell) => !columns.has(cell))) {
      return 'Choose one of the offered answers for each row.';
    }
  }
  return undefined;
}

/** A whole number on the scale the author configured — the same points the widget renders. */
function validateOpinionScale(question: AnswerFormatQuestion, value: AnswerValue): string | undefined {
  const numeric = coerceAnswerToNumber(value);
  if (numeric === undefined) {
    return NOT_A_NUMBER_MESSAGE;
  }
  const { min, max } = opinionScaleBounds(question.settings);
  const outOfRange = !Number.isInteger(numeric) || numeric < min || numeric > max;
  return outOfRange ? `Choose a value between ${min} and ${max}.` : undefined;
}

function isMatrixAnswer(value: AnswerValue): boolean {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    return false;
  }
  return Object.values(value).every(
    (v) => typeof v === 'string' || (Array.isArray(v) && v.every((c) => typeof c === 'string')),
  );
}

/**
 * Test a value against an author-supplied `ValidationRule.pattern`, anchored to the whole value.
 *
 * A pattern that will not compile does NOT block the respondent. This is where the two sides
 * most recently disagreed: the widget failed open (`catch` → valid) while the server failed
 * closed (`catch` → invalid), so a form whose author typed a malformed regex passed every
 * client-side check and was then rejected on submit with a field error that no input could
 * clear. The respondent could not fix someone else's authoring mistake, and the form was
 * simply unsubmittable.
 *
 * Failing open is safe: an uncompilable pattern never expressed a constraint in the first
 * place, and the type floor ({@link validateAnswerFormat}) still applies underneath it.
 */
/**
 * SECURITY: an author-supplied `pattern` is compiled and run against respondent input on the
 * anonymous submit path. A catastrophic-backtracking pattern against a large value can pin a CPU
 * core (ReDoS). Node has no native per-regex timeout, so we bound the ONLY attacker-controlled
 * growth factor — input length. A value longer than this cap skips the pattern test (fail-open,
 * consistent with the uncompilable-pattern case below); the answer's own type/maxLength floor
 * still bounds what is stored, so no realistic format constraint is lost.
 */
const MAX_PATTERN_TEST_LENGTH = 4096;

export function matchesValidationPattern(value: string, pattern: string): boolean {
  if (value.length > MAX_PATTERN_TEST_LENGTH) {
    return true;
  }
  try {
    return new RegExp(`^(?:${pattern})$`).test(value);
  } catch {
    return true;
  }
}

/**
 * Pragmatic email check: one `@`, a dot-bearing domain, no whitespace. Deliberately lenient —
 * fully RFC-5322-correct matching rejects addresses that real mail servers accept, and a form
 * that refuses a respondent's real address is a worse failure than one that stores an odd one.
 */
function isEmail(text: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(text.trim());
}

/**
 * Deliberately permissive phone check: count the digits and ignore EVERY non-digit character —
 * not only the separators people use to make a number readable (spaces, dashes, parentheses,
 * dots, a leading `+`) but letters too. So `123456 ext 999` counts nine digits and passes the
 * seven-digit floor below on a six-digit number. That is the accepted cost of the leniency: an
 * extension is a real thing respondents type, and the alternative — deciding which letters are
 * an extension marker in which locale — rejects more real numbers than it catches bad ones.
 *
 * The bounds are the ITU E.164 range — a national number is at least 7 digits and a fully
 * qualified international one is at most 15. Anything stricter starts rejecting real numbers,
 * because the "obvious" shape of a phone number differs by country and a form that refuses a
 * respondent's actual number is a far worse failure than one that stores an unusual string.
 * Authors who need a specific national format supply a `ValidationRule.pattern` on top.
 */
function isPhone(text: string): boolean {
  const digits = text.replace(/\D/g, '');
  return digits.length >= 7 && digits.length <= 15;
}

/**
 * A `Date` / `Time` answer must be a string the `date` column can actually store.
 *
 * "Can store" is decided by {@link dateAnswerInstant} — the same parse persistence writes
 * through — rather than by a check of this module's own, because the two disagreed before
 * (#116): this module had no opinion on `Time`, persistence did `new Date('14:30')`, and the
 * Invalid Date threw from inside `Save()` as an unattributed "Invalid time value". A value
 * accepted here is now, by construction, a value that can be stored.
 *
 * Strict that it must be a string at all. `dateValue` is a plain nullable GraphQL `String` on
 * `FormAnswerInputType` (there is no date scalar in the schema), so nothing upstream coerces or
 * rejects it; a caller posting straight at the mutation can put a number, a boolean or an
 * array on a `Date` question. This used to return `true` for every non-string on the theory
 * that "transport already vetted it". Transport vets nothing, so that was the same bypass this
 * module exists to close for `Email`, left open for `Date`.
 */
function isStorableDate(type: FormQuestionType, value: AnswerValue): boolean {
  return typeof value === 'string' && dateAnswerInstant(type, value) !== undefined;
}

/** Said of a date-time that names no offset — refused in every mode, see `isZonelessDateTime`. */
export const ZONELESS_DATE_TIME_MESSAGE = 'Include a time zone with the time, such as Z or +02:00.';

/**
 * Why a `Date` answer cannot be stored. A zone-less date-time gets its own sentence because it is
 * otherwise well formed — "Enter a valid date." would send its sender looking for the wrong fault.
 */
function dateRefusal(value: AnswerValue): string {
  return typeof value === 'string' && isZonelessDateTime(value) ? ZONELESS_DATE_TIME_MESSAGE : 'Enter a valid date.';
}

/**
 * A decimal number as a person would write one: optional sign, digits with an optional
 * fractional part (or a bare `.5`), and optional scientific-notation exponent.
 *
 * Exists because `Number()` also understands spellings no respondent means and no consumer
 * reads back — see {@link coerceAnswerToNumber}.
 */
const DECIMAL_NUMBER = /^[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?$/;

/** What a value that is not a number is told — by the type check, and by the draft rule for numeric columns. */
export const NOT_A_NUMBER_MESSAGE = 'Enter a number.';

/**
 * Coerce to a finite number, or `undefined` when the value is not numeric at all.
 *
 * Numeric questions reach the server as either `numericValue` (a real number) or `textValue`
 * (the string an `<input>` produced), so both spellings have to be accepted. `Number.isFinite`
 * rather than a bare `Number()` check, because a caller can hand us `NaN` or `Infinity` in the
 * `numericValue` column and neither is an answer. (Blank strings are excluded earlier, by the
 * regex below — not by `isFinite`, which would happily accept `Number('')` as the finite `0`.)
 *
 * The string branch additionally requires a DECIMAL spelling, which `Number()` alone does not:
 * `Number('0x10')` is `16`, `Number('0b101')` is `5`, `Number('0o17')` is `15`. Those passed the
 * old finite check and were then persisted as the literal text the respondent typed, so the
 * answer was accepted as a number and stored as something nothing downstream reads as one.
 */
export function coerceAnswerToNumber(value: AnswerValue): number | undefined {
  if (typeof value === 'number') {
    return Number.isFinite(value) ? value : undefined;
  }
  if (typeof value === 'string' && DECIMAL_NUMBER.test(value.trim())) {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : undefined;
  }
  return undefined;
}
