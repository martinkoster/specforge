// SPDX-License-Identifier: Apache-2.0
// US-237 (D51, FR-189 – FR-193, NFR-043): the formatting toolbar end to end — bold a word, make a heading and a bullet
// list (keyboard only: Alt+F10, arrows, Enter), insert a 3 × 2 table, add a column and centre it, insert an image from
// a file, insert the next FR ID and a reference, bold a word in Source; save → `git diff` shows only the changed
// blocks. A story gets its missing required section. axe-core finds no violation in the toolbar, the table toolbar, the
// size grid, the image dialog and the reference popover (light and dark); hovering Bold shows *Bold (Ctrl+B)* / ⌘B.
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { ElectronApplication, Page } from 'playwright-core';
import { afterAll, describe, expect, it } from 'vitest';
import { axeViolations, KEYS, launch, openSpecFile, stubFolderPicker, tempProfile } from './e2e-support.js';

let app: ElectronApplication | undefined;
afterAll(async () => {
  await app?.close();
});

const git = (cwd: string, ...args: string[]) => execFileSync('git', args, { cwd, encoding: 'utf8' });
const mac = process.platform === 'darwin';

const REQUIREMENTS =
  '---\nkind: requirements\napproval: draft\n---\n# Requirements\n\nUsers log in.\n\nOverview\n\nLogin works.\n\n' +
  '### FR-001: Login\n\nThe user logs in.\n\n### FR-002: Logout\n\nThe user logs out.\n';
const STORY =
  '---\nkind: story\nid: US-001\ntitle: Login\nstatus: backlog\napproval: draft\nsize: S\n---\n' +
  '## Description\n\nAs a user I want to log in.\n';
// A 1 × 1 PNG.
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');

function workspace(): string {
  const root = mkdtempSync(join(tmpdir(), 'sf-e2e-format-'));
  const write = (rel: string, content: string | Buffer) => {
    const full = join(root, ...rel.split('/'));
    mkdirSync(join(full, '..'), { recursive: true });
    writeFileSync(full, content);
  };
  write('.specforge/project.yaml', 'id: e2e-format\nname: Format\nschemaVersion: 1\n');
  write('spec/01_intent/intent.md', '---\nkind: intent\napproval: approved\n---\n# Intent\n\nLog in.\n');
  write('spec/02_requirements/functional_requirements.md', REQUIREMENTS);
  write('spec/04_user_stories/US-001-login.md', STORY);
  git(root, 'init', '-q', '-b', 'main');
  git(root, 'add', '-A');
  git(root, '-c', 'user.name=T', '-c', 'user.email=t@t', 'commit', '-q', '-m', 'specification');
  return root;
}

function changedLines(root: string, rel: string): string[] {
  return git(root, 'diff', '--unified=0', '--', rel)
    .split('\n')
    .filter((l) => /^[-+](?![-+]{2} )/.test(l));
}

const rendered = (page: Page) => page.locator('.rendered-editor-content');
const toolbar = (page: Page) => page.getByRole('toolbar', { name: 'Formatting' });
const tool = (page: Page, name: string) => toolbar(page).getByRole('button', { name, exact: true });

async function axeBothThemes(page: Page, context: string): Promise<void> {
  for (const colorScheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme });
    await page.waitForTimeout(300); // colour transitions of the controls
    expect(await axeViolations(page, context), `${context} (${colorScheme})`).toEqual([]);
  }
  await page.emulateMedia({ colorScheme: 'light' });
}

/**
 * Runs a toolbar action: inline, or from *More formatting* when the editor is narrower than 560 px (US-236 AC-2 — the
 * Specifications area's editor column usually is).
 */
async function runTool(page: Page, name: string): Promise<void> {
  if (await tool(page, name).isVisible()) {
    await tool(page, name).click();
    return;
  }
  await tool(page, 'More formatting').click();
  await page.getByRole('menu').getByRole('menuitem', { name, exact: true }).click();
}

/** Puts the caret at the start of the rendered block with this text. */
async function caretAt(page: Page, text: string): Promise<void> {
  await rendered(page).getByText(text, { exact: true }).first().click();
  await page.keyboard.press(KEYS.lineStart);
}

