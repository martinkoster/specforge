// SPDX-License-Identifier: Apache-2.0
// US-151 AC-5: the MockAdapter scripts can report decisions citing the skill rules of a request.
import type { RunRequest } from '@specforge/application';
import { describe, expect, it } from 'vitest';
import { UNKNOWN_RULE_ID, decisionReport, ruleIds } from '../src/index.js';

const request = (prompt: string, systemAppend?: string): RunRequest => ({
  runId: 'r1',
  kind: 'implement',
  cwd: '/tmp',
  prompt,
  ...(systemAppend !== undefined ? { systemAppend } : {}),
  config: { env: {} },
});

const RULES =
  '# Skill\n\n## Rules\n\nCite the ids.\n\n- IMP-1: Tests first\n- IMP-2: Small steps\n\n## Definition of done\n- tests: Pass\n';

describe('US-151 AC-5: decisions from the MockAdapter', () => {
  it('reads the rule ids from the system appendix or the prompt', () => {
    expect(ruleIds(request('Implement.', RULES))).toEqual(['IMP-1', 'IMP-2']);
    expect(ruleIds(request(`Generate.\n${RULES.replace(/## Definition[\s\S]*/, '```specforge-result\n- x: y\n```')}`))).toEqual([
      'IMP-1',
      'IMP-2',
    ]);
    expect(ruleIds(request('Implement.'))).toEqual([]);
  });

  it('cites the first rule, declares a deviation and an unknown rule on request', () => {
    expect(decisionReport(request('x', RULES))).toEqual([{ text: 'Followed the skill.', rules: ['IMP-1'], rationale: expect.any(String) }]);
    const report = decisionReport(request('x', RULES), { deviate: true, unknownRule: true });
    expect(report[0]).toMatchObject({ rules: ['IMP-1'], deviation: true, deviationReason: expect.any(String) });
    expect(report[1]).toMatchObject({ rules: [UNKNOWN_RULE_ID] });
    expect(decisionReport(request('x'))[0]!.rules).toEqual([]);
  });
});
