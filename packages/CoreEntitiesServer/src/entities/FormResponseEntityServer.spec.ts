import { afterEach, beforeEach, describe, it, expect, vi } from 'vitest';
import { ValidationResult, type UserInfo } from '@memberjunction/core';
import { mjBizAppsFormsFormResponseEntity } from '@mj-biz-apps/forms-entities';
import {
  FORM_RESPONSE_ENTITY_NAME,
  FormResponseEntityServer,
  RESPONSE_RECEIVED_NOTIFICATION_TYPE,
  isOwnerResponseAlertEnabled,
  type FormResponseAlertForm,
} from './FormResponseEntityServer.js';
import { FORMS_APPLICATION_ID, type ExtendedSendNotificationParams } from '../shared/forms-notifications.js';

const CONTEXT_USER = { ID: 'system-1', Name: 'System' } as unknown as UserInfo;
const FORM_ID = '4d81af18-d0fe-5b39-b7de-6a0eb70c5766';
const RESPONSE_ID = '11111111-1111-4111-8111-111111111111';
const VERSION_ID = '22222222-2222-4222-8222-222222222222';
const DIST_ID = '33333333-3333-4333-8333-333333333333';
const OWNER_ID = 'owner-user-1';

function makeResponseServer(
  fields: Record<string, unknown>,
  isSaved = false,
  oldValues: Record<string, unknown> = {},
  saveResult = true,
): FormResponseEntityServer {
  const inst = Object.create(FormResponseEntityServer.prototype) as FormResponseEntityServer & Record<string, unknown>;
  inst.AuthorizedSimulatedWrite = false;
  Object.defineProperty(inst, 'IsSaved', { get: () => isSaved, configurable: true });
  Object.defineProperty(inst, 'ContextCurrentUser', { get: () => CONTEXT_USER, configurable: true });
  Object.defineProperty(inst, 'EntityInfo', {
    get: () => ({ Name: 'MJ_BizApps_Forms: Form Responses', TrackRecordChanges: true }),
    configurable: true,
  });
  Object.defineProperty(inst, 'ID', { get: () => fields['ID'] ?? RESPONSE_ID, configurable: true });
  Object.defineProperty(inst, 'FormID', { get: () => fields['FormID'] ?? FORM_ID, configurable: true });
  Object.defineProperty(inst, 'FormVersionID', { get: () => fields['FormVersionID'] ?? VERSION_ID, configurable: true });
  Object.defineProperty(inst, 'Status', { get: () => fields['Status'] ?? 'Partial', configurable: true });
  Object.defineProperty(inst, 'RespondentPersonID', { get: () => fields['RespondentPersonID'] ?? null, configurable: true });
  Object.defineProperty(inst, 'AnonymousSessionID', { get: () => fields['AnonymousSessionID'] ?? null, configurable: true });
  Object.defineProperty(inst, 'FormDistributionID', { get: () => fields['FormDistributionID'] ?? null, configurable: true });
  inst.GetFieldByName = ((name: string) => ({
    Name: name,
    Value: fields[name],
    OldValue: oldValues[name] ?? fields[name],
  })) as unknown as FormResponseEntityServer['GetFieldByName'];
  // Stub super.ValidateAsync() and super.Save() on the generated base class prototype
  vi.spyOn(mjBizAppsFormsFormResponseEntity.prototype, 'ValidateAsync').mockImplementation(async () => {
    const vr = new ValidationResult();
    vr.Success = true;
    return vr;
  });
  vi.spyOn(mjBizAppsFormsFormResponseEntity.prototype, 'Save').mockResolvedValue(saveResult);
  return inst;
}

beforeEach(() => {
  FormResponseEntityServer.NotificationSeams = {};
});

afterEach(() => {
  FormResponseEntityServer.NotificationSeams = {};
  vi.restoreAllMocks();
});

