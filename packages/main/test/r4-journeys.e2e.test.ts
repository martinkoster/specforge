// SPDX-License-Identifier: Apache-2.0
// US-176: Release 4 end-to-end journeys with the scripted test agent — zero configuration through the Default pipeline
// with a question batch and the NFR-038 timings (AC-1, AC-5), a Classic project from Release 3 data switched to
// Design / Build / Test in the editor (AC-2), corrections to Build that re-run Test with an overridden assumption
// (AC-3), and a restart while a run awaits an answer (AC-4).
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createRequire } from 'node:module';
import type { ElectronApplication, Page } from 'playwright-core';
import { afterEach, describe, expect, it } from 'vitest';
import { ROOT, allowPending, createProject, launch, moveTo, tempProfile, waitForColumn } from './e2e-support.js';

let app: ElectronApplication | undefined;
afterEach(async () => {
  await app?.close();
  app = undefined;
});

function write(root: string, rel: string, content: string): void {
  const full = join(root, ...rel.split('/'));
  mkdirSync(join(full, '..'), { recursive: true });
  writeFileSync(full, content);
}

function story(ws: string, id: string, title: string): void {
  write(ws, 'spec/02_requirements/functional_requirements.md', '---\nkind: requirements\n---\n### FR-001: Export\n');
  write(
    ws,
    `spec/04_user_stories/${id}.md`,
    `---\nkind: story\nid: ${id}\ntitle: ${title}\nstatus: backlog\napproval: approved\nsize: S\nrequirements: [FR-001]\n---\n` +
      `## Description\nAs a user I want ${title.toLowerCase()}.\n## Acceptance criteria\n- [ ] ${title} works.\n`,
  );
}

// better-sqlite3 is a dependency of the SQLite adapter, not of this package.
const Database = createRequire(join(ROOT, 'packages', 'adapters', 'sqlite', 'package.json'))('better-sqlite3') as new (
  file: string,
  options: { readonly: boolean; fileMustExist: boolean },
) => { prepare(sql: string): { all(...params: unknown[]): unknown[] }; close(): void };

/** Reads the profile's execution store read-only (WAL readers never block the running core). */
function query<T>(profile: string, sql: string, ...params: unknown[]): T[] {
  const db = new Database(join(profile, 'specforge.db'), { readonly: true, fileMustExist: true });
  try {
    return db.prepare(sql).all(...params) as T[];
  } finally {
    db.close();
  }
}

/** Waits for a column; on a timeout the card and the story's runs are printed. */
async function reach(page: Page, profile: string, storyId: string, column: string, timeout = 120_000): Promise<void> {
  try {
    await waitForColumn(page, storyId, column, timeout);
  } catch (e) {
    const card = await page
      .locator('article')
      .filter({ hasText: storyId })
      .first()
      .textContent()
      .catch(() => null);
    const runs = query(
      profile,
      'select kind, stage_id, status, failure_reason, start_trigger from run where story_id = ? order by rowid',
      storyId,
    );
    console.log(`DIAG ${storyId} card=${JSON.stringify(card)} runs=${JSON.stringify(runs)}`);
    throw e;
  }
}

/** A board column, expanded or (empty, narrow window) collapsed to its strip. */
const column = (page: Page, name: string) =>
  page.locator(`section.column[aria-label^="${name} ("], button.column-strip[aria-label^="Expand ${name} ("]`).first();

/** After answering, the pending counter can still hold the question batch: wait for the permission prompt itself. */
async function allowPermission(page: Page, storyId: string): Promise<void> {
  await page
    .locator('article')
    .filter({ hasText: storyId })
    .filter({ hasText: 'Awaiting permission' })
    .first()
    .waitFor({ timeout: 120_000 });
  await allowPending(page);
}

const nav = (page: Page, area: string) => page.getByRole('navigation', { name: 'Primary' }).getByRole('button', { name: area });

async function openBoard(page: Page): Promise<void> {
  await expect.poll(() => nav(page, 'Kanban').isEnabled(), { timeout: 30_000 }).toBe(true);
  await nav(page, 'Kanban').click();
}

/** Moves a Ready story into a pipeline stage with the card's *Move to* control. */
async function moveToStage(page: Page, storyId: string, stage: string): Promise<void> {
  await page.getByRole('combobox', { name: `Move ${storyId} to`, exact: true }).selectOption({ label: stage });
}

