// SPDX-License-Identifier: Apache-2.0
// US-149: skill rules in skill files and prompts (FR-149, NFR-040, ADR-035).
import { createHash } from 'node:crypto';
import { specLayout } from '@specforge/domain';
import { BASE_SKILLS, BASE_SKILLS_VERSION } from '@specforge/skills';
import { vi, describe, expect, it } from 'vitest';
import {
  QualityService,
  SkillService,
  SpecRunService,
  assembleContext,
  parseSkill,
  resolveSkills,
  skillPrompt,
  type AgentAdapter,
  type AgentOutcome,
  type ContextInput,
  type QualityDeps,
  type RunHooks,
  type RunRequest,
  type RunSkillUse,
  type SpecRunDeps,
} from '../src/index.js';

const layout = specLayout('docs/spec');

const skillFile = (name: string, frontMatter: string[], body = 'Project body.') => ({
  path: `.specforge/skills/${name}/SKILL.md`,
  content: ['---', `name: ${name}`, 'description: x', ...frontMatter, '---', body, ''].join('\n'),
});

const resolve = (projectFiles: { path: string; content: string }[]) =>
  resolveSkills({ base: BASE_SKILLS, baseVersion: BASE_SKILLS_VERSION, projectFiles });

/** The base implementation skill with two rules, so that merging can be checked independently of the shipped content. */
const BASE_WITH_RULES = {
  ...BASE_SKILLS,
  implementation: [
    '---',
    'name: implementation',
    'description: Base.',
    'artifact: implementation',
    'rules:',
    '  - {id: IMP-1, text: Write the failing tests first}',
    "  - {id: IMP-2, text: 'Keep {{specRoot}}/ untouched'}",
    '---',
    'Base body.',
    '',
  ].join('\n'),
};
const resolveWithBaseRules = (projectFiles: { path: string; content: string }[]) =>
  resolveSkills({ base: BASE_WITH_RULES, baseVersion: BASE_SKILLS_VERSION, projectFiles });

describe('US-149 AC-1: skill front matter accepts numbered rules', () => {
  it('parses `rules: [{id, text}]`', () => {
    const parsed = parseSkill(
      skillFile('impl', ['artifact: implementation', 'rules: [{id: IMP-9, text: No new runtime dependencies without an ADR}]']).content,
      'impl',
    );
    expect(parsed.ok && parsed.skill.rules).toEqual([{ id: 'IMP-9', text: 'No new runtime dependencies without an ADR' }]);
  });

  it('defaults to no rules', () => {
    const parsed = parseSkill(skillFile('impl', ['artifact: implementation']).content, 'impl');
    expect(parsed.ok && parsed.skill.rules).toEqual([]);
  });

  it('reports duplicate ids and empty texts as skill issues and falls back to the base skill', () => {
    const { skills, issues } = resolve([
      skillFile('impl', ['artifact: implementation', 'rules: [{id: IMP-9, text: a}, {id: IMP-9, text: b}]']),
      skillFile('stories', ['artifact: stories', "rules: [{id: ST-1, text: ''}]"]),
    ]);
    expect(issues).toEqual([
      { path: '.specforge/skills/impl/SKILL.md', message: expect.stringContaining('duplicate rule id') },
      { path: '.specforge/skills/stories/SKILL.md', message: expect.stringContaining('rules.0.text') },
    ]);
    expect(skills.implementation.uses.source).toBe('base');
    expect(skills.stories.uses.source).toBe('base');
  });
});

describe('US-149 AC-4: skills without rules keep their R3 content hash', () => {
  it('hashes text and lists exactly as before, so earlier runs do not show "changed since this run"', () => {
    // A base skill without rules (US-153 gave the stories skill rules).
    const skill = resolve([]).skills.epics;
    const { text, requiredSections, requiredFields, keyPoints, dod, checks } = skill;
    const r3 = createHash('sha256')
      .update(JSON.stringify({ text, requiredSections, requiredFields, keyPoints, dod, checks }))
      .digest('hex');
    expect(skill.rules).toEqual([]);
    expect(skill.uses.contentHash).toBe(r3);
  });
});

