#!/usr/bin/env node
/**
 * Live End-to-End Integration Suite for MJ Forms (MemberJunction 6.3)
 *
 * Exercises 3 real live pillars against a running MJAPI (:4139 default) + seeded More Cheese DB + Live LLMs:
 *   1. Full Forms CRUD & Snapshot Lifecycle (Form, Page, Conditional Question, Published FormVersion,
 *      Distribution, FormResponse + Answers, GraphQL readback, and guaranteed clean teardown).
 *   2. Multi-Persona GraphQL Wire RLS & Role Isolation across Owner (Claire Dubois), UI Author
 *      (Bianca Fonseca), and restricted Form Respondent (Catarina Silva) using real signed JWTs.
 *   3. Live-LLM Chief of Staff `Forms` Skill Execution verifying grounded ICF form/distribution/
 *      automation-failure/NPS facts, real token consumption (> 0), and zero unintended mutations.
 *
 * Usage:
 *   pnpm run test:integration:live
 *   MJAPI_URL=http://localhost:4139 node test-harnesses/integration-live.mjs
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const repoRoot = resolve(__dirname, '..');

function loadEnvIfNeeded() {
  if (process.env.DB_DATABASE) return;
  for (const p of [join(repoRoot, '.env'), join(repoRoot, '..', '.env'), join(repoRoot, '..', 'MJ', '.env')]) {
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
    if (process.env.DB_DATABASE) return;
  }
}
loadEnvIfNeeded();

function resolveFromSearchPaths(specifier) {
  const bases = [
    import.meta.url,
    pathToFileURL(join(repoRoot, 'packages/Server/package.json')).href,
    pathToFileURL(join(repoRoot, 'packages/Entities/package.json')).href,
    pathToFileURL(join(repoRoot, '../MJ/packages/MJAPI/package.json')).href,
  ];
  for (const base of bases) {
    try {
      return createRequire(base).resolve(specifier);
    } catch { /* try next */ }
  }
  throw new Error(`Could not resolve package '${specifier}'`);
}

async function importPkg(specifier) {
  try {
    return await import(specifier);
  } catch {
    return await import(pathToFileURL(resolveFromSearchPaths(specifier)).href);
  }
}

const args = process.argv.slice(2);
const argVal = (flag) => {
  const i = args.indexOf(flag);
  return i >= 0 && i + 1 < args.length ? args[i + 1] : null;
};
const summaryDir = argVal('--summary-dir');
const skipLlm = args.includes('--skip-llm');

const MJAPI_URL = (process.env.MJAPI_URL ?? `http://localhost:${process.env.GRAPHQL_PORT ?? 4139}`).replace(/\/$/, '');
const coreSchema = process.env.MJ_CORE_SCHEMA || '__mj';
const presenterEmail = (process.env.MJ_DEV_AUTH_DEFAULT_EMAIL ?? 'claire.dubois@morecheese.org').trim().toLowerCase();
const AUTHOR_EMAIL = 'bianca.fonseca@morecheese.org';
const RESPONDENT_EMAIL = 'catarina.silva@morecheese.org';
const CHIEF_OF_STAFF_AGENT_ID = 'C05A8E01-4C11-4E8A-9B01-1A2B3C4D5E00';

function assert(cond, msg) {
  if (!cond) throw new Error(msg);
}

