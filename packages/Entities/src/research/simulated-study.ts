/**
 * L0 pure domain runtime for Workstream 3 — Simulated Respondents, Calibration,
 * Paired Person-Level Bootstrap Analysis (10,000 draws), Single-Person Real vs. Simulated
 * Comparison Matrix, and the Universal Inbox synthetic ICF study fixture.
 */

/** Default person-level bootstrap draw count (spec §3.9). */
export const DEFAULT_BOOTSTRAP_DRAWS = 10_000; // Spec §3.9 requires 10,000-draw person resampling

/** Minimum independent matched people required per reported calibration cell (spec §3.7). */
export const MIN_CALIBRATION_PEOPLE_PER_CELL = 20; // Matches RubricEngine GetAgreement default floor of 20

/** Default preregistered Universal Inbox paired arm lift threshold (percentage points, spec §3.12). */
export const DEFAULT_PAIR_DECISION_THRESHOLD_PP = 10; // Spec §3.12: >= 10 pp lift with 95% CI excluding 0

/** Agent isolation configuration validated before every written interview run (spec §3.5.2). */
export interface AgentMemoryIsolationConfig {
  InjectNotes: boolean;
  InjectExamples: boolean;
  AllowMemoryWrite: boolean;
  AllowInFlightMemorySearch: boolean;
  ExtractMemories: boolean;
  ToolsEnabled: boolean;
  WebAccessEnabled: boolean;
  AllowCrossCellHistory: boolean;
  UnapprovedModelFallbackAllowed: boolean;
}

/** Strict isolated default configuration required for all simulated respondent runs. */
export const STRICT_ISOLATED_AGENT_CONFIG: Readonly<AgentMemoryIsolationConfig> = {
  InjectNotes: false,
  InjectExamples: false,
  AllowMemoryWrite: false,
  AllowInFlightMemorySearch: false,
  ExtractMemories: false,
  ToolsEnabled: false,
  WebAccessEnabled: false,
  AllowCrossCellHistory: false,
  UnapprovedModelFallbackAllowed: false,
};

/** One turn in an isolated simulated interview transcript. */
export interface InterviewTranscriptTurn {
  TurnIndex: number;
  Role: 'Interviewer' | 'Persona' | 'Pitch';
  QuestionCode?: string | null;
  QuestionID?: string | null;
  Content: string;
  Timestamp: string;
}

/** One structured field extracted by the separate quote-anchored Forms Extractor. */
export interface ExtractedAnswerField {
  QuestionID: string;
  QuestionCode: string;
  /** Extracted typed value; null means unanswered (never inferred/imputed). */
  Value: string | number | string[] | null;
  /** Exact verbatim substring from a Persona turn supporting the value; null when unanswered. */
  SupportingQuote: string | null;
  /** Turn index where the quote appeared. */
  TurnIndex: number | null;
}

/** Quote-anchor verification outcome. */
export interface QuoteVerificationResult {
  Valid: boolean;
  VerifiedCount: number;
  UnansweredCount: number;
  Violations: string[];
}

/** Paired real vs simulated answer for one person on one question. */
export interface CalibrationAnswerPair {
  PersonID: string;
  QuestionID: string;
  QuestionKind: 'SingleChoice' | 'MultiChoice' | 'Rating';
  RealValue: string | number | string[];
  SimulatedValue: string | number | string[] | null;
}

/** Calibration evaluation summary comparing Full Digest against Title-Only and Modal baselines. */
export interface CalibrationCellSummary {
  MatchedPeopleCount: number;
  MinimumRequiredPeople: number;
  FullDigestChoiceMatch: number | null;
  TitleOnlyChoiceMatch: number | null;
  ModalBaselineChoiceMatch: number | null;
  MeanSignedError: number | null;
  MeanAbsoluteError: number | null;
  TitleOnlyMAE: number | null;
  ModalBaselineMAE: number | null;
  BeatsTitleOnlyBaseline: boolean;
  BeatsModalBaseline: boolean;
  CalibrationStatus: 'Calibrated' | 'Uncalibrated';
  UncalibratedReasons: string[];
}

/** One person's matched within-subject Arm A vs Arm B outcome across pinned models. */
export interface PersonPairedOutcome {
  PersonID: string;
  /** Per-model matched outcomes (same person, same digest version, isolated sessions). */
  ModelPairs: ReadonlyArray<{
    ModelKey: string;
    Weight: number;
    ArmAOutcome: number;
    ArmBOutcome: number;
  }>;
}

