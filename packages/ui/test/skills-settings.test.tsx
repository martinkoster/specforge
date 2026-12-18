// SPDX-License-Identifier: Apache-2.0
// @vitest-environment happy-dom
// US-119: Settings → Project → Skills — list, customize, edit with the front-matter form, effective text, diff to base,
// reset to base and refresh on external changes (FR-126, UF-21).
import { EditorView } from '@codemirror/view';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { CommandInput, QueryOutput } from '@specforge/ipc-contract';
import { cleanupChecked } from './styled-controls.js';
import { SkillsSettings } from '../src/settings/SkillsSettings.js';
import { closeFakeCores, fakeCoreWithEvents } from './fake-core.js';
import { findRenderedEditor } from '../src/markdown/milkdown.js';

afterEach(() => {
  cleanupChecked();
  closeFakeCores();
});
vi.setConfig({ testTimeout: 60_000 });

/** Replaces the skill text in the *Source* tab of its Markdown editor (US-220). */
async function setSkillText(text: string): Promise<void> {
  const editor = screen.getByText('Skill text').closest('.field')!;
  await userEvent.click(within(editor as HTMLElement).getByRole('tab', { name: 'Source' }));
  const cm = EditorView.findFromDOM(editor.querySelector('.cm-content') as HTMLElement)!;
  act(() => cm.dispatch({ changes: { from: 0, to: cm.state.doc.length, insert: text } }));
}

type Row = QueryOutput<'skills.list'>['skills'][number];
type Detail = QueryOutput<'skills.get'>;
const ARTIFACTS = [
  'intent',
  'requirements',
  'design',
  'epics',
  'stories',
  'test_concepts',
  'implementation',
  'quality_check',
  'analyze',
] as const;

const row = (artifact: Row['artifact'], patch: Partial<Row> = {}): Row => ({
  artifact,
  name: artifact,
  source: 'base',
  mode: null,
  path: null,
  contentHash: 'abc',
  status: 'ok',
  error: null,
  modifiedAt: null,
  ...patch,
});

const EMPTY_FORM = {
  mode: 'extend' as const,
  requiredSections: [],
  requiredFields: [],
  dod: [],
  checks: [],
  rules: [] as { id: string; text: string }[],
  body: '- Add rules.',
};

function backend(initial: Partial<Record<Row['artifact'], Partial<Row>>> = {}, rules: Detail['rules'] = []) {
  const rows = new Map(ARTIFACTS.map((a) => [a, row(a, initial[a])]));
  const forms = new Map<string, Detail['project']>();
  for (const [a, r] of rows)
    if (r.source === 'project')
      forms.set(a, { path: r.path!, hash: 'h1', content: '---\n…', form: { ...EMPTY_FORM, mode: r.mode ?? 'extend' } });
  const calls = { customize: vi.fn(), save: vi.fn(), reset: vi.fn(), import: vi.fn() };
  const handlers = {
    'skills.list': async () => ({ skills: [...rows.values()], issues: [] }),
    'skills.get': async ({ artifact }: { artifact: Row['artifact'] }): Promise<Detail> => {
      const r = rows.get(artifact)!;
      const project = forms.get(artifact) ?? null;
      return {
        artifact,
        name: artifact,
        source: r.source,
        mode: r.mode,
        base: `Base rules for ${artifact}.`,
        effective:
          r.source === 'project'
            ? `Base rules for ${artifact}.\n\n## Project rules\n\n${project?.form?.body ?? ''}`
            : `Base rules for ${artifact}.`,
        effectiveText:
          r.source === 'project'
            ? `Base rules for ${artifact}.

## Project rules

${project?.form?.body ?? ''}`
            : `Base rules for ${artifact}.`,
        rules,
        requiredSections: [],
        requiredFields: [],
        dod: [],
        checks: [],
        project,
        error: r.error,
      };
    },
    'skills.customize': async ({ artifact }: CommandInput<'skills.customize'>) => {
      calls.customize(artifact);
      const path = `.specforge/skills/${artifact}/SKILL.md`;
      rows.set(artifact, row(artifact, { source: 'project', mode: 'extend', path, modifiedAt: '2026-11-30T09:00:00.000Z' }));
      forms.set(artifact, { path, hash: 'h1', content: '---\n…', form: EMPTY_FORM });
      return { ok: true as const, path };
    },
    'skills.save': async (input: CommandInput<'skills.save'>) => {
      calls.save(input);
      return { ok: true as const, hash: 'h2' };
    },
    'skills.reset': async ({ artifact }: CommandInput<'skills.reset'>) => {
      calls.reset(artifact);
      rows.set(artifact, row(artifact));
      forms.delete(artifact);
      return { ok: true as const };
    },
    'skills.importCandidates': async () => [
      {
        path: '.claude/skills/user-stories/SKILL.md',
        name: 'user-stories',
        description: 'How we write stories',
        preview: 'Use the persona template.',
      },
      { path: '.claude/skills/review/SKILL.md', name: 'review', description: null, preview: 'Review rules.' },
    ],
    'skills.import': async (input: CommandInput<'skills.import'>) => {
      calls.import(input);
      const taken = input.items.filter((i) => rows.get(i.artifact)!.source === 'project').map((i) => i.artifact);
      if (taken.length > 0 && !input.replace)
        return { ok: false as const, error: 'User stories already have a project skill.', conflicts: taken };
      for (const i of input.items)
        rows.set(
          i.artifact,
          row(i.artifact, { source: 'project', mode: i.mode, path: `.specforge/skills/${i.path.split('/')[2]}/SKILL.md` }),
        );
      return { ok: true as const, imported: input.items.map((i) => `.specforge/skills/${i.path.split('/')[2]}/SKILL.md`) };
    },
  };
  return { rows, forms, calls, handlers };
}

