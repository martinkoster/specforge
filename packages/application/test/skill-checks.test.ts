// SPDX-License-Identifier: Apache-2.0
// US-118: spec validation checks the sections and front-matter fields the effective skill requires (FR-125, ADR-027).
import { describe, expect, it } from 'vitest';
import {
  SkillService,
  SpecRunService,
  baseSkill,
  resolveSkills,
  validateSpecFiles,
  type AgentAdapter,
  type AgentOutcome,
  type RunHooks,
  type RunRequest,
  type SkillArtifact,
  type SpecIndexView,
  type SpecReviewRecord,
  type SpecRunDeps,
} from '../src/index.js';
import { BASE_SKILLS, BASE_SKILLS_VERSION } from '@specforge/skills';

const index: SpecIndexView = {
  elements: [
    { id: 'FR-001', path: 'docs/spec/02_requirements/functional_requirements.md' },
    { id: 'EP-001', path: 'docs/spec/04_user_stories/epics/EP-001-accounts.md' },
  ],
  dependencies: [],
};

const skillFile = (fields: Record<string, string>, body: string) => ({
  path: `.specforge/skills/${fields.name}/SKILL.md`,
  content: ['---', ...Object.entries(fields).map(([k, v]) => `${k}: ${v}`), '---', body, ''].join('\n'),
});

const DOR_SKILL = skillFile(
  {
    name: 'dor',
    description: 'Definition of Ready',
    artifact: 'stories',
    requiredSections: '[Definition of Ready]',
    requiredFields: '[size, epic]',
  },
  'Every story has a Definition of Ready.',
);

const projectRules = (files: { path: string; content: string }[]) => {
  const { skills } = resolveSkills({ base: BASE_SKILLS, baseVersion: BASE_SKILLS_VERSION, projectFiles: files });
  return (artifact: SkillArtifact) => skills[artifact];
};

const story = (front: string, body: string) =>
  `---\nkind: story\nid: US-003\ntitle: Signup\nstatus: backlog\nrequirements: [FR-001]\n${front}---\n${body}`;
const STORY_PATH = 'docs/spec/04_user_stories/US-003-signup.md';
const AC = '## Acceptance criteria\n- [ ] Works.\n';

describe('US-118 AC-1: the effective skill’s required sections and fields are checked', () => {
  it('reports a missing section and missing front-matter fields of a story', () => {
    const issues = validateSpecFiles([{ path: STORY_PATH, content: story('size: S\n', AC) }], index, projectRules([DOR_SKILL]));
    expect(issues).toEqual([
      { path: STORY_PATH, kind: 'skill_requirement', message: 'US-003 has no "## Definition of Ready" section (stories skill).' },
      { path: STORY_PATH, kind: 'skill_requirement', message: 'US-003 has no front-matter field "epic" (stories skill).' },
    ]);
  });

  it('accepts a story that has the sections and fields; headings match at any level and regardless of case', () => {
    const content = story('size: S\nepic: EP-001\n', `${AC}### definition of ready\n- [x] Agreed.\n`);
    expect(validateSpecFiles([{ path: STORY_PATH, content }], index, projectRules([DOR_SKILL]))).toEqual([]);
  });

  it('treats blank fields and empty lists as missing', () => {
    const content = story('size: ""\nepic: []\n', `${AC}## Definition of Ready\n`);
    expect(validateSpecFiles([{ path: STORY_PATH, content }], index, projectRules([DOR_SKILL])).map((i) => i.message)).toEqual([
      'US-003 has no front-matter field "size" (stories skill).',
      'US-003 has no front-matter field "epic" (stories skill).',
    ]);
  });

  it('checks every produced file by its artifact type (front-matter kind); other files are not checked', () => {
    const designSkill = skillFile(
      { name: 'design', description: 'Design rules', artifact: 'design', requiredSections: '[Risks]', requiredFields: '[owner]' },
      'Name the risks.',
    );
    const files = [
      { path: 'docs/spec/04_user_stories/README.md', content: '# Stories\n\n| ID | Title |\n' },
      { path: 'docs/spec/03_design/technical_design/architecture.md', content: '---\nkind: design\n---\n# Architecture\n' },
      {
        path: 'docs/spec/04_user_stories/epics/EP-001-accounts.md',
        content: '---\nkind: epic\nid: EP-001\ntitle: A\nrequirements: [FR-001]\n---\n## Goal\n## Value\n## Acceptance criteria\n',
      },
    ];
    expect(validateSpecFiles(files, index, projectRules([DOR_SKILL, designSkill]))).toEqual([
      { path: files[1]!.path, kind: 'skill_requirement', message: 'architecture.md has no "## Risks" section (design skill).' },
      { path: files[1]!.path, kind: 'skill_requirement', message: 'architecture.md has no front-matter field "owner" (design skill).' },
    ]);
  });
});

