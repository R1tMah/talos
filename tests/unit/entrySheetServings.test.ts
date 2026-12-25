// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import { EntrySheet } from "@/components/nutrition/EntrySheet";
import type { LogEntry } from "@/lib/nutritionData";

const render = async (row: LogEntry, onSavePortions = vi.fn()) => {
  const container = document.body.appendChild(document.createElement("div"));
  const root = createRoot(container);
  await act(async () => root.render(createElement(EntrySheet, {
    row, title: row.name, showMacros: true, onClose() {}, onSavePortions, onEdit() {}, onDelete() {},
  })));
  return { container: document.body, onSavePortions, done: async () => (await act(async () => root.unmount()), container.remove()) };
};

const button = (label: string) =>
  [...document.body.querySelectorAll<HTMLButtonElement>("button")].find((b) => b.textContent === label || b.getAttribute("aria-label") === label);

it("changes servings in the opened entry and saves them", async () => {
  const row: LogEntry = {
    id: "e1", date: "2026-12-20", time: "12:00", name: "Rice", cal: 200, p: 4,
    source: "saved_meal", portions: 1, unit: "cup",
  };
  const { container, onSavePortions, done } = await render(row);
  try {
    expect(button("Save")).toBeUndefined();
    await act(async () => button("More servings")!.click());
    expect(container.textContent).toContain("300 kcal");
    await act(async () => button("Save")!.click());
    expect(onSavePortions).toHaveBeenCalledWith(1.5);
  } finally {
    await done();
  }
});

it("has no stepper for an entry typed without portions", async () => {
  const row: LogEntry = {
    id: "e2", date: "2026-12-20", time: "12:00", name: "Yogurt", cal: 120, p: 14,
    source: "typed", portions: null, unit: null,
  };
  const { done } = await render(row);
  try {
    expect(button("More servings")).toBeUndefined();
    expect(button("Edit entry")).toBeDefined();
  } finally {
    await done();
  }
});
