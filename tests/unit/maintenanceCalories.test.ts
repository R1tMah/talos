// Maintenance calories, worked by hand: 180 lb = 81.6466 kg, 5'10" = 177.8 cm, age 30.
// Resting (male) = 816.466 + 1111.25 - 150 + 5 = 1782.716; female is 166 less, 1616.716.

import { describe, expect, it } from "vitest";
import { bodyStatsFrom } from "@/lib/bodyStatsFrom";
import { maintenanceCalories, type BodyStats } from "@/lib/maintenanceCalories";
import { suggestedProtein } from "@/lib/suggestedProtein";

const him: BodyStats = { weightLb: 180, heightFt: 5, heightIn: 10, age: 30, sex: "male", activity: "moderate" };

describe("maintenanceCalories", () => {
  it("matches the hand-worked case", () => {
    expect(maintenanceCalories(him)).toBe(2763); // 1782.716 × 1.55 = 2763.2
    expect(maintenanceCalories({ ...him, sex: "female", activity: "sedentary" })).toBe(1940); // 1616.716 × 1.2 = 1940.06
  });

  it.each([
    ["sedentary", 2139], // × 1.2 = 2139.3
    ["light", 2451], // × 1.375 = 2451.2
    ["moderate", 2763],
    ["very", 3075], // × 1.725 = 3075.2
    ["extra", 3387], // × 1.9 = 3387.2
  ] as const)("uses the %s factor", (activity, kcal) => {
    expect(maintenanceCalories({ ...him, activity })).toBe(kcal);
  });

  it("converts feet + inches and pounds the same as metric", () => {
    // 6'0" is 182.88 cm: 5 cm more than 5'10" adds 6.25 × 5.08 = 31.75 resting calories.
    expect(maintenanceCalories({ ...him, heightFt: 6, heightIn: 0, activity: "sedentary" })).toBe(Math.round((1782.716 + 31.75) * 1.2));
    // 10 lb is 4.5359 kg: 45.359 resting calories.
    expect(maintenanceCalories({ ...him, weightLb: 190, activity: "sedentary" })).toBe(Math.round((1782.716 + 45.359237) * 1.2));
  });

  it("takes 5 calories a year of age", () => {
    expect(maintenanceCalories({ ...him, age: 40, activity: "sedentary" })).toBe(Math.round((1782.716 - 50) * 1.2));
  });
});

describe("suggestedProtein", () => {
  it("is 0.7 g per pound, rounded", () => {
    expect(suggestedProtein(180)).toBe(126);
    expect(suggestedProtein(155)).toBe(109);
  });
});

describe("bodyStatsFrom", () => {
  const form = { heightFt: "5", heightIn: "10", weightLb: "180", age: "30", sex: "male", activity: "moderate" } as const;
  it("reads a filled-in form", () => {
    expect(bodyStatsFrom(form)).toEqual(him);
  });
  it("requires an explicit zero for whole-foot heights", () => {
    expect(bodyStatsFrom({ ...form, heightIn: "" })).toBeNull();
    expect(bodyStatsFrom({ ...form, heightIn: "0" })?.heightIn).toBe(0);
  });
  it("waits for every answer, and refuses implausible ones", () => {
    expect(bodyStatsFrom({ ...form, sex: "" })).toBeNull();
    expect(bodyStatsFrom({ ...form, activity: "" })).toBeNull();
    expect(bodyStatsFrom({ ...form, age: "" })).toBeNull();
    expect(bodyStatsFrom({ ...form, heightFt: "58" })).toBeNull();
    expect(bodyStatsFrom({ ...form, heightIn: "14" })).toBeNull();
    expect(bodyStatsFrom({ ...form, weightLb: "18" })).toBeNull();
  });
});
