import { describe, it, expect, vi } from 'vitest';
import type { UserInfo } from '@memberjunction/core';
import type {
  FormArmV1,
  FormArmValidationTarget,
  IRecordDigestReader,
  PublishedFormDefinition,
  RecordDigestSnapshot,
} from '@mj-biz-apps/forms-entities';
import {
  ANTI_AGREEABLENESS_PERSONA_RULES,
  AssertHumanOriginForBusinessPath,
  AssertSimulatedResponseInvariants,
  EnforceHumanOriginFilter,
  EnforceHumanParentAnswerFilter,
  FormRubricScoringEngine,
  FormSplitTestEngine,
  FormsCohortUniquenessEngine,
  FormsSurfaceAdapter,
  FormStudyInterviewRunner,
  InMemoryFormRenderProofStore,
  PersistSimulatedInterviewResponse,
  type IRubricCoreBridge,
  type IStudyAgentExecutor,
  type SimulatedWriterProvider,
} from './index.js';

const mockUser = { ID: 'user-1', Name: 'Researcher', Email: 'researcher@icf.example' } as UserInfo;

const sampleFormDef: PublishedFormDefinition = {
  formId: '11111111-1111-1111-1111-111111111111',
  formVersionId: '22222222-2222-2222-2222-222222222222',
  name: 'Universal Inbox Study',
  renderMode: 'OneQuestion',
  settings: { anonymousAllowed: false, captchaRequired: false },
  styleTokens: { cssVariables: {} },
  automations: [],
  endScreens: [],
  pages: [
    {
      id: 'page-1',
      title: 'Questions',
      displayOrder: 1,
      questions: [
        { id: 'q1', type: 'LongText', prompt: 'Current email workflow?', isRequired: true, displayOrder: 1, options: [] },
        { id: 'q5', type: 'Rating', prompt: 'Relevance 1-5?', isRequired: true, displayOrder: 2, options: [] },
        {
          id: 'q10',
          type: 'SingleChoice',
          prompt: 'Most likely action?',
          isRequired: true,
          displayOrder: 3,
          options: [
            { id: 'opt-1', value: 'nothing', label: 'Do nothing', displayOrder: 1 },
            { id: 'opt-2', value: 'demo', label: 'Take a demo', displayOrder: 2 },
            { id: 'opt-3', value: 'pilot', label: 'Run a pilot', displayOrder: 3 },
          ],
        },
      ],
    },
  ],
};

function createFakeWriterProvider(): {
  provider: SimulatedWriterProvider;
  savedRows: Array<{ entityName: string; data: Record<string, unknown>; options: unknown }>;
} {
  const savedRows: Array<{ entityName: string; data: Record<string, unknown>; options: unknown }> = [];
  let seq = 1;
  const provider: SimulatedWriterProvider = {
    SupportsEntityTransactions: false,
    GetEntityObject: (async (entityName: string) => {
      const data: Record<string, unknown> = { ID: `sim-row-${seq++}` };
      return new Proxy(data, {
        get(target, prop) {
          if (prop === 'NewRecord') return () => {};
          if (prop === 'Save') {
            return async (options?: unknown) => {
              savedRows.push({ entityName, data: { ...target }, options });
              return true;
            };
          }
          if (prop === 'LatestResult') return { CompleteMessage: '' };
          return target[prop as string];
        },
        set(target, prop, value) {
          target[prop as string] = value;
          return true;
        },
      });
    }) as SimulatedWriterProvider['GetEntityObject'],
  };
  return { provider, savedRows };
}

