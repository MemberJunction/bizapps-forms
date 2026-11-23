/**
 * Input for `Forms.SendInvitations`: mint personal links and send invitation emails for due
 * recipients of a distribution.
 *
 * NO import statements — definitions are emitted verbatim into remote_operations.ts.
 */
export interface FormsSendInvitationsInput {
    /** The `MJ_BizApps_Forms: Form Distributions` row whose recipients should be invited. */
    FormDistributionID: string;
    /** Optional subset of recipient IDs on this distribution to invite; omitted invites every due recipient. */
    RecipientIDs?: string[] | null;
}
