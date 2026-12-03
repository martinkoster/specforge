// SPDX-License-Identifier: Apache-2.0
// US-127: workshop sessions and turns are workflow state outside the rebuildable index (data_model §2.6, ADR-029).
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { WorkshopSession, WorkshopTurn } from '@specforge/application';
import { afterEach, describe, expect, it } from 'vitest';
import { ProjectRepository, WorkshopRepository, openDatabase, rebuildIndex, type OpenDatabase } from '../src/index.js';

const opened: OpenDatabase[] = [];
afterEach(() => {
  for (const db of opened.splice(0)) db.close();
});

const session: WorkshopSession = {
  id: 'w1',
  projectId: 'p1',
  intentPath: 'spec/01_intent/intent.md',
  state: 'open',
  agentSessionId: null,
  skillHash: 'abc',
  keyPoints: [{ id: 'problem', label: 'Problem', coverage: 'open' }],
  summary: '',
  createdAt: '2026-12-01T10:00:00.000Z',
  updatedAt: '2026-12-01T10:00:00.000Z',
};

const turn: WorkshopTurn = {
  sessionId: 'w1',
  seq: 1,
  status: 'completed',
  question: { text: 'Problem?', keyPointId: 'problem', why: null, suggestions: ['A'] },
  answer: null,
  skipped: false,
  runId: null,
  baselineRef: null,
  afterRef: 'blob1',
  changedSections: ['Problem'],
  proposeFinish: false,
  coverageBefore: { problem: 'open' },
  rawAnswer: null,
  error: null,
  revertedAt: null,
  createdAt: '2026-12-01T10:00:00.000Z',
};

describe('US-127: workshop_session and workshop_turn', () => {
  it('stores sessions and turns, finds the single open session per intent file and survives an index rebuild', async () => {
    const db = openDatabase({ dir: mkdtempSync(join(tmpdir(), 'sf-ws-repo-')) });
    opened.push(db);
    await new ProjectRepository(db.db).create({ id: 'p1', name: 'P', workspacePath: '/ws', vcsMode: 'git', baseBranch: 'main' });
    const repo = new WorkshopRepository(db.sqlite);

    repo.saveSession(session);
    repo.saveTurn(turn);
    repo.saveTurn({ ...turn, answer: 'Lost decisions.', skipped: true });
    repo.saveTurn({ ...turn, seq: 2, question: null, rawAnswer: 'raw', status: 'running' });
    rebuildIndex(db.sqlite);

    expect(repo.session('w1')).toEqual(session);
    expect(repo.openSession('p1', 'spec/01_intent/intent.md')).toEqual(session);
    expect(repo.turns('w1')).toEqual([
      { ...turn, answer: 'Lost decisions.', skipped: true },
      { ...turn, seq: 2, question: null, rawAnswer: 'raw', status: 'running' },
    ]);

    repo.saveSession({
      ...session,
      state: 'finished',
      agentSessionId: 's1',
      keyPoints: [{ id: 'problem', label: 'Problem', coverage: 'covered' }],
    });
    expect(repo.openSession('p1', 'spec/01_intent/intent.md')).toBeUndefined();
    repo.saveSession({ ...session, id: 'w2' });
    expect(repo.openSession('p1', 'spec/01_intent/intent.md')?.id).toBe('w2');
    // One non-finished session per intent file (partial unique index).
    expect(() => repo.saveSession({ ...session, id: 'w3' })).toThrow();

    // US-129: after a restart open sessions are paused and running turns failed.
    repo.saveTurn({ ...turn, sessionId: 'w2', seq: 1, status: 'running' });
    repo.recover('closed');
    expect(repo.session('w2')?.state).toBe('paused');
    expect(repo.session('w1')?.state).toBe('finished');
    expect(repo.turns('w2')).toEqual([expect.objectContaining({ status: 'failed', error: 'closed' })]);
  });
});
