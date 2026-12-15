// SPDX-License-Identifier: Apache-2.0
// US-156 over IPC: a blocking agent question holds the run (awaiting answer) until `questions.answer` from the renderer.
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { MessageChannel, type MessagePort } from 'node:worker_threads';
import { MockAdapter, type MockStep } from '@specforge/agent-mock';
import type { AgentAdapter } from '@specforge/application';
import { connectClient, serveContract, type ContractClient, type PortLike } from '@specforge/ipc-contract';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createCore } from '../src/index.js';
import { createTestAgent } from '../src/test-agent.js';

vi.setConfig({ testTimeout: 120_000 });

const open: Array<{ close(): void | Promise<void> }> = [];
afterEach(async () => {
  for (const o of open.splice(0).reverse()) await o.close();
});

const wrap = (port: MessagePort): PortLike => {
  open.push(port);
  return { postMessage: (m) => port.postMessage(m), onMessage: (l) => port.on('message', l) };
};

const RESULT = '```specforge-result\n{"outcome":"success","summary":"Done.","answers":{"q":"SQLite"}}\n```\n';

const ASK: MockStep = {
  type: 'ask',
  questions: [
    {
      text: 'Where should sessions be stored?',
      why: 'The criterion names no storage.',
      ruleIds: ['IMP-3'],
      options: [
        { id: 'a', label: 'SQLite', tradeoffs: 'fast, local' },
        { id: 'b', label: 'Files' },
      ],
      recommendedOptionId: 'a',
      allowOwn: true,
    },
  ],
};

async function boot(script: MockStep[] | AgentAdapter, appDataDir = mkdtempSync(join(tmpdir(), 'sf-q-app-'))) {
  const core = await createCore({
    appDataDir,
    platform: process.platform,
    pid: process.pid,
    testMode: false,
    exit: () => undefined,
    watch: false,
    agentAdapter: Array.isArray(script) ? new MockAdapter({ script: () => script }) : script,
  });
  open.push(core);
  const { port1, port2 } = new MessageChannel();
  const server = serveContract(wrap(port2), core.handlers);
  core.setEmitter((name, payload) => server.emit(name, payload as never));
  const client = await connectClient(wrap(port1));
  const updates: string[] = [];
  client.subscribe('questions.updated', (e) => updates.push(e.runId));
  const asked: unknown[] = [];
  client.subscribe('questions.asked', (e) => asked.push(e));
  client.subscribe(
    'permission.requested',
    (e) => void client.command('permission.decide', { id: e.id, decision: 'allow' }).catch(() => undefined),
  );
  return { client, updates, asked, close: () => core.close() };
}

async function waitFor<T>(fn: () => Promise<T | undefined>, timeoutMs = 60_000): Promise<T> {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const value = await fn();
    if (value !== undefined) return value;
    if (Date.now() > deadline) throw new Error('timeout');
    await new Promise((r) => setTimeout(r, 50));
  }
}

async function start(client: ContractClient, title = 'Story US-001') {
  const project = await client.command('projects.create', {
    name: 'Questions',
    path: join(mkdtempSync(join(tmpdir(), 'sf-q-ws-')), 'questions'),
    initGit: false,
  });
  writeFileSync(
    join(project.path, 'spec', '04_user_stories', 'US-001.md'),
    `---\nkind: story\nid: US-001\ntitle: ${title}\napproval: approved\nstatus: ready\n---\n## Description\nBuild it.\n`,
  );
  await client.command('projects.openById', { projectId: project.id });
  await client.command('board.move', { projectId: project.id, storyId: 'US-001', to: 'in_progress', beforeStoryId: null });
  const question = await waitFor(async () => (await client.query('questions.pending', { projectId: project.id })).questions[0]);
  return { project, question };
}

const card = async (client: ContractClient, projectId: string) =>
  (await client.query('board.get', { projectId })).columns.flatMap((c) => c.cards).find((c) => c.storyId === 'US-001')!;

