import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, unlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { checkTestIds } from '../check-test-ids.mjs';

function makeRepo(t) {
  const dir = mkdtempSync(join(tmpdir(), 'check-test-ids-forms-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  execFileSync('git', ['init', '-q'], { cwd: dir });
  execFileSync('git', ['config', 'user.email', 'test@example.com'], { cwd: dir });
  execFileSync('git', ['config', 'user.name', 'Test User'], { cwd: dir });
  return dir;
}

function writeJson(root, relPath, data) {
  const abs = join(root, relPath);
  mkdirSync(dirname(abs), { recursive: true });
  writeFileSync(abs, `${JSON.stringify(data, null, 2)}\n`, 'utf8');
}

function commitAll(dir, message) {
  execFileSync('git', ['add', '.'], { cwd: dir });
  execFileSync('git', ['commit', '-q', '-m', message], { cwd: dir });
}

function testRecord({ id, pk, status = 'Active', name = null, config = {}, deleteRecord = false }) {
  const rec = {
    primaryKey: { ID: pk },
    fields: {
      Name: name ?? `${id} - Sample Forms test`,
      Status: status,
      Configuration: {
        testId: id,
        ...config,
      },
    },
  };
  if (deleteRecord) {
    rec.deleteRecord = true;
  }
  return rec;
}

test('passes on valid unique IT/REG/EVAL IDs and ignores missing scan dirs', (t) => {
  const dir = makeRepo(t);
  writeJson(dir, 'metadata-optional/integration-test/tests/IT-FORMS-0001.json', [
    testRecord({ id: 'IT-FORMS-0001', pk: '11111111-1111-4111-8111-111111111111' }),
  ]);
  writeJson(dir, 'metadata-optional/regression-test/tests/REG-FORMS-0001.json', [
    testRecord({ id: 'REG-FORMS-0001', pk: '22222222-2222-4222-8222-222222222222' }),
  ]);
  writeJson(dir, 'metadata-optional/integration-test/tests/EVAL-FORMS-0001.json', [
    testRecord({ id: 'EVAL-FORMS-0001', pk: '33333333-3333-4333-8333-333333333333' }),
  ]);

  const res = checkTestIds({ rootDir: dir });
  assert.equal(res.passed, true);
  assert.equal(res.uniqueCount, 3);
  assert.equal(res.errors.length, 0);
});

test('rejects invalid test ID format and duplicate test IDs', (t) => {
  const dir = makeRepo(t);
  writeJson(dir, 'metadata-optional/integration-test/tests/bad.json', [
    testRecord({ id: 'bad-id-1', pk: '11111111-1111-4111-8111-111111111111' }),
    testRecord({ id: 'IT-FORMS-0001', pk: '22222222-2222-4222-8222-222222222222' }),
    testRecord({ id: 'IT-FORMS-0001', pk: '33333333-3333-4333-8333-333333333333' }),
  ]);

  const res = checkTestIds({ rootDir: dir });
  assert.equal(res.passed, false);
  const codes = res.errors.map((e) => e.code);
  assert.ok(codes.includes('INVALID_TEST_ID_FORMAT'));
  assert.ok(codes.includes('DUPLICATE_TEST_ID'));
});

test('enforces CK_Test_Status and retirement deprecatedReason / supersededBy rules', (t) => {
  const dir = makeRepo(t);
  writeJson(dir, 'metadata-optional/integration-test/tests/status.json', [
    testRecord({ id: 'IT-FORMS-0001', pk: '11111111-1111-4111-8111-111111111111', status: 'Deprecated' }),
    testRecord({ id: 'IT-FORMS-0002', pk: '22222222-2222-4222-8222-222222222222', status: 'Disabled' }),
    testRecord({
      id: 'IT-FORMS-0003',
      pk: '33333333-3333-4333-8333-333333333333',
      status: 'Disabled',
      config: { deprecatedReason: 'Replaced by new round-trip flow', supersededBy: 'IT-FORMS-0004' },
    }),
    testRecord({
      id: 'IT-FORMS-0004',
      pk: '44444444-4444-4444-8444-444444444444',
      status: 'Disabled',
      config: { deprecatedReason: 'Bad target', supersededBy: 'not-a-valid-id' },
    }),
  ]);

  const res = checkTestIds({ rootDir: dir });
  assert.equal(res.passed, false);
  assert.ok(res.errors.some((e) => e.code === 'INVALID_STATUS' && e.testId === 'IT-FORMS-0001'));
  assert.ok(res.errors.some((e) => e.code === 'DEPRECATED_MISSING_REASON' && e.testId === 'IT-FORMS-0002'));
  assert.ok(!res.errors.some((e) => e.testId === 'IT-FORMS-0003'));
  assert.ok(res.errors.some((e) => e.code === 'INVALID_SUPERSEDED_BY' && e.testId === 'IT-FORMS-0004'));
});

test('rejects mj-sync deleteRecord directive even without --base', (t) => {
  const dir = makeRepo(t);
  writeJson(dir, 'metadata-optional/integration-test/tests/del.json', [
    testRecord({
      id: 'IT-FORMS-0001',
      pk: '11111111-1111-4111-8111-111111111111',
      deleteRecord: true,
    }),
  ]);

  const res = checkTestIds({ rootDir: dir });
  assert.equal(res.passed, false);
  assert.ok(res.errors.some((e) => e.code === 'TEST_ID_DELETED'));
});

test('detects deleted, renamed, and reused (TEST_ID_REUSED) IDs against --base including non-ASCII filenames', (t) => {
  const dir = makeRepo(t);
  const nonAsciiFile = 'metadata-optional/integration-test/tests/IT-FORMS-0001-café.json';
  writeJson(dir, nonAsciiFile, [
    testRecord({ id: 'IT-FORMS-0001', pk: '11111111-1111-4111-8111-111111111111' }),
  ]);
  writeJson(dir, 'metadata-optional/integration-test/tests/IT-FORMS-0002.json', [
    testRecord({ id: 'IT-FORMS-0002', pk: '22222222-2222-4222-8222-222222222222' }),
  ]);
  writeJson(dir, 'metadata-optional/integration-test/tests/IT-FORMS-0003.json', [
    testRecord({ id: 'IT-FORMS-0003', pk: '33333333-3333-4333-8333-333333333333' }),
  ]);
  commitAll(dir, 'base commit');

  unlinkSync(join(dir, nonAsciiFile));
  writeJson(dir, 'metadata-optional/integration-test/tests/IT-FORMS-0002.json', [
    testRecord({ id: 'IT-FORMS-0099', pk: '22222222-2222-4222-8222-222222222222' }),
  ]);
  writeJson(dir, 'metadata-optional/integration-test/tests/IT-FORMS-0003.json', [
    testRecord({ id: 'IT-FORMS-0003', pk: '99999999-9999-4999-8999-999999999999' }),
  ]);

  const res = checkTestIds({ rootDir: dir, baseRef: 'HEAD' });
  assert.equal(res.passed, false);
  assert.ok(res.errors.some((e) => e.code === 'TEST_ID_DELETED' && e.testId === 'IT-FORMS-0001'));
  assert.ok(res.errors.some((e) => e.code === 'TEST_ID_RENAMED' && e.testId === 'IT-FORMS-0002'));
  assert.ok(res.errors.some((e) => e.code === 'TEST_ID_REUSED' && e.testId === 'IT-FORMS-0003'));
});

test('fails closed on unresolvable --base ref', (t) => {
  const dir = makeRepo(t);
  writeJson(dir, 'metadata-optional/integration-test/tests/IT-FORMS-0001.json', [
    testRecord({ id: 'IT-FORMS-0001', pk: '11111111-1111-4111-8111-111111111111' }),
  ]);

  const res = checkTestIds({ rootDir: dir, baseRef: 'refs/heads/does-not-exist' });
  assert.equal(res.passed, false);
  assert.ok(res.errors.some((e) => e.code === 'UNRESOLVABLE_BASE_REF'));
});

test('rejects duplicate primaryKey.ID across distinct test IDs (case-insensitive)', (t) => {
  const dir = makeRepo(t);
  writeJson(dir, 'metadata-optional/integration-test/tests/IT-FORMS-0001.json', [
    testRecord({ id: 'IT-FORMS-0001', pk: 'aaaaaaaa-1111-4111-8111-111111111111' }),
  ]);
  writeJson(dir, 'metadata-optional/integration-test/tests/IT-FORMS-0002.json', [
    testRecord({ id: 'IT-FORMS-0002', pk: 'AAAAAAAA-1111-4111-8111-111111111111' }),
  ]);

  const res = checkTestIds({ rootDir: dir });
  assert.equal(res.passed, false);
  const dup = res.errors.find((e) => e.code === 'DUPLICATE_PRIMARY_KEY');
  assert.ok(dup, 'expected DUPLICATE_PRIMARY_KEY error');
  assert.match(dup.message, /IT-FORMS-0001/);
  assert.match(dup.message, /IT-FORMS-0002/);
});

test('rejects a base primaryKey.ID reused by a different test ID', (t) => {
  const dir = makeRepo(t);
  writeJson(dir, 'metadata-optional/integration-test/tests/IT-FORMS-0001.json', [
    testRecord({ id: 'IT-FORMS-0001', pk: 'AAAAAAAA-AAAA-4AAA-8AAA-AAAAAAAAAAAA' }),
  ]);
  commitAll(dir, 'base commit');

  writeJson(dir, 'metadata-optional/integration-test/tests/IT-FORMS-0001.json', [
    testRecord({ id: 'IT-FORMS-0001', pk: 'BBBBBBBB-BBBB-4BBB-8BBB-BBBBBBBBBBBB' }),
  ]);
  writeJson(dir, 'metadata-optional/integration-test/tests/IT-FORMS-0099.json', [
    testRecord({ id: 'IT-FORMS-0099', pk: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa' }),
  ]);

  const resMoved = checkTestIds({ rootDir: dir, baseRef: 'HEAD' });
  assert.equal(resMoved.passed, false);
  assert.ok(resMoved.errors.some((e) => e.code === 'TEST_ID_REUSED' && e.testId === 'IT-FORMS-0001'));
  assert.ok(resMoved.errors.some((e) => e.code === 'TEST_ID_REUSED' && e.testId === 'IT-FORMS-0099'));

  writeJson(dir, 'metadata-optional/integration-test/tests/IT-FORMS-0001.json', [
    testRecord({ id: 'IT-FORMS-0001', pk: 'AAAAAAAA-AAAA-4AAA-8AAA-AAAAAAAAAAAA' }),
  ]);

  const resShared = checkTestIds({ rootDir: dir, baseRef: 'HEAD' });
  assert.equal(resShared.passed, false);
  assert.ok(resShared.errors.some((e) => e.code === 'DUPLICATE_PRIMARY_KEY' && e.testId === 'IT-FORMS-0099'));
  assert.ok(resShared.errors.some((e) => e.code === 'TEST_ID_REUSED' && e.testId === 'IT-FORMS-0099'));
});

test('skips test-suites directories in both working tree and --base comparisons', (t) => {
  const dir = makeRepo(t);
  writeJson(dir, 'metadata-optional/regression-test/tests/REG-FORMS-0001.json', [
    testRecord({ id: 'REG-FORMS-0001', pk: '11111111-1111-4111-8111-111111111111' }),
  ]);
  writeJson(dir, 'metadata-optional/regression-test/test-suites/.regression-suite.json', [
    {
      primaryKey: { ID: '22222222-2222-4222-8222-222222222222' },
      fields: { Name: 'Forms Regression', Status: 'Active' },
    },
  ]);
  commitAll(dir, 'base with suite');

  const res = checkTestIds({ rootDir: dir, baseRef: 'HEAD' });
  assert.equal(res.passed, true);
  assert.equal(res.uniqueCount, 1);
  assert.equal(res.baseCount, 1);
  assert.deepEqual(res.scannedFiles, ['metadata-optional/regression-test/tests/REG-FORMS-0001.json']);
});
