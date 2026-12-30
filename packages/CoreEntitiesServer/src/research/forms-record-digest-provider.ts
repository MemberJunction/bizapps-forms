/**
 * Concrete MJ Forms Record Digest integration bound to Pillar 1 Milestone #1 contracts:
 *
 * 1. `FormsRecordDigestSourceProvider`: structural drop-in implementation of
 *    `@memberjunction/record-digests-base`'s `IRecordDigestSourceProvider` (`ProviderKey =
 *    'bizapps-forms:direct-answers'`). Enforces Decision 6 (`AllowRecordDigestUse = 1` opt-in,
 *    default OFF), `Origin = 'Human'` only, `Status = 'Complete'`, verified `RespondentPersonID`,
 *    and study exclusion + knowledge-cutoff boundaries.
 *
 * 2. `FormsRecordDigestReader`: reads pinned `RecordDigestPersonaProjection` snapshots via MJ's
 *    `RecordDigestGetOperation` (or `MJ: Record Digests` entity fallback) and enforces
 *    `AssertDigestSatisfiesStudyExclusion` before handing any dossier to a simulated persona.
 */
import { createHash } from 'node:crypto';
import type { IMetadataProvider, IRunViewProvider, UserInfo } from '@memberjunction/core';
import { UUIDsEqual } from '@memberjunction/global';
import {
  AssertDigestSatisfiesStudyExclusion,
  EvaluateFormDigestUseEligibility,
  RecordDigestSnapshotFromPersonaProjection,
  type FormResponseOrigin,
  type FormsRecordDigestEvidenceItem,
  type IRecordDigestReader,
  type RecordDigestPersonaProjection,
  type RecordDigestReadRequest,
  type RecordDigestSnapshot,
} from '@mj-biz-apps/forms-entities';
import { FORMS_ENTITY } from '../shared/entity-names.js';

export const FORMS_RECORD_DIGEST_PROVIDER_KEY = 'bizapps-forms:direct-answers';

/** Structural mirror of Milestone #1 `RecordDigestCollectionContext` for Forms direct answers. */
export interface FormsRecordDigestCollectionContext {
  TargetEntityID: string;
  TargetEntityName: string;
  TargetRecordID: string;
  BuildUser: UserInfo;
  ReaderRoleID: string;
  Provider: IMetadataProvider & IRunViewProvider;
  RemainingRecords: number;
  Profile: {
    Purpose: string;
    ReaderRoleID: string;
    ExcludedEntityNames?: readonly string[];
    ExcludedRecordIDs?: readonly string[];
    ExcludedSourceKeys?: readonly string[];
    KnowledgeCutoffISO?: string | null;
  };
}

/** Structural mirror of Milestone #1 `RecordDigestCollectionResult`. */
export interface FormsRecordDigestCollectionResult {
  Evidence: FormsRecordDigestEvidenceItem[];
  HeldCandidates: never[];
  CostUSD: number;
  RecordsExamined: number;
  LimitHit?: 'MaxRecords' | null;
  RevocationDependencies: Array<{ ScopeKind: 'Entity' | 'Form' | 'Record'; ScopeKey: string }>;
}

interface RawFormRow {
  ID: string;
  Name?: string | null;
  AllowRecordDigestUse?: boolean | number | null;
}

interface RawResponseRow {
  ID: string;
  FormID: string;
  FormVersionID?: string | null;
  Status?: string | null;
  Origin?: FormResponseOrigin | null;
  RespondentPersonID?: string | null;
  SubmittedAt?: string | Date | null;
}

interface RawAnswerRow {
  ID: string;
  ResponseID: string;
  QuestionID: string;
  TextValue?: string | null;
  NumericValue?: number | null;
  BooleanValue?: boolean | null;
}

/**
 * Optional `forms.direct-answers` source provider for Pillar 1 `RecordDigestSourceProviderRegistry`.
 * Never reads anonymous or simulated responses, and never reads forms where `AllowRecordDigestUse`
 * is false/0 (default OFF).
 */
export class FormsRecordDigestSourceProvider {
  public readonly ProviderKey = FORMS_RECORD_DIGEST_PROVIDER_KEY;
  public readonly ProviderVersion = '1.0.0';
  public readonly SupportedKinds = ['Plugin', 'RelatedEntity'] as const;

  public ValidateConfiguration(source: { ProviderKey?: string | null; Kind?: string | null }): {
    Valid: boolean;
    Errors: string[];
  } {
    const errors: string[] = [];
    if (source.ProviderKey && source.ProviderKey.trim().toLowerCase() !== this.ProviderKey) {
      errors.push(`Expected ProviderKey '${this.ProviderKey}', got '${source.ProviderKey}'.`);
    }
    if (source.Kind && source.Kind !== 'Plugin' && source.Kind !== 'RelatedEntity') {
      errors.push(`Unsupported source Kind '${source.Kind}' for Forms direct-answer contributor.`);
    }
    return { Valid: errors.length === 0, Errors: errors };
  }

