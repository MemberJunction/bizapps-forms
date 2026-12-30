/**
 * L0 pure domain contracts & timezone-safe helpers for Calendar-Aware TimePoll Slot Suggestions.
 *
 * Security & privacy invariants:
 * - Suggested slots carry ONLY time bounds (`StartUtc`, `EndUtc`, `DurationMinutes`, `Label`) when
 *   converted into `TimePollSlot` records for `FormQuestion.Settings`.
 * - Calendar source IDs, account emails, busy event titles, or provider tokens NEVER enter a
 *   `TimePollSlot` or any `MJ_BizApps_Forms` entity.
 */
import type { TimePollSlot } from './time-poll';

/** Preset date range options offered in the TimePoll "Suggest from my calendars" panel. */
export type TimePollDateRangePreset = 'next_3_days' | 'next_week' | 'next_2_weeks' | 'custom';

/** Time-of-day window presets offered in the TimePoll "Suggest from my calendars" panel. */
export type TimePollDayWindowPreset = 'mornings' | 'afternoons' | 'business_hours';

/** Connected calendar source summary displayed as a read-only chip in the organizer helper. */
export interface TimePollCalendarSource {
  SourceID: string;
  DisplayName: string;
  AccountEmail: string;
  ProviderName: string;
  ColorSlot?: 'brand' | 'success' | 'accent' | 'warning' | 'info';
  IsPrimary?: boolean;
}

/** One free candidate slot returned by Unified Inbox Calendars or Unified Scheduling. */
export interface TimePollCalendarSuggestedSlot {
  StartIso: string;
  EndIso: string;
  DurationMinutes: number;
  Label: string;
  /** True when every blocking calendar had complete coverage with zero overlap. */
  AllSourcesFree: boolean;
  /** Optional provider note (displayed transiently in authoring UI, never saved into form settings). */
  SourceNote?: string;
}

/** Query parameters chosen by the organizer when asking for calendar-suggested slots. */
export interface TimePollCalendarSuggestionQuery {
  RangePreset: TimePollDateRangePreset;
  DayWindow: TimePollDayWindowPreset;
  DurationMinutes: number;
  BufferMinutes?: number;
  TimeZone: string;
  /** Required when `RangePreset === 'custom'`, YYYY-MM-DD in organizer's timezone. */
  CustomStartDateIso?: string;
  /** Required when `RangePreset === 'custom'`, YYYY-MM-DD in organizer's timezone. */
  CustomEndDateIso?: string;
  MaxSlots?: number;
  /** Optional clock override (UTC ISO-8601) for deterministic testing. */
  ReferenceNowUtc?: string;
}

/** Discriminated availability status for the "Suggest from my calendars" authoring helper. */
export type TimePollCalendarSuggestionStatus = 'connected' | 'not_connected' | 'unavailable' | 'error';

/** Which MJ server remote operation fulfilled the availability query. */
export type TimePollCalendarProviderSource = 'calendar_suggest_times' | 'unified_availability' | 'none';

/** Normalized response rendered by the TimePoll slot authoring helper. */
export interface TimePollCalendarSuggestionResult {
  Status: TimePollCalendarSuggestionStatus;
  ProviderSource: TimePollCalendarProviderSource;
  Sources: TimePollCalendarSource[];
  Slots: TimePollCalendarSuggestedSlot[];
  IsComplete: boolean;
  UncheckedSources: string[];
  CheckedAtIso: string | null;
  SummaryLabel: string;
  Message?: string;
}

/** Resolved UTC window and local working-hour bounds for a suggestion query. */
export interface ResolvedCalendarSuggestionWindow {
  WindowStartIso: string;
  WindowEndIso: string;
  WorkStartHour: number;
  WorkEndHour: number;
  /** Ordered YYYY-MM-DD civil dates in the organizer's timezone covered by the range (weekdays for presets). */
  CivilDates: string[];
  SummaryLabel: string;
  TimeZone: string;
  DurationMinutes: number;
  BufferMinutes: number;
  MaxSlots: number;
}

