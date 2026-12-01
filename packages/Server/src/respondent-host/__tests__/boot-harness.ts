/**
 * Runs the respondent host page's real boot script against a fake browser, so a test can assert
 * what the script DOES rather than which words it contains.
 *
 * WHY THIS EXISTS. `BOOT_SCRIPT` is a static string on purpose — nothing per-request is spliced into
 * it, so nothing attacker-controlled can be — and that left it untested where it runs: the specs
 * could only check the rendered HTML for substrings, and `resume-boot.ts` kept pure copies of the
 * script's decisions that nothing compared with the script. #372 added the first behaviour whose
 * acceptance criteria demand an executed test (who receives the parent `postMessage`), which is
 * what this harness provides.
 *
 * WHAT IT RUNS. The inline `<script>` and the `#mjf-host` attributes are both read out of
 * `renderRespondentHostPage`'s output, so the test exercises the shipped string and the shipped
 * attribute escaping, not a copy of either.
 *
 * WHAT IT FAKES, AND HOW FAITHFULLY. Only what the script touches: `document.getElementById`,
 * `createElement`, elements with real `EventTarget` dispatch, `customElements`, `fetch`, `location`
 * and `window.parent`. The fake parent models the one browser rule the #372 tests rely on —
 * `postMessage(msg, targetOrigin)` delivers only when `targetOrigin` is `'*'` or the parent's own
 * origin, and the message is structured-cloned on the way. `setTimeout` is recorded, never run:
 * the script's only timer is the 10 s bundle-missing fallback, which these tests do not exercise.
 */
import { runInNewContext } from 'node:vm';

import { renderRespondentHostPage, type RespondentHostPageOptions } from '../host-page';

/** Where the fake page sits. */
export interface BootEnvironment {
  /** Whether the page is inside a frame. `false` makes `window.parent === window`, as a browser does. */
  framed: boolean;
  /** The framing page's origin — what the browser compares a `targetOrigin` against. */
  parentOrigin?: string;
  /** `location.ancestorOrigins[0]`, or omit to model a browser without it (Firefox). */
  ancestorOrigin?: string;
  /** What `POST /f/:slug/resume` answers, when the page boots with a draft. */
  resumeResponse?: { ok: boolean; body: Record<string, string> };
  /** Make every `postMessage` call throw, to prove the failure is logged and contained. */
  postMessageThrows?: boolean;
  /** Make every `fetch` reject, as a network failure does, to prove the script logs it. */
  fetchRejects?: boolean;
  /**
   * `#mjf-host` attributes to set AFTER the rendered ones, for values `renderRespondentHostPage`
   * would never write (a malformed `data-parent-origins`). Tests of the script's own defences only.
   */
  hostAttributes?: Record<string, string>;
}

/** One `fetch` the script made. */
export interface RecordedFetch {
  url: string;
  method: string;
  headers: Record<string, string>;
  /** `RequestInit.credentials` — the resume pointer cookie rides only on `same-origin`. */
  credentials: string | undefined;
  body: unknown;
}

/**
 * One `window.parent.postMessage` call, whether or not the browser would have delivered it. A page
 * that is not framed is its own parent, as in a browser, so a post it makes to itself lands here too.
 */
export interface RecordedPost {
  message: unknown;
  targetOrigin: string;
}

export interface BootedHostPage {
  /** Dispatch a widget event on the mounted `<mj-form>`, then let the script's promises settle. */
  emit(name: string, detail: Record<string, unknown>): Promise<void>;
  /** Attributes the script set on the mounted `<mj-form>`, or `undefined` if it never mounted. */
  mountedAttributes(): Record<string, string> | undefined;
  /** Event types the script subscribed to on the mounted `<mj-form>`. */
  subscribedEvents(): string[];
  /** Text of the error the script painted into the host, if any. */
  errorText(): string | undefined;
  posted: RecordedPost[];
  /** The messages the fake browser actually handed to the parent page. */
  delivered: unknown[];
  fetched: RecordedFetch[];
  warnings: unknown[][];
  /** Delays the script passed to `setTimeout`. Recorded, never run. */
  timers: number[];
  reloads: number;
}

