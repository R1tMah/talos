// Onboarding's editor keeps the everyday ⋯ actions at the top and folds the advanced ones into More
// options…, dropping none; Home's editor keeps the flat list and both buttons in view.
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { DashboardEditBar } from "@/components/DashboardEditBar";
import type { CardMenuItem } from "@/lib/CardMenuItem";
import { simpleCardMenu } from "@/lib/simpleCardMenu";

const item = (key: string): CardMenuItem => ({ key, label: key });
const keys = (items: CardMenuItem[]) => items.map((i) => i.key);

describe("simpleCardMenu", () => {
  it("folds Edit group, statistics and Ungroup into More options…, last, and keeps the rest in order", () => {
    const menu = simpleCardMenu(["takeOut", "editGroup", "customize", "earlier", "later", "moveToOnce", "ungroup"].map(item));
    expect(keys(menu)).toEqual(["takeOut", "earlier", "later", "moveToOnce", "more"]);
    expect(keys(menu.at(-1)!.items!)).toEqual(["editGroup", "customize", "ungroup"]);
  });
  it("leaves a card with nothing advanced as it was, with no empty More options…", () => {
    expect(keys(simpleCardMenu(["addToGroup", "later", "moveToOnce", "archive"].map(item)))).toEqual(["addToGroup", "later", "moveToOnce", "archive"]);
  });
});

describe("DashboardEditBar", () => {
  const dash = { saving: false, error: false, dirty: false, cancel() {}, done: async () => true, restoreDefaults() {} } as never;
  it("hosted, puts Create group and Restore default order behind More options", () => {
    const html = renderToStaticMarkup(createElement(DashboardEditBar, { dash, onCreateGroup() {}, hostActions: true }));
    expect(html).toMatch(/<details[^>]*><summary>More options.*<\/summary>.*Create group.*Restore default order.*<\/details>/);
  });
  it("on Home, shows them in view, with Done and Cancel", () => {
    const html = renderToStaticMarkup(createElement(DashboardEditBar, { dash, onCreateGroup() {} }));
    expect(html).not.toContain("<details");
    expect(html).toContain("Create group");
    expect(html).toContain("Done");
  });
});
