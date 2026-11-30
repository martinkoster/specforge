---
name: quality_check
description: Review criteria of the AI quality check per specification phase.
artifact: quality_check
---
# Quality check

Check the artifact against the criteria of its phase and against the common criteria.

## Intent
- Problem, goals and scope are stated
- Stakeholders and success criteria are named
- Open questions and assumptions are explicit

## Requirements
- Each requirement is testable with an acceptance criterion
- Priority (MoSCoW) and release are set
- Every requirement traces to the intent
- No duplicates or contradictions

## Design
- Every requirement is addressed by a design element
- Decisions are recorded as ADRs with alternatives
- Domain and data model are aligned

## User stories
- Stories satisfy INVEST
- Acceptance criteria are verifiable
- Dependencies are explicit and acyclic
- Every story traces to requirements

## Test concepts
- Every scenario references at least one requirement or story
- Every scenario has a verifiable expected outcome
- Must-have requirements and their stories are covered by scenarios

## Common
- Clarity and unambiguous wording
- Consistency with upstream artifacts and with itself
- Completeness
