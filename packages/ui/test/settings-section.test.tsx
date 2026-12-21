// SPDX-License-Identifier: Apache-2.0
// @vitest-environment happy-dom
// US-132 AC-1 / US-244 AC-2: a setup checklist link opens the settings at the item's section (its tab).
import { render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanupChecked } from './styled-controls.js';
import { SettingsArea } from '../src/settings/SettingsArea.js';
import { DEFAULT_EXEC_DEFAULTS } from '@specforge/domain';
import { closeFakeCores, fakeCore } from './fake-core.js';

afterEach(() => {
  cleanupChecked();
  closeFakeCores();
  vi.restoreAllMocks();
});

describe('US-132: settings opened at a section', () => {
  it('opens the tab of the requested section and reports it', async () => {
    const onSectionShown = vi.fn();
    const session = await fakeCore({
      'settings.get': async () => ({
        global: { env: [] },
        project: null,
        effective: { env: [] },
        exec: DEFAULT_EXEC_DEFAULTS,
        modelSuggestions: [],
      }),
    });
    render(<SettingsArea session={session} projectId={null} initialSection="execution" onSectionShown={onSectionShown} />);
    await waitFor(() => expect(screen.getByRole('tab', { name: 'Execution' })).toHaveAttribute('aria-selected', 'true'));
    expect(document.getElementById('settings-execution')).not.toBeNull();
    expect(onSectionShown).toHaveBeenCalled();
  });
});
