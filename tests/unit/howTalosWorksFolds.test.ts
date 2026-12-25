// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import { HOW_TALOS_WORKS } from "@/lib/howTalosWorks";

vi.mock("@/lib/useIsOwner", () => ({ useIsOwner: () => false }));
vi.mock("@/lib/flags", () => ({ FLAGS: { betaWatch: false } }));
vi.mock("@/components/ui", () => ({ ScreenHeader: ({ title }: { title: string }) => createElement("h1", null, title) }));
vi.mock("next/link", () => ({ default: ({ href, children }: { href: string; children: unknown }) => createElement("a", { href }, children as never) }));

import HowTalosWorksPage from "@/app/settings/help/how-talos-works/page";

it("every section has a short one-line summary for its closed row", () => {
  for (const s of HOW_TALOS_WORKS) {
    expect(s.summary.length, s.id).toBeGreaterThan(0);
    expect(s.summary.length, s.id).toBeLessThanOrEqual(36);
  }
});

it("renders each section a user can see as a fold with icon and summary; only the first starts open", async () => {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  await act(async () => root.render(createElement(HowTalosWorksPage)));
  const folds = [...host.querySelectorAll("details.fold")].map((d) => ({
    title: d.querySelector(".fold-title")?.textContent,
    summary: d.querySelector(".fold-summary")?.textContent,
    icon: !!d.querySelector("summary .fold-icon svg"),
    open: (d as HTMLDetailsElement).open,
  }));
  const shown = HOW_TALOS_WORKS.filter((s) => !s.gate);
  expect(folds).toEqual(shown.map((s, i) => ({ title: s.title, summary: s.summary, icon: true, open: i === 0 })));
  expect(host.querySelector("details.fold .about-section")?.textContent).toContain(shown[0].body[0]);
  act(() => root.unmount());
});
