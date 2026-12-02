---
id: US-140
title: Chat card on the dashboard
status: ready for development
size: S
epic: Dashboard and chat (Release 3)
---

## Business Value
The chat stays one click away from the project home, and the user sees the latest conversation at a glance.

## Description
As a **product owner**, I want to **see my latest chat thread on the dashboard and jump into the chat from there** so that **I can continue a conversation or ask a new question quickly**.

## Acceptance Criteria
- [ ] AC-1: The dashboard shows a *Project chat* card with the latest thread: title, last used and the first line of the last answer. Without threads it shows *Ask the agent about this project*.
- [ ] AC-2: *Open chat* opens the Chat area with the latest thread selected. *New question* opens the Chat area with a new thread and the input focused.
- [ ] AC-3: In limited mode the card shows the reason the chat is unavailable; *Open chat* still opens the area, and *New question* is disabled.
- [ ] AC-4: The card updates when a thread receives a new answer while the dashboard is open.

## Technical Notes
- Related design document: spec/03_design/functional_design/user_flows.md#UF-12, spec/03_design/functional_design/user_flows.md#UF-13
- Related requirements: FR-135
- Release: R3 (refinement, D34)
- Use the existing chat thread queries and events. Add a summary field (the first line of the last answer) only if the thread list does not already provide one.

## Dependencies
- US-139 Project chat as its own navigation area

## Implementation Details
<!-- Filled in by /implement-userstories after implementation -->

## Test Coverage
<!-- Filled in by /implement-userstories after implementation -->
