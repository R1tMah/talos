// Beta candidates' dated views: a person's timeline (order, day grouping, account events,
// in-app messages), day labels (Today, Yesterday, ~approximate), the People list's
// last-activity sort, the Feedback feed and People's summary line.
import { describe, expect, it } from "vitest";
import type { BetaCandidate, BetaEntry } from "@/lib/betaCandidatesData";
import { betaDayLabel } from "@/lib/betaDayLabel";
import { betaFeed } from "@/lib/betaFeed";
import { betaLastActivity } from "@/lib/betaLastActivity";
import { betaTimeline } from "@/lib/betaTimeline";
import type { BetaAccount, InAppFeedback } from "@/lib/betaAccounts";
import { peopleSummary } from "@/lib/people/peopleSummary";

// Midday UTC, so the device's day is the same in any US or European timezone.
const at = (d: string, hh = "12") => `${d}T${hh}:00:00Z`;

const person = (id: string, name: string, added: string, extra: Partial<BetaCandidate> = {}): BetaCandidate => ({
  id, name, contact: null, notes: "", status: "candidate", accountEmail: null, statusChangedAt: null, createdAt: at(added), updatedAt: at(added), ...extra,
});
const entry = (id: string, candidateId: string, kind: BetaEntry["kind"], notedOn: string, createdAt: string, dateApprox = false): BetaEntry => ({
  id, candidateId, kind, body: `${id} body`, notedOn, dateApprox, createdAt,
});

const bruce = person("b", "Bruce", "2026-12-14", { accountEmail: "bruce@example.com" });
const dad = person("d", "Dad", "2026-12-15");
const account: BetaAccount = { email: "bruce@example.com", invitedAt: at("2026-12-15", "10"), userId: "u-bruce", joinedAt: at("2026-12-17", "10"), lastActiveAt: at("2026-12-21") };
const inApp: InAppFeedback[] = [
  { id: "f1", userId: "u-bruce", message: "Chat is slow", path: "/chat", createdAt: at("2026-12-20", "15") },
  { id: "f2", userId: "u-someone", message: "Not Bruce", path: null, createdAt: at("2026-12-20", "16") },
];
const entries: BetaEntry[] = [
  entry("old1", "b", "feedback", "2026-12-18", at("2026-12-22", "09"), true),
  entry("old2", "b", "feedback", "2026-12-18", at("2026-12-22", "10"), true),
  entry("new", "b", "feedback", "2026-12-20", at("2026-12-20", "12")),
  entry("st", "b", "status", "2026-12-15", at("2026-12-15", "11")),
  entry("dad1", "d", "feedback", "2026-12-21", at("2026-12-21")),
];

describe("betaTimeline", () => {
  const days = betaTimeline(bruce, entries, account, inApp);

  it("groups by day, newest day first, and within a day the latest recorded first", () => {
    expect(days.map((d) => d.date)).toEqual(["2026-12-20", "2026-12-18", "2026-12-17", "2026-12-15", "2026-12-14"]);
    expect(days[0].items.map((e) => e.key)).toEqual(["f1", "new"]);
    expect(days[1].items.map((e) => e.key)).toEqual(["old2", "old1"]);
    expect(days[3].items.map((e) => e.key)).toEqual(["st", "invited"]);
  });

  it("adds the account's invite and join and only that user's in-app messages, and never another person's entries", () => {
    const all = days.flatMap((d) => d.items);
    expect(all.find((e) => e.kind === "joined")?.body).toBe("Joined TALOS");
    expect(all.find((e) => e.kind === "added")?.date).toBe("2026-12-14");
    expect(all.map((e) => e.key)).not.toContain("f2");
    expect(all.map((e) => e.key)).not.toContain("dad1");
    expect(all.find((e) => e.key === "new")?.entry?.id).toBe("new");
    expect(all.find((e) => e.key === "f1")?.entry).toBeUndefined();
  });

  it("marks a day approximate only when every event in it is", () => {
    expect(days.find((d) => d.date === "2026-12-18")?.approx).toBe(true);
    expect(days.find((d) => d.date === "2026-12-20")?.approx).toBe(false);
  });

  it("without an account shows just entries and when they were added", () => {
    expect(betaTimeline(bruce, entries, null, inApp).flatMap((d) => d.items.map((e) => e.kind))).toEqual(["feedback", "feedback", "feedback", "status", "added"]);
  });
});

describe("betaDayLabel", () => {
  it("reads Today, Yesterday, a date, and ~ for an approximate day", () => {
    expect(betaDayLabel("2026-12-22", "2026-12-22")).toBe("Today");
    expect(betaDayLabel("2026-12-21", "2026-12-22")).toBe("Yesterday");
    expect(betaDayLabel("2026-12-20", "2026-12-22")).toBe("Dec 20");
    expect(betaDayLabel("2026-12-16", "2026-12-22", true)).toBe("~Dec 16");
    expect(betaDayLabel("2026-12-31", "2027-01-01")).toBe("Yesterday");
  });
});

describe("betaLastActivity", () => {
  it("is the latest noted day, counting the person's in-app messages", () => {
    expect(betaLastActivity(bruce, entries).last).toBe("2026-12-20");
    expect(betaLastActivity(bruce, entries, [{ ...inApp[0], createdAt: at("2026-12-22") }]).last).toBe("2026-12-22");
    expect(betaLastActivity(person("x", "X", "2026-12-01"), entries).last).toBeNull();
  });

  it("sorts people by latest activity, and people with none by when they were added", () => {
    const quiet = person("q", "Quiet", "2026-12-19");
    const older = person("o", "Older", "2026-12-02");
    const order = [older, bruce, quiet, dad]
      .map((c) => ({ c, ...betaLastActivity(c, entries) }))
      .sort((a, b) => b.sortKey.localeCompare(a.sortKey))
      .map((x) => x.c.name);
    expect(order).toEqual(["Dad", "Bruce", "Quiet", "Older"]);
  });
});

describe("betaFeed and peopleSummary", () => {
  const accounts = { byEmail: { "bruce@example.com": account }, inApp };
  const feed = betaFeed([bruce, dad], entries, accounts);

  it("lists feedback entries and linked in-app messages under days, newest first, tagged and named", () => {
    expect(feed.map((d) => [d.date, d.items.map((x) => `${x.candidate.name}:${x.key}${x.inApp ? ":app" : ""}`)])).toEqual([
      ["2026-12-21", ["Dad:dad1"]],
      ["2026-12-20", ["Bruce:f1:app", "Bruce:new"]],
      ["2026-12-18", ["Bruce:old2", "Bruce:old1"]],
    ]);
  });

  it("leaves out status entries and messages from users nobody is linked to", () => {
    const keys = feed.flatMap((d) => d.items.map((x) => x.key));
    expect(keys).not.toContain("st");
    expect(keys).not.toContain("f2");
  });

  it("summarises people, stages and feedback this week", () => {
    const dates = feed.flatMap((d) => d.items.map((x) => x.date));
    expect(peopleSummary([{ stage: "signed_up" }, { stage: "invited" }, { stage: "candidate" }], dates, "2026-12-26")).toBe("3 people · 1 invited · 1 signed up · 5 feedback · 3 this week");
    expect(peopleSummary([{ stage: "candidate" }], [], "2026-12-24")).toBe("1 person · 0 invited · 0 signed up · 0 feedback · 0 this week");
  });
});
