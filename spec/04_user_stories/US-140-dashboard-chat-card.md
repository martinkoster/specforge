---
id: US-140
title: Chat card on the dashboard
status: done
size: S
epic: Dashboard and chat (Release 3)
---

## Business Value
The chat stays one click away from the project home, and the user sees the latest conversation at a glance.

## Description
As a **product owner**, I want to **see my latest chat thread on the dashboard and jump into the chat from there** so that **I can continue a conversation or ask a new question quickly**.

## Acceptance Criteria
- [x] AC-1: The dashboard shows a *Project chat* card with the latest thread: title, last used and the first line of the last answer. Without threads it shows *Ask the agent about this project*.
- [x] AC-2: *Open chat* opens the Chat area with the latest thread selected. *New question* opens the Chat area with a new thread and the input focused.
- [x] AC-3: In limited mode the card shows the reason the chat is unavailable; *Open chat* still opens the area, and *New question* is disabled.
- [x] AC-4: The card updates when a thread receives a new answer while the dashboard is open.

## Technical Notes
- Related design document: spec/03_design/functional_design/user_flows.md#UF-12, spec/03_design/functional_design/user_flows.md#UF-13
- Related requirements: FR-135
- Release: R3 (refinement, D34)
- Use the existing chat thread queries and events. Add a summary field (the first line of the last answer) only if the thread list does not already provide one.

## Dependencies
- US-139 Project chat as its own navigation area

## Implementation Details
- `packages/ui/src/dashboard/ChatCard.tsx` (new): the *Project chat* card.
  - It shows the most recently used thread (`chat.threads`, sorted by `updatedAt`) with its title, *Last used …* and the first non-empty line of the last answer that is not an error (`chat.messages`). Without threads it shows *Ask the agent about this project*.
  - It reloads on `chat.message` for the project (AC-4).
  - In limited mode it shows the reason and disables *New question*; *Open chat* stays enabled.
  - No new IPC was needed: the existing thread and message queries provide everything.
- `packages/ui/src/dashboard/DashboardArea.tsx`: new prop `onOpenChat(target)` renders the card in the widget grid. US-142 places it in the context column.
- `packages/ui/src/chat/ChatArea.tsx`: `startNewThread` / `onStarted` create a new thread on entering the area and focus the message input. *New thread* uses the same `createThread`.
- `packages/ui/src/App.tsx`: *Open chat* selects the latest thread, keeping its unsent message, and opens the Chat area; *New question* opens it with `startNewThread`.
- Styles `.chat-card-title` / `.chat-card-answer` (two-line clamp) in `styles/areas/dashboard.css`.

## Test Coverage
- Tests:
  - `packages/ui/test/chat-card.test.tsx` (new, 6: latest thread with first answer line, empty state, *Open chat* / *New question*, new thread with focused input in the area, limited mode, live update).
  - `packages/ui/test/dashboard.test.tsx` (+1: card on the dashboard passes the target).
  - E2E `packages/main/test/r2-journeys.e2e.test.ts` AC-3 (dashboard card → *Open chat* selects the thread → *New question* starts a second thread with the input focused).
  - 7 new tests in total.
- Coverage (lines): `ChatCard.tsx` 100 %, `ChatArea.tsx` 93.6 %.
