#!/usr/bin/env node
/**
 * UI quality gate — enforces the CLAUDE.md design-system rules:
 *
 *   1. HARDCODED-COLOR GATE
 *      "All component CSS uses semantic --mj-* design tokens — no hardcoded
 *       colors (breaks dark mode)."
 *      Flags hex / rgb() / rgba() / hsl() / hsla() / named CSS colors used as a
 *      *property value*. The only sanctioned place a literal color may appear is
 *      the *definition* of a --mj-* / --mjf-* token (the widget custom element
 *      supplies its own token values because it renders outside the Explorer
 *      shell) or as the fallback in `var(--token, <fallback>)`.
 *
 *   2. TOKEN-RULE & UNDEFINED-TOKEN GATE
 *      Verifies every `var(--mj-*)` across all `packages/<pkg>/src` roots is a real
 *      token defined by MemberJunction (`scripts/mj-tokens.json`, kept in lockstep
 *      with `packages/Angular`'s `@memberjunction/core` floor via
 *      `scripts/refresh-mj-tokens.mjs`), plus WCAG / scale rules in Explorer CSS.
 *
 *   3. RAW-BUTTON GATE (informational / disabled by default — see BUTTON_GATE)
 *      CLAUDE.md prefers mj-btn for dialog/action buttons. The current tree uses
 *      raw `<button class="btn|mjf-btn">` by deliberate convention (the widget is
 *      a framework-free custom element; the builder/dashboard haven't adopted
 *      ng-ui-components buttons yet). Enabling this gate today would flag every
 *      button with no real signal, so it ships OFF and is flipped on once mj-btn
 *      becomes the established convention.
 *
 * Read-only. No --fix. Reports file:line for each violation, prints a summary,
 * and exits non-zero if any ENABLED gate finds a violation.
 *
 * Zero dependencies beyond Node's stdlib so it runs fast in CI.
 */

import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative, extname, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = join(__dirname, '..');

// ---------------------------------------------------------------------------
// CONFIG — tunable rule arrays
// ---------------------------------------------------------------------------

/** Directories scanned for component styles/templates (color + Explorer UI rules). */
const SCAN_ROOTS = ['packages/Angular/src'];

/**
 * Directories scanned for undefined `var(--mj-*)` custom properties (#308).
 * Server-rendered respondent surfaces (`packages/Server/src/respondent-host/host-page.ts`) also
 * consume `--mj-*` tokens, so scanning Angular alone misses half the repo's styles.
 */
export const MJ_TOKEN_SCAN_ROOTS = [
  'packages/Angular/src',
  'packages/Server/src',
  'packages/Entities/src',
  'packages/Actions/src',
  'packages/CoreEntitiesServer/src',
];

