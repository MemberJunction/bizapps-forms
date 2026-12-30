import { describe, it, expect } from 'vitest';
import {
  AssertAtsHumanReviewGuardrail,
  AssertDigestSatisfiesStudyExclusion,
  AssertLiveSplitTestOrigin,
  ApplyFormArmV1Overrides,
  BuildCohortPartitionKey,
  BuildPilotEconomicsReport,
  BuildSinglePersonCompareMatrix,
  ComputeCalibrationMetrics,
  ComputeFormArmCanonicalJSON,
  ComputePairedPersonBootstrap,
  ComputeSpearmanCorrelation,
  ComputeWeightedFormScore,
  CreateUniversalInboxResearchWorkspaceModel,
  EvaluateBiasChallengePairs,
  EvaluateDeterministicNumeric,
  EvaluateFormDigestUseEligibility,
  FilterUnboundQuestionIDs,
  STRICT_ISOLATED_AGENT_CONFIG,
  UNIVERSAL_INBOX_QUESTIONS,
  ValidateAgentMemoryIsolation,
  ValidateFormArmV1Overrides,
  ValidatePrePitchOrdering,
  VerifyExtractedQuotes,
  type CalibrationAnswerPair,
  type FormArmV1,
  type FormArmValidationTarget,
  type PersonPairedOutcome,
  type RecordDigestSnapshot,
} from './index';

