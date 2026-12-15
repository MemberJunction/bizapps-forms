/**
 * The centered card a rule is authored in — chrome only.
 *
 * The rules panel lives in the builder's properties rail, which is ~300px wide. A condition is a
 * question picker, an operator picker and a value, and a rule is several of those plus an any/all
 * toggle and, for a jump, a target page. At rail width every one of those controls is a slot
 * rather than a control, which is the same complaint `ImagePickerDialogComponent` was built to
 * answer, and this follows its shape deliberately — `:host { position: fixed; inset: 0 }` over a
 * backdrop — so there is one modal idiom in the builder rather than three.
 *
 * It knows NOTHING about rules: the body is projected, and every verb decision stays in
 * {@link RulesPanelComponent}. That is what keeps the two from drifting as verbs are added — a
 * dialog that switched on the verb would be a second place to teach about `jump`.
 *
 * Wider than the image picker (720px vs 520px) because a condition row is horizontal — question,
 * operator, value side by side — where a dropzone is a square.
 */
import { ChangeDetectionStrategy, Component, EventEmitter, HostListener, Input, Output } from '@angular/core';
import { CommonModule } from '@angular/common';

import { FORMS_UI_CSS } from '../shared';

const RULE_DIALOG_CSS = /* css */ `
:host {
  position: fixed;
  inset: 0;
  z-index: 1000;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: var(--mjf-gap);
}

.red-backdrop {
  position: absolute;
  inset: 0;
  background: var(--mj-bg-overlay);
}

.red {
  position: relative;
  display: flex;
  flex-direction: column;
  /* Three quarters of the viewport, a quarter of backdrop — see the note above the media
     query for what each term is holding off. */
  width: min(92vw, max(75vw, 720px));
  max-height: min(92vh, max(75vh, 560px));
  background: var(--mj-bg-surface);
  border: 1px solid var(--mjf-rule);
  border-radius: var(--mjf-radius);
  box-shadow: var(--mj-shadow-lg, 0 24px 48px rgba(0, 0, 0, 0.28));
  overflow: hidden;
}

.red-head {
  flex: none;
  display: flex;
  align-items: flex-start;
  gap: var(--mjf-gap-sm);
  padding: var(--mjf-card-pad-sm) var(--mjf-card-pad);
  border-bottom: 1px solid var(--mjf-rule);
}
.red-head-icon {
  flex: none;
  width: 36px;
  height: 36px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border-radius: var(--mjf-radius-sm);
  background: var(--mj-bg-surface-hover);
  color: var(--mj-brand-primary);
  font-size: var(--mjf-icon);
}
.red-headings { flex: 1 1 auto; display: flex; flex-direction: column; gap: 2px; min-width: 0; }
.red-title { margin: 0; font-size: var(--mjf-section); font-weight: 600; color: var(--mj-text-primary); }
.red-sub { margin: 0; font-size: var(--mjf-meta); line-height: 1.45; color: var(--mj-text-muted); }

.red-close {
  flex: none;
  width: 32px;
  height: 32px;
  padding: 0;
  cursor: pointer;
  color: var(--mj-text-secondary);
  background: none;
  border: none;
  border-radius: var(--mjf-radius-sm);
}
.red-close:hover { background: var(--mj-bg-surface-hover); color: var(--mj-text-primary); }
.red-close:focus-visible { outline: 2px solid var(--mjf-focus-ring); outline-offset: 1px; }

.red-body {
  flex: 1 1 auto;
  min-height: 0;
  overflow-y: auto;
  padding: var(--mjf-card-pad);
}

.red-foot {
  flex: none;
  display: flex;
  align-items: center;
  gap: var(--mjf-gap-sm);
  padding: var(--mjf-card-pad-sm) var(--mjf-card-pad);
  border-top: 1px solid var(--mjf-rule);
  background: var(--mj-bg-surface-sunken);
}

/* The unsaved-changes warning, in the footer rather than as a second modal: stacking one
   dialog on another buries the thing being asked about, and the author needs to see the rule
   they are about to lose while deciding. */
.red-warn { flex: 1 1 auto; margin: 0; font-size: var(--mjf-meta); color: var(--mj-text-secondary); }
.red-spacer { flex: 1 1 auto; }
.red-ghost {
  flex: none;
  font: inherit;
  font-size: var(--mjf-meta);
  font-weight: 600;
  padding: 8px 12px;
  cursor: pointer;
  color: var(--mj-text-secondary);
  background: none;
  border: none;
  border-radius: var(--mjf-radius-sm);
}
.red-ghost:hover { color: var(--mj-text-primary); background: var(--mj-bg-surface-hover); }
.red-ghost:focus-visible { outline: 2px solid var(--mjf-focus-ring); outline-offset: 1px; }

/* WHY THREE TERMS AND NOT JUST 75vw. The proportion is the point — the card should read as a
   workspace, not a tooltip — but a proportion alone fails at both ends. 75% of a 900px window is
   675px, NARROWER than the fixed card this replaced, so small laptops would have been punished
   by a rule written for large monitors: hence the 720px floor. And a floor with nothing above it
   can exceed the window, so 92vw caps it and leaves the backdrop visible enough to click. The
   height is a max-height rather than a fixed height, so a dialog holding one rule still shrinks
   to it rather than opening as three quarters of empty.

   Resulting widths: 1920 -> 1440 (75%) · 1440 -> 1080 (75%) · 1280 -> 960 (75%) ·
   1024 -> 768 (75%) · 900 -> 720 (80%, floor) · 700 -> 644 (92%, cap) · <=640 -> full screen. */

/* A phone gets the whole viewport: a centered card with side padding wastes the only axis a
   condition row needs, and the body already scrolls. */
@media (max-width: 640px) {
  :host { padding: 0; }
  .red { width: 100%; max-height: 100vh; height: 100%; border: none; border-radius: 0; }
}
`;

