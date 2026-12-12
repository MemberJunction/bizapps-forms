-- =============================================================================================
-- MJ Forms v0.11.x — converge the core metadata rows V202608191300 duplicated
-- =============================================================================================

SET standard_conforming_strings = on;

-- ── 1. EntityFieldValue — keep the 14 shipped picklist rows, drop same-(EntityFieldID, Value) twins
DO $$
BEGIN
    CREATE TEMP TABLE _keep_field_values ("ID" UUID PRIMARY KEY) ON COMMIT DROP;
    INSERT INTO _keep_field_values ("ID") VALUES
        ('a3807a5d-b745-4aa1-8c9c-97a37c3f0651'), ('fa2bf74b-24ac-4d96-9f10-27346bab97da'),
        ('dbc3c8c1-1dff-4f02-9763-c13cbc45b1e2'), ('8495c7f4-b9b7-4cc4-86dc-f3aacdbb5d47'),
        ('04098387-4e62-4e1f-ae86-cd23a64d2c10'), ('31b4c610-bd86-4eb8-bca1-7928d32bc7e4'),
        ('5586b396-3160-41ee-9957-f6cafc8246b7'), ('38150e25-0f5c-43b1-b583-8d3e678ce2b8'),
        ('d4a3d852-21ca-41e5-977d-6297b1f33b11'), ('9a56b49b-d201-4e20-9a88-2c0fb57e2bfc'),
        ('a2456d01-1dcf-4f55-a6e9-8561f334c910'), ('8a3347c9-b0de-4f78-b376-8416ac8fac42'),
        ('5f0484e2-b2b6-4e5c-9783-e97120b0ee2e'), ('f47fcce7-8640-466d-9117-e919a72f9135');

    DELETE FROM "${mjSchema}"."EntityFieldValue" efv
    WHERE efv."ID" NOT IN (SELECT k."ID" FROM _keep_field_values k)
      AND EXISTS (
            SELECT 1
            FROM "${mjSchema}"."EntityFieldValue" keep
            JOIN _keep_field_values k ON k."ID" = keep."ID"
            WHERE keep."EntityFieldID" = efv."EntityFieldID"
              AND keep."Value"         = efv."Value");
END $$;

-- ── 2. EntityRelationship — drop CodeGen's `Forms → Form Screens` row, keep the migration's
DELETE FROM "${mjSchema}"."EntityRelationship"
WHERE "ID" = 'f3063e0c-7b0a-4b29-8f0c-86450e15f6d3'
  AND EXISTS (SELECT 1 FROM "${mjSchema}"."EntityRelationship"
              WHERE "ID" = '6729890a-d62c-4806-8fd3-3ce466fd0395');

-- ── 3. EntitySetting — keep the 2 shipped rows, drop same-(EntityID, Name) twins
DO $$
BEGIN
    CREATE TEMP TABLE _keep_entity_settings ("ID" UUID PRIMARY KEY) ON COMMIT DROP;
    INSERT INTO _keep_entity_settings ("ID") VALUES
        ('b2299181-df86-4e81-adaf-6eb05fc8cd34'),
        ('697cc89e-0c85-4902-831a-b60f80c2fd88');

    DELETE FROM "${mjSchema}"."EntitySetting" es
    WHERE es."ID" NOT IN (SELECT k."ID" FROM _keep_entity_settings k)
      AND EXISTS (
            SELECT 1
            FROM "${mjSchema}"."EntitySetting" keep
            JOIN _keep_entity_settings k ON k."ID" = keep."ID"
            WHERE keep."EntityID" = es."EntityID"
              AND keep."Name"     = es."Name");
END $$;

-- ── Postconditions ────────────────────────────────────────────────────────────────────────────
DO $$
DECLARE
    v_dup_field_values  TEXT;
    v_dup_relationships TEXT;
    v_dup_settings      TEXT;
BEGIN
    SELECT STRING_AGG(d."Detail", '; ')
      INTO v_dup_field_values
      FROM (
        SELECT COALESCE(e."Name", '?') || '.' || COALESCE(ef."Name", '?') || ' = ''' || COALESCE(efv."Value", '?') || ''' (' ||
               CAST(COUNT(*) AS TEXT) || ' rows)' AS "Detail"
        FROM "${mjSchema}"."EntityFieldValue" efv
        JOIN "${mjSchema}"."EntityField" ef ON ef."ID" = efv."EntityFieldID"
        JOIN "${mjSchema}"."Entity"      e  ON e."ID"  = ef."EntityID"
        WHERE LOWER(e."SchemaName") = LOWER('${flyway:defaultSchema}')
        GROUP BY e."Name", ef."Name", efv."EntityFieldID", efv."Value"
        HAVING COUNT(*) > 1
      ) d;

    IF v_dup_field_values IS NOT NULL THEN
        RAISE EXCEPTION 'MJ Forms: duplicate EntityFieldValue rows survive on a Forms entity — %.', v_dup_field_values;
    END IF;

    SELECT STRING_AGG(d."Detail", '; ')
      INTO v_dup_relationships
      FROM (
        SELECT COALESCE(e."Name", '?') || ' → ' || COALESCE(re."Name", '?') || ' on ' || COALESCE(er."RelatedEntityJoinField", '?') || ' (' ||
               CAST(COUNT(*) AS TEXT) || ' rows)' AS "Detail"
        FROM "${mjSchema}"."EntityRelationship" er
        JOIN "${mjSchema}"."Entity" e  ON e."ID"  = er."EntityID"
        JOIN "${mjSchema}"."Entity" re ON re."ID" = er."RelatedEntityID"
        WHERE LOWER(e."SchemaName") = LOWER('${flyway:defaultSchema}')
        GROUP BY e."Name", re."Name", er."EntityID", er."RelatedEntityID", er."RelatedEntityJoinField"
        HAVING COUNT(*) > 1
      ) d;

    IF v_dup_relationships IS NOT NULL THEN
        RAISE EXCEPTION 'MJ Forms: duplicate EntityRelationship rows survive on a Forms entity — %.', v_dup_relationships;
    END IF;

    SELECT STRING_AGG(d."Detail", '; ')
      INTO v_dup_settings
      FROM (
        SELECT COALESCE(e."Name", '?') || '.' || COALESCE(es."Name", '?') || ' (' || CAST(COUNT(*) AS TEXT) || ' rows)' AS "Detail"
        FROM "${mjSchema}"."EntitySetting" es
        JOIN "${mjSchema}"."Entity" e ON e."ID" = es."EntityID"
        WHERE LOWER(e."SchemaName") = LOWER('${flyway:defaultSchema}')
        GROUP BY e."Name", es."EntityID", es."Name"
        HAVING COUNT(*) > 1
      ) d;

    IF v_dup_settings IS NOT NULL THEN
        RAISE EXCEPTION 'MJ Forms: duplicate EntitySetting rows survive on a Forms entity — %.', v_dup_settings;
    END IF;
END $$;
