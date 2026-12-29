/**
 * The three device-resume route bodies (#138) — remember, resume, forget.
 *
 * Every dependency is injected, so all of this is testable without an HTTP server, a database or a
 * live magic-link service. That is not only convenience: the two defects the design review found
 * are both ORDERING defects, and an ordering defect is exactly what an integration test discovers
 * last and a pure test discovers first.
 *
 * THE TWO RULES THAT HOLD EVERY PATH HERE:
 *   1. The respondent always gets a form. Nothing in this file returns an error page; a refusal
 *      returns a reason the page turns into one line above an ordinary blank form.
 *   2. A resume failure never harms the draft row. Nothing here writes to a response, ever.
 */
import { LogError, LogStatus } from '@memberjunction/core';
import { checkEmbedOrigin, foldId, responseIsOurs, scopeNamesResponse } from '@mj-biz-apps/forms-core-entities-server';


/** Why a resume could not happen. The page maps these to copy; the respondent sees no code. */
export type ResumeRefusal =
  | 'no-pointer'
  | 'disabled'
  | 'door-closed'
  | 'open-elsewhere'
  | 'dead-pointer'
  | 'rate-limited'
  | 'redeem-failed';

/** What a route body decided. The middleware turns this into a response; it decides nothing itself. */
export interface ResumeRouteOutcome {
  status: number;
  /**
   * JSON body, when there is one.
   *
   * On a REFUSAL this is small — `{"reason":"no-pointer"}` is 23 bytes on the wire. On SUCCESS it
   * carries the minted session token and nothing else, which is the whole point of the route: the
   * three `status: 200` exits below all return `{ token: redeemed.token }`, pinned by
   * `__tests__/device-resume.service.spec.ts` ("expect(out.body).toEqual({ token: 'JWT-2' })").
   * That token is core's magic-link session JWT, signed RS256, so a real success body measures
   * about 1.25 KB — NOT "a few hundred bytes". This note previously said the body never contains a
   * token, and that sentence is what the #181 size rationale was reasoned from; see
   * {@link RespondentHostMiddleware.ConfigureExpressApp}.
   */
  body?: Record<string, unknown>;
  /** One or more `Set-Cookie` header values to apply, when the pointer changed. */
  setCookie?: string | string[];
  /** Machine-readable reason, echoed to the page so it can pick its one line. */
  reason?: ResumeRefusal;
}

/** The distribution facts these routes judge, read once by the caller. */
export interface ResumeDistribution {
  id: string;
  /** The link's own switch, ANDed with the host-wide one by the caller. */
  allowDeviceResume: boolean;
  /** Why the door is shut, when it is — the same predicates the page route uses. */
  doorRefusal?: string;
  /** The link's closing date, so a minted invite never outlives it. */
  closeAt?: Date | null;
  /** Raw `AllowedOrigins` column when authored; gates cross-site resume when `embeddable` is true (#209). */
  allowedOrigins?: string | null;
  /** True when the distribution has authored `AllowedOrigins` and opts into CHIPS partitioned cookies (#209). */
  embeddable?: boolean;
}

/**
 * The three outcomes of reading a distribution for the resume routes (#189).
 *
 * `absent` and `unavailable` used to collapse to `undefined`, so a transient `RunView` failure
 * (a connection blip, a deadlock victim) looked identical to "the link no longer exists" and
 * `runResume` cleared the browser's only pointer to a live draft. A string discriminant keeps
 * the three apart even when compiled without `strictNullChecks`.
 */
export type ResumeDistributionLookup =
  | { lookup: 'found'; distribution: ResumeDistribution }
  | { lookup: 'absent' }
  | { lookup: 'unavailable' };

/** The stored draft `/remember` is being asked to mint a pointer for. */
export interface ResumeResponseRow {
  id: string;
  status: string;
  anonymousSessionId: string | null;
  /**
   * The link this row was submitted through. `undefined` means "cannot tell", which is a REFUSAL
   * rather than a pass — see `resume-columns.ts` for why it is undefined today.
   */
  formDistributionId?: string;
  /**
   * Whether an UNOWNED row (blank `anonymousSessionId`) carries the widget's client-id capability:
   * its stored `SourceMetadata` records the row's own primary key, verified by the adapter through
   * `findResumableResponseById` — the same proof the submit pipeline demands before adopting a
   * bare id. `ownsDraft` consults it only for unowned rows; the adapter reports false for owned
   * ones without checking, because ownership is their proof.
   */
  clientIdProven: boolean;
}

