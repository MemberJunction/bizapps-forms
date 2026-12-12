---
name: refresh-readme-screenshots
description: Deterministically re-seed the International Cheese Federation (More Cheese) MJ Forms showcase world, capture 8 HiDPI marketing screenshots for README.md and docs/SHOWCASE_GUIDE.md, optimize them under 500 KB, and run the 7-point visual QA checklist.
---

# Refresh README Screenshots (`bizapps-forms`)

Use this skill whenever UI chrome, visual form builder, design studio, distribution links, automations, analytics dashboards, or Chief of Staff Forms views change in `MemberJunction/bizapps-forms` and the flagship visuals in `docs/images/readme/` + `README.md` + `docs/SHOWCASE_GUIDE.md` need a fresh, marketing-grade capture.

This skill implements the reusable **BizApps More Cheese README Showcase** pattern documented in [`docs/README_SCREENSHOTS_PLAYBOOK.md`](../../../docs/README_SCREENSHOTS_PLAYBOOK.md) — 100% public-safe International Cheese Federation (ICF) demo data with zero proprietary names or PII.

---

## Prerequisites

1. **Isolated workspace & database** (never reuse a developer's active DB or live ports):
   - Dedicated SQL Server database with `READ_COMMITTED_SNAPSHOT ON`.
   - MJ core, `bizapps-common`, `bizapps-tasks`, and `bizapps-forms` migrations applied + `metadata/` pushed from a staging copy so git working trees never gain `"sync"` diffs.
2. **Live servers running** against the isolated database:
   - `MJAPI` running with local dev auth (`MJ_DEV_AUTH_ENABLED=true`, `MJ_DEV_AUTH_DEFAULT_EMAIL=claire.dubois@morecheese.org`) and active LLM vendor key(s) for Shot 08.
   - `MJExplorer` serving with `AUTH_TYPE: 'local'` pointed at that `MJAPI` port (default: `http://localhost:4207`).
3. **Playwright CLI** (`playwright-cli`) installed on `PATH` or `~/.nvm/versions/node/*/bin/playwright-cli`.

---

## Step-by-Step Procedure

### Step 1 — Seed (or Re-Seed) the More Cheese (ICF) Forms World

```bash
pnpm run seed:showcase
```

This idempotently populates the International Cheese Federation showcase dataset:
- **8 ICF artisan creameries** and **11 ICF personas** including presenter **Claire Dubois** (`claire.dubois@morecheese.org`), UI author **Bianca Fonseca**, and restricted `Form Respondent` **Catarina Silva**.
- **5 ICF forms** spanning every lifecycle state (`Published`, `Draft` with `RequiresPublishApproval` + `InReview` version, `Closed`), 8 pages, 26 questions including conditional raw-milk cave-aging branching, and Welcome/Ending screens.
- **7 live distributions** across `PublicLink`, `Embed`, `QR`, and `Email` (including a channel at `10/12` capacity for quota alerts).
- **Entity binding** (`MJ_BizApps_Common: People`), **3 ordered on-submit automations**, **28 responses** with realistic 3–6 minute completion durations, AI sensory scores, and **1 failed automation run** (`HTTP 503`) for operational triage.

### Step 2 — Run Live Integration Verification (Optional Recommended Gate)

```bash
pnpm run test:integration:live
```

Verifies live CRUD & snapshot publish (`L1`–`L3`), multi-persona GraphQL wire RLS across Owner / UI Author / `Form Respondent` (`R1`–`R3`), and live-LLM Chief of Staff execution (`AI1`).

### Step 3 — Capture & Optimize All 8 Marketing Screenshots

```bash
pnpm run screenshots:refresh -- \
  --url http://localhost:4207 \
  --out docs/images/readme
```

Optional flags:
- `--only 2,4,7,8` — re-capture specific shots after targeted UI or seed fixes.
- `--mirror /abs/path/to/dir` — mirror every optimized PNG to a second directory.
- `--skip-chat-llm` — capture Shots 01–07 only when running without live LLM keys.

| File | Surface |
|---|---|
| `01-forms-portfolio-home.png` | Forms Portfolio Home (`5 forms`, `Published` / `Draft` / `Archived`, `Author with AI`, `Templates`) |
| `02-visual-form-builder.png` | Visual Form Builder (question palette, multi-page canvas, active inspector, branch rules) |
| `03-theme-design-live-preview.png` | Theme & Design Studio (no-CSS `--mjf-*` typography/color controls + live widget preview) |
| `04-distribute-channels-quotas.png` | Distribute Channels (`Live` PublicLink, Embed, QR, `10 of 12` quota bar, Turnstile toggle) |
| `05-automations-entity-bindings.png` | Automate & Entity Bindings (ordered post-submit pipeline, `People` field mapping, toggles) |
| `06-form-responses-inspector.png` | Form Responses Inspector (submitted ICF entries, respondent names, completion timestamps) |
| `07-responses-analytics-dashboard.png` | Responses & Analytics Dashboard (completion rate, typical duration, funnel, region/output charts) |
| `08-chief-of-staff-ai-forms.png` | Live Chief of Staff AI Forms Copilot (`/app/chat` grounded executive digest with clickable citations) |

### Step 4 — Mandatory 7-Point Visual QA Inspection

Inspect **every single PNG** (`docs/images/readme/01..08.png`) before committing:
1. **Zero console errors, red toasts, or broken loading states** (`0` console errors enforced by script).
2. **Zero raw UUIDs, `"undefined"`, `"NaN"`, or placeholder text**.
3. **Zero clipping or overflow** at `1440×900` across header buttons, tabs, inspector fields, and badges.
4. **Authentic More Cheese / ICF density** — zero proprietary/internal names, realistic creameries and personas.
5. **Accurate live state semantics** — green `Live` badges on active links, realistic `Typical time to complete`, accurate response counts.
6. **Grounded live AI response (Shot 08)** — finished (not mid-spinner) response citing real ICF forms, `10/12` quota warning, failed automation run, and draft approval item.
7. **Fast GitHub rendering (`< 500 KB` per PNG)** at crisp `1440×900` HiDPI resolution.

### Step 5 — Verify Public Cleanliness & Commit

Confirm zero proprietary company names, personal emails, or internal-only domains appear in `README.md`, `docs/`, `scripts/`, `.claude/`, `.agents/`, `test-harnesses/`, or any screenshot (all demo identities must use `@morecheese.org` ICF personas).

Stage explicitly (`git add docs/images/readme/*.png README.md docs/SHOWCASE_GUIDE.md ...`) — never commit `.env`, `mj.config.cjs`, or `metadata/` `"sync"` diffs.
