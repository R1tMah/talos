// @vitest-environment happy-dom
// Catalog results: the first 5 with See more for the rest, and a query already answered this
// session shown again at once, with no request.

import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { CatalogFood } from "@/lib/foodCatalog/CatalogFood";
import { AddFoodSheet } from "@/components/nutrition/AddFoodSheet";
import { CatalogPicker } from "@/components/nutrition/CatalogPicker";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const foods = (name: string, n: number): CatalogFood[] => Array.from({ length: n }, (_, i) => ({
  id: name.length * 100 + i, name: `${name} ${i + 1}`, brand: null, servingSize: "100 g", calories: 100, protein_g: 5,
  basis: "Generic USDA estimate", source: "USDA FoodData Central",
}));

let root: Root;
let container: HTMLElement;
beforeEach(() => {
  vi.useFakeTimers();
  container = document.body.appendChild(document.createElement("div"));
  root = createRoot(container);
});
afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const type = async (text: string) => {
  const input = container.querySelector("input")!;
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, text);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
};
const pause = () => act(async () => void vi.advanceTimersByTime(450));
const rows = () => [...container.querySelectorAll("li")].map((li) => li.textContent);
const seeMore = () => [...container.querySelectorAll("button")].find((b) => b.textContent === "See more");

it("shows 5 results, all of them after See more, and 5 again for a new query", async () => {
  const request = vi.fn(async (_url: string, init: RequestInit) =>
    Response.json({ foods: JSON.parse(String(init.body)).query === "zucchini" ? foods("zucchini", 12) : foods("leek", 7) }));
  vi.stubGlobal("fetch", request);
  await act(async () => root.render(createElement(CatalogPicker, { onPick: async () => null })));

  await type("zucchini");
  await pause();
  expect(rows()).toHaveLength(5);
  expect(rows()[0]).toContain("zucchini 1");
  await act(async () => seeMore()!.click());
  expect(rows()).toHaveLength(12);
  expect(seeMore()).toBeUndefined();

  await type("leek");
  await pause();
  expect(rows()).toHaveLength(5);
  expect(rows()[0]).toContain("leek 1");
  expect(seeMore()).toBeDefined();
  await act(async () => seeMore()!.click());
  expect(rows()).toHaveLength(7);

  // A remembered query skips the loading state, so nothing else would collapse the list.
  await type("zucchini");
  expect(rows()).toHaveLength(5);
  expect(rows()[0]).toContain("zucchini 1");
  expect(request).toHaveBeenCalledTimes(2);
});

it("answers a query searched before this session at once, with no request", async () => {
  const request = vi.fn(async (_url: string, init: RequestInit) => {
    const { query, type } = JSON.parse(String(init.body));
    return Response.json({ foods: foods(`${type} ${query}`, 3) });
  });
  vi.stubGlobal("fetch", request);
  await act(async () => root.render(createElement(CatalogPicker, { onPick: async () => null })));

  await type("radish");
  await pause();
  await type("radishes");
  await pause();
  expect(request).toHaveBeenCalledTimes(2);

  await type("Radish ");
  expect(rows()[0]).toContain("generic radish 1");
  expect(request).toHaveBeenCalledTimes(2);

  const branded = [...container.querySelectorAll("button")].find((b) => b.textContent === "Branded")!;
  await act(async () => branded.click());
  await pause();
  expect(rows()[0]).toContain("branded Radish 1");
  const generic = [...container.querySelectorAll("button")].find((b) => b.textContent === "Generic")!;
  await act(async () => generic.click());
  expect(rows()[0]).toContain("generic radish 1");
  expect(request).toHaveBeenCalledTimes(3);
});

it("searches Generic first, in Add food and in the ingredients picker", async () => {
  const request = vi.fn(async (_url: string, _init: RequestInit) => Response.json({ foods: [] }));
  vi.stubGlobal("fetch", request);
  window.matchMedia = (() => ({ matches: false })) as never;
  await act(async () => root.render(createElement("div", null,
    createElement(CatalogPicker, { onPick: async () => null }),
    createElement(AddFoodSheet, {
      foods: [], meals: [], library: [], oneOffs: [], canScan: false,
      onPick() {}, onManual() {}, onScan() {}, onClose() {},
    }),
  )));
  const inputs = [...container.querySelectorAll("input")];
  expect(inputs).toHaveLength(2);
  for (const input of inputs) {
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, "parsnip");
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
  }
  await pause();
  expect(request.mock.calls.map(([, init]) => JSON.parse(String(init.body)).type)).toEqual(["generic", "generic"]);
});

it("keeps fewer than 6 results without See more", async () => {
  vi.stubGlobal("fetch", vi.fn(async () => Response.json({ foods: foods("okra", 5) })));
  await act(async () => root.render(createElement(CatalogPicker, { onPick: async () => null })));
  await type("okra");
  await pause();
  expect(rows()).toHaveLength(5);
  expect(seeMore()).toBeUndefined();
});