const DAY_WINDOW_BOUNDS: Record<TimePollDayWindowPreset, { StartHour: number; EndHour: number; Label: string }> = {
  mornings: { StartHour: 8, EndHour: 12, Label: 'Mornings' },
  afternoons: { StartHour: 12, EndHour: 17, Label: 'Afternoons' },
  business_hours: { StartHour: 9, EndHour: 17, Label: 'Working hours' },
};

const RANGE_LABELS: Record<TimePollDateRangePreset, string> = {
  next_3_days: 'Next 3 business days',
  next_week: 'Next week',
  next_2_weeks: 'Next 2 weeks',
  custom: 'Custom dates',
};

const MAX_CUSTOM_SPAN_DAYS = 31;
const MIN_DURATION_MINUTES = 15;
const MAX_DURATION_MINUTES = 240;
const DEFAULT_MAX_SLOTS = 12;

function resolveValidTimeZone(tz: string | undefined): string {
  const candidate = tz?.trim() || 'UTC';
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: candidate }).format(new Date(0));
    return candidate;
  } catch {
    return 'UTC';
  }
}

interface CivilParts {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
  weekday: number; // 0 = Sun, 1 = Mon, ..., 6 = Sat
}

const WEEKDAY_INDEX: Record<string, number> = {
  Sun: 0,
  Mon: 1,
  Tue: 2,
  Wed: 3,
  Thu: 4,
  Fri: 5,
  Sat: 6,
};

function getCivilPartsInTimeZone(date: Date, timeZone: string): CivilParts {
  const fmt = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    weekday: 'short',
    hourCycle: 'h23',
  });
  const parts = fmt.formatToParts(date);
  const byType = new Map(parts.map((p) => [p.type, p.value]));
  const hourVal = Number(byType.get('hour') ?? '0');
  return {
    year: Number(byType.get('year') ?? '1970'),
    month: Number(byType.get('month') ?? '1'),
    day: Number(byType.get('day') ?? '1'),
    hour: hourVal === 24 ? 0 : hourVal,
    minute: Number(byType.get('minute') ?? '0'),
    second: Number(byType.get('second') ?? '0'),
    weekday: WEEKDAY_INDEX[byType.get('weekday') ?? 'Mon'] ?? 1,
  };
}

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function formatCivilDateIso(year: number, month: number, day: number): string {
  return `${String(year).padStart(4, '0')}-${pad2(month)}-${pad2(day)}`;
}

function parseCivilDateIso(raw: string | undefined): { year: number; month: number; day: number } | null {
  if (!raw) return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(raw.trim());
  if (!m) return null;
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  const probe = new Date(Date.UTC(year, month - 1, day));
  if (
    probe.getUTCFullYear() !== year ||
    probe.getUTCMonth() + 1 !== month ||
    probe.getUTCDate() !== day
  ) {
    return null;
  }
  return { year, month, day };
}

function addCivilDays(year: number, month: number, day: number, deltaDays: number): {
  year: number;
  month: number;
  day: number;
  weekday: number;
} {
  const d = new Date(Date.UTC(year, month - 1, day + deltaDays));
  return {
    year: d.getUTCFullYear(),
    month: d.getUTCMonth() + 1,
    day: d.getUTCDate(),
    weekday: d.getUTCDay(),
  };
}

/**
 * Converts a civil wall-clock timestamp `(year, month, day, hour, minute)` in `timeZone`
 * into an exact UTC `Date` using a two-pass offset convergence (handles DST transitions accurately).
 */
