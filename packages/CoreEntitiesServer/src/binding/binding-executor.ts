/**
 * Execute one entity binding for one submission: validate the configuration, decide whether this
 * submission updates an existing record or creates one, work out which fields may be written, and
 * write them.
 *
 * All the MJ I/O sits behind {@link BindingTargetGateway}. That split is not ceremony — the
 * decisions here are the ones that quietly corrupt data when they are wrong (matching the wrong
 * record, overwriting a value that should have survived, creating a duplicate person), and they
 * are the ones that are impossible to exercise thoroughly against a live database.
 *
 * Two doctrines are imported from MJ's own integration engine, where the same problem was solved
 * for external systems:
 *
 * - **A wrong match is worse than a missed match.** Creating a duplicate is untidy and fixable by
 *   a human; writing one person's answers onto another person's record is neither. Every rule
 *   below that looks over-cautious is paying for that asymmetry.
 * - **Absence must be proven, never inferred.** A lookup that FAILED is not a lookup that found
 *   nothing, so a failed match surfaces as a retryable error rather than falling through to
 *   "create" — otherwise a transient database blip silently duplicates every record it touches.
 */
import { LogError } from '@memberjunction/core';
import {
  answerColumnFor,
  dateAnswerText,
  BindingConfigError,
  isFileAnswer,
  planMerge,
  resolveMappedValues,
  type CanonicalAnswers,
  type CanonicalAnswerValue,
  type FormQuestionType,
  type FieldMappings,
  type IdentityNormalization,
  type IdentityRule,
  type JSONValue,
  type MergePolicy,
} from '@mj-biz-apps/forms-entities';

/**
 * Whether a failure is the form's fault or this submission's.
 *
 * A `config` failure is broken for EVERY submission and needs an author; a `candidate` failure is
 * about this one response. Keeping them apart stops a mistyped column name from being reported as
 * though the respondent had done something wrong — and stops a genuinely per-response problem from
 * being escalated as an outage.
 */
export type BindingFailureScope = 'config' | 'candidate';

/** What the binding did. */
export type BindingOutcomeKind = 'Created' | 'Merged' | 'Unchanged' | 'Skipped';

export interface BindingOutcome {  // case-violation-ok-legacy-back-compat: Legacy exported type contract (>14d) — renaming breaks consumers
  kind: BindingOutcomeKind;
  /**
   * The record written or matched. On a `Skipped` outcome it is set only when a record MATCHED but
   * was deliberately not written (an unverified respondent; see `respondentVerified`).
   */
  targetRecordId: string | null;
  writtenFields: string[];
  /** Why nothing was written, when kind is `Skipped`. */
  skipReason?: string;
}

export interface BindingFailure {  // case-violation-ok-legacy-back-compat: Legacy exported type contract (>14d) — renaming breaks consumers
  scope: BindingFailureScope;
  /** Only a retryable failure is worth another run of the outbox event that ran it. */
  retryable: boolean;
  message: string;
}

export type BindingResult = { ok: true; outcome: BindingOutcome } | { ok: false; failure: BindingFailure };  // case-violation-ok-legacy-back-compat: Legacy exported type contract (>14d) — renaming breaks consumers

/**
 * Narrow a result to its failure branch.
 *
 * A type guard rather than a bare `if (!result.ok)` because forms-server, which calls this, compiles
 * without `strict`, and outside strict mode TypeScript does not narrow a discriminated union through
 * a negated boolean discriminant — so the obvious spelling reads as an error at the call site. The
 * guard states the relationship explicitly and works either way.
 */
export function bindingFailed(result: BindingResult): result is { ok: false; failure: BindingFailure } {  // case-violation-ok-legacy-back-compat: Legacy public API (>14d) — preserved for backwards compatibility
  return !result.ok;
}

/** One identity criterion, already resolved to the value being matched on. */
export interface MatchCriterion {  // case-violation-ok-legacy-back-compat: Legacy exported type contract (>14d) — renaming breaks consumers
  field: string;
  value: string;
  normalize: IdentityNormalization;
}

export interface MatchQuery {  // case-violation-ok-legacy-back-compat: Legacy exported type contract (>14d) — renaming breaks consumers
  entityName: string;
  criteria: MatchCriterion[];
}

