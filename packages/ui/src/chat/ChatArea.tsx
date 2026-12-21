// SPDX-License-Identifier: Apache-2.0
// Project chat (US-062, UC-035, UF-13): threads, streamed answers, collapsed tool-use lines and recommendation cards;
// writes are approved in the permission prompts (US-097); input disabled in limited mode. Since US-139 (FR-135) it is
// its own navigation area: thread list on the left, the conversation at full width on the right.
import { useCallback, useEffect, useRef, useState } from 'react';
import type { CommandOutput, QueryOutput } from '@specforge/ipc-contract';
import { Dialog, PageHeader, Tooltip } from '../components/index.js';
import { Icon } from '../components/icons.js';
import { PanelLeftClose, PanelLeftOpen, Plus } from 'lucide-react';
import { ThreadSwitcher } from './ThreadSwitcher.js';
import type { CoreSession } from '../core/core-session.js';
import { DiffView } from '../review/DiffView.js';

type Thread = QueryOutput<'chat.threads'>[number];
type Message = QueryOutput<'chat.messages'>[number];

/** Selected thread and unsent message; held by the caller so they survive leaving the area (US-139 AC-4). */
/** A thread started from elsewhere (US-211): its title and the files attached as context. */
export interface NewThread {
  title: string;
  contextPaths: string[];
}

export interface ChatSelection {
  threadId: string | null;
  draft: string;
}

export interface ChatAreaProps {
  session: CoreSession;
  projectId: string;
  aiDisabledReason?: string | null;
  selection?: ChatSelection;
  onSelectionChange?(selection: ChatSelection): void;
  /**
   * US-140 AC-2 (*New question*): start a new thread on entering the area and focus the input. US-211: a title and
   * attached context files (*Ask in chat* from the story drawer).
   */
  startNewThread?: boolean | NewThread;
  onStarted?(): void;
  /** US-100 AC-1: opens the feature wizard pre-filled with the agent's summary. */
  onCreateFeature?(text: string): void;
  /** US-100 AC-2: opens *Capture idea* with the message text. */
  onSaveAsIdea?(text: string): void;
}

type Change = NonNullable<Message['changes']>[number];
type Conflicts = Extract<CommandOutput<'chat.revert'>, { needsConfirmation: unknown }>['needsConfirmation'];
type RevertTarget = { runId: string } | { changeId: string };

