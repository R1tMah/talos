import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { callbackCountItems } from "@/lib/interviews/callbackCountItems";
import { eventActionsFor } from "@/lib/interviews/eventActionsFor";
import { eventDetailsFrom } from "@/lib/interviews/eventDetailsFrom";
import { eventOutcomeSummary } from "@/lib/interviews/eventOutcomeSummary";
import { eventPillText } from "@/lib/interviews/eventPillText";
import type { InterviewEvent } from "@/lib/interviews/InterviewEvent";
import { loggedWriteProblem } from "@/lib/recruiting/loggedWriteProblem";
import { mergeLoggedWrites } from "@/lib/interviews/mergeLoggedWrites";
import { opportunityChoicesFrom } from "@/lib/interviews/opportunityChoicesFrom";
import { splitUpcoming } from "@/lib/interviews/splitUpcoming";
import { timeZoneChoices } from "@/lib/interviews/timeZoneChoices";
import { whenFrom } from "@/lib/interviews/whenFrom";
import { whenValuesOf } from "@/lib/interviews/whenValuesOf";
import type { OutcomeMetrics } from "@/lib/prep/PeriodMetrics";
import type { LoggedWriteSaved } from "@/lib/recruiting/parseLoggedWrite";

type Timed = Pick<InterviewEvent, "startsAt" | "durationMinutes" | "date" | "createdAt" | "status"> & { id: string };
const t = (id: string, o: Partial<Timed>): Timed => ({ id, startsAt: null, durationMinutes: null, date: null, createdAt: "2026-12-01T00:00:00Z", status: "scheduled", ...o });

describe("splitUpcoming", () => {
  const now = new Date("2026-12-24T15:00:00Z");
  const today = "2026-12-24";

  it("puts ahead events soonest first and past ones latest first, undated last", () => {
    const events = [
      t("old", { date: "2026-11-01" }),
      t("undated", {}),
      t("tomorrow", { date: "2026-12-25" }),
      t("in-an-hour", { startsAt: "2026-12-24T16:00:00Z", date: "2026-12-24" }),
      t("this-morning", { startsAt: "2026-12-24T09:00:00Z", date: "2026-12-24", durationMinutes: 30 }),
      t("last-week", { date: "2026-12-17" }),
    ];
    const { upcoming, past } = splitUpcoming(events, now, today);
    expect(upcoming.map((e) => e.id)).toEqual(["in-an-hour", "tomorrow"]);
    expect(past.map((e) => e.id)).toEqual(["this-morning", "last-week", "old", "undated"]);
  });

  it("keeps a timed event upcoming until its end, by instant", () => {
    const running = t("running", { startsAt: "2026-12-24T14:30:00Z", durationMinutes: 45, date: "2026-12-24" });
    expect(splitUpcoming([running], now, today).upcoming).toHaveLength(1);
    expect(splitUpcoming([running], new Date("2026-12-24T15:16:00Z"), today).past).toHaveLength(1);
  });

  it("keeps a date-only event of today upcoming all day", () => {
    expect(splitUpcoming([t("today", { date: today })], now, today).upcoming).toHaveLength(1);
  });

  it("puts an event marked held behind, and keeps a canceled one in place by time", () => {
    const { upcoming, past } = splitUpcoming([t("held", { date: today, status: "completed" }), t("canceled", { date: "2026-12-26", status: "canceled" })], now, today);
    expect(past.map((e) => e.id)).toEqual(["held"]);
    expect(upcoming.map((e) => e.id)).toEqual(["canceled"]);
  });
});

describe("eventPillText", () => {
  it("says the status, or a held event's outcome", () => {
    expect(eventPillText({ status: "scheduled", outcome: null }, true)).toBe("Scheduled");
    expect(eventPillText({ status: "scheduled", outcome: "Advanced" }, false)).toBe("Time passed, not marked");
    expect(eventPillText({ status: "canceled", outcome: "Rejected" }, false)).toBe("Canceled");
    expect(eventPillText({ status: "completed", outcome: "Rejected" }, false)).toBe("Rejected");
    expect(eventPillText({ status: "completed", outcome: "  " }, false)).toBe("Held");
    expect(eventPillText({ status: "completed", outcome: null }, false)).toBe("Held");
  });
});

