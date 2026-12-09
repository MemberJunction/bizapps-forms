-- =============================================================================================
-- MJ Forms v0.16.x — retire the Form Respondent role's read on Form Versions (#302, #303)
-- =============================================================================================

SET standard_conforming_strings = on;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM "${mjSchema}"."Entity"
         WHERE LOWER("SchemaName") = LOWER('${flyway:defaultSchema}')
           AND "BaseTable" = 'FormVersion'
    ) THEN
        RAISE EXCEPTION 'MJ Forms: FormVersion entity is missing from metadata; cannot retire respondent permissions.';
    END IF;

    DELETE FROM "${mjSchema}"."EntityPermission" p
    USING "${mjSchema}"."Entity" e,
          "${mjSchema}"."Role" r
    WHERE e."ID" = p."EntityID"
      AND r."ID" = p."RoleID"
      AND r."Name" = 'Form Respondent'
      AND LOWER(e."SchemaName") = LOWER('${flyway:defaultSchema}')
      AND e."BaseTable" = 'FormVersion';

    IF EXISTS (
        SELECT 1 FROM "${mjSchema}"."EntityPermission"
         WHERE "ReadRLSFilterID"   = '7F0E0003-A1B2-4C3D-8E4F-000000000003'
            OR "CreateRLSFilterID" = '7F0E0003-A1B2-4C3D-8E4F-000000000003'
            OR "UpdateRLSFilterID" = '7F0E0003-A1B2-4C3D-8E4F-000000000003'
            OR "DeleteRLSFilterID" = '7F0E0003-A1B2-4C3D-8E4F-000000000003'
    ) THEN
        RAISE NOTICE 'MJ Forms: kept the row-level-security filter ''MJ Forms: Respondent Own Form Versions'' (7F0E0003-A1B2-4C3D-8E4F-000000000003) because another permission row still references it.';
    ELSE
        DELETE FROM "${mjSchema}"."RowLevelSecurityFilter"
         WHERE "ID" = '7F0E0003-A1B2-4C3D-8E4F-000000000003';
    END IF;

    IF EXISTS (
        SELECT 1
        FROM "${mjSchema}"."EntityPermission" p
        JOIN "${mjSchema}"."Entity" e ON e."ID" = p."EntityID"
        JOIN "${mjSchema}"."Role"   r ON r."ID" = p."RoleID"
        WHERE r."Name" = 'Form Respondent'
          AND LOWER(e."SchemaName") = LOWER('${flyway:defaultSchema}')
          AND e."BaseTable" = 'FormVersion'
    ) THEN
        RAISE EXCEPTION 'MJ Forms: the Form Respondent role still holds a permission row on Form Versions.';
    END IF;
END $$;
