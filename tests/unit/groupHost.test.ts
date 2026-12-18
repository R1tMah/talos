// Inside a custom group's page the group's strip is the header: a member screen keeps its actions, not its title or back arrow.

import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ScreenHeader } from "@/components/ui";
import { groupCardShown } from "@/lib/groupCardShown";
import { GroupHostContext } from "@/lib/GroupHostContext";

const header = (inGroup: boolean) =>
  renderToStaticMarkup(
    createElement(GroupHostContext.Provider, { value: inGroup }, createElement(ScreenHeader, { title: "Nutrition", back: "/tabs", right: createElement("button", null, "Export") })),
  );

describe("a member screen inside a group", () => {
  it("on its own page keeps its header", () => {
    const html = header(false);
    expect(html).toContain("<h1>Nutrition</h1>");
    expect(html).toContain('aria-label="Back to Home"');
  });

  it("keeps only its actions", () => {
    const html = header(true);
    expect(html).not.toContain("<h1");
    expect(html).not.toContain("Back to Home");
    expect(html).toContain("<button>Export</button>");
  });

  it("with nothing to act on renders nothing at all", () => {
    expect(renderToStaticMarkup(createElement(GroupHostContext.Provider, { value: true }, createElement(ScreenHeader, { title: "Runs", back: "/tabs" })))).toBe("");
  });
});

describe("which cards a group shows", () => {
  it("drops an archived tracker, whichever of its cards", () => {
    const archived = new Set(["nutrition"]);
    for (const card of ["nutrition", "meals", "foods"]) expect(groupCardShown(card, archived, true)).toBe(false);
    expect(groupCardShown("weight", archived, true)).toBe(true);
  });

  it("drops the owner's cards for anyone else, and a feature that's off", () => {
    for (const card of ["journal", "content", "behavioral", "learning", "reminders", "portfolio"]) expect(groupCardShown(card, new Set(), false), card).toBe(false);
    for (const card of ["journal", "content", "behavioral", "reminders", "portfolio"]) expect(groupCardShown(card, new Set(), true, new Set(["portfolio"])), card).toBe(true);
    expect(groupCardShown("portfolio", new Set(), true, new Set())).toBe(false);
    expect(groupCardShown("portfolio-timeline", new Set(), true, null)).toBe(true);
    expect(groupCardShown("journal", new Set(["journal"]), true)).toBe(false);
  });

  it("hides Lifts only by its own switch: an archived Weight leaves it (existing users who hid Weight keep seeing Lifts, as before)", () => {
    expect(groupCardShown("lifts", new Set(["weight"]), false)).toBe(true);
    expect(groupCardShown("lifts", new Set(["lifts"]), false)).toBe(false);
    expect(groupCardShown("weight", new Set(["lifts"]), false)).toBe(true);
  });

  it("always shows the cards with no switch of their own", () => {
    for (const card of ["letters", "letters-opened", "resume-base", "resume-files", "journal:abc"]) expect(groupCardShown(card, new Set(), false), card).toBe(true);
  });
});
