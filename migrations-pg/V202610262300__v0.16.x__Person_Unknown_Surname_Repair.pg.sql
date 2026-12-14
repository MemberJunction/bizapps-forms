-- =============================================================================================
-- MJ Forms v0.16.x — repair People rows that carry the invented surname "(unknown)"
-- =============================================================================================

SET standard_conforming_strings = on;

DO $$
BEGIN
    IF to_regclass('__mj_bizappscommon."Person"') IS NOT NULL THEN
        UPDATE __mj_bizappscommon."Person"
           SET "LastName" = ''
         WHERE "LastName" = '(unknown)';

        IF EXISTS (SELECT 1 FROM __mj_bizappscommon."Person" WHERE "LastName" = '(unknown)') THEN
            RAISE EXCEPTION 'MJ Forms v0.16.x: People rows with LastName ''(unknown)'' remain after the repair.';
        END IF;
    END IF;
END $$;
