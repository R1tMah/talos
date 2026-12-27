import { describe, expect, it } from "vitest";
import { createDraftGroup } from "../../lib/createDraftGroup";
import type { DashboardDraft } from "../../lib/dashboardDraft";
import { dashboardDraftChanges } from "../../lib/dashboardDraftChanges";
import { editDraftGroup } from "../../lib/editDraftGroup";
import { GROUPABLE_CARDS } from "../../lib/groupableCards";
import { moveDraftCard } from "../../lib/moveDraftCard";
import { restoreDraftTab } from "../../lib/restoreDraftTab";
import { sectionsWith } from "../../lib/sectionsWith";
import { setDraftArchived } from "../../lib/setDraftArchived";
import { setDraftCardRows } from "../../lib/setDraftCardRows";
import { ungroupDraftGroup } from "../../lib/ungroupDraftGroup";
import { unarchiveGroupChoices } from "../../lib/unarchiveGroupChoices";

const A = "aaaaaaaa-0000-4000-8000-000000000000";
const B = "bbbbbbbb-0000-4000-8000-000000000000";
const H = "cccccccc-0000-4000-8000-000000000000";
const DAILY = GROUPABLE_CARDS.filter((c) => !("once" in c)).map((c) => c.id as string);
const ONCE = GROUPABLE_CARDS.filter((c) => "once" in c).map((c) => c.id as string);
const group = (id: string, name: string, memberIds: string[], rows = {}) => ({ id, name, icon: "grid", memberIds, rows });
const blank: DashboardDraft = { order: [], groups: [], homeCards: {}, archived: [] };
/** What Home shows: each section's cards in order (a grouped card is inside its group's card). */
const shown = (d: DashboardDraft) => {
  const { main, once } = sectionsWith(d.order, d.groups);
  return { main, once };
};
const without = (ids: string[], gone: string[]) => ids.filter((id) => !gone.includes(id));

// Weight and Runs in A, Lifts and Chess in B; Nutrition on its own.
const start = createDraftGroup(createDraftGroup(blank, group(A, "Body", ["weight", "runs"], { runs: ["last"] })), group(B, "Gym", ["lifts", "chess"]));

describe("a new group", () => {
  it("takes its members from any group; a group it empties goes; the rest stays put", () => {
    expect(shown(start).main.slice(0, 3)).toEqual([`group:${A}`, `group:${B}`, "nutrition"]);
    const next = createDraftGroup(start, group(H, "Health", ["weight", "lifts", "chess", "nutrition"]));
    // A keeps Runs (and its picks for Runs); B lost both members and is gone.
    expect(next.groups).toEqual([group(A, "Body", ["runs"], { runs: ["last"] }), group(H, "Health", ["weight", "lifts", "chess", "nutrition"])]);
    // Health lands where its first member showed (A's card, which stays, right after it); B's slot goes.
    expect(shown(next).main.slice(0, 3)).toEqual([`group:${H}`, `group:${A}`, "meals"]);
    expect(shown(next).main).toEqual([`group:${H}`, `group:${A}`, ...without(DAILY, ["weight", "runs", "lifts", "chess", "nutrition"])]);
    expect(next.order).not.toContain(`group:${B}`);
    expect(shown(next).once).toEqual(ONCE);
  });

  it("takes the slot of the group it empties when that group held its first member", () => {
    const next = createDraftGroup(start, group(H, "Health", ["lifts", "chess", "weight"]));
    expect(next.groups.map((g) => g.id)).toEqual([A, H]);
    expect(shown(next).main.slice(0, 3)).toEqual([`group:${A}`, `group:${H}`, "nutrition"]);
  });

  it("made in Once in a while stays there", () => {
    const next = createDraftGroup(blank, group(H, "Later", ["letters", "learning"]));
    expect(shown(next).once).toEqual(["reminders", "recurring", `group:${H}`, ...without(ONCE, ["learning", "reminders", "recurring", "letters"])]);
    expect(shown(next).main).toEqual(DAILY);
  });

  it("refuses to nest a group", () => {
    expect(() => createDraftGroup(start, group(H, "Nest", [`group:${A}`, "nutrition"]))).toThrow(/another group/);
  });
});

