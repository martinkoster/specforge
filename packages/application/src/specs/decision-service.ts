// SPDX-License-Identifier: Apache-2.0
// Decision review (US-111/US-112, FR-083, UC-033, UF-11): open items from the artifacts (open questions, assumptions,
// proposed ADRs) plus open agent recommendations, stored as `decision_item`; a read-only `decision_options` run proposes
// options where none exist; the user decides one item at a time (option, own answer or defer) and *Apply* writes the
// decisions back with today's date — ADR status → Accepted/Rejected, questions and assumptions → a decision table —
// and the changed artifacts become Draft.
import { extractDecisionItems, type DecisionItemType } from '@specforge/domain';
import { z } from 'zod';
import type { AgentAdapter } from '../ports/agent-adapter.js';
import type { NewRun, RunStatus } from '../scheduling/ports.js';
import { editFrontMatter } from '../stories/front-matter.js';
import { runAgent, type AgentRunDeps, type AgentRunStore } from './agent-run.js';
import type { StartResult } from './spec-run-service.js';

export interface DecisionOption {
  label: string;
  description: string;
  recommended: boolean;
}

export interface DecisionItem {
  id: string;
  projectId: string;
  type: DecisionItemType;
  sourceRef: string;
  title: string;
  context: string;
  options: DecisionOption[];
  state: 'open' | 'decided' | 'deferred' | 'applied';
  /** The chosen option's label or the user's own answer. */
  decision: string | null;
  decidedAt: string | null;
  optionsRunId: string | null;
}

export type DecisionChoice = { option?: string; answer?: string; defer?: boolean };

export interface DecisionDeps extends Omit<AgentRunDeps, 'store'> {
  store: {
    list(projectId: string): DecisionItem[];
    get(id: string): DecisionItem | undefined;
    save(item: DecisionItem): void;
    remove(id: string): void;
  };
  /** Specification artifacts to scan (intent, requirements, design). */
  artifacts(projectId: string): Promise<{ path: string; content: string }[]>;
  recommendations(projectId: string): { id: string; text: string }[];
  resolveRecommendation(id: string, state: 'accepted' | 'dismissed'): void;
  files(projectId: string): {
    read(path: string): Promise<{ content: string; hash: string } | undefined>;
    writeAtomic(path: string, content: string, options: { expectedHash: string | null }): Promise<string>;
  };
  reindex(projectId: string, path: string): Promise<unknown>;
  runs: AgentRunStore & {
    createRun(projectId: string, run: NewRun): string;
    setRunStatus(runId: string, status: RunStatus, reason?: string): void;
  };
  adapter: AgentAdapter | undefined;
  workspace(projectId: string): { root: string; nonGit: boolean };
  aiDisabledReason?(): string | null;
  newId(): string;
  onChanged?(projectId: string): void;
}

const DEFAULT_OPTIONS: Partial<Record<DecisionItemType, DecisionOption[]>> = {
  adr: [
    { label: 'Accept', description: "The ADR becomes Accepted with today's date.", recommended: true },
    { label: 'Reject', description: "The ADR becomes Rejected with today's date.", recommended: false },
  ],
  assumption: [
    { label: 'Confirm', description: 'The assumption holds; it is recorded as a decision.', recommended: true },
    { label: 'Reject', description: 'The assumption does not hold; it is recorded as rejected.', recommended: false },
  ],
  recommendation: [
    { label: 'Accept', description: "Follow the agent's recommendation.", recommended: true },
    { label: 'Dismiss', description: 'Do not follow it.', recommended: false },
  ],
};

const TYPE_ORDER: Record<DecisionItemType, number> = { question: 0, assumption: 1, adr: 2, recommendation: 3 };

const OptionsSchema = z.object({
  options: z
    .array(z.object({ label: z.string().min(1), description: z.string().default(''), recommended: z.boolean().default(false) }))
    .min(1),
});

/** Options of the last fenced specforge-result block, recommended first; null if missing or invalid. */
export function parseOptions(resultText: string): DecisionOption[] | null {
  const last = [...resultText.matchAll(/```specforge-result\s*\n([\s\S]*?)```/g)].at(-1)?.[1];
  if (!last) return null;
  try {
    const parsed = OptionsSchema.safeParse(JSON.parse(last));
    return parsed.success ? [...parsed.data.options].sort((a, b) => Number(b.recommended) - Number(a.recommended)) : null;
  } catch {
    return null;
  }
}

