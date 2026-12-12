import '@angular/compiler';
import { afterEach, beforeEach, describe, it, expect, vi } from 'vitest';
import type { FormsSaveResponseOutput } from '@mj-biz-apps/forms-entities';
import { canEditSubmittedResponse, outcomeForResult, shouldIgnoreSubmit, type WidgetPhase } from './submit-phase';
import { FakeFormsApi, mountForm, screeningForm, screeningServer, servedAs } from '../testing/mj-form-harness';

vi.mock('@angular/core', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@angular/core')>()),
  afterNextRender: () => ({ destroy: () => undefined }),
}));

describe('shouldIgnoreSubmit (double-submit guard)', () => {
  it('ignores re-entrant submits while submitting or already done', () => {
    expect(shouldIgnoreSubmit('submitting')).toBe(true);
    expect(shouldIgnoreSubmit('done')).toBe(true);
  });

  it('allows a submit from ready / error', () => {
    const allow: WidgetPhase[] = ['ready', 'error', 'loading'];
    for (const p of allow) {
      expect(shouldIgnoreSubmit(p)).toBe(false);
    }
  });

  it('ignores a submit once the session has expired — nothing sent with that token can succeed', () => {
    // bizapps-forms#123: the session JWT has lapsed and MJ issues no refresh tokens, so a submit
    // from here is not a retry, it is a guaranteed 401. The phase is terminal, like `done`.
    expect(shouldIgnoreSubmit('expired')).toBe(true);
  });
});

describe('outcomeForResult (done-transition)', () => {
  it('a successful result with NO redirect reaches done and does not redirect', () => {
    const res: FormsSaveResponseOutput = { Success: true, ResponseID: 'r1', Status: 'Complete', Outcome: 'ended', Errors: [] };
    expect(outcomeForResult(res)).toEqual({ phase: 'done', redirect: false });
  });

  it('a successful result WITH a redirect reaches done AND redirects', () => {
    const res: FormsSaveResponseOutput = { Success: true, ResponseID: 'r1', Status: 'Complete', Outcome: 'ended', RedirectURL: 'https://x/y', Errors: [] };
    expect(outcomeForResult(res)).toEqual({ phase: 'done', redirect: true });
  });

  it('a failed result returns to ready (never done), never redirects', () => {
    const res: FormsSaveResponseOutput = { Success: false, ResponseID: null, Status: null, Outcome: 'continue', Errors: [{ QuestionID: null, Message: 'bad' }] };
    expect(outcomeForResult(res)).toEqual({ phase: 'ready', redirect: false });
  });

  it('an empty success (no id, no redirect) still reaches the confirmation screen', () => {
    // Regression: a scroll-mode submit that returns success must show the thank-you screen.
    const res: FormsSaveResponseOutput = { Success: true, ResponseID: null, Status: null, Outcome: 'ended', Errors: [] };
    expect(outcomeForResult(res).phase).toBe('done');
  });

  it('a conflict result requests a reload rather than leaving the respondent on stale answers', () => {
    const res: FormsSaveResponseOutput = {
      Success: false,
      ResponseID: 'r1',
      Status: 'Complete',
      Outcome: 'continue',
      Conflict: true,
      SubmissionRevision: 2,
      Errors: [{ QuestionID: null, Message: 'Your response was changed on another device. It has been reloaded.' }],
    };
    expect(outcomeForResult(res)).toEqual({ phase: 'ready', redirect: false, reload: true });
  });
});

