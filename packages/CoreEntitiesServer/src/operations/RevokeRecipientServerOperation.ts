/**
 * `Forms.RevokeRecipient` — the server body of the CodeGen-emitted `FormsRevokeRecipientOperation`
 * (identified-respondents plan Task A5). Revokes a recipient's personal magic-link invite, clears their token and
 * marks the recipient `Revoked` in the same unit of work.
 */
import { BaseRemotableOperation, type IMetadataProvider, type UserInfo } from '@memberjunction/core';
import { RegisterClass } from '@memberjunction/global';
import {
  FormsRevokeRecipientOperation,
  type FormsRecipientVerbInput,
  type FormsRevokeRecipientOutput,
} from '@mj-biz-apps/forms-entities';
import { FormDistributionEngine } from '../engines/FormDistributionEngine.js';
import { requireDatabaseProvider } from '../shared/database-provider.js';
import { authorizeDistributionAuthoring } from './form-authoring-authorization.js';
import { requireTextInput } from './operation-input.js';

@RegisterClass(BaseRemotableOperation, 'Forms.RevokeRecipient')
export class RevokeRecipientServerOperation extends FormsRevokeRecipientOperation {
  protected override async Authorize(_input: FormsRecipientVerbInput, user: UserInfo): Promise<boolean> {
    return authorizeDistributionAuthoring(this.OperationKey, user, ['CanUpdate']);
  }

  protected override async InternalExecute(
    input: FormsRecipientVerbInput,
    provider: IMetadataProvider,
    user: UserInfo,
  ): Promise<FormsRevokeRecipientOutput> {
    const key = this.OperationKey;
    const raw = input as unknown as Record<string, unknown> | undefined;
    const recipientId = requireTextInput(raw?.RecipientID ?? raw?.recipientId, 'RecipientID', key);
    const database = requireDatabaseProvider(provider, key);
    const result = await FormDistributionEngine.Instance.RevokeRecipient({ recipientId }, database, user);
    return { RecipientID: result.recipientId, Status: result.status };
  }
}

/** Anti-tree-shake anchor: `LoadBizAppsFormsServer()` calls it so `@RegisterClass` above is kept. */
export function LoadRevokeRecipientOperation(): void {
  // intentionally empty
}
