// SPDX-License-Identifier: Apache-2.0
// Renderer root: connects the shell and its areas to the core session (US-017, US-018, US-019, US-022).
import type { DecisionsRequest } from './dashboard/DecisionsCard.js';
import type { ElementHit } from './shell/GoToElement.js';
import type { ElementRequest } from './specs/SpecificationsArea.js';
import { ReviewDecisionsButton } from './decisions/ReviewDecisionsButton.js';
import { Callout, LoadBoundary, PageHeader, Skeleton } from './components/index.js';
import { specLayout } from '@specforge/domain';
import {
  Suspense,
  lazy,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ComponentProps,
  type ComponentType,
  type ReactNode,
} from 'react';
import type { CommandOutput } from '@specforge/ipc-contract';
import type { QueryOutput } from '@specforge/ipc-contract';
import type { CoreSession, CoreStatus } from './core/core-session.js';
import { type ImpactFlags, PendingDecisionsPanel, type PendingGroups } from './pending/PendingDecisionsPanel.js';
import { Toasts, type Toast } from './pending/Toasts.js';
import { CloseGuard, type CloseBridge } from './shell/CloseGuard.js';
import { DashboardArea } from './dashboard/DashboardArea.js';
import { markFirstScreen } from './splash.js';
import type { ChatSelection, NewThread } from './chat/ChatArea.js';
import { PhaseStepper, type PhaseStatus } from './shell/PhaseStepper.js';
import type { IdeaSource } from './features/CaptureIdeaDialog.js';
import type { AdoptFolder, SpecImporter } from './projects/AdoptProjectDialog.js';
import type { ImportPreview } from './projects/import-format.js';
import { ADOPT_HINT, CreateProjectDialog } from './projects/CreateProjectDialog.js';
import { StartWizard, type RecentProject } from './projects/StartWizard.js';
import type { ThemeBridge } from './settings/AppearanceSettings.js';
import type { OpenConsole } from './setup/SetupWizard.js';
import { AppShell, AREAS, type Area, type ShellState } from './shell/AppShell.js';
import { SetupChecklist, type SetupTarget } from './dashboard/SetupChecklist.js';
import { SpecLayoutContext } from './specs/spec-layout-context.js';
import { EditorToolsProvider } from './markdown/editor-tools.js';
import { QuestionsProvider, type QuestionsApi } from './questions/QuestionsHost.js';

// US-147 (NFR-036): areas and dialogs other than the first screens load on demand (own chunks).
const DecisionReview = lazy(() => import('./decisions/DecisionReview.js').then((m) => ({ default: m.DecisionReview })));
const KanbanArea = lazy(() => import('./board/KanbanArea.js').then((m) => ({ default: m.KanbanArea })));
const ExecutionsArea = lazy(() => import('./executions/ExecutionsArea.js').then((m) => ({ default: m.ExecutionsArea })));
const IntentArea = lazy(() => import('./intent/IntentArea.js').then((m) => ({ default: m.IntentArea })));
// US-179: the adopt / import dialogs are only needed when a folder is adopted.
const AdoptProjectDialog = lazy(() => import('./projects/AdoptProjectDialog.js').then((m) => ({ default: m.AdoptProjectDialog })));
const ImportSummaryDialog = lazy(() => import('./projects/ImportSummaryDialog.js').then((m) => ({ default: m.ImportSummaryDialog })));
// US-199: the run base notice of the import summary.
const RunBaseNotice = lazy(() => import('./board/RunBaseNotice.js').then((m) => ({ default: m.RunBaseNotice })));
const EpicNamesDialog = lazy(() => import('./specs/EpicNamesDialog.js').then((m) => ({ default: m.EpicNamesDialog })));
const CommitSpecDialog = lazy(() => import('./shell/CommitSpecDialog.js').then((m) => ({ default: m.CommitSpecDialog })));
const ComponentGallery = lazy(() => import('./components/ComponentGallery.js').then((m) => ({ default: m.ComponentGallery })));
const FeaturePage = lazy(() => import('./features/FeaturePage.js').then((m) => ({ default: m.FeaturePage })));
const BaselineDialog = lazy(() => import('./features/BaselineDialog.js').then((m) => ({ default: m.BaselineDialog })));
const FeatureWizard = lazy(() => import('./features/FeatureWizard.js').then((m) => ({ default: m.FeatureWizard })));
const ProjectsArea = lazy(() => import('./projects/ProjectsArea.js').then((m) => ({ default: m.ProjectsArea })));
const SettingsArea = lazy(() => import('./settings/SettingsArea.js').then((m) => ({ default: m.SettingsArea })));
const SpecificationsArea = lazy(() => import('./specs/SpecificationsArea.js').then((m) => ({ default: m.SpecificationsArea })));
// Opened on demand (Ctrl/Cmd+Shift+I, chat, dashboard): not part of the start chunk (US-147). Preloaded after the first
// screen, so the dialog is there at once and the text typed right after the shortcut is not lost (NFR-032).
let loadedCaptureIdea: ComponentType<ComponentProps<typeof LazyCaptureIdeaDialog>> | undefined;
const loadCaptureIdea = () =>
  import('./features/CaptureIdeaDialog.js').then((m) => {
    loadedCaptureIdea = m.CaptureIdeaDialog;
    return { default: m.CaptureIdeaDialog };
  });
const LazyCaptureIdeaDialog = lazy(loadCaptureIdea);
function CaptureIdeaDialog(props: ComponentProps<typeof LazyCaptureIdeaDialog>) {
  const Loaded = loadedCaptureIdea ?? LazyCaptureIdeaDialog;
  return <Loaded {...props} />;
}
const ChatArea = lazy(() => import('./chat/ChatArea.js').then((m) => ({ default: m.ChatArea })));
// The setup wizard is only needed on a first start or from Settings: its own chunk (US-147 start-chunk budget).
const SetupWizard = lazy(() => import('./setup/SetupWizard.js').then((m) => ({ default: m.SetupWizard })));
const GoToElement = lazy(() => import('./shell/GoToElement.js').then((m) => ({ default: m.GoToElement })));

const EMPTY_STATE: ShellState = {
  projects: [],
  currentProjectId: null,
  vcs: null,
  runs: { running: 0, queued: 0 },
  pendingDecisions: 0,
  storyCount: 0,
};

type OpenedProject = CommandOutput<'projects.open'>;

