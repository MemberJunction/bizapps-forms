/**
 * On-submit Action: **Forms: Score Response With Rubrics** (spec §3.3.2).
 *
 * Scores a completed Human response across all attached FormRubric bindings:
 * - Choice and numeric/rating bindings evaluate deterministically at $0 (zero LLM calls).
 * - Text/form-wide bindings invoke MJ Core's RubricEngine via `IRubricCoreBridge`,
 *   passing `SupersedesEvaluationID` when `SubmissionRevision > 1` updates a prior score.
 * - Fails loud if any required evaluation fails to persist/submit (e.g. missing runner permissions).
 * - Refuses `Origin = 'Simulated'` responses unconditionally (simulated scoring invokes the shared
 *   `FormRubricScoringEngine` directly from the study runner, never through the live automation queue).
 */
import { BaseAction } from '@memberjunction/actions';
import type { ActionResultSimple, RunActionParams } from '@memberjunction/actions-base';
import { RunView, type UserInfo } from '@memberjunction/core';
import { RegisterClass } from '@memberjunction/global';
import {
  extractChoiceValues,
  quoteSqlString,
  resolveVisibleQuestions,
  type mjBizAppsFormsFormScoreJobEntity,
  type PublishedFormDefinition,
} from '@mj-biz-apps/forms-entities';
import {
  AssertHumanOriginForBusinessPath,
  buildConditionAnswers,
  FORMS_ENTITY,
  FormRubricScoringEngine,
  loadFormResponseContext,
  resolveActionProvider,
  type ActionDataProvider,
  type BindingExecutionOutcome,
  type FormRubricBindingSpec,
  type IRubricCoreBridge,
  type ScorableResponseAnswer,
} from '@mj-biz-apps/forms-core-entities-server';
import { getStringParam, setOutputParam } from '../shared/action-params';

/** Injectable rubric scoring bridge (production binds to MJ Core ProviderRubricEngine; tests inject stub). */
let rubricCoreBridge: IRubricCoreBridge | null = null;

/** Injectable loader for a form version's active rubric bindings and prior revision evaluations. */
export type FormRubricBindingLoader = (input: {
  FormID: string;
  FormVersionID: string;
  ResponseID: string;
  SubmissionRevision: number;
  Provider: ActionDataProvider;
  ContextUser: UserInfo;
}) => Promise<{
  IsEmploymentOrAtsForm: boolean;
  Bindings: FormRubricBindingSpec[];
  PriorEvaluationIDsByBinding: Record<string, string>;
  PublishedDefinition?: PublishedFormDefinition | null;
}>;

let bindingLoader: FormRubricBindingLoader | null = null;

/** Configures the MJ Core rubric evaluation bridge used by this action. */
export function setFormsRubricCoreBridge(bridge: IRubricCoreBridge | null): void {
  rubricCoreBridge = bridge;
}

/** Configures the binding loader used by this action (defaults to DB loader reading FormRubric). */
export function setFormsRubricBindingLoader(loader: FormRubricBindingLoader | null): void {
  bindingLoader = loader;
}

interface RawFormRubricRow {
  ID: string;
  FormID: string;
  FormVersionID?: string | null;
  RubricID?: string | null;
  RubricVersionID?: string | null;
  Name?: string | null;
  Weight?: number | null;
  PassThreshold?: number | null;
  EvaluationMode?: string | null;
  IsActive?: boolean | number | null;
  QuestionBindingJSON?: string | null;
}

interface RawFormVersionRow {
  ID: string;
  DefinitionSnapshot?: string | null;
}

