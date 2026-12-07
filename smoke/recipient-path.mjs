/**
 * Personal (recipient) links end to end — identified-respondents plan Task A2.
 *
 * Drives the real surface a recipient uses: `GET /f/:slug/i/:token` redeems THEIR invite (scoped to
 * a `FormDistributionRecipient` row), the widget's `Forms.GetRespondentForm` marks them Opened, the
 * first save links a response to the recipient, and a SECOND device opening the same link resumes
 * that response — its own minted client id is folded onto it. A second recipient's session sees none
 * of it. Every assertion reads the database, not just the API's answer.
 *
 * Seeds (dev DB only, deleted at the end whatever happened): two recipients on the chosen link and a
 * personal invite for each, minted the way core's `CreateInvite` stores one (only the SHA-256
 * base64url hash of the raw token is persisted). The invite copies Application / Role / identity mode
 * from the link's own public invite, so it provisions exactly the respondent the public link does.
 *
 * Needs: a running MJAPI with the Forms respondent host, and a published link whose public invite
 * exists (any Active link made by "Create a share link"). Recipients only need a distribution row, so
 * the chosen link need not be an Email one.
 *
 * Run:  set -a && . ./.env && set +a && node smoke/recipient-path.mjs [slug]
 */
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { sql, requireDbEnv } from './lib/sqlcmd.mjs';
import { buildAnswers, resolveFormId, resolveQuestions, resolveSlug } from './lib/fixture.mjs';
import { firstSaveError, getRespondentForm, saveResponse } from './lib/operations.mjs';
import { smokeBaseUrl } from './lib/target.mjs';

requireDbEnv('recipient-path.mjs');
const BASE = smokeBaseUrl();
const SLUG = resolveSlug('recipient-path.mjs');
const FORM_ID = resolveFormId(SLUG);
const QUESTIONS = resolveQuestions(FORM_ID);

let failures = 0;
const pass = (m) => console.log(`  ok    ${m}`);
const fail = (m, d) => { failures++; console.error(`  FAIL  ${m}${d ? `\n          ${d}` : ''}`); };
const check = (c, m, d) => (c ? pass(m) : fail(m, d));
const fold = (id) => String(id ?? '').trim().toLowerCase();

const RECIPIENT_A = randomUUID().toUpperCase();
const RECIPIENT_B = randomUUID().toUpperCase();
const TOKEN_A = `mj_ml_${randomBytes(32).toString('hex')}`;
const TOKEN_B = `mj_ml_${randomBytes(32).toString('hex')}`;
const hashOf = (raw) => createHash('sha256').update(raw).digest('base64url');

function recipientRow(id) {
  const [status, opened, response] = sql(
    `SELECT Status + '|' + CASE WHEN OpenedAt IS NULL THEN 'null' ELSE 'set' END + '|' + ISNULL(CAST(FormResponseID AS NVARCHAR(36)), '')
     FROM __mj_BizAppsForms.FormDistributionRecipient WHERE ID='${id}';`,
  ).split('|');
  return { status, opened, response };
}

function seed() {
  const dist = sql(`SELECT CAST(ID AS NVARCHAR(36)) + '|' + ISNULL(CAST(MagicLinkInviteID AS NVARCHAR(36)), '') FROM __mj_BizAppsForms.FormDistribution WHERE Slug='${SLUG}';`);
  const [distributionId, publicInviteId] = dist.split('|');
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
  for (const [id, token, email] of [[RECIPIENT_A, TOKEN_A, 'a'], [RECIPIENT_B, TOKEN_B, 'b']]) {
    sql(`INSERT INTO __mj_BizAppsForms.FormDistributionRecipient (ID, FormDistributionID, Email, Status)
         VALUES ('${id}', '${distributionId}', 'recipient-smoke-${email}-${id.slice(0, 8)}@example.test', 'Invited');
         INSERT INTO __mj.MagicLinkInvite (ID, TokenHash, ApplicationID, RoleID, ExpiresAt, MaxUses, UseCount, CreatedByUserID, Status, IdentityMode, Kind, ResourceTypeID, ResourceID)
         SELECT NEWID(), '${hashOf(token)}', ApplicationID, RoleID, '9999-12-31', 1000, 0, CreatedByUserID, 'Active', IdentityMode, Kind, '${recipientResourceTypeId}', '${id.toLowerCase()}'
         FROM __mj.MagicLinkInvite WHERE ID='${publicInviteId}';`);
  }
  return distributionId;
}