/** Reproducible person-level paired bootstrap analysis output (10,000 draws). */
export interface PairedBootstrapResult {
  IndependentPeopleCount: number;
  BootstrapDraws: number;
  Seed: number;
  MeanArmA: number;
  MeanArmB: number;
  /** Mean within-person difference (Arm B - Arm A). */
  MeanDelta: number;
  /** Lower bound of 95% bootstrap percentile interval. */
  ConfidenceIntervalLow: number;
  /** Upper bound of 95% bootstrap percentile interval. */
  ConfidenceIntervalHigh: number;
  /** Per-model breakdown using the same person-level clustering. */
  ByModel: ReadonlyArray<{
    ModelKey: string;
    PeopleCount: number;
    MeanDelta: number;
    ConfidenceIntervalLow: number;
    ConfidenceIntervalHigh: number;
  }>;
  /** Whether the preregistered advance-to-real-pilot rule is met. */
  MeetsDecisionRule: boolean;
}

/** Single-person real vs simulated comparison column (reruns append, never overwrite). */
export interface SinglePersonCompareColumn {
  ColumnID: string;
  Origin: 'Human' | 'Simulated';
  Label: string;
  ModelVersion: string | null;
  DigestVersion: string | null;
  ArmKey: string;
  AnsweredAt: string;
  AnswersByQuestionCode: Record<
    string,
    {
      DisplayValue: string;
      NumericValue?: number | null;
      MatchBadge?: string;
      MatchTone?: 'success' | 'warning' | 'error' | 'info' | 'neutral';
      JudgeRationale?: string;
    }
  >;
}

/** Single-person comparison matrix returned to the restricted named-people view. */
export interface SinglePersonCompareMatrix {
  PersonID: string;
  PersonDisplayName: string;
  PersonRoleAndOrg: string;
  RealArmKey: string;
  MaxDateGapDays: number;
  ClosestModelLabel: string | null;
  ExcludedColumnIDs: string[];
  Questions: ReadonlyArray<{ Code: string; Label: string }>;
  Columns: SinglePersonCompareColumn[];
}

/** Pilot economics summary authorizing (or holding) full-study expansion. */
export interface PilotEconomicsSummary {
  CompletedInterviews: number;
  FailedInterviews: number;
  FailureRate: number;
  MeanCostUSD: number;
  MedianCostUSD: number;
  P95CostUSD: number;
  TotalPilotSpendUSD: number;
  ProjectedFullStudyCostUSD: number;
  ConservativeUpperBoundCostUSD: number;
  BudgetCapUSD: number;
  RemainingHeadroomUSD: number;
  WithinBudget: boolean;
}

/**
 * Validates that every agent memory, tool, web, and cross-session channel is disabled
 * before launching any written simulated interview (spec §3.5.2).
 */
export function ValidateAgentMemoryIsolation(
  config: AgentMemoryIsolationConfig,
): { Valid: boolean; Violations: string[] } {
  const violations: string[] = [];
  if (config.InjectNotes) violations.push('InjectNotes must be disabled for simulated interviews.');
  if (config.InjectExamples) violations.push('InjectExamples must be disabled for simulated interviews.');
  if (config.AllowMemoryWrite) violations.push('AllowMemoryWrite must be disabled for simulated interviews.');
  if (config.AllowInFlightMemorySearch) {
    violations.push('AllowInFlightMemorySearch must be disabled for simulated interviews.');
  }
  if (config.ExtractMemories) violations.push('Post-run extractMemories must be disabled for simulated interviews.');
  if (config.ToolsEnabled) violations.push('Agent tools must be disabled for written simulated interviews.');
  if (config.WebAccessEnabled) violations.push('Web access must be disabled for simulated personas.');
  if (config.AllowCrossCellHistory) violations.push('Cross-cell / cross-arm conversation reuse is forbidden.');
  if (config.UnapprovedModelFallbackAllowed) {
    violations.push('Unapproved automatic model substitution is forbidden in pinned studies.');
  }
  return { Valid: violations.length === 0, Violations: violations };
}

/**
 * Verifies strict pre-pitch question ordering (spec §3.5.1 & §3.12):
 * Every required pre-pitch question code (e.g. Q1, Q2, Q3) must be asked before the Pitch turn.
 */
