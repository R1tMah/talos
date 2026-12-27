// The Recruiting overview's pure parts: which trackers it offers as ways in, and what its
// Upcoming list holds and in what order.

import { describe, expect, it } from "vitest";
import type { ContactListItem } from "@/lib/contacts/Contact";
import type { ReminderRow } from "@/lib/contacts/followUpFrom";
import type { InterviewEvent } from "@/lib/interviews/InterviewEvent";
import type { OpportunityRow } from "@/lib/recruiting/OpportunityRow";
import { entryPointLine } from "@/lib/recruiting/overview/entryPointLine";
import { groupOpening } from "@/lib/recruiting/overview/groupOpening";
import { isRecruitingGroup } from "@/lib/recruiting/overview/isRecruitingGroup";
import { overviewEntryPoints } from "@/lib/recruiting/overview/overviewEntryPoints";
import { savedNotApplied } from "@/lib/recruiting/overview/savedNotApplied";
import { upcomingItems } from "@/lib/recruiting/overview/upcomingItems";
import { upcomingWhen } from "@/lib/recruiting/overview/upcomingWhen";
import { SEEDS } from "@/lib/SEEDS";
import { SPECIALIST_TABS } from "@/lib/SPECIALIST_TABS";

const RECRUITING = SEEDS.find((s) => s.name === "Recruiting")!.members as readonly string[];
const ALL_FEATURES = new Set(["google", "plaid", "portfolio", "custom_tools"] as const);

describe("overviewEntryPoints", () => {
  it("offers only Applications and what follows it to a new account with only Applications on", () => {
    const archived = new Set(["callbacks", "leetcode", "sysdesign", "aiassisted", "behavioral"]);
    expect(overviewEntryPoints(RECRUITING, archived, false, null)).toEqual(["applications", "prep", "contacts", "resume"]);
  });

  it("offers everything to the owner with every tracker on, in the group's order", () => {
    expect(overviewEntryPoints(RECRUITING, new Set(), true, ALL_FEATURES)).toEqual(RECRUITING);
  });

  it("keeps Preparation, Contacts and Resume with Applications archived: each has its own switch", () => {
    expect(overviewEntryPoints(RECRUITING, new Set(["applications"]), true, null)).toEqual(RECRUITING.filter((c) => c !== "applications"));
    // Preparation's own log hidden, but LeetCode and the mocks on: Preparation stays, holding them.
    expect(overviewEntryPoints(RECRUITING, new Set(["applications", "prep", "resume"]), true, null)).toEqual(["callbacks", "prep", "contacts"]);
    expect(overviewEntryPoints(RECRUITING, new Set(["applications", "prep", "resume", ...SPECIALIST_TABS]), true, null)).toEqual(["callbacks", "contacts"]);
  });

  it("never offers LeetCode or a mock tracker as a way in of its own: Preparation holds them", () => {
    for (const owner of [true, false]) {
      const entries = overviewEntryPoints(RECRUITING, new Set(), owner, null);
      for (const t of SPECIALIST_TABS) expect(entries, t).not.toContain(t);
      expect(entries).toContain("prep");
    }
  });

  it("offers Preparation for its sections alone only once they're known to be on, Behavioral only to the owner", () => {
    const onlyBehavioral = new Set(["prep", "leetcode", "sysdesign", "aiassisted"]);
    expect(overviewEntryPoints(RECRUITING, onlyBehavioral, false, null)).not.toContain("prep");
    expect(overviewEntryPoints(RECRUITING, onlyBehavioral, true, null)).toContain("prep");
  });

  it("puts Applications first in a regrouped group, keeping the rest in the user's order", () => {
    expect(overviewEntryPoints(["contacts", "weight", "applications", "callbacks"], new Set(), false, null))
      .toEqual(["applications", "contacts", "weight", "callbacks"]);
  });

  it("skips cards no one has any more", () => {
    expect(overviewEntryPoints(["applications", "work", "nope"], new Set(), true, null)).toEqual(["applications"]);
  });

  it("calls a group recruiting by its Applications card, not its name", () => {
    expect(isRecruitingGroup(["callbacks", "applications"])).toBe(true);
    expect(isRecruitingGroup(["callbacks", "prep"])).toBe(false);
  });
});

const NOW = new Date("2026-12-25T15:00:00Z");
const TODAY = "2026-12-25";

