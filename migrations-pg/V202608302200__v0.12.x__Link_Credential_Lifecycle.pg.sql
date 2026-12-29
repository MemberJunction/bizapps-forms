-- The share-link credential columns now have a lifecycle, and their descriptions said they did not.

SET standard_conforming_strings = on;

-- ---- FormDistribution.PublicLinkToken ----
COMMENT ON COLUMN ${flyway:defaultSchema}."FormDistribution"."PublicLinkToken" IS 'Raw redeemable magic-link token for this distribution''s public URL. A public link is low-secrecy by design (the URL is shared), so the raw token is persisted here to build the redeem URL (/magic-link/redeem?token=<token>); the invite row stores only its SHA-256 hash. Written when the link is provisioned and cleared when its credential is revoked, so NULL means this link holds no working credential. Clearing it on an otherwise-live link is a REISSUE REQUEST: the server-side lifecycle hook revokes the linked invite and mints a replacement, leaving Slug (and therefore every shared URL) unchanged.';

UPDATE "${mjSchema}"."EntityField"
SET "Description" = 'Raw redeemable magic-link token for this distribution''s public URL. A public link is low-secrecy by design (the URL is shared), so the raw token is persisted here to build the redeem URL (/magic-link/redeem?token=<token>); the invite row stores only its SHA-256 hash. Written when the link is provisioned and cleared when its credential is revoked, so NULL means this link holds no working credential. Clearing it on an otherwise-live link is a REISSUE REQUEST: the server-side lifecycle hook revokes the linked invite and mints a replacement, leaving Slug (and therefore every shared URL) unchanged.'
WHERE "ID" = '7DE1A89C-4880-4E08-A49E-ADF410C8FC44';

-- ---- FormDistribution.MagicLinkInviteID ----
COMMENT ON COLUMN ${flyway:defaultSchema}."FormDistribution"."MagicLinkInviteID" IS 'ID of the anonymous, multi-use, scoped MJ magic-link invite backing this distribution. Set while the distribution is a live, linkable public channel and cleared once that invite has been revoked, so this column and PublicLinkToken are written and cleared together as one credential.';

UPDATE "${mjSchema}"."EntityField"
SET "Description" = 'ID of the anonymous, multi-use, scoped MJ magic-link invite backing this distribution. Set while the distribution is a live, linkable public channel and cleared once that invite has been revoked, so this column and PublicLinkToken are written and cleared together as one credential.'
WHERE "ID" = 'B77F00D4-F944-4023-9A5E-3EE46E242B6A';
