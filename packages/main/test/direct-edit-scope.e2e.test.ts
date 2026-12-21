// SPDX-License-Identifier: Apache-2.0
// End-to-end (US-137, FR-114): saving an approved requirements file that adds a new requirement heading suggests a
// feature intent; *Create feature* opens the feature wizard with the added text, *Save anyway* saves the edit.
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { ElectronApplication, Page } from 'playwright-core';
import { afterAll, describe, expect, it } from 'vitest';
import { launch, openSpecFile, stubFolderPicker, tempProfile } from './e2e-support.js';

let app: ElectronApplication | undefined;
afterAll(async () => {
  await app?.close();
});

function write(root: string, rel: string, content: string): void {
  const full = join(root, ...rel.split('/'));
  mkdirSync(join(full, '..'), { recursive: true });
  writeFileSync(full, content);
}

describe('US-137 end-to-end: a scope-adding direct edit suggests a feature intent', () => {
  it('Create feature opens the pre-filled wizard; Save anyway saves the edit', async () => {
    const ws = mkdtempSync(join(tmpdir(), 'sf-e2e-scope-'));
    write(ws, '.specforge/project.yaml', 'id: e2e-scope\nname: Scope\nschemaVersion: 1\n');
    write(ws, 'spec/01_intent/intent.md', '---\nkind: intent\napproval: approved\n---\n# Intent\nTasks.\n');
    const reqs = join(ws, 'spec', '02_requirements', 'functional_requirements.md');
    write(
      ws,
      'spec/02_requirements/functional_requirements.md',
      '---\nkind: requirements\napproval: approved\n---\n# Requirements\n### FR-001: Log in\nUsers log in.\n',
    );

    ({ app } = await launch(tempProfile()));
    const page = (await app.firstWindow()) as Page;
    await stubFolderPicker(app, ws);
    await page.getByRole('button', { name: 'Open existing project' }).click();
    await page.getByRole('button', { name: 'Close project' }).waitFor({ timeout: 30_000 });
    await page.getByRole('navigation', { name: 'Primary' }).getByRole('button', { name: 'Specifications' }).click();
    await openSpecFile(page, 'Requirements', 'functional_requirements.md');

    // US-219: the artifact opens rendered; the source is one tab away.
    await page.getByRole('tab', { name: 'Source' }).click();
    const editor = page.locator('.cm-content');
    await editor.waitFor();
    await editor.click();
    await page.keyboard.press('ControlOrMeta+End');
    await page.keyboard.type('### FR-002: Export\nUsers export their tasks.\n');
    await page.getByRole('button', { name: 'Save', exact: true }).click();

    const suggestion = page.getByRole('alertdialog', { name: 'This adds new scope — create a feature intent?' });
    await suggestion.getByRole('button', { name: 'Create feature' }).click();
    const wizard = page.getByRole('dialog', { name: 'Add feature' });
    const text = wizard.getByRole('textbox', { name: 'What would you like to add or change?' });
    await expect.poll(() => text.inputValue()).toContain('### FR-002: Export');
    expect(readFileSync(reqs, 'utf8')).not.toContain('FR-002');
    await wizard.getByRole('button', { name: 'Close' }).first().click();
    const discard = page.getByRole('button', { name: /^Discard/ });
    if (await discard.isVisible().catch(() => false)) await discard.click();

    // Save anyway: the edit is saved normally, as any direct edit.
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    await suggestion.getByRole('button', { name: 'Save anyway' }).click();
    await expect.poll(() => readFileSync(reqs, 'utf8'), { timeout: 30_000 }).toContain('### FR-002: Export');
  }, 240_000);
});
