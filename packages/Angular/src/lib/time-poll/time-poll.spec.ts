import { describe, expect, it, vi } from 'vitest';
import {
  ContainsForbiddenTimePollOverlayKey,
  CreateSyntheticIcfTimePollWorkspace,
  type TimePollCalendarSuggestionResult,
  type TimePollSlot,
  type TimePollVoteChoice,
} from '@mj-biz-apps/forms-entities';
import { TimePollWorkspaceComponent } from './time-poll-workspace.component';
import {
  TimePollCalendarSuggestionService,
  type CalendarRemoteOpExecutor,
} from './time-poll-calendar-suggestions.service';
import {
  BuildFormTimePollStateFromRows,
  executeFormTimePollFinalize,
  loadFormTimePollState,
} from './time-poll-responses';
import { runActionByName } from '../shared/authoring-actions';
import { Metadata, type IMetadataProvider } from '@memberjunction/core';

describe('TimePollWorkspaceComponent (List | Grid toggle & Doodle Matrix)', () => {
  it('switches cleanly between List and Grid views and emits ViewModeChange', () => {
    const ws = CreateSyntheticIcfTimePollWorkspace();
    const comp = new TimePollWorkspaceComponent();
    comp.PollTitle = ws.PollTitle;
    comp.OrganizerLabel = ws.OrganizerLabel;
    comp.Config = ws.Config;
    comp.Ballots = ws.Ballots;
    comp.VoterTimeZone = ws.VoterTimeZone;
    comp.IsOrganizerView = true;
    comp.ngOnChanges();

    const emitted: Array<'list' | 'grid'> = [];
    comp.ViewModeChange.subscribe((m) => emitted.push(m));

    expect(comp.ViewMode).toBe('list');
    comp.SetViewMode('grid');
    expect(comp.ViewMode).toBe('grid');
    expect(emitted).toEqual(['grid']);

    // Idempotent when clicking active mode
    comp.SetViewMode('grid');
    expect(emitted).toEqual(['grid']);

    comp.SetViewMode('list');
    expect(comp.ViewMode).toBe('list');
    expect(emitted).toEqual(['grid', 'list']);

    // Grid model reflects all 4 participants and best slot winner
    expect(comp.Grid.ParticipantRows).toHaveLength(4);
    expect(comp.Grid.RecommendedWinnerSlotID).toBe('slot-wed-mid');
    expect(comp.Grid.Columns.find((c) => c.SlotID === 'slot-wed-mid')?.IsBestSlot).toBe(true);
  });

  it('enforces HideOtherVotes privacy policy in Grid view and keeps private calendar overlay strictly in-memory', async () => {
    const ws = CreateSyntheticIcfTimePollWorkspace();
    const comp = new TimePollWorkspaceComponent();
    comp.Config = { ...ws.Config, HideOtherVotes: true };
    comp.Ballots = ws.Ballots;
    comp.VoterTimeZone = ws.VoterTimeZone;
    comp.IsOrganizerView = false;
    comp.ShowPrivateCalendarOverlay = true;
    comp.PrivateCalendarEvents = ws.PrivateCalendarEvents;
    comp.ViewMode = 'grid';
    comp.ngOnChanges();

    expect(comp.Grid.HiddenByPrivacyPolicy).toBe(true);
    expect(comp.Grid.ParticipantRows).toEqual([]);
    expect(comp.Grid.Columns.find((c) => c.SlotID === 'slot-tue-am')?.HasPrivateConflict).toBe(true);

    const submitted: Array<{ RespondentTimeZone: string; Votes: Record<string, TimePollVoteChoice> }> = [];
    comp.BallotSubmitted.subscribe((payload) => submitted.push(payload));

    comp.SetVote('slot-wed-mid', 'Yes');
    comp.SetVote('slot-thu-am', 'IfNeeded');
    await comp.SubmitBallot();

    expect(submitted).toHaveLength(1);
    expect(ContainsForbiddenTimePollOverlayKey(submitted[0])).toBeNull();
    expect(submitted[0].Votes).toEqual({ 'slot-wed-mid': 'Yes', 'slot-thu-am': 'IfNeeded' });
  });

  it('respects AllowIfNeeded=false and slot capacity limits in Grid voting', () => {
    const ws = CreateSyntheticIcfTimePollWorkspace();
    const comp = new TimePollWorkspaceComponent();
    comp.Config = { ...ws.Config, AllowIfNeeded: false, MaxVotesPerSlot: 4 };
    comp.Ballots = ws.Ballots; // slot-wed-mid already has 4 Yes votes -> full!
    comp.IsOrganizerView = false;
    comp.ngOnChanges();

    // IfNeeded disallowed
    comp.SetVote('slot-tue-am', 'IfNeeded');
    expect(comp.DraftVotes['slot-tue-am']).toBeUndefined();

    // Full slot refuses Yes, accepts No
    expect(comp.Grid.Columns.find((c) => c.SlotID === 'slot-wed-mid')?.IsFull).toBe(true);
    comp.SetVote('slot-wed-mid', 'Yes');
    expect(comp.DraftVotes['slot-wed-mid']).toBeUndefined();
    comp.SetVote('slot-wed-mid', 'No');
    expect(comp.DraftVotes['slot-wed-mid']).toBe('No');
  });

  it('executes organizer finalization and marks winning column finalized', async () => {
    const ws = CreateSyntheticIcfTimePollWorkspace();
    const comp = new TimePollWorkspaceComponent();
    comp.FormID = 'form-icf-1';
    comp.Config = ws.Config;
    comp.Ballots = ws.Ballots;
    comp.IsOrganizerView = true;
    comp.ExecuteFinalize = vi.fn(async () => ({ Success: true, Message: 'Finalized and 4 invites queued.' }));
    comp.ngOnChanges();

    comp.SelectWinner('slot-wed-mid');
    await comp.RequestFinalize();

    expect(comp.FinalizedSlotID).toBe('slot-wed-mid');
    expect(comp.Grid.Columns.find((c) => c.SlotID === 'slot-wed-mid')?.IsFinalized).toBe(true);
    expect(comp.FinalizeStatusMessage).toContain('Finalized');
  });
});

