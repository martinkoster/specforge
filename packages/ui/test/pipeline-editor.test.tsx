// SPDX-License-Identifier: Apache-2.0
// @vitest-environment happy-dom
// US-173: the pipeline editor in Settings → Pipeline (FR-139, UF-26, ui_design_concept §8.1).
import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ContractHandlers, QueryOutput } from '@specforge/ipc-contract';
import { cleanupChecked } from './styled-controls.js';
import { closeFakeCores, fakeCore, fakeCoreWithEvents } from './fake-core.js';
import { PipelineEditor } from '../src/settings/PipelineEditor.js';

afterEach(() => {
  cleanupChecked();
  closeFakeCores();
});

type View = QueryOutput<'pipeline.get'>;
type SkillRow = QueryOutput<'skills.list'>['skills'][number];

const PIPELINE = {
  version: 1,
  stages: [
    { id: 'design', name: 'Design', skill: 'design-story', gate: 'human', writeScope: 'none' },
    { id: 'build', name: 'Build', skill: 'implementation', gate: 'auto', writeScope: 'code' },
    { id: 'test', name: 'Test', skill: 'test', gate: 'auto', writeScope: 'code' },
  ],
};
const VIEW: View = {
  pipeline: PIPELINE,
  source: 'file',
  hash: 'h1',
  valid: true,
  issues: [],
  lastValid: PIPELINE,
  template: 'default',
  startBlock: null,
};
const skill = (artifact: SkillRow['artifact'], name: string, source: SkillRow['source'], over: Partial<SkillRow> = {}): SkillRow => ({
  artifact,
  name,
  source,
  mode: null,
  path: null,
  contentHash: 'h',
  status: 'ok',
  error: null,
  modifiedAt: null,
  description: `${name} does things.`,
  writeScope: null,
  ...over,
});
const SKILLS = [
  skill('requirements', 'requirements', 'base'),
  skill('implementation', 'implementation', 'base', { description: 'Strict TDD.' }),
  skill('stage', 'design-story', 'base', { writeScope: 'none' }),
  skill('stage', 'security-scan', 'project', { description: 'Scans for vulnerabilities.', writeScope: 'none' }),
  skill('stage', 'test', 'base'),
];

async function renderEditor(handlers: ContractHandlers = {}, props: Partial<Parameters<typeof PipelineEditor>[0]> = {}) {
  const validate = vi.fn(async ({ pipeline }: { pipeline: typeof PIPELINE }) =>
    pipeline.stages.flatMap((s, i) =>
      s.name.trim() === '' ? [{ path: `stages[${i}].name`, message: `Stage "${s.id}" needs a name.` }] : [],
    ),
  );
  const save = vi.fn(async () => ({ ok: true as const, hash: 'h2' }));
  const createStage = vi.fn(async () => ({ ok: true as const, path: '.specforge/skills/lint/SKILL.md' }));
  let skills = SKILLS;
  const session = await fakeCore({
    'pipeline.get': async () => VIEW,
    'pipeline.validate': validate as never,
    'pipeline.save': save as never,
    'pipeline.preview': async () => ({ path: '.specforge/pipeline.yaml', before: 'version: 1\n', after: 'version: 1\nstages: []\n' }),
    'skills.list': async () => ({ skills, issues: [] }),
    'skills.get': async ({ name }) => ({
      artifact: 'stage',
      name,
      source: 'base',
      mode: null,
      base: '',
      effective: '',
      effectiveText: '',
      rules: [{ id: 'R-1', text: 'A rule', source: 'base', overridesBase: false }],
      requiredSections: [],
      requiredFields: [],
      dod: [
        { id: 'a', text: 'A' },
        { id: 'b', text: 'B' },
      ],
      checks: [],
      project: null,
      error: null,
    }),
    'skills.createStage': (async (input: { name: string }) => {
      skills = [...skills, skill('stage', input.name, 'project')];
      return createStage(input);
    }) as never,
    ...handlers,
  });
  const onOpenSkill = vi.fn();
  const onOpenStory = vi.fn();
  render(<PipelineEditor session={session} projectId="p1" onOpenSkill={onOpenSkill} onOpenStory={onOpenStory} {...props} />);
  await screen.findByRole('list', { name: 'Pipeline flow' });
  return { validate, save, createStage, onOpenSkill, onOpenStory };
}

/** US-174 AC-1: *Save* previews the file diff; the dialog's *Save* writes. */
async function saveWithPreview(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByRole('button', { name: 'Save…' }));
  const dialog = await screen.findByRole('dialog', { name: 'Save the pipeline' });
  await user.click(within(dialog).getByRole('button', { name: 'Save' }));
}

const flow = () => screen.getByRole('list', { name: 'Pipeline flow' });
const card = (name: RegExp) => within(flow()).getByRole('button', { name });
const panel = () => screen.getByRole('complementary', { name: /^Stage / });

