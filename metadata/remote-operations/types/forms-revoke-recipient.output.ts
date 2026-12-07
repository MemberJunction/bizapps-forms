/**
 * Output for `Forms.RevokeRecipient`: revokes the recipient's magic-link invite, clears their token
 * and marks the recipient `Revoked`.
 *
 * NO import statements — definitions are emitted verbatim into remote_operations.ts.
 */
export interface FormsRevokeRecipientOutput {
    /** The recipient whose personal link was revoked. */
    RecipientID: string;
    /** The recipient's status after revocation. */
    Status: 'Revoked';
}
