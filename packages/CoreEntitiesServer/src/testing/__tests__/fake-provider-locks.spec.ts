/**
 * The fake's row locks and per-connection rollback (PR review M7). A concurrency test is only as good
 * as the double under it: a lock that never blocks lets a "the second save waits" assertion pass with
 * no lock at all, and a rollback that restores a snapshot also undoes another connection's commit.
 * So the double's own claims are tested here: locks are per row, reentrant per owning transaction,
 * waited on by every other connection, held until the transaction settles (a savepoint rollback keeps
 * them, as SQL Server's does) and never held by a statement outside a transaction; a rollback undoes
 * exactly its own writes.
 */
import { describe, expect, it } from 'vitest';
import type { BaseEntity, EntityTransactionScope } from '@memberjunction/core';
import { makeFakeProvider, type FakeProvider, type FakeRow } from '../index.js';

const RECIPIENTS = 'MJ_BizApps_Forms: Form Distribution Recipients';
const RESPONSES = 'MJ_BizApps_Forms: Form Responses';
const R1 = '11111111-0000-4000-8000-000000000001';
const R2 = '22222222-0000-4000-8000-000000000002';
const RECIPIENT_A = 'aaaaaaaa-0000-4000-8000-00000000000a';
const RECIPIENT_B = 'bbbbbbbb-0000-4000-8000-00000000000b';

type ResponseRecord = BaseEntity & { ID: string; Status: string; FormVersionID: string; AnonymousSessionID: string; Load(id: string): Promise<boolean> };

const lockResponse = (id: string): string => `EXEC [__mj_BizAppsForms].[spFormResponseLockRow] @ID = '${id}'`;
const lockRecipient = (id: string): string => `EXEC [__mj_BizAppsForms].[spFormDistributionRecipientLockRow] @ID = '${id}'`;
const claimRecipient = (id: string, responseId: string | null): string =>
  `EXEC [__mj_BizAppsForms].[spClaimRecipientResponse] @RecipientID = '${id}', @ResponseID = ${responseId === null ? 'NULL' : `'${responseId}'`}`;

function recipient(id: string): FakeRow {
  return { ID: id, FormDistributionID: 'dist-1', Status: 'Invited', FormResponseID: null };
}

function db(): FakeProvider {
  return makeFakeProvider({ tables: { [RECIPIENTS]: [recipient(RECIPIENT_A), recipient(RECIPIENT_B)] } });
}

/** Let every pending promise callback and timer-free continuation run. */
async function drain(): Promise<void> {
  for (let i = 0; i < 5; i += 1) {
    await new Promise<void>((resolve) => setImmediate(resolve));
  }
}

/** A promise plus whether it has settled yet. */
function tracked<T>(promise: Promise<T>): { promise: Promise<T>; done: () => boolean } {
  let settled = false;
  const watched = promise.finally(() => {
    settled = true;
  });
  return { promise: watched, done: () => settled };
}

async function saveResponse(fake: FakeProvider, id: string, status: string): Promise<void> {
  const row = await fake.provider.GetEntityObject<ResponseRecord>(RESPONSES);
  row.NewRecord();
  row.ID = id;
  row.Status = status;
  row.FormVersionID = 'ver-1';
  row.AnonymousSessionID = `sess-${id}`;
  expect(await row.Save()).toBe(true);
}

function begin(fake: FakeProvider): Promise<EntityTransactionScope> {
  return fake.provider.BeginEntityTransaction();
}

describe('forkConnection — one database, one transaction stack per connection', () => {
  it('shares the tables and responses, and keeps its own transaction depth and log', async () => {
    const a = db();
    const b = a.forkConnection();
    const scope = await begin(a);

    expect(a.provider.TransactionDepth).toBe(1);
    expect(b.provider.TransactionDepth).toBe(0);
    expect(b.tables).toBe(a.tables);
    expect(b.responses).toBe(a.responses);
    await scope.Commit();
    expect(a.transactions).toEqual(['begin', 'commit']);
    expect(b.transactions).toEqual([]);
  });

  it('two connections may each hold a transaction open at once without tripping the out-of-order guard', async () => {
    const a = db();
    const b = a.forkConnection();
    const first = await begin(a);
    const second = await begin(b);

    await expect(first.Commit()).resolves.toBeUndefined();
    await expect(second.Commit()).resolves.toBeUndefined();
  });
});

