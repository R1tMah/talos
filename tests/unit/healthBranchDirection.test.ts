// @vitest-environment happy-dom
// Health setup with the real healthPanels: Weight management alone brings the targets screen only
// for a direction that changes calories, so Observe drops it from the count and finishes on the
// weight screen, and Back from the screen after comes in on the weight screen, not on targets.
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/components/health/WeightDirectionPanel", () => ({
  WeightDirectionPanel: ({ onChange }: { onChange: (d: string, p: number | null) => void }) =>
    createElement("div", null, createElement("button", { type: "button", onClick: () => onChange("lose", 1) }, "Pick lose"), createElement("button", { type: "button", onClick: () => onChange("observe", null) }, "Pick observe")),
}));
vi.mock("@/components/health/KeptTargetsNote", () => ({ KeptTargetsNote: () => createElement("p", null, "KeptTargetsNote") }));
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
const click = (text: string) => act(async () => [...document.querySelectorAll("button")].find((b) => b.textContent?.includes(text))!.click());
const heading = () => document.querySelector("h2")!.textContent;
const step = () => document.querySelector(".ob-health-step")!.textContent;

describe("the weight direction and the targets step", () => {
  it("Observe drops the targets step from the count and finishes on the weight screen", async () => {
    const { saved, onDone } = await mount({ ...NO_HEALTH_SETUP, status: "in_progress", screen: "weight_direction", focus: ["weight"] });
    expect(heading()).toBe("Your weight");
    await click("Pick lose");
    expect(step()).toBe("Health setup, step 3 of 4");
    await click("Pick observe");
    expect(step()).toBe("Health setup, step 3 of 3");
    await click("Continue");
    expect(onDone).toHaveBeenCalledOnce();
    expect(saved.at(-1)).toEqual({ direction: "observe", pace: null, status: "done", screen: null });
  });

  it("Back from the screen after an observed setup comes in on the weight screen", async () => {
    await mount({ ...NO_HEALTH_SETUP, status: "done", focus: ["weight"], direction: "observe" }, true);
    expect(heading()).toBe("Your weight");
    expect(step()).toBe("Health setup, step 3 of 3");
  });

  it("Lose keeps the targets step, and Continue goes to it", async () => {
    await mount({ ...NO_HEALTH_SETUP, status: "in_progress", screen: "weight_direction", focus: ["weight"] });
    await click("Pick lose");
    await click("Continue");
    expect(heading()).toBe("Daily targets");
    expect(step()).toBe("Health setup, step 4 of 4");
  });
});
