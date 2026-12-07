/**
 * Input for `Forms.ReopenResponse`: the owner of a submitted response asks to edit it while its
 * distribution is open ("Edit your response").
 *
 * Authorized only for a magic-link session scoped to the slug's link, like `Forms.SaveResponse`; the
 * server then demands explicit proof that the caller owns the response — a personal-link (recipient)
 * session whose recipient links it, or a non-empty `x-session-id` equal to the one that submitted it.
 *
 * NO import statements — definitions are emitted verbatim into remote_operations.ts.
 */
export interface FormsReopenResponseInput {
    /** The share link's slug; the response must have been submitted through this link. */
    Slug: string;
    /** The submitted (`Complete`) response to reopen. */
    ResponseID: string;
}
