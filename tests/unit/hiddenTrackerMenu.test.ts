import { describe, expect, it } from "vitest";
import { hiddenTrackerMenu } from "../../lib/hiddenTrackerMenu";
import type { RestoreTarget } from "../../lib/RestoreTarget";

const group = (id: string, name: string, memberIds: string[]) => ({ id, name, icon: "grid", memberIds, rows: {} });
const groups = [group("g2", "Gym", ["lifts"]), group("g1", "Body", ["weight"]), group("g3", "Recruiting", ["leetcode", "callbacks"])];

function menu(tab: string, gs = groups) {
  const calls: RestoreTarget[] = [];
  return { items: hiddenTrackerMenu(tab, gs, (to) => calls.push(to)), calls };
}

describe("a hidden tracker's ⋯ menu", () => {
  it("offers either section and each group, by name", () => {
    const { items, calls } = menu("nutrition");
    expect(items.map((i) => i.label)).toEqual(["Move to Dashboard", "Move to Once in a while", "Add to group…"]);
    expect(items[2].items!.map((i) => i.label)).toEqual(["Body", "Gym", "Recruiting"]);
    items[1].onSelect!();
    items[2].items![0].onSelect!();
    expect(calls).toEqual(["once", { group: "g1" }]);
  });

  it("leaves out Add to group when there are no groups", () => {
    expect(menu("nutrition", []).items.map((i) => i.key)).toEqual(["main", "once"]);
  });

  it("offers one still in a group its group back, on its own, or another group", () => {
    const { items, calls } = menu("leetcode");
    expect(items.map((i) => i.label)).toEqual(["Show in Recruiting", "Move to Dashboard", "Move to Once in a while", "Move to another group…"]);
    expect(items[1].hint).toBe("Out of Recruiting, on its own");
    expect(items[3].items!.map((i) => i.label)).toEqual(["Body", "Gym"]);
    items[0].onSelect!();
    items[1].onSelect!();
    items[3].items![1].onSelect!();
    expect(calls).toEqual(["stay", "main", { group: "g2" }]);
  });
});
