// SPDX-License-Identifier: Apache-2.0
// US-117: runs use the effective skill and record it (FR-123, FR-124, FR-128, NFR-034, ADR-027).
import { vi, describe, expect, it } from 'vitest';
import {
  QualityService,
  SkillService,
  SpecRunService,
  assembleContext,
  type AgentAdapter,
  type AgentOutcome,
  type ContextInput,
  type QualityDeps,
  type RunHooks,
  type RunRequest,
  type RunSkillUse,
  type SpecReviewRecord,
  type SpecRunDeps,
} from '../src/index.js';

class ScriptedAdapter implements AgentAdapter {
  readonly type = 'scripted';
  requests: RunRequest[] = [];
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
  start(request: RunRequest, _hooks: RunHooks) {
    this.requests.push(request);
    const done = new Promise<AgentOutcome>((resolve) => (this.finish = resolve));
    return { sessionId: Promise.resolve('s1'), done, cancel: async () => this.finish({ status: 'cancelled' }) };
  }
  complete(text = 'Done.') {
    this.finish({ status: 'completed', sessionId: 's1', resultText: text });
  }
}

const skillFile = (fields: Record<string, string>, body: string) => ({
  path: `.specforge/skills/${fields.name}/SKILL.md`,
  content: ['---', ...Object.entries(fields).map(([k, v]) => `${k}: ${v}`), '---', body, ''].join('\n'),
});

const BASE_STORY_RULE = 'Write one file per story: docs/spec/04_user_stories/US-001-<slug>.md';
const PERSONA_RULE = 'Every story names its persona.';

function specSetup(files: { path: string; content: string }[] = [], instructions: string | null = null) {
  const adapter = new ScriptedAdapter();
  const reviews = new Map<string, SpecReviewRecord>();
  const digests = new Map<string, string>();
  const skills = new Map<string, RunSkillUse[]>();
  let runs = 0;
  const deps: SpecRunDeps = {
    adapter,
    store: {
      createRun: () => `run-${++runs}`,
      setRunStatus: () => undefined,
      markStarted: () => undefined,
      setSessionId: () => undefined,
      appendEvents: () => undefined,
      saveSpecReview: (r) => void reviews.set(r.runId, { ...r }),
      specReview: (id) => reviews.get(id),
      openSpecReviews: () => [...reviews.values()].filter((r) => r.state === 'running' || r.state === 'open'),
      openSpecReview: () => undefined,
      setContextDigest: (id, text) => void digests.set(id, text),
      saveRunSkills: (id, uses) => void skills.set(id, uses),
    },
    snapshots: { capture: async () => 'snap', changes: async () => [], restore: async () => undefined },
    files: { read: async () => null },
    index: () => ({ elements: [], dependencies: [] }),
    workspace: () => ({ root: '/ws', nonGit: false, specRoot: 'docs/spec' }),
    implementationActive: () => false,
    env: async () => ({ env: {}, secrets: [] }),
    config: () => ({ maxRunDurationS: 3600, idleTimeoutS: 600, agent: {} }),
    permissions: { ask: async () => ({ behavior: 'deny', message: 'no' }) },
    approvals: { markDraftAfterAiChange: async () => undefined },
    reindex: async () => undefined,
    onWritersChanged: () => undefined,
    now: () => '2026-11-30T10:00:00.000Z',
    skills: new SkillService({ skillFiles: async () => files }),
    instructions: async () => instructions,
  };
  return { service: new SpecRunService(deps), adapter, digests, skills };
}

const started = async <T extends { ok: boolean }>(p: Promise<T>) => {
  const r = await p;
  expect(r.ok).toBe(true);
  return r as T & { runId: string };
};

