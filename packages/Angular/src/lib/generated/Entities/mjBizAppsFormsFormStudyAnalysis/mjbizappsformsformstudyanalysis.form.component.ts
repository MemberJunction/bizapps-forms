import { Component } from '@angular/core';
import { mjBizAppsFormsFormStudyAnalysisEntity } from '@mj-biz-apps/forms-entities';
import { RegisterClass } from '@memberjunction/global';
import { BaseFormComponent } from '@memberjunction/ng-base-forms';

@RegisterClass(BaseFormComponent, 'MJ_BizApps_Forms: Form Study Analyses') // Tell MemberJunction about this class
@Component({
    standalone: false,
    selector: 'gen-mjbizappsformsformstudyanalysis-form',
    templateUrl: './mjbizappsformsformstudyanalysis.form.component.html'
})
export class mjBizAppsFormsFormStudyAnalysisFormComponent extends BaseFormComponent {
    public record!: mjBizAppsFormsFormStudyAnalysisEntity;

    override async ngOnInit() {
        await super.ngOnInit();
        this.initSections([
            { sectionKey: 'analysisConfiguration', sectionName: 'Analysis Configuration', isExpanded: true },
            { sectionKey: 'statisticalResults', sectionName: 'Statistical Results', isExpanded: true },
            { sectionKey: 'reportData', sectionName: 'Report Data', isExpanded: true },
            { sectionKey: 'systemMetadata', sectionName: 'System Metadata', isExpanded: false }
        ]);
    }
}

