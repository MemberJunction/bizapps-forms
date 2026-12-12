/**
 * Version pinning end to end — identified-respondents plan Task A3: a response stays on the version it started under.
 *
 * Starts two responses on the current version — a public-link tab's draft and a recipient's draft
 * through their personal link — then REPUBLISHES the form (`Forms.PublishForm`, as an author would)
 * and checks, against the database:
 *   - the public tab, still open on the old version, keeps saving its own draft, and the row stays
 *     on the old version;
 *   - a fresh session is served the new version, and naming the old one without a draft is refused;
 *   - the recipient opening their link on a second device is shown the OLD version's snapshot with
 *     their answers, and their final submit seals the row on the old version. (The OnComplete event
 *     stores no version of its own; the payload's version is pinned by `save-version-pinning.spec.ts`.)
 *
 * Seeds (dev DB only, deleted at the end whatever happened): one recipient on the chosen link and a
 * personal invite for it, minted as `recipient-path.mjs` mints them. The republished version is NOT
 * rolled back — it is an ordinary publish of the unchanged form.
 *
 * Needs: a running MJAPI with the Forms respondent host, `MJ_API_KEY` (the host's system key, for the
 * republish), and a published link whose public invite exists.
 *
 * Run:  set -a && . ./.env && set +a && node smoke/version-pin-path.mjs [slug]
 */
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { sql, requireDbEnv } from './lib/sqlcmd.mjs';
import { redeemHostPage } from './lib/host-page.mjs';
import { buildAnswers, resolveFormId, resolveQuestions, resolveSlug } from './lib/fixture.mjs';
import { firstSaveError, getRespondentForm, republishForm, saveResponse } from './lib/operations.mjs';
import { smokeBaseUrl } from './lib/target.mjs';

requireDbEnv('version-pin-path.mjs');
const BASE = smokeBaseUrl();
const SLUG = resolveSlug('version-pin-path.mjs');
const FORM_ID = resolveFormId(SLUG);
const QUESTIONS = resolveQuestions(FORM_ID);

let failures = 0;
const pass = (m) => console.log(`  ok    ${m}`);
const fail = (m, d) => { failures++; console.error(`  FAIL  ${m}${d ? `\n          ${d}` : ''}`); };
const check = (c, m, d) => (c ? pass(m) : fail(m, d));
const fold = (id) => String(id ?? '').trim().toLowerCase();

const RECIPIENT = randomUUID().toUpperCase();
const TOKEN = `mj_ml_${randomBytes(32).toString('hex')}`;
const hashOf = (raw) => createHash('sha256').update(raw).digest('base64url');
/** Every response this run created, so cleanup removes exactly those. */
const created = new Set();

const versionOf = (responseId) =>
  fold(sql(`SELECT ISNULL(CAST(FormVersionID AS NVARCHAR(36)), '') FROM __mj_BizAppsForms.FormResponse WHERE ID='${responseId}';`));
const statusOf = (responseId) => sql(`SELECT ISNULL(MAX(Status), '') FROM __mj_BizAppsForms.FormResponse WHERE ID='${responseId}';`);
const publishedVersion = () =>
  fold(sql(`SELECT TOP 1 CAST(ID AS NVARCHAR(36)) FROM __mj_BizAppsForms.FormVersion WHERE FormID='${FORM_ID}' AND Status='Published' ORDER BY VersionNumber DESC;`));

