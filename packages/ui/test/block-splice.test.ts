// SPDX-License-Identifier: Apache-2.0
// US-215 (FR-185, NFR-043, ADR-039 (3)): only changed top-level blocks are written back into the original text.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import fc from 'fast-check';
import remarkGfm from 'remark-gfm';
import remarkParse from 'remark-parse';
import remarkStringify from 'remark-stringify';
import { unified } from 'unified';
import { describe, expect, it, vi } from 'vitest';

// The fidelity test parses every Markdown file of the repository twice; slower under coverage.
vi.setConfig({ testTimeout: 120_000 });
import {
  lineEndingOf,
  spliceBlocks,
  spliceDocument,
  splitFrontMatter,
  stringifyOptions,
  topLevelBlocks,
} from '../src/markdown/block-splice.js';

const root = resolve(import.meta.dirname, '../../..');
function mdFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    return statSync(p).isDirectory() ? mdFiles(p) : n.endsWith('.md') ? [p] : [];
  });
}

/** Re-serialises a whole document like a rendered editor does: every block in the normalised style. */
const normalise = (md: string) => String(unified().use(remarkParse).use(remarkGfm).use(remarkStringify).processSync(md));

describe('US-215 AC-1: splice keeps unchanged blocks and the text between them', () => {
  it('replaces only the changed paragraph; the rest keeps its bytes, also after a normalised re-serialisation', () => {
    const original = '# Title\n\n* one\n* two\n\nOld paragraph.\n\n| a | b |\n|---|---|\n| 1 | 2 |\n';
    const edited = normalise(original).replace('Old paragraph.', 'New paragraph.');
    expect(spliceBlocks(original, edited)).toBe('# Title\n\n* one\n* two\n\nNew paragraph.\n\n| a | b |\n|---|---|\n| 1 | 2 |\n');
  });

  it('inserts a new block with the file line ending and removes a deleted block with its blank line', () => {
    const original = 'A\r\n\r\nB\r\n\r\nC\r\n';
    expect(spliceBlocks(original, 'A\n\nB\n\nNew\n\nC\n')).toBe('A\r\n\r\nB\r\n\r\nNew\r\n\r\nC\r\n');
    expect(spliceBlocks(original, 'A\n\nC\n')).toBe('A\r\n\r\nC\r\n');
  });

  it('a changed list item rewrites only that list, in the edited style', () => {
    const original = 'Intro\n\n* [ ] AC-1: first\n* [ ] AC-2: second\n\nOutro\n';
    const edited = normalise(original).replace('[ ] AC-1', '[x] AC-1');
    const out = spliceBlocks(original, edited);
    expect(out.startsWith('Intro\n\n')).toBe(true);
    expect(out.endsWith('\n\nOutro\n')).toBe(true);
    expect(out).toContain('[x] AC-1: first');
  });

  it('keeps the front matter verbatim and splits it off', () => {
    const file = '---\r\nid: US-1 # comment\r\nstatus: ready\r\n---\r\n# T\r\n\r\nBody\r\n';
    expect(splitFrontMatter(file)).toEqual({
      frontMatter: '---\r\nid: US-1 # comment\r\nstatus: ready\r\n---\r\n',
      body: '# T\r\n\r\nBody\r\n',
    });
    expect(spliceDocument(file, '# T\n\nNew body\n')).toBe('---\r\nid: US-1 # comment\r\nstatus: ready\r\n---\r\n# T\r\n\r\nNew body\r\n');
    expect(splitFrontMatter('No front matter')).toEqual({ frontMatter: '', body: 'No front matter' });
  });

  it('table rows padded by the editor count as unchanged', () => {
    const original = '| a | b | c |\n|---|---|---|\n| 1 | 2 |\n\nText\n';
    expect(spliceBlocks(original, '| a | b | c |\n| - | - | - |\n| 1 | 2 |   |\n\nText\n')).toBe(original);
  });

  it('NFR-043: the last parsed texts are cached (each edit then parses only the new text)', () => {
    const text = '# A\n\nB\n';
    expect(topLevelBlocks(text)).toBe(topLevelBlocks(text));
    for (let i = 0; i < 10; i++) topLevelBlocks(`# ${i}\n`);
    expect(topLevelBlocks(text)).toEqual(topLevelBlocks('# A\n\nB\n'));
  });

  it('reports the top-level blocks with their offsets', () => {
    expect(topLevelBlocks('# H\n\nP\n').map((b) => [b.node.type, b.start, b.end])).toEqual([
      ['heading', 0, 3],
      ['paragraph', 5, 6],
    ]);
  });
});

