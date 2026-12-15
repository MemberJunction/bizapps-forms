/**
 * The scheduled job type that sends due recipient reminders across open Email distributions
 * (identified-respondents plan Task A5): `metadata/scheduled-job-types/` names `FormsRecipientReminderDriver`
 * as its `DriverClass`, and `metadata/scheduled-jobs/` runs it hourly (`0 0 * * * *`).
 *
 * Patterned after `FormsAutomationDrainDriver`: runs against an isolated provider, checks each
 * active Email distribution that configures `ReminderIntervalDays` and `MaxReminders`, and calls
 * `FormDistributionEngine.Instance.SendReminders` (which atomically claims due rows via
 * `spClaimRecipientsForSend`).
 */
import {
  LogError,
  Metadata,
  ValidationErrorInfo,
  ValidationErrorType,
  ValidationResult,
  type DatabaseProviderBase,
  type IMetadataProvider,
  type UserInfo,
} from '@memberjunction/core';
import type { MJScheduledJobEntity } from '@memberjunction/core-entities';
import { RegisterClass } from '@memberjunction/global';
import { BaseScheduledJob, type ScheduledJobExecutionContext } from '@memberjunction/scheduling-engine';
import type { NotificationContent, ScheduledJobResult } from '@memberjunction/scheduling-base-types';
import { FormDistributionEngine } from '../engines/FormDistributionEngine.js';
import type { RecipientSendFailure } from '../recipients/recipient-invites.js';
import { FORMS_ENTITY } from '../shared/entity-names.js';
import { withIsolatedProvider } from '../shared/isolated-provider.js';

/** The `DriverClass` the shipped Scheduled Job Type names. */
export const FORMS_RECIPIENT_REMINDER_DRIVER = 'FormsRecipientReminderDriver';

/** Summary of one hourly reminder sweep across open Email distributions. */
export interface ReminderSweepReport {  // case-violation-ok-legacy-back-compat: Published exported type contract — preserved for zero-breakage rollout
  distributionsChecked: number;
  sent: number;
  linkOnly: number;
  /** Reminders not delivered (provider failure or an error on the row); each gave its slot back. */
  failed: number;
  failedDistributions: number;
}

/** Optional test seams for {@link sweepRecipientReminders}. */
export interface ReminderSweepSeams {  // case-violation-ok-legacy-back-compat: Legacy exported type contract (>14d) — renaming breaks consumers
  readonly provider?: DatabaseProviderBase;
  readonly source?: IMetadataProvider | null;
  readonly heartbeat?: () => Promise<void>;
  readonly sendForDistribution?: (
    distributionId: string,
    provider: DatabaseProviderBase,
    user: UserInfo,
  ) => Promise<{ sent: number; linkOnly?: number; failed?: readonly RecipientSendFailure[] }>;
}

/**
 * Sweep every open `Email` distribution with a reminder schedule (`MaxReminders > 0` and
 * `ReminderIntervalDays IS NOT NULL`) and send due reminders.
 */
export async function sweepRecipientReminders(  // case-violation-ok-legacy-back-compat: Legacy public API (>14d) — preserved for backwards compatibility
  contextUser: UserInfo,
  seams: ReminderSweepSeams = {},
): Promise<ReminderSweepReport> {
  if (seams.provider) {
    return runSweep(seams.provider, contextUser, seams);
  }
  const source = seams.source === undefined ? Metadata.Provider : seams.source;
  return withIsolatedProvider(
    'Forms recipient reminder sweep',
    (provider) => runSweep(provider, contextUser, seams),
    source,
  );
}

