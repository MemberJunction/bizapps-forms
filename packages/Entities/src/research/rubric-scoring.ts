/**
 * L0 pure domain runtime for Workstream 1 — Rubric Scoring, Deterministic Numeric Rules,
 * Cohort Uniqueness Partitioning, Judge Honesty (Spearman rho), and ATS Human-Review Guardrails.
 *
 * Pure TypeScript with zero Angular or server runtime dependencies.
 */
import { UUIDsEqual } from '@memberjunction/global';

/** Origin partition of a Form Response (mirrors FormResponse.Origin CHECK constraint). */
export type FormResponseOrigin = 'Human' | 'Simulated';

/** Binding scope for a rubric attached to a form or question. */
export type FormRubricMode = 'Individual' | 'FormWide' | 'Cohort';

/** Evaluator strategy selected for a form rubric binding. */
export type FormRubricEvaluatorType = 'LLM' | 'DecisionThenLLM' | 'RuleBased' | 'FormsCohort';

/** Missing optional answer handling during weighted form score rollups. */
export type MissingAnswerPolicy = 'Exclude' | 'Zero' | 'Fail';

/** Minimum number of paired samples before flagging Spearman length correlation as actionable. */
export const MIN_SPEARMAN_SAMPLE_SIZE = 10; // Statistical floor to avoid noisy rank-correlation flags on tiny samples

/** Default Spearman |rho| threshold above which verbosity bias warrants human review (spec §3.3.4 / mockup). */
export const DEFAULT_VERBOSITY_FLAG_THRESHOLD = 0.3; // Spec threshold: flag |rho| >= 0.30 for judge calibration review

/** Deterministic numeric scoring rule ($0, zero LLM calls) for rating/numeric questions. */
export interface DeterministicNumericRule {
  /** Minimum expected raw numeric value (inclusive). */
  MinValue: number;
  /** Maximum expected raw numeric value (inclusive). */
  MaxValue: number;
  /** When false, lower numeric answers map to higher normalized scores. */
  HigherIsBetter: boolean;
  /** Optional explicit bucket overrides evaluated before linear interpolation. */
  RangePoints?: ReadonlyArray<{
    MinInclusive: number;
    MaxInclusive: number;
    NormalizedScore: number;
  }>;
}

/** Result of evaluating a deterministic choice or numeric rule. */
export interface DeterministicScoringResult {
  RawValue: number;
  NormalizedScore: number;
  Method: 'NumericRange' | 'LinearScale' | 'OptionPoints';
  CostUSD: 0;
}

/** One scoring component contributing to a weighted form rollup. */
export interface RubricScoreComponent {
  BindingID: string;
  QuestionID: string | null;
  Label: string;
  Weight: number;
  IsHidden: boolean;
  IsRequired: boolean;
  IsGate: boolean;
  GateMinimumScore: number | null;
  MissingPolicy: MissingAnswerPolicy;
  /** Evaluation execution state; Failed must never silently become 0. */
  Status: 'Scored' | 'MissingAnswer' | 'Failed' | 'NotApplicable';
  /** Normalized 0..1 score when Status === 'Scored'. */
  NormalizedScore: number | null;
}

/** Weighted form score rollup outcome. */
export interface WeightedFormScoreResult {
  NormalizedScore: number | null;
  EligibleWeightSum: number;
  Status: 'Complete' | 'Incomplete' | 'GateFailed';
  FailedRequiredBindingIDs: string[];
  FailedGateBindingIDs: string[];
  ExcludedBindingIDs: string[];
}

/** Sample pair used for judge length-vs-score honesty checks. */
export interface LengthScoreSample {
  ResponseID: string;
  WordCount: number;
  NormalizedScore: number;
}

/** Tie-aware Spearman length-vs-score diagnostic output. */
export interface JudgeHonestyMetrics {
  SampleSize: number;
  SpearmanRho: number | null;
  FlagThreshold: number;
  FlaggedForReview: boolean;
  Summary: string;
}

/** Short-strong vs long-weak challenge pair verifying anti-verbosity anchor effectiveness. */
export interface BiasChallengePair {
  PairID: string;
  ShortStrongWords: number;
  ShortStrongScore: number;
  LongWeakWords: number;
  LongWeakScore: number;
}

