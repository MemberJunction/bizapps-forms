import { describe, it, expect } from 'vitest';
import type { IMetadataProvider, IRunViewProvider, UserInfo } from '@memberjunction/core';
import {
  FORMS_RECORD_DIGEST_PROVIDER_KEY,
  FormsRecordDigestReader,
  FormsRecordDigestSourceProvider,
} from './forms-record-digest-provider.js';
import { FORMS_ENTITY } from '../shared/entity-names.js';

const USER = { ID: 'u-1', Name: 'Researcher', UserRoles: [] } as unknown as UserInfo;
const PERSON_ID = '11111111-1111-4111-8111-111111111111';
const FORM_OPT_IN = '22222222-2222-4222-8222-222222222222';
const FORM_DEFAULT_OFF = '33333333-3333-4333-8333-333333333333';
const FORM_EXCLUDED = '44444444-4444-4444-8444-444444444444';

function makeStubProvider(rows: {
  forms: Array<Record<string, unknown>>;
  responses: Array<Record<string, unknown>>;
  answers: Array<Record<string, unknown>>;
}): IMetadataProvider & IRunViewProvider {
  return {
    RunView: async (params: { EntityName: string; ExtraFilter?: string }) => {
      if (params.EntityName === FORMS_ENTITY.Form) {
        return { Success: true, Results: rows.forms.filter((f) => Boolean(f.AllowRecordDigestUse)) };
      }
      if (params.EntityName === FORMS_ENTITY.FormResponse) {
        return { Success: true, Results: rows.responses };
      }
      if (params.EntityName === FORMS_ENTITY.FormResponseAnswer) {
        const match = /ResponseID='([^']+)'/.exec(params.ExtraFilter ?? '');
        const rid = match?.[1];
        return { Success: true, Results: rows.answers.filter((a) => a.ResponseID === rid) };
      }
      return { Success: true, Results: [] };
    },
  } as unknown as IMetadataProvider & IRunViewProvider;
}

