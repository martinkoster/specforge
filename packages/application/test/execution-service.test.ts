// SPDX-License-Identifier: Apache-2.0
import type { ExecSubState } from '@specforge/domain';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  ExecutionService,
  type AgentAdapter,
  type AgentOutcome,
  type ExecutionDeps,
  type LaunchRequest,
  QUESTION_BLOCK_INSTRUCTION,
  type PermissionAnswer,
  type RunEventRecord,
  type RunHooks,
  type RunRequest,
} from '../src/index.js';

afterEach(() => {
  vi.useRealTimers();
});

/** A final message with a valid structured result (US-051). */
const VALID_RESULT = ['Done.', '```specforge-result', '{"outcome":"success","summary":"Done."}', '```', ''].join('\n');

/** A controllable agent: the test drives events, permission asks and the outcome. */
class ScriptedAdapter implements AgentAdapter {
  readonly type = 'scripted';
  requests: RunRequest[] = [];
  hooks!: RunHooks;
  cancelled = false;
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
    return {
      sessionId: Promise.resolve('session-1'),
      done,
      cancel: async () => {
        this.cancelled = true;
        this.finish({ status: 'cancelled' });
      },
    };
  }
  complete(text = VALID_RESULT) {
    this.finish({ status: 'completed', sessionId: 'session-1', resultText: text });
  }
  fail(reason: string) {
    this.finish({ status: 'failed', reason });
  }
}

const request: LaunchRequest = {
  runId: 'run-1',
  projectId: 'p1',
  storyId: 'US-001',
  startKind: 'implement',
  trigger: 'StoryAuthorised US-001',
};

function setup(overrides: Partial<ExecutionDeps> = {}) {
  const adapter = new ScriptedAdapter();
  const statuses: string[] = [];
  const reasons: Record<string, string> = {};
  const subStates: ExecSubState[] = [];
  const notices: (string | null)[] = [];
  const events: RunEventRecord[] = [];
  const flushes: number[] = [];
  const emitted: string[] = [];
  const finished: string[] = [];
  const completed: string[] = [];
  const requeued: unknown[] = [];
  const results: unknown[] = [];
  const touches: unknown[] = [];
  const processes: unknown[] = [];
  const asks: unknown[] = [];
  let answer: (a: PermissionAnswer) => void = () => undefined;
  const deps: ExecutionDeps = {
    store: {
      setRunStatus: (_id, status, reason) => {
        statuses.push(status);
        if (reason) reasons[status] = reason;
      },
      markStarted: () => undefined,
      setSessionId: () => undefined,
      appendEvents: (_runId, batch) => {
        flushes.push(batch.length);
        events.push(...batch);
      },
      setSubState: (_p, _s, sub) => void subStates.push(sub),
      setStatusNotice: (_p, _s, notice) => void notices.push(notice),
      requeueConflict: (_p, storyId, entry, files) => void requeued.push({ storyId, entry, files }),
      saveResult: (runId, result) => void results.push({ runId, ...result }),
      recordTouches: (_p, storyId, runId, paths) => void touches.push({ storyId, runId, paths }),
      recordProcess: (runId, record) => void processes.push({ runId, record }),
    },
    spaces: {
      prepare: async () => ({ kind: 'ready', cwd: '/wt/US-001', workspaceRoot: '/wt/US-001', nonGit: false }),
      changes: async () => [
        { path: 'src/login.ts', change: 'A' as const, additions: 10, deletions: 0 },
        { path: 'README.md', change: 'M' as const, additions: 1, deletions: 1 },
      ],
    },
    prompts: { build: async () => ({ prompt: 'Implement US-001.', systemAppend: 'Do not modify spec/.' }) },
    adapter,
    env: async () => ({ env: { ANTHROPIC_API_KEY: 'sk-secret-value-123', LANG: 'C' }, secrets: ['sk-secret-value-123'] }),
    config: () => ({ maxRunDurationS: 3600, idleTimeoutS: 600, agent: { model: 'claude-opus-5-5', env: [] } }),
    permissions: {
      ask: (_ctx, a) => {
        asks.push(a);
        return new Promise((resolve) => (answer = resolve));
      },
    },
    implementationActive: () => false,
    transitions: { completed: async (_p, storyId) => void completed.push(storyId) },
    onFinished: (r, outcome) => void finished.push(`${r.storyId}:${outcome}`),
    emit: (_runId, event) => void emitted.push(event.type === 'output' ? event.text : event.type),
    now: () => '2026-10-15T12:00:00.000Z',
    ...overrides,
  };
  return {
    deps,
    results,
    touches,
    processes,
    service: new ExecutionService(deps),
    adapter,
    statuses,
    reasons,
    subStates,
    notices,
    events,
    flushes,
    emitted,
    finished,
    completed,
    requeued,
    asks,
    answer: (a: PermissionAnswer) => answer(a),
  };
}

const tick = () => new Promise((r) => setTimeout(r, 0));

describe('US-048 AC-1: launch through the adapter with the prepared execution space', () => {
  it('starts the agent in the execution space with prompt, model and environment; statuses follow the lifecycle', async () => {
    const s = setup();

    const done = s.service.launch(request);
    await tick();

    expect(s.adapter.requests).toEqual([
      {
        runId: 'run-1',
        kind: 'implement',
        cwd: '/wt/US-001',
        prompt: 'Implement US-001.',
        systemAppend: 'Do not modify spec/.',
        config: { model: 'claude-opus-5-5', env: { ANTHROPIC_API_KEY: 'sk-secret-value-123', LANG: 'C' } },
      },
    ]);
    expect(s.statuses).toEqual(['running']);
    expect(s.subStates).toEqual(['running']);
    s.adapter.complete();
    await done;
    expect(s.statuses).toEqual(['running', 'completed']);
  });

  it('correction runs use the correct run kind', async () => {
    const s = setup();
    const done = s.service.launch({ ...request, startKind: 'correct', parentRunId: 'run-0' });
    await tick();
    expect(s.adapter.requests[0]!.kind).toBe('correct');
    s.adapter.complete();
    await done;
  });

  it('without an agent adapter the run fails with a stated reason', async () => {
    const s = setup({ adapter: undefined });
    await s.service.launch(request);
    expect(s.statuses).toEqual(['failed']);
    expect(s.reasons.failed).toMatch(/No agent adapter/);
    expect(s.subStates).toEqual(['failed']);
    expect(s.finished).toEqual(['US-001:failed']);
  });

  it('a merge conflict while preparing blocks the story (queued, reason conflict) instead of starting the agent', async () => {
    const s = setup({
      spaces: {
        prepare: async () => ({ kind: 'blocked_conflict', files: ['src/a.ts'], message: 'US-001 conflicts with US-002 in src/a.ts.' }),
      },
    });

    await s.service.launch(request);

    expect(s.adapter.requests).toEqual([]);
    expect(s.statuses).toEqual(['cancelled']);
    expect(s.subStates).toEqual(['blocked_conflict']);
    expect(s.requeued).toEqual([
      { storyId: 'US-001', entry: { queuedAt: '2026-10-15T12:00:00.000Z', startKind: 'implement' }, files: ['src/a.ts'] },
    ]);
    expect(s.notices.at(-1)).toBe('US-001 conflicts with US-002 in src/a.ts.');
    expect(s.finished).toEqual(['US-001:cancelled']);
  });
});

