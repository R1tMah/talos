// The preparation log screen's pure pieces (9E-02/03/05/06): the period it reads, which
// specialist counts it may show, how an entry reads, job matching, and the Log sheet's checks.

import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { movedTypeOrder } from "@/lib/prep/movedTypeOrder";
import { prepActivityLines } from "@/lib/prep/prepActivityLines";
import { prepEntryAmount } from "@/lib/prep/prepEntryAmount";
import { prepEntryForm, type PrepEntryDraft } from "@/lib/prep/prepEntryForm";
import { prepJobOf } from "@/lib/prep/prepJobOf";
import { opportunityChoicesFrom } from "@/lib/interviews/opportunityChoicesFrom";
import { prepModulesOn } from "@/lib/prep/prepModulesOn";
import { metricPeriod } from "@/lib/prep/metricPeriod";
import { loggedWriteProblem } from "@/lib/recruiting/loggedWriteProblem";

describe("metricPeriod", () => {
  it("this week is Monday to Sunday around today", () => {
    expect(metricPeriod("week", "2026-12-24")).toEqual({ from: "2026-12-21", to: "2026-12-27" });
    expect(metricPeriod("week", "2026-12-21")).toEqual({ from: "2026-12-21", to: "2026-12-27" });
    expect(metricPeriod("week", "2026-12-27")).toEqual({ from: "2026-12-21", to: "2026-12-27" });
  });

  it("this month is the 1st to the last day, leap years included", () => {
    expect(metricPeriod("month", "2026-12-24")).toEqual({ from: "2026-12-01", to: "2026-12-31" });
    expect(metricPeriod("month", "2028-02-10")).toEqual({ from: "2028-02-01", to: "2028-02-29" });
    expect(metricPeriod("month", "2027-02-10")).toEqual({ from: "2027-02-01", to: "2027-02-28" });
    expect(metricPeriod("month", "2027-04-30")).toEqual({ from: "2027-04-01", to: "2027-04-30" });
  });

  it("a custom range is read forwards, and a missing end is the other end", () => {
    expect(metricPeriod("pick", "2026-12-24", { from: "2026-11-01", to: "2026-11-15" })).toEqual({ from: "2026-11-01", to: "2026-11-15" });
    expect(metricPeriod("pick", "2026-12-24", { from: "2026-11-15", to: "2026-11-01" })).toEqual({ from: "2026-11-01", to: "2026-11-15" });
    expect(metricPeriod("pick", "2026-12-24", { from: "2026-11-15", to: "" })).toEqual({ from: "2026-11-15", to: "2026-11-15" });
    expect(metricPeriod("pick", "2026-12-24", { from: "", to: "" })).toEqual({ from: "2026-12-24", to: "2026-12-24" });
  });
});

describe("prepModulesOn", () => {
  it("counts only the specialist trackers that are on, Behavioral for the owner alone, and none while unknown", () => {
    expect(prepModulesOn(new Set(), false)).toEqual(["leetcode", "sysdesign", "aiassisted"]);
    expect(prepModulesOn(new Set(), true)).toEqual(["leetcode", "sysdesign", "aiassisted", "behavioral"]);
    expect(prepModulesOn(new Set(["leetcode", "aiassisted", "runs"]), false)).toEqual(["sysdesign"]);
    expect(prepModulesOn(new Set(["leetcode", "sysdesign", "aiassisted", "behavioral"]), true)).toEqual([]);
    expect(prepModulesOn(null, true)).toEqual([]);
  });
});

describe("prepEntryAmount", () => {
  it("minutes, amount with or without a unit, or nothing", () => {
    expect(prepEntryAmount({ durationMinutes: 30, quantity: 1, unit: "piece" })).toBe("30 min · 1 piece");
    expect(prepEntryAmount({ durationMinutes: 120, quantity: null, unit: null })).toBe("2 h");
    expect(prepEntryAmount({ durationMinutes: null, quantity: 3, unit: null })).toBe("3");
    expect(prepEntryAmount({ durationMinutes: null, quantity: null, unit: null })).toBe("");
  });
});

describe("jobs", () => {
  const jobs = opportunityChoicesFrom([
    { id: "t1", organization: "City Library", role: "Library Assistant", stage: "applied", applicationId: "a1", toApplyId: "t1" },
    { id: "a2", organization: "Museum", role: "", stage: "applied", applicationId: "a2", toApplyId: null },
    { id: "t3", organization: "", role: "", stage: "saved", applicationId: null, toApplyId: "t3" },
  ]);

  it("the same list as the event picker, passing the application's id once applied, else the to-apply row's", () => {
    expect(jobs.map((j) => [j.name, j.recordId])).toEqual([["Untitled job", "t3"], ["City Library · Library Assistant", "a1"], ["Museum", "a2"]]);
  });

  it("an entry matches its job by any of the job's ids, and an unknown id matches none", () => {
    expect(prepJobOf("t1", jobs)?.id).toBe("t1");
    // Logged against the application before an earlier to-apply row was linked to it.
    expect(prepJobOf("a1", jobs)?.id).toBe("t1");
    expect(prepJobOf("gone", jobs)).toBeNull();
    expect(prepJobOf(null, jobs)).toBeNull();
  });
});

