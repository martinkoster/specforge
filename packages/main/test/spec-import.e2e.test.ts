// SPDX-License-Identifier: Apache-2.0
// US-184 AC-1/AC-2/AC-5 (UC-060, D43): import a pmd-like repository end to end with the keyboard — a Git repository
// whose 16 stories were written by Claude skills (no `kind:`, foreign status values, blockers and dependencies sections,
// free epic names). Import mode → summary → board columns, Blocked reasons; *Clear blocked* and Backlog → Ready change
// one line each in `git diff`; the repository's Claude skills are offered for import; contrast in light and dark.
// US-191 (D44): like pmd, no story uses *ready for development* — only the story skill declares it, and it becomes the
// value written for Ready; Classic is pinned by default; a story whose blockers only name stories (US-017) gets no Blocked
// marker; *Clear blocked* also removes the Blockers section; the dialog keeps Cancel / Import visible at 1280 × 800.
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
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

/** 16 stories: 4 blocked (with a Blockers section), 4 done, 8 to do; two epic names. US-017 only waits for US-016. */
const STATUSES = ['blocked', 'done', 'to do', 'to do', 'blocked', 'done', 'to do', 'to do'];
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
  // US-194: the project's own backlog index, kept in step with SpecForge's status writes.
  const rows = Array.from({ length: 16 }, (_, i) => `| ${id(i + 1)} | Story ${i + 1} | ${status(i + 1)} |`).join('\n');
  write(
    'spec/04_user_stories/backlog.md',
    `# Backlog\n\n| Status | Count |\n|---|---|\n| to do | 8 |\n| blocked | 4 |\n| done | 4 |\n| **Total** | **16** |\n\n| ID | Title | Status |\n|---|---|---|\n${rows}\n`,
  );
  write(
    'spec/04_user_stories/US-017-story-17.md',
    `---\nid: US-017\ntitle: Story 17\nstatus: blocked\nsize: S\nepic: Reporting\n---\n\n## Business Value\nValue 17.\n\n## Dependencies\n- US-016 — needs the previous story\n\n## Blockers\n- Waiting for US-016.\n`,
  );
  write(
    '.claude/skills/generate-userstories/SKILL.md',
    '---\nname: generate-userstories\ndescription: Writes INVEST user stories.\n---\n\nWrite stories with business value.\n' +
      'New stories get the status `ready for development`, finished ones `done`.\n',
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
    await dialog.getByText('1 intent · 17 stories').waitFor({ timeout: 30_000 });
    expect(await dialog.getByRole('combobox', { name: 'Column for "blocked" (5 stories)' }).inputValue()).toBe('backlog_blocked');
    // US-191 AC-1: the value written for Ready comes from the story skill; Classic is the default workflow.
    expect(await dialog.getByRole('textbox', { name: 'Value written for Ready' }).inputValue()).toBe('ready for development');
    expect(await dialog.getByRole('radio', { name: 'Classic (In Progress)' }).isChecked()).toBe(true);
    await dialog.getByText('1 story only waits for dependencies (no Blocked marker): US-017').waitFor();
    // US-190 AC-3: at 1280 × 800 the footer stays inside the window while the dialog scrolls.
    await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]!.setContentSize(1280, 800));
    await dialog.evaluate((el) => el.scrollTo(0, 0));
    const footerBox = await dialog.getByRole('button', { name: 'Import', exact: true }).boundingBox();
    expect(footerBox && footerBox.y + footerBox.height).toBeLessThanOrEqual(800);
    expect(await dialog.getByRole('checkbox', { name: /Analyse the codebase now/ }).isChecked()).toBe(false);
    expect(await dialog.getByRole('checkbox', { name: 'Stories' }).isChecked()).toBe(true);
    expect(await contrastInBothThemes(page, '[role="dialog"]')).toEqual([]);

    const importButton = dialog.getByRole('button', { name: 'Import', exact: true });
    await expect.poll(() => importButton.isEnabled(), { timeout: 30_000 }).toBe(true);
    await tabTo(page, importButton);
    await page.keyboard.press('Enter');

    const summary = page.getByRole('dialog', { name: 'Specification imported' });
    await summary.waitFor({ timeout: 30_000 });
    expect(await summary.getByText('Backlog 13 · Ready 0 · In Progress 0 · Review 0 · Done 4 · 4 blocked').isVisible()).toBe(true);
    expect(await summary.getByText('Plattform, Reporting').isVisible()).toBe(true);
    // Only .specforge/ is new; the user's files are untouched.
    expect(git(workspace, 'status', '--porcelain')).toBe('?? .specforge/\n');
    expect(existsSync(join(workspace, '.specforge', 'pipeline.yaml'))).toBe(true);
    const openBoard = summary.getByRole('button', { name: 'Open the board' });
    await openBoard.focus();
    await page.keyboard.press('Enter');

    await waitForColumn(page, 'US-016', 'Backlog');
    // Classic: one In Progress column (an empty column may be a collapsed strip).
    await page.locator('section[aria-label*="In Progress ("], button.column-strip[aria-label*="In Progress ("]').first().waitFor();
    expect(await page.locator('section[aria-label*="Design ("], button.column-strip[aria-label*="Design ("]').count()).toBe(0);
    expect(await columnOf(page, 'US-017')).toMatch(/(^|· )Backlog/);
    expect(await page.getByRole('button', { name: 'Clear blocked: US-017' }).count()).toBe(0);
    for (let n = 1; n <= 16; n++) {
      const expected = { blocked: 'Backlog', done: 'Done', 'to do': 'Backlog' }[status(n)]!;
      expect(await columnOf(page, id(n)), id(n)).toMatch(new RegExp(`(^|· )${expected}`));
    }
    const blocked = page.getByRole('article', { name: 'US-001 Story 1' });
    expect(await blocked.getByText('Waiting for decision 1').isVisible()).toBe(true);

    // US-191 AC-2: Clear blocked (also removing the Blockers section), then Backlog → Ready.
    const clear = page.getByRole('button', { name: 'Clear blocked: US-001' });
    await clear.focus();
    await page.keyboard.press('Enter');
    const confirm = page.getByRole('dialog', { name: 'Clear the Blocked marker of US-001?' });
    await confirm.waitFor({ timeout: 30_000 });
    expect(await confirm.getByRole('checkbox', { name: 'Also remove the Blockers section' }).isChecked()).toBe(true);
    expect(await contrastInBothThemes(page, '[role="dialog"]')).toEqual([]);
    const confirmClear = confirm.getByRole('button', { name: 'Clear blocked' });
    await confirmClear.focus();
    await page.keyboard.press('Enter');
    await blocked.getByText('Waiting for decision 1').waitFor({ state: 'detached', timeout: 30_000 });
    const file = 'spec/04_user_stories/US-001-story-1.md';
    const changed = git(workspace, 'diff', '-U0', '--', file)
      .split('\n')
      .filter((l) => /^[-+]/.test(l) && !/^(---|\+\+\+) /.test(l));
    expect(changed.filter((l) => l.startsWith('+'))).toEqual(['+status: to do']);
    expect(changed.filter((l) => l.startsWith('-') && l.trim() !== '-')).toEqual([
      '-status: blocked',
      '-## Blockers',
      '-- Waiting for decision 1',
    ]);
    git(workspace, '-c', 'user.name=T', '-c', 'user.email=t@t', 'commit', '-q', '-am', 'unblocked');

    const move = page.getByRole('combobox', { name: 'Move US-001 to', exact: true });
    await move.focus();
    await move.selectOption({ label: 'Ready' });
    await waitForColumn(page, 'US-001', 'Ready');
    expect(git(workspace, 'diff', '--numstat', '--', file).trim()).toBe(`1\t1\t${file}`);
    expect(git(workspace, 'diff', '-U0', '--', file)).toMatch(/-status: to do\n\+status: ready for development\n/);
    // US-194 (FR-167): the backlog index follows — the story's row and the status counts, nothing else.
    const index = 'spec/04_user_stories/backlog.md';
    const indexLines = git(workspace, 'diff', '-U0', '--', index)
      .split('\n')
      .filter((l) => /^[-+]/.test(l) && !/^(---|\+\+\+) /.test(l));
    expect(indexLines).toEqual([
      '-| to do | 9 |',
      '+| to do | 8 |',
      '+| ready for development | 1 |',
      '-| US-001 | Story 1 | to do |',
      '+| US-001 | Story 1 | ready for development |',
    ]);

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
