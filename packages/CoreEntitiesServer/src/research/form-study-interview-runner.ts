/**
 * Workstream 3 — Simulated Respondents Interview Runner, Anti-Agreeableness Persona Guardrails,
 * Quote-Anchored Extraction, Same-Person Both-Arms Execution & RecordDigest Integration Boundary
 * (spec §§3.5, 3.7, 3.8, 3.9, 3.11).
 *
 * Uses an injectable `IStudyAgentExecutor` backed by MJ's existing `AgentRunner` (passing explicit
 * `conversationMessages` and per-run `override: { modelId, vendorId }` — never builds a second
 * agent execution runtime).
 */
import { createHash } from 'node:crypto';
import { BaseSingleton, UUIDsEqual } from '@memberjunction/global';
import type { UserInfo } from '@memberjunction/core';
import {
  AssertDigestSatisfiesStudyExclusion,
  BuildPilotEconomicsReport,
  BuildSinglePersonCompareMatrix,
  ComputeCalibrationMetrics,
  ComputePairedPersonBootstrap,
  EvaluateFormDigestUseEligibility,
  STRICT_ISOLATED_AGENT_CONFIG,
  ValidateAgentMemoryIsolation,
  ValidatePrePitchOrdering,
  VerifyExtractedQuotes,
  type AgentMemoryIsolationConfig,
  type AnswerValue,
  type CalibrationAnswerPair,
  type CalibrationCellSummary,
  type DirectFormAnswerEvidence,
  type ExtractedAnswerField,
  type IRecordDigestReader,
  type InterviewTranscriptTurn,
  type PairedBootstrapResult,
  type PersonPairedOutcome,
  type PilotEconomicsSummary,
  type PublishedFormDefinition,
  type RecordDigestExclusionPolicy,
  type RecordDigestSnapshot,
  type SinglePersonCompareColumn,
  type SinglePersonCompareMatrix,
} from '@mj-biz-apps/forms-entities';
import {
  PersistSimulatedInterviewResponse,
  type SimulatedWriterProvider,
} from './origin-containment.js';

/** Mandatory anti-agreeableness instructions prepended to every simulated persona turn (spec §3.5.2). */
export const ANTI_AGREEABLENESS_PERSONA_RULES = [
  'Use ONLY the pinned Record Digest and general sector knowledge; never invent personal facts.',
  'Weigh budget, existing vendor contracts, implementation effort, and staff capacity before agreeing to adopt or pilot.',
  'You may explicitly say "I don\'t know", "not this year", or "not my decision", and decline a purchase.',
  'Respond naturally in the persona\'s voice; never assume the product is a good fit.',
].join('\n');

/** One question in the frozen study interview protocol. */
export interface StudyProtocolQuestion {
  QuestionID: string;
  QuestionCode: string;
  Prompt: string;
  Phase: 'PrePitch' | 'PostPitch';
  Options?: ReadonlyArray<string>;
}

/** Per-run message passed to MJ's `AgentRunner` via {@link IStudyAgentExecutor}. */
export interface StudyConversationMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

/** Thin execution seam over MJ Core's `AgentRunner` (explicit messages + pinned model/vendor override). */
export interface IStudyAgentExecutor {
  RunAgentTurn(input: {
    AgentID: string;
    Role: 'Interviewer' | 'Persona' | 'Extractor';
    ModelID: string;
    VendorID: string;
    SystemInstructions: string;
    ConversationMessages: ReadonlyArray<StudyConversationMessage>;
    MemoryIsolation: AgentMemoryIsolationConfig;
  }): Promise<{
    Text: string;
    AgentRunID: string;
    CostUSD: number;
  }>;
}

