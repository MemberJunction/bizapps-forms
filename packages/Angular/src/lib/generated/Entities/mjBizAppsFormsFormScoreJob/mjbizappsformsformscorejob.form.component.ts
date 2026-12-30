import { Component } from '@angular/core';
import { mjBizAppsFormsFormScoreJobEntity } from '@mj-biz-apps/forms-entities';
import { RegisterClass } from '@memberjunction/global';
import { BaseFormComponent } from '@memberjunction/ng-base-forms';

@RegisterClass(BaseFormComponent, 'MJ_BizApps_Forms: Form Score Jobs') // Tell MemberJunction about this class
@Component({
    standalone: false,
    selector: 'gen-mjbizappsformsformscorejob-form',
    templateUrl: './mjbizappsformsformscorejob.form.component.html'
})
export class mjBizAppsFormsFormScoreJobFormComponent extends BaseFormComponent {
    public record!: mjBizAppsFormsFormScoreJobEntity;

    override async ngOnInit() {
        await super.ngOnInit();
        this.initSections([
            { sectionKey: 'relatedRecords', sectionName: 'Related Records', isExpanded: true },
            { sectionKey: 'executionStatus', sectionName: 'Execution & Status', isExpanded: true },
            { sectionKey: 'scoringResults', sectionName: 'Scoring Results', isExpanded: true },
            { sectionKey: 'systemMetadata', sectionName: 'System Metadata', isExpanded: false }
        ]);
    }
}

