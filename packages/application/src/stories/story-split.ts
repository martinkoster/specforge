// SPDX-License-Identifier: Apache-2.0
// Split a story (US-209, FR-180, ADR-038 (4), UC-061 5b): a read-only specification run proposes 2–4 parts in the
// structured result field `split`; *Keep* assigns the next free story ids, writes one Draft Backlog file per part in the
// original's layout, marks the original `superseded_by` and replaces it by all parts in every dependent — one change:
// a failed write restores every file written before it.
import { STANDARD_MAPPING, reverseStatus, type BoardStatus, type SpecMapping, type StoryDependency } from '@specforge/domain';
import { isMap, isScalar, isSeq, parse } from 'yaml';
import { z } from 'zod';
import type { RunConfig } from '../execution/execution-service.js';
import type { PermissionRunContext } from '../permissions/permission-broker.js';
import type { AgentAdapter, AgentEvent, PermissionAnswer, PermissionAsk } from '../ports/agent-adapter.js';
import type { NewRun, RunStatus } from '../scheduling/ports.js';
import { runAgent, type AgentRunQuestions, type AgentRunStore } from '../specs/agent-run.js';
import type { SpecReviewRecord } from '../specs/spec-run-service.js';
import { editFrontMatter, isOwnFormat, setFrontMatterKeys } from './front-matter.js';

export interface SplitPart {
  title: string;
  size: 'XS' | 'S' | 'M' | 'L';
  /** Markdown body below the title heading (sections in the original's headings). */
  body: string;
  /** 1-based numbers of earlier parts this part depends on. */
  dependsOn: number[];
}

export interface SplitProposal {
  storyId: string;
  path: string;
  parts: SplitPart[];
}

const RESULT_BLOCK = /```specforge-result[^\n]*\n([\s\S]*?)```/g;
const SplitSchema = z.object({
  split: z.array(
    z.object({
      title: z.string().trim().min(1).max(200),
      size: z.enum(['XS', 'S', 'M', 'L']),
      body: z.string().min(1),
      dependsOn: z.array(z.number().int().positive()).default([]),
    }),
  ),
});

/** The `split` field of the last result block: 2–4 parts, each depending only on earlier parts (acyclic). */
export function parseSplitResult(text: string): { parts: SplitPart[] } | { invalid: string } {
  const last = [...text.matchAll(RESULT_BLOCK)].at(-1)?.[1];
  if (last === undefined) return { invalid: 'The agent did not report a split proposal.' };
  let json: unknown;
  try {
    json = JSON.parse(last);
  } catch {
    return { invalid: 'The split proposal is not valid JSON.' };
  }
  const parsed = SplitSchema.safeParse(json);
  if (!parsed.success) {
    const issue = parsed.error.issues[0]!;
    return { invalid: `The split proposal is invalid: ${issue.path.join('.') || 'value'} — ${issue.message}` };
  }
  const parts = parsed.data.split;
  if (parts.length < 2 || parts.length > 4) return { invalid: `A split needs 2 to 4 parts (the agent proposed ${parts.length}).` };
  const wrong = parts.findIndex((p, i) => p.dependsOn.some((d) => d > i));
  if (wrong >= 0) return { invalid: `Part ${wrong + 1} may depend only on earlier parts.` };
  return { parts };
}

export interface StorySplitStore extends AgentRunStore {
  createRun(projectId: string, run: NewRun): string;
  setRunStatus(runId: string, status: RunStatus, reason?: string): void;
  saveSpecReview(review: SpecReviewRecord): void;
  specReview(runId: string): SpecReviewRecord | undefined;
  openSpecReviews(projectId: string): SpecReviewRecord[];
  /** `run_result.split_proposal` (migration 52). */
  saveSplitProposal(runId: string, proposal: SplitProposal | null): void;
  splitProposal(runId: string): SplitProposal | null;
}

export interface SplitFiles {
  read(path: string): Promise<{ content: string; hash: string } | undefined>;
  writeAtomic(path: string, content: string, options: { expectedHash: string | null }): Promise<string>;
  remove(path: string): Promise<void>;
}

