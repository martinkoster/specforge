// SPDX-License-Identifier: Apache-2.0
// US-238 AC-2 / US-239 AC-1 (D52, NFR-033): every stylesheet uses the radius token of the element's role, and the
// third-party views (CodeMirror, Milkdown, React Flow, Radix pop-ups) are overridden with the same tokens.
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { editorThemeSpec } from '../src/specs/editor-theme.js';

const STYLES = join(__dirname, '..', 'src', 'styles');

function cssFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? cssFiles(join(dir, e.name)) : e.name.endsWith('.css') ? [join(dir, e.name)] : [],
  );
}

/** Radius token per selector, over every stylesheet (last declaration wins). */
function radii(): Map<string, string> {
  const result = new Map<string, string>();
  for (const file of cssFiles(STYLES)) {
    const css = readFileSync(file, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
    for (const m of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
      const radius =
        /(?:^|[;\s])border-radius:\s*([^;]+);/.exec(m[2]!)?.[1]?.trim() ?? /--xy-node-border-radius:\s*([^;]+);/.exec(m[2]!)?.[1]?.trim();
      if (!radius) continue;
      for (const selector of m[1]!.split(',').map((s) => s.trim().replace(/\s+/g, ' '))) result.set(selector, radius);
    }
  }
  return result;
}

const BOX = 'var(--radius-box)';
const CONTROL = 'var(--radius-control)';
const ROUND = 'var(--radius-round)';

describe('US-238 AC-2: radius by element role', () => {
  const map = radii();
  it.each([
    ['.card', BOX],
    ['.column', BOX],
    ['.dashboard-widget', BOX],
    ['.focus-zone', BOX],
    ['.callout', BOX],
    ['.permission-prompt', BOX],
    ['.protected-block', BOX],
    ['.rendered-editor-content pre', BOX],
    ['.table-toolbar', BOX],
    ['.dialog', BOX],
    ['.menu', BOX],
    ['.tooltip', BOX],
    ['.toast', BOX],
    ['.start-card', BOX],
    ['.setup-panel', BOX],
    ['.graph-canvas .react-flow', BOX],
  ])('box %s → %s', (selector, token) => expect(map.get(selector), selector).toBe(token));

  it.each([
    ['.btn', CONTROL],
    ['.textarea', CONTROL],
    ['.badge', CONTROL],
    ['.pill', CONTROL],
    ['.tag', CONTROL],
    ['.tab', CONTROL],
    ['.segmented-option', CONTROL],
    ['.nav-item', CONTROL],
    ['.focus-chip', CONTROL],
    ['.menu-item', CONTROL],
    ['.property-chip', CONTROL],
  ])('control %s → %s', (selector, token) => expect(map.get(selector), selector).toBe(token));

  it.each([
    ['.switch input', ROUND],
    ['.stage-dot', ROUND],
    ['.question-dot', ROUND],
    ['.unsaved-dot', ROUND],
    [".btn[aria-busy='true']::after", ROUND],
  ])('round %s → %s', (selector, token) => expect(map.get(selector), selector).toBe(token));
});

describe('US-239 AC-1: third-party views use the radius tokens', () => {
  it('CodeMirror tooltips, autocomplete, panels, buttons, text fields and fold markers', () => {
    expect(editorThemeSpec['.cm-tooltip']).toMatchObject({ borderRadius: BOX });
    expect(editorThemeSpec['.cm-tooltip-autocomplete > ul > li']).toMatchObject({ borderRadius: BOX });
    expect(editorThemeSpec['.cm-panels']).toMatchObject({ borderRadius: BOX });
    expect(editorThemeSpec['.cm-button']).toMatchObject({ borderRadius: CONTROL, backgroundImage: 'none' });
    expect(editorThemeSpec['.cm-textfield']).toMatchObject({ borderRadius: CONTROL });
    expect(editorThemeSpec['.cm-foldPlaceholder']).toMatchObject({ borderRadius: CONTROL });
    expect(editorThemeSpec['.cm-collapsedLines']).toMatchObject({ borderRadius: BOX });
  });

  it('React Flow nodes, controls and minimap; Milkdown images and tables', () => {
    const map = radii();
    expect(map.get('.graph-canvas .react-flow__node')).toBe(BOX);
    expect(map.get('.graph-canvas .react-flow__controls')).toBe(BOX);
    expect(map.get('.graph-canvas .react-flow__controls-button')).toBe(CONTROL);
    expect(map.get('.graph-canvas .react-flow__minimap')).toBe(BOX);
    expect(map.get('.rendered-editor-content img')).toBe(BOX);
    expect(map.get('.rendered-editor-content table')).toBe(BOX);
    expect(map.get('.markdown-preview img')).toBe(BOX);
  });
});
