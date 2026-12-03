/**
 * `Forms.SendInvitations` — the server body of the CodeGen-emitted `FormsSendInvitationsOperation`
 * (identified-respondents plan Task A5). Claims due recipients, mints and records each personal invite before
 * sending, and delivers invitation emails after commit.
 */
import { BaseRemotableOperation, type IMetadataProvider, type UserInfo } from '@memberjunction/core';
import { RegisterClass } from '@memberjunction/global';
import {
  FormsSendInvitationsOperation,
  type FormsSendInvitationsInput,
  type FormsSendInvitationsOutput,
} from '@mj-biz-apps/forms-entities';
import { FormDistributionEngine } from '../engines/FormDistributionEngine.js';
import { requireDatabaseProvider } from '../shared/database-provider.js';
import { authorizeDistributionAuthoring } from './form-authoring-authorization.js';
import { requireTextInput } from './operation-input.js';

@RegisterClass(BaseRemotableOperation, 'Forms.SendInvitations')
export class SendInvitationsServerOperation extends FormsSendInvitationsOperation {
  protected override async Authorize(_input: FormsSendInvitationsInput, user: UserInfo): Promise<boolean> {
    return authorizeDistributionAuthoring(this.OperationKey, user, ['CanUpdate']);
  }

  protected override async InternalExecute(
    input: FormsSendInvitationsInput,
    provider: IMetadataProvider,
    user: UserInfo,
  ): Promise<FormsSendInvitationsOutput> {
    const key = this.OperationKey;
    const raw = input as unknown as Record<string, unknown> | undefined;
    const distributionId = requireTextInput(
      raw?.FormDistributionID ?? raw?.distributionId,
      'FormDistributionID',
      key,
    );
    const rawIds = raw?.RecipientIDs ?? raw?.recipientIds;
    let recipientIds: string[] | undefined;
    if (rawIds !== undefined && rawIds !== null) {
      if (!Array.isArray(rawIds)) {
        throw new Error(`${key}: RecipientIDs must be an array of IDs when given.`);
      }
      recipientIds = rawIds.map((id, idx) => requireTextInput(id, `RecipientIDs[${idx}]`, key));
    }
    const database = requireDatabaseProvider(provider, key);
    const result = await FormDistributionEngine.Instance.SendInvitations(
      { distributionId, recipientIds },
      database,
      user,
    );
    return {
      Sent: result.sent,
      LinkOnly: result.linkOnly,
      Failed: result.failed.map((f) => ({ RecipientID: f.recipientId, Email: f.email, Error: f.error })),
      Links: result.links.map((l) => ({ RecipientID: l.recipientId, URL: l.url })),
    };
  }
}

/** Anti-tree-shake anchor: `LoadBizAppsFormsServer()` calls it so `@RegisterClass` above is kept. */
export function LoadSendInvitationsOperation(): void {
  // intentionally empty
}
