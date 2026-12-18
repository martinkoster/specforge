// SPDX-License-Identifier: Apache-2.0
// US-168 AC-5 (NFR-013: board rendering < 1 s): the Kanban board of the NFR-003 project (200 stories) with an 8-stage
// pipeline renders its 12 columns (narrow ones as strips) and their cards within the budget, measured in the renderer
// from the click on *Kanban* to the last card on screen (best of three, the first visit also loads the board's code).
// US-169: the same pipeline in the grouped view — chip filter and the drop menu after a mouse drag.
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { ElectronApplication, Page } from 'playwright-core';
import { afterEach, describe, expect, it } from 'vitest';
import { launch, tempProfile } from './e2e-support.js';
import { STORIES, seedNfr003Project } from './startup-fixture.js';

let app: ElectronApplication | undefined;
afterEach(async () => {
  await app?.close();
  app = undefined;
});

const STAGES = Array.from({ length: 8 }, (_, i) => ({ id: `s${i + 1}`, name: `Stage ${i + 1}`, gate: i % 2 === 0 ? 'human' : 'auto' }));
const BUDGET_MS = 1000;

/** Writes the 8-stage pipeline and puts every fifth story into a stage (In Progress with `stage:`). */
function seedPipeline(workspace: string): void {
  writeFileSync(
    join(workspace, '.specforge', 'pipeline.yaml'),
    [
      'version: 1',
      'stages:',
      ...STAGES.flatMap((s) => [
        `  - id: ${s.id}`,
        `    name: ${s.name}`,
        '    skill: implementation',
        `    gate: ${s.gate}`,
        '    writeScope: code',
      ]),
      '',
    ].join('\n'),
  );
  for (let n = 1; n <= STORIES; n += 5) {
    const path = join(workspace, 'spec', '04_user_stories', `US-${String(n).padStart(3, '0')}.md`);
    const stage = STAGES[(n - 1) % STAGES.length]!;
    writeFileSync(path, readFileSync(path, 'utf8').replace('status: backlog', `status: in_progress\nstage: ${stage.id}`));
  }
}

describe('US-168 AC-5: board performance', () => {
  it('renders 200 stories in 8 stages in under 1 s', async () => {
    const profile = tempProfile();
    const workspace = await seedNfr003Project(profile, 'Board');
    seedPipeline(workspace);
    ({ app } = await launch(profile));
    const page = (await app.firstWindow()) as Page;
    const nav = page.getByRole('navigation', { name: 'Primary' });
    await page.getByRole('region', { name: 'Stories' }).waitFor({ timeout: 30_000 });

    const spans: number[] = [];
    for (let i = 0; i < 3; i++) {
      await nav.getByRole('button', { name: 'Dashboard' }).click();
      await page.getByRole('region', { name: 'Stories' }).waitFor();
      const startedAt = await page.evaluate(() => performance.now());
      await nav.getByRole('button', { name: 'Kanban' }).click();
      const doneAt = await page.waitForFunction(
        (columns) => {
          // Narrow windows collapse the emptiest columns to strips (US-168 AC-4): every card of the others is shown.
          const full = [...document.querySelectorAll('section.column')];
          const strips = document.querySelectorAll('.column-strip').length;
          const expected = full.reduce((n, c) => n + Number(c.querySelector('h2 .count')?.textContent ?? 'NaN'), 0);
          return full.length + strips === columns && document.querySelectorAll('article.card').length === expected
            ? performance.now()
            : false;
        },
        12,
        { polling: 'raf', timeout: 30_000 },
      );
      spans.push((await doneAt.jsonValue()) - startedAt);
    }
    expect(await page.getByRole('region', { name: /^Stage 8 \(\d+\)$/ }).count()).toBe(1);
    const best = Math.min(...spans);
    process.stderr.write(`US-168 board (200 stories, 8 stages): ${spans.map((s) => Math.round(s)).join(' / ')} ms\n`);
    expect(best).toBeLessThan(BUDGET_MS);
  }, 600_000);
});

describe('US-169: grouped view of a long pipeline', () => {
  it('groups the 8 stages into In Progress with chips; a drop from Ready opens the stage menu', async () => {
    const profile = tempProfile();
    const workspace = await seedNfr003Project(profile, 'Grouped');
    seedPipeline(workspace);
    const ready = join(workspace, 'spec', '04_user_stories', 'US-002.md');
    writeFileSync(ready, readFileSync(ready, 'utf8').replace('status: backlog', 'status: ready'));
    ({ app } = await launch(profile));
    const page = (await app.firstWindow()) as Page;
    await page.getByRole('region', { name: 'Stories' }).waitFor({ timeout: 30_000 });
    await page.getByRole('navigation', { name: 'Primary' }).getByRole('button', { name: 'Kanban' }).click();

    // The segmented control hides its radio inputs: click the label like a user.
    await page.getByRole('radiogroup', { name: 'Stage view' }).locator('label', { hasText: 'Grouped' }).click();
    const column = page.getByRole('region', { name: /^In Progress \(\d+\)$/ });
    await column.waitFor();
    await column
      .getByRole('group', { name: 'Stage filter' })
      .getByRole('button', { name: /^Stage 2 \(\d+\)$/ })
      .click();
    const chips = await column.locator('article.card .stage-chip').allTextContents();
    expect(chips.length).toBeGreaterThan(0);
    expect(new Set(chips)).toEqual(new Set(['Stage 2']));

    // A mouse drag from Ready onto the grouped column asks for the stage (US-169 AC-3).
    const from = (await page.getByRole('button', { name: 'Drag US-002' }).boundingBox())!;
    const to = (await column.boundingBox())!;
    await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
    await page.mouse.down();
    await page.mouse.move(from.x + 20, from.y + 20, { steps: 5 });
    await page.mouse.move(to.x + to.width / 2, to.y + 40, { steps: 15 });
    await page.waitForTimeout(150);
    await page.mouse.move(to.x + to.width / 2, to.y + 44);
    await page.waitForTimeout(150);
    await page.mouse.up();
    const menu = page.getByRole('menu', { name: 'Stage for US-002' });
    await menu.waitFor();
    expect(await menu.getByRole('menuitem', { name: 'Stage 1', exact: true }).isEnabled()).toBe(true);
    expect(await menu.getByRole('menuitem', { name: /^Stage 2/ }).isDisabled()).toBe(true);
    await page.getByRole('button', { name: 'Cancel' }).click();
    await menu.waitFor({ state: 'detached' });
  }, 600_000);
});
