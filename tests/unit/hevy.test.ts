// Lifts from Hevy: its workouts.csv parsed into the same sets as a Liftoff import, units
// converted to TALOS's, warm-ups kept but out of the 1RM, and told apart from Liftoff by header.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@anthropic-ai/sdk", async () => (await import("../helpers/model")).sdkMock);

import { run } from "@/lib/agent/run";
import { isHevyCsv, parseHevy } from "@/lib/hevy";
import { repsFor, sessions, sessionsFor } from "@/lib/liftoff";
import { parseWorkoutCsv } from "@/lib/parseWorkoutCsv";
import { workoutCsvFormat } from "@/lib/workoutCsvFormat";
import { workoutImportSummary } from "@/lib/workoutImportSummary";
import { ctxFor, fakeDb, proposals } from "../helpers/fakeDb";
import { model } from "../helpers/model";

const fixture = (name: string) => readFileSync(join(__dirname, "../fixtures/lifts", name), "utf8");
const LB = fixture("hevy-lb.csv");
const KG = fixture("hevy-kg.csv");
const HEAD = `"title","start_time","end_time","description","exercise_title","superset_id","exercise_notes","set_index","set_type","weight_lbs","reps","distance_miles","duration_seconds","rpe"`;
const LIFTOFF = "Date,Duration,Workout Name,Exercise Name,Set Order,Weight,Reps,Distance,Seconds,RPE,Notes\n2026-11-03 18:22:10,1h 5m,Push,Cable Fly,1,30,12,,,,\n";
const row = (cells: Partial<Record<"title" | "start" | "end" | "exercise" | "notes" | "index" | "type" | "weight" | "reps" | "rpe", string>>) => {
  const c = { title: "Push", start: "26 Dec 2026, 18:30", end: "26 Dec 2026, 19:00", exercise: "Cable Fly", notes: "", index: "0", type: "normal", weight: "30", reps: "12", rpe: "", ...cells };
  return [c.title, c.start, c.end, "", c.exercise, "", c.notes, c.index, c.type, c.weight, c.reps, "", "", c.rpe].map((v) => `"${v.replace(/"/g, '""')}"`).join(",");
};

describe("telling the apps apart", () => {
  it("by the header line", () => {
    expect(workoutCsvFormat(LB)).toBe("Hevy");
    expect(workoutCsvFormat(KG)).toBe("Hevy");
    expect(workoutCsvFormat(`\n﻿${LB}`)).toBe("Hevy");
    expect(workoutCsvFormat(LIFTOFF)).toBe("Liftoff");
    expect(workoutCsvFormat("had chicken and rice 600 cal")).toBeNull();
    expect(workoutCsvFormat("title,start_time\nfoo,bar")).toBeNull();
    // Hevy's header without any weight column isn't one.
    expect(isHevyCsv(HEAD.replace('"weight_lbs",', ""))).toBe(false);
  });

  it("parseWorkoutCsv names the app, and refuses text that's neither", () => {
    expect(parseWorkoutCsv(LB).app).toBe("Hevy");
    expect(parseWorkoutCsv(LIFTOFF)).toMatchObject({ app: "Liftoff", errors: [] });
    expect(parseWorkoutCsv("Date,Weight\n2026-11-03,168")).toMatchObject({ app: null, sets: [] });
    expect(parseWorkoutCsv("Date,Weight\n2026-11-03,168").errors[0]).toContain("isn't a Liftoff or Hevy header");
  });
});

describe("a Hevy export in lb", () => {
  const { sets, errors, converted } = parseHevy(LB);

  it("every set, with quoted commas and quotes kept whole", () => {
    expect(errors).toEqual([]);
    expect(sets).toHaveLength(8);
    expect(converted).toEqual({ kg: false, km: false });
    expect(sets[1]).toEqual({
      date: "2026-12-26", started: "26 Dec 2026, 18:30", duration: "1h 5m", workout: "Push, heavy", exercise: "Incline Dumbbell Bench Press",
      order: 2, weight: 70, reps: 8, distance: null, seconds: null, rpe: 8.5, notes: 'seat on 3, "slow" eccentric',
    });
  });

  it("says what a warm-up, failure or drop set was", () => {
    expect(sets.map((s) => s.notes?.split(" · ")[0] ?? null)).toEqual([
      "Warm-up", 'seat on 3, "slow" eccentric', "To failure", null, "Drop set", null, null, null,
    ]);
  });

  it("timed and distance work, and a duration under an hour", () => {
    expect(sets.find((s) => s.exercise === "Plank")).toMatchObject({ weight: null, reps: null, seconds: 60, duration: "57m" });
    expect(sets.find((s) => s.exercise === "Treadmill")).toMatchObject({ distance: 1.5, seconds: 720 });
  });

  it("the summary names Hevy", () => {
    expect(workoutImportSummary(parseWorkoutCsv(LB), 0, (d) => d).text).toMatch(/^Hevy export: 2 workouts, 8 sets, 2026-12-22 to 2026-12-26\./);
  });
});

