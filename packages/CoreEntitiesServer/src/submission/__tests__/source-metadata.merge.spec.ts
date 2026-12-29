import { describe, expect, it, vi } from 'vitest';
import { buildSourceMetadata, hashSessionId, mergeSourceMetadata } from '../source-metadata.js';

/**
 * Unit tests for {@link mergeSourceMetadata} (#192).
 *
 * `SourceMetadata` holds two distinct kinds of facts:
 *  - first-sitting provenance (`sessionHash`, `distributionId`, `clientResponseId`, `userAgent`,
 *    `referrer`), which belongs to the sitting that created the row and must stay sticky across
 *    later autosaves and resumed sittings;
 *  - late-arriving submission facts (`disqualifiedByScreenId`), which are unknown until the write
 *    that seals the row and must merge onto the stored blob.
 */
describe('mergeSourceMetadata', () => {
  const FIRST_SITTING = buildSourceMetadata({
    sessionId: 'sess-first',
    distributionId: 'dist-1',
    clientResponseId: '11111111-2222-4333-8444-555555555555',
    clientMeta: { userAgent: 'Mobile/1.0', referrer: 'https://origin.example/ad' },
  });

  it('returns incoming metadata verbatim on a first write (null, undefined, or blank stored value)', () => {
    const incoming = buildSourceMetadata({
      sessionId: 'sess-first',
      distributionId: 'dist-1',
      disqualifiedByScreenId: 'end-ko',
    });

    expect(mergeSourceMetadata(null, incoming)).toEqual(incoming);
    expect(mergeSourceMetadata(undefined, incoming)).toEqual(incoming);
    expect(mergeSourceMetadata('   ', incoming)).toEqual(incoming);
  });

  it('merges disqualifiedByScreenId into an existing blob while keeping every first-sitting provenance key', () => {
    const incoming = buildSourceMetadata({
      sessionId: 'sess-second',
      distributionId: 'dist-2',
      clientResponseId: '99999999-8888-4777-8666-555555555555',
      clientMeta: { userAgent: 'Desktop/2.0', referrer: 'https://mail.example/resume' },
      disqualifiedByScreenId: 'end-ko',
    });

    const merged = mergeSourceMetadata(JSON.stringify(FIRST_SITTING), incoming);

    expect(merged).toEqual({
      sessionHash: hashSessionId('sess-first'),
      distributionId: 'dist-1',
      clientResponseId: '11111111-2222-4333-8444-555555555555',
      userAgent: 'Mobile/1.0',
      referrer: 'https://origin.example/ad',
      disqualifiedByScreenId: 'end-ko',
    });
  });

  it('does not backfill absent first-sitting provenance keys from a later sitting', () => {
    const directFirstSitting = buildSourceMetadata({
      sessionId: 'sess-first',
      distributionId: 'dist-1',
    });
    const resumedKnockout = buildSourceMetadata({
      sessionId: 'sess-second',
      distributionId: 'dist-1',
      clientResponseId: '99999999-8888-4777-8666-555555555555',
      clientMeta: { userAgent: 'Desktop/2.0', referrer: 'https://mail.example/resume' },
      disqualifiedByScreenId: 'end-ko',
    });

    const merged = mergeSourceMetadata(JSON.stringify(directFirstSitting), resumedKnockout);

    expect(merged).toEqual({
      sessionHash: hashSessionId('sess-first'),
      distributionId: 'dist-1',
      disqualifiedByScreenId: 'end-ko',
    });
  });

  it('preserves unknown existing keys already stored on the row (forward compatibility)', () => {
    const stored = JSON.stringify({
      ...FIRST_SITTING,
      ipHash: 'first-ip-hash',
      utmSource: 'launch-newsletter',
    });
    const incoming = {
      sessionHash: hashSessionId('sess-second'),
      distributionId: 'dist-1',
      ipHash: 'second-ip-hash',
      utmSource: 'resume-email',
      disqualifiedByScreenId: 'end-ko',
    };

    const merged = mergeSourceMetadata(stored, incoming);

    expect(merged).toEqual({
      ...FIRST_SITTING,
      ipHash: 'first-ip-hash',
      utmSource: 'launch-newsletter',
      disqualifiedByScreenId: 'end-ko',
    });
  });

  it('recovers safely by using incoming metadata when stored SourceMetadata is malformed or non-object JSON', () => {
    const incoming = buildSourceMetadata({
      sessionId: 'sess-first',
      distributionId: 'dist-1',
      disqualifiedByScreenId: 'end-ko',
    });
    const spy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    try {
      expect(mergeSourceMetadata('{not valid json', incoming)).toEqual(incoming);
      expect(spy).toHaveBeenCalled();
    } finally {
      spy.mockRestore();
    }

    expect(mergeSourceMetadata('null', incoming)).toEqual(incoming);
    expect(mergeSourceMetadata('[1,2,3]', incoming)).toEqual(incoming);
    expect(mergeSourceMetadata('"plain-string"', incoming)).toEqual(incoming);
  });

  it('preserves a valid stored object when incoming metadata is not an object', () => {
    expect(mergeSourceMetadata(JSON.stringify(FIRST_SITTING), null)).toEqual(FIRST_SITTING);
    expect(mergeSourceMetadata(JSON.stringify(FIRST_SITTING), ['unexpected'])).toEqual(FIRST_SITTING);
  });
});
