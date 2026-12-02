// SPDX-License-Identifier: Apache-2.0
// @vitest-environment happy-dom
// US-143 (FR-136, UF-25, ADR-031): the static splash screen in index.html and its fade-out.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FIRST_SCREEN_MARK, SPLASH_REMOVED_MARK, SPLASH_SHOWN_MARK, dismissSplash, markFirstScreen, noteSplash } from '../src/splash.js';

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
