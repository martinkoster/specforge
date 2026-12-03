// SPDX-License-Identifier: Apache-2.0
// End-to-end Release 3 journeys with the scripted agent (US-136): a customised stories skill with a required section →
// generation flagged by the validation → fix run (AC-1); an implementation skill with a definition of done and a check
// command → unconfirmed → confirm and run → checklist in the review, corrections pre-filled (AC-2); the intent workshop
// develop → undo → pause → restart → resume → finish (AC-3) with NFR-035 measured (AC-5); the guided API key step,
// verified and without credit (AC-4).
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { ElectronApplication, Page } from 'playwright-core';
import { afterEach, describe, expect, it } from 'vitest';
import {
  allowPending,
  closePendingPanel,
  createProject,
  launch,
  moveTo,
  stubFolderPicker,
  tempProfile,
  waitForColumn,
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

/** Closes the pending-decisions panel unless a review dialog opened above it (that dialog stays usable either way). */
async function closePanelIfOnTop(page: Page): Promise<void> {
  const close = page.getByRole('dialog', { name: /^Pending decisions/ }).getByRole('button', { name: 'Close' });
  if ((await close.count()) > 0) await close.click({ timeout: 2_000 }).catch(() => undefined);
}

/**
 * Answers relayed permission requests with *Always allow for this project* until `done()` holds. The panel opens by itself
 * for a new request of a specification run, or stays open from an earlier answer, so it is opened only when it is closed.
 */
async function answerUntil(page: Page, done: () => Promise<boolean>, what: string): Promise<void> {
  const deadline = Date.now() + 90_000;
  const panel = page.getByRole('dialog', { name: /^Pending decisions/ });
  const counter = page.locator('button.pending-decisions');
  while (!(await done())) {
    if (Date.now() > deadline) throw new Error(`timed out waiting for ${what}`);
    const always = panel.getByRole('button', { name: 'Always allow for this project' });
    if ((await always.count()) > 0)
      await always
        .first()
        .click({ timeout: 5_000 })
        .catch(() => undefined);
    else if ((await panel.count()) === 0 && /^[1-9]/.test((await counter.textContent()) ?? ''))
      await counter.click({ timeout: 5_000 }).catch(() => undefined);
    else await page.waitForTimeout(250);
  }
}

const nav = (page: Page, area: string) => page.getByRole('navigation', { name: 'Primary' }).getByRole('button', { name: area });

describe('US-136: Release 3 journeys end to end', () => {
  it('AC-1: a stories skill with a required section flags the generated stories; the fix run passes', async () => {
    const ws = mkdtempSync(join(tmpdir(), 'sf-e2e-r3-skill-'));
    write(ws, '.specforge/project.yaml', 'id: e2e-r3-skill\nname: Skills\nschemaVersion: 1\n');
    write(ws, 'spec/01_intent/intent.md', '---\nkind: intent\napproval: approved\n---\n# Intent\nAccounts.\n');
    write(
      ws,
      'spec/02_requirements/functional_requirements.md',
      '---\nkind: requirements\napproval: approved\n---\n### FR-001: Log in\nUsers log in.\n### FR-002: Log out\nUsers log out.\n',
    );
    write(ws, 'spec/03_design/design.md', '---\nkind: design\napproval: approved\n---\n### UC-001: Log in\nAddresses FR-001.\n');
    write(
      ws,
      'spec/04_user_stories/epics/EP-001-accounts.md',
      '---\nkind: epic\nid: EP-001\ntitle: Accounts\napproval: approved\nrequirements: [FR-001, FR-002]\n---\n## Goal\nSessions.\n',
    );
    ({ app } = await launch(tempProfile(), { mockAgent: true }));
    const page = (await app.firstWindow()) as Page;
    await stubFolderPicker(app, ws);
    await page.getByRole('button', { name: 'Open existing project' }).click();
    await page.getByRole('button', { name: 'Close project' }).waitFor({ timeout: 30_000 });

    // Customise the stories skill: extend the base skill, require a "Notes" section.
    await nav(page, 'Settings').click();
    await page.getByRole('navigation', { name: 'Settings sections' }).getByRole('button', { name: 'Skills' }).click();
    await page.getByRole('button', { name: 'User stories', exact: true }).click();
    await page.getByRole('button', { name: 'Customize' }).click();
    await page.getByRole('tab', { name: 'Project skill' }).click();
    const form = page.getByRole('form', { name: /^Project skill / });
    await form.getByRole('radio', { name: 'Extend' }).check();
    await form.getByRole('textbox', { name: 'Required sections (one per line)' }).fill('Notes');
    await form.getByRole('button', { name: 'Save skill' }).click();
    await expect
      .poll(() => readFileSync(join(ws, '.specforge', 'skills', 'stories', 'SKILL.md'), 'utf8'), { timeout: 30_000 })
      .toMatch(/requiredSections:.*Notes/s);

    // Generate the stories: the validation reports the missing section for every story.
    await nav(page, 'Specifications').click();
    await page.getByRole('combobox', { name: 'Target' }).selectOption({ label: 'User stories' });
    await page.getByRole('button', { name: 'Generate', exact: true }).click();
    const draftConfirm = page.getByRole('button', { name: 'Continue anyway' });
    if (await draftConfirm.isVisible().catch(() => false)) await draftConfirm.click();
    const review = page.getByRole('dialog', { name: 'Review changes in spec/04_user_stories' });
    await answerUntil(page, () => review.isVisible(), 'the review of the stories');
    await closePanelIfOnTop(page);
    const issues = review.getByRole('region', { name: 'Validation issues' });
    await expect.poll(() => issues.textContent(), { timeout: 30_000 }).toContain('US-001 has no "## Notes" section (stories skill)');

    // Ask agent to fix: the follow-up run adds the section; its review has no validation issues.
    await issues.getByRole('button', { name: 'Ask agent to fix' }).click();
    const story = join(ws, 'spec', '04_user_stories', 'US-001-log-in.md');
    // The follow-up run asks again for its edits (relayed); answer until the file has the section.
    await answerUntil(page, async () => readFileSync(story, 'utf8').includes('## Notes'), 'the fix run');
    await closePanelIfOnTop(page);
    const fixed = page.getByRole('dialog', { name: 'Review changes in spec/04_user_stories' });
    await fixed.getByRole('region', { name: 'Changed files' }).waitFor({ timeout: 60_000 });
    expect(await fixed.getByRole('region', { name: 'Validation issues' }).count()).toBe(0);
    await fixed.getByRole('button', { name: 'Keep' }).click();
    await fixed.waitFor({ state: 'detached' });
    expect(readFileSync(story, 'utf8')).toContain('## Notes');
  }, 300_000);

  it('AC-2: unconfirmed checks wait; confirm and run → the review shows the checklist; corrections are pre-filled', async () => {
    ({ app } = await launch(tempProfile(), { mockAgent: true }));
    const page = (await app.firstWindow()) as Page;
    const parent = mkdtempSync(join(tmpdir(), 'sf-e2e-r3-dod-'));
    await createProject(app, page, parent, 'Dod');
    const ws = join(parent, 'dod');
    write(ws, 'spec/02_requirements/functional_requirements.md', '---\nkind: requirements\n---\n### FR-001: Export\n');
    // The implementation skill with a definition of done and a check command (git is installed wherever SpecForge runs).
    write(
      ws,
      '.specforge/skills/impl/SKILL.md',
      '---\nname: impl\ndescription: Our standards\nartifact: implementation\ndod:\n  - { id: tests, text: Tests cover the change }\n' +
        '  - { id: docs, text: README updated }\nchecks: [{ id: version, argv: [git, --version], timeoutSec: 60 }]\n---\nKeep it tidy.\n',
    );
    write(
      ws,
      'spec/04_user_stories/US-001.md',
      '---\nkind: story\nid: US-001\ntitle: Export unmet\nstatus: backlog\napproval: approved\nsize: S\nrequirements: [FR-001]\n---\n' +
        '## Description\nAs a user I want to export.\n## Acceptance criteria\n- [ ] Export works.\n',
    );
    const kanban = nav(page, 'Kanban');
    await expect.poll(() => kanban.isEnabled(), { timeout: 30_000 }).toBe(true);
    await kanban.click();
    await waitForColumn(page, 'US-001', 'Backlog');
    await moveTo(page, 'US-001', 'Ready');
    await moveTo(page, 'US-001', 'In Progress');
    await allowPending(page);
    await waitForColumn(page, 'US-001', 'Review', 90_000);

    // The checks were not confirmed for this project: the review offers to confirm and run them.
    await page.getByRole('button', { name: 'Open US-001' }).click();
    const panel = page.getByRole('region', { name: 'Review of US-001' });
    await panel.getByRole('region', { name: 'Check commands' }).waitFor({ timeout: 30_000 });
    await panel.getByRole('button', { name: 'Confirm and run checks' }).click();
    const dod = panel.getByRole('region', { name: 'Definition of done' });
    await expect.poll(() => dod.textContent(), { timeout: 90_000 }).toContain('version');
    await expect.poll(() => dod.textContent(), { timeout: 90_000 }).toMatch(/Passed/i);
    expect(await dod.textContent()).toContain('Tests cover the change');
    expect(await dod.textContent()).toMatch(/Not met/i);

    // Request corrections is pre-filled with the item that is not met (the scripted agent reports the first one).
    await panel.getByRole('region', { name: 'Decision' }).getByRole('button', { name: 'Request corrections…' }).click();
    const feedback = page.getByRole('textbox', { name: 'Feedback for the agent' });
    await expect.poll(() => feedback.inputValue()).toMatch(/^These definition-of-done items are not met:\n- .+ \(Agent\): not met/);
  }, 300_000);

  it('AC-3/AC-5: workshop develop → undo → pause → restart → resume → finish; updates show within 1 s (NFR-035)', async () => {
    const profile = tempProfile();
    ({ app } = await launch(profile, { mockAgent: true }));
    let page = (await app.firstWindow()) as Page;
    const parent = mkdtempSync(join(tmpdir(), 'sf-e2e-r3-workshop-'));
    await createProject(app, page, parent, 'Workshop');
    const intent = join(parent, 'workshop', 'spec', '01_intent', 'intent.md');

    await page.getByRole('button', { name: 'Develop with AI' }).click();
    await page.getByRole('region', { name: 'Dialogue' }).waitFor();
    await page.waitForFunction(
      () => /^[1-9]\d* pending decision/.test(document.querySelector('.pending-decisions')?.textContent ?? ''),
      undefined,
      { timeout: 60_000 },
    );
    await page.locator('button.pending-decisions').click();
    await page.getByRole('button', { name: 'Always allow for this workshop' }).click();
    await closePendingPanel(page);
    await page.getByRole('heading', { name: /about problem\?/ }).waitFor({ timeout: 60_000 });

    // NFR-035: the draft and the coverage show the turn within 1 s after its write reached the intent file. The file is
    // written before the turn is applied, so the measured time is an upper bound.
    const answer = 'Teams lose track of decisions.';
    await page.getByRole('textbox', { name: 'Your answer' }).fill(answer);
    // Checked on every animation frame in the renderer (Playwright's own waits back off to 1 s between attempts).
    const updated = page.waitForFunction(
      (text) => {
        const draftText = document.querySelector('[aria-label="Draft"]')?.textContent ?? '';
        const covered = [...document.querySelectorAll('button')].some(
          (b) => (b.getAttribute('aria-label') ?? b.textContent ?? '').replace(/\s+/g, ' ').trim() === 'Problem: covered',
        );
        return draftText.includes(text) && covered;
      },
      answer,
      { polling: 'raf', timeout: 30_000 },
    );
    await page.getByRole('button', { name: 'Send' }).click();
    let written = 0;
    while (!written) {
      if (existsSync(intent) && readFileSync(intent, 'utf8').includes(answer)) written = Date.now();
      else await new Promise((r) => setTimeout(r, 10));
    }
    await updated;
    const shown = Date.now() - written;
    const draft = page.getByRole('region', { name: 'Draft' });
    console.log(`NFR-035: draft and coverage updated ${shown} ms after the turn's write`);
    expect(shown).toBeLessThan(1_000);

    // Undo, then pause and restart the app: the paused workshop survives and is resumed from the dashboard.
    await page.getByRole('button', { name: 'Undo last update' }).click();
    await expect.poll(() => draft.textContent(), { timeout: 30_000 }).not.toContain(answer);
    await page.getByRole('button', { name: 'Pause' }).click();
    await app.close();
    ({ app } = await launch(profile, { mockAgent: true }));
    page = (await app.firstWindow()) as Page;
    await page.getByRole('button', { name: 'Close project' }).waitFor({ timeout: 30_000 });
    await nav(page, 'Dashboard').click();
    // US-141: the paused workshop is a chip in the focus zone.
    const zone = page.getByRole('region', { name: 'Waiting for you' });
    await zone.getByRole('button', { name: 'Resume the paused workshop (0 of 8 key points)' }).click({ timeout: 30_000 });
    await page.getByRole('region', { name: 'Dialogue' }).waitFor();

    // Finish: the open key points go under Open questions and the intent is a Draft.
    await page.getByRole('button', { name: 'Finish workshop' }).click();
    await page.getByRole('region', { name: 'Workshop finished' }).waitFor({ timeout: 30_000 });
    const text = readFileSync(intent, 'utf8');
    expect(text).toMatch(/approval: draft/);
    expect(text).toContain('Open questions');
  }, 300_000);

  it('AC-4: the guided API key step verifies a key and explains an account without credit', async () => {
    ({ app } = await launch(tempProfile(), { mockAgent: true, setup: 'keep' }));
    const page = (await app.firstWindow()) as Page;
    await page
      .getByRole('navigation', { name: 'Setup steps' })
      .getByRole('button', { name: /^AI provider/ })
      .click();
    const step = page.getByRole('region', { name: 'AI provider' });
    await step.getByRole('list', { name: 'Create an API key' }).waitFor();
    const key = step.getByLabel('API key', { exact: true });

    await key.fill('sk-ant-api03-no-credit-e2e');
    await step.getByRole('button', { name: 'Verify & save' }).click();
    const alert = step.getByRole('alert');
    await expect.poll(() => alert.textContent(), { timeout: 60_000 }).toContain('The key is valid, but the account has no credit left.');
    expect(await alert.textContent()).toContain('Add credit in the Claude Console');
    expect(await alert.textContent()).not.toContain('sk-ant-api03-no-credit-e2e');

    await key.fill('sk-ant-api03-verified-e2e');
    await step.getByRole('button', { name: 'Verify & save' }).click();
    await step.getByRole('status').filter({ hasText: 'Verified ✓' }).waitFor({ timeout: 60_000 });
  }, 240_000);
});
