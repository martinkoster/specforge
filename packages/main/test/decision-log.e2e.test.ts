// SPDX-License-Identifier: Apache-2.0
// US-152 AC-5 end to end: an implementation skill with rules; the scripted agent reports a deviation and a decision citing
// an unknown rule ("deviate unknownrule" story); the review shows the decision log, operable with the keyboard, and the
// axe contrast check passes in the light and the dark theme.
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

describe('US-152 AC-5: decision log in the review', () => {
  it('shows the rule groups with the deviation and the unknown rule, toggles with the keyboard, contrast passes', async () => {
    ({ app } = await launch(tempProfile(), { mockAgent: true }));
    const page = (await app.firstWindow()) as Page;
    const parent = mkdtempSync(join(tmpdir(), 'sf-e2e-decisions-'));
    await createProject(app, page, parent, 'Decisions');
    const ws = join(parent, 'decisions');
    write(ws, 'spec/02_requirements/functional_requirements.md', '---\nkind: requirements\n---\n### FR-001: Export\n');
    write(
      ws,
      '.specforge/skills/impl/SKILL.md',
      '---\nname: impl\ndescription: Our rules\nartifact: implementation\nmode: replace\n' +
        'rules:\n  - { id: IMP-1, text: Write the failing tests first }\n---\nKeep it tidy.\n',
    );
    write(
      ws,
      'spec/04_user_stories/US-001.md',
      '---\nkind: story\nid: US-001\ntitle: Export deviate unknownrule\nstatus: backlog\napproval: approved\nsize: S\n' +
        'requirements: [FR-001]\n---\n## Description\nAs a user I want to export.\n## Acceptance criteria\n- [ ] Export works.\n',
    );
    const kanban = page.getByRole('navigation', { name: 'Primary' }).getByRole('button', { name: 'Kanban' });
    await expect.poll(() => kanban.isEnabled(), { timeout: 30_000 }).toBe(true);
    await kanban.click();
    await waitForColumn(page, 'US-001', 'Backlog');
    await moveTo(page, 'US-001', 'Ready');
    await moveTo(page, 'US-001', 'In Progress');
    await allowPending(page);
    await waitForColumn(page, 'US-001', 'Review', 90_000);

    await page.getByRole('button', { name: 'Open US-001' }).click();
    const panel = page.getByRole('region', { name: 'Review of US-001' });
    const log = panel.getByRole('region', { name: 'Decision log' });
    await log.waitFor({ timeout: 30_000 });
    // Attention items: expanded by default; the IMP-1 group carries the deviation, ZZ-404 is an unknown rule.
    const toggle = log.getByRole('button', { name: /Decision log/ });
    expect(await toggle.getAttribute('aria-expanded')).toBe('true');
    expect(await log.getByRole('group').allTextContents()).toEqual([
      expect.stringMatching(/^IMP-1 Write the failing tests first.*Deviation/),
      expect.stringMatching(/^ZZ-404 Unknown rule.*Unknown rule ZZ-404/),
    ]);
    expect(await contrastInBothThemes(page, '.decision-log')).toEqual([]);

    // Keyboard: focus the toggle and collapse / expand it.
    await toggle.focus();
    await page.keyboard.press('Enter');
    expect(await toggle.getAttribute('aria-expanded')).toBe('false');
    await page.keyboard.press('Space');
    expect(await toggle.getAttribute('aria-expanded')).toBe('true');
  }, 300_000);
});
