import { Component } from '@angular/core';
import { mjBizAppsFormsFormStudyArmEntity } from '@mj-biz-apps/forms-entities';
import { RegisterClass } from '@memberjunction/global';
import { BaseFormComponent } from '@memberjunction/ng-base-forms';
import {  } from "@memberjunction/ng-entity-viewer"

@RegisterClass(BaseFormComponent, 'MJ_BizApps_Forms: Form Study Arms') // Tell MemberJunction about this class
@Component({
    standalone: false,
    selector: 'gen-mjbizappsformsformstudyarm-form',
    templateUrl: './mjbizappsformsformstudyarm.form.component.html'
})
export class mjBizAppsFormsFormStudyArmFormComponent extends BaseFormComponent {
    public record!: mjBizAppsFormsFormStudyArmEntity;

    override async ngOnInit() {
        await super.ngOnInit();
        this.initSections([
            { sectionKey: 'studyRelationships', sectionName: 'Study Relationships', isExpanded: true },
            { sectionKey: 'armConfiguration', sectionName: 'Arm Configuration', isExpanded: true },
            { sectionKey: 'systemMetadata', sectionName: 'System Metadata', isExpanded: false },
            { sectionKey: 'mJBizAppsFormsFormInterviews', sectionName: 'Form Interviews', isExpanded: false }
        ]);
    }
}

