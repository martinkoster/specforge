---
name: stories
description: Structure and rules for user stories, their acceptance criteria and dependencies.
artifact: stories
requiredSections: [Description, Acceptance criteria]
requiredFields: [kind, id, title, status, approval, size, epic, requirements]
---
# User stories

- Write one file per story: {{folders.stories}}/US-001-<slug>.md (IDs continue after existing stories); do not change existing stories.
- Front-matter: kind: story, id, title, status: backlog, approval: draft, size (XS/S/M/L), epic: EP-…, requirements: [FR-…].
- Dependencies: depends_on: [{ id: US-…, rationale: why it must come first }] and related_to: [{ id: US-…, rationale: how they relate }]; only existing or newly written story IDs; keep them acyclic.
- Sections: ## Description ("As a … I want … so that …") and ## Acceptance criteria (checklist, each verifiable).
