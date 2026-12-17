import { describe, expect, it } from "vitest";
import { GROUP_ICON_NAMES } from "@/lib/groupIconNames";
import { GROUP_ICON_OPTIONS } from "@/lib/groupIconOptions";
import { searchGroupIcons } from "@/lib/searchGroupIcons";

describe("searchGroupIcons", () => {
  it("lists every icon when nothing is typed", () => {
    expect(searchGroupIcons("  ")).toEqual([...GROUP_ICON_NAMES]);
  });

  it("finds an icon by what the group is for, not only by its name", () => {
    expect(searchGroupIcons("food")).toEqual(["utensils"]);
    expect(searchGroupIcons("gym")).toEqual(["dumbbell"]);
    expect(searchGroupIcons("design")).toEqual(["nodes"]);
  });

  it("puts a name match ahead of a search-word match", () => {
    // "Chess piece" is named "ches…"; nothing else is.
    expect(searchGroupIcons("ches")[0]).toBe("chess");
    // "fitness" is a word on both Dumbbell and Runner, but "run" names Runner.
    expect(searchGroupIcons("run")).toEqual(["run"]);
    expect(searchGroupIcons("fit")).toEqual(["dumbbell", "run"]);
  });

  it("ranks a name's start, then inside a name, then a search word, against the picker's order", () => {
    // In picker order Scale (inside "Scale") and Fork & knife (word "calories") come before Graduation cap and Calendar.
    expect(searchGroupIcons("ca")).toEqual(["cap", "calendar", "scale", "briefcase", "utensils", "run"]);
  });

  it("matches any word of a name, case-insensitively", () => {
    expect(searchGroupIcons("CAP")).toEqual(["cap"]);
    expect(searchGroupIcons("knife")).toEqual(["utensils"]);
  });

  it("finds nothing for a word no icon has", () => {
    expect(searchGroupIcons("zebra")).toEqual([]);
  });

  it("gives every icon a distinct name", () => {
    const labels = GROUP_ICON_NAMES.map((n) => GROUP_ICON_OPTIONS[n].label);
    expect(new Set(labels).size).toBe(labels.length);
  });
});
