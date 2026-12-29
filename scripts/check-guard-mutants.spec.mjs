/**
 * The guard-mutation harness's own tests: the four verdicts, restore-on-every-path, and that every
 * manifest anchor still matches the source exactly once — which catches a drifted anchor at PR
 * time without paying for a suite run.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, readdirSync, statSync, realpathSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import {
  runMutant,
  parseSuiteSummary,
  killFilesFor,
  MUTANTS,
  selectMutants,
  mutantInputs,
  isGlobalInput,
  shardSlice,
  baselinesFor,
  shardCountFor,
  planOf,
  parseShard,
  parseArgs,
  pickByName,
  vitestCommand,
  UsageError,
  MUTANTS_PER_SHARD,
  MAX_SHARDS,
} from './check-guard-mutants.mjs';

const REPO_ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

function tree(source) {
  const root = mkdtempSync(join(tmpdir(), 'guard-mutants-'));
  mkdirSync(join(root, 'pkg', 'src'), { recursive: true });
  writeFileSync(join(root, 'pkg', 'src', 'a.ts'), source);
  return root;
}
const entry = { name: 'x', behaviour: 'y', file: 'pkg/src/a.ts', find: 'if (guard)', replace: 'if (true)', suite: 'pkg', killedBy: ['src/a.spec.ts'] };

test('a suite that fails under the mutation is KILLED, and the source is restored', () => {
  const root = tree('if (guard) { a(); }');
  const r = runMutant(entry, { repoRoot: root, run: () => ({ crashed: false, failed: 1, passed: 9 }) });
  assert.equal(r.verdict, 'KILLED');
  assert.equal(readFileSync(join(root, 'pkg/src/a.ts'), 'utf-8'), 'if (guard) { a(); }');
});

test('the suite runner is handed the mutated source, not the original', () => {
  const root = tree('if (guard) { a(); }');
  let seen = null;
  runMutant(entry, { repoRoot: root, run: () => { seen = readFileSync(join(root, 'pkg/src/a.ts'), 'utf-8'); return { crashed: false, failed: 1, passed: 1 }; } });
  assert.equal(seen, 'if (true) { a(); }');
});

test('a suite that stays green is SURVIVED', () => {
  const r = runMutant(entry, { repoRoot: tree('if (guard) { a(); }'), run: () => ({ crashed: false, failed: 0, passed: 9 }) });
  assert.equal(r.verdict, 'SURVIVED');
});

test('a find that does not match exactly once is NOT APPLIED — never silently skipped', () => {
  const never = () => { throw new Error('the suite must not run when nothing was applied'); };
  assert.equal(runMutant(entry, { repoRoot: tree('nothing here'), run: never }).verdict, 'NOT APPLIED');
  assert.equal(runMutant(entry, { repoRoot: tree('if (guard) if (guard)'), run: never }).verdict, 'NOT APPLIED');
});

test('a run with no summary is CRASHED, not KILLED', () => {
  const r = runMutant(entry, { repoRoot: tree('if (guard) { a(); }'), run: () => ({ crashed: true, detail: 'no summary' }) });
  assert.equal(r.verdict, 'CRASHED');
});

test('the source is restored even when the suite runner throws', () => {
  const root = tree('if (guard) { a(); }');
  assert.throws(() => runMutant(entry, { repoRoot: root, run: () => { throw new Error('boom'); } }));
  assert.equal(readFileSync(join(root, 'pkg/src/a.ts'), 'utf-8'), 'if (guard) { a(); }');
});

test('a mutant runs ONLY the spec files it names — never the whole package suite', () => {
  // The defect this pins: the gate used to hand `run` a directory and nothing else, so every
  // mutant paid for collecting all 78 of packages/Server's spec files to observe an edit to one
  // source file. That is 37.5s per mutant on a CI runner, 15 mutants deep, and it is why
  // `build-and-test` ran for fifteen minutes.
  const root = tree('if (guard) { a(); }');
  let seenFiles = 'never called';
  runMutant(entry, {
    repoRoot: root,
    run: (_cwd, files) => { seenFiles = files; return { crashed: false, failed: 1, passed: 1 }; },
  });
  assert.deepEqual(seenFiles, ['src/a.spec.ts']);
});

test('an entry with no killedBy is refused by name — never run against the whole suite', () => {
  // The failure mode this change introduces: someone adds a mutant and forgets the field. Falling
  // back to the full suite would be the slow-and-silent answer, and spreading an undefined into
  // the argv would be a TypeError naming neither the entry nor the field.
  const never = () => { throw new Error('the suite must not run for an entry with no killedBy'); };
  const { killedBy, ...bare } = entry;
  assert.throws(
    () => runMutant(bare, { repoRoot: tree('if (guard) { a(); }'), run: never }),
    /x: killedBy must name at least one spec file/,
  );
});

test('every manifest entry names the spec file(s) that prove its guard, and each one exists', () => {
  // A `killedBy` is not a hint — it IS the instrument. An entry without one would silently fall
  // back to the whole suite; one naming a moved spec matches no test file, which vitest reports
  // as a failed run with no summary, i.e. CRASHED. Both are caught here, at PR time, for free.
  for (const m of MUTANTS) {
    assert.ok(Array.isArray(m.killedBy) && m.killedBy.length > 0, `${m.name}: needs killedBy`);
    for (const spec of m.killedBy) {
      assert.match(spec, /\.spec\.ts$/, `${m.name}: killedBy must name spec files — got ${spec}`);
      assert.ok(existsSync(join(REPO_ROOT, m.suite, spec)), `${m.name}: no such spec ${spec}`);
    }
  }
});

test('a suite baseline runs exactly the spec files that suite\'s mutants will be judged by', () => {
  // The baseline exists so a suite that is red for an unrelated reason cannot report every mutant
  // as KILLED. Tests no mutant ever runs cannot do that, so the baseline is the union of what the
  // mutants use — the instrument, proven green, and nothing else.
  const mutants = [
    { suite: 'pkg', killedBy: ['src/b.spec.ts', 'src/a.spec.ts'] },
    { suite: 'pkg', killedBy: ['src/a.spec.ts'] },
    { suite: 'other', killedBy: ['src/z.spec.ts'] },
  ];
  assert.deepEqual(killFilesFor(mutants, 'pkg'), ['src/a.spec.ts', 'src/b.spec.ts']);
  assert.deepEqual(killFilesFor(mutants, 'other'), ['src/z.spec.ts']);
});

test('every manifest entry names a file that exists and a find that matches exactly once', () => {
  for (const m of MUTANTS) {
    const src = readFileSync(join(REPO_ROOT, m.file), 'utf-8');
    assert.equal(src.split(m.find).length - 1, 1, `${m.name}: find must match exactly once`);
    assert.notEqual(m.find, m.replace, `${m.name}: replace must differ from find`);
  }
});

test('reads a vitest summary that GitHub Actions has coloured — ANSI escapes between the words', () => {
  // CI enables colour; a local spawnSync has no TTY and never does. The first CI run of this gate
  // reported BASELINE FAILED on a green suite because the plain-text regex could not see through
  // `\x1b[2m Tests \x1b[22m\x1b[1m\x1b[32m73 passed\x1b[39m`. Loud and wrong beats silent and wrong,
  // but a gate that cannot run in CI protects nothing.
  const coloured = '\x1b[2m Tests \x1b[22m\x1b[1m\x1b[32m73 passed\x1b[39m\x1b[22m\x1b[90m (73)\x1b[39m\n';
  assert.deepEqual(parseSuiteSummary(coloured), { crashed: false, failed: 0, passed: 73 });
  const colouredFail = '\x1b[2m Tests \x1b[22m\x1b[1m\x1b[31m2 failed\x1b[39m\x1b[22m\x1b[2m | \x1b[22m\x1b[1m\x1b[32m71 passed\x1b[39m\x1b[22m\x1b[90m (73)\x1b[39m\n';
  assert.deepEqual(parseSuiteSummary(colouredFail), { crashed: false, failed: 2, passed: 71 });
});

test('reads a plain vitest summary, and calls anything without one a crash', () => {
  assert.deepEqual(parseSuiteSummary('      Tests  13 passed (13)\n'), { crashed: false, failed: 0, passed: 13 });
  assert.deepEqual(parseSuiteSummary('      Tests  1 failed | 12 passed (13)\n'), { crashed: false, failed: 1, passed: 12 });
  assert.equal(parseSuiteSummary('Error: Cannot find module').crashed, true);
});

// ── Selection: a pull request runs only the mutants its diff can reach ───────────────────────────
//
// The defect this half pins is the silent one: a selection that answers "nothing to run" for a diff
// that DID reach a guard turns the gate into a green check over a guard nobody measured. So every
// case below that selects is paired with one that must not, and every doubt must select.

function memRepo(files) {
  return {
    read: (path) => (path in files ? files[path] : null),
    isFile: (path) => path in files,
  };
}
const WORKSPACE = new Map([['@mj-biz-apps/forms-entities', 'packages/Entities']]);
const mutant = (over = {}) => ({
  name: 'm',
  behaviour: 'b',
  file: 'packages/P/src/guarded.ts',
  find: 'f',
  replace: 'r',
  suite: 'packages/P',
  killedBy: ['src/__tests__/guarded.spec.ts'],
  ...over,
});
const TREE = {
  'packages/P/src/guarded.ts': '',
  'packages/P/src/other.ts': '',
  'packages/P/src/deeper.ts': '',
  'packages/P/src/view.html': '',
  'packages/P/src/__tests__/guarded.spec.ts': [
    "import { guarded } from '../guarded.js';",
    "import { other } from '../other.js';",
    "import { world } from './harness.js';",
    "import { Thing } from '@mj-biz-apps/forms-entities';",
    "const html = readFileSync(join(__dirname, '../view.html'), 'utf8');",
  ].join('\n'),
  'packages/P/src/__tests__/harness.ts': "import { fake } from '../testing/fake-store.js';",
  'packages/P/src/testing/fake-store.ts': "export const fake = 1;",
  'packages/P/src/other.ts': "import { deeper } from './deeper.js';",
};
function pick(changed, { mutants = [mutant()], tree = TREE, ...rest } = {}) {
  const repo = memRepo(tree);
  return selectMutants({
    baseSha: 'a'.repeat(40),
    headSha: 'b'.repeat(40),
    changedOrNull: changed,
    mutants,
    inputsOf: (m) => mutantInputs(m, repo, WORKSPACE),
    ...rest,
  });
}
const names = (selection) => selection.selected.map((m) => m.name);

test('a diff touching the file a mutant edits selects it; an unrelated diff selects nothing', () => {
  assert.deepEqual(names(pick(['packages/P/src/guarded.ts'])), ['m']);
  assert.deepEqual(names(pick(['packages/P/src/unrelated.ts', 'README.md', 'CLAUDE.md'])), []);
  assert.equal(pick(['README.md']).mode, 'affected');
});

test('a diff touching one of the spec files that must kill it selects it', () => {
  assert.deepEqual(names(pick(['packages/P/src/__tests__/guarded.spec.ts'])), ['m']);
});

test('a diff touching a test helper the spec reaches, however deep, selects it', () => {
  // #410 changed a widget test harness; harnesses are how a spec stops being able to kill.
  assert.deepEqual(names(pick(['packages/P/src/__tests__/harness.ts'])), ['m']);
  assert.deepEqual(names(pick(['packages/P/src/testing/fake-store.ts'])), ['m']);
});

test('product code the spec imports selects it; what THAT imports does not', () => {
  assert.deepEqual(names(pick(['packages/P/src/other.ts'])), ['m']);
  // One level into product code, on purpose: following it all the way reaches most of a package
  // (168 files for one mutant) and selects nearly everything. The push and nightly runs cover it.
  assert.deepEqual(names(pick(['packages/P/src/deeper.ts'])), []);
});

test('a file a source-text spec reads by name selects it', () => {
  assert.deepEqual(names(pick(['packages/P/src/view.html'])), ['m']);
});

test('a file a spec reads from its package root, its src/ or the repo root selects it too', () => {
  // `join(__dirname, …)` is not the only form: specs read `path.join(REPO_ROOT, 'migrations/…')`,
  // vitest runs with the package as cwd, and doc references name files from the package's src/.
  const spec = [
    "const sql = readFileSync(path.join(REPO_ROOT, 'migrations/V1__x.sql'), 'utf8');",
    "const cfg = readFileSync('fixtures/cfg.json', 'utf8');",
    "// see `testing/fake-store.ts` for the shape",
  ].join('\n');
  const tree = {
    ...TREE,
    'packages/P/src/__tests__/guarded.spec.ts': spec,
    'migrations/V1__x.sql': '',
    'packages/P/fixtures/cfg.json': '',
  };
  assert.deepEqual(names(pick(['migrations/V1__x.sql'], { tree })), ['m']);
  assert.deepEqual(names(pick(['packages/P/fixtures/cfg.json'], { tree })), ['m']);
  assert.deepEqual(names(pick(['packages/P/src/testing/fake-store.ts'], { tree })), ['m']);
  assert.deepEqual(mutantInputs(mutant(), memRepo(tree), WORKSPACE).unresolved, []);
});

test('a doc reference to a sibling package file resolves; a wrong match only ever selects more', () => {
  const tree = {
    ...TREE,
    'packages/P/src/__tests__/guarded.spec.ts': "// the other half of `contracts/precedence.ts`",
    'packages/Entities/src/contracts/precedence.ts': '',
  };
  assert.deepEqual(names(pick(['packages/Entities/src/contracts/precedence.ts'], { tree })), ['m']);
  assert.deepEqual(mutantInputs(mutant(), memRepo(tree), WORKSPACE).unresolved, []);
});

test('a quoted path a spec reads that resolves nowhere selects the mutant on every diff', () => {
  // Silently dropping it would let a change to that file go unmeasured on the PR that made it.
  const tree = { ...TREE, 'packages/P/src/__tests__/guarded.spec.ts': "readFileSync(path.join(REPO_ROOT, 'metadata/gone/.x.json'))" };
  assert.deepEqual(names(pick(['README.md'], { tree })), ['m']);
  assert.deepEqual(mutantInputs(mutant(), memRepo(tree), WORKSPACE).unresolved, ['packages/P/src/__tests__/guarded.spec.ts → metadata/gone/.x.json']);
});

test('a backtick doc reference to a file that no longer exists, or a bare name, is not a reason to run all', () => {
  // "Moved from `widget/core/validation.spec.ts`" is history, not a read; 'config.json' is not a path.
  const tree = {
    ...TREE,
    'packages/P/src/__tests__/guarded.spec.ts': "// moved from `widget/core/validation.spec.ts`\nconst name = 'config.json';",
  };
  assert.deepEqual(names(pick(['README.md'], { tree })), []);
  assert.deepEqual(mutantInputs(mutant(), memRepo(tree), WORKSPACE).unresolved, []);
});

test('a sibling package the spec imports by name selects it on any change to that package source', () => {
  assert.deepEqual(names(pick(['packages/Entities/src/generated/entity_subclasses.ts'])), ['m']);
  assert.deepEqual(names(pick(['packages/Entities/README.md'])), []);
});

test('a global input runs every mutant, wherever it sits', () => {
  const all = [mutant({ name: 'a' }), mutant({ name: 'b', file: 'packages/Q/src/x.ts', suite: 'packages/Q', killedBy: ['src/x.spec.ts'] })];
  const tree = { ...TREE, 'packages/Q/src/x.ts': '', 'packages/Q/src/x.spec.ts': '' };
  for (const path of [
    'scripts/check-guard-mutants.mjs',
    'scripts/check-guard-mutants.spec.mjs',
    '.github/workflows/guard-mutants.yml',
    '.github/actions/ci-install/action.yml',
    'package.json',
    'packages/Angular/package.json',
    'apps/MJAPI/package.json',
    'pnpm-lock.yaml',
    'pnpm-workspace.yaml',
    '.npmrc',
    'turbo.json',
    'tsconfig.server.json',
    'packages/Server/tsconfig.typecheck.json',
    'packages/Server/vitest.config.ts',
    'packages/Angular/vitest.workspace.mts',
    'packages/Server/src/test-setup.ts',
  ]) {
    const selection = pick(['README.md', path], { mutants: all, tree });
    assert.equal(selection.mode, 'all', `${path} must run every mutant`);
    assert.deepEqual(names(selection), ['a', 'b'], path);
    assert.match(selection.reason, new RegExp(path.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
  }
  for (const path of ['packages/Server/src/setup-wizard.service.ts', 'docs/package.md', 'packages/Server/src/a.spec.ts']) {
    assert.equal(isGlobalInput(path), false, `${path} is not a global input`);
  }
});

test('a diff that cannot be read, or has no base, runs every mutant — never none', () => {
  assert.equal(pick(null).mode, 'all');
  assert.match(pick(null).reason, /could not be read/);
  assert.equal(pick(['README.md'], { baseSha: '' }).mode, 'all');
  assert.equal(pick(['README.md'], { baseSha: undefined }).mode, 'all');
  assert.equal(pick(['README.md'], { baseSha: '0'.repeat(40) }).mode, 'all');
  assert.equal(pick(['README.md'], { headSha: '' }).mode, 'all');
  assert.equal(pick(['README.md'], { all: true }).mode, 'all');
});

test('a mutant whose spec imports something the scanner cannot resolve is selected on every diff', () => {
  const tree = { ...TREE, 'packages/P/src/__tests__/guarded.spec.ts': "import { gone } from '../moved-away.js';" };
  const selection = pick(['README.md'], { tree });
  assert.deepEqual(names(selection), ['m']);
  assert.deepEqual(mutantInputs(mutant(), memRepo(tree), WORKSPACE).unresolved, ['packages/P/src/__tests__/guarded.spec.ts → ../moved-away.js']);
});

test('every manifest entry is fully resolvable, so the real selection is never "unsure"', () => {
  // An unresolved import selects its mutant on every pull request — safe, but it would quietly
  // undo the selection one entry at a time. Fail here instead, where the cause is named.
  const repo = {
    read: (p) => (existsSync(join(REPO_ROOT, p)) ? readFileSync(join(REPO_ROOT, p), 'utf-8') : null),
    isFile: (p) => existsSync(join(REPO_ROOT, p)) && statSync(join(REPO_ROOT, p)).isFile(),
  };
  const workspace = new Map(
    readdirSync(join(REPO_ROOT, 'packages')).map((d) => [JSON.parse(readFileSync(join(REPO_ROOT, 'packages', d, 'package.json'), 'utf-8')).name, `packages/${d}`]),
  );
  for (const m of MUTANTS) {
    assert.deepEqual(mutantInputs(m, repo, workspace).unresolved, [], `${m.name}: unresolved inputs`);
  }
});

test('mutant names are unique — --only and the plan hand mutants between jobs by name', () => {
  assert.equal(new Set(MUTANTS.map((m) => m.name)).size, MUTANTS.length);
});

// ── Shards ───────────────────────────────────────────────────────────────────────────────────────

test('shards partition the selection: every mutant in exactly one, in a stable order', () => {
  for (const count of [1, 2, 3, 5, 6, 7]) {
    const shards = Array.from({ length: count }, (_, i) => shardSlice(MUTANTS, { index: i + 1, count }));
    const seen = shards.flat().map((m) => m.name);
    assert.equal(seen.length, MUTANTS.length, `${count} shards: every mutant once`);
    assert.equal(new Set(seen).size, MUTANTS.length, `${count} shards: no mutant twice`);
    const sizes = shards.map((s) => s.length);
    assert.ok(Math.max(...sizes) - Math.min(...sizes) <= 1, `${count} shards are balanced: ${sizes}`);
    const again = Array.from({ length: count }, (_, i) => shardSlice(MUTANTS, { index: i + 1, count })).flat().map((m) => m.name);
    assert.deepEqual(again, seen, `${count} shards slice the same way twice`);
  }
});

test('a shard holds whole runs of one suite in manifest order', () => {
  const ms = [
    { name: 'b1', suite: 'b', killedBy: ['x'] },
    { name: 'a1', suite: 'a', killedBy: ['x'] },
    { name: 'b2', suite: 'b', killedBy: ['x'] },
    { name: 'a2', suite: 'a', killedBy: ['x'] },
  ];
  assert.deepEqual(shardSlice(ms, { index: 1, count: 2 }).map((m) => m.name), ['a1', 'a2']);
  assert.deepEqual(shardSlice(ms, { index: 2, count: 2 }).map((m) => m.name), ['b1', 'b2']);
  // More shards than mutants: the extra shards are empty, never an error, never a duplicate.
  assert.deepEqual(shardSlice(ms.slice(0, 1), { index: 2, count: 3 }), []);
});

test('a shard baselines only the suites and spec files its own mutants use', () => {
  const shard = shardSlice(MUTANTS, { index: 1, count: 6 });
  const baselines = baselinesFor(shard);
  assert.deepEqual(baselines.map((b) => b.suite).sort(), [...new Set(shard.map((m) => m.suite))].sort());
  for (const { suite, files } of baselines) {
    assert.deepEqual(files, killFilesFor(shard, suite));
  }
  const all = new Set(baselinesFor(MUTANTS).flatMap((b) => b.files.map((f) => `${b.suite}/${f}`)));
  const mine = baselines.flatMap((b) => b.files.map((f) => `${b.suite}/${f}`));
  assert.ok(mine.length < all.size, 'one shard of six must not baseline every spec file');
});

test('the shard count is ceil(selected / 35), capped, and zero for nothing', () => {
  assert.equal(MUTANTS_PER_SHARD, 35);
  assert.equal(MAX_SHARDS, 6);
  assert.deepEqual([0, 1, 35, 36, 70, 71, 215, 5000].map(shardCountFor), [0, 1, 1, 2, 2, 3, 6, 6]);
  const plan = planOf({ mode: 'affected', reason: 'r', selected: MUTANTS.slice(0, 40) }, MUTANTS.length);
  assert.equal(plan.shardCount, 2);
  assert.deepEqual(plan.shards, [1, 2]);
  assert.deepEqual(plan.selected, MUTANTS.slice(0, 40).map((m) => m.name));
  assert.deepEqual(planOf({ mode: 'affected', reason: 'r', selected: [] }, 1).shards, []);
});

test('--shard accepts i/n with 1 <= i <= n and refuses everything else', () => {
  assert.deepEqual(parseShard('1/1'), { index: 1, count: 1 });
  assert.deepEqual(parseShard('2/6'), { index: 2, count: 6 });
  for (const bad of ['0/6', '7/6', '1/0', 'a/b', '1.5/2', '-1/2', '', '1/', '/2', '1-2', ' 1/2', '01/2', undefined]) {
    assert.throws(() => parseShard(bad), UsageError, String(bad));
  }
});

test('the command line refuses ambiguous or incomplete selections', () => {
  assert.deepEqual(parseArgs(['--shard', '2/3', '--only', '["a"]']).shard, { index: 2, count: 3 });
  assert.equal(parseArgs(['--base', '', '--head', 'x']).base, '');
  for (const bad of [
    ['--shard'],
    ['--shard', '--all'],
    ['--only', 'not json'],
    ['--only', '{"a":1}'],
    ['--all', '--base', 'a', '--head', 'b'],
    ['--all', '--only', '[]'],
    ['--base', 'a', '--only', '[]'],
    ['--plan', '--shard', '1/2'],
    ['--plan', '--only', '[]'],
    ['--bogus'],
  ]) {
    assert.throws(() => parseArgs(bad), UsageError, bad.join(' '));
  }
});

test('--only picks by name in manifest order and refuses a name the manifest lacks', () => {
  const ms = [{ name: 'a' }, { name: 'b' }, { name: 'c' }];
  assert.deepEqual(pickByName(ms, ['c', 'a']).map((m) => m.name), ['a', 'c']);
  assert.throws(() => pickByName(ms, ['a', 'zz']), /zz/);
});

// ── Starting vitest ──────────────────────────────────────────────────────────────────────────────

test('vitest is started with node from the suite\'s own install, and falls back to npx', () => {
  // realpath: macOS's tmpdir is a symlink, and module resolution returns the real path.
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'guard-mutants-vitest-')));
  writeFileSync(join(root, 'package.json'), '{"name":"suite"}');
  assert.deepEqual(vitestCommand(root), { command: 'npx', args: ['vitest'] });
  mkdirSync(join(root, 'node_modules', 'vitest'), { recursive: true });
  writeFileSync(join(root, 'node_modules', 'vitest', 'package.json'), '{"name":"vitest","bin":{"vitest":"./vitest.mjs"}}');
  assert.deepEqual(vitestCommand(root), { command: process.execPath, args: [join(root, 'node_modules', 'vitest', 'vitest.mjs')] });
});