/** Test-mode controls used by the end-to-end tests (US-005). */
function Diagnostics({ session }: { session: CoreSession }) {
  const [pong, setPong] = useState('');
  const [count, setCount] = useState(0);
  const ping = async (): Promise<void> => {
    try {
      const result = await session.ping();
      // The counter makes every answer a new text (the e2e test clears the output between pings).
      setCount((n) => n + 1);
      setPong(`pong from pid ${result.pid} #${count + 1}`);
    } catch (e) {
      setPong(`error: ${(e as Error).message}`);
    }
  };
  return (
    <section aria-label="Diagnostics">
      <button className="btn btn-secondary" type="button" data-testid="ping" onClick={() => void ping()}>
        Ping core
      </button>
      <button
        className="btn btn-secondary"
        type="button"
        data-testid="crash"
        onClick={() => void session.client().command('system.crash', {})}
      >
        Crash core
      </button>
      <output data-testid="pong">{pong}</output>
    </section>
  );
}

export interface AppProps {
  session: CoreSession;
  testMode: boolean;
  /** Native folder picker (main process); absent outside Electron. */
  pickFolder?(title: string): Promise<string | null>;
  /** US-133: Claude Console pages opened by main (allow-list). */
  openConsole?: OpenConsole;
  /** OS notification (main process); used when the window is not focused (US-053 AC-3). */
  notify?(title: string, body: string): void;
  isFocused?(): boolean;
  /** Window close handshake with the main process (US-049). */
  closeBridge?: CloseBridge;
  /** Colour theme preference held by the main process (US-077). */
  theme?: ThemeBridge;
}

type Capabilities = QueryOutput<'capabilities.get'>;

const message = (e: unknown): string => (e instanceof Error ? e.message : String(e));

