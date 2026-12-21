// SPDX-License-Identifier: Apache-2.0
// Shared helpers for the Electron end-to-end tests (Playwright for Electron).
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { _electron as electron, type ElectronApplication, type Page } from 'playwright-core';

export const ROOT = join(__dirname, '..', '..', '..');
export const ELECTRON = createRequire(import.meta.url)('electron') as unknown as string;
const AXE = (createRequire(import.meta.url)('axe-core') as { source: string }).source;

/** A fresh, isolated SpecForge profile (database, secrets) per test file. */
export function tempProfile(): string {
  return mkdtempSync(join(tmpdir(), 'sf-e2e-profile-'));
}

/**
 * Starts the built app in test mode and waits until the renderer is connected and showing either the setup wizard
 * or the application. By default a first-start setup wizard is skipped.
 */
export async function launch(
  userData: string,
  options: { setup?: 'skip' | 'keep'; mockAgent?: boolean; env?: Record<string, string> } = {},
): Promise<{ app: ElectronApplication; page: Page }> {
  const app = await electron.launch({
    executablePath: ELECTRON,
    args: [join(ROOT, 'packages', 'main', 'dist', 'main.js')],
    env: {
      ...process.env,
      SPECFORGE_TEST: '1',
      SPECFORGE_USER_DATA: userData,
      ...(options.mockAgent ? { SPECFORGE_MOCK_AGENT: '1' } : {}),
      ...options.env,
    },
  });
  const page = await app.firstWindow();
  await page.waitForFunction(
    () =>
      document.querySelector('nav[aria-label="Setup steps"]') !== null ||
      (document.querySelector('[data-testid="core-status"]')?.textContent === 'connected' &&
        (document.querySelector('section[aria-label="Start"]') !== null ||
          [...document.querySelectorAll('button')].some((b) => b.textContent === 'Close project'))),
    undefined,
    // The first start after a build can be slow (on-access virus scanning of new files).
    { timeout: 90_000 },
  );
  if ((options.setup ?? 'skip') === 'skip' && (await page.locator('nav[aria-label="Setup steps"]').count()) > 0) {
    await page.getByRole('button', { name: 'Skip setup' }).click();
    await page.getByRole('alertdialog').getByRole('button', { name: 'Skip setup' }).click();
    await page.locator('[data-testid="core-status"]').waitFor();
  }
  return { app, page };
}

/** Replaces the native folder picker so tests can choose folders. */
export async function stubFolderPicker(app: ElectronApplication, folder: string): Promise<void> {
  await app.evaluate(({ dialog }, path) => {
    dialog.showOpenDialog = (async () => ({ canceled: false, filePaths: [path] })) as typeof dialog.showOpenDialog;
  }, folder);
}

/** The Classic pipeline file (US-165): the board's single *In Progress* stage of Releases 1–3. */
export const CLASSIC_PIPELINE_YAML = [
  'version: 1',
  'stages:',
  '  - id: in_progress',
  '    name: In Progress',
  '    skill: implementation',
  '    gate: human',
  '    writeScope: code',
  '',
].join('\n');

/**
 * Creates a project through the start wizard (Git optional) and waits for the Intent phase. The project folder is
 * `parent/<name in lower case, words joined by "-">`, picked folder-first (US-068). New projects use the Default
 * pipeline (FR-138); the journeys of Releases 1–3 pin the Classic pipeline (`pipeline: 'classic'`, the default here),
 * so their board keeps the single *In Progress* column (US-168). The core picks the file up through its watcher.
 */
export async function createProject(
  app: ElectronApplication,
  page: Page,
  parent: string,
  name: string,
  options: { git?: boolean; pipeline?: 'classic' | 'default' } = {},
): Promise<void> {
  const folder = join(parent, name.toLowerCase().replace(/[^a-z0-9]+/g, '-'));
  mkdirSync(folder, { recursive: true });
  await stubFolderPicker(app, folder);
  await page.getByRole('button', { name: 'Create new project' }).click();
  await page.getByRole('textbox', { name: 'Project name' }).fill(name);
  const git = page.getByRole('checkbox', { name: /Initialise Git repository/ });
  if (options.git === false && (await git.isChecked())) await git.uncheck();
  await page.getByRole('button', { name: 'Create', exact: true }).click();
  await page.getByRole('heading', { name: 'Intent' }).waitFor();
  if ((options.pipeline ?? 'classic') === 'classic') writeFileSync(join(folder, '.specforge', 'pipeline.yaml'), CLASSIC_PIPELINE_YAML);
}

