import type { IMetadataProvider, IRunViewProvider } from '@memberjunction/core';
import type { WidgetSettingsSchema, WidgetSurface } from '@memberjunction/interactive-component-types';
import { BuildWidgetDiscoveryFromCompiledClass } from '@memberjunction/ng-dashboard-viewer';
import type { FormsWidgetDiscoveryMetadata } from './forms-overview-widget.component';

/** Input options for constructing a standard Forms pluggable widget discovery descriptor. */
export interface BuildFormsWidgetDiscoveryOptions {
  readonly className: string;
  readonly name: string;
  readonly title: string;
  readonly description: string;
  readonly icon: string;
  readonly supportedSurfaces: readonly WidgetSurface[];
  readonly defaultColSpan: number;
  readonly defaultRowSpan: number;
  readonly settingsSchema: WidgetSettingsSchema;
}

/**
 * Builds a complete {@link FormsWidgetDiscoveryMetadata} descriptor satisfying both
 * MJ Core's `WidgetDiscoveryMetadata` and the pluggable widget catalog contract.
 */
export function BuildFormsWidgetDiscovery(
  options: BuildFormsWidgetDiscoveryOptions,
): FormsWidgetDiscoveryMetadata {
  const base = BuildWidgetDiscoveryFromCompiledClass(options.className, {
    Name: options.name,
    Title: options.title,
    Description: options.description,
    Icon: options.icon,
    SupportedSurfaces: options.supportedSurfaces,
    DefaultSizeClass: 'md',
    DefaultColSpan: options.defaultColSpan,
    DefaultRowSpan: options.defaultRowSpan,
    Properties: [],
    SettingsSchema: options.settingsSchema,
  });

  return {
    ...base,
    id: options.className,
    title: options.title,
    description: options.description,
    category: 'Forms',
    icon: options.icon,
    kind: 'compiled-angular',
    classRegistrationKey: options.className,
    supportedSurfaces: options.supportedSurfaces,
    defaultSpan: {
      colSpan: options.defaultColSpan,
      rowSpan: options.defaultRowSpan,
    },
    sourceApp: 'mj-bizapps-forms',
  };
}

/** Checks whether the current user can read `entityName` through `provider`. */
export function canReadFormsEntity(provider: IMetadataProvider, entityName: string): boolean {
  const entity = provider.EntityByName(entityName);
  if (!entity) {
    return false;
  }
  if (provider.CurrentUser && typeof entity.GetUserPermisions === 'function') {
    return entity.GetUserPermisions(provider.CurrentUser)?.CanRead !== false;
  }
  return true;
}

/** Type guard for metadata providers exposing batched `RunViews`. */
export function hasRunViews(
  provider: IMetadataProvider,
): provider is IMetadataProvider & Pick<IRunViewProvider, 'RunViews'> {
  return 'RunViews' in provider && typeof provider.RunViews === 'function';
}

/**
 * Normalizes a numeric `maxRows` placement setting to a safe integer inside `[min, max]`,
 * falling back to `fallback` when unset or non-finite.
 */
export function clampWidgetMaxRows(value: unknown, fallback: number, min = 1, max = 20): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return fallback;
  }
  const rounded = Math.trunc(value);
  if (rounded < min) {
    return min;
  }
  if (rounded > max) {
    return max;
  }
  return rounded;
}

/**
 * Shared token-compliant layout shell CSS for compiled Forms dashboard widgets.
 * Uses only semantic `--mj-*` and `--mjf-*` tokens on the 4px spacing scale.
 */
