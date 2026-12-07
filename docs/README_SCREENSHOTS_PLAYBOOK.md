# README Screenshots Playbook — The More Cheese Showcase Standard

This playbook documents the repeatable, 100% public-safe, marketing-grade README screenshot pipeline for **`MemberJunction/bizapps-forms` (MJ Forms)**, built on the shared **International Cheese Federation (More Cheese)** showcase convention across MemberJunction BizApps repositories.

---

## Why This Pattern Exists

Hand-captured screenshots decay quickly: data drifts, UI regressions hide until demo day, and refreshing 8 screenshots becomes a manual chore. Turning README photography into a deterministic 3-command engineering pipeline provides both **always-fresh executive visuals** and a **full-stack visual QA gate**:

1. **Idempotent More Cheese Seed (`pnpm run seed:showcase`)** — populates a rich, cohesive International Cheese Federation (ICF) world (`Claire Dubois` presenter, artisan creameries, World Cheese Awards intake, Artisan Dairy Census, Congress RSVP, compliance audit, and CSAT benchmark) with zero PII or proprietary names.
2. **Live Integration Verification (`pnpm run test:integration:live`)** — validates real CRUD, `buildPublishedDefinition` snapshots, multi-persona GraphQL wire RLS (`Owner` vs `UI` Author vs restricted `Form Respondent`), and live-LLM Chief of Staff execution against a running `MJAPI`.
3. **Deterministic Playwright HiDPI Capture (`pnpm run screenshots:refresh`)** — drives Chromium via `playwright-cli` at `1440×900` (`@2x`), asserts `0` console errors after every frame, and optimizes every PNG under `500 KB`.

---

## Pipeline Architecture

```mermaid
flowchart LR
    A["1. Isolated DB and Stack"] --> B["2. Seed More Cheese ICF World"]
    B --> C["3. Live Integration Suite"]
    C --> D["4. Playwright HiDPI Capture"]
    D --> E{"5. 7-Point Visual QA"}
    E -- "Polish Needed" --> F["Fix UI, Metadata, or Seed"]
    F --> D
    E -- "All 8 Frames Spotless" --> G["6. Commit README, Guide, and PNGs"]
```

---

## Running the Pipeline in `bizapps-forms`

### 1. Boot an Isolated Stack

Use a dedicated SQL Server database (`READ_COMMITTED_SNAPSHOT ON`), local dev auth (`MJ_DEV_AUTH_ENABLED=true`, `MJ_DEV_AUTH_DEFAULT_EMAIL=claire.dubois@morecheese.org`), and dedicated ports (for example `:4139` for `MJAPI` and `:4207` for `MJExplorer`).

### 2. Seed the ICF Forms World

```bash
pnpm run seed:showcase
```

- **100% Idempotent**: deterministic UUIDs + `RunView`-checked upserts through MJ `BaseEntity` subclasses.
- **Full State Coverage**: `Published` (`Scroll` & `OneQuestion`), `Draft` (`RequiresPublishApproval` + `InReview`), `Closed`, active `PublicLink`/`Embed`/`QR`/`Email` distributions (`10/12` near-quota link), Entity Binding (`MJ_BizApps_Common: People`), 3 ordered Automations (including 1 `Failed` `HTTP 503` run), and 28 realistic responses with 3–6 minute completion durations.

### 3. Verify Live Full-Stack CRUD, RLS & Chief of Staff AI

```bash
pnpm run test:integration:live
```

### 4. Capture & Optimize All 8 Marketing Screenshots

```bash
pnpm run screenshots:refresh -- \
  --url http://localhost:4207 \
  --out docs/images/readme
```

Implementation guarantees in `scripts/capture-readme-screenshots.mjs`:
- **Viewport**: `1440×900` logical pixels (`deviceScaleFactor: 2`), auto-compressed with `sharp` / `sips` whenever a PNG exceeds `490 KB`.
- **Wait Strategy**: Never relies on `networkidle` (MJExplorer keeps an open GraphQL WebSocket); uses explicit selector and completion checks.
- **Zero-Error Gate**: Asserts `0` console errors after every single screenshot.

---

## The 7-Point Visual QA Rubric

| # | Gate | Reject Immediately If Found |
|---|---|---|
| 1 | **Zero Console & Runtime Errors** | Any red toast, GraphQL error banner, or non-zero `console error` count |
| 2 | **Zero Raw UUIDs or Placeholder Text** | Raw GUIDs, `"undefined"`, `"null"`, `"NaN"`, or `"Test 123"` |
| 3 | **Zero Clipping or Overflow** | Cropped buttons, overflowing badges, or cramped panels at `1440×900` |
| 4 | **Authentic More Cheese Density** | Empty tables, blank charts, or proprietary/internal names |
| 5 | **Accurate Live State Semantics** | Red `Not ready` links, `0s` typical completion durations, or mismatched counts |
| 6 | **Completed AI Briefing (Shot 08)** | Mid-spinner `"The agent is working"` state or ungrounded generic text |
| 7 | **Fast GitHub Rendering (`< 500 KB`)** | Multi-megabyte uncompressed PNGs |