describe('Origin Containment & Private Simulated Writer', () => {
  it('enforces Human-only filters on ordinary reads and refuses Simulated on business paths', () => {
    expect(EnforceHumanOriginFilter("FormID='f1'")).toBe("(FormID='f1') AND Origin='Human'");
    expect(EnforceHumanOriginFilter(undefined)).toBe("Origin='Human'");
    expect(
      EnforceHumanOriginFilter("FormID='f1'", {
        StudyID: 's1',
        AuthorizedByUserID: 'u1',
        Reason: 'StudyAnalysis',
      }),
    ).toBe("FormID='f1'");

    expect(
      EnforceHumanParentAnswerFilter("QuestionID='q1'", '[__mj_BizAppsForms].[vwFormResponses]'),
    ).toContain("Origin='Human'");

    expect(() => AssertHumanOriginForBusinessPath('Simulated', 'AutomationOutbox')).toThrow(/Simulated/i);
    expect(() => AssertHumanOriginForBusinessPath('Human', 'AutomationOutbox')).not.toThrow();

    expect(() =>
      AssertSimulatedResponseInvariants({ Origin: 'Simulated', RespondentPersonID: 'p1' }),
    ).toThrow(/RespondentPersonID/);
  });

  it('persists Simulated response with Origin=Simulated, NULL person/distribution/split links, and skips actions', async () => {
    const { provider, savedRows } = createFakeWriterProvider();
    const res = await PersistSimulatedInterviewResponse(
      {
        FormID: sampleFormDef.formId,
        FormVersionID: sampleFormDef.formVersionId,
        StudyID: 'study-1',
        InterviewID: 'int-1',
        ExecutionGeneration: 1,
        Definition: sampleFormDef,
        ExtractedAnswers: new Map<string, string | number | boolean | string[]>([
          ['q1', 'Shared Outlook aliases and Teams'],
          ['q5', 4],
          ['q10', 'demo'],
        ]),
        StartedAt: new Date('2026-12-29T10:00:00Z'),
        CompletedAt: new Date('2026-12-29T10:02:00Z'),
      },
      provider,
      mockUser,
    );

    expect(res.Origin).toBe('Simulated');
    expect(res.ReusedExisting).toBe(false);
    expect(res.PersistedAnswerCount).toBe(3);
    expect(savedRows.length).toBe(4);
    expect(savedRows[0].data['Origin']).toBe('Simulated');
    expect(savedRows[0].data['RespondentPersonID']).toBeNull();
    expect(savedRows[0].data['FormDistributionID']).toBeNull();
    expect(savedRows[0].data['SplitTestVariantID']).toBeNull();
    expect(savedRows[0].options).toEqual({ SkipEntityAIActions: true, SkipEntityActions: true });

    // Retry idempotency: reuses existing response without creating duplicates
    const retry = await PersistSimulatedInterviewResponse(
      {
        FormID: sampleFormDef.formId,
        FormVersionID: sampleFormDef.formVersionId,
        StudyID: 'study-1',
        InterviewID: 'int-1',
        ExecutionGeneration: 1,
        Definition: sampleFormDef,
        ExtractedAnswers: new Map(),
        StartedAt: new Date(),
        CompletedAt: new Date(),
        ExistingSimulatedResponseID: res.ResponseID,
      },
      provider,
      mockUser,
    );
    expect(retry.ReusedExisting).toBe(true);
    expect(retry.ResponseID).toBe(res.ResponseID);
    expect(savedRows.length).toBe(4);
  });
});