function seedRecipient() {
  const [distributionId, publicInviteId] = sql(
    `SELECT CAST(ID AS NVARCHAR(36)) + '|' + ISNULL(CAST(MagicLinkInviteID AS NVARCHAR(36)), '') FROM __mj_BizAppsForms.FormDistribution WHERE Slug='${SLUG}';`,
  ).split('|');
  if (!publicInviteId) {
    throw new Error(`link "${SLUG}" holds no public invite to copy the respondent role from; open it in the builder first.`);
  }
  const recipientResourceTypeId = sql(
    `SELECT TOP 1 CAST(rt.ID AS NVARCHAR(36)) FROM __mj.ResourceType rt
     JOIN __mj.Entity e ON e.ID = rt.EntityID
     WHERE e.Name = 'MJ_BizApps_Forms: Form Distribution Recipients';`,
  );
  if (!recipientResourceTypeId) {
    throw new Error(`no __mj.ResourceType row found for 'MJ_BizApps_Forms: Form Distribution Recipients'; apply Forms' latest migrations first.`);
  }
  sql(`INSERT INTO __mj_BizAppsForms.FormDistributionRecipient (ID, FormDistributionID, Email, Status)
       VALUES ('${RECIPIENT}', '${distributionId}', 'version-pin-smoke-${RECIPIENT.slice(0, 8)}@example.test', 'Invited');
       INSERT INTO __mj.MagicLinkInvite (ID, TokenHash, ApplicationID, RoleID, ExpiresAt, MaxUses, UseCount, CreatedByUserID, Status, IdentityMode, Kind, ResourceTypeID, ResourceID)
       SELECT NEWID(), '${hashOf(TOKEN)}', ApplicationID, RoleID, '9999-12-31', 1000, 0, CreatedByUserID, 'Active', IdentityMode, Kind, '${recipientResourceTypeId}', '${RECIPIENT.toLowerCase()}'
       FROM __mj.MagicLinkInvite WHERE ID='${publicInviteId}';`);
}

function cleanup() {
  const linked = sql(`SELECT ISNULL(CAST(FormResponseID AS NVARCHAR(36)), '') FROM __mj_BizAppsForms.FormDistributionRecipient WHERE ID='${RECIPIENT}';`);
  if (linked) {
    created.add(linked);
  }
  sql(`DELETE FROM __mj.MagicLinkRedemption WHERE InviteID IN (SELECT ID FROM __mj.MagicLinkInvite WHERE ResourceID='${RECIPIENT.toLowerCase()}');
       DELETE FROM __mj.MagicLinkInvite WHERE ResourceID='${RECIPIENT.toLowerCase()}';
       DELETE FROM __mj_BizAppsForms.FormDistributionRecipient WHERE ID='${RECIPIENT}';`);
  for (const r of created) {
    sql(`DELETE FROM __mj_BizAppsForms.FormAutomationRun WHERE FormResponseID='${r}';
         DELETE FROM __mj_BizAppsForms.FormAutomationEvent WHERE FormResponseID='${r}';
         DELETE FROM __mj_BizAppsForms.FormResponseAnswer WHERE ResponseID='${r}';
         DELETE FROM __mj_BizAppsForms.FormResponse WHERE ID='${r}';`);
  }
}

/** GET the personal link the way a browser does; return the session token baked into the page. */
async function openPersonalLink() {
  const res = await fetch(`${BASE}/f/${encodeURIComponent(SLUG)}/i/${encodeURIComponent(TOKEN)}`);
  const html = await res.text();
  const session = res.status === 200 ? html.match(/data-token="([^"]+)"/)?.[1] : undefined;
  if (!session) {
    throw new Error(`GET /f/${SLUG}/i/<token> returned ${res.status} with no session token`);
  }
  return session;
}

/** A partial save of the first answer, under `token`, naming `versionId` and `responseId`. */
function partial(token, versionId, responseId, answers) {
  return saveResponse(BASE, token, { Slug: SLUG, FormVersionID: versionId, Mode: 'partial', ClientResponseID: responseId, Answers: answers.slice(0, 1) });
}

async function startBothResponses(answers) {
  const publicTab = (await redeemHostPage(BASE, SLUG)).token;
  const view = await getRespondentForm(BASE, publicTab, SLUG);
  const oldVersion = fold(view.formVersionId);
  const tabResponse = randomUUID();
  created.add(tabResponse);
  const tabSave = await partial(publicTab, view.formVersionId, tabResponse, answers);
  check(tabSave.output?.Success === true, 'a public-link tab saves a draft on the current version', firstSaveError(tabSave));

  const deviceOne = await openPersonalLink();
  const recipientView = await getRespondentForm(BASE, deviceOne, SLUG);
  const recipientResponse = randomUUID();
  created.add(recipientResponse);
  const recipientSave = await partial(deviceOne, recipientView.formVersionId, recipientResponse, answers);
  check(recipientSave.output?.Success === true, 'the recipient saves a draft through their personal link', firstSaveError(recipientSave));
  check(versionOf(tabResponse) === oldVersion && versionOf(recipientResponse) === oldVersion, 'both drafts are on the version that was current');
  return { publicTab, oldVersion, tabResponse, recipientResponse };
}

