// SPDX-License-Identifier: Apache-2.0
// Overlap warning (US-107, FR-070): other active or unmerged stories change the same files; *Add dependency* adds a
// related or blocking dependency on the other story (normal validation applies).
import { useState } from 'react';

export interface Overlap {
  storyId: string;
  files: string[];
}

export type AddOverlapDependency = (
  to: string,
  type: 'related' | 'blocking',
  rationale: string,
) => Promise<{ ok: true } | { ok: false; reason: string }>;

export interface OverlapWarningProps {
  storyId: string;
  overlaps: readonly Overlap[];
  onAddDependency?: AddOverlapDependency;
}

function OverlapItem({ storyId, overlap, onAddDependency }: { storyId: string; overlap: Overlap; onAddDependency?: AddOverlapDependency }) {
  const [type, setType] = useState<'related' | 'blocking'>('related');
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);
  const add = async () => {
    const rationale = `Overlap: both change ${overlap.files.join(', ')}`;
    try {
      const outcome = await onAddDependency!(overlap.storyId, type, rationale);
      setResult(outcome.ok ? { ok: true, text: `Dependency on ${overlap.storyId} added.` } : { ok: false, text: outcome.reason });
    } catch (e) {
      setResult({ ok: false, text: e instanceof Error ? e.message : String(e) });
    }
  };
  return (
    <li>
      <strong>Overlap</strong> with {overlap.storyId}: {overlap.files.join(', ')}
      {onAddDependency && !result?.ok && (
        <span className="overlap-actions">
          <select
            className="select"
            aria-label={`Dependency type for ${storyId} and ${overlap.storyId}`}
            value={type}
            onChange={(e) => setType(e.target.value as 'related' | 'blocking')}
          >
            <option value="related">related to</option>
            <option value="blocking">depends on</option>
          </select>
          <button
            className="btn btn-secondary btn-sm"
            type="button"
            aria-label={`Add dependency on ${overlap.storyId}`}
            onClick={() => void add()}
          >
            Add dependency
          </button>
        </span>
      )}
      {result && <span role={result.ok ? 'status' : 'alert'}> {result.text}</span>}
    </li>
  );
}

export function OverlapWarning({ storyId, overlaps, onAddDependency }: OverlapWarningProps) {
  if (overlaps.length === 0) return null;
  return (
    <ul className="card-notice card-overlap" aria-label={`Overlaps of ${storyId}`}>
      {overlaps.map((o) => (
        <OverlapItem key={o.storyId} storyId={storyId} overlap={o} {...(onAddDependency ? { onAddDependency } : {})} />
      ))}
    </ul>
  );
}
