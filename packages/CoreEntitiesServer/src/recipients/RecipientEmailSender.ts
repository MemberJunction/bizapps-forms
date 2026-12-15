/**
 * Invitation and reminder email delivery for `FormDistributionRecipient` rows, patterned on
 * `CommunicationEngineConfirmationEmailSender` (identified-respondents plan Task A5).
 *
 * Env vars:
 *  - `FORMS_EMAIL_PROVIDER`      CommunicationProvider metadata Name (e.g. "SendGrid"). Unset => local log-only skip.
 *  - `FORMS_EMAIL_MESSAGE_TYPE`  Provider message-type Name. Default "Email".
 *  - `FORMS_EMAIL_FROM`          From address (required when `FORMS_EMAIL_PROVIDER` is set).
 *  - `FORMS_EMAIL_FROM_NAME`     Optional friendly From display name.
 *
 * When `FORMS_EMAIL_PROVIDER` is unset (the local development case), `send()` logs the recipient id
 * and a redacted link via `LogStatus` and returns `{ delivered: false, skipped: true }`: callers still
 * mint and record the invite, mark `Invited`, and return the copyable personal links without
 * recording a `LastSendError`. When a provider IS configured (or an injected sender is active) and
 * delivery fails, `{ delivered: false }` is returned with the error in `detail` so the caller
 * records `LastSendError` and the recipient is re-claimed on the next send.
 */
import { LogError, LogStatus, type UserInfo } from '@memberjunction/core';
import { GetGlobalObjectStore } from '@memberjunction/global';
import type { RecipientSendClaimKind } from './recipient-invites.js';

/** Default communication message type when `FORMS_EMAIL_MESSAGE_TYPE` is unset. */
export const DEFAULT_RECIPIENT_EMAIL_MESSAGE_TYPE = 'Email';

/** Deployment config selecting which configured `CommunicationProvider` record to send through. */
export interface RecipientEmailConfig {  // case-violation-ok-legacy-back-compat: Legacy exported type contract (>14d) — renaming breaks consumers
  /** CommunicationProvider metadata Name (`FORMS_EMAIL_PROVIDER`). Unset => local log-only skip. */
  providerName: string | undefined;
  /** Provider message-type Name (`FORMS_EMAIL_MESSAGE_TYPE`, default "Email"). */
  messageTypeName: string;
  /** From address (`FORMS_EMAIL_FROM`). */
  fromAddress: string | undefined;
  /** Optional friendly From display name (`FORMS_EMAIL_FROM_NAME`). */
  fromName?: string;
}

/** Read the recipient-email deployment config from environment variables. */
export function readRecipientEmailConfig(env: NodeJS.ProcessEnv = process.env): RecipientEmailConfig {  // case-violation-ok-legacy-back-compat: Legacy public API (>14d) — preserved for backwards compatibility
  return {
    providerName: env.FORMS_EMAIL_PROVIDER?.trim() || undefined,
    messageTypeName: env.FORMS_EMAIL_MESSAGE_TYPE?.trim() || DEFAULT_RECIPIENT_EMAIL_MESSAGE_TYPE,
    fromAddress: env.FORMS_EMAIL_FROM?.trim() || undefined,
    fromName: env.FORMS_EMAIL_FROM_NAME?.trim() || undefined,
  };
}

/** One invitation or reminder email to send to a recipient. */
export interface RecipientEmail {  // case-violation-ok-legacy-back-compat: Legacy exported type contract (>14d) — renaming breaks consumers
  readonly kind: RecipientSendClaimKind;
  readonly recipientId: string;
  readonly to: string;
  readonly recipientName?: string | null;
  readonly formName: string;
  readonly url: string;
  readonly subject: string;
  readonly body: string;
  readonly htmlBody?: string;
}

