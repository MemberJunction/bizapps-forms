/**
 * The message an embedded form posts to the page that frames it (#372).
 *
 * The builder's embed snippet is an `<iframe>` to the respondent host page (`/f/:slug`). The widget's
 * `mjf-submitted` DOM event fires inside that frame and can never reach the embedding page, so the
 * host page forwards it with `window.parent.postMessage`. This module is the shape of that message,
 * for a TypeScript host app to type its `message` listener with.
 *
 * WHO RECEIVES IT. Only a parent whose origin the distribution lists in `AllowedOrigins`, named as the
 * exact `targetOrigin` — see `embedPermissions` in `allowed-origins.ts`. A link with no list posts
 * nothing: the response id is harmless alone, but a consumer may turn it into respondent data, and an
 * unrestricted link can be framed by anyone who has it.
 *
 * WHAT IT CARRIES. Ids only, never answers. A consumer reads the response server-side by id.
 *
 * WHAT "SUBMITTED" MEANS. Sealed, not accepted. It fires once per sealed response — the same moment
 * the widget fires `mjf-submitted` — and that includes a respondent screened out by a knockout rule:
 * their response is sealed with status `Disqualified` and the message is posted all the same. A host
 * page that does something only a qualified respondent should get (opening a booking calendar, say)
 * must read the response by id and check its status first. A refused or failed submit posts nothing.
 *
 * A receiver must still check `event.origin` against its own expectations: `source` identifies the
 * sender's protocol, it does not authenticate the sender.
 */

/** The `source` field every Forms parent message carries; a page filters its `message` events on it. */
export const FORMS_PARENT_MESSAGE_SOURCE = 'mj-forms';

/** The `type` of the message posted when a response is sealed (see "WHAT SUBMITTED MEANS" above). */
export const FORMS_SUBMITTED_MESSAGE_TYPE = 'mjf-submitted';

/** Posted once per sealed response — the same moment the widget fires `mjf-submitted`. */
export interface FormsSubmittedParentMessage {  // case-violation-ok-legacy-back-compat: Published exported type contract — preserved for zero-breakage rollout
  source: typeof FORMS_PARENT_MESSAGE_SOURCE;
  type: typeof FORMS_SUBMITTED_MESSAGE_TYPE;
  /** The distribution slug the frame was opened with (`/f/:slug`). */
  slug: string;
  /** The sealed `FormResponse` id. */
  responseId: string;
}

/** Every message the host page posts to its parent. One kind today; a union as more are added. */
export type FormsParentMessage = FormsSubmittedParentMessage;

/**
 * Whether a `MessageEvent.data` is a Forms parent message.
 *
 * `data` is `unknown` because that is honestly what a `message` listener receives: every frame on the
 * page, and every browser extension, posts to the same listener.
 */
export function isFormsParentMessage(data: unknown): data is FormsParentMessage {  // case-violation-ok-legacy-back-compat: Published public API / selector binding — preserved for zero-breakage rollout
  if (typeof data !== 'object' || data === null || Array.isArray(data)) {
    return false;
  }
  const m = data as Partial<Record<keyof FormsSubmittedParentMessage, unknown>>;
  return (
    m.source === FORMS_PARENT_MESSAGE_SOURCE &&
    m.type === FORMS_SUBMITTED_MESSAGE_TYPE &&
    isNonEmptyString(m.slug) &&
    isNonEmptyString(m.responseId)
  );
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0;
}
