// The tab pickers list tabs only through TAB_SECTIONS, so a tab left out of it couldn't be
// turned on or off at all.
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

// As the owner, who has every tab; others: talosOwnerOnly.test.ts.
vi.mock("@/lib/useIsOwner", () => ({ useIsOwner: () => true }));
import { TabSections } from "@/components/TabSections";
import { TAB_SECTIONS } from "@/lib/tabSections";
import { ARCHIVABLE } from "@/lib/tabs";

describe("tab sections", () => {
  it("put every hideable tab in exactly one section", () => {
    const keys = TAB_SECTIONS.flatMap((s) => s.keys);
    expect([...keys].sort()).toEqual(ARCHIVABLE.map((t) => t.key).sort());
  });

  it("render a switch per tab and count what's on in each section", () => {
    const html = renderToStaticMarkup(createElement(TabSections, { isOn: (k) => k === "leetcode" || k === "behavioral", onToggle: () => {} }));
    expect(html.match(/role="switch"/g)).toHaveLength(ARCHIVABLE.length);
    expect(html).toContain("Interview prep");
    expect(html).toContain("2 of 4 on");
  });
});