describe('Workstream 1 — FormRubricScoringEngine & FormsCohortUniquenessEngine', () => {
  it('scores deterministic rules at $0, supersedes prior LLM evaluation on revision 2, and fails loud on uncommitted saves', async () => {
    const evalSpy = vi.fn<IRubricCoreBridge['EvaluateAndVerifySubmitted']>().mockResolvedValue({
      EvaluationID: 'ev-new-2',
      VerifiedStatus: 'Submitted',
      NormalizedScore: 0.9,
      CostUSD: 0.012,
    });
    const bridge: IRubricCoreBridge = { EvaluateAndVerifySubmitted: evalSpy };

    const result = await FormRubricScoringEngine.Instance.ScoreResponse(
      {
        FormID: 'f1',
        FormVersionID: 'fv1',
        ResponseID: 'resp-1',
        SubmissionRevision: 2,
        Origin: 'Human',
        IsEmploymentOrAtsForm: false,
        PriorEvaluationIDsByBinding: { 'b-q1': 'ev-prior-1' },
        Bindings: [
          {
            BindingID: 'b-q1',
            FormID: 'f1',
            FormVersionID: 'fv1',
            QuestionID: 'q1',
            Label: 'Problem Strength',
            RubricVersionID: 'rv-1',
            Mode: 'Individual',
            EvaluatorType: 'LLM',
            Weight: 0.6,
            IsRequired: true,
            IsGate: false,
            GateMinimumScore: null,
            MissingPolicy: 'Fail',
          },
          {
            BindingID: 'b-q5',
            FormID: 'f1',
            FormVersionID: 'fv1',
            QuestionID: 'q5',
            Label: 'Relevance',
            RubricVersionID: null,
            Mode: 'Individual',
            EvaluatorType: 'RuleBased',
            Weight: 0.4,
            IsRequired: true,
            IsGate: false,
            GateMinimumScore: null,
            MissingPolicy: 'Exclude',
            NumericRule: { MinValue: 1, MaxValue: 5, HigherIsBetter: true },
          },
        ],
        Answers: [
          { AnswerID: 'a1', QuestionID: 'q1', QuestionPrompt: 'What goes wrong?', TextValue: '11% miss SLA.', NumericValue: null, SelectedValues: [], IsHidden: false },
          { AnswerID: 'a5', QuestionID: 'q5', QuestionPrompt: 'Relevance?', TextValue: null, NumericValue: 4, SelectedValues: [], IsHidden: false },
        ],
      },
      bridge,
      mockUser,
    );

    expect(result.Success).toBe(true);
    expect(evalSpy).toHaveBeenCalledTimes(1);
    expect(evalSpy.mock.calls[0][0].SupersedesEvaluationID).toBe('ev-prior-1');
    expect(result.Rollup.NormalizedScore).toBeCloseTo(0.6 * 0.9 + 0.4 * 0.75, 5);

    // Fail-loud when core evaluation did not reach Submitted (e.g. missing role permission)
    const failingBridge: IRubricCoreBridge = {
      EvaluateAndVerifySubmitted: async () => ({
        EvaluationID: 'ev-draft',
        VerifiedStatus: 'Failed',
        NormalizedScore: null,
        CostUSD: 0,
        ErrorMessage: 'Permission denied on MJ: Rubric Evaluations',
      }),
    };
    const failed = await FormRubricScoringEngine.Instance.ScoreResponse(
      {
        FormID: 'f1',
        FormVersionID: 'fv1',
        ResponseID: 'resp-1',
        SubmissionRevision: 1,
        Origin: 'Human',
        IsEmploymentOrAtsForm: false,
        Bindings: [
          {
            BindingID: 'b-q1',
            FormID: 'f1',
            FormVersionID: 'fv1',
            QuestionID: 'q1',
            Label: 'Problem Strength',
            RubricVersionID: 'rv-1',
            Mode: 'Individual',
            EvaluatorType: 'LLM',
            Weight: 1,
            IsRequired: true,
            IsGate: false,
            GateMinimumScore: null,
            MissingPolicy: 'Fail',
          },
        ],
        Answers: [
          { AnswerID: 'a1', QuestionID: 'q1', QuestionPrompt: 'Q', TextValue: 'Answer', NumericValue: null, SelectedValues: [], IsHidden: false },
        ],
      },
      failingBridge,
      mockUser,
    );
    expect(failed.Success).toBe(false);
    expect(failed.Rollup.Status).toBe('Incomplete');
    expect(failed.Rollup.NormalizedScore).toBeNull();
  });

  it('strictly isolates Human vs Simulated cohorts and reuses cached blinded pairwise judgments', async () => {
    const judgeSpy = vi.fn().mockResolvedValue({ DistinctivenessScore: 0.82, Rationale: 'Unique IT staffing bottleneck' });
    const cache = new Map();
    const partition = {
      TenantKey: 'icf',
      FormVersionID: 'fv1',
      QuestionID: 'q11',
      WordingHash: 'wh1',
      ArmKey: 'B',
      Origin: 'Human' as const,
      StudyID: null,
      ConditionKey: null,
    };

    // Mixed pool must throw immediately
    await expect(
      FormsCohortUniquenessEngine.Instance.EvaluateCohort({
        Partition: partition,
        Candidates: [
          { AnswerID: 'a1', ResponseID: 'r1', Origin: 'Human', StudyID: null, ConditionKey: null, ArmKey: 'B', Text: 'AMS cutover' },
          { AnswerID: 'a2', ResponseID: 'r2', Origin: 'Simulated', StudyID: 's1', ConditionKey: 'FullDigest', ArmKey: 'B', Text: 'Budget freeze' },
        ],
        JudgeConfigHash: 'jcfg-1',
        Judge: { JudgePair: judgeSpy },
      }),
    ).rejects.toThrow(/never share a cohort/i);

    const humanPool = [
      { AnswerID: 'a1', ResponseID: 'r1', Origin: 'Human' as const, StudyID: null, ConditionKey: null, ArmKey: 'B', Text: 'AMS cutover in June' },
      { AnswerID: 'a2', ResponseID: 'r2', Origin: 'Human' as const, StudyID: null, ConditionKey: null, ArmKey: 'B', Text: 'Board approval cycle' },
    ];
    const first = await FormsCohortUniquenessEngine.Instance.EvaluateCohort({
      Partition: partition,
      Candidates: humanPool,
      JudgeConfigHash: 'jcfg-1',
      Judge: { JudgePair: judgeSpy },
      Cache: cache,
    });
    expect(first.FreshJudgments).toBe(2);
    expect(first.CacheHits).toBe(0);
    expect(first.PopulationSize).toBe(2);

    const second = await FormsCohortUniquenessEngine.Instance.EvaluateCohort({
      Partition: partition,
      Candidates: humanPool,
      JudgeConfigHash: 'jcfg-1',
      Judge: { JudgePair: judgeSpy },
      Cache: cache,
    });
    expect(second.FreshJudgments).toBe(0);
    expect(second.CacheHits).toBe(2);
  });
});

