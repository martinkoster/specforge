// SPDX-License-Identifier: Apache-2.0
// US-184 AC-3 (NFR-041): importing a repository with 500 Markdown files leaves every file outside .specforge/
// byte-identical, and the import (registration + full index) completes in under 5 s.
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';
import { MessageChannel, type MessagePort } from 'node:worker_threads';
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

function write(root: string, rel: string, content: string) {
  const full = join(root, ...rel.split('/'));
  mkdirSync(join(full, '..'), { recursive: true });
  writeFileSync(full, content);
}

function hashes(root: string): Record<string, string> {
  const out: Record<string, string> = {};
  const walk = (dir: string) => {
    for (const name of readdirSync(dir)) {
      const full = join(dir, name);
      if (statSync(full).isDirectory()) walk(full);
      else out[relative(root, full).split('\\').join('/')] = createHash('sha256').update(readFileSync(full)).digest('hex');
    }
  };
  walk(root);
  return out;
}

const STATUSES = ['ready for development', 'done', 'blocked', 'in progress', 'to do'];
const EOLS = ['\n', '\r\n'];

/** 480 stories in the Claude-skill format (varied EOL, comments, key order, blockers, dependencies) + 20 other files. */
function generate(root: string): void {
  for (let n = 1; n <= 480; n++) {
    const eol = EOLS[n % 2]!;
    const id = `US-${String(n).padStart(3, '0')}`;
    const keys = [
      `id: ${id}`,
      `title: "Story ${n}: part ${n % 7}"`,
      `status: ${STATUSES[n % STATUSES.length]}`,
      `size: S # n=${n}`,
      `epic: Epic ${n % 12}`,
    ];
    if (n % 3 === 0) keys.reverse();
    const body = [
      `# ${id} Story ${n}`,
      '',
      '## Dependencies',
      n > 1 ? `- US-${String(n - 1).padStart(3, '0')} — previous` : '- none',
      '',
      ...(n % STATUSES.length === 2 ? ['## Blockers', `- Waiting for decision ${n}`, ''] : []),
    ];
    write(root, `spec/04_user_stories/${id}-story.md`, ['---', ...keys, '---', '', ...body].join(eol));
  }
  write(root, 'spec/01_intent/intent.md', '# Intent\n\nNo front matter at all.\n');
  for (let n = 1; n <= 9; n++) write(root, `spec/02_requirements/req-${n}.md`, `# Requirements ${n}\n\n### FR-00${n} Thing\n`);
  for (let n = 1; n <= 8; n++) write(root, `spec/03_design/design-${n}.md`, `---\r\ntitle: Design ${n}\r\n---\r\n# Design ${n}\r\n`);
  write(root, 'spec/04_user_stories/README.md', '# Index\n');
  write(root, 'spec/04_user_stories/backlog.md', '| ID | Status |\n|---|---|\n');
  write(root, 'src/main.ts', 'export {};\n');
}

describe('US-184 AC-3 (NFR-041): import fidelity and speed', () => {
  it('500 Markdown files: byte-identical outside .specforge/, imported and indexed in under 5 s', async () => {
    const core = await createCore({
      appDataDir: mkdtempSync(join(tmpdir(), 'sf-import-perf-app-')),
      platform: process.platform,
      pid: process.pid,
      testMode: false,
      exit: () => undefined,
      watch: false,
    });
    open.push(core);
    const { port1, port2 } = new MessageChannel();
    serveContract(wrap(port2), core.handlers);
    const client = await connectClient(wrap(port1));
    const ws = mkdtempSync(join(tmpdir(), 'sf-import-perf-ws-'));
    generate(ws);
    const before = hashes(ws);
    expect(Object.keys(before).filter((p) => p.endsWith('.md'))).toHaveLength(500);

    const { mapping } = await client.query('mapping.preview', { path: ws, specRoot: 'spec' });
    const started = performance.now();
    const project = await client.command('projects.import', { name: 'Big', path: ws, specRoot: 'spec', mapping, initGit: false });
    const elapsed = performance.now() - started;

    expect(project.summary.kinds).toMatchObject({ story: 480, intent: 1, requirements: 9, design: 8 });
    expect(project.summary.blocked).toHaveLength(96);
    const board = await client.query('board.get', { projectId: project.id });
    expect(board.columns.reduce((n, c) => n + c.cards.length, 0)).toBe(480);
    expect(elapsed).toBeLessThan(5000);

    const after = hashes(ws);
    expect(
      Object.keys(after)
        .filter((p) => !(p in before))
        .sort(),
    ).toEqual(['.specforge/mapping.yaml', '.specforge/pipeline.yaml', '.specforge/project.yaml']);
    for (const [path, hash] of Object.entries(before)) expect(after[path], path).toBe(hash);
  });
});