const event = (o: Partial<InterviewEvent>): InterviewEvent => ({
  callbackId: "cb", eventId: "ev", company: "Northwind", kind: "Interview", stage: "interview", date: TODAY, startsAt: null,
  timeZone: null, durationMinutes: null, status: "scheduled", statusSaved: true, roundLabel: null, meetingDetails: null,
  contactDetails: null, prepNotes: null, reminderId: null, opportunityId: null, score: null, outcome: null, debrief: "",
  createdAt: "2026-12-01T00:00:00Z", history: [], ...o,
});
const opp = (o: Partial<OpportunityRow>): OpportunityRow => ({
  id: "o", organization: "Contoso", role: "Analyst", link: null, description: null, location: null, employmentType: null,
  capturedOn: "2026-12-01", appliedOn: "2026-12-02", statusLabel: "Applied", stage: "applied", closureReason: null,
  applicationId: "a", toApplyId: null, nextActionReminderId: null, resumeName: null, created: "2026-12-01T00:00:00Z", ...o,
});
const reminder = (id: string, due: string | null, o: Partial<ReminderRow> = {}): [string, ReminderRow] =>
  [id, { id, body: `Do ${id}`, due_date: due, surface_date: null, done_at: null, deleted_at: null, ...o }];
const contact = (id: string, due: string | null, archived = false): ContactListItem => ({
  contact: {
    id, name: `Person ${id}`, organization: null, role: null, kind: null, email: null, phone: null, link: null, notes: null,
    reminderId: `r-${id}`, archived, created: "", updated: "",
  },
  lastContactOn: null,
  followUp: { id: `r-${id}`, body: `Write to ${id}`, due, surface: null },
});

const base = { events: null, opportunities: null, reminders: new Map<string, ReminderRow>(), contacts: null, now: NOW, today: TODAY };

describe("upcomingItems", () => {
  it("keeps events still ahead within two weeks, leaving out canceled, held, past and later ones", () => {
    const items = upcomingItems({
      ...base,
      events: [
        event({ callbackId: "ahead", date: "2026-12-28" }),
        event({ callbackId: "canceled", date: "2026-12-28", status: "canceled" }),
        event({ callbackId: "held", date: TODAY, status: "completed" }),
        event({ callbackId: "past", date: "2026-12-24" }),
        event({ callbackId: "ended", startsAt: "2026-12-25T13:00:00Z", durationMinutes: 60 }),
        event({ callbackId: "edge", date: "2027-01-08" }),
        event({ callbackId: "later", date: "2027-01-09" }),
        event({ callbackId: "undated", date: null }),
      ],
    });
    expect(items.map((i) => i.key)).toEqual(["event:ahead", "event:edge"]);
    expect(items[0]).toMatchObject({ href: "/tabs/callbacks/ahead", title: "Northwind", detail: "Interview" });
  });

  it("names an event by its round when it has one", () => {
    const [item] = upcomingItems({ ...base, events: [event({ roundLabel: "Onsite, round 2" })] });
    expect(item.detail).toBe("Onsite, round 2");
  });

  it("keeps open next actions due by two weeks, overdue included, and links each to its job", () => {
    const items = upcomingItems({
      ...base,
      opportunities: [
        opp({ id: "o1", applicationId: "a1", nextActionReminderId: "late" }),
        opp({ id: "o2", applicationId: null, toApplyId: "t2", stage: "saved", nextActionReminderId: "soon" }),
        opp({ id: "o3", nextActionReminderId: "undated" }),
        opp({ id: "o4", nextActionReminderId: "far" }),
        opp({ id: "o5", nextActionReminderId: "done" }),
        opp({ id: "o6", nextActionReminderId: "gone" }),
        opp({ id: "o7", nextActionReminderId: null }),
      ],
      reminders: new Map([
        reminder("late", "2026-12-20"), reminder("soon", "2026-12-26"), reminder("undated", null), reminder("far", "2027-02-01"),
        reminder("done", TODAY, { done_at: "2026-12-24T00:00:00Z" }), reminder("gone", TODAY, { deleted_at: "2026-12-24T00:00:00Z" }),
      ]),
    });
    expect(items.map((i) => [i.key, i.href, i.detail])).toEqual([
      ["next:o1", "/tabs/applications/a1", "Do late"],
      ["next:o2", "/tabs/applications/to-apply/t2", "Do soon"],
    ]);
  });

  it("keeps contact follow-ups due by two weeks, not an archived contact's", () => {
    const items = upcomingItems({
      ...base,
      contacts: [contact("c1", TODAY), contact("c2", TODAY, true), contact("c3", null), contact("c4", "2027-03-01")],
    });
    expect(items.map((i) => [i.key, i.href, i.title])).toEqual([["follow:c1", "/tabs/contacts/c1", "Person c1"]]);
  });

  it("orders by day, then time with date-only first, then kind, then title", () => {
    const items = upcomingItems({
      ...base,
      events: [
        event({ callbackId: "late-time", date: "2026-12-26", startsAt: "2026-12-26T20:00:00Z" }),
        event({ callbackId: "early-time", date: "2026-12-26", startsAt: "2026-12-26T14:00:00Z" }),
        event({ callbackId: "day-only", date: "2026-12-26", company: "Zed" }),
        event({ callbackId: "today", date: TODAY }),
      ],
      opportunities: [opp({ id: "o1", nextActionReminderId: "r1", organization: "Acme" })],
      reminders: new Map([reminder("r1", "2026-12-26")]),
      contacts: [contact("c1", "2026-12-26"), contact("c0", "2026-12-21")],
    });
    expect(items.map((i) => i.key)).toEqual([
      "follow:c0", "event:today", "event:day-only", "next:o1", "follow:c1", "event:early-time", "event:late-time",
    ]);
  });

  it("gives the same order whatever order the sources come in", () => {
    const events = [event({ callbackId: "b", company: "B" }), event({ callbackId: "a", company: "A" }), event({ callbackId: "a2", company: "A" })];
    const one = upcomingItems({ ...base, events }).map((i) => i.key);
    const two = upcomingItems({ ...base, events: [...events].reverse() }).map((i) => i.key);
    expect(one).toEqual(["event:a", "event:a2", "event:b"]);
    expect(two).toEqual(one);
  });

  it("is empty when every source is off", () => {
    expect(upcomingItems(base)).toEqual([]);
  });
});

