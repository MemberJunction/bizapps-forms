import { Component } from '@angular/core';
import { mjBizAppsFormsFormExperimentEntity } from '@mj-biz-apps/forms-entities';
import { RegisterClass } from '@memberjunction/global';
import { BaseFormComponent } from '@memberjunction/ng-base-forms';
import {  } from "@memberjunction/ng-entity-viewer"

@RegisterClass(BaseFormComponent, 'MJ_BizApps_Forms: Form Experiments') // Tell MemberJunction about this class
@Component({
    standalone: false,
    selector: 'gen-mjbizappsformsformexperiment-form',
    templateUrl: './mjbizappsformsformexperiment.form.component.html'
})
export class mjBizAppsFormsFormExperimentFormComponent extends BaseFormComponent {
    public record!: mjBizAppsFormsFormExperimentEntity;

    override async ngOnInit() {
        await super.ngOnInit();
        this.initSections([
            { sectionKey: 'relationships', sectionName: 'Relationships', isExpanded: true },
            { sectionKey: 'experimentDetails', sectionName: 'Experiment Details', isExpanded: true },
            { sectionKey: 'configurationRules', sectionName: 'Configuration & Rules', isExpanded: true },
            { sectionKey: 'systemMetadata', sectionName: 'System Metadata', isExpanded: false },
            { sectionKey: 'mJBizAppsFormsFormRenderProofs', sectionName: 'Form Render Proofs', isExpanded: false }
        ]);
    }
}

