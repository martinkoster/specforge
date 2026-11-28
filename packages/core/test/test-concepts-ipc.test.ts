// SPDX-License-Identifier: Apache-2.0
// US-113 over IPC with the scripted agent (FR-011 acceptance): generated test concepts are Markdown scenarios that each
// reference a requirement or story; they go through Keep/Discard review and become trace links.
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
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

const story = (id: string, title: string, status: string) =>
  `---\nkind: story\nid: ${id}\ntitle: ${title}\napproval: approved\nstatus: ${status}\nsize: S\nrequirements: [FR-001]\n---\n## Acceptance criteria\n- [ ] Works.\n`;

async function boot(files: Record<string, string>): Promise<{ client: ContractClient; projectId: string; workspace: string }> {
  const core = await createCore({
    appDataDir: mkdtempSync(join(tmpdir(), 'sf-tc-app-')),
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
    name: 'Test concepts',
    path: join(mkdtempSync(join(tmpdir(), 'sf-tc-ws-')), 'p'),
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

const requirements = '---\nkind: requirements\napproval: approved\n---\n### FR-001: Log in\nUsers log in.\n';

describe('US-113 over IPC', () => {
  it('FR-011: Generate test concepts → TC scenarios referencing FR/US IDs, reviewed, kept and traced', async () => {
    const { client, projectId } = await boot({
      'spec/02_requirements/functional_requirements.md': requirements,
      'spec/04_user_stories/US-001.md': story('US-001', 'Log in', 'backlog'),
    });
    const started = await client.command('specs.generate', { projectId, target: 'test_concepts', instruction: 'Generate test concepts.' });
    expect(started.ok).toBe(true);
    const runId = (started as { runId: string }).runId;
    const review = await until(async () => {
      const r = await client.query('specs.review', { runId });
      return r?.state === 'open' ? r : undefined;
    });
    expect(review.files.map((f) => [f.path, f.change])).toEqual([['spec/05_test_concepts/accounts.md', 'A']]);
    expect(review.issues).toEqual([]);
    await client.command('specs.keep', { runId });

    const trace = await client.query('trace.get', { projectId, target: { kind: 'element', id: 'TC-001' } });
    expect(trace.upstream.map((n) => n.id).sort()).toEqual(['FR-001', 'US-001']);
    const fr = await client.query('trace.get', { projectId, target: { kind: 'element', id: 'FR-001' } });
    expect(fr.downstream.map((n) => n.id)).toEqual(expect.arrayContaining(['TC-001', 'TC-002']));
  });
});
