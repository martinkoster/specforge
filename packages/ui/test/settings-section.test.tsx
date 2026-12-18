// SPDX-License-Identifier: Apache-2.0
// @vitest-environment happy-dom
// US-132 AC-1: a setup checklist link opens the settings at the item's section (e.g. Skills, Approval rules).
import { render, waitFor } from '@testing-library/react';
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
  it('scrolls to the requested section once it is rendered and reports it', async () => {
    const scrolled: string[] = [];
    vi.spyOn(HTMLElement.prototype, 'scrollIntoView').mockImplementation(function (this: HTMLElement) {
      scrolled.push(this.id);
    });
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
    await waitFor(() => expect(scrolled).toContain('settings-execution'));
    expect(onSectionShown).toHaveBeenCalled();
  });
});
