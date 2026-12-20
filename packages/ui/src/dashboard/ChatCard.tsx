// SPDX-License-Identifier: Apache-2.0
// Chat card on the dashboard (US-140, FR-135, UF-12): the latest thread with the first line of its last answer;
// *Open chat* selects it in the Chat area, *New question* starts a new thread there.
import { useCallback, useEffect, useState } from 'react';
import type { QueryOutput } from '@specforge/ipc-contract';
import type { CoreSession } from '../core/core-session.js';

type Thread = QueryOutput<'chat.threads'>[number];

export type ChatTarget = { threadId: string | null } | 'new';

export interface ChatCardProps {
  session: CoreSession;
  projectId: string;
  aiDisabledReason?: string | null;
  onOpenChat(target: ChatTarget): void;
}

interface Latest {
  thread: Thread;
  answer: string | null;
}

export function ChatCard({ session, projectId, aiDisabledReason = null, onOpenChat }: ChatCardProps) {
  const [latest, setLatest] = useState<Latest | null | undefined>(undefined);

  const load = useCallback(async () => {
    const threads = await session.client().query('chat.threads', { projectId });
    const thread = [...threads].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))[0];
    if (!thread) return setLatest(null);
    const messages = await session.client().query('chat.messages', { threadId: thread.id });
    const last = [...messages].reverse().find((m) => m.role === 'assistant' && !m.error);
    setLatest({ thread, answer: last ? (last.content.split('\n').find((l) => l.trim() !== '') ?? null) : null });
  }, [session, projectId]);

  useEffect(() => {
    void load().catch(() => setLatest(null));
    // AC-4: answers arriving while the dashboard is open.
    return session.client().subscribe('chat.message', (e) => {
      if (e.projectId === projectId) void load().catch(() => undefined);
    });
  }, [session, projectId, load]);

  const used = latest ? new Date(latest.thread.updatedAt) : null;
  return (
    <section aria-label="Project chat" className="dashboard-widget chat-card">
      <header className="widget-header">
        <h2>Project chat</h2>
      </header>
      {latest === undefined ? null : latest === null ? (
        <p className="hint">Ask the agent about this project</p>
      ) : (
        <>
          <p className="chat-card-title">{latest.thread.title}</p>
          {used && !Number.isNaN(used.getTime()) && <p className="hint">Last used {used.toLocaleString()}</p>}
          {latest.answer && <p className="chat-card-answer">{latest.answer}</p>}
        </>
      )}
      {aiDisabledReason && <p className="hint">{aiDisabledReason}</p>}
      <footer className="widget-footer">
        <button className="btn btn-secondary" type="button" onClick={() => onOpenChat({ threadId: latest?.thread.id ?? null })}>
          Open chat
        </button>
        <button className="btn btn-ghost" type="button" disabled={aiDisabledReason !== null} onClick={() => onOpenChat('new')}>
          New question
        </button>
      </footer>
    </section>
  );
}
