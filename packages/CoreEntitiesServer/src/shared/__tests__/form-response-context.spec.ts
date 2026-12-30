import { describe, it, expect, beforeEach, vi } from 'vitest';
import type { UserInfo } from '@memberjunction/core';

/** Rows the mocked RunView hands back, shaped like the generated answer/question entities. */
interface MockState {
  answers: Record<string, unknown>[];
  questions: Record<string, unknown>[];
  answersReadSucceeds: boolean;
  questionsReadSucceeds: boolean;
  responseLoads: boolean;
  /** When set, the response `Load` THROWS with this message — what BaseEntity does without Read permission. */
  responseLoadThrows: string | undefined;
  /**
   * The `ExtraFilter` each read actually sent. `RunView` takes SQL TEXT and offers no parameter
   * binding, so the filter string is this module's real contract with the database — asserting on
   * the rows it returns cannot tell a quoted literal from an interpolated one.
   */
  filters: { answers?: string; questions?: string; form?: string };
  /** The form rows the Forms view returns; empty means the form row does not exist. */
  forms: Record<string, unknown>[];
  formsReadSucceeds: boolean;
}

const state: MockState = {
  answers: [],
  questions: [],
  answersReadSucceeds: true,
  questionsReadSucceeds: true,
  responseLoads: true,
  responseLoadThrows: undefined,
  filters: {},
  forms: [],
  formsReadSucceeds: true,
};

// The global Metadata/RunView (what `new Metadata()` / `new RunView()` with no args resolve to)
// THROW on any use. `loadFormResponseContext` must never fall back to them — every read has to
// go through the `provider` argument the test passes explicitly, exactly as a caller-supplied
// RunActionParams.Provider does in production (bizapps-forms#260).
vi.mock('@memberjunction/core', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@memberjunction/core')>();
  class Metadata {
    async GetEntityObject(): Promise<never> {
      throw new Error('global provider used');
    }
  }
  class RunView {
    constructor(
      private readonly provider?: {
        RunView(p: unknown, u?: unknown): Promise<unknown>;
        RunViews?(ps: unknown[], u?: unknown): Promise<unknown[]>;
      } | null,
    ) {}
    async RunView(params: unknown, user?: unknown): Promise<unknown> {
      if (!this.provider) throw new Error('global provider used');
      return this.provider.RunView(params, user);
    }
    async RunViews(params: unknown[], user?: unknown): Promise<unknown[]> {
      if (!this.provider) throw new Error('global provider used');
      if (this.provider.RunViews) {
        return this.provider.RunViews(params, user);
      }
      return Promise.all(params.map((p) => this.provider!.RunView(p, user)));
    }
  }
  return { ...actual, Metadata, RunView };
});

// Import AFTER the mock is declared so the loader binds to the mocked core.
const { loadFormResponseContext } = await import('../form-response-context.js');
type FormResponseContext = import('../form-response-context.js').FormResponseContext;
type ActionDataProvider = import('../action-provider.js').ActionDataProvider;

const fakeUser = { Name: 'tester' } as unknown as UserInfo;

/** A fully-populated answer row, one typed column at a time. */
function answerRow(overrides: Record<string, unknown>): Record<string, unknown> {
  return {
    ID: 'a1',
    ResponseID: 'resp-1',
    QuestionID: 'q1',
    TextValue: null,
    NumericValue: null,
    DateValue: null,
    BooleanValue: null,
    JSONValue: null,
    FileID: null,
    Score: null,
    ...overrides,
  };
}

/**
 * The fake provider passed explicitly to every call below — everything the real
 * `MJ_BizApps_Forms:` reads used to route through `new Metadata()` / `new RunView()` for, now
 * routed through here instead, reading the same `state`.
 */