describe("eventActionsFor", () => {
  it("offers only what the status rules allow", () => {
    expect(eventActionsFor({ status: "scheduled" })).toEqual({ reschedule: "Reschedule", cancel: true, markHeld: true });
    expect(eventActionsFor({ status: "canceled" })).toEqual({ reschedule: "Rebook", cancel: false, markHeld: false });
    expect(eventActionsFor({ status: "completed" })).toEqual({ reschedule: null, cancel: false, markHeld: false });
  });
});

describe("mergeLoggedWrites", () => {
  const w = (ids: string[], row: string | null = null): LoggedWriteSaved => ({
    status: "saved", row, out: { status: "saved", row }, actionId: ids.at(-1) ?? null, actionIds: ids,
  });

  it("keeps every action in order and names the last", () => {
    const m = mergeLoggedWrites(w(["a", "b", "c"], "event"), w(["d", "e"], "event2"));
    expect(m.actionIds).toEqual(["a", "b", "c", "d", "e"]);
    expect(m.actionId).toBe("e");
    expect(m.row).toBe("event2");
  });

  it("falls back to the first write's action when the second changed nothing", () => {
    const m = mergeLoggedWrites(w(["a", "b"]), w([]));
    expect(m.actionId).toBe("b");
    expect(m.actionIds).toEqual(["a", "b"]);
  });
});

describe("loggedWriteProblem", () => {
  it("shows the function's sentence for invalid, nothing when saved", () => {
    expect(loggedWriteProblem({ status: "invalid", detail: "A held event can't be canceled." })).toBe("A held event can't be canceled.");
    expect(loggedWriteProblem({ status: "saved", row: null, out: {}, actionId: null, actionIds: [] })).toBeNull();
    expect(loggedWriteProblem({ status: "failed" })).toBe("Couldn’t save. Try again.");
    expect(loggedWriteProblem({ status: "not_found" })).toMatch(/removed meanwhile/);
  });
});

describe("timeZoneChoices", () => {
  it("lists the user's zone first, the device's next, each once, UTC always", () => {
    const out = timeZoneChoices("America/New_York", "Europe/London", ["Asia/Tokyo", "America/New_York", "Europe/London"]);
    expect(out).toEqual(["America/New_York", "Europe/London", "Asia/Tokyo", "UTC"]);
    expect(timeZoneChoices(null, undefined, ["UTC"])).toEqual(["UTC"]);
  });
});

describe("eventOutcomeSummary", () => {
  const zero: OutcomeMetrics = { assessments: 0, interviews: 0, screens: 0, followUps: 0, other: 0, canceled: 0, offersNow: 1 };

  it("says nothing logged when nothing was held or canceled, keeping the offers line", () => {
    expect(eventOutcomeSummary(zero)).toEqual({ nothingLogged: true, lines: ["Offers now: 1"] });
  });

  it("counts a canceled-only period as logged, canceled on its own line", () => {
    const s = eventOutcomeSummary({ ...zero, canceled: 2 });
    expect(s.nothingLogged).toBe(false);
    expect(s.lines).toContain("Canceled: 2");
  });

  it("never reads as a rate or score", () => {
    const s = eventOutcomeSummary({ ...zero, interviews: 3, assessments: 1 });
    for (const l of s.lines) expect(l).not.toMatch(/%|rate|score|per /i);
  });
});

describe("callbackCountItems", () => {
  it("shows Interviews always and only kinds the user has, OA second as OAs", () => {
    expect(callbackCountItems({})).toEqual([{ label: "Interviews", value: 0 }]);
    expect(callbackCountItems({ Recruiter: 2, OA: 5, Interview: 9, Assessment: 0 })).toEqual([
      { label: "Interviews", value: 9 },
      { label: "OAs", value: 5 },
      { label: "Recruiter", value: 2 },
    ]);
  });
});