describe('US-156 over IPC', () => {
  it('AC-1–AC-3: the question is pending with its details, the story awaits an answer; the answer continues the run', async () => {
    const { client, updates } = await boot([ASK, { type: 'result', text: RESULT }]);
    const { project, question } = await start(client);

    expect(question).toMatchObject({
      storyId: 'US-001',
      text: 'Where should sessions be stored?',
      why: 'The criterion names no storage.',
      ruleIds: ['IMP-3'],
      options: [
        { id: 'a', label: 'SQLite', tradeoffs: 'fast, local' },
        { id: 'b', label: 'Files' },
      ],
      recommendedOptionId: 'a',
      allowOwn: true,
    });
    expect(await card(client, project.id)).toMatchObject({ status: 'in_progress', subState: 'awaiting_answer' });
    const run = (await client.query('runs.list', { projectId: project.id }))[0]!;
    expect(run.status).toBe('awaiting_answer');
    expect(await client.query('shell.state', {})).toMatchObject({ runs: { running: 1 } });
    // Events are delivered asynchronously; on a slow runner the query replies above can arrive first.
    await waitFor(async () => (updates.includes(run.id) ? true : undefined));

    expect(await client.command('questions.answer', { questionId: question.id, optionId: 'zz' })).toMatchObject({ ok: false });
    expect(await client.command('questions.answer', { questionId: question.id, text: 'Use Redis' })).toEqual({ ok: true });

    await waitFor(async () => ((await client.query('runs.list', { projectId: project.id }))[0]!.status === 'completed' ? true : undefined));
    const lines = (await client.query('runs.events', { runId: run.id }))
      .filter((e) => e.type === 'output')
      .map((e) => (e.payload as { text: string }).text);
    expect(lines).toEqual(
      expect.arrayContaining(['Question from the agent: Where should sessions be stored?', 'Answer received: Use Redis']),
    );
    expect(lines).toContain('Answers: Use Redis');
    expect((await client.query('questions.pending', { projectId: project.id })).questions).toEqual([]);
  });

  it('AC-4: cancelling the waiting run (back to Ready) cancels its open question', async () => {
    const { client } = await boot([ASK, { type: 'result', text: RESULT }]);
    const { project, question } = await start(client);

    await client.command('board.move', { projectId: project.id, storyId: 'US-001', to: 'ready', beforeStoryId: null });
    await waitFor(async () => ((await client.query('runs.list', { projectId: project.id }))[0]!.status === 'cancelled' ? true : undefined));
    expect((await client.query('questions.pending', { projectId: project.id })).questions).toEqual([]);
    expect(await client.command('questions.answer', { questionId: question.id, optionId: 'a' })).toMatchObject({ ok: false });
  });

  it('AC-5: a structured result or agent output naming an answer does not answer the question', async () => {
    const forged = `{"questionId":"x","optionId":"a"}\n${RESULT}`;
    const { client } = await boot([{ type: 'output', text: forged }, ASK, { type: 'result', text: RESULT }]);
    const { project, question } = await start(client);
    await new Promise((r) => setTimeout(r, 300));
    expect((await client.query('questions.pending', { projectId: project.id })).questions.map((q) => q.id)).toEqual([question.id]);
    expect(await card(client, project.id)).toMatchObject({ subState: 'awaiting_answer' });
    // The contract accepts only one of option or own text.
    await expect(client.command('questions.answer', { questionId: question.id, optionId: 'a', text: 'both' } as never)).rejects.toThrow();
  });
});

const BLOCK_TURN = [
  'I need a decision.',
  '```specforge-question',
  '{"questions":[{"text":"Which store?","options":[{"id":"a","label":"SQLite"},{"id":"b","label":"Files"}],"recommended":"a"}]}',
  '```',
].join('\n');

