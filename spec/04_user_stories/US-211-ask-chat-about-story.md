---
id: US-211
title: Ask the chat about a story
status: done
size: S
epic: Story details on the board (Release 4)
---

## Business Value
Open questions about a story are discussed with the AI in context, without copying text around.

## Description
As a **developer**, I want **to open the project chat with the story attached from the drawer** so that **I can ask the AI about this story directly**.

## Acceptance Criteria
- [x] AC-1: `chat.createThread` accepts `contextPaths`; they are stored in `chat_thread.context_paths` (migration 52) and added to the agent context of every message of the thread.
- [x] AC-2: *AI ▾ → Ask in chat* opens the chat area with a new thread "US-xxx: <title>", the story shown as attached context, the cursor in the message field; nothing is sent automatically.
- [x] AC-3: Chat rules apply unchanged: a change to the story file by the chat is approved per write, revertible and makes the story Draft (FR-091/FR-092).
- [x] AC-4: Not offered in limited mode (capability explanation).

## Technical Notes
- Related design document: service_design.md#ChatService (Release 4), ADR-038 (5)
- Related requirements: FR-181, FR-089, FR-091
- Intent decision: D48 (5)
- Release: R4

## Dependencies
- US-203 Resizable story drawer with header and tabs

## Implementation Details
- `packages/application/src/specs/chat-service.ts`: `createThread(projectId, title, contextPaths)`; every message of the thread starts with *Attached context: …* (first and resumed turns).
- `chat_thread.context_paths` (migration 52) in `ExecutionStore`; IPC `chat.createThread {contextPaths}` (workspace-relative paths only), `chat.threads` returns them.
- `packages/ui/src/chat/ChatArea.tsx`: `startNewThread` also takes `{title, contextPaths}`; the thread shows *Attached context* chips; the message field gets the focus, nothing is sent.
- `packages/ui/src/board/StoryAi.tsx` *Ask in chat* (disabled with the capability explanation in limited mode) → `App` opens the chat area with the thread "US-xxx: <title>".
- AC-3: chat writes keep their rules (permission relay per write, revertible, Draft) — unchanged `ChatService` behaviour.

## Test Coverage
- Coverage (lines): `chat-service.ts` 98 %, `ChatArea.tsx` 94 %, `StoryAi.tsx` 92 %.
- Tests: `packages/application/test/chat-service.test.ts` (1), `packages/ui/test/chat-area.test.tsx` (1), `packages/ui/test/story-ai.test.tsx` (2), E2E `story-drawer.e2e.test.ts` (Ask in chat); AC-3 by the existing chat-write tests (`chat-writes-ipc.test.ts`).
