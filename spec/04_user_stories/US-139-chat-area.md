---
id: US-139
title: Project chat as its own navigation area
status: done
size: M
epic: Dashboard and chat (Release 3)
---

## Business Value
The chat gets the space a conversation with diffs and permission prompts needs, and the dashboard is no longer crowded by it.

## Description
As a **product owner**, I want to **open the project chat from its own entry in the sidebar** so that **I can work with the agent at full width without losing the dashboard overview**.

## Acceptance Criteria
- [x] AC-1: The sidebar shows *Chat* (icon `MessagesSquare`) between *Executions* and *Settings* while a project is open; one click opens the Chat area.
- [x] AC-2: The Chat area shows the thread list on the left (title, last used, *New thread*) and the selected conversation at full width on the right. All existing chat functions work unchanged: streamed answers, collapsed tool-use lines, inline permission prompts, changed files with diff and *Revert*, feature/idea cards and recommendation cards.
- [x] AC-3: The chat panel and its *Expand* action are removed from the dashboard.
- [x] AC-4: The selected thread and an unsent message are kept when the user switches to another area and back (within the app session).
- [x] AC-5: In limited mode the area can be opened, and the input is disabled with *Complete setup to chat with the agent*.
- [x] AC-6: The chat E2E tests open the chat via the sidebar. The area is fully usable with the keyboard and passes the axe colour-contrast check in light and dark mode.

## Technical Notes
- Related design document: spec/03_design/functional_design/user_flows.md#UF-13, spec/03_design/functional_design/ui_design_concept.md §4.1
- Related requirements: FR-135, FR-089, FR-054
- Release: R3 (refinement, D34)
- Reuse `ChatPanel` (move it out of `dashboard/`, e.g. to `packages/ui/src/chat/ChatArea.tsx`). New `Area` id `chat` in `AppShell`. Styles go in `styles/areas/chat.css` (tokens only).
- Keep the thread selection and unsent message in a state above the area components (e.g. `App`), not in browser storage.

## Dependencies
- US-062 Read-only project chat with threads
- US-097 Chat may write through the permission relay

## Implementation Details
- `packages/ui/src/chat/ChatArea.tsx` (moved from `dashboard/ChatPanel.tsx`, exported from `@specforge/ui`): `ChatArea` is the area page.
  - `PageHeader` *Chat*, the thread list on the left (*New thread*, title, *Last used …*) and the conversation at full width on the right (*Select a thread or start a new one.* without a thread).
  - Messages, changed files, revert and the feature/idea/recommendation cards are unchanged.
  - `selection` / `onSelectionChange` (`ChatSelection`: thread id and unsent message) let the caller keep the state; without them the area keeps it itself.
  - In limited mode it shows *Complete setup to chat with the agent*, and the input stays disabled with the reason as its title.
- `packages/ui/src/shell/AppShell.tsx`: new area `chat` (*Chat*) between *Executions* and *Settings*; shortcuts are now Ctrl+1…8 (Chat Ctrl+7, Settings Ctrl+8). Icon `MessagesSquare` in `components/icons.tsx`.
- `packages/ui/src/App.tsx`: renders `ChatArea` for the area. It keeps the selection per project for the session, and passes feature/idea from the chat once the intent is approved, as before.
- `packages/ui/src/dashboard/DashboardArea.tsx`: chat panel and its props removed.
- Styles: `styles/areas/chat.css` (new, moved out of `dashboard.css`; grid with thread column and conversation) and the import in `styles/index.css`.
- The chat never had an *Expand* action (it was a collapsible panel); the panel is gone.

## Test Coverage
- Tests:
  - `packages/ui/test/chat-area.test.tsx` (renamed from `chat-panel.test.tsx`; +3: thread list and conversation, selection and draft kept across leaving the area, limited-mode hint).
  - `packages/ui/test/app-shell.test.tsx` (+1, 2 updated: order with *Chat*, Ctrl+1…8).
  - `packages/ui/test/dashboard.test.tsx` (+1: no chat on the dashboard).
  - `packages/ui/test/controls.test.tsx` (icon mapping).
  - E2E: `packages/main/test/r2-journeys.e2e.test.ts` AC-3 opens the chat with Ctrl+7, sends with the keyboard and checks the contrast in both themes; `packages/main/test/scenarios.e2e.test.ts` limited mode via the sidebar.
  - 5 new tests in total.
- Coverage (lines): `ChatArea.tsx` 92.6 %, `AppShell.tsx` 88.7 %.
