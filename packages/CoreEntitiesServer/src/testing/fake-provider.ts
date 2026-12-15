/**
 * Test double for the MJ server provider — the slice of `DatabaseProviderBase` that Forms' server
 * code touches, typed against the real interfaces (no `any`) and cast once at the boundary where
 * the fake is handed to code expecting the full class.
 *
 * Lives here, behind the package's `./testing` subpath, because every server-side layer tests
 * against it: the entity server subclasses and engines in this package, and the public-submit
 * pipeline in `forms-server`. It is NOT exported from the package's runtime entry (`.`), so a host
 * that loads the package never evaluates it.
 *
 * What it models, and why each piece exists:
 *  - `RunView` / `RunViews` with `ExtraFilter` emulation, because a fake that ignores a filter lets
 *    a lookup that matches nothing pass a test written to prove it matches something.
 *  - `GetEntityObject` handing back recording entities, so a test asserts on what was WRITTEN.
 *  - Entity transactions (`SupportsEntityTransactions`, `BeginEntityTransaction`) with savepoint
 *    nesting and rollback, so `RunInEntityTransaction` from `@memberjunction/core` runs its real
 *    code path against it and a rolled-back unit of work leaves no recorded writes behind.
 *  - `ExecuteSQL`, recording every statement and answering from a script, so code that reads under
 *    a row lock or counts affected rows (`Dialect.AffectedRowCountSQL`) can be driven and asserted.
 *  - Connections and row locks (PR review M7): `forkConnection()` opens another connection to the
 *    SAME database (tables, responses, distribution, lock registry) with its own transaction stack,
 *    as a pool hands each concurrent request its own. The row-lock procedures
 *    (`spFormResponseLockRow`, `spFormDistributionRecipientLockRow`, and `spClaimRecipientResponse`'s
 *    UPDLOCK on the recipient row) take a per-row lock owned by the calling connection's open
 *    transaction — reentrant for that transaction, waited on by every other connection, released when
 *    the outermost transaction settles. A rollback undoes exactly its own writes (a per-write journal,
 *    never a snapshot), so another connection's commit in the meantime survives it.
 */
import { randomUUID } from 'node:crypto';
import type {
  DatabaseProviderBase,
  EntityInfo,
  EntityTransactionScope,
  EntityUserPermissionInfo,
  RunQueryParams,
  RunQueryResult,
  RunViewParams,
  RunViewResult,
  UserInfo,
} from '@memberjunction/core';
import { IsPlatformSQL } from '@memberjunction/core';
import type {
  PublishedFormDefinition,
  mjBizAppsFormsFormDistributionEntityType,
  mjBizAppsFormsFormResponseEntityType,
  mjBizAppsFormsFormVersionEntityType,
} from '@mj-biz-apps/forms-entities';

/** A recorded entity save, captured by the fake provider for assertions. */
export interface SavedRecord {  // case-violation-ok-legacy-back-compat: Legacy exported type contract (>14d) — renaming breaks consumers
  entityName: string;
  values: Record<string, unknown>;
}

/** Per-entity create-permission map for the scope check. */
export type CreatePermissions = Record<string, boolean>;

/** A stored FormResponse row the fake returns from session-response lookups. */
export interface ExistingResponseRow {
  ID: string;
  /** Every status a real row can hold, `Disqualified` included — the gates must see it too. */
  Status: mjBizAppsFormsFormResponseEntityType['Status'];
  FormVersionID: string;
  AnonymousSessionID: string;
  /** Optional stored SourceMetadata JSON, exercised by the client-id LIKE proof lookups. */
  SourceMetadata?: string;
  /** The link the response came through — what binds a resume session to a link (#303 Task 8). */
  FormDistributionID?: string;
  /** Which submission the stored answers are (edit after submit, identified-respondents plan A4). Absent reads as 1. */
  SubmissionRevision?: number;
  /** The revision an owner reopened for editing; absent/null = no edit open. */
  EditOpenRevision?: number | null;
}

/** Configuration for {@link makeFakeProvider}. */
export interface FakeProviderConfig {  // case-violation-ok-legacy-back-compat: Legacy exported type contract (>14d) — renaming breaks consumers
  distribution?: mjBizAppsFormsFormDistributionEntityType;
  /**
   * The `Status` of the form behind {@link distribution}, which the respondent path reads (a form
   * must be Published to be served — #303 Task 8). Defaults to `Published`; served only when a
   * `distribution` fixture is set and `MJ_BizApps_Forms: Forms` has no generic table.
   */
  formStatus?: string;
  version?: mjBizAppsFormsFormVersionEntityType;
  /** Existing completed-response count returned for the form-quota count query. */
  formResponseCount?: number;
  /** Per-entity CanCreate for the scope check; an entity absent from the map is refused. */
  createPermissions?: CreatePermissions;
  /**
   * Per-entity CanUpdate, for the authoring operations' `Authorize` (which require Update on
   * `MJ_BizApps_Forms: Forms`). An entity absent from the map is refused, like `createPermissions`.
   */
  updatePermissions?: Record<string, boolean>;
  /**
   * Per-entity CanRead, for the reporting operations' `Authorize` (Read on the Forms entities they
   * report from). Unlike the create and update maps, an entity ABSENT from this map is readable: every
   * spec written before reads were checked assumed so.
   */
  readPermissions?: Record<string, boolean>;
  /**
   * The effective READ row filter each entity applies to every user (`GetEffectiveRowFilterWhereClause`),
   * as a role's RLS filter or an API key's row filter would. Unlisted: none. The fake does not apply
   * it to reads; it only reports it, which is what code deciding whether to elevate asks for.
   */
  rowFilters?: Record<string, string>;
  /** Force a RunView failure for a given entity name (to exercise fail-closed paths). */
  failRunViewFor?: string;
  /**
   * Saved queries `RunQuery` answers, by `QueryName`: a function of the call's `Parameters` returning
   * the rows, or `{ error }` to fail the run as a database error would. A query not named here fails
   * with "query not found", as MJ does for an unknown name.
   */
  queries?: Record<string, FakeQuery>;
  /** Force a Save() to return false for a given entity name. */
  failSaveFor?: string;
  /**
   * Force a generic-table entity's Save() to return false when this says so — for failing ONE row
   * of several, which is what a rollback test needs (the rows saved before it must be undone).
   * Return a string instead of `true` to fail with that message on `LatestResult.CompleteMessage`
   * — how a test stands in for a specific database error, such as a unique-index violation.
   */
  failSaveWhen?: (entityName: string, values: Record<string, unknown>) => boolean | string;
  /**
   * Force a generic-table entity's Delete() to return false when this says so (a string is the
   * failure message) — for failing ONE delete of several, so a rollback test can see the deletes
   * before it undone.
   */
  failDeleteWhen?: (entityName: string, values: Record<string, unknown>) => boolean | string;
  /**
   * Existing FormResponse rows the session-response lookup should return. The fake filters
   * these by the requested `Status` (parsed out of the ExtraFilter). Used to exercise dedupe
   * (a Complete row) and partial upsert/promotion (a Partial row).
   */
  existingResponses?: ExistingResponseRow[];
  /**
   * FormResponse rows that already exist in the "database" for PK-collision + Load purposes but
   * are INVISIBLE to `RunView` lookups — modeling the TOCTOU race window in which a concurrent
   * request has committed the row after this request's dedupe/adopt SELECTs already ran and
   * missed. A CREATE targeting one of these ids collides on the primary key (as real SQL Server
   * would), and the subsequent recovery `Load` finds it.
   */
  concurrentlyCreated?: ExistingResponseRow[];
  /**
   * `MJ: File Entity Record Links` rows the link view should return. Returned unfiltered: the
   * target is asserted on the WRITTEN row instead, which is where getting it wrong would matter.
   */
  fileLinks?: { ID: string; FileID: string }[];
  /** `FormUpload` rows for the response under test — what Forms is allowed to unlink. */
  responseUploads?: { FileID: string }[];
  /**
   * `FormResponseAnswer` rows already stored against the response — what a re-save has to clear
   * before it re-inserts. Returned unfiltered; the tests that use these assert on what was
   * DELETED, which is where getting it wrong matters.
   *
   * The fake returned an empty list for this entity until answer durability was under test, so
   * "the prior answers were cleared" and "there were none" were indistinguishable — and the
   * window in which a response holds neither its old answers nor its new ones was untestable.
   */
  existingAnswers?: ({ ID: string; QuestionID?: string } & Partial<Record<'TextValue' | 'NumericValue' | 'DateValue' | 'BooleanValue' | 'JSONValue' | 'FileID', unknown>>)[];
  /**
   * Generic rows per entity name. An entity named here is served ONLY from its table — the
   * special-purpose fixtures above (`distribution`, `version`, …) are ignored for it — with
   * `RunView` honouring `Column='value'` equalities and `Status IN (…)` in the filter, all three
   * result types, and `entity_object` rows that write back to the table when saved. The table is
   * live: tests may read it after the code under test ran.
   */
  tables?: Record<string, FakeRow[]>;
  /**
   * How `ExecuteSQL` answers. Scripts are tried in order; the first whose `match` hits the statement
   * supplies its rows (or throws `error`). An unmatched statement returns no rows — and is still
   * recorded in `statements`, which is where a test asserts what was sent.
   */
  sql?: FakeSqlScript[];
  /** Which dialect the provider reports. Defaults to `sqlserver`. */
  platform?: 'sqlserver' | 'postgresql';
  /** Report `SupportsEntityTransactions = false`, to drive a caller's no-transaction path. */
  noTransactions?: boolean;
  /**
   * Hand code under test something other than the bare table record for a generic-table entity —
   * typically a real entity SERVER subclass over a fake base that writes through to `record` — so
   * its overrides run on rows that `RunView` and `GetEntityObject` return. Applied to both.
   */
  wrapEntity?: (entityName: string, record: FakeTableRecord) => unknown;
}