function fakeProvider(): ActionDataProvider {
  return {
    async GetEntityObject<T>(entityName: string): Promise<T> {
      if (entityName === 'MJ_BizApps_Forms: Form Responses') {
        return {
          ID: 'resp-1',
          FormID: 'form-1',
          Origin: 'Human',
          Load: async () => {
            if (state.responseLoadThrows) throw new Error(state.responseLoadThrows);
            return state.responseLoads;
          },
        } as unknown as T;
      }
      if (entityName === 'MJ_BizApps_Forms: Forms') {
        // What `Form.Load()` does on a real host since #303: it also fills the form's `immediate`
        // Pages and Screens collections, so a principal with Read on Forms but not on Form Pages
        // (the Forms Automation Runner) is refused. Found on the :4141 harness, where every
        // Action automation failed this way. The loader must not take this path.
        return {
          ID: 'form-1',
          Load: async () => {
            throw new Error('User forms-automation@localhost.invalid does not have read permissions on MJ_BizApps_Forms: Form Pages');
          },
        } as unknown as T;
      }
      throw new Error(`Unexpected GetEntityObject('${entityName}')`);
    },
    async RunView<T>(opts: { EntityName: string; ExtraFilter?: string }): Promise<{ Success: boolean; ErrorMessage?: string; Results: T[] }> {
      if (opts.EntityName === 'MJ_BizApps_Forms: Form Response Answers') {
        state.filters.answers = opts.ExtraFilter;
        return state.answersReadSucceeds
          ? { Success: true, Results: state.answers as T[] }
          : { Success: false, ErrorMessage: 'connection reset', Results: [] };
      }
      if (opts.EntityName === 'MJ_BizApps_Forms: Forms') {
        state.filters.form = opts.ExtraFilter;
        return state.formsReadSucceeds
          ? { Success: true, Results: state.forms as T[] }
          : { Success: false, ErrorMessage: 'timeout expired', Results: [] };
      }
      if (opts.EntityName === 'MJ_BizApps_Forms: Form Questions') {
        state.filters.questions = opts.ExtraFilter;
        return state.questionsReadSucceeds
          ? { Success: true, Results: state.questions as T[] }
          : { Success: false, ErrorMessage: 'deadlock victim', Results: [] };
      }
      throw new Error(`Unexpected RunView('${opts.EntityName}')`);
    },
  } as unknown as ActionDataProvider;
}

/** Load and insist on the `loaded` outcome — the shape every projection test below reads. */
async function loadedContext(): Promise<FormResponseContext> {
  const result = await loadFormResponseContext('resp-1', fakeUser, fakeProvider());
  if (result.status !== 'loaded') {
    throw new Error(`expected a loaded context, got ${JSON.stringify(result)}`);
  }
  return result.context;
}

beforeEach(() => {
  state.answers = [];
  state.questions = [];
  state.answersReadSucceeds = true;
  state.questionsReadSucceeds = true;
  state.responseLoads = true;
  state.responseLoadThrows = undefined;
  state.filters = {};
  state.forms = [{ ID: 'form-1', Name: 'Contact us' }];
  state.formsReadSucceeds = true;
});

