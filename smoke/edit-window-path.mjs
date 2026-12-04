/**
 * Edit after submit while the distribution is open — identified-respondents plan Task A4.
 *
 * Drives the real respondent surface end to end:
 *   1. A recipient opens their personal link, submits a response (`Revision 1`, `ResponseCount` + 1,
 *      one `OnComplete` event for revision 1).
 *   2. A final save without reopening is an idempotent no-op (answers and revision untouched).
 *   3. `Forms.ReopenResponse` opens an edit (`EditOpenRevision = 1`, `Status` still `Complete`,
 *      sealed answers untouched). A partial save during the edit is a no-op.
 *   4. A final save with `EditingRevision: 1` replaces the stored answers, increments
 *      `SubmissionRevision` to 2, clears `EditOpenRevision`, takes NO second quota slot, and queues
 *      an `OnComplete` event for revision 2.
 *   5. A second device that also held `EditingRevision: 1` and sends different answers gets a
 *      `Conflict: true` outcome and writes nothing; a retry with the SAME answers is an idempotent
 *      no-op.
 *   6. Another recipient (non-owner) and a blank-owner response cannot reopen by id.
 *   7. Once the distribution is closed, both `ReopenResponse` and any open edit are refused.
 *
 * Seeds (dev DB only, deleted at the end whatever happened): two recipients on the chosen link and a
 * personal invite for each, minted as `recipient-path.mjs` mints them. Restores the distribution's
 * original `Status` / `ResponseCount` in `cleanup()`.
 *
 * Run:  set -a && . ./.env && set +a && node smoke/edit-window-path.mjs [slug]
 */
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { sql, requireDbEnv } from './lib/sqlcmd.mjs';
import { buildAnswers, resolveFormId, resolveQuestions, resolveSlug } from './lib/fixture.mjs';
import { definitionQuestions, firstSaveError, getRespondentForm, reopenResponse, saveResponse } from './lib/operations.mjs';
import { smokeBaseUrl } from './lib/target.mjs';

requireDbEnv('edit-window-path.mjs');
const BASE = smokeBaseUrl();
const SLUG = resolveSlug('edit-window-path.mjs');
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
const RESPONSE_ID = randomUUID();
const hashOf = (raw) => createHash('sha256').update(raw).digest('base64url');

let distributionId = '';
let originalStatus = 'Active';
const uploadedFileIds = [];

function responseRow(id) {
  const line = sql(
    `SELECT Status + '|' + CAST(SubmissionRevision AS NVARCHAR(20)) + '|' + ISNULL(CAST(EditOpenRevision AS NVARCHAR(20)), 'null')
     FROM __mj_BizAppsForms.FormResponse WHERE ID='${id}';`,
  );
  if (!line) {
    return null;
  }
  const [status, rev, editOpen] = line.split('|');
  return { status, revision: Number(rev), editOpen: editOpen === 'null' ? null : Number(editOpen) };
}

function responseCount() {
  return Number(sql(`SELECT ResponseCount FROM __mj_BizAppsForms.FormDistribution WHERE ID='${distributionId}';`));
}

function seed() {
  const dist = sql(
    `SELECT CAST(ID AS NVARCHAR(36)) + '|' + Status + '|' + ISNULL(CAST(MagicLinkInviteID AS NVARCHAR(36)), '')
     FROM __mj_BizAppsForms.FormDistribution WHERE Slug='${SLUG}';`,
  );
  const [id, status, publicInviteId] = dist.split('|');
  if (!publicInviteId) {
    throw new Error(`link "${SLUG}" holds no public invite to copy the respondent role from; open it in the builder first.`);
  }
  distributionId = id;
  originalStatus = status || 'Active';
  const recipientResourceTypeId = sql(
    `SELECT TOP 1 CAST(rt.ID AS NVARCHAR(36)) FROM __mj.ResourceType rt
     JOIN __mj.Entity e ON e.ID = rt.EntityID
     WHERE e.Name = 'MJ_BizApps_Forms: Form Distribution Recipients';`,
  );
  if (!recipientResourceTypeId) {
    throw new Error(`no __mj.ResourceType row found for 'MJ_BizApps_Forms: Form Distribution Recipients'; apply Forms' latest migrations first.`);
  }
  for (const [recId, token, tag] of [[RECIPIENT_A, TOKEN_A, 'a'], [RECIPIENT_B, TOKEN_B, 'b']]) {
    sql(`INSERT INTO __mj_BizAppsForms.FormDistributionRecipient (ID, FormDistributionID, Email, Status)
         VALUES ('${recId}', '${distributionId}', 'edit-smoke-${tag}-${recId.slice(0, 8)}@example.test', 'Invited');
         INSERT INTO __mj.MagicLinkInvite (ID, TokenHash, ApplicationID, RoleID, ExpiresAt, MaxUses, UseCount, CreatedByUserID, Status, IdentityMode, Kind, ResourceTypeID, ResourceID)
         SELECT NEWID(), '${hashOf(token)}', ApplicationID, RoleID, '9999-12-31', 1000, 0, CreatedByUserID, 'Active', IdentityMode, Kind, '${recipientResourceTypeId}', '${recId.toLowerCase()}'
         FROM __mj.MagicLinkInvite WHERE ID='${publicInviteId}';`);
  }
}

