---
name: implementation
description: Strict test-driven implementation of one user story with its definition of done (SpecForge edition of the spec-driven method).
artifact: implementation
rules:
  - {id: IMP-1, text: 'Write the tests first: at least one failing test per acceptance criterion, named after it (e.g. "AC-1: …"); run them and see them fail'}
  - {id: IMP-2, text: 'Then write the minimum production code that makes the tests pass; add no behaviour the tests do not require'}
  - {id: IMP-3, text: 'Refactor with the tests green: remove duplication, follow the conventions of the project, keep the tests passing'}
  - {id: IMP-4, text: 'Run the full test suite before you finish; tests that passed before still pass (no regressions)'}
  - {id: IMP-5, text: 'Coverage of the new and changed code is at least 75 %; add tests for uncovered lines'}
  - {id: IMP-6, text: 'Use the stack, structure and test framework already in the project; never introduce a different stack'}
  - {id: IMP-7, text: 'Leave no TODO, FIXME or stub implementations in production code'}
  - {id: IMP-8, text: 'Implement only this story; report an unclear acceptance criterion or a missing dependency instead of guessing'}
dod:
  - {id: acceptance, text: Every acceptance criterion of the story is implemented}
  - {id: tests, text: Tests covering the acceptance criteria exist and pass}
  - {id: coverage, text: Coverage of the new and changed code is at least 75 %}
  - {id: regressions, text: The full test suite passes; nothing that passed before fails}
  - {id: placeholders, text: No TODO, FIXME or stub implementation is left in production code}
# The project adds its own check commands, e.g.:
# checks:
#   - {id: tests, argv: [npm, test], timeoutSec: 600}
#   - {id: coverage, argv: [npm, run, coverage], passCondition: {pattern: 'All files[^\n]*?([\d.]+)', min: 75}}
---
# Implementation

- You are working on one user story in an isolated workspace managed by SpecForge.
- Implement only this story. Do not modify files in {{specRoot}}/ or .specforge/; report missing specification changes or missing dependencies in your final message.
- Run the project tests before you finish and summarise what you changed.

## Method

1. Understand the stack: read the build and test configuration and the existing code (structure, naming, test framework, import style) before writing anything.
2. Red: write one test per acceptance criterion (IMP-1). Run them; they must fail. A test that passes before the implementation tests nothing — rewrite it.
3. Green: implement until all tests pass (IMP-2).
4. Refactor (IMP-3), then run the full suite (IMP-4) and the coverage (IMP-5); add tests for uncovered lines of the changed code.
5. If an acceptance criterion cannot be verified by a test or is ambiguous, ask a question when SpecForge offers one; otherwise make the narrowest reasonable choice and record it as a decision.

## Final message

- What you changed (files), the tests you wrote per acceptance criterion, the test and coverage results, and anything left open. SpecForge records the result; the user reviews and accepts the story.
