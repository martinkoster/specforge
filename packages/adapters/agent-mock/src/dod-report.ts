// SPDX-License-Identifier: Apache-2.0
// Helpers for scripted agents (US-122 AC-4): read the definition of done of a run from its system appendix and report
// it in the fenced structured result, like a real agent following the implementation skill.
import type { RunRequest } from '@specforge/application';

export type DodStatus = 'met' | 'not_met' | 'not_applicable';

/** Item ids of the "## Definition of done" section of the request's system appendix. */
export function dodItemIds(request: RunRequest): string[] {
  const append = (request.systemAppend ?? '').replace(/\r\n/g, '\n');
  const start = append.indexOf('## Definition of done\n');
  if (start < 0) return [];
  const rest = append.slice(start);
  const end = rest.indexOf('\n\n');
  const section = end < 0 ? rest : rest.slice(0, end);
  return [...section.matchAll(/^- ([^:\s]+): /gm)].map((m) => m[1]!);
}

/** One report per DoD item of the request: `met` unless `overrides` names another status. */
export function dodReport(
  request: RunRequest,
  overrides: Readonly<Record<string, DodStatus>> = {},
): { id: string; status: DodStatus; note: string }[] {
  return dodItemIds(request).map((id) => ({ id, status: overrides[id] ?? 'met', note: 'Done by the scripted agent.' }));
}

/** A final message ending with the fenced `specforge-result` block. */
export function structuredResult(result: Record<string, unknown>): string {
  return `Done.\n\`\`\`specforge-result\n${JSON.stringify(result)}\n\`\`\`\n`;
}