  public async Collect(context: FormsRecordDigestCollectionContext): Promise<FormsRecordDigestCollectionResult> {
    if (context.Profile.ExcludedSourceKeys?.includes(this.ProviderKey)) {
      return { Evidence: [], HeldCandidates: [], CostUSD: 0, RecordsExamined: 0, RevocationDependencies: [] };
    }
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(context.TargetRecordID)) {
      return { Evidence: [], HeldCandidates: [], CostUSD: 0, RecordsExamined: 0, RevocationDependencies: [] };
    }

    const formsResult = await context.Provider.RunView<RawFormRow>(
      {
        EntityName: FORMS_ENTITY.Form,
        ExtraFilter: 'AllowRecordDigestUse = 1',
        ResultType: 'simple',
      },
      context.BuildUser,
    );
    if (!formsResult.Success || !formsResult.Results?.length) {
      return { Evidence: [], HeldCandidates: [], CostUSD: 0, RecordsExamined: 0, RevocationDependencies: [] };
    }

    const excludedFormIds = context.Profile.ExcludedRecordIDs ?? [];
    const allowedForms = new Map<string, RawFormRow>();
    for (const f of formsResult.Results) {
      if (Boolean(f.AllowRecordDigestUse) && !excludedFormIds.some((ex) => UUIDsEqual(ex, f.ID))) {
        allowedForms.set(f.ID.toLowerCase(), f);
      }
    }
    if (allowedForms.size === 0) {
      return { Evidence: [], HeldCandidates: [], CostUSD: 0, RecordsExamined: 0, RevocationDependencies: [] };
    }

    const respResult = await context.Provider.RunView<RawResponseRow>(
      {
        EntityName: FORMS_ENTITY.FormResponse,
        ExtraFilter: `RespondentPersonID='${context.TargetRecordID}' AND Status='Complete' AND Origin='Human'`,
        OrderBy: 'SubmittedAt DESC',
        MaxRows: Math.max(1, Math.min(context.RemainingRecords, 200)),
        ResultType: 'simple',
      },
      context.BuildUser,
    );
    if (!respResult.Success || !respResult.Results?.length) {
      return { Evidence: [], HeldCandidates: [], CostUSD: 0, RecordsExamined: 0, RevocationDependencies: [] };
    }

    const hasCutoff = context.Profile.KnowledgeCutoffISO !== undefined && context.Profile.KnowledgeCutoffISO !== null;
    const cutoffMs = hasCutoff ? Date.parse(context.Profile.KnowledgeCutoffISO!) : Number.NaN;
    if (hasCutoff && !Number.isFinite(cutoffMs)) {
      throw new Error(
        `Invalid KnowledgeCutoffISO '${context.Profile.KnowledgeCutoffISO}' in Record Digest profile; refusing fail-open collection.`,
      );
    }

    const eligibleResponses: RawResponseRow[] = [];
    for (const r of respResult.Results) {
      if (r.Origin !== 'Human') continue;
      const form = allowedForms.get((r.FormID ?? '').toLowerCase());
      const check = EvaluateFormDigestUseEligibility({
        FormID: r.FormID,
        AllowRecordDigestUse: Boolean(form?.AllowRecordDigestUse),
        Origin: r.Origin,
        ResponseStatus: (r.Status as 'Complete' | 'Partial' | 'Disqualified') ?? 'Partial',
        RespondentPersonID: r.RespondentPersonID ?? null,
        ExcludedFormIDs: excludedFormIds,
      });
      if (!check.Eligible) continue;
      if (hasCutoff) {
        if (!r.SubmittedAt) continue;
        const subMs = new Date(r.SubmittedAt).getTime();
        if (!Number.isFinite(subMs) || subMs > cutoffMs) continue;
      }
      eligibleResponses.push(r);
    }

    const evidence: FormsRecordDigestEvidenceItem[] = [];
    const revDeps: Array<{ ScopeKind: 'Entity' | 'Form' | 'Record'; ScopeKey: string }> = [];
    const nowIso = new Date().toISOString();

