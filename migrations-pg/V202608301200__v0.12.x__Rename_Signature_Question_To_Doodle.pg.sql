-- =============================================================================================
-- MJ Forms v0.12.x — the `Signature` question type becomes `Doodle`
-- =============================================================================================

SET standard_conforming_strings = on;

-- 1. Take the old constraint off
ALTER TABLE ${flyway:defaultSchema}."FormQuestion" DROP CONSTRAINT IF EXISTS "CK_FormQuestion_QuestionType";
ALTER TABLE ${flyway:defaultSchema}."FormQuestion" DROP CONSTRAINT IF EXISTS ck_formquestion_questiontype;

-- 2. Move the authoring rows
UPDATE ${flyway:defaultSchema}."FormQuestion"
SET "QuestionType" = 'Doodle'
WHERE "QuestionType" = 'Signature';

-- 3. Put the constraint back, with Doodle in place of Signature
ALTER TABLE ${flyway:defaultSchema}."FormQuestion" ADD CONSTRAINT "CK_FormQuestion_QuestionType" CHECK ("QuestionType" IN (
    'ShortText', 'LongText', 'Email', 'Phone', 'Website', 'Number',
    'SingleChoice', 'MultiChoice', 'Dropdown', 'PictureChoice',
    'Rating', 'NPS', 'OpinionScale', 'Ranking', 'Matrix',
    'YesNo', 'Checkbox', 'Legal',
    'Date', 'Time',
    'Address', 'ContactInfo',
    'FileUpload', 'Doodle',
    'Statement'
));

-- 4. Rewrite the published snapshots
UPDATE ${flyway:defaultSchema}."FormVersion"
SET "DefinitionSnapshot" = REPLACE("DefinitionSnapshot", '"type":"Signature"', '"type":"Doodle"')
WHERE "DefinitionSnapshot" LIKE '%"type":"Signature"%';

-- 5. The designer dropdown
UPDATE "${mjSchema}"."EntityFieldValue"
SET "Value" = 'Doodle', "Code" = 'Doodle'
WHERE "ID" = 'd4a3d852-21ca-41e5-977d-6297b1f33b11';
