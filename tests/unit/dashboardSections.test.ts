import { expect, it } from "vitest";
import { dashboardSections } from "../../lib/dashboardSections";
import { reorderDashboardSection } from "../../lib/reorderDashboardSection";

const layout = (order: string[]) => dashboardSections(["weight", "journals", "runs"], ["letters", "learning"], order);

it("keeps legacy order and appends a group after unsaved destination cards", () => {
  const before = layout(["runs", "learning", "weight"]);
  expect(before.main).toEqual(["runs", "weight", "journals"]);
  expect(before.once).toEqual(["learning", "letters"]);
  const after = layout(before.transfer("journals"));
  expect(after.main).toEqual(["runs", "weight"]);
  expect(after.once).toEqual(["learning", "letters", "journals"]);
});

it("preserves a moved card while hidden and reorders both sections independently", () => {
  const moved = layout([]).transfer("journals");
  const hidden = dashboardSections(["weight", "runs"], ["letters", "learning"], moved);
  expect(hidden.once).toEqual(["letters", "learning"]);
  const first = reorderDashboardSection(moved, ["learning", "letters"]);
  const restored = layout(reorderDashboardSection(first, ["runs", "weight"]));
  expect(restored.once).toEqual(["learning", "letters", "journals"]);
  expect(restored.main).toEqual(["runs", "weight"]);
  const back = layout(restored.transfer("journals"));
  expect(back.main).toEqual(["runs", "weight", "journals"]);
  expect(back.once).toEqual(["learning", "letters"]);
});

it("can empty and refill either section", () => {
  const single = (order: string[]) => dashboardSections([], ["letters"], order);
  const main = single(single([]).transfer("letters"));
  expect(main.once).toEqual([]);
  expect(main.main).toEqual(["letters"]);
  expect(single(main.transfer("letters")).once).toEqual(["letters"]);
});
