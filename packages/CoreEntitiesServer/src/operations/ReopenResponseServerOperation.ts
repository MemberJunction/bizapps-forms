/**
 * `Forms.ReopenResponse` — the server body of the CodeGen-emitted `FormsReopenResponseOperation`
 * (identified-respondents plan Task A4): the owner of a submitted (`Complete`) response asks to edit it while
 * its distribution is open.
 *
 * `Authorize` binds the caller's magic-link session to the slug's link (`authorizeRespondent`),
 * like `Forms.SaveResponse`; `InternalExecute` validates the slug and response id, delegates to
 * `FormSubmissionEngine.ReopenResponse`, and maps the outcome. A refusal (not the owner, not
 * submitted, the distribution closed) returns `Success: false` with one fixed message.
 */
import {
  BaseRemotableOperation,
  type IMetadataProvider,
  type RemoteOpResult,
  type RemoteOpServerContext,
  type UserInfo,
} from '@memberjunction/core';
import { RegisterClass } from '@memberjunction/global';
import {
  FormsReopenResponseOperation,
  type FormsReopenResponseInput,
  type FormsReopenResponseOutput,
} from '@mj-biz-apps/forms-entities';
import { FormSubmissionEngine, REOPEN_REFUSED_MESSAGE } from '../engines/FormSubmissionEngine.js';
import { requireDatabaseProvider } from '../shared/database-provider.js';
import { requireTextInput } from './operation-input.js';
import { authorizeRespondent, readProviderOf } from './respondent-authorization.js';
import { respondentCallerFromRequest } from './respondent-request.js';

@RegisterClass(BaseRemotableOperation, 'Forms.ReopenResponse')
export class ReopenResponseServerOperation extends FormsReopenResponseOperation {
  /**
   * A respondent reaches this through a magic-link session, which MJ 6.3 refuses for any operation
   * that does not opt in. Safe to opt in because `Authorize` binds the session's scope to the link
   * (`authorizeRespondent`), which is what MJ asks of an operation that does.
   */
  public override readonly AllowScopeLimitedPrincipals = true;

  /** The request's provider, for `Authorize` — see `GetRespondentFormServerOperation`. */
  private requestProvider: IMetadataProvider | undefined;

  public override async ExecuteServer(
    input: FormsReopenResponseInput,
    context: RemoteOpServerContext,
  ): Promise<RemoteOpResult<FormsReopenResponseOutput>> {
    this.requestProvider = context.provider;
    return super.ExecuteServer(input, context);
  }

  protected override async Authorize(input: FormsReopenResponseInput, user: UserInfo): Promise<boolean> {
    return authorizeRespondent(this.OperationKey, input?.Slug, user, readProviderOf(this.requestProvider));
  }

  protected override async InternalExecute(
    input: FormsReopenResponseInput,
    provider: IMetadataProvider,
    user: UserInfo,
  ): Promise<FormsReopenResponseOutput> {
    const key = this.OperationKey;
    const slug = requireTextInput(input?.Slug, 'Slug', key);
    const responseId = requireTextInput(input?.ResponseID, 'ResponseID', key);
    const database = requireDatabaseProvider(provider, key);
    const result = await FormSubmissionEngine.Instance.ReopenResponse(
      {
        distributionSlug: slug,
        responseId,
        caller: respondentCallerFromRequest(),
      },
      database,
      user,
    );
    return {
      Success: result.success,
      SubmissionRevision: result.success ? (result.submissionRevision ?? 1) : null,
      Message: result.success ? null : (result.message ?? REOPEN_REFUSED_MESSAGE),
    };
  }
}

/** Anti-tree-shake anchor: `LoadBizAppsFormsServer()` calls it so `@RegisterClass` above is kept. */
export function LoadReopenResponseOperation(): void {
  // intentionally empty
}
