// SPDX-License-Identifier: Apache-2.0
// CheckService (US-124, FR-131, UC-052 2a): the declared check commands of a project and their confirmation, and
// *Confirm and run checks* for a run in Review — in the same execution space, as the next attempt.
import type { RunKind } from '../ports/agent-adapter.js';
import type { RunStatus } from '../scheduling/ports.js';
import { createRedactor } from '../secrets/redactor.js';
import type { SkillSource } from '../skills/skill-service.js';
import type { CheckCommand } from '../skills/skills.js';
import { checkFingerprint, withoutSecrets, type CheckResultRecord, type CheckRunInput } from './check-runner.js';

export interface CheckServiceDeps {
  skills: SkillSource;
  store: {
    checkConfirmation(projectId: string): { fingerprint: string; commands: CheckCommand[]; confirmedAt: string } | undefined;
    confirmChecks(projectId: string, fingerprint: string, commands: readonly CheckCommand[], at: string): void;
    checkResults(runId: string): CheckResultRecord[];
    run(
      runId: string,
    ): { id: string; projectId: string; storyId: string | null; kind: RunKind; status: RunStatus; lastEventSeq: number } | undefined;
  };
  runner: { run(input: CheckRunInput): Promise<CheckResultRecord[]> };
  /** Working directory of the run's execution space while it still exists (worktree / snapshot workspace). */
  space(runId: string): Promise<{ cwd: string } | undefined>;
  storyStatus(projectId: string, storyId: string): string | undefined;
  /** Agent environment and its secret values (the checks get it without the secrets). */
  env(projectId: string): Promise<{ env: Record<string, string>; secrets: string[] }>;
  now(): string;
}

export interface PendingChecks {
  checks: CheckCommand[];
  fingerprint: string;
  /** `none`: no checks declared; `changed`: a different list was confirmed before. */
  state: 'none' | 'unconfirmed' | 'changed' | 'confirmed';
  confirmedAt: string | null;
}

export type CheckRunNowResult = { ok: true; results: CheckResultRecord[] } | { ok: false; error: string };

export class CheckService {
  constructor(private readonly deps: CheckServiceDeps) {}

  /** US-124 AC-1/AC-4: the declared list with its exact argument lists and its confirmation state. */
  async pending(projectId: string): Promise<PendingChecks> {
    const { checks } = await this.deps.skills.resolve(projectId, 'implementation');
    const fingerprint = checkFingerprint(checks);
    const confirmed = this.deps.store.checkConfirmation(projectId);
    const state =
      checks.length === 0 ? 'none' : !confirmed ? 'unconfirmed' : confirmed.fingerprint === fingerprint ? 'confirmed' : 'changed';
    return { checks, fingerprint, state, confirmedAt: state === 'confirmed' ? confirmed!.confirmedAt : null };
  }

  /** US-124 AC-2: confirms exactly the list the user saw (its fingerprint); machine-local. */
  async confirm(projectId: string, fingerprint: string): Promise<{ ok: true } | { ok: false; error: string }> {
    const current = await this.pending(projectId);
    if (current.fingerprint !== fingerprint)
      return { ok: false, error: 'The check commands changed since they were shown. Review the current list and confirm again.' };
    this.deps.store.confirmChecks(projectId, fingerprint, current.checks, this.deps.now());
    return { ok: true };
  }

  /** US-124 AC-3: runs the confirmed checks again for a run in Review (attempt + 1, same execution space). */
  async runNow(runId: string): Promise<CheckRunNowResult> {
    const { deps } = this;
    const run = deps.store.run(runId);
    if (!run) return { ok: false, error: `Unknown run ${runId}.` };
    if (run.kind !== 'implement' && run.kind !== 'correct')
      return { ok: false, error: 'Checks run only for implementation and correction runs.' };
    if (!run.storyId || deps.storyStatus(run.projectId, run.storyId) !== 'review')
      return { ok: false, error: 'Checks can be run again only while the story is in Review.' };
    const pending = await this.pending(run.projectId);
    if (pending.state === 'none') return { ok: false, error: 'The implementation skill declares no check commands.' };
    if (pending.state !== 'confirmed') return { ok: false, error: 'Confirm the check commands first.' };
    const space = await deps.space(runId);
    if (!space) return { ok: false, error: "The run's execution space no longer exists." };
    const { env, secrets } = await deps.env(run.projectId);
    const redactor = createRedactor(secrets);
    const attempt = Math.max(0, ...deps.store.checkResults(runId).map((r) => r.attempt)) + 1;
    let seq = run.lastEventSeq;
    const results = await deps.runner.run({
      runId,
      projectId: run.projectId,
      checks: pending.checks,
      cwd: space.cwd,
      env: withoutSecrets(env, secrets),
      redact: (text) => redactor.text(text),
      nextSeq: () => ++seq,
      attempt,
    });
    return { ok: true, results };
  }
}