/**
 * A generic-table entity as the fake builds it: the row's columns as properties, plus the slice of
 * `BaseEntity` the fake implements. `Save()` writes every column back to the table row.
 */
export interface FakeTableRecord {
  [column: string]: unknown;
  readonly IsSaved: boolean;
  LatestResult: { CompleteMessage: string };
  NewRecord(): boolean;
  Load(id: string): Promise<boolean>;
  Save(): Promise<boolean>;
  Delete(): Promise<boolean>;
}

/** One row of a generic {@link FakeProviderConfig.tables} entry. Must carry its primary key `ID`. */
export type FakeRow = Record<string, unknown> & { ID: string };

/** How the fake answers one saved query (see {@link FakeProviderConfig.queries}). */
export type FakeQuery = ((parameters: Record<string, unknown>) => Record<string, unknown>[]) | { error: string };  // case-violation-ok-legacy-back-compat: Legacy exported type contract (>14d) — renaming breaks consumers

/** One `RunView` or `RunQuery` call, and the user it ran as — what a spec asserts an identity on. */
export interface RecordedCall<P> {  // case-violation-ok-legacy-back-compat: Legacy exported type contract (>14d) — renaming breaks consumers
  params: P;
  user: UserInfo | undefined;
}

/** One scripted answer for `ExecuteSQL`. */
export interface FakeSqlScript {  // case-violation-ok-legacy-back-compat: Legacy exported type contract (>14d) — renaming breaks consumers
  match: RegExp | string;
  /** The rows to answer with — or a function of the statement, to answer from a table it names. */
  rows?: Record<string, unknown>[] | ((sql: string) => Record<string, unknown>[]);
  /** Make the statement fail, as a database error would. */
  error?: string;
}

/** One statement `ExecuteSQL` received, and whether a transaction was open when it ran. */
export interface RecordedStatement {  // case-violation-ok-legacy-back-compat: Legacy exported type contract (>14d) — renaming breaks consumers
  sql: string;
  parameters: unknown[] | undefined;
  inTransaction: boolean;
}

/** The fake provider plus inspection handles for tests. */
export interface FakeProvider {  // case-violation-ok-legacy-back-compat: Published exported type contract — preserved for zero-breakage rollout
  provider: DatabaseProviderBase;
  saved: SavedRecord[];
  /** Rows `Delete()`d, so a test can assert a removal and not just an absence. */
  deleted: SavedRecord[];
  distribution?: mjBizAppsFormsFormDistributionEntityType;
  /**
   * THIS connection's transaction boundaries in order: `begin`, `begin:nested`, `commit`,
   * `commit:nested`, `rollback`, `rollback:nested`. A rollback also removes from `saved` / `deleted`
   * (and undoes table, response and recipient-link writes) everything THIS connection recorded since
   * its own begin, as a database would — and nothing another connection wrote.
   */
  transactions: string[];
  /** Every `ExecuteSQL` call, in order. */
  statements: RecordedStatement[];
  /** The live generic tables (see {@link FakeProviderConfig.tables}). */
  tables: Record<string, FakeRow[]>;
  /** Every `RunView` (including each one of a `RunViews` batch), in order, with its user. */
  viewCalls: RecordedCall<RunViewParams>[];
  /** Every `RunQuery`, in order, with its user. */
  queryCalls: RecordedCall<RunQueryParams>[];
  /** The persistent FormResponse rows as the fake database holds them now (writes included). */
  responses: ReadonlyMap<string, ExistingResponseRow>;
  /** The database's row locks, shared by every connection (see {@link FakeLockRegistry}). */
  locks: FakeLockRegistry;
  /** Per-connection seams a concurrency test pauses a caller at. */
  hooks: FakeConnectionHooks;
  /**
   * Another connection to the same database: same tables, responses, distribution, recorded writes
   * and statements, and lock registry; its own transaction stack (depth, journal, `transactions`)
   * and its own {@link hooks}. One per concurrent caller, as on a real pool.
   */
  forkConnection(): FakeProvider;
}

/** Seams on one connection, read at call time so a test may set or clear them mid-run. */
export interface FakeConnectionHooks {  // case-violation-ok-legacy-back-compat: Published exported type contract — preserved for zero-breakage rollout
  /**
   * Awaited after an entity `Load` on this connection has read its row and before it returns — the
   * point between a read under a lock and the write it decides, where a race would interleave.
   */
  afterLoad?: (entityName: string, id: string) => Promise<void>;
}

const FORM_RESPONSE_ENTITY = 'MJ_BizApps_Forms: Form Responses';
const FORM_RESPONSE_ANSWER_ENTITY = 'MJ_BizApps_Forms: Form Response Answers';
const FORM_DISTRIBUTION_ENTITY = 'MJ_BizApps_Forms: Form Distributions';
const FORM_VERSION_ENTITY = 'MJ_BizApps_Forms: Form Versions';
const FORM_ENTITY = 'MJ_BizApps_Forms: Forms';
const FORM_UPLOAD_ENTITY = 'MJ_BizApps_Forms: Form Uploads';
/** MJ core's file-link entity; the file-link reconciler in forms-server reads and writes it. */
const FILE_ENTITY_RECORD_LINK_ENTITY = 'MJ: File Entity Record Links';
const CLAIM_RECIPIENT_PROC = /spClaimRecipientResponse/i;
const CLAIM_RECIPIENTS_FOR_SEND_PROC = /spClaimRecipientsForSend/i;
const RESPONSE_LOCK_PROC = /spFormResponseLockRow/i;
const RECIPIENT_LOCK_PROC = /spFormDistributionRecipientLockRow/i;

/**
 * The row a statement locks, as a registry key (`<table>:<id>`), or `null` for a statement that
 * takes no row lock. `spClaimRecipientResponse` UPDLOCKs the recipient row — the same lock as
 * `spFormDistributionRecipientLockRow`, so both name the same key.
 */
function rowLockKeyOf(sql: string): string | null {
  if (RESPONSE_LOCK_PROC.test(sql)) {
    return rowLockKey('FormResponse', claimArgOf(sql, 'ID'));
  }
  if (RECIPIENT_LOCK_PROC.test(sql)) {
    return rowLockKey('FormDistributionRecipient', claimArgOf(sql, 'ID'));
  }
  if (CLAIM_RECIPIENT_PROC.test(sql)) {
    return rowLockKey('FormDistributionRecipient', claimArgOf(sql, 'RecipientID'));
  }
  return null;
}

function rowLockKey(table: string, id: string | null): string | null {
  const normalized = (id ?? '').trim().toLowerCase();
  return normalized ? `${table}:${normalized}` : null;
}

/**
 * The database's row locks: one exclusive holder per row, the holder being one connection's open
 * physical transaction (an opaque owner token). Reentrant for its holder, as SQL Server's are — a
 * recipient first save takes its recipient row twice in one transaction. A statement outside any
 * transaction (owner `null`) waits for a holder like any other, then holds nothing: an autocommit
 * statement's lock ends with the statement.
 */
export class FakeLockRegistry {
  private readonly holders = new Map<string, object>();
  private readonly waiters = new Map<string, (() => void)[]>();
  private waitListeners: (() => void)[] = [];

