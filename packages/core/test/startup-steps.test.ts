// SPDX-License-Identifier: Apache-2.0
// US-144 AC-2 (FR-136, UF-25): the core reports its start steps — core, environment, project — as they happen.
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { MessageChannel, type MessagePort } from 'node:worker_threads';
import { connectClient, serveContract, type PortLike } from '@specforge/ipc-contract';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createCore, type StartupReport } from '../src/index.js';

vi.setConfig({ testTimeout: 120_000 });

const open: Array<{ close(): void | Promise<void> }> = [];
afterEach(async () => {
  for (const o of open.splice(0).reverse()) await o.close();
});

const wrap = (port: MessagePort): PortLike => {
  open.push(port);
  return { postMessage: (m) => port.postMessage(m), onMessage: (l) => port.on('message', l) };
};

async function boot(appDataDir: string, reports: StartupReport[] = []) {
  const core = await createCore({
    appDataDir,
    platform: process.platform,
    pid: process.pid,
    testMode: false,
    exit: () => undefined,
    watch: false,
    onStartup: (report) => reports.push(report),
  });
  const { port1, port2 } = new MessageChannel();
  serveContract(wrap(port2), core.handlers);
  return { core, client: await connectClient(wrap(port1)), reports };
}

describe('US-144 AC-2: the core reports its start steps', () => {
  it('core → environment and the last project (with its name) → done', async () => {
    const appDataDir = mkdtempSync(join(tmpdir(), 'sf-startup-app-'));
    const first = await boot(appDataDir);
    await first.client.command('projects.create', {
      name: 'Task Manager',
      path: join(mkdtempSync(join(tmpdir(), 'sf-startup-ws-')), 'tm'),
      initGit: false,
    });
    await first.core.close();

    const { core, reports } = await boot(appDataDir);
    open.push(core);
    expect(reports[0]).toEqual({ step: 'core', state: 'done' });
    expect(reports).toContainEqual({ step: 'environment', state: 'running' });
    expect(reports).toContainEqual({ step: 'environment', state: 'done' });
    expect(reports).toContainEqual({ step: 'project', state: 'running', project: 'Task Manager' });
    expect(reports).toContainEqual({ step: 'project', state: 'done', project: 'Task Manager' });
    expect(reports.findIndex((r) => r.step === 'project' && r.state === 'running')).toBeLessThan(
      reports.findIndex((r) => r.step === 'project' && r.state === 'done'),
    );
  });

  it('without a last project the project step is skipped', async () => {
    const { core, reports } = await boot(mkdtempSync(join(tmpdir(), 'sf-startup-app-')));
    open.push(core);
    expect(reports).toContainEqual({ step: 'project', state: 'skipped' });
    expect(reports.some((r) => r.step === 'project' && r.state === 'running')).toBe(false);
  });
});