const MJ_TOKEN_USE = /var\(\s*(--mj-[A-Za-z0-9_-]+)/g;
const PAGE_ISLAND_REL = 'packages/Server/src/respondent-host/page-island.ts';

/** Path fragments that exclude a file from ALL gates. */
const EXCLUDE_PATH_FRAGMENTS = [
  '/generated/', // never touch CodeGen output
  '/node_modules/',
  '/dist/',
  '.spec.ts', // test fixtures legitimately embed literal colors
  '.test.ts',
];

/** Extensions the color gate inspects. */
const COLOR_GATE_EXTS = new Set(['.css', '.scss', '.ts', '.html']);

/**
 * Color literals. Each pattern is matched per-line; a match is only a violation
 * if the line is NOT an allowed context (see isAllowedColorLine).
 */
const COLOR_PATTERNS = [
  { name: 'hex', re: /#[0-9a-fA-F]{3,8}\b/ },
  { name: 'rgb', re: /\brgba?\(\s*\d/ }, // rgb(/rgba( with a literal numeric arg
  { name: 'hsl', re: /\bhsla?\(\s*\d/ },
];

/**
 * Named CSS colors that are violations when used as a value (e.g. `color: red`).
 * Kept deliberately small/high-signal — the common ones devs reach for. Keywords
 * that are NOT colors (transparent/currentColor/inherit/none) are in ALLOW below.
 */
const NAMED_COLORS = [
  'red', 'blue', 'green', 'yellow', 'orange', 'purple', 'pink', 'black',
  'white', 'gray', 'grey', 'cyan', 'magenta', 'lime', 'navy', 'teal',
  'silver', 'maroon', 'olive', 'aqua', 'fuchsia',
];
// Match a named color used as a CSS value: after `:` (a property assignment),
// optionally preceded by other value words, bounded by word boundaries.
const NAMED_COLOR_RE = new RegExp(
  `:\\s*(?:[a-z-]+\\s+)*\\b(${NAMED_COLORS.join('|')})\\b`,
  'i',
);

/**
 * Opt-out marker, on the line immediately before the literal.
 *
 * Narrow on purpose, and it must carry a reason after the em dash. There IS a case where a
 * literal is the only correct value — a colour picker's saturation/value plane is built from
 * literal white and black because they are the AXES of the colour space, not theme decisions,
 * and its cursor ring must stay visible over whatever colour sits under it. A gate with no
 * escape hatch gets disabled wholesale the first time it is wrong; one that demands a written
 * reason stays on.
 */
const ALLOW_MARKER = /ui-gate:\s*allow-literal-color(?:\((\d+)\))?\s*—\s*\S/;

/** How many following lines a marker covers (default 1), or 0 when the line is not a marker. */
function allowanceOn(line) {
  const m = ALLOW_MARKER.exec(line);
  if (!m) return 0;
  return m[1] ? Math.min(Number(m[1]), MAX_ALLOWANCE_LINES) : 1;
}

/** A marker covers a handful of lines, never a file. Anything longer wants a different fix. */
const MAX_ALLOWANCE_LINES = 12;

/** Color keywords that are always allowed as values. */
const ALLOWED_COLOR_KEYWORDS = ['transparent', 'currentcolor', 'inherit', 'none', 'initial', 'unset'];

/**
 * Toggle for the raw-button gate. OFF: the repo uses raw <button> by convention
 * and has zero mj-btn usages, so enabling it produces only false positives.
 * Flip to true (and tune BUTTON_ALLOW_PATH_FRAGMENTS) once mj-btn is adopted.
 */
const BUTTON_GATE = { enabled: false };

/** Paths where raw <button> is always acceptable (framework-free custom element). */
const BUTTON_ALLOW_PATH_FRAGMENTS = [
  '/widget/', // the respondent widget is a standalone custom element, no MJ comps
];

const BUTTON_GATE_EXTS = new Set(['.html', '.ts']);

// ---------------------------------------------------------------------------
// HELPERS
// ---------------------------------------------------------------------------

function isExcluded(absPath) {
  const p = absPath.split('\\').join('/');
  return EXCLUDE_PATH_FRAGMENTS.some((frag) => p.includes(frag));
}

function walk(dirAbs, acc) {
  let entries;
  try {
    entries = readdirSync(dirAbs);
  } catch {
    return acc;
  }
  for (const entry of entries) {
    const abs = join(dirAbs, entry);
    let st;
    try {
      st = statSync(abs);
    } catch {
      continue;
    }
    if (st.isDirectory()) {
      if (entry === 'node_modules' || entry === 'dist' || entry === 'generated') continue;
      walk(abs, acc);
    } else if (st.isFile()) {
      acc.push(abs);
    }
  }
  return acc;
}

/**
 * True if a line containing a color literal is in an ALLOWED context:
 *  - the literal is the value of a --mj-* / --mjf-* custom-property definition
 *  - the literal appears only as a var() fallback: var(--token, <fallback>)
 */
function isAllowedColorLine(line) {
  const trimmed = line.trim();

  // 1. Custom-property *definition*: `--mj-foo: #fff;` / `--mjf-bar: rgba(...)`.
  //    This is the sanctioned source of token values.
  if (/^--mjf?-[\w-]+\s*:/.test(trimmed)) return true;

  // 2. The only literals on the line are inside var() fallbacks.
  //    Strip every `var(--x, <fallback>)` occurrence; if no literal remains,
  //    the line is clean.
  const stripped = line.replace(/var\(\s*--[\w-]+\s*,[^)]*\)/g, 'var()');
  if (!hasRawColorLiteral(stripped)) return true;

  return false;
}

/**
 * Block-comment delimiters this gate understands.
 *
 * HTML is here because `.html` is in COLOR_GATE_EXTS and Angular templates carry prose comments
 * like every other file in this repo. It was missing, and the omission was invisible for as long
 * as it was: an issue number is only a hex colour once it reaches THREE digits, so
 * `<!-- (issue #73) -->` passed and `<!-- (issue #149) -->` did not. The gate failed on the
 * comment explaining the change rather than on anything it changed.
 */
const BLOCK_COMMENTS = [
  { open: '/*', close: '*/' },
  { open: '<!--', close: '-->' },
];

/**
 * Blank out comments so PROSE about colour is not read as colour.
 *
 * The gate used to flag its own documentation — a sentence explaining which colours failed a
 * contrast check tripped the hex pattern, and a comment naming `#fff` as the thing NOT to write
 * was reported as writing it. A gate that fires on the explanation of why it exists teaches
 * people to stop reading it.
 */
function stripComments(lines) {
  /** The delimiter we are inside, or null — a comment can open on one line and close on another. */
  let closing = null;
  return lines.map((line) => {
    let out = '';
    let i = 0;
    while (i < line.length) {
      if (closing) {
        const end = line.indexOf(closing, i);
        if (end === -1) return out;
        i = end + closing.length;
        closing = null;
        continue;
      }
      // The EARLIEST opener wins, so a `/*` sitting inside an HTML comment cannot open a block
      // that then swallows the rest of the file.
      let opener = null;
      for (const { open, close } of BLOCK_COMMENTS) {
        const at = line.indexOf(open, i);
        if (at !== -1 && (opener === null || at < opener.at)) {
          opener = { at, open, close };
        }
      }
      // `//` only when it opens the line's remaining content — never inside a URL.
      const slash = /^\s*\/\//.test(line.slice(i)) ? line.indexOf('//', i) : -1;
      if (slash !== -1 && (opener === null || slash < opener.at)) {
        return out + line.slice(i, slash);
      }
      if (opener === null) return out + line.slice(i);
      out += line.slice(i, opener.at);
      closing = opener.close;
      i = opener.at + opener.open.length;
    }
    return out;
  });
}

/** Does the (possibly var()-stripped) text contain a raw color literal value? */
function hasRawColorLiteral(text) {
  for (const { re } of COLOR_PATTERNS) {
    if (re.test(text)) return true;
  }
  // Named color used as a value, but not an allowed keyword.
  const m = text.match(NAMED_COLOR_RE);
  if (m) {
    const word = m[1].toLowerCase();
    if (!ALLOWED_COLOR_KEYWORDS.includes(word)) return true;
  }
  return false;
}

// ---------------------------------------------------------------------------
// GATES
// ---------------------------------------------------------------------------

function runColorGate(files) {
  const violations = [];
  for (const abs of files) {
    if (!COLOR_GATE_EXTS.has(extname(abs))) continue;
    const text = readFileSync(abs, 'utf8');
    const raw = text.split(/\r?\n/);
    const lines = stripComments(raw);
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      if (!hasRawColorLiteral(line)) continue; // fast reject
      if (isAllowedColorLine(line)) continue;
      // The marker is read from the RAW lines above — it lives in a comment.
      if (isAllowed(raw, lines, i)) continue;
      violations.push({
        file: relative(REPO_ROOT, abs),
        line: i + 1,
        text: raw[i].trim().slice(0, 120),
      });
    }
  }
  return violations;
}

/** Whether a marker above line `i` still covers it. */
function isAllowed(raw, lines, i) {
  // The span counts CODE lines, skipping the comment the marker itself sits in. Counting raw
  // lines made the number depend on how long the justification was — write a fuller reason and
  // your own marker stops reaching the thing it excuses, which is precisely backwards.
  let code = 0;
  for (let j = i - 1; j >= 0; j--) {
    const span = allowanceOn(raw[j]);
    if (span > 0) return span > code;
    if (lines[j].trim() !== '') code++;
    if (code > MAX_ALLOWANCE_LINES) return false;
  }
  return false;
}

// ---------------------------------------------------------------------------
// TOKEN RULES — semantic tokens that are right in one place and wrong in another
// ---------------------------------------------------------------------------

/**
 * The MJ `major.minor.patch` floor a manifest range names:
 * `^6.1.5`, `6.2.0`, `^6.3.0-edge.1`, `>=6.3.0-edge.4 <6.4.0` → `6.1.5` / `6.2.0` / `6.3.0`.
 */
export function mjFloor(range) {
  if (typeof range !== 'string' || range.includes('||')) {
    throw new Error(`packages/Angular has no supported @memberjunction/core floor (found "${range}")`);
  }
  const first = range.trim().replace(/^>=\s*/, '>=').split(/\s+/)[0];
  const match = /^(?:\^|>=)?(\d+\.\d+\.\d+)(?:-[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?$/.exec(first);
  if (!match) {
    throw new Error(`packages/Angular has no supported @memberjunction/core floor (found "${range}")`);
  }
  return match[1];
}

/** Reads the MJ floor declared by `packages/Angular/package.json`. */
export function readAngularMjFloor(root = REPO_ROOT) {
  const pkg = JSON.parse(readFileSync(join(root, 'packages/Angular/package.json'), 'utf8'));
  const range = pkg.peerDependencies?.['@memberjunction/core'] ?? pkg.devDependencies?.['@memberjunction/core'];
  return mjFloor(range);
}

/**
 * The accepted `--mj-*` token names from `scripts/mj-tokens.json`, after checking that the list
 * matches `packages/Angular`'s `@memberjunction/core` floor so an MJ upgrade cannot leave it stale.
 */
export function readMjTokenAllowlist(root = REPO_ROOT) {
  const list = JSON.parse(readFileSync(join(root, 'scripts/mj-tokens.json'), 'utf8'));
  const floor = readAngularMjFloor(root);
  if (list.mjVersion !== floor) {
    throw new Error(
      `scripts/mj-tokens.json is for MJ ${list.mjVersion}, but packages/Angular floors at ${floor}. ` +
        'Run `node scripts/refresh-mj-tokens.mjs` and commit the result.',
    );
  }
  if (!Array.isArray(list.tokens) || list.tokens.length === 0) {
    throw new Error('scripts/mj-tokens.json contains no tokens.');
  }
  return new Set(list.tokens);
}

let cachedKnownMjTokens = null;
function getKnownMjTokens() {
  if (cachedKnownMjTokens === null) cachedKnownMjTokens = readMjTokenAllowlist(REPO_ROOT);
  return cachedKnownMjTokens;
}

/**
 * Unknown `var(--mj-*)` token names on a comment-stripped line.
 *
 * MJ Pages (`page-island.ts`) consumes `--mj-page-*` host-site variables supplied by
 * `@memberjunction/public-pages-core` rather than Explorer's `_tokens.scss`, so that prefix is
 * exempted in that file alone.
 */
export function unknownMjTokensOnLine(line, relPath, known) {
  const normalizedPath = relPath.split('\\').join('/');
  const unknown = [];
  for (const [, name] of line.matchAll(MJ_TOKEN_USE)) {
    if (normalizedPath === PAGE_ISLAND_REL && name.startsWith('--mj-page-')) continue;
    if (!known.has(name)) unknown.push(name);
  }
  return unknown;
}

/**
 * Scans every root in `MJ_TOKEN_SCAN_ROOTS` for undefined `var(--mj-*)` uses.
 * Returns violations plus any declared roots that matched zero files.
 */
export function scanUndefinedMjTokens(root = REPO_ROOT, known = readMjTokenAllowlist(root), roots = MJ_TOKEN_SCAN_ROOTS) {
  const violations = [];
  const emptyRoots = [];
  for (const scanRoot of roots) {
    const walked = walk(join(root, scanRoot), []).filter(
      (f) => !isExcluded(f) && !f.endsWith('.d.ts') && COLOR_GATE_EXTS.has(extname(f)),
    );
    if (walked.length === 0) {
      emptyRoots.push(scanRoot);
      continue;
    }
    for (const abs of walked) {
      const rel = relative(root, abs).split('\\').join('/');
      const raw = readFileSync(abs, 'utf8').split(/\r?\n/);
      const lines = stripComments(raw);
      for (let i = 0; i < lines.length; i++) {
        for (const name of unknownMjTokensOnLine(lines[i], rel, known)) {
          violations.push({
            file: rel,
            rule: 'undefined-token',
            token: name,
            line: i + 1,
            text: raw[i].trim().slice(0, 120),
          });
        }
      }
    }
  }
  return { violations, emptyRoots };
}

/**
 * Each rule was a measured WCAG failure in the 2026-10-28 UI audit (F02, F04).
 *  - on-primary: MJ's dark theme keeps --mj-brand-on-primary at #fff on #4095d2 (3.25:1).
 *    Explorer surfaces read --mjf-on-primary, which forms-ui.ts points at a token that passes.
 *    The widget defines --mj-brand-on-primary itself, against its own palette, so it is exempt.
 *  - disabled-for-content: --mj-text-disabled is for disabled controls and placeholders. On
 *    readable text it measured 1.93:1 in dark.
 * F23 added three that are about tokens doing nothing rather than contrast:
 *  - undefined-token: checked against `scripts/mj-tokens.json` (#308) — any `var(--mj-*)` MJ
 *    never defines is either dropped (no fallback) or stuck on its fallback.
 *  - palette-primitive: a --mj-color-* step is one fixed colour in both themes.
 *  - focus-ring-is-a-color: the shipped Contrast style sets --mjf-focus-ring to a colour, and a
 *    colour inside box-shadow is invalid, so the widget's focus indicator disappeared.
 */
const TOKEN_RULES = [
  {
    rule: 'on-primary',
    re: /var\(\s*--mj-brand-on-primary\b/,
    appliesTo: (relPath) => !relPath.split('\\').join('/').includes('/widget/'),
    allowedSelector: () => false,
    message: 'use var(--mjf-on-primary): --mj-brand-on-primary fails contrast in dark mode',
  },
  {
    rule: 'disabled-for-content',
    re: /var\(\s*--mj-text-disabled\b/,
    appliesTo: () => true,
    allowedSelector: (selector) => /:disabled|\[disabled\]|\[aria-disabled|::?placeholder|\.is-disabled\b/.test(selector),
    message: '--mj-text-disabled is for disabled controls and placeholders; use --mj-text-muted, or mark a decorative glyph',
  },
  {
    rule: 'palette-primitive',
    re: /var\(\s*--mj-color-/,
    appliesTo: () => true,
    allowedSelector: () => false,
    message: '--mj-color-* are palette steps that do not follow the theme; use a semantic --mj-* token',
  },
  {
    rule: 'focus-ring-is-a-color',
    re: /box-shadow:[^;]*var\(\s*--mjf-focus-ring\b/,
    appliesTo: () => true,
    allowedSelector: () => false,
    message: '--mjf-focus-ring is a colour (form styles set it to one); a shadow reads var(--mjf-focus-shadow)',
  },
  {
    rule: 'raw-font-size',
    re: /font-size:\s*[0-9.]+(rem|px)\b/,
    appliesTo: isExplorerSurface,
    allowedSelector: () => false,
    message: 'use a type token (--mjf-label/-meta/-body/-section/-heading/-title, --mjf-figure*, --mjf-icon*)',
  },
  {
    rule: 'off-scale-spacing',
    matches: hasOffScaleSpacing,
    appliesTo: isExplorerSurface,
    allowedSelector: () => false,
    message: 'spacing sits on the 4px grid (--mjf-gap-xs/-sm/-md, --mjf-gap, --mjf-stack, --mjf-gutter); 1–2px nudges are allowed',
  },
];

/**
 * F22: Explorer surfaces share one spacing and type scale. The widget is exempt: it is themed per
 * form, and its 1rem inputs are what stop iOS zooming on focus.
 */
function isExplorerSurface(relPath) {
  return !relPath.split('\\').join('/').includes('/widget/');
}

const SPACING_DECL = /(?:^|[\s;{])(?:gap|row-gap|column-gap|padding(?:-[a-z-]+)?|margin(?:-[a-z-]+)?)\s*:\s*([^;}]*)/g;

/** Whether a line sets a gap, padding or margin to a px value that is neither ≤2 nor a multiple of 4. */
function hasOffScaleSpacing(line) {
  for (const decl of line.matchAll(SPACING_DECL)) {
    for (const px of decl[1].matchAll(/(-?\d+(?:\.\d+)?)px/g)) {
      const value = Math.abs(Number(px[1]));
      if (value > 2 && value % 4 !== 0) return true;
    }
  }
  return false;
}

/** `ui-gate: allow-disabled-token — <reason>` on the line before (or the same line) excuses one use. */
const DISABLED_TOKEN_MARKER = /ui-gate:\s*allow-disabled-token\s*—\s*\S/;

/** The selector of the rule that line `i` sits in: its own text before `{`, or the nearest line that opened a block. */
function selectorFor(lines, i) {
  for (let j = i; j >= 0; j--) {
    const brace = lines[j].indexOf('{');
    if (brace === -1) continue;
    // Selector lists can span lines (`.a:disabled,\n.b:disabled {`): gather back to the previous `}` or `;`.
    let selector = lines[j].slice(0, brace);
    for (let k = j - 1; k >= 0 && !/[;{}]\s*$/.test(lines[k]); k--) selector = `${lines[k]} ${selector}`;
    return selector;
  }
  return '';
}

/** Token-rule violations in one file's lines. `relPath` decides which rules apply. */
export function tokenRuleViolations(rawLines, relPath, known = getKnownMjTokens()) {
  const lines = stripComments(rawLines);
  const violations = [];
  for (let i = 0; i < lines.length; i++) {
    for (const token of unknownMjTokensOnLine(lines[i], relPath, known)) {
      violations.push({ rule: 'undefined-token', token, line: i + 1, text: rawLines[i].trim().slice(0, 120) });
    }
  }
  for (const { rule, re, matches, appliesTo, allowedSelector } of TOKEN_RULES) {
    if (!appliesTo(relPath)) continue;
    for (let i = 0; i < lines.length; i++) {
      if (!(matches ? matches(lines[i]) : re.test(lines[i]))) continue;
      if (allowedSelector(selectorFor(lines, i))) continue;
      if (rule === 'disabled-for-content' && markedAbove(rawLines, i)) continue;
      violations.push({ rule, line: i + 1, text: rawLines[i].trim().slice(0, 120) });
    }
  }
  return violations;
}

/** Whether the nearest non-blank raw line at or above `i` carries the disabled-token marker. */
function markedAbove(rawLines, i) {
  if (DISABLED_TOKEN_MARKER.test(rawLines[i])) return true;
  for (let j = i - 1; j >= 0; j--) {
    if (rawLines[j].trim() === '') continue;
    return DISABLED_TOKEN_MARKER.test(rawLines[j]);
  }
  return false;
}

function runTokenRules(files, known) {
  const violations = [];
  for (const abs of files) {
    if (!COLOR_GATE_EXTS.has(extname(abs)) || abs.endsWith('.d.ts')) continue;
    const rel = relative(REPO_ROOT, abs);
    for (const v of tokenRuleViolations(readFileSync(abs, 'utf8').split(/\r?\n/), rel, known)) {
      violations.push({ file: rel, ...v });
    }
  }
  return violations;
}

function runButtonGate(files) {
  if (!BUTTON_GATE.enabled) return [];
  const violations = [];
  for (const abs of files) {
    if (!BUTTON_GATE_EXTS.has(extname(abs))) continue;
    const p = abs.split('\\').join('/');
    if (BUTTON_ALLOW_PATH_FRAGMENTS.some((frag) => p.includes(frag))) continue;
    const text = readFileSync(abs, 'utf8');
    const lines = text.split(/\r?\n/);
    for (let i = 0; i < lines.length; i++) {
      if (/<button\b/.test(lines[i])) {
        violations.push({
          file: relative(REPO_ROOT, abs),
          line: i + 1,
          text: lines[i].trim().slice(0, 120),
        });
      }
    }
  }
  return violations;
}

// ---------------------------------------------------------------------------
// MAIN
// ---------------------------------------------------------------------------

function annotate(v, message) {
  // GitHub Actions annotation (matches existing .github/scripts style).
  console.log(`::error file=${v.file},line=${v.line}::${message}: ${v.text}`);
}

function tokenViolationMessage(v) {
  if (v.rule === 'undefined-token') {
    return `undefined-token: MJ defines no ${v.token} — rule is dropped or stuck on its fallback (see scripts/mj-tokens.json)`;
  }
  return `${v.rule}: ${TOKEN_RULES.find((r) => r.rule === v.rule).message}`;
}

function main() {
  // Optional self-test: `--self-test` injects a synthetic violation line to
  // prove the matcher fires (used by CI / local sanity checks). It does not
  // touch the tree.
  if (process.argv.includes('--self-test')) {
    const bad = '  color: #ff0000;';
    const good = '  --mj-text-primary: #1a1d21;';
    const fallback = '  color: var(--mj-text-primary, #000);';
    const sampleKnown = new Set(['--mj-text-primary']);
    // An HTML comment is prose. `#149` is a valid three-digit hex colour, so an Angular template
    // citing a three-digit issue number used to fail this gate while a two-digit one passed.
    const htmlProse = stripComments(['  <!-- connects the lists (issue #149). -->'])[0];
    const spanning = stripComments(['  <!-- opens here', '  #149 is still prose', '  closes -->']);
    const afterComment = stripComments(['  <!-- prose -->', '  color: #ff0000;'])[1];
    const ok =
      hasRawColorLiteral(bad) &&
      !isAllowedColorLine(bad) === true &&
      isAllowedColorLine(good) &&
      isAllowedColorLine(fallback) &&
      !hasRawColorLiteral(htmlProse) &&
      !hasRawColorLiteral(spanning[1]) &&
      // Not over-stripping: a real literal AFTER a closed comment is still caught.
      hasRawColorLiteral(afterComment) &&
      unknownMjTokensOnLine('  color: var(--mj-warning, #000);', 'packages/Angular/src/x.ts', sampleKnown).includes('--mj-warning') &&
      unknownMjTokensOnLine('  color: var(--mj-text-primary);', 'packages/Angular/src/x.ts', sampleKnown).length === 0;
    if (!ok) {
      console.error('SELF-TEST FAILED');
      process.exit(2);
    }
    console.log(
      'SELF-TEST PASS: literal + undefined-token flagged, token-def + var() fallback allowed, comment prose ignored.',
    );
    process.exit(0);
  }

  let knownMjTokens;
  try {
    knownMjTokens = readMjTokenAllowlist(REPO_ROOT);
  } catch (error) {
    console.error(`FAIL — ${error.message}`);
    process.exit(1);
  }

  const files = [];
  for (const root of SCAN_ROOTS) {
    walk(join(REPO_ROOT, root), files);
  }
  const scanned = files.filter((f) => !isExcluded(f));

  const colorViolations = runColorGate(scanned);
  const buttonViolations = runButtonGate(scanned);
  const tokenViolations = runTokenRules(scanned, knownMjTokens);

  const extraMjRoots = MJ_TOKEN_SCAN_ROOTS.filter((r) => !SCAN_ROOTS.includes(r));
  const extraMjScan = scanUndefinedMjTokens(REPO_ROOT, knownMjTokens, extraMjRoots);
  if (extraMjScan.emptyRoots.length > 0) {
    console.error(`FAIL — MJ token scan root(s) matched no files: ${extraMjScan.emptyRoots.join(', ')}.`);
    process.exit(1);
  }
  tokenViolations.push(...extraMjScan.violations);

  console.log('UI token gate');
  console.log('-------------');
  console.log(`Scanned ${scanned.length} file(s) under: ${SCAN_ROOTS.join(', ')}`);
  console.log(`MJ token allowlist: ${knownMjTokens.size} token(s); extra roots checked: ${extraMjRoots.join(', ')}`);
  console.log(`Excluded: ${EXCLUDE_PATH_FRAGMENTS.join(', ')}`);
  console.log('');

  console.log(`[color] hardcoded-color gate: ${colorViolations.length} violation(s)`);
  for (const v of colorViolations) {
    annotate(v, 'hardcoded color (use a --mj-* token or var() fallback)');
    console.log(`  ${v.file}:${v.line}  ${v.text}`);
  }

  console.log('');
  console.log(`[token] token-rule gate: ${tokenViolations.length} violation(s)`);
  for (const v of tokenViolations) {
    annotate(v, tokenViolationMessage(v));
    const detail = v.token ? `${v.rule} (${v.token})` : v.rule;
    console.log(`  ${v.file}:${v.line}  [${detail}] ${v.text}`);
  }

  console.log('');
  if (BUTTON_GATE.enabled) {
    console.log(`[button] raw-button gate: ${buttonViolations.length} violation(s)`);
    for (const v of buttonViolations) {
      annotate(v, 'raw <button> (use mj-btn)');
      console.log(`  ${v.file}:${v.line}  ${v.text}`);
    }
  } else {
    console.log('[button] raw-button gate: DISABLED (repo uses raw <button> by convention; no mj-btn adopted yet)');
  }

  const total =
    colorViolations.length + tokenViolations.length + (BUTTON_GATE.enabled ? buttonViolations.length : 0);
  console.log('');
  if (total > 0) {
    console.log(`FAIL — ${total} UI gate violation(s).`);
    process.exit(1);
  }
  console.log('PASS — no UI gate violations.');
}

// Run only as a script: the spec imports `tokenRuleViolations`. `import.meta.main` is Node 24+ and
// CI also runs Node 20, so compare argv (as check-paths-touched.mjs does).
if (process.argv[1] && process.argv[1].endsWith('check-ui-tokens.mjs')) {
  main();
}
