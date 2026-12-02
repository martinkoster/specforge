// SPDX-License-Identifier: Apache-2.0
// End-to-end Release 2 journeys with the scripted agent (US-114): a feature from the wizard through impact, delta
// requirements (one in-flight decision) and epic & stories onto the board (AC-2); a chat edit after a permission prompt
// with diff and revert (AC-3); NFR-032: capturing an idea in two interactions and the trace impact in < 2 s (AC-4).
// AC-1 (adopting an RSpec-style repository below docs/spec) is covered by adopt.e2e.test.ts.
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { ElectronApplication, Page } from 'playwright-core';
import { afterEach, describe, expect, it } from 'vitest';
import {
  allowPending,
  closePendingPanel,
  contrastViolations,
  dismissToasts,
  launch,
  stubFolderPicker,
  tempProfile,
} from './e2e-support.js';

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

const REQS =
  '---\nkind: requirements\napproval: approved\n---\n### FR-020: Export\nUsers export tasks.\n### FR-034: Task details\nDetails show the title.\n';

/** A project with an approved main intent and an approved feature intent related to FR-020 and FR-034. */
function project(id: string): string {
  const ws = mkdtempSync(join(tmpdir(), `sf-e2e-${id}-`));
  write(ws, '.specforge/project.yaml', `id: ${id}\nname: Journeys\nschemaVersion: 1\n`);
  write(
    ws,
    'spec/01_intent/intent.md',
    '---\nkind: intent\napproval: approved\napproved_at: 2026-11-20T09:00:00.000Z\n---\n# Intent\nA task manager.\n',
  );
  write(
    ws,
    'spec/01_intent/FI-001-comments.md',
    '---\nkind: feature_intent\nid: FI-001\ntitle: Comments\napproval: approved\nstatus: approved\nrelated_requirements: [FR-034, FR-020]\n---\n## Problem\nNo comments.\n',
  );
  write(ws, 'spec/02_requirements/functional_requirements.md', REQS);
  write(ws, 'spec/03_design/design.md', '---\nkind: design\napproval: approved\n---\n### UC-004: View task\nUses FR-034.\n');
  write(
    ws,
    'spec/04_user_stories/US-008.md',
    '---\nkind: story\nid: US-008\ntitle: Details\napproval: approved\nstatus: done\nrequirements: [FR-034]\n---\n## Description\nx\n',
  );
  write(
    ws,
    'spec/04_user_stories/US-012.md',
    '---\nkind: story\nid: US-012\ntitle: Export file\napproval: approved\nstatus: review\nrequirements: [FR-020]\n---\n## Description\nx\n',
  );
  write(ws, 'README.md', 'Fix teh typo.\n');
  return ws;
}

async function open(ws: string): Promise<Page> {
  const started = await launch(tempProfile(), { mockAgent: true });
  app = started.app;
  await stubFolderPicker(app, ws);
  await started.page.getByRole('button', { name: 'Open existing project' }).click();
  await started.page.getByRole('button', { name: '＋ Add feature' }).waitFor({ timeout: 30_000 });
  return started.page;
}

/** Answers permission prompts until `ready` is visible (specification runs write through the relay). */
async function allowUntil(page: Page, ready: ReturnType<Page['getByRole']>, timeout = 120_000): Promise<void> {
  const deadline = Date.now() + timeout;
  while (!(await ready.isVisible().catch(() => false))) {
    if (Date.now() > deadline) throw new Error('timed out waiting for the run');
    const counter = page.getByRole('button', { name: /^[1-9]\d* pending decisions?$/ });
    if ((await counter.count()) > 0) {
      await allowPending(page).catch(() => undefined);
      continue;
    }
    await page.waitForTimeout(250);
  }
  await closePendingPanel(page);
  // Permission warnings stay until dismissed and can cover the next button (macOS window size).
  await dismissToasts(page);
}

