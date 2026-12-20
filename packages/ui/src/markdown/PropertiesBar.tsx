// SPDX-License-Identifier: Apache-2.0
// Properties bar (US-218, FR-186, ui_design_concept.md §8.9): the front matter of a document in the rendered view as
// read-only badges and chips; it is edited only in the source view.
import { parseDocument } from 'yaml';
import { StatusBadge } from '../components/index.js';
import { splitFrontMatter } from './block-splice.js';

export interface PropertyField {
  key: string;
  values: string[];
}

export interface FrontMatterProperties {
  status: string | null;
  approval: string | null;
  /** Shown in the bar, in this order. */
  fields: PropertyField[];
  /** Other keys, behind *More*. */
  more: PropertyField[];
  /** The front matter is not valid YAML. */
  invalid?: true;
}

const MAIN_KEYS = ['size', 'epic', 'feature', 'requirements', 'design', 'depends_on', 'related_to', 'reworks', 'stage'];
const BADGE_KEYS = ['status', 'approval'];
/** Values that name a specification element or artifact (open it on click). */
const ELEMENT_ID = /^(?:FR|NFR|CON|UC|BP|UF|ADR|EP|US|FI|TC|D)-?\d+$/;

/** Values of a front-matter entry as text: scalars, lists of scalars and lists of `{id: …}` objects. */
function valuesOf(value: unknown): string[] {
  if (value === null || value === undefined || value === '') return [];
  if (Array.isArray(value)) return value.flatMap(valuesOf);
  if (typeof value === 'object') {
    const id = (value as { id?: unknown }).id;
    return id !== undefined ? [String(id)] : [JSON.stringify(value)];
  }
  return [String(value)];
}

/** The properties of a file's front matter, or null when it has none. */
export function frontMatterProperties(file: string): FrontMatterProperties | null {
  const { frontMatter } = splitFrontMatter(file);
  if (!frontMatter) return null;
  const yaml = frontMatter.replace(/^---\r?\n/, '').replace(/\r?\n---[ \t]*(?:\r?\n)?$/, '');
  const doc = parseDocument(yaml);
  const data = doc.errors.length === 0 ? (doc.toJS() as unknown) : null;
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    return { status: null, approval: null, fields: [], more: [], invalid: true };
  }
  const entries = Object.entries(data as Record<string, unknown>);
  const field = (key: string): PropertyField => ({ key, values: valuesOf((data as Record<string, unknown>)[key]) });
  return {
    status: valuesOf((data as Record<string, unknown>).status)[0] ?? null,
    approval: valuesOf((data as Record<string, unknown>).approval)[0] ?? null,
    fields: MAIN_KEYS.filter((k) => k in data).map(field),
    more: entries.filter(([k]) => !MAIN_KEYS.includes(k) && !BADGE_KEYS.includes(k)).map(([k]) => field(k)),
  };
}

export interface PropertiesBarProps {
  properties: FrontMatterProperties;
  /** Opens an element or artifact named by a chip (trace navigation). */
  onOpenElement?(id: string): void;
  onEditInSource(): void;
}

const label = (key: string) => key.replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase());

function Chips({ field, onOpenElement }: { field: PropertyField; onOpenElement?: (id: string) => void }) {
  return (
    <span className="property">
      <span className="property-key">{label(field.key)}</span>
      {field.values.map((v) =>
        onOpenElement && ELEMENT_ID.test(v) ? (
          <button key={v} type="button" className="property-chip property-link" onClick={() => onOpenElement(v)}>
            {v}
          </button>
        ) : (
          <span key={v} className="property-chip">
            {v}
          </span>
        ),
      )}
    </span>
  );
}

export function PropertiesBar({ properties, onOpenElement, onEditInSource }: PropertiesBarProps) {
  return (
    <div role="group" aria-label="Properties" className="properties-bar">
      {properties.invalid && <span className="property-key">Front matter is not valid YAML</span>}
      {properties.status && <StatusBadge status={properties.status} />}
      {properties.approval && <StatusBadge status={properties.approval} />}
      {properties.fields.map((f) => (
        <Chips key={f.key} field={f} {...(onOpenElement ? { onOpenElement } : {})} />
      ))}
      {properties.more.length > 0 && (
        <details className="properties-more">
          <summary className="properties-more-toggle">More</summary>
          {properties.more.map((f) => (
            <Chips key={f.key} field={f} {...(onOpenElement ? { onOpenElement } : {})} />
          ))}
        </details>
      )}
      <button type="button" className="btn btn-ghost btn-sm properties-edit" onClick={onEditInSource}>
        Edit in Source
      </button>
    </div>
  );
}
