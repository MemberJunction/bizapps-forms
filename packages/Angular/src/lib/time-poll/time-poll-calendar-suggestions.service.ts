/**
 * Calendar-Aware TimePoll Slot Suggestion Service.
 *
 * Queries MemberJunction's Unified Inbox User Calendars (`Calendar.ListSources`,
 * `Calendar.SuggestTimes`) with graceful fallback to Unified Scheduling
 * (`Inbox.GetUnifiedAvailability`) using thin `BaseRemotableOperation` client proxies.
 *
 * Design & privacy guarantees:
 * - Zero hard package dependency on `@memberjunction/inbox-server` or `@memberjunction/inbox-core`.
 * - Gracefully handles hosts where Unified Inbox / Calendar operations are not installed
 *   (`Status: 'unavailable'`) or where the organizer has not connected any calendar accounts yet
 *   (`Status: 'not_connected'`), never throwing uncaught errors.
 * - Strictly returns candidate open slots; never persists calendar source metadata or busy events.
 */
import { Inject, Injectable, InjectionToken, Optional } from '@angular/core';
import { BaseRemotableOperation, type RemoteOpResult } from '@memberjunction/core';
import {
  ComputeCalendarSuggestionWindow,
  FilterSuggestedSlotsInWindow,
  FormatOrganizerSlotLabel,
  type TimePollCalendarSource,
  type TimePollCalendarSuggestedSlot,
  type TimePollCalendarSuggestionQuery,
  type TimePollCalendarSuggestionResult,
} from '@mj-biz-apps/forms-entities';

interface WireCalendarSourceSummary {
  SourceID: string;
  AccountID?: string;
  CalendarID?: string;
  DisplayName: string;
  AccountEmail?: string;
  ProviderName?: string;
  ProviderDriver?: string;
  ColorSlot?: 'brand' | 'success' | 'accent' | 'warning' | 'info';
  IsPrimary?: boolean;
}

interface WireCalendarListSourcesOutput {
  Success: boolean;
  Sources?: WireCalendarSourceSummary[];
  ErrorMessage?: string;
}

interface WireCalendarSuggestTimesInput {
  TimeZone?: string;
  WindowStartIso: string;
  WindowEndIso: string;
  SourceIDs?: string[];
  DurationMinutes?: number;
  BufferMinutes?: number;
  WorkStartHour?: number;
  WorkEndHour?: number;
  MaxSlots?: number;
}

interface WireCalendarSuggestedTimeSlot {
  StartIso: string;
  EndIso: string;
  DurationMinutes: number;
  Label?: string;
  AllSourcesFree?: boolean;
}

interface WireCalendarSuggestTimesOutput {
  Success: boolean;
  Slots?: WireCalendarSuggestedTimeSlot[];
  IsComplete?: boolean;
  UncheckedSources?: string[];
  CheckedAtIso?: string;
  ErrorMessage?: string;
}

interface WireUnifiedAvailabilityInput {
  DateIso: string;
  TimeZone?: string;
  Perspective?: 'Owner' | 'Colleague';
  DurationMinutes?: number;
}

interface WireUnifiedAvailabilityAccount {
  ID: string;
  ProviderKey?: string;
  AccountIdentifier?: string;
  DisplayName?: string;
  IncludeInFreeBusy?: boolean;
  IsDefaultWriteTarget?: boolean;
}

interface WireUnifiedRecommendedSlot {
  StartIso: string;
  EndIso: string;
  DurationMinutes: number;
  Score?: number;
  Label?: string;
  Note?: string;
}

interface WireUnifiedAvailabilityOutput {
  Success: boolean;
  Accounts?: WireUnifiedAvailabilityAccount[];
  RecommendedSlots?: WireUnifiedRecommendedSlot[];
  ErrorMessage?: string;
}

/** Thin client proxy for MJ's `Calendar.ListSources` remote operation. */
export class CalendarListSourcesClientOperation extends BaseRemotableOperation<
  { Refresh?: boolean },
  WireCalendarListSourcesOutput
