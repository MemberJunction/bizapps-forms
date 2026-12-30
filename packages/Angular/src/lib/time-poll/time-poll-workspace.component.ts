/**
 * L1/L2 Angular standalone component for MJ Forms `TimePoll` ("Find a Time").
 *
 * Supports both List (card) view and classic Doodle-style Matrix/Grid view via a crisp
 * `List | Grid` segmented toggle, while enforcing every TimePoll privacy & capacity invariant:
 * - Zero `@angular/router` or `@memberjunction/ng-shared` imports.
 * - Private calendar overlay conflicts are computed in browser memory ONLY and NEVER emitted in ballots.
 * - `HideOtherVotes = true` redacts all participant rows, counts, and best-slot highlights for non-organizers.
 * - Uses 100% semantic `--mj-*` design tokens (light & dark parity).
 */
import {
  ChangeDetectionStrategy,
  Component,
  EventEmitter,
  Input,
  OnChanges,
  Output,
} from '@angular/core';
import {
  AggregateTimePollTally,
  BuildTimePollGridModel,
  ComputePrivateCalendarConflicts,
  FormatTimePollSlotParts,
  type PrivateCalendarEvent,
  type TimePollBallot,
  type TimePollGridModel,
  type TimePollQuestionConfig,
  type TimePollSlotConflict,
  type TimePollTallyResult,
  type TimePollViewMode,
  type TimePollVoteChoice,
} from '@mj-biz-apps/forms-entities';

const EMPTY_TIME_POLL_CONFIG: TimePollQuestionConfig = {
  Slots: [],
  OrganizerTimeZone: 'UTC',
  DurationMinutes: 30,
  AllowIfNeeded: true,
  HideOtherVotes: false,
  MaxVotesPerSlot: null,
};

