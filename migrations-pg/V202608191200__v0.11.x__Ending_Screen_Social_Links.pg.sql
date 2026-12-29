-- ============================================================================
-- MemberJunction PostgreSQL Migration — V202608191200__v0.11.x__Ending_Screen_Social_Links.sql
-- Split-and-regenerate with INLINE NATIVE CodeGen baking: hand-written DDL transpiled
-- (AST dialect), metadata DML inline, and CodeGen objects (views/sprocs/triggers/grants)
-- baked natively from `mj codegen`. Applies standalone via `mj migrate` — no deploy codegen.
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS "pgcrypto";
CREATE SCHEMA IF NOT EXISTS __mj_bizappsforms;
SET search_path TO __mj_bizappsforms, public;
SET standard_conforming_strings = on;

ALTER TABLE __mj_bizappsforms."FormScreen"
ADD COLUMN "SocialLinks" TEXT NULL /* ================================================================================================= */ /* Social links on an ending screen */ /* ================================================================================================= */ /* The last thing a respondent sees is the one place a form has their attention and nothing left to */ /* ask of them, which is exactly where "follow us" belongs. Authors were working around its absence */ /* by pasting raw URLs into the ending's Body, where they render as unclickable text. */ /* ONE JSON COLUMN, not a child table. A social link has no identity, is never queried across forms, */ /* is never reported on, and is only ever read as a whole list belonging to one screen — so a table */ /* would buy joins and a lifecycle we would then have to maintain, and buy nothing back. The shape */ /* is an array of { platform, url }, with `platform` drawn from a fixed catalogue in the contract */ /* (forms-entities) so the widget always knows which icon to draw and can never be handed an */ /* arbitrary one. */ /* Deliberately NOT a separate "enabled" flag: an empty or absent list IS disabled. A second column */ /* that can disagree with the first is a bug waiting to be authored. */ /* ================================================================================================= */;

COMMENT ON COLUMN __mj_bizappsforms."FormScreen"."SocialLinks" IS 'Ending screens only: JSON array of { platform, url } social links rendered as icons under the ending message. Absent or empty means no social links are shown; there is no separate enabled flag';
