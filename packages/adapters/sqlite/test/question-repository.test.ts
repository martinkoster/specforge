// SPDX-License-Identifier: Apache-2.0
// US-156 AC-1: agent questions (`agent_question`, data_model.md §2.7).
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { QuestionRecord } from '@specforge/application';
import { afterEach, describe, expect, it } from 'vitest';
import { ExecutionStore, ProjectRepository, QuestionRepository, openDatabase, type OpenDatabase } from '../src/index.js';

const opened: OpenDatabase[] = [];
afterEach(() => {
  for (const db of opened.splice(0)) db.close();
});

async function setup() {
  const dir = mkdtempSync(join(tmpdir(), 'sf-questions-'));
  const db = openDatabase({ dir });
  opened.push(db);
  await new ProjectRepository(db.db).create({ id: 'p1', name: 'P', workspacePath: `${dir}/ws`, vcsMode: 'git', baseBranch: 'main' });
  const store = new ExecutionStore(db.sqlite);
  const runId = store.createRun('p1', { storyId: 'US-001', kind: 'implement', startKind: 'implement', trigger: 'test' });
  return { db, runId, questions: new QuestionRepository(db.sqlite) };
}

const question = (id: string, runId: string, seq: number): QuestionRecord => ({
  id,
  runId,
  batchId: 'b1',
  seq,
  text: 'Where to store sessions?',
  why: 'No storage named [IMP-3]',
  ruleIds: ['IMP-3'],
  options: [
    { id: 'a', label: 'SQLite', tradeoffs: 'fast' },
    { id: 'b', label: 'Files' },
  ],
  recommendedOptionId: 'a',
  allowOwn: true,
  blocking: true,
  status: 'open',
  answer: null,
  rationale: null,
  transport: 'tool',
  askedAt: '2026-12-09T12:00:00.000Z',
  answeredAt: null,
  answeredBy: null,
});

describe('US-156 AC-1: agent_question', () => {
  it('stores and reads every field in run order; the next seq follows the stored ones', async () => {
    const { runId, questions } = await setup();
    expect(questions.nextSeq(runId)).toBe(1);
    questions.insert(question('q2', runId, 2));
    questions.insert({ ...question('q1', runId, 1), why: null, recommendedOptionId: null, allowOwn: false });
    expect(questions.forRun(runId)).toEqual([
      { ...question('q1', runId, 1), why: null, recommendedOptionId: null, allowOwn: false },
      question('q2', runId, 2),
    ]);
    expect(questions.nextSeq(runId)).toBe(3);
  });

  it('records the answer once; cancelling affects only the open questions of the run', async () => {
    const { runId, questions } = await setup();
    questions.insert(question('q1', runId, 1));
    questions.insert(question('q2', runId, 2));
    questions.resolve('q1', { status: 'answered', answer: { text: 'Redis' }, answeredAt: '2026-12-09T12:01:00.000Z', answeredBy: 'user' });
    questions.cancelOpen(runId);
    expect(questions.forRun(runId).map((q) => [q.id, q.status, q.answer, q.answeredBy])).toEqual([
      ['q1', 'answered', { text: 'Redis' }, 'user'],
      ['q2', 'cancelled', null, null],
    ]);
    expect(() => questions.resolve('q1', { status: 'answered', answer: { optionId: 'b' }, answeredAt: 'x', answeredBy: 'user' })).toThrow(
      /not open/,
    );
    expect(questions.open()).toEqual([]);
  });

  it('lists the open questions of all runs (pending queue after a restart)', async () => {
    const { runId, questions } = await setup();
    questions.insert(question('q1', runId, 1));
    expect(questions.open().map((q) => q.id)).toEqual(['q1']);
  });

  it('rejects invalid statuses and transports', async () => {
    const { runId, questions } = await setup();
    expect(() => questions.insert({ ...question('q1', runId, 1), status: 'guessed' as never })).toThrow();
    expect(() => questions.insert({ ...question('q2', runId, 1), transport: 'mail' as never })).toThrow();
  });
});

