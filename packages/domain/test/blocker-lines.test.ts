// SPDX-License-Identifier: Apache-2.0
import { describe, expect, it } from 'vitest';
import { blockedReasonLines, blockedReasonText, blockerReason, waitsOnlyForStories } from '../src/index.js';

describe('US-186 (FR-161): blocker lines that only wait for stories', () => {
  it('AC-1: a line naming only story ids waits for stories; one with another id or plain text is a real blocker', () => {
    expect(waitsOnlyForStories('US-002 und US-003 sind noch nicht `done`.', { hasDependencies: true })).toBe(true);
    expect(waitsOnlyForStories('US-004 ist noch nicht `done`.', { hasDependencies: false })).toBe(true);
    expect(waitsOnlyForStories('ADR-001 (modularer Monolith) hat Status `vorgeschlagen`.', { hasDependencies: true })).toBe(false);
    expect(waitsOnlyForStories('Entscheidung D1 vs. D2 aus ADR-001 ist offen; US-003 fehlt.', { hasDependencies: true })).toBe(false);
    expect(waitsOnlyForStories('Teamzuordnung je Modul ist nicht entschieden (Martin).', { hasDependencies: true })).toBe(false);
  });

  it('AC-1: a line without ids that names stories waits only when the story has dependencies', () => {
    expect(waitsOnlyForStories('Abhängige Stories sind noch nicht `done`.', { hasDependencies: true })).toBe(true);
    expect(waitsOnlyForStories('The dependent story is not finished.', { hasDependencies: true })).toBe(true);
    expect(waitsOnlyForStories('Abhängige Stories sind noch nicht `done`.', { hasDependencies: false })).toBe(false);
    expect(waitsOnlyForStories('A storybook decision is open.', { hasDependencies: true })).toBe(false);
  });

  it('AC-2: the reason keeps the other lines; null when only story waits remain; empty section = blocked without reason', () => {
    const lines = ['US-002 ist noch nicht `done`.', 'ADR-001 hat Status `vorgeschlagen`.', 'Team offen.'];
    expect(blockerReason(lines, { hasDependencies: true })).toBe('ADR-001 hat Status `vorgeschlagen`.\nTeam offen.');
    expect(
      blockerReason(['US-002 ist noch nicht `done`.', 'Abhängige Stories sind noch nicht `done`.'], { hasDependencies: true }),
    ).toBeNull();
    expect(blockerReason([], { hasDependencies: true })).toBe('');
  });
});

describe('US-189 (FR-164): a reason of several blocker lines', () => {
  it('AC-1/AC-3: splits a stored reason into its lines; a single line stays one item', () => {
    expect(blockedReasonLines('ADR-001 open.\nTeam open.')).toEqual(['ADR-001 open.', 'Team open.']);
    expect(blockedReasonLines('ADR-001 open.')).toEqual(['ADR-001 open.']);
    expect(blockedReasonLines('')).toEqual([]);
    expect(blockedReasonText('ADR-001 open.\nTeam open.')).toBe('ADR-001 open; Team open');
  });
});