describe('US-117 AC-1: specification runs build their prompt from the effective skill', () => {
  it('uses the base skill of the target and still includes the project instructions', async () => {
    const { service, adapter } = specSetup([], 'Write in British English.');
    await started(service.start({ projectId: 'p', target: 'stories', instruction: 'Generate the stories.' }));
    const prompt = adapter.requests[0]!.prompt;
    expect(prompt).toContain(BASE_STORY_RULE);
    expect(prompt).toContain('## Project instructions & conventions\nWrite in British English.');
  });

  it('uses the analyze skill for a codebase analysis and the intent skill when refining the intent', async () => {
    const analyze = specSetup();
    await started(analyze.service.analyze({ projectId: 'p' }));
    expect(analyze.adapter.requests[0]!.prompt).toContain('Write docs/spec/01_intent/intent.md (front-matter kind: intent');
    expect(analyze.skills.get('run-1')!.map((u) => u.artifact)).toEqual(['analyze']);

    const refine = specSetup();
    await started(refine.service.refine({ projectId: 'p', path: 'docs/spec/01_intent/intent.md', instruction: 'Sharpen goals.' }));
    expect(refine.skills.get('run-1')!.map((u) => u.artifact)).toEqual(['intent']);
    expect(refine.adapter.requests[0]!.prompt).toMatch(/success criteria/i);
  });

  it('uses the skill of the refined artifact folder', async () => {
    const { service, skills } = specSetup();
    await started(service.refine({ projectId: 'p', path: 'docs/spec/04_user_stories/US-001-login.md', instruction: 'x' }));
    expect(skills.get('run-1')!.map((u) => u.artifact)).toEqual(['stories']);
  });

  it('builds the quality check prompt from the quality_check skill and records it', async () => {
    const adapter = new ScriptedAdapter();
    const used = new Map<string, RunSkillUse[]>();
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
        saveRunSkills: (id, uses) => void used.set(id, uses),
      },
      workspace: () => ({ root: '/ws', nonGit: false }),
      refine: async () => ({ ok: false, reason: 'n/a' }),
      newId: () => 'f',
      env: async () => ({ env: {}, secrets: [] }),
      config: () => ({ maxRunDurationS: 3600, idleTimeoutS: 600, agent: {} }),
      permissions: { ask: async () => ({ behavior: 'deny', message: 'no' }) },
      implementationActive: () => false,
      now: () => '2026-11-30T10:00:00.000Z',
      skills: new SkillService({
        skillFiles: async () => [
          skillFile({ name: 'quality', description: 'x', artifact: 'quality_check' }, 'Flag every passive sentence.'),
        ],
      }),
      instructions: async () => 'Use the glossary.',
    };
    const service = new QualityService(deps);
    await started(service.check('p', 'spec/04_user_stories/US-001.md'));
    await vi.waitFor(() => expect(adapter.requests).toHaveLength(1));
    const prompt = adapter.requests[0]!.prompt;
    expect(prompt).toContain('Stories satisfy INVEST');
    expect(prompt).toContain('Flag every passive sentence.');
    expect(prompt).toContain('Use the glossary.');
    expect(used.get('q-1')).toEqual([expect.objectContaining({ artifact: 'quality_check', source: 'project', mode: 'extend' })]);
    adapter.complete('```specforge-result\n{"findings":[]}\n```');
  });
});

describe('US-117 AC-2: project stories skill in the next story run (context digest)', () => {
  it('appends the project rules after the base rules with mode extend', async () => {
    const { service, digests } = specSetup([skillFile({ name: 'stories', description: 'x', artifact: 'stories' }, PERSONA_RULE)]);
    const { runId } = await started(service.start({ projectId: 'p', target: 'stories', instruction: 'Generate.' }));
    const digest = digests.get(runId)!;
    expect(digest).toContain(BASE_STORY_RULE);
    expect(digest.indexOf(PERSONA_RULE)).toBeGreaterThan(digest.indexOf(BASE_STORY_RULE));
    expect(digest).toContain('## Project rules');
  });

  it('drops the base rules with mode replace', async () => {
    const { service, digests } = specSetup([
      skillFile({ name: 'stories', description: 'x', artifact: 'stories', mode: 'replace' }, PERSONA_RULE),
    ]);
    const { runId } = await started(service.start({ projectId: 'p', target: 'stories', instruction: 'Generate.' }));
    expect(digests.get(runId)).toContain(PERSONA_RULE);
    expect(digests.get(runId)).not.toContain(BASE_STORY_RULE);
  });
});

