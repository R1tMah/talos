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
import { SPECIALIST_TABS } from "@/lib/SPECIALIST_TABS";

describe("tab sections", () => {
  it("put every hideable tab in exactly one section", () => {
    const keys = TAB_SECTIONS.flatMap((s) => s.keys);
    expect([...keys].sort()).toEqual(ARCHIVABLE.map((t) => t.key).sort());
  });

  it("render a switch per tab and count what's on in each section", () => {
    const html = renderToStaticMarkup(createElement(TabSections, { isOn: (k) => k === "leetcode" || k === "behavioral", onToggle: () => {} }));
    expect(html.match(/role="switch"/g)).toHaveLength(ARCHIVABLE.length);
    expect(html).toContain("2 of 4 on");
  });

  it("keep Recruiting to what any job search uses", () => {
    expect(TAB_SECTIONS.find((s) => s.title === "Recruiting")!.keys).toEqual(["applications", "callbacks", "prep", "contacts", "resume"]);
  });

  it("put every software-engineering tracker together in one section, right after Recruiting, saying they're optional", () => {
    const i = TAB_SECTIONS.findIndex((s) => s.title === "Software engineering prep");
    expect(TAB_SECTIONS[i - 1].title).toBe("Recruiting");
    expect(TAB_SECTIONS[i].keys).toEqual([...SPECIALIST_TABS]);
    expect(TAB_SECTIONS[i].note).toMatch(/^Optional/);
    for (const s of TAB_SECTIONS) if (s !== TAB_SECTIONS[i]) for (const t of SPECIALIST_TABS) expect(s.keys, s.title).not.toContain(t);
    const html = renderToStaticMarkup(createElement(TabSections, { isOn: () => false, onToggle: () => {} }));
    const summary = html.split("<summary>").find((x) => x.includes("Software engineering prep"))!.split("</summary>")[0];
    expect(summary).toContain(TAB_SECTIONS[i].note);
  });

  it("give Lifts its own switch in Health, apart from Weight", () => {
    expect(TAB_SECTIONS.find((s) => s.title === "Health")!.keys).toEqual(["weight", "nutrition", "lifts", "runs"]);
  });
});
