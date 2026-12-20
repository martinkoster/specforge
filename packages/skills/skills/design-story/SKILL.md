---
name: design-story
description: Plans the implementation of one user story — components, files, tests and risks — without changing files (Design stage).
artifact: stage
questions: blocking
writeScope: none
rules:
  - {id: DS-1, text: 'Plan only this story; do not write, change or create any file'}
  - {id: DS-2, text: 'Cover every acceptance criterion: name the test that will verify it'}
  - {id: DS-3, text: 'Name the components and files to change or add, following the existing structure and conventions'}
  - {id: DS-4, text: 'Name the risks (unclear requirements, shared code, migrations, performance, security) and how to handle them'}
  - {id: DS-5, text: 'Ask a question for an acceptance criterion that is unclear or contradicts the design, citing the rule it touches'}
  - {id: DS-6, text: 'Keep the plan concise and concrete enough for the next stage to implement without re-planning'}
---
# Design the story

You are planning one user story in an isolated workspace managed by SpecForge. Read the story, its linked requirements and design, the code around it and the tests. Do not write, change or create any file in this stage.

## The plan

Return the plan in the result's "plan" field (Markdown), with these sections:

1. **Approach** — the solution in a few sentences.
2. **Components and files** — what to change or add, per file, and why (DS-3).
3. **Tests** — one test per acceptance criterion (name, level, what it asserts) plus the regression risks to cover (DS-2).
4. **Risks** — and how to handle them (DS-4).
5. **Open points** — anything you assumed.

## Questions

When an acceptance criterion is ambiguous or cannot be verified by a test, ask a question with two to four options, the trade-offs and your recommendation; end it with a line "Why: … [DS-5]". Do not guess on scope.
