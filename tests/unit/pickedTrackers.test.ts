// @vitest-environment happy-dom
// The group sheet's picked list: drag a tracker's grip to reorder, ↑/↓ on the grip, × to remove.
import { act, createElement, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { PickedTrackers } from "@/components/PickedTrackers";
import { listDragOffsets } from "@/lib/listDragOffsets";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const rows = (n: number, height = 44) => Array.from({ length: n }, (_, i) => ({ top: 100 + i * height, height }));

describe("listDragOffsets", () => {
  it("stays put until its leading edge passes a neighbour's middle", () => {
    expect(listDragOffsets(rows(4), 0, 21)).toEqual({ to: 0, offsets: [21, 0, 0, 0] });
    expect(listDragOffsets(rows(4), 0, 23).to).toBe(1);
  });

  it("slides the rows it passes one slot the other way", () => {
    expect(listDragOffsets(rows(4), 3, -132)).toEqual({ to: 0, offsets: [44, 44, 44, -132] });
    expect(listDragOffsets(rows(4), 0, 90, 4)).toEqual({ to: 2, offsets: [90, -48, -48, 0] });
  });

  it("keeps the dragged row within the list", () => {
    expect(listDragOffsets(rows(3), 1, -500)).toEqual({ to: 0, offsets: [44, -44, 0] });
    expect(listDragOffsets(rows(3), 1, 500)).toEqual({ to: 2, offsets: [0, 44, -44] });
  });

  it("measures rows of different heights", () => {
    const mixed = [{ top: 0, height: 60 }, { top: 60, height: 30 }, { top: 90, height: 30 }];
    expect(listDragOffsets(mixed, 0, 40)).toEqual({ to: 1, offsets: [40, -60, 0] });
    expect(listDragOffsets(mixed, 0, 50)).toEqual({ to: 2, offsets: [50, -60, -60] });
  });
});

describe("PickedTrackers", () => {
  let host: HTMLDivElement;
  let root: Root;
  let removed: string[];
  let order: string[];

  function Harness({ start }: { start: string[] }) {
    const [members, setMembers] = useState(start);
    order = members;
    return createElement(PickedTrackers, {
      members,
      titleOf: (id: string) => id.toUpperCase(),
      fromOf: () => null,
      onRemove: (id: string) => { removed.push(id); setMembers(members.filter((m) => m !== id)); },
      onReorder: setMembers,
    });
  }

  const items = () => [...host.querySelectorAll("li")];
  const names = () => items().map((li) => li.querySelector("span[class]")?.textContent);
  const fire = (el: Element, type: string, init: Record<string, unknown>) =>
    act(() => { el.dispatchEvent(new PointerEvent(type, { bubbles: true, isPrimary: true, pointerId: 1, button: 0, pointerType: "touch", ...init })); });

  beforeEach(() => {
    removed = [];
    host = document.createElement("div");
    document.body.append(host);
    root = createRoot(host);
    Element.prototype.setPointerCapture = () => {};
    // Each row 44px tall, stacked from y=100 in its current DOM position.
    Element.prototype.getBoundingClientRect = function (this: Element) {
      const i = this.tagName === "LI" ? [...this.parentElement!.children].indexOf(this) : 0;
      return { top: 100 + i * 44, height: 44, bottom: 144 + i * 44, left: 0, right: 200, width: 200, x: 0, y: 100 + i * 44, toJSON() {} } as DOMRect;
    };
  });
  afterEach(() => { act(() => root.unmount()); host.remove(); });

  it("drags the last tracker to the top in one motion, sliding the others", () => {
    act(() => root.render(createElement(Harness, { start: ["a", "b", "c"] })));
    const grip = items()[2].querySelector("[data-grip]")!;
    fire(grip, "pointerdown", { clientY: 210 });
    fire(grip, "pointermove", { clientY: 120 });
    expect(items().map((li) => li.style.transform)).toEqual(["translateY(44px)", "translateY(44px)", "translateY(-88px)"]);
    expect(order).toEqual(["a", "b", "c"]);
    fire(grip, "pointerup", { clientY: 120 });
    expect(order).toEqual(["c", "a", "b"]);
    expect(names()).toEqual(["C", "A", "B"]);
    expect(items().every((li) => !li.style.transform)).toBe(true);
    expect(host.querySelector("[role=status]")?.textContent).toBe("C moved to position 1 of 3.");
  });

  it("on touch, only the grip starts a drag, so the row still scrolls the sheet", () => {
    act(() => root.render(createElement(Harness, { start: ["a", "b", "c"] })));
    const name = items()[2].querySelector("span[class]")!;
    fire(name, "pointerdown", { clientY: 210 });
    fire(name, "pointermove", { clientY: 120 });
    fire(name, "pointerup", { clientY: 120 });
    expect(order).toEqual(["a", "b", "c"]);
  });

  it("tapping a tracker's name removes nothing; its × does", () => {
    act(() => root.render(createElement(Harness, { start: ["a", "b", "c"] })));
    act(() => (items()[1].querySelector("span[class]") as HTMLElement).click());
    expect(removed).toEqual([]);
    act(() => (items()[1].querySelector("[data-remove]") as HTMLElement).click());
    expect(removed).toEqual(["b"]);
    expect(names()).toEqual(["A", "C"]);
    expect(document.activeElement).toBe(items()[1].querySelector("[data-remove]"));
  });

  it("↑/↓ on the grip and Alt+↑/↓ in the row reorder, and say so", () => {
    act(() => root.render(createElement(Harness, { start: ["a", "b", "c"] })));
    const key = (el: Element, k: string, altKey = false) =>
      act(() => { el.dispatchEvent(new KeyboardEvent("keydown", { key: k, altKey, bubbles: true })); });
    key(items()[0].querySelector("[data-grip]")!, "ArrowDown");
    expect(order).toEqual(["b", "a", "c"]);
    expect(host.querySelector("[role=status]")?.textContent).toBe("A moved to position 2 of 3.");
    key(items()[2].querySelector("[data-remove]")!, "ArrowUp");
    expect(order).toEqual(["b", "a", "c"]);
    key(items()[2].querySelector("[data-remove]")!, "ArrowUp", true);
    expect(order).toEqual(["b", "c", "a"]);
    key(items()[0].querySelector("[data-grip]")!, "ArrowUp");
    expect(order).toEqual(["b", "c", "a"]);
  });

  it("a lone tracker's grip is disabled", () => {
    act(() => root.render(createElement(Harness, { start: ["a"] })));
    expect(items()[0].querySelector<HTMLButtonElement>("[data-grip]")?.disabled).toBe(true);
  });
});