export interface MatchedRecord {  // case-violation-ok-legacy-back-compat: Legacy exported type contract (>14d) — renaming breaks consumers
  recordId: string;
  /** The matched record's current field values, for the merge planner to compare against. */
  values: ReadonlyMap<string, unknown>;
  /** True when the criteria matched more than one record; this is the oldest of them. */
  multipleFound: boolean;
}

/** What this binding's identity mode needs to be able to do to the target entity. */
export interface EntityCapability {  // case-violation-ok-legacy-back-compat: Legacy exported type contract (>14d) — renaming breaks consumers
  create: boolean;
  update: boolean;
}

/** A prior execution of this binding for this response, if there was one. */
export interface PriorBindingOutcome {  // case-violation-ok-legacy-back-compat: Legacy exported type contract (>14d) — renaming breaks consumers
  kind: BindingOutcomeKind;
  targetRecordId: string | null;
  writtenFields: string[];
}

/** Everything the executor needs from MemberJunction, and nothing it does not. */
export interface BindingTargetGateway {  // case-violation-ok-legacy-back-compat: Legacy exported type contract (>14d) — renaming breaks consumers
  /**
   * What this binding already did for this response, or null if it has not run.
   *
   * Optional so a caller that has no ledger — a dry-run preview, a test — needs no stub. When
   * present it turns a re-drive into a no-op read instead of a full identity lookup and merge
   * against a live record.
   */
  findPriorOutcome?(responseId: string): Promise<PriorBindingOutcome | null>;
  /** The writable shape of the target entity, or null when it does not resolve. */
  describeEntity(entityName: string, needs: EntityCapability): Promise<TargetFields | null>;
  /** Oldest matching record, or null when none matched. Rejects when the lookup itself fails. */
  findMatch(query: MatchQuery): Promise<MatchedRecord | null>;
  /** Create (recordId null) or update a record; returns the primary key written. */
  writeRecord(
    entityName: string,
    recordId: string | null,
    values: ReadonlyMap<string, CanonicalAnswerValue>,
  ): Promise<string>;
}

/**
 * What the executor needs to know about the target entity's fields.
 *
 * `temporal` exists because a date-column ANSWER has two correct spellings and only the target
 * column can say which: an instant for a real datetime field, the respondent's own reading for a
 * string one. Without it a `Time` answer mapped onto an `nvarchar` persisted
 * `1970-01-01T14:30:00.000Z` — the "1970" the rest of #116 removed, written into data rather than
 * merely displayed — and converting unconditionally instead would send `'14:30'` at a datetime
 * column, which is `new Date('14:30')` and the original bug one layer down.
 */
export interface TargetFields {  // case-violation-ok-legacy-back-compat: Legacy exported type contract (>14d) — renaming breaks consumers
  /** Field names that exist on the entity and can be written. */
  names: ReadonlySet<string>;
  /** Of those, the ones whose column holds a date/time, where an instant is the right shape. */
  temporal: ReadonlySet<string>;
}

export interface BindingConfig {  // case-violation-ok-legacy-back-compat: Legacy exported type contract (>14d) — renaming breaks consumers
  targetEntityName: string;
  fieldMappings: FieldMappings;
  identityRule: IdentityRule;
  mergePolicy: MergePolicy;
}

