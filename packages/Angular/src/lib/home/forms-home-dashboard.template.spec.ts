/**
 * SOURCE-TEXT CHECK of the Forms home template & component — asserts that bindings, MJ UI
 * Primitives composition, design-token compliance, and keyboard/accessibility invariants
 * remain intact.
 *
 * History: the row used to be an `<article role="button">` whose `(keydown.enter)` / `(keydown.space)`
 * opened the form, so every button nested in it had to stop those keys (review of PR #348: Enter on
 * the Archive icon opened the builder and the archive confirm was unreachable by keyboard). The UI
 * audit (F05) removed the cause: the row is no longer a button, so a key pressed on the Archive icon
 * or in the confirm can only reach that control. These checks pin that the cause stays removed
 * alongside the Wave S6 MJ UI Primitives adoption.
 */
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const here = dirname(fileURLToPath(import.meta.url));
const template = readFileSync(resolve(here, 'forms-home-dashboard.component.html'), 'utf8');
const componentSource = readFileSync(resolve(here, 'forms-home-dashboard.component.ts'), 'utf8');
const stylesSource = readFileSync(resolve(here, 'forms-home-dashboard.styles.ts'), 'utf8');

/** The opening tag of the first element carrying `marker`, attributes included. */
function openingTagWith(marker: string): string {
  const at = template.indexOf(marker);
  expect(at, `no ${marker} in the template`).toBeGreaterThan(-1);
  const start = template.lastIndexOf('<', at);
  return template.slice(start, template.indexOf('>', at) + 1);
}

describe('Forms home template (source-text check)', () => {
  it('the row listens to no keys, so a key on a control inside it cannot open the form', () => {
    const row = openingTagWith('class="mjf-row"');
    expect(row).not.toContain('(keydown');
    expect(row).toContain('(mjfRowActivate)="openForm(row)"');
  });

  it('the Archive/Restore icon is a plain button again: no stops needed', () => {
    const trigger = openingTagWith('#archiveTrigger');
    expect(trigger).toContain('(click)="requestArchive(row)"');
    expect(trigger).not.toContain('stopPropagation');
  });

  it('Escape still cancels the inline archive confirm', () => {
    expect(openingTagWith('class="home-confirm"')).toContain('(keydown.escape)="cancelArchive($event)"');
  });

  it('the top banner shows bannerMessage, the getter that knows when the failed card is already telling', () => {
    expect(template).toContain('@if (bannerMessage; as message)');
    expect(template).not.toContain('errorMessage !== listLoadError');
  });

  it('composes MJ UI Primitives with verified PascalCase inputs and named slot directives', () => {
    for (const tag of ['<mj-surface', '<mj-stat-tile', '<mj-card', '<mj-badge', '<mj-row', '<mj-icon']) {
      expect(template).toContain(tag);
    }
    for (const slot of [
      'mjSurfaceHeader',
      'mjSurfaceBody',
      'mjSurfaceFooter',
      'mjCardHeader',
      'mjCardBody',
      'mjCardFooter',
      'mjRowLeading',
      'mjRowContent',
      'mjRowTrailing',
    ]) {
      expect(template).toContain(slot);
    }
    for (const input of ['Level=', 'Elevation=', 'Padding=', 'Radius=', 'Tone=', 'Label=', '[Value]=', 'Variant=', 'Size=', 'Density=', '[Decorative]="true"']) {
      expect(template).toContain(input);
    }
  });

  it('does not place role="alert" directly on <mj-card> where host [attr.role] could clear it', () => {
    const alertCards = [...template.matchAll(/<mj-card[^>]*>/g)].map((m) => m[0]);
    for (const cardTag of alertCards) {
      expect(cardTag).not.toContain('role="alert"');
    }
    expect(template).toContain('<div role="alert">');
  });

  it('maintains strict TypeScript and design-token hygiene in component and styles', () => {
    expect(componentSource).toContain("from '@memberjunction/ui-primitives-core/angular'");
    expect(componentSource).not.toMatch(/:\s*any\b|\bas\s+any\b|<any>|localStorage|sessionStorage/);
    expect(stylesSource).not.toMatch(/#[0-9a-fA-F]{3,8}\b|\brgba?\(|\bhsla?\(/);
  });
});