describe('US-118 AC-3: base skills declare today’s checks, so behaviour without project skills is unchanged', () => {
  it('declares the epic and story sections that were checked before and no stricter fields', () => {
    expect(baseSkill('epics').requiredSections).toEqual(['Goal', 'Value', 'Acceptance criteria']);
    expect(baseSkill('stories').requiredSections).toEqual(['Acceptance criteria']);
    for (const artifact of ['epics', 'stories'] as const) expect(baseSkill(artifact).requiredFields).toEqual(['kind', 'id', 'title']);
  });

  it('a story with acceptance criteria but without size or epic passes the base checks; a missing section is reported', () => {
    expect(validateSpecFiles([{ path: STORY_PATH, content: story('', AC) }], index)).toEqual([]);
    expect(validateSpecFiles([{ path: STORY_PATH, content: story('', '## Description\nAs a visitor …\n') }], index)).toEqual([
      { path: STORY_PATH, kind: 'skill_requirement', message: 'US-003 has no "## Acceptance criteria" section (stories skill).' },
    ]);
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
  complete() {
    this.finish({ status: 'completed', sessionId: 's1', resultText: 'Done.' });
  }
}

describe('US-118 AC-2: skill issues of a specification run can be passed to the fix run', () => {
  it('lists the missing section after the run and hands it to the fix run', async () => {
    const adapter = new ScriptedAdapter();
    const reviews = new Map<string, SpecReviewRecord>();
    let runs = 0;
    const produced = new Map([[STORY_PATH, story('size: S\nepic: EP-001\n', AC)]]);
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
      },
      snapshots: {
        capture: async () => 'snap',
        changes: async () => [...produced.keys()].map((path) => ({ path, change: 'A' as const })),
        restore: async () => undefined,
      },
      files: { read: async (_p, path) => produced.get(path) ?? null },
      index: () => index,
      workspace: () => ({ root: '/ws', nonGit: false, specRoot: 'docs/spec' }),
      implementationActive: () => false,
      env: async () => ({ env: {}, secrets: [] }),
      config: () => ({ maxRunDurationS: 3600, idleTimeoutS: 600, agent: {} }),
      permissions: { ask: async () => ({ behavior: 'deny', message: 'no' }) },
      approvals: { markDraftAfterAiChange: async () => undefined },
      reindex: async () => undefined,
      onWritersChanged: () => undefined,
      now: () => '2026-11-30T10:00:00.000Z',
      skills: new SkillService({ skillFiles: async () => [DOR_SKILL] }),
    };
    const service = new SpecRunService(deps);
    const run = await service.start({ projectId: 'p', target: 'stories', instruction: 'Generate the stories.' });
    expect(run.ok).toBe(true);
    adapter.complete();
    await service.idle();

    const message = 'US-003 has no "## Definition of Ready" section (stories skill).';
    expect(reviews.get('run-1')!.issues).toEqual([{ path: STORY_PATH, kind: 'skill_requirement', message }]);
    expect((await service.fix('run-1')).ok).toBe(true);
    expect(adapter.requests[1]!.prompt).toContain(`- ${STORY_PATH}: ${message}`);
  });
});