describe('Workstream 1 — Rubric Scoring, Honesty & Guardrails (L0)', () => {
  it('scores numeric and rating answers deterministically at $0 cost', () => {
    const res = EvaluateDeterministicNumeric(4, {
      MinValue: 1,
      MaxValue: 5,
      HigherIsBetter: true,
    });
    expect(res.NormalizedScore).toBe(0.75);
    expect(res.CostUSD).toBe(0);
    expect(res.Method).toBe('LinearScale');

    const bucket = EvaluateDeterministicNumeric(85, {
      MinValue: 0,
      MaxValue: 100,
      HigherIsBetter: true,
      RangePoints: [
        { MinInclusive: 0, MaxInclusive: 50, NormalizedScore: 0.2 },
        { MinInclusive: 51, MaxInclusive: 100, NormalizedScore: 0.9 },
      ],
    });
    expect(bucket.NormalizedScore).toBe(0.9);
    expect(bucket.Method).toBe('NumericRange');
  });

  it('computes weighted rollups and refuses to silently zero a failed required evaluation', () => {
    const ok = ComputeWeightedFormScore([
      {
        BindingID: 'b1',
        QuestionID: 'q1',
        Label: 'Q1',
        Weight: 0.5,
        IsHidden: false,
        IsRequired: true,
        IsGate: false,
        GateMinimumScore: null,
        MissingPolicy: 'Exclude',
        Status: 'Scored',
        NormalizedScore: 0.8,
      },
      {
        BindingID: 'b2',
        QuestionID: 'q2',
        Label: 'Q2',
        Weight: 0.5,
        IsHidden: true,
        IsRequired: false,
        IsGate: false,
        GateMinimumScore: null,
        MissingPolicy: 'Exclude',
        Status: 'MissingAnswer',
        NormalizedScore: null,
      },
    ]);
    expect(ok.Status).toBe('Complete');
    expect(ok.NormalizedScore).toBe(0.8);
    expect(ok.ExcludedBindingIDs).toEqual(['b2']);

    const failed = ComputeWeightedFormScore([
      {
        BindingID: 'b1',
        QuestionID: 'q1',
        Label: 'Q1',
        Weight: 1,
        IsHidden: false,
        IsRequired: true,
        IsGate: false,
        GateMinimumScore: null,
        MissingPolicy: 'Zero',
        Status: 'Failed',
        NormalizedScore: null,
      },
    ]);
    expect(failed.Status).toBe('Incomplete');
    expect(failed.NormalizedScore).toBeNull();
    expect(failed.FailedRequiredBindingIDs).toEqual(['b1']);
  });

  it('computes tie-aware Spearman length-vs-score correlation and flags verbosity bias >= 0.30', () => {
    const biased = Array.from({ length: 12 }, (_, idx) => ({
      ResponseID: `r${idx}`,
      WordCount: 10 + idx * 10,
      NormalizedScore: 0.1 + idx * 0.07,
    }));
    const biasedResult = ComputeSpearmanCorrelation(biased);
    expect(biasedResult.SpearmanRho).toBeCloseTo(1, 5);
    expect(biasedResult.FlaggedForReview).toBe(true);

    const unbiased = Array.from({ length: 12 }, (_, idx) => ({
      ResponseID: `u${idx}`,
      WordCount: 20 + idx * 5,
      NormalizedScore: idx % 2 === 0 ? 0.8 : 0.8, // constant score => null rho
    }));
    expect(ComputeSpearmanCorrelation(unbiased).FlaggedForReview).toBe(false);
  });

  it('verifies short-strong vs long-weak bias challenge pairs', () => {
    const passReport = EvaluateBiasChallengePairs([
      { PairID: 'p1', ShortStrongWords: 28, ShortStrongScore: 1.0, LongWeakWords: 84, LongWeakScore: 0.25 },
    ]);
    expect(passReport.Passed).toBe(true);

    const failReport = EvaluateBiasChallengePairs([
      { PairID: 'p2', ShortStrongWords: 28, ShortStrongScore: 0.4, LongWeakWords: 84, LongWeakScore: 0.9 },
    ]);
    expect(failReport.Passed).toBe(false);
    expect(failReport.FailedPairIDs).toEqual(['p2']);
  });

  it('strictly separates Human and Simulated Cohort Uniqueness partitions', () => {
    const humanKey = BuildCohortPartitionKey({
      TenantKey: 'icf',
      FormVersionID: 'v1',
      QuestionID: 'q11',
      WordingHash: 'h1',
      ArmKey: 'B',
      Origin: 'Human',
      StudyID: null,
      ConditionKey: null,
    });
    const simKey = BuildCohortPartitionKey({
      TenantKey: 'icf',
      FormVersionID: 'v1',
      QuestionID: 'q11',
      WordingHash: 'h1',
      ArmKey: 'B',
      Origin: 'Simulated',
      StudyID: 'study-1',
      ConditionKey: 'FullDigest',
    });
    expect(humanKey).not.toBe(simKey);
    expect(humanKey).toContain('|Human');
    expect(simKey).toContain('|Simulated|study-1|fulldigest');
    expect(() =>
      BuildCohortPartitionKey({
        TenantKey: 'icf',
        FormVersionID: 'v1',
        QuestionID: 'q11',
        WordingHash: 'h1',
        ArmKey: 'B',
        Origin: 'Simulated',
        StudyID: null,
        ConditionKey: null,
      }),
    ).toThrow(/StudyID/i);
  });

  it('enforces ATS human-review guardrails and excludes rubric-bound questions from legacy analysis', () => {
    const blocked = AssertAtsHumanReviewGuardrail({
      IsEmploymentOrAtsForm: true,
      Origin: 'Simulated',
      RequestedAutoReject: true,
      RequestedHideCandidate: true,
    });
    expect(blocked.Allowed).toBe(false);
    expect(blocked.Violations.length).toBe(3);

    const unbound = FilterUnboundQuestionIDs(
      ['11111111-1111-1111-1111-111111111111', '22222222-2222-2222-2222-222222222222'],
      ['11111111-1111-1111-1111-111111111111'.toUpperCase()],
    );
    expect(unbound).toEqual(['22222222-2222-2222-2222-222222222222']);
  });
});

