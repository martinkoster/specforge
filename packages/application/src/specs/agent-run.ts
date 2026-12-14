// SPDX-License-Identifier: Apache-2.0
// One agent run outside the story Scheduler (specification, quality check and clarification runs): redacted, batched
// events, max-duration and idle timeouts (paused during permission decisions) and the permission relay. Runs that opt in
// (`questions`, US-160) relay blocking questions to the QuestionBroker — through the adapter's question tool or the
// `specforge-question` block, which resumes the session with the answers (as in implementation runs, US-157).
import { EventBatcher, RunTimers, agentConfig, type RunConfig, type RunEventRecord } from '../execution/execution-service.js';
import type { PermissionRunContext } from '../permissions/permission-broker.js';
import type {
  AgentAdapter,
  AgentEvent,
  AgentOutcome,
  PermissionAnswer,
  PermissionAsk,
  QuestionAnswer,
  QuestionAsk,
  RunHooks,
  RunKind,
} from '../ports/agent-adapter.js';
import type { QuestionRunContext, QuestionTransport } from '../questions/question-broker.js';
import {
  QUESTION_BLOCK_INSTRUCTION,
  decisionRecords,
  parseDecisions,
  parseQuestionBlock,
  questionAnswersPrompt,
  type RunDecisionRecord,
} from '../execution/result-parser.js';
import { createRedactor } from '../secrets/redactor.js';
import type { RunSkillUse } from '../skills/skills.js';

export interface AgentRunStore {
  markStarted(runId: string, at: string): void;
  setSessionId(runId: string, sessionId: string): void;
  appendEvents(runId: string, events: RunEventRecord[]): void;
  /** The assembled prompt of the run (FR-037). */
  setContextDigest?(runId: string, context: string): void;
  /** The skills the run used (`run_skill`, FR-128). */
  saveRunSkills?(runId: string, uses: readonly RunSkillUse[]): void;
  /** The decision log of a skill-driven run (`run_decision`, US-151). */
  saveDecisions?(runId: string, decisions: RunDecisionRecord[]): void;
}

export interface AgentRunDeps {
  store: AgentRunStore;
  env(projectId: string): Promise<{ env: Record<string, string>; secrets: string[] }>;
  config(projectId: string): RunConfig;
  permissions: { ask(run: PermissionRunContext, ask: PermissionAsk): Promise<PermissionAnswer> };
  implementationActive(projectId: string): boolean;
  emit?(runId: string, event: AgentEvent, seq: number): void;
  now(): string;
  /** QuestionBroker (US-160): used only by runs with `questions: true`. */
  questions?: AgentRunQuestions;
}

export interface AgentRunQuestions {
  ask(run: QuestionRunContext, ask: QuestionAsk, transport?: QuestionTransport): Promise<QuestionAnswer[]>;
  cancelRun(runId: string): void;
}

export interface AgentRunSpec {
  runId: string;
  projectId: string;
  kind: RunKind;
  /** Main workspace root. */
  cwd: string;
  nonGit: boolean;
  prompt: string;
  /** The only folder or file the run may write. */
  writeScope?: string;
  /** All writes and shell commands are denied (quality checks, clarification questions). */
  readOnly?: boolean;
  /** Continue this agent session (multi-turn clarification). */
  resumeSessionId?: string;
  /** Skills the prompt was built from (US-117); recorded with the context digest. */
  skills?: readonly RunSkillUse[];
  /**
   * The run may ask blocking questions (US-160: spec, analysis, quality, impact and feature-review runs). The chat asks
   * in the conversation, workshop and clarification runs have their own question cards.
   */
  questions?: boolean;
}

export type AgentRunOutcome =
  { status: 'completed'; resultText: string; sessionId: string } | { status: 'failed'; reason: string } | { status: 'cancelled' };

export interface AgentRun {
  done: Promise<AgentRunOutcome>;
  cancel(): Promise<void>;
}

