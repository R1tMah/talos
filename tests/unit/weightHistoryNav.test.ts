// Weight's History navigation (10B): which week a jump lands on, where each view's anchor is,
// what's announced, and the dates Go to date accepts.

import { describe, expect, it } from "vitest";
import { firstEntryOfWeek } from "@/lib/firstEntryOfWeek";
import { nearestWeek } from "@/lib/nearestWeek";
import { weekAnchor } from "@/lib/weekAnchor";
import { weekJumpNote } from "@/lib/weekJumpNote";
import { weightDailyItems } from "@/lib/weightDailyItems";
import { weightJumpRange } from "@/lib/weightJumpRange";
import type { WeightEntry } from "@/lib/types";

const entry = (date: string, time = "08:00"): WeightEntry => ({ id: `w-${date}-${time}`, date, time, lb: 180 });

describe("weekAnchor", () => {
  it("keys on the Monday, the same id in every view", () => {
    expect(weekAnchor("2026-12-21")).toBe("weight-week-2026-12-21");
  });
});

describe("nearestWeek", () => {
  // Weeks with weigh-ins, newest first as loaded; Mar 2 and Mar 9 are a two-week gap.
  const weeks = ["2026-03-23", "2026-03-16", "2026-02-23"];

  it("keeps a week that has weigh-ins", () => {
    expect(nearestWeek("2026-03-16", weeks)).toBe("2026-03-16");
  });

  it("goes from a gap week to the closest week with records", () => {
    expect(nearestWeek("2026-03-09", weeks)).toBe("2026-03-16");
    expect(nearestWeek("2026-03-02", weeks)).toBe("2026-02-23");
  });

  it("breaks a tie toward the later week, in either input order", () => {
    const gap = ["2026-03-16", "2026-03-02"];
    expect(nearestWeek("2026-03-09", gap)).toBe("2026-03-16");
    expect(nearestWeek("2026-03-09", [...gap].reverse())).toBe("2026-03-16");
  });

  it("clamps to the first or last week outside the range", () => {
    expect(nearestWeek("2025-01-06", weeks)).toBe("2026-02-23");
    expect(nearestWeek("2027-01-04", weeks)).toBe("2026-03-23");
  });

  it("has nothing to show with no weigh-ins", () => {
    expect(nearestWeek("2026-03-09", [])).toBeNull();
  });
});

describe("weekJumpNote", () => {
  it("says nothing when the asked week was shown", () => {
    expect(weekJumpNote("2026-03-16", "2026-03-16")).toBe("");
  });

  it("names the gap week and the week shown instead", () => {
    expect(weekJumpNote("2026-03-02", "2026-03-09")).toBe("No weigh-ins the week of Mar 2. Showing Mar 9–15.");
    expect(weekJumpNote("2026-03-23", "2026-03-30")).toBe("No weigh-ins the week of Mar 23. Showing Mar 30–Apr 5.");
  });
});

describe("firstEntryOfWeek", () => {
  const entries = [entry("2026-03-10"), entry("2026-03-12"), entry("2026-03-12", "20:00"), entry("2026-03-17")];
  const anchors = (order: "newest" | "oldest") =>
    [...firstEntryOfWeek(weightDailyItems(entries, [], order).flatMap((i) => (i.kind === "entry" ? [i.entry] : [])))];

  it("anchors the top row of each week as the list reads down, newest first", () => {
    expect(anchors("newest")).toEqual([
      ["w-2026-03-17-08:00", "2026-03-16"],
      ["w-2026-03-12-20:00", "2026-03-09"],
    ]);
  });

  it("and oldest first", () => {
    expect(anchors("oldest")).toEqual([
      ["w-2026-03-10-08:00", "2026-03-09"],
      ["w-2026-03-17-08:00", "2026-03-16"],
    ]);
  });
});

describe("weightJumpRange", () => {
  it("spans the first and last weigh-in whatever the input order", () => {
    expect(weightJumpRange([entry("2026-03-12"), entry("2025-11-02"), entry("2026-12-27"), entry("2026-01-01")])).toEqual({
      min: "2025-11-02",
      max: "2026-12-27",
    });
  });

  it("is null with no weigh-ins, so Go to date isn't shown", () => {
    expect(weightJumpRange([])).toBeNull();
  });
});