const escapeCell = (text: string) => text.replace(/\|/g, '\\|').replace(/\r?\n/g, ' ');
const escapeRegExp = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Writes decisions into an artifact's content (US-112 AC-2): ADR status lines, decision table rows. */
export function applyDecisionsToContent(
  content: string,
  decisions: readonly { type: DecisionItemType; title: string; decision: string; adrId?: string }[],
  date: string,
): string {
  let text = content.replace(/\r\n/g, '\n');
  const rows: string[] = [];
  for (const d of decisions) {
    if (d.type === 'adr' && d.adrId) {
      const status = d.decision === 'Reject' ? 'Rejected' : 'Accepted';
      const heading = new RegExp(
        `^(#{1,6}\\s+${escapeRegExp(d.adrId)}\\b.*\\n(?:(?!#{1,6}\\s).*\\n)*?)(\\s*(?:\\*\\*)?Status(?:\\*\\*)?\\s*:\\s*(?:\\*\\*)?\\s*)Proposed\\b.*`,
        'm',
      );
      text = text.replace(heading, (_m, before: string, label: string) => `${before}${label}${status} (${date})`);
      if (d.decision !== 'Accept' && d.decision !== 'Reject') rows.push(`| ${date} | ${escapeCell(d.title)} | ${escapeCell(d.decision)} |`);
    } else if (d.type === 'question' || d.type === 'assumption') {
      const item = new RegExp(`^[ \\t]*(?:[-*+]|\\d+[.)])[ \\t]+(?:\\[[ xX]\\][ \\t]*)?${escapeRegExp(d.title)}[ \\t]*\\n`, 'm');
      text = text.replace(item, '');
      rows.push(`| ${date} | ${escapeCell(d.title)} | ${escapeCell(d.decision)} |`);
    }
  }
  if (rows.length === 0) return text;
  const table = /^## Decisions\n\n\| Date \| Item \| Decision \|\n\|---\|---\|---\|\n(?:\|.*\|\n)*/m.exec(text);
  if (table) {
    const end = table.index + table[0].length;
    return `${text.slice(0, end)}${rows.join('\n')}\n${text.slice(end)}`;
  }
  return `${text.endsWith('\n') ? text : `${text}\n`}\n## Decisions\n\n| Date | Item | Decision |\n|---|---|---|\n${rows.join('\n')}\n`;
}

export class DecisionService {
  private readonly active = new Set<Promise<void>>();

  constructor(private readonly deps: DecisionDeps) {}

  /** Synchronises the stored items with the artifacts and recommendations; returns the open and deferred items (AC-1). */
  async open(projectId: string): Promise<DecisionItem[]> {
    const { deps } = this;
    const found = new Map<string, { type: DecisionItemType; title: string; context: string }>();
    for (const artifact of await deps.artifacts(projectId)) {
      for (const item of extractDecisionItems(artifact.path, artifact.content)) found.set(item.sourceRef, item);
    }
    for (const r of deps.recommendations(projectId)) {
      found.set(`recommendation:${r.id}`, { type: 'recommendation', title: r.text, context: 'Recommendation of an agent run' });
    }
    const stored = new Map(deps.store.list(projectId).map((i) => [i.sourceRef, i]));
    for (const [ref, item] of stored) {
      // Resolved outside the review (edited away, ADR accepted by hand): an undecided item disappears.
      if (!found.has(ref) && (item.state === 'open' || item.state === 'deferred')) deps.store.remove(item.id);
    }
    for (const [sourceRef, item] of found) {
      if (stored.has(sourceRef)) continue;
      deps.store.save({
        id: deps.newId(),
        projectId,
        type: item.type,
        sourceRef,
        title: item.title,
        context: item.context,
        options: DEFAULT_OPTIONS[item.type] ?? [],
        state: 'open',
        decision: null,
        decidedAt: null,
        optionsRunId: null,
      });
    }
    return this.pending(projectId);
  }

  /** Open and deferred items (*Review decisions (n open)*, AC-2). */
  async count(projectId: string): Promise<number> {
    return (await this.open(projectId)).length;
  }

  /** US-111 AC-3: a read-only `decision_options` run proposes options with a recommended one. */
  async proposeOptions(itemId: string): Promise<StartResult> {
    const { deps } = this;
    const item = this.item(itemId);
    const disabled = deps.aiDisabledReason?.() ?? null;
    if (disabled) return { ok: false, reason: disabled };
    if (!deps.adapter) return { ok: false, reason: 'No agent adapter is available to propose options.' };
    const runId = deps.runs.createRun(item.projectId, {
      storyId: null,
      kind: 'decision_options',
      startKind: null,
      trigger: `DecisionOptions ${item.sourceRef}`,
    });
    deps.runs.setRunStatus(runId, 'running');
    const prompt = [
      `Propose options for an open decision of this project. Do not change any file.`,
      '',
      `Decision: ${item.title}`,
      `Context: ${item.context}`,
      `Source: ${item.sourceRef.split('#')[0]}`,
      '',
      'Read the relevant specifications, then answer with 2–4 options, each with a short description of its trade-offs; mark exactly one as recommended:',
      '```specforge-result',
      '{"options":[{"label":"…","description":"…","recommended":true}]}',
      '```',
    ].join('\n');
    const space = deps.workspace(item.projectId);
    const run = runAgent(
      deps.adapter,
      { ...deps, store: deps.runs },
      {
        runId,
        projectId: item.projectId,
        kind: 'decision_options',
        cwd: space.root,
        nonGit: space.nonGit,
        prompt,
        readOnly: true,
      },
    );
    const done: Promise<void> = run.done
      .then((outcome) => {
        if (outcome.status !== 'completed') {
          deps.runs.setRunStatus(
            runId,
            outcome.status === 'failed' ? 'failed' : 'cancelled',
            outcome.status === 'failed' ? outcome.reason : undefined,
          );
          return;
        }
        const options = parseOptions(outcome.resultText);
        if (!options) {
          deps.runs.setRunStatus(runId, 'completed_no_result', 'The run returned no valid options block.');
          return;
        }
        const current = deps.store.get(itemId);
        if (current) deps.store.save({ ...current, options, optionsRunId: runId });
        deps.runs.setRunStatus(runId, 'completed');
      })
      .finally(() => {
        this.active.delete(done);
        deps.onChanged?.(item.projectId);
      });
    this.active.add(done);
    return { ok: true, runId };
  }