async function renderSkills(b = backend()) {
  const { session, server } = await fakeCoreWithEvents(b.handlers as never);
  render(<SkillsSettings session={session} projectId="p1" />);
  await screen.findByRole('table', { name: 'Skills' });
  return { ...b, server };
}

const rowOf = (label: string) => screen.getByRole('row', { name: new RegExp(`^${label}\\b`) });

describe('US-119 AC-1: every artifact type with effective source, status and last change', () => {
  it('lists Base, Extended, Replaced and invalid skills', async () => {
    await renderSkills(
      backend({
        stories: { source: 'project', mode: 'extend', path: '.specforge/skills/stories/SKILL.md', modifiedAt: '2026-11-30T09:00:00.000Z' },
        design: { source: 'project', mode: 'replace', path: '.specforge/skills/design/SKILL.md' },
        epics: { status: 'invalid', path: '.specforge/skills/epics/SKILL.md', error: 'description: Required.' },
      }),
    );
    expect(within(screen.getByRole('table', { name: 'Skills' })).getAllByRole('row')).toHaveLength(10);
    expect(within(rowOf('User stories')).getByText('Extended')).toBeInTheDocument();
    expect(within(rowOf('User stories')).getByText('2026-11-30')).toBeInTheDocument();
    expect(within(rowOf('Design')).getByText('Replaced')).toBeInTheDocument();
    expect(within(rowOf('Intent')).getByText('Base')).toBeInTheDocument();
    expect(within(rowOf('Epics')).getByText('Invalid')).toBeInTheDocument();
    expect(within(rowOf('Epics')).getByText('description: Required.')).toBeInTheDocument();
  });
});

