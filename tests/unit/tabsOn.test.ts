// After the dashboard step, the tab picker's remembered picks follow the editor's archive, so a
// return to the picker (Back or a reload) shows them and its Continue doesn't undo them.
import { expect, it } from "vitest";
import { startingPicks } from "@/lib/onboarding/startingPicks";
import { tabsOn } from "@/lib/onboarding/tabsOn";
import { ARCHIVABLE } from "@/lib/tabs";

it("is every archivable tab but the archived ones", () => {
  const on = tabsOn(["runs", "chess"]);
  expect(on).not.toContain("runs");
  expect(on).not.toContain("chess");
  expect(on).toContain("weight");
  expect(on).toHaveLength(ARCHIVABLE.length - 2);
});

it("is what the picker shows on a return, whatever the first answers turned on", () => {
  const on = tabsOn(ARCHIVABLE.map((t) => t.key).filter((k) => k !== "runs" && k !== "weight"));
  expect(startingPicks(on, ["job"])).toEqual(["weight", "runs"]);
});
