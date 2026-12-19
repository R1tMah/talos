// Which settings screens health setup shows depends only on what was picked and which trackers
// are on: logging only always wins, a tracker that's off never brings a screen, and Lifts and
// Runs have no setting to show.
import { describe, expect, it } from "vitest";
import { HEALTH_FOCUS_OPTIONS } from "@/lib/health/HEALTH_FOCUS_OPTIONS";
import type { HealthFocus } from "@/lib/health/HealthFocus";
import { healthPanels } from "@/lib/health/healthPanels";

const ALL = ["weight", "nutrition", "lifts", "runs"];

describe("healthPanels", () => {
  const cases: [HealthFocus[], string[], string[]][] = [
    [[], ALL, []],
    [["weight"], ALL, ["weight_direction", "nutrition_targets"]],
    [["weight"], ["weight"], ["weight_direction"]],
    [["weight"], ["nutrition"], []],
    [["weight"], [], []],
    [["nutrition"], ALL, ["nutrition_targets"]],
    [["nutrition"], ["weight", "lifts"], []],
    [["weight", "nutrition"], ALL, ["weight_direction", "nutrition_targets"]],
    [["nutrition", "weight"], ALL, ["weight_direction", "nutrition_targets"]],
    [["weight", "nutrition"], ["nutrition"], ["nutrition_targets"]],
    [["strength"], ALL, []],
    [["activity"], ALL, []],
    [["general"], ALL, []],
    [["strength", "activity", "general"], ALL, []],
    [["general", "nutrition"], ALL, ["nutrition_targets"]],
    [["logging"], ALL, []],
    [["logging", "weight", "nutrition"], ALL, []],
    [["weight", "strength", "activity", "nutrition", "general", "logging"], ALL, []],
  ];
  for (const [focus, tabs, want] of cases) {
    it(`[${focus}] with [${tabs}] → [${want}]`, () => {
      expect(healthPanels(focus, tabs)).toEqual(want);
    });
  }

  it("never shows a Lifts screen, whatever is picked", () => {
    const keys = HEALTH_FOCUS_OPTIONS.map((o) => o.key);
    for (let mask = 0; mask < 1 << keys.length; mask++) {
      const focus = keys.filter((_, i) => mask & (1 << i));
      expect(healthPanels(focus, ALL)).not.toContain("lifts");
    }
  });

  it("gives the same answer every time and leaves its arguments alone", () => {
    const focus: HealthFocus[] = ["nutrition", "weight"];
    const tabs = ["nutrition", "weight"];
    const first = healthPanels(focus, tabs);
    expect(healthPanels(focus, tabs)).toEqual(first);
    expect(focus).toEqual(["nutrition", "weight"]);
    expect(tabs).toEqual(["nutrition", "weight"]);
  });
});

describe("HEALTH_FOCUS_OPTIONS", () => {
  it("offers the six answers, each with a one-line description", () => {
    expect(HEALTH_FOCUS_OPTIONS.map((o) => o.key)).toEqual(["weight", "strength", "activity", "nutrition", "general", "logging"]);
    for (const o of HEALTH_FOCUS_OPTIONS) {
      expect(o.description).not.toMatch(/\n|!/);
      expect(o.description.length).toBeLessThan(90);
    }
  });
});
