import { Component } from '@angular/core';
import { mjBizAppsFormsFormRubricEntity } from '@mj-biz-apps/forms-entities';
import { RegisterClass } from '@memberjunction/global';
import { BaseFormComponent } from '@memberjunction/ng-base-forms';
import {  } from "@memberjunction/ng-entity-viewer"

@RegisterClass(BaseFormComponent, 'MJ_BizApps_Forms: Form Rubrics') // Tell MemberJunction about this class
@Component({
    standalone: false,
    selector: 'gen-mjbizappsformsformrubric-form',
    templateUrl: './mjbizappsformsformrubric.form.component.html'
})
export class mjBizAppsFormsFormRubricFormComponent extends BaseFormComponent {
    public record!: mjBizAppsFormsFormRubricEntity;

    override async ngOnInit() {
        await super.ngOnInit();
        this.initSections([
            { sectionKey: 'formAndRubricAssociations', sectionName: 'Form and Rubric Associations', isExpanded: true },
            { sectionKey: 'configurationAndEvaluation', sectionName: 'Configuration and Evaluation', isExpanded: true },
            { sectionKey: 'systemMetadata', sectionName: 'System Metadata', isExpanded: false },
            { sectionKey: 'mJBizAppsFormsFormScoreJobs', sectionName: 'Form Score Jobs', isExpanded: false },
            { sectionKey: 'mJBizAppsFormsFormCohortBatches', sectionName: 'Form Cohort Batches', isExpanded: false }
        ]);
    }
}

