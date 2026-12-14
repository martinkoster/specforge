// SPDX-License-Identifier: Apache-2.0
// US-170 AC-1 (FR-144, UC-059): the stage a correction returns to by default — the last stage of the pass that changed
// code.
import { describe, expect, it } from 'vitest';
import { correctionStage, type Stage } from '../src/index.js';

const stage = (id: string, writeScope: Stage['writeScope'] = 'code'): Stage => ({
  id,
  name: id[0]!.toUpperCase() + id.slice(1),
  skill: id,
  gate: 'auto',
  writeScope,
});
const stages = [stage('design', 'none'), stage('build'), stage('test')];

describe('US-170 AC-1: default stage of a correction', () => {
  it('is the last stage whose latest run changed files', () => {
    expect(
      correctionStage(stages, [
        { stageId: 'design', changedFiles: 0 },
        { stageId: 'build', changedFiles: 3 },
        { stageId: 'test', changedFiles: 0 },
      ]),
    ).toBe('build');
    expect(
      correctionStage(stages, [
        { stageId: 'build', changedFiles: 2 },
        { stageId: 'test', changedFiles: 1 },
      ]),
    ).toBe('test');
  });

  it('counts only the latest run of a stage (a later correction that changed nothing does not count)', () => {
    expect(
      correctionStage(stages, [
        { stageId: 'build', changedFiles: 2 },
        { stageId: 'test', changedFiles: 1 },
        { stageId: 'test', changedFiles: 0 },
      ]),
    ).toBe('build');
  });

  it('without code changes it is the last stage that ran, and without runs the last stage', () => {
    expect(correctionStage(stages, [{ stageId: 'design', changedFiles: 0 }])).toBe('design');
    expect(correctionStage(stages, [])).toBe('test');
    // Runs of stages that are not pinned (a renamed pipeline) are ignored.
    expect(correctionStage(stages, [{ stageId: 'gone', changedFiles: 4 }])).toBe('test');
  });
});
