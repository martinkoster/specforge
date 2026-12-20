// SPDX-License-Identifier: Apache-2.0
// A lazy chunk that cannot be loaded (SpecForge rebuilt or updated while it runs: the chunk names changed) shows an
// explanation in place of the part that failed; the window is not emptied and the rest stays usable. Found when
// *＋ Add feature* in the intent area emptied the window after a rebuild.
import { mkdirSync, mkdtempSync, readdirSync, renameSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { ElectronApplication } from 'playwright-core';
import { afterAll, describe, expect, it } from 'vitest';
import { launch, stubFolderPicker, tempProfile } from './e2e-support.js';

let app: ElectronApplication | undefined;
afterAll(async () => {
  await app?.close();
});

const ASSETS = join(import.meta.dirname, '..', '..', 'ui', 'dist', 'app', 'assets');

function project(): string {
  const ws = mkdtempSync(join(tmpdir(), 'sf-e2e-load-'));
  mkdirSync(join(ws, '.specforge'));
  writeFileSync(join(ws, '.specforge', 'project.yaml'), 'id: e2e-load\nname: Load\nschemaVersion: 1\n');
  mkdirSync(join(ws, 'spec', '01_intent'), { recursive: true });
  writeFileSync(
    join(ws, 'spec', '01_intent', 'intent.md'),
    '---\nkind: intent\napproval: approved\napproved_at: 2026-11-20T09:00:00.000Z\n---\n# Intent\nA task manager.\n',
  );
  return ws;
}

describe('a part of the renderer that cannot be loaded', () => {
  it('Add feature after a rebuild: the dialog explains it, Dismiss closes it, the intent area stays', async () => {
    const ws = project();
    const started = await launch(tempProfile());
    app = started.app;
    const { page } = started;
    await stubFolderPicker(app, ws);
    await page.getByRole('button', { name: 'Open existing project' }).click();
    await page.getByRole('button', { name: 'Close project' }).waitFor({ timeout: 30_000 });
    await page.getByRole('navigation', { name: 'Primary' }).getByRole('button', { name: 'Intent' }).click();
    await page.getByRole('heading', { name: 'Intent', level: 1 }).first().waitFor({ timeout: 30_000 });
    const add = page.getByRole('button', { name: '＋ Add feature' });
    await add.waitFor({ timeout: 30_000 });

    const chunk = readdirSync(ASSETS).find((f) => f.startsWith('FeatureWizard-'))!;
    renameSync(join(ASSETS, chunk), join(ASSETS, `${chunk}.moved`));
    try {
      await add.click();
      const alert = page.getByRole('alert').filter({ hasText: 'This part of SpecForge could not be loaded' });
      await alert.waitFor({ timeout: 10_000 });
      expect(await alert.textContent()).toContain('Restart SpecForge to continue.');
      await alert.getByRole('button', { name: 'Dismiss' }).click();
      await alert.waitFor({ state: 'detached' });
      await page.getByRole('heading', { name: 'Intent', level: 1 }).first().waitFor();
      expect(await page.getByRole('navigation', { name: 'Primary' }).getByRole('button').count()).toBeGreaterThan(5);
    } finally {
      renameSync(join(ASSETS, `${chunk}.moved`), join(ASSETS, chunk));
    }
  }, 120_000);
});
