/**
 * Output for `Forms.AddRecipients`.
 *
 * NO import statements — definitions are emitted verbatim into remote_operations.ts.
 */
export interface FormsAddRecipientsOutput {
    /** How many new recipient rows were added. */
    Added: number;
    /** How many entries were skipped because that email is already on the distribution. */
    Skipped: number;
}