/** Outcome of evaluating anti-verbosity challenge pairs. */
export interface BiasChallengeReport {
  TotalPairs: number;
  PassedPairs: number;
  FailedPairIDs: string[];
  Passed: boolean;
}

/** Inputs defining an isolated Cohort Uniqueness partition (Human and Simulated never mix). */
export interface CohortPartitionInput {
  TenantKey: string;
  FormVersionID: string;
  QuestionID: string;
  WordingHash: string;
  ArmKey: string | null;
  Origin: FormResponseOrigin;
  StudyID: string | null;
  ConditionKey: string | null;
}

/** ATS / hiring workflow guardrail context. */
export interface AtsGuardrailInput {
  IsEmploymentOrAtsForm: boolean;
  Origin: FormResponseOrigin;
  RequestedAutoReject: boolean;
  RequestedHideCandidate: boolean;
}

/** Guardrail verdict for employment and ATS forms. */
export interface AtsGuardrailVerdict {
  Allowed: boolean;
  Violations: string[];
}

/**
 * Evaluates a numeric or rating answer deterministically at $0 cost (no LLM calls).
 */
export function EvaluateDeterministicNumeric(
  rawValue: number,
  rule: DeterministicNumericRule,
): DeterministicScoringResult {
  if (!Number.isFinite(rawValue)) {
    throw new Error('Numeric answer must be a finite number.');
  }
  if (rule.RangePoints && rule.RangePoints.length > 0) {
    const matched = rule.RangePoints.find(
      (bucket) => rawValue >= bucket.MinInclusive && rawValue <= bucket.MaxInclusive,
    );
    if (matched) {
      return {
        RawValue: rawValue,
        NormalizedScore: clampUnit(matched.NormalizedScore),
        Method: 'NumericRange',
        CostUSD: 0,
      };
    }
  }
  const span = rule.MaxValue - rule.MinValue;
  if (span <= 0) {
    throw new Error('Deterministic numeric rule requires MaxValue > MinValue.');
  }
  const clamped = Math.min(rule.MaxValue, Math.max(rule.MinValue, rawValue));
  const linear = (clamped - rule.MinValue) / span;
  const normalized = rule.HigherIsBetter ? linear : 1 - linear;
  return {
    RawValue: rawValue,
    NormalizedScore: round6(clampUnit(normalized)),
    Method: 'LinearScale',
    CostUSD: 0,
  };
}

/**
 * Computes the weighted overall form score across rubric & deterministic components.
 *
 * Rules (spec §3.3.2):
 * - Hidden questions never contribute.
 * - A failed required evaluation makes the rollup Incomplete (never silently zeroed).
 * - Optional unanswered questions follow MissingPolicy (Exclude, Zero, or Fail).
 * - Gate components with scores below GateMinimumScore mark the rollup GateFailed.
 */
export function ComputeWeightedFormScore(
  components: ReadonlyArray<RubricScoreComponent>,
): WeightedFormScoreResult {
  let weightedSum = 0;
  let eligibleWeightSum = 0;
  const failedRequired: string[] = [];
  const failedGates: string[] = [];
  const excluded: string[] = [];

  for (const comp of components) {
    if (comp.IsHidden || comp.Status === 'NotApplicable') {
      excluded.push(comp.BindingID);
      continue;
    }
    if (comp.Status === 'Failed') {
      if (comp.IsRequired || comp.IsGate) {
        failedRequired.push(comp.BindingID);
      } else {
        excluded.push(comp.BindingID);
      }
      continue;
    }
    if (comp.Status === 'MissingAnswer') {
      applyMissingAnswer(comp, failedRequired, excluded, (weight) => {
        eligibleWeightSum += weight;
      });
      continue;
    }
    const score = comp.NormalizedScore;
    if (score === null || !Number.isFinite(score)) {
      failedRequired.push(comp.BindingID);
      continue;
    }
    const unitScore = clampUnit(score);
    if (comp.IsGate && comp.GateMinimumScore !== null && unitScore < comp.GateMinimumScore) {
      failedGates.push(comp.BindingID);
    }
    const weight = Math.max(0, comp.Weight);
    weightedSum += unitScore * weight;
    eligibleWeightSum += weight;
  }

  if (failedRequired.length > 0) {
    return {
      NormalizedScore: null,
      EligibleWeightSum: round6(eligibleWeightSum),
      Status: 'Incomplete',
      FailedRequiredBindingIDs: failedRequired,
      FailedGateBindingIDs: failedGates,
      ExcludedBindingIDs: excluded,
    };
  }

  const normalizedScore = eligibleWeightSum > 0 ? round6(weightedSum / eligibleWeightSum) : null;
  const status: WeightedFormScoreResult['Status'] =
    failedGates.length > 0 ? 'GateFailed' : normalizedScore === null ? 'Incomplete' : 'Complete';

  return {
    NormalizedScore: normalizedScore,
    EligibleWeightSum: round6(eligibleWeightSum),
    Status: status,
    FailedRequiredBindingIDs: failedRequired,
    FailedGateBindingIDs: failedGates,
    ExcludedBindingIDs: excluded,
  };
}

