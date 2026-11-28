// SPDX-License-Identifier: Apache-2.0
// US-104/US-105 over IPC with the scripted agent: epic review after the last story is approved, AI completeness check
// with a gap, follow-up story (FR-100 acceptance).
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { MessageChannel, type MessagePort } from 'node:worker_threads';
import { connectClient, serveContract, type ContractClient, type PortLike } from '@specforge/ipc-contract';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createCore } from '../src/index.js';
import { createTestAgent } from '../src/test-agent.js';

vi.setConfig({ testTimeout: 120_000, hookTimeout: 60_000 });

const open: Array<{ close(): void | Promise<void> }> = [];
afterEach(async () => {
  for (const o of open.splice(0).reverse()) await o.close();
});

const wrap = (port: MessagePort): PortLike => {
  open.push(port);
  return { postMessage: (m) => port.postMessage(m), onMessage: (l) => port.on('message', l) };
};

const story = (id: string, epic: string, status: string) =>
  `---\nkind: story\nid: ${id}\ntitle: Work on ${id}\napproval: approved\nstatus: ${status}\nsize: S\nepic: ${epic}\nrequirements: [FR-001]\n---\n## Acceptance criteria\n- [ ] Works.\n`;
const epic = (id: string, title: string) =>
  `---\nkind: epic\nid: ${id}\ntitle: ${title}\napproval: approved\n---\n## Goal\n${title}.\n## Epic acceptance criteria\n` +
  `- [ ] EAC-1 A user can log in\n- [ ] EAC-2 A user gets a password reset email\n`;

async function boot(files: Record<string, string>): Promise<{ client: ContractClient; projectId: string; workspace: string }> {
  const core = await createCore({
    appDataDir: mkdtempSync(join(tmpdir(), 'sf-epicreview-app-')),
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
    name: 'Epic review',
    path: join(mkdtempSync(join(tmpdir(), 'sf-epicreview-ws-')), 'p'),
    initGit: true,
  });
  for (const [rel, content] of Object.entries(files)) {
    const full = join(project.path, ...rel.split('/'));
    mkdirSync(join(full, '..'), { recursive: true });
    writeFileSync(full, content);
  }
  await client.command('projects.openById', { projectId: project.id });
  return { client, projectId: project.id, workspace: project.path };
}

async function until<T>(fn: () => Promise<T | undefined>): Promise<T> {
  for (let i = 0; i < 1200; i++) {
    const v = await fn();
    if (v !== undefined) return v;
    await new Promise((r) => setTimeout(r, 25));
  }
  throw new Error('timeout');
}

const S = 'spec/04_user_stories';

const lane = async (client: ContractClient, projectId: string) =>
  (await client.query('board.get', { projectId })).lanes?.find((l) => l.epicId === 'EP-001');

describe('US-104/US-105 over IPC', () => {
  it('FR-100: review after the last approval, AI check gap, confirm, follow-up story reopens the epic', async () => {
    const { client, projectId, workspace } = await boot({
      [`${S}/epics/EP-001-accounts.md`]: epic('EP-001', 'Accounts'),
      [`${S}/US-001.md`]: story('US-001', 'EP-001', 'ready'),
      [`${S}/US-002.md`]: story('US-002', 'EP-001', 'ready'),
    });
    for (const storyId of ['US-001', 'US-002'])
      await client.command('board.move', { projectId, storyId, to: 'in_progress', beforeStoryId: null });
    for (const storyId of ['US-001', 'US-002']) {
      await until(async () => {
        const card = (await client.query('board.get', { projectId })).columns.flatMap((c) => c.cards).find((c) => c.storyId === storyId);
        return card?.status === 'review' ? true : undefined;
      });
      await client.command('review.approve', { projectId, storyId });
    }

    // AC-1: Ready for epic review — lane, pending decision and next step.
    expect((await lane(client, projectId))?.status).toBe('ready_for_review');
    const pending = await client.query('pending.list', { projectId });
    expect(pending).toContainEqual(
      expect.objectContaining({ epicId: 'EP-001', items: [{ kind: 'epic_review', detail: 'Ready for epic review' }] }),
    );
    expect((await client.query('shell.state', {})).nextStep?.label).toBe('Review epic EP-001');

    // AC-2: stories, union of changed files, criteria.
    const view = await client.query('epicReview.get', { projectId, epicId: 'EP-001' });
    expect(view.stories.map((s) => [s.storyId, s.status, s.runs])).toEqual([
      ['US-001', 'done', 1],
      ['US-002', 'done', 1],
    ]);
    expect(view.files.map((f) => f.path)).toEqual(['src/us-001.ts', 'src/us-002.ts']);
    expect(view.criteria.map((c) => c.id)).toEqual(['EAC-1', 'EAC-2']);

    // US-105: the AI completeness check reports the gap.
    const check = await client.command('epicReview.aiCheck', { projectId, epicId: 'EP-001' });
    expect(check.ok).toBe(true);
    const checked = await until(async () => {
      const v = await client.query('epicReview.get', { projectId, epicId: 'EP-001' });
      return v.aiCheck?.status === 'completed' ? v.aiCheck : undefined;
    });
    expect(checked.items.map((i) => [i.id, i.covered, i.explanation])).toEqual([
      ['EAC-1', true, 'Covered by the changes.'],
      ['EAC-2', false, 'Password reset email not covered'],
    ]);

    // AC-3: confirm → Done, outcome in the epic file.
    await client.command('epicReview.confirm', { projectId, epicId: 'EP-001', checklist: ['EAC-1'] });
    const epicFile = join(workspace, ...`${S}/epics/EP-001-accounts.md`.split('/'));
    expect(readFileSync(epicFile, 'utf8')).toMatch(/epic_review:\r?\n {2}outcome: confirmed/);
    expect((await lane(client, projectId))?.status).toBe('done');

    // The gap's follow-up story lands in EP-001; the epic is In progress again and the outcome is cleared.
    const created = await client.command('epicReview.addFollowUp', { projectId, epicId: 'EP-001', ...checked.items[1]!.followUp! });
    expect(created.storyId).toBe('US-003');
    expect(existsSync(join(workspace, ...created.path.split('/')))).toBe(true);
    expect(readFileSync(epicFile, 'utf8')).not.toContain('epic_review');
    expect((await lane(client, projectId))?.status).toBe('in_progress');
    await expect(client.command('epicReview.skip', { projectId, epicId: 'EP-001' })).rejects.toThrow('not ready');
  });
});
