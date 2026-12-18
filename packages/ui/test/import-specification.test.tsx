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
  declaredStatusValues: ['ready for development', 'blocked', 'done'],
  dependencyWaits: ['US-004'],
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
    // US-186 AC-3: the preview says which stories only wait for dependencies.
    expect(screen.getByText('1 story only waits for dependencies (no Blocked marker): US-004')).toBeInTheDocument();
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
        pipeline: 'classic',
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
    expect(within(dialog).getByText('US-002')).toBeInTheDocument();
    expect(within(dialog).getByText('Waiting for legal')).toBeInTheDocument();
    expect(within(dialog).getByText('spec/04_user_stories/US-009.md: Invalid front matter.')).toBeInTheDocument();
    expect(within(dialog).getByText('Audit, Plattform')).toBeInTheDocument();
    await userEvent.click(within(dialog).getByRole('button', { name: 'Open the board' }));
    expect(onClose).toHaveBeenCalledWith('board');
  });
});

describe('US-179 AC-4: closing the summary', () => {
  it('Close returns to the dashboard; a summary without blocked stories, issues or epic names hides those rows', async () => {
    const onClose = vi.fn();
    render(
      <ImportSummaryDialog
        summary={{ ...preview(), blocked: [], dependencyWaits: [], epicNames: [], unmatched: [], supporting: [] }}
        onClose={onClose}
      />,
    );
    const dialog = screen.getByRole('dialog', { name: 'Specification imported' });
    expect(within(dialog).queryByText('Blocked')).toBeNull();
    expect(within(dialog).queryByText('Epic names without epic files')).toBeNull();
    expect(within(dialog).queryByText('Other files')).toBeNull();
    expect(within(dialog).queryByText('Waiting for dependencies')).toBeNull();
    await userEvent.click(within(dialog).getByRole('button', { name: 'Close' }));
    expect(onClose).toHaveBeenCalledWith('dashboard');
  });
});

describe('US-185 (FR-160): the values SpecForge writes back', () => {
  it("AC-1: pre-fills each column from the files or the declared values, else SpecForge's word marked not used", async () => {
    renderImport();
    const group = await screen.findByRole('group', { name: 'Status values SpecForge writes' });
    expect(within(group).getByRole('textbox', { name: 'Value written for Ready' })).toHaveValue('ready for development');
    expect(within(group).getByRole('textbox', { name: 'Value written for Done' })).toHaveValue('done');
    const backlog = within(group).getByRole('textbox', { name: 'Value written for Backlog' });
    expect(backlog).toHaveValue('backlog');
    expect(backlog).toHaveAccessibleDescription('not used by the project');
    expect(within(group).getByRole('textbox', { name: 'Value written for Ready' })).not.toHaveAccessibleDescription(
      'not used by the project',
    );
  });

  it('AC-3: a value that reads back into another column is refused at the field and disables Import', async () => {
    renderImport();
    const group = await screen.findByRole('group', { name: 'Status values SpecForge writes' });
    const ready = within(group).getByRole('textbox', { name: 'Value written for Ready' });
    await userEvent.clear(ready);
    await userEvent.type(ready, 'done');
    expect(ready).toHaveAttribute('aria-invalid', 'true');
    expect(within(group).getByText('"done" reads back as Done.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Import' })).toBeDisabled();
  });

  it('AC-1/AC-4: a new word becomes the value written for its column and is imported with the mapping', async () => {
    const { importer } = renderImport();
    const group = await screen.findByRole('group', { name: 'Status values SpecForge writes' });
    const review = within(group).getByRole('textbox', { name: 'Value written for Review' });
    await userEvent.clear(review);
    await userEvent.type(review, 'in review');
    const submit = screen.getByRole('button', { name: 'Import' });
    await waitFor(() => expect(submit).toBeEnabled());
    await userEvent.click(submit);
    const imported = (importer.onImport as ReturnType<typeof vi.fn>).mock.calls[0]![0] as { mapping: Preview['mapping'] };
    expect(imported.mapping.write).toEqual({ review: 'in review' });
    expect(imported.mapping.storyStatus['in review']).toEqual({ status: 'review' });
  });
});

describe('US-188 (FR-163): the workflow on the board', () => {
  it('AC-1/AC-2/AC-4: offers Classic (pre-selected) and Default; the note lists pipeline.yaml for Classic', async () => {
    const { importer } = renderImport();
    const group = await screen.findByRole('radiogroup', { name: 'Workflow on the board' });
    expect(within(group).getByRole('radio', { name: 'Classic (In Progress)' })).toBeChecked();
    expect(within(group).getByRole('radio', { name: 'Default (Design → Build → Test)' })).not.toBeChecked();
    expect(
      screen.getByText(/writes only \.specforge\/project\.yaml, \.specforge\/mapping\.yaml and \.specforge\/pipeline\.yaml/),
    ).toBeInTheDocument();
    const submit = screen.getByRole('button', { name: 'Import' });
    await waitFor(() => expect(submit).toBeEnabled());
    await userEvent.click(submit);
    expect(importer.onImport).toHaveBeenCalledWith(expect.objectContaining({ pipeline: 'classic' }), { analyze: false });
  });

  it('AC-3/AC-4: Default imports without a pipeline file and says so', async () => {
    const { importer } = renderImport();
    const group = await screen.findByRole('radiogroup', { name: 'Workflow on the board' });
    await userEvent.click(within(group).getByRole('radio', { name: 'Default (Design → Build → Test)' }));
    expect(screen.getByText(/writes only \.specforge\/project\.yaml and \.specforge\/mapping\.yaml\./)).toBeInTheDocument();
    const submit = screen.getByRole('button', { name: 'Import' });
    await waitFor(() => expect(submit).toBeEnabled());
    await userEvent.click(submit);
    expect(importer.onImport).toHaveBeenCalledWith(expect.objectContaining({ pipeline: 'default' }), { analyze: false });
  });
});
