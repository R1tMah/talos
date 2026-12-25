import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ScreenHeader } from "@/components/ui";
import { groupCardShown } from "@/lib/groupCardShown";
import { GroupHostContext } from "@/lib/GroupHostContext";

const header = (inGroup: boolean) =>
  renderToStaticMarkup(
    createElement(GroupHostContext.Provider, { value: inGroup ? { menu: null } : null }, createElement(ScreenHeader, { title: "Nutrition", back: "/tabs", right: createElement("button", null, "Export") })),
  );

describe("a member screen inside a group", () => {
  it("on its own page keeps its header", () => {
    const html = header(false);
    expect(html).toContain("<h1>Nutrition</h1>");
    expect(html).toContain('aria-label="Back to Home"');
  });

  it("waits for the group menu to mount before rendering its actions", () => {
    expect(header(true)).toBe("");
  });

  it("with nothing to act on renders nothing at all", () => {
    expect(renderToStaticMarkup(createElement(GroupHostContext.Provider, { value: { menu: null } }, createElement(ScreenHeader, { title: "Runs", back: "/tabs" })))).toBe("");
  });
});

describe("which cards a group shows", () => {
  it("drops an archived tracker, whichever of its cards", () => {
    const archived = new Set(["nutrition"]);
    for (const card of ["nutrition", "meals", "foods"]) expect(groupCardShown(card, archived, true)).toBe(false);
    expect(groupCardShown("weight", archived, true)).toBe(true);
  });

  it("drops the owner's cards for anyone else, and a feature that's off", () => {
    for (const card of ["behavioral", "learning", "reminders", "portfolio"]) expect(groupCardShown(card, new Set(), false), card).toBe(false);
    for (const card of ["behavioral", "reminders", "portfolio"]) expect(groupCardShown(card, new Set(), true, new Set(["portfolio"])), card).toBe(true);
    expect(groupCardShown("portfolio", new Set(), true, new Set())).toBe(false);
    expect(groupCardShown("portfolio-timeline", new Set(), true, null)).toBe(true);
    expect(groupCardShown("personal", new Set(["personal"]), true)).toBe(false);
  });

  it("drops Work and Content for everyone, owner included: a saved group naming them shows the rest", () => {
    for (const card of ["journal", "content"]) {
      expect(groupCardShown(card, new Set(), true), card).toBe(false);
      expect(groupCardShown(card, new Set(), false), card).toBe(false);
    }
  });

  it("hides Lifts only by its own switch: an archived Weight leaves it (existing users who hid Weight keep seeing Lifts, as before)", () => {
    expect(groupCardShown("lifts", new Set(["weight"]), false)).toBe(true);
    expect(groupCardShown("lifts", new Set(["lifts"]), false)).toBe(false);
    expect(groupCardShown("weight", new Set(["lifts"]), false)).toBe(true);
  });

  it("always shows the cards with no switch of their own", () => {
    for (const card of ["letters", "letters-opened", "journal:abc"]) expect(groupCardShown(card, new Set(), false), card).toBe(true);
  });

  it("shows Preparation, Contacts and Resume by their own switches, whatever Applications' is, for everyone", () => {
    for (const card of ["prep", "contacts", "resume"]) {
      expect(groupCardShown(card, new Set(), false), card).toBe(true);
      expect(groupCardShown(card, new Set(["callbacks", "leetcode"]), false), card).toBe(true);
      expect(groupCardShown(card, new Set(["applications"]), false), card).toBe(true);
      expect(groupCardShown(card, new Set(["applications"]), true), card).toBe(true);
      expect(groupCardShown(card, new Set([card]), false), card).toBe(false);
      expect(groupCardShown(card, new Set([card]), true), card).toBe(false);
    }
    expect(groupCardShown("applications", new Set(["prep", "contacts", "resume"]), false)).toBe(true);
  });
});
