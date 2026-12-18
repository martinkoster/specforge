// SPDX-License-Identifier: Apache-2.0
// @vitest-environment happy-dom
// US-182: Settings → Project → Specification mapping — patterns, status mapping, sections, approval defaults, live
// preview, Save with conflicts, Reset to standard layout, reload on `mapping.changed`.
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ContractHandlers, QueryOutput } from '@specforge/ipc-contract';
import { cleanupChecked } from './styled-controls.js';
import { closeFakeCores, fakeCoreWithEvents } from './fake-core.js';
import { MappingEditor } from '../src/settings/MappingEditor.js';

afterEach(() => {
  cleanupChecked();
  closeFakeCores();
});

type View = QueryOutput<'mapping.get'>;
const STANDARD: View['standard'] = {
  version: 1,
  artifacts: [
    { pattern: '01_intent/intent.md', kind: 'intent' },
    { pattern: '04_user_stories/US-*.md', kind: 'story' },
  ],
  supporting: ['**/README.md'],
  storyStatus: {},
  write: {},
  sections: { dependencies: 'Dependencies', blockers: 'Blockers' },
  approvalDefaults: {},
  epicFiles: {},
};
const FILE: View['standard'] = {
  ...STANDARD,
  storyStatus: { 'ready for development': { status: 'ready' }, blocked: { status: 'backlog', blocked: true } },
  approvalDefaults: { story: 'approved' },
};
const PREVIEW = {
  kinds: { intent: 1, story: 2 },
  unmatched: [],
  supporting: ['spec/04_user_stories/README.md'],
  statusValues: [],
  columns: { backlog: 1, ready: 1, in_progress: 0, review: 0, done: 0 },
  blocked: [{ storyId: 'US-002', reason: '' }],
  declaredStatusValues: ['in review'],
  dependencyWaits: [],
  epicNames: [],
  issues: [],
};

async function renderEditor(view: Partial<View> = {}, handlers: ContractHandlers = {}) {
  const save = vi.fn(async () => ({ ok: true as const, hash: 'h2' }));
  const reset = vi.fn(async () => ({ ok: true as const, hash: null }));
  const previewProject = vi.fn(async ({ mapping }: { mapping: unknown }) =>
    (mapping as View['standard']).artifacts.some((a) => a.pattern.includes('..'))
      ? { ok: false as const, issues: [{ path: 'artifacts[0].pattern', message: '"../x" must stay inside the specification folder.' }] }
      : { ok: true as const, preview: PREVIEW },
  );
  const get = vi.fn(async () => ({
    mapping: FILE,
    source: 'file' as const,
    hash: 'h1',
    valid: true,
    issues: [],
    standard: STANDARD,
    ...view,
  }));
  const { session, server } = await fakeCoreWithEvents({
    'mapping.get': get,
    'mapping.previewProject': previewProject as never,
    'mapping.save': save as never,
    'mapping.reset': reset as never,
    ...handlers,
  });
  render(<MappingEditor session={session} projectId="p1" />);
  await screen.findByRole('group', { name: 'Artifact patterns' });
  return { save, reset, previewProject, get, server };
}

