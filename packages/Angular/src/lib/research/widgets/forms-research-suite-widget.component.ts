/**
 * L1/L2 composite Angular widget for the MJ Forms Research & Evaluation Suite.
 *
 * Strictly adheres to MJ UI Layering Guide:
 * - Zero `@angular/router` or `@memberjunction/ng-shared` imports.
 * - Accepts the L0 `ResearchSuiteWorkspaceModel` via `@Input()` and emits typed intent events.
 * - Uses 100% semantic `--mj-*` design tokens (light & dark mode parity).
 */
import { ChangeDetectionStrategy, Component, EventEmitter, Input, OnChanges, Output } from '@angular/core';
import {
  CreateUniversalInboxResearchWorkspaceModel,
  type LiveResponseScoreRowViewModel,
  type ResearchSuiteTabId,
  type ResearchSuiteWorkspaceModel,
  type SimulatedExecutiveArmTranscriptViewModel,
} from '@mj-biz-apps/forms-entities';

@Component({
  selector: 'mjf-research-suite-widget',
  standalone: true,
  templateUrl: './forms-research-suite-widget.component.html',
  styleUrls: ['./forms-research-suite-widget.component.css'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class FormsResearchSuiteWidgetComponent implements OnChanges {
  @Input() Model: ResearchSuiteWorkspaceModel = CreateUniversalInboxResearchWorkspaceModel();
  @Input() ActiveTab: ResearchSuiteTabId = 'rubric';
  @Input() Theme: 'dark' | 'light' = 'dark';
  @Input() ShowThemeToggle = false;
  @Input() ActionStatusMessage = '';

  @Output() ActiveTabChange = new EventEmitter<ResearchSuiteTabId>();
  @Output() ThemeToggleRequested = new EventEmitter<'dark' | 'light'>();
  @Output() CohortRefreshRequested = new EventEmitter<void>();
  @Output() JudgeCalibrationRequested = new EventEmitter<void>();
  @Output() SplitSnapshotsSyncRequested = new EventEmitter<void>();
  @Output() ArmOverridesValidateRequested = new EventEmitter<void>();
  @Output() PersonRerunRequested = new EventEmitter<string>();
  @Output() ExportAggregateRequested = new EventEmitter<void>();

  public SelectedResponseId = 'r1';
  public SelectedExecutiveId = 'henrik';
  public SelectedArmKey: 'A' | 'B' = 'A';
  public ActiveCohortCutoff = '';
  public CohortRefreshLabel = 'Run Cohort Uniqueness Refresh';
  public SplitSyncLabel = 'Recompute Manual Goal Snapshots';
  public RerunPersonLabel = 'Rerun Person (Appends Column)';

  public ngOnChanges(): void {
    if (!this.ActiveCohortCutoff) {
      this.ActiveCohortCutoff = this.Model.CohortCutoffUtc;
    }
    if (!this.Model.ScoredResponses.some((r) => r.Id === this.SelectedResponseId)) {
      this.SelectedResponseId = this.Model.ScoredResponses[0]?.Id ?? '';
    }
    const execs = this.UniqueExecutives;
    if (!execs.some((e) => e.Id === this.SelectedExecutiveId)) {
      this.SelectedExecutiveId = execs[0]?.Id ?? '';
    }
  }

  public get ActiveResponseScores(): LiveResponseScoreRowViewModel[] {
    return (
      this.Model.ScoredResponses.find((r) => r.Id === this.SelectedResponseId)?.Rows ??
      this.Model.ScoredResponses[0]?.Rows ??
      []
    );
  }

  public get UniqueExecutives(): ReadonlyArray<{ Id: string; Label: string }> {
    const seen = new Set<string>();
    const list: Array<{ Id: string; Label: string }> = [];
    for (const t of this.Model.SimulatedTranscripts) {
      if (!seen.has(t.ExecutiveId)) {
        seen.add(t.ExecutiveId);
        list.push({ Id: t.ExecutiveId, Label: t.ExecutiveLabel });
      }
    }
    return list;
  }

  public get ActiveTranscript(): SimulatedExecutiveArmTranscriptViewModel | undefined {
    return this.Model.SimulatedTranscripts.find(
      (t) => t.ExecutiveId === this.SelectedExecutiveId && t.ArmKey === this.SelectedArmKey,
    );
  }

  public SelectTab(tabId: ResearchSuiteTabId): void {
    this.ActiveTab = tabId;
    this.ActiveTabChange.emit(tabId);
  }

  public OnToggleTheme(): void {
    const next = this.Theme === 'dark' ? 'light' : 'dark';
    this.Theme = next;
    this.ThemeToggleRequested.emit(next);
  }

  public OnSelectScoredResponse(event: Event): void {
    this.SelectedResponseId = (event.target as HTMLSelectElement).value;
  }

  public OnSelectExecutive(event: Event): void {
    this.SelectedExecutiveId = (event.target as HTMLSelectElement).value;
  }

  public SelectArm(armKey: 'A' | 'B'): void {
    this.SelectedArmKey = armKey;
  }

  public OnRefreshCohort(): void {
    this.CohortRefreshRequested.emit();
  }

  public OnSyncSnapshots(): void {
    this.SplitSnapshotsSyncRequested.emit();
  }

  public OnRerunPerson(): void {
    this.PersonRerunRequested.emit(this.Model.SinglePersonCompare.PersonID);
  }
}
