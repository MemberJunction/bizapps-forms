/**
 * Unit tests for the **Forms: Analyze Written Responses** on-submit action.
 *
 * The action's collaborators are MJ's `Metadata`/`RunView` (mocked here) and the
 * {@link ResponseAnalyzerModel} AI seam (injected as a stub via
 * `setResponseAnalyzerModel`). This exercises the deterministic
 * select → single-call → map-back-by-index → persist path offline (no network, no
 * API key, no AIEngine config). We assert:
 *   1. only ShortText/LongText answers with content are analyzed (one prompt call)
 *   2. Score + ScoreRationale are mapped back BY INDEX onto the right answer
 *   3. no free-text answers → SKIPPED, no prompt call
 *   4. a per-answer Save failure is best-effort (logged, counted out, still succeeds)
 *   5. FormResponseID is required
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import type { UserInfo } from '@memberjunction/core';
import { ActionParam, RunActionParams } from '@memberjunction/actions-base';
import type { ActionDataProvider } from '@mj-biz-apps/forms-core-entities-server';
import type {
  AnalyzedAnswer,
  AnalyzerInputAnswer,
  ResponseAnalyzerModel,
} from './response-analyzer-model';

// ---------------------------------------------------------------------------
// Fakes for the entity / RunView layer.
// ---------------------------------------------------------------------------

/** A FormResponseAnswer stand-in with controllable Save() + score capture. */
class FakeAnswerEntity {
  ID = '';
  Score: number | null = null;
  ScoreRationale: string | null = null;
  LatestResult: { CompleteMessage: string } | null = null;
  private _saveResult: boolean;

  constructor(saveResult = true, saveError?: string) {
    this._saveResult = saveResult;
    if (saveError) {
      this.LatestResult = { CompleteMessage: saveError };
    }
  }

  async Load(id: string): Promise<boolean> {
    this.ID = id;
    return true;
  }

  async Save(): Promise<boolean> {
    return this._saveResult;
  }
}

/** A simple field-bag for the FormResponse + Form loads. */
class FakeEntity {
  ID = '';
  FormID = 'form-1';
  Origin = 'Human';
  Name = 'Feedback Form';
  async Load(id: string): Promise<boolean> {
    this.ID = id;
    return true;
  }
}

interface AnswerRow {
  ID: string;
  QuestionID: string;
  TextValue: string | null;
  NumericValue: number | null;
  BooleanValue: boolean | null;
  JSONValue: string | null;
}
interface QuestionRow {
  ID: string;
  QuestionType: string;
  Prompt: string;
}

const state: {
  answerRows: AnswerRow[];
  questionRows: QuestionRow[];
  savedAnswers: Map<string, FakeAnswerEntity>;
  answerSaveResult: (id: string) => boolean;
} = {
  answerRows: [],
  questionRows: [],
  savedAnswers: new Map(),
  answerSaveResult: () => true,
};

// The global Metadata/RunView both throw — production reads exclusively through
// `params.Provider` (`fakeProvider()` below) now, so a fall-back to `new Metadata()` /
// `new RunView()` (no args) fails loudly instead of silently drifting onto the wrong provider
// (bizapps-forms#260). `RunView` constructed WITH a provider (the correct shape) delegates to it.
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
      return this.provider.RunViews ? this.provider.RunViews(params, user) : Promise.all(params.map((p) => this.provider!.RunView(p, user)));
    }
  }
  return { ...actual, Metadata, RunView };
});

/** The provider `RunActionParams.Provider` supplies — everything below reads/writes through it. */
function fakeProvider(): ActionDataProvider {
  const runView = async <T>(opts: { EntityName: string }): Promise<{ Success: boolean; Results: T[] }> => {
    let results: unknown[] = [];
    // The response context reads its form through a view since #303 (`Form.Load()` would also
    // fill the form's immediate Pages/Screens collections, which the automation principal cannot read).
    if (opts.EntityName === 'MJ_BizApps_Forms: Forms') results = [new FakeEntity()];
    else if (opts.EntityName === 'MJ_BizApps_Forms: Form Response Answers') results = state.answerRows;
    else if (opts.EntityName === 'MJ_BizApps_Forms: Form Questions') results = state.questionRows;
    return { Success: true, Results: results as T[] };
  };
  return {
    async GetEntityObject<T>(entityName: string): Promise<T> {
      if (entityName === 'MJ_BizApps_Forms: Form Responses' || entityName === 'MJ_BizApps_Forms: Forms') {
        return new FakeEntity() as unknown as T;
      }
      if (entityName === 'MJ_BizApps_Forms: Form Response Answers') {
        // Each GetEntityObject returns a fresh answer entity; capture it by the id it loads.
        const entity = new CapturingAnswerEntity();
        return entity as unknown as T;
      }
      throw new Error(`Unexpected GetEntityObject('${entityName}')`);
    },
    RunView: runView,
    RunViews: async <T>(params: { EntityName: string }[]): Promise<{ Success: boolean; Results: T[] }[]> =>
      Promise.all(params.map((p) => runView<T>(p))),
  } as unknown as ActionDataProvider;
}

