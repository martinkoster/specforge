// SPDX-License-Identifier: Apache-2.0
// Intent workshop (US-127, FR-118, FR-119, ADR-029): a session works through the key points of the effective intent
// skill. Every agent turn is a `workshop` run that resumes the session's agent session, may write only the intent file
// (through the permission relay) and ends with a fenced `specforge-workshop` block. Before each turn the intent file is
// stored as a baseline blob; *Undo* restores it (three-way when the file was edited since). Finishing lists the open
// key points under *Open questions* and leaves the intent as Draft.
import { specLayout } from '@specforge/domain';
import { applyPatch, structuredPatch } from 'diff';
import { z } from 'zod';
import type { AgentAdapter } from '../ports/agent-adapter.js';
import type { NewRun, RunStatus } from '../scheduling/ports.js';
import type { SkillSource } from '../skills/skill-service.js';
import { renderSkill } from '../skills/skills.js';
import { editFrontMatter } from '../stories/front-matter.js';
import { runAgent, type AgentRunDeps, type AgentRunStore } from './agent-run.js';

export const COVERAGE_STATES = ['open', 'partial', 'covered'] as const;
export type KeyPointCoverage = (typeof COVERAGE_STATES)[number];
export type WorkshopState = 'open' | 'paused' | 'finished' | 'abandoned';

export interface WorkshopKeyPoint {
  id: string;
  label: string;
  coverage: KeyPointCoverage;
}

export interface WorkshopQuestion {
  text: string;
  keyPointId: string | null;
  why: string | null;
  suggestions: string[];
}

export interface WorkshopSession {
  id: string;
  projectId: string;
  /** Workspace-relative intent file. */
  intentPath: string;
  state: WorkshopState;
  agentSessionId: string | null;
  /** Content hash of the effective intent skill at the start. */
  skillHash: string;
  keyPoints: WorkshopKeyPoint[];
  /** Rolling dialogue summary for a new agent session when resuming is not possible. */
  summary: string;
  createdAt: string;
  updatedAt: string;
}

/** One agent turn: the question it asked and the user's answer to it. */
export interface WorkshopTurn {
  sessionId: string;
  seq: number;
  status: 'running' | 'completed' | 'failed';
  question: WorkshopQuestion | null;
  answer: string | null;
  skipped: boolean;
  runId: string | null;
  /** Blob of the intent file before the turn; null when it did not exist. */
  baselineRef: string | null;
  /** Blob of the intent file after the turn; null when it does not exist. */
  afterRef: string | null;
  changedSections: string[];
  proposeFinish: boolean;
  /** Key-point coverage before the turn: undo restores it. */
  coverageBefore: Record<string, KeyPointCoverage>;
  /** The agent's answer when its block was missing or invalid. */
  rawAnswer: string | null;
  error: string | null;
  revertedAt: string | null;
  createdAt: string;
}

export interface WorkshopRepository {
  saveSession(session: WorkshopSession): void;
  session(id: string): WorkshopSession | undefined;
  /** The non-finished session of an intent file. */
  openSession(projectId: string, intentPath: string): WorkshopSession | undefined;
  saveTurn(turn: WorkshopTurn): void;
  turns(sessionId: string): WorkshopTurn[];
  /** After a restart (US-129): open sessions become paused, turns that were running are failed with `reason`. */
  recover(reason: string): void;
}

export interface WorkshopStore extends AgentRunStore {
  createRun(projectId: string, run: NewRun): string;
  setRunStatus(runId: string, status: RunStatus, reason?: string): void;
}

export interface WorkshopDeps extends Omit<AgentRunDeps, 'store'> {
  store: WorkshopStore;
  sessions: WorkshopRepository;
  adapter: AgentAdapter | undefined;
  skills: SkillSource;
  workspace(projectId: string): { root: string; nonGit: boolean; specRoot?: string };
  files(projectId: string): {
    read(path: string): Promise<{ content: string; hash: string } | undefined>;
    writeAtomic(path: string, content: string, options: { expectedHash: string | null }): Promise<string>;
    remove(path: string): Promise<void>;
  };
  /** Baseline blobs of the intent file (git object / snapshot object). */
  blobs: { put(projectId: string, content: string): Promise<string>; get(projectId: string, ref: string): Promise<string | undefined> };
  aiDisabledReason?(): string | null;
  /** The intent file changed (turn — with its run —, undo, finish): re-index, Draft after an AI change, UI refresh. */
  onIntentChanged?(projectId: string, path: string, runId?: string): Promise<void>;
  onUpdated?(session: WorkshopSession): void;
  newId(): string;
}