describe('US-215 AC-2: splice(x, x) is x for every Markdown file of the repository', () => {
  it('returns each file of spec/, the skills and the imported-story fixture (CRLF, * bullets) unchanged, also against its normalised re-serialisation', () => {
    const files = [
      ...mdFiles(join(root, 'spec')),
      ...mdFiles(join(root, '.claude/skills')),
      ...mdFiles(join(root, 'packages/skills/skills')),
      join(import.meta.dirname, 'fixtures', 'imported-story.md'),
    ];
    expect(files.length).toBeGreaterThan(100);
    const changed = files.filter((f) => {
      const { body } = splitFrontMatter(readFileSync(f, 'utf8'));
      return spliceBlocks(body, body) !== body || spliceBlocks(body, normalise(body)) !== body;
    });
    expect(changed).toEqual([]);
  });
});

describe('US-215 AC-3: changing one block changes only its lines (property)', () => {
  const word = fc.stringMatching(/^[a-z]{1,8}$/);
  const block = fc.oneof(
    fc.array(word, { minLength: 1, maxLength: 6 }).map((w) => w.join(' ') + '.'),
    fc.tuple(fc.integer({ min: 1, max: 4 }), word).map(([n, w]) => `${'#'.repeat(n)} ${w}`),
    fc
      .tuple(fc.constantFrom('*', '-', '+'), fc.array(word, { minLength: 1, maxLength: 4 }), fc.boolean())
      .map(([m, items, task]) => items.map((i) => `${m} ${task ? '[ ] ' : ''}${i}`).join('\n')),
    fc
      .array(word, { minLength: 1, maxLength: 3 })
      .map((w) => `| ${w.join(' | ')} |\n|${w.map(() => ':--').join('|')}|\n| ${w.map(() => 'x').join(' | ')} |`),
    word.map((w) => '```ts\n# not a heading ' + w + '\n```'),
    word.map((w) => `> ${w}`),
  );
  it('only the edited paragraph differs; everything before and after keeps its bytes', () => {
    fc.assert(
      fc.property(
        fc.array(block, { minLength: 2, maxLength: 8 }),
        fc.constantFrom('\n', '\r\n'),
        fc.nat(),
        word,
        (blocks, eol, pick, extra) => {
          const target = pick % blocks.length;
          const parts = blocks.map((b, i) => (i === target ? `Edited block ${i} here.` : b));
          const original = parts.join('\n\n').replaceAll('\n', eol) + eol;
          const blocksOf = topLevelBlocks(original);
          const index = blocksOf.findIndex((b) => original.slice(b.start, b.end).startsWith(`Edited block ${target} here.`));
          if (index < 0) return; // merged with a neighbour by Markdown rules (e.g. lazy continuation): nothing to check
          const b = blocksOf[index]!;
          const edited = normalise(original).replace(`Edited block ${target} here.`, `Edited block ${target} here ${extra}.`);
          const out = spliceBlocks(original, edited);
          expect(out.startsWith(original.slice(0, b.start))).toBe(true);
          expect(out.endsWith(original.slice(b.end))).toBe(true);
          expect(out).toContain(`here ${extra}.`);
        },
      ),
      { numRuns: 300 },
    );
  });
});

describe('US-215 AC-4: stringify options follow the file style', () => {
  it('derives bullet, emphasis, strong and fence from the predominant style', () => {
    expect(stringifyOptions('* a\n* b\n- c\n\n_x_ and __y__\n\n~~~\ncode\n~~~\n')).toEqual({
      bullet: '*',
      emphasis: '_',
      strong: '_',
      fence: '~',
    });
    expect(stringifyOptions('plain')).toEqual({ bullet: '-', emphasis: '*', strong: '*', fence: '`' });
  });

  it('detects the line ending', () => {
    expect(lineEndingOf('a\r\nb\r\n')).toBe('\r\n');
    expect(lineEndingOf('a\nb')).toBe('\n');
  });
});

