/**
 * What to say while a submit is in flight.
 *
 * The submit was doing the least a busy state can do: the button relabelled itself
 * "Submitting…". On a long form that button is often below whatever the respondent was last
 * looking at, so the click produced no visible change where their eyes were — and a click
 * that appears to do nothing gets clicked again.
 *
 * The escalation is the part that matters. The risk in a slow submit is not the waiting, it
 * is the moment the respondent decides the page has broken and closes it, losing a form they
 * have already filled in and will not fill in twice. Naming the situation and asking them to
 * stay costs nothing and is the only defence against that.
 *
 * What it deliberately never does: blame their connection (we do not know — the wait is
 * usually ours), or name a number of seconds (we do not know that either, and a promise the
 * page cannot keep is worse than no promise).
 */

/**
 * When "sending" becomes "still sending".
 *
 * Beyond a couple of seconds a wait stops reading as the system working and starts reading as
 * the system stuck, which is when people reach for the tab close. Early enough to catch that,
 * late enough that an ordinary fast submit never shows it at all.
 */
export const STILL_WORKING_AFTER_MS = 2500;

/**
 * The line under the spinner while a submit (or Next) waits for an upload still on the wire (#248).
 *
 * Its own sentence, not "Sending your response…": nothing has been sent yet, and on a slow link
 * the file wait can outlast the escalation above, which would then tell the respondent their
 * response is still sending when it has not left the page.
 */
export const SAVING_FILE_MESSAGE = 'Saving your file…';

/**
 * The banner after a final submit failed because the device is offline — said only when the browser
 * itself reports offline, because that is the case the widget can keep its promise for: it sends
 * the response again the moment the browser fires `online`.
 */
export const SUBMIT_WHEN_ONLINE_MESSAGE =
  "You appear to be offline. Your answers are still here, and they will be sent as soon as you're back online.";

/** The line to show under the spinner, given how long the submit has been running. */
export function submitWaitMessage(elapsedMs: number): string {  // case-violation-ok-legacy-back-compat: Legacy public API (>14d) — preserved for backwards compatibility
  return elapsedMs >= STILL_WORKING_AFTER_MS
    ? 'Still sending — please keep this page open.'
    : 'Sending your response…';
}
