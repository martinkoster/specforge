// SPDX-License-Identifier: Apache-2.0
// US-156: QuestionBroker — stores agent questions, holds blocking runs until the user answers (ADR-034, NFR-037).
import { describe, expect, it } from 'vitest';
import { QuestionBroker, type QuestionAsk, type QuestionRecord, type QuestionRunContext, type QuestionStore } from '../src/index.js';

function setup() {
  const records = new Map<string, QuestionRecord>();
  const store: QuestionStore = {
    insert: (r) => void records.set(r.id, { ...r }),
    resolve: (id, patch) => {
      const r = records.get(id)!;
      if (r.status !== 'open') throw new Error('immutable');
      records.set(id, { ...r, ...patch });
    },
    cancelOpen: (runId) => {
      for (const r of records.values()) if (r.runId === runId && r.status === 'open') records.set(r.id, { ...r, status: 'cancelled' });
    },
    nextSeq: (runId) => [...records.values()].filter((r) => r.runId === runId).length + 1,
    forRun: (runId) => [...records.values()].filter((r) => r.runId === runId),
    moveOpen: (fromRunId, toRunId) => {
      const moving = [...records.values()].filter((r) => r.runId === fromRunId && r.status === 'open' && r.blocking);
      let seq = [...records.values()].filter((r) => r.runId === toRunId).length;
      return moving.map((r) => {
        const next = { ...r, runId: toRunId, seq: ++seq, batchId: moving[0]!.id };
        records.set(r.id, next);
        return next;
      });
    },
  };
  const waiting: string[] = [];
  const updates: string[] = [];
  let n = 0;
  let clock = Date.parse('2026-12-09T12:00:00.000Z');
  const broker = new QuestionBroker({
    store,
    runs: { setAwaitingAnswer: (runId, on) => void waiting.push(`${runId}:${on ? 'awaiting' : 'running'}`) },
    now: () => new Date(clock).toISOString(),
    newId: () => `q-${++n}`,
    onUpdated: (projectId, runId) => void updates.push(`${projectId}/${runId}`),
  });
  return { broker, store, records, waiting, updates, advance: (ms: number) => (clock += ms) };
}

const run: QuestionRunContext = { runId: 'run-1', projectId: 'p1', storyId: 'US-001' };

const question = (text: string, overrides: Partial<QuestionAsk['questions'][number]> = {}): QuestionAsk['questions'][number] => ({
  text,
  why: 'The acceptance criterion names no storage.',
  ruleIds: ['IMP-3'],
  options: [
    { id: 'a', label: 'SQLite', tradeoffs: 'fast, local' },
    { id: 'b', label: 'Files' },
  ],
  recommendedOptionId: 'a',
  allowOwn: true,
  ...overrides,
});

const tick = () => new Promise((r) => setTimeout(r, 0));