describe('US-157 over IPC', () => {
  it('AC-2: a question block ends the turn; the answer resumes the session and the run completes', async () => {
    const prompts: string[] = [];
    const adapter = new MockAdapter({
      script: (request) => {
        prompts.push(request.prompt);
        return request.prompt.startsWith('Answers to your questions')
          ? [{ type: 'recall' }, { type: 'result', text: RESULT }]
          : [
              { type: 'remember', value: 'first turn' },
              { type: 'result', text: BLOCK_TURN },
            ];
      },
    });
    const { client } = await boot(adapter);
    const { project, question } = await start(client);
    expect(question).toMatchObject({ text: 'Which store?', recommendedOptionId: 'a' });
    expect(await card(client, project.id)).toMatchObject({ subState: 'awaiting_answer' });
    expect((await client.query('runs.list', { projectId: project.id }))[0]!.status).toBe('awaiting_answer');

    expect(await client.command('questions.answer', { questionId: question.id, optionId: 'b' })).toEqual({ ok: true });
    await waitFor(async () => ((await client.query('runs.list', { projectId: project.id }))[0]!.status === 'completed' ? true : undefined));
    expect(prompts).toHaveLength(2);
    expect(prompts[1]).toContain('Answer: Files');
    expect(await card(client, project.id)).toMatchObject({ status: 'review' });
  });

  it('AC-4: an "ask3" story of the scripted test agent raises three questions in one batch', async () => {
    const { client } = await boot(createTestAgent());
    const { project } = await start(client, 'Ask3 storage details');
    const questions = await waitFor(async () => {
      const pending = (await client.query('questions.pending', { projectId: project.id })).questions;
      return pending.length === 3 ? pending : undefined;
    });
    expect(new Set(questions.map((q) => q.batchId)).size).toBe(1);
    for (const q of questions) expect(await client.command('questions.answer', { questionId: q.id, optionId: 'a' })).toEqual({ ok: true });
    await waitFor(async () => ((await client.query('runs.list', { projectId: project.id }))[0]!.status === 'completed' ? true : undefined));
  });
});

describe('US-158 over IPC', () => {
  it('AC-1/AC-4/AC-5: one pending item and one notification per batch; the answered batch is in the run history', async () => {
    const { client, asked } = await boot(createTestAgent());
    const { project } = await start(client, 'Ask3 storage details');
    const questions = await waitFor(async () => {
      const pending = (await client.query('questions.pending', { projectId: project.id })).questions;
      return pending.length === 3 ? pending : undefined;
    });
    const batchId = questions[0]!.batchId;

    const groups = await client.query('pending.list', { projectId: project.id });
    const items = groups.flatMap((g) => g.items).filter((i) => i.kind === 'questions');
    expect(items).toEqual([{ kind: 'questions', batchId, runId: questions[0]!.runId, count: 3, detail: questions[0]!.text }]);
    expect(groups.find((g) => g.items.some((i) => i.kind === 'questions'))).toMatchObject({ storyId: 'US-001' });
    await waitFor(async () => (asked.length > 0 ? true : undefined));
    expect(asked).toEqual([
      { projectId: project.id, runId: questions[0]!.runId, storyId: 'US-001', batchId, count: 3, notify: expect.any(Boolean) },
    ]);
    expect(await client.command('questions.openBatch', { batchId })).toEqual({ ok: true });

    await client.command('questions.answer', { questionId: questions[0]!.id, text: 'Use Redis' });
    for (const q of questions.slice(1)) await client.command('questions.answer', { questionId: q.id, optionId: 'a' });
    await waitFor(async () => ((await client.query('runs.list', { projectId: project.id }))[0]!.status === 'completed' ? true : undefined));

    const history = await client.query('questions.history', { runId: questions[0]!.runId });
    expect(history.questions).toEqual([
      expect.objectContaining({
        id: questions[0]!.id,
        batchId,
        status: 'answered',
        answer: 'Use Redis',
        ownAnswer: true,
        answeredAt: expect.any(String),
      }),
      expect.objectContaining({ status: 'answered', answer: 'SQLite', ownAnswer: false }),
      expect.objectContaining({ status: 'answered', answer: 'SQLite', ownAnswer: false }),
    ]);
    expect(
      (await client.query('pending.list', { projectId: project.id })).flatMap((g) => g.items).some((i) => i.kind === 'questions'),
    ).toBe(false);
  });
});

