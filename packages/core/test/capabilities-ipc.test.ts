// SPDX-License-Identifier: Apache-2.0
// US-013 integration: capabilities over IPC, AI actions gated, active runs unaffected by capability loss.
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { MessageChannel, type MessagePort } from 'node:worker_threads';
import { MockAdapter } from '@specforge/agent-mock';
import type { AgentAdapter } from '@specforge/application';
import { connectClient, serveContract, type ContractClient, type PortLike } from '@specforge/ipc-contract';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AgentRuntimeRepository, openDatabase } from '@specforge/sqlite';
import { createCore } from '../src/index.js';

vi.setConfig({ testTimeout: 120_000 });

const open: Array<{ close(): void | Promise<void> }> = [];
afterEach(async () => {
  for (const o of open.splice(0).reverse()) await o.close();
});

const wrap = (port: MessagePort): PortLike => {
  open.push(port);
  return { postMessage: (m) => port.postMessage(m), onMessage: (l) => port.on('message', l) };
};

async function waitFor<T>(fn: () => Promise<T | undefined>, timeoutMs = 60_000): Promise<T> {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const value = await fn();
    if (value !== undefined) return value;
    if (Date.now() > deadline) throw new Error('timeout');
    await new Promise((r) => setTimeout(r, 50));
  }
}

const STORY = (id: string) => `---\nkind: story\nid: ${id}\ntitle: Story ${id}\napproval: approved\nstatus: ready\n---\n`;

async function boot(agentAdapter: AgentAdapter | undefined) {
  const core = await createCore({
    appDataDir: mkdtempSync(join(tmpdir(), 'sf-caps-app-')),
    platform: process.platform,
    pid: process.pid,
    testMode: false,
    exit: () => undefined,
    watch: false,
    ...(agentAdapter ? { agentAdapter } : {}),
  });
  open.push(core);
  const { port1, port2 } = new MessageChannel();
  const server = serveContract(wrap(port2), core.handlers);
  core.setEmitter((name, payload) => server.emit(name, payload as never));
  const client: ContractClient = await connectClient(wrap(port1));
  const project = await client.command('projects.create', {
    name: 'Caps',
    path: join(mkdtempSync(join(tmpdir(), 'sf-caps-ws-')), 'caps'),
    initGit: false,
  });
  for (const id of ['US-001', 'US-002']) writeFileSync(join(project.path, 'spec', '04_user_stories', `${id}.md`), STORY(id));
  await client.command('projects.openById', { projectId: project.id });
  return { client, projectId: project.id };
}

describe('US-013 over IPC', () => {
  it('AC-1/AC-2: without an agent adapter AI is disabled; generation and moves to In Progress are refused', async () => {
    const { client, projectId } = await boot(undefined);

    expect(await client.query('capabilities.get', {})).toMatchObject({
      agentAvailable: false,
      aiAvailable: false,
      missing: 'No agent runtime is available.',
    });
    await expect(client.command('board.move', { projectId, storyId: 'US-001', to: 'in_progress', beforeStoryId: null })).resolves.toEqual({
      ok: false,
      reason: expect.stringMatching(/AI functions are disabled: No agent runtime is available/),
    });
    await expect(client.command('specs.generate', { projectId, target: 'requirements', instruction: 'Go' })).resolves.toEqual({
      ok: false,
      reason: expect.stringMatching(/AI functions are disabled/),
    });
  });

  it('AC-4: losing a capability does not stop active runs; new AI actions are blocked at once', async () => {
    let available = true;
    const adapter = new MockAdapter({ script: () => [{ type: 'hang' }] });
    adapter.detect = async () => ({ found: available });
    const { client, projectId } = await boot(adapter);
    const changes: boolean[] = [];
    client.subscribe('capabilities.changed', (c) => changes.push(c.aiAvailable));
    expect(await client.query('capabilities.get', {})).toMatchObject({ aiAvailable: true, providerConfigured: false });

    await client.command('board.move', { projectId, storyId: 'US-001', to: 'in_progress', beforeStoryId: null });
    const run = await waitFor(async () => (await client.query('runs.list', { projectId })).find((r) => r.status === 'running'));

    available = false;
    expect(await client.command('capabilities.refresh', {})).toMatchObject({ aiAvailable: false });
    // The startup health check's event (AI available) may still arrive first; the loss is published last and stays.
    await waitFor(async () => (changes.at(-1) === false ? true : undefined));
    expect(changes.slice(changes.indexOf(false))).toEqual([false]);
    expect(await client.query('capabilities.get', {})).toMatchObject({ aiAvailable: false });

    expect((await client.query('runs.list', { projectId })).find((r) => r.id === run.id)).toMatchObject({ status: 'running' });
    await expect(
      client.command('board.move', { projectId, storyId: 'US-002', to: 'in_progress', beforeStoryId: null }),
    ).resolves.toMatchObject({
      ok: false,
    });
  });
});

