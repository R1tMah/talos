// Onboarding's first dashboard: few trackers on come apart into their own cards, many keep the
// seeded groups, Weight and Lifts are always apart, and a tracker's own cards are never split.
import { describe, expect, it } from "vitest";
import { cardAvailable } from "../../lib/cardAvailable";
import type { CareerSetup } from "../../lib/careerSetup/CareerSetup";
import { DEFAULT_CAREER_SETUP } from "../../lib/careerSetup/DEFAULT_CAREER_SETUP";
import { setCareerTrack } from "../../lib/careerSetup/setCareerTrack";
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
    expect(groupOf(d, "prep")).toBe(recruiting);
    // A beta account's Journals group would hold Personal alone, so seeding never makes it.
    expect(names(seeded())).not.toContain("Journals");
    expect(d.groups.find((g) => g.name === "Nutrition")?.memberIds).toEqual(["nutrition", "meals", "foods"]);
    expect(d.groups).toEqual(seeded().groups.filter((g) => g.name !== "Weight"));
  });

  it("few trackers: a group that would show one card alone comes apart", () => {
    const d = arranged(["weight", "chess"]);
    expect(groupOf(d, "weight")).toBeNull();
  });

  it("few trackers: a group holding cards nobody picked stays (the letters); Recruiting's picks come apart", () => {
    const d = arranged(startingPicks([], ["job"]));
    expect(names(d)).toContain("Future Letters");
    expect(names(d)).not.toContain("Recruiting");
    expect(groupOf(d, "applications")).toBeNull();
    expect(groupOf(d, "callbacks")).toBeNull();
  });

  it("Health & fitness only: no Recruiting group on Home, not even the Resume card", () => {
    const d = arranged(startingPicks([], ["shape"]));
    const onHome = (g: DashboardDraft["groups"][number]) => g.memberIds.some((m) => groupCardShown(m, new Set(d.archived), false));
    expect(d.groups.filter(onHome).map((g) => g.name)).not.toContain("Recruiting");
    expect(groupCardShown("resume", new Set(d.archived), false)).toBe(false);
  });

  it("Applications on: Resume, Preparation and Contacts show only when picked, each its own switch", () => {
    const d = arranged(startingPicks([], ["job"]));
    for (const card of ["prep", "contacts", "resume"]) {
      expect(d.archived, card).toContain(card);
      expect(groupCardShown(card, new Set(d.archived), false), card).toBe(false);
    }
    const picked = arranged([...startingPicks([], ["job"]), "resume"]);
    expect(groupCardShown("resume", new Set(picked.archived), false)).toBe(true);
    expect(groupCardShown("prep", new Set(picked.archived), false)).toBe(false);
  });

  it("Applications off: Contacts and Preparation still show when picked", () => {
    const d = arranged(["weight", "contacts", "prep"]);
    expect(d.archived).toContain("applications");
    expect(groupCardShown("applications", new Set(d.archived), false)).toBe(false);
    expect(groupCardShown("contacts", new Set(d.archived), false)).toBe(true);
    expect(groupCardShown("prep", new Set(d.archived), false)).toBe(true);
    expect(groupCardShown("resume", new Set(d.archived), false)).toBe(false);
  });

  // Journals (every journal's entries) is one card, behind Personal's switch. It used to be two cards,
  // Personal and Journals, and Home showed both.
  const onHome = (d: DashboardDraft) => sectionsWith(d.order, d.groups).main
    .flatMap((c) => d.groups.find((g) => groupCardId(g.id) === c)?.memberIds ?? [c])
    .filter((c) => groupCardShown(c, new Set(d.archived), false));
  const journalCards = (d: DashboardDraft) => onHome(d).filter((c) => groupableCard(c)?.href.startsWith("/tabs/journals") || c.startsWith("journal"));

  it("Weight, Nutrition and Career without Personal life: no Journals card on Home", () => {
    const d = arranged(["weight", "nutrition", ...startingPicks([], ["job"])]);
    expect(d.archived).toContain("personal");
    expect(journalCards(d)).toEqual([]);
  });

  it("Personal life picked: one Journals card on Home", () => {
    const d = arranged(["weight", "nutrition", ...startingPicks([], ["journal"])]);
    expect(journalCards(d)).toEqual(["personal"]);
    expect(groupableCard("personal")).toMatchObject({ title: "Journals", href: "/tabs/journals" });
  });

  it("restoring Personal brings the one Journals card back", () => {
    const hidden = arranged(["weight", "nutrition", ...startingPicks([], ["job"])]);
    expect(journalCards(hidden)).toEqual([]);
    const restored = restoreDraftTab(hidden, "personal", "stay");
    expect(restored.archived).not.toContain("personal");
    expect(journalCards(restored)).toEqual(["personal"]);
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

// The recruiting template (9H-02): with Career picked, Recruiting is laid out from the Career
// setup's answers, focused or broad, and only on an untouched seeded group.
describe("initialArrangement with the Career setup", () => {
  const withCareer = (career: CareerSetup, intents: string[], extra: string[] = []) =>
    initialArrangement(opened([...startingPicks([], intents, [], career), ...extra]), among, beta, [], career);
  const sections = (d: DashboardDraft) => sectionsWith(d.order, d.groups);
  const recruitingOf = (d: DashboardDraft) => d.groups.find((g) => g.name === "Recruiting");
  const all = { track: "general" as const, modules: ["applications", "callbacks", "prep", "contacts", "resume"] };

  it("focused, skipped or general: Applications and Callbacks get their own cards; unpicked modules are switched off", () => {
    const d = withCareer(DEFAULT_CAREER_SETUP, ["job"]);
    expect(recruitingOf(d)).toBeUndefined();
    expect(sections(d).main).toEqual(expect.arrayContaining(["applications", "callbacks"]));
    for (const card of ["prep", "contacts", "resume"]) {
      expect(groupOf(d, card), card).toBeNull();
      expect(d.archived, card).toContain(card);
      expect(groupCardShown(card, new Set(d.archived), false), card).toBe(false);
    }
    // Nothing technical on Home.
    for (const card of ["leetcode", "sysdesign", "aiassisted"]) expect(groupCardShown(card, new Set(d.archived), false), card).toBe(false);
  });

  it("focused with modules picked: each picked module gets its own card on the Dashboard", () => {
    const d = withCareer(all, ["job", "journal"]);
    expect(recruitingOf(d)).toBeUndefined();
    expect(sections(d).main).toEqual(expect.arrayContaining(["applications", "callbacks", "prep", "contacts", "resume"]));
  });

  it("focused software engineering: the specialist trackers are on, inside one Preparation card of its own", () => {
    const d = withCareer(setCareerTrack(DEFAULT_CAREER_SETUP, "swe", among), ["job"]);
    for (const tool of ["leetcode", "sysdesign", "aiassisted"]) expect(d.archived, tool).not.toContain(tool);
    // Preparation itself wasn't picked, but its sections keep its card.
    expect(d.archived).toContain("prep");
    expect(groupCardShown("prep", new Set(d.archived), false)).toBe(true);
    expect(sections(d).main).toContain("prep");
    expect(sections(d).main).not.toContain("leetcode");
  });

  it("broad: one compact Recruiting group showing what was picked, the rest switched off", () => {
    const career = { track: "general" as const, modules: ["applications", "callbacks", "contacts"] };
    const d = withCareer(career, ["job", "shape", "journal"]);
    const recruiting = recruitingOf(d)!;
    expect(recruiting.memberIds.filter((m) => groupCardShown(m, new Set(d.archived), false))).toEqual(["applications", "callbacks", "contacts"]);
    expect(sections(d).main).toContain(groupCardId(recruiting.id));
    expect(d.archived).toEqual(expect.arrayContaining(["prep", "resume"]));
    expect(sections(d).once).not.toEqual(expect.arrayContaining(["prep"]));
    // The other areas follow the usual rules: Weight and Lifts apart, Nutrition kept whole.
    expect(groupOf(d, "weight")).toBeNull();
    expect(d.groups.find((g) => g.name === "Nutrition")?.memberIds).toEqual(["nutrition", "meals", "foods"]);
  });

  it("broad with a single career card: no group of one", () => {
    const d = withCareer({ track: "general", modules: ["applications"] }, ["job", "shape"], ["runs"]);
    expect(recruitingOf(d)).toBeUndefined();
    expect(sections(d).main).toContain("applications");
  });

  it("leaves a Recruiting group the user renamed or changed exactly as it was", () => {
    const base = opened(startingPicks([], ["job"]));
    const recruiting = base.groups.find((g) => g.name === "Recruiting")!;
    const renamed = { ...base, groups: base.groups.map((g) => (g === recruiting ? { ...g, name: "Job hunt" } : g)) };
    expect(initialArrangement(renamed, among, beta, [], DEFAULT_CAREER_SETUP)).toEqual(renamed);
    const grown = { ...base, groups: base.groups.map((g) => (g === recruiting ? { ...g, memberIds: [...g.memberIds, "chess"] } : g)) };
    const kept = initialArrangement(grown, among, beta, [], DEFAULT_CAREER_SETUP);
    expect(kept.groups.find((g) => g.id === recruiting.id)).toEqual(grown.groups.find((g) => g.id === recruiting.id));
    expect(kept.order).toEqual(grown.order);
  });

  it("without Career picked, nothing changes from the rules before the setup", () => {
    for (const intents of [["shape"], ["journal"], ["shape", "journal"]]) {
      const on = startingPicks([], intents);
      expect(initialArrangement(opened(on), among, beta, [], null)).toEqual(arranged(on));
    }
  });

  it("whatever is picked with the setup, cards of one tracker never end up apart", () => {
    for (const career of [DEFAULT_CAREER_SETUP, all, setCareerTrack(all, "swe", among)]) {
      for (let mask = 0; mask < 1 << 6; mask++) {
        const others = ["weight", "nutrition", "lifts", "runs", "personal", "chess"].filter((_, i) => mask & (1 << i));
        const d = initialArrangement(opened([...startingPicks([], ["job"], [], career), ...others]), among, beta, [], career);
        expect(groupOf(d, "meals")).toBe(groupOf(d, "nutrition"));
        expect(groupOf(d, "foods")).toBe(groupOf(d, "nutrition"));
        // Every card is still somewhere: in the order or in a group, exactly once.
        const placed = [...d.order, ...d.groups.flatMap((g) => g.memberIds)].filter((c) => c === "applications");
        expect(placed).toEqual(["applications"]);
      }
    }
  });
});
