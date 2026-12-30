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
import { BuildFormTimePollStateFromRows } from './time-poll-responses';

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
  });
});
