// SPDX-License-Identifier: Apache-2.0
// @vitest-environment happy-dom
// US-155 AC-4: Settings → Skills lists the stage skills and creates a new one from a template (FR-140, FR-152).
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import type { CommandInput, QueryOutput } from '@specforge/ipc-contract';
import { cleanupChecked } from './styled-controls.js';
import { SkillsSettings } from '../src/settings/SkillsSettings.js';
import { closeFakeCores, fakeCoreWithEvents } from './fake-core.js';

// The rendered editor loads lazily; loading it up front keeps it from finishing after the environment is torn down.
beforeAll(async () => {
  await import('../src/markdown/milkdown.js');
}, 60_000);

afterEach(() => {
  cleanupChecked();
  closeFakeCores();
});

type Row = QueryOutput<'skills.list'>['skills'][number];
type Detail = QueryOutput<'skills.get'>;

const row = (artifact: Row['artifact'], name: string, patch: Partial<Row> = {}): Row => ({
  artifact,
  name,
  source: 'base',
  mode: null,
  path: null,
  contentHash: 'abc',
  status: 'ok',
  error: null,
  modifiedAt: null,
  ...patch,
});

const FORM = {
  mode: 'replace' as const,
  requiredSections: [],
  requiredFields: [],
  dod: [],
  checks: [],
  rules: [],
  body: '# security-scan',
};

function backend() {
  const rows: Row[] = [row('stories', 'stories'), row('stage', 'design-story'), row('stage', 'test')];
  const created = vi.fn();
  const gets = vi.fn();
  const handlers = {
    'skills.list': async () => ({ skills: [...rows], issues: [] }),
    'skills.get': async ({ artifact, name }: CommandInput<'skills.get'>): Promise<Detail> => {
      gets({ artifact, name });
      const r = rows.find((x) => x.artifact === artifact && (artifact !== 'stage' || x.name === name))!;
      return {
        artifact,
        name: r.name,
        source: r.source,
        mode: r.mode,
        base: r.source === 'base' ? `Base ${r.name}.` : '',
        effective: `Effective ${r.name}.`,
        effectiveText: `Effective ${r.name}.`,
        rules: [],
        requiredSections: [],
        requiredFields: [],
        dod: [],
        checks: [],
        project: r.path ? { path: r.path, hash: 'h1', content: '---', form: FORM } : null,
        error: null,
      };
    },
    'skills.createStage': async ({ name }: CommandInput<'skills.createStage'>) => {
      created(name);
      if (name !== 'security-scan') return { ok: false as const, error: 'Use lower-case letters.' };
      const path = `.specforge/skills/${name}/SKILL.md`;
      rows.push(row('stage', name, { source: 'project', mode: 'replace', path }));
      return { ok: true as const, path };
    },
  };
  return { handlers, created, gets };
}

describe('US-155 AC-4: stage skills in Settings → Skills', () => {
  it('lists the stage skills in their own table and opens one by name', async () => {
    const { handlers, gets } = backend();
    const core = await fakeCoreWithEvents(handlers);
    render(<SkillsSettings session={core.session} projectId="p1" />);
    const stages = await screen.findByRole('table', { name: 'Stage skills' });
    expect(
      within(stages)
        .getAllByRole('button')
        .map((b) => b.textContent),
    ).toEqual(['design-story', 'test']);
    expect(within(screen.getByRole('table', { name: 'Skills' })).queryByText('design-story')).toBeNull();
    await userEvent.click(within(stages).getByRole('button', { name: 'test' }));
    await waitFor(() => expect(gets).toHaveBeenLastCalledWith({ artifact: 'stage', name: 'test' }));
    expect(await screen.findByRole('heading', { name: /test stage skill/ })).toBeTruthy();
  });

  it('US-173 AC-2: Open skill from the pipeline editor opens the requested skill', async () => {
    const { handlers, gets } = backend();
    const core = await fakeCoreWithEvents(handlers);
    const { rerender } = render(<SkillsSettings session={core.session} projectId="p1" />);
    await screen.findByRole('table', { name: 'Stage skills' });
    rerender(<SkillsSettings session={core.session} projectId="p1" openRequest={{ artifact: 'stage', name: 'test', key: 1 }} />);
    await waitFor(() => expect(gets).toHaveBeenLastCalledWith({ artifact: 'stage', name: 'test' }));
    expect(await screen.findByRole('heading', { name: /test stage skill/ })).toBeTruthy();
  });

  it('creates a stage skill from a template and opens its editor; errors are shown', async () => {
    const { handlers, created } = backend();
    const core = await fakeCoreWithEvents(handlers);
    render(<SkillsSettings session={core.session} projectId="p1" />);
    await userEvent.click(await screen.findByRole('button', { name: 'Create stage skill' }));
    const dialog = screen.getByRole('dialog', { name: 'Create stage skill' });
    const input = within(dialog).getByRole('textbox', { name: 'Name' });
    await userEvent.type(input, 'Bad Name');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Create' }));
    expect(await within(dialog).findByRole('alert')).toHaveTextContent('Use lower-case letters.');
    await userEvent.clear(input);
    await userEvent.type(input, 'security-scan{Enter}');
    await waitFor(() => expect(created).toHaveBeenLastCalledWith('security-scan'));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Create stage skill' })).toBeNull());
    const stages = screen.getByRole('table', { name: 'Stage skills' });
    expect(await within(stages).findByRole('button', { name: 'security-scan' })).toBeTruthy();
    expect(await screen.findByRole('tab', { name: 'Project skill', selected: true })).toBeTruthy();
  });
});