async function mintDevJwt(email) {
  const res = await fetch(`${MJAPI_URL}/auth/dev-login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email }),
  });
  const text = await res.text();
  let json;
  try {
    json = JSON.parse(text);
  } catch {
    throw new Error(`dev-login(${email}) returned non-JSON (${res.status}): ${text.slice(0, 200)}`);
  }
  const token = json.token ?? json.Token;
  if (!res.ok || !token) {
    throw new Error(`dev-login(${email}) failed (${res.status}): ${json.error ?? text.slice(0, 200)}`);
  }
  return token;
}

async function graphql(token, query, variables = {}) {
  const res = await fetch(`${MJAPI_URL}/`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({ query, variables }),
  });
  const json = await res.json();
  if (json.errors?.length) {
    const err = new Error(`GraphQL error: ${json.errors.map((e) => e.message).join('; ')}`);
    err.graphqlErrors = json.errors;
    throw err;
  }
  return json.data;
}

const PERMISSION_DENIED_RE = /permission|not authorized|unauthorized|forbidden|access denied|does not have (?:read|view|permission)|rls|denied/i;

async function gqlRunView(token, entityName, extraFilter = '', fields = [], allowDenied = false) {
  const q = `
    query RunDynamicView($input: RunDynamicViewInput!) {
      RunDynamicView(input: $input) {
        Success
        ErrorMessage
        RowCount
        Results { Data }
      }
    }
  `;
  const input = { EntityName: entityName };
  if (extraFilter) input.ExtraFilter = extraFilter;
  if (fields.length) input.Fields = fields;
  const data = await graphql(token, q, { input });
  const rv = data?.RunDynamicView;
  if (!rv || !rv.Success) {
    const errMsg = rv?.ErrorMessage ?? 'no response';
    if (allowDenied && PERMISSION_DENIED_RE.test(errMsg)) {
      return { denied: true, error: errMsg, rows: [] };
    }
    throw new Error(`RunDynamicView(${entityName}) failed: ${errMsg}`);
  }
  const rows = (rv.Results ?? []).map((r) => JSON.parse(r.Data));
  return allowDenied ? { denied: false, rows } : rows;
}

async function connectProvider() {
  const sqlProviderEntry = resolveFromSearchPaths('@memberjunction/sqlserver-dataprovider');
  const sql = createRequire(sqlProviderEntry)('mssql');
  const pool = await new sql.ConnectionPool({
    server: process.env.DB_HOST ?? 'localhost',
    port: Number(process.env.DB_PORT ?? 1433),
    database: process.env.DB_DATABASE,
    user: process.env.DB_USERNAME,
    password: process.env.DB_PASSWORD,
    options: { trustServerCertificate: true, encrypt: false },
    pool: { max: 10, min: 1 },
    requestTimeout: 60_000,
  }).connect();
  try { await importPkg('@mj-biz-apps/forms-entities'); } catch { /* optional */ }
  const { setupSQLServerClient, SQLServerProviderConfigData, UserCache } = await importPkg('@memberjunction/sqlserver-dataprovider');
  const provider = await setupSQLServerClient(new SQLServerProviderConfigData(pool, coreSchema));
  await UserCache.Instance.Refresh(provider);
  return { provider, pool, users: UserCache.Users, close: () => pool.close() };
}

const results = [];
async function runCheck(id, name, fn) {
  const started = Date.now();
  try {
    const detail = await fn();
    const ms = Date.now() - started;
    results.push({ id, name, passed: true, durationMs: ms, detail: detail ?? null });
    console.log(`  ✔ [${id}] ${name} (${ms}ms)${detail ? ` — ${detail}` : ''}`);
  } catch (err) {
    const ms = Date.now() - started;
    const msg = err instanceof Error ? err.message : String(err);
    results.push({ id, name, passed: false, durationMs: ms, error: msg });
    console.error(`  ✖ [${id}] ${name} (${ms}ms)\n      ${msg}`);
  }
}

async function main() {
  console.log(`\n=== MJ Forms Live End-to-End Integration Suite (${MJAPI_URL}) ===\n`);
  const runtime = await connectProvider();

  try {
    const { CompositeKey } = await importPkg('@memberjunction/core');
    const { buildPublishedDefinition } = await importPkg('@mj-biz-apps/forms-entities');
    const provider = runtime.provider;
    const systemUser =
      runtime.users.find((u) => u?.Name?.trim().toLowerCase() === 'system') ??
      runtime.users.find((u) => u?.Type?.trim().toLowerCase() === 'owner');
    assert(systemUser, 'System/Owner user must exist in UserCache');

    const [presenterToken, authorToken, respondentToken] = await Promise.all([
      mintDevJwt(presenterEmail),
      mintDevJwt(AUTHOR_EMAIL),
      mintDevJwt(RESPONDENT_EMAIL),
    ]);

    const loadById = async (entity, id) => entity.InnerLoad(new CompositeKey([{ FieldName: 'ID', Value: id }]));

    // =========================================================================
    // PILLAR 1: Full CRUD, Snapshot Publish, Response Submission & Clean Teardown
    // =========================================================================
    console.log('--- Pillar 1: Full Forms CRUD, Snapshot Publish & Response Lifecycle ---');
    const suffix = Date.now().toString(36).toUpperCase();
    const created = { formId: null, pageId: null, q1Id: null, q2Id: null, versionId: null, distId: null, respId: null, ansIds: [] };

    try {
      await runCheck('L1', 'Create temporary ICF form, page & conditional questions + verify GraphQL readback', async () => {
        const f = await provider.GetEntityObject('MJ_BizApps_Forms: Forms', systemUser);
        f.NewRecord();
        f.Set('Name', `ICF Live Test Intake ${suffix}`);
        f.Set('Description', 'Temporary live integration test form');
        f.Set('Status', 'Draft');
        f.Set('RenderMode', 'Scroll');
        f.Set('IsTemplate', false);
        f.Set('RequiresPublishApproval', false);
        assert(await f.Save(), `Form save failed: ${f.LatestResult?.CompleteMessage}`);
        created.formId = f.Get('ID');

        const pg = await provider.GetEntityObject('MJ_BizApps_Forms: Form Pages', systemUser);
        pg.NewRecord();
        pg.Set('FormID', created.formId);
        pg.Set('Title', 'Sensory Eligibility');
        pg.Set('DisplayOrder', 0);
        pg.Set('IsPartialSubmitPoint', false);
        assert(await pg.Save(), `FormPage save failed: ${pg.LatestResult?.CompleteMessage}`);
        created.pageId = pg.Get('ID');

        const q1 = await provider.GetEntityObject('MJ_BizApps_Forms: Form Questions', systemUser);
        q1.NewRecord();
        q1.Set('FormID', created.formId);
        q1.Set('PageID', created.pageId);
        q1.Set('QuestionType', 'YesNo');
        q1.Set('Prompt', 'Is this raw milk?');
        q1.Set('IsRequired', true);
        q1.Set('DisplayOrder', 0);
        assert(await q1.Save(), `Question 1 save failed: ${q1.LatestResult?.CompleteMessage}`);
        created.q1Id = q1.Get('ID');

        const q2 = await provider.GetEntityObject('MJ_BizApps_Forms: Form Questions', systemUser);
        q2.NewRecord();
        q2.Set('FormID', created.formId);
        q2.Set('PageID', created.pageId);
        q2.Set('QuestionType', 'Number');
        q2.Set('Prompt', 'Cave aging days');
        q2.Set('IsRequired', false);
        q2.Set('DisplayOrder', 1);
        q2.Set('ConditionalRule', JSON.stringify({ show: { all: [{ questionId: created.q1Id, op: 'equals', value: true }] } }));
        assert(await q2.Save(), `Question 2 save failed: ${q2.LatestResult?.CompleteMessage}`);
        created.q2Id = q2.Get('ID');

        const gqlForms = await gqlRunView(presenterToken, 'MJ_BizApps_Forms: Forms', `ID = '${created.formId}'`, ['ID', 'Name', 'Status']);
        assert(gqlForms.length === 1 && gqlForms[0].Name === `ICF Live Test Intake ${suffix}`, 'GraphQL readback mismatch');
        return `formId=${created.formId.slice(0, 8)}, 2 questions (1 conditional)`;
      });

      await runCheck('L2', 'Publish immutable FormVersion snapshot, create active Distribution & submit Response', async () => {
        const v = await provider.GetEntityObject('MJ_BizApps_Forms: Form Versions', systemUser);
        v.NewRecord();
        v.Set('FormID', created.formId);
        v.Set('VersionNumber', 1);
        v.Set('Status', 'Published');
        v.Set('PublishedAt', new Date());
        const snap = buildPublishedDefinition(
          {
            form: { ID: created.formId, Name: `ICF Live Test Intake ${suffix}`, Description: 'Temp', RenderMode: 'Scroll', Settings: '{}' },
            pages: [{
              entity: { ID: created.pageId, Title: 'Sensory Eligibility', Description: null, DisplayOrder: 0, IsPartialSubmitPoint: false, ConditionalRule: null },
              questions: [
                { entity: { ID: created.q1Id, QuestionType: 'YesNo', Prompt: 'Is this raw milk?', HelpText: null, IsRequired: true, DisplayOrder: 0, ConditionalRule: null, ValidationRule: null, ScoringConfig: null, Settings: null }, options: [] },
                { entity: { ID: created.q2Id, QuestionType: 'Number', Prompt: 'Cave aging days', HelpText: null, IsRequired: false, DisplayOrder: 1, ConditionalRule: JSON.stringify({ show: { all: [{ questionId: created.q1Id, op: 'equals', value: true }] } }), ValidationRule: null, ScoringConfig: null, Settings: null }, options: [] },
              ],
            }],
            screens: [],
          },
          undefined,
          '00000000-0000-0000-0000-000000000000',
          [],
        );
        v.Set('DefinitionSnapshot', JSON.stringify(snap));
        assert(await v.Save(), `FormVersion save failed: ${v.LatestResult?.CompleteMessage}`);
        created.versionId = v.Get('ID');

        const d = await provider.GetEntityObject('MJ_BizApps_Forms: Form Distributions', systemUser);
        d.NewRecord();
        d.Set('FormID', created.formId);
        d.Set('Name', `Live Test Link ${suffix}`);
        d.Set('Slug', `icf-live-test-${suffix.toLowerCase()}`);
        d.Set('ChannelType', 'PublicLink');
        d.Set('Status', 'Active');
        d.Set('MaxResponses', 10);
        d.Set('ResponseCount', 1);
        d.Set('CaptchaRequired', false);
        d.Set('IsActive', true);
        d.Set('AllowDeviceResume', true);
        assert(await d.Save(), `Distribution save failed: ${d.LatestResult?.CompleteMessage}`);
        created.distId = d.Get('ID');

        const r = await provider.GetEntityObject('MJ_BizApps_Forms: Form Responses', systemUser);
        r.NewRecord();
        r.Set('FormID', created.formId);
        r.Set('FormVersionID', created.versionId);
        r.Set('FormDistributionID', created.distId);
        r.Set('Status', 'Complete');
        r.Set('StartedAt', new Date());
        r.Set('SubmittedAt', new Date());
        assert(await r.Save(), `Response save failed: ${r.LatestResult?.CompleteMessage}`);
        created.respId = r.Get('ID');

        const a1 = await provider.GetEntityObject('MJ_BizApps_Forms: Form Response Answers', systemUser);
        a1.NewRecord();
        a1.Set('ResponseID', created.respId);
        a1.Set('QuestionID', created.q1Id);
        a1.Set('BooleanValue', true);
        assert(await a1.Save(), `Answer 1 save failed: ${a1.LatestResult?.CompleteMessage}`);
        created.ansIds.push(a1.Get('ID'));

        const a2 = await provider.GetEntityObject('MJ_BizApps_Forms: Form Response Answers', systemUser);
        a2.NewRecord();
        a2.Set('ResponseID', created.respId);
        a2.Set('QuestionID', created.q2Id);
        a2.Set('NumericValue', 180);
        assert(await a2.Save(), `Answer 2 save failed: ${a2.LatestResult?.CompleteMessage}`);
        created.ansIds.push(a2.Get('ID'));

        const gqlResp = await gqlRunView(presenterToken, 'MJ_BizApps_Forms: Form Response Answers', `ResponseID = '${created.respId}'`, ['ID', 'BooleanValue', 'NumericValue']);
        assert(gqlResp.length === 2, `Expected 2 answers over GraphQL, got ${gqlResp.length}`);
        return `versionId=${created.versionId.slice(0, 8)}, 2 answers persisted & verified`;
      });
    } finally {
      await runCheck('L3', 'Clean teardown of temporary live integration records', async () => {
        for (const aid of created.ansIds) {
          const e = await provider.GetEntityObject('MJ_BizApps_Forms: Form Response Answers', systemUser);
          if (await loadById(e, aid)) await e.Delete();
        }
        if (created.respId) {
          const e = await provider.GetEntityObject('MJ_BizApps_Forms: Form Responses', systemUser);
          if (await loadById(e, created.respId)) await e.Delete();
        }
        if (created.distId) {
          const e = await provider.GetEntityObject('MJ_BizApps_Forms: Form Distributions', systemUser);
          if (await loadById(e, created.distId)) await e.Delete();
        }
        if (created.versionId) {
          const e = await provider.GetEntityObject('MJ_BizApps_Forms: Form Versions', systemUser);
          if (await loadById(e, created.versionId)) await e.Delete();
        }
        for (const qid of [created.q2Id, created.q1Id].filter(Boolean)) {
          const e = await provider.GetEntityObject('MJ_BizApps_Forms: Form Questions', systemUser);
          if (await loadById(e, qid)) await e.Delete();
        }
        if (created.pageId) {
          const e = await provider.GetEntityObject('MJ_BizApps_Forms: Form Pages', systemUser);
          if (await loadById(e, created.pageId)) await e.Delete();
        }
        if (created.formId) {
          // Delete any auto-created default FormScreen rows first
          const screens = await gqlRunView(presenterToken, 'MJ_BizApps_Forms: Form Screens', `FormID = '${created.formId}'`, ['ID']);
          for (const sc of screens) {
            const se = await provider.GetEntityObject('MJ_BizApps_Forms: Form Screens', systemUser);
            if (await loadById(se, sc.ID)) await se.Delete();
          }
          const e = await provider.GetEntityObject('MJ_BizApps_Forms: Forms', systemUser);
          if (await loadById(e, created.formId)) await e.Delete();
        }
        return 'All temporary test records deleted cleanly';
      });
    }

    // =========================================================================
    // PILLAR 2: Multi-Persona GraphQL Wire RLS & Permissions Isolation (:4139)
    // =========================================================================
    console.log('\n--- Pillar 2: Multi-Persona GraphQL Wire RLS & Role Isolation (:4139) ---');

    await runCheck('R1', 'Owner (Claire Dubois) sees all 5 ICF forms, 7 distributions, 28 responses & automation runs', async () => {
      const [forms, dists, resps, runs] = await Promise.all([
        gqlRunView(presenterToken, 'MJ_BizApps_Forms: Forms', "Name LIKE '%Cheese%' OR Name LIKE '%Dairy%' OR Name LIKE '%Raw-Milk%' OR Name LIKE '%Affineur%'", ['ID', 'Name', 'Status']),
        gqlRunView(presenterToken, 'MJ_BizApps_Forms: Form Distributions', '', ['ID', 'Name', 'Status', 'ResponseCount', 'MaxResponses']),
        gqlRunView(presenterToken, 'MJ_BizApps_Forms: Form Responses', '', ['ID', 'Status']),
        gqlRunView(presenterToken, 'MJ_BizApps_Forms: Form Automation Runs', '', ['ID', 'Status']),
      ]);
      assert(forms.length >= 5, `Expected >= 5 ICF forms, got ${forms.length}`);
      assert(dists.length >= 7, `Expected >= 7 distributions, got ${dists.length}`);
      assert(resps.length >= 28, `Expected >= 28 responses, got ${resps.length}`);
      const failedRuns = runs.filter((r) => r.Status === 'Failed');
      assert(failedRuns.length >= 1, 'Expected >= 1 Failed automation run for triage');
      return `${forms.length} forms, ${dists.length} distributions, ${resps.length} responses, ${failedRuns.length} failed run(s)`;
    });

    await runCheck('R2', 'Internal UI Author (Bianca Fonseca) reads seeded ICF forms over GraphQL wire', async () => {
      const forms = await gqlRunView(authorToken, 'MJ_BizApps_Forms: Forms', '', ['ID', 'Name', 'Status']);
      assert(forms.length >= 5, `Expected UI author to see >= 5 ICF forms, got ${forms.length}`);
      return `Bianca sees ${forms.length} forms cleanly under UI role`;
    });

    await runCheck('R3', 'Restricted Form Respondent (Catarina Silva) sees 0 other respondents responses, answers, automations & bindings (with positive control)', async () => {
      // Positive control: presenter sees >0 rows of these entities, and respondent's JWT is valid against MJAPI.
      const [ownerResps, ownerAnswers, ownerAutos, ownerBindings] = await Promise.all([
        gqlRunView(presenterToken, 'MJ_BizApps_Forms: Form Responses', '', ['ID']),
        gqlRunView(presenterToken, 'MJ_BizApps_Forms: Form Response Answers', '', ['ID']),
        gqlRunView(presenterToken, 'MJ_BizApps_Forms: Form Automations', '', ['ID']),
        gqlRunView(presenterToken, 'MJ_BizApps_Forms: Form Entity Bindings', '', ['ID']),
      ]);
      assert(ownerResps.length > 0 && ownerAnswers.length > 0, 'Positive control failed: presenter must see >0 Form Responses and Answers');
      assert(ownerAutos.length > 0 && ownerBindings.length > 0, 'Positive control failed: presenter must see >0 Automations and Entity Bindings');

      const currentUserData = await graphql(respondentToken, '{ CurrentUser { ID Email } }');
      assert(
        currentUserData?.CurrentUser?.Email?.toLowerCase() === RESPONDENT_EMAIL,
        `Positive control failed: respondent JWT did not resolve to ${RESPONDENT_EMAIL}`,
      );

      const [resps, answers, autos, bindings] = await Promise.all([
        gqlRunView(respondentToken, 'MJ_BizApps_Forms: Form Responses', '', ['ID', 'Status'], true),
        gqlRunView(respondentToken, 'MJ_BizApps_Forms: Form Response Answers', '', ['ID', 'TextValue'], true),
        gqlRunView(respondentToken, 'MJ_BizApps_Forms: Form Automations', '', ['ID', 'Name'], true),
        gqlRunView(respondentToken, 'MJ_BizApps_Forms: Form Entity Bindings', '', ['ID', 'Name'], true),
      ]);
      assert(resps.denied || resps.rows.length === 0, `Form Respondent leaked ${resps.rows.length} Form Responses!`);
      assert(answers.denied || answers.rows.length === 0, `Form Respondent leaked ${answers.rows.length} Form Response Answers!`);
      assert(autos.denied || autos.rows.length === 0, `Form Respondent leaked ${autos.rows.length} Form Automations!`);
      assert(bindings.denied || bindings.rows.length === 0, `Form Respondent leaked ${bindings.rows.length} Entity Bindings!`);
      const mode = (r) => (r.denied ? 'denied' : '0-rows');
      return `positive-control(owner=${ownerResps.length}/${ownerAnswers.length}/${ownerAutos.length}/${ownerBindings.length}); respondent=${mode(resps)}/${mode(answers)}/${mode(autos)}/${mode(bindings)}`;
    });

    // =========================================================================
    // PILLAR 3: Live-LLM Chief of Staff `Forms` Skill Execution
    // =========================================================================
    console.log('\n--- Pillar 3: Live-LLM Chief of Staff Forms Skill Execution (:4139) ---');

    if (skipLlm) {
      console.log('  ⊘ [AI1] Skipped (--skip-llm)');
    } else {
      await runCheck('AI1', 'Live-LLM Chief of Staff executes Forms skill with grounded ICF summary & zero mutations', async () => {
        const beforeForms = await gqlRunView(presenterToken, 'MJ_BizApps_Forms: Forms', '', ['ID']);
        const beforeResps = await gqlRunView(presenterToken, 'MJ_BizApps_Forms: Form Responses', '', ['ID']);

        const promptText =
          'Give me a concise executive digest inline in markdown bullets (not an external artifact) of our International Cheese Federation MJ Forms portfolio: list the exact form names, flag any distribution approaching MaxResponses (citing its ResponseCount/MaxResponses), report any Failed automation runs with the error message, and note any Draft form requiring publish approval. Do NOT create or modify any records.';

        const runMutation = `
          mutation RunCoS($agentId: String!, $messages: String!, $sessionId: String!) {
            RunAIAgent(agentId: $agentId, messages: $messages, sessionId: $sessionId) {
              success
              errorMessage
              result
            }
          }
        `;
        let out = null;
        for (let attempt = 1; attempt <= 2; attempt++) {
          const data = await graphql(presenterToken, runMutation, {
            agentId: CHIEF_OF_STAFF_AGENT_ID,
            messages: JSON.stringify([{ role: 'user', content: promptText }]),
            sessionId: `icf-forms-live-integ-${Date.now()}-${attempt}`,
          });
          out = data?.RunAIAgent;
          if (out && out.success) break;
        }
        assert(out && out.success, `RunAIAgent(Chief of Staff) failed: ${out?.errorMessage ?? JSON.stringify(out)}`);
        const parsed = typeof out.result === 'string' ? JSON.parse(out.result) : out.result;
        const primaryText = String(
          parsed?.payload?.message ??
          parsed?.message ??
          parsed?.agentRun?.Message ??
          parsed?.finalStep?.response ??
          '',
        );
        const responseText = `${primaryText}\n${JSON.stringify(parsed?.payload ?? '')}`;
        assert(responseText.length > 80, `Expected substantive answer, got ${responseText.length} chars`);

        const hits = {
          worldCheeseAwards: /world cheese awards|entry intake/i.test(responseText),
          dairyCensusOrCongress: /dairy census|world cheese congress|geneva/i.test(responseText),
          quotaOrDistribution: /10\s*\/\s*12|12|approaching|maxresponses|quota|exhibitor portal/i.test(responseText),
          failedOrApproval: /failed|503|cold-chain|raw-milk|publish approval|self-audit|inreview/i.test(responseText),
        };
        const hitCount = Object.values(hits).filter(Boolean).length;
        assert(hitCount >= 3, `Expected >=3 grounded ICF Forms facts (${JSON.stringify(hits)}), got:\n${responseText.slice(0, 600)}`);

        const recentRuns = await gqlRunView(
          presenterToken,
          'MJ: AI Agent Runs',
          `AgentID = '${CHIEF_OF_STAFF_AGENT_ID}'`,
          ['ID', 'Status', 'TotalTokensUsed'],
        );
        const latestRun = recentRuns[recentRuns.length - 1];
        const tokens = Number(latestRun?.TotalTokensUsed ?? 0);
        assert(tokens > 0, `Expected real LLM tokens > 0, got ${tokens}`);

        const afterForms = await gqlRunView(presenterToken, 'MJ_BizApps_Forms: Forms', '', ['ID']);
        const afterResps = await gqlRunView(presenterToken, 'MJ_BizApps_Forms: Form Responses', '', ['ID']);
        assert(beforeForms.length === afterForms.length && beforeResps.length === afterResps.length, 'Read-only digest must produce ZERO mutations');

        return `tokens=${tokens}, grounded=${hitCount}/4 (${Object.keys(hits).filter((k) => hits[k]).join(',')}), 0 mutations`;
      });
    }
  } finally {
    await new Promise((r) => setTimeout(r, 250));
    await runtime.close();
  }

  const passed = results.filter((r) => r.passed).length;
  const failed = results.filter((r) => !r.passed).length;
  console.log(`\n${failed === 0 ? 'PASS' : 'FAIL'} — ${passed} passed, ${failed} failed\n`);
  if (summaryDir) {
    mkdirSync(summaryDir, { recursive: true });
    writeFileSync(join(summaryDir, 'integration-live-summary.json'), JSON.stringify({ mjapiUrl: MJAPI_URL, passed, failed, checks: results }, null, 2));
  }
  process.exit(failed === 0 ? 0 : 1);
}

main().catch((err) => {
  console.error('[LiveIntegration] FATAL:', err);
  process.exit(1);
});
