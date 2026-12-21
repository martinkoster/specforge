// SPDX-License-Identifier: Apache-2.0
// Specifications area: one tab per specification type (US-241, D53, FR-194) with the files of the type as chips or a
// searchable picker (US-242), the editor for the open file at full width (US-025, US-219), AI generation in the tab of
// its phase (US-027) and the decision register (US-248).
import { ReviewDecisionsButton } from '../decisions/ReviewDecisionsButton.js';
import { useBaselines } from './use-baselines.js';
import { GitBranch, ListChecks, Sparkles } from 'lucide-react';
import { Callout, Dialog, EmptyState, LoadBoundary, PageHeader } from '../components/index.js';
// Imported directly (not through the barrel): keeps them out of the start chunk (US-147).
import { AreaTabs, useRememberedTab } from '../components/AreaTabs.js';
import { AssistColumn, AssistToggle, useAssistPanel } from '../components/AssistRail.js';
import { Suspense, lazy, useCallback, useEffect, useRef, useState } from 'react';
import type { QueryOutput } from '@specforge/ipc-contract';
import type { CoreSession } from '../core/core-session.js';
import { ArtifactEditor } from './ArtifactEditor.js';
import { ArtifactAiPanel, headingLine } from './ArtifactAiPanel.js';
import { DecisionRegister, type DecisionEntry } from './DecisionRegister.js';
import { NewAdrDialog } from './NewAdrDialog.js';
import type { DecisionsRequest } from '../dashboard/DecisionsCard.js';
import { EpicsPanel } from './EpicsPanel.js';
import { FileChoice } from './FileChoice.js';
import { GeneratePanel } from './GeneratePanel.js';
import { TracePanel, elementIdsOf } from './TracePanel.js';
import { useSpecLayout } from './spec-layout-context.js';
import { specTabs, tabOfPath, type ArtifactGroups } from './spec-tabs.js';

// Opened on demand: not part of the start chunk (US-147).
const DecisionReview = lazy(() => import('../decisions/DecisionReview.js').then((m) => ({ default: m.DecisionReview })));

export type { ArtifactGroups } from './spec-tabs.js';

type Register = QueryOutput<'decisions.register'>;

export interface SpecificationsAreaProps {
  session: CoreSession;
  projectId: string;
  /** Why AI generation is disabled (US-013), or null. */
  aiDisabledReason?: string | null;
  /** Phase chosen in the stepper (US-033): opens its tab, limited to the phase folder. */
  phase?: 'requirements' | 'design' | 'stories' | null;
  /** Artifact to open (from the dashboard, US-061). */
  initialPath?: string | null;
  /** US-137: *Create feature* for a direct edit of an approved specification that adds new scope (pre-filled wizard). */
  onCreateFeature?(addedText: string): void;
  /** US-250: from the dashboard card — the register (`id: null`), an ADR at its line, or the decision review. */
  decisionRequest?: DecisionsRequest | null;
  onDecisionRequestDone?(): void;
  /** US-251: an element from *Go to element* — its tab and file, scrolled to the heading or line. */
  elementRequest?: ElementRequest | null;
  onElementRequestDone?(): void;
}

/** US-251: an element to show (`line` from the index; else its heading is looked up). */
export interface ElementRequest {
  path: string;
  id: string;
  line: number | null;
}

/** Where to scroll once a file is open: an element heading or a line. */
type Jump = { path: string; id: string } | { path: string; line: number };

const fileKey = (projectId: string) => `specforge.specs.file.${projectId}`;

function rememberedFiles(projectId: string): Record<string, string> {
  try {
    return JSON.parse(localStorage.getItem(fileKey(projectId)) ?? '{}') as Record<string, string>;
  } catch {
    return {};
  }
}

function rememberFile(projectId: string, tab: string, path: string): void {
  try {
    localStorage.setItem(fileKey(projectId), JSON.stringify({ ...rememberedFiles(projectId), [tab]: path }));
  } catch {
    // Storage unavailable: the choice lasts for this session only.
  }
}

