// SPDX-License-Identifier: Apache-2.0
// Start steps on the splash screen (US-144, FR-136, UF-25, ADR-031): the core reports `{ type: 'startup', step, state }`
// on its parent port; main keeps the latest state, delivers it once the page has loaded (like RendererLink), marks a
// failed start and drives the taskbar/dock progress. The page renders its own step texts — only the project name is data.

export const STEPS = ['core', 'environment', 'project'] as const;
export type StartupStep = (typeof STEPS)[number];
export type StepState = 'pending' | 'running' | 'done' | 'failed' | 'skipped';
const REPORTED: readonly StepState[] = ['running', 'done', 'failed', 'skipped'];

export interface StartupReport {
  step: StartupStep;
  state: StepState;
  project?: string;
}

/** US-148: start marks of the core, in wall-clock time (ms since the epoch). */
export const MARKS = ['core-spawned', 'modules-loaded', 'database-open', 'ready', 'reopen-done'] as const;
export type StartupMarkName = (typeof MARKS)[number];

export interface StartupMark {
  name: StartupMarkName;
  at: number;
}

export interface StartupState {
  steps: { step: StartupStep; state: StepState }[];
  /** Name of the project being reopened (null without one). */
  project: string | null;
  error: { message: string; details: string } | null;
  /** US-148: the core's start marks so far (the renderer records them as User Timing marks). */
  marks: Partial<Record<StartupMarkName, number>>;
}

const PROJECT_NAME_LIMIT = 200;

/** A start step message from the core, or null for anything else. */
export function parseStartupMessage(message: unknown): StartupReport | null {
  if (typeof message !== 'object' || message === null) return null;
  const m = message as { type?: unknown; step?: unknown; state?: unknown; project?: unknown };
  if (m.type !== 'startup' || !STEPS.includes(m.step as StartupStep) || !REPORTED.includes(m.state as StepState)) return null;
  return {
    step: m.step as StartupStep,
    state: m.state as StepState,
    ...(typeof m.project === 'string' ? { project: m.project.slice(0, PROJECT_NAME_LIMIT) } : {}),
  };
}

/** US-148: a start mark message from the core (`{ type: 'startup-mark', name, at }`), or null for anything else. */
export function parseStartupMark(message: unknown): StartupMark | null {
  if (typeof message !== 'object' || message === null) return null;
  const m = message as { type?: unknown; name?: unknown; at?: unknown };
  if (m.type !== 'startup-mark' || !MARKS.includes(m.name as StartupMarkName)) return null;
  if (typeof m.at !== 'number' || !Number.isFinite(m.at)) return null;
  return { name: m.name as StartupMarkName, at: m.at };
}

const initial = (): StartupState => ({
  steps: [
    { step: 'core', state: 'running' },
    { step: 'environment', state: 'pending' },
    { step: 'project', state: 'pending' },
  ],
  project: null,
  error: null,
  marks: {},
});

export class StartupTracker {
  private state: StartupState = initial();
  private isLoaded = false;

  constructor(private readonly send: (state: StartupState) => void) {}

  current(): StartupState {
    return this.state;
  }

  /** The page has loaded: deliver the steps reported meanwhile. */
  loaded(): void {
    this.isLoaded = true;
    this.send(this.state);
  }

  report(report: StartupReport): void {
    this.update({
      ...this.state,
      steps: this.state.steps.map((s) => (s.step === report.step ? { step: s.step, state: report.state } : s)),
      project: report.project ?? this.state.project,
    });
  }

  /** US-148: a start mark of the core; the first time of each mark counts. */
  mark(mark: StartupMark): void {
    if (this.state.marks[mark.name] !== undefined) return;
    this.update({ ...this.state, marks: { ...this.state.marks, [mark.name]: mark.at } });
  }

  /** The start failed: the running step (or the first one not done) is failed, with the error. */
  fail(message: string, details: string): void {
    const at =
      this.state.steps.find((s) => s.state === 'running') ?? this.state.steps.find((s) => s.state !== 'done' && s.state !== 'skipped');
    this.update({
      ...this.state,
      steps: this.state.steps.map((s) => (s === at ? { step: s.step, state: 'failed' } : s)),
      error: { message, details },
    });
  }

  /** *Retry*: the core starts again. */
  reset(): void {
    this.update(initial());
  }

  private update(next: StartupState): void {
    this.state = next;
    if (this.isLoaded) this.send(next);
  }
}

interface ProgressWindow {
  setProgressBar(progress: number, options?: { mode: 'indeterminate' | 'error' | 'normal' | 'paused' | 'none' }): void;
  isDestroyed(): boolean;
}

/** AC-4: indeterminate taskbar (Windows) / dock (macOS) progress while starting. */
export class TaskbarProgress {
  private active = false;

  constructor(private readonly window: ProgressWindow) {}

  start(): void {
    if (this.window.isDestroyed()) return;
    this.active = true;
    this.window.setProgressBar(2, { mode: 'indeterminate' });
  }

  /** The first screen is interactive. */
  done(): void {
    if (!this.active || this.window.isDestroyed()) return;
    this.active = false;
    this.window.setProgressBar(-1);
  }

  failed(): void {
    if (this.window.isDestroyed()) return;
    this.active = true;
    this.window.setProgressBar(1, { mode: 'error' });
  }
}
