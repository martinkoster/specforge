// SPDX-License-Identifier: Apache-2.0
// US-204 / US-205 / US-206 over IPC with the real core: `stories.details` reads a story's sections and properties;
// `stories.saveSection` changes exactly one section of a Backlog story, returns the conflict for a stale hash and is
// refused for a story that is not editable.
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { MessageChannel, type MessagePort } from 'node:worker_threads';
import { connectClient, serveContract, type PortLike } from '@specforge/ipc-contract';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createCore } from '../src/index.js';
import { createTestAgent } from '../src/test-agent.js';

vi.setConfig({ testTimeout: 60_000 });

const open: Array<{ close(): void | Promise<void> }> = [];
afterEach(async () => {
  for (const o of open.splice(0).reverse()) await o.close();
});

const wrap = (port: MessagePort): PortLike => {
  open.push(port);
  return { postMessage: (m) => port.postMessage(m), onMessage: (l) => port.on('message', l) };
};

const STORY =
  '---\r\nkind: story\r\nid: US-001\r\ntitle: Login\r\nstatus: backlog\r\napproval: draft\r\nsize: S\r\nrequirements: [FR-001]\r\n---\r\n' +
  '## Description\r\nAs a user I log in.\r\n\r\n## Acceptance criteria\r\n* [ ] AC-1: password\r\n* [ ] AC-2: lockout\r\n';
const DONE = '---\nkind: story\nid: US-002\ntitle: Logout\nstatus: done\napproval: approved\n---\n## Description\nBye.\n';

async function boot() {
  const core = await createCore({
    appDataDir: mkdtempSync(join(tmpdir(), 'sf-details-app-')),
    platform: process.platform,
    pid: process.pid,
    testMode: false,
    exit: () => undefined,
    watch: false,
    agentAdapter: createTestAgent(),
  });
  open.push(core);
  const { port1, port2 } = new MessageChannel();
  const server = serveContract(wrap(port2), core.handlers);
  core.setEmitter((name, payload) => server.emit(name, payload as never));
  const client = await connectClient(wrap(port1));
  client.subscribe(
    'permission.requested',
    (e) => void client.command('permission.decide', { id: e.id, decision: 'allow' }).catch(() => undefined),
  );
  const project = await client.command('projects.create', {
    name: 'Details',
    path: join(mkdtempSync(join(tmpdir(), 'sf-details-ws-')), 'details'),
    initGit: false,
  });
  const ws = project.path;
  mkdirSync(join(ws, 'spec', '04_user_stories'), { recursive: true });
  writeFileSync(join(ws, 'spec', '04_user_stories', 'US-001-login.md'), STORY);
  writeFileSync(join(ws, 'spec', '04_user_stories', 'US-002-logout.md'), DONE);
  await client.command('projects.openById', { projectId: project.id });
  return { client, ws, projectId: project.id, file: join(ws, 'spec', '04_user_stories', 'US-001-login.md') };
}

describe('US-204/US-205/US-206 over IPC', () => {
  it('reads the details, saves one section, reports a conflict and refuses Done stories', async () => {
    const { client, projectId, file } = await boot();
    const details = await client.query('stories.details', { projectId, storyId: 'US-001' });
    expect(details).toMatchObject({
      title: 'Login',
      status: 'backlog',
      editable: null,
      properties: { size: 'S', requirements: ['FR-001'] },
      sections: [
        { id: 'description', heading: 'Description', body: 'As a user I log in.' },
        { id: 'acceptance-criteria', heading: 'Acceptance criteria', body: '* [ ] AC-1: password\n* [ ] AC-2: lockout' },
      ],
    });

    const saved = await client.command('stories.saveSection', {
      projectId,
      storyId: 'US-001',
      sectionId: 'acceptance-criteria',
      body: '* [ ] AC-1: password or passkey\n* [ ] AC-2: lockout',
      expectedHash: details.hash,
    });
    expect(saved).toEqual({ ok: true, hash: expect.any(String) });
    expect(readFileSync(file, 'utf8')).toBe(STORY.replace('AC-1: password', 'AC-1: password or passkey'));

    const stale = await client.command('stories.saveSection', {
      projectId,
      storyId: 'US-001',
      sectionId: 'description',
      body: 'x',
      expectedHash: details.hash,
    });
    expect(stale).toMatchObject({ ok: false, conflict: { theirsHash: (saved as { hash: string }).hash } });

    expect((await client.query('stories.details', { projectId, storyId: 'US-002' })).editable).toMatch(/rework story/);
    expect(
      await client.command('stories.saveSection', { projectId, storyId: 'US-002', sectionId: 'description', body: 'x', expectedHash: 'h' }),
    ).toEqual({
      ok: false,
      reason: expect.stringMatching(/rework story/),
    });
    await expect(client.query('stories.details', { projectId, storyId: 'US-404' })).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });
});

