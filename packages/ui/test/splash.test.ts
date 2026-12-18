// SPDX-License-Identifier: Apache-2.0
// @vitest-environment happy-dom
// US-143 (FR-136, UF-25, ADR-031): the static splash screen in index.html and its fade-out.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  FIRST_SCREEN_MARK,
  SPLASH_REMOVED_MARK,
  SPLASH_SHOWN_MARK,
  STARTUP_MARK_PREFIX,
  applyStartup,
  dismissSplash,
  markFirstScreen,
  noteSplash,
} from '../src/splash.js';

const UI = join(__dirname, '..');
const html = readFileSync(join(UI, 'index.html'), 'utf8');
const css = readFileSync(join(UI, 'src', 'styles', 'splash.css'), 'utf8');
const splashMarkup = html.slice(html.indexOf('<div id="splash"'), html.indexOf('<div id="root">'));

function mountSplash() {
  document.body.innerHTML = `${splashMarkup}<div id="root"></div>`;
}

beforeEach(() => {
  performance.clearMarks();
  window.history.replaceState(null, '', '/');
});
afterEach(() => {
  vi.useRealTimers();
  document.body.innerHTML = '';
});

describe('US-143 AC-1: the splash is static markup before the bundle', () => {
  it('index.html links the splash stylesheet in the head and puts the splash before the app root and the script', () => {
    const head = html.slice(0, html.indexOf('</head>'));
    expect(head).toContain('<link rel="stylesheet" href="./src/styles/splash.css" />');
    const splash = html.indexOf('<div id="splash"');
    expect(splash).toBeGreaterThan(0);
    expect(splash).toBeLessThan(html.indexOf('<div id="root">'));
    expect(splash).toBeLessThan(html.indexOf('<script type="module"'));
  });

  it('the renderer notes that the splash was in the page when it started', () => {
    mountSplash();
    expect(noteSplash()).toBe(true);
    expect(performance.getEntriesByName(SPLASH_SHOWN_MARK)).toHaveLength(1);
  });
});

describe('US-143 AC-2: Forge sparks', () => {
  it('the mark draws itself, the hammer strikes, sparks fly, the mark glows and the name shimmers', () => {
    mountSplash();
    const splash = document.getElementById('splash')!;
    expect(splash).toHaveAttribute('role', 'status');
    expect(splash).toHaveAttribute('aria-label', 'Starting SpecForge');
    expect(splash.querySelectorAll('.splash-draw').length).toBeGreaterThanOrEqual(4);
    expect(splash.querySelectorAll('.splash-draw[pathLength="100"]').length).toBe(splash.querySelectorAll('.splash-draw').length);
    expect(splash.querySelectorAll('.splash-spark')).toHaveLength(6);
    expect(splash.querySelector('.splash-hammer')).not.toBeNull();
    expect(splash.querySelector('.splash-name')).toHaveTextContent('SpecForge');
    expect(splash.querySelector('.splash-version')?.textContent).toMatch(/^Version /);
    for (const name of ['splash-draw', 'splash-strike', 'splash-spark', 'splash-glow', 'splash-shimmer']) {
      expect(css).toContain(`@keyframes ${name}`);
    }
    expect(css).toMatch(/\.splash-draw \{[^}]*stroke-dashoffset: 100;[^}]*animation: splash-draw/);
    expect(css).toMatch(/\.splash-mark \{[^}]*animation: splash-glow/);
  });
});

