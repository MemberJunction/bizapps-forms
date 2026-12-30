/**
 * Unit & cyber-containment tests for TimePoll ("Find a Time") & Generic Form-Level OnFinalize
 * Lifecycle Workflow Hook.
 */
import { describe, expect, it, vi } from 'vitest';
import type { UserInfo } from '@memberjunction/core';
import {
  AggregateTimePollTally,
  ComputePrivateCalendarConflicts,
  CreateGroupTimePollTemplate,
  CreateSyntheticIcfTimePollWorkspace,
  FORM_QUESTION_TYPES,
  StripTimePollFromPartialAutosave,
  ValidateAndSanitizeTimePollBallot,
  ValidateTimePollConfig,
} from '@mj-biz-apps/forms-entities';
import {
  FormTimePollEngine,
  InMemoryFormFinalizeLockStore,
} from './form-time-poll-engine.js';

const organizerUser = { ID: 'u-org-1', Name: 'Claire Beaumont' } as unknown as UserInfo;

describe('TimePoll ("Find a Time") & OnFinalize Lifecycle Hook', () => {
  it('adds TimePoll as a distinct QuestionType while preserving Doodle untouched', () => {
    expect(FORM_QUESTION_TYPES).toContain('TimePoll');
    expect(FORM_QUESTION_TYPES).toContain('Doodle');
  });

  it('enforces HideOtherVotes=true server-side: non-organizers receive zero voter identities or counts', () => {
    const ws = CreateSyntheticIcfTimePollWorkspace();
    const hiddenConfig = { ...ws.Config, HideOtherVotes: true };

    const viewerTally = FormTimePollEngine.Instance.GetPollTallyForViewer({
      Config: hiddenConfig,
      Ballots: ws.Ballots,
      IsOrganizer: false,
    });
    expect(viewerTally.HiddenByPrivacyPolicy).toBe(true);
    expect(viewerTally.TotalRespondents).toBeNull();
    expect(viewerTally.RecommendedWinnerSlotID).toBeNull();
    for (const slot of viewerTally.Slots) {
      expect(slot.YesCount).toBeNull();
      expect(slot.IfNeededCount).toBeNull();
      expect(slot.NoCount).toBeNull();
      expect(slot.Voters).toEqual([]);
    }

    const organizerTally = FormTimePollEngine.Instance.GetPollTallyForViewer({
      Config: hiddenConfig,
      Ballots: ws.Ballots,
      IsOrganizer: true,
    });
    expect(organizerTally.HiddenByPrivacyPolicy).toBe(false);
    expect(organizerTally.TotalRespondents).toBe(4);
    expect(organizerTally.RecommendedWinnerSlotID).toBe('slot-wed-mid');
    expect(organizerTally.Slots.find((s) => s.SlotID === 'slot-wed-mid')?.YesCount).toBe(4);
  });

  it('rejects private calendar overlay keys from persisted ballots and strips TimePoll from Partial autosaves', () => {
    const ws = CreateSyntheticIcfTimePollWorkspace();
    const cfgCheck = ValidateTimePollConfig(ws.Config);
    expect(cfgCheck.Valid).toBe(true);

    // Client-local calendar overlay detects the overlap in memory
    const conflicts = ComputePrivateCalendarConflicts(ws.Config.Slots, ws.PrivateCalendarEvents);
    expect(conflicts.find((c) => c.SlotID === 'slot-tue-am')?.HasConflict).toBe(true);
    expect(conflicts.find((c) => c.SlotID === 'slot-wed-mid')?.HasConflict).toBe(false);

    // Attempting to persist private calendar overlay fields is strictly refused
    const badSubmit = FormTimePollEngine.Instance.ValidateSubmitBallot({
      RawBallot: {
        RespondentTimeZone: 'America/New_York',
        Votes: { 'slot-wed-mid': 'Yes' },
        CalendarEvents: ws.PrivateCalendarEvents,
        ConflictingTitles: ['Cold-Chain Vendor Contract Review'],
      },
      Config: ws.Config,
      ExistingYesCountsBySlot: {},
    });
    expect(badSubmit.Valid).toBe(false);
    expect(badSubmit.Errors.join(' ')).toContain('private calendar overlay');

    // Partial autosave strips TimePoll question answers & any calendar overlay keys (zero Partial leak)
    const qTypes = new Map([
      ['q-name', 'ShortText'],
      ['q-poll', 'TimePoll'],
    ]);
    const sanitizedPartial = FormTimePollEngine.Instance.SanitizePartialAutosavePayload(
      {
        'q-name': 'Henrik',
        'q-poll': { 'slot-wed-mid': 'Yes' },
        privateCalendarEvents: ws.PrivateCalendarEvents,
      },
      qTypes,
    );
    expect(sanitizedPartial).toEqual({ 'q-name': 'Henrik' });
    expect('q-poll' in sanitizedPartial).toBe(false);
    expect('privateCalendarEvents' in sanitizedPartial).toBe(false);
  });

  it('enforces AllowIfNeeded=false and MaxVotesPerSlot capacity caps on ballot submit', () => {
    const ws = CreateSyntheticIcfTimePollWorkspace();
    const cappedConfig = { ...ws.Config, AllowIfNeeded: false, MaxVotesPerSlot: 2 };

    const ifNeededAttempt = ValidateAndSanitizeTimePollBallot(
      { RespondentTimeZone: 'UTC', Votes: { 'slot-wed-mid': 'IfNeeded' } },
      cappedConfig,
      {},
    );
    expect(ifNeededAttempt.Valid).toBe(false);
    expect(ifNeededAttempt.Errors.join(' ')).toContain('IfNeeded');

    const overCapAttempt = ValidateAndSanitizeTimePollBallot(
      { RespondentTimeZone: 'UTC', Votes: { 'slot-wed-mid': 'Yes' } },
      cappedConfig,
      { 'slot-wed-mid': 2 },
    );
    expect(overCapAttempt.Valid).toBe(false);
    expect(overCapAttempt.Errors.join(' ')).toContain('MaxVotesPerSlot');

    const allowedAttempt = ValidateAndSanitizeTimePollBallot(
      { RespondentTimeZone: 'UTC', Votes: { 'slot-thu-am': 'Yes' } },
      cappedConfig,
      { 'slot-wed-mid': 2, 'slot-thu-am': 1 },
    );
    expect(allowedAttempt.Valid).toBe(true);
    expect(allowedAttempt.Ballot?.Votes).toEqual({ 'slot-thu-am': 'Yes' });
  });

  it('prevents double-finalization, honors same-key idempotency, and supports organizer hook opt-out', async () => {
    const lockStore = new InMemoryFormFinalizeLockStore();
    const dispatchSpy = vi.fn().mockResolvedValue({
      CalendarEventID: 'cal-ev-001',
      DispatchedInviteCount: 4,
    });

    const first = await FormTimePollEngine.Instance.FinalizeForm(
      {
        FormID: 'form-tp-1',
        IdempotencyKey: 'fin-key-1',
        WinningSlotID: 'slot-wed-mid',
        Payload: { Title: 'ICF Kickoff' },
        LockStore: lockStore,
        Dispatcher: { DispatchOnFinalize: dispatchSpy },
      },
      organizerUser,
    );
    expect(first.Status).toBe('Finalized');
    expect(first.HookExecuted).toBe(true);
    expect(first.CalendarEventID).toBe('cal-ev-001');
    expect(first.DispatchedInviteCount).toBe(4);
    expect(dispatchSpy).toHaveBeenCalledTimes(1);

    // Same idempotency key + same winning slot -> idempotent success, ZERO duplicate dispatch
    const retry = await FormTimePollEngine.Instance.FinalizeForm(
      {
        FormID: 'form-tp-1',
        IdempotencyKey: 'fin-key-1',
        WinningSlotID: 'slot-wed-mid',
        LockStore: lockStore,
        Dispatcher: { DispatchOnFinalize: dispatchSpy },
      },
      organizerUser,
    );
    expect(retry.Status).toBe('AlreadyFinalizedIdempotent');
    expect(retry.HookExecuted).toBe(false);
    expect(retry.CalendarEventID).toBe('cal-ev-001');
    expect(dispatchSpy).toHaveBeenCalledTimes(1);

    // Different slot or different idempotency key -> refused loudly (prevents double-finalization)
    await expect(
      FormTimePollEngine.Instance.FinalizeForm(
        {
          FormID: 'form-tp-1',
          IdempotencyKey: 'fin-key-2',
          WinningSlotID: 'slot-thu-am',
          LockStore: lockStore,
          Dispatcher: { DispatchOnFinalize: dispatchSpy },
        },
        organizerUser,
      ),
    ).rejects.toThrow(/already finalized/i);

    // Organizer toggles OnFinalize hook OFF -> locks slot without invoking dispatcher
    const lockStore2 = new InMemoryFormFinalizeLockStore();
    const optedOut = await FormTimePollEngine.Instance.FinalizeForm(
      {
        FormID: 'form-tp-2',
        IdempotencyKey: 'fin-key-optout',
        WinningSlotID: 'slot-tue-am',
        RunOnFinalizeHook: false,
        LockStore: lockStore2,
        Dispatcher: { DispatchOnFinalize: dispatchSpy },
      },
      organizerUser,
    );
    expect(optedOut.Status).toBe('Finalized');
    expect(optedOut.HookExecuted).toBe(false);
    expect(dispatchSpy).toHaveBeenCalledTimes(1);
  });

  it('ships the pre-wired Group Time Poll template with default OnFinalize hook and respondent-safe camelCase settings', () => {
    const ws = CreateSyntheticIcfTimePollWorkspace();
    const tpl = CreateGroupTimePollTemplate(ws.Config.Slots, 'Europe/Paris');
    expect(tpl.TemplateKey).toBe('group-time-poll');
    expect(tpl.DefaultTrigger).toBe('OnFinalize');
    expect(tpl.DefaultFinalizeActionName).toBe('Forms: Finalize TimePoll');
    expect(tpl.AllowOrganizerToggle).toBe(true);
    const pollQ = tpl.Questions.find((q) => q.QuestionType === 'TimePoll');
    expect(pollQ?.Settings?.slots.length).toBe(ws.Config.Slots.length);
    expect(pollQ?.Settings?.organizerTimeZone).toBe('Europe/Paris');
    const tally = AggregateTimePollTally(ws.Config, ws.Ballots, { IsOrganizer: true });
    expect(tally.RecommendedWinnerSlotID).toBe('slot-wed-mid');
    expect(StripTimePollFromPartialAutosave({ a: 1 }, new Map())).toEqual({ a: 1 });
  });

  it('marks failed finalize runs Failed (never AlreadyFinalizedIdempotent), allows retry, and fails closed on empty claim (Opus R2 High 8)', async () => {
    const lockStore = new InMemoryFormFinalizeLockStore();
    const failOnce = vi
      .fn()
      .mockRejectedValueOnce(new Error('Calendar API 503'))
      .mockResolvedValueOnce({ CalendarEventID: 'cal-ev-retry', DispatchedInviteCount: 3 });

    await expect(
      FormTimePollEngine.Instance.FinalizeForm(
        {
          FormID: 'form-tp-fail-retry',
          IdempotencyKey: 'fin-retry-1',
          WinningSlotID: 'slot-wed-mid',
          LockStore: lockStore,
          Dispatcher: { DispatchOnFinalize: failOnce },
        },
        organizerUser,
      ),
    ).rejects.toThrow(/Calendar API 503/);

    const afterFailure = await lockStore.FindByFormID('form-tp-fail-retry');
    expect(afterFailure?.Status).toBe('Failed');

    // Retry with the SAME idempotency key must RE-RUN dispatch (not return AlreadyFinalizedIdempotent)
    const retried = await FormTimePollEngine.Instance.FinalizeForm(
      {
        FormID: 'form-tp-fail-retry',
        IdempotencyKey: 'fin-retry-1',
        WinningSlotID: 'slot-wed-mid',
        LockStore: lockStore,
        Dispatcher: { DispatchOnFinalize: failOnce },
      },
      organizerUser,
    );
    expect(retried.Status).toBe('Finalized');
    expect(retried.CalendarEventID).toBe('cal-ev-retry');
    expect(retried.DispatchedInviteCount).toBe(3);
    expect(failOnce).toHaveBeenCalledTimes(2);

    // Fail closed if store returns { Acquired: false, Existing: null }
    await expect(
      FormTimePollEngine.Instance.FinalizeForm(
        {
          FormID: 'form-tp-empty-claim',
          IdempotencyKey: 'fin-empty',
          WinningSlotID: 'slot-wed-mid',
          LockStore: {
            FindByFormID: async () => null,
            TryAcquireLock: async () => ({ Acquired: false, Existing: null }),
            MarkFinalized: async () => undefined,
            MarkFailed: async () => undefined,
          },
          Dispatcher: { DispatchOnFinalize: failOnce },
        },
        organizerUser,
      ),
    ).rejects.toThrow(/Failed to acquire finalization lock/i);
  });
});