describe('FormsRecordDigestSourceProvider & FormsRecordDigestReader (Milestone #1 Contract)', () => {
  it('enforces AllowRecordDigestUse=1 default-off, Origin=Human, ExcludedRecordIDs, and KnowledgeCutoffISO', async () => {
    const provider = makeStubProvider({
      forms: [
        { ID: FORM_OPT_IN, Name: 'Annual Member Profile', AllowRecordDigestUse: true },
        { ID: FORM_DEFAULT_OFF, Name: 'Private HR Intake', AllowRecordDigestUse: false },
        { ID: FORM_EXCLUDED, Name: 'Universal Inbox Study', AllowRecordDigestUse: true },
      ],
      responses: [
        // Eligible Human response before cutoff on opted-in form
        {
          ID: 'aaaa1111-1111-4111-8111-111111111111',
          FormID: FORM_OPT_IN,
          FormVersionID: 'v1',
          Status: 'Complete',
          Origin: 'Human',
          RespondentPersonID: PERSON_ID,
          SubmittedAt: '2026-10-01T12:00:00Z',
        },
        // Simulated response on opted-in form — MUST BE EXCLUDED
        {
          ID: 'bbbb1111-1111-4111-8111-111111111111',
          FormID: FORM_OPT_IN,
          FormVersionID: 'v1',
          Status: 'Complete',
          Origin: 'Simulated',
          RespondentPersonID: PERSON_ID,
          SubmittedAt: '2026-10-01T12:00:00Z',
        },
        // Response on default-off form — MUST BE EXCLUDED
        {
          ID: 'cccc1111-1111-4111-8111-111111111111',
          FormID: FORM_DEFAULT_OFF,
          FormVersionID: 'v1',
          Status: 'Complete',
          Origin: 'Human',
          RespondentPersonID: PERSON_ID,
          SubmittedAt: '2026-10-01T12:00:00Z',
        },
        // Response on study-excluded target form — MUST BE EXCLUDED (zero-leak)
        {
          ID: 'dddd1111-1111-4111-8111-111111111111',
          FormID: FORM_EXCLUDED,
          FormVersionID: 'v1',
          Status: 'Complete',
          Origin: 'Human',
          RespondentPersonID: PERSON_ID,
          SubmittedAt: '2026-10-01T12:00:00Z',
        },
        // Response AFTER knowledge cutoff — MUST BE EXCLUDED (zero-leak)
        {
          ID: 'eeee1111-1111-4111-8111-111111111111',
          FormID: FORM_OPT_IN,
          FormVersionID: 'v1',
          Status: 'Complete',
          Origin: 'Human',
          RespondentPersonID: PERSON_ID,
          SubmittedAt: '2026-12-15T00:00:00Z',
        },
      ],
      answers: [
        { ID: 'a1', ResponseID: 'aaaa1111-1111-4111-8111-111111111111', QuestionID: 'q1', TextValue: '32-person association on Microsoft 365' },
        { ID: 'a2', ResponseID: 'bbbb1111-1111-4111-8111-111111111111', QuestionID: 'q1', TextValue: 'SIMULATED LEAK' },
        { ID: 'a3', ResponseID: 'cccc1111-1111-4111-8111-111111111111', QuestionID: 'q1', TextValue: 'PRIVATE HR LEAK' },
        { ID: 'a4', ResponseID: 'dddd1111-1111-4111-8111-111111111111', QuestionID: 'q1', TextValue: 'STUDY ANSWER LEAK' },
        { ID: 'a5', ResponseID: 'eeee1111-1111-4111-8111-111111111111', QuestionID: 'q1', TextValue: 'POST CUTOFF LEAK' },
      ],
    });

    const sourceProvider = new FormsRecordDigestSourceProvider();
    expect(sourceProvider.ProviderKey).toBe(FORMS_RECORD_DIGEST_PROVIDER_KEY);
    expect(sourceProvider.ValidateConfiguration({ ProviderKey: FORMS_RECORD_DIGEST_PROVIDER_KEY, Kind: 'Plugin' }).Valid).toBe(true);

    const res = await sourceProvider.Collect({
      TargetEntityID: 'ent-person',
      TargetEntityName: 'MJ_BizApps_Common: People',
      TargetRecordID: PERSON_ID,
      BuildUser: USER,
      ReaderRoleID: 'role-research',
      Provider: provider,
      RemainingRecords: 50,
      Profile: {
        Purpose: 'common.person.research',
        ReaderRoleID: 'role-research',
        ExcludedRecordIDs: [FORM_EXCLUDED],
        KnowledgeCutoffISO: '2026-11-01T00:00:00Z',
      },
    });

    expect(res.Evidence).toHaveLength(1);
    expect(res.Evidence[0].SourceRecordID).toBe('aaaa1111-1111-4111-8111-111111111111');
    expect(res.Evidence[0].ExcerptText).toContain('32-person association');
    expect(res.Evidence[0].AccessRuleLabel).toBe('AllowRecordDigestUse=1;Origin=Human');
    expect(res.RevocationDependencies).toEqual([{ ScopeKind: 'Form', ScopeKey: FORM_OPT_IN }]);
  });

  it('binds Milestone #1 RecordDigestPersonaProjection and rejects zero-leak violations', async () => {
    const reader = new FormsRecordDigestReader(async () => ({
      Projection: {
        RecordDigestID: 'rd-1',
        DocumentID: 'doc-1',
        ArtifactVersionID: 'av-pin-1',
        DigestTypeKey: 'common.person.research',
        VersionNumber: 3,
        AsOfAtISO: '2026-12-20T00:00:00Z',
        MarkdownContent: '# Miriam Okafor\nVP Member Operations at Nordic Dairy Assoc.',
        SourceHash: 'sha256-src',
        EpochVector: { 'Entity:People': 2 },
      },
      PolicyHash: 'sha256-pol',
      IncludedFormIDs: [FORM_OPT_IN],
      LatestEvidenceAvailableAt: '2026-10-15T00:00:00Z',
      ContainsUnconfirmedNamesake: false,
      ContainsSensitivePersonalAttributes: false,
    }));

    const ok = await reader.ReadApprovedDigest({
      PersonID: PERSON_ID,
      DigestTypeKey: 'common.person.research',
      MaxAgeDays: 90,
      ExclusionPolicy: {
        ExcludedFormIDs: [FORM_EXCLUDED],
        KnowledgeCutoffAt: '2026-11-01T00:00:00Z',
        DigestTypeKey: 'common.person.research',
      },
    });
    expect(ok?.ArtifactVersionID).toBe('av-pin-1');
    expect(ok?.MarkdownContent).toContain('Miriam Okafor');

    await expect(
      reader.ReadApprovedDigest({
        PersonID: PERSON_ID,
        DigestTypeKey: 'common.person.research',
        MaxAgeDays: 90,
        ExclusionPolicy: {
          ExcludedFormIDs: [FORM_OPT_IN],
          KnowledgeCutoffAt: '2026-11-01T00:00:00Z',
          DigestTypeKey: 'common.person.research',
        },
      }),
    ).rejects.toThrow(/Zero-leak violation/);
  });
});
