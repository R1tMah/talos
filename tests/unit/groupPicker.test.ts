import { describe, expect, it } from "vitest";
import { createDraftGroup } from "../../lib/createDraftGroup";
import type { DashboardDraft } from "../../lib/dashboardDraft";
import { editDraftGroup } from "../../lib/editDraftGroup";
import { groupableCard } from "../../lib/groupableCards";
import { oneShotGroupChange } from "../../lib/oneShotGroupChange";
import { sectionsWith } from "../../lib/sectionsWith";
import { trackerPickerSections } from "../../lib/trackerPickerSections";
import { ungroupDraftGroup } from "../../lib/ungroupDraftGroup";

const A = "aaaaaaaa-0000-4000-8000-000000000000";
const B = "bbbbbbbb-0000-4000-8000-000000000000";
const group = (id: string, name: string, memberIds: string[], rows = {}) => ({ id, name, icon: "grid", memberIds, rows });
const titleOf = (id: string) => groupableCard(id)?.title ?? id;
const blank: DashboardDraft = { order: [], groups: [], homeCards: null, archived: [] };
// Fitness holds Weight and Runs, Gym holds Lifts; Learning was moved up from Once in a while, Nutrition down to it.
const layout = createDraftGroup(createDraftGroup(blank, group(A, "Fitness", ["weight", "runs"])), group(B, "Gym", ["lifts"]));
const order = [...layout.order, "learning", "@swap/learning", "@swap/nutrition"];
const offered = ["weight", "runs", "lifts", "nutrition", "meals", "learning", "letters"];

describe("the group sheet's list of trackers", () => {
  const sections = (editing?: string) => trackerPickerSections({ offered, groups: layout.groups, order, editing, titleOf });

  it("lists each tracker once, by where it is now: each group by name, then the dashboard, then Once in a while", () => {
    const got = sections();
    expect(got.map((s) => s.label)).toEqual(["In Fitness", "In Gym", "On your dashboard", "Once in a while"]);
    expect(got.map((s) => s.trackers.map((t) => t.id))).toEqual([["weight", "runs"], ["lifts"], ["meals", "learning"], ["nutrition", "letters"]]);
    expect(got.flatMap((s) => s.trackers.map((t) => t.id)).sort()).toEqual([...offered].sort());
  });

  it("says which group a tracker is in now, except the group being edited, which comes first", () => {
    const fresh = sections();
    expect(fresh[0].trackers[0]).toEqual({ id: "weight", title: "Weight", from: "Fitness" });
    expect(fresh[2].trackers[0].from).toBeNull();
    const editingGym = sections(B);
    expect(editingGym[0]).toEqual({ key: `group:${B}`, label: "In this group", name: "Gym", own: true, trackers: [{ id: "lifts", title: "Lifts", from: null }] });
    expect(editingGym[1].trackers[0].from).toBe("Fitness");
  });

  it("never offers a group's card, a card not offered (archived), or an empty section", () => {
    const got = trackerPickerSections({ offered: ["weight", "meals", `group:${B}`], groups: layout.groups, order, titleOf });
    expect(got.map((s) => [s.label, s.trackers.map((t) => t.id)])).toEqual([["In Fitness", ["weight"]], ["On your dashboard", ["meals"]]]);
  });
});

describe("the group page's Edit group", () => {
  it("can take members from another group, in one save; a group it empties goes", () => {
    const change = oneShotGroupChange(layout.order, layout.groups, (d) => editDraftGroup(d, B, { name: "Gym", icon: "grid", memberIds: ["lifts", "weight", "runs"], rows: {} }));
    expect(change!.args.p_groups).toEqual([{ id: B, name: "Gym", icon: "grid", member_ids: ["lifts", "weight", "runs"], rows: {} }]);
    expect(change!.args.p_removed_group_ids).toEqual([A]);
    expect(sectionsWith(change!.order, [group(B, "Gym", ["lifts", "weight", "runs"])]).main).not.toContain(`group:${A}`);
    // Picks and the archive are left alone.
    expect(change!.args.p_home_cards).toBeNull();
    expect([change!.args.p_archive, change!.args.p_unarchive]).toEqual([[], []]);
  });

  it("ungroups in one save, and saves nothing when nothing changed", () => {
    const change = oneShotGroupChange(layout.order, layout.groups, (d) => ungroupDraftGroup(d, A));
    expect(change!.args.p_removed_group_ids).toEqual([A]);
    expect(sectionsWith(change!.order, [layout.groups[1]]).main.slice(0, 3)).toEqual(["weight", "runs", `group:${B}`]);
    expect(oneShotGroupChange(layout.order, layout.groups, (d) => d)).toBeNull();
  });
});

describe("a group's stats, as the sheet saves them, through the draft", () => {
  const stats = { stats: [{ card: "runs", key: "miles" }, { card: "weight", key: "thisWeek" }, { card: "lifts", key: "week" }] };

  it("are kept in order when a group is made or edited, less a member's that left", () => {
    const made = createDraftGroup(blank, group(A, "Fitness", ["weight", "runs", "lifts"], stats));
    expect(made.groups[0].rows).toEqual(stats);
    const edited = editDraftGroup(made, A, { name: "Fitness", icon: "grid", memberIds: ["runs", "weight"], rows: stats });
    expect(edited.groups[0].rows).toEqual({ stats: stats.stats.slice(0, 2) });
  });

  it("lose only the stats of a member another group takes", () => {
    const made = createDraftGroup(blank, group(A, "Fitness", ["weight", "runs", "lifts"], stats));
    const taken = createDraftGroup(made, group(B, "Gym", ["lifts", "chess"]));
    expect(taken.groups[0].rows).toEqual({ stats: stats.stats.slice(0, 2) });
  });
});
