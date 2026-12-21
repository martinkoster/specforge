// SPDX-License-Identifier: Apache-2.0
// The story drawer's *Details* tab (US-204, US-205, US-206; FR-176, FR-177, ui_design_concept.md §8.8): properties as a
// definition list, each section rendered under its own heading, inline section editing for Backlog/Ready stories and the
// read-only explanation for the other columns.
import { Pencil } from 'lucide-react';
import { useEffect, useRef, type KeyboardEvent, type ReactNode } from 'react';
import type { QueryOutput } from '@specforge/ipc-contract';
import { Callout, Icon, Skeleton, StatusBadge } from '../components/index.js';
import { MarkdownDocumentEditor, type MarkdownDocumentController } from '../markdown/MarkdownDocumentEditor.js';
import { MarkdownPreview } from '../specs/MarkdownPreview.js';

export type StoryDetails = QueryOutput<'stories.details'>;
type StoryDecision = NonNullable<StoryDetails['decisions']>[number];

/** US-252: where a decision opens (its file and heading line). */
export interface DecisionTarget {
  id: string;
  path: string;
  line: number | null;
  type: 'adr' | 'decision';
}

/** US-252 AC-2/AC-3: chips *ID · status · via X*; proposed decisions are marked; a chip opens the decision. */
function Decisions({ decisions, onOpen }: { decisions: StoryDecision[]; onOpen?: (target: DecisionTarget) => void }) {
  return (
    <section aria-label="Decisions" className="story-decisions">
      <h3 className="story-section-title">Decisions</h3>
      <ul className="decision-chips">
        {decisions.map((d) => {
          const text = `${d.id} · ${d.status}${d.via ? ` · via ${d.via}` : ''}`;
          return (
            <li key={d.id}>
              <button
                type="button"
                className={`decision-chip${d.status === 'proposed' ? ' decision-chip-proposed' : ''}`}
                aria-label={`Open ${d.id}: ${d.title} (${d.status}${d.via ? `, via ${d.via}` : ''})`}
                title={d.title}
                disabled={!onOpen}
                onClick={() => onOpen?.({ id: d.id, path: d.path, line: d.line, type: d.kind === 'adr' ? 'adr' : 'decision' })}
              >
                {text}
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** The open inline editor: a section (or `title`) with the text being edited. */
export interface SectionEdit {
  id: string;
  text: string;
  original: string;
}

export interface StoryDetailsTabProps {
  details: StoryDetails | null;
  error: string | null;
  edit: SectionEdit | null;
  onEdit(edit: SectionEdit | null): void;
  /** `text`: the editor's latest text (edits it had not reported yet included). */
  onSave(text?: string): void;
  saving: boolean;
  /** Opens the story file in the Specifications area (unreadable file, US-204 AC-5). */
  onOpenArtifact?(): void;
  /** Review: opens the review's corrections (US-206 AC-2). */
  onRequestCorrections?(): void;
  /** Done: the rework flow pre-filled with the story (US-206 AC-3). */
  onCreateRework?(): void;
  /** Opens another story (split links, US-210 AC-3). */
  onOpenStory?(storyId: string): void;
  /** US-252: opens a decision (ADR / intent decision) at its heading. */
  onOpenElement?(target: DecisionTarget): void;
  /** AI review findings (US-208) above the sections. */
  findings?: ReactNode;
  /** A section outlined for a moment (finding location, US-208 AC-2). */
  outlined?: string | null;
  /** A section's `⋯` menu (Refine with AI…, US-207 AC-1). */
  sectionActions?(section: { id: string; heading: string }): ReactNode;
  /** The Blocked marker and the dependency editor (Backlog). */
  blocked?: ReactNode;
  dependencies?: ReactNode;
}

const PROPERTY_LABELS: Array<[keyof StoryDetails['properties'], string]> = [
  ['size', 'Size'],
  ['epic', 'Epic'],
  ['requirements', 'Requirements'],
  ['design', 'Design'],
  ['dependsOn', 'Depends on'],
  ['related', 'Related'],
];

function Properties({ details, onOpenStory }: { details: StoryDetails; onOpenStory?: (id: string) => void }) {
  const rows = PROPERTY_LABELS.flatMap(([key, label]) => {
    const value = details.properties[key];
    const text = Array.isArray(value) ? value.join(', ') : value;
    return text ? [{ label, text }] : [];
  });
  const link = (id: string) =>
    onOpenStory ? (
      <button key={id} type="button" className="btn btn-ghost btn-sm story-link" onClick={() => onOpenStory(id)}>
        {id}
      </button>
    ) : (
      <span key={id}>{id}</span>
    );
  return (
    <dl className="story-properties">
      <dt>Approval</dt>
      <dd>
        <StatusBadge status={details.approval} label={details.approval === 'approved' ? 'Approved' : 'Draft'} />
      </dd>
      {rows.map((r) => (
        <div key={r.label} className="story-property">
          <dt>{r.label}</dt>
          <dd>{r.text}</dd>
        </div>
      ))}
      {details.splitFrom && (
        <div className="story-property">
          <dt>Split from</dt>
          <dd>{link(details.splitFrom)}</dd>
        </div>
      )}
      {details.supersededBy.length > 0 && (
        <div className="story-property">
          <dt>Split into</dt>
          <dd>{details.supersededBy.map(link)}</dd>
        </div>
      )}
    </dl>
  );
}

/** The read-only explanation of a story the drawer cannot edit (US-206 AC-2/AC-3). */
function ReadOnly({
  details,
  onRequestCorrections,
  onCreateRework,
}: Pick<StoryDetailsTabProps, 'onRequestCorrections' | 'onCreateRework'> & { details: StoryDetails }) {
  if (details.editable === null) return null;
  return (
    <Callout tone="info" title="Read-only">
      <p>{details.editable}</p>
      {details.status === 'review' && onRequestCorrections && (
        <button className="btn btn-secondary btn-sm" type="button" onClick={onRequestCorrections}>
          Request corrections
        </button>
      )}
      {details.status === 'done' && details.supersededBy.length === 0 && onCreateRework && (
        <button className="btn btn-secondary btn-sm" type="button" onClick={onCreateRework}>
          Create rework story
        </button>
      )}
    </Callout>
  );
}

/** The inline editor of a section: rendered by default with the *Source* tab (D49), Save (Ctrl/Cmd+Enter) and Cancel. */
export function SectionEditor({
  edit,
  label,
  onEdit,
  onSave,
  saving,
  path = null,
}: {
  edit: SectionEdit;
  label: string;
  /** The story file (images and the toolbar's ID prefixes, D51). */
  path?: string | null;
  onEdit(edit: SectionEdit | null): void;
  onSave(text?: string): void;
  saving: boolean;
}) {
  // Milkdown reports edits after a short debounce: a save takes the editor's latest text (Ctrl/Cmd+Enter right after typing).
  const controller = useRef<MarkdownDocumentController>(null);
  const save = () => onSave(controller.current?.flush());
  const onKeyDownCapture = (e: KeyboardEvent) => {
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
      e.preventDefault();
      e.stopPropagation();
      save();
    }
  };
  return (
    <div className="section-editor" onKeyDownCapture={onKeyDownCapture}>
      <MarkdownDocumentEditor
        value={edit.text}
        label={label}
        controller={controller}
        toolbar="section"
        kind="story"
        path={path}
        onChange={(text) => onEdit({ ...edit, text })}
        status={
          <>
            <button className="btn btn-primary btn-sm" type="button" disabled={saving} onClick={save} title="Save (Ctrl+Enter)">
              Save
            </button>
            <button className="btn btn-secondary btn-sm" type="button" onClick={() => onEdit(null)} title="Cancel (Esc)">
              Cancel
            </button>
          </>
        }
      />
    </div>
  );
}

export function StoryDetailsTab(props: StoryDetailsTabProps) {
  const { details, error, edit, onEdit, onSave, saving, findings, outlined, onOpenArtifact } = props;
  const outlinedRef = useRef<HTMLElement | null>(null);
  useEffect(() => {
    outlinedRef.current?.scrollIntoView?.({ block: 'nearest' });
  }, [outlined]);
  if (error || details?.readError) {
    // The Blocked marker and the dependencies come from the board, not the file: they stay available.
    return (
      <div className="story-details">
        <Callout tone="danger" title="The story file cannot be read">
          <p>{error ?? details?.readError}</p>
          {onOpenArtifact && (
            <button className="btn btn-secondary btn-sm" type="button" onClick={onOpenArtifact}>
              Open in Specifications
            </button>
          )}
        </Callout>
        {props.blocked}
        {props.dependencies}
      </div>
    );
  }
  if (!details) return <Skeleton lines={6} label="Loading the story" />;
  const editable = details.editable === null;
  return (
    <div className="story-details">
      <Properties details={details} {...(props.onOpenStory ? { onOpenStory: props.onOpenStory } : {})} />
      {props.blocked}
      {details.decisions && details.decisions.length > 0 && (
        <Decisions decisions={details.decisions} {...(props.onOpenElement ? { onOpen: props.onOpenElement } : {})} />
      )}
      <ReadOnly
        details={details}
        {...(props.onRequestCorrections ? { onRequestCorrections: props.onRequestCorrections } : {})}
        {...(props.onCreateRework ? { onCreateRework: props.onCreateRework } : {})}
      />
      {findings}
      {details.sections.map((section) => {
        const heading = section.heading || 'Introduction';
        const open = edit?.id === section.id;
        const dirty = open && edit.text !== edit.original;
        const Heading = section.level <= 2 ? 'h3' : 'h4';
        return (
          <section
            key={section.id}
            ref={outlined === section.id ? outlinedRef : undefined}
            className={`story-section${outlined === section.id ? ' story-section-outlined' : ''}`}
            aria-label={heading}
            data-section={section.id}
          >
            <div className="story-section-head">
              {section.heading ? <Heading className="story-section-title">{section.heading}</Heading> : null}
              {dirty && <span className="unsaved-dot" role="img" aria-label="Unsaved changes" title="Unsaved changes" />}
              {!open && edit === null && props.sectionActions && <span className="section-more">{props.sectionActions(section)}</span>}
              {editable && !open && (
                <button
                  className="btn btn-ghost btn-sm btn-icon section-edit"
                  type="button"
                  aria-label={`Edit ${heading}`}
                  title={`Edit ${heading}`}
                  disabled={edit !== null}
                  onClick={() => onEdit({ id: section.id, text: section.body, original: section.body })}
                >
                  <Icon icon={Pencil} />
                </button>
              )}
            </div>
            {open ? (
              <SectionEditor edit={edit} label={`Edit ${heading}`} onEdit={onEdit} onSave={onSave} saving={saving} path={details.path} />
            ) : (
              <MarkdownPreview markdown={section.body} documentPath={details.path} />
            )}
          </section>
        );
      })}
      {props.dependencies}
    </div>
  );
}