describe('US-159 over IPC: open questions survive a restart', () => {
  const resumable = (prompts: string[]) =>
    new MockAdapter({
      script: (request) => {
        prompts.push(request.prompt);
        return request.prompt.startsWith('Answers to your questions')
          ? [{ type: 'result', text: RESULT }]
          : [ASK, { type: 'result', text: RESULT }];
      },
    });
  const history = async (client: ContractClient, runId: string) => (await client.query('questions.history', { runId })).questions;

  async function restarted(prompts: string[]) {
    const appData = mkdtempSync(join(tmpdir(), 'sf-q-app-'));
    const first = await boot(resumable(prompts), appData);
    const { project, question } = await start(first.client);
    const run = (await first.client.query('runs.list', { projectId: project.id }))[0]!;
    // AC-4: the close dialog lists the run awaiting an answer.
    expect(await first.client.query('runs.active', {})).toEqual([
      { runId: run.id, projectId: project.id, storyId: 'US-001', title: 'Story US-001', awaitingAnswer: true },
    ]);
    await first.close();
    open.splice(0);
    const second = await boot(resumable(prompts), appData);
    await second.client.command('projects.openById', { projectId: project.id });
    return { client: second.client, project, question, run };
  }

  it('AC-1/AC-2: the run is interrupted with its question open; Resume asks it again, then continues the session', async () => {
    const prompts: string[] = [];
    const { client, project, question, run } = await restarted(prompts);

    expect((await client.query('runs.list', { projectId: project.id }))[0]).toMatchObject({ id: run.id, status: 'interrupted' });
    expect(await card(client, project.id)).toMatchObject({ subState: 'interrupted' });
    expect(await history(client, run.id)).toEqual([expect.objectContaining({ id: question.id, status: 'open' })]);

    expect(await client.command('board.runAction', { projectId: project.id, storyId: 'US-001', action: 'resume' })).toMatchObject({
      ok: true,
    });
    const again = await waitFor(async () => (await client.query('questions.pending', { projectId: project.id })).questions[0]);
    expect(again).toMatchObject({
      id: question.id,
      text: 'Where should sessions be stored?',
      why: 'The criterion names no storage.',
      ruleIds: ['IMP-3'],
      recommendedOptionId: 'a',
    });
    expect(again.runId).not.toBe(run.id);
    expect(await card(client, project.id)).toMatchObject({ subState: 'awaiting_answer' });

    expect(await client.command('questions.answer', { questionId: question.id, optionId: 'b' })).toEqual({ ok: true });
    await waitFor(async () => ((await client.query('runs.list', { projectId: project.id }))[0]!.status === 'completed' ? true : undefined));
    expect(prompts.at(-1)).toMatch(/^Answers to your questions[\s\S]*Answer: Files/);
    expect(await history(client, again.runId)).toEqual([expect.objectContaining({ id: question.id, status: 'answered' })]);
  });

  it('AC-3: Retry cancels the stored questions', async () => {
    const { client, project, run } = await restarted([]);
    expect(await client.command('board.runAction', { projectId: project.id, storyId: 'US-001', action: 'retry' })).toMatchObject({
      ok: true,
    });
    expect(await history(client, run.id)).toEqual([expect.objectContaining({ status: 'cancelled' })]);
    // The fresh run starts; closing right away must not hang on it (it is still preparing).
  });

  it('AC-3: Discard cancels the stored questions', async () => {
    const { client, project, run } = await restarted([]);
    expect(await client.command('board.runAction', { projectId: project.id, storyId: 'US-001', action: 'discard' })).toMatchObject({
      ok: true,
    });
    expect(await history(client, run.id)).toEqual([expect.objectContaining({ status: 'cancelled' })]);
    expect(await card(client, project.id)).toMatchObject({ status: 'ready' });
  });
});

