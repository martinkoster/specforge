// SPDX-License-Identifier: Apache-2.0
// US-247 AC-5: indexing SpecForge's own specification yields every ADR and every intent decision with a status.
import { readFileSync, readdirSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';
import { decisionRegister } from '@specforge/domain';
import { parseArtifact } from '../src/index.js';

const REPO = join(__dirname, '..', '..', '..');

function markdown(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? markdown(join(dir, e.name)) : e.name.endsWith('.md') ? [join(dir, e.name)] : [],
  );
}

describe("US-247 AC-5: SpecForge's own decisions", () => {
  it('lists ADR-001 – ADR-041 and D1 – D53 with their status', () => {
    const rows = [join(REPO, 'spec', '01_intent'), join(REPO, 'spec', '03_design')].flatMap(markdown).flatMap((file) => {
      const path = relative(REPO, file).replace(/\\/g, '/');
      return parseArtifact(path, readFileSync(file, 'utf8'), { specRoot: 'spec', mapping: null }).elements.map((e) => ({
        id: e.id,
        type: e.type,
        title: e.title,
        path,
        line: e.line ?? null,
        status: e.decisionStatus ?? null,
        date: e.decisionDate ?? null,
      }));
    });
    const entries = decisionRegister(rows);
    const adrs = entries.filter((e) => e.kind === 'adr');
    const intent = entries.filter((e) => e.kind === 'intent');
    expect(adrs.map((e) => e.id)).toEqual(Array.from({ length: 41 }, (_, i) => `ADR-${String(i + 1).padStart(3, '0')}`));
    expect(intent.map((e) => e.id)).toEqual(Array.from({ length: 53 }, (_, i) => `D${i + 1}`));
    expect(adrs.find((e) => e.id === 'ADR-041')).toMatchObject({ status: 'accepted', date: '2026-12-21' });
    expect(adrs.filter((e) => e.status === 'unknown')).toEqual([]);
    expect(intent.find((e) => e.id === 'D52')).toMatchObject({ title: 'Square corners', date: '2026-12-20', status: 'accepted' });
  });
});
