# #372 — Tell the embedding page when a response is submitted (design)

Issue: https://github.com/MemberJunction/bizapps-forms/issues/372 · Branch: `feat/372-embed-submit-postmessage`
(worktree `../bizapps-forms-372`, cut from `origin/next` @ `9407f228`).

## 1. Restated need

The builder's only embed is `<iframe src="/f/:slug">`. The widget announces a sealed response with
the `mjf-submitted` DOM event, but that event lives in the iframe's document. The parent page cannot
see it, so a host app cannot open a
booking calendar, show its own thank-you, or fire analytics after submit.

## 2. Where the code is (verified on `origin/next`)

| Fact | Location |
|---|---|
| Embed snippet is an iframe to `/f/:slug` | `packages/Angular/src/lib/builder/distribution-links.ts` `embedSnippet()` |
| Widget emits `mjf-submitted {responseId}` at the two seal paths, only on phase `done` | `packages/Angular/src/lib/widget/mj-form.component.ts` ~L957, ~L1310, `emitHostEvent()` ~L1518 |
| Host page boot script listens for `mjf-submitted` only to POST `/forget` | `packages/Server/src/respondent-host/host-page.ts` `BOOT_SCRIPT` → `wireResumeEvents` |
| Host page reads every per-request value from escaped `data-*` attributes; the script is a static string | `host-page.ts` `renderRespondentHostPage()` |
| `AllowedOrigins` parse → `EmbedOriginPolicy` (`unrestricted` / `allowlist` / `closed`) | `packages/Entities/src/contracts/allowed-origins.ts` `parseAllowedOrigins()` |
| The same policy already drives `Content-Security-Policy: frame-ancestors` on `/f/:slug` | `RespondentHostMiddleware.ts` ~L564 `frameAncestorsDirective(parseAllowedOrigins(...))` |
| Help text under the snippet | `distribution-manager.component.html` `@case ('embed')` `.dm-note` |

No `postMessage` exists anywhere in `packages/`. No open or closed PR addresses this.

## 3. Why it is not possible today (root cause)

Two things, not one:

1. **No channel.** A DOM event never crosses a browsing-context boundary. The only cross-origin
   channel from a frame to its parent is `window.parent.postMessage`, and nothing calls it.
2. **The host page has no tested place to add one.** `BOOT_SCRIPT` is a static string on purpose
   (no interpolation → no script injection). The cost is that no test ever *runs* it. `resume-boot.ts`
   works around this by holding pure "decision" functions that the script *transcribes by hand* —
   so a drift between the tested function and the shipped script is invisible. Every boot-script
   behaviour, including the one this issue adds, is untested where it actually runs.

## 4. Spread (same weakness elsewhere)

| Where | Same weakness | Disposition |
|---|---|---|
| `mjf-partial-saved`, `mjf-start-over` never reach the parent | no channel | Out of scope per issue; the message contract below is shaped so adding them is one table row. |
| Ending redirect (`this.redirect(url)`) navigates the **iframe**, not the top page | no channel | Log a follow-up issue. Not this PR: changing navigation target is a product decision. |
| Iframe height is fixed (`min-height:600px`); the frame cannot tell the parent its height | no channel | Log a follow-up issue (`mjf-resize`), reusing this PR's message contract. |
| `resume-boot.ts` decisions are transcribed, never executed against the script | untested boot script | **Fixed in this PR** by the boot-script harness (§6.4); the resume tests gain real-execution cases. |

## 5. Gap — which check should have caught it

A test that **executes** `BOOT_SCRIPT` against a fake `window`. The acceptance criteria demand
"tests on the host-page boot script cover listed, unlisted and not-framed", and the repo has no way
to write that test today: `host-page.spec.ts` / `resume-boot.spec.ts` only do substring checks on the
rendered HTML (`toContain("postHost('resume'")`), which prove the words exist, not what they do.

## 6. Design

### 6.1 Reuse first (what exists)

- **`parseAllowedOrigins` + `EmbedOriginPolicy`** (forms-entities) — the one parse of the column.
  Reused as is. The postMessage targets come from the *same* parse that writes `frame-ancestors`, so
  "who may frame" and "who is told" cannot disagree.
- **`data-*` attribute + `escapeAttr` channel** in `host-page.ts` — reused for the new value; nothing
  is interpolated into the script.
- **MJ core** has no reusable frame-to-parent helper. The nearest, `@memberjunction/ng-whiteboard`
  `whiteboard-widget-bridge.ts`, is an Angular-lib-internal inline script that targets `'*'` (its frame
  has an opaque origin, so it cannot name one). We take its *pattern* — a marker field on every
  message, receiver validates — but not its `'*'`, because our frame has a real origin and the
  author has told us the parent's.
- **Widget events** — unchanged. `mjf-submitted` already fires once per seal on phase `done`, which
  is exactly the semantics the issue asks for. No widget change.

### 6.2 Target-origin rule (the `needs-decision` item) — recommendation

**Post only when the distribution authored an allowlist, and only to a listed origin as the exact
`targetOrigin`.** Unrestricted or closed → post nothing.

