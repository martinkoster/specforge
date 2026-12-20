// SPDX-License-Identifier: Apache-2.0
// US-132 over IPC: the setup checklist is derived from the project state (spec folder, intent, skills, definition of
// done, check confirmation, approval rules, provider) and follows changes; dismissing hides the dashboard card.
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { MessageChannel, type MessagePort } from 'node:worker_threads';
import { MockAdapter } from '@specforge/agent-mock';
import { connectClient, serveContract, type PortLike } from '@specforge/ipc-contract';
import { afterEach, describe, expect, it, vi } from 'vitest';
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

describe('US-132 over IPC', () => {
  it('derives every item from the project and follows skill changes; dismiss is stored per project', async () => {
    const core = await createCore({
      appDataDir: mkdtempSync(join(tmpdir(), 'sf-setup-app-')),
      platform: process.platform,
      pid: process.pid,
      testMode: false,
      exit: () => undefined,
      watch: false,
      agentAdapter: new MockAdapter({ script: () => [] }),
    });
    open.push(core);
    const { port1, port2 } = new MessageChannel();
    const server = serveContract(wrap(port2), core.handlers);
    const events: string[] = [];
    core.setEmitter((name, payload) => {
      events.push(name);
      server.emit(name, payload as never);
    });
    const client = await connectClient(wrap(port1));
    const project = await client.command('projects.create', {
      name: 'Setup',
      path: join(mkdtempSync(join(tmpdir(), 'sf-setup-ws-')), 'setup'),
      initGit: false,
    });
    await client.command('projects.openById', { projectId: project.id });
    const status = async () =>
      Object.fromEntries((await client.query('setupChecklist.get', { projectId: project.id })).items.map((i) => [i.id, i.status]));

    expect(await client.query('setupChecklist.get', { projectId: project.id })).toMatchObject({ dismissed: false });
    expect(await status()).toMatchObject({
      spec_root: 'done',
      intent: 'missing',
      skills: 'recommended',
      dod: 'recommended',
      checks: 'recommended',
    });

    // A project implementation skill with its own definition of done and a check command.
    mkdirSync(join(project.path, '.specforge', 'skills', 'impl'), { recursive: true });
    writeFileSync(
      join(project.path, '.specforge', 'skills', 'impl', 'SKILL.md'),
      '---\nname: impl\ndescription: d\nartifact: implementation\ndod: [{id: docs, text: README updated}]\nchecks: [{id: unit, argv: [node, test.js]}]\n---\nRules.\n',
    );
    await client.command('intent.create', { projectId: project.id });
    expect(await status()).toMatchObject({ intent: 'recommended', skills: 'done', dod: 'done', checks: 'missing' });
    const { fingerprint } = await client.query('checks.pending', { projectId: project.id });
    await client.command('checks.confirm', { projectId: project.id, fingerprint });
    expect((await status()).checks).toBe('done');

    // US-174 AC-4: a new project runs the built-in Default pipeline — review it once; saving the file makes it done.
    expect((await status()).pipeline).toBe('recommended');
    const preview = await client.query('pipeline.preview', { projectId: project.id, template: 'default' });
    expect(preview).toMatchObject({ path: '.specforge/pipeline.yaml', before: null });
    expect(preview.after).toContain('id: design');
    expect(
      await client.command('pipeline.applyTemplate', { projectId: project.id, template: 'default', expectedHash: null }),
    ).toMatchObject({
      ok: true,
    });
    expect((await status()).pipeline).toBe('done');
    const again = await client.query('pipeline.preview', { projectId: project.id, template: 'classic' });
    expect(again.before).toBe(preview.after);

    expect(await client.command('setupChecklist.dismiss', { projectId: project.id, dismissed: true })).toEqual({ ok: true });
    expect(await client.query('setupChecklist.get', { projectId: project.id })).toMatchObject({ dismissed: true });
    expect(events).toContain('project.changed');
    await client.command('setupChecklist.dismiss', { projectId: project.id, dismissed: false });
    expect((await client.query('setupChecklist.get', { projectId: project.id })).dismissed).toBe(false);
  });
});
