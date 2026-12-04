/**
 * Unit tests for the public upload flow (auth scope, file validation, distribution resolution,
 * and storage) with the storage provider + auth mocked.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { EntityInfo, EntityUserPermissionInfo, RunViewParams, RunViewResult, UserInfo } from '@memberjunction/core';
import { runUpload, RESPONSE_ALREADY_SUBMITTED_MESSAGE, UPLOAD_FAILED_MESSAGE, type UploadContext, type UploadRequest, type UploadStorageEngine } from '../upload.service';
import { resetUploadConfigForTests } from '../config';
import { StageTimer } from '../../http/stage-timer';
import type { ParsedFile } from '../multipart';
import { makeDefinition, makeDistribution, makeVersion } from '@mj-biz-apps/forms-core-entities-server/testing';
import { FOREIGN_ORIGIN_MESSAGE, FORM_UNAVAILABLE_MESSAGE, FORMS_ENTITY } from '@mj-biz-apps/forms-core-entities-server';

const USER = { ID: 'anon', Name: 'Anonymous' } as unknown as UserInfo;
/** MJ's system user, which the middleware always supplies: the form-status read and the writes run as it. */
const SYSTEM = { ID: 'system', Name: 'System' } as unknown as UserInfo;

const FORM_RESPONSE_ENTITY = 'MJ_BizApps_Forms: Form Responses';
const FORM_RESPONSE_ANSWER_ENTITY = 'MJ_BizApps_Forms: Form Response Answers';
const FORM_DISTRIBUTION_ENTITY = 'MJ_BizApps_Forms: Form Distributions';
const FORM_VERSION_ENTITY = 'MJ_BizApps_Forms: Form Versions';

/** Scope-metadata provider granting the given per-entity CanCreate map. */
function metadataProvider(perms: Record<string, boolean>) {
  const entityInfo = (name: string): EntityInfo => {
    const permissions = {
      CanCreate: perms[name] ?? false,
      CanRead: true,
      CanUpdate: false,
      CanDelete: false,
    } as EntityUserPermissionInfo;
    return { Name: name, GetUserPermisions: () => permissions } as unknown as EntityInfo;
  };
  return {
    EntityByName: entityInfo,
    // The whole entity set the allow-list sweep walks — here, every entity the perms map names.
    Entities: Object.keys(perms).map(entityInfo),
  };
}

/** Respondent scope: CanCreate on the two response entities only (no accretion). */
function respondentPerms(): Record<string, boolean> {
  return {
    [FORM_RESPONSE_ENTITY]: true,
    [FORM_RESPONSE_ANSWER_ENTITY]: true,
    'MJ_BizApps_Forms: Forms': false,
    [FORM_VERSION_ENTITY]: false,
    [FORM_DISTRIBUTION_ENTITY]: false,
  };
}

/**
 * The published definition the fake distribution serves: the shared fake's ShortText question
 * plus the two file-answer questions the requests here upload against — the endpoint verifies
 * the question exists on the definition AND that its answer lands in the file column.
 */
function makeUploadDefinition() {
  const definition = makeDefinition();
  definition.pages[0].questions.push({
    id: 'q-file',
    type: 'FileUpload',
    prompt: 'Upload your résumé',
    isRequired: false,
    displayOrder: 2,
    options: [],
  });
  // A Doodle answer IS a file answer — the pad exports a PNG and sends it down this same
  // route — so the definition carries one to upload against.
  definition.pages[0].questions.push({
    id: 'q-sign',
    type: 'Doodle',
    prompt: 'Sign here',
    isRequired: false,
    displayOrder: 3,
    options: [],
  });
  return definition;
}

/** A retired version 'ver-old' whose definition carries a file question ('q-old-file') the current one no longer has. */
function retiredVersionWithOldFileQuestion() {
  const definition = makeDefinition({ formVersionId: 'ver-old' });
  definition.pages[0].questions.push({ id: 'q-old-file', type: 'FileUpload', prompt: 'Upload last year\'s report', isRequired: false, displayOrder: 2, options: [] });
  return { ...makeVersion(definition), ID: 'ver-old', Status: 'Retired' };
}

