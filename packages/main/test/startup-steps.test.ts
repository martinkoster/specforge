// SPDX-License-Identifier: Apache-2.0
// US-144 (FR-136, UF-25): main keeps the start steps reported by the core, delivers them to the page once it has
// loaded, marks a failed start and drives the taskbar/dock progress.
import { describe, expect, it, vi } from 'vitest';
import { StartupTracker, TaskbarProgress, parseStartupMessage } from '../src/startup-steps.js';

describe('US-144 AC-2: start step messages from the core', () => {
  it('accepts well-formed reports only', () => {
    expect(parseStartupMessage({ type: 'startup', step: 'project', state: 'running', project: 'Tasks' })).toEqual({
      step: 'project',
      state: 'running',
      project: 'Tasks',
    });
    expect(parseStartupMessage({ type: 'startup', step: 'core', state: 'done' })).toEqual({ step: 'core', state: 'done' });
    expect(parseStartupMessage({ type: 'startup', step: 'nope', state: 'done' })).toBeNull();
    expect(parseStartupMessage({ type: 'startup', step: 'core', state: 'weird' })).toBeNull();
    expect(parseStartupMessage({ type: 'ready' })).toBeNull();
    expect(parseStartupMessage({ type: 'startup', step: 'project', state: 'running', project: 'x'.repeat(500) })?.project).toHaveLength(
      200,
    );
  });
});

describe('US-144 AC-1/AC-2: the steps reach the page, also those reported before it loaded', () => {
  it('starts with the core running, buffers until loaded, then sends every change', () => {
    const send = vi.fn();
    const tracker = new StartupTracker(send);
    expect(tracker.current().steps).toEqual([
      { step: 'core', state: 'running' },
      { step: 'environment', state: 'pending' },
      { step: 'project', state: 'pending' },
    ]);
    tracker.report({ step: 'core', state: 'done' });
    tracker.report({ step: 'project', state: 'running', project: 'Task Manager' });
    expect(send).not.toHaveBeenCalled();

    tracker.loaded();
    expect(send).toHaveBeenCalledTimes(1);
    expect(send.mock.calls[0]![0]).toEqual({
      steps: [
        { step: 'core', state: 'done' },
        { step: 'environment', state: 'pending' },
        { step: 'project', state: 'running' },
      ],
      project: 'Task Manager',
      error: null,
    });
    tracker.report({ step: 'environment', state: 'running' });
    expect(send).toHaveBeenCalledTimes(2);
    expect(send.mock.calls[1]![0].steps[1]).toEqual({ step: 'environment', state: 'running' });
  });
});

describe('US-144 AC-3: a failed start', () => {
  it('marks the running step failed with the error; a retry starts over', () => {
    const send = vi.fn();
    const tracker = new StartupTracker(send);
    tracker.loaded();
    tracker.report({ step: 'core', state: 'done' });
    tracker.report({ step: 'environment', state: 'running' });
    tracker.fail('SpecForge could not start its core.', 'Error: database is locked');
    const failed = send.mock.calls.at(-1)![0];
    expect(failed.steps[1]).toEqual({ step: 'environment', state: 'failed' });
    expect(failed.error).toEqual({ message: 'SpecForge could not start its core.', details: 'Error: database is locked' });

    tracker.reset();
    expect(send.mock.calls.at(-1)![0]).toEqual({
      steps: [
        { step: 'core', state: 'running' },
        { step: 'environment', state: 'pending' },
        { step: 'project', state: 'pending' },
      ],
      project: null,
      error: null,
    });
  });

  it('a failure before any step ran marks the core step', () => {
    const tracker = new StartupTracker(vi.fn());
    tracker.fail('SpecForge could not start its core.', '');
    expect(tracker.current().steps[0]).toEqual({ step: 'core', state: 'failed' });
  });
});

describe('US-144 AC-4: taskbar / dock progress', () => {
  it('is indeterminate while starting and ends with the first screen or the failure', () => {
    const setProgressBar = vi.fn();
    const progress = new TaskbarProgress({ setProgressBar, isDestroyed: () => false });
    progress.start();
    expect(setProgressBar).toHaveBeenLastCalledWith(2, { mode: 'indeterminate' });
    progress.done();
    expect(setProgressBar).toHaveBeenLastCalledWith(-1);
    progress.start();
    progress.failed();
    expect(setProgressBar).toHaveBeenLastCalledWith(1, { mode: 'error' });
    setProgressBar.mockClear();
    progress.done();
    progress.done();
    expect(setProgressBar).toHaveBeenCalledTimes(1);
  });

  it('ignores a destroyed window', () => {
    const setProgressBar = vi.fn();
    new TaskbarProgress({ setProgressBar, isDestroyed: () => true }).start();
    expect(setProgressBar).not.toHaveBeenCalled();
  });
});
