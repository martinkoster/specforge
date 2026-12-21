// SPDX-License-Identifier: Apache-2.0
// US-221 (NFR-043, FR-183 – FR-187): rendered Markdown editing end to end — keyboard only: edit a paragraph and a
// table cell of a requirements file, switch to Source and back with unsaved edits (Ctrl/Cmd+/ and the tab bar), save →
// `git diff` shows only the changed lines; an imported CRLF story keeps CRLF and its bullets when a task is ticked with
// Space; 50 KB / 200 KB specifications are editable within 500 ms / 2 s (p95 of 10 opens); axe-core finds no WCAG A/AA
// violations in the rendered editor, the properties bar, the table toolbar and the tab bar, light and dark.
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { ElectronApplication, Page } from 'playwright-core';
import { afterAll, describe, expect, it } from 'vitest';
import { axeViolations, KEYS, launch, openSpecFile, type SpecTabName, stubFolderPicker, tempProfile } from './e2e-support.js';

let app: ElectronApplication | undefined;
afterAll(async () => {
  await app?.close();
});

const git = (cwd: string, ...args: string[]) => execFileSync('git', args, { cwd, encoding: 'utf8' });

const REQUIREMENTS =
  '---\nkind: requirements\napproval: draft\n---\n# Requirements\n\nUsers log in.\n\n' +
  '| ID | Priority |\n|----|----------|\n| FR-001 | Must |\n| FR-002 | Should |\n';
const STORY =
  '---\r\nkind: story\r\nid: US-001\r\ntitle: Login\r\nstatus: backlog\r\napproval: draft\r\nsize: S\r\n---\r\n' +
  '## Acceptance criteria\r\n\r\n* [ ] AC-1: first\r\n* [ ] AC-2: second\r\n\r\n## Notes\r\n\r\n*  Keep   the spacing.\r\n';

/** A design file of about `bytes`: sections with formatting, lists and tables. */
function designSpec(bytes: number): string {
  let text = '---\nkind: design\napproval: draft\n---\n# Big design\n\n';
  for (let i = 1; text.length < bytes; i++) {
    text +=
      `## Section ${i}\n\nParagraph ${i} with **bold**, *emphasis* and \`code\` describing the design in enough detail ` +
      `that the file grows to a realistic size.\n\n- item ${i}.1\n- item ${i}.2\n\n| Key | Value |\n|-----|-------|\n| k${i} | v${i} |\n\n`;
  }
  return text;
}

function workspace(): string {
  const root = mkdtempSync(join(tmpdir(), 'sf-e2e-rendered-'));
  const write = (rel: string, content: string) => {
    const full = join(root, ...rel.split('/'));
    mkdirSync(join(full, '..'), { recursive: true });
    writeFileSync(full, content);
  };
  write('.specforge/project.yaml', 'id: e2e-rendered\nname: Rendered\nschemaVersion: 1\n');
  write('spec/01_intent/intent.md', '---\nkind: intent\napproval: approved\n---\n# Intent\n\nLog in.\n');
  write('spec/02_requirements/functional_requirements.md', REQUIREMENTS);
  write('spec/03_design/big.md', designSpec(200_000));
  write('spec/03_design/medium.md', designSpec(50_000));
  write('spec/04_user_stories/US-001-login.md', STORY);
  git(root, 'init', '-q', '-b', 'main');
  git(root, 'add', '-A');
  git(root, '-c', 'user.name=T', '-c', 'user.email=t@t', 'commit', '-q', '-m', 'specification');
  return root;
}

/** Changed lines of a file in `git diff` (without the headers). */
function changedLines(root: string, rel: string): string[] {
  return git(root, 'diff', '--unified=0', '--', rel)
    .split('\n')
    .filter((l) => /^[-+](?![-+]{2} )/.test(l));
}

const rendered = (page: Page) => page.locator('.rendered-editor-content');

async function openArtifact(page: Page, tab: SpecTabName, name: string): Promise<void> {
  await openSpecFile(page, tab, name);
  await rendered(page).waitFor();
}

/** 95th percentile of 10 opens of the rendered view of an artifact (renderer measure, files over `minBytes`). */
async function openTimes(page: Page, name: string, minBytes: number): Promise<number> {
  await openSpecFile(page, 'Design', name);
  await expect.poll(() => rendered(page).locator('h2').count(), { timeout: 30_000 }).toBeGreaterThan(10);
  await rendered(page).focus();
  for (let i = 0; i < 9; i++) {
    await page.keyboard.press('ControlOrMeta+/');
    await page.locator('.cm-content').waitFor();
    await page.keyboard.press('ControlOrMeta+/');
    await rendered(page).waitFor();
  }
  const durations = await page.evaluate(
    (min) =>
      performance
        .getEntriesByName('specforge:rendered-editor:ready', 'measure')
        .filter((e) => {
          const bytes = ((e as PerformanceMeasure).detail as { bytes: number }).bytes;
          return bytes > min && bytes < min * 2;
        })
        .map((e) => e.duration),
    minBytes,
  );
  expect(durations).toHaveLength(10);
  const sorted = [...durations].sort((a, b) => a - b);
  return sorted[Math.ceil(sorted.length * 0.95) - 1]!;
}