export type WorkshopAnswer = { answer: string } | { skip: true } | { focusKeyPointId: string };
export type WorkshopResult = { ok: true } | { ok: false; reason: string };
export type WorkshopUndoResult = { ok: true; seq: number } | { ok: false; reason: string; conflict?: true };
export type WorkshopView = { session: WorkshopSession; turns: WorkshopTurn[]; running: boolean };

const BlockSchema = z.object({
  question: z
    .object({
      text: z.string().min(1),
      keyPointId: z.string().min(1).nullish(),
      why: z.string().nullish(),
      suggestions: z.array(z.string().min(1)).default([]),
    })
    .nullish(),
  coverage: z.array(z.object({ keyPointId: z.string().min(1), state: z.enum(COVERAGE_STATES) })).default([]),
  changedSections: z.array(z.string()).default([]),
  proposeFinish: z.boolean().default(false),
});

export interface WorkshopBlock {
  question: WorkshopQuestion | null;
  coverage: { keyPointId: string; state: KeyPointCoverage }[];
  changedSections: string[];
  proposeFinish: boolean;
}

/** US-127 AC-4: the last fenced `specforge-workshop` block of an agent answer, validated. */
export function parseWorkshopBlock(text: string): { ok: true; block: WorkshopBlock } | { ok: false; reason: string } {
  const last = [...text.matchAll(/```specforge-workshop[^\n]*\n([\s\S]*?)```/g)].at(-1)?.[1];
  if (last === undefined) return { ok: false, reason: 'The agent did not end its turn with a specforge-workshop block.' };
  let json: unknown;
  try {
    json = JSON.parse(last);
  } catch {
    return { ok: false, reason: 'The specforge-workshop block is not valid JSON.' };
  }
  const parsed = BlockSchema.safeParse(json);
  if (!parsed.success) return { ok: false, reason: `The specforge-workshop block is invalid: ${parsed.error.issues[0]?.message ?? ''}` };
  const q = parsed.data.question;
  return {
    ok: true,
    block: {
      question: q ? { text: q.text, keyPointId: q.keyPointId ?? null, why: q.why ?? null, suggestions: q.suggestions } : null,
      coverage: parsed.data.coverage,
      changedSections: parsed.data.changedSections,
      proposeFinish: parsed.data.proposeFinish,
    },
  };
}

const BLOCK_FORMAT = [
  'End every message with a fenced block in exactly this format:',
  '```specforge-workshop',
  '{"question": {"text": "<your next question>", "keyPointId": "<key point id>", "why": "<why it matters>", "suggestions": ["<answer>", "<answer>"]},',
  ' "coverage": [{"keyPointId": "<id>", "state": "open" | "partial" | "covered"}], "changedSections": ["<heading you changed>"], "proposeFinish": false}',
  '```',
].join('\n');

const coverageLines = (keyPoints: readonly WorkshopKeyPoint[]) => keyPoints.map((k) => `- ${k.id} (${k.label}): ${k.coverage}`).join('\n');
const SUMMARY_LIMIT = 6000;
const OPEN_QUESTIONS = /^##\s+Open questions\s*$/im;
const DESIRED_CHANGE = /^##\s+Desired change\s*$/im;
const FRONT_MATTER = /^---\r?\n[\s\S]*?\r?\n---[ \t]*(?:\r?\n|$)/;
/** US-130: the key point an adopted codebase's workshop starts with. */
export const DESIRED_CHANGE_KEY_POINT = { id: 'desired_change', label: 'Desired change' } as const;

/**
 * US-130 (FR-121): an intent drafted by the codebase analysis — an as-is description followed by `## Desired change`.
 * Returns the front-matter, the as-is part (everything up to the heading) and the rest; null for other intents.
 */
