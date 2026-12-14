// SPDX-License-Identifier: Apache-2.0
// US-172 AC-1 (FR-145, D40): a pipeline change may not remove or reorder stages that stories in flight hold — the
// stages pinned in their open pass; renaming, gates, skills, write scopes and new stages are allowed.
import { describe, expect, it } from 'vitest';
import { inFlightConflicts, type Pipeline, type Stage } from '../src/index.js';

const stage = (id: string, over: Partial<Stage> = {}): Stage => ({
  id,
  name: id[0]!.toUpperCase() + id.slice(1),
  skill: 'implementation',
  gate: 'auto',
  writeScope: 'code',
  ...over,
});
const pipeline = (...stages: Stage[]): Pipeline => ({ version: 1, stages });
const passes = [
  { storyId: 'US-001', stageIds: ['design', 'build', 'test'] },
  { storyId: 'US-002', stageIds: ['design', 'build'] },
];

describe('US-172 AC-1: inFlightConflicts', () => {
  it('removing a pinned stage conflicts for every story whose pass holds it', () => {
    expect(inFlightConflicts(pipeline(stage('design'), stage('build')), passes)).toEqual([
      { storyId: 'US-001', removed: ['test'], reordered: [] },
    ]);
    expect(inFlightConflicts(pipeline(stage('test')), passes)).toEqual([
      { storyId: 'US-001', removed: ['design', 'build'], reordered: [] },
      { storyId: 'US-002', removed: ['design', 'build'], reordered: [] },
    ]);
  });

  it('reordering pinned stages conflicts and names the stages whose position changed', () => {
    expect(inFlightConflicts(pipeline(stage('build'), stage('design'), stage('test')), passes)).toEqual([
      { storyId: 'US-001', removed: [], reordered: ['design', 'build'] },
      { storyId: 'US-002', removed: [], reordered: ['design', 'build'] },
    ]);
    expect(inFlightConflicts(pipeline(stage('design'), stage('test'), stage('build')), passes)).toEqual([
      { storyId: 'US-001', removed: [], reordered: ['build', 'test'] },
    ]);
  });

  it('renames, gates, skills, write scopes and added stages do not conflict', () => {
    const changed = pipeline(
      stage('design', { name: 'Plan', gate: 'human', writeScope: 'none', skill: 'design-story' }),
      stage('review-code', { name: 'Code review' }),
      stage('build', { skill: 'test', maxDurationS: 60 }),
      stage('test', { gate: 'human' }),
    );
    expect(inFlightConflicts(changed, passes)).toEqual([]);
    expect(inFlightConflicts(pipeline(stage('other')), [])).toEqual([]);
  });
});
