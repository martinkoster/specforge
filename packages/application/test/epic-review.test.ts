// SPDX-License-Identifier: Apache-2.0
// US-104 (FR-100, UC-042) epic review and US-105 AI completeness check.
import { describe, expect, it } from 'vitest';
import type { AgentAdapter, RunHandle } from '../src/ports/agent-adapter.js';
import { EpicReviewService, epicCriteria, parseCompleteness, type EpicReviewDeps, type EpicReviewState } from '../src/specs/epic-review.js';
import type { BoardStoryRow } from '../src/board/board-service.js';
import type { RunRecord } from '../src/scheduling/ports.js';

const EPIC = `---
kind: epic
id: EP-001
title: Accounts
approval: approved
---
# EP-001: Accounts

## Goal
Users manage their accounts.

## Epic acceptance criteria
- [ ] EAC-1 A user can register and log in
- [x] EAC-2 A user can reset the password by email

## Scope notes
`;

const row = (storyId: string, status: BoardStoryRow['status'], epicId: string | null = 'EP-001'): BoardStoryRow => ({
  storyId,
  title: `Work on ${storyId}`,
  size: 'S',
  approval: 'approved',
  status,
  subState: 'none',
  order: null,
  queueReason: null,
  waitingFor: [],
  statusNotice: null,
  authorisedAt: null,
  epicId,
});

const run = (id: string, storyId: string, startKind: RunRecord['startKind'], createdAt: string): RunRecord => ({
  id,
  projectId: 'p',
  storyId,
  kind: startKind === 'correct' ? 'correct' : 'implement',
  startKind,
  parentRunId: null,
  status: 'completed',
  startTrigger: null,
  configSnapshot: null,
  createdAt,
  startedAt: createdAt,
  endedAt: createdAt,
  agentSessionId: null,
  lastEventSeq: 0,
});

function setup(options: { stories?: BoardStoryRow[]; epic?: string; adapter?: AgentAdapter } = {}) {
  const files = new Map<string, string>([['spec/04_user_stories/epics/EP-001-accounts.md', options.epic ?? EPIC]]);
  const state = new Map<string, EpicReviewState>();
  const stories = options.stories ?? [row('US-001', 'done'), row('US-002', 'done'), row('US-009', 'ready', null)];
  const created: string[] = [];
  const reindexed: string[] = [];
  const changed: string[] = [];
  const runs: RunRecord[] = [
    run('r1', 'US-001', 'auto', '2026-11-01T00:00:00Z'),
    run('r2', 'US-001', 'correct', '2026-11-02T00:00:00Z'),
    run('r3', 'US-002', 'auto', '2026-11-03T00:00:00Z'),
  ];
  const results: Record<
    string,
    { summary: string; files: { path: string; change: 'A' | 'M' | 'D'; additions: number; deletions: number }[] }
  > = {
    r1: { summary: 'First try', files: [{ path: 'src/login.ts', change: 'A', additions: 10, deletions: 0 }] },
    r2: {
      summary: 'Login with validation',
      files: [
        { path: 'src/login.ts', change: 'A', additions: 12, deletions: 0 },
        { path: 'src/shared.ts', change: 'M', additions: 1, deletions: 1 },
      ],
    },
    r3: { summary: 'Password reset', files: [{ path: 'src/shared.ts', change: 'M', additions: 3, deletions: 0 }] },
  };
  let nextRun = 0;
  const statuses: Record<string, string> = {};
  const deps: EpicReviewDeps = {
    index: {
      epics: () => [
        {
          id: 'EP-001',
          title: 'Accounts',
          approval: 'approved',
          path: 'spec/04_user_stories/epics/EP-001-accounts.md',
          laneOrder: null,
          reviewOutcome: /outcome: (\w+)/.exec(files.get('spec/04_user_stories/epics/EP-001-accounts.md')!)?.[1] ?? null,
        },
      ],
      stories: () => stories,
    },
    runs: {
      runs: () => runs,
      result: (runId) => {
        const r = results[runId];
        return r ? { summary: r.summary, files: r.files } : undefined;
      },
      createRun: () => `ai-${++nextRun}`,
      setRunStatus: (runId, status, reason) => {
        statuses[runId] = reason ? `${status}: ${reason}` : status;
      },
      markStarted: () => undefined,
      setSessionId: () => undefined,
      appendEvents: () => undefined,
    },
    state: {
      get: (_p, epicId) => state.get(epicId),
      save: (_p, epicId, s) => void state.set(epicId, s),
    },
    files: () => ({
      read: async (path) => (files.has(path) ? { content: files.get(path)!, hash: `h${files.get(path)!.length}` } : undefined),
      writeAtomic: async (path, content, { expectedHash }) => {
        const current = files.get(path);
        if (expectedHash !== (current === undefined ? null : `h${current.length}`)) throw new Error('conflict');
        files.set(path, content);
        if (current === undefined) created.push(path);
        return 'h';
      },
    }),
    reindex: async (_p, path) => void reindexed.push(path),
    storiesFolder: () => 'spec/04_user_stories',
    now: () => '2026-11-20T10:00:00.000Z',
    adapter: options.adapter,
    workspace: () => ({ root: '/ws', nonGit: false }),
    env: async () => ({ env: {}, secrets: [] }),
    config: () => ({ maxRunDurationS: 60, idleTimeoutS: 60, agent: {} as never }),
    permissions: { ask: async () => ({ behavior: 'deny', message: 'no' }) },
    implementationActive: () => false,
    onChanged: (_p, epicId) => void changed.push(epicId),
  };
  return { service: new EpicReviewService(deps), files, state, created, reindexed, changed, statuses, stories };
}

