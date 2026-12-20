// SPDX-License-Identifier: Apache-2.0
// Projects area (US-115, UC-003, FR-003): every registered project with path, mode, phase, active runs and pending
// decisions; switch, rename, close, locate and remove (unlink) — workspace files are never touched.
import { Bell, FolderCode, FolderOpen, FolderPlus, FolderX, GitBranch, Play, TriangleAlert } from 'lucide-react';
import { useCallback, useEffect, useState, type FormEvent, type ReactNode } from 'react';
import type { QueryOutput } from '@specforge/ipc-contract';
import { Dialog, EmptyState, Menu, PageHeader, Skeleton, StatusBadge } from '../components/index.js';
import { Icon } from '../components/icons.js';

export type ProjectOverview = QueryOutput<'projects.overview'>[number];

export interface ProjectsAreaProps {
  currentProjectId: string | null;
  /** Changes whenever the shell state changes; the list is reloaded then (e.g. run counts). */
  refreshKey: unknown;
  load(): Promise<ProjectOverview[]>;
  onSwitch(projectId: string): void;
  onClose(): void;
  onRename(projectId: string, name: string): Promise<void>;
  /** Rejects with a user-facing message, e.g. while runs are active. */
  onRemove(projectId: string): Promise<void>;
  /** Open/create/adopt/locate need the native folder picker; without a handler the action is hidden. */
  onLocate?(projectId: string): void;
  onOpenExisting?(): void;
  onCreateNew?(): void;
  onAdoptExisting?(): void;
  /** US-132 AC-3: the current project's setup checklist entry (rendered below the list). */
  currentProjectChecklist?: ReactNode;
}

const message = (e: unknown): string => (e instanceof Error ? e.message : String(e));

const plural = (n: number, one: string, many: string): string => `${n} ${n === 1 ? one : many}`;

/** Why a project cannot be removed right now, or null. */
function removeBlocker(project: ProjectOverview, current: boolean): string | null {
  if (current) return 'Close the project before removing it.';
  if (project.activeRuns > 0) return `Cancel the active ${project.activeRuns === 1 ? 'run' : 'runs'} before removing the project.`;
  return null;
}

function ProjectRow({
  project,
  current,
  props,
  onRenamed,
  onAskRemove,
}: {
  project: ProjectOverview;
  current: boolean;
  props: ProjectsAreaProps;
  onRenamed(name: string): Promise<void>;
  onAskRemove(): void;
}) {
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(project.name);
  const blocker = removeBlocker(project, current);

  const submit = (event: FormEvent): void => {
    event.preventDefault();
    setEditing(false);
    const trimmed = name.trim();
    if (trimmed !== '' && trimmed !== project.name) void onRenamed(trimmed);
  };

  return (
    <tr
      aria-label={project.name}
      aria-current={current ? 'true' : undefined}
      className={project.missing ? 'project-row-missing' : undefined}
    >
      <td className="project-name-cell">
        {editing ? (
          <form className="recent-rename" onSubmit={submit}>
            <input className="input" aria-label="Project name" value={name} onChange={(e) => setName(e.target.value)} autoFocus />
            <button className="btn btn-primary btn-sm" type="submit">
              Save
            </button>
            <button
              className="btn btn-ghost btn-sm"
              type="button"
              onClick={() => {
                setName(project.name);
                setEditing(false);
              }}
            >
              Cancel
            </button>
          </form>
        ) : (
          <>
            <span className="project-name">{project.name}</span>
            <span className="project-path path" title={project.path}>
              {project.path}
            </span>
          </>
        )}
      </td>
      <td>
        {project.vcsMode === 'git' ? (
          <span className="badge badge-neutral">
            <Icon icon={GitBranch} />
            <span>Git</span>
          </span>
        ) : (
          <span className="badge badge-warning" title="Runs are not isolated">
            <Icon icon={TriangleAlert} />
            <span>No Git</span>
          </span>
        )}
      </td>
      <td>
        {project.missing ? (
          <StatusBadge status="missing" tone="warning" label="Folder not found" />
        ) : (
          project.phaseLabel && <span className="project-phase">{project.phaseLabel}</span>
        )}
      </td>
      <td className="project-count">
        <span
          aria-label={plural(project.activeRuns, 'active run', 'active runs')}
          className={project.activeRuns > 0 ? 'project-count-active' : undefined}
        >
          <Icon icon={Play} /> {project.activeRuns}
        </span>
      </td>
      <td className="project-count">
        <span
          aria-label={plural(project.pendingDecisions, 'pending decision', 'pending decisions')}
          className={project.pendingDecisions > 0 ? 'project-count-attention' : undefined}
        >
          <Icon icon={Bell} /> {project.pendingDecisions}
        </span>
      </td>
      <td className="project-actions">
        {current ? (
          <>
            <StatusBadge status="open" tone="info" label="Open" />
            <button className="btn btn-ghost btn-sm" type="button" aria-label={`Close ${project.name}`} onClick={props.onClose}>
              Close
            </button>
          </>
        ) : project.missing ? (
          props.onLocate && (
            <button
              className="btn btn-secondary btn-sm"
              type="button"
              aria-label={`Locate ${project.name}`}
              onClick={() => props.onLocate?.(project.id)}
            >
              Locate
            </button>
          )
        ) : (
          <button
            className="btn btn-secondary btn-sm"
            type="button"
            aria-label={`Switch to ${project.name}`}
            onClick={() => props.onSwitch(project.id)}
          >
            Switch to
          </button>
        )}
        <Menu
          label={`Actions for ${project.name}`}
          items={[
            ...(project.missing ? [] : [{ label: 'Rename', onSelect: () => setEditing(true) }]),
            {
              label: 'Remove from list',
              onSelect: onAskRemove,
              danger: true,
              disabled: blocker !== null,
              ...(blocker ? { hint: blocker } : {}),
            },
          ]}
        />
      </td>
    </tr>
  );
}

