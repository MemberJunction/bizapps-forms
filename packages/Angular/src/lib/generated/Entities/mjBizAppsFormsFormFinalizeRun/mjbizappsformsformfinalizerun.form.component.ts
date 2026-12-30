import { Component } from '@angular/core';
import { mjBizAppsFormsFormFinalizeRunEntity } from '@mj-biz-apps/forms-entities';
import { RegisterClass } from '@memberjunction/global';
import { BaseFormComponent } from '@memberjunction/ng-base-forms';

@RegisterClass(BaseFormComponent, 'MJ_BizApps_Forms: Form Finalize Runs') // Tell MemberJunction about this class
@Component({
    standalone: false,
    selector: 'gen-mjbizappsformsformfinalizerun-form',
    templateUrl: './mjbizappsformsformfinalizerun.form.component.html'
})
export class mjBizAppsFormsFormFinalizeRunFormComponent extends BaseFormComponent {
    public record!: mjBizAppsFormsFormFinalizeRunEntity;

    override async ngOnInit() {
        await super.ngOnInit();
        this.initSections([
            { sectionKey: 'runDetails', sectionName: 'Run Details', isExpanded: true },
            { sectionKey: 'executionScheduling', sectionName: 'Execution & Scheduling', isExpanded: true },
            { sectionKey: 'payloadData', sectionName: 'Payload Data', isExpanded: true },
            { sectionKey: 'systemMetadata', sectionName: 'System Metadata', isExpanded: false }
        ]);
    }
}

