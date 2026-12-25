import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { EVENT_KIND_DEFAULTS } from "@/lib/interviews/EVENT_KIND_DEFAULTS";
import { eventHistoryLines } from "@/lib/interviews/eventHistoryLines";
import { eventKindChoices } from "@/lib/interviews/eventKindChoices";
import { eventKindStage } from "@/lib/interviews/eventKindStage";
import { eventsFrom } from "@/lib/interviews/eventsFrom";
import { eventsOfOpportunity } from "@/lib/interviews/eventsOfOpportunity";
import { eventStatusOf } from "@/lib/interviews/eventStatusOf";
import { eventStatusWord } from "@/lib/interviews/eventStatusWord";
import { eventTimeDisplay } from "@/lib/interviews/eventTimeDisplay";
import { formatEventTime } from "@/lib/interviews/formatEventTime";
import type { CallbackRow, EventChange, EventChangeRow, InterviewEvent, InterviewEventRow } from "@/lib/interviews/InterviewEvent";
import { isUpcomingEvent } from "@/lib/interviews/isUpcomingEvent";
import { orderRounds } from "@/lib/interviews/orderRounds";
import { activityTypeChoices } from "@/lib/prep/activityTypeChoices";
import { effortWords } from "@/lib/prep/effortWords";
import { fmtMinutes } from "@/lib/prep/fmtMinutes";
import { metricsForPeriod } from "@/lib/prep/metricsForPeriod";
import { outcomeWords } from "@/lib/prep/outcomeWords";
import { PREP_ACTIVITY_SUGGESTIONS } from "@/lib/prep/PREP_ACTIVITY_SUGGESTIONS";
import type { PrepActivityTypeRow, PrepEntry, PrepEntryRow } from "@/lib/prep/PrepEntry";
import { prepLogFrom } from "@/lib/prep/prepLogFrom";
import { parseLoggedWrite } from "@/lib/recruiting/parseLoggedWrite";

const cb = (o: Partial<CallbackRow> & { id: string }): CallbackRow => ({
  application_id: null, company: "Acme", created_at: "2026-11-01T12:00:00Z", debrief: null, deleted_at: null, kind: "Interview",
  logical_date: "2026-11-06", outcome: null, score: null, user_id: "u", ...o,
});
const ev = (o: Partial<InterviewEventRow> & { callback_id: string }): InterviewEventRow => ({
  id: `e-${o.callback_id}`, user_id: "u", opportunity_id: null, status: "scheduled", starts_at: null, time_zone: null, duration_minutes: null,
  round_label: null, meeting_details: null, contact_details: null, prep_notes: null, reminder_id: null,
  created_at: "2026-11-01T12:00:00Z", updated_at: "2026-11-01T12:00:00Z", deleted_at: null, ...o,
});
const event = (o: Partial<InterviewEvent>): InterviewEvent => ({
  callbackId: "c", eventId: null, company: "Acme", kind: "Interview", stage: "interview", date: "2026-12-10", startsAt: null, timeZone: null,
  durationMinutes: null, status: "completed", statusSaved: false, roundLabel: null, meetingDetails: null, contactDetails: null, prepNotes: null,
  reminderId: null, opportunityId: null, score: null, outcome: null, debrief: "", createdAt: "2026-12-01T00:00:00Z", history: [], ...o,
});

describe("event kinds", () => {
  it("defaults are neutral, and the old kinds keep their stage: OA is an assessment, Recruiter a screen", () => {
    expect(EVENT_KIND_DEFAULTS.join()).not.toMatch(/OA|LeetCode|technical|coding/i);
    expect(EVENT_KIND_DEFAULTS.map(eventKindStage)).toEqual(["screen", "assessment", "interview", "follow_up"]);
    expect(eventKindStage("OA")).toBe("assessment");
    expect(eventKindStage(" oa ")).toBe("assessment");
    expect(eventKindStage("Recruiter")).toBe("screen");
  });

  it("a kind of the user's own has no stage: not guessed from its words", () => {
    expect(eventKindStage("Technical interview")).toBeNull();
    expect(eventKindStage("Portfolio review")).toBeNull();
  });

  it("choices: defaults first, then kinds the user used, once each, as written", () => {
    expect(eventKindChoices(["OA", "interview", "Panel", "panel", " "])).toEqual([...EVENT_KIND_DEFAULTS, "OA", "Panel"]);
  });
});

