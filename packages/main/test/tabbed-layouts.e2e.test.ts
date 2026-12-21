// SPDX-License-Identifier: Apache-2.0
// End-to-end (US-253, D53, NFR-044): tabbed layouts and decisions in the real app — the Specifications editor gets
// at least 860 px at 1280 × 800, a type tab switches within 300 ms, a keyboard-only journey (Go to element → ADR,
// Decisions tab, New ADR, save) and axe-core in light and dark for the new tabs, the register and Settings.
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { ElectronApplication, Page } from 'playwright-core';
import { afterAll, describe, expect, it } from 'vitest';
import { axeViolations, launch, openSpecFile, stubFolderPicker, tempProfile } from './e2e-support.js';

let app: ElectronApplication | undefined;
afterAll(async () => {
  await app?.close();
});

function write(root: string, rel: string, content: string): void {
  const full = join(root, ...rel.split('/'));
  mkdirSync(join(full, '..'), { recursive: true });
  writeFileSync(full, content);
}

const C4 = 'spec/03_design/technical_design/c4_architecture.md';
const ARCHITECTURE =
  '---\nkind: design\napproval: approved\n---\n# Architecture\n\n## Decisions\n\n| ADR | Decision | Status |\n|---|---|---|\n' +
  '| ADR-001 | Electron | Accepted |\n| ADR-002 | SQLite | Proposed |\n\n### ADR-001: Electron\n**Status**: Accepted (2026-10-13)\n' +
  '**Context**: Desktop.\n\n### ADR-002: SQLite\n**Status**: Proposed\n**Context**: Storage.\n\n## Glossary\nWords.\n';

async function openProject(): Promise<{ page: Page; ws: string }> {
  await app?.close();
  const ws = mkdtempSync(join(tmpdir(), 'sf-e2e-tabs-'));
  write(ws, '.specforge/project.yaml', 'id: e2e-tabs\nname: Tabs\nschemaVersion: 1\n');
  write(
    ws,
    'spec/01_intent/intent.md',
    '---\nkind: intent\napproval: approved\n---\n# Intent\n\n| # | Decision | Rationale |\n|---|---|---|\n| D1 | Desktop app (2026-10-13) | Local. |\n',
  );
  write(
    ws,
    'spec/02_requirements/functional_requirements.md',
    '---\nkind: requirements\napproval: approved\n---\n# Requirements\n\n### FR-001: Log in\nUses ADR-001.\n',
  );
  write(ws, C4, ARCHITECTURE);
  ({ app } = await launch(tempProfile()));
  const page = (await app.firstWindow()) as Page;
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]!.setContentSize(1280, 800));
  await stubFolderPicker(app, ws);
  await page.getByRole('button', { name: 'Open existing project' }).click();
  await page.getByRole('button', { name: 'Close project' }).waitFor({ timeout: 30_000 });
  return { page, ws };
}

