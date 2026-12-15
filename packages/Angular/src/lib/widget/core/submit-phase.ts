/**
 * Pure phase-transition helpers for the respondent widget's submit lifecycle.
 *
 * Framework-free (no Angular, no signals) so the state machine that decides "did this submit
 * reach the confirmation screen?" is unit-testable in isolation — the component just wires
 * these to its `phase` signal. This is the guard layer that closes the "success but no
 * thank-you screen" and "double-submit" bugs.
 */
import type { FormsSaveResponseOutput } from '@mj-biz-apps/forms-entities';
import type { ResumeStatus } from '@mj-biz-apps/forms-entities/contracts';

import type { WidgetRenderDefinition } from './widget-form';

/**
 * Lifecycle phase of the widget. Mirrors the component's `WidgetPhase`.
 *
 * `welcome` sits between `loading` and `ready` and is where the separation of screens from
 * intake actually lives: a welcome screen is not a page, not a question and not a step in the
 * form — it is a phase the shell is in before the form exists to the respondent at all. The
 * intake components are not even constructed while it is showing.
 *
 * `expired` is terminal, like `done`, and unlike `error`: the anonymous session JWT has lapsed,
 * MJ issues no refresh tokens, and every request this widget could still make is a certain 401.
 * The form stays mounted underneath the notice (it is not an `@case` of its own), but every
 * guard that reads `ready` — autosave, knockouts, checkpoints, submit — now refuses, which is
 * the whole reason this is a phase and not a flag beside one.
 */
export type WidgetPhase = 'loading' | 'welcome' | 'ready' | 'submitting' | 'done' | 'error' | 'expired';

/**
 * The phase a freshly-loaded definition starts in.
 *
 * A form with a welcome screen opens on it; every other form goes straight to the questions,
 * which is what every form published before screens existed does.
 */
export function initialPhaseFor(definition: Pick<WidgetRenderDefinition, 'welcomeScreen'>): WidgetPhase {  // case-violation-ok-legacy-back-compat: Legacy public API (>14d) — preserved for backwards compatibility
  return definition.welcomeScreen ? 'welcome' : 'ready';
}

/**
 * Whether a submit attempt should be IGNORED. A submit is ignored while one is already in
 * flight ('submitting'), once the widget has confirmed ('done') — the double-submit guard — and
 * once the session has expired ('expired'), where it would not be a retry but a guaranteed
 * refusal. From any other phase the submit proceeds.
 */
export function shouldIgnoreSubmit(phase: WidgetPhase): boolean {  // case-violation-ok-legacy-back-compat: Legacy public API (>14d) — preserved for backwards compatibility
  return phase === 'submitting' || phase === 'done' || phase === 'expired';
}

/** The phase a submit result maps to, plus whether the widget should redirect or reload on conflict. */
export interface SubmitOutcome {  // case-violation-ok-legacy-back-compat: Legacy exported type contract (>14d) — renaming breaks consumers
  phase: WidgetPhase;
  /** True only when a redirect URL is present on a successful result. */
  redirect: boolean;
  /** True when an edit after submit lost to a newer revision on another device and the widget must reload. */
  reload?: boolean;
}

/**
 * Decide the phase (and redirect intent) for a submit RESULT. On success the widget ALWAYS
 * reaches 'done' — for both render modes and whether or not a redirect URL is set (a redirect
 * still shows 'done' first, so a blocked/slow navigation never leaves a blank screen). On
 * failure it returns to 'ready' so the respondent can fix + retry — or signals `reload: true`
 * when an edit after submit hit a conflict with a newer revision from another device.
 */
export function outcomeForResult(result: Pick<FormsSaveResponseOutput, 'Success' | 'RedirectURL' | 'Conflict'>): SubmitOutcome {  // case-violation-ok-legacy-back-compat: Legacy public API (>14d) — preserved for backwards compatibility
  if (!result.Success) {
    return result.Conflict ? { phase: 'ready', redirect: false, reload: true } : { phase: 'ready', redirect: false };
  }
  return { phase: 'done', redirect: Boolean(result.RedirectURL) };
}

/**
 * Whether the confirmation screen (`done`) offers "Edit your response" (identified-respondents plan Task A4):
 * the response is `Complete` (never `Disqualified`), the server says the caller may reopen it
 * (`Editable === true`: they own it and the distribution is open), and there is a stored response
 * id to reopen (Preview has none).
 */
export function canEditSubmittedResponse(  // case-violation-ok-legacy-back-compat: Legacy public API (>14d) — preserved for backwards compatibility
  phase: WidgetPhase,
  result: Pick<FormsSaveResponseOutput, 'Status' | 'Editable' | 'ResponseID'> | null,
): boolean {
  return phase === 'done' && result?.Status === 'Complete' && result.Editable === true && Boolean(result.ResponseID);
}

/**
 * The phase a RESUMED draft opens in, from the status the server reported for it.
 *
 * A sealed row goes straight to `done` — the confirmation phase — and that is the whole of "decide
 * sealed at MOUNT". It matters because the widget cannot learn it later: `savePartial` ignores the
 * result's status, and the pipeline answers a partial against a sealed row with `success: true`, so
 * a respondent who was allowed to start typing would type into a row that will never accept another
 * answer. Reaching `done` also makes `shouldIgnoreSubmit` true, so no submit can be issued from
 * that screen at all.
 *
 * `Partial` is the only resumable status, and it opens where a fresh load would — never on the
 * welcome screen, because somebody who is coming BACK has already been welcomed.
 */
export function resumedPhaseFor(status: ResumeStatus): WidgetPhase {  // case-violation-ok-legacy-back-compat: Legacy public API (>14d) — preserved for backwards compatibility
  return status === 'Partial' ? 'ready' : 'done';
}
