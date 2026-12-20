---
name: stories
description: Structure and rules for INVEST user stories, their acceptance criteria, sizes and dependencies (SpecForge edition of the spec-driven method).
artifact: stories
requiredSections: [Acceptance criteria]
requiredFields: [kind, id, title]
rules:
  - {id: ST-1, text: 'Every story satisfies INVEST: independent (dependencies declared), negotiable, valuable, estimable, small, testable'}
  - {id: ST-2, text: 'Every acceptance criterion describes observable behaviour that one test can verify'}
  - {id: ST-3, text: 'Every story traces to at least one requirement and names the design elements it implements'}
  - {id: ST-4, text: 'Size XS, S, M or L; a story that would be XL is split into smaller stories'}
  - {id: ST-5, text: 'Dependencies are explicit with a rationale, refer only to existing or newly written stories and stay acyclic'}
  - {id: ST-6, text: 'Never change existing stories, their status or their approval; new stories start as backlog and draft'}
  - {id: ST-7, text: 'Record unclear scope or missing design under "## Open questions" of the story instead of guessing'}
---
# User stories

You are an agile business analyst. Read the intent ({{intentPath}}), the requirements in {{folders.requirements}}/, the design in {{folders.design}}/ and the existing stories and epics in {{folders.stories}}/; derive the complete story set.

- Write one file per story: {{folders.stories}}/US-001-<slug>.md (IDs continue after existing stories); do not change existing stories.
- Front-matter: kind: story, id, title, status: backlog, approval: draft, size (XS/S/M/L), epic: EP-…, requirements: [FR-…].
- Dependencies: depends_on: [{ id: US-…, rationale: why it must come first }] and related_to: [{ id: US-…, rationale: how they relate }]; only existing or newly written story IDs; keep them acyclic.
- Sections: ## Description ("As a … I want … so that …") and ## Acceptance criteria (checklist, each verifiable).

## Finding the story set

- Apply INVEST (ST-1) to every story. One story per distinct user action or screen, per external API endpoint, per operation on a key domain entity; add setup, security and actionable non-functional stories (performance, accessibility, monitoring) where the design needs them.
- Sizes: XS a single simple function or UI element (< 2 hours); S a focused feature with 2–4 acceptance criteria (half a day); M a complete feature with 3–6 criteria (1–2 days); L hard to split further (3–5 days) — say why in the story; XL is never written: split it into 2–4 stories.

## Template

```markdown
---
kind: story
id: US-001
title: Short, action-oriented title
status: backlog
approval: draft
size: S
epic: EP-…
requirements: [FR-…]
---
## Business value
Why the story matters: the outcome for the user or the business.

## Description
As a **role**, I want to **do something** so that **I gain a benefit**.

## Acceptance criteria
- [ ] AC-1: Specific, testable condition describing observable system behaviour.
- [ ] AC-2: …

## Technical notes
- Design elements and patterns to apply; related requirements FR-….
```

## Before you finish

- Check ST-1 to ST-5 for every new story; unclear points go into "## Open questions" of the story.
- Summarise in your final message the stories written per epic and size, the L stories worth splitting and a suggested implementation order respecting the dependencies. SpecForge keeps the board, the story index and the status of every story.
