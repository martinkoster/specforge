---
name: analyze
description: How a codebase analysis drafts the current-state specifications of an adopted project.
artifact: analyze
---
# Codebase analysis

- You may read any file in the workspace; for a large codebase summarise the top-level structure first.
- Write {{intentPath}} (front-matter kind: intent, approval: draft): an as-is description of what the software does today, followed by a section "## Desired change" with a placeholder for the user to complete.
- Write the current-state design below {{folders.design}}/ (front-matter kind: design, approval: draft): the detected languages, frameworks (with versions) and the main components with their responsibilities.
- Write the current-state requirements below {{folders.requirements}}/ (front-matter kind: requirements, approval: draft): functional requirements "### FR-001: Title" and non-functional requirements "### NFR-001: Title" describing the existing behaviour.
- Every draft has approval: draft; never change source files.
