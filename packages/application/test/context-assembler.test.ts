// SPDX-License-Identifier: Apache-2.0
import { BASE_SKILLS, BASE_SKILLS_VERSION } from '@specforge/skills';
import { describe, expect, it } from 'vitest';
import {
  assembleContext,
  extractElementSection,
  resolveSkills,
  resolveStage,
  type ContextInput,
  type StageHandoverEntry,
} from '../src/index.js';

const input = (overrides: Partial<ContextInput> = {}): ContextInput => ({
  story: {
    id: 'US-002',
    title: 'Signup',
    content:
      '---\nid: US-002\n---\n## Description\nAs a visitor I want to sign up.\n## Acceptance Criteria\n- [ ] AC-1: An account is created.\n- [ ] AC-2: A welcome mail is sent.\n',
  },
  startKind: 'implement',
  instructions: 'Use pnpm. Write tests first.',
  linked: [
    {
      id: 'FR-003',
      title: 'Account creation',
      path: 'spec/02_requirements/fr.md',
      text: '### FR-003: Account creation\nThe system creates accounts.',
    },
    { id: 'ADR-002', title: 'Use Postgres', path: 'spec/03_design/adr.md', text: '### ADR-002: Use Postgres\nDecision: Postgres.' },
  ],
  epic: {
    id: 'EP-001',
    title: 'User accounts',
    goal: 'Users can create and manage their accounts.',
    siblings: [
      { id: 'US-001', title: 'Login', status: 'done', summary: 'Login endpoint added.', changedFiles: ['src/login.ts'] },
      { id: 'US-003', title: 'Reset password', status: 'backlog', summary: null, changedFiles: [] },
    ],
  },
  predecessors: [
    {
      id: 'US-001',
      title: 'Login',
      status: 'done',
      summary: 'Login endpoint added.',
      changedFiles: ['src/login.ts', 'test/login.test.ts'],
    },
  ],
  concurrent: [{ id: 'US-004', title: 'Profile', touchedFiles: ['src/profile.ts'] }],
  budget: 20_000,
  ...overrides,
});

describe('US-050 AC-1/AC-3: context contents', () => {
  it('includes the story with its acceptance criteria, the epic goal and the predecessor summaries', () => {
    const { prompt } = assembleContext(input());

    expect(prompt).toContain('Implement user story US-002: Signup.');
    expect(prompt).toContain('- [ ] AC-1: An account is created.');
    expect(prompt).toContain('- [ ] AC-2: A welcome mail is sent.');
    expect(prompt).toContain('Epic EP-001: User accounts');
    expect(prompt).toContain('Goal: Users can create and manage their accounts.');
    expect(prompt).toMatch(/US-001 Login \(Done\): Login endpoint added\.\s+Changed files: src\/login\.ts, test\/login\.test\.ts/);
  });

  it('includes linked requirements/design/ADRs, sibling stories, concurrent runs, instructions, scope rule and result schema', () => {
    const { prompt, systemAppend } = assembleContext(input());

    expect(prompt).toContain('### FR-003: Account creation\nThe system creates accounts.');
    expect(prompt).toContain('### ADR-002: Use Postgres');
    expect(prompt).toContain('US-003 Reset password (Backlog)');
    expect(prompt).toContain('US-004 Profile — touching src/profile.ts');
    expect(prompt).toContain('Use pnpm. Write tests first.');
    expect(systemAppend).toContain('Implement only this story');
    expect(systemAppend).toContain('```specforge-result');
  });

  it('corrections say so', () => {
    expect(assembleContext(input({ startKind: 'correct' })).prompt).toContain('Corrections were requested for user story US-002');
  });

  it('US-055: resumed runs continue the interrupted work; retries start over', () => {
    expect(assembleContext(input({ startKind: 'resume' })).prompt).toMatch(
      /^Continue the work on user story US-002: .* The previous run stopped before it finished/,
    );
    expect(assembleContext(input({ startKind: 'retry' })).prompt).toMatch(
      /^Implement user story US-002: .* An earlier run of this story failed/,
    );
  });
});

