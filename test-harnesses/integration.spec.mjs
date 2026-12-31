import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = join(HERE, '..');

test('integration-live.mjs declares CRUD (L1-L3) and multi-persona RLS (R1-R3) checks with --skip-llm', () => {
  const src = readFileSync(join(HERE, 'integration-live.mjs'), 'utf8');
  for (const id of ['L1', 'L2', 'L3', 'R1', 'R2', 'R3']) {
    assert.match(src, new RegExp(`runCheck\\('${id}'`), `Expected check '${id}' in test-harnesses/integration-live.mjs`);
  }
  assert.match(src, /--skip-llm/, 'integration-live.mjs must support --skip-llm for deterministic CI runs');
});

test('integration.yml preserves 4-layer DAG, dynamicPackages, dev-auth, non-vacuity, and PG object-model checks', () => {
  const yml = readFileSync(join(REPO_ROOT, '.github', 'workflows', 'integration.yml'), 'utf8');
  const sqlBlock = yml.split('\n  integration-sqlserver:\n')[1].split('\n  integration-postgres:\n')[0];
  const pgBlock = yml.split('\n  integration-postgres:\n')[1];

  const mjIdx = sqlBlock.indexOf('Apply MJ Core migrations');
  const commonIdx = sqlBlock.indexOf('Apply BizApps Common migrations');
  const tasksIdx = sqlBlock.indexOf('Apply BizApps Tasks migrations');
  const formsIdx = sqlBlock.indexOf('Apply BizApps Forms migrations');
  const seedIdx = sqlBlock.indexOf('node scripts/seed-more-cheese-forms.mjs');
  const regIdx = sqlBlock.indexOf("PackageName: '@mj-biz-apps/forms-server'");
  const runIdx = sqlBlock.indexOf('node test-harnesses/integration-live.mjs --skip-llm');
  const vacIdx = sqlBlock.indexOf('summary.passed >= 6 && summary.failed === 0');
  assert.ok(
    mjIdx > 0 && commonIdx > mjIdx && tasksIdx > commonIdx && formsIdx > tasksIdx &&
    seedIdx > formsIdx && regIdx > seedIdx && runIdx > regIdx && vacIdx > runIdx,
    'SQL Server job must enforce strict DAG order -> seed -> dynamicPackages -> integration-live -> non-vacuity',
  );
  assert.ok(sqlBlock.includes('MJ_DEV_AUTH_ENABLED=true'), 'SQL Server job must arm local dev auth for /auth/dev-login');

  const pgMjIdx = pgBlock.indexOf('Apply MJ Core PG migrations');
  const pgCommonIdx = pgBlock.indexOf('Apply BizApps Common PG migrations');
  const pgTasksIdx = pgBlock.indexOf('Apply BizApps Tasks PG migrations');
  const pgFormsIdx = pgBlock.indexOf('Apply BizApps Forms PG migrations');
  const pgObjIdx = pgBlock.indexOf('node scripts/pg-objectmodel-test.mjs');
  const pgSeedIdx = pgBlock.indexOf('node scripts/seed-more-cheese-forms.mjs');
  assert.ok(
    pgMjIdx > 0 && pgCommonIdx > pgMjIdx && pgTasksIdx > pgCommonIdx &&
    pgFormsIdx > pgTasksIdx && pgObjIdx > pgFormsIdx && pgSeedIdx > pgObjIdx,
    'PostgreSQL job must enforce strict 4-layer PG DAG -> pg-objectmodel-test -> showcase seed',
  );
});
