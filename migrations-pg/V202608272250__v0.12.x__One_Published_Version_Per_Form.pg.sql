-- One Published version per form, enforced.

SET standard_conforming_strings = on;

-- 1. Backfill. Keep the highest VersionNumber and demote the rest.
WITH ranked AS (
    SELECT
        "ID",
        ROW_NUMBER() OVER (PARTITION BY "FormID" ORDER BY "VersionNumber" DESC) AS rn
    FROM ${flyway:defaultSchema}."FormVersion"
    WHERE "Status" = 'Published'
)
UPDATE ${flyway:defaultSchema}."FormVersion" v
SET "Status" = 'Retired'
FROM ranked r
WHERE r."ID" = v."ID"
  AND r.rn > 1;

-- 2. Keep it that way.
CREATE UNIQUE INDEX IF NOT EXISTS "UQ_FormVersion_OnePublishedPerForm"
    ON ${flyway:defaultSchema}."FormVersion" ("FormID")
    WHERE "Status" = 'Published';