function applyMissingAnswer(
  comp: RubricScoreComponent,
  failedRequired: string[],
  excluded: string[],
  addZeroWeight: (weight: number) => void,
): void {
  if (comp.MissingPolicy === 'Fail' || comp.IsRequired) {
    failedRequired.push(comp.BindingID);
  } else if (comp.MissingPolicy === 'Zero') {
    addZeroWeight(Math.max(0, comp.Weight));
  } else {
    excluded.push(comp.BindingID);
  }
}

/**
 * Computes tie-aware Spearman rank correlation (rho) between answer word count and normalized score.
 * Uses Pearson correlation over average ranks (midranks), which is exact under ties.
 */
export function ComputeSpearmanCorrelation(
  samples: ReadonlyArray<LengthScoreSample>,
  flagThreshold: number = DEFAULT_VERBOSITY_FLAG_THRESHOLD,
): JudgeHonestyMetrics {
  const valid = samples.filter(
    (s) => Number.isFinite(s.WordCount) && Number.isFinite(s.NormalizedScore),
  );
  if (valid.length < 2) {
    return {
      SampleSize: valid.length,
      SpearmanRho: null,
      FlagThreshold: flagThreshold,
      FlaggedForReview: false,
      Summary: `Insufficient samples (n = ${valid.length}) for length-vs-score correlation.`,
    };
  }
  const xRanks = averageRanks(valid.map((s) => s.WordCount));
  const yRanks = averageRanks(valid.map((s) => s.NormalizedScore));
  const rho = pearsonCorrelation(xRanks, yRanks);
  const rounded = rho === null ? null : round6(rho);
  const flagged =
    rounded !== null &&
    valid.length >= MIN_SPEARMAN_SAMPLE_SIZE &&
    Math.abs(rounded) >= flagThreshold;
  const summary =
    rounded === null
      ? `Zero variance across n = ${valid.length} samples; correlation undefined.`
      : flagged
        ? `Spearman rho = ${rounded.toFixed(2)} across n = ${valid.length} exceeds review threshold ${flagThreshold.toFixed(2)}.`
        : `Spearman rho = ${rounded.toFixed(2)} across n = ${valid.length} is within healthy bounds (< ${flagThreshold.toFixed(2)}).`;

  return {
    SampleSize: valid.length,
    SpearmanRho: rounded,
    FlagThreshold: flagThreshold,
    FlaggedForReview: flagged,
    Summary: summary,
  };
}

/**
 * Evaluates short-strong vs long-weak challenge pairs to detect verbosity bias in a judge.
 */
export function EvaluateBiasChallengePairs(
  pairs: ReadonlyArray<BiasChallengePair>,
): BiasChallengeReport {
  const failedPairIDs: string[] = [];
  for (const pair of pairs) {
    const validDirection = pair.ShortStrongWords < pair.LongWeakWords;
    const outscored = pair.ShortStrongScore > pair.LongWeakScore;
    if (!validDirection || !outscored) {
      failedPairIDs.push(pair.PairID);
    }
  }
  return {
    TotalPairs: pairs.length,
    PassedPairs: pairs.length - failedPairIDs.length,
    FailedPairIDs: failedPairIDs,
    Passed: failedPairIDs.length === 0,
  };
}