Why: `targetOrigin` is the browser's delivery check; an exact origin means only that page can read
the message. `'*'` with an unrestricted link would hand the response id to any page that frames a
leaked link. The id alone reveals nothing, but a consumer may turn it into respondent data, so the
default must be closed. Authors who want the event list their site — the same action that already
locks framing to them (#203). The help text says this.

### 6.3 Design it twice — how the frame picks the target

`frame-ancestors` already guarantees the parent is `'self'` or a listed origin. The frame still does
not know *which* listed origin, because cross-origin `parent.location` is unreadable.

| | A. Post to every listed origin | B. Pick the parent when the browser says, else A |
|---|---|---|
| How | `for (o of origins) parent.postMessage(msg, o)` | If `location.ancestorOrigins?.[0]` names the parent: post once to it when listed, post nothing when not (no listed target could match). Loop as in A only when the browser cannot name it — no `ancestorOrigins` (Firefox), or `"null"` for an opaque (sandboxed) parent. A referrer policy does not hide it (measured, Chromium + WebKit, 2026-12-01). |
| Delivery | Exactly one (the browser drops the mismatches) | Exactly one |
| Console | **Measured 2026-12-01:** WebKit logs `Unable to post message to <origin>` as an error per non-matching origin; Chromium logs nothing | Clean in Chromium/WebKit; Firefox has no `ancestorOrigins` and falls back to A |
| Interface cost | none | none — the branch is inside the script |
| Risk | Noise looks like a fault to the host app's developers, and fails our own "no new console error" smoke rule for 2+ origins | `ancestorOrigins` is advisory only; delivery is still enforced by `targetOrigin`, so a wrong pick can only *drop* a message, never leak one |

**Chosen: B.** It costs one guarded branch, keeps the console clean where it can, and its failure
mode is safe. The smoke showed Chromium does not log on a mismatch but WebKit (Safari, a large share
of mobile respondents) does, so B was kept.

### 6.4 Modules and seams

**(1) `embedPermissions(column)` — one deep function in `forms-entities` `allowed-origins.ts`.**

```ts
export interface EmbedPermissions {
  /** CSP header value, or undefined for none (today's frameAncestorsDirective). */
  frameAncestors: string | undefined;
  /** Exact origins the host page may postMessage to. Empty = post nothing. */
  parentMessageOrigins: readonly string[];
}
export function embedPermissions(allowedOriginsColumn: string | null | undefined): EmbedPermissions;
```

Deletion test: without it, the middleware parses once for CSP and again (or differently) for the
message targets — two places deciding what one author setting means. With it, the middleware makes
one call and cannot get the two halves out of step. `frameAncestorsDirective` stays exported (it has
its own tests and callers) and is called *by* `embedPermissions`.

**(2) Host page interface gains one option.** `RespondentHostPageOptions.parentMessageOrigins?:
readonly string[]`, rendered as `data-parent-origins="<escaped JSON array>"` only when non-empty.

**(3) Boot script (static, unchanged rule).** In `wireResumeEvents`' `mjf-submitted` listener, after
the existing `/forget` POST, call `notifyParent(e.detail.responseId)`:

- return if `window.parent === window` (not framed);
- return if the origin list is empty;
- build `{ source: 'mj-forms', type: 'mjf-submitted', slug, responseId }`;
- pick target(s) per §6.3-B; each `postMessage` in its own `try` that logs with context via
  `console.warn('[mj-forms] could not notify the embedding page', err)` — never an empty catch.

**(4) Message contract in `forms-entities`** (`contracts/parent-message.ts`):
`FORMS_PARENT_MESSAGE_SOURCE = 'mj-forms'`, `type FormsSubmittedParentMessage`, and
`isFormsParentMessage(data: unknown): data is FormsParentMessage` — a guard a TypeScript host app can
import for its `message` listener. The boot script cannot import it, so the harness asserts the
script's literal equals the constant (drift caught by a test, not by review).

**(5) Boot-script harness (test-only, `packages/Server/src/respondent-host/__tests__/boot-harness.ts`).**
Extracts the inline `<script>` from `renderRespondentHostPage(...)` output (so it tests what ships)
and runs it in `node:vm` against a small fake: `window` (with `parent`, `location`,
`ancestorOrigins`), `document.getElementById`/`createElement`, an element with real
`addEventListener`/`dispatchEvent`, `customElements.whenDefined`, and a recording `fetch`. One
function: `bootHostPage(options, env) → { emit(event, detail), posted, fetched, warnings }`.
Small interface, the whole script behind it. Built on Node's `EventTarget`, so no new dependency.

### 6.5 What is deliberately not changed

- Widget code and its events. Direct `<mj-form>` embeds (no host page) post nothing — they are
  already in the parent document and get the DOM event.
- `X-Frame-Options`, `frame-ancestors` behaviour: identical output (asserted by the existing spec).
- No migration, no metadata → changeset is `patch` (`.claude/rules/changesets.md`).

## 7. Decision record

2026-12-01 — the maintainer chose §6.2 **allowlist only, exact origin**. `'*'` was rejected: it hands the
response id to any page that frames a leaked link.
