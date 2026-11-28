// SPDX-License-Identifier: Apache-2.0
// Epic review (US-104, UC-042, UF-16, FR-100): once every story of an epic is Done, the user reviews the stories with
// their review outcomes and run summaries, the union of changed files and the epic acceptance criteria, then confirms
// the epic Done, adds follow-up stories or skips the review. The outcome lives in the epic file (FR-095); checklist and
// AI check stay in the database. US-105: the AI completeness check is a read-only `quality_check` run (target: epic).
import { deriveEpicStatus, type EpicProgress, type EpicStatus } from '@specforge/domain';
import { z } from 'zod';
import type { BoardStoryRow } from '../board/board-service.js';
import type { AgentAdapter } from '../ports/agent-adapter.js';
import type { NewRun, RunRecord, RunStatus } from '../scheduling/ports.js';
import { editFrontMatter } from '../stories/front-matter.js';
import { runAgent, type AgentRunDeps, type AgentRunStore } from './agent-run.js';
import type { EpicSummary } from './epic-service.js';
import type { StartResult } from './spec-run-service.js';

export interface EpicCriterion {
  id: string;
  text: string;
}

export interface CompletenessItem {
  /** Criterion ID (EAC-n / AC-n). */
  id: string;
  covered: boolean;
  explanation: string;
  /** Pre-filled follow-up story for a gap. */
  followUp?: { title: string; description?: string };
}

export interface AiCheckState {
  runId: string;
  status: 'running' | 'completed' | 'failed';
  items: CompletenessItem[];
  reason?: string;
}

/** DB-only review state (checklist, AI check) next to the outcome stored in the epic file. */
export interface EpicReviewState {
  checklist: string[];
  aiCheck: AiCheckState | null;
}

export interface EpicReviewView {
  epic: { id: string; title: string; goal: string; status: EpicStatus; progress: EpicProgress };
  stories: {
    storyId: string;
    title: string;
    status: BoardStoryRow['status'];
    /** The run whose changes the review shows (the story's latest run with a result). */
    runId: string | null;
    runs: number;
    corrections: number;
    summary: string | null;
  }[];
  files: { path: string; changes: { storyId: string; runId: string; change: 'A' | 'M' | 'D'; additions: number; deletions: number }[] }[];
  criteria: (EpicCriterion & { checked: boolean })[];
  outcome: 'confirmed' | 'skipped' | null;
  aiCheck: (Omit<AiCheckState, 'items'> & { items: (CompletenessItem & { text: string })[] }) | null;
}

export interface EpicReviewDeps extends Omit<AgentRunDeps, 'store'> {
  index: {
    epics(projectId: string): EpicSummary[];
    stories(projectId: string): BoardStoryRow[];
    merged?(projectId: string, storyId: string): boolean;
  };
  runs: AgentRunStore & {
    runs(projectId: string): RunRecord[];
    result(
      runId: string,
    ): { summary: string | null; files: { path: string; change: 'A' | 'M' | 'D'; additions: number; deletions: number }[] } | undefined;
    createRun(projectId: string, run: NewRun): string;
    setRunStatus(runId: string, status: RunStatus, reason?: string): void;
  };
  state: {
    get(projectId: string, epicId: string): EpicReviewState | undefined;
    save(projectId: string, epicId: string, state: EpicReviewState): void;
  };
  files(projectId: string): {
    read(path: string): Promise<{ content: string; hash: string } | undefined>;
    writeAtomic(path: string, content: string, options: { expectedHash: string | null }): Promise<string>;
  };
  reindex(projectId: string, path: string): Promise<unknown>;
  /** Folder of the story files (`specLayout(root).folders.stories`). */
  storiesFolder(projectId: string): string;
  adapter: AgentAdapter | undefined;
  workspace(projectId: string): { root: string; nonGit: boolean };
  aiDisabledReason?(): string | null;
  /** The epic's review changed (decision, follow-up story, AI check). */
  onChanged?(projectId: string, epicId: string): void;
}

const CRITERION = /^\s*-\s+(?:\[[ xX]\]\s*)?(.*)$/;
const EAC_ID = /^((?:EAC|AC)-\d+)[:.]?\s+(.*)$/;

