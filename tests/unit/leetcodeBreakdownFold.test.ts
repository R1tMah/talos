// @vitest-environment happy-dom
// LeetCode's Breakdown is a closed fold between the redo queue and the log: its row reads the
// range's counts, and the range switch inside changes both.

import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";

const DATA = {
  log: [],
  redo: [],
  week: { problems: { all: 2 }, attempts: { all: 3 }, days: { all: 2 }, difficulty: { medium: 2 } },
  all: { problems: { all: 30 }, attempts: { all: 41 }, days: { all: 25 }, difficulty: { medium: 20, hard: 5 } },
};
vi.mock("@/lib/leetcodeData", async (orig) => ({
  ...(await orig<typeof import("@/lib/leetcodeData")>()),
  useLeetcodeData: () => ({ data: DATA, failed: false, reload: async () => {} }),
}));
vi.mock("@/components/TabArchive", () => ({ ArchiveButton: () => null, ArchivedBar: () => null }));
vi.mock("@/components/ExportButton", () => ({ ExportButton: () => null }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push() {}, replace() {}, back() {} }) }));
vi.mock("next/link", async () => {
  const { createElement } = await import("react");
  return { default: ({ href, children, ...rest }: { href: string; children: unknown }) => createElement("a", { href, ...rest }, children as never) };
});

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const { LeetCodeScreen } = await import("@/components/LeetCodeScreen");

let cleanup: (() => Promise<void>) | null = null;
afterEach(async () => {
  await cleanup?.();
  cleanup = null;
});

it("Breakdown starts closed with this week's counts on its row; All time inside changes the row", async () => {
  const container = document.body.appendChild(document.createElement("div"));
  const root = createRoot(container);
  await act(async () => root.render(createElement(LeetCodeScreen)));
  cleanup = async () => {
    await act(async () => root.unmount());
    container.remove();
  };
  const fold = container.querySelector<HTMLDetailsElement>('details[aria-label="Breakdown"]')!;
  expect(fold.open).toBe(false);
  const row = () => fold.querySelector(".fold-summary")!.textContent;
  expect(row()).toBe("This week · 3 attempts · 2 problems · 2 days");
  expect(fold.querySelectorAll("summary button")).toHaveLength(0);
  const all = [...fold.querySelectorAll(".fold-body button")].find((b) => b.textContent === "All time")!;
  await act(async () => (all as HTMLButtonElement).click());
  expect(row()).toBe("All time · 41 attempts · 30 problems · 25 days");
  expect(fold.querySelector(".fold-body")!.textContent).toContain("Hard 5");
});
