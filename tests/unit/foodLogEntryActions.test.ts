// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import { FoodLogView } from "@/components/nutrition/FoodLogView";
import type { LogEntry } from "@/lib/nutritionData";

it("routes the entry and its overflow to separate sheets", async () => {
  const entry: LogEntry = {
    id: "entry", date: "2026-12-20", time: "12:00", name: "Yogurt",
    cal: 120, p: 14, source: "typed", portions: null, unit: null,
  };
  const open = vi.fn();
  const container = document.body.appendChild(document.createElement("div"));
  const root = createRoot(container);
  try {
    await act(async () => root.render(createElement(FoodLogView, {
      data: { entries: [entry], days: [], targets: { cal: 2000, p: 130 }, meals: [], foods: [], spends: [] },
      date: entry.date,
      today: entry.date,
      onDate() {},
      targets: null,
      open,
      openAddFood() {},
      canScan: false,
    })));
    await act(async () => container.querySelector<HTMLButtonElement>(".nl-row-main")!.click());
    await act(async () => container.querySelector<HTMLButtonElement>('button[aria-label="Options for Yogurt"]')!.click());
    expect(open.mock.calls).toEqual([[{ kind: "entryDetails", row: entry }], [{ kind: "entryOptions", row: entry }]]);
    expect(container.textContent).not.toContain("Scan nutrition label");
  } finally {
    await act(async () => root.unmount());
    container.remove();
  }
});
