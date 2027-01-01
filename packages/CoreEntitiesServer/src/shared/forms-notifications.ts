/**
 * Shared forward-compatible notification dispatch helpers for MJ Forms.
 *
 * MJ 6.3 Edge 10 extends `SendNotificationParams` with Unified Inbox fields (`priority`,
 * `needsAction`, `sourceApplicationId`, `resourceEntityName`). Defining
 * {@link ExtendedSendNotificationParams} locally keeps Forms type-safe against pre-Edge-10
 * `@memberjunction/notifications` peer versions while forwarding every Unified Inbox field on
 * Edge 10+ hosts.
 */
import type { UserInfo } from '@memberjunction/core';
import { NotificationEngine, type SendNotificationParams } from '@memberjunction/notifications';

/**
 * The MJ Forms Explorer application ID (`metadata/applications/.applications.json`).
 * Passed as `sourceApplicationId` so the Unified Inbox groups and deep-links Forms notices.
 */
export const FORMS_APPLICATION_ID = 'BFB97C57-4552-4643-8933-A0B2D76544D8';

/** Unified Inbox notification priority levels (MJ 6.3 Edge 10+). */
export type NotificationPriority = 'Low' | 'Normal' | 'High' | 'Urgent';

/**
 * Forward-compatible extension of {@link SendNotificationParams} carrying MJ 6.3 Edge 10
 * Unified Inbox fields (`priority`, `needsAction`, `sourceApplicationId`, `resourceEntityName`)
 * alongside `resourceRecordId` and `resourceConfiguration`.
 */
export interface ExtendedSendNotificationParams extends SendNotificationParams {
  priority?: NotificationPriority;
  needsAction?: boolean;
  sourceApplicationId?: string;
  resourceEntityName?: string;
}

/** Minimal result surface returned by `NotificationEngine.SendNotification`. */
export interface FormsNotificationSendResult {
  success: boolean;
  errors?: string[];
}

/** Testable seam for dispatching a Forms notification through MJ's `NotificationEngine`. */
export type SendFormsNotificationFn = (
  params: ExtendedSendNotificationParams,
  contextUser: UserInfo,
) => Promise<FormsNotificationSendResult>;

/** Configure and send a notification through MJ's `NotificationEngine`. */
export async function sendFormsNotification(
  params: ExtendedSendNotificationParams,
  contextUser: UserInfo,
): Promise<FormsNotificationSendResult> {
  await NotificationEngine.Instance.Config(false, contextUser);
  return NotificationEngine.Instance.SendNotification(params, contextUser);
}
