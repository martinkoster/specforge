// SPDX-License-Identifier: Apache-2.0
import { describe, expect, it } from 'vitest';
import type { RunRequest } from '@specforge/application';
import { createTestAgent, testAgentScript } from '../src/test-agent.js';

const request = (kind: RunRequest['kind'], prompt: string): RunRequest => ({ runId: 'r', kind, cwd: '/ws', prompt, config: {} });
const writes = (steps: ReturnType<typeof testAgentScript>) =>
  steps.flatMap((s) => (s.type === 'tool' ? [(s.input as { file_path: string }).file_path] : []));

describe('US-063: scripted agent for the end-to-end suite', () => {
  it('writes the artifacts of each generation target', () => {
    expect(writes(testAgentScript(request('generate', 'Write only files inside spec/02_requirements/')))).toEqual([
      'spec/02_requirements/functional_requirements.md',
    ]);
    expect(writes(testAgentScript(request('generate', 'Write only files inside spec/03_design/')))).toEqual(['spec/03_design/design.md']);
    expect(writes(testAgentScript(request('generate', 'Write only files inside spec/04_user_stories/epics/')))).toEqual([
      'spec/04_user_stories/epics/EP-001-accounts.md',
    ]);
    expect(writes(testAgentScript(request('generate', 'Write only files inside spec/04_user_stories/')))).toEqual([
      'spec/04_user_stories/US-001-log-in.md',
      'spec/04_user_stories/US-002-log-out.md',
      'spec/04_user_stories/US-003-remember-me.md',
    ]);
    expect(testAgentScript(request('generate', 'something else'))).toEqual([{ type: 'result', text: 'Nothing to do.' }]);
  });

  it('US-078: writes below the target folder of any specification root; probe stories also write spec folders', () => {
    expect(writes(testAgentScript(request('generate', 'Write only files inside docs/spec/02_requirements/ (other writes …)')))).toEqual([
      'docs/spec/02_requirements/functional_requirements.md',
    ]);
    expect(writes(testAgentScript(request('refine', 'Edit only docs/spec/02_requirements/fr.md (other writes …)')))).toEqual([
      'docs/spec/02_requirements/functional_requirements.md',
    ]);
    expect(writes(testAgentScript(request('implement', 'Implement user story US-001: Spec probe.')))).toEqual([
      'src/us-001.ts',
      'docs/spec/probe.md',
      'spec/probe_spec.rb',
    ]);
  });

  it('implements stories with a file write; "slow" stories take longer, "hang" stories never end', () => {
    const quick = testAgentScript(request('implement', 'Implement user story US-001: Log in.'));
    expect(writes(quick)).toEqual(['src/us-001.ts']);
    expect(quick.at(-1)).toMatchObject({ type: 'result' });
    expect(testAgentScript(request('implement', 'Implement user story US-002: Log out slow.'))).toContainEqual({ type: 'delay', ms: 4000 });
    expect(testAgentScript(request('implement', 'Implement user story US-009: Endless hang.')).at(-1)).toEqual({ type: 'hang' });
  });

  it('US-122 AC-4: reports every definition-of-done item; an "unmet" story reports the first one as not met', () => {
    const withDod = (prompt: string): RunRequest => ({
      ...request('implement', prompt),
      systemAppend: '## Definition of done\nReport every item.\n- acceptance: Criteria met\n- tests: Tests pass\n',
    });
    const dodOf = (steps: ReturnType<typeof testAgentScript>) => {
      const last = steps.at(-1) as { type: 'result'; text: string };
      return (JSON.parse(/```specforge-result\n(.*)\n```/.exec(last.text)![1]!) as { dod: { id: string; status: string }[] }).dod;
    };
    expect(dodOf(testAgentScript(withDod('Implement user story US-001: Log in.'))).map((d) => d.status)).toEqual(['met', 'met']);
    expect(dodOf(testAgentScript(withDod('Implement user story US-002: Unmet goals.')))).toMatchObject([
      { id: 'acceptance', status: 'not_met' },
      { status: 'met' },
    ]);
  });

  it('US-151 AC-5: reports a decision citing the first rule; "deviate" and "unknownrule" stories vary it', () => {
    const withRules = (prompt: string): RunRequest => ({
      ...request('implement', prompt),
      systemAppend: '## Rules\n\nCite the ids.\n\n- IMP-1: Tests first\n- IMP-2: Small steps\n',
    });
    const decisionsOf = (steps: ReturnType<typeof testAgentScript>) => {
      const last = steps.at(-1) as { type: 'result'; text: string };
      return (
        JSON.parse(/```specforge-result\n(.*)\n```/.exec(last.text)![1]!) as { decisions: { rules: string[]; deviation?: boolean }[] }
      ).decisions;
    };
    expect(decisionsOf(testAgentScript(withRules('Implement user story US-001: Log in.')))).toEqual([
      expect.objectContaining({ rules: ['IMP-1'] }),
    ]);
    expect(decisionsOf(testAgentScript(withRules('Implement user story US-002: Deviate on purpose.')))[0]).toMatchObject({
      deviation: true,
    });
    expect(decisionsOf(testAgentScript(withRules('Implement user story US-003: Unknownrule check.')))).toEqual([
      expect.objectContaining({ rules: ['IMP-1'] }),
      expect.objectContaining({ rules: ['ZZ-404'] }),
    ]);
  });

  it('US-157 AC-4: "ask" raises one blocking question, "ask3" three in one batch, "assume" reports two assumptions', () => {
    const asks = (steps: ReturnType<typeof testAgentScript>) =>
      steps.filter((s): s is Extract<typeof s, { type: 'ask' }> => s.type === 'ask').map((s) => s.questions.length);
    const resultOf = (steps: ReturnType<typeof testAgentScript>) => {
      const last = steps.at(-1) as { type: 'result'; text: string };
      return JSON.parse(/```specforge-result\n(.*)\n```/.exec(last.text)![1]!) as { assumptions?: unknown[] };
    };
    const one = testAgentScript(request('implement', 'Implement user story US-001: Ask about storage.'));
    expect(asks(one)).toEqual([1]);
    expect(one.find((s) => s.type === 'ask')).toMatchObject({
      questions: [
        { text: expect.stringMatching(/\?$/), ruleIds: [], recommendedOptionId: 'a', allowOwn: true, options: [{ id: 'a' }, { id: 'b' }] },
      ],
    });
    expect(asks(testAgentScript(request('implement', 'Implement user story US-002: Ask3 about details.')))).toEqual([3]);
    expect(asks(testAgentScript(request('implement', 'Implement user story US-003: Log in.')))).toEqual([]);
    const assume = testAgentScript(request('implement', 'Implement user story US-004: Assume defaults.'));
    expect(asks(assume)).toEqual([]);
    expect(resultOf(assume).assumptions).toEqual([
      expect.objectContaining({ question: expect.any(String), chosen: expect.any(String), rationale: expect.any(String), rules: [] }),
      expect.objectContaining({ question: expect.any(String) }),
    ]);
    expect(resultOf(one).assumptions).toBeUndefined();
  });

  it('US-176: in a pipeline pass only the first stage asks and assumes; later stages just work', () => {
    const steps = (prompt: string) => testAgentScript(request('implement', prompt)).map((s) => s.type);
    expect(steps('Stage 1 of 3 (Design)\nImplement user story US-001: Ask3 assume export.')).toContain('ask');
    for (const later of ['Stage 2 of 3 (Build)', 'Stage 3 of 3 (Test)', 'Stage 12 of 12 (Ship)']) {
      const script = testAgentScript(request('implement', `${later}\nImplement user story US-001: Ask3 assume export.`));
      expect(script.map((s) => s.type)).not.toContain('ask');
      const last = script.at(-1) as { text: string };
      expect(last.text).not.toContain('assumptions');
    }
  });

  it('answers clarifications, quality checks and chat read-only', () => {
    expect(testAgentScript(request('clarify', 'x')).at(-1)).toMatchObject({ type: 'result', text: expect.stringContaining('"done":true') });
    expect(testAgentScript(request('quality_check', 'x')).at(-1)).toMatchObject({ text: expect.stringContaining('"findings":[]') });
    expect(writes(testAgentScript(request('chat', 'x')))).toEqual([]);
    expect(testAgentScript(request('connection_test', 'x'))).toEqual([{ type: 'result', text: 'PONG' }]);
    expect(createTestAgent().capabilities().requiresProvider).toBe(false);
  });
});