export function ProjectsArea(props: ProjectsAreaProps) {
  const { load, refreshKey } = props;
  const [projects, setProjects] = useState<ProjectOverview[] | null>(null);
  const [error, setError] = useState<string | undefined>();
  const [removing, setRemoving] = useState<ProjectOverview | undefined>();

  const reload = useCallback(async (): Promise<void> => {
    try {
      setProjects(await load());
    } catch (e) {
      setError(message(e));
    }
  }, [load]);

  useEffect(() => {
    void reload();
  }, [reload, refreshKey]);

  const act = async (fn: () => Promise<void>): Promise<void> => {
    try {
      await fn();
      setError(undefined);
    } catch (e) {
      setError(message(e));
    }
    await reload();
  };

  const confirmRemove = (): void => {
    if (!removing) return;
    const project = removing;
    setRemoving(undefined);
    void act(() => props.onRemove(project.id));
  };

  const actions = (
    <>
      {props.onOpenExisting && (
        <button className="btn btn-secondary" type="button" onClick={props.onOpenExisting}>
          <Icon icon={FolderOpen} /> Open existing project
        </button>
      )}
      {props.onAdoptExisting && (
        <button className="btn btn-secondary" type="button" onClick={props.onAdoptExisting}>
          <Icon icon={FolderCode} /> Adopt existing code
        </button>
      )}
      {props.onCreateNew && (
        <button className="btn btn-primary" type="button" onClick={props.onCreateNew}>
          <Icon icon={FolderPlus} /> Create new project
        </button>
      )}
    </>
  );

  return (
    <section className="projects-area" aria-label="Projects">
      <PageHeader
        title="Projects"
        description="All projects registered in SpecForge. Removing a project only unlinks it — its files stay where they are."
        actions={actions}
      />
      {error && <p role="alert">{error}</p>}
      {projects === null ? (
        !error && <Skeleton label="Loading projects" lines={3} />
      ) : projects.length === 0 ? (
        <EmptyState icon={FolderX} title="No projects" description="Create, open or adopt a project to get started." />
      ) : (
        <table className="project-list" aria-label="Registered projects">
          <thead>
            <tr>
              <th scope="col">Project</th>
              <th scope="col">Mode</th>
              <th scope="col">Phase</th>
              <th scope="col">Runs</th>
              <th scope="col">Decisions</th>
              <th scope="col">
                <span className="visually-hidden">Actions</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {projects.map((p) => (
              <ProjectRow
                key={`${p.id}:${p.name}`}
                project={p}
                current={p.id === props.currentProjectId}
                props={props}
                onRenamed={(name) => act(() => props.onRename(p.id, name))}
                onAskRemove={() => setRemoving(p)}
              />
            ))}
          </tbody>
        </table>
      )}
      {props.currentProjectId && props.currentProjectChecklist}
      {removing && (
        <Dialog role="alertdialog" tone="danger" title={<>Remove {removing.name}?</>} onClose={() => setRemoving(undefined)}>
          <p>The project is removed from SpecForge; files in {removing.path} are not deleted.</p>
          <div className="dialog-footer">
            <button className="btn btn-secondary" type="button" onClick={() => setRemoving(undefined)}>
              Cancel
            </button>
            <button className="btn btn-danger" type="button" onClick={confirmRemove}>
              Remove from list
            </button>
          </div>
        </Dialog>
      )}
    </section>
  );
}
