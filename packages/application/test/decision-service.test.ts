// SPDX-License-Identifier: Apache-2.0
// US-111 (collect decision items, options run) and US-112 (decide one by one, write back) — FR-083, UC-033.
import { describe, expect, it } from 'vitest';
import type { AgentAdapter } from '../src/ports/agent-adapter.js';
import { DecisionService, applyDecisionsToContent, type DecisionDeps, type DecisionItem } from '../src/specs/decision-service.js';

const ADR_PATH = 'spec/03_design/technical_design/adr.md';
const INTENT_PATH = 'spec/01_intent/intent.md';
const ADRS = `---
kind: design
approval: approved
approved_at: 2026-11-01T00:00:00Z
---
# ADRs

### ADR-005: Use SQLite
**Status**: Proposed
**Decision**: SQLite.

### ADR-006: Claude Code
**Status**: Proposed

### ADR-007: Plain CSS
**Status**: Proposed
`;
const INTENT = `---
kind: intent
approval: approved
---
# Intent

## Open questions
- Should comments support mentions?

## Assumptions
- Users are online.
`;

function setup(options: { adapter?: AgentAdapter; optionsResult?: string } = {}) {
  const files = new Map<string, string>([
    [ADR_PATH, ADRS],
    [INTENT_PATH, INTENT],
  ]);
  const items = new Map<string, DecisionItem>();
  const resolved: Array<[string, string]> = [];
  const reindexed: string[] = [];
  let id = 0;
  let run = 0;
  const statuses: Record<string, string> = {};
  const deps: DecisionDeps = {
    store: {
      list: (projectId) => [...items.values()].filter((i) => i.projectId === projectId),
      get: (itemId) => items.get(itemId),
      save: (item) => void items.set(item.id, item),
      remove: (itemId) => void items.delete(itemId),
    },
    artifacts: async () => [...files].map(([path, content]) => ({ path, content })),
    recommendations: () => [{ id: 'rec-1', text: 'Add a rate limiter to the login endpoint.' }],
    resolveRecommendation: (recId, state) => void resolved.push([recId, state]),
    files: () => ({
      read: async (path) => (files.has(path) ? { content: files.get(path)!, hash: `h${files.get(path)!.length}` } : undefined),
      writeAtomic: async (path, content) => {
        files.set(path, content);
        return 'h';
      },
    }),
    reindex: async (_p, path) => void reindexed.push(path),
    runs: {
      createRun: () => `run-${++run}`,
      setRunStatus: (runId, status, reason) => void (statuses[runId] = reason ? `${status}: ${reason}` : status),
      markStarted: () => undefined,
      setSessionId: () => undefined,
      appendEvents: () => undefined,
    },
    adapter: options.adapter,
    workspace: () => ({ root: '/ws', nonGit: false }),
    env: async () => ({ env: {}, secrets: [] }),
    config: () => ({ maxRunDurationS: 60, idleTimeoutS: 60, agent: {} as never }),
    permissions: { ask: async () => ({ behavior: 'deny', message: 'no' }) },
    implementationActive: () => false,
    newId: () => `d${++id}`,
    now: () => '2026-11-22T10:00:00.000Z',
  };
  return { service: new DecisionService(deps), files, items, resolved, reindexed, statuses };
}

function agent(text: string, prompts: string[] = []): AgentAdapter {
  return {
    capabilities: () => ({}) as never,
    start: (request) => {
      prompts.push(request.prompt);
      return { done: Promise.resolve({ status: 'completed', resultText: text, sessionId: 's' }), cancel: async () => undefined } as never;
    },
  } as never;
}

describe('US-111 AC-1/AC-2: open decision items', () => {
  it('collects questions, assumptions, proposed ADRs and open recommendations; ADRs, assumptions and recommendations get default options', async () => {
    const { service } = setup();
    const open = await service.open('p');
    expect(open.map((i) => [i.type, i.title])).toEqual([
      ['question', 'Should comments support mentions?'],
      ['assumption', 'Users are online.'],
      ['adr', 'ADR-005: Use SQLite'],
      ['adr', 'ADR-006: Claude Code'],
      ['adr', 'ADR-007: Plain CSS'],
      ['recommendation', 'Add a rate limiter to the login endpoint.'],
    ]);
    expect(open.find((i) => i.type === 'question')!.options).toEqual([]);
    expect(open.find((i) => i.type === 'adr')!.options.map((o) => [o.label, o.recommended])).toEqual([
      ['Accept', true],
      ['Reject', false],
    ]);
    expect(open.find((i) => i.type === 'assumption')!.options.map((o) => o.label)).toEqual(['Confirm', 'Reject']);
    expect(open.find((i) => i.type === 'recommendation')!.options.map((o) => o.label)).toEqual(['Accept', 'Dismiss']);
    expect(await service.count('p')).toBe(6);
    // A second sync keeps the stored items (same IDs).
    expect((await service.open('p')).map((i) => i.id)).toEqual(open.map((i) => i.id));
  });

  it('items that disappeared from the artifacts are dropped while still open', async () => {
    const { service, files } = setup();
    await service.open('p');
    files.set(INTENT_PATH, INTENT.replace('- Should comments support mentions?\n', ''));
    expect((await service.open('p')).some((i) => i.type === 'question')).toBe(false);
  });
});

