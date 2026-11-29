// SPDX-License-Identifier: Apache-2.0
// Usage and model display (US-108, US-109): values as reported by the agent runtime, "n/a" when none were reported.

export interface UsageValue {
  inputTokens?: number;
  outputTokens?: number;
  costUsd?: number;
}

const tokens = (n: number) => n.toLocaleString('en-US');

/** "$0.42 · 1,000 in / 100 out tokens", or "n/a". */
export function formatUsage(usage: UsageValue | null | undefined): string {
  if (!usage) return 'n/a';
  const parts: string[] = [];
  if (usage.costUsd !== undefined) parts.push(formatCost(usage.costUsd));
  if (usage.inputTokens !== undefined || usage.outputTokens !== undefined) {
    parts.push(`${tokens(usage.inputTokens ?? 0)} in / ${tokens(usage.outputTokens ?? 0)} out tokens`);
  }
  return parts.length > 0 ? parts.join(' · ') : 'n/a';
}

export function formatCost(costUsd: number): string {
  return `$${costUsd.toFixed(2)}`;
}

/** "claude-opus-5-5 via Amazon Bedrock", "claude-opus-5-5", "via Amazon Bedrock" or "n/a". */
export function formatModel(model: string | null | undefined, provider: string | null | undefined): string {
  if (model && provider) return `${model} via ${provider}`;
  return model ?? (provider ? `via ${provider}` : 'n/a');
}