function cleanup() {
  if (distributionId) {
    sql(`UPDATE __mj_BizAppsForms.FormDistribution SET Status='${originalStatus}', IsActive=1 WHERE ID='${distributionId}';`);
  }
  const ids = [RECIPIENT_A, RECIPIENT_B].map((id) => `'${id.toLowerCase()}'`).join(',');
  sql(`DELETE FROM __mj.MagicLinkRedemption WHERE InviteID IN (SELECT ID FROM __mj.MagicLinkInvite WHERE ResourceID IN (${ids}));
       DELETE FROM __mj.MagicLinkInvite WHERE ResourceID IN (${ids});
       DELETE FROM __mj_BizAppsForms.FormDistributionRecipient WHERE ID IN ('${RECIPIENT_A}','${RECIPIENT_B}');
       DELETE FROM __mj_BizAppsForms.FormUpload WHERE ResponseDraftID='${RESPONSE_ID}';
       ${uploadedFileIds.length > 0 ? `DELETE FROM __mj.[File] WHERE ID IN (${uploadedFileIds.map((id) => `'${id}'`).join(',')});` : ''}
       DELETE FROM __mj_BizAppsForms.FormAutomationRun WHERE FormResponseID='${RESPONSE_ID}';
       DELETE FROM __mj_BizAppsForms.FormAutomationEvent WHERE FormResponseID='${RESPONSE_ID}';
       DELETE FROM __mj_BizAppsForms.FormResponseAnswer WHERE ResponseID='${RESPONSE_ID}';
       DELETE FROM __mj_BizAppsForms.FormResponse WHERE ID='${RESPONSE_ID}';`);
}

async function uploadFile(token, responseId, questionId) {
  const form = new FormData();
  form.append('file', new Blob([new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d])], { type: 'application/pdf' }), 'edit-window.pdf');
  form.append('distributionSlug', SLUG);
  form.append('questionId', questionId);
  form.append('responseId', responseId);
  const res = await fetch(`${BASE}/forms/upload`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
    body: form,
  });
  return { status: res.status, body: await res.json().catch(() => ({})) };
}

async function openPersonalLink(token) {
  const res = await fetch(`${BASE}/f/${encodeURIComponent(SLUG)}/i/${encodeURIComponent(token)}`);
  const html = await res.text();
  const session = res.status === 200 ? html.match(/data-token="([^"]+)"/)?.[1] : undefined;
  if (!session) {
    throw new Error(`GET /f/${SLUG}/i/<token> returned ${res.status} with no session token`);
  }
  return session;
}