describe('US-048 AC-2: redacted, batched event persistence', () => {
  it('redacts secrets and persists events in batches of 200 or every 100 ms', async () => {
    vi.useFakeTimers();
    const s = setup();
    const done = s.service.launch(request);
    await vi.advanceTimersByTimeAsync(0);

    s.adapter.hooks.onEvent({ type: 'output', text: 'key is sk-secret-value-123' });
    for (let i = 0; i < 249; i++) s.adapter.hooks.onEvent({ type: 'output', text: `line ${i}` });
    expect(s.flushes).toEqual([200]);
    await vi.advanceTimersByTimeAsync(100);
    expect(s.flushes).toEqual([200, 50]);

    expect(s.events[0]).toEqual({
      seq: 1,
      ts: '2026-10-15T12:00:00.000Z',
      type: 'output',
      payload: { type: 'output', text: 'key is ***' },
    });
    expect(s.events.map((e) => e.seq)).toEqual(Array.from({ length: 250 }, (_, i) => i + 1));
    expect(s.emitted[0]).toBe('key is ***');
    s.adapter.complete();
    await done;
  });

  it('flushes remaining events when the run ends', async () => {
    const s = setup();
    const done = s.service.launch(request);
    await tick();
    s.adapter.hooks.onEvent({ type: 'output', text: 'last words' });
    s.adapter.complete();
    await done;
    expect(s.events.map((e) => (e.payload as { text?: string }).text)).toContain('last words');
  });
});

describe('US-048 AC-3: timeouts', () => {
  it('fails a run that exceeds the maximum duration (Failed (timeout))', async () => {
    vi.useFakeTimers();
    const s = setup({ config: () => ({ maxRunDurationS: 60, idleTimeoutS: 3600, agent: { env: [] } }) });
    const done = s.service.launch(request);
    await vi.advanceTimersByTimeAsync(0);

    for (let t = 0; t < 6; t++) {
      s.adapter.hooks.onEvent({ type: 'output', text: 'working' });
      await vi.advanceTimersByTimeAsync(10_000);
    }
    await vi.advanceTimersByTimeAsync(1_000);
    await done;

    expect(s.adapter.cancelled).toBe(true);
    expect(s.statuses.at(-1)).toBe('failed');
    expect(s.reasons.failed).toBe('Timeout: the run exceeded the maximum duration of 1 min.');
    expect(s.notices.at(-1)).toBe('Failed (timeout)');
    expect(s.finished).toEqual(['US-001:failed']);
  });

  it('fails an idle run', async () => {
    vi.useFakeTimers();
    const s = setup({ config: () => ({ maxRunDurationS: 3600, idleTimeoutS: 30, agent: { env: [] } }) });
    const done = s.service.launch(request);
    await vi.advanceTimersByTimeAsync(31_000);
    await done;
    expect(s.reasons.failed).toBe('Timeout: no agent activity for 30 s.');
  });

  it('waiting for a permission decision pauses both timeouts', async () => {
    vi.useFakeTimers();
    const s = setup({ config: () => ({ maxRunDurationS: 60, idleTimeoutS: 30, agent: { env: [] } }) });
    const done = s.service.launch(request);
    await vi.advanceTimersByTimeAsync(0);

    const decision = s.adapter.hooks.onPermission({ toolUseId: 't', toolName: 'Bash', input: { command: 'npm test' }, cwd: '/wt/US-001' });
    await vi.advanceTimersByTimeAsync(10 * 60_000);
    expect(s.statuses).toEqual(['running']);
    expect(s.subStates).toEqual(['running', 'awaiting_permission']);

    s.answer({ behavior: 'allow' });
    await expect(decision).resolves.toEqual({ behavior: 'allow' });
    expect(s.subStates.at(-1)).toBe('running');
    s.adapter.complete();
    await done;
    expect(s.statuses).toEqual(['running', 'completed']);
  });

  it('relays permission asks with the run context to the broker', async () => {
    const s = setup();
    const done = s.service.launch(request);
    await tick();
    void s.adapter.hooks.onPermission({ toolUseId: 't', toolName: 'Write', input: { file_path: 'a.ts' }, cwd: '/wt/US-001' });
    await tick();
    expect(s.asks).toEqual([{ toolUseId: 't', toolName: 'Write', input: { file_path: 'a.ts' }, cwd: '/wt/US-001' }]);
    s.answer({ behavior: 'deny', message: 'no' });
    s.adapter.complete();
    await done;
  });
});

describe('US-048 AC-4: outcome', () => {
  it('a completed run moves the story to Review and frees the slot', async () => {
    const s = setup();
    const done = s.service.launch(request);
    await tick();
    s.adapter.complete();
    await done;

    expect(s.completed).toEqual(['US-001']);
    expect(s.finished).toEqual(['US-001:completed']);
  });

  it('a failed run keeps the story In Progress (Failed) with the reason and frees the slot', async () => {
    const s = setup();
    const done = s.service.launch(request);
    await tick();
    s.adapter.fail('The agent crashed.');
    await done;

    expect(s.completed).toEqual([]);
    expect(s.subStates.at(-1)).toBe('failed');
    expect(s.reasons.failed).toBe('The agent crashed.');
    expect(s.notices.at(-1)).toBe('Failed: The agent crashed.');
    expect(s.finished).toEqual(['US-001:failed']);
  });

  it('an error while preparing fails the run instead of leaving it in Preparing', async () => {
    const s = setup({ spaces: { prepare: async () => Promise.reject(new Error('worktree locked')) } });
    await s.service.launch(request);
    expect(s.reasons.failed).toBe('Preparing the run failed: worktree locked');
    expect(s.finished).toEqual(['US-001:failed']);
  });
});