describe('US-065 AC-1: streaming stories for the responsiveness benchmark', () => {
  it('"stream" stories write ≥ 100 output lines per second for 16 seconds before the result', () => {
    const steps = testAgentScript(request('implement', 'Implement user story US-004: Stream logs.'));
    const lines = steps.filter((s) => s.type === 'output').length;
    const waited = steps.reduce((ms, s) => ms + (s.type === 'delay' ? s.ms : 0), 0);
    expect(lines).toBeGreaterThanOrEqual(2000);
    expect(waited).toBe(16_000);
    expect(lines / (waited / 1000)).toBeGreaterThanOrEqual(100);
    expect(steps.at(-1)).toMatchObject({ type: 'result' });
  });
});

describe('US-080: codebase analysis with the scripted agent', () => {
  it('writes the three drafts below the specification root', () => {
    const steps = testAgentScript(
      request('analyze', 'Analyse the existing codebase.\nWrite only files inside docs/spec/ (other writes are denied).'),
    );
    expect(writes(steps)).toEqual([
      'docs/spec/01_intent/intent.md',
      'docs/spec/03_design/current_state.md',
      'docs/spec/02_requirements/current_requirements.md',
    ]);
    expect(steps.some((s) => s.type === 'sneakWrite')).toBe(false);
  });

  it('the "intrude" variant also tries a source write and writes one file around the relay', () => {
    const steps = testAgentScript(
      request(
        'analyze',
        'Analyse.\n\nLimit the analysis to these folders: intrude.\nWrite only files inside spec/ (other writes are denied).',
      ),
    );
    expect(writes(steps)).toContain('src/intruder.ts');
    expect(steps).toContainEqual(expect.objectContaining({ type: 'sneakWrite', file_path: 'README.md' }));
  });
});