@Component({
  selector: 'mjf-rule-editor-dialog',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [CommonModule],
  styles: [FORMS_UI_CSS, RULE_DIALOG_CSS],
  template: `
    <div class="red-backdrop" (click)="closeRequested.emit()"></div>

    <div class="red" role="dialog" aria-modal="true" [attr.aria-label]="title">
      <div class="red-head">
        @if (icon) {
          <span class="red-head-icon"><i [class]="icon" aria-hidden="true"></i></span>
        }
        <div class="red-headings">
          <h2 class="red-title">{{ title }}</h2>
          @if (subtitle) {
            <p class="red-sub">{{ subtitle }}</p>
          }
        </div>
        <button type="button" class="red-close" aria-label="Close" (click)="closeRequested.emit()">
          <i class="fa-solid fa-xmark" aria-hidden="true"></i>
        </button>
      </div>

      <div class="red-body">
        <ng-content />
      </div>

      <!-- Confirm LEFT, cancel RIGHT, per the repo's dialog convention — in both states.
           Save is disabled rather than hidden while there is nothing to save: a button that
           vanishes leaves an author looking for it, where a dim one says "not yet". -->
      <div class="red-foot">
        @if (confirming) {
          <p class="red-warn" role="alert">Discard your changes?</p>
          <button type="button" class="mjf-btn mjf-btn--danger" (click)="discarded.emit()">Discard</button>
          <button type="button" class="red-ghost" (click)="resumed.emit()">Keep editing</button>
        } @else {
          <button
            type="button"
            class="mjf-btn mjf-btn--primary"
            [disabled]="!canConfirm"
            (click)="confirmed.emit()"
          >Save</button>
          <span class="red-spacer"></span>
          <button type="button" class="red-ghost" (click)="closeRequested.emit()">Cancel</button>
        }
      </div>
    </div>
  `,
})
export class RuleEditorDialogComponent {
  /** The dialog's heading, and its accessible name. */
  @Input() title = '';  // case-violation-ok-legacy-back-compat: Legacy public API (>14d) — preserved for backwards compatibility
  /** One line under the heading — what this rule does. */
  @Input() subtitle = '';  // case-violation-ok-legacy-back-compat: Legacy public API (>14d) — preserved for backwards compatibility
  /** Font Awesome classes shown beside the heading. */
  @Input() icon = '';  // case-violation-ok-legacy-back-compat: Legacy public API (>14d) — preserved for backwards compatibility
  /** Whether Done can be pressed — the host decides what "finished" means. */
  @Input() canConfirm = true;  // case-violation-ok-legacy-back-compat: Legacy public API (>14d) — preserved for backwards compatibility
  /** Show the discard warning in place of the normal footer. */
  @Input() confirming = false;  // case-violation-ok-legacy-back-compat: Legacy public API (>14d) — preserved for backwards compatibility

  /**
   * The author tried to dismiss — backdrop, ✕, Escape or Cancel.
   *
   * Deliberately a REQUEST, not a `closed` fact: the host owns whether unsaved work makes this
   * worth interrupting, and a dialog that announced its own closure could not be talked out of
   * it. Escape while the warning is up answers the warning rather than re-asking it.
   */
  @Output() readonly closeRequested = new EventEmitter<void>();  // case-violation-ok-legacy-back-compat: Legacy public API (>14d) — preserved for backwards compatibility
  /** Done — the host may commit. */
  @Output() readonly confirmed = new EventEmitter<void>();  // case-violation-ok-legacy-back-compat: Legacy public API (>14d) — preserved for backwards compatibility
  /** The warning was answered: throw the work away. */
  @Output() readonly discarded = new EventEmitter<void>();  // case-violation-ok-legacy-back-compat: Legacy public API (>14d) — preserved for backwards compatibility
  /** The warning was answered: go back to editing. */
  @Output() readonly resumed = new EventEmitter<void>();  // case-violation-ok-legacy-back-compat: Legacy public API (>14d) — preserved for backwards compatibility

  @HostListener('document:keydown.escape')
  protected onEscape(): void {
    if (this.confirming) {
      this.resumed.emit();
      return;
    }
    this.closeRequested.emit();
  }
}