/** Input to execute one isolated simulated interview cell (`Person x Model x Arm x Repeat`). */
export interface RunSimulatedInterviewInput {
  StudyID: string;
  InterviewID: string;
  ExecutionGeneration: number;
  FormID: string;
  FormVersionID: string;
  PersonID: string;
  ArmKey: string;
  PitchStatement: string;
  Questions: ReadonlyArray<StudyProtocolQuestion>;
  FormDefinition: PublishedFormDefinition;
  PersonaAgentID: string;
  InterviewerAgentID: string;
  ExtractorAgentID: string;
  ModelID: string;
  VendorID: string;
  ExclusionPolicy: RecordDigestExclusionPolicy;
  MemoryIsolation?: AgentMemoryIsolationConfig;
  DigestReader: IRecordDigestReader;
  AgentExecutor: IStudyAgentExecutor;
  WriterProvider: SimulatedWriterProvider;
  ExistingSimulatedResponseID?: string | null;
  BudgetRemainingUSD: number;
}

/** Result of executing one isolated interview cell. */
export interface RunSimulatedInterviewResult {
  InterviewID: string;
  ArmKey: string;
  Status: 'Completed' | 'NeedsReview' | 'Failed';
  DigestVersionID: string | null;
  Transcript: InterviewTranscriptTurn[];
  TranscriptHash: string;
  Extracted: ExtractedAnswerField[];
  SimulatedResponseID: string | null;
  TotalCostUSD: number;
  Violations: string[];
}

export class FormStudyInterviewRunner extends BaseSingleton<FormStudyInterviewRunner> {
  public static get Instance(): FormStudyInterviewRunner {
    return super.getInstance<FormStudyInterviewRunner>();
  }