/** Everything the three bodies need from the world. */
export interface DeviceResumeDeps {
  /**
   * The distribution behind the slug: `found` with the row's facts, `absent` when the read
   * succeeded with no matching slug, or `unavailable` when the read itself failed.
   */
  loadDistribution(slug: string): Promise<ResumeDistributionLookup>;
  /** The stored draft, for the `/remember` ownership checks. */
  loadResponse(responseId: string): Promise<ResumeResponseRow | undefined>;
  /**
   * Redeem a raw token through core, returning the session JWT it mints.
   *
   * `status` is the HTTP status core answered with, and it is NOT redundant beside `errorCode`:
   * core sends `errorCode: 'invalid'` for a malformed, unknown or revoked invite at 410 AND for a
   * rate limit at 429. The code alone cannot tell a dead pointer from a busy minute.
   * `undefined` means we never got an answer at all (transport or parse failure).
   */
  redeem(rawToken: string): Promise<{ ok: boolean; token?: string; errorCode?: string; status?: number }>;
  /** Mint a device invite for a response, returning its raw token and expiry. */
  mint(args: { responseId: string; closeAt?: Date | null }): Promise<{ ok: boolean; rawToken?: string; expiresAt?: Date }>;
  /** Retire invites for a response. `deviceOnly` is a security decision — see the service. */
  revoke(args: { responseId: string; deviceOnly: boolean }): Promise<void>;
  /** What response a raw token opens, without spending it. */
  inviteFor(rawToken: string): Promise<{ ok: boolean; resourceId?: string; inviteId?: string }>;
  /**
   * Retire ONE invite by id — the credential a fresh mint has just superseded.
   *
   * Separate from {@link revoke}, which retires every device invite of a response and is what
   * `/forget` wants. Re-minting must not use that: it would retire the invite minted moments
   * earlier, since both are Active against the same ResourceID.
   */
  revokeInvite(args: { inviteId: string; responseId: string }): Promise<void>;
  /** The response a session JWT is scoped to, read from the token this redeem just minted. */
  scopeOf(sessionToken: string): string | undefined;
  /** Resolves false when this caller has spent their budget for these routes. Async because the limiter's store may be shared (Redis). */
  allowRequest(key: string): Promise<boolean>;
  /** Cookie writers, closed over the slug and the host's Secure setting by the caller. */
  cookieFor(token: string, maxAgeSeconds: number, partitioned?: boolean): string;
  clearCookie(partitioned?: boolean): string;
  /** A caller key for the rate limit — the resolved peer, never anything the caller chose. */
  callerKey: string;
}

/** `POST /f/:slug/resume` — turn a pointer into a session. */
export interface ResumeArgs {
  slug: string;
  /** The pointer this browser holds. */
  cookieToken?: string;
  /** A token the emailed link's interstitial read out of the URL fragment. Wins when both exist. */
  bodyToken?: string;
  /** The HTTP `Origin` header from the request, checked when the distribution opts into cross-site embeds (#209). */
  requestOrigin?: string;
}

/**
 * Redeem a resume token and hand back the session it mints, rotating the device pointer.
 *
 * GUARD ORDER IS THE POINT, and it is the door's order rather than a new one: a closed or full link
 * is refused BEFORE anything is redeemed, so a respondent who comes back to a form that has since
 * closed still has their draft, and their single-use token is still unspent. Redeeming first would
 * burn it to learn something the row already knew.
 */
