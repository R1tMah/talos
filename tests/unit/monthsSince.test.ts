import { describe, expect, it } from "vitest";
import { monthsSince } from "@/lib/monthsSince";

describe("monthsSince", () => {
  const months = ["2027/01", "2026/12", "2026/11", "2025/12"];

  it("keeps the cutoff's month and later, in the order given", () => {
    expect(monthsSince(months, new Date("2026-12-15T12:00:00Z"))).toEqual(["2027/01", "2026/12"]);
  });

  it("takes the cutoff's month in UTC", () => {
    // Nov 30 at 11 PM in New York is already December in UTC.
    expect(monthsSince(months, new Date("2026-12-01T04:00:00Z"))).toEqual(["2027/01", "2026/12"]);
    expect(monthsSince(months, new Date("2026-11-30T23:59:00Z"))).toEqual(["2027/01", "2026/12", "2026/11"]);
  });
});