export interface ExecuteBindingInput {  // case-violation-ok-legacy-back-compat: Legacy exported type contract (>14d) — renaming breaks consumers
  config: BindingConfig;
  answers: CanonicalAnswers;
  /** The response being bound. Enables the idempotent short-circuit when the gateway supports it. */
  responseId?: string;
  /** Ignore a prior outcome and execute anyway — a deliberate re-drive, not a retry. */
  force?: boolean;
  gateway: BindingTargetGateway;
  /**
   * Entities this deployment permits bindings to write. Null disables the check.
   *
   * A form author with builder rights must not thereby be able to write any entity the service
   * principal can reach; the principal's own grants are the hard ceiling and this keeps authoring
   * honest inside it.
   */
  allowedEntities: ReadonlySet<string> | null;
  /**
   * Permit mapping a FileUpload answer onto a target field.
   *
   * Off by default and intended to stay off until upload provenance is verifiable. It exists as a
   * parameter rather than a constant so the check has a single, greppable switch to flip when the
   * provenance ledger lands, instead of the guard being deleted from the middle of the executor and
   * nobody noticing what it protected.
   */
  allowFileAnswers?: boolean;
  /**
   * The type of each question the mapping may read, keyed by question id.
   *
   * Optional, and its absence means "write what `collapseAnswer` gave you" — the behaviour before
   * this existed — so a caller that cannot say stays correct rather than guessing. Both real
   * callers can say: the automation dispatcher holds the published definition, and the binding
   * Action holds `AnswerWithType`.
   */
  questionTypes?: ReadonlyMap<string, FormQuestionType>;
  /**
   * Whether the person who answered is proven to be who their answers say (#303 §6).
   *
   * Required, so every caller states it rather than inheriting a default. `false` means a match may
   * be FOUND — so no duplicate is created — but never WRITTEN: the outcome is `Skipped` with the
   * matched record's id, and the caller's ledger row records that match. Typing someone's email
   * into a public link must not be a way to overwrite their record. Nothing can be `true` until a
   * verified-recipient session exists (#137).
   */
  respondentVerified: boolean;
}

/** Target fields whose value came from a file answer. */
function fileAnswerTargets(values: ReadonlyMap<string, CanonicalAnswerValue>): string[] {
  return [...values].filter(([, value]) => isFileAnswer(value)).map(([field]) => field);
}

function fail(scope: BindingFailureScope, retryable: boolean, message: string): BindingResult {
  return { ok: false, failure: { scope, retryable, message } };
}

/**
 * A record matched, and nothing was written to it because the respondent is not verified. `Skipped`
 * (the ledger's Outcome has no fourth value, and this adds no schema) WITH the matched id, which is
 * what distinguishes it from every other skip: those matched nothing.
 */
function matchedNotWritten(recordId: string): BindingResult {
  return {
    ok: true,
    outcome: {
      kind: 'Skipped',
      targetRecordId: recordId,
      writtenFields: [],
      skipReason: `Matched record ${recordId}, but the respondent's identity is not verified, so nothing was written to it.`,
    },
  };
}

function skipped(reason: string): BindingResult {
  return { ok: true, outcome: { kind: 'Skipped', targetRecordId: null, writtenFields: [], skipReason: reason } };
}

