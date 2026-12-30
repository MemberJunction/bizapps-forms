import { readFileSync } from 'node:fs';
import { RunView, type IMetadataProvider } from '@memberjunction/core';
import { describe, expect, it, vi } from 'vitest';
import {
  ComputeCalendarSuggestionWindow,
  ConvertSuggestedSlotToTimePollSlot,
  CreateManualTimePollSlot,
  FilterSuggestedSlotsInWindow,
  FormatTimePollSlotParts,
  ZonedWallTimeToUtcDateStrict,
} from '@mj-biz-apps/forms-entities';
import {
  BuildLiveResearchWorkspaceModel,
  type LiveResearchEntitiesSnapshot,
} from '../research/surface/research-suite-live-mapper';
import {
  TimePollCalendarSuggestionService,
  type CalendarRemoteOpExecutor,
} from './time-poll-calendar-suggestions.service';
import { TimePollWorkspaceComponent } from './time-poll-workspace.component';
import { BuildFormTimePollStateFromRows, submitOrganizerTimePollBallot } from './time-poll-responses';

describe('Astra Round 1 High & Medium Regressions', () => {
  const responsesTabSource = readFileSync(
    new URL('../responses/responses-tab.component.ts', import.meta.url),
    'utf8',
  );
  const workspaceTag = responsesTabSource.match(/<mjf-time-poll-workspace\b[\s\S]*?\/>/)?.[0] ?? '';

  it('H1: ResponsesTab wires [ExecuteFinalize] AND [OnFinalizeWorkflowEnabled] lock-only toggle', () => {
    expect(workspaceTag).toMatch(/\[ExecuteFinalize\]/);
    expect(workspaceTag).toContain('[OnFinalizeWorkflowEnabled]');
    expect(workspaceTag).toContain('(OnFinalizeWorkflowEnabledChange)');

    const comp = new TimePollWorkspaceComponent();
    comp.OnFinalizeWorkflowEnabled = false;
    const toggled: boolean[] = [];
    comp.OnFinalizeWorkflowEnabledChange.subscribe((v) => toggled.push(v));
    comp.ToggleFinalizeWorkflow();
    expect(comp.OnFinalizeWorkflowEnabled).toBe(true);
    expect(toggled).toEqual([true]);
  });

  it('H2: ResponsesTab wires [ExecuteSubmitBallot] and (BallotSubmitted) and workspace refuses false success without handler', async () => {
    expect(workspaceTag).toContain('[ExecuteSubmitBallot]');
    expect(workspaceTag).toContain('(BallotSubmitted)');

    const comp = new TimePollWorkspaceComponent();
    comp.DraftVotes = { s1: 'Yes' };
    await comp.SubmitBallot();
    expect(comp.SubmittedNotice).toBe('');
    expect(comp.SubmitErrorMessage).toContain('No ballot submission handler');

    comp.ExecuteSubmitBallot = vi.fn(async () => ({ Success: false, Message: 'Write denied' }));
    await comp.SubmitBallot();
    expect(comp.SubmittedNotice).toBe('');
    expect(comp.SubmitErrorMessage).toBe('Write denied');
  });

  it('H3: Unified Scheduling ranking labels never hide actual meeting date & time', () => {
    const slot = ConvertSuggestedSlotToTimePollSlot(
      {
        StartIso: '2026-06-15T13:00:00Z',
        EndIso: '2026-06-15T13:45:00Z',
        DurationMinutes: 45,
        Label: 'Mutual Window',
        AllSourcesFree: true,
      },
      [],
      'UTC',
    );
    expect(slot.Label).toContain('Jun 15');
    expect(FormatTimePollSlotParts(slot, 'UTC').DayHeader).toContain('Jun 15');

    // Even if a legacy slot already stored a non-date label, FormatTimePollSlotParts falls back to StartUtc.
    const parts = FormatTimePollSlotParts(
      {
        StartUtc: '2026-06-15T13:00:00Z',
        EndUtc: '2026-06-15T13:45:00Z',
        DurationMinutes: 45,
        Label: 'Best Fit · 100% Free',
      },
      'UTC',
    );
    expect(parts.DayHeader).toContain('Jun 15');

    // Choice 1 · 100% Free must NEVER impersonate a date/time header
    const fakeDigits = FormatTimePollSlotParts(
      {
        StartUtc: '2026-06-16T15:00:00Z',
        EndUtc: '2026-06-16T15:45:00Z',
        DurationMinutes: 45,
        Label: 'Choice 1 · 100% Free',
      },
      'UTC',
    );
    expect(fakeDigits.DayHeader).toContain('Jun 16');
    expect(fakeDigits.TimeHeader).toContain('3:00');
  });

  it('H2b: submitOrganizerTimePollBallot rolls back newly created response when answer save fails and updates existing response idempotently', async () => {
    let deletedResponse = false;
    let createdRespCount = 0;
    const fakeProviderFail = {
      CurrentUser: { ID: 'u-org', Name: 'Claire Dubois', Email: 'claire@morecheese.org' },
      RunView: async () => ({ Success: true, Results: [] }),
      GetEntityObject: async (name: string) => {
        if (name.includes('Form Responses')) {
          createdRespCount++;
          return {
            ID: 'resp-new-1',
            NewRecord: () => undefined,
            Save: async () => true,
            Delete: async () => {
              deletedResponse = true;
              return true;
            },
          };
        }
        return {
          NewRecord: () => undefined,
          Save: async () => false,
          LatestResult: { CompleteMessage: 'DB constraint failed' },
        };
      },
    };
    const failRes = await submitOrganizerTimePollBallot(
      {
        FormID: 'f1',
        FormVersionID: 'v1',
        QuestionID: 'q1',
        RespondentTimeZone: 'America/New_York',
        Votes: { s1: 'Yes' },
      },
      fakeProviderFail as never,
    );
    expect(failRes.Success).toBe(false);
    expect(createdRespCount).toBe(1);
    expect(deletedResponse).toBe(true);

    // Updating an existing organizer response must NOT create a second response row
    let respSaves = 0;
    let ansUpdates = 0;
    const existingAnswer = {
      ResponseID: 'resp-existing',
      QuestionID: 'q1',
      JSONValue: '{}',
      Save: async () => {
        ansUpdates++;
        return true;
      },
    };
    const fakeProviderUpdate = {
      CurrentUser: { ID: 'u-org', Name: 'Claire Dubois', Email: 'claire@morecheese.org' },
      RunView: async () => ({ Success: true, Results: [existingAnswer] }),
      GetEntityObject: async () => {
        respSaves++;
        return { NewRecord: () => undefined, Save: async () => true };
      },
    };
    const updateRes = await submitOrganizerTimePollBallot(
      {
        FormID: 'f1',
        FormVersionID: 'v1',
        QuestionID: 'q1',
        ExistingResponseID: 'resp-existing',
        RespondentTimeZone: 'America/New_York',
        Votes: { s1: 'IfNeeded' },
      },
      fakeProviderUpdate as never,
    );
    expect(updateRes.Success).toBe(true);
    expect(respSaves).toBe(0);
    expect(ansUpdates).toBe(1);
  });

  it('H6b: rejects 10-person calibration (< MIN_CALIBRATION_PEOPLE_PER_CELL=20) and incomplete baseline metrics', () => {
    const model10 = BuildLiveResearchWorkspaceModel({
      Studies: [{ ID: 's1', FormID: 'f1', Name: 'Study', Status: 'Completed', DesignMode: 'WithinSubject', DigestTypeKey: 'PersonDigest', ActualCostUSD: 2, BudgetCapUSD: 10 } as LiveResearchEntitiesSnapshot['Studies'][number]],
      Calibrations: [
        {
          FormStudyID: 's1',
          ModelKey: 'ModelA',
          ExecutionGeneration: 1,
          MatchedHumanCount: 10,
          DigestAccuracy: 0.85,
          TitleOnlyAccuracy: 0.55,
          ModalBaselineAccuracy: 0.45,
        } as LiveResearchEntitiesSnapshot['Calibrations'][number],
      ],
      Rubrics: [],
      Experiments: [],
      StudyArms: [],
      Participants: [],
      Interviews: [],
      Analyses: [],
      CohortBatches: [],
    });
    expect(model10.CalibrationBannerTone).not.toBe('success');
    expect(model10.CalibrationBannerBadge).toContain('min 20');
  });

  it('H4/H5/H6: Research mapper isolates Human experiments, never borrows another study analysis, and enforces calibration evidence gates', () => {
    const model = BuildLiveResearchWorkspaceModel({
      Studies: [{ ID: 's1', FormID: 'f1', Name: 'First Study', Status: 'Completed', DesignMode: 'WithinSubject', DigestTypeKey: 'PersonDigest', ActualCostUSD: 2, BudgetCapUSD: 10 } as LiveResearchEntitiesSnapshot['Studies'][number]],
      StudyArms: [{ ID: 'a', FormStudyID: 's1', ArmKey: 'A', Label: 'Arm A', Sequence: 1 } as LiveResearchEntitiesSnapshot['StudyArms'][number]],
      Analyses: [{ FormStudyID: 's2', BootstrapDraws: 10000, EstimatedLift: 0.4, ConfidenceIntervalLow: 0.2, ConfidenceIntervalHigh: 0.6 } as LiveResearchEntitiesSnapshot['Analyses'][number]],
      Calibrations: [
        {
          FormStudyID: 's1',
          ModelKey: 'ModelA',
          ExecutionGeneration: 1,
          MatchedHumanCount: 1,
          DigestAccuracy: 0.2,
          TitleOnlyAccuracy: 0.5,
          ModalBaselineAccuracy: 0.6,
        } as LiveResearchEntitiesSnapshot['Calibrations'][number],
      ],
      Rubrics: [],
      Experiments: [],
      Participants: [],
      Interviews: [],
      CohortBatches: [],
    });

    // H4: simulated arms never populate live Human Split Tests
    expect(model.SplitTestArms).toEqual([]);
    expect(model.SplitTestTotalExposed).toBe(0);

    // H5: never borrows s2's +40.0 pp lift onto s1
    expect(model.PairedDeltaHeadline).toBe('—');
    expect(model.PairedDeltaHeadline).not.toContain('40.0');

    // H6: underpowered / below-baseline calibration never claims success or +- formatting
    expect(model.CalibrationBannerTone).not.toBe('success');
    expect(model.CalibrationBeatTone).not.toBe('success');
    expect(model.CalibrationBeatBadge).not.toContain('+-');
    expect(model.RawVsCalibratedBadge).toContain('Uncalibrated');
  });

  it('M1: falls back to Inbox.GetUnifiedAvailability when Calendar.SuggestTimes fails after Calendar.ListSources succeeds', async () => {
    const executor: CalendarRemoteOpExecutor = async (op) => {
      if (op.OperationKey === 'Calendar.ListSources') {
        return {
          Success: true,
          ResultCode: 'SUCCESS',
          Output: { Success: true, Sources: [{ SourceID: 's1', DisplayName: 'Outlook' }] } as never,
        };
      }
      if (op.OperationKey === 'Calendar.SuggestTimes') {
        return { Success: false, ResultCode: 'OPERATION_NOT_FOUND', ErrorMessage: 'SuggestTimes unavailable' };
      }
      if (op.OperationKey === 'Inbox.GetUnifiedAvailability') {
        return {
          Success: true,
          ResultCode: 'SUCCESS',
          Output: {
            Success: true,
            Accounts: [{ ID: 'a1', DisplayName: 'Outlook', IncludeInFreeBusy: true }],
            RecommendedSlots: [
              { StartIso: '2026-06-15T13:00:00Z', EndIso: '2026-06-15T13:45:00Z', DurationMinutes: 45, Label: 'Best Fit · 100% Free' },
            ],
          } as never,
        };
      }
      return { Success: false, ResultCode: 'OPERATION_NOT_FOUND' };
    };

    const svc = TimePollCalendarSuggestionService.WithExecutor(executor);
    const res = await svc.SuggestSlots({
      RangePreset: 'custom',
      CustomStartDateIso: '2026-06-15',
      CustomEndDateIso: '2026-06-15',
      DayWindow: 'mornings',
      DurationMinutes: 45,
      TimeZone: 'America/New_York',
    });

    expect(res.Status).toBe('connected');
    expect(res.ProviderSource).toBe('unified_availability');
    expect(res.Slots).toHaveLength(1);
    expect(res.Slots[0].Label).toContain('Jun 15');
  });

  it('M3: rejects out-of-range adjacent-day suggestions from 36h scheduling windows', () => {
    const win = ComputeCalendarSuggestionWindow({
      RangePreset: 'custom',
      CustomStartDateIso: '2026-06-15',
      CustomEndDateIso: '2026-06-15',
      DayWindow: 'mornings',
      DurationMinutes: 45,
      TimeZone: 'America/New_York',
    });
    const filtered = FilterSuggestedSlotsInWindow(
      [
        { StartIso: '2026-06-15T13:00:00Z', EndIso: '2026-06-15T13:45:00Z', DurationMinutes: 45, Label: 'Jun 15', AllSourcesFree: true },
        { StartIso: '2026-06-16T13:00:00Z', EndIso: '2026-06-16T13:45:00Z', DurationMinutes: 45, Label: 'Jun 16', AllSourcesFree: true },
      ],
      win,
      'mornings',
    );
    expect(filtered).toHaveLength(1);
    expect(filtered[0].StartIso).toBe('2026-06-15T13:00:00Z');
  });

  it('M6: rejects nonexistent DST spring-forward gap times instead of silently shifting hours', () => {
    // 2027-03-14 02:30 does not exist in America/New_York (clocks jump 02:00 -> 03:00 EDT)
    expect(ZonedWallTimeToUtcDateStrict(2027, 3, 14, 2, 30, 'America/New_York')).toBeNull();
    expect(CreateManualTimePollSlot('2027-03-14', '02:30', 45, 'America/New_York', [])).toBeNull();
    // 03:30 EDT exists
    expect(CreateManualTimePollSlot('2027-03-14', '03:30', 45, 'America/New_York', [])).not.toBeNull();
  });

  it('R3-H1: ResponsesTab preserves organizer lock-only toggle across TimePoll reloads and resets only on form switch', () => {
    expect(responsesTabSource).toContain('timePollDispatchCustomized');
    expect(responsesTabSource).toContain('if (state && !this.timePollDispatchCustomized)');
    expect(responsesTabSource).toMatch(/OnTimePollDispatchInvitesToggle\(enabled: boolean\)[\s\S]*?this\.timePollDispatchCustomized\s*=\s*true/);
  });

  it('R3-H2: submitOrganizerTimePollBallot fails closed on lookup error, blocks concurrent races, and rolls back created response on answer Save rejection', async () => {
    const fakeUser = { ID: '00000000-0000-4000-8000-000000000099', Name: 'Claire Dubois', Email: 'claire.dubois@morecheese.org' };

    // 1. Fail-closed on lookup failure (must NOT create a duplicate response)
    const getObjFailClosed = vi.fn();
    const failLookupProvider = {
      CurrentUser: fakeUser,
      GetEntityObject: getObjFailClosed,
    } as unknown as IMetadataProvider;
    const rvSpy = vi.spyOn(RunView, 'FromMetadataProvider').mockReturnValue({
      RunView: vi.fn().mockResolvedValue({ Success: false, Results: [], ErrorMessage: 'SQL timeout' }),
    } as unknown as RunView);
    try {
      const res = await submitOrganizerTimePollBallot(
        {
          FormID: '11111111-1111-4111-8111-111111111111',
          FormVersionID: '22222222-2222-4222-8222-222222222222',
          QuestionID: '33333333-3333-4333-8333-333333333333',
          RespondentTimeZone: 'America/New_York',
          Votes: { 'slot-1': 'Yes' },
        },
        failLookupProvider,
      );
      expect(res.Success).toBe(false);
      expect(res.Message).toContain('SQL timeout');
      expect(getObjFailClosed).not.toHaveBeenCalled();
    } finally {
      rvSpy.mockRestore();
    }

    // 2. Answer Save() rejection triggers Delete() rollback on newly created response + surfaces rollback failure
    const deleteFn = vi.fn().mockResolvedValue(false);
    const createdResponse = {
      ID: '44444444-4444-4444-8444-444444444444',
      NewRecord: vi.fn(),
      Save: vi.fn().mockResolvedValue(true),
      Delete: deleteFn,
      LatestResult: { CompleteMessage: 'Delete permission denied' },
    };
    const throwingAnswer = {
      NewRecord: vi.fn(),
      Save: vi.fn().mockRejectedValue(new Error('Answer constraint violation')),
    };
    const rollbackProvider = {
      CurrentUser: fakeUser,
      GetEntityObject: vi.fn()
        .mockResolvedValueOnce(createdResponse)
        .mockResolvedValueOnce(throwingAnswer),
    } as unknown as IMetadataProvider;
    const rvSpy2 = vi.spyOn(RunView, 'FromMetadataProvider').mockReturnValue({
      RunView: vi.fn().mockResolvedValue({ Success: true, Results: [] }),
    } as unknown as RunView);
    try {
      const res = await submitOrganizerTimePollBallot(
        {
          FormID: '11111111-1111-4111-8111-111111111112',
          FormVersionID: '22222222-2222-4222-8222-222222222222',
          QuestionID: '33333333-3333-4333-8333-333333333333',
          RespondentTimeZone: 'America/New_York',
          Votes: { 'slot-1': 'Yes' },
        },
        rollbackProvider,
      );
      expect(res.Success).toBe(false);
      expect(deleteFn).toHaveBeenCalledTimes(1);
      // Even when Delete() fails, newly created response stayed 'Partial' (never an orphaned 'Complete' tally row!)
      expect((createdResponse as { Status?: string }).Status).toBe('Partial');
      expect(res.Message).toContain('Answer constraint violation');
      expect(res.Message).toContain('rollback');
    } finally {
      rvSpy2.mockRestore();
    }

    // 3. Concurrent in-flight lock prevents duplicate parallel submissions for same FormID + UserID
    let releaseLookup!: () => void;
    const lookupBlocker = new Promise<void>((resolve) => { releaseLookup = resolve; });
    const rvSpy3 = vi.spyOn(RunView, 'FromMetadataProvider').mockReturnValue({
      RunView: vi.fn().mockImplementation(async () => {
        await lookupBlocker;
        return { Success: false, Results: [], ErrorMessage: 'aborted' };
      }),
    } as unknown as RunView);
    try {
      const p1 = submitOrganizerTimePollBallot(
        {
          FormID: '11111111-1111-4111-8111-111111111113',
          FormVersionID: '22222222-2222-4222-8222-222222222222',
          QuestionID: '33333333-3333-4333-8333-333333333333',
          RespondentTimeZone: 'America/New_York',
          Votes: { 'slot-1': 'Yes' },
        },
        failLookupProvider,
      );
      const p2 = submitOrganizerTimePollBallot(
        {
          FormID: '11111111-1111-4111-8111-111111111113',
          FormVersionID: '22222222-2222-4222-8222-222222222222',
          QuestionID: '33333333-3333-4333-8333-333333333333',
          RespondentTimeZone: 'America/New_York',
          Votes: { 'slot-1': 'Yes' },
        },
        failLookupProvider,
      );
      const r2 = await p2;
      expect(r2.Success).toBe(false);
      expect(r2.Message).toContain('already in progress');
      releaseLookup();
      await p1;
    } finally {
      rvSpy3.mockRestore();
    }
  });

  it('R3-H2b: BuildFormTimePollStateFromRows deduplicates concurrent cross-client organizer ballots by OrganizerUserID (latest wins)', () => {
    const orgId = '00000000-0000-4000-8000-000000000099';
    const qId = '33333333-3333-4333-8333-333333333333';
    const state = BuildFormTimePollStateFromRows({
      form: { ID: 'f1', Name: 'Cross-Tab Poll', Description: null },
      questions: [
        {
          ID: qId,
          QuestionType: 'TimePoll',
          Prompt: 'Pick times',
          Settings: JSON.stringify({
            OrganizerTimeZone: 'America/New_York',
            Slots: [
              { SlotID: 's1', StartUtc: '2027-01-05T13:00:00Z', EndUtc: '2027-01-05T13:45:00Z', DurationMinutes: 45 },
            ],
          }),
        },
      ],
      responses: [
        {
          ID: 'r-old',
          Status: 'Complete',
          Origin: 'Human',
          RespondentPerson: null,
          SubmittedAt: new Date('2027-01-02T10:00:00Z'),
          SourceMetadata: JSON.stringify({ OrganizerUserID: orgId, OrganizerName: 'Claire Dubois' }),
        },
        {
          ID: 'r-new',
          Status: 'Complete',
          Origin: 'Human',
          RespondentPerson: null,
          SubmittedAt: new Date('2027-01-02T10:00:05Z'),
          SourceMetadata: JSON.stringify({ OrganizerUserID: orgId, OrganizerName: 'Claire Dubois' }),
        },
        {
          ID: 'r-partial-orphan',
          Status: 'Partial',
          Origin: 'Human',
          RespondentPerson: null,
          SubmittedAt: null,
          SourceMetadata: JSON.stringify({ OrganizerUserID: orgId, OrganizerName: 'Claire Dubois' }),
        },
      ],
      answers: [
        { ResponseID: 'r-old', QuestionID: qId, TextValue: null, JSONValue: JSON.stringify({ RespondentTimeZone: 'UTC', Votes: { s1: 'Maybe' } }) },
        { ResponseID: 'r-new', QuestionID: qId, TextValue: null, JSONValue: JSON.stringify({ RespondentTimeZone: 'UTC', Votes: { s1: 'Yes' } }) },
        { ResponseID: 'r-partial-orphan', QuestionID: qId, TextValue: null, JSONValue: JSON.stringify({ RespondentTimeZone: 'UTC', Votes: { s1: 'No' } }) },
      ],
      finalizeRuns: [],
      currentUserId: orgId,
    });

    expect(state).not.toBeNull();
    expect(state!.Ballots).toHaveLength(1);
    expect(state!.Ballots[0].RespondentID).toBe('r-new');
    expect(state!.Ballots[0].Votes['s1']).toBe('Yes');
    expect(state!.ExistingOrganizerResponseID).toBe('r-new');
  });
});