describe('US-104 AC-2: epic acceptance criteria', () => {
  it('parses the checklist of the "acceptance criteria" section with EAC IDs (or positional IDs)', () => {
    expect(epicCriteria(EPIC)).toEqual([
      { id: 'EAC-1', text: 'A user can register and log in' },
      { id: 'EAC-2', text: 'A user can reset the password by email' },
    ]);
    expect(epicCriteria('## Acceptance criteria\n- [ ] Works offline\n- [ ] \n- plain\n## Next\n- [ ] not here')).toEqual([
      { id: 'AC-1', text: 'Works offline' },
      { id: 'AC-2', text: 'plain' },
    ]);
    expect(epicCriteria('## Goal\nNothing.')).toEqual([]);
  });
});

describe('US-104: epic review', () => {
  it('AC-2: shows the stories with review outcome and run summary, the union of changed files and the criteria', async () => {
    const { service } = setup();
    const view = await service.get('p', 'EP-001');
    expect(view.epic).toMatchObject({ id: 'EP-001', title: 'Accounts', goal: 'Users manage their accounts.', status: 'ready_for_review' });
    expect(view.epic.progress).toMatchObject({ done: 2, total: 2 });
    expect(view.stories).toEqual([
      {
        storyId: 'US-001',
        title: 'Work on US-001',
        status: 'done',
        runId: 'r2',
        runs: 2,
        corrections: 1,
        summary: 'Login with validation',
      },
      { storyId: 'US-002', title: 'Work on US-002', status: 'done', runId: 'r3', runs: 1, corrections: 0, summary: 'Password reset' },
    ]);
    expect(view.files).toEqual([
      { path: 'src/login.ts', changes: [{ storyId: 'US-001', runId: 'r2', change: 'A', additions: 12, deletions: 0 }] },
      {
        path: 'src/shared.ts',
        changes: [
          { storyId: 'US-001', runId: 'r2', change: 'M', additions: 1, deletions: 1 },
          { storyId: 'US-002', runId: 'r3', change: 'M', additions: 3, deletions: 0 },
        ],
      },
    ]);
    expect(view.criteria).toEqual([
      { id: 'EAC-1', text: 'A user can register and log in', checked: false },
      { id: 'EAC-2', text: 'A user can reset the password by email', checked: false },
    ]);
    expect(view.outcome).toBeNull();
    expect(view.aiCheck).toBeNull();
    await expect(service.get('p', 'EP-404')).rejects.toThrow('Unknown epic EP-404.');
  });

  it('AC-1: epics whose stories are all Done and whose review is open await review', () => {
    const { service } = setup();
    expect(service.awaitingReview('p')).toEqual([{ epicId: 'EP-001', title: 'Accounts' }]);
    expect(setup({ stories: [row('US-001', 'done'), row('US-002', 'review')] }).service.awaitingReview('p')).toEqual([]);
  });

  it('AC-3: Confirm epic Done stores the outcome in the epic file and the checklist with the decision', async () => {
    const { service, files, state, changed } = setup();
    await service.confirm('p', 'EP-001', ['EAC-1', 'EAC-2']);
    const content = files.get('spec/04_user_stories/epics/EP-001-accounts.md')!;
    expect(content).toContain('epic_review:\n  outcome: confirmed\n  decided_at: 2026-11-20T10:00:00.000Z');
    expect(content).toContain('## Epic acceptance criteria');
    expect(state.get('EP-001')).toMatchObject({ checklist: ['EAC-1', 'EAC-2'] });
    expect(changed).toEqual(['EP-001']);
    const view = await service.get('p', 'EP-001');
    expect(view.outcome).toBe('confirmed');
    expect(view.epic.status).toBe('done');
    expect(view.criteria.map((c) => c.checked)).toEqual([true, true]);
    expect(service.awaitingReview('p')).toEqual([]);
  });

  it('AC-3: Skip review stores `skipped`; neither decision is possible before every story is Done', async () => {
    const { service, files } = setup();
    await service.skip('p', 'EP-001');
    expect(files.get('spec/04_user_stories/epics/EP-001-accounts.md')).toContain('outcome: skipped');
    const open = setup({ stories: [row('US-001', 'done'), row('US-002', 'in_progress')] });
    await expect(open.service.skip('p', 'EP-001')).rejects.toThrow('EP-001 is not ready for its epic review (in progress).');
    await expect(open.service.confirm('p', 'EP-001', [])).rejects.toThrow('not ready');
  });

  it('AC-3: Add follow-up story creates a Backlog/Draft story in the epic and clears a stored outcome', async () => {
    const { service, files, created, reindexed, state } = setup();
    await service.confirm('p', 'EP-001', ['EAC-1']);
    const result = await service.addFollowUp('p', 'EP-001', {
      title: 'Send the password reset email',
      description: 'The reset mail is missing.',
    });
    expect(result).toEqual({ storyId: 'US-010', path: 'spec/04_user_stories/US-010-send-the-password-reset-email.md' });
    expect(created).toEqual([result.path]);
    const story = files.get(result.path)!;
    expect(story).toContain(
      'kind: story\nid: US-010\ntitle: Send the password reset email\nstatus: backlog\napproval: draft\nepic: EP-001\n',
    );
    expect(story).toContain('## Description\nThe reset mail is missing.');
    expect(files.get('spec/04_user_stories/epics/EP-001-accounts.md')).not.toContain('epic_review');
    expect(reindexed).toContain(result.path);
    expect(state.get('EP-001')).toMatchObject({ checklist: [] });
    await expect(service.addFollowUp('p', 'EP-001', { title: '  ' })).rejects.toThrow('A follow-up story needs a title.');
  });
});

