// Settings > Trackers draws its accordions like Disclosure rows through its own class, so
// onboarding's tracker picker, which shares TabSections, keeps the plain look.
import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";

vi.mock("@/lib/useIsOwner", () => ({ useIsOwner: () => false }));
vi.mock("@/lib/archivedTabs", () => ({
  useArchivedTabs: () => ({ archived: new Set<string>(["chess"]), chessKey: null, failed: false, reload: () => {} }),
  setTabArchived: async () => true,
}));

const { default: TabsSettingsPage } = await import("@/app/settings/tabs/page");
const { TrackerPicker } = await import("@/components/onboarding/TrackerPicker");

it("every Trackers section is a closed tabs-fold accordion with its count", () => {
  const html = renderToStaticMarkup(createElement(TabsSettingsPage));
  const details = html.match(/<details[^>]*>/g) ?? [];
  expect(details.length).toBeGreaterThan(3);
  for (const d of details) {
    expect(d).toContain("tabs-fold");
    expect(d).not.toMatch(/\bopen\b/);
  }
  expect(html).toMatch(/\d+ of \d+ on/);
});

it("onboarding's picker doesn't get the fold look", () => {
  const html = renderToStaticMarkup(createElement(TrackerPicker, { isOn: () => false, onToggle: () => {}, disabled: false }));
  expect(html).toContain("<details");
  expect(html).not.toContain("tabs-fold");
});

it("the fold look sets a title-case title and a 56px row", () => {
  const css = readFileSync("app/globals.css", "utf8");
  expect(css).toMatch(/\.tabs-fold > summary \{[^}]*min-height: 56px/);
  expect(css).toMatch(/\.tabs-fold > summary \.label \{[^}]*text-transform: none/);
});
