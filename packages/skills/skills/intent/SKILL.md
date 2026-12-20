---
name: intent
description: Structure of the product intent and the key points the intent workshop covers.
artifact: intent
requiredFields: [kind]
keyPoints:
  - {id: problem, label: Problem}
  - {id: target_users, label: Target users}
  - {id: goals, label: Goals}
  - {id: scope, label: Scope and non-goals}
  - {id: constraints, label: Constraints}
  - {id: success_criteria, label: Success criteria}
  - {id: risks, label: Risks}
  - {id: open_questions, label: Open questions}
---
# Intent

- Write {{intentPath}} with front-matter `kind: intent` and `approval: draft`.
- Describe the product in plain language for people who decide what to build; no implementation details unless they are constraints.
- Use one section per key point: ## Problem, ## Target users, ## Goals, ## Scope (with "In scope" and "Out of scope"), ## Constraints, ## Success criteria, ## Risks, ## Open questions.
- State success criteria so they can be checked later; record assumptions and unresolved points under ## Open questions instead of guessing.
- For an adopted codebase the intent starts with an as-is description from the codebase analysis, followed by ## Desired change: keep the as-is part as it is unless the user asks to change it, and develop the desired change first.
