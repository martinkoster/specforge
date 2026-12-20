// SPDX-License-Identifier: Apache-2.0
// US-162: confirm or override the assumptions of a run (FR-148, UC-058).
import { describe, expect, it } from 'vitest';
import { AssumptionService, type AssumptionStore, type QuestionRecord } from '../src/index.js';

const record = (id: string, over: Partial<QuestionRecord> = {}): QuestionRecord => ({
  id,
  runId: 'run-1',
  batchId: id,
  seq: Number(id.slice(1)),
  text: `Question ${id}?`,
  why: null,
  ruleIds: ['IMP-2'],
  options: [],
  recommendedOptionId: null,
  allowOwn: false,
  blocking: false,
  status: 'assumed',
  answer: { text: `Choice ${id}` },
  rationale: `Because ${id}.`,
  transport: 'result',
  askedAt: '2026-12-10T10:00:00.000Z',
  answeredAt: '2026-12-10T10:00:00.000Z',
  answeredBy: null,
  ...over,
});

function setup(records: QuestionRecord[], passRuns?: (runId: string) => string[]) {
  const rows = new Map(records.map((r) => [r.id, { ...r, override: null as null | { optionId: string } | { text: string } }]));
  const flagged: string[] = [];
  const updated: string[] = [];
  const store: AssumptionStore = {
    assumptionsForRun: (runId) => [...rows.values()].filter((r) => r.runId === runId),
    assumption: (id) => rows.get(id),
    confirm: (ids, at) => {
      for (const id of ids) rows.set(id, { ...rows.get(id)!, status: 'confirmed', answeredAt: at, answeredBy: 'user' });
    },
    override: (id, answer, at) =>
      void rows.set(id, { ...rows.get(id)!, status: 'overridden', override: answer, answeredAt: at, answeredBy: 'user' }),
  };
  const service = new AssumptionService({
    store,
    runs: {
      setNeedsCorrection: (runId) => void flagged.push(runId),
      projectOf: () => 'p1',
      ...(passRuns ? { passRunsUpTo: passRuns } : {}),
    },
    now: () => '2026-12-10T11:00:00.000Z',
    onChanged: (projectId, runId) => void updated.push(`${projectId}/${runId}`),
  });
  return { service, rows, flagged, updated };
}

describe('US-162 AC-1: the assumptions of a run', () => {
  it('lists only assumptions (not blocking questions) with choice, rationale, rules, options and status', () => {
    const s = setup([record('a1'), record('q2', { blocking: true, status: 'answered', answer: { optionId: 'a' } })]);
    expect(s.service.list('run-1')).toEqual([
      {
        id: 'a1',
        text: 'Question a1?',
        chosen: 'Choice a1',
        rationale: 'Because a1.',
        ruleIds: ['IMP-2'],
        options: [],
        status: 'assumed',
        override: null,
        decidedAt: null,
      },
    ]);
  });
});

describe('US-162 AC-1/AC-3: confirming', () => {
  it('Confirm all confirms every assumed one with who and when; confirmed and overridden ones stay', () => {
    const s = setup([record('a1'), record('a2'), record('a3', { status: 'overridden' })]);
    expect(s.service.confirm({ runId: 'run-1' })).toEqual({ ok: true, confirmed: 2 });
    expect([...s.rows.values()].map((r) => [r.id, r.status, r.answeredBy, r.answeredAt])).toEqual([
      ['a1', 'confirmed', 'user', '2026-12-10T11:00:00.000Z'],
      ['a2', 'confirmed', 'user', '2026-12-10T11:00:00.000Z'],
      ['a3', 'overridden', null, '2026-12-10T10:00:00.000Z'],
    ]);
    expect(s.updated).toEqual(['p1/run-1']);
    expect(s.service.list('run-1')[0]).toMatchObject({ status: 'confirmed', decidedAt: '2026-12-10T11:00:00.000Z' });
  });

  it('a single assumption can be confirmed; nothing to confirm changes nothing', () => {
    const s = setup([record('a1'), record('a2')]);
    expect(s.service.confirm({ runId: 'run-1', questionIds: ['a2'] })).toEqual({ ok: true, confirmed: 1 });
    expect(s.rows.get('a1')!.status).toBe('assumed');
    expect(s.service.confirm({ runId: 'run-1', questionIds: ['a2'] })).toEqual({ ok: true, confirmed: 0 });
    expect(s.updated).toEqual(['p1/run-1']);
  });
});

