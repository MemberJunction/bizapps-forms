/**
 * Deterministic `world-manifest.forms.json` emitter conforming to the locked
 * MemberJunction `WorldManifest` v1 contract (STRICT PascalCase, matching
 * `@memberjunction/testing-engine` and `bizapps-common#574`).
 *
 * Enforces strict non-nil RFC-4122 UUID validation on every identity and record
 * ID, strict 40-hex `GitSha` and canonical lowercase `AppSlug` validation,
 * merges upstream PascalCase manifests (`core-mj`, `mj-bizapps-common`,
 * `mj-bizapps-tasks`), and fails closed on schema or uniqueness violations.
 */
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { NormalizeUUID, UUIDsEqual } from '@memberjunction/global';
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
  FORMS_APP_NAME,
  FORMS_ENTITIES,
  FORMS_WORLD_APP_SLUG,
  FORMS_WORLD_DEPENDS_ON,
  FORMS_WORLD_SEED_TEST_ID,
} from './canonical-ids.js';

export const WORLD_MANIFEST_SCHEMA_VERSION = 1 as const;
export const NIL_UUID = '00000000-0000-0000-0000-000000000000';
export const RFC4122_UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
export const GIT_SHA_40_HEX_REGEX = /^[0-9a-fA-F]{40}$/;
export const ZERO_GIT_SHA = '0000000000000000000000000000000000000000';
export const CANONICAL_APP_SLUG_REGEX = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

const WORLD_PLACEHOLDER_PATTERN = /\{\{world\.([A-Za-z0-9_.-]+)\}\}/g;

export type FormsWorldSecurityOperation = 'read' | 'create' | 'update' | 'delete' | 'execute';

export interface FormsWorldManifestLayer {
  AppSlug: string;
  Version: string;
  GitSha: string;
  HasNewCommitsSincePriorEdge: boolean;
  DependsOn: string[];
}

export interface FormsWorldManifestIdentity {
  UserId: string;
  Email: string;
  AppSlug: string;
  Description?: string;
  RoleNames?: string[];
  TenantKey?: string;
}

export type FormsWorldKeyFieldValue = string | number | boolean | null;

export interface FormsWorldManifestRecord {
  Entity: string;
  Id: string;
  AppSlug: string;
  KeyFields?: Record<string, FormsWorldKeyFieldValue>;
  CreatedByTestId?: string;
  Scratch?: boolean;
}

export interface FormsWorldManifestSecurityExpectation {
  Identity: string;
  Entity: string;
  Field?: string;
  Operation: FormsWorldSecurityOperation;
  Expect: 'allow' | 'deny';
}

export interface FormsWorldManifestUiCoverageEntry {
  AppName: string;
  DashboardOrResource?: string;
  RequiredTestIds: string[];
}

export interface FormsWorldManifest {
  SchemaVersion: 1;
  Layer: FormsWorldManifestLayer;
  Identities: Record<string, FormsWorldManifestIdentity>;
  Records: Record<string, FormsWorldManifestRecord>;
  SecurityExpectations: FormsWorldManifestSecurityExpectation[];
  UiCoverageMap: FormsWorldManifestUiCoverageEntry[];
  Layers?: FormsWorldManifestLayer[];
  GeneratedAt: string;
}

export interface BuildFormsWorldManifestOptions {
  Version?: string;
  GitSha: string;
  HasNewCommitsSincePriorEdge?: boolean;
  GeneratedAt?: string;
  UpstreamManifest?: FormsWorldManifest;
  UpstreamManifests?: FormsWorldManifest[];
}

export interface FormsManifestValidationResult {
  Valid: boolean;
  Errors: string[];
}

interface AppManifestFile {
  version?: string;
}

interface FlatKeyLookupResult {
  Found: boolean;
  Key: string;
  Rest: string[];
}

/**
 * Checks whether a value is a non-nil RFC-4122 UUID (versions 1-5, RFC variant).
 */
export function IsStrictRFC4122UUID(value: string | null | undefined): boolean {
  if (typeof value !== 'string') {
    return false;
  }
  const trimmed = value.trim();
  if (trimmed.length === 0 || UUIDsEqual(trimmed, NIL_UUID)) {
    return false;
  }
  return RFC4122_UUID_REGEX.test(trimmed);
}

/**
 * Checks whether a value is a strict, non-zero 40-character hexadecimal Git commit SHA.
 */
export function IsStrictGitSha(value: string | null | undefined): boolean {
  return typeof value === 'string' && GIT_SHA_40_HEX_REGEX.test(value) && value !== ZERO_GIT_SHA;
}

export interface ResolveGitShaOptions {
  ExplicitSha?: string | null;
  RepoRoot?: string;
}

/**
 * Resolves a strict, non-zero 40-character hexadecimal Git commit SHA from:
 *   1. `options.ExplicitSha` (fails closed if provided and invalid/empty/zero),
 *   2. `process.env.GIT_SHA` (fails closed if set and invalid/empty/zero),
 *   3. `git rev-parse --verify HEAD` in `options.RepoRoot` (defaults to this repo root).
 *
 * Throws if no valid commit SHA can be resolved. Never falls back to a zero SHA.
 */