export async function runResume(deps: DeviceResumeDeps, args: ResumeArgs): Promise<ResumeRouteOutcome> {
  const rawToken = args.bodyToken || args.cookieToken;
  if (!rawToken) {
    return { status: 410, reason: 'no-pointer' };
  }
  if (!(await deps.allowRequest(`resume:${deps.callerKey}`))) {
    return { status: 429, reason: 'rate-limited' };
  }
  const found = await deps.loadDistribution(args.slug);
  // A failed distribution read proves NOTHING about the pointer — a connection blip or a deadlock
  // victim is not evidence that the link vanished or that device resume was turned off. Same rule
  // as `refusedRedeem` below: never destroy the browser's only pointer to a live draft on a
  // transient failure (#189).
  if (found.lookup === 'unavailable') {
    return { status: 410, reason: 'redeem-failed' };
  }
  if (found.lookup === 'absent' || !found.distribution.allowDeviceResume) {
    // The link no longer exists, or the owner switched device resume off after this browser was
    // given a pointer. Clear it — the pointer is not going to work again — but redeem NOTHING, so
    // no use is spent proving it.
    return {
      status: 410,
      reason: 'disabled',
      setCookie:
        found.lookup === 'found'
          ? deps.clearCookie(Boolean(found.distribution.embeddable))
          : clearCookieVariants(deps),
    };
  }
  const { distribution } = found;
  const partitioned = Boolean(distribution.embeddable);
  if (partitioned) {
    // Replacement CSRF control for `SameSite=None; Secure; Partitioned` (#209): verify the caller
    // origin against the distribution's authored `AllowedOrigins` BEFORE redeeming or rotating.
    const originCheck = checkEmbedOrigin(distribution.allowedOrigins, args.requestOrigin);
    if (!originCheck.allowed) {
      LogError(`[Forms] resume refused for ${args.slug}: ${originCheck.reason ?? 'origin not allowed'}`);
      return { status: 403, reason: 'door-closed' };
    }
  }
  if (distribution.doorRefusal) {
    // The door's own predicates, unchanged. No cookie change: the form may reopen, and the draft
    // and its pointer both outlive a temporary closure.
    return { status: 410, reason: 'door-closed' };
  }

  const redeemed = await deps.redeem(rawToken);
  if (!redeemed.ok || !redeemed.token) {
    return refusedRedeem(deps, redeemed.errorCode, redeemed.status, partitioned);
  }

  const responseId = deps.scopeOf(redeemed.token);
  if (!responseId) {
    // A session that redeemed but names no response is not a resume session. Nothing to rotate.
    LogError('[Forms] a resume redeem produced a session with no response scope; not rotating the pointer.');
    return { status: 200, body: { token: redeemed.token } };
  }

  // ROTATION. The token just spent is single-use and now Consumed, so the browser needs the next
  // one — and the emailed path lands here too, which is what earns a device its pointer the first
  // time a respondent opens the link on it.
  const minted = await deps.mint({ responseId, closeAt: distribution.closeAt });
  if (!minted.ok || !minted.rawToken || !minted.expiresAt) {
    // The resume itself SUCCEEDED. Hand back the session — the respondent gets their answers — and
    // clear the spent pointer rather than leaving a token that will 410 on the next load.
    LogStatus(`[Forms] resumed response ${responseId} but could not mint its next pointer; device resume ends here.`);
    return { status: 200, body: { token: redeemed.token }, setCookie: deps.clearCookie(partitioned) };
  }
  return {
    status: 200,
    body: { token: redeemed.token },
    setCookie: deps.cookieFor(minted.rawToken, secondsUntil(minted.expiresAt), partitioned),
  };
}

/**
 * What a refused redeem does about the pointer — and the ONE case where it must do nothing.
 *
 * `consumed` means another tab won the race a moment ago. THAT TAB HAS ALREADY ROTATED THIS JAR'S
 * COOKIE: there is one cookie jar per browser profile, so clearing here discards the winner's fresh
 * pointer. The loser then starts a SECOND draft, the next reopen resumes that one, and the real
 * draft is orphaned — reachable only by an emailed link the respondent may never have asked for.
 *
 * A double open is the COMMON case for this refusal, not the exotic one: two tabs, a restored
 * session, a mobile browser reviving a backgrounded page. So it gets its own reason and its own
 * copy, while genuine theft still shows up exactly as the design intends — as a failure the owner
 * sees at their next reopen.
 */
function refusedRedeem(
  deps: DeviceResumeDeps,
  errorCode: string | undefined,
  status: number | undefined,
  partitioned = false,
): ResumeRouteOutcome {
  if (errorCode === 'consumed') {
    return { status: 410, reason: 'open-elsewhere' };
  }
  if (status === 429) {
    // Core's redeem limiter (20/60s, keyed by IP — and EVERY `/f/:slug` load spends one, so a
    // NAT'd office shares the bucket). It answers 429 with `errorCode: 'invalid'`, the same code it
    // sends at 410 for a genuinely dead invite, so the STATUS is the only thing that separates
    // them. Clearing here would destroy the browser's one pointer to a live draft over a refusal
    // that expires in a minute.
    return { status: 429, reason: 'rate-limited' };
  }
  if (status !== 410) {
    // A 5xx, or no answer at all. DESTROYING THE POINTER REQUIRES PROOF THAT IT IS DEAD, and an
    // unreachable or broken server is not proof of anything about the token. The old default ran
    // the other way — anything that was not `consumed` was treated as permanent — which is how a
    // transient failure became an unrecoverable one.
    return { status: 410, reason: 'redeem-failed' };
  }
  return { status: 410, reason: 'dead-pointer', setCookie: deps.clearCookie(partitioned) };
}