describe('US-176: Release 4 journeys', () => {
  it('AC-1/AC-5: zero configuration — Design asks a batch, Ctrl+Enter answers it, Build and Test run automatically; NFR-038 timings', async () => {
    const profile = tempProfile();
    ({ app } = await launch(profile, { mockAgent: true }));
    const page = (await app.firstWindow()) as Page;
    const parent = mkdtempSync(join(tmpdir(), 'sf-e2e-r4-zero-'));
    await createProject(app, page, parent, 'Zero', { pipeline: 'default' });
    const ws = join(parent, 'zero');
    story(ws, 'US-001', 'Export ask3');
    // NFR-039: no pipeline or skill file written by the user.
    expect(existsSync(join(ws, '.specforge', 'pipeline.yaml'))).toBe(false);

    await openBoard(page);
    // The board of the new project shows the Default pipeline at first open.
    for (const name of ['Design', 'Build', 'Test']) await column(page, name).waitFor();
    await waitForColumn(page, 'US-001', 'Backlog');
    await moveTo(page, 'US-001', 'Ready');

    // Wall-clock marks in the renderer: the toast, the pending counter and the Ctrl+Enter that answers the batch.
    await page.evaluate(() => {
      const marks: Record<string, number> = {};
      (window as unknown as { __marks: Record<string, number> }).__marks = marks;
      const check = () => {
        if (!marks.toast && /US-001 has 3 questions for you/.test(document.querySelector('.toasts')?.textContent ?? ''))
          marks.toast = Date.now();
        if (!marks.counter && /^[1-9]\d* pending decision/.test(document.querySelector('.pending-decisions')?.textContent ?? ''))
          marks.counter = Date.now();
      };
      new MutationObserver(check).observe(document.body, { subtree: true, childList: true, characterData: true });
      window.addEventListener('keydown', (e) => e.key === 'Enter' && (e.ctrlKey || e.metaKey) && (marks.answered = Date.now()), true);
    });
    await moveToStage(page, 'US-001', 'Design');

    const chip = page.getByRole('button', { name: 'Awaiting answer · 3' });
    await chip.waitFor({ timeout: 60_000 });
    await chip.click();
    await page.getByRole('region', { name: /Question 1 of 3/ }).waitFor({ timeout: 10_000 });
    await page.keyboard.press('Control+Enter');
    await page.getByText('Answers sent — the run continues').waitFor({ timeout: 10_000 });

    // Build and Test start automatically; the first code write is the only prompt.
    await allowPermission(page, 'US-001');
    await reach(page, profile, 'US-001', 'Review', 120_000);
    await page.getByRole('button', { name: 'Open US-001' }).click();
    const steps = page.getByRole('region', { name: 'Review of US-001' }).getByRole('tablist', { name: 'Stage timeline' });
    await steps.waitFor({ timeout: 30_000 });
    expect((await steps.getByRole('tab').allTextContents()).map((t) => t.replace(/\s+/g, ' '))).toEqual([
      expect.stringMatching(/^Overall diff/),
      expect.stringMatching(/Design.*Done/),
      expect.stringMatching(/Build.*Done/),
      expect.stringMatching(/Test.*Done/),
    ]);
    // Two automatic transitions, no settings opened.
    const runs = query<{ stage_id: string; start_trigger: string | null }>(
      profile,
      "select stage_id, start_trigger from run where story_id = 'US-001' order by rowid",
    );
    expect(runs.map((r) => r.stage_id)).toEqual(['design', 'build', 'test']);

    // AC-5 (NFR-038): notification and counter within 1 s of the question, the run continues within 2 s of the answer.
    const marks = await page.evaluate(() => (window as unknown as { __marks: Record<string, number> }).__marks);
    const [asked] = query<{ asked_at: string }>(profile, 'select min(asked_at) as asked_at from agent_question');
    const [continued] = query<{ ts: string }>(
      profile,
      "select min(ts) as ts from run_event where type = 'output' and payload like '%\"Answers: %'",
    );
    const askedAt = Date.parse(asked!.asked_at);
    const timings = {
      notification: marks.toast! - askedAt,
      counter: marks.counter! - askedAt,
      continued: Date.parse(continued!.ts) - marks.answered!,
    };
    console.log(`NFR-038 timings (ms): ${JSON.stringify(timings)}`);
    expect(timings.notification).toBeLessThanOrEqual(1_000);
    expect(timings.counter).toBeLessThanOrEqual(1_000);
    expect(timings.continued).toBeLessThanOrEqual(2_000);
  }, 400_000);

  it('AC-2: a Classic project from Release 3 data keeps its board; switching to Design / Build / Test gives the next story three stages', async () => {
    const profile = tempProfile();
    ({ app } = await launch(profile, { mockAgent: true }));
    let page = (await app.firstWindow()) as Page;
    const parent = mkdtempSync(join(tmpdir(), 'sf-e2e-r4-classic-'));
    await createProject(app, page, parent, 'Classic', { pipeline: 'default' });
    const ws = join(parent, 'classic');
    story(ws, 'US-001', 'Import');
    story(ws, 'US-002', 'Export');
    // Release 3 data: project.yaml without `createdWith`, no pipeline file — then SpecForge is started again.
    await app.close();
    const projectYaml = join(ws, '.specforge', 'project.yaml');
    writeFileSync(projectYaml, readFileSync(projectYaml, 'utf8').replace(/^createdWith:.*\n/m, ''));
    rmSync(join(ws, '.specforge', 'pipeline.yaml'), { force: true });
    ({ app } = await launch(profile, { mockAgent: true }));
    page = (await app.firstWindow()) as Page;

    await openBoard(page);
    await waitForColumn(page, 'US-001', 'Backlog');
    // The board is unchanged: one In Progress column, no stage columns.
    await column(page, 'In Progress').waitFor();
    expect(await column(page, 'Design').count()).toBe(0);
    await moveTo(page, 'US-001', 'Ready');
    await moveTo(page, 'US-001', 'In Progress');
    await allowPending(page);
    await reach(page, profile, 'US-001', 'Review', 90_000);

    // Switch the template in the editor (no story is between Ready and Review now).
    await page.keyboard.press('Control+8');
    await page.getByRole('navigation', { name: 'Settings sections' }).getByRole('button', { name: 'Pipeline' }).click();
    const editor = page.getByRole('region', { name: 'Pipeline' });
    await editor.getByRole('list', { name: 'Pipeline flow' }).waitFor({ timeout: 30_000 });
    await editor.getByRole('button', { name: 'Templates' }).click();
    await page.getByRole('menuitem', { name: /^Design \/ Build \/ Test/ }).click();
    const preview = page.getByRole('dialog', { name: 'Reset to Design / Build / Test' });
    await preview.getByTestId('diff-view').waitFor();
    await preview.getByRole('button', { name: 'Reset to template' }).click();
    await editor.getByText('Pipeline reset to Design / Build / Test.').waitFor({ timeout: 30_000 });
    expect(readFileSync(join(ws, '.specforge', 'pipeline.yaml'), 'utf8')).toContain('id: design');

    await openBoard(page);
    for (const name of ['Design', 'Build', 'Test']) await column(page, name).waitFor();
    await waitForColumn(page, 'US-002', 'Backlog');
    await moveTo(page, 'US-002', 'Ready');
    await moveToStage(page, 'US-002', 'Design');
    await reach(page, profile, 'US-002', 'Review', 120_000);
    const runs = query<{ stage_id: string | null }>(profile, "select stage_id from run where story_id = 'US-002' order by rowid");
    expect(runs.map((r) => r.stage_id)).toEqual(['design', 'build', 'test']);
    // US-001 went through Classic: one run without stages.
    expect(query<{ stage_id: string | null }>(profile, "select stage_id from run where story_id = 'US-001'")).toEqual([{ stage_id: null }]);
  }, 400_000);

  it('AC-3: corrections to Build re-run Test; an overridden assumption pre-fills the corrections', async () => {
    const profile = tempProfile();
    ({ app } = await launch(profile, { mockAgent: true }));
    const page = (await app.firstWindow()) as Page;
    const parent = mkdtempSync(join(tmpdir(), 'sf-e2e-r4-corr-'));
    await createProject(app, page, parent, 'Corrections', { pipeline: 'default' });
    story(join(parent, 'corrections'), 'US-001', 'List assume');
    await openBoard(page);
    await waitForColumn(page, 'US-001', 'Backlog');
    await moveTo(page, 'US-001', 'Ready');
    await moveToStage(page, 'US-001', 'Design');
    await allowPending(page);
    await reach(page, profile, 'US-001', 'Review', 120_000);

    await page.getByRole('button', { name: 'Open US-001' }).click();
    const panel = page.getByRole('region', { name: 'Review of US-001' });
    const list = panel.getByRole('region', { name: 'Assumptions' });
    await list.waitFor({ timeout: 30_000 });
    await list.getByRole('button', { name: 'Override Which date format should the list use?' }).click();
    await list.getByRole('textbox', { name: 'Own answer' }).fill('RFC 2822');
    await list.getByRole('button', { name: 'Save override' }).click();
    await list.getByText('Needs correction').waitFor({ timeout: 10_000 });

    await panel.getByRole('button', { name: 'Request corrections…' }).click();
    const feedback = panel.getByRole('textbox', { name: 'Feedback for the agent' });
    await expect.poll(() => feedback.inputValue(), { timeout: 10_000 }).toContain('use "RFC 2822" instead.');
    await panel.getByRole('combobox', { name: 'Return to stage' }).selectOption({ label: 'Build' });
    expect(await panel.getByRole('note', { name: 'Stages after the correction' }).textContent()).toBe('Test will run again afterwards.');
    await panel.getByRole('button', { name: /^(Send to the agent|Start a fresh run of Build)$/ }).click();

    await expect
      .poll(() => query<{ n: number }>(profile, "select count(*) as n from run where story_id = 'US-001' and stage_id = 'test'")[0]!.n, {
        timeout: 120_000,
        interval: 1_000,
      })
      .toBe(2);
    await reach(page, profile, 'US-001', 'Review', 120_000);
    const runs = query<{ stage_id: string; status: string }>(
      profile,
      "select stage_id, status from run where story_id = 'US-001' order by rowid",
    );
    expect(runs.map((r) => r.stage_id)).toEqual(['design', 'build', 'test', 'build', 'test']);
    expect(runs.every((r) => r.status === 'completed')).toBe(true);
  }, 400_000);

  it('AC-4: a restart while a run awaits an answer — Resume asks again and the story reaches Review', async () => {
    const profile = tempProfile();
    ({ app } = await launch(profile, { mockAgent: true }));
    let page = (await app.firstWindow()) as Page;
    const parent = mkdtempSync(join(tmpdir(), 'sf-e2e-r4-restart-'));
    await createProject(app, page, parent, 'Restart', { pipeline: 'default' });
    story(join(parent, 'restart'), 'US-001', 'Export ask');
    await openBoard(page);
    await waitForColumn(page, 'US-001', 'Backlog');
    await moveTo(page, 'US-001', 'Ready');
    await moveToStage(page, 'US-001', 'Design');
    await page.getByRole('button', { name: 'Awaiting answer · 1' }).waitFor({ timeout: 60_000 });

    // Close SpecForge: the close dialog names the waiting run; stopping keeps its question open.
    const closed = app.waitForEvent('close', { timeout: 120_000 });
    await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]?.close());
    const dialog = page.getByRole('alertdialog', { name: 'Runs are still active' });
    await dialog.getByText(/awaiting your answer/).waitFor({ timeout: 10_000 });
    await dialog.getByRole('button', { name: 'Stop runs and close' }).click();
    await closed;
    expect(query<{ status: string }>(profile, 'select status from agent_question')).toEqual([{ status: 'open' }]);

    ({ app } = await launch(profile, { mockAgent: true }));
    page = (await app.firstWindow()) as Page;
    await openBoard(page);
    const recover = page.getByRole('button', { name: 'Recover US-001' });
    await recover.waitFor({ timeout: 30_000 });
    await recover.click();
    await page.getByRole('dialog', { name: 'Recover US-001' }).getByRole('button', { name: 'Resume Design' }).click();

    // The question is asked again in the resumed run.
    const chip = page.getByRole('button', { name: 'Awaiting answer · 1' });
    await chip.waitFor({ timeout: 60_000 });
    await chip.click();
    await page.getByRole('region', { name: /Question 1 of 1/ }).waitFor({ timeout: 10_000 });
    await page.keyboard.press('Control+Enter');
    await page.getByText('Answers sent — the run continues').waitFor({ timeout: 10_000 });
    await allowPermission(page, 'US-001');
    await reach(page, profile, 'US-001', 'Review', 120_000);
    const questions = query<{ status: string; run_id: string }>(profile, 'select status, run_id from agent_question');
    expect(questions).toHaveLength(1);
    expect(questions[0]!.status).toBe('answered');
    const [resumed] = query<{ start_kind: string }>(profile, 'select start_kind from run where id = ?', questions[0]!.run_id);
    expect(resumed!.start_kind).toBe('resume');
  }, 400_000);
});