describe('US-089: delta generation with the scripted agent', () => {
  it('adds a new element, modifies and deprecates scoped elements with Edit; the design delta adds an ADR', () => {
    const req = testAgentScript(
      request(
        'generate',
        'Generate the delta requirements for the feature intent spec/01_intent/FI-001-x.md (FI-001).\n- FR-034 "Task details" (spec/02_requirements/fr.md): r\n- FR-020 "Export" (spec/02_requirements/fr.md): r\nNext free IDs: FR-118, NFR-004, CON-002.\nWrite only files inside spec/02_requirements/ (other writes are denied).',
      ),
    );
    const edits = req.filter((s) => s.type === 'tool').map((s) => (s as { input: { new_string: string } }).input.new_string);
    expect(edits[0]).toContain('### FR-118: Comment on tasks\n**Feature**: FI-001');
    expect(edits[0]).toContain('### FR-034: Task details\nChanged by FI-001');
    expect(edits[1]).toBe('### FR-020: [DEPRECATED] Export — replaced by FI-001');
    const design = testAgentScript(
      request(
        'generate',
        'Generate the delta design for the feature intent spec/01_intent/FI-001-x.md (FI-001).\nNext free IDs: UC-005, ADR-010.\nWrite only files inside spec/03_design/ (other writes are denied).',
      ),
    );
    expect(writes(design)).toEqual(['spec/03_design/adr-fi-001.md']);
  });
});

describe('US-088: impact analysis with the scripted agent', () => {
  it('streams the FR-106 example items found in the element index', () => {
    const steps = testAgentScript(
      request(
        'impact',
        'Specification elements and stories:\n- UC-010: Task data model\n- EP-002: Task management\n- US-008: Task detail view (done)\n',
      ),
    );
    const lines = steps
      .filter((s) => s.type === 'output' && s.text.startsWith('IMPACT '))
      .map((s) => JSON.parse((s as { text: string }).text.slice(7)));
    expect(lines.map((l: { targetRef: string }) => l.targetRef)).toEqual(['UC-010', 'EP-002', 'US-008']);
    expect(testAgentScript(request('impact', 'nothing')).filter((s) => s.type === 'output')).toHaveLength(1);
  });
});

