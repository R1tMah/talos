// @vitest-environment happy-dom
// Edit group renames lines, pills and the group's unit wherever it opens. From the group's own
// screen it saves at once: the names go into the same save_dashboard_layout call as the group,
// on top of the picks as read at that moment, so both save or neither does. A new group's unit
// can be typed while it's created.

import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GroupSheet } from "@/components/GroupSheet";
import { cardNames } from "@/lib/cardNames";
import { createDraftGroup } from "@/lib/createDraftGroup";
import type { DashboardDraft } from "@/lib/dashboardDraft";
import { editDraftGroup } from "@/lib/editDraftGroup";
import type { GroupCardData } from "@/lib/GroupCardData";
import { GroupCardDataContext } from "@/lib/GroupCardDataContext";
import type { CardConfig, KeyedRow } from "@/lib/homeCards";
import { saveOneShotGroup } from "@/lib/saveOneShotGroup";
import { withCardName } from "@/lib/withCardName";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const G = "aaaaaaaa-0000-4000-8000-000000000000";
const group = { id: G, name: "Fitness", icon: "grid", memberIds: ["weight", "runs"], rows: {} };
const blank: DashboardDraft = { order: [], groups: [], homeCards: null, archived: [] };
const layout = createDraftGroup(blank, group);
const rename = (v = { name: "Fitness", icon: "grid", memberIds: ["weight", "runs"], rows: {} }) => (d: DashboardDraft) => editDraftGroup(d, G, v);

describe("saving Edit group from the group's screen", () => {
  // Picks for two cards, and a name on a card outside the group.
  const saved: CardConfig = withCardName({ weight: ["thisWeek"], nutrition: ["protein"] }, "nutrition", null, "Food");

  it("puts the names on the picks as read now, in the same call as the group, leaving the picks and other cards' names alone", async () => {
    const write = vi.fn(async () => true);
    const got = await saveOneShotGroup({
      order: layout.order, groups: layout.groups, change: rename({ name: "Gym", icon: "grid", memberIds: ["weight", "runs"], rows: {} }),
      names: [{ card: "weight", part: "thisWeek", name: "Avg" }, { card: `group:${G}`, part: { unit: true }, name: "kg" }],
      readHomeCards: async () => saved, write,
    });
    expect(write).toHaveBeenCalledTimes(1);
    const args = (write.mock.calls[0] as unknown as [{ p_groups: unknown; p_home_cards: CardConfig }])[0];
    expect(args.p_groups).toEqual([{ id: G, name: "Gym", icon: "grid", member_ids: ["weight", "runs"], rows: {} }]);
    expect(args.p_home_cards.weight).toEqual(["thisWeek"]);
    expect(args.p_home_cards.nutrition).toEqual(["protein"]);
    expect(cardNames(args.p_home_cards)).toEqual({ nutrition: { title: "Food" }, weight: { rows: { thisWeek: "Avg" } }, [`group:${G}`]: { unit: "kg" } });
    expect(got?.homeCards).toEqual(args.p_home_cards);
  });

  it("saves names alone when the group itself didn't change", async () => {
    const write = vi.fn(async () => true);
    const got = await saveOneShotGroup({ order: layout.order, groups: layout.groups, change: rename(), names: [{ card: "runs", part: "count", name: "Runs" }], readHomeCards: async () => saved, write });
    const args = (write.mock.calls[0] as unknown as [{ p_groups: unknown[]; p_home_cards: CardConfig }])[0];
    expect(args.p_groups).toEqual([]);
    expect(cardNames(args.p_home_cards).runs).toEqual({ rows: { count: "Runs" } });
    expect(got).not.toBeNull();
  });

  it("writes nothing when the picks can't be read, so they aren't overwritten", async () => {
    const write = vi.fn(async () => true);
    const got = await saveOneShotGroup({
      order: layout.order, groups: layout.groups, change: rename({ name: "Gym", icon: "grid", memberIds: ["weight", "runs"], rows: {} }),
      names: [{ card: "weight", part: "thisWeek", name: "Avg" }],
      readHomeCards: async () => { throw new Error("offline"); }, write,
    });
    expect(got).toBeNull();
    expect(write).not.toHaveBeenCalled();
  });

  it("doesn't read or touch the picks when no name changed, and says when the write failed", async () => {
    const read = vi.fn(async () => saved);
    const write = vi.fn(async () => false);
    const got = await saveOneShotGroup({ order: layout.order, groups: layout.groups, change: rename({ name: "Gym", icon: "grid", memberIds: ["weight", "runs"], rows: {} }), names: [], readHomeCards: read, write });
    expect(read).not.toHaveBeenCalled();
    expect((write.mock.calls[0] as unknown as [{ p_home_cards: unknown }])[0].p_home_cards).toBeNull();
    expect(got).toBeNull();
  });

  it("saves nothing when nothing changed, including a name typed back to what it was", async () => {
    const write = vi.fn(async () => true);
    const got = await saveOneShotGroup({ order: layout.order, groups: layout.groups, change: rename(), names: [{ card: "nutrition", part: null, name: "Food" }], readHomeCards: async () => saved, write });
    expect(write).not.toHaveBeenCalled();
    expect(got).toEqual({ order: layout.order, homeCards: null });
  });
});

