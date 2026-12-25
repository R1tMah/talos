// No "use client": pure, so it's unit tested.

import { addDays, weekStart } from "../date";
import type { MetricPeriod } from "./PeriodMetrics";

export type PrepPeriodChoice = "week" | "month" | "custom";

/**
 * The period the summary reads, always explicit: this week (Monday to Sunday), this month (1st
 * to last day), or the range typed. A custom range typed backwards is read forwards, and a
 * missing end is the other end, so the summary never reads an empty or open-ended span.
 */
export function prepPeriod(choice: PrepPeriodChoice, today: string, custom?: { from: string; to: string }): MetricPeriod {
  if (choice === "week") {
    const from = weekStart(today);
    return { from, to: addDays(from, 6) };
  }
  if (choice === "month") {
    const from = `${today.slice(0, 8)}01`;
    const next = new Date(Date.UTC(Number(today.slice(0, 4)), Number(today.slice(5, 7)), 1));
    return { from, to: addDays(next.toISOString().slice(0, 10), -1) };
  }
  const a = custom?.from || custom?.to || today, b = custom?.to || custom?.from || today;
  return a <= b ? { from: a, to: b } : { from: b, to: a };
}