describe('loadFormResponseContext', () => {
  it("reports 'absent' when the response genuinely does not exist, so hooks can skip", async () => {
    state.responseLoads = false;
    expect(await loadFormResponseContext('resp-1', fakeUser, fakeProvider())).toEqual({ status: 'absent' });
  });

  it("reports 'failed' — not 'absent' — when the response cannot be READ (#239)", async () => {
    // BaseEntity.Load throws on a missing Read grant; that used to escape as an exception, and the
    // caller's only other answer was "not found", which would tell a hook to skip quietly.
    state.responseLoadThrows = 'User does not have read permissions on MJ_BizApps_Forms: Form Responses';

    const result = await loadFormResponseContext('resp-1', fakeUser, fakeProvider());

    expect(result.status).toBe('failed');
    expect(result.status === 'failed' && result.error).toContain('resp-1');
    expect(result.status === 'failed' && result.error).toContain(state.responseLoadThrows);
  });

  it('runs every read on the supplied provider, never on the global Metadata/RunView (#260)', async () => {
    // The mocked global Metadata/RunView both throw 'global provider used'. If the loader ever
    // fell back to `new Metadata()` / `new RunView()` (no args), this test fails with that message
    // instead of asserting on the (correct) loaded context.
    state.answers = [answerRow({ QuestionID: 'q1' })];
    state.questions = [{ ID: 'q1', QuestionType: 'ShortText', Prompt: 'Name' }];

    const result = await loadFormResponseContext('resp-1', fakeUser, fakeProvider());

    expect(result.status).toBe('loaded');
  });

  describe('the owning form', () => {
    it("reads the form row without its collections, so the runner's Read on Forms is enough (#303)", async () => {
      // `Form.Load()` would cascade into the immediate Pages/Screens collections, which the
      // automation principal cannot read; a view materialises the row alone.
      const context = await loadedContext();

      expect(context.form).toEqual({ ID: 'form-1', Name: 'Contact us' });
      expect(state.filters.form).toBe("ID='form-1'");
    });

    it('fails, naming the form and the reason, when the form cannot be read', async () => {
      state.formsReadSucceeds = false;

      const result = await loadFormResponseContext('resp-1', fakeUser, fakeProvider());

      expect(result.status).toBe('failed');
      expect(result.status === 'failed' && result.error).toContain('form-1');
      expect(result.status === 'failed' && result.error).toContain('timeout expired');
    });

    it("fails — not 'absent' — when the response's form row does not exist", async () => {
      state.forms = [];

      const result = await loadFormResponseContext('resp-1', fakeUser, fakeProvider());

      expect(result.status).toBe('failed');
      expect(result.status === 'failed' && result.error).toContain('no such record');
    });
  });

  describe('typed-column projection (the columns hooks used to be blind to)', () => {
    it('projects a Date answer', async () => {
      const when = new Date('2026-08-07T09:30:00Z');
      state.answers = [answerRow({ QuestionID: 'q-date', DateValue: when })];
      state.questions = [{ ID: 'q-date', QuestionType: 'Date', Prompt: 'Start date' }];

      const ctx = await loadedContext();

      expect(ctx?.answers[0].dateValue).toEqual(when);
      expect(ctx?.answers[0].questionType).toBe('Date');
    });

    it('reads a Time answer back as the clock, so an action never renders "1970"', async () => {
      // A Time is STORED as the clock on the epoch date (#116), so the raw `dateValue` an action
      // receives is `1970-01-01T14:30:00.000Z`. Any date formatter turns that into "Jan 1, 1970"
      // in a confirmation email. `dateText` is the respondent's own reading, alongside the raw
      // instant rather than replacing it — an action doing date arithmetic still wants the Date.
      state.answers = [answerRow({ QuestionID: 'q-time', DateValue: new Date('1970-01-01T14:30:00.000Z') })];
      state.questions = [{ ID: 'q-time', QuestionType: 'Time', Prompt: 'What time suits you' }];

      const ctx = await loadedContext();

      expect(ctx?.answers[0].dateText).toBe('14:30');
      expect(ctx?.answers[0].dateValue).toEqual(new Date('1970-01-01T14:30:00.000Z'));
    });

    it('reads a Date answer back as the calendar day', async () => {
      state.answers = [answerRow({ QuestionID: 'q-date', DateValue: new Date('2026-08-07T00:00:00Z') })];
      state.questions = [{ ID: 'q-date', QuestionType: 'Date', Prompt: 'Start date' }];

      const ctx = await loadedContext();

      expect(ctx?.answers[0].dateText).toBe('2026-08-07');
    });

    it('leaves dateText null when the answer populates another column', async () => {
      state.answers = [answerRow({ QuestionID: 'q-text', TextValue: 'hello' })];
      state.questions = [{ ID: 'q-text', QuestionType: 'ShortText', Prompt: 'Name' }];

      const ctx = await loadedContext();

      expect(ctx?.answers[0].dateText).toBeNull();
    });

    it('projects a File answer', async () => {
      state.answers = [answerRow({ QuestionID: 'q-file', FileID: 'file-guid-1' })];
      state.questions = [{ ID: 'q-file', QuestionType: 'FileUpload', Prompt: 'Resume' }];

      const ctx = await loadedContext();

      expect(ctx?.answers[0].fileId).toBe('file-guid-1');
    });

    it('projects a Score', async () => {
      state.answers = [answerRow({ QuestionID: 'q-text', TextValue: 'an essay', Score: 4.5 })];
      state.questions = [{ ID: 'q-text', QuestionType: 'LongText', Prompt: 'Tell us more' }];

      const ctx = await loadedContext();

      expect(ctx?.answers[0].score).toBe(4.5);
    });
  });

  describe('canonical answers', () => {
    it('collapses each answer and folds the question GUID for lookup', async () => {
      state.answers = [
        answerRow({ ID: 'a1', QuestionID: '3E4F1A2B-0000-4000-8000-000000000001', TextValue: 'a@b.com' }),
        answerRow({ ID: 'a2', QuestionID: 'q-file', FileID: 'file-guid-1' }),
        answerRow({ ID: 'a3', QuestionID: 'q-date', DateValue: new Date('2026-08-07T09:30:00Z') }),
      ];
      state.questions = [];

      const ctx = await loadedContext();

      // stored uppercase, looked up lowercase — the defect class this folding exists to kill
      expect(ctx?.canonicalAnswers.Get('3e4f1a2b-0000-4000-8000-000000000001')).toBe('a@b.com');
      expect(ctx?.canonicalAnswers.Get('q-file')).toEqual({ fileId: 'file-guid-1' });
      expect(ctx?.canonicalAnswers.Get('q-date')).toBe('2026-08-07T09:30:00.000Z');
      expect(ctx?.canonicalAnswers.Size).toBe(3);
    });

    it('omits an answer row that holds no value', async () => {
      state.answers = [answerRow({ QuestionID: 'q-skipped' })];
      state.questions = [];

      const ctx = await loadedContext();

      expect(ctx?.answers).toHaveLength(1);
      expect(ctx?.canonicalAnswers.Has('q-skipped')).toBe(false);
    });
  });

  describe('ids reach the filters as quoted literals, not as interpolation', () => {
    // Both ids are DB-sourced validated GUIDs on today's only caller, so neither of these is
    // reachable in production — which is exactly why the escaping had nothing holding it in place.
    // This is a SHARED loader on the on-submit automation path, and the next caller to pass it a
    // less-constrained id inherits whatever this file does. Asserting the filter text is the only
    // assertion that can tell the two apart: the rows come back identical either way.

    it('escapes a quote in the response id rather than letting it close the literal', async () => {
      await loadFormResponseContext("resp-1' OR '1'='1", fakeUser, fakeProvider());

      expect(state.filters.answers).toBe("ResponseID='resp-1'' OR ''1''=''1'");
    });

    it('escapes a quote in every question id of the IN list', async () => {
      state.answers = [answerRow({ QuestionID: "q1' OR '1'='1" })];

      await loadFormResponseContext('resp-1', fakeUser, fakeProvider());

      expect(state.filters.questions).toBe("ID IN ('q1'' OR ''1''=''1')");
    });

    it('quotes each id separately when several questions are read', async () => {
      state.answers = [answerRow({ ID: 'a1', QuestionID: 'q1' }), answerRow({ ID: 'a2', QuestionID: "q2'" })];

      await loadFormResponseContext('resp-1', fakeUser, fakeProvider());

      expect(state.filters.questions).toBe("ID IN ('q1','q2''')");
    });
  });

  describe('read failures fail the load, never degrade silently (#239)', () => {
    // These used to degrade to an empty answer list / typeless answers and log. That was the best
    // the old `context | null` contract could express, and its own comments named the harm: a
    // binding would create a record with every mapped field blank, and Analyze would score every
    // answer as ShortText. With an outcome callers switch on, the honest answer is a failure.
    it('fails when the answers cannot be read, instead of presenting an unanswered response', async () => {
      state.answersReadSucceeds = false;

      const result = await loadFormResponseContext('resp-1', fakeUser, fakeProvider());

      expect(result.status).toBe('failed');
      expect(result.status === 'failed' && result.error).toContain('MJ_BizApps_Forms: Form Response Answers');
      expect(result.status === 'failed' && result.error).toContain('resp-1');
      expect(result.status === 'failed' && result.error).toContain('connection reset');
    });

    it('fails when the questions cannot be read, instead of relabelling every answer ShortText', async () => {
      state.answers = [answerRow({ QuestionID: 'q-email', TextValue: 'a@b.com' })];
      state.questionsReadSucceeds = false;

      const result = await loadFormResponseContext('resp-1', fakeUser, fakeProvider());

      expect(result.status).toBe('failed');
      expect(result.status === 'failed' && result.error).toContain('MJ_BizApps_Forms: Form Questions');
      expect(result.status === 'failed' && result.error).toContain('deadlock victim');
    });
  });
});
