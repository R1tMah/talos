// The tracker picker on onboarding's dashboard: switches are draft changes that move nothing, the
// draft opens on the starting picks, and Continue with nothing touched saves only those picks.
import { describe, expect, it } from "vitest";
import { createDraftGroup } from "../../lib/createDraftGroup";
import type { DashboardDraft } from "../../lib/dashboardDraft";
import { dashboardDraftChanges } from "../../lib/dashboardDraftChanges";
import { groupCardShown } from "../../lib/groupCardShown";
import { moveDraftCard } from "../../lib/moveDraftCard";
import { startingPicks } from "../../lib/onboarding/startingPicks";
import { pickDraftTrackers } from "../../lib/pickDraftTrackers";
import { SEED_MARKER } from "../../lib/seedGroups";
import { sectionsWith } from "../../lib/sectionsWith";
import { visibleTabSections } from "../../lib/visibleTabSections";

const A = "aaaaaaaa-0000-4000-8000-000000000000";
const blank: DashboardDraft = { order: [SEED_MARKER], groups: [], homeCards: {}, archived: ["chess"] };
const saved = moveDraftCard(createDraftGroup(blank, { id: A, name: "Body", icon: "grid", memberIds: ["weight", "runs"], rows: {} }), "lifts", "once");

describe("pickDraftTrackers", () => {
  it("archives the trackers in `among` that aren't on, shows those that are, and leaves the rest", () => {
    const d = pickDraftTrackers(saved, ["runs"], ["runs", "lifts", "leetcode"]);
    expect(d.archived).toEqual(["chess", "leetcode", "lifts"]);
    expect(pickDraftTrackers(d, ["chess", "lifts"], ["chess", "lifts"]).archived).toEqual(["leetcode"]);
  });

  it("moves nothing: a tracker switched off and on is back in its group or section", () => {
    const off = pickDraftTrackers(pickDraftTrackers(saved, [], ["lifts", "runs"]), [], ["lifts"]);
    const on = pickDraftTrackers(off, ["lifts", "runs"], ["lifts", "runs"]);
    expect(on.order).toEqual(saved.order);
    expect(on.groups).toEqual(saved.groups);
    expect(sectionsWith(on.order, on.groups).once).toEqual(sectionsWith(saved.order, saved.groups).once);
    expect(on.archived).toEqual(saved.archived);
  });

  it("answers the same draft when nothing changes, so React skips the render", () => {
    expect(pickDraftTrackers(saved, ["runs"], ["runs"])).toBe(saved);
  });
});

describe("opening onboarding's draft on the starting picks", () => {
  const among = visibleTabSections(false).flatMap((s) => s.keys as string[]);
  const start = pickDraftTrackers(saved, startingPicks([], ["shape"]), among);

  it("turns on what the intents pick, and nothing the user can't switch", () => {
    for (const k of startingPicks([], ["shape"])) expect(start.archived).not.toContain(k);
    for (const k of among.filter((k) => !startingPicks([], ["shape"]).includes(k))) expect(start.archived).toContain(k);
    expect(start.archived.every((k) => among.includes(k) || saved.archived.includes(k))).toBe(true);
  });

  it("Continue with nothing touched saves only the picks: same order, no groups, no stat picks", () => {
    const args = dashboardDraftChanges(saved, start)!;
    expect(args.p_card_ids).toEqual(saved.order);
    expect(args.p_groups).toEqual([]);
    expect(args.p_removed_group_ids).toEqual([]);
    expect(args.p_home_cards).toBeNull();
    expect(args.p_archive.length + args.p_unarchive.length).toBeGreaterThan(0);
    // Back has nothing to ask about: nothing changed since the draft opened.
    expect(dashboardDraftChanges(start, start)).toBeNull();
  });

  it("a return visit whose picks were saved saves nothing at all", () => {
    const back = pickDraftTrackers(start, startingPicks(among.filter((k) => !start.archived.includes(k)), ["shape"]), among);
    expect(dashboardDraftChanges(start, back)).toBeNull();
  });
});

describe("Lifts' own switch in onboarding's picker", () => {
  const among = visibleTabSections(false).flatMap((s) => s.keys as string[]);
  const shown = (d: DashboardDraft, card: string) => groupCardShown(card, new Set(d.archived), false);

  it("Nutrition and Lifts on, Weight off: the Lifts card shows and Weight's doesn't, and Continue archives weight alone of the three", () => {
    const d = pickDraftTrackers(saved, ["nutrition", "lifts"], among);
    expect([shown(d, "lifts"), shown(d, "nutrition"), shown(d, "weight")]).toEqual([true, true, false]);
    const args = dashboardDraftChanges(saved, d)!;
    expect(args.p_archive).toContain("weight");
    expect(args.p_archive).not.toContain("lifts");
  });

  it("switching Lifts off hides its card, and on again brings it back", () => {
    const on = pickDraftTrackers(saved, ["lifts"], among);
    const off = pickDraftTrackers(on, [], ["lifts"]);
    expect([shown(on, "lifts"), shown(off, "lifts"), shown(pickDraftTrackers(off, ["lifts"], ["lifts"]), "lifts")]).toEqual([true, false, true]);
    expect(dashboardDraftChanges(on, off)!.p_archive).toEqual(["lifts"]);
  });
});