export function ZonedWallTimeToUtcDate(
  year: number,
  month: number,
  day: number,
  hour: number,
  minute: number,
  timeZone: string,
): Date {
  const safeTz = resolveValidTimeZone(timeZone);
  const desiredUtcMs = Date.UTC(year, month - 1, day, hour, minute, 0, 0);
  let guessMs = desiredUtcMs;
  for (let pass = 0; pass < 2; pass++) {
    const actual = getCivilPartsInTimeZone(new Date(guessMs), safeTz);
    const actualAsUtcMs = Date.UTC(
      actual.year,
      actual.month - 1,
      actual.day,
      actual.hour,
      actual.minute,
      actual.second,
      0,
    );
    const diffMs = desiredUtcMs - actualAsUtcMs;
    if (diffMs === 0) break;
    guessMs += diffMs;
  }
  return new Date(guessMs);
}

/**
 * Strict wall-clock to UTC conversion that returns `null` for nonexistent DST spring-forward
 * gap times (for example `2027-03-14 02:30` in `America/New_York`) instead of silently shifting
 * the meeting to a different local hour.
 */
export function ZonedWallTimeToUtcDateStrict(
  year: number,
  month: number,
  day: number,
  hour: number,
  minute: number,
  timeZone: string,
): Date | null {
  const safeTz = resolveValidTimeZone(timeZone);
  const resolved = ZonedWallTimeToUtcDate(year, month, day, hour, minute, safeTz);
  const roundTrip = getCivilPartsInTimeZone(resolved, safeTz);
  if (
    roundTrip.year !== year ||
    roundTrip.month !== month ||
    roundTrip.day !== day ||
    roundTrip.hour !== hour ||
    roundTrip.minute !== minute
  ) {
    return null;
  }
  return resolved;
}

/**
 * Computes the UTC search window, local working hours, civil dates, and summary label
 * (e.g. `"Next week · Mornings · 45 min"`) for a TimePoll calendar suggestion query.
 */