/** `POST /f/:slug/remember` — mint the first pointer, after proving the draft is the caller's. */
export interface RememberArgs {
  slug: string;
  responseId: string;
  /** The caller's `x-session-id`. The ONLY ownership proof a first sitting has. */
  sessionId: string;
  /**
   * The resource the caller's VERIFIED session scope names — `MagicLinkScope.ResourceID`.
   *
   * Which KIND of resource depends on how the caller got here, and #193 is what reading it as one
   * kind cost: a first sitting arrives on a public link, so this is a DISTRIBUTION id; after a
   * `/resume` the page swaps in the response-scoped session, so it is a RESPONSE id. `ownsDraft`
   * has to admit both, which is why it hands this to `scopedResponseId` and compares it against
   * the row's link only when the first reading fails.
   */
  scopeId: string;
  /** The pointer this browser already holds, if any. */
  cookieToken?: string;
  /** The HTTP `Origin` header from the request, checked when the distribution opts into cross-site embeds (#209). */
  requestOrigin?: string;
}

/**
 * Give this browser a pointer to a draft it just created.
 *
 * FOUR THINGS ARE PROVEN BEFORE ANYTHING IS MINTED, and the first is the one the design review
 * caught missing: without the caller's session id there is no evidence at all that the draft is
 * theirs, and minting on a bare response id would hand a bearer token to anyone who could name one
 * — precisely the header-replay weakness this feature exists to close.
 */
export async function runRemember(deps: DeviceResumeDeps, args: RememberArgs): Promise<ResumeRouteOutcome> {
  if (!args.responseId || !args.sessionId.trim()) {
    return { status: 400, reason: 'no-pointer' };
  }
  if (!(await deps.allowRequest(`remember:${deps.callerKey}`))) {
    return { status: 429, reason: 'rate-limited' };
  }
  const found = await deps.loadDistribution(args.slug);
  if (found.lookup !== 'found' || !found.distribution.allowDeviceResume) {
    // Not an error to the respondent: their answers are saved, and this browser simply gets no
    // pointer — with no `setCookie`, so an existing pointer also survives a transient read
    // failure. 204 with no cookie is exactly "nothing happened".
    return { status: 204 };
  }
  const { distribution } = found;
  if (distribution.embeddable) {
    const originCheck = checkEmbedOrigin(distribution.allowedOrigins, args.requestOrigin);
    if (!originCheck.allowed) {
      LogError(`[Forms] remember refused for ${args.slug}: ${originCheck.reason ?? 'origin not allowed'}`);
      return { status: 403, reason: 'door-closed' };
    }
  }

  const response = await deps.loadResponse(args.responseId);
  if (!response || response.status !== 'Partial') {
    // Only a live draft is worth a pointer. A sealed row would hand out a credential to answers
    // that can no longer change.
    return { status: 409 };
  }
  if (!ownsDraft(response, args, distribution)) {
    LogError(`[Forms] refused to remember response ${args.responseId}: the caller does not own it.`);
    return { status: 403 };
  }

  const held = await heldPointer(deps, args);
  if (held.conflict) {
    // THE SECOND HALF OF THE TWO-TAB FIX. The loser tab's first autosave arrives holding the
    // winner's rotated pointer; overwriting it would point this jar at the loser's new draft and
    // abandon the real one. Refuse, and leave the cookie exactly as it is.
    LogStatus(`[Forms] not replacing a live pointer to response ${held.conflict} with one to ${args.responseId}.`);
    return { status: 409 };
  }

  const minted = await deps.mint({ responseId: args.responseId, closeAt: distribution.closeAt });
  if (!minted.ok || !minted.rawToken || !minted.expiresAt) {
    // The save already succeeded; this is the only thing that did not. Logged with the response id,
    // never with a token.
    LogError(`[Forms] could not mint a device pointer for response ${args.responseId}.`);
    return { status: 204 };
  }
  if (held.supersededInviteId) {
    // AFTER the mint, never before: the failure path above deliberately leaves the old pointer
    // alive so a failed re-mint costs the device nothing. Retiring first would strand it on a dead
    // cookie exactly when minting is already broken.
    await deps.revokeInvite({ inviteId: held.supersededInviteId, responseId: args.responseId });
  }
  return { status: 204, setCookie: deps.cookieFor(minted.rawToken, secondsUntil(minted.expiresAt), Boolean(distribution.embeddable)) };
}

