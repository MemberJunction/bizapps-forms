/**
 * Workstream 2 — Live Split Tests (A/B) in MJ Forms (spec §3.4).
 *
 * Implements:
 * - `FormsSurfaceAdapter` (`SurfaceKind = 'Form'`) for sticky human respondent assignment.
 * - Server-backed `FormRenderProof` issuance, single-claim exposure recording (`Forms.RecordDisplayedArm`),
 *   and authoritative arm reconstruction during `SaveResponse` (client-supplied variant IDs are NEVER trusted).
 * - Launch-time `FormArmV1` validation and manual rubric-pass goal snapshot aggregation.
 * - Absolute isolation from Simulated study interviews.
 */
import { createHash, randomBytes } from 'node:crypto';
import { RunView, type DatabaseProviderBase, type UserInfo } from '@memberjunction/core';
import { BaseSingleton, UUIDsEqual } from '@memberjunction/global';
import {
  ApplyFormArmV1Overrides,
  AssertLiveSplitTestOrigin,
  ComputeFormArmCanonicalJSON,
  quoteSqlString,
  ValidateFormArmV1Overrides,
  type FormArmV1,
  type FormArmValidationTarget,
  type FormResponseOrigin,
  type mjBizAppsFormsFormRenderProofEntity,
} from '@mj-biz-apps/forms-entities';
import { AFFECTED_ROWS_ALIAS, affectedRows } from '../shared/affected-rows.js';
import { formsProcedureCall } from '../shared/forms-procedure.js';

/** Canonical subject reference aligned with `@memberjunction/split-tests-client`. */
export interface FormSplitTestSubjectRef {
  SubjectKind: 'Principal' | 'Visitor';
  EntityID?: string | null;
  RecordID?: string | null;
  VisitorID?: string | null;
}

/** Context supplied by `GetRespondentForm` to resolve a sticky split-test subject. */
export interface FormsSurfaceContext {
  FormID: string;
  FormVersionID: string;
  DistributionID: string | null;
  /** Verified Common Person ID when accessed via a personal link. */
  RespondentPersonID?: string | null;
  /** Common People Entity ID for principal assignment. */
  PersonEntityID?: string | null;
  /** Consented, reload-stable server visitor ID (HttpOnly cookie); null if unconsented. */
  ConsentedVisitorID?: string | null;
  /** Whether the respondent granted functional experiment cookie consent. */
  HasFunctionalConsent: boolean;
  /** Optional inbound cross-channel `?mj_stg=` carryover token. */
  CarryoverToken?: string | null;
  /** Base form structure being rendered. */
  BaseTarget: FormArmValidationTarget;
}

/** Assignment descriptor passed into {@link FormsSurfaceAdapter.ApplyVariant}. */
export interface FormSplitTestAssignment {
  AssignmentID: string;
  SplitTestID: string;
  VariantID: string;
  VariantKey: string;
  IsControl: boolean;
  IsHoldout: boolean;
  ArmOverride: FormArmV1 | null;
}

/** Rendered arm output returned by {@link FormsSurfaceAdapter.ApplyVariant}. */
export interface FormsSurfaceAppliedVariant {
  FormID: string;
  FormVersionID: string;
  VariantID: string;
  VariantKey: string;
  IsHoldout: boolean;
  EffectiveTarget: FormArmValidationTarget;
  ArmHash: string;
}

/** Server-backed presentation proof persisted behind an opaque handle handed to the browser. */
export interface FormRenderProofRecord {
  HandleHash: string;
  FormExperimentID: string;
  FormID: string;
  FormVersionID: string;
  FormDistributionID: string | null;
  SplitTestID: string;
  SplitTestAssignmentID: string;
  SplitTestVariantID: string;
  VariantKey: string;
  ArmHash: string;
  ArmOverride: FormArmV1 | null;
  RespondentSubjectKey: string;
  ExposedAt: Date | null;
  ClaimedAt: Date | null;
  FormResponseID: string | null;
  ExpiresAt: Date;
}

/** Durable store contract for server-backed render proofs. */
export interface IFormRenderProofStore {
  SaveProof(proof: FormRenderProofRecord): Promise<void>;
  FindByHandleHash(handleHash: string): Promise<FormRenderProofRecord | null>;
  ClaimExposureOnce(handleHash: string, exposedAt: Date): Promise<boolean>;
  /**
   * Atomically binds a render proof to `formResponseId` inside the save transaction
   * (`SET FormResponseID = @id, ClaimedAt = @now WHERE FormResponseID IS NULL OR FormResponseID = @id`).
   * Returns `false` if already claimed by a different response (preventing replay).
   */
  ClaimResponseOnce(handleHash: string, formResponseId: string, claimedAt: Date): Promise<boolean>;
}

