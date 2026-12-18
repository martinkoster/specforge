// SPDX-License-Identifier: Apache-2.0
import { describe, expect, it } from 'vitest';
import { splitReport, splitTitle } from '../src/index.js';

describe('US-209 AC-5: the mock split proposal', () => {
  it('two parts for a story titled with split, one otherwise', () => {
    const parts = (text: string) => (JSON.parse(/```specforge-result\n(.*)\n```/s.exec(text)![1]!) as { split: unknown[] }).split;
    expect(parts(splitReport('Split the login'))).toHaveLength(2);
    expect(parts(splitReport('Login'))).toHaveLength(1);
  });

  it('reads the title from the prompt', () => {
    expect(splitTitle('Split it.\n```markdown\n---\nid: US-1\ntitle: "Split me"\n---\n# US-1: x\n```')).toBe('Split me');
    expect(splitTitle('```markdown\n# US-1: Heading only\n```')).toBe('US-1: Heading only');
  });
});
