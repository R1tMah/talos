// 9H: an existing account sees the same Home. Its picks (public.home_cards), its groups' saved
// stats (tracker_groups.rows), untouched cards and untouched groups show the rows they showed
// before 9H. The only changes are the intended label fixes, which say what a row counts and over
// when. The registry below is HOME_CARDS as it was before 9H (548d2ba^1:lib/homeCards.ts).
// LeetCode's and the mocks' cards are now sections of Preparation: their rows live on in
// lib/prep/PREP_TOOL_CARDS.ts, and Preparation's card carries them (`<tool>.<key>`).

import { describe, expect, it } from "vitest";
import { cardStats } from "@/lib/cardStats";
import { defaultGroupStats } from "@/lib/defaultGroupStats";
import { groupStats } from "@/lib/groupStats";
import { cardDef, HOME_CARDS, inheritLegacyPicks, pickKeyedRows, shownRows, type CardConfig } from "@/lib/homeCards";
import { mergeGroupCards } from "@/lib/mergeGroupCards";
import { initialArrangement } from "@/lib/onboarding/initialArrangement";
import { recruitingLanding } from "@/lib/recruiting/overview/recruitingLanding";
import type { DashboardDraft } from "@/lib/dashboardDraft";

/** card, row, label, on by default, headline, notInGroups. */
const BEFORE_9H: [string, string, string, boolean, boolean, boolean][] = [
  ["weight", "latest", "Latest weight", false, true, false],
  ["weight", "thisWeek", "This week's average", true, false, false],
  ["weight", "lastWeek", "Last week's average", true, false, false],
  ["lifts", "week", "Workouts this week", false, true, false],
  ["lifts", "last", "Last workout", true, false, false],
  ["nutrition", "calories", "Calories today", false, true, false],
  ["nutrition", "protein", "Protein today vs target", true, false, false],
  ["nutrition", "target", "Calorie target", true, false, false],
  ["meals", "count", "Saved meals", false, true, false],
  ["foods", "count", "Foods", false, true, false],
  ["runs", "miles", "Miles this week", false, true, false],
  ["runs", "count", "Runs this week", true, false, false],
  ["runs", "last", "Last run", true, false, false],
  ["applications", "total", "Applications", false, true, false],
  ["applications", "statuses", "Applications by status", true, false, true],
  ["callbacks", "interviews", "Interviews", false, true, false],
  ["callbacks", "oas", "Online assessments", true, false, false],
  ["callbacks", "recruiter", "Recruiter calls", true, false, true],
  ["leetcode", "week", "Problems this week", false, true, false],
  ["leetcode", "days", "Days this week", true, false, false],
  ["leetcode", "redo", "Redo queue", true, false, false],
  ["sysdesign", "mocks", "Mocks", false, true, false],
  ["sysdesign", "last", "Last mock", true, false, false],
  ["aiassisted", "mocks", "Mocks", false, true, false],
  ["aiassisted", "last", "Last mock", true, false, false],
  ["behavioral", "score", "Last graded score", false, true, false],
  ["behavioral", "mocks", "Mocks", true, false, false],
  ["behavioral", "last", "Last mock", true, false, false],
  ["personal", "count", "Entries", false, true, false],
  ["personal", "week", "Entries this week", true, false, false],
  ["personal", "last", "Last entry", true, false, false],
  ["learning", "today", "Lessons today", false, true, false],
  ["learning", "next", "Next lesson", true, false, false],
  ["learning", "active", "Active curriculums", true, false, false],
  ["experiences", "pending", "To try", false, true, false],
  ["experiences", "latest", "Latest experience", true, false, false],
  ["experiences", "done", "Experiences logged", true, false, false],
  ["experiences-done", "done", "Experiences logged", false, true, false],
  ["experiences-done", "latest", "Latest experience", true, false, false],
  ["chess", "today", "Today's record", false, true, false],
  ["chess", "rapid", "Rapid rating", true, false, false],
  ["chess", "blitz", "Blitz rating", true, false, false],
  ["chess", "rapidChange", "Rapid rating change today", true, false, false],
  ["longterm", "current", "Current season", true, false, false],
  ["reminders", "count", "Reminders", false, true, false],
  ["reminders", "next", "Next one to show up", true, false, false],
  ["letters", "sealed", "Sealed letters", false, true, false],
  ["letters", "next", "Next to unlock", true, false, false],
  ["letters-opened", "opened", "Opened letters", false, true, false],
  ["letters-opened", "last", "Last one opened", true, false, false],
];

// The label fixes 9H meant to make (docs/recruiting/home-metrics.md, "What changed").
const RELABELED: Record<string, string> = {
  "applications.total": "Applications sent, all time",
  "callbacks.interviews": "Interviews held, all time",
  "callbacks.oas": "Assessments taken, all time",
  "callbacks.recruiter": "Recruiter screens held, all time",
};

