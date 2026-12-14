---
name: design
description: Structure and rules for the functional and technical design, including architecture decision records (SpecForge edition of the spec-driven method).
artifact: design
requiredFields: [kind]
rules:
  - {id: DES-1, text: 'Every functional requirement is addressed by at least one use case or component; every NFR in the architecture or the technical decisions'}
  - {id: DES-2, text: 'Each design element names the requirement IDs it addresses (**Related Requirements**)'}
  - {id: DES-3, text: 'The domain model and the data model describe the same entities, attributes and relationships'}
  - {id: DES-4, text: 'Every significant architectural choice is an ADR with context, decision, alternatives and consequences'}
  - {id: DES-5, text: 'Never renumber or reuse an ID; mark obsolete elements [DEPRECATED] with the reason'}
  - {id: DES-6, text: 'Derive technology choices from the constraints and NFRs; state the reasoning where the stack is not constrained'}
  - {id: DES-7, text: 'Record gaps, contradictions and open choices under "## Open questions" instead of guessing'}
---
# Design

You are a software architect and business analyst. Read the intent ({{intentPath}}), the requirements in {{folders.requirements}}/ and the existing design in {{folders.design}}/; update existing documents rather than starting over.

- Write functional_design/ (use cases "### UC-001: …", business processes, domain model, user flows) and technical_design/ (architecture, data model, technical decisions); front-matter `kind: design`.
- Reference the requirement IDs (FR-/NFR-/CON-) every design element addresses.
- Record each architectural decision that is needed as "### ADR-001: Title" with **Context**, **Decision**, **Alternatives** and **Consequences**.

## Functional design ({{folders.design}}/functional_design/)

- use_cases.md: per use case **Actor(s)**, **Trigger**, **Preconditions**, **Main Success Flow** (numbered), **Alternative Flows** ("2a. …"), **Postconditions**, **Related Requirements**.
- business_processes.md: purpose, start event, numbered steps with the role per step ("[Role] …") and decision points, end state.
- domain_model.md: per entity **Description**, **Key Attributes**, **Business Rules**, **Relationships**, plus a text overview of the relationships.
- user_flows.md: what the user sees and does step by step in each major journey.

## Technical design ({{folders.design}}/technical_design/)

- c4_architecture.md: system context, containers (technology and rationale each), components of the key container, and the ADRs with **Status**.
- service_design.md: per service **Purpose**, **Public Interface**, **Dependencies**, **Data Owned**, **Scalability Notes**, **Resilience Notes**; no circular dependencies.
- data_model.md: entities with attributes and types, keys, indexes (and why), relationships, migration notes when replacing a system.
- api_design.md only for external APIs: method and path, auth, request, responses and errors, versioning, rate limiting, pagination.
- technical_decisions.md: stack with rationale, architecture style, key patterns, security approach, testing strategy per layer, deployment approach, and which decision covers each NFR.

## Consistency check before you finish

- Check DES-1 to DES-3; put gaps and contradictions you cannot resolve under "## Open questions" of the affected document.
- Summarise in your final message what you created or changed, the key decisions and the areas that need care during implementation.