@Component({
  selector: 'mjf-time-poll-workspace',
  standalone: true,
  templateUrl: './time-poll-workspace.component.html',
  styleUrls: ['./time-poll-workspace.component.css'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TimePollWorkspaceComponent implements OnChanges {
  @Input() FormID = '';
  @Input() PollTitle = '';
  @Input() OrganizerLabel = '';
  @Input() Config: TimePollQuestionConfig = EMPTY_TIME_POLL_CONFIG;
  @Input() VoterTimeZone = 'UTC';
  @Input() IsOrganizerView = false;
  @Input() ShowPrivateCalendarOverlay = false;
  @Input() PrivateCalendarEvents: ReadonlyArray<PrivateCalendarEvent> = [];
  @Input() Ballots: ReadonlyArray<TimePollBallot> = [];
  @Input() OnFinalizeWorkflowEnabled = true;
  @Input() FinalizedSlotID: string | null = null;
  /** Active display layout (`'list'` cards or `'grid'` Doodle-style matrix). */
  @Input() ViewMode: TimePollViewMode = 'list';
  /** Label shown on the interactive current-voter row in Grid View (e.g. `"You · Claire Dubois"`). */
  @Input() CurrentVoterLabel = 'You';
  /**
   * Optional override to show the interactive current-voter row even in Organizer View
   * (classic Doodle behavior where the organizer also marks their own availability).
   * When `null` (default), inline voting is shown whenever `!IsOrganizerView`.
   */
  @Input() AllowInlineVoting: boolean | null = null;
  /** Optional pre-populated draft votes (e.g., when previewing or resuming an organizer's own row). */
  @Input() InitialDraftVotes: Readonly<Record<string, TimePollVoteChoice>> | null = null;
  /**
   * Optional server finalization executor (wired by Explorer host to invoke `Forms: Finalize TimePoll`).
   * When supplied, `RequestFinalize()` executes it directly and updates `FinalizedSlotID` / `FinalizeStatusMessage`.
   */
  @Input() ExecuteFinalize?: (request: {
    FormID: string;
    WinningSlotID: string;
    StartUtc: string;
    EndUtc: string;
    OrganizerTimeZone: string;
    EventTitle: string;
    AttendeeEmails: string[];
    IdempotencyKey: string;
    DispatchInvites: boolean;
  }) => Promise<{ Success: boolean; Message: string }>;

  /**
   * Optional persistence executor for ballot submission (wired by Explorer host when organizer
   * inline voting is active). Success notice is shown ONLY after persistence confirms success.
   */
  @Input() ExecuteSubmitBallot?: (request: {
    RespondentTimeZone: string;
    Votes: Record<string, TimePollVoteChoice>;
  }) => Promise<{ Success: boolean; Message: string }>;

  @Output() BallotSubmitted = new EventEmitter<{ RespondentTimeZone: string; Votes: Record<string, TimePollVoteChoice> }>();
  @Output() FinalizeRequested = new EventEmitter<{ WinningSlotID: string; DispatchInvites: boolean }>();
  @Output() ViewModeChange = new EventEmitter<TimePollViewMode>();
  @Output() OnFinalizeWorkflowEnabledChange = new EventEmitter<boolean>();

  public DraftVotes: Record<string, TimePollVoteChoice> = {};
  public SelectedWinnerSlotID: string | null = null;
  public Tally: TimePollTallyResult = AggregateTimePollTally(this.Config, this.Ballots, { IsOrganizer: false });
  public Grid: TimePollGridModel = BuildTimePollGridModel(this.Config, this.Ballots, { IsOrganizer: false });
  public ConflictsBySlot = new Map<string, TimePollSlotConflict>();
  public SubmittedNotice = '';
  public SubmitErrorMessage = '';
  public SubmittingBallot = false;
  public FinalizeStatusMessage = '';
  public Finalizing = false;

  public get ShowVoterRow(): boolean {
    return this.AllowInlineVoting !== null ? this.AllowInlineVoting : !this.IsOrganizerView;
  }

  public get HasDraftVotes(): boolean {
    return Object.keys(this.DraftVotes).length > 0;
  }

  public ngOnChanges(): void {
    if (this.InitialDraftVotes && Object.keys(this.DraftVotes).length === 0) {
      this.DraftVotes = { ...this.InitialDraftVotes };
    }
    this.recompute();
  }

  public ToggleFinalizeWorkflow(): void {
    if (this.FinalizedSlotID) return;
    this.OnFinalizeWorkflowEnabled = !this.OnFinalizeWorkflowEnabled;
    this.OnFinalizeWorkflowEnabledChange.emit(this.OnFinalizeWorkflowEnabled);
  }

  public SlotDisplayLabel(slot: { StartUtc: string; EndUtc: string; DurationMinutes: number; Label?: string | null }): string {
    return FormatTimePollSlotParts(slot, this.VoterTimeZone || this.Config.OrganizerTimeZone || 'UTC').FullLabel;
  }

  public SetViewMode(mode: TimePollViewMode): void {
    if (this.ViewMode === mode) return;
    this.ViewMode = mode;
    this.ViewModeChange.emit(mode);
  }

  public SetVote(slotId: string, choice: TimePollVoteChoice): void {
    if (this.FinalizedSlotID) return;
    if (choice === 'IfNeeded' && !this.Config.AllowIfNeeded) return;
    const col = this.Grid.Columns.find((c) => c.SlotID === slotId);
    if (choice === 'Yes' && col?.IsFull) return;
    this.DraftVotes = { ...this.DraftVotes, [slotId]: choice };
  }

  public async SubmitBallot(): Promise<void> {
    if (this.FinalizedSlotID || this.SubmittingBallot) return;
    this.SubmitErrorMessage = '';
    this.SubmittedNotice = '';
    // Emit ONLY timezone + slot votes — NEVER private calendar overlay events/conflicts.
    const payload = {
      RespondentTimeZone: this.VoterTimeZone,
      Votes: { ...this.DraftVotes },
    };
    this.BallotSubmitted.emit(payload);
    if (this.ExecuteSubmitBallot) {
      this.SubmittingBallot = true;
      try {
        const res = await this.ExecuteSubmitBallot(payload);
        if (res.Success) {
          this.SubmittedNotice = res.Message || 'Availability saved.';
        } else {
          this.SubmitErrorMessage = res.Message || 'Could not save your availability.';
        }
      } catch (err) {
        this.SubmitErrorMessage = err instanceof Error ? err.message : String(err);
      } finally {
        this.SubmittingBallot = false;
      }
      return;
    }
    if (!this.BallotSubmitted.observed) {
      this.SubmitErrorMessage = 'No ballot submission handler is connected on this host.';
    }
  }

  public SelectWinner(slotId: string): void {
    if (this.FinalizedSlotID) return;
    this.SelectedWinnerSlotID = slotId;
  }

  public async RequestFinalize(): Promise<void> {
    if (this.FinalizedSlotID || !this.SelectedWinnerSlotID || this.Finalizing) return;
    const winningSlotId = this.SelectedWinnerSlotID;
    const dispatchInvites = this.OnFinalizeWorkflowEnabled;
    this.FinalizeRequested.emit({
      WinningSlotID: winningSlotId,
      DispatchInvites: dispatchInvites,
    });
    if (this.ExecuteFinalize) {
      const slot = this.Config.Slots.find((s) => s.SlotID === winningSlotId);
      if (!slot) {
        this.FinalizeStatusMessage = 'Selected winning slot is no longer present in this poll.';
        return;
      }
      const attendeeEmails = Array.from(
        new Set(
          this.Ballots
            .map((b) => b.RespondentEmail?.trim() ?? '')
            .filter((e) => e.length > 0),
        ),
      );
      this.Finalizing = true;
      try {
        const res = await this.ExecuteFinalize({
          FormID: this.FormID,
          WinningSlotID: winningSlotId,
          StartUtc: slot.StartUtc,
          EndUtc: slot.EndUtc,
          OrganizerTimeZone: this.Config.OrganizerTimeZone,
          EventTitle: this.PollTitle || 'Scheduled Group Meeting',
          AttendeeEmails: attendeeEmails,
          IdempotencyKey: `finalize:${this.FormID || 'poll'}:${winningSlotId}`,
          DispatchInvites: dispatchInvites,
        });
        this.FinalizeStatusMessage = res.Message;
        if (res.Success) {
          this.FinalizedSlotID = winningSlotId;
          this.recompute();
        }
      } catch (err) {
        this.FinalizeStatusMessage = err instanceof Error ? err.message : String(err);
      } finally {
        this.Finalizing = false;
      }
    }
  }

  public ConflictFor(slotId: string): TimePollSlotConflict | undefined {
    return this.ConflictsBySlot.get(slotId);
  }

  public ChoiceLabel(choice: TimePollVoteChoice | null | undefined): string {
    switch (choice) {
      case 'Yes':
        return 'Yes';
      case 'IfNeeded':
        return 'If needed';
      case 'No':
        return 'No';
      default:
        return 'No response';
    }
  }

  private recompute(): void {
    this.Tally = AggregateTimePollTally(this.Config, this.Ballots, {
      IsOrganizer: this.IsOrganizerView,
    });
    const conflicts = this.ShowPrivateCalendarOverlay
      ? ComputePrivateCalendarConflicts(this.Config.Slots, this.PrivateCalendarEvents)
      : [];
    this.ConflictsBySlot = new Map(conflicts.map((c) => [c.SlotID, c]));
    this.Grid = BuildTimePollGridModel(this.Config, this.Ballots, {
      IsOrganizer: this.IsOrganizerView,
      VoterTimeZone: this.VoterTimeZone,
      FinalizedSlotID: this.FinalizedSlotID,
      ConflictsBySlot: this.ConflictsBySlot,
    });
    const validSelected = this.SelectedWinnerSlotID && this.Config.Slots.some((s) => s.SlotID === this.SelectedWinnerSlotID);
    if (!validSelected) {
      this.SelectedWinnerSlotID = this.Tally.RecommendedWinnerSlotID ?? this.Config.Slots[0]?.SlotID ?? null;
    }
  }
}
