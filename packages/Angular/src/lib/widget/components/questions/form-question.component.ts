/**
 * Renders ONE question of any type and emits value changes. The control set is intentionally
 * native (`<input>`, `<textarea>`, `<select>`, buttons) for maximum accessibility and
 * mobile-keyboard fidelity, themed entirely by `--mjf-*` tokens.
 *
 * All 25 types are handled here via `@switch`. Only the ones needing a bespoke control get a
 * `@case`; ShortText, Email, Phone, Website, Date and Time share the `@default` input, differing
 * only in the `type`/`inputmode`/`autocomplete` triple `input-mode.ts` derives.
 *
 * `Doodle` is delegated to {@link DoodlePadComponent} and then travels the SAME upload path a
 * `FileUpload` answer does — it is a file answer whose file came from a canvas.
 */
import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  Injector,
  inject,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { CdkDrag, CdkDragHandle, CdkDragPlaceholder, CdkDropList } from '@angular/cdk/drag-drop';

import { optionLetter } from '../../../shared/option-letter';
import { moveItem } from '../../../shared/move-item';
import {
  ADDRESS_FIELDS,
  CONTACT_INFO_FIELDS,
  doodlePen,
  isAnswerableQuestionType,
  missingMatrixRows,
  FormatTimePollSlotParts,
  NormalizeTimePollQuestionSettings,
  numericScalePoints,
  opinionScaleBounds,
  ParseTimePollAnswerToBallot,
  ratingScaleMax,
  type AnswerValue,
  type PublishedFormQuestion,
  type PublishedFormQuestionOption,
  type TimePollSlot,
  type TimePollSlotHeaderParts,
  type TimePollViewMode,
  type TimePollVoteChoice,
} from '@mj-biz-apps/forms-entities/contracts';

import { NgTemplateOutlet } from '@angular/common';

import { FORMS_UPLOAD_SERVICE } from '../../api/form-upload.interface';
import { FormUploadStore, type UploadStatus, type UploadToken } from '../../core/upload-store';
import { uploadingLine } from '../../core/upload-status-line';
import {
  autocompleteFor,
  compositeAutocompleteFor,
  compositeInputTypeFor,
  compositeLabelFor,
  inputModeFor,
  inputTypeFor,
} from './input-mode';
import { compositeAnswer, readCompositeParts, sameAnswer, scalarAnswer } from './control-answer';
import { DoodlePadComponent, type DoodleExportSink } from './doodle-pad.component';
import { doodleExportSink } from './doodle-export-sink';
import { IconComponent } from '../icon.component';
import { flipDeltas, rankAnnouncement } from './rank-motion';
import { questionShape } from './question-shape';
import { compositeFieldDescribedBy } from './composite-described-by';

/** How long a reordered row takes to travel to its new place. */
const RANK_TRAVEL_MS = 220;

/**
 * How long the moved row stays marked.
 *
 * Long enough to find after the motion ends, short enough that it is gone before the next
 * decision — a mark that outstays the action stops meaning "this one" and becomes decoration.
 */
const MOVED_MARK_MS = 900;

