// Before the dashboard step, the order predicts health setup from the trackers the areas will turn
// on (onboardingPicks): an area that turns on Weight or Nutrition brings it in, one that turns on
// only Lifts or Runs doesn't. Today only Health & fitness turns any health tracker on, so the
// answers' trackers are stood in for here.
import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/onboarding/intentTabs", () => ({
  intentTabs: (intents: string[]) => (intents.includes("habits") ? ["reminders", "runs"] : intents.includes("journal") ? ["personal", "weight"] : []),
}));

import { healthBranchShown } from "@/lib/onboarding/healthBranchShown";
import { onboardingPicks } from "@/lib/onboarding/onboardingPicks";

describe("health setup predicted from an answer that turns on a health tracker", () => {
  it("isn't brought in by Runs, left on as it opened", () => {
    expect(healthBranchShown(onboardingPicks({ intents: ["habits"], tabs: [] }, null))).toBe(false);
  });
  it("is brought in by Weight, left on as it opened", () => {
    expect(healthBranchShown(onboardingPicks({ intents: ["journal"], tabs: [] }, null))).toBe(true);
  });
  it("goes by the saved trackers once there are some, not the answer", () => {
    expect(healthBranchShown(onboardingPicks({ intents: ["journal"], tabs: ["personal"] }, null))).toBe(false);
    expect(healthBranchShown(onboardingPicks({ intents: ["habits"], tabs: ["runs", "nutrition"] }, null))).toBe(true);
  });
});
