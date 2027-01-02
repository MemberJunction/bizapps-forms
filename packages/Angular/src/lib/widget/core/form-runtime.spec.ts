import { describe, it, expect } from 'vitest';
import type { PublishedFormDefinition, PublishedFormQuestion } from '@mj-biz-apps/forms-entities/contracts';
import {
  resolveResponseOutcome,
  respondentFormDefinitionSchema,
  toRespondentDefinition,
  validateAnswers,
} from '@mj-biz-apps/forms-entities/contracts';
import { FormRuntime } from './form-runtime';
import { fullForm, projectionForm } from './widget-form';

/** A runtime over an author's full definition — the kind every case here was written against. */
const runtimeFor = (definition: PublishedFormDefinition): FormRuntime => new FormRuntime(fullForm(definition));

/** A small two-page form with a conditional follow-up + a required field. */
function makeDefinition(): PublishedFormDefinition {
  return {
    formId: 'f1',
    formVersionId: 'v1',
    name: 'Test',
    renderMode: 'Scroll',
    settings: { anonymousAllowed: true, captchaRequired: false },
    styleTokens: { cssVariables: {} },
    automations: [],
    endScreens: [],
    pages: [
      {
        id: 'p1',
        displayOrder: 1,
        questions: [
          {
            id: 'q-color',
            type: 'SingleChoice',
            prompt: 'Favorite color',
            isRequired: true,
            displayOrder: 1,
            options: [
              { id: 'o1', label: 'Blue', value: 'blue', displayOrder: 1 },
              { id: 'o2', label: 'Other', value: 'other', displayOrder: 2 },
            ],
          },
          {
            id: 'q-other',
            type: 'ShortText',
            prompt: 'Which color?',
            isRequired: true,
            displayOrder: 2,
            options: [],
            conditionalRule: { show: { all: [{ questionId: 'q-color', op: 'equals', value: 'other' }] } },
          },
          {
            id: 'q-note',
            type: 'Statement',
            prompt: 'Thanks!',
            isRequired: false,
            displayOrder: 3,
            options: [],
          },
        ],
      },
    ],
  };
}

describe('FormRuntime', () => {
  it('hides a conditional question until its trigger is met', () => {
    const rt = runtimeFor(makeDefinition());
    const page = rt.visiblePages()[0];
    expect(rt.visibleQuestions(page).map((q) => q.id)).toEqual(['q-color', 'q-note']);

    rt.setValue('q-color', 'other');
    expect(rt.visibleQuestions(page).map((q) => q.id)).toEqual(['q-color', 'q-other', 'q-note']);
  });

  it('excludes Statement questions from the answerable set', () => {
    const rt = runtimeFor(makeDefinition());
    expect(rt.visibleAnswerableQuestions().some((q) => q.type === 'Statement')).toBe(false);
  });

  it('computes progress over visible answerable questions', () => {
    const rt = runtimeFor(makeDefinition());
    expect(rt.progress()).toBe(0); // q-color unanswered, q-other hidden
    rt.setValue('q-color', 'blue');
    expect(rt.progress()).toBe(1); // only q-color is answerable while q-other is hidden
  });

  it('is invalid while a required visible question is empty', () => {
    const rt = runtimeFor(makeDefinition());
    expect(rt.isFormValid()).toBe(false);
    rt.setValue('q-color', 'blue');
    expect(rt.isFormValid()).toBe(true);
  });

  it('re-requires the conditional question once it becomes visible', () => {
    const rt = runtimeFor(makeDefinition());
    rt.setValue('q-color', 'other');
    expect(rt.isFormValid()).toBe(false); // q-other now visible + required + empty
    rt.setValue('q-other', 'teal');
    expect(rt.isFormValid()).toBe(true);
  });

  it('builds wire answers only for visible answered questions', () => {
    const rt = runtimeFor(makeDefinition());
    rt.setValue('q-color', 'blue');
    const inputs = rt.buildAnswerInputs();
    expect(inputs).toEqual([{ questionId: 'q-color', textValue: 'blue' }]);
  });
});

/** A single Phone question — the type this branch newly taught the widget to validate. */
function phoneDefinition(): PublishedFormDefinition {
  return {
    formId: 'f',
    formVersionId: 'v',
    name: 'Phone',
    renderMode: 'Scroll',
    settings: { anonymousAllowed: true, captchaRequired: false },
    styleTokens: { cssVariables: {} },
    automations: [],
    endScreens: [],
    pages: [
      {
        id: 'p',
        displayOrder: 1,
        questions: [
          { id: 'q-phone', type: 'Phone', prompt: 'Phone', isRequired: false, displayOrder: 1, options: [] },
        ],
      },
    ],
  };
}

