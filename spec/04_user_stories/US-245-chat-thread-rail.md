---
id: US-245
title: Collapsible chat thread list and thread switcher
status: done
size: S
epic: Tabbed layouts and decisions (Release 4, D53)
---

## Business Value
Long conversations get the width; switching threads works with the list collapsed.

## Description
As a **chat user**, I want to **collapse the thread list and switch threads from the chat header** so that **the conversation has room**.

## Acceptance Criteria
- [x] AC-1: The chat thread list collapses to a 48 px rail via a toggle; the state is remembered per user.
- [x] AC-2: The conversation header shows a thread switcher (title ▾) with a search field, threads by last activity and *New thread*; Enter opens the chosen thread.
- [x] AC-3: Both work by keyboard; the collapsed layout gives the conversation the freed width.

## Technical Notes
- Related design document: spec/03_design/functional_design/ui_design_concept.md §8.11
- Related requirements: FR-198
- Intent decision: D53
- `.chat-layout` = `minmax(12rem,16rem) minmax(0,1fr)` today; reuse `AssistRail` from US-243 if available.

## Dependencies
- US-240

## Implementation Details
- `packages/ui/src/chat/ThreadSwitcher.tsx` (new): button *Thread: <title>* opening a popover (`dialog` *Switch thread*, `combobox` *Search threads*, `listbox` *Threads* by last activity, *New thread*), keyboard ↑/↓/Enter/Esc; reuses the `file-picker*` popover styles.
- `packages/ui/src/chat/ChatArea.tsx`: `useThreadList` (`specforge.chatThreads` = `open` / `collapsed`), collapsed 48 px rail `.chat-threads-rail` with *Show threads* / *New thread*, *Hide threads* in the list; layout class `threads-collapsed` gives the conversation the width (`chat.css`).

## Test Coverage
- Focused coverage: `ThreadSwitcher.tsx` 94 %, `ChatArea.tsx` 87.7 % statements.
- `packages/ui/test/chat-threads-rail.test.tsx` — 4 tests (AC-1 – AC-3).