describe('FormResponseEntityServer — Origin Containment & Cyber Guards', () => {
  it('allows normal Human responses without special flags', async () => {
    const entity = makeResponseServer({ Origin: 'Human', RespondentPersonID: 'person-1' }, false);
    const res = await entity.ValidateAsync();
    expect(res.Success).toBe(true);
  });

  it('refuses unauthorized direct API creation of Simulated responses', async () => {
    const entity = makeResponseServer({ Origin: 'Simulated' }, false);
    const res = await entity.ValidateAsync();
    expect(res.Success).toBe(false);
    expect(res.Errors.map((e) => e.Message).join(' ')).toContain('PersistSimulatedInterviewResponse');
  });

  it('allows Simulated response creation ONLY when AuthorizedSimulatedWrite=true and all live links are NULL', async () => {
    const entity = makeResponseServer({ Origin: 'Simulated' }, false);
    entity.AuthorizedSimulatedWrite = true;
    const res = await entity.ValidateAsync();
    expect(res.Success).toBe(true);
  });

  it('refuses Simulated response carrying RespondentPersonID, FormDistributionID, or SplitTestVariantID', async () => {
    const entity = makeResponseServer(
      {
        Origin: 'Simulated',
        RespondentPersonID: 'person-leak',
        FormDistributionID: 'dist-leak',
        SplitTestVariantID: 'var-leak',
      },
      false,
    );
    entity.AuthorizedSimulatedWrite = true;
    const res = await entity.ValidateAsync();
    expect(res.Success).toBe(false);
    expect(res.Errors.length).toBeGreaterThanOrEqual(3);
  });

  it('enforces Origin immutability on update (cannot flip Human <-> Simulated)', async () => {
    const entity = makeResponseServer({ Origin: 'Simulated' }, true, { Origin: 'Human' });
    entity.AuthorizedSimulatedWrite = true;
    const res = await entity.ValidateAsync();
    expect(res.Success).toBe(false);
    expect(res.Errors.map((e) => e.Message).join(' ')).toContain('immutable');
  });
});