describe('US-111 AC-3: options for items without options', () => {
  const RESULT =
    '```specforge-result\n{"options":[{"label":"Plain text","description":"Simple.","recommended":false},{"label":"Markdown","description":"Rich but safe.","recommended":true}]}\n```';

  it('a read-only decision_options run proposes options with a recommended one, stored on the item', async () => {
    const prompts: string[] = [];
    const { service, statuses } = setup({ adapter: agent(RESULT, prompts) });
    const question = (await service.open('p')).find((i) => i.type === 'question')!;
    expect(await service.proposeOptions(question.id)).toEqual({ ok: true, runId: 'run-1' });
    await service.settled();
    expect(prompts[0]).toContain('Should comments support mentions?');
    expect(prompts[0]).toContain('Do not change any file.');
    expect(statuses['run-1']).toBe('completed');
    const updated = (await service.open('p')).find((i) => i.id === question.id)!;
    // Recommended first.
    expect(updated.options.map((o) => [o.label, o.recommended])).toEqual([
      ['Markdown', true],
      ['Plain text', false],
    ]);
    expect(updated.optionsRunId).toBe('run-1');
  });

  it('reports a missing adapter, an unknown item and an invalid result', async () => {
    const plain = setup();
    const q = (await plain.service.open('p')).find((i) => i.type === 'question')!;
    expect(await plain.service.proposeOptions(q.id)).toEqual({ ok: false, reason: 'No agent adapter is available to propose options.' });
    await expect(plain.service.proposeOptions('nope')).rejects.toThrow('Unknown decision item nope.');
    const bad = setup({ adapter: agent('no block') });
    const q2 = (await bad.service.open('p')).find((i) => i.type === 'question')!;
    await bad.service.proposeOptions(q2.id);
    await bad.service.settled();
    expect(bad.statuses['run-1']).toContain('completed_no_result');
  });
});

describe('US-112: decide one by one and write back', () => {
  it("FR-083: three proposed ADRs — accept the recommended, defer one; the ADR becomes Accepted with today's date", async () => {
    const { service, files, reindexed } = setup();
    const adrs = (await service.open('p')).filter((i) => i.type === 'adr');
    await service.decide(adrs[0]!.id, { option: 'Accept' });
    await service.decide(adrs[1]!.id, { defer: true });
    await service.decide(adrs[2]!.id, { option: 'Reject' });
    const preview = await service.preview('p');
    expect(preview.decisions.map((d) => [d.title, d.decision])).toEqual([
      ['ADR-005: Use SQLite', 'Accept'],
      ['ADR-007: Plain CSS', 'Reject'],
    ]);
    expect(preview.changes.map((c) => c.path)).toEqual([ADR_PATH]);
    expect(preview.changes[0]!.after).toContain('### ADR-005: Use SQLite\n**Status**: Accepted (2026-11-22)');

    expect(await service.apply('p')).toEqual({ applied: 2, files: [ADR_PATH] });
    const adr = files.get(ADR_PATH)!;
    expect(adr).toContain('### ADR-005: Use SQLite\n**Status**: Accepted (2026-11-22)');
    expect(adr).toContain('### ADR-006: Claude Code\n**Status**: Proposed');
    expect(adr).toContain('### ADR-007: Plain CSS\n**Status**: Rejected (2026-11-22)');
    // The artifact becomes Draft.
    expect(adr).toContain('approval: draft');
    expect(adr).not.toContain('approved_at');
    expect(reindexed).toEqual([ADR_PATH]);

    // AC-3: next time only the deferred ADR (and the other open items) are listed.
    const next = await service.open('p');
    expect(next.filter((i) => i.type === 'adr').map((i) => [i.title, i.state])).toEqual([['ADR-006: Claude Code', 'deferred']]);
  });

  it('answered questions and assumptions move into a decision table; recommendations are resolved', async () => {
    const { service, files, resolved } = setup();
    const open = await service.open('p');
    await service.decide(open.find((i) => i.type === 'question')!.id, { answer: 'Yes, with @name.' });
    await service.decide(open.find((i) => i.type === 'assumption')!.id, { option: 'Confirm' });
    await service.decide(open.find((i) => i.type === 'recommendation')!.id, { option: 'Dismiss' });
    await service.apply('p');
    const intent = files.get(INTENT_PATH)!;
    expect(intent).not.toContain('- Should comments support mentions?');
    expect(intent).not.toContain('- Users are online.');
    expect(intent).toContain(
      '## Decisions\n\n| Date | Item | Decision |\n|---|---|---|\n| 2026-11-22 | Should comments support mentions? | Yes, with @name. |\n| 2026-11-22 | Users are online. | Confirm |\n',
    );
    expect(resolved).toEqual([['rec-1', 'dismissed']]);
    await expect(service.decide('nope', { defer: true })).rejects.toThrow('Unknown decision item nope.');
    await expect(service.decide(open[0]!.id, {})).rejects.toThrow('Choose an option, enter an answer or defer.');
  });

  it('an existing decision table gets new rows; pipes are escaped', () => {
    const content =
      '# Doc\n\n## Assumptions\n- A | B\n\n## Decisions\n\n| Date | Item | Decision |\n|---|---|---|\n| 2026-01-01 | Old | Kept |\n';
    const after = applyDecisionsToContent(content, [{ type: 'assumption', title: 'A | B', decision: 'Confirm' }], '2026-11-22');
    expect(after).toBe(
      '# Doc\n\n## Assumptions\n\n## Decisions\n\n| Date | Item | Decision |\n|---|---|---|\n| 2026-01-01 | Old | Kept |\n| 2026-11-22 | A \\| B | Confirm |\n',
    );
  });
});
