import { describe, it, expect } from 'vitest';
import { FORMS_PARENT_MESSAGE_SOURCE } from '@mj-biz-apps/forms-entities';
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
    const snippet = submitListenerSnippet('https://forms.acme.com/api/');
    expect(snippet).toContain('event.origin !== "https://forms.acme.com"');
  });

  it('filters on the source and type the host page posts', () => {
    const snippet = submitListenerSnippet('https://forms.acme.com');
    expect(snippet).toContain(`m.source === ${JSON.stringify(FORMS_PARENT_MESSAGE_SOURCE)}`);
    expect(snippet).toContain('m.type === "mjf-submitted"');
    expect(snippet).toContain('m.responseId');
  });

  it('is valid JavaScript', () => {
    const snippet = submitListenerSnippet('https://forms.acme.com');
    expect(snippet).toBeDefined();
    expect(() => new Function(snippet ?? '')).not.toThrow();
  });

  it('cannot be broken out of by a quote the URL parser lets into a host', () => {
    // The WHATWG parser keeps ' in a domain: new URL("https://a');alert(1)//.com").origin is
    // "https://a');alert(1)". Only deployment config reaches this, but the author pastes the result
    // into their own page, so the origin is a JSON string literal rather than spliced between quotes.
    const snippet = submitListenerSnippet("https://a');alert(1)//.com");
    expect(snippet).toContain(`event.origin !== ${JSON.stringify("https://a');alert(1)")}`);
    expect(() => new Function(snippet ?? '')).not.toThrow();
  });

  it.each(['', 'forms.acme.com', 'not a url'])('builds nothing from a base that is not an absolute URL (%j)', (base) => {
    // The link built from the same base would be broken too; the panel shows no example rather than
    // one that checks the wrong origin.
    expect(submitListenerSnippet(base)).toBeUndefined();
  });
});