describe("the group sheet's rename fields", () => {
  let host: HTMLDivElement;
  let root: Root;
  beforeEach(() => {
    host = document.createElement("div");
    document.body.append(host);
    root = createRoot(host);
  });
  afterEach(() => {
    act(() => root.unmount());
    host.remove();
  });

  const row = (key: string, label: string, value: string, unit?: string): KeyedRow<string> => ({ key, label, value, unit });
  const rows: Record<string, KeyedRow<string>[]> = {
    weight: [row("latest", "Latest weight", "180", "lb"), row("thisWeek", "This week's average", "181"), row("lastWeek", "Last week's average", "182")],
    runs: [row("miles", "Miles this week", "5", "mi"), row("count", "Runs this week", "2"), row("last", "Last run", "Mon")],
  };
  const data: GroupCardData = {
    rowsOf: (c) => rows[c] ?? [],
    titleOf: (c) => ({ weight: "Weight", runs: "Runs" })[c],
    ownKeys: (c) => (rows[c] ?? []).slice(1).map((r) => r.key),
  };
  const lineNames = (names = {}) => ({ names, builtIn: (c: string, k: string) => rows[c]?.find((r) => r.key === k)?.label, values: () => [] });
  const sheet = (props: Partial<Parameters<typeof GroupSheet>[0]>) => act(() => root.render(createElement(GroupCardDataContext.Provider, { value: data },
    createElement(GroupSheet, { titleOf: (c) => data.titleOf(c) ?? c, initial: { members: ["weight", "runs"] }, available: [], onSave: async () => true, onClose: () => {}, ...props }))));
  const field = (label: string) => [...host.querySelectorAll("label")].find((l) => l.textContent === label)?.control as HTMLInputElement | undefined;
  const type = (input: HTMLInputElement, text: string) => act(() => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, text);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
  const submit = () => act(async () => void host.querySelector("form")!.requestSubmit());

  it("lets a new group's unit be typed, and hands it to the save", async () => {
    const onSave = vi.fn(async () => true);
    sheet({ onSave, lineNames: lineNames() });
    const unit = field("Unit");
    expect(unit).toBeDefined();
    type(unit!, "kg");
    await submit();
    expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ memberIds: ["weight", "runs"] }), { lines: [], unit: "kg" });
  });

  it("offers no rename fields without the names, and says where renaming lives when it can", () => {
    sheet({});
    expect(field("Unit")).toBeUndefined();
    expect(host.querySelector("summary")!.textContent).toBe("Stats on the Home card");
    sheet({ lineNames: lineNames() });
    expect(host.querySelector("summary")!.textContent).toBe("Stats on the Home card · rename lines");
    expect(host.querySelector("details")!.open).toBe(false);
  });

  it("opens the stats when a member's line already has a name, and shows the group's saved unit", () => {
    sheet({ initial: { group, members: group.memberIds }, lineNames: lineNames({ runs: { rows: { count: "Runs" } }, [`group:${G}`]: { unit: "kg" } }) });
    expect(host.querySelector("details")!.open).toBe(true);
    expect(field("Unit")!.value).toBe("kg");
  });

  it("says a failed save changed nothing, with Retry", async () => {
    const onSave = vi.fn(async () => false);
    sheet({ initial: { group, members: group.memberIds }, onSave, lineNames: lineNames() });
    await submit();
    const alert = host.querySelector("[role=alert]")!;
    expect(alert.textContent).toContain("Couldn’t save, so nothing changed.");
    await act(async () => void alert.querySelector("button")!.click());
    expect(onSave).toHaveBeenCalledTimes(2);
  });
});
