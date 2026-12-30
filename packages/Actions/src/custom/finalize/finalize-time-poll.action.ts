/**
 * Form-Level Finalize Action: **Forms: Finalize TimePoll** (`OnFinalize` lifecycle hook).
 *
 * Production invariants:
 * 1. Verifies caller authorization (`FormTimePollEngine.AssertCanFinalizeForm`) when backed by a
 *    database provider — never lets an unauthorized user finalize someone else's form.
 * 2. Defaults to `DatabaseFormFinalizeLockStore` (`MJ_BizApps_Forms: Form Finalize Runs` with
 *    `UQ_FormFinalizeRun_FormID` + stamping `Form.Finalized*` columns) so double-finalization
 *    prevention survives restarts and multi-replica deployments.
 * 3. Refuses to report `SUCCESS` when dispatch bridges are unconfigured unless `AllowLockOnly='true'`.
 * 4. Marks the finalize run `Failed` on dispatch error and returns distinct result codes
 *    (`FINALIZE_DISPATCH_FAILED`, `DISPATCH_BRIDGES_UNCONFIGURED`, `FINALIZE_IN_PROGRESS`,
 *    `ALREADY_FINALIZED_CONFLICT`, `UNAUTHORIZED_FINALIZE`) so retries work cleanly.
 */
import { ActionEngineServer, BaseAction } from '@memberjunction/actions';
import { ActionParam, type ActionResultSimple, type RunActionParams } from '@memberjunction/actions-base';
import type { DatabaseProviderBase, UserInfo } from '@memberjunction/core';
import { RegisterClass } from '@memberjunction/global';
import {
  DatabaseFormFinalizeLockStore,
  FinalizeFormError,
  FormTimePollEngine,
  resolveActionProvider,
  type IFormFinalizeLockStore,
} from '@mj-biz-apps/forms-core-entities-server';
import { getStringParam, setOutputParam } from '../shared/action-params';

/** Calendar creation bridge (production binds to MJ Unified Calendar / Scheduling; tests inject stub). */
export interface ITimePollCalendarBridge {
  CreateFinalizedEvent(
    input: {
      FormID: string;
      Title: string;
      StartUtc: string;
      EndUtc: string;
      OrganizerTimeZone: string;
      AttendeeEmails: string[];
    },
    contextUser: UserInfo,
  ): Promise<{ CalendarEventID: string }>;
}

/** Confirmation/invite dispatch bridge for TimePoll voters. */
export interface ITimePollInviteBridge {
  SendFinalizedInvites(
    input: {
      FormID: string;
      Title: string;
      StartUtc: string;
      EndUtc: string;
      CalendarEventID: string | null;
      RecipientEmails: string[];
    },
    contextUser: UserInfo,
  ): Promise<{ SentCount: number }>;
}

let calendarBridge: ITimePollCalendarBridge | null = null;
let inviteBridge: ITimePollInviteBridge | null = null;
/** Optional override for unit tests; null in production so DatabaseFormFinalizeLockStore is used. */
let overrideFinalizeLockStore: IFormFinalizeLockStore | null = null;

export function setTimePollCalendarBridge(bridge: ITimePollCalendarBridge | null): void {
  calendarBridge = bridge;
}

export function setTimePollInviteBridge(bridge: ITimePollInviteBridge | null): void {
  inviteBridge = bridge;
}

export function setTimePollFinalizeLockStore(store: IFormFinalizeLockStore | null): void {
  overrideFinalizeLockStore = store;
}

