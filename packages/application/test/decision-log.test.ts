// SPDX-License-Identifier: Apache-2.0
// US-151: decision log in the structured result (FR-150, NFR-040, ADR-035).
import { vi, describe, expect, it } from 'vitest';
import {
  DECISIONS_RESULT_FIELD,
  ExecutionService,
  QualityService,
  RESULT_INSTRUCTION,
  SkillService,
  SpecRunService,
  decisionRecords,
  parseDecisions,
  parseRunResult,
  type AgentAdapter,
  type AgentOutcome,
  type ExecutionDeps,
  type LaunchRequest,
  type QualityDeps,
  type RunDecisionRecord,
  type RunEventRecord,
  type RunHooks,
  type RunRequest,
  type SpecRunDeps,
} from '../src/index.js';

const fenced = (json: unknown) => `Done.\n\`\`\`specforge-result\n${JSON.stringify(json)}\n\`\`\`\n`;

class ScriptedAdapter implements AgentAdapter {
  readonly type = 'scripted';
  requests: RunRequest[] = [];
  private finish: ((o: AgentOutcome) => void)[] = [];
  capabilities() {
    return { resume: true, permissionRelay: true, structuredResult: true, models: [] };
  }
  async detect() {
    return { found: true };
  }
  async verify() {
    return { ok: true };
  }
  start(request: RunRequest, _hooks: RunHooks) {
    this.requests.push(request);
    const done = new Promise<AgentOutcome>((resolve) => this.finish.push(resolve));
    return { sessionId: Promise.resolve('s'), done, cancel: async () => this.finish.at(-1)?.({ status: 'cancelled' }) };
  }
  complete(text: string) {
    this.finish.at(-1)!({ status: 'completed', sessionId: 's', resultText: text });
  }
}

const RULES = [
  { id: 'IMP-1', text: 'Write the failing tests first' },
  { id: 'IMP-4', text: 'No new runtime dependencies' },
];

describe('US-151 AC-1: the result schema accepts decisions backwards compatibly', () => {
  it('parses decisions with defaults; results without decisions stay valid', () => {
    const parsed = parseRunResult(
      fenced({
        outcome: 'success',
        summary: 'S',
        decisions: [
          { text: 'Used a table test', rules: ['IMP-1'], rationale: 'Covers all cases' },
          { text: 'Added zod', rules: ['IMP-4'], rationale: 'Validation', deviation: true, deviationReason: 'Already a dependency' },
          { text: 'Named the file login.ts' },
        ],
      }),
    );
    expect(parsed).toMatchObject({
      available: true,
      result: {
        decisions: [
          { text: 'Used a table test', rules: ['IMP-1'], rationale: 'Covers all cases', deviation: false },
          { text: 'Added zod', rules: ['IMP-4'], deviation: true, deviationReason: 'Already a dependency' },
          { text: 'Named the file login.ts', rules: [], rationale: '', deviation: false },
        ],
      },
    });
    expect(parseRunResult(fenced({ outcome: 'success', summary: 'S' }))).toMatchObject({ available: true });
    expect(parseRunResult(fenced({ outcome: 'success', summary: 'S', decisions: [{ text: '' }] }))).toMatchObject({
      available: false,
      reason: expect.stringMatching(/decisions\.0\.text/),
    });
  });

  it('parseDecisions reads only the decisions of the last block (other run kinds)', () => {
    expect(parseDecisions(fenced({ findings: [], decisions: [{ text: 'Flagged FR-3', rules: ['QC-1'] }] }))).toEqual({
      decisions: [{ text: 'Flagged FR-3', rules: ['QC-1'], rationale: '', deviation: false }],
      invalid: null,
    });
    expect(parseDecisions('No block.')).toEqual({ decisions: [], invalid: null });
    expect(parseDecisions(fenced({ decisions: [{ rules: 'IMP-1' }] }))).toEqual({
      decisions: [],
      invalid: expect.stringMatching(/decisions\.0/),
    });
  });
});

describe('US-151 AC-2: rule ids are validated against the run’s rule snapshot', () => {
  it('stores cited and unknown ids per decision, in report order', () => {
    const { records, unknown } = decisionRecords(
      [
        { text: 'A', rules: ['IMP-1', 'IMP-77'], rationale: 'r', deviation: false },
        { text: 'B', rules: ['IMP-4'], rationale: '', deviation: true, deviationReason: ' Needed ' },
      ],
      RULES,
    );
    expect(records).toEqual<RunDecisionRecord[]>([
      {
        seq: 1,
        text: 'A',
        ruleIds: ['IMP-1', 'IMP-77'],
        unknownRuleIds: ['IMP-77'],
        rationale: 'r',
        deviation: false,
        deviationReason: null,
      },
      { seq: 2, text: 'B', ruleIds: ['IMP-4'], unknownRuleIds: [], rationale: '', deviation: true, deviationReason: 'Needed' },
    ]);
    expect(unknown).toEqual(['Decision 1 cites unknown rule IMP-77.']);
  });
});

