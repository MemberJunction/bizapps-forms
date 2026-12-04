/**
 * `respondentSessionRefusal` for a session minted from a recipient's personal link (identified-respondents plan
 * Task A2): the scope claim names a `FormDistributionRecipient` row, which is neither the link nor a
 * response of it until the recipient's first save. The rule admits it exactly when that recipient
 * belongs to the slug's distribution.
 */
import { describe, expect, it } from 'vitest';
import type { UserInfo } from '@memberjunction/core';

import { respondentSessionRefusal } from '../respondent-authorization.js';
import { FORMS_ENTITY } from '../../shared/entity-names.js';
import { makeContextUser, makeDistribution, makeFakeProvider, type FakeRow } from '../../testing/index.js';

const RECIPIENT = 'b7c1a2d3-0000-4000-8000-0000000000a1';

function sessionFor(scope: string): UserInfo {
  return { ...makeContextUser(), MagicLinkScope: { ResourceID: scope } } as unknown as UserInfo;
}

function providerWith(recipients: FakeRow[]) {
  return makeFakeProvider({
    distribution: makeDistribution(),
    tables: { [FORMS_ENTITY.DistributionRecipient]: recipients },
  });
}

describe('respondentSessionRefusal under a recipient scope', () => {
  it('admits a recipient of the slug\'s distribution', async () => {
    const fake = providerWith([{ ID: RECIPIENT, FormDistributionID: 'dist-1', FormResponseID: null }]);

    const refusal = await respondentSessionRefusal('public-1', sessionFor(RECIPIENT), fake.provider, makeContextUser());

    expect(refusal).toBeNull();
  });

  it('refuses a recipient of a different distribution', async () => {
    const fake = providerWith([{ ID: RECIPIENT, FormDistributionID: 'dist-OTHER', FormResponseID: null }]);

    const refusal = await respondentSessionRefusal('public-1', sessionFor(RECIPIENT), fake.provider, makeContextUser());

    expect(refusal).toMatch(/neither link 'public-1' nor a response or recipient of it/);
  });

  it('refuses a recipient scope when no elevated reader is available to check it', async () => {
    const fake = providerWith([{ ID: RECIPIENT, FormDistributionID: 'dist-1', FormResponseID: null }]);

    const refusal = await respondentSessionRefusal('public-1', sessionFor(RECIPIENT), fake.provider, undefined);

    expect(refusal).not.toBeNull();
  });

  it('refuses when the recipient read fails', async () => {
    const fake = makeFakeProvider({
      distribution: makeDistribution(),
      tables: { [FORMS_ENTITY.DistributionRecipient]: [] },
      failRunViewFor: FORMS_ENTITY.DistributionRecipient,
    });

    const refusal = await respondentSessionRefusal('public-1', sessionFor(RECIPIENT), fake.provider, makeContextUser());

    expect(refusal).toMatch(/could not be checked/);
  });

  it('still admits an ordinary public-link session without reading recipients', async () => {
    const fake = providerWith([]);

    const refusal = await respondentSessionRefusal('public-1', sessionFor('dist-1'), fake.provider, makeContextUser());

    expect(refusal).toBeNull();
    expect(fake.viewCalls.some((c) => c.params.EntityName === FORMS_ENTITY.DistributionRecipient)).toBe(false);
  });

  it('a session scoped to a revoked recipient is refused', async () => {
    const fake = providerWith([{ ID: RECIPIENT, FormDistributionID: 'dist-1', FormResponseID: null, Status: 'Revoked' }]);

    const refusal = await respondentSessionRefusal('public-1', sessionFor(RECIPIENT), fake.provider, makeContextUser());

    expect(refusal).not.toBeNull();
    expect(refusal).toMatch(/revoked/i);
  });
});
