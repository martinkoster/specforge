// SPDX-License-Identifier: Apache-2.0

/** Architectural layer of this package (ADR-003). */
export const LAYER = 'agent-mock' as const;

export * from './mock-adapter.js';
export * from './dod-report.js';
export * from './decision-report.js';
export * from './split-report.js';
