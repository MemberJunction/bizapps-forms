import { describe, expect, it } from 'vitest';
import {
  DEFAULT_PERSONAL_INVITE_NAME,
  DEFAULT_SHARE_LINK_NAME,
  SLUG_MAX_LENGTH,
  defaultSlugSource,
  isOpenToResponses,
  isProvisionalShareName,
  respondentUrl,
  slugRefusal,
  slugify,
  suffixedSlug,
} from './share-link';

describe('respondentUrl', () => {
  it('joins base + /f/ + slug', () => {
    expect(respondentUrl('spring-survey', 'https://forms.example.com')).toBe('https://forms.example.com/f/spring-survey');
  });

  it('trims trailing slashes on the base', () => {
    expect(respondentUrl('abc', 'https://x.com///')).toBe('https://x.com/f/abc');
  });

  it('keeps a reverse-proxy path prefix on the base', () => {
    expect(respondentUrl('abc', 'https://x.com/api/')).toBe('https://x.com/api/f/abc');
  });

  it('url-encodes the slug', () => {
    expect(respondentUrl('a b', 'https://x.com')).toBe('https://x.com/f/a%20b');
  });
});

describe('slugify', () => {
  const suffix = () => 'abcde';

  it('lowercases and hyphenates', () => {
    expect(slugify('Spring 2026 Member Survey', suffix)).toBe('spring-2026-member-survey');
  });

  it('strips punctuation and collapses separators', () => {
    expect(slugify('Hello, World!!  Now', suffix)).toBe('hello-world-now');
  });

  it('trims leading/trailing hyphens', () => {
    expect(slugify('  --Edge--  ', suffix)).toBe('edge');
  });

  it('falls back to a random token when nothing usable remains', () => {
    expect(slugify('!!!', suffix)).toBe('form-abcde');
  });

  it(`caps length at ${SLUG_MAX_LENGTH} chars`, () => {
    expect(slugify('a'.repeat(100), suffix)).toHaveLength(SLUG_MAX_LENGTH);
  });

  it('never ends in a hyphen when the cap falls on a separator', () => {
    const slug = slugify(`${'a'.repeat(SLUG_MAX_LENGTH - 1)} b`, suffix);
    expect(slug).toBe('a'.repeat(SLUG_MAX_LENGTH - 1));
    expect(slugRefusal(slug)).toBeNull();
  });

  it('always produces a slug its own grammar accepts', () => {
    for (const name of ['Intake — Public link', 'Ünïcödé form', '   ', 'x'.repeat(200), 'a--b']) {
      expect(slugRefusal(slugify(name, suffix))).toBeNull();
    }
  });
});

describe('slugRefusal', () => {
  it('accepts lowercase words joined by single hyphens', () => {
    expect(slugRefusal('spring-2026')).toBeNull();
  });

  it.each([
    ['blank', ''],
    ['upper case', 'Spring'],
    ['a space', 'a b'],
    ['a slash', 'a/b'],
    ['a leading hyphen', '-a'],
    ['a trailing hyphen', 'a-'],
    ['a double hyphen', 'a--b'],
    ['an over-long slug', 'a'.repeat(SLUG_MAX_LENGTH + 1)],
  ])('refuses %s, saying what a slug must be', (_label, slug) => {
    expect(slugRefusal(slug)).toMatch(/lowercase letters and digits/);
  });
});

describe('suffixedSlug', () => {
  it('appends the suffix with a hyphen', () => {
    expect(suffixedSlug('lobby', 'ab12c')).toBe('lobby-ab12c');
  });

  it(`stays within ${SLUG_MAX_LENGTH} characters and inside the grammar, so a suffixed slug is a valid preferred slug too`, () => {
    for (const base of ['a'.repeat(SLUG_MAX_LENGTH), `${'a'.repeat(SLUG_MAX_LENGTH - 7)}-bcdef`, `${'a'.repeat(54)}-b`]) {
      const slug = suffixedSlug(base, 'xyz12');
      expect(slug.length, slug).toBeLessThanOrEqual(SLUG_MAX_LENGTH);
      expect(slugRefusal(slug), slug).toBeNull();
      expect(slug.endsWith('-xyz12')).toBe(true);
    }
  });
});

describe('isOpenToResponses', () => {
  it('is open only when the link is Active AND switched on', () => {
    expect(isOpenToResponses({ Status: 'Active', IsActive: true })).toBe(true);
    expect(isOpenToResponses({ Status: 'Active', IsActive: false })).toBe(false);
    expect(isOpenToResponses({ Status: 'Closed', IsActive: true })).toBe(false);
    expect(isOpenToResponses({ Status: 'Draft', IsActive: true })).toBe(false);
  });
});

describe('isProvisionalShareName', () => {
  it.each([
    DEFAULT_SHARE_LINK_NAME,
    `${DEFAULT_SHARE_LINK_NAME} 2`,
    `${DEFAULT_SHARE_LINK_NAME} 12`,
    '  share LINK  ',
    DEFAULT_PERSONAL_INVITE_NAME,
    `${DEFAULT_PERSONAL_INVITE_NAME} 2`,
    '  PERSONAL invitations 3 ',
  ])('recognises builder placeholder %j as provisional (#344)', (name) => {
    expect(isProvisionalShareName(name)).toBe(true);
  });

  it.each([
    '',
    '   ',
    'Lobby poster',
    'Spring Member Survey!',
    'Intake — Public link',
    'Careers share link',
    'Share link — Careers',
    'Share links',
    'Personal invitations for Board',
  ])('does not treat chosen name %j as provisional', (name) => {
    expect(isProvisionalShareName(name)).toBe(false);
  });
});

describe('defaultSlugSource', () => {
  it('uses the form name when the link name is a provisional placeholder (#344)', () => {
    expect(defaultSlugSource('Share link', 'Software Engineer Application')).toBe('Software Engineer Application');
    expect(defaultSlugSource('Share link 2', 'Software Engineer Application')).toBe('Software Engineer Application');
    expect(defaultSlugSource('Personal invitations', 'Software Engineer Application')).toBe(
      'Software Engineer Application',
    );
  });

  it('keeps an explicit, meaningful link name as the slug source', () => {
    expect(defaultSlugSource('Lobby poster', 'Software Engineer Application')).toBe('Lobby poster');
    expect(defaultSlugSource('Intake — Public link', 'Intake')).toBe('Intake — Public link');
  });
});
