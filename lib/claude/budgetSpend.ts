import type { Budget } from "./Budget";
import { PRICES } from "./PRICES";
import { tokensCost } from "./tokensCost";

/**
 * Dollars spent today and this month. A model with no listed price is counted at the dearest
 * listed one, so a model added without a price can't slip past the cap.
 */
export function budgetSpend(b: Pick<Budget, "usage">): { today: number; month: number; calls: number } {
  let today = 0;
  let month = 0;
  let calls = 0;
  for (const u of b.usage) {
    const cost = tokensCost(u.model, u.long, u) ?? Math.max(...Object.keys(PRICES).map((m) => tokensCost(m, u.long, u) ?? 0));
    month += cost;
    if (u.today) today += cost;
    calls += u.calls;
  }
  return { today, month, calls };
}
