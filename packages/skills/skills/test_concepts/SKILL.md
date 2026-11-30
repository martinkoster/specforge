---
name: test_concepts
description: Structure and rules for test concepts with traceable test scenarios.
artifact: test_concepts
requiredFields: [kind, approval]
---
# Test concepts

- Write test concept files in {{folders.test_concepts}}/ (front-matter `kind: test_concepts`, `approval: draft`), grouped by epic or feature area.
- One scenario per heading "### TC-001: Title" (IDs continue after existing scenarios) with **Covers** (the FR-/NFR-/US- IDs it validates — at least one), **Steps** and **Expected** outcome.
- Cover every Must-have requirement and every approved story with at least one scenario.
