import { describe, it, expect } from 'vitest';
import { FORMS_PARENT_MESSAGE_SOURCE, FORMS_SUBMITTED_MESSAGE_TYPE } from '@mj-biz-apps/forms-entities';
import { publicUrl, redeemUrl, shareUrl, embedSnippet, submitListenerSnippet } from './distribution-links';

describe('publicUrl', () => {
  it('joins base + /f/ + slug', () => {
    expect(publicUrl('spring-survey', 'https://forms.example.com')).toBe(
      'https://forms.example.com/f/spring-survey',
    );
  });

  it('trims trailing slashes on the base', () => {
    expect(publicUrl('abc', 'https://x.com///')).toBe('https://x.com/f/abc');
  });

  it('url-encodes the slug', () => {
    expect(publicUrl('a b', 'https://x.com')).toBe('https://x.com/f/a%20b');
  });
});

describe('redeemUrl', () => {
  it('builds the magic-link redeem path carrying the token', () => {
    expect(redeemUrl('mj_ml_abc123', 'https://forms.example.com')).toBe(
      'https://forms.example.com/magic-link/redeem?token=mj_ml_abc123',
    );
  });

  it('trims trailing slashes and url-encodes the token', () => {
    expect(redeemUrl('a/b c', 'https://x.com//')).toBe(
      'https://x.com/magic-link/redeem?token=a%2Fb%20c',
    );
  });
});

describe('shareUrl', () => {
  it('always uses the /f/:slug host page (which redeems server-side), never the raw redeem URL', () => {
    expect(shareUrl('spring', 'https://x.com')).toBe('https://x.com/f/spring');
  });

  it('url-encodes the slug', () => {
    expect(shareUrl('a b', 'https://x.com')).toBe('https://x.com/f/a%20b');
  });
});

describe('embedSnippet', () => {
  it('produces an iframe pointing at the /f/:slug public URL', () => {
    const snippet = embedSnippet('s1', 'https://x.com');
    expect(snippet).toContain('<iframe');
    expect(snippet).toContain('src="https://x.com/f/s1"');
    expect(snippet).toContain('width:100%');
  });
});

describe('submitListenerSnippet (#372)', () => {
  it('checks the sender is this form\'s own origin, not the page path it was built from', () => {
    const snippet = submitListenerSnippet('s1', 'https://forms.acme.com/api/');
    expect(snippet).toContain('event.origin !== "https://forms.acme.com"');
  });

  it('filters on the source, the type and THIS link, so two forms on one page stay apart', () => {
    const snippet = submitListenerSnippet('s1', 'https://forms.acme.com');
    expect(snippet).toContain(`m.source !== ${JSON.stringify(FORMS_PARENT_MESSAGE_SOURCE)}`);
    expect(snippet).toContain(`m.type !== ${JSON.stringify(FORMS_SUBMITTED_MESSAGE_TYPE)}`);
    expect(snippet).toContain('m.slug !== "s1"');
    expect(snippet).toContain('m.responseId');
  });

  it('warns that a screened-out respondent is submitted too', () => {
    expect(submitListenerSnippet('s1', 'https://forms.acme.com')).toMatch(/screened out/);
  });

  it('runs, and reacts to exactly the messages it should', () => {
    const snippet = submitListenerSnippet('s1', 'https://forms.acme.com') ?? '';
    // Execute the copied script against a fake window and count what reaches the handler body.
    const seen: unknown[] = [];
    let handler: ((e: { origin: string; data: unknown }) => void) | undefined;
    const fakeWindow = { addEventListener: (_t: string, h: typeof handler) => (handler = h) };
    new Function('window', 'onSubmitted', snippet.replace('// A response was submitted', 'onSubmitted(m);//'))(
      fakeWindow,
      (m: unknown) => seen.push(m),
    );
    const msg = { source: 'mj-forms', type: 'mjf-submitted', slug: 's1', responseId: 'R-1' };
    handler?.({ origin: 'https://forms.acme.com', data: msg });
    handler?.({ origin: 'https://evil.example', data: msg });
    handler?.({ origin: 'https://forms.acme.com', data: { ...msg, slug: 'other-form' } });
    handler?.({ origin: 'https://forms.acme.com', data: 'noise' });
    expect(seen).toEqual([msg]);
  });

  it('writes the slug as a JSON literal too', () => {
    expect(submitListenerSnippet(`a"b`, 'https://forms.acme.com')).toContain('m.slug !== "a\\"b"');
  });

  it.each([
    ['', 'empty'],
    ['forms.acme.com', 'no scheme'],
    ['not a url', 'not a URL'],
    ['ftp://forms.acme.com', 'not http(s)'],
    ['wss://forms.acme.com', 'not http(s)'],
    ["https://a');alert(1)//.com", 'a host no browser could report'],
  ])('builds nothing from %j (%s)', (base) => {
    // The iframe document can only come from an http(s) origin a browser can name; anything else
    // would produce an example whose event.origin check never matches.
    expect(submitListenerSnippet('s1', base)).toBeUndefined();
  });
});
