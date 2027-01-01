#!/usr/bin/env node
/**
 * International Cheese Federation (ICF) — "More Cheese" MJ Forms Showcase Seeder
 *
 * Idempotently seeds a rich, executive-demo-ready MJ Forms dataset modeling the
 * fictional International Cheese Federation (ICF):
 *   - 100% public-safe ICF personas & artisan creameries (Claire Dubois presenter +
 *     multi-persona RLS accounts)
 *   - 5 ICF Forms across every lifecycle state (Published, Draft/InReview approval, Closed):
 *       1. 2026 World Cheese Awards — Entry Intake (3 pages, conditional raw-milk branching,
 *          Welcome/Ending screens, 3 active distributions, Entity Binding to People,
 *          on-submit Automations + Succeeded & Failed run logs, 10 responses with AI scores)
 *       2. 2026 Annual Artisan Dairy Census (OneQuestion mode, Forest theme, NPS/Rating/
 *          OpinionScale/LongText, 8 responses for rich Reporting & Analytics)
 *       3. World Cheese Congress Geneva — Attendee & Tasting Pass RSVP (Editorial theme,
 *          2 distributions, 6 responses)
 *       4. Raw-Milk Appellation Compliance Self-Audit (Draft with RequiresPublishApproval
 *          and InReview FormVersion)
 *       5. 2025 European Affineur Symposium — Post-Event CSAT (Closed historical benchmark,
 *          4 responses)
 *
 * Usage:
 *   pnpm run seed:showcase
 *   node scripts/seed-more-cheese-forms.mjs
 *   node scripts/seed-more-cheese-forms.mjs --presenter claire.dubois@morecheese.org
 */
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, realpathSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const repoRoot = resolve(__dirname, '..');

function resolveFromSearchPaths(specifier) {
  const bases = [
    import.meta.url,
    pathToFileURL(join(repoRoot, 'packages/Server/package.json')).href,
    pathToFileURL(join(repoRoot, 'packages/CoreEntitiesServer/package.json')).href,
    pathToFileURL(join(repoRoot, 'packages/Entities/package.json')).href,
    pathToFileURL(join(repoRoot, '../MJ/packages/MJAPI/package.json')).href,
    pathToFileURL(join(repoRoot, '../MJ/packages/MJCLI/package.json')).href,
  ];
  for (const base of bases) {
    try {
      const req = createRequire(base);
      return req.resolve(specifier);
    } catch { /* try next base */ }
  }
  throw new Error(`Could not resolve package '${specifier}' from repo or sibling MJ workspace`);
}

async function importPkg(specifier) {
  try {
    return await import(specifier);
  } catch {
    const entry = resolveFromSearchPaths(specifier);
    return await import(pathToFileURL(entry).href);
  }
}

// Load .env from repo root, workspace root, or MJ sibling if neither DB_DATABASE nor PG_DATABASE is already set
function loadEnvIfNeeded() {
  if (process.env.DB_DATABASE || process.env.PG_DATABASE) return;
  const candidates = [
    join(repoRoot, '.env'),
    join(repoRoot, '..', '.env'),
    join(repoRoot, '..', 'MJ', '.env'),
  ];
  for (const p of candidates) {
    if (!existsSync(p)) continue;
    const text = readFileSync(p, 'utf8');
    for (const line of text.split(/\r?\n/)) {
      const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/);
      if (!m || process.env[m[1]] !== undefined) continue;
      let val = m[2].trim();
      if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
        val = val.slice(1, -1);
      }
      process.env[m[1]] = val;
    }
    if (process.env.DB_DATABASE || process.env.PG_DATABASE) return;
  }
}

loadEnvIfNeeded();

const args = process.argv.slice(2);
const argVal = (flag) => {
  const idx = args.indexOf(flag);
  return idx >= 0 && idx + 1 < args.length ? args[idx + 1] : null;
};
const presenterEmail = (
  argVal('--presenter') ??
  process.env.MJ_DEV_AUTH_DEFAULT_EMAIL ??
  'claire.dubois@morecheese.org'
).trim().toLowerCase();
const coreSchema = process.env.MJ_CORE_SCHEMA || '__mj';

const q = (v) => String(v ?? '').replace(/'/g, "''");

function daysAgo(days, hourUtc = 14) {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() - days);
  d.setUTCHours(hourUtc, 15, 0, 0);
  return d;
}

function daysFromNow(days, hourUtc = 18) {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + days);
  d.setUTCHours(hourUtc, 0, 0, 0);
  return d;
}

// Deterministic UUIDs for idempotent upserts across runs
const IDS = {
  // Forms
  FORM_WCA: 'F0100001-1CF0-4000-8000-000000000001',
  FORM_CENSUS: 'F0100001-1CF0-4000-8000-000000000002',
  FORM_CONGRESS: 'F0100001-1CF0-4000-8000-000000000003',
  FORM_AUDIT: 'F0100001-1CF0-4000-8000-000000000004',
  FORM_CSAT: 'F0100001-1CF0-4000-8000-000000000005',

  // Versions
  VER_WCA: 'F0100002-1CF0-4000-8000-000000000001',
  VER_CENSUS: 'F0100002-1CF0-4000-8000-000000000002',
  VER_CONGRESS: 'F0100002-1CF0-4000-8000-000000000003',
  VER_AUDIT: 'F0100002-1CF0-4000-8000-000000000004',
  VER_CSAT: 'F0100002-1CF0-4000-8000-000000000005',

  // Pages
  PG_WCA_1: 'F0100003-1CF0-4000-8000-000000000001',
  PG_WCA_2: 'F0100003-1CF0-4000-8000-000000000002',
  PG_WCA_3: 'F0100003-1CF0-4000-8000-000000000003',
  PG_CEN_1: 'F0100003-1CF0-4000-8000-000000000004',
  PG_CEN_2: 'F0100003-1CF0-4000-8000-000000000005',
  PG_CON_1: 'F0100003-1CF0-4000-8000-000000000006',
  PG_AUD_1: 'F0100003-1CF0-4000-8000-000000000007',
  PG_CSA_1: 'F0100003-1CF0-4000-8000-000000000008',

  // Questions (WCA)
  Q_WCA_CHEESE: 'F0100004-1CF0-4000-8000-000000000001',
  Q_WCA_CREAMERY: 'F0100004-1CF0-4000-8000-000000000002',
  Q_WCA_EMAIL: 'F0100004-1CF0-4000-8000-000000000003',
  Q_WCA_STYLE: 'F0100004-1CF0-4000-8000-000000000004',
  Q_WCA_MILK: 'F0100004-1CF0-4000-8000-000000000005',
  Q_WCA_RAW: 'F0100004-1CF0-4000-8000-000000000006',
  Q_WCA_CAVE_DAYS: 'F0100004-1CF0-4000-8000-000000000007',
  Q_WCA_NOTES: 'F0100004-1CF0-4000-8000-000000000008',
  Q_WCA_COLDCHAIN: 'F0100004-1CF0-4000-8000-000000000009',
  Q_WCA_QUALITY: 'F0100004-1CF0-4000-8000-000000000010',

  // Questions (Census)
  Q_CEN_REGION: 'F0100004-1CF0-4000-8000-000000000011',
  Q_CEN_VOLUME: 'F0100004-1CF0-4000-8000-000000000012',
  Q_CEN_PASTURE: 'F0100004-1CF0-4000-8000-000000000013',
  Q_CEN_NPS: 'F0100004-1CF0-4000-8000-000000000014',
  Q_CEN_EXPORT: 'F0100004-1CF0-4000-8000-000000000015',
  Q_CEN_PRIORITIES: 'F0100004-1CF0-4000-8000-000000000016',

  // Questions (Congress RSVP)
  Q_CON_NAME: 'F0100004-1CF0-4000-8000-000000000017',
  Q_CON_TRACK: 'F0100004-1CF0-4000-8000-000000000018',
  Q_CON_CAVETOUR: 'F0100004-1CF0-4000-8000-000000000019',
  Q_CON_RATING: 'F0100004-1CF0-4000-8000-000000000020',

  // Questions (Raw-Milk Audit Draft)
  Q_AUD_FACILITY: 'F0100004-1CF0-4000-8000-000000000021',
  Q_AUD_PH_LOG: 'F0100004-1CF0-4000-8000-000000000022',
  Q_AUD_TEMP: 'F0100004-1CF0-4000-8000-000000000023',

  // Questions (Symposium CSAT)
  Q_CSA_OVERALL: 'F0100004-1CF0-4000-8000-000000000024',
  Q_CSA_NPS: 'F0100004-1CF0-4000-8000-000000000025',
  Q_CSA_FEEDBACK: 'F0100004-1CF0-4000-8000-000000000026',

  // Distributions
  DIST_WCA_LINK: 'F0100006-1CF0-4000-8000-000000000001',
  DIST_WCA_EMBED: 'F0100006-1CF0-4000-8000-000000000002',
  DIST_WCA_QR: 'F0100006-1CF0-4000-8000-000000000003',
  DIST_CENSUS_LINK: 'F0100006-1CF0-4000-8000-000000000004',
  DIST_CONGRESS_LINK: 'F0100006-1CF0-4000-8000-000000000005',
  DIST_CONGRESS_EMAIL: 'F0100006-1CF0-4000-8000-000000000006',
  DIST_CSAT_CLOSED: 'F0100006-1CF0-4000-8000-000000000007',

  // Entity Binding & Automations
  BIND_WCA_PERSON: 'F0100007-1CF0-4000-8000-000000000001',
  AUTO_WCA_BIND: 'F0100008-1CF0-4000-8000-000000000001',
  AUTO_WCA_TASK: 'F0100008-1CF0-4000-8000-000000000002',
  AUTO_WCA_SCORE: 'F0100008-1CF0-4000-8000-000000000003',
};

