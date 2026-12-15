import type { mjBizAppsFormsFormEntityType } from '@mj-biz-apps/forms-entities';
import type { FormCategoryRecord, FormListRecord } from '../shared/form-catalog';

/**
 * Read-models for the Forms home/studio surface (the first-class Explorer
 * "Forms" tab — FORMS_BUILD_PLAN §3.2).
 *
 * The *shapes* are hand-written on purpose: the home grid is read-only and loaded
 * as plain rows (`../shared/form-catalog`), so a small projection keeps this
 * surface from depending on the full entity class. The *field types* still come
 * from CodeGen (see `FormStatus`) — decoupling the shape is a projection; retyping
 * a value-list union by hand is a copy that silently goes stale.
 */

/** Entity names (PHASE1_DECOMPOSITION entity-name table). */
export const HOME_ENTITY = {
  forms: 'MJ_BizApps_Forms: Forms',
  categories: 'MJ_BizApps_Forms: Form Categories',
} as const;

/** Action names (registered by WP-C; see packages/Actions custom/authoring + templates). */
export const HOME_ACTION = {
  generateFromBrief: 'Forms: Generate Form From Brief',
  createFromTemplate: 'Forms: Create Form From Template',
} as const;

/**
 * The lifecycle states a form can be in. Derived from the entity rather than
 * re-typed by hand: the union is CodeGen output from the column's CHECK
 * constraint, so a hand-copied copy silently stops tracking it the next time a
 * migration widens the list.
 */
export type FormStatus = mjBizAppsFormsFormEntityType['Status'];

/** A single row in the Forms home grid. */
export interface FormSummaryRow {  // case-violation-ok-legacy-back-compat: Legacy exported type contract (>14d) — renaming breaks consumers
  id: string;
  name: string;
  status: FormStatus;
  categoryName: string | null;
  updatedAt: Date | null;
  /** Complete responses; `null` when the count could not be loaded (shown as unknown, never 0). */
  responseCount: number | null;
}

/** Raw `Forms` columns the grid is built from — the catalog's row, named for this surface. */
export type FormSimpleRecord = FormListRecord;

/** Raw `Form Categories` columns for name resolution. */
export type FormCategorySimpleRecord = FormCategoryRecord;