describe('FormRuntime — a value being typed is not yet a wrong answer', () => {
  // The CONTRACT the components must honour: `setValue` is the keystroke, `markTouched` is the
  // commit. Keeping them separate is what stops a format error appearing while the respondent is
  // still typing. Before this branch `Phone` fell through to `default: return VALID`, so it never
  // errored at all; now `isPhone` wants 7+ digits, and a component that marks touched on every
  // keystroke shows "Enter a valid phone number." from the first digit to the sixth — re-announced
  // each time, since the message carries `role="alert"`. That is the client-side twin of the
  // autosave bug on the server: holding an in-progress value to a finished value's standard.
  const q = () => phoneDefinition().pages[0].questions[0];

  // NOTE ON WHAT THIS CAN AND CANNOT CATCH. The bug lived in the COMPONENTS — they called
  // `markTouched` on every keystroke — and the runtime was correct throughout, so the first test
  // below passes on `origin/next` too. It is a contract test, not a regression test: it pins the
  // half of the rule the runtime owns. The other half is template wiring, and this repo has no
  // TestBed, so nothing here can catch a component that marks touched at the wrong moment. That
  // was verified in a real browser instead, and would need a component/e2e harness to automate.
  it('shows no error while a phone number is being typed', () => {
    const runtime = runtimeFor(phoneDefinition());
    for (const partial of ['5', '55', '555', '55501']) {
      runtime.setValue('q-phone', partial);
      expect(runtime.visibleErrorFor(q())).toBeNull();
    }
  });

  it('shows the error once the field is committed, and clears it when the value becomes valid', () => {
    const runtime = runtimeFor(phoneDefinition());
    runtime.setValue('q-phone', '55501');
    runtime.markTouched('q-phone');
    expect(runtime.visibleErrorFor(q())).toBe('Enter a valid phone number.');

    runtime.setValue('q-phone', '555 010 1234');
    expect(runtime.visibleErrorFor(q())).toBeNull();
  });
});

describe('FormRuntime composite part errors', () => {
  function contactForm(): PublishedFormDefinition {
    const def = makeDefinition();
    def.pages[0].questions = [
      { id: 'q-contact', type: 'ContactInfo', prompt: 'Your details', isRequired: false, displayOrder: 1, options: [] },
    ];
    return def;
  }

  it('stays silent until the question is touched, like the group message does', () => {
    const rt = runtimeFor(contactForm());
    rt.setValue('q-contact', { email: 'fsa', phone: '12' });
    const question = rt.visiblePages()[0].questions[0];

    expect(rt.visiblePartErrorsFor(question)).toEqual({});

    rt.touchAll([question]);
    expect(rt.visiblePartErrorsFor(question)).toEqual({
      email: 'Enter a valid email address.',
      phone: 'Enter a valid phone number.',
    });
  });
});

// --- Progress ---------------------------------------------------------------

/** A form whose questions are described inline, so each progress case reads as its own shape. */
function formOf(
  questions: Array<Partial<PublishedFormQuestion> & { id: string }>,
): PublishedFormDefinition {
  const def = makeDefinition();
  def.pages[0].questions = questions.map((q, i) => ({
    type: 'ShortText',
    prompt: q.id,
    isRequired: false,
    displayOrder: i + 1,
    options: [],
    ...q,
  })) as PublishedFormQuestion[];
  return def;
}

/** The ids the widget would SEND right now. */
const sentIds = (rt: FormRuntime): string[] => rt.buildAnswerInputs().map((a) => a.questionId);

/**
 * What the server derives from what the widget sends — the server's own call (`validateAnswers`)
 * over the widget's own payload. The invariant these cases pin is that the widget RENDERS exactly
 * that set; the derivation itself (`settleVisibility`) is tested in the contracts.
 */
const serverSees = (def: PublishedFormDefinition, rt: FormRuntime): string[] =>
  validateAnswers(def, rt.buildAnswerInputs(), 'complete').visibility.answerable.map((q) => q.id);

describe('FormRuntime — what is sent', () => {
  /**
   * The raw map keeps an answer whose question has since been hidden: `setValue` deletes a key
   * only on null/undefined, and nothing prunes on visibility change. The payload must not.
   */
  it('drops an answer whose question is no longer visible', () => {
    const rt = runtimeFor(
      formOf([
        { id: 'gate' },
        { id: 'detail', conditionalRule: { show: { all: [{ questionId: 'gate', op: 'equals', value: 'Company' }] } } },
      ]),
    );
    rt.setValue('gate', 'Company');
    rt.setValue('detail', 'left over');
    expect(sentIds(rt).sort()).toEqual(['detail', 'gate']);

    rt.setValue('gate', 'Individual');
    // Still in the raw map — nothing prunes it — but no longer part of what this form is saying.
    expect(rt.currentAnswers().has('detail')).toBe(true);
    expect(sentIds(rt)).toEqual(['gate']);
  });
});

describe('FormRuntime renders what the server derives from the payload', () => {
  /**
   * The server reads the answers that arrive AND re-derives the visible question set from them.
   * The widget used to keep a one-pass mirror of that (`transmittedView`) beside its own fixed
   * point; both sides now call `settleVisibility`, and these pin the agreement end to end.
   */
  const chained = () =>
    formOf([
      { id: 'type' },
      { id: 'sector', conditionalRule: { show: { all: [{ questionId: 'type', op: 'equals', value: 'Company' }] } } },
      { id: 'risk', conditionalRule: { show: { all: [{ questionId: 'sector', op: 'equals', value: 'Energy' }] } } },
    ]);

  it('drops an orphaned question whose rule reads an answer that is itself hidden', () => {
    const def = chained();
    const rt = runtimeFor(def);
    rt.setValue('type', 'Company');
    rt.setValue('sector', 'Energy');
    rt.setValue('risk', 'High');
    expect(rt.visibleAnswerableQuestions().map((q) => q.id)).toEqual(['type', 'sector', 'risk']);

    // Hiding `sector` orphans `risk`'s rule: it reads `sector` from the raw map and would still
    // pass. Settled, `risk` is not rendered, so it is not sent, so there is nothing to disagree on.
    rt.setValue('type', 'Individual');
    expect(sentIds(rt)).toEqual(['type']);
    expect(rt.visibleAnswerableQuestions().map((q) => q.id)).toEqual(serverSees(def, rt));
  });

  it('renders a question the server will REQUIRE, even when the raw map hides it', () => {
    // `why` is shown when `detail isNotAnswered`. The respondent picks Company, types a detail,
    // switches to Individual: nothing prunes `detail` from the raw map, so a one-pass reading
    // hides `why` — while the server, seeing no `detail`, shows it AND requires it, rejecting the
    // submission over a field that was never on screen, on every retry.
    const def = formOf([
      { id: 'gate' },
      { id: 'detail', conditionalRule: { show: { all: [{ questionId: 'gate', op: 'equals', value: 'Company' }] } } },
      { id: 'why', isRequired: true, conditionalRule: { show: { all: [{ questionId: 'detail', op: 'isNotAnswered' }] } } },
    ]);
    const rt = runtimeFor(def);
    rt.setValue('gate', 'Company');
    rt.setValue('detail', 'Acme');
    rt.setValue('gate', 'Individual');

    expect(rt.visibleAnswerableQuestions().map((q) => q.id)).toEqual(['gate', 'why']);
    expect(serverSees(def, rt)).toEqual(['gate', 'why']);
  });
});