describe('US-117 AC-3: every run stores its skill use', () => {
  it('records artifact, source, mode, content hash and base version', async () => {
    const { service, skills } = specSetup([skillFile({ name: 'stories', description: 'x', artifact: 'stories' }, PERSONA_RULE)]);
    const { runId } = await started(service.start({ projectId: 'p', target: 'stories', instruction: 'Generate.' }));
    expect(skills.get(runId)).toEqual([
      {
        artifact: 'stories',
        source: 'project',
        mode: 'extend',
        contentHash: expect.stringMatching(/^[0-9a-f]{64}$/),
        baseVersion: expect.any(String),
        // US-153: the base stories skill brings its rules; the snapshot keeps them.
        rules: expect.arrayContaining([expect.objectContaining({ id: 'ST-1' })]),
      },
    ]);
  });
});

const contextInput = (overrides: Partial<ContextInput> = {}): ContextInput => ({
  story: { id: 'US-002', title: 'Signup', content: '## Description\nAs a visitor I want to sign up.\n' },
  startKind: 'implement',
  instructions: 'Use pnpm.',
  linked: [],
  epic: null,
  predecessors: [],
  concurrent: [],
  budget: 60_000,
  ...overrides,
});

describe('US-117 AC-1/AC-2: implementation runs use the implementation skill', () => {
  it('puts the effective skill into the system appendix and returns its use', async () => {
    const service = new SkillService({
      skillFiles: async () => [skillFile({ name: 'impl', description: 'x', artifact: 'implementation' }, 'Use conventional commits.')],
    });
    const skill = await service.resolve('p', 'implementation');
    const assembled = assembleContext(contextInput({ skill, specRoot: 'docs/spec' }));
    expect(assembled.systemAppend).toContain('Do not modify files in docs/spec/ or .specforge/');
    expect(assembled.systemAppend.indexOf('Use conventional commits.')).toBeGreaterThan(
      assembled.systemAppend.indexOf('Implement only this story.'),
    );
    expect(assembled.systemAppend).toContain('```specforge-result');
    expect(assembled.prompt).toContain('## Project instructions & conventions\nUse pnpm.');
    expect(assembled.skills).toEqual([skill.uses]);
  });

  it('omits the base rules for a replacing implementation skill', async () => {
    const service = new SkillService({
      skillFiles: async () => [
        skillFile({ name: 'impl', description: 'x', artifact: 'implementation', mode: 'replace' }, 'Our own rules only.'),
      ],
    });
    const assembled = assembleContext(contextInput({ skill: await service.resolve('p', 'implementation') }));
    expect(assembled.systemAppend).toContain('Our own rules only.');
    expect(assembled.systemAppend).not.toContain('Implement only this story.');
  });

  it('falls back to the base implementation skill', () => {
    const assembled = assembleContext(contextInput());
    expect(assembled.systemAppend).toContain('Implement only this story.');
    expect(assembled.skills).toEqual([expect.objectContaining({ artifact: 'implementation', source: 'base' })]);
  });
});

describe('US-117 AC-5: the skill counts towards the context budget and is never cut', () => {
  it('reduces linked elements before the skill', async () => {
    const rules = `Rule: ${'r'.repeat(3000)}`;
    const service = new SkillService({
      skillFiles: async () => [skillFile({ name: 'impl', description: 'x', artifact: 'implementation' }, rules)],
    });
    const skill = await service.resolve('p', 'implementation');
    const linked = [{ id: 'FR-001', title: 'Big', path: 'spec/02_requirements/fr.md', text: `### FR-001: Big\n${'x'.repeat(1500)}` }];
    const budget = assembleContext(contextInput()).systemAppend.length + 2500;
    const withoutSkill = assembleContext(contextInput({ budget, linked }));
    expect(withoutSkill.truncated).toBe(false);
    const assembled = assembleContext(contextInput({ budget, linked, skill }));
    expect(assembled.truncated).toBe(true);
    expect(assembled.systemAppend).toContain(rules);
    expect(assembled.prompt).toContain('FR-001: Big (spec/02_requirements/fr.md) — not included in full (context budget)');
  });
});
