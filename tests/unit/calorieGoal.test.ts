// A direction and pace move maintenance by 500 kcal a day per lb a week, and a loss stops at
// MyFitnessPal's minimum (1,200 for women, 1,500 for men) but never climbs above maintenance.
import { describe, expect, it } from "vitest";
import { calorieGoal } from "@/lib/health/calorieGoal";
import { calorieGoalNote } from "@/lib/health/calorieGoalNote";
import { WEIGHT_PACES } from "@/lib/health/WEIGHT_PACES";

describe("calorieGoal", () => {
  it("leaves maintenance alone for maintain, observe and no answer", () => {
    for (const d of ["maintain", "observe", null] as const) {
      expect(calorieGoal(2450, "male", d, 1)).toEqual({ calories: 2450, change: 0, floor: null });
    }
  });

  it("takes 500 a day off per lb a week to lose", () => {
    expect(WEIGHT_PACES.lose.map((p) => calorieGoal(2800, "male", "lose", p).calories)).toEqual([2550, 2300, 2050, 1800]);
  });

  it("adds 500 a day per lb a week to gain", () => {
    expect(WEIGHT_PACES.gain.map((p) => calorieGoal(2000, "female", "gain", p).calories)).toEqual([2250, 2500]);
  });

  it("treats lose or gain with no pace yet as maintenance", () => {
    expect(calorieGoal(2000, "female", "lose", null).calories).toBe(2000);
  });

  it("stops a loss at 1,200 for women and 1,500 for men", () => {
    expect(calorieGoal(2000, "female", "lose", 2)).toEqual({ calories: 1200, change: -1000, floor: 1200 });
    expect(calorieGoal(2000, "male", "lose", 2)).toEqual({ calories: 1500, change: -1000, floor: 1500 });
    expect(calorieGoal(1700, "female", "lose", 1)).toEqual({ calories: 1200, change: -500, floor: null });
  });

  it("never sets a loss above maintenance when maintenance is under the floor", () => {
    expect(calorieGoal(1150, "female", "lose", 0.5)).toEqual({ calories: 1150, change: -250, floor: 1150 });
  });

  it("doesn't floor a gain", () => {
    expect(calorieGoal(1100, "female", "gain", 0.5)).toEqual({ calories: 1350, change: 250, floor: null });
  });
});

describe("calorieGoalNote", () => {
  const note = (m: number, sex: "male" | "female", d: "lose" | "gain" | "maintain", pace: number | null) => calorieGoalNote(m, calorieGoal(m, sex, d, pace), pace);

  it("says how the number was reached", () => {
    expect(note(2450, "male", "lose", 1)).toBe("Maintenance 2,450 minus 500 a day for 1 lb a week.");
    expect(note(2450, "male", "gain", 0.5)).toBe("Maintenance 2,450 plus 250 a day for 0.5 lb a week.");
    expect(note(2450, "male", "maintain", null)).toBe("Maintenance 2,450 a day.");
  });

  it("says when the floor stopped it", () => {
    expect(note(2000, "female", "lose", 2)).toBe("Maintenance 2,000 minus 1,000 a day for 2 lb a week would be under 1,200, so it stops at 1,200.");
    expect(note(1150, "female", "lose", 0.5)).toBe("Maintenance 1,150 is already under the usual minimum, so it stays at 1,150.");
  });
});