describe('FormRuntime progress', () => {
  /**
   * This used to read `does not let optional questions dilute the bar` and assert `toBe(1)` on
   * exactly this form — #88 at runtime level: one required question answered, three blank optional
   * ones sitting underneath, bar completely full. Same form, opposite verdict.
   *
   * SUBMITTABLE and COMPLETE are different facts. The bar reports the second; `isFormValid` (and
   * the ready line it drives) reports the first, which is why the bar no longer has to overload
   * its own top end to say "you can submit".
   */
  it('counts the optional questions too, so a merely submittable form does not read full', () => {
    const rt = runtimeFor(
      formOf([
        { id: 'req', isRequired: true },
        { id: 'opt-a' },
        { id: 'opt-b' },
        { id: 'opt-c' },
      ]),
    );

    rt.setValue('req', 'answered');
    expect(rt.isFormValid()).toBe(true);
    expect(rt.progress()).toBeLessThan(1);

    rt.setValue('opt-a', 'x');
    rt.setValue('opt-b', 'x');
    rt.setValue('opt-c', 'x');
    expect(rt.progress()).toBe(1);
  });

  it('does not read full after one row of a five-row Matrix, which Next would still refuse', () => {
    const rows = ['r1', 'r2', 'r3', 'r4', 'r5'].map((value, i) => ({ id: value, value, label: value, displayOrder: i, matrixAxis: 'Row' as const }));
    const columns = ['good', 'bad'].map((value, i) => ({ id: value, value, label: value, displayOrder: i, matrixAxis: 'Column' as const }));
    const rt = runtimeFor(formOf([{ id: 'grid', type: 'Matrix', isRequired: true, options: [...rows, ...columns] }]));

    rt.setValue('grid', { r1: 'good' });

    expect(rt.progress()).toBeGreaterThan(0);
    expect(rt.progress()).toBeLessThan(1);
  });

  // `isRequired` reaches the weighting — the mapping this class owns, and the one thing
  // `progress.spec.ts` cannot see, since it is handed `ProgressQuestion` already built.
  it('still weights the required answer above an optional one', () => {
    const form = () =>
      runtimeFor(formOf([{ id: 'req', isRequired: true }, { id: 'opt-a' }, { id: 'opt-b' }]));

    const afterRequired = form();
    afterRequired.setValue('req', 'answered');
    const afterOptional = form();
    afterOptional.setValue('opt-a', 'answered');

    expect(afterRequired.progress()).toBeGreaterThan(afterOptional.progress());
  });
});

describe('FormRuntime progress with nothing required', () => {
  it('still moves as an all-optional form is filled in, rather than dividing by zero', () => {
    const rt = runtimeFor(formOf([{ id: 'a' }, { id: 'b' }, { id: 'c' }, { id: 'd' }]));

    expect(rt.progress()).toBe(0);

    rt.setValue('a', 'x');
    expect(rt.progress()).toBe(0.25);
  });
});