export function ResolveGitSha(options: ResolveGitShaOptions = {}): string {
  if (options.ExplicitSha !== undefined && options.ExplicitSha !== null) {
    const explicit = options.ExplicitSha.trim();
    if (!IsStrictGitSha(explicit)) {
      throw new Error(
        `Invalid explicit GitSha '${options.ExplicitSha}': must be a non-zero 40-character hexadecimal SHA`,
      );
    }
    return explicit;
  }

  if (process.env.GIT_SHA !== undefined) {
    const envSha = process.env.GIT_SHA.trim();
    if (!IsStrictGitSha(envSha)) {
      throw new Error(
        `Invalid GIT_SHA '${process.env.GIT_SHA}': must be a non-zero 40-character hexadecimal SHA`,
      );
    }
    return envSha;
  }

  const repoRoot = options.RepoRoot ?? ResolveRepoRoot();
  let headSha = '';
  try {
    headSha = execFileSync('git', ['rev-parse', '--verify', 'HEAD'], {
      cwd: repoRoot,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
    }).trim();
  } catch (err) {
    const detail = err instanceof Error ? err.message : String(err);
    throw new Error(
      `Could not resolve GitSha from --git-sha, GIT_SHA, or 'git rev-parse --verify HEAD' in '${repoRoot}': ${detail}`,
    );
  }

  if (!IsStrictGitSha(headSha)) {
    throw new Error(
      `Resolved HEAD SHA '${headSha}' in '${repoRoot}' is not a valid non-zero 40-character hexadecimal SHA`,
    );
  }
  return headSha;
}

/**
 * Checks whether a value is a canonical lowercase hyphenated AppSlug.
 */
export function IsCanonicalAppSlug(value: string | null | undefined): boolean {
  return typeof value === 'string' && CANONICAL_APP_SLUG_REGEX.test(value);
}

/**
 * Resolves the repository root relative to this module (works from `src/` and `dist/`).
 */
export function ResolveRepoRoot(): string {
  let dir = dirname(fileURLToPath(import.meta.url));
  for (let depth = 0; depth < 8; depth += 1) {
    if (existsSync(resolve(dir, 'mj-app.json'))) {
      return dir;
    }
    const parent = dirname(dir);
    if (parent === dir) {
      break;
    }
    dir = parent;
  }
  throw new Error('Could not locate mj-app.json in parent directories');
}

/**
 * Reads the canonical app version from `mj-app.json`, falling back to `package.json`.
 */
export function ReadFormsAppVersion(repoRoot: string = ResolveRepoRoot()): string {
  for (const filename of ['mj-app.json', 'package.json']) {
    const filePath = resolve(repoRoot, filename);
    if (!existsSync(filePath)) {
      continue;
    }
    const parsed = JSON.parse(readFileSync(filePath, 'utf8')) as AppManifestFile;
    if (typeof parsed.version === 'string' && parsed.version.trim().length > 0) {
      return parsed.version.trim();
    }
  }
  throw new Error(`Could not read non-empty version from mj-app.json or package.json under '${repoRoot}'`);
}

function buildCanonicalIdentities(): Record<string, FormsWorldManifestIdentity> {
  const identities: Record<string, FormsWorldManifestIdentity> = {};
  for (const seed of CANONICAL_IDENTITIES) {
    identities[seed.Key] = {
      UserId: seed.UserId,
      Email: seed.Email,
      AppSlug: FORMS_WORLD_APP_SLUG,
      Description: seed.Description,
      RoleNames: [...seed.RoleNames],
    };
  }
  return identities;
}

function addFormRecords(records: Record<string, FormsWorldManifestRecord>): void {
  for (const form of CANONICAL_FORMS) {
    records[`${FORMS_WORLD_APP_SLUG}.forms.${form.Slug}`] = {
      Entity: FORMS_ENTITIES.Form,
      Id: form.ID,
      AppSlug: FORMS_WORLD_APP_SLUG,
      KeyFields: {
        Name: form.Name,
        Status: form.Status,
        RenderMode: form.RenderMode,
        CategoryName: form.CategoryName,
        StyleName: form.StyleName,
        RequiresPublishApproval: form.RequiresPublishApproval,
      },
      CreatedByTestId: FORMS_WORLD_SEED_TEST_ID,
      Scratch: false,
    };

    records[`${FORMS_WORLD_APP_SLUG}.formVersions.${form.VersionSlug}`] = {
      Entity: FORMS_ENTITIES.FormVersion,
      Id: form.VersionID,
      AppSlug: FORMS_WORLD_APP_SLUG,
      KeyFields: {
        Name: `${form.Name} v1`,
        FormID: form.ID,
        VersionNumber: 1,
        Status: form.VersionStatus,
      },
      CreatedByTestId: FORMS_WORLD_SEED_TEST_ID,
      Scratch: false,
    };
  }
}

function addStructureAndDistributionRecords(records: Record<string, FormsWorldManifestRecord>): void {
  for (const page of CANONICAL_FORM_PAGES) {
    records[`${FORMS_WORLD_APP_SLUG}.formPages.${page.Slug}`] = {
      Entity: FORMS_ENTITIES.FormPage,
      Id: page.ID,
      AppSlug: FORMS_WORLD_APP_SLUG,
      KeyFields: {
        Name: page.Title,
        FormSlug: page.FormSlug,
        DisplayOrder: page.DisplayOrder,
      },
      CreatedByTestId: FORMS_WORLD_SEED_TEST_ID,
      Scratch: false,
    };
  }

  for (const dist of CANONICAL_DISTRIBUTIONS) {
    records[`${FORMS_WORLD_APP_SLUG}.distributions.${dist.Slug}`] = {
      Entity: FORMS_ENTITIES.FormDistribution,
      Id: dist.ID,
      AppSlug: FORMS_WORLD_APP_SLUG,
      KeyFields: {
        Name: dist.Name,
        Slug: dist.DistributionSlug,
        ChannelType: dist.ChannelType,
        Status: dist.Status,
        MaxResponses: dist.MaxResponses,
        ResponseCount: dist.ResponseCount,
      },
      CreatedByTestId: FORMS_WORLD_SEED_TEST_ID,
      Scratch: false,
    };
  }
}

