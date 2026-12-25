// No "use client": pure, so it's unit tested.

import { addDays, weekStart } from "../date";
import type { MetricPeriod } from "../prep/PeriodMetrics";

/** A named period around `today`, both ends included: this week (Monday to Sunday) or this calendar month. */
export function periodFor(choice: "week" | "month", today: string): MetricPeriod {
  if (choice === "week") {
    const from = weekStart(today);
    return { from, to: addDays(from, 6) };
  }
  const [y, m] = today.split("-").map(Number);
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const mm = String(m).padStart(2, "0");
  return { from: `${y}-${mm}-01`, to: `${y}-${mm}-${String(last).padStart(2, "0")}` };
}
