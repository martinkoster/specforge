---
name: design
description: Structure and rules for the functional and technical design, including architecture decision records.
artifact: design
requiredFields: [kind]
---
# Design

- Write functional_design/ (use cases "### UC-001: …", business processes, domain model, user flows) and technical_design/ (architecture, data model, technical decisions); front-matter `kind: design`.
- Reference the requirement IDs (FR-/NFR-/CON-) every design element addresses.
- Record each architectural decision that is needed as "### ADR-001: Title" with **Context**, **Decision**, **Alternatives** and **Consequences**.
