/**
 * Server-side `MJ_BizApps_Forms: Form Responses`: enforces server-owned `Origin` containment
 * (Human vs Simulated) on every write path.
 *
 * Security invariants:
 *   1. Ordinary API callers may NEVER create a response with `Origin = 'Simulated'`. Only
 *      `PersistSimulatedInterviewResponse` (which sets the transient `AuthorizedSimulatedWrite`
 *      flag in server memory — never carried over the wire) may create Simulated rows.
 *   2. `Origin` is immutable once persisted: no caller may flip a row between `Human` and
 *      `Simulated` on update.
 *   3. Every `Simulated` row MUST keep `RespondentPersonID`, `AnonymousSessionID`,
 *      `FormDistributionID`, `SplitTestVariantID`, and `SplitTestAssignmentID` NULL so
 *      simulated research records never collide with live respondent attribution or A/B metrics.
 */
import {
  BaseEntity,
  LogError,
  LogStatus,
  RunView,
  type EntitySaveOptions,
  type IEntityDataProvider,
  type IRunViewProvider,
  type UserInfo,
  type ValidationResult,
} from '@memberjunction/core';
import { RegisterClass } from '@memberjunction/global';
import { mjBizAppsFormsFormResponseEntity, quoteSqlString, readStoredFormSettings } from '@mj-biz-apps/forms-entities';
import { addViolations, refuseIfUnvalidated, storedValue, untrackedUpdateViolation } from './entity-refusal.js';
import { FORMS_ENTITY } from '../shared/entity-names.js';
import {
  FORMS_APPLICATION_ID,
  sendFormsNotification,
  type SendFormsNotificationFn,
} from '../shared/forms-notifications.js';

export const FORM_RESPONSE_ENTITY_NAME = FORMS_ENTITY.FormResponse;
/** The `MJ: User Notification Types` name emitted to an opted-in form's owner on new human submissions. */
export const RESPONSE_RECEIVED_NOTIFICATION_TYPE = 'Forms: Response Received';

/** Form fields consulted when deciding whether to emit an owner response alert. */
export interface FormResponseAlertForm {
  ID: string;
  Name: string;
  OwnerUserID: string | null;
  Settings: string | null;
}

/** Optional test seams for `FormResponseEntityServer`'s opt-in owner response notification. */
export interface FormResponseNotificationSeams {
  readonly findForm?: (formId: string, contextUser: UserInfo) => Promise<FormResponseAlertForm | null>;
  readonly send?: SendFormsNotificationFn;
}

/**
 * Pure: true only when `Form.Settings` explicitly opts in with `notifyOwnerOnResponse: true`.
 * Absent, `false`, or unreadable settings stay silent so public surveys never spam the owner.
 */
export function isOwnerResponseAlertEnabled(settingsRaw: string | null | undefined): boolean {
  const read = readStoredFormSettings(settingsRaw);
  return read.ok && read.value.notifyOwnerOnResponse === true;
}

function runsViews(provider: IEntityDataProvider | undefined): provider is IEntityDataProvider & IRunViewProvider {
  return !!provider && 'RunView' in provider && typeof provider.RunView === 'function';
}

@RegisterClass(BaseEntity, FORM_RESPONSE_ENTITY_NAME)
export class FormResponseEntityServer extends mjBizAppsFormsFormResponseEntity {
  /** Test seam for owner response notifications; empty in production (uses `ProviderToUse` + `NotificationEngine`). */
  public static NotificationSeams: FormResponseNotificationSeams = {};

  /**
   * Transient server-memory authorization set ONLY by `PersistSimulatedInterviewResponse`.
   * Not a database column, so no GraphQL/REST wire payload can supply it.
   */
  public AuthorizedSimulatedWrite = false;

  public override get DefaultSkipAsyncValidation(): boolean {
    return false;
  }

  public override async Save(options?: EntitySaveOptions): Promise<boolean> {
    if (await refuseIfUnvalidated(this, options)) {
      return false;
    }
    const wasSaved = this.IsSaved;
    const priorStatus = wasSaved ? String(storedValue(this, 'Status') ?? '') : '';
    const nextStatus = String(this.GetFieldByName('Status')?.Value ?? this.Status ?? '');
    const origin = String(this.GetFieldByName('Origin')?.Value ?? 'Human');
    const newlySubmitted =
      origin === 'Human' &&
      nextStatus === 'Complete' &&
      (!wasSaved || priorStatus !== 'Complete');

    const saved = await super.Save(options);
    if (saved && newlySubmitted) {
      await this.notifyOwnerOfSubmittedResponse();
    }
    return saved;
  }

