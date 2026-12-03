// SPDX-License-Identifier: Apache-2.0
// @vitest-environment happy-dom
// US-119: Settings → Project → Skills — list, customize, edit with the front-matter form, effective text, diff to base,
// reset to base and refresh on external changes (FR-126, UF-21).
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { CommandInput, QueryOutput } from '@specforge/ipc-contract';
import { cleanupChecked } from './styled-controls.js';
import { SkillsSettings } from '../src/settings/SkillsSettings.js';
import { closeFakeCores, fakeCoreWithEvents } from './fake-core.js';

afterEach(() => {
  cleanupChecked();
  closeFakeCores();
});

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
  source: 'base',
  mode: null,
  path: null,
  contentHash: 'abc',
  status: 'ok',
  error: null,
  modifiedAt: null,
  ...patch,
});

const EMPTY_FORM = { mode: 'extend' as const, requiredSections: [], requiredFields: [], dod: [], checks: [], body: '- Add rules.' };

function backend(initial: Partial<Record<Row['artifact'], Partial<Row>>> = {}) {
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
        source: r.source,
        mode: r.mode,
        base: `Base rules for ${artifact}.`,
        effective:
          r.source === 'project'
            ? `Base rules for ${artifact}.\n\n## Project rules\n\n${project?.form?.body ?? ''}`
            : `Base rules for ${artifact}.`,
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
  return { rows, calls, handlers };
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
    expect(screen.getAllByRole('row')).toHaveLength(10);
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
    const body = screen.getByRole('textbox', { name: 'Skill text' });
    await userEvent.clear(body);
    await userEvent.type(body, 'Every story names its persona.');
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
    expect(screen.getByRole('textbox', { name: 'Skill text' })).toBeInTheDocument();
  });

  it('AC-2: a customized skill opens on the Project skill tab; Effective stays available', async () => {
    await renderSkills(backend({ stories: { source: 'project', mode: 'extend', path: '.specforge/skills/stories/SKILL.md' } }));
    await userEvent.click(within(rowOf('User stories')).getByRole('button', { name: 'User stories' }));
    expect(await screen.findByRole('tab', { name: 'Project skill', selected: true })).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: 'Skill text' })).toBeInTheDocument();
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