  /** The keys (`FormResponse:<id>`, `FormDistributionRecipient:<id>`) held right now. */
  public held(): string[] {  // case-violation-ok-legacy-back-compat: Published public API / selector binding — preserved for zero-breakage rollout
    return [...this.holders.keys()];
  }

  /** Resolves the next time any caller has to wait for a row another transaction holds. */
  public whenWaiting(): Promise<void> {  // case-violation-ok-legacy-back-compat: Published public API / selector binding — preserved for zero-breakage rollout
    return new Promise<void>((resolve) => {
      this.waitListeners.push(resolve);
    });
  }

  public async acquire(key: string, owner: object | null): Promise<void> {  // case-violation-ok-legacy-back-compat: Published public API / selector binding — preserved for zero-breakage rollout
    for (;;) {
      const holder = this.holders.get(key);
      if (holder === undefined || holder === owner) {
        break;
      }
      await this.waitFor(key);
    }
    if (owner !== null) {
      this.holders.set(key, owner);
    }
  }

  /** Release every row `owner` holds and wake whoever waits on them (each re-checks). */
  public releaseAll(owner: object): void {  // case-violation-ok-legacy-back-compat: Published public API / selector binding — preserved for zero-breakage rollout
    for (const [key, holder] of [...this.holders]) {
      if (holder !== owner) {
        continue;
      }
      this.holders.delete(key);
      const queue = this.waiters.get(key) ?? [];
      this.waiters.delete(key);
      for (const wake of queue) {
        wake();
      }
    }
  }

  private waitFor(key: string): Promise<void> {
    return new Promise<void>((resolve) => {
      const queue = this.waiters.get(key) ?? [];
      queue.push(resolve);
      this.waiters.set(key, queue);
      for (const listener of this.waitListeners.splice(0)) {
        listener();
      }
    });
  }
}

function claimArgOf(sql: string, name: string): string | null {
  const match = new RegExp(`@${name}\\s*=\\s*(NULL|'((?:[^']|'')*)'|([0-9]+))`, 'i').exec(sql);
  if (!match || match[1].toUpperCase() === 'NULL') {
    return null;
  }
  return match[2] !== undefined ? match[2].replace(/''/g, "'") : (match[3] ?? null);
}

function parseRecipientIdFilter(raw: string | null): Set<string> | null {
  if (raw === null) {
    return null;
  }
  const parsed = JSON.parse(raw) as unknown;
  if (!Array.isArray(parsed)) {
    throw new Error('spClaimRecipientsForSend: @RecipientIDs must be a valid JSON array of GUIDs.');
  }
  return new Set(
    parsed.filter((entry): entry is string => typeof entry === 'string').map((entry) => entry.trim().toLowerCase()),
  );
}

function toFakeDate(value: unknown): Date | null {
  if (value instanceof Date) {
    return value;
  }
  if (typeof value === 'string' && value.trim().length > 0) {
    const parsed = new Date(value);
    return Number.isNaN(parsed.getTime()) ? null : parsed;
  }
  return null;
}

/** One row `spClaimRecipientsForSend` returns: its id, this claim's stamp, and its pre-claim reminder state. */
interface FakeClaimedRow {
  ID: string;
  ClaimedAt: Date;
  PreviousLastReminderAt: Date | null;
  PreviousReminderCount: number;
}

/** The procedure's OUTPUT row for `row`, read BEFORE the claim writes it (`deleted.*`), stamped `now`. */
function claimedRowOf(row: FakeRow, now: Date): FakeClaimedRow {
  return {
    ID: String(row.ID),
    ClaimedAt: now,
    PreviousLastReminderAt: toFakeDate(row.LastReminderAt),
    PreviousReminderCount: typeof row.ReminderCount === 'number' ? row.ReminderCount : 0,
  };
}

function emulateClaimRecipientsForSend(
  sql: string,
  tables: Record<string, FakeRow[]>,
  fallbackDistribution: mjBizAppsFormsFormDistributionEntityType | undefined,
  responseStore: ResponseStore,
): FakeClaimedRow[] {
  const distributionId = (claimArgOf(sql, 'DistributionID') ?? '').trim().toLowerCase();
  const kind = (claimArgOf(sql, 'Kind') ?? '').trim().toLowerCase();
  const cutoffRaw = claimArgOf(sql, 'Cutoff');
  const maxRaw = claimArgOf(sql, 'Max');
  const leaseRaw = claimArgOf(sql, 'LeaseSeconds');
  const recipientFilter = parseRecipientIdFilter(claimArgOf(sql, 'RecipientIDs'));
  const max = maxRaw ? Number(maxRaw) : 500;
  const leaseSeconds = leaseRaw !== null ? Number(leaseRaw) : 600;
  if (!distributionId || !Number.isFinite(max) || max <= 0) {
    return [];
  }
  const recipients = tables['MJ_BizApps_Forms: Form Distribution Recipients'] ?? [];
  const now = new Date();
  const leaseCutoffMs = now.getTime() - leaseSeconds * 1000;
  if (kind === 'invite') {
    const claimed: FakeClaimedRow[] = [];
    for (const row of recipients) {
      if (claimed.length >= max) break;
      if (String(row.FormDistributionID ?? '').trim().toLowerCase() !== distributionId) continue;
      if (recipientFilter && !recipientFilter.has(String(row.ID ?? '').trim().toLowerCase())) continue;
      const status = String(row.Status ?? '');
      const hasToken = typeof row.InviteToken === 'string' && row.InviteToken.trim().length > 0;
      const hasError = typeof row.LastSendError === 'string' && row.LastSendError.trim().length > 0;
      const claimedAt = toFakeDate(row.InviteClaimedAt);
      const leaseExpired = claimedAt === null || claimedAt.getTime() <= leaseCutoffMs;
      if (status === 'Pending' || (status === 'Invited' && (!hasToken || hasError || claimedAt !== null) && leaseExpired)) {
        row.Status = 'Invited';
        row.InvitedAt = row.InvitedAt ?? now;
        const before = claimedRowOf(row, now);
        row.InviteClaimedAt = now;
        claimed.push(before);
      }
    }
    return claimed;
  }
  if (kind === 'reminder') {
    const distRows = tables[FORM_DISTRIBUTION_ENTITY] ?? [];
    const dist =
      distRows.find((d) => String(d.ID ?? '').trim().toLowerCase() === distributionId) ??
      (fallbackDistribution && String(fallbackDistribution.ID ?? '').trim().toLowerCase() === distributionId
        ? (fallbackDistribution as unknown as FakeRow)
        : undefined);
    if (!dist || dist.Status !== 'Active' || dist.IsActive !== true) {
      return [];
    }
    const openAt = toFakeDate(dist.OpenAt);
    const closeAt = toFakeDate(dist.CloseAt);
    if ((openAt && openAt.getTime() > now.getTime()) || (closeAt && closeAt.getTime() <= now.getTime())) {
      return [];
    }
    const maxResponses = typeof dist.MaxResponses === 'number' ? dist.MaxResponses : null;
    const responseCount = typeof dist.ResponseCount === 'number' ? dist.ResponseCount : 0;
    if (maxResponses !== null && responseCount >= maxResponses) {
      return [];
    }
    const maxReminders = typeof dist.MaxReminders === 'number' ? dist.MaxReminders : 0;
    const intervalDays = typeof dist.ReminderIntervalDays === 'number' ? dist.ReminderIntervalDays : null;
    if (maxReminders <= 0 || (!cutoffRaw && (intervalDays === null || intervalDays <= 0))) {
      return [];
    }
    const cutoff = cutoffRaw
      ? new Date(cutoffRaw)
      : new Date(now.getTime() - (intervalDays as number) * 86_400_000);
    const tableResponses = tables[FORM_RESPONSE_ENTITY] ?? [];
    const claimed: FakeClaimedRow[] = [];
    for (const row of recipients) {
      if (claimed.length >= max) break;
      if (String(row.FormDistributionID ?? '').trim().toLowerCase() !== distributionId) continue;
      if (recipientFilter && !recipientFilter.has(String(row.ID ?? '').trim().toLowerCase())) continue;
      const status = String(row.Status ?? '');
      if (status !== 'Invited' && status !== 'Opened' && status !== 'Started') continue;
      const respId = typeof row.FormResponseID === 'string' ? row.FormResponseID : null;
      if (respId) {
        const storedResp =
          responseStore.get(respId) ??
          tableResponses.find((r) => String(r.ID ?? '').trim().toLowerCase() === respId.trim().toLowerCase());
        if (storedResp && storedResp.Status === 'Complete') continue;
      }
      const reminderCount = typeof row.ReminderCount === 'number' ? row.ReminderCount : 0;
      if (reminderCount >= maxReminders) continue;
      const hasToken = typeof row.InviteToken === 'string' && row.InviteToken.trim().length > 0;
      if (!hasToken) continue;
      if (row.LastSendError !== null && row.LastSendError !== undefined) continue;
      const inviteClaimedAt = toFakeDate(row.InviteClaimedAt);
      if (inviteClaimedAt !== null && inviteClaimedAt.getTime() > leaseCutoffMs) continue;
      const reminderAnchor =
        toFakeDate(row.LastReminderAt) ??
        toFakeDate(row.InvitedAt) ??
        toFakeDate(row.OpenedAt) ??
        toFakeDate(row.StartedAt);
      if (reminderAnchor === null || reminderAnchor.getTime() > cutoff.getTime()) continue;
      const before = claimedRowOf(row, now);
      row.LastReminderAt = now;
      row.ReminderCount = reminderCount + 1;
      claimed.push(before);
    }
    return claimed;
  }
  return [];
}

