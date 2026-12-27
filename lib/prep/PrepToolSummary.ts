/**
 * What Preparation shows about one of its sections, from that tool's own tables. Counts only;
 * `last` is the logical date of the newest row (Behavioral: the day its newest round was made).
 */
export type PrepToolSummary =
  | { tool: "leetcode"; week: number; days: number; redo: number }
  | { tool: "sysdesign" | "aiassisted"; week: number; total: number; last: string | null }
  | { tool: "behavioral"; total: number; last: string | null };