describe('US-221: rendered Markdown editing end to end', () => {
  it('edits by keyboard, keeps every unchanged byte, opens large files fast and passes axe-core', async () => {
    const root = workspace();
    const started = await launch(tempProfile());
    app = started.app;
    const { page } = started;
    await stubFolderPicker(app, root);
    await page.getByRole('button', { name: 'Open existing project' }).click();
    await page.getByRole('button', { name: 'Close project' }).waitFor({ timeout: 30_000 });
    await page.getByRole('navigation', { name: 'Primary' }).getByRole('button', { name: 'Specifications' }).click();

    // AC-1/AC-2: a paragraph and a table cell, keyboard only.
    await openArtifact(page, 'Requirements', 'functional_requirements.md');
    await expect.poll(() => rendered(page).locator('td').count()).toBe(4);
    await rendered(page).focus();
    await page.keyboard.press(KEYS.documentEnd);
    await page.keyboard.type(' or Could');
    await page.keyboard.press(KEYS.documentStart);
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press(KEYS.lineEnd);
    await page.keyboard.press('ArrowLeft');
    await page.keyboard.type(' daily');
    await page.getByText('Unsaved changes').waitFor();

    // The table toolbar of the focused table and the properties bar: axe in light and dark (AC-4).
    await page.keyboard.press(KEYS.documentEnd);
    await page.getByRole('toolbar', { name: 'Table' }).waitFor();
    for (const colorScheme of ['light', 'dark'] as const) {
      await page.emulateMedia({ colorScheme });
      await page.waitForTimeout(300); // colour transitions of the controls
      expect(await axeViolations(page, '.markdown-document')).toEqual([]);
    }
    await page.emulateMedia({ colorScheme: 'light' });

    // Source and back with the unsaved edits: Ctrl/Cmd+/ and the tab bar.
    await page.keyboard.press('ControlOrMeta+/');
    await expect.poll(() => page.locator('.cm-content').textContent()).toContain('Users log in daily.');
    expect(await page.locator('.cm-content').textContent()).toContain('Should or Could');
    expect(await axeViolations(page, '.editor-tabbar')).toEqual([]);
    await page.getByRole('tab', { name: 'Rendered' }).focus();
    await page.keyboard.press('Enter');
    await expect.poll(() => rendered(page).textContent()).toContain('Users log in daily.');
    await rendered(page).focus();
    await page.keyboard.press('ControlOrMeta+S');
    await page.getByText('Saved', { exact: true }).waitFor();

    const rel = 'spec/02_requirements/functional_requirements.md';
    const lines = changedLines(root, rel);
    expect(lines.filter((l) => l.startsWith('-'))).toEqual(['-Users log in.', '-| FR-002 | Should |']);
    expect(lines.filter((l) => l.startsWith('+'))).toHaveLength(2);
    expect(lines).toContain('+Users log in daily.');
    expect(lines.find((l) => l.includes('Should or Could'))).toMatch(/^\+\| FR-002 +\| Should or Could +\|$/);

    // AC-1/AC-2: an imported CRLF story — Space at the start of a task item ticks it; CRLF and bullets stay.
    await openArtifact(page, 'Epics & Stories', 'US-001-login.md');
    await expect.poll(() => rendered(page).locator('li[data-item-type="task"]').count()).toBe(2);
    await rendered(page).focus();
    await page.keyboard.press(KEYS.documentStart);
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press(KEYS.lineStart);
    await page.keyboard.press('Space');
    await page.getByText('Unsaved changes').waitFor();
    await page.keyboard.press('ControlOrMeta+S');
    await page.getByText('Saved', { exact: true }).waitFor();
    expect(readFileSync(join(root, 'spec', '04_user_stories', 'US-001-login.md'), 'utf8')).toBe(STORY.replace('* [ ] AC-1', '* [x] AC-1'));

    // AC-3: the rendered view is editable within the budget — 50 KB within 500 ms, 200 KB within 2 s (p95 of 10 opens).
    const big = await openTimes(page, 'big.md', 150_000);
    const medium = await openTimes(page, 'medium.md', 40_000);
    console.log(`US-221 AC-3: rendered editor ready — 200 KB p95 ${big.toFixed(0)} ms, 50 KB p95 ${medium.toFixed(0)} ms`);
    expect(medium).toBeLessThan(500);
    expect(big).toBeLessThan(2_000);
  }, 240_000);
});
