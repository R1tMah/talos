// A health tracker an area answer turns on by default isn't an explicit tap, so it alone doesn't
// bring in health setup. Today only Health & fitness turns any on (and shows it anyway), so the
// answers' trackers are stood in for here: 3b-areas may give other answers health trackers.
import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/onboarding/intentTabs", () => ({ intentTabs: (intents: string[]) => (intents.includes("habits") ? ["reminders", "runs"] : []) }));

import { healthBranchShown } from "@/lib/onboarding/healthBranchShown";

describe("healthBranchShown with an answer that turns on a health tracker", () => {
  it("doesn't count that tracker, left on as it opened", () => {
    expect(healthBranchShown(["habits"], ["reminders", "runs"])).toBe(false);
  });
  it("counts another health tracker switched on", () => {
    expect(healthBranchShown(["habits"], ["reminders", "runs", "weight"])).toBe(true);
  });
});
