// The first Home load turns the old multi-tab screens into groups, and old saved orders keep every card.

import { describe, expect, it } from "vitest";
import { cardAvailable } from "@/lib/cardAvailable";
import { dashboardSections } from "@/lib/dashboardSections";
import { GROUPABLE_CARDS } from "@/lib/groupableCards";
import { groupCardShown } from "@/lib/groupCardShown";
import { journalsGroup } from "@/lib/journalsGroup";
import { expandLegacyIds, expandLegacyOrder } from "@/lib/legacyCards";
import { SEED_MARKER, seedPlan } from "@/lib/seedGroups";
import { sectionsWith } from "@/lib/sectionsWith";
import type { TrackerGroup } from "@/lib/trackerGroup";

let n = 0;
const newId = () => `g${++n}`;
const owner = (card: string) => cardAvailable(card, true, null);
const beta = (card: string) => cardAvailable(card, false, null);
const plan = (order: string[], over: Partial<Parameters<typeof seedPlan>[0]> = {}) =>
  seedPlan({ order, groups: [], customJournalIds: [], canHave: owner, newId: () => `g${++n}`, ...over });
const members = (p: ReturnType<typeof plan>, name: string) => p.steps.find((s) => s.values.name === name)?.values.memberIds;
const g = (id: string, memberIds: string[], name = "Mine"): TrackerGroup => ({ id, name, icon: "grid", memberIds, rows: {} });

describe("old card ids in saved orders", () => {
  it("each old card becomes its new cards, in place", () => {
    expect(expandLegacyOrder(["runs", "recruiting", "chess"])).toEqual(["runs", "applications", "callbacks", "prep", "contacts", "documents", "resume-base", "resume-bank", "resume-templates", "resume-files", "chess"]);
    expect(expandLegacyOrder(["interviews"])).toEqual(["leetcode", "sysdesign", "aiassisted", "behavioral"]);
    expect(expandLegacyOrder(["weight", "letters"])).toEqual(["weight", "lifts", "letters", "letters-opened"]);
    expect(expandLegacyOrder(["journals"], ["j1", "j2"])).toEqual(["personal", "journal:j1", "journal:j2"]);
    expect(expandLegacyOrder(["nutrition", "experiences", "portfolio"])).toEqual([
      "nutrition", "meals", "foods", "experiences", "experiences-done", "portfolio", "portfolio-timeline", "portfolio-experience",
    ]);
  });

  it("a Once-in-a-while marker follows each new card, and other entries are left alone", () => {
    expect(expandLegacyOrder(["@swap/letters", "group:x", "@swap/group:x", "runs", "@swap/learning"])).toEqual([
      "@swap/letters", "@swap/letters-opened", "group:x", "@swap/group:x", "runs", "@swap/learning",
    ]);
  });

  it("no card is lost or doubled, whatever the order", () => {
    const old = ["weight", "nutrition", "recruiting", "interviews", "journals", "experiences", "letters", "portfolio", "runs", "chess", "learning", "reminders"];
    for (const order of [old, [...old].reverse(), [], ["interviews", "interviews"], ["leetcode", "interviews"]]) {
      const out = expandLegacyOrder(order);
      expect(new Set(out).size).toBe(out.length);
      for (const id of order) for (const n of expandLegacyIds([id])) expect(out).toContain(n);
    }
  });

  it("every card an old card can become is a card", () => {
    const ids = new Set(GROUPABLE_CARDS.map((c) => c.id as string));
    for (const old of ["weight", "recruiting", "interviews", "journals", "nutrition", "experiences", "letters", "portfolio"]) {
      for (const id of expandLegacyIds([old])) expect(ids.has(id), `${old} -> ${id}`).toBe(true);
    }
  });
});