/** Answers every relayed permission request of the open project with "Always allow for this project". */
/**
 * `close: false` leaves the panel open — for callers that expect a modal (e.g. the review of a specification run) to
 * open right after the answer and close the panel themselves (closePendingPanel).
 */
export async function allowPending(page: Page, options: { close?: boolean } = {}): Promise<void> {
  // The header counter (the dashboard's runs widget has a button with the same name).
  const counter = page.locator('button.pending-decisions');
  await page.waitForFunction(
    () => /^[1-9]\d* pending decision/.test(document.querySelector('.pending-decisions')?.textContent ?? ''),
    undefined,
    { timeout: 60_000 },
  );
  await counter.click();
  const panel = page.getByRole('dialog', { name: /^Pending decisions/ });
  const always = panel.getByRole('button', { name: 'Always allow for this project' });
  // The panel reads the pending list after it opens: on a slow runner it can still be empty right after the click.
  await always.first().waitFor({ timeout: 30_000 });
  // One prompt at a time: the answered prompt disappears when the pending list is re-read.
  for (let remaining = await always.count(); remaining > 0; remaining = await always.count()) {
    await always.first().click();
    await page.waitForFunction(
      (before) => document.querySelectorAll('[aria-label^="Pending decisions"] .permission-prompt').length < before,
      remaining,
      { timeout: 30_000 },
    );
  }
  if (options.close ?? true) await closePendingPanel(page);
}

/**
 * Closes the pending-decisions panel if it is open. The click is dispatched on the button: a dialog the answered run
 * opens right away (a spec review) lies above the panel, and its overlay would take a pointer click.
 */
export async function closePendingPanel(page: Page): Promise<void> {
  const panel = page.getByRole('dialog', { name: /^Pending decisions/ });
  if ((await panel.count()) > 0) {
    await panel.getByRole('button', { name: 'Close' }).dispatchEvent('click');
    await panel.waitFor({ state: 'detached' });
  }
}

/**
 * Caret keys in editable regions: on macOS, Home/End and Cmd+Home/End scroll instead of moving the caret; Cmd+arrows
 * move it to the line or document start/end.
 */
const mac = process.platform === 'darwin';
export const KEYS = {
  documentStart: mac ? 'Meta+ArrowUp' : 'Control+Home',
  documentEnd: mac ? 'Meta+ArrowDown' : 'Control+End',
  lineStart: mac ? 'Meta+ArrowLeft' : 'Home',
  lineEnd: mac ? 'Meta+ArrowRight' : 'End',
} as const;

/** Dismisses the toasts that stay until dismissed (warnings, errors); they can cover controls on smaller windows. */
export async function dismissToasts(page: Page): Promise<void> {
  const dismiss = page.locator('.toasts').getByRole('button', { name: 'Dismiss' });
  for (let n = await dismiss.count(); n > 0; n = await dismiss.count()) await dismiss.first().click();
}

/** Moves a story with the keyboard-accessible "Move to" control and waits until it left its column. */
export async function moveTo(page: Page, storyId: string, column: 'Ready' | 'In Progress'): Promise<void> {
  await page.getByRole('combobox', { name: `Move ${storyId} to`, exact: true }).selectOption({ label: column });
  // Starting behind an unstarted predecessor asks first (US-043).
  const queueConfirm = page.getByRole('button', { name: 'Queue anyway' });
  await queueConfirm.waitFor({ timeout: 1500 }).then(
    () => queueConfirm.click(),
    () => undefined,
  );
  await waitForColumn(page, storyId, column);
}

/** Waits until the card of `storyId` is in the column whose label contains `column`. */
export async function waitForColumn(page: Page, storyId: string, column: string, timeout = 30_000): Promise<void> {
  await page.waitForFunction(
    ([id, col]) => {
      const card = [...document.querySelectorAll('article')].find((a) => a.getAttribute('aria-label')?.startsWith(`${id} `));
      // Flat board: "Review (2)"; by epic: "EP-001 Accounts · Review (2)".
      const label = card?.closest('section.column')?.getAttribute('aria-label') ?? '';
      return label.startsWith(col!) || label.includes(`· ${col!}`);
    },
    [storyId, column] as const,
    { timeout },
  );
}

/** Label of the column the card of `storyId` is in, or null. */
export function columnOf(page: Page, storyId: string): Promise<string | null> {
  return page.evaluate((id) => {
    const card = [...document.querySelectorAll('article')].find((a) => a.getAttribute('aria-label')?.startsWith(`${id} `));
    return card?.closest('section.column')?.getAttribute('aria-label') ?? null;
  }, storyId);
}

