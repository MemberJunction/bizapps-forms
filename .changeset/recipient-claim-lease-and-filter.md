---
"@mj-biz-apps/forms-entities": minor
"@mj-biz-apps/forms-core-entities-server": minor
"@mj-biz-apps/forms-server": minor
"@mj-biz-apps/forms-ng": minor
---

Lease recipient invitation claims and push `recipientIds` filtering into `spClaimRecipientsForSend`:

- Adds `FormDistributionRecipient.InviteClaimedAt` and updates `spClaimRecipientsForSend` with `@LeaseSeconds` (default 600s / 10 min) so overlapping `Forms.SendInvitations` calls cannot double-claim, double-mint, or double-email a recipient before its invite is recorded or its retry completes.
- Revokes any previous `MagicLinkInviteID` before recording a replacement invite so no unrecorded live invite can remain.
- Accepts `@RecipientIDs` (JSON array of GUIDs) directly in `spClaimRecipientsForSend` so filtered invitation sends only claim the requested recipients and leave other pending recipients untouched.