const SPLIT =
  '---\nkind: story\nid: US-003\ntitle: Split the checkout\nstatus: ready\napproval: approved\nsize: L\ndepends_on: [US-002]\n---\n# US-003: Split the checkout\n\n## Description\nPay.\n';
const DEPENDENT =
  '---\nkind: story\nid: US-004\ntitle: Receipt\nstatus: backlog\napproval: draft\ndepends_on:\n  - US-003\n---\n# US-004: Receipt\n';

describe('US-209 over IPC', () => {
  it('splits a Ready story with the scripted agent: parts in Backlog, original superseded, dependents rewired', async () => {
    const { client, projectId, ws } = await boot();
    const folder = join(ws, 'spec', '04_user_stories');
    writeFileSync(join(folder, 'US-003-checkout.md'), SPLIT);
    writeFileSync(join(folder, 'US-004-receipt.md'), DEPENDENT);
    await client.command('projects.openById', { projectId });

    const started = await client.command('specs.split', { projectId, storyId: 'US-003' });
    expect(started).toEqual({ ok: true, runId: expect.any(String) });
    const runId = (started as { runId: string }).runId;
    await vi.waitFor(async () => expect((await client.query('specs.splitProposal', { runId }))?.state).toBe('open'), { timeout: 20_000 });
    const proposal = await client.query('specs.splitProposal', { runId });
    expect(proposal).toMatchObject({ storyId: 'US-003', dependents: ['US-004'] });
    expect(proposal!.parts.map((p) => p.title)).toEqual(['Split the checkout — basics', 'Split the checkout — extras']);

    expect(await client.command('specs.keepSplit', { runId })).toEqual({ ok: true, storyIds: ['US-005', 'US-006'] });
    expect(readFileSync(join(folder, 'US-003-checkout.md'), 'utf8')).toContain('superseded_by: [US-005, US-006]');
    expect(readFileSync(join(folder, 'US-004-receipt.md'), 'utf8')).toContain('  - US-005\n  - US-006');
    const board = await client.query('board.get', { projectId });
    const ids = board.columns.flatMap((c) => c.cards.map((k) => `${k.storyId}:${c.status}`));
    expect(ids).toEqual(expect.arrayContaining(['US-005:backlog', 'US-006:backlog']));
    expect(ids.some((i) => i.startsWith('US-003'))).toBe(false);
    expect(await client.command('board.move', { projectId, storyId: 'US-003', to: 'in_progress', beforeStoryId: null })).toMatchObject({
      ok: false,
    });
    const original = await client.query('stories.details', { projectId, storyId: 'US-003' });
    expect(original).toMatchObject({ supersededBy: ['US-005', 'US-006'], editable: expect.stringContaining('US-005') });
    expect((await client.query('stories.details', { projectId, storyId: 'US-005' })).splitFrom).toBe('US-003');
  });

  it('US-207 AC-3: keeping a refinement of a Ready story asks, then writes Draft + Backlog', async () => {
    const { client, projectId, ws } = await boot();
    const path = join(ws, 'spec', '04_user_stories', 'US-003-checkout.md');
    writeFileSync(path, SPLIT.replace('Split the checkout', 'Checkout').replace('Split the checkout', 'Checkout'));
    await client.command('projects.openById', { projectId });
    const started = await client.command('specs.refine', {
      projectId,
      path: 'spec/04_user_stories/US-003-checkout.md',
      instruction: 'Sharpen.',
    });
    const runId = (started as { runId: string }).runId;
    await vi.waitFor(async () => expect((await client.query('specs.review', { runId }))?.state).toBe('open'), { timeout: 20_000 });
    const asked = await client.command('specs.keep', { runId });
    expect(asked).toMatchObject({ ok: false, confirm: 'back_to_backlog', stories: ['US-003'] });
    expect(await client.command('specs.keep', { runId, backToBacklog: true })).toEqual({ ok: true });
    const content = readFileSync(path, 'utf8');
    expect(content).toContain('status: backlog');
    expect(content).toContain('approval: draft');
  });
});
