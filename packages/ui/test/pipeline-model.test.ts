// SPDX-License-Identifier: Apache-2.0
// US-173 AC-2/AC-3: pure editing steps of the pipeline editor — add, rename (new stages take their id from the name),
// reorder (keyboard and drop), remove; the first stage always keeps the human gate; issues per stage and field.
import { describe, expect, it } from 'vitest';
import {
  addStage,
  moveStage,
  removeStage,
  renameStage,
  reorderOnDrop,
  stageIssues,
  type DraftStage,
} from '../src/settings/pipeline-model.js';

const stage = (id: string, over: Partial<DraftStage> = {}): DraftStage => ({
  id,
  name: id[0]!.toUpperCase() + id.slice(1),
  skill: 'implementation',
  gate: 'auto',
  writeScope: 'code',
  ...over,
});
const stages = [stage('design', { gate: 'human', writeScope: 'none', skill: 'design-story' }), stage('build'), stage('test')];

describe('US-173 AC-2: editing steps', () => {
  it('adds a stage at a position with a unique id, the human gate and the implementation skill', () => {
    const added = addStage(stages, 2);
    expect(added.map((s) => s.id)).toEqual(['design', 'build', 'new-stage', 'test']);
    expect(added[2]).toEqual({ id: 'new-stage', name: 'New stage', skill: 'implementation', gate: 'human', writeScope: 'code' });
    expect(addStage(added, 0).map((s) => s.id)).toEqual(['new-stage-2', 'design', 'build', 'new-stage', 'test']);
  });

  it('a renamed new stage takes its id from the name; saved stages keep their id', () => {
    const added = addStage(stages, 2);
    const saved = new Set(['design', 'build', 'test']);
    const renamed = renameStage(added, 2, 'Security review', saved);
    expect(renamed[2]).toMatchObject({ id: 'security-review', name: 'Security review' });
    expect(renameStage(renamed, 1, 'Construct', saved)[1]).toMatchObject({ id: 'build', name: 'Construct' });
    // A name whose id is taken (or reserved) gets a suffix; an empty name keeps the id.
    expect(renameStage(renamed, 2, 'Build', saved)[2]!.id).toBe('build-2');
    expect(renameStage(renamed, 2, 'Review', saved)[2]!.id).toBe('review-2');
    expect(renameStage(renamed, 2, '', saved)[2]).toMatchObject({ id: 'security-review', name: '' });
  });

  it('moves a stage; the stage that becomes first gets the human gate', () => {
    expect(moveStage(stages, 2, 1).map((s) => s.id)).toEqual(['design', 'test', 'build']);
    const moved = moveStage(stages, 1, 0);
    expect(moved.map((s) => [s.id, s.gate])).toEqual([
      ['build', 'human'],
      ['design', 'human'],
      ['test', 'auto'],
    ]);
    expect(moveStage(stages, 0, -1)).toBe(stages);
    expect(moveStage(stages, 2, 3)).toBe(stages);
  });

  it('reorders on a drop over another card', () => {
    expect(reorderOnDrop(stages, 'test', 'design').map((s) => s.id)).toEqual(['test', 'design', 'build']);
    expect(reorderOnDrop(stages, 'test', null)).toBe(stages);
    expect(reorderOnDrop(stages, 'test', 'test')).toBe(stages);
  });

  it('removes a stage; the new first stage gets the human gate', () => {
    expect(removeStage(stages, 1).map((s) => s.id)).toEqual(['design', 'test']);
    expect(removeStage(stages, 0).map((s) => [s.id, s.gate])).toEqual([
      ['build', 'human'],
      ['test', 'auto'],
    ]);
  });
});

describe('US-173 AC-3: issues per stage and field', () => {
  it('maps stages[i].field paths; other issues are general', () => {
    const byStage = stageIssues([
      { path: 'stages[1].skill', message: 'Unknown skill.' },
      { path: 'stages[1].name', message: 'Needs a name.' },
      { path: 'stages[1].skill', message: 'Second.' },
      { path: 'stages', message: 'At most 8 stages.' },
    ]);
    expect(byStage.stages.get(1)).toEqual({ skill: ['Unknown skill.', 'Second.'], name: ['Needs a name.'] });
    expect(byStage.stages.has(0)).toBe(false);
    expect(byStage.general).toEqual(['At most 8 stages.']);
  });
});
