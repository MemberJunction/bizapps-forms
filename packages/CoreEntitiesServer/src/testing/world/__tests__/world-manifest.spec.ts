import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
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
  IsCanonicalAppSlug,
  IsStrictGitSha,
  IsStrictRFC4122UUID,
  LoadUpstreamManifest,
  NIL_UUID,
  ReadFormsAppVersion,
  ResolveFormsWorldVariables,
  ResolveGitSha,
  ResolveRepoRoot,
  SerializeWorldManifest,
  ValidateFormsWorldManifest,
  WORLD_MANIFEST_SCHEMA_VERSION,
  ZERO_GIT_SHA,
  type FormsWorldManifest,
} from '../export-world-manifest.js';

const HERE = dirname(fileURLToPath(import.meta.url));
const FIXTURES_DIR = resolve(HERE, '__fixtures__');
const REPO_ROOT = ResolveRepoRoot();
const FIXED_FIXTURE_VERSION = '0.0.0-fixture';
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
    Version: FIXED_FIXTURE_VERSION,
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
      Version: FIXED_FIXTURE_VERSION,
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

  it('enforces strict 40-hex GitSha and canonical lowercase AppSlug matching mj-app.json', () => {
    const mjApp = JSON.parse(readFileSync(resolve(REPO_ROOT, 'mj-app.json'), 'utf8')) as {
      name: string;
      version: string;
      certification?: {
        suiteNames?: string[];
        suiteWaiverReason?: string;
        testMetadataDirs?: string[];
        worldSeedScript?: string;
        worldManifestPath?: string;
        regressionSuiteName?: string;
        uiRegressionEnabled?: boolean;
      };
    };

    expect(FORMS_WORLD_APP_SLUG).toBe(mjApp.name);
    expect(FORMS_WORLD_APP_SLUG).toBe('mj-bizapps-forms');
    expect(FORMS_WORLD_DEPENDS_ON).toEqual(['core-mj', 'mj-bizapps-common', 'mj-bizapps-tasks']);
    expect(mjApp.certification?.suiteWaiverReason?.trim().length).toBeGreaterThan(0);
    expect(mjApp.certification).toEqual({
      suiteNames: [],
      suiteWaiverReason:
        "IT-FORMS-0001 and IT-FORMS-0002 remain Status='Pending' with unregistered IntegrationTestDriver check bundles ('forms-world' and 'forms-submission-roundtrip'); @memberjunction/testing-integration is not wired into this repo yet. World seeding and manifest emission run via scripts/seed-more-cheese-forms.mjs, and live E2E checks (L1-L3, R1-R3, AI1) run via test-harnesses/integration-live.mjs (pnpm run test:integration:live).",
      testMetadataDirs: [
        'metadata-optional/integration-test',
        'metadata-optional/regression-test',
      ],
      worldSeedScript: 'scripts/seed-more-cheese-forms.mjs',
      worldManifestPath: 'world-manifest.forms.json',
      regressionSuiteName: 'Forms Regression',
      uiRegressionEnabled: true,
    });

    // Strict non-zero 40-hex GitSha checks.
    expect(IsStrictGitSha(FIXED_GIT_SHA)).toBe(true);
    expect(IsStrictGitSha(FIXED_GIT_SHA.toUpperCase())).toBe(true);
    for (const badSha of [
      '',
      ZERO_GIT_SHA,
      '7c47233c',
      'HEAD',
      'a'.repeat(39),
      'a'.repeat(41),
      'g'.repeat(40),
      ` ${FIXED_GIT_SHA}`,
      `${FIXED_GIT_SHA} `,
    ]) {
      expect(IsStrictGitSha(badSha), `Expected GitSha '${badSha}' to fail`).toBe(false);
      expect(() =>
        BuildFormsWorldManifest({
          Version: FIXED_FIXTURE_VERSION,
          GitSha: badSha,
          GeneratedAt: FIXED_GENERATED_AT,
        }),
      ).toThrow(/40-character hexadecimal SHA/);
    }

    // Strict canonical lowercase AppSlug checks.
    expect(IsCanonicalAppSlug('mj-bizapps-forms')).toBe(true);
    expect(IsCanonicalAppSlug('core-mj')).toBe(true);
    for (const badSlug of ['', 'MJ-BizApps-Forms', 'bizapps_forms', 'mj/bizapps-forms', ' mj-bizapps-forms', 'mj--forms']) {
      expect(IsCanonicalAppSlug(badSlug), `Expected AppSlug '${badSlug}' to fail`).toBe(false);
    }

    const badManifest = buildBaselineManifest();
    badManifest.Layer.AppSlug = 'BizApps-Forms';
    badManifest.Layer.DependsOn = ['core-mj', 'bad_dep'];
    if (badManifest.Layers) {
      badManifest.Layers[0].GitSha = 'short-sha';
    }
    badManifest.Identities['formsOwner'].AppSlug = 'BAD SLUG';
    const firstRec = badManifest.Records['mj-bizapps-forms.forms.world-cheese-awards'];
    firstRec.AppSlug = 'Invalid_Slug';
    const validation = ValidateFormsWorldManifest(badManifest);
    expect(validation.Valid).toBe(false);
    expect(validation.Errors.some((e) => e.includes('Layer.AppSlug'))).toBe(true);
    expect(validation.Errors.some((e) => e.includes('Layer.DependsOn[1]'))).toBe(true);
    expect(validation.Errors.some((e) => e.includes('Layers[0].GitSha'))).toBe(true);
    expect(validation.Errors.some((e) => e.includes('Identities.formsOwner.AppSlug'))).toBe(true);
    expect(validation.Errors.some((e) => e.includes('.AppSlug') && e.includes('Invalid_Slug'))).toBe(true);

    // Zero stale short slugs in baseline manifest.
    const baseline = buildBaselineManifest();
    expect(baseline.Layer.AppSlug).toBe('mj-bizapps-forms');
    for (const layer of baseline.Layers ?? []) {
      expect(['bizapps-forms', 'bizapps-common', 'bizapps-tasks']).not.toContain(layer.AppSlug);
    }
    for (const key of Object.keys(baseline.Records)) {
      expect(key.startsWith('mj-bizapps-forms.')).toBe(true);
    }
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

  it('matches the shipped UI EntityPermission grant for formsAuthor (Form create = deny)', () => {
    const manifest = buildBaselineManifest();
    const authorRead = manifest.SecurityExpectations.find(
      (s) => s.Identity === 'formsAuthor' && s.Entity === FORMS_ENTITIES.Form && s.Operation === 'read',
    );
    const authorCreate = manifest.SecurityExpectations.find(
      (s) => s.Identity === 'formsAuthor' && s.Entity === FORMS_ENTITIES.Form && s.Operation === 'create',
    );
    expect(authorRead?.Expect).toBe('allow');
    expect(authorCreate?.Expect).toBe('deny');
  });

  it('keeps canonical IDs, titles, and names in parity with scripts/seed-more-cheese-forms.mjs', () => {
    const seedSource = readFileSync(resolve(REPO_ROOT, 'scripts/seed-more-cheese-forms.mjs'), 'utf8');

    const idsByConst = new Map<string, string>();
    for (const m of seedSource.matchAll(/^\s*([A-Z0-9_]+):\s*'([0-9A-Fa-f-]{36})',/gm)) {
      idsByConst.set(m[1], m[2]);
    }

    const seedPages = new Map<string, string>();
    for (const m of seedSource.matchAll(/id:\s*IDS\.(PG_[A-Z0-9_]+),\s*\n\s*title:\s*(['"])(.*?)\2/g)) {
      const id = idsByConst.get(m[1]);
      if (id) seedPages.set(id, m[3]);
    }
    expect(seedPages.size).toBe(CANONICAL_FORM_PAGES.length);
    for (const page of CANONICAL_FORM_PAGES) {
      expect(seedPages.get(page.ID), `Page ${page.Slug} title mismatch`).toBe(page.Title);
    }

    const seedForms = new Map<string, string>();
    for (const m of seedSource.matchAll(/id:\s*IDS\.(FORM_[A-Z0-9_]+),[\s\S]{0,120}?name:\s*(['"])(.*?)\2/g)) {
      const id = idsByConst.get(m[1]);
      if (id) seedForms.set(id, m[3]);
    }
    expect(seedForms.size).toBe(CANONICAL_FORMS.length);
    for (const form of CANONICAL_FORMS) {
      expect(seedForms.get(form.ID), `Form ${form.Slug} name mismatch`).toBe(form.Name);
    }

    const seedDists = new Map<string, { name: string; slug: string; channel: string; status: string; max: number; count: number }>();
    for (const m of seedSource.matchAll(/\{\s*id:\s*IDS\.(DIST_[A-Z0-9_]+),\s*formId:\s*IDS\.[A-Z0-9_]+,\s*name:\s*'([^']+)',\s*slug:\s*'([^']+)',\s*channel:\s*'([^']+)',\s*status:\s*'([^']+)',[\s\S]{0,80}?max:\s*(\d+),\s*count:\s*(\d+)/g)) {
      const id = idsByConst.get(m[1]);
      if (id) {
        seedDists.set(id, {
          name: m[2],
          slug: m[3],
          channel: m[4],
          status: m[5],
          max: Number(m[6]),
          count: Number(m[7]),
        });
      }
    }
    expect(seedDists.size).toBe(CANONICAL_DISTRIBUTIONS.length);
    for (const dist of CANONICAL_DISTRIBUTIONS) {
      expect(seedDists.get(dist.ID), `Distribution ${dist.Slug} mismatch`).toEqual({
        name: dist.Name,
        slug: dist.DistributionSlug,
        channel: dist.ChannelType,
        status: dist.Status,
        max: dist.MaxResponses,
        count: dist.ResponseCount,
      });
    }

    const seedNamedEntities = new Map<string, string>();
    for (const m of seedSource.matchAll(/upsert\('MJ_BizApps_Forms: Form (?:Entity Bindings|Automations)',\s*IDS\.([A-Z0-9_]+),\s*\{[\s\S]{0,180}?Name:\s*'([^']+)'/g)) {
      const id = idsByConst.get(m[1]);
      if (id) seedNamedEntities.set(id, m[2]);
    }
    for (const binding of CANONICAL_BINDINGS) {
      expect(seedNamedEntities.get(binding.ID), `Binding ${binding.Slug} mismatch`).toBe(binding.Name);
    }
    for (const automation of CANONICAL_AUTOMATIONS) {
      expect(seedNamedEntities.get(automation.ID), `Automation ${automation.Slug} mismatch`).toBe(automation.Name);
    }

    const seedOrgs = new Map<string, { name: string; website: string }>();
    for (const m of seedSource.matchAll(/\{\s*id:\s*'([0-9A-Fa-f-]{36})',\s*name:\s*(['"])(.*?)\2,\s*website:\s*'([^']+)'/g)) {
      seedOrgs.set(m[1], { name: m[3], website: m[4] });
    }
    expect(seedOrgs.size).toBe(CANONICAL_ORGANIZATIONS.length);
    for (const org of CANONICAL_ORGANIZATIONS) {
      expect(seedOrgs.get(org.ID), `Organization ${org.Slug} mismatch`).toEqual({
        name: org.Name,
        website: org.Website,
      });
    }

    const seedPeople = new Map<string, { first: string; last: string; title: string }>();
    for (const m of seedSource.matchAll(/\{\s*id:\s*'([0-9A-Fa-f-]{36})',\s*first:\s*'([^']+)',\s*last:\s*(['"])(.*?)\3,[\s\S]{0,80}?title:\s*'([^']+)'/g)) {
      seedPeople.set(m[1], { first: m[2], last: m[4], title: m[5] });
    }
    expect(seedPeople.size).toBe(CANONICAL_PEOPLE.length);
    for (const person of CANONICAL_PEOPLE) {
      expect(seedPeople.get(person.ID), `Person ${person.Slug} mismatch`).toEqual({
        first: person.FirstName,
        last: person.LastName,
        title: person.Title,
      });
    }

    const dashboards = JSON.parse(
      readFileSync(resolve(REPO_ROOT, 'metadata/dashboards/.dashboards.json'), 'utf8'),
    ) as Array<{ primaryKey: { ID: string }; fields: { Name: string; DriverClass: string } }>;
    for (const dash of CANONICAL_DASHBOARDS) {
      const match = dashboards.find((row) => row.primaryKey.ID === dash.ID);
      expect(match?.fields.Name, `Dashboard ${dash.Slug} name mismatch`).toBe(dash.Name);
      expect(match?.fields.DriverClass, `Dashboard ${dash.Slug} driver mismatch`).toBe(dash.DriverClass);
    }

    const roles = JSON.parse(
      readFileSync(resolve(REPO_ROOT, 'metadata/roles/.roles.json'), 'utf8'),
    ) as Array<{ primaryKey: { ID: string }; fields: { Name: string } }>;
    for (const role of CANONICAL_ROLES) {
      const match = roles.find((row) => row.primaryKey.ID === role.ID);
      expect(match?.fields.Name, `Role ${role.Slug} name mismatch`).toBe(role.Name);
    }
  });

  it('merges real-shape upstream PascalCase mj-bizapps-common and mj-bizapps-tasks manifests cleanly', () => {
    const commonUpstream = LoadUpstreamManifest(resolve(FIXTURES_DIR, 'upstream-common-pascal.json'));
    const tasksUpstream = LoadUpstreamManifest(resolve(FIXTURES_DIR, 'upstream-tasks-pascal.json'));

    const merged = BuildFormsWorldManifest({
      Version: FIXED_FIXTURE_VERSION,
      GitSha: FIXED_GIT_SHA,
      GeneratedAt: FIXED_GENERATED_AT,
      UpstreamManifests: [tasksUpstream, commonUpstream],
    });

    const validation = ValidateFormsWorldManifest(merged);
    expect(validation.Errors).toEqual([]);
    expect(validation.Valid).toBe(true);

    // Topologically sorted even when upstreams are passed in reverse order.
    expect(merged.Layers?.map((layer) => layer.AppSlug)).toEqual([
      'core-mj',
      'mj-bizapps-common',
      'mj-bizapps-tasks',
      'mj-bizapps-forms',
    ]);
    expect(merged.Identities['viewer']?.UserId).toBe('10000001-0000-4000-8000-000000000001');
    expect(merged.Identities['tasksAssignee']?.UserId).toBe('D2B20002-D0B0-4E5F-8A10-2CF000000002');
    expect(merged.Identities['formsOwner']?.UserId).toBe('C1A10001-D0B0-4E5F-8A10-1CF000000001');

    expect(merged.Records['mj-bizapps-common.organizations.riv']?.Id).toBe('8FFC299A-0C80-4AF7-B3A8-AF491BA8A1EC');
    expect(merged.Records['mj-bizapps-tasks.tasks.website-redesign-portal-launch']?.Id).toBe(
      '33333333-3333-4333-8333-333333333333',
    );
    expect(merged.Records['mj-bizapps-forms.forms.world-cheese-awards']?.Id).toBe(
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

  it('dedupes overlapping cumulative upstreams, unions UiCoverageMap test IDs, and sorts layers topologically', () => {
    const commonUpstream = LoadUpstreamManifest(resolve(FIXTURES_DIR, 'upstream-common-pascal.json'));
    const tasksBase = LoadUpstreamManifest(resolve(FIXTURES_DIR, 'upstream-tasks-pascal.json'));
    const cumulativeTasks: FormsWorldManifest = {
      ...tasksBase,
      Identities: { ...commonUpstream.Identities, ...tasksBase.Identities },
      Records: { ...commonUpstream.Records, ...tasksBase.Records },
      SecurityExpectations: [...commonUpstream.SecurityExpectations, ...tasksBase.SecurityExpectations],
      UiCoverageMap: [
        { AppName: 'Common', DashboardOrResource: 'CommonPeopleResource', RequiredTestIds: ['REG-COMMON-0001', 'REG-COMMON-0002'] },
        ...tasksBase.UiCoverageMap,
      ],
      Layers: [...(commonUpstream.Layers ?? []), ...(tasksBase.Layers ?? [])],
    };

    const merged = BuildFormsWorldManifest({
      Version: FIXED_FIXTURE_VERSION,
      GitSha: FIXED_GIT_SHA,
      GeneratedAt: FIXED_GENERATED_AT,
      UpstreamManifests: [cumulativeTasks, commonUpstream],
    });

    const expectationKeys = merged.SecurityExpectations.map(
      (s) => `${s.Identity}|${s.Entity}|${s.Field ?? ''}|${s.Operation}|${s.Expect}`,
    );
    expect(new Set(expectationKeys).size).toBe(expectationKeys.length);

    const commonUi = merged.UiCoverageMap.filter(
      (e) => e.AppName === 'Common' && e.DashboardOrResource === 'CommonPeopleResource',
    );
    expect(commonUi).toHaveLength(1);
    expect(commonUi[0].RequiredTestIds).toEqual(['REG-COMMON-0001', 'REG-COMMON-0002']);

    expect(merged.Layers?.map((layer) => layer.AppSlug)).toEqual([
      'core-mj',
      'mj-bizapps-common',
      'mj-bizapps-tasks',
      'mj-bizapps-forms',
    ]);
  });

  it('throws on conflicting upstream identity or record entries and cyclic layer dependencies', () => {
    const commonUpstream = LoadUpstreamManifest(resolve(FIXTURES_DIR, 'upstream-common-pascal.json'));
    const conflictingIdentity: FormsWorldManifest = {
      ...commonUpstream,
      Layer: { ...commonUpstream.Layer, AppSlug: 'mj-bizapps-tasks', DependsOn: ['core-mj'] },
      Layers: undefined,
      Identities: {
        viewer: {
          ...commonUpstream.Identities['viewer'],
          UserId: '99999999-9999-4999-8999-999999999991',
        },
      },
      Records: {},
      SecurityExpectations: [],
      UiCoverageMap: [],
    };
    expect(() =>
      BuildFormsWorldManifest({
        Version: FIXED_FIXTURE_VERSION,
        GitSha: FIXED_GIT_SHA,
        GeneratedAt: FIXED_GENERATED_AT,
        UpstreamManifests: [commonUpstream, conflictingIdentity],
      }),
    ).toThrow(/Identity conflict for 'viewer'/);

    const conflictingIdentityUuid: FormsWorldManifest = {
      ...conflictingIdentity,
      Identities: {
        otherViewer: {
          ...commonUpstream.Identities['viewer'],
          Email: 'other@core-mj.test',
        },
      },
    };
    expect(() =>
      BuildFormsWorldManifest({
        Version: FIXED_FIXTURE_VERSION,
        GitSha: FIXED_GIT_SHA,
        GeneratedAt: FIXED_GENERATED_AT,
        UpstreamManifests: [commonUpstream, conflictingIdentityUuid],
      }),
    ).toThrow(/Identity UUID conflict/);

    const conflictingRecord: FormsWorldManifest = {
      ...conflictingIdentity,
      Identities: {},
      Records: {
        'mj-bizapps-common.organizations.riv': {
          ...commonUpstream.Records['mj-bizapps-common.organizations.riv'],
          Id: '99999999-9999-4999-8999-999999999992',
        },
      },
    };
    expect(() =>
      BuildFormsWorldManifest({
        Version: FIXED_FIXTURE_VERSION,
        GitSha: FIXED_GIT_SHA,
        GeneratedAt: FIXED_GENERATED_AT,
        UpstreamManifests: [commonUpstream, conflictingRecord],
      }),
    ).toThrow(/Record conflict for 'mj-bizapps-common.organizations.riv'/);

    const conflictingRecordId: FormsWorldManifest = {
      ...conflictingIdentity,
      Identities: {},
      Records: {
        'mj-bizapps-common.organizations.riv-dup': {
          ...commonUpstream.Records['mj-bizapps-common.organizations.riv'],
        },
      },
    };
    expect(() =>
      BuildFormsWorldManifest({
        Version: FIXED_FIXTURE_VERSION,
        GitSha: FIXED_GIT_SHA,
        GeneratedAt: FIXED_GENERATED_AT,
        UpstreamManifests: [commonUpstream, conflictingRecordId],
      }),
    ).toThrow(/Record ID conflict/);

    const cyclicManifest: FormsWorldManifest = {
      ...conflictingIdentity,
      Identities: {},
      Records: {},
      Layers: [
        { AppSlug: 'layer-a', Version: '1.0.0', GitSha: 'a'.repeat(40), HasNewCommitsSincePriorEdge: true, DependsOn: ['layer-b'] },
        { AppSlug: 'layer-b', Version: '1.0.0', GitSha: 'b'.repeat(40), HasNewCommitsSincePriorEdge: true, DependsOn: ['layer-a'] },
      ],
    };
    expect(() =>
      BuildFormsWorldManifest({
        Version: FIXED_FIXTURE_VERSION,
        GitSha: FIXED_GIT_SHA,
        GeneratedAt: FIXED_GENERATED_AT,
        UpstreamManifests: [cyclicManifest],
      }),
    ).toThrow(/Cyclic layer dependency/);
  });

  it('validates SecurityExpectations and rejects malformed manifests without throwing TypeError', () => {
    const manifest = buildBaselineManifest();
    manifest.SecurityExpectations.push({
      Identity: '',
      Entity: '',
      Operation: 'read',
      Expect: 'allow',
    });
    const invalidSec = ValidateFormsWorldManifest(manifest);
    expect(invalidSec.Valid).toBe(false);
    expect(invalidSec.Errors.some((e) => e.includes('SecurityExpectations') && e.includes('Identity'))).toBe(true);
    expect(invalidSec.Errors.some((e) => e.includes('SecurityExpectations') && e.includes('Entity'))).toBe(true);

    const tempDir = mkdtempSync(join(tmpdir(), 'forms-manifest-'));
    try {
      const brokenPath = join(tempDir, 'broken.json');
      writeFileSync(
        brokenPath,
        JSON.stringify({
          SchemaVersion: 1,
          Layer: {
            AppSlug: 'mj-bizapps-common',
            Version: '1.0.0',
            GitSha: 'abc',
            HasNewCommitsSincePriorEdge: true,
            DependsOn: [],
          },
          GeneratedAt: FIXED_GENERATED_AT,
        }),
        'utf8',
      );
      expect(() => LoadUpstreamManifest(brokenPath)).toThrow(
        /Invalid upstream manifest.*40-character hexadecimal SHA.*Identities must be an object.*Records must be an object.*SecurityExpectations must be an array.*UiCoverageMap must be an array/,
      );
    } finally {
      rmSync(tempDir, { recursive: true, force: true });
    }
  });

  it('rejects duplicate record IDs within the same entity and bad record key prefixes', () => {
    const manifest = buildBaselineManifest();
    const first = manifest.Records['mj-bizapps-forms.forms.world-cheese-awards'];
    manifest.Records['mj-bizapps-forms.forms.duplicate'] = {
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
    expect(result.Errors.some((e) => e.includes("must start with 'mj-bizapps-forms.'"))).toBe(true);
  });

  it('resolves every {{world.records.mj-bizapps-forms.*}} placeholder in REG-FORMS-0001 and REG-FORMS-0002', () => {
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
      ResolveFormsWorldVariables('{{world.records.mj-bizapps-forms.forms.world-cheese-awards}}', manifest),
    ).toBe('F0100001-1CF0-4000-8000-000000000001');
    expect(
      ResolveFormsWorldVariables(
        '{{world.records.mj-bizapps-forms.forms.world-cheese-awards.KeyFields.Name}}',
        manifest,
      ),
    ).toBe('2026 World Cheese Awards — Entry Intake');
    expect(() =>
      ResolveFormsWorldVariables('{{world.records.mj-bizapps-forms.forms.does-not-exist}}', manifest),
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

  it('resolves every mj-app.json certification suite to committed metadata records and keeps unregistered IT tests Pending', () => {
    interface SyncManifest {
      directoryOrder?: string[];
    }
    interface TestMetaRecord {
      primaryKey: { ID: string };
      fields: { Name: string; Status: string; Configuration?: { testId?: string } };
    }
    interface SuiteMetaRecord {
      primaryKey: { ID: string };
      fields: { Name: string; Status: string };
      relatedEntities?: {
        'MJ: Test Suite Tests'?: Array<{ fields: { TestID: string; Status: string; Sequence: number } }>;
      };
    }

    const mjApp = JSON.parse(readFileSync(resolve(REPO_ROOT, 'mj-app.json'), 'utf8')) as {
      certification: {
        suiteNames: string[];
        suiteWaiverReason?: string;
        testMetadataDirs: string[];
        regressionSuiteName?: string;
      };
    };

    if (mjApp.certification.suiteNames.length === 0) {
      expect(
        mjApp.certification.suiteWaiverReason?.trim().length ?? 0,
        'Empty certification.suiteNames requires a non-empty certification.suiteWaiverReason',
      ).toBeGreaterThan(0);
    }

    const testIdsByPk = new Map<string, TestMetaRecord>();
    const suitesByName = new Map<string, SuiteMetaRecord>();

    for (const relDir of mjApp.certification.testMetadataDirs) {
      const absDir = resolve(REPO_ROOT, relDir);
      expect(existsSync(absDir), `Missing testMetadataDir '${relDir}'`).toBe(true);
      const sync = JSON.parse(readFileSync(resolve(absDir, '.mj-sync.json'), 'utf8')) as SyncManifest;
      const testsDir = resolve(absDir, 'tests');
      if (existsSync(testsDir)) {
        for (const file of readdirSync(testsDir).filter((f) => f.endsWith('.json') && f !== '.mj-sync.json')) {
          const rows = JSON.parse(readFileSync(resolve(testsDir, file), 'utf8')) as TestMetaRecord[];
          for (const row of rows) {
            testIdsByPk.set(row.primaryKey.ID.toUpperCase(), row);
          }
        }
      }
      const suitesDir = resolve(absDir, 'test-suites');
      if (existsSync(suitesDir)) {
        const order = sync.directoryOrder ?? [];
        expect(order.indexOf('tests')).toBeGreaterThanOrEqual(0);
        expect(order.indexOf('test-suites')).toBeGreaterThan(order.indexOf('tests'));
        for (const file of readdirSync(suitesDir).filter((f) => f.endsWith('.json') && f !== '.mj-sync.json')) {
          const rows = JSON.parse(readFileSync(resolve(suitesDir, file), 'utf8')) as SuiteMetaRecord[];
          for (const row of rows) {
            suitesByName.set(row.fields.Name, row);
          }
        }
      }
    }

    const declaredSuites = [
      ...mjApp.certification.suiteNames,
      ...(mjApp.certification.regressionSuiteName ? [mjApp.certification.regressionSuiteName] : []),
    ];
    expect(declaredSuites.length).toBeGreaterThan(0);

    for (const suiteName of declaredSuites) {
      const suite = suitesByName.get(suiteName);
      expect(suite, `Declared certification suite '${suiteName}' not found in testMetadataDirs`).toBeDefined();
      expect(suite?.fields.Status).toBe('Active');
      const members = suite?.relatedEntities?.['MJ: Test Suite Tests'] ?? [];
      expect(members.length, `Suite '${suiteName}' must link at least one test`).toBeGreaterThan(0);
      for (const member of members) {
        const target = testIdsByPk.get(member.fields.TestID.toUpperCase());
        expect(target, `Suite '${suiteName}' member TestID '${member.fields.TestID}' not found`).toBeDefined();
        expect(target?.fields.Status, `Suite '${suiteName}' member '${target?.fields.Name}' must be Active`).toBe('Active');
      }
    }

    // IT-FORMS-0001 and IT-FORMS-0002 remain Pending while their driver bundles are unregistered.
    for (const pk of ['E6C42AC7-1212-430F-8FC1-2D77A74FBDE5', 'F170B528-8340-447F-BC18-0949BCAE0BE2']) {
      expect(testIdsByPk.get(pk)?.fields.Status).toBe('Pending');
    }
  });

  it('ResolveGitSha falls back to HEAD, rejects zero SHA, and fails closed outside a git repo', () => {
    const expectedHead = execFileSync('git', ['rev-parse', '--verify', 'HEAD'], {
      cwd: REPO_ROOT,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
    }).trim();

    const prevEnv = process.env.GIT_SHA;
    try {
      delete process.env.GIT_SHA;
      expect(ResolveGitSha({ RepoRoot: REPO_ROOT })).toBe(expectedHead);
      expect(ResolveGitSha({ ExplicitSha: FIXED_GIT_SHA, RepoRoot: REPO_ROOT })).toBe(FIXED_GIT_SHA);
      expect(() => ResolveGitSha({ ExplicitSha: ZERO_GIT_SHA, RepoRoot: REPO_ROOT })).toThrow(/non-zero 40-character/);
      expect(() => ResolveGitSha({ ExplicitSha: 'not-a-sha', RepoRoot: REPO_ROOT })).toThrow(/non-zero 40-character/);

      process.env.GIT_SHA = ZERO_GIT_SHA;
      expect(() => ResolveGitSha({ RepoRoot: REPO_ROOT })).toThrow(/non-zero 40-character/);

      process.env.GIT_SHA = '';
      expect(() => ResolveGitSha({ RepoRoot: REPO_ROOT })).toThrow(/non-zero 40-character/);

      process.env.GIT_SHA = FIXED_GIT_SHA;
      expect(ResolveGitSha({ RepoRoot: REPO_ROOT })).toBe(FIXED_GIT_SHA);

      delete process.env.GIT_SHA;
      const nonGitDir = mkdtempSync(join(tmpdir(), 'forms-nogit-'));
      try {
        expect(() => ResolveGitSha({ RepoRoot: nonGitDir })).toThrow(/Could not resolve GitSha/);
      } finally {
        rmSync(nonGitDir, { recursive: true, force: true });
      }
    } finally {
      if (prevEnv === undefined) {
        delete process.env.GIT_SHA;
      } else {
        process.env.GIT_SHA = prevEnv;
      }
    }

    const badZeroManifest = buildBaselineManifest();
    badZeroManifest.Layer.GitSha = ZERO_GIT_SHA;
    expect(ValidateFormsWorldManifest(badZeroManifest).Valid).toBe(false);
    expect(ValidateFormsWorldManifest(badZeroManifest).Errors.some((e) => e.includes('non-zero 40-character'))).toBe(true);
  });

  it('declared worldSeedScript emits a valid worldManifestPath with HEAD SHA and merges upstream without overwriting it', () => {
    const mjApp = JSON.parse(readFileSync(resolve(REPO_ROOT, 'mj-app.json'), 'utf8')) as {
      certification: { worldSeedScript: string; worldManifestPath: string };
    };
    const seedAbs = resolve(REPO_ROOT, mjApp.certification.worldSeedScript);
    expect(existsSync(seedAbs)).toBe(true);

    const expectedHead = execFileSync('git', ['rev-parse', '--verify', 'HEAD'], {
      cwd: REPO_ROOT,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
    }).trim();

    const tempDir = mkdtempSync(join(tmpdir(), 'forms-seed-manifest-'));
    try {
      const upstreamCopy = join(tempDir, 'upstream.json');
      const upstreamRaw = readFileSync(resolve(FIXTURES_DIR, 'upstream-common-pascal.json'), 'utf8');
      writeFileSync(upstreamCopy, upstreamRaw, 'utf8');

      const outPath = join(tempDir, mjApp.certification.worldManifestPath);
      const seedUrl = pathToFileURL(seedAbs).href;
      const script = [
        `import { emitFormsWorldManifest, resolveFormsManifestPaths } from ${JSON.stringify(seedUrl)};`,
        `const defaults = resolveFormsManifestPaths({}, ${JSON.stringify(REPO_ROOT)});`,
        `if (defaults.outputPath !== ${JSON.stringify(resolve(REPO_ROOT, mjApp.certification.worldManifestPath))}) {`,
        `  throw new Error('Unexpected default manifest output: ' + defaults.outputPath);`,
        `}`,
        `emitFormsWorldManifest({ repoRoot: ${JSON.stringify(REPO_ROOT)} });`,
      ].join('\n');

      const childEnv: NodeJS.ProcessEnv = {
        ...process.env,
        WORLD_MANIFEST_OUT: outPath,
        WORLD_MANIFEST_PATH: upstreamCopy,
      };
      delete childEnv.GIT_SHA;

      execFileSync(process.execPath, ['--input-type=module', '-e', script], {
        cwd: REPO_ROOT,
        env: childEnv,
        stdio: 'pipe',
      });

      const emitted = JSON.parse(readFileSync(outPath, 'utf8')) as FormsWorldManifest;
      expect(ValidateFormsWorldManifest(emitted)).toEqual({ Valid: true, Errors: [] });
      expect(emitted.Layer.AppSlug).toBe('mj-bizapps-forms');
      expect(emitted.Layer.GitSha).toBe(expectedHead);
      expect(emitted.Layer.GitSha).not.toBe(ZERO_GIT_SHA);
      // Upstream record merged and upstream file left untouched.
      expect(emitted.Records['mj-bizapps-common.organizations.riv']).toBeDefined();
      expect(readFileSync(upstreamCopy, 'utf8')).toBe(upstreamRaw);
    } finally {
      rmSync(tempDir, { recursive: true, force: true });
    }
  });
});