describe('FormRuntime progress and conditional questions', () => {
  /** A required follow-up that only exists once the trigger says 'yes'. */
  function conditionalForm(): PublishedFormDefinition {
    return formOf([
      { id: 'trigger', isRequired: true },
      {
        id: 'followup',
        isRequired: true,
        conditionalRule: { show: { all: [{ questionId: 'trigger', op: 'equals', value: 'yes' }] } },
      },
    ]);
  }

  it('ignores a required question the respondent cannot see', () => {
    const rt = runtimeFor(conditionalForm());

    rt.setValue('trigger', 'no');

    // Only `trigger` is on the path, and it is answered.
    expect(rt.progress()).toBe(1);
  });

  it('drops back when an answer reveals more required work', () => {
    const rt = runtimeFor(conditionalForm());

    rt.setValue('trigger', 'yes');

    // The follow-up now exists and is unanswered: 1 of 2.
    expect(rt.progress()).toBe(0.5);

    rt.setValue('followup', 'done');
    expect(rt.progress()).toBe(1);
  });

  it('only rises as the respondent works down one branch', () => {
    const rt = runtimeFor(conditionalForm());
    const seen = [rt.progress()];

    rt.setValue('trigger', 'yes');
    seen.push(rt.progress());
    rt.setValue('followup', 'done');
    seen.push(rt.progress());

    for (let i = 1; i < seen.length; i++) {
      expect(seen[i], `step ${i} moved the bar backwards`).toBeGreaterThan(seen[i - 1]);
    }
    expect(seen[seen.length - 1]).toBe(1);
  });

  /**
   * Repro #2 in #88, at the level it was reported: the respondent picked "Blue", the bar read
   * 100% with eight optional questions blank below it, and switching to "Other" then dropped it
   * to 50% — the bar running BACKWARDS out of a state it had called finished.
   *
   * A bar over a branching form can legitimately fall: switching branches grows the path, and the
   * denominator with it. Typeform has the same property, and the alternative — clamping to a
   * high-water mark — would hold 100% over a required question the respondent has not answered,
   * which is the lie this whole change is about. What must not happen is falling out of a CLAIMED
   * COMPLETE state, and that is what this pins: on this form the bar never claims one.
   */
  it('never claims completion on a branching form while questions are still blank', () => {
    const rt = runtimeFor(
      formOf([
        { id: 'q-color', isRequired: true },
        ...Array.from({ length: 8 }, (_, i) => ({ id: `opt-${i}` })),
        {
          id: 'q-other',
          isRequired: true,
          conditionalRule: {
            show: { all: [{ questionId: 'q-color', op: 'equals', value: 'other' }] },
          },
        },
      ]),
    );

    rt.setValue('q-color', 'blue');
    expect(rt.progress(), 'read complete with eight optional questions blank').toBeLessThan(1);

    rt.setValue('q-color', 'other');
    expect(rt.progress(), 'read complete with a revealed required question blank').toBeLessThan(1);
  });

  /**
   * The boundary of the decision above, written down so it is a decision and not an oversight.
   *
   * A respondent who genuinely finishes a short branching form and then goes back and switches
   * branches WILL see the bar fall from 100%, because the denominator is the current path and the
   * new branch is longer. #88 asks that the bar never fall from 100%, and this is the one case
   * where it still can — the difference being that the 100% is now earned rather than claimed over
   * blank questions.
   *
   * The alternative is a high-water clamp, and it is worse in exactly the way the issue is about:
   * it would hold 100% over a required follow-up nobody has answered, which is the original lie
   * with the sign flipped. An honest bar over a path that can grow is the trade Typeform makes too.
   */
  it('falls from an EARNED completion when the respondent switches to a longer branch', () => {
    const rt = runtimeFor(
      formOf([
        { id: 'q-color', isRequired: true },
        { id: 'q-opt' },
        {
          id: 'q-other',
          isRequired: true,
          conditionalRule: {
            show: { all: [{ questionId: 'q-color', op: 'equals', value: 'other' }] },
          },
        },
      ]),
    );
    rt.setValue('q-color', 'blue');
    rt.setValue('q-opt', 'noted');

    // Earned: every question on this path is answered.
    expect(rt.progress()).toBe(1);

    rt.setValue('q-color', 'other');
    expect(rt.progress()).toBeLessThan(1);
    expect(rt.isFormValid()).toBe(false);
  });
});

describe('FormRuntime progress and the submit button read the same path', () => {
  /**
   * The bar and the button answer DIFFERENT questions — how much is filled in, versus whether it
   * can be submitted — and since #88 they are reported by different controls. What they must still
   * share is the SET they judge: `progress` counts only visible questions and `isFormValid` judges
   * only visible questions, so the pair has to move together as a show rule opens and closes. A
   * full bar over a form the button will not accept leaves the respondent no clue what is missing;
   * so does a bar that has already stopped counting a question the button is still holding.
   *
   * These cases used to exercise the `require` verb, which was the other way the two could diverge.
   * Visibility is the way they still can.
   */
  it('a required question revealed by a show rule holds both the bar and the button back', () => {
    const rt = runtimeFor(
      formOf([
        { id: 'q1', isRequired: true },
        {
          id: 'q2',
          isRequired: true,
          conditionalRule: { show: { all: [{ questionId: 'q1', op: 'equals', value: 'Other' }] } },
        },
      ]),
    );
    rt.setValue('q1', 'Other');

    expect(rt.isFormValid()).toBe(false);
    expect(rt.progress()).toBeLessThan(1);
  });

  it('and stops counting once the show rule no longer fires', () => {
    const rt = runtimeFor(
      formOf([
        { id: 'q1', isRequired: true },
        {
          id: 'q2',
          isRequired: true,
          conditionalRule: { show: { all: [{ questionId: 'q1', op: 'equals', value: 'Other' }] } },
        },
      ]),
    );
    rt.setValue('q1', 'Red');

    expect(rt.isFormValid()).toBe(true);
    expect(rt.progress()).toBe(1);
  });
});

describe('FormRuntime progress edge cases', () => {
  it('reports complete for a form with nothing to answer', () => {
    // Vacuously: no unanswered question is left. The renderers do not show a bar in this state at
    // all (see `hasAnswerableQuestions`), so the number is never painted — it is here so the
    // function stays total rather than growing a null case.
    expect(runtimeFor(formOf([{ id: 's', type: 'Statement' }])).progress()).toBe(1);
  });

  it('says when there is nothing to fill in, which is what suppresses the bar', () => {
    const copyOnly = runtimeFor(formOf([{ id: 's', type: 'Statement' }]));
    const askSomething = runtimeFor(formOf([{ id: 's', type: 'Statement' }, { id: 'q' }]));

    expect(copyOnly.hasAnswerableQuestions()).toBe(false);
    expect(askSomething.hasAnswerableQuestions()).toBe(true);
  });

  it('goes back down when an answer is cleared', () => {
    const rt = runtimeFor(formOf([{ id: 'a', isRequired: true }, { id: 'b', isRequired: true }]));

    rt.setValue('a', 'x');
    expect(rt.progress()).toBe(0.5);

    rt.setValue('a', '');
    expect(rt.progress()).toBe(0);
  });

  it('counts a supplied answer even while it is still invalid, so the bar does not flicker as you type', () => {
    const rt = runtimeFor(formOf([{ id: 'e', type: 'Email', isRequired: true }]));

    rt.setValue('e', 'not-an-email-yet');

    expect(rt.progress()).toBe(1);
  });

  it('never leaves the 0..1 range it is rendered as a percentage from', () => {
    const rt = runtimeFor(formOf([{ id: 'a', isRequired: true }, { id: 'b' }]));
    for (const v of ['', 'x']) {
      rt.setValue('a', v);
      rt.setValue('b', v);
      expect(rt.progress()).toBeGreaterThanOrEqual(0);
      expect(rt.progress()).toBeLessThanOrEqual(1);
    }
  });
});

