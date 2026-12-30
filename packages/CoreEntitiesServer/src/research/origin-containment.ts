/**
 * Mandatory Human-vs-Simulated Origin Containment & Private Simulated Response Writer (spec §3.6).
 *
 * Enforces:
 * - Ordinary reads (RunView, reporting, exports, quotas, automations) see ONLY `Origin = 'Human'`.
 * - Simulated responses are written exclusively by {@link PersistSimulatedInterviewResponse},
 *   never through the public `SaveResponse` pipeline.
 * - Simulated responses ALWAYS have `Origin = 'Simulated'`, `RespondentPersonID = null`,
 *   `AnonymousSessionID = null`, `FormDistributionID = null`, `SplitTestVariantID = null`,
 *   `SplitTestAssignmentID = null`, and zero automation / email / CRM / quota side effects.
 */
import { RunInEntityTransaction, type DatabaseProviderBase, type UserInfo } from '@memberjunction/core';
import {
  validateAnswers,
  type AnswerValue,
  type FormAnswerInput,
  type FormResponseOrigin,
  type PublishedFormDefinition,
  type ValidatedAnswer,
} from '@mj-biz-apps/forms-entities';
import { FORMS_ENTITY } from '../shared/entity-names.js';

/** Opaque server-internal capability token authorizing study-scoped Simulated reads. */
export interface ResearchReadAuthorization {
  readonly StudyID: string;
  readonly AuthorizedByUserID: string;
  readonly Reason: 'StudyAnalysis' | 'Calibration' | 'CohortScoring' | 'IntegrityCheck';
}

/** Input for the private server-only simulated response writer (`PersistSimulatedInterview`). */
export interface PersistSimulatedInterviewInput {
  readonly FormID: string;
  readonly FormVersionID: string;
  readonly StudyID: string;
  readonly InterviewID: string;
  readonly ExecutionGeneration: number;
  readonly Definition: PublishedFormDefinition;
  readonly ExtractedAnswers: ReadonlyMap<string, AnswerValue>;
  readonly StartedAt: Date;
  readonly CompletedAt: Date;
  readonly ExistingSimulatedResponseID?: string | null;
}

/** Result of persisting a simulated interview response. */
export interface PersistSimulatedInterviewResult {
  readonly ResponseID: string;
  readonly Origin: 'Simulated';
  readonly ReusedExisting: boolean;
  readonly PersistedAnswerCount: number;
}

/** Minimal provider seam required by {@link PersistSimulatedInterviewResponse} for unit testability. */
export interface SimulatedWriterProvider {
  SupportsEntityTransactions?: boolean;
  BeginEntityTransaction?: DatabaseProviderBase['BeginEntityTransaction'];
  GetEntityObject: DatabaseProviderBase['GetEntityObject'];
}

/**
 * Throws when a Simulated response attempts to enter any ordinary business path
 * (quotas, automations, outbox, live split tests, ATS/hiring, CRM updates).
 */
export function AssertHumanOriginForBusinessPath(
  origin: FormResponseOrigin | string | null | undefined,
  surfaceName: string,
): void {
  if (origin !== 'Human') {
    throw new Error(
      `[Forms Origin Containment] Only Origin='Human' responses are permitted in ${surfaceName} (received '${origin ?? 'undefined'}').`,
    );
  }
}

/**
 * Composes the mandatory `Origin = 'Human'` predicate onto any ordinary `FormResponse` filter
 * unless a server-internal {@link ResearchReadAuthorization} is explicitly presented.
 */
export function EnforceHumanOriginFilter(
  extraFilter: string | undefined,
  researchAuth?: ResearchReadAuthorization | null,
): string {
  if (researchAuth) {
    return extraFilter ?? '';
  }
  const humanClause = `Origin='Human'`;
  const trimmed = extraFilter?.trim() ?? '';
  if (!trimmed) {
    return humanClause;
  }
  return `(${trimmed}) AND ${humanClause}`;
}

/**
 * Builds the mandatory Human-parent guard for ordinary `FormResponseAnswer` reads so child
 * answer rows of Simulated responses are never exposed to ordinary queries or grids.
 */