describe('US-143 AC-3: reduced motion', () => {
  it('turns every animation off, draws the mark completely and hides the sparks', () => {
    const block = css.slice(css.indexOf('@media (prefers-reduced-motion: reduce)'));
    expect(block).toMatch(/\.splash-spark,[\s\S]*?animation: none;/);
    expect(block).toMatch(/\.splash-draw \{\s*stroke-dashoffset: 0;/);
    expect(block).toMatch(/\.splash-spark \{\s*display: none;/);
  });
});

describe('US-143 AC-4: theme', () => {
  it('uses the token stylesheet (light and dark from prefers-color-scheme) and tokens only', () => {
    expect(css).toContain("@import './tokens.css';");
    // Bundled first: the app's layer order is declared before the token import.
    expect(css.indexOf('@layer reset, tokens, base, components, areas, utilities;')).toBeLessThan(css.indexOf("@import './tokens.css';"));
    expect(css).toContain(readFileSync(join(UI, 'src', 'styles', 'index.css'), 'utf8').match(/@layer [^;]+;/)![0]);
    expect(css).toMatch(/\.splash \{[^}]*background: var\(--bg\);[^}]*color: var\(--text\);/);
  });
});

describe('US-143 AC-5: the splash fades into the first screen', () => {
  it('fades out and is removed within 300 ms; the first-screen mark is set once', () => {
    // Only timeouts are faked; performance marks stay real.
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    mountSplash();
    markFirstScreen();
    markFirstScreen();
    expect(performance.getEntriesByName(FIRST_SCREEN_MARK)).toHaveLength(1);
    expect(document.getElementById('splash')).toHaveClass('splash-leaving');
    vi.advanceTimersByTime(300);
    expect(document.getElementById('splash')).toBeNull();
    expect(performance.getEntriesByName(SPLASH_REMOVED_MARK)).toHaveLength(1);
    expect(document.getElementById('root')).not.toBeNull();
  });

  it('is removed at once with reduced motion', () => {
    const matchMedia = vi.spyOn(window, 'matchMedia').mockReturnValue({ matches: true } as MediaQueryList);
    mountSplash();
    dismissSplash();
    expect(document.getElementById('splash')).toBeNull();
    matchMedia.mockRestore();
  });

  it('stays with ?splash=hold (tests) and is a no-op without a splash', () => {
    window.history.replaceState(null, '', '/?test=1&splash=hold');
    mountSplash();
    dismissSplash();
    expect(document.getElementById('splash')).not.toHaveClass('splash-leaving');
    document.body.innerHTML = '';
    expect(() => dismissSplash()).not.toThrow();
    expect(noteSplash()).toBe(false);
  });
});

describe('US-143 AC-6: CSS and SVG only, within budget', () => {
  it('has no script and no inline styles; markup and stylesheet are at most 20 KB', () => {
    expect(splashMarkup).not.toMatch(/<script/i);
    expect(splashMarkup).not.toMatch(/\sstyle=/i);
    expect(css).not.toMatch(/url\(/);
    expect(Buffer.byteLength(splashMarkup) + Buffer.byteLength(css)).toBeLessThanOrEqual(20 * 1024);
  });
});

describe('US-144 AC-1: start steps on the splash', () => {
  const steps = (core: string, environment: string, project: string) => [
    { step: 'core' as const, state: core as 'done' },
    { step: 'environment' as const, state: environment as 'done' },
    { step: 'project' as const, state: project as 'done' },
  ];

  it('shows each step as pending / running / done with one progress segment per step', () => {
    mountSplash();
    applyStartup({ steps: steps('done', 'running', 'pending'), project: 'Task Manager', error: null });
    const list = document.querySelector('.splash-steps')!;
    const item = (step: string) => list.querySelector<HTMLElement>(`[data-step="${step}"]`)!;
    expect(item('core').textContent).toContain('Starting SpecForge');
    expect(item('core').dataset.state).toBe('done');
    expect(item('environment').textContent).toContain('Checking environment');
    expect(item('environment').dataset.state).toBe('running');
    expect(item('project').textContent).toContain('Opening “Task Manager”');
    expect(item('project').hidden).toBe(false);
    const segments = [...document.querySelectorAll<HTMLElement>('.splash-progress [data-step]')].filter((s) => !s.hidden);
    expect(segments.map((s) => s.dataset.state)).toEqual(['done', 'running', 'pending']);
  });

  it('omits the project step without a last-opened project', () => {
    mountSplash();
    applyStartup({ steps: steps('done', 'done', 'skipped'), project: null, error: null });
    expect(document.querySelector<HTMLElement>('.splash-steps [data-step="project"]')!.hidden).toBe(true);
    expect(document.querySelector<HTMLElement>('.splash-progress [data-step="project"]')!.hidden).toBe(true);
  });

  it('project names are text, never markup', () => {
    mountSplash();
    applyStartup({ steps: steps('done', 'done', 'running'), project: '<img src=x onerror=alert(1)>', error: null });
    expect(document.querySelector('.splash-steps img')).toBeNull();
  });
});

describe('US-144 AC-3: a failed start on the splash', () => {
  it('shows the error with Show details and Retry', () => {
    mountSplash();
    const retry = vi.fn();
    applyStartup(
      {
        steps: [
          { step: 'core', state: 'failed' },
          { step: 'environment', state: 'pending' },
          { step: 'project', state: 'pending' },
        ],
        project: null,
        error: { message: 'SpecForge could not start its core.', details: 'Error: database is locked' },
      },
      { retry },
    );
    const error = document.querySelector<HTMLElement>('.splash-error')!;
    expect(error.hidden).toBe(false);
    expect(error.getAttribute('role')).toBe('alert');
    expect(error.textContent).toContain('SpecForge could not start its core.');
    const details = error.querySelector<HTMLElement>('.splash-error-details')!;
    expect(details.hidden).toBe(true);
    const show = [...error.querySelectorAll('button')].find((b) => b.textContent === 'Show details')!;
    show.click();
    expect(details.hidden).toBe(false);
    expect(details.textContent).toBe('Error: database is locked');
    expect(show.textContent).toBe('Hide details');
    [...error.querySelectorAll('button')].find((b) => b.textContent === 'Retry')!.click();
    expect(retry).toHaveBeenCalledTimes(1);

    applyStartup({ steps: [{ step: 'core', state: 'running' }], project: null, error: null }, { retry });
    expect(error.hidden).toBe(true);
  });
});

describe('US-148 AC-1: start marks in the renderer', () => {
  const steps = [
    { step: 'core' as const, state: 'done' as const },
    { step: 'environment' as const, state: 'done' as const },
    { step: 'project' as const, state: 'running' as const },
  ];

  it('records the core marks once as User Timing marks with their wall-clock time', () => {
    mountSplash();
    applyStartup({ steps, project: 'P', error: null, marks: { 'core-spawned': 1000, ready: 1500 } });
    applyStartup({ steps, project: 'P', error: null, marks: { 'core-spawned': 1000, ready: 1500, 'reopen-done': 1700 } });
    const marks = performance.getEntriesByType('mark').filter((m) => m.name.startsWith(STARTUP_MARK_PREFIX));
    expect(marks.map((m) => m.name)).toEqual([
      `${STARTUP_MARK_PREFIX}core-spawned`,
      `${STARTUP_MARK_PREFIX}ready`,
      `${STARTUP_MARK_PREFIX}reopen-done`,
    ]);
    expect((marks[1] as PerformanceMark).detail).toEqual({ at: 1500 });
  });

  it('also without a splash (marks are not tied to the splash markup)', () => {
    applyStartup({ steps, project: null, error: null, marks: { ready: 2 } });
    expect(performance.getEntriesByName(`${STARTUP_MARK_PREFIX}ready`)).toHaveLength(1);
  });
});
