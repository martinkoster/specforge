// SPDX-License-Identifier: Apache-2.0
// Helpers for scripted agents (US-151 AC-5): read the skill rules of a run from its prompt and report decisions that
// cite them, like a real agent following the skill.
import type { RunRequest } from '@specforge/application';

/** The id an unknown-rule decision cites; no skill declares it. */
export const UNKNOWN_RULE_ID = 'ZZ-404';

export interface ScriptedDecision {
  text: string;
  rules: string[];
  rationale: string;
  deviation?: boolean;
  deviationReason?: string;
}

/** Rule ids of the "## Rules" section of the request (system appendix for implementation runs, else the prompt). */
export function ruleIds(request: RunRequest): string[] {
  const text = `${request.systemAppend ?? ''}\n${request.prompt}`.replace(/\r\n/g, '\n');
  const start = text.indexOf('## Rules\n');
  if (start < 0) return [];
  const rest = text.slice(start + '## Rules\n'.length);
  const end = rest.search(/\n(## |```)/);
  const section = end < 0 ? rest : rest.slice(0, end);
  return [...section.matchAll(/^- ([^:\s]+): /gm)].map((m) => m[1]!);
}

/**
 * One decision citing the first rule of the request (no rule cited when the skill has none); `deviate` declares it a
 * deviation, `unknownRule` adds a decision citing an id the skill does not declare.
 */
export function decisionReport(request: RunRequest, options: { deviate?: boolean; unknownRule?: boolean } = {}): ScriptedDecision[] {
  const first = ruleIds(request)[0];
  const decisions: ScriptedDecision[] = [
    {
      text: 'Followed the skill.',
      rules: first ? [first] : [],
      rationale: 'Decided by the scripted agent.',
      ...(options.deviate ? { deviation: true, deviationReason: 'The scripted agent was asked to deviate.' } : {}),
    },
  ];
  if (options.unknownRule)
    decisions.push({ text: 'Cited a rule the skill does not have.', rules: [UNKNOWN_RULE_ID], rationale: 'Scripted.' });
  return decisions;
}
