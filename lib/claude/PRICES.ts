// Anthropic first-party prices, $ per million tokens (checked 2026-10-23). Update here when they
// change: Settings > API usage, Settings > People and the spending cap (lib/claude/callClaude.ts)
// all price from this. Prompts over `longAbove` input tokens are billed at the `long` rates.
export const PRICES: Record<string, { input: number; output: number; longAbove?: number; long?: { input: number; output: number } }> = {
  "claude-haiku-5-5": { input: 0.1, output: 0.5, longAbove: 100_000, long: { input: 0.5, output: 2.5 } },
  // Learning's Architect (lib/learning/architect.ts).
  "claude-sonnet-5-5": { input: 2, output: 10 },
  // Behavioral mocks, when Opus is picked for a role in Settings.
  "claude-opus-5-5": { input: 4, output: 20 },
};
