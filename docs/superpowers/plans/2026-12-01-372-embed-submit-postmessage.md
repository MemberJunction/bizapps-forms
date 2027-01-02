# #372 — Embedded form tells its parent page on submit: implementation plan

Design: [`../specs/2026-12-01-372-embed-submit-postmessage-design.md`](../specs/2026-12-01-372-embed-submit-postmessage-design.md)
Worktree: `<worktree-root>` · Branch: `feat/372-embed-submit-postmessage` (from `origin/next`).
Notes file (keep updated as you go): `docs/superpowers/plans/2026-12-01-372-notes.md` — findings, commands run, outputs, anything not verified.

**Decision (2026-12-01):** target origin = allowlist only, exact origin (design §6.2, §7). Not blocked.

---

## Working rules (apply to every task)

**Investigate**
1. Understand — restate the change before each task. If something important is unclear, ask the maintainer first.
2. Locate — name the files and config involved (design §2 is the starting map; re-check, don't trust it).
3. History — `git log -p` the touched files; check open PRs/issues so the work is not already done.
4. Reproduce — every behaviour starts as a **failing test** (red first, `superpowers:test-driven-development`).
5. Root cause — state *why*, with evidence (design §3).
6. Spread — look for the same weakness elsewhere (design §4); fix inside the blast radius, file issues for the rest.
7. Gap — say which check should have caught it (design §5) and add it.

**Build**
8. Reuse first — MJ core / forms-entities before new code; say what you found (design §6.1).
9. Fix the root cause everywhere found; prefer a change that makes the class of bug impossible (the harness).
10. Make the red tests pass, add the missing check, run the **full** suite.

**Smoke test**
11. Run the real app locally (never prod). Use it like a user: the new flow and the flows around it, at phone / tablet / desktop widths.
12. Watch API responses and server logs (and the browser console). Any new error fails the smoke → back to step 8.

**Ship**
13. Review your own diff as a strict reviewer, then open a PR into `next` per repo rules, with root cause, evidence, changes and smoke results.

**Repo + personal rules that bite here**
- No `any`, no lazy `unknown`; no cross-package re-exports; static imports only.
- Never swallow errors: every `catch` logs or returns a failure **with context**. Guard clauses first.
- Command–query separation: `embedPermissions` / `isFormsParentMessage` are pure; the boot script's `notifyParent` is the only side effect.
- Comments carry the non-obvious *why*; update any stale comment you pass (e.g. `host-page.ts` header, `BOOT_SCRIPT` doc, `resume-boot.ts` "nothing inside it can be imported and tested").
- Refactor and behaviour change in **separate commits** (Task 2 is pure refactor + test infra; Tasks 3–5 change behaviour).
- Respondent-widget UI: no `fa-*` icons, `--mj-*` tokens only. (No widget UI change is planned.)
- `pnpm install` only at the mj-dev root. Copy `.env` into the worktree before any DB/server command. Kill processes by PID/port, never `pkill` by name.
- Agents may commit and push the feature branch and open the PR; **never merge, approve or enable auto-merge**. Verify `git branch -vv` tracks `origin/feat/372-embed-submit-postmessage` before push.
- Changeset level: `patch` (no migration, no metadata).

---

## Task 0 — Workspace

- [ ] `cp ../bizapps-forms/.env .` in the worktree.
- [ ] Build deps the Server tests need: `pnpm turbo run build --filter=@mj-biz-apps/forms-entities --filter=@mj-biz-apps/forms-core-entities-server`.
- [ ] Baseline: `cd packages/Server && pnpm test` and `cd packages/Entities && pnpm test` → record pass counts in the notes file.

## Task 1 — Message contract (forms-entities) — behaviour: new pure module

Files: `packages/Entities/src/contracts/parent-message.ts` (+ `.spec.ts`), export from the package's contracts index.

- [ ] Red: spec for `isFormsParentMessage` — accepts `{source:'mj-forms', type:'mjf-submitted', slug, responseId}` with non-empty strings; rejects null, arrays, wrong `source`, unknown `type`, missing/empty `responseId`, extra-typed fields.
- [ ] Green:
  ```ts
  export const FORMS_PARENT_MESSAGE_SOURCE = 'mj-forms';
  export interface FormsSubmittedParentMessage {
    source: typeof FORMS_PARENT_MESSAGE_SOURCE; type: 'mjf-submitted'; slug: string; responseId: string;
  }
  export type FormsParentMessage = FormsSubmittedParentMessage; // union grows with mjf-resize etc.
  export function isFormsParentMessage(data: unknown): data is FormsParentMessage;
  ```
  (`unknown` is the honest type of `MessageEvent.data` at a type guard — not a lazy escape.)
- [ ] Commit: `feat(entities): typed parent-page message contract for embedded forms (#372)`.

## Task 2 — Boot-script harness (test infra, no behaviour change) — **the missing check**

Files: `packages/Server/src/respondent-host/__tests__/boot-harness.ts`, `__tests__/boot-script.spec.ts`.

- [ ] Write `bootHostPage(options: RespondentHostPageOptions, env: { framed: boolean; ancestorOrigin?: string })`:
  - render with `renderRespondentHostPage(options)`, extract the inline (non-`src`) `<script>` body — fail loudly if not exactly one;
  - run it with `vm.runInNewContext` over a fake `window`/`document` built on Node `EventTarget`; `customElements.whenDefined` resolves at once; `fetch` records calls and resolves `{ok:true,json:()=>({})}`;
  - `window.parent` is the same object when `framed:false`, else a fake with a recording `postMessage(msg, target)` that **delivers only when `target === parentOrigin`** (mirrors the browser);
  - returns `{ emit(name, detail), posted, delivered, fetched, warnings, flush() }`.
- [ ] Characterisation tests of today's script, all passing against unchanged code: mounts `<mj-form>` with `slug`/`api-url`/`token`; `mjf-partial-saved` POSTs `/f/<slug>/remember` with `x-session-id`; `mjf-submitted` POSTs `/forget`; `mjf-start-over` POSTs `/forget` then reloads; `hasDraft` POSTs `/resume` before mounting.
- [ ] Replace the substring-only checks in `resume-boot.spec.ts` that these now cover (keep `resumeNoticeFor`); add one test that `RESUME_WIDGET_EVENTS` equals the events the harness sees subscribed — the transcription drift is now caught. Update the stale "nothing inside it can be imported and tested" comment in `resume-boot.ts`.
- [ ] Full Server suite green. Commit (refactor/test-only): `test(respondent-host): execute the host-page boot script in tests (#372)`.

## Task 3 — `embedPermissions` (forms-entities)

File: `packages/Entities/src/contracts/allowed-origins.ts` (+ spec).

- [ ] Red: `embedPermissions(null|''|'[]')` → `{frameAncestors: undefined, parentMessageOrigins: []}`; allowlist → CSP unchanged from `frameAncestorsDirective` and `parentMessageOrigins` = normalised list; closed → `'none'` CSP and `[]`.
- [ ] Green: compose `parseAllowedOrigins` + `frameAncestorsDirective`; return frozen arrays. Doc comment states the one rule: "who may frame" and "who is told" come from one parse.
- [ ] Commit: `feat(entities): embedPermissions — one parse for framing and parent messages (#372)`.

## Task 4 — Host page posts to the parent

Files: `host-page.ts`, `RespondentHostMiddleware.ts`, specs.

- [ ] Red (harness, `boot-script.spec.ts`):
  - **listed**: framed, `parentMessageOrigins:['https://a.test']`, parent `https://a.test` → exactly one delivered `{source:'mj-forms',type:'mjf-submitted',slug,responseId}`; `source` literal equals `FORMS_PARENT_MESSAGE_SOURCE`;
  - **two listed, ancestorOrigins known**: one `postMessage` call, to the listed parent;
  - **two listed, no ancestorOrigins (Firefox)**: posts to each, exactly one delivered;
  - **ancestorOrigin not listed / `"null"`**: falls back to the loop; still ≤1 delivered;
  - **unlisted parent**: zero delivered;
  - **unrestricted / closed** (no attribute): zero `postMessage` calls;
  - **not framed**: zero calls;
  - **postMessage throws**: one `warnings` entry with context, `/forget` still sent;
  - `mjf-partial-saved` / `mjf-start-over` → zero calls (out of scope).
- [ ] Red (render): `data-parent-origins` present + escaped only when non-empty; an origin containing `"` / `<` cannot break out (guard test).
- [ ] Red (middleware spec): allowlist distribution → page carries the attribute **and** the CSP header is byte-identical to today.
- [ ] Green: add `parentMessageOrigins` option; boot script reads `JSON.parse(host.getAttribute('data-parent-origins') || '[]')` inside a `try` that warns with context and treats bad JSON as empty (fail closed); add `notifyParent`; middleware swaps `frameAncestorsDirective(parseAllowedOrigins(..))` for one `embedPermissions(..)` call.
- [ ] Update `host-page.ts` header + `BOOT_SCRIPT` doc comment.
- [ ] Commit: `feat(respondent-host): tell an allowed embedding page when a response is sealed (#372)`.

## Task 5 — Builder help text

Files: `distribution-manager.component.html` (+ `.ts` if a computed hint is needed), `distribution-links.ts` doc comment.

- [ ] Under the snippet: one short note — "Want to know when someone submits? Add your site below, then listen for a `message` event whose `data.source` is `mj-forms` and `data.type` is `mjf-submitted`." plus a 4-line copyable listener example that checks `event.origin`. Explorer surface → Font Awesome allowed; tokens only.
- [ ] Angular gates: `pnpm test`, **and** typecheck + `ngc` (the suite never compiles the builder component).
- [ ] Commit: `feat(builder): explain how an embedding page hears about a submit (#372)`.

## Task 6 — Spread follow-ups (file, don't fix)

- [ ] Issue: ending redirect navigates the iframe, not the top page.
- [ ] Issue: embedded form height is fixed; add `mjf-resize` on the same contract.
- [ ] Record both URLs in the notes file and the PR.

## Task 7 — Full verification

- [ ] `pnpm run build` (turbo; use `--filter` if the parent workspace build trips) and every package's `pnpm test`; Angular typecheck + ngc; `npm run lint:distribution`; `scripts/check-paths-touched.mjs` sanity. Record counts vs Task 0 baseline.

## Task 8 — Smoke test (real app, never prod)

Setup: branch MJAPI harness on **:4131** with `MJAPI_PUBLIC_URL=http://localhost:4131` (not the maintainer's :4121); Forms bundle built from the worktree; DB = the maintainer's `MJ_ATS_Dev` or a throwaway copy. Ask the maintainer before staging any `forms-ng` dist into the main checkout.

- [ ] Fixture: one published form, two distributions — A with `AllowedOrigins=["http://localhost:8917","http://127.0.0.1:8918"]`, B unrestricted.
- [ ] Two static parent pages (`python3 -m http.server 8917` / `8918`, plus `8919` unlisted) each framing `/f/<slug>` and logging every `message` event to the page and console.
- [ ] Playwright (one browser, exclusive): Chromium **and** WebKit (`playwright-core`, iPhone profile); widths 375, 768, 1280.
  - A on 8917: submit → exactly one message, correct shape; resubmit after reload → one more.
  - A on 8919: frame refused by CSP (unchanged behaviour) → nothing.
  - B on 8917: submit → **no** message.
  - `/f/<slug>` opened top-level: submit works, no message, no console error.
  - Around-flows: partial save + reload resume, start-over, a failed submit (kill network) → no message in each. A Disqualified ending → ONE message: a screened-out response is sealed, the widget fires `mjf-submitted` (pinned by `disqualification.spec.ts`), so the parent is told. (Corrected after review; the first version of this line said "no message".)
  - Measure the Chromium console for the §6.3 "target origin does not match" error with two listed origins; if B is clean, keep it; record the result.
- [ ] Capture GraphQL responses + MJAPI log during each run; grep log for `Error|not found in metadata`. Any new error → back to Task 3/4.
- [ ] Give the maintainer the run steps (he runs the smoke too); tear down: kill by PID, delete fixture rows or the throwaway DB.

## Task 9 — Review and ship

- [ ] Self-review the diff (`/code-review` since `origin/next`), then the 30-second pause: deeper or shallower? leaked or swallowed? special case removable?
- [ ] Changeset `patch`, prose naming the new `data.source === 'mj-forms'` message.
- [ ] `git branch -vv` → tracks `origin/feat/372-embed-submit-postmessage`; push; open PR into **`next`** via the `open-pr` skill. Body: root cause (design §3), evidence (file refs + harness red→green output), changes, smoke table with widths/browsers, follow-up issue links, `Closes #372`. Do not merge.