export function adoptedIntentParts(content: string): { front: string; asIs: string; rest: string } | null {
  const front = FRONT_MATTER.exec(content)?.[0] ?? '';
  const body = content.slice(front.length);
  const heading = DESIRED_CHANGE.exec(body);
  if (!heading) return null;
  const asIs = body.slice(0, heading.index);
  if (asIs.replace(/^#\s.*$/m, '').trim() === '') return null;
  return { front, asIs, rest: body.slice(heading.index) };
}

export class WorkshopService {
  private readonly active = new Map<string, Promise<void>>();

  constructor(private readonly deps: WorkshopDeps) {}

  /** US-127 AC-1: the non-finished session of the intent file, or a new one whose opening turn starts now. */
  async start(projectId: string, intentPath?: string): Promise<{ ok: true; session: WorkshopSession } | { ok: false; reason: string }> {
    const { deps } = this;
    const path = intentPath ?? specLayout(deps.workspace(projectId).specRoot).intentPath;
    const existing = deps.sessions.openSession(projectId, path);
    if (existing) return { ok: true, session: existing };
    const unavailable = this.unavailable();
    if (unavailable) return { ok: false, reason: unavailable };
    const skill = await deps.skills.resolve(projectId, 'intent');
    const now = deps.now();
    // US-130 AC-2: an adopted codebase's intent starts with the desired change.
    const intent = await deps.files(projectId).read(path);
    const adopted = intent !== undefined && adoptedIntentParts(intent.content) !== null;
    const keyPoints = [
      ...(adopted ? [DESIRED_CHANGE_KEY_POINT] : []),
      ...skill.keyPoints.filter((k) => !adopted || k.id !== DESIRED_CHANGE_KEY_POINT.id),
    ];
    const session: WorkshopSession = {
      id: deps.newId(),
      projectId,
      intentPath: path,
      state: 'open',
      agentSessionId: null,
      skillHash: skill.uses.contentHash,
      keyPoints: keyPoints.map((k) => ({ id: k.id, label: k.label, coverage: 'open' })),
      summary: '',
      createdAt: now,
      updatedAt: now,
    };
    deps.sessions.saveSession(session);
    await this.turn(session, 'Start the workshop with your first question.');
    return { ok: true, session };
  }

  /** US-128: the non-finished session of the project's intent file (*Resume workshop*). */
  current(projectId: string, intentPath?: string): WorkshopView | undefined {
    const path = intentPath ?? specLayout(this.deps.workspace(projectId).specRoot).intentPath;
    const open = this.deps.sessions.openSession(projectId, path);
    return open ? this.get(open.id) : undefined;
  }

  get(sessionId: string): WorkshopView | undefined {
    const session = this.deps.sessions.session(sessionId);
    if (!session) return undefined;
    return { session, turns: this.deps.sessions.turns(sessionId), running: this.active.has(sessionId) };
  }

  /** US-127 AC-2: the answer to the current question starts the next turn. */
  async answer(sessionId: string, input: WorkshopAnswer): Promise<WorkshopResult> {
    const { deps } = this;
    const session = deps.sessions.session(sessionId);
    if (!session) return { ok: false, reason: `Unknown workshop session ${sessionId}.` };
    if (session.state === 'finished' || session.state === 'abandoned') return { ok: false, reason: 'The workshop is finished.' };
    if (this.active.has(sessionId)) return { ok: false, reason: 'The AI is still working on the last answer.' };
    const unavailable = this.unavailable();
    if (unavailable) return { ok: false, reason: unavailable };
    const last = deps.sessions.turns(sessionId).at(-1);
    let message: string;
    let summaryLine: string;
    if ('focusKeyPointId' in input) {
      const keyPoint = session.keyPoints.find((k) => k.id === input.focusKeyPointId);
      if (!keyPoint) return { ok: false, reason: `Unknown key point ${input.focusKeyPointId}.` };
      if (last) deps.sessions.saveTurn({ ...last, answer: `Focus on ${keyPoint.label}` });
      message = `The user wants to work on the key point ${keyPoint.id} (${keyPoint.label}) next. Ask about it.`;
      summaryLine = `Focus: ${keyPoint.label}`;
    } else if ('skip' in input) {
      if (last) deps.sessions.saveTurn({ ...last, skipped: true });
      message = 'The user skipped this question. Continue with the next open key point.';
      summaryLine = `Skipped: ${last?.question?.text ?? ''}`;
    } else {
      if (!last) return { ok: false, reason: 'There is no question to answer.' };
      deps.sessions.saveTurn({ ...last, answer: input.answer });
      message = `The user answered:\n${input.answer}`;
      summaryLine = `Q: ${last.question?.text ?? ''}\nA: ${input.answer}`;
    }
    const updated: WorkshopSession = {
      ...session,
      state: 'open',
      summary: `${session.summary}\n${summaryLine}`.trim().slice(-SUMMARY_LIMIT),
      updatedAt: deps.now(),
    };
    deps.sessions.saveSession(updated);
    await this.turn(updated, message);
    return { ok: true };
  }

  /** US-129 AC-1: the session stays as it is (dialogue, coverage, agent session) until it is resumed. */
  pause(sessionId: string): WorkshopResult {
    const session = this.deps.sessions.session(sessionId);
    if (!session) return { ok: false, reason: `Unknown workshop session ${sessionId}.` };
    if (session.state === 'finished' || session.state === 'abandoned') return { ok: false, reason: 'The workshop is finished.' };
    const paused: WorkshopSession = { ...session, state: 'paused', updatedAt: this.deps.now() };
    this.deps.sessions.saveSession(paused);
    this.deps.onUpdated?.(paused);
    return { ok: true };
  }

  /** US-129: called once at start-up — sessions of the previous run of SpecForge are paused. */
  recover(): void {
    this.deps.sessions.recover('SpecForge was closed during this turn; answer again to continue.');
  }

  /** US-127 AC-3: restores the intent file before the last (not yet reverted) update. */
  async undo(sessionId: string): Promise<WorkshopUndoResult> {
    const { deps } = this;
    const session = deps.sessions.session(sessionId);
    if (!session) return { ok: false, reason: `Unknown workshop session ${sessionId}.` };
    if (this.active.has(sessionId)) return { ok: false, reason: 'The AI is still working on the last answer.' };
    const target = deps.sessions
      .turns(sessionId)
      .filter((t) => t.status === 'completed' && t.revertedAt === null && t.baselineRef !== t.afterRef)
      .at(-1);
    if (!target) return { ok: false, reason: 'Nothing to undo in this workshop.' };
    const blob = async (ref: string | null) => (ref === null ? null : ((await deps.blobs.get(session.projectId, ref)) ?? null));
    const [before, after] = [await blob(target.baselineRef), await blob(target.afterRef)];
    const files = deps.files(session.projectId);
    const current = await files.read(session.intentPath);
    if ((current?.content ?? null) === after) {
      if (before === null) await files.remove(session.intentPath);
      else await files.writeAtomic(session.intentPath, before, { expectedHash: current?.hash ?? null });
    } else {
      // Edited since the turn: apply the reverse of the turn's change to the current content.
      const merged =
        current && after !== null && before !== null
          ? applyPatch(current.content, structuredPatch(session.intentPath, session.intentPath, after, before, '', '', { context: 1 }))
          : false;
      if (merged === false) {
        return { ok: false, reason: 'The intent was edited since this update and the changes overlap; undo it by hand.', conflict: true };
      }
      await files.writeAtomic(session.intentPath, merged, { expectedHash: current?.hash ?? null });
    }
    deps.sessions.saveTurn({ ...target, revertedAt: deps.now() });
    const latest = deps.sessions.session(session.id) ?? session;
    deps.sessions.saveSession({
      ...latest,
      keyPoints: latest.keyPoints.map((k) => ({ ...k, coverage: target.coverageBefore[k.id] ?? k.coverage })),
    });
    this.touch(session);
    await deps.onIntentChanged?.(session.projectId, session.intentPath);
    return { ok: true, seq: target.seq };
  }

  /** US-127 AC-5: open key points under *Open questions*, intent Draft, session finished. */
  async finish(sessionId: string): Promise<WorkshopResult> {
    const { deps } = this;
    const session = deps.sessions.session(sessionId);
    if (!session) return { ok: false, reason: `Unknown workshop session ${sessionId}.` };
    if (session.state === 'finished') return { ok: false, reason: 'The workshop is already finished.' };
    if (this.active.has(sessionId)) return { ok: false, reason: 'The AI is still working on the last answer.' };
    const files = deps.files(session.projectId);
    const current = await files.read(session.intentPath);
    let content = current?.content ?? '---\nkind: intent\napproval: draft\n---\n# Intent\n';
    const open = session.keyPoints.filter((k) => k.coverage !== 'covered');
    if (open.length > 0) {
      const lines = open
        .map((k) => `- ${k.label}: ${k.coverage === 'partial' ? 'partly covered' : 'not covered'} in the intent workshop.`)
        .filter((line) => !content.includes(line));
      if (lines.length > 0) {
        const heading = OPEN_QUESTIONS.exec(content);
        content = heading
          ? `${content.slice(0, heading.index + heading[0].length)}\n${lines.join('\n')}${content.slice(heading.index + heading[0].length)}`
          : `${content.replace(/\s*$/, '\n')}\n## Open questions\n${lines.join('\n')}\n`;
      }
    }
    content = editFrontMatter(content, (doc) => {
      if (!doc.has('kind')) doc.set('kind', 'intent');
      doc.set('approval', 'draft');
      doc.delete('approved_at');
    });
    await files.writeAtomic(session.intentPath, content, { expectedHash: current?.hash ?? null });
    const finished: WorkshopSession = { ...session, state: 'finished', updatedAt: deps.now() };
    deps.sessions.saveSession(finished);
    deps.onUpdated?.(finished);
    await deps.onIntentChanged?.(session.projectId, session.intentPath);
    return { ok: true };
  }

  async idle(): Promise<void> {
    while (this.active.size > 0) await Promise.allSettled([...this.active.values()]);
  }

  private unavailable(): string | null {
    const disabled = this.deps.aiDisabledReason?.() ?? null;
    if (disabled) return disabled;
    return this.deps.adapter ? null : 'No agent adapter is available for the workshop.';
  }

  private touch(session: WorkshopSession): void {
    const latest = this.deps.sessions.session(session.id) ?? session;
    const updated = { ...latest, updatedAt: this.deps.now() };
    this.deps.sessions.saveSession(updated);
    this.deps.onUpdated?.(updated);
  }

  /** One agent turn: baseline, `workshop` run (resumed session), block, coverage. */
  private async turn(session: WorkshopSession, message: string): Promise<void> {
    const { deps } = this;
    const adapter = deps.adapter!;
    const space = deps.workspace(session.projectId);
    const files = deps.files(session.projectId);
    const read = async () => (await files.read(session.intentPath))?.content ?? null;
    const store = (content: string | null) => (content === null ? Promise.resolve(null) : deps.blobs.put(session.projectId, content));
    const seq = (deps.sessions.turns(session.id).at(-1)?.seq ?? 0) + 1;
    const pending = Promise.resolve();
    this.active.set(session.id, pending);
    let baselineRef: string | null;
    let baselineContent: string | null;
    try {
      baselineContent = await read();
      baselineRef = await store(baselineContent);
    } catch (e) {
      this.active.delete(session.id);
      throw e;
    }
    const createRun = () => {
      const id = deps.store.createRun(session.projectId, {
        storyId: null,
        kind: 'workshop',
        startKind: null,
        trigger: `Workshop ${session.id}`,
      });
      deps.store.setRunStatus(id, 'running');
      return id;
    };
    let runId = createRun();
    let base: WorkshopTurn = {
      sessionId: session.id,
      seq,
      status: 'running',
      question: null,
      answer: null,
      skipped: false,
      runId,
      baselineRef,
      afterRef: baselineRef,
      changedSections: [],
      proposeFinish: false,
      coverageBefore: Object.fromEntries(session.keyPoints.map((k) => [k.id, k.coverage])),
      rawAnswer: null,
      error: null,
      revertedAt: null,
      createdAt: deps.now(),
    };
    deps.sessions.saveTurn(base);
    deps.onUpdated?.(session);

    const resume = session.agentSessionId && adapter.capabilities().resume ? session.agentSessionId : null;
    const launch = async (resumeId: string | null) => {
      const prompt = resumeId
        ? `${message}\n\nUpdate ${session.intentPath} with what was agreed. Current coverage:\n${coverageLines(session.keyPoints)}`
        : await this.opening(session, message);
      return runAgent(adapter, deps, {
        runId,
        projectId: session.projectId,
        kind: 'workshop',
        cwd: space.root,
        nonGit: space.nonGit,
        prompt,
        writeScope: session.intentPath,
        ...(resumeId ? { resumeSessionId: resumeId } : {}),
      }).done;
    };
    const done = (async () => {
      let outcome = await launch(resume);
      // US-129 AC-3: the agent session is gone (or cannot be resumed) — a new session gets the summary and the file.
      if (resume && outcome.status === 'failed') {
        deps.store.setRunStatus(runId, 'failed', outcome.reason);
        runId = createRun();
        base = { ...base, runId };
        deps.sessions.saveTurn(base);
        outcome = await launch(null);
      }
      return outcome;
    })()
      .then(async (outcome) => {
        // US-130 AC-3: the as-is part of an adopted intent stays as it was before the turn (the user's edits included).
        const adoptedBefore = baselineContent === null ? null : adoptedIntentParts(baselineContent);
        if (adoptedBefore && session.keyPoints[0]?.id === DESIRED_CHANGE_KEY_POINT.id) {
          const now = await files.read(session.intentPath).catch(() => undefined);
          const parts = now ? adoptedIntentParts(now.content) : null;
          if (now && parts && parts.asIs !== adoptedBefore.asIs) {
            await files
              .writeAtomic(session.intentPath, `${parts.front}${adoptedBefore.asIs}${parts.rest}`, { expectedHash: now.hash })
              .catch(() => undefined);
          }
        }
        // An unchanged file keeps the baseline blob (the turn did not update the intent). A changed file's blob is stored
        // after the view was notified (US-136 AC-5, NFR-035); undo waits for it, as the session is active until then.
        const afterContent = await read().catch(() => baselineContent);
        const changed = afterContent !== baselineContent;
        const latest = deps.sessions.session(session.id) ?? session;
        let saved: WorkshopTurn;
        if (outcome.status !== 'completed') {
          const reason = outcome.status === 'failed' ? outcome.reason : 'The turn was cancelled.';
          deps.store.setRunStatus(runId, outcome.status === 'failed' ? 'failed' : 'cancelled', reason);
          saved = { ...base, status: 'failed', afterRef: baselineRef, error: reason };
          deps.sessions.saveTurn(saved);
        } else {
          deps.store.setRunStatus(runId, 'completed');
          const parsed = parseWorkshopBlock(outcome.resultText);
          const states = new Map(parsed.ok ? parsed.block.coverage.map((c) => [c.keyPointId, c.state]) : []);
          saved = {
            ...base,
            status: 'completed',
            afterRef: baselineRef,
            ...(parsed.ok
              ? {
                  question: parsed.block.question,
                  changedSections: parsed.block.changedSections,
                  proposeFinish: parsed.block.proposeFinish,
                }
              : { rawAnswer: outcome.resultText.trim() }),
          };
          deps.sessions.saveTurn(saved);
          deps.sessions.saveSession({
            ...latest,
            agentSessionId: outcome.sessionId,
            keyPoints: latest.keyPoints.map((k) => ({ ...k, coverage: states.get(k.id) ?? k.coverage })),
            updatedAt: deps.now(),
          });
        }
        // US-136 AC-5 (NFR-035): the view shows the applied turn at once, not only after the blob and the reindex.
        const applied = deps.sessions.session(session.id);
        if (applied) deps.onUpdated?.(applied);
        if (!changed) return;
        const afterRef = await store(afterContent).catch(() => baselineRef);
        deps.sessions.saveTurn({ ...saved, afterRef });
        if (afterRef !== baselineRef) await deps.onIntentChanged?.(session.projectId, session.intentPath, runId);
      })
      .catch((e: unknown) => {
        deps.store.setRunStatus(runId, 'failed', e instanceof Error ? e.message : String(e));
        deps.sessions.saveTurn({ ...base, status: 'failed', error: e instanceof Error ? e.message : String(e) });
      })
      .finally(() => {
        this.active.delete(session.id);
        const latest = deps.sessions.session(session.id);
        if (latest) deps.onUpdated?.(latest);
      });
    this.active.set(session.id, done);
  }

  /** The full context of a new agent session: skill, key points, current file, dialogue so far. */
  private async opening(session: WorkshopSession, message: string): Promise<string> {
    const { deps } = this;
    const layout = specLayout(deps.workspace(session.projectId).specRoot);
    const skill = await deps.skills.resolve(session.projectId, 'intent');
    const file = await deps.files(session.projectId).read(session.intentPath);
    return [
      `You are running an intent workshop in SpecForge: develop the product intent in ${session.intentPath} together with the user.`,
      'Ask one question at a time, offer two to four suggested answers, and after each answer update the intent file with what',
      `was agreed. You may change only ${session.intentPath}; every write needs the user's approval in SpecForge.`,
      'Work through the open key points first; set "proposeFinish" to true once every key point is covered.',
      ...(session.keyPoints[0]?.id === DESIRED_CHANGE_KEY_POINT.id
        ? [
            'This intent starts with an as-is description from the codebase analysis, followed by "## Desired change". Keep the',
            'as-is part unchanged (SpecForge restores it) and start with the desired change.',
          ]
        : []),
      '',
      renderSkill(skill.text, layout),
      '',
      'Key points and their coverage:',
      coverageLines(session.keyPoints),
      '',
      file ? `Current content of ${session.intentPath}:\n${file.content}` : `${session.intentPath} does not exist yet; create it.`,
      ...(session.summary ? ['', 'The dialogue so far:', session.summary] : []),
      '',
      BLOCK_FORMAT,
      '',
      message,
    ].join('\n');
  }
}
