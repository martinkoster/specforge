// SPDX-License-Identifier: Apache-2.0
// US-111/US-112 over IPC with the scripted agent (FR-083 acceptance): three proposed ADRs are decided one at a time;
// accepting sets the ADR status to Accepted with today's date, a deferred ADR stays Proposed and is listed again.
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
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

async function boot(files: Record<string, string>): Promise<{ client: ContractClient; projectId: string; workspace: string }> {
  const core = await createCore({
    appDataDir: mkdtempSync(join(tmpdir(), 'sf-decisions-app-')),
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
    name: 'Decisions',
    path: join(mkdtempSync(join(tmpdir(), 'sf-decisions-ws-')), 'p'),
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

const ADR = 'spec/03_design/technical_design/c4_architecture.md';
const adrs = [
  '---',
  'kind: design',
  'approval: approved',
  '---',
  '# Architecture',
  '',
  '### ADR-006: Claude Code integration',
  '**Status**: Proposed',
  '',
  '### ADR-007: Plain CSS',
  '**Status**: Proposed',
  '',
  '### ADR-008: SQLite index',
  '**Status**: Proposed',
  '',
].join('\n');
const intent = '---\nkind: intent\napproval: approved\n---\n# Intent\n\n## Open questions\n- Which formatting may comments use?\n';

describe('US-111/US-112 over IPC', () => {
  it("FR-083: proposed ADRs one at a time; accept → Accepted with today's date; deferred stays Proposed and comes back", async () => {
    const { client, projectId, workspace } = await boot({ [ADR]: adrs, 'spec/01_intent/intent.md': intent });
    const open = await client.query('decisions.list', { projectId });
    expect(open.map((i) => [i.type, i.title])).toEqual([
      ['question', 'Which formatting may comments use?'],
      ['adr', 'ADR-006: Claude Code integration'],
      ['adr', 'ADR-007: Plain CSS'],
      ['adr', 'ADR-008: SQLite index'],
    ]);

    // US-111 AC-3: options for the question from a decision_options run.
    const question = open[0]!;
    expect(await client.command('decisions.proposeOptions', { itemId: question.id })).toMatchObject({ ok: true });
    const withOptions = await until(async () => {
      const item = (await client.query('decisions.list', { projectId })).find((i) => i.id === question.id);
      return item && item.options.length > 0 ? item : undefined;
    });
    expect(withOptions.options.map((o) => [o.label, o.recommended])).toEqual([
      ['Markdown', true],
      ['Plain text', false],
    ]);

    const [, a6, a7, a8] = open;
    await client.command('decisions.decide', { itemId: a6!.id, option: a6!.options.find((o) => o.recommended)!.label });
    await client.command('decisions.decide', { itemId: a7!.id, defer: true });
    await client.command('decisions.decide', { itemId: a8!.id, option: 'Accept' });
    await client.command('decisions.decide', { itemId: question.id, option: 'Markdown' });
    const preview = await client.query('decisions.preview', { projectId });
    expect(preview.changes.map((c) => c.path).sort()).toEqual(['spec/01_intent/intent.md', ADR]);

    expect(await client.command('decisions.apply', { projectId })).toMatchObject({ applied: 3 });
    const today = new Date().toISOString().slice(0, 10);
    const adr = readFileSync(join(workspace, ...ADR.split('/')), 'utf8');
    expect(adr).toContain(`### ADR-006: Claude Code integration\n**Status**: Accepted (${today})`);
    expect(adr).toContain('### ADR-007: Plain CSS\n**Status**: Proposed');
    expect(adr).toContain(`### ADR-008: SQLite index\n**Status**: Accepted (${today})`);
    expect(adr).toContain('approval: draft');
    expect(readFileSync(join(workspace, 'spec', '01_intent', 'intent.md'), 'utf8')).toContain(
      `| ${today} | Which formatting may comments use? | Markdown |`,
    );

    const next = await client.query('decisions.list', { projectId });
    expect(next.map((i) => [i.title, i.state])).toEqual([['ADR-007: Plain CSS', 'deferred']]);
    await expect(client.command('decisions.decide', { itemId: 'nope', defer: true })).rejects.toThrow('Unknown decision item nope.');
  });
});
