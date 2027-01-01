# MemberJunction BizApps — MJ Forms (`v6.3`)

**Forms, surveys, and operational intake built natively on MemberJunction.** Author rich multi-page forms visually or with AI, style every token without writing CSS, publish anonymous public links / embeds / QR codes with quota controls, bind submissions straight into first-class MJ entities (`People`, `Organizations`, custom entities), run ordered post-submit automations, and brief executives with an RLS-scoped Chief of Staff AI copilot.

> **[Explore the full More Cheese (ICF) Interactive Showcase Guide → `docs/SHOWCASE_GUIDE.md`](docs/SHOWCASE_GUIDE.md)**

![MJ Forms Portfolio Home — ICF Competition Intake, Artisan Dairy Census, Congress RSVP & Compliance Drafts](docs/images/readme/01-forms-portfolio-home.png)

---

## Why MJ Forms Instead of a Standalone Survey Tool?

Standalone form SaaS tools trap your submissions in another vendor's silo and meter every response, logic rule, and webhook. MJ Forms turns every submission into **operational MemberJunction data** the moment a respondent clicks submit:

| Pillar | Built On | What You Get Out of the Box |
|---|---|---|
| **Visual & AI Form Studio** | 25 Question Types · `Scroll` & `OneQuestion` | Drag-and-drop multi-page canvas, conditional show/hide & branch rules, Welcome/Ending screens, `Save progress here` partial-submit checkpoints, starter templates, and **Author with AI** |
| **No-CSS Theme Studio** | Live `--mjf-*` Design Tokens | Live typography, color, button, sizing, and alignment controls with Desktop / Tablet / Mobile preview — zero stylesheet hand-coding |
| **Anonymous Public Publishing** | Scoped Magic-Link Sessions (`mj_scopes`) | First-class `FormDistribution` links (`PublicLink`, `Embed`, `QR`, `Email`) with open/close windows, live response limits (`10 of 12`), device resume, and optional Cloudflare Turnstile verification |
| **Responses Are Real Records** | Declarative `FormEntityBinding` | Map answers directly into `MJ_BizApps_Common: People` or any MJ entity using `MatchThenCreate` / `MatchOrSkip` identity matching and `neverBlank` / `latestWins` / `writeOnce` merge policies — zero Zapier tax |
| **Ordered On-Submit Automations** | Durable `FormAutomationEvent` Outbox | Chain Entity Bindings, MJ Actions (e.g., BizApps Tasks follow-ups), and AI scoring agents with sequential or parallel execution, conditional triggers, retries, and full run telemetry |
| **Analytics & RLS-Safe AI Copilot** | `Responses & Analytics` + `Chief of Staff` | Built-in completion funnels, typical completion durations, aggregate choice/numeric/NPS charts, CSV/Excel export, strict `Form Respondent` RLS isolation, and the **`Forms` Chief of Staff skill** |

---

## Visual Tour

> Every screenshot below is captured deterministically at `1440×900` HiDPI from the repeatable, 100% public-safe **International Cheese Federation (More Cheese)** showcase dataset (`pnpm run seed:showcase` + `pnpm run screenshots:refresh`). See **[`docs/SHOWCASE_GUIDE.md`](docs/SHOWCASE_GUIDE.md)** for the full end-to-end walkthrough.

### 1. Forms Portfolio Home
Manage published intake forms, surveys, event RSVPs, draft compliance audits awaiting publish approval, and archived historical benchmarks in one searchable command view — with one-click **Templates**, **Author with AI**, and **New form**.

![MJ Forms Portfolio Home](docs/images/readme/01-forms-portfolio-home.png)

### 2. Visual Multi-Page Form Builder & Branch Inspector
Drag from 25 question types across Contact, Text, Choice, Rating, Date, Matrix, and File Upload categories onto a multi-page canvas with `Save progress here` checkpoints, Welcome/Ending screens, validation toggles, and conditional branching rules (such as revealing raw-milk cave aging requirements only when an exhibitor selects unpasteurized milk).

![Visual Form Builder](docs/images/readme/02-visual-form-builder.png)