describe('US-045: the Claude Code adapter in the core', () => {
  it('uses the verified Claude Code executable: without one AI is disabled, with one and a provider it is available', async () => {
    const appDataDir = mkdtempSync(join(tmpdir(), 'sf-caps-claude-'));
    const start = async () => {
      const core = await createCore({
        appDataDir,
        platform: process.platform,
        pid: process.pid,
        testMode: false,
        exit: () => undefined,
        watch: false,
        claudeCode: true,
      });
      open.push(core);
      const { port1, port2 } = new MessageChannel();
      serveContract(wrap(port2), core.handlers);
      return { core, client: await connectClient(wrap(port1)) };
    };
    const first = await start();
    expect(await first.client.query('capabilities.get', {})).toMatchObject({
      agentAvailable: false,
      missing: 'No agent runtime is available.',
    });
    await first.client.command('setup.saveProvider', { provider: { kind: 'bedrock', region: 'eu-central-1' } });
    await first.core.close();

    const db = openDatabase({ dir: appDataDir });
    new AgentRuntimeRepository(db.sqlite).save({
      adapterType: 'claude-code',
      executablePath: process.execPath,
      detectedVersion: '2.1.299',
      verified: true,
    });
    db.close();

    const second = await start();
    // US-145: the stored capabilities of the last start come first (unverified); this start's check follows.
    await vi.waitFor(async () => expect(await second.client.query('capabilities.get', {})).toMatchObject({ verified: true }), {
      timeout: 30_000,
    });
    expect(await second.client.query('capabilities.get', {})).toMatchObject({ agentAvailable: true, aiAvailable: true, missing: null });
  });
});

describe('US-110 AC-1/AC-2/AC-4: environment status (FR-075)', () => {
  it('after Claude Code is removed the status shows the runtime as missing and the health check switches to limited mode', async () => {
    const appDataDir = mkdtempSync(join(tmpdir(), 'sf-env-'));
    const executable = join(mkdtempSync(join(tmpdir(), 'sf-env-bin-')), 'claude');
    writeFileSync(executable, '');
    const db = openDatabase({ dir: appDataDir });
    new AgentRuntimeRepository(db.sqlite).save({
      adapterType: 'claude-code',
      executablePath: executable,
      detectedVersion: '2.2.0',
      verified: true,
    });
    db.close();
    const core = await createCore({
      appDataDir,
      platform: process.platform,
      pid: process.pid,
      testMode: false,
      exit: () => undefined,
      watch: false,
      claudeCode: true,
      secrets: (() => {
        const m = new Map<string, string>();
        return {
          set: async (k: string, v: string) => void m.set(k, v),
          get: async (k: string) => m.get(k),
          delete: async (k: string) => void m.delete(k),
        };
      })(),
    });
    open.push(core);
    const { port1, port2 } = new MessageChannel();
    serveContract(wrap(port2), core.handlers);
    const client = await connectClient(wrap(port1));
    await client.command('setup.saveProvider', { provider: { kind: 'anthropic_api_key', apiKey: 'sk-never-shown' } });
    expect(await client.command('capabilities.refresh', {})).toMatchObject({ aiAvailable: true });

    const env = await client.query('setup.environment', {});
    expect(env.runtime).toMatchObject({ status: 'ok', path: executable, version: '2.2.0', verified: true });
    expect(env.provider).toMatchObject({
      kind: 'anthropic_api_key',
      label: 'Anthropic API key',
      settings: [{ name: 'ANTHROPIC_API_KEY', value: null }],
    });
    expect(JSON.stringify(env)).not.toContain('sk-never-shown');
    expect(env.git.status).toBe('ok');

    rmSync(executable);
    expect((await client.query('setup.environment', {})).runtime).toMatchObject({ status: 'missing' });
    expect(await client.command('capabilities.refresh', {})).toMatchObject({
      aiAvailable: false,
      missing: 'No agent runtime is available.',
    });
  });
});