/** The checklist of the epic's "acceptance criteria" section; items without an ID get `AC-n` by position. */
export function epicCriteria(content: string): EpicCriterion[] {
  const criteria: EpicCriterion[] = [];
  let inSection = false;
  for (const line of content.split('\n')) {
    if (/^#{1,6}\s/.test(line)) {
      inSection = /acceptance criteria/i.test(line);
      continue;
    }
    const item = inSection ? CRITERION.exec(line) : null;
    const text = item?.[1]?.trim();
    if (!text) continue;
    const withId = EAC_ID.exec(text);
    criteria.push(withId ? { id: withId[1]!, text: withId[2]!.trim() } : { id: `AC-${criteria.length + 1}`, text });
  }
  return criteria;
}

function sectionText(content: string, heading: RegExp): string {
  const lines = content.split('\n');
  const start = lines.findIndex((l) => /^#{1,6}\s/.test(l) && heading.test(l));
  if (start < 0) return '';
  const end = lines.findIndex((l, i) => i > start && /^#{1,6}\s/.test(l));
  return lines
    .slice(start + 1, end < 0 ? undefined : end)
    .join('\n')
    .trim();
}

const CompletenessSchema = z.object({
  criteria: z.array(
    z.object({
      id: z.string().min(1),
      covered: z.boolean(),
      explanation: z.string().default(''),
      followUp: z.object({ title: z.string().min(1), description: z.string().optional() }).optional(),
    }),
  ),
});

/** Criteria of the last fenced specforge-result block; null if missing or invalid. */
export function parseCompleteness(resultText: string): CompletenessItem[] | null {
  const last = [...resultText.matchAll(/```specforge-result\s*\n([\s\S]*?)```/g)].at(-1)?.[1];
  if (!last) return null;
  try {
    const parsed = CompletenessSchema.safeParse(JSON.parse(last));
    if (!parsed.success) return null;
    return parsed.data.criteria.map((c) => ({
      id: c.id,
      covered: c.covered,
      explanation: c.explanation,
      ...(c.followUp
        ? { followUp: { title: c.followUp.title, ...(c.followUp.description ? { description: c.followUp.description } : {}) } }
        : {}),
    }));
  } catch {
    return null;
  }
}

const slug = (title: string) =>
  title
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s-]/gu, '')
    .trim()
    .replace(/\s+/g, '-')
    .slice(0, 40);

const EMPTY: EpicReviewState = { checklist: [], aiCheck: null };

export class EpicReviewService {
  private readonly active = new Set<Promise<void>>();

  constructor(private readonly deps: EpicReviewDeps) {}

  /** Epics whose stories are all Done and whose review is still open (pending decision, next step; AC-1). */
  awaitingReview(projectId: string): { epicId: string; title: string }[] {
    const stories = this.deps.index.stories(projectId);
    return this.deps.index
      .epics(projectId)
      .filter((e) => this.status(projectId, stories, e).status === 'ready_for_review')
      .map((e) => ({ epicId: e.id, title: e.title }));
  }

  async get(projectId: string, epicId: string): Promise<EpicReviewView> {
    const epic = this.epic(projectId, epicId);
    const content = (await this.deps.files(projectId).read(epic.path))?.content ?? '';
    const all = this.deps.index.stories(projectId);
    const members = all.filter((s) => s.epicId === epicId).sort((a, b) => a.storyId.localeCompare(b.storyId));
    const runs = this.deps.runs.runs(projectId);
    const files = new Map<string, EpicReviewView['files'][number]['changes']>();
    const stories = members.map((s) => {
      const own = runs.filter((r) => r.storyId === s.storyId).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
      const latest = [...own].reverse().find((r) => this.deps.runs.result(r.id));
      const result = latest ? this.deps.runs.result(latest.id) : undefined;
      for (const f of result?.files ?? []) {
        files.set(f.path, [
          ...(files.get(f.path) ?? []),
          { storyId: s.storyId, runId: latest!.id, change: f.change, additions: f.additions, deletions: f.deletions },
        ]);
      }
      return {
        storyId: s.storyId,
        title: s.title,
        status: s.status,
        runId: latest?.id ?? null,
        runs: own.length,
        corrections: own.filter((r) => r.startKind === 'correct').length,
        summary: result?.summary ?? null,
      };
    });
    const state = this.deps.state.get(projectId, epicId) ?? EMPTY;
    const criteria = epicCriteria(content);
    const checked = new Set(state.checklist);
    const textOf = new Map(criteria.map((c) => [c.id, c.text]));
    const outcome = epic.reviewOutcome === 'confirmed' || epic.reviewOutcome === 'skipped' ? epic.reviewOutcome : null;
    return {
      epic: { id: epic.id, title: epic.title, goal: sectionText(content, /\bgoal\b/i), ...this.status(projectId, all, epic) },
      stories,
      files: [...files].sort(([a], [b]) => a.localeCompare(b)).map(([path, changes]) => ({ path, changes })),
      criteria: criteria.map((c) => ({ ...c, checked: checked.has(c.id) })),
      outcome,
      aiCheck: state.aiCheck
        ? { ...state.aiCheck, items: state.aiCheck.items.map((i) => ({ ...i, text: textOf.get(i.id) ?? i.id })) }
        : null,
    };
  }