async function defaultLoadBindingsFromDb(input: {
  FormID: string;
  FormVersionID: string;
  ResponseID: string;
  SubmissionRevision: number;
  Provider: ActionDataProvider;
  ContextUser: UserInfo;
}): Promise<{
  IsEmploymentOrAtsForm: boolean;
  Bindings: FormRubricBindingSpec[];
  PriorEvaluationIDsByBinding: Record<string, string>;
  PublishedDefinition?: PublishedFormDefinition | null;
}> {
  const versionClause = input.FormVersionID
    ? ` AND (FormVersionID IS NULL OR FormVersionID=${quoteSqlString(input.FormVersionID)})`
    : '';
  const rubricRes = await input.Provider.RunView<RawFormRubricRow>(
    {
      EntityName: FORMS_ENTITY.FormRubric,
      ExtraFilter: `FormID=${quoteSqlString(input.FormID)} AND IsActive=1${versionClause}`,
      ResultType: 'simple',
    },
    input.ContextUser,
  );
  if (!rubricRes.Success) {
    throw new Error(`Could not load Form Rubrics for form '${input.FormID}': ${rubricRes.ErrorMessage || 'unknown error'}`);
  }

  let publishedDefinition: PublishedFormDefinition | null = null;
  if (input.FormVersionID) {
    const versionRes = await input.Provider.RunView<RawFormVersionRow>(
      {
        EntityName: FORMS_ENTITY.FormVersion,
        ExtraFilter: `ID=${quoteSqlString(input.FormVersionID)}`,
        Fields: ['ID', 'DefinitionSnapshot'],
        MaxRows: 1,
        ResultType: 'simple',
      },
      input.ContextUser,
    );
    const defJson = versionRes.Success ? versionRes.Results?.[0]?.DefinitionSnapshot : null;
    if (typeof defJson === 'string' && defJson.trim().length > 0) {
      try {
        publishedDefinition = JSON.parse(defJson) as PublishedFormDefinition;
      } catch {
        publishedDefinition = null;
      }
    }
  }

  const bindings: FormRubricBindingSpec[] = (rubricRes.Results ?? []).map((row) => {
    let parsedConfig: Record<string, unknown> = {};
    if (typeof row.QuestionBindingJSON === 'string' && row.QuestionBindingJSON.trim().length > 0) {
      try {
        parsedConfig = JSON.parse(row.QuestionBindingJSON) as Record<string, unknown>;
      } catch {
        parsedConfig = {};
      }
    }
    const modeFromRow =
      row.EvaluationMode === 'CohortBatch'
        ? 'Cohort'
        : ((parsedConfig['Mode'] as FormRubricBindingSpec['Mode']) ?? 'PerResponse');
    return {
      BindingID: row.ID,
      FormID: row.FormID,
      FormVersionID: row.FormVersionID ?? input.FormVersionID,
      QuestionID: typeof parsedConfig['QuestionID'] === 'string' ? parsedConfig['QuestionID'] : null,
      Label: row.Name ?? row.ID,
      RubricVersionID: row.RubricVersionID ?? null,
      Mode: modeFromRow,
      EvaluatorType:
        (parsedConfig['EvaluatorType'] as FormRubricBindingSpec['EvaluatorType']) ?? 'RuleBased',
      Weight: Number(row.Weight ?? 1),
      IsRequired: parsedConfig['IsRequired'] === true,
      IsGate: parsedConfig['IsGate'] === true,
      GateMinimumScore:
        typeof parsedConfig['GateMinimumScore'] === 'number'
          ? parsedConfig['GateMinimumScore']
          : (row.PassThreshold ?? null),
      MissingPolicy:
        (parsedConfig['MissingPolicy'] as FormRubricBindingSpec['MissingPolicy']) ??
        'ExcludeAndRedistribute',
      NumericRule: (parsedConfig['NumericRule'] as FormRubricBindingSpec['NumericRule']) ?? null,
      OptionPoints: (parsedConfig['OptionPoints'] as FormRubricBindingSpec['OptionPoints']) ?? null,
      MaxOptionPoints:
        typeof parsedConfig['MaxOptionPoints'] === 'number' ? parsedConfig['MaxOptionPoints'] : null,
    };
  });

  // Load prior completed FormScoreJob rows so re-scoring an edited response passes SupersedesEvaluationID.
  const priorEvaluationIDsByBinding: Record<string, string> = {};
  const priorJobsRes = await input.Provider.RunView<{
    FormRubricID: string;
    RubricEvaluationID: string | null;
  }>(
    {
      EntityName: 'MJ_BizApps_Forms: Form Score Jobs',
      ExtraFilter: `FormResponseID = ${quoteSqlString(input.ResponseID)} AND Status = 'Completed'`,
      Fields: ['FormRubricID', 'RubricEvaluationID'],
      OrderBy: '__mj_CreatedAt DESC',
      ResultType: 'simple',
    },
    input.ContextUser,
  );
  if (priorJobsRes.Success) {
    for (const job of priorJobsRes.Results ?? []) {
      if (job.FormRubricID && job.RubricEvaluationID && !priorEvaluationIDsByBinding[job.FormRubricID]) {
        priorEvaluationIDsByBinding[job.FormRubricID] = job.RubricEvaluationID;
      }
    }
  }

  return {
    IsEmploymentOrAtsForm: false,
    Bindings: bindings,
    PriorEvaluationIDsByBinding: priorEvaluationIDsByBinding,
    PublishedDefinition: publishedDefinition,
  };
}

