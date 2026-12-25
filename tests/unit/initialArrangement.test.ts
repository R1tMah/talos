// Onboarding's first dashboard: few trackers on come apart into their own cards, many keep the
// seeded groups, Weight and Lifts are always apart, and a tracker's own cards are never split.
import { describe, expect, it } from "vitest";
import { cardAvailable } from "../../lib/cardAvailable";
import { createDraftGroup } from "../../lib/createDraftGroup";
import type { DashboardDraft } from "../../lib/dashboardDraft";
import { groupableCard } from "../../lib/groupableCards";
import { groupCardId } from "../../lib/groupCardId";
import { groupCardShown } from "../../lib/groupCardShown";
import { initialArrangement } from "../../lib/onboarding/initialArrangement";
import { startingPicks } from "../../lib/onboarding/startingPicks";
import { pickDraftTrackers } from "../../lib/pickDraftTrackers";
import { restoreDraftTab } from "../../lib/restoreDraftTab";
import { reorderDashboardSection } from "../../lib/reorderDashboardSection";
import { sectionsWith } from "../../lib/sectionsWith";
import { seedPlan } from "../../lib/seedGroups";
import { ungroupDraftGroup } from "../../lib/ungroupDraftGroup";
import { visibleTabSections } from "../../lib/visibleTabSections";

const beta = (card: string) => cardAvailable(card, false, null);
const among = visibleTabSections(false).flatMap((s) => s.keys as string[]);

/** A new beta account's layout right after the first-load grouping, as the step's draft opens on it. */
function seeded(): DashboardDraft {
  let n = 0;
  const plan = seedPlan({ order: [], groups: [], customJournalIds: [], canHave: beta, newId: () => `g${++n}` });
  return { order: plan.order, groups: plan.steps.map((s) => ({ id: s.id, ...s.values })), homeCards: {}, archived: [] };
}
const opened = (on: string[]) => pickDraftTrackers(seeded(), on, among);
const arranged = (on: string[]) => initialArrangement(opened(on), among, beta);
const names = (d: DashboardDraft) => d.groups.map((g) => g.name).sort();
const groupOf = (d: DashboardDraft, card: string) => d.groups.find((g) => g.memberIds.includes(card))?.id ?? null;