function makeUuid(prefix, seq) {
  return `${prefix}-1CF0-4000-8000-${String(seq).padStart(12, '0')}`;
}

const ICF_ORGS = [
  { id: '1CF00100-0000-4000-8000-000000000001', name: 'International Cheese Federation', website: 'https://morecheese.org', desc: 'Global trade and professional association of artisan cheesemakers, affineurs, and dairy scientists.' },
  { id: '1CF00100-0000-4000-8000-000000000002', name: "Val d'Isère Alpine Creamery", website: 'https://valdisere-creamery.morecheese.org', desc: 'High-altitude raw-milk Beaufort and Alpine Tomme creamery in Savoie, France.' },
  { id: '1CF00100-0000-4000-8000-000000000003', name: 'Caseificio Bellini S.r.l.', website: 'https://bellini-dairy.morecheese.org', desc: 'Fourth-generation Parmigiano-style aged hard cheese producer in Emilia-Romagna, Italy.' },
  { id: '1CF00100-0000-4000-8000-000000000004', name: 'Hokkaido Alpine Dairy Guild', website: 'https://hokkaido-guild.morecheese.org', desc: 'Artisan washed-rind and blue cheese collective in Sapporo, Japan.' },
  { id: '1CF00100-0000-4000-8000-000000000005', name: 'Nordic Pasture Co-op', website: 'https://nordic-pasture.morecheese.org', desc: 'Regenerative grass-fed cooperative creamery in Uppsala, Sweden.' },
  { id: '1CF00100-0000-4000-8000-000000000006', name: 'Fromagerie du Jura', website: 'https://jura-caves.morecheese.org', desc: 'Historic limestone aging caves and Comté affinage house in Poligny, France.' },
  { id: '1CF00100-0000-4000-8000-000000000007', name: 'Quesería La Mancha Real', website: 'https://lamancha-real.morecheese.org', desc: 'Raw sheep-milk Manchego estate creamery in Toledo, Spain.' },
  { id: '1CF00100-0000-4000-8000-000000000008', name: 'Driftless Valley Creameries', website: 'https://driftless-cheese.morecheese.org', desc: 'Cave-aged farmstead creamery guild in southwestern Wisconsin, USA.' },
];

const ICF_PEOPLE = [
  { id: '1CF00200-0000-4000-8000-000000000001', first: 'Claire', last: 'Dubois', email: presenterEmail, title: 'Managing Director', orgId: ICF_ORGS[0].id },
  { id: '1CF00200-0000-4000-8000-000000000002', first: 'Bianca', last: 'Fonseca', email: 'bianca.fonseca@morecheese.org', title: 'Master Affineur & Standards Chair', orgId: ICF_ORGS[1].id },
  { id: '1CF00200-0000-4000-8000-000000000003', first: 'Marco', last: 'Bellini', email: 'marco.bellini@morecheese.org', title: 'Head Cheesemaker', orgId: ICF_ORGS[2].id },
  { id: '1CF00200-0000-4000-8000-000000000004', first: 'Haruto', last: 'Yamamoto', email: 'haruto.yamamoto@morecheese.org', title: 'Sensory Evaluation Lead', orgId: ICF_ORGS[3].id },
  { id: '1CF00200-0000-4000-8000-000000000005', first: 'Astrid', last: 'Lindqvist', email: 'astrid.lindqvist@morecheese.org', title: 'Cold-Chain & Quality Director', orgId: ICF_ORGS[4].id },
  { id: '1CF00200-0000-4000-8000-000000000006', first: 'Henri', last: 'Moreau', email: 'henri.moreau@morecheese.org', title: 'Cave Master', orgId: ICF_ORGS[5].id },
  { id: '1CF00200-0000-4000-8000-000000000007', first: 'Sofia', last: 'Morales', email: 'sofia.morales@morecheese.org', title: 'Export & Guild Director', orgId: ICF_ORGS[6].id },
  { id: '1CF00200-0000-4000-8000-000000000008', first: 'Devon', last: 'Kowalski', email: 'devon.kowalski@morecheese.org', title: 'Regional Chapter Coordinator', orgId: ICF_ORGS[7].id },
  { id: '1CF00200-0000-4000-8000-000000000009', first: 'Liam', last: "O'Connor", email: 'liam.oconnor@morecheese.org', title: 'Dairy Microbiologist', orgId: ICF_ORGS[0].id },
  { id: '1CF00200-0000-4000-8000-000000000010', first: 'Nadia', last: 'Al-Mansoor', email: 'nadia.almansoor@morecheese.org', title: 'Sustainability Auditor', orgId: ICF_ORGS[0].id },
  { id: '1CF00200-0000-4000-8000-000000000011', first: 'Catarina', last: 'Silva', email: 'catarina.silva@morecheese.org', title: 'External Respondent', orgId: ICF_ORGS[6].id },
];

function firstNonEmpty(...values) {
  for (const value of values) {
    if (typeof value === 'string' && value.trim() !== '') {
      return value.trim();
    }
  }
  return undefined;
}

function parsePort(raw, defaultPort, label) {
  if (raw === undefined || raw === null || String(raw).trim() === '') {
    return defaultPort;
  }
  const trimmed = String(raw).trim();
  if (!/^\d+$/.test(trimmed)) {
    throw new Error(`Invalid port value '${raw}' for ${label}. Expected a positive integer (1-65535).`);
  }
  const parsed = Number.parseInt(trimmed, 10);
  if (parsed < 1 || parsed > 65535) {
    throw new Error(`Invalid port value '${raw}' for ${label}. Expected a positive integer (1-65535).`);
  }
  return parsed;
}

/**
 * Resolves the database platform from `DB_PLATFORM`.
 * - `sqlserver` / `mssql` / unset (empty or whitespace) -> `'sqlserver'`
 * - `postgresql` / `postgres` / `pg` -> `'postgresql'`
 * - Anything else throws explicitly.
 */
export function resolveDbPlatform(env = process.env) {
  const raw = env.DB_PLATFORM;
  if (raw === undefined || raw === null || String(raw).trim() === '') {
    return 'sqlserver';
  }
  const normalized = String(raw).trim().toLowerCase();
  switch (normalized) {
    case 'sqlserver':
    case 'mssql':
      return 'sqlserver';
    case 'postgresql':
    case 'postgres':
    case 'pg':
      return 'postgresql';
    default:
      throw new Error(
        `Unsupported DB_PLATFORM value '${raw}'. Expected one of: sqlserver, mssql, postgresql, postgres, pg.`,
      );
  }
}

/**
 * Resolves connection settings for the selected platform.
 * For PostgreSQL, prefers `PG_*` variables and falls back to `DB_*` (matching MJ convention).
 */
export function resolveConnectionConfig(env = process.env) {
  const platform = resolveDbPlatform(env);
  const schemaName = firstNonEmpty(env.MJ_CORE_SCHEMA) ?? '__mj';
  if (platform === 'postgresql') {
    return {
      platform,
      host: firstNonEmpty(env.PG_HOST, env.DB_HOST) ?? 'localhost',
      port: parsePort(firstNonEmpty(env.PG_PORT, env.DB_PORT), 5432, 'PG_PORT/DB_PORT'),
      database: firstNonEmpty(env.PG_DATABASE, env.DB_DATABASE) ?? '',
      user: firstNonEmpty(env.PG_USERNAME, env.DB_USERNAME) ?? 'postgres',
      password: env.PG_PASSWORD || env.DB_PASSWORD || '',
      schemaName,
    };
  }
  return {
    platform,
    host: firstNonEmpty(env.DB_HOST) ?? 'localhost',
    port: parsePort(firstNonEmpty(env.DB_PORT), 1433, 'DB_PORT'),
    database: env.DB_DATABASE,
    user: env.DB_USERNAME,
    password: env.DB_PASSWORD,
    schemaName,
  };
}

function defaultLoadMssql() {
  const sqlProviderEntry = resolveFromSearchPaths('@memberjunction/sqlserver-dataprovider');
  return createRequire(sqlProviderEntry)('mssql');
}

async function registerEntitySubclasses(loadPackage) {
  // Register entity subclasses so BaseEntity validations & custom logic run cleanly
  try {
    const formsEnt = await loadPackage('@mj-biz-apps/forms-entities');
    void formsEnt;
  } catch { /* fallback to generic BaseEntity if not built */ }
  try {
    const commonEnt = await loadPackage('@mj-biz-apps/common-entities');
    void commonEnt;
  } catch { /* optional */ }
}