/** An answer entity that records its saved state into shared `state.savedAnswers`. */
class CapturingAnswerEntity extends FakeAnswerEntity {
  async Load(id: string): Promise<boolean> {
    this.ID = id;
    // Apply the per-test configured save result for this id.
    (this as unknown as { _apply: () => void })._apply?.();
    return true;
  }
  async Save(): Promise<boolean> {
    const ok = state.answerSaveResult(this.ID);
    state.savedAnswers.set(this.ID, this);
    if (!ok) {
      this.LatestResult = { CompleteMessage: 'save refused' };
    }
    return ok;
  }
}

// Import the action AFTER the mock is declared so it binds to the mocked core.
const { AnalyzeWrittenResponsesAction, setResponseAnalyzerModel } = await import('./analyze-written-responses.action');

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const fakeUser = { Name: 'tester' } as unknown as UserInfo;

function makeParams(): RunActionParams {
  return Object.assign(new RunActionParams(), {
    ContextUser: fakeUser,
    Filters: [],
    Provider: fakeProvider(),
    Params: [Object.assign(new ActionParam(), { Name: 'FormResponseID', Value: 'resp-1', Type: 'Input' })],
  });
}

function outValue(params: RunActionParams, name: string): unknown {
  return params.Params.find((p) => p.Name === name)?.Value;
}

/** A stub analyzer model that returns a fixed analysis array and records its input. */
function stubModel(analysis: AnalyzedAnswer[]): ResponseAnalyzerModel & { analyze: ReturnType<typeof vi.fn> } {
  return { analyze: vi.fn(async () => analysis) };
}

