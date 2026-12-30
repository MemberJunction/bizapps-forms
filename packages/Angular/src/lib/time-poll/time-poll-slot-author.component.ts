/**
 * L1/L2 standalone Angular component for authoring `TimePoll` ("Find a Time") candidate slots
 * with Calendar-Aware Time Suggestions ("Suggest from my calendars").
 *
 * Mounted inside the Form Builder's `QuestionEditorComponent` whenever the selected question
 * has `QuestionType === 'TimePoll'`.
 *
 * Privacy & layering invariants:
 * - Zero `@angular/router` or `@memberjunction/ng-shared` imports.
 * - Calendar suggestions ONLY write `{ SlotID, StartUtc, EndUtc, DurationMinutes, Label }` into
 *   `SlotsChange` — zero calendar source IDs, account emails, or private event titles ever persist.
 * - Gracefully degrades when Unified Inbox Calendars / Scheduling is not connected or not installed.
 * - Uses 100% semantic `--mj-*` design tokens.
 */
import {
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  EventEmitter,
  Input,
  OnChanges,
  OnInit,
  Output,
  SimpleChanges,
  inject,
} from '@angular/core';
import {
  ComputeCalendarSuggestionWindow,
  ConvertSuggestedSlotToTimePollSlot,
  CreateManualTimePollSlot,
  IsTimePollSlotDuplicate,
  MergeTimePollSlots,
  type TimePollCalendarSuggestedSlot,
  type TimePollCalendarSuggestionQuery,
  type TimePollCalendarSuggestionResult,
  type TimePollDateRangePreset,
  type TimePollDayWindowPreset,
  type TimePollSlot,
} from '@mj-biz-apps/forms-entities';
import { TimePollCalendarSuggestionService } from './time-poll-calendar-suggestions.service';

export type CalendarSuggestionLoader = (
  query: TimePollCalendarSuggestionQuery,
) => Promise<TimePollCalendarSuggestionResult>;

export const TIME_POLL_DURATION_CHOICES = [15, 30, 45, 60, 90] as const;

