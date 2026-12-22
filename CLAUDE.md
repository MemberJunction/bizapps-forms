# GENERAL RULE
Don't say "You're absolutely right" each time I correct you. Mix it up, that's so boring!

# MJ Forms Development Guide

**MJ Forms** is a source-available [MemberJunction](https://github.com/MemberJunction/MJ) **Open App** for **forms, surveys, and intake**. It works for **anonymous internet users** (public links / embeds), is **mobile-first** (published as an Angular custom-element widget, not the Explorer shell), is **easy to set up** (visual builder or AI-authored), and makes responses **first-class records in your MemberJunction database** — optionally projected into real, query-able, Skip-accessible entities.

**The single source of truth for building MJ Forms is [`plans/FORMS_BUILD_PLAN.md`](plans/FORMS_BUILD_PLAN.md).** Read its Status Snapshot + Progress Log at the start of every session, pick up the first unfinished task in dependency order, and update task state there as you work.

## MemberJunction core foundation
MJ Forms reuses ~70% of what it needs from MJ core (the heart of the plan — see §3.3):
- **Anonymous magic-link sessions** — `IdentityMode='anonymous'`, scope enforced server-side from JWT `mj_scopes` claims (no DB-role accretion).
- **API-key scopes**, **Actions / Agents / AI Prompts**, **RunView / RunQuery / dashboards**.
- **RSU** (`RuntimeSchemaManager` + `SchemaEvolution`) for promoting responses to first-class entities.
- **bizapps-common** Person / Organization for known-respondent identity (optional, loose coupling).

These capabilities all come from MJ core. We pin `@memberjunction/*` to the **`lts-6.2`** line and rev that pin upward over time (see the pinning model below for how `apps/*` and `packages/*` state that floor). Since the 6.2.0 upgrade (2026-11-04) the **supported-host floor is 6.2** too (peers `^6.2.0-edge.8`): the Person-record panel needs MJ#4990's fix, which 6.1 never got. bizapps-common and bizapps-tasks still declared `^6.1.6` at that point, which admits 6.2.0 but not a `6.2.0-edge.N` host.

**The exact version is not written here, on purpose.** It lives in `apps/MJAPI/package.json` and `mj-app.json`, which are the files an upgrade actually edits; restating it in prose is how this section came to claim a pin two majors behind the one the repo was building against. Read it, don't recall it:

```bash
node -p "require('./mj-app.json').mjVersionRange"                                  # supported range
node -p "require('./apps/MJAPI/package.json').dependencies['@memberjunction/core']" # the pin (caret floor)
```

**Pinning model** (matches the sibling repos'): `apps/*` use a **caret** floor `^X.Y.Z` in `dependencies` (the lockfile fixes the build you run; the advisory `caret pins` check flags tilde and exact ranges outside devDependencies and overrides); `packages/*` declare MJ only as **caret** `^X.Y.Z` `peerDependencies` and carry no MJ `dependencies` at all; `mj-app.json` `mjVersionRange` is `>=X.Y.Z <(major+1).0.0`.

**On every MJ upgrade, diff `@memberjunction/ng-auth-services`'s peer set.** It is the trap most likely to break the Angular build. That package has added auth providers as **required** peers (empty `peerDependenciesMeta`), and the Angular build cannot resolve a peer that is not installed — which is why MJExplorer carries auth SDKs this repo never authenticates with. A version bump that needs a new one fails at build time with a bare module-resolution error that says nothing about auth.

**Angular pinning model** (family-wide, 2026-08-07, with MemberJunction/MJ#3580; platform pin revved to the MJ 6.1.0 era on 2026-09-14): `@angular/*` peers in `packages/*` are **caret ranges at the platform pin** (`^21.2.22`) — compatibility claims, never exact. Each package that consumes Angular **anchors** the concrete version with exact `21.2.22` entries in its own `devDependencies`; the anchor is what actually installs. **A patch on the MJ line does not imply an Angular rev** — 6.1.1's `@angular/*` requirements are byte-identical to 6.1.0's, 6.1.4's (and its `ng-auth-services` provider peers) to 6.1.1's, 6.1.5's to 6.1.4's, 6.1.6's to 6.1.5's, and 6.2.1's to 6.2.0's (zero `@angular` lines change across every MJ manifest between the tags), so none of those upgrades moved an Angular pin. A minor need not either: 6.2.0 kept core `21.2.22`, cdk `21.2.14` and tooling `21.2.23`, and its `ng-auth-services` added no auth-provider peer (only `@angular/cdk ^21.2.14`). Diff the two tags rather than assuming either way.

**Three Angular version lines, not one — do not collapse them.** `@angular/cdk` moves independently of `@angular/core` and is at **21.2.14**, the build tooling (`@angular/cli`, `@angular/build`, `@angular-devkit/build-angular`) at **21.2.23**, everything else at **21.2.22**. Taking one number for all three is what #211 was: an anchor written at the core version that no host's CDK could satisfy.

**The pin that actually binds is `pnpm.overrides` in the root `package.json`, not the `devDependencies` anchor.** An override outranks every manifest in the tree, so bumping the anchor alone changes nothing — on the 6.1.0 upgrade the regenerated lockfile silently kept `@angular/core` at 21.1.3 while moving `@angular/cdk` to 21.2.14, and the only reason CDK moved is that it is the one package the override list omits. Bump the overrides and the anchors together, then confirm with `grep -c '21\.1\.3' pnpm-lock.yaml` returning 0. In the shared pnpm dev workspace `auto-install-peers=true` turns unanchored peer ranges into install instructions, which is how two copies of `@angular/core` ended up installed family-wide. Rev anchors with the era platform pin, never with MJ pins.

**Upgrading MJ is a database operation, not just a pin bump.** Bumping npm versions leaves the `__mj` core schema behind, and a partially-migrated core still installs, builds, tests and boots cleanly — the damage surfaces later and nowhere near its cause (`AIEngine.Config()` hits a core entity the metadata lacks, throws `Entity <name> not found in metadata`, and aborts loading its entire agent set). The core migration is run **version-tagged**:

```bash
npx mj migrate -t v<version>      # NOT `npm run mj:migrate`, which only targets __mj_BizAppsForms
```

Read the first line of its output. A real core run prints `Detected installed migration version: <N> — fetching only migrations newer than it.` — that `<N>` must equal the frontier you recorded beforehand (`SELECT MAX(version) FROM __mj.flyway_schema_history WHERE version IS NOT NULL AND success = 1`). A higher `<N>` means a poisoned watermark that will silently hide every migration below it. No watermark line at all means you are not migrating core. Judge success by the **frontier reaching the target tag's own top migration version**, never by the `N applied` count — `R__RefreshMetadata.sql` is repeatable, so an already-current run and a fully-skipped run both report `1 applied` and exit 0. Note that *advancing* is the usual case, not the rule: a patch release on a line may ship **no new versioned migration at all** (6.1.1 amended an already-applied file in place and added none; 6.1.6 and 6.2.1 added none either), so the frontier correctly stands still. Compare it against the tag, not against where it was — `git ls-tree -r --name-only v<version> -- migrations/ | grep -oE 'V[0-9]+' | sort -n | tail -1` in the MJ checkout says what the target band's top is. An amended file below the watermark is never re-fetched, so it raises no checksum conflict — and its fix never reaches a database that is already past it. Finish by restarting MJAPI and grepping its startup log for `not found in metadata`; it must be clean, because MJAPI starts fine either way.

The `mj-upgrade` skill (`.claude/skills/mj-upgrade/`, ported from `bizapps-caliber`) covers this end to end (watermark repair, `TURBO_FORCE` builds, post-migration verification). Use it rather than re-deriving it.

## Repository facts
- **npm scope:** `@mj-biz-apps/forms-*` (packages: `forms-entities`, `forms-core-entities-server`, `forms-actions`, `forms-server`, `forms-ng`)
- **Database schema:** `__mj_BizAppsForms` (follows the bizapps-common / bizapps-tasks `__mj_BizApps*` convention; never put Forms tables in `__mj`)
- **Ports:** MJAPI `4121`, MJExplorer `4321`
- **Entity-name prefix:** Forms entities get the `MJ_BizApps_Forms: ` prefix (set in `mj.config.cjs`), matching the `MJ_BizApps_Common:` / `MJ_BizApps_Tasks:` sibling convention.
- **Hard dependencies (auto-installed Open Apps):** MJ Forms **requires** `bizapps-common` (identity — `MJ_BizApps_Common: People`, hard FK from `FormResponse.RespondentPersonID`) and `bizapps-tasks` (review/approve-before-publish routing). Both are declared in `mj-app.json` `dependencies` and installed automatically by `mj app install` (leaf-first: common → tasks → forms). They're free OSS and part of our stack — build on them directly with hard FKs; do **not** use soft polymorphic links to avoid the dependency.
- **Publish approval (per form, off by default):** a form with `RequiresPublishApproval` is never published directly. `Forms.RequestPublishApproval` writes the version `InReview` and submits a two-step MJ task graph (`FormPublishReview`): a Human step raised through `bizapps-tasks` (`provider: 'BizAppsTasks'`, assigned to `PublishApproverRoleID`, linked to the version), then the `Forms: Settle Publish Review` action, which publishes or rejects the version from the decision the review step recorded. Forms owns the `FormVersion` status machine (`Draft → InReview → Published | Rejected`); tasks owns assignment, decisions, UI, audit and notifications.

## Rules and skills (`.claude/`)

Ported from MemberJunction and bizapps-caliber on 2026-07-30 and **corrected against this repo** —
several details in the originals are wrong here, and each file says where and why.

| File | Scope | Covers |
|---|---|---|
| `.claude/rules/data-access.md` | `**/*.ts` | Entity metadata, `BaseEntity`, `RunView`/`RunViews`, caching, the `MJ: ` prefix rule |
| `.claude/rules/typescript-style.md` | `**/*.ts` | No `any`, no weak typing, no cross-package re-exports, `BaseSingleton`, decomposition |
| `.claude/rules/testing.md` | tests | Vitest conventions **here** (`.spec.ts`, no `test-utils`), and what unit tests structurally cannot catch |
| `.claude/rules/design-tokens.md` | `**/*.css` | No hardcoded colours; `--mj-*` / `--mjf-*` tokens; the shadow-root constraint |
| `.claude/rules/changesets.md` | `.changeset/*.md` | **`patch` unless the change ships a migration or metadata.** Why the fixed group makes the level a release-wide decision, not a local one |
| `.claude/rules/migrations-codegen.md` | `migrations/**` | CodeGen SQL is appended under a `-- CodeGen output (appended)` banner; the standalone file is deleted |
| `.claude/rules/generated-code.md` | `packages/*/src/**/generated/**` | **Never hand-edit CodeGen output** — why the rule survived being followed-in-spirit, and what the durable check would be. Enforced by `.claude/hooks/block-generated-edits.mjs` |
| `.claude/skills/mj-upgrade/` | on request | Full MJ version-upgrade runbook, including the core `__mj` migration that the pin bump alone does **not** do |
| `.claude/skills/refresh-readme-screenshots/` | on request | Re-seed the More Cheese (ICF) Forms world, capture all 8 HiDPI README/Showcase screenshots (`0` console errors, `< 500 KB`), and run the 7-point visual QA rubric |

Known corrections applied during the port, so nobody re-derives them: this repo uses `.spec.ts` not
`.test.ts`; `@memberjunction/test-utils`, `scripts/scaffold-tests.mjs` and MJ's `guides/*.md` do not
exist here (`guides/` holds `ENTITY_BINDING_GUIDE.md` and `RELEASE_LINES.md`); there is no Sass; and Caliber's `bump-pins.sh` omits `packages/CoreEntitiesServer`, which this
repo has.

## Structure
```
mj-app.json   package.json   mj.config.cjs   turbo.json
migrations/   migrations-pg/   metadata/   plans/
packages/{Entities,CoreEntitiesServer,Actions,Server,Angular}
apps/MJAPI            # API-only harness; there is no MJExplorer here
```

---

## 🚨 CRITICAL RULES — VIOLATIONS ARE UNACCEPTABLE 🚨

### 1. AGENTS MAY COMMIT AND OPEN PULL REQUESTS — NEVER MERGE
- An agent may commit on its own feature branch, push it, and open or update a pull request into `next`. Stage files explicitly (`git add <file>`) and commit only the task's own work.
- **Never merge, approve or enable auto-merge on a pull request, and never push to `next` or `main`.** A person merges.
- In a checkout that holds someone else's uncommitted work, ask before committing.

### 2. NO `any` TYPES — EVER
- No `as any`, `: any`, `<any>`, or `unknown` as a lazy alternative. MJ has strong typing throughout — ask for the proper type if stuck.

### 2b. NO WEAK TYPING — never use BaseEntity `.Get()`/`.Set()` as a substitute for generated types
- If the generated types don't exist yet, **wait for CodeGen** before writing code against new columns.

### 3. NO DESTRUCTIVE GIT OPERATIONS WITHOUT EXPLICIT APPROVAL
- Never `git checkout -- <file>`, `git restore`, or `git reset --hard` to discard uncommitted work without explicit approval. Never modify merged PRs without approval.

### 4. ANGULAR — standalone preferred for new leaf components; `@if`/`@for`/`@switch` + `inject()` for new code; follow the pattern already used in a package. The respondent widget is an Angular **custom element** — keep it free of the Explorer shell.

### 5. NO RE-EXPORTS BETWEEN PACKAGES — import directly from the source package.

### 6. USE `BaseSingleton` FOR ALL SINGLETONS (from `@memberjunction/global`).

### 7. NO DYNAMIC `import()` unless narrowly justified (Angular lazy routes, optional peer deps, measured bundle deferral, breaking a hard cycle, runtime plugin discovery). Otherwise static imports at top of file, and still declare the dependency.

### 8. PERSIST USER PREFERENCES VIA `UserInfoEngine` — never `localStorage`.

---

## Branching model & release lines
- **`next`** = integration branch (all new work lands here first; also hosts the active `6.3` release line via `release-lines.json` until `lts/6.3` is cut). **`lts/<MJ major.minor>`** = release lines tracked in [`release-lines.json`](release-lines.json) (populated by backports from `next` via `backport lts/X.Y` labels and `.github/workflows/backport.yml`, enforced by `.github/workflows/release-lines-gates.yml`; see [`guides/RELEASE_LINES.md`](guides/RELEASE_LINES.md)). **`main`** = release branch (publishes on push for the newest line).
- Cut feature branches **from `next`**, push, open a PR → `next`. A single coordinating PR promotes `next` → `main`.
- **Feature branches MUST track the same-named remote** (`origin/<branch>`), never `origin/next` or `origin/main`. Verify with `git branch -vv` before every push.
- Never commit directly to `main`. Never hand-author the `chore: Update package-lock.json` commit — the publish workflow creates it.
- **CI is blocking (since #173).** Both rulesets require these seven **job** names — `build-and-test`,
  `changes_and_migrations`, `codegen-append-gate`, `distribution-gate`, `generated-scope-gate`,
  `migration-order-gate`, `ui-token-gate` — with "branch must be up to date with base" on, so a stale
  branch must be updated before it can merge. **Nobody can bypass it, including repo admins**
  (`current_user_can_bypass: never`, `bypass_actors: []`).
  `next-protect` also requires `guard-mutants-result`, the guard-mutation gate's one result job in
  `.github/workflows/guard-mutants.yml` (#411, #412). Add it to `protect-main` once that workflow is on
  the release path, and to `protect-lts` only after it is backported to `lts/6.2`: a required check
  whose workflow a branch does not have never reports, and blocks every PR into that branch.
  `build-and-test` also runs the family-shared one-copy guard, `.github/scripts/check-dependency-model.mjs`: MJ and other apps' `@mj-biz-apps/*` packages are caret peers, never `dependencies`.
- **Every gate reports on every PR, by design.** Path filtering lives in a job- or step-level `if:`
  fed by `scripts/check-paths-touched.mjs` — **never** in `on: paths:` (`distribution-gate.yml` is
  the one gate that filters at the step level rather than the job level, since only its 7-minute
  mutant suite is expensive enough to be worth the condition). A workflow skipped by `on: paths:`
  creates *no check run*, so a required check that never reports blocks the PR forever ("Expected —
  Waiting for status"); a job or step skipped by an `if:` reports `skipped`, which counts as passing.
  Both halves were verified on live PRs. Do not move a path filter back up into `on:`.
- **Nothing pushes to `main` or `next` — the release opens pull requests instead** (#177, then
  #218). Required status checks are evaluated against the check runs present on the SHA being
  *introduced*, so a direct push — which introduces a SHA the remote has never seen — can never
  satisfy them; no retry wins that race. That finding is permanent and `npm run lint:release-pushes`
  (inside `build-and-test`) keeps it enforced.
  What changed is everything built on top of it. The release is now **one dispatch and one merge by hand**:
  *Prepare a release* cuts `release/vX.Y.Z`, bumps, and opens the PR into `main`; `publish.yml`
  publishes, tags, opens the `main` → `next` back-merge PR and enables auto-merge on it (GitHub merges
  it when its checks pass; needs the *Allow auto-merge* repo setting, else it waits for a human). Runbook:
  [`docs/release.md`](docs/release.md); `npm run release:plan` answers "is a release due?" read-only
  from any checkout.
  - **The pull requests are opened by a GitHub App, and that is not a bypass.** It writes only to
    `release/*` and `chore/backmerge-*`, which are covered by no ruleset
    (`gh api repos/MemberJunction/bizapps-forms/rules/branches/<branch>` returns `[]` for those and
    three rules for `main`/`next`). Both rulesets keep `bypass_actors: []`. The App is needed for one
    reason only: GitHub does not start workflow runs from `GITHUB_TOKEN`-authored events, so the
    required contexts would never report on a PR the default token opened.
  - **#177's "we lack the permission" conclusion was true when written and is now false** — do not
    re-derive it. `vars.APP_CLIENT_ID` and `secrets.APP_PRIVATE_KEY` are org-level and already
    visible to this repo; MJ core uses the same pair. The separate `422 — Actor GitHub Actions
    integration must be part of the ruleset source or owner organization` refusal was about the
    *GitHub Actions* integration specifically, and is irrelevant here because this design asks for no
    bypass at all. Dispatch **Verify the release App token** to confirm the credential is live; it is
    read-only.
  - Between #177 and #218 the release was a hand-run runbook that was never once executed, so
    `v0.10.0` (2026-08-14) stood as the last release for a month. **The automation was first run on
    2026-09-15 and shipped `v0.11.0`** — 77 changesets, all five packages, tag and back-merge. Its
    first run found two defects in the release machinery (#225, #226), neither reachable by the seven
    required checks, because neither fires on a PR into `next`. See [`docs/release.md`](docs/release.md).

## Build & dev commands
- `pnpm install` (repo root only — never inside a package dir)
- `pnpm run build` (turbo, all `@mj-biz-apps/*`) · `pnpm run build:packages` · `pnpm run build:widget`
- `pnpm run mj:migrate` (apply migrations to `__mj_BizAppsForms`) · `pnpm run mj:codegen` · `pnpm run mj:migrate:convert` (PG)
- After changing a package's source, build that package (`cd packages/<Pkg> && pnpm run build`) and run its tests. Fix/update tests rather than leaving them broken.

### Running it — **[docs/local-host.md](docs/local-host.md)**
⚠️ **`start:api` / `start:explorer` / `build:api` / `build:explorer` do not exist** (they did not survive the pnpm migration; `4121`/`4321` describe a host convention, not something this repo serves). Two different answers depending on what you are working on:
- **Server side** (submit endpoint, actions, resolvers, smoke tests) → this repo's own API harness: `cd apps/MJAPI && node server.mjs`. It is API-only, `private: true`, and a deliberate workspace member — see the comment in `pnpm-workspace.yaml` for why that membership is load-bearing.
- **Builder / admin UI in Explorer, or `forms-ng` components** → **MJ's host**: `cd ../MJ && pnpm start` (Explorer `:4201`, API `:4000`) — MJ is checked out beside this repo under a shared workspace parent, with this repo linked in via `mj dev workspace`. There is no Explorer in this repo. Caliber and ATS use the same host; one serves all three.

## CodeGen
- **Running CodeGen, `mj migrate`, or an MJ upgrade → [`docs/database-operations.md`](docs/database-operations.md).** It covers the three commands whose failure modes report success: which `mj migrate` targets core vs this app's schema, what `--skipfiles`/`--skipdb` really do, the ordering trap on a fresh database, the `IsHierarchy` opt-in for self-referencing FKs, and the clean-room build.
- Generated code lives in `packages/*/src/**/generated/` (entities, actions, resolvers, Angular forms — Angular's is under `src/lib/generated/`, and at MJ 6.1 the entity and GraphQL output moved into per-schema modules with a barrel left behind). **Never hand-edit generated files** — `.claude/hooks/block-generated-edits.mjs` now refuses it, and `.claude/rules/generated-code.md` explains why a hand edit that produces byte-identical *lines* is still wrong. Run `npm run mj:codegen` after any schema change, against a clean-room database rather than the shared one ([`docs/database-operations.md`](docs/database-operations.md)). Write TypeScript against generated types **only after** CodeGen runs.
- The scaffold ships **placeholder** `generated/` files so the packages compile before the first CodeGen run; CodeGen overwrites them.

## Migrations
- **`migrations/` is flat** — there are no `vN/` era subfolders here (MJ core has them; we do not, and `migrations/codegen/` is gitignored CodeGen staging, not a migration folder). `VYYYYMMDDHHMM__v<ver>__<Description>.sql`; hardcoded UUIDs; no `__mj_*` timestamp columns (CodeGen adds them); no FK indexes (CodeGen adds them); `sp_addextendedproperty` on every business column; single multi-`ADD` `ALTER`s; new tables in schema `__mj_BizAppsForms`; use the `${flyway:defaultSchema}` placeholder.
- **`migrations/` is the only thing that ships.** `mj-app.json`'s `metadata.directory` is a dev-time pointer MJ's install engine **never reads** (it says so in `manifest-schema.ts`); seeding happens exclusively through migrations. So a `mj sync push` whose result exists only in your dev DB is an **unshipped change**.
- **Metadata seeding is release work, not PR work** (MJ's model — `MJ/metadata/CLAUDE.md` §1b and §10). A feature PR contributes **only** the declarative JSON under `metadata/`: fields, `@lookup`/`@file`/`@parent` references, a `primaryKey` UUID from `uuidgen`, **no `sync` block, and no `*__Metadata_Sync.sql`**. The build engineer generates **one consolidated `Metadata_Sync` per release** against a clean database — recipe in `migrations/README.md`; it is not a plain re-push, the generator's output needs documented schema substitutions. Two release-readiness checks run in `publish.yml`, not on PRs: `npm run check:release-seed` (every declared `primaryKey` appears in a shipped migration) and `npm run check:seed-cadence` (**one consolidated `Metadata_Sync` per release**: at most one unreleased seed — one not in any release tag has reached no host, so it is not append-only history — and **not zero when `metadata/` moved since the last tag**, which is the only check that sees an *edited* record, since coverage compares ids and an edit keeps its id). `npm run lint:distribution` is a different thing and covers only the shipped-SQL hazards, including the placeholder rule below. The model: [Release Metadata Migrations Guide](https://github.com/MemberJunction/MJ/blob/next/guides/RELEASE_METADATA_MIGRATIONS_GUIDE.md). This repo's recipe: [`migrations/README.md`](migrations/README.md).
- **Only `${flyway:defaultSchema}` and `${mjSchema}` may appear in shipped SQL** (teardown scripts: `${mjSchema}` only). `mj migrate` builds its placeholder map from *this* repo's `mj.config.cjs`, but `mj app install` builds it from the *host's* — and Skyway leaves an unknown `${…}` untouched instead of failing, so a third placeholder ships as a literal string and fails silently on someone else's database.

## MJ entity & data patterns (must follow)
- Create entities via `md.GetEntityObject<T>('Name', contextUser)` — never `new EntityClass()`. Look up entities with `md.EntityByName(name)`, not `Entities.find`.
- Server-side: always pass `contextUser` to `GetEntityObject`/`RunView`.
- `RunView`/`RunViews` don't throw — check `.Success`. `Save()`/`Delete()` return booleans — check them and read `LatestResult.CompleteMessage` on failure.
- Use `RunViews` (plural) to batch; `ResultType: 'entity_object'` only when mutating, `'simple'` (+ `Fields`) for read-only.
- Never spread a BaseEntity — use `.GetAll()`.

## BizApps Performance & Caching Standard (5 Rules)
Full detail and examples live in [`.claude/rules/data-access.md`](.claude/rules/data-access.md). Every read path in this repo must follow all five rules:
1. **`BaseEngine` taxonomy & lookup caching**: Use `FormsEngineBase.Instance` (`@mj-biz-apps/forms-entities`) for shared non-RLS reference tables (`Form Categories`, `Form Styles` — `CacheLocal: true`) with O(1) indexed lookups (`FormCategoryById`, `FormCategoriesByParentId`, `FormStyleById`, `FormStyleByName`). Never re-query cached taxonomy tables in components or services.
2. **Multi-provider, impersonation & RLS `CacheLocal` safety**: Override `ProviderToUse` (`this._activeProvider ?? Metadata.Provider`) instead of latching BaseEngine's initial provider; set `CacheLocal: false` on any RLS- or user-scoped entity (never share RLS rows in browser IndexedDB); gate optional/restricted entities with `CanRead` (`md.EntityByName(name)?.GetUserPermisions(user)?.CanRead !== false`); track `_loadedForUserId` and invalidate on user switch.
3. **`rv.RunViews([...])` batching**: Zero `Promise.all([rv.RunView(...), ...])` and zero sequential independent `await rv.RunView(...)` waterfalls — batch into one `rv.RunViews([...])` call via `RunView.FromMetadataProvider(provider)` (or `new RunView(provider)` server-side), using `ResultType: 'simple'` + `Fields` for read-only projections.
4. **`ConversationEngine`-style bounded container caching**: Cache bounded per-`FormID` structural definitions (`FormsEngineBase.Instance.GetFormDefinition(formId)`) with LRU cap (default 50 forms), in-flight promise deduplication, user-switch clearing, and automatic `BaseEntityEvent` invalidation (local `save`/`delete` + `remote-invalidate`). **NEVER** cache unbounded transactional tables (`Form Responses`, `Form Response Answers`, `Form Automation Runs`, `Form Automation Events`, `Form Entity Binding Records`, `Form Uploads`) or arbitrary filtered lists.
5. **RLS-safe two-step entity reads**: Never bypass entity RLS with raw SQL subqueries over restricted views; resolve accessible parent IDs via first-class `RunView` under the caller's context, chunk `IN (...)` filters (e.g., 200 IDs/chunk) batched via `RunViews`, and always check & surface `!res.Success` errors (never silently treat a failed read as empty).

## Anonymous submission (the crux — see plan §4)
- Public submissions ride an **anonymous, multi-use, scoped magic link** wrapped by a `FormDistribution` record. Authorization is enforced from the JWT `mj_scopes` union — never DB roles — so there is no privilege accretion.
- The one deliberate exception to magic-link read-only convention is a restricted **"Form Respondent"** role with **CanCreate on response entities only** (authored as mj-sync metadata, like the Magic Link recipe in `MJ/guides/MAGIC_LINK_GUIDE.md`).
- Net-new server work is the **public-write hardening layer**: Cloudflare Turnstile (per-form toggle) + rate-limit + quota + dedupe + IP-hash/UA capture, then Save response/answers and fire on-submit Actions/Agents.

## UI / design tokens
- All component CSS uses semantic `--mj-*` design tokens — **no hardcoded colors** (breaks dark mode). Use `@memberjunction/ng-ui-components` + AG Grid + `angular-split` + `<mj-loading>`. Dialog buttons: confirm LEFT, cancel RIGHT. Font Awesome for icons in Explorer-hosted surfaces (builder, dashboards); the **respondent widget draws its own inline SVG via `<mjf-icon name="…">`** (`packages/Angular/src/lib/widget/components/icon-glyphs.ts`) because its host page loads no icon font — a `fa-*` class there renders 0 × 0 (#115), and `icon.spec.ts` fails `pnpm test` on one. **Mobile-first or it doesn't ship** — hold every respondent-facing surface to the plan's §2 UX Quality Bar (WCAG AA, per-field mobile keyboards, large tap targets, progress signal).

## L0→L4 & Desktop/Electron Compatibility
- **UI layering (`L0` runtime → `L1` widget → `L2` composite → `L3` Explorer → `L4` host shell):** keep `<mj-form>` (`packages/Angular/src/lib/widget/`) shell-free and portable; Explorer-hosted builder/dashboard surfaces belong at L3 and must never assume a standalone browser tab.
- **Never hijack `window.location` from Explorer/Desktop surfaces:** full-page redirects (`window.location.assign`/`href`) and reloads break MJ Explorer and replace the Electron Desktop `BrowserWindow`. In-app Preview (`form.kind === 'full'`) must show an inline notice with a protocol-validated (`http:`/`https:`) `target="_blank" rel="noopener noreferrer"` link instead of navigating the host window; reserve `window.location` navigation strictly for live published/embedded respondent pages.
- **Host-safe defaults:** persist preferences via `UserInfoEngine` (never `localStorage`), and guard browser globals (`window`, `document`) for SSR/Node test safety.

## Functional decomposition
- Small, focused functions (~30–40 lines max). Decompose complex logic. DRY via base classes/shared utilities.

## High-performance agent behavior
- When tasks are independent and non-interactive, run them in **parallel**, never sequentially.
