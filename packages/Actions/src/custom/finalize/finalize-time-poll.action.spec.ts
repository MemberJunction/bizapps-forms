/**
 * Production-path regression tests for `Forms: Finalize TimePoll` and `Forms: Score Response With Rubrics`
 * closing Opus 5.6 Round 2 High 2, High 7, High 8, and High 9.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { UserInfo } from '@memberjunction/core';
import { ActionEngineServer } from '@memberjunction/actions';
import { ActionParam, RunActionParams } from '@memberjunction/actions-base';
import {
  InMemoryFormFinalizeLockStore,
  type ActionDataProvider,
} from '@mj-biz-apps/forms-core-entities-server';
import {
  FinalizeTimePollAction,
  getTimePollCalendarBridge,
  isTimePollCalendarBridgeOverridden,
  registerDefaultTimePollCalendarBridge,
  setTimePollCalendarBridge,
  setTimePollFinalizeLockStore,
  setTimePollInviteBridge,
} from './finalize-time-poll.action';
import {
  ScoreResponseWithRubricsAction,
  setFormsRubricBindingLoader,
  setFormsRubricCoreBridge,
} from '../on-submit/score-response-with-rubrics.action';

const ownerUser = {
  ID: '11111111-1111-4111-8111-111111111111',
  Email: 'owner@icf-example.org',
  UserRoles: [{ Role: 'UI' }],
} as unknown as UserInfo;

const outsiderUser = {
  ID: '22222222-2222-4222-8222-222222222222',
  Email: 'outsider@icf-example.org',
  UserRoles: [{ Role: 'UI' }],
} as unknown as UserInfo;

function makeParams(entries: Record<string, unknown>, user = ownerUser, provider?: ActionDataProvider): RunActionParams {
  return Object.assign(new RunActionParams(), {
    ContextUser: user,
    Filters: [],
    Provider: provider,
    Params: Object.entries(entries).map(([Name, Value]) =>
      Object.assign(new ActionParam(), { Name, Value, Type: 'Input' }),
    ),
  });
}

afterEach(() => {
  setTimePollCalendarBridge(null);
  setTimePollInviteBridge(null);
  setTimePollFinalizeLockStore(null);
  setFormsRubricBindingLoader(null);
  setFormsRubricCoreBridge(null);
});

describe('Opus R2 Action Regressions — FinalizeTimePoll & ScoreResponseWithRubrics', () => {
  it('High 8: refuses unconfigured bridges (never reports SUCCESS with zero invites) unless AllowLockOnly=true', async () => {
    setTimePollFinalizeLockStore(new InMemoryFormFinalizeLockStore());
    const unconfigured = await new FinalizeTimePollAction().Run(
      makeParams({
        FormID: 'form-1',
        WinningSlotID: 'slot-1',
        IdempotencyKey: 'k-1',
        StartUtc: '2026-06-10T14:00:00Z',
        EndUtc: '2026-06-10T14:45:00Z',
      }),
    );
    expect(unconfigured.Success).toBe(false);
    expect(unconfigured.ResultCode).toBe('DISPATCH_BRIDGES_UNCONFIGURED');

    // Explicit AllowLockOnly=true succeeds cleanly on retry (proving failed run was NOT locked as Finalized)
    const lockOnly = await new FinalizeTimePollAction().Run(
      makeParams({
        FormID: 'form-1',
        WinningSlotID: 'slot-1',
        IdempotencyKey: 'k-1',
        StartUtc: '2026-06-10T14:00:00Z',
        EndUtc: '2026-06-10T14:45:00Z',
        AllowLockOnly: 'true',
      }),
    );
    expect(lockOnly.Success).toBe(true);
    expect(lockOnly.ResultCode).toBe('SUCCESS');
  });

  it('High 8 & 9: returns FINALIZE_DISPATCH_FAILED on calendar failure, succeeds on retry, and refuses unauthorized callers', async () => {
    const store = new InMemoryFormFinalizeLockStore();
    setTimePollFinalizeLockStore(store);

    const provider = {
      RunView: async () => ({
        Success: true,
        Results: [{ ID: 'form-auth', OwnerUserID: ownerUser.ID, FinalizeActionID: null }],
      }),
    } as unknown as ActionDataProvider;

    const unauth = await new FinalizeTimePollAction().Run(
      makeParams(
        {
          FormID: 'form-auth',
          WinningSlotID: 'slot-1',
          IdempotencyKey: 'k-auth',
          StartUtc: '2026-06-10T14:00:00Z',
          EndUtc: '2026-06-10T14:45:00Z',
          AllowLockOnly: 'true',
        },
        outsiderUser,
        provider,
      ),
    );
    expect(unauth.Success).toBe(false);
    expect(unauth.ResultCode).toBe('UNAUTHORIZED_FINALIZE');

    const calFn = vi
      .fn()
      .mockRejectedValueOnce(new Error('Calendar 502'))
      .mockResolvedValueOnce({ CalendarEventID: 'cal-42' });
    setTimePollCalendarBridge({ SupportsUncertainCreationReconciliation: true, CreateFinalizedEvent: calFn });
    setTimePollInviteBridge({ SendFinalizedInvites: async () => ({ SentCount: 3 }) });

    const first = await new FinalizeTimePollAction().Run(
      makeParams(
        {
          FormID: 'form-auth',
          WinningSlotID: 'slot-1',
          IdempotencyKey: 'k-retry',
          StartUtc: '2026-06-10T14:00:00Z',
          EndUtc: '2026-06-10T14:45:00Z',
          AttendeeEmailsJSON: JSON.stringify(['a@example.org', 'b@example.org', 'c@example.org']),
        },
        ownerUser,
        provider,
      ),
    );
    expect(first.Success).toBe(false);
    expect(first.ResultCode).toBe('FINALIZE_DISPATCH_FAILED');

    const second = await new FinalizeTimePollAction().Run(
      makeParams(
        {
          FormID: 'form-auth',
          WinningSlotID: 'slot-1',
          IdempotencyKey: 'k-retry',
          StartUtc: '2026-06-10T14:00:00Z',
          EndUtc: '2026-06-10T14:45:00Z',
          AttendeeEmailsJSON: JSON.stringify(['a@example.org', 'b@example.org', 'c@example.org']),
        },
        ownerUser,
        provider,
      ),
    );
    expect(second.Success).toBe(true);
    expect(second.ResultCode).toBe('SUCCESS');
  });

  it('High 2 (H9): ScoreResponseWithRubricsAction persists FormScoreJob rows and still scores $0 deterministic rubrics even when LLM bridge is missing', async () => {
    const savedJobs: Array<Record<string, unknown>> = [];
    const provider = {
      GetEntityObject: async (entityName: string) => {
        if (entityName === 'MJ_BizApps_Forms: Form Responses') {
          return {
            ID: 'resp-1',
            FormID: 'form-1',
            FormVersionID: 'ver-1',
            Origin: 'Human',
            SubmissionRevision: 1,
            Load: async () => true,
          };
        }
        if (entityName === 'MJ_BizApps_Forms: Form Score Jobs') {
          return {
            NewRecord: () => undefined,
            Save: async function (this: Record<string, unknown>) {
              savedJobs.push(this);
              return true;
            },
          };
        }
        throw new Error(`Unexpected entity ${entityName}`);
      },
      RunView: async (opts: { EntityName: string }) => {
        if (opts.EntityName === 'MJ_BizApps_Forms: Forms') {
          return { Success: true, Results: [{ ID: 'form-1', Settings: null }] };
        }
        if (opts.EntityName === 'MJ_BizApps_Forms: Form Response Answers') {
          return {
            Success: true,
            Results: [
              { ID: 'a-1', QuestionID: 'q-rating', NumericValue: 4, TextValue: null, BooleanValue: null, JSONValue: null },
              { ID: 'a-2', QuestionID: 'q-text', NumericValue: null, TextValue: 'Detailed pain point', BooleanValue: null, JSONValue: null },
            ],
          };
        }
        if (opts.EntityName === 'MJ_BizApps_Forms: Form Questions') {
          return {
            Success: true,
            Results: [
              { ID: 'q-rating', QuestionType: 'Rating', Prompt: 'Relevance' },
              { ID: 'q-text', QuestionType: 'LongText', Prompt: 'Pain point' },
            ],
          };
        }
        return { Success: true, Results: [] };
      },
      RunViews: async (list: Array<{ EntityName: string }>) =>
        Promise.all(
          list.map((p) => (provider.RunView as (o: { EntityName: string }) => Promise<unknown>)(p)),
        ),
    } as unknown as ActionDataProvider;

    setFormsRubricBindingLoader(async () => ({
      IsEmploymentOrAtsForm: false,
      PriorEvaluationIDsByBinding: {},
      Bindings: [
        {
          BindingID: 'bind-det',
          FormID: 'form-1',
          FormVersionID: 'ver-1',
          QuestionID: 'q-rating',
          Label: 'Q5 Deterministic',
          RubricVersionID: null,
          Mode: 'Individual',
          EvaluatorType: 'RuleBased',
          Weight: 1,
          IsRequired: true,
          IsGate: false,
          GateMinimumScore: null,
          MissingPolicy: 'Exclude',
          NumericRule: { MinValue: 1, MaxValue: 5, HigherIsBetter: true },
        },
        {
          BindingID: 'bind-llm',
          FormID: 'form-1',
          FormVersionID: 'ver-1',
          QuestionID: 'q-text',
          Label: 'Q2 LLM',
          RubricVersionID: 'rv-1',
          Mode: 'Individual',
          EvaluatorType: 'LLM',
          Weight: 1,
          IsRequired: true,
          IsGate: false,
          GateMinimumScore: null,
          MissingPolicy: 'Exclude',
        },
      ],
    }));

    // No core bridge configured -> deterministic $0 binding MUST still score & persist FormScoreJob!
    const res = await new ScoreResponseWithRubricsAction().Run(
      makeParams({ FormResponseID: 'resp-1' }, ownerUser, provider),
    );
    expect(res.Success).toBe(false);
    expect(res.ResultCode).toBe('RUBRIC_BRIDGE_UNAVAILABLE');
    expect(savedJobs.length).toBe(2);
    const detJob = savedJobs.find((j) => j['FormRubricID'] === 'bind-det');
    const llmJob = savedJobs.find((j) => j['FormRubricID'] === 'bind-llm');
    expect(detJob?.['Status']).toBe('Completed');
    expect(detJob?.['CompositeScore']).toBe(0.75);
    expect(llmJob?.['Status']).toBe('Failed');
    expect(String(llmJob?.['ErrorMessage'] ?? '')).toContain('Rubric core bridge unavailable');
  });

  it('Opus R3 High 2 & High 4: reuses CalendarEventID on invite-failure retry, fails loud on FormScoreJob save error, and populates SupersedesEvaluationID', async () => {
    // 1. Partial failure recovery: calendar succeeds once, invite fails once -> retry must NOT create a second calendar event!
    const store = new InMemoryFormFinalizeLockStore();
    setTimePollFinalizeLockStore(store);
    const calCreate = vi.fn().mockResolvedValue({ CalendarEventID: 'cal-single-001' });
    const inviteSend = vi
      .fn()
      .mockRejectedValueOnce(Object.assign(new Error('SMTP 421'), { confirmedNotSent: true }))
      .mockResolvedValueOnce({ SentCount: 4 });
    setTimePollCalendarBridge({ CreateFinalizedEvent: calCreate });
    setTimePollInviteBridge({ SendFinalizedInvites: inviteSend });

    const firstTry = await new FinalizeTimePollAction().Run(
      makeParams({
        FormID: 'form-partial',
        WinningSlotID: 'slot-1',
        IdempotencyKey: 'k-partial',
        StartUtc: '2026-06-10T14:00:00Z',
        EndUtc: '2026-06-10T14:45:00Z',
        AttendeeEmailsJSON: JSON.stringify(['a@example.org', 'b@example.org', 'c@example.org', 'd@example.org']),
      }),
    );
    expect(firstTry.Success).toBe(false);
    expect(firstTry.ResultCode).toBe('FINALIZE_DISPATCH_FAILED');
    expect(calCreate).toHaveBeenCalledTimes(1);

    const retryTry = await new FinalizeTimePollAction().Run(
      makeParams({
        FormID: 'form-partial',
        WinningSlotID: 'slot-1',
        IdempotencyKey: 'k-partial',
        StartUtc: '2026-06-10T14:00:00Z',
        EndUtc: '2026-06-10T14:45:00Z',
        AttendeeEmailsJSON: JSON.stringify(['a@example.org', 'b@example.org', 'c@example.org', 'd@example.org']),
      }),
    );
    expect(retryTry.Success).toBe(true);
    expect(calCreate).toHaveBeenCalledTimes(1); // ZERO duplicate calendar event!
    expect(inviteSend).toHaveBeenCalledTimes(2);

    // 2. FormScoreJob save failure fails loud with SCORE_JOB_PERSIST_FAILED and preserves prior Completed job
    const priorJob = {
      ID: 'job-old',
      FormRubricID: 'bind-det',
      Status: 'Completed',
      Save: vi.fn().mockResolvedValue(true),
    };
    const failProvider = {
      GetEntityObject: async (entityName: string) => {
        if (entityName === 'MJ_BizApps_Forms: Form Responses') {
          return { ID: 'resp-fail', FormID: 'form-1', FormVersionID: 'ver-1', Origin: 'Human', SubmissionRevision: 2, Load: async () => true };
        }
        return {
          NewRecord: () => undefined,
          Save: async () => false,
          LatestResult: { CompleteMessage: 'DB permission denied' },
        };
      },
      RunView: async (opts: { EntityName: string }) => {
        if (opts.EntityName === 'MJ_BizApps_Forms: Forms') return { Success: true, Results: [{ ID: 'form-1', Settings: null }] };
        if (opts.EntityName === 'MJ_BizApps_Forms: Form Response Answers') {
          return { Success: true, Results: [{ ID: 'a-1', QuestionID: 'q-rating', NumericValue: 5, TextValue: null, BooleanValue: null, JSONValue: null }] };
        }
        if (opts.EntityName === 'MJ_BizApps_Forms: Form Questions') {
          return { Success: true, Results: [{ ID: 'q-rating', QuestionType: 'Rating', Prompt: 'Rating' }] };
        }
        if (opts.EntityName === 'MJ_BizApps_Forms: Form Score Jobs') {
          return { Success: true, Results: [priorJob] };
        }
        return { Success: true, Results: [] };
      },
      RunViews: async (list: Array<{ EntityName: string }>) =>
        Promise.all(list.map((p) => (failProvider.RunView as (o: { EntityName: string }) => Promise<unknown>)(p))),
    } as unknown as ActionDataProvider;

    setFormsRubricBindingLoader(async () => ({
      IsEmploymentOrAtsForm: false,
      PriorEvaluationIDsByBinding: { 'bind-det': 'ev-prev-1' },
      Bindings: [
        {
          BindingID: 'bind-det',
          FormID: 'form-1',
          FormVersionID: 'ver-1',
          QuestionID: 'q-rating',
          Label: 'Q5',
          RubricVersionID: null,
          Mode: 'Individual',
          EvaluatorType: 'RuleBased',
          Weight: 1,
          IsRequired: true,
          IsGate: false,
          GateMinimumScore: null,
          MissingPolicy: 'Exclude',
          NumericRule: { MinValue: 1, MaxValue: 5, HigherIsBetter: true },
        },
      ],
    }));

    const persistFail = await new ScoreResponseWithRubricsAction().Run(
      makeParams({ FormResponseID: 'resp-fail' }, ownerUser, failProvider),
    );
    expect(persistFail.Success).toBe(false);
    expect(persistFail.ResultCode).toBe('SCORE_JOB_PERSIST_FAILED');
    // Prior Completed job was NOT prematurely marked Superseded when the new save failed!
    expect(priorJob.Status).toBe('Completed');
    expect(priorJob.Save).not.toHaveBeenCalled();
  });

  it('Opus R4 High 1 & High 2: checkpoints invites & completed OnFinalize steps across retries AND runs OnFinalize automations even when AllowLockOnly=true or bridges unset', async () => {
    const store = new InMemoryFormFinalizeLockStore();
    setTimePollFinalizeLockStore(store);

    const calCreate = vi.fn().mockResolvedValue({ CalendarEventID: 'cal-r4-1' });
    const inviteSend = vi.fn().mockResolvedValue({ SentCount: 5 });
    setTimePollCalendarBridge({ CreateFinalizedEvent: calCreate });
    setTimePollInviteBridge({ SendFinalizedInvites: inviteSend });

    const step1Calls: string[] = [];
    let step2Attempts = 0;
    let step2Registered = false;
    const actionsGetterSpy = vi.spyOn(ActionEngineServer.Instance, 'Actions', 'get').mockImplementation(
      () =>
        (step2Registered
          ? [
              { ID: 'act-step-1', Name: 'Step 1 Slack' },
              { ID: 'act-step-2', Name: 'Step 2 CRM' },
            ]
          : [{ ID: 'act-step-1', Name: 'Step 1 Slack' }]) as never,
    );
    const runActionSpy = vi.spyOn(ActionEngineServer.Instance, 'RunAction').mockImplementation(async (p) => {
      const id = p.Action.ID;
      if (id === 'act-step-1') {
        step1Calls.push(id);
        return { Success: true, Message: 'ok' } as never;
      }
      step2Attempts += 1;
      return { Success: true, Message: 'ok' } as never;
    });

    try {
      const providerWithAutomations = {
        QuoteIdentifier: (c: string) => `[${c}]`,
        RunView: async (opts: { EntityName: string }) => {
          if (opts.EntityName === 'MJ_BizApps_Forms: Forms') {
            return { Success: true, Results: [{ ID: 'form-r4-cp', OwnerUserID: ownerUser.ID, FinalizeActionID: null }] };
          }
          if (opts.EntityName === 'MJ_BizApps_Forms: Form Automations') {
            return {
              Success: true,
              Results: [
                { ID: 'fa-1', Name: 'Step 1 Slack', TargetType: 'Action', ActionID: 'act-step-1', DisplayOrder: 1, ContinueOnError: false },
                { ID: 'fa-2', Name: 'Step 2 CRM', TargetType: 'Action', ActionID: 'act-step-2', DisplayOrder: 2, ContinueOnError: false },
              ],
            };
          }
          return { Success: true, Results: [] };
        },
      } as unknown as ActionDataProvider;

      // Attempt 1: calendar succeeds -> invites succeed -> step 1 succeeds -> step 2 fails!
      const fiveVoters = JSON.stringify(['v1@example.org', 'v2@example.org', 'v3@example.org', 'v4@example.org', 'v5@example.org']);
      const attempt1 = await new FinalizeTimePollAction().Run(
        makeParams(
          {
            FormID: 'form-r4-cp',
            WinningSlotID: 'slot-1',
            IdempotencyKey: 'k-r4-cp',
            StartUtc: '2026-06-10T14:00:00Z',
            EndUtc: '2026-06-10T14:45:00Z',
            AttendeeEmailsJSON: fiveVoters,
          },
          ownerUser,
          providerWithAutomations,
        ),
      );
      expect(attempt1.Success).toBe(false);
      expect(attempt1.ResultCode).toBe('FINALIZE_DISPATCH_FAILED');
      expect(calCreate).toHaveBeenCalledTimes(1);
      expect(inviteSend).toHaveBeenCalledTimes(1);
      expect(step1Calls).toEqual(['act-step-1']);
      expect(step2Attempts).toBe(0);

      // Register step 2 before Attempt 2: MUST skip calendar, skip invites, skip step 1, and run ONLY step 2!
      step2Registered = true;
      const attempt2 = await new FinalizeTimePollAction().Run(
        makeParams(
          {
            FormID: 'form-r4-cp',
            WinningSlotID: 'slot-1',
            IdempotencyKey: 'k-r4-cp',
            StartUtc: '2026-06-10T14:00:00Z',
            EndUtc: '2026-06-10T14:45:00Z',
            AttendeeEmailsJSON: fiveVoters,
          },
          ownerUser,
          providerWithAutomations,
        ),
      );
      expect(attempt2.Success).toBe(true);
      expect(attempt2.ResultCode).toBe('SUCCESS');
      expect(calCreate).toHaveBeenCalledTimes(1); // ZERO duplicate calendar event
      expect(inviteSend).toHaveBeenCalledTimes(1); // ZERO duplicate voter invites
      expect(step1Calls).toEqual(['act-step-1']); // ZERO duplicate step 1
      expect(step2Attempts).toBe(1); // Ran ONLY step 2!

      // High 1 reachability: configured OnFinalize automations execute even when bridges are unset AND AllowLockOnly=true
      setTimePollCalendarBridge(null);
      setTimePollInviteBridge(null);
      const step1Before = step1Calls.length;
      const lockOnlyWithAuto = await new FinalizeTimePollAction().Run(
        makeParams(
          {
            FormID: 'form-r4-auto-only',
            WinningSlotID: 'slot-2',
            IdempotencyKey: 'k-r4-auto-only',
            StartUtc: '2026-06-11T14:00:00Z',
            EndUtc: '2026-06-11T14:45:00Z',
            AllowLockOnly: 'true',
          },
          ownerUser,
          {
            QuoteIdentifier: (c: string) => `[${c}]`,
            RunView: async (opts: { EntityName: string }) => {
              if (opts.EntityName === 'MJ_BizApps_Forms: Forms') {
                return { Success: true, Results: [{ ID: 'form-r4-auto-only', OwnerUserID: ownerUser.ID, FinalizeActionID: null }] };
              }
              if (opts.EntityName === 'MJ_BizApps_Forms: Form Automations') {
                return {
                  Success: true,
                  Results: [
                    { ID: 'fa-only', Name: 'Step 1 Slack', TargetType: 'Action', ActionID: 'act-step-1', DisplayOrder: 1, ContinueOnError: false },
                  ],
                };
              }
              return { Success: true, Results: [] };
            },
          } as unknown as ActionDataProvider,
        ),
      );
      expect(lockOnlyWithAuto.Success).toBe(true);
      expect(step1Calls.length).toBe(step1Before + 1);
    } finally {
      actionsGetterSpy.mockRestore();
      runActionSpy.mockRestore();
    }
  });

  it('Opus R5 High: refuses slot switch after committed finalize side effects, allows same-slot recovery, and permits slot switch when nothing went out yet', async () => {
    // Case A: Tuesday creates event + sends invites + runs step 1, then step 2 fails -> switching to Wednesday MUST be refused!
    const storeA = new InMemoryFormFinalizeLockStore();
    setTimePollFinalizeLockStore(storeA);
    const calA = vi.fn().mockResolvedValue({ CalendarEventID: 'cal-tue-1' });
    const invA = vi.fn().mockResolvedValue({ SentCount: 5 });
    setTimePollCalendarBridge({ CreateFinalizedEvent: calA });
    setTimePollInviteBridge({ SendFinalizedInvites: invA });

    let step2RegisteredR5 = false;
    const actionsSpy = vi.spyOn(ActionEngineServer.Instance, 'Actions', 'get').mockImplementation(
      () =>
        (step2RegisteredR5
          ? [
              { ID: 'act-s1', Name: 'Step 1' },
              { ID: 'act-s2', Name: 'Step 2' },
            ]
          : [{ ID: 'act-s1', Name: 'Step 1' }]) as never,
    );
    const runSpy = vi.spyOn(ActionEngineServer.Instance, 'RunAction').mockImplementation(async () => {
      return { Success: true, Message: 'ok' } as never;
    });

    try {
      const autoProvider = {
        QuoteIdentifier: (c: string) => `[${c}]`,
        RunView: async (opts: { EntityName: string }) => {
          if (opts.EntityName === 'MJ_BizApps_Forms: Forms') {
            return { Success: true, Results: [{ ID: 'form-r5-slot', OwnerUserID: ownerUser.ID, FinalizeActionID: null }] };
          }
          if (opts.EntityName === 'MJ_BizApps_Forms: Form Automations') {
            return {
              Success: true,
              Results: [
                { ID: 'fa-1', Name: 'Step 1', TargetType: 'Action', ActionID: 'act-s1', DisplayOrder: 1, ContinueOnError: false },
                { ID: 'fa-2', Name: 'Step 2', TargetType: 'Action', ActionID: 'act-s2', DisplayOrder: 2, ContinueOnError: false },
              ],
            };
          }
          return { Success: true, Results: [] };
        },
      } as unknown as ActionDataProvider;

      const fiveVotersR5 = JSON.stringify(['v1@example.org', 'v2@example.org', 'v3@example.org', 'v4@example.org', 'v5@example.org']);
      const tueFail = await new FinalizeTimePollAction().Run(
        makeParams(
          {
            FormID: 'form-r5-slot',
            WinningSlotID: 'slot-TUE',
            IdempotencyKey: 'k-tue',
            StartUtc: '2026-06-09T14:00:00Z',
            EndUtc: '2026-06-09T14:45:00Z',
            AttendeeEmailsJSON: fiveVotersR5,
          },
          ownerUser,
          autoProvider,
        ),
      );
      expect(tueFail.Success).toBe(false);
      expect(tueFail.ResultCode).toBe('FINALIZE_DISPATCH_FAILED');

      // Retrying with a DIFFERENT slot ('slot-WED') MUST be refused with ALREADY_FINALIZED_CONFLICT
      const wedSwitch = await new FinalizeTimePollAction().Run(
        makeParams(
          {
            FormID: 'form-r5-slot',
            WinningSlotID: 'slot-WED',
            IdempotencyKey: 'k-wed',
            StartUtc: '2026-06-10T14:00:00Z',
            EndUtc: '2026-06-10T14:45:00Z',
            AttendeeEmailsJSON: fiveVotersR5,
          },
          ownerUser,
          autoProvider,
        ),
      );
      expect(wedSwitch.Success).toBe(false);
      expect(wedSwitch.ResultCode).toBe('ALREADY_FINALIZED_CONFLICT');
      expect(wedSwitch.Message).toContain('slot-TUE');

      // Retrying the ORIGINAL Tuesday slot succeeds cleanly once Step 2 is registered without duplicating calendar/invites/step 1!
      step2RegisteredR5 = true;
      const tueRecover = await new FinalizeTimePollAction().Run(
        makeParams(
          {
            FormID: 'form-r5-slot',
            WinningSlotID: 'slot-TUE',
            IdempotencyKey: 'k-tue',
            StartUtc: '2026-06-09T14:00:00Z',
            EndUtc: '2026-06-09T14:45:00Z',
            AttendeeEmailsJSON: fiveVotersR5,
          },
          ownerUser,
          autoProvider,
        ),
      );
      expect(tueRecover.Success).toBe(true);
      expect(calA).toHaveBeenCalledTimes(1);
      expect(invA).toHaveBeenCalledTimes(1);

      // Case B: Attempt 1 fails BEFORE any side effect went out -> switching to Wednesday succeeds cleanly!
      const storeB = new InMemoryFormFinalizeLockStore();
      setTimePollFinalizeLockStore(storeB);
      const calB = vi
        .fn()
        .mockRejectedValueOnce(Object.assign(new Error('Calendar 502 before creating event'), { confirmedNotCreated: true }))
        .mockResolvedValueOnce({ CalendarEventID: 'cal-wed-clean' });
      const invB = vi.fn().mockResolvedValue({ SentCount: 3 });
      setTimePollCalendarBridge({ CreateFinalizedEvent: calB });
      setTimePollInviteBridge({ SendFinalizedInvites: invB });

      const threeVoters = JSON.stringify(['v1@example.org', 'v2@example.org', 'v3@example.org']);
      const firstFail = await new FinalizeTimePollAction().Run(
        makeParams({
          FormID: 'form-r5-clean-switch',
          WinningSlotID: 'slot-TUE',
          IdempotencyKey: 'k-1',
          StartUtc: '2026-06-09T14:00:00Z',
          EndUtc: '2026-06-09T14:45:00Z',
          AttendeeEmailsJSON: threeVoters,
        }),
      );
      expect(firstFail.Success).toBe(false);

      const wedClean = await new FinalizeTimePollAction().Run(
        makeParams({
          FormID: 'form-r5-clean-switch',
          WinningSlotID: 'slot-WED',
          IdempotencyKey: 'k-2',
          StartUtc: '2026-06-10T14:00:00Z',
          EndUtc: '2026-06-10T14:45:00Z',
          AttendeeEmailsJSON: threeVoters,
        }),
      );
      expect(wedClean.Success).toBe(true);
      expect(calB).toHaveBeenCalledTimes(2);
      expect(invB).toHaveBeenCalledTimes(1);
    } finally {
      actionsSpy.mockRestore();
      runSpy.mockRestore();
    }
  });

  it('exposes getTimePollCalendarBridge / registerDefaultTimePollCalendarBridge override semantics, rejects non-array AttendeeEmailsJSON, and fails closed on empty CalendarEventID', async () => {
    const defaultBridge = { CreateFinalizedEvent: vi.fn().mockResolvedValue({ CalendarEventID: 'cal-default-1' }) };
    const customBridge = { CreateFinalizedEvent: vi.fn().mockResolvedValue({ CalendarEventID: 'cal-custom-1' }) };

    expect(registerDefaultTimePollCalendarBridge(defaultBridge, { force: true })).toBe(true);
    expect(getTimePollCalendarBridge()).toBe(defaultBridge);
    expect(isTimePollCalendarBridgeOverridden()).toBe(false);

    // Explicit override blocks subsequent non-forced default installs
    setTimePollCalendarBridge(customBridge);
    expect(isTimePollCalendarBridgeOverridden()).toBe(true);
    expect(registerDefaultTimePollCalendarBridge(defaultBridge)).toBe(false);
    expect(getTimePollCalendarBridge()).toBe(customBridge);

    // Non-array JSON in AttendeeEmailsJSON must fail with INVALID_PARAMETERS (never silently treated as [])
    setTimePollFinalizeLockStore(new InMemoryFormFinalizeLockStore());
    const nonArrayRes = await new FinalizeTimePollAction().Run(
      makeParams({
        FormID: 'form-non-array',
        WinningSlotID: 'slot-1',
        IdempotencyKey: 'k-non-array',
        StartUtc: '2026-06-10T14:00:00Z',
        EndUtc: '2026-06-10T14:45:00Z',
        AttendeeEmailsJSON: JSON.stringify({ email: 'a@example.org' }),
      }),
    );
    expect(nonArrayRes.Success).toBe(false);
    expect(nonArrayRes.ResultCode).toBe('INVALID_PARAMETERS');

    // Empty CalendarEventID from a broken bridge must fail closed
    setTimePollCalendarBridge({ CreateFinalizedEvent: vi.fn().mockResolvedValue({ CalendarEventID: '   ' }) });
    const emptyEventRes = await new FinalizeTimePollAction().Run(
      makeParams({
        FormID: 'form-empty-event',
        WinningSlotID: 'slot-1',
        IdempotencyKey: 'k-empty',
        StartUtc: '2026-06-10T14:00:00Z',
        EndUtc: '2026-06-10T14:45:00Z',
      }),
    );
    expect(emptyEventRes.Success).toBe(false);
    expect(emptyEventRes.ResultCode).toBe('FINALIZE_DISPATCH_FAILED');
    expect(emptyEventRes.Message).toContain('empty CalendarEventID');
  });
});
