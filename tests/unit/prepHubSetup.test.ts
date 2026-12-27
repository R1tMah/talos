// Career setup offers LeetCode and the mocks as sections inside Preparation, not as trackers of
// their own: under software engineering only, each its own switch, nested under Preparation.
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { CareerSetupChoices } from "@/components/career/CareerSetupChoices";
import { CAREER_MODULES } from "@/lib/careerSetup/CAREER_MODULES";
import { SPECIALIST_TABS } from "@/lib/SPECIALIST_TABS";

const ALL = CAREER_MODULES.map((m) => m.key);
const render = (track: "swe" | "general", modules: string[] = ["applications"], available = ALL) =>
  renderToStaticMarkup(createElement(CareerSetupChoices, { setup: { track, modules }, onChange: () => {}, available }));
const inside = (html: string) => html.split('aria-label="Inside Preparation"')[1]?.split("</ul>")[0] ?? "";

describe("Career setup's modules", () => {
  it("names every software-engineering tracker a section of Preparation", () => {
    for (const m of CAREER_MODULES) expect(m.parent, m.key).toBe(SPECIALIST_TABS.includes(m.key as never) ? "prep" : undefined);
  });

  it("software engineering: the four sit inside Preparation, after a note, each its own checkbox", () => {
    const html = render("swe", ["applications", "leetcode"]);
    const nested = inside(html);
    expect(nested).toContain("Optional sections for software-engineering interviews");
    for (const label of ["LeetCode", "System Design Mocks", "AI-Assisted Mocks", "Behavioral Mocks"]) expect(nested, label).toContain(`>${label}<`);
    expect(nested).not.toContain(">Contacts<");
    expect(nested.match(/aria-checked="true"/g)).toHaveLength(1);
    // Each appears once: nested, not also at the top level.
    expect(html.split(">LeetCode<")).toHaveLength(2);
  });

  it("an account without Behavioral isn't offered it there", () => {
    expect(inside(render("swe", ["applications"], ALL.filter((k) => k !== "behavioral")))).not.toContain("Behavioral");
  });

  it("a general job search offers none of them, and nothing nested", () => {
    const html = render("general");
    expect(html).not.toContain("Inside Preparation");
    expect(html).not.toContain(">LeetCode<");
    expect(html).toContain(">Preparation<");
  });
});