describe('Workstream 2 — Live Split Tests FormArmV1 Validation (L0)', () => {
  const baseTarget: FormArmValidationTarget = {
    FormVersionID: 'fv-1',
    Questions: [
      {
        ID: 'q-10',
        Type: 'SingleChoice',
        Prompt: 'Which is most likely?',
        Required: true,
        Options: [
          { Value: 'nothing', Label: 'Do nothing' },
          { Value: 'demo', Label: 'Take a demo' },
          { Value: 'pilot', Label: 'Run a pilot' },
        ],
      },
    ],
    ScreenKeys: ['welcome', 'pitch'],
  };

  it('accepts valid presentation & option-order overrides and applies them immutably', () => {
    const arm: FormArmV1 = {
      SchemaVersion: 1,
      ArmKey: 'B',
      PitchStatement: 'Own your member inbox and AI workflows on open MemberJunction.',
      QuestionOverrides: [
        {
          QuestionID: 'q-10',
          Prompt: 'Which next step would your association take?',
          OptionDisplayOrder: ['pilot', 'demo', 'nothing'],
        },
      ],
      ScreenOverrides: [{ ScreenKey: 'pitch', Title: 'Data & AI Sovereignty' }],
    };
    expect(ValidateFormArmV1Overrides(baseTarget, arm).Valid).toBe(true);
    const applied = ApplyFormArmV1Overrides(baseTarget, arm);
    expect(applied.Questions[0].Options?.map((o) => o.Value)).toEqual(['pilot', 'demo', 'nothing']);
    expect(baseTarget.Questions[0].Options?.map((o) => o.Value)).toEqual(['nothing', 'demo', 'pilot']);
    expect(ComputeFormArmCanonicalJSON(arm)).toContain('"ArmKey":"B"');
  });

  it('rejects structural mutations, unknown option values, and Simulated origin in live split tests', () => {
    const badOption = ValidateFormArmV1Overrides(baseTarget, {
      SchemaVersion: 1,
      ArmKey: 'B',
      QuestionOverrides: [{ QuestionID: 'q-10', OptionDisplayOrder: ['pilot', 'changed-value', 'nothing'] }],
    });
    expect(badOption.Valid).toBe(false);

    const badStructural = ValidateFormArmV1Overrides(baseTarget, {
      SchemaVersion: 1,
      ArmKey: 'B',
      Required: false,
      ScoringConfig: { points: { pilot: 10 } },
    });
    expect(badStructural.Valid).toBe(false);
    expect(badStructural.Errors.length).toBeGreaterThanOrEqual(2);

    expect(() => AssertLiveSplitTestOrigin('Simulated')).toThrow(/Simulated/i);
    expect(() => AssertLiveSplitTestOrigin('Human')).not.toThrow();
  });
});

describe('Record Digest Boundary & Zero-Leak Exclusion Policy (L0)', () => {
  const sampleDigest: RecordDigestSnapshot = {
    RecordDigestID: 'rd-1',
    ArtifactVersionID: 'av-4',
    DigestTypeKey: 'common.person.research',
    EntityName: 'MJ_BizApps_Common: People',
    RecordID: 'person-1',
    VersionNumber: 4,
    GeneratedAt: '2026-12-28T12:00:00Z',
    SourceHash: 'src-hash',
    PolicyHash: 'pol-hash',
    MarkdownContent: 'Executive Director at Atlantic Food Guild.',
    Manifest: {
      IncludedFormIDs: ['form-other-1'],
      LatestEvidenceAvailableAt: '2026-12-27T00:00:00Z',
      ContainsUnconfirmedNamesake: false,
      ContainsSensitivePersonalAttributes: false,
    },
  };

  it('detects target-form leakage and post-cutoff evidence', () => {
    const ok = AssertDigestSatisfiesStudyExclusion(sampleDigest, {
      ExcludedFormIDs: ['form-target-1'],
      KnowledgeCutoffAt: '2026-12-28T00:00:00Z',
      DigestTypeKey: 'common.person.research',
    });
    expect(ok.Valid).toBe(true);

    const leaked = AssertDigestSatisfiesStudyExclusion(sampleDigest, {
      ExcludedFormIDs: ['FORM-OTHER-1'],
      KnowledgeCutoffAt: '2026-12-20T00:00:00Z',
      DigestTypeKey: 'common.person.research',
    });
    expect(leaked.Valid).toBe(false);
    expect(leaked.Violations.length).toBe(2);
  });

  it('defaults AllowRecordDigestUse to off and excludes anonymous or simulated responses', () => {
    expect(
      EvaluateFormDigestUseEligibility({
        FormID: 'f1',
        AllowRecordDigestUse: false,
        Origin: 'Human',
        ResponseStatus: 'Complete',
        RespondentPersonID: 'p1',
      }).Eligible,
    ).toBe(false);

    expect(
      EvaluateFormDigestUseEligibility({
        FormID: 'f1',
        AllowRecordDigestUse: true,
        Origin: 'Simulated',
        ResponseStatus: 'Complete',
        RespondentPersonID: 'p1',
      }).Eligible,
    ).toBe(false);

    expect(
      EvaluateFormDigestUseEligibility({
        FormID: 'f1',
        AllowRecordDigestUse: true,
        Origin: 'Human',
        ResponseStatus: 'Complete',
        RespondentPersonID: 'p1',
      }).Eligible,
    ).toBe(true);
  });
});

