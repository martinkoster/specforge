// SPDX-License-Identifier: Apache-2.0
// ResultParser (US-051, ADR-008, FR-036): extracts the fenced `specforge-result` JSON from the agent's final message
// and validates it; a missing or invalid block means "result unavailable" — the computed changes stay authoritative.
// Release 3: per-item definition-of-done reports (US-122, FR-129, ADR-028).
// Release 4: decisions with the skill rules they cite (US-151, FR-150, ADR-035) and assumptions — the agent's answers to
// non-blocking questions (US-161, FR-148), in the result and as live `specforge-assumption:` lines.
import { z } from 'zod';
import type { QuestionAnswer, QuestionAsk } from '../ports/agent-adapter.js';
import type { DodItem, SkillRule } from '../skills/skills.js';

export const DOD_STATUSES = ['met', 'not_met', 'not_applicable'] as const;

/** One decision of a run: what was decided, the cited rule ids, why, and a declared deviation (US-151). */
const DecisionSchema = z.object({
  text: z.string().trim().min(1),
  rules: z.array(z.string().trim().min(1)).default([]),
  rationale: z.string().trim().default(''),
  deviation: z.boolean().default(false),
  deviationReason: z.string().optional(),
});
export type ReportedDecision = z.infer<typeof DecisionSchema>;

/** One assumption: a non-blocking question the agent answered itself (US-161, FR-148). */
const AssumptionSchema = z.object({
  question: z.string().trim().min(1),
  chosen: z.string().trim().min(1),
  rationale: z.string().trim().default(''),
  rules: z.array(z.string().trim().min(1)).default([]),
});
export type ReportedAssumption = z.infer<typeof AssumptionSchema>;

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
  /** Decisions citing skill rules (US-151); optional, so results of earlier runs stay valid. */
  decisions: z.array(DecisionSchema).optional(),
  /** Non-blocking questions the agent answered itself (US-161); optional. */
  assumptions: z.array(AssumptionSchema).optional(),
  /** The plan of a planning stage in Markdown (US-166, FR-141); optional. */
  plan: z.string().optional(),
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

/** The result's `decisions` entry, requested from every skill-driven run (US-151 AC-4). */
export const DECISIONS_RESULT_FIELD =
  '"decisions": [{"text": "<what you decided>", "rules": ["<rule id>"], "rationale": "<why>", "deviation": false, "deviationReason": "<only with deviation true>"}]';

/** How to report decisions: cite the rule ids, declare deviations. */
export const DECISIONS_INSTRUCTION =
  'Report your significant decisions in the "decisions" list, each citing the ids of the skill rules it follows; ' +
  'set "deviation": true with a "deviationReason" when you deviate from a cited rule.';

/** Prefix of a live assumption line in the agent's output (US-161 AC-1): `specforge-assumption: {json}`. */
export const ASSUMPTION_LINE_PREFIX = 'specforge-assumption:';

/** The result's `assumptions` entry. */
export const ASSUMPTIONS_RESULT_FIELD =
  '"assumptions": [{"question": "<what you decided yourself>", "chosen": "<the option you took>", "rationale": "<why>", "rules": ["<rule id>"]}]';

/** How to report non-blocking decisions: continue with the recommendation, report it live and in the result. */
export const ASSUMPTIONS_INSTRUCTION =
  'For a minor question that should not stop the run, take your recommended option and continue; report it in the ' +
  `"assumptions" list and, to show it at once, print it on its own line as ${ASSUMPTION_LINE_PREFIX} ` +
  '{"question": "…", "chosen": "…", "rationale": "…", "rules": ["…"]}.';

/** Assumptions printed as live lines in an output chunk; invalid lines are ignored. */
export function parseAssumptionLines(text: string): ReportedAssumption[] {
  const found: ReportedAssumption[] = [];
  for (const raw of text.split('\n')) {
    const line = raw.trim();
    if (!line.startsWith(ASSUMPTION_LINE_PREFIX)) continue;
    try {
      const parsed = AssumptionSchema.safeParse(JSON.parse(line.slice(ASSUMPTION_LINE_PREFIX.length)));
      if (parsed.success) found.push(parsed.data);
    } catch {
      // Not JSON: an ordinary output line.
    }
  }
  return found;
}

/** Appended to the system prompt of implementation runs. */
export const RESULT_INSTRUCTION = [
  'When you are done, end your final message with a fenced block in exactly this format:',
  '```specforge-result',
  '{"outcome": "success" | "partial" | "failed", "summary": "<what you did>", "tests": {"run": 0, "passed": 0, "failed": 0},',
  ' "coverage": <percent, optional>, "changedFiles": ["<path>"], "openIssues": ["<issue>"], "recommendations": [{"type": "<kind>", "text": "<text>"}],',
  ' "plan": "<Markdown plan, only when your skill asks for one>",',
  ` ${DECISIONS_RESULT_FIELD},`,
  ` ${ASSUMPTIONS_RESULT_FIELD}}`,
  '```',
  DECISIONS_INSTRUCTION,
  ASSUMPTIONS_INSTRUCTION,
].join('\n');

