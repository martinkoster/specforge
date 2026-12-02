---
id: US-139
title: Project chat as its own navigation area
status: ready for development
size: M
epic: Dashboard and chat (Release 3)
---

## Business Value
The chat gets the space a conversation with diffs and permission prompts needs, and the dashboard is no longer crowded by it.

## Description
As a **product owner**, I want to **open the project chat from its own entry in the sidebar** so that **I can work with the agent at full width without losing the dashboard overview**.

## Acceptance Criteria
- [ ] AC-1: The sidebar shows *Chat* (icon `MessagesSquare`) between *Executions* and *Settings* while a project is open; one click opens the Chat area.
- [ ] AC-2: The Chat area shows the thread list on the left (title, last used, *New thread*) and the selected conversation at full width on the right. All existing chat functions work unchanged: streamed answers, collapsed tool-use lines, inline permission prompts, changed files with diff and *Revert*, feature/idea cards and recommendation cards.
- [ ] AC-3: The chat panel and its *Expand* action are removed from the dashboard.
- [ ] AC-4: The selected thread and an unsent message are kept when the user switches to another area and back (within the app session).
- [ ] AC-5: In limited mode the area can be opened, and the input is disabled with *Complete setup to chat with the agent*.
- [ ] AC-6: The chat E2E tests open the chat via the sidebar. The area is fully usable with the keyboard and passes the axe colour-contrast check in light and dark mode.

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
<!-- Filled in by /implement-userstories after implementation -->

## Test Coverage
<!-- Filled in by /implement-userstories after implementation -->
