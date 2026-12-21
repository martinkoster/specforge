// SPDX-License-Identifier: Apache-2.0
// @vitest-environment happy-dom
// US-223 – US-226 (D50, FR-188, ui_design_concept.md §4.1, §4.2, §8.10): tinted shell, blue emphasis on what waits for
// the user, where the user is and the board structure. US-227 AC-3: the gallery shows every emphasised state.
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { KanbanBoard } from '../src/board/KanbanBoard.js';
import { ComponentGallery } from '../src/components/ComponentGallery.js';
import { cleanupChecked } from './styled-controls.js';

afterEach(cleanupChecked);

const STYLES = join(__dirname, '..', 'src', 'styles');

function cssFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? cssFiles(join(dir, e.name)) : e.name.endsWith('.css') && e.name !== 'tokens.css' ? [join(dir, e.name)] : [],
  );
}

/** All declarations of a selector across the stylesheets (later files and rules override earlier ones). */
function rule(selector: string): Record<string, string> {
  const result: Record<string, string> = {};
  for (const file of cssFiles(STYLES)) {
    const css = readFileSync(file, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
    for (const m of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
      const selectors = m[1]!.split(',').map((s) => s.trim().replace(/\s+/g, ' '));
      if (!selectors.includes(selector)) continue;
      for (const d of m[2]!.matchAll(/([\w-]+)\s*:\s*([^;]+);/g)) result[d[1]!] = d[2]!.trim().replace(/\s+/g, ' ');
    }
  }
  return result;
}

const card = (storyId: string, status: string) => ({
  storyId,
  title: `Story ${storyId}`,
  status,
  subState: 'none',
  approval: 'approved',
  size: 'S',
  dependsOn: [],
  related: [],
  epicId: null,
  waitingFor: [],
  queueReason: null,
  statusNotice: null,
});

const board = {
  columns: [
    { status: 'backlog', cards: [card('US-001', 'backlog'), card('US-002', 'backlog')] },
    { status: 'ready', cards: [] },
    { status: 'in_progress', cards: [] },
    { status: 'review', cards: [] },
    { status: 'done', cards: [] },
  ],
  queue: [],
  epics: [],
};

describe('US-223: light-blue tinted shell', () => {
  it('AC-1: top bar on --chrome-top, sidebar and columns on --bg-subtle, canvas on --bg; cards and pop-ups stay white', () => {
    expect(rule('.top-bar').background).toBe('var(--chrome-top)');
    expect(rule('.sidebar').background).toBe('var(--bg-subtle)');
    expect(rule('.app-shell').background).toBe('var(--bg)');
    expect(rule('.column').background).toBe('var(--bg-subtle)');
    for (const box of ['.card', '.dialog', '.drawer', '.menu', '.dashboard-widget'])
      expect(rule(box).background, box).toBe('var(--surface)');
  });

  it('AC-2: the active area is a white item with a 3 px accent marker and a semibold accent label, also collapsed', () => {
    expect(rule(".nav-item[aria-current='page']")).toMatchObject({
      background: 'var(--surface)',
      color: 'var(--accent-text)',
      'font-weight': 'var(--weight-semibold)',
    });
    expect(rule(".nav-item[aria-current='page']::before")).toMatchObject({ width: '3px', background: 'var(--accent)' });
    expect(rule('.nav-item:hover').background).toBe('var(--surface-hover)');
    const collapsed = rule(".sidebar[data-collapsed='true'] .nav-item[aria-current='page']::before");
    expect(collapsed.display).toBeUndefined();
  });
});

describe('US-224: blue emphasis on what waits for the user', () => {
  it('AC-1: the focus zone is accent-tinted with a 4 px accent edge and an accent title; its chips are filled accent', () => {
    expect(rule('.focus-zone')).toMatchObject({ background: 'var(--accent-subtle)', 'border-left': '4px solid var(--accent)' });
    expect(rule('.focus-zone-title').color).toBe('var(--accent-text)');
    expect(rule('.focus-chip:not(.btn-ghost)')).toMatchObject({
      '--btn-bg': 'var(--accent)',
      '--btn-bg-hover': 'var(--accent-hover)',
      '--btn-fg': 'var(--on-accent)',
      '--btn-border': 'var(--accent)',
    });
  });

  it('AC-2: the pending-decisions counter is a filled accent pill', () => {
    expect(rule('.pill')).toMatchObject({ background: 'var(--accent)', color: 'var(--on-accent)' });
  });

  it('AC-3: entry points are accent outline buttons', () => {
    expect(rule('.btn-attention')).toMatchObject({
      '--btn-bg': 'var(--surface)',
      '--btn-fg': 'var(--accent-text)',
      '--btn-border': 'var(--accent)',
    });
  });

  it('AC-4: keyboard focus shows the 2 px focus ring', () => {
    expect(rule('.btn:focus-visible').outline).toBe('2px solid var(--focus)');
  });
});

describe('US-225: blue emphasis on where the user is', () => {
  it('AC-1: the current phase step is filled accent; done steps keep the success icon', () => {
    expect(rule('.phase-current')).toMatchObject({ background: 'var(--accent)', color: 'var(--on-accent)' });
    expect(rule('.phase-current .icon').color).toBe('var(--on-accent)');
    expect(rule('.phase-done .icon').color).toBe('var(--success)');
  });

  it('AC-2: active tabs have a 2 px accent underline and accent text; inactive tabs are muted', () => {
    expect(rule('.tab')).toMatchObject({ 'border-bottom': '2px solid transparent', color: 'var(--text-muted)' });
    expect(rule(".tab[aria-selected='true']")).toMatchObject({ 'border-bottom-color': 'var(--accent)', color: 'var(--accent-text)' });
    expect(rule(".editor-tab[aria-selected='true']").color).toBe('var(--accent-text)');
    expect(rule(".stage-section-tab[aria-selected='true']").color).toBe('var(--accent-text)');
  });
});

describe('US-226: blue emphasis in the board structure', () => {
  it('AC-1: column counts are accent pills; a count of 0 stays neutral', () => {
    render(<KanbanBoard board={board as never} onMove={vi.fn(async () => ({ ok: true }))} />);
    expect(within(screen.getByRole('region', { name: 'Backlog (2)' })).getByText('2')).not.toHaveClass('pill-neutral');
    expect(within(screen.getByRole('region', { name: 'Ready (0)' })).getByText('0')).toHaveClass('pill-neutral');
  });

  it('AC-2: the card open in the drawer has a 2 px accent ring', async () => {
    render(<KanbanBoard board={board as never} onMove={vi.fn(async () => ({ ok: true }))} />);
    await userEvent.click(screen.getByRole('button', { name: 'Open US-001' }));
    expect(screen.getByRole('article', { name: 'US-001 Story US-001' })).toHaveClass('card-open');
    expect(screen.getByRole('article', { name: 'US-002 Story US-002' })).not.toHaveClass('card-open');
    expect(rule('.card-open').outline).toBe('2px solid var(--accent)');
    expect(rule('.card-selected').outline).toBe('2px solid var(--accent)');
  });

  it('AC-3: allowed drop targets are accent-tinted with a dashed accent border; gate icons are accent', () => {
    expect(rule('.column-allowed')).toMatchObject({ border: '1px dashed var(--accent)', background: 'var(--accent-subtle)' });
    expect(rule('.column-gate').color).toBe('var(--accent-text)');
  });
});

describe('US-225 AC-3 / US-227 AC-3: the gallery shows every emphasised state', () => {
  it('focus zone, chips, pending pill, stepper, tabs, counts, selected card, drop target and pop-ups', () => {
    const { container } = render(<ComponentGallery />);
    const emphasis = screen.getByRole('region', { name: 'Emphasis' });
    for (const selector of [
      '.focus-zone',
      '.focus-chip.btn-secondary',
      '.pending-decisions .pill',
      '.phase-current',
      '.phase-done',
      ".tab[aria-selected='true']",
      '.pill-neutral',
      '.card-open',
      '.column-allowed',
      '.column-gate',
      '.btn-attention',
    ]) {
      expect(emphasis.querySelector(selector), selector).not.toBeNull();
    }
    const boxes = screen.getByRole('region', { name: 'Boxes and pop-ups' });
    for (const selector of ['.card', '.column', '.dialog', '.drawer', '.menu', '.tooltip', '.toast', '.graph-canvas .react-flow__node']) {
      expect(boxes.querySelector(selector), selector).not.toBeNull();
    }
    expect(container.querySelector('.stage-dot')).not.toBeNull();
  });
});
