import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  CANONICAL_AUTOMATIONS,
  CANONICAL_BINDINGS,
  CANONICAL_DASHBOARDS,
  CANONICAL_DISTRIBUTIONS,
  CANONICAL_FORMS,
  CANONICAL_FORM_PAGES,
  CANONICAL_IDENTITIES,
  CANONICAL_ORGANIZATIONS,
  CANONICAL_PEOPLE,
  CANONICAL_ROLES,
  FORMS_ENTITIES,
  FORMS_WORLD_APP_SLUG,
  FORMS_WORLD_DEPENDS_ON,
} from '../canonical-ids.js';
import {
  BuildFormsWorldManifest,
  IsStrictRFC4122UUID,
  LoadUpstreamManifest,
  NIL_UUID,
  ReadFormsAppVersion,
  ResolveFormsWorldVariables,
  ResolveRepoRoot,
  SerializeWorldManifest,
  ValidateFormsWorldManifest,
  WORLD_MANIFEST_SCHEMA_VERSION,
  type FormsWorldManifest,
} from '../export-world-manifest.js';

const HERE = dirname(fileURLToPath(import.meta.url));
const FIXTURES_DIR = resolve(HERE, '__fixtures__');
const REPO_ROOT = ResolveRepoRoot();
const FIXED_GENERATED_AT = '2026-12-22T00:00:00.000Z';
const FIXED_GIT_SHA = '7c47233c00000000000000000000000000000000';

const EXPECTED_RECORD_COUNT =
  CANONICAL_FORMS.length * 2 +
  CANONICAL_FORM_PAGES.length +
  CANONICAL_DISTRIBUTIONS.length +
  CANONICAL_BINDINGS.length +
  CANONICAL_AUTOMATIONS.length +
  CANONICAL_DASHBOARDS.length +
  CANONICAL_ROLES.length +
  CANONICAL_ORGANIZATIONS.length +
  CANONICAL_PEOPLE.length;

function buildBaselineManifest(): FormsWorldManifest {
  return BuildFormsWorldManifest({
    Version: ReadFormsAppVersion(REPO_ROOT),
    GitSha: FIXED_GIT_SHA,
    HasNewCommitsSincePriorEdge: true,
    GeneratedAt: FIXED_GENERATED_AT,
  });
}