describe('US-105: AI completeness check', () => {
  const RESULT =
    'Done.\n```specforge-result\n{"criteria":[{"id":"EAC-1","covered":true,"explanation":"Login exists."},' +
    '{"id":"EAC-2","covered":false,"explanation":"Password reset email not covered","followUp":{"title":"Send the password reset email","description":"Send the mail."}}]}\n```\n';

  function agent(text: string, prompts: string[], kinds: string[] = []): AgentAdapter {
    return {
      capabilities: () => ({ resume: false }) as never,
      start: (request, handlers) => {
        prompts.push(request.prompt);
        kinds.push(request.kind);
        handlers.onEvent({ type: 'output', text: 'checking' });
        const handle: RunHandle = {
          done: Promise.resolve({ status: 'completed', resultText: text, sessionId: 's' }),
          cancel: async () => undefined,
        } as never;
        return handle;
      },
    } as never;
  }

  it('parses covered criteria and gaps; invalid blocks give null', () => {
    expect(parseCompleteness(RESULT)).toEqual([
      { id: 'EAC-1', covered: true, explanation: 'Login exists.' },
      {
        id: 'EAC-2',
        covered: false,
        explanation: 'Password reset email not covered',
        followUp: { title: 'Send the password reset email', description: 'Send the mail.' },
      },
    ]);
    expect(parseCompleteness('no block')).toBeNull();
    expect(parseCompleteness('```specforge-result\n{"criteria":"x"}\n```')).toBeNull();
    expect(parseCompleteness('```specforge-result\nnot json\n```')).toBeNull();
  });

  it('AC-1/AC-2: starts a read-only quality_check run with the criteria and combined changes; results list ✓ and ⚠', async () => {
    const prompts: string[] = [];
    const kinds: string[] = [];
    const { service, state, changed, statuses } = setup({ adapter: agent(RESULT, prompts, kinds) });
    const start = await service.aiCheck('p', 'EP-001');
    expect(start).toEqual({ ok: true, runId: 'ai-1' });
    await service.settled();
    expect(kinds).toEqual(['quality_check']);
    expect(prompts[0]).toContain('Do not change any file.');
    expect(prompts[0]).toContain('- EAC-2: A user can reset the password by email');
    expect(prompts[0]).toContain('- src/shared.ts (M, US-001, US-002)');
    expect(prompts[0]).toContain('US-002 Work on US-002: Password reset');
    expect(statuses['ai-1']).toBe('completed');
    expect(state.get('EP-001')?.aiCheck).toMatchObject({ runId: 'ai-1', status: 'completed' });
    const view = await service.get('p', 'EP-001');
    expect(view.aiCheck?.items.map((i) => [i.id, i.covered])).toEqual([
      ['EAC-1', true],
      ['EAC-2', false],
    ]);
    expect(view.aiCheck?.items[1]?.text).toBe('A user can reset the password by email');
    expect(changed).toEqual(['EP-001', 'EP-001']);
  });

  it('reports a missing adapter, a missing result block and a failed run', async () => {
    expect(await setup().service.aiCheck('p', 'EP-001')).toEqual({ ok: false, reason: 'No agent adapter is available to run the check.' });
    const noBlock = setup({ adapter: agent('nothing', []) });
    await noBlock.service.aiCheck('p', 'EP-001');
    await noBlock.service.settled();
    expect(noBlock.state.get('EP-001')?.aiCheck).toMatchObject({ status: 'failed', reason: 'The check returned no valid result block.' });
    expect(noBlock.statuses['ai-1']).toContain('completed_no_result');
    const failing: AgentAdapter = {
      capabilities: () => ({}) as never,
      start: () => ({ done: Promise.resolve({ status: 'failed', reason: 'boom' }), cancel: async () => undefined }) as never,
    } as never;
    const failed = setup({ adapter: failing });
    await failed.service.aiCheck('p', 'EP-001');
    await failed.service.settled();
    expect(failed.state.get('EP-001')?.aiCheck).toMatchObject({ status: 'failed', reason: 'boom' });
  });
});
