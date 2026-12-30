import { describe, it, expect } from 'vitest';
import { RunActionParams } from '@memberjunction/actions-base';
import type { UserInfo } from '@memberjunction/core';
import { ScoreResponseWithRubricsAction } from './score-response-with-rubrics.action';

const SYSTEM_USER = { ID: 'u-sys', Name: 'System', UserRoles: [] } as unknown as UserInfo;

describe('Forms: Score Response With Rubrics Action', () => {
  it('returns MISSING_PARAMETERS when FormResponseID is omitted', async () => {
    const action = new ScoreResponseWithRubricsAction();
    const res = await action.Run({
      Action: {} as never,
      ContextUser: SYSTEM_USER,
      Filters: [],
      Params: [],
    } as RunActionParams);

    expect(res.Success).toBe(false);
    expect(res.ResultCode).toBe('MISSING_PARAMETERS');
  });

  it('returns MISSING_PARAMETERS when FormResponseID is blank', async () => {
    const action = new ScoreResponseWithRubricsAction();
    const res = await action.Run({
      Action: {} as never,
      ContextUser: SYSTEM_USER,
      Filters: [],
      Params: [{ Name: 'FormResponseID', Value: '   ', Type: 'Input' }],
    } as RunActionParams);

    expect(res.Success).toBe(false);
    expect(res.ResultCode).toBe('MISSING_PARAMETERS');
  });
});
