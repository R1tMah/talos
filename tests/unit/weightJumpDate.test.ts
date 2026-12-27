// @vitest-environment happy-dom
// Weight's Go to: choosing a date never jumps by itself; only Go does, and only inside the range.

import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { WeightJumpDate } from "@/components/WeightJumpDate";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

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

const choose = (input: HTMLInputElement, value: string) =>
  act(() => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
    input.dispatchEvent(new Event("change", { bubbles: true }));
  });

it("waits for Go before jumping", () => {
  const onPick = vi.fn();
  act(() => root.render(createElement(WeightJumpDate, { min: "2026-01-05", max: "2026-12-27", onPick })));
  const input = host.querySelector("input")!;
  const go = host.querySelector<HTMLButtonElement>("button[type=submit]")!;
  expect(go.disabled).toBe(true);

  choose(input, "2026-06-10");
  expect(onPick).not.toHaveBeenCalled();
  expect(go.disabled).toBe(false);
  act(() => go.click());
  expect(onPick).toHaveBeenCalledExactlyOnceWith("2026-06-10");

  choose(input, "2025-06-10");
  expect(go.disabled).toBe(true);
  act(() => go.click());
  expect(onPick).toHaveBeenCalledTimes(1);
});
