// SPDX-License-Identifier: Apache-2.0
// @vitest-environment happy-dom
import { MessageChannel, type MessagePort } from 'node:worker_threads';
import { CONTRACT_VERSION, IpcError, serveContract, type ContractHandlers, type PortLike } from '@specforge/ipc-contract';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { cleanupChecked } from './styled-controls.js';
import { App } from '../src/App.js';
import { CoreSession } from '../src/core/core-session.js';

// The areas are lazy chunks; their first import (CodeMirror, React Flow, dnd-kit) is transformed on demand and can take
// many seconds under parallel coverage load. Loading them up front keeps that cost out of the assertions' timeouts.
beforeAll(async () => {
  await Promise.all([
    import('../src/intent/IntentArea.js'),
    import('../src/board/KanbanArea.js'),
    import('../src/specs/SpecificationsArea.js'),
    import('../src/settings/SettingsArea.js'),
    import('../src/executions/ExecutionsArea.js'),
    import('../src/features/FeatureWizard.js'),
    import('../src/setup/SetupWizard.js'),
  ]);
}, 120_000);

const open: MessagePort[] = [];
afterEach(() => {
  cleanupChecked();
  for (const p of open.splice(0)) p.close();
});

function wrap(port: MessagePort): PortLike {
  open.push(port);
  return { postMessage: (m) => port.postMessage(m), onMessage: (l) => port.on('message', l) };
}

const shellState = {
  projects: [],
  currentProjectId: null,
  vcs: null,
  runs: { running: 0, queued: 0 },
  pendingDecisions: 0,
  storyCount: 0,
};

async function connect(handlers: ContractHandlers): Promise<CoreSession> {
  const { port1, port2 } = new MessageChannel();
  serveContract(wrap(port2), {
    'system.ping': async ({ nonce }) => ({ nonce, pid: 99 }),
    'system.info': async () => ({ contractVersion: CONTRACT_VERSION, platform: 'test' }),
    'shell.state': async () => shellState,
    ...handlers,
  });
  const session = new CoreSession();
  await session.attach(wrap(port1));
  return session;
}

