// SPDX-License-Identifier: Apache-2.0
// @vitest-environment happy-dom
// US-244 (D53, FR-197): Settings as tabs — one section at a time, deep links open a tab, the fragment follows the tab,
// unsaved editors ask before another tab opens.
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_EXEC_DEFAULTS } from '@specforge/domain';
import { cleanupChecked } from './styled-controls.js';
import { closeFakeCores, fakeCore } from './fake-core.js';
import { SettingsArea } from '../src/settings/SettingsArea.js';

beforeEach(() => window.history.replaceState(null, '', '#'));
afterEach(() => {
  cleanupChecked();
  closeFakeCores();
  vi.restoreAllMocks();
});

const PIPELINE = { version: 1, stages: [{ id: 'build', name: 'Build', skill: 'implementation', gate: 'human', writeScope: 'code' }] };

async function settings(props: Partial<Parameters<typeof SettingsArea>[0]> = {}) {
  const session = await fakeCore({
    'settings.get': async () => ({
      global: { env: [] },
      project: null,
      effective: { env: [] },
      exec: DEFAULT_EXEC_DEFAULTS,
      modelSuggestions: [],
    }),
    'rules.effective': async () => [],
    'skills.list': async () => ({ skills: [], issues: [] }),
    'pipeline.get': async () => ({
      pipeline: PIPELINE,
      source: 'file' as const,
      hash: 'h',
      valid: true,
      issues: [],
      lastValid: PIPELINE,
      template: 'custom' as const,
      startBlock: null,
    }),
    'pipeline.validate': async () => ({ issues: [] }),
  } as never);
  render(<SettingsArea session={session} projectId="p1" {...props} />);
  return session;
}

describe('US-244: Settings as tabs', () => {
  it('AC-1: the sections are tabs and only one is visible; the section navigation is gone', async () => {
    await settings();
    const tabs = await screen.findByRole('tablist', { name: 'Settings sections' });
    expect(
      within(tabs)
        .getAllByRole('tab')
        .map((t) => t.childNodes[0]!.textContent),
    ).toEqual(['Environment', 'Agent', 'Project', 'Specification mapping', 'Skills', 'Pipeline', 'Execution', 'Approval rules']);
    expect(screen.queryByRole('navigation', { name: 'Settings sections' })).toBeNull();
    expect(document.getElementById('settings-environment')).not.toBeNull();
    expect(document.getElementById('settings-execution')).toBeNull();
    fireEvent.click(within(tabs).getByRole('tab', { name: 'Execution' }));
    expect(document.getElementById('settings-execution')).not.toBeNull();
    expect(document.getElementById('settings-environment')).toBeNull();
  });

  it('AC-2: deep links open the tab (initialSection and the fragment); a tab updates the fragment', async () => {
    window.history.replaceState(null, '', '#settings-rules');
    await settings();
    await waitFor(() => expect(screen.getByRole('tab', { name: 'Approval rules' })).toHaveAttribute('aria-selected', 'true'));
    fireEvent.click(screen.getByRole('tab', { name: 'Skills' }));
    expect(window.location.hash).toBe('#settings-skills');
    cleanupChecked();
    closeFakeCores();
    await settings({ initialSection: 'pipeline' });
    await waitFor(() => expect(screen.getByRole('tab', { name: 'Pipeline' })).toHaveAttribute('aria-selected', 'true'));
    expect(await screen.findByRole('region', { name: 'Pipeline' })).toBeInTheDocument();
  });

  it('AC-3: a section with unsaved changes asks before another tab opens', async () => {
    await settings({ initialSection: 'pipeline' });
    const region = await screen.findByRole('region', { name: 'Pipeline' });
    await userEvent.click(await within(region).findByRole('button', { name: /^1 Build/ }));
    const field = within(screen.getByRole('complementary', { name: /^Stage / })).getByRole('textbox', { name: 'Name' });
    await userEvent.type(field, 'X');
    fireEvent.click(screen.getByRole('tab', { name: 'Skills' }));
    const dialog = await screen.findByRole('alertdialog', { name: 'Discard changes?' });
    await userEvent.click(within(dialog).getByRole('button', { name: 'Keep editing' }));
    expect(screen.getByRole('tab', { name: 'Pipeline' })).toHaveAttribute('aria-selected', 'true');
    fireEvent.click(screen.getByRole('tab', { name: 'Skills' }));
    await userEvent.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Discard' }));
    expect(screen.getByRole('tab', { name: 'Skills' })).toHaveAttribute('aria-selected', 'true');
  });
});
