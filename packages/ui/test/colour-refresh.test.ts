// SPDX-License-Identifier: Apache-2.0
// US-222 (D50, FR-188, NFR-020, NFR-033): blue accent palette, tinted light surfaces and teal info status in the tokens.
// US-227 AC-4: ui_design_concept.md §2.1 and tokens.css agree.
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = join(__dirname, '..', '..', '..');
const TOKENS = readFileSync(join(__dirname, '..', 'src', 'styles', 'tokens.css'), 'utf8');
const CONCEPT = readFileSync(join(ROOT, 'spec', '03_design', 'functional_design', 'ui_design_concept.md'), 'utf8');

/** Hex token values of the light (:root) and the dark (prefers-color-scheme) block; dark inherits unset light values. */
function themeTokens(css = TOKENS): { light: Record<string, string>; dark: Record<string, string> } {
  const darkStart = css.indexOf('@media (prefers-color-scheme: dark)');
  const read = (text: string) =>
    Object.fromEntries([...text.matchAll(/(--[\w-]+):\s*(#[0-9a-f]{6});/gi)].map((m) => [m[1]!, m[2]!.toLowerCase()]));
  const light = read(css.slice(0, darkStart));
  return { light, dark: { ...light, ...read(css.slice(darkStart)) } };
}

function contrast(a: string, b: string): number {
  const lum = (hex: string) => {
    const [r, g, bl] = [1, 3, 5]
      .map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
      .map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r! + 0.7152 * g! + 0.0722 * bl!;
  };
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
  return (hi! + 0.05) / (lo! + 0.05);
}

const THEMES = Object.entries(themeTokens());
const TEXT = ['--text', '--text-muted', '--text-subtle', '--accent-text', '--success', '--warning', '--danger', '--info', '--review'];
const BACKGROUNDS = ['--bg', '--bg-subtle', '--surface', '--surface-selected', '--accent-subtle'];

describe('US-222 AC-1: D50 token values', () => {
  it('holds the light values of ui_design_concept.md §2.1', () => {
    const { light } = themeTokens();
    expect(light).toMatchObject({
      '--bg': '#f3f7fc',
      '--bg-subtle': '#e8f1fb',
      '--chrome-top': '#e3eefa',
      '--surface': '#ffffff',
      '--surface-selected': '#dcebfb',
      '--accent': '#1a6fd1',
      '--accent-text': '#0f5bb5',
      '--focus': '#1a6fd1',
      '--info': '#0b6680',
      '--info-subtle': '#e6f4f7',
    });
  });

  it('dark keeps its neutral surfaces and changes only the accent and info to blue and teal', () => {
    const { dark } = themeTokens();
    expect(dark).toMatchObject({
      '--bg': '#0c0c0e',
      '--bg-subtle': '#141417',
      '--chrome-top': '#0c0c0e',
      '--surface': '#18181b',
      '--accent': '#1f6fd6',
      '--accent-text': '#8cc2ff',
      '--focus': '#5aa2f5',
      '--info': '#2dd4bf',
    });
  });
});

describe('US-222 AC-2: contrast of every text token on every background (NFR-020)', () => {
  it.each(THEMES)('%s: text ≥ 4.5:1, white on accent ≥ 4.5:1, focus and strong border ≥ 3:1', (_name, theme) => {
    for (const text of TEXT) {
      for (const bg of BACKGROUNDS) {
        expect(contrast(theme[text]!, theme[bg]!), `${text} on ${bg}`).toBeGreaterThanOrEqual(4.5);
      }
    }
    expect(contrast(theme['--on-accent']!, theme['--accent']!)).toBeGreaterThanOrEqual(4.5);
    // The hover colour is also a lasting state (an expanded focus chip), so white stays readable on it.
    expect(contrast(theme['--on-accent']!, theme['--accent-hover']!), '--on-accent on --accent-hover').toBeGreaterThanOrEqual(4.5);
    for (const bg of ['--bg', '--bg-subtle', '--surface', '--chrome-top']) {
      expect(contrast(theme['--focus']!, theme[bg]!), `--focus on ${bg}`).toBeGreaterThanOrEqual(3);
      expect(contrast(theme['--border-strong']!, theme[bg]!), `--border-strong on ${bg}`).toBeGreaterThanOrEqual(3);
    }
  });
});

describe('US-222 AC-3: no indigo left', () => {
  const INDIGO = /#(4f46e5|4338ca|6366f1|818cf8|a5b4fc|eef2ff|1e1b4b)\b/i;
  function* sources(dir: string): Generator<string> {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      if (['node_modules', 'dist', 'coverage'].includes(entry.name)) continue;
      const path = join(dir, entry.name);
      if (entry.isDirectory()) yield* sources(path);
      else if (/\.(css|tsx?|html|cjs)$/.test(entry.name)) yield path;
    }
  }

  it('only the categorical --epic-0 may still be indigo', () => {
    const hits: string[] = [];
    for (const dir of ['packages/ui/src', 'packages/ui/index.html', 'packages/main/src'].map((p) => join(ROOT, p))) {
      const files = dir.endsWith('.html') ? [dir] : [...sources(dir)];
      for (const file of files) {
        readFileSync(file, 'utf8')
          .split('\n')
          .forEach((line, i) => {
            if (INDIGO.test(line) && !/--epic-0:/.test(line)) hits.push(`${file}:${i + 1}`);
          });
      }
    }
    expect(hits).toEqual([]);
  });
});

describe('US-227 AC-4: the concept and the token file agree', () => {
  it('every token of the §2.1 table has the documented light and dark value', () => {
    const section = CONCEPT.slice(CONCEPT.indexOf('### 2.1'), CONCEPT.indexOf('### 2.2'));
    const documented: Array<[string, string, string]> = [];
    for (const row of section.split('\n').filter((l) => l.startsWith('| `--'))) {
      const cells = row.split('|').map((c) => c.trim());
      const names = [...cells[1]!.matchAll(/`(--[\w-]+)`/g)].map((m) => m[1]!);
      const light = [...cells[3]!.matchAll(/#[0-9a-f]{6}/gi)].map((m) => m[0].toLowerCase());
      const dark = [...cells[4]!.matchAll(/#[0-9a-f]{6}/gi)].map((m) => m[0].toLowerCase());
      names.forEach((name, i) => documented.push([name, light[i]!, dark[i]!]));
    }
    expect(documented.length).toBeGreaterThanOrEqual(25);
    const { light, dark } = themeTokens();
    for (const [name, l, d] of documented) {
      expect(light[name], `light ${name}`).toBe(l);
      expect(dark[name], `dark ${name}`).toBe(d);
    }
  });
});
