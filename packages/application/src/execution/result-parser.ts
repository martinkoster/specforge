// SPDX-License-Identifier: Apache-2.0
// ResultParser (US-051, ADR-008, FR-036): extracts the fenced `specforge-result` JSON from the agent's final message
// and validates it; a missing or invalid block means "result unavailable" — the computed changes stay authoritative.
// Release 3: per-item definition-of-done reports (US-122, FR-129, ADR-028).
import { z } from 'zod';
import type { DodItem } from '../skills/skills.js';

export const DOD_STATUSES = ['met', 'not_met', 'not_applicable'] as const;

const RunResultSchema = z.object({
  outcome: z.enum(['success', 'partial', 'failed']),
  summary: z.string().min(1),
  tests: z
    .object({ run: z.number().int().nonnegative(), passed: z.number().int().nonnegative(), failed: z.number().int().nonnegative() })
    .optional(),
  coverage: z.number().min(0).max(100).optional(),
  changedFiles: z.array(z.string()).default([]),
  openIssues: z.array(z.string()).default([]),
  recommendations: z.array(z.object({ type: z.string(), text: z.string() })).default([]),
  /** Status of every definition-of-done item (US-122); optional for runs without a DoD. */
  dod: z.array(z.object({ id: z.string().min(1), status: z.enum(DOD_STATUSES), note: z.string().optional() })).optional(),
});

export type RunResult = z.infer<typeof RunResultSchema>;
/** Stored report of one DoD item (`run_result.dod_items`); `not_reported` when the agent omitted it. */
export interface DodItemReport {
  itemId: string;
  /** The item's text as the skill stated it when the run started (shown in the review, US-125). */
  text: string;
  status: (typeof DOD_STATUSES)[number] | 'not_reported';
  note: string | null;
}

export type ParsedResult = { available: true; result: RunResult } | { available: false; reason: string };

/** Appended to the system prompt of implementation runs. */
export const RESULT_INSTRUCTION = [
  'When you are done, end your final message with a fenced block in exactly this format:',
  '```specforge-result',
  '{"outcome": "success" | "partial" | "failed", "summary": "<what you did>", "tests": {"run": 0, "passed": 0, "failed": 0},',
  ' "coverage": <percent, optional>, "changedFiles": ["<path>"], "openIssues": ["<issue>"], "recommendations": [{"type": "<kind>", "text": "<text>"}]}',
  '```',
].join('\n');

/** The result's `dod` entry, inserted into RESULT_INSTRUCTION when the skill has a definition of done (US-122). */
export const DOD_RESULT_FIELD = '"dod": [{"id": "<item id>", "status": "met" | "not_met" | "not_applicable", "note": "<short note>"}]';

/** US-122 AC-3: one report per DoD item in skill order; missing ones are `not_reported`, unknown ids are returned. */
export function dodReports(items: readonly DodItem[], reported: RunResult['dod']): { reports: DodItemReport[]; unknown: string[] } {
  const byId = new Map((reported ?? []).map((r) => [r.id, r]));
  const known = new Set(items.map((i) => i.id));
  return {
    reports: items.map((item) => {
      const r = byId.get(item.id);
      return { itemId: item.id, text: item.text, status: r?.status ?? 'not_reported', note: r?.note?.trim() || null };
    }),
    unknown: [...byId.keys()].filter((id) => !known.has(id)),
  };
}

const BLOCK = /```specforge-result[^\n]*\n([\s\S]*?)```/g;

export function parseRunResult(finalText: string): ParsedResult {
  const blocks = [...finalText.matchAll(BLOCK)];
  const last = blocks.at(-1)?.[1];
  if (last === undefined) return { available: false, reason: 'The agent did not report a structured result.' };
  let json: unknown;
  try {
    json = JSON.parse(last);
  } catch {
    return { available: false, reason: 'The structured result is not valid JSON.' };
  }
  const parsed = RunResultSchema.safeParse(json);
  if (!parsed.success) {
    const issue = parsed.error.issues[0]!;
    return { available: false, reason: `The structured result is invalid: ${issue.path.join('.') || 'value'} — ${issue.message}` };
  }
  return { available: true, result: parsed.data };
}