describe('US-114: Release 2 journeys end to end', () => {
  it('AC-2: feature → impact → delta requirements with an in-flight decision → epic & stories on the board', async () => {
    const ws = project('e2e-feature-flow');
    const page = await open(ws);

    await page.getByRole('button', { name: 'Open FI-001 Comments' }).click();
    await page.getByRole('tab', { name: 'Impact' }).click();
    const impact = page.getByRole('tabpanel', { name: 'Impact' });
    await impact.getByRole('button', { name: 'Approve impact' }).click({ timeout: 60_000 });

    // Delta requirements: generate, accept all, apply with an in-flight decision for US-012 (in Review).
    await page.getByRole('tab', { name: 'Changes' }).click();
    const changes = page.getByRole('tabpanel', { name: 'Changes' });
    await changes.getByRole('button', { name: 'Generate delta' }).click({ timeout: 30_000 });
    const acceptAll = changes.getByRole('button', { name: 'Accept all' });
    await allowUntil(page, acceptAll);
    await acceptAll.click();
    await changes.getByRole('button', { name: 'Apply accepted changes' }).click();
    const inFlight = page.getByRole('dialog', { name: 'Stories in flight' });
    await inFlight.getByRole('group', { name: 'US-012 Export file' }).getByRole('radio', { name: 'Continue unchanged' }).check();
    await inFlight.getByRole('button', { name: 'Apply' }).click();
    await inFlight.waitFor({ state: 'detached' });
    await expect
      .poll(() => readFileSync(join(ws, 'spec', '02_requirements', 'functional_requirements.md'), 'utf8'), { timeout: 30_000 })
      .toContain('**Feature**: FI-001');

    // Epic & stories: choose a new epic, generate the stories, accept and apply them onto the board.
    await page.getByRole('tab', { name: 'Epic & stories' }).click();
    const stories = page.getByRole('tabpanel', { name: 'Epic & stories' });
    await stories.getByRole('textbox', { name: 'Epic title' }).fill('Task comments');
    await stories.getByRole('button', { name: 'Approve epic choice' }).click();
    await stories.getByRole('button', { name: 'Generate stories' }).click({ timeout: 30_000 });
    const acceptStories = stories.getByRole('button', { name: 'Accept all' });
    await allowUntil(page, acceptStories);
    await acceptStories.click();
    await stories.getByRole('button', { name: 'Apply accepted changes' }).click();
    await stories.getByRole('button', { name: 'Open on Kanban' }).click({ timeout: 30_000 });
    // New stories of the feature epic are in the Backlog column of its lane.
    await expect.poll(() => page.locator('section.column[aria-label*="Backlog"] article').count(), { timeout: 30_000 }).toBeGreaterThan(0);
    // The in-flight decision is shown on the card of US-012.
    await page.getByText('FI-001: Continue unchanged').first().waitFor({ timeout: 30_000 });
  }, 600_000);

  it('AC-3: the chat edits a file after a permission prompt, the thread shows the diff and Revert restores it', async () => {
    const ws = project('e2e-chat');
    const page = await open(ws);
    // US-139 AC-1/AC-6: the chat is its own area, reached and used with the keyboard (Ctrl+7, Enter, Tab).
    await page.getByRole('heading', { name: 'Dashboard' }).waitFor();
    await page.keyboard.press('Control+7');
    const chat = page.locator('.chat-area');
    await chat.getByRole('heading', { name: 'Chat' }).waitFor();
    await chat.getByRole('button', { name: 'New thread' }).focus();
    await page.keyboard.press('Enter');
    await chat.getByRole('textbox', { name: 'Message' }).focus();
    await page.keyboard.type('Please fix the typo in the README.');
    const send = chat.getByRole('button', { name: 'Send' });
    await expect.poll(() => send.isEnabled()).toBe(true);
    await page.keyboard.press('Tab');
    await expect.poll(() => send.evaluate((b) => b === document.activeElement)).toBe(true);
    await page.keyboard.press('Enter');
    await chat.getByText('Please fix the typo in the README.').first().waitFor();
    await allowPending(page);
    await expect.poll(() => readFileSync(join(ws, 'README.md'), 'utf8'), { timeout: 60_000 }).toBe('Fix the typo.\n');

    await chat.getByRole('button', { name: 'Diff of README.md' }).first().click({ timeout: 60_000 });
    await chat
      .getByLabel(/README\.md/)
      .first()
      .waitFor();
    await chat.getByRole('button', { name: 'Revert README.md' }).first().click();
    const confirm = page.getByRole('button', { name: 'Revert anyway' });
    if (await confirm.isVisible().catch(() => false)) await confirm.click();
    await expect.poll(() => readFileSync(join(ws, 'README.md'), 'utf8'), { timeout: 30_000 }).toBe('Fix teh typo.\n');

    // US-139 AC-6: the chat area passes the colour-contrast check in both themes.
    const violations: string[] = [];
    for (const colorScheme of ['light', 'dark'] as const) {
      await page.emulateMedia({ colorScheme });
      await page.waitForTimeout(300);
      violations.push(...(await contrastViolations(page)).map((v) => `${colorScheme}: ${v}`));
    }
    await page.emulateMedia({ colorScheme: 'light' });
    expect(violations).toEqual([]);

    // US-140: the dashboard card shows the thread; Open chat selects it, New question starts a new thread.
    await page.keyboard.press('Control+1');
    const card = page.getByRole('region', { name: 'Project chat' });
    await card.getByText('New thread').waitFor();
    await card.getByRole('button', { name: 'Open chat' }).click();
    await expect.poll(() => chat.getByRole('button', { name: 'New thread' }).nth(1).getAttribute('aria-current')).toBe('true');
    await page.keyboard.press('Control+1');
    await card.getByRole('button', { name: 'New question' }).click();
    await expect.poll(() => chat.locator('.chat-threads li').count()).toBe(2);
    await expect.poll(() => chat.getByRole('textbox', { name: 'Message' }).evaluate((t) => t === document.activeElement)).toBe(true);
  }, 300_000);

  it('AC-4 (NFR-032): an idea is captured in two interactions from any screen; the trace impact shows in < 2 s', async () => {
    const ws = project('e2e-nfr32');
    const page = await open(ws);
    await page.getByRole('navigation', { name: 'Primary' }).getByRole('button', { name: 'Kanban' }).click();

    // Interaction 1: the shortcut; interaction 2: Enter (typing the text is the idea itself).
    const modifier = process.platform === 'darwin' ? 'Meta' : 'Control';
    await page.keyboard.press(`${modifier}+Shift+I`);
    await page.keyboard.type('Dark mode for the board');
    await page.keyboard.press('Enter');
    await expect
      .poll(() => readFileSync(join(ws, 'spec', '01_intent', 'ideas.md'), 'utf8'), { timeout: 30_000 })
      .toContain('Dark mode for the board');

    await page.getByRole('navigation', { name: 'Primary' }).getByRole('button', { name: 'Dashboard' }).click();
    await page.getByRole('button', { name: 'Open FI-001 Comments' }).click({ timeout: 30_000 });
    const started = Date.now();
    await page.getByRole('tab', { name: 'Impact' }).click();
    await page.getByRole('tabpanel', { name: 'Impact' }).getByText('FR-034').first().waitFor({ timeout: 10_000 });
    expect(Date.now() - started).toBeLessThan(2_000);
  }, 300_000);
});
