// SPDX-License-Identifier: Apache-2.0
// US-209 AC-5: the split proposal of the MockAdapter and the scripted test agent — two parts for stories whose title
// contains `split` (the second depends on the first), a single part otherwise (SpecForge rejects it).

/** The title in a split run's prompt (the story file's `title:` front matter, else its first heading). */
export function splitTitle(prompt: string): string {
  return /^title:\s*["']?(.*?)["']?\s*$/m.exec(prompt)?.[1] ?? /^#\s+(.+)$/m.exec(prompt)?.[1] ?? '';
}

/** The `specforge-result` block of a split run for a story with this title. */
export function splitReport(title: string): string {
  const parts = /split/i.test(title)
    ? [
        {
          title: `${title} — basics`,
          size: 'S',
          body: '## Description\nThe first part.\n\n## Acceptance criteria\n- [ ] AC-1: The basic flow works.',
          dependsOn: [],
        },
        {
          title: `${title} — extras`,
          size: 'S',
          body: '## Description\nThe second part.\n\n## Acceptance criteria\n- [ ] AC-1: The extra flow works.',
          dependsOn: [1],
        },
      ]
    : [{ title, size: 'M', body: '## Description\nNothing to split.', dependsOn: [] }];
  return `\`\`\`specforge-result\n${JSON.stringify({ split: parts })}\n\`\`\`\n`;
}