describe('US-253: tabbed layouts and decisions end to end', () => {
  it('AC-1: the editor gets ≥ 860 px at 1280 × 800 and a tab switches within 300 ms', async () => {
    const { page } = await openProject();
    await expect.poll(() => page.evaluate(() => window.innerWidth)).toBe(1280);
    await page.getByRole('navigation', { name: 'Primary' }).getByRole('button', { name: 'Specifications' }).click();
    await openSpecFile(page, 'Requirements', 'functional_requirements.md');
    const editor = page.locator('.artifact-editor');
    await editor.waitFor({ timeout: 30_000 });
    expect((await editor.boundingBox())!.width).toBeGreaterThanOrEqual(860);

    // The Intent area's document column too (the assistance rail is collapsed by default).
    await page.getByRole('navigation', { name: 'Primary' }).getByRole('button', { name: 'Intent' }).click();
    const intentEditor = page.locator('.artifact-editor');
    await page.locator('.artifact-toolbar .path').filter({ hasText: 'intent.md' }).waitFor({ timeout: 30_000 });
    expect((await intentEditor.boundingBox())!.width).toBeGreaterThanOrEqual(860);
    await page.getByRole('navigation', { name: 'Primary' }).getByRole('button', { name: 'Specifications' }).click();
    await page.getByRole('tablist', { name: 'Specification types' }).waitFor({ timeout: 30_000 });

    // Switch time: click → the Design tab is selected and its file chips are shown (measured in the renderer).
    const durations: number[] = [];
    for (const tab of ['design', 'requirements', 'design', 'requirements', 'design']) {
      durations.push(
        await page.evaluate(
          (name) =>
            new Promise<number>((resolve) => {
              const tabs = document.querySelector('[role="tablist"][aria-label="Specification types"]')!;
              const target = [...tabs.querySelectorAll<HTMLElement>('[role="tab"]')].find((t) => t.dataset.tabId === name)!;
              const start = performance.now();
              target.click();
              const check = () => {
                const chips = document.querySelector('[role="tablist"][aria-label="Files"]');
                if (target.getAttribute('aria-selected') === 'true' && chips) resolve(performance.now() - start);
                else requestAnimationFrame(check);
              };
              check();
            }),
          tab,
        ),
      );
    }
    expect(Math.max(...durations.slice(1))).toBeLessThanOrEqual(300);
  }, 180_000);

  it('AC-2/AC-3: keyboard only — Go to element opens an ADR, the Decisions tab, New ADR, save; axe in light and dark', async () => {
    const { page, ws } = await openProject();
    await page.keyboard.press('Control+4');
    await page.getByRole('tablist', { name: 'Specification types' }).waitFor({ timeout: 30_000 });

    // Ctrl+P → ADR-002 → the design file opens at the heading.
    await page.keyboard.press('ControlOrMeta+p');
    const goTo = page.getByRole('dialog', { name: 'Go to element' });
    await goTo.waitFor();
    await page.keyboard.type('ADR-00');
    await goTo.getByRole('option', { name: /ADR-002/ }).waitFor({ timeout: 30_000 });
    for (const colorScheme of ['light', 'dark'] as const) {
      await page.emulateMedia({ colorScheme });
      await page.waitForTimeout(300);
      expect(await axeViolations(page, '.go-to-element')).toEqual([]);
    }
    await page.emulateMedia({ colorScheme: 'light' });
    await page.keyboard.type('2');
    await goTo.getByRole('option').filter({ hasText: 'ADR-001' }).waitFor({ state: 'detached' });
    await page.keyboard.press('Enter');
    await goTo.waitFor({ state: 'detached' });
    await page.locator('.artifact-toolbar .path').filter({ hasText: 'c4_architecture.md' }).waitFor({ timeout: 30_000 });
    await page.locator('.rendered-focus').filter({ hasText: 'ADR-002: SQLite' }).waitFor({ timeout: 30_000 });

    // The Decisions tab by keyboard: the selected type tab, then the arrow keys.
    const types = page.getByRole('tablist', { name: 'Specification types' });
    await types.getByRole('tab', { selected: true }).focus();
    const decisionsTab = types.getByRole('tab', { name: 'Decisions', exact: true });
    for (let i = 0; i < 8 && (await decisionsTab.getAttribute('aria-selected')) !== 'true'; i++) await page.keyboard.press('ArrowRight');
    const register = page.getByRole('region', { name: 'Decision register' });
    await register.getByRole('button', { name: 'Open ADR-002: SQLite' }).waitFor({ timeout: 30_000 });
    expect(await register.getByRole('row').count()).toBeGreaterThanOrEqual(4);

    // Filter *Proposed* and open the entry, keyboard only.
    const proposed = register.getByRole('button', { name: 'Proposed (1)' });
    await proposed.focus();
    await page.keyboard.press('Enter');
    await expect.poll(() => proposed.getAttribute('aria-pressed')).toBe('true');
    await expect.poll(() => register.getByRole('button', { name: /^Open / }).count()).toBe(1);
    await register.getByRole('button', { name: 'Open ADR-002: SQLite' }).focus();
    await page.keyboard.press('Enter');
    await page.locator('.rendered-focus').filter({ hasText: 'ADR-002: SQLite' }).waitFor({ timeout: 30_000 });
    await proposed.focus();
    await page.keyboard.press('Enter');

    // axe on the register and the type tabs, light and dark.
    for (const colorScheme of ['light', 'dark'] as const) {
      await page.emulateMedia({ colorScheme });
      await page.waitForTimeout(300);
      expect(await axeViolations(page, '.specifications')).toEqual([]);
    }
    await page.emulateMedia({ colorScheme: 'light' });

    // New ADR: the dialog, a title, Enter → the file opens unsaved; Ctrl+S writes it.
    const newAdr = register.getByRole('button', { name: 'New ADR' });
    await newAdr.focus();
    await page.keyboard.press('Enter');
    const dialog = page.getByRole('dialog', { name: 'New ADR' });
    await dialog.getByText('Will be ADR-003 in 03_design/technical_design/c4_architecture.md').waitFor();
    await page.keyboard.type('Use tabs');
    await page.keyboard.press('Enter');
    await dialog.waitFor({ state: 'detached', timeout: 30_000 });
    await page.getByText('Unsaved changes').waitFor({ timeout: 30_000 });
    expect(readFileSync(join(ws, ...C4.split('/')), 'utf8')).not.toContain('ADR-003');
    await page.keyboard.press('ControlOrMeta+s');
    await expect.poll(() => readFileSync(join(ws, ...C4.split('/')), 'utf8'), { timeout: 30_000 }).toContain('### ADR-003: Use tabs');
    expect(readFileSync(join(ws, ...C4.split('/')), 'utf8')).toContain('| ADR-003 | Use tabs | Proposed |');

    // Settings as tabs, opened at #settings-pipeline: axe in light and dark.
    await page.evaluate(() => window.history.replaceState(null, '', '#settings-pipeline'));
    await page.keyboard.press('Control+8');
    const sections = page.getByRole('tablist', { name: 'Settings sections' });
    await sections.waitFor({ timeout: 30_000 });
    expect(await sections.getByRole('tab', { name: 'Pipeline' }).getAttribute('aria-selected')).toBe('true');
    for (const colorScheme of ['light', 'dark'] as const) {
      await page.emulateMedia({ colorScheme });
      await page.waitForTimeout(300);
      expect(await axeViolations(page, '.settings')).toEqual([]);
    }
  }, 240_000);

  it('AC-4: the setup wizard stepper passes axe-core in light and dark', async () => {
    await app?.close();
    ({ app } = await launch(tempProfile(), { setup: 'keep' }));
    const page = (await app.firstWindow()) as Page;
    await page.getByRole('navigation', { name: 'Setup steps' }).waitFor({ timeout: 60_000 });
    expect(await page.getByRole('navigation', { name: 'Setup steps' }).locator('[aria-current="step"]').count()).toBe(1);
    for (const colorScheme of ['light', 'dark'] as const) {
      await page.emulateMedia({ colorScheme });
      await page.waitForTimeout(300);
      expect(await axeViolations(page, '.setup-wizard')).toEqual([]);
    }
  }, 180_000);
});
