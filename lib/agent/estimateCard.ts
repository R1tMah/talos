import type { ChatCard } from "./cards";
import type { Resolved } from "./tools/Resolved";

/** Builds the mandatory confirmation card for a proposed food estimate. */
export function estimateCard(resolved: Resolved, proposalId: string): ChatCard {
  return {
    kind: "estimate",
    name: String(resolved.description),
    date: String(resolved.date),
    caloriesLow: Number(resolved.calories_low),
    caloriesHigh: Number(resolved.calories_high),
    proteinLow: Number(resolved.protein_low),
    proteinHigh: Number(resolved.protein_high),
    ...(typeof resolved.price === "number" ? { price: resolved.price } : {}),
    proposalId,
  };
}
