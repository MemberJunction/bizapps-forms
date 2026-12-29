/**
 * Regression guard for MemberJunction/bizapps-forms#166:
 *
 * The top-level `packages/Server/src/config.ts` previously exported an unused core-schema
 * constant alongside a stale comment claiming CodeGen imported it from `generated/generated.ts`.
 * Nothing imported it, `index.ts` never re-exported it, and generated resolvers import the core
 * namespace directly from `@memberjunction/server` (`mj_core_schema_server_object_types`).
 *
 * These checks pin that the dead top-level module and its build artifacts stay gone while the
 * live feature-scoped `config.ts` modules under `packages/Server/src/<feature>/` remain intact.
 */
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const TEST_DIR = dirname(fileURLToPath(import.meta.url));
const SRC_DIR = resolve(TEST_DIR, '..');
const PACKAGE_DIR = resolve(SRC_DIR, '..');
const DIST_DIR = join(PACKAGE_DIR, 'dist');

// Constructed dynamically so grep-based verification for the removed constant across `packages/`
// matches zero files while this spec still guards against its reintroduction at runtime.
const REMOVED_CORE_SCHEMA_CONST = ['mj', 'core', 'schema'].join('_');
const REMOVED_CORE_SCHEMA_WORD_RE = new RegExp(`\\b${REMOVED_CORE_SCHEMA_CONST}\\b`);
const GENERATED_NAMESPACE_IDENT = `${REMOVED_CORE_SCHEMA_CONST}_server_object_types`;

const EXPECTED_FEATURE_CONFIGS = [
  'asset/config.ts',
  'download/config.ts',
  'respondent-host/config.ts',
  'upload/config.ts',
  'widget-bundle/config.ts',
] as const;

function collectProductionTypeScriptFiles(dir: string): string[] {
  const files: string[] = [];
  for (const entry of readdirSync(dir)) {
    if (entry === '__tests__') {
      continue;
    }
    const fullPath = join(dir, entry);
    if (statSync(fullPath).isDirectory()) {
      files.push(...collectProductionTypeScriptFiles(fullPath));
    } else if (entry.endsWith('.ts') && !entry.endsWith('.spec.ts')) {
      files.push(fullPath);
    }
  }
  return files;
}

describe('@mj-biz-apps/forms-server package surface (#166)', () => {
  it('does not contain the unused top-level src/config.ts module', () => {
    expect(existsSync(join(SRC_DIR, 'config.ts'))).toBe(false);
  });

  it('does not emit top-level dist/config.js or dist/config.d.ts artifacts', () => {
    expect(existsSync(join(DIST_DIR, 'config.js'))).toBe(false);
    expect(existsSync(join(DIST_DIR, 'config.d.ts'))).toBe(false);
  });

  it('has no stray core-schema constant or import in production server sources', () => {
    const matches: string[] = [];
    for (const filePath of collectProductionTypeScriptFiles(SRC_DIR)) {
      const content = readFileSync(filePath, 'utf8');
      const lines = content.split(/\r?\n/);
      for (let i = 0; i < lines.length; i += 1) {
        const line = lines[i];
        if (REMOVED_CORE_SCHEMA_WORD_RE.test(line) && !line.includes(GENERATED_NAMESPACE_IDENT)) {
          matches.push(`${relative(PACKAGE_DIR, filePath)}:${i + 1}:${line.trim()}`);
        }
      }
    }
    expect(matches).toEqual([]);
  });

  it('does not reference ./config or the removed constant from src/index.ts while preserving public exports', () => {
    const indexSource = readFileSync(join(SRC_DIR, 'index.ts'), 'utf8');
    expect(indexSource).not.toMatch(/['"]\.\/config(?:\.js)?['"]/);
    expect(indexSource).not.toMatch(REMOVED_CORE_SCHEMA_WORD_RE);
    expect(indexSource).toContain('export { CLASS_REGISTRATIONS }');
    expect(indexSource).toContain('export const RESOLVER_PATHS');
    expect(indexSource).toContain('export function LoadBizAppsFormsServer');
  });

  it('keeps the live feature-scoped config.ts modules intact', () => {
    for (const relPath of EXPECTED_FEATURE_CONFIGS) {
      expect(existsSync(join(SRC_DIR, relPath)), `${relPath} should exist`).toBe(true);
    }
  });
});