/** In-memory render-proof store for unit tests and ephemeral validation harnesses. */
export class InMemoryFormRenderProofStore implements IFormRenderProofStore {
  private readonly proofs = new Map<string, FormRenderProofRecord>();

  public async SaveProof(proof: FormRenderProofRecord): Promise<void> {
    this.proofs.set(proof.HandleHash, { ...proof });
  }

  public async FindByHandleHash(handleHash: string): Promise<FormRenderProofRecord | null> {
    const found = this.proofs.get(handleHash);
    return found ? { ...found } : null;
  }

  public async ClaimExposureOnce(handleHash: string, exposedAt: Date): Promise<boolean> {
    const found = this.proofs.get(handleHash);
    if (!found || found.ExposedAt !== null) {
      return false;
    }
    found.ExposedAt = exposedAt;
    return true;
  }

  public async ClaimResponseOnce(
    handleHash: string,
    formResponseId: string,
    claimedAt: Date,
  ): Promise<boolean> {
    const found = this.proofs.get(handleHash);
    if (!found) {
      return false;
    }
    if (found.FormResponseID !== null) {
      return UUIDsEqual(found.FormResponseID, formResponseId);
    }
    found.FormResponseID = formResponseId;
    found.ClaimedAt = claimedAt;
    return true;
  }
}

/**
 * Production database-backed render-proof store persisted in `MJ_BizApps_Forms: Form Render Proofs`
 * (`UQ_FormRenderProof_TokenHash`).
 */
export class DatabaseFormRenderProofStore implements IFormRenderProofStore {
  constructor(
    private readonly provider: DatabaseProviderBase,
    private readonly contextUser: UserInfo,
  ) {}

  public async SaveProof(proof: FormRenderProofRecord): Promise<void> {
    const entity = await this.provider.GetEntityObject<mjBizAppsFormsFormRenderProofEntity>(
      'MJ_BizApps_Forms: Form Render Proofs',
      this.contextUser,
    );
    entity.NewRecord();
    entity.FormExperimentID = proof.FormExperimentID;
    entity.FormID = proof.FormID;
    entity.FormVersionID = proof.FormVersionID;
    entity.FormDistributionID = proof.FormDistributionID;
    entity.SplitTestAssignmentID = proof.SplitTestAssignmentID;
    entity.SplitTestVariantID = proof.SplitTestVariantID;
    entity.RespondentSubjectKey = proof.RespondentSubjectKey;
    entity.ArmContentHash = proof.ArmHash;
    entity.ArmOverrideJSON = proof.ArmOverride ? JSON.stringify(proof.ArmOverride) : null;
    entity.ProofTokenHash = proof.HandleHash;
    entity.ExposedAt = proof.ExposedAt;
    entity.ClaimedAt = proof.ClaimedAt;
    entity.ExpiresAt = proof.ExpiresAt;
    entity.FormResponseID = proof.FormResponseID;
    const saved = await entity.Save();
    if (!saved) {
      throw new Error(
        `Could not persist FormRenderProof: ${entity.LatestResult?.CompleteMessage ?? 'save failed'}`,
      );
    }
  }

  public async FindByHandleHash(handleHash: string): Promise<FormRenderProofRecord | null> {
    const rv = new RunView(this.provider);
    const res = await rv.RunView<mjBizAppsFormsFormRenderProofEntity>(
      {
        EntityName: 'MJ_BizApps_Forms: Form Render Proofs',
        ExtraFilter: `ProofTokenHash = ${quoteSqlString(handleHash)}`,
        MaxRows: 1,
        ResultType: 'entity_object',
      },
      this.contextUser,
    );
    if (!res.Success) {
      throw new Error(
        `Could not load FormRenderProof: ${res.ErrorMessage ?? 'query failed'}`,
      );
    }
    const row = res.Results[0];
    if (!row) return null;
    let parsedArm: FormArmV1 | null = null;
    if (row.ArmOverrideJSON) {
      try {
        parsedArm = JSON.parse(row.ArmOverrideJSON) as FormArmV1;
      } catch {
        parsedArm = null;
      }
    }
    return {
      HandleHash: row.ProofTokenHash,
      FormExperimentID: row.FormExperimentID,
      FormID: row.FormID,
      FormVersionID: row.FormVersionID,
      FormDistributionID: row.FormDistributionID ?? null,
      SplitTestID: '',
      SplitTestAssignmentID: row.SplitTestAssignmentID,
      SplitTestVariantID: row.SplitTestVariantID,
      VariantKey: parsedArm?.ArmKey ?? '',
      ArmHash: row.ArmContentHash,
      ArmOverride: parsedArm,
      RespondentSubjectKey: row.RespondentSubjectKey,
      ExposedAt: row.ExposedAt ? new Date(row.ExposedAt) : null,
      ClaimedAt: row.ClaimedAt ? new Date(row.ClaimedAt) : null,
      FormResponseID: row.FormResponseID ?? null,
      ExpiresAt: new Date(row.ExpiresAt),
    };
  }