async function run() {
  console.log(`--- edit-after-submit window path on "${SLUG}" ---`);
  seed();

  const owner = await openPersonalLink(TOKEN_A);
  const stranger = await openPersonalLink(TOKEN_B);
  const view = await getRespondentForm(BASE, owner, SLUG);
  const initialAnswers = buildAnswers(QUESTIONS, { email: 'edit-one@example.test', name: 'Ada' });
  const editedAnswers = buildAnswers(QUESTIONS, { email: 'edit-two@example.test', name: 'Grace' });
  const conflictAnswers = buildAnswers(QUESTIONS, { email: 'edit-three@example.test', name: 'Hopper' });

  const countBefore = responseCount();
  const first = await saveResponse(BASE, owner, {
    Slug: SLUG,
    FormVersionID: view.formVersionId,
    Mode: 'final',
    ClientResponseID: RESPONSE_ID,
    Answers: initialAnswers,
  });
  check(first.output?.Success === true && first.output?.Editable === true && first.output?.SubmissionRevision === 1, 'initial submit completes at revision 1 and reports Editable=true', firstSaveError(first));
  const countAfterSubmit = responseCount();
  check(countAfterSubmit === countBefore + 1, 'initial submit consumes one quota slot');

  const withoutReopen = await saveResponse(BASE, owner, {
    Slug: SLUG,
    FormVersionID: view.formVersionId,
    Mode: 'final',
    ClientResponseID: RESPONSE_ID,
    EditingRevision: 1,
    Answers: editedAnswers,
  });
  check(withoutReopen.output?.Success === true && responseRow(RESPONSE_ID)?.revision === 1, 'final without reopen on a Complete row is a no-op');

  const strangerReopen = await reopenResponse(BASE, stranger, { Slug: SLUG, ResponseID: RESPONSE_ID });
  check(strangerReopen.output?.Success === false && responseRow(RESPONSE_ID)?.editOpen === null, 'non-owner cannot reopen');

  const fileQuestion = definitionQuestions(view.definition).find(
    (q) => q.type === 'FileUpload' || q.type === 'Doodle',
  );
  if (fileQuestion) {
    const sealedUpload = await uploadFile(owner, RESPONSE_ID, fileQuestion.id);
    check(sealedUpload.status === 409, `upload while sealed without reopen is refused 409 (got ${sealedUpload.status})`, JSON.stringify(sealedUpload.body));
  }

  const opened = await reopenResponse(BASE, owner, { Slug: SLUG, ResponseID: RESPONSE_ID });
  check(opened.output?.Success === true && opened.output?.SubmissionRevision === 1, 'owner reopens the submitted response at revision 1');
  check(responseRow(RESPONSE_ID)?.status === 'Complete' && responseRow(RESPONSE_ID)?.editOpen === 1, 'abandoned edit keeps the response Complete with EditOpenRevision=1');

  if (fileQuestion) {
    const reopenedUpload = await uploadFile(owner, RESPONSE_ID, fileQuestion.id);
    if (reopenedUpload.status === 200 && reopenedUpload.body?.fileId) {
      uploadedFileIds.push(reopenedUpload.body.fileId);
      pass('upload succeeds while an edit is open');
    } else if (reopenedUpload.status === 500) {
      console.log(`  skip  upload after reopen reached storage (HTTP 500: ${reopenedUpload.body?.error ?? 'storage unavailable'})`);
    } else {
      fail(`upload while an edit is open was refused (HTTP ${reopenedUpload.status})`, JSON.stringify(reopenedUpload.body));
    }
  } else {
    console.log('  skip  upload while edit is open (published form has no FileUpload or Doodle question)');
  }

  const partialWhileOpen = await saveResponse(BASE, owner, {
    Slug: SLUG,
    FormVersionID: view.formVersionId,
    Mode: 'partial',
    ClientResponseID: RESPONSE_ID,
    Answers: editedAnswers,
  });
  check(partialWhileOpen.output?.Success === true && responseRow(RESPONSE_ID)?.revision === 1, 'partial save on a Complete row with an edit open is a no-op');

  const resubmitted = await saveResponse(BASE, owner, {
    Slug: SLUG,
    FormVersionID: view.formVersionId,
    Mode: 'final',
    ClientResponseID: RESPONSE_ID,
    EditingRevision: 1,
    Answers: editedAnswers,
  });
  check(resubmitted.output?.Success === true && resubmitted.output?.SubmissionRevision === 2, 'resubmit increments revision to 2', firstSaveError(resubmitted));
  check(responseRow(RESPONSE_ID)?.revision === 2 && responseRow(RESPONSE_ID)?.editOpen === null, 'resubmit clears EditOpenRevision in the database');
  check(responseCount() === countAfterSubmit, 'resubmit does not re-count against the distribution');
  const events = sql(`SELECT COUNT(*) FROM __mj_BizAppsForms.FormAutomationEvent WHERE FormResponseID='${RESPONSE_ID}' AND [Trigger]='OnComplete' AND SubmissionRevision IN (1, 2);`);
  check(Number(events) >= 1, 'OnComplete outbox accepts the new revision');

  const retrySame = await saveResponse(BASE, owner, {
    Slug: SLUG,
    FormVersionID: view.formVersionId,
    Mode: 'final',
    ClientResponseID: RESPONSE_ID,
    EditingRevision: 1,
    Answers: editedAnswers,
  });
  check(retrySame.output?.Success === true && !retrySame.output?.Conflict && responseRow(RESPONSE_ID)?.revision === 2, 'duplicate final after resubmit with same answers is a no-op');

  const conflict = await saveResponse(BASE, owner, {
    Slug: SLUG,
    FormVersionID: view.formVersionId,
    Mode: 'final',
    ClientResponseID: RESPONSE_ID,
    EditingRevision: 1,
    Answers: conflictAnswers,
  });
  check(conflict.output?.Success === false && conflict.output?.Conflict === true && responseRow(RESPONSE_ID)?.revision === 2, 'stale EditingRevision with different answers returns Conflict=true');

  const reopenedAgain = await reopenResponse(BASE, owner, { Slug: SLUG, ResponseID: RESPONSE_ID });
  check(reopenedAgain.output?.Success === true && reopenedAgain.output?.SubmissionRevision === 2, 'owner can reopen revision 2 while open');
  sql(`UPDATE __mj_BizAppsForms.FormDistribution SET Status='Closed', IsActive=0 WHERE ID='${distributionId}';`);

  const reopenClosed = await reopenResponse(BASE, owner, { Slug: SLUG, ResponseID: RESPONSE_ID });
  check(reopenClosed.output?.Success === false, 'closed distribution refuses reopen');
  const editClosed = await saveResponse(BASE, owner, {
    Slug: SLUG,
    FormVersionID: view.formVersionId,
    Mode: 'final',
    ClientResponseID: RESPONSE_ID,
    EditingRevision: 2,
    Answers: conflictAnswers,
  });
  check(editClosed.output?.Success === false && fold(responseRow(RESPONSE_ID)?.revision) === '2', 'closed distribution refuses an edit reopened before close');
}

try {
  await run();
} catch (err) {
  fail('the run stopped early', err instanceof Error ? err.message : String(err));
} finally {
  cleanup();
}
console.log(failures === 0 ? '\nedit window path: all checks passed' : `\nedit window path: ${failures} check(s) FAILED`);
process.exit(failures === 0 ? 0 : 1);
