import { execFileSync, spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { describe, expect, it } from 'vitest';
import { ResolveRepoRoot } from '../export-world-manifest.js';

const REPO_ROOT = ResolveRepoRoot();
const SEED_SCRIPT_PATH = resolve(REPO_ROOT, 'scripts/seed-more-cheese-forms.mjs');
const SEED_SCRIPT_URL = pathToFileURL(SEED_SCRIPT_PATH).href;

interface ResolvedConnectionConfig {
  platform: 'sqlserver' | 'postgresql';
  host: string;
  port: number;
  database: string | undefined;
  user: string | undefined;
  password: string | undefined;
  schemaName: string;
}

interface ProbeError {
  message: string;
}

interface PlatformProbeResult {
  sqlserverDefault: string;
  emptyString: string;
  whitespaceOnly: string;
  explicitSqlServer: string;
  explicitMssql: string;
  explicitPostgresql: string;
  explicitPostgres: string;
  explicitPg: string;
  invalidErrors: Record<string, ProbeError>;
}

interface ConfigProbeResult {
  mssqlDefaults: ResolvedConnectionConfig;
  mssqlFromDbEnv: ResolvedConnectionConfig;
  pgDefaults: ResolvedConnectionConfig;
  pgPrecedence: ResolvedConnectionConfig;
  pgFallbackToDb: ResolvedConnectionConfig;
  pgPreservesPasswordWhitespace: ResolvedConnectionConfig;
  invalidPortErrors: Record<string, ProbeError>;
}

interface ConnectDispatchResult {
  platform: string;
  loadedPackages: string[];
  mssqlCalled: boolean;
  mssqlPoolOptions?: {
    server?: string;
    port?: number;
    database?: string;
    user?: string;
    password?: string;
  };
  sqlServerSchema?: string;
  pgConfigData?: {
    conn: {
      Host: string;
      Port?: number;
      Database: string;
      User: string;
      Password: string;
      MJCoreSchemaName?: string;
      MaxConnections?: number;
      MinConnections?: number;
      StatementTimeoutMs?: number;
    };
    schemaName?: string;
  };
  setProviderCalled: boolean;
  userCacheRefreshed: boolean;
  closeCalled: boolean;
  usersCount: number;
}

interface ConnectFailureResult {
  errorMessage: string;
  loadedPackages: string[];
  mssqlCalled: boolean;
}

function runSeedProbe<T>(body: string): T {
  const script = `import { connect, resolveConnectionConfig, resolveDbPlatform } from ${JSON.stringify(SEED_SCRIPT_URL)};\n${body}`;
  const stdout = execFileSync(process.execPath, ['--input-type=module', '-e', script], {
    cwd: REPO_ROOT,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  return JSON.parse(stdout) as T;
}

describe('scripts/seed-more-cheese-forms.mjs dialect dispatch (F-6)', () => {
  it('resolves DB_PLATFORM for sqlserver/mssql/unset, postgresql/postgres/pg, and rejects unknown values', () => {
    const result = runSeedProbe<PlatformProbeResult>(`
      const invalidErrors = {};
      for (const bad of ['mysql', 'sqlite', 'oracle', 'sql-server']) {
        try {
          resolveDbPlatform({ DB_PLATFORM: bad });
          throw new Error('Expected failure for ' + bad);
        } catch (err) {
          invalidErrors[bad] = { message: err instanceof Error ? err.message : String(err) };
        }
      }
      console.log(JSON.stringify({
        sqlserverDefault: resolveDbPlatform({}),
        emptyString: resolveDbPlatform({ DB_PLATFORM: '' }),
        whitespaceOnly: resolveDbPlatform({ DB_PLATFORM: '   ' }),
        explicitSqlServer: resolveDbPlatform({ DB_PLATFORM: 'SQLSERVER' }),
        explicitMssql: resolveDbPlatform({ DB_PLATFORM: ' mssql ' }),
        explicitPostgresql: resolveDbPlatform({ DB_PLATFORM: 'PostgreSQL' }),
        explicitPostgres: resolveDbPlatform({ DB_PLATFORM: 'postgres' }),
        explicitPg: resolveDbPlatform({ DB_PLATFORM: ' PG ' }),
        invalidErrors,
      }));
    `);

    expect(result.sqlserverDefault).toBe('sqlserver');
    expect(result.emptyString).toBe('sqlserver');
    expect(result.whitespaceOnly).toBe('sqlserver');
    expect(result.explicitSqlServer).toBe('sqlserver');
    expect(result.explicitMssql).toBe('sqlserver');
    expect(result.explicitPostgresql).toBe('postgresql');
    expect(result.explicitPostgres).toBe('postgresql');
    expect(result.explicitPg).toBe('postgresql');

    for (const [bad, err] of Object.entries(result.invalidErrors)) {
      expect(err.message, `Expected explicit error for DB_PLATFORM='${bad}'`).toMatch(
        new RegExp(`Unsupported DB_PLATFORM value '${bad}'`),
      );
    }
  });

  it('resolves PG_* with DB_* fallback for PostgreSQL and preserves SQL Server defaults', () => {
    const result = runSeedProbe<ConfigProbeResult>(`
      const invalidPortErrors = {};
      for (const [label, env] of [
        ['non-numeric', { DB_PLATFORM: 'postgresql', PG_PORT: 'not-a-port' }],
        ['zero', { DB_PLATFORM: 'postgresql', PG_PORT: '0' }],
        ['too-high', { DB_PORT: '70000' }],
      ]) {
        try {
          resolveConnectionConfig(env);
          throw new Error('Expected port error for ' + label);
        } catch (err) {
          invalidPortErrors[label] = { message: err instanceof Error ? err.message : String(err) };
        }
      }

      console.log(JSON.stringify({
        mssqlDefaults: resolveConnectionConfig({}),
        mssqlFromDbEnv: resolveConnectionConfig({
          DB_HOST: 'sql.internal',
          DB_PORT: '1444',
          DB_DATABASE: 'forms_db',
          DB_USERNAME: 'sa',
          DB_PASSWORD: 'pw',
          MJ_CORE_SCHEMA: '__mj_custom',
        }),
        pgDefaults: resolveConnectionConfig({ DB_PLATFORM: 'postgresql' }),
        pgPrecedence: resolveConnectionConfig({
          DB_PLATFORM: 'pg',
          PG_HOST: 'pg.internal',
          PG_PORT: '5436',
          PG_DATABASE: 'pg_forms',
          PG_USERNAME: 'mj_pg',
          PG_PASSWORD: 'pg_pw',
          DB_HOST: 'sql.internal',
          DB_PORT: '1433',
          DB_DATABASE: 'sql_forms',
          DB_USERNAME: 'sa',
          DB_PASSWORD: 'sql_pw',
          MJ_CORE_SCHEMA: '__mj_pg',
        }),
        pgFallbackToDb: resolveConnectionConfig({
          DB_PLATFORM: 'postgres',
          PG_HOST: '   ',
          DB_HOST: 'shared.internal',
          DB_PORT: '5439',
          DB_DATABASE: 'shared_forms',
          DB_USERNAME: 'shared_user',
          DB_PASSWORD: 'shared_pw',
        }),
        pgPreservesPasswordWhitespace: resolveConnectionConfig({
          DB_PLATFORM: 'postgresql',
          PG_PASSWORD: ' lead-and-trail ',
        }),
        invalidPortErrors,
      }));
    `);

    expect(result.mssqlDefaults).toEqual({
      platform: 'sqlserver',
      host: 'localhost',
      port: 1433,
      schemaName: '__mj',
    });
    expect(result.mssqlFromDbEnv).toEqual({
      platform: 'sqlserver',
      host: 'sql.internal',
      port: 1444,
      database: 'forms_db',
      user: 'sa',
      password: 'pw',
      schemaName: '__mj_custom',
    });
    expect(result.pgDefaults).toEqual({
      platform: 'postgresql',
      host: 'localhost',
      port: 5432,
      database: '',
      user: 'postgres',
      password: '',
      schemaName: '__mj',
    });
    expect(result.pgPrecedence).toEqual({
      platform: 'postgresql',
      host: 'pg.internal',
      port: 5436,
      database: 'pg_forms',
      user: 'mj_pg',
      password: 'pg_pw',
      schemaName: '__mj_pg',
    });
    expect(result.pgFallbackToDb).toEqual({
      platform: 'postgresql',
      host: 'shared.internal',
      port: 5439,
      database: 'shared_forms',
      user: 'shared_user',
      password: 'shared_pw',
      schemaName: '__mj',
    });
    expect(result.pgPreservesPasswordWhitespace.password).toBe(' lead-and-trail ');

    for (const [label, err] of Object.entries(result.invalidPortErrors)) {
      expect(err.message, `Expected explicit error for invalid port case '${label}'`).toMatch(/Invalid port value/);
    }
  });

  it('connect() defaults to SQL Server (mssql) when DB_PLATFORM is unset or mssql', () => {
    for (const platformEnv of [{}, { DB_PLATFORM: 'mssql' }]) {
      const result = runSeedProbe<ConnectDispatchResult>(`
        const loadedPackages = [];
        let mssqlCalled = false;
        let mssqlPoolOptions;
        let sqlServerSchema;
        let userCacheRefreshed = false;
        let closeCalled = false;

        const fakePool = {
          close: async () => { closeCalled = true; },
        };
        const fakeUsers = [{ Name: 'System' }];
        const fakeProvider = { kind: 'sqlserver' };

        const loadMssql = () => {
          mssqlCalled = true;
          return {
            ConnectionPool: class {
              constructor(opts) { mssqlPoolOptions = opts; }
              async connect() { return fakePool; }
            },
          };
        };

        const loadPackage = async (spec) => {
          loadedPackages.push(spec);
          if (spec === '@memberjunction/sqlserver-dataprovider') {
            return {
              SQLServerProviderConfigData: class {
                constructor(pool, schema) {
                  this.pool = pool;
                  sqlServerSchema = schema;
                }
              },
              setupSQLServerClient: async () => fakeProvider,
              UserCache: {
                Users: fakeUsers,
                Instance: {
                  Refresh: async (p) => {
                    if (p !== fakeProvider) throw new Error('Unexpected provider in UserCache.Refresh');
                    userCacheRefreshed = true;
                  },
                },
              },
            };
          }
          throw new Error('Unexpected package load: ' + spec);
        };

        const runtime = await connect({
          env: ${JSON.stringify({
            ...platformEnv,
            DB_HOST: 'mssql-host',
            DB_PORT: '1433',
            DB_DATABASE: 'forms_sql',
            DB_USERNAME: 'sa',
            DB_PASSWORD: 'pw',
          })},
          loadPackage,
          loadMssql,
        });
        await runtime.close();

        console.log(JSON.stringify({
          platform: runtime.platform,
          loadedPackages,
          mssqlCalled,
          mssqlPoolOptions: {
            server: mssqlPoolOptions?.server,
            port: mssqlPoolOptions?.port,
            database: mssqlPoolOptions?.database,
            user: mssqlPoolOptions?.user,
            password: mssqlPoolOptions?.password,
          },
          sqlServerSchema,
          setProviderCalled: false,
          userCacheRefreshed,
          closeCalled,
          usersCount: runtime.users.length,
        }));
      `);

      expect(result.platform).toBe('sqlserver');
      expect(result.mssqlCalled).toBe(true);
      expect(result.mssqlPoolOptions).toEqual({
        server: 'mssql-host',
        port: 1433,
        database: 'forms_sql',
        user: 'sa',
        password: 'pw',
      });
      expect(result.sqlServerSchema).toBe('__mj');
      expect(result.userCacheRefreshed).toBe(true);
      expect(result.closeCalled).toBe(true);
      expect(result.usersCount).toBe(1);
      expect(result.loadedPackages).not.toContain('@memberjunction/postgresql-dataprovider');
    }
  });

  it('connect() dispatches to PostgreSQLDataProvider using PG_* with DB_* fallback when DB_PLATFORM is postgresql/postgres/pg', () => {
    const result = runSeedProbe<ConnectDispatchResult>(`
      const loadedPackages = [];
      let mssqlCalled = false;
      let pgConfigData;
      let setProviderCalled = false;
      let userCacheRefreshed = false;
      let closeCalled = false;

      const fakePgPool = {
        end: async () => { closeCalled = true; },
      };
      const fakeUsers = [{ Name: 'System' }, { Name: 'Claire Dubois' }];
      let createdProvider;

      const loadMssql = () => {
        mssqlCalled = true;
        throw new Error('mssql must not be loaded for PostgreSQL');
      };

      const loadPackage = async (spec) => {
        loadedPackages.push(spec);
        if (spec === '@memberjunction/postgresql-dataprovider') {
          return {
            PostgreSQLProviderConfigData: class {
              constructor(conn, schemaName) {
                pgConfigData = { conn, schemaName };
              }
            },
            PostgreSQLDataProvider: class {
              constructor() {
                this.DatabaseConnection = fakePgPool;
                createdProvider = this;
              }
              async Config(cfg) {
                return Boolean(cfg && pgConfigData);
              }
            },
          };
        }
        if (spec === '@memberjunction/core') {
          return {
            SetProvider: (p) => {
              if (p !== createdProvider) throw new Error('Unexpected provider in SetProvider');
              setProviderCalled = true;
            },
          };
        }
        if (spec === '@memberjunction/generic-database-provider') {
          return {
            UserCache: {
              Users: fakeUsers,
              Instance: {
                Refresh: async (p) => {
                  if (p !== createdProvider) throw new Error('Unexpected provider in UserCache.Refresh');
                  userCacheRefreshed = true;
                },
              },
            },
          };
        }
        throw new Error('Unexpected package load: ' + spec);
      };

      const runtime = await connect({
        env: {
          DB_PLATFORM: 'postgresql',
          PG_HOST: 'pg.host',
          PG_DATABASE: 'forms_pg',
          DB_PORT: '5437',
          DB_USERNAME: 'fallback_user',
          PG_PASSWORD: 'pg_secret',
          MJ_CORE_SCHEMA: '__mj_custom',
        },
        loadPackage,
        loadMssql,
      });
      await runtime.close();

      console.log(JSON.stringify({
        platform: runtime.platform,
        loadedPackages,
        mssqlCalled,
        pgConfigData,
        setProviderCalled,
        userCacheRefreshed,
        closeCalled,
        usersCount: runtime.users.length,
      }));
    `);

    expect(result.platform).toBe('postgresql');
    expect(result.mssqlCalled).toBe(false);
    expect(result.pgConfigData).toEqual({
      conn: {
        Host: 'pg.host',
        Port: 5437,
        Database: 'forms_pg',
        User: 'fallback_user',
        Password: 'pg_secret',
        MaxConnections: 10,
        MinConnections: 1,
        StatementTimeoutMs: 60_000,
        MJCoreSchemaName: '__mj_custom',
      },
      schemaName: '__mj_custom',
    });
    expect(result.setProviderCalled).toBe(true);
    expect(result.userCacheRefreshed).toBe(true);
    expect(result.closeCalled).toBe(true);
    expect(result.usersCount).toBe(2);
    expect(result.loadedPackages).not.toContain('@memberjunction/sqlserver-dataprovider');
  });

  it('connect() throws explicitly when PostgreSQLDataProvider.Config returns false', () => {
    const result = runSeedProbe<ConnectFailureResult>(`
      const loadedPackages = [];
      let mssqlCalled = false;
      try {
        await connect({
          env: { DB_PLATFORM: 'pg', PG_DATABASE: 'forms_pg' },
          loadMssql: () => { mssqlCalled = true; throw new Error('unexpected mssql'); },
          loadPackage: async (spec) => {
            loadedPackages.push(spec);
            if (spec === '@memberjunction/postgresql-dataprovider') {
              return {
                PostgreSQLProviderConfigData: class {},
                PostgreSQLDataProvider: class {
                  async Config() { return false; }
                },
              };
            }
            if (spec === '@memberjunction/core') return { SetProvider: () => {} };
            if (spec === '@memberjunction/generic-database-provider') {
              return { UserCache: { Users: [], Instance: { Refresh: async () => {} } } };
            }
            throw new Error('Unexpected package load: ' + spec);
          },
        });
        throw new Error('Expected connect() to throw');
      } catch (err) {
        console.log(JSON.stringify({
          errorMessage: err instanceof Error ? err.message : String(err),
          loadedPackages,
          mssqlCalled,
        }));
      }
    `);

    expect(result.errorMessage).toMatch(/PostgreSQLDataProvider\.Config failed/);
    expect(result.mssqlCalled).toBe(false);
  });

  it('connect() rejects an unrecognized DB_PLATFORM before loading any driver', () => {
    const result = runSeedProbe<ConnectFailureResult>(`
      const loadedPackages = [];
      let mssqlCalled = false;
      try {
        await connect({
          env: { DB_PLATFORM: 'mysql' },
          loadMssql: () => { mssqlCalled = true; throw new Error('should not load mssql'); },
          loadPackage: async (spec) => { loadedPackages.push(spec); throw new Error('should not load ' + spec); },
        });
        throw new Error('Expected connect() to reject mysql');
      } catch (err) {
        console.log(JSON.stringify({
          errorMessage: err instanceof Error ? err.message : String(err),
          loadedPackages,
          mssqlCalled,
        }));
      }
    `);

    expect(result.errorMessage).toMatch(/Unsupported DB_PLATFORM value 'mysql'/);
    expect(result.loadedPackages).toEqual([]);
    expect(result.mssqlCalled).toBe(false);
  });

  it('connect() with DB_PLATFORM=postgresql and the real loadPackage fails with a provider/connection error, not package resolution', () => {
    const script = [
      `import { createServer } from 'node:net';`,
      `import { connect } from ${JSON.stringify(SEED_SCRIPT_URL)};`,
      `const server = createServer();`,
      `await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve); });`,
      `const addr = server.address();`,
      `if (!addr || typeof addr === 'string') throw new Error('Expected TCP address');`,
      `const closedPort = addr.port;`,
      `await new Promise((resolve, reject) => { server.close((err) => (err ? reject(err) : resolve())); });`,
      `try {`,
      `  await connect({`,
      `    env: {`,
      `      DB_PLATFORM: 'postgresql',`,
      `      PG_HOST: '127.0.0.1',`,
      `      PG_PORT: String(closedPort),`,
      `      PG_DATABASE: 'forms_unreachable',`,
      `      PG_USERNAME: 'postgres',`,
      `      PG_PASSWORD: 'invalid',`,
      `    },`,
      `    loadMssql: () => { throw new Error('mssql must not be loaded for PostgreSQL'); },`,
      `  });`,
      `  throw new Error('Expected connect() to fail against unreachable port ' + closedPort);`,
      `} catch (err) {`,
      `  console.log(JSON.stringify({`,
      `    errorMessage: err instanceof Error ? err.message : String(err),`,
      `    closedPort,`,
      `  }));`,
      `}`,
    ].join('\n');

    const child = spawnSync(process.execPath, ['--input-type=module', '-e', script], {
      cwd: REPO_ROOT,
      encoding: 'utf8',
      timeout: 20_000,
    });

    expect(child.error).toBeUndefined();
    expect(child.status, `Probe exited with ${child.status}: ${child.stderr}`).toBe(0);

    const parsed = JSON.parse(child.stdout) as { errorMessage: string; closedPort: number };
    expect(parsed.errorMessage).not.toMatch(/Could not resolve package|ERR_MODULE_NOT_FOUND|Cannot find package/i);
    expect(parsed.errorMessage).not.toMatch(/mssql must not be loaded/i);
    expect(parsed.errorMessage).toMatch(/PostgreSQLDataProvider\.Config failed|ECONNREFUSED|connect/i);
    expect(child.stderr).toMatch(/PostgreSQLDataProvider\.Config failed|ECONNREFUSED/i);
  }, 25_000);

  it('keeps ExtraFilter clauses dialect-neutral (source smoke check)', () => {
    const source = readFileSync(SEED_SCRIPT_PATH, 'utf8');
    const filters = Array.from(
      source.matchAll(/ExtraFilter:\s*(`[^`]*`|"[^"]*"|'[^']*')/g),
      (match) => match[1],
    );
    expect(filters.length).toBeGreaterThan(0);

    for (const filter of filters) {
      expect(filter, `T-SQL TOP found in ${filter}`).not.toMatch(/\bTOP\s+\d+/i);
      expect(filter, `Bracket-quoted identifier found in ${filter}`).not.toMatch(/\[[A-Za-z_][^\]]*\]/);
      expect(filter, `T-SQL GETDATE() found in ${filter}`).not.toMatch(/\bGETDATE\s*\(/i);
      expect(filter, `T-SQL ISNULL() found in ${filter}`).not.toMatch(/\bISNULL\s*\(/i);
    }
  });
});