> {
  public readonly OperationKey = 'Calendar.ListSources';
  public readonly ExecutionMode = 'Sync' as const;
  public readonly RequiresSystemUser = false;
}

/** Thin client proxy for MJ's `Calendar.SuggestTimes` remote operation. */
export class CalendarSuggestTimesClientOperation extends BaseRemotableOperation<
  WireCalendarSuggestTimesInput,
  WireCalendarSuggestTimesOutput
> {
  public readonly OperationKey = 'Calendar.SuggestTimes';
  public readonly ExecutionMode = 'Sync' as const;
  public readonly RequiresSystemUser = false;
}

/** Thin client proxy for MJ's `Inbox.GetUnifiedAvailability` remote operation. */
export class InboxGetUnifiedAvailabilityClientOperation extends BaseRemotableOperation<
  WireUnifiedAvailabilityInput,
  WireUnifiedAvailabilityOutput
> {
  public readonly OperationKey = 'Inbox.GetUnifiedAvailability';
  public readonly ExecutionMode = 'Sync' as const;
  public readonly RequiresSystemUser = false;
}

/** Pluggable executor signature for invoking MJ remote operations (overridable in unit tests). */
export type CalendarRemoteOpExecutor = <TInput, TOutput>(
  operation: BaseRemotableOperation<TInput, TOutput>,
  input: TInput,
) => Promise<RemoteOpResult<TOutput>>;

const MAX_UNIFIED_AVAILABILITY_DAYS = 10;
const UNIFIED_AVAILABILITY_BATCH_SIZE = 5;

const defaultExecutor: CalendarRemoteOpExecutor = (operation, input) => operation.Execute(input);

/** Optional DI token to supply a custom remote-operation executor for calendar suggestions. */
export const TIME_POLL_CALENDAR_OP_EXECUTOR = new InjectionToken<CalendarRemoteOpExecutor>(
  'TIME_POLL_CALENDAR_OP_EXECUTOR',
);

function isOperationUnavailableResult(result: RemoteOpResult<unknown> | null, errMessage?: string): boolean {
  const code = (result?.ResultCode ?? '').toUpperCase();
  if (
    code === 'OPERATION_NOT_FOUND' ||
    code === 'NOT_FOUND' ||
    code === 'UNKNOWN_OPERATION' ||
    code === 'UNSUPPORTED'
  ) {
    return true;
  }
  const msg = `${result?.ErrorMessage ?? ''} ${errMessage ?? ''}`.toLowerCase();
  return (
    msg.includes('not registered') ||
    msg.includes('unknown operation') ||
    msg.includes('operation not found') ||
    msg.includes('no remote operation') ||
    msg.includes('not implemented') ||
    msg.includes('cannot execute remote operation') ||
    msg.includes('routeoperation')
  );
}

function mapWireSources(sources: ReadonlyArray<WireCalendarSourceSummary>): TimePollCalendarSource[] {
  return sources.map((s) => ({
    SourceID: s.SourceID,
    DisplayName: s.DisplayName || s.AccountEmail || 'Calendar',
    AccountEmail: s.AccountEmail ?? '',
    ProviderName: s.ProviderName || s.ProviderDriver || 'Calendar',
    ColorSlot: s.ColorSlot,
    IsPrimary: s.IsPrimary,
  }));
}

function mapUnifiedAccounts(accounts: ReadonlyArray<WireUnifiedAvailabilityAccount>): TimePollCalendarSource[] {
  return accounts
    .filter((a) => a.IncludeInFreeBusy !== false)
    .map((a) => ({
      SourceID: a.ID,
      DisplayName: a.DisplayName || a.AccountIdentifier || 'Connected Calendar',
      AccountEmail: a.AccountIdentifier ?? '',
      ProviderName: a.ProviderKey || 'Calendar',
      IsPrimary: a.IsDefaultWriteTarget,
    }));
}

@Injectable({ providedIn: 'root' })
export class TimePollCalendarSuggestionService {
  private readonly executeOp: CalendarRemoteOpExecutor;

