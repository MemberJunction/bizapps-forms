/**
 * Output for `Forms.ReopenResponse`.
 *
 * Reopening changes no answers: the response stays `Complete` and counted, and its sealed answers
 * stand until ONE final save naming `SubmissionRevision` (as `Forms.SaveResponse`'s
 * `EditingRevision`) replaces them. Abandoning the edit changes nothing.
 *
 * A refusal (not the owner, not submitted, the distribution closed) is `Success: false` with one
 * Message — the same sentence for every reason, so a caller holding a guessed id learns nothing.
 *
 * NO import statements — definitions are emitted verbatim into remote_operations.ts.
 */
export interface FormsReopenResponseOutput {
    /** Whether an edit is now open on the response. */
    Success: boolean;
    /** The revision being edited: send it back as `EditingRevision` on the final save. `null` when refused. */
    SubmissionRevision: number | null;
    /** Why the reopen was refused; `null` on success. */
    Message: string | null;
}
