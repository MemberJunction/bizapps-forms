import { afterEach, describe, expect, it } from 'vitest';
import { renderRespondentHostPage, renderRespondentHostErrorPage, escapeHtml, escapeAttr } from '../host-page';
import { getRespondentHostConfig, resetRespondentHostConfigForTests } from '../config';

afterEach(() => {
  delete process.env.FORMS_RESPONDENT_HOST_ENABLED;
  delete process.env.FORMS_GRAPHQL_URL;
  delete process.env.FORMS_WIDGET_BUNDLE_URL;
  delete process.env.MJAPI_PUBLIC_URL;
  delete process.env.GRAPHQL_ROOT_PATH;
  delete process.env.FORMS_MAGICLINK_REDEEM_URL;
  resetRespondentHostConfigForTests();
});

describe('renderRespondentHostPage', () => {
  const html = () =>
    renderRespondentHostPage({
      graphqlUrl: 'http://localhost:4121/',
      widgetBundleUrl: '/forms/widget/mj-form.js',
    });

  it('is shell-free, self-contained HTML (no Explorer markup)', () => {
    const out = html();
    expect(out.startsWith('<!doctype html>')).toBe(true);
    expect(out).toContain('<mj-form');
    expect(out).not.toMatch(/app-root|explorer/i);
  });

  it('is mobile-first (responsive viewport meta)', () => {
    expect(html()).toContain('width=device-width, initial-scale=1');
  });

  it('marks a personal-link page so it wires no same-device resume pointer', () => {
    const personal = renderRespondentHostPage({ graphqlUrl: 'http://localhost:4121/', widgetBundleUrl: '/w.js', personalLink: true });
    expect(personal).toContain('data-personal-link="1"');
    expect(html()).not.toContain('data-personal-link="1"');
    // The boot script reads the flag and returns before wiring /remember.
    expect(personal).toMatch(/if \(PERSONAL_LINK\) \{[\s\S]*?return;[\s\S]*?\}[\s\S]*?postHost\('remember'/);
  });

  it('keeps the page out of search indexes', () => {
    expect(html()).toContain('name="robots" content="noindex"');
  });

  // A distribution link is pasted into Slack / Teams / email / SMS, and every one of those builds
  // its preview card from og:title / og:description without running any script. So the identity
  // must be in the server-rendered <head>, not set later by the widget (bizapps-forms#120).
  describe('link identity (title + Open Graph)', () => {
    const identified = () =>
      renderRespondentHostPage({
        graphqlUrl: 'http://localhost:4121/',
        widgetBundleUrl: '/forms/widget/mj-form.js',
        pageTitle: 'Customer Satisfaction Survey',
        pageDescription: 'Tell us how we did. Takes two minutes.',
      });

    it('puts the form name in the tab title AND og:title', () => {
      const out = identified();
      expect(out).toContain('<title>Customer Satisfaction Survey</title>');
      expect(out).toContain('<meta property="og:title" content="Customer Satisfaction Survey" />');
    });

    it('emits og:description and a plain description from the form description', () => {
      const out = identified();
      expect(out).toContain('<meta property="og:description" content="Tell us how we did. Takes two minutes." />');
      expect(out).toContain('<meta name="description" content="Tell us how we did. Takes two minutes." />');
    });

    it('still emits og:title, but no description tags, for a form with no description', () => {
      const out = renderRespondentHostPage({
        graphqlUrl: 'http://localhost:4121/',
        widgetBundleUrl: '/forms/widget/mj-form.js',
        pageTitle: 'Untitled Survey',
      });
      expect(out).toContain('<meta property="og:title" content="Untitled Survey" />');
      expect(out).not.toContain('og:description');
      expect(out).not.toContain('name="description"');
    });

    it('keeps noindex alongside the Open Graph tags (unfurlers are not search indexes)', () => {
      expect(identified()).toContain('name="robots" content="noindex"');
    });

    it('escapes an author-controlled name and description in the meta attributes (XSS regression)', () => {
      const out = renderRespondentHostPage({
        graphqlUrl: 'http://localhost:4121/',
        widgetBundleUrl: '/forms/widget/mj-form.js',
        pageTitle: '"><script>alert(1)</script>',
        pageDescription: 'a"b<c>&d',
      });
      expect(out).not.toContain('"><script>alert(1)');
      expect(out).toContain('content="&quot;&gt;&lt;script&gt;alert(1)&lt;/script&gt;"');
      expect(out).toContain('content="a&quot;b&lt;c&gt;&amp;d"');
    });
  });

  it('reads both the query string and the fragment for slug + token', () => {
    const out = html();
    expect(out).toContain('window.location.search');
    expect(out).toContain('window.location.hash');
    expect(out).toContain("readParam('slug')");
    expect(out).toContain("readParam('token')");
  });

  it('passes the path-supplied slug via an escaped data-* attribute (not the script)', () => {
    const out = renderRespondentHostPage({
      graphqlUrl: 'http://localhost:4121/',
      widgetBundleUrl: '/forms/widget/mj-form.js',
      defaultSlug: 'customer-survey',
    });
    expect(out).toContain('data-default-slug="customer-survey"');
    // The boot script reads config from the host element, never via interpolation.
    expect(out).toContain("getAttribute('data-default-slug')");
    expect(out).toContain("getAttribute('data-graphql-url')");
  });

  it('neutralizes a </script> breakout in the slug (XSS regression)', () => {
    const out = renderRespondentHostPage({
      graphqlUrl: 'http://localhost:4121/',
      widgetBundleUrl: '/forms/widget/mj-form.js',
      defaultSlug: '</script><script>alert(document.cookie)</script>',
    });
    expect(out).not.toContain('</script><script>alert');
    expect(out).toContain('&lt;/script&gt;&lt;script&gt;alert');
  });

  it('neutralizes a </script> breakout in the graphql url (XSS regression)', () => {
    const out = renderRespondentHostPage({
      graphqlUrl: '</script><script>alert(1)</script>',
      widgetBundleUrl: '/forms/widget/mj-form.js',
    });
    expect(out).not.toContain('</script><script>alert(1)');
    expect(out).toContain('&lt;/script&gt;&lt;script&gt;alert(1)');
  });

  it('uses only defined --mj-* design tokens for color and typography (no hardcoded color outside fallbacks)', () => {
    const out = html();
    // Every color/font value must come through a defined MJ var(--mj-*, fallback) (#308).
    expect(out).toContain('var(--mj-bg-page,');
    expect(out).toContain('var(--mj-text-primary,');
    expect(out).toContain('var(--mj-font-family,');
    expect(out).toContain('var(--mj-status-error-text,');
    expect(out).not.toMatch(/var\(\s*--mj-(?:bg|text|font-body|error)\s*[,)]/);
  });

  it('bakes in the GraphQL endpoint and the widget bundle url', () => {
    const out = renderRespondentHostPage({
      graphqlUrl: 'https://api.example.com/graphql',
      widgetBundleUrl: 'https://cdn.example.com/mj-form.js',
    });
    expect(out).toContain('https://api.example.com/graphql');
    expect(out).toContain('src="https://cdn.example.com/mj-form.js"');
  });

  it('escapes the bundle url to prevent attribute breakout', () => {
    const out = renderRespondentHostPage({
      graphqlUrl: 'http://x/',
      widgetBundleUrl: '"><script>alert(1)</script>',
    });
    expect(out).not.toContain('"><script>alert(1)');
    expect(out).toContain('&quot;&gt;&lt;script&gt;');
  });

  it('bakes a server-redeemed token into an escaped data-token attribute', () => {
    const out = renderRespondentHostPage({
      graphqlUrl: 'http://localhost:4121/',
      widgetBundleUrl: '/forms/widget/mj-form.js',
      defaultSlug: 'customer-survey',
      token: 'header.payload.sig',
    });
    expect(out).toContain('data-token="header.payload.sig"');
    // The boot script reads it from the host element and prefers it over the URL token.
    expect(out).toContain("getAttribute('data-token')");
    expect(out).toContain("SERVER_TOKEN || readParam('token')");
  });

  it('omits the data-token attribute entirely when no token is supplied', () => {
    expect(html()).not.toContain('data-token=');
  });

  it('forwards the Turnstile site key to <mj-form> via an escaped data-* attribute', () => {
    const out = renderRespondentHostPage({
      graphqlUrl: 'http://localhost:4121/',
      widgetBundleUrl: '/forms/widget/mj-form.js',
      defaultSlug: 'customer-survey',
      turnstileSiteKey: '0x4AAAAAADuC2gEeDWckbQ5O',
    });
    expect(out).toContain('data-turnstile-site-key="0x4AAAAAADuC2gEeDWckbQ5O"');
    expect(out).toContain("getAttribute('data-turnstile-site-key')");
    expect(out).toContain("el.setAttribute('turnstile-site-key', TURNSTILE_SITE_KEY)");
  });

  it('omits the site-key attribute entirely when Turnstile is not configured', () => {
    expect(html()).not.toContain('data-turnstile-site-key=');
  });

  it('escapes a server-injected token to prevent attribute breakout (XSS regression)', () => {
    const out = renderRespondentHostPage({
      graphqlUrl: 'http://localhost:4121/',
      widgetBundleUrl: '/forms/widget/mj-form.js',
      token: '"><script>alert(1)</script>',
    });
    expect(out).not.toContain('"><script>alert(1)');
    expect(out).toContain('data-token="&quot;&gt;&lt;script&gt;');
  });
});

describe('renderRespondentHostErrorPage', () => {
  it('renders a shell-free, self-contained error page with the message', () => {
    const out = renderRespondentHostErrorPage({ message: 'This form was not found.' });
    expect(out.startsWith('<!doctype html>')).toBe(true);
    expect(out).toContain('This form was not found.');
    expect(out).toContain('class="mjf-host__error"');
    expect(out).toContain('role="alert"');
    expect(out).not.toContain('<mj-form');
    expect(out).not.toContain('<script');
  });

  it('keeps the error page out of search indexes and uses defined --mj-* tokens', () => {
    const out = renderRespondentHostErrorPage({ message: 'closed' });
    expect(out).toContain('name="robots" content="noindex"');
    expect(out).toContain('var(--mj-status-error-text,');
    expect(out).not.toMatch(/var\(\s*--mj-error\s*[,)]/);
  });

  it('escapes an HTML-bearing error message (XSS regression)', () => {
    const out = renderRespondentHostErrorPage({ message: '<img src=x onerror=alert(1)>' });
    expect(out).not.toContain('<img src=x');
    expect(out).toContain('&lt;img src=x onerror=alert(1)&gt;');
  });
});

describe('escape helpers', () => {
  it('escapes HTML special characters', () => {
    expect(escapeHtml('<b>&</b>')).toBe('&lt;b&gt;&amp;&lt;/b&gt;');
  });
  it('escapes quotes for attributes', () => {
    expect(escapeAttr('a"b')).toBe('a&quot;b');
  });
});

describe('getRespondentHostConfig', () => {
  it('is enabled by default', () => {
    expect(getRespondentHostConfig().enabled).toBe(true);
  });

  it('can be disabled via env', () => {
    process.env.FORMS_RESPONDENT_HOST_ENABLED = 'false';
    resetRespondentHostConfigForTests();
    expect(getRespondentHostConfig().enabled).toBe(false);
  });

  it('derives the graphql url from MJAPI_PUBLIC_URL when not explicit', () => {
    process.env.MJAPI_PUBLIC_URL = 'http://localhost:4121';
    resetRespondentHostConfigForTests();
    expect(getRespondentHostConfig().graphqlUrl).toBe('http://localhost:4121');
  });

  // #238: this used to be 'http://localhost:4121' — a dev port handed to every respondent's browser
  // on any host that had not set MJAPI_PUBLIC_URL. Unset now means "not configured"; the route
  // addresses the request's own origin instead (`getGraphqlUrlForRequest`).
  it('leaves the graphql url unset when neither FORMS_GRAPHQL_URL nor MJAPI_PUBLIC_URL is set', () => {
    delete process.env.MJAPI_PUBLIC_URL;
    delete process.env.FORMS_GRAPHQL_URL;
    resetRespondentHostConfigForTests();
    expect(getRespondentHostConfig().graphqlUrl).toBeUndefined();
  });

  it('honors an explicit FORMS_GRAPHQL_URL', () => {
    process.env.FORMS_GRAPHQL_URL = 'https://api.example.com/graphql';
    resetRespondentHostConfigForTests();
    expect(getRespondentHostConfig().graphqlUrl).toBe('https://api.example.com/graphql');
  });

  it('composes a non-root graphql path', () => {
    process.env.MJAPI_PUBLIC_URL = 'http://localhost:4121';
    process.env.GRAPHQL_ROOT_PATH = '/graphql';
    resetRespondentHostConfigForTests();
    expect(getRespondentHostConfig().graphqlUrl).toBe('http://localhost:4121/graphql');
  });

  it('defaults the widget bundle url', () => {
    expect(getRespondentHostConfig().widgetBundleUrl).toBe('/forms/widget/mj-form.js');
  });

  // CHANGED DELIBERATELY (gauntlet #207, F2). These two used to assert that the redeem URL is
  // derived from MJAPI_PUBLIC_URL — which is the defect, not the contract. That variable is the
  // PUBLIC origin and has to stay so, because `graphqlUrl` comes from it and is handed to the
  // respondent's browser; addressing the server-side redeem there sent a process-local call out
  // through the deployment's proxy and back in, and the proxy appended MJAPI's own egress to the
  // X-Forwarded-For the door had just set, so core read the egress instead of the respondent. The
  // redeem now goes to loopback on this host's own port, where no hop can be appended. Full
  // reasoning and the rest of the contract live in `config.spec.ts`.
  it('does NOT derive the redeem url from the public origin', () => {
    process.env.MJAPI_PUBLIC_URL = 'https://forms.example.com';
    resetRespondentHostConfigForTests();
    expect(getRespondentHostConfig().magicLinkRedeemUrl).not.toContain('forms.example.com');
  });

  it('defaults the redeem url to loopback on this host’s own port', () => {
    process.env.GRAPHQL_PORT = '4121';
    resetRespondentHostConfigForTests();
    expect(getRespondentHostConfig().magicLinkRedeemUrl).toBe('http://127.0.0.1:4121/magic-link/redeem');
  });

  it('honors an explicit FORMS_MAGICLINK_REDEEM_URL', () => {
    process.env.FORMS_MAGICLINK_REDEEM_URL = 'https://api.example.com/ml/redeem';
    resetRespondentHostConfigForTests();
    expect(getRespondentHostConfig().magicLinkRedeemUrl).toBe('https://api.example.com/ml/redeem');
  });
});

describe('renderRespondentHostPage — parent message origins (#372)', () => {
  const base = { graphqlUrl: 'https://api.test/graphql', widgetBundleUrl: '/w.js', defaultSlug: 'share-1' };

  it('stamps the origins as an escaped JSON attribute', () => {
    const html = renderRespondentHostPage({ ...base, parentMessageOrigins: ['https://a.example', 'https://b.example'] });
    expect(html).toContain('data-parent-origins="[&quot;https://a.example&quot;,&quot;https://b.example&quot;]"');
  });

  it.each([[undefined], [[]]])('stamps nothing when there are no origins (%j)', (parentMessageOrigins) => {
    const html = renderRespondentHostPage({ ...base, parentMessageOrigins });
    expect(html).not.toContain('data-parent-origins=');
  });

  it('cannot be broken out of, whatever an origin string holds', () => {
    // Origins reaching here passed the authoring grammar, so this cannot happen through the
    // product. The attribute is escaped anyway, like every other per-request value on the page.
    const html = renderRespondentHostPage({ ...base, parentMessageOrigins: ['"><script>alert(1)</script>'] });
    expect(html).not.toContain('<script>alert(1)');
  });
});