  /** Records the decision of one item (US-112 AC-1); deferred items are offered again next time (AC-3). */
  async decide(itemId: string, choice: DecisionChoice): Promise<DecisionItem> {
    const item = this.item(itemId);
    const answer = choice.answer?.trim();
    let next: DecisionItem;
    if (choice.defer) next = { ...item, state: 'deferred', decision: null, decidedAt: null };
    else if (answer || choice.option) next = { ...item, state: 'decided', decision: answer || choice.option!, decidedAt: this.deps.now() };
    else throw new Error('Choose an option, enter an answer or defer.');
    this.deps.store.save(next);
    this.deps.onChanged?.(item.projectId);
    return next;
  }

  /** Summary before *Apply* (US-112 AC-2): the decided items and the artifact changes as before/after. */
  async preview(projectId: string): Promise<{ decisions: DecisionItem[]; changes: { path: string; before: string; after: string }[] }> {
    const decisions = this.decided(projectId);
    const changes: { path: string; before: string; after: string }[] = [];
    for (const [path, items] of this.byFile(decisions)) {
      const before = (await this.deps.files(projectId).read(path))?.content ?? '';
      const after = this.updated(before, items);
      if (after !== before.replace(/\r\n/g, '\n')) changes.push({ path, before, after });
    }
    return { decisions, changes };
  }

  /** *Apply* (US-112 AC-2): writes the decisions, marks the changed artifacts Draft, resolves recommendations. */
  async apply(projectId: string): Promise<{ applied: number; files: string[] }> {
    const { deps } = this;
    const decisions = this.decided(projectId);
    const written: string[] = [];
    for (const [path, items] of this.byFile(decisions)) {
      const files = deps.files(projectId);
      const file = await files.read(path);
      if (!file) continue;
      let after = this.updated(file.content, items);
      if (after === file.content.replace(/\r\n/g, '\n')) continue;
      if (after.startsWith('---\n')) {
        after = editFrontMatter(after, (doc) => {
          if (doc.has('approval')) doc.set('approval', 'draft');
          doc.delete('approved_at');
        });
      }
      await files.writeAtomic(path, after, { expectedHash: file.hash });
      await deps.reindex(projectId, path);
      written.push(path);
    }
    for (const item of decisions) {
      if (item.type === 'recommendation') {
        deps.resolveRecommendation(item.sourceRef.slice('recommendation:'.length), item.decision === 'Dismiss' ? 'dismissed' : 'accepted');
      }
      deps.store.save({ ...item, state: 'applied' });
    }
    deps.onChanged?.(projectId);
    return { applied: decisions.length, files: written };
  }

  /** Resolves once all running option proposals ended (tests, shutdown). */
  async settled(): Promise<void> {
    await Promise.allSettled([...this.active]);
  }

  private pending(projectId: string): DecisionItem[] {
    return this.deps.store
      .list(projectId)
      .filter((i) => i.state === 'open' || i.state === 'deferred')
      .sort((a, b) => TYPE_ORDER[a.type] - TYPE_ORDER[b.type] || a.sourceRef.localeCompare(b.sourceRef, 'en', { numeric: true }));
  }

  private decided(projectId: string): DecisionItem[] {
    return this.deps.store
      .list(projectId)
      .filter((i) => i.state === 'decided')
      .sort((a, b) => TYPE_ORDER[a.type] - TYPE_ORDER[b.type] || a.sourceRef.localeCompare(b.sourceRef, 'en', { numeric: true }));
  }

  private byFile(items: readonly DecisionItem[]): Map<string, DecisionItem[]> {
    const map = new Map<string, DecisionItem[]>();
    for (const item of items.filter((i) => i.type !== 'recommendation')) {
      const path = item.sourceRef.split('#')[0]!;
      map.set(path, [...(map.get(path) ?? []), item]);
    }
    return map;
  }

  private updated(content: string, items: readonly DecisionItem[]): string {
    return applyDecisionsToContent(
      content,
      items.map((i) => ({
        type: i.type,
        title: i.title,
        decision: i.decision ?? '',
        ...(i.type === 'adr' ? { adrId: i.sourceRef.split('#')[1]! } : {}),
      })),
      this.deps.now().slice(0, 10),
    );
  }

  private item(id: string): DecisionItem {
    const item = this.deps.store.get(id);
    if (!item) throw new Error(`Unknown decision item ${id}.`);
    return item;
  }
}