/** Execute the binding. Never throws for an expected failure — the result carries it. */
export async function executeBinding(input: ExecuteBindingInput): Promise<BindingResult> {  // case-violation-ok-legacy-back-compat: Legacy public API (>14d) — preserved for backwards compatibility
  const { config, gateway } = input;

  if (input.allowedEntities && !input.allowedEntities.has(config.targetEntityName)) {
    return fail(
      'config',
      false,
      `Entity "${config.targetEntityName}" is not on this deployment's binding allow-list.`,
    );
  }

  // Already done. The unique index on (BindingID, FormResponseID) means a second execution cannot
  // produce a second record, and identity matching means it would converge on the same row anyway
  // — so this is not what makes re-running safe. It makes re-running CHEAP, and it makes the
  // reported outcome stable: without it a re-run of the same outbox event re-drives a succeeded binding and
  // reports `Unchanged` where the ledger says `Created`, which reads like the record was lost.
  if (input.responseId && !input.force && gateway.findPriorOutcome) {
    try {
      const prior = await gateway.findPriorOutcome(input.responseId);
      if (prior) {
        return { ok: true, outcome: { ...prior } };
      }
    } catch (error) {
      // A ledger read failure must not block the binding: the write path is idempotent without it.
      LogError(`Forms binding: prior-outcome lookup failed, executing anyway: ${messageOf(error)}`);
    }
  }

  const needs = capabilityFor(config.identityRule.mode);
  let writableFields: TargetFields | null;
  try {
    writableFields = await gateway.describeEntity(config.targetEntityName, needs);
  } catch (error) {
    return fail('config', true, `Could not read metadata for "${config.targetEntityName}": ${messageOf(error)}`);
  }
  if (!writableFields) {
    return fail('config', false, `Entity "${config.targetEntityName}" does not exist or is not writable.`);
  }

  const unwritable = unwritableTargets(config, writableFields.names);
  if (unwritable.length > 0) {
    // Reported together rather than one per run: BaseEntity.Set silently ignores a field that does
    // not exist, so an unchecked mapping loses data with no error at all, and fixing them one
    // failed submission at a time is how you spend a week on a five-minute problem.
    return fail(
      'config',
      false,
      `Binding targets fields that do not exist or cannot be written on "${config.targetEntityName}": ${unwritable.join(', ')}.`,
    );
  }

  const unmappedIdentity = unmappedIdentityFields(config);
  if (unmappedIdentity.length > 0) {
    // Without this, the mistake is invisible in the worst way: the identity value is never
    // produced, so `resolveIdentity` reports "this respondent left it blank" and skips — for
    // EVERY submission, forever, while looking like ordinary per-respondent data quality. It also
    // means a created record would not carry the value later lookups match on, so the binding
    // would create a fresh duplicate every single time.
    return fail(
      'config',
      false,
      `Identity field(s) ${unmappedIdentity.join(', ')} are not mapped, so no submission can ever supply them.`,
    );
  }

  const resolved = resolveMappedValues(config.fieldMappings, input.answers);
  readDateAnswersForTarget(resolved.values, config, writableFields, input.questionTypes);
  if (resolved.missingRequired.length > 0) {
    return fail('candidate', false, `Submission is missing required value(s): ${resolved.missingRequired.join(', ')}.`);
  }

  const fileTargets = fileAnswerTargets(resolved.values);
  if (fileTargets.length > 0 && !input.allowFileAnswers) {
    // ENFORCED, not documented. `__mj.File` rows carry no owner column and no row-level security,
    // so the foreign key on a submitted fileId proves the file EXISTS, not that this respondent
    // uploaded it. Copying one onto a business record that other users can read turns "a
    // respondent can name any file" into cross-tenant disclosure. Until upload provenance can be
    // verified (F-SEC-1), the mapping is refused rather than trusted — a comment would not have
    // stopped a hand-written mapping, and the builder's picker only narrows the accident, not the
    // attack.
    return fail(
      'config',
      false,
      `Mapping a file answer to ${fileTargets.join(', ')} is not permitted yet: an uploaded file's ` +
        `provenance cannot be verified, so it must not be written onto a record other users can read.`,
    );
  }
  narrowObjectValues(resolved.values);

  for (const scope of config.identityRule.scope ?? []) {
    resolved.values.set(scope.targetField, scope.value);
  }

  const match = await resolveIdentity(config, resolved.values, gateway);
  if ('failure' in match) {
    return match.result;
  }
  if (match.existing && !input.respondentVerified) {
    // Before the merge plan, not after it: an unverified match writes NOTHING to the record —
    // neither a merge nor the "Unchanged" that would still let a caller attach this response's
    // files to it.
    return matchedNotWritten(match.existing.recordId);
  }

  // Scope fields identify the record every bit as much as the match fields do — they are what
  // keeps one tenant's submission from landing on another's record — so they are stamped on create
  // and never rewritten on update.
  const identityFields = [
    ...(config.identityRule.match ?? []).map((m) => m.targetField),
    ...(config.identityRule.scope ?? []).map((s) => s.targetField),
  ];
  const plan = planMerge({
    mapped: resolved.values,
    existing: match.existing?.values ?? null,
    policy: config.mergePolicy,
    identityFields,
  });

  if (plan.size === 0) {
    // Nothing to write, on either path. On update, saving anyway would stamp __mj_UpdatedAt and
    // fabricate a record-change row, turning every replay into an apparent edit. On CREATE it is
    // worse: it would insert a record with no values at all — a blank row that satisfies no
    // lookup, that a NOT NULL column may reject as a mysterious write failure, and that nothing
    // downstream can tell from a real one.
    return match.existing
      ? { ok: true, outcome: { kind: 'Unchanged', targetRecordId: match.existing.recordId, writtenFields: [] } }
      : skipped('Submission supplied no values to write.');
  }

  try {
    const recordId = await gateway.writeRecord(config.targetEntityName, match.existing?.recordId ?? null, plan);
    return {
      ok: true,
      outcome: {
        kind: match.existing ? 'Merged' : 'Created',
        targetRecordId: recordId,
        writtenFields: [...plan.keys()],
      },
    };
  } catch (error) {
    // Not retryable: a Save() the entity layer refuses (validation, permission) refuses it the same way every attempt.
    return fail('candidate', false, `Writing to "${config.targetEntityName}" failed: ${messageOf(error)}`);
  }
}

