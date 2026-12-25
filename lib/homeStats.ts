"use client";

import { useCallback, useEffect } from "react";
import { createClient } from "@/utils/supabase/client";
import { addDays, logicalToday, weekStart } from "./date";
import { pageAll } from "./pageAll";
import { lastKnown } from "./lastKnown";
import { loadRecruitingCounts } from "./recruiting/metrics/loadRecruitingCounts";
import type { RecruitingCounts } from "./recruiting/metrics/RecruitingCounts";
import { countBy } from "./stats";
import { useDataChanged } from "./undo";
import { useLastKnownRead } from "./useLastKnownRead";

/**
 * Numbers for the Weight, Food log, Saved meals, Foods, LeetCode, Applications, Callbacks, Preparation and journal stat cards on the Tabs page.
 * Same sources as those tabs (latest weigh-in, weekly_weights, daily_totals,
 * targets_for, leetcode_counts, redo_queue, and for recruiting opportunities_v1, events and the
 * preparation log through the 9E metric rules) so the cards always match the tabs.
 */
export interface HomeStats {
  weight: {
    latest: number | null;
    thisWeek: { avg: number; n: number } | null;
    lastWeek: { avg: number; n: number } | null;
  };
  nutrition: { cal: number; p: number; calTarget: number; pTarget: number; meals: number; foods: number };
  /** Distinct problems this week and all time, days practiced this week, redo queue size. */
  leetcode: { week: number; days: number; redo: number; total: number };
  /** Live applications: total and count per status (the user's words). Null when the recruiting read failed. */
  applications: { total: number; byStatus: Record<string, number> } | null;
  /**
   * Applied per period, open opportunities by stage, held events, offers and preparation
   * (lib/recruiting/metrics). Null when its read failed: it reads three more tables than the rest,
   * so it fails on its own and the other cards keep their numbers. Null, not a stand-in, is what
   * gets remembered, so a failure is never shown later as a real count.
   */
  recruiting: RecruitingCounts | null;
  /** Live notepad entries per kind: count, count this logical week and latest logical date. Talos counts only entries not checked off. */
  notes: Record<"uncategorized" | "personal" | "content" | "journal" | "talos" | "sysdesign" | "aiassisted", { n: number; week: number; last: string | null }>;
  /** Live custom journal entries keyed by journal_id: count, count this logical week and latest logical date. */
  customNotes: Record<string, { n: number; week: number; last: string | null }>;
  /** Finished workouts this logical week, and the latest one. */
  lifts: { week: number; last: { plan: string; date: string } | null };
  /** Runs this logical week: count and miles; plus the latest run. */
  runs: { week: number; miles: number; last: { miles: number; seconds: number; date: string } | null };
}

// Bump the version whenever HomeStats changes shape.
const store = lastKnown<{ day: string; stats: HomeStats }>("talos.cache.homeStats", { version: 4 });