/**
 * Builds the strict Cohort Uniqueness partition key (spec §3.3.3).
 * Guarantees Human responses are compared only with Human responses, and Simulated responses
 * only with matching Simulated responses inside the same study and experimental condition.
 */
export function BuildCohortPartitionKey(input: CohortPartitionInput): string {
  const base = [
    input.TenantKey.trim().toLowerCase(),
    input.FormVersionID.trim().toLowerCase(),
    input.QuestionID.trim().toLowerCase(),
    input.WordingHash.trim().toLowerCase(),
    (input.ArmKey ?? 'default').trim().toLowerCase(),
    input.Origin,
  ];
  if (input.Origin === 'Simulated') {
    if (!input.StudyID) {
      throw new Error('Simulated cohort partition requires a StudyID.');
    }
    base.push(input.StudyID.trim().toLowerCase());
    base.push((input.ConditionKey ?? 'default').trim().toLowerCase());
  }
  return base.join('|');
}

/**
 * Enforces employment / ATS human-review guardrails (spec §3.3.4):
 * - Simulated responses are strictly prohibited in hiring workflows.
 * - Rubric scores assist human reviewers and may never auto-reject or hide candidates.
 */
export function AssertAtsHumanReviewGuardrail(input: AtsGuardrailInput): AtsGuardrailVerdict {
  if (!input.IsEmploymentOrAtsForm) {
    return { Allowed: true, Violations: [] };
  }
  const violations: string[] = [];
  if (input.Origin !== 'Human') {
    violations.push('Simulated responses are strictly excluded from hiring and ATS workflows.');
  }
  if (input.RequestedAutoReject) {
    violations.push('ATS guardrail prohibits auto-rejecting candidates based on AI rubric scores.');
  }
  if (input.RequestedHideCandidate) {
    violations.push('ATS guardrail requires every candidate to remain visible to authorized human reviewers.');
  }
  return { Allowed: violations.length === 0, Violations: violations };
}

/**
 * Returns question IDs covered by active rubric bindings so legacy `Forms: Analyze Written Responses`
 * skips them before model dispatch (spec §3.3.2).
 */
export function FilterUnboundQuestionIDs(
  questionIds: ReadonlyArray<string>,
  rubricBoundQuestionIds: ReadonlyArray<string>,
): string[] {
  return questionIds.filter(
    (qId) => !rubricBoundQuestionIds.some((boundId) => UUIDsEqual(boundId, qId)),
  );
}

/** Computes midranks (average rank for ties) for a numeric sequence. */
function averageRanks(values: ReadonlyArray<number>): number[] {
  const indexed = values.map((value, index) => ({ value, index })).sort((a, b) => a.value - b.value);
  const ranks = new Array<number>(values.length);
  let i = 0;
  while (i < indexed.length) {
    let j = i;
    while (j + 1 < indexed.length && indexed[j + 1].value === indexed[i].value) {
      j++;
    }
    const avgRank = (i + j) / 2 + 1;
    for (let k = i; k <= j; k++) {
      ranks[indexed[k].index] = avgRank;
    }
    i = j + 1;
  }
  return ranks;
}

function pearsonCorrelation(xs: ReadonlyArray<number>, ys: ReadonlyArray<number>): number | null {
  const n = xs.length;
  const meanX = xs.reduce((sum, v) => sum + v, 0) / n;
  const meanY = ys.reduce((sum, v) => sum + v, 0) / n;
  let num = 0;
  let denX = 0;
  let denY = 0;
  for (let i = 0; i < n; i++) {
    const dx = xs[i] - meanX;
    const dy = ys[i] - meanY;
    num += dx * dy;
    denX += dx * dx;
    denY += dy * dy;
  }
  if (denX === 0 || denY === 0) {
    return null;
  }
  return num / Math.sqrt(denX * denY);
}

function clampUnit(value: number): number {
  return Math.min(1, Math.max(0, value));
}

function round6(value: number): number {
  return Math.round(value * 1_000_000) / 1_000_000;
}
