import { Component } from '@angular/core';
import { mjBizAppsFormsFormStudyParticipantEntity } from '@mj-biz-apps/forms-entities';
import { RegisterClass } from '@memberjunction/global';
import { BaseFormComponent } from '@memberjunction/ng-base-forms';
import {  } from "@memberjunction/ng-entity-viewer"

@RegisterClass(BaseFormComponent, 'MJ_BizApps_Forms: Form Study Participants') // Tell MemberJunction about this class
@Component({
    standalone: false,
    selector: 'gen-mjbizappsformsformstudyparticipant-form',
    templateUrl: './mjbizappsformsformstudyparticipant.form.component.html'
})
export class mjBizAppsFormsFormStudyParticipantFormComponent extends BaseFormComponent {
    public record!: mjBizAppsFormsFormStudyParticipantEntity;

    override async ngOnInit() {
        await super.ngOnInit();
        this.initSections([
            { sectionKey: 'studyRelationships', sectionName: 'Study Relationships', isExpanded: true },
            { sectionKey: 'participantInformation', sectionName: 'Participant Information', isExpanded: true },
            { sectionKey: 'recordDigestArtifacts', sectionName: 'Record Digest & Artifacts', isExpanded: true },
            { sectionKey: 'systemMetadata', sectionName: 'System Metadata', isExpanded: false },
            { sectionKey: 'mJBizAppsFormsFormInterviews', sectionName: 'Form Interviews', isExpanded: false }
        ]);
    }
}

