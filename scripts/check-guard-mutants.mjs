#!/usr/bin/env node
/**
 * Guard-mutation gate for PRODUCT code — does a test actually die when a load-bearing guard is
 * neutralised?
 *
 * `check-distribution-seed.mutants.mjs` asks this of a gate SCRIPT and has for months; nobody had
 * asked it of the code the repo ships. Asked, the answer was seventeen survivors, every one in a
 * source-text spec: the client-write refusal on the credential columns deleted outright, the
 * delete/revoke order reversed, both halves of "open" dropped — suite green throughout. This
 * generalises the same instrument: apply one textual mutation to one source file, run the spec
 * files that cover it, restore, and require the run to have FAILED. A mutant that stays green
 * fails the gate and names the guard.
 *
 * MANIFEST discipline, inherited from the sibling harness:
 *   - `find` must match the source EXACTLY once. A drifted anchor is NOT APPLIED and fatal —
 *     a silently unapplied mutant reads exactly like a healthy one.
 *   - `killedBy` must name the spec file(s) that actually fail under the mutation, relative to the
 *     suite. Deriving it is not guesswork: apply the mutant, run the suite under
 *     `--reporter=json`, and read back which files failed. A stale entry matches no test file and
 *     the run CRASHES rather than passing quietly, and check-guard-mutants.spec.mjs asserts every
 *     one of them still exists at PR time, for free.
 *   - Those spec files must pass unmutated first (BASELINE). A suite that is red for another
 *     reason would report every mutant as killed and measure nothing. The baseline covers exactly
 *     the files the mutants use, because a test no mutant runs cannot skew a verdict either way.
 *   - A run that produces no vitest summary is CRASHED, not killed. A compile error in the
 *     mutated file also reads as a failed run, so every `replace` below is code that COMPILES —
 *     a mutant killed by tsc would be killed for the wrong reason.
 *
 * Cost: one run of the spec files named by `killedBy` per mutant, serial. Serial is still the
 * right call — a worker pool is more harness to own, and two mutants cannot share a checkout
 * anyway because each is an in-place edit to the source tree they both read.
 *
 * `killedBy` is what keeps serial affordable, and it was not always there. This gate ran each
 * mutant against its ENTIRE package suite, which on a CI runner is 37.5s for packages/Server —
 * 15 mutants and a baseline deep, 600s, two thirds of the whole `build-and-test` job and the
 * reason it took fifteen minutes. Almost none of that was testing: Server's 996 tests run in
 * 800ms, and the other ~89s is vitest collecting 78 spec files, of which one or two can possibly
 * observe an edit to one source file.
 *
 * Serial per checkout, but not per pull request any more. Past 200 mutants the gate took 22–33
 * minutes of `build-and-test`, so it moved to its own workflow (.github/workflows/guard-mutants.yml):
 * a pull request runs only the mutants its diff can reach (`selectMutants`, below), split across
 * parallel jobs with `--shard`, each in its own checkout; a push, the nightly and a dispatch run
 * them all. Run locally with no arguments it still runs every mutant; `--base origin/next --head
 * HEAD` runs what a branch's commits can reach. Any bad argument prints the usage and exits 2.
 *
 * Node stdlib only and no build step, like its sibling, so CI runs it without an install step of
 * its own — but the package suites it runs DO need the workspace built, since they import each
 * other's dist. Run after `pnpm run build:packages`. Planning (`--plan`) reads only git and the
 * source tree, so it needs neither the install nor the build.
 */
