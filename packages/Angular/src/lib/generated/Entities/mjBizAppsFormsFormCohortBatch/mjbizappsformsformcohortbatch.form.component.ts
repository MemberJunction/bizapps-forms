import { Component } from '@angular/core';
import { mjBizAppsFormsFormCohortBatchEntity } from '@mj-biz-apps/forms-entities';
import { RegisterClass } from '@memberjunction/global';
import { BaseFormComponent } from '@memberjunction/ng-base-forms';
import {  } from "@memberjunction/ng-entity-viewer"

@RegisterClass(BaseFormComponent, 'MJ_BizApps_Forms: Form Cohort Batches') // Tell MemberJunction about this class
@Component({
    standalone: false,
    selector: 'gen-mjbizappsformsformcohortbatch-form',
    templateUrl: './mjbizappsformsformcohortbatch.form.component.html'
})
export class mjBizAppsFormsFormCohortBatchFormComponent extends BaseFormComponent {
    public record!: mjBizAppsFormsFormCohortBatchEntity;

    override async ngOnInit() {
        await super.ngOnInit();
        this.initSections([
            { sectionKey: 'batchConfiguration', sectionName: 'Batch Configuration', isExpanded: true },
            { sectionKey: 'batchExecution', sectionName: 'Batch Execution', isExpanded: true },
            { sectionKey: 'resultsAndSummary', sectionName: 'Results and Summary', isExpanded: true },
            { sectionKey: 'systemMetadata', sectionName: 'System Metadata', isExpanded: false },
            { sectionKey: 'mJBizAppsFormsFormCohortMembers', sectionName: 'Form Cohort Members', isExpanded: false }
        ]);
    }
}

