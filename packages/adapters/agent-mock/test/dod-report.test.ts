// SPDX-License-Identifier: Apache-2.0
// US-122 AC-4: the MockAdapter scripts can report the definition of done of a request.
import type { RunRequest } from '@specforge/application';
import { describe, expect, it } from 'vitest';
import { dodItemIds, dodReport, structuredResult } from '../src/index.js';

const request = (systemAppend?: string): RunRequest => ({
  runId: 'r1',
  kind: 'implement',
  cwd: '/tmp',
  prompt: 'Implement US-001.',
  ...(systemAppend !== undefined ? { systemAppend } : {}),
  config: { env: {} },
});

const APPEND =
  '# Implementation\n\n## Definition of done\nReport the status of every item.\n- acceptance: Criteria met\n- tests: Tests pass\n\n```specforge-result\n';

describe('US-122 AC-4: DoD reports from the MockAdapter', () => {
  it('reads the item ids from the system appendix', () => {
    expect(dodItemIds(request(APPEND))).toEqual(['acceptance', 'tests']);
    expect(dodItemIds(request())).toEqual([]);
  });

  it('reports every item as met unless overridden and fences the result', () => {
    const dod = dodReport(request(APPEND), { tests: 'not_met' });
    expect(dod).toEqual([
      { id: 'acceptance', status: 'met', note: 'Done by the scripted agent.' },
      { id: 'tests', status: 'not_met', note: 'Done by the scripted agent.' },
    ]);
    expect(structuredResult({ outcome: 'success', summary: 'S', dod })).toBe(
      `Done.\n\`\`\`specforge-result\n${JSON.stringify({ outcome: 'success', summary: 'S', dod })}\n\`\`\`\n`,
    );
  });
});