/** Outcome of sending one recipient email. */
export interface RecipientEmailResult {  // case-violation-ok-legacy-back-compat: Legacy exported type contract (>14d) — renaming breaks consumers
  /** True when handed off to a configured communication provider. */
  readonly delivered: boolean;
  /** True when no provider is configured (`FORMS_EMAIL_PROVIDER` unset): logged locally, not an error. */
  readonly skipped?: boolean;
  /** Human-readable status or error message (written to `LastSendError` when `!delivered && !skipped`). */
  readonly detail: string;
}

/** Pluggable recipient email sender seam. */
export interface IRecipientEmailSender {  // case-violation-ok-legacy-back-compat: Legacy exported type contract (>14d) — renaming breaks consumers
  send(email: RecipientEmail): Promise<RecipientEmailResult>;
}

/** Message shape expected by MJ's `CommunicationEngine.SendSingleMessage`. */
export interface RecipientCommunicationMessage {
  From: string;
  FromName?: string;
  To: string;
  Subject: string;
  Body: string;
  HTMLBody: string;
}

/** Minimal `CommunicationEngine` surface this sender depends on — lets tests inject a stub with no `any`. */
export interface RecipientEmailEngine {
  Config(forceRefresh?: boolean, contextUser?: UserInfo): Promise<void>;
  SendSingleMessage(
    providerName: string,
    providerMessageTypeName: string,
    message: RecipientCommunicationMessage,
  ): Promise<{ Success: boolean; Error: string }>;
}

/**
 * Recipient email sender backed by MJ's `CommunicationEngine` when `FORMS_EMAIL_PROVIDER` is set,
 * and falling back to local `LogStatus` logging when unset.
 */
export class RecipientEmailSender implements IRecipientEmailSender {
  private readonly fixedConfig: RecipientEmailConfig | undefined;
  private readonly contextUser: UserInfo | undefined;
  private readonly engine: RecipientEmailEngine | undefined;

  constructor(options: {
    config?: RecipientEmailConfig;
    contextUser?: UserInfo;
    engine?: RecipientEmailEngine;
  } = {}) {
    this.fixedConfig = options.config;
    this.contextUser = options.contextUser;
    this.engine = options.engine;
  }

  public async send(email: RecipientEmail): Promise<RecipientEmailResult> {
    const config = this.fixedConfig ?? readRecipientEmailConfig();
    if (!config.providerName) {
      LogStatus(
        `[Forms: Recipient Email] (${email.kind}) for recipient ${email.recipientId} — no communication provider configured; personal link: ${redactPersonalLinkUrl(email.url)}`,
      );
      return {
        delivered: false,
        skipped: true,
        detail: 'No communication provider configured; personal link logged locally.',
      };
    }
    if (!config.fromAddress) {
      const detail = 'No From address configured (FORMS_EMAIL_FROM is unset).';
      LogError(`[Forms: Recipient Email] (${email.kind}) to "${email.to}" failed: ${detail}`);
      return { delivered: false, detail };
    }
    return this.trySend(email, config, config.providerName, config.fromAddress);
  }

  private async trySend(
    email: RecipientEmail,
    config: RecipientEmailConfig,
    providerName: string,
    fromAddress: string,
  ): Promise<RecipientEmailResult> {
    const engine = this.engine ?? resolveGlobalCommunicationEngine();
    if (!engine) {
      const detail = 'CommunicationEngine is not available in this process.';
      LogError(`[Forms: Recipient Email] (${email.kind}) to "${email.to}" failed: ${detail}`);
      return { delivered: false, detail };
    }
    try {
      await engine.Config(false, this.contextUser);
      const result = await engine.SendSingleMessage(
        providerName,
        config.messageTypeName,
        this.buildMessage(email, config, fromAddress),
      );
      if (result.Success) {
        LogStatus(`[Forms: Recipient Email] (${email.kind}) sent to "${email.to}" via ${providerName}.`);
        return { delivered: true, detail: `Sent via ${providerName}.` };
      }
      const detail = `Communication provider "${providerName}" reported failure: ${result.Error}`;
      LogError(`[Forms: Recipient Email] (${email.kind}) to "${email.to}" failed: ${detail}`);
      return { delivered: false, detail };
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      const detail = `Communication engine unavailable/misconfigured: ${reason}`;
      LogError(`[Forms: Recipient Email] (${email.kind}) to "${email.to}" failed: ${detail}`);
      return { delivered: false, detail };
    }
  }

