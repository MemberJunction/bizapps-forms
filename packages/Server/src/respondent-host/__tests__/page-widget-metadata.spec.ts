/**
 * The `mj-forms-embed` Page Widget Type record (`metadata/page-widget-types/`), checked against the
 * code that serves and configures it. The record is declarative metadata that only reaches a host
 * through the release's consolidated Metadata_Sync, so a typo here ships silently; this is the one
 * place its contents meet the route and the class key they name.
 */
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

import { PAGE_ISLAND_ROUTE } from '../page-island';

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../../../../..');

/** One `BlockPropSchema` entry as MJ Pages' `@memberjunction/public-pages-core` defines it. */
interface PropSchema {
  Kind: 'string' | 'text' | 'enum' | 'url';
  Label: string;
  Description: string;
  Required?: boolean;
  MaxLength?: number;
  EnumValues?: string[];
  Default?: string;
}

interface WidgetTypeRecord {
  fields: Record<string, string>;
  primaryKey: { ID: string };
}

function readJson<T>(relativePath: string): T {
  return JSON.parse(readFileSync(resolve(REPO_ROOT, relativePath), 'utf8')) as T;
}

const records = readJson<WidgetTypeRecord[]>('metadata/page-widget-types/.mj-forms-widget.json');
const record = records[0];
const UUID = /^[0-9A-F]{8}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{12}$/i;

describe('metadata/page-widget-types — sync wiring', () => {
  it('is pushed by the root sync config', () => {
    const root = readJson<{ directoryOrder: string[] }>('metadata/.mj-sync.json');
    expect(root.directoryOrder).toContain('page-widget-types');
  });

  it('targets MJ: Page Widget Types and pulls only this widget', () => {
    const local = readJson<{ entity: string; filePattern: string; pull: { filter: string } }>('metadata/page-widget-types/.mj-sync.json');
    expect(local.entity).toBe('MJ: Page Widget Types');
    expect(local.filePattern).toBe('**/.*.json');
    expect(local.pull.filter).toBe("Code IN ('mj-forms-embed')");
  });

  it('declares exactly one record, with its fixed UUID and no sync block', () => {
    expect(records).toHaveLength(1);
    expect(record.primaryKey.ID).toMatch(UUID);
    expect(record.primaryKey.ID).toBe('E2ED890D-2187-49FF-8359-300A777E41C6');
    // Seeding is release work: a feature PR ships declarative JSON only (CLAUDE.md → Migrations).
    expect('sync' in record).toBe(false);
  });
});

describe('metadata/page-widget-types — the record matches the code it names', () => {
  it.each([
    ['Code', 'mj-forms-embed'],
    ['IslandScriptPath', PAGE_ISLAND_ROUTE],
    ['ConfigDriverClass', 'MJFormsPageWidgetConfig'],
    ['ConversionEventType', 'Form Submit'],
    ['CustomElementTag', 'mj-form'],
    ['IslandKind', 'form'],
    ['Category', 'embed'],
    ['PackageName', '@mj-biz-apps/forms-ng'],
    ['Status', 'Active'],
  ])('%s is %s', (field, value) => {
    expect(record.fields[field]).toBe(value);
  });

  it('names the package that actually ships the config class', () => {
    const pkg = readJson<{ name: string }>('packages/Angular/package.json');
    expect(record.fields.PackageName).toBe(pkg.name);
  });
});

describe('metadata/page-widget-types — props', () => {
  const schema = JSON.parse(record.fields.PropsSchemaJSON) as Record<string, PropSchema>;
  const defaults = JSON.parse(record.fields.DefaultPropsJSON) as Record<string, string>;

  it('declares every prop the island and the picker read, and nothing else', () => {
    expect(Object.keys(schema).sort()).toEqual(['ApiBaseUrl', 'FormID', 'FormSlug', 'Headline', 'HeightMode', 'Subheadline']);
  });

  it('requires the slug — the one prop the island cannot render without', () => {
    expect(schema.FormSlug).toMatchObject({ Kind: 'string', Required: true, MaxLength: 128 });
    expect(Object.entries(schema).filter(([, p]) => p.Required === true).map(([k]) => k)).toEqual(['FormSlug']);
  });

  it.each([
    ['FormID', 'string', 64],
    ['Headline', 'string', 200],
    ['Subheadline', 'text', 600],
  ])('%s is an optional %s of at most %i characters', (name, kind, max) => {
    expect(schema[name]).toMatchObject({ Kind: kind, Required: false, MaxLength: max });
  });

  it('offers the three height modes the island sizes, defaulting to auto', () => {
    expect(schema.HeightMode).toMatchObject({ Kind: 'enum', EnumValues: ['auto', 'compact', 'tall'], Default: 'auto' });
  });

  it('types ApiBaseUrl as a url', () => {
    expect(schema.ApiBaseUrl).toMatchObject({ Kind: 'url', Required: false });
  });

  it('labels and describes every prop for the composer', () => {
    for (const p of Object.values(schema)) {
      expect(p.Label.length).toBeGreaterThan(0);
      expect(p.Description.length).toBeGreaterThan(0);
    }
  });

  it('defaults a new block to no headline and auto height', () => {
    expect(defaults).toEqual({ Headline: '', HeightMode: 'auto' });
  });
});
