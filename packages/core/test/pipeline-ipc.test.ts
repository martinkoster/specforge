// SPDX-License-Identifier: Apache-2.0
// US-165 over IPC: pipeline.get / validate / save / applyTemplate, event pipeline.changed, the watcher and the start block.
import { MockAdapter } from '@specforge/agent-mock';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { MessageChannel, type MessagePort } from 'node:worker_threads';
import { connectClient, serveContract, type PortLike } from '@specforge/ipc-contract';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createCore } from '../src/index.js';

vi.setConfig({ testTimeout: 60_000 });

const open: Array<{ close(): void | Promise<void> }> = [];
afterEach(async () => {
  for (const o of open.splice(0).reverse()) await o.close();
});

const wrap = (port: MessagePort): PortLike => {
  open.push(port);
  return { postMessage: (m) => port.postMessage(m), onMessage: (l) => port.on('message', l) };
};

async function waitFor<T>(fn: () => T | undefined | Promise<T | undefined>, timeoutMs = 30_000): Promise<T> {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const value = await fn();
    if (value !== undefined) return value;
    if (Date.now() > deadline) throw new Error('timeout');
    await new Promise((r) => setTimeout(r, 50));
  }
}

async function boot(watch: boolean) {
  const core = await createCore({
    appDataDir: mkdtempSync(join(tmpdir(), 'sf-pipeline-app-')),
    platform: process.platform,
    pid: process.pid,
    testMode: false,
    exit: () => undefined,
    watch,
    agentAdapter: new MockAdapter({ script: () => [{ type: 'fail', reason: 'Agent crashed' }] }),
  });
  open.push(core);
  const { port1, port2 } = new MessageChannel();
  const server = serveContract(wrap(port2), core.handlers);
  core.setEmitter((name, payload) => server.emit(name, payload as never));
  const client = await connectClient(wrap(port1));
  const changed: string[] = [];
  client.subscribe('pipeline.changed', (e) => changed.push(e.projectId));
  return { client, changed };
}

/** A project created before Release 4: project.yaml without createdWith, one Ready story. */
function legacyWorkspace(pipelineYaml?: string): string {
  const ws = mkdtempSync(join(tmpdir(), 'sf-pipeline-ws-'));
  mkdirSync(join(ws, '.specforge'));
  writeFileSync(join(ws, '.specforge', 'project.yaml'), 'id: pipe-1\nname: Pipe\n');
  if (pipelineYaml !== undefined) writeFileSync(join(ws, '.specforge', 'pipeline.yaml'), pipelineYaml);
  mkdirSync(join(ws, 'spec', '04_user_stories'), { recursive: true });
  writeFileSync(
    join(ws, 'spec', '04_user_stories', 'US-001.md'),
    '---\nkind: story\nid: US-001\ntitle: Story US-001\napproval: approved\nstatus: ready\nsize: S\n---\nBody\n',
  );
  return ws;
}

const INVALID = 'version: 1\nstages:\n  - id: build\n    name: Build\n    skill: no-such-skill\n    gate: human\n    writeScope: code\n';

