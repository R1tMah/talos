import { describe, expect, it } from "vitest";
import { groupNavigationCard } from "@/lib/groupNavigationCard";

describe("group navigation with Nutrition", () => {
  it("collapses legacy Nutrition tabs while keeping other group members", () => {
    const shown = ["meals", "weight", "nutrition", "foods"];
    expect([...new Set(shown.map((card) => groupNavigationCard(card, shown)))]).toEqual(["nutrition", "weight"]);
  });

  it("uses an existing library card when the group does not include the food log", () => {
    expect(groupNavigationCard("meals", ["foods", "meals"])).toBe("foods");
  });
});