/** Alt+F10, then ArrowRight until the toolbar item with this name has the focus, then Enter (US-228 AC-4). */
async function runByKeyboard(page: Page, name: string): Promise<void> {
  await page.keyboard.press('Alt+F10');
  await page.keyboard.press('Home');
  for (let i = 0; i < 30; i++) {
    const label = await page.evaluate(() => document.activeElement?.getAttribute('aria-label'));
    if (label === name) break;
    await page.keyboard.press('ArrowRight');
  }
  expect(await page.evaluate(() => document.activeElement?.getAttribute('aria-label'))).toBe(name);
  await page.keyboard.press('Enter');
}

describe('US-237: the formatting toolbar end to end', () => {
  it('formats, inserts tables, images, sections, IDs and references; only changed blocks differ; axe clean', async () => {
    const root = workspace();
    const started = await launch(tempProfile());
    app = started.app;
    const { page } = started;
    await stubFolderPicker(app, root);
    await page.getByRole('button', { name: 'Open existing project' }).click();
    await page.getByRole('button', { name: 'Close project' }).waitFor({ timeout: 30_000 });
    await page.getByRole('navigation', { name: 'Primary' }).getByRole('button', { name: 'Specifications' }).click();
    await openSpecFile(page, 'Requirements', 'functional_requirements.md');
    await rendered(page).waitFor();

    // AC-2: keyboard only — select "Users", Alt+F10 → Bold; a bullet list from "Login works.".
    await caretAt(page, 'Users log in.');
    await page.keyboard.press(mac ? 'Alt+Shift+ArrowRight' : 'Control+Shift+ArrowRight');
    await toolbar(page).waitFor();
    await runByKeyboard(page, 'Bold');
    await expect.poll(() => rendered(page).locator('strong').first().textContent()).toMatch(/^Users\s?$/);
    expect(await page.evaluate(() => !!document.activeElement?.closest('.rendered-editor-content'))).toBe(true);
    await caretAt(page, 'Login works.');
    await runByKeyboard(page, 'Bullet list');
    await expect.poll(() => rendered(page).locator('ul li').count()).toBe(1);
    expect(await axeViolations(page, '.format-toolbar')).toEqual([]);
    await axeBothThemes(page, '.format-toolbar');

    // AC-4: the Bold tooltip with its shortcut.
    await tool(page, 'Bold').hover();
    await page.getByRole('tooltip').waitFor({ timeout: 5_000 });
    expect(await page.getByRole('tooltip').textContent()).toBe(mac ? 'Bold (⌘B)' : 'Bold (Ctrl+B)');

    // AC-1: a heading from the block select.
    await caretAt(page, 'Overview');
    await toolbar(page).getByRole('combobox', { name: 'Block type' }).selectOption('h2');
    await rendered(page).locator('h2', { hasText: 'Overview' }).waitFor();

    // AC-1: a 3 × 2 table (size grid), a column added and centred with the table toolbar.
    await caretAt(page, 'The user logs out.');
    await page.keyboard.press(KEYS.lineEnd);
    await runTool(page, 'Table');
    await page.getByRole('grid').waitFor();
    await axeBothThemes(page, '.format-popover');
    // The grid has the focus: 2 × 2 → 3 × 2 with ArrowRight (the mouse path is covered by the UI tests).
    // The pointer may rest over the grid (it opened under it) and set a size: hover the 3 × 2 cell, Enter inserts.
    await page.getByRole('gridcell', { name: '3 × 2' }).hover();
    await page.getByText('3 × 2', { exact: true }).waitFor();
    await page.getByRole('grid').press('Enter');
    await expect.poll(() => rendered(page).locator('table th').count()).toBe(3);
    await rendered(page).locator('table th').first().click();
    const tableBar = page.getByRole('toolbar', { name: 'Table' });
    await tableBar.waitFor();
    await tableBar.getByRole('button', { name: 'Insert column right' }).click();
    await expect.poll(() => rendered(page).locator('table th').count()).toBe(4);
    await tableBar.getByRole('button', { name: 'Align column centre' }).click();
    await expect.poll(() => tableBar.getByRole('button', { name: 'Align column centre' }).getAttribute('aria-pressed')).toBe('true');
    await axeBothThemes(page, '.table-toolbar');

    // AC-1: an image from a file — alt text, stored under spec/assets, shown in the rendered view.
    await rendered(page).getByText('log in.', { exact: false }).first().click();
    await page.keyboard.press(KEYS.lineEnd);
    await toolbar(page).waitFor();
    const imageFile = join(root, '..', `${root.split(/[\\/]/).pop()}-login.png`);
    writeFileSync(imageFile, PNG);
    await page.locator('input.format-file').setInputFiles(imageFile);
    const dialog = page.getByRole('dialog', { name: 'Insert image' });
    await dialog.waitFor();
    await axeBothThemes(page, '.image-dialog');
    await dialog.getByRole('textbox', { name: /Alternative text/ }).fill('Login screen');
    await dialog.getByRole('button', { name: 'Insert' }).click();
    await rendered(page).locator('img[alt="Login screen"]').waitFor();

    // AC-1: the next FR ID and a reference, after "The user logs in.".
    await rendered(page).getByText('The user logs in.', { exact: true }).click();
    await page.keyboard.press(KEYS.lineEnd);
    await page.keyboard.type(' Next: ');
    await runTool(page, 'Next ID');
    await expect.poll(() => rendered(page).textContent()).toContain('Next: FR-003');
    await page.keyboard.type(' see ');
    await runTool(page, 'Reference');
    const reference = page.getByRole('dialog', { name: 'Insert reference' });
    await reference.getByRole('combobox').fill('Logout');
    await reference.getByRole('option', { name: /FR-002/ }).waitFor();
    await axeBothThemes(page, '.format-popover');
    await page.keyboard.press('Enter');
    await expect.poll(() => rendered(page).textContent()).toContain('see FR-002');

    // AC-1: Source — bold the last word with the toolbar.
    await page.keyboard.press('ControlOrMeta+/');
    await page.locator('.cm-content').waitFor();
    await page.locator('.cm-line', { hasText: 'The user logs out.' }).click();
    await page.keyboard.press(KEYS.lineEnd);
    await page.keyboard.press('ArrowLeft');
    await page.keyboard.press(mac ? 'Alt+Shift+ArrowLeft' : 'Control+Shift+ArrowLeft');
    await tool(page, 'Bold').click();
    await expect.poll(() => page.locator('.cm-content').textContent()).toContain('The user logs **out**.');
    await page.keyboard.press('ControlOrMeta+S');
    await page.getByText('Saved', { exact: true }).waitFor();

    const rel = 'spec/02_requirements/functional_requirements.md';
    const removed = changedLines(root, rel).filter((l) => l.startsWith('-'));
    expect(removed.sort()).toEqual(['-Login works.', '-Overview', '-The user logs in.', '-The user logs out.', '-Users log in.'].sort());
    const saved = readFileSync(join(root, ...rel.split('/')), 'utf8');
    expect(saved).toContain('**Users** log in.![Login screen](../assets/');
    expect(saved).toContain('## Overview');
    expect(saved).toMatch(/\n[-*] Login works\.\n/);
    expect(saved).toMatch(/\n\| :-+: \| -+ \| -+ \| -+ \|\n/); // US-231 AC-3: only the centred column
    expect(saved).toMatch(/!\[Login screen\]\(\.\.\/assets\/[\w-]+\.png\)/);
    expect(saved).toContain('The user logs in. Next: FR-003 see FR-002');
    expect(saved.startsWith('---\nkind: requirements\napproval: draft\n---\n# Requirements\n\n')).toBe(true);
    expect(existsSync(join(root, 'spec', 'assets'))).toBe(true);

    // US-234: the story's missing required section.
    await openSpecFile(page, 'Epics & Stories', 'US-001-login.md');
    await page.locator('.artifact-editor').getByText('04_user_stories/US-001-login.md').waitFor();
    await page.getByRole('tab', { name: 'Rendered' }).click();
    await rendered(page).getByText('As a user I want to log in.').click();
    await runTool(page, 'Insert section');
    const sections = page.getByRole('dialog', { name: 'Insert section' });
    await sections.getByRole('button', { name: /Acceptance criteria/ }).click();
    await rendered(page).locator('h2', { hasText: 'Acceptance criteria' }).waitFor();
    await page.keyboard.press('ControlOrMeta+S');
    await page.getByText('Saved', { exact: true }).waitFor();
    expect(readFileSync(join(root, 'spec', '04_user_stories', 'US-001-login.md'), 'utf8')).toBe(
      STORY + '\n## Acceptance criteria\n\nWrite the acceptance criteria here.\n',
    );
  }, 240_000);
});
