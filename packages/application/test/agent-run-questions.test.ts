// SPDX-License-Identifier: Apache-2.0
// US-160 AC-1: runs outside the Scheduler (spec, analysis, quality, impact, feature review) can ask blocking questions.
import { describe, expect, it, vi } from 'vitest';
import {
  QUESTION_BLOCK_INSTRUCTION,
  runAgent,
  type AgentAdapter,
  type AgentOutcome,
  type AgentRunDeps,
  type QuestionAnswer,
  type QuestionAsk,
  type RunHooks,
  type RunRequest,
} from '../src/index.js';

class ScriptedAdapter implements AgentAdapter {
  readonly type = 'scripted';
  requests: RunRequest[] = [];
  hooks!: RunHooks;
  private finish!: (outcome: AgentOutcome) => void;
  constructor(private readonly questionTool = true) {}
  capabilities() {
    return { resume: true, permissionRelay: true, structuredResult: true, models: [], questionTool: this.questionTool };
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
  complete(text = 'Done.') {
    this.finish({ status: 'completed', sessionId: 's1', resultText: text });
  }
}

const ASK: QuestionAsk = {
  questions: [
    {
      text: 'Which login, secret-value?',
      ruleIds: ['REQ-2'],
      options: [
        { id: 'a', label: 'SSO' },
        { id: 'b', label: 'Password' },
      ],
      recommendedOptionId: 'a',
      allowOwn: true,
    },
  ],
};

const BLOCK = [
  'I need a decision.',
  '```specforge-question',
  '{"questions":[{"text":"Which login?","options":[{"id":"a","label":"SSO"},{"id":"b","label":"Password"}],"recommended":"a"}]}',
  '```',
].join('\n');

function setup(adapter = new ScriptedAdapter()) {
  const events: Array<{ type: string; payload: unknown }> = [];
  const asked: Array<{ ctx: unknown; ask: QuestionAsk; transport: unknown }> = [];
  const cancelled: string[] = [];
  let reply: (a: QuestionAnswer[]) => void = () => undefined;
  let reject: (e: Error) => void = () => undefined;
  const deps: AgentRunDeps = {
    store: {
      markStarted: () => undefined,
      setSessionId: () => undefined,
      appendEvents: (_id, records) => void events.push(...records),
    },
    env: async () => ({ env: {}, secrets: ['secret-value'] }),
    config: () => ({ maxRunDurationS: 60, idleTimeoutS: 30, agent: {} }),
    permissions: { ask: async () => ({ behavior: 'allow' }) },
    implementationActive: () => false,
    now: () => '2026-12-10T10:00:00.000Z',
    questions: {
      ask: (ctx, ask, transport) => {
        asked.push({ ctx, ask, transport });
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
  };
  const spec = {
    runId: 'run-1',
    projectId: 'p1',
    kind: 'generate' as const,
    cwd: '/ws',
    nonGit: false,
    prompt: 'Generate.',
    questions: true,
  };
  const lines = () => events.filter((e) => e.type === 'output').map((e) => (e.payload as { text: string }).text);
  return {
    adapter,
    deps,
    spec,
    asked,
    cancelled,
    lines,
    reply: (a: QuestionAnswer[]) => reply(a),
    reject: (e: Error) => reject(e),
  };
}

describe('US-160 AC-1: questions of runs outside the Scheduler', () => {
  it('relays a question of the question tool redacted, without a story, and returns the answer to the agent', async () => {
    const s = setup();
    const run = runAgent(s.adapter, s.deps, s.spec);
    await vi.waitFor(() => expect(s.adapter.requests).toHaveLength(1));
    const answers = s.adapter.hooks.onQuestion!(ASK);
    await vi.waitFor(() => expect(s.asked).toHaveLength(1));
    expect(s.asked[0]).toEqual({
      ctx: { runId: 'run-1', projectId: 'p1', storyId: null, redact: expect.any(Function) },
      ask: { questions: [expect.objectContaining({ text: 'Which login, ***?' })] },
      transport: 'tool',
    });
    s.reply([{ optionId: 'a', text: 'SSO' }]);
    await expect(answers).resolves.toEqual([{ optionId: 'a', text: 'SSO' }]);
    s.adapter.complete();
    await expect(run.done).resolves.toMatchObject({ status: 'completed' });
    expect(s.lines()).toEqual(['Question from the agent: Which login, ***?', 'Answer received: SSO']);
  });

  it('an agent without a question tool learns the block; a block resumes the session with the answers', async () => {
    const s = setup(new ScriptedAdapter(false));
    const run = runAgent(s.adapter, s.deps, s.spec);
    await vi.waitFor(() => expect(s.adapter.requests).toHaveLength(1));
    expect(s.adapter.requests[0]!.systemAppend).toBe(QUESTION_BLOCK_INSTRUCTION);
    s.adapter.complete(BLOCK);
    await vi.waitFor(() => expect(s.asked).toHaveLength(1));
    expect(s.asked[0]!.transport).toBe('block');
    s.reply([{ optionId: 'b', text: 'Password' }]);
    await vi.waitFor(() => expect(s.adapter.requests).toHaveLength(2));
    expect(s.adapter.requests[1]).toMatchObject({ resumeSessionId: 's1' });
    expect(s.adapter.requests[1]!.prompt).toContain('Answer: Password');
    s.adapter.complete('Generated.');
    await expect(run.done).resolves.toEqual({ status: 'completed', resultText: 'Generated.', sessionId: 's1' });
  });

  it('cancelling a waiting run cancels its open questions', async () => {
    const s = setup(new ScriptedAdapter(false));
    const run = runAgent(s.adapter, s.deps, s.spec);
    await vi.waitFor(() => expect(s.adapter.requests).toHaveLength(1));
    s.adapter.complete(BLOCK);
    await vi.waitFor(() => expect(s.asked).toHaveLength(1));
    await run.cancel();
    await expect(run.done).resolves.toEqual({ status: 'cancelled' });
    expect(s.cancelled).toEqual(['run-1']);
    expect(s.adapter.requests).toHaveLength(1);
  });

  it('closing SpecForge while the block waits ends the run cancelled; the questions stay open', async () => {
    const s = setup(new ScriptedAdapter(false));
    const run = runAgent(s.adapter, s.deps, s.spec);
    await vi.waitFor(() => expect(s.adapter.requests).toHaveLength(1));
    s.adapter.complete(BLOCK);
    await vi.waitFor(() => expect(s.asked).toHaveLength(1));
    s.reject(new Error('SpecForge was closed while the run waited for an answer.'));
    await expect(run.done).resolves.toEqual({ status: 'cancelled' });
    expect(s.cancelled).toEqual([]);
  });

  it('pauses the timeouts while waiting for an answer', async () => {
    vi.useFakeTimers();
    try {
      const s = setup();
      const run = runAgent(s.adapter, s.deps, s.spec);
      await vi.advanceTimersByTimeAsync(0);
      const answers = s.adapter.hooks.onQuestion!(ASK);
      await vi.advanceTimersByTimeAsync(10 * 60_000);
      s.reply([{ optionId: 'a', text: 'SSO' }]);
      await answers;
      s.adapter.complete();
      await expect(run.done).resolves.toMatchObject({ status: 'completed' });
    } finally {
      vi.useRealTimers();
    }
  });

  it('runs that do not opt in (chat, workshop, clarification) get no question hook and no block instruction', async () => {
    const s = setup(new ScriptedAdapter(false));
    const { questions: _q, ...spec } = s.spec;
    const run = runAgent(s.adapter, s.deps, spec);
    await vi.waitFor(() => expect(s.adapter.requests).toHaveLength(1));
    expect(s.adapter.hooks.onQuestion).toBeUndefined();
    expect(s.adapter.requests[0]!.systemAppend).toBeUndefined();
    s.adapter.complete(BLOCK);
    await expect(run.done).resolves.toMatchObject({ status: 'completed', resultText: BLOCK });
    expect(s.asked).toEqual([]);
  });
});
