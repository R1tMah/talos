// The daily targets screen (the health setup) is only in the setup of someone with Nutrition on after
// the dashboard step: decided on the trackers, never on the area answered. Everyone else goes from the
// dashboard step straight on, Back skips it, and the dots don't count it. Before the dashboard step,
// the order predicts from the picks it will open with.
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
const dashboardDone = vi.hoisted(() => ({ current: null as null | ((picks: string[], draft: unknown) => Promise<void>) }));
vi.mock("@/components/onboarding/DashboardStep", () => ({
  DashboardStep: ({ onDone }: { onDone: (picks: string[], draft: unknown) => Promise<void> }) => {
    dashboardDone.current = onDone;
    return createElement("i", null, "DashboardStep");
  },
}));
for (const step of ["IntentStep", "SeasonIntro", "SeasonStep", "TargetsStep", "NotificationsStep", "FinishOnLaptopStep", "PhoneStep"]) {
  vi.doMock(`@/components/onboarding/${step}`, () => ({ [step]: () => createElement("i", null, step) }));
}

import { nextScreen } from "@/lib/onboarding/nextScreen";
import { onboardingPicks } from "@/lib/onboarding/onboardingPicks";
import { onboardingScreens } from "@/lib/onboarding/onboardingScreens";
import { previousScreen } from "@/lib/onboarding/previousScreen";
import { stepLabel } from "@/lib/onboarding/stepLabel";
import type { Intent } from "@/lib/onboarding/types";

const render = async (step: string, kind: "phone" | "computer", intents: Intent[], tabs: string[] = []) => {
  const { OnboardingFlow } = await import("@/components/onboarding/OnboardingFlow");
  state.current = { step, path: null, firstLogAt: null, tabs, banner: "unseen", intents, startedOn: "2026-12-12" };
  return renderToStaticMarkup(createElement(OnboardingFlow, { initialKind: kind }));
};
const dots = (html: string) => html.match(/<div class="ob-progress".*?<\/div>/)![0].match(/<span/g)!.length;
const DRAFT = { order: [], groups: [], homeCards: null, archived: [] };

describe("the targets screen in the order", () => {
  it("is there with Nutrition on, alone or with others", () => {
    expect(onboardingScreens("phone", ["nutrition"])).toEqual(["intent", "season_intro", "season", "tabs", "targets", "notifications", "laptop"]);
    expect(onboardingScreens("computer", ["leetcode", "nutrition"])).toEqual(["intent", "season_intro", "season", "tabs", "targets", "phone"]);
    expect(nextScreen("tabs", "phone", ["nutrition"])).toBe("targets");
  });
  it("is left out without Nutrition, Weight alone included: the dashboard screen goes on, and Back comes back to it", () => {
    expect(onboardingScreens("phone", ["weight", "lifts"])).toEqual(["intent", "season_intro", "season", "tabs", "notifications", "laptop"]);
    expect(onboardingScreens("computer", [])).toEqual(["intent", "season_intro", "season", "tabs", "phone"]);
    expect(nextScreen("tabs", "phone", ["applications"])).toBe("notifications");
    expect(nextScreen("tabs", "computer", ["weight"])).toBe("phone");
    expect(previousScreen("notifications", "phone", ["weight"])).toBe("tabs");
    expect(previousScreen("phone", "computer", ["leetcode"])).toBe("tabs");
    expect(stepLabel("laptop", "phone", ["weight"])).toBe("Step 6 of 6");
    expect(stepLabel("phone", "computer", [])).toBe("Step 5 of 5");
  });
});

describe("the picks the order goes by", () => {
  it("are the saved trackers, not the area: Health & fitness with Nutrition off skips, Career with Nutrition on gets it", () => {
    expect(onboardingScreens("phone", onboardingPicks({ intents: ["shape"], tabs: ["weight", "lifts"] }, null))).not.toContain("targets");
    expect(onboardingScreens("phone", onboardingPicks({ intents: ["job"], tabs: ["applications", "nutrition"] }, null))).toContain("targets");
  });
  it("before the dashboard step, predict from the areas; with no areas saved (an old user), nothing is on yet", () => {
    expect(onboardingPicks({ intents: ["shape"], tabs: [] }, null)).toContain("nutrition");
    expect(onboardingPicks({ intents: ["job"], tabs: [] }, null)).not.toContain("nutrition");
    expect(onboardingPicks({ intents: [], tabs: [] }, null)).toEqual([]);
  });
  it("this visit's Continue wins over what's saved, which may not have been (setTabs is best effort)", () => {
    expect(onboardingPicks({ intents: ["shape"], tabs: ["nutrition"] }, [])).toEqual([]);
  });
});

describe("OnboardingFlow", () => {
  it("counts only the screens this user will see in the dots and the step number", async () => {
    const off = await render("notifications", "phone", ["shape"], ["weight"]);
    expect(dots(off)).toBe(6);
    expect(off).toContain('aria-label="Step 5 of 6"');
    const on = await render("notifications", "phone", ["job"], ["nutrition"]);
    expect(dots(on)).toBe(7);
    expect(on).toContain('aria-label="Step 6 of 7"');
  });
  it("routes the dashboard step's Continue on the picks it just made, not on the area or the stale saved ones", async () => {
    vi.stubGlobal("window", { scrollTo() {} });
    // Health & fitness, but Nutrition switched off on the dashboard step: straight past targets.
    expect(await render("tabs", "computer", ["shape"])).toContain("<i>DashboardStep</i>");
    setStep.mockClear();
    await dashboardDone.current!(["weight"], DRAFT);
    expect(setStep).toHaveBeenCalledWith("finish");

    // Career, with Nutrition switched on: to targets, which is within the stored "tabs" step, so nothing is saved on the way.
    await render("tabs", "computer", ["job"]);
    setStep.mockClear();
    await dashboardDone.current!(["applications", "nutrition"], DRAFT);
    vi.unstubAllGlobals();
    expect(setStep).not.toHaveBeenCalled();
  });
});
