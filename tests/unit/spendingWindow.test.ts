// The spending window as a setting: the day Spending counts from and the rolling view's
// length, checked as the database checks them, and the summaries they drive.

import { describe, expect, it } from "vitest";
import { DEFAULT_WINDOW, monthSummary, rollingStart, rollingSummary, windowProblem, type Spend } from "@/lib/spending";

const spend = (date: string, amount: number): Spend => ({ id: date, date, time: "12:00", amount, what: "x", category: "Other", note: null });

describe("the spending window", () => {
  it("defaults to the values that used to be fixed", () => {
    expect(DEFAULT_WINDOW).toEqual({ since: "2026-10-25", days: 30 });
  });

  it("a whole number of days from 1 to 365, and a start day", () => {
    expect(windowProblem("2026-01-01", 7)).toBeNull();
    expect(windowProblem("2026-01-01", 1)).toBeNull();
    expect(windowProblem("2026-01-01", 365)).toBeNull();
    for (const days of [0, 366, 7.5, null, "7"]) expect(windowProblem("2026-01-01", days)).toBe("The rolling view is 1 to 365 days.");
    for (const since of ["", null, "Jan 1"]) expect(windowProblem(since, 7)).toBe("Pick the day Spending starts counting from.");
  });

  it("a 7-day rolling view covers today and the 6 days before", () => {
    const rows = [spend("2026-11-24", 5), spend("2026-11-25", 10), spend("2026-12-01", 20)];
    expect(rollingStart("2026-12-01", 7, "")).toBe("2026-11-25");
    expect(rollingSummary(rows, "2026-12-01", 7, "")).toMatchObject({ from: "2026-11-25", days: 7, total: 30, perDay: 4.29 });
  });

  it("an earlier start day counts back-filled entries the old fixed day ignored", () => {
    const rows = [spend("2026-10-10", 50), spend("2026-10-30", 10)];
    expect(monthSummary(rows, "2026-10", "2026-11-05").total).toBe(10);
    expect(monthSummary(rows, "2026-10", "2026-11-05", "2026-10-01")).toMatchObject({ total: 60, perDay: 1.94 });
  });
});