describe('US-048 AC-3: permission asked while the agent starts', () => {
  it('does not trip the timeouts (timers run before the agent starts)', async () => {
    const adapter = new ScriptedAdapter();
    const start = adapter.start.bind(adapter);
    let decision: Promise<PermissionAnswer> | undefined;
    adapter.start = (req, hooks) => {
      const handle = start(req, hooks);
      // Some agents ask for a permission synchronously, before start() returns.
      decision = hooks.onPermission({ toolUseId: 't', toolName: 'Write', input: {}, cwd: '/wt' });
      return handle;
    };
    const s = setup({ adapter });
    const done = s.service.launch(request);
    await tick();
    await tick();

    expect(s.statuses).toEqual(['running']);
    s.answer({ behavior: 'allow' });
    await decision;
    adapter.complete();
    await done;
    expect(s.statuses).toEqual(['running', 'completed']);
  });
});

describe('Core shutdown', () => {
  it('shutdown cancels active runs and waits until they have ended', async () => {
    const s = setup();
    const done = s.service.launch(request);
    await tick();

    await s.service.shutdown();

    expect(s.adapter.cancelled).toBe(true);
    await done;
    expect(s.finished).toEqual(['US-001:cancelled']);
    expect(s.statuses.at(-1)).toBe('interrupted');
    expect(s.subStates.at(-1)).toBe('interrupted');
  });

  it('launches after shutdown fail immediately', async () => {
    const s = setup();
    await s.service.shutdown();
    await s.service.launch(request);
    expect(s.adapter.requests).toEqual([]);
    expect(s.reasons.failed).toMatch(/shutting down/);
  });

  it('US-159: a run still preparing when SpecForge closes does not start its agent and is interrupted', async () => {
    let prepared: () => void = () => undefined;
    const s = setup({
      spaces: {
        prepare: () =>
          new Promise((resolve) => {
            prepared = () => resolve({ kind: 'ready', cwd: '/wt/US-001', workspaceRoot: '/wt/US-001', nonGit: false });
          }),
      },
    });
    const done = s.service.launch(request);
    await tick();
    const closed = s.service.shutdown();
    prepared();
    await closed;
    await done;
    expect(s.adapter.requests).toEqual([]);
    expect(s.statuses.at(-1)).toBe('interrupted');
    expect(s.subStates.at(-1)).toBe('interrupted');
  });
});

describe('US-051: result and changes of a completed run', () => {
  const block = (json: object) => `Done.\n\n\`\`\`specforge-result\n${JSON.stringify(json)}\n\`\`\`\n`;

  it('AC-1/AC-2/AC-3: stores the parsed result with the computed changes and records the touched files', async () => {
    const s = setup();
    const done = s.service.launch(request);
    await tick();
    s.adapter.complete(
      block({
        outcome: 'success',
        summary: 'Login added.',
        tests: { run: 3, passed: 3, failed: 0 },
        recommendations: [{ type: 'follow_up', text: 'Add rate limiting' }],
      }),
    );
    await done;

    expect(s.statuses.at(-1)).toBe('completed');
    expect(s.results).toEqual([
      {
        runId: 'run-1',
        result: {
          outcome: 'success',
          summary: 'Login added.',
          tests: { run: 3, passed: 3, failed: 0 },
          changedFiles: [],
          openIssues: [],
          recommendations: [{ type: 'follow_up', text: 'Add rate limiting' }],
        },
        unavailableReason: null,
        computedFiles: [
          { path: 'src/login.ts', change: 'A', additions: 10, deletions: 0 },
          { path: 'README.md', change: 'M', additions: 1, deletions: 1 },
        ],
        rawResult: expect.stringContaining('specforge-result'),
      },
    ]);
    expect(s.touches).toEqual([{ storyId: 'US-001', runId: 'run-1', paths: ['src/login.ts', 'README.md'] }]);
  });

  it('AC-1: without a valid block the run is "completed — result unavailable"; changes are still computed', async () => {
    const s = setup();
    const done = s.service.launch(request);
    await tick();
    s.adapter.complete('All done, no block.');
    await done;

    expect(s.statuses.at(-1)).toBe('completed_no_result');
    expect(s.results[0]).toMatchObject({
      result: null,
      unavailableReason: 'The agent did not report a structured result.',
      computedFiles: expect.any(Array),
    });
    expect(s.completed).toEqual(['US-001']);
  });

  it('a failure to compute changes does not fail the completed run', async () => {
    const s = setup({
      spaces: {
        prepare: async () => ({ kind: 'ready', cwd: '/wt', workspaceRoot: '/wt', nonGit: false }),
        changes: async () => Promise.reject(new Error('git broke')),
      },
    });
    const done = s.service.launch(request);
    await tick();
    s.adapter.complete(block({ outcome: 'success', summary: 'x' }));
    await done;
    expect(s.statuses.at(-1)).toBe('completed');
    expect(s.results[0]).toMatchObject({ computedFiles: [] });
  });
});

describe('US-049 AC-1: cancelling a run', () => {
  /** An adapter whose process may ignore the cancel request; killing the tree ends it. */
  class StubbornAdapter extends ScriptedAdapter {
    constructor(private readonly honoursCancel: boolean) {
      super();
    }
    override start(request: RunRequest, hooks: RunHooks) {
      const handle = super.start(request, hooks);
      return {
        ...handle,
        pid: () => 4242,
        cancel: async () => {
          if (this.honoursCancel) await handle.cancel();
        },
      };
    }
  }

  function cancelSetup(honoursCancel: boolean, killEnds = true) {
    const adapter = new StubbornAdapter(honoursCancel);
    const killed: number[] = [];
    const s = setup({
      adapter,
      processes: {
        identify: async (pid) => ({ pid, startTime: 't0', commandLine: 'claude --print' }),
        killTree: async (pid) => {
          killed.push(pid);
          if (killEnds) adapter.fail('killed');
        },
      },
    });
    return { ...s, adapter, killed };
  }

  it('a cooperating agent ends quickly: run Cancelled, slot freed', async () => {
    const s = cancelSetup(true);
    const done = s.service.launch(request);
    await tick();

    await expect(s.service.cancel('run-1')).resolves.toBe(true);
    await done;

    expect(s.statuses.at(-1)).toBe('cancelled');
    expect(s.killed).toEqual([]);
    expect(s.finished).toEqual(['US-001:cancelled']);
  });

  it('kills the process tree when the agent does not stop within 5 s', async () => {
    vi.useFakeTimers();
    const s = cancelSetup(false);
    const done = s.service.launch(request);
    await vi.advanceTimersByTimeAsync(0);

    const cancelled = s.service.cancel('run-1');
    await vi.advanceTimersByTimeAsync(5_000);
    await cancelled;
    await done;

    expect(s.killed).toEqual([4242]);
    expect(s.statuses.at(-1)).toBe('cancelled');
    expect(s.finished).toEqual(['US-001:cancelled']);
  });

  it('marks the run Cancelled after 10 s even if nothing ends', async () => {
    vi.useFakeTimers();
    const s = cancelSetup(false, false);
    void s.service.launch(request);
    await vi.advanceTimersByTimeAsync(0);

    const cancelled = s.service.cancel('run-1');
    await vi.advanceTimersByTimeAsync(10_000);
    await expect(cancelled).resolves.toBe(true);

    expect(s.statuses.at(-1)).toBe('cancelled');
    expect(s.finished).toEqual(['US-001:cancelled']);
    // A late outcome changes nothing.
    s.adapter.complete();
    await vi.advanceTimersByTimeAsync(0);
    expect(s.finished).toEqual(['US-001:cancelled']);
  });

  it('cancelling an unknown run returns false', async () => {
    const s = setup();
    await expect(s.service.cancel('nope')).resolves.toBe(false);
  });
});