/** Render the page with `options`, boot its script in `env`, and wait until it has mounted. */
export async function bootHostPage(
  options: RespondentHostPageOptions,
  env: BootEnvironment,
): Promise<BootedHostPage> {
  const html = renderRespondentHostPage(options);
  const script = extractInlineScript(html);
  const host = new FakeElement('main');
  for (const [name, value] of Object.entries({ ...readHostAttributes(html), ...env.hostAttributes })) {
    host.setAttribute(name, value);
  }

  const posted: RecordedPost[] = [];
  const delivered: unknown[] = [];
  const fetched: RecordedFetch[] = [];
  const warnings: unknown[][] = [];
  const timers: number[] = [];
  let reloads = 0;

  const fakeParent = {
    postMessage(message: unknown, targetOrigin: string): void {
      posted.push({ message, targetOrigin });
      if (env.postMessageThrows) {
        throw new Error('postMessage refused (test)');
      }
      if (env.framed && (targetOrigin === '*' || targetOrigin === env.parentOrigin)) {
        delivered.push(structuredClone(message));
      }
    },
  };

  const location = {
    search: '',
    hash: '',
    ancestorOrigins: env.ancestorOrigin === undefined ? undefined : arrayLike([env.ancestorOrigin]),
    reload: (): void => {
      reloads += 1;
    },
  };

  const win: Record<string, unknown> = {
    location,
    document: {
      getElementById: (id: string): FakeElement | null => (id === 'mjf-host' ? host : null),
      createElement: (tag: string): FakeElement => new FakeElement(tag),
    },
    customElements: {
      whenDefined: (): Promise<void> => Promise.resolve(),
      get: (): boolean => true,
    },
    fetch: (
      url: string,
      init: { method: string; headers: Record<string, string>; credentials?: string; body?: string },
    ) => {
      fetched.push({
        url,
        method: init.method,
        headers: init.headers,
        credentials: init.credentials,
        body: init.body === undefined ? undefined : JSON.parse(init.body),
      });
      if (env.fetchRejects) {
        return Promise.reject(new TypeError('Failed to fetch (test)'));
      }
      const answer = url.endsWith('/resume') && env.resumeResponse ? env.resumeResponse : { ok: true, body: {} };
      return Promise.resolve({ ok: answer.ok, json: () => Promise.resolve(answer.body) });
    },
    setTimeout: (_callback: () => void, delay: number): number => timers.push(delay),
    console: { warn: (...args: unknown[]) => warnings.push(args), log: () => undefined, error: () => undefined },
    URLSearchParams,
    JSON,
    encodeURIComponent,
  };
  win.window = win;
  // Unframed, `window.parent` is the page itself, and a real window has `postMessage`: recording it
  // here is what lets a test see a script that forgot to check whether it is framed at all.
  win.postMessage = fakeParent.postMessage;
  win.parent = env.framed ? fakeParent : win;

  runInNewContext(script, win, { filename: 'host-page BOOT_SCRIPT' });
  await settle();

  const mounted = (): FakeElement | undefined => host.children.find((c) => c.tagName === 'MJ-FORM');
  return {
    async emit(name, detail) {
      const el = mounted();
      if (!el) {
        throw new Error(`Cannot emit ${name}: the boot script never mounted <mj-form>.`);
      }
      el.dispatchEvent(new CustomEvent(name, { detail, bubbles: true, composed: true }));
      await settle();
    },
    mountedAttributes: () => {
      const el = mounted();
      return el ? Object.fromEntries(el.attributes) : undefined;
    },
    subscribedEvents: () => [...(mounted()?.listened ?? [])],
    errorText: () => host.children.find((c) => c.className === 'mjf-host__error')?.textContent,
    posted,
    delivered,
    fetched,
    warnings,
    timers,
    get reloads() {
      return reloads;
    },
  };
}

/** A DOM element with just the surface the boot script uses, and real event dispatch. */
class FakeElement extends EventTarget {
  public readonly tagName: string;
  public readonly attributes = new Map<string, string>();
  public readonly children: FakeElement[] = [];
  public readonly listened: string[] = [];
  public className = '';
  public textContent = '';

  constructor(tag: string) {
    super();
    this.tagName = tag.toUpperCase();
  }

  public setAttribute(name: string, value: string): void {
    this.attributes.set(name, String(value));
  }

  public getAttribute(name: string): string | null {
    return this.attributes.get(name) ?? null;
  }

  public appendChild(child: FakeElement): void {
    this.children.push(child);
  }

  /** The script only ever clears the host this way; anything else would need a real parser. */
  public set innerHTML(value: string) {
    if (value !== '') {
      throw new Error(`FakeElement only supports clearing innerHTML; got ${JSON.stringify(value)}`);
    }
    this.children.length = 0;
  }

  public override addEventListener(
    type: string,
    listener: EventListenerOrEventListenerObject | null,
    options?: AddEventListenerOptions | boolean,
  ): void {
    this.listened.push(type);
    super.addEventListener(type, listener, options);
  }
}

/** The one inline (non-`src`) script in the page. Throws if the page shape changed. */
function extractInlineScript(html: string): string {
  const inline = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]);
  if (inline.length !== 1) {
    throw new Error(`Expected exactly one inline <script> in the host page, found ${inline.length}.`);
  }
  return inline[0];
}

/** The `#mjf-host` element's attributes, HTML-unescaped the way a browser would read them. */
function readHostAttributes(html: string): Record<string, string> {
  const tag = html.match(/<main\b([^>]*\bid="mjf-host"[^>]*)>/);
  if (!tag) {
    throw new Error('The host page has no <main id="mjf-host"> element.');
  }
  const attrs: Record<string, string> = {};
  for (const m of tag[1].matchAll(/([\w-]+)="([^"]*)"/g)) {
    attrs[m[1]] = unescapeAttr(m[2]);
  }
  return attrs;
}

function unescapeAttr(value: string): string {
  return value.replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
}

function arrayLike(values: string[]): { length: number; [index: number]: string } {
  return Object.assign({ length: values.length }, values);
}

/** Let every promise chain the script started run to completion. */
async function settle(): Promise<void> {
  for (let i = 0; i < 5; i += 1) {
    await new Promise<void>((resolve) => setImmediate(resolve));
  }
}
