// Long Term seasons: optional dates shown as one line, checked before saving, and used
// (before the updates' dates) for a season's overview.

import { describe, expect, it } from "vitest";
import { describeRow } from "@/lib/actionText";
import { dateOrNull, seasonProblem, seasonRange, seasonSpan } from "@/lib/seasons";

describe("seasonRange", () => {
  it("shows the year once when both dates are in it, twice when they aren't", () => {
    expect(seasonRange("2027-01-12", "2027-05-09")).toBe("Jan 12 – May 9, 2027");
    expect(seasonRange("2026-12-16", "2027-01-10")).toBe("Dec 16, 2026 – Jan 10, 2027");
  });

  it("works with one date or none", () => {
    expect(seasonRange("2027-01-12", null)).toBe("From Jan 12, 2027");
    expect(seasonRange(null, "2027-05-09")).toBe("Until May 9, 2027");
    expect(seasonRange(null, null)).toBeNull();
  });
});

describe("seasonProblem", () => {
  it("needs a name for a new season, not for a dates edit", () => {
    expect(seasonProblem({ name: "  ", starts: "", ends: "" })).toBe("Give the season a name.");
    expect(seasonProblem({ name: "Spring 2027", starts: "", ends: "" })).toBeNull();
    expect(seasonProblem({ starts: "", ends: "" }, false)).toBeNull();
  });

  it("refuses an end before the start, and anything that isn't a date", () => {
    expect(seasonProblem({ name: "x", starts: "2027-05-09", ends: "2027-01-12" })).toBe("The end can't be before the start.");
    expect(seasonProblem({ name: "x", starts: "2027-01-12", ends: "2027-01-12" })).toBeNull();
    expect(seasonProblem({ name: "x", starts: "Jan 12", ends: "" })).toBe("Start isn't a date.");
  });

  it("reads an empty date field as no date", () => {
    expect(dateOrNull("")).toBeNull();
    expect(dateOrNull("2027-01-12")).toBe("2027-01-12");
    expect(dateOrNull(undefined)).toBeNull();
  });
});

describe("seasonSpan", () => {
  const notes = ["2099-11-20", "2099-09-03"];

  it("uses the saved dates first, then the first and last dated updates", () => {
    expect(seasonSpan({ startsOn: "2099-08-25", endsOn: "2099-12-15" }, notes)).toEqual({ start: "2099-08-25", end: "2099-12-15" });
    expect(seasonSpan({ startsOn: "2099-08-25", endsOn: null }, notes)).toEqual({ start: "2099-08-25", end: "2099-11-20" });
    expect(seasonSpan({ startsOn: null, endsOn: null }, notes)).toEqual({ start: "2099-09-03", end: "2099-11-20" });
  });

  it("has null ends when there's nothing to go on", () => {
    expect(seasonSpan({ startsOn: null, endsOn: null }, [])).toEqual({ start: null, end: null });
    expect(seasonSpan({ startsOn: "2099-08-25", endsOn: null }, [])).toEqual({ start: "2099-08-25", end: null });
  });
});

describe("Undo toasts", () => {
  it("name the season, and tell a review from an update", () => {
    expect(describeRow("seasons", { name: "Spring 2027" })).toBe('season "Spring 2027"');
    expect(describeRow("season_notes", { label: "Review", body: "x" })).toBe("season review");
    expect(describeRow("season_notes", { label: null, body: "x" })).toBe("season update");
  });
});