describe('US-159 AC-2: open questions move to the resumed run', () => {
  it('moves only the open blocking questions, renumbered after the target run, and returns them', async () => {
    const { db, runId, questions } = await setup();
    const store = new ExecutionStore(db.sqlite);
    const resumed = store.createRun('p1', { storyId: 'US-001', kind: 'implement', startKind: 'resume', trigger: 'test' });
    questions.insert(question('q1', runId, 1));
    questions.insert(question('q2', runId, 2));
    questions.insert({ ...question('q3', runId, 3), blocking: false, status: 'assumed' });
    questions.resolve('q1', { status: 'answered', answer: { optionId: 'a' }, answeredAt: '2026-12-09T12:01:00.000Z', answeredBy: 'user' });
    questions.insert(question('r1', resumed, 1));

    const moved = questions.moveOpen(runId, resumed);

    expect(moved).toEqual([{ ...question('q2', resumed, 2), batchId: 'q2' }]);
    expect(questions.forRun(resumed)[1]!.batchId).toBe('q2');
    expect(questions.forRun(runId).map((q) => q.id)).toEqual(['q1', 'q3']);
    expect(questions.forRun(resumed).map((q) => [q.id, q.seq])).toEqual([
      ['r1', 1],
      ['q2', 2],
    ]);
    expect(questions.moveOpen(runId, resumed)).toEqual([]);
  });
});

describe('US-161 AC-3: unconfirmed assumptions per story', () => {
  it('counts the assumed questions of the runs of each story', async () => {
    const { db, runId, questions } = await setup();
    const store = new ExecutionStore(db.sqlite);
    const other = store.createRun('p1', { storyId: 'US-002', kind: 'implement', startKind: 'implement', trigger: 'test' });
    const spec = store.createRun('p1', { storyId: null, kind: 'generate', startKind: null, trigger: 'test' });
    const assumed = (id: string, run: string, seq: number): QuestionRecord => ({
      ...question(id, run, seq),
      blocking: false,
      status: 'assumed',
      answer: { text: 'ISO' },
      transport: 'result',
    });
    questions.insert(assumed('a1', runId, 1));
    questions.insert(assumed('a2', runId, 2));
    questions.insert({ ...assumed('a3', runId, 3), status: 'confirmed' });
    questions.insert(question('q4', runId, 4));
    questions.insert(assumed('a5', other, 1));
    questions.insert(assumed('a6', spec, 1));
    expect(questions.assumedByStory('p1')).toEqual(
      new Map([
        ['US-001', 2],
        ['US-002', 1],
      ]),
    );
    expect(questions.assumedByStory('p2')).toEqual(new Map());
  });
});

describe('US-162: confirming and overriding assumptions (migration 45)', () => {
  const assumed = (id: string, run: string, seq: number): QuestionRecord => ({
    ...question(id, run, seq),
    blocking: false,
    status: 'assumed',
    answer: { text: 'ISO' },
    transport: 'result',
    answeredAt: '2026-12-10T10:00:00.000Z',
  });

  it('confirms with who and when; overrides keep the agent’s choice next to the user’s answer', async () => {
    const { runId, questions } = await setup();
    questions.insert(assumed('a1', runId, 1));
    questions.insert(assumed('a2', runId, 2));
    expect(questions.assumptionsForRun(runId).map((a) => a.override)).toEqual([null, null]);

    questions.confirm(['a1'], '2026-12-10T11:00:00.000Z');
    questions.override('a2', { text: 'RFC 2822' }, '2026-12-10T11:01:00.000Z');

    expect(questions.assumption('a1')).toMatchObject({ status: 'confirmed', answeredBy: 'user', answeredAt: '2026-12-10T11:00:00.000Z' });
    expect(questions.assumption('a2')).toMatchObject({
      status: 'overridden',
      answer: { text: 'ISO' },
      override: { text: 'RFC 2822' },
      answeredBy: 'user',
      answeredAt: '2026-12-10T11:01:00.000Z',
    });
    expect(questions.assumption('nope')).toBeUndefined();
    expect(questions.assumedByStory('p1')).toEqual(new Map());
  });

  it('only assumptions change: blocking questions are never confirmed or overridden', async () => {
    const { runId, questions } = await setup();
    questions.insert(question('q1', runId, 1));
    questions.confirm(['q1'], 'x');
    questions.override('q1', { text: 'y' }, 'x');
    expect(questions.forRun(runId)[0]).toMatchObject({ status: 'open', answeredBy: null });
  });

  it('the run result can be marked as needing correction', async () => {
    const { db, runId } = await setup();
    const store = new ExecutionStore(db.sqlite);
    expect(store.needsCorrection(runId)).toBe(false);
    store.saveResult(runId, { result: null, unavailableReason: 'none', computedFiles: [], rawResult: null });
    store.setNeedsCorrection(runId);
    expect(store.needsCorrection(runId)).toBe(true);
    expect(store.needsCorrection('other')).toBe(false);
  });
});