/** HomeStats for the logical day, starting from the last known answer (lib/lastKnown.ts) when it's from today. */
export function useHomeStats() {
  const { data: known, failed, fresh, run } = useLastKnownRead(store);
  const today = logicalToday();

  const reload = useCallback(() => run(async () => {
    const today = logicalToday();
    const thisWeek = weekStart(today);
    const lastWeek = addDays(thisWeek, -7);
    const db = createClient();

    const [w, wk, day, targets, lcWeek, lcAll, redo, recruiting, notes, lifts, runs, meals, foods] = await Promise.all([
      db.from("weights").select("weight_lb").is("deleted_at", null)
        .order("logical_date", { ascending: false }).order("created_at", { ascending: false }).limit(1),
      db.from("weekly_weights").select("*").in("week_start", [thisWeek, lastWeek]),
      db.from("daily_totals").select("*").eq("logical_date", today).maybeSingle(),
      db.rpc("targets_for", { p_date: today }).single(),
      db.rpc("leetcode_counts", { p_from: thisWeek, p_to: today }),
      db.rpc("leetcode_counts", { p_from: "2000-01-01", p_to: today }),
      db.from("redo_queue").select("id", { count: "exact", head: true }),
      loadRecruitingCounts(today, db).catch(() => null),
      pageAll((after, size) => {
        const query = db.from("notes").select("id, kind, journal_id, logical_date, done_at").is("deleted_at", null).order("id").limit(size);
        return after ? query.gt("id", after) : query;
      }, (row) => row.id),
      db.from("workout_history").select("logical_date, plan_name").eq("status", "done")
        .order("logical_date", { ascending: false }).order("started_at", { ascending: false }).limit(30),
      db.from("runs").select("logical_date, distance_mi, duration_sec").is("deleted_at", null)
        .order("logical_date", { ascending: false }).order("created_at", { ascending: false }).limit(30),
      db.from("saved_meals").select("id", { count: "exact", head: true }).is("deleted_at", null),
      db.from("foods").select("id", { count: "exact", head: true }).is("deleted_at", null),
    ]);
    if (w.error || wk.error || day.error || targets.error || lcWeek.error || lcAll.error || redo.error || !notes || lifts.error || runs.error || meals.error || foods.error) {
      throw new Error("home stats read failed");
    }
    const week = (start: string) => {
      const r = wk.data.find((x) => x.week_start === start);
      return r ? { avg: Number(r.avg_lb), n: Number(r.n) } : null;
    };
    const thisWeekOn = (d: string) => d >= thisWeek && d <= today;
    const count = (rows: { dimension: string; n: number }[], dim: string) => rows.find((r) => r.dimension === dim)?.n ?? 0;
    const pad = (rows: { kind: string; journal_id: string | null; logical_date: string; done_at: string | null }[], kind: string, openOnly = false) => {
      const mine = rows.filter((r) => r.kind === kind);
      const dates = mine.map((r) => r.logical_date).sort();
      return { n: openOnly ? mine.filter((r) => r.done_at == null).length : dates.length, week: dates.filter(thisWeekOn).length, last: dates.at(-1) ?? null };
    };
    const customNotes: Record<string, { n: number; week: number; last: string | null }> = {};
    for (const r of notes) {
      if (r.kind !== "custom" || !r.journal_id) continue;
      const cur = customNotes[r.journal_id];
      const last = !cur?.last || r.logical_date > cur.last ? r.logical_date : cur.last;
      customNotes[r.journal_id] = { n: (cur?.n ?? 0) + 1, week: (cur?.week ?? 0) + (thisWeekOn(r.logical_date) ? 1 : 0), last };
    }
    return { day: today, stats: {
      weight: {
        latest: w.data[0] ? Number(w.data[0].weight_lb) : null,
        thisWeek: week(thisWeek),
        lastWeek: week(lastWeek),
      },
      nutrition: {
        cal: day.data?.calories ?? 0,
        p: Number(day.data?.protein_g ?? 0),
        calTarget: targets.data.calorie_target,
        pTarget: targets.data.protein_target_g,
        meals: meals.count ?? 0,
        foods: foods.count ?? 0,
      },
      leetcode: {
        week: count(lcWeek.data, "problems"),
        days: count(lcWeek.data, "days"),
        redo: redo.count ?? 0,
        total: count(lcAll.data, "problems"),
      },
      applications: recruiting && { total: recruiting.counts.applied.allTime, byStatus: countBy(recruiting.statuses, (s) => s) },
      recruiting: recruiting?.counts ?? null,
      notes: {
        content: pad(notes, "content"),
        journal: pad(notes, "journal"),
        uncategorized: pad(notes, "uncategorized"),
        personal: pad(notes, "personal"),
        talos: pad(notes, "talos", true),
        sysdesign: pad(notes, "sysdesign"),
        aiassisted: pad(notes, "aiassisted"),
      },
      customNotes,
      runs: (() => {
        const week = runs.data.filter((r) => r.logical_date >= thisWeek && r.logical_date <= today);
        const r0 = runs.data[0];
        return {
          week: week.length,
          miles: Math.round(week.reduce((a, r) => a + Number(r.distance_mi), 0) * 100) / 100,
          last: r0 ? { miles: Number(r0.distance_mi), seconds: r0.duration_sec, date: r0.logical_date } : null,
        };
      })(),
      lifts: {
        week: lifts.data.filter((l) => l.logical_date! >= thisWeek && l.logical_date! <= today).length,
        last: lifts.data[0] ? { plan: lifts.data[0].plan_name ?? "Workout", date: lifts.data[0].logical_date! } : null,
      },
    } };
  }), [run]);

  // After an undo or redo anywhere, the cards reload.
  useDataChanged(reload);
  useEffect(() => {
    void reload();
  }, [reload]);

  const data = known?.day === today ? known.stats : null;
  return { data, failed, fresh, reload, recruitingFailed: !!data && data.recruiting === null };
}
