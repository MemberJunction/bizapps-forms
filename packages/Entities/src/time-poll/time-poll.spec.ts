import { describe, expect, it } from 'vitest';
import {
  BuildTimePollGridModel,
  ComputePrivateCalendarConflicts,
  ContainsForbiddenTimePollOverlayKey,
  CreateSyntheticIcfTimePollWorkspace,
  FormatTimePollSlotParts,
  type TimePollSlotConflict,
} from './time-poll';
import {
  ComputeCalendarSuggestionWindow,
  ConvertSuggestedSlotToTimePollSlot,
  CreateManualTimePollSlot,
  FilterSuggestedSlotsByDayWindow,
  IsTimePollSlotDuplicate,
  MergeTimePollSlots,
  ZonedWallTimeToUtcDate,
} from './calendar-suggestions';

describe('TimePoll Doodle Grid Model (L0)', () => {
  it('builds participant rows, initials, column tallies, best-slot highlight, and private conflict flags', () => {
    const ws = CreateSyntheticIcfTimePollWorkspace();
    const conflicts = ComputePrivateCalendarConflicts(ws.Config.Slots, ws.PrivateCalendarEvents);
    const conflictMap = new Map<string, TimePollSlotConflict>(conflicts.map((c) => [c.SlotID, c]));

    const grid = BuildTimePollGridModel(ws.Config, ws.Ballots, {
      IsOrganizer: true,
      VoterTimeZone: ws.VoterTimeZone,
      ConflictsBySlot: conflictMap,
    });

    expect(grid.HiddenByPrivacyPolicy).toBe(false);
    expect(grid.TotalParticipants).toBe(4);
    expect(grid.RecommendedWinnerSlotID).toBe('slot-wed-mid');
    expect(grid.Columns).toHaveLength(3);
    expect(grid.ParticipantRows).toHaveLength(4);

    // Check column headers + best slot + private conflict
    const tue = grid.Columns.find((c) => c.SlotID === 'slot-tue-am');
    const wed = grid.Columns.find((c) => c.SlotID === 'slot-wed-mid');
    expect(tue?.DayHeader).toBe('Tue, Jun 16');
    expect(tue?.TimeHeader).toContain('9:00');
    expect(tue?.HasPrivateConflict).toBe(true);
    expect(tue?.ConflictingTitles[0]).toContain('Cold-Chain Vendor Contract Review');
    expect(tue?.IsBestSlot).toBe(false);

    expect(wed?.YesCount).toBe(4);
    expect(wed?.IfNeededCount).toBe(0);
    expect(wed?.NoCount).toBe(0);
    expect(wed?.IsBestSlot).toBe(true);
    expect(wed?.HasPrivateConflict).toBe(false);

    // Check participant rows & initials
    const henrik = grid.ParticipantRows.find((r) => r.RowKey === 'p-henrik');
    expect(henrik?.Initials).toBe('HL');
    expect(henrik?.CellsBySlot).toEqual({
      'slot-tue-am': 'IfNeeded',
      'slot-wed-mid': 'Yes',
      'slot-thu-am': 'Yes',
    });
  });

  it('strictly redacts participant rows, counts, and best-slot highlight when HideOtherVotes=true for non-organizers', () => {
    const ws = CreateSyntheticIcfTimePollWorkspace();
    const hiddenConfig = { ...ws.Config, HideOtherVotes: true };

    const grid = BuildTimePollGridModel(hiddenConfig, ws.Ballots, {
      IsOrganizer: false,
      VoterTimeZone: 'America/New_York',
    });

    expect(grid.HiddenByPrivacyPolicy).toBe(true);
    expect(grid.TotalParticipants).toBeNull();
    expect(grid.RecommendedWinnerSlotID).toBeNull();
    expect(grid.ParticipantRows).toEqual([]);
    for (const col of grid.Columns) {
      expect(col.YesCount).toBeNull();
      expect(col.IfNeededCount).toBeNull();
      expect(col.NoCount).toBeNull();
      expect(col.WeightedScore).toBeNull();
      expect(col.IsBestSlot).toBe(false);
    }
  });

  it('still shows full matrix to organizers even when HideOtherVotes=true', () => {
    const ws = CreateSyntheticIcfTimePollWorkspace();
    const hiddenConfig = { ...ws.Config, HideOtherVotes: true };

    const grid = BuildTimePollGridModel(hiddenConfig, ws.Ballots, {
      IsOrganizer: true,
      VoterTimeZone: 'America/New_York',
      FinalizedSlotID: 'slot-wed-mid',
    });

    expect(grid.HiddenByPrivacyPolicy).toBe(false);
    expect(grid.ParticipantRows).toHaveLength(4);
    expect(grid.Columns.find((c) => c.SlotID === 'slot-wed-mid')?.IsFinalized).toBe(true);
  });

  it('formats slot parts cleanly when Label is absent', () => {
    const parts = FormatTimePollSlotParts(
      {
        StartUtc: '2026-06-16T14:00:00Z',
        EndUtc: '2026-06-16T14:45:00Z',
        DurationMinutes: 45,
        Label: null,
      },
      'America/New_York',
    );
    expect(parts.DayHeader).toContain('Jun 16');
    expect(parts.TimeHeader).toContain('10:00');
  });
});