async function checkPublicPaths(started, newVersion, answers) {
  const { publicTab, oldVersion, tabResponse } = started;
  const again = await partial(publicTab, oldVersion, tabResponse, answers);
  check(again.output?.Success === true, 'save on a pinned older version succeeds (the tab still open on it)', firstSaveError(again));
  check(versionOf(tabResponse) === oldVersion, 'the tab\'s draft stays on the old version', versionOf(tabResponse));

  const fresh = (await redeemHostPage(BASE, SLUG)).token;
  const freshView = await getRespondentForm(BASE, fresh, SLUG);
  check(fold(freshView.formVersionId) === newVersion, 'a fresh session is served the new version', freshView.formVersionId);
  const stranger = randomUUID();
  created.add(stranger);
  const refused = await partial(fresh, oldVersion, stranger, answers);
  check(refused.output?.Success === false && statusOf(stranger) === '', 'naming the old version with no draft on it is refused and writes nothing');
  const newcomer = randomUUID();
  created.add(newcomer);
  const first = await partial(fresh, freshView.formVersionId, newcomer, answers);
  check(first.output?.Success === true && versionOf(newcomer) === newVersion, 'a new response gets the current version', firstSaveError(first));

  const final = await saveResponse(BASE, publicTab, { Slug: SLUG, FormVersionID: oldVersion, Mode: 'final', ClientResponseID: tabResponse, Answers: answers });
  check(final.output?.Success === true && statusOf(tabResponse) === 'Complete', 'the tab submits on the old version', firstSaveError(final));
  check(versionOf(tabResponse) === oldVersion, 'the submitted response is labelled by the old version');
}

async function checkRecipientResume(started, answers) {
  const { oldVersion, recipientResponse } = started;
  const deviceTwo = await openPersonalLink();
  const view = await getRespondentForm(BASE, deviceTwo, SLUG);
  check(fold(view.resume?.responseId) === fold(recipientResponse), 'the second device resumes the recipient\'s draft');
  check(fold(view.formVersionId) === oldVersion, 'resume renders the pinned version', view.formVersionId);
  check(fold(view.definition?.formVersionId) === oldVersion, 'the definition served is the old version\'s snapshot', view.definition?.formVersionId);

  const final = await saveResponse(BASE, deviceTwo, { Slug: SLUG, FormVersionID: view.formVersionId, Mode: 'final', ClientResponseID: randomUUID(), Answers: answers });
  check(final.output?.Success === true && statusOf(recipientResponse) === 'Complete', 'the recipient submits on the pinned version', firstSaveError(final));
  check(versionOf(recipientResponse) === oldVersion, 'the recipient\'s response stays on the old version');
}

async function run() {
  console.log(`--- version pinning on "${SLUG}" ---`);
  seedRecipient();
  const answers = buildAnswers(QUESTIONS, { email: 'version-pin-smoke@example.test', name: 'Pinned' });
  const started = await startBothResponses(answers);

  const republished = await republishForm(BASE, FORM_ID);
  const newVersion = publishedVersion();
  console.log(`  note  republished "${SLUG}" as v${republished?.VersionNumber ?? '?'}`);
  check(newVersion !== '' && newVersion !== started.oldVersion, 'the republish made a new Published version', newVersion);

  await checkPublicPaths(started, newVersion, answers);
  await checkRecipientResume(started, answers);
}

try {
  await run();
} catch (err) {
  fail('the run stopped early', err instanceof Error ? err.message : String(err));
} finally {
  cleanup();
}
console.log(failures === 0 ? '\nversion pin path: all checks passed' : `\nversion pin path: ${failures} check(s) FAILED`);
process.exit(failures === 0 ? 0 : 1);
