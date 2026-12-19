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
vi.mock("@/lib/onboarding/useOnboardingState", () => ({ useOnboardingState: () => ({ state: state.current, refresh: async () => state.current, refreshWith: async (apply?: () => void) => (apply?.(), state.current) }) }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace() {}, push() {} }) }));
// The tab picker hands its onDone out, so the test can press its Continue.
const dashboardDone = vi.hoisted(() => ({ current: null as null | (() => Promise<void>) }));
vi.mock("@/components/onboarding/DashboardStep", () => ({
  DashboardStep: ({ onDone }: { onDone: () => Promise<void> }) => {
    dashboardDone.current = onDone;
    return createElement("i", null, "DashboardStep");
  },
}));
for (const step of ["IntentStep", "SeasonIntro", "SeasonStep", "TargetsStep", "NotificationsStep", "FinishOnLaptopStep", "PhoneStep"]) {
  vi.doMock(`@/components/onboarding/${step}`, () => ({ [step]: () => createElement("i", null, step) }));
}

import { nextScreen } from "@/lib/onboarding/nextScreen";
import { onboardingScreens } from "@/lib/onboarding/onboardingScreens";
import { previousScreen } from "@/lib/onboarding/previousScreen";
import { stepLabel } from "@/lib/onboarding/stepLabel";
import type { Intent } from "@/lib/onboarding/types";

const render = async (step: string, kind: "phone" | "computer", intents: Intent[], initialScreen?: "tabs") => {
  const { OnboardingFlow } = await import("@/components/onboarding/OnboardingFlow");
  state.current = { step, path: null, firstLogAt: null, tabs: [], banner: "unseen", intents, startedOn: "2026-12-12" };
  return renderToStaticMarkup(createElement(OnboardingFlow, { initialKind: kind, initialScreen }));
};
const dots = (html: string) => html.match(/<div class="ob-progress".*?<\/div>/)![0].match(/<span/g)!.length;

describe("the targets screen in the order", () => {
  it("is there for Get in shape, alone or with other answers", () => {
    expect(onboardingScreens("phone", ["shape"])).toEqual(["intent", "text_size", "season_intro", "season", "tabs", "targets", "notifications", "laptop"]);
    expect(onboardingScreens("computer", ["job", "shape"])).toEqual(["intent", "text_size", "season_intro", "season", "tabs", "targets", "phone"]);
    expect(nextScreen("tabs", "phone", ["shape"], null)).toBe("targets");
  });
  it("is left out without it: the trackers and dashboard screen goes on to the next screen, and Back comes back to it", () => {
    expect(onboardingScreens("phone", ["job"])).toEqual(["intent", "text_size", "season_intro", "season", "tabs", "notifications", "laptop"]);
    expect(onboardingScreens("computer", ["journal", "habits"])).toEqual(["intent", "text_size", "season_intro", "season", "tabs", "phone"]);
    expect(nextScreen("tabs", "phone", ["job"], null)).toBe("notifications");
    expect(nextScreen("tabs", "computer", ["job"], null)).toBe("phone");
    expect(previousScreen("notifications", "phone", ["job"])).toBe("tabs");
    expect(previousScreen("phone", "computer", ["job"])).toBe("tabs");
    expect(stepLabel("laptop", "phone", ["job"])).toBe("Step 7 of 7");
    expect(stepLabel("phone", "computer", ["other"])).toBe("Step 6 of 6");
  });
  it("stays for a user with no answers saved, who got past the intent step before it existed", () => {
    expect(onboardingScreens("phone", [])).toContain("targets");
    expect(nextScreen("tabs", "computer", [], null)).toBe("targets");
    expect(previousScreen("phone", "computer", [])).toBe("targets");
  });
});

describe("OnboardingFlow", () => {
  it("counts only the screens this user will see in the dots and the step number", async () => {
    const job = await render("notifications", "phone", ["job"]);
    expect(dots(job)).toBe(7);
    expect(job).toContain('aria-label="Step 6 of 7"');
    const shape = await render("notifications", "phone", ["shape"]);
    expect(dots(shape)).toBe(8);
    expect(shape).toContain('aria-label="Step 7 of 8"');
  });
  it("sends the dashboard step's Continue past targets without Get in shape, and to it with", async () => {
    vi.stubGlobal("window", { scrollTo() {} });
    expect(await render("tabs", "computer", ["job"])).toContain("<i>DashboardStep</i>");
    setStep.mockClear();
    await dashboardDone.current!();
    expect(setStep).toHaveBeenCalledWith("finish");

    await render("tabs", "computer", ["shape"]);
    setStep.mockClear();
    await dashboardDone.current!();
    vi.unstubAllGlobals();
    // Targets is within the stored "tabs" step, so nothing is saved on the way there.
    expect(setStep).not.toHaveBeenCalled();
  });
});
