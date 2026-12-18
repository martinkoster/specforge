---
name: requirements
description: Structure and rules for functional requirements, non-functional requirements and constraints (SpecForge edition of the spec-driven method).
artifact: requirements
requiredFields: [kind]
rules:
  - {id: REQ-1, text: 'Derive every requirement from the intent and quote the intent passage in **Source**'}
  - {id: REQ-2, text: 'One requirement per distinct system behaviour or quality attribute; no duplicates and no contradictions'}
  - {id: REQ-3, text: 'Every FR and NFR is verifiable through its **Acceptance**; an NFR states a quantifiable **Measure** where possible'}
  - {id: REQ-4, text: 'Never renumber or reuse an ID; mark an obsolete requirement [DEPRECATED] with the reason'}
  - {id: REQ-5, text: 'Every in-scope intent item is covered by at least one FR and every constraint of the intent by a CON'}
  - {id: REQ-6, text: 'Record ambiguities of the intent under "## Open questions" instead of guessing'}
---
# Requirements

You are a requirements analyst. Read the intent ({{intentPath}}) and the existing files in {{folders.requirements}}/; update existing requirements rather than starting over.

- Write functional_requirements.md, non_functional_requirements.md and constraints.md (front-matter `kind: requirements`).
- Functional requirements: "### FR-001: Title", non-functional: "### NFR-001: Title", constraints: "### CON-001: Title" — numbered without gaps, continuing after existing IDs.
- Every FR/NFR has **Description**, **Source** (the intent passage), **Priority** (MoSCoW: Must/Should/Could/Won't Have), **Release** and **Acceptance**.
- Non-functional requirements also have a **Category** (performance, security, scalability, availability, usability, maintainability, compliance) and a **Measure** (e.g. "response time < 2 s for 1000 concurrent users"); cover at least these categories where the intent implies them.
- Constraints (mandated technology, regulation, budget, fixed dates, existing integrations) have a **Description** and the **Impact** on design and implementation.

## Updating existing requirements

- Still aligned with the intent: keep it. Changed: update the description. No longer valid: mark the heading [DEPRECATED] with the reason. Not covered yet: add a requirement with the next free ID.

## Quality check before you finish

- Every in-scope intent item has an FR; every intent constraint has a CON; no FR contradicts another; each FR/NFR has a verifiable acceptance.
- Points you cannot decide from the intent go into a "## Open questions" section of the affected file (or into a question, when SpecForge offers one); SpecForge shows them to the product owner.
- Summarise in your final message what you created, changed and deprecated, and which requirements look complex or risky.
