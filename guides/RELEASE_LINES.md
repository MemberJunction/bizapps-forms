# Release lines

bizapps-forms follows MJ's branch model, as agreed in the "OpenApp Release Lines" spec (Nov 10,
2026). By default, `next` is built on MJ Edge and never publishes; each MJ version gets a release
line, `lts/<MJ major.minor>`, which is what production hosts run. As a documented exception, the
newest active line (`releasesThrough: "main"`) may release directly from `next` until the next MJ
minor arrives and `lts/<MJ major.minor>` is cut directly from `next`.

| Branch | Built on | Publishes | What lands there |
|---|---|---|---|
| `next` | MJ Edge | never (except when listed as the `main` line's `branch` in `release-lines.json`) | all new work, first |
| `lts/X.Y` | MJ X.Y | yes | backports from `next` |
| `main` | the newest line | yes, as `latest` | release merges only |

## The line status record

[`release-lines.json`](../release-lines.json) lists each line: its branch, the MJ version it was
cut for (`mjVersion`, never raised), the app major it publishes, whether it is `open` or `lts`,
and whether it releases through `main` or from its own branch. It also lists `next`'s edge-only
migrations. CI always reads the copy on `next`. Freezing a line or marking a migration edge-only is a
support decision: have one of the owners in `.github/CODEOWNERS` review the change (`next-protect`
does not enforce it).

A line is `open` (features, fixes and migrations, all backported from `next`) or `lts` (code
fixes only). An LTS line never reopens.

## Daily flow

1. Open the PR against `next`, with a changeset as today.
2. Add a `backport lts/X.Y` label for each line it should reach. When the PR merges, the bot opens
   one cherry-pick PR per line. A conflict comes back as a draft PR for you to finish; if you add
   a commit of your own to resolve it, add the `backport-adjusted` label.
3. A PR that **adds a migration** must be labelled for **every open line**, or be edge-only (it
   needs the upcoming MJ version): list each of its files in `next.edgeOnlyMigrations`. Edge-only
   migrations stay on `next` until the next cut. Don't mix edge-only and shared migrations in one
   PR.
4. Shared migrations must run on the oldest open line's MJ version. Generate them (CodeGen) in a
   workspace checked out on that line, then land the result on `next`.

## Publishing

`bizapps-forms` uses its custom release-PR pipeline (`release-prep.yml` + `publish.yml`, documented
in [`docs/release.md`](../docs/release.md)).

- `next` never publishes directly: `publish.yml` triggers on pushes to `main` and `lts/*`, and
  refuses any ref other than `main` or a line branch marked `releasesThrough: "branch"` in
  `release-lines.json` on `origin/next`.
- **Newest line (`6.3`, currently on `next`), through `main`:** publishes as `latest` and tags
  `vX.Y.Z` via `publish.yml` on `main`. *Prepare a release* (`release-prep.yml`) cuts the release PR
  from the line marked `releasesThrough: "main"` into `main`, and `publish.yml` back-merges `main`
  into that line — both read the line from `release-lines.json` on `next`. `scripts/release-prep.mjs`
  also refuses unless the tree it runs on is that line's tip. See [`docs/release.md`](../docs/release.md).
- **Older line (`lts/6.2`), from its own branch:** a line with `releasesThrough: "branch"` publishes
  under the dist-tag `lts-X.Y` (e.g. `lts-6.2`) directly from its own branch via `publish.yml`
  without touching `main`.

## The checks

| Check | On | What it enforces |
|---|---|---|
| `lines: record` | PRs into `next` | `release-lines.json` is valid; a line's branch, MJ version and major never change; LTS never reopens |
| `lines: backport or edge-only` | PRs into `next` | an added migration is labelled for every open line, or is edge-only; no migration goes to an LTS line |
| `lines: on next first` | PRs into `lts/*` | every commit carries `(cherry picked from commit <sha>)` with `<sha>` on `next`; hand-written conflict fixes need `backport-adjusted` |
| `lines: migrations` | PRs into `lts/*` | open line: its migrations are `next`'s, same content, no edge-only ones, none skipped (older than the line's newest); LTS line: no migration or metadata change, no minor or major changeset |
| `lines: mj pin` | PRs into `lts/*` and `main` | `@memberjunction/*` peers are the line range (`>=6.2.1 <6.3.0`), pins/overrides and the lockfile stay on the line's MJ minor, and `mj-app.json` has the line range and `"line"` |
| `build-and-test` | all PRs | one-copy dependency model (`check-dependency-model.mjs`, cross-app upper bounds on private packages too); `mj.config.cjs` never sets `outOfOrder: true`; all Forms unit, build, and distribution-hygiene specs |