describe('US-049 AC-3: process registry', () => {
  it('records the identity of the agent process when the adapter reports its pid', async () => {
    const adapter = new ScriptedAdapter();
    const start = adapter.start.bind(adapter);
    adapter.start = (req, hooks) => ({ ...start(req, hooks), pid: () => 777 });
    const s = setup({
      adapter,
      processes: { identify: async (pid) => ({ pid, startTime: 'st', commandLine: 'agent' }), killTree: async () => undefined },
    });

    const done = s.service.launch(request);
    await tick();
    await tick();
    adapter.complete();
    await done;

    expect(s.processes).toEqual([{ runId: 'run-1', record: { pid: 777, startTime: 'st', commandLine: 'agent' } }]);
  });

  it('US-045: a pid that is known only once the agent process runs is recorded when the session starts', async () => {
    const adapter = new ScriptedAdapter();
    const start = adapter.start.bind(adapter);
    const agent: { pid?: number } = {};
    adapter.start = (req, hooks) => ({ ...start(req, hooks), pid: () => agent.pid });
    const s = setup({
      adapter,
      processes: { identify: async (p) => ({ pid: p, startTime: 'st', commandLine: 'claude' }), killTree: async () => undefined },
    });

    const done = s.service.launch(request);
    await tick();
    agent.pid = 778;
    adapter.hooks.onEvent({ type: 'session', sessionId: 'session-1' });
    await tick();
    adapter.complete();
    await done;

    expect(s.processes).toEqual([{ runId: 'run-1', record: { pid: 778, startTime: 'st', commandLine: 'claude' } }]);
  });
});

describe('US-055 AC-2: resume continues the agent session of the stopped run', () => {
  it('passes the previous session id to an adapter that supports resume', async () => {
    const s = setup({ resumeSession: (r) => (r.parentRunId === 'run-0' ? 'session-0' : undefined) });
    const done = s.service.launch({ ...request, startKind: 'resume', parentRunId: 'run-0' });
    await vi.waitFor(() => expect(s.adapter.requests).toHaveLength(1));
    expect(s.adapter.requests[0]!.resumeSessionId).toBe('session-0');
    s.adapter.complete();
    await done;
  });

  it('starts a fresh session for retries and for adapters without resume', async () => {
    const retry = setup({ resumeSession: () => 'session-0' });
    const a = retry.service.launch({ ...request, startKind: 'retry', parentRunId: 'run-0' });
    await vi.waitFor(() => expect(retry.adapter.requests).toHaveLength(1));
    expect(retry.adapter.requests[0]!.resumeSessionId).toBeUndefined();
    retry.adapter.complete();
    await a;

    const noResume = setup({ resumeSession: () => 'session-0' });
    noResume.adapter.capabilities = () => ({ resume: false, permissionRelay: true, structuredResult: true, models: [] });
    const b = noResume.service.launch({ ...request, startKind: 'resume', parentRunId: 'run-0' });
    await vi.waitFor(() => expect(noResume.adapter.requests).toHaveLength(1));
    expect(noResume.adapter.requests[0]!.resumeSessionId).toBeUndefined();
    noResume.adapter.complete();
    await b;
  });
});

describe('US-122 AC-2/AC-3: DoD reports are stored with the result', () => {
  const dod = [
    { id: 'tests', text: 'Tests pass.' },
    { id: 'docs', text: 'README updated.' },
  ];
  const prompts = { build: async () => ({ prompt: 'Implement US-001.', systemAppend: 'DoD…', dod }) };

  it('stores one report per item, not_reported for missing ones, and logs ignored unknown ids', async () => {
    const s = setup({ prompts });
    const done = s.service.launch(request);
    await tick();
    s.adapter.complete(
      'Done.\n```specforge-result\n{"outcome":"success","summary":"Done.","dod":[{"id":"tests","status":"met","note":"12 passed"},{"id":"lint","status":"met"}]}\n```\n',
    );
    await done;
    expect(s.results[0]).toMatchObject({
      dodItems: [
        { itemId: 'tests', status: 'met', note: '12 passed' },
        { itemId: 'docs', status: 'not_reported', note: null },
      ],
    });
    expect(s.events.some((e) => JSON.stringify(e.payload).includes('Ignored the definition-of-done report for unknown item lint'))).toBe(
      true,
    );
  });

  it('a run without a structured result reports every item as not reported', async () => {
    const s = setup({ prompts });
    const done = s.service.launch(request);
    await tick();
    s.adapter.complete('No block.');
    await done;
    expect(s.results[0]).toMatchObject({ dodItems: [{ status: 'not_reported' }, { status: 'not_reported' }] });
  });
});

describe('US-123 AC-1/AC-2: check commands run after the agent, before Review, holding the run slot', () => {
  const checks = [
    { id: 'unit', argv: ['pnpm', 'test'] },
    { id: 'lint', argv: ['pnpm', 'lint'] },
  ];

  it('shows Checking… (n/m), runs in the execution space without provider secrets, then moves to Review', async () => {
    let release: () => void = () => undefined;
    const inputs: unknown[] = [];
    const s = setup({
      prompts: { build: async () => ({ prompt: 'Implement US-001.', checks }) },
      checks: {
        run: async (input) => {
          inputs.push({ cwd: input.cwd, env: input.env, checks: input.checks, runId: input.runId, projectId: input.projectId });
          input.onProgress?.(0, 2);
          input.onProgress?.(1, 2);
          await new Promise<void>((r) => (release = r));
          input.onProgress?.(2, 2);
          expect(input.redact('key sk-secret-value-123')).toBe('key ***');
          return [];
        },
      },
    });
    const done = s.service.launch(request);
    await tick();
    s.adapter.complete();
    await vi.waitFor(() => expect(inputs).toHaveLength(1));

    expect(s.subStates.at(-1)).toBe('checking');
    expect(s.notices).toContain('Checking… (1/2)');
    expect(s.completed).toEqual([]);
    expect(s.finished).toEqual([]);
    expect(inputs[0]).toEqual({ cwd: '/wt/US-001', env: { LANG: 'C' }, checks, runId: 'run-1', projectId: 'p1' });

    release();
    await done;
    expect(s.notices.at(-1)).toBeNull();
    expect(s.completed).toEqual(['US-001']);
    expect(s.finished).toEqual(['US-001:completed']);
    expect(s.statuses.at(-1)).toBe('completed');
  });

  it('runs without declared checks skip the checking state', async () => {
    const s = setup({ prompts: { build: async () => ({ prompt: 'Implement US-001.', checks: [] }) }, checks: { run: async () => [] } });
    const done = s.service.launch(request);
    await tick();
    s.adapter.complete();
    await done;
    expect(s.subStates).not.toContain('checking');
  });
});