  /**
   * Executes one completely isolated simulated interview cell (1 question per turn,
   * strict pre-pitch ordering, anti-agreeableness persona grounding, quote-anchored extraction,
   * zero inferred unanswered fields, private Simulated writer).
   */
  public async RunInterviewCell(
    input: RunSimulatedInterviewInput,
    contextUser: UserInfo,
  ): Promise<RunSimulatedInterviewResult> {
    const isolation = input.MemoryIsolation ?? STRICT_ISOLATED_AGENT_CONFIG;
    const isolationCheck = ValidateAgentMemoryIsolation(isolation);
    if (!isolationCheck.Valid) {
      return failedInterview(input, isolationCheck.Violations);
    }

    if (input.BudgetRemainingUSD <= 0) {
      return failedInterview(input, ['Study budget cap exhausted; interview cell was not admitted.']);
    }

    // H3 zero-leak enforcement: always include the target study FormID in ExcludedFormIDs before
    // both reading and validating the digest so a caller can never omit it.
    const mergedExcludedFormIDs = [...input.ExclusionPolicy.ExcludedFormIDs];
    if (input.FormID && !mergedExcludedFormIDs.some((id) => UUIDsEqual(id, input.FormID))) {
      mergedExcludedFormIDs.push(input.FormID);
    }
    const effectiveExclusionPolicy: RecordDigestExclusionPolicy = {
      ...input.ExclusionPolicy,
      ExcludedFormIDs: mergedExcludedFormIDs,
    };

    const digest = await input.DigestReader.ReadApprovedDigest({
      PersonID: input.PersonID,
      DigestTypeKey: effectiveExclusionPolicy.DigestTypeKey,
      MaxAgeDays: null,
      ExclusionPolicy: effectiveExclusionPolicy,
    });
    if (!digest) {
      return failedInterview(input, [
        `No approved Record Digest available for Person '${input.PersonID}' under type '${effectiveExclusionPolicy.DigestTypeKey}'.`,
      ]);
    }

    if (!UUIDsEqual(digest.RecordID, input.PersonID)) {
      return failedInterview(input, [
        `Zero-leak identity violation: digest RecordID '${digest.RecordID}' does not match requested PersonID '${input.PersonID}'.`,
      ]);
    }
    if (digest.DigestTypeKey !== effectiveExclusionPolicy.DigestTypeKey) {
      return failedInterview(input, [
        `Zero-leak profile violation: digest type '${digest.DigestTypeKey}' does not match requested '${effectiveExclusionPolicy.DigestTypeKey}'.`,
      ]);
    }

    const exclusionCheck = AssertDigestSatisfiesStudyExclusion(digest, effectiveExclusionPolicy);
    if (!exclusionCheck.Valid) {
      return failedInterview(input, exclusionCheck.Violations);
    }

    const startedAt = new Date();
    const interviewState: { turns: InterviewTranscriptTurn[]; costUSD: number } = {
      turns: [],
      costUSD: 0,
    };
    try {
      await this.conductOneQuestionPerTurnInterview(input, digest, isolation, interviewState);
    } catch (error) {
      return {
        InterviewID: input.InterviewID,
        ArmKey: input.ArmKey,
        Status: 'NeedsReview',
        DigestVersionID: digest.ArtifactVersionID,
        Transcript: interviewState.turns,
        TranscriptHash: hashTranscript(interviewState.turns),
        Extracted: [],
        SimulatedResponseID: null,
        TotalCostUSD: round6(interviewState.costUSD),
        Violations: [
          `Interview execution interrupted mid-session: ${error instanceof Error ? error.message : String(error)}`,
        ],
      };
    }
    const { turns, costUSD } = interviewState;

    const prePitchCodes = input.Questions.filter((q) => q.Phase === 'PrePitch').map(
      (q) => q.QuestionCode,
    );
    const orderingCheck = ValidatePrePitchOrdering(prePitchCodes, turns);
    if (!orderingCheck.Valid) {
      return {
        InterviewID: input.InterviewID,
        ArmKey: input.ArmKey,
        Status: 'NeedsReview',
        DigestVersionID: digest.ArtifactVersionID,
        Transcript: turns,
        TranscriptHash: hashTranscript(turns),
        Extracted: [],
        SimulatedResponseID: null,
        TotalCostUSD: round6(costUSD),
        Violations: orderingCheck.Violations,
      };
    }

    let extraction: { fields: ExtractedAnswerField[]; costUSD: number };
    try {
      extraction = await this.extractAnswersWithQuotes(input, turns, isolation);
    } catch (error) {
      return {
        InterviewID: input.InterviewID,
        ArmKey: input.ArmKey,
        Status: 'NeedsReview',
        DigestVersionID: digest.ArtifactVersionID,
        Transcript: turns,
        TranscriptHash: hashTranscript(turns),
        Extracted: [],
        SimulatedResponseID: null,
        TotalCostUSD: round6(costUSD),
        Violations: [
          `Extractor output failed parsing: ${error instanceof Error ? error.message : String(error)}`,
        ],
      };
    }
    const totalCost = round6(costUSD + extraction.costUSD);
    const quoteCheck = VerifyExtractedQuotes(turns, extraction.fields);
    if (!quoteCheck.Valid) {
      return {
        InterviewID: input.InterviewID,
        ArmKey: input.ArmKey,
        Status: 'NeedsReview',
        DigestVersionID: digest.ArtifactVersionID,
        Transcript: turns,
        TranscriptHash: hashTranscript(turns),
        Extracted: extraction.fields,
        SimulatedResponseID: null,
        TotalCostUSD: totalCost,
        Violations: quoteCheck.Violations,
      };
    }

    const answerMap = new Map<string, AnswerValue>();
    for (const field of extraction.fields) {
      if (field.Value !== null && field.Value !== undefined) {
        answerMap.set(field.QuestionID, field.Value);
      }
    }

    try {
      const persisted = await PersistSimulatedInterviewResponse(
        {
          FormID: input.FormID,
          FormVersionID: input.FormVersionID,
          StudyID: input.StudyID,
          InterviewID: input.InterviewID,
          ExecutionGeneration: input.ExecutionGeneration,
          Definition: input.FormDefinition,
          ExtractedAnswers: answerMap,
          StartedAt: startedAt,
          CompletedAt: new Date(),
          ExistingSimulatedResponseID: input.ExistingSimulatedResponseID,
        },
        input.WriterProvider,
        contextUser,
      );

      return {
        InterviewID: input.InterviewID,
        ArmKey: input.ArmKey,
        Status: 'Completed',
        DigestVersionID: digest.ArtifactVersionID,
        Transcript: turns,
        TranscriptHash: hashTranscript(turns),
        Extracted: extraction.fields,
        SimulatedResponseID: persisted.ResponseID,
        TotalCostUSD: totalCost,
        Violations: [],
      };
    } catch (error) {
      return {
        InterviewID: input.InterviewID,
        ArmKey: input.ArmKey,
        Status: 'NeedsReview',
        DigestVersionID: digest.ArtifactVersionID,
        Transcript: turns,
        TranscriptHash: hashTranscript(turns),
        Extracted: extraction.fields,
        SimulatedResponseID: null,
        TotalCostUSD: totalCost,
        Violations: [
          `Simulated response persistence requires review: ${error instanceof Error ? error.message : String(error)}`,
        ],
      };
    }
  }

