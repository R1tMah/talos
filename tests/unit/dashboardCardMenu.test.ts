import { describe, expect, it } from "vitest";
import { dashboardCardMenu } from "../../lib/dashboardCardMenu";

const tracker = { section: "main" as const, index: 1, count: 3, isGroup: false, canGroup: true, customizable: true, archivable: true };

describe("a card's edit menu", () => {
  it("offers a lone tracker grouping, stats, both moves, the other section and archive", () => {
    expect(dashboardCardMenu(tracker)).toEqual(["addToGroup", "customize", "earlier", "later", "moveToOnce", "archive"]);
  });

  it("offers a group card editing and ungrouping, never joining or archiving", () => {
    expect(dashboardCardMenu({ ...tracker, isGroup: true, archivable: true })).toEqual(["editGroup", "customize", "earlier", "later", "moveToOnce", "ungroup"]);
  });

  it("leaves out a move past either end of the section", () => {
    expect(dashboardCardMenu({ ...tracker, index: 0 })).not.toContain("earlier");
    expect(dashboardCardMenu({ ...tracker, index: 2 })).not.toContain("later");
    expect(dashboardCardMenu({ ...tracker, index: 0, count: 1 })).toEqual(["addToGroup", "customize", "moveToOnce", "archive"]);
  });

  it("moves a card in Once in a while back to the Dashboard", () => {
    expect(dashboardCardMenu({ ...tracker, section: "once" })).toContain("moveToDashboard");
    expect(dashboardCardMenu({ ...tracker, section: "once" })).not.toContain("moveToOnce");
  });

  it("leaves out what a card can't do", () => {
    expect(dashboardCardMenu({ ...tracker, canGroup: false, customizable: false, archivable: false, count: 1, index: 0 })).toEqual(["moveToOnce"]);
  });
});