    for (const response of eligibleResponses) {
      if (evidence.length >= context.RemainingRecords) {
        return {
          Evidence: evidence,
          HeldCandidates: [],
          CostUSD: 0,
          RecordsExamined: respResult.Results.length,
          LimitHit: 'MaxRecords',
          RevocationDependencies: revDeps,
        };
      }
      const form = allowedForms.get(response.FormID.toLowerCase());
      const ansResult = await context.Provider.RunView<RawAnswerRow>(
        {
          EntityName: FORMS_ENTITY.FormResponseAnswer,
          ExtraFilter: `ResponseID='${response.ID}'`,
          ResultType: 'simple',
        },
        context.BuildUser,
      );
      const excerpts = (ansResult.Results ?? [])
        .map((a) => {
          if (a.TextValue && a.TextValue.trim()) return a.TextValue.trim();
          if (a.NumericValue !== null && a.NumericValue !== undefined) return String(a.NumericValue);
          if (a.BooleanValue !== null && a.BooleanValue !== undefined) return a.BooleanValue ? 'Yes' : 'No';
          return '';
        })
        .filter((s) => s.length > 0);
      if (excerpts.length === 0) continue;

      const summary = excerpts.join(' | ').slice(0, 1000);
      const submittedIso = response.SubmittedAt ? new Date(response.SubmittedAt).toISOString() : nowIso;
      const fingerprint = createHash('sha256')
        .update(`${response.ID}:${submittedIso}:${summary}`)
        .digest('hex');

      evidence.push({
        EvidenceID: `forms-response:${response.ID}`,
        SourceKey: this.ProviderKey,
        SourceKind: 'Plugin',
        OwnerApp: 'bizapps-forms',
        SourceEntityName: FORMS_ENTITY.FormResponse,
        SourceRecordID: response.ID,
        EvidenceLocator: `FormResponse:${response.ID}`,
        Title: `Form response — ${form?.Name ?? response.FormID}`,
        ExcerptText: summary,
        SourceDateISO: submittedIso,
        ObservedAtISO: nowIso,
        TrustTier: 'SelfReported',
        IdentityStatus: 'Verified',
        ConfidenceScore: 1,
        AccessRuleLabel: 'AllowRecordDigestUse=1;Origin=Human',
        ContentFingerprint: fingerprint,
        Metadata: {
          FormID: response.FormID,
          FormVersionID: response.FormVersionID ?? null,
          Origin: 'Human',
        },
      });
      revDeps.push({ ScopeKind: 'Form', ScopeKey: response.FormID });
    }

    return {
      Evidence: evidence,
      HeldCandidates: [],
      CostUSD: 0,
      RecordsExamined: respResult.Results.length,
      LimitHit: null,
      RevocationDependencies: revDeps,
    };
  }
}

/** Callback that invokes Milestone #1's `RecordDigestGetOperation` (or test double). */
export type RecordDigestProjectionFetcher = (params: {
  PersonID: string;
  DigestTypeKey: string;
  ExcludedFormIDs: string[];
  KnowledgeCutoffISO: string;
}) => Promise<{
  Projection: RecordDigestPersonaProjection;
  PolicyHash: string;
  IncludedFormIDs: string[];
  LatestEvidenceAvailableAt: string;
  ContainsUnconfirmedNamesake: boolean;
  ContainsSensitivePersonalAttributes: boolean;
} | null>;

/**
 * Production reader binding MJ Forms Simulated Respondents to Milestone #1's
 * `RecordDigestPersonaProjection` contract with hard zero-leak verification.
 */
export class FormsRecordDigestReader implements IRecordDigestReader {
  public constructor(private readonly fetchProjection: RecordDigestProjectionFetcher) {}

  public async ReadApprovedDigest(request: RecordDigestReadRequest): Promise<RecordDigestSnapshot | null> {
    const fetched = await this.fetchProjection({
      PersonID: request.PersonID,
      DigestTypeKey: request.DigestTypeKey,
      ExcludedFormIDs: request.ExclusionPolicy.ExcludedFormIDs,
      KnowledgeCutoffISO: request.ExclusionPolicy.KnowledgeCutoffAt,
    });
    if (!fetched) {
      return null;
    }

    if (request.MaxAgeDays !== null && request.MaxAgeDays > 0) {
      const generatedMs = Date.parse(fetched.Projection.AsOfAtISO);
      const maxAgeMs = request.MaxAgeDays * 86_400_000;
      if (!Number.isFinite(generatedMs) || Date.now() - generatedMs > maxAgeMs) {
        return null;
      }
    }

    const snapshot = RecordDigestSnapshotFromPersonaProjection(fetched.Projection, {
      EntityName: 'MJ_BizApps_Common: People',
      RecordID: request.PersonID,
      PolicyHash: fetched.PolicyHash,
      IncludedFormIDs: fetched.IncludedFormIDs,
      LatestEvidenceAvailableAt: fetched.LatestEvidenceAvailableAt,
      ContainsUnconfirmedNamesake: fetched.ContainsUnconfirmedNamesake,
      ContainsSensitivePersonalAttributes: fetched.ContainsSensitivePersonalAttributes,
    });

    const exclusion = AssertDigestSatisfiesStudyExclusion(snapshot, request.ExclusionPolicy);
    if (!exclusion.Valid) {
      throw new Error(exclusion.Violations.join(' '));
    }
    return snapshot;
  }
}