  /**
   * Executes same-person both-arms within-subject interviews in two strictly isolated sessions
   * using identical digest version, model, and protocol conditions (spec §3.5.4).
   */
  public async RunSamePersonBothArms(
    armAInput: RunSimulatedInterviewInput,
    armBInput: RunSimulatedInterviewInput,
    contextUser: UserInfo,
  ): Promise<{ ArmA: RunSimulatedInterviewResult; ArmB: RunSimulatedInterviewResult }> {
    if (armAInput.PersonID !== armBInput.PersonID) {
      throw new Error('Within-subject paired execution requires identical PersonID for Arm A and Arm B.');
    }
    if (armAInput.ModelID !== armBInput.ModelID || armAInput.VendorID !== armBInput.VendorID) {
      throw new Error('Within-subject paired execution requires matched ModelID and VendorID.');
    }
    const armA = await this.RunInterviewCell(armAInput, contextUser);
    const armB = await this.RunInterviewCell(armBInput, contextUser);
    if (
      armA.DigestVersionID &&
      armB.DigestVersionID &&
      armA.DigestVersionID !== armB.DigestVersionID
    ) {
      throw new Error(
        `Matched within-subject invariant violated: Arm A used digest ${armA.DigestVersionID} while Arm B used ${armB.DigestVersionID}.`,
      );
    }
    return { ArmA: armA, ArmB: armB };
  }

  /**
   * Optional `forms.direct-answers` contributor filter (spec §2.6 & Decision 6).
   * Excludes forms where `AllowRecordDigestUse` is off (default), Simulated responses,
   * anonymous responses, incomplete responses, and study-excluded forms.
   */
  public FilterDirectAnswersForDigest(
    candidates: ReadonlyArray<
      DirectFormAnswerEvidence & {
        AllowRecordDigestUse: boolean;
        ResponseStatus: 'Partial' | 'Complete' | 'Disqualified';
      }
    >,
    excludedFormIDs: ReadonlyArray<string>,
  ): DirectFormAnswerEvidence[] {
    return candidates.filter((item) => {
      const verdict = EvaluateFormDigestUseEligibility({
        FormID: item.FormID,
        AllowRecordDigestUse: item.AllowRecordDigestUse,
        Origin: item.Origin,
        ResponseStatus: item.ResponseStatus,
        RespondentPersonID: item.RespondentPersonID,
        ExcludedFormIDs: excludedFormIDs,
      });
      return verdict.Eligible;
    });
  }

  /** Calibration wrapper enforcing >= 20 matched people per cell vs Title-Only and Modal baselines. */
  public EvaluateCalibration(
    fullDigestPairs: ReadonlyArray<CalibrationAnswerPair>,
    titleOnlyPairs: ReadonlyArray<CalibrationAnswerPair>,
  ): CalibrationCellSummary {
    return ComputeCalibrationMetrics(fullDigestPairs, titleOnlyPairs);
  }

  /** Seeded 10,000-draw person-level paired bootstrap analysis wrapper. */
  public AnalyzePairedStudy(
    outcomes: ReadonlyArray<PersonPairedOutcome>,
    seed: number = 20261229,
  ): PairedBootstrapResult {
    return ComputePairedPersonBootstrap(outcomes, { Draws: 10_000, Seed: seed });
  }

