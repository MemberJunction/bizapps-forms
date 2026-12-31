/**
 * Opus 5.6 Round 2 Production-Path Regression Suite.
 *
 * Tests real production seams directly (NOT just isolated helpers):
 * - High 1 (H10): Empty Research Suite workspace model carries zero invented health/calibration strings.
 * - High 3 (H4): DatabaseFormRenderProofStore saves, exposes once, claims once, and blocks replay.
 * - High 4, 5, 6 (TimePoll):
 *   - `CreateGroupTimePollTemplate` survives `toRespondentDefinition` without dropping `slots`.
 *   - `validateAnswers` in `draft` mode rejects `{"calendarEvents":"Dentist 3pm"}` AND strips TimePoll
 *     ballots so zero TimePoll data persists on Partial autosaves.
 *   - `validateAnswers` in `complete` mode rejects unknown SlotID & disabled IfNeeded, accepts valid ballots.
 *   - `FormTimePollEngine.GetTimePollTallyForUser` derives `IsOrganizer` strictly on the server from
 *     `Form.OwnerUserID` / roles and strips votes when `HideOtherVotes = true` for non-organizers.
 * - High 7, 8, 9 (OnFinalize & DatabaseFormFinalizeLockStore):
 *   - `DatabaseFormFinalizeLockStore` persists `InProgress -> Finalized` and stamps `Form.Finalized*`.
 *   - `AssertCanFinalizeForm` refuses non-owners and admits owners / admins.
 *   - `parsePublishedSnapshot` preserves `Trigger: 'OnFinalize'`.
 * - Below-the-bar:
 *   - Mid-interview agent failure returns `NeedsReview` preserving partial turns & `TotalCostUSD`.
 *   - Default `ComputePairedPersonBootstrap` refuses a 2-person pilot (`MinPeopleCount` defaults to 20).
 */
import { describe, expect, it, vi } from 'vitest';
import type { DatabaseProviderBase, UserInfo } from '@memberjunction/core';
import {
  ComputePairedPersonBootstrap,
  CreateEmptyResearchWorkspaceModel,
  CreateGroupTimePollTemplate,
  CreateSyntheticIcfTimePollWorkspace,
  toRespondentDefinition,
  validateAnswers,
  type JSONValue,
  type PublishedFormDefinition,
} from '@mj-biz-apps/forms-entities';
import { parsePublishedDefinition } from '../shared/snapshot-parser.js';
import {
  DatabaseFormFinalizeLockStore,
  FormTimePollEngine,
} from '../time-poll/form-time-poll-engine.js';
import {
  DatabaseFormRenderProofStore,
  FormSplitTestEngine,
} from './form-split-test-engine.js';
import { FormStudyInterviewRunner } from './form-study-interview-runner.js';

const ownerUser = {
  ID: '11111111-1111-4111-8111-111111111111',
  Email: 'owner@icf-example.org',
  UserRoles: [{ Role: 'UI' }],
} as unknown as UserInfo;

const outsiderUser = {
  ID: '22222222-2222-4222-8222-222222222222',
  Email: 'viewer@icf-example.org',
  UserRoles: [{ Role: 'UI' }],
} as unknown as UserInfo;

function makeTimePollDefinition(overrides?: Partial<{ allowIfNeeded: boolean; hideOtherVotes: boolean }>): PublishedFormDefinition {
  const ws = CreateSyntheticIcfTimePollWorkspace();
  const tpl = CreateGroupTimePollTemplate(ws.Config.Slots, 'Europe/Paris');
  const pollSpec = tpl.Questions.find((q) => q.QuestionType === 'TimePoll')!;
  return {
    formId: 'form-tp-live',
    formVersionId: 'ver-tp-live',
    name: tpl.Name,
    description: tpl.Description,
    renderMode: 'Scroll',
    settings: {
      anonymousAllowed: true,
      captchaRequired: false,
      onSubmitMode: 'Configured',
    },
    styleTokens: { cssVariables: {} },
    pages: [
      {
        id: 'page-1',
        title: 'Schedule',
        displayOrder: 1,
        questions: [
          {
            id: 'q-name',
            prompt: 'Your Name',
            type: 'ShortText',
            isRequired: false,
            displayOrder: 1,
            options: [],
          },
          {
            id: 'q-poll',
            prompt: pollSpec.Prompt,
            type: 'TimePoll',
            isRequired: true,
            displayOrder: 2,
            options: [],
            settings: JSON.parse(
              JSON.stringify({
                ...pollSpec.Settings!,
                allowIfNeeded: overrides?.allowIfNeeded ?? true,
                hideOtherVotes: overrides?.hideOtherVotes ?? false,
              }),
            ) as Record<string, JSONValue>,
          },
        ],
      },
    ],
    endScreens: [],
    automations: [
      {
        id: 'auto-fin-1',
        name: 'Finalize TimePoll',
        targetType: 'Action',
        actionId: '9E42B6D1-5C18-4A0F-9D7E-8A3B1C4F6E21',
        trigger: 'OnFinalize',
        executionMode: 'Sync',
        displayOrder: 1,
        continueOnError: false,
        isActive: true,
      },
    ],
  };
}

