// SPDX-License-Identifier: Apache-2.0
// @vitest-environment happy-dom
// US-189 (FR-164): a Blocked reason of several blocker lines is a list on the card, in the drawer and in the import
// summary; US-186 AC-3: the summary counts the stories that only wait for dependencies.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanupChecked } from './styled-controls.js';
import { KanbanBoard, type BoardData } from '../src/board/KanbanBoard.js';
import { ImportSummaryDialog } from '../src/projects/ImportSummaryDialog.js';
import { blockedTitle } from '../src/board/StoryCard.js';

afterEach(cleanupChecked);

type Card = BoardData['columns'][number]['cards'][number];
const card = (storyId: string, overrides: Partial<Card> = {}): Card => ({
  storyId,
  title: `Story ${storyId}`,
  size: 'M',
  approval: 'approved',
  status: 'backlog',
  subState: 'none',
  queueReason: null,
  waitingFor: [],
  statusNotice: null,
  dependsOn: [],
  related: [],
  ...overrides,
});

const board = (cards: Card[]): BoardData => ({
  columns: [
    { status: 'backlog', cards },
    { status: 'ready', cards: [] },
    { status: 'in_progress', cards: [] },
    { status: 'review', cards: [] },
    { status: 'done', cards: [] },
  ],
  queue: [],
  slots: { active: 0, limit: 3 },
});

describe('US-189 AC-1/AC-3: several blocker lines as a list', () => {
  it('the card lists each line; a single line stays a paragraph; the badge title joins the lines', () => {
    render(
      <KanbanBoard
        board={board([card('US-001', { blocked: 'ADR-001 open.\nTeam open.' }), card('US-002', { blocked: 'One reason' })])}
        onMove={vi.fn()}
      />,
    );
    const first = screen.getByRole('article', { name: 'US-001 Story US-001' });
    const items = within(within(first).getByRole('list', { name: 'Blocked reasons' })).getAllByRole('listitem');
    expect(items.map((i) => i.textContent)).toEqual(['ADR-001 open.', 'Team open.']);
    expect(within(first).getByText('Blocked').closest('.badge')).toHaveAttribute('title', 'Blocked: ADR-001 open; Team open');
    const second = screen.getByRole('article', { name: 'US-002 Story US-002' });
    expect(within(second).queryByRole('list', { name: 'Blocked reasons' })).toBeNull();
    expect(within(second).getByText('One reason')).toBeInTheDocument();
    expect(blockedTitle('')).toBe('Blocked');
  });

  it('the drawer lists each line', async () => {
    render(
      <KanbanBoard board={board([card('US-001', { blocked: 'ADR-001 open.\nTeam open.' })])} onMove={vi.fn()} onBlockedAction={vi.fn()} />,
    );
    await userEvent.click(screen.getByRole('button', { name: 'Open US-001' }));
    const drawer = await screen.findByRole('dialog');
    const items = within(within(drawer).getAllByRole('list', { name: 'Blocked reasons' })[0]!).getAllByRole('listitem');
    expect(items.map((i) => i.textContent)).toEqual(['ADR-001 open.', 'Team open.']);
  });

  it('the import summary lists each line per story and counts the stories that only wait for dependencies', () => {
    render(
      <ImportSummaryDialog
        summary={{
          kinds: { story: 3 },
          unmatched: [],
          supporting: [],
          statusValues: [],
          columns: { backlog: 3, ready: 0, in_progress: 0, review: 0, done: 0 },
          blocked: [
            { storyId: 'US-003', reason: 'ADR-001 open.\nTeam open.' },
            { storyId: 'US-004', reason: '' },
          ],
          dependencyWaits: ['US-002'],
          epicNames: [],
          issues: [],
        }}
        onClose={vi.fn()}
      />,
    );
    const story = screen.getByText('US-003').closest('li')!;
    expect(within(within(story).getByRole('list', { name: 'Blocked reasons' })).getAllByRole('listitem')).toHaveLength(2);
    expect(screen.getByText('US-004')).toBeInTheDocument();
    expect(screen.getByText('1 story only waits for dependencies (no Blocked marker): US-002')).toBeInTheDocument();
  });
});

describe('US-189 AC-2: the Backlog header in a narrow column', () => {
  it('wraps the heading instead of overflowing; the n blocked pill keeps its words on one line', () => {
    const css = readFileSync(join(__dirname, '..', 'src', 'styles', 'areas', 'kanban.css'), 'utf8');
    expect(css).toMatch(/\.column h2 \{[^}]*flex-wrap: wrap/);
    expect(css).toMatch(/\.column h2 \.pill \{[^}]*flex-shrink: 0;[^}]*white-space: nowrap/);
  });
});
