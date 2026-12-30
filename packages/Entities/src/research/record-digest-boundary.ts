/**
 * L0 clean integration boundary between MJ Forms and Pillar 1 (Record Digests).
 *
 * Allows MJ Forms Workstream 3 (Simulated Respondents & Calibration) and the optional
 * `forms.direct-answers` source plug-in to operate against a strongly typed contract
 * independent of the concrete Record Digest storage layer, and bind directly to
 * `MJ: Record Digests` + `IRecordDigestSourceProvider` once Pillar 1 Milestone #1 lands.
 */
import { UUIDsEqual } from '@memberjunction/global';
import type { FormResponseOrigin } from './rubric-scoring';

/** Exclusion policy enforced before reading or reusing any Record Digest in a research study. */
export interface RecordDigestExclusionPolicy {
  /** Target study FormID and all of its versions must be absent from the digest manifest. */
  ExcludedFormIDs: string[];
  /** No evidence observed or published after this UTC cutoff may enter the persona digest. */
  KnowledgeCutoffAt: string;
  /** Profile purpose identifier (e.g., `common.person.research`). */
  DigestTypeKey: string;
}

/** Frozen, version-pinned Record Digest snapshot handed to a simulated persona session. */
export interface RecordDigestSnapshot {
  RecordDigestID: string;
  /** Exact immutable MJ Docs `ArtifactVersionID` pinned for reproducibility & Predictive Studio. */
  ArtifactVersionID: string;
  DigestTypeKey: string;
  EntityName: string;
  RecordID: string;
  VersionNumber: number;
  GeneratedAt: string;
  SourceHash: string;
  PolicyHash: string;
  /** Rendered markdown dossier text (professional facts + citations only). */
  MarkdownContent: string;
  /** Manifest of source lineage used to verify zero-leak exclusions. */
  Manifest: {
    IncludedFormIDs: string[];
    LatestEvidenceAvailableAt: string;
    ContainsUnconfirmedNamesake: boolean;
    ContainsSensitivePersonalAttributes: boolean;
  };
}

/** Request to read an approved, pinned Record Digest for a Person. */
export interface RecordDigestReadRequest {
  PersonID: string;
  DigestTypeKey: string;
  MaxAgeDays: number | null;
  ExclusionPolicy: RecordDigestExclusionPolicy;
}

/**
 * Minimized server-side persona projection matching `@memberjunction/record-digests-base`
 * `RecordDigestPersonaProjection` (Milestone #1 exact wire contract).
 */
export interface RecordDigestPersonaProjection {
  RecordDigestID: string;
  DocumentID: string;
  ArtifactVersionID: string;
  DigestTypeKey: string;
  VersionNumber: number;
  AsOfAtISO: string;
  MarkdownContent: string;
  SourceHash: string;
  EpochVector: Record<string, number>;
}

/**
 * Evidence item matching `@memberjunction/record-digests-base` `RecordDigestEvidenceItem`
 * (Milestone #1 exact contract) emitted by `FormsRecordDigestSourceProvider`.
 */
export interface FormsRecordDigestEvidenceItem {
  EvidenceID: string;
  SourceKey: string;
  SourceKind: 'RelatedEntity' | 'Plugin';
  OwnerApp: 'bizapps-forms';
  SourceEntityID?: string | null;
  SourceEntityName: string;
  SourceRecordID: string;
  SourceURI?: string | null;
  EvidenceLocator: string;
  Title: string;
  ExcerptText: string;
  SourceDateISO?: string | null;
  ObservedAtISO: string;
  TrustTier: 'Authoritative' | 'Corroborated' | 'SelfReported' | 'Unverified';
  IdentityStatus: 'Verified' | 'Matched' | 'Unverified' | 'Ambiguous' | 'Rejected';
  ConfidenceScore: number;
  AccessRuleLabel: string;
  ContentFingerprint: string;
  ConflictGroup?: string | null;
  Metadata?: Record<string, unknown>;
}

/** Converts a Milestone #1 `RecordDigestPersonaProjection` into a verified `RecordDigestSnapshot`. */
export function RecordDigestSnapshotFromPersonaProjection(
  projection: RecordDigestPersonaProjection,
  meta: {
    EntityName: string;
    RecordID: string;
    PolicyHash: string;
    IncludedFormIDs: string[];
    LatestEvidenceAvailableAt: string;
    ContainsUnconfirmedNamesake: boolean;
    ContainsSensitivePersonalAttributes: boolean;
  },
): RecordDigestSnapshot {
  return {
    RecordDigestID: projection.RecordDigestID,
    ArtifactVersionID: projection.ArtifactVersionID,
    DigestTypeKey: projection.DigestTypeKey,
    EntityName: meta.EntityName,
    RecordID: meta.RecordID,
    VersionNumber: projection.VersionNumber,
    GeneratedAt: projection.AsOfAtISO,
    SourceHash: projection.SourceHash,
    PolicyHash: meta.PolicyHash,
    MarkdownContent: projection.MarkdownContent,
    Manifest: {
      IncludedFormIDs: [...meta.IncludedFormIDs],
      LatestEvidenceAvailableAt: meta.LatestEvidenceAvailableAt,
      ContainsUnconfirmedNamesake: meta.ContainsUnconfirmedNamesake,
      ContainsSensitivePersonalAttributes: meta.ContainsSensitivePersonalAttributes,
    },
  };
}

