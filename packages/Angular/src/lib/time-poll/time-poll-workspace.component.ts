/**
 * L1/L2 composite Angular widget for `TimePoll` ("Find a Time") Voter + Organizer Finalize Bar.
 *
 * Strictly follows MJ UI Layering Guide:
 * - Zero `@angular/router` or `@memberjunction/ng-shared` imports.
 * - Private calendar overlay conflicts are computed strictly in client memory and NEVER emitted
 *   inside the ballot submit payload.
 * - 100% `--mj-*`/`--mjf-*` semantic design tokens (light & dark mode parity).
 */
import { ChangeDetectionStrategy, Component, EventEmitter, Input, OnChanges, Output } from '@angular/core';
import {
  AggregateTimePollTally,
  ComputePrivateCalendarConflicts,
  type PrivateCalendarEvent,
  type TimePollBallot,
  type TimePollQuestionConfig,
  type TimePollSlotConflict,
  type TimePollTallyResult,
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
  /**
   * Optional server finalization executor (wired by Explorer host to invoke `Forms: Finalize TimePoll`).
   * When supplied, `RequestFinalize()` executes it directly and updates `FinalizedSlotID` / `FinalizeStatusMessage`.
   */
  @Input() ExecuteFinalize?: (request: {
    FormID: string;
    WinningSlotID: string;
    IdempotencyKey: string;
    DispatchInvites: boolean;
  }) => Promise<{ Success: boolean; Message: string }>;

  @Output() BallotSubmitted = new EventEmitter<{ RespondentTimeZone: string; Votes: Record<string, TimePollVoteChoice> }>();
  @Output() FinalizeRequested = new EventEmitter<{ WinningSlotID: string; DispatchInvites: boolean }>();

  public DraftVotes: Record<string, TimePollVoteChoice> = {};
  public SelectedWinnerSlotID: string | null = null;
  public Tally: TimePollTallyResult = AggregateTimePollTally(this.Config, this.Ballots, { IsOrganizer: false });
  public ConflictsBySlot = new Map<string, TimePollSlotConflict>();
  public SubmittedNotice = '';
  public FinalizeStatusMessage = '';
  public Finalizing = false;

  public ngOnChanges(): void {
    this.recompute();
  }

  public SetVote(slotId: string, choice: TimePollVoteChoice): void {
    if (this.FinalizedSlotID) return;
    if (choice === 'IfNeeded' && !this.Config.AllowIfNeeded) return;
    this.DraftVotes = { ...this.DraftVotes, [slotId]: choice };
  }

  public SubmitBallot(): void {
    if (this.FinalizedSlotID) return;
    // Emit ONLY timezone + slot votes — NEVER private calendar overlay events/conflicts.
    this.BallotSubmitted.emit({
      RespondentTimeZone: this.VoterTimeZone,
      Votes: { ...this.DraftVotes },
    });
    this.SubmittedNotice = 'Availability submitted (private calendar overlay stayed local on your device).';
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
      this.Finalizing = true;
      try {
        const res = await this.ExecuteFinalize({
          FormID: this.FormID,
          WinningSlotID: winningSlotId,
          IdempotencyKey: `finalize:${this.FormID || 'poll'}:${winningSlotId}`,
          DispatchInvites: dispatchInvites,
        });
        this.FinalizeStatusMessage = res.Message;
        if (res.Success) {
          this.FinalizedSlotID = winningSlotId;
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

  private recompute(): void {
    this.Tally = AggregateTimePollTally(this.Config, this.Ballots, {
      IsOrganizer: this.IsOrganizerView,
    });
    const conflicts = this.ShowPrivateCalendarOverlay
      ? ComputePrivateCalendarConflicts(this.Config.Slots, this.PrivateCalendarEvents)
      : [];
    this.ConflictsBySlot = new Map(conflicts.map((c) => [c.SlotID, c]));
    if (!this.SelectedWinnerSlotID) {
      this.SelectedWinnerSlotID = this.Tally.RecommendedWinnerSlotID ?? this.Config.Slots[0]?.SlotID ?? null;
    }
  }
}
