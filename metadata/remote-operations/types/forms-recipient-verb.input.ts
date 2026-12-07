/**
 * Input for `Forms.ReissueRecipientLink` and `Forms.RevokeRecipient`: each acts on one
 * `FormDistributionRecipient` row.
 *
 * NO import statements — definitions are emitted verbatim into remote_operations.ts.
 */
export interface FormsRecipientVerbInput {
    /** The `MJ_BizApps_Forms: Form Distribution Recipients` row to act on. */
    RecipientID: string;
}
