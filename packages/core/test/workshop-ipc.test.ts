// SPDX-License-Identifier: Apache-2.0
// US-127 over IPC: intent workshop sessions against the real core with the scripted test agent — the opening turn
// writes the intent skeleton through the relay, answers become sections, undo restores the baseline (git blobs and
// non-git snapshot objects), finishing lists open key points and leaves the intent as Draft.
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { MessageChannel, type MessagePort } from 'node:worker_threads';
import { MockAdapter } from '@specforge/agent-mock';
import { connectClient, serveContract, type PortLike } from '@specforge/ipc-contract';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { RunRequest } from '@specforge/application';
import { createCore } from '../src/index.js';
import { testAgentScript } from '../src/test-agent.js';

vi.setConfig({ testTimeout: 120_000 });

const open: Array<{ close(): void | Promise<void> }> = [];
afterEach(async () => {
  for (const o of open.splice(0).reverse()) await o.close();
});

const wrap = (port: MessagePort): PortLike => {
  open.push(port);
  return { postMessage: (m) => port.postMessage(m), onMessage: (l) => port.on('message', l) };
};

async function waitFor<T>(fn: () => Promise<T | undefined | null | false>, timeoutMs = 60_000): Promise<T> {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const value = await fn();
    if (value !== undefined && value !== null && value !== false) return value;
    if (Date.now() > deadline) throw new Error('timeout');
    await new Promise((r) => setTimeout(r, 50));
  }
}

async function boot(initGit: boolean, restart?: { appDataDir: string; projectId: string }) {
  const appDataDir = restart?.appDataDir ?? mkdtempSync(join(tmpdir(), 'sf-wsh-app-'));
  const requests: RunRequest[] = [];
  const core = await createCore({
    appDataDir,
    platform: process.platform,
    pid: process.pid,
    testMode: false,
    exit: () => undefined,
    watch: false,
    agentAdapter: new MockAdapter({
      script: (request) => {
        requests.push(request);
        return testAgentScript(request);
      },
    }),
  });
  open.push(core);
  const { port1, port2 } = new MessageChannel();
  const server = serveContract(wrap(port2), core.handlers);
  core.setEmitter((name, payload) => server.emit(name, payload as never));
  const client = await connectClient(wrap(port1));
  const relayed: string[] = [];
  const updates: string[] = [];
  client.subscribe('workshop.updated', (e) => void updates.push(e.sessionId));
  // The first request is allowed with *Always allow for this workshop*; later ones are allowed once.
  client.subscribe('permission.requested', (e) => {
    relayed.push(e.toolName);
    void client
      .command('permission.decide', { id: e.id, decision: 'allow', ...(relayed.length === 1 ? { alwaysAllow: true } : {}) })
      .catch(() => undefined);
  });
  const project = restart
    ? await client.command('projects.openById', { projectId: restart.projectId })
    : await client.command('projects.create', {
        name: 'Workshop',
        path: join(mkdtempSync(join(tmpdir(), 'sf-wsh-ws-')), 'workshop'),
        initGit,
      });
  await client.command('projects.openById', { projectId: project.id });
  const intent = join(project.path, 'spec', '01_intent', 'intent.md');
  const idle = (sessionId: string) =>
    waitFor(async () => {
      const view = await client.query('workshop.get', { sessionId });
      return view && !view.running && view.turns.every((t) => t.status !== 'running') ? view : undefined;
    });
  return { client, project, intent, relayed, updates, idle, requests, appDataDir, core };
}

describe('US-129 over IPC: pause and resume after a restart', () => {
  it('keeps dialogue and coverage across a restart and continues with agent session resume', async () => {
    const first = await boot(false);
    const started = await first.client.command('workshop.start', { projectId: first.project.id });
    if (!started.ok) throw new Error(started.reason);
    const id = started.session.id;
    await first.idle(id);
    await first.client.command('workshop.answer', { sessionId: id, answer: { answer: 'Teams lose track of decisions.' } });
    const before = await first.idle(id);
    expect(await first.client.command('workshop.pause', { sessionId: id })).toEqual({ ok: true });
    await first.core.close();

    const second = await boot(false, { appDataDir: first.appDataDir, projectId: first.project.id });
    const resumed = await second.client.query('workshop.current', { projectId: second.project.id });
    expect(resumed?.session).toMatchObject({ id, state: 'paused', agentSessionId: before.session.agentSessionId });
    expect(resumed?.session.keyPoints.find((k) => k.id === 'problem')?.coverage).toBe('covered');
    expect(resumed?.turns.map((t) => [t.seq, t.answer])).toEqual([
      [1, 'Teams lose track of decisions.'],
      [2, null],
    ]);

    await second.client.command('workshop.answer', { sessionId: id, answer: { answer: 'Product owners.' } });
    const after = await second.idle(id);
    expect(second.requests.at(-1)?.resumeSessionId).toBe(before.session.agentSessionId);
    expect(after.session.state).toBe('open');
    expect(readFileSync(second.intent, 'utf8')).toContain('## Target users\nProduct owners.');
  });
});