/** RunView provider that resolves an open published distribution for slug 'public-1'. */
function runViewProvider(
  options: {
    openDistribution?: boolean;
    allowedOrigins?: string | null;
    formStatus?: string;
    formReadFails?: boolean;
    /** Existing Form Response rows by id: their Status (in 'dist-1'), or a Status, a distribution and (optionally) the version it is on and open edit revision. */
    responses?: Record<string, string | { status: string; distributionId: string; formVersionId?: string; editOpenRevision?: number | null }>;
    responseReadFails?: boolean;
    /** Every Form Response read, with the principal it ran as. */
    responseReads?: { filter: string | undefined; user: UserInfo | undefined }[];
    /** Existing FormDistributionRecipient rows by id. */
    recipients?: Record<string, { status: string; distributionId: string }>;
    recipientReadFails?: boolean;
  } = {},
) {
  const open = options.openDistribution ?? true;
  const runView = async <T>(params: RunViewParams, contextUser?: UserInfo): Promise<RunViewResult<T>> => {
      if (options.formReadFails && params.EntityName === FORMS_ENTITY.Form) {
        return { Success: false, Results: [], RowCount: 0, TotalRowCount: 0, ExecutionTime: 0, ErrorMessage: 'login timeout' } as RunViewResult<T>;
      }
      if (params.EntityName === FORM_RESPONSE_ENTITY) {
        // The upload service passes a plain SQL string; a PlatformSQL object would be a change of shape.
        const filter = typeof params.ExtraFilter === 'string' ? params.ExtraFilter : undefined;
        options.responseReads?.push({ filter, user: contextUser });
        if (options.responseReadFails) {
          return { Success: false, Results: [], RowCount: 0, TotalRowCount: 0, ExecutionTime: 0, ErrorMessage: 'deadlock victim' } as RunViewResult<T>;
        }
        // Matched the way SQL would: by id AND by the distribution the filter names (a string entry
        // lives in the fake distribution, 'dist-1'), returning only the columns `Fields` requested.
        const requestedFields = new Set(params.Fields ?? ['ID', 'Status', 'FormVersionID', 'EditOpenRevision']);
        const found = Object.entries(options.responses ?? {})
          .map(([ID, row]) =>
            typeof row === 'string'
              ? { ID, Status: row, dist: 'dist-1', FormVersionID: 'ver-1', EditOpenRevision: null as number | null }
              : {
                  ID,
                  Status: row.status,
                  dist: row.distributionId,
                  FormVersionID: row.formVersionId ?? 'ver-1',
                  EditOpenRevision: row.editOpenRevision ?? null,
                },
          )
          .filter((row) => filter?.toLowerCase().includes(row.ID.toLowerCase()) && filter.includes(`FormDistributionID='${row.dist}'`))
          .map(({ ID, Status, FormVersionID, EditOpenRevision }) => {
            const projected: Record<string, unknown> = {};
            if (requestedFields.has('ID')) projected.ID = ID;
            if (requestedFields.has('Status')) projected.Status = Status;
            if (requestedFields.has('FormVersionID')) projected.FormVersionID = FormVersionID;
            if (requestedFields.has('EditOpenRevision')) projected.EditOpenRevision = EditOpenRevision;
            return projected;
          });
        return { Success: true, Results: found as T[], RowCount: found.length, TotalRowCount: found.length, ExecutionTime: 0, ErrorMessage: '' } as RunViewResult<T>;
      }
      if (params.EntityName === FORMS_ENTITY.DistributionRecipient) {
        if (options.recipientReadFails) {
          return { Success: false, Results: [], RowCount: 0, TotalRowCount: 0, ExecutionTime: 0, ErrorMessage: 'connection reset' } as RunViewResult<T>;
        }
        const filter = typeof params.ExtraFilter === 'string' ? params.ExtraFilter : '';
        const found = Object.entries(options.recipients ?? {})
          .map(([ID, row]) => ({ ID, Status: row.status, dist: row.distributionId }))
          .filter((row) => filter.toLowerCase().includes(row.ID.toLowerCase()) && filter.includes(`FormDistributionID='${row.dist}'`))
          .map(({ ID, Status }) => ({ ID, Status }));
        return { Success: true, Results: found as T[], RowCount: found.length, TotalRowCount: found.length, ExecutionTime: 0, ErrorMessage: '' } as RunViewResult<T>;
      }
      let rows: unknown[] = [];
      if (params.EntityName === FORM_DISTRIBUTION_ENTITY && open) {
        rows = [makeDistribution({ AllowedOrigins: options.allowedOrigins ?? null })];
      } else if (params.EntityName === FORMS_ENTITY.Form && open) {
        // The form's own Status — the respondent path refuses a form that is not Published (#303).
        rows = [{ ID: 'form-1', Status: options.formStatus ?? 'Published' }];
      } else if (params.EntityName === FORM_VERSION_ENTITY && open) {
        // A read by ID is the pinned version of a response (identified-respondents plan Task A3): 'ver-old' is a
        // retired version whose file question the current version removed.
        const filter = typeof params.ExtraFilter === 'string' ? params.ExtraFilter : '';
        rows = filter.includes("ID='ver-old'") ? [retiredVersionWithOldFileQuestion()] : [makeVersion(makeUploadDefinition())];
      }
      return { Success: true, Results: rows as T[], RowCount: rows.length, TotalRowCount: rows.length, ExecutionTime: 0, ErrorMessage: '' } as RunViewResult<T>;
  };
  return {
    RunView: runView,
    RunViews: async <T>(params: RunViewParams[], contextUser?: UserInfo): Promise<RunViewResult<T>[]> =>
      Promise.all(params.map((p) => runView<T>(p, contextUser))),
  };
}

/** A storage engine stub that records the upload and returns a fixed file id. */
function storageEngine(overrides?: Partial<UploadStorageEngine>): { engine: UploadStorageEngine; upload: ReturnType<typeof vi.fn> } {
  const upload = vi.fn(async () => ({ FileID: 'file-123' }));
  const engine: UploadStorageEngine = {
    Config: vi.fn(async () => undefined),
    UploadFile: upload as unknown as UploadStorageEngine['UploadFile'],
    ...overrides,
  };
  return { engine, upload };
}

function pngFile(size = 16): ParsedFile {
  return { fieldName: 'file', filename: 'pic.png', contentType: 'image/png', data: Buffer.alloc(size, 1) };
}

function request(overrides?: Partial<UploadRequest>): UploadRequest {
  return { file: pngFile(), distributionSlug: 'public-1', distributionId: undefined, questionId: 'q-file', responseId: undefined, ...overrides };
}

/** Provenance rows recorded by the stub, so tests can assert what the endpoint wrote. */
const recordedProvenance: { fileId: string; responseId?: string; distributionId: string; questionId?: string }[] = [];

