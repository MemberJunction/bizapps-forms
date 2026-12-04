/**
 * Input for `Forms.SendReminders`: claim and remind due non-responders of an open Email distribution.
 *
 * NO import statements — definitions are emitted verbatim into remote_operations.ts.
 */
export interface FormsSendRemindersInput {
    /** The `MJ_BizApps_Forms: Form Distributions` row whose due recipients should be reminded. */
    FormDistributionID: string;
}
