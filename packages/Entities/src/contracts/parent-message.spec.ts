/**
 * The message an embedded form posts to the page that frames it (#372).
 *
 * The respondent host page's boot script is a static string and cannot import this module, so it
 * writes the same literals by hand. `boot-script.spec.ts` in forms-server executes that script and
 * runs what it posts through {@link isFormsParentMessage} — the drift check lives there.
 */
import { describe, expect, it } from 'vitest';
import { FORMS_PARENT_MESSAGE_SOURCE, FORMS_SUBMITTED_MESSAGE_TYPE, isFormsParentMessage } from './parent-message';

const good = { source: 'mj-forms', type: 'mjf-submitted', slug: 'share-1', responseId: 'R-1' };

describe('isFormsParentMessage', () => {
  it('names the source a host page filters on', () => {
    expect(FORMS_PARENT_MESSAGE_SOURCE).toBe('mj-forms');
  });

  it('names the submitted type once, for every writer and reader to share', () => {
    expect(FORMS_SUBMITTED_MESSAGE_TYPE).toBe('mjf-submitted');
  });

  it('accepts a submitted message', () => {
    expect(isFormsParentMessage(good)).toBe(true);
  });

  it.each([
    ['null', null],
    ['a string', 'mjf-submitted'],
    ['an array', [good]],
    ['another source', { ...good, source: 'other-widget' }],
    ['an unknown type', { ...good, type: 'mjf-partial-saved' }],
    ['a missing responseId', { source: 'mj-forms', type: 'mjf-submitted', slug: 's' }],
    ['an empty responseId', { ...good, responseId: '' }],
    ['a numeric responseId', { ...good, responseId: 7 }],
    ['an empty slug', { ...good, slug: '' }],
  ])('rejects %s, because a page receives every frame\'s messages on one listener', (_label, data) => {
    expect(isFormsParentMessage(data)).toBe(false);
  });
});
