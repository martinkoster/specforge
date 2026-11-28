// SPDX-License-Identifier: Apache-2.0
// US-111 AC-1 (FR-083): open decision items in specification artifacts.
import { describe, expect, it } from 'vitest';
import { extractDecisionItems } from '../src/index.js';

const INTENT = `---
kind: intent
---
# Intent

## Open questions
- Should comments support mentions?
1. Which databases must be supported?

## Assumptions
- Users have a stable network connection.

## Clarified decisions
- Not an open item.
`;

const ADRS = `## ADRs

### ADR-005: Use SQLite
**Status**: Accepted

### ADR-006: Claude Code integration
**Status**: Proposed
**Context**: SpecForge must drive coding agents.
**Decision**: Use the Agent SDK.

### ADR-007: Plain CSS
Status: Proposed
Use cascade layers.
`;

describe('US-111 AC-1: decision items from artifacts', () => {
  it('extracts open questions, assumptions and proposed ADRs with source reference and context', () => {
    expect(extractDecisionItems('spec/01_intent/intent.md', INTENT)).toEqual([
      {
        type: 'question',
        sourceRef: 'spec/01_intent/intent.md#question:Should comments support mentions?',
        title: 'Should comments support mentions?',
        context: 'Open question in spec/01_intent/intent.md (Open questions)',
      },
      {
        type: 'question',
        sourceRef: 'spec/01_intent/intent.md#question:Which databases must be supported?',
        title: 'Which databases must be supported?',
        context: 'Open question in spec/01_intent/intent.md (Open questions)',
      },
      {
        type: 'assumption',
        sourceRef: 'spec/01_intent/intent.md#assumption:Users have a stable network connection.',
        title: 'Users have a stable network connection.',
        context: 'Assumption to confirm in spec/01_intent/intent.md (Assumptions)',
      },
    ]);
    const adrs = extractDecisionItems('spec/03_design/technical_design/c4_architecture.md', ADRS);
    expect(adrs.map((a) => [a.type, a.sourceRef, a.title])).toEqual([
      ['adr', 'spec/03_design/technical_design/c4_architecture.md#ADR-006', 'ADR-006: Claude Code integration'],
      ['adr', 'spec/03_design/technical_design/c4_architecture.md#ADR-007', 'ADR-007: Plain CSS'],
    ]);
    expect(adrs[0]!.context).toContain('**Decision**: Use the Agent SDK.');
    expect(extractDecisionItems('x.md', '# Nothing\nText.')).toEqual([]);
  });
});