  /**
   * Restricted Single-Person Real vs Simulated comparison builder (append-only reruns).
   * Derives authorization strictly from `contextUser.UserRoles` (never trusts a caller boolean).
   */
  public BuildSinglePersonComparison(
    input: {
      PersonID: string;
      PersonDisplayName: string;
      PersonRoleAndOrg: string;
      Questions: ReadonlyArray<{ Code: string; Label: string }>;
      RealColumn: SinglePersonCompareColumn;
      SimulatedColumns: ReadonlyArray<SinglePersonCompareColumn>;
    },
    contextUser: UserInfo,
  ): SinglePersonCompareMatrix {
    if (!hasNamedPeopleReviewerRole(contextUser)) {
      throw new Error(
        'Access denied: single-person real-versus-simulated comparison requires the Forms Named-People Research Reviewer role.',
      );
    }
    return BuildSinglePersonCompareMatrix(input);
  }

  /** Pilot economics projection helper. */
  public ComputePilotEconomics(
    interviews: ReadonlyArray<{ Status: 'Completed' | 'Failed'; CostUSD: number }>,
    fullStudyTotalInterviews: number,
    budgetCapUSD: number,
  ): PilotEconomicsSummary {
    return BuildPilotEconomicsReport(interviews, fullStudyTotalInterviews, budgetCapUSD);
  }

  private async conductOneQuestionPerTurnInterview(
    input: RunSimulatedInterviewInput,
    digest: RecordDigestSnapshot,
    isolation: AgentMemoryIsolationConfig,
    state: { turns: InterviewTranscriptTurn[]; costUSD: number },
  ): Promise<void> {
    const turns = state.turns;
    const personaMessages: StudyConversationMessage[] = [];

    const prePitch = input.Questions.filter((q) => q.Phase === 'PrePitch');
    const postPitch = input.Questions.filter((q) => q.Phase === 'PostPitch');

    const askQuestion = async (question: StudyProtocolQuestion): Promise<void> => {
      const interviewerResult = await input.AgentExecutor.RunAgentTurn({
        AgentID: input.InterviewerAgentID,
        Role: 'Interviewer',
        ModelID: input.ModelID,
        VendorID: input.VendorID,
        SystemInstructions:
          'Ask the exact question neutrally. Ask ONE question per turn. Never persuade or hint at preferred answers.',
        ConversationMessages: [
          ...personaMessages,
          {
            role: 'user',
            content: `Ask question ${question.QuestionCode}: ${question.Prompt}${
              question.Options ? ` Options: ${question.Options.join(', ')}` : ''
            }`,
          },
        ],
        MemoryIsolation: isolation,
      });
      state.costUSD += interviewerResult.CostUSD;
      const qTurn: InterviewTranscriptTurn = {
        TurnIndex: turns.length,
        Role: 'Interviewer',
        QuestionCode: question.QuestionCode,
        QuestionID: question.QuestionID,
        Content: interviewerResult.Text,
        Timestamp: new Date().toISOString(),
      };
      turns.push(qTurn);
      personaMessages.push({ role: 'user', content: interviewerResult.Text });

      const personaResult = await input.AgentExecutor.RunAgentTurn({
        AgentID: input.PersonaAgentID,
        Role: 'Persona',
        ModelID: input.ModelID,
        VendorID: input.VendorID,
        SystemInstructions: `${ANTI_AGREEABLENESS_PERSONA_RULES}\n\nPinned Record Digest (v${digest.VersionNumber}, artifact ${digest.ArtifactVersionID}):\n${digest.MarkdownContent}`,
        ConversationMessages: [...personaMessages],
        MemoryIsolation: isolation,
      });
      state.costUSD += personaResult.CostUSD;
      const aTurn: InterviewTranscriptTurn = {
        TurnIndex: turns.length,
        Role: 'Persona',
        QuestionCode: question.QuestionCode,
        QuestionID: question.QuestionID,
        Content: personaResult.Text,
        Timestamp: new Date().toISOString(),
      };
      turns.push(aTurn);
      personaMessages.push({ role: 'assistant', content: personaResult.Text });
    };

    for (const q of prePitch) {
      await askQuestion(q);
    }

    if (input.PitchStatement.trim().length > 0) {
      const pitchText = `[Arm ${input.ArmKey} Pitch]: ${input.PitchStatement}`;
      turns.push({
        TurnIndex: turns.length,
        Role: 'Pitch',
        Content: pitchText,
        Timestamp: new Date().toISOString(),
      });
      personaMessages.push({ role: 'user', content: pitchText });
    }

    for (const q of postPitch) {
      await askQuestion(q);
    }
  }