export function ComputeCalendarSuggestionWindow(
  query: TimePollCalendarSuggestionQuery,
): ResolvedCalendarSuggestionWindow {
  const safeTz = resolveValidTimeZone(query.TimeZone);
  const durationMinutes = Math.min(
    MAX_DURATION_MINUTES,
    Math.max(MIN_DURATION_MINUTES, Math.round(Number.isFinite(query.DurationMinutes) ? query.DurationMinutes : 45)),
  );
  const bufferMinutes = Math.max(0, Math.min(60, Math.round(query.BufferMinutes ?? 0)));
  const maxSlots = Math.max(1, Math.min(24, Math.round(query.MaxSlots ?? DEFAULT_MAX_SLOTS)));
  const dayBounds = DAY_WINDOW_BOUNDS[query.DayWindow] ?? DAY_WINDOW_BOUNDS.business_hours;

  const refDate = query.ReferenceNowUtc ? new Date(query.ReferenceNowUtc) : new Date();
  const effectiveRef = Number.isNaN(refDate.getTime()) ? new Date() : refDate;
  const today = getCivilPartsInTimeZone(effectiveRef, safeTz);

  const civilDates: string[] = [];

  if (query.RangePreset === 'custom') {
    const startParsed = parseCivilDateIso(query.CustomStartDateIso);
    const endParsed = parseCivilDateIso(query.CustomEndDateIso);
    if (startParsed && endParsed) {
      const startMs = Date.UTC(startParsed.year, startParsed.month - 1, startParsed.day);
      const endMs = Date.UTC(endParsed.year, endParsed.month - 1, endParsed.day);
      const orderedStart = startMs <= endMs ? startParsed : endParsed;
      const spanDays = Math.min(
        MAX_CUSTOM_SPAN_DAYS,
        Math.max(1, Math.round(Math.abs(endMs - startMs) / 86_400_000) + 1),
      );
      for (let i = 0; i < spanDays; i++) {
        const d = addCivilDays(orderedStart.year, orderedStart.month, orderedStart.day, i);
        civilDates.push(formatCivilDateIso(d.year, d.month, d.day));
      }
    }
  }

  if (civilDates.length === 0) {
    if (query.RangePreset === 'next_3_days') {
      let offset = 1;
      while (civilDates.length < 3 && offset <= 10) {
        const d = addCivilDays(today.year, today.month, today.day, offset);
        if (d.weekday >= 1 && d.weekday <= 5) {
          civilDates.push(formatCivilDateIso(d.year, d.month, d.day));
        }
        offset++;
      }
    } else if (query.RangePreset === 'next_2_weeks') {
      // Starting next Monday, 10 business days (2 work weeks).
      const daysUntilMonday = today.weekday === 0 ? 1 : 8 - today.weekday;
      for (let i = 0; i < 14; i++) {
        const d = addCivilDays(today.year, today.month, today.day, daysUntilMonday + i);
        if (d.weekday >= 1 && d.weekday <= 5) {
          civilDates.push(formatCivilDateIso(d.year, d.month, d.day));
        }
      }
    } else {
      // 'next_week' (or fallback): Monday..Friday of next week in organizer timezone.
      const daysUntilMonday = today.weekday === 0 ? 1 : 8 - today.weekday;
      for (let i = 0; i < 5; i++) {
        const d = addCivilDays(today.year, today.month, today.day, daysUntilMonday + i);
        civilDates.push(formatCivilDateIso(d.year, d.month, d.day));
      }
    }
  }

  const first = parseCivilDateIso(civilDates[0]) ?? { year: today.year, month: today.month, day: today.day };
  const last = parseCivilDateIso(civilDates[civilDates.length - 1]) ?? first;

  const startUtc = ZonedWallTimeToUtcDate(first.year, first.month, first.day, dayBounds.StartHour, 0, safeTz);
  const endUtc = ZonedWallTimeToUtcDate(last.year, last.month, last.day, dayBounds.EndHour, 0, safeTz);

  const rangeLabel =
    query.RangePreset === 'custom' && civilDates.length > 0
      ? `${civilDates[0]} to ${civilDates[civilDates.length - 1]}`
      : RANGE_LABELS[query.RangePreset];

  return {
    WindowStartIso: startUtc.toISOString(),
    WindowEndIso: endUtc.toISOString(),
    WorkStartHour: dayBounds.StartHour,
    WorkEndHour: dayBounds.EndHour,
    CivilDates: civilDates,
    SummaryLabel: `${rangeLabel} · ${dayBounds.Label} · ${durationMinutes} min`,
    TimeZone: safeTz,
    DurationMinutes: durationMinutes,
    BufferMinutes: bufferMinutes,
    MaxSlots: maxSlots,
  };
}

/**
 * Filters candidate slots so their start and end times in `timeZone` fall within the selected
 * time-of-day window (`mornings`, `afternoons`, `business_hours`).
 */
/**
 * Filters candidate slots against BOTH the resolved UTC window, exact requested local civil dates,
 * and the organizer's chosen time-of-day window (preventing adjacent-day spillover from 36h queries).
 */
export function FilterSuggestedSlotsInWindow(
  slots: ReadonlyArray<TimePollCalendarSuggestedSlot>,
  window: Pick<ResolvedCalendarSuggestionWindow, 'WindowStartIso' | 'WindowEndIso' | 'CivilDates' | 'TimeZone'>,
  dayWindow: TimePollDayWindowPreset,
): TimePollCalendarSuggestedSlot[] {
  const safeTz = resolveValidTimeZone(window.TimeZone);
  const winStartMs = Date.parse(window.WindowStartIso);
  const winEndMs = Date.parse(window.WindowEndIso);
  const allowedDates = new Set(window.CivilDates);
  const inRange = slots.filter((slot) => {
    const startMs = Date.parse(slot.StartIso);
    const endMs = Date.parse(slot.EndIso);
    if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || endMs <= startMs) return false;
    if (Number.isFinite(winStartMs) && startMs < winStartMs) return false;
    if (Number.isFinite(winEndMs) && endMs > winEndMs) return false;
    if (allowedDates.size > 0) {
      const local = getCivilPartsInTimeZone(new Date(startMs), safeTz);
      const civilDate = formatCivilDateIso(local.year, local.month, local.day);
      if (!allowedDates.has(civilDate)) return false;
    }
    return true;
  });
  return FilterSuggestedSlotsByDayWindow(inRange, dayWindow, safeTz);
}

