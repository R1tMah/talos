// No "use client": pure, so it's unit tested.

import { addDays, weekStart } from "../date";
import { recruitingCycleOf } from "../recruiting/cycles/recruitingCycleOf";
import type { MetricPeriod } from "./PeriodMetrics";

/** "cycle" is this recruiting cycle; "cycle:2025" the one starting July 1, 2025. */
export type MetricPeriodChoice = "week" | "month" | "pick" | "cycle" | `cycle:${number}`;

/**
 * The period a summary reads, always explicit: this week (Monday to Sunday), this month (1st to
 * last day), or the dates picked. Picked dates typed backwards are read forwards, and a missing
 * end is the other end, so a summary never reads an empty or open-ended span. A recruiting cycle
 * is July 1 to June 30 (recruitingCycleOf). Callbacks and
 * Preparation both use this, so the same choice counts the same days on both screens.
 */
export function metricPeriod(choice: MetricPeriodChoice, today: string, picked?: { from: string; to: string }): MetricPeriod {
  if (choice === "week") {
    const from = weekStart(today);
    return { from, to: addDays(from, 6) };
  }
  if (choice === "cycle" || choice.startsWith("cycle:")) {
    const { from, to } = recruitingCycleOf(choice === "cycle" ? today : `${choice.slice(6)}-07-01`);
    return { from, to };
  }
  if (choice === "month") {
    const from = `${today.slice(0, 8)}01`;
    const next = new Date(Date.UTC(Number(today.slice(0, 4)), Number(today.slice(5, 7)), 1));
    return { from, to: addDays(next.toISOString().slice(0, 10), -1) };
  }
  const a = picked?.from || picked?.to || today, b = picked?.to || picked?.from || today;
  return a <= b ? { from: a, to: b } : { from: b, to: a };
}
