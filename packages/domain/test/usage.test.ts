// SPDX-License-Identifier: Apache-2.0
// US-109 (FR-090): runs mapped to phases and usage totals.
import { describe, expect, it } from 'vitest';
import { runPhase, usageTotals, type UsageRun } from '../src/index.js';

describe('US-109 AC-2: runs map to phases', () => {
  it('implementation, chat and specification runs by their target folder (any specification root)', () => {
    expect(runPhase({ kind: 'implement', storyId: 'US-001', trigger: 'StoryMoved' })).toBe('implementation');
    expect(runPhase({ kind: 'correct', storyId: 'US-001', trigger: null })).toBe('implementation');
    expect(runPhase({ kind: 'chat', storyId: null, trigger: 'Chat t1' })).toBe('chat');
    expect(runPhase({ kind: 'clarify', storyId: null, trigger: 'Clarify spec/01_intent/intent.md' })).toBe('intent');
    expect(runPhase({ kind: 'generate', storyId: null, trigger: 'SpecGeneration docs/spec/02_requirements' })).toBe('requirements');
    expect(runPhase({ kind: 'quality_check', storyId: null, trigger: 'QualityCheck spec/03_design/technical_design/adr.md' })).toBe(
      'design',
    );
    expect(runPhase({ kind: 'refine', storyId: null, trigger: 'SpecRefinement spec/04_user_stories/US-001.md' })).toBe('stories');
    expect(runPhase({ kind: 'quality_check', storyId: null, trigger: 'EpicCheck EP-001' })).toBe('stories');
    expect(runPhase({ kind: 'generate', storyId: null, trigger: 'FeatureDelta FI-001 design' })).toBe('design');
    expect(runPhase({ kind: 'feature_review', storyId: null, trigger: 'FeatureReview w1' })).toBe('intent');
    expect(runPhase({ kind: 'impact', storyId: null, trigger: 'ImpactAnalysis FI-001' })).toBe('intent');
    expect(runPhase({ kind: 'analyze', storyId: null, trigger: 'CodebaseAnalysis spec' })).toBe('intent');
    expect(runPhase({ kind: 'connection_test', storyId: null, trigger: null })).toBe('other');
  });
});

describe('US-109 AC-2/AC-4: usage totals', () => {
  const run = (patch: Partial<UsageRun>): UsageRun => ({
    kind: 'implement',
    storyId: 'US-001',
    trigger: null,
    createdAt: '2026-11-20T10:00:00Z',
    usage: { costUsd: 0.42, inputTokens: 1000, outputTokens: 200 },
    ...patch,
  });

  it('FR-090: $0.42 + $0.31 → Implementation $0.73; runs without usage count as not reported', () => {
    const totals = usageTotals(
      [
        run({}),
        run({ storyId: 'US-002', usage: { costUsd: 0.31, inputTokens: 500 } }),
        run({ kind: 'chat', storyId: null, usage: { costUsd: 0.05 } }),
        run({ kind: 'chat', storyId: null, usage: null }),
      ],
      null,
    );
    expect(totals.total).toEqual({ costUsd: 0.78, inputTokens: 1500, outputTokens: 200, runs: 4, unreported: 1 });
    expect(totals.phases).toEqual([
      { phase: 'implementation', costUsd: 0.73, inputTokens: 1500, outputTokens: 200, runs: 2, unreported: 0 },
      { phase: 'chat', costUsd: 0.05, inputTokens: 0, outputTokens: 0, runs: 2, unreported: 1 },
    ]);
  });

  it('the time filter keeps runs created at or after the given instant', () => {
    const totals = usageTotals(
      [run({ createdAt: '2026-11-01T00:00:00Z' }), run({ createdAt: '2026-11-21T00:00:00Z', usage: { costUsd: 0.1 } })],
      '2026-11-15T00:00:00Z',
    );
    expect(totals.total).toMatchObject({ costUsd: 0.1, runs: 1 });
    expect(usageTotals([], null)).toEqual({ total: { costUsd: 0, inputTokens: 0, outputTokens: 0, runs: 0, unreported: 0 }, phases: [] });
  });
});
