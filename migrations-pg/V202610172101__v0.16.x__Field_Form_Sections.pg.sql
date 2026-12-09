-- =============================================================================================
-- MJ Forms v0.16.x — put five fields in their category panels on hosts built from migrations (#303)
-- =============================================================================================

SET standard_conforming_strings = on;

DO $$
DECLARE
    v_found INT;
BEGIN
    CREATE TEMP TABLE _wanted_field_sections (
        "BaseTable" VARCHAR(255) NOT NULL,
        "FieldName" VARCHAR(255) NOT NULL,
        "Category"  VARCHAR(255) NOT NULL
    ) ON COMMIT DROP;

    INSERT INTO _wanted_field_sections ("BaseTable", "FieldName", "Category") VALUES
        ('FormDistribution',  'AllowDeviceResume',     'Access and Limits'),
        ('FormDistribution',  'AllowedOrigins',        'Access and Limits'),
        ('FormResponse',      'FormDistributionID',    'Form & Status'),
        ('FormResponse',      'FormDistribution',      'Form & Status'),
        ('FormAutomationRun', 'FormAutomationEventID', 'Automation Context');

    SELECT COUNT(*)
      INTO v_found
      FROM _wanted_field_sections w
      JOIN "${mjSchema}"."Entity" e
        ON e."BaseTable"         = w."BaseTable"
       AND LOWER(e."SchemaName") = LOWER('${flyway:defaultSchema}')
      JOIN "${mjSchema}"."EntityField" ef
        ON ef."EntityID" = e."ID"
       AND ef."Name"     = w."FieldName";

    IF v_found <> 5 THEN
        RAISE EXCEPTION '#303: expected 5 [EntityField] rows (FormDistribution.AllowDeviceResume/AllowedOrigins, FormResponse.FormDistributionID/FormDistribution, FormAutomationRun.FormAutomationEventID) in this schema and found %. Run the Forms migrations in order.', v_found;
    END IF;

    UPDATE "${mjSchema}"."EntityField" ef
       SET "GeneratedFormSection" = CASE WHEN ef."GeneratedFormSection" = 'Details' THEN 'Category' ELSE ef."GeneratedFormSection" END,
           "Category"             = COALESCE(ef."Category", w."Category")
      FROM "${mjSchema}"."Entity" e
      JOIN _wanted_field_sections w ON w."BaseTable" = e."BaseTable"
     WHERE e."ID"                 = ef."EntityID"
       AND LOWER(e."SchemaName")  = LOWER('${flyway:defaultSchema}')
       AND w."FieldName"          = ef."Name"
       AND (ef."GeneratedFormSection" = 'Details' OR ef."Category" IS NULL);
END $$;