/**
 * A shared "row store" keyed by FormResponse ID — the persistent side of the fake DB. Seeded with
 * both `RunView`-visible rows and race-only rows, it powers PK-collision detection on CREATE and
 * field population on the recovery Load.
 */
type ResponseStore = Map<string, ExistingResponseRow>;

/** Build a minimal BaseEntity-like record that records its field writes. */
function makeFakeEntity(
  entityName: string,
  saved: SavedRecord[],
  deleted: SavedRecord[],
  failSave: boolean,
  responseStore: ResponseStore,
  tx: FakeTransactionLog,
  hooks: FakeConnectionHooks,
) {
  const values: Record<string, unknown> = {};
  const isResponse = entityName === FORM_RESPONSE_ENTITY;
  let isNew = false;
  const record = new Proxy(
    {
      ID: `id-${entityName}-${saved.length + 1}`,
      // Only answer rows carry one; the loader below sets it when the fixture supplies it.
      QuestionID: undefined as string | undefined,
      LatestResult: { CompleteMessage: 'forced save failure' },
      NewRecord: () => {
        isNew = true;
        return true;
      },
      Load: async (id?: string) => {
        // Emulate loading an existing row: adopt its id so update/promote key on it correctly,
        // and hydrate the persisted fields (Status especially) so promote-vs-update count logic
        // reads the row's PRIOR status.
        if (typeof id === 'string' && id.length > 0) {
          record.ID = id;
          const stored = isResponse ? responseStore.get(id) : undefined;
          if (stored) {
            values.Status = stored.Status;
            values.FormVersionID = stored.FormVersionID;
            values.AnonymousSessionID = stored.AnonymousSessionID;
            if (stored.SourceMetadata !== undefined) {
              values.SourceMetadata = stored.SourceMetadata;
            }
            if (stored.FormDistributionID !== undefined) {
              values.FormDistributionID = stored.FormDistributionID;
            }
            values.SubmissionRevision = stored.SubmissionRevision ?? 1;
            values.EditOpenRevision = stored.EditOpenRevision ?? null;
          }
          await hooks.afterLoad?.(entityName, id);
        }
        isNew = false;
        return true;
      },
      Save: async () => {
        if (failSave) {
          return false;
        }
        // Emulate the DB PRIMARY KEY: a fresh insert whose id already exists is rejected exactly
        // as SQL Server would — the signal the persistence layer recovers from under a race.
        if (isResponse && isNew && responseStore.has(record.ID)) {
          record.LatestResult = {
            CompleteMessage:
              `Violation of PRIMARY KEY constraint 'PK_FormResponse'. Cannot insert duplicate key ` +
              `in object '__mj_BizAppsForms.FormResponse'. The duplicate key value is (${record.ID}).`,
          };
          return false;
        }
        tx.record(saved, { entityName, values: { ...values } });
        // A real BaseEntity stops being new the moment it is inserted — the next Save is an
        // UPDATE. Without this the fake treated a second save of the same row as a fresh insert
        // and returned the PK-collision failure, which only mattered once anything saved a row
        // twice (sealing a response after its answers are stored).
        isNew = false;
        if (isResponse) {
          const id = record.ID;
          const prior = responseStore.get(id);
          tx.journal(() => {
            if (prior) {
              responseStore.set(id, prior);
            } else {
              responseStore.delete(id);
            }
          });
          responseStore.set(id, {
            ...prior,
            ID: record.ID,
            Status: values.Status as 'Complete' | 'Partial',
            FormVersionID: values.FormVersionID as string,
            AnonymousSessionID: (values.AnonymousSessionID as string) ?? '',
            SourceMetadata: values.SourceMetadata as string | undefined,
            SubmissionRevision: typeof values.SubmissionRevision === 'number' ? values.SubmissionRevision : prior?.SubmissionRevision,
            EditOpenRevision: values.EditOpenRevision === undefined ? prior?.EditOpenRevision : (values.EditOpenRevision as number | null),
          });
        }
        return true;
      },
      Delete: async () => {
        tx.record(deleted, { entityName, values: { ID: record.ID } });
        // MJ's post-delete reset (see the table-backed record's Delete): cleared fields, fresh key.
        for (const key of Object.keys(values)) {
          delete values[key];
        }
        record.ID = randomUUID();
        return true;
      },
    },
    {
      set(target, prop: string, value) {
        if (prop in target) {
          // preserve harness fields (ID/LatestResult/methods)
          Reflect.set(target, prop, value);
        }
        values[prop] = value;
        return true;
      },
      get(target, prop: string) {
        if (prop in target) {
          return Reflect.get(target, prop);
        }
        return values[prop];
      },
    },
  );
  return record;
}

/**
 * Stable, GUID-shaped ids for the fake's entities. The file-link table stores an entity's ROW ID
 * rather than its name, and rejects anything not shaped like one — so a fake `EntityInfo` without
 * a realistic `ID` would make that guard look broken instead of exercising it.
 */
const fakeEntityIds = new Map<string, string>();
export function fakeEntityId(entityName: string): string {  // case-violation-ok-legacy-back-compat: Legacy public API (>14d) — preserved for backwards compatibility
  let id = fakeEntityIds.get(entityName);
  if (!id) {
    id = `eeeeeeee-0000-4000-8000-${String(fakeEntityIds.size + 1).padStart(12, '0')}`;
    fakeEntityIds.set(entityName, id);
  }
  return id;
}

/** The entity name behind a {@link fakeEntityId}, or `undefined` for an id the fake never issued. */
function fakeEntityNameOf(entityId: string): string | undefined {
  for (const [name, id] of fakeEntityIds) {
    if (id === entityId) {
      return name;
    }
  }
  return undefined;
}

/** The base view name the fake gives an entity: `vw` + its display name without spaces (`vwFormResponses`). */
export function fakeBaseView(entityName: string): string {  // case-violation-ok-legacy-back-compat: Legacy public API (>14d) — preserved for backwards compatibility
  return `vw${(entityName.split(': ').pop() ?? entityName).replace(/\s+/g, '')}`;
}

/** Build a fake EntityInfo whose GetUserPermisions reflects the configured CanCreate / CanRead / CanUpdate. */
function makeFakeEntityInfo(entityName: string, canCreate: boolean, canUpdate: boolean, canRead = true, rowFilter = ''): EntityInfo {
  const permissions = { CanCreate: canCreate, CanRead: canRead, CanUpdate: canUpdate, CanDelete: false } as EntityUserPermissionInfo;
  const info = {
    ID: fakeEntityId(entityName),
    Name: entityName,
    // Enough for code that builds raw SQL against the entity's table (the submit path's quota
    // UPDATE) or view (a reporting subquery): the Forms schema, and the names the display name implies.
    SchemaName: '__mj_BizAppsForms',
    BaseTable: (entityName.split(': ').pop() ?? entityName).replace(/\s+/g, '').replace(/s$/, ''),
    BaseView: fakeBaseView(entityName),
    GetUserPermisions: (_user: UserInfo): EntityUserPermissionInfo => permissions,
    GetEffectiveRowFilterWhereClause: (_user: UserInfo, _type: string, returnPrefix: string): string =>
      rowFilter ? `${returnPrefix ? `${returnPrefix} ` : ''}(${rowFilter})` : '',
  };
  return info as unknown as EntityInfo;
}