function addAutomationAndReferenceRecords(records: Record<string, FormsWorldManifestRecord>): void {
  for (const binding of CANONICAL_BINDINGS) {
    records[`${FORMS_WORLD_APP_SLUG}.entityBindings.${binding.Slug}`] = {
      Entity: FORMS_ENTITIES.FormEntityBinding,
      Id: binding.ID,
      AppSlug: FORMS_WORLD_APP_SLUG,
      KeyFields: {
        Name: binding.Name,
        TargetEntityName: binding.TargetEntityName,
        Status: binding.Status,
      },
      CreatedByTestId: FORMS_WORLD_SEED_TEST_ID,
      Scratch: false,
    };
  }

  for (const automation of CANONICAL_AUTOMATIONS) {
    records[`${FORMS_WORLD_APP_SLUG}.automations.${automation.Slug}`] = {
      Entity: FORMS_ENTITIES.FormAutomation,
      Id: automation.ID,
      AppSlug: FORMS_WORLD_APP_SLUG,
      KeyFields: {
        Name: automation.Name,
        TargetType: automation.TargetType,
        Trigger: automation.Trigger,
        ExecutionMode: automation.ExecutionMode,
        IsActive: automation.IsActive,
      },
      CreatedByTestId: FORMS_WORLD_SEED_TEST_ID,
      Scratch: false,
    };
  }

  for (const dashboard of CANONICAL_DASHBOARDS) {
    records[`${FORMS_WORLD_APP_SLUG}.dashboards.${dashboard.Slug}`] = {
      Entity: FORMS_ENTITIES.Dashboard,
      Id: dashboard.ID,
      AppSlug: FORMS_WORLD_APP_SLUG,
      KeyFields: { Name: dashboard.Name, DriverClass: dashboard.DriverClass },
      CreatedByTestId: FORMS_WORLD_SEED_TEST_ID,
      Scratch: false,
    };
  }

  for (const role of CANONICAL_ROLES) {
    records[`${FORMS_WORLD_APP_SLUG}.roles.${role.Slug}`] = {
      Entity: FORMS_ENTITIES.Role,
      Id: role.ID,
      AppSlug: FORMS_WORLD_APP_SLUG,
      KeyFields: { Name: role.Name },
      CreatedByTestId: FORMS_WORLD_SEED_TEST_ID,
      Scratch: false,
    };
  }
}

function addPartyRecords(records: Record<string, FormsWorldManifestRecord>): void {
  for (const org of CANONICAL_ORGANIZATIONS) {
    records[`${FORMS_WORLD_APP_SLUG}.organizations.${org.Slug}`] = {
      Entity: FORMS_ENTITIES.CommonOrganization,
      Id: org.ID,
      AppSlug: FORMS_WORLD_APP_SLUG,
      KeyFields: { Name: org.Name, Website: org.Website },
      CreatedByTestId: FORMS_WORLD_SEED_TEST_ID,
      Scratch: false,
    };
  }

  for (const person of CANONICAL_PEOPLE) {
    records[`${FORMS_WORLD_APP_SLUG}.people.${person.Slug}`] = {
      Entity: FORMS_ENTITIES.CommonPerson,
      Id: person.ID,
      AppSlug: FORMS_WORLD_APP_SLUG,
      KeyFields: {
        Name: `${person.FirstName} ${person.LastName}`,
        FirstName: person.FirstName,
        LastName: person.LastName,
        Email: person.Email,
        Title: person.Title,
        OrganizationID: person.OrganizationID,
      },
      CreatedByTestId: FORMS_WORLD_SEED_TEST_ID,
      Scratch: false,
    };
  }
}

function buildCanonicalRecords(): Record<string, FormsWorldManifestRecord> {
  const records: Record<string, FormsWorldManifestRecord> = {};
  addFormRecords(records);
  addStructureAndDistributionRecords(records);
  addAutomationAndReferenceRecords(records);
  addPartyRecords(records);
  return records;
}