  private buildMessage(
    email: RecipientEmail,
    config: RecipientEmailConfig,
    fromAddress: string,
  ): RecipientCommunicationMessage {
    const message: RecipientCommunicationMessage = {
      From: fromAddress,
      To: email.to,
      Subject: email.subject,
      Body: email.body,
      HTMLBody: email.htmlBody ?? email.body,
    };
    if (config.fromName) {
      message.FromName = config.fromName;
    }
    return message;
  }
}

function resolveGlobalCommunicationEngine(): RecipientEmailEngine | undefined {
  const store = GetGlobalObjectStore();
  const candidate = store?.['___SINGLETON__CommunicationEngine'];
  if (
    candidate &&
    typeof candidate === 'object' &&
    'Config' in candidate &&
    typeof (candidate as { Config?: unknown }).Config === 'function' &&
    'SendSingleMessage' in candidate &&
    typeof (candidate as { SendSingleMessage?: unknown }).SendSingleMessage === 'function'
  ) {
    return candidate as RecipientEmailEngine;
  }
  return undefined;
}

let activeRecipientEmailSender: IRecipientEmailSender = new RecipientEmailSender();

/** Replace the active recipient email sender (used by server bootstrap or tests). */
export function setRecipientEmailSender(sender: IRecipientEmailSender): void {  // case-violation-ok-legacy-back-compat: Legacy public API (>14d) — preserved for backwards compatibility
  activeRecipientEmailSender = sender;
}

/** The currently installed recipient email sender. */
export function getRecipientEmailSender(): IRecipientEmailSender {  // case-violation-ok-legacy-back-compat: Legacy public API (>14d) — preserved for backwards compatibility
  return activeRecipientEmailSender;
}

/** Reset the recipient email sender back to the default `RecipientEmailSender` for tests. */
export function resetRecipientEmailSenderForTests(): void {  // case-violation-ok-legacy-back-compat: Legacy public API (>14d) — preserved for backwards compatibility
  activeRecipientEmailSender = new RecipientEmailSender();
}

/** Redact the bearer token segment of a personal respondent URL before writing to logs. */
function redactPersonalLinkUrl(url: string): string {
  if (/\/i\//.test(url)) {
    return url.replace(/(\/i\/)[^/?#]+/, '$1…');
  }
  const byLastSegment = url.replace(/\/[^/?#]+(?=([?#].*)?$)/, '/…');
  return byLastSegment !== url ? byLastSegment : '…';
}

/** Compose an invitation or reminder email for a recipient. */
export function composeRecipientEmail(args: {  // case-violation-ok-legacy-back-compat: Legacy public API (>14d) — preserved for backwards compatibility
  kind: RecipientSendClaimKind;
  recipientId: string;
  email: string;
  name?: string | null;
  formName: string;
  url: string;
}): RecipientEmail {
  const greeting = args.name?.trim() ? `Hello ${args.name.trim()},` : 'Hello,';
  const subject =
    args.kind === 'reminder'
      ? `Reminder: ${args.formName}`
      : `Invitation: ${args.formName}`;
  const intro =
    args.kind === 'reminder'
      ? `This is a reminder to complete "${args.formName}".`
      : `You are invited to complete "${args.formName}".`;
  const body = `${greeting}\n\n${intro}\n\nOpen your personal link to begin or continue:\n${args.url}\n`;
  return {
    kind: args.kind,
    recipientId: args.recipientId,
    to: args.email,
    recipientName: args.name ?? null,
    formName: args.formName,
    url: args.url,
    subject,
    body,
  };
}
