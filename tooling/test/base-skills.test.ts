// SPDX-License-Identifier: Apache-2.0
// US-116 AC-1: the base skills are authored as SKILL.md files; the generated module the packages import must match them.
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { GENERATED_MODULE, SKILLS_DIR, renderBaseSkillsModule } from '../src/base-skills.js';

describe('US-116: generated base-skills module', () => {
  it('is in sync with packages/skills/skills/*/SKILL.md (run `pnpm gen:skills` after editing a skill)', () => {
    expect(readFileSync(GENERATED_MODULE, 'utf8')).toBe(renderBaseSkillsModule(SKILLS_DIR));
  });

  it('US-153 AC-2: no base skill names a literal spec/ path (use {{specRoot}} / {{folders.*}})', () => {
    const literal = /(?<![\w.{}-])spec\//;
    for (const name of readdirSync(SKILLS_DIR)) {
      const text = readFileSync(join(SKILLS_DIR, name, 'SKILL.md'), 'utf8');
      expect(literal.test(text), `${name}/SKILL.md`).toBe(false);
    }
  });

  it('embeds each skill by folder name and derives the version from the content', () => {
    const dir = mkdtempSync(join(tmpdir(), 'sf-skills-'));
    for (const [name, text] of [
      ['stories', '---\nname: stories\n---\nA `quoted` ${x} line\n'],
      ['epics', '---\nname: epics\n---\nB\r\n'],
    ]) {
      mkdirSync(join(dir, name));
      writeFileSync(join(dir, name, 'SKILL.md'), text);
    }
    const first = renderBaseSkillsModule(dir);
    expect(first).toContain('"epics": "---\\nname: epics\\n---\\nB\\n"');
    expect(first).toContain('A `quoted` ${x} line');
    const version = /BASE_SKILLS_VERSION = "([0-9a-f]{12})"/.exec(first)?.[1];
    expect(version).toBeDefined();
    writeFileSync(join(dir, 'epics', 'SKILL.md'), '---\nname: epics\n---\nC\n');
    expect(renderBaseSkillsModule(dir)).not.toContain(version!);
  });
});
