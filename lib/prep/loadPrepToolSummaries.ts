"use client";

import type { SupabaseClient } from "@supabase/supabase-js";
import { createClient } from "@/utils/supabase/client";
import type { Database } from "../database.types";
import { logicalToday, weekStart } from "../date";
import type { RecruitingLoad } from "../recruiting/RecruitingLoad";
import type { PrepToolSummary } from "./PrepToolSummary";

/**
 * Each section's summary for Preparation, read from the tool's own tables (nothing is moved or
 * copied into the preparation log): LeetCode's counts this week and redo queue, the mocks' notes
 * this week and in all, Behavioral's rounds. Only the tools passed are read. Nothing is written.
 */
export async function loadPrepToolSummaries(
  tools: readonly PrepToolSummary["tool"][],
  { today = logicalToday() }: { today?: string } = {},
  db: SupabaseClient<Database> = createClient(),
): Promise<RecruitingLoad<PrepToolSummary[]>> {
  const from = weekStart(today);
  const read = async (tool: PrepToolSummary["tool"]): Promise<PrepToolSummary | null> => {
    if (tool === "leetcode") {
      const [counts, redo] = await Promise.all([
        db.rpc("leetcode_counts", { p_from: from, p_to: today }),
        db.from("redo_queue").select("id", { count: "exact", head: true }),
      ]);
      if (counts.error || redo.error) return null;
      const dim = (d: string) => counts.data.find((r: { dimension: string; n: number }) => r.dimension === d)?.n ?? 0;
      return { tool, week: dim("problems"), days: dim("days"), redo: redo.count ?? 0 };
    }
    if (tool === "behavioral") {
      const { data, count, error } = await db.from("mock_sessions").select("created_at", { count: "exact" })
        .is("deleted_at", null).order("created_at", { ascending: false }).limit(1);
      if (error) return null;
      return { tool, total: count ?? 0, last: data[0] ? logicalToday(new Date(data[0].created_at)) : null };
    }
    const notes = () => db.from("notes").select("logical_date", { count: "exact" }).eq("kind", tool).is("deleted_at", null);
    const [all, week] = await Promise.all([
      notes().order("logical_date", { ascending: false }).limit(1),
      notes().gte("logical_date", from).lte("logical_date", today).limit(1),
    ]);
    if (all.error || week.error) return null;
    return { tool, week: week.count ?? 0, total: all.count ?? 0, last: all.data[0]?.logical_date ?? null };
  };
  const summaries = await Promise.all(tools.map(read));
  if (summaries.some((s) => s == null)) return { status: "failed", reason: "Couldn't read a section's tracker." };
  return { status: "ready", data: summaries as PrepToolSummary[] };
}
