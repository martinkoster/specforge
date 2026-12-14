// SPDX-License-Identifier: Apache-2.0
// US-171 (FR-151, UF-28): `stories.timeline` — gathers the facts of each run of the story's pipeline pass (result,
// stage commit, skill version, decision log, questions, assumptions, DoD and checks) for `buildStageTimeline`, and
// the overall diff of the story branch.
import {
  buildStageTimeline,
  type ChangedFileStat,
  type PipelinePass,
  type QuestionRecord,
  type StageTimelineEntry,
  type TimelineRunFacts,
} from '@specforge/application';
import type { Stage } from '@specforge/domain';
import type { ExecutionStore } from '@specforge/sqlite';

export interface StoryTimelineDeps {
  store: ExecutionStore;
  /** The story's open pass, else the pass that brought it to Review. */
  pass(projectId: string, storyId: string): PipelinePass | undefined;
  /** The pinned stages of that pass with their current settings. */
  stages(projectId: string, storyId: string): Promise<Stage[]>;
  questions(runId: string): QuestionRecord[];
  /** Content hash of the stage skill in force now; undefined when it cannot be resolved. */
  skillHash(projectId: string, skill: string): Promise<string | undefined>;
  story(projectId: string, storyId: string): { status: string; stageId: string | null; subState: string | null } | undefined;
  storyChanges(projectId: string, runId: string): Promise<ChangedFileStat[]>;
  gitMode(projectId: string): boolean;
}

export interface StoryTimeline {
  passId: string | null;
  entries: StageTimelineEntry[];
  overall: { runId: string | null; files: ChangedFileStat[] };
}

const DOD_DONE = new Set(['met', 'not_applicable']);

export async function storyTimeline(deps: StoryTimelineDeps, projectId: string, storyId: string): Promise<StoryTimeline> {
  const pass = deps.pass(projectId, storyId);
  if (!pass) return { passId: null, entries: [], overall: { runId: null, files: [] } };
  const stages = await deps.stages(projectId, storyId);
  const runs = deps.store.passRuns(pass.id);
  const skillHashes = new Map<string, string | undefined>();
  for (const stage of stages) {
    if (!skillHashes.has(stage.skill)) skillHashes.set(stage.skill, await deps.skillHash(projectId, stage.skill).catch(() => undefined));
  }
  const skillOf = new Map(runs.map((r) => [r.id, stages.find((s) => s.id === r.stageId)?.skill]));

  const facts = (runId: string): TimelineRunFacts => {
    const result = deps.store.runResult(runId);
    const used = deps.store.runSkills(runId)[0];
    const current = skillHashes.get(skillOf.get(runId) ?? '');
    const decisions = deps.store.runDecisions(runId);
    const questions = deps.questions(runId).filter((q) => q.status !== 'cancelled');
    const asked = questions.filter((q) => q.blocking);
    const assumed = questions.filter((q) => !q.blocking);
    const items = result?.dodItems ?? [];
    const checks = deps.store.checkResults(runId);
    const attempt = Math.max(0, ...checks.map((c) => c.attempt));
    const latestChecks = checks.filter((c) => c.attempt === attempt);
    return {
      commit: deps.store.stageCommit(runId),
      outcome: result?.result?.outcome ?? null,
      skill: used
        ? {
            source: used.source,
            contentHash: used.contentHash,
            baseVersion: used.baseVersion,
            changed: current !== undefined && current !== used.contentHash,
          }
        : null,
      decisions: decisions.length,
      deviations: decisions.filter((d) => d.deviation).length,
      questions: asked.length,
      openQuestions: asked.filter((q) => q.status === 'open').length,
      assumptions: assumed.length,
      unconfirmedAssumptions: assumed.filter((q) => q.status === 'assumed').length,
      dodMet: items.filter((i) => DOD_DONE.has(i.status)).length + latestChecks.filter((c) => c.status === 'passed').length,
      dodTotal: items.length + latestChecks.length,
      needsCorrection: deps.store.needsCorrection(runId),
      plan: !!result?.result?.plan?.trim(),
      files: result?.computedFiles.length ?? 0,
    };
  };

  const entries = buildStageTimeline({
    stages: stages.map((s) => ({ id: s.id, name: s.name, skill: s.skill, writeScope: s.writeScope })),
    runs: runs.map((r) => ({
      runId: r.id,
      stageId: r.stageId ?? null,
      status: r.status,
      startedAt: r.startedAt,
      endedAt: r.endedAt,
      failureReason: r.failureReason,
    })),
    facts,
    story: deps.story(projectId, storyId) ?? null,
  });

  // The overall diff: in git mode every run of the pass shares the branch base (the latest has the current worktree);
  // in non-git mode the first run's snapshot is the state before the pass.
  const spaced = runs.filter((r) => deps.store.executionSpace(r.id));
  const overallRun = deps.gitMode(projectId) ? spaced.at(-1) : spaced[0];
  const files = overallRun ? await deps.storyChanges(projectId, overallRun.id).catch(() => []) : [];
  return { passId: pass.id, entries, overall: { runId: overallRun?.id ?? null, files } };
}