/** What every connection to one fake database shares. */
interface FakeDatabase {
  config: FakeProviderConfig;
  saved: SavedRecord[];
  deleted: SavedRecord[];
  statements: RecordedStatement[];
  viewCalls: RecordedCall<RunViewParams>[];
  queryCalls: RecordedCall<RunQueryParams>[];
  tables: Record<string, FakeRow[]>;
  /**
   * The persistent row store. RunView-visible rows AND race-only rows both live here (so a CREATE
   * collides and the recovery Load resolves); only `existingResponses` is returned by RunView, so
   * `concurrentlyCreated` rows are the invisible-to-SELECT race window.
   */
  responseStore: ResponseStore;
  locks: FakeLockRegistry;
}

/** Construct a fake provider implementing the pipeline's required surface. */
export function makeFakeProvider(config: FakeProviderConfig): FakeProvider {  // case-violation-ok-legacy-back-compat: Legacy public API (>14d) — preserved for backwards compatibility
  const tables: Record<string, FakeRow[]> = {};
  for (const [name, rows] of Object.entries(config.tables ?? {})) {
    tables[name] = rows.map((row) => ({ ...row }));
  }
  const responseStore: ResponseStore = new Map();
  for (const row of [...(config.existingResponses ?? []), ...(config.concurrentlyCreated ?? [])]) {
    responseStore.set(row.ID, row);
  }
  return connect({
    config,
    saved: [],
    deleted: [],
    statements: [],
    viewCalls: [],
    queryCalls: [],
    tables,
    responseStore,
    locks: new FakeLockRegistry(),
  });
}

/** One connection to `db`: its own transaction stack and hooks over the shared database. */
function connect(db: FakeDatabase): FakeProvider {
  const { config, saved, deleted, tables, responseStore } = db;
  const transactions: string[] = [];
  const hooks: FakeConnectionHooks = {};
  const tx = new FakeTransactionLog(transactions, db.locks);
  const wrap = (entityName: string, record: FakeTableRecord): unknown =>
    config.wrapEntity ? config.wrapEntity(entityName, record) : record;
  const tableEntity = (name: string, table: FakeRow[], row: FakeRow | null): unknown =>
    wrap(name, makeTableEntity(name, table, row, {
      saved,
      deleted,
      tx,
      hooks,
      failSave: config.failSaveFor === name,
      failSaveWhen: config.failSaveWhen,
      failDeleteWhen: config.failDeleteWhen,
    }));
  const fakeEntity = (name: string): ReturnType<typeof makeFakeEntity> =>
    makeFakeEntity(name, saved, deleted, config.failSaveFor === name, responseStore, tx, hooks);

  const runView = async <T>(params: RunViewParams, user?: UserInfo): Promise<RunViewResult<T>> => {
    db.viewCalls.push({ params, user });
    const name = params.EntityName ?? '';
    if (config.failRunViewFor && name === config.failRunViewFor) {
      return runViewResult<T>(false, []);
    }
    const table = tables[name];
    if (table) {
      return runTableView<T>(params, table, tables, (row) => tableEntity(name, table, row));
    }
    return runFixtureView<T>(params, config, responseStore, fakeEntity);
  };

  const provider = {
    RunView: runView,
    // Batched reads go through the SAME emulation as single ones. This returned an empty array
    // until the file-link reconciler started batching, at which point "no results" and "the view
    // did not run" became indistinguishable to the code under test.
    RunViews: async <T>(params: RunViewParams[], user?: UserInfo): Promise<RunViewResult<T>[]> =>
      Promise.all(params.map((p) => runView<T>(p, user))),
    RunQuery: async (params: RunQueryParams, user?: UserInfo): Promise<RunQueryResult> => {
      db.queryCalls.push({ params, user });
      return runFakeQuery(params, config.queries ?? {});
    },
    GetEntityObject: async (entityName: string) => {
      const table = tables[entityName];
      return table ? tableEntity(entityName, table, null) : fakeEntity(entityName);
    },
    EntityByName: (entityName: string) =>
      makeFakeEntityInfo(
        entityName,
        config.createPermissions?.[entityName] ?? false,
        config.updatePermissions?.[entityName] ?? false,
        config.readPermissions?.[entityName] ?? true,
        config.rowFilters?.[entityName] ?? '',
      ),
    // The whole entity set, as `checkRespondentScope`'s allow-list sweep walks it. The fake's
    // "whole set" is every entity the permission fixtures name — same per-entity answers as
    // `EntityByName`, so a sweep and a point lookup cannot disagree.
    get Entities(): EntityInfo[] {
      const names = new Set([
        ...Object.keys(config.createPermissions ?? {}),
        ...Object.keys(config.updatePermissions ?? {}),
        ...Object.keys(config.readPermissions ?? {}),
      ]);
      return [...names].map((entityName) =>
        makeFakeEntityInfo(
          entityName,
          config.createPermissions?.[entityName] ?? false,
          config.updatePermissions?.[entityName] ?? false,
          config.readPermissions?.[entityName] ?? true,
          config.rowFilters?.[entityName] ?? '',
        ),
      );
    },
    EntityByID: (entityId: string) => {
      const entityName = fakeEntityNameOf(entityId);
      return entityName === undefined ? undefined : makeFakeEntityInfo(entityName, false, false);
    },
    SupportsEntityTransactions: config.noTransactions !== true,
    BeginEntityTransaction: async (): Promise<EntityTransactionScope> => tx.begin(),
    get TransactionDepth(): number {
      return tx.depth;
    },
    PlatformKey: config.platform ?? 'sqlserver',
    QuoteIdentifier: (name: string): string => (config.platform === 'postgresql' ? `"${name}"` : `[${name}]`),
    QuoteSchemaAndView: (schema: string, object: string): string =>
      config.platform === 'postgresql' ? `"${schema}"."${object}"` : `[${schema}].[${object}]`,
    Dialect: {
      // The SQL Server spelling, which is all a test needs: the statement is scripted, not executed.
      AffectedRowCountSQL: (dml: string, alias: string): string => `${dml};\nSELECT @@ROWCOUNT AS [${alias}]`,
    },
    ExecuteSQL: async <T>(sql: string, parameters?: unknown[]): Promise<T[]> => executeFakeSql<T>(db, tx, sql, parameters),
  };

  return {
    provider: provider as unknown as DatabaseProviderBase,
    saved,
    deleted,
    distribution: config.distribution,
    transactions,
    statements: db.statements,
    tables,
    viewCalls: db.viewCalls,
    queryCalls: db.queryCalls,
    responses: responseStore,
    locks: db.locks,
    hooks,
    forkConnection: () => connect(db),
  };
}

/** Serve a `RunView` for an entity with no generic table, from the special-purpose fixtures. */
function runFixtureView<T>(
  params: RunViewParams,
  config: FakeProviderConfig,
  responseStore: ResponseStore,
  fakeEntity: (name: string) => ReturnType<typeof makeFakeEntity>,
): RunViewResult<T> {
  const name = params.EntityName ?? '';
  if (name === FORM_DISTRIBUTION_ENTITY) {
    return runViewResult<T>(true, config.distribution ? [config.distribution as unknown as T] : []);
  }
  if (name === FORM_ENTITY && config.distribution) {
    const form = { ID: config.distribution.FormID, Status: config.formStatus ?? 'Published' };
    return runViewResult<T>(true, [form as unknown as T]);
  }
  if (name === FORM_VERSION_ENTITY) {
    return runViewResult<T>(true, config.version ? [config.version as unknown as T] : []);
  }
  if (name === FORM_RESPONSE_ENTITY) {
    // Quota uses count_only; the dedupe/partial lookups use entity_object with a Status filter.
    if (params.ResultType === 'count_only') {
      return runViewResult<T>(true, [], completeCountExcluding(config.formResponseCount ?? 0, params.ExtraFilter, responseStore));
    }
    const rawFilter = params.ExtraFilter;
    const filter = IsPlatformSQL(rawFilter) ? rawFilter.default : rawFilter ?? '';
    const rows = (config.existingResponses ?? []).filter((r) => matchesResponseFilter(r, filter));
    return runViewResult<T>(true, rows as unknown as T[]);
  }
  if (name === FILE_ENTITY_RECORD_LINK_ENTITY) {
    return runViewResult<T>(true, (config.fileLinks ?? []) as unknown as T[]);
  }
  if (name === FORM_UPLOAD_ENTITY) {
    return runViewResult<T>(true, (config.responseUploads ?? []) as unknown as T[]);
  }
  if (name === FORM_RESPONSE_ANSWER_ENTITY) {
    // `replaceAnswersClear` asks for `entity_object` and calls `.Delete()` on each row, so
    // these have to be entity-LIKE, not plain data — a bare `{ ID }` throws inside the code
    // under test rather than exercising it.
    const rows = (config.existingAnswers ?? []).map((row) => {
      const entity = fakeEntity(FORM_RESPONSE_ANSWER_ENTITY);
      Object.assign(entity, Object.fromEntries(Object.entries(row).filter(([, value]) => value !== undefined)));
      return entity;
    });
    return runViewResult<T>(true, rows as unknown as T[]);
  }
  return runViewResult<T>(true, []);
}