export function ValidatePrePitchOrdering(
  prePitchQuestionCodes: ReadonlyArray<string>,
  turns: ReadonlyArray<InterviewTranscriptTurn>,
): { Valid: boolean; Violations: string[] } {
  const violations: string[] = [];
  const pitchTurn = turns.find((t) => t.Role === 'Pitch');
  if (!pitchTurn) {
    return { Valid: true, Violations: [] };
  }
  for (const code of prePitchQuestionCodes) {
    const qTurn = turns.find((t) => t.Role === 'Interviewer' && t.QuestionCode === code);
    if (!qTurn) {
      violations.push(`Required pre-pitch question ${code} was never asked.`);
    } else if (qTurn.TurnIndex > pitchTurn.TurnIndex) {
      violations.push(`Pre-pitch question ${code} appeared after the pitch (turn ${qTurn.TurnIndex} > pitch turn ${pitchTurn.TurnIndex}).`);
    }
  }
  return { Valid: violations.length === 0, Violations: violations };
}

/**
 * Verifies quote-anchored extraction (spec §3.5.2):
 * - Every non-null extracted value MUST carry a SupportingQuote that appears verbatim inside a Persona turn.
 * - Unanswered fields MUST remain null (zero inferred/imputed values).
 */
export function VerifyExtractedQuotes(
  turns: ReadonlyArray<InterviewTranscriptTurn>,
  extracted: ReadonlyArray<ExtractedAnswerField>,
): QuoteVerificationResult {
  const personaTurns = turns.filter((t) => t.Role === 'Persona');
  const violations: string[] = [];
  let verifiedCount = 0;
  let unansweredCount = 0;

  for (const field of extracted) {
    if (field.Value === null || field.Value === undefined) {
      unansweredCount++;
      continue;
    }
    const quote = field.SupportingQuote?.trim() ?? '';
    if (!quote) {
      violations.push(`Extracted field '${field.QuestionCode}' has a value without a verbatim SupportingQuote.`);
      continue;
    }
    const normalizedQuote = normalizeWhitespace(quote);
    const matched = personaTurns.some((turn) => {
      if (field.TurnIndex !== null && field.TurnIndex !== undefined && turn.TurnIndex !== field.TurnIndex) {
        return false;
      }
      return normalizeWhitespace(turn.Content).includes(normalizedQuote);
    });
    if (!matched) {
      violations.push(
        `SupportingQuote for '${field.QuestionCode}' does not match any Persona turn verbatim.`,
      );
      continue;
    }
    verifiedCount++;
  }

  return {
    Valid: violations.length === 0,
    VerifiedCount: verifiedCount,
    UnansweredCount: unansweredCount,
    Violations: violations,
  };
}

/**
 * Evaluates Full Digest simulation accuracy against Title-Only and Leave-One-Out Modal baselines.
 * Strictly scores ALL THREE on the exact same matched `(PersonID, QuestionID)` pairs that have
 * at least one peer respondent for that question, handles SingleChoice + MultiChoice + Rating
 * consistently across all three, and enforces `>= minPeoplePerCell` PER QUESTION before granting
 * `CalibrationStatus = 'Calibrated'` (spec §3.7).
 */
