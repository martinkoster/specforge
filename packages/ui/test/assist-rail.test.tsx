// SPDX-License-Identifier: Apache-2.0
// @vitest-environment happy-dom
// US-243 (D53, FR-196): the assistance panel collapses to a rail with icons and counts; the state is per user.
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { SpecificationsArea } from '../src/specs/SpecificationsArea.js';
import { IntentArea } from '../src/intent/IntentArea.js';
import { closeFakeCores, fakeCoreWithEvents } from './fake-core.js';
import { cleanupChecked } from './styled-controls.js';

vi.setConfig({ testTimeout: 60_000 });
beforeAll(async () => {
  await import('../src/markdown/milkdown.js');
});
beforeEach(() => {
  localStorage.clear();
  Element.prototype.scrollIntoView = vi.fn();
});
afterEach(() => {
  cleanupChecked();
  closeFakeCores();
});

const FR = 'spec/02_requirements/fr.md';
const finding = {
  id: 'f1',
  artifactPath: FR,
  elementId: 'FR-001',
  severity: 'major' as const,
  category: 'clarity',
  explanation: 'Vague.',
  suggestedFix: 'Be precise.',
  state: 'open' as const,
  dismissReason: null,
  fixRunId: null,
};

async function specs() {
  const { session, server } = await fakeCoreWithEvents({
    'artifacts.list': async () => [
      { kind: 'requirements', label: 'Requirements', artifacts: [{ path: FR, approval: 'draft', invalid: null }] },
    ],
    'trace.issues': async () => [],
    'artifact.read': async () => ({ content: '# FR\n\n### FR-001: Login\n\n### FR-002: Logout\n', hash: 'h1' }),
    'quality.findings': async () => [finding],
    'specs.openReview': async () => null,
    'decisions.list': async () => [],
    'trace.get': async ({ target }) =>
      ({ node: { kind: 'element', id: target.id, label: '', path: FR, exists: true }, upstream: [], downstream: [], issues: [] }) as never,
  } as never);
  render(<SpecificationsArea session={session} projectId="p1" />);
  return { session, server };
}

describe('US-243: collapsible assistance panel', () => {
  it('AC-1: collapsed by default to a rail with icons, tooltips and counts; the panel stays mounted (counts keep working)', async () => {
    await specs();
    const rail = await screen.findByRole('navigation', { name: 'Assistance' });
    const quality = await within(rail).findByRole('button', { name: 'Quality check (1)' });
    expect(quality).toHaveClass('btn-icon');
    expect(within(rail).getByRole('button', { name: 'Refine with AI' })).toBeInTheDocument();
    expect(within(rail).getByRole('button', { name: 'Trace (2)' })).toBeInTheDocument();
    expect(document.querySelector('.assist-panel')).toHaveAttribute('hidden');
    expect(document.querySelector('.specifications-layout')).not.toHaveClass('assist-open');
  });

  it('AC-2: the header toggle and each rail icon open the panel at its section', async () => {
    await specs();
    const rail = await screen.findByRole('navigation', { name: 'Assistance' });
    fireEvent.click(await within(rail).findByRole('button', { name: 'Trace (2)' }));
    const panel = screen.getByRole('complementary', { name: 'Assistance' });
    expect(panel).not.toHaveAttribute('hidden');
    await waitFor(() => expect(Element.prototype.scrollIntoView).toHaveBeenCalled());
    const target = (Element.prototype.scrollIntoView as ReturnType<typeof vi.fn>).mock.contexts.at(-1) as Element;
    expect(target.getAttribute('data-assist')).toBe('trace');
    expect(screen.queryByRole('navigation', { name: 'Assistance' })).toBeNull();
    const toggle = screen.getByRole('button', { name: 'Hide assistance' });
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    fireEvent.click(toggle);
    expect(screen.getByRole('button', { name: 'Show assistance' })).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(within(panel.parentElement!).getByRole('button', { name: 'Refine with AI' }));
    await waitFor(() =>
      expect(
        ((Element.prototype.scrollIntoView as ReturnType<typeof vi.fn>).mock.contexts.at(-1) as Element).getAttribute('data-assist'),
      ).toBe('refine'),
    );
    expect(document.querySelector('.specifications-layout')).toHaveClass('assist-open');
  });

  it('AC-3: the state is remembered per user across projects and restarts', async () => {
    await specs();
    fireEvent.click(await screen.findByRole('button', { name: 'Show assistance' }));
    expect(localStorage.getItem('specforge.assistPanel')).toBe('open');
    cleanupChecked();
    closeFakeCores();
    await specs();
    expect(await screen.findByRole('button', { name: 'Hide assistance' })).toBeInTheDocument();
  });

  it('AC-4: quality results for the open file open the panel at the quality section', async () => {
    const { server } = await specs();
    await screen.findByRole('navigation', { name: 'Assistance' });
    await act(async () => {
      server.emit('quality.checked', { projectId: 'p1', path: FR, runId: 'r1' });
    });
    await waitFor(() => expect(screen.getByRole('complementary', { name: 'Assistance' })).not.toHaveAttribute('hidden'));
  });

  it('AC-1 in the Intent area: the same rail and toggle', async () => {
    const { session } = await fakeCoreWithEvents({
      'artifact.read': async () => ({ content: '---\nkind: intent\napproval: draft\n---\n# Intent\n', hash: 'h1' }),
      'artifacts.list': async () => [
        { kind: 'intent', label: 'Intent', artifacts: [{ path: 'spec/01_intent/intent.md', approval: 'draft', invalid: null }] },
      ],
      'clarify.current': async () => null,
      'quality.findings': async () => [],
      'workshop.current': async () => null,
    } as never);
    render(<IntentArea session={session} projectId="p1" />);
    const rail = await screen.findByRole('navigation', { name: 'Assistance' });
    expect(within(rail).getByRole('button', { name: 'Clarify with AI' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Show assistance' }));
    expect(screen.getByRole('complementary', { name: 'Assistance' })).not.toHaveAttribute('hidden');
    expect(document.querySelector('.intent-layout')).toHaveClass('assist-open');
  });
});
