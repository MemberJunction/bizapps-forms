/**
 * The builder's Preview: the author's FULL draft, resolved locally, and nothing sent (#303 Task 10c,
 * DW13 / #75).
 *
 * Preview hands the widget the unpublished definition through the `definition` input. It holds every
 * rule the server would apply, so it resolves where a response ends through the same contracts
 * function the server's `Forms.SaveResponse` runs (`resolveResponseOutcome`) — and, because the draft
 * is the author's and not a respondent's, it must never reach the respondent API: no load, no
 * autosave, no submit.
 */
import '@angular/compiler';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  resolveResponseOutcome,
  type PublishedFormDefinition,
  type PublishedFormQuestion,
} from '@mj-biz-apps/forms-entities/contracts';

import { FakeFormsApi, mountForm, screeningForm, screeningServer, servedAs } from './testing/mj-form-harness';

vi.mock('@angular/core', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@angular/core')>()),
  afterNextRender: () => ({ destroy: () => undefined }),
}));

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

function choice(id: string, points: Record<string, number>): PublishedFormQuestion {
  return {
    id,
    type: 'SingleChoice',
    prompt: id,
    isRequired: false,
    displayOrder: 1,
    options: Object.keys(points).map((value, i) => ({ id: `${id}-${value}`, label: value, value, displayOrder: i })),
    scoring: { points },
  };
}

/** Two scored questions and a score-gated ending: 10 points or more is the "high" band. */
function scoredForm(): PublishedFormDefinition {
  return {
    formId: 'form-2',
    formVersionId: 'version-2',
    name: 'Scored',
    renderMode: 'Scroll',
    settings: { anonymousAllowed: true, captchaRequired: false },
    styleTokens: { cssVariables: {} },
    automations: [],
    pages: [{ id: 'p1', displayOrder: 1, questions: [choice('fit', { good: 6, poor: 0 }), { ...choice('size', { big: 5, small: 1 }), displayOrder: 2 }] }],
    endScreens: [
      {
        id: 'high',
        screenType: 'Ending',
        title: 'Great fit',
        displayOrder: 1,
        conditionalRule: { show: { all: [{ source: 'score', op: 'greaterThan', value: 9 }] } },
      },
      { id: 'default', screenType: 'Ending', title: 'Thanks', displayOrder: 2, isDefault: true },
    ],
  };
}

/** An API that fails the test if Preview ever reaches it. */
function untouchableApi(): FakeFormsApi {
  return new FakeFormsApi(
    () => Promise.reject(new Error('Preview must not load from the respondent API')),
    () => {
      throw new Error('Preview must not save to the respondent API');
    },
  );
}

describe('Preview resolves the ending locally, exactly as the server resolves it (DW13)', () => {
  it.each([
    [{ fit: 'good', size: 'big' }, 'high'],
    [{ fit: 'good', size: 'small' }, 'default'],
    [{ fit: 'poor', size: 'big' }, 'default'],
  ])('answers %o land on %s — the screen resolveResponseOutcome picks for them', async (answers, expected) => {
    const definition = scoredForm();
    const api = untouchableApi();
    const { form } = await mountForm({ api, definition });
    for (const [question, value] of Object.entries(answers)) {
      form.rt.setValue(question, value);
    }
    await form.submit();

    // The server's verdict for the same answers (it runs this one function over the settled payload).
    const server = resolveResponseOutcome(definition, new Map(Object.entries(answers)));
    expect(form.phaseNow).toBe('done');
    expect(form.endingShown).toBe(server.outcome.screen?.id);
    expect(form.endingShown).toBe(expected);
    expect(api.loads).toEqual([]);
    expect(api.saves).toEqual([]);
  });

  it('screens out locally on a committed knockout answer, and records nothing', async () => {
    const api = untouchableApi();
    const { form } = await mountForm({ api, definition: screeningForm() });
    form.rt.setValue('age', 16);
    form.commit();
    await vi.advanceTimersByTimeAsync(0);

    expect(form.phaseNow).toBe('done');
    expect(form.endingShown).toBe('ko');
    expect(api.saves).toEqual([]);
  });

  it('never autosaves, and never banks a checkpoint', async () => {
    const api = untouchableApi();
    const { form } = await mountForm({ api, definition: screeningForm() });
    form.rt.setValue('age', 30);
    form.rt.setValue('comment', 'past the checkpoint');
    form.progress();
    await vi.advanceTimersByTimeAsync(10_000);
    expect(api.saves).toEqual([]);
    expect(form.autosaveNow).toBe('idle');
  });
});

describe('the live widget never resolves an ending itself', () => {
  it('shows the server\'s ending even where its own draft-side resolution would differ', async () => {
    // The projection has no endings to resolve from; whatever the server returns is what shows.
    const api = new FakeFormsApi(servedAs(screeningForm()), (input) => ({ ...screeningServer(input), Ending: undefined, ConfirmationMessage: 'From the server' }));
    const { form } = await mountForm({ api });
    form.rt.setValue('age', 30);
    await form.submit();
    expect(form.endingShown).toBeUndefined();
    expect(form.confirmation).toBe('From the server');
  });

  it('still follows a validated redirect URL on a real published submission', async () => {
    const assign = vi.fn();
    vi.stubGlobal('window', {
      location: { href: 'https://forms.example.com/f/demo', assign },
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    });
    const api = new FakeFormsApi(servedAs(screeningForm()), (input) => ({
      ...screeningServer(input),
      RedirectURL: 'https://booking.example.com/confirmed',
    }));
    const { form } = await mountForm({ api });
    form.rt.setValue('age', 30);
    await form.submit();

    expect(assign).toHaveBeenCalledTimes(1);
    expect(assign).toHaveBeenCalledWith('https://booking.example.com/confirmed');
    expect(form.previewRedirectShown).toBeNull();
  });
});