/**
 * Whether the caller may be given a pointer to this row.
 *
 * TWO QUESTIONS, and the first one is not answered here. `responseIsOurs` is THE ownership rule, so
 * this route CALLS it rather than restating it — adding only the unowned-row proof below, which the
 * write path gets from its lookups and this read-by-bare-id path must demand itself (see the inline
 * comment). It used to restate it — minus the scope clause —
 * while its comment claimed the two were the same rule, and #193 is what that cost: after a
 * `/resume` the caller's JWT names the RESPONSE, and the row's owner column still names the first
 * sitting's session, so an ordinary resumed fill matched neither half and was refused as a stranger
 * once per sitting. A doc comment asserting equivalence is what hid the omission; the call enforces
 * it instead.
 *
 * THE SECOND QUESTION IS WHICH FORM THIS IS, and it has two halves that are easy to conflate.
 *
 * (a) Does the row belong to the link whose page this is? `runRemember` resolves its distribution
 *     from the URL SLUG and uses it for two decisions — `allowDeviceResume` and the invite's
 *     `closeAt` — but nothing upstream binds a caller's JWT scope to the slug they arrived at
 *     (`matchResumeRoute` reads the path; the scope comes off the verified token). So without this
 *     check a draft belonging to link A, reached at link B's URL, was minted under B's switch and
 *     B's expiry: A's `AllowDeviceResume=0` bypassed, and a credential outliving A's close.
 *     It binds the row to the DISTRIBUTION IN HAND, which is the thing those two decisions came
 *     from — comparing against the caller's scope, as this did before, reconciles nothing.
 *
 *     Only when the row's link is KNOWN. `FormDistributionID` is nullable and arrived with the #138
 *     migration, so every draft older than it has none — the overwhelming majority of existing rows.
 *     Demanding a match from those would refuse nearly every draft in flight and re-break #193 far
 *     more widely than the bug it fixed. An unknown link keeps exactly its old meaning: a refusal
 *     for a link-scoped caller, no obstacle to one the row itself names.
 *
 * (b) Is this caller admitted to that link? The design review's finding 2. A distribution-scoped
 *     JWT must match the link the row came through. A response-scoped caller needs no such match:
 *     their session was minted from an invite naming this very row, which is strictly stronger
 *     evidence than a link comparison, and demanding a link as well would refuse the very sitting
 *     it was issued for. That exemption is about WHICH SESSION may act — it never exempted them
 *     from (a), which is about which form they are standing in front of.
 */
function ownsDraft(
  response: ResumeResponseRow,
  args: RememberArgs,
  distribution: ResumeDistribution,
): boolean {
  const row = { ID: response.id, AnonymousSessionID: response.anonymousSessionId };
  const caller = { sessionId: args.sessionId, scopedResponseId: args.scopeId };
  if (!responseIsOurs(row, caller)) {
    return false;
  }
  // An UNOWNED row is "ours" to ANY caller under `responseIsOurs` — right at the WRITE, where the
  // lookups only ever hand it a row found via the SourceMetadata client-id proof or the caller's
  // verified scope, and wrong here, where `args.responseId` arrived in a request body. So before a
  // bearer credential is minted for an unowned row, demand that same proof — unless the caller's
  // verified scope names the row, which is strictly stronger evidence (and what keeps resumed
  // sittings on pre-client-id drafts working).
  if (foldId(response.anonymousSessionId) === '' && !response.clientIdProven && !scopeNamesResponse(row, caller)) {
    return false;
  }
  const rowLink = foldId(response.formDistributionId);
  if (rowLink !== '' && rowLink !== foldId(distribution.id)) {
    return false;
  }
  if (scopeNamesResponse(row, caller)) {
    return true;
  }
  return rowLink !== '' && rowLink === foldId(args.scopeId);
}

/** What the cookie this device already holds turns out to be. */
interface HeldPointer {
  /** A DIFFERENT live draft the cookie names. Replacing it would abandon that draft. */
  conflict?: string;
  /** The invite the cookie holds for THIS draft, which a successful re-mint supersedes. */
  supersededInviteId?: string;
}

