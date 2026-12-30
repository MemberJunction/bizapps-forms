/**
 * L3A Explorer surface for the MJ Forms Research & Evaluation Suite (`FormsResearchSuiteDashboard`).
 *
 * Thin `BaseDashboard` shell that queries real FormRubric / FormExperiment / FormStudy metadata
 * through `RunView.FromMetadataProvider(this.ProviderToUse)` and renders an honest empty state
 * when no live research studies exist (never presenting invented sample metrics as live data).
 */
import { ChangeDetectionStrategy, ChangeDetectorRef, Component, inject } from '@angular/core';
import { RunView } from '@memberjunction/core';
import { BaseDashboard } from '@memberjunction/ng-shared';
import type { ResourceData } from '@memberjunction/core-entities';
import { RegisterClass } from '@memberjunction/global';
import {
  CreateEmptyResearchWorkspaceModel,
  type ResearchSuiteTabId,
  type ResearchSuiteWorkspaceModel,
} from '@mj-biz-apps/forms-entities';
import { FORMS_ENTITY } from '../../shared/entity-names';
import { FormsResearchSuiteWidgetComponent } from '../widgets/forms-research-suite-widget.component';

@RegisterClass(BaseDashboard, 'FormsResearchSuiteDashboard')
@Component({
  selector: 'mjf-research-suite-dashboard',
  standalone: true,
  imports: [FormsResearchSuiteWidgetComponent],
  template: `
    <mjf-research-suite-widget
      [Model]="WorkspaceModel"
      [ActiveTab]="ActiveTab"
      [ActionStatusMessage]="ActionStatusMessage"
      (ActiveTabChange)="OnTabChange($event)"
      (CohortRefreshRequested)="OnActionRequested('Cohort uniqueness refresh requires an active rubric binding.')"
      (SplitSnapshotsSyncRequested)="OnActionRequested('Snapshot sync requires an active split test experiment.')"
      (PersonRerunRequested)="OnActionRequested('Single-person rerun requires a configured FormStudy and Named-People Reviewer permission.')"
    />
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class FormsResearchSuiteDashboardComponent extends BaseDashboard {
  private readonly cdr = inject(ChangeDetectorRef);

  public WorkspaceModel: ResearchSuiteWorkspaceModel = CreateEmptyResearchWorkspaceModel();
  public ActiveTab: ResearchSuiteTabId = 'rubric';
  public ActionStatusMessage = '';

  public async GetResourceDisplayName(_data: ResourceData): Promise<string> {
    return 'Research & Evaluation';
  }

  public override async GetResourceIconClass(_data: ResourceData): Promise<string> {
    return 'fa-solid fa-flask';
  }

  protected initDashboard(): void {
    this.WorkspaceModel = CreateEmptyResearchWorkspaceModel();
    this.ActionStatusMessage = '';
    this.cdr.markForCheck();
  }

  protected loadData(): void {
    void this.loadLiveWorkspaceCounts();
  }

  public OnTabChange(tab: ResearchSuiteTabId): void {
    this.ActiveTab = tab;
    this.cdr.markForCheck();
  }

  public OnActionRequested(message: string): void {
    this.ActionStatusMessage = message;
    this.cdr.markForCheck();
  }

  private async loadLiveWorkspaceCounts(): Promise<void> {
    try {
      const provider = this.ProviderToUse;
      if (!provider) {
        this.WorkspaceModel = CreateEmptyResearchWorkspaceModel();
        return;
      }
      const rv = RunView.FromMetadataProvider(provider);
      const [rubricsRes, experimentsRes, studiesRes] = await rv.RunViews(
        [
          { EntityName: FORMS_ENTITY.FormRubric, ExtraFilter: 'IsActive=1', ResultType: 'count_only' },
          { EntityName: FORMS_ENTITY.FormExperiment, ExtraFilter: "Status='Active'", ResultType: 'count_only' },
          { EntityName: FORMS_ENTITY.FormStudy, ExtraFilter: '', ResultType: 'count_only' },
        ],
        provider.CurrentUser,
      );
      const rubricCount = (rubricsRes?.Success ? rubricsRes.TotalRowCount : 0) ?? 0;
      const experimentCount = (experimentsRes?.Success ? experimentsRes.TotalRowCount : 0) ?? 0;
      const studyCount = (studiesRes?.Success ? studiesRes.TotalRowCount : 0) ?? 0;

      const base = CreateEmptyResearchWorkspaceModel(
        studyCount > 0 || rubricCount > 0 || experimentCount > 0
          ? 'Live Forms Research Workspace'
          : 'No Active Research Studies Configured',
      );
      this.WorkspaceModel = {
        ...base,
        IsSampleData: false,
        Tabs: [
          { Id: 'rubric', Label: '1. Rubric Scoring', Pill: `${rubricCount} Active` },
          { Id: 'split', Label: '2. Split Tests (A/B)', Pill: `${experimentCount} Active` },
          { Id: 'sim', Label: '3. Simulated Respondents', Pill: `${studyCount} Studies` },
          { Id: 'cal', Label: '4. Calibration & Real vs. Sim', Pill: 'Live' },
        ],
      };
    } catch {
      this.WorkspaceModel = CreateEmptyResearchWorkspaceModel();
    } finally {
      this.cdr.markForCheck();
      this.NotifyLoadComplete();
    }
  }
}

/** Anti-tree-shake anchor so MJExplorer registration always retains the Research Suite dashboard. */
export function LoadFormsResearchSuiteDashboard(): void {
  void FormsResearchSuiteDashboardComponent;
}