/** What each identity mode can do to the target: `MatchThenCreate` is the only one that does both. */
function capabilityFor(mode: BindingConfig['identityRule']['mode']): EntityCapability {
  return {
    create: mode === 'AlwaysCreate' || mode === 'MatchThenCreate',
    update: mode === 'MatchOrSkip' || mode === 'MatchThenCreate',
  };
}

/**
 * Reduce object-shaped answers to something a database column can hold.
 *
 * Two answer types collapse to objects rather than scalars: a file answer is `{ fileId }` (wrapped
 * so a file stays distinguishable from a text answer that merely looks like a GUID) and a
 * multi-select is an array. Passed through untouched, both reach `BaseEntity.Set` as objects and
 * are stringified by the driver into `[object Object]` — a write that succeeds, corrupts the
 * column, and reports success.
 *
 * A file becomes its bare GUID, which is what a `File` foreign-key column wants.
 *
 * NOTE: before this path is wired into the submit pipeline, a file answer must first clear the
 * upload-provenance check (F-SEC-1). `__mj.File` rows carry no owner, so a respondent can submit
 * any file's GUID; copying one onto a business record that other users can read turns that into
 * cross-tenant file disclosure. Unwrapping here is necessary and not sufficient.
 */
function narrowObjectValues(values: Map<string, CanonicalAnswerValue>): void {
  for (const [field, value] of values) {
    if (isFileAnswer(value)) {
      values.set(field, value.fileId);
    } else if (value !== null && typeof value === 'object') {
      values.set(field, JSON.stringify(value));
    }
  }
}

/**
 * Identity match fields that no mapping produces.
 *
 * Scope fields are exempt: they carry their own literal value in the rule, so they need no mapping.
 */
function unmappedIdentityFields(config: BindingConfig): string[] {
  const mapped = new Set(config.fieldMappings.fields.map((f) => f.targetField.toLowerCase()));
  return (config.identityRule.match ?? [])
    .map((m) => m.targetField)
    .filter((field) => !mapped.has(field.toLowerCase()));
}

/**
 * Rewrite each mapped date-column answer into the spelling its TARGET field can hold.
 *
 * `collapseAnswer` hands on the stored instant, which is right for a datetime column and wrong for
 * every other kind — see {@link TargetFields}. Only a mapping whose source is a question of a
 * date-column type and whose target is NOT temporal is touched; everything else is left exactly as
 * the collapse produced it, including when the caller supplied no question types.
 */
function readDateAnswersForTarget(
  values: Map<string, CanonicalAnswerValue>,
  config: BindingConfig,
  target: TargetFields,
  questionTypes: ReadonlyMap<string, FormQuestionType> | undefined,
): void {
  if (!questionTypes) {
    return;
  }
  const types = new Map([...questionTypes].map(([id, type]) => [id.toLowerCase(), type]));
  const temporal = new Set([...target.temporal].map((f) => f.toLowerCase()));
  for (const field of config.fieldMappings.fields) {
    if (field.source.kind !== 'question' || temporal.has(field.targetField.toLowerCase())) {
      continue;
    }
    const type = types.get(field.source.questionId.toLowerCase());
    if (!type || answerColumnFor(type) !== 'date') {
      continue;
    }
    const value = values.get(field.targetField);
    if (typeof value !== 'string') {
      continue;
    }
    const instant = new Date(value);
    if (!Number.isNaN(instant.getTime())) {
      values.set(field.targetField, dateAnswerText(type, instant));
    }
  }
}