/**
 * What the SCROLL renderer puts on screen.
 *
 * Scroll mode asks the runtime for one page's questions at a time, and that reader applied the
 * question's own `show` rule and nothing else — so a `Go to` rule changed what the form SUBMITS
 * without changing what it DISPLAYS. Three things came apart at once, all silent:
 *
 *  - a skipped question stayed on screen, asterisk and all, and was never validated on submit;
 *  - whatever the respondent typed into it was dropped from the payload;
 *  - the progress bar counted the flow's set, so it could read 100% with visibly empty
 *    required fields still on the page.
 *
 * One walk decides what renders, and the renderer reads that walk. `visibleAnswerableQuestions`
 * is the same walk narrowed to answerable types, so the two cannot disagree by construction.
 */
function jumpDefinition(): PublishedFormDefinition {
  return {
    formId: 'f1',
    formVersionId: 'v1',
    name: 'Jump',
    renderMode: 'Scroll',
    settings: { anonymousAllowed: true, captchaRequired: false },
    styleTokens: { cssVariables: {} },
    automations: [],
    endScreens: [],
    pages: [
      {
        id: 'p1',
        displayOrder: 1,
        questions: [
          {
            id: 'q-first',
            type: 'ShortText',
            prompt: 'First name',
            isRequired: false,
            displayOrder: 1,
            options: [],
            conditionalRule: {
              jump: [
                {
                  when: { all: [{ questionId: 'q-first', op: 'equals', value: 'Jordan' }] },
                  target: { kind: 'question', id: 'q-email' },
                },
              ],
            },
          },
          { id: 'q-last', type: 'ShortText', prompt: 'Last name', isRequired: true, displayOrder: 2, options: [] },
          { id: 'q-note', type: 'Statement', prompt: 'Nearly there', isRequired: false, displayOrder: 3, options: [] },
          { id: 'q-email', type: 'ShortText', prompt: 'Email', isRequired: true, displayOrder: 4, options: [] },
        ],
      },
    ],
  };
}

describe('FormRuntime — the scroll renderer follows the flow, not just show rules', () => {
  describe('happy', () => {
    it('takes a jumped-over question off the page', () => {
      const rt = runtimeFor(jumpDefinition());
      const page = rt.visiblePages()[0];
      expect(rt.visibleQuestions(page).map((q) => q.id)).toEqual(['q-first', 'q-last', 'q-note', 'q-email']);

      rt.setValue('q-first', 'Jordan');
      expect(rt.visibleQuestions(page).map((q) => q.id)).toEqual(['q-first', 'q-email']);
    });

    it('still renders display-only questions the flow reaches', () => {
      const rt = runtimeFor(jumpDefinition());
      const page = rt.visiblePages()[0];
      expect(rt.visibleQuestions(page).some((q) => q.type === 'Statement')).toBe(true);
    });
  });

  describe('edge', () => {
    it('what renders and what submits describe the same questions', () => {
      const rt = runtimeFor(jumpDefinition());
      rt.setValue('q-first', 'Jordan');
      const rendered = rt.visibleQuestions(rt.visiblePages()[0]).filter((q) => q.type !== 'Statement');
      expect(rendered.map((q) => q.id)).toEqual(rt.visibleAnswerableQuestions().map((q) => q.id));
    });
  });

  describe('worst', () => {
    it('a skipped REQUIRED question neither blocks the submit nor sits on the page asking', () => {
      // The two halves have to move together. Off the page but still required is an unsubmittable
      // form; on the page but no longer required is a question the respondent answers for nothing.
      const rt = runtimeFor(jumpDefinition());
      rt.setValue('q-first', 'Jordan');
      rt.setValue('q-email', 'a@b.com');
      expect(rt.visibleQuestions(rt.visiblePages()[0]).map((q) => q.id)).not.toContain('q-last');
      expect(rt.isFormValid()).toBe(true);
    });

    it('a full progress bar means nothing on the page is still being asked for', () => {
      const rt = runtimeFor(jumpDefinition());
      rt.setValue('q-first', 'Jordan');
      rt.setValue('q-email', 'a@b.com');
      expect(rt.progress()).toBe(1);
      const unanswered = rt
        .visibleQuestions(rt.visiblePages()[0])
        .filter((q) => q.isRequired && !rt.valueFor(q.id));
      expect(unanswered).toEqual([]);
    });
  });
});

/**
 * What a rule reading a question answered LATER than it runs actually does to a respondent.
 *
 * Issue #73's badge says such a rule "reads a blank". These are what makes that sentence
 * checkable rather than plausible — the builder can only report the hazard honestly if the
 * hazard is what is written here.
 *
 * The issue itself claims the guarded item is "hidden from every respondent, permanently, and
 * never recovers". It is not: visibility is a fixed point re-derived on every keystroke, so the
 * item comes back — in front of the respondent, mid-fill.
 */
