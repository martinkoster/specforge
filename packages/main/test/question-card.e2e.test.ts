// SPDX-License-Identifier: Apache-2.0
// US-158 end to end: an "ask3" story makes the scripted agent raise three blocking questions in one batch; the board
// card shows *Awaiting answer · 3*, the question card opens from it, passes the axe contrast check in the light and the
// dark theme, is answered with the keyboard (2 selects, Ctrl+Enter answers all remaining recommended) and the run
// continues to Review; the run panel lists the answered questions.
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

describe('US-158: batched question card', () => {
  it('opens from the board card, is answered by keyboard, the run continues; contrast passes in both themes', async () => {
    ({ app } = await launch(tempProfile(), { mockAgent: true }));
    const page = (await app.firstWindow()) as Page;
    const parent = mkdtempSync(join(tmpdir(), 'sf-e2e-questions-'));
    await createProject(app, page, parent, 'Questions');
    const ws = join(parent, 'questions');
    write(ws, 'spec/02_requirements/functional_requirements.md', '---\nkind: requirements\n---\n### FR-001: Export\n');
    write(
      ws,
      'spec/04_user_stories/US-001.md',
      '---\nkind: story\nid: US-001\ntitle: Export ask3\nstatus: backlog\napproval: approved\nsize: S\n' +
        'requirements: [FR-001]\n---\n## Description\nAs a user I want to export.\n## Acceptance criteria\n- [ ] Export works.\n',
    );
    const kanban = page.getByRole('navigation', { name: 'Primary' }).getByRole('button', { name: 'Kanban' });
    await expect.poll(() => kanban.isEnabled(), { timeout: 30_000 }).toBe(true);
    await kanban.click();
    await waitForColumn(page, 'US-001', 'Backlog');
    await moveTo(page, 'US-001', 'Ready');
    await moveTo(page, 'US-001', 'In Progress');
    await allowPending(page);

    const chip = page.getByRole('button', { name: 'Awaiting answer · 3' });
    await chip.waitFor({ timeout: 60_000 });
    await chip.click();
    const card = page.getByRole('region', { name: /Question 1 of 3/ });
    await card.waitFor({ timeout: 10_000 });
    expect(await card.getByText('Blocking').count()).toBe(1);
    expect(await contrastInBothThemes(page, '.question-dialog')).toEqual([]);

    // Focus starts on the recommended option; 2 picks the second option, Ctrl+Enter answers all remaining.
    expect(await page.evaluate(() => (document.activeElement as HTMLInputElement | null)?.type)).toBe('radio');
    await page.keyboard.press('2');
    expect(await card.getByRole('radio', { name: /Files/ }).isChecked()).toBe(true);
    await page.keyboard.press('Control+Enter');
    await page.getByText('Answers sent — the run continues').waitFor({ timeout: 10_000 });
    await waitForColumn(page, 'US-001', 'Review', 90_000);

    // The run panel's Questions tab keeps the history.
    await page.getByRole('navigation', { name: 'Primary' }).getByRole('button', { name: 'Executions' }).click();
    await page
      .getByRole('button', { name: /US-001/ })
      .first()
      .click();
    await page.getByRole('tab', { name: 'Questions' }).click();
    const history = page.getByRole('list', { name: 'Questions of this run' });
    await history.waitFor({ timeout: 10_000 });
    expect(await history.getByText('Answered', { exact: true }).count()).toBe(3);
    expect(await history.getByText('Files', { exact: true }).count()).toBe(1);
  }, 300_000);
});
