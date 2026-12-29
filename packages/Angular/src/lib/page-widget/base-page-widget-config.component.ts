/**
 * The contract MJ Pages' Page Composer uses to host a widget's configuration panel.
 *
 * WHY IT IS DECLARED HERE. MJ core defines `BasePageWidgetConfigComponent` in `@memberjunction/ng-pages`,
 * which is not a dependency of this package and must not become one: Forms installs onto hosts that do
 * not run Web Studio, and the family's dependency model (`.github/scripts/check-dependency-model.mjs`)
 * forbids pulling an optional host surface in as a hard dependency. So this file declares the same
 * contract — same class name, same inputs and output — and stamps the name onto the constructor.
 *
 * WHY THE STAMP MATTERS. The Page Composer resolves a widget's `ConfigDriverClass` through ClassFactory,
 * whose registrations are keyed by the BASE class's name. Under production minification the class name
 * becomes `e` or `Wt`, and the registration below would land under that instead of the name the
 * composer asks for. `StampClassName` pins the unminified name on the constructor, which is what
 * ClassFactory reads first — so a registration against this class is found by a lookup against core's.
 */
import { Directive, EventEmitter, Input, Output } from '@angular/core';
import type { IRunViewProvider } from '@memberjunction/core';
import { StampClassName } from '@memberjunction/global';

/** A JSON scalar, as stored in a page block's props. */
export type PageWidgetJsonPrimitive = string | number | boolean | null;

/** Any JSON value a page block's props may hold. */
export type PageWidgetJsonValue = PageWidgetJsonPrimitive | PageWidgetJsonValue[] | PageWidgetJsonObject;

/** A page block's props: a JSON object. */
export interface PageWidgetJsonObject {
  [key: string]: PageWidgetJsonValue;
}

/** How the embedded form is sized. Mirrors the `HeightMode` enum in the widget type's `PropsSchemaJSON`. */
export type MJFormsPageWidgetHeightMode = 'auto' | 'compact' | 'tall';

/** The props the `mj-forms-embed` widget understands, read out of a block's {@link PageWidgetJsonObject}. */
export interface MJFormsPageWidgetProps {
  FormID: string;
  FormSlug: string;
  Headline: string;
  Subheadline: string;
  HeightMode: MJFormsPageWidgetHeightMode;
  /** Present only when an author set it; the picker never invents one. */
  ApiBaseUrl?: string;
}

/**
 * Base class for a Page Widget Type's configuration panel. The composer binds {@link Props} and
 * {@link Provider}, toggles {@link Readonly}, and listens for {@link PropsChange}, which carries the
 * block's COMPLETE next props — not a patch.
 */
@Directive()
export abstract class BasePageWidgetConfigComponent {
  /** The block's current props. */
  @Input() Props: PageWidgetJsonObject = {};
  /** The provider the composer is connected through; `null` means the default provider. */
  @Input() Provider: IRunViewProvider | null = null;
  /** When true the panel shows the configuration but must not change it. */
  @Input() Readonly = false;
  /** Emits the block's complete next props. */
  @Output() PropsChange = new EventEmitter<PageWidgetJsonObject>();
}
StampClassName(BasePageWidgetConfigComponent, 'BasePageWidgetConfigComponent');