export interface StorySplitDeps {
  adapter: AgentAdapter | undefined;
  store: StorySplitStore;
  stories(projectId: string): ReadonlyArray<{ storyId: string; status: BoardStatus; path: string | null | undefined }>;
  dependencies(projectId: string): readonly StoryDependency[];
  files(projectId: string): SplitFiles;
  reindex(projectId: string, paths: readonly string[]): Promise<void>;
  mapping(projectId: string): SpecMapping | null;
  workspace(projectId: string): { root: string; nonGit: boolean };
  implementationActive(projectId: string): boolean;
  env(projectId: string): Promise<{ env: Record<string, string>; secrets: string[] }>;
  config(projectId: string): RunConfig;
  permissions: { ask(run: PermissionRunContext, ask: PermissionAsk): Promise<PermissionAnswer> };
  now(): string;
  emit?(runId: string, event: AgentEvent, seq: number): void;
  questions?: AgentRunQuestions;
  aiDisabledReason?(): string | null;
  onReviewReady?(review: SpecReviewRecord): void;
}

export type SplitStart = { ok: true; runId: string } | { ok: false; reason: string };
export type SplitKeep = { ok: true; storyIds: string[] } | { ok: false; reason: string };

const SPLITTABLE: ReadonlySet<BoardStatus> = new Set(['backlog', 'ready']);
const STORY_ITEM = /^(\s*[-*+]\s+)(US-\d{1,4})\b(.*)$/;
const HEADING = /^(#{1,6})\s+(.+?)\s*$/;

const slug = (title: string) =>
  title
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s-]/gu, '')
    .trim()
    .replace(/\s+/g, '-')
    .slice(0, 40);

/** Splits a file into its front matter (with the closing `---` line) and its body. */
function frontAndBody(content: string, eol: string): { front: string; body: string } {
  const lines = content.split(eol);
  const close = lines[0] === '---' ? lines.indexOf('---', 1) : -1;
  if (close < 0) return { front: '', body: content };
  return { front: lines.slice(0, close + 1).join(eol) + eol, body: lines.slice(close + 1).join(eol) };
}

/** The lines of the section `title` (any heading level): [start, end) of its content in `lines`. */
function sectionRange(lines: readonly string[], title: string): [number, number] | null {
  const want = title.trim().toLowerCase();
  const start = lines.findIndex((l) => HEADING.exec(l)?.[2]?.toLowerCase() === want);
  if (start < 0) return null;
  let end = start + 1;
  while (end < lines.length && !HEADING.test(lines[end]!)) end += 1;
  return [start + 1, end];
}

export class StorySplitService {
  private readonly active = new Map<string, () => Promise<void>>();

  constructor(private readonly deps: StorySplitDeps) {}