describe('a rule whose source is answered after it runs', () => {
  it('shows the gated question the moment the later source is answered', () => {
    // "Permanently hidden" is disprovable in Preview in ten seconds, which is why the badge does
    // not say it. What the respondent gets is a question APPEARING above the one they are on.
    const rt = runtimeFor(
      formOf([
        { id: 'gated', conditionalRule: { show: { all: [{ questionId: 'source', op: 'equals', value: 'yes' }] } } },
        { id: 'source' },
        { id: 'tail' },
      ]),
    );
    expect(rt.renderedQuestions().map((q) => q.id)).toEqual(['source', 'tail']);

    rt.setValue('source', 'yes');
    expect(rt.renderedQuestions().map((q) => q.id)).toEqual(['gated', 'source', 'tail']);
  });

  it("takes an already-typed answer out of the submission when a jump's `when` reads later", () => {
    // The variant the issue does not mention, and the one that costs data rather than nerves.
    // `q1` jumps to `q3` on `q3`'s own answer — legal-looking, unauthorable, arrived at by
    // reordering. The respondent fills `q2`, answers `q3`, and `q2` leaves the payload.
    const rt = runtimeFor(
      formOf([
        {
          id: 'q1',
          conditionalRule: {
            jump: [{ when: { all: [{ questionId: 'q3', op: 'equals', value: 'yes' }] }, target: { kind: 'question', id: 'q3' } }],
          },
        },
        { id: 'q2' },
        { id: 'q3' },
        { id: 'tail' },
      ]),
    );
    rt.setValue('q1', 'a');
    rt.setValue('q2', 'typed by the respondent');
    expect(sentIds(rt)).toContain('q2');

    rt.setValue('q3', 'yes');
    expect(rt.renderedQuestions().map((q) => q.id)).toEqual(['q1', 'q3', 'tail']);
    expect(sentIds(rt)).not.toContain('q2');
  });

  it('reports rather than loops when two rules can never agree', () => {
    // Visibility is NOT monotone: `isNotAnswered` means removing an answer can REVEAL a
    // question, so the iteration has no guaranteed fixed point. It is capped, not solved — and the
    // cap is now an explicit signal the caller reads, not a console warning from inside the
    // derivation.
    const rt = runtimeFor(
      formOf([
        { id: 'a', conditionalRule: { show: { all: [{ questionId: 'b', op: 'isNotAnswered' }] } } },
        { id: 'b', conditionalRule: { show: { all: [{ questionId: 'a', op: 'isAnswered' }] } } },
      ]),
    );
    expect(rt.rulesSettle()).toBe(true);
    rt.setValue('a', '1');
    rt.setValue('b', '2');
    rt.renderedQuestions();
    expect(rt.rulesSettle()).toBe(false);
  });
});

/**
 * Issue #124's client half. The server refuses a final submit that would store nothing on a form
 * that asked something; the widget has to know the same thing, or the respondent learns it only
 * after a round trip — while every OTHER validation rule in this widget blocks or annotates
 * inline. The predicate has to match the server's exactly, including its exemption for a form
 * that asked nothing at all.
 */
describe('FormRuntime.wouldSubmitNothing (#124)', () => {
  function formOf(questions: PublishedFormQuestion[]): PublishedFormDefinition {
    return { ...makeDefinition(), pages: [{ id: 'p1', displayOrder: 1, questions }] };
  }
  const optional = (id: string): PublishedFormQuestion =>
    ({ id, type: 'ShortText', prompt: id, isRequired: false, displayOrder: 1, options: [] });

  it('is true when the form asked something and nothing has been filled in', () => {
    const rt = runtimeFor(formOf([optional('q-a')]));
    expect(rt.wouldSubmitNothing()).toBe(true);
  });

  it('is false once any question carries a real answer', () => {
    const rt = runtimeFor(formOf([optional('q-a')]));
    rt.setValue('q-a', 'Ada');
    expect(rt.wouldSubmitNothing()).toBe(false);
  });

  it('is true for a whitespace-only answer, which the payload builder drops', () => {
    const rt = runtimeFor(formOf([optional('q-a')]));
    rt.setValue('q-a', '   ');
    expect(rt.wouldSubmitNothing()).toBe(true);
  });

  it('is FALSE on an acknowledgement form, which asked nothing and is completable', () => {
    const rt = runtimeFor(formOf([
      { id: 'q-note', type: 'Statement', prompt: 'I have read it.', isRequired: false, displayOrder: 1, options: [] },
    ]));
    expect(rt.wouldSubmitNothing()).toBe(false);
  });

  it('is FALSE when every answerable question is hidden on this path', () => {
    const rt = runtimeFor(formOf([
      {
        id: 'q-branch', type: 'ShortText', prompt: 'Branch', isRequired: false, displayOrder: 1, options: [],
        conditionalRule: { show: { all: [{ questionId: 'q-absent', op: 'equals', value: 'yes' }] } },
      },
    ]));
    expect(rt.wouldSubmitNothing()).toBe(false);
  });
});

/**
 * #303 review: the per-field verdict judged the RAW value while `isFormValid` judged the payload,
 * and the payload coerced a blank numeric answer with `Number(' ') === 0` — so a required Number
 * holding `' '` was "required" under the field and valid (and sent as 0) for the form. Both now
 * judge the value that would be sent, and a blank numeric answer is not turned into 0.
 */
