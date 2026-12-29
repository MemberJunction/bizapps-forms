-- One default ending per form, enforced.

SET standard_conforming_strings = on;

-- 1. Too many. Keep the lowest DisplayOrder among eligible endings.
WITH ranked AS (
    SELECT
        "ID",
        ROW_NUMBER() OVER (PARTITION BY "FormID" ORDER BY "DisplayOrder", "ID") AS rn
    FROM ${flyway:defaultSchema}."FormScreen"
    WHERE "IsDefault" = TRUE
      AND "ScreenType" = 'Ending'
      AND "IsDisqualification" = FALSE
)
UPDATE ${flyway:defaultSchema}."FormScreen" s
SET "IsDefault" = FALSE
FROM ranked r
WHERE r."ID" = s."ID"
  AND r.rn > 1;

-- 2. Flagged but ineligible.
UPDATE ${flyway:defaultSchema}."FormScreen"
SET "IsDefault" = FALSE
WHERE "IsDefault" = TRUE
  AND ("ScreenType" <> 'Ending' OR "IsDisqualification" = TRUE);

-- 3. Too few. Promote the first eligible ending if a form has none.
UPDATE ${flyway:defaultSchema}."FormScreen" s
SET "IsDefault" = TRUE
WHERE s."ID" = (
    SELECT e."ID"
    FROM ${flyway:defaultSchema}."FormScreen" e
    WHERE e."FormID" = s."FormID"
      AND e."ScreenType" = 'Ending'
      AND e."IsDisqualification" = FALSE
    ORDER BY e."DisplayOrder", e."ID"
    LIMIT 1
)
AND NOT EXISTS (
    SELECT 1
    FROM ${flyway:defaultSchema}."FormScreen" d
    WHERE d."FormID" = s."FormID"
      AND d."IsDefault" = TRUE
);

-- 4. Keep it that way.
CREATE UNIQUE INDEX IF NOT EXISTS "UQ_FormScreen_OneDefaultEndingPerForm"
    ON ${flyway:defaultSchema}."FormScreen" ("FormID")
    WHERE "IsDefault" = TRUE;
