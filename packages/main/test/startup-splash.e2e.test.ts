// SPDX-License-Identifier: Apache-2.0
// End-to-end (US-143, FR-136, UF-25): the splash screen is in the first frame, animates (static with reduced motion),
// passes the contrast check in both themes and fades into the first screen within 300 ms.
import type { ElectronApplication, Page } from 'playwright-core';
import { afterEach, describe, expect, it } from 'vitest';
import { contrastViolations, launch, tempProfile } from './e2e-support.js';

let app: ElectronApplication | undefined;
afterEach(async () => {
  await app?.close();
  app = undefined;
});

const mark = (page: Page, name: string) => page.evaluate((n) => performance.getEntriesByName(n)[0]?.startTime ?? null, name);

describe('US-143 end-to-end: splash screen', () => {
  it('held on screen: version, Forge sparks animation, reduced motion and contrast in both themes', async () => {
    ({ app } = await launch(tempProfile(), { setup: 'keep', env: { SPECFORGE_SPLASH_HOLD: '1' } }));
    const page = (await app.firstWindow()) as Page;
    const splash = page.getByRole('status', { name: 'Starting SpecForge' });
    await splash.waitFor();
    expect(await mark(page, 'specforge:splash-shown')).not.toBeNull();
    expect(await splash.locator('.splash-version').textContent()).toMatch(/^Version \d+\.\d+\.\d+/);

    // AC-2: the animations run (drawing, hammer, sparks, glow, shimmer, progress).
    const running = () => page.evaluate(() => document.getElementById('splash')!.getAnimations({ subtree: true }).length);
    expect(await running()).toBeGreaterThanOrEqual(5);
    // AC-3: nothing moves with reduced motion.
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await expect.poll(running).toBe(0);
    await page.emulateMedia({ reducedMotion: 'no-preference' });

    // AC-4: contrast in the light and the dark theme.
    const violations: string[] = [];
    for (const colorScheme of ['light', 'dark'] as const) {
      await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' });
      await page.waitForTimeout(300);
      violations.push(...(await contrastViolations(page, '#splash')).map((v) => `${colorScheme}: ${v}`));
    }
    expect(violations).toEqual([]);
  }, 180_000);

  it('AC-1/AC-5: shown at the first paint; fades into the first screen within 300 ms and is removed', async () => {
    ({ app } = await launch(tempProfile(), { setup: 'keep' }));
    const page = (await app.firstWindow()) as Page;
    await page.waitForFunction(() => performance.getEntriesByName('specforge:splash-removed').length > 0, null, { timeout: 60_000 });
    const first = (await mark(page, 'specforge:first-screen'))!;
    const removed = (await mark(page, 'specforge:splash-removed'))!;
    const paint = await page.evaluate(() => performance.getEntriesByName('first-contentful-paint')[0]?.startTime ?? null);
    expect(await mark(page, 'specforge:splash-shown')).not.toBeNull();
    expect(paint).not.toBeNull();
    expect(paint!).toBeLessThan(removed);
    expect(removed - first).toBeLessThanOrEqual(300);
    expect(await page.locator('#splash').count()).toBe(0);
    // The first screen here is the setup wizard; it is usable.
    await page.getByRole('navigation', { name: 'Setup steps' }).waitFor();
    expect(await page.evaluate(() => document.activeElement === document.body || !document.getElementById('splash'))).toBe(true);
  }, 180_000);
});
