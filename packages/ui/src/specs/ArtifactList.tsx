// SPDX-License-Identifier: Apache-2.0
// Specifications list grouped by artifact type with approval state (US-025 AC-2). US-190 (FR-164): supporting files are a
// collapsed group without approval badges.
import { EmptyState, StatusBadge } from '../components/index.js';
import type { QueryOutput } from '@specforge/ipc-contract';
import { useSpecLayout } from './spec-layout-context.js';

export type ArtifactGroups = QueryOutput<'artifacts.list'>;

export interface ArtifactListProps {
  groups: ArtifactGroups;
  selected: string | null;
  onSelect(path: string): void;
}

const fileName = (path: string): string => path.split('/').pop() ?? path;

export function ArtifactList({ groups, selected, onSelect }: ArtifactListProps) {
  const layout = useSpecLayout();
  if (groups.length === 0)
    return <EmptyState compact title="No specifications yet" description="Write the intent or generate requirements to get started." />;
  return (
    <nav aria-label="Specifications" className="artifact-list">
      {groups.map((group) => {
        const supporting = group.kind === 'supporting';
        const items = (
          <ul>
            {group.artifacts.map((a) => (
              <li key={a.path}>
                <button
                  className="artifact-item"
                  type="button"
                  title={layout.display(a.path)}
                  aria-current={a.path === selected ? 'true' : undefined}
                  onClick={() => onSelect(a.path)}
                >
                  {fileName(a.path)}
                </button>
                {!supporting && (
                  <>
                    {' '}
                    <StatusBadge status={a.approval} label={a.approval === 'approved' ? 'Approved' : 'Draft'} />
                  </>
                )}
                {a.invalid && <StatusBadge status="failed" label={`Invalid: ${a.invalid}`} />}
                {a.impacted && <StatusBadge status="impacted" label="Potentially impacted" />}
              </li>
            ))}
          </ul>
        );
        return (
          <div role="group" aria-label={group.label} key={group.kind}>
            {supporting ? (
              <details className="artifact-supporting" open={group.artifacts.some((a) => a.path === selected) || undefined}>
                <summary>
                  {group.label} ({group.artifacts.length})
                </summary>
                {items}
              </details>
            ) : (
              <>
                <h2>{group.label}</h2>
                {items}
              </>
            )}
          </div>
        );
      })}
    </nav>
  );
}
