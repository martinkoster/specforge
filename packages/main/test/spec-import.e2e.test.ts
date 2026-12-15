// SPDX-License-Identifier: Apache-2.0
// US-184 AC-1/AC-2/AC-5 (UC-060, D43): import a pmd-like repository end to end with the keyboard — a Git repository
// whose 16 stories were written by Claude skills (no `kind:`, foreign status values, blockers and dependencies sections,
// free epic names). Import mode → summary → board columns, Blocked reasons; *Clear blocked* and Backlog → Ready change
// one line each in `git diff`; the repository's Claude skills are offered for import; contrast in light and dark.
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { ElectronApplication, Locator, Page } from 'playwright-core';
import { afterAll, describe, expect, it } from 'vitest';
import { columnOf, contrastViolations, launch, stubFolderPicker, tempProfile, waitForColumn } from './e2e-support.js';

let app: ElectronApplication | undefined;
afterAll(async () => {
  await app?.close();
});

const git = (cwd: string, ...args: string[]) => execFileSync('git', args, { cwd, encoding: 'utf8' });

async function tabTo(page: Page, target: Locator): Promise<void> {
  for (let i = 0; i < 120; i++) {
    if (await target.evaluate((el) => el === document.activeElement).catch(() => false)) return;
    await page.keyboard.press('Tab');
  }
  throw new Error(`Tab never reached ${String(target)}`);
}

async function contrastInBothThemes(page: Page, selector: string): Promise<string[]> {
  const violations: string[] = [];
  for (const colorScheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme });
    await page.waitForTimeout(300);
    violations.push(...(await contrastViolations(page, selector)).map((v) => `${colorScheme}: ${v}`));
  }
  await page.emulateMedia({ colorScheme: 'light' });
  return violations;
}

/** 16 stories: 4 blocked (with a Blockers section), 4 done, 6 ready for development, 2 to do; two epic names. */
const STATUSES = ['blocked', 'done', 'ready for development', 'ready for development', 'blocked', 'done', 'ready for development', 'to do'];
const status = (n: number) => STATUSES[(n - 1) % STATUSES.length]!;
const id = (n: number) => `US-${String(n).padStart(3, '0')}`;

function fixture(): string {
  const root = mkdtempSync(join(tmpdir(), 'sf-e2e-import-'));
  const write = (rel: string, content: string) => {
    const full = join(root, ...rel.split('/'));
    mkdirSync(join(full, '..'), { recursive: true });
    writeFileSync(full, content);
  };
  write('src/main.ts', 'export {};\n');
  write('spec/01_intent/intent.md', '# PMD intent\n\nManage projects.\n');
  write('spec/02_requirements/README.md', '# Requirements\n');
  write('spec/04_user_stories/README.md', '# Story index\n');
  for (let n = 1; n <= 16; n++) {
    const blockers = status(n) === 'blocked' ? `\n## Blockers\n- Waiting for decision ${n}\n` : '';
    const deps = n > 1 ? `\n## Dependencies\n- ${id(n - 1)} — needs the previous story\n` : '';
    write(
      `spec/04_user_stories/${id(n)}-story-${n}.md`,
      `---\nid: ${id(n)}\ntitle: Story ${n}\nstatus: ${status(n)}\nsize: S\nepic: ${n <= 8 ? 'Plattform' : 'Reporting'}\n---\n\n## Business Value\nValue ${n}.\n${deps}${blockers}`,
    );
  }
  write(
    '.claude/skills/generate-userstories/SKILL.md',
    '---\nname: generate-userstories\ndescription: Writes INVEST user stories.\n---\n\nWrite stories with business value.\n',
  );
  git(root, 'init', '-q', '-b', 'main');
  git(root, 'add', '-A');
  git(root, '-c', 'user.name=T', '-c', 'user.email=t@t', 'commit', '-q', '-m', 'existing project');
  return root;
}