/**
 * Persists `FormScoreJob` rows for every binding outcome and marks prior `Completed` jobs for the
 * same `(FormResponseID, FormRubricID)` as `Superseded`.
 */
async function persistFormScoreJobs(input: {
  FormID: string;
  ResponseID: string;
  SubmissionRevision: number;
  Outcomes: ReadonlyArray<BindingExecutionOutcome>;
  Provider: ActionDataProvider;
  ContextUser: UserInfo;
}): Promise<void> {
  const rv = new RunView(input.Provider);
  const triggerReason: mjBizAppsFormsFormScoreJobEntity['TriggerReason'] =
    input.SubmissionRevision > 1 ? 'RevisionRescore' : 'OnSubmit';

  const supersedePriorCompleted = async (
    bindingId: string,
    excludeJobId?: string | null,
  ): Promise<void> => {
    const priorRes = await rv.RunView<mjBizAppsFormsFormScoreJobEntity>(
      {
        EntityName: 'MJ_BizApps_Forms: Form Score Jobs',
        ExtraFilter: `FormResponseID = ${quoteSqlString(input.ResponseID)} AND FormRubricID = ${quoteSqlString(bindingId)} AND Status = 'Completed'`,
        ResultType: 'entity_object',
      },
      input.ContextUser,
    );
    if (!priorRes.Success) {
      throw new Error(
        `Could not query prior FormScoreJob rows for binding '${bindingId}': ${priorRes.ErrorMessage ?? 'query failed'}`,
      );
    }
    for (const prev of priorRes.Results ?? []) {
      if (excludeJobId && prev.ID === excludeJobId) {
        continue;
      }
      prev.Status = 'Superseded';
      const updated = await prev.Save();
      if (!updated) {
        throw new Error(
          `Could not mark prior FormScoreJob '${prev.ID}' as Superseded: ${prev.LatestResult?.CompleteMessage ?? 'save failed'}`,
        );
      }
    }
  };

  for (const outcome of input.Outcomes) {
    // If an edit hid or cleared an answer, supersede any prior Completed score so stale scores
    // do not remain current on the edited response.
    if (outcome.Status === 'NotApplicable' || outcome.Status === 'MissingAnswer') {
      await supersedePriorCompleted(outcome.BindingID);
      continue;
    }

    // Save the NEW FormScoreJob FIRST so a failed insert never orphans/loses the prior score.
    const job = await input.Provider.GetEntityObject<mjBizAppsFormsFormScoreJobEntity>(
      'MJ_BizApps_Forms: Form Score Jobs',
      input.ContextUser,
    );
    if (!job || typeof job.NewRecord !== 'function') {
      throw new Error(
        `Provider did not return a saveable MJ_BizApps_Forms: Form Score Jobs entity for binding '${outcome.BindingID}'.`,
      );
    }
    const now = new Date();
    job.NewRecord();
    job.FormID = input.FormID;
    job.FormResponseID = input.ResponseID;
    job.FormRubricID = outcome.BindingID;
    job.Status = outcome.Status === 'Scored' ? 'Completed' : 'Failed';
    job.TriggerReason = triggerReason;
    job.RubricEvaluationID = outcome.EvaluationID ?? null;
    job.SupersedesEvaluationID = outcome.SupersededEvaluationID ?? null;
    job.CompositeScore = outcome.NormalizedScore ?? null;
    job.PassBand = outcome.Status === 'Scored' ? 'Scored' : outcome.Status;
    job.ResultJSON = JSON.stringify(outcome);
    job.ErrorMessage = outcome.Status === 'Failed' ? (outcome.ErrorMessage ?? 'Rubric scoring failed') : null;
    job.StartedAt = now;
    job.CompletedAt = now;
    const saved = await job.Save();
    if (!saved) {
      throw new Error(
        `Failed to save FormScoreJob for binding '${outcome.BindingID}': ${job.LatestResult?.CompleteMessage ?? 'save returned false'}`,
      );
    }

    // Mark prior Completed jobs as Superseded ONLY AFTER the replacement Scored job persisted.
    if (outcome.Status === 'Scored') {
      await supersedePriorCompleted(outcome.BindingID, job.ID);
    }
  }
}

