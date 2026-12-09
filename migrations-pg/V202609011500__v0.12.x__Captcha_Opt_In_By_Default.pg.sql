-- Captcha is opt-in: FormDistribution.CaptchaRequired now defaults to FALSE.

SET standard_conforming_strings = on;

-- 1. The column default.
ALTER TABLE ${flyway:defaultSchema}."FormDistribution"
    ALTER COLUMN "CaptchaRequired" SET DEFAULT FALSE;

-- 2. The create function. Patch COALESCE(p_captcharequired, TRUE) -> FALSE in place.
DO $$
DECLARE
    v_oid OID;
    v_def TEXT;
BEGIN
    SELECT p.oid INTO v_oid
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE LOWER(n.nspname) = LOWER('${flyway:defaultSchema}')
      AND p.proname = 'spCreateFormDistribution'
    LIMIT 1;

    IF v_oid IS NULL THEN
        RAISE EXCEPTION 'spCreateFormDistribution is missing; the CodeGen chain this migration patches has not been applied.';
    END IF;

    v_def := pg_get_functiondef(v_oid);
    IF v_def ~* 'COALESCE\(p_captcharequired,\s*TRUE\)' THEN
        v_def := REGEXP_REPLACE(v_def, 'COALESCE\(p_captcharequired,\s*TRUE\)', 'COALESCE(p_captcharequired, FALSE)', 'gi');
        EXECUTE v_def;
    END IF;
END $$;

-- 3. The entity metadata.
UPDATE "${mjSchema}"."EntityField" ef
   SET "DefaultValue" = '((0))'
  FROM "${mjSchema}"."Entity" e
 WHERE e."ID" = ef."EntityID"
   AND e."Name" = 'MJ_BizApps_Forms: Form Distributions'
   AND ef."Name" = 'CaptchaRequired'
   AND COALESCE(ef."DefaultValue", '') <> '((0))';
