// SPDX-License-Identifier: Apache-2.0
// US-209 (FR-180, ADR-038 (4)): splitting a story — a read-only spec run proposes 2–4 parts; *Keep* writes the parts,
// marks the original superseded and rewires its dependents in one change.
import { STANDARD_MAPPING } from '@specforge/domain';
import { describe, expect, it, vi } from 'vitest';
import {
  StorySplitService,
  parseSplitResult,
  type AgentAdapter,
  type AgentOutcome,
  type RunHooks,
  type RunRequest,
  type SpecReviewRecord,
  type StorySplitDeps,
} from '../src/index.js';

class ScriptedAdapter implements AgentAdapter {
  readonly type = 'scripted';
  requests: RunRequest[] = [];
  hooks!: RunHooks;
  private finish!: (outcome: AgentOutcome) => void;
  capabilities() {
    return { resume: true, permissionRelay: true, structuredResult: true, models: [] };
  }
  async detect() {
    return { found: true };
  }
  async verify() {
    return { ok: true };
  }
  start(request: RunRequest, hooks: RunHooks) {
    this.requests.push(request);
    this.hooks = hooks;
    const done = new Promise<AgentOutcome>((resolve) => (this.finish = resolve));
    return { sessionId: Promise.resolve('s1'), done, cancel: async () => this.finish({ status: 'cancelled' }) };
  }
  complete(text: string) {
    this.finish({ status: 'completed', sessionId: 's1', resultText: text });
  }
}

const block = (value: unknown) => `Done.\n\`\`\`specforge-result\n${JSON.stringify(value)}\n\`\`\``;
const TWO_PARTS = {
  split: [
    { title: 'Login form', size: 'S', body: '## Description\nThe form.\n\n## Acceptance Criteria\n- [ ] AC-1: fields', dependsOn: [] },
    { title: 'Lockout', size: 'S', body: '## Description\nLock after 3 tries.\n', dependsOn: [1] },
  ],
};

const ORIGINAL = [
  '---',
  'kind: story',
  'id: US-010',
  'title: Login',
  'status: ready',
  'approval: approved',
  'approved_at: 2026-12-01T00:00:00.000Z',
  'size: L',
  'epic: EP-001',
  'depends_on: [US-001]',
  '---',
  '# US-010: Login',
  '',
  '## Description',
  'Users log in.',
  '',
].join('\n');
const DEPENDENT = [
  '---',
  'kind: story',
  'id: US-011',
  'title: Logout',
  'status: backlog',
  'approval: draft',
  'depends_on:',
  '  - US-010',
  '  - US-001',
  '---',
  '# US-011: Logout',
  '',
].join('\n');

function setup(options: { files?: Record<string, string>; failWrite?: string; status?: string } = {}) {
  const adapter = new ScriptedAdapter();
  const files = new Map<string, string>(
    Object.entries(
      options.files ?? { 'spec/04_user_stories/US-010-login.md': ORIGINAL, 'spec/04_user_stories/US-011-logout.md': DEPENDENT },
    ),
  );
  const reviews = new Map<string, SpecReviewRecord>();
  const proposals = new Map<string, unknown>();
  const reindexed: string[] = [];
  const statuses: Record<string, string> = {};
  const deps: StorySplitDeps = {
    adapter,
    store: {
      createRun: () => 'run-1',
      setRunStatus: (id, status) => void (statuses[id] = status),
      markStarted: () => undefined,
      setSessionId: () => undefined,
      appendEvents: () => undefined,
      saveSpecReview: (r) => void reviews.set(r.runId, { ...r }),
      specReview: (id) => reviews.get(id),
      openSpecReviews: () => [...reviews.values()].filter((r) => r.state === 'running' || r.state === 'open'),
      saveSplitProposal: (runId, parts) => void proposals.set(runId, parts),
      splitProposal: (runId) => (proposals.get(runId) as never) ?? null,
    },
    stories: () => [
      { storyId: 'US-001', status: 'done', path: 'spec/04_user_stories/US-001-x.md' },
      { storyId: 'US-010', status: (options.status ?? 'ready') as never, path: 'spec/04_user_stories/US-010-login.md' },
      { storyId: 'US-011', status: 'backlog', path: 'spec/04_user_stories/US-011-logout.md' },
    ],
    dependencies: () => [
      { from: 'US-010', to: 'US-001', type: 'blocking' },
      { from: 'US-011', to: 'US-010', type: 'blocking' },
      { from: 'US-011', to: 'US-001', type: 'blocking' },
    ],
    files: () => ({
      read: async (path) => (files.has(path) ? { content: files.get(path)!, hash: `h-${path}` } : undefined),
      writeAtomic: async (path, content) => {
        if (path === options.failWrite) throw new Error('disk full');
        files.set(path, content);
        return 'h2';
      },
      remove: async (path) => void files.delete(path),
    }),
    reindex: async (_p, paths) => void reindexed.push(...paths),
    mapping: () => null,
    workspace: () => ({ root: '/ws', nonGit: false }),
    implementationActive: () => false,
    env: async () => ({ env: {}, secrets: [] }),
    config: () => ({ maxRunDurationS: 3600, idleTimeoutS: 600, agent: {} }),
    permissions: { ask: async () => ({ behavior: 'deny', message: 'no' }) },
    now: () => '2026-12-17T10:00:00.000Z',
  };
  return { service: new StorySplitService(deps), adapter, files, reviews, proposals, reindexed, statuses };
}