### 3. Theme & Design Studio with Live Responsive Preview
Customize fonts, colors, Welcome/Ending scales, and button treatments via `--mjf-*` tokens while previewing the exact published respondent experience across Desktop, Tablet, and Mobile viewports.

![Theme and Design Live Preview](docs/images/readme/03-theme-design-live-preview.png)

### 4. Multi-Channel Publishing, QR Codes & Live Response Quotas
Publish any form across independent `FormDistribution` channels (`Link`, `QR code`, `Embed`, `Email`) with independent expiration windows, live response-limit progress meters (`10 of 12`), Turnstile CAPTCHA toggles, and instant token revocation — without altering the printed URL.

![Distribute Channels and Quotas](docs/images/readme/04-distribute-channels-quotas.png)

### 5. Declarative Entity Bindings & Ordered Post-Submit Automations
Answers are persisted first so downstream automation failures never lose a submission. Visually inspect exactly which answers upsert into `MJ_BizApps_Common: People` (`Email`, `Title`) and chain follow-up BizApps Tasks or AI sensory scoring actions in deterministic sequence.

![Automations and Entity Bindings](docs/images/readme/05-automations-entity-bindings.png)

### 6. Per-Form Responses Inspector
Search across respondent names, emails, and answers across every published version of a form, with live status badges (`Complete`, `Partial`, `Disqualified`), answered-question counts, and submission timestamps.

![Form Responses Inspector](docs/images/readme/06-form-responses-inspector.png)

### 7. Cross-Form Responses & Analytics Dashboard
Track completion funnels (`Where people stop`), typical completion duration (`4m 43s`), categorical breakdowns (`Primary Dairy Region`), numeric summary cards (`Average 55.1 · Lowest 19 · Highest 118`), NPS distributions, and one-click CSV / Excel export.

![Responses and Analytics Dashboard](docs/images/readme/07-responses-analytics-dashboard.png)

### 8. Chief of Staff AI Forms Copilot
Ask natural-language portfolio questions in `/app/chat` — the **`Forms` Chief of Staff skill** queries live entities via RLS-safe `Get Records` / `Get Record` actions to summarize active forms, flag near-capacity distributions (`10 / 12 (83%)`), diagnose failed automation runs (`HTTP 503`), and surface drafts awaiting publish approval with clickable citations.

![Chief of Staff AI Forms Copilot](docs/images/readme/08-chief-of-staff-ai-forms.png)

---

## Architecture

```mermaid
flowchart TB
    subgraph UI["MJ Forms Client (@mj-biz-apps/forms-ng)"]
        HOME["Forms Portfolio Home"]
        BUILD["Visual Builder, Design Studio, Distribute, Automate"]
        DASH["Responses and Analytics Dashboard"]
        WIDGET["Standalone Respondent Custom-Element Widget"]
    end

    subgraph Domain["MJ Forms Domain (@mj-biz-apps/forms-entities, core-entities-server, actions, server)"]
        SNAP["Immutable FormVersion Snapshot Builder and Rule Evaluator"]
        BIND["Declarative Entity Binding Engine (MatchThenCreate / MergePolicy)"]
        OUTBOX["Durable FormAutomationEvent Outbox and Run Tracker"]
        AI["AI Form Authoring and Chief of Staff Forms Skill"]
    end

    subgraph Upstream["Upstream BizApps OpenApps (mj-app.json Dependencies)"]
        COM["BizApps Common (People and Organizations)"]
        TSK["BizApps Tasks (Publish Approval and Follow-Up Tasks)"]
    end

    subgraph MJ["MemberJunction 6.3 Core Platform"]
        ML["Anonymous Magic-Link Sessions and mj_scopes"]
        RLS["Row-Level Security, Entity Permissions, GraphQL, AI Framework"]
    end

    UI --> Domain
    WIDGET --> ML
    SNAP --> RLS
    BIND --> COM
    OUTBOX --> TSK
    AI --> RLS
```

### Package Map