describe("event status", () => {
  it("a saved status wins; an old callback reads scheduled only when dated after today", () => {
    expect(eventStatusOf("canceled", "2020-01-01", "2026-12-24")).toBe("canceled");
    expect(eventStatusOf(null, "2026-12-25", "2026-12-24")).toBe("scheduled");
    expect(eventStatusOf(null, "2026-12-24", "2026-12-24")).toBe("completed");
    expect(eventStatusOf(null, null, "2026-12-24")).toBe("completed");
  });

  it("words: a passed, unmarked event isn't called held", () => {
    expect(eventStatusWord("scheduled", true)).toBe("Scheduled");
    expect(eventStatusWord("scheduled", false)).toBe("Time passed, not marked");
    expect(eventStatusWord("completed", false)).toBe("Held");
    expect(eventStatusWord("canceled", true)).toBe("Canceled");
  });
});

describe("time zones", () => {
  it("10:00 New York reads as 10:00 on both sides of the 2027 DST change", () => {
    expect(formatEventTime("2027-03-13T15:00:00Z", "America/New_York")).toBe("Sat, Mar 13, 10:00 EST");
    expect(formatEventTime("2027-03-15T14:00:00Z", "America/New_York")).toBe("Mon, Mar 15, 10:00 EDT");
  });

  it("shown in the user's zone too, only when its wall clock differs", () => {
    const ny = { startsAt: "2027-03-13T15:00:00Z", timeZone: "America/New_York", date: "2027-03-13" };
    expect(eventTimeDisplay(ny, "Europe/London")).toEqual({ event: "Sat, Mar 13, 10:00 EST", yours: "15:00 GMT" });
    expect(eventTimeDisplay(ny, "America/New_York").yours).toBeNull();
    expect(eventTimeDisplay(ny, "America/Detroit").yours).toBeNull();
    expect(eventTimeDisplay(ny, null).yours).toBeNull();
  });

  it("the user's line carries the day when the day differs", () => {
    const tokyo = { startsAt: "2027-03-15T00:00:00Z", timeZone: "Asia/Tokyo", date: "2027-03-15" };
    expect(eventTimeDisplay(tokyo, "America/New_York")).toEqual({ event: "Mon, Mar 15, 09:00 GMT+9", yours: "Sun, Mar 14, 20:00 EDT" });
  });

  it("the gap between US and UK DST changes: same instant, one hour different from usual", () => {
    // Mar 15, 2027: New York is on EDT, London still on GMT, so 10:00 NY is 14:00 London.
    expect(eventTimeDisplay({ startsAt: "2027-03-15T14:00:00Z", timeZone: "America/New_York", date: "2027-03-15" }, "Europe/London").yours).toBe("14:00 GMT");
  });

  it("date-only events show their day and no conversion", () => {
    expect(eventTimeDisplay({ startsAt: null, timeZone: null, date: "2027-03-15" }, "Asia/Tokyo")).toEqual({ event: "Mon, Mar 15", yours: null });
    expect(eventTimeDisplay({ startsAt: null, timeZone: null, date: null }, "Asia/Tokyo")).toEqual({ event: null, yours: null });
  });
});

