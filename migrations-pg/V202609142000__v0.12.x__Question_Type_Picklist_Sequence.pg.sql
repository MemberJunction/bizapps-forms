-- =============================================================================================
-- MJ Forms v0.12.x — the QuestionType picklist order a host actually receives (#219)
-- =============================================================================================

SET standard_conforming_strings = on;

DO $$
DECLARE
    v_question_type_field_id UUID;
    v_rows     INT;
    v_distinct INT;
    v_lo       INT;
    v_hi       INT;
BEGIN
    SELECT ef."ID" INTO v_question_type_field_id
      FROM "${mjSchema}"."EntityField" ef
      JOIN "${mjSchema}"."Entity" e ON e."ID" = ef."EntityID"
     WHERE e."BaseTable"          = 'FormQuestion'
       AND LOWER(e."SchemaName")  = LOWER('${flyway:defaultSchema}')
       AND ef."Name"              = 'QuestionType'
     LIMIT 1;

    IF v_question_type_field_id IS NULL THEN
        RAISE EXCEPTION '#219: no [EntityField] row for FormQuestion.QuestionType in this schema. Run the Forms migrations in order.';
    END IF;

    UPDATE "${mjSchema}"."EntityFieldValue" SET "Sequence" =  1 WHERE "EntityFieldID" = v_question_type_field_id AND "Value" = 'Address';
    UPDATE "${mjSchema}"."EntityFieldValue" SET "Sequence" =  2 WHERE "EntityFieldID" = v_question_type_field_id AND "Value" = 'Checkbox';
    UPDATE "${mjSchema}"."EntityFieldValue" SET "Sequence" =  3 WHERE "EntityFieldID" = v_question_type_field_id AND "Value" = 'ContactInfo';
    UPDATE "${mjSchema}"."EntityFieldValue" SET "Sequence" =  4 WHERE "EntityFieldID" = v_question_type_field_id AND "Value" = 'Date';
    UPDATE "${mjSchema}"."EntityFieldValue" SET "Sequence" =  5 WHERE "EntityFieldID" = v_question_type_field_id AND "Value" = 'Doodle';
    UPDATE "${mjSchema}"."EntityFieldValue" SET "Sequence" =  6 WHERE "EntityFieldID" = v_question_type_field_id AND "Value" = 'Dropdown';
    UPDATE "${mjSchema}"."EntityFieldValue" SET "Sequence" =  7 WHERE "EntityFieldID" = v_question_type_field_id AND "Value" = 'Email';
    UPDATE "${mjSchema}"."EntityFieldValue" SET "Sequence" =  8 WHERE "EntityFieldID" = v_question_type_field_id AND "Value" = 'FileUpload';
    UPDATE "${mjSchema}"."EntityFieldValue" SET "Sequence" =  9 WHERE "EntityFieldID" = v_question_type_field_id AND "Value" = 'Legal';
    UPDATE "${mjSchema}"."EntityFieldValue" SET "Sequence" = 10 WHERE "EntityFieldID" = v_question_type_field_id AND "Value" = 'LongText';
    UPDATE "${mjSchema}"."EntityFieldValue" SET "Sequence" = 11 WHERE "EntityFieldID" = v_question_type_field_id AND "Value" = 'Matrix';
    UPDATE "${mjSchema}"."EntityFieldValue" SET "Sequence" = 12 WHERE "EntityFieldID" = v_question_type_field_id AND "Value" = 'MultiChoice';
    UPDATE "${mjSchema}"."EntityFieldValue" SET "Sequence" = 13 WHERE "EntityFieldID" = v_question_type_field_id AND "Value" = 'NPS';
    UPDATE "${mjSchema}"."EntityFieldValue" SET "Sequence" = 14 WHERE "EntityFieldID" = v_question_type_field_id AND "Value" = 'Number';
    UPDATE "${mjSchema}"."EntityFieldValue" SET "Sequence" = 15 WHERE "EntityFieldID" = v_question_type_field_id AND "Value" = 'OpinionScale';
    UPDATE "${mjSchema}"."EntityFieldValue" SET "Sequence" = 16 WHERE "EntityFieldID" = v_question_type_field_id AND "Value" = 'Phone';
    UPDATE "${mjSchema}"."EntityFieldValue" SET "Sequence" = 17 WHERE "EntityFieldID" = v_question_type_field_id AND "Value" = 'PictureChoice';
    UPDATE "${mjSchema}"."EntityFieldValue" SET "Sequence" = 18 WHERE "EntityFieldID" = v_question_type_field_id AND "Value" = 'Ranking';
    UPDATE "${mjSchema}"."EntityFieldValue" SET "Sequence" = 19 WHERE "EntityFieldID" = v_question_type_field_id AND "Value" = 'Rating';
    UPDATE "${mjSchema}"."EntityFieldValue" SET "Sequence" = 20 WHERE "EntityFieldID" = v_question_type_field_id AND "Value" = 'ShortText';
    UPDATE "${mjSchema}"."EntityFieldValue" SET "Sequence" = 21 WHERE "EntityFieldID" = v_question_type_field_id AND "Value" = 'SingleChoice';
    UPDATE "${mjSchema}"."EntityFieldValue" SET "Sequence" = 22 WHERE "EntityFieldID" = v_question_type_field_id AND "Value" = 'Statement';
    UPDATE "${mjSchema}"."EntityFieldValue" SET "Sequence" = 23 WHERE "EntityFieldID" = v_question_type_field_id AND "Value" = 'Time';
    UPDATE "${mjSchema}"."EntityFieldValue" SET "Sequence" = 24 WHERE "EntityFieldID" = v_question_type_field_id AND "Value" = 'Website';
    UPDATE "${mjSchema}"."EntityFieldValue" SET "Sequence" = 25 WHERE "EntityFieldID" = v_question_type_field_id AND "Value" = 'YesNo';

    SELECT COUNT(*), COUNT(DISTINCT "Sequence"), MIN("Sequence"), MAX("Sequence")
      INTO v_rows, v_distinct, v_lo, v_hi
      FROM "${mjSchema}"."EntityFieldValue"
     WHERE "EntityFieldID" = v_question_type_field_id;

    IF v_rows <> 25 OR v_distinct <> 25 OR v_lo <> 1 OR v_hi <> 25 THEN
        RAISE EXCEPTION '#219: after renumbering, FormQuestion.QuestionType should hold 25 picklist rows numbered 1-25, but holds % row(s) with % distinct sequence(s) spanning %..%.', v_rows, v_distinct, v_lo, v_hi;
    END IF;
END $$;
