-- =============================================================================================
-- MJ Forms v0.11.x — give the Forms application its own colour and mark
-- =============================================================================================

SET standard_conforming_strings = on;

DO $$
DECLARE
    v_forms_app_id UUID := 'BFB97C57-4552-4643-8933-A0B2D76544D8';
BEGIN
    IF NOT EXISTS (SELECT 1 FROM "${mjSchema}"."Application" WHERE "ID" = v_forms_app_id) THEN
        RAISE EXCEPTION 'Forms application row not found — V202608081700 has not run on this database.';
    END IF;

    UPDATE "${mjSchema}"."Application"
       SET "Color" = '#2F9E44',
           "Icon"  = 'fa-solid fa-pen-to-square'
     WHERE "ID" = v_forms_app_id;

    IF NOT EXISTS (
        SELECT 1 FROM "${mjSchema}"."Application"
         WHERE "ID" = v_forms_app_id AND "Color" = '#2F9E44'
    ) THEN
        RAISE EXCEPTION 'Forms application Color was not applied.';
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM "${mjSchema}"."Application"
         WHERE "ID" = v_forms_app_id AND "Icon" = 'fa-solid fa-pen-to-square'
    ) THEN
        RAISE EXCEPTION 'Forms application Icon was not applied.';
    END IF;
END $$;