describe('US-160 over IPC: questions of specification runs', () => {
  async function generate(client: ContractClient) {
    const project = await client.command('projects.create', {
      name: 'Spec questions',
      path: join(mkdtempSync(join(tmpdir(), 'sf-q-ws-')), 'spec-questions'),
      initGit: false,
    });
    await client.command('projects.openById', { projectId: project.id });
    const started = await client.command('specs.generate', { projectId: project.id, target: 'requirements', instruction: 'Generate.' });
    if (!started.ok) throw new Error(started.reason);
    const question = await waitFor(async () => (await client.query('questions.pending', { projectId: project.id })).questions[0]);
    return { project, runId: started.runId, question };
  }
  const runStatus = async (client: ContractClient, projectId: string, runId: string) =>
    (await client.query('runs.list', { projectId })).find((r) => r.id === runId)?.status;

  it('AC-1/AC-2: a generate run asks; the run awaits an answer, the batch is a pending item; the answer continues it', async () => {
    const { client } = await boot([ASK, { type: 'result', text: 'Generated.' }]);
    const { project, runId, question } = await generate(client);

    expect(question).toMatchObject({ runId, storyId: null, text: 'Where should sessions be stored?' });
    expect(await runStatus(client, project.id, runId)).toBe('awaiting_answer');
    const pending = (await client.query('pending.list', { projectId: project.id })).flatMap((g) => g.items);
    expect(pending).toEqual(expect.arrayContaining([expect.objectContaining({ kind: 'questions', runId, count: 1 })]));

    expect(await client.command('questions.answer', { questionId: question.id, optionId: 'a' })).toEqual({ ok: true });
    await waitFor(async () => ((await client.query('specs.review', { runId }))?.state === 'open' ? true : undefined));
    expect(await client.query('specs.review', { runId })).toMatchObject({ openQuestions: 0 });
    expect(await client.command('specs.keep', { runId })).toEqual({ ok: true });
  });

  it('AC-4: after a restart the ended run keeps its open question; Keep waits for an answer or Keep without answers', async () => {
    const appData = mkdtempSync(join(tmpdir(), 'sf-q-app-'));
    const first = await boot([ASK, { type: 'result', text: 'Generated.' }], appData);
    const { project, runId, question } = await generate(first.client);
    await first.close();
    open.splice(0);
    const { client } = await boot([], appData);
    await client.command('projects.openById', { projectId: project.id });

    // The run ended when SpecForge closed (the agent's question was refused).
    expect(await client.query('specs.review', { runId })).toMatchObject({ state: 'failed', openQuestions: 1 });
    // The question can still be answered from the pending queue.
    expect((await client.query('questions.pending', { projectId: project.id })).questions.map((q) => q.id)).toEqual([question.id]);
    expect(await client.command('specs.keep', { runId })).toEqual({
      ok: false,
      reason: '1 question of this run is still open. Answer them or keep without answers.',
    });
    expect(await client.command('specs.keep', { runId, withoutAnswers: true })).toEqual({ ok: true });
    expect((await client.query('questions.history', { runId })).questions).toEqual([expect.objectContaining({ status: 'cancelled' })]);
    expect((await client.query('questions.pending', { projectId: project.id })).questions).toEqual([]);
  });

  it('AC-4: answering the restored question unblocks Keep', async () => {
    const appData = mkdtempSync(join(tmpdir(), 'sf-q-app-'));
    const first = await boot([ASK, { type: 'result', text: 'Generated.' }], appData);
    const { project, runId, question } = await generate(first.client);
    await first.close();
    open.splice(0);
    const { client } = await boot([], appData);
    await client.command('projects.openById', { projectId: project.id });

    expect(await client.command('questions.answer', { questionId: question.id, optionId: 'b' })).toEqual({ ok: true });
    expect(await client.query('specs.review', { runId })).toMatchObject({ openQuestions: 0 });
    expect(await client.command('specs.keep', { runId })).toEqual({ ok: true });
  });
});

