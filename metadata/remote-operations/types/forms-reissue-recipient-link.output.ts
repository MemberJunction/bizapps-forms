/**
 * Output for `Forms.ReissueRecipientLink`: revokes the recipient's previous magic-link invite and
 * replaces `InviteToken` in the same unit of work.
 *
 * NO import statements — definitions are emitted verbatim into remote_operations.ts.
 */
export interface FormsReissueRecipientLinkOutput {
    /** The recipient whose personal link was reissued. */
    RecipientID: string;
    /** The new personal link (`${publicUrl}/f/<slug>/i/<InviteToken>`). */
    URL: string;
}