export function App({
  session,
  testMode,
  pickFolder,
  openConsole,
  notify,
  isFocused = () => document.hasFocus(),
  closeBridge,
  theme,
}: AppProps) {
  const [status, setStatus] = useState<CoreStatus>(session.currentStatus);
  const [state, setState] = useState<ShellState>(EMPTY_STATE);
  const [active, setActive] = useState<Area>('dashboard');
  const [recent, setRecent] = useState<RecentProject[]>([]);
  /** US-068: folder picked for a new project (create dialog open) and an empty folder offered by "Open existing project". */
  const [createFolder, setCreateFolder] = useState<string | null>(null);
  const [emptyFolder, setEmptyFolder] = useState<string | null>(null);
  // US-079: a folder with existing code — offered for adoption, or shown in the adopt dialog.
  const [codeFolder, setCodeFolder] = useState<AdoptFolder | null>(null);
  const [adoptFolder, setAdoptFolder] = useState<AdoptFolder | null>(null);
  /** US-179 AC-4: the summary shown after importing an existing specification. */
  const [importSummary, setImportSummary] = useState<ImportPreview | null>(null);
  /** US-183: *Create epic files for n epic names* from the import summary. */
  const [epicNames, setEpicNames] = useState(false);
  const [gitAvailable, setGitAvailable] = useState(true);
  const [warning, setWarning] = useState<string | null>(null);
  const [error, setError] = useState<string | undefined>();
  /** UC-028: the setup wizard opens while setup has not been done (or when the user runs it again). */
  const [showSetup, setShowSetup] = useState(false);
  const [setupAtFirstIncomplete, setSetupAtFirstIncomplete] = useState(false);
  /** US-110: the wizard was re-opened from Settings (at this step, or the first one). */
  const [setupFromSettings, setSetupFromSettings] = useState<{ step?: 'runtime' | 'provider' | 'git' | 'rules' } | null>(null);
  const [setupChecked, setSetupChecked] = useState(false);
  /** US-013: AI actions are disabled while capabilities are missing (unknown = not restricted). */
  const [capabilities, setCapabilities] = useState<Capabilities | null>(null);
  const [pendingOpen, setPendingOpen] = useState(false);
  /** US-086: potentially impacted flags, shown with the pending decisions. */
  const [impacts, setImpacts] = useState<ImpactFlags>([]);
  const [specChanges, setSpecChanges] = useState(0);
  /** US-033: phase stepper of the open project and the phase chosen in it. */
  const [phases, setPhases] = useState<PhaseStatus | null>(null);
  const [specPhase, setSpecPhase] = useState<'requirements' | 'design' | 'stories' | null>(null);
  /** US-251: *Go to element* and the element it opens (Specifications file at a line, or the intent). */
  const [goToOpen, setGoToOpen] = useState(false);
  const [elementRequest, setElementRequest] = useState<ElementRequest | null>(null);
  const [intentFocus, setIntentFocus] = useState<ElementRequest | null>(null);
  /** US-250: the decision register / review requested from the dashboard. */
  const [decisionRequest, setDecisionRequest] = useState<DecisionsRequest | null>(null);
  /** US-061: navigation targets from the dashboard. */
  const [openArtifact, setOpenArtifact] = useState<string | null>(null);
  const [boardEpic, setBoardEpic] = useState<string | null>(null);
  /** US-174 AC-3: a story linked from the pipeline editor, opened in its drawer on the board. */
  const [boardStory, setBoardStory] = useState<string | null>(null);
  const boardStoryShown = useCallback(() => setBoardStory(null), []);
  // US-142: *View plan* opens the board on the plan view (consumed by the next board render).
  const [boardView, setBoardView] = useState<'board' | 'plan'>('board');
  useEffect(() => {
    // The board reads it as its initial view only; later openings start on the board again.
    if (active === 'kanban' && boardView === 'plan') setBoardView('board');
  }, [active, boardView]);
  // NFR-032: the idea dialog is loaded once a project is open, after the first screen (not in the start chunk).
  const projectOpen = state.currentProjectId !== null;
  useEffect(() => {
    if (!projectOpen || loadedCaptureIdea) return;
    const timer = setTimeout(() => void loadCaptureIdea(), 0);
    return () => clearTimeout(timer);
  }, [projectOpen]);
  // US-139 AC-4: the chat's thread and unsent message survive switching areas (per project, this session).
  const [chat, setChat] = useState<{ projectId: string; selection: ChatSelection } | null>(null);
  // US-140 AC-2: *New question* on the dashboard starts a new thread in the Chat area.
  const [chatStartNew, setChatStartNew] = useState<boolean | NewThread>(false);
  /** US-112: the decision review opened from the next step. */
  const [decisionReview, setDecisionReview] = useState(false);
  /** Epic review opened from the pending decisions (US-104). */
  const [reviewEpic, setReviewEpic] = useState<string | null>(null);
  const [committing, setCommitting] = useState(false);
  /** US-082: the feature wizard (new feature or a stored draft) and the last saved feature intent. */
  const [wizard, setWizard] = useState<{
    resumeId: string | null;
    idea?: { id: string; text: string; note: string | null };
    /** US-100: the chat agent's summary. */
    text?: string;
  } | null>(null);
  /** US-095: the open *Capture idea* popover and where it was opened from. */
  const [capture, setCapture] = useState<{ source: IdeaSource; text?: string } | null>(null);
  /** US-096: the *Create spec baseline* dialog. */
  const [baselineOpen, setBaselineOpen] = useState(false);
  /** US-084: the open feature page (shown instead of the area content). */
  const [featureView, setFeatureView] = useState<string | null>(null);
  // US-143: the splash stays until the first screen is known (shell state loaded).
  const [stateLoaded, setStateLoaded] = useState(false);
  const [pending, setPending] = useState<PendingGroups>([]);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const questionsApi = useRef<QuestionsApi | null>(null);
  const nextToast = useRef(1);
  const dismissToast = useCallback((id: number) => setToasts((ts) => ts.filter((t) => t.id !== id)), []);
  /** US-070 AC-5: test-only component gallery (`#gallery`). */
  const [gallery, setGallery] = useState(() => testMode && window.location.hash === '#gallery');

  useEffect(() => session.onStatus(setStatus), [session]);
  useEffect(() => {
    if (!testMode) return;
    const onHash = () => setGallery(window.location.hash === '#gallery');
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, [testMode]);
  // US-146: whether the setup wizard opens comes with the shell state (no runtime/Git check before the first screen);
  // only a core without it is asked for the full setup state.
  const setupFromShell = state.setupState;
  useEffect(() => {
    if (status !== 'connected' || !stateLoaded) return;
    if (setupFromShell !== undefined) {
      setShowSetup(setupFromShell === 'not_started');
      setSetupChecked(true);
      return;
    }
    session
      .client()
      .query('setup.state', {})
      .then(
        (setup) => setShowSetup(setup.setupState === 'not_started'),
        // A core without setup support must not block the app.
        () => setShowSetup(false),
      )
      .finally(() => setSetupChecked(true));
    // Once per connection: later shell-state refreshes must not reopen a dismissed wizard.
  }, [session, status, stateLoaded]);
  useEffect(() => {
    const client = status === 'connected' ? session.connectedClient() : undefined;
    if (!client) return;
    client.query('capabilities.get', {}).then(setCapabilities, () => setCapabilities(null));
    return client.subscribe('capabilities.changed', setCapabilities);
  }, [session, status]);
  // US-145 AC-3: limited mode only from this start's health check, not from the stored capabilities of the last one.
  const limited = capabilities !== null && !capabilities.aiAvailable && capabilities.verified !== false;
  const aiDisabledReason = limited ? `AI functions are disabled: ${capabilities!.missing} Complete the setup to enable them.` : null;

  const refresh = useCallback(async (): Promise<void> => {
    const next = await session.client().query('shell.state', {});
    setState(next);
    setStateLoaded(true);
    setPhases(
      next.currentProjectId !== null
        ? await session
            .client()
            .query('phases.status', { projectId: next.currentProjectId })
            .catch(() => null)
        : null,
    );
    // US-023 AC-1: uncommitted spec files (git mode only; a core without the query shows none).
    setSpecChanges(
      next.currentProjectId !== null && next.vcs?.mode === 'git'
        ? await session
            .client()
            .query('specCommit.status', { projectId: next.currentProjectId })
            .then(
              (s) => s.files.length,
              () => 0,
            )
        : 0,
    );
    if (next.currentProjectId === null) {
      // An unavailable registry shows an empty list.
      setRecent(
        await session
          .client()
          .query('projects.recent', {})
          .catch(() => []),
      );
    }
  }, [session]);

  useEffect(() => {
    if (status === 'connected') void refresh().catch(() => undefined);
  }, [status, refresh]);

  const projectId = state.currentProjectId;
  const gitMode = state.vcs?.mode === 'git';
  // US-024 AC-2: merged branches are detected within seconds of returning to the window.
  useEffect(() => {
    if (!projectId || !gitMode || status !== 'connected') return;
    const onFocus = () =>
      void session
        .client()
        .command('merge.check', { projectId })
        .catch(() => undefined);
    window.addEventListener('focus', onFocus);
    return () => window.removeEventListener('focus', onFocus);
  }, [session, status, projectId, gitMode]);
  const loadPending = useCallback(async (): Promise<void> => {
    if (!projectId) return setPending([]);
    setPending(await session.client().query('pending.list', { projectId }));
    setImpacts(
      await session
        .client()
        .query('impact.flags', { projectId })
        .catch(() => []),
    );
  }, [session, projectId]);

  // US-053 AC-3: in-app toasts; an OS notification when the window is not focused and notifications are enabled.
  const alert = useCallback(
    (text: string, tone: Toast['tone'], wantsNotification: boolean, permissionId?: string, action?: Toast['action']) => {
      const id = nextToast.current++;
      setToasts((ts) => [...ts, { id, text, tone, ...(permissionId ? { permissionId } : {}), ...(action ? { action } : {}) }].slice(-5));
      if (wantsNotification && !isFocused()) notify?.('SpecForge', text);
    },
    [isFocused, notify],
  );

  // A permission toast clears itself once its prompt has left the pending list (answered here, by a rule or by a
  // cancelled run). Only prompts seen as pending count, so a list read before the request arrived keeps the toast.
  const seenPermissions = useRef(new Set<string>());
  useEffect(() => {
    const open = new Set(pending.flatMap((g) => g.items.flatMap((item) => (item.kind === 'permission' ? [item.permission.id] : []))));
    open.forEach((id) => seenPermissions.current.add(id));
    const answered = (t: Toast) => t.permissionId !== undefined && seenPermissions.current.has(t.permissionId) && !open.has(t.permissionId);
    setToasts((ts) => (ts.some(answered) ? ts.filter((t) => !answered(t)) : ts));
  }, [pending]);

  useEffect(() => {
    const client = status === 'connected' ? session.connectedClient() : undefined;
    if (!client) return;
    const off = [
      client.subscribe('pending.changed', () => {
        void refresh().catch(() => undefined);
        void loadPending().catch(() => undefined);
      }),
      // US-060 AC-3: the shell state (incl. the next step) is re-read when the project state changes.
      client.subscribe('project.changed', () => void refresh().catch(() => undefined)),
      client.subscribe('spec.reviewReady', () => void refresh().catch(() => undefined)),
      client.subscribe('capabilities.changed', () => void refresh().catch(() => undefined)),
      client.subscribe('run.finished', (e) => {
        void refresh().catch(() => undefined);
        const text = e.outcome === 'completed' ? `${e.storyId}: run completed — ready for review` : `${e.storyId}: run ${e.outcome}`;
        alert(text, e.outcome === 'completed' ? 'success' : e.outcome === 'cancelled' ? 'info' : 'danger', e.notify);
      }),
      client.subscribe('permission.requested', (e) =>
        alert(`${e.storyId ?? 'A specification run'} asks to use ${e.toolName}`, 'warning', e.notify, e.id),
      ),
    ];
    return () => off.forEach((unsubscribe) => unsubscribe());
  }, [session, status, refresh, loadPending, alert]);

  const opened = async (open: () => Promise<OpenedProject>, area: Area): Promise<void> => {
    const project = await open();
    setWarning(project.isolationWarning);
    setError(undefined);
    setCreateFolder(null);
    setEmptyFolder(null);
    setCodeFolder(null);
    setAdoptFolder(null);
    setActive(area);
    await refresh();
  };

  const guarded = (fn: () => Promise<void>) => () => {
    void fn().catch((e: unknown) => setError(message(e)));
  };

  const inspectFolder = (path: string) => session.client().query('projects.inspectFolder', { path });
  const inspect = async (path: string) => (await inspectFolder(path)).kind;
  const asCodeFolder = (path: string, inspection: Awaited<ReturnType<typeof inspectFolder>>): AdoptFolder => ({
    path,
    git: inspection.git ?? 'none',
    suggestedSpecRoot: inspection.suggestedSpecRoot ?? 'spec',
  });

  const openExisting = guarded(async () => {
    const path = await pickFolder!('Open a SpecForge project');
    if (!path) return;
    setEmptyFolder(null);
    setCodeFolder(null);
    const inspection = await inspectFolder(path);
    // US-068 AC-4: an empty folder can become a new project right here.
    if (inspection.kind === 'empty') {
      setError(undefined);
      setEmptyFolder(path);
      return;
    }
    // US-079 AC-1: a folder with other content can be adopted.
    if (inspection.kind === 'notEmpty') {
      setError(undefined);
      setCodeFolder(asCodeFolder(path, inspection));
      return;
    }
    await opened(() => session.client().command('projects.open', { path }), 'dashboard');
  });

  const showAdoptDialog = async (folder: AdoptFolder): Promise<void> => {
    setGitAvailable((await session.client().query('projects.gitAvailable', {})).available);
    setError(undefined);
    setCodeFolder(null);
    setAdoptFolder(folder);
  };

  /** US-079: picks a folder with existing code; a SpecForge project is opened, an empty folder goes to the create dialog. */
  const pickAdoptFolder = async (): Promise<AdoptFolder | null> => {
    const path = await pickFolder!('Choose the folder with your existing code');
    if (!path) return null;
    const inspection = await inspectFolder(path);
    if (inspection.kind === 'project') {
      await opened(() => session.client().command('projects.open', { path }), 'dashboard');
      return null;
    }
    if (inspection.kind === 'empty') {
      setAdoptFolder(null);
      await showCreateDialog(path);
      return null;
    }
    return asCodeFolder(path, inspection);
  };

  const startAdopt = guarded(async () => {
    setEmptyFolder(null);
    setCodeFolder(null);
    const folder = await pickAdoptFolder();
    if (folder) await showAdoptDialog(folder);
  });

  const checkSpecRoot = useCallback(
    async (path: string, specRoot: string) => {
      const { problem, importable } = await session.client().query('projects.checkSpecRoot', { path, specRoot });
      return { problem, importable: importable ?? false };
    },
    [session],
  );

  /** US-179: preview and import of an existing specification from the adopt dialog. */
  const importer = useMemo<SpecImporter>(
    () => ({
      preview: (path, specRoot, mapping) => session.client().query('mapping.preview', { path, specRoot, ...(mapping ? { mapping } : {}) }),
      onImport: async (input, { analyze }) => {
        const { summary, ...project } = await session.client().command('projects.import', input);
        if (analyze) {
          const started = await session.client().command('specs.analyze', { projectId: project.id });
          if (!started.ok) setError(started.reason);
        }
        await opened(async () => project, 'dashboard');
        setImportSummary(summary);
      },
    }),
    // `opened` only uses state setters and `refresh`.
    [session],
  );

  /** US-115: the Projects area's list (UC-003). */
  const loadProjects = useCallback(() => session.client().query('projects.overview', {}), [session]);

  /** US-068 AC-3: picks the folder for a new project; a SpecForge project is opened instead, a non-empty folder is rejected. */
  const pickCreateFolder = async (): Promise<string | null> => {
    const path = await pickFolder!('Choose or create an empty folder for the new project');
    if (!path) return null;
    const kind = await inspect(path);
    if (kind === 'project') {
      await opened(() => session.client().command('projects.open', { path }), 'dashboard');
      return null;
    }
    if (kind === 'notEmpty') throw new Error(`${path} is not empty. ${ADOPT_HINT}`);
    return path;
  };

  const showCreateDialog = async (folder: string): Promise<void> => {
    setGitAvailable((await session.client().query('projects.gitAvailable', {})).available);
    setError(undefined);
    setEmptyFolder(null);
    setCodeFolder(null);
    setCreateFolder(folder);
  };

  const startCreate = guarded(async () => {
    setEmptyFolder(null);
    const folder = await pickCreateFolder();
    if (folder) await showCreateDialog(folder);
  });

  const openById = (projectId: string): void =>
    guarded(() => opened(() => session.client().command('projects.openById', { projectId }), 'dashboard'))();

  const locate = (projectId: string): void =>
    guarded(async () => {
      const path = await pickFolder!('Locate the project folder');
      if (!path) return;
      await session.client().command('projects.locate', { projectId, path });
      await refresh();
    })();

  const closeProject = guarded(async () => {
    await session.client().command('projects.close', {});
    setWarning(null);
    setActive('dashboard');
    await refresh();
  });

  // US-129: Resume on the dashboard opens the workshop in the intent area.
  const [resumeWorkshop, setResumeWorkshop] = useState(false);
  // US-132: setup checklist links open the settings at a section.
  const [settingsSection, setSettingsSection] = useState<string | null>(null);
  const navigate = useCallback((area: Area) => {
    setFeatureView(null);
    setActive(area);
  }, []);
  const openSetupItem = useCallback(
    (target: SetupTarget) => {
      if (target.area === 'setup') return setShowSetup(true);
      if (target.area === 'settings') setSettingsSection(target.section);
      navigate(target.area);
    },
    [navigate],
  );
  /** Opens an artifact from the dashboard or a trace (US-061, US-034). */
  const layout = useMemo(() => specLayout(state.specRoot ?? undefined), [state.specRoot]);
  const openArtifactPath = useCallback(
    (path: string) => {
      setSpecPhase(null);
      setOpenArtifact(path);
      // Feature intents (FI-xxx) open in the Specifications area; the Intent area shows the main intent.
      setActive(layout.phaseOf(path) === 'intent' && !/\/FI-\d+[^/]*\.md$/.test(path) ? 'intent' : 'specifications');
    },
    [layout],
  );
  const openGoTo = useCallback(() => setGoToOpen(true), []);
  /** US-251 AC-3: an element opens where it lives — a story in the board's drawer, the intent in its area, else Specifications. */
  const openElement = useCallback(
    (hit: ElementHit) => {
      setGoToOpen(false);
      setFeatureView(null);
      const target = { path: hit.path, id: hit.id, line: hit.line };
      if (hit.type === 'story') {
        setBoardStory(hit.id);
        setActive('kanban');
      } else if (hit.path === layout.intentPath) {
        setIntentFocus(target);
        setActive('intent');
      } else {
        setSpecPhase(null);
        setOpenArtifact(null);
        setElementRequest(target);
        setActive('specifications');
      }
    },
    [layout],
  );
  const intentApproved = phases?.phases.some((p) => p.phase === 'intent' && (p.state === 'approved' || p.state === 'impacted')) ?? false;
  const openProjectId = state.currentProjectId;
  // US-082 AC-1: Ctrl/Cmd+Shift+F opens the feature wizard from any screen of an open project.
  useEffect(() => {
    if (openProjectId === null) return;
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'f') {
        e.preventDefault();
        setWizard((w) => w ?? { resumeId: null });
      }
      // US-095 AC-1: Ctrl/Cmd+Shift+I captures an idea from any screen.
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'i') {
        e.preventDefault();
        setCapture((c) => c ?? { source: 'shortcut' });
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [openProjectId]);
  // US-143 AC-5: the splash fades into the first interactive screen — the setup wizard, the start screen or the project
  // (the dashboard marks itself once its data is shown; other areas and the gallery count at once).
  useEffect(() => {
    if (gallery) return markFirstScreen();
    // US-144 AC-3: a failed start keeps the splash, which shows the error with *Retry*.
    if (status !== 'connected' || !setupChecked) return;
    if (showSetup) return markFirstScreen();
    if (!stateLoaded) return;
    if (state.currentProjectId === null && state.reopening) return;
    if (state.currentProjectId === null || active !== 'dashboard' || featureView !== null) markFirstScreen();
  }, [gallery, status, setupChecked, showSetup, stateLoaded, state.currentProjectId, state.reopening, active, featureView]);
  const label = AREAS.find((a) => a.id === active)?.label;

  if (gallery)
    return (
      <Suspense fallback={<Skeleton label="Loading the gallery" lines={4} />}>
        <ComponentGallery />
      </Suspense>
    );

  if (showSetup && status === 'connected') {
    return (
      <LoadBoundary>
        <Suspense fallback={<Skeleton label="Loading the setup" lines={4} />}>
          <SetupWizard
            session={session}
            {...(openConsole ? { openConsole } : {})}
            startAtFirstIncomplete={setupAtFirstIncomplete}
            {...(setupFromSettings?.step ? { initialStep: setupFromSettings.step } : {})}
            {...(setupFromSettings
              ? {
                  onClose: () => {
                    setShowSetup(false);
                    setSetupFromSettings(null);
                    void session
                      .client()
                      .command('capabilities.refresh', {})
                      .then(setCapabilities, () => undefined);
                    void refresh().catch(() => undefined);
                  },
                }
              : {})}
            onDone={() => {
              setShowSetup(false);
              setSetupAtFirstIncomplete(false);
              setSetupFromSettings(null);
              void session
                .client()
                .command('capabilities.refresh', {})
                .then(setCapabilities, () => undefined);
              setActive(setupFromSettings ? 'settings' : 'dashboard');
              void refresh().catch(() => undefined);
            }}
          />
        </Suspense>
      </LoadBoundary>
    );
  }

  let content: ReactNode;
  if (!setupChecked) {
    // Neither the start wizard nor the setup wizard before the setup state is known.
    content = <Skeleton label="Loading" lines={4} />;
  } else if (active === 'settings') {
    content = (
      <SettingsArea
        session={session}
        projectId={state.currentProjectId}
        initialSection={settingsSection}
        onSectionShown={() => setSettingsSection(null)}
        onOpenStory={(storyId) => {
          setBoardEpic(null);
          setBoardView('board');
          setBoardStory(storyId);
          setActive('kanban');
        }}
        onOpenSetup={(step) => {
          setSetupFromSettings(step ? { step } : {});
          setShowSetup(true);
        }}
        {...(theme ? { theme } : {})}
      />
    );
  } else if (state.currentProjectId === null && state.reopening) {
    // US-145 AC-2: the last project is being reopened in the background (the splash stays meanwhile).
    content = <Skeleton label={`Opening ${state.reopening.name}`} lines={4} />;
  } else if (state.currentProjectId === null) {
    content = (
      <>
        {state.reopenFailed && (
          <Callout tone="warning" role="status" className="banner-callout">
            {state.reopenFailed.name} could not be opened: {state.reopenFailed.reason}
          </Callout>
        )}
        <StartWizard
          recent={recent}
          {...(pickFolder ? { onOpenExisting: openExisting, onAdoptExisting: startAdopt, onLocate: locate } : {})}
          onCreateNew={startCreate}
          onOpenRecent={openById}
          onRename={async (projectId, name) => {
            await session.client().command('projects.rename', { projectId, name });
            await refresh();
          }}
          onRemove={async (projectId) => {
            await session.client().command('projects.remove', { projectId });
            await refresh();
          }}
        />
      </>
    );
  } else if (active === 'projects') {
    content = (
      <ProjectsArea
        currentProjectId={state.currentProjectId}
        {...(state.currentProjectId
          ? {
              currentProjectChecklist: (
                <SetupChecklist
                  session={session}
                  projectId={state.currentProjectId}
                  mode="overview"
                  onNavigate={openSetupItem}
                  refreshKey={state}
                />
              ),
            }
          : {})}
        refreshKey={state}
        load={loadProjects}
        onSwitch={openById}
        onClose={closeProject}
        onRename={async (projectId, name) => {
          await session.client().command('projects.rename', { projectId, name });
          await refresh();
        }}
        onRemove={async (projectId) => {
          await session.client().command('projects.remove', { projectId });
          await refresh();
        }}
        {...(pickFolder ? { onOpenExisting: openExisting, onAdoptExisting: startAdopt, onLocate: locate } : {})}
        onCreateNew={startCreate}
      />
    );
  } else if (active === 'dashboard' && state.currentProjectId !== null) {
    content = (
      <DashboardArea
        session={session}
        projectId={state.currentProjectId}
        nextStep={state.nextStep ?? null}
        phases={phases}
        refreshKey={state}
        aiDisabledReason={aiDisabledReason}
        intentApproved={intentApproved}
        onAddFeature={(resumeId) => setWizard({ resumeId })}
        onCaptureIdea={() => setCapture({ source: 'menu' })}
        onCreateBaseline={() => setBaselineOpen(true)}
        onTurnIdeaIntoFeature={(idea) => setWizard({ resumeId: null, idea: { id: idea.id, text: idea.text, note: idea.note } })}
        onOpenFeature={setFeatureView}
        onOpenDecisions={(request) => {
          setSpecPhase(null);
          setOpenArtifact(null);
          setDecisionRequest(request);
          navigate('specifications');
        }}
        onResumeWorkshop={() => {
          setResumeWorkshop(true);
          navigate('intent');
        }}
        onSetupItem={openSetupItem}
        onOpenChat={(target) => {
          const projectId = state.currentProjectId!;
          if (target === 'new') setChatStartNew(true);
          else if (target.threadId) {
            const draft = chat?.projectId === projectId && chat.selection.threadId === target.threadId ? chat.selection.draft : '';
            setChat({ projectId, selection: { threadId: target.threadId, draft } });
          }
          navigate('chat');
        }}
        onEditSpecs={() => {
          setSpecPhase(null);
          setActive('specifications');
        }}
        onNextStep={(target) => {
          if (target.area === 'setup') setShowSetup(true);
          else if (target.area === 'decisions') setDecisionReview(true);
          else if (target.area === 'pending') {
            setPendingOpen(true);
            void loadPending().catch(() => undefined);
          } else if (target.area === 'specifications') {
            setSpecPhase((target.generate as 'requirements' | 'design' | 'stories' | undefined) ?? null);
            setActive('specifications');
          } else if (target.area === 'feature' && target.featureId) setFeatureView(target.featureId);
          else if (target.area === 'intent' || target.area === 'kanban') setActive(target.area);
        }}
        onOpenArtifact={openArtifactPath}
        onOpenEpic={(epicId) => {
          setBoardEpic(epicId);
          setActive('kanban');
        }}
        onOpenKanban={() => {
          setBoardEpic(null);
          setBoardView('board');
          setActive('kanban');
        }}
        onOpenPlan={() => {
          setBoardEpic(null);
          setBoardView('plan');
          setActive('kanban');
        }}
        onOpenPending={() => {
          setPendingOpen(true);
          void loadPending().catch(() => undefined);
        }}
        onOpenPhase={(phase) => {
          if (phase === 'intent' || phase === 'kanban') setActive(phase);
          else {
            setSpecPhase(phase);
            setActive('specifications');
          }
        }}
      />
    );
  } else if (active === 'intent' && state.currentProjectId !== null) {
    content = (
      <IntentArea
        session={session}
        projectId={state.currentProjectId}
        aiDisabledReason={aiDisabledReason}
        onAddFeature={() => setWizard({ resumeId: null })}
        onCreateFeature={(text) => setWizard({ resumeId: null, text })}
        onDashboard={() => navigate('dashboard')}
        resumeWorkshop={resumeWorkshop}
        onResumed={() => setResumeWorkshop(false)}
        focusElement={intentFocus}
        onFocusShown={() => setIntentFocus(null)}
      />
    );
  } else if (active === 'kanban' && state.currentProjectId !== null) {
    content = (
      <KanbanArea
        session={session}
        projectId={state.currentProjectId}
        aiDisabledReason={aiDisabledReason}
        initialEpicFilter={boardEpic}
        initialStory={boardStory}
        onStoryShown={boardStoryShown}
        initialView={boardView}
        initialReviewEpic={reviewEpic}
        onReviewEpicClosed={() => setReviewEpic(null)}
        refreshKey={state}
        onChanged={() => void refresh().catch(() => undefined)}
        onOpenArtifact={openArtifactPath}
        onOpenElement={(target) => openElement({ ...target, title: target.id, kind: target.type })}
        onCreateFeature={(text) => setWizard({ resumeId: null, text })}
        onAskInChat={(story) => {
          // US-211 AC-2: a new thread "US-xxx: <title>" with the story attached; nothing is sent.
          setChatStartNew({ title: `${story.storyId}: ${story.title}`, contextPaths: [story.path] });
          navigate('chat');
        }}
        onOpenPending={() => {
          setPendingOpen(true);
          void loadPending().catch(() => undefined);
        }}
      />
    );
  } else if (active === 'chat' && state.currentProjectId !== null) {
    const projectId = state.currentProjectId;
    content = (
      <ChatArea
        key={projectId}
        session={session}
        projectId={projectId}
        aiDisabledReason={aiDisabledReason}
        selection={chat?.projectId === projectId ? chat.selection : { threadId: null, draft: '' }}
        onSelectionChange={(selection) => setChat({ projectId, selection })}
        startNewThread={chatStartNew}
        onStarted={() => setChatStartNew(false)}
        {...(intentApproved
          ? {
              onCreateFeature: (text: string) => setWizard({ resumeId: null, text }),
              onSaveAsIdea: (text: string) => setCapture({ source: 'chat', text }),
            }
          : {})}
      />
    );
  } else if (active === 'executions' && state.currentProjectId !== null) {
    content = <ExecutionsArea session={session} projectId={state.currentProjectId} onOpenArtifact={openArtifactPath} />;
  } else if (active === 'specifications' && state.currentProjectId !== null) {
    content = (
      <SpecificationsArea
        session={session}
        projectId={state.currentProjectId}
        aiDisabledReason={aiDisabledReason}
        phase={specPhase}
        initialPath={openArtifact}
        decisionRequest={decisionRequest}
        onDecisionRequestDone={() => setDecisionRequest(null)}
        elementRequest={elementRequest}
        onElementRequestDone={() => setElementRequest(null)}
        onCreateFeature={(text) => setWizard({ resumeId: null, text })}
      />
    );
  } else {
    content = <PageHeader title={label} />;
  }
  if (featureView !== null && state.currentProjectId !== null) {
    content = (
      <FeaturePage
        session={session}
        projectId={state.currentProjectId}
        featureId={featureView}
        refreshKey={state}
        aiDisabledReason={aiDisabledReason}
        onBack={() => setFeatureView(null)}
        onOpenKanban={() => navigate('kanban')}
        onCreateBaseline={() => setBaselineOpen(true)}
        onOpenArtifact={(path) => {
          setFeatureView(null);
          openArtifactPath(path);
        }}
      />
    );
  }

  const banners =
    (warning && state.currentProjectId !== null) || limited ? (
      <>
        {warning && state.currentProjectId !== null && (
          <Callout tone="warning" role="status" className="banner-callout">
            {warning}
          </Callout>
        )}
        {limited && (
          <Callout
            tone="warning"
            role="region"
            label="AI functions disabled"
            className="banner-callout"
            title="AI functions disabled — complete setup"
            action={{
              label: 'Complete setup',
              onClick: () => {
                setSetupAtFirstIncomplete(true);
                setShowSetup(true);
              },
            }}
          >
            {capabilities.missing}
          </Callout>
        )}
      </>
    ) : undefined;

  return (
    <SpecLayoutContext.Provider value={layout}>
      <EditorToolsProvider session={session} projectId={status === 'connected' ? state.currentProjectId : null}>
        <QuestionsProvider
          session={session}
          projectId={status === 'connected' ? state.currentProjectId : null}
          apiRef={questionsApi}
          onOpenRule={() => {
            // US-158 AC-2: a cited rule opens the skills in the settings.
            setSettingsSection('skills');
            navigate('settings');
          }}
          onAsked={(batch, open) =>
            // US-158 AC-4: one toast and, with the window in the background, one OS notification per batch.
            alert(
              `${batch.storyId ?? 'A specification run'} has ${batch.count === 1 ? 'a question' : `${batch.count} questions`} for you`,
              'warning',
              batch.notify,
              undefined,
              { label: 'Answer', onClick: open },
            )
          }
        >
          <AppShell
            state={state}
            coreStatus={status}
            active={active}
            onNavigate={navigate}
            onSwitchProject={openById}
            onOpenPendingDecisions={() => {
              setPendingOpen(true);
              void loadPending().catch(() => undefined);
            }}
            onCloseProject={closeProject}
            specChanges={specChanges}
            onOpenSpecCommit={() => setCommitting(true)}
            onGoToElement={openGoTo}
            banners={banners}
          >
            {goToOpen && state.currentProjectId !== null && (
              <LoadBoundary onDismiss={() => setGoToOpen(false)}>
                <Suspense fallback={null}>
                  <GoToElement
                    session={session}
                    projectId={state.currentProjectId}
                    onOpen={openElement}
                    onClose={() => setGoToOpen(false)}
                  />
                </Suspense>
              </LoadBoundary>
            )}
            {error && <p role="alert">{error}</p>}
            {emptyFolder !== null && (state.currentProjectId === null || active === 'projects') && (
              <Callout
                tone="info"
                role="region"
                label="Empty folder"
                action={{ label: 'Create new project here', onClick: guarded(() => showCreateDialog(emptyFolder)) }}
              >
                {emptyFolder} is empty — it has no SpecForge project yet.
              </Callout>
            )}
            {codeFolder !== null && (state.currentProjectId === null || active === 'projects') && (
              <Callout
                tone="info"
                role="region"
                label="Folder with existing code"
                action={{ label: 'Adopt this folder', onClick: guarded(() => showAdoptDialog(codeFolder)) }}
              >
                {codeFolder.path} has no SpecForge metadata. Adopt it to bring its code under SpecForge, or choose another folder.
              </Callout>
            )}
            {phases && state.currentProjectId !== null && (active === 'intent' || active === 'specifications' || active === 'kanban') && (
              <PhaseStepper
                status={phases}
                current={active === 'intent' ? 'intent' : active === 'kanban' ? 'kanban' : specPhase}
                onOpen={(phase) => {
                  if (phase === 'intent' || phase === 'kanban') {
                    setActive(phase);
                  } else {
                    setSpecPhase(phase);
                    setActive('specifications');
                  }
                }}
              />
            )}
            {/* US-147 AC-2: an area whose chunk is still loading shows a skeleton. */}
            <LoadBoundary resetKey={active}>
              <Suspense fallback={<Skeleton label={`Loading ${label ?? 'the page'}`} lines={4} />}>{content}</Suspense>
            </LoadBoundary>
            <Suspense fallback={null}>
              {createFolder !== null && pickFolder && (
                <LoadBoundary onDismiss={() => setCreateFolder(null)}>
                  <CreateProjectDialog
                    key={createFolder}
                    folder={createFolder}
                    gitAvailable={gitAvailable}
                    onChangeFolder={pickCreateFolder}
                    onCreate={(input) => opened(() => session.client().command('projects.create', input), 'intent')}
                    onCancel={() => setCreateFolder(null)}
                  />
                </LoadBoundary>
              )}
              {adoptFolder !== null && pickFolder && (
                <LoadBoundary onDismiss={() => setAdoptFolder(null)}>
                  <AdoptProjectDialog
                    key={adoptFolder.path}
                    folder={adoptFolder}
                    gitAvailable={gitAvailable}
                    aiDisabledReason={aiDisabledReason}
                    checkSpecRoot={checkSpecRoot}
                    importer={importer}
                    onChangeFolder={pickAdoptFolder}
                    onAdopt={async (input, { analyze }) => {
                      const project = await session.client().command('projects.adopt', input);
                      // US-080: the analysis starts right away; the Intent screen shows its progress and review.
                      if (analyze) {
                        const started = await session.client().command('specs.analyze', { projectId: project.id });
                        if (!started.ok) setError(started.reason);
                      }
                      await opened(async () => project, 'intent');
                    }}
                    onCancel={() => setAdoptFolder(null)}
                  />
                </LoadBoundary>
              )}
              {importSummary && (
                <LoadBoundary onDismiss={() => setImportSummary(null)}>
                  <ImportSummaryDialog
                    summary={importSummary}
                    {...(state.currentProjectId
                      ? {
                          notice: <RunBaseNotice session={session} projectId={state.currentProjectId} onCommitted={() => void refresh()} />,
                        }
                      : {})}
                    onCreateEpics={() => {
                      setImportSummary(null);
                      setEpicNames(true);
                    }}
                    onClose={(next) => {
                      setImportSummary(null);
                      if (next === 'board') {
                        setBoardView('board');
                        setActive('kanban');
                      }
                    }}
                  />
                </LoadBoundary>
              )}
              {epicNames && state.currentProjectId !== null && (
                <LoadBoundary onDismiss={() => setEpicNames(false)}>
                  <EpicNamesDialog
                    session={session}
                    projectId={state.currentProjectId}
                    onClose={(created) => {
                      setEpicNames(false);
                      if (created) void refresh();
                    }}
                  />
                </LoadBoundary>
              )}
              {baselineOpen && state.currentProjectId !== null && (
                <LoadBoundary onDismiss={() => setBaselineOpen(false)}>
                  <BaselineDialog
                    session={session}
                    projectId={state.currentProjectId}
                    onClose={() => setBaselineOpen(false)}
                    onCreated={() => {
                      setBaselineOpen(false);
                      void refresh();
                    }}
                    onCommitSpecChanges={() => {
                      setBaselineOpen(false);
                      setCommitting(true);
                    }}
                  />
                </LoadBoundary>
              )}
              {capture && state.currentProjectId !== null && (
                <LoadBoundary onDismiss={() => setCapture(null)}>
                  <CaptureIdeaDialog
                    session={session}
                    projectId={state.currentProjectId}
                    source={capture.source}
                    {...(capture.text ? { initialText: capture.text } : {})}
                    onClose={() => {
                      setCapture(null);
                      void refresh();
                    }}
                  />
                </LoadBoundary>
              )}
              {wizard && state.currentProjectId !== null && (
                <LoadBoundary onDismiss={() => setWizard(null)}>
                  <FeatureWizard
                    key={wizard.resumeId ?? wizard.idea?.id ?? 'new'}
                    session={session}
                    projectId={state.currentProjectId}
                    resumeId={wizard.resumeId}
                    {...(wizard.idea ? { idea: wizard.idea } : {})}
                    {...(wizard.text ? { initialText: wizard.text } : {})}
                    aiDisabledReason={aiDisabledReason}
                    onView={(ref) => {
                      const projectId = state.currentProjectId!;
                      void session
                        .client()
                        .query('trace.get', { projectId, target: { kind: 'element', id: ref } })
                        .then((t) => t.node.path && openArtifactPath(t.node.path))
                        .catch(() => undefined);
                    }}
                    onMerged={(path) => {
                      setWizard(null);
                      openArtifactPath(path);
                    }}
                    onSaved={() => void refresh().catch(() => undefined)}
                    onClose={() => {
                      setWizard(null);
                      void refresh().catch(() => undefined);
                    }}
                    onContinue={(featureId) => {
                      // US-084: the feature page (its Impact tab follows with US-085).
                      setWizard(null);
                      setFeatureView(featureId);
                    }}
                  />
                </LoadBoundary>
              )}
              {committing && state.currentProjectId !== null && (
                <LoadBoundary onDismiss={() => setCommitting(false)}>
                  <CommitSpecDialog
                    session={session}
                    projectId={state.currentProjectId}
                    onDone={() => {
                      setCommitting(false);
                      void refresh().catch(() => undefined);
                    }}
                    onCancel={() => setCommitting(false)}
                  />
                </LoadBoundary>
              )}
              {pendingOpen && (
                <LoadBoundary onDismiss={() => setPendingOpen(false)}>
                  <PendingDecisionsPanel
                    groups={pending}
                    impacts={impacts}
                    onClearImpact={async (elementId) => {
                      await session.client().command('impact.clear', { projectId: state.currentProjectId!, elementId });
                      await loadPending();
                      await refresh();
                    }}
                    onDecide={async (id, decision) => {
                      const result = await session.client().command('permission.decide', { id, ...decision });
                      await loadPending();
                      await refresh();
                      return result;
                    }}
                    onOpenBoard={() => {
                      setPendingOpen(false);
                      setActive('kanban');
                    }}
                    {...(state.currentProjectId
                      ? {
                          decisions: (
                            <ReviewDecisionsButton
                              session={session}
                              projectId={state.currentProjectId}
                              onApplied={() => void refresh().catch(() => undefined)}
                            />
                          ),
                        }
                      : {})}
                    onAnswerQuestions={(batchId) => {
                      setPendingOpen(false);
                      questionsApi.current?.openBatch(batchId);
                    }}
                    onReviewEpic={(epicId) => {
                      setPendingOpen(false);
                      setReviewEpic(epicId);
                      setActive('kanban');
                    }}
                    onClose={() => setPendingOpen(false)}
                  />
                </LoadBoundary>
              )}
              {decisionReview && state.currentProjectId && (
                <LoadBoundary onDismiss={() => setDecisionReview(false)}>
                  <DecisionReview
                    session={session}
                    projectId={state.currentProjectId}
                    onClose={() => setDecisionReview(false)}
                    onApplied={() => void refresh().catch(() => undefined)}
                  />
                </LoadBoundary>
              )}
            </Suspense>
            {closeBridge && <CloseGuard session={session} bridge={closeBridge} />}
            <Toasts toasts={toasts} onDismiss={dismissToast} />
            {status === 'failed' && session.lastError && <p role="alert">{session.lastError}</p>}
            {testMode && <Diagnostics session={session} />}
          </AppShell>
        </QuestionsProvider>
      </EditorToolsProvider>
    </SpecLayoutContext.Provider>
  );
}
