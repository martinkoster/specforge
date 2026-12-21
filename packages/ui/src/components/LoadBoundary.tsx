// SPDX-License-Identifier: Apache-2.0
// Error boundary for the renderer's parts: an area, a dialog or the whole app. Without one, a lazy chunk that cannot be
// loaded (SpecForge rebuilt or updated while it runs: the chunk names changed) or a render error empties the window.
import { Component, type ReactNode } from 'react';
import { Callout } from './Callout.js';

export interface LoadBoundaryProps {
  children: ReactNode;
  /** A new key renders the children again (e.g. the active area). */
  resetKey?: string;
  /** Offered as *Dismiss* (a dialog): closes the part that failed, so the user can go on. */
  onDismiss?: () => void;
}

interface State {
  error: Error | null;
  resetKey: string | undefined;
}

const CHUNK_ERROR = /dynamically imported module|Importing a module script failed|error loading dynamically imported|Loading chunk/i;

/** Whether the error is a lazy chunk that could not be loaded. */
export function isChunkLoadError(error: Error): boolean {
  return CHUNK_ERROR.test(error.message);
}

export class LoadBoundary extends Component<LoadBoundaryProps, State> {
  override state: State = { error: null, resetKey: this.props.resetKey };

  static getDerivedStateFromError(error: unknown): Partial<State> {
    return { error: error instanceof Error ? error : new Error(String(error)) };
  }

  static getDerivedStateFromProps(props: LoadBoundaryProps, state: State): Partial<State> | null {
    return props.resetKey !== state.resetKey ? { error: null, resetKey: props.resetKey } : null;
  }

  private readonly dismiss = () => {
    this.setState({ error: null });
    this.props.onDismiss?.();
  };

  override render(): ReactNode {
    const { error } = this.state;
    if (!error) return this.props.children;
    const { onDismiss } = this.props;
    return (
      <Callout
        tone="danger"
        className="load-boundary"
        title="This part of SpecForge could not be loaded"
        {...(onDismiss ? { action: { label: 'Dismiss', onClick: this.dismiss } } : {})}
      >
        {isChunkLoadError(error)
          ? 'SpecForge was rebuilt or updated while it was running. Restart SpecForge to continue.'
          : `${error.message} — restart SpecForge if this part stays unavailable.`}
      </Callout>
    );
  }
}