describe('US-156: blocking agent questions during a run', () => {
  const ask = {
    questions: [
      {
        text: 'Store sessions in sk-secret-value-123?',
        ruleIds: ['IMP-3'],
        options: [
          { id: 'a', label: 'SQLite' },
          { id: 'b', label: 'Files' },
        ],
        recommendedOptionId: 'a',
        allowOwn: true,
      },
    ],
  };

  function questionSetup() {
    const asked: unknown[] = [];
    const cancelled: string[] = [];
    let reply: (answers: { optionId: string | null; text: string }[]) => void = () => undefined;
    let reject: (e: Error) => void = () => undefined;
    const s = setup({
      config: () => ({ maxRunDurationS: 60, idleTimeoutS: 30, agent: { env: [] } }),
      questions: {
        ask: (ctx, a) => {
          asked.push({ ctx, a });
          return new Promise((resolve, rej) => {
            reply = resolve;
            reject = rej;
          });
        },
        cancelRun: (runId) => {
          cancelled.push(runId);
          reject(new Error('The run was cancelled.'));
        },
      },
    });
    return { ...s, asked, cancelled, reply: (a: Parameters<typeof reply>[0]) => reply(a) };
  }

  it('AC-2: the story is awaiting an answer, the slot stays held and both timers pause while it waits', async () => {
    vi.useFakeTimers();
    const s = questionSetup();
    const done = s.service.launch(request);
    await vi.advanceTimersByTimeAsync(0);

    const answers = s.adapter.hooks.onQuestion!(ask);
    await vi.advanceTimersByTimeAsync(10 * 60_000);
    expect(s.subStates).toEqual(['running', 'awaiting_answer']);
    expect(s.statuses).toEqual(['running']);
    expect(s.finished).toEqual([]);
    expect(s.service.activeRuns().map((r) => r.runId)).toEqual(['run-1']);

    s.reply([{ optionId: 'a', text: 'SQLite' }]);
    await expect(answers).resolves.toEqual([{ optionId: 'a', text: 'SQLite' }]);
    expect(s.subStates.at(-1)).toBe('running');
    s.adapter.complete();
    await done;
    expect(s.statuses).toEqual(['running', 'completed']);
  });

  it('AC-3: the question is relayed redacted with the run context; the log shows the question and the answer received', async () => {
    const s = questionSetup();
    const done = s.service.launch(request);
    await tick();
    const answers = s.adapter.hooks.onQuestion!(ask);
    await tick();
    expect(s.asked).toEqual([
      {
        ctx: { runId: 'run-1', projectId: 'p1', storyId: 'US-001', redact: expect.any(Function) },
        a: { questions: [expect.objectContaining({ text: 'Store sessions in ***?' })] },
      },
    ]);
    s.reply([{ optionId: null, text: 'Use Redis' }]);
    await answers;
    s.adapter.complete();
    await done;
    const lines = s.events.filter((e) => e.type === 'output').map((e) => (e.payload as { text: string }).text);
    expect(lines).toEqual(['Question from the agent: Store sessions in ***?', 'Answer received: Use Redis']);
    expect(s.emitted).toEqual(expect.arrayContaining(['Answer received: Use Redis']));
  });

  it('AC-4: cancelling a run waiting for an answer cancels its open questions', async () => {
    const s = questionSetup();
    const done = s.service.launch(request);
    await tick();
    const answers = s.adapter.hooks.onQuestion!(ask);
    await tick();
    await s.service.cancel('run-1');
    await done;
    await expect(answers).rejects.toThrow(/cancelled/);
    expect(s.cancelled).toEqual(['run-1']);
    expect(s.statuses.at(-1)).toBe('cancelled');
  });

  it('without a question broker the hook refuses the question instead of hanging', async () => {
    const s = setup();
    const done = s.service.launch(request);
    await tick();
    await expect(s.adapter.hooks.onQuestion!(ask)).rejects.toThrow(/questions/i);
    s.adapter.complete();
    await done;
  });
});