export function runAgent(adapter: AgentAdapter, deps: AgentRunDeps, spec: AgentRunSpec): AgentRun {
  let cancel: () => Promise<void> = async () => undefined;
  let cancelled = false;
  const done = (async (): Promise<AgentRunOutcome> => {
    const { runId, projectId } = spec;
    const [{ env, secrets }, config] = [await deps.env(projectId), deps.config(projectId)];
    const redactor = createRedactor(secrets);
    const events = new EventBatcher((records) => deps.store.appendEvents(runId, records), 100, 200);
    let timeoutReason: string | undefined;
    const control: { cancel?: () => Promise<void> } = {};
    const timers = new RunTimers(config.maxRunDurationS * 1000, config.idleTimeoutS * 1000, (reason) => {
      timeoutReason ??= reason;
      void control.cancel?.();
    });
    const permissionContext: PermissionRunContext = {
      runId,
      projectId,
      runKind: spec.kind,
      workspaceRoot: spec.cwd,
      nonGit: spec.nonGit,
      implementationActive: () => deps.implementationActive(projectId),
      ...(spec.writeScope !== undefined ? { writeScope: spec.writeScope } : {}),
      ...(spec.readOnly ? { readOnly: true } : {}),
    };
    let seq = 0;
    if (spec.skills) {
      deps.store.setContextDigest?.(runId, spec.prompt);
      deps.store.saveRunSkills?.(runId, spec.skills);
    }
    deps.store.markStarted(runId, deps.now());
    timers.start();
    const questions = spec.questions ? deps.questions : undefined;
    const questionRun: QuestionRunContext = { runId, projectId, storyId: null, redact: (text) => redactor.text(text) };
    const log = (text: string) => {
      const event: AgentEvent = { type: 'output', text: redactor.text(text) };
      seq += 1;
      events.add({ seq, ts: deps.now(), type: event.type, payload: event });
      deps.emit?.(runId, event, seq);
    };
    const askUser = async (ask: QuestionAsk, transport: QuestionTransport): Promise<QuestionAnswer[]> => {
      const redacted = redactor.value(ask);
      timers.pause();
      for (const q of redacted.questions) log(`Question from the agent: ${q.text}`);
      try {
        const answers = await questions!.ask(questionRun, redacted, transport);
        for (const a of answers) log(`Answer received: ${a.text}`);
        return answers;
      } finally {
        timers.resume();
      }
    };
    const hooks: RunHooks = {
      onEvent: (event) => {
        timers.activity();
        if (event.type === 'session') deps.store.setSessionId(runId, event.sessionId);
        const redacted = redactor.value(event);
        seq += 1;
        events.add({ seq, ts: deps.now(), type: event.type, payload: redacted });
        deps.emit?.(runId, redacted, seq);
      },
      onPermission: async (ask) => {
        timers.pause();
        try {
          return await deps.permissions.ask(permissionContext, ask);
        } finally {
          timers.resume();
        }
      },
      ...(questions ? { onQuestion: (ask: QuestionAsk) => askUser(ask, 'tool') } : {}),
    };
    // Agents without a question tool learn the fallback block.
    const systemAppend = questions && !adapter.capabilities().questionTool ? QUESTION_BLOCK_INSTRUCTION : undefined;
    const startTurn = (prompt: string, session: string | undefined): Promise<AgentOutcome> => {
      const handle = adapter.start(
        {
          runId,
          kind: spec.kind,
          cwd: spec.cwd,
          prompt,
          ...(systemAppend ? { systemAppend } : {}),
          config: agentConfig(config.agent, env),
          ...(session ? { resumeSessionId: session } : {}),
        },
        hooks,
      );
      control.cancel = () => handle.cancel(timeoutReason);
      cancel = () => handle.cancel('Cancelled by the user.');
      if (timeoutReason || cancelled) void handle.cancel(timeoutReason);
      return handle.done;
    };
    let outcome = await startTurn(spec.prompt, spec.resumeSessionId);
    // A turn ending with a question block waits for the answers and resumes the session with them.
    while (outcome.status === 'completed' && questions && !cancelled && !timeoutReason) {
      const block = parseQuestionBlock(outcome.resultText);
      if (!block) break;
      if ('invalid' in block) {
        log(block.invalid);
        break;
      }
      if (!adapter.capabilities().resume) {
        log('The agent asked questions, but its session cannot be resumed; the run ends with this turn.');
        break;
      }
      let answers: QuestionAnswer[];
      try {
        answers = await askUser(block.ask, 'block');
      } catch {
        // Cancelled, or SpecForge closed (the questions stay open).
        outcome = { status: 'cancelled' };
        break;
      }
      if (cancelled) {
        outcome = { status: 'cancelled' };
        break;
      }
      outcome = await startTurn(questionAnswersPrompt(block.ask, answers), outcome.sessionId);
    }
    timers.stop();
    events.flush();
    if (timeoutReason) return { status: 'failed', reason: timeoutReason };
    if (outcome.status === 'completed') {
      // US-151: skill-driven runs report decisions in their result block; ids are checked against the skills' rules.
      if (spec.skills?.length) {
        const reported = parseDecisions(outcome.resultText);
        const { records, unknown } = decisionRecords(
          reported.decisions,
          spec.skills.flatMap((s) => s.rules),
        );
        const notes = [...(reported.invalid ? [reported.invalid] : []), ...unknown];
        if (notes.length) {
          const text = redactor.text(notes.join('\n'));
          deps.store.appendEvents(runId, [{ seq: ++seq, ts: deps.now(), type: 'output', payload: { type: 'output', text } }]);
        }
        deps.store.saveDecisions?.(runId, redactor.value(records));
      }
      return { status: 'completed', resultText: outcome.resultText, sessionId: outcome.sessionId };
    }
    if (outcome.status === 'failed') return { status: 'failed', reason: outcome.reason };
    return { status: 'cancelled' };
  })();
  return {
    done,
    cancel: async () => {
      cancelled = true;
      if (spec.questions) deps.questions?.cancelRun(spec.runId);
      await cancel();
    },
  };
}
