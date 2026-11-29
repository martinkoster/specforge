// SPDX-License-Identifier: Apache-2.0
// @vitest-environment happy-dom
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanupChecked } from './styled-controls.js';
import { ProjectsArea, type ProjectOverview, type ProjectsAreaProps } from '../src/projects/ProjectsArea.js';

afterEach(cleanupChecked);

const projects: ProjectOverview[] = [
  {
    id: 'p1',
    name: 'Billing',
    path: 'C:\\work\\billing',
    vcsMode: 'none',
    lastOpenedAt: null,
    phaseLabel: 'Intent · in progress',
    missing: false,
    activeRuns: 0,
    pendingDecisions: 2,
  },
  {
    id: 'p2',
    name: 'Task Manager',
    path: 'C:\\work\\tasks',
    vcsMode: 'git',
    lastOpenedAt: '2026-10-14T09:00:00.000Z',
    phaseLabel: 'Design · awaiting approval',
    missing: false,
    activeRuns: 1,
    pendingDecisions: 0,
  },
  {
    id: 'p3',
    name: 'Atlas',
    path: 'C:\\work\\atlas',
    vcsMode: 'git',
    lastOpenedAt: null,
    phaseLabel: null,
    missing: true,
    activeRuns: 0,
    pendingDecisions: 0,
  },
];

function renderArea(overrides: Partial<ProjectsAreaProps> = {}) {
  let data = projects;
  const props: ProjectsAreaProps = {
    currentProjectId: 'p1',
    refreshKey: 0,
    load: vi.fn(async () => data),
    onSwitch: vi.fn(),
    onClose: vi.fn(),
    onRename: vi.fn(async (id: string, name: string) => {
      data = data.map((p) => (p.id === id ? { ...p, name } : p));
    }),
    onRemove: vi.fn(async (id: string) => {
      data = data.filter((p) => p.id !== id);
    }),
    onLocate: vi.fn(),
    onOpenExisting: vi.fn(),
    onCreateNew: vi.fn(),
    onAdoptExisting: vi.fn(),
    ...overrides,
  };
  const view = render(<ProjectsArea {...props} />);
  return { props, view };
}

const row = async (name: string) => screen.findByRole('row', { name: new RegExp(`^${name}`) });

describe('US-115 AC-1: Projects area lists registered projects', () => {
  it('shows path, mode, phase, active runs and pending decisions per project', async () => {
    renderArea();

    const billing = await row('Billing');
    expect(within(billing).getByText('C:\\work\\billing')).toBeTruthy();
    expect(within(billing).getByText('No Git')).toBeTruthy();
    expect(within(billing).getByText('Intent · in progress')).toBeTruthy();
    expect(within(billing).getByLabelText('0 active runs')).toBeTruthy();
    expect(within(billing).getByLabelText('2 pending decisions')).toBeTruthy();
    expect(within(billing).getByText('Open')).toBeTruthy();

    const tasks = await row('Task Manager');
    expect(within(tasks).getByText('Git')).toBeTruthy();
    expect(within(tasks).getByLabelText('1 active run')).toBeTruthy();

    expect(within(await row('Atlas')).getByText('Folder not found')).toBeTruthy();
  });

  it('offers creating, opening and adopting projects', async () => {
    const { props } = renderArea();

    await userEvent.click(await screen.findByRole('button', { name: 'Open existing project' }));
    await userEvent.click(screen.getByRole('button', { name: 'Create new project' }));
    await userEvent.click(screen.getByRole('button', { name: 'Adopt existing code' }));

    expect(props.onOpenExisting).toHaveBeenCalled();
    expect(props.onCreateNew).toHaveBeenCalled();
    expect(props.onAdoptExisting).toHaveBeenCalled();
  });

  it('reloads when the refresh key changes', async () => {
    const { props, view } = renderArea();
    await row('Billing');

    view.rerender(<ProjectsArea {...props} refreshKey={1} />);

    await vi.waitFor(() => expect(props.load).toHaveBeenCalledTimes(2));
  });

  it('shows a load error', async () => {
    renderArea({ load: vi.fn(async () => Promise.reject(new Error('core gone'))) });

    expect((await screen.findByRole('alert')).textContent).toContain('core gone');
  });
});

describe('US-115 AC-2: switch, rename, close', () => {
  it('switches to another project and closes the current one', async () => {
    const { props } = renderArea();

    await userEvent.click(within(await row('Task Manager')).getByRole('button', { name: 'Switch to Task Manager' }));
    expect(props.onSwitch).toHaveBeenCalledWith('p2');

    await userEvent.click(within(await row('Billing')).getByRole('button', { name: 'Close Billing' }));
    expect(props.onClose).toHaveBeenCalled();
  });

  it('renames a project inline and reloads the list', async () => {
    const { props } = renderArea();

    await userEvent.click(within(await row('Task Manager')).getByRole('button', { name: 'Actions for Task Manager' }));
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Rename' }));
    const input = screen.getByRole('textbox', { name: 'Project name' });
    await userEvent.clear(input);
    await userEvent.type(input, 'Tasks v2{Enter}');

    expect(props.onRename).toHaveBeenCalledWith('p2', 'Tasks v2');
    expect(await row('Tasks v2')).toBeTruthy();
  });

  it('locates a project whose folder is missing', async () => {
    const { props } = renderArea();

    await userEvent.click(within(await row('Atlas')).getByRole('button', { name: 'Locate Atlas' }));

    expect(props.onLocate).toHaveBeenCalledWith('p3');
  });
});

describe('US-115 AC-3: remove (unlink) with confirmation', () => {
  it('asks for confirmation, keeps files and reloads the list', async () => {
    const { props } = renderArea();

    await userEvent.click(within(await row('Atlas')).getByRole('button', { name: 'Actions for Atlas' }));
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Remove from list' }));
    const dialog = screen.getByRole('alertdialog', { name: 'Remove Atlas?' });
    expect(dialog.textContent).toContain('C:\\work\\atlas');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Remove from list' }));

    expect(props.onRemove).toHaveBeenCalledWith('p3');
    await vi.waitFor(() => expect(screen.queryByRole('row', { name: /^Atlas/ })).toBeNull());
  });

  it('blocks removal while runs are active and for the open project', async () => {
    renderArea();

    await userEvent.click(within(await row('Task Manager')).getByRole('button', { name: 'Actions for Task Manager' }));
    expect((await screen.findByRole('menuitem', { name: /Remove from list/ })).getAttribute('aria-disabled')).toBe('true');
    expect(screen.getByText('Cancel the active run before removing the project.')).toBeTruthy();
    await userEvent.keyboard('{Escape}');

    await userEvent.click(within(await row('Billing')).getByRole('button', { name: 'Actions for Billing' }));
    expect((await screen.findByRole('menuitem', { name: /Remove from list/ })).getAttribute('aria-disabled')).toBe('true');
    expect(screen.getByText('Close the project before removing it.')).toBeTruthy();
  });

  it('shows the reason when the core refuses the removal', async () => {
    renderArea({ onRemove: vi.fn(async () => Promise.reject(new Error('Atlas has 1 active run.'))) });

    await userEvent.click(within(await row('Atlas')).getByRole('button', { name: 'Actions for Atlas' }));
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Remove from list' }));
    await userEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Remove from list' }));

    expect((await screen.findByRole('alert')).textContent).toContain('Atlas has 1 active run.');
  });
});