async function proposed(s: ReturnType<typeof setup>, result: unknown = TWO_PARTS) {
  const started = await s.service.split({ projectId: 'p1', storyId: 'US-010', instruction: 'By capability.' });
  expect(started).toEqual({ ok: true, runId: 'run-1' });
  await vi.waitFor(() => expect(s.adapter.requests).toHaveLength(1));
  s.adapter.complete(block(result));
  await vi.waitFor(() => expect(s.reviews.get('run-1')?.state).not.toBe('running'));
  return s.reviews.get('run-1')!;
}

describe('US-209 AC-1: specs.split starts a read-only run whose result is a 2–4 part proposal', () => {
  it('runs read-only with the story and the instruction; the proposal is stored', async () => {
    const s = setup();
    const review = await proposed(s);
    expect(s.adapter.requests[0]!.prompt).toContain('US-010');
    expect(s.adapter.requests[0]!.prompt).toContain('By capability.');
    expect(s.adapter.requests[0]!.prompt).toContain('"split"');
    const ask = await s.adapter.hooks.onPermission({ toolUseId: 't', toolName: 'Write', input: { file_path: 'a.md' }, cwd: '/ws' });
    expect(ask.behavior).toBe('deny');
    expect(review).toMatchObject({ kind: 'split', target: 'spec/04_user_stories/US-010-login.md', state: 'open' });
    expect(s.service.proposal('run-1')).toMatchObject({ storyId: 'US-010', parts: TWO_PARTS.split });
  });

  it('only Backlog and Ready stories can be split', async () => {
    const s = setup({ status: 'in_progress' });
    await expect(s.service.split({ projectId: 'p1', storyId: 'US-010' })).resolves.toEqual({
      ok: false,
      reason: 'Only Backlog and Ready stories can be split.',
    });
  });

  it('fewer than 2 or more than 4 parts fail the run with the reason', async () => {
    const s = setup();
    const review = await proposed(s, { split: [TWO_PARTS.split[0]] });
    expect(review).toMatchObject({ state: 'failed', reason: 'A split needs 2 to 4 parts (the agent proposed 1).' });
    expect(s.statuses['run-1']).toBe('failed');
  });

  it('parses and validates the result block', () => {
    expect(parseSplitResult('no block')).toEqual({ invalid: 'The agent did not report a split proposal.' });
    expect(parseSplitResult(block({ split: [...TWO_PARTS.split, ...TWO_PARTS.split, TWO_PARTS.split[0]] }))).toEqual({
      invalid: 'A split needs 2 to 4 parts (the agent proposed 5).',
    });
    expect(parseSplitResult(block({ split: [TWO_PARTS.split[0], { ...TWO_PARTS.split[1], dependsOn: [2] }] }))).toEqual({
      invalid: 'Part 2 may depend only on earlier parts.',
    });
    expect(parseSplitResult(block({ split: [{ title: '', size: 'S', body: 'x' }, TWO_PARTS.split[1]] }))).toMatchObject({
      invalid: expect.stringContaining('split.0.title'),
    });
  });
});