async function connectPostgreSQL(config, loadPackage) {
  await registerEntitySubclasses(loadPackage);
  const { PostgreSQLDataProvider, PostgreSQLProviderConfigData } = await loadPackage(
    '@memberjunction/postgresql-dataprovider',
  );
  const { SetProvider } = await loadPackage('@memberjunction/core');
  const { UserCache } = await loadPackage('@memberjunction/generic-database-provider');

  const configData = new PostgreSQLProviderConfigData(
    {
      Host: config.host,
      Port: config.port,
      Database: config.database,
      User: config.user,
      Password: config.password,
      MaxConnections: 10,
      MinConnections: 1,
      StatementTimeoutMs: 60_000,
      MJCoreSchemaName: config.schemaName,
    },
    config.schemaName,
    1, // checkRefreshIntervalSeconds > 0 triggers initial metadata load in PostgreSQLDataProvider
  );

  const provider = new PostgreSQLDataProvider();
  const ok = await provider.Config(configData);
  if (!ok) {
    throw new Error('PostgreSQLDataProvider.Config failed');
  }
  SetProvider(provider);
  await UserCache.Instance.Refresh(provider);

  const pool = provider.DatabaseConnection;
  return {
    platform: 'postgresql',
    provider,
    pool,
    users: UserCache.Users,
    close: async () => {
      if (pool && typeof pool.end === 'function') {
        await pool.end();
      }
    },
  };
}

async function connectSQLServer(config, loadPackage, loadMssql) {
  const sql = await loadMssql();
  const pool = await new sql.ConnectionPool({
    server: config.host,
    port: config.port,
    database: config.database,
    user: config.user,
    password: config.password,
    options: { trustServerCertificate: true, encrypt: false },
    pool: { max: 10, min: 1 },
    requestTimeout: 60_000,
  }).connect();

  await registerEntitySubclasses(loadPackage);

  const { setupSQLServerClient, SQLServerProviderConfigData, UserCache } = await loadPackage(
    '@memberjunction/sqlserver-dataprovider',
  );
  const provider = await setupSQLServerClient(new SQLServerProviderConfigData(pool, config.schemaName));
  await UserCache.Instance.Refresh(provider);
  return {
    platform: 'sqlserver',
    provider,
    pool,
    users: UserCache.Users,
    close: () => pool.close(),
  };
}

export async function connect(options = {}) {
  const env = options.env ?? process.env;
  const loadPackage = options.loadPackage ?? importPkg;
  const loadMssql = options.loadMssql ?? defaultLoadMssql;
  const config = resolveConnectionConfig(env);
  if (options.schemaName) {
    config.schemaName = options.schemaName;
  }

  if (config.platform === 'postgresql') {
    return connectPostgreSQL(config, loadPackage);
  }
  return connectSQLServer(config, loadPackage, loadMssql);
}

async function upsertById(provider, rv, contextUser, entityName, id, fields) {
  const { CompositeKey } = await importPkg('@memberjunction/core');
  const existing = await rv.RunView(
    { EntityName: entityName, ExtraFilter: `ID = '${q(id)}'`, Fields: ['ID'], ResultType: 'simple' },
    contextUser,
  );
  const entity = await provider.GetEntityObject(entityName, contextUser);
  if (existing.Success && existing.Results.length > 0) {
    const key = new CompositeKey([{ FieldName: 'ID', Value: id }]);
    await entity.InnerLoad(key);
  } else {
    entity.NewRecord();
    entity.Set('ID', id);
  }
  for (const [k, v] of Object.entries(fields)) {
    entity.Set(k, v);
  }
  const ok = await entity.Save();
  if (!ok) {
    throw new Error(`Save failed for ${entityName}(${id}): ${entity.LatestResult?.CompleteMessage ?? 'unknown error'}`);
  }
  return entity;
}

/**
 * Resolves output and upstream manifest paths for `world-manifest.forms.json` emission.
 * Never treats the output file itself as an upstream manifest, and never overwrites
 * `WORLD_MANIFEST_PATH` / `MJ_WORLD_MANIFEST_PATH` (the runner may point those at an
 * upstream composed manifest).
 */
export function resolveFormsManifestPaths(env = process.env, root = repoRoot) {
  const outOverride = typeof env.WORLD_MANIFEST_OUT === 'string' ? env.WORLD_MANIFEST_OUT.trim() : '';
  const outputPath = resolve(root, outOverride || 'world-manifest.forms.json');
  const upstreamPaths = [];
  const seen = new Set();

  const explicitUpstream = typeof env.UPSTREAM_WORLD_MANIFEST_PATH === 'string'
    ? env.UPSTREAM_WORLD_MANIFEST_PATH.trim()
    : '';
  if (explicitUpstream) {
    const absExplicit = resolve(root, explicitUpstream);
    if (!existsSync(absExplicit)) {
      throw new Error(`UPSTREAM_WORLD_MANIFEST_PATH does not exist: ${absExplicit}`);
    }
    if (absExplicit !== outputPath && !seen.has(absExplicit)) {
      seen.add(absExplicit);
      upstreamPaths.push(absExplicit);
    }
  }

  for (const key of ['WORLD_MANIFEST_PATH', 'MJ_WORLD_MANIFEST_PATH']) {
    const raw = typeof env[key] === 'string' ? env[key].trim() : '';
    if (!raw) continue;
    const absCandidate = resolve(root, raw);
    if (absCandidate === outputPath || seen.has(absCandidate) || !existsSync(absCandidate)) continue;
    seen.add(absCandidate);
    upstreamPaths.push(absCandidate);
  }

  return { outputPath, upstreamPaths };
}

/**
 * Emits `world-manifest.forms.json` using the built deterministic exporter,
 * forwarding any upstream composed manifest supplied by the certification runner.
 */
export function emitFormsWorldManifest(options = {}) {
  const env = options.env ?? process.env;
  const root = options.repoRoot ?? repoRoot;
  const emitterPath = resolve(root, 'packages/CoreEntitiesServer/dist/testing/world/export-world-manifest.js');
  if (!existsSync(emitterPath)) {
    throw new Error(
      `World manifest emitter not built at '${emitterPath}'. Run 'pnpm --filter @mj-biz-apps/forms-core-entities-server run build' first.`,
    );
  }

  const { outputPath, upstreamPaths } = resolveFormsManifestPaths(env, root);
  const cliArgs = [emitterPath, '--out', outputPath];
  for (const upstreamPath of upstreamPaths) {
    cliArgs.push('--upstream', upstreamPath);
  }
  if (options.gitSha !== undefined) {
    cliArgs.push('--git-sha', options.gitSha);
  }

  execFileSync(process.execPath, cliArgs, {
    cwd: root,
    env,
    stdio: 'inherit',
  });

  return { outputPath, upstreamPaths };
}

