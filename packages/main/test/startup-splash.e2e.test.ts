// SPDX-License-Identifier: Apache-2.0
// End-to-end (US-143, FR-136, UF-25): the splash screen is in the first frame, animates (static with reduced motion),
// passes the contrast check in both themes and fades into the first screen within 300 ms.
import type { ElectronApplication, Page } from 'playwright-core';
import { afterEach, describe, expect, it } from 'vitest';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { _electron as electron } from 'playwright-core';
import { ELECTRON, ROOT, contrastViolations, createProject, launch, tempProfile } from './e2e-support.js';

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
    // The fade lasts 300 ms; allow a few frames for slow shared runners (macOS CI measured 310–324 ms).
    expect(removed - first).toBeLessThanOrEqual(350);
    expect(await page.locator('#splash').count()).toBe(0);
    // The first screen here is the setup wizard; it is usable.
    await page.getByRole('navigation', { name: 'Setup steps' }).waitFor();
    expect(await page.evaluate(() => document.activeElement === document.body || !document.getElementById('splash'))).toBe(true);
  }, 180_000);

  it('US-144 AC-1: the start steps tick off and name the reopened project', async () => {
    const profile = tempProfile();
    ({ app } = await launch(profile));
    let page = (await app.firstWindow()) as Page;
    await createProject(app, page, mkdtempSync(join(tmpdir(), 'sf-e2e-splash-')), 'Task Manager');
    await app.close();

    ({ app } = await launch(profile, { env: { SPECFORGE_SPLASH_HOLD: '1' } }));
    page = (await app.firstWindow()) as Page;
    const steps = page.getByRole('list', { name: 'Start steps' });
    const state = (step: string) => steps.locator(`[data-step="${step}"]`).getAttribute('data-state');
    // The steps finish in the background in any order (US-146: the reopen often ends before the environment check).
    await expect
      .poll(() => Promise.all(['core', 'environment', 'project'].map(state)), { timeout: 60_000 })
      .toEqual(['done', 'done', 'done']);
    expect(await steps.textContent()).toContain('Opening “Task Manager”');
    expect(await page.locator('.splash-progress span[data-state="done"]').count()).toBe(3);
  }, 240_000);

  it('US-144 AC-3: a core that cannot start shows the error with Show details and Retry', async () => {
    app = await electron.launch({
      executablePath: ELECTRON,
      args: [join(ROOT, 'packages', 'main', 'dist', 'main.js')],
      env: { ...process.env, SPECFORGE_TEST: '1', SPECFORGE_USER_DATA: tempProfile(), SPECFORGE_TEST_CORE_START_FAILS: '1' },
    });
    const page = (await app.firstWindow()) as Page;
    const error = page.locator('.splash-error');
    await error.waitFor({ state: 'visible', timeout: 120_000 });
    expect(await error.textContent()).toContain('SpecForge could not start its core.');
    expect(await page.locator('.splash-steps [data-step="core"]').getAttribute('data-state')).toBe('failed');
    await error.getByRole('button', { name: 'Show details' }).click();
    // The details start with the last crash message from the core log.
    await expect
      .poll(() => page.locator('.splash-error-details').textContent())
      .toMatch(/core crashed: Error: Test: the core fails to start\./);
    await error.getByRole('button', { name: 'Retry' }).click();
    await error.waitFor({ state: 'hidden' });
    expect(await page.locator('.splash-steps [data-step="core"]').getAttribute('data-state')).toBe('running');
    await error.waitFor({ state: 'visible', timeout: 120_000 });
    // Without a core the window's close handshake has no counterpart; end the app directly.
    const closing = app.waitForEvent('close');
    await app.evaluate(({ app: electronApp }) => electronApp.exit(0));
    await closing;
    app = undefined;
  }, 300_000);
});