describe('US-083: feature review with the scripted agent', () => {
  const result = (steps: ReturnType<typeof testAgentScript>) =>
    JSON.parse(/```specforge-result\n([\s\S]*?)```/.exec((steps.at(-1) as { text: string }).text)![1]!) as {
      title: string;
      questions: unknown[];
      done: boolean;
      covered: { ref: string } | null;
      draft: { assumptions: string[] };
    };

  it('enhances the FR-103 example, asks about the formatting and records the answer in the second round', () => {
    const first = result(testAgentScript(request('feature_review', 'Review this feature idea.\nIdea: Users can comment on tasks\n')));
    expect(first).toMatchObject({ title: 'Task comments', done: false, covered: null });
    expect(first.questions).toHaveLength(1);
    const second = result(
      testAgentScript(request('feature_review', 'The product owner answered:\n- Which formatting may comments use? → Markdown\n')),
    );
    expect(second).toMatchObject({ done: true, questions: [], draft: { assumptions: ['Comments use Markdown'] } });
  });

  it('reports an idea mentioning "duplicate" as covered by the first feature intent', () => {
    const r = result(testAgentScript(request('feature_review', 'Idea: duplicate of comments\nFeature intents:\n- FI-001: Comments\n')));
    expect(r.covered).toEqual({ ref: 'FI-001', text: 'Already covered.' });
  });
});

describe('US-136: Release 3 journeys with the scripted agent', () => {
  const content = (steps: ReturnType<typeof testAgentScript>, path: string) =>
    steps.flatMap((s) =>
      s.type === 'tool' && (s.input as { file_path: string }).file_path === path ? [(s.input as { content: string }).content] : [],
    )[0] ?? '';

  it('AC-1: a fix run adds the sections the validation reported missing to every story', () => {
    const first = testAgentScript(request('generate', 'Write only files inside spec/04_user_stories/'));
    expect(content(first, 'spec/04_user_stories/US-001-log-in.md')).not.toContain('## Notes');
    const fix = testAgentScript(
      request(
        'generate',
        'Write only files inside spec/04_user_stories/\n\nThe files you produced have validation issues. Fix them:\n' +
          '- spec/04_user_stories/US-001-log-in.md: US-001 has no "## Notes" section (stories skill).\n' +
          '- spec/04_user_stories/US-002-log-out.md: US-002 has no "## Risks" section (stories skill).',
      ),
    );
    // Edits without a status line (a full rewrite of an existing story file is denied by the built-in rules).
    const edits = fix.flatMap((s) => (s.type === 'tool' && s.toolName === 'Edit' ? [s.input as Record<string, string>] : []));
    expect(edits.map((e) => e.file_path)).toEqual(['spec/04_user_stories/US-001-log-in.md', 'spec/04_user_stories/US-002-log-out.md']);
    expect(edits[0]).toMatchObject({ old_string: '- [ ] Log in works.\n' });
    for (const e of edits) {
      expect(e.new_string).toContain('\n## Notes\n');
      expect(e.new_string).toContain('\n## Risks\n');
      expect(e.new_string).not.toMatch(/status:/);
    }
    expect(edits[1]).toMatchObject({ old_string: '- [ ] Log out slow works.\n' });
  });

  it('AC-4: the connection test fails with the no-credit message for a key containing "no-credit"', () => {
    const connection = (key: string): RunRequest => ({
      ...request('connection_test', 'Reply with the single word OK.'),
      config: { env: { ANTHROPIC_API_KEY: key } },
    });
    expect(testAgentScript(connection('sk-ant-api03-good'))).toEqual([{ type: 'result', text: 'PONG' }]);
    expect(testAgentScript(connection('sk-ant-api03-no-credit'))).toEqual([
      { type: 'fail', reason: 'Your credit balance is too low to access the Anthropic API.' },
    ]);
  });
});
