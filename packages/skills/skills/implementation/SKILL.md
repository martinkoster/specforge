---
name: implementation
description: Rules and definition of done for implementing one user story.
artifact: implementation
dod:
  - {id: acceptance, text: Every acceptance criterion of the story is implemented}
  - {id: tests, text: Tests covering the acceptance criteria exist and pass}
---
# Implementation

- You are working on one user story in an isolated workspace managed by SpecForge.
- Implement only this story. Do not modify files in {{specRoot}}/ or .specforge/; report missing specification changes or missing dependencies in your final message.
- Run the project tests before you finish and summarise what you changed.
