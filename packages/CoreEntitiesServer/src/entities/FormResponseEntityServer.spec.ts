import { describe, it, expect } from 'vitest';
import { ValidationResult } from '@memberjunction/core';
import { FormResponseEntityServer } from './FormResponseEntityServer.js';

function makeResponseServer(fields: Record<string, unknown>, isSaved = false, oldValues: Record<string, unknown> = {}): FormResponseEntityServer {
  const inst = Object.create(FormResponseEntityServer.prototype) as FormResponseEntityServer & Record<string, unknown>;
  inst.AuthorizedSimulatedWrite = false;
  Object.defineProperty(inst, 'IsSaved', { get: () => isSaved, configurable: true });
  Object.defineProperty(inst, 'EntityInfo', {
    get: () => ({ Name: 'MJ_BizApps_Forms: Form Responses', TrackRecordChanges: true }),
    configurable: true,
  });
  Object.defineProperty(inst, 'RespondentPersonID', { get: () => fields['RespondentPersonID'] ?? null, configurable: true });
  Object.defineProperty(inst, 'AnonymousSessionID', { get: () => fields['AnonymousSessionID'] ?? null, configurable: true });
  Object.defineProperty(inst, 'FormDistributionID', { get: () => fields['FormDistributionID'] ?? null, configurable: true });
  inst.GetFieldByName = ((name: string) => ({
    Name: name,
    Value: fields[name],
    OldValue: oldValues[name] ?? fields[name],
  })) as unknown as FormResponseEntityServer['GetFieldByName'];
  // Stub BaseEntity.ValidateAsync on prototype chain via direct instance override of super call target
  Object.setPrototypeOf(
    Object.getPrototypeOf(inst),
    Object.assign(Object.create(Object.getPrototypeOf(Object.getPrototypeOf(inst))), {
      ValidateAsync: async () => {
        const vr = new ValidationResult();
        vr.Success = true;
        return vr;
      },
    }),
  );
  return inst;
}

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