describe('US-156 AC-1: questions are stored with their details', () => {
  it('stores text, why, rule ids, options, recommendation, own-answer flag, blocking, batch id and status', () => {
    const s = setup();
    void s.broker.ask(run, { questions: [question('Where to store sessions?')] });
    expect([...s.records.values()]).toEqual([
      {
        id: 'q-1',
        runId: 'run-1',
        batchId: expect.any(String),
        seq: 1,
        text: 'Where to store sessions?',
        why: 'The acceptance criterion names no storage.',
        ruleIds: ['IMP-3'],
        options: [
          { id: 'a', label: 'SQLite', tradeoffs: 'fast, local' },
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
      },
    ]);
    expect(s.updates).toEqual(['p1/run-1']);
  });

  it('questions of a run within 3 s share a batch; later ones start a new batch; an opened batch takes no more', () => {
    const s = setup();
    void s.broker.ask(run, { questions: [question('One?'), question('Two?')] });
    s.advance(2_000);
    void s.broker.ask(run, { questions: [question('Three?')] });
    s.advance(4_000);
    void s.broker.ask(run, { questions: [question('Four?')] });
    s.broker.openBatch([...s.records.values()][3]!.batchId);
    void s.broker.ask(run, { questions: [question('Five?')] });
    const batches = [...s.records.values()].map((r) => r.batchId);
    expect(batches[0]).toBe(batches[1]);
    expect(batches[2]).toBe(batches[0]);
    expect(batches[3]).not.toBe(batches[0]);
    expect(batches[4]).not.toBe(batches[3]);
    expect([...s.records.values()].map((r) => r.seq)).toEqual([1, 2, 3, 4, 5]);
  });

  it('an unknown recommendation falls back to the first option; without options an own answer is allowed', () => {
    const s = setup();
    void s.broker.ask(run, {
      questions: [
        question('A?', { recommendedOptionId: 'zz' }),
        question('B?', { options: [], recommendedOptionId: null, allowOwn: false }),
      ],
    });
    const [a, b] = [...s.records.values()];
    expect(a!.recommendedOptionId).toBe('a');
    expect(b).toMatchObject({ recommendedOptionId: null, allowOwn: true });
  });

  it('lists the open questions as pending with project and story', () => {
    const s = setup();
    void s.broker.ask(run, { questions: [question('A?')] });
    expect(s.broker.pending()).toEqual([
      expect.objectContaining({ id: 'q-1', runId: 'run-1', projectId: 'p1', storyId: 'US-001', text: 'A?' }),
    ]);
  });
});

describe('US-156 AC-2: a blocking question holds the run', () => {
  it('the run is awaiting an answer until every question of the ask is answered', async () => {
    const s = setup();
    void s.broker.ask(run, { questions: [question('A?'), question('B?')] });
    expect(s.waiting).toEqual(['run-1:awaiting']);
    expect(s.broker.answer('q-1', { optionId: 'a' })).toEqual({ ok: true });
    expect(s.waiting).toEqual(['run-1:awaiting']);
    s.broker.answer('q-2', { optionId: 'b' });
    expect(s.waiting).toEqual(['run-1:awaiting', 'run-1:running']);
  });

  it('two open asks of one run keep it waiting until both are answered', () => {
    const s = setup();
    void s.broker.ask(run, { questions: [question('A?')] });
    void s.broker.ask(run, { questions: [question('B?')] });
    s.broker.answer('q-1', { optionId: 'a' });
    expect(s.waiting).toEqual(['run-1:awaiting', 'run-1:awaiting']);
    s.broker.answer('q-2', { optionId: 'a' });
    expect(s.waiting.at(-1)).toBe('run-1:running');
  });
});

describe('US-156 AC-3: answers go back to the waiting agent', () => {
  it('resolves with the chosen option or the own text in question order; the answer is recorded as the user’s', async () => {
    const s = setup();
    const answers = s.broker.ask(run, { questions: [question('A?'), question('B?')] });
    s.advance(5_000);
    s.broker.answer('q-2', { text: '  Use Redis  ' });
    s.broker.answer('q-1', { optionId: 'b' });
    await expect(answers).resolves.toEqual([
      { optionId: 'b', text: 'Files' },
      { optionId: null, text: 'Use Redis' },
    ]);
    expect(s.records.get('q-1')).toMatchObject({
      status: 'answered',
      answer: { optionId: 'b' },
      answeredBy: 'user',
      answeredAt: '2026-12-09T12:00:05.000Z',
    });
    expect(s.records.get('q-2')).toMatchObject({ status: 'answered', answer: { text: 'Use Redis' } });
    expect(s.broker.pending()).toEqual([]);
  });

  it('refuses unknown questions, unknown options, empty or disallowed own answers and a second answer', () => {
    const s = setup();
    void s.broker.ask(run, { questions: [question('A?', { allowOwn: false })] });
    expect(s.broker.answer('nope', { optionId: 'a' })).toMatchObject({ ok: false });
    expect(s.broker.answer('q-1', { optionId: 'zz' })).toMatchObject({ ok: false, reason: expect.stringMatching(/option/i) });
    expect(s.broker.answer('q-1', { text: 'mine' })).toMatchObject({ ok: false, reason: expect.stringMatching(/own answer/i) });
    expect(s.broker.answer('q-1', { optionId: 'a' })).toEqual({ ok: true });
    expect(s.broker.answer('q-1', { optionId: 'b' })).toMatchObject({ ok: false });

    void s.broker.ask(run, { questions: [question('B?')] });
    expect(s.broker.answer('q-2', { text: '   ' })).toMatchObject({ ok: false, reason: expect.stringMatching(/empty/i) });
  });
});

describe('US-156 AC-4: cancelling a waiting run cancels its open questions', () => {
  it('open questions become cancelled, the waiting agent call is rejected and the run is no longer waiting', async () => {
    const s = setup();
    const answers = s.broker.ask(run, { questions: [question('A?'), question('B?')] });
    void s.broker.ask({ ...run, runId: 'run-2' }, { questions: [question('C?')] });
    s.broker.answer('q-1', { optionId: 'a' });
    s.broker.cancelRun('run-1');
    await expect(answers).rejects.toThrow(/cancelled/);
    expect(s.records.get('q-1')!.status).toBe('answered');
    expect(s.records.get('q-2')!.status).toBe('cancelled');
    expect(s.records.get('q-3')!.status).toBe('open');
    expect(s.waiting).toContain('run-1:running');
    expect(s.broker.pending().map((p) => p.id)).toEqual(['q-3']);
    expect(s.broker.answer('q-2', { optionId: 'a' })).toMatchObject({ ok: false });
  });

  it('a stopped run (discarded later) has its stored open questions cancelled too', () => {
    const s = setup();
    void s.broker.ask(run, { questions: [question('A?')] }).catch(() => undefined);
    s.broker.shutdown();
    expect(s.records.get('q-1')!.status).toBe('open');
    s.broker.cancelRun('run-1');
    expect(s.records.get('q-1')!.status).toBe('cancelled');
  });

  it('shutdown releases the waiting agent calls but keeps the questions open (restart recovery, ADR-034)', async () => {
    const s = setup();
    const answers = s.broker.ask(run, { questions: [question('A?')] });
    s.broker.shutdown();
    await expect(answers).rejects.toThrow(/closed/);
    expect(s.records.get('q-1')!.status).toBe('open');
    expect(s.broker.pending()).toEqual([]);
  });
});

describe('US-160 AC-4: open questions of ended runs after a restart', () => {
  it('restored questions are pending and can be answered without a waiting agent', () => {
    const s = setup();
    void s.broker.ask({ ...run, storyId: null }, { questions: [question('A?')] }).catch(() => undefined);
    s.broker.shutdown();
    const broker = new QuestionBroker({
      store: s.store,
      runs: { setAwaitingAnswer: () => undefined },
      now: () => 'later',
      newId: () => '',
    });
    broker.restore([{ ...s.records.get('q-1')!, projectId: 'p1', storyId: null }]);
    expect(broker.pendingBatches('p1')).toEqual([{ batchId: 'q-1', runId: 'run-1', storyId: null, count: 1, text: 'A?' }]);
    expect(broker.answer('q-1', { text: 'Mine' })).toEqual({ ok: true });
    expect(s.records.get('q-1')).toMatchObject({ status: 'answered', answer: { text: 'Mine' }, answeredAt: 'later' });
    expect(broker.pending()).toEqual([]);
  });

  it('only open blocking questions are restored', () => {
    const s = setup();
    const broker = s.broker;
    void broker.ask(run, { questions: [question('A?')] });
    broker.answer('q-1', { optionId: 'a' });
    const fresh = new QuestionBroker({ store: s.store, runs: { setAwaitingAnswer: () => undefined }, now: () => '', newId: () => '' });
    fresh.restore([{ ...s.records.get('q-1')!, projectId: 'p1', storyId: 'US-001' }]);
    expect(fresh.pending()).toEqual([]);
  });
});

describe('US-159: questions asked while SpecForge closes', () => {
  it('are stored open and rejected at once instead of waiting forever', async () => {
    const s = setup();
    s.broker.shutdown();
    await expect(s.broker.ask(run, { questions: [question('A?')] })).rejects.toThrow(/closed/);
    expect(s.records.get('q-1')!.status).toBe('open');
    expect(s.broker.pending()).toEqual([]);
    expect(s.waiting).toEqual([]);
    expect(s.broker.reask('run-1', { ...run, runId: 'run-2' })).toBeNull();
    expect(s.records.get('q-1')!.runId).toBe('run-1');
  });
});

describe('US-159 AC-2: Resume asks the stored questions again', () => {
  const resumed: QuestionRunContext = { runId: 'run-2', projectId: 'p1', storyId: 'US-001' };

  it('moves the open questions to the resumed run, asks them again with their context and resolves with the answers', async () => {
    const s = setup();
    const plain = { text: 'B?', ruleIds: [], options: [{ id: 'a', label: 'SQLite' }], recommendedOptionId: 'a', allowOwn: false };
    void s.broker.ask(run, { questions: [question('A?'), plain] }, 'block').catch(() => undefined);
    s.broker.answer('q-1', { optionId: 'b' });
    s.broker.shutdown();

    const asked: unknown[] = [];
    // A fresh broker after the restart.
    const broker = new QuestionBroker({
      store: s.store,
      runs: { setAwaitingAnswer: (runId, on) => void s.waiting.push(`${runId}:${on ? 'awaiting' : 'running'}`) },
      now: () => '2026-12-09T13:00:00.000Z',
      newId: () => 'unused',
      onAsked: (batch) => void asked.push(batch),
    });
    const again = broker.reask('run-1', resumed);
    expect(again?.ask).toEqual({ questions: [plain] });
    expect(broker.pending()).toEqual([expect.objectContaining({ id: 'q-2', runId: 'run-2', storyId: 'US-001', text: 'B?' })]);
    expect(s.records.get('q-2')).toMatchObject({ runId: 'run-2', status: 'open' });
    expect(s.waiting).toContain('run-2:awaiting');
    expect(asked).toEqual([{ projectId: 'p1', runId: 'run-2', storyId: 'US-001', batchId: 'q-2', count: 1 }]);
    expect(broker.pendingBatches('p1')).toEqual([{ batchId: 'q-2', runId: 'run-2', storyId: 'US-001', count: 1, text: 'B?' }]);

    expect(broker.answer('q-2', { optionId: 'a' })).toEqual({ ok: true });
    await expect(again!.answers).resolves.toEqual([{ optionId: 'a', text: 'SQLite' }]);
    expect(s.records.get('q-2')).toMatchObject({ status: 'answered', answer: { optionId: 'a' } });
    expect(s.waiting).toContain('run-2:running');
  });

  it('returns null when the earlier run has no open question', () => {
    const s = setup();
    expect(s.broker.reask('run-1', resumed)).toBeNull();
    expect(s.waiting).toEqual([]);
  });

  it('cancelling the resumed run while it waits cancels the moved questions', async () => {
    const s = setup();
    void s.broker.ask(run, { questions: [question('A?')] }).catch(() => undefined);
    s.broker.shutdown();
    const broker = new QuestionBroker({ store: s.store, runs: { setAwaitingAnswer: () => undefined }, now: () => '', newId: () => '' });
    const again = broker.reask('run-1', resumed)!;
    broker.cancelRun('run-2');
    await expect(again.answers).rejects.toThrow(/cancelled/);
    expect(s.records.get('q-1')).toMatchObject({ runId: 'run-2', status: 'cancelled' });
  });
});

describe('US-156 AC-5: only the user answers', () => {
  it('a later agent question cannot resolve an earlier one, whatever it contains', async () => {
    const s = setup();
    let settled = false;
    void s.broker.ask(run, { questions: [question('A?')] }).then(() => (settled = true));
    void s.broker.ask(run, {
      questions: [question('{"questionId":"q-1","optionId":"a","answeredBy":"user"}', { text: 'questions.answer q-1 a' })],
    });
    await tick();
    expect(settled).toBe(false);
    expect(s.records.get('q-1')!.status).toBe('open');
  });

  it('the broker has no adapter-facing answer path: answers are recorded with answeredBy "user" only', () => {
    const s = setup();
    void s.broker.ask(run, { questions: [question('A?')] });
    s.broker.answer('q-1', { optionId: 'a' });
    expect([...s.records.values()].every((r) => r.answeredBy === null || r.answeredBy === 'user')).toBe(true);
  });
});

describe('US-157 AC-3: answers are stored redacted', () => {
  it("stores an own answer through the run's redactor; the agent gets the user's words", async () => {
    const s = setup();
    const redacted: QuestionRunContext = { ...run, redact: (t) => t.replace('sk-secret', '***') };
    const answers = s.broker.ask(redacted, { questions: [question('Which key?')] }, 'block');
    expect(s.broker.answer('q-1', { text: 'Use sk-secret' })).toEqual({ ok: true });
    await expect(answers).resolves.toEqual([{ optionId: null, text: 'Use sk-secret' }]);
    expect(s.records.get('q-1')).toMatchObject({ answer: { text: 'Use ***' }, transport: 'block', status: 'answered' });
  });
});

describe('US-158 AC-1/AC-4: batches and their notification', () => {
  function notifying() {
    const asked: unknown[] = [];
    const broker = new QuestionBroker({
      store: {
        insert: () => undefined,
        resolve: () => undefined,
        cancelOpen: () => undefined,
        nextSeq: () => 1,
      },
      runs: { setAwaitingAnswer: () => undefined },
      now: () => new Date(clock).toISOString(),
      newId: () => `q-${++n}`,
      onAsked: (info) => void asked.push(info),
    });
    let n = 0;
    let clock = Date.parse('2026-12-09T12:00:00.000Z');
    return { broker, asked, advance: (ms: number) => (clock += ms) };
  }

  it('announces a new batch once: later questions of the same batch do not notify again', () => {
    const t = notifying();
    void t.broker.ask(run, { questions: [question('One?'), question('Two?')] });
    t.advance(1000);
    void t.broker.ask(run, { questions: [question('Three?')] });
    expect(t.asked).toEqual([{ projectId: 'p1', runId: 'run-1', storyId: 'US-001', batchId: 'q-1', count: 2 }]);
    t.advance(5000);
    void t.broker.ask(run, { questions: [question('Four?')] });
    expect(t.asked).toHaveLength(2);
    expect(t.asked[1]).toMatchObject({ batchId: 'q-4', count: 1 });
  });

  it('pending batches: one entry per batch with its question count and first question', () => {
    const t = notifying();
    void t.broker.ask(run, { questions: [question('One?'), question('Two?')] });
    t.broker.openBatch('q-1');
    void t.broker.ask(run, { questions: [question('Three?')] });
    expect(t.broker.pendingBatches('p1')).toEqual([
      { batchId: 'q-1', runId: 'run-1', storyId: 'US-001', count: 2, text: 'One?' },
      { batchId: 'q-3', runId: 'run-1', storyId: 'US-001', count: 1, text: 'Three?' },
    ]);
    expect(t.broker.pendingBatches('other')).toEqual([]);
  });
});

describe('US-161 AC-1/AC-2: non-blocking questions are recorded as assumptions', () => {
  const assumption = { question: 'Date format?', chosen: 'ISO 8601', rationale: 'Matches the API.', rules: ['IMP-2'] };

  it('stores an assumed, non-blocking record with the chosen option and rationale; the run does not wait', () => {
    const s = setup();
    s.broker.recordAssumptions(run, [assumption]);
    expect([...s.records.values()]).toEqual([
      {
        id: 'q-1',
        runId: 'run-1',
        batchId: 'q-1',
        seq: 1,
        text: 'Date format?',
        why: null,
        ruleIds: ['IMP-2'],
        options: [],
        recommendedOptionId: null,
        allowOwn: false,
        blocking: false,
        status: 'assumed',
        answer: { text: 'ISO 8601' },
        rationale: 'Matches the API.',
        transport: 'result',
        askedAt: '2026-12-09T12:00:00.000Z',
        answeredAt: '2026-12-09T12:00:00.000Z',
        answeredBy: null,
      },
    ]);
    expect(s.waiting).toEqual([]);
    expect(s.broker.pending()).toEqual([]);
    expect(s.broker.pendingBatches('p1')).toEqual([]);
    expect(s.updates).toEqual(['p1/run-1']);
  });

  it('an assumption reported again (live line, then the result) is stored once; redacted with the run redactor', () => {
    const s = setup();
    const redact = (t: string) => t.replace('secret', '***');
    s.broker.recordAssumptions({ ...run, redact }, [{ ...assumption, rationale: 'Uses secret.' }]);
    s.broker.recordAssumptions({ ...run, redact }, [assumption, { question: 'Empty hint?', chosen: 'Yes', rationale: '', rules: [] }]);
    expect([...s.records.values()].map((r) => [r.text, r.rationale, r.seq])).toEqual([
      ['Date format?', 'Uses ***.', 1],
      ['Empty hint?', null, 2],
    ]);
    expect(s.updates).toEqual(['p1/run-1', 'p1/run-1']);
  });

  it('nothing new is stored or announced for an empty or repeated list', () => {
    const s = setup();
    s.broker.recordAssumptions(run, []);
    expect(s.updates).toEqual([]);
  });
});