describe('FormRuntime — the field and the form judge the same value', () => {
  const numberForm = (isRequired: boolean): PublishedFormDefinition =>
    formOf([{ id: 'q-num', type: 'Number', isRequired }]);

  it('reads a blank Number as unanswered under the field AND for the form', () => {
    const rt = runtimeFor(numberForm(true));
    rt.setValue('q-num', ' ');
    const question = rt.visibleAnswerableQuestions()[0];

    expect(rt.errorFor(question)).toBe('This question is required.');
    expect(rt.areValid([question])).toBe(false);
    expect(rt.isFormValid()).toBe(false);
  });

  it('never sends a blank Number as the number 0', () => {
    const rt = runtimeFor(numberForm(false));
    rt.setValue('q-num', ' ');
    expect(rt.buildAnswerInputs().some((input) => input.numericValue === 0)).toBe(false);
    expect(rt.errorFor(rt.visibleAnswerableQuestions()[0])).toBeNull();
    expect(rt.isFormValid()).toBe(true);
  });

  it('still says "Enter a number." for text that is not one, on both sides', () => {
    const rt = runtimeFor(numberForm(false));
    rt.setValue('q-num', 'abc');
    expect(rt.errorFor(rt.visibleAnswerableQuestions()[0])).toBe('Enter a number.');
    expect(rt.isFormValid()).toBe(false);
  });
});

/**
 * #303 Task 8 fix round 3 (re-review N2): one rule, both sides. The server refuses a number the
 * `decimal(18,4)` column cannot hold — more than 4 decimal places, or out of range — and the widget's
 * per-field verdict (`validateAnswer`, behind `errorMessage` and `areValid`) used to call that same
 * number valid. So no message appeared, Submit posted, the server's banner named no field, and every
 * autosave was refused WHOLE — silently, so nothing typed after it was saved.
 *
 * Decision for the autosave: EXCLUDE the unstorable field from the draft payload (`buildDraftInputs`)
 * and show the error under it. Everything else the respondent typed keeps saving; the one field it
 * cannot store is named on screen, and a final submit stays blocked by `areValid` until it is fixed.
 * Surfacing alone would leave the rest of the draft unsaved for as long as the field is wrong.
 */
describe('FormRuntime — a number the server cannot store (fix round 3)', () => {
  function numberForm(): PublishedFormDefinition {
    return {
      formId: 'f',
      formVersionId: 'v',
      name: 'Numbers',
      renderMode: 'Scroll',
      settings: { anonymousAllowed: true, captchaRequired: false },
      styleTokens: { cssVariables: {} },
      automations: [],
      endScreens: [],
      pages: [
        {
          id: 'p',
          displayOrder: 1,
          questions: [
            { id: 'q-pi', type: 'Number', prompt: 'Pi', isRequired: false, displayOrder: 1, options: [] },
            { id: 'q-name', type: 'ShortText', prompt: 'Name', isRequired: false, displayOrder: 2, options: [] },
          ],
        },
      ],
    };
  }

  it('shows the field error the server would give, and the field is not valid', () => {
    const rt = runtimeFor(numberForm());
    rt.setValue('q-pi', 3.14159);
    const question = rt.visiblePages()[0].questions[0];
    expect(rt.errorFor(question)).toBe('Use at most 4 decimal places.');
    expect(rt.areValid([question])).toBe(false);

    rt.setValue('q-pi', 1e15);
    expect(rt.errorFor(question)).toBe('Enter a number between -99999999999999.9999 and 99999999999999.9999.');
  });

  it('autosaves everything else, leaving out only the field it cannot store — so the draft is never refused whole', () => {
    const rt = runtimeFor(numberForm());
    rt.setValue('q-pi', 3.14159);
    rt.setValue('q-name', 'Ada');

    const draft = rt.buildDraftInputs();

    expect(draft.held).toBe(false);
    const answers = draft.held ? [] : draft.answers;
    expect(answers.map((a) => a.questionId)).toEqual(['q-name']);
    expect(validateAnswers(numberForm(), answers, 'draft').errors).toEqual([]);
    // The FINAL payload still carries it — the submit is blocked by `areValid`, not by dropping it.
    expect(rt.buildAnswerInputs().map((a) => a.questionId)).toEqual(['q-pi', 'q-name']);
  });

  it('keeps a storable number in the draft', () => {
    const rt = runtimeFor(numberForm());
    rt.setValue('q-pi', 3.1416);
    expect(rt.buildDraftInputs()).toEqual({ held: false, answers: [{ questionId: 'q-pi', numericValue: 3.1416 }] });
  });
});

/**
 * #303 Task 8 fix round 4 (re-review R3-1/R3-2, controller ruling). Leaving an unstorable field out
 * of an autosave must never change what the server judges for anything else. To a rule, a field that
 * is left out is a field nobody answered: a show rule on it hides the question that depends on it
 * (the server drops that answer and DELETES its saved draft row), and an `isNotAnswered` knockout on
 * it fires on an answer the respondent did give. So when a rule may read the field, the autosave is
 * HELD — nothing is sent, the answers stay in the browser, the field shows its error — and a field no
 * rule reads is still left out alone, so the rest of the draft keeps saving.
 */
