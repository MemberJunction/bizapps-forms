import { Component } from '@angular/core';
import { mjBizAppsFormsFormInterviewEntity } from '@mj-biz-apps/forms-entities';
import { RegisterClass } from '@memberjunction/global';
import { BaseFormComponent } from '@memberjunction/ng-base-forms';

@RegisterClass(BaseFormComponent, 'MJ_BizApps_Forms: Form Interviews') // Tell MemberJunction about this class
@Component({
    standalone: false,
    selector: 'gen-mjbizappsformsforminterview-form',
    templateUrl: './mjbizappsformsforminterview.form.component.html'
})
export class mjBizAppsFormsFormInterviewFormComponent extends BaseFormComponent {
    public record!: mjBizAppsFormsFormInterviewEntity;

    override async ngOnInit() {
        await super.ngOnInit();
        this.initSections([
            { sectionKey: 'studyRelationships', sectionName: 'Study Relationships', isExpanded: true },
            { sectionKey: 'interviewInformation', sectionName: 'Interview Information', isExpanded: true },
            { sectionKey: 'executionDataMetrics', sectionName: 'Execution Data & Metrics', isExpanded: true },
            { sectionKey: 'timeline', sectionName: 'Timeline', isExpanded: true },
            { sectionKey: 'systemMetadata', sectionName: 'System Metadata', isExpanded: false }
        ]);
    }
}