export function SpecificationsArea({
  session,
  projectId,
  aiDisabledReason = null,
  phase = null,
  initialPath = null,
  onCreateFeature,
  decisionRequest = null,
  onDecisionRequestDone,
  elementRequest = null,
  onElementRequestDone,
}: SpecificationsAreaProps) {
  const layout = useSpecLayout();
  const [groups, setGroups] = useState<ArtifactGroups | undefined>();
  const [register, setRegister] = useState<Register | null>(null);
  const [tab, setTab] = useRememberedTab(`specforge.specs.tab.${projectId}`, phase ?? 'requirements');
  const [selected, setSelected] = useState<string | null>(null);
  const [decision, setDecision] = useState<string | null>(null);
  /** `draft`: unsaved text the editor opens with (US-249: a new ADR). */
  const [doc, setDoc] = useState<{ path: string; content: string; hash: string; draft?: string } | undefined>();
  const [error, setError] = useState<string | undefined>();
  /** Current editor content (the AI panel offers its sections), jump target and open findings (US-029/US-030). */
  const [content, setContent] = useState('');
  const [focus, setFocus] = useState<{ line: number; seq: number } | null>(null);
  const [openFindings, setOpenFindings] = useState(0);
  const baselines = useBaselines(session, projectId);
  const [pendingJump, setPendingJump] = useState<Jump | null>(null);
  const [linkIssues, setLinkIssues] = useState<{ path: string; message: string }[]>([]);
  /** US-242 AC-4: unsaved changes in the open file, and the action waiting for *Discard changes?*. */
  const dirty = useRef(false);
  const [guard, setGuard] = useState<{ then(): void } | null>(null);
  /** US-248 AC-3: the proposed ADR the decision review opens at. */
  const [review, setReview] = useState<string | null>(null);
  /** US-249: the *New ADR* dialog. */
  const [newAdr, setNewAdr] = useState(false);
  /** US-243: the assistance panel (collapsed to a rail by default, per user). */
  const assist = useAssistPanel();

  const loadList = useCallback(async () => {
    const [list, issues, decisions] = await Promise.all([
      session.client().query('artifacts.list', { projectId }),
      session
        .client()
        .query('trace.issues', { projectId })
        .catch(() => []),
      session
        .client()
        .query('decisions.register', { projectId })
        .catch(() => null),
    ]);
    setGroups(list);
    setLinkIssues(Array.isArray(issues) ? issues : []);
    setRegister(decisions);
  }, [session, projectId]);

  useEffect(() => {
    // Waits until the target artifact is loaded; resolving against the previous one would drop the jump.
    if (!pendingJump || doc?.path !== pendingJump.path) return;
    const line = 'line' in pendingJump ? pendingJump.line : headingLine(content, pendingJump.id);
    if (line !== null) setFocus((f) => ({ line, seq: (f?.seq ?? 0) + 1 }));
    setPendingJump(null);
  }, [pendingJump, doc, content]);

  useEffect(() => {
    loadList().catch((e: unknown) => setError(e instanceof Error ? e.message : String(e)));
  }, [loadList]);

  // US-248 AC-4: external edits re-index the files; the list and the register follow.
  useEffect(() => {
    const client = session.connectedClient();
    if (!client) return;
    return client.subscribe('project.changed', (e) => {
      if (e.projectId === projectId) void loadList().catch(() => undefined);
    });
  }, [session, projectId, loadList]);

  const tabs = groups
    ? specTabs(groups, {
        decisionCount: register?.entries.length ?? 0,
        ...(phase ? { folderOf: { [phase]: layout.folders[phase] } } : {}),
      })
    : [];
  const active = tabs.find((t) => t.id === tab) ?? tabs[0];

  /** Runs `then` now, or after *Discard changes?* when the open file has unsaved changes. */
  const guarded = (then: () => void) => (dirty.current ? setGuard({ then }) : then());

  const read = (path: string, keepTab = false): void => {
    setSelected(path);
    if (!keepTab) {
      setDecision(null);
      const owner = groups ? tabOfPath(groups, path) : null;
      if (owner) {
        setTab(owner);
        rememberFile(projectId, owner, path);
      }
    }
    session
      .client()
      .query('artifact.read', { projectId, path })
      .then(
        (file) => {
          setDoc({ path, ...file });
          setContent(file.content);
          setFocus(null);
          setError(undefined);
        },
        (e: unknown) => setError(e instanceof Error ? e.message : String(e)),
      );
  };
  const select = (path: string): void => guarded(() => read(path));

  /** The tab's remembered file, else its first file; nothing for an empty tab or the register. */
  const openTab = (id: string): void => {
    const target = tabs.find((t) => t.id === id);
    setTab(id);
    setDecision(null);
    if (!target || id === 'decisions' || target.files.length === 0) {
      setSelected(null);
      setDoc(undefined);
      return;
    }
    const remembered = rememberedFiles(projectId)[id];
    read(target.files.find((f) => f.path === remembered)?.path ?? target.files[0]!.path);
  };

  // A stepper phase opens its tab (US-033).
  const shownPhase = useRef(phase);
  useEffect(() => {
    if (!phase || shownPhase.current === phase || !groups) return;
    shownPhase.current = phase;
    guarded(() => openTab(phase));
  }, [phase, groups]);

  // The first list opens the remembered (or first) file of the current tab, unless a file was requested.
  const opened = useRef(false);
  useEffect(() => {
    if (!groups || opened.current) return;
    opened.current = true;
    if (!initialPath && !decisionRequest && !elementRequest && active) openTab(active.id);
  }, [groups]);

  const listed = groups !== undefined;
  useEffect(() => {
    if (initialPath && listed) guarded(() => read(initialPath));
    // Opens the artifact once per requested path (once the list is there to find its tab).
  }, [initialPath, listed]);

  const openDecision = (entry: DecisionEntry) =>
    guarded(() => {
      setDecision(entry.id);
      read(entry.path, true);
      setPendingJump(entry.line !== null ? { path: entry.path, line: entry.line } : { path: entry.path, id: entry.id });
    });

  /** US-249 AC-3: the file with the new ADR opens unsaved at its heading; the file itself is unchanged until *Save*. */
  const createAdr = async (title: string, path: string | undefined): Promise<string | null> => {
    const result = await session.client().query('decisions.newAdr', { projectId, title, ...(path ? { path } : {}) });
    if (!result.ok) return result.reason;
    const file = await session.client().query('artifact.read', { projectId, path: result.path });
    if (file.hash !== result.hash) return 'The file changed in the meantime — try again.';
    setNewAdr(false);
    setDecision(null);
    setSelected(result.path);
    setDoc({ path: result.path, ...file, draft: result.text });
    setContent(result.text);
    setFocus(null);
    setPendingJump({ path: result.path, line: result.line });
    return null;
  };

  // US-251 AC-3/AC-4: *Go to element* — asks *Discard changes?* first when the open file has unsaved changes.
  const handledElement = useRef<ElementRequest | null>(null);
  useEffect(() => {
    if (!elementRequest || !listed || handledElement.current === elementRequest) return;
    handledElement.current = elementRequest;
    const { path, id, line } = elementRequest;
    guarded(() => {
      read(path);
      setPendingJump(line !== null ? { path, line } : { path, id });
    });
    onElementRequestDone?.();
  }, [elementRequest, listed]);

  // US-250: a request from the dashboard, once the register is loaded.
  const handledRequest = useRef<DecisionsRequest | null>(null);
  useEffect(() => {
    if (!decisionRequest || !register || handledRequest.current === decisionRequest) return;
    handledRequest.current = decisionRequest;
    guarded(() => {
      openTab('decisions');
      const entry = decisionRequest.id ? register.entries.find((e) => e.id === decisionRequest.id) : undefined;
      if (entry && decisionRequest.review) setReview(entry.id);
      else if (entry) {
        setDecision(entry.id);
        read(entry.path, true);
        setPendingJump(entry.line !== null ? { path: entry.path, line: entry.line } : { path: entry.path, id: entry.id });
      }
    });
    onDecisionRequestDone?.();
  }, [decisionRequest, register]);

  const reload = () => void loadList().catch(() => undefined);
  const editor = doc && (
    <div className={assist.open ? 'specifications-layout assist-open' : 'specifications-layout'}>
      <ArtifactEditor
        headerExtra={<AssistToggle state={assist} />}
        key={`${doc.path}:${doc.hash}${doc.draft === undefined ? '' : ':draft'}`}
        path={doc.path}
        initial={doc}
        {...(doc.draft === undefined ? {} : { initialText: doc.draft })}
        baselines={baselines.tags}
        onCompare={baselines.compare(doc.path)}
        history={{
          list: () => session.client().query('artifact.history', { projectId, path: doc.path }),
          compare: (before, after) => session.client().query('artifact.compare', { projectId, path: doc.path, before, after }),
        }}
        focusLine={focus}
        onDirtyChange={(d) => {
          dirty.current = d;
        }}
        onOpenElement={(id) =>
          void session
            .client()
            .query('trace.get', { projectId, target: { kind: 'element', id } })
            .then(({ node }) => {
              if (!node.path) return;
              const path = node.path;
              if (path !== doc.path) select(path);
              setPendingJump({ path, id: node.id });
            })
            .catch((e: unknown) => setError(e instanceof Error ? e.message : String(e)))
        }
        openFindings={openFindings}
        onContentChange={setContent}
        {...(onCreateFeature ? { onCreateFeature } : {})}
        approval={groups?.flatMap((g) => g.artifacts).find((a) => a.path === doc.path)?.approval ?? 'draft'}
        onApprove={async () => {
          await session.client().command('artifact.approve', { projectId, path: doc.path });
          await loadList();
          // The front-matter changed: reload the document (the editor has no unsaved changes when approving).
          setDoc({ path: doc.path, ...(await session.client().query('artifact.read', { projectId, path: doc.path })) });
        }}
        onSave={async (text, expectedHash) => {
          const result = await session.client().command('artifact.save', { projectId, path: doc.path, content: text, expectedHash });
          if (result.ok) await loadList();
          return result;
        }}
      />
      <AssistColumn
        state={assist}
        items={[
          { id: 'quality', label: 'Quality check', icon: ListChecks, count: openFindings },
          { id: 'refine', label: 'Refine with AI', icon: Sparkles },
          { id: 'trace', label: 'Trace', icon: GitBranch, count: elementIdsOf(content).length },
        ]}
      >
        <ArtifactAiPanel
          onActivity={(section) => assist.openAt(section)}
          key={doc.path}
          session={session}
          projectId={projectId}
          path={doc.path}
          content={content}
          aiDisabledReason={aiDisabledReason}
          onOpenCount={setOpenFindings}
          onJump={(elementId) => {
            const line = headingLine(content, elementId);
            if (line !== null) setFocus((f) => ({ line, seq: (f?.seq ?? 0) + 1 }));
          }}
          onChanged={() => {
            reload();
            void session
              .client()
              .query('artifact.read', { projectId, path: doc.path })
              .then((file) => {
                setDoc({ path: doc.path, ...file });
                setContent(file.content);
              })
              .catch(() => undefined);
          }}
        />
        <TracePanel
          key={`trace:${doc.path}`}
          session={session}
          projectId={projectId}
          elements={elementIdsOf(content)}
          onNavigate={(node) => {
            if (!node.path) return;
            const path = node.path;
            if (path !== doc.path) select(path);
            setPendingJump({ path, id: node.id });
          }}
        />
      </AssistColumn>
    </div>
  );

  return (
    <div className="specifications">
      <PageHeader
        title="Specifications"
        description="Requirements, design and user stories derived from the intent."
        actions={<ReviewDecisionsButton session={session} projectId={projectId} onApplied={reload} />}
      />
      {error && <p role="alert">{error}</p>}
      {linkIssues.length > 0 && (
        <Callout tone="warning" role="region" label="Link issues" title="Link issues">
          <ul>
            {linkIssues.map((issue) => (
              <li key={`${issue.path}:${issue.message}`}>
                <code>{issue.path}</code>: {issue.message}
              </li>
            ))}
          </ul>
        </Callout>
      )}
      {active && (
        <AreaTabs
          label="Specification types"
          idPrefix="spec"
          tabs={tabs.map((t) => ({
            id: t.id,
            label: t.label,
            ...(t.count > 0 ? { count: t.count } : {}),
            draft: t.draft,
            emptyReason: t.emptyReason,
          }))}
          selected={active.id}
          onSelect={(id) => guarded(() => openTab(id))}
        >
          {active.generate.length > 0 && (
            <GeneratePanel
              key={active.id}
              session={session}
              projectId={projectId}
              aiDisabledReason={aiDisabledReason}
              targets={active.generate}
              collapsible={active.count > 0}
              onChanged={reload}
            />
          )}
          {active.id === 'stories' && (
            <EpicsPanel session={session} projectId={projectId} refreshKey={groups} onOpen={select} onChanged={reload} />
          )}
          {active.id === 'decisions' && register && (
            <DecisionRegister
              entries={register.entries}
              selectedId={decision}
              onOpen={openDecision}
              onReview={(entry) => setReview(entry.id)}
              onNewAdr={() => guarded(() => setNewAdr(true))}
            />
          )}
          {active.emptyReason && (
            <EmptyState
              compact
              title={active.emptyReason}
              {...(active.emptyAction ? { description: `${active.emptyAction} with Generate with AI above.` } : {})}
            />
          )}
          {active.id !== 'decisions' && (
            <FileChoice files={active.files} selected={selected} onSelect={select} approvals={active.id !== 'supporting'} />
          )}
          {editor}
        </AreaTabs>
      )}
      {guard && (
        <Dialog
          role="alertdialog"
          title="Discard changes?"
          description="The open file has unsaved changes."
          onClose={() => setGuard(null)}
          footer={
            <>
              <button className="btn btn-secondary" type="button" onClick={() => setGuard(null)}>
                Keep editing
              </button>
              <button
                className="btn btn-danger"
                type="button"
                onClick={() => {
                  const { then } = guard;
                  setGuard(null);
                  dirty.current = false;
                  then();
                }}
              >
                Discard
              </button>
            </>
          }
        />
      )}
      {newAdr && register && (
        <NewAdrDialog
          files={
            register.files.length > 0
              ? register.files
              : (groups ?? []).filter((g) => g.kind === 'design').flatMap((g) => g.artifacts.map((a) => ({ path: a.path, adrCount: 0 })))
          }
          nextAdrId={register.nextAdrId}
          onCreate={createAdr}
          onClose={() => setNewAdr(false)}
        />
      )}
      {review && (
        <LoadBoundary onDismiss={() => setReview(null)}>
          <Suspense fallback={null}>
            <DecisionReview session={session} projectId={projectId} startAt={review} onClose={() => setReview(null)} onApplied={reload} />
          </Suspense>
        </LoadBoundary>
      )}
    </div>
  );
}