describe('US-157: the specforge-question block and redacted answers', () => {
  const questionBlock = [
    'I need a decision.',
    '```specforge-question',
    '{"questions":[{"text":"Store sessions in sk-secret-value-123?","options":[{"id":"a","label":"SQLite"},{"id":"b","label":"Files"}]}]}',
    '```',
  ].join('\n');

  function blockSetup(answer: (ctx: unknown) => Promise<{ optionId: string | null; text: string }[]>) {
    const asked: Array<{ ctx: unknown; a: unknown; transport: unknown }> = [];
    const cancelled: string[] = [];
    let reject: (e: Error) => void = () => undefined;
    const s = setup({
      questions: {
        ask: (ctx, a, transport) => {
          asked.push({ ctx, a, transport });
          return new Promise((resolve, rej) => {
            reject = rej;
            answer(ctx).then(resolve, rej);
          });
        },
        cancelRun: (runId) => {
          cancelled.push(runId);
          reject(new Error('The run was cancelled.'));
        },
      },
    });
    return { ...s, asked, cancelled, reject: (e: Error) => reject(e) };
  }
  const lines = (s: ReturnType<typeof setup>) =>
    s.events.filter((e) => e.type === 'output').map((e) => (e.payload as { text: string }).text);

  it('AC-2: a turn ending with the block asks the user and resumes the session with the answers', async () => {
    const s = blockSetup(async () => [{ optionId: 'a', text: 'SQLite' }]);
    const done = s.service.launch(request);
    await tick();
    s.adapter.complete(questionBlock);
    await vi.waitFor(() => expect(s.adapter.requests).toHaveLength(2));
    expect(s.asked).toEqual([
      {
        ctx: expect.objectContaining({ runId: 'run-1', storyId: 'US-001' }),
        a: { questions: [expect.objectContaining({ text: 'Store sessions in ***?' })] },
        transport: 'block',
      },
    ]);
    expect(s.subStates).toEqual(['running', 'awaiting_answer', 'running']);
    expect(s.adapter.requests[1]).toMatchObject({ resumeSessionId: 'session-1', kind: 'implement' });
    expect(s.adapter.requests[1]!.prompt).toContain('Answer: SQLite');
    expect(s.completed).toEqual([]);

    s.adapter.complete();
    await done;
    expect(s.completed).toEqual(['US-001']);
    expect(s.statuses).toEqual(['running', 'completed']);
    expect(s.results).toHaveLength(1);
    expect(lines(s)).toEqual(['Question from the agent: Store sessions in ***?', 'Answer received: SQLite']);
  });

  it('AC-2: cancelling while the block waits for an answer cancels the run without resuming it', async () => {
    const s = blockSetup(() => new Promise(() => undefined));
    const done = s.service.launch(request);
    await tick();
    s.adapter.complete(questionBlock);
    await vi.waitFor(() => expect(s.asked).toHaveLength(1));
    await s.service.cancel('run-1');
    await done;
    expect(s.cancelled).toEqual(['run-1']);
    expect(s.adapter.requests).toHaveLength(1);
    expect(s.statuses.at(-1)).toBe('cancelled');
    expect(s.completed).toEqual([]);
  });

  it('AC-2: closing SpecForge while the block waits leaves the run interrupted (its questions stay open)', async () => {
    const s = blockSetup(() => new Promise(() => undefined));
    const done = s.service.launch(request);
    await tick();
    s.adapter.complete(questionBlock);
    await vi.waitFor(() => expect(s.asked).toHaveLength(1));
    s.reject(new Error('SpecForge was closed while the run waited for an answer.'));
    await done;
    expect(s.statuses.at(-1)).toBe('interrupted');
    expect(s.subStates.at(-1)).toBe('interrupted');
    expect(s.cancelled).toEqual([]);
  });

  it('AC-2: an invalid block is logged and the run completes as usual', async () => {
    const s = blockSetup(async () => []);
    const done = s.service.launch(request);
    await tick();
    s.adapter.complete(`${VALID_RESULT}\n\`\`\`specforge-question\n{"questions": 1}\n\`\`\`\n`);
    await done;
    expect(s.asked).toEqual([]);
    expect(s.statuses).toEqual(['running', 'completed']);
    expect(lines(s)[0]).toMatch(/question block is invalid/);
  });

  it('AC-3: the answer is redacted with the run secrets before it is stored and logged', async () => {
    let redact: ((t: string) => string) | undefined;
    const s = blockSetup(async (ctx) => {
      redact = (ctx as { redact: (t: string) => string }).redact;
      return [{ optionId: null, text: 'Use sk-secret-value-123' }];
    });
    const done = s.service.launch(request);
    await tick();
    s.adapter.complete(questionBlock);
    await vi.waitFor(() => expect(s.adapter.requests).toHaveLength(2));
    expect(redact?.('key sk-secret-value-123')).toBe('key ***');
    expect(s.emitted).toContain('Answer received: Use ***');
    // The agent itself gets the user's own words.
    expect(s.adapter.requests[1]!.prompt).toContain('Answer: Use sk-secret-value-123');
    s.adapter.complete();
    await done;
  });
});

describe('US-159 AC-2: Resume asks the stored questions again before the agent continues', () => {
  const stored = {
    questions: [
      {
        text: 'Store sessions in sk-secret-value-123?',
        why: 'No storage named.',
        ruleIds: ['IMP-3'],
        options: [
          { id: 'a', label: 'SQLite' },
          { id: 'b', label: 'Files' },
        ],
        recommendedOptionId: 'a',
        allowOwn: true,
      },
    ],
  };
  const resume = { ...request, runId: 'run-2', startKind: 'resume' as const, parentRunId: 'run-0' };

  function reaskSetup(withSession = true) {
    const reasked: Array<{ from: string; ctx: unknown }> = [];
    const cancelled: string[] = [];
    let reply: (a: { optionId: string | null; text: string }[]) => void = () => undefined;
    let reject: (e: Error) => void = () => undefined;
    const s = setup({
      resumeSession: () => (withSession ? 'session-0' : undefined),
      questions: {
        ask: async () => [],
        reask: (from, ctx) => {
          reasked.push({ from, ctx });
          return {
            ask: stored,
            answers: new Promise((resolve, rej) => {
              reply = resolve;
              reject = rej;
            }),
          };
        },
        cancelRun: (runId) => {
          cancelled.push(runId);
          reject(new Error('The run was cancelled.'));
        },
      },
    });
    return { ...s, reasked, cancelled, reply: (a: Parameters<typeof reply>[0]) => reply(a), reject: (e: Error) => reject(e) };
  }
  const lines = (s: ReturnType<typeof setup>) =>
    s.events.filter((e) => e.type === 'output').map((e) => (e.payload as { text: string }).text);

  it('waits for the answers (awaiting answer), then resumes the session with them as the prompt', async () => {
    const s = reaskSetup();
    const done = s.service.launch(resume);
    await vi.waitFor(() => expect(s.reasked).toHaveLength(1));
    expect(s.reasked[0]).toEqual({ from: 'run-0', ctx: expect.objectContaining({ runId: 'run-2', storyId: 'US-001' }) });
    expect(s.subStates).toEqual(['running', 'awaiting_answer']);
    expect(s.adapter.requests).toEqual([]);

    s.reply([{ optionId: 'b', text: 'Files' }]);
    await vi.waitFor(() => expect(s.adapter.requests).toHaveLength(1));
    expect(s.adapter.requests[0]).toMatchObject({ resumeSessionId: 'session-0' });
    expect(s.adapter.requests[0]!.prompt).toMatch(/^Answers to your questions/);
    expect(s.adapter.requests[0]!.prompt).toContain('Answer: Files');
    expect(s.subStates).toEqual(['running', 'awaiting_answer', 'running']);
    s.adapter.complete();
    await done;
    expect(s.statuses.at(-1)).toBe('completed');
    expect(lines(s)).toEqual(['Question from the agent: Store sessions in ***?', 'Answer received: Files']);
  });

  it('without a resumable session the answers follow the run prompt', async () => {
    const s = reaskSetup(false);
    const done = s.service.launch(resume);
    await vi.waitFor(() => expect(s.reasked).toHaveLength(1));
    s.reply([{ optionId: 'a', text: 'SQLite' }]);
    await vi.waitFor(() => expect(s.adapter.requests).toHaveLength(1));
    expect(s.adapter.requests[0]!.resumeSessionId).toBeUndefined();
    expect(s.adapter.requests[0]!.prompt).toMatch(/Answers to your questions[\s\S]*Answer: SQLite/);
    expect(s.adapter.requests[0]!.prompt.startsWith('Answers to your questions')).toBe(false);
    s.adapter.complete();
    await done;
  });

  it('cancelling while it waits cancels the run without starting the agent', async () => {
    const s = reaskSetup();
    const done = s.service.launch(resume);
    await vi.waitFor(() => expect(s.reasked).toHaveLength(1));
    await s.service.cancel('run-2');
    await done;
    expect(s.cancelled).toEqual(['run-2']);
    expect(s.adapter.requests).toEqual([]);
    expect(s.statuses.at(-1)).toBe('cancelled');
  });

  it('closing SpecForge while it waits interrupts the run again (questions stay open)', async () => {
    const s = reaskSetup();
    const done = s.service.launch(resume);
    await vi.waitFor(() => expect(s.reasked).toHaveLength(1));
    s.reject(new Error('SpecForge was closed while the run waited for an answer.'));
    await done;
    expect(s.adapter.requests).toEqual([]);
    expect(s.statuses.at(-1)).toBe('interrupted');
    expect(s.cancelled).toEqual([]);
  });

  it('retries and first runs do not re-ask stored questions', async () => {
    const s = reaskSetup();
    const done = s.service.launch({ ...resume, startKind: 'retry' });
    await tick();
    expect(s.reasked).toEqual([]);
    s.adapter.complete();
    await done;
  });
});

