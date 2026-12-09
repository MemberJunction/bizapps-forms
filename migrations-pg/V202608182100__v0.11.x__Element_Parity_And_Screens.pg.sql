-- ============================================================================
-- MemberJunction PostgreSQL Migration — V202608182100__v0.11.x__Element_Parity_And_Screens.sql
-- Split-and-regenerate with INLINE NATIVE CodeGen baking: hand-written DDL transpiled
-- (AST dialect), metadata DML inline, and CodeGen objects (views/sprocs/triggers/grants)
-- baked natively from `mj codegen`. Applies standalone via `mj migrate` — no deploy codegen.
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS "pgcrypto";
CREATE SCHEMA IF NOT EXISTS __mj_bizappsforms;
SET search_path TO __mj_bizappsforms, public;
SET standard_conforming_strings = on;

ALTER TABLE __mj_bizappsforms."FormQuestion"
DROP CONSTRAINT "CK_FormQuestion_QuestionType" /* ============================================================================================= */ /* MJ Forms v0.11.x — element parity + Welcome/Ending screens */ /* ============================================================================================= */ /* Plan: `plans/FORMS_ELEMENT_PARITY.md`. */ /* Three independent changes that ship together because they are one authoring story: */ /*   1. TEN new question types. `CK_FormQuestion_QuestionType` is the value list CodeGen turns */ /*      into the generated `QuestionType` union, so widening it here is what makes the union */ /*      widen there. The TypeScript table in */ /*      `packages/Entities/src/contracts/question-types.ts` is the other half of this pair, and */ /*      `question-types.spec.ts` fails if the two lists ever disagree — a type present in the */ /*      code but absent here fails at Save() with a constraint violation and no explanation of */ /*      which column is at fault, which is a genuinely awful thing to debug. */ /*   2. OPTIONS grow two per-mode columns. `PictureChoice` needs an image per option and */ /*      `Matrix` needs to know whether an option is a row or a column. Both are options in every */ /*      other respect — label, value, order, default — so they extend the existing table rather */ /*      than forking a near-identical one. */ /*   3. FormScreen — Welcome and Ending screens, as their OWN entity rather than as question */ /*      types. A screen is never answered, produces no FormResponseAnswer, appears in no */ /*      aggregation and cannot be referenced by a conditional rule. Modelling it as a question */ /*      would push a "…except this one" branch into every consumer that walks the question list. */ /*      Multiple Ending screens with per-screen redirect is the whole reason this is a table and */ /*      not a handful of columns on Form. */ /* Deploy order: apply this BEFORE the code that writes the new types. In the reverse order the */ /* builder offers types the constraint rejects. */ /* ============================================================================================= */ /* --------------------------------------------------------------------------------------------- */ /* 1. Question types */ /* --------------------------------------------------------------------------------------------- */ /* Drop-and-recreate rather than an additive constraint: SQL Server ANDs multiple CHECKs on the */ /* same column, so a second constraint listing the new values would reject every EXISTING type. */;

ALTER TABLE __mj_bizappsforms."FormQuestion"
  ADD CONSTRAINT "CK_FormQuestion_QuestionType" CHECK ("QuestionType" IN (
    'ShortText',
    'LongText',
    'Email',
    'Phone',
    'Website',
    'Number',
    'SingleChoice',
    'MultiChoice',
    'Dropdown',
    'PictureChoice',
    'Rating',
    'NPS',
    'OpinionScale',
    'Ranking',
    'Matrix',
    'YesNo',
    'Checkbox',
    'Legal',
    'Date',
    'Time',
    'Address',
    'ContactInfo',
    'FileUpload',
    'Signature',
    'Statement'
  ));

ALTER TABLE __mj_bizappsforms."FormQuestionOption"
ADD COLUMN "ImageURL" VARCHAR(1000) NULL, ADD COLUMN "MatrixAxis" VARCHAR(20) NULL /* --------------------------------------------------------------------------------------------- */ /* 2. Option columns for the image and matrix modes */ /* --------------------------------------------------------------------------------------------- */;

ALTER TABLE __mj_bizappsforms."FormQuestionOption"
  ADD CONSTRAINT "CK_FormQuestionOption_MatrixAxis" CHECK ("MatrixAxis" IS NULL OR "MatrixAxis" IN ('Row', 'Column'));

COMMENT ON COLUMN __mj_bizappsforms."FormQuestionOption"."ImageURL" IS 'PictureChoice only: image shown above the option label. Ignored by every other question type';