describe('US-017/US-022: renderer root', () => {
  it('shows the start wizard with recent projects when no project is open, and refreshes after a removal', async () => {
    let projects = [{ id: 'p1', name: 'Tasks', path: '/w/tasks', lastOpenedAt: null, phase: null, phaseLabel: null, missing: true }];
    const session = await connect({
      'projects.recent': async () => projects,
      'projects.remove': async ({ projectId }) => {
        projects = projects.filter((p) => p.id !== projectId);
        return {};
      },
    });

    render(<App session={session} testMode={false} />);

    const item = await screen.findByRole('listitem', { name: 'Tasks' });
    expect(screen.getByTestId('core-status')).toHaveTextContent('connected');
    await userEvent.click(within(item).getByRole('button', { name: 'Actions for Tasks' }));
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Remove from list' }));
    await userEvent.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Remove from list' }));
    expect(await screen.findByText('No recent projects')).toBeInTheDocument();
  });

  it('renames a project and shows refused removals', async () => {
    let name = 'Tasks';
    const session = await connect({
      'projects.recent': async () => [
        {
          id: 'p1',
          name,
          path: '/w/tasks',
          lastOpenedAt: null,
          phase: { phase: 'intent', state: 'not_started' },
          phaseLabel: 'Intent · not started',
          missing: false,
        },
      ],
      'projects.rename': async (input) => {
        name = input.name;
        return {};
      },
      'projects.remove': async () => {
        throw new IpcError('RUNS_ACTIVE', 'Tasks has 1 active run. Cancel them before removing the project.');
      },
    });
    render(<App session={session} testMode={false} />);

    await userEvent.click(await screen.findByRole('button', { name: 'Actions for Tasks' }));
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Rename' }));
    const input = screen.getByRole('textbox', { name: 'Project name' });
    await userEvent.clear(input);
    await userEvent.type(input, 'Tasks v2{Enter}');
    expect(await screen.findByRole('listitem', { name: 'Tasks v2' })).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Actions for Tasks v2' }));
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Remove from list' }));
    await userEvent.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Remove from list' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('1 active run');
  });

  it('shows an empty list when the registry is unavailable and navigates to other areas', async () => {
    const session = await connect({});
    render(<App session={session} testMode={false} />);

    expect(await screen.findByText('No recent projects')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Settings' }));
    // US-147: areas load on demand.
    expect(await screen.findByRole('heading', { name: 'Settings' }, { timeout: 5000 })).toBeInTheDocument();
  });

  it('offers test-mode diagnostics (ping) and reports a failed core', async () => {
    const session = await connect({});
    render(<App session={session} testMode />);

    await userEvent.click(screen.getByTestId('ping'));
    expect(await screen.findByText(/pong from pid 99 #1/)).toBeInTheDocument();

    act(() => session.setStatus('reconnecting'));
    expect(screen.getByTestId('core-status')).toHaveTextContent('reconnecting');
    await userEvent.click(screen.getByTestId('ping'));
    expect(await screen.findByText(/error: The SpecForge core is not connected/)).toBeInTheDocument();
  });
});

describe('core link dropping while effects are pending', () => {
  it('effects that re-run after the link dropped, before the status re-render, do not throw', async () => {
    const session = await connect({});
    const errors: unknown[] = [];
    const onError = (e: ErrorEvent) => errors.push(e.error);
    window.addEventListener('error', onError);
    try {
      const { rerender } = render(<App session={session} testMode={false} notify={() => undefined} />);
      await screen.findByTestId('core-status');
      // The link is gone (as right after setStatus) but React still renders with the status "connected"; a new
      // `notify` makes the subscription effect run again in exactly that window.
      (session as unknown as { current: undefined }).current = undefined;
      expect(() => rerender(<App session={session} testMode={false} notify={() => undefined} />)).not.toThrow();
      expect(errors).toEqual([]);
    } finally {
      window.removeEventListener('error', onError);
    }
  });
});

const opened = (
  overrides: Partial<{ vcs: { mode: 'git'; branch: string | null } | { mode: 'none' }; isolationWarning: string | null }> = {},
) => ({
  id: 'p9',
  name: 'Task Manager',
  path: 'C:\\work\\task-manager',
  vcs: { mode: 'git' as const, branch: 'main' },
  isolationWarning: null,
  ...overrides,
});

/** Core fake whose shell state follows the open project. */
function projectCore(extra: ContractHandlers = {}) {
  let current: ReturnType<typeof opened> | null = null;
  const handlers: ContractHandlers = {
    'shell.state': async () => ({
      ...shellState,
      projects: current ? [{ id: current.id, name: current.name }] : [],
      currentProjectId: current?.id ?? null,
      vcs: current?.vcs ?? null,
    }),
    'projects.recent': async () => [],
    'projects.gitAvailable': async () => ({ available: true }),
    'projects.inspectFolder': async () => ({ kind: 'project' as const }),
    'projects.close': async () => {
      current = null;
      return {};
    },
    ...extra,
  };
  return { handlers, open: (p: ReturnType<typeof opened>) => (current = p) };
}

describe('US-018/US-019: project flows in the renderer', () => {
  it('US-018 AC-4 / US-068 AC-1/AC-2: picking an empty folder and confirming the pre-filled name opens the project at the Intent phase', async () => {
    const core = projectCore();
    const created: unknown[] = [];
    const titles: string[] = [];
    const session = await connect({
      ...core.handlers,
      'projects.inspectFolder': async () => ({ kind: 'empty' as const }),
      'projects.create': async (input) => {
        created.push(input);
        return core.open({ ...opened(), name: input.name });
      },
    });
    const pickFolder = async (title: string) => {
      titles.push(title);
      return 'C:\\work\\task-manager';
    };
    render(<App session={session} testMode={false} pickFolder={pickFolder} />);

    await userEvent.click(await screen.findByRole('button', { name: 'Create new project' }));
    const dialog = await screen.findByRole('dialog', { name: 'Create new project' });
    expect(within(dialog).getByText('C:\\work\\task-manager')).toBeInTheDocument();
    expect(within(dialog).getByRole('textbox', { name: 'Project name' })).toHaveValue('task-manager');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Create' }));

    expect(await screen.findByRole('heading', { name: 'Intent' }, { timeout: 15_000 })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Intent' })).toHaveAttribute('aria-current', 'page');
    expect(screen.getByText('Git · main')).toBeInTheDocument();
    expect(created).toEqual([{ name: 'task-manager', path: 'C:\\work\\task-manager', initGit: true }]);
    expect(titles).toEqual(['Choose or create an empty folder for the new project']);
  });

  it('US-068 AC-3: picking a SpecForge project folder in "Create new project" opens it without the dialog', async () => {
    const core = projectCore();
    const session = await connect({
      ...core.handlers,
      'projects.open': async () => core.open(opened()),
    });
    render(<App session={session} testMode={false} pickFolder={async () => 'C:\\work\\task-manager'} />);

    await userEvent.click(await screen.findByRole('button', { name: 'Create new project' }));

    expect(await screen.findByRole('heading', { name: 'Dashboard' })).toBeInTheDocument();
    expect(screen.queryByRole('dialog', { name: 'Create new project' })).toBeNull();
  });

  it('US-068 AC-3 / US-079 AC-1: a non-empty folder without metadata is rejected with the adopt hint', async () => {
    let creates = 0;
    const session = await connect({
      ...projectCore().handlers,
      'projects.inspectFolder': async () => ({ kind: 'notEmpty' as const }),
      'projects.create': async () => {
        creates++;
        throw new Error('unexpected');
      },
    });
    render(<App session={session} testMode={false} pickFolder={async () => 'C:\\code\\app'} />);

    await userEvent.click(await screen.findByRole('button', { name: 'Create new project' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'C:\\code\\app is not empty. Choose an empty folder, or use "Adopt existing code" for a folder that already contains code.',
    );
    expect(screen.queryByRole('dialog', { name: 'Create new project' })).toBeNull();
    expect(creates).toBe(0);
  });

  it('US-068 AC-4: "Open existing project" on an empty folder offers "Create new project here"', async () => {
    const core = projectCore();
    let opens = 0;
    const session = await connect({
      ...core.handlers,
      'projects.inspectFolder': async () => ({ kind: 'empty' as const }),
      'projects.open': async () => {
        opens++;
        throw new Error('unexpected');
      },
      'projects.create': async (input) => core.open({ ...opened(), name: input.name, path: input.path }),
    });
    render(<App session={session} testMode={false} pickFolder={async () => '/home/me/notes'} />);

    await userEvent.click(await screen.findByRole('button', { name: 'Open existing project' }));
    const offer = await screen.findByRole('region', { name: 'Empty folder' });
    expect(offer).toHaveTextContent('/home/me/notes is empty');
    await userEvent.click(within(offer).getByRole('button', { name: 'Create new project here' }));
    const dialog = await screen.findByRole('dialog', { name: 'Create new project' });
    expect(within(dialog).getByRole('textbox', { name: 'Project name' })).toHaveValue('notes');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Create' }));

    expect(await screen.findByRole('heading', { name: 'Intent' }, { timeout: 15_000 })).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Empty folder' })).toBeNull();
    expect(opens).toBe(0);
  });

  it('US-019 AC-1/AC-2: opening a folder shows the project with its VCS badge and the non-git warning', async () => {
    const core = projectCore();
    const warning = 'No Git repository — runs are not isolated.';
    const session = await connect({
      ...core.handlers,
      'projects.open': async () => core.open(opened({ vcs: { mode: 'none' }, isolationWarning: warning })),
    });
    render(<App session={session} testMode={false} pickFolder={async () => 'C:\\work\\billing'} />);

    await userEvent.click(await screen.findByRole('button', { name: 'Open existing project' }));

    expect(await screen.findByText('No Git — runs are not isolated')).toBeInTheDocument();
    expect(screen.getByText(warning).closest('[role="status"]')).toHaveClass('callout-warning');
    expect(screen.getByRole('heading', { name: 'Dashboard' })).toBeInTheDocument();
  });

  it('US-019 AC-1 / US-079 AC-1: "Open existing project" on a non-empty folder without metadata offers "Adopt this folder"', async () => {
    const core = projectCore();
    const adopted: unknown[] = [];
    const analyses: unknown[] = [];
    let opens = 0;
    const session = await connect({
      ...core.handlers,
      'projects.inspectFolder': async () => ({ kind: 'notEmpty' as const, git: 'root' as const, suggestedSpecRoot: 'spec' }),
      'projects.checkSpecRoot': async () => ({ problem: null }),
      'projects.open': async () => {
        opens++;
        throw new Error('unexpected');
      },
      'projects.adopt': async (input) => {
        adopted.push(input);
        return core.open({ ...opened(), name: input.name, path: input.path, specRoot: input.specRoot });
      },
      // US-080: "Analyse the codebase now" is checked by default.
      'specs.analyze': async (input) => {
        analyses.push(input);
        return { ok: true as const, runId: 'run-a' };
      },
    });
    render(<App session={session} testMode={false} pickFolder={async () => 'C:\\plain'} />);

    await userEvent.click(await screen.findByRole('button', { name: 'Open existing project' }));
    const offer = await screen.findByRole('region', { name: 'Folder with existing code' });
    expect(offer).toHaveTextContent('C:\\plain has no SpecForge metadata');
    await userEvent.click(within(offer).getByRole('button', { name: 'Adopt this folder' }));
    const dialog = await screen.findByRole('dialog', { name: 'Adopt existing code' });
    await waitFor(() => expect(within(dialog).getByRole('button', { name: 'Adopt' })).toBeEnabled());
    await userEvent.click(within(dialog).getByRole('button', { name: 'Adopt' }));

    expect(await screen.findByRole('heading', { name: 'Intent' }, { timeout: 15_000 })).toBeInTheDocument();
    expect(adopted).toEqual([{ name: 'plain', path: 'C:\\plain', specRoot: 'spec', initGit: false }]);
    expect(analyses).toEqual([{ projectId: 'p9' }]);
    expect(screen.queryByRole('region', { name: 'Folder with existing code' })).toBeNull();
    expect(opens).toBe(0);
  });

  it('US-079 AC-1: the start card "Adopt existing code" picks a folder and opens the adopt dialog; empty and project folders are routed', async () => {
    const core = projectCore();
    const titles: string[] = [];
    let kind: 'notEmpty' | 'project' | 'empty' = 'notEmpty';
    const session = await connect({
      ...core.handlers,
      'projects.inspectFolder': async () =>
        kind === 'notEmpty' ? { kind, git: 'none' as const, suggestedSpecRoot: 'docs/spec' } : { kind },
      'projects.checkSpecRoot': async () => ({ problem: null }),
      'projects.open': async () => core.open(opened()),
      'projects.adopt': async (input) => core.open({ ...opened(), name: input.name, path: input.path }),
    });
    const pickFolder = async (title: string) => {
      titles.push(title);
      return 'C:\\code\\rails';
    };
    render(<App session={session} testMode={false} pickFolder={pickFolder} />);

    await userEvent.click(await screen.findByRole('button', { name: 'Adopt existing code' }));
    const dialog = await screen.findByRole('dialog', { name: 'Adopt existing code' });
    expect(within(dialog).getByRole('textbox', { name: 'Specification folder' })).toHaveValue('docs/spec');
    expect(titles).toEqual(['Choose the folder with your existing code']);
    await userEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('dialog', { name: 'Adopt existing code' })).toBeNull();

    kind = 'empty';
    await userEvent.click(screen.getByRole('button', { name: 'Adopt existing code' }));
    const create = await screen.findByRole('dialog', { name: 'Create new project' });
    await userEvent.click(within(create).getByRole('button', { name: 'Cancel' }));

    kind = 'project';
    await userEvent.click(screen.getByRole('button', { name: 'Adopt existing code' }));
    expect(await screen.findByRole('heading', { name: 'Dashboard' })).toBeInTheDocument();
  });

  it('cancelling the folder picker does nothing', async () => {
    let calls = 0;
    const session = await connect({
      ...projectCore().handlers,
      'projects.open': async () => {
        calls++;
        throw new Error('unexpected');
      },
    });
    render(<App session={session} testMode={false} pickFolder={async () => null} />);

    await userEvent.click(await screen.findByRole('button', { name: 'Open existing project' }));

    expect(calls).toBe(0);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('reopens a recent project, locates a missing one, switches and closes projects', async () => {
    const core = projectCore();
    const located: string[] = [];
    const session = await connect({
      ...core.handlers,
      'projects.recent': async () => [
        {
          id: 'p9',
          name: 'Task Manager',
          path: 'C:\\work\\task-manager',
          lastOpenedAt: null,
          phase: null,
          phaseLabel: 'Intent · not started',
          missing: false,
        },
        { id: 'p8', name: 'Moved', path: 'C:\\old', lastOpenedAt: null, phase: null, phaseLabel: null, missing: true },
      ],
      'projects.locate': async ({ path }) => {
        located.push(path);
        return {};
      },
      'projects.openById': async ({ projectId }) => core.open({ ...opened(), id: projectId }),
    });
    render(<App session={session} testMode={false} pickFolder={async () => 'C:\\new'} />);

    await userEvent.click(await screen.findByRole('button', { name: 'Locate Moved' }));
    expect(located).toEqual(['C:\\new']);

    await userEvent.click(screen.getByRole('button', { name: 'Open Task Manager' }));
    expect(await screen.findByRole('heading', { name: 'Dashboard' })).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Close project' }));
    expect(await screen.findByRole('button', { name: 'Create new project' })).toBeInTheDocument();
  });

  it('US-115: the Projects area lists all projects while one is open; rename and switch go to the core', async () => {
    const core = projectCore();
    core.open(opened());
    let rows = [
      {
        id: 'p9',
        name: 'Task Manager',
        path: 'C:\\work\\task-manager',
        vcsMode: 'git' as const,
        lastOpenedAt: null,
        phaseLabel: 'Intent · not started',
        missing: false,
        activeRuns: 1,
        pendingDecisions: 2,
      },
      {
        id: 'p7',
        name: 'Billing',
        path: 'C:\\work\\billing',
        vcsMode: 'none' as const,
        lastOpenedAt: null,
        phaseLabel: null,
        missing: false,
        activeRuns: 0,
        pendingDecisions: 0,
      },
    ];
    const switched: string[] = [];
    const session = await connect({
      ...core.handlers,
      'projects.overview': async () => rows,
      'projects.rename': async ({ projectId, name }) => {
        rows = rows.map((r) => (r.id === projectId ? { ...r, name } : r));
        return {};
      },
      'projects.openById': async ({ projectId }) => {
        switched.push(projectId);
        return core.open({ ...opened(), id: projectId, name: 'Billing' });
      },
    });
    render(<App session={session} testMode={false} pickFolder={async () => null} />);

    await userEvent.click(await screen.findByRole('button', { name: 'Projects' }));
    const table = await screen.findByRole('table', { name: 'Registered projects' });
    const current = within(table).getByRole('row', { name: /^Task Manager/ });
    expect(within(current).getByLabelText('2 pending decisions')).toBeInTheDocument();
    expect(within(current).getByRole('button', { name: 'Close Task Manager' })).toBeInTheDocument();

    await userEvent.click(within(table).getByRole('button', { name: 'Actions for Billing' }));
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Rename' }));
    const input = screen.getByRole('textbox', { name: 'Project name' });
    await userEvent.clear(input);
    await userEvent.type(input, 'Billing v2{Enter}');
    expect(await screen.findByRole('row', { name: /^Billing v2/ })).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Switch to Billing v2' }));
    expect(switched).toEqual(['p7']);
    expect(await screen.findByRole('heading', { name: 'Dashboard' })).toBeInTheDocument();
  });
});

describe('US-038: Kanban area', () => {
  it('loads the board of the open project, moves a card and refreshes the board and the run indicator', async () => {
    const core = projectCore();
    core.open(opened());
    let status: 'ready' | 'in_progress' = 'ready';
    const moves: unknown[] = [];
    const card = () => ({
      storyId: 'US-001',
      title: 'Login',
      size: 'S',
      approval: 'approved' as const,
      status,
      subState: (status === 'ready' ? 'none' : 'queued') as 'none' | 'queued',
      queueReason: null,
      waitingFor: [],
      statusNotice: null,
      dependsOn: [],
      related: [],
    });
    const session = await connect({
      ...core.handlers,
      'shell.state': async () => ({
        ...shellState,
        projects: [{ id: 'p9', name: 'Task Manager' }],
        currentProjectId: 'p9',
        vcs: { mode: 'git', branch: 'main' },
        storyCount: 1,
        runs: { running: 0, queued: status === 'in_progress' ? 1 : 0 },
      }),
      'board.get': async () => ({
        columns: (['backlog', 'ready', 'in_progress', 'review', 'done'] as const).map((s) => ({
          status: s,
          cards: s === status ? [card()] : [],
        })),
        queue: [],
        slots: { active: 0, limit: 3 },
      }),
      'board.move': async (input) => {
        moves.push(input);
        status = 'in_progress';
        return { ok: true };
      },
    });
    render(<App session={session} testMode={false} />);

    await userEvent.click(await screen.findByRole('button', { name: 'Kanban' }));
    await userEvent.selectOptions(await screen.findByRole('combobox', { name: 'Move US-001 to' }, { timeout: 5000 }), 'in_progress');

    expect(await screen.findByRole('region', { name: 'In Progress (1)' })).toBeInTheDocument();
    expect(moves).toEqual([{ projectId: 'p9', storyId: 'US-001', to: 'in_progress', beforeStoryId: null }]);
    expect(await screen.findByText('0 running · 1 queued')).toBeInTheDocument();
  });
});

describe('US-025: Specifications area', () => {
  it('lists artifacts, opens one in the editor and saves it through the core', async () => {
    const core = projectCore();
    core.open(opened());
    const saved: unknown[] = [];
    const session = await connect({
      ...core.handlers,
      'artifacts.list': async () => [
        { kind: 'intent', label: 'Intent', artifacts: [{ path: 'spec/01_intent/intent.md', approval: 'draft', invalid: null }] },
      ],
      'artifact.read': async () => ({ content: '# Intent\n', hash: 'h1' }),
      'artifact.save': async (input) => {
        saved.push(input);
        return { ok: true, hash: 'h2' };
      },
    });
    render(<App session={session} testMode={false} />);

    await userEvent.click(await screen.findByRole('button', { name: 'Specifications' }));
    await userEvent.click(await screen.findByRole('tab', { name: 'Intent & other' }));
    await userEvent.click(await screen.findByRole('tab', { name: 'intent.md' }));
    await userEvent.click(await screen.findByRole('tab', { name: 'Source' }));
    const { EditorView } = await import('@codemirror/view');
    const view = EditorView.findFromDOM(document.querySelector('.cm-content') as HTMLElement)!;
    act(() => view.dispatch({ changes: { from: view.state.doc.length, insert: 'More.\n' } }));
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));

    expect(await screen.findByText('Saved')).toBeInTheDocument();
    expect(saved).toEqual([{ projectId: 'p9', path: 'spec/01_intent/intent.md', content: '# Intent\nMore.\n', expectedHash: 'h1' }]);
  });
});

describe('US-015 / US-014 AC-3: Settings area', () => {
  const view = {
    global: { model: 'claude-opus-5-5', env: [] },
    project: null,
    effective: { model: 'claude-opus-5-5', env: [] },
    exec: {
      maxRunDurationS: 3600,
      idleTimeoutS: 600,
      notifications: true,
      logRetentionDays: 30,
      logLevel: 'info' as const,
      mergeCheckIntervalS: 60,
    },
    modelSuggestions: [],
  };

  it('shows agent defaults, project overrides, execution defaults and effective rules; saving reloads', async () => {
    const core = projectCore();
    core.open(opened());
    const calls: string[] = [];
    let disabled = false;
    const session = await connect({
      ...core.handlers,
      'settings.get': async () => view,
      'settings.saveAgent': async ({ scope }) => {
        calls.push(`agent ${scope.kind}`);
        return { ok: true };
      },
      'settings.saveExec': async () => {
        calls.push('exec');
        return { ok: true };
      },
      'rules.effective': async () => [
        { id: 'g1', effect: 'allow', toolName: 'Read', pattern: null, appliesTo: 'all', origin: 'global', disabled },
      ],
      'rules.setGlobalDisabled': async (input) => {
        disabled = input.disabled;
        calls.push(`rule ${input.ruleId} ${input.disabled}`);
        return {};
      },
    });
    render(<App session={session} testMode={false} />);

    await userEvent.click(await screen.findByRole('button', { name: 'Settings' }));
    const tab = async (name: string) => userEvent.click(await screen.findByRole('tab', { name }));
    await tab('Execution');
    await userEvent.click(await screen.findByRole('button', { name: 'Save execution defaults' }));
    await tab('Agent');
    await userEvent.click(screen.getAllByRole('button', { name: 'Save agent settings' })[1]!);
    expect(screen.getByRole('form', { name: 'Agent defaults (all projects)' })).toBeInTheDocument();
    await tab('Approval rules');
    await userEvent.click(await screen.findByRole('checkbox', { name: 'Use global rule Allow Read in this project' }));

    expect(await screen.findByText('Disabled for this project')).toBeInTheDocument();
    expect(calls).toEqual(['exec', 'agent project', 'rule g1 true']);
  });

  it('US-016: shows the project settings of the open project and saves them', async () => {
    const core = projectCore();
    core.open(opened());
    const saved: unknown[] = [];
    const session = await connect({
      ...core.handlers,
      'settings.get': async () => view,
      'rules.effective': async () => [],
      'projectSettings.get': async () => ({
        settings: {
          baseBranch: 'main',
          branchPattern: 'specforge/{storyId}',
          worktreeRoot: '/wt/p9',
          snapshotExclusions: [],
          concurrencyLimit: 3,
        },
        vcsMode: 'git',
        effectiveConcurrency: 3,
        concurrencyNote: null,
        instructions: { content: '', hash: null },
      }),
      'projectSettings.save': async (input) => {
        saved.push(input.settings.concurrencyLimit);
        return { ok: true };
      },
    });
    render(<App session={session} testMode={false} />);

    await userEvent.click(await screen.findByRole('button', { name: 'Settings' }));
    await userEvent.click(await screen.findByRole('tab', { name: 'Project' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Save project settings' }));

    expect(saved).toEqual([3]);
  });

  it('is available without an open project (global settings only)', async () => {
    const session = await connect({ ...projectCore().handlers, 'settings.get': async () => view });
    render(<App session={session} testMode={false} />);

    await userEvent.click(await screen.findByRole('button', { name: 'Settings' }));
    await userEvent.click(await screen.findByRole('tab', { name: 'Agent' }));

    expect(await screen.findByRole('form', { name: 'Agent defaults (all projects)' })).toBeInTheDocument();
    expect(screen.queryByRole('tab', { name: 'Approval rules' })).not.toBeInTheDocument();
  });
});

describe('US-012 AC-3: first start opens the setup wizard', () => {
  const steps = (['runtime', 'provider', 'git', 'rules', 'defaults', 'summary'] as const).map((id) => ({
    id,
    label: id,
    status: 'ok' as const,
    detail: '',
  }));

  it('shows the setup wizard while setup has not been done, then the start wizard', async () => {
    let setupState: 'not_started' | 'complete' = 'not_started';
    const session = await connect({
      ...projectCore().handlers,
      'setup.state': async () => ({ setupState, steps }),
      'setup.complete': async () => {
        setupState = 'complete';
        return {};
      },
    });
    render(<App session={session} testMode={false} />);

    await userEvent.click(await screen.findByRole('button', { name: /^summary/ }));
    expect(screen.queryByRole('navigation', { name: 'Primary' })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Finish' }));

    expect(await screen.findByRole('button', { name: 'Create new project' })).toBeInTheDocument();
  });

  it('opens the start wizard directly once setup is complete', async () => {
    const session = await connect({ ...projectCore().handlers, 'setup.state': async () => ({ setupState: 'complete', steps }) });
    render(<App session={session} testMode={false} />);
    expect(await screen.findByRole('button', { name: 'Create new project' })).toBeInTheDocument();
    expect(screen.queryByRole('navigation', { name: 'Setup steps' })).not.toBeInTheDocument();
  });
});

describe('US-026: approve in the Specifications area', () => {
  it('approves the open artifact and shows the Approved badge', async () => {
    const core = projectCore();
    core.open(opened());
    let approval: 'draft' | 'approved' = 'draft';
    const session = await connect({
      ...core.handlers,
      'artifacts.list': async () => [
        { kind: 'requirements', label: 'Requirements', artifacts: [{ path: 'spec/02_requirements/fr.md', approval, invalid: null }] },
      ],
      'artifact.read': async () => ({ content: `---\napproval: ${approval}\n---\n# FR\n`, hash: `h-${approval}` }),
      'artifact.approve': async () => {
        approval = 'approved';
        return { ok: true, hash: 'h2' };
      },
    });
    render(<App session={session} testMode={false} />);

    await userEvent.click(await screen.findByRole('button', { name: 'Specifications' }));
    await userEvent.click(await screen.findByRole('tab', { name: 'fr.md' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Approve' }));

    // The editor remounts with the re-read document; wait for the end state.
    await screen.findByText((_, el) => el?.classList.contains('artifact-toolbar') === true && el.textContent!.includes('Approved'));
    expect(screen.queryByRole('button', { name: 'Approve' })).not.toBeInTheDocument();
  });
});

describe('US-041 / US-043: Kanban area actions', () => {
  it('switches to the dependency graph, re-checks a blocked story and edits dependencies in the drawer', async () => {
    const core = projectCore();
    core.open(opened());
    const calls: string[] = [];
    const blocked = {
      storyId: 'US-004',
      title: 'Import',
      size: null,
      approval: 'approved' as const,
      status: 'in_progress' as const,
      subState: 'blocked_conflict' as const,
      queueReason: 'conflict' as const,
      waitingFor: ['src/a.ts'],
      statusNotice: null,
      dependsOn: ['US-001'],
      related: [],
    };
    const done = {
      ...blocked,
      storyId: 'US-001',
      title: 'Base',
      status: 'done' as const,
      subState: 'none' as const,
      queueReason: null,
      waitingFor: [],
      dependsOn: [],
    };
    const session = await connect({
      ...core.handlers,
      'shell.state': async () => ({
        ...shellState,
        projects: [{ id: 'p9', name: 'T' }],
        currentProjectId: 'p9',
        vcs: { mode: 'git', branch: 'main' },
        storyCount: 2,
      }),
      'board.get': async () => ({
        columns: (['backlog', 'ready', 'in_progress', 'review', 'done'] as const).map((s) => ({
          status: s,
          cards: [blocked, done].filter((c) => c.status === s),
        })),
        queue: ['US-004'],
        slots: { active: 0, limit: 3 },
      }),
      'board.recheck': async ({ storyId }) => {
        calls.push(`recheck ${storyId}`);
        return { ok: true };
      },
      'stories.removeDependency': async ({ from, to }) => {
        calls.push(`remove ${from}->${to}`);
        return { ok: true };
      },
    });
    render(<App session={session} testMode={false} />);

    await userEvent.click(await screen.findByRole('button', { name: 'Kanban' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Re-check US-004' }));
    await userEvent.click(screen.getByRole('button', { name: 'Open US-004' }));
    await userEvent.click(
      within(screen.getByRole('dialog', { name: 'US-004 Import' })).getByRole('button', { name: 'Remove dependency on US-001' }),
    );
    expect(calls).toEqual(['recheck US-004', 'remove US-004->US-001']);

    globalThis.ResizeObserver ??= class {
      observe() {}
      unobserve() {}
      disconnect() {}
    } as unknown as typeof ResizeObserver;
    await userEvent.click(screen.getByRole('radio', { name: 'Dependency graph' }));
    expect(await screen.findByRole('region', { name: 'Dependency graph' })).toBeInTheDocument();
  });
});

describe('US-082 AC-1: opening the feature wizard', () => {
  it('opens from the dashboard split button and with Ctrl+Shift+F from any screen', async () => {
    const core = projectCore();
    core.open(opened());
    const session = await connect({
      ...core.handlers,
      'phases.status': async () => ({
        phases: (['intent', 'requirements', 'design', 'stories', 'kanban'] as const).map((phase) => ({
          phase,
          state: phase === 'intent' ? ('approved' as const) : ('not_started' as const),
          step: 'write' as const,
          enabled: true,
          unapprovedInputs: [],
        })),
        recommended: 'requirements' as const,
        maintenance: false,
      }),
      'features.wizard.drafts': async () => [],
      'epics.list': async () => ({ epics: [], uncovered: [] }),
    });
    render(<App session={session} testMode={false} pickFolder={async () => null} />);

    await userEvent.click(await screen.findByRole('button', { name: '＋ Add feature' }));
    const sheet = await screen.findByRole('dialog', { name: 'Add feature' });
    await userEvent.click(within(sheet).getByRole('button', { name: 'Close' }));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Add feature' })).toBeNull());

    await userEvent.click(screen.getByRole('button', { name: 'Kanban' }));
    await userEvent.keyboard('{Control>}{Shift>}F{/Shift}{/Control}');
    expect(await screen.findByRole('dialog', { name: 'Add feature' })).toBeInTheDocument();
  });
});

describe('US-095 AC-1/AC-3: capturing ideas and turning them into features', () => {
  const phasesWithIntent = async () => ({
    phases: (['intent', 'requirements', 'design', 'stories', 'kanban'] as const).map((phase) => ({
      phase,
      state: phase === 'intent' ? ('approved' as const) : ('not_started' as const),
      step: 'write' as const,
      enabled: true,
      unapprovedInputs: [],
    })),
    recommended: 'requirements' as const,
    maintenance: false,
  });
  const ideaRow = {
    id: 'IDEA-001',
    text: 'Export board as PDF',
    note: null,
    source: 'shortcut',
    createdAt: '2026-11-20',
    state: 'new' as const,
    featureId: null,
    dismissReason: null,
  };

  it('Ctrl+Shift+I opens the capture popover from any screen; the Add feature menu offers Capture idea', async () => {
    const core = projectCore();
    core.open(opened());
    const capture = vi.fn(async () => ideaRow);
    const session = await connect({
      ...core.handlers,
      'phases.status': phasesWithIntent,
      'features.wizard.drafts': async () => [],
      'features.list': async () => [],
      'ideas.list': async () => ({ ideas: [], untriaged: 0 }),
      'ideas.capture': capture,
      'epics.list': async () => ({ epics: [], uncovered: [] }),
    });
    render(<App session={session} testMode={false} pickFolder={async () => null} />);

    await userEvent.click(await screen.findByRole('button', { name: 'More ways to add a feature' }));
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Capture idea' }));
    const menuDialog = await screen.findByRole('dialog', { name: 'Capture idea' });
    await userEvent.click(within(menuDialog).getByRole('button', { name: 'Cancel' }));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Capture idea' })).toBeNull());

    await userEvent.click(screen.getByRole('button', { name: 'Kanban' }));
    await userEvent.keyboard('{Control>}{Shift>}I{/Shift}{/Control}');
    const dialog = await screen.findByRole('dialog', { name: 'Capture idea' });
    await userEvent.type(within(dialog).getByRole('textbox', { name: 'Idea' }), 'Export board as PDF{Enter}');
    expect(capture).toHaveBeenCalledWith({ projectId: 'p9', text: 'Export board as PDF', source: 'shortcut' });
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Capture idea' })).toBeNull());
  });

  it('Turn into feature opens the wizard pre-filled and creates the draft for the idea', async () => {
    const core = projectCore();
    core.open(opened());
    const create = vi.fn(async ({ draft }: { draft: { text: string } }) => ({
      id: 'wiz-1',
      projectId: 'p9',
      step: 'describe' as const,
      draft,
      featureId: null,
      updatedAt: 't',
    }));
    const session = await connect({
      ...core.handlers,
      'phases.status': phasesWithIntent,
      'features.wizard.drafts': async () => [],
      'features.list': async () => [],
      'ideas.list': async () => ({ ideas: [ideaRow], untriaged: 1 }),
      'features.wizard.create': create as never,
      'features.wizard.update': (async ({ draft }: { draft: { text: string } }) => ({ ...(await create({ draft })) })) as never,
      'epics.list': async () => ({ epics: [], uncovered: [] }),
    });
    render(<App session={session} testMode={false} pickFolder={async () => null} />);

    const inbox = await screen.findByRole('region', { name: 'Idea inbox' });
    await userEvent.click(await within(inbox).findByRole('button', { name: 'Turn into feature' }));
    const sheet = await screen.findByRole('dialog', { name: 'Add feature' });
    expect(within(sheet).getByRole('textbox', { name: /What would you like/ })).toHaveValue('Export board as PDF');
    await waitFor(() =>
      expect(create).toHaveBeenCalledWith(
        expect.objectContaining({ projectId: 'p9', sourceIdea: 'IDEA-001', draft: { text: 'Export board as PDF' } }),
      ),
    );
  });
});

describe('US-145: staged start in the renderer', () => {
  it('AC-2: while the last project is reopened the start screen is not shown; the project follows', async () => {
    let state: Record<string, unknown> = { ...shellState, reopening: { projectId: 'p1', name: 'Tasks' } };
    const { server, session } = await (async () => {
      const { port1, port2 } = new MessageChannel();
      const server = serveContract(wrap(port2), {
        'system.ping': async ({ nonce }) => ({ nonce, pid: 99 }),
        'system.info': async () => ({ contractVersion: CONTRACT_VERSION, platform: 'test' }),
        'shell.state': async () => state as never,
        'projects.recent': async () => [],
      });
      const session = new CoreSession();
      await session.attach(wrap(port1));
      return { server, session };
    })();
    render(<App session={session} testMode={false} />);
    expect(await screen.findByRole('status', { name: 'Opening Tasks' })).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Start' })).not.toBeInTheDocument();

    state = { ...shellState };
    server.emit('project.changed', { projectId: 'p1' });
    expect(await screen.findByRole('region', { name: 'Start' })).toBeInTheDocument();
  });

  it('AC-3: unverified capabilities of the last start do not switch to limited mode', async () => {
    let caps = {
      agentAvailable: false,
      providerConfigured: false,
      gitAvailable: true,
      aiAvailable: false,
      missing: 'No agent runtime is available.',
      verified: false,
    };
    const { port1, port2 } = new MessageChannel();
    const server = serveContract(wrap(port2), {
      'system.ping': async ({ nonce }) => ({ nonce, pid: 99 }),
      'system.info': async () => ({ contractVersion: CONTRACT_VERSION, platform: 'test' }),
      'shell.state': async () => shellState,
      'projects.recent': async () => [],
      'capabilities.get': async () => caps,
    });
    const session = new CoreSession();
    await session.attach(wrap(port1));
    render(<App session={session} testMode={false} />);
    await screen.findByRole('region', { name: 'Start' });
    expect(screen.queryByRole('region', { name: 'AI functions disabled' })).not.toBeInTheDocument();

    caps = { ...caps, verified: true };
    server.emit('capabilities.changed', caps);
    expect(await screen.findByRole('region', { name: 'AI functions disabled' })).toBeInTheDocument();
  });
});

describe('US-145 AC-2: a failed reopen', () => {
  it('shows the start screen with the reason', async () => {
    const session = await connect({
      'shell.state': async () => ({ ...shellState, reopenFailed: { name: 'Tasks', reason: 'project.yaml is not readable.' } }) as never,
      'projects.recent': async () => [],
    });
    render(<App session={session} testMode={false} />);
    await screen.findByRole('region', { name: 'Start' });
    expect(await screen.findByText('Tasks could not be opened: project.yaml is not readable.')).toBeInTheDocument();
  });
});

describe('US-146: the start does not wait for the setup health check', () => {
  it('takes the setup state from shell.state and does not query setup.state', async () => {
    const setupState = vi.fn(async () => ({ setupState: 'complete' as const, steps: [] }));
    const session = await connect({
      'shell.state': async () => ({ ...shellState, setupState: 'complete' }) as never,
      'projects.recent': async () => [],
      'setup.state': setupState,
    });
    render(<App session={session} testMode={false} />);
    await screen.findByRole('region', { name: 'Start' });
    expect(setupState).not.toHaveBeenCalled();
  });

  it('a first start (setup not started) still opens the setup wizard', async () => {
    const session = await connect({
      'shell.state': async () => ({ ...shellState, setupState: 'not_started' }) as never,
      'setup.state': async () => ({
        setupState: 'not_started' as const,
        steps: (['runtime', 'provider', 'git', 'rules', 'defaults', 'summary'] as const).map((id) => ({
          id,
          label: id,
          status: 'ok' as const,
          detail: '',
        })),
      }),
      'projects.recent': async () => [],
    });
    render(<App session={session} testMode={false} />);
    expect(await screen.findByRole('navigation', { name: 'Setup steps' }, { timeout: 15_000 })).toBeInTheDocument();
  });
});

describe('US-251 AC-1/AC-3: Go to element from the shell', () => {
  const hits = [
    { id: 'FR-007', title: 'Tabs', kind: 'requirements', type: 'fr', path: 'spec/02_requirements/fr.md', line: 3 },
    { id: 'D5', title: 'Desktop', kind: 'intent', type: 'decision', path: 'spec/01_intent/intent.md', line: 2 },
    { id: 'US-001', title: 'First story', kind: 'story', type: 'story', path: 'spec/04_user_stories/US-001-first.md', line: null },
  ];
  async function renderApp() {
    const core = projectCore();
    core.open(opened());
    const reads: string[] = [];
    const session = await connect({
      ...core.handlers,
      'artifacts.list': async () => [
        { kind: 'intent', label: 'Intent', artifacts: [{ path: 'spec/01_intent/intent.md', approval: 'draft', invalid: null }] },
        {
          kind: 'requirements',
          label: 'Requirements',
          artifacts: [{ path: 'spec/02_requirements/fr.md', approval: 'draft', invalid: null }],
        },
      ],
      'artifact.read': async ({ path }) => {
        reads.push(path);
        return { content: '# Doc\n\n### FR-007: Tabs\n', hash: `h:${path}` };
      },
      'elements.search': async ({ query }) => ({ results: hits.filter((h) => h.id.toLowerCase().startsWith(query.toLowerCase())) }),
    });
    render(<App session={session} testMode={false} />);
    await screen.findByRole('button', { name: 'Specifications' });
    return { reads };
  }

  it('Ctrl+P and the top-bar button open the dialog; an artifact element opens its Specifications tab and file', async () => {
    const { reads } = await renderApp();
    expect(await screen.findByRole('button', { name: 'Go to element' })).toBeInTheDocument();
    await waitFor(async () => {
      await userEvent.keyboard('{Control>}p{/Control}');
      expect(screen.getByRole('dialog', { name: 'Go to element' })).toBeInTheDocument();
    });
    await userEvent.type(screen.getByRole('combobox', { name: 'Search elements' }), 'fr');
    await userEvent.click(await screen.findByRole('option', { name: /FR-007/ }));

    expect(screen.queryByRole('dialog', { name: 'Go to element' })).not.toBeInTheDocument();
    expect(await screen.findByRole('tab', { name: 'Requirements' })).toHaveAttribute('aria-selected', 'true');
    await waitFor(() => expect(reads.at(-1)).toBe('spec/02_requirements/fr.md'));
  });

  it('an intent decision opens the Intent area; a story opens the board', async () => {
    await renderApp();
    await userEvent.click(await screen.findByRole('button', { name: 'Go to element' }));
    await userEvent.type(screen.getByRole('combobox', { name: 'Search elements' }), 'd5');
    await screen.findByRole('option', { name: /D5/ });
    await userEvent.keyboard('{Enter}');
    expect(await screen.findByRole('button', { name: 'Intent' }, { timeout: 5_000 })).toHaveAttribute('aria-current', 'page');

    await userEvent.click(screen.getByRole('button', { name: 'Go to element' }));
    await userEvent.type(screen.getByRole('combobox', { name: 'Search elements' }), 'us');
    await screen.findByRole('option', { name: /US-001/ });
    await userEvent.keyboard('{Enter}');
    expect(await screen.findByRole('button', { name: 'Kanban' }, { timeout: 5_000 })).toHaveAttribute('aria-current', 'page');
  });
});
