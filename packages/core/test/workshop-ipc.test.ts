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

async function boot(initGit: boolean) {
  const core = await createCore({
    appDataDir: mkdtempSync(join(tmpdir(), 'sf-wsh-app-')),
    platform: process.platform,
    pid: process.pid,
    testMode: false,
    exit: () => undefined,
    watch: false,
    agentAdapter: new MockAdapter({ script: testAgentScript }),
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
  const project = await client.command('projects.create', {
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
  return { client, project, intent, relayed, updates, idle };
}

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