describe('forms-world canonical manifest emitter (PascalCase WorldManifest v1)', () => {
  it('validates every hardcoded identity and record ID as a non-nil RFC-4122 UUID', () => {
    expect(IsStrictRFC4122UUID(NIL_UUID)).toBe(false);
    expect(IsStrictRFC4122UUID('not-a-uuid')).toBe(false);
    expect(IsStrictRFC4122UUID('ECAFCCEC-6A37-EF11-86D4-000D3A4E707E')).toBe(false);

    const manifest = buildBaselineManifest();
    const result = ValidateFormsWorldManifest(manifest);
    expect(result.Errors).toEqual([]);
    expect(result.Valid).toBe(true);
    expect(Object.keys(manifest.Records)).toHaveLength(EXPECTED_RECORD_COUNT);
    expect(Object.keys(manifest.Identities)).toHaveLength(CANONICAL_IDENTITIES.length);
  });

  it('emits strict PascalCase WorldManifest keys with real MJ: Users identities only', () => {
    const manifest = buildBaselineManifest();
    expect(manifest.SchemaVersion).toBe(WORLD_MANIFEST_SCHEMA_VERSION);
    expect(manifest.Layer).toEqual({
      AppSlug: FORMS_WORLD_APP_SLUG,
      Version: ReadFormsAppVersion(REPO_ROOT),
      GitSha: FIXED_GIT_SHA,
      HasNewCommitsSincePriorEdge: true,
      DependsOn: [...FORMS_WORLD_DEPENDS_ON],
    });
    expect(Object.keys(manifest)).toEqual([
      'SchemaVersion',
      'Layer',
      'Identities',
      'Records',
      'SecurityExpectations',
      'UiCoverageMap',
      'Layers',
      'GeneratedAt',
    ]);

    // People stay in Records, never in Identities.
    for (const [key, identity] of Object.entries(manifest.Identities)) {
      expect(identity.AppSlug).toBe(FORMS_WORLD_APP_SLUG);
      expect(manifest.Records[`${FORMS_WORLD_APP_SLUG}.people.${key}`]).toBeUndefined();
    }
    const peopleRecords = Object.values(manifest.Records).filter(
      (rec) => rec.Entity === FORMS_ENTITIES.CommonPerson,
    );
    expect(peopleRecords).toHaveLength(CANONICAL_PEOPLE.length);
  });

  it('matches the committed byte-for-byte snapshot fixture', () => {
    const serialized = SerializeWorldManifest(buildBaselineManifest());
    const fixture = readFileSync(resolve(FIXTURES_DIR, 'world-manifest.forms.json'), 'utf8');
    expect(serialized).toBe(fixture);
  });

  it('defaults HasNewCommitsSincePriorEdge to true and reads version from mj-app.json', () => {
    const manifest = BuildFormsWorldManifest({
      GitSha: FIXED_GIT_SHA,
      GeneratedAt: FIXED_GENERATED_AT,
    });
    const mjApp = JSON.parse(readFileSync(resolve(REPO_ROOT, 'mj-app.json'), 'utf8')) as { version: string };
    expect(manifest.Layer.Version).toBe(mjApp.version);
    expect(manifest.Layer.HasNewCommitsSincePriorEdge).toBe(true);
  });

  it('merges real-shape upstream PascalCase bizapps-common and bizapps-tasks manifests cleanly', () => {
    const commonUpstream = LoadUpstreamManifest(resolve(FIXTURES_DIR, 'upstream-common-pascal.json'));
    const tasksUpstream = LoadUpstreamManifest(resolve(FIXTURES_DIR, 'upstream-tasks-pascal.json'));

    const merged = BuildFormsWorldManifest({
      Version: ReadFormsAppVersion(REPO_ROOT),
      GitSha: FIXED_GIT_SHA,
      GeneratedAt: FIXED_GENERATED_AT,
      UpstreamManifests: [commonUpstream, tasksUpstream],
    });

    const validation = ValidateFormsWorldManifest(merged);
    expect(validation.Errors).toEqual([]);
    expect(validation.Valid).toBe(true);

    expect(merged.Layers?.map((layer) => layer.AppSlug)).toEqual([
      'core-mj',
      'bizapps-common',
      'bizapps-tasks',
      'bizapps-forms',
    ]);
    expect(merged.Identities['viewer']?.UserId).toBe('10000001-0000-4000-8000-000000000001');
    expect(merged.Identities['tasksAssignee']?.UserId).toBe('D2B20002-D0B0-4E5F-8A10-2CF000000002');
    expect(merged.Identities['formsOwner']?.UserId).toBe('C1A10001-D0B0-4E5F-8A10-1CF000000001');

    expect(merged.Records['bizapps-common.organizations.riv']?.Id).toBe('8FFC299A-0C80-4AF7-B3A8-AF491BA8A1EC');
    expect(merged.Records['bizapps-tasks.tasks.website-redesign-portal-launch']?.Id).toBe(
      '33333333-3333-4333-8333-333333333333',
    );
    expect(merged.Records['bizapps-forms.forms.world-cheese-awards']?.Id).toBe(
      'F0100001-1CF0-4000-8000-000000000001',
    );

    const coveredApps = new Set(merged.UiCoverageMap.map((entry) => entry.AppName));
    expect(coveredApps.has('Common')).toBe(true);
    expect(coveredApps.has('Tasks')).toBe(true);
    expect(coveredApps.has('Forms')).toBe(true);

    expect(merged.SecurityExpectations.some((s) => s.Identity === 'viewer')).toBe(true);
    expect(merged.SecurityExpectations.some((s) => s.Identity === 'tasksAssignee')).toBe(true);
    expect(merged.SecurityExpectations.some((s) => s.Identity === 'formsRespondent' && s.Expect === 'deny')).toBe(true);
  });

  it('rejects duplicate record IDs within the same entity and bad record key prefixes', () => {
    const manifest = buildBaselineManifest();
    const first = manifest.Records['bizapps-forms.forms.world-cheese-awards'];
    manifest.Records['bizapps-forms.forms.duplicate'] = {
      ...first,
      Id: first.Id.toLowerCase(),
    };
    manifest.Records['wrong-prefix.forms.bad'] = {
      ...first,
      Id: '99999999-9999-4999-8999-999999999999',
    };

    const result = ValidateFormsWorldManifest(manifest);
    expect(result.Valid).toBe(false);
    expect(result.Errors.some((e) => e.includes('duplicates'))).toBe(true);
    expect(result.Errors.some((e) => e.includes("must start with 'bizapps-forms.'"))).toBe(true);
  });

  it('resolves every {{world.records.bizapps-forms.*}} placeholder in REG-FORMS-0001 and REG-FORMS-0002', () => {
    const manifest = buildBaselineManifest();
    for (const fileName of ['REG-FORMS-0001.json', 'REG-FORMS-0002.json']) {
      const raw = readFileSync(
        resolve(REPO_ROOT, 'metadata-optional/regression-test/tests', fileName),
        'utf8',
      );
      const resolved = ResolveFormsWorldVariables(raw, manifest);
      expect(resolved).not.toContain('{{world.');
      expect(() => JSON.parse(resolved)).not.toThrow();
    }

    expect(
      ResolveFormsWorldVariables('{{world.records.bizapps-forms.forms.world-cheese-awards}}', manifest),
    ).toBe('F0100001-1CF0-4000-8000-000000000001');
    expect(
      ResolveFormsWorldVariables(
        '{{world.records.bizapps-forms.forms.world-cheese-awards.KeyFields.Name}}',
        manifest,
      ),
    ).toBe('2026 World Cheese Awards — Entry Intake');
    expect(() =>
      ResolveFormsWorldVariables('{{world.records.bizapps-forms.forms.does-not-exist}}', manifest),
    ).toThrow(/Unresolved world manifest variable/);
  });

  it('keeps IT-FORMS-0001 canonical counts in sync with canonical-ids.ts', () => {
    const parsed = JSON.parse(
      readFileSync(resolve(REPO_ROOT, 'metadata-optional/integration-test/tests/IT-FORMS-0001.json'), 'utf8'),
    ) as Array<{
      fields: {
        ExpectedOutcomes: {
          canonicalRecordCount: number;
          canonicalIdentityCount: number;
        };
      };
    }>;
    expect(parsed[0].fields.ExpectedOutcomes.canonicalRecordCount).toBe(EXPECTED_RECORD_COUNT);
    expect(parsed[0].fields.ExpectedOutcomes.canonicalIdentityCount).toBe(CANONICAL_IDENTITIES.length);
  });
});
