---
name: requirements
description: Structure and rules for functional requirements, non-functional requirements and constraints.
artifact: requirements
requiredFields: [kind]
---
# Requirements

- Write functional_requirements.md, non_functional_requirements.md and constraints.md (front-matter `kind: requirements`).
- Functional requirements: "### FR-001: Title", non-functional: "### NFR-001: Title", constraints: "### CON-001: Title" — numbered without gaps, continuing after existing IDs.
- Every FR/NFR has **Description**, **Source** (the intent passage), **Priority** (MoSCoW: Must/Should/Could/Won't Have), **Release** and **Acceptance**.