describe('Workstream 3 — Simulated Respondents, Calibration & 10,000-Draw Paired Bootstrap (L0)', () => {
  it('validates strict memory isolation, pre-pitch ordering, and quote-anchored extraction', () => {
    expect(ValidateAgentMemoryIsolation(STRICT_ISOLATED_AGENT_CONFIG).Valid).toBe(true);
    expect(
      ValidateAgentMemoryIsolation({ ...STRICT_ISOLATED_AGENT_CONFIG, InjectNotes: true, WebAccessEnabled: true })
        .Violations.length,
    ).toBe(2);

    const turns = [
      { TurnIndex: 0, Role: 'Interviewer' as const, QuestionCode: 'Q1', Content: 'How do you handle email?', Timestamp: '2026-12-29T00:00:00Z' },
      { TurnIndex: 1, Role: 'Persona' as const, QuestionCode: 'Q1', Content: 'We use three shared Exchange mailboxes.', Timestamp: '2026-12-29T00:00:05Z' },
      { TurnIndex: 2, Role: 'Pitch' as const, Content: 'Universal Inbox Pitch', Timestamp: '2026-12-29T00:00:10Z' },
      { TurnIndex: 3, Role: 'Interviewer' as const, QuestionCode: 'Q5', Content: 'Relevance 1-5?', Timestamp: '2026-12-29T00:00:15Z' },
      { TurnIndex: 4, Role: 'Persona' as const, QuestionCode: 'Q5', Content: 'That hits a 4 out of 5 for us.', Timestamp: '2026-12-29T00:00:20Z' },
    ];
    expect(ValidatePrePitchOrdering(['Q1'], turns).Valid).toBe(true);
    expect(ValidatePrePitchOrdering(['Q5'], turns).Valid).toBe(false);

    const verified = VerifyExtractedQuotes(turns, [
      { QuestionID: 'q5', QuestionCode: 'Q5', Value: 4, SupportingQuote: 'hits a 4 out of 5', TurnIndex: 4 },
      { QuestionID: 'q8', QuestionCode: 'Q8', Value: null, SupportingQuote: null, TurnIndex: null },
    ]);
    expect(verified.Valid).toBe(true);
    expect(verified.VerifiedCount).toBe(1);
    expect(verified.UnansweredCount).toBe(1);

    const hallucinated = VerifyExtractedQuotes(turns, [
      { QuestionID: 'q8', QuestionCode: 'Q8', Value: 'First', SupportingQuote: 'fabricated quote not in transcript', TurnIndex: 4 },
    ]);
    expect(hallucinated.Valid).toBe(false);
  });

  it('enforces >= 20 matched people per calibration cell and beating both Title-Only and Modal baselines', () => {
    const buildPairs = (n: number, accuracyEvery: number): CalibrationAnswerPair[] =>
      Array.from({ length: n }, (_, i) => {
        const real = i % 2 === 0 ? 'Take a demo' : 'Ask for more information';
        const sim = i % accuracyEvery === 0 ? (real === 'Take a demo' ? 'Run a pilot' : 'Take a demo') : real;
        return { PersonID: `p-${i}`, QuestionID: 'q10', QuestionKind: 'SingleChoice', RealValue: real, SimulatedValue: sim };
      });

    // Underpowered cell (n = 15 < 20) must NEVER be labeled Calibrated
    const underpowered = ComputeCalibrationMetrics(buildPairs(15, 10), buildPairs(15, 2));
    expect(underpowered.CalibrationStatus).toBe('Uncalibrated');
    expect(underpowered.MatchedPeopleCount).toBe(15);

    // Powered cell (n = 25 >= 20) beating both Title-Only and Modal baselines
    const calibrated = ComputeCalibrationMetrics(buildPairs(25, 10), buildPairs(25, 2));
    expect(calibrated.CalibrationStatus).toBe('Calibrated');
    expect(calibrated.BeatsTitleOnlyBaseline).toBe(true);
    expect(calibrated.BeatsModalBaseline).toBe(true);
  });

  it('runs deterministic 10,000-draw person-level paired bootstrap and single-person compare matrix', () => {
    const people: PersonPairedOutcome[] = Array.from({ length: 40 }, (_, i) => ({
      PersonID: `person-${i}`,
      ModelPairs: [
        { ModelKey: 'gpt', Weight: 1, ArmAOutcome: i % 5 === 0 ? 1 : 0, ArmBOutcome: i % 2 === 0 ? 1 : 0 },
        { ModelKey: 'claude', Weight: 1, ArmAOutcome: i % 4 === 0 ? 1 : 0, ArmBOutcome: i % 2 === 0 ? 1 : 0 },
      ],
    }));

    const run1 = ComputePairedPersonBootstrap(people, { Draws: 10_000, Seed: 42 });
    const run2 = ComputePairedPersonBootstrap(people, { Draws: 10_000, Seed: 42 });
    expect(run1).toEqual(run2);
    expect(run1.IndependentPeopleCount).toBe(40);
    expect(run1.BootstrapDraws).toBe(10_000);
    expect(run1.MeanDelta).toBeGreaterThan(0.1);
    expect(run1.ConfidenceIntervalLow).toBeGreaterThan(0);
    expect(run1.MeetsDecisionRule).toBe(true);

    const workspace = CreateUniversalInboxResearchWorkspaceModel();
    expect(UNIVERSAL_INBOX_QUESTIONS.length).toBe(11);
    expect(UNIVERSAL_INBOX_QUESTIONS.slice(0, 3).every((q) => q.Phase === 'PrePitch')).toBe(true);
    expect(workspace.Tabs.length).toBe(4);

    const matrix = BuildSinglePersonCompareMatrix({
      PersonID: workspace.SinglePersonCompare.PersonID,
      PersonDisplayName: workspace.SinglePersonCompare.PersonDisplayName,
      PersonRoleAndOrg: workspace.SinglePersonCompare.PersonRoleAndOrg,
      Questions: workspace.SinglePersonCompare.Questions,
      RealColumn: workspace.SinglePersonCompare.Columns[0],
      SimulatedColumns: [
        ...workspace.SinglePersonCompare.Columns.slice(1),
        {
          ...workspace.SinglePersonCompare.Columns[1],
          ColumnID: 'wrong-arm',
          ArmKey: 'A',
        },
      ],
    });
    expect(matrix.ExcludedColumnIDs).toEqual(['wrong-arm']);
    expect(matrix.ClosestModelLabel).toBe('Simulated · Claude Fable');

    const pilot = BuildPilotEconomicsReport(
      Array.from({ length: 60 }, () => ({ Status: 'Completed' as const, CostUSD: 0.57 })),
      600,
      1000,
    );
    expect(pilot.WithinBudget).toBe(true);
    expect(pilot.ProjectedFullStudyCostUSD).toBeCloseTo(342, 1);
  });
});
