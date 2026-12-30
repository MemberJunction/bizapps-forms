/**
 * Workstream 1 — Server Rubric Scoring Engine for MJ Forms (spec §3.3.2 & §3.3.4).
 *
 * Orchestrates:
 * - Deterministic choice and numeric-range scoring at $0 (zero LLM calls).
 * - LLM / DecisionThenLLM evaluation through MJ Core's RubricEngine bridge,
 *   including `SupersedesEvaluationID` when a submission revision updates a prior score.
 * - Fail-loud verification of persisted evaluation status (never silently marks failed saves as 0 or success).
 * - Weighted form score rollup honoring hidden questions, gates, and missing-answer policies.
 * - ATS / employment human-review guardrail enforcement.
 */
import { BaseSingleton, UUIDsEqual } from '@memberjunction/global';
import type { UserInfo } from '@memberjunction/core';
import {
  AssertAtsHumanReviewGuardrail,
  ComputeSpearmanCorrelation,
  ComputeWeightedFormScore,
  EvaluateBiasChallengePairs,
  EvaluateDeterministicNumeric,
  type BiasChallengePair,
  type BiasChallengeReport,
  type DeterministicNumericRule,
  type FormResponseOrigin,
  type FormRubricEvaluatorType,
  type FormRubricMode,
  type JudgeHonestyMetrics,
  type LengthScoreSample,
  type MissingAnswerPolicy,
  type RubricScoreComponent,
  type WeightedFormScoreResult,
} from '@mj-biz-apps/forms-entities';

/** One frozen rubric binding attached to a published form version. */
export interface FormRubricBindingSpec {
  BindingID: string;
  FormID: string;
  FormVersionID: string;
  /** Null for form-wide rubrics; question UUID for question-level rubrics. */
  QuestionID: string | null;
  Label: string;
  RubricVersionID: string | null;
  Mode: FormRubricMode;
  EvaluatorType: FormRubricEvaluatorType;
  Weight: number;
  IsRequired: boolean;
  IsGate: boolean;
  GateMinimumScore: number | null;
  MissingPolicy: MissingAnswerPolicy;
  NumericRule?: DeterministicNumericRule | null;
  OptionPoints?: Record<string, number> | null;
  MaxOptionPoints?: number | null;
}

/** One answer row supplied to the rubric scorer. */
export interface ScorableResponseAnswer {
  AnswerID: string;
  QuestionID: string;
  QuestionPrompt: string;
  TextValue: string | null;
  NumericValue: number | null;
  SelectedValues: string[];
  IsHidden: boolean;
}

/** Request to score a completed FormResponse across all attached bindings. */
export interface ScoreFormResponseRequest {
  FormID: string;
  FormVersionID: string;
  ResponseID: string;
  SubmissionRevision: number;
  Origin: FormResponseOrigin;
  IsEmploymentOrAtsForm: boolean;
  RequestedAutoReject?: boolean;
  RequestedHideCandidate?: boolean;
  Bindings: ReadonlyArray<FormRubricBindingSpec>;
  Answers: ReadonlyArray<ScorableResponseAnswer>;
  /** Prior Submitted evaluation IDs keyed by BindingID for revision supersession. */
  PriorEvaluationIDsByBinding?: Readonly<Record<string, string>>;
}

/** Output of executing one binding against a response or answer. */
export interface BindingExecutionOutcome {
  BindingID: string;
  QuestionID: string | null;
  EvaluatorType: FormRubricEvaluatorType;
  Status: 'Scored' | 'MissingAnswer' | 'Failed' | 'NotApplicable';
  NormalizedScore: number | null;
  EvaluationID: string | null;
  SupersededEvaluationID: string | null;
  CostUSD: number;
  ErrorMessage: string | null;
}

/** Complete scoring result for one submission revision. */
export interface ScoreFormResponseResult {
  ResponseID: string;
  SubmissionRevision: number;
  Success: boolean;
  Outcomes: BindingExecutionOutcome[];
  Rollup: WeightedFormScoreResult;
  TotalCostUSD: number;
  Errors: string[];
}

