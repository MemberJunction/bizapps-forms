-- =============================================================================================
-- MJ Forms v0.8.x — declare the `MJ_BizApps_Forms: ` entity-name prefix IN THE DATABASE
-- =============================================================================================

SET standard_conforming_strings = on;

DO $$
DECLARE
    v_schema_name VARCHAR(50) := '__mj_bizappsforms';
    v_prefix      VARCHAR(25) := 'MJ_BizApps_Forms: ';
BEGIN
    IF EXISTS (SELECT 1 FROM "${mjSchema}"."SchemaInfo" WHERE LOWER("SchemaName") = LOWER(v_schema_name)) THEN
        UPDATE "${mjSchema}"."SchemaInfo"
           SET "EntityNamePrefix" = v_prefix,
               "__mj_UpdatedAt"   = NOW()
         WHERE LOWER("SchemaName") = LOWER(v_schema_name)
           -- Never overwrite a prefix an operator has deliberately set to something else.
           AND ("EntityNamePrefix" IS NULL OR "EntityNamePrefix" = v_prefix);
    ELSE
        INSERT INTO "${mjSchema}"."SchemaInfo"
            ("ID", "SchemaName", "EntityIDMin", "EntityIDMax", "EntityNamePrefix", "Description")
        VALUES
            (gen_random_uuid(), v_schema_name, 1, 1000, v_prefix,
             'MJ Forms — forms, surveys and intake. Entities carry the MJ_BizApps_Forms: prefix.');
    END IF;

    -- Postcondition: the rule is in the database, or this migration did nothing useful.
    IF NOT EXISTS (
        SELECT 1 FROM "${mjSchema}"."SchemaInfo"
        WHERE LOWER("SchemaName") = LOWER(v_schema_name)
          AND "EntityNamePrefix" = v_prefix
    ) THEN
        RAISE EXCEPTION 'SchemaInfo.EntityNamePrefix for __mj_bizappsforms was not set. A host CodeGen run would name Forms entities without their prefix and every @RegisterClass registration would miss.';
    END IF;
END $$;