describe('US-161: non-blocking questions are recorded as assumptions', () => {
  function assumeSetup() {
    const recorded: Array<{ ctx: unknown; list: unknown }> = [];
    const s = setup({
      env: async () => ({ env: {}, secrets: ['sk-secret-value-123'] }),
      questions: {
        ask: async () => [],
        cancelRun: () => undefined,
        recordAssumptions: (ctx, list) => void recorded.push({ ctx, list }),
      },
    });
    return { ...s, recorded };
  }

  it('AC-1: an assumption line in the live output is recorded at once (redacted); the run keeps going', async () => {
    const s = assumeSetup();
    const done = s.service.launch(request);
    await tick();
    s.adapter.hooks.onEvent({
      type: 'output',
      text: 'Working.\nspecforge-assumption: {"question":"Key sk-secret-value-123?","chosen":"Env","rationale":"Safer."}',
    });
    expect(s.recorded).toEqual([
      {
        ctx: expect.objectContaining({ runId: 'run-1', storyId: 'US-001' }),
        list: [{ question: 'Key ***?', chosen: 'Env', rationale: 'Safer.', rules: [] }],
      },
    ]);
    expect(s.subStates).toEqual(['running']);
    s.adapter.complete();
    await done;
  });

  it('AC-2/AC-4: assumptions of the result are recorded; the story still moves to Review', async () => {
    const s = assumeSetup();
    const done = s.service.launch(request);
    await tick();
    const result = {
      outcome: 'success',
      summary: 'Done.',
      assumptions: [{ question: 'Date format?', chosen: 'ISO 8601', rationale: 'Matches the API.', rules: ['IMP-2'] }],
    };
    s.adapter.complete(['Done.', '```specforge-result', JSON.stringify(result), '```', ''].join('\n'));
    await done;
    expect(s.recorded.map((r) => r.list)).toEqual([
      [{ question: 'Date format?', chosen: 'ISO 8601', rationale: 'Matches the API.', rules: ['IMP-2'] }],
    ]);
    expect(s.completed).toEqual(['US-001']);
    expect(s.statuses.at(-1)).toBe('completed');
  });
});

describe('US-157 AC-2: agents without a question tool learn the block', () => {
  const questions = { ask: async () => [], cancelRun: () => undefined };

  it('appends the block instruction to the system prompt unless the adapter has a question tool', async () => {
    const s = setup({ questions });
    const done = s.service.launch(request);
    await tick();
    expect(s.adapter.requests[0]!.systemAppend).toBe(`Do not modify spec/.\n\n${QUESTION_BLOCK_INSTRUCTION}`);
    s.adapter.complete();
    await done;

    const withTool = setup({ questions });
    withTool.adapter.capabilities = () => ({ resume: true, permissionRelay: true, structuredResult: true, models: [], questionTool: true });
    const done2 = withTool.service.launch(request);
    await tick();
    expect(withTool.adapter.requests[0]!.systemAppend).toBe('Do not modify spec/.');
    withTool.adapter.complete();
    await done2;
  });
});

