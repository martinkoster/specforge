// SPDX-License-Identifier: Apache-2.0
// @vitest-environment happy-dom
// US-179: the adopt dialog switches to import mode for an existing specification folder — preview, editable status
// targets, the approval question, Import — and the import summary.
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanupChecked } from './styled-controls.js';
import { AdoptProjectDialog, type AdoptFolder, type SpecImporter } from '../src/projects/AdoptProjectDialog.js';
import { ImportSummaryDialog } from '../src/projects/ImportSummaryDialog.js';

afterEach(cleanupChecked);

type Preview = Awaited<ReturnType<SpecImporter['preview']>>;
const mapping: Preview['mapping'] = {
  version: 1,
  artifacts: [{ pattern: '04_user_stories/US-*.md', kind: 'story' }],
  supporting: ['**/README.md'],
  storyStatus: { 'ready for development': { status: 'ready' }, blocked: { status: 'backlog', blocked: true } },
  write: {},
  sections: { dependencies: 'Dependencies', blockers: 'Blockers' },
  approvalDefaults: { intent: 'approved', story: 'approved' },
  epicFiles: {},
};
const preview = (columns: Record<string, number> = { backlog: 1, ready: 1, in_progress: 0, review: 0, done: 1 }): Preview['preview'] => ({
  kinds: { intent: 1, requirements: 2, story: 3 },
  unmatched: ['spec/notes/random.md'],
  supporting: ['spec/04_user_stories/README.md'],
  statusValues: [
    { value: 'blocked', count: 1, target: { status: 'backlog', blocked: true } },
    { value: 'done', count: 1, target: { status: 'done' } },
    { value: 'ready for development', count: 1, target: { status: 'ready' } },
  ],
  columns,
  blocked: [{ storyId: 'US-002', reason: 'Waiting for legal' }],
  epicNames: ['Audit', 'Plattform'],
  issues: [],
});

function renderImport(options: { importable?: boolean } = {}) {
  const folder: AdoptFolder = { path: 'C:\\code\\pmd', git: 'root', suggestedSpecRoot: 'spec' };
  const importer: SpecImporter = {
    preview: vi.fn(async (_path: string, _root: string, m?: Preview['mapping']) => ({
      mapping: m ?? mapping,
      preview:
        m?.storyStatus['ready for development']?.status === 'backlog'
          ? preview({ backlog: 2, ready: 0, in_progress: 0, review: 0, done: 1 })
          : preview(),
    })),
    onImport: vi.fn(async () => undefined),
  };
  const onAdopt = vi.fn(async () => undefined);
  render(
    <AdoptProjectDialog
      folder={folder}
      gitAvailable
      checkSpecRoot={async () =>
        options.importable === false
          ? { problem: 'spec/ already exists and is not empty — choose another specification folder.', importable: false }
          : { problem: null, importable: true }
      }
      onChangeFolder={async () => null}
      onAdopt={onAdopt}
      onCancel={vi.fn()}
      importer={importer}
    />,
  );
  return { importer, onAdopt };
}