describe("seeding groups on the first load", () => {
  it("makes the seven groups, each flat, with the old titles and cards", () => {
    const p = plan([], { customJournalIds: ["j1"] });
    expect(p.steps.map((s) => s.values.name)).toEqual(["Weight", "Recruiting", "Journals", "Nutrition", "Recommendations", "Future Letters", "Portfolio"]);
    expect(members(p, "Weight")).toEqual(["weight", "lifts"]);
    expect(members(p, "Recruiting")).toEqual([
      "applications", "callbacks", "prep", "leetcode", "sysdesign", "aiassisted", "behavioral",
      "contacts", "documents", "resume-base", "resume-bank", "resume-templates", "resume-files",
    ]);
    // Work and Content are categories inside Journals now, not cards.
    expect(members(p, "Journals")).toEqual(["personal", "journal:j1"]);
    expect(members(p, "Nutrition")).toEqual(["nutrition", "meals", "foods"]);
    expect(members(p, "Recommendations")).toEqual(["experiences", "experiences-done"]);
    expect(members(p, "Future Letters")).toEqual(["letters", "letters-opened"]);
    expect(members(p, "Portfolio")).toEqual(["portfolio", "portfolio-timeline", "portfolio-experience"]);
    expect(p.steps.map((s) => s.values.icon)).toEqual(["scale", "briefcase", "book", "utensils", "star", "mail", "globe"]);
    const all = p.steps.flatMap((s) => s.values.memberIds);
    expect(new Set(all).size).toBe(all.length);
    // The other cards (Runs, Chess, Learning, Long-Term Reminders) stay on their own.
    expect(GROUPABLE_CARDS.map((c) => c.id as string).filter((id) => !all.includes(id))).toEqual(["runs", "journal-all", "chess", "learning", "reminders"]);
  });

  it("only the last step saves the marker, so a stopped run is picked up again", () => {
    const p = plan([]);
    expect(p.order).toContain(SEED_MARKER);
    expect(p.steps.at(-1)!.order).toEqual(p.order);
    for (const s of p.steps.slice(0, -1)) expect(s.order).not.toContain(SEED_MARKER);
  });

  it("each group sits where its old card sat, in that card's section", () => {
    const order = ["runs", "nutrition", "weight", "chess", "journals", "recruiting", "@swap/letters"];
    const p = plan(order, { customJournalIds: ["j1"] });
    const groups = p.steps.map((s) => g(s.id, s.values.memberIds, s.values.name));
    const { main, once } = sectionsWith(p.order, groups, ["j1"]);
    const name = (id: string) => groups.find((x) => `group:${x.id}` === id)?.name ?? id;
    // Nutrition, Weight, Journals and Recruiting keep their relative order; Runs and Chess stay between them.
    expect(main.map(name).filter((x) => ["Nutrition", "Weight", "Journals", "Recruiting", "runs", "chess"].includes(x))).toEqual(["runs", "Nutrition", "Weight", "chess", "Journals", "Recruiting"]);
    // Letters was moved out of Once in a while's default, and the group follows it.
    expect(once.map(name)).not.toContain("Future Letters");
    expect(main.map(name)).toContain("Future Letters");
    for (const s of groups) expect([...main, ...once]).toContain(`group:${s.id}`);
  });

  it("Once in a while stays Once in a while: a group of cards that start there starts there", () => {
    const p = plan([]);
    const groups = p.steps.map((s) => g(s.id, s.values.memberIds, s.values.name));
    const { main, once } = sectionsWith(p.order, groups);
    const name = (id: string) => groups.find((x) => `group:${x.id}` === id)?.name ?? id;
    expect(once.map(name)).toEqual(expect.arrayContaining(["Future Letters", "Portfolio", "learning", "reminders"]));
    expect(main.map(name)).not.toContain("Portfolio");
  });

  it("no card leaves the dashboard: every card is a group's member or still free", () => {
    const old = ["weight", "nutrition", "recruiting", "interviews", "journals", "experiences", "letters", "portfolio", "runs", "chess"];
    const p = plan(old, { customJournalIds: ["j1"] });
    const groups = p.steps.map((s) => g(s.id, s.values.memberIds, s.values.name));
    const { main, once } = sectionsWith(p.order, groups, ["j1"]);
    const shown = new Set([...main, ...once]);
    const cards = [...GROUPABLE_CARDS.map((c) => c.id as string), "journal:j1"];
    const inGroup = new Set(groups.flatMap((x) => x.memberIds));
    for (const c of cards) expect(inGroup.has(c) || shown.has(c), c).toBe(true);
    for (const x of groups) expect(shown.has(`group:${x.id}`)).toBe(true);
    expect(inGroup.has("journal:j1")).toBe(true);
  });

  it("a beta user gets no owner-only members, and a group left with one card isn't made", () => {
    const p = plan([], { canHave: beta });
    expect(members(p, "Recruiting")).toEqual([
      "applications", "callbacks", "prep", "leetcode", "sysdesign", "aiassisted",
      "contacts", "documents", "resume-base", "resume-bank", "resume-templates", "resume-files",
    ]);
    expect(members(p, "Journals")).toBeUndefined();
    expect(p.steps.find((s) => s.values.name === "Portfolio")).toBeUndefined();
    expect(members(p, "Journals") ?? []).not.toContain("journal");
    const withCustom = plan([], { canHave: beta, customJournalIds: ["j1"] });
    expect(members(withCustom, "Journals")).toEqual(["personal", "journal:j1"]);
  });

  it("an archived tracker stays in its group: it's the Home page that hides it", () => {
    const p = plan([]);
    expect(members(p, "Weight")).toContain("weight");
    expect(groupCardShown("weight", new Set(["weight"]), true)).toBe(false);
  });

  it("running again changes nothing: cards already in a group stay where they are", () => {
    const first = plan(["weight", "recruiting"]);
    const groups = first.steps.map((s) => g(s.id, s.values.memberIds, s.values.name));
    const again = seedPlan({ order: first.order.filter((id) => id !== SEED_MARKER), groups, customJournalIds: [], canHave: owner, newId });
    expect(again.steps).toEqual([]);
  });

  it("a group the user made before keeps its cards: old cards inside it become the new ones", () => {
    const mine = g("mine", ["recruiting", "runs"], "Job hunt");
    const p = plan(["runs", "recruiting", "group:mine"], { groups: [mine] });
    expect(p.steps[0].id).toBe("mine");
    expect(p.steps[0].values).toMatchObject({ name: "Job hunt", memberIds: ["applications", "callbacks", "prep", "contacts", "documents", "resume-base", "resume-bank", "resume-templates", "resume-files", "runs"] });
    // Its cards aren't seeded again into other groups.
    expect(members(p, "Recruiting")).toEqual(["leetcode", "sysdesign", "aiassisted", "behavioral"]);
    expect(p.steps.flatMap((s) => s.values.memberIds).filter((m) => m === "applications")).toHaveLength(1);
  });

  it("nothing to group still saves the marker", () => {
    const p = plan(["runs"], { canHave: () => false });
    expect(p.steps).toEqual([]);
    expect(p.order).toEqual(["runs", SEED_MARKER]);
  });

  it("the converted order shows each card once", () => {
    const p = plan(["weight", "runs", "weight"]);
    expect(p.order.filter((id) => id === "runs")).toHaveLength(1);
    const { main } = dashboardSections(["runs"], [], p.order);
    expect(main).toEqual(["runs"]);
  });
});

describe("a new custom journal's group", () => {
  it("is the group that holds a journal, if there is one", () => {
    const journals = g("j", ["personal", "journal:abc"], "Journals");
    expect(journalsGroup([g("a", ["weight", "lifts"]), journals])?.id).toBe("j");
    expect(journalsGroup([g("a", ["weight", "lifts"])])).toBeUndefined();
    expect(journalsGroup(null)).toBeUndefined();
    expect(journalsGroup([g("a", ["content", "runs"])])?.id).toBe("a");
  });
});