export function FilterSuggestedSlotsByDayWindow(
  slots: ReadonlyArray<TimePollCalendarSuggestedSlot>,
  dayWindow: TimePollDayWindowPreset,
  timeZone: string,
): TimePollCalendarSuggestedSlot[] {
  const safeTz = resolveValidTimeZone(timeZone);
  const bounds = DAY_WINDOW_BOUNDS[dayWindow] ?? DAY_WINDOW_BOUNDS.business_hours;
  const minStartMinutes = bounds.StartHour * 60;
  const maxEndMinutes = bounds.EndHour * 60;

  return slots.filter((slot) => {
    const start = new Date(slot.StartIso);
    const end = new Date(slot.EndIso);
    if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || end <= start) {
      return false;
    }
    const startLocal = getCivilPartsInTimeZone(start, safeTz);
    const endLocal = getCivilPartsInTimeZone(end, safeTz);
    if (
      startLocal.year !== endLocal.year ||
      startLocal.month !== endLocal.month ||
      startLocal.day !== endLocal.day
    ) {
      return false;
    }
    const startMins = startLocal.hour * 60 + startLocal.minute;
    const endMins = endLocal.hour * 60 + endLocal.minute;
    return startMins >= minStartMinutes && endMins <= maxEndMinutes;
  });
}

/** Checks whether an existing slot list already covers the exact same UTC interval. */
export function IsTimePollSlotDuplicate(
  existingSlots: ReadonlyArray<TimePollSlot>,
  startUtc: string,
  endUtc: string,
): boolean {
  const targetStart = Date.parse(startUtc);
  const targetEnd = Date.parse(endUtc);
  if (!Number.isFinite(targetStart) || !Number.isFinite(targetEnd)) {
    return false;
  }
  return existingSlots.some(
    (s) => Date.parse(s.StartUtc) === targetStart && Date.parse(s.EndUtc) === targetEnd,
  );
}

/** Formats a clean human-readable slot label in the organizer's timezone (e.g. `Tue, Jun 16 · 9:00 AM EDT`). */
export function FormatOrganizerSlotLabel(startUtc: string, timeZone: string): string {
  const d = new Date(startUtc);
  if (Number.isNaN(d.getTime())) {
    return startUtc;
  }
  const safeTz = resolveValidTimeZone(timeZone);
  try {
    const day = new Intl.DateTimeFormat('en-US', {
      weekday: 'short',
      month: 'short',
      day: 'numeric',
      timeZone: safeTz,
    }).format(d);
    const time = new Intl.DateTimeFormat('en-US', {
      hour: 'numeric',
      minute: '2-digit',
      timeZoneName: 'short',
      timeZone: safeTz,
    }).format(d);
    return `${day} · ${time}`;
  } catch {
    return d.toISOString();
  }
}

function buildUniqueSlotId(startIso: string, existingIds: ReadonlySet<string>): string {
  const d = new Date(startIso);
  const base = Number.isNaN(d.getTime())
    ? 'slot-candidate'
    : `slot-${d.toISOString().replace(/[-:]/g, '').slice(0, 13).toLowerCase()}`;
  if (!existingIds.has(base)) {
    return base;
  }
  let suffix = 2;
  while (existingIds.has(`${base}-${suffix}`)) {
    suffix++;
  }
  return `${base}-${suffix}`;
}

/**
 * Converts a calendar-suggested free slot into a clean, privacy-safe `TimePollSlot`.
 * Strictly contains ONLY `{ SlotID, StartUtc, EndUtc, DurationMinutes, Label }` — never any
 * calendar source ID, account email, or private event metadata.
 */
