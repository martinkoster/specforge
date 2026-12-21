// SPDX-License-Identifier: Apache-2.0
// @vitest-environment happy-dom
// A part of the renderer that fails to load or render (a lazy chunk missing after a rebuild or update while SpecForge
// runs) shows an explanation instead of emptying the whole window.
import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { LoadBoundary } from '../src/components/index.js';
import { cleanupChecked } from './styled-controls.js';

afterEach(cleanupChecked);

function Boom({ error }: { error: Error }): never {
  throw error;
}

describe('LoadBoundary', () => {
  it('explains a missing chunk and offers Dismiss; the rest of the window stays', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const onDismiss = vi.fn();
    render(
      <main>
        <p>Board</p>
        <LoadBoundary onDismiss={onDismiss}>
          <Boom error={new TypeError('Failed to fetch dynamically imported module: file:///app/assets/FeatureWizard-x.js')} />
        </LoadBoundary>
      </main>,
    );
    const alert = screen.getByRole('alert');
    expect(alert).toHaveTextContent('This part of SpecForge could not be loaded');
    expect(alert).toHaveTextContent('SpecForge was rebuilt or updated while it was running. Restart SpecForge to continue.');
    expect(screen.getByText('Board')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Dismiss' }));
    expect(onDismiss).toHaveBeenCalled();
  });

  it('shows another error with its message; a new reset key renders the children again', () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const view = render(
      <LoadBoundary resetKey="intent">
        <Boom error={new Error('Cannot read properties of undefined')} />
      </LoadBoundary>,
    );
    expect(screen.getByRole('alert')).toHaveTextContent('Cannot read properties of undefined');
    expect(screen.queryByRole('button', { name: 'Dismiss' })).toBeNull();
    act(() =>
      view.rerender(
        <LoadBoundary resetKey="kanban">
          <p>Kanban</p>
        </LoadBoundary>,
      ),
    );
    expect(screen.getByText('Kanban')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).toBeNull();
  });
});