/** Bridge to MJ Core's RubricEngine (`EvaluateRecord`) — injected for clean testability and strict separation. */
export interface IRubricCoreBridge {
  EvaluateAndVerifySubmitted(
    input: {
      RubricVersionID: string;
      SubjectEntityName: string;
      SubjectRecordID: string;
      ContextEntityName: string;
      ContextRecordID: string;
      Evaluator: string;
      ContentText: string;
      SupersedesEvaluationID: string | null;
    },
    contextUser: UserInfo,
  ): Promise<{
    EvaluationID: string;
    VerifiedStatus: 'Submitted' | 'Failed' | 'Draft';
    NormalizedScore: number | null;
    CostUSD: number;
    ErrorMessage?: string | null;
  }>;
}

export class FormRubricScoringEngine extends BaseSingleton<FormRubricScoringEngine> {
  public static get Instance(): FormRubricScoringEngine {
    return super.getInstance<FormRubricScoringEngine>();
  }

  /**
   * Executes every attached rubric binding for a completed response (Human or Simulated),
   * enforces ATS guardrails, supersedes prior evaluations on edited revisions, verifies durable
   * commit status, and returns the weighted overall form score.
   */
  public async ScoreResponse(
    request: ScoreFormResponseRequest,
    bridge: IRubricCoreBridge,
    contextUser: UserInfo,
  ): Promise<ScoreFormResponseResult> {
    const atsVerdict = AssertAtsHumanReviewGuardrail({
      IsEmploymentOrAtsForm: request.IsEmploymentOrAtsForm,
      Origin: request.Origin,
      RequestedAutoReject: Boolean(request.RequestedAutoReject),
      RequestedHideCandidate: Boolean(request.RequestedHideCandidate),
    });
    if (!atsVerdict.Allowed) {
      return {
        ResponseID: request.ResponseID,
        SubmissionRevision: request.SubmissionRevision,
        Success: false,
        Outcomes: [],
        Rollup: {
          NormalizedScore: null,
          EligibleWeightSum: 0,
          Status: 'Incomplete',
          FailedRequiredBindingIDs: [],
          FailedGateBindingIDs: [],
          ExcludedBindingIDs: [],
        },
        TotalCostUSD: 0,
        Errors: atsVerdict.Violations,
      };
    }

    const outcomes: BindingExecutionOutcome[] = [];
    const errors: string[] = [];
    let totalCost = 0;

    for (const binding of request.Bindings) {
      if (binding.Mode === 'Cohort') {
        // Cohort uniqueness runs asynchronously in batch refresh (`FormsCohortUniquenessEngine`).
        continue;
      }
      const outcome = await this.evaluateBinding(request, binding, bridge, contextUser);
      outcomes.push(outcome);
      totalCost += outcome.CostUSD;
      if (outcome.Status === 'Failed' && outcome.ErrorMessage) {
        errors.push(`${binding.Label}: ${outcome.ErrorMessage}`);
      }
    }

    const components = this.buildRollupComponents(request, outcomes);
    const rollup = ComputeWeightedFormScore(components);

    return {
      ResponseID: request.ResponseID,
      SubmissionRevision: request.SubmissionRevision,
      Success: errors.length === 0 && rollup.FailedRequiredBindingIDs.length === 0,
      Outcomes: outcomes,
      Rollup: rollup,
      TotalCostUSD: Math.round(totalCost * 1_000_000) / 1_000_000,
      Errors: errors,
    };
  }

  /** Computes tie-aware Spearman length-vs-score honesty diagnostics across scored responses. */
  public ComputeJudgeHonesty(samples: ReadonlyArray<LengthScoreSample>): JudgeHonestyMetrics {
    return ComputeSpearmanCorrelation(samples);
  }

