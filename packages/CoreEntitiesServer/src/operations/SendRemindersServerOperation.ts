/**
 * `Forms.SendReminders` — the server body of the CodeGen-emitted `FormsSendRemindersOperation`
 * (identified-respondents plan Task A5). Atomically claims due non-responders on an open Email distribution and
 * sends reminder emails reusing each recipient's personal link.
 */
import { BaseRemotableOperation, type IMetadataProvider, type UserInfo } from '@memberjunction/core';
import { RegisterClass } from '@memberjunction/global';
import {
  FormsSendRemindersOperation,
  type FormsSendRemindersInput,
  type FormsSendRemindersOutput,
} from '@mj-biz-apps/forms-entities';
import { FormDistributionEngine } from '../engines/FormDistributionEngine.js';
import { requireDatabaseProvider } from '../shared/database-provider.js';
import { authorizeDistributionAuthoring } from './form-authoring-authorization.js';
import { requireTextInput } from './operation-input.js';

@RegisterClass(BaseRemotableOperation, 'Forms.SendReminders')
export class SendRemindersServerOperation extends FormsSendRemindersOperation {
  protected override async Authorize(_input: FormsSendRemindersInput, user: UserInfo): Promise<boolean> {
    return authorizeDistributionAuthoring(this.OperationKey, user, ['CanUpdate']);
  }

  protected override async InternalExecute(
    input: FormsSendRemindersInput,
    provider: IMetadataProvider,
    user: UserInfo,
  ): Promise<FormsSendRemindersOutput> {
    const key = this.OperationKey;
    const raw = input as unknown as Record<string, unknown> | undefined;
    const distributionId = requireTextInput(
      raw?.FormDistributionID ?? raw?.distributionId,
      'FormDistributionID',
      key,
    );
    const database = requireDatabaseProvider(provider, key);
    const result = await FormDistributionEngine.Instance.SendReminders({ distributionId }, database, user);
    return { Sent: result.sent, LinkOnly: result.linkOnly, Failed: result.failed.length };
  }
}

/** Anti-tree-shake anchor: `LoadBizAppsFormsServer()` calls it so `@RegisterClass` above is kept. */
export function LoadSendRemindersOperation(): void {
  // intentionally empty
}