describe('US-166: stage runs', () => {
  const stageRequest: LaunchRequest = {
    ...request,
    runId: 'run-2',
    stage: { passId: 'pass-1', stageId: 'build', seq: 2, transition: 'advance' },
  };
  const checks = [{ id: 'unit', label: 'Unit tests', command: ['pnpm', 'test'], timeoutS: 60 }];

  function stageSetup(
    writeScope: 'none' | 'code',
    changes: { path: string; change: 'A' | 'M' | 'D'; additions: number; deletions: number }[],
  ) {
    const order: string[] = [];
    const contexts: unknown[] = [];
    const s = setup({
      prompts: {
        build: async () => ({ prompt: 'Stage 2 of 3 (Build).', checks, stage: { name: 'Build', writeScope, maxDurationS: 120 } }),
      },
      spaces: {
        prepare: async () => ({ kind: 'ready', cwd: '/wt/US-001', workspaceRoot: '/wt/US-001', nonGit: false }),
        changes: async () => changes,
        restore: async () => void order.push('restore'),
        commitStage: async (_r, info) => {
          order.push(`commit ${info.stageName}: ${info.summary}`);
          return 'abc123';
        },
      },
      checks: {
        run: async () => {
          order.push('checks');
          return [];
        },
      },
      permissions: {
        ask: async (ctx) => {
          contexts.push(ctx);
          return { behavior: 'deny', message: 'no' };
        },
      },
      resumeSession: () => {
        order.push('resume?');
        return 'old-session';
      },
      config: () => ({ maxRunDurationS: 3600, idleTimeoutS: 600, agent: { model: 'claude-opus-5-5', env: [] } }),
      transitions: {
        completed: async () => void order.push('completed'),
        stageCompleted: async (_p, storyId, stage) => void order.push(`stageCompleted ${storyId} ${stage.stageId}`),
      },
    });
    return { s, order, contexts };
  }

  it('AC-1/AC-4/AC-5: a fresh session; checks run before the stage commit; the stage completes instead of moving to Review', async () => {
    const { s, order, contexts } = stageSetup('code', [{ path: 'src/a.ts', change: 'A', additions: 3, deletions: 0 }]);
    const done = s.service.launch({ ...stageRequest, startKind: 'implement' });
    await tick();
    expect(s.adapter.requests[0]!.resumeSessionId).toBeUndefined();
    await s.adapter.hooks.onPermission({ toolUseId: 't1', toolName: 'Write', input: {}, cwd: '/wt/US-001' });
    expect(contexts[0]).toMatchObject({ runKind: 'implement', stageWriteScope: 'code' });
    s.adapter.complete();
    await done;
    expect(order).toEqual(['checks', 'commit Build: Done.', 'stageCompleted US-001 build']);
    expect(s.statuses.at(-1)).toBe('completed');
    expect(s.events.map((e) => (e.payload as { text?: string }).text)).toContain('Committed the Build stage on the story branch (abc123).');
  });

  it('US-171 AC-1: the stage commit is stored with the run (stage timeline)', async () => {
    const commits: unknown[] = [];
    const { s } = stageSetup('code', [{ path: 'src/a.ts', change: 'A', additions: 3, deletions: 0 }]);
    s.deps.store.setStageCommit = (runId, sha) => void commits.push({ runId, sha });
    const done = s.service.launch({ ...stageRequest, startKind: 'implement' });
    await tick();
    s.adapter.complete();
    await done;
    expect(commits).toEqual([{ runId: 'run-2', sha: 'abc123' }]);
  });

  it('AC-4: a read-only stage that changed files fails with a write scope violation and its changes are restored', async () => {
    const { s, order, contexts } = stageSetup('none', [{ path: 'src/a.ts', change: 'A', additions: 3, deletions: 0 }]);
    const done = s.service.launch(stageRequest);
    await tick();
    await s.adapter.hooks.onPermission({ toolUseId: 't1', toolName: 'Read', input: {}, cwd: '/wt/US-001' });
    expect(contexts[0]).toMatchObject({ stageWriteScope: 'none' });
    s.adapter.complete();
    await done;
    expect(order).toEqual(['restore']);
    expect(s.statuses.at(-1)).toBe('failed');
    expect(s.reasons.failed).toMatch(/^Write scope violation: the read-only stage Build changed src\/a\.ts; the changes were restored\./);
    expect(s.subStates.at(-1)).toBe('failed');
    expect(s.finished).toEqual(['US-001:failed']);
  });

  it('AC-5: a stage without changes makes no commit', async () => {
    const { s, order } = stageSetup('none', []);
    const done = s.service.launch(stageRequest);
    await tick();
    s.adapter.complete();
    await done;
    expect(order).toEqual(['checks', 'stageCompleted US-001 build']);
  });

  it('US-167 AC-1: the gate gets the stage report; the next stage is queued only after the run has completed', async () => {
    const reports: unknown[] = [];
    const order: string[] = [];
    const s = setup({
      prompts: {
        build: async () => ({
          prompt: 'Stage 2 of 3 (Build).',
          checks,
          dod: [{ id: 'tests', text: 'Tests pass' }],
          stage: { name: 'Build', writeScope: 'code' },
        }),
      },
      spaces: {
        prepare: async () => ({ kind: 'ready', cwd: '/wt/US-001', workspaceRoot: '/wt/US-001', nonGit: false }),
        changes: async () => [],
      },
      checks: {
        run: async (input) => [
          {
            runId: input.runId,
            attempt: 1,
            checkId: 'unit',
            argv: ['pnpm', 'test'],
            status: 'failed',
            exitCode: 1,
            measuredValue: null,
            durationMs: 5,
            outputRef: null,
            createdAt: 'now',
          },
        ],
      },
      transitions: {
        completed: async () => void order.push('completed'),
        stageCompleted: async (_p, _s, _stage, completion) => {
          reports.push(completion);
          order.push(`stageCompleted (run ${s.statuses.at(-1) ?? 'none'})`);
          return async () => void order.push(`after (run ${s.statuses.at(-1)})`);
        },
      },
    });
    const done = s.service.launch(stageRequest);
    await tick();
    s.adapter.complete();
    await done;
    expect(reports).toEqual([
      {
        runId: 'run-2',
        report: {
          resultValid: true,
          checks: [{ checkId: 'unit', status: 'failed' }],
          dod: [{ id: 'tests', status: 'not_reported' }],
        },
      },
    ]);
    expect(order).toEqual(['stageCompleted (run running)', 'after (run completed)']);
  });
});

describe('US-200 (FR-173, D47): a Classic run’s changes are committed on the story branch', () => {
  function classicSetup(changes: { path: string; change: 'A' | 'M' | 'D'; additions: number; deletions: number }[]) {
    const order: string[] = [];
    const commits: unknown[] = [];
    const s = setup({
      spaces: {
        prepare: async () => ({ kind: 'ready', cwd: '/wt/US-001', workspaceRoot: '/wt/US-001', nonGit: false }),
        changes: async () => changes,
        commitStage: async (_r, info) => {
          order.push(`commit ${info.stageName}: ${info.summary}`);
          return 'def456';
        },
      },
      transitions: { completed: async () => void order.push('completed') },
    });
    s.deps.store.setStageCommit = (runId, sha) => void commits.push({ runId, sha });
    return { s, order, commits };
  }

  it('AC-1: after a completed implementation run with changes, "Implementation" is committed before Review', async () => {
    const { s, order, commits } = classicSetup([{ path: 'src/a.ts', change: 'A', additions: 1, deletions: 0 }]);
    const done = s.service.launch({ ...request, startKind: 'implement' });
    await tick();
    s.adapter.complete();
    await done;
    expect(order).toEqual(['commit Implementation: Done.', 'completed']);
    expect(commits).toEqual([]);
    expect(s.events.map((e) => (e.payload as { text?: string }).text)).toContain(
      'Committed the run’s changes on the story branch (def456).',
    );
  });

  it('AC-2: a correction run commits "Corrections"; a run without changes commits nothing', async () => {
    const correction = classicSetup([{ path: 'src/a.ts', change: 'M', additions: 1, deletions: 1 }]);
    const done = correction.s.service.launch({ ...request, startKind: 'correct' });
    await tick();
    correction.s.adapter.complete();
    await done;
    expect(correction.order[0]).toBe('commit Corrections: Done.');
    const none = classicSetup([]);
    const done2 = none.s.service.launch({ ...request, startKind: 'implement' });
    await tick();
    none.s.adapter.complete();
    await done2;
    expect(none.order).toEqual(['completed']);
  });
});
