// SPDX-License-Identifier: Apache-2.0
// The built-in conventions before US-117 (spec-run-service.ts, quality-service.ts): the base skills must keep every line.
import type { SpecLayout } from '@specforge/domain';

type Target = 'requirements' | 'design' | 'epics' | 'stories' | 'test_concepts';

export const targetGuidance = (layout: SpecLayout): Record<Target, readonly string[]> => ({
  requirements: [
    'Write functional_requirements.md, non_functional_requirements.md and constraints.md (front-matter `kind: requirements`).',
    'Functional requirements: "### FR-001: Title", non-functional: "### NFR-001: Title", constraints: "### CON-001: Title" — numbered without gaps, continuing after existing IDs.',
    "Every FR/NFR has **Description**, **Source** (the intent passage), **Priority** (MoSCoW: Must/Should/Could/Won't Have), **Release** and **Acceptance**.",
  ],
  stories: [
    `Write one file per story: ${layout.folders.stories}/US-001-<slug>.md (IDs continue after existing stories); do not change existing stories.`,
    'Front-matter: kind: story, id, title, status: backlog, approval: draft, size (XS/S/M/L), epic: EP-…, requirements: [FR-…].',
    'Dependencies: depends_on: [{ id: US-…, rationale: why it must come first }] and related_to: [{ id: US-…, rationale: how they relate }]; only existing or newly written story IDs; keep them acyclic.',
    'Sections: ## Description ("As a … I want … so that …") and ## Acceptance criteria (checklist, each verifiable).',
  ],
  epics: [
    `Write one file per epic: ${layout.folders.epics}/EP-001-<slug>.md (IDs continue after existing epics).`,
    'Front-matter: kind: epic, id, title, approval: draft, requirements: [FR-001, …] (the requirements the epic covers).',
    'Sections: ## Goal, ## Value and ## Acceptance criteria (checklist). Every Must-have requirement belongs to at least one epic.',
  ],
  test_concepts: [
    `Write test concept files in ${layout.folders.test_concepts}/ (front-matter \`kind: test_concepts\`, \`approval: draft\`), grouped by epic or feature area.`,
    'One scenario per heading "### TC-001: Title" (IDs continue after existing scenarios) with **Covers** (the FR-/NFR-/US- IDs it validates — at least one), **Steps** and **Expected** outcome.',
    'Cover every Must-have requirement and every approved story with at least one scenario.',
  ],
  design: [
    'Write functional_design/ (use cases "### UC-001: …", business processes, domain model, user flows) and technical_design/ (architecture, data model, technical decisions); front-matter `kind: design`.',
    'Reference the requirement IDs (FR-/NFR-/CON-) every design element addresses.',
    'Record each architectural decision that is needed as "### ADR-001: Title" with **Context**, **Decision**, **Alternatives** and **Consequences**.',
  ],
});

export const analyzeGuidance = (layout: SpecLayout): readonly string[] => [
  'You may read any file in the workspace; for a large codebase summarise the top-level structure first.',
  `Write ${layout.intentPath} (front-matter kind: intent, approval: draft): an as-is description of what the software does today, followed by a section "## Desired change" with a placeholder for the user to complete.`,
  `Write the current-state design below ${layout.folders.design}/ (front-matter kind: design, approval: draft): the detected languages, frameworks (with versions) and the main components with their responsibilities.`,
  `Write the current-state requirements below ${layout.folders.requirements}/ (front-matter kind: requirements, approval: draft): functional requirements "### FR-001: Title" and non-functional requirements "### NFR-001: Title" describing the existing behaviour.`,
  'Every draft has approval: draft; never change source files.',
];

export function qualityCriteria(artifactPath: string): string[] {
  // The phase folder (`01_intent`, `02_requirements`, …) below the specification root, whatever the root is (US-078).
  const folder = artifactPath.split('/').find((segment) => /^\d\d_/.test(segment)) ?? '';
  const common = ['Clarity and unambiguous wording', 'Consistency with upstream artifacts and with itself', 'Completeness'];
  const specific: Record<string, string[]> = {
    '01_intent': [
      'Problem, goals and scope are stated',
      'Stakeholders and success criteria are named',
      'Open questions and assumptions are explicit',
    ],
    '02_requirements': [
      'Each requirement is testable with an acceptance criterion',
      'Priority (MoSCoW) and release are set',
      'Every requirement traces to the intent',
      'No duplicates or contradictions',
    ],
    '03_design': [
      'Every requirement is addressed by a design element',
      'Decisions are recorded as ADRs with alternatives',
      'Domain and data model are aligned',
    ],
    '05_test_concepts': [
      'Every scenario references at least one requirement or story',
      'Every scenario has a verifiable expected outcome',
      'Must-have requirements and their stories are covered by scenarios',
    ],
    '04_user_stories': [
      'Stories satisfy INVEST',
      'Acceptance criteria are verifiable',
      'Dependencies are explicit and acyclic',
      'Every story traces to requirements',
    ],
  };
  return [...(specific[folder] ?? []), ...common];
}
