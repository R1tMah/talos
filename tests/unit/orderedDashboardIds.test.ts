import { expect, it } from "vitest";
import { orderedDashboardIds } from "../../lib/orderedDashboardIds";

it("keeps default order on reset", () => {
  expect(orderedDashboardIds(["weight", "runs"], [])).toEqual(["weight", "runs"]);
});

it("projects saved order onto each visible section and appends new cards", () => {
  const saved = ["letters", "runs", "archived", "runs", "weight", "learning"];
  expect(orderedDashboardIds(["weight", "nutrition", "runs", "chess"], saved))
    .toEqual(["runs", "weight", "nutrition", "chess"]);
  expect(orderedDashboardIds(["learning", "letters"], saved)).toEqual(["letters", "learning"]);
});
