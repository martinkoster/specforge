// SPDX-License-Identifier: Apache-2.0
// End-to-end (US-141, FR-135, UF-12): the dashboard's focus zone — the next step and the chips for what is waiting —
// works with the keyboard and passes the colour-contrast check in the light and the dark theme.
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
});