  /**
   * Emit `Forms: Response Received` to the form's owner when `Form.Settings.notifyOwnerOnResponse`
   * is explicitly enabled. Best-effort; never throws or fails `Save()`.
   */
  private async notifyOwnerOfSubmittedResponse(): Promise<void> {
    const responseId = String(this.GetFieldByName('ID')?.Value ?? this.ID ?? '').trim();
    const formId = String(this.GetFieldByName('FormID')?.Value ?? this.FormID ?? '').trim();
    if (!responseId || !formId) {
      return;
    }
    const contextUser = this.ContextCurrentUser;
    if (!contextUser) {
      return;
    }
    const seams = FormResponseEntityServer.NotificationSeams;
    const send = seams.send ?? sendFormsNotification;
    try {
      const form = seams.findForm
        ? await seams.findForm(formId, contextUser)
        : await readFormForResponseAlert(formId, this.ProviderToUse, contextUser);
      if (!form || !isOwnerResponseAlertEnabled(form.Settings)) {
        return;
      }
      const ownerUserId = form.OwnerUserID?.trim() ?? '';
      if (!ownerUserId) {
        LogStatus(`[FormResponseEntityServer] response ${responseId}: form "${form.Name}" opted into alerts but has no owner.`);
        return;
      }
      const formVersionId = this.GetFieldByName('FormVersionID')?.Value ?? this.FormVersionID ?? null;
      const formDistributionId = this.GetFieldByName('FormDistributionID')?.Value ?? this.FormDistributionID ?? null;
      const result = await send(
        {
          userId: ownerUserId,
          typeNameOrId: RESPONSE_RECEIVED_NOTIFICATION_TYPE,
          title: `New response received for "${form.Name}"`,
          message: `A new response was submitted to "${form.Name}".`,
          priority: 'Low',
          needsAction: false,
          sourceApplicationId: FORMS_APPLICATION_ID,
          resourceEntityName: FORM_RESPONSE_ENTITY_NAME,
          resourceRecordId: responseId,
          resourceConfiguration: {
            FormID: formId,
            FormResponseID: responseId,
            ...(formVersionId ? { FormVersionID: String(formVersionId) } : {}),
            ...(formDistributionId ? { FormDistributionID: String(formDistributionId) } : {}),
          },
        },
        contextUser,
      );
      if (!result.success) {
        LogError(
          `[FormResponseEntityServer] owner alert for response ${responseId} was not sent: ` +
            `${(result.errors ?? []).join('; ') || 'no reason given'}`,
        );
      }
    } catch (err) {
      LogError(
        `[FormResponseEntityServer] owner alert for response ${responseId} failed: ` +
          `${err instanceof Error ? err.message : String(err)}`,
      );
    }
  }

  public override async ValidateAsync(): Promise<ValidationResult> {
    const result = await super.ValidateAsync();
    const untracked = untrackedUpdateViolation(this);
    if (untracked) {
      return addViolations(result, [untracked], (field) => this.GetFieldByName(field)?.Value);
    }
    const originField = this.GetFieldByName('Origin');
    const originValue = String(originField?.Value ?? 'Human');

    if (originValue !== 'Human' && originValue !== 'Simulated') {
      return addViolations(
        result,
        [{ field: 'Origin', message: `Invalid FormResponse.Origin '${originValue}'. Must be 'Human' or 'Simulated'.` }],
        (field) => this.GetFieldByName(field)?.Value,
      );
    }

    if (this.IsSaved) {
      const priorOrigin = String(storedValue(this, 'Origin') ?? 'Human');
      if (priorOrigin !== originValue) {
        return addViolations(
          result,
          [{ field: 'Origin', message: `FormResponse.Origin is immutable and cannot change from '${priorOrigin}' to '${originValue}'.` }],
          (field) => this.GetFieldByName(field)?.Value,
        );
      }
    }

    if (originValue === 'Simulated') {
      const violations: Array<{ field: string; message: string }> = [];
      if (!this.IsSaved && !this.AuthorizedSimulatedWrite) {
        violations.push({
          field: 'Origin',
          message: 'Direct creation of Simulated FormResponses is refused; use PersistSimulatedInterviewResponse.',
        });
      }
      if (this.RespondentPersonID != null) {
        violations.push({
          field: 'RespondentPersonID',
          message: 'Simulated FormResponse MUST have RespondentPersonID = NULL.',
        });
      }
      if (this.AnonymousSessionID != null) {
        violations.push({
          field: 'AnonymousSessionID',
          message: 'Simulated FormResponse MUST have AnonymousSessionID = NULL.',
        });
      }
      if (this.FormDistributionID != null) {
        violations.push({
          field: 'FormDistributionID',
          message: 'Simulated FormResponse MUST have FormDistributionID = NULL.',
        });
      }
      const variantId = this.GetFieldByName('SplitTestVariantID')?.Value;
      const assignmentId = this.GetFieldByName('SplitTestAssignmentID')?.Value;
      if (variantId != null || assignmentId != null) {
        violations.push({
          field: 'SplitTestVariantID',
          message: 'Simulated FormResponse MUST NOT carry live SplitTest assignment/variant IDs.',
        });
      }
      if (violations.length > 0) {
        return addViolations(result, violations, (field) => this.GetFieldByName(field)?.Value);
      }
    }

    return result;
  }
}

async function readFormForResponseAlert(
  formId: string,
  provider: IEntityDataProvider | undefined,
  contextUser: UserInfo,
): Promise<FormResponseAlertForm | null> {
  if (!runsViews(provider)) {
    return null;
  }
  const read = await new RunView(provider).RunView<FormResponseAlertForm>(
    {
      EntityName: FORMS_ENTITY.Form,
      ExtraFilter: `ID=${quoteSqlString(formId)}`,
      Fields: ['ID', 'Name', 'OwnerUserID', 'Settings'],
      ResultType: 'simple',
      MaxRows: 1,
    },
    contextUser,
  );
  if (!read.Success) {
    LogError(`[FormResponseEntityServer] could not read form ${formId} for owner alert: ${read.ErrorMessage}`);
    return null;
  }
  return read.Results?.[0] ?? null;
}
