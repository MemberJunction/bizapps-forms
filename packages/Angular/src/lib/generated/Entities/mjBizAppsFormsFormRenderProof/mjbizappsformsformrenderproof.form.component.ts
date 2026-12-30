import { Component } from '@angular/core';
import { mjBizAppsFormsFormRenderProofEntity } from '@mj-biz-apps/forms-entities';
import { RegisterClass } from '@memberjunction/global';
import { BaseFormComponent } from '@memberjunction/ng-base-forms';

@RegisterClass(BaseFormComponent, 'MJ_BizApps_Forms: Form Render Proofs') // Tell MemberJunction about this class
@Component({
    standalone: false,
    selector: 'gen-mjbizappsformsformrenderproof-form',
    templateUrl: './mjbizappsformsformrenderproof.form.component.html'
})
export class mjBizAppsFormsFormRenderProofFormComponent extends BaseFormComponent {
    public record!: mjBizAppsFormsFormRenderProofEntity;

    override async ngOnInit() {
        await super.ngOnInit();
        this.initSections([
            { sectionKey: 'formConfiguration', sectionName: 'Form Configuration', isExpanded: true },
            { sectionKey: 'splitTestDetails', sectionName: 'Split Test Details', isExpanded: true },
            { sectionKey: 'respondentInformation', sectionName: 'Respondent Information', isExpanded: true },
            { sectionKey: 'proofAndSecurity', sectionName: 'Proof and Security', isExpanded: true },
            { sectionKey: 'timelineAndStatus', sectionName: 'Timeline and Status', isExpanded: true },
            { sectionKey: 'systemMetadata', sectionName: 'System Metadata', isExpanded: false }
        ]);
    }
}

