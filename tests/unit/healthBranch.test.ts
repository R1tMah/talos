// @vitest-environment happy-dom
// Health setup's screens: what each button saves and where it goes, the step count following the
// focus, focus on each new heading, and resuming. In onboarding a failed save never holds anyone
// up; in Settings it stops and says so.
import { act, createElement, createRef } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";

// The panels and which of them a focus asks for belong to 4c-health-settings: stand-ins here, so
// these tests are about the shell.
vi.mock("@/lib/health/healthPanels", () => ({
  healthPanels: (focus: string[], tabsOn: string[]) =>
    focus.includes("logging") ? [] : [...(focus.includes("weight") && tabsOn.includes("weight") ? ["weight_direction"] : []), ...(focus.includes("nutrition") ? ["nutrition_targets"] : [])],
}));
vi.mock("@/components/health/WeightDirectionPanel", () => ({
  WeightDirectionPanel: ({ onChange }: { onChange: (d: string, p: number | null) => void }) => createElement("button", { type: "button", onClick: () => onChange("lose", 1) }, "Pick lose"),
}));
vi.mock("@/components/health/NutritionTargetsPanel", () => ({
  NutritionTargetsPanel: ({ onDone }: { onDone: () => void }) => createElement("button", { type: "button", onClick: onDone }, "Targets done"),
}));

import { HealthBranch } from "@/components/health/HealthBranch";
import type { HealthNav } from "@/lib/health/HealthNav";
import type { HealthSetup } from "@/lib/health/HealthSetup";
import { NO_HEALTH_SETUP } from "@/lib/health/NO_HEALTH_SETUP";

let root: Root;
afterEach(() => {
  act(() => root.unmount());
  document.body.innerHTML = "";
});

const mount = async (setup: HealthSetup, { onboarding = true, fail = false, fromAfter = false, tabsOn = ["weight", "nutrition"] } = {}) => {
  window.scrollTo = () => {};
  const saved: Partial<HealthSetup>[] = [];
  const save = vi.fn(async (c: Partial<HealthSetup>) => {
    saved.push(c);
    if (fail) throw new Error("relation does not exist");
  });
  const onDone = vi.fn();
  const onExitBack = vi.fn();
  const navRef = createRef<HealthNav | null>();
  root = createRoot(document.body.appendChild(document.createElement("div")));
  await act(async () => root.render(createElement(HealthBranch, { setup, tabsOn, save, onboarding, fromAfter, navRef, onDone, onExitBack })));
  return { saved, save, onDone, onExitBack, navRef };
};
const button = (text: string) => [...document.querySelectorAll("button")].find((b) => b.textContent?.includes(text))!;
const click = (text: string) => act(async () => button(text).click());
const heading = () => document.querySelector("h2")!.textContent;
const step = () => document.querySelector(".ob-health-step")!.textContent;