import { readFileSync, writeFileSync, readdirSync, statSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { join, dirname, posix } from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO_ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const SUITE_TIMEOUT_MS = 180_000;

/**
 * Every entry is a guard the codebase calls load-bearing, expressed as the smallest COMPILING edit
 * that removes it. `behaviour` says what the reader loses, because that is what a SURVIVED message
 * has to tell someone who has never read the source.
 */
export const MUTANTS = [
  // --- respondent submission: the ONE ownership rule on the anonymous write path -------------
  {
    name: 'scope/ownership-gate-neutralised',
    behaviour: 'a caller may only act on a response their own session owns, or an unowned one',
    file: 'packages/CoreEntitiesServer/src/submission/persistence.ts',
    find: "  if (owner === '' || owner === foldId(caller.sessionId)) {",
    replace: "  if (true || owner === '' || owner === foldId(caller.sessionId)) {",
    suite: 'packages/CoreEntitiesServer',
    killedBy: [
      'src/submission/__tests__/response-scope-ownership.spec.ts',
      'src/engines/__tests__/submission/session-ownership.spec.ts',
    ],
  },
  {
    name: 'scope/absent-credential-more-permissive-than-a-wrong-one',
    behaviour: 'a MISSING session header is refused exactly as a forged one is — never treated as a match',
    file: 'packages/CoreEntitiesServer/src/submission/persistence.ts',
    find: "  if (owner === '' || owner === foldId(caller.sessionId)) {",
    replace: "  if (owner === '' || foldId(caller.sessionId) === '' || owner === foldId(caller.sessionId)) {",
    suite: 'packages/CoreEntitiesServer',
    killedBy: [
      'src/submission/__tests__/response-scope-ownership.spec.ts',
      'src/engines/__tests__/submission/session-ownership.spec.ts',
    ],
  },
  {
    name: 'scope/blank-jwt-scope-matches-nothing',
    behaviour: 'a session with no response scope is admitted to no row — an empty claim is not a key',
    file: 'packages/CoreEntitiesServer/src/submission/persistence.ts',
    find: "  return scope !== '' && scope === foldId(response.ID);",
    replace: "  return scope === foldId(response.ID);",
    suite: 'packages/CoreEntitiesServer',
    killedBy: ['src/submission/__tests__/response-scope-ownership.spec.ts'],
  },
  // --- respondent-host: the two defects the #138 design review found -------------------------
  {
    name: 'resume/consumed-pointer-must-not-clear-the-cookie',
    behaviour: 'a second tab losing the redeem race leaves the winner\'s rotated pointer alone, so the real draft is not orphaned',
    file: 'packages/Server/src/respondent-host/device-resume.service.ts',
    find: "  if (errorCode === 'consumed') {\n    return { status: 410, reason: 'open-elsewhere' };\n  }",
    replace: "  if (errorCode === 'consumed') {\n    return { status: 410, reason: 'open-elsewhere', setCookie: deps.clearCookie() };\n  }",
    suite: 'packages/Server',
    killedBy: ['src/respondent-host/__tests__/device-resume.service.spec.ts'],
  },
  {
    name: 'resume/distribution-read-failure-must-not-clear-the-cookie',
    behaviour: 'a transient distribution read failure never clears the browser\'s resume cookie — only proof that the link is absent or disabled may destroy the pointer',
    file: 'packages/Server/src/respondent-host/device-resume.service.ts',
    find: "  if (found.lookup === 'unavailable') {\n    return { status: 410, reason: 'redeem-failed' };\n  }",
    replace: "  if (found.lookup === 'unavailable') {\n    return { status: 410, reason: 'disabled', setCookie: deps.clearCookie() };\n  }",
    suite: 'packages/Server',
    killedBy: ['src/respondent-host/__tests__/device-resume.service.spec.ts'],
  },
  {
    name: 'resume/failed-distribution-read-collapsed-into-absent',
    behaviour: 'a failed FormDistribution RunView returns unavailable, never absent — collapsing the two lets runResume clear the browser\'s resume cookie on a database blip',
    file: 'packages/Server/src/respondent-host/resume-deps.ts',
    find: "    return { lookup: 'unavailable' };",
    replace: "    return { lookup: 'absent' };",
    suite: 'packages/Server',
    killedBy: ['src/respondent-host/__tests__/resume-deps.spec.ts'],
  },
  {
    name: 'resume/remember-requires-the-owning-session-id',
    behaviour: 'a device pointer is never minted on a bare response id — the header is a first sitting\'s only ownership proof',
    file: 'packages/Server/src/respondent-host/device-resume.service.ts',
    find: "  if (!args.responseId || !args.sessionId.trim()) {",
    replace: "  if (!args.responseId) {",
    suite: 'packages/Server',
    killedBy: ['src/respondent-host/__tests__/device-resume.service.spec.ts'],
  },
  {
    name: 'resume/pointer-to-a-live-draft-is-not-replaced',
    behaviour: 'a pointer naming another LIVE draft is never overwritten, so a losing tab cannot abandon the real one',
    file: 'packages/Server/src/respondent-host/device-resume.service.ts',
    find: "  const held = await heldPointer(deps, args);\n  if (held.conflict) {",
    replace: "  const held = await heldPointer(deps, args);\n  if (held.conflict && false) {",
    suite: 'packages/Server',
    killedBy: ['src/respondent-host/__tests__/device-resume.service.spec.ts'],
  },
  // --- public-submit: a half-understood snapshot is never served to a respondent ------------
  {
    name: 'resume/superseded-pointer-not-retired',
    behaviour: 'a re-mint retires the invite it supersedes, so one draft never has two live pointers',
    file: 'packages/Server/src/respondent-host/device-resume.service.ts',
    find: "    await deps.revokeInvite({ inviteId: held.supersededInviteId, responseId: args.responseId });",
    replace: "    void held.supersededInviteId;",
    suite: 'packages/Server',
    killedBy: ['src/respondent-host/__tests__/device-resume.service.spec.ts'],
  },
  {
    name: 'resume/cross-link-draft-admitted',
    behaviour: 'a draft whose KNOWN link is not the slug in hand is refused a pointer',
    file: 'packages/Server/src/respondent-host/device-resume.service.ts',
    find: "  if (rowLink !== '' && rowLink !== foldId(distribution.id)) {",
    replace: "  if (false && rowLink !== '' && rowLink !== foldId(distribution.id)) {",
    suite: 'packages/Server',
    killedBy: ['src/respondent-host/__tests__/device-resume.service.spec.ts'],
  },
  {
    name: 'snapshot/malformed-question-dropped-instead-of-failing',
    behaviour: 'one malformed QUESTION fails the whole snapshot rather than silently vanishing from the form',
    file: 'packages/CoreEntitiesServer/src/shared/snapshot-parser.ts',
    find: '    if (!q) {\n      return undefined;\n    }',
    replace: '    if (!q) {\n      continue;\n    }',
    suite: 'packages/CoreEntitiesServer',
    killedBy: ['src/shared/__tests__/snapshot-parser.spec.ts'],
  },
  // --- respondent-host door: the refusals that happen BEFORE a credential is minted ----------
  {
    name: 'door/version-read-failure-reported-as-unpublished',
    behaviour: 'a FAILED published-version read is 502 redeem-failed, never 409 "not published yet"',
    file: 'packages/Server/src/respondent-host/redeem.service.ts',
    find: '  if (published === undefined) {\n    return { ok: false, reason: \'redeem-failed\' };\n  }',
    replace: '  if (false) {\n    return { ok: false, reason: \'redeem-failed\' };\n  }',
    suite: 'packages/Server',
    killedBy: ['src/respondent-host/__tests__/redeem.service.spec.ts'],
  },
  {
    name: 'door/missing-credential-outranked-by-the-calendar',
    behaviour: 'a link with no PublicLinkToken is "not ready", ahead of any not-yet-open or full reason',
    file: 'packages/Server/src/respondent-host/redeem.service.ts',
    find: "  const rawToken = personalToken ?? dist.PublicLinkToken;\n  if (!rawToken) {\n    return { verdict: 'refuse', reason: 'no-token' };\n  }",
    replace: "  const rawToken = personalToken ?? dist.PublicLinkToken ?? 'guard-neutralised';",
    suite: 'packages/Server',
    killedBy: ['src/respondent-host/__tests__/redeem.service.spec.ts'],
  },
  {
    name: 'door/opening-time-not-checked-for-being-future',
    behaviour: 'an opening time that is not ahead of the reader is not named, and sets no Retry-After',
    file: 'packages/Server/src/respondent-host/error-view.ts',
    find: '  const knowsWhen = opensAt !== undefined && !Number.isNaN(opensAt.getTime()) && opensAt > now;',
    replace: '  const knowsWhen = opensAt !== undefined && !Number.isNaN(opensAt.getTime());',
    suite: 'packages/Server',
    killedBy: ['src/respondent-host/__tests__/middleware-error-view.spec.ts'],
  },
  {
    name: 'door/retry-after-dropped',
    behaviour: 'a temporary refusal puts Retry-After on the wire, so a monitor records "later" not "gone"',
    file: 'packages/Server/src/respondent-host/error-view.ts',
    find: "  if (view.retryAfter) {",
    replace: "  if (false) {",
    suite: 'packages/Server',
    killedBy: ['src/respondent-host/__tests__/middleware-error-view.spec.ts'],
  },
  // --- BuilderStateService: one failed step never poisons a row's save chain (final review I3) ---
  {
    name: 'builder/chain-slot-rejects',
    behaviour: "a rejected step in a row's save chain does not reject the saves queued behind it",
    file: 'packages/Angular/src/lib/builder/builder-state.service.ts',
    find: '    const next = result\n      .then(\n        () => undefined,\n        () => undefined,\n      )',
    replace: '    const next = result\n      .then(\n        () => undefined,\n      )',
    suite: 'packages/Angular',
    killedBy: ['src/lib/builder/builder-state.save.spec.ts'],
  },
  {
    name: 'builder/thrown-save-unreported',
    behaviour: 'a THROWN field save is reported to the author, not dropped with the detached promise',
    file: 'packages/Angular/src/lib/builder/builder-state.service.ts',
    find: "      this._lastFailure.set(`Could not ${action}. ${reason}`);\n      return false;",
    replace: '      return false;',
    suite: 'packages/Angular',
    killedBy: ['src/lib/builder/builder-state.save.spec.ts'],
  },
  // --- identified respondents: an Email distribution's links are personal ---------------------
  {
    name: 'provisioning/email-distribution-gets-shared-token',
    behaviour: 'an Email distribution never holds a shared anonymous token, even when the host lists Email as linkable',
    file: 'packages/CoreEntitiesServer/src/magic-link/provisioning-decision.ts',
    find: '  const linkable = !PERSONAL_INVITE_CHANNELS.has(state.channelType) && config.linkableChannels.has(state.channelType);',
    replace: '  const linkable = config.linkableChannels.has(state.channelType);',
    suite: 'packages/CoreEntitiesServer',
    killedBy: ['src/magic-link/__tests__/provisioning-decision.spec.ts'],
  },
  {
    name: 'recipients/closeat-change-skips-invite-sync',
    behaviour: 'moving a distribution CloseAt moves its emailed recipient links with it, so they neither die early nor outlive the survey',
    file: 'packages/CoreEntitiesServer/src/magic-link/FormDistributionEntityServer.ts',
    find: '    if (closeAtMoved) {\n      await this.syncRecipientInviteExpiry();',
    replace: '    if (false && closeAtMoved) {\n      await this.syncRecipientInviteExpiry();',
    suite: 'packages/CoreEntitiesServer',
    killedBy: ['src/magic-link/__tests__/FormDistributionEntityServer.behaviour.spec.ts'],
  },
  // --- MagicLinkInviteMinter: a resource-share invite is never minted without its resource type ---
  {
    name: 'minter/mints-without-a-resource-type',
    behaviour: 'a form link is refused, not minted, when no MJ: Resource Types row resolves for the scoped entity — MJ 6.3 will not redeem such an invite',
    file: 'packages/Server/src/magic-link/MagicLinkInviteMinter.ts',
    find: "    if ('message' in resourceType) {",
    replace: "    if (false && 'message' in resourceType) {",
    suite: 'packages/Server',
    killedBy: ['src/magic-link/__tests__/MagicLinkInviteMinter.spec.ts'],
  },
  {
    name: 'minter/failed-resource-type-read-reported-as-none-registered',
    behaviour: 'a failed read of MJ: Resource Types is reported as a failed read, not as "run the Forms migrations"',
    file: 'packages/Server/src/magic-link/MagicLinkInviteMinter.ts',
    find: '    if (!result.Success) {\n      return {\n        message: `Could not read',
    replace: '    if (false && !result.Success) {\n      return {\n        message: `Could not read',
    suite: 'packages/Server',
    killedBy: ['src/magic-link/__tests__/MagicLinkInviteMinter.spec.ts'],
  },
  // --- FormDistributionEntityServer: the credential columns are server-owned -----------------
  {
    name: 'hook/client-write-guard-neutralised',
    behaviour: 'a client write of MagicLinkInviteID / PublicLinkToken / ResponseCount is refused before super.Save()',
    file: 'packages/CoreEntitiesServer/src/magic-link/FormDistributionEntityServer.ts',
    find: '  private refuseClientServerColumnWrites(): void {\n    if (this.credentialWriteInFlight) {',
    replace: '  private refuseClientServerColumnWrites(): void {\n    if (true) { return; }\n    if (this.credentialWriteInFlight) {',
    suite: 'packages/CoreEntitiesServer',
    killedBy: ['src/magic-link/__tests__/FormDistributionEntityServer.behaviour.spec.ts'],
  },
  {
    name: 'hook/token-rule-inverted',
    behaviour: 'a client may CLEAR PublicLinkToken (the reissue request) but never SET one',
    file: 'packages/CoreEntitiesServer/src/magic-link/FormDistributionEntityServer.ts',
    find: "    if (token?.Dirty && token.Value !== null && token.Value !== '') {",
    replace: "    if (token?.Dirty && (token.Value === null || token.Value === '')) {",
    suite: 'packages/CoreEntitiesServer',
    killedBy: ['src/magic-link/__tests__/FormDistributionEntityServer.behaviour.spec.ts'],
  },
  {
    name: 'hook/invite-id-restored-from-old-value',
    behaviour: 'a dirty MagicLinkInviteID is restored to its OLD value, not trusted',
    file: 'packages/CoreEntitiesServer/src/magic-link/FormDistributionEntityServer.ts',
    find: '    if (invite?.Dirty) {',
    replace: '    if (invite?.Dirty && !invite.OldValue) {',
    suite: 'packages/CoreEntitiesServer',
    killedBy: ['src/magic-link/__tests__/FormDistributionEntityServer.behaviour.spec.ts'],
  },
  {
    name: 'hook/create-strip',
    behaviour: 'a credential supplied on CREATE is stripped',
    file: 'packages/CoreEntitiesServer/src/magic-link/FormDistributionEntityServer.ts',
    find: '      if (this.MagicLinkInviteID || this.PublicLinkToken) {',
    replace: '      if (false) {',
    suite: 'packages/CoreEntitiesServer',
    killedBy: ['src/magic-link/__tests__/FormDistributionEntityServer.behaviour.spec.ts'],
  },
  {
    name: 'hook/reentrancy-guard-finally',
    behaviour: 'the in-flight guard is reset in a finally, so a throw cannot wedge the record',
    file: 'packages/CoreEntitiesServer/src/magic-link/FormDistributionEntityServer.ts',
    find: '    } finally {\n      this.credentialWriteInFlight = false;\n    }',
    replace: '    } finally {\n      /* wedged */\n    }',
    suite: 'packages/CoreEntitiesServer',
    killedBy: ['src/magic-link/__tests__/FormDistributionEntityServer.behaviour.spec.ts'],
  },
  {
    name: 'hook/delete-before-revoke',
    behaviour: 'inside the transaction, Delete() runs super.Delete FIRST — a refused delete then commits no revoke',
    file: 'packages/CoreEntitiesServer/src/magic-link/FormDistributionEntityServer.ts',
    // A real, compiling reorder: revoke first, then delete. A refused delete then returns false and
    // the transaction COMMITS the revoke — a live link's credential dead over a bounced delete.
    find: "        if (!(await super.Delete(options))) {\n          return false;\n        }\n        const revoked = await minter.RevokeAnonymousInvite({ inviteId, resourceId: distributionId }, contextUser, host);",
    replace: "        const revoked = await minter.RevokeAnonymousInvite({ inviteId, resourceId: distributionId }, contextUser, host);\n        if (!(await super.Delete(options))) {\n          return false;\n        }",
    suite: 'packages/CoreEntitiesServer',
    killedBy: ['src/magic-link/__tests__/FormDistributionEntityServer.behaviour.spec.ts'],
  },
  {
    name: 'hook/delete-revoke-outside-transaction',
    behaviour: "the revoke is created on the row's own provider, so it joins the delete's transaction",
    file: 'packages/CoreEntitiesServer/src/magic-link/FormDistributionEntityServer.ts',
    find: "        const revoked = await minter.RevokeAnonymousInvite({ inviteId, resourceId: distributionId }, contextUser, host);",
    replace: "        const revoked = await minter.RevokeAnonymousInvite({ inviteId, resourceId: distributionId }, contextUser);",
    suite: 'packages/CoreEntitiesServer',
    killedBy: ['src/magic-link/__tests__/FormDistributionEntityServer.behaviour.spec.ts'],
  },
  {
    name: 'hook/delete-revoke-failure-swallowed',
    behaviour: 'a failed revoke rolls the delete back and refuses it, rather than committing an orphan',
    file: 'packages/CoreEntitiesServer/src/magic-link/FormDistributionEntityServer.ts',
    find: "        if (!revoked.success) {\n          throw new Error(revoked.message ?? 'unknown error');\n        }",
    replace: "        if (!revoked.success) {\n          LogError(revoked.message ?? 'unknown error');\n        }",
    suite: 'packages/CoreEntitiesServer',
    killedBy: ['src/magic-link/__tests__/FormDistributionEntityServer.behaviour.spec.ts'],
  },
  // --- FormDistributionEntityServer: a save carries the STORED pair, and writers take turns on a row lock
  {
    name: 'hook/adopt-neutralised',
    behaviour: 'an update re-reads the credential pair from the store, so a stale instance cannot revert a rotation',
    file: 'packages/CoreEntitiesServer/src/magic-link/FormDistributionEntityServer.ts',
    find: "  private async adoptStoredServerColumns(): Promise<void> {\n    if (this.credentialWriteInFlight || !this.IsSaved) {",
    replace: "  private async adoptStoredServerColumns(): Promise<void> {\n    if (true) { return; }\n    if (this.credentialWriteInFlight || !this.IsSaved) {",
    suite: 'packages/CoreEntitiesServer',
    killedBy: ['src/magic-link/__tests__/FormDistributionEntityServer.behaviour.spec.ts'],
  },
  {
    name: 'hook/adopt-keeps-loaded-count',
    behaviour: 'an update carries the STORED ResponseCount, so a stale save cannot roll the quota counter back (final review I2)',
    file: 'packages/CoreEntitiesServer/src/magic-link/FormDistributionEntityServer.ts',
    find: '    this.ResponseCount = stored.ResponseCount;',
    replace: '    void stored.ResponseCount;',
    suite: 'packages/CoreEntitiesServer',
    killedBy: ['src/magic-link/__tests__/FormDistributionEntityServer.behaviour.spec.ts'],
  },
  {
    name: 'hook/client-count-write-kept',
    behaviour: 'a client change to ResponseCount on an update is put back and logged',
    file: 'packages/CoreEntitiesServer/src/magic-link/FormDistributionEntityServer.ts',
    find: '      this.ResponseCount = Number(count.OldValue);',
    replace: '      void count;',
    suite: 'packages/CoreEntitiesServer',
    killedBy: ['src/magic-link/__tests__/FormDistributionEntityServer.behaviour.spec.ts'],
  },
  {
    name: 'hook/adopt-drops-clear',
    behaviour: 'adopting the stored pair keeps a token this client CLEARED — the reissue request survives',
    file: 'packages/CoreEntitiesServer/src/magic-link/FormDistributionEntityServer.ts',
    find: '    this.PublicLinkToken = clearRequested ? null : stored.PublicLinkToken;',
    replace: '    this.PublicLinkToken = stored.PublicLinkToken;',
    suite: 'packages/CoreEntitiesServer',
    killedBy: ['src/magic-link/__tests__/FormDistributionEntityServer.behaviour.spec.ts'],
  },
  {
    name: 'hook/turn-outside-transaction',
    behaviour: 'an update runs inside one transaction, so the row lock it takes is held until the save commits',
    file: 'packages/CoreEntitiesServer/src/magic-link/FormDistributionEntityServer.ts',
    find: '      return await RunInEntityTransaction(this.ProviderToUse, () => this.saveAndProvision(options, host));',
    replace: '      return await this.saveAndProvision(options, host);',
    suite: 'packages/CoreEntitiesServer',
    killedBy: ['src/magic-link/__tests__/FormDistributionEntityServer.behaviour.spec.ts'],
  },
  {
    name: 'hook/provision-host-dropped',
    behaviour: "an update save hands the minter the row's provider, so a rolled-back save (or archive) undoes its invite writes",
    file: 'packages/CoreEntitiesServer/src/magic-link/FormDistributionEntityServer.ts',
    find: '      return await RunInEntityTransaction(this.ProviderToUse, () => this.saveAndProvision(options, host));',
    replace: '      return await RunInEntityTransaction(this.ProviderToUse, () => this.saveAndProvision(options));',
    suite: 'packages/CoreEntitiesServer',
    killedBy: [
      'src/magic-link/__tests__/FormDistributionEntityServer.behaviour.spec.ts',
      'src/entities/__tests__/FormEntityServer.behaviour.spec.ts',
    ],
  },
  {
    name: 'entities/skip-async-validation-unguarded',
    behaviour: 'a save with SkipAsyncValidation: true still runs the invariants (MJ would skip ValidateAsync)',
    file: 'packages/CoreEntitiesServer/src/entities/entity-refusal.ts',
    find: "  const skipped = options?.ReplayOnly ? 'ReplayOnly' : options?.SkipAsyncValidation === true ? 'SkipAsyncValidation' : null;",
    replace: "  const skipped = options?.ReplayOnly ? 'ReplayOnly' : null;",
    suite: 'packages/CoreEntitiesServer',
    killedBy: [
      'src/entities/__tests__/FormVersionEntityServer.behaviour.spec.ts',
      'src/entities/__tests__/FormEntityServer.behaviour.spec.ts',
      'src/magic-link/__tests__/FormDistributionEntityServer.behaviour.spec.ts',
    ],
  },
  {
    name: 'entities/untracked-update-trusted',
    behaviour: 'with TrackRecordChanges off, an update is refused rather than trusting client-supplied old values',
    file: 'packages/CoreEntitiesServer/src/entities/entity-refusal.ts',
    find: '  if (!entity.IsSaved || tracksStoredValues(entity)) {',
    replace: '  if (true) {',
    suite: 'packages/CoreEntitiesServer',
    killedBy: [
      'src/entities/__tests__/FormVersionEntityServer.behaviour.spec.ts',
      'src/entities/__tests__/FormEntityServer.behaviour.spec.ts',
    ],
  },
  {
    name: 'hook/row-lock-dropped',
    behaviour: 'the credential re-read takes an update lock, so a second writer of the row waits its turn',
    // On SQL Server the locked re-read is spFormDistributionReadServerColumnsLocked (#338), so the
    // lock hint lives in the migration, not in FormDistributionEntityServer.ts.
    file: 'migrations/V202610222300__v0.16.x__Roles_Only_Guarded_Write_Sprocs.sql',
    find: '    SELECT [MagicLinkInviteID], [PublicLinkToken], [ResponseCount] FROM [${flyway:defaultSchema}].[FormDistribution] WITH (UPDLOCK, HOLDLOCK) WHERE [ID] = @ID;',
    replace: '    SELECT [MagicLinkInviteID], [PublicLinkToken], [ResponseCount] FROM [${flyway:defaultSchema}].[FormDistribution] WHERE [ID] = @ID;',
    suite: 'packages/CoreEntitiesServer',
    killedBy: ['src/shared/__tests__/guarded-write-sprocs.migration.spec.ts'],
  },
  {
    name: 'hook/origins-grammar-neutralised',
    behaviour: 'a write of AllowedOrigins holding a non-origin entry is refused, for every writer',
    file: 'packages/CoreEntitiesServer/src/magic-link/FormDistributionEntityServer.ts',
    find: '      const refusal = allowedOriginsRefusal(this.AllowedOrigins);',
    replace: '      const refusal = null;',
    suite: 'packages/CoreEntitiesServer',
    killedBy: ['src/magic-link/__tests__/FormDistributionEntityServer.behaviour.spec.ts'],
  },
  // --- FormDistributionEntityServer: the context is built from the columns of the same meaning --
  {
    name: 'hook/ctx-isactive-mismapped',
    behaviour: "the decision reads the row's IsActive, not a constant",
    file: 'packages/CoreEntitiesServer/src/magic-link/FormDistributionEntityServer.ts',
    find: '          isActive: this.IsActive,',
    replace: '          isActive: true,',
    suite: 'packages/CoreEntitiesServer',
    killedBy: ['src/magic-link/__tests__/FormDistributionEntityServer.behaviour.spec.ts'],
  },
  {
    name: 'hook/ctx-closeat-dropped',
    behaviour: "the mint is bounded by the row's CloseAt",
    file: 'packages/CoreEntitiesServer/src/magic-link/FormDistributionEntityServer.ts',
    find: '          closeAt: this.CloseAt,',
    replace: '          closeAt: null,',
    suite: 'packages/CoreEntitiesServer',
    killedBy: ['src/magic-link/__tests__/FormDistributionEntityServer.behaviour.spec.ts'],
  },
  // --- Form / FormVersion entity server subclasses: invariants for every writer (#303 §7) -----
  {
    name: 'entities/version-insert-engine-check-dropped',
    behaviour: 'only the publishing engine may create a FormVersion as Published (DW5)',
    file: 'packages/CoreEntitiesServer/src/entities/form-version-rules.ts',
    find: "  if (write.status === 'Draft' || write.authorizedByEngine) {",
    replace: '  if (true) {',
    suite: 'packages/CoreEntitiesServer',
    killedBy: [
      'src/entities/__tests__/form-version-rules.spec.ts',
      'src/entities/__tests__/FormVersionEntityServer.behaviour.spec.ts',
    ],
  },
  {
    name: 'entities/version-snapshot-unfrozen',
    behaviour: 'DefinitionSnapshot / VersionNumber / FormID never change on a Published or Retired version (DW5)',
    file: 'packages/CoreEntitiesServer/src/entities/FormVersionEntityServer.ts',
    find: '      changedFields: changedFields(this, FROZEN_VERSION_FIELDS),',
    replace: '      changedFields: [],',
    suite: 'packages/CoreEntitiesServer',
    killedBy: ['src/entities/__tests__/FormVersionEntityServer.behaviour.spec.ts'],
  },
  {
    name: 'entities/version-entering-published-allows-corrupt-snapshot',
    behaviour: 'a FormVersion entering Published or InReview must carry a valid JSON object DefinitionSnapshot, even for the engine (#146)',
    file: 'packages/CoreEntitiesServer/src/entities/form-version-rules.ts',
    find: '  if (!enteringLiveOrReview || write.definitionSnapshot === undefined || isJsonObjectSnapshot(write.definitionSnapshot)) {',
    replace: '  if (true) {',
    suite: 'packages/CoreEntitiesServer',
    killedBy: [
      'src/entities/__tests__/form-version-rules.spec.ts',
      'src/entities/__tests__/FormVersionEntityServer.behaviour.spec.ts',
    ],
  },
  {
    name: 'entities/archive-leaves-distributions-open',
    behaviour: 'archiving a form closes its Active distributions in the same transaction (DW15)',
    file: 'packages/CoreEntitiesServer/src/entities/FormEntityServer.ts',
    find: '        await this.CloseActiveDistributions();',
    replace: '        /* distributions left open */',
    suite: 'packages/CoreEntitiesServer',
    killedBy: ['src/entities/__tests__/FormEntityServer.behaviour.spec.ts'],
  },
  // --- provision-runner: the reissue is one save ----------------------------------------------
  {
    name: 'runner/reissue-single-save',
    behaviour: 'a reissue writes the new pair in ONE save, never an intermediate (null, null)',
    file: 'packages/CoreEntitiesServer/src/magic-link/provision-runner.ts',
    find: "    const revoked = await revokeInvite(ctx, minter, contextUser);\n    if (revoked !== 'revoked') {\n      return { result: revoked, inviteId: ctx.magicLinkInviteId ?? undefined };\n    }\n    return issueCredential(",
    replace: "    const revoked = await revokeInvite(ctx, minter, contextUser);\n    if (revoked !== 'revoked') {\n      return { result: revoked, inviteId: ctx.magicLinkInviteId ?? undefined };\n    }\n    await persistCredential(null);\n    return issueCredential(",
    suite: 'packages/CoreEntitiesServer',
    killedBy: [
      'src/magic-link/__tests__/FormDistributionEntityServer.behaviour.spec.ts',
      'src/magic-link/__tests__/provision-runner.spec.ts',
    ],
  },
  // --- FormPublishingEngine / Forms.PublishForm: the one writer that publishes (#303) ----------
  {
    name: 'engine/publish-skips-rule-gate',
    behaviour: 'a form whose rules are broken is refused, with the rules named, and nothing is written',
    file: 'packages/CoreEntitiesServer/src/engines/FormPublishingEngine.ts',
    find: '    if (broken.length > 0) {',
    replace: '    if (false && broken.length > 0) {',
    suite: 'packages/CoreEntitiesServer',
    killedBy: ['src/engines/__tests__/FormPublishingEngine.spec.ts'],
  },
  {
    name: 'engine/publish-skips-snapshot-parse-check',
    behaviour: 'a form whose snapshot fails parsePublishedDefinition is refused before publishing, naming the form (#146)',
    file: 'packages/CoreEntitiesServer/src/engines/FormPublishingEngine.ts',
    find: "  if (typeof serialized !== 'string' || !parsePublishedDefinition(serialized)) {",
    replace: "  if (typeof serialized !== 'string') {",
    suite: 'packages/CoreEntitiesServer',
    killedBy: [
      'src/engines/__tests__/FormPublishingEngine.spec.ts',
      'src/engines/__tests__/FormPublishingEngine.review.spec.ts',
    ],
  },
  {
    name: 'engine/settle-review-promotes-corrupt-snapshot',
    behaviour: 'approving an InReview version whose DefinitionSnapshot fails parsePublishedDefinition settles as Rejected without retiring the incumbent (#146)',
    file: 'packages/CoreEntitiesServer/src/engines/FormPublishingEngine.ts',
    find: '    if (!parsePublishedDefinition(version.DefinitionSnapshot)) {',
    replace: '    if (false && !parsePublishedDefinition(version.DefinitionSnapshot)) {',
    suite: 'packages/CoreEntitiesServer',
    killedBy: ['src/engines/__tests__/FormPublishingEngine.review.spec.ts'],
  },
  {
    name: 'engine/unit-of-work-outside-transaction',
    behaviour: 'an engine unit of work is one transaction: a failure part-way leaves nothing written (publish and build)',
    file: 'packages/CoreEntitiesServer/src/engines/engine-guards.ts',
    find: '      return await RunInEntityTransaction(provider, async () => {',
    replace: '      return await (async (run: () => Promise<T>) => run())(async () => {',
    suite: 'packages/CoreEntitiesServer',
    killedBy: [
      'src/engines/__tests__/FormPublishingEngine.spec.ts',
      'src/engines/__tests__/FormAuthoringEngine.spec.ts',
      'src/engines/__tests__/FormAuthoringEngine.clone.spec.ts',
    ],
  },
  {
    name: 'engine/flag-left-raised',
    behaviour: 'the engine privilege covers one save only: AuthorizedByEngine is lowered again whatever the save did',
    file: 'packages/CoreEntitiesServer/src/engines/engine-guards.ts',
    find: '  } finally {\n    entity.AuthorizedByEngine = false;\n  }',
    replace: '  } finally {\n    void entity;\n  }',
    suite: 'packages/CoreEntitiesServer',
    killedBy: ['src/engines/__tests__/engine-guards.spec.ts'],
  },
  {
    name: 'engine/transaction-failure-reaches-caller',
    behaviour: "a failed BEGIN or COMMIT reaches the caller as a fixed sentence, never the driver's text (Task 6 carry)",
    file: 'packages/CoreEntitiesServer/src/engines/engine-guards.ts',
    find: '      throw new EngineTransactionFailure(err);',
    replace: '      throw err;',
    suite: 'packages/CoreEntitiesServer',
    killedBy: ['src/engines/__tests__/engine-guards.spec.ts'],
  },
  // --- Task 7 fix round: the run row as the event's idempotency record --------------------------
  {
    name: 'dispatch/transient-failure-recorded-terminal',
    behaviour: 'a transient step failure leaves its run Pending (re-run on redelivery); only a permanent one is Failed',
    file: 'packages/CoreEntitiesServer/src/automation/dispatch-automation.ts',
    find: "    await closeRun(run, retryable ? 'Pending' : 'Failed', message, error instanceof AutomationFailure ? error.outcome : {});",
    replace: "    await closeRun(run, 'Failed', message, error instanceof AutomationFailure ? error.outcome : {});",
    suite: 'packages/CoreEntitiesServer',
    killedBy: ['src/automation/__tests__/dispatch-automation.spec.ts'],
  },
  {
    name: 'dispatch/success-recorded-once-or-never',
    behaviour: "a succeeded step's run row is closed with a capped retry, so one dropped write does not re-run the step",
    file: 'packages/CoreEntitiesServer/src/automation/dispatch-automation.ts',
    find: '  for (let attempt = 1; attempt <= MAX_SUCCESS_RECORD_ATTEMPTS; attempt++) {',
    replace: '  for (let attempt = 1; attempt <= 1; attempt++) {',
    suite: 'packages/CoreEntitiesServer',
    killedBy: ['src/automation/__tests__/dispatch-automation.spec.ts'],
  },
  {
    name: 'runner/redelivery-forgets-a-halting-failure',
    behaviour: 'a permanent failure that halted later sync steps halts them on every redelivery too',
    file: 'packages/CoreEntitiesServer/src/automation/automation-runner.ts',
    find: '      if (haltsLaterSteps(planned)) {',
    replace: '      if (false && haltsLaterSteps(planned)) {',
    suite: 'packages/CoreEntitiesServer',
    killedBy: ['src/automation/__tests__/automation-runner.spec.ts'],
  },
  {
    name: 'drain/last-attempt-leaves-rows-running',
    behaviour: "on an event's last attempt a retry is dead-lettered and its open rows closed, never left Running",
    file: 'packages/CoreEntitiesServer/src/automation/outbox/drain.ts',
    find: '  if (outcome.kind !== \'retry\' || event.AttemptCount < MAX_ATTEMPTS) {',
    replace: '  if (true) {',
    suite: 'packages/CoreEntitiesServer',
    killedBy: ['src/automation/outbox/__tests__/drain.spec.ts'],
  },
  {
    name: 'automation/stale-partial-delivery-runs',
    behaviour: 'a partial-save delivery whose response is already Complete is stale: it runs nothing and writes no run row',
    file: 'packages/CoreEntitiesServer/src/engines/automation-run.ts',
    find: "  if (request.trigger === 'OnPartial' && loaded.response.Status === 'Complete') {",
    replace: "  if (false && request.trigger === 'OnPartial' && loaded.response.Status === 'Complete') {",
    suite: 'packages/CoreEntitiesServer',
    killedBy: ['src/engines/__tests__/FormAutomationEngine.run.spec.ts'],
  },
  {
    name: 'claim/older-event-overtaken',
    behaviour: "an event is never claimed while an older event of the same response is still Pending or Running, so a partial save's run never overtakes the final's",
    file: 'packages/CoreEntitiesServer/src/automation/outbox/claim.ts',
    find: '    ` AND NOT EXISTS (SELECT 1 FROM ${table} o WHERE o.${q(\'FormResponseID\')} = e.${q(\'FormResponseID\')}` +',
    replace: '    ` AND (1 = 1 OR EXISTS (SELECT 1 FROM ${table} o WHERE o.${q(\'FormResponseID\')} = e.${q(\'FormResponseID\')}` +',
    suite: 'packages/CoreEntitiesServer',
    killedBy: ['src/automation/outbox/__tests__/claim.spec.ts'],
  },
  {
    name: 'claim/first-attempt-waits-on-host-clock',
    behaviour: "a never-attempted event is due at once, so an API host whose clock runs ahead of the database cannot hide a final from its post-commit drain",
    // On SQL Server the claim is spFormAutomationEventClaim (#338): the due rule lives in the migration.
    file: 'migrations/V202610222300__v0.16.x__Roles_Only_Guarded_Write_Sprocs.sql',
    find: '(e.[AttemptCount] = 0 OR e.[NextAttemptAt] <= SYSDATETIMEOFFSET())',
    replace: '(1 = 0 OR e.[NextAttemptAt] <= SYSDATETIMEOFFSET())',
    suite: 'packages/CoreEntitiesServer',
    killedBy: ['src/shared/__tests__/guarded-write-sprocs.migration.spec.ts'],
  },
  {
    name: 'drain/partial-save-dead-letters',
    behaviour: "a partial save never dead-letters, so it can never hold its response's final behind it",
    file: 'packages/CoreEntitiesServer/src/automation/outbox/drain.ts',
    find: '  if (!partial) {\n    return { settlement: { status: \'DeadLetter\', lastError: outcome.reason }, closed };\n  }',
    replace: '  if (true) {\n    return { settlement: { status: \'DeadLetter\', lastError: outcome.reason }, closed };\n  }',
    suite: 'packages/CoreEntitiesServer',
    killedBy: ['src/automation/outbox/__tests__/drain.spec.ts'],
  },
  {
    name: 'automation/replay-leaves-dead-lettered-steps-closed',
    behaviour: "replaying a dead-lettered final reopens the rows its dead letter closed, so the replay runs those steps",
    file: 'packages/CoreEntitiesServer/src/engines/automation-run.ts',
    find: "    const reopened = isReplay && row.Status === 'Failed' && (row.ErrorMessage ?? '').startsWith(DEAD_LETTERED_RUN_PREFIX);",
    replace: '    const reopened = false;',
    suite: 'packages/CoreEntitiesServer',
    killedBy: ['src/engines/__tests__/FormAutomationEngine.run.spec.ts'],
  },
  {
    name: 'drain/unexpected-throw-unsettled',
    behaviour: 'an unexpected throw while running an event is settled as a retry (and, on the last attempt, a dead letter), never left Running until its lease expires',
    file: 'packages/CoreEntitiesServer/src/automation/outbox/drain.ts',
    find: '    return { kind: \'retry\', reason: \'The automations could not be run on this attempt; the server log has the detail.\' };',
    replace: '    throw err;',
    suite: 'packages/CoreEntitiesServer',
    killedBy: ['src/automation/outbox/__tests__/drain.spec.ts'],
  },
  {
    name: 'dispatch/new-run-row-unstamped',
    behaviour: "every run row an event's run opens carries that event's id, the exact identity a re-run matches on",
    file: 'packages/CoreEntitiesServer/src/automation/dispatch-automation.ts',
    find: '    row.FormAutomationEventID = ctx.automationEventId;',
    replace: '    row.FormAutomationEventID = null;',
    suite: 'packages/CoreEntitiesServer',
    killedBy: ['src/automation/__tests__/dispatch-automation.spec.ts'],
  },
  // --- FormAutomationEngine and the automation outbox drain (#303) ------------------------------
  {
    name: 'binding/unverified-respondent-updates-matched-record',
    behaviour: "an unverified respondent never updates a matched record: the match is recorded, nothing is written (DW12)",
    file: 'packages/CoreEntitiesServer/src/binding/binding-executor.ts',
    find: '  if (match.existing && !input.respondentVerified) {',
    replace: '  if (false && match.existing && !input.respondentVerified) {',
    suite: 'packages/CoreEntitiesServer',
    killedBy: ['src/binding/__tests__/binding-executor.spec.ts'],
  },
  {
    name: 'automation/run-claims-a-verified-respondent',
    behaviour: 'every automation run is stamped RespondentVerified: false until a verified recipient session exists (#137)',
    file: 'packages/CoreEntitiesServer/src/engines/automation-run.ts',
    find: '    respondentVerified: false,',
    replace: '    respondentVerified: true,',
    suite: 'packages/CoreEntitiesServer',
    killedBy: ['src/engines/__tests__/FormAutomationEngine.run.spec.ts'],
  },
  {
    name: 'automation/redelivery-reruns-terminal-step',
    behaviour: 'a redelivery does not re-run a step whose run is terminal for the event — Succeeded, Failed or Skipped (DW11)',
    file: 'packages/CoreEntitiesServer/src/automation/automation-plan.ts',
    find: '  if (prior && TERMINAL_RUN_STATES.has(prior.status)) {',
    replace: '  if (false && prior && TERMINAL_RUN_STATES.has(prior.status)) {',
    suite: 'packages/CoreEntitiesServer',
    killedBy: ['src/automation/__tests__/automation-plan.spec.ts', 'src/engines/__tests__/FormAutomationEngine.run.spec.ts'],
  },
  {
    name: 'automation/plan-from-live-rows-not-snapshot-binding',
    behaviour: "a binding step writes with the PUBLISHED version's settings, not the live row's",
    file: 'packages/CoreEntitiesServer/src/automation/dispatch-automation.ts',
    find: '  const frozen = automation.binding;',
    replace: '  const frozen = undefined as PublishedFormAutomation[\'binding\'];',
    suite: 'packages/CoreEntitiesServer',
    killedBy: ['src/automation/__tests__/binding-attachments.spec.ts'],
  },
  {
    name: 'automation/non-complete-response-fires-completion-steps',
    behaviour: 'a final-submit message for a response that is not Complete (a Disqualified one) runs nothing',
    file: 'packages/CoreEntitiesServer/src/engines/automation-run.ts',
    find: "  if (request.trigger === 'OnComplete' && loaded.response.Status !== 'Complete') {",
    replace: "  if (false && request.trigger === 'OnComplete' && loaded.response.Status !== 'Complete') {",
    suite: 'packages/CoreEntitiesServer',
    killedBy: ['src/engines/__tests__/FormAutomationEngine.run.spec.ts'],
  },
  {
    name: 'automation/async-step-shares-the-delivery-provider',
    behaviour: 'each Async step runs on an isolated instance of its own, never the provider its siblings share (#260)',
    file: 'packages/CoreEntitiesServer/src/engines/automation-run.ts',
    find: "  if (automation.executionMode !== 'Async') {\n    return dispatchAutomation(automation, { ...context, provider }, openRunId);\n  }",
    replace: "  if (true) {\n    return dispatchAutomation(automation, { ...context, provider }, openRunId);\n  }",
    suite: 'packages/CoreEntitiesServer',
    killedBy: ['src/engines/__tests__/FormAutomationEngine.run.spec.ts'],
  },
  {
    name: 'automation/runs-of-another-message-count',
    behaviour: "a run belongs to a delivery's event only when it carries that message's id: no save's runs are mistaken for another's (B2, the final race)",
    file: 'packages/CoreEntitiesServer/src/engines/automation-run.ts',
    find: "  return typeof stamped === 'string' && stamped.trim().toLowerCase() === event;",
    replace: "  return typeof stamped === 'string';",
    suite: 'packages/CoreEntitiesServer',
    killedBy: ['src/engines/__tests__/FormAutomationEngine.run.spec.ts'],
  },
  {
    name: 'automation-edit/seeds-on-an-authoritative-form',
    behaviour: 'built-ins are seeded only when an edit turns the form\'s own steps on — never again after the author removed them all',
    file: 'packages/CoreEntitiesServer/src/engines/automation-editing.ts',
    find: '  const seeded = dispatchesLegacy(settings.value, loaded.steps.length) ? await seedLegacySteps(loaded, provider, user) : [];',
    replace: '  const seeded = loaded.steps.length === 0 ? await seedLegacySteps(loaded, provider, user) : [];',
    suite: 'packages/CoreEntitiesServer',
    killedBy: ['src/engines/__tests__/FormAutomationEngine.edit.spec.ts'],
  },
  {
    name: 'automation-edit/reorder-ignores-sync-before-async',
    behaviour: 'a reorder placing an Async step ahead of a Sync one is refused, not saved and ignored by the runner',
    file: 'packages/CoreEntitiesServer/src/engines/automation-editing.ts',
    find: "  if (firstAsync >= 0 && ordered.slice(firstAsync).some((step) => step.ExecutionMode === 'Sync')) {",
    replace: "  if (false && firstAsync >= 0 && ordered.slice(firstAsync).some((step) => step.ExecutionMode === 'Sync')) {",
    suite: 'packages/CoreEntitiesServer',
    killedBy: ['src/engines/__tests__/FormAutomationEngine.edit.spec.ts'],
  },
  {
    name: 'automation-edit/remove-deletes-binding-or-skips-mark',
    behaviour: 'removing a step marks the form authoritative, so removing the last one means "run nothing" (#47)',
    file: 'packages/CoreEntitiesServer/src/engines/automation-editing.ts',
    find: '  const loaded = await loadFormSteps(step.FormID, provider, user);\n  const seeded = await ensureFormRunsItsOwnSteps(loaded, provider, user);',
    replace: '  const loaded = await loadFormSteps(step.FormID, provider, user);\n  const seeded: { ID: string }[] = [loaded][0] ? [] : [];',
    suite: 'packages/CoreEntitiesServer',
    killedBy: ['src/engines/__tests__/FormAutomationEngine.edit.spec.ts'],
  },
  {
    name: 'drain/dead-letters-a-retryable-failure',
    behaviour: 'a failed read is retried, a response that does not exist is dead-lettered — never the other way round',
    file: 'packages/CoreEntitiesServer/src/automation/outbox/drain.ts',
    find: '      return err.retryable ? { kind: \'retry\', reason: err.message } : { kind: \'dead-letter\', reason: err.message };',
    replace: '      return { kind: \'dead-letter\', reason: err.message };',
    suite: 'packages/CoreEntitiesServer',
    killedBy: ['src/automation/outbox/__tests__/drain.spec.ts'],
  },
  {
    name: 'drain/runs-on-the-claim-provider',
    behaviour: 'each event runs on an isolated instance of its own, never on the provider the drain claims and settles on',
    file: 'packages/CoreEntitiesServer/src/automation/outbox/drain.ts',
    find: '          provider,\n          contextUser,\n        ),\n      source,',
    replace: '          source as never,\n          contextUser,\n        ),\n      source,',
    suite: 'packages/CoreEntitiesServer',
    killedBy: ['src/automation/outbox/__tests__/drain.spec.ts'],
  },
  {
    name: 'engine/publish-promotes-before-retiring',
    behaviour: 'the incumbent is retired BEFORE the new version goes Published (UQ_FormVersion_OnePublishedPerForm)',
    file: 'packages/CoreEntitiesServer/src/engines/FormPublishingEngine.ts',
    find: '    const retiredVersionIds = await this.retire(draft.liveVersions);\n    const published: PublishedFormDefinition = { ...definition, formVersionId: version.ID };\n    await this.promote(version, published);',
    replace: '    const published: PublishedFormDefinition = { ...definition, formVersionId: version.ID };\n    await this.promote(version, published);\n    const retiredVersionIds = await this.retire(draft.liveVersions);',
    suite: 'packages/CoreEntitiesServer',
    killedBy: ['src/engines/__tests__/FormPublishingEngine.spec.ts'],
  },
  // --- FormAuthoringEngine: clone, templates, archive/restore (#303 Task 5) ---------------------
  {
    name: 'engine/clone-shares-source-binding',
    behaviour: "a copied automation runs through the COPY's binding, never the source form's map",
    file: 'packages/CoreEntitiesServer/src/engines/form-clone.ts',
    find: '      copy.BindingID = source.BindingID ? (bindingIdMap.get(source.BindingID) ?? null) : null;',
    replace: '      copy.BindingID = source.BindingID;',
    suite: 'packages/CoreEntitiesServer',
    killedBy: ['src/engines/__tests__/FormAuthoringEngine.clone.spec.ts'],
  },
  {
    name: 'engine/clone-drops-disqualification',
    behaviour: 'a copied knockout ending stays a knockout (IsDisqualification is carried, not just its rule)',
    file: 'packages/CoreEntitiesServer/src/engines/form-clone.ts',
    find: '      copy.IsDisqualification = source.IsDisqualification;',
    replace: '      /* IsDisqualification not copied */',
    suite: 'packages/CoreEntitiesServer',
    killedBy: ['src/engines/__tests__/FormAuthoringEngine.clone.spec.ts'],
  },
  {
    name: 'engine/template-name-unchecked',
    behaviour: 'a template cannot be saved under a name another template already has (trimmed, any case)',
    file: 'packages/CoreEntitiesServer/src/engines/FormAuthoringEngine.ts',
    find: '    if (options.asTemplate) {\n      await requireFreeTemplateName(name, provider, user);',
    replace: '    if (false && options.asTemplate) {\n      await requireFreeTemplateName(name, provider, user);',
    suite: 'packages/CoreEntitiesServer',
    killedBy: [
      'src/engines/__tests__/FormAuthoringEngine.clone.spec.ts',
      'src/operations/__tests__/AuthoringServerOperations.spec.ts',
    ],
  },
  {
    name: 'engine/restore-ignores-published-version',
    behaviour: 'restoring an archived form with a live version returns it to Published, not Draft (DW15)',
    file: 'packages/CoreEntitiesServer/src/engines/FormAuthoringEngine.ts',
    find: "live && !form.IsTemplate ? 'Published' : 'Draft'",
    replace: "'Draft'",
    suite: 'packages/CoreEntitiesServer',
    killedBy: [
      'src/engines/__tests__/FormAuthoringEngine.lifecycle.spec.ts',
      'src/operations/__tests__/AuthoringServerOperations.spec.ts',
    ],
  },
  {
    name: 'engine/archive-again-leaves-links-open',
    behaviour: 'archiving an already-archived form closes any link still Active, in the same transaction',
    file: 'packages/CoreEntitiesServer/src/engines/FormAuthoringEngine.ts',
    find: '      if (form.Status === \'Closed\') {\n        await closeStrayLinks(form);',
    replace: '      if (form.Status === \'Closed\') {\n        void closeStrayLinks;',
    suite: 'packages/CoreEntitiesServer',
    killedBy: ['src/engines/__tests__/FormAuthoringEngine.lifecycle.spec.ts'],
  },
  {
    name: 'ops/authoring-authorize-admits-magic-link',
    behaviour: 'an anonymous or magic-link session can never run an authoring operation (FORBIDDEN)',
    file: 'packages/CoreEntitiesServer/src/operations/form-authoring-authorization.ts',
    find: '  if (user.IsMagicLinkAnonymous) {',
    replace: '  if (false && user.IsMagicLinkAnonymous) {',
    suite: 'packages/CoreEntitiesServer',
    killedBy: [
      'src/operations/__tests__/form-authoring-authorization.spec.ts',
      'src/operations/__tests__/PublishFormServerOperation.spec.ts',
      'src/operations/__tests__/AuthoringServerOperations.spec.ts',
    ],
  },
  // --- FormDistributionEngine / the share-link operations (#303 Task 6) ----------------------
  {
    name: 'engine/issue-retries-any-failure',
    behaviour: 'issuing a link retries only a slug collision; any other failure is refused at once, not retried',
    file: 'packages/CoreEntitiesServer/src/engines/FormDistributionEngine.ts',
    find: '    if (!saveFailure(link).includes(SLUG_INDEX)) {',
    replace: '    if (false && !saveFailure(link).includes(SLUG_INDEX)) {',
    suite: 'packages/CoreEntitiesServer',
    killedBy: ['src/engines/__tests__/FormDistributionEngine.spec.ts'],
  },
  {
    name: 'engine/open-drops-isactive',
    behaviour: 'opening a link writes IsActive = true as well as Status (a row at Active/not-IsActive is repaired)',
    file: 'packages/CoreEntitiesServer/src/engines/FormDistributionEngine.ts',
    find: "    link.Status = 'Active';\n    link.IsActive = true;\n  },",
    replace: "    link.Status = 'Active';\n  },",
    suite: 'packages/CoreEntitiesServer',
    killedBy: ['src/engines/__tests__/FormDistributionEngine.spec.ts'],
  },
  {
    name: 'engine/open-not-forced',
    behaviour: 'opening a link forces the save (IgnoreDirtyState), so an already-open row is still written',
    file: 'packages/CoreEntitiesServer/src/engines/FormDistributionEngine.ts',
    find: '  saveOptions: () => Object.assign(new EntitySaveOptions(), { IgnoreDirtyState: true }),',
    replace: '  saveOptions: undefined,',
    suite: 'packages/CoreEntitiesServer',
    killedBy: ['src/engines/__tests__/FormDistributionEngine.spec.ts'],
  },
  {
    name: 'engine/open-ignores-archived-form',
    behaviour: 'a link cannot be opened on an archived form or a template (archiving closed every link)',
    file: 'packages/CoreEntitiesServer/src/engines/FormDistributionEngine.ts',
    find: '    await readShareableForm(link.FormID, provider, user);',
    replace: '    void readShareableForm;',
    suite: 'packages/CoreEntitiesServer',
    killedBy: ['src/engines/__tests__/FormDistributionEngine.spec.ts'],
  },
  {
    name: 'engine/reissue-on-a-closed-link',
    behaviour: 'reissue refuses a link that is not open, instead of reporting success having changed nothing',
    file: 'packages/CoreEntitiesServer/src/engines/FormDistributionEngine.ts',
    find: '    if (!isOpenToResponses(link)) {',
    replace: '    if (false && !isOpenToResponses(link)) {',
    suite: 'packages/CoreEntitiesServer',
    killedBy: ['src/engines/__tests__/FormDistributionEngine.spec.ts'],
  },
  {
    name: 'engine/claims-unreadable-slugs-read-as-none',
    behaviour: 'a failed slug read throws; it is never answered as "nobody claims these links"',
    file: 'packages/CoreEntitiesServer/src/engines/FormDistributionEngine.ts',
    find: '        if (!read.Success) {\n          // The view error can carry the SQL statement',
    replace: '        if (false && !read.Success) {\n          // The view error can carry the SQL statement',
    suite: 'packages/CoreEntitiesServer',
    killedBy: ['src/engines/__tests__/FormDistributionEngine.spec.ts'],
  },
  {
    name: 'engine/issue-inside-a-transaction',
    behaviour: "issuing a link refuses to run inside a caller's transaction (a slug collision would doom it)",
    file: 'packages/CoreEntitiesServer/src/engines/FormDistributionEngine.ts',
    find: '    if ((provider.TransactionDepth ?? 0) > 0) {',
    replace: '    if (false && (provider.TransactionDepth ?? 0) > 0) {',
    suite: 'packages/CoreEntitiesServer',
    killedBy: ['src/engines/__tests__/FormDistributionEngine.spec.ts'],
  },
  {
    name: 'engine/provider-text-reaches-caller',
    behaviour: "an unexpected exception's own words (SQL, other records' values) never reach the caller",
    file: 'packages/CoreEntitiesServer/src/engines/FormDistributionEngine.ts',
    find: '    if (err instanceof FormDistributionError) {\n      throw err;\n    }',
    replace: '    if (err instanceof Error) {\n      throw err;\n    }',
    suite: 'packages/CoreEntitiesServer',
    killedBy: ['src/engines/__tests__/FormDistributionEngine.spec.ts'],
  },
  {
    name: 'hook/opens-link-on-archived-form',
    behaviour: 'no writer can open a share link on an archived form — a plain entity save is refused too',
    file: 'packages/CoreEntitiesServer/src/magic-link/FormDistributionEntityServer.ts',
    find: "    return form.Status === 'Closed' ? 'This link cannot be opened: its form is archived. Restore the form first.' : null;",
    replace: '    return null;',
    suite: 'packages/CoreEntitiesServer',
    killedBy: ['src/magic-link/__tests__/FormDistributionEntityServer.closed-form.spec.ts'],
  },
  {
    name: 'claims/unasked-slug-shown-to-author',
    behaviour: "a slug a claimant was not asked about (maybe another form's) reaches the log only, never the author",
    file: 'packages/CoreEntitiesServer/src/distribution-claims/find-claims.ts',
    find: "    log.record(appName, 'claimed a slug that was not asked about', `claimed slug \"${capForEcho(slug)}\" that was not asked about`);",
    replace: "    log.record(appName, `claimed slug \"${capForEcho(slug)}\" that was not asked about`);",
    suite: 'packages/CoreEntitiesServer',
    killedBy: ['src/distribution-claims/__tests__/find-claims.spec.ts'],
  },
  {
    name: 'ops/distribution-authorize-skips-link-rights',
    behaviour: 'the share-link operations require Update (and, to issue, Create) on Form Distributions — the bar the claims resolver held',
    file: 'packages/CoreEntitiesServer/src/operations/form-authoring-authorization.ts',
    find: '    const refusal = entityRightRefusal(FORMS_ENTITY.FormDistribution, right, user, metadata);\n    if (refusal) {',
    replace: '    const refusal = entityRightRefusal(FORMS_ENTITY.FormDistribution, right, user, metadata);\n    if (false && refusal) {',
    suite: 'packages/CoreEntitiesServer',
    killedBy: [
      'src/operations/__tests__/form-authoring-authorization.spec.ts',
      'src/operations/__tests__/DistributionServerOperations.spec.ts',
    ],
  },
  {
    name: 'designer/side-effects-admitted',
    behaviour: 'the Designer LLM can never author automations / onSubmitMode: its reply is refused (#303 security)',
    file: 'packages/Entities/src/contracts/form-blueprint.ts',
    find: '  return DESIGNER_SIDE_EFFECT_KEYS.filter((key) => key in raw);',
    replace: '  return DESIGNER_SIDE_EFFECT_KEYS.filter(() => false);',
    suite: 'packages/Entities',
    killedBy: ['src/contracts/form-blueprint.spec.ts'],
  },
  {
    name: 'designer/design-spread-into-blueprint',
    behaviour: 'only the caller supplies on-submit side effects: the model design is copied field by field',
    file: 'packages/Actions/src/custom/authoring/on-submit-config.ts',
    find: '  const content: FormBlueprint = { name: design.name, pages: design.pages };',
    replace: '  const content: FormBlueprint = { ...(design as FormBlueprint) };',
    suite: 'packages/Actions',
    killedBy: ['src/custom/authoring/on-submit-config.spec.ts'],
  },
  {
    name: 'actions/authoring-skips-authorization',
    behaviour: 'the authoring Actions refuse anonymous / magic-link sessions and authors without Update on Forms, before the Designer runs',
    file: 'packages/Actions/src/custom/authoring/persist-blueprint.ts',
    find: '  if (refusal) {',
    replace: '  if (false && refusal) {',
    suite: 'packages/Actions',
    killedBy: ['src/custom/authoring/__tests__/authoring-actions.spec.ts'],
  },
  // --- the share-link verbs are operations (#303): "open" as both halves and forced are the
  // server's now, guarded by `engine/open-drops-isactive` and `engine/open-not-forced` below. The old
  // client mutant "reissue clears the invite id" has no server counterpart worth having:
  // `FormDistributionEntityServer` puts a client-written `MagicLinkInviteID` back from its stored
  // value, so clearing it in the engine is a no-op (tried: the mutant survived).
  // --- distribution-manager: the credential writes reload, and the fix button does something --
  {
    name: 'component/credential-write-no-reload',
    behaviour: 'runCredentialWrite re-reads the record after the write',
    file: 'packages/Angular/src/lib/builder/distribution-manager.component.ts',
    find: '    await this.run(write);\n    await this.reload(true);',
    replace: '    await this.run(write);',
    suite: 'packages/Angular',
    killedBy: [
      'src/lib/builder/distribution-manager.behaviour.spec.ts',
      'src/lib/builder/distribution-manager.spec.ts',
    ],
  },
  {
    name: 'component/paused-fix-noop',
    behaviour: "applyFix's 'paused' branch actually reopens the link",
    file: 'packages/Angular/src/lib/builder/distribution-manager.component.ts',
    find: "      case 'paused':\n        // Warns for the same reason `pending` does: reopening asks the server to mint, and the\n        // hook is fail-soft, so \"turned it back on and got no web address\" is a real outcome the\n        // author would otherwise have to notice from the badge alone.\n        await this.runCredentialWrite(() => this.service.open(link));\n        this.warnIfStillUnissued(link.ID, 'issue');\n        return;",
    replace: "      case 'paused':\n        return;",
    suite: 'packages/Angular',
    killedBy: ['src/lib/builder/distribution-manager.behaviour.spec.ts'],
  },
  {
    name: 'component/warn-clobbers-save-error',
    behaviour: 'a real save error is not overwritten by the "still unissued" diagnosis',
    file: 'packages/Angular/src/lib/builder/distribution-manager.component.ts',
    find: "  private warnIfStillUnissued(linkId: string, wrote: 'issue' | 'reissue'): void {\n    if (this.actionError !== null) {",
    replace: "  private warnIfStillUnissued(linkId: string, wrote: 'issue' | 'reissue'): void {\n    if (false) {",
    suite: 'packages/Angular',
    killedBy: ['src/lib/builder/distribution-manager.behaviour.spec.ts'],
  },
  // --- FormSubmissionEngine: a bucket needs a caller, and a knockout row needs its screen ------
  {
    name: 'pipeline/session-gate-charged-to-blank-callers',
    behaviour: 'the per-session gate is charged only where a session identifies someone, so every header-less caller does not share the tightest bucket',
    file: 'packages/CoreEntitiesServer/src/submission/save-gates.ts',
    find: '  if (sessionIdentity(ctx.sessionId) || !identity) {',
    replace: '  if (true) {',
    suite: 'packages/CoreEntitiesServer',
    killedBy: ['src/engines/__tests__/submission/save-response.spec.ts'],
  },
  {
    name: 'pipeline/disqualifying-screen-not-recorded',
    behaviour: 'a Disqualified row records WHICH screen screened the respondent out',
    file: 'packages/CoreEntitiesServer/src/engines/FormSubmissionEngine.ts',
    find: '      disqualifiedByScreenId: plan.knockout?.id,',
    replace: '      disqualifiedByScreenId: undefined,',
    suite: 'packages/CoreEntitiesServer',
    killedBy: ['src/engines/__tests__/submission/disqualification-gates.spec.ts'],
  },
  {
    name: 'source-metadata/autosave-then-knockout-loses-screen',
    behaviour: 'an owned response that autosaved before disqualifying still persists disqualifiedByScreenId into SourceMetadata (#192)',
    file: 'packages/CoreEntitiesServer/src/submission/persistence.ts',
    find: '  response.SourceMetadata = JSON.stringify(mergeSourceMetadata(response.SourceMetadata, inputs.sourceMetadata));',
    replace: '  if (!response.SourceMetadata) { response.SourceMetadata = JSON.stringify(inputs.sourceMetadata); }',
    suite: 'packages/CoreEntitiesServer',
    killedBy: ['src/engines/__tests__/submission/disqualification-gates.spec.ts'],
  },
  {
    name: 'source-metadata/resumed-sitting-overwrites-provenance',
    behaviour: 'a resumed sitting merges late-arriving facts into SourceMetadata without overwriting first-sitting provenance keys (#192)',
    file: 'packages/CoreEntitiesServer/src/submission/source-metadata.ts',
    find: '    if (FIRST_SITTING_PROVENANCE_KEYS.has(key) || Object.prototype.hasOwnProperty.call(existing, key)) {\n      continue;\n    }',
    replace: '    void FIRST_SITTING_PROVENANCE_KEYS;\n    if (false) {\n      continue;\n    }',
    suite: 'packages/CoreEntitiesServer',
    killedBy: [
      'src/submission/__tests__/source-metadata.merge.spec.ts',
      'src/engines/__tests__/submission/save-scoped-resume.spec.ts',
      'src/engines/__tests__/submission/disqualification-gates.spec.ts',
    ],
  },
  {
    name: 'source-metadata/absent-provenance-backfilled-on-resume',
    behaviour: 'a resumed sitting does not backfill absent first-sitting provenance keys (such as referrer or userAgent) onto an existing row (#192)',
    file: 'packages/CoreEntitiesServer/src/submission/source-metadata.ts',
    find: '    if (FIRST_SITTING_PROVENANCE_KEYS.has(key) || Object.prototype.hasOwnProperty.call(existing, key)) {',
    replace: '    if (Object.prototype.hasOwnProperty.call(existing, key)) {',
    suite: 'packages/CoreEntitiesServer',
    killedBy: [
      'src/submission/__tests__/source-metadata.merge.spec.ts',
      'src/engines/__tests__/submission/save-scoped-resume.spec.ts',
      'src/engines/__tests__/submission/disqualification-gates.spec.ts',
    ],
  },
  // --- FormSubmissionEngine (#303 Task 8): the respondent path's new guards ------------------
  {
    name: 'respondent/foreign-link-session-admitted',
    behaviour: "a magic-link session scoped to one link cannot read or write another link's form",
    file: 'packages/CoreEntitiesServer/src/operations/respondent-authorization.ts',
    find: "  return `the session is scoped to ${scope}, which is neither link '${linkSlug}' nor a response or recipient of it`;",
    replace: '  return null;',
    suite: 'packages/CoreEntitiesServer',
    killedBy: ['src/operations/__tests__/RespondentServerOperations.spec.ts'],
  },
  // --- Personal (recipient) links, identified-respondents plan Task A2 ------------------------------------------
  {
    name: 'respondent/foreign-recipient-admitted',
    behaviour: "a personal-link session whose recipient belongs to another link cannot use this link's form",
    file: 'packages/CoreEntitiesServer/src/operations/respondent-authorization.ts',
    find: '  return recipient ? null : undefined;',
    replace: '  return null;',
    suite: 'packages/CoreEntitiesServer',
    killedBy: ['src/operations/__tests__/respondent-authorization.spec.ts'],
  },
  {
    name: 'recipient/first-save-not-claimed',
    behaviour: "a personal-link save takes the recipient row lock before inserting, and adopts a response another device's first save already linked",
    file: 'packages/CoreEntitiesServer/src/engines/FormSubmissionEngine.ts',
    find: '        const claim = plan.recipient ? await claimRecipientResponse(gate.provider, { recipientId: plan.recipient.ID, responseId: null }, gate.system) : null;',
    replace: '        const claim: { formResponseId: string | null; revoked: boolean } | null = null;',
    suite: 'packages/CoreEntitiesServer',
    killedBy: ['src/engines/__tests__/submission/save-recipient-scope.spec.ts'],
  },
  // --- identified-respondents plan Task A3: a response stays on the version it started under -----------------
  {
    name: 'version-pin/existing-row-restamped',
    behaviour: 'a write to an existing response keeps the version it was answered under; only a new row takes a version',
    file: 'packages/CoreEntitiesServer/src/submission/persistence.ts',
    find: '  if (!response.FormVersionID) {\n    response.FormVersionID = inputs.formVersionId;',
    replace: '  if (true) {\n    response.FormVersionID = inputs.formVersionId;',
    suite: 'packages/CoreEntitiesServer',
    killedBy: ['src/engines/__tests__/submission/save-version-pinning.spec.ts'],
  },
  {
    name: 'version-pin/old-version-served-to-a-stranger',
    behaviour: "an older version is served only to a caller whose own response is on it — another session's draft id proves nothing",
    file: 'packages/CoreEntitiesServer/src/submission/version-pin.ts',
    find: '  return found.ok && found.response !== undefined && responseIsOurs(found.response, { sessionId: args.sessionId });',
    replace: '  return found.ok && found.response !== undefined;',
    suite: 'packages/CoreEntitiesServer',
    killedBy: ['src/engines/__tests__/submission/save-version-pinning.spec.ts'],
  },
  // --- identified-respondents plan Task A4: edit after submit while the distribution is open -----------------
  {
    name: 'edit-after-submit/blank-owner-reopened',
    behaviour: 'a response with no AnonymousSessionID cannot be reopened by a bare response id — an absent owner never matches an absent session',
    file: 'packages/CoreEntitiesServer/src/engines/FormSubmissionEngine.ts',
    find: "  return owner !== '' && owner === foldId(sessionId);",
    replace: '  return owner === foldId(sessionId);',
    suite: 'packages/CoreEntitiesServer',
    killedBy: ['src/engines/__tests__/submission/save-edit-after-submit.spec.ts'],
  },
  {
    name: 'edit-after-submit/unopened-final-overwrites-sealed',
    behaviour: 'a final save on a Complete row replaces answers only after an explicit ReopenResponse set EditOpenRevision',
    file: 'packages/CoreEntitiesServer/src/submission/persistence.ts',
    find: '  if (response.EditOpenRevision !== null && revision === stored) {',
    replace: '  if (revision === stored) {',
    suite: 'packages/CoreEntitiesServer',
    killedBy: ['src/engines/__tests__/submission/save-edit-after-submit.spec.ts'],
  },
  {
    name: 'edit-after-submit/resubmit-consumes-quota-slot',
    behaviour: 'an accepted edit of a submitted response increments its revision without taking a second distribution quota slot',
    file: 'packages/CoreEntitiesServer/src/submission/persistence.ts',
    find: "  return { outcome: 'saved', responseId: response.ID, status: 'Complete', completedNow: false, resubmitted: true, submissionRevision: response.SubmissionRevision, createdByThisSave: false, ownerSessionId: response.AnonymousSessionID ?? null };",
    replace: "  return { outcome: 'saved', responseId: response.ID, status: 'Complete', completedNow: true, resubmitted: true, submissionRevision: response.SubmissionRevision, createdByThisSave: false, ownerSessionId: response.AnonymousSessionID ?? null };",
    suite: 'packages/CoreEntitiesServer',
    killedBy: ['src/engines/__tests__/submission/save-edit-after-submit.spec.ts'],
  },
  {
    name: 'edit-after-submit/superseded-event-runs',
    behaviour: 'an OnComplete event whose SubmissionRevision is behind the response settles stale without running steps',
    file: 'packages/CoreEntitiesServer/src/engines/automation-run.ts',
    find: "  if (request.trigger === 'OnComplete' && loaded.eventRevision !== undefined && loaded.eventRevision < responseRevision) {",
    replace: "  if (false && request.trigger === 'OnComplete' && loaded.eventRevision !== undefined && loaded.eventRevision < responseRevision) {",
    suite: 'packages/CoreEntitiesServer',
    killedBy: ['src/engines/__tests__/FormAutomationEngine.run.spec.ts'],
  },
  // --- identified-respondents plan Task A5: recipient invitations, reminders and forward-only status ---------
  {
    name: 'recipient-status/backward-transition-allowed',
    behaviour: 'recipient status moves forward only along Pending -> Invited -> Opened -> Started -> Submitted and never backwards',
    file: 'packages/CoreEntitiesServer/src/recipients/recipient-status.ts',
    find: '  return from >= 0 && to > from;',
    replace: '  return from >= 0 && to >= 0;',
    suite: 'packages/CoreEntitiesServer',
    killedBy: ['src/recipients/__tests__/recipients.spec.ts'],
  },
  {
    name: 'recipient-invites/reissue-skips-revoke',
    behaviour: 'reissuing a personal recipient link revokes the previous MagicLinkInviteID in the same unit of work',
    file: 'packages/CoreEntitiesServer/src/recipients/recipient-invites.ts',
    find: '  if (!recipient.MagicLinkInviteID) {\n    return;\n  }\n  const revoked = await minter.RevokeAnonymousInvite(',
    replace: '  if (true || !recipient.MagicLinkInviteID) {\n    return;\n  }\n  const revoked = await minter.RevokeAnonymousInvite(',
    suite: 'packages/CoreEntitiesServer',
    killedBy: ['src/recipients/__tests__/recipients.spec.ts'],
  },
  {
    name: 'recipient-invites/send-ignores-revoked',
    behaviour: 'a recipient revoked after the invite claim is skipped, never re-minted or emailed',
    file: 'packages/CoreEntitiesServer/src/recipients/recipient-invites.ts',
    find: "    if (row.Status === 'Revoked' || !sameClaimStamp(row.InviteClaimedAt, claim.claimedAt)) {",
    replace: '    if (!sameClaimStamp(row.InviteClaimedAt, claim.claimedAt)) {',
    suite: 'packages/CoreEntitiesServer',
    killedBy: ['src/recipients/__tests__/recipients.spec.ts'],
  },
  {
    name: 'recipient-invites/send-ignores-takeover',
    behaviour: 'an invite row whose claim another caller took over is skipped',
    file: 'packages/CoreEntitiesServer/src/recipients/recipient-invites.ts',
    find: "    if (row.Status === 'Revoked' || !sameClaimStamp(row.InviteClaimedAt, claim.claimedAt)) {",
    replace: "    if (row.Status === 'Revoked') {",
    suite: 'packages/CoreEntitiesServer',
    killedBy: ['src/recipients/__tests__/recipients.spec.ts'],
  },
  {
    name: 'recipient-invites/settle-wipes-foreign-claim',
    behaviour: 'settling a send writes nothing when the row now carries another claim',
    file: 'packages/CoreEntitiesServer/src/recipients/recipient-invites.ts',
    find: '    if (!sameClaimStamp(row.InviteClaimedAt, leaseStamp)) {\n      return;\n    }',
    replace: '    if (false && !sameClaimStamp(row.InviteClaimedAt, leaseStamp)) {\n      return;\n    }',
    suite: 'packages/CoreEntitiesServer',
    killedBy: ['src/recipients/__tests__/recipients.spec.ts'],
  },
  {
    name: 'recipient-invites/revoke-skips-row-lock',
    behaviour: 'a revoke takes the recipient row lock before reading the row, so it serialises against a mint',
    file: 'packages/CoreEntitiesServer/src/recipients/recipient-invites.ts',
    find: '      // revoke reads it, so a Revoked row can never end up holding a token the send minted.\n      await lockRecipientRow(provider, recipientId, user);',
    replace: '      // revoke reads it, so a Revoked row can never end up holding a token the send minted.',
    suite: 'packages/CoreEntitiesServer',
    killedBy: ['src/recipients/__tests__/recipients.spec.ts'],
  },
  {
    name: 'recipient-claims/refund-overwrites-newer-stamp',
    behaviour: 'a reminder refund is compare-and-set on the claim stamp and never overwrites a newer reminder',
    file: 'packages/CoreEntitiesServer/src/recipients/recipient-claims.ts',
    find: '      if (!sameClaimStamp(row.LastReminderAt, claim.claimedAt)) {\n        return;\n      }',
    replace: '      if (false && !sameClaimStamp(row.LastReminderAt, claim.claimedAt)) {\n        return;\n      }',
    suite: 'packages/CoreEntitiesServer',
    killedBy: ['src/recipients/__tests__/recipients.spec.ts'],
  },
  {
    name: 'recipient-status/save-skips-status-hook',
    behaviour: 'a personal-link save advances the recipient to Started or Submitted inside the save transaction',
    file: 'packages/CoreEntitiesServer/src/submission/persistence.ts',
    find: '  if (!advanceRecipientStatus(recipient, target)) {',
    replace: '  if (true || !advanceRecipientStatus(recipient, target)) {',
    suite: 'packages/CoreEntitiesServer',
    killedBy: ['src/recipients/__tests__/recipients.spec.ts'],
  },
  {
    name: 'respondent/unpublished-form-served',
    behaviour: 'a form whose own Status is not Published is neither served nor accepts saves',
    file: 'packages/CoreEntitiesServer/src/submission/published-link.ts',
    find: "  return result.Results[0]?.Status === 'Published' ? 'published' : 'not-published';",
    replace: "  return 'published';",
    suite: 'packages/CoreEntitiesServer',
    killedBy: ['src/engines/__tests__/FormSubmissionEngine.spec.ts', 'src/submission/__tests__/published-link.window.spec.ts'],
  },
  {
    name: 'respondent/quota-update-ignored',
    behaviour: 'the conditional UPDATE decides the quota: zero rows refuses the save and rolls it back',
    file: 'packages/CoreEntitiesServer/src/engines/FormSubmissionEngine.ts',
    find: '        if (persisted.completedNow && !(await consumeDistributionSlot(gate.provider, resolved.distribution.ID, gate.system))) {',
    replace: '        if (persisted.completedNow && !(await consumeDistributionSlot(gate.provider, resolved.distribution.ID, gate.system)) && false) {',
    suite: 'packages/CoreEntitiesServer',
    killedBy: ['src/engines/__tests__/FormSubmissionEngine.spec.ts'],
  },
  {
    name: 'respondent/draft-promotion-unlocked',
    behaviour: 'promoting a draft takes its row lock before judging it, so two concurrent finals cannot both seal it and both take a slot',
    file: 'packages/CoreEntitiesServer/src/submission/persistence.ts',
    find: '): Promise<SaveResponseResult> {\n  await lockResponseRow(provider, existingResponseId, contextUser);\n',
    replace: '): Promise<SaveResponseResult> {\n',
    suite: 'packages/CoreEntitiesServer',
    killedBy: ['src/submission/__tests__/terminal-row-guard.spec.ts'],
  },
  {
    name: 'respondent/mistyped-answer-column-admitted',
    behaviour: 'every answer column must carry the type it stores; an object TextValue or a string BooleanValue is refused at the wire',
    file: 'packages/CoreEntitiesServer/src/operations/respondent-request.ts',
    find: '    if (value !== undefined && value !== null && !rule.accepts(value)) {',
    replace: '    if (false) {',
    suite: 'packages/CoreEntitiesServer',
    killedBy: ['src/operations/__tests__/RespondentServerOperations.spec.ts'],
  },
  {
    name: 'door/unpublished-form-redeemed',
    behaviour: 'the /f/:slug door refuses a form that is not Published exactly as a closed link',
    file: 'packages/Server/src/respondent-host/redeem.service.ts',
    find: "  if (publication === 'not-published') {",
    replace: '  if (false) {',
    suite: 'packages/Server',
    killedBy: ['src/respondent-host/__tests__/redeem.service.spec.ts'],
  },
  {
    name: 'answers/unbounded-nesting-admitted',
    behaviour: 'an answer nested deeper than MAX_ANSWER_JSON_DEPTH is refused by an iterative scan, before any recursive reader can overflow on it',
    file: 'packages/Entities/src/contracts/answer-shape.ts',
    find: '    if (depth > MAX_ANSWER_JSON_DEPTH) {',
    replace: '    if (false) {',
    suite: 'packages/Entities',
    killedBy: ['src/contracts/answer-shape.spec.ts'],
  },
  {
    name: 'answers/wrong-column-for-type-admitted',
    behaviour: "an answer may fill only the column its question's type stores (a ShortText cannot be answered in the JSON column)",
    file: 'packages/Entities/src/contracts/answer-shape.ts',
    find: "  if (column !== stores && !(stores === 'numeric' && column === 'text')) {",
    replace: '  if (false) {',
    suite: 'packages/Entities',
    killedBy: ['src/contracts/answer-shape.spec.ts'],
  },
  {
    name: 'answers/decimal-scale-unchecked',
    behaviour: 'a number with more decimal places than decimal(18,4) keeps is refused, never silently rounded',
    file: 'packages/Entities/src/contracts/answer-shape.ts',
    find: '  return Number(value.toFixed(DECIMAL_ANSWER_SCALE)) === value ? undefined : `Use at most ${DECIMAL_ANSWER_SCALE} decimal places.`;',
    replace: '  return undefined;',
    suite: 'packages/Entities',
    killedBy: ['src/contracts/answer-shape.spec.ts'],
  },
  {
    name: 'respondent/malformed-payload-reaches-the-verdict',
    behaviour: 'a payload the structure pre-scan refuses is refused right after the rate limit is charged — never handed to a recursive reader',
    file: 'packages/CoreEntitiesServer/src/engines/FormSubmissionEngine.ts',
    find: '    if (malformed.length > 0) {\n      return report(',
    replace: '    if (false) {\n      return report(',
    suite: 'packages/CoreEntitiesServer',
    killedBy: ['src/engines/__tests__/FormSubmissionEngine.spec.ts'],
  },
  {
    name: 'claim/settle-unfenced',
    behaviour: "only the drain that holds an event's lease may settle or renew it; a drain whose lease expired writes nothing",
    file: 'packages/CoreEntitiesServer/src/automation/outbox/claim.ts',
    find: '  return `${q(\'ID\')} = ${quoteSqlString(eventId)} AND ${q(\'Status\')} = \'Running\' AND ${q(\'LockedBy\')} = ${quoteSqlString(workerId)}`;',
    replace: '  return `${q(\'ID\')} = ${quoteSqlString(eventId)}`;',
    suite: 'packages/CoreEntitiesServer',
    killedBy: ['src/automation/outbox/__tests__/claim.spec.ts'],
  },
  {
    name: 'drain/never-settled-runs-again',
    behaviour: 'an event reclaimed past the attempt cap is given up on, never run again, so a run that kills its drain cannot loop forever',
    file: 'packages/CoreEntitiesServer/src/automation/outbox/drain.ts',
    find: 'event.AttemptCount > MAX_ATTEMPTS ? neverSettled(event) :',
    replace: 'false ? neverSettled(event) :',
    suite: 'packages/CoreEntitiesServer',
    killedBy: ['src/automation/outbox/__tests__/drain.spec.ts'],
  },
  {
    name: 'drain/taken-lease-still-closes-rows',
    behaviour: "a drain whose lease another drain took closes no run rows and settles nothing, so it cannot dead-letter rows the new holder is about to run",
    file: 'packages/CoreEntitiesServer/src/automation/outbox/drain.ts',
    find: "    if (ran.kind === 'lease-taken') {",
    replace: "    if (false && ran.kind === 'lease-taken') {",
    suite: 'packages/CoreEntitiesServer',
    killedBy: ['src/automation/outbox/__tests__/drain.spec.ts'],
  },
  {
    name: 'drain/lease-never-renewed',
    behaviour: 'a run in flight renews its event\'s lease, so a reclaiming drain never dispatches a running step a second time',
    file: 'packages/CoreEntitiesServer/src/automation/outbox/drain.ts',
    find: '  const renewal = setInterval(() => void renewOrStop(event, store, workerId, lease), LEASE_RENEW_SECONDS * 1000);',
    replace: '  const renewal = setInterval(() => undefined, LEASE_RENEW_SECONDS * 1000);',
    suite: 'packages/CoreEntitiesServer',
    killedBy: ['src/automation/outbox/__tests__/drain.spec.ts'],
  },
  {
    name: 'enqueue/final-waits-behind-partial',
    behaviour: 'a final submit makes the response\'s waiting partial events due at once, so a partial in backoff cannot hold the final back',
    file: 'packages/CoreEntitiesServer/src/automation/outbox/enqueue.ts',
    find: '  if (payload.Trigger === \'OnComplete\') {\n    await bringWaitingPartialsForward',
    replace: '  if (false) {\n    await bringWaitingPartialsForward',
    suite: 'packages/CoreEntitiesServer',
    killedBy: ['src/automation/outbox/__tests__/enqueue.spec.ts'],
  },
  {
    name: 'claim/replay-flag-cleared-on-retry',
    behaviour: 'a replay stays marked across a retry, so its next attempt still reopens the steps its dead letter closed',
    file: 'packages/CoreEntitiesServer/src/automation/outbox/claim.ts',
    find: '(settlement.status === \'Pending\' ? \'\' :',
    replace: '(false ? \'\' :',
    suite: 'packages/CoreEntitiesServer',
    killedBy: ['src/automation/outbox/__tests__/claim.spec.ts'],
  },
  {
    name: 'answers/impossible-date-rolled-over',
    behaviour: 'an impossible calendar date (2026-02-30) is refused, never stored as the day V8 rolls it over to',
    file: 'packages/Entities/src/contracts/answer-date.ts',
    find: '  if (month < 1 || month > 12 || day < 1 || day > daysInMonth(year, month)) {',
    replace: '  if (false) {',
    suite: 'packages/Entities',
    killedBy: ['src/contracts/answer-date.spec.ts'],
  },
  {
    name: 'answers/decimal-bound-inclusive',
    behaviour: 'the decimal(18,4) bound is exclusive at 1e14 (99999999999999.9999 rounds to 1e14 as a double)',
    file: 'packages/Entities/src/contracts/answer-shape.ts',
    find: 'Math.abs(value) >= DECIMAL_ANSWER_LIMIT',
    replace: 'Math.abs(value) > DECIMAL_ANSWER_LIMIT',
    suite: 'packages/Entities',
    killedBy: ['src/contracts/answer-shape.spec.ts'],
  },
  {
    name: 'answers/per-field-numeric-storage-skipped',
    behaviour: "the widget's per-field verdict refuses a number the server cannot store, so the two sides never disagree",
    file: 'packages/Entities/src/contracts/answer-validation.ts',
    find: "  if (typeof value === 'number' && answerColumnFor(question.type) === 'numeric') {",
    replace: '  if (false) {',
    suite: 'packages/Entities',
    killedBy: ['src/contracts/answer-validation.spec.ts'],
  },
  {
    name: 'answers/date-outside-datetimeoffset',
    behaviour: 'a date DATETIMEOFFSET cannot store (outside 0001-01-01..9999-12-31 once its offset is applied) is refused',
    file: 'packages/Entities/src/contracts/answer-date.ts',
    find: '  return time < FIRST_STORABLE_INSTANT || time > LAST_STORABLE_INSTANT ? undefined : instant;',
    replace: '  return instant;',
    suite: 'packages/Entities',
    killedBy: ['src/contracts/answer-date.spec.ts'],
  },
  {
    name: 'widget/unstorable-field-in-autosave',
    behaviour: 'an autosave leaves out a field the server cannot store, so one bad field never gets the whole draft refused',
    file: 'packages/Angular/src/lib/widget/core/form-runtime.ts',
    find: "      .filter((question) => validateAnswer(question, transmittedValue(question, this.valueFor(question.id)), 'draft') !== undefined)",
    replace: '      .filter((question) => question === undefined)',
    suite: 'packages/Angular',
    killedBy: ['src/lib/widget/core/form-runtime.spec.ts'],
  },
  {
    name: 'widget/autosave-trimmed-past-a-rule',
    behaviour: 'an autosave is held, never trimmed, when a rule may read the field it would leave out (a trimmed draft hides dependants and trips knockouts)',
    file: 'packages/Angular/src/lib/widget/core/form-runtime.ts',
    find: '    if (rulesMayRead(this.form, unstorable)) {',
    replace: '    if (false) {',
    suite: 'packages/Angular',
    killedBy: ['src/lib/widget/core/form-runtime.spec.ts'],
  },
  {
    name: 'widget/doodle-delivery-after-retirement',
    behaviour: 'a drawing that finishes encoding after its reservation was retired (widget torn down, form reloaded, pad cleared) is dropped, never uploaded into a dead or new response (#333)',
    file: 'packages/Angular/src/lib/widget/components/questions/doodle-export-sink.ts',
    find: '      if (!uploads.isCurrent(reservation)) {',
    replace: '      if (false && !uploads.isCurrent(reservation)) {',
    suite: 'packages/Angular',
    killedBy: ['src/lib/widget/components/questions/doodle-export-sink.spec.ts'],
  },
  // --- respondent widget on Forms.SaveResponse (#303 Task 10c): who ends the form, and when -----
  {
    name: 'widget/partial-autosave-skips-the-hold',
    behaviour: 'an autosave goes through the hold check, so an unstorable answer a rule may read sends nothing (a trimmed draft hides dependants and trips knockouts)',
    file: 'packages/Angular/src/lib/widget/mj-form.component.ts',
    find: '      answers: partial ? this.draftAnswers(rt) : rt.buildAnswerInputs(),',
    replace: '      answers: rt.buildAnswerInputs(),',
    suite: 'packages/Angular',
    killedBy: ['src/lib/widget/autosave-refusal.spec.ts'],
  },
  {
    name: 'widget/keystroke-verdict-ends-the-form',
    behaviour: 'a knockout ends the form only from a save of the COMMITTED answers — never from a keystroke autosave carrying a half-typed value',
    file: 'packages/Angular/src/lib/widget/mj-form.component.ts',
    find: "    if (result.Outcome !== 'ended' || !this.ledger.IsCommitted(sentKey) || this.endingEarly) {",
    replace: "    if (result.Outcome !== 'ended' || this.endingEarly) {",
    suite: 'packages/Angular',
    killedBy: ['src/lib/widget/disqualification.spec.ts'],
  },
  {
    name: 'widget/partial-knockout-never-sealed',
    behaviour: 'a knockout the server ended on a partial save is sealed with one final submit, or the row stays a Partial draft',
    file: 'packages/Angular/src/lib/widget/mj-form.component.ts',
    find: '    const sealed = this.submitAllowed() ? await this.trySeal(form, rt) : undefined;',
    replace: '    const sealed = this.submitAllowed() && false ? await this.trySeal(form, rt) : undefined;',
    suite: 'packages/Angular',
    killedBy: ['src/lib/widget/disqualification.spec.ts'],
  },
  {
    name: 'widget/refused-commit-forgets-the-knockout',
    behaviour: 'a commit whose save was refused for another reason (rate limit, draft ceiling) still ends the form when a retry of the same answers lands',
    file: 'packages/Angular/src/lib/widget/mj-form.component.ts',
    find: '    if (!res.Success) {\n      // A logical refusal',
    replace: '    if (!res.Success) {\n      this.ledger.Commit(undefined);\n      // A logical refusal',
    suite: 'packages/Angular',
    killedBy: ['src/lib/widget/disqualification.spec.ts'],
  },
  {
    name: 'widget/preview-autosaves',
    behaviour: "the builder's Preview never autosaves: the author's draft is never sent to the respondent API",
    file: 'packages/Angular/src/lib/widget/mj-form.component.ts',
    find: "        form.kind === 'projection'\n          ? new AutosaveController(",
    replace: "        form.kind === form.kind\n          ? new AutosaveController(",
    suite: 'packages/Angular',
    killedBy: ['src/lib/widget/preview.spec.ts'],
  },
  {
    name: 'widget/served-definition-not-stripped',
    behaviour: 'the served definition is parsed with the respondent schema, so a key it does not know (a smuggled endScreens) never reaches the widget',
    file: 'packages/Angular/src/lib/widget/api/forms-api.graphql.service.ts',
    find: '  const parsed = respondentFormDefinitionSchema.safeParse(raw);',
    replace: '  const parsed = respondentFormDefinitionSchema.passthrough().safeParse(raw);',
    suite: 'packages/Angular',
    killedBy: ['src/lib/widget/api/forms-api.graphql.service.spec.ts'],
  },
  {
    name: 'widget/untouched-commit-saves',
    behaviour: 'a blur on an untouched form sends nothing — no empty Partial row against the draft ceiling, no device invite',
    file: 'packages/Angular/src/lib/widget/core/commit-ledger.ts',
    find: '    return this.lastAcknowledged?.answersKey ?? this.loadedAnswers;',
    replace: '    return this.lastAcknowledged?.answersKey;',
    suite: 'packages/Angular',
    killedBy: [
      'src/lib/widget/disqualification.spec.ts',
      'src/lib/widget/autosave-refusal.spec.ts',
      'src/lib/widget/core/commit-ledger.spec.ts',
    ],
  },
  {
    name: 'widget/stale-load-failure-shown',
    behaviour: 'a load that fails after a newer load already showed the form changes nothing, so a late failure never replaces a working form with the error page',
    file: 'packages/Angular/src/lib/widget/mj-form.component.ts',
    find: '    } catch (err) {\n      if (!this.isCurrentLoad(generation)) {',
    replace: '    } catch (err) {\n      if (false) {',
    suite: 'packages/Angular',
    killedBy: ['src/lib/widget/load-race.spec.ts'],
  },
  {
    name: 'widget/unsaved-commit-not-noticed',
    behaviour: "committed answers that could not be saved after every retry are announced to the respondent, not lost silently",
    file: 'packages/Angular/src/lib/widget/mj-form.component.ts',
    find: '      this.saveNotice.set(true);',
    replace: '      void 0;',
    suite: 'packages/Angular',
    killedBy: ['src/lib/widget/disqualification.spec.ts'],
  },
  {
    name: 'widget/malformed-ending-trusted',
    behaviour: 'an Ending the widget cannot render is dropped (default ending shown), never dereferenced into a failed save',
    file: 'packages/Angular/src/lib/widget/api/forms-api.graphql.service.ts',
    find: '  if (result.Ending !== undefined && !isRespondentEnding(result.Ending)) {',
    replace: '  if (result.Ending !== undefined && !isRespondentEnding(result.Ending) && false) {',
    suite: 'packages/Angular',
    killedBy: ['src/lib/widget/api/forms-api.graphql.service.spec.ts'],
  },
  {
    name: 'answers/projection-vouches-for-fields',
    behaviour: 'the respondent projection, stripped of knockout/score/automation rules, never counts as proof that no rule reads a field',
    file: 'packages/Entities/src/contracts/rule-sources.ts',
    find: "  if (holder.kind === 'projection') {\n    return true;",
    replace: "  if (holder.kind === 'projection') {\n    return fullDefinitionReads({ pages: [], endScreens: [] }, new Set(questionIds));",
    suite: 'packages/Entities',
    killedBy: ['src/contracts/rule-sources.spec.ts'],
  },
  {
    name: 'answers/scored-field-not-a-rule-source',
    behaviour: 'a scored field counts as read by every score condition, since leaving it out lowers the total',
    file: 'packages/Entities/src/contracts/rule-sources.ts',
    find: "    conditions.some((condition) => condition.source === 'score') &&",
    replace: '    false &&',
    suite: 'packages/Entities',
    killedBy: ['src/contracts/rule-sources.spec.ts'],
  },
  {
    name: 'answers/two-digit-year-read-as-1900s',
    behaviour: 'a year 0001-0099 date is stored as the year typed, never as 19xx (Date.UTC and the legacy parser both do that)',
    file: 'packages/Entities/src/contracts/answer-date.ts',
    find: '  instant.setUTCFullYear(parts.year, parts.month - 1, parts.day);',
    replace: '  instant.setTime(Date.UTC(parts.year, parts.month - 1, parts.day));',
    suite: 'packages/Entities',
    killedBy: ['src/contracts/answer-date.spec.ts'],
  },
  {
    name: 'answers/date-offset-ignored',
    behaviour: "a date-time's offset moves the stored instant (10:00+02:00 is 08:00Z)",
    file: 'packages/Entities/src/contracts/answer-date.ts',
    find: '  return new Date(instant.getTime() - parts.offsetMinutes * 60_000);',
    replace: '  return new Date(instant.getTime());',
    suite: 'packages/Entities',
    killedBy: ['src/contracts/answer-date.spec.ts'],
  },
  {
    name: 'answers/offset-past-fourteen-hours',
    behaviour: 'an offset past the real ±14:00 limit (+14:59) is refused',
    file: 'packages/Entities/src/contracts/answer-date.ts',
    find: '  if (minutes > 59 || magnitude > MAX_OFFSET_MINUTES) {',
    replace: '  if (minutes > 59 || hours > 14) {',
    suite: 'packages/Entities',
    killedBy: ['src/contracts/answer-date.spec.ts'],
  },
  {
    name: 'answers/zoneless-date-time-admitted',
    behaviour: 'a date-time with no offset is refused in every mode, never stored at a host-time-zone-dependent instant',
    file: 'packages/Entities/src/contracts/answer-date.ts',
    find: '  if (hasTime && match[ISO_GROUP.offset] === undefined) {',
    replace: '  if (false) {',
    suite: 'packages/Entities',
    killedBy: ['src/contracts/answer-date.spec.ts'],
  },
  {
    name: 'respondent/partial-knockout-not-ended',
    behaviour: 'a partial save whose settled answers trip a knockout is answered ended, with the server-chosen screen',
    file: 'packages/CoreEntitiesServer/src/engines/FormSubmissionEngine.ts',
    find: "    const ended = isTerminalResponseStatus(committed.status) || (partialKnockout !== undefined && committed.status === 'Partial');",
    replace: '    const ended = isTerminalResponseStatus(committed.status);',
    suite: 'packages/CoreEntitiesServer',
    killedBy: ['src/engines/__tests__/submission/disqualification-gates.spec.ts'],
  },
  // --- design-state: which style row a form's Design tab may write to ----------------------
  {
    name: 'design/shared-rank0-style-edited-in-place',
    behaviour: 'a rank-0 style another form also points at (a template clone) is forked, not restyled for everyone',
    file: 'packages/Angular/src/lib/builder/design-state.service.ts',
    find: '      if (current && current.DisplayRank === 0 && (await this.isUsedOnlyBy(current.ID, form.ID))) {',
    replace: '      if (current && current.DisplayRank === 0) {',
    suite: 'packages/Angular',
    killedBy: ['src/lib/builder/design-state.service.spec.ts'],
  },
  {
    name: 'design/unreadable-share-check-treated-as-exclusive',
    behaviour: 'a failed "is this style shared?" read forks the style rather than edit a row that may be shared',
    file: 'packages/Angular/src/lib/builder/design-state.service.ts',
    find: "        `form ${formId}; forking it instead: ${result.ErrorMessage}`,\n      );\n      return false;",
    replace: "        `form ${formId}; forking it instead: ${result.ErrorMessage}`,\n      );\n      return true;",
    suite: 'packages/Angular',
    killedBy: ['src/lib/builder/design-state.service.spec.ts'],
  },
  {
    name: 'design/style-name-overflows-column',
    behaviour: 'a style name derived from a long form name is shortened to fit FormStyle.Name (NVARCHAR 255)',
    file: 'packages/Angular/src/lib/builder/design-state.service.ts',
    find: '  return `${base.slice(0, STYLE_NAME_MAX_LENGTH - suffix.length).trimEnd()}${suffix}`;',
    replace: '  return `${base}${suffix}`;',
    suite: 'packages/Angular',
    killedBy: ['src/lib/builder/design-state.service.spec.ts'],
  },
  // --- respondent-host: the boot warning for a GRAPHQL_ROOT_PATH Forms cannot address ---------
  {
    name: 'root-path/prefixed-graphql-exempt',
    behaviour: 'a prefixed GraphQL root path such as /api/graphql is warned about, because /forms/* is not under it',
    file: 'packages/Server/src/respondent-host/config.ts',
    find: "  if (bare === '' || /^graphql$/i.test(bare)) {",
    replace: "  if (bare === '' || /(^|\\/)graphql$/i.test(bare)) {",
    suite: 'packages/Server',
    killedBy: ['src/respondent-host/__tests__/config.spec.ts'],
  },
  // --- Person Forms section (#285): what the list loads, when, and which result it keeps ------
  {
    name: 'person-forms/refresh-before-first-load',
    behaviour: "a host-form record refresh is ignored by a list that never loaded (the refresh coordinator's contract)",
    file: 'packages/Angular/src/lib/form-panels/person-form-responses-list.component.ts',
    find: '    if (this.loadSequence > 0) void this.load();',
    replace: '    void this.load();',
    suite: 'packages/Angular',
    killedBy: ['src/lib/form-panels/person-form-responses-list.component.spec.ts'],
  },
  {
    name: 'person-forms/superseded-result-applied',
    behaviour: 'a slow earlier load cannot overwrite the rows a newer load (refresh, Retry, new person) already showed',
    file: 'packages/Angular/src/lib/form-panels/person-form-responses-list.component.ts',
    find: '      if (sequence !== this.loadSequence) return; // superseded: a newer load owns the state',
    replace: '      // superseded check removed',
    suite: 'packages/Angular',
    killedBy: ['src/lib/form-panels/person-form-responses-list.component.spec.ts'],
  },
  {
    name: 'person-forms/superseded-failure-takes-the-screen',
    behaviour: 'a slow earlier load that fails cannot replace a newer successful list with the error state',
    file: 'packages/Angular/src/lib/form-panels/person-form-responses-list.component.ts',
    find: '    if (sequence !== this.loadSequence) return;\n    this.ErrorMessage.set(LOAD_FAILED_MESSAGE);',
    replace: '    this.ErrorMessage.set(LOAD_FAILED_MESSAGE);',
    suite: 'packages/Angular',
    killedBy: ['src/lib/form-panels/person-form-responses-list.component.spec.ts'],
  },
  {
    name: 'person-forms/latch-ignores-expansion',
    behaviour: 'the Forms list is not mounted (and queries nothing) until its section is first expanded',
    file: 'packages/Angular/src/lib/form-panels/person-form-responses.model.ts',
    find: '    if (this.latchedFor === null && isSaved && isExpanded) this.latchedFor = record;',
    replace: '    if (this.latchedFor === null && isSaved) this.latchedFor = record;',
    suite: 'packages/Angular',
    killedBy: ['src/lib/form-panels/person-form-responses.model.spec.ts'],
  },
  {
    name: 'person-forms/latch-mounts-unsaved-record',
    behaviour: 'an unsaved Person never mounts the Forms list, even with the section expanded',
    file: 'packages/Angular/src/lib/form-panels/person-form-responses.model.ts',
    find: '    if (this.latchedFor === null && isSaved && isExpanded) this.latchedFor = record;',
    replace: '    if (this.latchedFor === null && isExpanded) this.latchedFor = record;',
    suite: 'packages/Angular',
    killedBy: ['src/lib/form-panels/person-form-responses.model.spec.ts'],
  },
  {
    name: 'person-forms/latch-survives-record-change',
    behaviour: 'opening a different Person resets the latch, so a collapsed section for them stays lazy',
    file: 'packages/Angular/src/lib/form-panels/person-form-responses.model.ts',
    find: '    if (this.latchedFor !== record) this.latchedFor = null;',
    replace: '    // record-change reset removed',
    suite: 'packages/Angular',
    killedBy: ['src/lib/form-panels/person-form-responses.model.spec.ts'],
  },
  {
    name: 'person-forms/filter-accepts-non-guid',
    behaviour: 'only a GUID person id is interpolated into the RunView filter — anything else is refused, not queried',
    file: 'packages/Angular/src/lib/form-panels/person-form-responses.model.ts',
    find: '  if (!GUID.test(personId)) {',
    replace: '  if (personId.length < 0) {',
    suite: 'packages/Angular',
    killedBy: ['src/lib/form-panels/person-form-responses.model.spec.ts'],
  },
  // --- #291: the asset byte cache and the welcome gate ---------------------------------------
  {
    name: 'asset-cache/key-ignores-where-the-row-points',
    behaviour: 'kept bytes are found only under the id AND the provider and key the row names now',
    file: 'packages/Server/src/asset/asset.service.ts',
    find: '  return `${fileId.toUpperCase()}|${providerId.toUpperCase()}|${providerKey}`;',
    replace: '  return `${fileId.toUpperCase()}`;',
    suite: 'packages/Server',
    killedBy: ['src/asset/__tests__/asset.service.spec.ts'],
  },
  {
    name: 'asset-cache/no-single-flight',
    behaviour: 'concurrent first requests for one asset share one storage read',
    file: 'packages/Server/src/asset/asset-byte-cache.ts',
    find: '    if (pending) return pending;',
    replace: '    if (false && pending) return pending;',
    suite: 'packages/Server',
    killedBy: ['src/asset/__tests__/asset-byte-cache.spec.ts', 'src/asset/__tests__/asset.service.spec.ts'],
  },
  {
    name: 'welcome-gate/stale-load-reveals',
    behaviour: 'an earlier or destroyed load never reveals the welcome screen',
    file: 'packages/Angular/src/lib/widget/core/welcome-gate.ts',
    find: '    if (--waitingReady === 0 && hooks.isCurrent()) hooks.reveal(failed);',
    replace: '    if (--waitingReady === 0) hooks.reveal(failed);',
    suite: 'packages/Angular',
    killedBy: ['src/lib/widget/core/welcome-gate.spec.ts'],
  },
  {
    name: 'welcome-gate/first-image-reveals',
    behaviour: 'the welcome screen waits for the LAST of its images, not the first',
    file: 'packages/Angular/src/lib/widget/core/welcome-gate.ts',
    find: '    if (--waitingReady === 0 && hooks.isCurrent()) hooks.reveal(failed);',
    replace: '    if (--waitingReady >= 0 && hooks.isCurrent()) hooks.reveal(failed);',
    suite: 'packages/Angular',
    killedBy: ['src/lib/widget/core/welcome-gate.spec.ts'],
  },
  {
    name: 'welcome-gate/failure-not-reported',
    behaviour: 'the reveal names the images the gate saw fail',
    file: 'packages/Angular/src/lib/widget/core/welcome-gate.ts',
    find: "      if (outcome === 'failed') failed.add(url);",
    replace: '      void outcome;',
    suite: 'packages/Angular',
    killedBy: ['src/lib/widget/core/welcome-gate.spec.ts'],
  },
  {
    name: 'welcome-gate/known-broken-logo-rendered',
    behaviour: 'a logo the gate saw fail is marked broken before the reveal, not rendered and dropped',
    file: 'packages/Angular/src/lib/widget/mj-form.component.ts',
    find: '        if (logo && failed.has(logo) && this.logoUrl() === logo) this.logoBroken.set(true);',
    replace: '        void failed;',
    suite: 'packages/Angular',
    killedBy: ['src/lib/widget/image-prefetch.wiring.spec.ts'],
  },
  // --- FormReportingEngine (#303 Task 9): response reporting's privacy and paging guards -----
  {
    name: "reporting/headline-counts-every-status",
    behaviour: "the headline counts Complete responses only; a Partial autosave is not a response",
    file: "packages/CoreEntitiesServer/src/reporting/headline.ts",
    find: "    TotalResponses: row.CompleteCount,",
    replace: "    TotalResponses: row.StartedCount,",
    suite: 'packages/CoreEntitiesServer',
    killedBy: ["src/operations/__tests__/ReportingServerOperations.spec.ts", "src/reporting/__tests__/FormReportingEngine.parity.spec.ts", "src/reporting/__tests__/FormReportingEngine.spec.ts", "src/reporting/__tests__/headline-and-funnel.spec.ts"],
  },
  {
    name: "reporting/nps-scores-off-scale-ratings",
    behaviour: "NPS is scored over ratings 0..10 only; a stored 99 must not make a promoter",
    file: "packages/CoreEntitiesServer/src/reporting/breakdowns.ts",
    find: "      if (rating < NPS_MIN || rating > NPS_MAX) {",
    replace: "      if (rating < NPS_MIN && rating > NPS_MAX) {",
    suite: 'packages/CoreEntitiesServer',
    killedBy: ["src/reporting/__tests__/FormReportingEngine.parity.spec.ts", "src/reporting/__tests__/breakdowns.spec.ts"],
  },
  {
    name: "reporting/off-list-choice-shipped-as-its-text",
    behaviour: "a choice value outside the options is counted as Other, never returned under its own text",
    file: "packages/CoreEntitiesServer/src/reporting/breakdowns.ts",
    find: "      offList += row.ValueCount;",
    replace: "      counts.set(row.Value, row.ValueCount);\n      options = [...options, { id: row.Value, label: row.Value, value: row.Value, displayOrder: 0 }];",
    suite: 'packages/CoreEntitiesServer',
    killedBy: ["src/reporting/__tests__/FormReportingEngine.parity.spec.ts", "src/reporting/__tests__/breakdowns.spec.ts"],
  },
  {
    name: "reporting/matrix-off-list-cell-shipped-as-its-text",
    behaviour: "a Matrix row or column the author never offered is counted as Other, never returned as text",
    file: "packages/CoreEntitiesServer/src/reporting/breakdowns.ts",
    find: "        const key = cellKey(rowValues.has(row) ? row : OFF_LIST_LABEL, columnValues.has(cell) ? cell : OFF_LIST_LABEL);",
    replace: "        const key = cellKey(row, cell);\n        if (!rowValues.has(row)) rows.push({ id: row, label: row, value: row, displayOrder: 0 });\n        if (!columnValues.has(cell)) columns.push({ id: cell, label: cell, value: cell, displayOrder: 0 });",
    suite: 'packages/CoreEntitiesServer',
    killedBy: ["src/reporting/__tests__/breakdowns.spec.ts"],
  },
  {
    name: "reporting/funnel-keeps-pages-that-ask-nothing",
    behaviour: "a page with no answerable question is not a funnel step (a welcome page zeroed every retention)",
    file: "packages/CoreEntitiesServer/src/reporting/funnel.ts",
    find: "    .some((type) => isFormQuestionType(type) && isAnswerableQuestionType(type));",
    replace: "    .some((type) => isFormQuestionType(type));",
    suite: 'packages/CoreEntitiesServer',
    killedBy: ["src/reporting/__tests__/FormReportingEngine.parity.spec.ts", "src/reporting/__tests__/headline-and-funnel.spec.ts"],
  },
  {
    name: "reporting/themes-mined-from-short-text",
    behaviour: "themes are mined from LongText only, so names typed into a ShortText never become terms",
    file: "packages/CoreEntitiesServer/src/reporting/open-text.ts",
    find: "      const themesApply = question.type === 'LongText';",
    replace: "      const themesApply = question.type === 'LongText' || question.type === 'ShortText';",
    suite: 'packages/CoreEntitiesServer',
    killedBy: ["src/reporting/__tests__/FormReportingEngine.parity.spec.ts", "src/reporting/__tests__/profile-and-open-text.spec.ts"],
  },
  {
    name: "reporting/summary-queries-run-as-the-caller",
    behaviour: "the summary's queries run as the system user, which holds their run permissions",
    file: "packages/CoreEntitiesServer/src/engines/FormReportingEngine.ts",
    find: "        const system = systemUserFor(seams);",
    replace: "        const system = user;",
    suite: 'packages/CoreEntitiesServer',
    killedBy: ["src/operations/__tests__/ReportingServerOperations.spec.ts", "src/reporting/__tests__/FormReportingEngine.spec.ts"],
  },
  {
    name: "reporting/list-page-unbounded",
    behaviour: "a response page is lowered to the server's page size, never read unbounded",
    file: "packages/CoreEntitiesServer/src/engines/FormReportingEngine.ts",
    find: "    maxRows: Math.min(request.maxRows, MAX_RESPONSE_PAGE_SIZE),",
    replace: "    maxRows: request.maxRows,",
    suite: 'packages/CoreEntitiesServer',
    killedBy: ["src/reporting/__tests__/FormReportingEngine.spec.ts"],
  },
  {
    name: "reporting/list-order-without-id-tiebreak",
    behaviour: "list order ends on ID, so paging an export never repeats or skips tied rows",
    file: "packages/CoreEntitiesServer/src/engines/FormReportingEngine.ts",
    find: "  'SubmittedAt DESC': 'SubmittedAt DESC, ID',",
    replace: "  'SubmittedAt DESC': 'SubmittedAt DESC',",
    suite: 'packages/CoreEntitiesServer',
    killedBy: ["src/reporting/__tests__/FormReportingEngine.spec.ts"],
  },
  {
    name: "reporting/detail-labels-from-another-form",
    behaviour: "a response's answers are labelled only by a version of its own form",
    file: "packages/CoreEntitiesServer/src/engines/FormReportingEngine.ts",
    find: "  if (!version || !UUIDsEqual(version.FormID, response.FormID)) {",
    replace: "  if (!version) {",
    suite: 'packages/CoreEntitiesServer',
    killedBy: ["src/reporting/__tests__/FormReportingEngine.spec.ts"],
  },
  {
    name: "reporting/insight-cap-unreported",
    behaviour: "when the answer-row read stops at its cap, the summary says so instead of presenting a sample as the whole",
    file: "packages/CoreEntitiesServer/src/reporting/insight-answers.ts",
    find: "  return { rows, capped: rows.length < total };",
    replace: "  return { rows, capped: false };",
    suite: 'packages/CoreEntitiesServer',
    killedBy: ["src/reporting/__tests__/insight-answers.spec.ts"],
  },
  {
    name: "reporting/reading-rule-admits-magic-link",
    behaviour: "a respondent's magic-link session can never read a form's responses",
    file: "packages/CoreEntitiesServer/src/operations/form-authoring-authorization.ts",
    find: "  const session = sessionRefusal(user, \"read a form's responses\");",
    replace: "  const session = user ? null : sessionRefusal(user, \"read a form's responses\");",
    suite: 'packages/CoreEntitiesServer',
    killedBy: ["src/operations/__tests__/ReportingServerOperations.spec.ts", "src/operations/__tests__/form-authoring-authorization.spec.ts"],
  },
  {
    name: "reporting/reading-rule-skips-entity-reads",
    behaviour: "reading responses needs Read on the form, its versions, its responses and their answers",
    file: "packages/CoreEntitiesServer/src/operations/form-authoring-authorization.ts",
    find: "    const refusal = entityRightRefusal(entityName, 'CanRead', user, metadata);",
    replace: "    const refusal = entityName ? null : entityRightRefusal(entityName, 'CanRead', user, metadata);",
    suite: 'packages/CoreEntitiesServer',
    killedBy: ["src/operations/__tests__/ReportingServerOperations.spec.ts", "src/operations/__tests__/form-authoring-authorization.spec.ts"],
  },
  {
    name: "reporting/summary-elevates-for-a-row-filtered-caller",
    behaviour: "a caller whose reads of responses or answers are row-filtered gets no summary computed as the system user",
    file: "packages/CoreEntitiesServer/src/operations/form-authoring-authorization.ts",
    find: "      if (entity.GetEffectiveRowFilterWhereClause(user, EntityPermissionType.Read, '').trim() !== '') {",
    replace: "      if (entity.GetEffectiveRowFilterWhereClause(user, EntityPermissionType.Read, '').trim() === 'never') {",
    suite: 'packages/CoreEntitiesServer',
    killedBy: ["src/reporting/__tests__/FormReportingEngine.spec.ts", "src/operations/__tests__/ReportingServerOperations.spec.ts", "src/operations/__tests__/form-authoring-authorization.spec.ts"],
  },
  {
    name: "reporting/engine-skips-its-elevation-gate",
    behaviour: "the engine applies the reading rule and the row-filter check itself, so an in-process caller cannot skip them",
    file: "packages/CoreEntitiesServer/src/engines/FormReportingEngine.ts",
    find: "        refuseElevationFor(user, provider);",
    replace: "        void refuseElevationFor;",
    suite: 'packages/CoreEntitiesServer',
    killedBy: ["src/operations/__tests__/ReportingServerOperations.spec.ts", "src/reporting/__tests__/FormReportingEngine.spec.ts"],
  },
  // --- the builder's structural writes (#303 Task 10a) -------------------------------------------
  {
    name: 'builder/autosave-races-structural-save',
    behaviour: 'a field autosave waits for a structural graph save in flight, so its pre-edit DisplayOrder cannot undo it',
    file: 'packages/Angular/src/lib/builder/builder-state.service.ts',
    find: '      .then(() => this.structuralInFlight ?? undefined)\n',
    replace: '',
    suite: 'packages/Angular',
    killedBy: ['src/lib/builder/builder-state.structure.spec.ts'],
  },
  {
    name: 'builder/field-save-ships-a-graph',
    behaviour: "a field autosave is one row's save; its loaded collections never ride along as a graph",
    file: 'packages/Angular/src/lib/builder/builder-state.service.ts',
    find: '    options.SkipRelatedCollections = true;',
    replace: '    options.SkipRelatedCollections = false;',
    suite: 'packages/Angular',
    killedBy: ['src/lib/builder/builder-state.structure.spec.ts'],
  },
  {
    name: 'builder/refused-reorder-left-on-screen',
    behaviour: 'a refused in-section reorder puts the question back, since nothing was written',
    file: 'packages/Angular/src/lib/builder/form-builder.component.ts',
    find: '        moveItemInArray(page.questions, to, from);\n',
    replace: '',
    suite: 'packages/Angular',
    killedBy: ['src/lib/builder/form-builder.verbs.spec.ts'],
  },
  {
    name: 'builder/publish-leaves-stale-status',
    behaviour: "after a publish the open record takes the server's Status back, so its next save does not send Draft",
    file: 'packages/Angular/src/lib/builder/form-builder.component.ts',
    find: '      if (!(await this.refreshFormRecord())) {',
    replace: '      if (!(await Promise.resolve(true))) {',
    suite: 'packages/Angular',
    killedBy: ['src/lib/builder/form-builder.verbs.spec.ts'],
  },
  {
    name: 'builder/style-save-ships-a-graph',
    behaviour: "applying a style saves the form row alone; the form's loaded pages and screens never ride along",
    file: 'packages/Angular/src/lib/builder/design-state.service.ts',
    find: '    options.SkipRelatedCollections = true;',
    replace: '    options.SkipRelatedCollections = false;',
    suite: 'packages/Angular',
    killedBy: ['src/lib/builder/design-state.service.spec.ts'],
  },
  {
    name: 'builder/direct-save-skips-the-queue',
    behaviour: 'a direct field save (name, title, toggle) goes through the one save queue: flushed before publish, held during a structural save',
    file: 'packages/Angular/src/lib/builder/builder-state.service.ts',
    find: "    return this.chainSave(entity, 'save');",
    replace: "    return this.saveChecked(entity, 'save');",
    suite: 'packages/Angular',
    killedBy: ['src/lib/builder/builder-state.structure.spec.ts'],
  },
  {
    name: 'builder/added-option-left-to-the-caller',
    behaviour: 'the service puts a saved option into the question when its save runs, so a queued delete cannot drop it from the screen',
    file: 'packages/Angular/src/lib/builder/builder-state.service.ts',
    find: '      node.options.push(option);\n',
    replace: '',
    suite: 'packages/Angular',
    killedBy: ['src/lib/builder/builder-state.structure.spec.ts'],
  },
  {
    name: 'builder/publish-refusal-assumed-about-rules',
    behaviour: "a publish refusal is retracted on a rule fix only when the server's reason IS the broken-rule refusal",
    file: 'packages/Angular/src/lib/builder/form-builder.component.ts',
    find: '      this.refusedRules = broken.length > 0 && outcome.error === brokenRuleRefusal(broken) ? broken : null;',
    replace: '      this.refusedRules = broken.length > 0 ? broken : null;',
    suite: 'packages/Angular',
    killedBy: ['src/lib/builder/form-builder.verbs.spec.ts'],
  },
  {
    name: 'builder/record-misses-operation-writes',
    behaviour: "the open record adopts the form row after an operation writes it, so a field save cannot send stale Settings or Status back",
    file: 'packages/Angular/src/lib/builder/form-builder.component.ts',
    find: '    this.watchForFormOperations();\n',
    replace: '',
    suite: 'packages/Angular',
    killedBy: ['src/lib/builder/form-builder.verbs.spec.ts'],
  },
  {
    name: 'engine/delete-template-deletes-a-form',
    behaviour: 'DeleteTemplate refuses a working form; only a template is ever deleted',
    file: 'packages/CoreEntitiesServer/src/engines/FormAuthoringEngine.ts',
    find: '      if (!form.IsTemplate) {',
    replace: '      if (false) {',
    suite: 'packages/CoreEntitiesServer',
    killedBy: ['src/engines/__tests__/FormAuthoringEngine.delete-template.spec.ts'],
  },
  {
    name: 'engine/delete-template-ignores-attached',
    behaviour: 'DeleteTemplate refuses a template with responses, versions or share links before deleting anything',
    file: 'packages/CoreEntitiesServer/src/engines/FormAuthoringEngine.ts',
    find: '      await refuseAttachedRecords(form.ID, provider, user);\n',
    replace: '',
    suite: 'packages/CoreEntitiesServer',
    killedBy: ['src/engines/__tests__/FormAuthoringEngine.delete-template.spec.ts'],
  },
  {
    name: 'builder/template-delete-announced-as-a-save',
    behaviour: "the gallery's Forms.DeleteTemplate is announced as a DELETE, so an open builder's 'Saved as template' indicator clears",
    file: 'packages/Angular/src/lib/templates/templates-gallery.component.ts',
    find: "        'delete',\n      );",
    replace: '      );',
    suite: 'packages/Angular',
    killedBy: ['src/lib/builder/form-builder.verbs.spec.ts'],
  },
  {
    name: 'builder/design-panel-saves-outside-the-queue',
    behaviour: "the Design panel uses the builder's DesignStateService (the queued one), not one of its own",
    file: 'packages/Angular/src/lib/builder/design-panel.component.ts',
    find: '  providers: [],',
    replace: '  providers: [DesignStateService],',
    suite: 'packages/Angular',
    killedBy: ['src/lib/builder/design-queue.spec.ts'],
  },
  {
    name: 'builder/publish-rereads-the-record-twice',
    behaviour: "the builder skips re-reading for its own operations' announcements; publish re-reads once, itself",
    file: 'packages/Angular/src/lib/builder/form-builder.component.ts',
    find: '        if (this.ownOperations === 0) {',
    replace: '        if (true) {',
    suite: 'packages/Angular',
    killedBy: ['src/lib/builder/form-builder.verbs.spec.ts'],
  },
  {
    name: 'shared/operation-write-not-announced',
    behaviour: 'a successful operation announces the entities it wrote, so the builder header, home grid and gallery re-read',
    file: 'packages/Angular/src/lib/shared/remote-operation.ts',
    find: '    announceWrites(writes, writeKind);\n',
    replace: '',
    suite: 'packages/Angular',
    killedBy: ['src/lib/shared/remote-operation.spec.ts'],
  },
  {
    name: 'home/template-notes-wiped-by-reload',
    behaviour: "a saved template's copy notes are shown after the grid reload, whose start clears the alert",
    file: 'packages/Angular/src/lib/home/forms-home-dashboard.component.ts',
    find: "      if (outcome.output.Warnings.length > 0) {\n        this.errorMessage = outcome.output.Warnings.join(' ');\n      }",
    replace: '',
    suite: 'packages/Angular',
    killedBy: ['src/lib/home/forms-home-dashboard.component.spec.ts'],
  },
  // --- #303 Task 10b: responses, export and the reporting dashboard on the operations ----------
  {
    name: 'responses/export-pages-newest-first',
    behaviour: 'the export pages oldest first, so a response submitted mid-export lands after the last page instead of shifting every later page and repeating a row',
    file: 'packages/Angular/src/lib/responses/response-reads.ts',
    find: "OrderBy: 'SubmittedAt ASC', IncludeAnswers: true },",
    replace: "OrderBy: 'SubmittedAt DESC', IncludeAnswers: true },",
    suite: 'packages/Angular',
    killedBy: ['src/lib/responses/response-reads.spec.ts'],
  },
  {
    name: 'responses/export-reads-past-its-cap',
    behaviour: 'one export reads at most MAX_EXPORT_PAGES pages; a huge form is never read without end into the browser',
    file: 'packages/Angular/src/lib/responses/response-reads.ts',
    find: '  for (let page = 0; page < MAX_EXPORT_PAGES; page++) {',
    replace: '  for (let page = 0; page < MAX_EXPORT_PAGES * 2; page++) {',
    suite: 'packages/Angular',
    killedBy: ['src/lib/responses/response-reads.spec.ts'],
  },
  {
    name: 'responses/export-cap-unreported',
    behaviour: 'an export the page cap stopped says it holds only part of the form',
    file: 'packages/Angular/src/lib/responses/response-reads.ts',
    find: '  return { rows: rows.reverse(), definitionJSON: first?.DefinitionJSON ?? null, total, capped: rows.length < total };',
    replace: '  return { rows: rows.reverse(), definitionJSON: first?.DefinitionJSON ?? null, total, capped: false };',
    suite: 'packages/Angular',
    killedBy: ['src/lib/responses/response-reads.spec.ts', 'src/lib/dashboard/services/forms-reporting-export.service.spec.ts'],
  },
  {
    name: 'responses/export-mixes-label-versions',
    behaviour: 'a form published again mid-export is refused, not written with answers under the first page\'s columns',
    file: 'packages/Angular/src/lib/responses/response-reads.ts',
    find: '    if (output.LabelVersionID !== first.LabelVersionID) {',
    replace: '    if (false) {',
    suite: 'packages/Angular',
    killedBy: ['src/lib/responses/response-reads.spec.ts'],
  },
  {
    name: 'responses/detail-ids-compared-unfolded',
    behaviour: 'answers match their questions whatever GUID casing the server read them in, so none is dropped as unlabelled',
    file: 'packages/Angular/src/lib/responses/response-aggregations.ts',
    find: '  const answerByQuestion = new Map(answers.map((a) => [foldQuestionId(a.QuestionID), a]));',
    replace: '  const answerByQuestion = new Map(answers.map((a) => [a.QuestionID, a]));',
    suite: 'packages/Angular',
    killedBy: ['src/lib/responses/response-aggregations.spec.ts'],
  },
  {
    name: 'responses/detail-not-labelled-from-published-version',
    behaviour: 'the list surfaces label an opened response from the form\'s Published version, as every other response in the list is',
    file: 'packages/Angular/src/lib/responses/responses-tab.component.ts',
    find: '      const detail = await readResponseDetail(responseId, this.LabelVersionID());',
    replace: '      const detail = await readResponseDetail(responseId);',
    suite: 'packages/Angular',
    killedBy: ['src/lib/responses/responses-tab.component.spec.ts'],
  },
  {
    name: 'responses/stale-detail-applied-after-refresh',
    behaviour: 'a response that finishes opening after the reader refreshed the list is dropped, not shown over the new list',
    file: 'packages/Angular/src/lib/responses/responses-tab.component.ts',
    find: '      if (generation === this.generation) {\n        this.Detail.set(detail);',
    replace: '      if (true) {\n        this.Detail.set(detail);',
    suite: 'packages/Angular',
    killedBy: ['src/lib/responses/responses-tab.component.spec.ts'],
  },
  {
    name: 'dashboard/summary-refusal-shown-as-failure',
    behaviour: 'a summary the operation refuses to this reader (FORBIDDEN: row-restricted, or no read access) reads "not available to you", not as an error',
    file: 'packages/Angular/src/lib/dashboard/services/forms-reporting.service.ts',
    find: "    if (outcome.resultCode === 'FORBIDDEN') {",
    replace: '    if (false) {',
    suite: 'packages/Angular',
    killedBy: ['src/lib/dashboard/services/forms-reporting.service.spec.ts'],
  },
  {
    name: 'responses/export-ignores-a-changed-list',
    behaviour: 'an export refuses, writing no file, when responses are added or deleted between its pages — offset paging would repeat or silently skip a row',
    file: 'packages/Angular/src/lib/responses/response-reads.ts',
    find: '    if (output.TotalRowCount !== first.TotalRowCount || output.Rows.some((row) => seen.has(row.ResponseID))) {',
    replace: '    if (false) {',
    suite: 'packages/Angular',
    killedBy: ['src/lib/responses/response-reads.spec.ts', 'src/lib/dashboard/services/forms-reporting-export.service.spec.ts'],
  },
  {
    // Was the Load-more check that refused to append a page the list had shifted under. The table
    // now reads numbered pages (UI audit F08), so nothing is appended; what can go wrong is a page
    // past the end after the list shrank, which must land on the last page, not an empty table.
    name: 'responses/page-past-the-end-lands-on-last',
    behaviour: 'a page past the end (the list shrank since the link or the last page turn) is read again as the last page, not shown empty',
    file: 'packages/Angular/src/lib/responses/responses-tab.component.ts',
    find: '      if (generation === this.generation && pastTheEnd) {',
    replace: '      if (false) {',
    suite: 'packages/Angular',
    killedBy: ['src/lib/responses/responses-tab.component.spec.ts'],
  },
  {
    // A second delete used to leave the tree before the first one's held write ran; that write
    // renumbers what it finds, so Undo restored the second at a position the rows no longer had.
    name: 'builder/second-delete-waits-for-the-held-one',
    behaviour: 'a new delete takes its item out of the tree only after the delete already held is written',
    file: 'packages/Angular/src/lib/builder/builder-state.service.ts',
    find: '      await this.pendingDelete.release();',
    replace: '      void 0;',
    suite: 'packages/Angular',
    killedBy: ['src/lib/builder/builder-state.held-delete.spec.ts'],
  },
  {
    // Next at a page edge reads the page, then opens its first response. A reader who went Back
    // while the page loaded was pulled back into a detail they had just closed.
    name: 'responses/next-across-a-page-respects-back',
    behaviour: 'Next across a page boundary opens nothing when the page failed or the reader left the response meanwhile',
    file: 'packages/Angular/src/lib/responses/responses-tab.component.ts',
    find: '    if (!(await this.load(true, { ...q, page: q.page + direction })) || this.Detail() !== open) {',
    replace: '    if (!(await this.load(true, { ...q, page: q.page + direction })) && false) {',
    suite: 'packages/Angular',
    killedBy: ['src/lib/responses/responses-tab.component.spec.ts'],
  },
  {
    name: 'reporting/summary-authorize-skips-row-filter',
    behaviour: 'the summary operation refuses a row-filtered caller in Authorize, as FORBIDDEN, before anything runs as the system user',
    file: 'packages/CoreEntitiesServer/src/operations/form-authoring-authorization.ts',
    find: '  const refusal = responseReadingRefusal(user, metadata) ?? (user ? responseRowFilterRefusal(user, metadata) : null);',
    replace: '  const refusal = responseReadingRefusal(user, metadata);',
    suite: 'packages/CoreEntitiesServer',
    killedBy: ['src/operations/__tests__/ReportingServerOperations.spec.ts'],
  },
  {
    name: 'reporting/pinned-label-refused',
    behaviour: "a response whose own version cannot be read still returns its runs and records, with the labels reported unavailable rather than the whole detail refused",
    file: 'packages/CoreEntitiesServer/src/engines/FormReportingEngine.ts',
    find: '  const label = explicitVersionId\n    ? parseExplicitResponseLabel(typedVersionResult, response, explicitVersionId)\n    : parsePinnedResponseLabel(typedVersionResult, response, unavailable);',
    replace: '  const label = parseExplicitResponseLabel(typedVersionResult, response, explicitVersionId ?? response.FormVersionID);',
    suite: 'packages/CoreEntitiesServer',
    killedBy: ['src/reporting/__tests__/FormReportingEngine.spec.ts'],
  },
  {
    name: 'dashboard/export-notice-on-another-form',
    behaviour: "a partial-export notice is shown only while its own form is on screen",
    file: 'packages/Angular/src/lib/dashboard/forms-reporting-dashboard.component.ts',
    find: '      if (this.selectedForm?.formId === exportedForm.formId) {\n        this.exportNotice = outcome.notice;',
    replace: '      if (true) {\n        this.exportNotice = outcome.notice;',
    suite: 'packages/Angular',
    killedBy: ['src/lib/dashboard/forms-reporting-dashboard.selection.spec.ts'],
  },
];

/**
 * The spec files one suite's mutants are judged by, deduplicated — which is also exactly the set
 * its baseline must prove green. A test no mutant ever runs cannot turn a SURVIVED into a KILLED,
 * so it has no place in the measurement either way.
 */
export function killFilesFor(mutants, suite) {
  return [...new Set(mutants.filter((m) => m.suite === suite).flatMap((m) => m.killedBy))].sort();
}

/** Apply `entry` to its file, run its suite, restore. Returns one of the four verdicts. */
export function runMutant(entry, { repoRoot = REPO_ROOT, run = runSuite } = {}) {
  if (!Array.isArray(entry.killedBy) || entry.killedBy.length === 0) {
    // Not a fallback to the whole suite: that is the slow behaviour this field exists to remove,
    // and it would come back silently on the one entry that forgot it.
    throw new Error(`${entry.name}: killedBy must name at least one spec file that kills this mutant`);
  }
  const path = join(repoRoot, entry.file);
  const original = readFileSync(path, 'utf-8');
  const occurrences = original.split(entry.find).length - 1;
  if (occurrences !== 1) {
    return { verdict: 'NOT APPLIED', detail: `find matched ${occurrences} times` };
  }
  writeFileSync(path, original.replace(entry.find, entry.replace));
  try {
    const result = run(join(repoRoot, entry.suite), entry.killedBy);
    if (result.crashed) return { verdict: 'CRASHED', detail: result.detail };
    return result.failed > 0
      ? { verdict: 'KILLED', detail: `${result.failed} failing` }
      : { verdict: 'SURVIVED', detail: `${result.passed} passing, 0 failing` };
  } finally {
    writeFileSync(path, original);
  }
}

/** ANSI SGR escapes — vitest colours its summary wherever it thinks it has a terminal. */
const ANSI = /\x1b\[[0-9;]*m/g;

/**
 * Read vitest's `Tests  N failed | M passed` line out of a run's combined output. Anything
 * without one is a CRASH — never a kill.
 *
 * Colour is stripped first. The first CI run of this gate reported BASELINE FAILED on a green
 * suite: GitHub Actions enables colour, so the summary arrived as
 * `\x1b[2m Tests \x1b[22m\x1b[1m\x1b[32m73 passed…` and a plain-text regex could not see it, while
 * a local `spawnSync` has no TTY and never showed the problem. The gate failed loud rather than
 * passing false — the designed direction — but a gate that cannot run in CI protects nothing.
 */
export function parseSuiteSummary(out) {
  const plain = out.replace(ANSI, '');
  const summary = plain.match(/Tests\s+(?:(\d+) failed \| )?(\d+) passed/);
  if (!summary) return { crashed: true, detail: plain.slice(-400) };
  return { crashed: false, failed: Number(summary[1] ?? 0), passed: Number(summary[2]) };
}

/**
 * How to start a suite's own vitest: `node <its vitest.mjs>`, or `npx vitest` when that cannot be
 * found.
 *
 * `npx` is not free here. Before vitest prints anything, npm loads the workspace's installed tree to
 * decide whether `vitest` is already in it: `npx vitest --version` alone took 3.2s, against 2.4s for
 * a whole `vitest run` of a 50-test spec file started directly. At one run per mutant plus a baseline
 * per suite, that was over ten minutes of the gate spent asking npm a question with one answer.
 *
 * The answer is resolved from the suite's own package.json, so it is the same vitest `npx` would
 * have started, with the same arguments, environment and working directory. When it cannot be
 * resolved the run falls back to `npx` — the previous behaviour, not a new one.
 */
export function vitestCommand(cwd) {
  try {
    const manifestPath = createRequire(join(cwd, 'package.json')).resolve('vitest/package.json');
    const { bin } = JSON.parse(readFileSync(manifestPath, 'utf-8'));
    const entry = typeof bin === 'string' ? bin : bin?.vitest;
    if (entry) return { command: process.execPath, args: [join(dirname(manifestPath), entry)] };
  } catch {
    // Not installed where Node can see it from this suite; `npx` will look the way it always did.
  }
  return { command: 'npx', args: ['vitest'] };
}

/**
 * Run the named spec files of a package's vitest suite and read its summary line.
 *
 * `files` is not an optimisation bolted onto a full-suite runner — it IS the instrument. Vitest's
 * per-file cost here is collection, not assertion: packages/Server spends ~90s collecting its 78
 * spec files and 800ms running the 996 tests inside them. Handing it the one or two files that can
 * observe the mutated source turns a 37.5s CI run into a ~4s one, and running fewer tests can only
 * ever turn a KILLED into a SURVIVED — never the reverse — so the gate can only get stricter.
 *
 * A `files` entry matching no test file is not silent: vitest exits 1 with "No test files found"
 * and no summary line, which `parseSuiteSummary` reports as CRASHED.
 */
function runSuite(cwd, files) {
  const vitest = vitestCommand(cwd);
  const res = spawnSync(vitest.command, [...vitest.args, 'run', '--reporter=default', ...files], {
    cwd,
    encoding: 'utf-8',
    timeout: SUITE_TIMEOUT_MS,
    // A KILLED mutant can print a great deal: a failing `rejects` assertion dumps the whole value
    // the promise resolved with, and one export spec printed 14 MB. At spawnSync's 1 MB default the
    // pipe overflows (ENOBUFS) and the gate reports a kill as CRASHED (#306's first CI run).
    maxBuffer: 256 * 1024 * 1024,
    // NO_COLOR asks vitest not to colour at all; the parser strips colour anyway. Both, because
    // the failure mode is a gate that silently cannot run.
    env: { ...process.env, CI: '1', NO_COLOR: '1', FORCE_COLOR: '0' },
  });
  if (res.error) return { crashed: true, detail: res.error.message };
  return parseSuiteSummary(`${res.stdout ?? ''}\n${res.stderr ?? ''}`);
}

// ── WHICH MUTANTS A CHANGE CAN REACH ─────────────────────────────────────────────────────────────
//
// Running every mutant on every pull request took 22–33 minutes once the manifest passed 200, and a
// widget-only change paid for all 125 CoreEntitiesServer mutants. On a pull request the gate now
// runs only the mutants whose verdict the diff can move; a push, the nightly and a dispatch still
// run every one, so a mutant a selection missed is caught on `next` the moment the change lands.
//
// A mutant's verdict depends on: the file it edits, the spec files that must kill it, and what
// those specs load. So a mutant is selected when the diff touches any of
//   - its `file`;
//   - its `killedBy` specs;
//   - any file those specs import by relative path (one level), and, transitively, anything a test
//     helper among them imports (harnesses, fixtures, fakes — `isTestSupport`);
//   - any file a spec names as a string literal next to itself (`'mj-form.component.html'`): the
//     source-text specs read their subject with readFileSync, not import;
//   - anything under `src/` of a workspace package (`@mj-biz-apps/forms-*`) a spec or helper
//     imports, because a suite runs against its siblings' BUILT dist.
// And every mutant runs when the diff touches a global input (`isGlobalInput`): this gate and its
// workflow, any package.json, the lockfile and workspace files, any tsconfig, any vitest/vite config
// or setup file, turbo.json, and the CI install action.
//
// Every doubt resolves to running MORE. No base, an unreadable diff, or an import the scanner cannot
// resolve all select — the whole manifest for the first two, that mutant for the third. A wrong
// "run it" costs runner minutes; a wrong "skip it" is a green gate over a guard nobody measured.

const ALL_ZEROES = /^0{40}$/;

/** Paths a change to which can move the verdict of ANY mutant. */
const GLOBAL_EXACT = new Set([
  'scripts/check-guard-mutants.mjs',
  'scripts/check-guard-mutants.spec.mjs',
  '.github/workflows/guard-mutants.yml',
  'pnpm-lock.yaml',
  'pnpm-workspace.yaml',
  'turbo.json',
]);
const GLOBAL_PREFIXES = ['.github/actions/'];
const GLOBAL_BASENAMES = [
  /^package\.json$/,
  /^\.npmrc$/,
  /^tsconfig[\w.-]*\.json$/,
  /^(vite|vitest)\.(config|workspace)(\.[\w-]+)?\.[cm]?[jt]s$/,
  /(^|[.-])setup\.[cm]?[jt]s$/,
];

export function isGlobalInput(path) {
  if (GLOBAL_EXACT.has(path) || GLOBAL_PREFIXES.some((prefix) => path.startsWith(prefix))) return true;
  const base = posix.basename(path);
  return GLOBAL_BASENAMES.some((pattern) => pattern.test(base));
}

/** A file that exists to support specs: its own imports are followed, not just recorded. */
export function isTestSupport(path) {
  if (/\.spec\.[cm]?[jt]s$/.test(path)) return false;
  if (/\/(__tests__|__mocks__|testing|fixtures)\//.test(path)) return true;
  return /(harness|fixtures?|^fake-|^mock-|\.mock\.)/.test(posix.basename(path));
}

const RELATIVE_IMPORT =
  /(?:\bfrom\s*|\bimport\s*\(\s*|\bimport\s+|\bvi\.(?:mock|doMock|importActual)\(\s*|\brequire\(\s*)['"](\.{1,2}\/[^'"\n]+)['"]/g;
const WORKSPACE_IMPORT = /['"](@mj-biz-apps\/forms-[\w-]+)(?:\/[^'"\n]*)?['"]/g;
const FILE_LITERAL = /['"`]([\w.-]+(?:\/[\w.-]+)*\.(?:ts|html|css|sql|json|mjs))['"`]/g;

function resolveRelative(fromPath, specifier, isFile) {
  const base = posix.join(posix.dirname(fromPath), specifier);
  const candidates = [base, base.replace(/\.js$/, '.ts'), base.replace(/\.mjs$/, '.mts'), `${base}.ts`, `${base}.mjs`, `${base}/index.ts`];
  return candidates.find(isFile) ?? null;
}

/**
 * The repo path a source-text spec's string literal names, or null. Specs and helpers name files four
 * ways: beside themselves (`join(__dirname, 'x.html')`), from their package root (vitest's cwd),
 * from the package's `src/` (doc references like `testing/write-through-entity.ts`), and from the
 * repo root (`path.join(REPO_ROOT, 'migrations/…')`). Doc references can also name a sibling
 * package's file (`contracts/link-precedence.ts` lives in Entities), so each workspace package's
 * `src/` is tried last. Tried in that order; the first that exists wins. A wrong match can only
 * select a mutant more often, never less.
 */
export function resolveFileLiteral(literal, specPath, suite, isFile, packageDirs = []) {
  const bases = [posix.dirname(specPath), suite, posix.join(suite, 'src'), '', ...packageDirs.map((dir) => posix.join(dir, 'src'))];
  for (const base of bases) {
    const target = posix.normalize(posix.join(base, literal));
    if (!target.startsWith('../') && isFile(target)) return target;
  }
  return null;
}

/**
 * Everything one mutant's verdict reads, as repo-relative paths (`files`) and directory prefixes
 * (`prefixes`), plus anything the scanner could not resolve (`unresolved`) — which selects the
 * mutant on every diff rather than on none.
 *
 * `repo` is `{ read(path) → string | null, isFile(path) → boolean }`; `workspace` maps a package
 * name to its directory.
 */
export function mutantInputs(entry, repo, workspace) {
  const specs = entry.killedBy.map((spec) => posix.join(entry.suite, spec));
  const files = new Set([entry.file, ...specs]);
  const prefixes = new Set();
  const unresolved = [];
  const queue = [...specs];
  while (queue.length > 0) {
    const path = queue.shift();
    const text = repo.read(path);
    if (text === null) {
      unresolved.push(path);
      continue;
    }
    for (const [, specifier] of text.matchAll(RELATIVE_IMPORT)) {
      const target = resolveRelative(path, specifier, repo.isFile);
      if (target === null) unresolved.push(`${path} → ${specifier}`);
      else if (!files.has(target)) {
        files.add(target);
        if (isTestSupport(target)) queue.push(target);
      }
    }
    for (const [, name] of text.matchAll(WORKSPACE_IMPORT)) {
      if (workspace.has(name)) prefixes.add(`${workspace.get(name)}/src/`);
      else unresolved.push(`${path} → ${name}`);
    }
    for (const [quoted, literal] of text.matchAll(FILE_LITERAL)) {
      const target = resolveFileLiteral(literal, path, entry.suite, repo.isFile, [...workspace.values()]);
      if (target !== null) files.add(target);
      // A quoted ('…' or "…") literal with a directory in it is a path some code reads, as in
      // `path.join(REPO_ROOT, 'migrations/…')`; one that resolves nowhere would let a change to that
      // file go unselected, so it selects this mutant on every diff instead. Backtick literals are
      // left out: in these files they are Markdown in comments ("moved from `widget/core/x.spec.ts`"),
      // often naming files that no longer exist. A bare name ('config.json') is most likely not a path.
      else if (quoted[0] !== '`' && literal.includes('/')) unresolved.push(`${path} → ${literal}`);
    }
  }
  return { files, prefixes, unresolved };
}

function reaches(inputs, changed) {
  return changed.some((path) => inputs.files.has(path) || [...inputs.prefixes].some((prefix) => path.startsWith(prefix)));
}

/**
 * Pure. The whole selection policy, so the spec can pin it without git or a filesystem.
 * `changedOrNull` is `null` when the diff could not be read; `inputsOf(mutant)` is `mutantInputs`.
 */
export function selectMutants({ all = false, baseSha, headSha, changedOrNull, mutants, inputsOf }) {
  const everything = (reason) => ({ mode: 'all', reason, selected: mutants });
  if (all) return everything('a full run was asked for');
  if (!baseSha || !headSha || ALL_ZEROES.test(baseSha) || ALL_ZEROES.test(headSha)) {
    return everything('there is no base and head to diff');
  }
  if (changedOrNull === null) return everything('the diff could not be read');
  const global = changedOrNull.filter(isGlobalInput);
  if (global.length > 0) return everything(`a global input changed: ${global.slice(0, 5).join(', ')}`);
  const selected = mutants.filter((m) => {
    const inputs = inputsOf(m);
    return inputs.unresolved.length > 0 || reaches(inputs, changedOrNull);
  });
  return { mode: 'affected', reason: `${changedOrNull.length} changed file(s)`, selected };
}

/** The paths changed between the merge base of `baseSha` and `headSha`, or `null` if git cannot say. */
function readChangedPaths(baseSha, headSha) {
  // `--no-renames`: a rename reported as its new path alone would hide the old one, which is the
  // path a manifest entry or an import may still name.
  const res = spawnSync('git', ['diff', '--name-only', '--no-renames', `${baseSha}...${headSha}`], {
    cwd: REPO_ROOT,
    encoding: 'utf-8',
    maxBuffer: 64 * 1024 * 1024,
  });
  if (res.error || res.status !== 0) return null;
  return res.stdout.split('\n').map((line) => line.trim()).filter(Boolean);
}

function repoReader(root) {
  return {
    read: (path) => {
      try {
        return readFileSync(join(root, path), 'utf-8');
      } catch {
        return null;
      }
    },
    isFile: (path) => {
      try {
        return statSync(join(root, path)).isFile();
      } catch {
        return false;
      }
    },
  };
}

/** `@mj-biz-apps/forms-*` package name → its directory, read from packages/<dir>/package.json. */
function workspacePackages(root) {
  const map = new Map();
  for (const dir of readdirSync(join(root, 'packages'))) {
    try {
      map.set(JSON.parse(readFileSync(join(root, 'packages', dir, 'package.json'), 'utf-8')).name, `packages/${dir}`);
    } catch {
      // Not a package; nothing can import it by name.
    }
  }
  return map;
}

// ── SHARDS ───────────────────────────────────────────────────────────────────────────────────────

/** Selected mutants per CI shard; the shard count is capped, so the last few run a little longer. */
export const MUTANTS_PER_SHARD = 35;
export const MAX_SHARDS = 6;

export function shardCountFor(selectedCount) {
  return selectedCount === 0 ? 0 : Math.min(MAX_SHARDS, Math.ceil(selectedCount / MUTANTS_PER_SHARD));
}

/**
 * Shard `index` of `count` (1-based): a contiguous slice of the selection ordered by suite, then
 * manifest order. Every mutant lands in exactly one shard, and the same selection always slices the
 * same way.
 *
 * By suite rather than round-robin because each shard pays one baseline per suite it touches, over
 * the union of that suite's spec files. Round-robin hands every shard all five suites and nearly all
 * 93 spec files; contiguous slices give most shards one or two suites and only the specs their own
 * mutants use.
 */
export function shardSlice(mutants, { index, count }) {
  const order = mutants
    .map((m, position) => ({ m, position }))
    .sort((a, b) => (a.m.suite === b.m.suite ? a.position - b.position : a.m.suite < b.m.suite ? -1 : 1))
    .map(({ m }) => m);
  return order.slice(Math.floor(((index - 1) * order.length) / count), Math.floor((index * order.length) / count));
}

/** One baseline per suite the given mutants use, over exactly their spec files. */
export function baselinesFor(mutants) {
  return [...new Set(mutants.map((m) => m.suite))].map((suite) => ({ suite, files: killFilesFor(mutants, suite) }));
}

// ── COMMAND LINE ─────────────────────────────────────────────────────────────────────────────────

export class UsageError extends Error {}

const USAGE = `usage: node scripts/check-guard-mutants.mjs [--all | --base <sha> --head <sha> | --only <json>] [--shard <i>/<n>] [--plan]

  (no selection)       run every mutant — the local default
  --base/--head        run only the mutants the diff base...head can reach (a missing base runs all)
  --all                run every mutant, and say so
  --only <json>        run exactly these mutant names (a JSON array, as --plan prints them)
  --shard <i>/<n>      run the i-th of n slices of the selection (1-based)
  --plan               print the selection and its shard count as JSON; run nothing`;

export function parseShard(text) {
  const match = /^([1-9]\d*)\/([1-9]\d*)$/.exec(text ?? '');
  if (!match) throw new UsageError(`--shard wants <i>/<n> with 1 <= i <= n, got '${text}'`);
  const shard = { index: Number(match[1]), count: Number(match[2]) };
  if (shard.index > shard.count) throw new UsageError(`--shard ${text}: shard ${shard.index} of ${shard.count} does not exist`);
  return shard;
}

function parseOnly(text) {
  let names;
  try {
    names = JSON.parse(text);
  } catch {
    throw new UsageError('--only wants a JSON array of mutant names');
  }
  if (!Array.isArray(names) || !names.every((n) => typeof n === 'string')) {
    throw new UsageError('--only wants a JSON array of mutant names');
  }
  return names;
}

export function parseArgs(argv) {
  const opts = { plan: false, all: false, base: undefined, head: undefined, only: undefined, shard: undefined };
  for (let i = 0; i < argv.length; i++) {
    const flag = argv[i];
    const value = () => {
      if (i + 1 >= argv.length || argv[i + 1].startsWith('--')) throw new UsageError(`${flag} needs a value`);
      return argv[++i];
    };
    if (flag === '--plan') opts.plan = true;
    else if (flag === '--all') opts.all = true;
    else if (flag === '--base') opts.base = value();
    else if (flag === '--head') opts.head = value();
    else if (flag === '--only') opts.only = parseOnly(value());
    else if (flag === '--shard') opts.shard = parseShard(value());
    else throw new UsageError(`unknown argument '${flag}'`);
  }
  const diffing = opts.base !== undefined || opts.head !== undefined;
  if ([opts.all, diffing, opts.only !== undefined].filter(Boolean).length > 1) {
    throw new UsageError('choose one of --all, --base/--head, --only');
  }
  if (opts.plan && (opts.only !== undefined || opts.shard !== undefined)) {
    throw new UsageError('--plan computes a selection; it takes no --only or --shard');
  }
  return opts;
}

/** The manifest entries `names` picks, in manifest order. A name the manifest lacks is an error. */
export function pickByName(mutants, names) {
  const known = new Set(mutants.map((m) => m.name));
  const missing = names.filter((n) => !known.has(n));
  if (missing.length > 0) throw new UsageError(`--only names mutants this manifest does not have: ${missing.join(', ')}`);
  const wanted = new Set(names);
  return mutants.filter((m) => wanted.has(m.name));
}

function chooseMutants(opts) {
  if (opts.only !== undefined) {
    return { mode: 'named', reason: 'names given by --only', selected: pickByName(MUTANTS, opts.only) };
  }
  if (opts.base === undefined && opts.head === undefined) {
    return selectMutants({ all: true, mutants: MUTANTS });
  }
  const repo = repoReader(REPO_ROOT);
  const workspace = workspacePackages(REPO_ROOT);
  return selectMutants({
    baseSha: opts.base,
    headSha: opts.head,
    changedOrNull: opts.base && opts.head ? readChangedPaths(opts.base, opts.head) : null,
    mutants: MUTANTS,
    inputsOf: (m) => mutantInputs(m, repo, workspace),
  });
}

/** What `--plan` prints: enough for a workflow to build its matrix and hand each shard its names. */
export function planOf(selection, total) {
  const shardCount = shardCountFor(selection.selected.length);
  return {
    mode: selection.mode,
    reason: selection.reason,
    total,
    selected: selection.selected.map((m) => m.name),
    shardCount,
    shards: Array.from({ length: shardCount }, (_, i) => i + 1),
  };
}

// ── THE RUN ──────────────────────────────────────────────────────────────────────────────────────

function runBaselines(mutants) {
  for (const { suite, files } of baselinesFor(mutants)) {
    const baseline = runSuite(join(REPO_ROOT, suite), files);
    if (baseline.crashed || baseline.failed > 0) {
      console.error(`BASELINE FAILED for ${suite}: ${baseline.detail ?? `${baseline.failed} failing`} — nothing measured.`);
      process.exit(2);
    }
    console.log(`baseline ${suite}: ${baseline.passed} passing`);
  }
}

function runGate(mutants, label) {
  runBaselines(mutants);
  let bad = 0;
  let stale = 0;
  for (const entry of mutants) {
    const { verdict, detail } = runMutant(entry);
    const ok = verdict === 'KILLED';
    if (!ok) bad++;
    if (verdict === 'NOT APPLIED') stale++;
    console.log(`${ok ? '✓' : '✗'} ${entry.name.padEnd(44)} ${verdict.padEnd(12)} ${detail}`);
    if (!ok) console.log(`      lost: ${entry.behaviour}`);
  }
  if (bad > 0) {
    // The two failures want OPPOSITE fixes, and reporting only one sends the reader the wrong way.
    // SURVIVED means the guard has no behavioural test — write one. NOT APPLIED means a refactor
    // moved the code the anchor points at, so the mutant proved nothing; the guard itself may be
    // perfectly well tested. A refactor produces the second and never the first, which is exactly
    // when someone is least expecting this gate to be the thing that failed.
    if (stale > 0) {
      console.error(
        `\n❌ ${stale} mutant(s) NOT APPLIED — the anchor no longer matches the source. Re-point ` +
          "`find` at the guard's current text; an unapplied mutant proves nothing.",
      );
    }
    if (bad > stale) {
      console.error(
        `\n❌ ${bad - stale} guard(s) can be neutralised with their named spec green. ` +
          'Write the behavioural test each entry names.',
      );
    }
    process.exit(1);
  }
  console.log(`\n✅ Guard-mutation check passed — all ${mutants.length} load-bearing guards in ${label} are killed by the spec each names.`);
}

function main(argv) {
  let opts;
  try {
    opts = parseArgs(argv);
  } catch (error) {
    if (!(error instanceof UsageError)) throw error;
    console.error(`${error.message}\n\n${USAGE}`);
    process.exit(2);
  }
  let selection;
  try {
    selection = chooseMutants(opts);
  } catch (error) {
    if (!(error instanceof UsageError)) throw error;
    console.error(error.message);
    process.exit(2);
  }
  if (opts.plan) {
    process.stdout.write(`${JSON.stringify(planOf(selection, MUTANTS.length))}\n`);
    return;
  }
  const mine = opts.shard ? shardSlice(selection.selected, opts.shard) : selection.selected;
  const label = opts.shard
    ? `shard ${opts.shard.index}/${opts.shard.count} (${mine.length} of ${selection.selected.length} selected)`
    : `this run (${mine.length} of ${MUTANTS.length})`;
  console.log(`guard mutants: ${selection.mode} — ${selection.reason}; running ${label}`);
  if (mine.length === 0) {
    console.log('\n✅ No guard mutant is selected for this run — nothing to measure.');
    return;
  }
  runGate(mine, label);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main(process.argv.slice(2));