describe("upcoming vs past", () => {
  it("by instant, through the event's end", () => {
    const e = { startsAt: "2027-03-15T14:00:00Z", durationMinutes: 45, date: "2027-03-15" };
    expect(isUpcomingEvent(e, new Date("2027-03-15T13:59:00Z"), "2027-03-15")).toBe(true);
    expect(isUpcomingEvent(e, new Date("2027-03-15T14:44:00Z"), "2027-03-15")).toBe(true);
    expect(isUpcomingEvent(e, new Date("2027-03-15T14:46:00Z"), "2027-03-15")).toBe(false);
  });

  it("not by date string: a Tokyo morning event is past for a New York user whose day is still the 14th", () => {
    const e = { startsAt: "2027-03-15T00:00:00Z", durationMinutes: null, date: "2027-03-15" };
    expect(isUpcomingEvent(e, new Date("2027-03-15T01:00:00Z"), "2027-03-14")).toBe(false);
  });

  it("date-only: ahead through its whole day; undated is past", () => {
    expect(isUpcomingEvent({ startsAt: null, durationMinutes: null, date: "2027-03-15" }, new Date("2027-03-15T23:00:00Z"), "2027-03-15")).toBe(true);
    expect(isUpcomingEvent({ startsAt: null, durationMinutes: null, date: "2027-03-14" }, new Date(), "2027-03-15")).toBe(false);
    expect(isUpcomingEvent({ startsAt: null, durationMinutes: null, date: null }, new Date(), "2027-03-15")).toBe(false);
  });
});

describe("rounds and history", () => {
  it("rounds by instant, date-only at the start of their day, undated last, ties by when logged", () => {
    const rounds = orderRounds([
      { id: "undated", startsAt: null, date: null, createdAt: "1" },
      { id: "late", startsAt: "2027-03-15T20:00:00Z", date: "2027-03-15", createdAt: "1" },
      { id: "dayOnly", startsAt: null, date: "2027-03-15", createdAt: "1" },
      { id: "early", startsAt: "2027-03-10T09:00:00Z", date: "2027-03-10", createdAt: "2" },
      { id: "earlyTwin", startsAt: "2027-03-10T09:00:00Z", date: "2027-03-10", createdAt: "1" },
    ]);
    expect(rounds.map((r) => r.id)).toEqual(["earlyTwin", "early", "dayOnly", "late", "undated"]);
  });

  it("history lines keep each time in the zone it was set in, oldest first, notes verbatim", () => {
    const changes: EventChange[] = [
      { id: "3", change: "canceled", fromDate: "2027-03-17", fromStartsAt: "2027-03-17T09:30:00Z", fromTimeZone: "Europe/London", toDate: null, toStartsAt: null, toTimeZone: null, note: " Filled. ", createdAt: "2026-12-03" },
      { id: "1", change: "scheduled", fromDate: null, fromStartsAt: null, fromTimeZone: null, toDate: "2027-03-15", toStartsAt: "2027-03-15T14:00:00Z", toTimeZone: "America/New_York", note: null, createdAt: "2026-12-01" },
      { id: "2", change: "rescheduled", fromDate: "2027-03-15", fromStartsAt: "2027-03-15T14:00:00Z", fromTimeZone: "America/New_York", toDate: "2027-03-17", toStartsAt: "2027-03-17T09:30:00Z", toTimeZone: "Europe/London", note: null, createdAt: "2026-12-02" },
    ];
    expect(eventHistoryLines(changes).map((l) => [l.text, l.note])).toEqual([
      ["Scheduled for Mon, Mar 15, 10:00 EDT", null],
      ["Moved from Mon, Mar 15, 10:00 EDT to Wed, Mar 17, 09:30 GMT", null],
      ["Canceled", " Filled. "],
    ]);
  });

  it("a reschedule of a date-only event reads by day", () => {
    const [line] = eventHistoryLines([{ id: "1", change: "rescheduled", fromDate: "2026-11-06", fromStartsAt: null, fromTimeZone: null, toDate: "2026-11-08", toStartsAt: null, toTimeZone: null, note: null, createdAt: "x" }]);
    expect(line.text).toBe("Moved from Fri, Nov 6 to Sun, Nov 8");
  });
});

