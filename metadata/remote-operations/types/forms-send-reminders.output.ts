/**
 * Output for `Forms.SendReminders`.
 *
 * NO import statements — definitions are emitted verbatim into remote_operations.ts.
 */
export interface FormsSendRemindersOutput {
    /** How many reminder emails were delivered by a configured email provider. */
    Sent: number;
    /** How many reminders were logged locally without email delivery (no email provider configured). */
    LinkOnly: number;
    /** How many reminders were not delivered (email provider failure or an error on the recipient row); each gave its reminder slot back. */
    Failed: number;
}