describe('US-119 AC-2: customize creates the project skill and the form edits it', () => {
  it('Customize creates it; mode, sections, fields and rules are saved with the file hash', async () => {
    const { calls } = await renderSkills();
    await userEvent.click(within(rowOf('User stories')).getByRole('button', { name: 'User stories' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Customize' }));
    expect(calls.customize).toHaveBeenCalledWith('stories');

    await userEvent.click(await screen.findByRole('tab', { name: 'Project skill' }));
    await userEvent.click(screen.getByRole('radio', { name: 'Replace' }));
    await userEvent.type(screen.getByRole('textbox', { name: 'Required sections (one per line)' }), 'Definition of Ready');
    await userEvent.type(screen.getByRole('textbox', { name: 'Required fields (one per line)' }), 'size{enter}epic');
    await setSkillText('Every story names its persona.');
    await userEvent.click(screen.getByRole('button', { name: 'Save skill' }));

    await waitFor(() =>
      expect(calls.save).toHaveBeenCalledWith({
        projectId: 'p1',
        artifact: 'stories',
        form: {
          mode: 'replace',
          requiredSections: ['Definition of Ready'],
          requiredFields: ['size', 'epic'],
          dod: [],
          checks: [],
          rules: [],
          body: 'Every story names its persona.',
        },
        expectedHash: 'h1',
      }),
    );
    expect(await screen.findByText('Skill saved')).toBeInTheDocument();
    expect(screen.queryByRole('textbox', { name: /Definition of done/ })).not.toBeInTheDocument();
  });

  it('the implementation skill also edits DoD items and check commands', async () => {
    const { calls } = await renderSkills(
      backend({ implementation: { source: 'project', mode: 'extend', path: '.specforge/skills/implementation/SKILL.md' } }),
    );
    await userEvent.click(within(rowOf('Implementation')).getByRole('button', { name: 'Implementation' }));
    await userEvent.click(await screen.findByRole('tab', { name: 'Project skill' }));
    await userEvent.type(
      screen.getByRole('textbox', { name: 'Definition of done (one item per line: id: text)' }),
      'tests: Tests are green.',
    );
    await userEvent.click(screen.getByRole('button', { name: 'Add check command' }));
    await userEvent.type(screen.getByRole('textbox', { name: 'Check 1 id' }), 'unit');
    await userEvent.type(screen.getByRole('textbox', { name: 'Check 1 command' }), 'pnpm test --reporter "dot dash"');
    await userEvent.type(screen.getByRole('spinbutton', { name: 'Check 1 timeout (s)' }), '600');
    await userEvent.type(screen.getByRole('textbox', { name: 'Check 1 pass pattern' }), 'failed: (\\d+)');
    await userEvent.type(screen.getByRole('spinbutton', { name: 'Check 1 max' }), '0');
    await userEvent.click(screen.getByRole('button', { name: 'Save skill' }));

    await waitFor(() => expect(calls.save).toHaveBeenCalled());
    expect(calls.save.mock.calls[0]![0].form).toMatchObject({
      dod: [{ id: 'tests', text: 'Tests are green.' }],
      checks: [
        {
          id: 'unit',
          argv: ['pnpm', 'test', '--reporter', 'dot dash'],
          timeoutSec: 600,
          passCondition: { pattern: 'failed: (\\d+)', max: 0 },
        },
      ],
    });
  });
});

describe('US-119 AC-3: Effective and Diff to base tabs', () => {
  it('shows the resolved text read-only and a merge view against the base', async () => {
    await renderSkills(backend({ stories: { source: 'project', mode: 'extend', path: '.specforge/skills/stories/SKILL.md' } }));
    await userEvent.click(within(rowOf('User stories')).getByRole('button', { name: 'User stories' }));
    await userEvent.click(await screen.findByRole('tab', { name: 'Effective' }));
    expect(await screen.findByText(/## Project rules/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('tab', { name: 'Diff to base' }));
    expect(await screen.findByTestId('diff-view')).toBeInTheDocument();
  });
});

describe('US-119 AC-4: reset to base after confirmation', () => {
  it('deletes the project skill; the list shows Base again', async () => {
    const { calls } = await renderSkills(
      backend({ stories: { source: 'project', mode: 'extend', path: '.specforge/skills/stories/SKILL.md' } }),
    );
    await userEvent.click(within(rowOf('User stories')).getByRole('button', { name: 'User stories' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Reset to base' }));
    const dialog = await screen.findByRole('alertdialog');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    expect(calls.reset).not.toHaveBeenCalled();

    await userEvent.click(screen.getByRole('button', { name: 'Reset to base' }));
    await userEvent.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Reset to base' }));
    expect(calls.reset).toHaveBeenCalledWith('stories');
    await waitFor(() => expect(within(rowOf('User stories')).getByText('Base')).toBeInTheDocument());
  });
});

describe('US-119 AC-5: external changes refresh the list', () => {
  it('reloads on skills.changed for the project and shows the validation error', async () => {
    const { rows, server } = await renderSkills();
    rows.set('epics', row('epics', { status: 'invalid', path: '.specforge/skills/epics/SKILL.md', error: 'Invalid YAML front-matter.' }));
    server.emit('skills.changed', { projectId: 'other' });
    server.emit('skills.changed', { projectId: 'p1' });
    expect(await within(rowOf('Epics')).findByText('Invalid YAML front-matter.')).toBeInTheDocument();
  });
});

describe('US-120: import Claude skills', () => {
  it('AC-1/AC-2: lists Claude skills with a preview and imports the selected one with artifact type and mode', async () => {
    const { calls } = await renderSkills();
    await userEvent.click(screen.getByRole('button', { name: 'Import Claude skills' }));
    const dialog = await screen.findByRole('dialog', { name: 'Import Claude skills' });
    expect(within(dialog).getByText('Use the persona template.')).toBeInTheDocument();
    expect(within(dialog).getByText('Review rules.')).toBeInTheDocument();
    const importButton = within(dialog).getByRole('button', { name: 'Import selected' });
    expect(importButton).toBeDisabled();

    await userEvent.click(within(dialog).getByRole('checkbox', { name: 'Import user-stories' }));
    await userEvent.selectOptions(within(dialog).getByRole('combobox', { name: 'Artifact type for user-stories' }), 'stories');
    await userEvent.selectOptions(within(dialog).getByRole('combobox', { name: 'Mode for user-stories' }), 'replace');
    await userEvent.click(importButton);

    expect(calls.import).toHaveBeenCalledWith({
      projectId: 'p1',
      items: [{ path: '.claude/skills/user-stories/SKILL.md', artifact: 'stories', mode: 'replace' }],
      replace: false,
    });
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(await within(rowOf('User stories')).findByText('Replaced')).toBeInTheDocument();
  });

  it('AC-3: an artifact type with a project skill asks before replacing it', async () => {
    const { calls } = await renderSkills(
      backend({ stories: { source: 'project', mode: 'extend', path: '.specforge/skills/stories/SKILL.md' } }),
    );
    await userEvent.click(screen.getByRole('button', { name: 'Import Claude skills' }));
    const dialog = await screen.findByRole('dialog', { name: 'Import Claude skills' });
    await userEvent.click(within(dialog).getByRole('checkbox', { name: 'Import user-stories' }));
    await userEvent.selectOptions(within(dialog).getByRole('combobox', { name: 'Artifact type for user-stories' }), 'stories');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Import selected' }));

    expect(await within(dialog).findByText(/User stories already have a project skill/)).toBeInTheDocument();
    await userEvent.click(within(dialog).getByRole('button', { name: 'Replace and import' }));
    expect(calls.import).toHaveBeenLastCalledWith(expect.objectContaining({ replace: true }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });
});

describe('US-138: project skills open in their editor', () => {
  it('AC-1: Customize switches to the Project skill tab with the form', async () => {
    await renderSkills();
    await userEvent.click(within(rowOf('User stories')).getByRole('button', { name: 'User stories' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Customize' }));
    expect(await screen.findByRole('tab', { name: 'Project skill', selected: true })).toBeInTheDocument();
    expect(await screen.findByRole('textbox', { name: 'Skill text' }, { timeout: 15_000 })).toBeInTheDocument();
  });

  it('AC-2: a customized skill opens on the Project skill tab; Effective stays available', async () => {
    await renderSkills(backend({ stories: { source: 'project', mode: 'extend', path: '.specforge/skills/stories/SKILL.md' } }));
    await userEvent.click(within(rowOf('User stories')).getByRole('button', { name: 'User stories' }));
    expect(await screen.findByRole('tab', { name: 'Project skill', selected: true })).toBeInTheDocument();
    expect(await screen.findByRole('textbox', { name: 'Skill text' }, { timeout: 15_000 })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('tab', { name: 'Effective' }));
    expect(await screen.findByText(/## Project rules/)).toBeInTheDocument();
  });

  it('AC-3: a base skill explains how to edit it; the hint is gone once customized', async () => {
    await renderSkills();
    await userEvent.click(within(rowOf('Intent')).getByRole('button', { name: 'Intent' }));
    expect(
      await screen.findByText(/Base skills are read-only\. Choose Customize to edit this skill for the project\./),
    ).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Customize' }));
    await screen.findByRole('tab', { name: 'Project skill', selected: true });
    await userEvent.click(screen.getByRole('tab', { name: 'Effective' }));
    expect(screen.queryByText(/Base skills are read-only/)).not.toBeInTheDocument();
  });
});

const STORIES_PROJECT = { stories: { source: 'project' as const, mode: 'extend' as const, path: '.specforge/skills/stories/SKILL.md' } };

/** Opens the project stories skill (Project skill tab) with the given project rules in its form. */
async function openStoryRules(rules: { id: string; text: string }[], effective: Detail['rules'] = []) {
  const b = backend(STORIES_PROJECT, effective);
  const form = b.forms.get('stories')!;
  b.forms.set('stories', { ...form, form: { ...form.form!, rules } });
  const rendered = await renderSkills(b);
  await userEvent.click(within(rowOf('User stories')).getByRole('button', { name: 'User stories' }));
  await screen.findByRole('tab', { name: 'Project skill', selected: true });
  return rendered;
}

describe('US-150 AC-1: the front-matter form lists the rules with add, edit, remove and reorder', () => {
  it('edits, adds, reorders and removes rules and saves them in order', async () => {
    const { calls } = await openStoryRules([
      { id: 'PRJ-1', text: 'Name the persona.' },
      { id: 'PRJ-2', text: 'Keep stories small.' },
    ]);
    const table = screen.getByRole('table', { name: 'Rules' });
    expect(within(table).getByRole('textbox', { name: 'Rule 1 id' })).toHaveValue('PRJ-1');
    await userEvent.type(within(table).getByRole('textbox', { name: 'Rule 2 text' }), ' Size S or M.');
    await userEvent.click(screen.getByRole('button', { name: 'Add rule' }));
    await userEvent.type(screen.getByRole('textbox', { name: 'Rule 3 id' }), 'PRJ-3');
    await userEvent.type(screen.getByRole('textbox', { name: 'Rule 3 text' }), 'Link the epic.');
    await userEvent.click(screen.getByRole('button', { name: 'Move rule 3 up' }));
    await userEvent.click(screen.getByRole('button', { name: 'Remove rule 1' }));
    await userEvent.click(screen.getByRole('button', { name: 'Save skill' }));

    await waitFor(() => expect(calls.save).toHaveBeenCalled());
    expect(calls.save.mock.calls[0]![0].form.rules).toEqual([
      { id: 'PRJ-3', text: 'Link the epic.' },
      { id: 'PRJ-2', text: 'Keep stories small. Size S or M.' },
    ]);
  });

  it('validates ids live (pattern and uniqueness) and does not save invalid rules', async () => {
    const { calls } = await openStoryRules([{ id: 'PRJ-1', text: 'Name the persona.' }]);
    await userEvent.click(screen.getByRole('button', { name: 'Add rule' }));
    const id = screen.getByRole('textbox', { name: 'Rule 2 id' });
    await userEvent.type(id, 'prj1');
    expect(id).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByText(/Use capital letters, a hyphen and a number/)).toBeInTheDocument();
    await userEvent.clear(id);
    await userEvent.type(id, 'PRJ-1');
    expect(screen.getAllByText(/PRJ-1 is used twice/)).toHaveLength(2);
    await userEvent.click(screen.getByRole('button', { name: 'Save skill' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/Fix the rules/);
    expect(calls.save).not.toHaveBeenCalled();

    await userEvent.clear(id);
    await userEvent.type(id, 'PRJ-2');
    expect(screen.getByText('Add the rule text.')).toBeInTheDocument();
    await userEvent.type(screen.getByRole('textbox', { name: 'Rule 2 text' }), 'Link the epic.');
    expect(id).toHaveAttribute('aria-invalid', 'false');
    expect(screen.queryByText(/is used twice/)).not.toBeInTheDocument();
  });
});

describe('US-150 AC-2: the Effective view shows the rules with their source', () => {
  it('lists base and project rules; an override is marked overrides base', async () => {
    await openStoryRules(
      [{ id: 'STO-2', text: 'Stories live in our backlog.' }],
      [
        { id: 'STO-1', text: 'Every story has acceptance criteria.', source: 'base', overridesBase: false },
        { id: 'STO-2', text: 'Stories live in our backlog.', source: 'project', overridesBase: true },
      ],
    );
    await userEvent.click(screen.getByRole('tab', { name: 'Effective' }));
    const table = await screen.findByRole('table', { name: 'Effective rules' });
    const rows = within(table).getAllByRole('row').slice(1);
    expect(rows).toHaveLength(2);
    expect(within(rows[0]!).getByText('STO-1')).toBeInTheDocument();
    expect(within(rows[0]!).getByText('Base')).toBeInTheDocument();
    expect(within(rows[1]!).getByText('Project')).toBeInTheDocument();
    expect(within(rows[1]!).getByText('overrides base')).toBeInTheDocument();
    expect(within(rows[0]!).queryByText('overrides base')).not.toBeInTheDocument();
  });

  it('a skill without rules shows no rules table', async () => {
    await renderSkills();
    await userEvent.click(within(rowOf('Intent')).getByRole('button', { name: 'Intent' }));
    await screen.findByText(/Base skills are read-only/);
    expect(screen.queryByRole('table', { name: 'Effective rules' })).not.toBeInTheDocument();
  });
});

describe('US-150 AC-4: rule controls are keyboard-operable', () => {
  it('adds, reorders and removes rules with the keyboard only', async () => {
    await openStoryRules([
      { id: 'PRJ-1', text: 'One.' },
      { id: 'PRJ-2', text: 'Two.' },
    ]);
    screen.getByRole('button', { name: 'Move rule 2 up' }).focus();
    await userEvent.keyboard('{Enter}');
    expect(screen.getByRole('textbox', { name: 'Rule 1 id' })).toHaveValue('PRJ-2');
    expect(screen.getByRole('button', { name: 'Move rule 1 up' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Move rule 2 down' })).toBeDisabled();
    screen.getByRole('button', { name: 'Move rule 1 down' }).focus();
    await userEvent.keyboard(' ');
    expect(screen.getByRole('textbox', { name: 'Rule 1 id' })).toHaveValue('PRJ-1');
    screen.getByRole('button', { name: 'Add rule' }).focus();
    await userEvent.keyboard('{Enter}');
    expect(screen.getByRole('textbox', { name: 'Rule 3 id' })).toHaveFocus();
    screen.getByRole('button', { name: 'Remove rule 3' }).focus();
    await userEvent.keyboard('{Enter}');
    expect(screen.queryByRole('textbox', { name: 'Rule 3 id' })).not.toBeInTheDocument();
  });
});

describe('US-220: the skill text in the rendered editor', () => {
  const BODY = 'Read {{intentPath}} first.\n\n* keep   this list\n* as written\n\nSecond paragraph.\n';

  it('AC-1/AC-2: placeholders stay source; editing one paragraph changes only that paragraph', async () => {
    const b = backend({ stories: { source: 'project', mode: 'extend', path: '.specforge/skills/stories/SKILL.md' } });
    const get = b.handlers['skills.get'];
    b.handlers['skills.get'] = async (input) => {
      const detail = await get(input);
      return { ...detail, project: { ...detail.project!, form: { ...detail.project!.form!, body: BODY } } };
    };
    const { calls } = await renderSkills(b);
    await userEvent.click(within(rowOf('User stories')).getByRole('button', { name: 'User stories' }));
    const rendered = await screen.findByRole('textbox', { name: 'Skill text' }, { timeout: 15_000 });
    expect(rendered).toHaveAttribute('contenteditable', 'true');
    await waitFor(() => expect(rendered.querySelector('.protected-block')).toHaveTextContent('{{intentPath}}'));

    const editor = await vi.waitFor(() => findRenderedEditor(rendered)!);
    const view = editor.view();
    let at = -1;
    view.state.doc.descendants((n, pos) => {
      if (at < 0 && n.isText && n.text === 'Second paragraph.') at = pos + 'Second paragraph'.length;
    });
    act(() => view.dispatch(view.state.tr.insertText(' with more', at)));
    await new Promise((r) => setTimeout(r, 300));
    await userEvent.click(screen.getByRole('button', { name: 'Save skill' }));
    await waitFor(() =>
      expect(calls.save).toHaveBeenCalledWith(
        expect.objectContaining({
          form: expect.objectContaining({ body: BODY.replace('Second paragraph.', 'Second paragraph with more.') }),
        }),
      ),
    );
  });
});
