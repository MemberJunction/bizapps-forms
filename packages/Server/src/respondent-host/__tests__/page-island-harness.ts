/**
 * Runs the MJ Pages island module (`renderPageIslandScript()`) against a fake browser, so a test
 * asserts what the shipped string DOES — the same reasoning as `boot-harness.ts`.
 *
 * HOW THE MODULE IS RUN. It is an ES module with exactly one export, `mount`. Node's `vm` cannot
 * evaluate module syntax without an experimental flag, so the harness drops the one `export` keyword
 * (and refuses to run if there is any other export to drop), runs the result as a strict-mode script,
 * and hands `mount` back. Nothing else about the source is altered.
 *
 * WHAT IT FAKES. Only what the module touches: elements (attributes, `dataset`, children,
 * `isConnected`, real `EventTarget` dispatch), `document.head` / `querySelector` for `tag[attr]`
 * selectors, a `MutationObserver` that reports `childList` changes as a microtask (as a browser
 * does), `window`
 * with `location.origin` and a `message` listener registry, `navigator.sendBeacon`, and an iframe's
 * `contentWindow`. Messages are delivered as the browser would: an event carrying `data`, `origin`
 * and `source`, dispatched on `window`.
 */
import { runInNewContext } from 'node:vm';

import { renderPageIslandScript } from '../page-island';

/** A DOM element with just the surface the island module uses. */
export class FakeElement extends EventTarget {
  public readonly tagName: string;
  public readonly attributes = new Map<string, string>();
  public readonly children: FakeElement[] = [];
  public parent: FakeElement | null = null;
  public className = '';
  public textContent = '';
  public nonce = '';
  /** Set for `<iframe>` only — the identity a message's `source` is compared against. */
  public readonly contentWindow: object | null;
  public readonly dispatched: Event[] = [];

  constructor(
    tag: string,
    public readonly ownerDocument: FakeDocument,
  ) {
    super();
    this.tagName = tag.toUpperCase();
    this.contentWindow = this.tagName === 'IFRAME' ? { frame: true } : null;
  }

  public get dataset(): Record<string, string> {
    const out: Record<string, string> = {};
    for (const [name, value] of this.attributes) {
      if (name.startsWith('data-')) {
        out[name.slice(5).replace(/-([a-z])/g, (_m, c: string) => c.toUpperCase())] = value;
      }
    }
    return out;
  }

  public get firstChild(): FakeElement | null {
    return this.children[0] ?? null;
  }

  public setAttribute(name: string, value: string): void {
    this.attributes.set(name, String(value));
  }

  public getAttribute(name: string): string | null {
    return this.attributes.get(name) ?? null;
  }

  /** True while this element hangs off the document's root, as in a browser. */
  public get isConnected(): boolean {
    let node: FakeElement | null = this;
    while (node) {
      if (node === this.ownerDocument.documentElement) return true;
      node = node.parent;
    }
    return false;
  }

  public appendChild(child: FakeElement): FakeElement {
    child.parent = this;
    this.children.push(child);
    this.ownerDocument.childListChanged(this);
    return child;
  }

  public removeChild(child: FakeElement): FakeElement {
    const i = this.children.indexOf(child);
    if (i === -1) throw new Error('removeChild: not a child');
    this.children.splice(i, 1);
    child.parent = null;
    this.ownerDocument.childListChanged(this);
    return child;
  }

  /** `el.remove()`, the way a page drops a section. */
  public remove(): void {
    this.parent?.removeChild(this);
  }

  public override dispatchEvent(event: Event): boolean {
    this.dispatched.push(event);
    return super.dispatchEvent(event);
  }

  /** This element and every descendant, depth-first. */
  public *walk(): Generator<FakeElement> {
    yield this;
    for (const c of this.children) yield* c.walk();
  }

  /** The first descendant (or self) with this tag. */
  public find(tag: string): FakeElement | undefined {
    return [...this.walk()].find((e) => e.tagName === tag.toUpperCase());
  }
}

/** A `MutationObserver` registration: its callback and the subtree it watches. */
interface ObserverRegistration {
  observer: FakeMutationObserver;
  root: FakeElement;
}

export class FakeDocument {
  public readonly documentElement: FakeElement;
  public readonly head: FakeElement;
  public readonly body: FakeElement;
  /** Live `MutationObserver` registrations — a test reads `.length` to prove the observer stops. */
  public readonly observers: ObserverRegistration[] = [];
  private notifyQueued = false;

  constructor() {
    this.documentElement = new FakeElement('html', this);
    this.head = new FakeElement('head', this);
    this.body = new FakeElement('body', this);
    this.documentElement.appendChild(this.head);
    this.documentElement.appendChild(this.body);
  }

  /** Queue one microtask notifying every observer whose subtree contains `target`. */
  public childListChanged(target: FakeElement): void {
    if (this.notifyQueued || this.observers.length === 0) return;
    this.notifyQueued = true;
    queueMicrotask(() => {
      this.notifyQueued = false;
      for (const reg of [...this.observers]) {
        if ([...reg.root.walk()].includes(target)) reg.observer.callback([]);
      }
    });
  }

  public createElement(tag: string): FakeElement {
    return new FakeElement(tag, this);
  }

  /** `tag[attr]` only — every selector the module uses has that shape. */
  public querySelector(selector: string): FakeElement | null {
    const m = selector.match(/^([a-z-]+)\[([a-z-]+)\]$/);
    if (!m) throw new Error(`FakeDocument.querySelector does not support ${JSON.stringify(selector)}`);
    const [, tag, attr] = m;
    for (const root of [this.head, this.body]) {
      for (const el of root.walk()) {
        if (el.tagName === tag.toUpperCase() && el.attributes.has(attr)) return el;
      }
    }
    return null;
  }
}