The `next`-only timestamp watermark in `changes.yml` does not run on a line: a backported migration
is often older than the line's newest. `lines: migrations` checks order there instead.

## Publishing directly from `next` and the direct-cut path

Normally `next` is an integration-only branch and never versions or publishes. When a new MJ minor
(such as MJ `6.3` / app major `v7.0.0`) is the active development target and no separate `lts/6.3`
branch has been cut yet, `release-lines.json` allows a **single documented exception**:

- The newest line (and only the line with `releasesThrough: "main"`) may set `"branch": "next"`.
- While on `next`, *Prepare a release* (`release-prep.yml`) resolves the `main` line from
  `release-lines.json` to `next`, cuts the `release/vX.Y.Z` PR into `main`, `publish.yml` publishes
  under `latest`, and the back-merge PR (`chore/backmerge-vX.Y.Z`) carries the bump back into `next`.
- **Published peers stay capped to the line's MJ minor** (`>=6.3.0-edge.4 <6.4.0`, never `^6.3.0-edge.4`),
  enforced by `check-mj-line.mjs` so hosts on MJ `6.4` can never accidentally install a `6.3`-line
  release.
- While `branch === "next"`, `lines: record` allows `mjVersion` to graduate **strictly forward**
  within the same `major.minor` (for example `6.3.0-edge.4` → `6.3.0-edge.5` → `6.3.0`). Downgrades
  and cross-minor moves are rejected, and `mjVersion` locks permanently once cut to `lts/X.Y`.

### Guaranteed direct-cut path (`next` → `lts/6.3`)

When the next MJ minor arrives (e.g. MJ `6.4`), graduating `6.3` off `next` is a single clean
direct cut with **zero migration re-stamping**, because `lts/6.3` is cut straight from `next`'s HEAD
where every `6.3` migration already lives in order:

1. Cut the LTS branch directly from `next`:
   ```bash
   git branch lts/6.3 origin/next
   git push origin lts/6.3
   ```
   (The `protect-lts` ruleset covers `lts/*` automatically.)
2. On `next`, update `release-lines.json` in one PR:
   - Flip `lines["6.3"]` from `"branch": "next"`, `"releasesThrough": "main"`, `"status": "open"` to
     `"branch": "lts/6.3"`, `"releasesThrough": "branch"`, `"status": "lts"` (and optionally graduate
     `mjVersion` forward to GA `"6.3.0"` in the same PR or beforehand).
   - Add `lines["6.4"]` with `"branch": "next"`, `"releasesThrough": "main"`, `"status": "open"`,
     `"mjVersion": "6.4.0-edge.1"`, `"appMajor": 8`.
3. `ValidateTransition` explicitly allows this one-way `"next"` → `"lts/6.3"` graduation (while
   forbidding any reversal back to `"next"`, any `mjVersion` change after the cut, or reopening an
   `lts` line).

## Cutting a line

The line cut is coordinated across apps: bizapps-common first, then the apps that depend on it.

1. On `next`, add the line to `release-lines.json` (`status: open`, `releasesThrough: main`) and
   move the previous newest line to `releasesThrough: branch`. Merge after a review by one of its
   owners.
2. Create `lts/X.Y` from `next` and verify the `protect-lts` ruleset covers `lts/*`.
3. On a branch off the new line, run
   `node .github/scripts/check-mj-line.mjs --line X.Y --file release-lines.json --fix`, then
   `pnpm install --lockfile-only`. This caps the MJ peers and workspace MJ pins at the line, updates
   `mj-app.json`, and adds `"line"`. Set the line's `.github/CODEOWNERS` to `* <the line's reviewers>`;
   `protect-lts` requires code-owner review, so every change to the line needs one of them. From the
   6.3 line on, also add a `major` changeset (each line has its own app major) and re-stamp
   edge-only migrations to the cut date on SQL Server and PostgreSQL together. Open the PR into
   `lts/X.Y` with the `line-cut` label (a maintainer or admin adds it).
4. The first release of a new newest line has to replace `main`'s history with the line's. That
   step is not automated yet; it is written up when the 6.3 line is cut.

## Not settled yet

- Whether a migration generated by a newer MJ's CodeGen runs on an older MJ database. Until it is
  verified, generate shared migrations on the oldest open line (daily flow step 4).
- How long an LTS line is supported, and who retires it.
- The 6.1 line: not cut for bizapps-forms. Production runs MJ 6.2.1.