describe('TimePoll Calendar Suggestions (L0)', () => {
  it('computes next_week · mornings · 45 min across Mon..Fri in organizer timezone', () => {
    // Reference: Wed, Jun 10, 2026 15:00 UTC -> next week is Mon Jun 15 .. Fri Jun 19
    const win = ComputeCalendarSuggestionWindow({
      RangePreset: 'next_week',
      DayWindow: 'mornings',
      DurationMinutes: 45,
      TimeZone: 'America/New_York',
      ReferenceNowUtc: '2026-06-10T15:00:00Z',
    });

    expect(win.CivilDates).toEqual([
      '2026-06-15',
      '2026-06-16',
      '2026-06-17',
      '2026-06-18',
      '2026-06-19',
    ]);
    expect(win.WorkStartHour).toBe(8);
    expect(win.WorkEndHour).toBe(12);
    expect(win.SummaryLabel).toBe('Next week · Mornings · 45 min');
    // 08:00 EDT = 12:00 UTC on Jun 15; 12:00 EDT = 16:00 UTC on Jun 19
    expect(win.WindowStartIso).toBe('2026-06-15T12:00:00.000Z');
    expect(win.WindowEndIso).toBe('2026-06-19T16:00:00.000Z');
  });

  it('skips weekends cleanly for next_3_days starting on Friday', () => {
    // Fri, Jun 12, 2026 -> next 3 business days are Mon Jun 15, Tue Jun 16, Wed Jun 17
    const win = ComputeCalendarSuggestionWindow({
      RangePreset: 'next_3_days',
      DayWindow: 'afternoons',
      DurationMinutes: 30,
      TimeZone: 'America/Chicago',
      ReferenceNowUtc: '2026-06-12T16:00:00Z',
    });

    expect(win.CivilDates).toEqual(['2026-06-15', '2026-06-16', '2026-06-17']);
    expect(win.WorkStartHour).toBe(12);
    expect(win.WorkEndHour).toBe(17);
    expect(win.SummaryLabel).toBe('Next 3 business days · Afternoons · 30 min');
  });

  it('handles custom date range and filters slots by organizer day window', () => {
    const win = ComputeCalendarSuggestionWindow({
      RangePreset: 'custom',
      DayWindow: 'mornings',
      DurationMinutes: 45,
      TimeZone: 'America/New_York',
      CustomStartDateIso: '2026-06-22',
      CustomEndDateIso: '2026-06-24',
    });
    expect(win.CivilDates).toEqual(['2026-06-22', '2026-06-23', '2026-06-24']);

    const filtered = FilterSuggestedSlotsByDayWindow(
      [
        // 09:00-09:45 EDT -> inside mornings (08:00-12:00)
        { StartIso: '2026-06-22T13:00:00Z', EndIso: '2026-06-22T13:45:00Z', DurationMinutes: 45, Label: 'AM', AllSourcesFree: true },
        // 14:00-14:45 EDT -> outside mornings
        { StartIso: '2026-06-22T18:00:00Z', EndIso: '2026-06-22T18:45:00Z', DurationMinutes: 45, Label: 'PM', AllSourcesFree: true },
      ],
      'mornings',
      'America/New_York',
    );
    expect(filtered).toHaveLength(1);
    expect(filtered[0].Label).toBe('AM');
  });

  it('converts suggested slots into privacy-safe TimePollSlots and deduplicates chronologically', () => {
    const existing = [
      {
        SlotID: 'slot-existing',
        StartUtc: '2026-06-17T15:00:00.000Z',
        EndUtc: '2026-06-17T15:45:00.000Z',
        DurationMinutes: 45,
        Label: 'Wed, Jun 17 · 11:00 AM EDT',
      },
    ];

    const slot = ConvertSuggestedSlotToTimePollSlot(
      {
        StartIso: '2026-06-16T13:00:00Z',
        EndIso: '2026-06-16T13:45:00Z',
        DurationMinutes: 45,
        Label: 'Tue, Jun 16 · 9:00 AM EDT',
        AllSourcesFree: true,
        SourceNote: 'Outlook + Google free',
      },
      existing,
      'America/New_York',
    );

    expect(ContainsForbiddenTimePollOverlayKey(slot)).toBeNull();
    expect(Object.keys(slot).sort()).toEqual(['DurationMinutes', 'EndUtc', 'Label', 'SlotID', 'StartUtc']);

    const merged = MergeTimePollSlots(existing, [
      slot,
      // Duplicate of existing with equivalent UTC formatting
      {
        SlotID: 'dup-id',
        StartUtc: '2026-06-17T15:00:00Z',
        EndUtc: '2026-06-17T15:45:00Z',
        DurationMinutes: 45,
        Label: 'Duplicate',
      },
    ]);
    expect(merged).toHaveLength(2);
    expect(merged[0].StartUtc).toBe('2026-06-16T13:00:00.000Z');
    expect(merged[1].StartUtc).toBe('2026-06-17T15:00:00.000Z');
    expect(IsTimePollSlotDuplicate(merged, '2026-06-16T13:00:00Z', '2026-06-16T13:45:00Z')).toBe(true);
  });

  it('creates manual slots accurately in organizer IANA timezone', () => {
    const manual = CreateManualTimePollSlot('2026-06-18', '10:30', 45, 'America/New_York', []);
    expect(manual).not.toBeNull();
    expect(manual?.StartUtc).toBe('2026-06-18T14:30:00.000Z');
    expect(manual?.EndUtc).toBe('2026-06-18T15:15:00.000Z');
    expect(ZonedWallTimeToUtcDate(2026, 6, 18, 10, 30, 'America/New_York').toISOString()).toBe('2026-06-18T14:30:00.000Z');
  });
});