```text
MemberJunction/bizapps-forms (@mj-biz-apps/forms-*)
├── packages/
│   ├── Entities/             → @mj-biz-apps/forms-entities              (CodeGen entities, Zod contracts, snapshot & rule engine)
│   ├── CoreEntitiesServer/   → @mj-biz-apps/forms-core-entities-server  (Server validation, publish snapshots, outbox hooks)
│   ├── Actions/              → @mj-biz-apps/forms-actions               (GenerateFormFromBrief, BindResponseToEntity, FollowupTask, AI Scorer)
│   ├── Server/               → @mj-biz-apps/forms-server                (Bootstrap, public anonymous respondent endpoints, widget serving)
│   └── Angular/              → @mj-biz-apps/forms-ng                    (Forms Home, 5-tab Visual Builder, Analytics Dashboard, Respondent Widget)
├── migrations/               → SQL Server migrations (__mj_BizAppsForms)
├── migrations-pg/            → PostgreSQL migrations
├── metadata/                 → Categories, Styles, Dashboards, Permissions, RLS, Chief of Staff skill
├── scripts/                  → More Cheese ICF seeder, Playwright screenshot capture & CI guards
└── test-harnesses/           → Live end-to-end CRUD, GraphQL Wire RLS & Chief of Staff integration suite
```

---

## Prerequisites

- **MemberJunction** `>=6.3.0-edge.1 <7.0.0`
- **Upstream OpenApps**: `mj-bizapps-common`, `mj-bizapps-tasks`
- **Node.js** `22+` & **pnpm** `10.33+`
- **SQL Server** `2022+` and/or **PostgreSQL** `16+`

---

## Quick Start

```bash
# 1. Build all packages
pnpm run build:packages

# 2. Run unit tests across all packages
pnpm run test

# 3. Apply migrations & push metadata (via MJ@next CLI)
pnpm run mj:migrate
npx mj sync push --dir ./metadata --ci

# 4. Seed the More Cheese (International Cheese Federation) showcase dataset
pnpm run seed:showcase
```

---

## Testing & Verification

| Command | What It Verifies |
|---|---|
| `pnpm run test` | Vitest unit & contract suites across `Entities`, `CoreEntitiesServer`, `Actions`, `Server`, and `Angular` |
| `pnpm run test:integration:live` | End-to-end live suite against a running `MJAPI` + seeded More Cheese DB: **(1)** full Form/Page/Conditional Question/Snapshot/Distribution/Response CRUD + teardown (`L1`–`L3`); **(2)** real HTTP GraphQL wire RLS & permission isolation across Owner (`Claire Dubois`), UI Author (`Bianca Fonseca`), and restricted `Form Respondent` (`Catarina Silva`) (`R1`–`R3`); **(3)** live-LLM Chief of Staff execution verifying grounded ICF portfolio facts, real token usage, and zero unintended mutations (`AI1`) |
| `pnpm run lint:ui` | Design-token compliance (`--mj-*` / `--mjf-*`) across Angular styles |

---

## Refreshing README Screenshots (Reusable Skill & Playbook)

Whenever MJ Forms UI views, builder panels, or analytics charts evolve, refresh all 8 HiDPI screenshots deterministically:

```bash
# 1. Re-seed the idempotent International Cheese Federation (More Cheese) world
pnpm run seed:showcase

# 2. Capture & optimize all 8 HiDPI (1440x900 @2x, < 500 KB) PNGs with 0-console-error assertions
pnpm run screenshots:refresh -- --url http://localhost:4207 --out docs/images/readme
```

- **Built-In Data Explorer Views**: [`docs/BUILT_IN_VIEWS.md`](docs/BUILT_IN_VIEWS.md)
- **Notifications & Unified Inbox Guide**: [`docs/NOTIFICATIONS.md`](docs/NOTIFICATIONS.md)
- **Interactive Walkthrough**: [`docs/SHOWCASE_GUIDE.md`](docs/SHOWCASE_GUIDE.md)
- **Agent Skill**: [`.claude/skills/refresh-readme-screenshots/SKILL.md`](.claude/skills/refresh-readme-screenshots/SKILL.md) (mirrored in [`.agents/skills/refresh-readme-screenshots/SKILL.md`](.agents/skills/refresh-readme-screenshots/SKILL.md))
- **Playbook**: [`docs/README_SCREENSHOTS_PLAYBOOK.md`](docs/README_SCREENSHOTS_PLAYBOOK.md)

---

## License

Business Source License 1.1 — see [LICENSE](./LICENSE) for details.