describe('US-050 AC-2: deterministic truncation within a budget', () => {
  it('keeps the story and rules complete and reduces linked elements to titles when the budget is small', () => {
    const long = 'x'.repeat(5000);
    const small = input({
      budget: assembleContext(input()).systemAppend.length + 2500,
      linked: [
        { id: 'FR-010', title: 'Big', path: 'spec/02_requirements/fr.md', text: `### FR-010: Big\n${long}` },
        { id: 'FR-002', title: 'Small', path: 'spec/02_requirements/fr.md', text: '### FR-002: Small\nshort text' },
      ],
    });

    const a = assembleContext(small);
    const b = assembleContext(small);

    expect(a.prompt).toBe(b.prompt);
    expect(a.prompt).toContain('- [ ] AC-2: A welcome mail is sent.');
    expect(a.prompt).toContain('### FR-002: Small\nshort text');
    expect(a.prompt).toContain('FR-010: Big (spec/02_requirements/fr.md) — not included in full (context budget)');
    expect(a.prompt).not.toContain(long);
    expect(a.truncated).toBe(true);
    expect(assembleContext(input()).truncated).toBe(false);
  });
});

describe('extractElementSection', () => {
  it('returns the section of an element up to the next heading of the same or a higher level', () => {
    const md = '# Requirements\n### FR-001: A\nText A\n#### Detail\nmore\n### FR-002: B\nText B\n## Other\n';
    expect(extractElementSection(md, 'FR-001')).toBe('### FR-001: A\nText A\n#### Detail\nmore');
    expect(extractElementSection(md, 'FR-002')).toBe('### FR-002: B\nText B');
    expect(extractElementSection(md, 'FR-009')).toBeNull();
  });
});

describe('US-059 AC-2/AC-3: correction context', () => {
  it('a correction carries the review feedback and, for a fresh session, the previous run summary', () => {
    const { prompt } = assembleContext(
      input({ startKind: 'correct', feedback: 'The welcome mail has the wrong sender.', previousSummary: 'Signup with welcome mail.' }),
    );
    expect(prompt).toContain('Corrections were requested for user story US-002: Signup.');
    expect(prompt).toContain('## Review feedback\nThe welcome mail has the wrong sender.');
    expect(prompt).toContain('## Summary of the previous run\nSignup with welcome mail.');
  });
});

describe('US-078: the implementation prompt names the specification root', () => {
  it('tells the agent not to modify the configured specification folder', () => {
    expect(assembleContext(input({ specRoot: 'docs/spec' })).systemAppend).toContain('Do not modify files in docs/spec/ or .specforge/');
    expect(assembleContext(input()).systemAppend).toContain('Do not modify files in spec/ or .specforge/');
  });
});

describe('US-092 AC-3: the context of a rework story includes the original story', () => {
  it('adds the reworked Done story with its text, run summary and changed files (FR-068)', () => {
    const { prompt } = assembleContext(
      input({
        reworks: [
          {
            id: 'US-008',
            title: 'Export',
            status: 'done',
            summary: 'CSV export added.',
            changedFiles: ['src/export.ts', 'test/export.test.ts'],
            content: '---\nid: US-008\n---\n## Acceptance Criteria\n- [x] AC-1: Exports CSV.\n',
          },
        ],
      }),
    );
    const section = prompt.slice(prompt.indexOf('## Reworked Done stories'));
    expect(section).toContain('This story changes functionality of Done stories; they stay Done.');
    expect(section).toContain('### US-008 Export (Done): CSV export added.');
    expect(section).toContain('Changed files: src/export.ts, test/export.test.ts');
    expect(section).toContain('- [x] AC-1: Exports CSV.');
    expect(section).not.toContain('id: US-008');
  });

  it('has no rework section for normal stories', () => {
    expect(assembleContext(input()).prompt).not.toContain('Reworked Done stories');
  });
});

describe('US-107 AC-2: overlaps in the context of correction rounds (FR-045, FR-070)', () => {
  it('names the other stories changing the same files', () => {
    const { prompt } = assembleContext(
      input({
        startKind: 'correct',
        feedback: 'Fix the timeout.',
        overlaps: [{ storyId: 'US-004', title: 'Session timeout', files: ['src/auth/session.ts'] }],
      }),
    );
    expect(prompt).toContain(
      '## Overlapping changes\nThese stories change the same files on their own branches; keep your changes compatible:\n- US-004 Session timeout: src/auth/session.ts',
    );
    expect(assembleContext(input()).prompt).not.toContain('## Overlapping changes');
  });
});