export function ComputeCalibrationMetrics(
  fullDigestPairs: ReadonlyArray<CalibrationAnswerPair>,
  titleOnlyPairs: ReadonlyArray<CalibrationAnswerPair>,
  minPeoplePerCell: number = MIN_CALIBRATION_PEOPLE_PER_CELL,
): CalibrationCellSummary {
  const pairKey = (p: CalibrationAnswerPair): string => `${p.PersonID}\u0000${p.QuestionID}`;
  const titleByKey = new Map<string, CalibrationAnswerPair>();
  for (const tp of titleOnlyPairs) {
    if (tp.SimulatedValue !== null) {
      titleByKey.set(pairKey(tp), tp);
    }
  }

  // Step 1: intersect to matched (PersonID, QuestionID) pairs where both Full Digest & Title-Only answered.
  const matchedFull: CalibrationAnswerPair[] = [];
  const matchedTitle: CalibrationAnswerPair[] = [];
  for (const fp of fullDigestPairs) {
    if (fp.SimulatedValue === null) continue;
    const tp = titleByKey.get(pairKey(fp));
    if (!tp || tp.QuestionKind !== fp.QuestionKind) continue;
    matchedFull.push(fp);
    matchedTitle.push(tp);
  }

  // Step 2: keep only questions with at least 2 distinct people so Leave-One-Out Modal always has peers.
  const peopleByQuestion = new Map<string, Set<string>>();
  for (const fp of matchedFull) {
    const set = peopleByQuestion.get(fp.QuestionID) ?? new Set<string>();
    set.add(fp.PersonID);
    peopleByQuestion.set(fp.QuestionID, set);
  }

  const peerEligibleFull: CalibrationAnswerPair[] = [];
  const peerEligibleTitle: CalibrationAnswerPair[] = [];
  for (let i = 0; i < matchedFull.length; i++) {
    const qPeople = peopleByQuestion.get(matchedFull[i].QuestionID);
    if (!qPeople || qPeople.size < 2) continue;
    peerEligibleFull.push(matchedFull[i]);
    peerEligibleTitle.push(matchedTitle[i]);
  }

  // Per-cell (per-question) minimum people count: every scored question must reach minPeoplePerCell.
  const scoredQuestionCounts = [...peopleByQuestion.entries()]
    .filter(([, people]) => people.size >= 2)
    .map(([, people]) => people.size);
  const minMatchedPeoplePerQuestion =
    scoredQuestionCounts.length === 0 ? 0 : Math.min(...scoredQuestionCounts);

  const fullChoice = computeChoiceAgreement(peerEligibleFull);
  const titleChoice = computeChoiceAgreement(peerEligibleTitle);
  const modalChoice = computeLeaveOneOutModalChoiceAgreement(peerEligibleFull);

  const fullRating = computeRatingErrors(peerEligibleFull);
  const titleRating = computeRatingErrors(peerEligibleTitle);
  const modalRating = computeLeaveOneOutModalRatingMAE(peerEligibleFull);

  const beatsTitleChoice =
    fullChoice !== null && titleChoice !== null ? fullChoice > titleChoice : null;
  const beatsModalChoice =
    fullChoice !== null && modalChoice !== null ? fullChoice > modalChoice : null;
  const beatsTitleRating =
    fullRating.mae !== null && titleRating.mae !== null ? fullRating.mae < titleRating.mae : null;
  const beatsModalRating =
    fullRating.mae !== null && modalRating !== null ? fullRating.mae < modalRating : null;

  const beatsTitleOnly = evaluateBeats(beatsTitleChoice, beatsTitleRating);
  const beatsModal = evaluateBeats(beatsModalChoice, beatsModalRating);

  const reasons: string[] = [];
  if (scoredQuestionCounts.length === 0 || minMatchedPeoplePerQuestion < minPeoplePerCell) {
    reasons.push(
      `Underpowered calibration cell: minimum ${minMatchedPeoplePerQuestion} matched people per question < minimum ${minPeoplePerCell}.`,
    );
  }
  if (!beatsTitleOnly) {
    reasons.push('Full Record Digest did not outperform the Title-Only persona baseline.');
  }
  if (!beatsModal) {
    reasons.push('Full Record Digest did not outperform the Leave-One-Out Modal baseline.');
  }

  return {
    MatchedPeopleCount: minMatchedPeoplePerQuestion,
    MinimumRequiredPeople: minPeoplePerCell,
    FullDigestChoiceMatch: fullChoice,
    TitleOnlyChoiceMatch: titleChoice,
    ModalBaselineChoiceMatch: modalChoice,
    MeanSignedError: fullRating.mse,
    MeanAbsoluteError: fullRating.mae,
    TitleOnlyMAE: titleRating.mae,
    ModalBaselineMAE: modalRating,
    BeatsTitleOnlyBaseline: beatsTitleOnly,
    BeatsModalBaseline: beatsModal,
    CalibrationStatus: reasons.length === 0 ? 'Calibrated' : 'Uncalibrated',
    UncalibratedReasons: reasons,
  };
}

/**
 * Computes reproducible person-level paired A/B bootstrap analysis (spec §3.9).
 * Resamples complete people with replacement (never individual interviews) using a seeded PRNG.
 * Approves the decision rule ONLY when Arm B shows positive lift `>= threshold`, 95% CI lower
 * bound `> 0`, and independent people count `>= minPeopleCount` (hard floor >= 2).
 */