  /** `specs.split` (AC-1): a read-only run of a Backlog or Ready story. */
  async split(request: { projectId: string; storyId: string; instruction?: string }): Promise<SplitStart> {
    const { deps } = this;
    const { projectId, storyId } = request;
    const story = deps.stories(projectId).find((s) => s.storyId === storyId);
    if (!story?.path) return { ok: false, reason: `Unknown story ${storyId}.` };
    if (!SPLITTABLE.has(story.status)) return { ok: false, reason: 'Only Backlog and Ready stories can be split.' };
    const disabled = deps.aiDisabledReason?.() ?? null;
    if (disabled) return { ok: false, reason: disabled };
    const adapter = deps.adapter;
    if (!adapter) return { ok: false, reason: 'No agent adapter is available.' };
    const open = deps.store.openSpecReviews(projectId).find((r) => r.target === story.path || story.path!.startsWith(`${r.target}/`));
    if (open) return { ok: false, reason: `A specification run for ${open.target} is still running or awaiting review.` };
    const file = await deps.files(projectId).read(story.path);
    if (!file) return { ok: false, reason: `The file of ${storyId} no longer exists.` };

    const instruction = request.instruction?.trim() ?? '';
    const runId = deps.store.createRun(projectId, { storyId: null, kind: 'split', startKind: null, trigger: `StorySplit ${storyId}` });
    const record: SpecReviewRecord = {
      runId,
      projectId,
      target: story.path,
      kind: 'split',
      instruction,
      snapshotId: '',
      parentRunId: null,
      state: 'running',
      files: [],
      issues: [],
      reason: null,
      createdAt: deps.now(),
    };
    deps.store.saveSpecReview(record);
    deps.store.setRunStatus(runId, 'running');
    const space = deps.workspace(projectId);
    const run = runAgent(adapter, deps, {
      runId,
      projectId,
      kind: 'split',
      cwd: space.root,
      nonGit: space.nonGit,
      prompt: splitPrompt(storyId, story.path, file.content, instruction),
      readOnly: true,
      questions: true,
    });
    this.active.set(runId, () => run.cancel());
    void run.done
      .then(async (outcome) => {
        if (outcome.status === 'cancelled') return this.finish(record, 'cancelled', 'The run was cancelled.');
        if (outcome.status === 'failed') return this.finish(record, 'failed', outcome.reason);
        const parsed = parseSplitResult(outcome.resultText);
        if ('invalid' in parsed) return this.finish(record, 'failed', parsed.invalid);
        deps.store.saveSplitProposal(runId, { storyId, path: story.path!, parts: parsed.parts });
        return this.finish(record, 'open', null);
      })
      .catch((e: unknown) => this.finish(record, 'failed', e instanceof Error ? e.message : String(e)))
      .finally(() => this.active.delete(runId));
    return { ok: true, runId };
  }

  /** Cancels a running split run. */
  async cancel(runId: string): Promise<boolean> {
    const cancel = this.active.get(runId);
    if (!cancel) return false;
    await cancel();
    return true;
  }

  proposal(runId: string): SplitProposal | null {
    return this.deps.store.splitProposal(runId);
  }

  /** Dependents of the story: they will depend on all parts (the review dialog lists them, US-210 AC-2). */
  dependents(projectId: string, storyId: string): string[] {
    return this.deps
      .dependencies(projectId)
      .filter((d) => d.type === 'blocking' && d.to === storyId)
      .map((d) => d.from);
  }