describe("editing a group", () => {
  it("renames, re-icons and reorders members", () => {
    const next = editDraftGroup(start, A, { name: "Body 2", icon: "scale", memberIds: ["runs", "weight"], rows: { runs: ["last"] } });
    expect(next.groups[0]).toEqual({ id: A, name: "Body 2", icon: "scale", memberIds: ["runs", "weight"], rows: { runs: ["last"] } });
    expect(next.order).toEqual(start.order);
  });

  it("adds a member from another group, which goes if that empties it", () => {
    const one = editDraftGroup(start, A, { name: "Body", icon: "grid", memberIds: ["weight", "runs", "lifts"], rows: {} });
    expect(one.groups).toEqual([group(A, "Body", ["weight", "runs", "lifts"]), group(B, "Gym", ["chess"])]);
    const two = editDraftGroup(one, A, { name: "Body", icon: "grid", memberIds: ["weight", "runs", "lifts", "chess"], rows: {} });
    expect(two.groups.map((g) => g.id)).toEqual([A]);
    expect(shown(two).main.slice(0, 2)).toEqual([`group:${A}`, "nutrition"]);
  });

  it("adds a free card, which leaves its own slot", () => {
    const next = editDraftGroup(start, A, { name: "Body", icon: "grid", memberIds: ["weight", "runs", "learning"], rows: {} });
    expect(shown(next).once).toEqual(without(ONCE, ["learning"]));
  });

  it("a removed member comes back as its own card right after the group, in the group's section", () => {
    const next = editDraftGroup(start, A, { name: "Body", icon: "grid", memberIds: ["weight"], rows: { runs: ["last"] } });
    expect(next.groups[0].rows).toEqual({});
    expect(shown(next).main.slice(0, 3)).toEqual([`group:${A}`, "runs", `group:${B}`]);
    const inOnce = moveDraftCard(start, `group:${A}`, "once");
    const back = editDraftGroup(inOnce, A, { name: "Body", icon: "grid", memberIds: ["weight"], rows: {} });
    expect(shown(back).once.slice(-2)).toEqual([`group:${A}`, "runs"]);
    expect(shown(back).main).not.toContain("runs");
  });

  it("removing every member ungroups it", () => {
    expect(editDraftGroup(start, A, { name: "Body", icon: "grid", memberIds: [], rows: {} })).toEqual(ungroupDraftGroup(start, A));
  });
});

it("ungroup puts every member back where the group was, in member order", () => {
  const next = ungroupDraftGroup(start, B);
  expect(next.groups.map((g) => g.id)).toEqual([A]);
  expect(shown(next).main.slice(0, 4)).toEqual([`group:${A}`, "lifts", "chess", "nutrition"]);
});

it("moves a card or a group between Dashboard and Once in a while, and back", () => {
  const once = moveDraftCard(start, "nutrition", "once");
  expect(shown(once).once.at(-1)).toBe("nutrition");
  expect(shown(once).main).not.toContain("nutrition");
  expect(moveDraftCard(once, "nutrition", "once")).toBe(once);
  expect(shown(moveDraftCard(once, "nutrition", "main")).main.at(-1)).toBe("nutrition");
  const group = moveDraftCard(start, `group:${B}`, "once");
  expect(shown(group).once.at(-1)).toBe(`group:${B}`);
  // A card inside a group moves with its group, not alone.
  expect(moveDraftCard(start, "weight", "once")).toBe(start);
});

it("archives a tracker, and restoring it puts its card on the Dashboard unless it's in a group", () => {
  const once = moveDraftCard(start, "nutrition", "once");
  const archived = setDraftArchived(once, "nutrition", true);
  expect(archived.archived).toEqual(["nutrition"]);
  expect(archived.order).toEqual(once.order);
  const restored = setDraftArchived(archived, "nutrition", false);
  expect(restored.archived).toEqual([]);
  expect(shown(restored).main.at(-1)).toBe("nutrition");
  const grouped = setDraftArchived(setDraftArchived(start, "weight", true), "weight", false);
  expect(grouped.order).toEqual(start.order);
  expect(grouped.groups).toEqual(start.groups);
});

