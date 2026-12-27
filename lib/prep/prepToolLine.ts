// No "use client": pure, so it's unit tested.

import { fmtDay } from "../date";
import type { PrepToolSummary } from "./PrepToolSummary";

const n = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`;

/**
 * One section's summary on Preparation, in the words of its old Home card: counts, never a
 * judgment, and nothing logged reads as that, not as no effort.
 */
export function prepToolLine(s: PrepToolSummary): string {
  if (s.tool === "leetcode") {
    const week = s.week ? `${n(s.week, "problem", "problems")} this week · ${n(s.days, "day", "days")}` : "Nothing logged this week";
    return s.redo ? `${week} · ${s.redo} to redo` : week;
  }
  if (s.tool === "behavioral") return s.total ? `${n(s.total, "round", "rounds")} · last ${fmtDay(s.last!)}` : "No rounds yet";
  if (!s.total) return "No mocks yet";
  return `${n(s.week, "mock", "mocks")} this week · ${s.total} in all · last ${fmtDay(s.last!)}`;
}