function context(opts: {
  perms?: Record<string, boolean>;
  open?: boolean;
  storage?: UploadStorageEngine;
  provenanceFails?: boolean;
  allowedOrigins?: string | null;
  requestOrigin?: string;
  formStatus?: string;
  formReadFails?: boolean;
  noSystemUser?: boolean;
  responses?: Record<string, string | { status: string; distributionId: string; formVersionId?: string; editOpenRevision?: number | null }>;
  responseReadFails?: boolean;
  responseReads?: { filter: string | undefined; user: UserInfo | undefined }[];
  recipients?: Record<string, { status: string; distributionId: string }>;
  recipientReadFails?: boolean;
  scopeResourceId?: string;
}): UploadContext {
  const contextUser = opts.scopeResourceId
    ? ({ ...USER, MagicLinkScope: { ResourceID: opts.scopeResourceId } } as unknown as UserInfo)
    : USER;
  return {
    contextUser,
    elevatedUser: opts.noSystemUser ? undefined : SYSTEM,
    requestOrigin: opts.requestOrigin,
    metadataProvider: metadataProvider(opts.perms ?? respondentPerms()),
    runViewProvider: runViewProvider({
      openDistribution: opts.open,
      allowedOrigins: opts.allowedOrigins,
      formStatus: opts.formStatus,
      formReadFails: opts.formReadFails,
      responses: opts.responses,
      responseReadFails: opts.responseReadFails,
      responseReads: opts.responseReads,
      recipients: opts.recipients,
      recipientReadFails: opts.recipientReadFails,
    }),
    storage: opts.storage ?? storageEngine().engine,
    // Stubbed rather than hitting the database. The endpoint fails closed when provenance cannot
    // be recorded, so without a substitute every upload test would fail for the wrong reason.
    recordProvenance: async (input) => {
      if (opts.provenanceFails) {
        return false;
      }
      recordedProvenance.push({
        fileId: input.fileId,
        responseId: input.responseId,
        distributionId: input.distributionId,
        questionId: input.questionId,
      });
      return true;
    },
  };
}

beforeEach(() => {
  recordedProvenance.length = 0;
  resetUploadConfigForTests();
});
afterEach(() => {
  resetUploadConfigForTests();
  delete process.env.FORMS_UPLOAD_MAX_BYTES;
  delete process.env.FORMS_UPLOAD_ALLOWED_TYPES;
});

