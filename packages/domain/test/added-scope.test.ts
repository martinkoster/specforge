// SPDX-License-Identifier: Apache-2.0
import { describe, expect, it } from 'vitest';
import { addedScope } from '../src/index.js';

const REQS =
  '---\nkind: requirements\napproval: approved\n---\n# Requirements\n## Accounts\n### FR-001: Log in\nUsers log in.\n### FR-002: Log out\nUsers log out.\n';

describe('US-137 AC-1: a direct edit that adds new scope', () => {
  it('a new element-ID heading is new scope; the added text is the new element', () => {
    const after = REQS.replace('### FR-002', '### FR-003: Export\nUsers export their data.\nAs CSV.\n### FR-002');
    expect(addedScope(REQS, after)).toEqual({ added: '### FR-003: Export\nUsers export their data.\nAs CSV.' });
  });

  it('a new top-level section is new scope (with its subsections)', () => {
    const after = `${REQS}## Billing\nInvoices per month.\n### Notes\nPaid plans only.\n`;
    expect(addedScope(REQS, after)).toEqual({ added: '## Billing\nInvoices per month.\n### Notes\nPaid plans only.' });
  });

  it('several additions are joined in document order', () => {
    const after = `${REQS.replace('## Accounts', '## Overview\nScope.\n## Accounts')}### FR-009: Audit\nEvery change is logged.\n`;
    expect(addedScope(REQS, after)?.added).toBe('## Overview\nScope.\n\n### FR-009: Audit\nEvery change is logged.');
  });

  it('FR-114: changing more than 30 % of the main intent lines is new scope', () => {
    const intent = ['# Intent', 'Line a', 'Line b', 'Line c', 'Line d', 'Line e', 'Line f', 'Line g', 'Line h', 'Line i'].join('\n');
    const rewritten = intent.replace('Line a', 'New a').replace('Line b', 'New b').replace('Line c', 'New c').replace('Line d', 'New d');
    expect(addedScope(intent, rewritten, { mainIntent: true })).toEqual({ added: 'New a\nNew b\nNew c\nNew d' });
    // The same edit of another artifact is a correction; three of ten lines are not more than 30 %.
    expect(addedScope(intent, rewritten)).toBeNull();
    expect(
      addedScope(intent, intent.replace('Line a', 'New a').replace('Line b', 'New b').replace('Line c', 'New c'), { mainIntent: true }),
    ).toBeNull();
  });
});

describe('US-137 AC-3: corrections are no new scope', () => {
  it('rewording, fixing typos, removing text and changing an existing element are not new scope', () => {
    expect(addedScope(REQS, REQS.replace('Users log in.', 'Users log in with their e-mail address.'))).toBeNull();
    expect(addedScope(REQS, REQS.replace('### FR-002: Log out\nUsers log out.\n', ''))).toBeNull();
    expect(addedScope(REQS, REQS.replace('### FR-001: Log in', '### FR-001: Sign in'))).toBeNull();
    expect(addedScope(REQS, REQS.replace('## Accounts', '## Account management'))).toBeNull();
    expect(addedScope(REQS, `${REQS}#### Example\nAlice logs in.\n`)).toBeNull();
    expect(addedScope(REQS, REQS)).toBeNull();
  });

  it('headings in front matter or code blocks do not count', () => {
    expect(addedScope(REQS, `${REQS}\`\`\`md\n## Billing\n### FR-010: Fake\n\`\`\`\n`)).toBeNull();
  });

  it('US-249: a new ADR records a decision, not new scope', () => {
    expect(addedScope(REQS, `${REQS}\n### ADR-003: Use tabs\n**Status**: Proposed (2026-12-21)\n**Context**:\n`)).toBeNull();
  });
});