describe("savedNotApplied", () => {
  it("lists only saved opportunities, newest saved first", () => {
    const rows = [
      opp({ id: "applied" }),
      opp({ id: "old", stage: "saved", capturedOn: "2026-12-01", applicationId: null, toApplyId: "t1" }),
      opp({ id: "new", stage: "saved", capturedOn: "2026-12-20", applicationId: null, toApplyId: "t2" }),
      opp({ id: "closed", stage: "closed" }),
    ];
    expect(savedNotApplied(rows).map((o) => o.id)).toEqual(["new", "old"]);
  });
});

describe("upcomingWhen", () => {
  it("words a timed event in the user's zone, a date-only one by its day, and reminders as Reminders does", () => {
    expect(upcomingWhen({ kind: "event", day: "2026-12-28", startsAt: "2026-12-28T15:00:00Z", timeZone: "America/New_York" }, "Europe/London", TODAY))
      .toBe("Mon, Dec 28, 15:00 GMT");
    expect(upcomingWhen({ kind: "event", day: TODAY, startsAt: null, timeZone: null }, null, TODAY)).toBe("Today");
    expect(upcomingWhen({ kind: "event", day: "2026-12-28", startsAt: null, timeZone: null }, null, TODAY)).toBe("Mon, Dec 28");
    expect(upcomingWhen({ kind: "next_action", day: "2026-12-20", startsAt: null, timeZone: null }, null, TODAY)).toMatch(/^Overdue, /);
    expect(upcomingWhen({ kind: "follow_up", day: TODAY, startsAt: null, timeZone: null }, null, TODAY)).toBe("Due today");
  });
});

describe("entryPointLine", () => {
  it("says what a tracker keeps, with no counts", () => {
    expect(entryPointLine("applications")).toMatch(/applied/);
    expect(entryPointLine("contacts")).toMatch(/People/);
    expect(entryPointLine("nope")).toBeNull();
  });
});

describe("groupOpening", () => {
  const recruiting = ["applications", "callbacks", "prep"];
  it("puts Overview first on a recruiting group's switch and opens on it", () => {
    expect(groupOpening(null, recruiting, recruiting)).toEqual({ options: ["overview", ...recruiting], current: "overview" });
    expect(groupOpening("overview", recruiting, recruiting).current).toBe("overview");
  });

  it("opens a member named in the link, and the overview when that member is archived or gone", () => {
    expect(groupOpening("callbacks", recruiting, recruiting).current).toBe("callbacks");
    expect(groupOpening("leetcode", recruiting, recruiting).current).toBe("overview");
  });

  it("leaves every other group as it was: no Overview, first member shown", () => {
    const shown = ["meals", "nutrition", "foods"];
    expect(groupOpening(null, ["nutrition"], shown)).toEqual({ options: ["nutrition"], current: "meals" });
    expect(groupOpening("overview", ["nutrition"], shown).current).toBe("meals");
  });

  it("drops the overview once Applications is archived out of the group", () => {
    expect(groupOpening("overview", ["callbacks", "leetcode"], ["callbacks", "leetcode"])).toEqual({ options: ["callbacks", "leetcode"], current: "callbacks" });
  });

  it("opens nothing in a group whose trackers are all hidden", () => {
    expect(groupOpening(null, [], []).current).toBeUndefined();
  });
});