export const FORMS_WIDGET_SHELL_CSS = /* css */ `
:host {
  display: block;
  height: 100%;
  min-width: 0;
  font-family: var(--mj-font-family);
}

.fwt-card {
  height: 100%;
  box-sizing: border-box;
}

.fwt-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--mjf-gap-sm);
  width: 100%;
}

.fwt-title-group {
  display: flex;
  align-items: center;
  gap: var(--mjf-gap-sm);
  min-width: 0;
}

.fwt-title-icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 32px;
  height: 32px;
  flex: none;
  border-radius: var(--mjf-radius-sm);
  background: color-mix(in srgb, var(--mj-brand-primary) 12%, var(--mj-bg-surface));
  color: var(--mj-brand-primary);
  font-size: var(--mjf-icon);
}

.fwt-title-text {
  display: flex;
  flex-direction: column;
  gap: var(--mjf-gap-xs);
  min-width: 0;
}

.fwt-title {
  margin: 0;
  font-size: var(--mjf-section);
  font-weight: 600;
  color: var(--mj-text-primary);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.fwt-subtitle {
  margin: 0;
  font-size: var(--mjf-label);
  color: var(--mj-text-muted);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.fwt-header-actions {
  display: flex;
  align-items: center;
  gap: var(--mjf-gap-xs);
  flex: none;
}

.fwt-state {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--mjf-gap-sm);
  padding: var(--mjf-gap-md);
  border-radius: var(--mjf-radius-sm);
  background: var(--mj-bg-surface-sunken);
  color: var(--mj-text-secondary);
  font-size: var(--mjf-meta);
}

.fwt-state--error {
  border: 1px solid var(--mj-status-error-border);
  background: var(--mj-status-error-bg);
  color: var(--mj-status-error-text);
}

.fwt-state-lead {
  display: flex;
  align-items: center;
  gap: var(--mjf-gap-sm);
  min-width: 0;
}

.fwt-picker {
  display: flex;
  align-items: center;
  gap: var(--mjf-gap-sm);
  margin-bottom: var(--mjf-gap-md);
}

.fwt-picker-label {
  font-size: var(--mjf-label);
  font-weight: 600;
  color: var(--mj-text-muted);
  white-space: nowrap;
}

.fwt-picker-select {
  min-height: 32px;
  padding: var(--mjf-gap-xs) var(--mjf-gap-sm);
  font-size: var(--mjf-meta);
}

.fwt-list {
  display: flex;
  flex-direction: column;
  margin: 0;
  padding: 0;
  list-style: none;
}

.fwt-list-item + .fwt-list-item {
  border-top: 1px solid var(--mjf-rule);
}

.fwt-row-btn {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--mjf-gap-sm);
  width: 100%;
  min-height: 44px;
  padding: var(--mjf-gap-sm) var(--mjf-gap-xs);
  border: none;
  border-radius: var(--mjf-radius-sm);
  background: transparent;
  color: var(--mj-text-primary);
  font: inherit;
  text-align: left;
  cursor: pointer;
  transition: background var(--mjf-ease);
}

.fwt-row-btn:hover {
  background: var(--mj-bg-surface-hover);
}

.fwt-row-btn:focus-visible {
  outline: 2px solid var(--mjf-focus-ring);
  outline-offset: -2px;
}

.fwt-row-main {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
  flex: 1 1 auto;
}

.fwt-row-title {
  font-size: var(--mjf-meta);
  font-weight: 600;
  color: var(--mj-text-primary);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.fwt-row-meta {
  font-size: var(--mjf-label);
  color: var(--mj-text-muted);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.fwt-row-trailing {
  display: flex;
  align-items: center;
  gap: var(--mjf-gap-sm);
  flex: none;
}

.fwt-row-count {
  font-size: var(--mjf-meta);
  font-weight: 600;
  color: var(--mj-text-primary);
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}

.fwt-footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--mjf-gap-sm);
  width: 100%;
}

.fwt-footer-meta {
  font-size: var(--mjf-label);
  color: var(--mj-text-muted);
}

.fwt-section-divider {
  margin: var(--mjf-gap-md) 0 var(--mjf-gap-sm);
  padding-top: var(--mjf-gap-sm);
  border-top: 1px solid var(--mjf-rule);
}
`;
