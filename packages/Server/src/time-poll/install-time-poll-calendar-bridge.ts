/**
 * Server-side installer for the default TimePoll calendar bridge
 * ({@link DefaultTimePollCalendarBridge}).
 *
 * Mirrors `confirmation-email/install-sender.ts`: wired automatically at server module load in
 * `@mj-biz-apps/forms-server`, while preserving any explicit override (including an explicit
 * `setTimePollCalendarBridge(null)`) installed by a host or test suite.
 */
import { registerDefaultTimePollCalendarBridge } from '@mj-biz-apps/forms-actions';
import type { ActionDataProvider } from '@mj-biz-apps/forms-core-entities-server';
import { DefaultTimePollCalendarBridge } from './default-time-poll-calendar-bridge.js';

/** Options for {@link installDefaultTimePollCalendarBridge}. */
export interface InstallTimePollCalendarBridgeOptions {
  /** Force installation even if a bridge or explicit `null` override was previously set. */
  force?: boolean;
  /** Optional explicit data provider injected into the default bridge instance. */
  provider?: ActionDataProvider;
}

/**
 * Installs {@link DefaultTimePollCalendarBridge} as the active TimePoll calendar bridge when no
 * explicit override has been configured. Returns `true` when installed, `false` when skipped
 * because a bridge or explicit override is already active. Idempotent.
 */
export function installDefaultTimePollCalendarBridge(
  options?: InstallTimePollCalendarBridgeOptions,
): boolean {
  const bridge = new DefaultTimePollCalendarBridge(
    options?.provider ? { provider: options.provider } : undefined,
  );
  return registerDefaultTimePollCalendarBridge(bridge, { force: options?.force });
}