const request: LaunchRequest = { runId: 'run-1', projectId: 'p1', storyId: 'US-001', startKind: 'implement', trigger: 'x' };

function execution(overrides: Partial<ExecutionDeps> = {}) {
  const adapter = new ScriptedAdapter();
  const events: RunEventRecord[] = [];
  const saved: { runId: string; decisions: RunDecisionRecord[] }[] = [];
  const deps: ExecutionDeps = {
    store: {
      setRunStatus: () => undefined,
      markStarted: () => undefined,
      setSessionId: () => undefined,
      appendEvents: (_r, batch) => void events.push(...batch),
      setSubState: () => undefined,
      setStatusNotice: () => undefined,
      requeueConflict: () => undefined,
      saveResult: () => undefined,
      saveDecisions: (runId, decisions) => void saved.push({ runId, decisions }),
      recordTouches: () => undefined,
      recordProcess: () => undefined,
    },
    spaces: { prepare: async () => ({ kind: 'ready', cwd: '/wt', workspaceRoot: '/wt', nonGit: false }), changes: async () => [] },
    prompts: { build: async () => ({ prompt: 'Implement US-001.', systemAppend: 'Rules…', rules: RULES }) },
    adapter,
    env: async () => ({ env: {}, secrets: [] }),
    config: () => ({ maxRunDurationS: 3600, idleTimeoutS: 600, agent: {} }),
    permissions: { ask: async () => ({ behavior: 'deny', message: 'no' }) },
    implementationActive: () => false,
    transitions: { completed: async () => undefined },
    onFinished: () => undefined,
    now: () => '2026-12-09T10:00:00.000Z',
    ...overrides,
  };
  return { service: new ExecutionService(deps), adapter, events, saved };
}

const tick = () => new Promise((r) => setTimeout(r, 0));

describe('US-151 AC-1/AC-2: implementation runs store their decisions', () => {
  it('stores the decisions with unknown ids and logs the unknown ids as an output line', async () => {
    const s = execution();
    const done = s.service.launch(request);
    await tick();
    s.adapter.complete(
      fenced({
        outcome: 'success',
        summary: 'S',
        decisions: [
          { text: 'Tests first', rules: ['IMP-1'], rationale: 'TDD' },
          { text: 'Helper', rules: ['IMP-77'], rationale: 'x' },
        ],
      }),
    );
    await done;
    expect(s.saved).toEqual([
      {
        runId: 'run-1',
        decisions: [
          expect.objectContaining({ seq: 1, ruleIds: ['IMP-1'], unknownRuleIds: [] }),
          expect.objectContaining({ seq: 2, ruleIds: ['IMP-77'], unknownRuleIds: ['IMP-77'] }),
        ],
      },
    ]);
    expect(s.events.some((e) => JSON.stringify(e.payload).includes('Decision 2 cites unknown rule IMP-77.'))).toBe(true);
  });
});

describe('US-151 AC-3: a result without decisions stores none', () => {
  it('without a decisions list or without a result, the stored list is empty and nothing is logged', async () => {
    for (const text of [fenced({ outcome: 'success', summary: 'S' }), 'No block.']) {
      const s = execution();
      const done = s.service.launch(request);
      await tick();
      s.adapter.complete(text);
      await done;
      expect(s.saved).toEqual([{ runId: 'run-1', decisions: [] }]);
      expect(s.events.some((e) => JSON.stringify(e.payload).includes('unknown rule'))).toBe(false);
    }
  });
});

const skillFile = (name: string, frontMatter: string[]) => ({
  path: `.specforge/skills/${name}/SKILL.md`,
  content: ['---', `name: ${name}`, 'description: x', ...frontMatter, '---', 'Body.', ''].join('\n'),
});