describe("health setup in onboarding", () => {
  it("starts at focus and goes to each setting, saving the screen at each move and the answers with Continue, then done", async () => {
    const { saved, onDone } = await mount(NO_HEALTH_SETUP);
    expect(heading()).toBe("What do you want to track?");
    expect(document.activeElement).toBe(document.querySelector("h2"));
    expect(step()).toBe("Health setup, step 1 of 1");
    expect(button("Continue").disabled).toBe(true);
    await click("Weight");
    expect(step()).toBe("Health setup, step 1 of 2");
    await click("Nutrition");
    expect(step()).toBe("Health setup, step 1 of 3");
    await click("Continue");
    expect(heading()).toBe("Your weight");
    await click("Pick lose");
    await click("Continue");
    expect(heading()).toBe("Daily targets");
    expect(onDone).not.toHaveBeenCalled();
    await click("Targets done");
    expect(onDone).toHaveBeenCalledOnce();
    expect(saved).toEqual([
      { status: "in_progress", screen: "focus" },
      { focus: ["weight", "nutrition"], status: "in_progress", screen: "weight_direction" },
      { direction: "lose", pace: 1, status: "in_progress", screen: "nutrition_targets" },
      { status: "done", screen: null },
    ]);
  });

  it("lays the focus answers out as the areas question's cards: icon, label, description, tick", async () => {
    await mount({ ...NO_HEALTH_SETUP, status: "in_progress", screen: "focus" });
    const list = document.querySelector("ul")!;
    // .ob-checklist's rows are a 22px column and the text: the whole button landed in the 22px column.
    expect(list.className).toBe("ob-intents");
    const options = [...list.querySelectorAll("li > button.ob-intent")];
    expect(options).toHaveLength(6);
    for (const b of options) {
      expect([...b.children].map((c) => c.className)).toEqual(["ob-intent-icon", "ob-intent-text", "ob-tick"]);
      expect(b.querySelector(".ob-intent-icon svg")).not.toBeNull();
      expect(b.querySelector(".ob-intent-label")!.textContent).not.toBe("");
      expect(b.querySelector(".ob-intent-desc")!.textContent).not.toBe("");
    }
  });
  it("finishes right after the focus when nothing is left to set up", async () => {
    const { saved, onDone } = await mount({ ...NO_HEALTH_SETUP, status: "in_progress", screen: "focus" });
    await click("Logging only");
    expect(step()).toBe("Health setup, step 1 of 1");
    await click("Continue");
    expect(onDone).toHaveBeenCalledOnce();
    expect(saved).toEqual([{ focus: ["logging"], status: "done", screen: null }]);
  });

  it("resumes a legacy intro at the actual setup questions", async () => {
    const { saved, navRef } = await mount({ ...NO_HEALTH_SETUP, status: "in_progress", screen: "intro" });
    expect(heading()).toBe("What do you want to track?");
    expect(button("Configure later")).toBeUndefined();
    expect(navRef.current).toEqual({ back: expect.any(Function) });
    expect(saved).toEqual([{ status: "in_progress", screen: "focus" }]);
  });

  it("Back goes through its own screens, then out to the trackers, putting the status back as it came in", async () => {
    const { saved, onExitBack, navRef } = await mount({ ...NO_HEALTH_SETUP, status: "done", focus: ["weight"], direction: "observe" }, { fromAfter: true });
    // Back from the screen after a finished setup opens its last screen.
    expect(heading()).toBe("Your weight");
    await act(async () => navRef.current!.back());
    expect(heading()).toBe("What do you want to track?");
    expect(document.querySelector(".ob-step")!.getAttribute("data-dir")).toBe("prev");
    await act(async () => navRef.current!.back());
    expect(onExitBack).toHaveBeenCalledOnce();
    expect(saved.at(-1)).toEqual({ status: "done", screen: null });
  });

  it("resumes on the saved screen with the saved answers, saving nothing on the way in", async () => {
    const { saved } = await mount({ ...NO_HEALTH_SETUP, status: "in_progress", screen: "weight_direction", focus: ["weight", "nutrition"] });
    expect(heading()).toBe("Your weight");
    expect(step()).toBe("Health setup, step 2 of 3");
    expect(saved).toEqual([]);
  });

  it("moves on when a save fails (the table not there yet)", async () => {
    const { onDone } = await mount(NO_HEALTH_SETUP, { fail: true });
    expect(heading()).toBe("What do you want to track?");
    await click("Logging only");
    await click("Continue");
    expect(onDone).toHaveBeenCalledOnce();
  });
});

describe("health setup in Settings", () => {
  it("opens on the saved answers, saves only them, and says Done on the last screen", async () => {
    const { saved, onDone } = await mount({ ...NO_HEALTH_SETUP, status: "later", focus: ["weight"] }, { onboarding: false });
    expect(heading()).toBe("What do you want to track?");
    expect(button("Weight").getAttribute("aria-checked")).toBe("true");
    expect(step()).toBe("Health setup, step 1 of 2");
    expect(saved).toEqual([]);
    await click("Continue");
    expect(heading()).toBe("Your weight");
    expect(button("Done")).toBeTruthy();
    await click("Back");
    expect(heading()).toBe("What do you want to track?");
    await click("Continue");
    await click("Done");
    expect(onDone).toHaveBeenCalledOnce();
    expect(saved).toEqual([{ focus: ["weight"] }, { focus: ["weight"] }, { direction: null, pace: null, status: "done", screen: null }]);
  });

  it("stops and says so when a save fails", async () => {
    const { onDone } = await mount({ ...NO_HEALTH_SETUP, focus: ["logging"] }, { onboarding: false, fail: true });
    await click("Done");
    expect(onDone).not.toHaveBeenCalled();
    expect(document.querySelector("[role=alert]")!.textContent).toBe("Couldn't save. Try again.");
  });
});
