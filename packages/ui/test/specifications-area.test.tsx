// SPDX-License-Identifier: Apache-2.0
// @vitest-environment happy-dom
// Specifications area wiring: open an artifact, *History* (US-106), save and approve, *Review decisions* (US-111 AC-2).
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SpecificationsArea } from '../src/specs/SpecificationsArea.js';
import { closeFakeCores, fakeCoreWithEvents } from './fake-core.js';
import { cleanupChecked } from './styled-controls.js';

afterEach(() => {
  cleanupChecked();
  closeFakeCores();
});

const PATH = 'spec/02_requirements/fr.md';

describe('Specifications area wiring', () => {
  it('opens an artifact; History, Save, Approve and Review decisions reach the core', async () => {
    const history = vi.fn(async () => [{ id: 'working', source: 'working' as const, label: 'Uncommitted changes', at: null }]);
    const save = vi.fn(async () => ({ ok: true as const, hash: 'h2' }));
    const approve = vi.fn(async () => ({ ok: true as const, hash: 'h3' }));
    const { session } = await fakeCoreWithEvents({
      'artifacts.list': async () => [
        { kind: 'requirements', label: 'Requirements', artifacts: [{ path: PATH, approval: 'draft', invalid: null }] },
      ],
      'trace.issues': async () => ({ issues: [] }),
      'artifact.read': async () => ({ content: '### FR-001: Login\n', hash: 'h1' }),
      'artifact.history': history,
      'artifact.save': save,
      'artifact.approve': approve,
      'decisions.list': async () => [
        {
          id: 'd1',
          type: 'adr' as const,
          sourceRef: 'spec/03_design/adr.md#ADR-006',
          title: 'ADR-006: Claude Code',
          context: '',
          options: [],
          state: 'open' as const,
          decision: null,
          decidedAt: null,
          optionsRunId: null,
        },
      ],
    });
    render(<SpecificationsArea session={session} projectId="p1" />);
    expect(await screen.findByRole('button', { name: 'Review decisions (1 open)' })).toBeInTheDocument();

    await userEvent.click(await screen.findByRole('button', { name: 'fr.md' }));
    await userEvent.click(await screen.findByRole('button', { name: 'History' }));
    const panel = await screen.findByRole('region', { name: `History of ${PATH}` });
    expect(await within(panel).findByText('Uncommitted changes')).toBeInTheDocument();
    expect(history).toHaveBeenCalledWith({ projectId: 'p1', path: PATH });

    await userEvent.click(screen.getByRole('button', { name: 'Approve' }));
    await waitFor(() => expect(approve).toHaveBeenCalledWith({ projectId: 'p1', path: PATH }));
    await userEvent.keyboard('{Control>}s{/Control}');
    expect(save).not.toHaveBeenCalled();
  });

  it('opens the requested artifact, shows link issues and reports read and list errors', async () => {
    const { session } = await fakeCoreWithEvents({
      'artifacts.list': async () => [
        { kind: 'requirements', label: 'Requirements', artifacts: [{ path: PATH, approval: 'approved', invalid: null }] },
      ],
      'trace.issues': async () => [{ path: PATH, message: 'FR-001 references UC-099, which does not exist.' }],
      'artifact.read': async ({ path }) => {
        if (path === PATH) return { content: '### FR-001: Login\n', hash: 'h1' };
        throw new Error(`${path} does not exist.`);
      },
    });
    const { rerender } = render(<SpecificationsArea session={session} projectId="p1" initialPath={PATH} />);
    expect(await screen.findByRole('region', { name: 'Link issues' })).toHaveTextContent('FR-001 references UC-099, which does not exist.');
    expect(await screen.findByRole('textbox', { name: `Edit ${PATH}` })).toBeInTheDocument();
    rerender(<SpecificationsArea session={session} projectId="p1" initialPath="spec/02_requirements/missing.md" />);
    expect(await screen.findByText('spec/02_requirements/missing.md does not exist.')).toHaveAttribute('role', 'alert');
    cleanupChecked();
    const failing = await fakeCoreWithEvents({
      'artifacts.list': async () => {
        throw new Error('index unavailable');
      },
      'trace.issues': async () => [],
    });
    render(<SpecificationsArea session={failing.session} projectId="p1" />);
    expect(await screen.findByText('index unavailable')).toHaveAttribute('role', 'alert');
  });
});