describe('US-215: edge cases', () => {
  it('an emptied document is empty; an empty original takes the new blocks', () => {
    expect(spliceBlocks('A\n\nB\n', '')).toBe('');
    expect(spliceBlocks('', '')).toBe('');
    expect(spliceBlocks('', '# New\n')).toBe('# New\n');
  });

  it('a block replaced in the middle keeps the gaps around it', () => {
    expect(spliceBlocks('A\n\n\nB\n\nC\n', 'A\n\nX\n\nC\n')).toBe('A\n\n\nX\n\nC\n');
  });
});

describe('US-221 AC-1: inside a changed table or list only the changed rows and items differ', () => {
  it('a changed table cell rewrites only its row; header and delimiter keep their bytes', () => {
    const original = 'Text\r\n\r\n| ID | Priority |\r\n|----|----------|\r\n| FR-001 | Must |\r\n| FR-002 | Should |\r\n';
    const edited = normalise(original).replace('Must', 'Must now');
    expect(spliceBlocks(original, edited)).toBe(
      'Text\r\n\r\n| ID | Priority |\r\n|----|----------|\r\n| FR-001 | Must now |\r\n| FR-002 | Should |\r\n'.replace(
        '| FR-001 | Must now |',
        edited.split('\n').find((l) => l.includes('Must now'))!,
      ),
    );
  });

  it('a changed header cell keeps the delimiter row; a changed alignment rewrites the table', () => {
    const original = '| a | b |\n|---|---|\n| 1 | 2 |\n';
    const header = spliceBlocks(original, normalise(original).replace('| a', '| x'));
    expect(header.split('\n').slice(1)).toEqual(['|---|---|', '| 1 | 2 |', '']);
    const aligned = spliceBlocks(original, '| a | b |\n| :-: | - |\n| 1 | 2 |\n');
    expect(aligned).toBe('| a | b |\n| :-: | - |\n| 1 | 2 |\n');
  });

  it('a toggled task keeps the other items, their bullets and spacing', () => {
    const original = '* [ ] AC-1:  first\n* [x] AC-2: second\n   continued\n* [ ] AC-3: third\n';
    const edited = normalise(original).replace('[ ] AC-3', '[x] AC-3');
    expect(spliceBlocks(original, edited)).toBe(
      '* [ ] AC-1:  first\n* [x] AC-2: second\n   continued\n' + edited.split('\n').at(-2) + '\n',
    );
  });

  it('consecutive changed blocks are paired in order: a paragraph and the table after it', () => {
    const original = '# R\n\nUsers log in.\n\n| ID | P |\n|----|---|\n| 1 | Must |\n| 2 | Should |\n';
    const edited = normalise(original).replace('log in.', 'log in daily.').replace('Should', 'Should or Could');
    const out = spliceBlocks(original, edited);
    expect(out.split('\n').slice(0, 7)).toEqual(['# R', '', 'Users log in daily.', '', '| ID | P |', '|----|---|', '| 1 | Must |']);
    expect(out.split('\n')[7]).toContain('Should or Could');
  });

  it('added and removed rows and items keep their neighbours', () => {
    const table = '| a |\n|---|\n|1|\n|2|\n';
    expect(spliceBlocks(table, '| a |\n| - |\n| 1 |\n| 9 |\n| 2 |\n')).toBe('| a |\n|---|\n|1|\n| 9 |\n|2|\n');
    expect(spliceBlocks(table, '| a |\n| - |\n| 2 |\n')).toBe('| a |\n|---|\n|2|\n');
    // US-231 AC-2: a row inserted right after the header does not repeat the delimiter row.
    expect(spliceBlocks(table, '| a |\n| - |\n|   |\n| 1 |\n| 2 |\n')).toBe('| a |\n|---|\n|   |\n|1|\n|2|\n');
    const list = '*  one\n*  two\n';
    expect(spliceBlocks(list, '* one\n* new\n* two\n')).toBe('*  one\n* new\n*  two\n');
  });
});
