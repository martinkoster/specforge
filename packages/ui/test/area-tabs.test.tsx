// SPDX-License-Identifier: Apache-2.0
// @vitest-environment happy-dom
// US-240: shared area tabs (WAI-ARIA tabs with automatic activation) and the remembered selection.
import { act, fireEvent, render, renderHook, screen } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AreaTabs, useRememberedTab, type AreaTab } from '../src/components/AreaTabs.js';
import { ComponentGallery } from '../src/components/ComponentGallery.js';
import { cleanupChecked } from './styled-controls.js';

afterEach(cleanupChecked);
beforeEach(() => localStorage.clear());

const TABS: AreaTab[] = [
  { id: 'req', label: 'Requirements', count: 4, draft: true },
  { id: 'design', label: 'Design', count: 2 },
  { id: 'tests', label: 'Test concepts', disabledReason: 'No test concepts yet' },
  { id: 'decisions', label: 'Decisions', count: 12 },
];

function Harness({ onSelect = () => undefined }: { onSelect?: (id: string) => void }) {
  const [selected, setSelected] = useState('req');
  return (
    <AreaTabs
      label="Specification types"
      idPrefix="spec"
      tabs={TABS}
      selected={selected}
      onSelect={(id) => {
        onSelect(id);
        setSelected(id);
      }}
    >
      <p>Panel of {selected}</p>
    </AreaTabs>
  );
}

describe('US-240 AreaTabs', () => {
  it('AC-1: renders a tablist with tabs and one lazily mounted panel labelled by the active tab', () => {
    render(<Harness />);
    const list = screen.getByRole('tablist', { name: 'Specification types' });
    expect(list).toHaveClass('tabs');
    const tab = screen.getByRole('tab', { name: 'Requirements' });
    expect(tab).toHaveClass('tab');
    expect(tab).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('tab', { name: 'Design' })).toHaveAttribute('aria-selected', 'false');
    const panel = screen.getByRole('tabpanel');
    expect(tab).toHaveAttribute('aria-controls', panel.id);
    expect(panel).toHaveAttribute('aria-labelledby', tab.id);
    expect(panel).toHaveTextContent('Panel of req');
    expect(screen.queryByText('Panel of design')).toBeNull();
    fireEvent.click(screen.getByRole('tab', { name: 'Design' }));
    expect(screen.getByRole('tabpanel')).toHaveTextContent('Panel of design');
    expect(screen.getByRole('tabpanel')).toHaveAttribute('aria-labelledby', screen.getByRole('tab', { name: 'Design' }).id);
  });

  it('AC-2: arrows, Home and End move and activate; a disabled-looking tab is focusable but does not activate', () => {
    const onSelect = vi.fn();
    render(<Harness onSelect={onSelect} />);
    const req = screen.getByRole('tab', { name: 'Requirements' });
    expect(req).toHaveAttribute('tabindex', '0');
    expect(screen.getByRole('tab', { name: 'Design' })).toHaveAttribute('tabindex', '-1');
    req.focus();
    fireEvent.keyDown(req, { key: 'ArrowRight' });
    const design = screen.getByRole('tab', { name: 'Design' });
    expect(design).toHaveFocus();
    expect(onSelect).toHaveBeenLastCalledWith('design');
    fireEvent.keyDown(design, { key: 'ArrowRight' });
    const tests = screen.getByRole('tab', { name: 'Test concepts' });
    expect(tests).toHaveFocus();
    expect(tests).toHaveAttribute('aria-disabled', 'true');
    expect(onSelect).toHaveBeenCalledTimes(1);
    fireEvent.click(tests);
    expect(onSelect).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('tabpanel')).toHaveTextContent('Panel of design');
    fireEvent.keyDown(tests, { key: 'End' });
    expect(screen.getByRole('tab', { name: 'Decisions' })).toHaveFocus();
    expect(onSelect).toHaveBeenLastCalledWith('decisions');
    fireEvent.keyDown(screen.getByRole('tab', { name: 'Decisions' }), { key: 'ArrowRight' });
    expect(req).toHaveFocus();
    fireEvent.keyDown(req, { key: 'ArrowLeft' });
    expect(screen.getByRole('tab', { name: 'Decisions' })).toHaveFocus();
    fireEvent.keyDown(screen.getByRole('tab', { name: 'Decisions' }), { key: 'Home' });
    expect(req).toHaveFocus();
    expect(onSelect).toHaveBeenLastCalledWith('req');
    // The reason is the tab's description (and its tooltip).
    expect(tests).toHaveAttribute('aria-description', expect.stringContaining('No test concepts yet'));
  });

  it('AC-3: count pill and draft marker; the active tab is scrolled into view', () => {
    const scroll = vi.fn();
    Element.prototype.scrollIntoView = scroll;
    render(<Harness />);
    const req = screen.getByRole('tab', { name: 'Requirements' });
    expect(req.querySelector('.tab-pill')).toHaveTextContent('4');
    expect(req.querySelector('.tab-draft-dot')).not.toBeNull();
    expect(req).toHaveAttribute('aria-description', '4 files, drafts');
    expect(screen.getByRole('tab', { name: 'Design' }).querySelector('.tab-draft-dot')).toBeNull();
    fireEvent.click(screen.getByRole('tab', { name: 'Design' }));
    expect(scroll).toHaveBeenCalledWith({ block: 'nearest', inline: 'nearest' });
    expect(screen.getByRole('tablist')).toHaveClass('area-tabs');
  });

  it('AC-4: useRememberedTab stores the selection and falls back for unknown values', () => {
    const valid = ['req', 'design'];
    const first = renderHook(() => useRememberedTab('specforge.test.tab', 'req', valid));
    expect(first.result.current[0]).toBe('req');
    act(() => first.result.current[1]('design'));
    expect(first.result.current[0]).toBe('design');
    expect(localStorage.getItem('specforge.test.tab')).toBe('design');
    first.unmount();
    expect(renderHook(() => useRememberedTab('specforge.test.tab', 'req', valid)).result.current[0]).toBe('design');
    localStorage.setItem('specforge.test.tab', 'gone');
    expect(renderHook(() => useRememberedTab('specforge.test.tab', 'req', valid)).result.current[0]).toBe('req');
  });

  it('AC-2: an empty tab is greyed out with its reason but activates', () => {
    const onSelect = vi.fn();
    render(
      <AreaTabs
        label="Types"
        idPrefix="t"
        tabs={[
          { id: 'a', label: 'A' },
          { id: 'b', label: 'B', emptyReason: 'No B yet' },
        ]}
        selected="a"
        onSelect={onSelect}
      />,
    );
    const b = screen.getByRole('tab', { name: 'B' });
    expect(b).toHaveClass('area-tab-muted');
    expect(b).not.toHaveAttribute('aria-disabled');
    expect(b).toHaveAttribute('aria-description', 'No B yet');
    fireEvent.click(b);
    expect(onSelect).toHaveBeenCalledWith('b');
  });

  it('AC-5: the gallery shows AreaTabs with a disabled tab', () => {
    render(<ComponentGallery />);
    const list = screen.getByRole('tablist', { name: 'Gallery area tabs' });
    expect(list).toHaveClass('area-tabs');
    expect(screen.getAllByRole('tab').some((t) => t.getAttribute('aria-disabled') === 'true')).toBe(true);
  });
});
