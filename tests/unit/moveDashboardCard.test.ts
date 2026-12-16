import { expect, it } from "vitest";
import { moveDashboardCard } from "@/lib/moveDashboardCard";

it("inserts at the target slot in either direction without mutating the draft", () => {
  const ids = ["weight", "runs", "nutrition", "chess"];
  const next = moveDashboardCard(ids, 0, 2);
  expect(next).toEqual(["runs", "nutrition", "weight", "chess"]);
  expect(moveDashboardCard(next, 2, 0)).toEqual(ids);
  expect(ids[0]).toBe("weight");
});

it("ignores drops outside the grid and moves past either end", () => {
  const ids = ["weight", "runs"];
  for (const [from, to] of [[0, -1], [1, 2], [1, 1], [-1, 0]]) {
    expect(moveDashboardCard(ids, from, to)).toBe(ids);
  }
});