beforeEach(() => {
  state.answerRows = [];
  state.questionRows = [];
  state.savedAnswers = new Map();
  state.answerSaveResult = () => true;
});

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe('Forms: Analyze Written Responses', () => {
  it('runs all data access on RunActionParams.Provider, never the global Metadata/RunView (#260)', async () => {
    // The mocked global Metadata/RunView both throw 'global provider used'. Reaching SUCCESS here
    // proves the response/answers/questions load AND the per-answer score save ran on
    // `params.Provider` — a fall-back to the global would have thrown instead. The analyzer model
    // seam also receives the provider, forwarded as its 4th argument.
    state.answerRows = [
      { ID: 'a1', QuestionID: 'q1', TextValue: 'first', NumericValue: null, BooleanValue: null, JSONValue: null },
    ];
    state.questionRows = [{ ID: 'q1', QuestionType: 'ShortText', Prompt: 'Q1' }];
    const model = stubModel([{ score: 70, rationale: 'ok' }]);
    setResponseAnalyzerModel(model);
    const params = makeParams();

    const result = await new AnalyzeWrittenResponsesAction().Run(params);

    expect(result.Success).toBe(true);
    expect(model.analyze).toHaveBeenCalledWith(
      expect.anything(),
      expect.anything(),
      expect.anything(),
      params.Provider,
    );
    expect(state.savedAnswers.get('a1')?.Score).toBe(70);
  });

  it('analyzes only free-text answers in ONE call and maps scores back by index', async () => {
    state.answerRows = [
      { ID: 'a-short', QuestionID: 'q1', TextValue: 'Great venue', NumericValue: null, BooleanValue: null, JSONValue: null },
      { ID: 'a-num', QuestionID: 'q2', TextValue: null, NumericValue: 5, BooleanValue: null, JSONValue: null },
      { ID: 'a-long', QuestionID: 'q3', TextValue: 'Could be shorter', NumericValue: null, BooleanValue: null, JSONValue: null },
    ];
    state.questionRows = [
      { ID: 'q1', QuestionType: 'ShortText', Prompt: 'What worked?' },
      { ID: 'q2', QuestionType: 'Rating', Prompt: 'Rate us' },
      { ID: 'q3', QuestionType: 'LongText', Prompt: 'What to improve?' },
    ];
    const model = stubModel([
      { score: 90, rationale: 'Clear and positive.' },
      { score: 55, rationale: 'Somewhat vague.' },
    ]);
    setResponseAnalyzerModel(model);

    const params = makeParams();
    const result = await new AnalyzeWrittenResponsesAction().Run(params);

    expect(result.Success).toBe(true);
    expect(result.ResultCode).toBe('SUCCESS');
    // ONE prompt call for the whole response.
    expect(model.analyze).toHaveBeenCalledTimes(1);
    // Only the two free-text answers were sent, in order.
    const sent = model.analyze.mock.calls[0][0] as AnalyzerInputAnswer[];
    expect(sent).toEqual([
      { questionPrompt: 'What worked?', text: 'Great venue' },
      { questionPrompt: 'What to improve?', text: 'Could be shorter' },
    ]);
    // Scores mapped back BY INDEX onto the right answers (the Rating answer is untouched).
    expect(state.savedAnswers.get('a-short')?.Score).toBe(90);
    expect(state.savedAnswers.get('a-short')?.ScoreRationale).toBe('Clear and positive.');
    expect(state.savedAnswers.get('a-long')?.Score).toBe(55);
    expect(state.savedAnswers.has('a-num')).toBe(false);
    expect(outValue(params, 'AnalyzedCount')).toBe(2);
  });

  it('SKIPS with no prompt call when there are no free-text answers', async () => {
    state.answerRows = [
      { ID: 'a-num', QuestionID: 'q2', TextValue: null, NumericValue: 5, BooleanValue: null, JSONValue: null },
    ];
    state.questionRows = [{ ID: 'q2', QuestionType: 'Rating', Prompt: 'Rate us' }];
    const model = stubModel([]);
    setResponseAnalyzerModel(model);

    const result = await new AnalyzeWrittenResponsesAction().Run(makeParams());

    expect(result.Success).toBe(true);
    expect(result.ResultCode).toBe('SKIPPED');
    expect(model.analyze).not.toHaveBeenCalled();
  });

  it('reports FAILURE when it could not save a single score', async () => {
    // OBSERVED IN PRODUCTION. The `Forms Automation Runner` role holds CanRead but not
    // CanUpdate on Form Response Answers, so every `answer.Save()` was refused with a
    // permission error — and the action still returned Success, so the automation run was
    // recorded as "Succeeded" while every score it had just paid an AI call to produce was
    // thrown away. A step whose entire output was discarded has not succeeded.
    //
    // Deliberately distinct from the partial case below, which stays best-effort: one answer
    // refusing to save is a per-record problem, while NONE of them saving is the step failing.
    state.answerRows = [
      { ID: 'a1', QuestionID: 'q1', TextValue: 'first', NumericValue: null, BooleanValue: null, JSONValue: null },
      { ID: 'a2', QuestionID: 'q2', TextValue: 'second', NumericValue: null, BooleanValue: null, JSONValue: null },
    ];
    state.questionRows = [
      { ID: 'q1', QuestionType: 'LongText', Prompt: 'Q1' },
      { ID: 'q2', QuestionType: 'LongText', Prompt: 'Q2' },
    ];
    state.answerSaveResult = () => false; // nothing can be written
    setResponseAnalyzerModel(
      stubModel([
        { score: 70, rationale: 'ok' },
        { score: 80, rationale: 'good' },
      ]),
    );

    const params = makeParams();
    const result = await new AnalyzeWrittenResponsesAction().Run(params);

    expect(result.Success).toBe(false);
    // The message has to say the scores were not stored — "analyzed 0" reads like there was
    // nothing to analyze, which is the opposite of what happened.
    expect(result.Message).toMatch(/could not be saved|not stored|none/i);
    expect(outValue(params, 'AnalyzedCount')).toBe(0);
  });

  it('best-effort: a failed answer Save is skipped, others still count', async () => {
    state.answerRows = [
      { ID: 'a1', QuestionID: 'q1', TextValue: 'first', NumericValue: null, BooleanValue: null, JSONValue: null },
      { ID: 'a2', QuestionID: 'q2', TextValue: 'second', NumericValue: null, BooleanValue: null, JSONValue: null },
    ];
    state.questionRows = [
      { ID: 'q1', QuestionType: 'LongText', Prompt: 'Q1' },
      { ID: 'q2', QuestionType: 'LongText', Prompt: 'Q2' },
    ];
    state.answerSaveResult = (id) => id !== 'a1'; // a1 refuses to save
    setResponseAnalyzerModel(
      stubModel([
        { score: 70, rationale: 'ok' },
        { score: 80, rationale: 'good' },
      ]),
    );

    const params = makeParams();
    const result = await new AnalyzeWrittenResponsesAction().Run(params);

    expect(result.Success).toBe(true);
    expect(outValue(params, 'AnalyzedCount')).toBe(1);
  });

  it('requires the FormResponseID param', async () => {
    const params = Object.assign(new RunActionParams(), { ContextUser: fakeUser, Filters: [], Params: [] });
    const result = await new AnalyzeWrittenResponsesAction().Run(params);
    expect(result.Success).toBe(false);
    expect(result.ResultCode).toBe('MISSING_PARAMETERS');
  });
});
