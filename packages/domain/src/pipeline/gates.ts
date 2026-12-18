// SPDX-License-Identifier: Apache-2.0
// Transition gates (US-167, FR-142, ADR-033): what follows a completed stage run. An automatic gate starts the next
// stage only after a clean stage — valid result, every executed check passed, no definition-of-done item *not met*,
// no blocking question open; a human gate waits for a person; the last stage always goes to Review, where a person
// looks at the same findings.
import type { Stage } from './pipeline.js';

/** What a completed stage run left behind. Checks waiting for confirmation were not executed and do not count. */
export interface StageRunReport {
  resultValid: boolean;
  checks: readonly { checkId: string; status: 'passed' | 'failed' | 'timed_out' | 'awaiting_confirmation' | 'error' }[];
  dod: readonly { id: string; status: 'met' | 'not_met' | 'not_applicable' | 'not_reported' }[];
  openBlockingQuestions: number;
}

export type GateDecision =
  | { kind: 'advance'; stageId: string }
  | { kind: 'await_human'; stageId: string; issues: string[] }
  | { kind: 'to_review' }
  | { kind: 'stopped'; reason: string };

const CHECK_ISSUE = { failed: 'failed', timed_out: 'timed out', error: 'could not run' } as const;

/** The findings that stop an automatic gate, in a fixed order. */
export function gateIssues(report: StageRunReport): string[] {
  const issues: string[] = [];
  if (!report.resultValid) issues.push('the stage reported no valid result');
  for (const check of report.checks) {
    if (check.status in CHECK_ISSUE) issues.push(`check ${check.checkId} ${CHECK_ISSUE[check.status as keyof typeof CHECK_ISSUE]}`);
  }
  for (const item of report.dod) if (item.status === 'not_met') issues.push(`definition-of-done item ${item.id} is not met`);
  const open = report.openBlockingQuestions;
  if (open > 0) issues.push(open === 1 ? '1 blocking question is open' : `${open} blocking questions are open`);
  return issues;
}

/** US-167 AC-1–AC-3: the transition after a completed run of `stageId` within the pass's stage list. */
export function nextTransition(stages: readonly Stage[], stageId: string, report: StageRunReport): GateDecision {
  const index = stages.findIndex((s) => s.id === stageId);
  if (index < 0) throw new Error(`The stage "${stageId}" is not in the pipeline.`);
  const next = stages[index + 1];
  if (!next) return { kind: 'to_review' };
  const issues = gateIssues(report);
  if (next.gate === 'human') return { kind: 'await_human', stageId: next.id, issues };
  if (issues.length > 0) return { kind: 'stopped', reason: `${next.name} did not start automatically: ${issues.join('; ')}.` };
  return { kind: 'advance', stageId: next.id };
}