  /** Evaluates short-strong vs long-weak anti-verbosity challenge pairs. */
  public EvaluateBiasChallenges(pairs: ReadonlyArray<BiasChallengePair>): BiasChallengeReport {
    return EvaluateBiasChallengePairs(pairs);
  }

  private async evaluateBinding(
    request: ScoreFormResponseRequest,
    binding: FormRubricBindingSpec,
    bridge: IRubricCoreBridge,
    contextUser: UserInfo,
  ): Promise<BindingExecutionOutcome> {
    const answer = binding.QuestionID
      ? request.Answers.find((a) => UUIDsEqual(a.QuestionID, binding.QuestionID))
      : undefined;

    if (binding.QuestionID && answer?.IsHidden) {
      return emptyOutcome(binding, 'NotApplicable');
    }
    if (binding.EvaluatorType === 'RuleBased') {
      return this.scoreDeterministic(binding, answer);
    }
    return this.scoreWithCoreRubric(request, binding, answer, bridge, contextUser);
  }

  private scoreDeterministic(
    binding: FormRubricBindingSpec,
    answer: ScorableResponseAnswer | undefined,
  ): BindingExecutionOutcome {
    if (!answer) {
      return emptyOutcome(binding, 'MissingAnswer');
    }
    if (binding.NumericRule && answer.NumericValue !== null && answer.NumericValue !== undefined) {
      const result = EvaluateDeterministicNumeric(answer.NumericValue, binding.NumericRule);
      return {
        BindingID: binding.BindingID,
        QuestionID: binding.QuestionID,
        EvaluatorType: 'RuleBased',
        Status: 'Scored',
        NormalizedScore: result.NormalizedScore,
        EvaluationID: null,
        SupersededEvaluationID: null,
        CostUSD: 0,
        ErrorMessage: null,
      };
    }
    if (binding.OptionPoints && answer.SelectedValues.length > 0) {
      const rawPoints = answer.SelectedValues.reduce((sum, val) => {
        const pts = Object.prototype.hasOwnProperty.call(binding.OptionPoints, val)
          ? binding.OptionPoints![val]
          : 0;
        return sum + (Number.isFinite(pts) ? pts : 0);
      }, 0);
      const maxPts = binding.MaxOptionPoints ?? Math.max(...Object.values(binding.OptionPoints), 1);
      const normalized = maxPts > 0 ? Math.min(1, Math.max(0, rawPoints / maxPts)) : 0;
      return {
        BindingID: binding.BindingID,
        QuestionID: binding.QuestionID,
        EvaluatorType: 'RuleBased',
        Status: 'Scored',
        NormalizedScore: Math.round(normalized * 1_000_000) / 1_000_000,
        EvaluationID: null,
        SupersededEvaluationID: null,
        CostUSD: 0,
        ErrorMessage: null,
      };
    }
    return emptyOutcome(binding, 'MissingAnswer');
  }