/** Stored decision (`run_decision`, US-151): the cited ids and those not in the run's rule snapshot. */
export interface RunDecisionRecord {
  seq: number;
  text: string;
  ruleIds: string[];
  unknownRuleIds: string[];
  rationale: string;
  deviation: boolean;
  deviationReason: string | null;
}

/** US-151 AC-2: validates the cited ids against the rules of the run's skill version; returns log lines for unknown ids. */
export function decisionRecords(
  decisions: readonly ReportedDecision[],
  rules: readonly Pick<SkillRule, 'id'>[],
): { records: RunDecisionRecord[]; unknown: string[] } {
  const known = new Set(rules.map((r) => r.id));
  const unknown: string[] = [];
  const records = decisions.map((d, i) => {
    const ruleIds = [...new Set(d.rules)];
    const unknownRuleIds = ruleIds.filter((id) => !known.has(id));
    for (const id of unknownRuleIds) unknown.push(`Decision ${i + 1} cites unknown rule ${id}.`);
    return {
      seq: i + 1,
      text: d.text,
      ruleIds,
      unknownRuleIds,
      rationale: d.rationale,
      deviation: d.deviation,
      deviationReason: d.deviationReason?.trim() || null,
    };
  });
  return { records, unknown };
}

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

const DecisionsOnly = z.object({ decisions: z.array(DecisionSchema).default([]) });

/**
 * The decisions of the last `specforge-result` block of runs whose result has another shape (specification runs, quality
 * checks); `invalid` says why a present list was rejected.
 */
export function parseDecisions(finalText: string): { decisions: ReportedDecision[]; invalid: string | null } {
  const last = [...finalText.matchAll(BLOCK)].at(-1)?.[1];
  if (last === undefined) return { decisions: [], invalid: null };
  let json: unknown;
  try {
    json = JSON.parse(last);
  } catch {
    return { decisions: [], invalid: null };
  }
  const parsed = DecisionsOnly.safeParse(json);
  if (parsed.success) return { decisions: parsed.data.decisions, invalid: null };
  const issue = parsed.error.issues[0]!;
  return { decisions: [], invalid: `The reported decisions are invalid: ${issue.path.join('.')} — ${issue.message}` };
}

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

// US-157 (ADR-034): adapters without a question tool end their turn with a `specforge-question` block; SpecForge asks
// the user and resumes the session with the answers.
const QUESTION_BLOCK = /```specforge-question[^\n]*\n([\s\S]*?)```/g;

const QuestionBlockSchema = z.object({
  questions: z
    .array(
      z.object({
        text: z.string().min(1),
        why: z.string().optional(),
        rules: z.array(z.string()).default([]),
        options: z
          .array(z.object({ id: z.string().min(1).optional(), label: z.string().min(1), tradeoffs: z.string().optional() }))
          .default([]),
        recommended: z.string().optional(),
        allowOwn: z.boolean().default(true),
      }),
    )
    .min(1),
});

/** How an agent without a question tool asks a blocking question. */
export const QUESTION_BLOCK_INSTRUCTION =
  'If you need a decision from the user before you can continue, end your turn with a fenced block\n' +
  '```specforge-question\n' +
  '{"questions": [{"text": "<question>", "why": "<why it matters>", "rules": ["<rule id>"], "options": [{"id": "a", "label": "<option>", "tradeoffs": "<trade-offs>"}], "recommended": "a", "allowOwn": true}]}\n' +
  '```\n' +
  'and nothing after it; SpecForge resumes your session with the answers.';

/** The questions of the last `specforge-question` block; null without a block, `invalid` for one that cannot be used. */
export function parseQuestionBlock(finalText: string): { ask: QuestionAsk } | { invalid: string } | null {
  const last = [...finalText.matchAll(QUESTION_BLOCK)].at(-1)?.[1];
  if (last === undefined) return null;
  let json: unknown;
  try {
    json = JSON.parse(last);
  } catch {
    return { invalid: 'The question block is invalid: not valid JSON.' };
  }
  const parsed = QuestionBlockSchema.safeParse(json);
  if (!parsed.success) {
    const issue = parsed.error.issues[0]!;
    return { invalid: `The question block is invalid: ${issue.path.join('.') || 'value'} — ${issue.message}` };
  }
  return {
    ask: {
      questions: parsed.data.questions.map((q) => {
        const options = q.options.map((o, i) => ({
          id: o.id ?? String(i + 1),
          label: o.label,
          ...(o.tradeoffs ? { tradeoffs: o.tradeoffs } : {}),
        }));
        const recommended = options.find((o) => o.id === q.recommended)?.id ?? options[0]?.id ?? null;
        return {
          text: q.text,
          ...(q.why ? { why: q.why } : {}),
          ruleIds: q.rules,
          options,
          recommendedOptionId: recommended,
          allowOwn: q.allowOwn || options.length === 0,
        };
      }),
    },
  };
}

/** The prompt that resumes the agent's session after a question block. */
export function questionAnswersPrompt(ask: QuestionAsk, answers: readonly QuestionAnswer[]): string {
  const lines = ['Answers to your questions:'];
  ask.questions.forEach((q, i) => lines.push(`${i + 1}. ${q.text}`, `   Answer: ${answers[i]?.text ?? '(no answer)'}`));
  return [...lines, '', 'Continue the task with these answers.'].join('\n');
}