describe('US-162 AC-2: overriding', () => {
  it('an own text overrides the assumption and marks the result as needing correction', () => {
    const s = setup([record('a1')]);
    expect(s.service.override('a1', { text: '  Use RFC 2822  ' })).toEqual({ ok: true });
    expect(s.rows.get('a1')).toMatchObject({ status: 'overridden', override: { text: 'Use RFC 2822' }, answeredBy: 'user' });
    expect(s.flagged).toEqual(['run-1']);
    expect(s.updated).toEqual(['p1/run-1']);
    expect(s.service.list('run-1')[0]).toMatchObject({ status: 'overridden', override: 'Use RFC 2822', chosen: 'Choice a1' });
  });

  it('another option of the original question can be chosen; a confirmed assumption can still be overridden', () => {
    const options = [
      { id: 'a', label: 'SQLite' },
      { id: 'b', label: 'Files' },
    ];
    const s = setup([record('a1', { options, answer: { optionId: 'a' }, status: 'confirmed' })]);
    expect(s.service.list('run-1')[0]!.chosen).toBe('SQLite');
    expect(s.service.override('a1', { optionId: 'b' })).toEqual({ ok: true });
    expect(s.service.list('run-1')[0]).toMatchObject({ override: 'Files' });
  });

  it('refuses unknown ids, blocking questions, unknown options, empty texts and the agent’s own choice', () => {
    const s = setup([
      record('a1', { options: [{ id: 'a', label: 'SQLite' }], answer: { optionId: 'a' } }),
      record('q2', { blocking: true, status: 'answered' }),
    ]);
    expect(s.service.override('nope', { text: 'x' })).toMatchObject({ ok: false });
    expect(s.service.override('q2', { text: 'x' })).toMatchObject({ ok: false, reason: expect.stringMatching(/not an assumption/i) });
    expect(s.service.override('a1', { optionId: 'zz' })).toMatchObject({ ok: false, reason: expect.stringMatching(/option/i) });
    expect(s.service.override('a1', { text: '  ' })).toMatchObject({ ok: false, reason: expect.stringMatching(/empty/i) });
    expect(s.service.override('a1', { optionId: 'a' })).toMatchObject({ ok: false, reason: expect.stringMatching(/already/i) });
    expect(s.flagged).toEqual([]);
  });

  it('the correction feedback lists the overridden assumptions', () => {
    const s = setup([record('a1'), record('a2')]);
    s.service.override('a2', { text: 'Use RFC 2822' });
    expect(s.service.correctionFeedback('run-1')).toBe(
      ['These assumptions were overridden:', '- Question a2?: assumed "Choice a2"; use "Use RFC 2822" instead.'].join('\n'),
    );
    expect(setup([record('a1')]).service.correctionFeedback('run-1')).toBe('');
  });
});

describe('US-176 (FR-148): the review of a pipeline story covers the assumptions of every stage run of its pass', () => {
  it('lists, confirms and turns overrides into feedback across the pass; the stage run that assumed is flagged', () => {
    const s = setup(
      [
        record('a1', { runId: 'design' }),
        record('a2', { runId: 'design' }),
        record('a3', { runId: 'test' }),
        record('a4', { runId: 'other' }),
      ],
      (runId) => (runId === 'test' ? ['design', 'build', 'test'] : [runId]),
    );
    expect(s.service.list('test').map((a) => a.id)).toEqual(['a1', 'a2', 'a3']);
    expect(s.service.override('a1', { text: 'RFC 2822' })).toEqual({ ok: true });
    expect(s.flagged).toEqual(['design']);
    expect(s.service.correctionFeedback('test')).toContain('use "RFC 2822" instead.');
    expect(s.service.confirm({ runId: 'test' })).toEqual({ ok: true, confirmed: 2 });
    expect(s.rows.get('a4')!.status).toBe('assumed');
  });
});