  public async ClaimExposureOnce(handleHash: string, exposedAt: Date): Promise<boolean> {
    const rv = new RunView(this.provider);
    const res = await rv.RunView<mjBizAppsFormsFormRenderProofEntity>(
      {
        EntityName: 'MJ_BizApps_Forms: Form Render Proofs',
        ExtraFilter: `ProofTokenHash = ${quoteSqlString(handleHash)}`,
        MaxRows: 1,
        ResultType: 'entity_object',
      },
      this.contextUser,
    );
    const row = res.Success ? res.Results[0] : undefined;
    if (!row || row.ExposedAt != null) {
      return false;
    }
    row.ExposedAt = exposedAt;
    return await row.Save();
  }

  public async ClaimResponseOnce(
    handleHash: string,
    formResponseId: string,
    claimedAt: Date,
  ): Promise<boolean> {
    // Atomic single-statement claim when provider supports ExecuteSQL (eliminates TOCTOU race):
    // SQL Server uses the roles-only guarded procedure spFormRenderProofClaimResponseOnce (#338);
    // PostgreSQL uses the raw conditional UPDATE wrapped in AffectedRowCountSQL.
    const entity =
      typeof this.provider.EntityByName === 'function'
        ? this.provider.EntityByName('MJ_BizApps_Forms: Form Render Proofs')
        : null;
    if (entity && typeof this.provider.ExecuteSQL === 'function') {
      const isoNow = claimedAt.toISOString();
      let sql: string;
      if (this.provider.PlatformKey !== 'postgresql') {
        sql = formsProcedureCall(
          this.provider,
          'MJ_BizApps_Forms: Form Render Proofs',
          'spFormRenderProofClaimResponseOnce',
          {
            ProofTokenHash: handleHash,
            FormResponseID: formResponseId,
            ClaimedAt: isoNow,
          },
        );
      } else {
        const table = this.provider.QuoteSchemaAndView(entity.SchemaName, entity.BaseTable);
        const q = (col: string): string => this.provider.QuoteIdentifier(col);
        const updateSql =
          `UPDATE ${table} SET ${q('FormResponseID')} = ${quoteSqlString(formResponseId)}, ` +
          `${q('ClaimedAt')} = ${quoteSqlString(isoNow)} ` +
          `WHERE ${q('ProofTokenHash')} = ${quoteSqlString(handleHash)} ` +
          `AND (${q('FormResponseID')} IS NULL OR ${q('FormResponseID')} = ${quoteSqlString(formResponseId)})`;
        sql = this.provider.Dialect.AffectedRowCountSQL(updateSql, AFFECTED_ROWS_ALIAS);
      }
      const rows = await this.provider.ExecuteSQL<Record<string, unknown>>(sql, undefined, undefined, this.contextUser);
      const count = affectedRows(rows);
      return count === 1;
    }

    // Fallback for lightweight unit-test providers without SQL execution
    const rv = new RunView(this.provider);
    const res = await rv.RunView<mjBizAppsFormsFormRenderProofEntity>(
      {
        EntityName: 'MJ_BizApps_Forms: Form Render Proofs',
        ExtraFilter: `ProofTokenHash = ${quoteSqlString(handleHash)}`,
        MaxRows: 1,
        ResultType: 'entity_object',
      },
      this.contextUser,
    );
    const row = res.Success ? res.Results[0] : undefined;
    if (!row) {
      return false;
    }
    if (row.FormResponseID != null) {
      return UUIDsEqual(row.FormResponseID, formResponseId);
    }
    row.FormResponseID = formResponseId;
    row.ClaimedAt = claimedAt;
    return await row.Save();
  }
}

