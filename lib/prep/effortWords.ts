// No "use client": pure, so it's unit tested.

import { fmtMinutes } from "./fmtMinutes";
import type { EffortMetrics, SpecialistModule } from "./PeriodMetrics";

const SPECIALIST: Record<SpecialistModule, (n: number) => string> = {
  leetcode: (n) => `LeetCode: ${n} ${n === 1 ? "problem" : "problems"} logged`,
  sysdesign: (n) => `System design mocks: ${n} logged`,
  aiassisted: (n) => `AI-assisted mocks: ${n} logged`,
};

/**
 * Effort as plain lines for a summary. Counts what was logged and nothing else: "Nothing logged"
 * when that's the case (never "no effort"), no comparison, no target, no praise.
 */
export function effortWords(e: EffortMetrics): string[] {
  if (e.nothingLogged) return ["Nothing logged"];
  const lines = [
    e.entries
      ? `${e.entries} ${e.entries === 1 ? "entry" : "entries"} logged${e.minutes ? ` · ${fmtMinutes(e.minutes)}` : ""}`
      : "Preparation log: nothing logged",
  ];
  for (const k of ["leetcode", "sysdesign", "aiassisted"] as const) {
    const n = e.specialist[k];
    if (n != null) lines.push(SPECIALIST[k](n));
  }
  return lines;
}
