import { Component } from '@angular/core';
import { mjBizAppsFormsFormDistributionRecipientEntity } from '@mj-biz-apps/forms-entities';
import { RegisterClass } from '@memberjunction/global';
import { BaseFormComponent } from '@memberjunction/ng-base-forms';

@RegisterClass(BaseFormComponent, 'MJ_BizApps_Forms: Form Distribution Recipients') // Tell MemberJunction about this class
@Component({
    standalone: false,
    selector: 'gen-mjbizappsformsformdistributionrecipient-form',
    templateUrl: './mjbizappsformsformdistributionrecipient.form.component.html'
})
export class mjBizAppsFormsFormDistributionRecipientFormComponent extends BaseFormComponent {
    public record!: mjBizAppsFormsFormDistributionRecipientEntity;

    override async ngOnInit() {
        await super.ngOnInit();
        this.initSections([
            { sectionKey: 'details', sectionName: 'Details', isExpanded: true }
        ]);
    }
}

