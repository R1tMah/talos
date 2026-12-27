// @vitest-environment happy-dom
// Lifts' Import workouts sheet: a Hevy file (in kg) and a Liftoff file each show their summary,
// naming the app, before anything is saved. Nothing reaches the database here.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const importSets = vi.fn();
vi.mock("@/lib/liftoffData", () => ({ alreadyImported: vi.fn(async () => 0), importSets: (...a: unknown[]) => importSets(...a) }));

import { WorkoutImport } from "@/components/WorkoutImport";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const fixture = (name: string) => readFileSync(join(__dirname, "../fixtures/lifts", name), "utf8");

let host: HTMLDivElement;
let root: Root;
beforeEach(() => {
  vi.useFakeTimers();
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.useRealTimers();
});

async function paste(text: string) {
  act(() => root.render(createElement(WorkoutImport, { onClose: () => {}, onDone: () => {} })));
  const area = document.querySelector("textarea")!;
  const setValue = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!;
  act(() => {
    setValue.call(area, text);
    area.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await act(async () => void (await vi.advanceTimersByTimeAsync(300)));
}

const body = () => document.body.textContent ?? "";
const importButton = () => [...document.querySelectorAll("button")].find((b) => b.textContent?.startsWith("Import"))!;

describe("Import workouts", () => {
  it("names both apps", async () => {
    await paste("");
    expect(body()).toContain("Import workouts");
    expect(body()).toContain("Liftoff or Hevy");
  });

  it("a Hevy export in kg: its summary, converted, ready to import", async () => {
    await paste(fixture("hevy-kg.csv"));
    expect(body()).toContain("Hevy export: 1 workout, 3 sets, Dec 22.");
    expect(body()).toContain("Weights converted from kg to lb.");
    expect(importButton().textContent).toBe("Import 1 workout");
    expect(importButton().disabled).toBe(false);
    expect(importSets).not.toHaveBeenCalled();
  });

  it("a Hevy export in lb", async () => {
    await paste(fixture("hevy-lb.csv"));
    expect(body()).toContain("Hevy export: 2 workouts, 8 sets, Dec 22 to Dec 26.");
    expect(body()).not.toContain("converted");
  });

  it("a Liftoff export still works", async () => {
    await paste(fixture("liftoff.csv"));
    expect(body()).toContain("Liftoff export: 2 workouts, 3 sets, Dec 20 to Dec 21.");
    expect(importButton().textContent).toBe("Import 2 workouts");
  });

  it("anything else lists what's wrong and can't be imported", async () => {
    await paste("Date,Weight\n2026-11-03,168");
    expect(body()).toContain("Nothing can be imported yet.");
    expect(body()).toContain("isn't a Liftoff or Hevy header");
    expect(importButton().disabled).toBe(true);
  });
});
