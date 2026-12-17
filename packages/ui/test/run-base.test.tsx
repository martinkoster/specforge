// SPDX-License-Identifier: Apache-2.0
// @vitest-environment happy-dom
// D47: US-199 (FR-172) the board names what runs do not see and offers *Commit specification*; US-201 (FR-174) Move to
// Ready offers to remove a Blockers section whose story waits are over.
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanupChecked } from './styled-controls.js';
import { closeFakeCores, fakeCoreWithEvents } from './fake-core.js';
import { KanbanArea } from '../src/board/KanbanArea.js';
import type { BoardData } from '../src/board/KanbanBoard.js';
import { ImportSummaryDialog } from '../src/projects/ImportSummaryDialog.js';

afterEach(() => {
  cleanupChecked();
  closeFakeCores();
});

type Card = BoardData['columns'][number]['cards'][number];
const card: Card = {
  storyId: 'US-018',
  title: 'Login title',
  size: 'S',
  approval: 'approved',
  status: 'backlog',
  subState: 'none',
  queueReason: null,
  waitingFor: [],
  statusNotice: null,
  dependsOn: [],
  related: [],
  blocked: null,
};
const board: BoardData = {
  columns: [
    { status: 'backlog', cards: [card] },
    { status: 'ready', cards: [] },
    { status: 'in_progress', cards: [] },
    { status: 'review', cards: [] },
    { status: 'done', cards: [] },
  ],
  queue: [],
  slots: { active: 0, limit: 3 },
};
const dirty = {
  branch: 'feature/x',
  untrackedSpec: 28,
  skills: 3,
  codeChanges: 31,
  commitPaths: ['.claude/skills/a/SKILL.md', 'spec/04_user_stories/US-018.md'],
};
const clean = { branch: 'feature/x', untrackedSpec: 0, skills: 0, codeChanges: 0, commitPaths: [] };

describe('US-199 (FR-172): what runs do not see', () => {
  it('AC-1/AC-2: names the branch, the uncommitted specification, skills and code; Commit specification commits them', async () => {
    let base: typeof dirty | typeof clean = dirty;
    const commit = vi.fn(async () => {
      base = clean;
      return { ok: true as const, commit: 'abc' };
    });
    const { session } = await fakeCoreWithEvents({
      'board.get': async () => board,
      'specCommit.runBase': async () => base,
      'specCommit.commit': commit,
    });
    const changed = vi.fn();
    render(<KanbanArea session={session} projectId="p1" onChanged={changed} />);
    const notice = await screen.findByRole('region', { name: 'Run base' });
    expect(notice).toHaveTextContent('Runs start from the last commit on feature/x');
    expect(notice).toHaveTextContent('28 specification files were never committed');
    expect(notice).toHaveTextContent('3 new or changed Claude skills');
    expect(notice).toHaveTextContent('31 changed code files are not part of runs either');
    await userEvent.click(within(notice).getByRole('button', { name: 'Commit specification' }));
    expect(commit).toHaveBeenCalledWith(expect.objectContaining({ projectId: 'p1', paths: dirty.commitPaths }));
    await vi.waitFor(() => expect(screen.queryByRole('region', { name: 'Run base' })).toBeNull());
    expect(changed).toHaveBeenCalled();
  });

  it('AC-1: only code changes → no commit button; Dismiss hides the notice; null (non-git) shows nothing', async () => {
    const { session } = await fakeCoreWithEvents({
      'board.get': async () => board,
      'specCommit.runBase': async () => ({ ...clean, codeChanges: 2 }),
    });
    render(<KanbanArea session={session} projectId="p-code" onChanged={() => undefined} />);
    const notice = await screen.findByRole('region', { name: 'Run base' });
    expect(within(notice).queryByRole('button', { name: 'Commit specification' })).toBeNull();
    await userEvent.click(within(notice).getByRole('button', { name: 'Dismiss' }));
    expect(screen.queryByRole('region', { name: 'Run base' })).toBeNull();
  });

  it('AC-4: the import summary shows the notice it is given', () => {
    render(
      <ImportSummaryDialog
        summary={{
          kinds: { story: 1 },
          unmatched: [],
          supporting: [],
          statusValues: [],
          declaredStatusValues: [],
          columns: { backlog: 1, ready: 0, in_progress: 0, review: 0, done: 0 },
          blocked: [],
          dependencyWaits: [],
          issues: [],
          epicNames: [],
        }}
        notice={<p>Runs start from the last commit</p>}
        onClose={() => undefined}
      />,
    );
    expect(screen.getByText('Runs start from the last commit')).toBeInTheDocument();
  });
});

describe('US-201 (FR-174): Move to Ready with a settled Blockers section', () => {
  async function renderBoard(staleBlockers: { heading: string; text: string; waitsFor: string[] } | null) {
    const move = vi.fn(async () => ({ ok: true as const }));
    const { session } = await fakeCoreWithEvents({
      'board.get': async () => board,
      'specCommit.runBase': async () => null,
      'stories.moveOptions': async () => ({ staleBlockers }),
      'board.move': move,
    });
    render(<KanbanArea session={session} projectId="p1" onChanged={() => undefined} />);
    await userEvent.selectOptions(await screen.findByRole('combobox', { name: 'Move US-018 to' }), 'Ready');
    return move;
  }

  it('AC-4: asks with the section and the Done stories, checked by default; confirming removes the section', async () => {
    const move = await renderBoard({ heading: 'Blockers', text: '- US-017 ist noch nicht `done`.', waitsFor: ['US-017'] });
    const dialog = await screen.findByRole('dialog', { name: 'Move US-018 to Ready?' });
    expect(dialog).toHaveTextContent('The Blockers section only waits for US-017, which is Done');
    expect(within(dialog).getByText('- US-017 ist noch nicht `done`.')).toBeInTheDocument();
    expect(within(dialog).getByRole('checkbox', { name: 'Also remove the Blockers section' })).toBeChecked();
    await userEvent.click(within(dialog).getByRole('button', { name: 'Move to Ready' }));
    expect(move).toHaveBeenCalledWith(expect.objectContaining({ storyId: 'US-018', to: 'ready', removeBlockerSection: true }));
  });

  it('AC-4: unchecked keeps the section; Cancel does not move; without a settled section the move happens at once', async () => {
    const keep = await renderBoard({ heading: 'Blockers', text: '- US-017 offen', waitsFor: ['US-017'] });
    const dialog = await screen.findByRole('dialog', { name: 'Move US-018 to Ready?' });
    await userEvent.click(within(dialog).getByRole('checkbox', { name: 'Also remove the Blockers section' }));
    await userEvent.click(within(dialog).getByRole('button', { name: 'Move to Ready' }));
    expect(keep).toHaveBeenCalledWith(expect.not.objectContaining({ removeBlockerSection: true }));
    cleanupChecked();
    closeFakeCores();

    const direct = await renderBoard(null);
    await vi.waitFor(() => expect(direct).toHaveBeenCalledWith(expect.objectContaining({ storyId: 'US-018', to: 'ready' })));
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});
