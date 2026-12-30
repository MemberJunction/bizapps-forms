import { Component } from '@angular/core';
import { mjBizAppsFormsFormStudyCalibrationEntity } from '@mj-biz-apps/forms-entities';
import { RegisterClass } from '@memberjunction/global';
import { BaseFormComponent } from '@memberjunction/ng-base-forms';

@RegisterClass(BaseFormComponent, 'MJ_BizApps_Forms: Form Study Calibrations') // Tell MemberJunction about this class
@Component({
    standalone: false,
    selector: 'gen-mjbizappsformsformstudycalibration-form',
    templateUrl: './mjbizappsformsformstudycalibration.form.component.html'
})
export class mjBizAppsFormsFormStudyCalibrationFormComponent extends BaseFormComponent {
    public record!: mjBizAppsFormsFormStudyCalibrationEntity;

    override async ngOnInit() {
        await super.ngOnInit();
        this.initSections([
            { sectionKey: 'calibrationDetails', sectionName: 'Calibration Details', isExpanded: true },
            { sectionKey: 'performanceMetrics', sectionName: 'Performance Metrics', isExpanded: true },
            { sectionKey: 'reportsAndData', sectionName: 'Reports and Data', isExpanded: true },
            { sectionKey: 'systemMetadata', sectionName: 'System Metadata', isExpanded: false }
        ]);
    }
}