export function ComputePairedPersonBootstrap(
  outcomes: ReadonlyArray<PersonPairedOutcome>,
  options: {
    Draws?: number;
    Seed?: number;
    DecisionThreshold?: number;
    MinPeopleCount?: number;
  } = {},
): PairedBootstrapResult {
  const draws = options.Draws ?? DEFAULT_BOOTSTRAP_DRAWS;
  const seed = options.Seed ?? 20261229;
  const threshold = options.DecisionThreshold ?? DEFAULT_PAIR_DECISION_THRESHOLD_PP / 100;
  const minPeople = Math.max(2, options.MinPeopleCount ?? MIN_CALIBRATION_PEOPLE_PER_CELL);

  // Validate all weights up front (reject negative weights; skip zero-weight models cleanly).
  const eligible: Array<{
    PersonID: string;
    PositivePairs: ReadonlyArray<PersonPairedOutcome['ModelPairs'][number]>;
  }> = [];
  for (const person of outcomes) {
    const positivePairs: Array<PersonPairedOutcome['ModelPairs'][number]> = [];
    for (const pair of person.ModelPairs) {
      if (!Number.isFinite(pair.Weight) || pair.Weight < 0) {
        throw new Error(
          `Invalid model weight (${pair.Weight}) for person '${person.PersonID}' model '${pair.ModelKey}': weights must be finite and non-negative.`,
        );
      }
      if (pair.Weight > 0) {
        positivePairs.push(pair);
      }
    }
    if (positivePairs.length > 0) {
      eligible.push({ PersonID: person.PersonID, PositivePairs: positivePairs });
    }
  }

  const n = eligible.length;
  if (n === 0) {
    return {
      IndependentPeopleCount: 0,
      BootstrapDraws: draws,
      Seed: seed,
      MeanArmA: 0,
      MeanArmB: 0,
      MeanDelta: 0,
      ConfidenceIntervalLow: 0,
      ConfidenceIntervalHigh: 0,
      ByModel: [],
      MeetsDecisionRule: false,
    };
  }

  const personA = eligible.map((p) => weightedMean(p.PositivePairs.map((m) => [m.ArmAOutcome, m.Weight])));
  const personB = eligible.map((p) => weightedMean(p.PositivePairs.map((m) => [m.ArmBOutcome, m.Weight])));
  const personDeltas = eligible.map((_, idx) => personB[idx] - personA[idx]);

  const meanA = average(personA);
  const meanB = average(personB);
  const meanDelta = average(personDeltas);
  const ci = bootstrapMeanCI(personDeltas, draws, seed);

  const modelKeys = [
    ...new Set(eligible.flatMap((p) => p.PositivePairs.map((m) => m.ModelKey))),
  ].sort();
  const byModel = modelKeys.map((modelKey, modelIndex) => {
    const deltas: number[] = [];
    for (const person of eligible) {
      const m = person.PositivePairs.find((pair) => pair.ModelKey === modelKey);
      if (m) {
        deltas.push(m.ArmBOutcome - m.ArmAOutcome);
      }
    }
    const modelCi = bootstrapMeanCI(deltas, draws, seed + (modelIndex + 1) * 997);
    return {
      ModelKey: modelKey,
      PeopleCount: deltas.length,
      MeanDelta: round6(average(deltas)),
      ConfidenceIntervalLow: round6(modelCi.low),
      ConfidenceIntervalHigh: round6(modelCi.high),
    };
  });

  // Directional decision rule: Arm B must outperform Arm A by >= threshold with 95% CI strictly > 0
  // and sufficient independent people (never approving losing arms or single-person studies).
  const meetsRule = n >= minPeople && meanDelta >= threshold && ci.low > 0;

  return {
    IndependentPeopleCount: n,
    BootstrapDraws: draws,
    Seed: seed,
    MeanArmA: round6(meanA),
    MeanArmB: round6(meanB),
    MeanDelta: round6(meanDelta),
    ConfidenceIntervalLow: round6(ci.low),
    ConfidenceIntervalHigh: round6(ci.high),
    ByModel: byModel,
    MeetsDecisionRule: meetsRule,
  };
}

/**
 * Builds the restricted Single-Person Real vs. Simulated comparison matrix (spec §3.8).
 * Excludes simulated columns whose arm does not match the real answer's arm and appends reruns
 * in chronological order without ever overwriting earlier runs.
 */
