// SPDX-License-Identifier: Apache-2.0
// End-to-end (US-141, US-142, FR-135, UF-12): the dashboard's focus zone — the next step and the chips for what is
// waiting — works with the keyboard and passes the colour-contrast check in both themes; the two-column layout.
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { ElectronApplication, Page } from 'playwright-core';
import { afterAll, describe, expect, it } from 'vitest';
import { contrastViolations, createProject, launch, tempProfile } from './e2e-support.js';

let app: ElectronApplication | undefined;
afterAll(async () => {
  await app?.close();
});

async function contrastInBothThemes(page: Page): Promise<string[]> {
  const violations: string[] = [];
  for (const colorScheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme });
    await page.waitForTimeout(300);
    violations.push(...(await contrastViolations(page)).map((v) => `${colorScheme}: ${v}`));
  }
  await page.emulateMedia({ colorScheme: 'light' });
  return violations;
}

describe('US-141 end-to-end: focus zone', () => {
  it('shows the next step and the setup chip; the chip expands with the keyboard; contrast passes', async () => {
    ({ app } = await launch(tempProfile()));
    const page = (await app.firstWindow()) as Page;
    await createProject(app, page, mkdtempSync(join(tmpdir(), 'sf-e2e-dash-')), 'Dashboard');
    await page.getByRole('navigation', { name: 'Primary' }).getByRole('button', { name: 'Dashboard' }).click();

    const zone = page.getByRole('region', { name: 'Waiting for you' });
    await zone.getByRole('region', { name: 'Next step' }).waitFor();
    const setup = zone.getByRole('button', { name: /^Setup: \d+ open$/ });
    await setup.waitFor();
    await setup.focus();
    await page.keyboard.press('Enter');
    await zone.getByRole('region', { name: 'Set up this project' }).waitFor();
    expect(await setup.getAttribute('aria-expanded')).toBe('true');

    expect(await contrastInBothThemes(page)).toEqual([]);
  }, 240_000);

  it('US-142 AC-5: two columns at 1280 × 800 with the focus zone and stories above the fold; one column when narrow', async () => {
    const page = (await app!.firstWindow()) as Page;
    // The setup checklist of the previous test is still expanded; collapse it.
    const setup = page.getByRole('button', { name: /^Setup: \d+ open$/ });
    if ((await setup.getAttribute('aria-expanded')) === 'true') await setup.click();
    const box = async (name: string) => (await page.getByRole('group', { name }).boundingBox())!;
    const viewport = await page.evaluate(() => ({ width: window.innerWidth, height: window.innerHeight }));
    // The macOS CI runner's screen is 1024 × 768: the window cannot reach 1280 × 800 there. Skip only the wide part then.
    const fits = viewport.width === 1280 && viewport.height === 800;
    if (fits) {
      const zone = (await page.getByRole('region', { name: 'Waiting for you' }).boundingBox())!;
      const stories = (await page.getByRole('region', { name: 'Stories' }).boundingBox())!;
      expect(zone.y + zone.height).toBeLessThanOrEqual(800);
      expect(stories.y).toBeLessThan(800);
      const progress = await box('Progress');
      const context = await box('Context');
      expect(context.x).toBeGreaterThan(progress.x + progress.width - 1);
      expect(Math.abs(context.y - progress.y)).toBeLessThan(2);
      expect(progress.width).toBeGreaterThan(context.width * 1.6);
      const below = await box('Artifacts and activity');
      expect(below.y).toBeGreaterThan(progress.y);
    } else {
      console.warn(
        `US-142 AC-5: the screen cannot show 1280 × 800 (window ${viewport.width} × ${viewport.height}); wide layout not checked.`,
      );
    }

    // Narrow: one column (1100 px, or the window's width when the screen is smaller than that).
    const narrow = Math.min(1100, viewport.width);
    await app!.evaluate(({ BrowserWindow }, width) => BrowserWindow.getAllWindows()[0]!.setContentSize(width, 800), narrow);
    await expect.poll(() => page.evaluate(() => window.innerWidth)).toBe(narrow);
    await expect.poll(async () => (await box('Context')).y > (await box('Progress')).y + 10).toBe(true);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
    await app!.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]!.setContentSize(1280, 800));
  }, 120_000);
});
