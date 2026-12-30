import { Component } from '@angular/core';
import { mjBizAppsFormsFormStudyEntity } from '@mj-biz-apps/forms-entities';
import { RegisterClass } from '@memberjunction/global';
import { BaseFormComponent } from '@memberjunction/ng-base-forms';
import {  } from "@memberjunction/ng-entity-viewer"

@RegisterClass(BaseFormComponent, 'MJ_BizApps_Forms: Form Studies') // Tell MemberJunction about this class
@Component({
    standalone: false,
    selector: 'gen-mjbizappsformsformstudy-form',
    templateUrl: './mjbizappsformsformstudy.form.component.html'
})
export class mjBizAppsFormsFormStudyFormComponent extends BaseFormComponent {
    public record!: mjBizAppsFormsFormStudyEntity;

    override async ngOnInit() {
        await super.ngOnInit();
        this.initSections([
            { sectionKey: 'studyDetails', sectionName: 'Study Details', isExpanded: true },
            { sectionKey: 'configurationAndControls', sectionName: 'Configuration and Controls', isExpanded: true },
            { sectionKey: 'budgetAndFinancials', sectionName: 'Budget and Financials', isExpanded: true },
            { sectionKey: 'systemMetadata', sectionName: 'System Metadata', isExpanded: false },
            { sectionKey: 'mJBizAppsFormsFormStudyParticipants', sectionName: 'Form Study Participants', isExpanded: false },
            { sectionKey: 'mJBizAppsFormsFormInterviews', sectionName: 'Form Interviews', isExpanded: false },
            { sectionKey: 'mJBizAppsFormsFormStudyCalibrations', sectionName: 'Form Study Calibrations', isExpanded: false },
            { sectionKey: 'mJBizAppsFormsFormStudyArms', sectionName: 'Form Study Arms', isExpanded: false },
            { sectionKey: 'mJBizAppsFormsFormStudyAnalyses', sectionName: 'Form Study Analyses', isExpanded: false }
        ]);
    }
}