@Component({
  selector: 'mjf-time-poll-slot-author',
  standalone: true,
  templateUrl: './time-poll-slot-author.component.html',
  styleUrls: ['./time-poll-slot-author.component.css'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TimePollSlotAuthorComponent implements OnInit, OnChanges {
  private readonly calendarService = inject(TimePollCalendarSuggestionService);
  private readonly cdr = inject(ChangeDetectorRef);

  /** Identity key of the selected question so switching questions invalidates stale suggestions. */
  @Input() QuestionKey = '';
  /** Current candidate time slots configured on the TimePoll question. */
  @Input() Slots: ReadonlyArray<TimePollSlot> = [];
  /** Organizer IANA timezone configured on the TimePoll question. */
  @Input() OrganizerTimeZone = 'America/New_York';
  /** Meeting duration in minutes configured on the TimePoll question. */
  @Input() DurationMinutes = 45;
  /** Optional custom loader override for tests or custom hosts. */
  @Input() SuggestionLoader?: CalendarSuggestionLoader;
  /** Auto-query connected calendars on first open so connected organizers see open slots immediately. */
  @Input() AutoSuggestOnInit = true;

  /** Emits the updated, chronologically sorted candidate slot list whenever slots change. */
  @Output() SlotsChange = new EventEmitter<TimePollSlot[]>();
  /** Emits when the organizer picks a different duration in the suggestion bar. */
  @Output() DurationMinutesChange = new EventEmitter<number>();

  public readonly DurationChoices = TIME_POLL_DURATION_CHOICES;

  public RangePreset: TimePollDateRangePreset = 'next_week';
  public DayWindow: TimePollDayWindowPreset = 'mornings';
  public SelectedDuration = 45;
  public CustomStartDate = '';
  public CustomEndDate = '';

  public LoadingSuggestions = false;
  public SuggestionResult: TimePollCalendarSuggestionResult | null = null;
  public ShowManualEntry = false;
  public ManualDate = '';
  public ManualStartTime = '09:30';
  public ManualLabel = '';
  public ManualError = '';
  public ShowAdvancedJson = false;
  public RawJsonError = '';

  private loadGeneration = 0;

  public get EffectiveTimeZone(): string {
    return this.OrganizerTimeZone?.trim() || this.resolveBrowserTimeZone();
  }

  public get SummaryChipLabel(): string {
    return ComputeCalendarSuggestionWindow(this.buildQuery()).SummaryLabel;
  }

  public get UnaddedSuggestedSlots(): TimePollCalendarSuggestedSlot[] {
    if (!this.SuggestionResult || this.SuggestionResult.Status !== 'connected') {
      return [];
    }
    return this.SuggestionResult.Slots.filter(
      (s) => !IsTimePollSlotDuplicate(this.Slots, s.StartIso, s.EndIso),
    );
  }

  public get SerializedSlotsJson(): string {
    return JSON.stringify(this.Slots, null, 2);
  }

  public ngOnInit(): void {
    this.SelectedDuration = this.normalizeDuration(this.DurationMinutes);
    this.initializeDefaultDates();
    if (this.AutoSuggestOnInit) {
      void this.FindOpenSlots();
    }
  }

  public ngOnChanges(changes: SimpleChanges): void {
    const qChanged = changes['QuestionKey'] && !changes['QuestionKey'].firstChange;
    const durChanged = changes['DurationMinutes'] && !changes['DurationMinutes'].firstChange;
    const tzChanged = changes['OrganizerTimeZone'] && !changes['OrganizerTimeZone'].firstChange;
    if (durChanged) {
      this.SelectedDuration = this.normalizeDuration(this.DurationMinutes);
    }
    if (qChanged || durChanged || tzChanged) {
      const wasConnected = this.SuggestionResult?.Status === 'connected';
      this.invalidateSuggestions();
      if (wasConnected) {
        void this.FindOpenSlots();
      }
    }
  }

  public OnRangePresetChange(value: string): void {
    if (value === 'next_3_days' || value === 'next_week' || value === 'next_2_weeks' || value === 'custom') {
      const wasConnected = this.SuggestionResult?.Status === 'connected';
      this.RangePreset = value;
      this.invalidateSuggestions();
      if (wasConnected && value !== 'custom') {
        void this.FindOpenSlots();
      }
    }
  }

  public OnDayWindowChange(value: string): void {
    if (value === 'mornings' || value === 'afternoons' || value === 'business_hours') {
      const wasConnected = this.SuggestionResult?.Status === 'connected';
      this.DayWindow = value;
      this.invalidateSuggestions();
      if (wasConnected) {
        void this.FindOpenSlots();
      }
    }
  }

  public OnDurationChange(value: string): void {
    const parsed = Number(value);
    if (!Number.isFinite(parsed) || parsed < 15) return;
    const wasConnected = this.SuggestionResult?.Status === 'connected';
    this.SelectedDuration = Math.round(parsed);
    this.DurationMinutesChange.emit(this.SelectedDuration);
    this.invalidateSuggestions();
    if (wasConnected) {
      void this.FindOpenSlots();
    }
  }

  public OnCustomStartChange(value: string): void {
    this.CustomStartDate = value;
    this.invalidateSuggestions();
  }

  public OnCustomEndChange(value: string): void {
    this.CustomEndDate = value;
    this.invalidateSuggestions();
  }

  private invalidateSuggestions(): void {
    this.loadGeneration++;
    this.LoadingSuggestions = false;
    if (this.SuggestionResult?.Status === 'connected') {
      this.SuggestionResult = {
        ...this.SuggestionResult,
        Slots: [],
        SummaryLabel: this.SummaryChipLabel,
      };
    }
  }

  public async FindOpenSlots(): Promise<void> {
    const gen = ++this.loadGeneration;
    this.LoadingSuggestions = true;
    this.cdr.markForCheck();

    const query = this.buildQuery();
    try {
      const loader: CalendarSuggestionLoader =
        this.SuggestionLoader ?? ((q) => this.calendarService.SuggestSlots(q));
      const result = await loader(query);
      if (gen !== this.loadGeneration) return;
      this.SuggestionResult = result;
    } catch (err) {
      if (gen !== this.loadGeneration) return;
      const msg = err instanceof Error ? err.message : String(err);
      this.SuggestionResult = {
        Status: 'error',
        ProviderSource: 'none',
        Sources: [],
        Slots: [],
        IsComplete: false,
        UncheckedSources: [],
        CheckedAtIso: null,
        SummaryLabel: this.SummaryChipLabel,
        Message: msg,
      };
    } finally {
      if (gen === this.loadGeneration) {
        this.LoadingSuggestions = false;
        this.cdr.markForCheck();
      }
    }
  }

  public IsSuggestedSlotAdded(slot: TimePollCalendarSuggestedSlot): boolean {
    return IsTimePollSlotDuplicate(this.Slots, slot.StartIso, slot.EndIso);
  }

  public AddSuggestedSlot(suggested: TimePollCalendarSuggestedSlot): void {
    if (this.LoadingSuggestions || this.IsSuggestedSlotAdded(suggested)) return;
    const converted = ConvertSuggestedSlotToTimePollSlot(suggested, this.Slots, this.EffectiveTimeZone);
    const next = MergeTimePollSlots(this.Slots, [converted]);
    this.Slots = next;
    this.SlotsChange.emit(next);
    this.cdr.markForCheck();
  }

  public AddAllSuggestedSlots(): void {
    if (this.LoadingSuggestions) return;
    const pending = this.UnaddedSuggestedSlots;
    if (pending.length === 0) return;
    let working: TimePollSlot[] = [...this.Slots];
    for (const suggested of pending) {
      const converted = ConvertSuggestedSlotToTimePollSlot(suggested, working, this.EffectiveTimeZone);
      working = MergeTimePollSlots(working, [converted]);
    }
    this.Slots = working;
    this.SlotsChange.emit(working);
    this.cdr.markForCheck();
  }

  public ToggleManualEntry(): void {
    this.ShowManualEntry = !this.ShowManualEntry;
    this.ManualError = '';
  }

  public AddManualSlot(): void {
    this.ManualError = '';
    const slot = CreateManualTimePollSlot(
      this.ManualDate,
      this.ManualStartTime,
      this.SelectedDuration,
      this.EffectiveTimeZone,
      this.Slots,
      this.ManualLabel,
    );
    if (!slot) {
      this.ManualError = 'Enter a valid date and local time (nonexistent DST spring-forward times are not allowed).';
      return;
    }
    if (IsTimePollSlotDuplicate(this.Slots, slot.StartUtc, slot.EndUtc)) {
      this.ManualError = 'That time slot is already in the poll.';
      return;
    }
    const next = MergeTimePollSlots(this.Slots, [slot]);
    this.Slots = next;
    this.ManualLabel = '';
    this.SlotsChange.emit(next);
    this.cdr.markForCheck();
  }

  public UpdateSlotLabel(slotId: string, label: string): void {
    const trimmed = label.trim();
    const next = this.Slots.map((s) =>
      s.SlotID === slotId ? { ...s, Label: trimmed === '' ? null : trimmed } : s,
    );
    this.Slots = next;
    this.SlotsChange.emit(next);
  }

  public RemoveSlot(slotId: string): void {
    const next = this.Slots.filter((s) => s.SlotID !== slotId);
    this.Slots = next;
    this.SlotsChange.emit(next);
    this.cdr.markForCheck();
  }

  public ToggleAdvancedJson(): void {
    this.ShowAdvancedJson = !this.ShowAdvancedJson;
    this.RawJsonError = '';
  }

  public ApplyRawJson(raw: string): void {
    this.RawJsonError = '';
    const trimmed = raw.trim();
    if (!trimmed) {
      this.Slots = [];
      this.SlotsChange.emit([]);
      return;
    }
    try {
      const parsed = JSON.parse(trimmed) as unknown;
      if (!Array.isArray(parsed)) {
        this.RawJsonError = 'Slots JSON must be an array of slot objects.';
        return;
      }
      const valid: TimePollSlot[] = [];
      for (const item of parsed) {
        if (!item || typeof item !== 'object') continue;
        const rec = item as Record<string, unknown>;
        const slotId = typeof rec['SlotID'] === 'string' ? rec['SlotID'].trim() : '';
        const startUtc = typeof rec['StartUtc'] === 'string' ? rec['StartUtc'].trim() : '';
        const endUtc = typeof rec['EndUtc'] === 'string' ? rec['EndUtc'].trim() : '';
        const dur =
          typeof rec['DurationMinutes'] === 'number' && Number.isFinite(rec['DurationMinutes'])
            ? rec['DurationMinutes']
            : this.SelectedDuration;
        const label = typeof rec['Label'] === 'string' ? rec['Label'] : null;
        if (slotId && startUtc && endUtc) {
          valid.push({ SlotID: slotId, StartUtc: startUtc, EndUtc: endUtc, DurationMinutes: dur, Label: label });
        }
      }
      this.Slots = valid;
      this.SlotsChange.emit(valid);
    } catch {
      this.RawJsonError = 'Invalid JSON array.';
    }
  }

  private buildQuery(): TimePollCalendarSuggestionQuery {
    return {
      RangePreset: this.RangePreset,
      DayWindow: this.DayWindow,
      DurationMinutes: this.SelectedDuration,
      TimeZone: this.EffectiveTimeZone,
      CustomStartDateIso: this.RangePreset === 'custom' ? this.CustomStartDate : undefined,
      CustomEndDateIso: this.RangePreset === 'custom' ? this.CustomEndDate : undefined,
      MaxSlots: 10,
    };
  }

  private normalizeDuration(val: number): number {
    return Number.isFinite(val) && val >= 15 ? Math.round(val) : 45;
  }

  private initializeDefaultDates(): void {
    const win = ComputeCalendarSuggestionWindow({
      RangePreset: 'next_week',
      DayWindow: this.DayWindow,
      DurationMinutes: this.SelectedDuration,
      TimeZone: this.EffectiveTimeZone,
    });
    if (!this.CustomStartDate && win.CivilDates.length > 0) {
      this.CustomStartDate = win.CivilDates[0];
      this.CustomEndDate = win.CivilDates[win.CivilDates.length - 1];
    }
    if (!this.ManualDate && win.CivilDates.length > 0) {
      this.ManualDate = win.CivilDates[0];
    }
  }

  private resolveBrowserTimeZone(): string {
    try {
      return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
    } catch {
      return 'UTC';
    }
  }
}
