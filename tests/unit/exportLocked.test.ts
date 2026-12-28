// @vitest-environment happy-dom
// An export of private journal or Season text on a locked device: the sheet says the device is
// locked and offers Unlock instead of a bare "Failed", and unlocking reads the export again.

import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it } from "vitest";
import { ExportButton } from "@/components/ExportButton";
import type { ExportDef } from "@/lib/exports/ExportDef";
import type { PrivateJournals } from "@/lib/privateJournals/PrivateJournals";
import { PrivateJournalsContext } from "@/lib/privateJournals/PrivateJournalsContext";
import { PrivateLockedError } from "@/lib/privateJournals/PrivateLockedError";

let root: Root;
let container: HTMLElement;
beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

const flush = () => act(async () => { for (let i = 0; i < 5; i++) await Promise.resolve(); });
const button = (name: string) =>
  [...document.querySelectorAll("button")].find((b) => b.textContent?.includes(name) || b.getAttribute("aria-label") === name);

function setup(unlockAnswer: boolean) {
  let loads = 0;
  let unlocks = 0;
  const def = {
    key: "journals", label: "All journal entries", group: "Journals", order: "newest first",
    load: async () => {
      loads++;
      if (loads === 1) throw new PrivateLockedError("Unlock your private journals to export them.");
      return { table: { columns: [{ key: "text", label: "Text" }], rows: [{ text: "hi" }] } };
    },
  } as unknown as ExportDef;
  const value = { status: "locked", unlock: async () => (unlocks++, unlockAnswer) } as unknown as PrivateJournals;
  act(() => root.render(createElement(PrivateJournalsContext.Provider, { value }, createElement(ExportButton, { def }))));
  return { loads: () => loads, unlocks: () => unlocks };
}

it("says the device is locked, hides Copy, and exports after Unlock", async () => {
  const s = setup(true);
  act(() => button("Export All journal entries")!.click());
  await flush();
  expect(document.body.textContent).toContain("This device is locked.");
  expect(button("Copy as markdown")).toBeUndefined();
  act(() => button("Unlock to export")!.click());
  await flush();
  expect(s.unlocks()).toBe(1);
  expect(s.loads()).toBe(2);
  expect(document.body.textContent).not.toContain("This device is locked.");
  expect(document.body.textContent).toContain("1 entry, newest first");
});

it("stays locked and says so when Unlock is cancelled", async () => {
  const s = setup(false);
  act(() => button("Export All journal entries")!.click());
  await flush();
  act(() => button("Unlock to export")!.click());
  await flush();
  expect(s.loads()).toBe(1);
  expect(document.body.textContent).toContain("Still locked.");
});
