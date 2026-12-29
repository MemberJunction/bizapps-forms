-- Retire the credentials that were minted before a link could lose one.

SET standard_conforming_strings = on;

-- 1. The credential itself.
UPDATE "${mjSchema}"."MagicLinkInvite" i
SET "Status" = 'Revoked'
FROM ${flyway:defaultSchema}."FormDistribution" d
WHERE d."MagicLinkInviteID" = i."ID"
  AND i."Status" = 'Active'
  AND LOWER(i."ResourceID") = LOWER(CAST(d."ID" AS TEXT))
  AND (d."Status" <> 'Active' OR d."IsActive" = FALSE);

-- 2. The distribution's own copy of it.
UPDATE ${flyway:defaultSchema}."FormDistribution" d
SET "MagicLinkInviteID" = NULL,
    "PublicLinkToken" = NULL
FROM "${mjSchema}"."MagicLinkInvite" i
WHERE i."ID" = d."MagicLinkInviteID"
  AND i."Status" <> 'Active'
  AND LOWER(i."ResourceID") = LOWER(CAST(d."ID" AS TEXT))
  AND (d."Status" <> 'Active' OR d."IsActive" = FALSE);

-- 3. Re-bound expiry of still-live links whose CloseAt is earlier than invite ExpiresAt.
UPDATE "${mjSchema}"."MagicLinkInvite" i
SET "ExpiresAt" = d."CloseAt"
FROM ${flyway:defaultSchema}."FormDistribution" d
WHERE d."MagicLinkInviteID" = i."ID"
  AND i."Status" = 'Active'
  AND LOWER(i."ResourceID") = LOWER(CAST(d."ID" AS TEXT))
  AND d."CloseAt" IS NOT NULL
  AND i."ExpiresAt" > d."CloseAt";
