/**
 * `RecipientReminderDriver` — the scheduled job type (`FormsRecipientReminderDriver`) that sweeps
 * open Email distributions hourly and sends due reminders (identified-respondents plan Task A5).
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { DatabaseProviderBase, IMetadataProvider, UserInfo } from '@memberjunction/core';
import type { MJScheduledJobEntity, MJScheduledJobRunEntity } from '@memberjunction/core-entities';
import { Metadata } from '@memberjunction/core';
import { MJGlobal } from '@memberjunction/global';
import { BaseScheduledJob, type ScheduledJobExecutionContext } from '@memberjunction/scheduling-engine';
import { FormDistributionEngine } from '../../engines/FormDistributionEngine.js';
import { FORMS_ENTITY } from '../../shared/entity-names.js';
import { makeFakeProvider } from '../../testing/index.js';
import {
  FORMS_RECIPIENT_REMINDER_DRIVER,
  LoadFormsRecipientReminderDriver,
  RecipientReminderDriver,
  sweepRecipientReminders,
} from '../RecipientReminderDriver.js';

const SYSTEM = { ID: 'system-1' } as unknown as UserInfo;
const EMAIL_DIST = {
  ID: '11111111-1111-4111-8111-111111111111',
  ChannelType: 'Email',
  Status: 'Active',
  IsActive: true,
  MaxReminders: 2,
  ReminderIntervalDays: 3,
};

function context(heartbeat = vi.fn(async () => undefined)): ScheduledJobExecutionContext {
  return {
    Schedule: { Name: 'Forms — Recipient Reminder Sweep (hourly)', Configuration: '{}' } as unknown as MJScheduledJobEntity,
    Run: {} as unknown as MJScheduledJobRunEntity,
    ContextUser: SYSTEM,
    Provider: {} as unknown as IMetadataProvider,
    heartbeat,
  };
}

describe('RecipientReminderDriver', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('is what the scheduling engine resolves for FormsRecipientReminderDriver', () => {
    const resolved = MJGlobal.Instance.ClassFactory.CreateInstance<BaseScheduledJob>(
      BaseScheduledJob,
      FORMS_RECIPIENT_REMINDER_DRIVER,
    );

    expect(resolved).toBeInstanceOf(RecipientReminderDriver);
    expect(LoadFormsRecipientReminderDriver()).toBeUndefined();
  });

  it('sweeps active Email distributions with reminders configured, beats the lease between distributions, and aggregates sent counts', async () => {
    const fake = makeFakeProvider({
      tables: {
        [FORMS_ENTITY.FormDistribution]: [
          {
            ID: '11111111-1111-4111-8111-111111111111',
            ChannelType: 'Email',
            Status: 'Active',
            IsActive: true,
            MaxReminders: 2,
            ReminderIntervalDays: 3,
          },
          {
            ID: '22222222-2222-4222-8222-222222222222',
            ChannelType: 'Email',
            Status: 'Active',
            IsActive: true,
            MaxReminders: 3,
            ReminderIntervalDays: 7,
          },
          {
            ID: '33333333-3333-4333-8333-333333333333',
            ChannelType: 'PublicLink',
            Status: 'Active',
            IsActive: true,
            MaxReminders: 2,
            ReminderIntervalDays: 3,
          },
        ],
      },
    });
    const called: string[] = [];
    const heartbeat = vi.fn(async () => undefined);

    const report = await sweepRecipientReminders(SYSTEM, {
      provider: fake.provider,
      heartbeat,
      sendForDistribution: async (id: string, _db: DatabaseProviderBase, _user: UserInfo) => {
        called.push(id);
        return id.startsWith('1') ? { sent: 2, linkOnly: 0 } : { sent: 1, linkOnly: 1 };
      },
    });

    expect(called).toEqual([
      '11111111-1111-4111-8111-111111111111',
      '22222222-2222-4222-8222-222222222222',
    ]);
    expect(heartbeat).toHaveBeenCalledTimes(2);
    expect(report).toEqual({
      distributionsChecked: 2,
      sent: 3,
      linkOnly: 1,
      failed: 0,
      failedDistributions: 0,
    });
  });

  it('counts failed reminders across distributions', async () => {
    const fake = makeFakeProvider({ tables: { [FORMS_ENTITY.FormDistribution]: [EMAIL_DIST] } });

    const report = await sweepRecipientReminders(SYSTEM, {
      provider: fake.provider,
      sendForDistribution: async () => ({
        sent: 1,
        linkOnly: 0,
        failed: [
          { recipientId: 'r-1', email: 'a@example.org', error: 'SMTP 451' },
          { recipientId: 'r-2', email: 'b@example.org', error: 'SMTP 451' },
        ],
      }),
    });

    expect(report).toEqual({ distributionsChecked: 1, sent: 1, linkOnly: 0, failed: 2, failedDistributions: 0 });
  });

  it('a sweep with failed reminders reports failed, Success false and a non-empty ErrorMessage', async () => {
    const fake = makeFakeProvider({ tables: { [FORMS_ENTITY.FormDistribution]: [EMAIL_DIST] } });
    const isolated = Object.assign(fake.provider, { ReleaseIndependentInstance: async (): Promise<void> => undefined });
    vi.spyOn(Metadata, 'Provider', 'get').mockReturnValue({
      CreateIndependentInstance: async () => isolated,
    } as unknown as IMetadataProvider);
    vi.spyOn(FormDistributionEngine.Instance, 'SendReminders').mockResolvedValue({
      sent: 2,
      linkOnly: 0,
      failed: [{ recipientId: 'r-1', email: 'a@example.org', error: 'SMTP 451 provider down' }],
    });

    const result = await new RecipientReminderDriver().Execute(context());

    expect(result.Success).toBe(false);
    expect(result.ErrorMessage).toBe('1 reminder(s) failed during the reminder sweep');
    expect(result.Details).toMatchObject({ sent: 2, failed: 1 });
  });

  it('accepts an empty Configuration and refuses anything else', () => {
    const driver = new RecipientReminderDriver();

    expect(driver.ValidateConfiguration({ Configuration: '{}' } as unknown as MJScheduledJobEntity).Success).toBe(true);
    expect(driver.ValidateConfiguration({ Configuration: null } as unknown as MJScheduledJobEntity).Success).toBe(true);
    expect(
      driver.ValidateConfiguration({ Configuration: '{"Interval": 5}' } as unknown as MJScheduledJobEntity).Success,
    ).toBe(false);
  });

  it('formats success and failure notifications cleanly', () => {
    const driver = new RecipientReminderDriver();
    const ctx = context();

    const ok = driver.FormatNotification(ctx, {
      Success: true,
      Details: { distributionsChecked: 2, sent: 4, failedDistributions: 0 },
    });
    expect(ok.Priority).toBe('Low');
    expect(ok.Subject).toContain('4 reminder(s) sent');

    const fail = driver.FormatNotification(ctx, {
      Success: false,
      ErrorMessage: 'Database unavailable',
    });
    expect(fail.Priority).toBe('High');
    expect(fail.Body).toContain('Database unavailable');
  });
});