describe("eventsFrom: callbacks read as events", () => {
  const changeRow = (o: Partial<EventChangeRow> & { id: string; callback_id: string }): EventChangeRow => ({
    user_id: "u", event_id: "e", change: "scheduled", from_date: null, from_starts_at: null, from_time_zone: null, to_date: null,
    to_starts_at: null, to_time_zone: null, note: null, created_at: "2026-12-01", deleted_at: null, ...o,
  });

  it("an old callback with no event row keeps its fields, reads its status from the date and its opportunity from the map", () => {
    const [old] = eventsFrom([cb({ id: "a", kind: "OA", score: "508/600", debrief: "  verbatim\n", application_id: "app" })], [], [],
      [{ callback_id: "a", opportunity_id: "opp" }], "2026-12-24");
    expect(old).toMatchObject({ eventId: null, kind: "OA", stage: "assessment", status: "completed", statusSaved: false, score: "508/600",
      debrief: "  verbatim\n", opportunityId: "opp", startsAt: null, history: [] });
  });

  it("an event row adds its fields; removed event rows, history rows and callbacks are skipped", () => {
    const out = eventsFrom(
      [cb({ id: "a", logical_date: "2027-03-15" }), cb({ id: "gone", deleted_at: "x" })],
      [ev({ callback_id: "a", status: "canceled", starts_at: "2027-03-15T14:00:00Z", time_zone: "America/New_York", round_label: "Final" })],
      [changeRow({ id: "h2", callback_id: "a", change: "canceled", created_at: "2026-12-02" }), changeRow({ id: "h1", callback_id: "a", created_at: "2026-12-01" }),
        changeRow({ id: "undone", callback_id: "a", change: "rescheduled", deleted_at: "x" })],
      [], "2026-12-24");
    expect(out).toHaveLength(1);
    expect(out[0]).toMatchObject({ status: "canceled", statusSaved: true, roundLabel: "Final", timeZone: "America/New_York" });
    expect(out[0].history.map((h) => h.id)).toEqual(["h1", "h2"]);
  });

  it("a removed event row (Undo of its insert) reads as the old callback again", () => {
    const [e] = eventsFrom([cb({ id: "a", logical_date: "2027-01-01" })], [ev({ callback_id: "a", status: "canceled", deleted_at: "x" })], [], [], "2026-12-24");
    expect([e.eventId, e.status, e.statusSaved]).toEqual([null, "scheduled", false]);
  });

  it("one opportunity's events, in round order", () => {
    const events = [event({ callbackId: "2", opportunityId: "o", date: "2027-01-02" }), event({ callbackId: "x", opportunityId: "other" }), event({ callbackId: "1", opportunityId: "o", date: "2027-01-01" })];
    expect(eventsOfOpportunity(events, "o").map((e) => e.callbackId)).toEqual(["1", "2"]);
  });
});