/** Respect the OS setting; vestibular disorders make travelling rows genuinely unpleasant. */
function prefersReducedMotion(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

@Component({
  selector: 'mjf-form-question',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [NgTemplateOutlet, DoodlePadComponent, IconComponent, CdkDropList, CdkDrag, CdkDragHandle, CdkDragPlaceholder],
  templateUrl: './form-question.component.html',
  styleUrls: ['./form-question.component.css'],
})
export class FormQuestionComponent {
  /** The published question to render. */
  public readonly question = input.required<PublishedFormQuestion>();
  /** Current value (controlled). */
  public readonly value = input<AnswerValue>(undefined);
  /** Validation message to show, or `null` when valid / untouched. */
  public readonly errorMessage = input<string | null>(null);
  /**
   * Per-sub-field messages for a composite (Address / ContactInfo), keyed by field name.
   *
   * Empty for every other question type, and empty for a composite whose failure belongs to
   * the group (required, or a value that is not a record) — that case still shows one message
   * under the whole control. See {@link FormRuntime.visiblePartErrorsFor}.
   */
  public readonly partErrors = input<Record<string, string>>({});
  /** Distribution slug — needed to scope a FileUpload's upload to the current form. */
  public readonly distributionSlug = input<string>('');
  /**
   * The response id this form is filling in, passed through to uploads.
   *
   * It is what ties an uploaded file to this respondent's submission; the anonymous session id is
   * blank in ordinary public-link flows and cannot do that job.
   */
  public readonly responseId = input<string>('');
  /** Emits whenever the respondent changes the answer. */
  public readonly valueChange = output<AnswerValue>();

  private readonly uploader = inject(FORMS_UPLOAD_SERVICE);
  /** This question's own DOM subtree — read back by {@link syncFromDom} (#268), never written. */
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  /**
   * Upload state, keyed by question id rather than held here.
   *
   * These four used to be plain signals on this component, which quietly assumed one instance
   * per question for the life of the form. Neither render mode works that way — see the note on
   * {@link FormUploadStore} — so the state outlived the question it described and was announced
   * against whichever question the framework reused this instance for.
   */
  private readonly uploads = inject(FormUploadStore);

  /** This question's upload lifecycle, and nobody else's. */
  private readonly upload = computed(() => this.uploads.viewFor(this.question().id));
  protected readonly uploadStatus = computed<UploadStatus>(() => this.upload().status);
  /** Progress 0–1 while uploading, or `null` for an indeterminate phase. */
  protected readonly uploadProgress = computed(() => this.upload().progress);
  /** Display name of the selected/uploaded file (the stored answer is the fileId). */
  protected readonly uploadFileName = computed(() => this.upload().fileName);
  /**
   * Why this question's upload ended without a file, or `null`. Both the sentence and the kind
   * come from the store — the kind decides which link the quiet line offers.
   */
  protected readonly uploadFailure = computed(() => this.upload().failure);
  /**
   * The file held locally for this question, whatever its upload has done — or `null`.
   *
   * "Local" is the distinction that matters, and the reason it is not called `uploadedFile`: the
   * file is here from the moment it is chosen or its drawing is exported, while it is uploading,
   * and after an upload has failed. A reservation holds none: while a drawing is still being
   * exported the question is pending but has no file yet. Only {@link answerRecorded} says a file is stored. What this is for is
   * rendering — the doodle pad repaints itself from it after Angular destroys the control. (A
   * retry does not read it: the store restarts from its own record.) Read from the store, keyed
   * by question id, for the same reason every other
   * upload fact is: this component instance is recycled across questions and cannot be trusted
   * to still be the one the file belongs to.
   */
  protected readonly localFile = computed(() => this.upload().file);
  /**
   * Whether a file answer is on record for this question — the answer id, not the artifact.
   *
   * The two can come apart, and a control that reads only the artifact then renders EMPTY over a
   * stored answer. That is the shape of the bug the doodle pad had, one level up: the upload
   * store is per-widget memory, so a drawing or file captured in an earlier session leaves the
   * answer with nothing local to show for it. Reading the answer itself is what keeps the control
   * from claiming a question is unanswered when it is not.
   */
  protected readonly answerRecorded = computed(() => {
    const value = this.value();
    return typeof value === 'string' && value.trim() !== '';
  });
  /** True once every byte is sent and the server is storing the file. */
  protected readonly uploadStoring = computed(() => this.upload().phase === 'storing');
  /**
   * Whole-number percent of bytes sent, for the bar and its aria-valuenow — or null while the
   * transport cannot tell AND while the server is storing, so the bar never sits full ("done") over
   * a file that is not saved yet.
   */
  protected readonly sendingPercent = computed(() => {
    const p = this.uploadProgress();
    return p === null || this.uploadStoring() ? null : Math.round(p * 100);
  });
  /** "Uploading resume.pdf — 63%…", then "Saving resume.pdf…" — see {@link uploadingLine}. */
  protected readonly uploadingText = computed(() => uploadingLine(this.upload()));

  protected readonly inputId = computed(() => `mjf-q-${this.question().id}`);
  /**
   * The id of the question's `<label>`, which is what the grouped controls are named by.
   *
   * A native control is named by `<label for>` pointing at {@link inputId}, which it carries
   * itself. A group of buttons (`role="radiogroup"` / `role="group"`) has no element carrying
   * that id, so it names itself the other way round — `aria-labelledby` pointing at the label —
   * and the reference has to land on the element holding the prompt text. Pointing it at
   * `inputId()` instead left every grouped question unnamed to a screen reader (#117).
   */
  protected readonly labelId = computed(() => `${this.inputId()}-label`);
  /** How the header labels this question: `<label for>`, a named group, or a fieldset legend. */
  protected readonly shape = computed(() => questionShape(this.question().type));

  /**
   * The id of the question's outer container — where focus lands when the control cannot take it.
   *
   * A renderer moving focus to the question that failed validation asks the DOM for
   * {@link inputId}, and only the native branches bind that id on an element. A group of buttons
   * binds it nowhere, and neither do Ranking, Matrix, Doodle or the composites, so the lookup
   * found nothing for thirteen of the twenty-five types and focus stayed on the Next button —
   * the same fact as #117, one layer up: the id names a control a grouped question does not have.
   * This container always renders, so there is always somewhere to land.
   */
  protected readonly focusTargetId = computed(() => `${this.inputId()}-question`);

  /**
   * The A/B/C badge for the option at this position.
   *
   * Position, never the label or the value: the badge is a way to refer to a choice out loud
   * ("pick C"), so it has to agree with what the author sees in the builder, and both sides read
   * the options in the same published order.
   */
  protected letterAt(index: number): string {
    return optionLetter(index);
  }
  protected readonly errorId = computed(() => `${this.inputId()}-error`);
  protected readonly statusId = computed(() => `${this.inputId()}-status`);
  protected readonly failureId = computed(() => `${this.inputId()}-failure`);

  /**
   * Whether the file control's status line currently says anything.
   *
   * Read by the input's `aria-describedby`, because that line is the ONLY place the attached
   * file is named: a re-created file input reports "No file chosen" no matter what is stored, so
   * a screen-reader user who is not pointed at the status is never told their answer exists.
   * `aria-live` does not cover it — the text is already on the page when the control is
   * rendered, and a live region announces changes, not what was there on arrival.
   */
  protected readonly hasFileStatus = computed(
    () =>
      this.question().type === 'FileUpload' &&
      (this.uploadStatus() === 'uploading' || this.uploadStatus() === 'done' || this.answerRecorded()),
  );

  /** True when the failure is field-level, which is what decides where messages are rendered. */
  protected readonly hasPartErrors = computed(() => Object.keys(this.partErrors()).length > 0);

  protected partError(field: string): string | null {
    return this.partErrors()[field] ?? null;
  }

  protected partErrorId(field: string): string {
    return `${this.inputId()}-${field}-error`;
  }

  /** One address field's description: the question's help, then why the field is invalid. */
  protected compositeDescribedBy(field: string): string | null {
    return compositeFieldDescribedBy({
      helpId: this.question().helpText ? this.helpId() : null,
      fieldErrorId: this.partError(field) ? this.partErrorId(field) : null,
      groupErrorId: this.errorMessage() ? this.errorId() : null,
      hasPartErrors: this.hasPartErrors(),
    });
  }

  /**
   * Whether to mark ONE sub-field as invalid.
   *
   * Red is the signal that says "look here", and it only works while it is scarce: a composite
   * that reddens all five inputs because the email is malformed makes the respondent hunt for
   * the one that matters. So a sub-field is marked when it has its own error — and when the
   * failure is group-level (no per-field errors) the whole group is marked, because then every
   * field really is implicated.
   */
  protected compositeInvalid(field: string): boolean {
    return this.hasPartErrors() ? !!this.partErrors()[field] : !!this.errorMessage();
  }
  protected readonly helpId = computed(() => `${this.inputId()}-help`);
  protected readonly describedBy = computed(() => {
    const ids: string[] = [];
    if (this.question().helpText) {
      ids.push(this.helpId());
    }
    if (this.errorMessage()) {
      ids.push(this.errorId());
    }
    if (this.hasFileStatus()) {
      ids.push(this.statusId());
    }
    // `aria-invalid` says the file input is wrong; this says why. Only upload questions ever hold
    // a failure, and of those only the file input reads this list.
    if (this.uploadFailure()) {
      ids.push(this.failureId());
    }
    return ids.length ? ids.join(' ') : null;
  });

  protected readonly inputType = computed(() => inputTypeFor(this.question().type));
  protected readonly inputMode = computed(() => inputModeFor(this.question().type));
  protected readonly autocomplete = computed(() => autocompleteFor(this.question().type, this.question().prompt));

  protected readonly textValue = computed(() => {
    const v = this.value();
    return typeof v === 'string' || typeof v === 'number' ? String(v) : '';
  });

  protected readonly selectedValues = computed<string[]>(() => {
    const v = this.value();
    if (Array.isArray(v)) {
      return v.map((x) => String(x));
    }
    return [];
  });

  // Both scales come from the shared contract, for the reason `opinionScaleBounds` already
  // carries: derived twice, they drift, and the respondent is told that the number they were
  // just shown and allowed to click is out of range. The second reader is now the condition
  // editor, which offers exactly these points as a rule's comparison value — a rule naming a
  // sixth star on a five-star question can never fire, and neither screen would say why.
  /** Rating scale max — the author's `settings.max`, or the shared default. */
  protected readonly ratingMax = computed(() => ratingScaleMax(this.question().settings));
  protected readonly ratingScale = computed(
    () => numericScalePoints('Rating', this.question().settings) ?? [],
  );
  /** NPS is 0–10 by definition, not by configuration. */
  protected readonly npsScale = numericScalePoints('NPS') ?? [];

  protected readonly placeholder = computed(() => {
    const raw = this.question().settings?.['placeholder'];
    return typeof raw === 'string' ? raw : '';
  });
  protected readonly textRows = computed(() => {
    const raw = this.question().settings?.['rows'];
    return typeof raw === 'number' && raw > 0 ? raw : 4;
  });
  protected readonly fileAccept = computed(() => {
    const raw = this.question().settings?.['accept'];
    return typeof raw === 'string' ? raw : '';
  });

  protected readonly numericValue = computed(() => {
    const v = this.value();
    return typeof v === 'number' ? v : null;
  });
  protected readonly booleanValue = computed(() => {
    const v = this.value();
    return typeof v === 'boolean' ? v : null;
  });

  /** False only for `Statement`, which renders as content instead of as a control. */
  protected readonly isAnswerable = computed(() => isAnswerableQuestionType(this.question().type));

  // --- OpinionScale --------------------------------------------------------
  //
  // Distinct from Rating (stars, always 1..N) in the two ways that matter to a respondent: it
  // can start at 0, and it carries a word at each end so "7" means something. Both are settings
  // rather than new columns, which is what `PublishedFormQuestion.settings` is for.

  // Bounds come from the shared contract, not from a second copy here: the server now REJECTS an
  // OpinionScale answer outside them, so a local default that disagreed would render a point the
  // respondent can click and the submit then refuses.
  protected readonly scaleMin = computed(() => opinionScaleBounds(this.question().settings).min);
  protected readonly scaleMax = computed(() => opinionScaleBounds(this.question().settings).max);
  protected readonly scalePoints = computed(() => {
    const min = this.scaleMin();
    return Array.from({ length: this.scaleMax() - min + 1 }, (_, i) => min + i);
  });
  protected readonly scaleLabelMin = computed(() => this.settingText('labelMin'));
  protected readonly scaleLabelMax = computed(() => this.settingText('labelMax'));

  // --- Legal ---------------------------------------------------------------

  /** The terms a `Legal` question asks the respondent to accept. */
  protected readonly legalTerms = computed(() => this.settingText('terms'));

  // --- Composites (Address / ContactInfo) ----------------------------------

  /**
   * The sub-field names for a composite question, or `[]` for every other type.
   *
   * Only ever iterated from inside the `@case ('Address')` / `@case ('ContactInfo')` branch of the
   * template, so the empty case used to be unreachable and this fell back to `CONTACT_INFO_FIELDS`
   * unconditionally for anything that was not `'Address'`. {@link syncFromDom} (#268) is the first
   * caller that reads this for EVERY question type, and treating a ShortText as a five-field
   * composite because it "wasn't Address" would have made this component lie about its own type.
   */
  protected readonly compositeFields = computed<readonly string[]>(() => {
    switch (this.question().type) {
      case 'Address':
        return ADDRESS_FIELDS;
      case 'ContactInfo':
        return CONTACT_INFO_FIELDS;
      default:
        return [];
    }
  });

  /** The composite answer as a flat string map, ignoring anything that is not a string. */
  protected readonly compositeValue = computed<Record<string, string>>(() => {
    const v = this.value();
    if (v === null || v === undefined || typeof v !== 'object' || Array.isArray(v)) {
      return {};
    }
    const out: Record<string, string> = {};
    for (const [key, raw] of Object.entries(v)) {
      if (typeof raw === 'string') {
        out[key] = raw;
      }
    }
    return out;
  });

  protected compositeLabel(field: string): string {
    return compositeLabelFor(field);
  }
  protected compositeAutocomplete(field: string): string {
    return compositeAutocompleteFor(field);
  }
  protected compositeInputType(field: string): string {
    return compositeInputTypeFor(field);
  }
  protected compositePart(field: string): string {
    return this.compositeValue()[field] ?? '';
  }

  /**
   * A composite part fired `(input)`/`(change)` — re-read every part of THIS composite from the
   * DOM and commit the merged result (#268 fix-round-1 finding 1).
   *
   * The previous handler merged only the one field that fired onto `compositeValue()`, a
   * snapshot of the `value` input that only refreshes on the next change-detection pass. This
   * component is zoneless, so nothing schedules one between two DOM events firing in the same
   * task — and iOS AutoFill fills several ContactInfo/Address parts in exactly that shape, so each
   * fired `change` clobbered the parts the earlier ones had just written; only the last survived.
   * Reading every part straight off the DOM — the same read {@link syncFromDom} needs for the
   * same reason — has no snapshot to go stale, so both share this one command.
   */
  protected syncComposite(): void {
    const parts = readCompositeParts(this.compositeFields(), (field) =>
      this.textControl(`${this.inputId()}-${field}`)?.value,
    );
    this.emitComposite({ ...this.compositeValue(), ...parts });
  }

  /**
   * Emit a whole composite, unless it equals the one already held.
   *
   * The equality check exists for the same reason as {@link emitIfChanged}: composite inputs also
   * bind both `(input)` and `(change)` (#268), so re-emitting the unchanged value on blur must not
   * look like an edit. `compositeAnswer`/`sameAnswer` carry the actual decisions (blank-part
   * dropping, key-order-independent equality) — see `control-answer.ts` for why they are tested
   * there rather than here.
   */
  private emitComposite(parts: Record<string, string>): void {
    const next = compositeAnswer(parts) ?? {};
    if (sameAnswer(next, this.compositeValue())) {
      return;
    }
    this.valueChange.emit(Object.keys(next).length > 0 ? next : null);
  }

  // --- Ranking -------------------------------------------------------------

  /**
   * Options in their current ranked order.
   *
   * Unranked options keep their authored position at the end, so an untouched Ranking still
   * renders a sensible list while its ANSWER stays null — which is what lets `isRequired` mean
   * "you must actually rank these" rather than being satisfied by the default order.
   */
  protected readonly rankedOptions = computed<PublishedFormQuestionOption[]>(() => {
    const remaining = new Map(this.question().options.map((o) => [o.value, o]));
    const ordered: PublishedFormQuestionOption[] = [];
    for (const value of this.selectedValues()) {
      const option = remaining.get(value);
      if (option) {
        ordered.push(option);
        remaining.delete(value);
      }
    }
    for (const option of this.question().options) {
      if (remaining.has(option.value)) {
        ordered.push(option);
      }
    }
    return ordered;
  });

  /** Move one option up (-1) or down (+1) the ranking, emitting the full new order. */
  /**
   * A dragged item was dropped. Distinct from {@link moveRank}: a button SWAPS with its
   * neighbour, a drag LIFTS an item out and puts it down, shifting everything in between.
   */
  protected onRankDrop(from: number, to: number): void {
    const options = this.rankedOptions();
    this.valueChange.emit(moveItem(options.map((o) => o.value), from, to));
    // No FLIP here: CDK has already animated the rows out of the way and the item into place.
    // Re-animating from the pre-drop layout would drag everything back and replay the move.
    this.announceRank(options[from], to, options.length);
  }

  protected moveRank(index: number, delta: number): void {
    const options = this.rankedOptions();
    const target = index + delta;
    if (target < 0 || target >= options.length) {
      return;
    }
    // Everything below is derived from `options`, read ONCE before the emit. Reading the signal
    // again afterwards would be a coin flip: the value travels out to the parent and back as an
    // input, so whether it has landed depends on change detection, and the two readers here
    // wanted opposite answers — the mark wants the row at the OLD index, the announcement wants
    // it at the NEW one. Same object, named once, no timing question.
    const moved = options[index];

    // Measure BEFORE emitting: once the list re-renders the old layout is gone, and knowing
    // where each row used to be is the whole of FLIP.
    const before = this.rankPositions();

    const order = options.map((o) => o.value);
    [order[index], order[target]] = [order[target], order[index]];
    this.valueChange.emit(order);

    this.movedRankId.set(moved.id);
    this.announceRank(moved, target, options.length);
    afterNextRender(() => this.playRankMotion(before, target), { injector: this.injector });
  }

  // --- Making a reorder visible --------------------------------------------
  //
  // See rank-motion.ts for why an instant swap reads as "the arrows do not work".

  private readonly rankList = viewChild<ElementRef<HTMLOListElement>>('rankList');
  private readonly injector = inject(Injector);
  private readonly destroyRef = inject(DestroyRef);

  /** The row the respondent just moved, marked so they can find it among the two that move. */
  protected readonly movedRankId = signal<string | null>(null);
  /** Spoken after a reorder; motion says nothing to a screen reader. */
  protected readonly rankLiveMessage = signal<string>('');
  private movedRankTimer: ReturnType<typeof setTimeout> | undefined;

  /** Current top of every row, keyed by option id. Empty before the list exists. */
  private rankPositions(): Map<string, number> {
    const positions = new Map<string, number>();
    for (const row of this.rankRows()) {
      const key = row.dataset['rankKey'];
      if (key) {
        positions.set(key, row.getBoundingClientRect().top);
      }
    }
    return positions;
  }

  private rankRows(): HTMLElement[] {
    const list = this.rankList()?.nativeElement;
    return list ? (Array.from(list.children) as HTMLElement[]) : [];
  }

  /**
   * Start each moved row at its old position and let it travel to the new one.
   *
   * Uses the Web Animations API rather than a transition on an inline transform: the element
   * already carries a `transform` transition for the drag states, and driving both from the
   * same property is how the two gestures would start fighting. `animate()` runs on its own
   * timeline, touches no inline style, and needs no cleanup.
   */
  private playRankMotion(before: ReadonlyMap<string, number>, landedAt: number): void {
    if (!prefersReducedMotion()) {
      const deltas = flipDeltas(before, this.rankPositions());
      for (const row of this.rankRows()) {
        const offset = deltas.get(row.dataset['rankKey'] ?? '');
        if (offset !== undefined) {
          row.animate(
            [{ transform: `translateY(${offset}px)` }, { transform: 'translateY(0)' }],
            { duration: RANK_TRAVEL_MS, easing: 'cubic-bezier(0.2, 0, 0, 1)' },
          );
        }
      }
    }
    this.clearMovedRankAfterPause();
    this.keepFocusOnMovedRow(landedAt);
  }

  /**
   * Hold focus on the row the respondent is moving.
   *
   * Angular moves the existing DOM node, so focus normally travels with it — except at the ends
   * of the list, where the button just pressed becomes `disabled` and the browser drops focus to
   * the body. A respondent pressing Up repeatedly would lose the keyboard at exactly the moment
   * they arrived at the top, which is the most likely thing for them to be doing.
   */
  private keepFocusOnMovedRow(landedAt: number): void {
    const row = this.rankRows()[landedAt];
    const active = typeof document === 'undefined' ? null : document.activeElement;
    if (!row || (active && active !== document.body)) {
      return;
    }
    const usable = Array.from(row.querySelectorAll<HTMLButtonElement>('button')).find(
      (b) => !b.disabled,
    );
    usable?.focus();
  }

  /** Drop the "you moved this" mark once it has been seen. Replaces any pending clear. */
  private clearMovedRankAfterPause(): void {
    clearTimeout(this.movedRankTimer);
    this.movedRankTimer = setTimeout(() => this.movedRankId.set(null), MOVED_MARK_MS);
    this.destroyRef.onDestroy(() => clearTimeout(this.movedRankTimer));
  }

  private announceRank(
    option: PublishedFormQuestionOption | undefined,
    index: number,
    total: number,
  ): void {
    if (option) {
      this.rankLiveMessage.set(rankAnnouncement(option.label, index, total));
    }
  }

  // --- Matrix --------------------------------------------------------------
  //
  // Rows and columns share the option list, discriminated by `matrixAxis`. An option with no
  // axis is a Row, which is what makes a Matrix authored before the axis existed — or by an
  // importer that does not set it — degrade to a plain list of rows rather than to nothing.

  protected readonly matrixRows = computed(() =>
    this.question().options.filter((o) => (o.matrixAxis ?? 'Row') === 'Row'),
  );
  protected readonly matrixColumns = computed(() =>
    this.question().options.filter((o) => o.matrixAxis === 'Column'),
  );
  /**
   * The rows a required Matrix still needs, by row value — asked of the shared contract, the same
   * one the submit check uses, so the rows marked here are the rows the server would refuse over.
   * Empty until the question's error is showing: a respondent who has not tried to continue yet is
   * not shown red rows.
   */
  protected readonly matrixMissing = computed(() =>
    this.errorMessage() ? new Set(missingMatrixRows(this.question(), this.value())) : new Set<string>(),
  );

  private readonly matrixValue = computed<Record<string, string>>(() => {
    const v = this.value();
    if (v === null || v === undefined || typeof v !== 'object' || Array.isArray(v)) {
      return {};
    }
    const out: Record<string, string> = {};
    for (const [row, picked] of Object.entries(v)) {
      if (typeof picked === 'string') {
        out[row] = picked;
      } else if (Array.isArray(picked) && typeof picked[0] === 'string') {
        // Tolerate the multi-select spelling: a form switched from multi to single after
        // collecting answers must still show what those respondents chose.
        out[row] = picked[0];
      }
    }
    return out;
  });

  /** The native radio group name for one matrix row: rows must not share a group. */
  protected matrixName(row: string): string {
    return `${this.inputId()}-row-${row}`;
  }

  protected isMatrixSelected(row: string, column: string): boolean {
    return this.matrixValue()[row] === column;
  }

  /**
   * Select one row's column. Rows are native radios, which fire `change` only when they become
   * checked, so a row cannot be cleared once answered — the same as every other radio question.
   */
  protected onMatrix(row: string, column: string): void {
    this.valueChange.emit({ ...this.matrixValue(), [row]: column });
  }

  // --- Doodle --------------------------------------------------------------

  /**
   * The pad's exports, wired to the upload store by the subject each one names (#333) — see
   * {@link doodleExportSink} for what each call does and why a retired reservation drops its file.
   *
   * The upload is stored against the subject the capture names, never `this.question()`: the pad
   * calls this after an await, often after this component is destroyed or, in OneQuestion mode,
   * re-pointed at the next Doodle question. It reaches only the store and the uploader, which are
   * widget-level and outlive this component.
   */
  protected readonly doodleExports: DoodleExportSink<UploadToken> = doodleExportSink(
    this.uploads,
    async (capture) => {
      await this.uploadFile(capture.file, capture.subject);
    },
  );

  protected onDoodleCleared(): void {
    // `clear` also retires the running upload. Without that, a respondent who draws, dislikes it
    // and taps Clear gets the discarded drawing back a moment later: the in-flight upload
    // resolves and emits its fileId over the null, leaving a stored drawing beside an empty pad
    // that reads "Draw here."
    this.uploads.clear(this.question().id);
    this.valueChange.emit(null);
  }

  /** The pen this doodle question draws with, validated on the way out of the open settings blob. */
  protected readonly pen = computed(() => doodlePen(this.question().settings));

  // --- TimePoll ("Find a Time") --------------------------------------------

  protected readonly timePollConfig = computed(() =>
    this.question().type === 'TimePoll'
      ? NormalizeTimePollQuestionSettings(this.question().settings as Record<string, unknown> | undefined)
      : null,
  );

  protected readonly timePollViewMode = signal<TimePollViewMode>('list');

  protected setTimePollViewMode(mode: TimePollViewMode): void {
    this.timePollViewMode.set(mode);
  }

  protected timePollSlotHeader(slot: TimePollSlot): TimePollSlotHeaderParts {
    return FormatTimePollSlotParts(slot, this.timePollConfig()?.OrganizerTimeZone ?? 'UTC');
  }

  protected readonly timePollVotes = computed<Record<string, TimePollVoteChoice>>(() => {
    const parsed = ParseTimePollAnswerToBallot(this.value(), this.timePollConfig()?.OrganizerTimeZone ?? 'UTC');
    return parsed?.Votes ?? {};
  });

  protected timePollChoiceOf(slotId: string): TimePollVoteChoice | '' {
    return this.timePollVotes()[slotId] ?? '';
  }

  protected onTimePollVote(slotId: string, choice: TimePollVoteChoice): void {
    const config = this.timePollConfig();
    if (choice === 'IfNeeded' && config && !config.AllowIfNeeded) {
      return;
    }
    const nextVotes: Record<string, TimePollVoteChoice> = { ...this.timePollVotes(), [slotId]: choice };
    const resolvedTz =
      (typeof Intl !== 'undefined' && Intl.DateTimeFormat().resolvedOptions().timeZone) ||
      config?.OrganizerTimeZone ||
      'UTC';
    // Emit strictly timezone + slot votes; private calendar overlay data is never placed in answers.
    this.valueChange.emit({
      RespondentTimeZone: resolvedTz,
      Votes: nextVotes,
    } as unknown as AnswerValue);
  }

  /** Read a string setting off the question, or '' when unset or the wrong type. */
  private settingText(key: string): string {
    const raw = this.question().settings?.[key];
    return typeof raw === 'string' ? raw : '';
  }

  /**
   * Re-read this question's text controls and commit what differs from the model.
   *
   * The renderers call this before Next/Submit validates (#268). `(input)`/`(change)` cover every
   * autofill path we can observe, but iOS Safari's contact AutoFill is closed source, and a value a
   * respondent can SEE being judged "required" is the one failure this form cannot explain to them.
   * Only text-style controls are read: every other control's DOM state is written FROM the model and
   * has no value a browser could fill.
   */
  syncFromDom(): void {
    if (this.compositeFields().length > 0) {
      this.syncComposite();
      return;
    }
    const el = this.textControl(this.inputId());
    if (!el) {
      return;
    }
    if (el instanceof HTMLInputElement && el.type === 'number') {
      this.onNumber(el.value);
    } else {
      this.onText(el.value);
    }
  }

  /** The text-style control with this id inside THIS question, or null. */
  private textControl(id: string): HTMLInputElement | HTMLTextAreaElement | null {
    const el = this.host.nativeElement.querySelector(`#${CSS.escape(id)}`);
    const isText =
      (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) && el.classList.contains('mjf-input');
    return isText ? el : null;
  }

  protected onText(raw: string): void {
    this.emitIfChanged(scalarAnswer(raw, 'text'));
  }

  protected onNumber(raw: string): void {
    this.emitIfChanged(scalarAnswer(raw, 'number'));
  }

  /**
   * Emit a scalar answer unless it is the one already held.
   *
   * Text controls bind both `(input)` and `(change)` (#268), so a typed value arrives twice — once
   * per keystroke and again on blur. The second is not an edit and must not look like one.
   */
  private emitIfChanged(next: string | number | null): void {
    if (sameAnswer(next, this.scalarValue())) {
      return;
    }
    this.valueChange.emit(next);
  }

  /** The model's current value, narrowed to what a scalar text-style control could hold. */
  private scalarValue(): string | number | null {
    const v = this.value();
    return typeof v === 'string' || typeof v === 'number' ? v : null;
  }

  protected onSingleChoice(value: string): void {
    this.valueChange.emit(value);
  }

  protected onMultiToggle(value: string): void {
    const current = new Set(this.selectedValues());
    if (current.has(value)) {
      current.delete(value);
    } else {
      current.add(value);
    }
    const next = [...current];
    this.valueChange.emit(next.length ? next : null);
  }

  protected isSelected(value: string): boolean {
    return this.selectedValues().includes(value);
  }

  protected onRating(score: number): void {
    this.valueChange.emit(this.numericValue() === score ? null : score);
  }

  protected onYesNo(value: boolean): void {
    this.valueChange.emit(this.booleanValue() === value ? null : value);
  }

  protected async onFile(input: HTMLInputElement): Promise<void> {
    const file = input.files?.[0] ?? null;
    if (!file) {
      // Cleared the picker — the store drops the upload state AND the answer together.
      this.uploads.clear(this.question().id);
      return;
    }
    // A picker's `change` fires with the view as rendered, so the current question IS the one
    // the respondent chose the file for. Only the pad's export outlives its gesture.
    await this.uploadFile(file, this.question().id);
  }

  /**
   * "Try again" after the store's retries are spent: run the same file through the same call.
   *
   * The store kept both, keyed by this question, so there is nothing for this recycled instance
   * to remember.
   */
  protected retryUpload(): Promise<void> {
    const restarted = this.uploads.restart(this.question().id);
    this.focusQuestion();
    return restarted;
  }

  /** "Choose again" on a drawing: the pad's own Clear, so the upload clears through `cleared`. */
  protected chooseDrawingAgain(pad: DoodlePadComponent): void {
    pad.clear();
    this.focusQuestion();
  }

  /**
   * Put focus on this question's container.
   *
   * For a failure link that takes itself away: once the failure clears, the button that had focus
   * is gone, and the file input cannot take it while the restarted upload has it disabled. Left
   * alone, focus falls to the page and a keyboard or screen-reader user starts over from the top.
   * The container always renders and has `tabindex="-1"`, so it can always take it.
   */
  private focusQuestion(): void {
    this.host.nativeElement.querySelector<HTMLElement>(`#${CSS.escape(this.focusTargetId())}`)?.focus();
  }

  /**
   * "Choose again" after the server refused the file: start the question over at the picker.
   *
   * The value is reset because a file input fires `change` only when its selection changes, so
   * a respondent who picks the same path again (say, after shrinking the file on disk) would
   * otherwise get no response at all. Focus goes to the picker because the link that had it is
   * gone once the failure clears.
   */
  protected chooseAgain(input: HTMLInputElement): void {
    this.uploads.clear(this.question().id);
    input.value = '';
    input.focus();
  }

  /**
   * Upload one file to the anonymous `/forms/upload` endpoint, through the store.
   *
   * The store runs the call, retries a bad moment, and commits the answer under the question id
   * the upload was started for. The result does NOT travel back through `valueChange`, and that
   * is the whole point: an output is routed by the view — `(valueChange)="onValueChange(q,
   * $event)"` writes to whichever question the template is bound to when it fires — which after
   * an `await` is no longer reliably the question the upload was for. See the store's `succeed`
   * for the two ways that went wrong.
   *
   * The slug and response id are read here, once, for the same reason: a retry runs up to a
   * minute later, when this instance may be rendering another question.
   */
  private uploadFile(file: File, questionId: string): Promise<void> {
    const slug = this.distributionSlug();
    const responseId = this.responseId() || undefined;
    return this.uploads.upload(questionId, file, (onProgress) =>
      this.uploader.upload(file, slug, questionId, onProgress, responseId),
    );
  }
}