export function BuildSinglePersonCompareMatrix(input: {
  PersonID: string;
  PersonDisplayName: string;
  PersonRoleAndOrg: string;
  Questions: ReadonlyArray<{ Code: string; Label: string }>;
  RealColumn: SinglePersonCompareColumn;
  SimulatedColumns: ReadonlyArray<SinglePersonCompareColumn>;
}): SinglePersonCompareMatrix {
  const realArm = input.RealColumn.ArmKey;
  const comparable: SinglePersonCompareColumn[] = [];
  const excluded: string[] = [];

  for (const col of input.SimulatedColumns) {
    if (col.ArmKey !== realArm) {
      excluded.push(col.ColumnID);
    } else {
      comparable.push(col);
    }
  }
  comparable.sort((a, b) => Date.parse(a.AnsweredAt) - Date.parse(b.AnsweredAt));

  const realTs = Date.parse(input.RealColumn.AnsweredAt);
  let maxGapDays = 0;
  let closestLabel: string | null = null;
  let bestScore = -1;

  for (const col of comparable) {
    const colTs = Date.parse(col.AnsweredAt);
    if (Number.isFinite(realTs) && Number.isFinite(colTs)) {
      const days = Math.round(Math.abs(colTs - realTs) / (24 * 60 * 60 * 1000));
      if (days > maxGapDays) maxGapDays = days;
    }
    const agreementScore = scoreColumnCloseness(input.RealColumn, col, input.Questions);
    if (agreementScore > bestScore) {
      bestScore = agreementScore;
      closestLabel = col.Label;
    }
  }

  return {
    PersonID: input.PersonID,
    PersonDisplayName: input.PersonDisplayName,
    PersonRoleAndOrg: input.PersonRoleAndOrg,
    RealArmKey: realArm,
    MaxDateGapDays: maxGapDays,
    ClosestModelLabel: closestLabel,
    ExcludedColumnIDs: excluded,
    Questions: input.Questions,
    Columns: [input.RealColumn, ...comparable],
  };
}

/**
 * Computes pilot economics and conservative full-study budget projections (spec §3.5.5).
 */
export function BuildPilotEconomicsReport(
  interviews: ReadonlyArray<{ Status: 'Completed' | 'Failed'; CostUSD: number }>,
  fullStudyTotalInterviews: number,
  budgetCapUSD: number,
): PilotEconomicsSummary {
  const completed = interviews.filter((i) => i.Status === 'Completed');
  const failed = interviews.length - completed.length;
  const costs = completed.map((i) => i.CostUSD).sort((a, b) => a - b);
  const totalSpend = interviews.reduce((sum, i) => sum + i.CostUSD, 0);
  const meanCost = costs.length > 0 ? average(costs) : 0;
  const medianCost = percentile(costs, 0.5);
  const p95Cost = percentile(costs, 0.95);
  const projected = meanCost * fullStudyTotalInterviews;
  const upperBound = p95Cost * fullStudyTotalInterviews;

  return {
    CompletedInterviews: completed.length,
    FailedInterviews: failed,
    FailureRate: interviews.length > 0 ? round6(failed / interviews.length) : 0,
    MeanCostUSD: round6(meanCost),
    MedianCostUSD: round6(medianCost),
    P95CostUSD: round6(p95Cost),
    TotalPilotSpendUSD: round6(totalSpend),
    ProjectedFullStudyCostUSD: round6(projected),
    ConservativeUpperBoundCostUSD: round6(upperBound),
    BudgetCapUSD: round6(budgetCapUSD),
    RemainingHeadroomUSD: round6(budgetCapUSD - totalSpend),
    WithinBudget: projected <= budgetCapUSD,
  };
}

/** Verbatim 11 Universal Inbox research questions (spec §3.12; Q1-Q3 strictly pre-pitch). */
export const UNIVERSAL_INBOX_QUESTIONS: ReadonlyArray<{
  Code: string;
  Phase: 'PrePitch' | 'PostPitch';
  Type: 'LongText' | 'ShortText' | 'Rating' | 'SingleChoice';
  Prompt: string;
  Options?: ReadonlyArray<string>;
}> = [
  {
    Code: 'Q1',
    Phase: 'PrePitch',
    Type: 'LongText',
    Prompt: 'How do you and your team handle messages across email, chat and your member systems today?',
  },
  {
    Code: 'Q2',
    Phase: 'PrePitch',
    Type: 'LongText',
    Prompt: 'What, if anything, goes wrong with that?',
  },
  {
    Code: 'Q3',
    Phase: 'PrePitch',
    Type: 'LongText',
    Prompt: 'What are your top three technology priorities for the next 12 months?',
  },
  {
    Code: 'Q4',
    Phase: 'PostPitch',
    Type: 'LongText',
    Prompt: 'In your own words, what is this and who is it for?',
  },
  {
    Code: 'Q5',
    Phase: 'PostPitch',
    Type: 'Rating',
    Prompt: 'How relevant is this to a problem you have? (1 to 5)',
  },
  {
    Code: 'Q6',
    Phase: 'PostPitch',
    Type: 'LongText',
    Prompt: 'What would you have to stop doing, or stop paying for, to roll this out?',
  },
  {
    Code: 'Q7',
    Phase: 'PostPitch',
    Type: 'LongText',
    Prompt: 'Who on your staff would push back, and why?',
  },
  {
    Code: 'Q8',
    Phase: 'PostPitch',
    Type: 'ShortText',
    Prompt: 'Where would this rank against the priorities you listed?',
  },
  {
    Code: 'Q9',
    Phase: 'PostPitch',
    Type: 'LongText',
    Prompt: 'What would have to be true for you to try it in the next six months?',
  },
  {
    Code: 'Q10',
    Phase: 'PostPitch',
    Type: 'SingleChoice',
    Prompt: 'Which is most likely?',
    Options: [
      'Do nothing',
      'Ask for more information',
      'Take a demo',
      'Run a pilot',
      'Get MemberJunction running',
    ],
  },
  {
    Code: 'Q11',
    Phase: 'PostPitch',
    Type: 'LongText',
    Prompt: 'What is the main reason you would not go further?',
  },
];

