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
    expect(html).toContain("2 of 9 on");
  });

  it("keep Recruiting to what any job search uses, with the software-engineering trackers inside Preparation", () => {
    const recruiting = TAB_SECTIONS.find((s) => s.title === "Recruiting")!;
    expect(recruiting.keys.filter((k) => !SPECIALIST_TABS.includes(k))).toEqual(["applications", "callbacks", "prep", "contacts", "resume"]);
    expect(recruiting.nested).toEqual({ prep: [...SPECIALIST_TABS] });
    expect(recruiting.nestedNote).toMatch(/Optional/);
    expect(TAB_SECTIONS.map((s) => s.title)).not.toContain("Software engineering prep");
  });

  it("render the nested trackers once each, indented under Preparation with the note", () => {
    const html = renderToStaticMarkup(createElement(TabSections, { isOn: () => false, onToggle: () => {} }));
    const inside = html.split('aria-label="Inside Preparation"')[1].split("</div></div>")[0];
    for (const t of ["LeetCode", "System Design Mocks", "AI-Assisted Mocks", "Behavioral Mocks"]) {
      expect(html.split(`aria-label="${t} on"`)).toHaveLength(2);
      expect(inside, t).toContain(`aria-label="${t} on"`);
    }
  });

  it("give Lifts its own switch in Health, apart from Weight", () => {
    expect(TAB_SECTIONS.find((s) => s.title === "Health")!.keys).toEqual(["weight", "nutrition", "lifts", "runs"]);
  });
});