/** `MutationObserver`, `childList` + `subtree` only — the one shape the module asks for. */
class FakeMutationObserver {
  constructor(
    public readonly callback: (records: unknown[]) => void,
    private readonly document: FakeDocument,
  ) {}

  public observe(root: FakeElement, options: { childList?: boolean; subtree?: boolean }): void {
    if (!options.childList || !options.subtree) throw new Error('FakeMutationObserver supports childList + subtree only');
    this.document.observers.push({ observer: this, root });
  }

  public disconnect(): void {
    for (let i = this.document.observers.length - 1; i >= 0; i--) {
      if (this.document.observers[i].observer === this) this.document.observers.splice(i, 1);
    }
  }
}

/** `window`, with the `message` listeners counted so a test can prove cleanup. */
class FakeWindow extends EventTarget {
  public readonly messageListeners = new Set<EventListenerOrEventListenerObject>();

  constructor(public readonly location: { origin: string }) {
    super();
  }

  public override addEventListener(type: string, listener: EventListenerOrEventListenerObject | null): void {
    if (type === 'message' && listener) this.messageListeners.add(listener);
    super.addEventListener(type, listener);
  }

  public override removeEventListener(type: string, listener: EventListenerOrEventListenerObject | null): void {
    if (type === 'message' && listener) this.messageListeners.delete(listener);
    super.removeEventListener(type, listener);
  }
}

/** One `navigator.sendBeacon` call, with the blob read back as JSON. */
export interface SentBeacon {
  url: string;
  type: string;
  body: Record<string, unknown>;
}

/** What `mount(el, ctx)` receives as `ctx`: MJ Pages' shape plus the optional extras the module reads. */
export interface IslandContext {
  Kind?: string;
  ID?: string;
  IslandID?: string;
  Key?: string | null;
  ResourceKey?: string;
  Config?: unknown;
  EmitBeacon?: (eventType: string, properties: Record<string, unknown>) => void;
}

type Mount = (el: FakeElement, ctx?: IslandContext) => Promise<() => void>;

export interface LoadedIsland {
  mount: Mount;
  document: FakeDocument;
  window: FakeWindow;
  beacons: SentBeacon[];
  /** A fresh island element, attached to the page body. */
  island(attributes?: Record<string, string>): FakeElement;
  /** Deliver a `message` event on `window`, as a frame's `postMessage` would. */
  post(data: unknown, origin: string, source: object | null): void;
  /** Settle the beacon blobs, which are read asynchronously, and any pending mutation callbacks. */
  flush(): Promise<void>;
}

export interface IslandEnvironment {
  /** The page's own origin. Default `https://site.test`. */
  origin?: string;
  /** Whether `navigator.sendBeacon` exists. Default true. */
  sendBeacon?: boolean;
  /** Whether `MutationObserver` exists. Default true. */
  mutationObserver?: boolean;
}

/** Load the served module into a fresh fake page. Each call is a fresh module instance. */
export function loadIsland(env: IslandEnvironment = {}): LoadedIsland {
  const document = new FakeDocument();
  const window = new FakeWindow({ origin: env.origin ?? 'https://site.test' });
  const pending: Promise<void>[] = [];
  const beacons: SentBeacon[] = [];
  const navigator =
    env.sendBeacon === false
      ? {}
      : {
          sendBeacon(url: string, blob: Blob): boolean {
            pending.push(blob.text().then((t) => void beacons.push({ url, type: blob.type, body: JSON.parse(t) })));
            return true;
          },
        };
  const exportsBox: { mount?: Mount } = {};
  runInNewContext(`"use strict";\n${moduleAsScript(renderPageIslandScript())}\n;__island.mount = mount;`, {
    window,
    document,
    navigator,
    CustomEvent,
    URL,
    Blob,
    MutationObserver:
      env.mutationObserver === false
        ? undefined
        : class extends FakeMutationObserver {
            constructor(callback: (records: unknown[]) => void) {
              super(callback, document);
            }
          },
    __island: exportsBox,
  });
  if (!exportsBox.mount) throw new Error('The island module defined no mount().');
  return {
    mount: exportsBox.mount,
    document,
    window,
    beacons,
    island(attributes = {}) {
      const el = document.createElement('mj-page-island');
      for (const [k, v] of Object.entries(attributes)) el.setAttribute(k, v);
      document.body.appendChild(el);
      return el;
    },
    post(data, origin, source) {
      window.dispatchEvent(Object.assign(new Event('message'), { data, origin, source }));
    },
    async flush() {
      await Promise.all(pending);
      await new Promise<void>((resolve) => setImmediate(resolve));
    },
  };
}

/** Drop the module's single `export` keyword. Throws if the module's export surface changed. */
function moduleAsScript(source: string): string {
  const exports = source.match(/^export\b.*$/gm) ?? [];
  if (exports.length !== 1 || !exports[0].startsWith('export async function mount(')) {
    throw new Error(`Expected exactly one export, \`export async function mount(\`; found ${JSON.stringify(exports)}.`);
  }
  if (/^\s*import\b/m.test(source)) {
    throw new Error('The island module must not import anything: MJ Pages loads it standalone.');
  }
  return source.replace(/^export async function mount\(/m, 'async function mount(');
}