describe('done phase offers edit when editable', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('pure phase helper offers edit only in done on a Complete, Editable response with an id', () => {
    expect(canEditSubmittedResponse('done', { ResponseID: 'r1', Status: 'Complete', Editable: true })).toBe(true);
    expect(canEditSubmittedResponse('done', { ResponseID: 'r1', Status: 'Complete', Editable: false })).toBe(false);
    expect(canEditSubmittedResponse('done', { ResponseID: 'r1', Status: 'Disqualified', Editable: true })).toBe(false);
    expect(canEditSubmittedResponse('done', { ResponseID: null, Status: 'Complete', Editable: true })).toBe(false);
    expect(canEditSubmittedResponse('ready', { ResponseID: 'r1', Status: 'Complete', Editable: true })).toBe(false);
  });

  it('widget offers edit when a submitted response is editable, reopens via Forms.ReopenResponse, and submits with EditingRevision', async () => {
    const api = new FakeFormsApi(servedAs(screeningForm()), (input) => ({
      ...screeningServer(input),
      Editable: true,
      SubmissionRevision: input.EditingRevision ? input.EditingRevision + 1 : 1,
    }));
    const { form } = await mountForm({ api });
    form.rt.setValue('name', 'Ada');
    form.rt.setValue('age', 30);
    await form.submit();

    expect(form.phaseNow).toBe('done');
    expect(form.canEditNow).toBe(true);

    await form.editSubmitted();

    expect(api.reopens).toEqual([{ Slug: 'the-slug', ResponseID: api.savesOf('final')[0].ClientResponseID }]);
    expect(form.phaseNow).toBe('ready');

    form.rt.setValue('name', 'Grace');
    await form.submit();

    expect(form.phaseNow).toBe('done');
    const finals = api.savesOf('final');
    expect(finals).toHaveLength(2);
    expect(finals[1].EditingRevision).toBe(1);
  });

  it('resuming a Complete, editable response on a personal link offers edit on mount', async () => {
    const full = screeningForm();
    const api = new FakeFormsApi(
      async () => ({
        ...(await servedAs(full)()),
        resume: {
          responseId: 'r-personal',
          status: 'Complete',
          formVersionId: full.formVersionId,
          answers: [{ QuestionID: 'name', TextValue: 'Ada' }, { QuestionID: 'age', NumericValue: 30 }],
          editable: true,
          submissionRevision: 2,
        },
      }),
      (input) => ({ ...screeningServer(input), Editable: true, SubmissionRevision: 3 }),
    );
    api.reopen = () => ({ Success: true, SubmissionRevision: 2, Message: null });

    const { form } = await mountForm({ api });

    expect(form.phaseNow).toBe('done');
    expect(form.canEditNow).toBe(true);

    await form.editSubmitted();
    expect(form.phaseNow).toBe('ready');
    form.rt.setValue('name', 'Grace');
    await form.submit();

    expect(api.savesOf('final')[0].EditingRevision).toBe(2);
  });

  it('a conflict on resubmit reloads the response and shows the conflict message', async () => {
    const full = screeningForm();
    let loads = 0;
    const api = new FakeFormsApi(
      async () => {
        loads++;
        const base = await servedAs(full)();
        return loads === 1
          ? base
          : {
              ...base,
              resume: {
                responseId: 'r-1',
                status: 'Complete',
                formVersionId: full.formVersionId,
                answers: [{ QuestionID: 'name', TextValue: 'Hopper' }, { QuestionID: 'age', NumericValue: 35 }],
                editable: true,
                submissionRevision: 2,
              },
            };
      },
      (input) =>
        input.EditingRevision
          ? {
              Success: false,
              ResponseID: 'r-1',
              Status: 'Complete',
              Outcome: 'continue',
              Conflict: true,
              SubmissionRevision: 2,
              Errors: [{ QuestionID: null, Message: 'Your response was changed on another device. It has been reloaded.' }],
            }
          : { ...screeningServer(input), ResponseID: 'r-1', Editable: true, SubmissionRevision: 1 },
    );

    const { form } = await mountForm({ api });
    form.rt.setValue('name', 'Ada');
    form.rt.setValue('age', 30);
    await form.submit();
    await form.editSubmitted();

    form.rt.setValue('name', 'Grace');
    await form.submit();
    await vi.advanceTimersByTimeAsync(0);

    expect(loads).toBe(2);
    expect(form.phaseNow).toBe('done');
    expect(form.bannerText).toContain('Your response was changed on another device');
    expect(form.rt.currentAnswers().get('name')).toBe('Hopper');
  });
});

describe('no autosave while editing', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('holds edits in the widget with zero partial saves after reopening a submitted response', async () => {
    const api = new FakeFormsApi(servedAs(screeningForm()), (input) => ({
      ...screeningServer(input),
      Editable: true,
      SubmissionRevision: input.EditingRevision ? input.EditingRevision + 1 : 1,
    }));
    const { form } = await mountForm({ api });
    form.rt.setValue('name', 'Ada');
    form.rt.setValue('age', 30);
    await form.submit();
    expect(api.savesOf('partial')).toHaveLength(0);

    await form.editSubmitted();
    expect(form.phaseNow).toBe('ready');

    form.rt.setValue('name', 'Grace');
    form.progress();
    form.commit();
    await vi.advanceTimersByTimeAsync(120_000);

    expect(api.savesOf('partial')).toHaveLength(0);
    expect(form.autosaveNow).toBe('idle');
  });
});
