import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import { plural } from "@/lib/plural";

type Db = SupabaseClient<Database>;

/** One plain figure from a tracker: "38 weigh-ins · 171.2 → 166.8 lb". */
export interface SeasonFigure {
  key: "weight" | "nutrition" | "lifts" | "runs" | "applications" | "leetcode";
  text: string;
}

const lb = (n: number) => `${Number.isInteger(n) ? n : n.toFixed(1)}`;

/**
 * Counts and start → end values from the user's trackers over a season's days, `from` to `to`
 * inclusive, read as the user (RLS). Weight, food days and workouts come from the database
 * functions the connector's period_overview uses (connector_daily_weights, connector_period:
 * one weigh-in a day, the day's latest; a food day is a day with entries; a workout is a session).
 * Runs, applications (by applied date) and LeetCode have no such function, so they're row counts.
 * Only trackers that aren't archived and have something in the span; never a zero, an average,
 * a target or a judgment. `failed` when a read failed, so the screen can say some are missing.
 */
export async function loadSeasonFigures(db: Db, from: string, to: string): Promise<{ figures: SeasonFigure[]; failed: boolean }> {
  const count = (t: "runs" | "leetcode_log" | "applications", col: "logical_date" | "applied_date") =>
    db.from(t).select("id", { count: "exact", head: true }).is("deleted_at", null).gte(col, from).lte(col, to);
  const [settings, weights, period, runs, apps, lc] = await Promise.all([
    db.from("settings").select("archived_tabs").eq("id", 1).single(),
    db.rpc("connector_daily_weights", { p_from: from, p_to: to }),
    db.rpc("connector_period", { p_from: from, p_to: to, p_monthly: true, p_top: 0 }),
    count("runs", "logical_date"),
    count("applications", "applied_date"),
    count("leetcode_log", "logical_date"),
  ]);
  let failed = false;
  const archived = new Set<string>(settings.error ? [] : settings.data.archived_tabs);
  if (settings.error) failed = true;
  const out: SeasonFigure[] = [];
  const on = (k: SeasonFigure["key"]) => !archived.has(k);

  if (weights.error) failed = true;
  else if (on("weight") && weights.data.length) {
    const ws = [...weights.data].sort((a, b) => a.logical_date.localeCompare(b.logical_date));
    const first = Number(ws[0].weight_lb), last = Number(ws.at(-1)!.weight_lb);
    out.push({ key: "weight", text: `${plural(ws.length, "weigh-in")} · ${ws.length === 1 ? `${lb(first)} lb` : `${lb(first)} → ${lb(last)} lb`}` });
  }

  if (period.error || !period.data || typeof period.data !== "object") failed = true;
  else {
    const rows = ((period.data as { rows?: unknown }).rows ?? []) as { food_days?: number | null; workouts?: number | null }[];
    const sum = (k: "food_days" | "workouts") => rows.reduce((s, r) => s + (Number(r[k]) || 0), 0);
    const food = sum("food_days"), workouts = sum("workouts");
    if (on("nutrition") && food) out.push({ key: "nutrition", text: `${plural(food, "day")} of food logged` });
    if (on("lifts") && workouts) out.push({ key: "lifts", text: plural(workouts, "workout") });
  }

  for (const [key, res, one] of [["runs", runs, "run"], ["applications", apps, "application"], ["leetcode", lc, "LeetCode problem"]] as const) {
    if (res.error) failed = true;
    else if (on(key) && res.count) out.push({ key, text: key === "leetcode" ? `${plural(res.count, one)} logged` : plural(res.count, one) });
  }
  return { figures: out, failed };
}