describe('US-149 AC-2: effective rules of extend and replace skills', () => {
  it('extend: base rules plus project rules; a project rule with a base id replaces it in place', () => {
    const { skills } = resolveWithBaseRules([
      skillFile('impl', ['artifact: implementation', 'rules: [{id: IMP-2, text: Never touch the spec}, {id: IMP-9, text: No new deps}]']),
    ]);
    expect(skills.implementation.rules).toEqual([
      { id: 'IMP-1', text: 'Write the failing tests first' },
      { id: 'IMP-2', text: 'Never touch the spec' },
      { id: 'IMP-9', text: 'No new deps' },
    ]);
  });

  it('replace: only the project rules', () => {
    const { skills } = resolveWithBaseRules([
      skillFile('impl', ['artifact: implementation', 'mode: replace', 'rules: [{id: OWN-1, text: Ours}]']),
    ]);
    expect(skills.implementation.rules).toEqual([{ id: 'OWN-1', text: 'Ours' }]);
  });

  it('base skill alone keeps its rules, and the rules are part of the content hash', () => {
    const plain = resolveWithBaseRules([]).skills.implementation;
    expect(plain.rules.map((r) => r.id)).toEqual(['IMP-1', 'IMP-2']);
    const withRule = resolveWithBaseRules([skillFile('impl', ['artifact: implementation', 'rules: [{id: IMP-9, text: x}]'], '')]);
    const withoutRule = resolveWithBaseRules([skillFile('impl', ['artifact: implementation'], '')]);
    expect(withRule.skills.implementation.uses.contentHash).not.toBe(withoutRule.skills.implementation.uses.contentHash);
  });
});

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

const RULES_HEADING = '## Rules';
const CITE = 'Cite the ids of the rules you follow';

