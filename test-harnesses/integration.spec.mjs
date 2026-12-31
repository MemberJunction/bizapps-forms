import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = join(HERE, '..');

test('integration-live.mjs declares CRUD (L1-L3), strict permission-denied RLS + positive control (R1-R3), and --skip-llm', () => {
  const src = readFileSync(join(HERE, 'integration-live.mjs'), 'utf8');
  for (const id of ['L1', 'L2', 'L3', 'R1', 'R2', 'R3']) {
    assert.match(src, new RegExp(`runCheck\\('${id}'`), `Expected check '${id}' in test-harnesses/integration-live.mjs`);
  }
  assert.match(src, /--skip-llm/, 'integration-live.mjs must support --skip-llm for deterministic CI runs');
  assert.match(src, /PERMISSION_DENIED_RE/, 'allowDenied must only treat explicit permission-denied errors as RLS denials');
  assert.match(src, /CurrentUser\s*\{\s*ID\s+Email\s*\}/, 'R3 must include a positive control proving respondent JWT is valid');
});

test('seed-more-cheese-forms.mjs fails loud when a required persona role is missing or UserRole Save() returns false', () => {
  const src = readFileSync(join(REPO_ROOT, 'scripts', 'seed-more-cheese-forms.mjs'), 'utf8');
  assert.match(src, /Required role '\$\{rn\}' not found in MJ: Roles/, 'ensureUser must throw on missing role');
  assert.match(src, /const saved = await rec\.Save\(\);\s*if \(!saved\)/, 'ensureUser must check rec.Save() return value');
});

test('integration.yml preserves 4-layer DAG, post-reconcile RLS bypass, dynamicPackages, dev-auth, exact ID non-vacuity, and PG checks', () => {
  const yml = readFileSync(join(REPO_ROOT, '.github', 'workflows', 'integration.yml'), 'utf8');
  const sqlSplit = yml.split('\n  integration-sqlserver:\n');
  assert.equal(sqlSplit.length, 2, 'Expected integration-sqlserver job in integration.yml');
  const pgSplit = sqlSplit[1].split('\n  integration-postgres:\n');
  assert.equal(pgSplit.length, 2, 'Expected integration-postgres job in integration.yml');
  const [sqlBlock, pgBlock] = pgSplit;

  const mjIdx = sqlBlock.indexOf('Apply MJ Core migrations');
  const commonIdx = sqlBlock.indexOf('Apply BizApps Common migrations');
  const tasksIdx = sqlBlock.indexOf('Apply BizApps Tasks migrations');
  const formsIdx = sqlBlock.indexOf('Apply BizApps Forms migrations');
  const bypassIdx = sqlBlock.indexOf("DATABASE_PRINCIPAL_ID(N'mj_rls_bypass') IS NULL", formsIdx);
  const seedIdx = sqlBlock.indexOf('node scripts/seed-more-cheese-forms.mjs');
  const regIdx = sqlBlock.indexOf("PackageName: '@mj-biz-apps/forms-server'");
  const runIdx = sqlBlock.indexOf('node test-harnesses/integration-live.mjs --skip-llm');
  const vacIdx = sqlBlock.indexOf("const required = ['L1', 'L2', 'L3', 'R1', 'R2', 'R3'];");
  assert.ok(
    mjIdx > 0 && commonIdx > mjIdx && tasksIdx > commonIdx && formsIdx > tasksIdx &&
    bypassIdx > formsIdx && seedIdx > bypassIdx && regIdx > seedIdx && runIdx > regIdx && vacIdx > runIdx,
    'SQL Server job must enforce DAG -> post-reconcile mj_rls_bypass -> seed -> dynamicPackages -> integration-live -> exact-ID non-vacuity',
  );
  assert.ok(sqlBlock.includes('MJ_DEV_AUTH_ENABLED=true'), 'SQL Server job must arm local dev auth for /auth/dev-login');
  assert.ok(sqlBlock.includes('process.env.SA_PASSWORD'), 'SQL Server job must source SA password from SA_PASSWORD env var');

  const pgMjIdx = pgBlock.indexOf('Apply MJ Core PG migrations');
  const pgCommonIdx = pgBlock.indexOf('Apply BizApps Common PG migrations');
  const pgTasksIdx = pgBlock.indexOf('Apply BizApps Tasks PG migrations');
  const pgFormsIdx = pgBlock.indexOf('Apply BizApps Forms PG migrations');
  const pgObjIdx = pgBlock.indexOf('node scripts/pg-objectmodel-test.mjs');
  const pgSeedIdx = pgBlock.indexOf('node scripts/seed-more-cheese-forms.mjs');
  const pgAssertIdx = pgBlock.indexOf('PG Forms seed count assertion failed');
  assert.ok(
    pgMjIdx > 0 && pgCommonIdx > pgMjIdx && pgTasksIdx > pgCommonIdx &&
    pgFormsIdx > pgTasksIdx && pgObjIdx > pgFormsIdx && pgSeedIdx > pgObjIdx && pgAssertIdx > pgSeedIdx,
    'PostgreSQL job must enforce 4-layer PG DAG -> pg-objectmodel-test -> showcase seed -> row-count assertion',
  );
});
