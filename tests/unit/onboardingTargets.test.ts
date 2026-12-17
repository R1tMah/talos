// The daily targets screen is only in the setup of someone who came to get in shape: everyone
// else goes from the dashboard step straight on, Back skips it, and the dots don't count it. A user
// with no answers saved predates the intent step and keeps it.
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

const setStep = vi.hoisted(() => vi.fn(async (_: string) => {}));
vi.mock("@/lib/onboarding/onboardingStore", () => ({ onboardingStore: { setStep, setStartedOn: async () => {} } }));
vi.mock("@/utils/supabase/client", () => ({ createClient: () => ({ auth: {}, rpc: () => new Promise(() => {}) }) }));
const state = vi.hoisted(() => ({ current: {} as Record<string, unknown> }));
vi.mock("@/lib/onboarding/useOnboardingState", () => ({ useOnboardingState: () => ({ state: state.current, refresh: async () => state.current }) }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace() {}, push() {} }) }));
// The tab picker hands its onDone out, so the test can press its Continue.
const tabsDone = vi.hoisted(() => ({ current: null as null | (() => Promise<void>) }));
vi.mock("@/components/onboarding/TabsStep", () => ({
  TabsStep: ({ onDone }: { onDone: () => Promise<void> }) => {
    tabsDone.current = onDone;
    return createElement("i", null, "TabsStep");
  },
}));
// So does the dashboard step, which comes right after it.
const dashboardDone = vi.hoisted(() => ({ current: null as null | (() => Promise<void>) }));
vi.mock("@/components/onboarding/DashboardStep", () => ({
  DashboardStep: ({ onDone }: { onDone: () => Promise<void> }) => {
    dashboardDone.current = onDone;
    return createElement("i", null, "DashboardStep");
  },
}));
for (const step of ["IntentStep", "SeasonStep", "TargetsStep", "NotificationsStep", "FinishOnLaptopStep", "PhoneStep"]) {
  vi.doMock(`@/components/onboarding/${step}`, () => ({ [step]: () => createElement("i", null, step) }));
}

import { nextScreen } from "@/lib/onboarding/nextScreen";
import { onboardingScreens } from "@/lib/onboarding/onboardingScreens";
import { previousScreen } from "@/lib/onboarding/previousScreen";
import { stepLabel } from "@/lib/onboarding/stepLabel";
import type { Intent } from "@/lib/onboarding/types";

const render = async (step: string, kind: "phone" | "computer", intents: Intent[], initialScreen?: "dashboard") => {
  const { OnboardingFlow } = await import("@/components/onboarding/OnboardingFlow");
  state.current = { step, path: null, firstLogAt: null, tabs: [], banner: "unseen", intents, startedOn: "2026-12-12" };
  return renderToStaticMarkup(createElement(OnboardingFlow, { initialKind: kind, initialScreen }));
};
const dots = (html: string) => html.match(/<div class="ob-progress".*?<\/div>/)![0].match(/<span/g)!.length;

describe("the targets screen in the order", () => {
  it("is there for Get in shape, alone or with other answers", () => {
    expect(onboardingScreens("phone", ["shape"])).toEqual(["intent", "text_size", "tabs", "dashboard", "targets", "notifications", "laptop"]);
    expect(onboardingScreens("computer", ["job", "shape"])).toEqual(["intent", "text_size", "tabs", "dashboard", "targets", "phone"]);
    expect(nextScreen("dashboard", "phone", ["shape"], null)).toBe("targets");
  });
  it("is left out without it: the dashboard step goes on to the next screen, and Back comes back to it", () => {
    expect(onboardingScreens("phone", ["job"])).toEqual(["intent", "text_size", "tabs", "dashboard", "notifications", "laptop"]);
    expect(onboardingScreens("computer", ["journal", "habits"])).toEqual(["intent", "text_size", "tabs", "dashboard", "phone"]);
    expect(nextScreen("dashboard", "phone", ["job"], null)).toBe("notifications");
    expect(nextScreen("dashboard", "computer", ["job"], null)).toBe("phone");
    expect(previousScreen("notifications", "phone", ["job"])).toBe("dashboard");
    expect(previousScreen("phone", "computer", ["job"])).toBe("dashboard");
    expect(stepLabel("laptop", "phone", ["job"])).toBe("Step 6 of 6");
    expect(stepLabel("phone", "computer", ["other"])).toBe("Step 5 of 5");
  });
  it("stays for a user with no answers saved, who got past the intent step before it existed", () => {
    expect(onboardingScreens("phone", [])).toContain("targets");
    expect(nextScreen("dashboard", "computer", [], null)).toBe("targets");
    expect(previousScreen("phone", "computer", [])).toBe("targets");
  });
});

describe("OnboardingFlow", () => {
  it("counts only the screens this user will see in the dots and the step number", async () => {
    const job = await render("notifications", "phone", ["job"]);
    expect(dots(job)).toBe(6);
    expect(job).toContain('aria-label="Step 5 of 6"');
    const shape = await render("notifications", "phone", ["shape"]);
    expect(dots(shape)).toBe(7);
    expect(shape).toContain('aria-label="Step 6 of 7"');
  });
  it("sends the tab picker's Continue to the dashboard step, saving no step: it's within \"tabs\"", async () => {
    vi.stubGlobal("window", { scrollTo() {} });
    await render("tabs", "computer", ["job"]);
    setStep.mockClear();
    await tabsDone.current!();
    vi.unstubAllGlobals();
    expect(setStep).not.toHaveBeenCalled();
  });
  it("sends the dashboard step's Continue past targets without Get in shape, and to it with", async () => {
    vi.stubGlobal("window", { scrollTo() {} });
    expect(await render("tabs", "computer", ["job"], "dashboard")).toContain("<i>DashboardStep</i>");
    setStep.mockClear();
    await dashboardDone.current!();
    expect(setStep).toHaveBeenCalledWith("finish");

    await render("tabs", "computer", ["shape"], "dashboard");
    setStep.mockClear();
    await dashboardDone.current!();
    vi.unstubAllGlobals();
    // Targets is within the stored "tabs" step, so nothing is saved on the way there.
    expect(setStep).not.toHaveBeenCalled();
  });
});