describe('FormRuntime — an autosave never leaves out a field a rule reads (fix round 4)', () => {
  function ruledForm(rules: { bShownWhen?: PublishedFormQuestion['conditionalRule']; pageRule?: PublishedFormDefinition['pages'][number]['conditionalRule'] }): PublishedFormDefinition {
    return {
      formId: 'f',
      formVersionId: 'v',
      name: 'Rules',
      renderMode: 'Scroll',
      settings: { anonymousAllowed: true, captchaRequired: false },
      styleTokens: { cssVariables: {} },
      automations: [],
      endScreens: [{ id: 'ko', screenType: 'Ending', title: 'Not eligible', displayOrder: 1, isDisqualification: true }],
      pages: [
        {
          id: 'p',
          displayOrder: 1,
          conditionalRule: rules.pageRule,
          questions: [
            { id: 'a', type: 'Number', prompt: 'A', isRequired: false, displayOrder: 1, options: [] },
            { id: 'b', type: 'ShortText', prompt: 'B', isRequired: false, displayOrder: 2, options: [], conditionalRule: rules.bShownWhen },
            { id: 'c', type: 'Number', prompt: 'C', isRequired: false, displayOrder: 3, options: [] },
          ],
        },
      ],
    };
  }

  it('R3-1: A=3.14159 with B shown when A > 0 — holds the autosave, so B is never dropped and its saved row never deleted', () => {
    const definition = ruledForm({ bShownWhen: { show: { all: [{ questionId: 'a', op: 'greaterThan', value: 0 }] } } });
    const rt = runtimeFor(definition);
    rt.setValue('a', 3.14159);
    rt.setValue('b', 'valid answer');

    // The respondent sees B, and the error under A.
    expect(rt.visibleAnswerableQuestions().map((q) => q.id)).toEqual(['a', 'b', 'c']);
    expect(rt.errorFor(rt.visibleAnswerableQuestions()[0])).toBe('Use at most 4 decimal places.');

    expect(rt.buildDraftInputs()).toEqual({ held: true, unstorable: ['a'] });

    // Why: the payload trimmed of A is one in which the server would hide B and drop its answer.
    const trimmed = rt.buildAnswerInputs().filter((answer) => answer.questionId !== 'a');
    const verdict = validateAnswers(definition, trimmed, 'draft');
    expect(verdict.errors).toEqual([]);
    expect(verdict.answers.map((answer) => answer.input.questionId)).toEqual([]);
  });

  it('R3-2: A=42.00001 with an isNotAnswered knockout on A — holds the autosave, so no partial comes back ended', () => {
    const definition = ruledForm({
      pageRule: { jump: [{ when: { all: [{ questionId: 'a', op: 'isNotAnswered' }] }, target: { kind: 'ending', id: 'ko' } }] },
    });
    const rt = runtimeFor(definition);
    rt.setValue('a', 42.00001);

    expect(rt.buildDraftInputs()).toEqual({ held: true, unstorable: ['a'] });

    // Why: on the payload trimmed of A the server's outcome is the knockout; on the real one it is not.
    const answersOf = (inputs: { questionId: string; numericValue?: number | null }[]): Map<string, number | undefined> =>
      new Map(inputs.map((input) => [input.questionId, input.numericValue ?? undefined]));
    expect(resolveResponseOutcome(definition, answersOf([])).outcome.disqualified).toBe(true);
    expect(resolveResponseOutcome(definition, answersOf(rt.buildAnswerInputs())).outcome.disqualified).toBe(false);
  });

  it('a bad field no rule reads is still left out alone, and the rest of the draft saves', () => {
    const definition = ruledForm({ bShownWhen: { show: { all: [{ questionId: 'a', op: 'greaterThan', value: 0 }] } } });
    const rt = runtimeFor(definition);
    rt.setValue('a', 7);
    rt.setValue('b', 'valid answer');
    rt.setValue('c', 1.23456);

    const draft = rt.buildDraftInputs();
    expect(draft).toEqual({
      held: false,
      answers: [
        { questionId: 'a', numericValue: 7 },
        { questionId: 'b', textValue: 'valid answer' },
      ],
    });
    const verdict = validateAnswers(definition, draft.held ? [] : draft.answers, 'draft');
    expect(verdict.errors).toEqual([]);
    expect(verdict.answers.map((answer) => answer.input.questionId)).toEqual(['a', 'b']);
  });

  it('holds on the respondent projection the widget is served, which has had the rules that could read the field removed', () => {
    const full = ruledForm({
      pageRule: { jump: [{ when: { all: [{ questionId: 'c', op: 'isNotAnswered' }] }, target: { kind: 'ending', id: 'ko' } }] },
    });
    // What the widget's API load does with the server's payload: JSON text, parsed by the schema.
    const served = respondentFormDefinitionSchema.parse(JSON.parse(JSON.stringify(toRespondentDefinition(full))));
    const rt = new FormRuntime(projectionForm(served));
    rt.setValue('b', 'valid answer');
    rt.setValue('c', 1.23456);

    expect(rt.buildDraftInputs()).toEqual({ held: true, unstorable: ['c'] });
  });

  it('holds because the load DECLARED a projection, not because a key is missing (N4-5)', () => {
    // The trap: `rulesMayRead` once inferred "projection" from an absent `endScreens`. A projection
    // padded with `endScreens: []` — the default a type promising the key invites — must still hold,
    // because the runtime asks with the holder's kind, never with the shape of what it renders.
    // A form with NO rules on `c`, so the only thing that can make this hold is the kind.
    const unruled = ruledForm({});
    const padded = { ...toRespondentDefinition(unruled), endScreens: [] };
    const live = new FormRuntime(projectionForm(padded));
    live.setValue('b', 'valid answer');
    live.setValue('c', 1.23456);
    expect(live.buildDraftInputs()).toEqual({ held: true, unstorable: ['c'] });

    // The author's FULL draft of the same form can vouch that nothing reads `c`, so the rest saves.
    const preview = runtimeFor(unruled);
    preview.setValue('b', 'valid answer');
    preview.setValue('c', 1.23456);
    expect(preview.buildDraftInputs()).toEqual({ held: false, answers: [{ questionId: 'b', textValue: 'valid answer' }] });
  });

  it('sends a draft with nothing to leave out exactly as before', () => {
    const rt = runtimeFor(ruledForm({ bShownWhen: { show: { all: [{ questionId: 'a', op: 'greaterThan', value: 0 }] } } }));
    rt.setValue('a', 3.1416);
    rt.setValue('b', 'valid answer');
    expect(rt.buildDraftInputs()).toEqual({ held: false, answers: rt.buildAnswerInputs() });
  });
});