/** Clean typed reader boundary implemented by the Record Digest adapter (or test double). */
export interface IRecordDigestReader {
  ReadApprovedDigest(request: RecordDigestReadRequest): Promise<RecordDigestSnapshot | null>;
}

/** Direct-answer evidence record emitted by the optional `forms.direct-answers` contributor. */
export interface DirectFormAnswerEvidence {
  FormID: string;
  FormName: string;
  FormVersionID: string;
  FormResponseID: string;
  RespondentPersonID: string;
  QuestionID: string;
  QuestionPrompt: string;
  AnswerSummary: string;
  SubmittedAt: string;
  Origin: 'Human';
}

/** Policy governing whether a form's direct Human answers may feed Record Digests (Decision 6: default OFF). */
export interface FormDigestUseEligibilityInput {
  FormID: string;
  AllowRecordDigestUse: boolean;
  Origin: FormResponseOrigin;
  ResponseStatus: 'Partial' | 'Complete' | 'Disqualified';
  RespondentPersonID: string | null;
  ExcludedFormIDs?: ReadonlyArray<string>;
}

/** Result of checking whether a response is eligible as Record Digest evidence. */
export interface FormDigestUseEligibilityResult {
  Eligible: boolean;
  Reason: string | null;
}

/**
 * Verifies the zero-leak study exclusion policy (spec §3.5.3):
 * - Target study FormID (and any excluded form IDs) must be absent from the digest's manifest.
 * - No evidence may post-date the study's KnowledgeCutoffAt.
 * - Sensitive personal attributes and unconfirmed namesakes must be excluded.
 */
export function AssertDigestSatisfiesStudyExclusion(
  digest: RecordDigestSnapshot,
  policy: RecordDigestExclusionPolicy,
): { Valid: boolean; Violations: string[] } {
  const violations: string[] = [];
  for (const excludedId of policy.ExcludedFormIDs) {
    if (digest.Manifest.IncludedFormIDs.some((inc) => UUIDsEqual(inc, excludedId))) {
      violations.push(
        `Zero-leak violation: digest ${digest.RecordDigestID} includes excluded form lineage '${excludedId}'.`,
      );
    }
  }
  const cutoffMs = Date.parse(policy.KnowledgeCutoffAt);
  const latestMs = Date.parse(digest.Manifest.LatestEvidenceAvailableAt);
  if (!Number.isFinite(cutoffMs)) {
    violations.push(
      `Zero-leak violation: study KnowledgeCutoffAt ('${policy.KnowledgeCutoffAt ?? ''}') is missing or not a valid ISO timestamp.`,
    );
  }
  if (!Number.isFinite(latestMs)) {
    violations.push(
      `Zero-leak violation: digest LatestEvidenceAvailableAt ('${digest.Manifest.LatestEvidenceAvailableAt ?? ''}') is missing or not a valid ISO timestamp.`,
    );
  }
  if (Number.isFinite(cutoffMs) && Number.isFinite(latestMs) && latestMs > cutoffMs) {
    violations.push(
      `Zero-leak violation: digest evidence timestamp (${digest.Manifest.LatestEvidenceAvailableAt}) exceeds knowledge cutoff (${policy.KnowledgeCutoffAt}).`,
    );
  }
  if (typeof digest.Manifest.ContainsUnconfirmedNamesake !== 'boolean') {
    violations.push('Digest manifest is missing required ContainsUnconfirmedNamesake verification flag.');
  } else if (digest.Manifest.ContainsUnconfirmedNamesake) {
    violations.push('Digest contains an unconfirmed namesake match and cannot be used for named-person simulation.');
  }
  if (typeof digest.Manifest.ContainsSensitivePersonalAttributes !== 'boolean') {
    violations.push('Digest manifest is missing required ContainsSensitivePersonalAttributes verification flag.');
  } else if (digest.Manifest.ContainsSensitivePersonalAttributes) {
    violations.push('Digest contains restricted sensitive personal attributes (professional facts only).');
  }
  return { Valid: violations.length === 0, Violations: violations };
}

/**
 * Enforces every rule of the optional `forms.direct-answers` contributor (spec §2.6 & Decision 6):
 * - `AllowRecordDigestUse` defaults to false (off); must be explicitly enabled.
 * - Only completed, identified `Human` responses are ever eligible.
 * - Anonymous, simulated, partial/disqualified, and study-excluded forms are always refused.
 */
export function EvaluateFormDigestUseEligibility(
  input: FormDigestUseEligibilityInput,
): FormDigestUseEligibilityResult {
  if (!input.AllowRecordDigestUse) {
    return { Eligible: false, Reason: 'AllowRecordDigestUse is disabled (default off).' };
  }
  if (input.Origin !== 'Human') {
    return { Eligible: false, Reason: 'Simulated responses are never eligible as Record Digest evidence.' };
  }
  if (input.ResponseStatus !== 'Complete') {
    return { Eligible: false, Reason: `Only Complete responses are eligible (received ${input.ResponseStatus}).` };
  }
  if (!input.RespondentPersonID || input.RespondentPersonID.trim().length === 0) {
    return { Eligible: false, Reason: 'Anonymous responses without a verified RespondentPersonID are excluded.' };
  }
  if (input.ExcludedFormIDs?.some((id) => UUIDsEqual(id, input.FormID))) {
    return { Eligible: false, Reason: `Form '${input.FormID}' is excluded by study lineage policy.` };
  }
  return { Eligible: true, Reason: null };
}
