// SPDX-License-Identifier: Apache-2.0
// @vitest-environment happy-dom
// US-173 AC-1: Settings → Pipeline — its own section (after Skills) that a link can open (`initialSection: 'pipeline'`).
import { render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_EXEC_DEFAULTS } from '@specforge/domain';
import { cleanupChecked } from './styled-controls.js';
import { closeFakeCores, fakeCore } from './fake-core.js';
import { SettingsArea } from '../src/settings/SettingsArea.js';

afterEach(() => {
  cleanupChecked();
  closeFakeCores();
  vi.restoreAllMocks();
});

const PIPELINE = { version: 1, stages: [{ id: 'build', name: 'Build', skill: 'implementation', gate: 'human', writeScope: 'code' }] };

describe('US-173 AC-1: the Pipeline section of the settings', () => {
  it('is listed after Skills and opened by initialSection "pipeline"', async () => {
    const scrolled: string[] = [];
    vi.spyOn(HTMLElement.prototype, 'scrollIntoView').mockImplementation(function (this: HTMLElement) {
      scrolled.push(this.id);
    });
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
    });
    render(<SettingsArea session={session} projectId="p1" initialSection="pipeline" />);
    const nav = await screen.findByRole('navigation', { name: 'Settings sections' });
    const labels = within(nav)
      .getAllByRole('button')
      .map((b) => b.textContent);
    expect(labels.indexOf('Pipeline')).toBe(labels.indexOf('Skills') + 1);
    expect(await screen.findByRole('region', { name: 'Pipeline' })).toBeInTheDocument();
    await waitFor(() => expect(scrolled).toContain('settings-pipeline'));
  });
});