it("restores a hidden tracker as it was, on its own in either section, or into any group", () => {
  const archived = setDraftArchived(start, "nutrition", true);
  expect(unarchiveGroupChoices("nutrition", archived.groups).map((g) => g.name)).toEqual(["Body", "Gym"]);
  expect(unarchiveGroupChoices("weight", archived.groups).map((g) => g.name)).toEqual(["Gym"]);
  expect(unarchiveGroupChoices("talos", archived.groups)).toEqual([]);
  expect(unarchiveGroupChoices("resume", archived.groups).map((g) => g.name)).toEqual(["Body", "Gym"]);

  // Into a group: all three Nutrition cards, at its end, in one save that also unarchives.
  const joined = restoreDraftTab(archived, "nutrition", { group: A });
  expect(joined.groups.find((g) => g.id === A)!.memberIds).toEqual(["weight", "runs", "nutrition", "meals", "foods"]);
  expect(shown(joined).main).toEqual([`group:${A}`, `group:${B}`, ...without(DAILY, ["weight", "runs", "lifts", "chess", "nutrition", "meals", "foods"])]);
  const args = dashboardDraftChanges(archived, joined)!;
  expect(args.p_unarchive).toEqual(["nutrition"]);
  expect(args.p_groups).toEqual([{ id: A, name: "Body", icon: "grid", member_ids: ["weight", "runs", "nutrition", "meals", "foods"], rows: { runs: ["last"] } }]);

  // A grouped tracker: back in its group, out on its own, or moved to another group.
  const hidden = setDraftArchived(start, "weight", true);
  const stayed = restoreDraftTab(hidden, "weight", "stay");
  expect(stayed.groups).toEqual(start.groups);
  expect(stayed.archived).toEqual([]);
  const own = restoreDraftTab(hidden, "weight", "main");
  expect(own.groups.find((g) => g.id === A)!.memberIds).toEqual(["runs"]);
  expect(shown(own).main).toContain("weight");
  const once = restoreDraftTab(hidden, "weight", "once");
  expect(shown(once).once).toContain("weight");
  expect(shown(once).main).not.toContain("weight");
  const moved = restoreDraftTab(hidden, "weight", { group: B });
  expect(moved.groups.map((g) => g.memberIds)).toEqual([["runs"], ["lifts", "chess", "weight"]]);
  // The last member out takes its group with it.
  const lone = restoreDraftTab(setDraftArchived(own, "runs", true), "runs", "main");
  expect(lone.groups.map((g) => g.id)).toEqual([B]);
  expect(shown(lone).main).toContain("runs");
});

it("sets one card's stat picks in the order given, and back to defaults", () => {
  const next = setDraftCardRows({ ...start, homeCards: { lifts: ["last"] } }, "weight", ["lastWeek", "nope", "thisWeek"]);
  expect(next.homeCards).toEqual({ lifts: ["last"], weight: ["lastWeek", "thisWeek"] });
  expect(setDraftCardRows(next, "weight", null).homeCards).toEqual({ lifts: ["last"] });
  const unread = { ...start, homeCards: null };
  expect(setDraftCardRows(unread, "weight", ["thisWeek"])).toBe(unread);
});

describe("what Done saves", () => {
  it("nothing when nothing changed", () => {
    expect(dashboardDraftChanges(start, { ...start, groups: start.groups.map((g) => ({ ...g })) })).toBeNull();
  });

  it("only the groups made or changed, the ones gone, the picks if changed, and the archive changes", () => {
    let d = createDraftGroup(start, group(H, " Health ", ["weight", "lifts", "chess", "nutrition"]));
    d = setDraftArchived(setDraftArchived({ ...d, archived: ["chess", "runs"] }, "leetcode", true), "runs", false);
    d = setDraftCardRows(d, "weight", ["thisWeek"]);
    const args = dashboardDraftChanges({ ...start, archived: ["chess", "runs"] }, d)!;
    expect(args.p_card_ids).toEqual(d.order);
    expect(args.p_groups).toEqual([
      { id: A, name: "Body", icon: "grid", member_ids: ["runs"], rows: { runs: ["last"] } },
      { id: H, name: "Health", icon: "grid", member_ids: ["weight", "lifts", "chess", "nutrition"], rows: {} },
    ]);
    expect(args.p_removed_group_ids).toEqual([B]);
    expect(args.p_home_cards).toEqual({ weight: ["thisWeek"] });
    expect(args.p_archive).toEqual(["leetcode"]);
    expect(args.p_unarchive).toEqual(["runs"]);
  });

  it("leaves picks alone when they're unchanged or couldn't be read", () => {
    const moved = moveDraftCard(start, "nutrition", "once");
    expect(dashboardDraftChanges(start, moved)!.p_home_cards).toBeNull();
    expect(dashboardDraftChanges({ ...start, homeCards: null }, { ...moved, homeCards: null })!.p_home_cards).toBeNull();
  });
});