/** Target fields the mapping and the identity scope want to write but the entity will not accept. */
function unwritableTargets(config: BindingConfig, writableFields: ReadonlySet<string>): string[] {
  const lowered = new Set([...writableFields].map((f) => f.toLowerCase()));
  const wanted = [
    ...config.fieldMappings.fields.map((f) => f.targetField),
    ...(config.identityRule.match ?? []).map((m) => m.targetField),
    ...(config.identityRule.scope ?? []).map((s) => s.targetField),
  ];
  return [...new Set(wanted)].filter((field) => !lowered.has(field.toLowerCase()));
}

type IdentityResolution = { existing: MatchedRecord | null } | { failure: true; result: BindingResult };

/** Decide which record this submission belongs to, per the configured mode. */
async function resolveIdentity(
  config: BindingConfig,
  values: ReadonlyMap<string, CanonicalAnswerValue>,
  gateway: BindingTargetGateway,
): Promise<IdentityResolution> {
  const rule = config.identityRule;
  if (rule.mode === 'AlwaysCreate') {
    return { existing: null };
  }

  const criteria: MatchCriterion[] = [];
  for (const field of rule.match ?? []) {
    const value = values.get(field.targetField);
    if (value === undefined || value === null || String(value).trim() === '') {
      // Refusing to create without an identity value is Caliber's ruling, adopted deliberately: an
      // unbound submission is recoverable — the answers are still recorded and a human or a later
      // re-run can attach them — while a duplicate person created because we had nothing to match
      // on has to be merged by hand, if anyone ever notices.
      return {
        failure: true,
        result:
          rule.onMissingIdentityValue === 'Fail'
            ? fail('candidate', false, `No value for identity field "${field.targetField}".`)
            : skipped(`No value for identity field "${field.targetField}".`),
      };
    }
    criteria.push({ field: field.targetField, value: String(value), normalize: field.normalize ?? 'ExactMatch' });
  }
  for (const scope of rule.scope ?? []) {
    criteria.push({ field: scope.targetField, value: scope.value, normalize: 'ExactMatch' });
  }

  let matched: MatchedRecord | null;
  try {
    matched = await gateway.findMatch({ entityName: config.targetEntityName, criteria });
  } catch (error) {
    // Retryable, and emphatically NOT treated as "no match": a failed read that fell through to
    // create would duplicate a record every time the database hiccuped.
    return { failure: true, result: fail('candidate', true, `Identity lookup failed: ${messageOf(error)}`) };
  }

  if (matched?.multipleFound && rule.onMultipleMatch === 'Fail') {
    return {
      failure: true,
      result: fail('candidate', false, 'Identity matched more than one record.'),
    };
  }
  if (!matched && rule.mode === 'MatchOrSkip') {
    return { failure: true, result: skipped('No existing record matched, and this binding does not create.') };
  }
  return { existing: matched };
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/**
 * Parse the three authored config blobs.
 *
 * Throws {@link BindingConfigError} on anything malformed — the caller records it as a
 * config-scoped, non-retryable failure. Throwing rather than returning a result union because
 * every one of these is the same kind of problem (an author wrote something this code cannot
 * understand) and there is nothing partial to hand back.
 */
export function parseBindingConfig(  // case-violation-ok-legacy-back-compat: Legacy public API (>14d) — preserved for backwards compatibility
  targetEntityName: string,
  raw: { fieldMappings: string | null; identityRule: string | null; mergePolicy: string | null },
  parsers: {
    fieldMappings: (v: JSONValue | null) => FieldMappings;
    identityRule: (v: JSONValue | null) => IdentityRule;
    mergePolicy: (v: JSONValue | null) => MergePolicy;
  },
): BindingConfig {
  return {
    targetEntityName,
    fieldMappings: parsers.fieldMappings(jsonOrNull(raw.fieldMappings)),
    identityRule: parsers.identityRule(jsonOrNull(raw.identityRule)),
    mergePolicy: parsers.mergePolicy(jsonOrNull(raw.mergePolicy)),
  };
}

function jsonOrNull(raw: string | null): JSONValue | null {
  if (raw === null || raw.trim() === '') {
    return null;
  }
  return JSON.parse(raw) as JSONValue;
}