@RegisterClass(BaseAction, 'Forms: Finalize TimePoll')
export class FinalizeTimePollAction extends BaseAction {
  protected async InternalRunAction(params: RunActionParams): Promise<ActionResultSimple> {
    const formId = getStringParam(params, 'FormID');
    const winningSlotId = getStringParam(params, 'WinningSlotID');
    const idempotencyKey = getStringParam(params, 'IdempotencyKey');
    const title = getStringParam(params, 'EventTitle') || 'Scheduled Group Meeting';
    const startUtc = getStringParam(params, 'StartUtc');
    const endUtc = getStringParam(params, 'EndUtc');
    const organizerTimeZone = getStringParam(params, 'OrganizerTimeZone') || 'UTC';
    const attendeesRaw = getStringParam(params, 'AttendeeEmailsJSON') || '[]';
    const allowLockOnly = (getStringParam(params, 'AllowLockOnly') || '').toLowerCase() === 'true';

    if (!formId || !winningSlotId || !idempotencyKey || !startUtc || !endUtc) {
      return {
        Success: false,
        ResultCode: 'MISSING_PARAMETERS',
        Message: 'FormID, WinningSlotID, IdempotencyKey, StartUtc, and EndUtc are required.',
      };
    }

    let attendeeEmails: string[] = [];
    try {
      const parsed: unknown = JSON.parse(attendeesRaw);
      if (Array.isArray(parsed)) {
        attendeeEmails = parsed.filter((v): v is string => typeof v === 'string' && v.trim().length > 0);
      }
    } catch {
      return {
        Success: false,
        ResultCode: 'INVALID_PARAMETERS',
        Message: 'AttendeeEmailsJSON must be a valid JSON array of email addresses.',
      };
    }

    let lockStore: IFormFinalizeLockStore;
    let formFinalizeActionId: string | null = null;
    let dbProviderForAutomations: DatabaseProviderBase | null = null;
    if (overrideFinalizeLockStore) {
      lockStore = overrideFinalizeLockStore;
      if (params.Provider) {
        dbProviderForAutomations = params.Provider as DatabaseProviderBase;
        try {
          const auth = await FormTimePollEngine.Instance.AssertCanFinalizeForm(
            formId,
            dbProviderForAutomations,
            params.ContextUser,
          );
          formFinalizeActionId = auth.FinalizeActionID;
        } catch (authError) {
          return {
            Success: false,
            ResultCode: 'UNAUTHORIZED_FINALIZE',
            Message: authError instanceof Error ? authError.message : String(authError),
          };
        }
      }
    } else {
      const provider = resolveActionProvider(params) as DatabaseProviderBase;
      dbProviderForAutomations = provider;
      try {
        const auth = await FormTimePollEngine.Instance.AssertCanFinalizeForm(formId, provider, params.ContextUser);
        formFinalizeActionId = auth.FinalizeActionID;
      } catch (authError) {
        return {
          Success: false,
          ResultCode: 'UNAUTHORIZED_FINALIZE',
          Message: authError instanceof Error ? authError.message : String(authError),
        };
      }
      lockStore = new DatabaseFormFinalizeLockStore(provider, params.ContextUser);
    }

    try {
      const selfExcludeIds = params.Action?.ID ? [params.Action.ID] : [];
      const configuredAutomations = dbProviderForAutomations
        ? await FormTimePollEngine.Instance.LoadActiveOnFinalizeAutomations({
            FormID: formId,
            FinalizeActionID: formFinalizeActionId,
            ExcludeActionIDs: selfExcludeIds,
            Provider: dbProviderForAutomations,
            ContextUser: params.ContextUser,
          })
        : [];
      const hasAnyAutomation = configuredAutomations.length > 0;
      const shouldRunDispatcher = !allowLockOnly || hasAnyAutomation;

      const result = await FormTimePollEngine.Instance.FinalizeForm(
        {
          FormID: formId,
          IdempotencyKey: idempotencyKey,
          WinningSlotID: winningSlotId,
          Payload: { Title: title, StartUtc: startUtc, EndUtc: endUtc, AttendeeCount: attendeeEmails.length },
          RunOnFinalizeHook: shouldRunDispatcher,
          LockStore: lockStore,
          Dispatcher: shouldRunDispatcher
            ? {
                DispatchOnFinalize: async ({
                  ContextUser,
                  PriorCheckpoint,
                  SaveCheckpoint,
                }) => {
                  if (!allowLockOnly && !calendarBridge && !inviteBridge && !hasAnyAutomation) {
                    throw new FinalizeFormError(
                      'FINALIZE_DISPATCH_FAILED',
                      'No TimePoll calendar or invite dispatch bridge is configured. Wire Unified Calendar / Email bridges or pass AllowLockOnly=true.',
                    );
                  }

                  const cp = {
                    CalendarEventID: PriorCheckpoint.CalendarEventID,
                    InvitesDispatched: PriorCheckpoint.InvitesDispatched,
                    DispatchedInviteCount: PriorCheckpoint.DispatchedInviteCount,
                    CompletedAutomationActionIDs: [...PriorCheckpoint.CompletedAutomationActionIDs],
                  };

                  // 1. Create calendar event once (skip on retry if already checkpointed)
                  if (!allowLockOnly && !cp.CalendarEventID && calendarBridge) {
                    const eventRes = await calendarBridge.CreateFinalizedEvent(
                      {
                        FormID: formId,
                        Title: title,
                        StartUtc: startUtc,
                        EndUtc: endUtc,
                        OrganizerTimeZone: organizerTimeZone,
                        AttendeeEmails: attendeeEmails,
                      },
                      ContextUser,
                    );
                    cp.CalendarEventID = eventRes.CalendarEventID;
                    if (cp.CalendarEventID) {
                      await SaveCheckpoint(cp);
                    }
                  }

                  // 2. Send invites once (skip on retry if already checkpointed)
                  if (!allowLockOnly && !cp.InvitesDispatched && inviteBridge) {
                    const inviteRes = await inviteBridge.SendFinalizedInvites(
                      {
                        FormID: formId,
                        Title: title,
                        StartUtc: startUtc,
                        EndUtc: endUtc,
                        CalendarEventID: cp.CalendarEventID,
                        RecipientEmails: attendeeEmails,
                      },
                      ContextUser,
                    );
                    cp.InvitesDispatched = true;
                    cp.DispatchedInviteCount = inviteRes.SentCount;
                    await SaveCheckpoint(cp);
                  }

                  // 3. Dispatch remaining active OnFinalize FormAutomation steps + Form.FinalizeActionID
                  //    (skipping already-completed steps from PriorCheckpoint so retries NEVER duplicate!)
                  if (dbProviderForAutomations && hasAnyAutomation) {
                    await FormTimePollEngine.Instance.DispatchConfiguredOnFinalizeAutomations({
                      FormID: formId,
                      WinningSlotID: winningSlotId,
                      Payload: { Title: title, StartUtc: startUtc, EndUtc: endUtc, CalendarEventID: cp.CalendarEventID },
                      FinalizeActionID: formFinalizeActionId,
                      ExcludeActionIDs: [...selfExcludeIds, ...cp.CompletedAutomationActionIDs],
                      Provider: dbProviderForAutomations,
                      ContextUser,
                      ExecuteAction: async (step) => {
                        const stepAction = ActionEngineServer.Instance.Actions.find(
                          (a) => a.ID.toLowerCase() === step.ActionID.toLowerCase(),
                        );
                        if (!stepAction) {
                          return { Success: false, Message: `Action '${step.ActionID}' not found in ActionEngineServer.` };
                        }
                        const runRes = await ActionEngineServer.Instance.RunAction({
                          Action: stepAction,
                          ContextUser,
                          Filters: [],
                          Params: [
                            Object.assign(new ActionParam(), { Name: 'FormID', Value: formId, Type: 'Input' }),
                            Object.assign(new ActionParam(), { Name: 'WinningSlotID', Value: winningSlotId, Type: 'Input' }),
                            Object.assign(new ActionParam(), { Name: 'CalendarEventID', Value: cp.CalendarEventID, Type: 'Input' }),
                          ],
                        });
                        return { Success: runRes.Success, Message: runRes.Message };
                      },
                      OnStepSucceeded: async (completedActionId: string) => {
                        cp.CompletedAutomationActionIDs = [...cp.CompletedAutomationActionIDs, completedActionId];
                        await SaveCheckpoint(cp);
                      },
                    });
                  }

                  return {
                    CalendarEventID: cp.CalendarEventID,
                    DispatchedInviteCount: cp.DispatchedInviteCount,
                  };
                },
              }
            : null,
        },
        params.ContextUser,
      );

      setOutputParam(params, 'FinalizeStatus', result.Status);
      setOutputParam(params, 'WinningSlotID', result.WinningSlotID);
      setOutputParam(params, 'CalendarEventID', result.CalendarEventID);
      setOutputParam(params, 'DispatchedInviteCount', result.DispatchedInviteCount);

      return {
        Success: true,
        ResultCode: result.Status === 'AlreadyFinalizedIdempotent' ? 'ALREADY_FINALIZED' : 'SUCCESS',
        Message:
          result.Status === 'AlreadyFinalizedIdempotent'
            ? `Form '${formId}' was already finalized with slot '${winningSlotId}' (idempotent retry — zero duplicate invites).`
            : `Finalized TimePoll '${formId}' on slot '${winningSlotId}' (event: ${result.CalendarEventID ?? 'none'}, invites: ${result.DispatchedInviteCount}).`,
      };
    } catch (error) {
      if (error instanceof FinalizeFormError) {
        const isUnconfigured = error.message.includes('No TimePoll calendar or invite dispatch bridge');
        return {
          Success: false,
          ResultCode: isUnconfigured ? 'DISPATCH_BRIDGES_UNCONFIGURED' : error.Code,
          Message: error.message,
        };
      }
      return {
        Success: false,
        ResultCode: 'FINALIZE_DISPATCH_FAILED',
        Message: error instanceof Error ? error.message : String(error),
      };
    }
  }
}