describe('row locks', () => {
  it('are reentrant within the owning transaction', async () => {
    const a = db();
    const scope = await begin(a);

    await a.provider.ExecuteSQL(lockResponse(R1));
    await a.provider.ExecuteSQL(lockResponse(R1));

    expect(a.locks.held()).toEqual([`FormResponse:${R1}`]);
    await scope.Commit();
    expect(a.locks.held()).toEqual([]);
  });

  it('make another connection wait until the holder commits', async () => {
    const a = db();
    const b = a.forkConnection();
    const holder = await begin(a);
    await a.provider.ExecuteSQL(lockResponse(R1));
    const waiterScope = await begin(b);

    const waiting = tracked(b.provider.ExecuteSQL(lockResponse(R1)));
    await drain();
    expect(waiting.done()).toBe(false);

    await holder.Commit();
    await waiting.promise;
    expect(waiting.done()).toBe(true);
    await waiterScope.Commit();
  });

  it('are released when the holder rolls back', async () => {
    const a = db();
    const b = a.forkConnection();
    const holder = await begin(a);
    await a.provider.ExecuteSQL(lockResponse(R1));
    const waiterScope = await begin(b);

    const waiting = tracked(b.provider.ExecuteSQL(lockResponse(R1)));
    await drain();
    expect(waiting.done()).toBe(false);

    await holder.Rollback();
    await waiting.promise;
    await waiterScope.Commit();
  });

  it('survive a savepoint rollback and are released only when the outer transaction settles', async () => {
    const a = db();
    const b = a.forkConnection();
    const outer = await begin(a);
    const savepoint = await begin(a);
    await a.provider.ExecuteSQL(lockResponse(R1));
    await savepoint.Rollback();

    const waiting = tracked(b.provider.ExecuteSQL(lockResponse(R1)));
    await drain();
    expect(waiting.done()).toBe(false);

    await outer.Commit();
    await waiting.promise;
  });

  it('lock one row, not the table: another row is free', async () => {
    const a = db();
    const b = a.forkConnection();
    const holder = await begin(a);
    await a.provider.ExecuteSQL(lockResponse(R1));

    await b.provider.ExecuteSQL(lockResponse(R2));
    await holder.Commit();
  });

  it('taken outside any transaction are released with the statement, as an autocommit statement\'s are', async () => {
    const a = db();
    const b = a.forkConnection();
    await a.provider.ExecuteSQL(lockResponse(R1));

    expect(a.locks.held()).toEqual([]);
    const scope = await begin(b);
    await b.provider.ExecuteSQL(lockResponse(R1));
    await scope.Commit();
  });

  it('a statement outside any transaction still waits for a holder', async () => {
    const a = db();
    const b = a.forkConnection();
    const holder = await begin(a);
    await a.provider.ExecuteSQL(lockResponse(R1));

    const waiting = tracked(b.provider.ExecuteSQL(lockResponse(R1)));
    await drain();
    expect(waiting.done()).toBe(false);
    await holder.Commit();
    await waiting.promise;
    expect(a.locks.held()).toEqual([]);
  });

  it('the recipient lock procedure and the recipient claim take the same row lock', async () => {
    const a = db();
    const b = a.forkConnection();
    const holder = await begin(a);
    await a.provider.ExecuteSQL(claimRecipient(RECIPIENT_A, null));
    await a.provider.ExecuteSQL(lockRecipient(RECIPIENT_A));
    expect(a.locks.held()).toEqual([`FormDistributionRecipient:${RECIPIENT_A}`]);

    const waitingLock = tracked(b.provider.ExecuteSQL(lockRecipient(RECIPIENT_A)));
    const waitingClaim = tracked(a.forkConnection().provider.ExecuteSQL(claimRecipient(RECIPIENT_A, null)));
    await drain();
    expect(waitingLock.done()).toBe(false);
    expect(waitingClaim.done()).toBe(false);

    await holder.Commit();
    await Promise.all([waitingLock.promise, waitingClaim.promise]);
  });

  it('whenWaiting resolves once another connection blocks on a held row', async () => {
    const a = db();
    const b = a.forkConnection();
    const holder = await begin(a);
    await a.provider.ExecuteSQL(lockResponse(R1));
    const blocked = tracked(a.locks.whenWaiting());

    const waiting = b.provider.ExecuteSQL(lockResponse(R1));
    await blocked.promise;
    expect(blocked.done()).toBe(true);
    await holder.Commit();
    await waiting;
  });
});

describe('rollback undoes only its own writes', () => {
  it('a rolled-back response insert is gone, and another connection\'s response committed meanwhile stays', async () => {
    const a = db();
    const b = a.forkConnection();
    const scope = await begin(a);
    await saveResponse(a, R1, 'Partial');
    await saveResponse(b, R2, 'Complete');

    await scope.Rollback();

    expect(a.responses.has(R1)).toBe(false);
    expect(a.responses.get(R2)?.Status).toBe('Complete');
    expect(a.saved.map((s) => s.entityName)).toEqual([RESPONSES]);
  });

  it('a rolled-back response update restores the row as it was', async () => {
    const a = db();
    await saveResponse(a, R1, 'Partial');
    const scope = await begin(a);
    const row = await a.provider.GetEntityObject<ResponseRecord>(RESPONSES);
    await row.Load(R1);
    row.Status = 'Complete';
    expect(await row.Save()).toBe(true);
    expect(a.responses.get(R1)?.Status).toBe('Complete');

    await scope.Rollback();

    expect(a.responses.get(R1)?.Status).toBe('Partial');
  });

  it('a rolled-back recipient claim unlinks the response, and another connection\'s committed link stays', async () => {
    const a = db();
    const b = a.forkConnection();
    const scope = await begin(a);
    await a.provider.ExecuteSQL(claimRecipient(RECIPIENT_A, R1));
    const other = await begin(b);
    await b.provider.ExecuteSQL(claimRecipient(RECIPIENT_B, R2));
    await other.Commit();

    await scope.Rollback();

    const rows = a.tables[RECIPIENTS];
    expect(rows.find((r) => r.ID === RECIPIENT_A)?.FormResponseID).toBeNull();
    expect(rows.find((r) => r.ID === RECIPIENT_B)?.FormResponseID).toBe(R2);
  });
});