describe("preparation log", () => {
  const typeRow = (o: Partial<PrepActivityTypeRow> & { id: string; name: string; position: number }): PrepActivityTypeRow => ({
    user_id: "u", archived_at: null, created_at: "2026-12-01", updated_at: "2026-12-01", deleted_at: null, ...o,
  });
  const entryRow = (o: Partial<PrepEntryRow> & { id: string; activity_type_id: string }): PrepEntryRow => ({
    user_id: "u", logical_date: "2026-12-20", duration_minutes: null, quantity: null, unit: null, notes: null, resources: null, opportunity_id: null,
    created_at: "2026-12-20T10:00:00Z", updated_at: "2026-12-20T10:00:00Z", deleted_at: null, ...o,
  });

  it("no types yet: the four neutral suggestions, by name", () => {
    expect(activityTypeChoices([])).toEqual(PREP_ACTIVITY_SUGGESTIONS.map((name) => ({ id: null, name })));
    expect(PREP_ACTIVITY_SUGGESTIONS.join()).not.toMatch(/LeetCode|system design|mock/i);
  });

  it("with types: live ones in the user's order; all archived means an empty picker, not suggestions", () => {
    const log = prepLogFrom([typeRow({ id: "b", name: "B", position: 2 }), typeRow({ id: "a", name: "A", position: 1 }), typeRow({ id: "z", name: "Z", position: 3, archived_at: "x" })], []);
    expect(activityTypeChoices(log.types)).toEqual([{ id: "a", name: "A" }, { id: "b", name: "B" }]);
    expect(activityTypeChoices(prepLogFrom([typeRow({ id: "z", name: "Z", position: 1, archived_at: "x" })], []).types)).toEqual([]);
  });

  it("entries read their type's current name by id, archived types included; removed entries are skipped", () => {
    const log = prepLogFrom(
      [typeRow({ id: "t", name: "Mock interviews (renamed)", position: 1, archived_at: "x" })],
      [entryRow({ id: "1", activity_type_id: "t", quantity: 3 as never, notes: "  kept\n" }), entryRow({ id: "2", activity_type_id: "t", deleted_at: "x" })],
    );
    expect(log.entries).toHaveLength(1);
    expect(log.entries[0]).toMatchObject({ typeName: "Mock interviews (renamed)", quantity: 3, notes: "  kept\n" });
  });
});

describe("effort vs outcome over a period", () => {
  const period = { from: "2026-12-01", to: "2026-12-31" };
  const entry = (o: Partial<PrepEntry>): PrepEntry => ({
    id: "e", date: "2026-12-10", typeId: "t", typeName: "Interview practice", durationMinutes: null, quantity: null, unit: null, notes: null,
    resources: null, opportunityId: null, createdAt: "x", ...o,
  });

  it("effort counts entries and minutes in the period only, per activity and per unit", () => {
    const m = metricsForPeriod({
      period, today: "2026-12-24", events: [], opportunities: [],
      entries: [entry({ durationMinutes: 30 }), entry({ durationMinutes: 45, typeId: "r", typeName: "Role research" }), entry({ quantity: 3, unit: "pages" }),
        entry({ date: "2026-11-30", durationMinutes: 600 })],
    });
    expect([m.effort.entries, m.effort.minutes]).toEqual([3, 75]);
    expect(m.effort.byActivity).toEqual([{ typeId: "t", name: "Interview practice", entries: 2, minutes: 30 }, { typeId: "r", name: "Role research", entries: 1, minutes: 45 }]);
    expect(m.effort.amounts).toEqual([{ unit: "pages", total: 3 }]);
    expect(effortWords(m.effort)).toEqual(["3 entries logged · 1 h 15 min"]);
  });

  it("outcomes count held events in the period: canceled apart, passed-but-unmarked not at all, OA as an assessment", () => {
    const m = metricsForPeriod({
      period, today: "2026-12-24", entries: [],
      events: [
        event({ kind: "OA", stage: "assessment" }),
        event({ kind: "Assessment", stage: "assessment", status: "canceled" }),
        event({ stage: "interview" }),
        event({ stage: "interview", status: "canceled" }),
        event({ stage: "interview", status: "scheduled" }),
        event({ stage: "interview", date: "2027-01-01" }),
        event({ stage: "screen" }),
        event({ kind: "Panel", stage: null }),
      ],
      opportunities: [{ stage: "offer", closureReason: null, appliedOn: "2026-09-01" }, { stage: "closed", closureReason: "accepted", appliedOn: null },
        { stage: "closed", closureReason: "rejected", appliedOn: "2026-09-01" }, { stage: "interview", closureReason: null, appliedOn: "2026-09-01" }],
    });
    expect(m.outcomes).toEqual({ assessments: 1, interviews: 1, screens: 1, followUps: 0, other: 1, canceled: 2, offersNow: 2 });
    expect(outcomeWords(m.outcomes)).toEqual(["Assessments: 1", "Interviews: 1", "Recruiter screens: 1", "Other events: 1", "Canceled: 2", "Offers now: 2"]);
  });

  it("nothing logged says so, never 'no effort'; specialist counts show only for modules passed in", () => {
    const empty = metricsForPeriod({ period, today: "2026-12-24", entries: [], events: [], opportunities: [] });
    expect(empty.effort.nothingLogged).toBe(true);
    expect(effortWords(empty.effort)).toEqual(["Nothing logged"]);
    expect(effortWords(empty.effort).join()).not.toMatch(/no effort|lazy|only|should/i);
    const swe = metricsForPeriod({ period, today: "2026-12-24", entries: [], events: [], opportunities: [], specialist: { leetcode: 4, sysdesign: 0 } });
    expect(swe.effort.nothingLogged).toBe(false);
    expect(effortWords(swe.effort)).toEqual(["Preparation log: nothing logged", "LeetCode: 4 problems logged", "System design mocks: 0 logged"]);
    const zeroes = metricsForPeriod({ period, today: "2026-12-24", entries: [], events: [], opportunities: [], specialist: { leetcode: 0 } });
    expect(effortWords(zeroes.effort)).toEqual(["Nothing logged"]);
  });

  it("effort and outcomes stay apart: no combined score, ratio or rate anywhere in the result", () => {
    const m = metricsForPeriod({ period, today: "2026-12-24", entries: [entry({ durationMinutes: 30 })], events: [event({})], opportunities: [] });
    expect(Object.keys(m).sort()).toEqual(["effort", "outcomes", "period"]);
    const keys = (o: unknown): string[] => (o && typeof o === "object" ? Object.entries(o).flatMap(([k, v]) => [k, ...keys(v)]) : []);
    expect(keys(m).filter((k) => /score|ratio|rate|streak|perHour|perDay/i.test(k))).toEqual([]);
  });

  it("minutes read plainly", () => {
    expect([fmtMinutes(45), fmtMinutes(120), fmtMinutes(135)]).toEqual(["45 min", "2 h", "2 h 15 min"]);
  });
});

