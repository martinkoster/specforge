// SPDX-License-Identifier: Apache-2.0
// US-171 AC-4 end to end: a story runs through the Default pipeline (Design → Build → Test) with the scripted test
// agent; the review shows the stage timeline with *Overall diff* selected, the steps are operated with the keyboard, a
// selected stage shows its sections and the diff of its commit, and the axe contrast check passes in both themes.
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { ElectronApplication, Page } from 'playwright-core';
import { afterEach, describe, expect, it } from 'vitest';
import { allowPending, contrastViolations, createProject, launch, moveTo, tempProfile, waitForColumn } from './e2e-support.js';

let app: ElectronApplication | undefined;
afterEach(async () => {
  await app?.close();
  app = undefined;
});

function write(root: string, rel: string, content: string): void {
  const full = join(root, ...rel.split('/'));
  mkdirSync(join(full, '..'), { recursive: true });
  writeFileSync(full, content);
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

describe('US-171 AC-4: stage timeline in the review', () => {
  it('lists the stages, is operable with the keyboard, shows a stage diff and passes the contrast check', async () => {
    ({ app } = await launch(tempProfile(), { mockAgent: true }));
    const page = (await app.firstWindow()) as Page;
    const parent = mkdtempSync(join(tmpdir(), 'sf-e2e-timeline-'));
    await createProject(app, page, parent, 'Timeline', { pipeline: 'default' });
    const ws = join(parent, 'timeline');
    write(ws, 'spec/02_requirements/functional_requirements.md', '---\nkind: requirements\n---\n### FR-001: Export\n');
    write(
      ws,
      'spec/04_user_stories/US-001.md',
      '---\nkind: story\nid: US-001\ntitle: Export\nstatus: backlog\napproval: approved\nsize: S\n' +
        'requirements: [FR-001]\n---\n## Description\nAs a user I want to export.\n## Acceptance criteria\n- [ ] Export works.\n',
    );
    const kanban = page.getByRole('navigation', { name: 'Primary' }).getByRole('button', { name: 'Kanban' });
    await expect.poll(() => kanban.isEnabled(), { timeout: 30_000 }).toBe(true);
    await kanban.click();
    await waitForColumn(page, 'US-001', 'Backlog');
    await moveTo(page, 'US-001', 'Ready');
    await page.getByRole('combobox', { name: 'Move US-001 to', exact: true }).selectOption({ label: 'Design' });
    await allowPending(page);
    await waitForColumn(page, 'US-001', 'Review', 120_000);

    await page.getByRole('button', { name: 'Open US-001' }).click();
    const panel = page.getByRole('region', { name: 'Review of US-001' });
    const steps = panel.getByRole('tablist', { name: 'Stage timeline' });
    await steps.waitFor({ timeout: 30_000 });
    const tabs = steps.getByRole('tab');
    expect(await tabs.count()).toBe(4);
    expect(await tabs.nth(0).getAttribute('aria-selected')).toBe('true');
    expect(await tabs.nth(0).textContent()).toMatch(/^Overall diff/);
    for (const [i, name] of [
      [1, 'Design'],
      [2, 'Build'],
      [3, 'Test'],
    ] as const) {
      expect(await tabs.nth(i).textContent()).toContain(name);
      expect(await tabs.nth(i).textContent()).toContain('Done');
    }
    // The overall diff lists the story's file.
    await panel
      .getByRole('region', { name: 'Changed files' })
      .getByRole('button', { name: /^Added src\/us-001\.ts/ })
      .waitFor();

    // Keyboard: arrow keys move along the steps and select them.
    await tabs.nth(0).focus();
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('ArrowRight');
    expect(await tabs.nth(2).getAttribute('aria-selected')).toBe('true');
    const build = panel.getByRole('region', { name: 'Stage Build' });
    await build.getByRole('tab', { name: 'Diff' }).waitFor();
    await build.getByRole('button', { name: /^Added src\/us-001\.ts/ }).click();
    await build.getByRole('region', { name: 'Diff of src/us-001.ts' }).waitFor();

    expect(await contrastInBothThemes(page, '.stage-timeline')).toEqual([]);

    await tabs.nth(2).focus();
    await page.keyboard.press('Home');
    expect(await tabs.nth(0).getAttribute('aria-selected')).toBe('true');
  }, 300_000);
});