describe('FormResponseEntityServer — Opt-in Forms: Response Received Notification', () => {
  function formRecord(overrides: Partial<FormResponseAlertForm> = {}): FormResponseAlertForm {
    return {
      ID: FORM_ID,
      Name: 'Customer Intake',
      OwnerUserID: OWNER_ID,
      Settings: JSON.stringify({ anonymousAllowed: true, captchaRequired: false, notifyOwnerOnResponse: true }),
      ...overrides,
    };
  }

  function installSeams(form: FormResponseAlertForm | null, sendResult: { success: boolean; errors?: string[] } = { success: true }) {
    const sent: Array<{ params: ExtendedSendNotificationParams; user: UserInfo }> = [];
    FormResponseEntityServer.NotificationSeams = {
      findForm: async () => form,
      send: async (params, user) => {
        sent.push({ params, user });
        return sendResult;
      },
    };
    return sent;
  }

  it('isOwnerResponseAlertEnabled defaults OFF and enables only for explicit notifyOwnerOnResponse: true', () => {
    expect(isOwnerResponseAlertEnabled(null)).toBe(false);
    expect(isOwnerResponseAlertEnabled(undefined)).toBe(false);
    expect(isOwnerResponseAlertEnabled('{}')).toBe(false);
    expect(isOwnerResponseAlertEnabled('{"notifyOwnerOnResponse":false}')).toBe(false);
    expect(isOwnerResponseAlertEnabled('{"notifyOwnerOnResponse":"true"}')).toBe(false);
    expect(isOwnerResponseAlertEnabled('not json')).toBe(false);
    expect(isOwnerResponseAlertEnabled('{"notifyOwnerOnResponse":true}')).toBe(true);
  });

  it('emits Forms: Response Received on a brand-new Complete Human response when opted in', async () => {
    const sent = installSeams(formRecord());
    const entity = makeResponseServer(
      { ID: RESPONSE_ID, FormID: FORM_ID, FormVersionID: VERSION_ID, FormDistributionID: DIST_ID, Status: 'Complete', Origin: 'Human' },
      false,
    );

    const saved = await entity.Save();

    expect(saved).toBe(true);
    expect(sent).toHaveLength(1);
    expect(sent[0].user).toBe(CONTEXT_USER);
    expect(sent[0].params).toMatchObject({
      userId: OWNER_ID,
      typeNameOrId: RESPONSE_RECEIVED_NOTIFICATION_TYPE,
      priority: 'Low',
      needsAction: false,
      sourceApplicationId: FORMS_APPLICATION_ID,
      resourceEntityName: FORM_RESPONSE_ENTITY_NAME,
      resourceRecordId: RESPONSE_ID,
      resourceConfiguration: {
        FormID: FORM_ID,
        FormResponseID: RESPONSE_ID,
        FormVersionID: VERSION_ID,
        FormDistributionID: DIST_ID,
      },
    });
    expect(sent[0].params.title).toContain('Customer Intake');
  });

  it('emits Forms: Response Received when a Partial Human response is promoted to Complete (seal path)', async () => {
    const sent = installSeams(formRecord());
    const entity = makeResponseServer(
      { ID: RESPONSE_ID, FormID: FORM_ID, FormVersionID: VERSION_ID, Status: 'Complete', Origin: 'Human' },
      true,
      { Status: 'Partial', Origin: 'Human' },
    );

    expect(await entity.Save()).toBe(true);
    expect(sent).toHaveLength(1);
    expect(sent[0].params.typeNameOrId).toBe('Forms: Response Received');
    expect(sent[0].params.userId).toBe(OWNER_ID);
  });

  it('does NOT emit when notifyOwnerOnResponse is omitted or false (no spam on public surveys)', async () => {
    const sentOmitted = installSeams(formRecord({ Settings: JSON.stringify({ anonymousAllowed: true, captchaRequired: false }) }));
    const e1 = makeResponseServer({ ID: RESPONSE_ID, FormID: FORM_ID, Status: 'Complete', Origin: 'Human' }, false);
    expect(await e1.Save()).toBe(true);
    expect(sentOmitted).toEqual([]);

    const sentFalse = installSeams(formRecord({ Settings: JSON.stringify({ notifyOwnerOnResponse: false }) }));
    const e2 = makeResponseServer({ ID: RESPONSE_ID, FormID: FORM_ID, Status: 'Complete', Origin: 'Human' }, false);
    expect(await e2.Save()).toBe(true);
    expect(sentFalse).toEqual([]);
  });

  it('does NOT emit for Partial autosaves, Disqualified responses, edits of already-Complete responses, Simulated responses, or ownerless forms', async () => {
    const sent = installSeams(formRecord());

    const partial = makeResponseServer({ ID: RESPONSE_ID, FormID: FORM_ID, Status: 'Partial', Origin: 'Human' }, false);
    expect(await partial.Save()).toBe(true);

    const disqualified = makeResponseServer({ ID: RESPONSE_ID, FormID: FORM_ID, Status: 'Disqualified', Origin: 'Human' }, false);
    expect(await disqualified.Save()).toBe(true);

    const reEdit = makeResponseServer(
      { ID: RESPONSE_ID, FormID: FORM_ID, Status: 'Complete', Origin: 'Human' },
      true,
      { Status: 'Complete', Origin: 'Human' },
    );
    expect(await reEdit.Save()).toBe(true);

    const simulated = makeResponseServer({ ID: RESPONSE_ID, FormID: FORM_ID, Status: 'Complete', Origin: 'Simulated' }, false);
    simulated.AuthorizedSimulatedWrite = true;
    expect(await simulated.Save()).toBe(true);

    const failedSave = makeResponseServer({ ID: RESPONSE_ID, FormID: FORM_ID, Status: 'Complete', Origin: 'Human' }, false, {}, false);
    expect(await failedSave.Save()).toBe(false);

    expect(sent).toEqual([]);

    const sentNoOwner = installSeams(formRecord({ OwnerUserID: null }));
    const noOwner = makeResponseServer({ ID: RESPONSE_ID, FormID: FORM_ID, Status: 'Complete', Origin: 'Human' }, false);
    expect(await noOwner.Save()).toBe(true);
    expect(sentNoOwner).toEqual([]);
  });

  it('keeps Save() successful when NotificationEngine throws or returns failure (best-effort)', async () => {
    FormResponseEntityServer.NotificationSeams = {
      findForm: async () => formRecord(),
      send: async () => {
        throw new Error('NotificationEngine down');
      },
    };
    const e1 = makeResponseServer({ ID: RESPONSE_ID, FormID: FORM_ID, Status: 'Complete', Origin: 'Human' }, false);
    expect(await e1.Save()).toBe(true);

    installSeams(formRecord(), { success: false, errors: ['Type not seeded yet'] });
    const e2 = makeResponseServer({ ID: RESPONSE_ID, FormID: FORM_ID, Status: 'Complete', Origin: 'Human' }, false);
    expect(await e2.Save()).toBe(true);
  });
});