describe('Workstream 2 — FormSplitTestEngine & FormsSurfaceAdapter', () => {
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
        ],
      },
    ],
  };

  it('resolves Principal vs consented Visitor vs unconsented null and enforces single-claim render proofs', async () => {
    const adapter = new FormsSurfaceAdapter();
    expect(adapter.SurfaceKind).toBe('Form');
    expect(
      adapter.ResolveSubject({
        FormID: 'f1',
        FormVersionID: 'fv-1',
        DistributionID: 'd1',
        RespondentPersonID: 'p-1',
        PersonEntityID: 'ent-person',
        HasFunctionalConsent: false,
        BaseTarget: baseTarget,
      })?.SubjectKind,
    ).toBe('Principal');

    expect(
      adapter.ResolveSubject({
        FormID: 'f1',
        FormVersionID: 'fv-1',
        DistributionID: 'd1',
        ConsentedVisitorID: 'v-1',
        HasFunctionalConsent: false,
        BaseTarget: baseTarget,
      }),
    ).toBeNull();

    const store = new InMemoryFormRenderProofStore();
    const armB: FormArmV1 = {
      SchemaVersion: 1,
      ArmKey: 'B',
      PitchStatement: 'Sovereignty pitch',
      QuestionOverrides: [{ QuestionID: 'q-10', OptionDisplayOrder: ['demo', 'nothing'] }],
    };

    const issued = await FormSplitTestEngine.Instance.IssueRenderProof({
      Origin: 'Human',
      FormExperimentID: 'exp-1',
      Context: {
        FormID: 'f1',
        FormVersionID: 'fv-1',
        DistributionID: 'd1',
        ConsentedVisitorID: 'v-1',
        HasFunctionalConsent: true,
        BaseTarget: baseTarget,
      },
      Assignment: {
        AssignmentID: 'asgn-1',
        SplitTestID: 'st-1',
        VariantID: 'var-b',
        VariantKey: 'B',
        IsControl: false,
        IsHoldout: false,
        ArmOverride: armB,
      },
      SubjectKey: 'v:v-1',
      Store: store,
    });

    const firstExpose = await FormSplitTestEngine.Instance.RecordDisplayedArm({
      OpaqueHandle: issued.OpaqueHandle,
      SubjectKey: 'v:v-1',
      Store: store,
    });
    expect(firstExpose.FirstExposureClaimed).toBe(true);

    const duplicateExpose = await FormSplitTestEngine.Instance.RecordDisplayedArm({
      OpaqueHandle: issued.OpaqueHandle,
      SubjectKey: 'v:v-1',
      Store: store,
    });
    expect(duplicateExpose.FirstExposureClaimed).toBe(false);

    const resolvedSave = await FormSplitTestEngine.Instance.ResolveRenderProofForSave({
      Origin: 'Human',
      OpaqueHandle: issued.OpaqueHandle,
      SubjectKey: 'v:v-1',
      FormID: 'f1',
      FormVersionID: 'fv-1',
      FormDistributionID: 'd1',
      FormResponseID: 'resp-1',
      BaseTarget: baseTarget,
      Store: store,
    });
    expect(resolvedSave.SplitTestVariantID).toBe('var-b');
    expect(resolvedSave.EffectiveTarget.Questions[0].Options?.map((o) => o.Value)).toEqual(['demo', 'nothing']);

    const manualMetrics = FormSplitTestEngine.Instance.BuildManualRubricGoalMetrics({
      GoalID: 'goal-rubric',
      RubricPassThreshold: 0.8,
      Responses: [
        { Origin: 'Human', AssignmentID: 'asgn-1', VariantID: 'var-b', IsExposed: true, Status: 'Complete', NormalizedRubricScore: 0.85 },
        { Origin: 'Simulated', AssignmentID: 'asgn-sim', VariantID: 'var-b', IsExposed: true, Status: 'Complete', NormalizedRubricScore: 0.99 },
      ],
    });
    expect(manualMetrics['var-b:goal-rubric']).toEqual({ ConversionsCount: 1, ValueSum: 0.85 });
  });
});