describe('US-173 AC-1: the flow', () => {
  it('shows the fixed states muted, stage cards and arrows labelled with gate and skill; badges in the header', async () => {
    await renderEditor();
    const items = within(flow()).getAllByRole('listitem');
    expect(items.map((i) => i.textContent?.replace(/\s+/g, ' ').trim())).toEqual([
      'Backlog',
      'Ready',
      expect.stringMatching(/^You start it · design-story/),
      expect.stringMatching(/^1 Design design-story · base Read only/),
      expect.stringMatching(/^Automatic after success · implementation/),
      expect.stringMatching(/^2 Build implementation · base Code/),
      expect.stringMatching(/^Automatic after success · test/),
      expect.stringMatching(/^3 Test test · base Code/),
      expect.stringMatching(/^After the last stage/),
      'Review',
      'You approve',
      'Done',
    ]);
    expect(within(flow()).getAllByTitle('Fixed state')).toHaveLength(4);
    expect(screen.getByText('Design / Build / Test')).toBeInTheDocument();
    expect(await screen.findByText('Valid')).toBeInTheDocument();
  });

  it('selecting a stage card or an arrow opens the side panel', async () => {
    const user = userEvent.setup();
    await renderEditor();
    await user.click(card(/^2 Build/));
    expect(panel()).toHaveAccessibleName('Stage Build');
    expect(within(panel()).getByRole('textbox', { name: 'Name' })).toHaveValue('Build');
    await user.click(within(flow()).getByRole('button', { name: /^Transition into Test/ }));
    expect(panel()).toHaveAccessibleName('Stage Test');
    expect(within(panel()).getByRole('heading', { name: 'Transition into Test' })).toBeInTheDocument();
  });

  it('a project without a pipeline file explains the default', async () => {
    await renderEditor({ 'pipeline.get': async () => ({ ...VIEW, source: 'default', hash: null, pipeline: PIPELINE }) });
    expect(screen.getByText(/Using the default pipeline — no configuration needed/)).toBeInTheDocument();
  });
});

