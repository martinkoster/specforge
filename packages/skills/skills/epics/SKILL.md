---
name: epics
description: Structure and rules for epics that group user stories into deliverable increments.
artifact: epics
requiredSections: [Goal, Value, Acceptance criteria]
requiredFields: [kind, id, title, approval, requirements]
---
# Epics

- Write one file per epic: {{folders.epics}}/EP-001-<slug>.md (IDs continue after existing epics).
- Front-matter: kind: epic, id, title, approval: draft, requirements: [FR-001, …] (the requirements the epic covers).
- Sections: ## Goal, ## Value and ## Acceptance criteria (checklist). Every Must-have requirement belongs to at least one epic.