@RegisterClass(BaseAction, 'Forms: Score Response With Rubrics')
export class ScoreResponseWithRubricsAction extends BaseAction {
  protected async InternalRunAction(params: RunActionParams): Promise<ActionResultSimple> {
    const responseId = getStringParam(params, 'FormResponseID');
    if (!responseId) {
      return { Success: false, ResultCode: 'MISSING_PARAMETERS', Message: 'FormResponseID parameter is required.' };
    }

    const provider = resolveActionProvider(params);
    const loaded = await loadFormResponseContext(responseId, params.ContextUser, provider);
    if (loaded.status === 'absent') {
      return { Success: true, ResultCode: 'SKIPPED', Message: `FormResponse '${responseId}' not found.` };
    }
    if (loaded.status === 'failed') {
      const isSimulated = loaded.error.includes('Forms Origin Containment');
      return {
        Success: false,
        ResultCode: isSimulated ? 'SIMULATED_ORIGIN_REFUSED' : 'RESPONSE_LOAD_FAILED',
        Message: isSimulated
          ? loaded.error
          : `Could not load FormResponse '${responseId}': ${loaded.error}`,
      };
    }

    const ctx = loaded.context;
    const responseOrigin = (ctx.response as unknown as { Origin?: string | null }).Origin;
    try {
      AssertHumanOriginForBusinessPath(responseOrigin, 'Forms: Score Response With Rubrics (on-submit automation)');
    } catch (error) {
      return {
        Success: false,
        ResultCode: 'SIMULATED_ORIGIN_REFUSED',
        Message: error instanceof Error ? error.message : String(error),
      };
    }

    const submissionRevision =
      Number((ctx.response as unknown as { SubmissionRevision?: number }).SubmissionRevision ?? 1) || 1;
    const formVersionId = String(
      (ctx.response as unknown as { FormVersionID?: string }).FormVersionID ?? '',
    );

    const activeLoader = bindingLoader ?? defaultLoadBindingsFromDb;
    let loadedBindings: Awaited<ReturnType<FormRubricBindingLoader>>;
    try {
      loadedBindings = await activeLoader({
        FormID: ctx.form.ID,
        FormVersionID: formVersionId,
        ResponseID: responseId,
        SubmissionRevision: submissionRevision,
        Provider: provider,
        ContextUser: params.ContextUser,
      });
    } catch (error) {
      return {
        Success: false,
        ResultCode: 'RUBRIC_SCORING_FAILED',
        Message: `Could not load rubric bindings for response '${responseId}': ${error instanceof Error ? error.message : String(error)}`,
      };
    }

    if (loadedBindings.Bindings.length === 0) {
      setOutputParam(params, 'ScoredCount', 0);
      setOutputParam(params, 'OverallNormalizedScore', null);
      return { Success: true, ResultCode: 'SKIPPED', Message: 'Form version has no attached rubrics.' };
    }

    // Do NOT abort free deterministic ($0 RuleBased) rubrics when an LLM core bridge is missing:
    // run FormRubricScoringEngine over all bindings so deterministic rubrics still compute and
    // persist FormScoreJob rows, while unbridged LLM bindings record Failed cleanly.
    const needsCoreBridge = loadedBindings.Bindings.some(
      (b) => b.Mode !== 'Cohort' && b.EvaluatorType !== 'RuleBased',
    );
    const hasOnlyCoreBindings =
      needsCoreBridge &&
      loadedBindings.Bindings.every((b) => b.Mode === 'Cohort' || b.EvaluatorType !== 'RuleBased');
    if (hasOnlyCoreBindings && !rubricCoreBridge) {
      return {
        Success: false,
        ResultCode: 'RUBRIC_BRIDGE_UNAVAILABLE',
        Message: 'MJ Core RubricEngine bridge is not configured; cannot score LLM/Decision rubrics.',
      };
    }

    let visibleQuestionIds: Set<string> | null = null;
    if (loadedBindings.PublishedDefinition) {
      const conditionAnswers = buildConditionAnswers(
        loadedBindings.PublishedDefinition,
        ctx.canonicalAnswers,
      );
      const visible = resolveVisibleQuestions(
        loadedBindings.PublishedDefinition.pages,
        conditionAnswers,
      );
      visibleQuestionIds = new Set(visible.map((q) => q.id.toLowerCase()));
    }

    const scorableAnswers: ScorableResponseAnswer[] = ctx.answers.map((a) => ({
      AnswerID: a.answerId,
      QuestionID: a.questionId,
      QuestionPrompt: a.prompt,
      TextValue: a.textValue ?? null,
      NumericValue: a.numericValue ?? null,
      SelectedValues: extractChoiceValues({ TextValue: a.textValue, JSONValue: a.jsonValue }),
      IsHidden: visibleQuestionIds !== null ? !visibleQuestionIds.has(a.questionId.toLowerCase()) : false,
    }));

    // Ensure hidden bound questions that were never shown (and thus have no answer row) are marked
    // IsHidden: true so FormRubricScoringEngine treats them as NotApplicable instead of MissingAnswer.
    if (visibleQuestionIds !== null) {
      const presentQuestionIds = new Set(scorableAnswers.map((a) => a.QuestionID.toLowerCase()));
      for (const b of loadedBindings.Bindings) {
        if (!b.QuestionID) continue;
        const qKey = b.QuestionID.toLowerCase();
        if (!presentQuestionIds.has(qKey) && !visibleQuestionIds.has(qKey)) {
          scorableAnswers.push({
            AnswerID: '',
            QuestionID: b.QuestionID,
            QuestionPrompt: b.Label,
            TextValue: null,
            NumericValue: null,
            SelectedValues: [],
            IsHidden: true,
          });
          presentQuestionIds.add(qKey);
        }
      }
    }

    const result = await FormRubricScoringEngine.Instance.ScoreResponse(
      {
        FormID: ctx.form.ID,
        FormVersionID: formVersionId,
        ResponseID: responseId,
        SubmissionRevision: submissionRevision,
        Origin: 'Human',
        IsEmploymentOrAtsForm: loadedBindings.IsEmploymentOrAtsForm,
        Bindings: loadedBindings.Bindings,
        Answers: scorableAnswers,
        PriorEvaluationIDsByBinding: loadedBindings.PriorEvaluationIDsByBinding,
      },
      rubricCoreBridge ?? {
        EvaluateAndVerifySubmitted: async () => {
          throw new Error('Rubric core bridge unavailable.');
        },
      },
      params.ContextUser,
    );

    // Persist FormScoreJob rows loudly (never swallow DB write failures or return SUCCESS when persistence fails)
    try {
      await persistFormScoreJobs({
        FormID: ctx.form.ID,
        ResponseID: responseId,
        SubmissionRevision: submissionRevision,
        Outcomes: result.Outcomes,
        Provider: provider,
        ContextUser: params.ContextUser,
      });
    } catch (persistErr) {
      return {
        Success: false,
        ResultCode: 'SCORE_JOB_PERSIST_FAILED',
        Message: `Could not persist FormScoreJob results for response '${responseId}': ${persistErr instanceof Error ? persistErr.message : String(persistErr)}`,
      };
    }

    const scoredCount = result.Outcomes.filter((o) => o.Status === 'Scored').length;
    setOutputParam(params, 'ScoredCount', scoredCount);
    setOutputParam(params, 'OverallNormalizedScore', result.Rollup.NormalizedScore);
    setOutputParam(params, 'RollupStatus', result.Rollup.Status);
    setOutputParam(params, 'TotalCostUSD', result.TotalCostUSD);

    if (!result.Success) {
      const bridgeMissing = needsCoreBridge && !rubricCoreBridge;
      return {
        Success: false,
        ResultCode: bridgeMissing ? 'RUBRIC_BRIDGE_UNAVAILABLE' : 'RUBRIC_SCORING_FAILED',
        Message: `Rubric scoring failed for response '${responseId}' (${scoredCount} deterministic rubric(s) persisted): ${result.Errors.join('; ')}`,
      };
    }

    return {
      Success: true,
      ResultCode: 'SUCCESS',
      Message: `Scored ${scoredCount} rubric binding(s) for response '${responseId}' (rollup: ${result.Rollup.Status}).`,
    };
  }
}