/**
 * One `ExecuteSQL` on one connection: recorded, then a scripted error, then the row lock the
 * statement takes (waiting for another connection's transaction to settle), then its answer — a
 * script's rows, or the emulated procedure's.
 */
async function executeFakeSql<T>(db: FakeDatabase, tx: FakeTransactionLog, sql: string, parameters: unknown[] | undefined): Promise<T[]> {
  const { config, tables } = db;
  db.statements.push({ sql, parameters, inTransaction: tx.depth > 0 });
  const script = (config.sql ?? []).find((candidate) =>
    typeof candidate.match === 'string' ? sql.includes(candidate.match) : candidate.match.test(sql),
  );
  if (script?.error) {
    throw new Error(script.error);
  }
  const lockKey = rowLockKeyOf(sql);
  if (lockKey !== null) {
    await db.locks.acquire(lockKey, tx.lockOwner);
  }
  if (!script && config.distribution && DISTRIBUTION_SLOT_UPDATE.test(sql)) {
    return [{ AffectedRows: takeDistributionSlot(config.distribution, tx) }] as T[];
  }
  if (!script && CLAIM_RECIPIENT_PROC.test(sql)) {
    return emulateClaimRecipientResponse(sql, tables, tx) as T[];
  }
  if (!script && CLAIM_RECIPIENTS_FOR_SEND_PROC.test(sql)) {
    return emulateClaimRecipientsForSend(sql, tables, config.distribution, db.responseStore) as T[];
  }
  const rows = typeof script?.rows === 'function' ? script.rows(sql) : script?.rows ?? [];
  return rows.map((row) => ({ ...row })) as T[];
}

/**
 * `spClaimRecipientResponse`'s contract (the row lock is taken by the caller): `@ResponseID = NULL`
 * reports the linked response and status; a non-null id links it when nothing is linked and the row
 * is not revoked. The link is journalled, so a rolled-back save unlinks its response.
 */
function emulateClaimRecipientResponse(
  sql: string,
  tables: Record<string, FakeRow[]>,
  tx: FakeTransactionLog,
): { FormResponseID: string | null; Status: string | null }[] {
  const recipientId = (claimArgOf(sql, 'RecipientID') ?? '').trim().toLowerCase();
  const responseId = claimArgOf(sql, 'ResponseID');
  const recipients = tables['MJ_BizApps_Forms: Form Distribution Recipients'] ?? [];
  const row = recipients.find((r) => String(r.ID ?? '').trim().toLowerCase() === recipientId);
  if (!row) {
    return [];
  }
  if (responseId && !row.FormResponseID && row.Status !== 'Revoked') {
    const before = row.FormResponseID;
    row.FormResponseID = responseId;
    tx.journal(() => {
      row.FormResponseID = before;
    });
  }
  return [{ FormResponseID: (row.FormResponseID as string | null) ?? null, Status: (row.Status as string | null) ?? null }];
}

/** Answer one `RunQuery` from the scripted {@link FakeProviderConfig.queries}, in MJ's result shape. */
function runFakeQuery(params: RunQueryParams, queries: Record<string, FakeQuery>): RunQueryResult {
  const name = params.QueryName ?? '';
  const script = queries[name];
  const failed = (message: string): RunQueryResult => ({
    QueryID: '',
    QueryName: name,
    Success: false,
    Results: [],
    RowCount: 0,
    TotalRowCount: 0,
    ExecutionTime: 0,
    ErrorMessage: message,
  });
  if (!script) {
    return failed(`Query '${name}' not found`);
  }
  if (typeof script !== 'function') {
    return failed(script.error);
  }
  const rows = script(params.Parameters ?? {});
  return { QueryID: `query-${name}`, QueryName: name, Success: true, Results: rows, RowCount: rows.length, TotalRowCount: rows.length, ExecutionTime: 0, ErrorMessage: '' };
}

/**
 * The submit path's quota statement, in either spelling: the SQL Server EXEC of
 * `spFormDistributionConsumeResponseSlot` (#338), or PostgreSQL's raw
 * `UPDATE …FormDistribution SET ResponseCount = ResponseCount + 1 …`.
 */
const DISTRIBUTION_SLOT_UPDATE =
  /EXEC\s+\S*\[spFormDistributionConsumeResponseSlot\]|UPDATE\s+\S*FormDistribution\S*\s+SET\s+\S*ResponseCount\S*\s*=\s*\S*ResponseCount\S*\s*\+\s*1/i;

/**
 * Emulate the conditional slot UPDATE against the `distribution` fixture, as the database would: one
 * row when the cap has room (and the count goes up), none when it is full. Journalled, so a rolled-back
 * save gives the slot back. Unconditional fixtures (`MaxResponses: null`) always have room.
 */
function takeDistributionSlot(distribution: mjBizAppsFormsFormDistributionEntityType, tx: FakeTransactionLog): number {
  const cap = distribution.MaxResponses;
  if (cap !== null && cap !== undefined && distribution.ResponseCount >= cap) {
    return 0;
  }
  distribution.ResponseCount += 1;
  // Undo THIS increment, not "restore the count read before it": a restored snapshot would also
  // take back an increment another connection committed in between.
  tx.journal(() => {
    distribution.ResponseCount -= 1;
  });
  return 1;
}

/**
 * One connection's transaction stack: depth-counted like the real provider (the outermost scope is
 * the physical transaction, nested ones are savepoints), settle-once like `EntityTransactionScope`,
 * and able to undo what a rolled-back scope wrote — through a per-write journal, so it undoes only
 * this connection's writes, never another connection's commit. Row locks are owned by the physical
 * transaction and released when it settles; a savepoint rollback keeps them, as SQL Server does.
 */
class FakeTransactionLog {
  public depth = 0;  // case-violation-ok-legacy-back-compat: Legacy public API (>14d) — preserved for backwards compatibility
  /** Undo steps for this connection's writes, in the order they happened. */
  private readonly undo: (() => void)[] = [];
  /** The open physical transaction's lock-owner token; `null` outside a transaction. */
  private owner: object | null = null;

  constructor(
    private readonly log: string[],
    private readonly locks: FakeLockRegistry,
  ) {}

  /** Who owns a row lock taken now: the open physical transaction, or `null` (autocommit). */
  public get lockOwner(): object | null {  // case-violation-ok-legacy-back-compat: Published public API / selector binding — preserved for zero-breakage rollout
    return this.depth > 0 ? this.owner : null;
  }

  /** Remember how to put a write back, if a scope enclosing it rolls back. */
  public journal(step: () => void): void {  // case-violation-ok-legacy-back-compat: Legacy public API (>14d) — preserved for backwards compatibility
    if (this.depth > 0) {
      this.undo.push(step);
    }
  }

  /** Append `entry` to a shared record list, journalled so a rollback removes exactly that entry. */
  public record<T>(list: T[], entry: T): void {  // case-violation-ok-legacy-back-compat: Published public API / selector binding — preserved for zero-breakage rollout
    list.push(entry);
    this.journal(() => {
      const index = list.indexOf(entry);
      if (index >= 0) {
        list.splice(index, 1);
      }
    });
  }

  public begin(): EntityTransactionScope {  // case-violation-ok-legacy-back-compat: Legacy public API (>14d) — preserved for backwards compatibility
    const nested = this.depth > 0;
    if (!nested) {
      this.owner = {};
    }
    this.depth += 1;
    const depthAtBegin = this.depth;
    this.log.push(nested ? 'begin:nested' : 'begin');
    const mark = this.undo.length;
    let settled = false;
    const settle = async (commit: boolean): Promise<void> => {
      if (settled) {
        return;
      }
      if (this.depth !== depthAtBegin) {
        // The real provider logs this and carries on, entangling two units of work in one
        // physical transaction. A test double should make it impossible to miss instead.
        throw new Error(
          `Fake transaction scope settled out of order: begun at depth ${depthAtBegin}, settled at depth ` +
            `${this.depth}. Two units of work interleaved their scopes on one provider instance.`,
        );
      }
      settled = true;
      this.depth -= 1;
      this.log.push(`${commit ? 'commit' : 'rollback'}${nested ? ':nested' : ''}`);
      if (!commit) {
        for (const step of this.undo.splice(mark).reverse()) {
          step();
        }
      }
      if (!nested) {
        this.undo.length = 0;
        this.releaseLocks();
      }
    };
    return { IsNested: nested, Commit: () => settle(true), Rollback: () => settle(false) };
  }