function cleanup() {
  const responses = [RECIPIENT_A, RECIPIENT_B]
    .map((id) => sql(`SELECT ISNULL(CAST(FormResponseID AS NVARCHAR(36)), '') FROM __mj_BizAppsForms.FormDistributionRecipient WHERE ID='${id}';`))
    .filter(Boolean);
  const ids = [RECIPIENT_A, RECIPIENT_B].map((id) => `'${id.toLowerCase()}'`).join(',');
  sql(`DELETE FROM __mj.MagicLinkRedemption WHERE InviteID IN (SELECT ID FROM __mj.MagicLinkInvite WHERE ResourceID IN (${ids}));
       DELETE FROM __mj.MagicLinkInvite WHERE ResourceID IN (${ids});
       DELETE FROM __mj_BizAppsForms.FormDistributionRecipient WHERE ID IN ('${RECIPIENT_A}','${RECIPIENT_B}');`);
  for (const r of responses) {
    sql(`DELETE FROM __mj_BizAppsForms.FormAutomationRun WHERE FormResponseID='${r}';
         DELETE FROM __mj_BizAppsForms.FormAutomationEvent WHERE FormResponseID='${r}';
         DELETE FROM __mj_BizAppsForms.FormResponseAnswer WHERE ResponseID='${r}';
         DELETE FROM __mj_BizAppsForms.FormResponse WHERE ID='${r}';`);
  }
}

/** GET the personal link the way a browser does; return the session token baked into the page. */
async function openPersonalLink(token) {
  const res = await fetch(`${BASE}/f/${encodeURIComponent(SLUG)}/i/${encodeURIComponent(token)}`);
  const html = await res.text();
  if (res.status !== 200) {
    throw new Error(`GET /f/${SLUG}/i/<token> returned ${res.status}`);
  }
  check(html.includes('data-personal-link="1"'), 'the personal page is marked as a personal link');
  const session = html.match(/data-token="([^"]+)"/)?.[1];
  if (!session) {
    throw new Error('the personal page carried no session token');
  }
  return session;
}

async function run() {
  console.log(`--- recipient path on "${SLUG}" ---`);
  seed();

  const deviceOne = await openPersonalLink(TOKEN_A);
  check(recipientRow(RECIPIENT_A).status === 'Invited', 'GET of a personal link does not mark Opened (mail scanners fetch links)');

  const first = await getRespondentForm(BASE, deviceOne, SLUG);
  const opened = recipientRow(RECIPIENT_A);
  check(opened.status === 'Opened' && opened.opened === 'set', 'loading the form marks the recipient Opened', JSON.stringify(opened));
  check(first.resume === null, 'a recipient who has not saved has nothing to resume');

  const answers = buildAnswers(QUESTIONS, { email: 'recipient-smoke@example.test', name: 'Recipient' });
  const deviceOneId = randomUUID();
  const save1 = await saveResponse(BASE, deviceOne, { Slug: SLUG, FormVersionID: first.formVersionId, Mode: 'partial', ClientResponseID: deviceOneId, Answers: answers.slice(0, 1) });
  check(save1.output?.Success === true, 'device one saves a draft', firstSaveError(save1));
  check(fold(recipientRow(RECIPIENT_A).response) === fold(deviceOneId), 'the first save links its response to the recipient');

  const deviceTwo = await openPersonalLink(TOKEN_A);
  const second = await getRespondentForm(BASE, deviceTwo, SLUG);
  check(fold(second.resume?.responseId) === fold(deviceOneId), 'recipient scope resumes the recipient\'s response on a second device');
  check((second.resume?.answers ?? []).length > 0, 'the second device receives the saved answers');

  const save2 = await saveResponse(BASE, deviceTwo, { Slug: SLUG, FormVersionID: second.formVersionId, Mode: 'final', ClientResponseID: randomUUID(), Answers: answers });
  check(save2.output?.Success === true && fold(save2.output?.ResponseID) === fold(deviceOneId), 'a second device\'s own client id is folded onto the recipient\'s response', firstSaveError(save2));
  const rows = sql(`SELECT COUNT(*) FROM __mj_BizAppsForms.FormResponse WHERE ID='${deviceOneId}' AND Status='Complete';`);
  check(rows === '1', 'the recipient\'s one response is Complete');

  const again = await saveResponse(BASE, deviceOne, { Slug: SLUG, FormVersionID: first.formVersionId, Mode: 'final', ClientResponseID: deviceOneId, Answers: answers });
  check(again.output?.Success === true && fold(again.output?.ResponseID) === fold(deviceOneId), 'a final after submission writes nothing new and answers with the same response');

  const other = await openPersonalLink(TOKEN_B);
  const otherView = await getRespondentForm(BASE, other, SLUG);
  check(otherView.resume === null, 'recipient scope cannot read another recipient\'s response');
}

try {
  await run();
} catch (err) {
  fail('the run stopped early', err instanceof Error ? err.message : String(err));
} finally {
  cleanup();
}
console.log(failures === 0 ? '\nrecipient path: all checks passed' : `\nrecipient path: ${failures} check(s) FAILED`);
process.exit(failures === 0 ? 0 : 1);