describe('runUpload', () => {
  it('stores the file and returns the MJ Files id + contract fields (happy path)', async () => {
    const { engine, upload } = storageEngine();
    const result = await runUpload(context({ storage: engine }), request());

    expect(result.ok).toBe(true);
    expect(result.success).toEqual({ fileId: 'file-123', name: 'pic.png', size: 16, contentType: 'image/png' });
    expect(upload).toHaveBeenCalledOnce();
    const args = upload.mock.calls[0][0] as { fileName: string; mimeType: string; content: Buffer };
    expect(args.fileName).toBe('pic.png');
    expect(args.mimeType).toBe('image/png');
    expect(args.content.length).toBe(16);
  });

  it('rejects (403) when the session lacks CanCreate on response answers', async () => {
    const perms = respondentPerms();
    perms[FORM_RESPONSE_ANSWER_ENTITY] = false;
    const result = await runUpload(context({ perms }), request());
    expect(result.ok).toBe(false);
    expect(result.failure?.status).toBe(403);
  });

  it('rejects (403) on privilege accretion (create on a definition entity)', async () => {
    const perms = respondentPerms();
    perms['MJ_BizApps_Forms: Forms'] = true;
    const result = await runUpload(context({ perms }), request());
    expect(result.failure?.status).toBe(403);
  });

  it('rejects (400) when no file is present', async () => {
    const result = await runUpload(context({}), request({ file: undefined }));
    expect(result.failure?.status).toBe(400);
  });

  it('rejects (413) when the file exceeds the size cap', async () => {
    process.env.FORMS_UPLOAD_MAX_BYTES = '8';
    resetUploadConfigForTests();
    const result = await runUpload(context({}), request({ file: pngFile(64) }));
    expect(result.failure?.status).toBe(413);
  });

  it('rejects (415) a disallowed content type (fail-closed)', async () => {
    const evil: ParsedFile = { fieldName: 'file', filename: 'x.exe', contentType: 'application/x-msdownload', data: Buffer.alloc(4, 1) };
    const result = await runUpload(context({}), request({ file: evil }));
    expect(result.failure?.status).toBe(415);
  });

  it('rejects (400) when questionId is missing', async () => {
    const result = await runUpload(context({}), request({ questionId: undefined }));
    expect(result.failure?.status).toBe(400);
  });

  it('rejects (400) when the distribution slug/id is missing', async () => {
    const result = await runUpload(context({}), request({ distributionSlug: undefined, distributionId: undefined }));
    expect(result.failure?.status).toBe(400);
  });

  it('rejects (400) a questionId that is not on the published definition — before storing bytes', async () => {
    const { engine, upload } = storageEngine();
    const result = await runUpload(context({ storage: engine }), request({ questionId: 'q-not-real' }));
    expect(result.failure?.status).toBe(400);
    expect(result.failure?.error).toMatch(/Unknown "questionId"/);
    // The whole point: an unknown question must never reach storage (it used to travel all the
    // way to the provenance insert and orphan the stored bytes + MJ: Files row on the way out).
    expect(upload).not.toHaveBeenCalled();
  });

  it('says what a refused file type should have been instead', async () => {
    // "Content type "text/markdown" is not allowed." names the problem and stops. The
    // respondent is now holding a file they cannot use and no idea what would work, so
    // the next thing they try is a guess.
    const { engine } = storageEngine();
    const file = { ...pngFile(), filename: 'notes.md', contentType: 'text/markdown' };
    const result = await runUpload(context({ storage: engine }), request({ file }));
    expect(result.failure?.status).toBe(415);
    expect(result.failure?.error).toMatch(/text\/markdown/);
    expect(result.failure?.error.toLowerCase()).toMatch(/pdf|image/);
  });

  it('states the size cap in units a person reads, not raw bytes', async () => {
    // "10485760 bytes" is a number from a spec sheet. The respondent has to divide by
    // 1048576 to learn their file is 3 MB over — and this exact rawness was already fixed
    // once on the authoring asset route, so the fix belongs in one place, not two.
    const { engine } = storageEngine();
    const result = await runUpload(context({ storage: engine }), request({ file: pngFile(50 * 1024 * 1024) }));
    expect(result.failure?.status).toBe(413);
    expect(result.failure?.error).toMatch(/\bMB\b/);
    expect(result.failure?.error).not.toMatch(/\d{7,}/);
  });

  it('gives every upload its own storage path, even for identical filenames', async () => {
    // DATA LOSS. The prefix was `forms-uploads/<date>` with nothing unique in it, and the
    // doodle pad names every file it exports `doodle.png` — so every drawing made
    // on a given day, by every respondent, on every form, wrote to the SAME object path.
    // Each upload silently overwrote the last, and the MJ: Files rows all pointed at one
    // set of bytes, so a response ended up showing a stranger's drawing. Verified on a
    // real host: five uploads, one file on disk. MJ's own default prefix carries a UUID
    // for exactly this reason; this one dropped it.
    const { engine, upload } = storageEngine();
    await runUpload(context({ storage: engine }), request());
    await runUpload(context({ storage: engine }), request());
    const [first, second] = upload.mock.calls.map((c) => c[0].pathPrefix);
    expect(first).toBeTruthy();
    expect(second).not.toBe(first);
  });

  it('gives every upload its own path even when an operator configures the prefix', async () => {
    // The fix above lived in the `?? defaultPathPrefix()` FALLBACK, so it only protected hosts
    // that had not configured anything. `FORMS_UPLOAD_PATH_PREFIX` is a documented, supported
    // setting, and setting it put back the exact data loss the fallback had just removed:
    // `cfg.pathPrefix` is a constant string, so every `doodle.png` writes to one object and
    // the new download route hands a reviewer whichever respondent's drawing landed last.
    // Uniqueness has to be an invariant of the path builder, not of one branch of it.
    process.env.FORMS_UPLOAD_PATH_PREFIX = 'forms-uploads';
    resetUploadConfigForTests();
    try {
      const { engine, upload } = storageEngine();
      await runUpload(context({ storage: engine }), request());
      await runUpload(context({ storage: engine }), request());
      const [first, second] = upload.mock.calls.map((c) => c[0].pathPrefix);
      expect(first).toMatch(/^forms-uploads\//);
      expect(second).not.toBe(first);
    } finally {
      delete process.env.FORMS_UPLOAD_PATH_PREFIX;
      resetUploadConfigForTests();
    }
  });

  it('accepts a Doodle question, whose answer is a file drawn on a canvas', async () => {
    // The shipped bug: the guard hardcoded 'FileUpload', so every drawing came back 400
    // and the respondent saw "Upload failed (HTTP 400)" under a drawing they had just
    // made, with no way forward. Doodle and FileUpload both declare answerColumn:
    // 'file' in the question-type contract, which is the thing this should be asking.
    const { engine, upload } = storageEngine();
    const result = await runUpload(context({ storage: engine }), request({ questionId: 'q-sign' }));
    expect(result.failure).toBeUndefined();
    expect(result.success?.fileId).toBeTruthy();
    expect(upload).toHaveBeenCalled();
  });

  it('rejects (400) a questionId whose answer is not a file at all', async () => {
    // Still fail-closed for a text question: a ledger row minted against one could never be
    // matched to a file answer at submit. Only the reason changed — the guard now asks the
    // contract which column the answer lands in instead of naming a single type.
    const { engine, upload } = storageEngine();
    const result = await runUpload(context({ storage: engine }), request({ questionId: 'q-name' }));
    expect(result.failure?.status).toBe(400);
    expect(result.failure?.error).toMatch(/does not take a file answer/);
    expect(upload).not.toHaveBeenCalled();
  });

  it('accepts a questionId differing only by GUID case, and records the definition spelling', async () => {
    const { engine, upload } = storageEngine();
    const result = await runUpload(context({ storage: engine }), request({ questionId: 'Q-FILE' }));

    expect(result.ok).toBe(true);
    // Reached storage — an accepted upload must actually store, not merely avoid rejection.
    expect(upload).toHaveBeenCalledOnce();
    // The LEDGER carries the definition's spelling, not whatever case the client sent. The id is
    // matched case-folded (client mints lowercase, SQL Server returns uppercase) but written
    // canonically, so `FormUpload.QuestionID` cannot disagree with the published definition about
    // which question an upload answered.
    expect(recordedProvenance).toHaveLength(1);
    expect(recordedProvenance[0].questionId).toBe('q-file');
  });

  it('rejects (404) when the distribution does not resolve to an open form, naming no reason', async () => {
    const result = await runUpload(context({ open: false }), request());
    expect(result.failure?.status).toBe(404);
    expect(result.failure?.error).toBe(FORM_UNAVAILABLE_MESSAGE);
  });

  // Review minor 12 (#303 Task 8 fix round 1). With no system user the form-status read used to fall
  // back to the respondent, whose role has no grant on Forms — so every upload was refused as if the
  // form were archived. It is a host configuration error, and is refused (and logged) as one.
  it('refuses (500) without reading or storing anything when the host has no system user', async () => {
    const { engine, upload } = storageEngine();
    const result = await runUpload(context({ noSystemUser: true, storage: engine }), request());
    expect(result.failure?.status).toBe(500);
    expect(result.failure?.error).toBe(UPLOAD_FAILED_MESSAGE);
    expect(upload).not.toHaveBeenCalled();
  });

  // #303 Task 8: the same link resolution `Forms.SaveResponse` runs — an archived form takes no
  // uploads, before any byte is stored, even while its link row still reads Active.
  it('rejects (404) an upload to a form that is no longer Published, storing nothing', async () => {
    const { engine, upload } = storageEngine();
    const result = await runUpload(context({ formStatus: 'Closed', storage: engine }), request());
    expect(result.failure?.status).toBe(404);
    // One fixed sentence for every reason a link cannot take uploads; the reason goes to the log.
    expect(result.failure?.error).toBe(FORM_UNAVAILABLE_MESSAGE);
    expect(result.failure?.error).not.toContain('form-not-published');
    expect(upload).not.toHaveBeenCalled();
  });

  // Re-review N2: an unreadable form status is a database problem, not a missing form. It is a 503
  // with the generic failure sentence — never a 404, and never the internal reason's name.
  it('answers an unreadable form status as a 503 with the generic message, storing nothing', async () => {
    const { engine, upload } = storageEngine();
    const result = await runUpload(context({ formReadFails: true, storage: engine }), request());
    expect(result.failure?.status).toBe(503);
    expect(result.failure?.error).toBe(UPLOAD_FAILED_MESSAGE);
    expect(JSON.stringify(result)).not.toContain('form-unreadable');
    expect(upload).not.toHaveBeenCalled();
  });

  it('returns a clean 5xx (not a crash) when storage is unconfigured', async () => {
    const throwing = storageEngine({
      UploadFile: vi.fn(async () => {
        throw new Error('No storage accounts configured');
      }) as unknown as UploadStorageEngine['UploadFile'],
    }).engine;
    const result = await runUpload(context({ storage: throwing }), request());
    expect(result.ok).toBe(false);
    expect(result.failure?.status).toBe(500);
    expect(result.failure?.error).toBe(UPLOAD_FAILED_MESSAGE);
  });
});

/**
 * Issue #142. This endpoint is reachable with the anonymous session a public form link mints, and the
 * widget shows the body's `error` verbatim (`uploadErrorMessage` → `serverErrorText`). Its storage
 * catch used to interpolate the provider's exception into that body — an account name, an endpoint
 * host, a bucket, a credentials failure, and, from MJ's own `UploadFile`, the object path ending in
 * the respondent's file name. The respondent now reads one authored sentence and the operator reads
 * the detail, tied to the response and question, with that file name taken out of it.
 */
describe('runUpload — a storage failure tells the respondent nothing about the host (#142)', () => {
  /** Kept as a literal: the smoke suite and the widget see this exact text, not the constant. */
  const AUTHORED = 'Your file could not be uploaded. Please try again.';
  const PROVIDER_DETAIL = 'AuthorizationFailure: account acme-prod at https://acme-prod.blob.core.windows.net/forms rejected the SAS';

  let logged: string[];
  beforeEach(() => {
    logged = [];
    // `LogError` reaches console.error in production too, which is what the operator relies on.
    vi.spyOn(console, 'error').mockImplementation((...args: unknown[]) => {
      logged.push(args.map(String).join(' '));
    });
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  function failingStorage(where: 'UploadFile' | 'Config', thrown: unknown): UploadStorageEngine {
    const throws = vi.fn(async () => {
      throw thrown;
    });
    return where === 'UploadFile'
      ? storageEngine({ UploadFile: throws as unknown as UploadStorageEngine['UploadFile'] }).engine
      : storageEngine({ Config: throws as unknown as UploadStorageEngine['Config'] }).engine;
  }

  it('exports the authored sentence the smoke suite and widget depend on', () => {
    expect(UPLOAD_FAILED_MESSAGE).toBe(AUTHORED);
  });

  it('source-text pin: smoke:errors compares the upload 5xx against this same sentence', () => {
    // The smoke keeps its own copy because a .mjs cannot import this TypeScript constant, and its
    // comment points here as what catches the two drifting apart. Nothing else reads the smoke file.
    const smoke = readFileSync(
      fileURLToPath(new URL('../../../../../smoke/respondent-errors-path.mjs', import.meta.url)),
      'utf8',
    );
    const literal = smoke.match(/^const UPLOAD_FAILED = '([^']*)';$/m)?.[1];

    expect(literal, 'smoke/respondent-errors-path.mjs no longer declares UPLOAD_FAILED').toBeDefined();
    expect(literal).toBe(UPLOAD_FAILED_MESSAGE);
  });

  it.each([
    ['the upload throws', 'UploadFile' as const],
    ['configuring the engine throws', 'Config' as const],
  ])('returns the authored sentence, not the provider text, when %s', async (_what, where) => {
    const result = await runUpload(context({ storage: failingStorage(where, new Error(PROVIDER_DETAIL)) }), request());

    expect(result.ok).toBe(false);
    expect(result.failure).toEqual({ status: 500, error: AUTHORED });
  });

  it('does not echo a thrown non-Error value either', async () => {
    const result = await runUpload(context({ storage: failingStorage('UploadFile', PROVIDER_DETAIL) }), request());

    expect(result.failure).toEqual({ status: 500, error: AUTHORED });
  });

  it('logs the provider detail with the response, question and distribution it was for', async () => {
    await runUpload(
      context({ storage: failingStorage('UploadFile', new Error(PROVIDER_DETAIL)) }),
      request({ responseId: '0a1b2c3d-0000-4000-8000-000000000142', questionId: 'Q-FILE' }),
    );

    const line = logged.find((l) => l.includes(PROVIDER_DETAIL));
    expect(line).toBeDefined();
    expect(line).toContain('0a1b2c3d-0000-4000-8000-000000000142');
    // The definition's spelling, the same id the provenance ledger records.
    expect(line).toContain('q-file');
    expect(line).toContain('dist-1');
  });

  it("keeps the respondent's file name out of the logged detail", async () => {
    // MJ's own UploadFile names the object path in its errors, and the path ends in the file name.
    const file: ParsedFile = { ...pngFile(), filename: 'Jane Doe passport.png' };
    const upload = vi.fn(async (options: { fileName: string; pathPrefix?: string }) => {
      throw new Error(`FileStorageEngine.UploadFile: PutObject returned false for path '${options.pathPrefix}/${options.fileName}'`);
    });
    const storage = storageEngine({ UploadFile: upload as unknown as UploadStorageEngine['UploadFile'] }).engine;

    const result = await runUpload(context({ storage }), request({ file }));

    expect(result.failure).toEqual({ status: 500, error: AUTHORED });
    const line = logged.find((l) => l.includes('PutObject returned false'));
    expect(line).toBeDefined();
    expect(line).not.toContain('Jane Doe');
    expect(line).toContain('<storage key>');
  });

  it('keeps a dot-prefixed file name out of the logged detail, in either spelling MJ quotes', async () => {
    // MJ strips leading dots before it builds the key, so `PutObject` quotes the stripped name, while
    // its `MJ: Files` save failure quotes the name exactly as it was passed. Both in one message.
    const file: ParsedFile = { ...pngFile(), filename: '.Jane-Doe-resume.png' };
    const upload = vi.fn(async (options: { fileName: string; pathPrefix?: string }) => {
      const cleaned = options.fileName.replace(/^\.+/, '');
      throw new Error(
        `PutObject returned false for path '${options.pathPrefix}/${cleaned}'; `
          + `failed to save MJ: Files record for '${options.fileName}'`,
      );
    });
    const storage = storageEngine({ UploadFile: upload as unknown as UploadStorageEngine['UploadFile'] }).engine;

    await runUpload(context({ storage }), request({ file }));

    const line = logged.find((l) => l.includes('PutObject returned false'));
    expect(line).toBeDefined();
    expect(line).not.toContain('Jane-Doe');
  });

  it('keeps a dots-then-space file name out of the logged detail, as MJ trims it after stripping the dots', async () => {
    // MJ cleans the name as strip-leading-dots THEN trim, so `. Jane-Doe.png` is quoted as
    // `Jane-Doe.png` in the PutObject path but as the raw `. Jane-Doe.png` in the Files-record clause.
    const file: ParsedFile = { ...pngFile(), filename: '. Jane-Doe.png' };
    const upload = vi.fn(async (options: { fileName: string; pathPrefix?: string }) => {
      const cleaned = options.fileName.replace(/^\.+/, '').trim();
      throw new Error(
        `PutObject returned false for path '${options.pathPrefix}/${cleaned}'; `
          + `failed to save MJ: Files record for '${options.fileName}'`,
      );
    });
    const storage = storageEngine({ UploadFile: upload as unknown as UploadStorageEngine['UploadFile'] }).engine;

    await runUpload(context({ storage }), request({ file }));

    const line = logged.find((l) => l.includes('PutObject returned false'));
    expect(line).toBeDefined();
    expect(line).not.toContain('Jane-Doe');
  });

  it('refuses a non-GUID response id before storing anything', async () => {
    // Attacker-controlled: a non-GUID only fails later, after the bytes are stored, and makes the SQL
    // layer echo the whole batch (file name included) into the log. So it is refused at the boundary.
    const { engine, upload } = storageEngine();

    const result = await runUpload(
      context({ storage: engine }),
      request({ responseId: 'not-a-guid\n[Forms] forged' }),
    );

    expect(result.failure).toEqual({ status: 400, error: 'Invalid "responseId": expected a GUID.' });
    expect(upload).not.toHaveBeenCalled();
  });

  it('accepts an upper-case GUID response id', async () => {
    const result = await runUpload(context({}), request({ responseId: '0A1B2C3D-0000-4000-8000-000000000142' }));

    expect(result.ok).toBe(true);
  });

  it('refuses a GUID with surrounding whitespace, since the widget sends the id verbatim', async () => {
    const { engine, upload } = storageEngine();

    const result = await runUpload(
      context({ storage: engine }),
      request({ responseId: ' 0a1b2c3d-0000-4000-8000-000000000142\n' }),
    );

    expect(result.failure?.status).toBe(400);
    expect(upload).not.toHaveBeenCalled();
  });

  it('logs (none) when the widget sent no response id', async () => {
    await runUpload(context({ storage: failingStorage('UploadFile', new Error(PROVIDER_DETAIL)) }), request());

    const line = logged.find((l) => l.includes(PROVIDER_DETAIL));
    expect(line).toContain('response (none)');
    expect(line).not.toContain('undefined');
  });

  it('keeps the fields of a thrown non-Error object in the log', async () => {
    await runUpload(
      context({ storage: failingStorage('UploadFile', { code: 'AccountNotFound', detail: 'acme-prod' }) }),
      request(),
    );

    const line = logged.find((l) => l.includes('[Forms] upload storage failed'));
    expect(line).toContain('AccountNotFound');
    expect(line).toContain('acme-prod');
  });

  it('does not report a provenance writer that throws as a storage failure', async () => {
    // The writer's contract is to return false (see writeProvenanceRow). One that throws instead
    // propagates to the middleware's outer catch, which logs it and answers with its own sentence.
    const ctx = { ...context({}), recordProvenance: async (): Promise<boolean> => { throw new Error('ledger exploded'); } };

    await expect(runUpload(ctx, request())).rejects.toThrow('ledger exploded');
    expect(logged.some((l) => l.includes('upload storage failed'))).toBe(false);
  });
});

describe('runUpload — provenance', () => {
  it('records the upload so the file can later be proved to be this respondent’s', async () => {
    const result = await runUpload(context({}), request({ responseId: '0a1b2c3d-0000-4000-8000-000000000042' }));

    expect(result.ok).toBe(true);
    expect(recordedProvenance).toHaveLength(1);
    expect(recordedProvenance[0]).toMatchObject({ responseId: '0a1b2c3d-0000-4000-8000-000000000042' });
  });

  it('fails the upload when provenance cannot be recorded', async () => {
    const result = await runUpload(context({ provenanceFails: true }), request());

    // Fail closed. A file with no provenance row is unusable — submit will reject it — so
    // returning its id would hand the respondent a successful-looking upload that then silently
    // breaks their submission.
    expect(result.ok).toBe(false);
    expect(result.failure?.status).toBe(500);
  });

  /**
   * #203 closed this door LAST. The embed-origin gate shipped on `PublishedForm` and
   * `SubmitFormResponse` -- the "two doors" the change reasons about -- while `/forms/upload` is a
   * third door on the same public path, reached by the same widget with the same anonymous session
   * and resolved through the SAME `resolvePublishedDefinition`. Measured on a live branch host
   * before this gate existed: with AllowedOrigins=["https://careers.acme.com"] a caller on
   * https://evil.example was refused by the submit and still stored bytes plus an `MJ: Files` row
   * here. A refusal that only covers some of a distribution's doors is not fail-closed.
   */
  describe('embed origin (#203)', () => {
    it('refuses an upload whose Origin is not on the distribution allowlist', async () => {
      const { engine, upload } = storageEngine();
      const result = await runUpload(
        context({
          storage: engine,
          allowedOrigins: '["https://careers.acme.com"]',
          requestOrigin: 'https://evil.example',
        }),
        request(),
      );
      expect(result.ok).toBe(false);
      expect(result.failure?.status).toBe(403);
      // The respondent-facing sentence is the SAME one the submit door uses, so a prober cannot
      // tell the two apart and a respondent is not taught a second vocabulary.
      expect(result.failure?.error).toBe(FOREIGN_ORIGIN_MESSAGE);
      // The point of the gate: nothing was stored.
      expect(upload).not.toHaveBeenCalled();
      expect(recordedProvenance).toHaveLength(0);
    });

    it('refuses an upload that sends no Origin at all once a list is authored', async () => {
      const { engine, upload } = storageEngine();
      const result = await runUpload(
        context({ storage: engine, allowedOrigins: '["https://careers.acme.com"]' }),
        request(),
      );
      expect(result.ok).toBe(false);
      expect(result.failure?.status).toBe(403);
      expect(upload).not.toHaveBeenCalled();
    });

    it('admits an upload from an origin the author listed', async () => {
      const { engine, upload } = storageEngine();
      const result = await runUpload(
        context({
          storage: engine,
          allowedOrigins: '["https://careers.acme.com"]',
          requestOrigin: 'https://careers.acme.com',
        }),
        request(),
      );
      expect(result.ok).toBe(true);
      expect(upload).toHaveBeenCalledTimes(1);
    });

    it('admits an upload when the distribution authored nothing, whatever the Origin', async () => {
      const { engine, upload } = storageEngine();
      const result = await runUpload(
        context({ storage: engine, allowedOrigins: null, requestOrigin: 'https://evil.example' }),
        request(),
      );
      expect(result.ok).toBe(true);
      expect(upload).toHaveBeenCalledTimes(1);
    });

    it('refuses everyone when the authored value parses to nothing usable', async () => {
      const { engine, upload } = storageEngine();
      const result = await runUpload(
        context({ storage: engine, allowedOrigins: 'not json', requestOrigin: 'https://careers.acme.com' }),
        request(),
      );
      expect(result.ok).toBe(false);
      expect(result.failure?.status).toBe(403);
      expect(upload).not.toHaveBeenCalled();
    });
  });
});

/**
 * An upload for a response that is already sealed stores nothing (409).
 *
 * The widget now waits for its uploads before it submits, so this is the server's half of the same
 * rule: a file that arrives after the response it names was finished can never become one of its
 * answers. Storing it anyway left an `MJ: Files` row and a ledger row no answer would ever reference
 * — 21 of them on the dev database before the widget waited — and gave the respondent no hint that
 * their file did not make it in.
 */
describe('runUpload — a response that is already submitted', () => {
  const RESPONSE_ID = '6d63fa23-00af-44de-a74d-7483feabb1aa';

  it.each(['Complete', 'Disqualified'])('refuses (409) an upload for a %s response and stores nothing', async (status) => {
    const { engine, upload } = storageEngine();
    const result = await runUpload(
      context({ storage: engine, responses: { [RESPONSE_ID]: status } }),
      request({ responseId: RESPONSE_ID }),
    );

    expect(result.ok).toBe(false);
    expect(result.failure).toEqual({ status: 409, error: RESPONSE_ALREADY_SUBMITTED_MESSAGE });
    expect(upload).not.toHaveBeenCalled();
    expect(recordedProvenance).toHaveLength(0);
  });

  it('refuses (409) a Complete response with no open edit (EditOpenRevision null)', async () => {
    const { engine, upload } = storageEngine();
    const result = await runUpload(
      context({
        storage: engine,
        responses: { [RESPONSE_ID]: { status: 'Complete', distributionId: 'dist-1', editOpenRevision: null } },
      }),
      request({ responseId: RESPONSE_ID }),
    );

    expect(result.ok).toBe(false);
    expect(result.failure).toEqual({ status: 409, error: RESPONSE_ALREADY_SUBMITTED_MESSAGE });
    expect(upload).not.toHaveBeenCalled();
    expect(recordedProvenance).toHaveLength(0);
  });

  it('accepts an upload to a Complete response with an open edit (EditOpenRevision set)', async () => {
    const { engine, upload } = storageEngine();
    const result = await runUpload(
      context({
        storage: engine,
        responses: {
          [RESPONSE_ID]: {
            status: 'Complete',
            distributionId: 'dist-1',
            formVersionId: 'ver-old',
            editOpenRevision: 2,
          },
        },
      }),
      request({ responseId: RESPONSE_ID, questionId: 'q-old-file' }),
    );

    expect(result.ok).toBe(true);
    expect(upload).toHaveBeenCalledOnce();
    expect(recordedProvenance).toHaveLength(1);
    expect(recordedProvenance[0]?.questionId).toBe('q-old-file');
  });

  it('stores the file for a response that is still a draft', async () => {
    const { engine, upload } = storageEngine();
    const result = await runUpload(
      context({ storage: engine, responses: { [RESPONSE_ID]: 'Partial' } }),
      request({ responseId: RESPONSE_ID }),
    );

    expect(result.ok).toBe(true);
    expect(upload).toHaveBeenCalledOnce();
  });

  it('stores the file for a response id with no row yet (an upload before the first autosave)', async () => {
    const { engine, upload } = storageEngine();
    const result = await runUpload(context({ storage: engine, responses: {} }), request({ responseId: RESPONSE_ID }));

    expect(result.ok).toBe(true);
    expect(upload).toHaveBeenCalledOnce();
  });

  it('reads the response as the system user, by its id — the respondent role cannot read responses', async () => {
    const responseReads: { filter: string | undefined; user: UserInfo | undefined }[] = [];
    await runUpload(context({ responses: {}, responseReads }), request({ responseId: RESPONSE_ID }));

    expect(responseReads).toHaveLength(1);
    expect(responseReads[0].user).toBe(SYSTEM);
    expect(responseReads[0].filter).toContain(RESPONSE_ID);
  });

  it('only looks inside the distribution the upload resolved, so it says nothing about another form', async () => {
    // Without the scope, any anonymous caller holding a response id from ANY form could learn
    // whether it was finished: 409 for sealed, 200 for not. Scoped, a response elsewhere reads as
    // no row and the upload goes ahead — exactly what happened before this guard existed.
    const responseReads: { filter: string | undefined; user: UserInfo | undefined }[] = [];
    const { engine, upload } = storageEngine();
    const result = await runUpload(
      context({
        storage: engine,
        responseReads,
        responses: { [RESPONSE_ID]: { status: 'Complete', distributionId: 'dist-other' } },
      }),
      request({ responseId: RESPONSE_ID }),
    );

    expect(responseReads[0].filter).toContain("FormDistributionID='dist-1'");
    expect(result.ok).toBe(true);
    expect(upload).toHaveBeenCalledOnce();
  });

  it('does not read anything when the upload names no response', async () => {
    const responseReads: { filter: string | undefined; user: UserInfo | undefined }[] = [];
    const result = await runUpload(context({ responseReads }), request({ responseId: undefined }));

    expect(result.ok).toBe(true);
    expect(responseReads).toHaveLength(0);
  });

  it('fails closed (503) when the response cannot be read, and stores nothing', async () => {
    const { engine, upload } = storageEngine();
    const result = await runUpload(
      context({ storage: engine, responseReadFails: true }),
      request({ responseId: RESPONSE_ID }),
    );

    expect(result.failure).toEqual({ status: 503, error: UPLOAD_FAILED_MESSAGE });
    expect(upload).not.toHaveBeenCalled();
  });
});

describe('runUpload — a response pinned to an older version (identified-respondents plan Task A3)', () => {
  const RESPONSE_ID = '6d63fa23-00af-44de-a74d-7483feabb1aa';

  it('accepts a file for a question on the version the response is pinned to', async () => {
    const { engine, upload } = storageEngine();
    const result = await runUpload(
      context({ storage: engine, responses: { [RESPONSE_ID]: { status: 'Partial', distributionId: 'dist-1', formVersionId: 'ver-old' } } }),
      request({ responseId: RESPONSE_ID, questionId: 'q-old-file' }),
    );

    expect(result.ok).toBe(true);
    expect(upload).toHaveBeenCalledOnce();
    expect(recordedProvenance[0]?.questionId).toBe('q-old-file');
  });

  it('refuses a question only the CURRENT version has, for a response pinned to the old one', async () => {
    const { engine, upload } = storageEngine();
    const result = await runUpload(
      context({ storage: engine, responses: { [RESPONSE_ID]: { status: 'Partial', distributionId: 'dist-1', formVersionId: 'ver-old' } } }),
      request({ responseId: RESPONSE_ID, questionId: 'q-file' }),
    );

    expect(result.failure?.status).toBe(400);
    expect(upload).not.toHaveBeenCalled();
  });

  it('a response with no row yet uploads against the current version', async () => {
    const { engine, upload } = storageEngine();
    const result = await runUpload(context({ storage: engine, responses: {} }), request({ responseId: RESPONSE_ID, questionId: 'q-old-file' }));

    expect(result.failure?.status).toBe(400);
    expect(upload).not.toHaveBeenCalled();
  });
});

describe('runUpload — stage timing', () => {
  it('times the stages a slow upload could be spending its time in, when given a timer', async () => {
    const timer = new StageTimer();
    const result = await runUpload(
      { ...context({ responses: {} }), timer },
      request({ responseId: '6d63fa23-00af-44de-a74d-7483feabb1aa' }),
    );

    expect(result.ok).toBe(true);
    const names = timer.header().split(', ').map((entry) => entry.split(';')[0]);
    expect(names).toEqual(['resolve', 'response', 'store', 'record']);
  });

  it('runs exactly as before without one', async () => {
    const result = await runUpload(context({}), request());
    expect(result.ok).toBe(true);
  });
});

describe('runUpload — revoked recipient scope (B3)', () => {
  const RECIPIENT_ID = 'b7c1a2d3-0000-4000-8000-0000000000a1';

  it('refuses (403) an upload with a revoked recipient scope and stores nothing', async () => {
    const { engine, upload } = storageEngine();
    const result = await runUpload(
      context({
        storage: engine,
        scopeResourceId: RECIPIENT_ID,
        recipients: { [RECIPIENT_ID]: { status: 'Revoked', distributionId: 'dist-1' } },
      }),
      request(),
    );

    expect(result.ok).toBe(false);
    expect(result.failure).toEqual({ status: 403, error: FORM_UNAVAILABLE_MESSAGE });
    expect(upload).not.toHaveBeenCalled();
    expect(recordedProvenance).toHaveLength(0);
  });

  it('fails closed (503) when the recipient read fails and stores nothing', async () => {
    const { engine, upload } = storageEngine();
    const result = await runUpload(
      context({
        storage: engine,
        scopeResourceId: RECIPIENT_ID,
        recipientReadFails: true,
      }),
      request(),
    );

    expect(result.ok).toBe(false);
    expect(result.failure).toEqual({ status: 503, error: UPLOAD_FAILED_MESSAGE });
    expect(upload).not.toHaveBeenCalled();
    expect(recordedProvenance).toHaveLength(0);
  });

  it('accepts an upload for a non-revoked recipient scope', async () => {
    const { engine, upload } = storageEngine();
    const result = await runUpload(
      context({
        storage: engine,
        scopeResourceId: RECIPIENT_ID,
        recipients: { [RECIPIENT_ID]: { status: 'Opened', distributionId: 'dist-1' } },
      }),
      request(),
    );

    expect(result.ok).toBe(true);
    expect(upload).toHaveBeenCalledOnce();
  });
});