const stageSkill = (name: string) =>
  resolveStage(resolveSkills({ base: BASE_SKILLS, baseVersion: BASE_SKILLS_VERSION, projectFiles: [] }), name)!;

const handover = (stageName: string, overrides: Partial<StageHandoverEntry> = {}): StageHandoverEntry => ({
  stageId: stageName.toLowerCase(),
  stageName,
  skillName: 'design-story',
  outcome: 'success',
  summary: `${stageName} summary.`,
  plan: `## Steps\n1. ${stageName} plan step.`,
  decisions: [{ text: 'Store sessions in SQLite.', ruleIds: ['DS-2'] }],
  questions: [{ text: 'Which database?', answer: 'SQLite' }],
  assumptions: [
    { question: 'Port?', chosen: '8080', state: 'confirmed', override: null },
    { question: 'Locale?', chosen: 'en', state: 'overridden', override: 'de' },
  ],
  diff: { files: 2, additions: 10, deletions: 3, paths: ['src/a.ts', 'src/b.ts'] },
  ...overrides,
});

describe('US-166 AC-3: stage runs get the stage skill and a handover from the earlier stages', () => {
  it('the stage skill replaces the implementation skill; the task names the stage; a read-only stage says so', () => {
    const skill = stageSkill('design-story');
    const result = assembleContext(
      input({ stage: { id: 'design', name: 'Design', seq: 1, total: 3, writeScope: 'none', skill, handover: [] } }),
    );
    expect(result.prompt).toMatch(/^Stage 1 of 3 \(Design\) of user story US-002: Signup\./);
    expect(result.prompt).toMatch(/read-only stage/);
    expect(result.systemAppend).toContain('DS-6');
    expect(result.skills).toEqual([skill.uses]);
    expect(result.dod).toEqual(skill.dod);
  });

  it('the handover lists summary, plan, decisions, answered questions, assumptions with their state and diff statistics', () => {
    const result = assembleContext(
      input({
        stage: {
          id: 'build',
          name: 'Build',
          seq: 2,
          total: 3,
          writeScope: 'code',
          skill: stageSkill('implementation'),
          handover: [handover('Design', { diff: { files: 0, additions: 0, deletions: 0, paths: [] } })],
        },
      }),
    );
    expect(result.prompt).toMatch(/^Stage 2 of 3 \(Build\)/);
    const section = result.prompt.slice(result.prompt.indexOf('## Handover from earlier stages'));
    expect(section).toContain('### Stage Design (design-story): success');
    expect(section).toContain('Design summary.');
    expect(section).toContain('1. Design plan step.');
    expect(section).toContain('- Store sessions in SQLite. [DS-2]');
    expect(section).toContain('- Which database? → SQLite');
    expect(section).toContain('- Port? → 8080 (confirmed)');
    expect(section).toContain('- Locale? → en (overridden by the user: de)');
    expect(section).toContain('No file changes.');
    const tested = assembleContext(
      input({
        stage: { id: 'test', name: 'Test', seq: 3, total: 3, writeScope: 'code', skill: stageSkill('test'), handover: [handover('Build')] },
      }),
    );
    expect(tested.prompt).toContain('Changes: 2 files, +10 −3 (src/a.ts, src/b.ts)');
  });

  it('over budget the oldest entries are cut to their summaries first; the stage skill is never cut', () => {
    const skill = stageSkill('test');
    const long = 'x'.repeat(3000);
    const entries = [handover('Design', { plan: long }), handover('Build', { plan: `${long}y` })];
    const base = assembleContext(
      input({ linked: [], stage: { id: 'test', name: 'Test', seq: 3, total: 3, writeScope: 'code', skill, handover: [] } }),
    );
    const budget = base.prompt.length + base.systemAppend.length + 4500;
    const result = assembleContext(
      input({ linked: [], budget, stage: { id: 'test', name: 'Test', seq: 3, total: 3, writeScope: 'code', skill, handover: entries } }),
    );
    expect(result.truncated).toBe(true);
    expect(result.prompt).toContain('Design summary.');
    expect(result.prompt).not.toContain(`${long}\n`);
    expect(result.prompt).toContain(`${long}y`);
    expect(result.prompt).toMatch(/Design.*shortened to its summary \(context budget\)/);
    expect(result.systemAppend).toBe(base.systemAppend);
  });
});