  /** *Confirm epic Done* (AC-3): outcome `confirmed` in the epic file; the ticked checklist is kept with the decision. */
  async confirm(projectId: string, epicId: string, checklist: readonly string[]): Promise<void> {
    await this.decide(projectId, epicId, 'confirmed', [...checklist]);
  }

  /** *Skip review* (AC-3): the epic becomes Done with outcome `skipped`. */
  async skip(projectId: string, epicId: string): Promise<void> {
    await this.decide(projectId, epicId, 'skipped', []);
  }

  /**
   * *Add follow-up story* (AC-3, US-105 gaps): a new Backlog/Draft story in the epic; the epic is In progress again and a
   * stored review outcome is cleared (FR-095).
   */
  async addFollowUp(
    projectId: string,
    epicId: string,
    draft: { title: string; description?: string },
  ): Promise<{ storyId: string; path: string }> {
    const epic = this.epic(projectId, epicId);
    const title = draft.title.trim().replace(/\s+/g, ' ');
    if (!title) throw new Error('A follow-up story needs a title.');
    const numbers = this.deps.index.stories(projectId).map((s) => Number(/^US-(\d+)$/.exec(s.storyId)?.[1] ?? 0));
    const storyId = `US-${String(Math.max(0, ...numbers) + 1).padStart(3, '0')}`;
    const path = `${this.deps.storiesFolder(projectId)}/${storyId}-${slug(title) || 'story'}.md`;
    const content = [
      '---',
      'kind: story',
      `id: ${storyId}`,
      `title: ${title}`,
      'status: backlog',
      'approval: draft',
      `epic: ${epicId}`,
      '---',
      `# ${storyId}: ${title}`,
      '',
      '## Description',
      draft.description?.trim() || `Follow-up of the epic review of ${epicId}.`,
      '',
      '## Acceptance criteria',
      '- [ ] ',
      '',
    ].join('\n');
    const files = this.deps.files(projectId);
    await files.writeAtomic(path, content, { expectedHash: null });
    await this.deps.reindex(projectId, path);
    if (epic.reviewOutcome) await this.editEpic(projectId, epic.path, (doc) => doc.delete('epic_review'));
    this.deps.state.save(projectId, epicId, { ...(this.deps.state.get(projectId, epicId) ?? EMPTY), checklist: [] });
    this.deps.onChanged?.(projectId, epicId);
    return { storyId, path };
  }

