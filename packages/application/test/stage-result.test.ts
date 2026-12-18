// SPDX-License-Identifier: Apache-2.0
// US-166 AC-3: the plan of a planning stage is part of the structured result (FR-141).
import { describe, expect, it } from 'vitest';
import { RESULT_INSTRUCTION, parseRunResult } from '../src/index.js';

const block = (json: object) => ['Done.', '```specforge-result', JSON.stringify(json), '```'].join('\n');

describe('US-166 AC-3: the result plan', () => {
  it('a result may carry a Markdown plan; results without one stay valid', () => {
    const parsed = parseRunResult(block({ outcome: 'success', summary: 'Planned.', plan: '## Steps\n1. Add the table.' }));
    expect(parsed).toMatchObject({ available: true, result: { plan: '## Steps\n1. Add the table.' } });
    const plain = parseRunResult(block({ outcome: 'success', summary: 'Built.' }));
    expect(plain.available && plain.result.plan).toBeUndefined();
  });

  it('the result instruction names the plan field', () => {
    expect(RESULT_INSTRUCTION).toMatch(/"plan"/);
  });
});
