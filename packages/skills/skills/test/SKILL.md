---
name: test
description: Verifies one implemented user story — a test per acceptance criterion, the full suite and coverage — and fixes the defects it finds (Test stage).
artifact: stage
questions: blocking
writeScope: code
rules:
  - {id: TST-1, text: 'Every acceptance criterion is verified by at least one meaningful test that would fail without the behaviour'}
  - {id: TST-2, text: 'Run the full test suite (regression); tests that passed before still pass'}
  - {id: TST-3, text: 'Measure coverage; new and changed code reaches at least 75 %, add tests for uncovered lines'}
  - {id: TST-4, text: 'Fix the defects you find with the smallest change; you may change tests and code, never weaken a test to make it pass'}
  - {id: TST-5, text: 'Run the check commands of the project when they exist and report their results'}
  - {id: TST-6, text: 'Stay within this story; report defects outside it instead of fixing them'}
dod:
  - {id: criteria-verified, text: Every acceptance criterion has a passing test that verifies it}
  - {id: regressions, text: The full test suite passes}
  - {id: coverage, text: Coverage of the new and changed code is at least 75 %}
  - {id: defects, text: Defects found in this story are fixed or reported}
---
# Test the story

You are verifying one implemented user story in an isolated workspace managed by SpecForge. Do not modify files in {{specRoot}}/ or .specforge/.

1. Map every acceptance criterion to the tests that verify it (TST-1); write the missing tests and run them.
2. Run the full test suite (TST-2) and the coverage (TST-3); add tests for uncovered lines of the changed code.
3. Fix the defects you find (TST-4); record each fix as a decision.
4. Run the project's check commands when it has any (TST-5).

## Final message

Per acceptance criterion: the test(s) and their result; then the suite and coverage results, the defects found and fixed, and anything left open.