describe('US-182 AC-1: the mapping form', () => {
  it('lists patterns (ordered), supporting files, status mapping, sections and approval defaults', async () => {
    await renderEditor();
    const patterns = screen.getByRole('group', { name: 'Artifact patterns' });
    expect(
      within(patterns)
        .getAllByRole('textbox')
        .map((i) => (i as HTMLInputElement).value),
    ).toEqual(['01_intent/intent.md', '04_user_stories/US-*.md']);
    expect(within(patterns).getByRole('combobox', { name: 'Kind of pattern 2' })).toHaveValue('story');
    expect(screen.getByRole('textbox', { name: 'Supporting file pattern 1' })).toHaveValue('**/README.md');
    expect(screen.getByRole('combobox', { name: 'Column for "blocked"' })).toHaveValue('backlog_blocked');
    expect(screen.getByRole('textbox', { name: 'Dependencies heading' })).toHaveValue('Dependencies');
    expect(screen.getByRole('checkbox', { name: 'Stories count as approved' })).toBeChecked();
    expect(screen.getByRole('checkbox', { name: 'Intent counts as approved' })).not.toBeChecked();
    expect(screen.getByText('From .specforge/mapping.yaml')).toBeInTheDocument();
  });

  it('US-185 AC-5: the written values show what SpecForge writes, with a hint for words the project does not use', async () => {
    await renderEditor();
    const group = screen.getByRole('group', { name: 'Status values SpecForge writes' });
    const ready = within(group).getByRole('textbox', { name: 'Value written for Ready' });
    expect(ready).toHaveValue('ready for development');
    await waitFor(() =>
      expect(within(group).getByRole('textbox', { name: 'Value written for Backlog' })).toHaveAccessibleDescription(
        'not used by the project',
      ),
    );
    expect(ready).toHaveAccessibleDescription('not used by the project');
    const review = within(group).getByRole('textbox', { name: 'Value written for Review' });
    await userEvent.clear(review);
    await userEvent.type(review, 'in review');
    expect(review).not.toHaveAccessibleDescription('not used by the project');
  });

  it('a project without a file starts from the standard layout and says so', async () => {
    await renderEditor({ mapping: null, source: 'none', hash: null });
    expect(screen.getByText(/No mapping file: files are read by their front matter/)).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: 'Pattern 1' })).toHaveValue('01_intent/intent.md');
    expect(screen.queryByRole('button', { name: 'Reset to standard layout' })).toBeNull();
  });

  it('adds, reorders (keyboard) and removes patterns; adds a status value and a write-back value', async () => {
    const { save } = await renderEditor();
    await userEvent.click(screen.getByRole('button', { name: 'Move pattern 2 up' }));
    expect(screen.getByRole('textbox', { name: 'Pattern 1' })).toHaveValue('04_user_stories/US-*.md');
    await userEvent.click(screen.getByRole('button', { name: 'Add pattern' }));
    await userEvent.type(screen.getByRole('textbox', { name: 'Pattern 3' }), 'stories/*.md');
    await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Kind of pattern 3' }), 'story');
    await userEvent.click(screen.getByRole('button', { name: 'Remove pattern 2' }));
    await userEvent.click(screen.getByRole('button', { name: 'Add status value' }));
    await userEvent.type(screen.getByRole('textbox', { name: 'Status value 3' }), 'wip');
    await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Column for "wip"' }), 'in_progress');
    await userEvent.clear(screen.getByRole('textbox', { name: 'Value written for Ready' }));
    await userEvent.type(screen.getByRole('textbox', { name: 'Value written for Ready' }), 'ready for development');
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(save).toHaveBeenCalledWith(
      expect.objectContaining({
        expectedHash: 'h1',
        mapping: expect.objectContaining({
          artifacts: [
            { pattern: '04_user_stories/US-*.md', kind: 'story' },
            { pattern: 'stories/*.md', kind: 'story' },
          ],
          storyStatus: {
            'ready for development': { status: 'ready' },
            blocked: { status: 'backlog', blocked: true },
            wip: { status: 'in_progress' },
          },
          write: { ready: 'ready for development' },
        }),
      }),
    );
  });
});

describe('US-182 AC-2: live preview and issues at the fields', () => {
  it('previews the draft and shows a validation issue next to its pattern', async () => {
    const { previewProject } = await renderEditor();
    expect(await screen.findByText('1 intent · 2 stories')).toBeInTheDocument();
    expect(screen.getByText('Backlog 1 · Ready 1 · In Progress 0 · Review 0 · Done 0 · 1 blocked')).toBeInTheDocument();
    const field = screen.getByRole('textbox', { name: 'Pattern 1' });
    await userEvent.clear(field);
    await userEvent.type(field, '../x');
    expect(await screen.findByText('"../x" must stay inside the specification folder.')).toBeInTheDocument();
    expect(field).toHaveAttribute('aria-invalid', 'true');
    expect(previewProject).toHaveBeenLastCalledWith(expect.objectContaining({ projectId: 'p1' }));
    expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled();
  });
});

describe('US-182 AC-3/AC-4: save, conflict, reset, external changes', () => {
  it('a conflict offers Reload, which loads the file again', async () => {
    const { get } = await renderEditor(
      {},
      { 'mapping.save': async () => ({ ok: false as const, kind: 'conflict' as const, message: 'Changed meanwhile.' }) },
    );
    await userEvent.type(screen.getByRole('textbox', { name: 'Blockers heading' }), 's');
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findByText('Changed meanwhile.')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Reload' }));
    await waitFor(() => expect(get).toHaveBeenCalledTimes(2));
    expect(screen.getByRole('textbox', { name: 'Blockers heading' })).toHaveValue('Blockers');
  });

  it('Reset to standard layout asks first, then removes the file', async () => {
    const { reset } = await renderEditor();
    await userEvent.click(screen.getByRole('button', { name: 'Reset to standard layout' }));
    const dialog = screen.getByRole('dialog', { name: 'Reset the specification mapping?' });
    await userEvent.click(within(dialog).getByRole('button', { name: 'Reset' }));
    expect(reset).toHaveBeenCalledWith({ projectId: 'p1', expectedHash: 'h1' });
  });

  it('mapping.changed reloads the form when there are no unsaved edits', async () => {
    const { get, server } = await renderEditor();
    await act(async () => server.emit('mapping.changed', { projectId: 'p1' }));
    await waitFor(() => expect(get).toHaveBeenCalledTimes(2));
  });
});
