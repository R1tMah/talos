// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";
import { AddFoodSheet } from "@/components/nutrition/AddFoodSheet";

afterEach(() => vi.unstubAllGlobals());

it("holds five placeholder rows while USDA searches, then swaps in the results", async () => {
  let answer!: (r: Response) => void;
  vi.stubGlobal("fetch", vi.fn(() => new Promise<Response>((r) => (answer = r))));
  vi.useFakeTimers();
  const container = document.body.appendChild(document.createElement("div"));
  const root = createRoot(container);
  try {
    await act(async () => root.render(createElement(AddFoodSheet, {
      foods: [], meals: [], library: [], oneOffs: [], canScan: false,
      onPick() {}, onManual() {}, onScan() {}, onClose() {},
    })));
    const input = document.body.querySelector<HTMLInputElement>('input[type="search"]')!;
    const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
    await act(async () => {
      setValue.call(input, "zucchini");
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
    const skeletonRows = () => document.body.querySelectorAll('[aria-hidden="true"] ul li').length;
    expect(skeletonRows()).toBe(5);
    await act(async () => vi.advanceTimersByTime(500));
    expect(skeletonRows()).toBe(5);
    const foods = [{ id: 9, name: "Zucchini, raw", brand: null, servingSize: "100 g", calories: 17, protein_g: 1.2, basis: "Per 100 g", source: "USDA FoodData Central" }];
    await act(async () => answer(new Response(JSON.stringify({ foods }), { status: 200 })));
    expect(skeletonRows()).toBe(0);
    expect(document.body.textContent).toContain("Zucchini, raw");
  } finally {
    await act(async () => root.unmount());
    container.remove();
    vi.useRealTimers();
  }
});