async function runSweep(
  provider: DatabaseProviderBase,
  contextUser: UserInfo,
  seams: ReminderSweepSeams,
): Promise<ReminderSweepReport> {
  const read = await provider.RunView<{ ID: string }>(
    {
      EntityName: FORMS_ENTITY.FormDistribution,
      ExtraFilter: "ChannelType='Email' AND Status='Active' AND IsActive=1 AND MaxReminders > 0 AND ReminderIntervalDays IS NOT NULL",
      Fields: ['ID'],
      ResultType: 'simple',
      BypassCache: true,
    },
    contextUser,
  );
  if (!read.Success) {
    throw new Error(read.ErrorMessage || 'Could not read open Email distributions for reminder sweep.');
  }
  const send =
    seams.sendForDistribution ??
    ((distributionId: string, db: DatabaseProviderBase, user: UserInfo) =>
      FormDistributionEngine.Instance.SendReminders({ distributionId }, db, user));

  const report: ReminderSweepReport = { distributionsChecked: 0, sent: 0, linkOnly: 0, failed: 0, failedDistributions: 0 };
  for (const row of read.Results ?? []) {
    report.distributionsChecked += 1;
    try {
      const outcome = await send(row.ID, provider, contextUser);
      report.sent += outcome.sent;
      report.linkOnly += outcome.linkOnly ?? 0;
      report.failed += outcome.failed?.length ?? 0;
    } catch (err) {
      report.failedDistributions += 1;
      LogError(
        `[FormsRecipientReminderDriver] reminder send for distribution ${row.ID} failed: ${err instanceof Error ? err.message : String(err)}`,
      );
    }
    await seams.heartbeat?.();
  }
  return report;
}

@RegisterClass(BaseScheduledJob, FORMS_RECIPIENT_REMINDER_DRIVER)
export class RecipientReminderDriver extends BaseScheduledJob {
  public async Execute(context: ScheduledJobExecutionContext): Promise<ScheduledJobResult> {
    try {
      const report = await sweepRecipientReminders(context.ContextUser, {
        heartbeat: async () => context.heartbeat?.(),
      });
      if (report.failed > 0) {
        // The report is aggregated across distributions and names none; each failure was logged with
        // its recipient id where it happened.
        return {
          Success: false,
          ErrorMessage: `${report.failed} reminder(s) failed during the reminder sweep`,
          Details: { ...report },
        };
      }
      return { Success: true, Details: { ...report } };
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      this.logError(`The recipient reminder sweep failed: ${message}`, err);
      return { Success: false, ErrorMessage: message };
    }
  }

  /** The reminder sweep takes no configuration: empty or `{}` only. */
  public ValidateConfiguration(schedule: MJScheduledJobEntity): ValidationResult {
    const result = new ValidationResult();
    const raw = schedule.Configuration?.trim();
    if (raw && raw !== '{}') {
      result.Errors.push(
        new ValidationErrorInfo(
          'Configuration',
          'The Forms recipient reminder sweep takes no configuration; leave it empty.',
          raw,
          ValidationErrorType.Failure,
        ),
      );
    }
    result.Success = result.Errors.length === 0;
    return result;
  }

  public FormatNotification(context: ScheduledJobExecutionContext, result: ScheduledJobResult): NotificationContent {
    if (!result.Success) {
      return {
        Subject: `Forms recipient reminder sweep failed: ${context.Schedule.Name}`,
        Body: `The Forms recipient reminder sweep "${context.Schedule.Name}" failed.\n\nError: ${result.ErrorMessage ?? 'unknown'}`,
        Priority: 'High',
      };
    }
    return {
      Subject: `Forms recipient reminders: ${String(result.Details?.['sent'] ?? 0)} reminder(s) sent`,
      Body: `The Forms recipient reminder sweep "${context.Schedule.Name}" completed.`,
      Priority: 'Low',
      Metadata: result.Details,
    };
  }
}

export { RecipientReminderDriver as FormsRecipientReminderDriver };

/** Anti-tree-shake anchor: the server bootstrap calls it so `@RegisterClass` above is kept. */
export function LoadFormsRecipientReminderDriver(): void {
  // intentionally empty
}

export const LoadRecipientReminderDriver = LoadFormsRecipientReminderDriver;