describe('US-127 over IPC', () => {
  for (const initGit of [true, false]) {
    it(`AC-1–AC-5 (${initGit ? 'git' : 'non-git'}): start, answer, undo and finish a workshop`, async () => {
      const { client, project, intent, relayed, updates, idle } = await boot(initGit);

      // AC-1: one session per intent file with the base key points.
      const started = await client.command('workshop.start', { projectId: project.id });
      if (!started.ok) throw new Error(started.reason);
      const id = started.session.id;
      expect(started.session.keyPoints).toHaveLength(8);
      let view = await idle(id);
      expect((await client.command('workshop.start', { projectId: project.id })).ok && id).toBe(id);
      expect(view.turns).toEqual([
        expect.objectContaining({ seq: 1, status: 'completed', question: expect.objectContaining({ keyPointId: 'problem' }) }),
      ]);
      expect(readFileSync(intent, 'utf8')).toContain('kind: intent');
      const runs = await client.query('runs.list', { projectId: project.id });
      expect(runs.find((r) => r.id === view.turns[0]!.runId)).toMatchObject({ kind: 'workshop', status: 'completed' });

      // AC-2: the answer resumes the session; the Edit is covered by the workshop rule (no second prompt).
      expect(await client.command('workshop.answer', { sessionId: id, answer: { answer: 'Teams lose track of decisions.' } })).toEqual({
        ok: true,
      });
      view = await idle(id);
      expect(readFileSync(intent, 'utf8')).toContain('## Problem\nTeams lose track of decisions.');
      expect(relayed).toEqual(['Write']);
      expect(view.session.keyPoints.find((k) => k.id === 'problem')?.coverage).toBe('covered');
      expect(view.turns[1]).toMatchObject({
        seq: 2,
        changedSections: ['Problem'],
        question: expect.objectContaining({ keyPointId: 'target_users' }),
      });
      expect(view.session.agentSessionId).not.toBeNull();

      // AC-3: undo restores the file before the last update (three-way: a user edit elsewhere is kept).
      writeFileSync(intent, readFileSync(intent, 'utf8').replace('# Intent', '# Intent: Decisions'));
      expect(await client.command('workshop.undo', { sessionId: id })).toEqual({ ok: true, seq: 2 });
      const undone = readFileSync(intent, 'utf8');
      expect(undone).not.toContain('## Problem');
      expect(undone).toContain('# Intent: Decisions');
      view = (await client.query('workshop.get', { sessionId: id }))!;
      expect(view.turns[1]!.revertedAt).not.toBeNull();
      expect(view.session.keyPoints.find((k) => k.id === 'problem')?.coverage).toBe('open');

      // AC-5: finishing lists the open key points and leaves a Draft intent; the session is finished.
      expect(await client.command('workshop.finish', { sessionId: id })).toEqual({ ok: true });
      const finished = readFileSync(intent, 'utf8');
      expect(finished).toMatch(/approval: draft/);
      expect(finished).toMatch(/## Open questions\n- Problem: not covered in the intent workshop\.\n- Target users: not covered/);
      expect((await client.query('workshop.get', { sessionId: id }))!.session.state).toBe('finished');
      expect(updates).toContain(id);
    });
  }
});

describe('US-130 over IPC: workshop on an adopted codebase', () => {
  it('starts from the analysed intent, asks about the desired change first and keeps the as-is part', async () => {
    const { client, project, intent, idle } = await boot(false);
    const asIs = '# Intent\n## As-is\nA small web shop: customers log in and place orders.\n';
    writeFileSync(intent, `---\nkind: intent\napproval: draft\n---\n${asIs}## Desired change\n_Describe the change you want to make._\n`);
    const started = await client.command('workshop.start', { projectId: project.id });
    if (!started.ok) throw new Error(started.reason);
    expect(started.session.keyPoints[0]).toMatchObject({ id: 'desired_change', label: 'Desired change' });
    let view = await idle(started.session.id);
    expect(view.turns[0]!.question?.keyPointId).toBe('desired_change');

    await client.command('workshop.answer', { sessionId: started.session.id, answer: { answer: 'Customers pay online.' } });
    view = await idle(started.session.id);
    const content = readFileSync(intent, 'utf8');
    expect(content).toContain(`${asIs}## Desired change\nCustomers pay online.`);
    expect(view.session.keyPoints[0]!.coverage).toBe('covered');
  });
});
