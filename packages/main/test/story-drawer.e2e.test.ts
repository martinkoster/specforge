// SPDX-License-Identifier: Apache-2.0
// US-213 (NFR-042, FR-176 – FR-182): the story drawer end to end with the scripted test agent — keyboard-only resize,
// tabs and section editing (only that section changes on disk), Refine with AI → Keep → back to Backlog as Draft, AI
// review → Apply fix, Split story → parts in Backlog with the dependent rewired, Ask in chat, Maximize / Restore; the
// rendered Details within 300 ms (95th percentile of 20 opens) on a 200-story project; axe-core light and dark.
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { ElectronApplication, Locator, Page } from 'playwright-core';
import { afterAll, describe, expect, it } from 'vitest';
import { KEYS, axeViolations, closePendingPanel, dismissToasts, launch, stubFolderPicker, tempProfile } from './e2e-support.js';

let app: ElectronApplication | undefined;
afterAll(async () => {
  await app?.close();
});

const git = (cwd: string, ...args: string[]) => execFileSync('git', args, { cwd, encoding: 'utf8' });
const STORIES = 200;
const id = (n: number) => `US-${String(n).padStart(3, '0')}`;
const story = (n: number, title: string, extra = '', status = 'backlog') =>
  `---\nkind: story\nid: ${id(n)}\ntitle: ${title}\nstatus: ${status}\napproval: approved\nsize: S\nrequirements: [FR-001]\n${extra}---\n` +
  `# ${id(n)}: ${title}\n\n## Description\nAs a user I want ${title.toLowerCase()}.\n\n## Acceptance criteria\n- [ ] AC-1: ${title} works.\n- [ ] AC-2: It is fast.\n`;

const FILES: Record<number, string> = {
  1: 'US-001-login.md',
  2: 'US-002-review-me.md',
  3: 'US-003-split-checkout.md',
  4: 'US-004-receipt.md',
};

function workspace(): string {
  const root = mkdtempSync(join(tmpdir(), 'sf-e2e-drawer-'));
  const write = (rel: string, content: string) => {
    const full = join(root, ...rel.split('/'));
    mkdirSync(join(full, '..'), { recursive: true });
    writeFileSync(full, content);
  };
  write('.specforge/project.yaml', 'id: e2e-drawer\nname: Drawer\nschemaVersion: 1\n');
  write('spec/01_intent/intent.md', '---\nkind: intent\napproval: approved\n---\n# Intent\n\nLog in.\n');
  write(
    'spec/02_requirements/functional_requirements.md',
    '---\nkind: requirements\napproval: approved\n---\n### FR-001: Login\nUsers log in.\n',
  );
  write(`spec/04_user_stories/${FILES[1]}`, story(1, 'Login', '', 'ready'));
  write(`spec/04_user_stories/${FILES[2]}`, story(2, 'Review me'));
  write(`spec/04_user_stories/${FILES[3]}`, story(3, 'Split checkout'));
  write(`spec/04_user_stories/${FILES[4]}`, story(4, 'Receipt', `depends_on:\n  - ${id(3)}\n`));
  for (let n = 5; n <= STORIES; n++) write(`spec/04_user_stories/${id(n)}.md`, story(n, `Story ${n}`, '', n % 2 ? 'backlog' : 'done'));
  git(root, 'init', '-q', '-b', 'main');
  git(root, 'add', '-A');
  git(root, '-c', 'user.name=T', '-c', 'user.email=t@t', 'commit', '-q', '-m', 'specification');
  return root;
}

const file = (root: string, n: number) => readFileSync(join(root, 'spec', '04_user_stories', FILES[n] ?? `${id(n)}.md`), 'utf8');
const drawerOf = (page: Page, storyId: string) => page.getByRole('dialog', { name: new RegExp(`^${storyId} `) });

async function openDrawer(page: Page, storyId: string): Promise<Locator> {
  await page.getByRole('button', { name: `Open ${storyId}`, exact: true }).click();
  const drawer = drawerOf(page, storyId);
  await drawer.getByRole('region', { name: 'Acceptance criteria' }).waitFor({ timeout: 30_000 });
  return drawer;
}

/** Opens the AI ▾ menu with the keyboard and chooses an item. */
async function aiAction(page: Page, drawer: Locator, item: string): Promise<void> {
  await drawer.getByRole('button', { name: 'AI actions' }).focus();
  await page.keyboard.press('Enter');
  const menuItem = page.getByRole('menuitem', { name: item });
  await menuItem.waitFor();
  await menuItem.focus();
  await page.keyboard.press('Enter');
}

