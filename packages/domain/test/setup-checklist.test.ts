// SPDX-License-Identifier: Apache-2.0
// US-132 AC-1/AC-4 (FR-122, UC-054, UF-24): the project setup checklist — one rule per item, computed like the next step.
import { describe, expect, it } from 'vitest';
import { setupChecklist, type SetupChecklistInput } from '../src/index.js';

const input = (over: Partial<SetupChecklistInput> = {}): SetupChecklistInput => ({
  specRootExists: true,
  specRoot: 'spec',
  intent: 'approved',
  projectSkills: 1,
  implementationDod: 'project',
  checks: 'confirmed',
  checkCount: 2,
  approvalRules: 3,
  aiAvailable: true,
  pipeline: { source: 'file', valid: true, issues: 0, template: 'custom' },
  ...over,
});

const item = (i: SetupChecklistInput, id: string) => setupChecklist(i).find((x) => x.id === id)!;

describe('US-132 AC-1: items in UF-24 order with a link each', () => {
  it('lists all eight items; everything done', () => {
    const items = setupChecklist(input());
    expect(items.map((i) => i.id)).toEqual(['spec_root', 'intent', 'skills', 'dod', 'checks', 'pipeline', 'approval_rules', 'provider']);
    expect(items.every((i) => i.status === 'done')).toBe(true);
    expect(items.map((i) => i.target)).toEqual([
      { area: 'settings', section: 'project' },
      { area: 'intent' },
      { area: 'settings', section: 'skills' },
      { area: 'settings', section: 'skills' },
      { area: 'settings', section: 'skills' },
      { area: 'settings', section: 'pipeline' },
      { area: 'settings', section: 'rules' },
      { area: 'setup' },
    ]);
  });
});

describe('US-132 AC-4: item rules', () => {
  it('specification root: done when the folder exists, missing otherwise', () => {
    expect(item(input(), 'spec_root')).toMatchObject({ status: 'done', detail: 'spec/' });
    expect(item(input({ specRootExists: false, specRoot: 'docs/spec' }), 'spec_root')).toMatchObject({
      status: 'missing',
      detail: 'docs/spec/ does not exist',
    });
  });

  it('intent: approved done, draft recommended, none missing (Write / Develop with AI)', () => {
    expect(item(input(), 'intent').status).toBe('done');
    expect(item(input({ intent: 'draft' }), 'intent')).toMatchObject({ status: 'recommended', detail: 'Draft — approve it' });
    expect(item(input({ intent: 'missing' }), 'intent')).toMatchObject({ status: 'missing', action: 'Write or develop with AI' });
  });

  it('skills: project skills done, base skills recommended (Customize)', () => {
    expect(item(input(), 'skills')).toMatchObject({ status: 'done', detail: '1 project skill' });
    expect(item(input({ projectSkills: 3 }), 'skills').detail).toBe('3 project skills');
    expect(item(input({ projectSkills: 0 }), 'skills')).toMatchObject({
      status: 'recommended',
      detail: 'Using base skills',
      action: 'Customize',
    });
  });

  it('definition of done: done once the implementation skill defines its own, recommended with the base items', () => {
    expect(item(input(), 'dod').status).toBe('done');
    expect(item(input({ implementationDod: 'base' }), 'dod')).toMatchObject({ status: 'recommended', action: 'Define' });
  });

  it('check commands: confirmed done, awaiting confirmation missing, none recommended', () => {
    expect(item(input(), 'checks')).toMatchObject({ status: 'done', detail: '2 confirmed' });
    expect(item(input({ checks: 'unconfirmed' }), 'checks')).toMatchObject({
      status: 'missing',
      detail: '2 awaiting confirmation',
      action: 'Review',
    });
    expect(item(input({ checks: 'changed', checkCount: 1 }), 'checks')).toMatchObject({
      status: 'missing',
      detail: '1 changed since confirmed',
    });
    expect(item(input({ checks: 'none', checkCount: 0 }), 'checks')).toMatchObject({ status: 'recommended', detail: 'None declared' });
  });

  it('approval rules: any rule done, none recommended', () => {
    expect(item(input(), 'approval_rules')).toMatchObject({ status: 'done', detail: '3 rules' });
    expect(item(input({ approvalRules: 1 }), 'approval_rules').detail).toBe('1 rule');
    expect(item(input({ approvalRules: 0 }), 'approval_rules')).toMatchObject({ status: 'recommended', detail: 'Every request asks you' });
  });

  it('AI provider: available done, missing otherwise', () => {
    expect(item(input(), 'provider').status).toBe('done');
    expect(item(input({ aiAvailable: false }), 'provider')).toMatchObject({ status: 'missing', action: 'Set up' });
  });
});

describe('US-174 AC-4: the pipeline item', () => {
  it('is done for a valid pipeline file and for the Classic pipeline of an older project', () => {
    expect(item(input(), 'pipeline')).toMatchObject({ status: 'done', detail: 'Custom pipeline', action: 'Open' });
    expect(item(input({ pipeline: { source: 'classic', valid: true, issues: 0, template: 'classic' } }), 'pipeline')).toMatchObject({
      status: 'done',
      detail: 'Classic (In Progress)',
    });
  });

  it('is recommended for a new project on the built-in Design / Build / Test pipeline: review it once', () => {
    expect(item(input({ pipeline: { source: 'default', valid: true, issues: 0, template: 'default' } }), 'pipeline')).toMatchObject({
      status: 'recommended',
      detail: 'Design / Build / Test (built in) — review it once',
      action: 'Review',
      target: { area: 'settings', section: 'pipeline' },
    });
  });

  it('is missing while the pipeline file is invalid', () => {
    expect(item(input({ pipeline: { source: 'file', valid: false, issues: 2, template: 'default' } }), 'pipeline')).toMatchObject({
      status: 'missing',
      detail: '2 problems — new stage starts are blocked',
      action: 'Fix',
    });
  });
});