function buildSecurityExpectations(): FormsWorldManifestSecurityExpectation[] {
  return [
    { Identity: 'formsOwner', Entity: FORMS_ENTITIES.Form, Operation: 'read', Expect: 'allow' },
    { Identity: 'formsOwner', Entity: FORMS_ENTITIES.FormDistribution, Operation: 'read', Expect: 'allow' },
    { Identity: 'formsOwner', Entity: FORMS_ENTITIES.FormResponse, Operation: 'read', Expect: 'allow' },
    { Identity: 'formsOwner', Entity: FORMS_ENTITIES.FormAutomationRun, Operation: 'read', Expect: 'allow' },
    { Identity: 'formsAuthor', Entity: FORMS_ENTITIES.Form, Operation: 'read', Expect: 'allow' },
    { Identity: 'formsAuthor', Entity: FORMS_ENTITIES.Form, Operation: 'create', Expect: 'deny' },
    { Identity: 'formsRespondent', Entity: FORMS_ENTITIES.Form, Operation: 'read', Expect: 'deny' },
    { Identity: 'formsRespondent', Entity: FORMS_ENTITIES.FormVersion, Operation: 'read', Expect: 'deny' },
    { Identity: 'formsRespondent', Entity: FORMS_ENTITIES.FormAutomation, Operation: 'read', Expect: 'deny' },
    { Identity: 'formsRespondent', Entity: FORMS_ENTITIES.FormEntityBinding, Operation: 'read', Expect: 'deny' },
    { Identity: 'formsRespondent', Entity: FORMS_ENTITIES.FormResponse, Operation: 'update', Expect: 'deny' },
    { Identity: 'formsRespondent', Entity: FORMS_ENTITIES.FormResponse, Operation: 'delete', Expect: 'deny' },
    { Identity: 'formsAutomationService', Entity: FORMS_ENTITIES.Form, Operation: 'read', Expect: 'allow' },
    { Identity: 'formsAutomationService', Entity: FORMS_ENTITIES.FormResponse, Operation: 'read', Expect: 'allow' },
    { Identity: 'formsAutomationService', Entity: FORMS_ENTITIES.FormUpload, Operation: 'create', Expect: 'deny' },
  ];
}

function buildUiCoverageMap(): FormsWorldManifestUiCoverageEntry[] {
  return [
    {
      AppName: FORMS_APP_NAME,
      DashboardOrResource: 'FormsHomeDashboard',
      RequiredTestIds: ['REG-FORMS-0001'],
    },
    {
      AppName: FORMS_APP_NAME,
      DashboardOrResource: 'FormsReportingDashboard',
      RequiredTestIds: ['REG-FORMS-0002'],
    },
  ];
}

const VALID_SECURITY_OPERATIONS = new Set<string>(['read', 'create', 'update', 'delete', 'execute']);
const VALID_SECURITY_EXPECTS = new Set<string>(['allow', 'deny']);

