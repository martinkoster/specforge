// SPDX-License-Identifier: Apache-2.0
// US-128 AC-5 (NFR-020, NFR-035): the intent workshop is usable with the keyboard only — start, allow the intent write
// with "Always allow for this workshop", answer, undo, finish — and passes the axe contrast check in the light and the
// dark colour scheme (scripted test agent).
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { ElectronApplication, Page } from 'playwright-core';
import { afterAll, describe, expect, it } from 'vitest';
import { contrastViolations, launch, stubFolderPicker, tempProfile } from './e2e-support.js';

let app: ElectronApplication | undefined;
afterAll(async () => {
  await app?.close();
});

const focusedName = (page: Page) =>
  page.evaluate(() => {
    const el = document.activeElement as HTMLElement | null;
    if (!el || el === document.body) return '';
    const labelledBy = el
      .getAttribute('aria-labelledby')
      ?.split(' ')
      .map((id) => document.getElementById(id)?.textContent ?? '')
      .join(' ');
    const label = el.getAttribute('aria-label') ?? labelledBy ?? (el as HTMLInputElement).labels?.[0]?.textContent ?? el.textContent ?? '';
    return label.replace(/\s+/g, ' ').trim();
  });

async function tabTo(page: Page, name: string | RegExp, max = 300): Promise<void> {
  const matches = (text: string) => (typeof name === 'string' ? text === name : name.test(text));
  for (let i = 0; i < max; i++) {
    if (matches(await focusedName(page))) return;
    await page.keyboard.press('Tab');
  }
  throw new Error(`"${String(name)}" is not reachable with the keyboard`);
}

async function press(page: Page, name: string | RegExp): Promise<void> {
  await tabTo(page, name);
  await page.keyboard.press('Enter');
}

async function contrastInBothThemes(page: Page, where: string): Promise<string[]> {
  const violations: string[] = [];
  for (const colorScheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme });
    await page.waitForTimeout(300);
    violations.push(...(await contrastViolations(page)).map((v) => `${colorScheme} ${where}: ${v}`));
  }
  await page.emulateMedia({ colorScheme: 'light' });
  return violations;
}

describe('US-128 AC-5: intent workshop with the keyboard', () => {
  it('starts, answers, undoes and finishes a workshop with the keyboard; contrast passes in both themes', async () => {
    ({ app } = await launch(tempProfile(), { mockAgent: true }));
    const page = (await app.firstWindow()) as Page;
    const parent = mkdtempSync(join(tmpdir(), 'sf-e2e-workshop-'));
    await stubFolderPicker(app, join(parent, 'workshop'));
    await press(page, 'Create new project');
    await press(page, 'Create');
    await page.getByRole('heading', { name: 'Intent' }).waitFor();

    // Develop with AI: the opening turn asks to write the intent skeleton.
    await press(page, 'Develop with AI');
    await page.getByRole('region', { name: 'Dialogue' }).waitFor();
    await page.waitForFunction(
      () => /^[1-9]\d* pending decision/.test(document.querySelector('.pending-decisions')?.textContent ?? ''),
      undefined,
      { timeout: 60_000 },
    );
    await press(page, /pending decisions?$/);
    await press(page, 'Always allow for this workshop');
    await page.keyboard.press('Escape');
    await page.getByRole('heading', { name: /about problem\?/ }).waitFor({ timeout: 60_000 });

    // Answer: the draft shows the Problem section, highlighted; the coverage chip is covered.
    await tabTo(page, 'Your answer');
    await page.keyboard.type('Teams lose track of decisions.');
    await press(page, 'Send');
    const draft = page.getByRole('region', { name: 'Draft' });
    await draft.getByRole('region', { name: 'Problem (changed in the last update)' }).waitFor({ timeout: 60_000 });
    await expect.poll(() => draft.textContent(), { timeout: 30_000 }).toContain('Teams lose track of decisions.');
    await page.getByRole('button', { name: 'Problem: covered' }).waitFor();
    expect(await contrastInBothThemes(page, 'workshop')).toEqual([]);

    // Undo last update restores the skeleton.
    await press(page, 'Undo last update');
    await expect.poll(() => draft.textContent(), { timeout: 30_000 }).not.toContain('Teams lose track of decisions.');

    // US-129: Pause keeps the session; the dashboard offers Resume with the coverage.
    await press(page, 'Pause');
    await page.getByRole('navigation', { name: 'Primary' }).getByRole('button', { name: 'Dashboard' }).click();
    // US-141: the paused workshop is a chip in the focus zone.
    const zone = page.getByRole('region', { name: 'Waiting for you' });
    await zone.getByRole('button', { name: 'Resume the paused workshop (0 of 8 key points)' }).waitFor({ timeout: 30_000 });
    await press(page, 'Resume the paused workshop (0 of 8 key points)');
    await page.getByRole('region', { name: 'Dialogue' }).waitFor();

    // Finish: summary screen with the next steps.
    await press(page, 'Finish workshop');
    const summary = page.getByRole('region', { name: 'Workshop finished' });
    await summary.waitFor();
    await expect.poll(() => summary.textContent(), { timeout: 30_000 }).toContain('Added to Open questions: Problem');
    expect(await contrastInBothThemes(page, 'summary')).toEqual([]);
    await press(page, 'Back to dashboard');
    await page.getByRole('heading', { name: 'Dashboard' }).waitFor();
  }, 300_000);
});
