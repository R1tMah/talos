// Health setup's pure rules: the focus toggle, which screens and in what order, where it resumes,
// and the step count.
import { describe, expect, it } from "vitest";
import { healthScreens } from "@/lib/health/healthScreens";
import { healthStepLabel } from "@/lib/health/healthStepLabel";
import { NO_HEALTH_SETUP } from "@/lib/health/NO_HEALTH_SETUP";
import { resumeHealthScreen } from "@/lib/health/resumeHealthScreen";
import { toggleFocus } from "@/lib/health/toggleFocus";

describe("toggleFocus", () => {
  it("adds and removes answers, several at once", () => {
    expect(toggleFocus([], "weight")).toEqual(["weight"]);
    expect(toggleFocus(["weight"], "nutrition")).toEqual(["weight", "nutrition"]);
    expect(toggleFocus(["weight", "nutrition"], "weight")).toEqual(["nutrition"]);
  });
  it("Logging only clears the others, and any other clears it", () => {
    expect(toggleFocus(["weight", "strength"], "logging")).toEqual(["logging"]);
    expect(toggleFocus(["logging"], "activity")).toEqual(["activity"]);
    expect(toggleFocus(["logging"], "logging")).toEqual([]);
  });
});

describe("healthScreens", () => {
  const on = ["weight", "nutrition", "lifts", "runs"];
  it("drops targets that are there only for the weight direction once it's maintain or observe", () => {
    for (const d of ["maintain", "observe"] as const) expect(healthScreens(["weight"], on, d)).toEqual(["focus", "weight_direction"]);
    for (const d of ["lose", "gain", null] as const) expect(healthScreens(["weight"], on, d)).toEqual(["focus", "weight_direction", "nutrition_targets"]);
  });
  it("keeps targets Nutrition asked for, whatever the direction", () => {
    expect(healthScreens(["weight", "nutrition"], on, "observe")).toEqual(["focus", "weight_direction", "nutrition_targets"]);
  });
  it("starts with the focus, then each setting the focus asks for", () => {
    expect(healthScreens(["weight", "nutrition"], on)).toEqual(["focus", "weight_direction", "nutrition_targets"]);
  });
  it("opens Settings straight on the focus", () => {
    expect(healthScreens(["weight"], on)).toEqual(["focus", "weight_direction", "nutrition_targets"]);
  });
  it("ends after the focus when nothing is left to set up", () => {
    expect(healthScreens(["logging"], on)).toEqual(["focus"]);
    expect(healthScreens([], on)).toEqual(["focus"]);
  });
});

describe("healthStepLabel", () => {
  it("counts only the screens this user sees, so it changes with the focus", () => {
    const on = ["weight", "nutrition"];
    expect(healthStepLabel("focus", healthScreens(["logging"], on))).toBe("Health setup, step 1 of 1");
    expect(healthStepLabel("focus", healthScreens(["weight", "nutrition"], on))).toBe("Health setup, step 1 of 3");
    expect(healthStepLabel("nutrition_targets", healthScreens(["nutrition"], on))).toBe("Health setup, step 2 of 2");
  });
});

describe("resumeHealthScreen", () => {
  const screens = ["focus", "weight_direction", "nutrition_targets"] as const;
  it("opens an in-progress setup on its own screen", () => {
    expect(resumeHealthScreen({ ...NO_HEALTH_SETUP, status: "in_progress", screen: "weight_direction" }, screens)).toBe("weight_direction");
  });
  it("opens on the first screen when the saved one isn't among this user's any more", () => {
    expect(resumeHealthScreen({ ...NO_HEALTH_SETUP, status: "in_progress", screen: "lifts" }, screens)).toBe("focus");
  });
  it("opens a finished setup on its last screen when Back came into it, and on the first otherwise", () => {
    const done = { ...NO_HEALTH_SETUP, status: "done" as const };
    expect(resumeHealthScreen(done, screens, true)).toBe("nutrition_targets");
    expect(resumeHealthScreen(done, screens)).toBe("focus");
    expect(resumeHealthScreen({ ...NO_HEALTH_SETUP, status: "skipped" }, screens, true)).toBe("focus");
    expect(resumeHealthScreen(NO_HEALTH_SETUP, screens)).toBe("focus");
  });
});
