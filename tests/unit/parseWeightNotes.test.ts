// Weight > Import from notes: which pasted lines become weigh-ins, and on which dates.

import { describe, expect, it } from "vitest";
import { parseWeightNotes } from "@/lib/parseWeightNotes";
import { buildWeightLog, weightLogText } from "@/lib/weightLog";

const today = "2026-12-26";
const parse = (text: string, latestYear?: number) => parseWeightNotes(text, { today, latestYear });
const pairs = (text: string, latestYear?: number) => parse(text, latestYear).entries.map((e) => [e.date, e.lb]);

describe("parseWeightNotes", () => {
  it("reads the forms people type in notes", () => {
    const r = parse(
      [
        "3/23 195.1",
        "3/24: 194.8 lbs",
        "4/28:186.7",
        "9/12; 169.4",
        "6:18 180.0",
        "- 3/25 - 194.6",
        "Mon 3/30 194.2",
        "Tuesday, March 31st: 193.8",
        "April 1, 2026 193.4 lb",
        "2 Apr 193",
        "2026-04-03 192.9",
        "4/4/26 192.5",
        "4/5/2026 = 192.1",
      ].join("\n"),
    );
    expect(r.skipped).toEqual([]);
    expect(r.entries.map((e) => [e.date, e.lb])).toEqual([
      ["2026-03-23", 195.1], ["2026-03-24", 194.8], ["2026-04-28", 186.7], ["2026-09-12", 169.4], ["2026-06-18", 180],
      ["2026-03-25", 194.6], ["2026-03-30", 194.2], ["2026-03-31", 193.8], ["2026-04-01", 193.4], ["2026-04-02", 193],
      ["2026-04-03", 192.9], ["2026-04-04", 192.5], ["2026-04-05", 192.1],
    ]);
  });

  it("keeps words after the weight as the note, and leaves other lines out with a reason", () => {
    const r = parse("Week 1\n3/23 195.1 (after the flight)\n3/24 194.8 - felt bloated\nWeek 1 average: 195.0\n3/25\n2/30 190\n3/26 19.5\n");
    expect(r.entries.map((e) => e.note)).toEqual(["after the flight", "felt bloated"]);
    expect(r.skipped.map((s) => [s.line, s.reason])).toEqual([
      [1, "Not a date and a weight"],
      [4, "Not a date and a weight"],
      [5, "No weight after the date"],
      [6, "That date doesn't exist"],
      [7, "19.5 doesn't look like a weight"],
    ]);
  });

  it("converts kilograms", () => {
    expect(pairs("3/23 80 kg")).toEqual([["2026-03-23", 176.4]]);
  });

  it("places yearless dates across New Year, oldest first or newest first", () => {
    const oldestFirst = "11/30 200\n12/31 198\n1/2 197\n3/1 195";
    expect(pairs(oldestFirst)).toEqual([["2025-11-30", 200], ["2025-12-31", 198], ["2026-01-02", 197], ["2026-03-01", 195]]);
    const newestFirst = "3/1 195\n1/2 197\n12/31 198\n11/30 200";
    expect(pairs(newestFirst)).toEqual([["2026-03-01", 195], ["2026-01-02", 197], ["2025-12-31", 198], ["2025-11-30", 200]]);
  });

  it("treats a short step back as a line out of order, not a new year", () => {
    expect(pairs("3/1 195\n3/8 194\n2/15 193\n3/22 192").map(([d]) => d)).toEqual(["2026-03-01", "2026-03-08", "2026-02-15", "2026-03-22"]);
  });

  it("never puts the newest weigh-in after today unless told the year", () => {
    expect(parseWeightNotes("12/20 190\n12/28 189", { today: "2026-12-26" }).entries.map((e) => e.date)).toEqual(["2025-12-20", "2025-12-28"]);
    expect(pairs("12/20 190\n12/28 189", 2026).map(([d]) => d)).toEqual(["2026-12-20", "2026-12-28"]);
  });

  it("lets a written year anchor the yearless dates near it", () => {
    expect(pairs("12/30/2024 210\n1/3 209\n1/10 208").map(([d]) => d)).toEqual(["2024-12-30", "2025-01-03", "2025-01-10"]);
    expect(pairs("1/3 209\n1/10/2025 208").map(([d]) => d)).toEqual(["2025-01-03", "2025-01-10"]);
  });

  it("keeps the first line for a day written twice", () => {
    const r = parse("3/23 195.1\n3/23 195.4");
    expect(r.entries.map((e) => e.lb)).toEqual([195.1]);
    expect(r.skipped).toEqual([{ line: 2, text: "3/23 195.4", reason: "Same day as line 1" }]);
  });

  it("says when every date had a year", () => {
    expect(parse("3/23/2026 195").yearGuessed).toBe(false);
    expect(parse("3/23 195").yearGuessed).toBe(true);
  });

  it("reads back Weight's own text export", () => {
    const entries = [
      { id: "a", date: "2025-12-29", time: "08:00", lb: 201.2 },
      { id: "b", date: "2026-01-02", time: "08:00", lb: 200.4, note: "post holidays" },
      { id: "c", date: "2026-01-06", time: "08:00", lb: 199.9 },
    ];
    const text = weightLogText(buildWeightLog({
      entries,
      weeks: [{ week: "2025-12-29", avg: 200.8, days: 2 }, { week: "2026-01-05", avg: 199.9, days: 1 }],
      phases: [{ id: "p", start: "2025-12-29", calories: 1800, description: "From 12/29 eating 1800" }],
      breaks: [{ id: "t", start: "2026-01-03", end: "2026-01-04", label: "Ski trip" }],
      notes: [{ id: "n", date: "2026-01-06", body: "Plateau?" }],
      today,
    }));
    expect(parse(text).entries.map(({ date, lb, note }) => ({ date, lb, note }))).toEqual(
      entries.map(({ date, lb, note }) => ({ date, lb, note })),
    );
  });
});
