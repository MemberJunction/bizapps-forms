/**
 * `RecipientEmailSender` — invitation and reminder delivery through MJ's `CommunicationEngine`
 * when `FORMS_EMAIL_PROVIDER` is configured, and local log-only skip when unset (identified-respondents plan Task A5).
 */
import { afterEach, describe, expect, it, vi } from 'vitest';

const { logStatus } = vi.hoisted(() => ({ logStatus: vi.fn() }));

vi.mock('@memberjunction/core', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@memberjunction/core')>()),
  LogStatus: logStatus,
}));

import {
  DEFAULT_RECIPIENT_EMAIL_MESSAGE_TYPE,
  RecipientEmailSender,
  composeRecipientEmail,
  readRecipientEmailConfig,
  type RecipientEmailConfig,
  type RecipientEmailEngine,
} from '../RecipientEmailSender.js';

afterEach(() => {
  logStatus.mockClear();
});

function fullConfig(overrides: Partial<RecipientEmailConfig> = {}): RecipientEmailConfig {
  return {
    providerName: 'SendGrid',
    messageTypeName: DEFAULT_RECIPIENT_EMAIL_MESSAGE_TYPE,
    fromAddress: 'surveys@example.org',
    fromName: 'Acme Surveys',
    ...overrides,
  };
}

describe('RecipientEmailSender', () => {
  it('sends via the configured provider + message type and reports delivered', async () => {
    const sent: { providerName: string; messageTypeName: string; to: string; subject: string; from: string }[] = [];
    const engine: RecipientEmailEngine = {
      Config: vi.fn(async () => undefined),
      SendSingleMessage: vi.fn(async (providerName, messageTypeName, message) => {
        sent.push({
          providerName,
          messageTypeName,
          to: message.To,
          subject: message.Subject,
          from: message.From,
        });
        return { Success: true, Error: '' };
      }),
    };
    const sender = new RecipientEmailSender({ config: fullConfig(), engine });
    const email = composeRecipientEmail({
      kind: 'invite',
      recipientId: 'recip-1',
      email: 'ada@example.org',
      name: 'Ada Lovelace',
      formName: 'Member Survey',
      url: 'https://forms.example.org/f/member-survey/i/tok-1',
    });

    const result = await sender.send(email);

    expect(result).toEqual({ delivered: true, detail: 'Sent via SendGrid.' });
    expect(sent).toEqual([
      {
        providerName: 'SendGrid',
        messageTypeName: 'Email',
        to: 'ada@example.org',
        subject: 'Invitation: Member Survey',
        from: 'surveys@example.org',
      },
    ]);
  });

  it('skips with skipped=true when no provider is configured (local case)', async () => {
    const engine: RecipientEmailEngine = {
      Config: vi.fn(async () => undefined),
      SendSingleMessage: vi.fn(async () => ({ Success: true, Error: '' })),
    };
    const sender = new RecipientEmailSender({ config: fullConfig({ providerName: undefined }), engine });
    const email = composeRecipientEmail({
      kind: 'reminder',
      recipientId: 'recip-1',
      email: 'ada@example.org',
      formName: 'Member Survey',
      url: 'https://forms.example.org/f/member-survey/i/tok-1',
    });

    const result = await sender.send(email);

    expect(result.delivered).toBe(false);
    expect(result.skipped).toBe(true);
    expect(engine.SendSingleMessage).not.toHaveBeenCalled();
  });

  it('with no provider configured the log line names the recipient and never contains the token', async () => {
    const engine: RecipientEmailEngine = {
      Config: vi.fn(async () => undefined),
      SendSingleMessage: vi.fn(async () => ({ Success: true, Error: '' })),
    };
    const sender = new RecipientEmailSender({ config: fullConfig({ providerName: undefined }), engine });
    const rawToken = 'secret-personal-token-42';
    const email = composeRecipientEmail({
      kind: 'invite',
      recipientId: 'recip-42',
      email: 'ada@example.org',
      formName: 'Member Survey',
      url: `https://forms.example.org/f/member-survey/i/${rawToken}`,
    });

    await sender.send(email);

    expect(logStatus).toHaveBeenCalledTimes(1);
    const logged = String(logStatus.mock.calls[0]?.[0] ?? '');
    expect(logged).toContain('recipient recip-42');
    expect(logged).not.toContain(rawToken);
    expect(logged).toContain('https://forms.example.org/f/member-survey/i/…');
  });

  it('reports failure (without skipped) when a provider is configured but From address is missing or engine fails', async () => {
    const engine: RecipientEmailEngine = {
      Config: vi.fn(async () => undefined),
      SendSingleMessage: vi.fn(async () => ({ Success: false, Error: '550 mailbox unavailable' })),
    };
    const email = composeRecipientEmail({
      kind: 'invite',
      recipientId: 'recip-1',
      email: 'ada@example.org',
      formName: 'Member Survey',
      url: 'https://forms.example.org/f/member-survey/i/tok-1',
    });

    const noFrom = new RecipientEmailSender({ config: fullConfig({ fromAddress: undefined }), engine });
    const noFromResult = await noFrom.send(email);
    expect(noFromResult.delivered).toBe(false);
    expect(noFromResult.skipped).toBeUndefined();
    expect(noFromResult.detail).toContain('FORMS_EMAIL_FROM');

    const failedProvider = new RecipientEmailSender({ config: fullConfig(), engine });
    const providerResult = await failedProvider.send(email);
    expect(providerResult.delivered).toBe(false);
    expect(providerResult.skipped).toBeUndefined();
    expect(providerResult.detail).toContain('550 mailbox unavailable');
  });

  it('reads FORMS_EMAIL_* from the given environment object', () => {
    expect(
      readRecipientEmailConfig({
        FORMS_EMAIL_PROVIDER: '  MSGraph ',
        FORMS_EMAIL_FROM: ' no-reply@example.org ',
        FORMS_EMAIL_FROM_NAME: ' Acme ',
      }),
    ).toEqual({
      providerName: 'MSGraph',
      messageTypeName: 'Email',
      fromAddress: 'no-reply@example.org',
      fromName: 'Acme',
    });
  });
});
