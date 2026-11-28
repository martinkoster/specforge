// SPDX-License-Identifier: Apache-2.0
// @vitest-environment happy-dom
// US-106: History in the artifact editor — revisions and the diff between two selected revisions.
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanupChecked } from './styled-controls.js';
import { ArtifactEditor } from '../src/specs/ArtifactEditor.js';
import type { Revision } from '../src/specs/ArtifactHistory.js';

afterEach(() => cleanupChecked());

const PATH = 'spec/02_requirements/fr.md';
const revisions: Revision[] = [
  { id: 'working', source: 'working', label: 'Uncommitted changes', at: null },
  { id: 'b'.repeat(40), source: 'commit', label: 'Second edit', at: '2026-11-02T10:00:00Z', author: 'Dev' },
  { id: 'a'.repeat(40), source: 'commit', label: 'First edit', at: '2026-11-01T10:00:00Z', author: 'Dev' },
];

function renderEditor(history: {
  list?: () => Promise<Revision[]>;
  compare?: (a: string, b: string) => Promise<{ before: string; after: string }>;
}) {
  const list = vi.fn(history.list ?? (async () => revisions));
  const compare = vi.fn(history.compare ?? (async () => ({ before: '### FR-001: One\n', after: '### FR-001: Two\n' })));
  render(
    <ArtifactEditor
      path={PATH}
      initial={{ content: '### FR-001: Two\n', hash: 'h1' }}
      onSave={vi.fn(async () => ({ ok: true as const, hash: 'h2' }))}
      history={{ list, compare }}
    />,
  );
  return { list, compare };
}

describe('US-106 AC-1/AC-3: History and revision compare', () => {
  it('lists the revisions; two selected revisions are compared with the older one on the left', async () => {
    const { list, compare } = renderEditor({});
    expect(screen.queryByRole('region', { name: `History of ${PATH}` })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'History' }));
    const panel = await screen.findByRole('region', { name: `History of ${PATH}` });
    const items = await within(panel).findAllByRole('listitem');
    expect(items.map((i) => i.textContent)).toEqual([
      expect.stringContaining('Uncommitted changes'),
      expect.stringContaining('Second edit'),
      expect.stringContaining('First edit'),
    ]);
    expect(items[1]).toHaveTextContent('bbbbbbb · Dev');
    expect(list).toHaveBeenCalledTimes(1);

    const compareButton = within(panel).getByRole('button', { name: 'Compare' });
    expect(compareButton).toBeDisabled();
    await userEvent.click(within(panel).getByRole('checkbox', { name: /Second edit/ }));
    await userEvent.click(within(panel).getByRole('checkbox', { name: /First edit/ }));
    await userEvent.click(compareButton);
    expect(compare).toHaveBeenCalledWith('a'.repeat(40), 'b'.repeat(40));
    expect(await screen.findByLabelText(`${PATH}: First edit → Second edit (before)`)).toBeInTheDocument();

    // A third selection replaces the oldest one; unticking removes it.
    await userEvent.click(within(panel).getByRole('checkbox', { name: /Uncommitted changes/ }));
    expect(within(panel).getByRole('checkbox', { name: /Second edit/ })).not.toBeChecked();
    await userEvent.click(within(panel).getByRole('checkbox', { name: /Uncommitted changes/ }));
    expect(compareButton).toBeDisabled();
    await userEvent.click(within(panel).getByRole('button', { name: 'Close history' }));
    await waitFor(() => expect(screen.queryByRole('region', { name: `History of ${PATH}` })).not.toBeInTheDocument());
  });

  it('shows an empty history and errors', async () => {
    renderEditor({ list: async () => [] });
    await userEvent.click(screen.getByRole('button', { name: 'History' }));
    expect(await screen.findByText('No revisions yet.')).toBeInTheDocument();
    cleanupChecked();
    renderEditor({
      compare: async () => {
        throw new Error('Unknown revision r9.');
      },
    });
    await userEvent.click(screen.getByRole('button', { name: 'History' }));
    const panel = await screen.findByRole('region', { name: `History of ${PATH}` });
    await userEvent.click(await within(panel).findByRole('checkbox', { name: /Second edit/ }));
    await userEvent.click(within(panel).getByRole('checkbox', { name: /First edit/ }));
    await userEvent.click(within(panel).getByRole('button', { name: 'Compare' }));
    expect(await within(panel).findByRole('alert')).toHaveTextContent('Unknown revision r9.');
    cleanupChecked();
    renderEditor({
      list: async () => {
        throw new Error('git failed');
      },
    });
    await userEvent.click(screen.getByRole('button', { name: 'History' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('git failed');
  });
});