/** Default server render-proof validity window (24 hours for multi-page / paused form sittings). */
export const DEFAULT_RENDER_PROOF_TTL_MS = 24 * 60 * 60 * 1000; // 24h sitting window for render proofs

/**
 * Forms surface adapter (`SurfaceKind = 'Form'`) bridging MJ Forms to the core Split Test Engine.
 */
export class FormsSurfaceAdapter {
  public readonly SurfaceKind = 'Form' as const;
  public readonly AdapterName = 'FormsSurfaceAdapter';

  /**
   * Resolves the sticky subject:
   * - Known respondent (personal link) → `Principal` (Common Person).
   * - Anonymous respondent with functional consent → `Visitor`.
   * - Anonymous without consent / blocked cookies → `null` (serves untracked control outside stats).
   */
  public ResolveSubject(context: FormsSurfaceContext): FormSplitTestSubjectRef | null {
    if (context.RespondentPersonID && context.PersonEntityID) {
      return {
        SubjectKind: 'Principal',
        EntityID: context.PersonEntityID,
        RecordID: context.RespondentPersonID,
        VisitorID: context.HasFunctionalConsent ? (context.ConsentedVisitorID ?? null) : null,
      };
    }
    if (context.HasFunctionalConsent && context.ConsentedVisitorID) {
      return {
        SubjectKind: 'Visitor',
        VisitorID: context.ConsentedVisitorID,
      };
    }
    return null;
  }

  public ExtractCarryoverToken(context: FormsSurfaceContext): string | null {
    const trimmed = context.CarryoverToken?.trim();
    return trimmed && trimmed.length > 0 ? trimmed : null;
  }

  public ApplyVariant(
    context: FormsSurfaceContext,
    assignment: FormSplitTestAssignment,
  ): FormsSurfaceAppliedVariant {
    const effectiveArm = assignment.IsHoldout ? null : assignment.ArmOverride;
    const effectiveTarget = effectiveArm
      ? ApplyFormArmV1Overrides(context.BaseTarget, effectiveArm)
      : context.BaseTarget;
    const armHash = effectiveArm
      ? sha256Hex(ComputeFormArmCanonicalJSON(effectiveArm))
      : sha256Hex(`control:${context.FormVersionID}`);

    return {
      FormID: context.FormID,
      FormVersionID: context.FormVersionID,
      VariantID: assignment.VariantID,
      VariantKey: assignment.VariantKey,
      IsHoldout: assignment.IsHoldout,
      EffectiveTarget: effectiveTarget,
      ArmHash: armHash,
    };
  }
}

export class FormSplitTestEngine extends BaseSingleton<FormSplitTestEngine> {
  public static get Instance(): FormSplitTestEngine {
    return super.getInstance<FormSplitTestEngine>();
  }

  /**
   * Validates every arm override payload against the published FormVersion before launching an experiment.
   */
  public ValidateLaunchArms(
    target: FormArmValidationTarget,
    arms: ReadonlyArray<{ VariantKey: string; ArmOverride: unknown }>,
  ): { Valid: boolean; Errors: string[] } {
    const errors: string[] = [];
    for (const arm of arms) {
      if (arm.ArmOverride === null || arm.ArmOverride === undefined) continue;
      const result = ValidateFormArmV1Overrides(target, arm.ArmOverride);
      if (!result.Valid) {
        errors.push(...result.Errors.map((err) => `[Arm ${arm.VariantKey}] ${err}`));
      }
    }
    return { Valid: errors.length === 0, Errors: errors };
  }

  /**
   * Issues an opaque server-backed render proof handle on `GetRespondentForm`.
   * Rejects Simulated origin unconditionally.
   */
  public async IssueRenderProof(input: {
    Origin: FormResponseOrigin;
    FormExperimentID: string;
    Context: FormsSurfaceContext;
    Assignment: FormSplitTestAssignment;
    SubjectKey: string;
    Store: IFormRenderProofStore;
    Now?: Date;
    TtlMs?: number;
  }): Promise<{ OpaqueHandle: string; Applied: FormsSurfaceAppliedVariant }> {
    AssertLiveSplitTestOrigin(input.Origin);
    const adapter = new FormsSurfaceAdapter();
    const applied = adapter.ApplyVariant(input.Context, input.Assignment);
    const rawHandle = `mjf_rp_${randomBytes(24).toString('base64url')}`;
    const handleHash = sha256Hex(rawHandle);
    const now = input.Now ?? new Date();
    const expiresAt = new Date(now.getTime() + (input.TtlMs ?? DEFAULT_RENDER_PROOF_TTL_MS));

    await input.Store.SaveProof({
      HandleHash: handleHash,
      FormExperimentID: input.FormExperimentID,
      FormID: input.Context.FormID,
      FormVersionID: input.Context.FormVersionID,
      FormDistributionID: input.Context.DistributionID,
      SplitTestID: input.Assignment.SplitTestID,
      SplitTestAssignmentID: input.Assignment.AssignmentID,
      SplitTestVariantID: input.Assignment.VariantID,
      VariantKey: input.Assignment.VariantKey,
      ArmHash: applied.ArmHash,
      ArmOverride: input.Assignment.IsHoldout ? null : input.Assignment.ArmOverride,
      RespondentSubjectKey: input.SubjectKey,
      ExposedAt: null,
      ClaimedAt: null,
      FormResponseID: null,
      ExpiresAt: expiresAt,
    });

    return { OpaqueHandle: rawHandle, Applied: applied };
  }

