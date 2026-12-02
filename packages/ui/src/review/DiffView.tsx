// SPDX-License-Identifier: Apache-2.0
// Read-only diff of one file (US-057 AC-2). US-147 (NFR-036): the CodeMirror implementation (DiffViewEditor) is its own
// chunk, loaded when the first diff is shown; until then an empty diff frame keeps the layout.
import { Suspense, lazy } from 'react';

import type { DiffViewProps } from './DiffViewEditor.js';

export type { DiffViewProps };

const Editor = lazy(() => import('./DiffViewEditor.js').then((m) => ({ default: m.DiffViewEditor })));

export function DiffView(props: DiffViewProps) {
  return (
    <Suspense fallback={<div className={`diff-view diff-view-${props.mode}`} data-testid="diff-view" aria-busy="true" />}>
      <Editor {...props} />
    </Suspense>
  );
}