  /** `specs.keepSplit` (AC-2/AC-4). */
  async keepSplit(runId: string): Promise<SplitKeep> {
    const { deps } = this;
    const record = deps.store.specReview(runId);
    const proposal = deps.store.splitProposal(runId);
    if (!record || record.kind !== 'split' || !proposal) return { ok: false, reason: `Unknown split proposal ${runId}.` };
    if (record.state !== 'open') return { ok: false, reason: 'This proposal is already closed.' };
    const { projectId } = record;
    const stories = deps.stories(projectId);
    const original = stories.find((s) => s.storyId === proposal.storyId);
    if (!original?.path || !SPLITTABLE.has(original.status)) return { ok: false, reason: 'Only Backlog and Ready stories can be split.' };

    const files = deps.files(projectId);
    const source = await files.read(original.path);
    if (!source) return { ok: false, reason: `The file of ${proposal.storyId} no longer exists.` };
    const numbers = stories.map((s) => Number(/^US-(\d+)$/.exec(s.storyId)?.[1] ?? 0));
    const first = Math.max(0, ...numbers) + 1;
    const width = Math.max(3, ...stories.map((s) => /^US-(\d+)$/.exec(s.storyId)?.[1]?.length ?? 0));
    const ids = proposal.parts.map((_, i) => `US-${String(first + i).padStart(width, '0')}`);
    const folder = original.path.slice(0, original.path.lastIndexOf('/'));
    const own = deps
      .dependencies(projectId)
      .filter((d) => d.type === 'blocking' && d.from === proposal.storyId)
      .map((d) => d.to);

    const writes: Array<{ path: string; content: string; expectedHash: string | null; before: string | null }> = [];
    try {
      const mapping = deps.mapping(projectId);
      proposal.parts.forEach((part, i) => {
        const dependsOn = [...own, ...part.dependsOn.map((n) => ids[n - 1]!)];
        writes.push({
          path: `${folder}/${ids[i]}-${slug(part.title) || 'story'}.md`,
          content: partContent(source.content, proposal.storyId, part, { id: ids[i]!, dependsOn, mapping }),
          expectedHash: null,
          before: null,
        });
      });
      writes.push({
        path: original.path,
        content: setFrontMatterKeys(source.content, { superseded_by: ids }),
        expectedHash: source.hash,
        before: source.content,
      });
      for (const from of this.dependents(projectId, proposal.storyId)) {
        const path = stories.find((s) => s.storyId === from)?.path;
        const file = path ? await files.read(path) : undefined;
        if (!path || !file) continue;
        const rewired = rewireDependent(file.content, proposal.storyId, ids, (mapping ?? STANDARD_MAPPING).sections.dependencies);
        if (rewired !== file.content) writes.push({ path, content: rewired, expectedHash: file.hash, before: file.content });
      }
    } catch (e) {
      return { ok: false, reason: `The split could not be prepared: ${e instanceof Error ? e.message : String(e)}` };
    }

    const done: Array<{ path: string; hash: string; before: string | null }> = [];
    try {
      for (const w of writes)
        done.push({ path: w.path, before: w.before, hash: await files.writeAtomic(w.path, w.content, { expectedHash: w.expectedHash }) });
    } catch (e) {
      for (const w of done.reverse()) {
        await (w.before === null ? files.remove(w.path) : files.writeAtomic(w.path, w.before, { expectedHash: w.hash })).catch(
          () => undefined,
        );
      }
      return { ok: false, reason: `The split could not be written: ${e instanceof Error ? e.message : String(e)}` };
    }
    await deps.reindex(
      projectId,
      writes.map((w) => w.path),
    );
    deps.store.saveSpecReview({
      ...record,
      state: 'kept',
      files: writes.map((w) => ({ path: w.path, change: w.before === null ? 'A' : 'M' })),
    });
    return { ok: true, storyIds: ids };
  }

  /** *Discard* (US-210 AC-2): nothing changes. */
  async discardSplit(runId: string): Promise<{ ok: true } | { ok: false; reason: string }> {
    const record = this.deps.store.specReview(runId);
    if (!record || record.kind !== 'split') return { ok: false, reason: `Unknown split proposal ${runId}.` };
    if (record.state === 'running') return { ok: false, reason: 'The run is still active.' };
    if (record.state === 'kept' || record.state === 'discarded') return { ok: false, reason: 'This proposal is already closed.' };
    this.deps.store.saveSpecReview({ ...record, state: 'discarded' });
    return { ok: true };
  }

  private finish(record: SpecReviewRecord, state: 'open' | 'failed' | 'cancelled', reason: string | null): void {
    const review = { ...record, state, reason };
    this.deps.store.saveSpecReview(review);
    this.deps.store.setRunStatus(record.runId, state === 'open' ? 'completed' : state, reason ?? undefined);
    this.deps.onReviewReady?.(review);
  }
}

/** The prompt of a split run: the story, the rules of a good split and the result shape. */
function splitPrompt(storyId: string, path: string, content: string, instruction: string): string {
  return [
    `Split the user story ${storyId} (${path}) into 2 to 4 smaller stories that each deliver value on their own (INVEST).`,
    ...(instruction ? ['', instruction] : []),
    '',
    'Do not write or change any file; SpecForge writes the parts after the user keeps your proposal.',
    "Use the original's section headings in each part's body (without the title heading), and spread its acceptance",
    'criteria over the parts so that none is lost.',
    '',
    `## ${storyId}`,
    '```markdown',
    content,
    '```',
    '',
    'End your final message with a fenced block:',
    '```specforge-result',
    '{"split": [{"title": "<title>", "size": "XS|S|M|L", "body": "<markdown sections>", "dependsOn": [<numbers of earlier parts>]}]}',
    '```',
  ].join('\n');
}

