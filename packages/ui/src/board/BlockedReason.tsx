// SPDX-License-Identifier: Apache-2.0
// US-189 (FR-164): a Blocked reason — one blocker line as text, several lines as a list, each as written.
import { blockedReasonLines } from '@specforge/domain';

export function BlockedReason({ reason, className }: { reason: string; className?: string }) {
  const lines = blockedReasonLines(reason);
  if (lines.length === 0) return null;
  if (lines.length === 1) return <p className={className}>{lines[0]}</p>;
  return (
    <ul className={['blocked-reasons', className].filter(Boolean).join(' ')} aria-label="Blocked reasons">
      {lines.map((line, i) => (
        <li key={i}>{line}</li>
      ))}
    </ul>
  );
}