export function EnforceHumanParentAnswerFilter(
  extraFilter: string | undefined,
  responsesViewQualified: string,
  researchAuth?: ResearchReadAuthorization | null,
): string {
  if (researchAuth) {
    return extraFilter ?? '';
  }
  const parentClause = `ResponseID IN (SELECT ID FROM ${responsesViewQualified} WHERE Origin='Human')`;
  const trimmed = extraFilter?.trim() ?? '';
  if (!trimmed) {
    return parentClause;
  }
  return `(${trimmed}) AND ${parentClause}`;
}

/**
 * Validates that a Simulated response record carries zero live-respondent or live-experiment
 * linkages before persistence (defense-in-depth invariant).
 */
export function AssertSimulatedResponseInvariants(row: {
  Origin: string;
  RespondentPersonID?: string | null;
  AnonymousSessionID?: string | null;
  FormDistributionID?: string | null;
  SplitTestVariantID?: string | null;
  SplitTestAssignmentID?: string | null;
}): void {
  if (row.Origin !== 'Simulated') {
    throw new Error('PersistSimulatedInterview requires Origin = Simulated.');
  }
  if (row.RespondentPersonID != null) {
    throw new Error('Simulated FormResponse MUST have RespondentPersonID = NULL.');
  }
  if (row.AnonymousSessionID != null) {
    throw new Error('Simulated FormResponse MUST have AnonymousSessionID = NULL.');
  }
  if (row.FormDistributionID != null) {
    throw new Error('Simulated FormResponse MUST have FormDistributionID = NULL.');
  }
  if (row.SplitTestVariantID != null || row.SplitTestAssignmentID != null) {
    throw new Error('Simulated FormResponse MUST NOT carry live SplitTest assignment/variant IDs.');
  }
}

/**
 * Private server writer for Simulated interview responses (spec §3.6A).
 *
 * - Never invokes `SaveResponse`.
 * - Never enqueues `FormAutomationEvent`, never consumes quotas, never sends emails or updates CRM.
 * - Idempotent on retry when `ExistingSimulatedResponseID` is already linked to the interview.
 * - Validates extracted answers through pure `validateAnswers` before persisting.
 */
