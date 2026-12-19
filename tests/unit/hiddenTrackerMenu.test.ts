import { describe, expect, it } from "vitest";
import { hiddenTrackerMenu } from "../../lib/hiddenTrackerMenu";

const group = (id: string, name: string, memberIds: string[]) => ({ id, name, icon: "grid", memberIds, rows: {} });
const groups = [group("g2", "Gym", ["lifts"]), group("g1", "Body", ["weight"])];

function menu(tab: string, gs = groups) {
  const calls: string[] = [];
  const items = hiddenTrackerMenu(tab, gs, { to: (s) => calls.push(`to:${s}`), intoGroup: (g) => calls.push(`group:${g}`) });
  return { items, calls };
}

describe("a hidden tracker's ⋯ menu", () => {
  it("offers either section and each group, by name", () => {
    const { items, calls } = menu("nutrition");
    expect(items.map((i) => i.label)).toEqual(["Move to Dashboard", "Move to Once in a while", "Add to group…"]);
    expect(items[2].items!.map((i) => i.label)).toEqual(["Body", "Gym"]);
    items[1].onSelect!();
    items[2].items![0].onSelect!();
    expect(calls).toEqual(["to:once", "group:g1"]);
  });

  it("leaves out Add to group when there are no groups", () => {
    expect(menu("nutrition", []).items.map((i) => i.key)).toEqual(["main", "once"]);
  });

  it("only sends one still in a group back to it", () => {
    const { items, calls } = menu("weight");
    expect(items.map((i) => i.label)).toEqual(["Show in Body"]);
    items[0].onSelect!();
    expect(calls).toEqual(["to:main"]);
  });
});