describe('TimePollCalendarSuggestionService (MJ #8485 / #8491 Remote Ops)', () => {
  it('queries Calendar.ListSources + Calendar.SuggestTimes when Unified Inbox Calendars is connected', async () => {
    const calls: string[] = [];
    const executor: CalendarRemoteOpExecutor = async (op) => {
      calls.push(op.OperationKey);
      if (op.OperationKey === 'Calendar.ListSources') {
        return {
          Success: true,
          ResultCode: 'SUCCESS',
          Output: {
            Success: true,
            Sources: [
              {
                SourceID: 'acc-1::primary',
                DisplayName: 'Outlook — Claire Dubois',
                AccountEmail: 'claire.dubois@morecheese.org',
                ProviderName: 'Microsoft Graph',
                ColorSlot: 'brand',
                IsPrimary: true,
              },
            ],
          } as never,
        };
      }
      if (op.OperationKey === 'Calendar.SuggestTimes') {
        return {
          Success: true,
          ResultCode: 'SUCCESS',
          Output: {
            Success: true,
            IsComplete: true,
            UncheckedSources: [],
            CheckedAtIso: '2026-06-10T15:00:00Z',
            Slots: [
              {
                StartIso: '2026-06-16T13:00:00Z',
                EndIso: '2026-06-16T13:45:00Z',
                DurationMinutes: 45,
                Label: 'Tue, Jun 16 · 9:00 AM EDT',
                AllSourcesFree: true,
              },
            ],
          } as never,
        };
      }
      return { Success: false, ResultCode: 'OPERATION_NOT_FOUND', ErrorMessage: 'Not registered' };
    };

    const svc = TimePollCalendarSuggestionService.WithExecutor(executor);
    const res: TimePollCalendarSuggestionResult = await svc.SuggestSlots({
      RangePreset: 'next_week',
      DayWindow: 'mornings',
      DurationMinutes: 45,
      TimeZone: 'America/New_York',
      ReferenceNowUtc: '2026-06-10T15:00:00Z',
    });

    expect(calls).toEqual(['Calendar.ListSources', 'Calendar.SuggestTimes']);
    expect(res.Status).toBe('connected');
    expect(res.ProviderSource).toBe('calendar_suggest_times');
    expect(res.Sources).toHaveLength(1);
    expect(res.Slots).toHaveLength(1);
    expect(res.SummaryLabel).toBe('Next week · Mornings · 45 min');
    expect(res.IsComplete).toBe(true);
  });

  it('falls back to Inbox.GetUnifiedAvailability when Calendar.ListSources is not registered', async () => {
    const executor: CalendarRemoteOpExecutor = async (op, input) => {
      if (op.OperationKey === 'Calendar.ListSources') {
        return { Success: false, ResultCode: 'OPERATION_NOT_FOUND', ErrorMessage: 'Unknown operation Calendar.ListSources' };
      }
      if (op.OperationKey === 'Inbox.GetUnifiedAvailability') {
        const day = (input as { DateIso: string }).DateIso;
        return {
          Success: true,
          ResultCode: 'SUCCESS',
          Output: {
            Success: true,
            Accounts: [
              {
                ID: 'ua-1',
                ProviderKey: 'GoogleCalendar',
                AccountIdentifier: 'claire.dubois@morecheese.org',
                DisplayName: 'Google — ICF Board',
                IncludeInFreeBusy: true,
              },
            ],
            RecommendedSlots:
              day === '2026-06-15'
                ? [
                    // 09:00 EDT (in mornings window)
                    { StartIso: '2026-06-15T13:00:00Z', EndIso: '2026-06-15T13:45:00Z', DurationMinutes: 45, Label: 'Mon, Jun 15 · 9:00 AM EDT' },
                    // 15:00 EDT (outside mornings window -> should be filtered out!)
                    { StartIso: '2026-06-15T19:00:00Z', EndIso: '2026-06-15T19:45:00Z', DurationMinutes: 45, Label: 'Mon, Jun 15 · 3:00 PM EDT' },
                  ]
                : [],
          } as never,
        };
      }
      return { Success: false, ResultCode: 'OPERATION_NOT_FOUND' };
    };

    const svc = TimePollCalendarSuggestionService.WithExecutor(executor);
    const res = await svc.SuggestSlots({
      RangePreset: 'next_week',
      DayWindow: 'mornings',
      DurationMinutes: 45,
      TimeZone: 'America/New_York',
      ReferenceNowUtc: '2026-06-10T15:00:00Z',
    });

    expect(res.Status).toBe('connected');
    expect(res.ProviderSource).toBe('unified_availability');
    expect(res.Sources).toHaveLength(1);
    expect(res.Slots).toHaveLength(1);
    expect(res.Slots[0].Label).toBe('Mon, Jun 15 · 9:00 AM EDT');
  });

  it('returns not_connected gracefully when user has zero connected calendar accounts', async () => {
    const executor: CalendarRemoteOpExecutor = async (op) => {
      if (op.OperationKey === 'Calendar.ListSources') {
        return { Success: true, ResultCode: 'SUCCESS', Output: { Success: true, Sources: [] } as never };
      }
      return { Success: false, ResultCode: 'OPERATION_NOT_FOUND' };
    };

    const svc = TimePollCalendarSuggestionService.WithExecutor(executor);
    const res = await svc.SuggestSlots({
      RangePreset: 'next_week',
      DayWindow: 'mornings',
      DurationMinutes: 45,
      TimeZone: 'America/New_York',
    });

    expect(res.Status).toBe('not_connected');
    expect(res.Slots).toEqual([]);
  });

  it('returns unavailable gracefully when host MJAPI has neither calendar nor scheduling remote ops', async () => {
    const executor: CalendarRemoteOpExecutor = async () => ({
      Success: false,
      ResultCode: 'OPERATION_NOT_FOUND',
      ErrorMessage: 'Operation not registered on server',
    });

    const svc = TimePollCalendarSuggestionService.WithExecutor(executor);
    const res = await svc.SuggestSlots({
      RangePreset: 'next_week',
      DayWindow: 'business_hours',
      DurationMinutes: 30,
      TimeZone: 'UTC',
    });

    expect(res.Status).toBe('unavailable');
    expect(res.ProviderSource).toBe('none');
    expect(res.Slots).toEqual([]);
  });
});

