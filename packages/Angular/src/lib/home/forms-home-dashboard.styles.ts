/**
 * Styles unique to the Forms home list. Everything generic — page scaffold, rows,
 * badges, buttons, fields, empty state — comes from `FORMS_UI_CSS` and MJ UI Primitives;
 * if a rule here looks like it would be useful on another surface, it belongs there instead.
 */
export const FORMS_HOME_CSS = /* css */ `
:host {
  display: block;
  height: 100%;
  overflow: auto;
  background: var(--mj-bg-page);
  font-family: var(--mj-font-family);
}

/* --- KPI overview strip --- */

.home-kpi-strip {
  width: 100%;
}

.home-kpi-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: var(--mjf-gap-md);
  width: 100%;
}

.home-kpi-tile {
  min-width: 0;
}

/* --- Forms list surface & cards --- */

.home-list-surface {
  width: 100%;
}

.home-toolbar {
  display: flex;
  align-items: center;
  gap: var(--mjf-gap);
  width: 100%;
}
.home-toolbar .mjf-search { flex: 1 1 320px; max-width: 420px; }
.home-count { font-size: var(--mjf-meta); color: var(--mj-text-muted); white-space: nowrap; }

.home-list-footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--mjf-gap-sm);
  width: 100%;
  font-size: var(--mjf-meta);
  color: var(--mj-text-muted);
}

.home-form-card {
  width: 100%;
  transition: border-color var(--mjf-ease), box-shadow var(--mjf-ease);
}

.home-form-card:hover {
  border-color: var(--mj-border-strong);
  box-shadow: var(--mj-shadow-sm);
}

.home-form-card:has(.mjf-row-primary:focus-visible) {
  outline: 2px solid var(--mjf-focus-ring);
  outline-offset: 2px;
}

/* mj-card owns the outer card border, radius, and surface background; mj-row owns
   the internal flex layout and leading/content/trailing slots without a second box. */
.home-form-card .mjf-row {
  border: none;
  background: transparent;
  box-shadow: none;
  padding: var(--mjf-gap-sm) var(--mjf-gap-md);
  min-height: 56px;
}

.home-form-card .mjf-row:hover {
  border-color: transparent;
  box-shadow: none;
}

.home-row-trailing {
  display: flex;
  align-items: center;
  gap: var(--mjf-gap);
  flex: none;
}

.home-alert-card,
.home-state-card,
.home-empty-card {
  width: 100%;
}

/* Archive reads as destructive on hover, restore does not.

   The tint is the status token, not a literal, so it stays legible in both themes — and
   it is a tint rather than a fill because archiving is reversible: the colour should say
   "this one removes something" without claiming the row is about to be destroyed. */
.home-archive:hover:not(:disabled) {
  background: var(--mj-status-error-bg);
  color: var(--mj-status-error-text);
}
.home-archive:focus-visible { outline-color: var(--mj-status-error); }

.home-restore:hover:not(:disabled) {
  background: var(--mj-status-success-bg);
  color: var(--mj-status-success-text);
}

/* The inline Archive confirm, in place of the icon button. The sentence wraps rather than
   widening the row; the confirm button carries the same error tint the icon shows on hover. */
.home-confirm { display: flex; flex-wrap: wrap; align-items: center; justify-content: flex-end; gap: var(--mjf-gap-sm); max-width: 30rem; }
.home-confirm-text { flex: 1 1 100%; font-size: var(--mjf-meta); color: var(--mj-text-secondary); text-align: right; }
.home-confirm-archive { color: var(--mj-status-error-text); }
.home-confirm-archive:hover:not(:disabled) { background: var(--mj-status-error-bg); }
.home-confirm-archive:focus-visible { outline-color: var(--mj-status-error); }

/* The row's trailing affordance. Muted until hover so a long list doesn't read as a
   column of arrows. */
/* ui-gate: allow-disabled-token — decorative chevron; the row's own name says where it goes */
.home-chevron { flex: none; color: var(--mj-text-disabled); font-size: var(--mjf-meta); transition: color var(--mjf-ease), transform var(--mjf-ease); }
.home-form-card:hover .home-chevron,
.mjf-row:hover .home-chevron { color: var(--mj-text-secondary); transform: translateX(2px); }

.home-form-card:hover .mjf-row-actions,
.home-form-card:focus-within .mjf-row-actions { opacity: 1; }

/* --- Authoring panels --- */

.home-panel { display: flex; flex-direction: column; gap: var(--mjf-gap); }
.home-panel-actions { display: flex; gap: var(--mjf-gap-sm); }
.home-panel-head { display: flex; align-items: center; justify-content: space-between; gap: var(--mjf-gap-sm); width: 100%; }

/* --- Small screens ---
   The row collapses from one line to two: identity on top, status and metrics
   underneath. A horizontally-scrolling list is the thing this replaces. */
@media (max-width: 720px) {
  .mjf-page-actions { width: 100%; }
  .mjf-page-actions .mjf-btn { flex: 1 1 auto; }

  .home-kpi-grid { grid-template-columns: 1fr; }

  .home-toolbar { flex-wrap: wrap; }
  .home-toolbar .mjf-search { flex: 1 1 100%; max-width: none; }

  .home-list-footer { flex-direction: column; align-items: flex-start; }

  .mjf-row { flex-wrap: wrap; row-gap: var(--mjf-gap-sm); }
  .mjf-row-main { flex-basis: calc(100% - 56px); }
  .home-row-trailing { width: 100%; justify-content: space-between; }
  .mjf-metrics { gap: var(--mjf-gap); }
  .mjf-metric { min-width: 0; text-align: left; }
  .home-chevron { display: none; }
}
`;
