-- =============================================================================================
-- MJ Forms v0.12.x — put the Forms application in the launcher, on hosts that already exist
-- =============================================================================================

SET standard_conforming_strings = on;

DO $$
DECLARE
    v_forms_app_id UUID := 'BFB97C57-4552-4643-8933-A0B2D76544D8';
BEGIN
    IF NOT EXISTS (SELECT 1 FROM "${mjSchema}"."Application" WHERE "ID" = v_forms_app_id) THEN
        RAISE EXCEPTION 'Forms application row not found — V202608081700 has not run on this database.';
    END IF;

    -- 1. What reaches users created LATER
    UPDATE "${mjSchema}"."Application"
       SET "DefaultForNewUser" = TRUE
     WHERE "ID" = v_forms_app_id;

    -- 2. What reaches the users who exist TODAY
    INSERT INTO "${mjSchema}"."UserApplication" ("ID", "UserID", "ApplicationID", "Sequence", "IsActive")
    SELECT gen_random_uuid(), u."ID", v_forms_app_id,
           COALESCE((SELECT MAX(s."Sequence") FROM "${mjSchema}"."UserApplication" s WHERE s."UserID" = u."ID"), -1) + 1,
           TRUE
    FROM "${mjSchema}"."User" u
    WHERE u."IsActive" = TRUE
      AND EXISTS (SELECT 1 FROM "${mjSchema}"."UserApplication" e WHERE e."UserID" = u."ID")
      AND NOT EXISTS (SELECT 1 FROM "${mjSchema}"."UserApplication" f
                      WHERE f."UserID" = u."ID" AND f."ApplicationID" = v_forms_app_id);

    -- Postcondition for step 2
    IF EXISTS (
        SELECT 1 FROM "${mjSchema}"."User" u
        WHERE u."IsActive" = TRUE
          AND EXISTS (SELECT 1 FROM "${mjSchema}"."UserApplication" e WHERE e."UserID" = u."ID")
          AND NOT EXISTS (SELECT 1 FROM "${mjSchema}"."UserApplication" f
                          WHERE f."UserID" = u."ID" AND f."ApplicationID" = v_forms_app_id)
    ) THEN
        RAISE EXCEPTION 'At least one active user with an existing application list still has no Forms UserApplication row.';
    END IF;

    -- Postcondition for step 1
    IF NOT EXISTS (
        SELECT 1 FROM "${mjSchema}"."Application"
        WHERE "ID" = v_forms_app_id AND "DefaultForNewUser" = TRUE
    ) THEN
        RAISE EXCEPTION 'Forms application DefaultForNewUser was not applied.';
    END IF;
END $$;
