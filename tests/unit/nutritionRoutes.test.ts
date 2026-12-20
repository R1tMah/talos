// Nutrition's three tabs and every older address that still lands on one.

import { describe, expect, it } from "vitest";
import { initialDate } from "@/lib/nutrition/initialDate";
import { legacyNutritionHref } from "@/lib/nutrition/legacyNutritionHref";
import { nutritionHref } from "@/lib/nutrition/nutritionHref";
import { nutritionTabOf } from "@/lib/nutrition/nutritionTabOf";
import { parseLibraryShow } from "@/lib/nutrition/parseLibraryShow";

describe("Nutrition routes", () => {
  it("each tab has its address, and the address says which tab it is", () => {
    expect(nutritionHref("log")).toBe("/tabs/nutrition");
    expect(nutritionHref("library")).toBe("/tabs/nutrition/library");
    expect(nutritionHref("trends")).toBe("/tabs/nutrition/trends");
    for (const t of ["log", "library", "trends"] as const) expect(nutritionTabOf(nutritionHref(t))).toBe(t);
    expect(nutritionTabOf("/tabs/group/abc")).toBeNull();
    expect(nutritionTabOf("/tabs/nutrition/meals")).toBeNull();
  });

  it("a day opens Food log on it; a segment opens Food library on it, All being the default", () => {
    expect(nutritionHref("log", { date: "2026-12-14" })).toBe("/tabs/nutrition?date=2026-12-14");
    expect(nutritionHref("library", { show: "meals" })).toBe("/tabs/nutrition/library?show=meals");
    expect(nutritionHref("library", { show: "foods" })).toBe("/tabs/nutrition/library?show=foods");
    expect(nutritionHref("library", { show: "all" })).toBe("/tabs/nutrition/library");
    expect(nutritionHref("trends", { date: "2026-12-14", show: "meals" })).toBe("/tabs/nutrition/trends");
    expect(nutritionHref("trends", { week: "2026-12-07" })).toBe("/tabs/nutrition/trends?week=2026-12-07");
    expect(nutritionTabOf("/tabs/nutrition/trends")).toBe("trends");
    expect(parseLibraryShow("meals")).toBe("meals");
    expect(parseLibraryShow("foods")).toBe("foods");
    expect(nutritionHref("library", { show: "recent" })).toBe("/tabs/nutrition/library?show=recent");
    expect(parseLibraryShow("recent")).toBe("recent");
    expect(parseLibraryShow("Recent")).toBe("all");
    expect(parseLibraryShow(undefined)).toBe("all");
    expect(parseLibraryShow(["meals"])).toBe("all");
  });

  it("old views go straight to the segment, and Lifts to its page", () => {
    expect(legacyNutritionHref({ view: "meals" })).toBe("/tabs/nutrition/library?show=meals");
    expect(legacyNutritionHref({ view: "foods" })).toBe("/tabs/nutrition/library?show=foods");
    expect(legacyNutritionHref({ tab: "lifts" })).toBe("/tabs/lifts");
    expect(legacyNutritionHref({})).toBeNull();
    expect(legacyNutritionHref({ view: "log" })).toBeNull();
  });

  it("?date= opens a real past day, and anything else opens today", () => {
    const today = "2026-12-19";
    expect(initialDate("2026-12-14", today)).toBe("2026-12-14");
    expect(initialDate(today, today)).toBe(today);
    expect(initialDate("2026-12-20", today)).toBe(today);
    expect(initialDate("2026-02-30", today)).toBe(today);
    expect(initialDate("12/14/2026", today)).toBe(today);
    expect(initialDate(undefined, today)).toBe(today);
  });
});