describe('US-173 AC-2: editing stages and transitions', () => {
  it('adds, renames and describes a stage, sets skill, gate, write scope and max duration, and saves', async () => {
    const user = userEvent.setup();
    const { save } = await renderEditor();
    await user.click(within(flow()).getByRole('button', { name: 'Add stage before Test' }));
    expect(panel()).toHaveAccessibleName('Stage New stage');
    const name = within(panel()).getByRole('textbox', { name: 'Name' });
    await user.clear(name);
    await user.type(name, 'Security review');
    await user.type(within(panel()).getByRole('textbox', { name: 'Description' }), 'Checks for vulnerabilities.');
    const skillSelect = within(panel()).getByRole('combobox', { name: 'Skill' });
    expect(
      within(skillSelect)
        .getAllByRole('option')
        .map((o) => o.textContent),
    ).toEqual(['design-story · base', 'implementation · base', 'security-scan · project', 'test · base']);
    await user.selectOptions(skillSelect, 'security-scan');
    expect(within(panel()).getByText('Scans for vulnerabilities.')).toBeInTheDocument();
    expect(await within(panel()).findByText('Rules 1 · DoD 2 · Checks 0')).toBeInTheDocument();
    expect(within(panel()).getByText('The skill suggests Read only')).toBeInTheDocument();
    await user.click(within(panel()).getByRole('radio', { name: 'Read only' }));
    await user.click(within(panel()).getByRole('radio', { name: 'You move it' }));
    await user.type(within(panel()).getByRole('spinbutton', { name: /Max duration/ }), '30');
    expect(card(/^3 Security review/)).toHaveTextContent('security-scan · project');

    await saveWithPreview(user);
    expect(save).toHaveBeenCalledWith({
      projectId: 'p1',
      expectedHash: 'h1',
      pipeline: {
        version: 1,
        stages: [
          PIPELINE.stages[0],
          PIPELINE.stages[1],
          {
            id: 'security-review',
            name: 'Security review',
            description: 'Checks for vulnerabilities.',
            skill: 'security-scan',
            gate: 'human',
            writeScope: 'none',
            maxDurationS: 1800,
          },
          PIPELINE.stages[2],
        ],
      },
    });
    expect(await screen.findByText('Pipeline saved.')).toHaveAttribute('role', 'status');
  });

  it('reorders with Alt+arrow keys (announced) and removes with Delete; Discard restores the saved pipeline', async () => {
    const user = userEvent.setup();
    await renderEditor();
    card(/^3 Test/).focus();
    await user.keyboard('{Alt>}{ArrowLeft}{/Alt}');
    expect(
      within(flow())
        .getAllByRole('button', { name: /^\d / })
        .map((b) => b.textContent?.match(/^\d (\w+)/)?.[1]),
    ).toEqual(['Design', 'Test', 'Build']);
    expect(card(/^2 Test/)).toHaveFocus();
    expect(screen.getByText('Test moved to position 2')).toBeInTheDocument();
    await user.keyboard('{Delete}');
    expect(within(flow()).queryByRole('button', { name: /^\d Test/ })).toBeNull();
    expect(screen.getByText('Test removed')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Discard changes' }));
    expect(card(/^3 Test/)).toBeInTheDocument();
  });

  it('Open skill and Create skill', async () => {
    const user = userEvent.setup();
    const { onOpenSkill, createStage } = await renderEditor();
    await user.click(card(/^1 Design/));
    await user.click(within(panel()).getByRole('button', { name: 'Open skill' }));
    expect(onOpenSkill).toHaveBeenCalledWith({ artifact: 'stage', name: 'design-story' });
    await user.click(within(panel()).getByRole('button', { name: 'Create skill…' }));
    await user.type(within(panel()).getByRole('textbox', { name: 'New skill name' }), 'lint');
    await user.click(within(panel()).getByRole('button', { name: 'Create' }));
    expect(createStage).toHaveBeenCalledWith({ projectId: 'p1', name: 'lint' });
    // Creating reloads the skill list first (slow under a parallel run).
    await vi.waitFor(() => expect(within(panel()).getByRole('combobox', { name: 'Skill' })).toHaveValue('lint'), { timeout: 5000 });
  });

  it('a refused save shows the reason', async () => {
    const user = userEvent.setup();
    await renderEditor({
      'pipeline.save': async () => ({
        ok: false as const,
        kind: 'in_flight' as const,
        message: 'Stories in flight use these stages: US-001 (removes Test).',
        stories: [{ storyId: 'US-001', removed: ['Test'], reordered: [] }],
      }),
    });
    card(/^3 Test/).focus();
    await user.keyboard('{Delete}');
    await saveWithPreview(user);
    expect(await screen.findByRole('alert')).toHaveTextContent('US-001 (removes Test)');
  });
});

describe('US-173 AC-3: live validation', () => {
  it('shows issues at the stage and field; Save is disabled while invalid or unchanged', async () => {
    const user = userEvent.setup();
    const { validate } = await renderEditor();
    expect(screen.getByRole('button', { name: 'Save…' })).toBeDisabled();
    await user.click(card(/^2 Build/));
    await user.clear(within(panel()).getByRole('textbox', { name: 'Name' }));
    expect(validate).toHaveBeenCalled();
    expect(await within(panel()).findByText('Stage "build" needs a name.')).toBeInTheDocument();
    expect(card(/^2 /)).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByText('1 problem')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Save…' })).toBeDisabled();
  });

  it('the first stage offers no automatic gate', async () => {
    const user = userEvent.setup();
    await renderEditor();
    await user.click(card(/^1 Design/));
    expect(within(panel()).getByRole('radio', { name: 'Automatic after success' })).toBeDisabled();
    expect(
      within(panel()).getByText('Only a person starts work on a story: the first stage is always started by you.'),
    ).toBeInTheDocument();
    await user.click(card(/^2 Build/));
    expect(within(panel()).getByRole('radio', { name: 'Automatic after success' })).toBeEnabled();
  });
});

describe('US-173 AC-1: external changes', () => {
  it('reloads on pipeline.changed while there are no unsaved edits', async () => {
    let view = VIEW;
    const core = await fakeCoreWithEvents({
      'pipeline.get': async () => view,
      'pipeline.validate': async () => [],
      'skills.list': async () => ({ skills: SKILLS, issues: [] }),
    });
    render(<PipelineEditor session={core.session} projectId="p1" />);
    await screen.findByRole('list', { name: 'Pipeline flow' });
    const renamed = { ...PIPELINE, stages: PIPELINE.stages.map((s) => (s.id === 'test' ? { ...s, name: 'Verify' } : s)) };
    view = { ...VIEW, pipeline: renamed, lastValid: renamed, hash: 'h3' };
    act(() => core.server.emit('pipeline.changed', { projectId: 'p1' }));
    expect(await within(flow()).findByRole('button', { name: /^3 Verify/ })).toBeInTheDocument();
  });
});

describe('US-174: save with diff preview, templates and refusals', () => {
  it('AC-1: Save shows the diff of .specforge/pipeline.yaml; Cancel writes nothing, Save writes', async () => {
    const user = userEvent.setup();
    const preview = vi.fn(async () => ({ path: '.specforge/pipeline.yaml', before: 'version: 1\n', after: 'version: 1\nstages: []\n' }));
    const { save } = await renderEditor({ 'pipeline.preview': preview as never });
    card(/^3 Test/).focus();
    await user.keyboard('{Delete}');
    await user.click(screen.getByRole('button', { name: 'Save…' }));
    const dialog = await screen.findByRole('dialog', { name: 'Save the pipeline' });
    expect(preview).toHaveBeenCalledWith({ projectId: 'p1', pipeline: { version: 1, stages: [PIPELINE.stages[0], PIPELINE.stages[1]] } });
    expect(within(dialog).getByText('.specforge/pipeline.yaml')).toBeInTheDocument();
    expect(await within(dialog).findByTestId('diff-view')).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    expect(save).not.toHaveBeenCalled();
    await saveWithPreview(user);
    expect(save).toHaveBeenCalledTimes(1);
    expect(await screen.findByText('Pipeline saved.')).toBeInTheDocument();
  });

  it('AC-1: a stale hash reports the conflict with Reload, which discards the edits and reads the file again', async () => {
    const user = userEvent.setup();
    let reads = 0;
    await renderEditor({
      'pipeline.get': async () => {
        reads++;
        return VIEW;
      },
      'pipeline.save': async () => ({
        ok: false as const,
        kind: 'conflict' as const,
        message: '.specforge/pipeline.yaml was changed on disk.',
      }),
    });
    card(/^3 Test/).focus();
    await user.keyboard('{Delete}');
    await saveWithPreview(user);
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('.specforge/pipeline.yaml was changed on disk.');
    const before = reads;
    await user.click(within(alert).getByRole('button', { name: 'Reload' }));
    expect(await within(flow()).findByRole('button', { name: /^3 Test/ })).toBeInTheDocument();
    expect(reads).toBe(before + 1);
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('AC-2: Templates offers Design / Build / Test and Classic; Reset to template applies one after a preview', async () => {
    const user = userEvent.setup();
    const preview = vi.fn(async () => ({ path: '.specforge/pipeline.yaml', before: 'version: 1\n', after: 'classic\n' }));
    const applyTemplate = vi.fn(async () => ({ ok: true as const, hash: 'h9' }));
    await renderEditor({ 'pipeline.preview': preview as never, 'pipeline.applyTemplate': applyTemplate as never });
    await user.click(screen.getByRole('button', { name: 'Templates' }));
    expect(screen.getByRole('menuitem', { name: /^Design \/ Build \/ Test/ })).toBeInTheDocument();
    await user.click(screen.getByRole('menuitem', { name: /^Classic/ }));
    const dialog = await screen.findByRole('dialog', { name: 'Reset to Classic (In Progress)' });
    expect(preview).toHaveBeenCalledWith({ projectId: 'p1', template: 'classic' });
    expect(applyTemplate).not.toHaveBeenCalled();
    await user.click(within(dialog).getByRole('button', { name: 'Reset to template' }));
    expect(applyTemplate).toHaveBeenCalledWith({ projectId: 'p1', template: 'classic', expectedHash: 'h1' });
    expect(await screen.findByText('Pipeline reset to Classic (In Progress).')).toBeInTheDocument();
  });

  it('AC-3: refusals list the stories in flight with links to them', async () => {
    const user = userEvent.setup();
    const { onOpenStory } = await renderEditor({
      'pipeline.save': async () => ({
        ok: false as const,
        kind: 'in_flight' as const,
        message: 'Stories in flight use these stages: US-001 (removes Test), US-002 (moves Build).',
        stories: [
          { storyId: 'US-001', removed: ['Test'], reordered: [] },
          { storyId: 'US-002', removed: [], reordered: ['Build'] },
        ],
      }),
      'pipeline.applyTemplate': async () => ({
        ok: false as const,
        kind: 'in_flight' as const,
        message: 'The template cannot be switched while stories are between Ready and Review: US-003.',
        stories: [{ storyId: 'US-003', removed: [], reordered: [] }],
      }),
    });
    card(/^3 Test/).focus();
    await user.keyboard('{Delete}');
    await saveWithPreview(user);
    const alert = await screen.findByRole('alert');
    const items = within(alert).getAllByRole('listitem');
    expect(items.map((i) => i.textContent)).toEqual(['US-001 — removes Test', 'US-002 — moves Build']);
    await user.click(within(alert).getByRole('button', { name: 'US-002' }));
    expect(onOpenStory).toHaveBeenCalledWith('US-002');

    await user.click(screen.getByRole('button', { name: 'Templates' }));
    await user.click(screen.getByRole('menuitem', { name: /^Classic/ }));
    await user.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Reset to template' }));
    const refused = await screen.findByRole('alert');
    expect(refused).toHaveTextContent('The template cannot be switched');
    await user.click(within(refused).getByRole('button', { name: 'US-003' }));
    expect(onOpenStory).toHaveBeenCalledWith('US-003');
  });
});