export async function PersistSimulatedInterviewResponse(
  input: PersistSimulatedInterviewInput,
  provider: SimulatedWriterProvider,
  contextUser: UserInfo,
): Promise<PersistSimulatedInterviewResult> {
  if (input.ExistingSimulatedResponseID) {
    return {
      ResponseID: input.ExistingSimulatedResponseID,
      Origin: 'Simulated',
      ReusedExisting: true,
      PersistedAnswerCount: 0,
    };
  }

  const answerInputs: FormAnswerInput[] = [...input.ExtractedAnswers.entries()].map(
    ([questionId, value]) => toFormAnswerInput(questionId, value),
  );
  // Simulated personas are explicitly permitted to decline or say "I don't know" on required
  // questions (anti-agreeableness rule), so validate in 'draft' mode: every supplied answer is
  // strictly type/option checked without crashing on intentionally declined required questions.
  const validation = validateAnswers(input.Definition, answerInputs, 'draft');
  if (validation.errors.length > 0) {
    const details = validation.errors.map((e) => `${e.questionId}: ${e.message}`).join('; ');
    throw new Error(`Simulated interview ${input.InterviewID} failed form answer validation: ${details}`);
  }

  return RunInEntityTransaction(provider as Parameters<typeof RunInEntityTransaction>[0], async () => {
    const responseEntity = await provider.GetEntityObject(FORMS_ENTITY.FormResponse, contextUser);
    responseEntity.NewRecord();
    const record = responseEntity as unknown as Record<string, unknown> & {
      Save: (options?: { SkipEntityAIActions?: boolean; SkipEntityActions?: boolean }) => Promise<boolean>;
      LatestResult?: { CompleteMessage?: string };
      ID: string;
    };
    record['FormID'] = input.FormID;
    record['FormVersionID'] = input.FormVersionID;
    record['Status'] = 'Complete';
    record['Origin'] = 'Simulated';
    record['AuthorizedSimulatedWrite'] = true;
    record['RespondentPersonID'] = null;
    record['AnonymousSessionID'] = null;
    record['FormDistributionID'] = null;
    record['SplitTestVariantID'] = null;
    record['SplitTestAssignmentID'] = null;
    record['StartedAt'] = input.StartedAt;
    record['SubmittedAt'] = input.CompletedAt;
    record['SourceMetadata'] = JSON.stringify({
      Simulated: true,
      StudyID: input.StudyID,
      InterviewID: input.InterviewID,
      ExecutionGeneration: input.ExecutionGeneration,
    });

    AssertSimulatedResponseInvariants({
      Origin: String(record['Origin']),
      RespondentPersonID: record['RespondentPersonID'] as string | null,
      AnonymousSessionID: record['AnonymousSessionID'] as string | null,
      FormDistributionID: record['FormDistributionID'] as string | null,
      SplitTestVariantID: record['SplitTestVariantID'] as string | null,
      SplitTestAssignmentID: record['SplitTestAssignmentID'] as string | null,
    });

    const savedResponse = await record.Save({
      SkipEntityAIActions: true,
      SkipEntityActions: true,
    });
    if (!savedResponse) {
      throw new Error(
        `Failed to persist simulated FormResponse for interview ${input.InterviewID}: ${record.LatestResult?.CompleteMessage ?? 'unknown error'}`,
      );
    }

    const responseId = String(record.ID);
    const persistedCount = await persistSimulatedAnswers(
      responseId,
      validation.answers,
      provider,
      contextUser,
    );

    return {
      ResponseID: responseId,
      Origin: 'Simulated' as const,
      ReusedExisting: false,
      PersistedAnswerCount: persistedCount,
    };
  });
}

async function persistSimulatedAnswers(
  responseId: string,
  answers: ReadonlyArray<ValidatedAnswer>,
  provider: SimulatedWriterProvider,
  contextUser: UserInfo,
): Promise<number> {
  let count = 0;
  for (const ans of answers) {
    const answerEntity = await provider.GetEntityObject(FORMS_ENTITY.FormResponseAnswer, contextUser);
    answerEntity.NewRecord();
    const row = answerEntity as unknown as Record<string, unknown> & {
      Save: (options?: { SkipEntityAIActions?: boolean; SkipEntityActions?: boolean }) => Promise<boolean>;
      LatestResult?: { CompleteMessage?: string };
    };
    row['ResponseID'] = responseId;
    row['QuestionID'] = ans.question.id;
    if (ans.input.textValue !== undefined) row['TextValue'] = ans.input.textValue;
    if (ans.input.numericValue !== undefined) row['NumericValue'] = ans.input.numericValue;
    if (ans.input.booleanValue !== undefined) row['BooleanValue'] = ans.input.booleanValue;
    if (ans.input.dateValue !== undefined) row['DateValue'] = ans.input.dateValue;
    if (ans.input.jsonValue !== undefined) row['JSONValue'] = ans.input.jsonValue;

    const saved = await row.Save({ SkipEntityAIActions: true, SkipEntityActions: true });
    if (!saved) {
      throw new Error(
        `Failed to persist simulated FormResponseAnswer for question ${ans.question.id}: ${row.LatestResult?.CompleteMessage ?? 'unknown error'}`,
      );
    }
    count++;
  }
  return count;
}

function toFormAnswerInput(questionId: string, value: AnswerValue): FormAnswerInput {
  if (typeof value === 'number') {
    return { questionId, numericValue: value };
  }
  if (typeof value === 'boolean') {
    return { questionId, booleanValue: value };
  }
  if (Array.isArray(value)) {
    return { questionId, jsonValue: JSON.stringify(value) };
  }
  if (value !== null && typeof value === 'object') {
    return { questionId, jsonValue: JSON.stringify(value) };
  }
  return { questionId, textValue: value == null ? undefined : String(value) };
}