  /** US-105: read-only `quality_check` run with the epic criteria and the combined changes. */
  async aiCheck(projectId: string, epicId: string): Promise<StartResult> {
    const { deps } = this;
    const disabled = deps.aiDisabledReason?.() ?? null;
    if (disabled) return { ok: false, reason: disabled };
    const adapter = deps.adapter;
    if (!adapter) return { ok: false, reason: 'No agent adapter is available to run the check.' };
    const view = await this.get(projectId, epicId);
    const runId = deps.runs.createRun(projectId, { storyId: null, kind: 'quality_check', startKind: null, trigger: `EpicCheck ${epicId}` });
    deps.runs.setRunStatus(runId, 'running');
    const save = (aiCheck: AiCheckState) =>
      deps.state.save(projectId, epicId, { ...(deps.state.get(projectId, epicId) ?? EMPTY), aiCheck });
    save({ runId, status: 'running', items: [] });
    deps.onChanged?.(projectId, epicId);
    const prompt = [
      `Epic completeness check for ${epicId} ${view.epic.title}. Do not change any file.`,
      `Evaluate whether the combined changes of the epic's stories cover each epic acceptance criterion.`,
      '',
      'Epic acceptance criteria:',
      ...view.criteria.map((c) => `- ${c.id}: ${c.text}`),
      '',
      'Stories:',
      ...view.stories.map((s) => `- ${s.storyId} ${s.title}: ${s.summary ?? 'no summary'}`),
      '',
      'Changed files:',
      ...view.files.map(
        (f) => `- ${f.path} (${[...new Set(f.changes.map((c) => c.change))].join('/')}, ${f.changes.map((c) => c.storyId).join(', ')})`,
      ),
      '',
      'Report every criterion in a final fenced block (followUp only for gaps):',
      '```specforge-result',
      '{"criteria":[{"id":"EAC-1","covered":true,"explanation":"…","followUp":{"title":"…","description":"…"}}]}',
      '```',
    ].join('\n');
    const space = deps.workspace(projectId);
    const run = runAgent(
      adapter,
      { ...deps, store: deps.runs },
      {
        runId,
        projectId,
        kind: 'quality_check',
        cwd: space.root,
        nonGit: space.nonGit,
        prompt,
        readOnly: true,
      },
    );
    const done: Promise<void> = run.done
      .then((outcome) => {
        if (outcome.status !== 'completed') {
          const reason = outcome.status === 'failed' ? outcome.reason : 'The check was cancelled.';
          deps.runs.setRunStatus(
            runId,
            outcome.status === 'failed' ? 'failed' : 'cancelled',
            outcome.status === 'failed' ? reason : undefined,
          );
          save({ runId, status: 'failed', items: [], reason });
          return;
        }
        const items = parseCompleteness(outcome.resultText);
        if (!items) {
          deps.runs.setRunStatus(runId, 'completed_no_result', 'The check returned no valid result block.');
          save({ runId, status: 'failed', items: [], reason: 'The check returned no valid result block.' });
          return;
        }
        save({ runId, status: 'completed', items });
        deps.runs.setRunStatus(runId, 'completed');
      })
      .finally(() => {
        this.active.delete(done);
        deps.onChanged?.(projectId, epicId);
      });
    this.active.add(done);
    return { ok: true, runId };
  }

  /** Resolves once all running AI checks ended (tests, shutdown). */
  async settled(): Promise<void> {
    await Promise.allSettled([...this.active]);
  }

  private async decide(projectId: string, epicId: string, outcome: 'confirmed' | 'skipped', checklist: string[]): Promise<void> {
    const epic = this.epic(projectId, epicId);
    const { status } = this.status(projectId, this.deps.index.stories(projectId), epic);
    if (status !== 'ready_for_review') throw new Error(`${epicId} is not ready for its epic review (${status.replaceAll('_', ' ')}).`);
    await this.editEpic(projectId, epic.path, (doc) => doc.set('epic_review', { outcome, decided_at: this.deps.now() }));
    this.deps.state.save(projectId, epicId, { ...(this.deps.state.get(projectId, epicId) ?? EMPTY), checklist });
    this.deps.onChanged?.(projectId, epicId);
  }

  private status(projectId: string, stories: readonly BoardStoryRow[], epic: EpicSummary) {
    return deriveEpicStatus(
      stories
        .filter((s) => s.epicId === epic.id)
        .map((s) => ({ status: s.status, size: s.size, merged: this.deps.index.merged?.(projectId, s.storyId) ?? false })),
      epic.reviewOutcome ?? null,
    );
  }

  private epic(projectId: string, epicId: string): EpicSummary {
    const epic = this.deps.index.epics(projectId).find((e) => e.id === epicId);
    if (!epic) throw new Error(`Unknown epic ${epicId}.`);
    return epic;
  }

  private async editEpic(projectId: string, path: string, mutate: Parameters<typeof editFrontMatter>[1]): Promise<void> {
    const files = this.deps.files(projectId);
    const file = await files.read(path);
    if (!file) throw new Error(`${path} does not exist.`);
    await files.writeAtomic(path, editFrontMatter(file.content, mutate), { expectedHash: file.hash });
    await this.deps.reindex(projectId, path);
  }
}
