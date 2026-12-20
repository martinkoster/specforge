// SPDX-License-Identifier: Apache-2.0
// US-162 AC-4 end to end: the scripted agent decides two questions itself ("assume" story); the review lists both
// assumptions, one is overridden with the keyboard (Needs correction, the override pre-fills Request corrections), the
// other is confirmed, and the axe contrast check passes in the light and the dark theme.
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

describe('US-162 AC-4: assumptions in the review', () => {
  it('confirms one and overrides the other with the keyboard; the override pre-fills the corrections', async () => {
    ({ app } = await launch(tempProfile(), { mockAgent: true }));
    const page = (await app.firstWindow()) as Page;
    const parent = mkdtempSync(join(tmpdir(), 'sf-e2e-assumptions-'));
    await createProject(app, page, parent, 'Assumptions');
    const ws = join(parent, 'assumptions');
    write(ws, 'spec/02_requirements/functional_requirements.md', '---\nkind: requirements\n---\n### FR-001: List\n');
    write(
      ws,
      'spec/04_user_stories/US-001.md',
      '---\nkind: story\nid: US-001\ntitle: List assume\nstatus: backlog\napproval: approved\nsize: S\n' +
        'requirements: [FR-001]\n---\n## Description\nAs a user I want a list.\n## Acceptance criteria\n- [ ] List works.\n',
    );
    const kanban = page.getByRole('navigation', { name: 'Primary' }).getByRole('button', { name: 'Kanban' });
    await expect.poll(() => kanban.isEnabled(), { timeout: 30_000 }).toBe(true);
    await kanban.click();
    await waitForColumn(page, 'US-001', 'Backlog');
    await moveTo(page, 'US-001', 'Ready');
    await moveTo(page, 'US-001', 'In Progress');
    await allowPending(page);
    await waitForColumn(page, 'US-001', 'Review', 90_000);
    await expect.poll(() => page.getByText('2 assumptions to confirm').count(), { timeout: 30_000 }).toBe(1);

    await page.getByRole('button', { name: 'Open US-001' }).click();
    const panel = page.getByRole('region', { name: 'Review of US-001' });
    const list = panel.getByRole('region', { name: 'Assumptions' });
    await list.waitFor({ timeout: 30_000 });
    expect(await list.getByRole('heading').textContent()).toBe('2 assumptions made by the AI — please confirm');
    expect(await list.getByRole('listitem').count()).toBe(2);
    expect(await contrastInBothThemes(page, '.assumption-list')).toEqual([]);

    // Keyboard: override the first assumption with an own answer.
    await list.getByRole('button', { name: 'Override Which date format should the list use?' }).focus();
    await page.keyboard.press('Enter');
    const own = list.getByRole('textbox', { name: 'Own answer' });
    await own.focus();
    await page.keyboard.type('RFC 2822');
    await list.getByRole('button', { name: 'Save override' }).focus();
    await page.keyboard.press('Enter');
    await list.getByText('Needs correction').waitFor({ timeout: 10_000 });

    // Confirm the second one.
    await list.getByRole('button', { name: 'Confirm Should empty lists show a hint?' }).focus();
    await page.keyboard.press('Enter');
    await expect
      .poll(() => list.getByRole('heading').textContent(), { timeout: 10_000 })
      .toBe('All assumptions are decided — the overridden ones go into the corrections.');
    expect(await contrastInBothThemes(page, '.assumption-list')).toEqual([]);

    await panel.getByRole('button', { name: 'Request corrections…' }).click();
    const feedback = panel.getByRole('textbox', { name: 'Feedback for the agent' });
    await expect.poll(() => feedback.inputValue(), { timeout: 10_000 }).toContain('use "RFC 2822" instead.');
  }, 300_000);
});