describe("a Hevy export in kg, columns in another order", () => {
  const { sets, errors, converted } = parseHevy(KG);

  it("converts weights to lb and distance to miles, and says so", () => {
    expect(errors).toEqual([]);
    expect(converted).toEqual({ kg: true, km: true });
    expect(sets.map((s) => s.weight)).toEqual([132.3, 308.6, null]);
    expect(sets[2].distance).toBe(1.491);
    expect(workoutImportSummary(parseWorkoutCsv(KG), 0, (d) => d).text).toBe(
      "Hevy export: 1 workout, 3 sets, 2026-12-22. Not in Push/Pull/Legs, shown under Other: Treadmill. Weights converted from kg to lb. Distances converted from km to miles.",
    );
  });

  it("a workout past midnight is on the day it started, with its whole length", () => {
    expect(sets[0]).toMatchObject({ date: "2026-12-22", started: "22 Dec 2026, 23:40", duration: "1h 5m", workout: "Late legs", rpe: null });
  });
});

describe("warm-ups", () => {
  it("are imported but never a session's best set", () => {
    const { sets } = parseHevy([HEAD, row({ type: "warmup", weight: "100", reps: "12" }), row({ index: "1", weight: "70", reps: "8" })].join("\n"));
    expect(sets).toHaveLength(2);
    expect(sessionsFor(sets, ["Cable Fly"])).toEqual([{ date: "2026-12-26", workout: "Push", e1rm: 88.7, best: "70 × 8", exercise: "Cable Fly" }]);
    const bw = parseHevy([HEAD, row({ type: "warmup", weight: "", reps: "20" }), row({ index: "1", weight: "", reps: "10" })].join("\n")).sets;
    expect(repsFor(bw, ["Cable Fly"]).map((p) => p.e1rm)).toEqual([10]);
  });
});

describe("the same exercise twice in one workout", () => {
  it("keeps its two blocks in order instead of interleaving them", () => {
    const { sets } = parseHevy([HEAD, row({ weight: "30" }), row({ index: "1", weight: "35" }), row({ exercise: "Lat Pulldown", weight: "120" }), row({ weight: "25" })].join("\n"));
    expect(sets.map((s) => s.order)).toEqual([1, 2, 1, 3]);
    expect(sessions(sets)[0].exercises[0].sets.map((s) => s.weight)).toEqual([30, 35, 25]);
  });
});

describe("a bad row", () => {
  it("names every bad line, and nothing is saved", () => {
    const text = [
      HEAD,
      row({}),
      row({ reps: "8x" }),
      row({ start: "yesterday" }),
      row({ type: "superset" }),
      row({ exercise: "" }),
      row({ index: "1.5" }),
      `"Push","26 Dec 2026, 18:30"`,
    ].join("\n");
    const r = parseWorkoutCsv(text);
    expect(r.errors).toEqual([
      "Line 3: reps isn't a number.",
      'Line 4: start_time "yesterday" isn\'t a date.',
      'Line 5: set_type "superset" isn\'t normal, warmup, failure or dropset.',
      "Line 6: exercise_title is empty.",
      "Line 7: set_index isn't a whole number.",
      "Line 8: has 2 columns, expected 14.",
    ]);
  });

  it("a header with nothing under it", () => {
    expect(parseHevy(HEAD).errors).toEqual(["There are no sets under the header."]);
  });
});

describe("pasted into chat", () => {
  beforeEach(() => model.reset());

  it("goes to the Lifts import without the model, and the confirm card names Hevy", async () => {
    const f = fakeDb();
    const r = await run(ctxFor(KG, f.db), 0.85, proposals().propose);
    expect(r.route).toBe("rule");
    expect(r.calls[0].name).toBe("import_liftoff");
    expect(r.cards[0]).toMatchObject({ kind: "warning", title: "Import these workouts?", action: "Import" });
    expect((r.cards[0] as { detail: string }).detail).toContain("Hevy export: 1 workout, 3 sets, Dec 22");
    expect((r.cards[0] as { detail: string }).detail).toContain("Weights converted from kg to lb.");
    expect(f.writes()).toEqual([]);
  });

  it("a bad Hevy line is a failed card that names it", async () => {
    const r = await run(ctxFor([HEAD, row({ weight: "thirty" })].join("\n"), fakeDb().db), 0.85, proposals().propose);
    expect(r.cards[0]).toMatchObject({ kind: "failed" });
    expect((r.cards[0] as { detail: string }).detail).toContain("Line 2: weight isn't a number.");
  });
});