  /**
   * `Forms.RecordDisplayedArm` — verifies the opaque render proof, atomically claims first exposure
   * so widget refreshes/retries never double-count, and returns whether the core engine should record exposure.
   */
  public async RecordDisplayedArm(input: {
    OpaqueHandle: string;
    SubjectKey: string;
    Store: IFormRenderProofStore;
    Now?: Date;
  }): Promise<{
    FirstExposureClaimed: boolean;
    AssignmentID: string;
    VariantID: string;
    SplitTestID: string;
  }> {
    const now = input.Now ?? new Date();
    const handleHash = sha256Hex(input.OpaqueHandle);
    const proof = await input.Store.FindByHandleHash(handleHash);
    if (!proof) {
      throw new Error('Invalid render proof handle.');
    }
    if (proof.ExpiresAt.getTime() < now.getTime()) {
      throw new Error('Render proof handle has expired.');
    }
    if (proof.RespondentSubjectKey !== input.SubjectKey) {
      throw new Error('Render proof subject mismatch.');
    }
    const claimed = await input.Store.ClaimExposureOnce(handleHash, now);
    return {
      FirstExposureClaimed: claimed,
      AssignmentID: proof.SplitTestAssignmentID,
      VariantID: proof.SplitTestVariantID,
      SplitTestID: proof.SplitTestID,
    };
  }

  /**
   * Verifies a server-backed render proof BEFORE `persistSubmission` creates the `FormResponse` row
   * (so `FK_FormRenderProof_Response` is respected when `ClaimResponseOnce` runs right after insert
   * inside the same transaction).
   */
  public async VerifyRenderProofForSave(input: {
    Origin: FormResponseOrigin;
    OpaqueHandle: string;
    SubjectKey: string;
    FormID: string;
    FormVersionID: string;
    FormDistributionID?: string | null;
    BaseTarget: FormArmValidationTarget;
    Store: IFormRenderProofStore;
    Now?: Date;
  }): Promise<{
    HandleHash: string;
    SplitTestID: string;
    SplitTestAssignmentID: string;
    SplitTestVariantID: string;
    VariantKey: string;
    EffectiveTarget: FormArmValidationTarget;
  }> {
    AssertLiveSplitTestOrigin(input.Origin);
    const now = input.Now ?? new Date();
    const handleHash = sha256Hex(input.OpaqueHandle);
    const proof = await input.Store.FindByHandleHash(handleHash);
    if (!proof) {
      throw new Error('SaveResponse refused: unknown render proof handle.');
    }
    if (proof.ExpiresAt.getTime() < now.getTime()) {
      throw new Error('SaveResponse refused: expired render proof handle.');
    }
    if (proof.RespondentSubjectKey !== input.SubjectKey) {
      throw new Error('SaveResponse refused: render proof belongs to another respondent.');
    }
    if (!UUIDsEqual(proof.FormID, input.FormID)) {
      throw new Error('SaveResponse refused: render proof FormID mismatch.');
    }
    if (!UUIDsEqual(proof.FormVersionID, input.FormVersionID)) {
      throw new Error('SaveResponse refused: render proof FormVersionID mismatch.');
    }
    const expectedDist = proof.FormDistributionID ?? null;
    const actualDist = input.FormDistributionID ?? null;
    if (expectedDist !== actualDist && !(expectedDist && actualDist && UUIDsEqual(expectedDist, actualDist))) {
      throw new Error('SaveResponse refused: render proof FormDistributionID mismatch.');
    }
    if (proof.ExposedAt === null) {
      throw new Error('SaveResponse refused: render proof was never recorded as displayed (ExposedAt is null).');
    }
    const effectiveTarget = proof.ArmOverride
      ? ApplyFormArmV1Overrides(input.BaseTarget, proof.ArmOverride)
      : input.BaseTarget;

    return {
      HandleHash: handleHash,
      SplitTestID: proof.SplitTestID,
      SplitTestAssignmentID: proof.SplitTestAssignmentID,
      SplitTestVariantID: proof.SplitTestVariantID,
      VariantKey: proof.VariantKey,
      EffectiveTarget: effectiveTarget,
    };
  }

