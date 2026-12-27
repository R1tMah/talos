import type { ReactNode } from "react";
import type { KeyedRow } from "../homeCards";
import { PREP_TOOL_CARDS } from "./PREP_TOOL_CARDS";

const plural = (n: unknown, one: string, many: string) => (n === 1 ? one : many);

/** What each section's old card said after its big number. */
const UNITS: Record<string, (v: unknown) => string> = {
  "leetcode.week": (v) => `${plural(v, "problem", "problems")} this wk`,
  "sysdesign.mocks": (v) => `system design ${plural(v, "mock", "mocks")}`,
  "aiassisted.mocks": (v) => `AI-assisted ${plural(v, "mock", "mocks")}`,
  "behavioral.score": () => "/10 last behavioral",
};

/**
 * Preparation's big number when its own log is hidden: the first shown section's old big number
 * (LeetCode problems this week, then the mocks), with what that card said after it. Null when no
 * section's row is there.
 */
export function prepToolHead(rows: readonly KeyedRow<ReactNode>[]): { value: ReactNode; unit?: string } | null {
  for (const t of PREP_TOOL_CARDS) {
    const head = t.rows.find((r) => "headline" in r && r.headline);
    const row = head && rows.find((r) => r.key === `${t.key}.${head.key}`);
    if (row) return { value: row.value, unit: typeof row.value === "number" ? UNITS[row.key](row.value) : undefined };
  }
  return null;
}