/** A part's file in the original's layout (AC-2/AC-4): its front-matter keys, title heading and dependency style. */
export function partContent(
  original: string,
  originalId: string,
  part: SplitPart,
  options: { id: string; dependsOn: readonly string[]; mapping: SpecMapping | null },
): string {
  const eol = original.includes('\r\n') ? '\r\n' : '\n';
  const { front, body } = frontAndBody(original, eol);
  const data = (front ? parse(front.split(eol).slice(1, -2).join('\n')) : {}) as Record<string, unknown> | null;
  const has = (key: string) => data !== null && typeof data === 'object' && key in data;
  const ownFormat = isOwnFormat(original);
  const mapping = options.mapping ?? STANDARD_MAPPING;
  const sectionDeps = !ownFormat && !has('depends_on') && sectionRange(body.split(eol), mapping.sections.dependencies) !== null;
  const keys = {
    id: options.id,
    ...(ownFormat || has('title') ? { title: part.title } : {}),
    status: ownFormat ? 'backlog' : reverseStatus(mapping, 'backlog'),
    approval: 'draft',
    approved_at: null,
    ...(ownFormat || has('size') ? { size: part.size } : {}),
    depends_on: sectionDeps || options.dependsOn.length === 0 ? null : options.dependsOn,
    split_from: originalId,
    superseded_by: null,
    blocked: null,
    stage: null,
    branch: null,
    generated_by: null,
  };
  const head = setFrontMatterKeys(front ? `${front}` : `---${eol}---${eol}`, keys);
  const firstHeading = body.split(eol).find((l) => /^#\s+/.test(l));
  const title = firstHeading?.includes(originalId) ? `# ${options.id}: ${part.title}` : `# ${part.title}`;
  let partBody = part.body.replace(/\r?\n/g, eol).trim();
  if (sectionDeps) {
    const lines = partBody.split(eol);
    const range = sectionRange(lines, mapping.sections.dependencies);
    const items = options.dependsOn.map((id) => `- ${id}`);
    if (range) lines.splice(range[0], range[1] - range[0], ...items, '');
    else lines.push('', `## ${mapping.sections.dependencies}`, ...items);
    partBody = lines.join(eol).trimEnd();
  }
  return `${head}${eol}${title}${eol}${eol}${partBody}${eol}`;
}

/** Replaces the original by all parts in a dependent's `depends_on` or dependencies section (AC-2). */
export function rewireDependent(content: string, originalId: string, partIds: readonly string[], dependencySection: string): string {
  const eol = content.includes('\r\n') ? '\r\n' : '\n';
  const { front, body } = frontAndBody(content, eol);
  const data = front ? (parse(front.split(eol).slice(1, -2).join('\n')) as Record<string, unknown> | null) : null;
  if (data && typeof data === 'object' && 'depends_on' in data) {
    return editFrontMatter(content, (doc) => {
      const seq = doc.get('depends_on', true);
      if (!isSeq(seq)) return;
      seq.items = seq.items.flatMap((item) => {
        const id = isScalar(item) ? String(item.value) : isMap(item) ? String(item.get('id')) : undefined;
        if (id !== originalId) return [item];
        return partIds.map((partId) => {
          if (!isMap(item)) return doc.createNode(partId);
          const copy = item.clone() as typeof item;
          copy.set('id', partId);
          return copy;
        });
      });
    });
  }
  const lines = body.split(eol);
  const range = sectionRange(lines, dependencySection);
  if (!range) return content;
  const section = lines.slice(range[0], range[1]).flatMap((line) => {
    const m = STORY_ITEM.exec(line);
    return m && m[2] === originalId ? partIds.map((id) => `${m[1]}${id}${m[3]}`) : [line];
  });
  lines.splice(range[0], range[1] - range[0], ...section);
  return `${front}${lines.join(eol)}`;
}
