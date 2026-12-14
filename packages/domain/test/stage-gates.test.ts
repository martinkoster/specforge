// SPDX-License-Identifier: Apache-2.0
import { describe, expect, it } from 'vitest';
import { gateIssues, nextTransition, type Stage, type StageRunReport } from '../src/index.js';

const stage = (id: string, gate: Stage['gate']): Stage => ({
  id,
  name: id[0]!.toUpperCase() + id.slice(1),
  skill: id,
  gate,
  writeScope: 'code',
});
const stages = [stage('design', 'human'), stage('build', 'auto'), stage('test', 'human')];
const clean: StageRunReport = { resultValid: true, checks: [], dod: [], openBlockingQuestions: 0 };

describe('US-167: transition gates (FR-142)', () => {
  it('US-167 AC-1: a clean stage before an automatic gate advances to the next stage', () => {
    expect(
      nextTransition(stages, 'design', {
        ...clean,
        checks: [{ checkId: 'lint', status: 'passed' }],
        dod: [{ id: 'tests', status: 'met' }],
      }),
    ).toEqual({
      kind: 'advance',
      stageId: 'build',
    });
  });

  it('US-167 AC-1: checks waiting for confirmation do not count; skipped or not reported DoD items do not stop', () => {
    expect(
      nextTransition(stages, 'design', {
        ...clean,
        checks: [{ checkId: 'lint', status: 'awaiting_confirmation' }],
        dod: [
          { id: 'a', status: 'not_applicable' },
          { id: 'b', status: 'not_reported' },
        ],
      }),
    ).toEqual({ kind: 'advance', stageId: 'build' });
  });

  it('US-167 AC-2: an automatic gate stops with the reasons: no valid result, failed checks, unmet DoD items, open questions', () => {
    const report: StageRunReport = {
      resultValid: false,
      checks: [
        { checkId: 'lint', status: 'failed' },
        { checkId: 'unit', status: 'timed_out' },
        { checkId: 'cov', status: 'error' },
        { checkId: 'ok', status: 'passed' },
      ],
      dod: [
        { id: 'tests', status: 'not_met' },
        { id: 'docs', status: 'met' },
      ],
      openBlockingQuestions: 2,
    };
    expect(gateIssues(report)).toEqual([
      'the stage reported no valid result',
      'check lint failed',
      'check unit timed out',
      'check cov could not run',
      'definition-of-done item tests is not met',
      '2 blocking questions are open',
    ]);
    expect(nextTransition(stages, 'design', report)).toEqual({
      kind: 'stopped',
      reason:
        'Build did not start automatically: the stage reported no valid result; check lint failed; check unit timed out; check cov could not run; definition-of-done item tests is not met; 2 blocking questions are open.',
    });
    expect(gateIssues({ ...clean, openBlockingQuestions: 1 })).toEqual(['1 blocking question is open']);
  });

  it('US-167 AC-3: a human gate waits with the issues as a hint; the last stage goes to Review', () => {
    expect(nextTransition(stages, 'build', clean)).toEqual({ kind: 'await_human', stageId: 'test', issues: [] });
    expect(nextTransition(stages, 'build', { ...clean, dod: [{ id: 'tests', status: 'not_met' }] })).toEqual({
      kind: 'await_human',
      stageId: 'test',
      issues: ['definition-of-done item tests is not met'],
    });
    // Review is a human step: the review shows unmet items and failed checks (UC-058).
    expect(nextTransition(stages, 'test', { ...clean, checks: [{ checkId: 'lint', status: 'failed' }] })).toEqual({ kind: 'to_review' });
  });

  it('US-167: an unknown stage is refused', () => {
    expect(() => nextTransition(stages, 'nope', clean)).toThrow(/nope/);
  });
});