function computeChoiceAgreement(pairs: ReadonlyArray<CalibrationAnswerPair>): number | null {
  const choicePairs = pairs.filter(
    (p) => (p.QuestionKind === 'SingleChoice' || p.QuestionKind === 'MultiChoice') && p.SimulatedValue !== null,
  );
  if (choicePairs.length === 0) return null;
  let scoreSum = 0;
  for (const pair of choicePairs) {
    if (pair.QuestionKind === 'SingleChoice') {
      scoreSum += String(pair.RealValue) === String(pair.SimulatedValue) ? 1 : 0;
    } else {
      const realSet = new Set(Array.isArray(pair.RealValue) ? pair.RealValue : [String(pair.RealValue)]);
      const simSet = new Set(
        Array.isArray(pair.SimulatedValue) ? pair.SimulatedValue : [String(pair.SimulatedValue)],
      );
      const union = new Set([...realSet, ...simSet]);
      const inter = [...realSet].filter((x) => simSet.has(x)).length;
      scoreSum += union.size === 0 ? 1 : inter / union.size;
    }
  }
  return round6(scoreSum / choicePairs.length);
}

function canonicalChoiceList(value: string | string[] | number | null): string[] {
  if (Array.isArray(value)) {
    return [...new Set(value.map((v) => String(v)))].sort();
  }
  return value === null ? [] : [String(value)];
}

function computeLeaveOneOutModalChoiceAgreement(pairs: ReadonlyArray<CalibrationAnswerPair>): number | null {
  const choices = pairs.filter(
    (p) => (p.QuestionKind === 'SingleChoice' || p.QuestionKind === 'MultiChoice') && p.SimulatedValue !== null,
  );
  if (choices.length < 2) return null;
  let scoreSum = 0;
  let scoredCount = 0;
  for (const target of choices) {
    const counts = new Map<string, { count: number; items: string[] }>();
    for (const other of choices) {
      if (other.QuestionID !== target.QuestionID || other.PersonID === target.PersonID) continue;
      const items = canonicalChoiceList(other.RealValue);
      const key = JSON.stringify(items);
      const existing = counts.get(key);
      if (existing) {
        existing.count += 1;
      } else {
        counts.set(key, { count: 1, items });
      }
    }
    if (counts.size === 0) continue; // Never score a peerless target.
    let modalKey: string | null = null;
    let modalItems: string[] = [];
    let bestCount = -1;
    for (const [key, entry] of counts.entries()) {
      if (entry.count > bestCount || (entry.count === bestCount && (modalKey === null || key < modalKey))) {
        bestCount = entry.count;
        modalKey = key;
        modalItems = entry.items;
      }
    }
    if (target.QuestionKind === 'SingleChoice') {
      scoreSum += modalItems[0] === String(target.RealValue) ? 1 : 0;
    } else {
      const realSet = new Set(canonicalChoiceList(target.RealValue));
      const modalSet = new Set(modalItems);
      const union = new Set([...realSet, ...modalSet]);
      const inter = [...realSet].filter((x) => modalSet.has(x)).length;
      scoreSum += union.size === 0 ? 1 : inter / union.size;
    }
    scoredCount++;
  }
  return scoredCount === 0 ? null : round6(scoreSum / scoredCount);
}