/** The drawer covers the header counter: the run row opens the pending decisions; every request is allowed. */
async function allowFromDrawer(page: Page, drawer: Locator): Promise<void> {
  await drawer.getByRole('button', { name: 'Awaiting permission — review' }).click({ timeout: 60_000 });
  const panel = page.getByRole('dialog', { name: /^Pending decisions/ });
  const always = panel.getByRole('button', { name: 'Always allow for this project' });
  await always.first().waitFor({ timeout: 30_000 });
  await always.first().click();
  await closePendingPanel(page);
}

describe('US-213: story drawer end to end', () => {
  it('edits, refines, reviews, splits, asks in chat — keyboard only, fast and accessible', async () => {
    const root = workspace();
    const started = await launch(tempProfile(), { mockAgent: true });
    app = started.app;
    const { page } = started;
    await stubFolderPicker(app, root);
    await page.getByRole('button', { name: 'Open existing project' }).click();
    await page.getByRole('button', { name: 'Close project' }).waitFor({ timeout: 30_000 });
    await page.getByRole('navigation', { name: 'Primary' }).getByRole('button', { name: 'Kanban' }).click();
    await page.getByRole('button', { name: 'Open US-001', exact: true }).waitFor({ timeout: 30_000 });

    // AC-3: the rendered Details within 300 ms after the click (95th percentile of 20 opens, renderer measure).
    for (let i = 0; i < 20; i++) {
      await openDrawer(page, 'US-005');
      await page.keyboard.press('Escape');
      await drawerOf(page, 'US-005').waitFor({ state: 'detached' });
    }
    const durations = await page.evaluate(() =>
      performance.getEntriesByName('specforge:story-drawer:details', 'measure').map((e) => e.duration),
    );
    expect(durations.length).toBeGreaterThanOrEqual(20);
    const sorted = [...durations].sort((a, b) => a - b);
    const p95 = sorted[Math.ceil(sorted.length * 0.95) - 1]!;
    console.log(`US-213 AC-3: story drawer Details p95 ${p95.toFixed(0)} ms`);
    expect(p95).toBeLessThan(300);

    // AC-2: keyboard only — resize, tabs, edit / save a section.
    let drawer = await openDrawer(page, 'US-001');
    const handle = drawer.getByRole('separator', { name: 'Resize story drawer' });
    await handle.focus();
    await page.keyboard.press('ArrowLeft');
    await expect.poll(() => handle.getAttribute('aria-valuenow')).toBe('656');
    await drawer.getByRole('tab', { name: 'Details' }).focus();
    await page.keyboard.press('ArrowRight');
    await expect.poll(() => drawer.getByRole('tab', { name: 'Activity' }).getAttribute('aria-selected')).toBe('true');
    await page.keyboard.press('ArrowLeft');
    await drawer.getByRole('button', { name: 'Edit Acceptance criteria' }).focus();
    await page.keyboard.press('Enter');
    const editor = drawer.locator('.section-editor .rendered-editor-content');
    await editor.waitFor();
    await editor.focus();
    await page.keyboard.press(KEYS.documentEnd);
    await page.keyboard.type(' (under 1 s)');
    await page.keyboard.press('ControlOrMeta+Enter');
    await drawer.locator('.section-editor').waitFor({ state: 'detached' });
    await expect.poll(() => file(root, 1)).toContain('(under 1 s)');
    const diff = git(root, 'diff', '--unified=0', '--', `spec/04_user_stories/${FILES[1]}`)
      .split('\n')
      .filter((l) => /^[-+](?![-+]{2} )/.test(l));
    expect(diff).toEqual(['-- [ ] AC-2: It is fast.', '+- [ ] AC-2: It is fast. (under 1 s)']);

    // AC-1: Refine with AI → Keep → "goes back to Backlog" → Draft in Backlog.
    await aiAction(page, drawer, 'Refine with AI…');
    await drawer.getByRole('textbox', { name: 'Instruction' }).fill('Make AC-2 measurable.');
    await drawer.getByRole('button', { name: 'Start' }).click();
    await allowFromDrawer(page, drawer);
    let review = page.getByRole('dialog', { name: /^Review changes in / });
    await review.waitFor({ timeout: 30_000 });
    await review.getByRole('button', { name: 'Keep', exact: true }).click();
    const confirm = review.getByRole('region', { name: 'Back to Backlog' });
    // Keep asks the core (readiness check) first: allow for a loaded machine.
    await expect
      .poll(() => confirm.textContent(), { timeout: 15_000 })
      .toContain('US-001 goes back to Backlog until you approve it again.');
    await confirm.getByRole('button', { name: 'Keep and move to Backlog' }).click();
    await review.waitFor({ state: 'detached' });
    await expect.poll(() => file(root, 1)).toContain('status: backlog');
    expect(file(root, 1)).toContain('approval: draft');
    expect(file(root, 1)).toContain('Refined with AI.');
    await page.keyboard.press('Escape');

    // AI review → finding → Apply fix (a Backlog story: Keep without confirmation).
    drawer = await openDrawer(page, 'US-002');
    await aiAction(page, drawer, 'AI review');
    const findings = drawer.getByRole('region', { name: 'AI review findings' });
    await findings.waitFor({ timeout: 30_000 });
    await expect.poll(() => findings.textContent()).toContain('AC-1 is not measurable.');
    await findings.getByRole('button', { name: 'Apply fix' }).click();
    review = page.getByRole('dialog', { name: /^Review changes in / });
    await review.waitFor({ timeout: 30_000 });
    await review.getByRole('button', { name: 'Keep', exact: true }).click();
    await review.waitFor({ state: 'detached' });
    await expect.poll(() => findings.textContent()).toContain('Fix applied.');
    await page.keyboard.press('Escape');

    // Split story → two parts in Backlog; the dependent depends on both.
    drawer = await openDrawer(page, 'US-003');
    await aiAction(page, drawer, 'Split story…');
    await drawer.getByRole('button', { name: 'Start' }).click();
    const split = page.getByRole('dialog', { name: 'Split US-003 into 2 stories' });
    await split.waitFor({ timeout: 30_000 });
    expect(await split.textContent()).toContain('US-004 will depend on all parts.');
    await split.getByRole('button', { name: 'Keep', exact: true }).click();
    await split.waitFor({ state: 'detached' });
    await expect.poll(() => drawer.textContent()).toContain('Split into US-201, US-202');
    await page.getByRole('button', { name: 'Open US-201', exact: true }).waitFor();
    expect(await page.getByRole('button', { name: 'Open US-003', exact: true }).count()).toBe(0);
    expect(file(root, 4)).toContain('  - US-201\n  - US-202');
    expect(readFileSync(join(root, 'spec', '04_user_stories', 'US-201-split-checkout-basics.md'), 'utf8')).toContain('split_from: US-003');
    await page.keyboard.press('Escape');

    // AC-4: axe in the drawer and the full view, light and dark; Maximize / Restore by keyboard.
    drawer = await openDrawer(page, 'US-004');
    await dismissToasts(page);
    for (const colorScheme of ['light', 'dark'] as const) {
      await page.emulateMedia({ colorScheme });
      await page.waitForTimeout(300); // colour transitions of the controls
      expect(await axeViolations(page, '.story-drawer')).toEqual([]);
    }
    await drawer.getByRole('button', { name: 'Maximize' }).focus();
    await page.keyboard.press('Enter');
    await expect.poll(() => drawer.getAttribute('class')).toContain('story-full');
    for (const colorScheme of ['light', 'dark'] as const) {
      await page.emulateMedia({ colorScheme });
      await page.waitForTimeout(300); // colour transitions of the controls
      expect(await axeViolations(page, '.story-drawer')).toEqual([]);
    }
    await page.emulateMedia({ colorScheme: 'light' });
    await page.keyboard.press('Escape');
    await expect.poll(() => drawer.getAttribute('class')).not.toContain('story-full');

    // Ask in chat → a thread "US-004: Receipt" with the story attached; nothing is sent.
    await aiAction(page, drawer, 'Ask in chat');
    const attached = page.getByRole('list', { name: 'Attached context' });
    await attached.waitFor({ timeout: 30_000 });
    expect(await attached.textContent()).toContain(`spec/04_user_stories/${FILES[4]}`);
    await page.getByRole('button', { name: 'US-004: Receipt', exact: true }).waitFor();
    await expect.poll(() => page.evaluate(() => document.activeElement?.getAttribute('aria-label'))).toBe('Message');
    expect(await page.getByRole('log', { name: 'Messages' }).locator('li').count()).toBe(0);
  }, 420_000);
});
