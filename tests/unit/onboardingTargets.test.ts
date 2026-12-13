// The daily targets screen is only in the setup of someone who came to get in shape: everyone
// else goes from the tab picker straight on, Back skips it, and the dots don't count it. A user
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
for (const step of ["IntentStep", "SeasonStep", "TargetsStep", "FirstLogStep", "NotificationsStep", "FinishOnLaptopStep", "PhoneStep"]) {
  vi.doMock(`@/components/onboarding/${step}`, () => ({ [step]: () => createElement("i", null, step) }));
}

import { nextScreen } from "@/lib/onboarding/nextScreen";
import { onboardingScreens } from "@/lib/onboarding/onboardingScreens";
import { previousScreen } from "@/lib/onboarding/previousScreen";
import { stepLabel } from "@/lib/onboarding/stepLabel";
import type { Intent } from "@/lib/onboarding/types";

const render = async (step: string, kind: "phone" | "computer", intents: Intent[]) => {
  const { OnboardingFlow } = await import("@/components/onboarding/OnboardingFlow");
  state.current = { step, path: null, firstLogAt: null, tabs: [], banner: "unseen", intents, startedOn: "2026-12-12" };
  return renderToStaticMarkup(createElement(OnboardingFlow, { initialKind: kind }));
};
const dots = (html: string) => html.match(/<div class="ob-progress".*?<\/div>/)![0].match(/<span/g)!.length;

describe("the targets screen in the order", () => {
  it("is there for Get in shape, alone or with other answers", () => {
    expect(onboardingScreens("phone", ["shape"])).toEqual(["intent", "season", "tabs", "targets", "notifications", "first_log", "laptop"]);
    expect(onboardingScreens("computer", ["job", "shape"])).toEqual(["intent", "season", "tabs", "targets", "first_log", "phone"]);
    expect(nextScreen("tabs", "phone", ["shape"], null)).toBe("targets");
  });
  it("is left out without it: the tab picker goes on to the next screen, and Back comes back to it", () => {
    expect(onboardingScreens("phone", ["job"])).toEqual(["intent", "season", "tabs", "notifications", "first_log", "laptop"]);
    expect(onboardingScreens("computer", ["journal", "habits"])).toEqual(["intent", "season", "tabs", "first_log", "phone"]);
    expect(nextScreen("tabs", "phone", ["job"], null)).toBe("notifications");
    expect(nextScreen("tabs", "computer", ["job"], null)).toBe("first_log");
    expect(previousScreen("notifications", "phone", ["job"])).toBe("tabs");
    expect(previousScreen("first_log", "computer", ["job"])).toBe("tabs");
    expect(stepLabel("first_log", "phone", ["job"])).toBe("Step 5 of 6");
    expect(stepLabel("phone", "computer", ["other"])).toBe("Step 5 of 5");
  });
  it("stays for a user with no answers saved, who got past the intent step before it existed", () => {
    expect(onboardingScreens("phone", [])).toContain("targets");
    expect(nextScreen("tabs", "computer", [], null)).toBe("targets");
    expect(previousScreen("first_log", "computer", [])).toBe("targets");
  });
});

describe("OnboardingFlow", () => {
  it("counts only the screens this user will see in the dots and the step number", async () => {
    const job = await render("notifications", "phone", ["job"]);
    expect(dots(job)).toBe(6);
    expect(job).toContain('aria-label="Step 4 of 6"');
    const shape = await render("notifications", "phone", ["shape"]);
    expect(dots(shape)).toBe(7);
    expect(shape).toContain('aria-label="Step 5 of 7"');
  });
  it("sends the tab picker's Continue past targets without Get in shape, and to it with", async () => {
    vi.stubGlobal("window", { scrollTo() {} });
    await render("tabs", "computer", ["job"]);
    setStep.mockClear();
    await tabsDone.current!();
    expect(setStep).toHaveBeenCalledWith("first_log");

    await render("tabs", "computer", ["shape"]);
    setStep.mockClear();
    await tabsDone.current!();
    vi.unstubAllGlobals();
    // Targets is within the stored "tabs" step, so nothing is saved on the way there.
    expect(setStep).not.toHaveBeenCalled();
  });
});