describe('US-179 AC-1/AC-2: import mode with preview', () => {
  it('switches to import mode, shows files per kind, unmatched files, status values with targets, columns and blocked stories', async () => {
    const { importer } = renderImport();
    expect(await screen.findByRole('dialog', { name: 'Import existing specification' })).toBeInTheDocument();
    expect(await screen.findByText('1 intent · 2 requirements · 3 stories')).toBeInTheDocument();
    expect(screen.getByText('1 supporting file · 1 file matches no pattern')).toBeInTheDocument();
    expect(screen.getByText('spec/notes/random.md')).toBeInTheDocument();
    expect(screen.getByRole('combobox', { name: 'Column for "blocked" (1 story)' })).toHaveValue('backlog_blocked');
    expect(screen.getByText('Backlog 1 · Ready 1 · In Progress 0 · Review 0 · Done 1 · 1 blocked')).toBeInTheDocument();
    expect(screen.getByRole('checkbox', { name: /Analyse the codebase now/ })).not.toBeChecked();
    expect(importer.preview).toHaveBeenCalledWith('C:\\code\\pmd', 'spec', undefined);
  });

  it('a changed target previews again with the edited mapping', async () => {
    const { importer } = renderImport();
    const select = await screen.findByRole('combobox', { name: 'Column for "ready for development" (1 story)' });
    await userEvent.selectOptions(select, 'backlog');
    expect(await screen.findByText('Backlog 2 · Ready 0 · In Progress 0 · Review 0 · Done 1 · 1 blocked')).toBeInTheDocument();
    expect(vi.mocked(importer.preview).mock.calls.at(-1)?.[2]?.storyStatus['ready for development']).toEqual({ status: 'backlog' });
  });

  it('a folder without Markdown keeps the old refusal (no import mode)', async () => {
    renderImport({ importable: false });
    expect(await screen.findByText(/already exists and is not empty/)).toBeInTheDocument();
    expect(screen.getByRole('dialog', { name: 'Adopt existing code' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Import' })).toBeNull();
  });
});

describe('US-179 AC-3/AC-4/AC-5: approval question and Import', () => {
  it('asks per kind, stores the answers in approvalDefaults and imports with the keyboard', async () => {
    const { importer, onAdopt } = renderImport();
    const group = await screen.findByRole('group', { name: 'Treat the existing specification as approved?' });
    expect(within(group).getByRole('checkbox', { name: 'Intent' })).toBeChecked();
    expect(within(group).getByRole('checkbox', { name: 'Requirements' })).not.toBeChecked();
    expect(within(group).getByRole('checkbox', { name: 'Stories' })).toBeChecked();
    within(group).getByRole('checkbox', { name: 'Requirements' }).focus();
    await userEvent.keyboard(' ');
    within(group).getByRole('checkbox', { name: 'Stories' }).focus();
    await userEvent.keyboard(' ');
    const submit = screen.getByRole('button', { name: 'Import' });
    await waitFor(() => expect(submit).toBeEnabled());
    submit.focus();
    await userEvent.keyboard('{Enter}');
    expect(importer.onImport).toHaveBeenCalledWith(
      {
        name: 'pmd',
        path: 'C:\\code\\pmd',
        specRoot: 'spec',
        initGit: false,
        mapping: expect.objectContaining({ approvalDefaults: { intent: 'approved', requirements: 'approved', story: 'draft' } }),
      },
      { analyze: false },
    );
    expect(onAdopt).not.toHaveBeenCalled();
  });
});

describe('US-179 AC-4: the import summary', () => {
  it('lists artifacts per kind, stories per column, blocked stories, issues and epic names without files', async () => {
    const onClose = vi.fn();
    render(
      <ImportSummaryDialog
        summary={{ ...preview(), issues: [{ path: 'spec/04_user_stories/US-009.md', message: 'Invalid front matter.' }] }}
        onClose={onClose}
      />,
    );
    const dialog = screen.getByRole('dialog', { name: 'Specification imported' });
    expect(within(dialog).getByText('1 intent · 2 requirements · 3 stories')).toBeInTheDocument();
    expect(within(dialog).getByText('Backlog 1 · Ready 1 · In Progress 0 · Review 0 · Done 1 · 1 blocked')).toBeInTheDocument();
    expect(within(dialog).getByText('US-002: Waiting for legal')).toBeInTheDocument();
    expect(within(dialog).getByText('spec/04_user_stories/US-009.md: Invalid front matter.')).toBeInTheDocument();
    expect(within(dialog).getByText('Audit, Plattform')).toBeInTheDocument();
    await userEvent.click(within(dialog).getByRole('button', { name: 'Open the board' }));
    expect(onClose).toHaveBeenCalledWith('board');
  });
});

describe('US-179 AC-4: closing the summary', () => {
  it('Close returns to the dashboard; a summary without blocked stories, issues or epic names hides those rows', async () => {
    const onClose = vi.fn();
    render(<ImportSummaryDialog summary={{ ...preview(), blocked: [], epicNames: [], unmatched: [], supporting: [] }} onClose={onClose} />);
    const dialog = screen.getByRole('dialog', { name: 'Specification imported' });
    expect(within(dialog).queryByText('Blocked')).toBeNull();
    expect(within(dialog).queryByText('Epic names without epic files')).toBeNull();
    expect(within(dialog).queryByText('Other files')).toBeNull();
    await userEvent.click(within(dialog).getByRole('button', { name: 'Close' }));
    expect(onClose).toHaveBeenCalledWith('dashboard');
  });
});