describe('US-209 AC-2: keepSplit writes the parts, supersedes the original and rewires dependents', () => {
  it('writes one Draft Backlog file per part with the next free ids, the epic, dependencies and split_from', async () => {
    const s = setup();
    await proposed(s);
    await expect(s.service.keepSplit('run-1')).resolves.toEqual({ ok: true, storyIds: ['US-012', 'US-013'] });

    const first = s.files.get('spec/04_user_stories/US-012-login-form.md')!;
    expect(first).toContain('kind: story');
    expect(first).toContain('id: US-012');
    expect(first).toContain('title: Login form');
    expect(first).toContain('status: backlog');
    expect(first).toContain('approval: draft');
    expect(first).not.toContain('approved_at');
    expect(first).toContain('size: S');
    expect(first).toContain('epic: EP-001');
    expect(first).toContain('depends_on: [US-001]');
    expect(first).toContain('split_from: US-010');
    expect(first).toContain('# US-012: Login form\n\n## Description\nThe form.');
    expect(s.files.get('spec/04_user_stories/US-013-lockout.md')).toContain('depends_on: [US-001, US-012]');

    const original = s.files.get('spec/04_user_stories/US-010-login.md')!;
    expect(original).toContain('superseded_by: [US-012, US-013]');
    expect(original).toContain('status: ready');
    const dependent = s.files.get('spec/04_user_stories/US-011-logout.md')!;
    expect(dependent).toContain('  - US-012\n  - US-013\n  - US-001');
    expect(s.reviews.get('run-1')?.state).toBe('kept');
    expect(s.reindexed).toEqual(
      expect.arrayContaining([
        'spec/04_user_stories/US-012-login-form.md',
        'spec/04_user_stories/US-010-login.md',
        'spec/04_user_stories/US-011-logout.md',
      ]),
    );
  });

  it('any failure leaves no file changed', async () => {
    const s = setup({ failWrite: 'spec/04_user_stories/US-011-logout.md' });
    await proposed(s);
    const before = new Map(s.files);
    await expect(s.service.keepSplit('run-1')).resolves.toEqual({ ok: false, reason: 'The split could not be written: disk full' });
    expect(new Map(s.files)).toEqual(before);
    expect(s.reviews.get('run-1')?.state).toBe('open');
  });

  it('discardSplit closes the proposal without changes', async () => {
    const s = setup();
    await proposed(s);
    const before = new Map(s.files);
    await expect(s.service.discardSplit('run-1')).resolves.toEqual({ ok: true });
    expect(new Map(s.files)).toEqual(before);
    expect(s.reviews.get('run-1')?.state).toBe('discarded');
  });
});

describe('US-209 AC-4: imported stories keep their own layout', () => {
  it('parts use the original keys, the Backlog value of the vocabulary and the minimal editor; section dependencies are rewired', async () => {
    const imported =
      '---\r\nid: US-010\r\ntitle: Login\r\nstatus: ready for development\r\n---\r\n\r\n# US-010: Login\r\n\r\n## Dependencies\r\n- US-001\r\n';
    const dependent = '---\r\nid: US-011\r\nstatus: to do\r\n---\r\n\r\n# Logout\r\n\r\n## Dependencies\r\n- US-010 — needs the login\r\n';
    const s = setup({ files: { 'spec/04_user_stories/US-010-login.md': imported, 'spec/04_user_stories/US-011-logout.md': dependent } });
    const mapping = { ...STANDARD_MAPPING, write: { ...STANDARD_MAPPING.write, backlog: 'to do' } };
    (s.service as unknown as { deps: StorySplitDeps }).deps.mapping = () => mapping;
    await proposed(s);
    await expect(s.service.keepSplit('run-1')).resolves.toMatchObject({ ok: true });

    const part = s.files.get('spec/04_user_stories/US-012-login-form.md')!;
    expect(part.startsWith('---\r\nid: US-012\r\ntitle: Login form\r\nstatus: to do\r\napproval: draft\r\nsplit_from: US-010\r\n')).toBe(
      true,
    );
    expect(part).not.toContain('kind:');
    expect(part).toContain('# US-012: Login form\r\n');
    expect(part).toContain('## Dependencies\r\n- US-001\r\n');
    expect(s.files.get('spec/04_user_stories/US-013-lockout.md')).toContain('## Dependencies\r\n- US-001\r\n- US-012\r\n');
    expect(s.files.get('spec/04_user_stories/US-011-logout.md')).toContain(
      '## Dependencies\r\n- US-012 — needs the login\r\n- US-013 — needs the login\r\n',
    );
    expect(s.files.get('spec/04_user_stories/US-010-login.md')).toContain('superseded_by: [US-012, US-013]\r\n');
  });
});