describe('US-165 over IPC', () => {
  it('AC-2: a project created now uses the Default pipeline without a file', async () => {
    const { client } = await boot(false);
    const project = await client.command('projects.create', {
      name: 'Fresh',
      path: join(mkdtempSync(join(tmpdir(), 'sf-pipeline-new-')), 'fresh'),
      initGit: false,
    });
    expect(readFileSync(join(project.path, '.specforge', 'project.yaml'), 'utf8')).toMatch(/^createdWith: R4$/m);
    const view = await client.query('pipeline.get', { projectId: project.id });
    expect(view).toMatchObject({ source: 'default', hash: null, valid: true, template: 'default', startBlock: null });
    expect(view.lastValid.stages.map((s) => s.id)).toEqual(['design', 'build', 'test']);
  });

  it('AC-2/AC-4: an older project uses Classic; validate, save with conflict detection and templates', async () => {
    const { client, changed } = await boot(false);
    const ws = legacyWorkspace();
    await client.command('projects.open', { path: ws });
    const projectId = 'pipe-1';
    expect(await client.query('pipeline.get', { projectId })).toMatchObject({ source: 'classic', template: 'classic', hash: null });

    const custom = {
      version: 1,
      stages: [
        { id: 'build', name: 'Build', skill: 'implementation', gate: 'human', writeScope: 'code' },
        { id: 'test', name: 'Test', skill: 'test', gate: 'auto', writeScope: 'code' },
      ],
    };
    expect(await client.query('pipeline.validate', { projectId, pipeline: custom })).toEqual([]);
    expect(await client.query('pipeline.validate', { projectId, pipeline: { ...custom, stages: [] } })).toEqual([
      expect.objectContaining({ path: 'stages' }),
    ]);

    const saved = await client.command('pipeline.save', { projectId, pipeline: custom, expectedHash: null });
    expect(saved).toMatchObject({ ok: true, hash: expect.any(String) });
    expect(readFileSync(join(ws, '.specforge', 'pipeline.yaml'), 'utf8')).toMatch(/id: build/);
    expect(await client.query('pipeline.get', { projectId })).toMatchObject({ source: 'file', template: 'custom', valid: true });
    await waitFor(() => (changed.length >= 1 ? true : undefined));

    expect(await client.command('pipeline.save', { projectId, pipeline: custom, expectedHash: 'stale' })).toMatchObject({
      ok: false,
      kind: 'conflict',
    });
    const hash = (await client.query('pipeline.get', { projectId })).hash;
    expect(await client.command('pipeline.applyTemplate', { projectId, template: 'default', expectedHash: hash })).toMatchObject({
      ok: true,
    });
    expect(await client.query('pipeline.get', { projectId })).toMatchObject({ source: 'file', template: 'default' });
    // The save or the watcher (whichever re-reads the file first) announces the change.
    await waitFor(() => (changed.length >= 2 ? true : undefined));
    expect(changed).toEqual([projectId, projectId]);
  });

  it('AC-1/AC-3: an invalid file keeps the last valid pipeline and blocks starting a story', async () => {
    const { client } = await boot(false);
    const ws = legacyWorkspace(INVALID);
    await client.command('projects.open', { path: ws });
    const view = await client.query('pipeline.get', { projectId: 'pipe-1' });
    expect(view).toMatchObject({ source: 'file', valid: false, template: 'classic' });
    expect(view.issues).toEqual([expect.objectContaining({ path: 'stages[0].skill' })]);
    expect(view.startBlock).toMatch(/pipeline\.yaml/);
    await expect(
      client.command('board.move', { projectId: 'pipe-1', storyId: 'US-001', to: 'in_progress', beforeStoryId: null }),
    ).resolves.toEqual({ ok: false, reason: view.startBlock });
    expect(readFileSync(join(ws, 'spec', '04_user_stories', 'US-001.md'), 'utf8')).toContain('status: ready');
  });

  it('AC-1: an external edit of the file is picked up by the watcher and announced', async () => {
    const { client, changed } = await boot(true);
    const ws = legacyWorkspace();
    await client.command('projects.open', { path: ws });
    expect((await client.query('pipeline.get', { projectId: 'pipe-1' })).valid).toBe(true);
    changed.length = 0;
    // Rewrite until reported (macOS FSEvents can miss writes right after the watcher started).
    let last = 0;
    await waitFor(() => {
      if (changed.length > 0) return true;
      if (Date.now() - last > 1000) {
        last = Date.now();
        writeFileSync(join(ws, '.specforge', 'pipeline.yaml'), `${INVALID}# ${last}\n`);
      }
      return undefined;
    });
    expect(existsSync(join(ws, '.specforge', 'pipeline.yaml'))).toBe(true);
    expect(await client.query('pipeline.get', { projectId: 'pipe-1' })).toMatchObject({ valid: false, source: 'file' });
  });
});
