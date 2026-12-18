// SPDX-License-Identifier: Apache-2.0
// Right drawer (US-071 AC-4, ui_design_concept.md §4.1): a non-modal Radix Dialog — the page behind stays usable; slides
// in (motion tokens, none with reduced motion), closes with Esc or Close, focus returns to the element that opened it.
import * as RadixDialog from '@radix-ui/react-dialog';
import type { ReactNode, Ref } from 'react';
import { useReturnFocus } from './focus.js';

export interface DrawerProps {
  title: ReactNode;
  /** Accessible name when it differs from the visible title. */
  label?: string;
  children?: ReactNode;
  onClose(): void;
  className?: string;
  /** Buttons before *Close* in the header (story drawer: AI menu, Maximize). */
  headerActions?: ReactNode;
  /** Esc before the drawer closes: `event.preventDefault()` keeps it open (US-206, US-212). */
  onEscapeKeyDown?(event: KeyboardEvent): void;
  /** *Close* clicked: replaces closing (a guard decides); without it the drawer closes. */
  onCloseClick?(): void;
  contentRef?: Ref<HTMLDivElement>;
  /** Content before the header (the story drawer's resize handle). */
  edge?: ReactNode;
}

export function Drawer({
  title,
  label,
  children,
  onClose,
  className,
  headerActions,
  onEscapeKeyDown,
  onCloseClick,
  contentRef,
  edge,
}: DrawerProps) {
  useReturnFocus();
  return (
    <RadixDialog.Root
      open
      modal={false}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <RadixDialog.Portal>
        <RadixDialog.Content
          ref={contentRef}
          className={className ? `drawer ${className}` : 'drawer'}
          aria-describedby={undefined}
          {...(label ? { 'aria-label': label, 'aria-labelledby': undefined } : {})}
          // Clicking the board or another card keeps the drawer; it closes with Esc or Close.
          onInteractOutside={(event) => event.preventDefault()}
          {...(onEscapeKeyDown ? { onEscapeKeyDown } : {})}
        >
          {edge}
          <header className="drawer-header">
            <RadixDialog.Title className="drawer-title">{title}</RadixDialog.Title>
            {headerActions}
            {onCloseClick ? (
              <button className="btn btn-ghost btn-sm" type="button" onClick={onCloseClick}>
                Close
              </button>
            ) : (
              <RadixDialog.Close className="btn btn-ghost btn-sm">Close</RadixDialog.Close>
            )}
          </header>
          <div className="drawer-body">{children}</div>
        </RadixDialog.Content>
      </RadixDialog.Portal>
    </RadixDialog.Root>
  );
}
