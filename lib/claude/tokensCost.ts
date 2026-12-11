import { PRICES } from "./PRICES";

export interface Tokens {
  input_tokens: number;
  output_tokens: number;
  cache_creation_input_tokens: number;
  cache_read_input_tokens: number;
}

/**
 * Dollars for these tokens of one model, at the long-prompt rate when `long` (the call's prompt
 * was over the model's longAbove). Cache writes are 1.25x and cache reads 0.1x the input rate.
 * Null for a model with no listed price.
 */
export function tokensCost(model: string, long: boolean, t: Tokens): number | null {
  const p = PRICES[model];
  if (!p) return null;
  const rate = long && p.long ? p.long : p;
  return (
    (t.input_tokens * rate.input +
      t.cache_creation_input_tokens * rate.input * 1.25 +
      t.cache_read_input_tokens * rate.input * 0.1 +
      t.output_tokens * rate.output) /
    1_000_000
  );
}
