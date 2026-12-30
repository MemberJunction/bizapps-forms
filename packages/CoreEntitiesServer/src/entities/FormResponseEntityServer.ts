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
import { BaseEntity, type EntitySaveOptions, type ValidationResult } from '@memberjunction/core';
import { RegisterClass } from '@memberjunction/global';
import { mjBizAppsFormsFormResponseEntity } from '@mj-biz-apps/forms-entities';
import { addViolations, refuseIfUnvalidated, storedValue, untrackedUpdateViolation } from './entity-refusal.js';
import { FORMS_ENTITY } from '../shared/entity-names.js';

export const FORM_RESPONSE_ENTITY_NAME = FORMS_ENTITY.FormResponse;

@RegisterClass(BaseEntity, FORM_RESPONSE_ENTITY_NAME)
export class FormResponseEntityServer extends mjBizAppsFormsFormResponseEntity {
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
    return super.Save(options);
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