describe("prepEntryForm", () => {
  const types = [{ id: "ty1", name: "Role research" }];
  const draft = (d: Partial<PrepEntryDraft>): PrepEntryDraft => ({
    date: "2026-12-24", activity: { id: "ty1" }, minutes: "", amount: "", unit: "", notes: "", resources: "", ...d,
  });
  const err = (d: Partial<PrepEntryDraft>) => {
    const r = prepEntryForm(draft(d), types);
    return r.ok ? null : r.error;
  };

  it("an entry needs only a date and an activity", () => {
    expect(prepEntryForm(draft({}), types)).toEqual({
      ok: true, activity: { id: "ty1" },
      input: { date: "2026-12-24", durationMinutes: null, quantity: null, unit: null, notes: null, resources: null },
    });
  });

  it("a typed name that's already a type (any case) logs as that type; a new one goes by name", () => {
    expect(prepEntryForm(draft({ activity: { name: "  role RESEARCH " } }), types)).toMatchObject({ activity: { id: "ty1" } });
    expect(prepEntryForm(draft({ activity: { name: " Mock interview " } }), types)).toMatchObject({ activity: { name: "Mock interview" } });
    expect(err({ activity: { name: "   " } })).toBe("Pick or type an activity.");
    expect(err({ activity: null })).toBe("Pick or type an activity.");
    expect(err({ activity: { name: "x".repeat(61) } })).toMatch(/60/);
  });

  it("minutes, amount and unit within the database's limits", () => {
    expect(prepEntryForm(draft({ minutes: "30", amount: "1", unit: " piece " }), types)).toMatchObject({ input: { durationMinutes: 30, quantity: 1, unit: "piece" } });
    expect(prepEntryForm(draft({ amount: "2,5" }), types)).toMatchObject({ input: { quantity: 2.5 } });
    for (const m of ["0", "1441", "1.5", "abc"]) expect(err({ minutes: m }), m).toMatch(/Minutes/);
    for (const a of ["0", "-1", "100001", "x"]) expect(err({ amount: a }), a).toMatch(/amount/);
    expect(err({ unit: "piece" })).toMatch(/Add an amount/);
    expect(err({ amount: "1", unit: "u".repeat(31) })).toMatch(/30/);
    expect(err({ date: "" })).toBe("Pick a date.");
  });

  it("notes and resources are kept exactly as typed, and empty ones are left out", () => {
    const notes = "  Asked about\n  the STAR method  ";
    expect(prepEntryForm(draft({ notes, resources: "https://example.org" }), types)).toMatchObject({ input: { notes, resources: "https://example.org" } });
    expect(prepEntryForm(draft({ notes: "  \n " }), types)).toMatchObject({ input: { notes: null } });
    expect(err({ notes: "n".repeat(20_001) })).toMatch(/20,000/);
    expect(err({ resources: "r".repeat(5_001) })).toMatch(/5,000/);
  });
});

describe("summary lines", () => {
  it("per activity and per unit, as logged", () => {
    expect(prepActivityLines({
      byActivity: [{ typeId: "a", name: "Interview practice", entries: 2, minutes: 90 }, { typeId: "b", name: "Portfolio work", entries: 1, minutes: 0 }],
      amounts: [{ unit: "piece", total: 1 }, { unit: null, total: 3 }],
    })).toEqual({ activities: ["Interview practice: 2 entries · 1 h 30 min", "Portfolio work: 1 entry"], amounts: ["1 piece", "3 (no unit)"] });
  });

  it("no ratio, rate, streak, target or encouragement in anything the screen says", () => {
    const words = [
      ...prepActivityLines({ byActivity: [{ typeId: "a", name: "X", entries: 1, minutes: 5 }], amounts: [{ unit: "u", total: 1 }] }).activities,
      loggedWriteProblem({ status: "failed" }), loggedWriteProblem({ status: "unavailable" }), loggedWriteProblem({ status: "not_found" }),
    ].join(" ");
    expect(words).not.toMatch(/\bratio|\brate\b|streak|target|great|keep it up|%|per day|productiv/i);
  });
});

describe("loggedWriteProblem", () => {
  it("shows the database's own sentence when it gave one", () => {
    expect(loggedWriteProblem({ status: "invalid", detail: "Minutes are 1 to 1440." })).toBe("Minutes are 1 to 1440.");
    expect(loggedWriteProblem({ status: "conflict", existing: null })).toMatch(/already/);
    expect(loggedWriteProblem({ status: "not_found" }, "activity")).toMatch(/activity/);
  });
});

describe("movedTypeOrder", () => {
  const t = (id: string, position: number, archived = false) => ({ id, name: id, position, archived });
  const types = [t("a", 1), t("x", 2, true), t("b", 3), t("c", 4)];

  it("swaps with the shown neighbour, leaving archived ones where they are", () => {
    expect(movedTypeOrder(types, "b", -1)).toEqual(["b", "x", "a", "c"]);
    expect(movedTypeOrder(types, "b", 1)).toEqual(["a", "x", "c", "b"]);
  });

  it("can't move past either end, or move an archived one", () => {
    expect(movedTypeOrder(types, "a", -1)).toBeNull();
    expect(movedTypeOrder(types, "c", 1)).toBeNull();
    expect(movedTypeOrder(types, "x", 1)).toBeNull();
  });
});

describe("no AI", () => {
  it("the Preparation screens never call a model, read journals or seasons, or reach an API route", () => {
    for (const f of readdirSync("components/prep")) {
      const src = readFileSync(`components/prep/${f}`, "utf8");
      expect(src, f).not.toMatch(/journal|season|anthropic|lib\/claude|lib\/ai\/|\/api\/|fetch\(/i);
    }
  });
});