  private async extractAnswersWithQuotes(
    input: RunSimulatedInterviewInput,
    turns: ReadonlyArray<InterviewTranscriptTurn>,
    isolation: AgentMemoryIsolationConfig,
  ): Promise<{ fields: ExtractedAnswerField[]; costUSD: number }> {
    const transcriptText = turns
      .map((t) => `[Turn ${t.TurnIndex} | ${t.Role}${t.QuestionCode ? ` ${t.QuestionCode}` : ''}]: ${t.Content}`)
      .join('\n');

    const res = await input.AgentExecutor.RunAgentTurn({
      AgentID: input.ExtractorAgentID,
      Role: 'Extractor',
      ModelID: input.ModelID,
      VendorID: input.VendorID,
      SystemInstructions:
        'Extract typed answers strictly from Persona turns. Every non-null answer MUST include a verbatim SupportingQuote and TurnIndex. Leave unanswered questions as Value: null — NEVER infer or fabricate answers.',
      ConversationMessages: [
        {
          role: 'user',
          content: JSON.stringify({
            Questions: input.Questions.map((q) => ({
              QuestionID: q.QuestionID,
              QuestionCode: q.QuestionCode,
              Options: q.Options ?? null,
            })),
            Transcript: transcriptText,
          }),
        },
      ],
      MemoryIsolation: isolation,
    });

    const parsed = parseExtractedPayload(res.Text);
    return { fields: parsed, costUSD: res.CostUSD };
  }
}

export const NAMED_PEOPLE_RESEARCH_REVIEWER_ROLE = 'Forms Named-People Research Reviewer';

/** Derives restricted named-person research authorization strictly from server `UserInfo.UserRoles`. */
export function hasNamedPeopleReviewerRole(contextUser: UserInfo | null | undefined): boolean {
  if (!contextUser || !Array.isArray(contextUser.UserRoles)) {
    return false;
  }
  return contextUser.UserRoles.some((r) => {
    const roleName = String(r.Role ?? '').trim().toLowerCase();
    return roleName === NAMED_PEOPLE_RESEARCH_REVIEWER_ROLE.toLowerCase();
  });
}

function parseExtractedPayload(rawText: string): ExtractedAnswerField[] {
  const parsed: unknown = JSON.parse(rawText);
  if (!Array.isArray(parsed)) {
    throw new Error('Extractor output must be a JSON array of ExtractedAnswerField entries.');
  }
  return parsed.map((item) => {
    const obj = item as Record<string, unknown>;
    return {
      QuestionID: String(obj['QuestionID'] ?? ''),
      QuestionCode: String(obj['QuestionCode'] ?? ''),
      Value: (obj['Value'] as ExtractedAnswerField['Value']) ?? null,
      SupportingQuote:
        typeof obj['SupportingQuote'] === 'string' ? obj['SupportingQuote'] : null,
      TurnIndex: typeof obj['TurnIndex'] === 'number' ? obj['TurnIndex'] : null,
    };
  });
}

function failedInterview(
  input: RunSimulatedInterviewInput,
  violations: string[],
): RunSimulatedInterviewResult {
  return {
    InterviewID: input.InterviewID,
    ArmKey: input.ArmKey,
    Status: 'Failed',
    DigestVersionID: null,
    Transcript: [],
    TranscriptHash: hashTranscript([]),
    Extracted: [],
    SimulatedResponseID: null,
    TotalCostUSD: 0,
    Violations: violations,
  };
}

function hashTranscript(turns: ReadonlyArray<InterviewTranscriptTurn>): string {
  return createHash('sha256').update(JSON.stringify(turns)).digest('hex');
}

function round6(value: number): number {
  return Math.round(value * 1_000_000) / 1_000_000;
}