/** One changed file: label, change type, the diff on demand (US-098 AC-3) and *Revert* (US-099 AC-1). */
function ChangeRow({ session, change, onRevert }: { session: CoreSession; change: Change; onRevert(): void }) {
  const [diff, setDiff] = useState<{ before: string; after: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const toggle = () => {
    if (diff) return setDiff(null);
    void session
      .client()
      .query('chat.changeDiff', { changeId: change.id })
      .then(
        (d) => setDiff({ before: d.before ?? '', after: d.after ?? '' }),
        (e: unknown) => setError(e instanceof Error ? e.message : String(e)),
      );
  };
  return (
    <li aria-label={change.path} className="chat-change">
      <span className="mono">{change.path}</span> <span className="badge badge-neutral">{change.change}</span>{' '}
      <span className={change.isSpec ? 'badge badge-warning' : 'badge badge-info'}>
        {change.isSpec ? 'spec (now Draft)' : 'code — outside Kanban flow'}
      </span>{' '}
      <button
        className="btn btn-ghost btn-sm"
        type="button"
        aria-label={`Diff of ${change.path}`}
        aria-pressed={diff !== null}
        onClick={toggle}
      >
        Diff
      </button>{' '}
      {change.revertedAt ? (
        <span className="badge badge-neutral">Reverted</span>
      ) : (
        <button className="btn btn-ghost btn-sm" type="button" aria-label={`Revert ${change.path}`} onClick={onRevert}>
          Revert
        </button>
      )}
      {error && <p role="alert">{error}</p>}
      {diff && (
        <section aria-label={`Diff of ${change.path}`}>
          <DiffView before={diff.before} after={diff.after} mode="unified" label={change.path} />
        </section>
      )}
    </li>
  );
}

/** US-099 AC-2: files changed since the message — what the chat changed and what changed since — before reverting. */
function RevertConfirm({ conflicts, onConfirm, onCancel }: { conflicts: Conflicts; onConfirm(): void; onCancel(): void }) {
  return (
    <Dialog title="Files changed since this message" onClose={onCancel}>
      <p>
        These files were changed after the chat answered. Reverting restores the content from before the message and discards the later
        edits.
      </p>
      {conflicts.map((c) => (
        <div key={c.changeId}>
          <h4 className="mono">{c.path}</h4>
          <section aria-label={`${c.path}: chat change`}>
            <p className="hint">Changed by the chat</p>
            <DiffView before={c.baseline} after={c.chat} mode="unified" label={`${c.path} (chat)`} />
          </section>
          <section aria-label={`${c.path}: changed since`}>
            <p className="hint">Changed since</p>
            <DiffView before={c.chat} after={c.current} mode="unified" label={`${c.path} (since)`} />
          </section>
        </div>
      ))}
      <div className="dialog-footer">
        <button className="btn btn-secondary" type="button" onClick={onCancel}>
          Cancel
        </button>
        <button className="btn btn-danger" type="button" onClick={onConfirm}>
          Revert anyway
        </button>
      </div>
    </Dialog>
  );
}

/** US-098 AC-3 / US-099: "Changed n files" under an answer, untracked files, revert per message or file. */
function MessageChanges({ session, message, onChanged }: { session: CoreSession; message: Message; onChanged(): void }) {
  const [pending, setPending] = useState<{ target: RevertTarget; conflicts: Conflicts } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const changes = message.changes ?? [];
  const untracked = message.untracked ?? [];
  if (changes.length === 0 && untracked.length === 0) return null;
  const title = `Changed ${changes.length} ${changes.length === 1 ? 'file' : 'files'}`;
  const allReverted = changes.length > 0 && changes.every((c) => c.revertedAt !== null);
  const revert = (target: RevertTarget, confirm = false) => {
    setError(null);
    void session
      .client()
      .command('chat.revert', { ...target, ...(confirm ? { confirm: true } : {}) })
      .then(
        (result) => {
          if ('needsConfirmation' in result) return setPending({ target, conflicts: result.needsConfirmation });
          setPending(null);
          onChanged();
        },
        (e: unknown) => setError(e instanceof Error ? e.message : String(e)),
      );
  };
  return (
    <details className="chat-changes" role="group" aria-label={title} open>
      <summary>
        {title}
        {allReverted && ' · Reverted'}
      </summary>
      {error && <p role="alert">{error}</p>}
      <ul>
        {changes.map((c) => (
          <ChangeRow key={c.id} session={session} change={c} onRevert={() => revert({ changeId: c.id })} />
        ))}
      </ul>
      {untracked.length > 0 && <p className="hint">Not tracked (ignored): {untracked.join(', ')}</p>}
      {!allReverted && message.runId && changes.length > 0 && (
        <button className="btn btn-secondary btn-sm" type="button" onClick={() => revert({ runId: message.runId! })}>
          Revert this change
        </button>
      )}
      {pending && (
        <RevertConfirm conflicts={pending.conflicts} onCancel={() => setPending(null)} onConfirm={() => revert(pending.target, true)} />
      )}
    </details>
  );
}

interface MessageViewProps {
  message: Message;
  session: CoreSession;
  onChanged(): void;
  onCreateFeature?(text: string): void;
  onSaveAsIdea?(text: string): void;
}

function MessageView({ message, session, onChanged, onCreateFeature, onSaveAsIdea }: MessageViewProps) {
  return (
    <li className={`chat-message chat-${message.role}${message.error ? ' chat-error' : ''}`}>
      <span className="chat-author">{message.role === 'user' ? 'You' : 'Agent'}</span>
      <p>{message.content}</p>
      {message.toolUses.length > 0 && (
        <details>
          <summary>{message.toolUses.length === 1 ? '1 tool use' : `${message.toolUses.length} tool uses`}</summary>
          <ul>
            {message.toolUses.map((t, i) => (
              <li key={i}>
                <code>{t}</code>
              </li>
            ))}
          </ul>
        </details>
      )}
      <MessageChanges session={session} message={message} onChanged={onChanged} />
      {message.recommendations.map((r, i) =>
        r.type === 'feature' && onCreateFeature ? (
          <div key={i} role="note" aria-label="Create a feature intent from this conversation?" className="recommendation">
            <p>Create a feature intent from this conversation?</p>
            <p className="hint">{r.text}</p>
            <button className="btn btn-secondary btn-sm" type="button" onClick={() => onCreateFeature(r.text)}>
              Create feature intent
            </button>
          </div>
        ) : (
          <div key={i} role="note" className="recommendation">
            Recommendation: {r.text}
            <span className="hint"> (SpecForge does not do this for you; act on the board if you agree.)</span>
          </div>
        ),
      )}
      {onSaveAsIdea && !message.error && (
        <button className="btn btn-ghost btn-sm" type="button" onClick={() => onSaveAsIdea(message.content)}>
          Save as idea
        </button>
      )}
    </li>
  );
}

const lastUsed = (at: string) => {
  const date = new Date(at);
  return Number.isNaN(date.getTime()) ? null : date.toLocaleString();
};

const THREADS_KEY = 'specforge.chatThreads';

/** US-245 AC-1: the thread list is open or a rail, remembered per user. */
function useThreadList(): [boolean, () => void] {
  const [open, setOpen] = useState(() => {
    try {
      return localStorage.getItem(THREADS_KEY) !== 'collapsed';
    } catch {
      return true;
    }
  });
  const toggle = () =>
    setOpen((was) => {
      try {
        localStorage.setItem(THREADS_KEY, was ? 'collapsed' : 'open');
      } catch {
        // Storage unavailable: the state lasts for this session only.
      }
      return !was;
    });
  return [open, toggle];
}

export function ChatArea({
  session,
  projectId,
  aiDisabledReason = null,
  selection,
  onSelectionChange,
  startNewThread = false,
  onStarted,
  onCreateFeature,
  onSaveAsIdea,
}: ChatAreaProps) {
  const [own, setOwn] = useState<ChatSelection>({ threadId: null, draft: '' });
  const { threadId: current, draft: text } = selection ?? own;
  const latest = useRef(selection ?? own);
  latest.current = selection ?? own;
  const select = (patch: Partial<ChatSelection>) => {
    const next = { ...latest.current, ...patch };
    latest.current = next;
    setOwn(next);
    onSelectionChange?.(next);
  };
  const [threads, setThreads] = useState<Thread[]>([]);
  const [messages, setMessages] = useState<Message[]>([]);
  const [streaming, setStreaming] = useState<{ runId: string; text: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [focusInput, setFocusInput] = useState(false);
  const [listOpen, toggleList] = useThreadList();
  const input = useRef<HTMLTextAreaElement>(null);
  const fail = (e: unknown) => setError(e instanceof Error ? e.message : String(e));

  const loadThreads = useCallback(
    async () => setThreads(await session.client().query('chat.threads', { projectId })),
    [session, projectId],
  );
  const loadMessages = useCallback(
    async (threadId: string) => setMessages(await session.client().query('chat.messages', { threadId })),
    [session],
  );

  useEffect(() => {
    void loadThreads().catch(() => setThreads([]));
  }, [loadThreads]);

  // US-139 AC-4: a thread selected before the area was left is shown again.
  const initialThread = useRef(current);
  useEffect(() => {
    if (initialThread.current) void loadMessages(initialThread.current).catch(() => undefined);
  }, [loadMessages]);

  useEffect(() => {
    const client = session.client();
    const offs = [
      client.subscribe('chat.message', (e) => {
        if (e.projectId !== projectId) return;
        void loadThreads().catch(() => undefined);
        if (e.threadId === current) {
          void loadMessages(e.threadId).catch(() => undefined);
          setStreaming(null);
        }
      }),
      client.subscribe('run.output', (e) => {
        setStreaming((s) => (s && s.runId === e.runId ? { ...s, text: s.text + e.text } : s));
      }),
    ];
    return () => offs.forEach((off) => off());
  }, [session, projectId, current, loadThreads, loadMessages]);

  const open = (threadId: string) => {
    select({ threadId });
    setStreaming(null);
    void loadMessages(threadId).catch(fail);
  };

  const createThread = (thread: NewThread | null = null) =>
    session
      .client()
      .command(
        'chat.createThread',
        thread ? { projectId, title: thread.title, contextPaths: thread.contextPaths } : { projectId, title: 'New thread' },
      )
      .then(async (t) => {
        await loadThreads();
        open(t.id);
        return t;
      });

  // US-140 AC-2: *New question* from the dashboard.
  const started = useRef(false);
  useEffect(() => {
    if (!startNewThread || started.current) return;
    started.current = true;
    void createThread(typeof startNewThread === 'object' ? startNewThread : null)
      .then(() => {
        setFocusInput(true);
        onStarted?.();
      })
      .catch(fail);
    // Runs once when the area is entered with *New question* (guarded by `started`).
  }, [startNewThread]);
  useEffect(() => {
    if (focusInput && input.current) {
      input.current.focus();
      setFocusInput(false);
    }
  });

  const send = async () => {
    if (!current) return;
    setError(null);
    const result = await session.client().command('chat.send', { threadId: current, text });
    if (!result.ok) return setError(result.reason);
    select({ draft: '' });
    setStreaming({ runId: result.runId, text: '' });
    await loadMessages(current);
  };

  const disabled = aiDisabledReason !== null;
  return (
    <div className="chat-area">
      <PageHeader title="Chat" description="Ask the agent about this project, or let it change specifications and code." />
      {disabled && <p className="field-hint chat-disabled">Complete setup to chat with the agent</p>}
      {error && <p role="alert">{error}</p>}
      <div className={listOpen ? 'chat-layout' : 'chat-layout threads-collapsed'}>
        {!listOpen ? (
          <nav aria-label="Chat threads" className="chat-threads chat-threads-rail">
            <Tooltip content="Show threads">
              <button className="btn btn-ghost btn-icon" type="button" aria-label="Show threads" aria-expanded={false} onClick={toggleList}>
                <Icon icon={PanelLeftOpen} />
              </button>
            </Tooltip>
            <Tooltip content="New thread">
              <button
                className="btn btn-ghost btn-icon"
                type="button"
                aria-label="New thread"
                onClick={() => void createThread().catch(fail)}
              >
                <Icon icon={Plus} />
              </button>
            </Tooltip>
          </nav>
        ) : (
          <nav aria-label="Chat threads" className="chat-threads">
            <div className="chat-threads-head">
              <button className="btn btn-secondary" type="button" onClick={() => void createThread().catch(fail)}>
                New thread
              </button>
              <Tooltip content="Hide threads">
                <button
                  className="btn btn-ghost btn-icon"
                  type="button"
                  aria-label="Hide threads"
                  aria-expanded={true}
                  onClick={toggleList}
                >
                  <Icon icon={PanelLeftClose} />
                </button>
              </Tooltip>
            </div>
            <ul>
              {threads.map((t) => {
                const used = lastUsed(t.updatedAt);
                return (
                  <li key={t.id}>
                    <button
                      className="btn btn-ghost chat-thread"
                      type="button"
                      aria-current={t.id === current ? 'true' : undefined}
                      onClick={() => open(t.id)}
                    >
                      {t.title}
                    </button>
                    {used && <span className="field-hint">Last used {used}</span>}
                  </li>
                );
              })}
            </ul>
          </nav>
        )}
        {current ? (
          <section aria-label="Thread" className="chat-thread-view">
            <header className="chat-thread-header">
              <ThreadSwitcher threads={threads} currentId={current} onOpen={open} onNewThread={() => void createThread().catch(fail)} />
            </header>
            {(threads.find((t) => t.id === current)?.contextPaths?.length ?? 0) > 0 && (
              <ul aria-label="Attached context" className="chat-context">
                {threads
                  .find((t) => t.id === current)!
                  .contextPaths!.map((path) => (
                    <li key={path} className="chat-context-chip">
                      <code>{path}</code>
                    </li>
                  ))}
              </ul>
            )}
            <ul role="log" aria-label="Messages">
              {messages.map((m) => (
                <MessageView
                  key={m.id}
                  message={m}
                  session={session}
                  onChanged={() => void loadMessages(current).catch(fail)}
                  {...(onCreateFeature ? { onCreateFeature } : {})}
                  {...(onSaveAsIdea ? { onSaveAsIdea } : {})}
                />
              ))}
              {streaming && streaming.text && (
                <li className="chat-message chat-assistant chat-streaming">
                  <strong>Agent</strong>
                  <p>{streaming.text}</p>
                </li>
              )}
            </ul>
            <form
              className="chat-input"
              onSubmit={(e) => {
                e.preventDefault();
                void send().catch(fail);
              }}
            >
              <textarea
                ref={input}
                className="textarea"
                aria-label="Message"
                rows={3}
                value={text}
                disabled={disabled}
                title={aiDisabledReason ?? undefined}
                onChange={(e) => select({ draft: e.target.value })}
              />
              <button className="btn btn-primary" type="submit" disabled={disabled || text.trim() === '' || streaming !== null}>
                Send
              </button>
            </form>
          </section>
        ) : (
          <p className="chat-empty field-hint">Select a thread or start a new one.</p>
        )}
      </div>
    </div>
  );
}