  private async scoreWithCoreRubric(
    request: ScoreFormResponseRequest,
    binding: FormRubricBindingSpec,
    answer: ScorableResponseAnswer | undefined,
    bridge: IRubricCoreBridge,
    contextUser: UserInfo,
  ): Promise<BindingExecutionOutcome> {
    if (!binding.RubricVersionID) {
      return failedOutcome(binding, 'Binding is missing a pinned published RubricVersionID.');
    }
    const isFormWide = binding.Mode === 'FormWide' || !binding.QuestionID;
    if (!isFormWide && (!answer || !answer.TextValue?.trim())) {
      return emptyOutcome(binding, 'MissingAnswer');
    }

    const subjectEntityName = isFormWide
      ? 'MJ_BizApps_Forms: Form Responses'
      : 'MJ_BizApps_Forms: Form Response Answers';
    const subjectRecordId = isFormWide ? request.ResponseID : answer!.AnswerID;
    const contentText = isFormWide
      ? formatFormWideSubject(request.Answers)
      : `Question: ${answer!.QuestionPrompt}\nAnswer: ${answer!.TextValue ?? ''}`;
    const priorEvalId = request.PriorEvaluationIDsByBinding?.[binding.BindingID] ?? null;

    try {
      const evalResult = await bridge.EvaluateAndVerifySubmitted(
        {
          RubricVersionID: binding.RubricVersionID,
          SubjectEntityName: subjectEntityName,
          SubjectRecordID: subjectRecordId,
          ContextEntityName: 'MJ_BizApps_Forms: Form Versions',
          ContextRecordID: request.FormVersionID,
          Evaluator: binding.EvaluatorType === 'DecisionThenLLM' ? 'DecisionThenLLM' : 'LLM',
          ContentText: contentText,
          SupersedesEvaluationID: priorEvalId,
        },
        contextUser,
      );
      if (evalResult.VerifiedStatus !== 'Submitted') {
        return failedOutcome(
          binding,
          evalResult.ErrorMessage ||
            `Evaluation ${evalResult.EvaluationID} did not reach Submitted status (observed ${evalResult.VerifiedStatus}).`,
        );
      }
      return {
        BindingID: binding.BindingID,
        QuestionID: binding.QuestionID,
        EvaluatorType: binding.EvaluatorType,
        Status: 'Scored',
        NormalizedScore: evalResult.NormalizedScore,
        EvaluationID: evalResult.EvaluationID,
        SupersededEvaluationID: priorEvalId,
        CostUSD: evalResult.CostUSD,
        ErrorMessage: null,
      };
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      return failedOutcome(binding, message);
    }
  }

  private buildRollupComponents(
    request: ScoreFormResponseRequest,
    outcomes: ReadonlyArray<BindingExecutionOutcome>,
  ): RubricScoreComponent[] {
    return outcomes.map((outcome) => {
      const binding = request.Bindings.find((b) => b.BindingID === outcome.BindingID)!;
      const answer = binding.QuestionID
        ? request.Answers.find((a) => UUIDsEqual(a.QuestionID, binding.QuestionID))
        : undefined;
      return {
        BindingID: binding.BindingID,
        QuestionID: binding.QuestionID,
        Label: binding.Label,
        Weight: binding.Weight,
        IsHidden: Boolean(answer?.IsHidden),
        IsRequired: binding.IsRequired,
        IsGate: binding.IsGate,
        GateMinimumScore: binding.GateMinimumScore,
        MissingPolicy: binding.MissingPolicy,
        Status: outcome.Status,
        NormalizedScore: outcome.NormalizedScore,
      };
    });
  }
}

function emptyOutcome(
  binding: FormRubricBindingSpec,
  status: 'MissingAnswer' | 'NotApplicable',
): BindingExecutionOutcome {
  return {
    BindingID: binding.BindingID,
    QuestionID: binding.QuestionID,
    EvaluatorType: binding.EvaluatorType,
    Status: status,
    NormalizedScore: null,
    EvaluationID: null,
    SupersededEvaluationID: null,
    CostUSD: 0,
    ErrorMessage: null,
  };
}

function failedOutcome(binding: FormRubricBindingSpec, errorMessage: string): BindingExecutionOutcome {
  return {
    BindingID: binding.BindingID,
    QuestionID: binding.QuestionID,
    EvaluatorType: binding.EvaluatorType,
    Status: 'Failed',
    NormalizedScore: null,
    EvaluationID: null,
    SupersededEvaluationID: null,
    CostUSD: 0,
    ErrorMessage: errorMessage,
  };
}

function formatFormWideSubject(answers: ReadonlyArray<ScorableResponseAnswer>): string {
  return answers
    .filter((a) => !a.IsHidden)
    .map((a) => {
      const value =
        a.TextValue?.trim() ||
        (a.NumericValue != null ? String(a.NumericValue) : a.SelectedValues.join(', '));
      return `Q: ${a.QuestionPrompt}\nA: ${value || '(unanswered)'}`;
    })
    .join('\n\n');
}
