/**
 * Regression & cyber-containment test suite verifying every Critical & High finding
 * caught during multi-vendor adversarial review (Opus 5.6 high Round 1: 1C / 11H).
 */
import { describe, expect, it, vi } from 'vitest';
import type { IMetadataProvider, IRunViewProvider, UserInfo } from '@memberjunction/core';
import {
  AssertDigestSatisfiesStudyExclusion,
  ComputeCalibrationMetrics,
  ComputePairedPersonBootstrap,
  type CalibrationAnswerPair,
  type PublishedFormDefinition,
  type RecordDigestSnapshot,
} from '@mj-biz-apps/forms-entities';
import { AssertHumanOriginForBusinessPath } from './origin-containment.js';
import { FormsRecordDigestSourceProvider } from './forms-record-digest-provider.js';
import { FormSplitTestEngine, InMemoryFormRenderProofStore } from './form-split-test-engine.js';
import { FormsCohortUniquenessEngine } from './forms-cohort-evaluator.js';
import {
  FormStudyInterviewRunner,
  NAMED_PEOPLE_RESEARCH_REVIEWER_ROLE,
} from './form-study-interview-runner.js';

const testUser = { ID: 'u-1', Name: 'Researcher', UserRoles: [] } as unknown as UserInfo;
const reviewerUser = {
  ID: 'u-2',
  Name: 'Named Reviewer',
  UserRoles: [{ Role: NAMED_PEOPLE_RESEARCH_REVIEWER_ROLE }],
} as unknown as UserInfo;

function makeDigest(overrides: Partial<RecordDigestSnapshot> = {}): RecordDigestSnapshot {
  return {
    RecordDigestID: 'dig-1',
    ArtifactVersionID: 'art-v1',
    DigestTypeKey: 'common.person.research',
    EntityName: 'MJ_BizApps_Common: People',
    RecordID: '11111111-1111-1111-1111-111111111111',
    VersionNumber: 1,
    GeneratedAt: '2026-01-10T00:00:00Z',
    SourceHash: 'sha256-abc',
    PolicyHash: 'sha256-pol',
    MarkdownContent: '# Henrik Lindqvist\nCOO at Nordic Dairy Assoc.',
    Manifest: {
      IncludedFormIDs: [],
      LatestEvidenceAvailableAt: '2026-01-05T00:00:00Z',
      ContainsUnconfirmedNamesake: false,
      ContainsSensitivePersonalAttributes: false,
    },
    ...overrides,
  };
}

const minimalDef: PublishedFormDefinition = {
  formId: 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
  formVersionId: 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb',
  name: 'ICF Study Form',
  renderMode: 'Scroll',
  settings: { anonymousAllowed: true, captchaRequired: false },
  styleTokens: { cssVariables: {} },
  automations: [],
  endScreens: [],
  pages: [
    {
      id: 'page-1',
      title: 'Page 1',
      displayOrder: 1,
      questions: [
        {
          id: 'q1',
          type: 'ShortText',
          prompt: 'Primary inbox pain?',
          isRequired: true,
          displayOrder: 1,
          options: [],
        },
        {
          id: 'q2',
          type: 'ShortText',
          prompt: 'Pilot commitment?',
          isRequired: true,
          displayOrder: 2,
          options: [],
        },
      ],
    },
  ],
};

