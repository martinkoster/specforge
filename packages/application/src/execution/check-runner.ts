// SPDX-License-Identifier: Apache-2.0
// CheckRunner (US-123, FR-130, FR-131, ADR-028): after an implementation run SpecForge itself runs the check commands of
// the implementation skill in the run's execution space — sequentially, without a shell, with a timeout per check — and
// evaluates them. Commands come from the repository, so they run only while the project's confirmed fingerprint equals
// the declared list; otherwise every check is stored as `awaiting_confirmation` and nothing is executed.
import { createHash } from 'node:crypto';
import type { CheckCommand } from '../skills/skills.js';

export const CHECK_STATUSES = ['passed', 'failed', 'timed_out', 'awaiting_confirmation', 'error'] as const;
export type CheckStatus = (typeof CHECK_STATUSES)[number];

/** Default timeout of a check without `timeoutSec` (ADR-028). */
export const DEFAULT_CHECK_TIMEOUT_S = 600;

/** Output kept per check (the tail); longer output is cut at the start. */
const MAX_OUTPUT = 64 * 1024;

export type CheckProcessResult =
  { kind: 'exited'; exitCode: number; output: string } | { kind: 'timed_out'; output: string } | { kind: 'error'; message: string };

/** Port: runs one command as an argument array (no shell) and kills its process tree on timeout. */
export interface CheckProcesses {
  run(argv: string[], options: { cwd: string; env: Record<string, string>; timeoutMs: number }): Promise<CheckProcessResult>;
}

export interface CheckResultRecord {
  runId: string;
  attempt: number;
  checkId: string;
  argv: string[];
  status: CheckStatus;
  exitCode: number | null;
  measuredValue: number | null;
  durationMs: number;
  /** Where the redacted output is stored in the run log (`run_event:<seq>`). */
  outputRef: string | null;
  createdAt: string;
}

export interface CheckStore {
  checkConfirmation(projectId: string): { fingerprint: string } | undefined;
  saveCheckResults(runId: string, records: readonly CheckResultRecord[]): void;
  /** Run log entries (structurally a `RunEventRecord` of type `output`). */
  appendEvents(runId: string, events: { seq: number; ts: string; type: 'output'; payload: { type: 'output'; text: string } }[]): void;
}

export interface CheckRunnerDeps {
  processes: CheckProcesses;
  store: CheckStore;
  now(): string;
  /** Milliseconds for durations (tests). */
  clock?(): number;
}

export interface CheckRunInput {
  runId: string;
  projectId: string;
  checks: readonly CheckCommand[];
  /** The run's worktree or snapshot workspace — never the main workspace. */
  cwd: string;
  /** The agent environment without provider secrets. */
  env: Record<string, string>;
  redact(text: string): string;
  /** Next sequence number of the run's event log. */
  nextSeq(): number;
  onProgress?(done: number, total: number): void;
  /** 1 after the run; +1 per *Run checks now* (US-124). */
  attempt?: number;
}

/** The agent environment without provider secrets (check commands never see credentials, ADR-028). */
export function withoutSecrets(env: Record<string, string>, secrets: readonly string[]): Record<string, string> {
  return Object.fromEntries(Object.entries(env).filter(([, value]) => !secrets.includes(value)));
}

/** SHA-256 of the normalised declared check list (order matters; key order does not). */
export function checkFingerprint(checks: readonly CheckCommand[]): string {
  const normalised = checks.map((c) => ({
    id: c.id,
    argv: c.argv,
    timeoutSec: c.timeoutSec ?? null,
    passCondition: c.passCondition
      ? { pattern: c.passCondition.pattern, min: c.passCondition.min ?? null, max: c.passCondition.max ?? null }
      : null,
  }));
  return createHash('sha256').update(JSON.stringify(normalised)).digest('hex');
}

/** US-123 AC-4: passed = exit code 0 and, if declared, the measured value of the pass condition within min/max. */
export function evaluateCheck(
  check: CheckCommand,
  result: CheckProcessResult,
): { status: CheckStatus; exitCode: number | null; measuredValue: number | null } {
  if (result.kind === 'timed_out') return { status: 'timed_out', exitCode: null, measuredValue: null };
  if (result.kind === 'error') return { status: 'error', exitCode: null, measuredValue: null };
  let measuredValue: number | null = null;
  let conditionMet = true;
  if (check.passCondition) {
    const match = new RegExp(check.passCondition.pattern, 'm').exec(result.output);
    const value = match?.[1] !== undefined ? Number(match[1]) : NaN;
    measuredValue = Number.isFinite(value) ? value : null;
    const { min, max } = check.passCondition;
    conditionMet = measuredValue !== null && (min === undefined || measuredValue >= min) && (max === undefined || measuredValue <= max);
  }
  return { status: result.exitCode === 0 && conditionMet ? 'passed' : 'failed', exitCode: result.exitCode, measuredValue };
}

function headline(check: CheckCommand, result: CheckProcessResult, status: CheckStatus, timeoutS: number): string {
  const command = check.argv.join(' ');
  if (result.kind === 'timed_out') return `[check ${check.id}] ${command} — timed out after ${timeoutS} s`;
  if (result.kind === 'error') return `[check ${check.id}] ${command} — could not start: ${result.message}`;
  return `[check ${check.id}] ${command} — ${status} (exit code ${result.exitCode})`;
}

export class CheckRunner {
  constructor(private readonly deps: CheckRunnerDeps) {}

  /** Runs (or, without a matching confirmation, only records) the checks; resolves with the stored results. */
  async run(input: CheckRunInput): Promise<CheckResultRecord[]> {
    const { deps } = this;
    const attempt = input.attempt ?? 1;
    const record = (check: CheckCommand, fields: Partial<CheckResultRecord>): CheckResultRecord => ({
      runId: input.runId,
      attempt,
      checkId: check.id,
      argv: [...check.argv],
      status: 'awaiting_confirmation',
      exitCode: null,
      measuredValue: null,
      durationMs: 0,
      outputRef: null,
      createdAt: deps.now(),
      ...fields,
    });

    const confirmed = deps.store.checkConfirmation(input.projectId)?.fingerprint;
    if (confirmed !== checkFingerprint(input.checks)) {
      const results = input.checks.map((c) => record(c, {}));
      deps.store.saveCheckResults(input.runId, results);
      return results;
    }

    const clock = deps.clock ?? Date.now;
    const results: CheckResultRecord[] = [];
    input.onProgress?.(0, input.checks.length);
    for (const check of input.checks) {
      const timeoutS = check.timeoutSec ?? DEFAULT_CHECK_TIMEOUT_S;
      const started = clock();
      const outcome = await deps.processes
        .run([...check.argv], { cwd: input.cwd, env: input.env, timeoutMs: timeoutS * 1000 })
        .catch((e: unknown): CheckProcessResult => ({ kind: 'error', message: e instanceof Error ? e.message : String(e) }));
      const durationMs = Math.max(0, clock() - started);
      const evaluated = evaluateCheck(check, outcome);
      const output = outcome.kind === 'error' ? '' : outcome.output.slice(-MAX_OUTPUT);
      const seq = input.nextSeq();
      const text = input.redact(`${headline(check, outcome, evaluated.status, timeoutS)}\n${output}`);
      deps.store.appendEvents(input.runId, [{ seq, ts: deps.now(), type: 'output', payload: { type: 'output', text } }]);
      results.push(record(check, { ...evaluated, durationMs, outputRef: `run_event:${seq}` }));
      input.onProgress?.(results.length, input.checks.length);
    }
    deps.store.saveCheckResults(input.runId, results);
    return results;
  }
}
