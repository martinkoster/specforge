// SPDX-License-Identifier: Apache-2.0
// Usage and cost (US-109, FR-090, UC-037): runs mapped to phases and token/cost totals per phase. Pure functions; the
// values are what the agent runtime reported (missing values count as "not reported").

export type UsagePhase = 'intent' | 'requirements' | 'design' | 'stories' | 'implementation' | 'chat' | 'other';

export const USAGE_PHASES: readonly UsagePhase[] = ['intent', 'requirements', 'design', 'stories', 'implementation', 'chat', 'other'];

export interface ReportedUsage {
  inputTokens?: number;
  outputTokens?: number;
  costUsd?: number;
}

export interface UsageRun {
  kind: string;
  storyId: string | null;
  trigger: string | null;
  createdAt: string;
  usage: ReportedUsage | null;
}

export interface UsageTotal {
  costUsd: number;
  inputTokens: number;
  outputTokens: number;
  runs: number;
  /** Runs whose runtime reported no usage. */
  unreported: number;
}

const FOLDER_PHASE: Record<string, UsagePhase> = { '01': 'intent', '02': 'requirements', '03': 'design', '04': 'stories' };
const DELTA_PHASE: Record<string, UsagePhase> = { requirements: 'requirements', design: 'design', stories: 'stories' };

/** The phase a run belongs to: implementation and chat by kind, specification runs by the folder they work on. */
export function runPhase(run: Pick<UsageRun, 'kind' | 'storyId' | 'trigger'>): UsagePhase {
  if (run.kind === 'implement' || run.kind === 'correct' || run.storyId) return 'implementation';
  if (run.kind === 'chat') return 'chat';
  const trigger = run.trigger ?? '';
  // The phase folders (`01_intent` … `04_user_stories`) below whatever the specification root is (US-078).
  const folder = /(?:^|[\s/])(0[1-4])_/.exec(trigger)?.[1];
  if (folder) return FOLDER_PHASE[folder]!;
  const delta = /^FeatureDelta \S+ (\w+)/.exec(trigger)?.[1];
  if (delta && DELTA_PHASE[delta]) return DELTA_PHASE[delta];
  if (trigger.startsWith('EpicCheck')) return 'stories';
  if (/^(FeatureReview|ImpactAnalysis|CodebaseAnalysis)\b/.test(trigger)) return 'intent';
  return 'other';
}

const empty = (): UsageTotal => ({ costUsd: 0, inputTokens: 0, outputTokens: 0, runs: 0, unreported: 0 });
const round = (n: number) => Math.round(n * 1e6) / 1e6;

function add(total: UsageTotal, usage: ReportedUsage | null): void {
  total.runs += 1;
  if (!usage || (usage.costUsd === undefined && usage.inputTokens === undefined && usage.outputTokens === undefined)) {
    total.unreported += 1;
    return;
  }
  total.costUsd = round(total.costUsd + (usage.costUsd ?? 0));
  total.inputTokens += usage.inputTokens ?? 0;
  total.outputTokens += usage.outputTokens ?? 0;
}

/** Project total and per-phase totals (phases without runs are left out) of the runs created at or after `since`. */
export function usageTotals(
  runs: readonly UsageRun[],
  since: string | null,
): { total: UsageTotal; phases: (UsageTotal & { phase: UsagePhase })[] } {
  const total = empty();
  const byPhase = new Map<UsagePhase, UsageTotal>();
  for (const run of runs) {
    if (since && run.createdAt < since) continue;
    add(total, run.usage);
    const phase = runPhase(run);
    const sum = byPhase.get(phase) ?? empty();
    add(sum, run.usage);
    byPhase.set(phase, sum);
  }
  return { total, phases: USAGE_PHASES.filter((p) => byPhase.has(p)).map((phase) => ({ phase, ...byPhase.get(phase)! })) };
}
