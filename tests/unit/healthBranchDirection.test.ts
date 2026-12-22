// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/components/health/WeightDirectionPanel", () => ({
  WeightDirectionPanel: ({ onChange }: { onChange: (d: string, p: number | null) => void }) =>
    createElement("div", null, createElement("button", { type: "button", onClick: () => onChange("lose", 1) }, "Pick lose"), createElement("button", { type: "button", onClick: () => onChange("observe", null) }, "Pick observe")),
}));
vi.mock("@/components/health/NutritionTargetsPanel", () => ({
  NutritionTargetsPanel: ({ onDone }: { onDone: () => void }) => createElement("button", { type: "button", onClick: onDone }, "Targets done"),
}));

import { HealthBranch } from "@/components/health/HealthBranch";
import type { HealthSetup } from "@/lib/health/HealthSetup";
import { NO_HEALTH_SETUP } from "@/lib/health/NO_HEALTH_SETUP";

let root: Root;
afterEach(() => {
  act(() => root.unmount());
  document.body.innerHTML = "";
});

const mount = async (setup: HealthSetup, fromAfter = false) => {
  window.scrollTo = () => {};
  const saved: Partial<HealthSetup>[] = [];
  const onDone = vi.fn();
  root = createRoot(document.body.appendChild(document.createElement("div")));
  const props = { setup, tabsOn: ["weight", "nutrition"], save: async (c: Partial<HealthSetup>) => void saved.push(c), onboarding: true, fromAfter, onDone, onExitBack: () => {} };
  await act(async () => root.render(createElement(HealthBranch, props)));
  return { saved, onDone };
};
const button = (text: string) => [...document.querySelectorAll("button")].find((b) => b.textContent?.includes(text));
const click = (text: string) => act(async () => button(text)!.click());
const heading = () => document.querySelector("h2")!.textContent;
const step = () => document.querySelector(".ob-health-step")!.textContent;

describe("the combined weight and nutrition page", () => {
  it("Observe hides weight-only targets without changing the step count", async () => {
    const { saved, onDone } = await mount({ ...NO_HEALTH_SETUP, status: "in_progress", screen: "weight_direction", focus: ["weight"] });
    expect(heading()).toBe("Weight & nutrition goals");
    await click("Pick lose");
    expect(button("Targets done")).toBeTruthy();
    expect(step()).toBe("Health setup, step 2 of 2");
    expect(button("Continue")).toBeUndefined();
    await click("Pick observe");
    expect(button("Targets done")).toBeUndefined();
    expect(step()).toBe("Health setup, step 2 of 2");
    await click("Continue");
    expect(onDone).toHaveBeenCalledOnce();
    expect(saved.at(-1)).toEqual({ direction: "observe", pace: null, status: "done", screen: null });
  });

  it("Back from the screen after an observed setup comes in on the weight screen", async () => {
    await mount({ ...NO_HEALTH_SETUP, status: "done", focus: ["weight"], direction: "observe" }, true);
    expect(heading()).toBe("Weight & nutrition goals");
    expect(step()).toBe("Health setup, step 2 of 2");
  });

  it("resumes legacy saved targets on the combined page and finishes with the updated direction", async () => {
    const { saved, onDone } = await mount({ ...NO_HEALTH_SETUP, status: "in_progress", screen: "nutrition_targets", focus: ["weight"], direction: "gain", pace: 1 });
    expect(heading()).toBe("Weight & nutrition goals");
    expect(step()).toBe("Health setup, step 2 of 2");
    await click("Pick lose");
    await click("Targets done");
    expect(onDone).toHaveBeenCalledOnce();
    expect(saved.at(-1)).toEqual({ direction: "lose", pace: 1, status: "done", screen: null });
  });

  it("keeps targets visible when Nutrition is a selected focus and the user observes weight", async () => {
    await mount({ ...NO_HEALTH_SETUP, status: "in_progress", screen: "weight_direction", focus: ["weight", "nutrition"] });
    await click("Pick observe");
    expect(button("Targets done")).toBeTruthy();
  });
});