describe('Opus 5.6 high Round 1 Regressions (1C / 11H)', () => {
  it('C1: knowledge cutoff & manifest flags fail closed when missing or unparseable', () => {
    const baseDigest = makeDigest({
      Manifest: {
        IncludedFormIDs: [],
        LatestEvidenceAvailableAt: '2027-06-01T00:00:00Z',
        ContainsUnconfirmedNamesake: false,
        ContainsSensitivePersonalAttributes: false,
      },
    });
    // Missing/empty cutoff must fail closed
    const emptyCutoff = AssertDigestSatisfiesStudyExclusion(baseDigest, {
      ExcludedFormIDs: [],
      KnowledgeCutoffAt: '',
      DigestTypeKey: 'common.person.research',
    });
    expect(emptyCutoff.Valid).toBe(false);
    expect(emptyCutoff.Violations.join(' ')).toContain('KnowledgeCutoffAt');

    // Missing evidence timestamp must fail closed
    const missingTs = AssertDigestSatisfiesStudyExclusion(
      makeDigest({
        Manifest: {
          IncludedFormIDs: [],
          LatestEvidenceAvailableAt: '',
          ContainsUnconfirmedNamesake: false,
          ContainsSensitivePersonalAttributes: false,
        },
      }),
      {
        ExcludedFormIDs: [],
        KnowledgeCutoffAt: '2026-06-01T00:00:00Z',
        DigestTypeKey: 'common.person.research',
      },
    );
    expect(missingTs.Valid).toBe(false);

    // Undefined namesake/sensitive flags must fail closed
    const missingFlags = AssertDigestSatisfiesStudyExclusion(
      makeDigest({
        Manifest: {
          IncludedFormIDs: [],
          LatestEvidenceAvailableAt: '2026-01-05T00:00:00Z',
          ContainsUnconfirmedNamesake: undefined as unknown as boolean,
          ContainsSensitivePersonalAttributes: undefined as unknown as boolean,
        },
      }),
      {
        ExcludedFormIDs: [],
        KnowledgeCutoffAt: '2026-06-01T00:00:00Z',
        DigestTypeKey: 'common.person.research',
      },
    );
    expect(missingFlags.Valid).toBe(false);
    expect(missingFlags.Violations.length).toBeGreaterThanOrEqual(2);
  });

  it('C1b: FormsRecordDigestSourceProvider fails closed on invalid cutoff and skips undated responses', async () => {
    const provider = new FormsRecordDigestSourceProvider();
    const fakeRv = {
      RunView: vi.fn(async (params: { EntityName: string }) => {
        if (params.EntityName === 'MJ_BizApps_Forms: Forms') {
          return { Success: true, Results: [{ ID: 'f1', Name: 'Intake', AllowRecordDigestUse: true }] };
        }
        if (params.EntityName === 'MJ_BizApps_Forms: Form Responses') {
          return {
            Success: true,
            Results: [
              {
                ID: 'r-undated',
                FormID: 'f1',
                Status: 'Complete',
                Origin: 'Human',
                RespondentPersonID: '11111111-1111-1111-1111-111111111111',
                SubmittedAt: null,
              },
            ],
          };
        }
        return { Success: true, Results: [] };
      }),
    } as unknown as IMetadataProvider & IRunViewProvider;

    await expect(
      provider.Collect({
        TargetEntityID: 'e1',
        TargetEntityName: 'MJ_BizApps_Common: People',
        TargetRecordID: '11111111-1111-1111-1111-111111111111',
        BuildUser: testUser,
        ReaderRoleID: 'role-1',
        Provider: fakeRv,
        RemainingRecords: 50,
        Profile: { Purpose: 'research', ReaderRoleID: 'role-1', KnowledgeCutoffISO: 'not-a-date' },
      }),
    ).rejects.toThrow(/Invalid KnowledgeCutoffISO/);

    const withCutoff = await provider.Collect({
      TargetEntityID: 'e1',
      TargetEntityName: 'MJ_BizApps_Common: People',
      TargetRecordID: '11111111-1111-1111-1111-111111111111',
      BuildUser: testUser,
      ReaderRoleID: 'role-1',
      Provider: fakeRv,
      RemainingRecords: 50,
      Profile: {
        Purpose: 'research',
        ReaderRoleID: 'role-1',
        KnowledgeCutoffISO: '2026-06-01T00:00:00Z',
      },
    });
    expect(withCutoff.Evidence).toHaveLength(0);
  });

  it('H1: AssertHumanOriginForBusinessPath rejects Simulated AND missing/undefined Origin', () => {
    expect(() => AssertHumanOriginForBusinessPath('Human', 'test')).not.toThrow();
    expect(() => AssertHumanOriginForBusinessPath('Simulated', 'test')).toThrow();
    expect(() => AssertHumanOriginForBusinessPath(undefined, 'test')).toThrow();
    expect(() => AssertHumanOriginForBusinessPath(null, 'test')).toThrow();
    expect(() => AssertHumanOriginForBusinessPath('', 'test')).toThrow();
  });

  it('H3: InterviewRunner always excludes input.FormID even when caller passes empty ExcludedFormIDs, and checks RecordID/DigestTypeKey', async () => {
    const runner = FormStudyInterviewRunner.Instance;
    const baseInput = {
      StudyID: 'st-1',
      InterviewID: 'iv-1',
      ExecutionGeneration: 1,
      FormID: 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
      FormVersionID: 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb',
      PersonID: '11111111-1111-1111-1111-111111111111',
      ArmKey: 'A',
      PitchStatement: 'Pitch A',
      Questions: [{ QuestionID: 'q1', QuestionCode: 'Q1', Prompt: 'Pain?', Phase: 'PrePitch' as const }],
      FormDefinition: minimalDef,
      PersonaAgentID: 'a-p',
      InterviewerAgentID: 'a-i',
      ExtractorAgentID: 'a-e',
      ModelID: 'm-1',
      VendorID: 'v-1',
      ExclusionPolicy: {
        ExcludedFormIDs: [], // caller forgot to include study FormID!
        KnowledgeCutoffAt: '2026-06-01T00:00:00Z',
        DigestTypeKey: 'common.person.research',
      },
      AgentExecutor: { RunAgentTurn: vi.fn() },
      WriterProvider: { GetEntityObject: vi.fn() },
      BudgetRemainingUSD: 10,
    };

    // Digest includes target FormID -> must be rejected!
    const leakRes = await runner.RunInterviewCell(
      {
        ...baseInput,
        DigestReader: {
          ReadApprovedDigest: async () =>
            makeDigest({
              Manifest: {
                IncludedFormIDs: ['aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'],
                LatestEvidenceAvailableAt: '2026-01-05T00:00:00Z',
                ContainsUnconfirmedNamesake: false,
                ContainsSensitivePersonalAttributes: false,
              },
            }),
        },
      },
      testUser,
    );
    expect(leakRes.Status).toBe('Failed');
    expect(leakRes.Violations.join(' ')).toContain('Zero-leak violation');

    // Digest belongs to wrong person -> must be rejected!
    const wrongPerson = await runner.RunInterviewCell(
      {
        ...baseInput,
        DigestReader: {
          ReadApprovedDigest: async () =>
            makeDigest({ RecordID: '99999999-9999-9999-9999-999999999999' }),
        },
      },
      testUser,
    );
    expect(wrongPerson.Status).toBe('Failed');
    expect(wrongPerson.Violations.join(' ')).toContain('RecordID');
  });

  it('H4: Render proofs require prior exposure, check form/distribution, and prevent replay across responses', async () => {
    const store = new InMemoryFormRenderProofStore();
    const baseTarget = { FormVersionID: '22222222-2222-2222-2222-222222222222', Questions: [] };
    const issued = await FormSplitTestEngine.Instance.IssueRenderProof({
      Origin: 'Human',
      FormExperimentID: 'exp-1',
      Context: {
        FormID: '11111111-1111-1111-1111-111111111111',
        FormVersionID: '22222222-2222-2222-2222-222222222222',
        DistributionID: '33333333-3333-3333-3333-333333333333',
        HasFunctionalConsent: true,
        ConsentedVisitorID: 'vis-1',
        BaseTarget: baseTarget,
      },
      Assignment: {
        AssignmentID: 'asgn-1',
        SplitTestID: 'st-1',
        VariantID: 'var-b',
        VariantKey: 'B',
        IsControl: false,
        IsHoldout: false,
        ArmOverride: null,
      },
      SubjectKey: 'vis-1',
      Store: store,
    });

    // Unexposed proof must be refused
    await expect(
      FormSplitTestEngine.Instance.ResolveRenderProofForSave({
        Origin: 'Human',
        OpaqueHandle: issued.OpaqueHandle,
        SubjectKey: 'vis-1',
        FormID: '11111111-1111-1111-1111-111111111111',
        FormVersionID: '22222222-2222-2222-2222-222222222222',
        FormDistributionID: '33333333-3333-3333-3333-333333333333',
        FormResponseID: 'resp-1',
        BaseTarget: baseTarget,
        Store: store,
      }),
    ).rejects.toThrow(/ExposedAt/);

    // Record display exposure
    await FormSplitTestEngine.Instance.RecordDisplayedArm({
      OpaqueHandle: issued.OpaqueHandle,
      SubjectKey: 'vis-1',
      Store: store,
    });

    // First response claims proof cleanly
    const first = await FormSplitTestEngine.Instance.ResolveRenderProofForSave({
      Origin: 'Human',
      OpaqueHandle: issued.OpaqueHandle,
      SubjectKey: 'vis-1',
      FormID: '11111111-1111-1111-1111-111111111111',
      FormVersionID: '22222222-2222-2222-2222-222222222222',
      FormDistributionID: '33333333-3333-3333-3333-333333333333',
      FormResponseID: 'resp-1',
      BaseTarget: baseTarget,
      Store: store,
    });
    expect(first.VariantKey).toBe('B');

    // Second response attempting replay with the same handle is refused
    await expect(
      FormSplitTestEngine.Instance.ResolveRenderProofForSave({
        Origin: 'Human',
        OpaqueHandle: issued.OpaqueHandle,
        SubjectKey: 'vis-1',
        FormID: '11111111-1111-1111-1111-111111111111',
        FormVersionID: '22222222-2222-2222-2222-222222222222',
        FormDistributionID: '33333333-3333-3333-3333-333333333333',
        FormResponseID: 'resp-2',
        BaseTarget: baseTarget,
        Store: store,
      }),
    ).rejects.toThrow(/already been claimed/);
  });

  it('H5: BuildSinglePersonComparison derives authorization from contextUser.UserRoles', () => {
    const compareInput = {
      PersonID: 'p1',
      PersonDisplayName: 'Henrik',
      PersonRoleAndOrg: 'COO',
      Questions: [],
      RealColumn: { ColumnID: 'r', Origin: 'Human' as const, Label: 'Real', ModelVersion: null, DigestVersion: null, ArmKey: 'A', AnsweredAt: '2026-01-01T00:00:00Z', AnswersByQuestionCode: {} },
      SimulatedColumns: [],
    };
    expect(() =>
      FormStudyInterviewRunner.Instance.BuildSinglePersonComparison(compareInput, testUser),
    ).toThrow(/Forms Named-People Research Reviewer/);
    expect(() =>
      FormStudyInterviewRunner.Instance.BuildSinglePersonComparison(compareInput, reviewerUser),
    ).not.toThrow();
  });

  it('H6: Bootstrap decision rule rejects losing arms, n=1, zero-weight lift, and negative weights', () => {
    // Losing Arm B by 80pp across 40 people -> MUST be false
    const losing = Array.from({ length: 40 }, (_, i) => ({
      PersonID: `p-${i}`,
      ModelPairs: [{ ModelKey: 'm1', Weight: 1, ArmAOutcome: 0.9, ArmBOutcome: 0.1 }],
    }));
    const losingRes = ComputePairedPersonBootstrap(losing);
    expect(losingRes.MeanDelta).toBeLessThan(0);
    expect(losingRes.MeetsDecisionRule).toBe(false);

    // Single person -> MUST be false
    const single = ComputePairedPersonBootstrap([
      { PersonID: 'p-1', ModelPairs: [{ ModelKey: 'm1', Weight: 1, ArmAOutcome: 0, ArmBOutcome: 1 }] },
    ]);
    expect(single.MeetsDecisionRule).toBe(false);

    // Zero-weight model lift must NOT contribute to delta
    const zeroWeightLift = Array.from({ length: 25 }, (_, i) => ({
      PersonID: `p-${i}`,
      ModelPairs: [
        { ModelKey: 'active', Weight: 1, ArmAOutcome: 0.5, ArmBOutcome: 0.5 },
        { ModelKey: 'zero', Weight: 0, ArmAOutcome: 0.0, ArmBOutcome: 1.0 },
      ],
    }));
    const zwRes = ComputePairedPersonBootstrap(zeroWeightLift);
    expect(zwRes.MeanDelta).toBe(0);
    expect(zwRes.MeetsDecisionRule).toBe(false);

    // Negative weight throws
    expect(() =>
      ComputePairedPersonBootstrap([
        { PersonID: 'p-1', ModelPairs: [{ ModelKey: 'bad', Weight: -1, ArmAOutcome: 0, ArmBOutcome: 1 }] },
      ]),
    ).toThrow(/non-negative/);
  });

  it('H7: Calibration enforces >= 20 matched people per question (never across 20 disjoint 1-person questions)', () => {
    const disjointFull: CalibrationAnswerPair[] = Array.from({ length: 20 }, (_, i) => ({
      PersonID: `p-${i}`,
      QuestionID: `q-${i}`,
      QuestionKind: 'Rating',
      RealValue: 5,
      SimulatedValue: 3, // off by 2!
    }));
    const disjointTitle: CalibrationAnswerPair[] = Array.from({ length: 20 }, (_, i) => ({
      PersonID: `p-${i}`,
      QuestionID: `q-${i}`,
      QuestionKind: 'Rating',
      RealValue: 5,
      SimulatedValue: 2,
    }));
    const result = ComputeCalibrationMetrics(disjointFull, disjointTitle, 20);
    expect(result.CalibrationStatus).toBe('Uncalibrated');
    expect(result.MatchedPeopleCount).toBe(0);
  });

  it('H8: Cohort evaluator refuses mixing ArmKey or ConditionKey within a partition', async () => {
    await expect(
      FormsCohortUniquenessEngine.Instance.EvaluateCohort({
        Partition: {
          TenantKey: 'tenant-icf',
          FormVersionID: 'fv-1',
          QuestionID: 'q-1',
          WordingHash: 'wh-1',
          Origin: 'Simulated',
          StudyID: 'st-1',
          ArmKey: 'A',
          ConditionKey: 'c1',
        },
        Candidates: [
          { AnswerID: 'a1', ResponseID: 'r1', Origin: 'Simulated', StudyID: 'st-1', ArmKey: 'A', ConditionKey: 'c1', Text: 'One' },
          { AnswerID: 'a2', ResponseID: 'r2', Origin: 'Simulated', StudyID: 'st-1', ArmKey: 'B', ConditionKey: 'c2', Text: 'Two' },
        ],
        JudgeConfigHash: 'h1',
        Judge: { JudgePair: async () => ({ DistinctivenessScore: 0.5, Rationale: 'ok' }) },
      }),
    ).rejects.toThrow(/ArmKey/);
  });

  it('H11: Persona declining required question succeeds without crashing; bad extractor JSON yields NeedsReview preserving transcript & cost', async () => {
    const runner = FormStudyInterviewRunner.Instance;
    const savedEntities: string[] = [];
    const fakeWriter = {
      GetEntityObject: vi.fn(async (entityName: string) => ({
        ID: `id-${savedEntities.length + 1}`,
        NewRecord: () => undefined,
        Save: async () => {
          savedEntities.push(entityName);
          return true;
        },
      })),
    };

    // Case 1: Persona answers Q1 and explicitly declines required Q2 ("I don't know") -> Completed (not crash!)
    const declineResult = await runner.RunInterviewCell(
      {
        StudyID: 'st-1',
        InterviewID: 'iv-decline',
        ExecutionGeneration: 1,
        FormID: 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
        FormVersionID: 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb',
        PersonID: '11111111-1111-1111-1111-111111111111',
        ArmKey: 'A',
        PitchStatement: 'Pitch A',
        Questions: [
          { QuestionID: 'q1', QuestionCode: 'Q1', Prompt: 'Pain?', Phase: 'PrePitch' },
          { QuestionID: 'q2', QuestionCode: 'Q2', Prompt: 'Pilot?', Phase: 'PostPitch' },
        ],
        FormDefinition: minimalDef,
        PersonaAgentID: 'a-p',
        InterviewerAgentID: 'a-i',
        ExtractorAgentID: 'a-e',
        ModelID: 'm-1',
        VendorID: 'v-1',
        ExclusionPolicy: {
          ExcludedFormIDs: ['aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'],
          KnowledgeCutoffAt: '2026-06-01T00:00:00Z',
          DigestTypeKey: 'common.person.research',
        },
        DigestReader: { ReadApprovedDigest: async () => makeDigest() },
        AgentExecutor: {
          RunAgentTurn: vi.fn(async ({ Role }) => {
            if (Role === 'Interviewer') return { Text: 'Tell me about your inbox?', AgentRunID: 'r1', CostUSD: 0.001 };
            if (Role === 'Persona') return { Text: 'We juggle 4 Outlook aliases; as for a pilot, I do not know yet.', AgentRunID: 'r2', CostUSD: 0.002 };
            return {
              Text: JSON.stringify([
                { QuestionID: 'q1', QuestionCode: 'Q1', Value: '4 Outlook aliases', SupportingQuote: '4 Outlook aliases', TurnIndex: 1 },
                { QuestionID: 'q2', QuestionCode: 'Q2', Value: null, SupportingQuote: null, TurnIndex: null },
              ]),
              AgentRunID: 'r3',
              CostUSD: 0.001,
            };
          }),
        },
        WriterProvider: fakeWriter,
        BudgetRemainingUSD: 10,
      },
      testUser,
    );
    expect(declineResult.Status).toBe('Completed');
    expect(declineResult.SimulatedResponseID).toBeTruthy();

    // Case 2: Invalid extractor JSON -> returns NeedsReview preserving Transcript & TotalCostUSD (never throws)
    const badJsonResult = await runner.RunInterviewCell(
      {
        StudyID: 'st-1',
        InterviewID: 'iv-badjson',
        ExecutionGeneration: 1,
        FormID: 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
        FormVersionID: 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb',
        PersonID: '11111111-1111-1111-1111-111111111111',
        ArmKey: 'A',
        PitchStatement: '',
        Questions: [{ QuestionID: 'q1', QuestionCode: 'Q1', Prompt: 'Pain?', Phase: 'PrePitch' }],
        FormDefinition: minimalDef,
        PersonaAgentID: 'a-p',
        InterviewerAgentID: 'a-i',
        ExtractorAgentID: 'a-e',
        ModelID: 'm-1',
        VendorID: 'v-1',
        ExclusionPolicy: {
          ExcludedFormIDs: ['aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'],
          KnowledgeCutoffAt: '2026-06-01T00:00:00Z',
          DigestTypeKey: 'common.person.research',
        },
        DigestReader: { ReadApprovedDigest: async () => makeDigest() },
        AgentExecutor: {
          RunAgentTurn: vi.fn(async ({ Role }) => {
            if (Role === 'Interviewer') return { Text: 'Pain?', AgentRunID: 'r1', CostUSD: 0.01 };
            if (Role === 'Persona') return { Text: 'Shared inbox pain.', AgentRunID: 'r2', CostUSD: 0.02 };
            return { Text: 'not valid json {{{', AgentRunID: 'r3', CostUSD: 0.005 };
          }),
        },
        WriterProvider: fakeWriter,
        BudgetRemainingUSD: 10,
      },
      testUser,
    );
    expect(badJsonResult.Status).toBe('NeedsReview');
    expect(badJsonResult.Transcript.length).toBeGreaterThan(0);
    expect(badJsonResult.TotalCostUSD).toBeGreaterThan(0);
    expect(badJsonResult.Violations.join(' ')).toContain('Extractor output failed parsing');
  });
});
