/**
 * Input for `Forms.AddRecipients`: add one or more recipients to an Email distribution.
 *
 * Evaluated row by row; a duplicate email (already on the distribution, or repeated in the same call)
 * counts as skipped rather than failing the batch.
 *
 * NO import statements — definitions are emitted verbatim into remote_operations.ts.
 */
export interface FormsRecipientToAdd {
    /** The recipient's email address; unique within the distribution. */
    Email: string;
    /** Optional display name used to greet the recipient in invitation and reminder emails. */
    Name?: string | null;
    /** Optional `MJ_BizApps_Common: People` row ID; responses from this recipient are attributed to this person. */
    PersonID?: string | null;
    /** Optional caller-owned identifier (for example a member or CRM contact ID), opaque to Forms. */
    ExternalKey?: string | null;
}

export interface FormsAddRecipientsInput {
    /** The `MJ_BizApps_Forms: Form Distributions` row to add recipients to. */
    FormDistributionID: string;
    /** Recipients to add to the distribution. */
    Recipients: FormsRecipientToAdd[];
}