describe('US-161 over IPC: assumptions', () => {
  it('AC-1–AC-4: an "assume" story records its assumptions (live and from the result), counts them on the card and still moves to Review', async () => {
    const { client } = await boot(createTestAgent());
    const project = await client.command('projects.create', {
      name: 'Assumptions',
      path: join(mkdtempSync(join(tmpdir(), 'sf-q-ws-')), 'assumptions'),
      initGit: false,
    });
    writeFileSync(
      join(project.path, 'spec', '04_user_stories', 'US-001.md'),
      `---\nkind: story\nid: US-001\ntitle: Assume list details\napproval: approved\nstatus: ready\n---\n## Description\nBuild it.\n`,
    );
    await client.command('projects.openById', { projectId: project.id });
    await client.command('board.move', { projectId: project.id, storyId: 'US-001', to: 'in_progress', beforeStoryId: null });
    const reviewCard = await waitFor(async () => {
      const c = await card(client, project.id);
      return c.status === 'review' ? c : undefined;
    });
    expect(reviewCard.assumptions).toBe(2);
    const runId = (await client.query('runs.list', { projectId: project.id }))[0]!.id;
    expect((await client.query('questions.history', { runId })).questions).toEqual([
      expect.objectContaining({
        text: 'Which date format should the list use?',
        status: 'assumed',
        answer: 'ISO 8601',
        rationale: 'Matches the existing API.',
        assumption: true,
      }),
      expect.objectContaining({ text: 'Should empty lists show a hint?', status: 'assumed', answer: 'Yes', assumption: true }),
    ]);
    // The first one was printed as a live line before the result.
    const lines = (await client.query('runs.events', { runId }))
      .filter((e) => e.type === 'output')
      .map((e) => (e.payload as { text: string }).text);
    expect(lines.some((l) => l.startsWith('specforge-assumption:'))).toBe(true);
    expect((await client.query('questions.pending', { projectId: project.id })).questions).toEqual([]);
  });
});

describe('US-162 over IPC: confirm or override assumptions', () => {
  async function inReview() {
    const { client } = await boot(createTestAgent());
    const project = await client.command('projects.create', {
      name: 'Assumption review',
      path: join(mkdtempSync(join(tmpdir(), 'sf-q-ws-')), 'assumption-review'),
      initGit: false,
    });
    writeFileSync(
      join(project.path, 'spec', '04_user_stories', 'US-001.md'),
      `---\nkind: story\nid: US-001\ntitle: Assume list details\napproval: approved\nstatus: ready\n---\n## Description\nBuild it.\n`,
    );
    await client.command('projects.openById', { projectId: project.id });
    await client.command('board.move', { projectId: project.id, storyId: 'US-001', to: 'in_progress', beforeStoryId: null });
    await waitFor(async () => ((await card(client, project.id)).status === 'review' ? true : undefined));
    const runId = (await client.query('runs.list', { projectId: project.id }))[0]!.id;
    return { client, project, runId };
  }

  it('AC-1/AC-2/AC-4: lists them; an override marks the result needs correction and pre-fills the feedback', async () => {
    const { client, project, runId } = await inReview();
    const listed = await client.query('assumptions.list', { runId });
    expect(listed).toMatchObject({ needsCorrection: false, feedback: '' });
    expect(listed.assumptions.map((a) => [a.text, a.chosen, a.status])).toEqual([
      ['Which date format should the list use?', 'ISO 8601', 'assumed'],
      ['Should empty lists show a hint?', 'Yes', 'assumed'],
    ]);
    const [first, second] = listed.assumptions;

    expect(await client.command('assumptions.override', { questionId: first!.id, text: 'RFC 2822' })).toEqual({ ok: true });
    expect(await client.command('assumptions.override', { questionId: first!.id, text: '' })).toMatchObject({ ok: false });
    const after = await client.query('assumptions.list', { runId });
    expect(after.needsCorrection).toBe(true);
    expect(after.feedback).toContain('Which date format should the list use?: assumed "ISO 8601"; use "RFC 2822" instead.');
    expect(await card(client, project.id)).toMatchObject({ assumptions: 1 });

    expect(await client.command('assumptions.confirm', { runId, questionIds: [second!.id] })).toEqual({ ok: true, confirmed: 1 });
    expect((await client.query('assumptions.list', { runId })).assumptions[1]).toMatchObject({
      status: 'confirmed',
      decidedAt: expect.any(String),
    });
    expect(await card(client, project.id)).toMatchObject({ assumptions: 0 });
  });

  it('AC-3: approving the story confirms the remaining assumptions', async () => {
    const { client, project, runId } = await inReview();
    expect(await client.command('review.approve', { projectId: project.id, storyId: 'US-001' })).toMatchObject({ ok: true });
    expect((await client.query('assumptions.list', { runId })).assumptions.map((a) => a.status)).toEqual(['confirmed', 'confirmed']);
  });
});