/** An approved Backlog story file (written into the workspace like a user would). */
export function storyFile(id: string, title: string): string {
  return `---\nkind: story\nid: ${id}\ntitle: ${title}\nstatus: backlog\napproval: approved\nsize: S\nrequirements: [FR-001]\n---\n## Description\nAs a user I want ${title.toLowerCase()}.\n## Acceptance criteria\n- [ ] ${title} works.\n`;
}

/** WCAG 2.1 AA colour-contrast violations of the current page (axe-core, NFR-020); `context` limits the check. */
export async function contrastViolations(page: Page, context?: string): Promise<string[]> {
  // Evaluated through the DevTools protocol, so the renderer CSP does not apply.
  await page.evaluate(AXE);
  return page.evaluate(async (selector) => {
    const axe = (
      window as unknown as {
        axe: {
          run(
            context: Document | Element,
            options: object,
          ): Promise<{ violations: { nodes: { target: string[]; failureSummary?: string }[] }[] }>;
        };
      }
    ).axe;
    const scope = selector ? (document.querySelector(selector) ?? document) : document;
    const result = await axe.run(scope, { runOnly: { type: 'rule', values: ['color-contrast'] }, resultTypes: ['violations'] });
    return result.violations.flatMap((v) => v.nodes.map((n) => `${n.target.join(' ')}: ${n.failureSummary ?? ''}`));
  }, context ?? null);
}

/** WCAG 2.1 A/AA violations (all axe-core rules of those levels) inside `context` (US-221 AC-4). */
export async function axeViolations(page: Page, context: string): Promise<string[]> {
  await page.evaluate(AXE);
  return page.evaluate(async (selector) => {
    const axe = (
      window as unknown as {
        axe: {
          run(
            context: Element,
            options: object,
          ): Promise<{ violations: { id: string; nodes: { target: string[]; failureSummary?: string }[] }[] }>;
        };
      }
    ).axe;
    const scope = document.querySelector(selector);
    if (!scope) return [`${selector} not found`];
    const result = await axe.run(scope, {
      runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] },
      resultTypes: ['violations'],
    });
    return result.violations.flatMap((v) => v.nodes.map((n) => `${v.id} ${n.target.join(' ')}: ${n.failureSummary ?? ''}`));
  }, context);
}

/** The Specifications type tab names (D53, US-241). */
export type SpecTabName =
  'Requirements' | 'Design' | 'Epics & Stories' | 'Test concepts' | 'Decisions' | 'Supporting files' | 'Intent & other';

/** US-253: opens a type tab of the Specifications area (the area must be open). */
export async function openSpecTab(page: Page, tab: SpecTabName): Promise<void> {
  await page.getByRole('tablist', { name: 'Specification types' }).getByRole('tab', { name: tab, exact: true }).click();
}

/** US-253: opens a file in its tab — its chip (≤ 8 files) or the searchable picker (more). */
export async function openSpecFile(page: Page, tab: SpecTabName, file: string | RegExp): Promise<void> {
  await openSpecTab(page, tab);
  const chips = page.getByRole('tablist', { name: 'Files' });
  const picker = page.locator('.file-picker-button');
  await chips.or(picker).first().waitFor();
  if ((await chips.count()) > 0) {
    await chips.getByRole('tab', typeof file === 'string' ? { name: file, exact: true } : { name: file }).click();
    return;
  }
  await picker.click();
  await page.getByRole('combobox', { name: 'Search files' }).fill(typeof file === 'string' ? file : file.source.replace(/\\/g, ''));
  await page.getByRole('listbox', { name: 'Files' }).getByRole('option').first().click();
}

/**
 * US-253: starts a generation from a tab's *Generate with AI* panel (expanded first when the tab has files); `target`
 * names the generation target where the tab offers several (Epics & Stories).
 */
export async function generateSpec(page: Page, tab: SpecTabName, target?: string): Promise<void> {
  await openSpecTab(page, tab);
  const panel = page.getByRole('region', { name: 'Generate with AI' });
  const expand = panel.getByRole('button', { name: 'Generate with AI…' });
  if (await expand.isVisible().catch(() => false)) await expand.click();
  const select = panel.getByRole('combobox', { name: 'Target' });
  if (target && (await select.count()) > 0) await select.selectOption({ label: target });
  await panel.getByRole('button', { name: /^Generate( |$)/ }).click();
}
