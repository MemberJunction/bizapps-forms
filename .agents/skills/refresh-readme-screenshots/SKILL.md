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

### Step 2 — Run Live Integration Verification (Recommended)

```bash
pnpm run test:integration:live
```

### Step 3 — Capture & Optimize All 8 Marketing Screenshots

```bash
pnpm run screenshots:refresh -- \
  --url http://localhost:4207 \
  --out docs/images/readme
```

### Step 4 — Mandatory 7-Point Visual QA Inspection

Inspect every PNG (`docs/images/readme/01..08.png`) for zero console errors, zero raw UUIDs, zero clipping, authentic ICF density, accurate live state badges, completed Chief of Staff briefing (Shot 08), and `< 500 KB` file size.

### Step 5 — Verify Public Cleanliness & Commit

Confirm zero proprietary company names, personal emails, or internal-only domains appear in `README.md`, `docs/`, `scripts/`, `.claude/`, `.agents/`, `test-harnesses/`, or any screenshot (all demo identities must use `@morecheese.org` ICF personas).
