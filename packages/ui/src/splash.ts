// SPDX-License-Identifier: Apache-2.0
// Splash screen control (US-143, FR-136, ADR-031): the splash is static markup in index.html; the app fades it out once
// the first screen (setup wizard, start screen or project) is interactive. No minimum display time.

/** Set once when the first screen is interactive (User Timing; read by the startup tests). */
export const FIRST_SCREEN_MARK = 'specforge:first-screen';
/** The splash was in the page when the bundle started, i.e. in the first frame. */
export const SPLASH_SHOWN_MARK = 'specforge:splash-shown';
export const SPLASH_REMOVED_MARK = 'specforge:splash-removed';
/** US-148: prefix of the core's start marks (`specforge:core:<name>`, wall-clock time in `detail.at`). */
export const STARTUP_MARK_PREFIX = 'specforge:core:';

const FADE_MS = 250;

const held = () => {
  try {
    return new URLSearchParams(window.location.search).get('splash') === 'hold';
  } catch {
    return false;
  }
};

const reducedMotion = () => typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Records that the splash is shown (called by the renderer entry before rendering). */
export function noteSplash(doc: Document = document): boolean {
  const shown = doc.getElementById('splash') !== null;
  if (shown && performance.getEntriesByName(SPLASH_SHOWN_MARK).length === 0) performance.mark(SPLASH_SHOWN_MARK);
  return shown;
}

/** Cross-fades the splash into the app and removes it (≤ 300 ms); a no-op without a splash. */
export function dismissSplash(doc: Document = document): void {
  const splash = doc.getElementById('splash');
  if (!splash || splash.classList.contains('splash-leaving') || held()) return;
  let removed = false;
  const remove = () => {
    if (removed) return;
    removed = true;
    splash.remove();
    performance.mark(SPLASH_REMOVED_MARK);
  };
  if (reducedMotion()) return remove();
  splash.classList.add('splash-leaving');
  splash.addEventListener('transitionend', remove, { once: true });
  setTimeout(remove, FADE_MS + 30);
}

/** The first screen is interactive: mark it once, end the taskbar progress (US-144) and dismiss the splash. */
export function markFirstScreen(doc: Document = document): void {
  if (performance.getEntriesByName(FIRST_SCREEN_MARK).length === 0) {
    performance.mark(FIRST_SCREEN_MARK);
    window.specforgeShell?.firstScreen?.();
  }
  dismissSplash(doc);
}

export type StartupStepState = 'pending' | 'running' | 'done' | 'failed' | 'skipped';

/** US-144: the start steps as main reports them (texts are in the page; only the project name is data). */
export interface StartupView {
  steps: { step: 'core' | 'environment' | 'project'; state: StartupStepState }[];
  project: string | null;
  error: { message: string; details: string } | null;
  /** US-148: the core's start marks in wall-clock time (ms since the epoch). */
  marks?: Record<string, number>;
}

/**
 * US-148 AC-1: records each core start mark once as a User Timing mark. The core's clock differs from the page's
 * time origin (the core can start before the page), so the wall-clock time is the mark's `detail.at`.
 */
function recordMarks(marks: Record<string, number> = {}): void {
  for (const [name, at] of Object.entries(marks)) {
    const mark = `${STARTUP_MARK_PREFIX}${name}`;
    if (typeof at === 'number' && performance.getEntriesByName(mark).length === 0) performance.mark(mark, { detail: { at } });
  }
}

/** Shows the start steps, the project name and a failed start on the splash (no-op without a splash). */
export function applyStartup(view: StartupView, bridge: { retry(): void } = { retry: () => undefined }, doc: Document = document): void {
  recordMarks(view.marks);
  const splash = doc.getElementById('splash');
  if (!splash) return;
  for (const { step, state } of view.steps) {
    const hidden = step === 'project' && (state === 'skipped' || view.project === null);
    for (const el of splash.querySelectorAll<HTMLElement>(`[data-step="${step}"]`)) {
      el.dataset.state = state;
      el.hidden = hidden;
    }
  }
  const name = splash.querySelector('.splash-project');
  if (name) name.textContent = view.project ?? '';

  const error = splash.querySelector<HTMLElement>('.splash-error');
  if (!error) return;
  error.hidden = view.error === null;
  const text = error.querySelector('.splash-error-text');
  const details = error.querySelector<HTMLElement>('.splash-error-details');
  if (text) text.textContent = view.error?.message ?? '';
  if (details) {
    details.textContent = view.error?.details ?? '';
    if (!view.error) {
      details.hidden = true;
      const toggle = error.querySelector('[data-action="details"]');
      if (toggle) toggle.textContent = 'Show details';
    }
  }
  // The buttons are wired once; *Retry* always uses the latest bridge.
  retryBridge = bridge;
  if (error.dataset.wired) return;
  error.dataset.wired = 'true';
  const toggle = error.querySelector('[data-action="details"]');
  toggle?.addEventListener('click', () => {
    if (!details) return;
    details.hidden = !details.hidden;
    toggle.textContent = details.hidden ? 'Show details' : 'Hide details';
  });
  error.querySelector('[data-action="retry"]')?.addEventListener('click', () => retryBridge.retry());
}

let retryBridge: { retry(): void } = { retry: () => undefined };