  constructor(
    @Optional() @Inject(TIME_POLL_CALENDAR_OP_EXECUTOR) executor?: CalendarRemoteOpExecutor | null,
  ) {
    this.executeOp = executor ?? defaultExecutor;
  }

  /** Creates an isolated service instance with a custom remote-operation executor (for tests). */
  public static WithExecutor(executor: CalendarRemoteOpExecutor): TimePollCalendarSuggestionService {
    return new TimePollCalendarSuggestionService(executor);
  }

  /**
   * Queries unified multi-account free/busy availability for the organizer's chosen window.
   *
   * 1. Prefers `Calendar.ListSources` + `Calendar.SuggestTimes` (MJ Unified Inbox User Calendars).
   * 2. Falls back cleanly to `Inbox.GetUnifiedAvailability` (MJ Unified Scheduling).
   * 3. Returns explicit `'not_connected'` or `'unavailable'` status without throwing.
   */
  public async SuggestSlots(
    query: TimePollCalendarSuggestionQuery,
  ): Promise<TimePollCalendarSuggestionResult> {
    const resolved = ComputeCalendarSuggestionWindow(query);

    // Step 1: Try Unified Inbox User Calendars (`Calendar.ListSources` + `Calendar.SuggestTimes`).
    const sourcesCall = await this.safeExecute(new CalendarListSourcesClientOperation(), {});
    if (sourcesCall.ok && sourcesCall.output.Success) {
      const sources = mapWireSources(sourcesCall.output.Sources ?? []);
      if (sources.length > 0) {
        const suggestCall = await this.safeExecute(new CalendarSuggestTimesClientOperation(), {
          TimeZone: resolved.TimeZone,
          WindowStartIso: resolved.WindowStartIso,
          WindowEndIso: resolved.WindowEndIso,
          DurationMinutes: resolved.DurationMinutes,
          BufferMinutes: resolved.BufferMinutes,
          WorkStartHour: resolved.WorkStartHour,
          WorkEndHour: resolved.WorkEndHour,
          MaxSlots: resolved.MaxSlots,
        });
        if (suggestCall.ok && suggestCall.output.Success) {
          const rawSlots: TimePollCalendarSuggestedSlot[] = (suggestCall.output.Slots ?? []).map((s) => ({
            StartIso: s.StartIso,
            EndIso: s.EndIso,
            DurationMinutes: s.DurationMinutes || resolved.DurationMinutes,
            Label: FormatOrganizerSlotLabel(s.StartIso, resolved.TimeZone),
            AllSourcesFree: s.AllSourcesFree !== false,
            SourceNote: s.Label?.trim() || undefined,
          }));
          const bounded = FilterSuggestedSlotsInWindow(rawSlots, resolved, query.DayWindow);
          return {
            Status: 'connected',
            ProviderSource: 'calendar_suggest_times',
            Sources: sources,
            Slots: bounded.slice(0, resolved.MaxSlots),
            IsComplete: suggestCall.output.IsComplete !== false,
            UncheckedSources: suggestCall.output.UncheckedSources ?? [],
            CheckedAtIso: suggestCall.output.CheckedAtIso ?? new Date().toISOString(),
            SummaryLabel: resolved.SummaryLabel,
          };
        }
        // M1: Fallback to Unified Scheduling availability if Calendar.SuggestTimes is unavailable or failed.
        const unifiedAfterSuggestFail = await this.tryUnifiedAvailability(query, resolved);
        if (unifiedAfterSuggestFail.Status === 'connected') {
          return unifiedAfterSuggestFail;
        }
        return {
          Status: 'error',
          ProviderSource: 'calendar_suggest_times',
          Sources: sources,
          Slots: [],
          IsComplete: false,
          UncheckedSources: [],
          CheckedAtIso: new Date().toISOString(),
          SummaryLabel: resolved.SummaryLabel,
          Message:
            suggestCall.ok
              ? suggestCall.output.ErrorMessage || 'Could not load open calendar slots right now.'
              : suggestCall.error,
        };
      }
      // 0 calendar sources in Calendar.ListSources -> check Unified Scheduling accounts before reporting not_connected.
      const unifiedFallback = await this.tryUnifiedAvailability(query, resolved);
      if (unifiedFallback.Status === 'connected') {
        return unifiedFallback;
      }
      return {
        Status: 'not_connected',
        ProviderSource: 'calendar_suggest_times',
        Sources: [],
        Slots: [],
        IsComplete: true,
        UncheckedSources: [],
        CheckedAtIso: new Date().toISOString(),
        SummaryLabel: resolved.SummaryLabel,
        Message: 'Connect Outlook or Google Calendar in Unified Inbox to auto-suggest open slots across your calendars.',
      };
    }

    // Step 2: Calendar.ListSources unavailable or failed -> try Inbox.GetUnifiedAvailability.
    const unified = await this.tryUnifiedAvailability(query, resolved);
    if (unified.Status !== 'unavailable') {
      return unified;
    }

    if (!sourcesCall.ok && !sourcesCall.unavailable) {
      return {
        Status: 'error',
        ProviderSource: 'none',
        Sources: [],
        Slots: [],
        IsComplete: false,
        UncheckedSources: [],
        CheckedAtIso: null,
        SummaryLabel: resolved.SummaryLabel,
        Message: sourcesCall.error,
      };
    }

    return {
      Status: 'unavailable',
      ProviderSource: 'none',
      Sources: [],
      Slots: [],
      IsComplete: false,
      UncheckedSources: [],
      CheckedAtIso: null,
      SummaryLabel: resolved.SummaryLabel,
      Message: 'Calendar suggestions appear automatically when Unified Inbox Calendars or Scheduling is enabled on this MJ server.',
    };
  }