  private releaseLocks(): void {
    if (this.owner !== null) {
      this.locks.releaseAll(this.owner);
      this.owner = null;
    }
  }
}

/** What a generic-table entity needs from its provider. */
interface TableEntityHost {
  saved: SavedRecord[];
  deleted: SavedRecord[];
  tx: FakeTransactionLog;
  hooks: FakeConnectionHooks;
  failSave: boolean;
  failSaveWhen?: (entityName: string, values: Record<string, unknown>) => boolean | string;
  failDeleteWhen?: (entityName: string, values: Record<string, unknown>) => boolean | string;
}

/**
 * An entity backed by one row of a generic table: reads come from the row, `Save()` writes the
 * whole value set back (or inserts the row when new), `Delete()` removes it. Every write is
 * journalled so a rolled-back transaction puts the table back as it was.
 */
function makeTableEntity(entityName: string, table: FakeRow[], row: FakeRow | null, host: TableEntityHost): FakeTableRecord {
  const values: Record<string, unknown> = row ? { ...row } : {};
  let current: FakeRow | null = row;
  let insertCount = 0;
  const record = new Proxy(
    {
      LatestResult: { CompleteMessage: 'forced save failure' },
      get IsSaved(): boolean {
        return current !== null;
      },
      NewRecord: () => {
        current = null;
        for (const key of Object.keys(values)) {
          delete values[key];
        }
        return true;
      },
      Load: async (id: string) => {
        const found = table.find((candidate) => candidate.ID === id) ?? null;
        current = found;
        if (found) {
          Object.assign(values, found);
          await host.hooks.afterLoad?.(entityName, id);
        }
        return found !== null;
      },
      Save: async () => {
        const forced = host.failSaveWhen?.(entityName, { ...values });
        if (typeof forced === 'string') {
          record.LatestResult = { CompleteMessage: forced };
          return false;
        }
        if (host.failSave || forced === true) {
          return false;
        }
        if (current === null) {
          insertCount += 1;
          const inserted: FakeRow = { ...values, ID: String(values.ID ?? randomUUID()) };
          values.ID = inserted.ID;
          table.push(inserted);
          current = inserted;
          host.tx.journal(() => {
            table.splice(table.indexOf(inserted), 1);
          });
        } else {
          const target = current;
          const before = { ...target };
          Object.assign(target, values);
          host.tx.journal(() => {
            for (const key of Object.keys(target)) {
              delete target[key];
            }
            Object.assign(target, before);
          });
        }
        host.tx.record(host.saved, { entityName, values: { ...values } });
        return true;
      },
      Delete: async () => {
        const forced = host.failDeleteWhen?.(entityName, { ...values });
        if (forced) {
          record.LatestResult = { CompleteMessage: typeof forced === 'string' ? forced : 'forced delete failure' };
          return false;
        }
        const target = current;
        if (target) {
          const index = table.indexOf(target);
          table.splice(index, 1);
          host.tx.journal(() => {
            table.splice(index, 0, target);
          });
        }
        host.tx.record(host.deleted, { entityName, values: { ID: values.ID } });
        // As MJ's BaseEntity.Delete does outside a unit of work: the object is reset through
        // NewRecord() and given a fresh primary key, so nothing read off it afterwards names the
        // deleted row. A double that kept the old values hid exactly such a read.
        record.NewRecord();
        values.ID = randomUUID();
        return true;
      },
    },
    {
      set(target, prop: string, value) {
        if (prop in target) {
          Reflect.set(target, prop, value);
          return true;
        }
        values[prop] = value;
        return true;
      },
      get(target, prop: string) {
        if (prop in target) {
          return Reflect.get(target, prop);
        }
        return values[prop];
      },
    },
  );
  return record as unknown as FakeTableRecord;
}

/**
 * Serve one `RunView` from a generic table, honouring the filter, the order, the page (`StartRow`,
 * `MaxRows`) and the requested result type. `TotalRowCount` counts every matching row, as MJ's does.
 */
function runTableView<T>(
  params: RunViewParams,
  table: FakeRow[],
  tables: Record<string, FakeRow[]>,
  toEntity: (row: FakeRow) => unknown,
): RunViewResult<T> {
  const rawFilter = params.ExtraFilter;
  const filter = IsPlatformSQL(rawFilter) ? rawFilter.default : rawFilter ?? '';
  const { rest, memberships } = extractSubqueries(filter, tables);
  const matching = table.filter((row) => matchesRowFilter(row, rest) && memberships.every((m) => m.values.has(String(row[m.column] ?? ''))));
  if (params.ResultType === 'count_only') {
    return runViewResult<T>(true, [], matching.length);
  }
  const rawOrder = params.OrderBy;
  const ordered = orderRows(matching, IsPlatformSQL(rawOrder) ? rawOrder.default : rawOrder ?? '');
  const start = params.StartRow ?? 0;
  const limited = params.MaxRows ? ordered.slice(start, start + params.MaxRows) : ordered.slice(start);
  const rows = params.ResultType === 'entity_object' ? limited.map(toEntity) : limited.map((row) => ({ ...row }));
  return { ...runViewResult<T>(true, rows as T[]), TotalRowCount: matching.length };
}

/** A `Column IN (SELECT Inner FROM view WHERE …)` predicate, resolved to the values the subquery yields. */
interface SubqueryMembership {
  column: string;
  values: Set<string>;
}

/**
 * Resolve every `Column IN (SELECT Inner FROM [schema].[view] WHERE <predicate>)` in a filter against
 * the table whose entity has that base view ({@link fakeBaseView}), and return the filter with those
 * predicates removed. The inner predicate is matched by the same rules as a top-level filter. A
 * subquery naming a view no table has yields no values — so the outer row matches nothing, as a
 * database answering from an empty view would.
 */
