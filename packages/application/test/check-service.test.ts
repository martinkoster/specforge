// SPDX-License-Identifier: Apache-2.0
// US-124: confirming check commands per project and running them again for a run in Review (FR-131, UC-052 2a).
import { BASE_SKILLS, BASE_SKILLS_VERSION } from '@specforge/skills';
import { describe, expect, it } from 'vitest';
import {
  CheckService,
  checkFingerprint,
  resolveSkills,
  type CheckCommand,
  type CheckResultRecord,
  type CheckRunInput,
} from '../src/index.js';

const UNIT: CheckCommand = { id: 'unit', argv: ['node', 'test.js'] };
const LINT: CheckCommand = { id: 'lint', argv: ['node', 'lint.js', '--max-warnings', '0'] };

const skillWith = (checks: CheckCommand[]) =>
  resolveSkills({
    base: BASE_SKILLS,
    baseVersion: BASE_SKILLS_VERSION,
    projectFiles: [
      {
        path: '.specforge/skills/impl/SKILL.md',
        content: `---\nname: impl\ndescription: d\nartifact: implementation\nchecks: ${JSON.stringify(checks)}\n---\nRules.\n`,
      },
    ],
  }).skills.implementation;

function setup(declared: CheckCommand[] = [UNIT, LINT]) {
  let skill = skillWith(declared);
  let confirmation: { fingerprint: string; commands: CheckCommand[]; confirmedAt: string } | undefined;
  const results: CheckResultRecord[] = [];
  const inputs: CheckRunInput[] = [];
  let storyStatus = 'review';
  let space: { cwd: string } | undefined = { cwd: '/wt/US-001' };
  const service = new CheckService({
    skills: { resolve: async () => skill },
    store: {
      checkConfirmation: () => confirmation,
      confirmChecks: (_p, fingerprint, commands, confirmedAt) =>
        void (confirmation = { fingerprint, commands: [...commands], confirmedAt }),
      checkResults: (runId) => results.filter((r) => r.runId === runId),
      run: (id) =>
        id === 'run-1'
          ? { id, projectId: 'p1', storyId: 'US-001', kind: 'implement' as const, status: 'completed' as const, lastEventSeq: 7 }
          : id === 'spec-1'
            ? { id, projectId: 'p1', storyId: null, kind: 'generate' as const, status: 'completed' as const, lastEventSeq: 0 }
            : undefined,
    },
    runner: {
      run: async (input) => {
        inputs.push(input);
        const records = input.checks.map((c) => ({
          runId: input.runId,
          attempt: input.attempt ?? 1,
          checkId: c.id,
          argv: c.argv,
          status: 'passed' as const,
          exitCode: 0,
          measuredValue: null,
          durationMs: 5,
          outputRef: `run_event:${input.nextSeq()}`,
          createdAt: 'now',
        }));
        results.push(...records);
        return records;
      },
    },
    space: async () => space,
    storyStatus: () => storyStatus,
    env: async () => ({ env: { PATH: '/bin', ANTHROPIC_API_KEY: 'sk-ant-secret-value-1234' }, secrets: ['sk-ant-secret-value-1234'] }),
    now: () => '2026-11-30T12:00:00.000Z',
  });
  return {
    service,
    inputs,
    results,
    setSkill: (checks: CheckCommand[]) => (skill = skillWith(checks)),
    setStory: (s: string) => (storyStatus = s),
    dropSpace: () => (space = undefined),
  };
}

describe('US-124 AC-1: unconfirmed or changed commands are listed with their exact argument lists', () => {
  it('reports the declared commands, their fingerprint and whether they are confirmed or changed', async () => {
    const s = setup();
    expect(await s.service.pending('p1')).toEqual({
      checks: [UNIT, LINT],
      fingerprint: checkFingerprint([UNIT, LINT]),
      state: 'unconfirmed',
      confirmedAt: null,
    });
    s.setSkill([]);
    expect(await s.service.pending('p1')).toMatchObject({ checks: [], state: 'none' });
  });
});

describe('US-124 AC-2/AC-4: confirming stores the fingerprint; a changed command needs a new confirmation', () => {
  it('confirms the shown list and becomes unconfirmed again when a command changes', async () => {
    const s = setup();
    const { fingerprint } = await s.service.pending('p1');
    expect(await s.service.confirm('p1', fingerprint)).toEqual({ ok: true });
    expect(await s.service.pending('p1')).toMatchObject({ state: 'confirmed', confirmedAt: '2026-11-30T12:00:00.000Z' });

    s.setSkill([UNIT, { ...LINT, argv: ['node', 'lint.js'] }]);
    expect(await s.service.pending('p1')).toMatchObject({ state: 'changed' });
    expect(await s.service.confirm('p1', fingerprint)).toEqual({ ok: false, error: expect.stringMatching(/changed/) });
  });
});

describe('US-124 AC-3: Confirm and run checks for a run in Review', () => {
  it('runs the confirmed checks in the same execution space with attempt + 1 and without provider secrets', async () => {
    const s = setup();
    await s.service.confirm('p1', (await s.service.pending('p1')).fingerprint);
    s.results.push({ ...({} as CheckResultRecord), runId: 'run-1', attempt: 1, checkId: 'unit', status: 'awaiting_confirmation' });

    const result = await s.service.runNow('run-1');
    expect(result).toEqual({
      ok: true,
      results: expect.arrayContaining([expect.objectContaining({ attempt: 2, checkId: 'unit', status: 'passed' })]),
    });
    expect(s.inputs[0]).toMatchObject({
      runId: 'run-1',
      projectId: 'p1',
      cwd: '/wt/US-001',
      env: { PATH: '/bin' },
      attempt: 2,
      checks: [UNIT, LINT],
    });
    expect(s.inputs[0]!.redact('sk-ant-secret-value-1234')).not.toContain('secret-value');
    expect(s.results.filter((r) => r.attempt === 2).map((r) => r.outputRef)).toEqual(['run_event:8', 'run_event:9']);
  });

  it('refuses unconfirmed commands, other runs, stories not in Review and missing execution spaces', async () => {
    const s = setup();
    expect(await s.service.runNow('run-1')).toEqual({ ok: false, error: expect.stringMatching(/confirm/i) });
    await s.service.confirm('p1', (await s.service.pending('p1')).fingerprint);
    expect(await s.service.runNow('spec-1')).toEqual({ ok: false, error: expect.stringMatching(/implementation/) });
    expect(await s.service.runNow('nope')).toEqual({ ok: false, error: expect.stringMatching(/Unknown run/) });
    s.setStory('done');
    expect(await s.service.runNow('run-1')).toEqual({ ok: false, error: expect.stringMatching(/Review/) });
    s.setStory('review');
    s.dropSpace();
    expect(await s.service.runNow('run-1')).toEqual({ ok: false, error: expect.stringMatching(/execution space/) });
    expect(s.inputs).toEqual([]);
  });
});