COMMENT ON COLUMN __mj_bizappsforms."FormQuestionOption"."MatrixAxis" IS 'Matrix only: whether this option is a Row or a Column of the grid. NULL for every other question type, and read as Row if left NULL on a Matrix';

ALTER TABLE __mj_bizappsforms."FormPage"
ADD COLUMN "IsPartialSubmitPoint" BOOLEAN NOT NULL DEFAULT FALSE /* --------------------------------------------------------------------------------------------- */ /* 3. Partial submit point */ /* --------------------------------------------------------------------------------------------- */ /* Not a new capability: the widget already banks partials on an autosave timer. This makes the */ /* TIMING authorable, so a form whose first page collects contact details can bank that page the */ /* moment it is left rather than whenever the debounce next fires. */;

COMMENT ON COLUMN __mj_bizappsforms."FormPage"."IsPartialSubmitPoint" IS 'When set, advancing past this page banks a Partial response immediately instead of waiting for the autosave debounce';

/* --------------------------------------------------------------------------------------------- */
/* 4. FormScreen — the screens that bracket intake */
/* --------------------------------------------------------------------------------------------- */
CREATE TABLE __mj_bizappsforms."FormScreen" (
  "ID" UUID NOT NULL DEFAULT GEN_RANDOM_UUID(),
  "FormID" UUID NOT NULL,
  "ScreenType" VARCHAR(20) NOT NULL,
  "Title" VARCHAR(500) NOT NULL,
  "Body" TEXT NULL,
  "ButtonLabel" VARCHAR(100) NULL,
  "MediaURL" VARCHAR(1000) NULL,
  "RedirectURL" VARCHAR(1000) NULL,
  "DisplayOrder" INT NOT NULL DEFAULT 0,
  "ConditionalRule" TEXT NULL,
  "IsDefault" BOOLEAN NOT NULL DEFAULT FALSE,
  CONSTRAINT "PK_FormScreen" PRIMARY KEY ("ID"),
  CONSTRAINT "FK_FormScreen_Form" FOREIGN KEY ("FormID") REFERENCES __mj_bizappsforms."Form" (
    "ID"
  ),
  CONSTRAINT "CK_FormScreen_ScreenType" CHECK ("ScreenType" IN ('Welcome', 'Ending'))
);

/* At most one Welcome screen per form. A filtered unique index rather than application logic: */
/* "which of the two welcome screens do we show" has no good answer, and a second one is far */
/* easier to create by accident (a double-click on Add) than to notice afterwards. Ending screens */
/* are deliberately unconstrained — several is the point. */
CREATE UNIQUE INDEX "UQ_FormScreen_OneWelcomePerForm" ON __mj_bizappsforms."FormScreen"("FormID")
WHERE
  "ScreenType" = 'Welcome';

COMMENT ON TABLE __mj_bizappsforms."FormScreen" IS 'Welcome and Ending screens for a form. Distinct from questions: a screen is never answered, produces no FormResponseAnswer row, appears in no aggregation and cannot be referenced by a conditional rule. It brackets the intake rather than sitting inside it';

COMMENT ON COLUMN __mj_bizappsforms."FormScreen"."ScreenType" IS 'Whether this screen is shown before intake begins (Welcome) or after a successful submit (Ending)';

COMMENT ON COLUMN __mj_bizappsforms."FormScreen"."Title" IS 'Headline shown on the screen';

COMMENT ON COLUMN __mj_bizappsforms."FormScreen"."Body" IS 'Body copy shown under the title. Plain text — the widget does not render HTML from this column';

COMMENT ON COLUMN __mj_bizappsforms."FormScreen"."ButtonLabel" IS 'Label for the screens single button. The widget supplies Start / Done when this is blank';

COMMENT ON COLUMN __mj_bizappsforms."FormScreen"."MediaURL" IS 'Optional image shown above the title';

COMMENT ON COLUMN __mj_bizappsforms."FormScreen"."RedirectURL" IS 'Ending only: send the respondent here instead of showing this screen. Takes precedence over the form-wide redirect in Form.Settings';

COMMENT ON COLUMN __mj_bizappsforms."FormScreen"."DisplayOrder" IS 'Order among the forms Ending screens. Resolution walks them in this order and takes the first whose ConditionalRule the answers satisfy';

COMMENT ON COLUMN __mj_bizappsforms."FormScreen"."ConditionalRule" IS 'Ending only: JSON ConditionalRule deciding whether this ending applies to a given response. Unlike a page rule, a blank rule here does NOT mean always — it means this screen is only reachable as the default';

COMMENT ON COLUMN __mj_bizappsforms."FormScreen"."IsDefault" IS 'Ending only: the fallback shown when no conditional ending matched';