describe('US-149 AC-3: skill-driven prompts render the rules with their ids', () => {
  it('skillPrompt renders the text, then the rules with ids and the request to cite them; no section without rules', () => {
    const skill = resolveWithBaseRules([]).skills.implementation;
    const text = skillPrompt(skill, layout);
    expect(text.startsWith('Base body.')).toBe(true);
    expect(text).toContain(RULES_HEADING);
    expect(text).toContain(CITE);
    expect(text).toContain('- IMP-1: Write the failing tests first');
    expect(text).toContain('- IMP-2: Keep docs/spec/ untouched');
    expect(skillPrompt(resolve([]).skills.analyze, layout)).not.toContain(RULES_HEADING);
  });

  it('specification runs include the rules of their skill', async () => {
    const adapter = new ScriptedAdapter();
    const deps: SpecRunDeps = {
      adapter,
      store: {
        createRun: () => 'run-1',
        setRunStatus: () => undefined,
        markStarted: () => undefined,
        setSessionId: () => undefined,
        appendEvents: () => undefined,
        saveSpecReview: () => undefined,
        specReview: () => undefined,
        openSpecReviews: () => [],
        openSpecReview: () => undefined,
        setContextDigest: () => undefined,
        saveRunSkills: () => undefined,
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
      now: () => '2026-12-08T10:00:00.000Z',
      skills: new SkillService({
        skillFiles: async () => [skillFile('stories', ['artifact: stories', 'rules: [{id: ST-9, text: Name the persona}]'])],
      }),
      instructions: async () => null,
    };
    const r = await new SpecRunService(deps).start({ projectId: 'p', target: 'stories', instruction: 'Generate.' });
    expect(r.ok).toBe(true);
    const prompt = adapter.requests[0]!.prompt;
    expect(prompt).toContain('- ST-9: Name the persona');
    expect(prompt).toContain(CITE);
  });

  it('quality checks include the rules of the quality_check skill', async () => {
    const adapter = new ScriptedAdapter();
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
      },
      workspace: () => ({ root: '/ws', nonGit: false }),
      refine: async () => ({ ok: false, reason: 'n/a' }),
      newId: () => 'f',
      env: async () => ({ env: {}, secrets: [] }),
      config: () => ({ maxRunDurationS: 3600, idleTimeoutS: 600, agent: {} }),
      permissions: { ask: async () => ({ behavior: 'deny', message: 'no' }) },
      implementationActive: () => false,
      now: () => '2026-12-08T10:00:00.000Z',
      skills: new SkillService({
        skillFiles: async () => [skillFile('quality', ['artifact: quality_check', 'rules: [{id: QC-9, text: Flag passive voice}]'])],
      }),
      instructions: async () => null,
    };
    const r = await new QualityService(deps).check('p', 'spec/04_user_stories/US-001.md');
    expect(r.ok).toBe(true);
    await vi.waitFor(() => expect(adapter.requests).toHaveLength(1));
    expect(adapter.requests[0]!.prompt).toContain('- QC-9: Flag passive voice');
    adapter.complete('```specforge-result\n{"findings":[]}\n```');
  });

  const contextInput = (overrides: Partial<ContextInput> = {}): ContextInput => ({
    story: { id: 'US-002', title: 'Signup', content: '## Description\nAs a visitor I want to sign up.\n' },
    startKind: 'implement',
    instructions: null,
    linked: [],
    epic: null,
    predecessors: [],
    concurrent: [],
    budget: 60_000,
    ...overrides,
  });

  it('implementation runs put the rules into the system appendix; they count towards the budget and are never cut', () => {
    const many = Array.from({ length: 30 }, (_, i) => `{id: IMP-${i + 10}, text: ${'r'.repeat(90)}}`).join(', ');
    const skill = resolveWithBaseRules([skillFile('impl', ['artifact: implementation', `rules: [${many}]`], '')]).skills.implementation;
    const linked = [{ id: 'FR-001', title: 'Big', path: 'spec/02_requirements/fr.md', text: `### FR-001: Big\n${'x'.repeat(1500)}` }];
    // Budget relative to this test's own base skill (BASE_WITH_RULES), so only the 30 extra rules push it over.
    const plain = resolveWithBaseRules([]).skills.implementation;
    const budget = assembleContext(contextInput({ skill: plain })).systemAppend.length + 2500;
    expect(assembleContext(contextInput({ budget, linked, skill: plain })).truncated).toBe(false);
    const assembled = assembleContext(contextInput({ budget, linked, skill, specRoot: 'docs/spec' }));
    expect(assembled.truncated).toBe(true);
    expect(assembled.systemAppend).toContain('- IMP-1: Write the failing tests first');
    expect(assembled.systemAppend).toContain(`- IMP-39: ${'r'.repeat(90)}`);
    expect(assembled.systemAppend).toContain(CITE);
  });
});

describe('US-149 AC-4: the run records the rules of the skill version it used', () => {
  it('RunSkillUse carries a snapshot of the effective rules', () => {
    const skill = resolveWithBaseRules([skillFile('impl', ['artifact: implementation', 'rules: [{id: IMP-9, text: No new deps}]'])]).skills
      .implementation;
    const use: RunSkillUse = skill.uses;
    // The snapshot keeps the skill's own text (layout placeholders unrendered), like the content hash.
    expect(use.rules).toEqual([
      { id: 'IMP-1', text: 'Write the failing tests first' },
      { id: 'IMP-2', text: 'Keep {{specRoot}}/ untouched' },
      { id: 'IMP-9', text: 'No new deps' },
    ]);
    expect(
      assembleContext({
        story: { id: 'US-1', title: 't', content: '' },
        startKind: 'implement',
        instructions: null,
        linked: [],
        epic: null,
        predecessors: [],
        concurrent: [],
        budget: 60_000,
        skill,
      }).skills[0]!.rules,
    ).toHaveLength(3);
  });
});
