/**
 * `Forms.AddRecipients` — the server body of the CodeGen-emitted `FormsAddRecipientsOperation`
 * (identified-respondents plan Task A5). Adds recipients to a distribution row by row; duplicate email addresses
 * on the distribution count as skipped.
 */
import { BaseRemotableOperation, type IMetadataProvider, type UserInfo } from '@memberjunction/core';
import { RegisterClass } from '@memberjunction/global';
import {
  FormsAddRecipientsOperation,
  type FormsAddRecipientsInput,
  type FormsAddRecipientsOutput,
} from '@mj-biz-apps/forms-entities';
import { FormDistributionEngine } from '../engines/FormDistributionEngine.js';
import type { AddRecipientEntry } from '../recipients/recipient-invites.js';
import { requireDatabaseProvider } from '../shared/database-provider.js';
import { authorizeDistributionAuthoring } from './form-authoring-authorization.js';
import { optionalTextInput, requireTextInput } from './operation-input.js';

@RegisterClass(BaseRemotableOperation, 'Forms.AddRecipients')
export class AddRecipientsServerOperation extends FormsAddRecipientsOperation {
  protected override async Authorize(_input: FormsAddRecipientsInput, user: UserInfo): Promise<boolean> {
    return authorizeDistributionAuthoring(this.OperationKey, user, ['CanUpdate']);
  }

  protected override async InternalExecute(
    input: FormsAddRecipientsInput,
    provider: IMetadataProvider,
    user: UserInfo,
  ): Promise<FormsAddRecipientsOutput> {
    const key = this.OperationKey;
    const raw = input as unknown as Record<string, unknown> | undefined;
    const distributionId = requireTextInput(
      raw?.FormDistributionID ?? raw?.distributionId,
      'FormDistributionID',
      key,
    );
    const rawList = raw?.Recipients ?? raw?.recipients;
    if (!Array.isArray(rawList)) {
      throw new Error(`${key}: Recipients must be an array.`);
    }
    const recipients: AddRecipientEntry[] = rawList.map((item, idx) => {
      const rec = (item ?? {}) as Record<string, unknown>;
      return {
        email: requireTextInput(rec.Email ?? rec.email, `Recipients[${idx}].Email`, key),
        name: optionalTextInput(rec.Name ?? rec.name, `Recipients[${idx}].Name`, key) ?? null,
        personId: optionalTextInput(rec.PersonID ?? rec.personId, `Recipients[${idx}].PersonID`, key) ?? null,
        externalKey: optionalTextInput(rec.ExternalKey ?? rec.externalKey, `Recipients[${idx}].ExternalKey`, key) ?? null,
      };
    });
    const database = requireDatabaseProvider(provider, key);
    const result = await FormDistributionEngine.Instance.AddRecipients({ distributionId, recipients }, database, user);
    return { Added: result.added, Skipped: result.skipped };
  }
}

/** Anti-tree-shake anchor: `LoadBizAppsFormsServer()` calls it so `@RegisterClass` above is kept. */
export function LoadAddRecipientsOperation(): void {
  // intentionally empty
}
