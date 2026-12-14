import { FORMS_UI_CSS, FORMS_VIZ_CSS } from '../shared';

/**
 * The builder shell: header, tab strip, and the three-pane Build workspace.
 *
 * Controls (buttons, fields, badges, the switch) come from `FORMS_UI_CSS`. This file
 * used to carry its own copy of all of them — that is why the builder and the home
 * list drifted into two visual languages, and why they are now one.
 */
const LAYOUT_CSS = /* css */ `
:host { display: block; height: 100%; color: var(--mj-text-primary); font-family: var(--mj-font-family, inherit); }
.fb { display: flex; flex-direction: column; height: 100%; min-height: 480px; background: var(--mj-bg-page); }

/* ------------------------------------------------------------------- topbar */

.fb-failure {
  flex: none;
  display: flex;
  align-items: center;
  gap: var(--mjf-gap-sm);
  padding: 8px var(--mjf-gutter);
  font-size: var(--mjf-meta);
  color: var(--mj-status-error-text);
  background: var(--mj-status-error-bg);
  border-bottom: 1px solid var(--mj-status-error-border);
}
.fb-failure-text { flex: 1 1 auto; min-width: 0; }
.fb-failure-close {
  flex: none;
  padding: 4px 8px;
  cursor: pointer;
  color: inherit;
  background: none;
  border: none;
  border-radius: var(--mjf-radius-sm);
}
.fb-failure-close:hover { background: var(--mj-bg-surface-hover); }
.fb-failure-close:focus-visible { outline: 2px solid var(--mjf-focus-ring); outline-offset: 1px; }

/* The reorder notice: a write that SUCCEEDED and cost something. Warning-toned, one step down
   from the error band it sits under, because nothing is broken about the form's data — a rule
   on it stopped being readable. Undo LEFT, dismiss right: the confirm-left convention, and the
   one action here that is not "make this go away". */
.fb-reorder-notice {
  flex: none;
  display: flex;
  align-items: center;
  gap: var(--mjf-gap-sm);
  padding: 8px var(--mjf-gutter);
  font-size: var(--mjf-meta);
  color: var(--mj-status-warning-text);
  background: var(--mj-status-warning-bg);
  border-bottom: 1px solid var(--mj-status-warning-border);
}
.fb-reorder-text { flex: 1 1 auto; min-width: 0; }
.fb-reorder-undo {
  flex: none;
  height: 28px;
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 0 8px;
  font: inherit;
  font-size: var(--mjf-meta);
  font-weight: 600;
  cursor: pointer;
  color: inherit;
  background: var(--mj-bg-surface);
  border: 1px solid var(--mj-status-warning-border);
  border-radius: var(--mjf-radius-sm);
}
.fb-reorder-undo:hover:not(:disabled) { background: var(--mj-bg-surface-hover); }
.fb-reorder-undo:disabled { opacity: 0.6; cursor: default; }
.fb-reorder-close {
  flex: none;
  padding: 4px 8px;
  cursor: pointer;
  color: inherit;
  background: none;
  border: none;
  border-radius: var(--mjf-radius-sm);
}
.fb-reorder-close:hover { background: var(--mj-bg-surface-hover); }
.fb-reorder-undo:focus-visible,
.fb-reorder-close:focus-visible { outline: 2px solid var(--mjf-focus-ring); outline-offset: 1px; }

/* "Saved as template" — the resting state of a control that has already been used. Success-toned
   rather than muted: it reports an accomplished fact, and it uses the same token as the
   neighbouring "Published" state so the two read as the same kind of statement.

   THE ICON INHERITS, deliberately. It was briefly given --mj-status-success, the brighter,
   "pure" green — which measured 2.28:1 against the light-theme topbar, under the 3:1 WCAG 1.4.11
   floor for non-text graphics. --mj-status-success-text is the token that exists to be legible
   as a foreground and clears it in both themes (5.02:1 light, 6.4:1+ dark). Green either way; the
   difference is only that this green can be seen. */
/* A quiet "there is more here than last time" marker on the drifted state. A dot rather than a
   word: the button already says what it does, and the tooltip carries the detail — this only has
   to make the difference from the plain state noticeable. */
.fb-drift-dot {
  width: 6px;
  height: 6px;
  border-radius: var(--mjf-radius-pill);
  background: var(--mj-status-warning-text);
}

.fb-saved-template {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 0 4px;
  font-size: var(--mjf-meta);
  font-weight: 600;
  white-space: nowrap;
  color: var(--mj-status-success-text);
}

.fb-top {
  flex: none;
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: var(--mjf-gap-sm);
  padding: 12px var(--mjf-gutter);
  border-bottom: 1px solid var(--mjf-rule);
  background: var(--mj-bg-surface);
}

/* The form name edits in place. Chromeless until you reach for it — the title of the
   page you are on should not look like a text box. */
.fb-name {
  flex: 1 1 220px;
  min-width: 180px;
  font: inherit;
  font-size: var(--mjf-section);
  font-weight: 600;
  letter-spacing: var(--mj-tracking-tight, -0.01em);
  color: var(--mj-text-primary);
  background: transparent;
  border: 1px solid transparent;
  border-radius: var(--mjf-radius-sm);
  padding: 4px 8px;
  margin-left: -8px;
  transition: background var(--mjf-ease), border-color var(--mjf-ease);
}
.fb-name:hover { background: var(--mj-bg-surface-hover); }
.fb-name:focus { outline: none; background: var(--mj-bg-surface); border-color: var(--mj-brand-primary); box-shadow: 0 0 0 3px var(--mj-brand-accent-subtle, transparent); }

.fb-status { font-size: var(--mjf-meta); color: var(--mj-text-secondary); }

/* The publish control's persistent live region. Holds exactly one chip or button at a time,
   so inline-flex reproduces what those elements did as direct children of the flex topbar. */
.fb-publish-status { display: inline-flex; align-items: center; }

/* The "nothing to publish" state. Quiet on purpose: it is a status, not an action, so it
   reads as text with a check rather than as a button you have failed to press. Success
   tone at low saturation — the point is reassurance, not celebration. */
.fb-published {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  min-height: var(--mjf-tap);
  padding: 0 12px;
  font-size: var(--mjf-meta);
  font-weight: 600;
  white-space: nowrap;
  border-radius: var(--mjf-radius-sm);
  color: var(--mj-status-success-text);
  background: var(--mj-status-success-bg);
  border: 1px solid var(--mj-status-success-border);
}
.fb-published i { font-size: var(--mjf-icon-sm); }

/* Published, but no respondent can reach it: no share link exists, or every one of them has
   been switched off, expired or filled up. Warning tone rather than success, because the
   author's mental model after pressing Publish is "it is out there" and it is not.

   This one IS a button — the remedy lives on another tab — so it needs the affordances a
   span got for free: a pointer, a hover, and a visible focus ring for anyone arriving by
   keyboard. It keeps the .fb-published box, so the chip does not move or resize when the
   author creates a link and it flips back to the reassuring version. */
.fb-published--unshared {
  font: inherit;
  font-size: var(--mjf-meta);
  font-weight: 600;
  cursor: pointer;
  color: var(--mj-status-warning-text);
  background: var(--mj-status-warning-bg);
  border-color: var(--mj-status-warning-border);
  transition: filter var(--mjf-ease);
}
.fb-published--unshared:hover { filter: brightness(0.97); }
.fb-published--unshared:focus-visible {
  outline: 2px solid var(--mj-brand-primary);
  outline-offset: 2px;
}

/* The publish action itself carries no extra ring: it only appears when there is
   genuinely something to publish, so its presence is the signal. */
.fb-publish { min-width: 140px; }

/* ---------------------------------------------------------------------- tabs */

/* flex:none here is load-bearing, not cosmetic. .fb is a fixed-height flex column, so
   any child that omits it is a shrink candidate. The tab strip has no intrinsic content
   height to defend itself with, so when a tall pane (Responses, Automate) followed it,
   the strip was crushed to 1px and the user lost every route back out of the tab. */
.fb-tabs {
  flex: none;
  display: flex;
  gap: var(--mjf-stack);
  padding: 0 var(--mjf-gutter);
  border-bottom: 1px solid var(--mjf-rule);
  background: var(--mj-bg-surface);
  overflow-x: auto;
  scrollbar-width: none;
}
.fb-tabs::-webkit-scrollbar { display: none; }
.fb-tab {
  flex: 0 0 auto;  /* five tabs exceed a 360px viewport; the strip scrolls rather than the page */
  display: inline-flex;
  align-items: center;
  gap: 8px;
  min-height: 44px;
  padding: 0;
  margin-bottom: -1px;
  font: inherit;
  font-size: var(--mjf-body);
  font-weight: 500;
  cursor: pointer;
  border: none;
  border-bottom: 2px solid transparent;
  background: transparent;
  color: var(--mj-text-secondary);
  transition: color var(--mjf-ease), border-color var(--mjf-ease);
}
/* The icon rides the tab's own colour, so it is muted when inactive and brand-coloured
   when selected — one rule, correct in both themes, no per-icon colour to maintain. */
.fb-tab i { font-size: var(--mjf-icon-sm); opacity: 0.75; }
.fb-tab.is-on i { opacity: 1; color: var(--mj-brand-primary); }
.fb-tab:hover { color: var(--mj-text-primary); }
.fb-tab:hover i { opacity: 1; }
.fb-tab.is-on { color: var(--mj-text-primary); font-weight: 600; border-bottom-color: var(--mj-brand-primary); }
.fb-tab:focus-visible { outline: 2px solid var(--mjf-focus-ring); outline-offset: 2px; border-radius: var(--mjf-radius-sm); }

/* Panes that are direct flex children of .fb. The grid-based Build pane declares its
   own sizing below; these two are whole components, so they get it from the host. */
.fb-pane-host { flex: 1 1 auto; min-height: 0; overflow-y: auto; }

/* The count of broken rules, carried on the tab so the problem is visible without opening it. */

/* ----------------------------------------------------------------- build body */

.fb-body { flex: 1; display: grid; grid-template-columns: 244px minmax(0, 1fr) 340px; min-height: 0; overflow: hidden; }
.fb-pane { overflow-y: auto; padding: var(--mjf-stack); }
.fb-pane--left { border-right: 1px solid var(--mjf-rule); background: var(--mj-bg-surface); }
.fb-pane--center { background: var(--mj-bg-page); padding: var(--mjf-stack) var(--mjf-gutter) 96px; }
.fb-pane--right { border-left: 1px solid var(--mjf-rule); background: var(--mj-bg-surface); }

/* ------------------------------------------------------------------- palette */

/* Palette search, pinned above the groups. At 25 types across seven groups, scanning is slower
   than typing, and an author who knows what they want should not have to know which heading we
   filed it under. */
.fb-palette-search {
  position: relative;
  display: flex;
  align-items: center;
  margin-bottom: var(--mjf-stack);
}
.fb-palette-search i {
  position: absolute;
  left: 10px;
  font-size: var(--mjf-label);
  color: var(--mj-text-muted);
  pointer-events: none;
}
.fb-palette-search .mjf-input { padding-left: 28px; }

/* ---- Screens on the canvas ----
   Rendered as a distinct card rather than as another question row, because that visual
   difference IS the model: a screen is not question zero, and an author should be able to see
   that without being told. */
.fb-screen {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 12px 16px;
  margin-bottom: 8px;
  cursor: pointer;
  border: 1px solid var(--mj-border-default);
  border-left: 3px solid var(--mj-brand-primary);
  border-radius: var(--mjf-radius-sm);
  background: var(--mjf-tile-bg, var(--mj-bg-surface));
  transition: border-color var(--mjf-ease), background var(--mjf-ease);
}
.fb-screen:hover { background: var(--mj-bg-surface-hover); }
/* The card is not focusable; its title button is (UI audit F05). The ring goes around the card. */
.fb-screen:has(.fb-screen-title:focus-visible) { outline: 2px solid var(--mjf-focus-ring); outline-offset: 2px; }
.fb-screen.is-selected { border-color: var(--mj-brand-primary); background: var(--mj-bg-surface-hover); }

/* The form's two bookends, and they no longer share a colour.

   Both were brand-primary, so the door you come in by and the finish line you leave by were
   the same blue — the two ends of the journey rendered identically, which is the one
   distinction this strip exists to draw. The template picks the hue per screen:

     Welcome  amber (mjf-viz-4)  — warmth and invitation, the open door
     Ending   green (mjf-viz-2)  — completion; "Thanks for your response" IS the success state

   Read down the canvas it now says: warm start, coloured questions, green finish.

   These two hues are also carried by the Scale and Choice question groups, and that overlap
   is deliberate rather than overlooked. Only one palette entry was unspent and two were
   needed, and inventing colours outside the palette would break the single-source rule that
   makes the rest of this coherent. The reuse is safe because the roles never collide
   visually: a screen wears its hue as a round plate at the edge of a full-width bar, a
   question type wears it as a pill inside a card. Nothing shows both idioms at once.

   A bare glyph, like everywhere else. The round tinted plate this replaced was the last
   filled icon container left in the builder, and it made the two screen rows heavier than
   the questions between them — reading as headers rather than as the bookends of the same
   list. What separates a screen from a question is already doing its job without it: the
   full-width bar, the eyebrow label, and now the hue. The width is kept only so the titles
   beside it line up with the question prompts. */
.fb-screen-icon {
  flex: none;
  display: flex;
  align-items: center;
  justify-content: center;
  width: 24px;
  font-size: var(--mjf-icon);
  color: var(--mjf-viz-fill);
}

.fb-screen-main { flex: 1; min-width: 0; }
.fb-screen-kind {
  font-size: var(--mjf-label);
  font-weight: 600;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  color: var(--mj-text-muted);
}
/* A button since UI audit F05 (the card's keyboard path), styled as the text it replaced. */
.fb-screen-title {
  display: block;
  max-width: 100%;
  min-height: 24px; /* WCAG 2.5.8 */
  margin: 0;
  padding: 0;
  font: inherit;
  text-align: start;
  background: none;
  border: 0;
  cursor: pointer;
  font-size: var(--mjf-meta);
  color: var(--mj-text-primary);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.fb-screen-add {
  display: flex;
  align-items: center;
  gap: 8px;
  width: 100%;
  padding: 12px 16px;
  margin-bottom: 8px;
  cursor: pointer;
  font: inherit;
  font-size: var(--mjf-meta);
  color: var(--mj-text-muted);
  background: transparent;
  border: 1px dashed var(--mj-border-default);
  border-radius: var(--mjf-radius-sm);
  transition: border-color var(--mjf-ease), color var(--mjf-ease);
}
.fb-screen-add:hover:not(:disabled) { border-color: var(--mj-brand-primary); color: var(--mj-text-secondary); }
.fb-screen-add:focus-visible { outline: 2px solid var(--mjf-focus-ring); outline-offset: 2px; }
.fb-screen-add:disabled { opacity: 0.45; cursor: not-allowed; }

.fb-page-head {
  display: flex;
  align-items: center;
  gap: 8px;
  margin: var(--mjf-stack) 0 8px;
  padding-bottom: 4px;
  border-bottom: 1px solid var(--mjf-rule);
  cursor: pointer;
}
.fb-page-head.is-selected {
  border-bottom-color: var(--mj-brand-primary);
}
.fb-page-head.is-selected .fb-page-num {
  background: var(--mj-brand-primary);
  color: var(--mjf-on-primary);
}
/* The section a palette click writes to. Quiet on purpose — it confirms a destination, it does
   not compete with the selection highlight it usually sits beside. */
.fb-page-head.is-add-target { border-bottom-color: var(--mj-brand-primary); }
.fb-page-target {
  flex: none;
  font-size: var(--mjf-label);
  /* The hover shade: --mj-brand-primary on its own 12% tint measured 4.18:1. */
  color: var(--mj-brand-primary-hover);
  background: color-mix(in srgb, var(--mj-brand-primary) 12%, var(--mj-bg-surface));
  border-radius: var(--mjf-radius-sm);
  padding: 2px 8px;
  white-space: nowrap;
}
.fb-page-num {
  flex: none;
  display: flex;
  align-items: center;
  justify-content: center;
  width: 22px;
  height: 22px;
  font-size: var(--mjf-label);
  font-weight: 700;
  color: var(--mj-text-secondary);
  background: var(--mj-bg-surface-sunken);
  border-radius: 50%;
}
.fb-page-title {
  flex: 1;
  min-width: 0;
  padding: 4px 4px;
  font: inherit;
  font-size: var(--mjf-meta);
  font-weight: 600;
  color: var(--mj-text-primary);
  background: transparent;
  border: 1px solid transparent;
  border-radius: var(--mjf-radius-sm);
}
.fb-page-title:hover { border-color: var(--mj-border-subtle); }
.fb-page-title:focus { outline: none; border-color: var(--mj-brand-primary); background: var(--mj-bg-surface); }

.fb-page-flag { flex: none; display: flex; align-items: center; gap: 8px; cursor: pointer; }
.fb-page-flag span { font-size: var(--mjf-label); color: var(--mj-text-muted); }

/* Sub-heading to the title above it, and quieter, so a section reads as one thing rather than
   two fields. Borrows the title's invisible-until-touched treatment: an optional field that
   draws a box before anyone wants it turns an empty form into a grid of empty boxes. */
.fb-page-desc {
  display: block;
  width: calc(100% - 32px);
  margin: 0 0 8px 32px;
  padding: 4px 4px;
  font: inherit;
  font-size: var(--mjf-label);
  color: var(--mj-text-secondary);
  background: transparent;
  border: 1px solid transparent;
  border-radius: var(--mjf-radius-sm);
  box-sizing: border-box;
}
.fb-page-desc:hover { border-color: var(--mj-border-subtle); }
.fb-page-desc:focus { outline: none; border-color: var(--mj-brand-primary); background: var(--mj-bg-surface); }
.fb-page-desc::placeholder { color: var(--mj-text-muted); }

/* THE MATCHED PAIR OF RULES THAT BRACKET THE QUESTION REGION.
   The screens sit OUTSIDE the frame and the questions inside it, which is what makes the canvas
   read as three zones rather than as one long list with a stray line near the bottom. The rule
   above the endings has always been here; its twin below the opening had not, so the canvas
   said where the questions stopped and never where they started.

   Declared together because two rules only read as a pair while they are IDENTICAL — a heavier
   weight or a different token on one turns the frame back into a stray line unless the other
   follows, and nothing about a border declaration three hundred lines from its twin makes that
   obvious to whoever changes it. The common half is therefore stated once, and
   canvas-zones.wiring.spec.ts compares the two against each other rather than against
   literals, so a deliberate change to both keeps passing and a change to one does not. */
.fb-opening,
.fb-endings { border: 0 solid var(--mjf-rule); }
.fb-opening { margin-bottom: var(--mjf-stack); padding-bottom: var(--mjf-stack); border-bottom-width: 1px; }
.fb-endings { margin-top: var(--mjf-stack); padding-top: var(--mjf-stack); border-top-width: 1px; }

/* The add-button carries a bottom margin from before the canvas had a gap. Inside the opening
   it would push the rule down in the no-welcome-screen state only, putting the boundary 8px
   lower on a form with no welcome screen than on one with — which contradicts the claim the pair
   is making, that the boundary belongs to the form rather than to the card. Scoped rather than
   removed outright: the same button is the "Add a section" and "Add a conditional ending"
   affordance, and their spacing is not this change's business. */
.fb-opening .fb-screen-add { margin-bottom: 0; }

/* An ending no respondent can reach is an authoring mistake, not a variant, so it is marked
   rather than merely labelled. */
.fb-screen-warn {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  color: var(--mj-status-warning, var(--mj-status-error));
}
.fb-endings-title {
  margin: 0 0 8px;
  font-size: var(--mjf-label);
  font-weight: 600;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  color: var(--mj-text-muted);
}

.fb-palette-group { margin-bottom: var(--mjf-stack); }
.fb-palette-title {
  margin: 0 0 var(--mjf-gap-sm);
  font-size: var(--mjf-label);
  font-weight: 600;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  color: var(--mj-text-muted);
}
.fb-palette { display: flex; flex-direction: column; gap: 2px; }

/* Borderless. A vertical stack of ~14 bordered boxes reads as a wall; the icon column
   is what makes the list scannable, so the border was only adding weight. */
.fb-palette-item {
  display: flex;
  align-items: center;
  gap: 8px;
  width: 100%;
  min-height: 36px;
  padding: 0 8px;
  text-align: left;
  font: inherit;
  font-size: var(--mjf-meta);
  font-weight: 500;
  cursor: pointer;
  color: var(--mj-text-primary);
  background: transparent;
  border: none;
  border-radius: var(--mjf-radius-sm);
  transition: background var(--mjf-ease), color var(--mjf-ease);
}
.fb-palette-item:hover:not(:disabled) { background: var(--mj-bg-surface-hover); }
.fb-palette-item:focus-visible { outline: 2px solid var(--mjf-focus-ring); outline-offset: -2px; }
.fb-palette-item:disabled { opacity: 0.45; cursor: not-allowed; }
/* Geometry only — no colour. The glyph's colour is its GROUP's, set by the mjf-type-glyph
   class the template adds, and a color declaration here would out-specify that single class
   and mute every icon in the rail. The hover rule that recoloured icons to brand-primary is
   gone for the same reason: once the hue carries meaning, swapping it on hover throws the
   meaning away exactly when the user is pointing at it. */
.fb-palette-item i { flex: none; width: 16px; text-align: center; font-size: var(--mjf-meta); }

/* -------------------------------------------------------------------- canvas */

.fb-canvas { max-width: 760px; margin: 0 auto; display: flex; flex-direction: column; gap: var(--mjf-stack); }
.fb-canvas-head { display: flex; flex-direction: column; gap: 4px; }
.fb-canvas-head h2 { margin: 0; font-size: var(--mjf-heading); font-weight: 600; letter-spacing: var(--mj-tracking-tight, -0.01em); color: var(--mj-text-primary); }
.fb-canvas-head p { margin: 0; max-width: 60ch; font-size: var(--mjf-body); line-height: 1.55; color: var(--mj-text-secondary); }

/* The min-height is not decoration: an empty section's list is ZERO pixels tall, so CDK can never
   register a pointer as being over it and a drop into an empty section is refused even with the
   lists connected (#149). The empty-state prompt renders above the list, not inside it, so it
   does not fill this. One question row's worth is enough to aim at. */
.fb-q-list { display: flex; flex-direction: column; gap: 8px; min-height: 48px; }

/* One question. Previously this was ~120px tall for a one-line question, because the
   three actions were stacked in a fixed column down the right edge. They are a row
   now, revealed on hover, so the card is as tall as its content. */
/* THE ARTICLE IS A SLOT, not the card. It holds the question and, once selected, the control
   for adding after it — with air between them, because a bar sharing the question's bordered
   box reads as part of the question rather than as something that follows it.

   The visible card is .fb-q-row. The article keeps the class hooks (.is-selected, :hover,
   cdkDrag) so the drop list still has exactly one child per question and every existing
   selector keeps its meaning; it just paints nothing itself. */
.fb-q {
  position: relative;
  display: flex;
  flex-direction: column;
  gap: 8px;
  cursor: pointer;
  background: transparent;
  border: none;
}
.fb-q-row {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  padding: 12px 12px;
  border-radius: var(--mjf-radius);
  border: 1px solid var(--mj-border-subtle);
  background: var(--mj-bg-surface);
  transition: border-color var(--mjf-ease), box-shadow var(--mjf-ease);
}
/* ADD CONTENT — its own control below the question, not a row inside it. It wears the same
   dashed treatment as "Add a section" and "Add a welcome screen" (.fb-screen-add), so it reads
   as the same KIND of thing those are: an offer to add something here, rather than one more of
   the question's settings. Centred, because it spans the card rather than starting a list. */
.fb-q-add-btn { justify-content: center; margin-bottom: 0; }
/* ADD CONTENT ABOVE — the footer bar's mirror on the selected first question. Its distance from the
   row is the article's own column gap, the same space that separates the footer bar from its row,
   so it carries no margin of its own; the icon-to-label gap is the token the footer's 8px stands for. */
.fb-q-add--above .fb-q-add-btn { margin-block: 0; gap: var(--mjf-gap-sm); }

/* Hidden mid-drag, because the placeholder is a clone of the article and would show a bar. Hidden
   with VISIBILITY, never display: CDK measures every connected list when the drag starts, and this
   rule lands a moment later. Taking the bar out of layout pulled everything below the selected
   question up by its height, so CDK's measurements went stale; an empty section, shorter than the
   shift, then sat wholly outside its own cached rect and could not be dropped into. The cost is a
   bar-high gap under the placeholder while dragging the selected question. */
.fb-q-list.cdk-drop-list-dragging .fb-q-add { visibility: hidden; }

.fb-q:hover .fb-q-row { border-color: var(--mj-border-strong); box-shadow: var(--mj-shadow-sm); }
.fb-q:has(.fb-q-row .fb-q-label:focus-visible) .fb-q-row { outline: 2px solid var(--mjf-focus-ring); outline-offset: 2px; }
.fb-q.is-selected .fb-q-row { border-color: var(--mj-brand-primary); box-shadow: 0 0 0 1px var(--mj-brand-primary); }

/* Drag handle — pointer/touch reorder (arrows remain the keyboard fallback). */
.fb-q-handle {
  flex: none;
  display: flex;
  align-items: center;
  justify-content: center;
  /* WCAG 2.5.8 wants 24px at least; 40px tall matches --mjf-tap. The glyph is a control's only
     visible sign, so it takes a colour that reaches 3:1, not the disabled one. */
  min-width: 24px;
  min-height: 40px;
  cursor: grab;
  border: none;
  background: transparent;
  color: var(--mj-text-muted);
  border-radius: var(--mjf-radius-sm);
  touch-action: none;
  transition: color var(--mjf-ease), background var(--mjf-ease);
}
.fb-q:hover .fb-q-handle:not(:disabled) { color: var(--mj-text-secondary); }
.fb-q-handle:hover:not(:disabled) { background: var(--mj-bg-surface-hover); color: var(--mj-text-primary); }
.fb-q-handle:focus-visible { outline: 2px solid var(--mjf-focus-ring); outline-offset: 1px; }
.fb-q-handle:disabled { opacity: 0.35; cursor: not-allowed; }
.fb-q-handle:active { cursor: grabbing; }

/* CDK drag-drop visual states — token-only so dark mode stays intact. */
.fb-q-list.cdk-drop-list-dragging .fb-q:not(.cdk-drag-placeholder) { transition: transform var(--mjf-ease); }
.cdk-drag-preview.fb-q .fb-q-row { box-shadow: var(--mj-shadow-lg); border-color: var(--mj-brand-primary); }
.fb-q-drag-preview {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 12px 16px;
  border-radius: var(--mjf-radius);
  border: 1px solid var(--mj-brand-primary);
  background: var(--mj-bg-surface);
  color: var(--mj-text-primary);
  box-shadow: var(--mj-shadow-lg);
}
.cdk-drag-placeholder { opacity: 0.4; border-style: dashed !important; border-color: var(--mj-brand-primary) !important; background: var(--mj-bg-surface-sunken) !important; }
/* A question's placeholder paints on its ROW, since the article itself no longer has a surface.
   The generic rule above still serves the other reorderable lists (options, automation steps). */
.fb-q.cdk-drag-placeholder { background: transparent !important; border: none !important; }
.fb-q.cdk-drag-placeholder .fb-q-row { border-style: dashed !important; border-color: var(--mj-brand-primary) !important; background: var(--mj-bg-surface-sunken) !important; }
.cdk-drag-animating { transition: transform var(--mjf-ease); }

/* The number sits in its own gutter so every question label starts on the same
   vertical line, however many digits the index has. */
.fb-q-num {
  flex: none;
  display: flex;
  align-items: center;
  justify-content: center;
  min-width: 24px;
  height: 24px;
  margin-top: 2px;
  font-size: var(--mjf-label);
  font-weight: 700;
  font-variant-numeric: tabular-nums;
  border-radius: var(--mjf-radius-sm);
  color: var(--mj-text-secondary); /* muted measured 4.3:1 on sunken at 12px */
  background: var(--mj-bg-surface-sunken);
}
.fb-q.is-selected .fb-q-num { color: var(--mj-brand-primary-hover); background: color-mix(in srgb, var(--mj-brand-primary) 12%, var(--mj-bg-surface)); }

.fb-q-main { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 4px; padding-right: 8px; }
.fb-q-label { font-size: var(--mjf-body); font-weight: 600; color: var(--mj-text-primary); word-break: break-word; }
/* The row's label is a button since UI audit F05 (the card's keyboard path), styled as the text it replaced. */
button.fb-q-label { display: block; max-width: 100%; min-height: 24px; /* WCAG 2.5.8 */ margin: 0; padding: 0; font-family: inherit; line-height: inherit; text-align: start; background: none; border: 0; cursor: pointer; }
.fb-q-label:focus-visible, .fb-screen-title:focus-visible { outline: none; }
.fb-q-help { font-size: var(--mjf-meta); color: var(--mj-text-muted); word-break: break-word; }
.fb-q-tags { display: flex; align-items: center; flex-wrap: wrap; gap: 4px; margin-top: 2px; }
.fb-q-tags .mjf-badge { padding: 1px 8px; font-size: var(--mjf-label); }
.fb-q-tags mjf-rule-badge, .fb-page-head mjf-rule-badge { display: inline-flex; }

/* What a rule looks like on the canvas. A help cursor rather than the default one, because the
   badge is two words and the sentences it stands for are in its tooltip — the cursor is the only
   thing that says there is more to read. */
/* The rule badge and its tooltip live in rule-badge.component.ts now. A native title showed
   nothing for about a second, which reads as a broken control on the badge whose whole job is to
   report a broken rule — and the compact sizing went with it, because a parent's scoped CSS does
   not reach inside a child component. */

/* Actions live in the card's top-right corner and appear on hover. They stay visible
   whenever focus is inside the card, so the keyboard path never depends on hover. */
.fb-q-side {
  position: absolute;
  top: 10px;
  right: 10px;
  display: flex;
  align-items: center;
  gap: 2px;
  padding: 2px;
  border-radius: var(--mjf-radius-sm);
  background: var(--mj-bg-surface);
  box-shadow: var(--mj-shadow-sm);
}

/* Row controls that stay out of the way until the row is engaged.

   One definition rather than one per card type: a screen card wore the same delete button as a
   question card but sat outside this rule, so its trash icon was on permanently while every
   question's hid — the canvas looked like the screens were the only things you could destroy.

   All three parts are load-bearing. Fading rather than un-displaying keeps the button in the tab
   order, which is what lets the focus-within rule bring it back for a keyboard user. And a touch
   device has no hover at all, so without the last rule the control would be unreachable on a
   phone — the builder is not mobile-first, but "invisible forever" is not a trade-off worth
   making by accident. */
.fb-reveal {
  opacity: 0;
  transition: opacity var(--mjf-ease);
}
.fb-q:hover .fb-reveal,
.fb-q:focus-within .fb-reveal,
.fb-screen:hover .fb-reveal,
.fb-screen:focus-within .fb-reveal,
.fb-page-head:hover .fb-reveal,
.fb-page-head:focus-within .fb-reveal { opacity: 1; }
@media (hover: none) { .fb-reveal { opacity: 1; } }

.fb-q-btn {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 30px;
  height: 30px;
  font-size: var(--mjf-meta);
  cursor: pointer;
  border-radius: var(--mjf-radius-sm);
  border: none;
  background: transparent;
  color: var(--mj-text-muted);
  transition: background var(--mjf-ease), color var(--mjf-ease);
}
.fb-q-btn:hover:not(:disabled) { background: var(--mj-bg-surface-hover); color: var(--mj-text-primary); }
.fb-q-btn:focus-visible { outline: 2px solid var(--mjf-focus-ring); outline-offset: -1px; }
.fb-q-btn:disabled { opacity: 0.35; cursor: not-allowed; }
.fb-q-btn--danger:hover:not(:disabled) { background: var(--mj-status-error-bg); color: var(--mj-status-error-text); }

/* EMPTY SECTION. No dashed frame of its own: it holds an "Add content" button, and .fb-screen-add
   IS the dashed treatment, so the frame became a second border 14px outside the first. It was
   standing in for "nothing here yet" — the control now says that, and says what to do about it.
   Padding trimmed with the frame gone: 56px was holding a box open, and there is no box. */
.fb-canvas-empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: var(--mjf-gap-sm);
  padding: 32px var(--mjf-card-pad) var(--mjf-gap-sm);
  text-align: center;
  color: var(--mj-text-secondary);
}
/* The stacking margin every canvas add-button carries is wrong for the last child of a flex column
   that already has a gap — the same override .fb-q-add-btn makes, for the same reason.

   CENTRED for the same kind of reason .fb-q-add-btn is, and not the same reason. That one is
   centred because it spans a card; this one closes a CENTRED COLUMN — the icon and the copy above
   it are both centred, and a label hugging the left edge of a full-width box breaks that column.
   Measured before it was changed: all three canvas add-buttons compute justify-content: normal
   and put their icon 18px from the left, so this is a deliberate departure for this one context,
   not a correction. The three canvas buttons keep their left alignment, because they start a list
   rather than close a composition. */
.fb-canvas-empty .fb-screen-add { justify-content: center; margin-bottom: 0; }
/* ITS OWN CHILDREN, and not whatever is nested inside it. These two were written when the block
   held one icon and one paragraph and nothing else, so "any descendant" and "my own illustration"
   named the same set. A control in the block ends that: the button's own plus glyph is a
   descendant too, and a rule that TARGETS an element beats a value it would otherwise INHERIT,
   whatever the specificity — so the plus rendered at 1.5rem in --mj-text-disabled, the token
   reserved for things you cannot click, on an enabled control 8px taller than the identical button
   two rows below it, and it did not follow the button's hover colour because its own was pinned.
   The p is scoped for the same reason rather than left as the next instance of the same trap.
   The .fb-screen-add rule above stays a descendant rule on purpose: it targets a CLASS, so it
   cannot capture something that merely happens to be nested here. */
/* ui-gate: allow-disabled-token — decorative icon beside text that says the same thing */
.fb-canvas-empty > i { font-size: var(--mjf-icon-lg); color: var(--mj-text-disabled); }
.fb-canvas-empty > p { margin: 0; font-size: var(--mjf-meta); }

/* NEW FORM START STEP — shown in place of the builder until a new record is created. */
.fb-start { align-items: center; justify-content: center; padding: var(--mjf-card-pad); }
.fb-start-card {
  display: flex;
  flex-direction: column;
  gap: var(--mjf-gap-sm);
  width: 100%;
  max-width: 420px;
  padding: var(--mjf-card-pad);
  border: 1px solid var(--mj-border-subtle);
  border-radius: var(--mjf-radius);
  background: var(--mj-bg-surface);
}
.fb-start-title { margin: 0; font-size: var(--mjf-section); color: var(--mj-text-primary); }
.fb-start-label { font-size: var(--mjf-meta); color: var(--mj-text-secondary); }
.fb-start-error { margin: 0; font-size: var(--mjf-meta); color: var(--mj-status-error-text); }

/* ------------------------------------------------------- non-Build tab panes */

/* Full-bleed, like the Build pane and unlike the other centred ones. This tab is two-pane,
   and a centred max-width box pushed BOTH panes into the middle of the screen — a rail
   floating in open space with a wall of empty page either side of it. The rail belongs
   against the edge, the way every rail in this builder sits; the padding and the readable
   measure move inside, onto the content that actually needs them. */
.fb-distribute { flex: 1; min-height: 0; overflow: hidden; }
.fb-distribute mjf-distribution-manager { display: block; height: 100%; }
.fb-design { flex: 1; min-height: 0; padding: var(--mjf-stack) var(--mjf-gutter); overflow: hidden; }
.fb-design mjf-design-panel { display: block; height: 100%; }

/* --------------------------------------------------------------- small screens */

@media (max-width: 1100px) {
  .fb-body { grid-template-columns: 220px minmax(0, 1fr); }
  /* The properties panel becomes a full-width strip under the canvas rather than a
     340px column squeezing the canvas to nothing. */
  .fb-pane--right { grid-column: 1 / -1; border-left: none; border-top: 1px solid var(--mjf-rule); }
}

@media (max-width: 900px) {
  .fb-top { padding: 12px var(--mjf-gutter); }
  .fb-tabs { padding: 0 var(--mjf-gutter); gap: var(--mjf-gap); }
  .fb-body { grid-template-columns: 1fr; grid-auto-rows: min-content; overflow-y: auto; }
  /* Stacked, the canvas leads. Source order puts the ~14-item palette first, which on a
     phone means a full screen of controls before you can see the form you opened. */
  .fb-pane--center { order: 1; }
  .fb-pane--left { order: 2; }
  .fb-pane--right { order: 3; }
  .fb-pane { padding: var(--mjf-gap) var(--mjf-gutter); }
  .fb-pane--center { padding-bottom: 48px; }
  .fb-pane--left, .fb-pane--right { border: none; border-top: 1px solid var(--mjf-rule); }
  .fb-palette { display: grid; grid-template-columns: repeat(auto-fill, minmax(150px, 1fr)); gap: 4px; }
  .fb-q-side { position: static; opacity: 1; box-shadow: none; background: transparent; }

  /* The strip scrolls; the fades say so. A mask reads only alpha, so the opaque stop can be any
     token: what shows through is the strip itself. */
  .fb-tabs {
    mask-image: linear-gradient(to right, transparent, var(--mj-text-primary) var(--mjf-gap),
      var(--mj-text-primary) calc(100% - var(--mjf-gutter)), transparent);
    /* A tab scrolled into view stops clear of the fades, not underneath them. */
    scroll-padding-inline: var(--mjf-gap) var(--mjf-gutter);
  }
  .fb-publish-more { display: none; }

  /* Properties as a bottom sheet (F14). Stacked under the canvas, the editor for the question
     you tapped was below every other question and the palette. It now rises over the canvas
     while something is selected; hidden, it is also out of the tab order. */
  .fb-pane--right {
    position: fixed;
    inset: auto 0 0;
    z-index: 20;
    max-height: 70vh;
    overflow-y: auto;
    padding-top: 0;
    padding-bottom: calc(var(--mjf-gap) + env(safe-area-inset-bottom, 0px));
    border: none;
    border-top: 1px solid var(--mj-border-strong);
    border-radius: var(--mjf-radius) var(--mjf-radius) 0 0;
    background: var(--mj-bg-surface);
    box-shadow: var(--mj-shadow-lg);
    visibility: hidden;
    transform: translateY(100%);
    transition: transform var(--mjf-ease), visibility 0s linear 200ms;
  }
  .fb-body.has-selection .fb-pane--right { visibility: visible; transform: none; transition: transform var(--mjf-ease); }
  /* Room to scroll the last cards up out from under the sheet. */
  .fb-body.has-selection .fb-pane--center { padding-bottom: 70vh; }
  .fb-sheet-head {
    position: sticky;
    top: 0;
    z-index: 1;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--mjf-gap-sm);
    margin: 0 calc(-1 * var(--mjf-gutter)) var(--mjf-gap-sm);
    padding: var(--mjf-gap-sm) var(--mjf-gutter);
    border-bottom: 1px solid var(--mjf-rule);
    background: var(--mj-bg-surface);
  }
  .fb-sheet-title { min-width: 0; font-weight: 600; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
}

/* The sheet's head exists only while the pane is a sheet. */
@media (min-width: 901px) {
  .fb-sheet-head { display: none; }
}

/* A section title kept its row only until the switch beside it ran out of room: at 390px it read
   "Text inp". The title takes the first row; the switch and the section buttons wrap below. */
@media (max-width: 600px) {
  .fb-page-head { flex-wrap: wrap; row-gap: var(--mjf-gap-xs); }
  .fb-page-title { flex: 1 1 calc(100% - 32px); }
  .fb-page-desc { width: 100%; margin-left: 0; }
  .fb-q-row { flex-wrap: wrap; }
  .fb-q-side { flex-basis: 100%; justify-content: flex-end; }
}
`;

/** Combined styles for the form builder shell (shared design layer + layout). */
// FORMS_VIZ_CSS carries the question-type palette: the group colours the rail's glyphs and
// the canvas type pills read from. Included here rather than in the components because both
// of those live in this component's template.
export const FORM_BUILDER_STYLES = `${FORMS_UI_CSS}\n${FORMS_VIZ_CSS}\n${LAYOUT_CSS}`;
