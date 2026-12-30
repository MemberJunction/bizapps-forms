import { Component } from '@angular/core';
import { mjBizAppsFormsFormCohortMemberEntity } from '@mj-biz-apps/forms-entities';
import { RegisterClass } from '@memberjunction/global';
import { BaseFormComponent } from '@memberjunction/ng-base-forms';

@RegisterClass(BaseFormComponent, 'MJ_BizApps_Forms: Form Cohort Members') // Tell MemberJunction about this class
@Component({
    standalone: false,
    selector: 'gen-mjbizappsformsformcohortmember-form',
    templateUrl: './mjbizappsformsformcohortmember.form.component.html'
})
export class mjBizAppsFormsFormCohortMemberFormComponent extends BaseFormComponent {
    public record!: mjBizAppsFormsFormCohortMemberEntity;

    override async ngOnInit() {
        await super.ngOnInit();
        this.initSections([
            { sectionKey: 'batchEvaluation', sectionName: 'Batch Evaluation', isExpanded: true },
            { sectionKey: 'evaluationMetrics', sectionName: 'Evaluation Metrics', isExpanded: true },
            { sectionKey: 'systemMetadata', sectionName: 'System Metadata', isExpanded: false }
        ]);
    }
}