export function ConvertSuggestedSlotToTimePollSlot(
  suggested: TimePollCalendarSuggestedSlot,
  existingSlots: ReadonlyArray<TimePollSlot>,
  timeZone: string,
): TimePollSlot {
  const startDate = new Date(suggested.StartIso);
  const endDate = new Date(suggested.EndIso);
  const startUtc = Number.isNaN(startDate.getTime()) ? suggested.StartIso : startDate.toISOString();
  const endUtc = Number.isNaN(endDate.getTime()) ? suggested.EndIso : endDate.toISOString();
  const computedDur =
    Number.isFinite(suggested.DurationMinutes) && suggested.DurationMinutes > 0
      ? Math.round(suggested.DurationMinutes)
      : Math.max(15, Math.round((endDate.getTime() - startDate.getTime()) / 60_000));
  const existingIds = new Set(existingSlots.map((s) => s.SlotID));

  return {
    SlotID: buildUniqueSlotId(startUtc, existingIds),
    StartUtc: startUtc,
    EndUtc: endUtc,
    DurationMinutes: computedDur,
    Label: FormatOrganizerSlotLabel(startUtc, timeZone),
  };
}

/** Merges new slots into an existing TimePoll slot list, deduplicating by UTC range and sorting chronologically. */
export function MergeTimePollSlots(
  existingSlots: ReadonlyArray<TimePollSlot>,
  incomingSlots: ReadonlyArray<TimePollSlot>,
): TimePollSlot[] {
  const merged: TimePollSlot[] = [...existingSlots];
  const usedIds = new Set(merged.map((s) => s.SlotID));

  for (const candidate of incomingSlots) {
    if (IsTimePollSlotDuplicate(merged, candidate.StartUtc, candidate.EndUtc)) {
      continue;
    }
    const slotId = usedIds.has(candidate.SlotID)
      ? buildUniqueSlotId(candidate.StartUtc, usedIds)
      : candidate.SlotID;
    usedIds.add(slotId);
    merged.push({
      SlotID: slotId,
      StartUtc: candidate.StartUtc,
      EndUtc: candidate.EndUtc,
      DurationMinutes: candidate.DurationMinutes,
      Label: candidate.Label ?? null,
    });
  }

  return merged.sort((a, b) => Date.parse(a.StartUtc) - Date.parse(b.StartUtc));
}

/**
 * Creates a clean manual `TimePollSlot` from an organizer's civil date (`YYYY-MM-DD`),
 * start time (`HH:mm`), duration in minutes, and IANA timezone. Returns `null` if invalid.
 */
export function CreateManualTimePollSlot(
  dateIso: string,
  startTimeHHmm: string,
  durationMinutes: number,
  timeZone: string,
  existingSlots: ReadonlyArray<TimePollSlot>,
  customLabel?: string,
): TimePollSlot | null {
  const parsedDate = parseCivilDateIso(dateIso);
  const timeMatch = /^(\d{2}):(\d{2})$/.exec(startTimeHHmm.trim());
  if (!parsedDate || !timeMatch) return null;
  const hour = Number(timeMatch[1]);
  const minute = Number(timeMatch[2]);
  if (hour < 0 || hour > 23 || minute < 0 || minute > 59) return null;
  const dur = Math.min(MAX_DURATION_MINUTES, Math.max(MIN_DURATION_MINUTES, Math.round(durationMinutes || 45)));

  const startDate = ZonedWallTimeToUtcDateStrict(parsedDate.year, parsedDate.month, parsedDate.day, hour, minute, timeZone);
  if (!startDate) return null;
  const endDate = new Date(startDate.getTime() + dur * 60_000);
  const startUtc = startDate.toISOString();
  const endUtc = endDate.toISOString();
  const existingIds = new Set(existingSlots.map((s) => s.SlotID));

  return {
    SlotID: buildUniqueSlotId(startUtc, existingIds),
    StartUtc: startUtc,
    EndUtc: endUtc,
    DurationMinutes: dur,
    Label: customLabel?.trim() || FormatOrganizerSlotLabel(startUtc, timeZone),
  };
}