describe('BuildFormTimePollStateFromRows (Live Explorer Responses Tab Integration)', () => {
  it('extracts TimePoll config, respondent ballots, and finalized slot from persisted form rows', () => {
    const slots: TimePollSlot[] = [
      { SlotID: 's1', StartUtc: '2026-06-16T13:00:00Z', EndUtc: '2026-06-16T13:45:00Z', DurationMinutes: 45, Label: 'Tue, Jun 16 · 09:00 EDT' },
      { SlotID: 's2', StartUtc: '2026-06-17T15:00:00Z', EndUtc: '2026-06-17T15:45:00Z', DurationMinutes: 45, Label: 'Wed, Jun 17 · 11:00 EDT' },
    ];

    const state = BuildFormTimePollStateFromRows({
      form: { ID: 'f1', Name: 'ICF Standards Sync Poll', Description: null },
      questions: [
        { ID: 'q-name', Prompt: 'Your Name', QuestionType: 'ShortText', Settings: null },
        { ID: 'q-email', Prompt: 'Your Email', QuestionType: 'Email', Settings: null },
        {
          ID: 'q-poll',
          Prompt: 'Which times work?',
          QuestionType: 'TimePoll',
          Settings: JSON.stringify({
            organizerTimeZone: 'America/New_York',
            durationMinutes: 45,
            allowIfNeeded: true,
            hideOtherVotes: false,
            slots,
          }),
        },
      ],
      responses: [
        { ID: 'r1', Status: 'Complete', SubmittedAt: new Date('2026-06-11T10:00:00Z'), RespondentPerson: 'Henrik Lindqvist', Origin: 'Human', SourceMetadata: null },
        { ID: 'r2', Status: 'Partial', SubmittedAt: null, RespondentPerson: null, Origin: 'Human', SourceMetadata: null },
        { ID: 'r3', Status: 'Complete', SubmittedAt: new Date('2026-06-11T11:00:00Z'), RespondentPerson: 'Simulated Persona', Origin: 'Simulated', SourceMetadata: null },
      ],
      answers: [
        { ResponseID: 'r1', QuestionID: 'q-name', TextValue: 'Henrik Lindqvist', JSONValue: null },
        { ResponseID: 'r1', QuestionID: 'q-email', TextValue: 'henrik@nordic-dairy.example', JSONValue: null },
        {
          ResponseID: 'r1',
          QuestionID: 'q-poll',
          TextValue: null,
          JSONValue: JSON.stringify({ RespondentTimeZone: 'Europe/Stockholm', Votes: { s1: 'IfNeeded', s2: 'Yes' } }),
        },
      ],
      finalizeRuns: [{ Status: 'Finalized', WinningSlotID: 's2' }],
      organizerLabel: 'Claire Dubois (Organizer)',
    });

    expect(state).not.toBeNull();
    expect(state?.PollTitle).toBe('ICF Standards Sync Poll');
    expect(state?.Ballots).toHaveLength(1);
    expect(state?.Ballots[0].RespondentLabel).toBe('Henrik Lindqvist');
    expect(state?.Ballots[0].Votes).toEqual({ s1: 'IfNeeded', s2: 'Yes' });
    expect(state?.FinalizedSlotID).toBe('s2');

    // H-04: Workspace finalized banner reflects persisted InviteDeliveryStatus honestly (never falsely claims invites dispatched)
    const comp = new TimePollWorkspaceComponent();
    comp.FinalizedSlotID = 's2';
    comp.FinalizedInviteDeliveryStatus = 'MeetingAttendeesRecordedNoEmailBridge';
    expect(comp.FinalizedBannerMessage).toContain('no email invite bridge configured');
    expect(comp.FinalizedBannerMessage).not.toContain('Invites dispatched');

    comp.FinalizedInviteDeliveryStatus = 'Dispatched';
    comp.FinalizedInviteCount = 3;
    expect(comp.FinalizedBannerMessage).toContain('3 invite(s) dispatched');
  });

  it('M3-03: reports Unknown (never speculatively MeetingAttendeesRecordedNoEmailBridge) on legacy finalize runs without persisted delivery status', () => {
    const slots: TimePollSlot[] = [
      { SlotID: 's1', StartUtc: '2026-06-16T13:00:00Z', EndUtc: '2026-06-16T13:45:00Z', DurationMinutes: 45, Label: 'Tue' },
    ];
    const state = BuildFormTimePollStateFromRows({
      form: { ID: 'f-legacy', Name: 'Legacy Poll', Description: null },
      questions: [
        {
          ID: 'q-poll',
          Prompt: 'Pick a slot',
          QuestionType: 'TimePoll',
          Settings: JSON.stringify({ organizerTimeZone: 'UTC', durationMinutes: 45, slots }),
        },
      ],
      responses: [],
      answers: [],
      finalizeRuns: [
        {
          Status: 'Finalized',
          WinningSlotID: 's1',
          CalendarEventID: 'meeting-legacy-1',
          DispatchedInviteCount: 0,
          PayloadJSON: null,
        },
      ],
    });
    expect(state?.FinalizedInviteDeliveryStatus).toBe('Unknown');
  });

  it('M3-02 & M3-09: clears stale FinalizeStatusMessage on ngOnChanges, prioritizes persisted FinalizedInviteDeliveryStatus, and blocks finalization when DataLoadError is set', async () => {
    const ws = CreateSyntheticIcfTimePollWorkspace();
    const comp = new TimePollWorkspaceComponent();
    comp.FormID = 'form-a';
    comp.Config = ws.Config;
    comp.Ballots = ws.Ballots;
    comp.IsOrganizerView = true;
    comp.FinalizeStatusMessage = 'Stale message from previous form';
    comp.FinalizedSlotID = 'slot-wed-mid';
    comp.FinalizedInviteDeliveryStatus = 'MeetingAttendeesRecordedNoEmailBridge';
    comp.ngOnChanges({
      FormID: {
        previousValue: 'form-prev',
        currentValue: 'form-a',
        firstChange: false,
        isFirstChange: () => false,
      },
    });

    expect(comp.FinalizeStatusMessage).toBe('');
    expect(comp.FinalizedBannerMessage).toContain('no email invite bridge configured');

    // DataLoadError blocks RequestFinalize cleanly
    const execSpy = vi.fn(async () => ({ Success: true, Message: 'Should not run' }));
    const blocked = new TimePollWorkspaceComponent();
    blocked.FormID = 'form-b';
    blocked.Config = ws.Config;
    blocked.Ballots = [];
    blocked.IsOrganizerView = true;
    blocked.DataLoadError = 'Could not load TimePoll responses (timeout)';
    blocked.ExecuteFinalize = execSpy;
    blocked.ngOnChanges();
    blocked.SelectWinner('slot-wed-mid');
    await blocked.RequestFinalize();

    expect(execSpy).not.toHaveBeenCalled();
    expect(blocked.FinalizeStatusMessage).toContain('Could not load TimePoll responses');
  });

  it('M3-09: loadFormTimePollState surfaces DataLoadError when responses or answers fail to load instead of silently returning empty recipients', async () => {
    const slots: TimePollSlot[] = [
      { SlotID: 's1', StartUtc: '2026-06-16T13:00:00Z', EndUtc: '2026-06-16T13:45:00Z', DurationMinutes: 45, Label: 'Tue' },
    ];
    const makeProvider = (failResponses: boolean, failAnswers: boolean) =>
      ({
        CurrentUser: { ID: 'u-1', Name: 'Organizer' },
        RunViews: async () => [
          { Success: true, Results: [{ ID: 'f1', Name: 'Poll', Description: null }] },
          {
            Success: true,
            Results: [
              {
                ID: 'q1',
                Prompt: 'Pick time',
                QuestionType: 'TimePoll',
                Settings: JSON.stringify({ organizerTimeZone: 'UTC', durationMinutes: 45, slots }),
              },
            ],
          },
          failResponses
            ? { Success: false, ErrorMessage: 'Responses DB timeout', Results: [] }
            : {
                Success: true,
                Results: [
                  { ID: 'r1', Status: 'Complete', SubmittedAt: new Date(), RespondentPerson: 'Voter', Origin: 'Human', SourceMetadata: null },
                ],
              },
          { Success: true, Results: [] },
          { Success: true, Results: [] },
        ],
        RunView: async () =>
          failAnswers
            ? { Success: false, ErrorMessage: 'Answers permission denied', Results: [] }
            : { Success: true, Results: [] },
      }) as unknown as IMetadataProvider;

    const failedRespState = await loadFormTimePollState('f1', makeProvider(true, false));
    expect(failedRespState?.DataLoadError).toContain('Responses DB timeout');

    const failedAnsState = await loadFormTimePollState('f1', makeProvider(false, true));
    expect(failedAnsState?.DataLoadError).toContain('Answers permission denied');
  });

  it('H3-09, M3-01 & M3-04: runActionByName rejects non-GraphQL providerOverride, binds execution to supplied GraphQL provider, reads result.Result outputs, and decouples RequireInviteDispatch from DispatchInvites', async () => {
    // H3-09: Non-GraphQL providerOverride fails closed cleanly
    const nonGqlProvider = {
      RunView: async () => ({ Success: true, Results: [{ ID: 'act-1' }] }),
    } as unknown as IMetadataProvider;
    const rejected = await runActionByName(
      'Forms: Finalize TimePoll',
      [],
      { RunView: async () => ({ Success: true, Results: [{ ID: 'act-1' }] }) as never },
      nonGqlProvider,
    );
    expect(rejected.ok).toBe(false);
    if (!rejected.ok) {
      expect(rejected.message).toContain('does not support GraphQL action execution');
    }

    // H3-09 + M3-01 + M3-04: GraphQL-capable providerOverride receives ExecuteGQL with decoupled RequireInviteDispatch=false
    // and executeFormTimePollFinalize extracts outputs from result.Result (GraphQL ResultData object map)
    let capturedVariables: Record<string, unknown> | null = null;
    const gqlProvider = {
      RunView: async () => ({ Success: true, Results: [{ ID: 'act-finalize-1' }] }),
      ExecuteGQL: async (_query: unknown, variables: Record<string, unknown>) => {
        capturedVariables = variables;
        return {
          RunAction: {
            Success: true,
            Message: 'Finalized canonical meeting',
            ResultCode: 'SUCCESS',
            ResultData: JSON.stringify({
              '0': { Name: 'CalendarEventID', Value: 'mtg-gql-42', Type: 'Output' },
              '1': { Name: 'DispatchedInviteCount', Value: '2', Type: 'Output' },
              '2': { Name: 'InviteDeliveryStatus', Value: 'MeetingAttendeesRecordedNoEmailBridge', Type: 'Output' },
            }),
          },
        };
      },
    } as unknown as IMetadataProvider;

    const finalizeRes = await executeFormTimePollFinalize(
      {
        FormID: 'form-gql-1',
        WinningSlotID: 'slot-1',
        StartUtc: '2026-06-16T13:00:00Z',
        EndUtc: '2026-06-16T13:45:00Z',
        OrganizerTimeZone: 'UTC',
        EventTitle: 'Sync',
        AttendeeEmails: ['a@example.org', 'b@example.org'],
        IdempotencyKey: 'idem-gql-1',
        DispatchInvites: true,
      },
      gqlProvider,
    );

    expect(finalizeRes.Success).toBe(true);
    expect(finalizeRes.CalendarEventID).toBe('mtg-gql-42');
    expect(finalizeRes.DispatchedInviteCount).toBe(2);
    expect(finalizeRes.InviteDeliveryStatus).toBe('MeetingAttendeesRecordedNoEmailBridge');

    const sentParams = (capturedVariables?.['input'] as { Params: Array<{ Name: string; Value: string }> } | undefined)?.Params ?? [];
    expect(sentParams.find((p) => p.Name === 'AllowLockOnly')?.Value).toBe('false');
    expect(sentParams.find((p) => p.Name === 'RequireInviteDispatch')?.Value).toBe('false');
  });

  it('H4-09, H4-10, M4-05 & M4-06: binds default Metadata.Provider consistently without override, flags truncated reads, rejects contradictory RequireInviteDispatch+DispatchInvites=false, and drops stale async finalize completions after Form switch', async () => {
    // H4-09: Without explicit providerOverride, executeFormTimePollFinalize routes BOTH lookup and GraphQL execution to Metadata.Provider!
    const prevProvider = Metadata.Provider;
    let gqlExecutedOnMetadataProvider = false;
    const activeMetaProvider = {
      RunView: async () => ({ Success: true, Results: [{ ID: 'act-meta-1' }] }),
      ExecuteGQL: async () => {
        gqlExecutedOnMetadataProvider = true;
        return {
          RunAction: {
            Success: true,
            Message: 'Executed on Metadata.Provider',
            ResultCode: 'SUCCESS',
            ResultData: JSON.stringify({
              '0': { Name: 'CalendarEventID', Value: 'mtg-meta-9', Type: 'Output' },
              '1': { Name: 'InviteDeliveryStatus', Value: 'MeetingAttendeesRecordedNoEmailBridge', Type: 'Output' },
            }),
          },
        };
      },
    } as unknown as IMetadataProvider;
    Metadata.Provider = activeMetaProvider;
    try {
      const noOverrideRes = await executeFormTimePollFinalize({
        FormID: 'form-meta-1',
        WinningSlotID: 'slot-1',
        StartUtc: '2026-06-16T13:00:00Z',
        EndUtc: '2026-06-16T13:45:00Z',
        OrganizerTimeZone: 'UTC',
        EventTitle: 'Sync',
        AttendeeEmails: ['a@example.org'],
        IdempotencyKey: 'idem-meta-1',
        DispatchInvites: true,
      });
      expect(noOverrideRes.Success).toBe(true);
      expect(gqlExecutedOnMetadataProvider).toBe(true);
    } finally {
      Metadata.Provider = prevProvider;
    }

    // M4-05: Contradictory { DispatchInvites: false, RequireInviteDispatch: true } rejected client-side
    const contraClientRes = await executeFormTimePollFinalize({
      FormID: 'form-contra-1',
      WinningSlotID: 'slot-1',
      StartUtc: '2026-06-16T13:00:00Z',
      EndUtc: '2026-06-16T13:45:00Z',
      OrganizerTimeZone: 'UTC',
      EventTitle: 'Sync',
      AttendeeEmails: ['a@example.org'],
      IdempotencyKey: 'idem-contra-1',
      DispatchInvites: false,
      RequireInviteDispatch: true,
    });
    expect(contraClientRes.Success).toBe(false);
    expect(contraClientRes.Message).toContain('RequireInviteDispatch');

    // H4-10: Successful but truncated responses/answers reads set DataLoadError!
    const slots: TimePollSlot[] = [
      { SlotID: 's1', StartUtc: '2026-06-16T13:00:00Z', EndUtc: '2026-06-16T13:45:00Z', DurationMinutes: 45, Label: 'Tue' },
    ];
    const truncatedProvider = {
      CurrentUser: { ID: 'u-1', Name: 'Organizer' },
      RunViews: async () => [
        { Success: true, Results: [{ ID: 'f-trunc', Name: 'Poll', Description: null }] },
        {
          Success: true,
          Results: [
            {
              ID: 'q1',
              Prompt: 'Pick time',
              QuestionType: 'TimePoll',
              Settings: JSON.stringify({ organizerTimeZone: 'UTC', durationMinutes: 45, slots }),
            },
          ],
        },
        {
          Success: true,
          TotalRowCount: 1500,
          Results: [
            { ID: 'r1', Status: 'Complete', SubmittedAt: new Date(), RespondentPerson: 'Voter 1', Origin: 'Human', SourceMetadata: null },
          ],
        },
        { Success: true, Results: [] },
        { Success: true, Results: [] },
      ],
      RunView: async () => ({ Success: true, Results: [] }),
    } as unknown as IMetadataProvider;
    const truncState = await loadFormTimePollState('f-trunc', truncatedProvider);
    expect(truncState?.DataLoadError).toContain('truncated');

    // M4-06: Late async finalize completion for Form A is discarded after switching to Form B!
    const ws = CreateSyntheticIcfTimePollWorkspace();
    const comp = new TimePollWorkspaceComponent();
    comp.FormID = 'form-A';
    comp.Config = ws.Config;
    comp.Ballots = ws.Ballots;
    comp.IsOrganizerView = true;
    let resolveFormA: (v: { Success: boolean; Message: string; CalendarEventID: string }) => void = () => undefined;
    comp.ExecuteFinalize = () =>
      new Promise((res) => {
        resolveFormA = res;
      });
    comp.ngOnChanges();
    comp.SelectWinner('slot-wed-mid');
    const pendingFinalizeA = comp.RequestFinalize();

    // User switches to Form B before Form A finishes!
    comp.FormID = 'form-B';
    comp.FinalizedSlotID = null;
    comp.FinalizedCalendarEventID = null;
    comp.ngOnChanges({
      FormID: { previousValue: 'form-A', currentValue: 'form-B', firstChange: false, isFirstChange: () => false },
    });

    resolveFormA({ Success: true, Message: 'Form A finalized', CalendarEventID: 'mtg-form-A' });
    await pendingFinalizeA;

    expect(comp.FinalizedSlotID).toBeNull();
    expect(comp.FinalizedCalendarEventID).toBeNull();
    expect(comp.FinalizeStatusMessage).toBe('');

    // M5-06: Truncated FormQuestions read sets DataLoadError (prevents omitting Email question & voters)
    const truncQuestionsProvider = {
      CurrentUser: { ID: 'u-1', Name: 'Organizer' },
      RunViews: async () => [
        { Success: true, Results: [{ ID: 'f-tq', Name: 'Poll', Description: null }] },
        {
          Success: true,
          TotalRowCount: 5,
          Results: [
            {
              ID: 'q1',
              Prompt: 'Pick time',
              QuestionType: 'TimePoll',
              Settings: JSON.stringify({ organizerTimeZone: 'UTC', durationMinutes: 45, slots }),
            },
          ],
        },
        { Success: true, TotalRowCount: 0, Results: [] },
        { Success: true, Results: [] },
        { Success: true, Results: [] },
      ],
      RunView: async () => ({ Success: true, Results: [] }),
    } as unknown as IMetadataProvider;
    const truncQState = await loadFormTimePollState('f-tq', truncQuestionsProvider);
    expect(truncQState?.DataLoadError).toContain('form questions were truncated');

    // M5-07: OnPush ChangeDetectorRef.markForCheck() is invoked when async RequestFinalize settles (including errors)
    const markForCheck = vi.fn();
    const cdrComp = new TimePollWorkspaceComponent({ markForCheck } as never);
    cdrComp.FormID = 'form-cdr';
    cdrComp.Config = ws.Config;
    cdrComp.Ballots = ws.Ballots;
    cdrComp.IsOrganizerView = true;
    cdrComp.ExecuteFinalize = vi.fn().mockRejectedValue(new Error('Network down'));
    cdrComp.ngOnChanges();
    cdrComp.SelectWinner('slot-wed-mid');
    await cdrComp.RequestFinalize();
    expect(cdrComp.Finalizing).toBe(false);
    expect(cdrComp.FinalizeStatusMessage).toBe('Network down');
    expect(markForCheck).toHaveBeenCalled();

    // L7-02: Multi-chunk (>100 responses) answer loading uses bounded RunViews batches instead of sequential waterfall
    const manyResponses = Array.from({ length: 250 }, (_, idx) => ({
      ID: `resp-${idx + 1}`,
      Status: 'Complete',
      SubmittedAt: new Date(),
      RespondentPerson: `Voter ${idx + 1}`,
      Origin: 'Human',
      SourceMetadata: null,
    }));
    const answerRunViewsCalls: number[] = [];
    let isFirstRunViews = true;
    const batchedProvider = {
      CurrentUser: { ID: 'u-1', Name: 'Organizer' },
      RunViews: async (queries: unknown[]) => {
        if (isFirstRunViews) {
          isFirstRunViews = false;
          return [
            { Success: true, Results: [{ ID: 'f-batch', Name: 'Big Poll', Description: null }] },
            {
              Success: true,
              TotalRowCount: 1,
              Results: [
                {
                  ID: 'q1',
                  Prompt: 'Pick time',
                  QuestionType: 'TimePoll',
                  Settings: JSON.stringify({ organizerTimeZone: 'UTC', durationMinutes: 45, slots }),
                },
              ],
            },
            { Success: true, TotalRowCount: 250, Results: manyResponses },
            { Success: true, Results: [] },
            { Success: true, Results: [] },
          ];
        }
        answerRunViewsCalls.push(queries.length);
        return queries.map(() => ({ Success: true, TotalRowCount: 0, Results: [] }));
      },
      RunView: async () => {
        throw new Error('Should use batched RunViews for multi-chunk answers, not sequential RunView');
      },
    } as unknown as IMetadataProvider;
    const batchedState = await loadFormTimePollState('f-batch', batchedProvider);
    expect(batchedState?.DataLoadError).toBeNull();
    expect(answerRunViewsCalls).toEqual([3]);

    // M8-04 & L8-01: Short RunViews answer batch MUST set DataLoadError (never silently return 0 ballots)
    // AND unrecognized persisted/returned InviteDeliveryStatus normalizes to 'Unknown' in Explorer state!
    const manyResponses601 = Array.from({ length: 601 }, (_, idx) => ({
      ID: `r-${idx + 1}`,
      Status: 'Complete',
      SubmittedAt: new Date(),
      RespondentPerson: `Voter ${idx + 1}`,
      Origin: 'Human',
      SourceMetadata: null,
    }));
    let shortBatchFirst = true;
    const shortBatchProvider = {
      CurrentUser: { ID: 'u-1', Name: 'Organizer' },
      RunViews: async () => {
        if (shortBatchFirst) {
          shortBatchFirst = false;
          return [
            { Success: true, Results: [{ ID: 'f-short', Name: 'Poll', Description: null }] },
            {
              Success: true,
              TotalRowCount: 1,
              Results: [
                {
                  ID: 'q1',
                  Prompt: 'Pick time',
                  QuestionType: 'TimePoll',
                  Settings: JSON.stringify({ organizerTimeZone: 'UTC', durationMinutes: 45, slots }),
                },
              ],
            },
            { Success: true, TotalRowCount: 601, Results: manyResponses601 },
            {
              Success: true,
              Results: [
                {
                  WinningSlotID: 's1',
                  Status: 'Finalized',
                  PayloadJSON: JSON.stringify({ _checkpoint: { DispatchSnapshot: { InviteDeliveryStatus: 'bogus' } } }),
                },
              ],
            },
            { Success: true, Results: [] },
          ];
        }
        return []; // Missing batch results!
      },
    } as unknown as IMetadataProvider;
    const shortState = await loadFormTimePollState('f-short', shortBatchProvider);
    expect(shortState?.DataLoadError).toContain('expected 5 batch result(s), received 0');
    expect(shortState?.FinalizedInviteDeliveryStatus).toBe('Unknown');
  });
});