const now = (card: string, key: string) => cardStats(card).find((r) => r.key === key);
const defaults = (card: string) => cardDef(card)?.rows.filter((r) => r.on).map((r) => r.key) ?? [];

describe("the stat registry", () => {
  it.each(BEFORE_9H)("%s.%s is still there, on or off and big or not as before", (card, key, label, on, headline, notInGroups) => {
    const row = now(card, key);
    expect(row, `${card}.${key}`).toBeDefined();
    expect(row!.label).toBe(RELABELED[`${card}.${key}`] ?? label);
    expect(!!row!.on).toBe(on);
    expect(!!row!.headline).toBe(headline);
    expect(!!row!.notInGroups).toBe(notInGroups);
  });

  it("every row 9H added to a card that existed starts off, so untouched cards and groups don't gain rows", () => {
    const before = new Set(BEFORE_9H.map(([c, k]) => `${c}.${k}`));
    const existed = new Set(BEFORE_9H.map(([c]) => c));
    const added = HOME_CARDS.flatMap((c) => c.rows.map((r) => ({ card: c.key, ...r }))).filter((r) => existed.has(r.card) && !before.has(`${r.card}.${r.key}`));
    expect(added.map((r) => `${r.card}.${r.key}`)).toEqual([
      "applications.appliedWeek", "applications.applied30", "applications.active", "applications.stages", "applications.offers",
      "callbacks.interviewsMonth", "callbacks.assessmentsMonth", "callbacks.canceledMonth",
    ]);
    expect(added.filter((r) => r.on)).toEqual([]);
  });
});

describe("an existing account", () => {
  // Customized Applications and LeetCode, untouched Callbacks; a custom-named group with saved
  // stats; an untouched seeded Recruiting group; specialist trackers and Behavioral archived.
  const config: CardConfig = { applications: ["total", "statuses"], leetcode: ["redo"] };
  const saved = { id: "g-own", name: "Job hunt", icon: "briefcase", memberIds: ["callbacks", "applications", "leetcode"],
    rows: { stats: [{ card: "callbacks", key: "interviews" }, { card: "applications", key: "total" }, { card: "leetcode", key: "days" }] } };
  const [jobHunt] = mergeGroupCards([saved]);
  const archived = ["sysdesign", "aiassisted", "behavioral"];

  it("keeps each card's rows: picks exactly, untouched cards their old defaults", () => {
    expect([...shownRows("applications", config)]).toEqual(["total", "statuses"]);
    // LeetCode is a section of Preparation now: its picks give way to Preparation's four default rows.
    expect([...shownRows("prep", inheritLegacyPicks(config))]).toEqual(["minutesWeek", "leetcode.week", "leetcode.redo", "mocks.week"]);
    expect([...shownRows("callbacks", config)]).toEqual(["oas", "recruiter"]);
    const rows = ["total", "appliedWeek", "statuses", "applied30", "active", "offers"].map((key) => ({ key, label: key, value: 1 }));
    expect(pickKeyedRows("applications", config, rows).map((r) => r.key)).toEqual(["total", "statuses"]);
    expect(pickKeyedRows("applications", null, rows).map((r) => r.key)).toEqual(["statuses"]);
  });

  it("keeps a group's saved stats in their order, and an untouched recruiting group's old defaults", () => {
    expect(jobHunt.memberIds).toEqual(["callbacks", "applications", "prep"]);
    expect(groupStats(jobHunt.memberIds, jobHunt.rows, defaults)).toEqual({
      stats: [{ card: "callbacks", key: "interviews" }, { card: "applications", key: "total" }, { card: "prep", key: "leetcode.days" }],
      customized: true,
    });
    expect(groupStats(["applications", "callbacks"], {}, defaults).stats.map((s) => `${s.card}.${s.key}`))
      .toEqual(defaultGroupStats(["applications", "callbacks"]).map((s) => `${s.card}.${s.key}`));
    expect(defaultGroupStats(["applications", "callbacks"]).map((s) => `${s.card}.${s.key}`))
      .toEqual(["applications.total", "callbacks.interviews", "callbacks.oas"]);
  });

  it("keeps its layout: the first-dashboard rule never touches a group the user made, even with Career setup's answers", () => {
    const draft = { order: ["group:g-own", "weight"], groups: [jobHunt], archived, cardStats: {} } as unknown as DashboardDraft;
    const out = initialArrangement(draft, ["applications", "callbacks", "leetcode"], () => true, [], { track: "general", modules: ["applications"] });
    expect(out.groups).toEqual(draft.groups);
    expect(out.order).toEqual(draft.order);
  });

  it("opens /tabs/recruiting inside its own group, without moving anything", () => {
    expect(recruitingLanding({ groups: [jobHunt], groupsFailed: false, archived: new Set(archived), archivedFailed: false, owner: true, features: null }))
      .toEqual({ group: "g-own" });
  });
});
