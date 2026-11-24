/**
 * Output for `Forms.SendInvitations`.
 *
 * Every due recipient has their personal invite minted and recorded before any email is sent. With
 * no email provider configured (`FORMS_EMAIL_PROVIDER` unset), invitations still mint, mark
 * `Invited`, log locally and return the copyable personal links in `Links`.
 *
 * NO import statements — definitions are emitted verbatim into remote_operations.ts.
 */
export interface FormsRecipientPersonalLink {
    /** The `MJ_BizApps_Forms: Form Distribution Recipients` row ID. */
    RecipientID: string;
    /** The recipient's personal link (`${publicUrl}/f/<slug>/i/<InviteToken>`). */
    URL: string;
}

export interface FormsRecipientSendFailure {
    /** The `MJ_BizApps_Forms: Form Distribution Recipients` row ID whose email failed. */
    RecipientID: string;
    /** The recipient's email address. */
    Email: string;
    /** Why email delivery failed (also recorded in `FormDistributionRecipient.LastSendError`). */
    Error: string;
}

export interface FormsSendInvitationsOutput {
    /** How many invitation emails were delivered by a configured email provider. */
    Sent: number;
    /** How many personal links were minted locally without email delivery (no email provider configured). */
    LinkOnly: number;
    /** Recipients whose email delivery failed; their personal link is still minted and recorded, and `LastSendError` holds the failure for retry. */
    Failed: FormsRecipientSendFailure[];
    /** The personal link for every recipient processed in this run. */
    Links: FormsRecipientPersonalLink[];
}