describe('US-151 AC-4: every skill-driven run kind asks for decisions', () => {
  it('the implementation result instruction names the decisions field', () => {
    expect(RESULT_INSTRUCTION).toContain(DECISIONS_RESULT_FIELD);
    expect(DECISIONS_RESULT_FIELD).toMatch(/"decisions": \[\{"text": .*"rules": .*"rationale": .*"deviation": .*"deviationReason"/);
  });

  it('specification runs ask for decisions and store them against their skill rules', async () => {
    const adapter = new ScriptedAdapter();
    const saved: RunDecisionRecord[][] = [];
    const events: RunEventRecord[] = [];
    const deps: SpecRunDeps = {
      adapter,
      store: {
        createRun: () => 'run-s',
        setRunStatus: () => undefined,
        markStarted: () => undefined,
        setSessionId: () => undefined,
        appendEvents: (_r, batch) => void events.push(...batch),
        saveSpecReview: () => undefined,
        specReview: () => undefined,
        openSpecReviews: () => [],
        openSpecReview: () => undefined,
        setContextDigest: () => undefined,
        saveRunSkills: () => undefined,
        saveDecisions: (_r, d) => void saved.push(d),
      },
      snapshots: { capture: async () => 'snap', changes: async () => [], restore: async () => undefined },
      files: { read: async () => null },
      index: () => ({ elements: [], dependencies: [] }),
      workspace: () => ({ root: '/ws', nonGit: false, specRoot: 'spec' }),
      implementationActive: () => false,
      env: async () => ({ env: {}, secrets: [] }),
      config: () => ({ maxRunDurationS: 3600, idleTimeoutS: 600, agent: {} }),
      permissions: { ask: async () => ({ behavior: 'deny', message: 'no' }) },
      approvals: { markDraftAfterAiChange: async () => undefined },
      reindex: async () => undefined,
      onWritersChanged: () => undefined,
      now: () => '2026-12-09T10:00:00.000Z',
      skills: new SkillService({
        skillFiles: async () => [skillFile('stories', ['artifact: stories', 'rules: [{id: ST-9, text: Name the persona}]'])],
      }),
      instructions: async () => null,
    };
    expect((await new SpecRunService(deps).start({ projectId: 'p', target: 'stories', instruction: 'Generate.' })).ok).toBe(true);
    await vi.waitFor(() => expect(adapter.requests).toHaveLength(1));
    expect(adapter.requests[0]!.prompt).toContain(DECISIONS_RESULT_FIELD);
    adapter.complete(
      fenced({
        decisions: [
          { text: 'Persona named', rules: ['ST-9'] },
          { text: 'Split', rules: ['ST-404'] },
        ],
      }),
    );
    await vi.waitFor(() => expect(saved).toHaveLength(1));
    expect(saved[0]).toEqual([
      expect.objectContaining({ text: 'Persona named', unknownRuleIds: [] }),
      expect.objectContaining({ text: 'Split', unknownRuleIds: ['ST-404'] }),
    ]);
    expect(events.some((e) => JSON.stringify(e.payload).includes('Decision 2 cites unknown rule ST-404.'))).toBe(true);
  });

  it('quality checks ask for decisions next to the findings and store them', async () => {
    const adapter = new ScriptedAdapter();
    const saved: RunDecisionRecord[][] = [];
    const deps: QualityDeps = {
      adapter,
      store: {
        createRun: () => 'q-1',
        setRunStatus: () => undefined,
        markStarted: () => undefined,
        setSessionId: () => undefined,
        appendEvents: () => undefined,
        replaceFindings: () => undefined,
        findings: () => [],
        finding: () => undefined,
        findingsFixedBy: () => [],
        updateFinding: () => undefined,
        saveRunSkills: () => undefined,
        saveDecisions: (_r, d) => void saved.push(d),
      },
      workspace: () => ({ root: '/ws', nonGit: false }),
      refine: async () => ({ ok: false, reason: 'n/a' }),
      newId: () => 'f',
      env: async () => ({ env: {}, secrets: [] }),
      config: () => ({ maxRunDurationS: 3600, idleTimeoutS: 600, agent: {} }),
      permissions: { ask: async () => ({ behavior: 'deny', message: 'no' }) },
      implementationActive: () => false,
      now: () => '2026-12-09T10:00:00.000Z',
      skills: new SkillService({
        skillFiles: async () => [skillFile('quality', ['artifact: quality_check', 'rules: [{id: QC-9, text: Flag passive voice}]'])],
      }),
      instructions: async () => null,
    };
    expect((await new QualityService(deps).check('p', 'spec/04_user_stories/US-001.md')).ok).toBe(true);
    await vi.waitFor(() => expect(adapter.requests).toHaveLength(1));
    expect(adapter.requests[0]!.prompt).toContain('"decisions"');
    adapter.complete(fenced({ findings: [], decisions: [{ text: 'Flagged FR-3', rules: ['QC-9'], rationale: 'passive' }] }));
    await vi.waitFor(() => expect(saved).toHaveLength(1));
    expect(saved[0]).toEqual([expect.objectContaining({ text: 'Flagged FR-3', ruleIds: ['QC-9'], unknownRuleIds: [] })]);
  });
});