  /**
   * Authoritatively resolves and atomically consumes the rendered arm during `SaveResponse`
   * from the server-backed proof. Verifies form, version, distribution, exposure, and single-response
   * ownership so a render proof can never be replayed across multiple responses.
   */
  public async ResolveRenderProofForSave(input: {
    Origin: FormResponseOrigin;
    OpaqueHandle: string;
    SubjectKey: string;
    FormID: string;
    FormVersionID: string;
    FormDistributionID?: string | null;
    FormResponseID: string;
    BaseTarget: FormArmValidationTarget;
    Store: IFormRenderProofStore;
    Now?: Date;
  }): Promise<{
    SplitTestID: string;
    SplitTestAssignmentID: string;
    SplitTestVariantID: string;
    VariantKey: string;
    EffectiveTarget: FormArmValidationTarget;
  }> {
    const now = input.Now ?? new Date();
    const verified = await this.VerifyRenderProofForSave({
      Origin: input.Origin,
      OpaqueHandle: input.OpaqueHandle,
      SubjectKey: input.SubjectKey,
      FormID: input.FormID,
      FormVersionID: input.FormVersionID,
      FormDistributionID: input.FormDistributionID,
      BaseTarget: input.BaseTarget,
      Store: input.Store,
      Now: now,
    });
    const claimed = await input.Store.ClaimResponseOnce(verified.HandleHash, input.FormResponseID, now);
    if (!claimed) {
      throw new Error('SaveResponse refused: render proof handle has already been claimed by another response.');
    }
    return {
      SplitTestID: verified.SplitTestID,
      SplitTestAssignmentID: verified.SplitTestAssignmentID,
      SplitTestVariantID: verified.SplitTestVariantID,
      VariantKey: verified.VariantKey,
      EffectiveTarget: verified.EffectiveTarget,
    };
  }

  /**
   * Builds `ComputeSnapshotsInput.ManualGoalMetrics` (`${VariantID}:${GoalID}`) for live Human
   * completion and rubric-pass goals, counting distinct eligible exposed assignments.
   */
  public BuildManualRubricGoalMetrics(input: {
    GoalID: string;
    RubricPassThreshold: number;
    Responses: ReadonlyArray<{
      Origin: FormResponseOrigin;
      AssignmentID: string | null;
      VariantID: string | null;
      IsExposed: boolean;
      Status: 'Complete' | 'Partial' | 'Disqualified';
      NormalizedRubricScore: number | null;
    }>;
  }): Record<string, { ConversionsCount: number; ValueSum: number }> {
    const convertedAssignmentsByVariant = new Map<string, Set<string>>();
    const valueSumByVariant = new Map<string, number>();

    for (const r of input.Responses) {
      if (r.Origin !== 'Human') continue;
      if (!r.IsExposed || r.Status !== 'Complete' || !r.AssignmentID || !r.VariantID) continue;
      if (r.NormalizedRubricScore === null || r.NormalizedRubricScore < input.RubricPassThreshold) {
        continue;
      }
      const seen = convertedAssignmentsByVariant.get(r.VariantID) ?? new Set<string>();
      if (seen.has(r.AssignmentID)) continue;
      seen.add(r.AssignmentID);
      convertedAssignmentsByVariant.set(r.VariantID, seen);
      valueSumByVariant.set(
        r.VariantID,
        (valueSumByVariant.get(r.VariantID) ?? 0) + r.NormalizedRubricScore,
      );
    }

    const metrics: Record<string, { ConversionsCount: number; ValueSum: number }> = {};
    for (const [variantId, assignments] of convertedAssignmentsByVariant.entries()) {
      metrics[`${variantId}:${input.GoalID}`] = {
        ConversionsCount: assignments.size,
        ValueSum: Math.round((valueSumByVariant.get(variantId) ?? 0) * 1_000_000) / 1_000_000,
      };
    }
    return metrics;
  }
}

function sha256Hex(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}