function extractSubqueries(filter: string, tables: Record<string, FakeRow[]>): { rest: string; memberships: SubqueryMembership[] } {
  const memberships: SubqueryMembership[] = [];
  const pattern = /\[?(\w+)\]?\s+IN\s*\(\s*SELECT\s+\[?(\w+)\]?\s+FROM\s+([\w.\[\]"]+)\s+WHERE\s+([^()]*)\)/gi;
  const rest = filter.replace(pattern, (_whole, column: string, inner: string, view: string, predicate: string) => {
    const viewName = view.split('.').pop()?.replace(/[[\]"]/g, '') ?? '';
    const entityName = Object.keys(tables).find((name) => fakeBaseView(name) === viewName);
    const rows = entityName ? tables[entityName].filter((row) => matchesRowFilter(row, predicate)) : [];
    memberships.push({ column, values: new Set(rows.map((row) => String(row[inner] ?? ''))) });
    return '';
  });
  return { rest, memberships };
}

/**
 * Order rows by an `ORDER BY` list of `Column [ASC|DESC]` terms (anything else is ignored). Nulls
 * sort first ascending, as SQL Server's do. A stable sort, so rows equal on every term keep table order.
 */
function orderRows(rows: FakeRow[], orderBy: string): FakeRow[] {
  const terms = orderBy
    .split(',')
    .map((term) => term.trim().match(/^\[?(\w+)\]?(?:\s+(ASC|DESC))?$/i))
    .filter((m): m is RegExpMatchArray => m !== null)
    .map((m) => ({ column: m[1], direction: m[2]?.toUpperCase() === 'DESC' ? -1 : 1 }));
  if (terms.length === 0) {
    return rows;
  }
  const comparable = (value: unknown): number | string | null =>
    value === null || value === undefined ? null : value instanceof Date ? value.getTime() : typeof value === 'number' ? value : String(value);
  return [...rows].sort((a, b) => {
    for (const { column, direction } of terms) {
      const x = comparable(a[column]);
      const y = comparable(b[column]);
      if (x === y) {
        continue;
      }
      if (x === null) {
        return -direction;
      }
      if (y === null) {
        return direction;
      }
      return (x < y ? -1 : 1) * direction;
    }
    return 0;
  });
}

/**
 * A generic row matches when every `Column='value'` equality, every bit equality (`Column=1`,
 * `Column = 0`), every `Column IN ('a','b')` list and every `Column IS [NOT] NULL` in the filter holds
 * for it. Anything else in the filter is ignored — so a test that depends on a richer predicate must
 * assert on the filter text too, rather than trusting this to have applied it.
 *
 * `IS [NOT] NULL` is honoured for the same reason as bits: a read of "this form's slugs" that also
 * returned its slug-less links handed `null` to code that asked for slugs. A missing column reads as
 * null, as it would in a row the database filled with its default.
 *
 * Bit equalities are honoured because a flag is often the whole point of a read (`IsTemplate=1`):
 * ignoring it answered with every row, so a check meant to look only at templates also "found" the
 * ordinary forms. A row holds a bit as a boolean or as 0/1, and both read the same here.
 */
function matchesRowFilter(row: FakeRow, filter: string): boolean {
  for (const m of filter.matchAll(/(?:^|[^\w.])\[?(\w+)\]?\s*=\s*N?'((?:[^']|'')*)'/g)) {
    const actual = String(row[m[1]] ?? '');
    const expected = m[2].replace(/''/g, "'");
    if (actual !== expected && !(m[1] === 'ID' && actual.toLowerCase() === expected.toLowerCase())) {
      return false;
    }
  }
  for (const m of filter.matchAll(/(?:^|[^\w.])\[?(\w+)\]?\s*=\s*([01])(?![\w.'])/g)) {
    if (Number(row[m[1]] ?? 0) !== Number(m[2])) {
      return false;
    }
  }
  for (const m of filter.matchAll(/(?:^|[^\w.])\[?(\w+)\]?\s+IS\s+(NOT\s+)?NULL\b/gi)) {
    const isNull = row[m[1]] === null || row[m[1]] === undefined;
    if (isNull === Boolean(m[2])) {
      return false;
    }
  }
  for (const m of filter.matchAll(/(?:^|[^\w.])\[?(\w+)\]?\s+IN\s*\(([^)]*)\)/gi)) {
    const allowed = [...m[2].matchAll(/'((?:[^']|'')*)'/g)].map((q) => q[1].replace(/''/g, "'"));
    if (!allowed.includes(String(row[m[1]] ?? ''))) {
      return false;
    }
  }
  return true;
}

/**
 * Emulate the FormResponse lookups' `ExtraFilter` semantics against a stored row: every
 * `Column='value'` equality predicate present in the filter must hold. This makes the fake honor
 * not just `Status` (dedupe / session-key partial lookup) but also `ID` and `AnonymousSessionID`
 * (the client-supplied-id ownership guard) — so a foreign-session id correctly matches NOTHING.
 */
function matchesResponseFilter(row: ExistingResponseRow, filter: string): boolean {
  const eq = (column: string, value: string | undefined): boolean => {
    // Anchor the column name on a word boundary so `ID=` does not also match `FormVersionID=`.
    const m = filter.match(new RegExp(`(?:^|\\W)${column}='([^']*)'`));
    return m === null || m[1] === value;
  };
  // A bare `Status='Partial'` predicate (no explicit `=`) is emitted literally by the adopt/by-id
  // lookups; the eq() form above already covers it.
  return (
    matchesStatusIn(row, filter) &&
    eq('Status', row.Status) &&
    eq('ID', row.ID) &&
    eq('AnonymousSessionID', row.AnonymousSessionID) &&
    eq('FormVersionID', row.FormVersionID) &&
    matchesSourceMetadataLike(row, filter)
  );
}

/**
 * Emulate the `Status IN ('A','B')` predicate the session lookup emits.
 *
 * A real test double has to model the query it stands in for. When this fake only understood
 * `Status='X'`, an `IN` filter matched every row regardless of status — so the very test written
 * to prove dedupe recognises a sealed session would have passed against a lookup that recognised
 * nothing. Absent from the filter => matches (the `=` form is checked separately).
 */
function matchesStatusIn(row: ExistingResponseRow, filter: string): boolean {
  const m = filter.match(/(?:^|\W)Status\s+IN\s*\(([^)]*)\)/i);
  if (m === null) {
    return true;
  }
  const allowed = [...m[1].matchAll(/'([^']*)'/g)].map((q) => q[1]);
  return allowed.includes(row.Status);
}

/**
 * Emulate the `SourceMetadata LIKE '%...%' ESCAPE '\'` predicate the client-id proof lookups add:
 * the stored SourceMetadata must contain the (unescaped) needle. Absent from the filter => matches.
 */
function matchesSourceMetadataLike(row: ExistingResponseRow, filter: string): boolean {
  const m = filter.match(/SourceMetadata\s+LIKE\s+'%(.*?)%'\s+ESCAPE/i);
  if (m === null) {
    return true;
  }
  const needle = m[1].replace(/\\([\\%_])/g, '$1');
  return (row.SourceMetadata ?? '').includes(needle);
}

/** Shape a RunViewResult with sensible defaults. */
function runViewResult<T>(success: boolean, results: T[], totalRowCount?: number): RunViewResult<T> {
  return {
    Success: success,
    Results: results,
    RowCount: results.length,
    TotalRowCount: totalRowCount ?? results.length,
    ExecutionTime: 0,
    ErrorMessage: success ? '' : 'forced runview failure',
  } as RunViewResult<T>;
}

/** A minimal anonymous contextUser. */
export function makeContextUser(): UserInfo {  // case-violation-ok-legacy-back-compat: Legacy public API (>14d) — preserved for backwards compatibility
  return { ID: 'anon-user', Name: 'Anonymous', Email: 'anon@example.com' } as unknown as UserInfo;
}

/** Build a published definition for tests (one required ShortText question). */
export function makeDefinition(overrides?: Partial<PublishedFormDefinition>): PublishedFormDefinition {  // case-violation-ok-legacy-back-compat: Legacy public API (>14d) — preserved for backwards compatibility
  return {
    formId: 'form-1',
    formVersionId: 'ver-1',
    name: 'Test Form',
    renderMode: 'Scroll',
    settings: { anonymousAllowed: true, captchaRequired: false, confirmationMessage: 'Thanks!' },
    styleTokens: { cssVariables: {} },
    pages: [
      {
        id: 'page-1',
        displayOrder: 1,
        questions: [
          {
            id: 'q-name',
            type: 'ShortText',
            prompt: 'Your name',
            isRequired: true,
            displayOrder: 1,
            options: [],
          },
        ],
      },
    ],
    automations: [],
    endScreens: [],
    ...overrides,
  };
}

/** Build a distribution row pointing at a form, optionally capped/captcha. */
export function makeDistribution(  // case-violation-ok-legacy-back-compat: Legacy public API (>14d) — preserved for backwards compatibility
  overrides?: Partial<mjBizAppsFormsFormDistributionEntityType>,
): mjBizAppsFormsFormDistributionEntityType {
  return {
    ID: 'dist-1',
    FormID: 'form-1',
    Name: 'Public Link',
    Slug: 'public-1',
    ChannelType: 'PublicLink',
    Status: 'Active',
    OpenAt: null,
    CloseAt: null,
    MaxResponses: null,
    ResponseCount: 0,
    MagicLinkInviteID: null,
    CaptchaRequired: false,
    IsActive: true,
    ...overrides,
  } as mjBizAppsFormsFormDistributionEntityType;
}

/** Build a published version row whose snapshot is the given definition. */
export function makeVersion(definition: PublishedFormDefinition): mjBizAppsFormsFormVersionEntityType {  // case-violation-ok-legacy-back-compat: Legacy public API (>14d) — preserved for backwards compatibility
  return {
    ID: 'ver-1',
    FormID: 'form-1',
    VersionNumber: 1,
    Status: 'Published',
    PublishedAt: new Date(),
    DefinitionSnapshot: JSON.stringify(definition),
  } as mjBizAppsFormsFormVersionEntityType;
}

/** Default all-allowed respondent create-permissions map. */
export function respondentPermissions(): CreatePermissions {  // case-violation-ok-legacy-back-compat: Legacy public API (>14d) — preserved for backwards compatibility
  return {
    [FORM_RESPONSE_ENTITY]: true,
    [FORM_RESPONSE_ANSWER_ENTITY]: true,
    'MJ_BizApps_Forms: Forms': false,
    'MJ_BizApps_Forms: Form Versions': false,
    'MJ_BizApps_Forms: Form Distributions': false,
  };
}

/**
 * `formResponseCount` is every Complete response of the form, the stored rows included; a count
 * that excludes one id (`ID<>'…'`, the form quota's "other than this save's own response") drops
 * that row when the store holds it Complete — as the database would.
 */
function completeCountExcluding(total: number, extraFilter: RunViewParams['ExtraFilter'], store: ResponseStore): number {
  const filter = IsPlatformSQL(extraFilter) ? extraFilter.default : extraFilter ?? '';
  const excluded = /\bID<>'([^']+)'/.exec(filter)?.[1];
  const row = excluded ? store.get(excluded) : undefined;
  return row?.Status === 'Complete' ? total - 1 : total;
}
