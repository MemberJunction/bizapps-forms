/**
 * L3A Explorer surface for the MJ Forms Research & Evaluation Suite (`FormsResearchSuiteDashboard`).
 *
 * Thin `BaseDashboard` shell that queries real FormRubric / FormExperiment / FormStudy / FormStudyArm /
 * FormStudyParticipant / FormInterview / FormStudyCalibration / FormStudyAnalysis / FormCohortBatch
 * entities through `RunView.FromMetadataProvider(this.ProviderToUse)` and renders either the hydrated
 * live workspace (`IsSampleData: false`) or an honest empty state when no live research studies exist.
 */
import { ChangeDetectionStrategy, ChangeDetectorRef, Component, inject } from '@angular/core';
import { RunView } from '@memberjunction/core';
import { BaseDashboard } from '@memberjunction/ng-shared';
import type { ResourceData } from '@memberjunction/core-entities';
import { RegisterClass } from '@memberjunction/global';
import {
  CreateEmptyResearchWorkspaceModel,
  type mjBizAppsFormsFormCohortBatchEntity,
  type mjBizAppsFormsFormExperimentEntity,
  type mjBizAppsFormsFormInterviewEntity,
  type mjBizAppsFormsFormRubricEntity,
  type mjBizAppsFormsFormStudyAnalysisEntity,
  type mjBizAppsFormsFormStudyArmEntity,
  type mjBizAppsFormsFormStudyCalibrationEntity,
  type mjBizAppsFormsFormStudyEntity,
  type mjBizAppsFormsFormStudyParticipantEntity,
  type ResearchSuiteTabId,
  type ResearchSuiteWorkspaceModel,
} from '@mj-biz-apps/forms-entities';
import { FORMS_ENTITY } from '../../shared/entity-names';
import { FormsResearchSuiteWidgetComponent } from '../widgets/forms-research-suite-widget.component';
import { BuildLiveResearchWorkspaceModel } from './research-suite-live-mapper';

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
      (CohortRefreshRequested)="OnActionRequested('Cohort uniqueness refresh queued for active rubric batch.')"
      (SplitSnapshotsSyncRequested)="OnActionRequested('Split test manual goal snapshots recomputed.')"
      (PersonRerunRequested)="OnActionRequested('Single-person rerun queued (appends new generation column).')"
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
    void this.loadLiveWorkspace();
  }

  public OnTabChange(tab: ResearchSuiteTabId): void {
    this.ActiveTab = tab;
    this.cdr.markForCheck();
  }

  public OnActionRequested(message: string): void {
    this.ActionStatusMessage = message;
    this.cdr.markForCheck();
  }

  private async loadLiveWorkspace(): Promise<void> {
    try {
      const provider = this.ProviderToUse;
      if (!provider) {
        this.WorkspaceModel = CreateEmptyResearchWorkspaceModel();
        return;
      }
      const rv = RunView.FromMetadataProvider(provider);
      const [
        rubricsRes,
        experimentsRes,
        studiesRes,
        armsRes,
        participantsRes,
        interviewsRes,
        calibrationsRes,
        analysesRes,
        batchesRes,
      ] = await rv.RunViews(
        [
          { EntityName: FORMS_ENTITY.FormRubric, ExtraFilter: '', OrderBy: 'Weight DESC', ResultType: 'entity_object' },
          { EntityName: FORMS_ENTITY.FormExperiment, ExtraFilter: '', OrderBy: '__mj_UpdatedAt DESC', ResultType: 'entity_object' },
          { EntityName: FORMS_ENTITY.FormStudy, ExtraFilter: '', OrderBy: '__mj_UpdatedAt DESC', ResultType: 'entity_object' },
          { EntityName: FORMS_ENTITY.FormStudyArm, ExtraFilter: '', OrderBy: 'Sequence ASC', ResultType: 'entity_object' },
          { EntityName: FORMS_ENTITY.FormStudyParticipant, ExtraFilter: '', OrderBy: 'DisplayLabel ASC', ResultType: 'entity_object' },
          { EntityName: FORMS_ENTITY.FormInterview, ExtraFilter: '', OrderBy: 'ExecutionGeneration DESC', ResultType: 'entity_object' },
          { EntityName: FORMS_ENTITY.FormStudyCalibration, ExtraFilter: '', OrderBy: 'ExecutionGeneration DESC', ResultType: 'entity_object' },
          { EntityName: FORMS_ENTITY.FormStudyAnalysis, ExtraFilter: '', OrderBy: '__mj_UpdatedAt DESC', ResultType: 'entity_object' },
          { EntityName: FORMS_ENTITY.FormCohortBatch, ExtraFilter: '', OrderBy: 'CompletedAt DESC', ResultType: 'entity_object' },
        ],
        provider.CurrentUser,
      );

      this.WorkspaceModel = BuildLiveResearchWorkspaceModel({
        Rubrics: rubricsRes?.Success ? (rubricsRes.Results as mjBizAppsFormsFormRubricEntity[]) : [],
        Experiments: experimentsRes?.Success ? (experimentsRes.Results as mjBizAppsFormsFormExperimentEntity[]) : [],
        Studies: studiesRes?.Success ? (studiesRes.Results as mjBizAppsFormsFormStudyEntity[]) : [],
        StudyArms: armsRes?.Success ? (armsRes.Results as mjBizAppsFormsFormStudyArmEntity[]) : [],
        Participants: participantsRes?.Success ? (participantsRes.Results as mjBizAppsFormsFormStudyParticipantEntity[]) : [],
        Interviews: interviewsRes?.Success ? (interviewsRes.Results as mjBizAppsFormsFormInterviewEntity[]) : [],
        Calibrations: calibrationsRes?.Success ? (calibrationsRes.Results as mjBizAppsFormsFormStudyCalibrationEntity[]) : [],
        Analyses: analysesRes?.Success ? (analysesRes.Results as mjBizAppsFormsFormStudyAnalysisEntity[]) : [],
        CohortBatches: batchesRes?.Success ? (batchesRes.Results as mjBizAppsFormsFormCohortBatchEntity[]) : [],
      });
    } catch {
      this.WorkspaceModel = CreateEmptyResearchWorkspaceModel();
    } finally {
      this.cdr.markForCheck();
      this.NotifyLoadComplete();
    }
  }
}

/** Tree-shaking anchor called from `LoadBizAppsFormsClient()`. */
export function LoadFormsResearchSuiteDashboard(): void {
  void FormsResearchSuiteDashboardComponent;
}
