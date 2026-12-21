// SPDX-License-Identifier: Apache-2.0
// Test-only component gallery (US-070 AC-5): every control variant on one page for visual smoke and contrast checks.
// Rendered only in test mode (`?test=1#gallery`). D50 (US-225 AC-3, US-227 AC-3): every emphasised state of
// ui_design_concept.md §8.10; D52 (US-238 AC-4, US-239 AC-2): every box and pop-up as a static sample for corner checks.
// D53 (US-240 AC-5): area tabs with a disabled tab.
import { Bell, Check, Hand, MessageCircleQuestion } from 'lucide-react';
import { AreaTabs } from './AreaTabs.js';
import { Callout } from './Callout.js';
import { Icon } from './icons.js';
import { CountPill, Tag } from './Pill.js';
import { StatusBadge } from './StatusBadge.js';

const STATUSES = ['backlog', 'ready', 'running', 'review', 'done', 'awaiting_approval', 'failed', 'cancelled'];

export function ComponentGallery() {
  return (
    <div className="gallery">
      <h1>Component gallery</h1>
      <section aria-label="Buttons" className="gallery-row">
        <button type="button" className="btn btn-primary">
          Primary
        </button>
        <button type="button" className="btn btn-secondary">
          Secondary
        </button>
        <button type="button" className="btn btn-ghost">
          Ghost
        </button>
        <button type="button" className="btn btn-danger">
          Danger
        </button>
        <button type="button" className="btn btn-primary btn-sm">
          Small
        </button>
        <button type="button" className="btn btn-secondary btn-lg">
          Large
        </button>
        <button type="button" className="btn btn-primary" aria-busy="true">
          Saving
        </button>
        <button type="button" className="btn btn-secondary" disabled>
          Disabled
        </button>
      </section>
      <section aria-label="Fields" className="gallery-form">
        <label className="field">
          <span className="field-label">Project name</span>
          <input className="input" defaultValue="Task Manager" />
          <span className="field-hint">Shown in the project switcher.</span>
        </label>
        <label className="field">
          <span className="field-label">Branch pattern</span>
          <input className="input" aria-invalid="true" defaultValue="feature/{" />
          <span className="field-error">The pattern is not valid.</span>
        </label>
        <label className="field">
          <span className="field-label">Model</span>
          <select className="select" defaultValue="default">
            <option value="default">Default</option>
          </select>
        </label>
        <label className="field">
          <span className="field-label">Instructions</span>
          <textarea className="textarea" defaultValue="Use strict TDD." />
        </label>
        <label className="checkbox">
          <input type="checkbox" defaultChecked /> Initialise Git repository
        </label>
        <label className="radio">
          <input type="radio" name="gallery-radio" defaultChecked /> Option
        </label>
        <label className="switch">
          <input type="checkbox" role="switch" defaultChecked /> Notifications
        </label>
      </section>
      <section aria-label="Badges" className="gallery-row">
        {STATUSES.map((s) => (
          <StatusBadge key={s} status={s} />
        ))}
        <CountPill count={3} label="pending decisions" />
        <Tag colour={0}>Authentication</Tag>
        <Tag>Neutral</Tag>
      </section>
      <section aria-label="Emphasis" className="gallery-stack">
        <section aria-label="Waiting for you" className="focus-zone">
          <h2 className="focus-zone-title">Waiting for you</h2>
          <ul className="focus-chips">
            <li>
              <button type="button" className="btn btn-secondary btn-sm focus-chip">
                2 questions waiting
              </button>
            </li>
            <li>
              <button type="button" className="btn btn-secondary btn-sm focus-chip">
                1 pending decision
              </button>
            </li>
          </ul>
        </section>
        <div className="gallery-row">
          <button type="button" className="btn btn-ghost btn-sm pending-decisions">
            <Icon icon={Bell} />
            <span className="pill">3</span>
            <span className="visually-hidden"> pending decisions</span>
          </button>
          <button type="button" className="btn btn-attention btn-sm">
            <Icon icon={MessageCircleQuestion} />
            Awaiting answer · 2
          </button>
        </div>
        <div className="phase-stepper">
          <nav aria-label="Gallery phases">
            <button type="button" className="phase-step phase-done">
              <Icon icon={Check} />
              Intent
            </button>
            <button type="button" className="phase-step phase-current" aria-current="step">
              Requirements
            </button>
            <button type="button" className="phase-step">
              Design
            </button>
          </nav>
        </div>
        <div role="tablist" aria-label="Gallery tabs" className="tabs">
          <button type="button" role="tab" className="tab" aria-selected="true">
            Details
          </button>
          <button type="button" role="tab" className="tab" aria-selected="false">
            Activity
          </button>
        </div>
        <AreaTabs
          label="Gallery area tabs"
          idPrefix="gallery-area"
          selected="requirements"
          onSelect={() => undefined}
          tabs={[
            { id: 'requirements', label: 'Requirements', count: 4, draft: true },
            { id: 'design', label: 'Design', count: 5 },
            { id: 'tests', label: 'Test concepts', disabledReason: 'No test concepts yet' },
          ]}
        >
          <p className="hint">Requirements files</p>
        </AreaTabs>
        <div className="gallery-row gallery-board">
          <section aria-label="Gallery column with stories" className="column">
            <h2>
              Backlog <span className="count pill">2</span>
              <span className="column-gate" role="img" aria-label="Human gate">
                <Icon icon={Hand} />
              </span>
            </h2>
            <article aria-label="Open story" className="card card-open">
              <span className="card-title">Selected story</span>
            </article>
          </section>
          <section aria-label="Gallery empty column" className="column column-allowed">
            <h2>
              Ready <span className="count pill pill-neutral">0</span>
            </h2>
          </section>
        </div>
      </section>
      <section aria-label="Boxes and pop-ups" className="gallery-stack gallery-boxes">
        <div className="gallery-row">
          <section aria-label="Gallery column" className="column">
            <article aria-label="Gallery card" className="card">
              <span className="card-title">Card</span>
            </article>
          </section>
          <div className="dialog" aria-label="Gallery dialog">
            <p className="dialog-title">Dialog</p>
          </div>
          <div className="drawer" aria-label="Gallery drawer">
            <p className="drawer-title">Drawer</p>
          </div>
          <div className="menu" aria-label="Gallery menu">
            <span className="menu-item">Menu item</span>
          </div>
          <span className="tooltip">Tooltip</span>
          <div className="toast">Toast</div>
          <div className="graph-canvas gallery-graph">
            <div className="react-flow">
              <div className="react-flow__node react-flow__node-default">Node</div>
            </div>
          </div>
          <span className="stage-dot" aria-label="Status dot" role="img" />
        </div>
      </section>
      <section aria-label="Callouts" className="gallery-stack">
        <Callout tone="info" title="Information">
          Specification runs write only into the target folder.
        </Callout>
        <Callout tone="success" title="Approved">
          The requirements are approved.
        </Callout>
        <Callout tone="warning" title="No Git repository" action={{ label: 'Initialise Git', onClick: () => undefined }}>
          Runs are not isolated.
        </Callout>
        <Callout tone="danger" title="Run failed">
          The agent exited with code 1.
        </Callout>
      </section>
    </div>
  );
}