/**
 * What this device's cookie already points at — the two facts `/remember` needs from it.
 *
 * It used to answer only the first, returning the other response's id and `undefined` for
 * everything else. `undefined` covered two situations that want opposite handling, and the one it
 * hid is the expensive one: a cookie naming THIS draft is "the ordinary re-mint", and the invite id
 * it just resolved is exactly the credential the imminent mint is about to supersede. Discarding it
 * left that invite Active, single-use and unspent — a live pointer the owner never redeems again,
 * so a copy of it opens the draft silently instead of failing visibly at the owner's next reopen,
 * which is the whole point of rotating (see `resume-deps.ts`).
 */
async function heldPointer(deps: DeviceResumeDeps, args: RememberArgs): Promise<HeldPointer> {
  if (!args.cookieToken) {
    return {};
  }
  const invite = await deps.inviteFor(args.cookieToken);
  if (!invite.ok || !invite.resourceId) {
    return {};
  }
  if (foldId(invite.resourceId) === foldId(args.responseId)) {
    return { supersededInviteId: invite.inviteId };
  }
  const other = await deps.loadResponse(invite.resourceId);
  // Only a still-live draft is worth protecting. A sealed or vanished one is not something the
  // respondent can come back to, so the new pointer is strictly better.
  return other && other.status === 'Partial' ? { conflict: invite.resourceId } : {};
}

/** `POST /f/:slug/forget` — drop the pointer, and only the pointers this device holds. */
export interface ForgetArgs {
  slug: string;
  cookieToken?: string;
}

/**
 * Forget this device's pointer.
 *
 * ALWAYS clears the cookie — this is the contract the route wiring relies on: whatever else fails,
 * a `/forget` clears the browser's pointer. The respondent asked to be forgotten, and a failure to
 * retire the invite server-side must not leave the browser still holding a live one.
 *
 * FAILURE-TOLERANT: `inviteFor` and `revoke` run inside a try/catch, not just a `{ ok: false }`
 * check. Since #265 the resume routes open an isolated provider per request, so either call can now
 * REJECT — an isolation failure or a DB error surfaces as a rejected promise, where before this
 * dependency only ever resolved. A rejection here is logged (with the slug, and with the response
 * id once `inviteFor` has named one) and otherwise treated exactly like `{ ok: false }`: the cookie
 * still clears, and the invite may still be Active server-side.
 *
 * Revokes DEVICE invites only. The person pressing "Not you? Start over" is, by definition, not the
 * owner — that is the entire situation the control exists for — so killing the owner's emailed link
 * from here would let a stranger on a shared device lock them out of their own draft.
 */
/**
 * Emit both unpartitioned (`SameSite=Lax`) and CHIPS partitioned (`SameSite=None; Secure; Partitioned`)
 * clear headers when they differ so `/forget` clears the browser's pointer regardless of whether it
 * was planted in a first-party page or a cross-site embed iframe (#209).
 */
function clearCookieVariants(deps: DeviceResumeDeps): string | string[] {
  const unpartitioned = deps.clearCookie(false);
  const partitioned = deps.clearCookie(true);
  return partitioned === unpartitioned ? unpartitioned : [unpartitioned, partitioned];
}

export async function runForget(deps: DeviceResumeDeps, args: ForgetArgs): Promise<ResumeRouteOutcome> {
  const cleared: ResumeRouteOutcome = { status: 204, setCookie: clearCookieVariants(deps) };
  if (!args.cookieToken) {
    return cleared;
  }
  let responseId: string | undefined;
  try {
    const invite = await deps.inviteFor(args.cookieToken);
    if (!invite.ok || !invite.resourceId) {
      return cleared;
    }
    responseId = invite.resourceId;
    await deps.revoke({ responseId: invite.resourceId, deviceOnly: true });
  } catch (e) {
    // Why: clearing the browser's pointer is the part the person pressing "start over" can see, and
    // it must happen whatever the database did. The invite itself may still be Active — say so.
    const message = e instanceof Error ? e.message : String(e);
    const forResponse = responseId ? ` for response ${responseId}` : '';
    LogError(
      `[Forms] /forget on form ${JSON.stringify(args.slug)} could not retire this device's resume invite${forResponse}; the pointer is cleared but the invite may still be live: ${message}`,
    );
  }
  return cleared;
}

/** Remaining life of an invite, in whole seconds, floored at zero. */
function secondsUntil(expiresAt: Date): number {
  return Math.max(0, Math.floor((expiresAt.getTime() - Date.now()) / 1000));
}
