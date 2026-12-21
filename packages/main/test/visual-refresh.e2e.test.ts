// SPDX-License-Identifier: Apache-2.0
// End-to-end (D50 US-227 AC-2/AC-3, D52 US-239 AC-2/AC-3, FR-188, NFR-033): computed colours of the light theme in the
// app and the gallery, and computed corners of every box, pop-up and control in both themes.
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { ElectronApplication, Page } from 'playwright-core';
import { afterEach, describe, expect, it } from 'vitest';
import { contrastViolations, createProject, launch, storyFile, tempProfile, waitForColumn } from './e2e-support.js';

let app: ElectronApplication | undefined;
afterEach(async () => {
  await app?.close();
  app = undefined;
});

/** Light token values (ui_design_concept.md §2.1) as computed colours. */
const LIGHT = {
  bg: 'rgb(243, 247, 252)',
  bgSubtle: 'rgb(232, 241, 251)',
  chromeTop: 'rgb(227, 238, 250)',
  surface: 'rgb(255, 255, 255)',
  accent: 'rgb(26, 111, 209)',
  accentText: 'rgb(15, 91, 181)',
  onAccent: 'rgb(255, 255, 255)',
  info: 'rgb(11, 102, 128)',
};

const style = (page: Page, selector: string, property: string) =>
  page
    .locator(selector)
    .first()
    .evaluate((el, prop) => getComputedStyle(el).getPropertyValue(prop), property);

async function openGallery(page: Page): Promise<void> {
  await page.evaluate(() => {
    window.location.hash = '#gallery';
  });
  await page.getByRole('heading', { name: 'Component gallery' }).waitFor();
}

describe('US-239 AC-2 / US-227 AC-2+AC-3: the gallery', () => {
  it('boxes and pop-ups are square, controls 2 px, dots round (light and dark); emphasis uses the accent', async () => {
    let page: Page;
    ({ app, page } = await launch(tempProfile()));
    await openGallery(page);

    const corners: string[] = [];
    for (const colorScheme of ['light', 'dark'] as const) {
      await page.emulateMedia({ colorScheme });
      await page.waitForTimeout(300);
      const boxes = '.gallery-boxes';
      for (const selector of ['.card', '.column', '.dialog', '.drawer', '.menu', '.tooltip', '.toast', '.react-flow__node']) {
        corners.push(`${colorScheme} ${selector} ${await style(page, `${boxes} ${selector}`, 'border-top-left-radius')}`);
      }
      for (const selector of ['.btn', '.input', '.badge']) {
        corners.push(`${colorScheme} ${selector} ${await style(page, `.gallery ${selector}`, 'border-top-left-radius')}`);
      }
      corners.push(`${colorScheme} .stage-dot ${await style(page, '.gallery .stage-dot', 'border-top-left-radius')}`);
    }
    expect(corners).toEqual(
      (['light', 'dark'] as const).flatMap((scheme) => [
        ...['.card', '.column', '.dialog', '.drawer', '.menu', '.tooltip', '.toast', '.react-flow__node'].map((s) => `${scheme} ${s} 0px`),
        ...['.btn', '.input', '.badge'].map((s) => `${scheme} ${s} 2px`),
        `${scheme} .stage-dot 50%`,
      ]),
    );

    // US-227 AC-2 (light): Waiting-for-you chips, column counts and the current step use the accent; running is teal.
    await page.emulateMedia({ colorScheme: 'light' });
    await page.waitForTimeout(300);
    expect(await style(page, '.gallery .focus-zone', 'background-color')).toBe('rgb(227, 238, 251)');
    expect(await style(page, '.gallery .focus-chip', 'background-color')).toBe(LIGHT.accent);
    expect(await style(page, '.gallery .focus-chip', 'color')).toBe(LIGHT.onAccent);
    expect(await style(page, '.gallery .pending-decisions .pill', 'background-color')).toBe(LIGHT.accent);
    expect(await style(page, '.gallery .phase-current', 'background-color')).toBe(LIGHT.accent);
    expect(await style(page, '.gallery .gallery-board .count.pill:not(.pill-neutral)', 'background-color')).toBe(LIGHT.accent);
    expect(await style(page, '.gallery .badge-info', 'color')).toBe(LIGHT.info);
    expect(await style(page, ".gallery .tab[aria-selected='true']", 'border-bottom-color')).toBe(LIGHT.accent);

    // US-239 AC-3: corners do not change contrast.
    const violations: string[] = [];
    for (const colorScheme of ['light', 'dark'] as const) {
      await page.emulateMedia({ colorScheme });
      await page.waitForTimeout(300);
      violations.push(...(await contrastViolations(page)).map((v) => `${colorScheme}: ${v}`));
    }
    expect(violations).toEqual([]);
  }, 120_000);
});

describe('US-227 AC-2: the tinted shell in the light theme', () => {
  it('sidebar and columns are tinted, cards white, the active area and the current phase step blue', async () => {
    let page: Page;
    ({ app, page } = await launch(tempProfile()));
    await page.emulateMedia({ colorScheme: 'light' });
    const parent = mkdtempSync(join(tmpdir(), 'sf-e2e-colour-'));
    await createProject(app, page, parent, 'Colours');
    const workspace = join(parent, 'colours');

    // Intent area: the current phase step is filled accent.
    expect(await style(page, '.phase-current', 'background-color')).toBe(LIGHT.accent);
    expect(await style(page, '.top-bar', 'background-color')).toBe(LIGHT.chromeTop);
    expect(await style(page, '.sidebar', 'background-color')).toBe(LIGHT.bgSubtle);
    expect(await style(page, '.app-shell', 'background-color')).toBe(LIGHT.bg);
    expect(await style(page, ".nav-item[aria-current='page']", 'background-color')).toBe(LIGHT.surface);
    expect(await style(page, ".nav-item[aria-current='page']", 'color')).toBe(LIGHT.accentText);
    expect(await style(page, ".nav-item[aria-current='page']", 'font-weight')).toBe('600');

    writeFileSync(
      join(workspace, 'spec', '02_requirements', 'functional_requirements.md'),
      '---\nkind: requirements\n---\n### FR-001: X\n',
    );
    writeFileSync(join(workspace, 'spec', '04_user_stories', 'US-001.md'), storyFile('US-001', 'Log in'));
    const kanban = page.getByRole('navigation', { name: 'Primary' }).getByRole('button', { name: 'Kanban' });
    await expect.poll(() => kanban.isEnabled(), { timeout: 30_000 }).toBe(true);
    await kanban.click();
    await waitForColumn(page, 'US-001', 'Backlog');
    expect(await style(page, '.column', 'background-color')).toBe(LIGHT.bgSubtle);
    expect(await style(page, '.card', 'background-color')).toBe(LIGHT.surface);
    expect(await style(page, '.card', 'border-top-left-radius')).toBe('0px');
    expect(await style(page, '.column .count.pill:not(.pill-neutral)', 'background-color')).toBe(LIGHT.accent);

    // The card open in the drawer has the accent ring; the drawer is square.
    await page.getByRole('button', { name: 'Open US-001' }).click();
    await page.locator('.card-open').waitFor();
    expect(await style(page, '.card-open', 'outline-color')).toBe(LIGHT.accent);
    expect(await style(page, '.drawer', 'border-top-left-radius')).toBe('0px');
  }, 120_000);
});