describe('Opus 5.6 Round 2 — Production Wiring Regressions', () => {
  it('High 1 (H10): empty Research Suite model contains zero invented health or calibration claims', () => {
    const empty = CreateEmptyResearchWorkspaceModel();
    expect(empty.IsSampleData).toBe(false);
    expect(empty.JudgeHealthLabel).not.toBe('Healthy');
    expect(empty.JudgeSampleNote).not.toContain('48');
    expect(empty.CalibrationBannerBadge).not.toContain('n = 50');
    expect(empty.CalibrationBeatBadge).not.toContain('Beats Both');
  });

  it('High 4 & 5 & 6: TimePoll settings survive toRespondentDefinition, draft strips ballots & rejects overlay keys, complete enforces slot & IfNeeded rules', () => {
    const def = makeTimePollDefinition({ allowIfNeeded: false });
    const projected = toRespondentDefinition(def);
    const projectedPoll = projected.pages[0].questions.find((q) => q.type === 'TimePoll');
    expect(Array.isArray(projectedPoll?.settings?.['slots'])).toBe(true);
    expect((projectedPoll?.settings?.['slots'] as unknown[]).length).toBe(3);

    // Draft mode MUST reject private calendar overlay payload
    const badDraft = validateAnswers(
      def,
      [{ questionId: 'q-poll', jsonValue: { calendarEvents: 'Dentist 3pm' } }],
      'draft',
    );
    expect(badDraft.errors.length).toBeGreaterThan(0);
    expect(badDraft.errors[0].message).toMatch(/Private calendar overlay/i);

    // Draft mode MUST strip valid TimePoll ballots from storable `answers` (zero Partial autosave leak)
    const cleanDraft = validateAnswers(
      def,
      [
        { questionId: 'q-name', textValue: 'Henrik' },
        { questionId: 'q-poll', jsonValue: { RespondentTimeZone: 'Europe/Stockholm', Votes: { 'slot-wed-mid': 'Yes' } } },
      ],
      'draft',
    );
    expect(cleanDraft.errors).toEqual([]);
    expect(cleanDraft.answers.map((a) => a.question.id)).toEqual(['q-name']);

    // Complete mode rejects unknown slot ID
    const unknownSlot = validateAnswers(
      def,
      [{ questionId: 'q-poll', jsonValue: { RespondentTimeZone: 'UTC', Votes: { 'slot-nonexistent': 'Yes' } } }],
      'complete',
    );
    expect(unknownSlot.errors.length).toBeGreaterThan(0);
    expect(unknownSlot.errors[0].message).toContain('Unknown TimePoll slot');

    // Complete mode rejects IfNeeded when allowIfNeeded=false
    const disallowedIfNeeded = validateAnswers(
      def,
      [{ questionId: 'q-poll', jsonValue: { RespondentTimeZone: 'UTC', Votes: { 'slot-wed-mid': 'IfNeeded' } } }],
      'complete',
    );
    expect(disallowedIfNeeded.errors.length).toBeGreaterThan(0);
    expect(disallowedIfNeeded.errors[0].message).toContain('IfNeeded');

    // Complete mode accepts valid ballot
    const validComplete = validateAnswers(
      def,
      [{ questionId: 'q-poll', jsonValue: { RespondentTimeZone: 'UTC', Votes: { 'slot-wed-mid': 'Yes' } } }],
      'complete',
    );
    expect(validComplete.errors).toEqual([]);
    expect(validComplete.answers.map((a) => a.question.id)).toEqual(['q-poll']);
  });

  it('High 6: GetTimePollTallyForUser derives IsOrganizer strictly on server and enforces HideOtherVotes', async () => {
    const ws = CreateSyntheticIcfTimePollWorkspace();
    const hiddenSettings = JSON.stringify({
      slots: ws.Config.Slots,
      organizerTimeZone: 'Europe/Paris',
      durationMinutes: 45,
      allowIfNeeded: true,
      hideOtherVotes: true,
      maxVotesPerSlot: null,
    });
    const fakeProvider = {
      RunView: async (params: { EntityName: string }) => {
        if (params.EntityName === 'MJ_BizApps_Forms: Form Response Answers') {
          return {
            Success: true,
            Results: [
              { ResponseID: 'r-1', JSONValue: JSON.stringify({ RespondentTimeZone: 'UTC', Votes: { 'slot-wed-mid': 'Yes' } }) },
            ],
          };
        }
        return { Success: true, Results: [] };
      },
      RunViews: async () => [
        { Success: true, Results: [{ ID: 'form-tp-1', OwnerUserID: ownerUser.ID }] },
        { Success: true, Results: [{ ID: 'q-poll', QuestionType: 'TimePoll', Settings: hiddenSettings }] },
        { Success: true, Results: [{ ID: 'r-1', SubmittedAt: '2026-12-29T12:00:00Z' }] },
      ],
    } as unknown as DatabaseProviderBase;

    const viewerTally = await FormTimePollEngine.Instance.GetTimePollTallyForUser({
      FormID: 'form-tp-1',
      QuestionID: 'q-poll',
      Provider: fakeProvider,
      ContextUser: outsiderUser,
    });
    expect(viewerTally.HiddenByPrivacyPolicy).toBe(true);
    expect(viewerTally.TotalRespondents).toBeNull();

    const ownerTally = await FormTimePollEngine.Instance.GetTimePollTallyForUser({
      FormID: 'form-tp-1',
      QuestionID: 'q-poll',
      Provider: fakeProvider,
      ContextUser: ownerUser,
    });
    expect(ownerTally.HiddenByPrivacyPolicy).toBe(false);
    expect(ownerTally.TotalRespondents).toBe(1);
    expect(ownerTally.RecommendedWinnerSlotID).toBe('slot-wed-mid');
  });

  it('High 7 & 9: DatabaseFormFinalizeLockStore persists InProgress -> Finalized, stamps Form.Finalized*, and AssertCanFinalizeForm checks owner', async () => {
    const finalizeRows: Array<Record<string, unknown>> = [];
    const formRow: Record<string, unknown> = {
      ID: 'form-db-1',
      OwnerUserID: ownerUser.ID,
      FinalizeActionID: null,
      FinalizedAt: null,
      FinalizedByUserID: null,
      FinalizedPayloadJSON: null,
    };

    const makeEntityWrapper = (backing: Record<string, unknown>, isNew: boolean) => {
      let pendingInsert = isNew;
      return {
        ...backing,
        NewRecord: () => undefined,
        Load: async (id: string) => id === formRow['ID'],
        Save: async function (this: Record<string, unknown>) {
          if (pendingInsert) {
            if (finalizeRows.some((r) => r['FormID'] === this['FormID'])) {
              return false;
            }
            pendingInsert = false;
            finalizeRows.push(this);
          } else if (backing === formRow) {
            Object.assign(formRow, {
              FinalizedAt: this['FinalizedAt'],
              FinalizedByUserID: this['FinalizedByUserID'],
              FinalizedPayloadJSON: this['FinalizedPayloadJSON'],
            });
          }
          return true;
        },
      };
    };

    const dbProvider = {
      RunView: async (params: { EntityName: string }) => {
        if (params.EntityName === 'MJ_BizApps_Forms: Form Finalize Runs') {
          return { Success: true, Results: finalizeRows };
        }
        if (params.EntityName === 'MJ_BizApps_Forms: Forms') {
          return { Success: true, Results: [formRow] };
        }
        return { Success: true, Results: [] };
      },
      GetEntityObject: async (entityName: string) => {
        if (entityName === 'MJ_BizApps_Forms: Form Finalize Runs') {
          return makeEntityWrapper({}, true);
        }
        if (entityName === 'MJ_BizApps_Forms: Forms') {
          return makeEntityWrapper(formRow, false);
        }
        throw new Error(`Unexpected entity ${entityName}`);
      },
    } as unknown as DatabaseProviderBase;

    // Non-owner refused; owner admitted
    await expect(
      FormTimePollEngine.Instance.AssertCanFinalizeForm('form-db-1', dbProvider, outsiderUser),
    ).rejects.toThrow(/not the owner/i);
    const allowed = await FormTimePollEngine.Instance.AssertCanFinalizeForm('form-db-1', dbProvider, ownerUser);
    expect(allowed.FormID).toBe('form-db-1');

    const dbStore = new DatabaseFormFinalizeLockStore(dbProvider, ownerUser);
    const res = await FormTimePollEngine.Instance.FinalizeForm(
      {
        FormID: 'form-db-1',
        IdempotencyKey: 'db-key-1',
        WinningSlotID: 'slot-wed-mid',
        Payload: { Title: 'ICF Sync' },
        LockStore: dbStore,
        Dispatcher: {
          DispatchOnFinalize: async () => ({ CalendarEventID: 'ev-99', DispatchedInviteCount: 5 }),
        },
      },
      ownerUser,
    );
    expect(res.Status).toBe('Finalized');
    expect(finalizeRows.length).toBe(1);
    expect(finalizeRows[0]['Status']).toBe('Finalized');
    expect(finalizeRows[0]['CalendarEventID']).toBe('ev-99');
    expect(formRow['FinalizedAt']).toBeInstanceOf(Date);
    expect(formRow['FinalizedByUserID']).toBe(ownerUser.ID);

    // parsePublishedDefinition preserves Trigger: 'OnFinalize'
    const parsed = parsePublishedDefinition(JSON.stringify(makeTimePollDefinition()));
    expect(parsed).toBeDefined();
    expect(parsed?.automations?.some((a) => a.trigger === 'OnFinalize')).toBe(true);
  });

  it('High 3 (H4): DatabaseFormRenderProofStore persists proofs, claims once, and blocks replay', async () => {
    const proofRows: Array<Record<string, unknown>> = [];
    const dbProvider = {
      RunView: async () => ({ Success: true, Results: proofRows }),
      GetEntityObject: async () => ({
        NewRecord: () => undefined,
        Save: async function (this: Record<string, unknown>) {
          proofRows.push(this);
          return true;
        },
      }),
    } as unknown as DatabaseProviderBase;

    const store = new DatabaseFormRenderProofStore(dbProvider, ownerUser);
    const baseTarget = {
      FormVersionID: 'ver-1',
      Questions: [{ ID: 'q1', Type: 'ShortText', Prompt: 'Q1', HelpText: null, Required: false, Options: [] }],
    };
    const issued = await FormSplitTestEngine.Instance.IssueRenderProof({
      Origin: 'Human',
      FormExperimentID: 'exp-1',
      Context: {
        FormID: 'form-1',
        FormVersionID: 'ver-1',
        DistributionID: 'dist-1',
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
        ArmOverride: null,
      },
      SubjectKey: 'v:v-1',
      Store: store,
    });
    expect(proofRows.length).toBe(1);

    const exp = await FormSplitTestEngine.Instance.RecordDisplayedArm({
      OpaqueHandle: issued.OpaqueHandle,
      SubjectKey: 'v:v-1',
      Store: store,
    });
    expect(exp.FirstExposureClaimed).toBe(true);

    const resolved = await FormSplitTestEngine.Instance.ResolveRenderProofForSave({
      Origin: 'Human',
      OpaqueHandle: issued.OpaqueHandle,
      SubjectKey: 'v:v-1',
      FormID: 'form-1',
      FormVersionID: 'ver-1',
      FormDistributionID: 'dist-1',
      FormResponseID: 'resp-1',
      BaseTarget: baseTarget,
      Store: store,
    });
    expect(resolved.SplitTestVariantID).toBe('var-b');

    // Replay by a second response must be refused
    await expect(
      FormSplitTestEngine.Instance.ResolveRenderProofForSave({
        Origin: 'Human',
        OpaqueHandle: issued.OpaqueHandle,
        SubjectKey: 'v:v-1',
        FormID: 'form-1',
        FormVersionID: 'ver-1',
        FormDistributionID: 'dist-1',
        FormResponseID: 'resp-2',
        BaseTarget: baseTarget,
        Store: store,
      }),
    ).rejects.toThrow(/already used|already claimed|refused/i);
  });

  it('Below-the-bar: preserves partial transcript & cost on mid-interview error and defaults bootstrap floor to 20 people', async () => {
    let calls = 0;
    const result = await FormStudyInterviewRunner.Instance.RunInterviewCell(
      {
        StudyID: 'st-1',
        InterviewID: 'int-err',
        ExecutionGeneration: 1,
        FormID: 'form-1',
        FormVersionID: 'ver-1',
        FormDefinition: makeTimePollDefinition(),
        WriterProvider: {} as DatabaseProviderBase,
        BudgetRemainingUSD: 5,
        PersonID: 'p-1',
        ArmKey: 'A',
        ModelID: 'm-1',
        VendorID: 'v-1',
        InterviewerAgentID: 'ag-int',
        PersonaAgentID: 'ag-per',
        ExtractorAgentID: 'ag-ext',
        PitchStatement: 'Pitch A',
        Questions: [
          { QuestionID: 'q1', QuestionCode: 'Q1', Phase: 'PrePitch', Prompt: 'Q1?' },
          { QuestionID: 'q2', QuestionCode: 'Q2', Phase: 'PostPitch', Prompt: 'Q2?' },
        ],
        ExclusionPolicy: {
          DigestTypeKey: 'common.person.research',
          ExcludedFormIDs: ['form-1'],
          KnowledgeCutoffAt: '2026-12-28T00:00:00Z',
        },
        DigestReader: {
          ReadApprovedDigest: async () => ({
            RecordDigestID: 'rd-1',
            ArtifactVersionID: 'av-1',
            RecordID: 'p-1',
            DigestTypeKey: 'common.person.research',
            VersionNumber: 1,
            MarkdownContent: 'Executive profile.',
            SourceHash: 'abc',
            CreatedAt: '2026-12-27T00:00:00Z',
            EntityName: 'MJ_BizApps_Common: People',
            GeneratedAt: '2026-12-27T00:00:00Z',
            PolicyHash: 'pol-1',
            Manifest: {
              IncludedFormIDs: [],
              LatestEvidenceAvailableAt: '2026-12-27T00:00:00Z',
              ContainsUnconfirmedNamesake: false,
              ContainsSensitivePersonalAttributes: false,
            },
          }),
        },
        AgentExecutor: {
          RunAgentTurn: vi.fn(async () => {
            calls += 1;
            if (calls === 3) {
              throw new Error('Upstream LLM rate limit 429');
            }
            return { Text: `Turn ${calls}`, AgentRunID: `run-${calls}`, CostUSD: 0.05 };
          }),
        },
      },
      ownerUser,
    );
    expect(result.Status).toBe('NeedsReview');
    // Preserves Interviewer Q1, Persona Q1, and Pitch turn prior to Q2 429 error
    expect(result.Transcript.length).toBe(3);
    expect(result.TotalCostUSD).toBe(0.1);
    expect(result.Violations.join(' ')).toContain('429');

    // 2-person pilot must NOT pass default MinPeopleCount=20 decision rule
    const tinyPilot = ComputePairedPersonBootstrap([
      { PersonID: 'p1', ModelPairs: [{ ModelKey: 'm1', Weight: 1, ArmAOutcome: 0, ArmBOutcome: 1 }] },
      { PersonID: 'p2', ModelPairs: [{ ModelKey: 'm1', Weight: 1, ArmAOutcome: 0, ArmBOutcome: 1 }] },
    ]);
    expect(tinyPilot.IndependentPeopleCount).toBe(2);
    expect(tinyPilot.MeetsDecisionRule).toBe(false);
  });

  it('Opus R3 High 4 & High 5: reclaims stale InProgress finalize lease and dispatches configured OnFinalize automations', async () => {
    const executed: string[] = [];
    const staleStore = {
      FindByFormID: async () => null,
      TryAcquireLock: vi.fn(async (_rec: unknown, leaseMs?: number) => {
        expect(leaseMs).toBe(1000);
        return { Acquired: true, Existing: null, PriorCalendarEventID: 'ev-stale-1' };
      }),
      MarkFinalized: vi.fn(async () => undefined),
      MarkFailed: vi.fn(async () => undefined),
    };
    const res = await FormTimePollEngine.Instance.FinalizeForm(
      {
        FormID: 'form-stale',
        IdempotencyKey: 'k-stale',
        WinningSlotID: 'slot-1',
        InProgressLeaseMs: 1000,
        LockStore: staleStore,
        Dispatcher: {
          DispatchOnFinalize: async ({ ExistingCalendarEventID }) => ({
            CalendarEventID: ExistingCalendarEventID,
            DispatchedInviteCount: 2,
          }),
        },
      },
      ownerUser,
    );
    expect(res.Status).toBe('Finalized');
    expect(res.CalendarEventID).toBe('ev-stale-1');

    const autoProvider = {
      RunView: async () => ({
        Success: true,
        Results: [
          { ID: 'a-1', Name: 'Notify Slack', TargetType: 'Action', ActionID: 'act-slack', DisplayOrder: 1, ContinueOnError: true },
        ],
      }),
    } as unknown as DatabaseProviderBase;
    const dispatched = await FormTimePollEngine.Instance.DispatchConfiguredOnFinalizeAutomations({
      FormID: 'form-stale',
      WinningSlotID: 'slot-1',
      Payload: {},
      FinalizeActionID: 'act-extra',
      Provider: autoProvider,
      ContextUser: ownerUser,
      ExecuteAction: async (step) => {
        executed.push(step.ActionID);
        return { Success: true };
      },
    });
    expect(dispatched.ExecutedCount).toBe(2);
    expect(executed).toEqual(['act-slack', 'act-extra']);
  });

  it('Opus R4 High 1 & High 3: quotes Trigger dialect-aware, calls guarded SQL Server procs (#338), and fails loud on SavePartialOutcome', async () => {
    // 1. LoadActiveOnFinalizeAutomations quotes Trigger dialect-aware ([Trigger] on SQL Server, "Trigger" on PG)
    const capturedFilters: string[] = [];
    const makeAutoProvider = (quoteFn: (c: string) => string) =>
      ({
        QuoteIdentifier: quoteFn,
        RunView: async (params: { ExtraFilter?: string }) => {
          capturedFilters.push(String(params.ExtraFilter ?? ''));
          return { Success: true, Results: [] };
        },
      }) as unknown as DatabaseProviderBase;

    await FormTimePollEngine.Instance.LoadActiveOnFinalizeAutomations({
      FormID: 'form-q-1',
      Provider: makeAutoProvider((c) => `[${c}]`),
      ContextUser: ownerUser,
    });
    await FormTimePollEngine.Instance.LoadActiveOnFinalizeAutomations({
      FormID: 'form-q-1',
      Provider: makeAutoProvider((c) => `"${c}"`),
      ContextUser: ownerUser,
    });
    expect(capturedFilters[0]).toContain("[Trigger] = 'OnFinalize'");
    expect(capturedFilters[1]).toContain(`"Trigger" = 'OnFinalize'`);

    // 2. DatabaseFormRenderProofStore.ClaimResponseOnce invokes spFormRenderProofClaimResponseOnce on SQL Server
    const ssExecuted: string[] = [];
    const ssProvider = {
      PlatformKey: 'sqlserver',
      EntityByName: () => ({ SchemaName: '__mj_BizAppsForms', BaseTable: 'FormRenderProof' }),
      QuoteIdentifier: (c: string) => `[${c}]`,
      QuoteSchemaAndView: (s: string, t: string) => `[${s}].[${t}]`,
      ExecuteSQL: async (sql: string) => {
        ssExecuted.push(sql);
        return [{ AffectedRows: 1 }];
      },
    } as unknown as DatabaseProviderBase;

    const ssProofStore = new DatabaseFormRenderProofStore(ssProvider, ownerUser);
    const claimed = await ssProofStore.ClaimResponseOnce('hash-1', 'resp-1', new Date('2026-12-29T12:00:00Z'));
    expect(claimed).toBe(true);
    expect(ssExecuted[0]).toContain('EXEC [__mj_BizAppsForms].[spFormRenderProofClaimResponseOnce]');

    // 3. DatabaseFormFinalizeLockStore.TryAcquireLock invokes spFormFinalizeRunTryReclaimLock on SQL Server
    const reclaimExecuted: string[] = [];
    const ssFinalizeProvider = {
      PlatformKey: 'sqlserver',
      EntityByName: () => ({ SchemaName: '__mj_BizAppsForms', BaseTable: 'FormFinalizeRun' }),
      QuoteIdentifier: (c: string) => `[${c}]`,
      QuoteSchemaAndView: (s: string, t: string) => `[${s}].[${t}]`,
      RunView: async () => ({
        Success: true,
        Results: [
          {
            FormID: 'form-reclaim-1',
            IdempotencyKey: 'k-1',
            Status: 'Failed',
            FinalizedAt: new Date('2026-12-29T10:00:00Z'),
            FinalizedByUserID: ownerUser.ID,
            WinningSlotID: 'slot-1',
            PayloadJSON: JSON.stringify({
              _checkpoint: {
                CalendarEventID: 'cal-prior-1',
                InvitesDispatched: true,
                DispatchedInviteCount: 4,
                CompletedAutomationActionIDs: ['act-1'],
              },
            }),
            CalendarEventID: 'cal-prior-1',
            DispatchedInviteCount: 4,
          },
        ],
      }),
      ExecuteSQL: async (sql: string) => {
        reclaimExecuted.push(sql);
        return [{ AffectedRows: 1 }];
      },
    } as unknown as DatabaseProviderBase;

    const ssFinalizeStore = new DatabaseFormFinalizeLockStore(ssFinalizeProvider, ownerUser);
    const reclaim = await ssFinalizeStore.TryAcquireLock({
      FormID: 'form-reclaim-1',
      IdempotencyKey: 'k-1',
      Status: 'InProgress',
      FinalizedAtUtc: '2026-12-29T12:00:00Z',
      FinalizedByUserID: String(ownerUser.ID),
      WinningSlotID: 'slot-1',
      PayloadJSON: '{}',
      CalendarEventID: null,
      DispatchedInviteCount: 0,
    });
    expect(reclaim.Acquired).toBe(true);
    expect(reclaim.PriorCheckpoint?.InvitesDispatched).toBe(true);
    expect(reclaim.PriorCheckpoint?.CompletedAutomationActionIDs).toEqual(['act-1']);
    expect(reclaimExecuted[0]).toContain('EXEC [__mj_BizAppsForms].[spFormFinalizeRunTryReclaimLock]');

    // 3b. DatabaseFormFinalizeLockStore refuses switching WinningSlotID once checkpoint has committed side effects
    await expect(
      ssFinalizeStore.TryAcquireLock({
        FormID: 'form-reclaim-1',
        IdempotencyKey: 'k-2',
        Status: 'InProgress',
        FinalizedAtUtc: '2026-12-29T12:05:00Z',
        FinalizedByUserID: String(ownerUser.ID),
        WinningSlotID: 'slot-DIFFERENT',
        PayloadJSON: '{}',
        CalendarEventID: null,
        DispatchedInviteCount: 0,
      }),
    ).rejects.toThrow(/original slot 'slot-1'/i);

    // 4. SavePartialOutcome fails loud when row.Save() returns false
    const failingSaveProvider = {
      RunView: async () => ({
        Success: true,
        Results: [
          {
            Status: 'InProgress',
            CalendarEventID: null,
            DispatchedInviteCount: 0,
            PayloadJSON: '{}',
            Save: async () => false,
            LatestResult: { CompleteMessage: 'checkpoint write denied' },
          },
        ],
      }),
    } as unknown as DatabaseProviderBase;
    const failStore = new DatabaseFormFinalizeLockStore(failingSaveProvider, ownerUser);
    await expect(
      failStore.SavePartialOutcome('form-reclaim-1', {
        CalendarEventID: 'cal-1',
        InvitesDispatched: true,
        DispatchedInviteCount: 2,
        CompletedAutomationActionIDs: [],
      }),
    ).rejects.toThrow(/checkpoint write denied/i);
  });
});