  private async tryUnifiedAvailability(
    query: TimePollCalendarSuggestionQuery,
    resolved: ReturnType<typeof ComputeCalendarSuggestionWindow>,
  ): Promise<TimePollCalendarSuggestionResult> {
    const datesToCheck = resolved.CivilDates.slice(0, MAX_UNIFIED_AVAILABILITY_DAYS);
    if (datesToCheck.length === 0) {
      return {
        Status: 'unavailable',
        ProviderSource: 'none',
        Sources: [],
        Slots: [],
        IsComplete: false,
        UncheckedSources: [],
        CheckedAtIso: null,
        SummaryLabel: resolved.SummaryLabel,
      };
    }

    const firstDay = await this.safeExecute(new InboxGetUnifiedAvailabilityClientOperation(), {
      DateIso: datesToCheck[0],
      TimeZone: resolved.TimeZone,
      Perspective: 'Owner',
      DurationMinutes: resolved.DurationMinutes,
    });
    if (!firstDay.ok) {
      return {
        Status: firstDay.unavailable ? 'unavailable' : 'error',
        ProviderSource: firstDay.unavailable ? 'none' : 'unified_availability',
        Sources: [],
        Slots: [],
        IsComplete: false,
        UncheckedSources: [],
        CheckedAtIso: null,
        SummaryLabel: resolved.SummaryLabel,
        Message: firstDay.unavailable ? undefined : firstDay.error,
      };
    }
    if (!firstDay.output.Success) {
      return {
        Status: 'error',
        ProviderSource: 'unified_availability',
        Sources: [],
        Slots: [],
        IsComplete: false,
        UncheckedSources: [],
        CheckedAtIso: null,
        SummaryLabel: resolved.SummaryLabel,
        Message: firstDay.output.ErrorMessage || 'Unified availability query returned an error.',
      };
    }

    const sources = mapUnifiedAccounts(firstDay.output.Accounts ?? []);
    if (sources.length === 0) {
      return {
        Status: 'not_connected',
        ProviderSource: 'unified_availability',
        Sources: [],
        Slots: [],
        IsComplete: true,
        UncheckedSources: [],
        CheckedAtIso: new Date().toISOString(),
        SummaryLabel: resolved.SummaryLabel,
        Message: 'Connect a calendar in Unified Inbox or Scheduling to auto-suggest open time slots.',
      };
    }

    const remainingDays = datesToCheck.slice(1);
    const allOutputs: WireUnifiedAvailabilityOutput[] = [firstDay.output];
    const uncheckedSources: string[] = [];
    let isComplete = resolved.CivilDates.length <= MAX_UNIFIED_AVAILABILITY_DAYS;
    if (!isComplete) {
      uncheckedSources.push(
        `${resolved.CivilDates.length - MAX_UNIFIED_AVAILABILITY_DAYS} additional day(s) beyond ${MAX_UNIFIED_AVAILABILITY_DAYS}-day batch cap`,
      );
    }

    for (let i = 0; i < remainingDays.length; i += UNIFIED_AVAILABILITY_BATCH_SIZE) {
      const batch = remainingDays.slice(i, i + UNIFIED_AVAILABILITY_BATCH_SIZE);
      const batchCalls = await Promise.all(
        batch.map(async (dateIso) => ({
          dateIso,
          res: await this.safeExecute(new InboxGetUnifiedAvailabilityClientOperation(), {
            DateIso: dateIso,
            TimeZone: resolved.TimeZone,
            Perspective: 'Owner',
            DurationMinutes: resolved.DurationMinutes,
          }),
        })),
      );
      for (const item of batchCalls) {
        if (item.res.ok && item.res.output.Success) {
          allOutputs.push(item.res.output);
        } else {
          isComplete = false;
          uncheckedSources.push(item.dateIso);
        }
      }
    }

    const seenKeys = new Set<string>();
    const combined: TimePollCalendarSuggestedSlot[] = [];
    for (const out of allOutputs) {
      for (const s of out.RecommendedSlots ?? []) {
        const key = `${Date.parse(s.StartIso)}:${Date.parse(s.EndIso)}`;
        if (seenKeys.has(key)) continue;
        seenKeys.add(key);
        combined.push({
          StartIso: s.StartIso,
          EndIso: s.EndIso,
          DurationMinutes: s.DurationMinutes || resolved.DurationMinutes,
          // H3: Always derive visible slot label from actual StartIso timestamp; keep ranking text in SourceNote.
          Label: FormatOrganizerSlotLabel(s.StartIso, resolved.TimeZone),
          AllSourcesFree: isComplete,
          SourceNote: [s.Label?.trim(), s.Note?.trim()].filter(Boolean).join(' · ') || undefined,
        });
      }
    }

    const filtered = FilterSuggestedSlotsInWindow(combined, resolved, query.DayWindow)
      .sort((a, b) => Date.parse(a.StartIso) - Date.parse(b.StartIso))
      .slice(0, resolved.MaxSlots);

    return {
      Status: 'connected',
      ProviderSource: 'unified_availability',
      Sources: sources,
      Slots: filtered,
      IsComplete: isComplete,
      UncheckedSources: uncheckedSources,
      CheckedAtIso: new Date().toISOString(),
      SummaryLabel: resolved.SummaryLabel,
    };
  }

  private async safeExecute<TInput, TOutput>(
    operation: BaseRemotableOperation<TInput, TOutput>,
    input: TInput,
  ): Promise<
    | { ok: true; output: TOutput }
    | { ok: false; unavailable: boolean; error: string }
  > {
    try {
      const result = await this.executeOp(operation, input);
      if (result.Success && result.Output !== undefined && result.Output !== null) {
        return { ok: true, output: result.Output };
      }
      const unavailable = isOperationUnavailableResult(result);
      return {
        ok: false,
        unavailable,
        error: result.ErrorMessage?.trim() || `${operation.OperationKey} failed.`,
      };
    } catch (err) {
      const detail = err instanceof Error ? err.message : String(err);
      return {
        ok: false,
        unavailable: isOperationUnavailableResult(null, detail),
        error: detail,
      };
    }
  }
}