function isPlainRecord<T extends object>(value: T | null | undefined): value is T {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function validateLayer(layer: FormsWorldManifestLayer | null | undefined, label: string, errors: string[]): void {
  if (!isPlainRecord(layer)) {
    errors.push(`${label} must be an object`);
    return;
  }
  if (!IsCanonicalAppSlug(layer.AppSlug)) {
    errors.push(`${label}.AppSlug '${String(layer.AppSlug)}' must be a canonical lowercase slug`);
  }
  if (typeof layer.Version !== 'string' || layer.Version.trim().length === 0) {
    errors.push(`${label}.Version must be a non-empty string`);
  }
  if (!IsStrictGitSha(layer.GitSha)) {
    errors.push(`${label}.GitSha '${String(layer.GitSha)}' must be a non-zero 40-character hexadecimal SHA`);
  }
  if (typeof layer.HasNewCommitsSincePriorEdge !== 'boolean') {
    errors.push(`${label}.HasNewCommitsSincePriorEdge must be a boolean`);
  }
  if (!Array.isArray(layer.DependsOn)) {
    errors.push(`${label}.DependsOn must be an array`);
  } else {
    layer.DependsOn.forEach((dep, idx) => {
      if (!IsCanonicalAppSlug(dep)) {
        errors.push(`${label}.DependsOn[${idx}] '${String(dep)}' must be a canonical lowercase slug`);
      }
    });
  }
}

function validateIdentities(
  identities: Record<string, FormsWorldManifestIdentity> | null | undefined,
  errors: string[],
): void {
  if (!isPlainRecord(identities)) {
    errors.push('Identities must be an object');
    return;
  }
  const seenIds = new Set<string>();
  for (const [key, identity] of Object.entries(identities)) {
    const prefix = `Identities.${key}`;
    if (!isPlainRecord(identity)) {
      errors.push(`${prefix} must be an object`);
      continue;
    }
    if (!IsStrictRFC4122UUID(identity.UserId)) {
      errors.push(`${prefix}.UserId '${identity.UserId}' must be a non-nil RFC-4122 UUID`);
      continue;
    }
    const norm = NormalizeUUID(identity.UserId);
    if (seenIds.has(norm)) {
      errors.push(`${prefix}.UserId '${identity.UserId}' duplicates another identity UUID`);
    }
    seenIds.add(norm);
    if (typeof identity.Email !== 'string' || identity.Email.trim().length === 0) {
      errors.push(`${prefix}.Email must be a non-empty string`);
    }
    if (!IsCanonicalAppSlug(identity.AppSlug)) {
      errors.push(`${prefix}.AppSlug '${String(identity.AppSlug)}' must be a canonical lowercase slug`);
    }
  }
}

function validateRecords(
  records: Record<string, FormsWorldManifestRecord> | null | undefined,
  errors: string[],
): void {
  if (!isPlainRecord(records)) {
    errors.push('Records must be an object');
    return;
  }
  const idsByEntity = new Map<string, Map<string, string>>();
  for (const [key, record] of Object.entries(records)) {
    const prefix = `Records.${key}`;
    if (!isPlainRecord(record)) {
      errors.push(`${prefix} must be an object`);
      continue;
    }
    if (typeof record.Entity !== 'string' || record.Entity.trim().length === 0) {
      errors.push(`${prefix}.Entity must be a non-empty string`);
      continue;
    }
    if (!IsStrictRFC4122UUID(record.Id)) {
      errors.push(`${prefix}.Id '${record.Id}' must be a non-nil RFC-4122 UUID`);
      continue;
    }
    if (!IsCanonicalAppSlug(record.AppSlug)) {
      errors.push(`${prefix}.AppSlug '${String(record.AppSlug)}' must be a canonical lowercase slug`);
    } else if (!key.startsWith(`${record.AppSlug}.`)) {
      errors.push(`${prefix} key must start with '${record.AppSlug}.'`);
    }
    const normId = NormalizeUUID(record.Id);
    const entityMap = idsByEntity.get(record.Entity) ?? new Map<string, string>();
    const existing = entityMap.get(normId);
    if (existing !== undefined) {
      errors.push(`${prefix}.Id '${record.Id}' duplicates '${existing}' within entity '${record.Entity}'`);
    } else {
      entityMap.set(normId, key);
      idsByEntity.set(record.Entity, entityMap);
    }
  }
}

function validateSecurityExpectations(
  expectations: FormsWorldManifestSecurityExpectation[] | null | undefined,
  errors: string[],
): void {
  if (!Array.isArray(expectations)) {
    errors.push('SecurityExpectations must be an array');
    return;
  }
  expectations.forEach((entry, idx) => {
    const prefix = `SecurityExpectations[${idx}]`;
    if (!isPlainRecord(entry)) {
      errors.push(`${prefix} must be an object`);
      return;
    }
    if (typeof entry.Identity !== 'string' || entry.Identity.trim().length === 0) {
      errors.push(`${prefix}.Identity must be a non-empty string`);
    }
    if (typeof entry.Entity !== 'string' || entry.Entity.trim().length === 0) {
      errors.push(`${prefix}.Entity must be a non-empty string`);
    }
    if (entry.Field !== undefined && typeof entry.Field !== 'string') {
      errors.push(`${prefix}.Field must be a string when specified`);
    }
    if (typeof entry.Operation !== 'string' || !VALID_SECURITY_OPERATIONS.has(entry.Operation)) {
      errors.push(`${prefix}.Operation '${String(entry.Operation)}' must be one of read|create|update|delete|execute`);
    }
    if (typeof entry.Expect !== 'string' || !VALID_SECURITY_EXPECTS.has(entry.Expect)) {
      errors.push(`${prefix}.Expect '${String(entry.Expect)}' must be one of allow|deny`);
    }
  });
}

function validateUiCoverage(
  entries: FormsWorldManifestUiCoverageEntry[] | null | undefined,
  errors: string[],
): void {
  if (!Array.isArray(entries)) {
    errors.push('UiCoverageMap must be an array');
    return;
  }
  entries.forEach((entry, idx) => {
    const prefix = `UiCoverageMap[${idx}]`;
    if (!isPlainRecord(entry)) {
      errors.push(`${prefix} must be an object`);
      return;
    }
    if (typeof entry.AppName !== 'string' || entry.AppName.trim().length === 0) {
      errors.push(`${prefix}.AppName must be a non-empty string`);
    }
    if (entry.DashboardOrResource !== undefined && typeof entry.DashboardOrResource !== 'string') {
      errors.push(`${prefix}.DashboardOrResource must be a string when specified`);
    }
    if (!Array.isArray(entry.RequiredTestIds) || entry.RequiredTestIds.length === 0) {
      errors.push(`${prefix}.RequiredTestIds must be a non-empty array`);
    } else if (entry.RequiredTestIds.some((id) => typeof id !== 'string' || id.trim().length === 0)) {
      errors.push(`${prefix}.RequiredTestIds must contain only non-empty strings`);
    }
  });
}

/**
 * Validates a `FormsWorldManifest` against the locked PascalCase v1 contract.
 */
export function ValidateFormsWorldManifest(manifest: FormsWorldManifest): FormsManifestValidationResult {
  const errors: string[] = [];
  if (!isPlainRecord(manifest)) {
    return { Valid: false, Errors: ['Manifest must be an object'] };
  }
  if (manifest.SchemaVersion !== WORLD_MANIFEST_SCHEMA_VERSION) {
    errors.push(`SchemaVersion must be ${WORLD_MANIFEST_SCHEMA_VERSION}`);
  }
  validateLayer(manifest.Layer, 'Layer', errors);
  validateIdentities(manifest.Identities, errors);
  validateRecords(manifest.Records, errors);
  validateSecurityExpectations(manifest.SecurityExpectations, errors);
  validateUiCoverage(manifest.UiCoverageMap, errors);
  if (manifest.Layers !== undefined) {
    if (!Array.isArray(manifest.Layers)) {
      errors.push('Layers must be an array when specified');
    } else {
      manifest.Layers.forEach((layer, idx) => validateLayer(layer, `Layers[${idx}]`, errors));
    }
  }
  if (typeof manifest.GeneratedAt !== 'string' || Number.isNaN(Date.parse(manifest.GeneratedAt))) {
    errors.push('GeneratedAt must be a valid ISO-8601 timestamp');
  }
  return { Valid: errors.length === 0, Errors: errors };
}

function mergeIdentityMap(
  target: Record<string, FormsWorldManifestIdentity>,
  keyByUserId: Map<string, string>,
  source: Record<string, FormsWorldManifestIdentity>,
): void {
  for (const [key, identity] of Object.entries(source)) {
    const normId = NormalizeUUID(identity.UserId);
    const existing = target[key];
    if (existing !== undefined) {
      const sameIdentity =
        UUIDsEqual(existing.UserId, identity.UserId) &&
        existing.Email.trim().toLowerCase() === identity.Email.trim().toLowerCase() &&
        existing.AppSlug === identity.AppSlug;
      if (!sameIdentity) {
        throw new Error(
          `Identity conflict for '${key}': existing (${existing.UserId}, ${existing.Email}, ${existing.AppSlug}) differs from incoming (${identity.UserId}, ${identity.Email}, ${identity.AppSlug})`,
        );
      }
      continue;
    }
    const existingKeyForId = keyByUserId.get(normId);
    if (existingKeyForId !== undefined) {
      throw new Error(
        `Identity UUID conflict: '${key}' and '${existingKeyForId}' both reference UserId '${identity.UserId}'`,
      );
    }
    target[key] = {
      ...identity,
      ...(identity.RoleNames ? { RoleNames: [...identity.RoleNames] } : {}),
    };
    keyByUserId.set(normId, key);
  }
}

function mergeRecordMap(
  target: Record<string, FormsWorldManifestRecord>,
  keysByEntityAndId: Map<string, Map<string, string>>,
  source: Record<string, FormsWorldManifestRecord>,
): void {
  for (const [key, record] of Object.entries(source)) {
    const normId = NormalizeUUID(record.Id);
    const existing = target[key];
    if (existing !== undefined) {
      const sameRecord =
        existing.Entity === record.Entity &&
        UUIDsEqual(existing.Id, record.Id) &&
        existing.AppSlug === record.AppSlug;
      if (!sameRecord) {
        throw new Error(
          `Record conflict for '${key}': existing (${existing.Entity}, ${existing.Id}, ${existing.AppSlug}) differs from incoming (${record.Entity}, ${record.Id}, ${record.AppSlug})`,
        );
      }
      continue;
    }
    const entityMap = keysByEntityAndId.get(record.Entity) ?? new Map<string, string>();
    const existingKeyForId = entityMap.get(normId);
    if (existingKeyForId !== undefined) {
      throw new Error(
        `Record ID conflict in entity '${record.Entity}': '${key}' and '${existingKeyForId}' both reference Id '${record.Id}'`,
      );
    }
    target[key] = {
      ...record,
      ...(record.KeyFields ? { KeyFields: { ...record.KeyFields } } : {}),
    };
    entityMap.set(normId, key);
    keysByEntityAndId.set(record.Entity, entityMap);
  }
}

function mergeSecurityExpectations(
  target: FormsWorldManifestSecurityExpectation[],
  seenKeys: Set<string>,
  source: readonly FormsWorldManifestSecurityExpectation[],
): void {
  for (const entry of source) {
    const key = `${entry.Identity}|${entry.Entity}|${entry.Field ?? ''}|${entry.Operation}|${entry.Expect}`;
    if (seenKeys.has(key)) {
      continue;
    }
    seenKeys.add(key);
    target.push({ ...entry });
  }
}

function mergeUiCoverageMap(
  target: FormsWorldManifestUiCoverageEntry[],
  byKey: Map<string, FormsWorldManifestUiCoverageEntry>,
  source: readonly FormsWorldManifestUiCoverageEntry[],
): void {
  for (const entry of source) {
    const key = `${entry.AppName}|${entry.DashboardOrResource ?? ''}`;
    const existing = byKey.get(key);
    if (existing === undefined) {
      const cloned: FormsWorldManifestUiCoverageEntry = {
        ...entry,
        RequiredTestIds: Array.from(new Set(entry.RequiredTestIds)),
      };
      byKey.set(key, cloned);
      target.push(cloned);
      continue;
    }
    const seenIds = new Set(existing.RequiredTestIds);
    for (const testId of entry.RequiredTestIds) {
      if (!seenIds.has(testId)) {
        seenIds.add(testId);
        existing.RequiredTestIds.push(testId);
      }
    }
  }
}

function topologicallySortLayers(bySlug: Map<string, FormsWorldManifestLayer>): FormsWorldManifestLayer[] {
  const ordered: FormsWorldManifestLayer[] = [];
  const state = new Map<string, 'visiting' | 'visited'>();

  const visit = (slug: string): void => {
    const current = state.get(slug);
    if (current === 'visited') {
      return;
    }
    if (current === 'visiting') {
      throw new Error(`Cyclic layer dependency detected involving '${slug}'`);
    }
    state.set(slug, 'visiting');
    const layer = bySlug.get(slug);
    if (layer !== undefined) {
      for (const dep of layer.DependsOn) {
        if (bySlug.has(dep)) {
          visit(dep);
        }
      }
      ordered.push(layer);
    }
    state.set(slug, 'visited');
  };

  for (const slug of bySlug.keys()) {
    visit(slug);
  }
  return ordered;
}

function mergeLayers(
  upstreams: readonly FormsWorldManifest[],
  currentLayer: FormsWorldManifestLayer,
): FormsWorldManifestLayer[] {
  const bySlug = new Map<string, FormsWorldManifestLayer>();
  for (const upstream of upstreams) {
    const source = upstream.Layers ?? [upstream.Layer];
    for (const layer of source) {
      if (!bySlug.has(layer.AppSlug)) {
        bySlug.set(layer.AppSlug, { ...layer, DependsOn: [...layer.DependsOn] });
      }
    }
  }
  if (!bySlug.has(currentLayer.AppSlug)) {
    bySlug.set(currentLayer.AppSlug, { ...currentLayer, DependsOn: [...currentLayer.DependsOn] });
  }
  return topologicallySortLayers(bySlug);
}

function validateAndMergeUpstream(
  upstream: FormsWorldManifest,
  idx: number,
  identities: Record<string, FormsWorldManifestIdentity>,
  keyByUserId: Map<string, string>,
  records: Record<string, FormsWorldManifestRecord>,
  keysByEntityAndId: Map<string, Map<string, string>>,
  securityExpectations: FormsWorldManifestSecurityExpectation[],
  seenExpectations: Set<string>,
  uiCoverageMap: FormsWorldManifestUiCoverageEntry[],
  uiByKey: Map<string, FormsWorldManifestUiCoverageEntry>,
): void {
  const validation = ValidateFormsWorldManifest(upstream);
  if (!validation.Valid) {
    throw new Error(`Invalid upstream manifest [${idx}]: ${validation.Errors.join('; ')}`);
  }
  mergeIdentityMap(identities, keyByUserId, upstream.Identities);
  mergeRecordMap(records, keysByEntityAndId, upstream.Records);
  mergeSecurityExpectations(securityExpectations, seenExpectations, upstream.SecurityExpectations);
  mergeUiCoverageMap(uiCoverageMap, uiByKey, upstream.UiCoverageMap);
}

/**
 * Builds and validates the canonical `world-manifest.forms.json` document,
 * optionally composing on top of one or more upstream PascalCase manifests
 * (e.g., `core-mj`, `mj-bizapps-common`, `mj-bizapps-tasks`).
 */
export function BuildFormsWorldManifest(options: BuildFormsWorldManifestOptions): FormsWorldManifest {
  const layer: FormsWorldManifestLayer = {
    AppSlug: FORMS_WORLD_APP_SLUG,
    Version: options.Version ?? ReadFormsAppVersion(),
    GitSha: options.GitSha,
    HasNewCommitsSincePriorEdge: options.HasNewCommitsSincePriorEdge ?? true,
    DependsOn: [...FORMS_WORLD_DEPENDS_ON],
  };

  const upstreams: FormsWorldManifest[] = [
    ...(options.UpstreamManifest ? [options.UpstreamManifest] : []),
    ...(options.UpstreamManifests ?? []),
  ];

  const identities: Record<string, FormsWorldManifestIdentity> = {};
  const keyByUserId = new Map<string, string>();
  const records: Record<string, FormsWorldManifestRecord> = {};
  const keysByEntityAndId = new Map<string, Map<string, string>>();
  const securityExpectations: FormsWorldManifestSecurityExpectation[] = [];
  const seenExpectations = new Set<string>();
  const uiCoverageMap: FormsWorldManifestUiCoverageEntry[] = [];
  const uiByKey = new Map<string, FormsWorldManifestUiCoverageEntry>();

  upstreams.forEach((upstream, idx) =>
    validateAndMergeUpstream(
      upstream,
      idx,
      identities,
      keyByUserId,
      records,
      keysByEntityAndId,
      securityExpectations,
      seenExpectations,
      uiCoverageMap,
      uiByKey,
    ),
  );

  mergeIdentityMap(identities, keyByUserId, buildCanonicalIdentities());
  mergeRecordMap(records, keysByEntityAndId, buildCanonicalRecords());
  mergeSecurityExpectations(securityExpectations, seenExpectations, buildSecurityExpectations());
  mergeUiCoverageMap(uiCoverageMap, uiByKey, buildUiCoverageMap());

  const manifest: FormsWorldManifest = {
    SchemaVersion: WORLD_MANIFEST_SCHEMA_VERSION,
    Layer: layer,
    Identities: identities,
    Records: records,
    SecurityExpectations: securityExpectations,
    UiCoverageMap: uiCoverageMap,
    Layers: mergeLayers(upstreams, layer),
    GeneratedAt: options.GeneratedAt ?? new Date().toISOString(),
  };

  const validation = ValidateFormsWorldManifest(manifest);
  if (!validation.Valid) {
    throw new Error(`Invalid FormsWorldManifest: ${validation.Errors.join('; ')}`);
  }
  return manifest;
}

/**
 * Loads and validates an upstream PascalCase `WorldManifest` JSON file.
 */
export function LoadUpstreamManifest(filePath: string): FormsWorldManifest {
  const parsed = JSON.parse(readFileSync(filePath, 'utf8')) as FormsWorldManifest;
  const validation = ValidateFormsWorldManifest(parsed);
  if (!validation.Valid) {
    throw new Error(`Invalid upstream manifest at '${filePath}': ${validation.Errors.join('; ')}`);
  }
  return parsed;
}

function sortRecordMap<T>(map: Record<string, T>): Record<string, T> {
  const sorted: Record<string, T> = {};
  for (const key of Object.keys(map).sort()) {
    sorted[key] = map[key];
  }
  return sorted;
}

/**
 * Serializes a manifest deterministically with sorted identity and record keys.
 */
export function SerializeWorldManifest(manifest: FormsWorldManifest): string {
  const normalized: FormsWorldManifest = {
    SchemaVersion: manifest.SchemaVersion,
    Layer: manifest.Layer,
    Identities: sortRecordMap(manifest.Identities),
    Records: sortRecordMap(manifest.Records),
    SecurityExpectations: manifest.SecurityExpectations,
    UiCoverageMap: manifest.UiCoverageMap,
    ...(manifest.Layers ? { Layers: manifest.Layers } : {}),
    GeneratedAt: manifest.GeneratedAt,
  };
  return `${JSON.stringify(normalized, null, 2)}\n`;
}

/**
 * Writes the serialized `world-manifest.forms.json` document to disk.
 */
export function WriteFormsWorldManifest(outputPath: string, manifest: FormsWorldManifest): void {
  const absPath = resolve(outputPath);
  mkdirSync(dirname(absPath), { recursive: true });
  writeFileSync(absPath, SerializeWorldManifest(manifest), 'utf8');
}

function matchFlatKey(keys: readonly string[], segments: readonly string[]): FlatKeyLookupResult | null {
  for (let len = segments.length; len >= 1; len -= 1) {
    const candidate = segments.slice(0, len).join('.');
    if (keys.includes(candidate)) {
      return { Found: true, Key: candidate, Rest: segments.slice(len) };
    }
  }
  return null;
}

function lookupCaseInsensitive(obj: Record<string, FormsWorldKeyFieldValue | string | boolean | number | null | undefined>, key: string): FormsWorldKeyFieldValue | undefined {
  const lower = key.toLowerCase();
  for (const [k, v] of Object.entries(obj)) {
    if (k.toLowerCase() === lower) {
      return v;
    }
  }
  return undefined;
}

function resolveRecordPlaceholder(manifest: FormsWorldManifest, segments: readonly string[]): string | undefined {
  const match = matchFlatKey(Object.keys(manifest.Records), segments);
  if (!match) {
    return undefined;
  }
  const record = manifest.Records[match.Key];
  if (match.Rest.length === 0) {
    return record.Id;
  }
  const [first, second] = match.Rest;
  if (match.Rest.length === 1) {
    const lower = first.toLowerCase();
    if (lower === 'id') return record.Id;
    if (lower === 'entity') return record.Entity;
    if (lower === 'appslug') return record.AppSlug;
    return undefined;
  }
  if (match.Rest.length === 2 && first.toLowerCase() === 'keyfields' && record.KeyFields) {
    const val = lookupCaseInsensitive(record.KeyFields, second);
    return val === undefined || val === null ? undefined : String(val);
  }
  return undefined;
}

/**
 * Resolves `{{world.records.<key>}}` and `{{world.records.<key>.KeyFields.<field>}}`
 * placeholders matching MemberJunction's `ResolveWorldVariables` grammar.
 * Throws when any placeholder cannot be resolved.
 */
export function ResolveFormsWorldVariables(template: string, manifest: FormsWorldManifest): string {
  return template.replace(WORLD_PLACEHOLDER_PATTERN, (_match, dottedPath: string) => {
    const segments = dottedPath.split('.');
    const head = segments[0]?.toLowerCase();
    const rest = segments.slice(1);
    if (head === 'records' && rest.length > 0) {
      const value = resolveRecordPlaceholder(manifest, rest);
      if (value !== undefined) {
        return value;
      }
    }
    throw new Error(`Unresolved world manifest variable '{{world.${dottedPath}}}'`);
  });
}

interface CliArgs {
  OutPath: string;
  UpstreamPaths: string[];
  Version: string | null;
  GitSha: string;
  HasNewCommits: boolean;
  GeneratedAt: string | null;
}

function parseCliArgs(argv: string[]): CliArgs {
  let outPath = 'world-manifest.forms.json';
  const upstreamPaths: string[] = [];
  let version: string | null = process.env.APP_VERSION ?? null;
  let explicitGitSha: string | null = null;
  let hasNewCommits = process.env.HAS_NEW_COMMITS_SINCE_PRIOR_EDGE !== 'false';
  let generatedAt: string | null = null;

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--out' && argv[i + 1]) {
      outPath = argv[++i];
    } else if (arg === '--upstream' && argv[i + 1]) {
      upstreamPaths.push(argv[++i]);
    } else if (arg === '--version' && argv[i + 1]) {
      version = argv[++i];
    } else if (arg === '--git-sha' && argv[i + 1] !== undefined) {
      explicitGitSha = argv[++i];
    } else if (arg === '--generated-at' && argv[i + 1]) {
      generatedAt = argv[++i];
    } else if (arg === '--no-new-commits') {
      hasNewCommits = false;
    } else {
      throw new Error(`Unknown or incomplete argument: ${arg}`);
    }
  }

  const gitSha = ResolveGitSha({
    ExplicitSha: explicitGitSha,
    RepoRoot: ResolveRepoRoot(),
  });

  return { OutPath: outPath, UpstreamPaths: upstreamPaths, Version: version, GitSha: gitSha, HasNewCommits: hasNewCommits, GeneratedAt: generatedAt };
}

function isCliEntry(): boolean {
  try {
    return realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url));
  } catch {
    return false;
  }
}

if (isCliEntry()) {
  const args = parseCliArgs(process.argv.slice(2));
  const upstreams = args.UpstreamPaths.map((p) => LoadUpstreamManifest(p));
  const manifest = BuildFormsWorldManifest({
    Version: args.Version ?? ReadFormsAppVersion(),
    GitSha: args.GitSha,
    HasNewCommitsSincePriorEdge: args.HasNewCommits,
    GeneratedAt: args.GeneratedAt ?? undefined,
    UpstreamManifests: upstreams,
  });
  WriteFormsWorldManifest(args.OutPath, manifest);
  process.stdout.write(
    `Wrote ${args.OutPath} (${Object.keys(manifest.Records).length} records, ${Object.keys(manifest.Identities).length} identities)\n`,
  );
}