async function main() {
  const dbConfig = resolveConnectionConfig();
  console.log(`\n=== Seeding More Cheese (ICF) Showcase for MJ Forms (Platform=${dbConfig.platform}, DB=${dbConfig.database}) ===\n`);
  const runtime = await connect({ schemaName: coreSchema });

  try {
    const { RunView } = await importPkg('@memberjunction/core');
    const { UserCache } = await importPkg('@memberjunction/generic-database-provider');
    const { buildPublishedDefinition } = await importPkg('@mj-biz-apps/forms-entities');
    const provider = runtime.provider;
    const rv = RunView.FromMetadataProvider(provider);

    const systemUser =
      runtime.users.find((u) => u?.Name?.trim().toLowerCase() === 'system') ??
      runtime.users.find((u) => u?.Type?.trim().toLowerCase() === 'owner') ??
      runtime.users[0];
    if (!systemUser) throw new Error('No Owner/System user found in UserCache');
    const upsert = (entityName, id, fields) => upsertById(provider, rv, systemUser, entityName, id, fields);

    // 1. Ensure presenter (Claire Dubois) and RLS test personas exist in MJ: Users
    const rolesRes = await rv.RunView({ EntityName: 'MJ: Roles', Fields: ['ID', 'Name'], ResultType: 'simple' }, systemUser);
    const roleByName = new Map(rolesRes.Results.map((r) => [r.Name, r.ID]));

    async function ensureUser(id, first, last, email, title, type, roleNames) {
      const existing = await rv.RunView(
        { EntityName: 'MJ: Users', ExtraFilter: `LOWER(Email) = '${q(email.toLowerCase())}'`, Fields: ['ID'], ResultType: 'simple' },
        systemUser,
      );
      const userId = existing.Results[0]?.ID ?? id;
      await upsert('MJ: Users', userId, {
        Name: `${first} ${last}`,
        FirstName: first,
        LastName: last,
        Email: email,
        Title: title,
        Type: type,
        IsActive: true,
      });
      for (const rn of roleNames) {
        const rid = roleByName.get(rn);
        if (!rid) {
          throw new Error(`Required role '${rn}' not found in MJ: Roles when provisioning user '${email}'.`);
        }
        const ur = await rv.RunView(
          { EntityName: 'MJ: User Roles', ExtraFilter: `UserID = '${userId}' AND RoleID = '${rid}'`, Fields: ['ID'], ResultType: 'simple' },
          systemUser,
        );
        if (ur.Results.length === 0) {
          const rec = await provider.GetEntityObject('MJ: User Roles', systemUser);
          rec.NewRecord();
          rec.Set('UserID', userId);
          rec.Set('RoleID', rid);
          const saved = await rec.Save();
          if (!saved) {
            throw new Error(`Failed to grant role '${rn}' to '${email}': ${rec.LatestResult?.CompleteMessage ?? 'unknown error'}`);
          }
        }
      }
      return userId;
    }

    const claireUserId = await ensureUser(
      'C1A10001-D0B0-4E5F-8A10-1CF000000001',
      'Claire', 'Dubois', presenterEmail,
      'Managing Director, International Cheese Federation',
      'Owner',
      ['Developer', 'UI', 'Integration'],
    );
    const biancaUserId = await ensureUser(
      'C1A10001-D0B0-4E5F-8A10-1CF000000002',
      'Bianca', 'Fonseca', 'bianca.fonseca@morecheese.org',
      'Master Affineur & Forms Author',
      'User',
      ['UI'],
    );
    await ensureUser(
      'C1A10001-D0B0-4E5F-8A10-1CF000000011',
      'Catarina', 'Silva', 'catarina.silva@morecheese.org',
      'External Form Respondent',
      'User',
      ['Form Respondent'],
    );
    await UserCache.Instance.Refresh(provider);

    // 2. Ensure ICF Organizations & People exist
    for (const org of ICF_ORGS) {
      await upsert('MJ_BizApps_Common: Organizations', org.id, {
        Name: org.name,
        Website: org.website,
        Description: org.desc,
        Status: 'Active',
      });
    }
    for (const p of ICF_PEOPLE) {
      await upsert('MJ_BizApps_Common: People', p.id, {
        FirstName: p.first,
        LastName: p.last,
        Email: p.email,
        Title: p.title,
        Status: 'Active',
      });
    }
    console.log(`  ✔ ICF Foundation: ${ICF_ORGS.length} creameries/orgs, ${ICF_PEOPLE.length} people, 3 user personas`);

    // 3. Lookup Form Categories, Form Styles, Actions, Target Entities
    const [catRes, styleRes, actRes, entRes] = await rv.RunViews([
      { EntityName: 'MJ_BizApps_Forms: Form Categories', Fields: ['ID', 'Name'], ResultType: 'simple' },
      { EntityName: 'MJ_BizApps_Forms: Form Styles', Fields: ['ID', 'Name', 'CSSVariables', 'CustomCSS', 'LogoURL'], ResultType: 'simple' },
      { EntityName: 'MJ: Actions', ExtraFilter: "Name LIKE 'Forms:%'", Fields: ['ID', 'Name'], ResultType: 'simple' },
      { EntityName: 'MJ: Entities', ExtraFilter: "Name IN ('MJ_BizApps_Common: People','MJ_BizApps_Forms: Forms')", Fields: ['ID', 'Name'], ResultType: 'simple' },
    ], systemUser);

    const catByName = new Map(catRes.Results.map((c) => [c.Name, c.ID]));
    const styleByName = new Map(styleRes.Results.map((s) => [s.Name, s]));
    const actionByName = new Map(actRes.Results.map((a) => [a.Name, a.ID]));
    const entByName = new Map(entRes.Results.map((e) => [e.Name, e.ID]));
    const peopleEntityId = entByName.get('MJ_BizApps_Common: People') ?? null;
    const formEntityId = entByName.get('MJ_BizApps_Forms: Forms') ?? null;
    let biancaGrantSeq = 0;

    const pickStyle = (name) => styleByName.get(name) ?? styleRes.Results[0];
    const pickCat = (name) => catByName.get(name) ?? catRes.Results[0]?.ID ?? null;

    // Helper to build and publish a form tree cleanly with buildPublishedDefinition
    async function seedForm(spec) {
      const style = pickStyle(spec.styleName);
      await upsert('MJ_BizApps_Forms: Forms', spec.id, {
        Name: spec.name,
        Description: spec.description,
        CategoryID: pickCat(spec.categoryName),
        StyleID: style?.ID ?? null,
        Status: spec.status,
        OwnerUserID: claireUserId,
        RenderMode: spec.renderMode,
        Settings: JSON.stringify(spec.settings ?? {}),
        IsTemplate: false,
        RequiresPublishApproval: Boolean(spec.requiresPublishApproval),
        PublishApproverRoleID: spec.requiresPublishApproval ? (roleByName.get('Developer') ?? null) : null,
      });

      // Grant internal UI Author (Bianca Fonseca) read access to each seeded ICF form so native
      // RecordAccessGrant RLS allows Bianca to read them while external respondents stay isolated.
      // RecordAccessGrant has AllowCreateAPI=0 by design, so seed the grant directly via SQL.
      if (formEntityId && biancaUserId) {
        biancaGrantSeq += 1;
        const grantId = makeUuid('F0100011', biancaGrantSeq);
        const recordKey = spec.id.toLowerCase();
        if (runtime.platform === 'postgresql') {
          await runtime.pool.query(
            `INSERT INTO "${coreSchema}"."RecordAccessGrant" (
              "ID", "EntityID", "RecordUUID", "RecordKey", "PrincipalType", "PrincipalID",
              "CanRead", "CanUpdate", "CanDelete", "CanShare", "MaxVisibilityTier",
              "InheritUpHierarchy", "PropagatesToLinked", "SourceKind", "SourceEntityID", "SourceRecordKey"
            )
            SELECT $1::uuid, $2::uuid, $3::uuid, $4::varchar, 'User', $5::uuid, true, false, false, false, 3, false, true, 'Delegate', $2::uuid, $4::varchar
            WHERE NOT EXISTS (
              SELECT 1 FROM "${coreSchema}"."RecordAccessGrant"
              WHERE "ID" = $1::uuid
                 OR ("EntityID" = $2::uuid AND "RecordKey" = $4::varchar AND "PrincipalType" = 'User' AND "PrincipalID" = $5::uuid AND "SourceKind" = 'Delegate')
            )`,
            [grantId, formEntityId, spec.id, recordKey, biancaUserId],
          );
        } else {
          await runtime.pool.request()
            .input('id', grantId)
            .input('entityId', formEntityId)
            .input('recordUuid', spec.id)
            .input('recordKey', recordKey)
            .input('principalId', biancaUserId)
            .query(`
              IF NOT EXISTS (
                SELECT 1 FROM [${coreSchema}].[RecordAccessGrant]
                WHERE [ID] = @id
                   OR ([EntityID] = @entityId AND [RecordKey] = @recordKey AND [PrincipalType] = N'User' AND [PrincipalID] = @principalId AND [SourceKind] = N'Delegate')
              )
              INSERT INTO [${coreSchema}].[RecordAccessGrant] (
                [ID], [EntityID], [RecordUUID], [RecordKey], [PrincipalType], [PrincipalID],
                [CanRead], [CanUpdate], [CanDelete], [CanShare], [MaxVisibilityTier],
                [InheritUpHierarchy], [PropagatesToLinked], [SourceKind], [SourceEntityID], [SourceRecordKey]
              )
              VALUES (
                @id, @entityId, @recordUuid, @recordKey, N'User', @principalId,
                1, 0, 0, 0, 3,
                0, 1, N'Delegate', @entityId, @recordKey
              );
            `);
        }
      }

      const pageNodes = [];
      for (let pi = 0; pi < spec.pages.length; pi++) {
        const pg = spec.pages[pi];
        await upsert('MJ_BizApps_Forms: Form Pages', pg.id, {
          FormID: spec.id,
          Title: pg.title,
          Description: pg.description ?? null,
          DisplayOrder: pi,
          ConditionalRule: pg.conditionalRule ? JSON.stringify(pg.conditionalRule) : null,
          IsPartialSubmitPoint: Boolean(pg.isPartialSubmitPoint),
        });

        const questionNodes = [];
        for (let qi = 0; qi < pg.questions.length; qi++) {
          const qq = pg.questions[qi];
          await upsert('MJ_BizApps_Forms: Form Questions', qq.id, {
            FormID: spec.id,
            PageID: pg.id,
            QuestionType: qq.type,
            Prompt: qq.prompt,
            HelpText: qq.helpText ?? null,
            IsRequired: Boolean(qq.required),
            DisplayOrder: qi,
            ValidationRule: qq.validationRule ? JSON.stringify(qq.validationRule) : null,
            ConditionalRule: qq.conditionalRule ? JSON.stringify(qq.conditionalRule) : null,
            ScoringConfig: qq.scoringConfig ? JSON.stringify(qq.scoringConfig) : null,
            Settings: qq.settings ? JSON.stringify(qq.settings) : null,
          });

          const optionRows = [];
          if (qq.options?.length) {
            for (let oi = 0; oi < qq.options.length; oi++) {
              const opt = qq.options[oi];
              const optId = makeUuid('F0100005', spec.optBase + qi * 10 + oi);
              await upsert('MJ_BizApps_Forms: Form Question Options', optId, {
                QuestionID: qq.id,
                Label: opt.label,
                Value: opt.value ?? opt.label,
                DisplayOrder: oi,
                IsDefault: Boolean(opt.isDefault),
                ImageURL: null,
                MatrixAxis: null,
              });
              optionRows.push({
                ID: optId,
                QuestionID: qq.id,
                Label: opt.label,
                Value: opt.value ?? opt.label,
                DisplayOrder: oi,
                IsDefault: Boolean(opt.isDefault),
                ImageURL: null,
                MatrixAxis: null,
              });
            }
          }

          questionNodes.push({
            entity: {
              ID: qq.id,
              FormID: spec.id,
              PageID: pg.id,
              QuestionType: qq.type,
              Prompt: qq.prompt,
              HelpText: qq.helpText ?? null,
              IsRequired: Boolean(qq.required),
              DisplayOrder: qi,
              ValidationRule: qq.validationRule ? JSON.stringify(qq.validationRule) : null,
              ConditionalRule: qq.conditionalRule ? JSON.stringify(qq.conditionalRule) : null,
              ScoringConfig: qq.scoringConfig ? JSON.stringify(qq.scoringConfig) : null,
              Settings: qq.settings ? JSON.stringify(qq.settings) : null,
            },
            options: optionRows,
          });
        }

        pageNodes.push({
          entity: {
            ID: pg.id,
            FormID: spec.id,
            Title: pg.title,
            Description: pg.description ?? null,
            DisplayOrder: pi,
            ConditionalRule: pg.conditionalRule ? JSON.stringify(pg.conditionalRule) : null,
            IsPartialSubmitPoint: Boolean(pg.isPartialSubmitPoint),
          },
          questions: questionNodes,
        });
      }

      const screenRows = [];
      for (let si = 0; si < (spec.screens ?? []).length; si++) {
        const sc = spec.screens[si];
        const isDef = sc.type === 'Ending';
        const existingScreen = await rv.RunView(
          {
            EntityName: 'MJ_BizApps_Forms: Form Screens',
            ExtraFilter: `FormID = '${q(spec.id)}' AND ScreenType = '${q(sc.type)}'`,
            Fields: ['ID'],
            ResultType: 'simple',
          },
          systemUser,
        );
        const scId = existingScreen.Results[0]?.ID ?? makeUuid('F0100009', spec.screenBase + si);
        await upsert('MJ_BizApps_Forms: Form Screens', scId, {
          FormID: spec.id,
          ScreenType: sc.type,
          Title: sc.title,
          Body: sc.body,
          ButtonLabel: sc.buttonLabel ?? null,
          MediaURL: null,
          RedirectURL: null,
          DisplayOrder: si,
          ConditionalRule: null,
          IsDefault: isDef,
          SocialLinks: null,
          IsDisqualification: false,
        });
        screenRows.push({
          ID: scId,
          FormID: spec.id,
          ScreenType: sc.type,
          Title: sc.title,
          Body: sc.body,
          ButtonLabel: sc.buttonLabel ?? null,
          MediaURL: null,
          RedirectURL: null,
          DisplayOrder: si,
          ConditionalRule: null,
          IsDefault: isDef,
          SocialLinks: null,
          IsDisqualification: false,
        });
      }

      const tree = {
        form: {
          ID: spec.id,
          Name: spec.name,
          Description: spec.description,
          RenderMode: spec.renderMode,
          Settings: JSON.stringify(spec.settings ?? {}),
        },
        pages: pageNodes,
        screens: screenRows,
      };
      const snapshot = buildPublishedDefinition(
        tree,
        style ? { CSSVariables: style.CSSVariables, CustomCSS: style.CustomCSS, LogoURL: style.LogoURL } : undefined,
        spec.versionId,
        [],
      );

      await upsert('MJ_BizApps_Forms: Form Versions', spec.versionId, {
        FormID: spec.id,
        VersionNumber: 1,
        Status: spec.versionStatus,
        PublishedAt: spec.versionStatus === 'Published' ? daysAgo(spec.publishedDaysAgo ?? 20) : null,
        DefinitionSnapshot: JSON.stringify(snapshot),
        ReviewNotes: spec.reviewNotes ?? null,
      });
    }

    // --- FORM 1: 2026 World Cheese Awards — Entry Intake ---
    await seedForm({
      id: IDS.FORM_WCA,
      versionId: IDS.VER_WCA,
      name: '2026 World Cheese Awards — Entry Intake',
      description: 'Official creamery competition entry form for the 2026 ICF World Cheese Awards in Geneva. Captures cheese style, milk provenance, conditional raw-milk cave aging logs, and cold-chain judging logistics.',
      categoryName: 'Application',
      styleName: 'Warm',
      status: 'Published',
      versionStatus: 'Published',
      publishedDaysAgo: 28,
      renderMode: 'Scroll',
      optBase: 100,
      screenBase: 100,
      screens: [
        { type: 'Welcome', title: '2026 World Cheese Awards', body: 'Submit your creamery entries for blind sensory evaluation by the International Cheese Federation judging panel in Geneva.', buttonLabel: 'Begin Entry' },
        { type: 'Ending', title: 'Entry Registered for Blind Judging', body: 'Your entry has been assigned a blind tasting code and queued for cold-chain intake verification.', buttonLabel: 'Submit Another Cheese' },
      ],
      pages: [
        {
          id: IDS.PG_WCA_1,
          title: 'Creamery & Cheese Identity',
          description: 'Core exhibitor details and competition class.',
          isPartialSubmitPoint: true,
          questions: [
            { id: IDS.Q_WCA_CHEESE, type: 'ShortText', prompt: 'Official Cheese Name', helpText: 'Exact label name for medal certificates.', required: true },
            { id: IDS.Q_WCA_CREAMERY, type: 'ShortText', prompt: 'Creamery / Producer Name', required: true },
            { id: IDS.Q_WCA_EMAIL, type: 'Email', prompt: 'Exhibitor Contact Email', required: true },
            {
              id: IDS.Q_WCA_STYLE, type: 'SingleChoice', prompt: 'Competition Class', required: true,
              options: [
                { label: 'Alpine & Mountain Hard', value: 'alpine_hard' },
                { label: 'Washed Rind & Abbey', value: 'washed_rind' },
                { label: 'Farmstead Blue', value: 'farmstead_blue' },
                { label: 'Bloomy Rind & Soft', value: 'bloomy_rind' },
                { label: 'Aged Sheep & Goat', value: 'aged_sheep_goat' },
              ],
            },
          ],
        },
        {
          id: IDS.PG_WCA_2,
          title: 'Milk Provenance & Cave Affinage',
          description: 'Milk source, pasteurization status, and conditional raw-milk aging verification.',
          questions: [
            {
              id: IDS.Q_WCA_MILK, type: 'Dropdown', prompt: 'Primary Milk Species', required: true,
              options: [
                { label: 'Raw Alpine Cow', value: 'cow' },
                { label: 'Pasture Sheep', value: 'sheep' },
                { label: 'Farmstead Goat', value: 'goat' },
                { label: 'Water Buffalo', value: 'buffalo' },
                { label: 'Mixed Herd', value: 'mixed' },
              ],
            },
            { id: IDS.Q_WCA_RAW, type: 'YesNo', prompt: 'Is this cheese produced from unpasteurized (raw) milk?', required: true },
            {
              id: IDS.Q_WCA_CAVE_DAYS, type: 'Number', prompt: 'Minimum Cave Aging Duration (Days)',
              helpText: 'ICF-STD-202 requires ≥ 60 days cave maturation for raw-milk entries.',
              required: false,
              conditionalRule: { show: { all: [{ questionId: IDS.Q_WCA_RAW, op: 'equals', value: true }] } },
            },
            { id: IDS.Q_WCA_NOTES, type: 'LongText', prompt: 'Affinage & Sensory Tasting Profile', helpText: 'Describe cave flora, rind wash, pasture season, and expected aromatic notes.', required: true },
          ],
        },
        {
          id: IDS.PG_WCA_3,
          title: 'Cold-Chain & Judging Readiness',
          description: 'Temperature-controlled arrival window and self-assessed batch readiness.',
          questions: [
            { id: IDS.Q_WCA_COLDCHAIN, type: 'Date', prompt: 'Scheduled Cold-Chain Arrival Date (Geneva Hub)', required: true },
            { id: IDS.Q_WCA_QUALITY, type: 'Rating', prompt: 'Batch Maturity Readiness at Judging Week (1-5)', required: true, settings: { max: 5 } },
          ],
        },
      ],
    });

    // --- FORM 2: 2026 Annual Artisan Dairy Census ---
    await seedForm({
      id: IDS.FORM_CENSUS,
      versionId: IDS.VER_CENSUS,
      name: '2026 Annual Artisan Dairy Census',
      description: 'Annual ICF member creamery benchmark tracking annual production tonnage, regenerative grazing adoption, export readiness, and federation satisfaction (NPS).',
      categoryName: 'Survey',
      styleName: 'Forest',
      status: 'Published',
      versionStatus: 'Published',
      publishedDaysAgo: 18,
      renderMode: 'OneQuestion',
      optBase: 200,
      screenBase: 200,
      screens: [
        { type: 'Welcome', title: '2026 Artisan Dairy Census', body: 'Five minutes to benchmark global craft dairy production, sustainability, and export policy priorities.', buttonLabel: 'Start Census' },
        { type: 'Ending', title: 'Thank You for Contributing', body: 'Your anonymized benchmark report will be published in the ICF Q3 State of Artisan Cheese briefing.' },
      ],
      pages: [
        {
          id: IDS.PG_CEN_1,
          title: 'Production & Grazing Profile',
          questions: [
            {
              id: IDS.Q_CEN_REGION, type: 'Dropdown', prompt: 'Primary Dairy Region', required: true,
              options: [
                { label: 'Alpine Europe (FR / CH / IT)', value: 'alpine_eu' },
                { label: 'Iberia & Mediterranean', value: 'iberia_med' },
                { label: 'Nordics & British Isles', value: 'nordics_uk' },
                { label: 'North America', value: 'north_america' },
                { label: 'Asia-Pacific', value: 'apac' },
              ],
            },
            { id: IDS.Q_CEN_VOLUME, type: 'Number', prompt: 'Annual Artisan Output (Metric Tons)', required: true },
            { id: IDS.Q_CEN_PASTURE, type: 'OpinionScale', prompt: 'Share of Herd Diet from Regenerative Pasture (1 = Minimal, 10 = 100% Pasture)', required: true, settings: { min: 1, max: 10 } },
          ],
        },
        {
          id: IDS.PG_CEN_2,
          title: 'Federation Value & Policy Priorities',
          questions: [
            { id: IDS.Q_CEN_NPS, type: 'NPS', prompt: 'How likely are you to recommend ICF membership to a fellow creamery?', required: true },
            { id: IDS.Q_CEN_EXPORT, type: 'Rating', prompt: 'Readiness for Cross-Border Cold-Chain Export (1-5)', required: true, settings: { max: 5 } },
            { id: IDS.Q_CEN_PRIORITIES, type: 'LongText', prompt: 'Top Regulatory or Technical Priority for 2027', required: false },
          ],
        },
      ],
    });

    // --- FORM 3: World Cheese Congress Geneva — Attendee RSVP ---
    await seedForm({
      id: IDS.FORM_CONGRESS,
      versionId: IDS.VER_CONGRESS,
      name: 'World Cheese Congress Geneva — Attendee & Tasting Pass RSVP',
      description: 'Delegate registration for ICF plenary sessions, sensory calibration workshops, and Jura sandstone cave excursions.',
      categoryName: 'Registration & RSVP',
      styleName: 'Editorial',
      status: 'Published',
      versionStatus: 'Published',
      publishedDaysAgo: 12,
      renderMode: 'Scroll',
      optBase: 300,
      screenBase: 300,
      screens: [
        { type: 'Welcome', title: 'World Cheese Congress — Geneva', body: 'Reserve your delegate badge, sensory judging workshops, and Jura cave excursion.', buttonLabel: 'Reserve Badge' },
        { type: 'Ending', title: 'Delegate Pass Confirmed', body: 'Your QR check-in badge and workshop itinerary are ready.' },
      ],
      pages: [
        {
          id: IDS.PG_CON_1,
          title: 'Delegate & Workshop Selection',
          questions: [
            { id: IDS.Q_CON_NAME, type: 'ShortText', prompt: 'Delegate Full Name', required: true },
            {
              id: IDS.Q_CON_TRACK, type: 'SingleChoice', prompt: 'Primary Workshop Track', required: true,
              options: [
                { label: 'Raw-Milk Microbiology & Starter Cultures', value: 'microbiology' },
                { label: 'Cave Microclimate & Affinage Engineering', value: 'affinage' },
                { label: 'Protected Appellation Policy & Export', value: 'policy' },
                { label: 'Sensory Judging Calibration', value: 'sensory' },
              ],
            },
            { id: IDS.Q_CON_CAVETOUR, type: 'YesNo', prompt: 'Include Friday Jura Sandstone Cave Excursion?', required: true },
            { id: IDS.Q_CON_RATING, type: 'Rating', prompt: 'Prior Congress Experience Rating (1-5)', required: false, settings: { max: 5 } },
          ],
        },
      ],
    });

    // --- FORM 4: Raw-Milk Appellation Compliance Self-Audit (Draft + InReview Publish Approval) ---
    await seedForm({
      id: IDS.FORM_AUDIT,
      versionId: IDS.VER_AUDIT,
      name: 'Raw-Milk Appellation Compliance Self-Audit (ICF-STD-202)',
      description: 'Pre-inspection self-attestation for Protected Appellation creameries seeking annual raw-milk aging compliance certification. Requires publish approval before release.',
      categoryName: 'Membership Application',
      styleName: 'Ocean',
      status: 'Draft',
      versionStatus: 'InReview',
      requiresPublishApproval: true,
      reviewNotes: 'Pending Standards Committee sign-off on v2.0 pH curve logging question.',
      renderMode: 'Scroll',
      optBase: 400,
      screenBase: 400,
      screens: [
        { type: 'Welcome', title: 'ICF-STD-202 Raw-Milk Self-Audit', body: 'Complete before your annual on-site appellation inspection.', buttonLabel: 'Begin Audit' },
      ],
      pages: [
        {
          id: IDS.PG_AUD_1,
          title: 'Cave Hygiene & Thermal Telemetry',
          questions: [
            { id: IDS.Q_AUD_FACILITY, type: 'ShortText', prompt: 'Accredited Creamery Facility Code', required: true },
            { id: IDS.Q_AUD_PH_LOG, type: 'YesNo', prompt: 'Are 24-hour curd acidification pH curves archived for every vat?', required: true },
            { id: IDS.Q_AUD_TEMP, type: 'Number', prompt: 'Average Aging Cave Temperature (°C)', required: true },
          ],
        },
      ],
    });

    // --- FORM 5: 2025 European Affineur Symposium — Post-Event CSAT (Closed) ---
    await seedForm({
      id: IDS.FORM_CSAT,
      versionId: IDS.VER_CSAT,
      name: '2025 European Affineur Symposium — Post-Event CSAT',
      description: 'Historical post-symposium satisfaction benchmark from Lyon 2025 (closed archive).',
      categoryName: 'Event Feedback',
      styleName: 'Minimal',
      status: 'Closed',
      versionStatus: 'Published',
      publishedDaysAgo: 180,
      renderMode: 'Scroll',
      optBase: 500,
      screenBase: 500,
      pages: [
        {
          id: IDS.PG_CSA_1,
          title: 'Symposium Satisfaction',
          questions: [
            { id: IDS.Q_CSA_OVERALL, type: 'Rating', prompt: 'Overall Symposium Quality (1-5)', required: true, settings: { max: 5 } },
            { id: IDS.Q_CSA_NPS, type: 'NPS', prompt: 'Likelihood to Attend Next Year (0-10)', required: true },
            { id: IDS.Q_CSA_FEEDBACK, type: 'LongText', prompt: 'Key Takeaways & Session Requests', required: false },
          ],
        },
      ],
    });
    console.log('  ✔ Seeded 5 ICF Forms, 8 Pages, 26 Questions, 7 Screens & Published Snapshots');

    // 4. Distributions across channels (PublicLink, Embed, QR, Email)
    const distSpecs = [
      { id: IDS.DIST_WCA_LINK, formId: IDS.FORM_WCA, name: '2026 Awards Exhibitor Portal Link', slug: 'wca-2026-entries', channel: 'PublicLink', status: 'Active', openDaysAgo: 25, closeDaysFromNow: 9, max: 12, count: 10, resume: true },
      { id: IDS.DIST_WCA_EMBED, formId: IDS.FORM_WCA, name: 'morecheese.org Website Embed', slug: 'wca-2026-embed', channel: 'Embed', status: 'Active', openDaysAgo: 25, closeDaysFromNow: 9, max: 250, count: 4, resume: true },
      { id: IDS.DIST_WCA_QR, formId: IDS.FORM_WCA, name: 'Regional Tasting Booth QR Code', slug: 'wca-2026-qr', channel: 'QR', status: 'Active', openDaysAgo: 14, closeDaysFromNow: 9, max: 100, count: 2, resume: false },
      { id: IDS.DIST_CENSUS_LINK, formId: IDS.FORM_CENSUS, name: '2026 Member Creamery Census Link', slug: 'icf-dairy-census-2026', channel: 'PublicLink', status: 'Active', openDaysAgo: 18, closeDaysFromNow: 30, max: 500, count: 8, resume: true },
      { id: IDS.DIST_CONGRESS_LINK, formId: IDS.FORM_CONGRESS, name: 'Geneva Congress Registration Link', slug: 'geneva-congress-2026', channel: 'PublicLink', status: 'Active', openDaysAgo: 12, closeDaysFromNow: 45, max: 300, count: 6, resume: true },
      { id: IDS.DIST_CONGRESS_EMAIL, formId: IDS.FORM_CONGRESS, name: 'Guild Chapter Chair Invitation Wave', slug: 'geneva-chairs-2026', channel: 'Email', status: 'Active', openDaysAgo: 10, closeDaysFromNow: 45, max: 50, count: 3, resume: true },
      { id: IDS.DIST_CSAT_CLOSED, formId: IDS.FORM_CSAT, name: 'Lyon 2025 Attendee Survey (Closed)', slug: 'lyon-symposium-2025', channel: 'Email', status: 'Closed', openDaysAgo: 180, closeDaysFromNow: -150, max: 200, count: 4, resume: false },
    ];
    for (const d of distSpecs) {
      await upsert('MJ_BizApps_Forms: Form Distributions', d.id, {
        FormID: d.formId,
        Name: d.name,
        Slug: d.slug,
        ChannelType: d.channel,
        Status: d.status,
        OpenAt: daysAgo(d.openDaysAgo),
        CloseAt: daysFromNow(d.closeDaysFromNow),
        MaxResponses: d.max,
        ResponseCount: d.count,
        CaptchaRequired: false,
        IsActive: d.status === 'Active',
        PublicLinkToken: d.status === 'Active' ? `icf-tok-${d.slug}` : null,
        AllowDeviceResume: d.resume,
      });
    }
    console.log(`  ✔ Seeded ${distSpecs.length} Form Distributions (PublicLink, Embed, QR, Email)`);

    // 5. Entity Binding & Automations on WCA 2026 Entry Form
    if (peopleEntityId) {
      await upsert('MJ_BizApps_Forms: Form Entity Bindings', IDS.BIND_WCA_PERSON, {
        FormID: IDS.FORM_WCA,
        Name: 'Upsert ICF Exhibitor Contact into People',
        Description: 'Maps exhibitor email and creamery contact directly into MJ_BizApps_Common: People on submission.',
        TargetEntityID: peopleEntityId,
        TargetEntityName: 'MJ_BizApps_Common: People',
        FieldMappings: JSON.stringify({
          version: 1,
          fields: [
            { targetField: 'Email', source: { kind: 'question', questionId: IDS.Q_WCA_EMAIL }, required: true },
            { targetField: 'Title', source: { kind: 'question', questionId: IDS.Q_WCA_CREAMERY } },
          ],
        }),
        IdentityRule: JSON.stringify({
          mode: 'MatchThenCreate',
          match: [{ targetField: 'Email', normalize: 'LowerCaseTrim' }],
          onMultipleMatch: 'Oldest',
          onMissingIdentityValue: 'Skip',
        }),
        MergePolicy: JSON.stringify({ default: 'neverBlank' }),
        Status: 'Active',
      });
    }

    const bindActionId = actionByName.get('Forms: Bind Response To Entity') ?? null;
    const taskActionId = actionByName.get('Forms: Create Followup Task') ?? null;
    const analyzeActionId = actionByName.get('Forms: Analyze Written Responses') ?? null;

    if (peopleEntityId) {
      await upsert('MJ_BizApps_Forms: Form Automations', IDS.AUTO_WCA_BIND, {
        FormID: IDS.FORM_WCA,
        Name: 'Bind Exhibitor to ICF People Directory',
        Description: 'Creates or merges the exhibitor Person record in BizApps Common.',
        TargetType: 'EntityBinding',
        BindingID: IDS.BIND_WCA_PERSON,
        ActionID: bindActionId,
        Trigger: 'OnComplete',
        ExecutionMode: 'Sync',
        DisplayOrder: 1,
        ContinueOnError: true,
        TimeoutMS: 15000,
        IsActive: true,
      });
    }
    if (taskActionId) {
      await upsert('MJ_BizApps_Forms: Form Automations', IDS.AUTO_WCA_TASK, {
        FormID: IDS.FORM_WCA,
        Name: 'Create Geneva Cold-Chain Intake Task',
        Description: 'Queues a logistics receiving task in BizApps Tasks for every raw-milk entry.',
        TargetType: 'Action',
        ActionID: taskActionId,
        Trigger: 'OnComplete',
        ExecutionMode: 'Async',
        DisplayOrder: 2,
        ConditionalRule: JSON.stringify({ show: { all: [{ questionId: IDS.Q_WCA_RAW, op: 'equals', value: true }] } }),
        ContinueOnError: true,
        TimeoutMS: 30000,
        IsActive: true,
      });
    }
    if (analyzeActionId) {
      await upsert('MJ_BizApps_Forms: Form Automations', IDS.AUTO_WCA_SCORE, {
        FormID: IDS.FORM_WCA,
        Name: 'AI Sensory Tasting Profile Scorer',
        Description: 'Scores free-text affinage notes for technical completeness and sensory vocabulary.',
        TargetType: 'Action',
        ActionID: analyzeActionId,
        Trigger: 'OnComplete',
        ExecutionMode: 'Async',
        DisplayOrder: 3,
        ContinueOnError: true,
        TimeoutMS: 45000,
        IsActive: true,
      });
    }

    // 6. Seed 28 Realistic ICF Form Responses + Answers + Automation Runs + Binding Records
    async function seedResponse(seq, spec) {
      const respId = makeUuid('F0100010', seq);
      const submittedAt = daysAgo(spec.daysAgo, 11);
      const durationSec = 195 + ((seq * 37) % 180); // 3m15s to 6m15s realistic completion time
      const startedAt = new Date(submittedAt.getTime() - durationSec * 1000);
      await upsert('MJ_BizApps_Forms: Form Responses', respId, {
        FormID: spec.formId,
        FormVersionID: spec.versionId,
        FormDistributionID: spec.distId,
        Status: spec.status,
        RespondentPersonID: spec.personId ?? null,
        StartedAt: startedAt,
        SubmittedAt: spec.status === 'Partial' ? null : submittedAt,
        SourceMetadata: JSON.stringify({ channel: spec.channel ?? 'PublicLink', region: spec.region ?? 'EU', device: 'desktop' }),
      });

      for (let ai = 0; ai < spec.answers.length; ai++) {
        const a = spec.answers[ai];
        const ansId = makeUuid('F0100011', seq * 20 + ai);
        await upsert('MJ_BizApps_Forms: Form Response Answers', ansId, {
          ResponseID: respId,
          QuestionID: a.qId,
          TextValue: a.text ?? null,
          NumericValue: a.num ?? null,
          DateValue: a.date ?? null,
          BooleanValue: a.bool ?? null,
          JSONValue: a.json ? JSON.stringify(a.json) : null,
          Score: a.score ?? null,
          ScoreRationale: a.rationale ?? null,
        });
      }
      return respId;
    }

    // 10 World Cheese Awards entries (8 Complete, 1 Partial, 1 Disqualified)
    const wcaEntries = [
      { person: ICF_PEOPLE[1], cheese: "Beaufort Chalet d'Alpage 24M", style: 'alpine_hard', milk: 'cow', raw: true, days: 730, quality: 5, score: 96, rationale: 'Exceptional Alpine summer pasture flora documentation and complete 24-month spruce-plank cave aging curve.', notes: 'Summer high-pasture Savoie raw milk (>1,800m); toasted hazelnut, wild thyme, and crystalline tyrosine finish.', status: 'Complete', ago: 18 },
      { person: ICF_PEOPLE[2], cheese: 'Bellini Riserva Oro 36M', style: 'alpine_hard', milk: 'cow', raw: true, days: 1095, quality: 5, score: 94, rationale: 'Complete 36-month thermal log with balanced umami, browned butter, and clean fracture texture profile.', notes: 'Natural whey starter culture; aged 36 months on beechwood shelves; dense granular paste with sweet pineapple acidity.', status: 'Complete', ago: 16 },
      { person: ICF_PEOPLE[3], cheese: 'Sapporo Drift-Ice Washed Tomme', style: 'washed_rind', milk: 'cow', raw: false, days: null, quality: 5, score: 91, rationale: 'Innovative sake-lees rind wash well-documented with clear humidity and Brevibacterium linens progression.', notes: 'Pasteurized Hokkaido Jersey milk washed bi-weekly in junmai lees; supple apricot-tinted paste with savory broth aroma.', status: 'Complete', ago: 14 },
      { person: ICF_PEOPLE[4], cheese: 'Uppsala Midnight Meadow Blue', style: 'farmstead_blue', milk: 'cow', raw: true, days: 120, quality: 4, score: 89, rationale: 'Meets ICF-STD-202 raw-milk 60-day floor (120 days); strong Penicillium roqueforti veining description.', notes: 'Single-herd Nordic Red cows on clover pasture; hand-pierced at day 28; fudge-like texture with dark cocoa and sea salt.', status: 'Complete', ago: 11 },
      { person: ICF_PEOPLE[5], cheese: 'Comté Fort Saint-Antoine 30M', style: 'alpine_hard', milk: 'cow', raw: true, days: 910, quality: 5, score: 98, rationale: 'Benchmark Jura sandstone cave affinage telemetry; exemplary aromatic precision and crystal structure.', notes: 'Montbéliarde raw milk matured 30 months at 8°C / 94% RH; caramelized onion, roasted almond, and warm butterscotch.', status: 'Complete', ago: 9 },
      { person: ICF_PEOPLE[6], cheese: 'La Mancha Real Añejo Oveja', style: 'aged_sheep_goat', milk: 'sheep', raw: true, days: 365, quality: 5, score: 93, rationale: 'Certified Manchega flock traceability; rich lanolin-free nutty finish and olive-oil rubbed rind.', notes: 'Raw Manchega ewe milk; esparto grass basket imprint; 12 months cave maturation with saffron and toasted pecan notes.', status: 'Complete', ago: 7 },
      { person: ICF_PEOPLE[7], cheese: 'Driftless Limestone Bloomy Ash', style: 'bloomy_rind', milk: 'goat', raw: false, days: null, quality: 4, score: 87, rationale: 'Well-calibrated vegetable ash line and Geotrichum candidum wrinkle development.', notes: 'Small-herd Saanen goat milk; hand-ladled curd layered with oak ash; bright citrus creamline with mushroom rind.', status: 'Complete', ago: 5 },
      { person: ICF_PEOPLE[8], cheese: 'Cork Sea-Mist Farmhouse Cheddar', style: 'alpine_hard', milk: 'cow', raw: true, days: 540, quality: 5, score: 92, rationale: 'Clothbound cave maturation thoroughly detailed; balanced lactic tang and mineral salinity.', notes: 'Lard-wrapped clothbound wheels aged 18 months in coastal stone cellar; tangy horseradish spark and mossy rind.', status: 'Complete', ago: 3 },
      { person: ICF_PEOPLE[9], cheese: 'Valencia Rosemary Goat Tomme (Draft)', style: 'aged_sheep_goat', milk: 'goat', raw: false, days: null, quality: 4, score: null, rationale: null, notes: 'Awaiting final shipping date confirmation from cold-chain carrier.', status: 'Partial', ago: 2 },
      { person: ICF_PEOPLE[10], cheese: 'Porto Fresh Raw-Milk Curd (30-Day)', style: 'bloomy_rind', milk: 'sheep', raw: true, days: 30, quality: 3, score: 42, rationale: 'Disqualified: 30-day raw-milk aging falls below the 60-day ICF-STD-202 safety threshold.', notes: 'Young raw sheep milk wheel aged 30 days in granite cellar.', status: 'Disqualified', ago: 4 },
    ];

    const wcaRespIds = [];
    for (let i = 0; i < wcaEntries.length; i++) {
      const e = wcaEntries[i];
      const answers = [
        { qId: IDS.Q_WCA_CHEESE, text: e.cheese },
        { qId: IDS.Q_WCA_CREAMERY, text: ICF_ORGS.find((o) => o.id === e.person.orgId)?.name ?? 'ICF Member Creamery' },
        { qId: IDS.Q_WCA_EMAIL, text: e.person.email },
        { qId: IDS.Q_WCA_STYLE, text: e.style },
        { qId: IDS.Q_WCA_MILK, text: e.milk },
        { qId: IDS.Q_WCA_RAW, bool: e.raw },
        { qId: IDS.Q_WCA_NOTES, text: e.notes, score: e.score, rationale: e.rationale },
        { qId: IDS.Q_WCA_COLDCHAIN, date: daysFromNow(14 + i) },
        { qId: IDS.Q_WCA_QUALITY, num: e.quality },
      ];
      if (e.days !== null) answers.push({ qId: IDS.Q_WCA_CAVE_DAYS, num: e.days });
      const rId = await seedResponse(10 + i, {
        formId: IDS.FORM_WCA,
        versionId: IDS.VER_WCA,
        distId: i < 7 ? IDS.DIST_WCA_LINK : (i < 9 ? IDS.DIST_WCA_EMBED : IDS.DIST_WCA_QR),
        status: e.status,
        personId: e.person.id,
        daysAgo: e.ago,
        answers,
      });
      wcaRespIds.push(rId);

      // Seed EntityBindingRecord & AutomationRuns for Complete WCA responses
      if (e.status === 'Complete' && peopleEntityId) {
        await upsert('MJ_BizApps_Forms: Form Entity Binding Records', makeUuid('F0100012', i + 1), {
          BindingID: IDS.BIND_WCA_PERSON,
          FormResponseID: rId,
          TargetEntityID: peopleEntityId,
          TargetRecordID: e.person.id,
          Outcome: i % 2 === 0 ? 'Merged' : 'Created',
          WrittenFields: JSON.stringify({ Email: e.person.email, Title: e.person.title }),
        });
        await upsert('MJ_BizApps_Forms: Form Automation Runs', makeUuid('F0100013', i * 2 + 1), {
          FormAutomationID: IDS.AUTO_WCA_BIND,
          FormResponseID: rId,
          Status: 'Succeeded',
          AttemptCount: 1,
          StartedAt: daysAgo(e.ago, 11),
          CompletedAt: daysAgo(e.ago, 11),
          OutputSummary: `Bound exhibitor ${e.person.first} ${e.person.last} to People (${i % 2 === 0 ? 'Merged' : 'Created'}).`,
        });
        if (taskActionId && e.raw) {
          const isFailedDemo = i === 3; // 1 realistic Failed run for Ops / Chief of Staff triage
          await upsert('MJ_BizApps_Forms: Form Automation Runs', makeUuid('F0100013', i * 2 + 2), {
            FormAutomationID: IDS.AUTO_WCA_TASK,
            FormResponseID: rId,
            Status: isFailedDemo ? 'Failed' : 'Succeeded',
            AttemptCount: isFailedDemo ? 3 : 1,
            StartedAt: daysAgo(e.ago, 11),
            CompletedAt: daysAgo(e.ago, 11),
            ErrorMessage: isFailedDemo ? 'Cold-chain customs broker webhook returned HTTP 503 during Geneva slot reservation.' : null,
            OutputSummary: isFailedDemo ? null : `Queued Geneva Cold-Chain Intake Task for ${e.cheese}.`,
          });
        }
      }
    }

    // 8 Annual Artisan Dairy Census responses (rich numeric / NPS / Rating spread)
    const censusRows = [
      { person: ICF_PEOPLE[1], region: 'alpine_eu', vol: 42, pasture: 9, nps: 10, exp: 5, prio: 'Harmonized raw-milk aging equivalence across EU and North American customs.' },
      { person: ICF_PEOPLE[2], region: 'alpine_eu', vol: 118, pasture: 8, nps: 9, exp: 5, prio: 'Protected geographical indication enforcement against imitation packaging.' },
      { person: ICF_PEOPLE[3], region: 'apac', vol: 26, pasture: 7, nps: 9, exp: 4, prio: 'Air-freight cold-chain sensor standards for washed-rind exports.' },
      { person: ICF_PEOPLE[4], region: 'nordics_uk', vol: 64, pasture: 10, nps: 10, exp: 4, prio: 'Carbon-footprint verification grants for grass-fed micro-creameries.' },
      { person: ICF_PEOPLE[5], region: 'alpine_eu', vol: 88, pasture: 9, nps: 8, exp: 5, prio: 'Apprenticeship stipends for young affineurs entering rural cave facilities.' },
      { person: ICF_PEOPLE[6], region: 'iberia_med', vol: 53, pasture: 8, nps: 9, exp: 4, prio: 'Drought-resilient pasture forage research for Manchega sheep flocks.' },
      { person: ICF_PEOPLE[7], region: 'north_america', vol: 31, pasture: 8, nps: 7, exp: 3, prio: 'Shared refrigerated LTL consolidation hubs for small farmstead guilds.' },
      { person: ICF_PEOPLE[8], region: 'nordics_uk', vol: 19, pasture: 9, nps: 10, exp: 4, prio: 'Open starter-culture bank and bacteriophage rapid testing kits.' },
    ];
    for (let i = 0; i < censusRows.length; i++) {
      const c = censusRows[i];
      await seedResponse(30 + i, {
        formId: IDS.FORM_CENSUS,
        versionId: IDS.VER_CENSUS,
        distId: IDS.DIST_CENSUS_LINK,
        status: 'Complete',
        personId: c.person.id,
        daysAgo: 15 - i,
        answers: [
          { qId: IDS.Q_CEN_REGION, text: c.region },
          { qId: IDS.Q_CEN_VOLUME, num: c.vol },
          { qId: IDS.Q_CEN_PASTURE, num: c.pasture },
          { qId: IDS.Q_CEN_NPS, num: c.nps },
          { qId: IDS.Q_CEN_EXPORT, num: c.exp },
          { qId: IDS.Q_CEN_PRIORITIES, text: c.prio },
        ],
      });
    }

    // 6 Geneva Congress RSVP responses
    const congressRows = [
      { person: ICF_PEOPLE[1], track: 'affinage', tour: true, rating: 5 },
      { person: ICF_PEOPLE[2], track: 'policy', tour: true, rating: 5 },
      { person: ICF_PEOPLE[3], track: 'sensory', tour: true, rating: 5 },
      { person: ICF_PEOPLE[4], track: 'microbiology', tour: false, rating: 4 },
      { person: ICF_PEOPLE[5], track: 'affinage', tour: true, rating: 5 },
      { person: ICF_PEOPLE[7], track: 'sensory', tour: true, rating: 4 },
    ];
    for (let i = 0; i < congressRows.length; i++) {
      const r = congressRows[i];
      await seedResponse(50 + i, {
        formId: IDS.FORM_CONGRESS,
        versionId: IDS.VER_CONGRESS,
        distId: i < 3 ? IDS.DIST_CONGRESS_LINK : IDS.DIST_CONGRESS_EMAIL,
        status: 'Complete',
        personId: r.person.id,
        daysAgo: 10 - i,
        answers: [
          { qId: IDS.Q_CON_NAME, text: `${r.person.first} ${r.person.last}` },
          { qId: IDS.Q_CON_TRACK, text: r.track },
          { qId: IDS.Q_CON_CAVETOUR, bool: r.tour },
          { qId: IDS.Q_CON_RATING, num: r.rating },
        ],
      });
    }

    // 4 Closed 2025 Symposium CSAT responses
    const csatRows = [
      { person: ICF_PEOPLE[1], rating: 5, nps: 10, text: 'Outstanding blind tasting calibration panels.' },
      { person: ICF_PEOPLE[3], rating: 5, nps: 9, text: 'Loved the Japanese-Alpine rind wash exchange workshop.' },
      { person: ICF_PEOPLE[5], rating: 4, nps: 8, text: 'Great cave microclimate sessions; expand hands-on lab time in 2026.' },
      { person: ICF_PEOPLE[6], rating: 5, nps: 10, text: 'Best trade symposium for raw sheep-milk producers in a decade.' },
    ];
    for (let i = 0; i < csatRows.length; i++) {
      const s = csatRows[i];
      await seedResponse(70 + i, {
        formId: IDS.FORM_CSAT,
        versionId: IDS.VER_CSAT,
        distId: IDS.DIST_CSAT_CLOSED,
        status: 'Complete',
        personId: s.person.id,
        daysAgo: 165 - i,
        answers: [
          { qId: IDS.Q_CSA_OVERALL, num: s.rating },
          { qId: IDS.Q_CSA_NPS, num: s.nps },
          { qId: IDS.Q_CSA_FEEDBACK, text: s.text },
        ],
      });
    }

    console.log('  ✔ Seeded 28 Form Responses, Entity Binding Records & Automation Runs (incl. 1 Failed run for triage)');
    const { outputPath: manifestOut, upstreamPaths: mergedUpstreams } = emitFormsWorldManifest();
    console.log(
      `  ✔ Emitted ${manifestOut}${mergedUpstreams.length > 0 ? ` (merged ${mergedUpstreams.length} upstream manifest(s))` : ''}`,
    );
    console.log('\n=== More Cheese (ICF) MJ Forms Showcase Seed COMPLETE ===\n');
  } finally {
    await runtime.close();
  }
}

function isCliEntrypoint() {
  if (!process.argv[1]) return false;
  try {
    return realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url));
  } catch {
    return false;
  }
}

if (isCliEntrypoint()) {
  main().catch((err) => {
    console.error('[SeedForms] FATAL:', err);
    process.exit(1);
  });
}