describe('US-184: import an existing specification end to end', () => {
  it('imports, shows the board in mapped columns, changes one line per action and passes contrast checks', async () => {
    const workspace = fixture();
    const started = await launch(tempProfile(), { mockAgent: true });
    app = started.app;
    const { page } = started;

    await stubFolderPicker(app, workspace);
    const adopt = page.getByRole('button', { name: 'Adopt existing code' });
    await tabTo(page, adopt);
    await page.keyboard.press('Enter');

    const dialog = page.getByRole('dialog', { name: 'Import existing specification' });
    await dialog.waitFor({ timeout: 30_000 });
    expect(await dialog.getByRole('textbox', { name: 'Specification folder' }).inputValue()).toBe('spec');
    await dialog.getByText('1 intent · 16 stories').waitFor({ timeout: 30_000 });
    expect(await dialog.getByRole('combobox', { name: 'Column for "blocked" (4 stories)' }).inputValue()).toBe('backlog_blocked');
    expect(await dialog.getByRole('combobox', { name: 'Column for "ready for development" (6 stories)' }).inputValue()).toBe('ready');
    expect(await dialog.getByRole('checkbox', { name: /Analyse the codebase now/ }).isChecked()).toBe(false);
    expect(await dialog.getByRole('checkbox', { name: 'Stories' }).isChecked()).toBe(true);
    expect(await contrastInBothThemes(page, '[role="dialog"]')).toEqual([]);

    const importButton = dialog.getByRole('button', { name: 'Import', exact: true });
    await expect.poll(() => importButton.isEnabled(), { timeout: 30_000 }).toBe(true);
    await tabTo(page, importButton);
    await page.keyboard.press('Enter');

    const summary = page.getByRole('dialog', { name: 'Specification imported' });
    await summary.waitFor({ timeout: 30_000 });
    expect(await summary.getByText('Backlog 6 · Ready 6 · In Progress 0 · Review 0 · Done 4 · 4 blocked').isVisible()).toBe(true);
    expect(await summary.getByText('Plattform, Reporting').isVisible()).toBe(true);
    // Only .specforge/ is new; the user's files are untouched.
    expect(git(workspace, 'status', '--porcelain')).toBe('?? .specforge/\n');
    const openBoard = summary.getByRole('button', { name: 'Open the board' });
    await openBoard.focus();
    await page.keyboard.press('Enter');

    await waitForColumn(page, 'US-016', 'Backlog');
    for (let n = 1; n <= 16; n++) {
      const expected = { blocked: 'Backlog', done: 'Done', 'ready for development': 'Ready', 'to do': 'Backlog' }[status(n)]!;
      expect(await columnOf(page, id(n)), id(n)).toMatch(new RegExp(`(^|· )${expected}`));
    }
    const blocked = page.getByRole('article', { name: 'US-001 Story 1' });
    expect(await blocked.getByText('Waiting for decision 1').isVisible()).toBe(true);

    // AC-2: Clear blocked, then Backlog → Ready — one changed line each.
    const clear = page.getByRole('button', { name: 'Clear blocked: US-001' });
    await clear.focus();
    await page.keyboard.press('Enter');
    await blocked.getByText('Waiting for decision 1').waitFor({ state: 'detached', timeout: 30_000 });
    const file = 'spec/04_user_stories/US-001-story-1.md';
    expect(git(workspace, 'diff', '--numstat', '--', file).trim()).toBe(`1\t1\t${file}`);
    expect(git(workspace, 'diff', '-U0', '--', file)).toMatch(/-status: blocked\n\+status: to do\n/);
    git(workspace, '-c', 'user.name=T', '-c', 'user.email=t@t', 'commit', '-q', '-am', 'unblocked');

    const move = page.getByRole('combobox', { name: 'Move US-001 to', exact: true });
    await move.focus();
    await move.selectOption({ label: 'Ready' });
    await waitForColumn(page, 'US-001', 'Ready');
    expect(git(workspace, 'diff', '--numstat', '--', file).trim()).toBe(`1\t1\t${file}`);
    expect(git(workspace, 'diff', '-U0', '--', file)).toMatch(/-status: to do\n\+status: ready for development\n/);

    // AC-1: the repository's Claude skills are offered for import; AC-5: the mapping editor passes the contrast check.
    await page.keyboard.press('Control+8');
    const sections = page.getByRole('navigation', { name: 'Settings sections' });
    await sections.waitFor({ timeout: 30_000 });
    const skillsNav = sections.getByRole('button', { name: 'Skills' });
    await skillsNav.focus();
    await page.keyboard.press('Enter');
    const importSkills = page.getByRole('button', { name: 'Import Claude skills' });
    await importSkills.focus();
    await page.keyboard.press('Enter');
    const skillDialog = page.getByRole('dialog', { name: 'Import Claude skills' });
    await skillDialog.getByRole('checkbox', { name: 'Import generate-userstories' }).waitFor({ timeout: 30_000 });
    await page.keyboard.press('Escape');
    await skillDialog.waitFor({ state: 'detached' });

    const mappingNav = sections.getByRole('button', { name: 'Specification mapping' });
    await mappingNav.focus();
    await page.keyboard.press('Enter');
    const editor = page.getByRole('region', { name: 'Specification mapping' });
    await editor.getByRole('group', { name: 'Artifact patterns' }).waitFor({ timeout: 30_000 });
    await editor.getByText('From .specforge/mapping.yaml').waitFor();
    expect(await contrastInBothThemes(page, '#settings-mapping')).toEqual([]);
  }, 300_000);
});