function computeRatingErrors(
  pairs: ReadonlyArray<CalibrationAnswerPair>,
): { mse: number | null; mae: number | null } {
  const ratings = pairs.filter(
    (p) =>
      p.QuestionKind === 'Rating' &&
      typeof p.RealValue === 'number' &&
      typeof p.SimulatedValue === 'number',
  );
  if (ratings.length === 0) return { mse: null, mae: null };
  let signedSum = 0;
  let absSum = 0;
  for (const pair of ratings) {
    const diff = (pair.SimulatedValue as number) - (pair.RealValue as number);
    signedSum += diff;
    absSum += Math.abs(diff);
  }
  return {
    mse: round6(signedSum / ratings.length),
    mae: round6(absSum / ratings.length),
  };
}

function computeLeaveOneOutModalRatingMAE(pairs: ReadonlyArray<CalibrationAnswerPair>): number | null {
  const ratings = pairs.filter(
    (p) =>
      p.QuestionKind === 'Rating' &&
      typeof p.RealValue === 'number' &&
      typeof p.SimulatedValue === 'number',
  );
  if (ratings.length < 2) return null;
  let absSum = 0;
  let scoredCount = 0;
  for (const target of ratings) {
    const counts = new Map<number, number>();
    for (const other of ratings) {
      if (other.QuestionID !== target.QuestionID || other.PersonID === target.PersonID) continue;
      const val = other.RealValue as number;
      counts.set(val, (counts.get(val) ?? 0) + 1);
    }
    if (counts.size === 0) continue; // Skip targets with no peers instead of defaulting to 0.
    let modalVal = 0;
    let bestCount = -1;
    for (const [val, count] of counts.entries()) {
      if (count > bestCount || (count === bestCount && val < modalVal)) {
        bestCount = count;
        modalVal = val;
      }
    }
    absSum += Math.abs(modalVal - (target.RealValue as number));
    scoredCount++;
  }
  return scoredCount === 0 ? null : round6(absSum / scoredCount);
}

function evaluateBeats(choiceBeat: boolean | null, ratingBeat: boolean | null): boolean {
  if (choiceBeat !== null && ratingBeat !== null) return choiceBeat && ratingBeat;
  if (choiceBeat !== null) return choiceBeat;
  if (ratingBeat !== null) return ratingBeat;
  return false;
}

function scoreColumnCloseness(
  realCol: SinglePersonCompareColumn,
  simCol: SinglePersonCompareColumn,
  questions: ReadonlyArray<{ Code: string }>,
): number {
  let score = 0;
  for (const q of questions) {
    const realAns = realCol.AnswersByQuestionCode[q.Code];
    const simAns = simCol.AnswersByQuestionCode[q.Code];
    if (!realAns || !simAns) continue;
    if (simAns.MatchTone === 'success') score += 2;
    else if (simAns.MatchTone === 'info' || simAns.MatchTone === 'warning') score += 0.5;
    if (
      realAns.NumericValue != null &&
      simAns.NumericValue != null &&
      realAns.NumericValue === simAns.NumericValue
    ) {
      score += 1;
    }
  }
  return score;
}

function bootstrapMeanCI(
  values: ReadonlyArray<number>,
  draws: number,
  seed: number,
): { low: number; high: number } {
  const n = values.length;
  if (n === 0) return { low: 0, high: 0 };
  if (n === 1) return { low: values[0], high: values[0] };
  const rand = mulberry32(seed);
  const means = new Array<number>(draws);
  for (let d = 0; d < draws; d++) {
    let sum = 0;
    for (let i = 0; i < n; i++) {
      sum += values[Math.floor(rand() * n)];
    }
    means[d] = sum / n;
  }
  means.sort((a, b) => a - b);
  return {
    low: percentile(means, 0.025),
    high: percentile(means, 0.975),
  };
}

/** Deterministic 32-bit PRNG for reproducible bootstrap intervals. */
function mulberry32(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function weightedMean(pairs: ReadonlyArray<readonly [number, number]>): number {
  let sum = 0;
  let weightSum = 0;
  for (const [val, weight] of pairs) {
    if (weight <= 0) continue;
    sum += val * weight;
    weightSum += weight;
  }
  return weightSum > 0 ? sum / weightSum : 0;
}

function average(values: ReadonlyArray<number>): number {
  return values.length === 0 ? 0 : values.reduce((s, v) => s + v, 0) / values.length;
}

function percentile(sorted: ReadonlyArray<number>, p: number): number {
  if (sorted.length === 0) return 0;
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.floor(p * (sorted.length - 1))));
  return sorted[idx];
}

function normalizeWhitespace(text: string): string {
  return text.replace(/\s+/g, ' ').trim();
}

function round6(value: number): number {
  return Math.round(value * 1_000_000) / 1_000_000;
}