describe("initialArrangement", () => {
  it("few trackers: Weight and Lifts get a card each, a tracker's own cards stay together", () => {
    const d = arranged(startingPicks([], ["shape"]));
    expect(names(seeded())).toContain("Weight");
    expect(names(d)).not.toContain("Weight");
    expect(groupOf(d, "weight")).toBeNull();
    expect(groupOf(d, "lifts")).toBeNull();
    expect(d.groups.find((g) => g.name === "Nutrition")?.memberIds).toEqual(["nutrition", "meals", "foods"]);
    // Released where the group's card was, both on the main section.
    const main = sectionsWith(d.order, d.groups).main;
    expect(main).toContain("weight");
    expect(main).toContain("lifts");
    expect(main).not.toContain(groupCardId(seeded().groups.find((g) => g.name === "Weight")!.id));
  });

  it("Health & fitness with Runs switched on: Weight, Nutrition, Lifts and Runs each get their own card", () => {
    const on = [...startingPicks([], ["shape"]), "runs"];
    expect(on.length).toBe(4);
    const d = arranged(on);
    for (const card of ["weight", "lifts", "runs"]) expect(groupOf(d, card), card).toBeNull();
    // Nutrition's card is its own three, the one tracker's cards kept together.
    expect(d.groups.map((g) => g.name)).not.toContain("Weight");
    expect(d.groups.find((g) => g.name === "Nutrition")?.memberIds).toEqual(["nutrition", "meals", "foods"]);
    expect(sectionsWith(d.order, d.groups).main).toEqual(expect.arrayContaining(["weight", "lifts", "runs"]));
  });

  it("every area: related trackers share a card, Weight and Lifts still apart", () => {
    const d = arranged(startingPicks([], ["shape", "job", "journal", "habits", "other"]));
    expect(groupOf(d, "weight")).toBeNull();
    expect(groupOf(d, "lifts")).toBeNull();
    const recruiting = groupOf(d, "applications");
    expect(recruiting).not.toBeNull();
    expect(groupOf(d, "callbacks")).toBe(recruiting);
    expect(groupOf(d, "leetcode")).toBe(recruiting);
    // A beta account's Journals group would hold Personal alone, so seeding never makes it.
    expect(names(seeded())).not.toContain("Journals");
    expect(d.groups.find((g) => g.name === "Nutrition")?.memberIds).toEqual(["nutrition", "meals", "foods"]);
    expect(d.groups).toEqual(seeded().groups.filter((g) => g.name !== "Weight"));
  });

  it("few trackers: a group that would show one card alone comes apart", () => {
    const d = arranged(["weight", "chess"]);
    expect(groupOf(d, "weight")).toBeNull();
  });

  it("few trackers: a group holding cards nobody picked stays (Recruiting's Resume card, the letters)", () => {
    const d = arranged(startingPicks([], ["job"]));
    expect(names(d)).toEqual(expect.arrayContaining(["Recruiting", "Future Letters"]));
    expect(groupOf(d, "applications")).not.toBeNull();
  });

  it("Health & fitness only: no Recruiting group on Home, not even the Resume card", () => {
    const d = arranged(startingPicks([], ["shape"]));
    const onHome = (g: DashboardDraft["groups"][number]) => g.memberIds.some((m) => groupCardShown(m, new Set(d.archived), false));
    expect(d.groups.filter(onHome).map((g) => g.name)).not.toContain("Recruiting");
    expect(groupCardShown("resume", new Set(d.archived), false)).toBe(false);
  });

  it("Applications on: Recruiting keeps the Resume card beside it", () => {
    const d = arranged(startingPicks([], ["job"]));
    const recruiting = d.groups.find((g) => g.name === "Recruiting")!;
    expect(recruiting.memberIds).toEqual(expect.arrayContaining(["applications", "resume"]));
    expect(groupCardShown("resume", new Set(d.archived), false)).toBe(true);
  });

  // Journals counts every journal's entries, so it follows Personal: without Personal life it would
  // sit on Home at 0 while the Personal card is hidden.
  const onHome = (d: DashboardDraft) => sectionsWith(d.order, d.groups).main.filter((c) => groupCardShown(c, new Set(d.archived), false));

  it("Weight, Nutrition and Career without Personal life: no Journals card on Home", () => {
    const d = arranged(["weight", "nutrition", ...startingPicks([], ["job"])]);
    expect(d.archived).toContain("personal");
    expect(groupCardShown("journal-all", new Set(d.archived), false)).toBe(false);
    expect(onHome(d)).not.toContain("journal-all");
  });

  it("Personal life picked: the Journals card is on Home", () => {
    const d = arranged(["weight", "nutrition", ...startingPicks([], ["journal"])]);
    expect(groupCardShown("journal-all", new Set(d.archived), false)).toBe(true);
    expect(onHome(d)).toContain("journal-all");
  });

  it("restoring Personal brings the Journals card back", () => {
    const hidden = arranged(["weight", "nutrition", ...startingPicks([], ["job"])]);
    expect(onHome(hidden)).not.toContain("journal-all");
    const restored = restoreDraftTab(hidden, "personal", "stay");
    expect(restored.archived).not.toContain("personal");
    expect(onHome(restored)).toContain("journal-all");
  });

  it("many trackers across areas: the other seeded groups stay exactly as they are", () => {
    const notWeight = seeded().groups.filter((g) => g.name !== "Weight");
    expect(arranged(startingPicks([], ["shape", "job"])).groups).toEqual(notWeight);
    const ten = among.slice(0, 10);
    expect(ten.length).toBe(10);
    expect(arranged(ten).groups).toEqual(notWeight);
  });

  it("many trackers: Weight and Lifts still get a card each", () => {
    const d = arranged(startingPicks([], ["shape", "job"]));
    expect(names(d)).not.toContain("Weight");
    expect(groupOf(d, "weight")).toBeNull();
    expect(groupOf(d, "lifts")).toBeNull();
    const main = sectionsWith(d.order, d.groups).main;
    expect(main).toEqual(expect.arrayContaining(["weight", "lifts"]));
  });

  it("many trackers without Lifts: the Weight group is left as seeded", () => {
    const on = startingPicks([], ["shape", "job", "journal"]).filter((k) => k !== "lifts");
    expect(on.length).toBeGreaterThan(4);
    expect(names(arranged(on))).toContain("Weight");
  });

  it("whatever is picked, cards of one tracker never end up apart", () => {
    for (let mask = 0; mask < 1 << among.length; mask++) {
      const on = among.filter((_, i) => mask & (1 << i));
      const d = arranged(on);
      const byTracker = new Map<string, Set<string | null>>();
      for (const g of seeded().groups) for (const m of g.memberIds) {
        const t = groupableCard(m)?.tab;
        if (t) byTracker.set(t, (byTracker.get(t) ?? new Set()).add(groupOf(d, m)));
      }
      for (const [t, holders] of byTracker) expect(holders.size, `${t} split with ${on.join(",")}`).toBe(1);
    }
  });

  it("leaves a group the user made or renamed alone", () => {
    const base = opened(["weight", "lifts"]);
    const renamed = { ...base, groups: base.groups.map((g) => (g.name === "Weight" ? { ...g, name: "Body" } : g)) };
    expect(initialArrangement(renamed, among, beta).groups.map((g) => g.name)).toContain("Body");
  });

  it("the arranged draft stays editable, and later switches move nothing", () => {
    const d = arranged(startingPicks([], ["shape"]));
    const merged = createDraftGroup(d, { id: "mine", name: "Body", icon: "scale", memberIds: ["weight", "lifts"], rows: {} });
    expect(merged.groups.find((g) => g.id === "mine")?.memberIds).toEqual(["weight", "lifts"]);
    const nutrition = d.groups.find((g) => g.name === "Nutrition")!;
    expect(groupOf(ungroupDraftGroup(d, nutrition.id), "meals")).toBeNull();
    const main = sectionsWith(d.order, d.groups).main;
    const reordered = { ...d, order: reorderDashboardSection(d.order, [...main].reverse()) };
    expect(sectionsWith(reordered.order, reordered.groups).main).toEqual([...main].reverse());
    const switched = pickDraftTrackers(pickDraftTrackers(d, [], ["lifts"]), ["lifts"], ["lifts"]);
    expect(switched.order).toEqual(d.order);
    expect(switched.groups).toEqual(d.groups);
  });
});
