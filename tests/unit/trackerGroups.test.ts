import { expect, it } from "vitest";
import { dashboardSections } from "../../lib/dashboardSections";
import { defaultGroupName } from "../../lib/defaultGroupName";
import { groupCardId } from "../../lib/groupCardId";
import { groupCardsIntoOrder } from "../../lib/groupCardsIntoOrder";
import { groupIdOf } from "../../lib/groupIdOf";
import { pickGroupRows } from "../../lib/pickGroupRows";
import { releaseGroupMembers } from "../../lib/releaseGroupMembers";
import { removeFromOrder } from "../../lib/removeFromOrder";

const DAILY = ["weight", "nutrition", "runs", "chess"];
const OCCASIONAL = ["learning", "letters"];
const G = "g1";
const gid = groupCardId(G);
const layout = (order: string[], groups: string[] = []) => dashboardSections([...groups, ...DAILY], OCCASIONAL, order);
// What Home renders: grouped members are filtered out of the lists the layout gets.
const visible = (order: string[], members: string[], grouped: boolean) =>
  dashboardSections(grouped ? [gid, ...DAILY.filter(id => !members.includes(id))] : DAILY, OCCASIONAL.filter(id => !members.includes(id)), order);

it("ids round-trip", () => {
  expect(groupIdOf(gid)).toBe(G);
  expect(groupIdOf("weight")).toBeNull();
});

it("a new group takes the first member's slot and its members leave the order", () => {
  const order = ["weight", "nutrition", "runs", "chess", "@swap/learning"];
  const before = layout(order);
  const next = groupCardsIntoOrder(order, G, ["nutrition", "chess"], "main", before.main);
  const after = visible(next, ["nutrition", "chess"], true);
  expect(after.main).toEqual(["weight", gid, "runs", "learning"]);
  expect(next).not.toContain("chess");
});

it("a group made in Once in a while stays there and can be moved back", () => {
  const before = layout([]);
  const next = groupCardsIntoOrder([], G, ["learning", "letters"], "once", before.once);
  const after = visible(next, ["learning", "letters"], true);
  expect(after.once).toEqual([gid]);
  expect(after.main).toEqual(DAILY);
  expect(visible(after.transfer(gid), ["learning", "letters"], true).main).toEqual([...DAILY, gid]);
});

it("ungroup puts every member back where the group card was, in member order, in the same section", () => {
  const members = ["chess", "weight", "learning"];
  const grouped = groupCardsIntoOrder(["weight", "nutrition", "runs", "chess"], G, members, "main", ["weight", "nutrition", "runs", "chess"]);
  const section = visible(grouped, members, true);
  expect(section.main).toEqual([gid, "nutrition", "runs"]);
  const restored = releaseGroupMembers(grouped, G, members, "main", section.main, true);
  const after = dashboardSections(DAILY, OCCASIONAL, restored);
  expect(after.main).toEqual(["chess", "weight", "learning", "nutrition", "runs"]);
  expect(after.once).toEqual(["letters"]);
  expect(restored).not.toContain(gid);
  expect(restored).not.toContain(`@swap/${gid}`);
});

it("ungrouping a group that sits in Once in a while returns the members there", () => {
  const members = ["weight", "learning"];
  const order = [gid, `@swap/${gid}`];
  const section = visible(order, members, true);
  expect(section.once).toEqual([gid, "letters"]);
  const restored = releaseGroupMembers(order, G, members, "once", section.once, true);
  const after = dashboardSections(DAILY, OCCASIONAL, restored);
  expect(after.once).toEqual(["weight", "learning", "letters"]);
  expect(after.main).toEqual(["nutrition", "runs", "chess"]);
});

it("removing one member puts it right after its group", () => {
  const members = ["weight", "runs", "chess"];
  const order = groupCardsIntoOrder(["weight", "nutrition", "runs", "chess"], G, members, "main", ["weight", "nutrition", "runs", "chess"]);
  const section = visible(order, members, true);
  const next = releaseGroupMembers(order, G, ["runs"], "main", section.main, false);
  const rest = ["weight", "chess"];
  expect(visible(next, rest, true).main).toEqual([gid, "runs", "nutrition"]);
});

it("removeFromOrder drops cards and their markers", () => {
  expect(removeFromOrder(["a", "@swap/b", "b", "c"], ["b"])).toEqual(["a", "c"]);
});

it("picks the first row by default and the chosen rows otherwise", () => {
  const rows = (card: string) => [{ key: "a", label: `${card}A`, value: 1 }, { key: "b", label: `${card}B`, value: 2 }];
  const shown = (card: string) => rows(card).slice(1);
  expect(pickGroupRows(["w", "r"], {}, rows, rows).map(r => r.row.label)).toEqual(["wA", "rA"]);
  expect(pickGroupRows(["w", "r"], {}, shown, rows).map(r => r.row.label)).toEqual(["wB", "rB"]);
  expect(pickGroupRows(["w", "r"], { w: ["a", "b"], r: [] }, shown, rows).map(r => r.row.label)).toEqual(["wA", "wB"]);
});

it("names a group after its members", () => {
  expect(defaultGroupName(["Weight", "Runs"])).toBe("Weight & Runs");
  expect(defaultGroupName(["Weight", "Runs", "Chess"])).toBe("Weight, Runs & Chess");
  expect(defaultGroupName(["Weight"])).toBe("Weight");
});
