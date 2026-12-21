// SPDX-License-Identifier: Apache-2.0
// Table context toolbar (US-231 AC-2/AC-3, FR-190, ui_design_concept.md §8.9): icon buttons with tooltips above the
// focused table — rows, columns, column alignment (pressed for the current one; Markdown aligns columns only) and
// deleting the table. Rendered by the editor plugin into its own React root.
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  BetweenHorizontalEnd,
  BetweenHorizontalStart,
  BetweenVerticalEnd,
  BetweenVerticalStart,
  Columns3,
  Rows3,
  Trash2,
  type LucideIcon,
} from 'lucide-react';
import { Icon, Tooltip } from '../components/index.js';

export type TableAction =
  'rowAbove' | 'rowBelow' | 'columnLeft' | 'columnRight' | 'deleteRow' | 'deleteColumn' | 'left' | 'center' | 'right' | 'deleteTable';

export const TABLE_ACTIONS: readonly { action: TableAction; label: string; icon: LucideIcon }[] = [
  { action: 'rowAbove', label: 'Insert row above', icon: BetweenHorizontalStart },
  { action: 'rowBelow', label: 'Insert row below', icon: BetweenHorizontalEnd },
  { action: 'columnLeft', label: 'Insert column left', icon: BetweenVerticalStart },
  { action: 'columnRight', label: 'Insert column right', icon: BetweenVerticalEnd },
  { action: 'deleteRow', label: 'Delete row', icon: Rows3 },
  { action: 'deleteColumn', label: 'Delete column', icon: Columns3 },
  { action: 'left', label: 'Align column left', icon: AlignLeft },
  { action: 'center', label: 'Align column centre', icon: AlignCenter },
  { action: 'right', label: 'Align column right', icon: AlignRight },
  { action: 'deleteTable', label: 'Delete table', icon: Trash2 },
];

export function TableToolbar({ alignment, onAction }: { alignment: string | null; onAction(action: TableAction): void }) {
  return (
    <>
      {TABLE_ACTIONS.map(({ action, label, icon }, i) => {
        const align = action === 'left' || action === 'center' || action === 'right';
        return (
          <span key={action} className="table-toolbar-item">
            {(i === 4 || i === 6 || i === 9) && <span className="format-separator" role="separator" />}
            <Tooltip content={label}>
              <button
                type="button"
                className="btn btn-ghost btn-sm btn-icon format-button table-toolbar-button"
                aria-label={label}
                {...(align ? { 'aria-pressed': (alignment ?? 'left') === action } : {})}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => onAction(action)}
              >
                <Icon icon={icon} />
              </button>
            </Tooltip>
          </span>
        );
      })}
    </>
  );
}
