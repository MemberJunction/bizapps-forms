#!/usr/bin/env node
/**
 * Deterministic Marketing Screenshot Capture for MJ Forms (`README.md` & `docs/SHOWCASE_GUIDE.md`)
 *
 * Drives `playwright-cli` at 1440x900 HiDPI against a live seeded More Cheese (ICF)
 * MJExplorer instance (logged in as Claire Dubois), asserts 0 console errors on every shot,
 * optimizes PNGs (< 500 KB), and writes curated screenshots to `docs/images/readme/`.
 *
 * Usage:
 *   pnpm run screenshots:refresh
 *   node scripts/capture-readme-screenshots.mjs --url http://localhost:4207 --out docs/images/readme
 */
import { execFileSync, spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { homedir, tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const args = process.argv.slice(2);
const argVal = (flag, fallback = null) => {
  const idx = args.indexOf(flag);
  return idx >= 0 && idx + 1 < args.length ? args[idx + 1] : fallback;
};

const BASE_URL = argVal('--url', 'http://localhost:4207').replace(/\/$/, '');
const OUT_DIR = resolve(argVal('--out', 'docs/images/readme'));
const MIRROR_DIR = argVal('--mirror') ? resolve(argVal('--mirror')) : null;
const SESSION = argVal('--session', 'pod2-pw');
const SKIP_CHAT_LLM = args.includes('--skip-chat') || args.includes('--skip-chat-llm');
const ONLY_SHOTS = argVal('--only')
  ? new Set(argVal('--only').split(',').map((s) => Number(s.trim())).filter(Boolean))
  : null;
const shouldRun = (n) => !ONLY_SHOTS || ONLY_SHOTS.has(n);
const WORK_DIR = join(tmpdir(), `pw-forms-work-${process.pid}`);

mkdirSync(OUT_DIR, { recursive: true });
mkdirSync(WORK_DIR, { recursive: true });
if (MIRROR_DIR) mkdirSync(MIRROR_DIR, { recursive: true });

function resolvePlaywrightCli() {
  const which = spawnSync('which', ['playwright-cli'], { encoding: 'utf8' });
  if (which.status === 0 && which.stdout.trim() && existsSync(which.stdout.trim())) return which.stdout.trim();
  const nvmDir = join(homedir(), '.nvm', 'versions', 'node');
  if (existsSync(nvmDir)) {
    for (const ver of readdirSync(nvmDir).sort().reverse()) {
      const candidate = join(nvmDir, ver, 'bin', 'playwright-cli');
      if (existsSync(candidate)) return candidate;
    }
  }
  throw new Error('playwright-cli not found in PATH or ~/.nvm. Install via: npm i -g @playwright/cli');
}

const PW = resolvePlaywrightCli();

function pw(...cmdArgs) {
  return execFileSync(PW, [`-s=${SESSION}`, ...cmdArgs], {
    cwd: WORK_DIR,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
    timeout: 180_000,
  });
}

function assertZeroConsoleErrors(label) {
  const out = pw('console', 'error');
  const m = out.match(/Returning (\d+) messages for level "error"/);
  const count = m ? Number(m[1]) : 0;
  if (count > 0) {
    throw new Error(`[${label}] Expected 0 console errors, found ${count}:\n${out}`);
  }
}

async function optimizePng(filePath) {
  const maxBytes = 490 * 1024;
  let size = statSync(filePath).size;
  if (size <= maxBytes) return size;
  try {
    const req = createRequire(import.meta.url);
    let sharp;
    try { sharp = req('sharp'); } catch { sharp = req(resolve(process.cwd(), '../node_modules/sharp')); }
    const buf = await sharp(filePath)
      .resize({ width: 2160, withoutEnlargement: true })
      .png({ compressionLevel: 9, palette: true, quality: 90, effort: 8 })
      .toBuffer();
    if (buf.length < size) { writeFileSync(filePath, buf); size = buf.length; }
    if (size > maxBytes) {
      const buf2 = await sharp(filePath)
        .resize({ width: 1440, withoutEnlargement: true })
        .png({ compressionLevel: 9, palette: true, quality: 88, effort: 8 })
        .toBuffer();
      writeFileSync(filePath, buf2);
      size = buf2.length;
    }
  } catch {
    if (process.platform === 'darwin') {
      spawnSync('sips', ['--resampleWidth', '1440', filePath], { stdio: 'ignore' });
      size = statSync(filePath).size;
    }
  }
  return size;
}

const configPath = join(WORK_DIR, 'pw-config.json');
writeFileSync(
  configPath,
  JSON.stringify({
    browser: {
      contextOptions: {
        viewport: { width: 1440, height: 900 },
        deviceScaleFactor: 2,
      },
    },
  }),
);

const shots = [];
async function recordShot(filename, description) {
  const outPath = join(OUT_DIR, filename);
  const bytes = await optimizePng(outPath);
  if (MIRROR_DIR) copyFileSync(outPath, join(MIRROR_DIR, filename));
  const kb = Math.round(bytes / 1024);
  shots.push({ filename, description, kb });
  console.log(`  ✔ ${filename} (${kb} KB) — ${description}`);
}

async function main() {
  console.log(`\n=== MJ Forms README Screenshot Capture (${BASE_URL}) ===`);
  console.log(`Output: ${OUT_DIR}${MIRROR_DIR ? `  (mirror: ${MIRROR_DIR})` : ''}\n`);

  try {
    try { pw('close'); } catch { /* ignore */ }

    // 1. Forms Portfolio Home (/app/forms)
    pw('open', `${BASE_URL}/app/forms`, `--config=${configPath}`);
    if (shouldRun(1)) {
      pw('run-code', `async page => {
        await page.waitForSelector('text=2026 World Cheese Awards', { timeout: 25000 });
        await page.waitForTimeout(3000);
        await page.screenshot({ path: '${join(OUT_DIR, '01-forms-portfolio-home.png')}', scale: 'device', type: 'png' });
      }`);
      assertZeroConsoleErrors('01-forms-portfolio-home');
      await recordShot('01-forms-portfolio-home.png', 'Forms Portfolio Home — ICF Forms, AI Authoring, Templates & Live Response Counts');
    } else {
      pw('run-code', `async page => { await page.waitForSelector('text=2026 World Cheese Awards', { timeout: 25000 }); }`);
    }

    // Open 2026 World Cheese Awards — Entry Intake for Shots 2-6
    if (shouldRun(2) || shouldRun(3) || shouldRun(4) || shouldRun(5) || shouldRun(6)) {
      pw('run-code', `async page => {
        await page.getByText('2026 World Cheese Awards', { exact: false }).first().click();
        await page.waitForSelector('[role="tablist"]', { timeout: 20000 });
        await page.waitForTimeout(3500);
        // Dismiss custom view notice banner if visible for cleaner framing
        const dismiss = page.getByRole('button', { name: /Dismiss custom view notice/i }).first();
        if (await dismiss.isVisible().catch(() => false)) {
          await dismiss.click().catch(() => {});
          await page.waitForTimeout(400);
        }
        // Explicitly select the Build tab first (MJ Explorer remembers last active tab)
        const buildTab = page.getByRole('tab', { name: /Build/i }).first();
        if (await buildTab.isVisible().catch(() => false)) {
          await buildTab.click().catch(() => {});
          await page.waitForTimeout(1000);
        }
        // Select a question on the canvas so the right-hand inspector is richly populated
        const qBtn = page.getByRole('button', { name: /Edit question Official Cheese Name/i }).first();
        if (await qBtn.isVisible().catch(() => false)) {
          await qBtn.click().catch(() => {});
          await page.waitForTimeout(1000);
        }
        ${shouldRun(2) ? `await page.screenshot({ path: '${join(OUT_DIR, '02-visual-form-builder.png')}', scale: 'device', type: 'png' });` : ''}
      }`);
      if (shouldRun(2)) {
        assertZeroConsoleErrors('02-visual-form-builder');
        await recordShot('02-visual-form-builder.png', 'Visual Form Builder — Multi-Page Canvas, Conditional Raw-Milk Branching & Inspector');
      }
    }

    // 3. Design & Live Theme Preview tab
    if (shouldRun(3)) {
      pw('run-code', `async page => {
        await page.getByRole('tab', { name: /Design/i }).first().click();
        await page.waitForTimeout(3000);
        await page.screenshot({ path: '${join(OUT_DIR, '03-theme-design-live-preview.png')}', scale: 'device', type: 'png' });
      }`);
      assertZeroConsoleErrors('03-theme-design-live-preview');
      await recordShot('03-theme-design-live-preview.png', 'Theme & Design Studio — No-CSS --mjf-* Token Controls & Live Widget Preview');
    }

    // 4. Distribute tab (PublicLink, Embed, QR & Quotas)
    if (shouldRun(4)) {
      pw('run-code', `async page => {
        await page.getByRole('tab', { name: /Distribute/i }).first().click();
        await page.waitForTimeout(2500);
        const portalLink = page.getByText('2026 Awards Exhibitor', { exact: false }).first();
        if (await portalLink.isVisible().catch(() => false)) {
          await portalLink.click().catch(() => {});
          await page.waitForTimeout(1500);
        }
        await page.screenshot({ path: '${join(OUT_DIR, '04-distribute-channels-quotas.png')}', scale: 'device', type: 'png' });
      }`);
      assertZeroConsoleErrors('04-distribute-channels-quotas');
      await recordShot('04-distribute-channels-quotas.png', 'Distribute Channels — Anonymous Public Links, Embeds, QR Codes & Quotas');
    }

    // 5. Automate & Entity Bindings tab
    if (shouldRun(5)) {
      pw('run-code', `async page => {
        await page.getByRole('tab', { name: /Automate/i }).first().click();
        await page.waitForTimeout(3000);
        await page.screenshot({ path: '${join(OUT_DIR, '05-automations-entity-bindings.png')}', scale: 'device', type: 'png' });
      }`);
      assertZeroConsoleErrors('05-automations-entity-bindings');
      await recordShot('05-automations-entity-bindings.png', 'Automate & Entity Bindings — Native People Upsert, Follow-Up Tasks & AI Scoring');
    }

    // 6. Form Responses Inspector tab
    if (shouldRun(6)) {
      pw('run-code', `async page => {
        await page.getByRole('tab', { name: /Responses/i }).first().click();
        await page.waitForTimeout(3500);
        await page.screenshot({ path: '${join(OUT_DIR, '06-form-responses-inspector.png')}', scale: 'device', type: 'png' });
      }`);
      assertZeroConsoleErrors('06-form-responses-inspector');
      await recordShot('06-form-responses-inspector.png', 'Form Responses Inspector — Submitted ICF Entries, Statuses & AI Tasting Scores');
    }

    // 7. Responses & Analytics Portfolio Dashboard
    if (shouldRun(7)) {
      pw('run-code', `async page => {
        await page.getByRole('link', { name: /Responses & Analytics/i }).first().click();
        await page.waitForTimeout(4500);
        await page.screenshot({ path: '${join(OUT_DIR, '07-responses-analytics-dashboard.png')}', scale: 'device', type: 'png' });
      }`);
      assertZeroConsoleErrors('07-responses-analytics-dashboard');
      await recordShot('07-responses-analytics-dashboard.png', 'Responses & Analytics Dashboard — Cross-Form Telemetry, Completion Rates & NPS');
    }

    // 8. Chief of Staff AI Forms Copilot (/app/chat)
    if (shouldRun(8) && !SKIP_CHAT_LLM) {
      pw('goto', `${BASE_URL}/app/chat`);
      pw('run-code', `async page => {
        await page.waitForTimeout(4500);
        // Click New Conversation if available so we get a clean, fresh Chief of Staff thread
        const sidebarBtn = page.locator('button[title*="New"], button:has-text("New Conversation"), button:has-text("New Chat"), [aria-label*="New conversation"]').first();
        if (await sidebarBtn.isVisible().catch(() => false)) {
          await sidebarBtn.click().catch(() => {});
          await page.waitForTimeout(1500);
        }
        const prompt = '@Chief of Staff Using the Forms skill, give me a concise executive briefing in markdown bullets of our International Cheese Federation MJ Forms portfolio: list the active forms, flag any distribution approaching MaxResponses, report any Failed automation runs, and note any Draft form requiring publish approval. Do not modify any records.';
        const input = page.locator('textarea, [contenteditable="true"]').first();
        await input.waitFor({ state: 'visible', timeout: 20000 });
        await input.click();
        await input.fill(prompt);
        await page.waitForTimeout(400);
        await input.press('Control+Enter').catch(() => {});
        await page.waitForTimeout(400);
        const rem = await input.inputValue().catch(() => '');
        if (rem.length > 10) await input.press('Enter').catch(() => {});
        // Wait for agent to start and then completely finish (up to 110s)
        await page.waitForTimeout(8000);
        await page.waitForFunction(() => {
          const text = document.body.innerText || '';
          const working = text.includes('The agent is working') || text.includes('Analyzing results') || text.includes('thinking through');
          // Count occurrences of "World Cheese Awards" — 1 is in our prompt, >=2 means the assistant cited it!
          const matches = (text.match(/World Cheese Awards/gi) || []).length;
          return !working && matches >= 2 && text.length > 1000;
        }, { timeout: 110000 }).catch(() => {});
        await page.waitForTimeout(2500);
        await page.screenshot({ path: '${join(OUT_DIR, '08-chief-of-staff-ai-forms.png')}', scale: 'device', type: 'png' });
      }`);
      assertZeroConsoleErrors('08-chief-of-staff-ai-forms');
      await recordShot('08-chief-of-staff-ai-forms.png', 'Chief of Staff AI Forms Copilot — Grounded Live ICF Portfolio Digest');
    }

    console.log(`\nCaptured ${shots.length} screenshots cleanly (0 console errors).\n`);
  } finally {
    try { pw('close'); } catch { /* ignore */ }
  }
}

main().catch((err) => {
  console.error('[Screenshots] FATAL:', err);
  process.exit(1);
});
