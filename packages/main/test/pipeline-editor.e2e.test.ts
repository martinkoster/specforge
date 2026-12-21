// SPDX-License-Identifier: Apache-2.0
// US-173 AC-4 end to end: UF-26 without a mouse — Settings → Pipeline, add "Security review" between Build and Test,
// choose its skill and gate, save through the diff preview (US-174), and the board shows the new stage column; the axe contrast check passes on the
// editor in both themes. Focus moves only with Tab / Shift+Tab; every action is a key press.
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { ElectronApplication, Locator, Page } from 'playwright-core';
import { afterEach, describe, expect, it } from 'vitest';
import { contrastViolations, createProject, launch, storyFile, tempProfile } from './e2e-support.js';

let app: ElectronApplication | undefined;
afterEach(async () => {
  await app?.close();
  app = undefined;
});

/** Presses Tab until the target has the focus (Shift+Tab with `back`). */
async function tabTo(page: Page, target: Locator, back = false): Promise<void> {
  for (let i = 0; i < 250; i++) {
    if (await target.evaluate((el) => el === document.activeElement)) return;
    await page.keyboard.press(back ? 'Shift+Tab' : 'Tab');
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

describe('US-173 AC-4: pipeline editor with the keyboard', () => {
  it('adds a stage between Build and Test, saves, shows it on the board and passes the contrast check', async () => {
    ({ app } = await launch(tempProfile(), { mockAgent: true }));
    const page = (await app.firstWindow()) as Page;
    const parent = mkdtempSync(join(tmpdir(), 'sf-e2e-pipeline-'));
    await createProject(app, page, parent, 'Pipeline', { pipeline: 'default' });
    // One story, so the Kanban area is available.
    const stories = join(parent, 'pipeline', 'spec', '04_user_stories');
    mkdirSync(stories, { recursive: true });
    writeFileSync(join(stories, 'US-001.md'), storyFile('US-001', 'Export'));

    await page.keyboard.press('Control+8');
    // US-244: the sections are tabs — Tab reaches the selected one, the arrow keys move (and open) the others.
    const sections = page.getByRole('tablist', { name: 'Settings sections' });
    await sections.waitFor({ timeout: 30_000 });
    await tabTo(page, sections.getByRole('tab', { selected: true }));
    const pipelineTab = sections.getByRole('tab', { name: 'Pipeline' });
    for (let i = 0; i < 10 && (await pipelineTab.getAttribute('aria-selected')) !== 'true'; i++) await page.keyboard.press('ArrowRight');

    const editor = page.getByRole('region', { name: 'Pipeline' });
    const flow = editor.getByRole('list', { name: 'Pipeline flow' });
    await flow.waitFor({ timeout: 30_000 });
    expect(await editor.getByText('Valid', { exact: true }).isVisible()).toBe(true);

    // Add a stage before Test → it is selected and its panel opens.
    await tabTo(page, editor.getByRole('button', { name: 'Add stage before Test' }));
    await page.keyboard.press('Enter');
    const panel = editor.getByRole('complementary', { name: 'Stage New stage' });
    await panel.waitFor();

    await tabTo(page, panel.getByRole('textbox', { name: 'Name', exact: true }));
    await page.keyboard.press('ControlOrMeta+A');
    await page.keyboard.type('Security review');
    const named = editor.getByRole('complementary', { name: 'Stage Security review' });
    await named.waitFor();

    // Skill: the base test skill, picked by typing the start of its label (type-ahead on the closed select; on macOS the
    // arrow keys open the native menu instead of changing the value).
    const skill = named.getByRole('combobox', { name: 'Skill' });
    await tabTo(page, skill);
    expect((await skill.locator('option').allTextContents()).some((l) => l.startsWith('test ·'))).toBe(true);
    await page.keyboard.type('test');
    await expect.poll(() => skill.inputValue()).toBe('test');

    // Gate: automatic after success (arrow keys inside the radio group).
    await tabTo(page, named.getByRole('radio', { name: 'You move it' }));
    await page.keyboard.press('ArrowRight');
    await expect.poll(() => named.getByRole('radio', { name: /^Automatic/ }).isChecked()).toBe(true);

    const cards = flow.getByRole('button', { name: /^\d+ / });
    await expect
      .poll(() => cards.allTextContents())
      .toEqual([
        expect.stringMatching(/^1\s?Design/),
        expect.stringMatching(/^2\s?Build/),
        expect.stringMatching(/^3\s?Security review/),
        expect.stringMatching(/^4\s?Test/),
      ]);
    await expect.poll(() => editor.getByText('Valid', { exact: true }).isVisible(), { timeout: 10_000 }).toBe(true);

    expect(await contrastInBothThemes(page, '.pipeline-editor')).toEqual([]);

    // US-174 AC-1: *Save…* shows the file diff first (a new file for a project on the built-in pipeline).
    await tabTo(page, editor.getByRole('button', { name: 'Save…' }), true);
    await page.keyboard.press('Enter');
    const preview = page.getByRole('dialog', { name: 'Save the pipeline' });
    await preview.getByText('.specforge/pipeline.yaml — new file').waitFor();
    await preview.getByTestId('diff-view').waitFor();
    expect(await contrastInBothThemes(page, '.pipeline-preview')).toEqual([]);
    await tabTo(page, preview.getByRole('button', { name: 'Save', exact: true }));
    await page.keyboard.press('Enter');
    await editor.getByText('Pipeline saved.').waitFor({ timeout: 30_000 });

    // The board has a column for the new stage.
    const kanban = page.getByRole('navigation', { name: 'Primary' }).getByRole('button', { name: 'Kanban' });
    await expect.poll(() => kanban.isEnabled(), { timeout: 30_000 }).toBe(true);
    await page.keyboard.press('Control+5');
    // Narrow windows show empty columns as collapsed strips.
    await page
      .getByRole('region', { name: /^Security review \(/ })
      .or(page.getByRole('button', { name: /^Expand Security review \(/ }))
      .waitFor({ timeout: 30_000 });
  });
});
