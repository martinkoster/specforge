// SPDX-License-Identifier: Apache-2.0
// Renderer-side session with the core over the IPC contract; survives core restarts (US-005 AC-3, US-022).
import { connectClient, type CommandOutput, type ContractClient, type PortLike } from '@specforge/ipc-contract';

export type CoreStatus = 'connecting' | 'connected' | 'reconnecting' | 'failed' | 'stopped';

export interface CoreSessionOptions {
  handshakeTimeoutMs?: number;
}

const notConnected = () => Promise.reject(new Error('The SpecForge core is not connected.'));

/** Stand-in client while no core is connected. */
const DISCONNECTED: ContractClient = {
  command: notConnected,
  query: notConnected,
  subscribe: () => () => undefined,
};

export class CoreSession {
  private current: ContractClient | undefined;
  private status: CoreStatus = 'connecting';
  private readonly listeners = new Set<(status: CoreStatus) => void>();
  /** Message of the last failed handshake, shown to the user. */
  lastError: string | undefined;

  constructor(private readonly options: CoreSessionOptions = {}) {}

  get currentStatus(): CoreStatus {
    return this.status;
  }

  onStatus(listener: (status: CoreStatus) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  /** Connects through a (new) core port; each core restart delivers a fresh port. */
  async attach(port: PortLike): Promise<void> {
    this.current = undefined;
    try {
      const timeout = this.options.handshakeTimeoutMs;
      this.current = await connectClient(port, timeout === undefined ? {} : { timeoutMs: timeout });
      this.lastError = undefined;
      this.setStatus('connected');
    } catch (e) {
      this.lastError = e instanceof Error ? e.message : String(e);
      this.setStatus('failed');
    }
  }

  setStatus(status: CoreStatus): void {
    if (status !== 'connected') this.current = undefined;
    if (status === this.status && status !== 'connected') return;
    this.status = status;
    for (const listener of this.listeners) listener(status);
  }

  /**
   * The client while the link is up, else undefined. Effects that subscribe use it: the link drops before React
   * re-renders with the new status, so an effect may run once more with a stale "connected" status.
   */
  connectedClient(): ContractClient | undefined {
    return this.current;
  }

  /**
   * The client. While the link is down it returns one whose calls reject with "not connected" and whose subscriptions
   * do nothing: it never throws synchronously, so effects that still run with a stale "connected" status (the link
   * drops before React re-renders) fall into their callers' error handling instead of crashing the renderer.
   */
  client(): ContractClient {
    return this.current ?? DISCONNECTED;
  }

  ping(): Promise<CommandOutput<'system.ping'>> {
    try {
      return this.client().command('system.ping', { nonce: Math.random().toString(36).slice(2) });
    } catch (e) {
      return Promise.reject(e as Error);
    }
  }
}
