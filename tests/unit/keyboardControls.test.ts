// @vitest-environment happy-dom
import { act, createElement, useState } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import { DataTable } from "@/components/DataTable";
import { Sheet } from "@/components/FormSheet";
import { WatchTabs } from "@/components/watch/WatchTabs";

function key(target: EventTarget, value: string) {
  const event = new KeyboardEvent("keydown", { key: value, bubbles: true, cancelable: true });
  target.dispatchEvent(event);
  return event.defaultPrevented;
}

it("contains focus in nested portaled sheets and restores each launcher", async () => {
  vi.spyOn(HTMLElement.prototype, "tabIndex", "get").mockImplementation(function (this: HTMLElement) {
    const explicit = this.getAttribute("tabindex");
    return explicit === null ? (this.matches("button, input") ? 0 : -1) : Number(explicit);
  });
  vi.spyOn(HTMLElement.prototype, "getClientRects").mockReturnValue([{}] as unknown as DOMRectList);
  function Screen() {
    const [outer, setOuter] = useState(false);
    const [inner, setInner] = useState(false);
    return createElement("main", null,
      createElement("button", { id: "launcher", onClick: () => setOuter(true) }, "Show"),
      outer && createElement(Sheet, { title: "Outer", onClose: () => setOuter(false), children:
        createElement("button", { id: "nested", onClick: () => setInner(true) }, "Nested") }),
      inner && createElement(Sheet, { title: "Inner", portal: true, onClose: () => setInner(false), children:
        createElement("input", { autoFocus: true }) }));
  }
  const box = document.body.appendChild(document.createElement("div"));
  const root = createRoot(box);
  try {
    await act(async () => root.render(createElement(Screen)));
    const launcher = box.querySelector<HTMLButtonElement>("#launcher")!;
    launcher.focus();
    await act(async () => launcher.click());
    expect(document.activeElement?.getAttribute("aria-label")).toBe("Close");
    const nested = box.querySelector<HTMLButtonElement>("#nested")!;
    nested.focus();
    expect(key(nested, "Tab")).toBe(true);
    expect(document.activeElement?.getAttribute("aria-label")).toBe("Close");
    nested.focus();
    await act(async () => nested.click());
    expect(document.activeElement?.tagName).toBe("INPUT");
    launcher.focus();
    expect(document.activeElement?.closest('[role="dialog"]')?.getAttribute("aria-label")).toBe("Inner");
    await act(async () => { key(document.activeElement!, "Escape"); });
    expect(document.activeElement).toBe(nested);
    expect(document.body.style.overflow).toBe("hidden");
    await act(async () => { key(nested, "Escape"); });
    expect(document.activeElement).toBe(launcher);
  } finally {
    await act(async () => root.unmount());
    box.remove();
    vi.restoreAllMocks();
  }
});

it("activates an editable row with Space and moves between Watch tabs with arrows", async () => {
  const box = document.body.appendChild(document.createElement("div"));
  const root = createRoot(box);
  const edit = vi.fn();
  const select = vi.fn();
  try {
    await act(async () => root.render(createElement("main", null,
      createElement(DataTable, { rows: [{ id: "run" }], columns: [], onRowClick: edit }),
      createElement(WatchTabs, { id: "watch", label: "Watch", labels: ["Today", "Week"], current: 0, onSelect: select }))));
    expect(key(box.querySelector('[role="button"]')!, " ")).toBe(true);
    expect(edit).toHaveBeenCalledOnce();
    const today = box.querySelector<HTMLElement>("#watch-tab-0")!;
    const week = box.querySelector<HTMLElement>("#watch-tab-1")!;
    expect(week.tabIndex).toBe(-1);
    expect(key(today, "ArrowRight")).toBe(true);
    expect(document.activeElement).toBe(week);
    expect(select).toHaveBeenCalledWith(1, true);
  } finally {
    await act(async () => root.unmount());
    box.remove();
  }
});