describe('Preview never hijacks window.location on redirect URLs (Explorer / Electron safety)', () => {
  function stubWindowAssign(): ReturnType<typeof vi.fn> {
    const assign = vi.fn();
    vi.stubGlobal('window', {
      location: { href: 'https://explorer.example.com/forms/builder', assign },
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    });
    return assign;
  }

  it('shows an inline preview notice with a safe external link and emits previewRedirect instead of calling window.location.assign', async () => {
    const assign = stubWindowAssign();
    const definition = scoredForm();
    definition.settings = { ...definition.settings, redirectUrl: 'https://booking.example.com/next?step=1' };
    const { form } = await mountForm({ api: untouchableApi(), definition });
    const emitted: string[] = [];
    form.previewRedirect.subscribe((url) => emitted.push(url));

    form.rt.setValue('fit', 'poor');
    await form.submit();

    expect(assign).not.toHaveBeenCalled();
    expect(form.phaseNow).toBe('done');
    expect(form.previewRedirectShown).toEqual({
      url: 'https://booking.example.com/next?step=1',
      safeHref: 'https://booking.example.com/next?step=1',
    });
    expect(emitted).toEqual(['https://booking.example.com/next?step=1']);
  });

  it('prefers the resolved ending screen redirectURL over the form-wide setting without navigating', async () => {
    const assign = stubWindowAssign();
    const definition = scoredForm();
    definition.settings = { ...definition.settings, redirectUrl: 'https://fallback.example.com/thanks' };
    definition.endScreens = definition.endScreens.map((screen) =>
      screen.id === 'high' ? { ...screen, redirectURL: 'http://vip.example.com/book' } : screen,
    );
    const { form } = await mountForm({ api: untouchableApi(), definition });

    form.rt.setValue('fit', 'good');
    form.rt.setValue('size', 'big');
    await form.submit();

    expect(assign).not.toHaveBeenCalled();
    expect(form.endingShown).toBe('high');
    expect(form.previewRedirectShown).toEqual({
      url: 'http://vip.example.com/book',
      safeHref: 'http://vip.example.com/book',
    });
  });

  it('refuses non-http(s) redirect schemes by withholding safeHref and warning, without navigating', async () => {
    const assign = stubWindowAssign();
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const definition = scoredForm();
    definition.settings = { ...definition.settings, redirectUrl: 'javascript:alert(1)' };
    const { form } = await mountForm({ api: untouchableApi(), definition });

    form.rt.setValue('fit', 'poor');
    await form.submit();

    expect(assign).not.toHaveBeenCalled();
    expect(form.previewRedirectShown).toEqual({
      url: 'javascript:alert(1)',
      safeHref: null,
    });
    expect(warn).toHaveBeenCalled();
    warn.mockRestore();
  });

  it('renders relative redirect URLs as plain text (safeHref: null) so Preview never links into Explorer', async () => {
    const assign = stubWindowAssign();
    const definition = scoredForm();
    definition.settings = { ...definition.settings, redirectUrl: '/thanks' };
    const { form } = await mountForm({ api: untouchableApi(), definition });

    form.rt.setValue('fit', 'poor');
    await form.submit();

    expect(assign).not.toHaveBeenCalled();
    expect(form.previewRedirectShown).toEqual({
      url: '/thanks',
      safeHref: null,
    });
  });

  it('guards early knockout redirects in Preview mode too', async () => {
    const assign = stubWindowAssign();
    const definition = screeningForm();
    definition.endScreens = definition.endScreens.map((screen) =>
      screen.id === 'ko' ? { ...screen, redirectURL: 'https://example.com/ineligible' } : screen,
    );
    const { form } = await mountForm({ api: untouchableApi(), definition });
    const emitted: string[] = [];
    form.previewRedirect.subscribe((url) => emitted.push(url));

    form.rt.setValue('age', 16);
    form.commit();
    await vi.advanceTimersByTimeAsync(0);

    expect(assign).not.toHaveBeenCalled();
    expect(form.phaseNow).toBe('done');
    expect(form.endingShown).toBe('ko');
    expect(form.previewRedirectShown).toEqual({
      url: 'https://example.com/ineligible',
      safeHref: 'https://example.com/ineligible',
    });
    expect(emitted).toEqual(['https://example.com/ineligible']);
  });

  it('clears the preview redirect notice when jumping to another screen via showScreen', async () => {
    stubWindowAssign();
    const definition = scoredForm();
    definition.settings = { ...definition.settings, redirectUrl: 'https://example.com/thanks' };
    const { form } = await mountForm({ api: untouchableApi(), definition });

    form.rt.setValue('fit', 'poor');
    await form.submit();
    expect(form.previewRedirectShown).not.toBeNull();

    form.showScreen({ kind: 'questions' });
    expect(form.previewRedirectShown).toBeNull();
  });
});
