/**
 * A personal link opened on two devices at once (identified-respondents plan Task A2).
 *
 * Each device mints its own client response id before either has saved. The server serialises the
 * recipient's FIRST save on the recipient row: the loser's save is folded onto the winner's response
 * and answered with THAT id. From then on the loser must write to the adopted response — sending its
 * own minted id again would name a row that does not exist under this recipient, and the server
 * would have to adopt again on every save (or, on a resume session, refuse it as foreign).
 */
import '@angular/compiler';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { FormsSaveResponseInput, FormsSaveResponseOutput } from '@mj-biz-apps/forms-entities';
import { FakeFormsApi, mountForm, screeningForm, screeningServer, servedAs } from './testing/mj-form-harness';

vi.mock('@angular/core', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@angular/core')>()),
  afterNextRender: () => ({ destroy: () => undefined }),
}));

const DEBOUNCE_MS = 1500;
/** The response the OTHER device created first, which the server folds this device's save onto. */
const ADOPTED = '7a1d0c11-0000-4000-8000-0000000000ad';

/** A server that answers every save with the adopted response, as the recipient claim does. */
function adoptingServer(input: FormsSaveResponseInput): FormsSaveResponseOutput {
  return { ...screeningServer(input), ResponseID: ADOPTED };
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.spyOn(console, 'warn').mockImplementation(() => undefined);
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('adopted response id replaces the client id', () => {
  it('the autosave after an adopting autosave targets the adopted response', async () => {
    const api = new FakeFormsApi(servedAs(screeningForm()), adoptingServer);
    const { form } = await mountForm({ api });
    form.rt.setValue('name', 'Sam');
    form.progress();
    await vi.advanceTimersByTimeAsync(DEBOUNCE_MS);
    form.rt.setValue('name', 'Sam B');
    form.progress();
    await vi.advanceTimersByTimeAsync(DEBOUNCE_MS);

    const partials = api.savesOf('partial');
    expect(partials).toHaveLength(2);
    expect(partials[0].ClientResponseID).not.toBe(ADOPTED);
    expect(partials[1].ClientResponseID).toBe(ADOPTED);
  });

  it('the final submit after an adopting autosave targets the adopted response', async () => {
    const api = new FakeFormsApi(servedAs(screeningForm()), adoptingServer);
    const { form } = await mountForm({ api });
    form.rt.setValue('name', 'Sam');
    form.rt.setValue('age', 30);
    form.progress();
    await vi.advanceTimersByTimeAsync(DEBOUNCE_MS);

    await form.submit();

    expect(api.savesOf('final').map((s) => s.ClientResponseID)).toEqual([ADOPTED]);
  });

  it('an echo of the same id in another case is not an adoption', async () => {
    // SQL Server hands a GUID back upper-cased; that is the same row, and must not churn the id.
    const api = new FakeFormsApi(servedAs(screeningForm()), (input) => ({
      ...screeningServer(input),
      ResponseID: input.ClientResponseID?.toUpperCase() ?? null,
    }));
    const { form } = await mountForm({ api });
    form.rt.setValue('name', 'Sam');
    form.progress();
    await vi.advanceTimersByTimeAsync(DEBOUNCE_MS);
    form.rt.setValue('name', 'Sam B');
    form.progress();
    await vi.advanceTimersByTimeAsync(DEBOUNCE_MS);

    const [first, second] = api.savesOf('partial');
    expect(second.ClientResponseID).toBe(first.ClientResponseID);
  });
});