describe("parseLoggedWrite", () => {
  it("missing function → unavailable; conflict carries the existing row; action ids in order, the last named", () => {
    expect(parseLoggedWrite({ data: null, error: { code: "PGRST202" } })).toEqual({ status: "unavailable" });
    expect(parseLoggedWrite({ data: { status: "conflict", existing: { id: "t" } }, error: null })).toEqual({ status: "conflict", existing: { id: "t" } });
    expect(parseLoggedWrite({ data: { status: "invalid", detail: "A date is required." }, error: null })).toEqual({ status: "invalid", detail: "A date is required." });
    const saved = parseLoggedWrite({ data: { status: "saved", row: { id: "r" }, action_id: "b", action_ids: ["a", "b"] }, error: null });
    expect(saved).toMatchObject({ status: "saved", actionId: "b", actionIds: ["a", "b"] });
    expect(parseLoggedWrite({ data: { status: "saved", row: null, action_id: "z" }, error: null })).toMatchObject({ actionIds: ["z"] });
    expect(parseLoggedWrite({ data: { status: "saved", row: null, action_id: null, action_ids: [] }, error: null })).toMatchObject({ actionId: null, actionIds: [] });
    expect(parseLoggedWrite({ data: null, error: { code: "500" } })).toEqual({ status: "failed" });
  });
});

describe("privacy", () => {
  it("nothing in 9E's data layer reads journals or seasons, or calls a model", () => {
    for (const dir of ["lib/interviews", "lib/prep"]) {
      for (const f of readdirSync(dir)) {
        const src = readFileSync(join(dir, f), "utf8");
        expect(src, `${dir}/${f}`).not.toMatch(/journal|season|anthropic|lib\/claude/i);
      }
    }
  });
});
