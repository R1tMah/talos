import type { Budget } from "./Budget";
import { budgetSpend } from "./budgetSpend";

/**
 * Which cap the user has reached, or null. The month comes first: when both are reached,
 * tomorrow's reset wouldn't help. The owner is never capped.
 */
export function overCap(b: Budget): "day" | "month" | null {
  if (b.owner) return null;
  const spent = budgetSpend(b);
  if (b.monthly_cap != null && spent.month >= b.monthly_cap) return "month";
  if (b.daily_cap != null && spent.today >= b.daily_cap) return "day";
  return null;
}
