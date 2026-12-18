// The tracker picks a first visit starts from, and a return brings back.

import { describe, expect, it } from "vitest";
import { startingPicks } from "@/lib/onboarding/startingPicks";

describe("startingPicks", () => {
  it("starts a first visit with no optional picks when no answers exist (Long Term is always on)", () => {
    expect(startingPicks([])).toEqual([]);
  });
  it("brings back the last picks, including Weight and Nutrition when picked", () => {
    expect(startingPicks(["runs", "personal", "weight", "nutrition"]).sort()).toEqual(["nutrition", "personal", "runs", "weight"]);
  });
});