describe("eventDetailsFrom", () => {
  const blank = { duration: "", roundLabel: "", meetingDetails: "", contactDetails: "", prepNotes: "" };

  it("turns blanks into null and keeps text verbatim", () => {
    expect(eventDetailsFrom(blank)).toEqual({ durationMinutes: null, roundLabel: null, meetingDetails: null, contactDetails: null, prepNotes: null });
    expect(eventDetailsFrom({ ...blank, duration: " 45 ", roundLabel: "  Round 2 ", prepNotes: "  read the\nposting  " })).toEqual({
      durationMinutes: 45, roundLabel: "Round 2", meetingDetails: null, contactDetails: null, prepNotes: "  read the\nposting  ",
    });
  });

  it("refuses a length that isn't 1–1440 whole minutes", () => {
    for (const d of ["0", "1441", "30.5", "abc", "-5"]) expect(eventDetailsFrom({ ...blank, duration: d })).toHaveProperty("problem");
    expect(eventDetailsFrom({ ...blank, duration: "1440" })).toHaveProperty("durationMinutes", 1440);
  });
});

describe("whenFrom", () => {
  it("drops the zone without a time and needs one with it", () => {
    expect(whenFrom({ date: "2027-01-05", time: "", timeZone: "Europe/London" })).toEqual({ date: "2027-01-05", time: null, timeZone: null });
    expect(whenFrom({ date: "2027-01-05", time: "10:00", timeZone: "America/New_York" })).toEqual({ date: "2027-01-05", time: "10:00", timeZone: "America/New_York" });
    expect(whenFrom({ date: "2027-01-05", time: "10:00", timeZone: "" })).toHaveProperty("problem");
    expect(whenFrom({ date: "", time: "", timeZone: "" })).toHaveProperty("problem");
  });
});

describe("whenValuesOf", () => {
  it("starts from the wall clock in the event's own zone, not the user's", () => {
    const e = { date: "2027-03-15", startsAt: "2027-03-15T14:00:00Z", timeZone: "America/New_York" };
    expect(whenValuesOf(e, "Asia/Tokyo")).toEqual({ date: "2027-03-15", time: "10:00", timeZone: "America/New_York" });
    expect(whenValuesOf({ date: "2027-03-15", startsAt: null, timeZone: null }, "Asia/Tokyo")).toEqual({ date: "2027-03-15", time: "", timeZone: "Asia/Tokyo" });
  });
});

describe("opportunityChoicesFrom", () => {
  it("lists open jobs before closed, marks saved ones, and passes the record the functions take", () => {
    const rows = [
      { id: "o3", organization: "Zed", role: "Nurse", stage: "applied" as const, applicationId: "a3", toApplyId: null },
      { id: "o1", organization: "Beta", role: "", stage: "closed" as const, applicationId: "a1", toApplyId: null },
      { id: "o2", organization: "Acme", role: "Teacher", stage: "saved" as const, applicationId: null, toApplyId: "t2" },
    ];
    expect(opportunityChoicesFrom(rows)).toEqual([
      { id: "o2", recordId: "t2", organization: "Acme", ids: ["o2", "t2"], label: "Acme, Teacher (saved)", name: "Acme · Teacher", href: "/tabs/applications/to-apply/t2" },
      { id: "o3", recordId: "a3", organization: "Zed", ids: ["o3", "a3"], label: "Zed, Nurse", name: "Zed · Nurse", href: "/tabs/applications/a3" },
      { id: "o1", recordId: "a1", organization: "Beta", ids: ["o1", "a1"], label: "Beta (closed)", name: "Beta", href: "/tabs/applications/a1" },
    ]);
  });
});

describe("no AI in the events screens", () => {
  it("Callbacks, the event page, the job page's events and the shared period picker never call a model, read journals or reach an API route", () => {
    const files = [
      ...readdirSync("components/interviews").map((f) => `components/interviews/${f}`),
      "components/CallbacksScreen.tsx", "components/resume/JobEventsSection.tsx", "components/resume/LegacyJobEvents.tsx",
      "components/PeriodPicker.tsx", "app/tabs/callbacks/page.tsx", "app/tabs/callbacks/[id]/page.tsx", "app/tabs/callbacks/fields.ts",
    ];
    for (const f of files) expect(readFileSync(f, "utf8"), f).not.toMatch(/journal|season|anthropic|lib\/claude|lib\/ai\/|\/api\/|fetch\(/i);
  });
});