describe('Workstream 3 — FormStudyInterviewRunner (Same-Person Both Arms & RecordDigest Boundary)', () => {
  const cleanDigest: RecordDigestSnapshot = {
    RecordDigestID: 'rd-henrik',
    ArtifactVersionID: 'av-4',
    DigestTypeKey: 'common.person.research',
    EntityName: 'MJ_BizApps_Common: People',
    RecordID: 'person-henrik',
    VersionNumber: 4,
    GeneratedAt: '2026-12-28T12:00:00Z',
    SourceHash: 'src-1',
    PolicyHash: 'pol-1',
    MarkdownContent: 'Henrik Lindqvist, CIO at Nordic Dairy Association. Prioritizing payment cutover and GDPR.',
    Manifest: {
      IncludedFormIDs: ['unrelated-form'],
      LatestEvidenceAvailableAt: '2026-12-27T00:00:00Z',
      ContainsUnconfirmedNamesake: false,
      ContainsSensitivePersonalAttributes: false,
    },
  };

  it('runs same-person both-arms interviews with pre-pitch ordering, anti-agreeableness instructions, and quote verification', async () => {
    const digestReader: IRecordDigestReader = {
      ReadApprovedDigest: async () => cleanDigest,
    };
    const seenPersonaPrompts: string[] = [];
    const agentExecutor: IStudyAgentExecutor = {
      RunAgentTurn: async (req) => {
        if (req.Role === 'Interviewer') {
          return { Text: req.ConversationMessages.at(-1)?.content ?? 'Question', AgentRunID: 'run-i', CostUSD: 0.01 };
        }
        if (req.Role === 'Persona') {
          seenPersonaPrompts.push(req.SystemInstructions);
          const lastQ = req.ConversationMessages.at(-1)?.content ?? '';
          if (lastQ.includes('Q1:')) {
            return { Text: 'Three shared Exchange mailboxes and Teams.', AgentRunID: 'run-p1', CostUSD: 0.02 };
          }
          if (lastQ.includes('Q5:')) {
            return { Text: 'Relevance is a 4 out of 5 given EU sovereignty.', AgentRunID: 'run-p2', CostUSD: 0.02 };
          }
          return { Text: 'I would take a demo first before committing staff.', AgentRunID: 'run-p3', CostUSD: 0.02 };
        }
        return {
          Text: JSON.stringify([
            { QuestionID: 'q1', QuestionCode: 'Q1', Value: 'Three shared Exchange mailboxes and Teams.', SupportingQuote: 'Three shared Exchange mailboxes and Teams.', TurnIndex: 1 },
            { QuestionID: 'q5', QuestionCode: 'Q5', Value: 4, SupportingQuote: 'Relevance is a 4 out of 5', TurnIndex: 4 },
            { QuestionID: 'q10', QuestionCode: 'Q10', Value: 'demo', SupportingQuote: 'I would take a demo first', TurnIndex: 6 },
          ]),
          AgentRunID: 'run-e',
          CostUSD: 0.01,
        };
      },
    };

    const { provider } = createFakeWriterProvider();
    const baseInput = {
      StudyID: 'study-ui',
      ExecutionGeneration: 1,
      FormID: sampleFormDef.formId,
      FormVersionID: sampleFormDef.formVersionId,
      PersonID: 'person-henrik',
      Questions: [
        { QuestionID: 'q1', QuestionCode: 'Q1', Prompt: 'Current email workflow?', Phase: 'PrePitch' as const },
        { QuestionID: 'q5', QuestionCode: 'Q5', Prompt: 'Relevance 1-5?', Phase: 'PostPitch' as const },
        { QuestionID: 'q10', QuestionCode: 'Q10', Prompt: 'Most likely action?', Phase: 'PostPitch' as const, Options: ['nothing', 'demo', 'pilot'] },
      ],
      FormDefinition: sampleFormDef,
      PersonaAgentID: 'ag-persona',
      InterviewerAgentID: 'ag-interviewer',
      ExtractorAgentID: 'ag-extractor',
      ModelID: 'gpt-6.3-astra',
      VendorID: 'openai',
      ExclusionPolicy: {
        ExcludedFormIDs: [sampleFormDef.formId],
        KnowledgeCutoffAt: '2026-12-28T00:00:00Z',
        DigestTypeKey: 'common.person.research',
      },
      DigestReader: digestReader,
      AgentExecutor: agentExecutor,
      WriterProvider: provider,
      BudgetRemainingUSD: 100,
    };

    const paired = await FormStudyInterviewRunner.Instance.RunSamePersonBothArms(
      { ...baseInput, InterviewID: 'int-a', ArmKey: 'A', PitchStatement: 'Productivity pitch' },
      { ...baseInput, InterviewID: 'int-b', ArmKey: 'B', PitchStatement: 'Sovereignty pitch' },
      mockUser,
    );

    expect(paired.ArmA.Status).toBe('Completed');
    expect(paired.ArmB.Status).toBe('Completed');
    expect(paired.ArmA.DigestVersionID).toBe('av-4');
    expect(paired.ArmB.DigestVersionID).toBe('av-4');
    expect(paired.ArmA.SimulatedResponseID).toBeTruthy();
    expect(paired.ArmB.SimulatedResponseID).toBeTruthy();
    expect(paired.ArmA.SimulatedResponseID).not.toBe(paired.ArmB.SimulatedResponseID);
    expect(seenPersonaPrompts[0]).toContain(ANTI_AGREEABLENESS_PERSONA_RULES);
  });

  it('refuses Single-Person Compare without Restricted Named-People Reviewer role', () => {
    expect(() =>
      FormStudyInterviewRunner.Instance.BuildSinglePersonComparison(
        {
          PersonID: 'p1',
          PersonDisplayName: 'Miriam Okafor',
          PersonRoleAndOrg: 'ED, Atlantic Food Guild',
          Questions: [{ Code: 'Q5', Label: 'Q5' }],
          RealColumn: {
            ColumnID: 'r1',
            Origin: 'Human',
            Label: 'Real',
            ModelVersion: null,
            DigestVersion: null,
            ArmKey: 'B',
            AnsweredAt: '2026-12-22T00:00:00Z',
            AnswersByQuestionCode: {},
          },
          SimulatedColumns: [],
        },
        { ID: 'u-ordinary', Name: 'Ordinary UI User', UserRoles: [{ Role: 'UI' }] } as unknown as UserInfo,
      ),
    ).toThrow(/Forms Named-People Research Reviewer/i);
  });
});
