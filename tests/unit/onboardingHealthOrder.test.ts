// Health & fitness follow-up, dashboard picks, and routing to the applicable health settings.
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

const setStep = vi.hoisted(() => vi.fn(async (_: string) => {}));
vi.mock("@/lib/onboarding/onboardingStore", () => ({ onboardingStore: { setStep, setStartedOn: async () => {}, saveHealth: async () => {} } }));
vi.mock("@/utils/supabase/client", () => ({ createClient: () => ({ auth: {}, rpc: () => new Promise(() => {}) }) }));
const state = vi.hoisted(() => ({ current: {} as Record<string, unknown> }));
vi.mock("@/lib/onboarding/useOnboardingState", () => ({ useOnboardingState: () => ({ state: state.current, refresh: async () => state.current, refreshWith: async (apply?: () => void) => (apply?.(), state.current) }) }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace() {}, push() {} }) }));
// The dashboard step hands its onDone out, so the test can press its Continue.
const dashboardDone = vi.hoisted(() => ({ current: null as null | ((picks: string[], draft: unknown) => Promise<void>) }));
vi.mock("@/components/onboarding/DashboardStep", () => ({
  DashboardStep: ({ onDone }: { onDone: (picks: string[], draft: unknown) => Promise<void> }) => {
    dashboardDone.current = onDone;
    return createElement("i", null, "DashboardStep");
  },
}));
vi.mock("@/components/health/HealthBranch", () => ({ HealthBranch: () => createElement("i", null, "HealthBranch") }));
for (const step of ["IntentStep", "SeasonIntro", "SeasonStep", "NotificationsStep", "FinishOnLaptopStep", "PhoneStep"]) {
  vi.doMock(`@/components/onboarding/${step}`, () => ({ [step]: () => createElement("i", null, step) }));
}

import { NO_HEALTH_SETUP } from "@/lib/health/NO_HEALTH_SETUP";
import { healthBranchShown } from "@/lib/onboarding/healthBranchShown";
import { nextScreen } from "@/lib/onboarding/nextScreen";
import { onboardingPicks } from "@/lib/onboarding/onboardingPicks";
import { onboardingScreens } from "@/lib/onboarding/onboardingScreens";
import { previousScreen } from "@/lib/onboarding/previousScreen";
import { stepLabel } from "@/lib/onboarding/stepLabel";
import type { Intent } from "@/lib/onboarding/types";

const render = async (step: string, kind: "phone" | "computer", intents: Intent[], tabs: string[] = [], health = NO_HEALTH_SETUP, initialScreen?: "health_focus") => {
  const { OnboardingFlow } = await import("@/components/onboarding/OnboardingFlow");
  state.current = { step, path: null, firstLogAt: null, tabs, banner: "unseen", intents, startedOn: "2026-12-12", health };
  return renderToStaticMarkup(createElement(OnboardingFlow, { initialKind: kind, initialScreen }));
};
const dots = (html: string) => html.match(/<div class="ob-progress".*?<\/div>/)![0].match(/<span/g)!.length;
const DRAFT = { order: [], groups: [], homeCards: null, archived: [] };

describe("healthBranchShown", () => {
  it("is shown with Weight or Nutrition on, alone or with others", () => {
    expect(healthBranchShown(["weight"])).toBe(true);
    expect(healthBranchShown(["nutrition"])).toBe(true);
    expect(healthBranchShown(["applications", "leetcode", "nutrition"])).toBe(true);
    expect(healthBranchShown(["weight", "nutrition", "lifts"])).toBe(true);
  });
  it("is left out with only Lifts or Runs on, which have nothing to set, or no health tracker at all", () => {
    expect(healthBranchShown(["lifts"])).toBe(false);
    expect(healthBranchShown(["runs", "lifts", "personal"])).toBe(false);
    expect(healthBranchShown(["applications", "callbacks", "leetcode"])).toBe(false);
    expect(healthBranchShown([])).toBe(false);
  });
});

describe("health setup in the order", () => {
  it("comes right after the dashboard step when shown, as one screen", () => {
    expect(onboardingScreens("phone", ["nutrition"])).toEqual(["intent", "season_intro", "season", "tabs", "health", "notifications", "laptop"]);
    expect(onboardingScreens("computer", ["leetcode", "weight"])).toEqual(["intent", "season_intro", "season", "tabs", "health", "phone"]);
    expect(nextScreen("tabs", "phone", ["weight"])).toBe("health");
    expect(previousScreen("notifications", "phone", ["nutrition"])).toBe("health");
  });
  it("is left out otherwise: the dashboard step goes on to the next screen, and Back comes back to it", () => {
    expect(onboardingScreens("phone", ["lifts", "runs"])).toEqual(["intent", "season_intro", "season", "tabs", "notifications", "laptop"]);
    expect(onboardingScreens("computer", [])).toEqual(["intent", "season_intro", "season", "tabs", "phone"]);
    expect(nextScreen("tabs", "phone", ["applications"])).toBe("notifications");
    expect(nextScreen("tabs", "computer", ["lifts"])).toBe("phone");
    expect(previousScreen("notifications", "phone", ["runs"])).toBe("tabs");
    expect(previousScreen("phone", "computer", ["leetcode"])).toBe("tabs");
    expect(stepLabel("laptop", "phone", ["lifts"])).toBe("Step 6 of 6");
    expect(stepLabel("phone", "computer", [])).toBe("Step 5 of 5");
  });
});

describe("the picks the order goes by", () => {
  it("are the saved trackers, not the area: Health & fitness with Weight and Nutrition off skips, Career with Nutrition on gets it", () => {
    expect(onboardingScreens("phone", onboardingPicks({ intents: ["shape"], tabs: ["lifts"] }, null))).not.toContain("health");
    expect(onboardingScreens("phone", onboardingPicks({ intents: ["job"], tabs: ["applications", "nutrition"] }, null))).toContain("health");
  });
  it("before the dashboard step, predict from the areas; with no areas or trackers saved (an old user), nothing is on yet", () => {
    expect(healthBranchShown(onboardingPicks({ intents: ["shape"], tabs: [] }, null))).toBe(true);
    expect(healthBranchShown(onboardingPicks({ intents: ["job"], tabs: [] }, null))).toBe(false);
    expect(onboardingPicks({ intents: [], tabs: [] }, null)).toEqual([]);
  });
  it("this visit's Continue wins over what's saved, which may not have been (setTabs is best effort)", () => {
    expect(onboardingPicks({ intents: ["shape"], tabs: ["nutrition"] }, [])).toEqual([]);
  });
});

describe("OnboardingFlow", () => {
  it("counts only the screens this user will see in the dots and the step number", async () => {
    const off = await render("notifications", "phone", ["shape"], ["lifts"]);
    expect(dots(off)).toBe(7);
    expect(off).toContain('aria-label="Step 6 of 7"');
    // Career adds its own optional setup screen.
    const on = await render("notifications", "phone", ["job"], ["nutrition"]);
    expect(dots(on)).toBe(7);
    expect(on).toContain('aria-label="Step 6 of 7"');
    const weight = await render("notifications", "phone", ["other"], ["weight"]);
    expect(dots(weight)).toBe(6);
  });

  it("routes the dashboard step's Continue on the picks it just made, not on the area or the stale saved ones", async () => {
    vi.stubGlobal("window", { scrollTo() {} });
    // Health & fitness, but Weight and Nutrition switched off: straight past health setup.
    expect(await render("tabs", "computer", ["shape"])).toContain("<i>DashboardStep</i>");
    setStep.mockClear();
    await dashboardDone.current!(["lifts"], DRAFT);
    expect(setStep).toHaveBeenCalledWith("finish");

    // A Nutrition focus with Nutrition switched on routes to targets within the stored tabs step.
    await render("tabs", "computer", ["shape", "job"], [], { ...NO_HEALTH_SETUP, focus: ["nutrition"] });
    setStep.mockClear();
    await dashboardDone.current!(["applications", "nutrition"], DRAFT);
    vi.unstubAllGlobals();
    expect(setStep).not.toHaveBeenCalled();
  });

  it("resumes on health setup at the stored tabs step when it was left in progress, and only then", async () => {
    const inProgress = { ...NO_HEALTH_SETUP, status: "in_progress" as const, screen: "focus" as const };
    expect(await render("tabs", "phone", ["shape"], ["weight"], inProgress)).toContain("<i>HealthBranch</i>");
    expect(await render("tabs", "phone", ["job"], ["nutrition"], inProgress)).toContain("<i>HealthBranch</i>");
    // Not shown to this user any more (Weight and Nutrition went off): the dashboard step.
    expect(await render("tabs", "phone", ["shape"], ["lifts"], inProgress)).toContain("<i>DashboardStep</i>");
    for (const status of ["not_started", "later", "skipped", "done"] as const) {
      expect(await render("tabs", "phone", ["shape"], ["weight"], { ...NO_HEALTH_SETUP, status }), status).toContain("<i>DashboardStep</i>");
    }
  });

  it("shows Back on health setup without a way to skip it", async () => {
    const html = await render("tabs", "phone", ["shape"], ["nutrition"], { ...NO_HEALTH_SETUP, status: "in_progress", screen: "intro" });
    expect(html).toContain('class="ob-back"');
    expect(html).not.toContain(">Skip</button>");
    expect(html).not.toContain("Sign out");
  });
});

it("places the health question after the areas and limits later settings to final tracker picks", () => {
  const health = { askFocus: true, focus: ["activity", "nutrition"] as const, direction: null };
  expect(onboardingScreens("computer", ["runs"], health)).toEqual(["intent", "health_focus", "season_intro", "season", "tabs", "phone"]);
  expect(onboardingScreens("computer", ["runs", "nutrition"], health)).toEqual(["intent", "health_focus", "season_intro", "season", "tabs", "health", "phone"]);
  expect(onboardingScreens("computer", ["nutrition"], { ...health, askFocus: false, focus: [] })).not.toContain("health_focus");
});

it("renders saved health answers directly after the Health & fitness selection", async () => {
  const html = await render("intent", "computer", ["shape"], [], { ...NO_HEALTH_SETUP, focus: ["activity"] }, "health_focus");
  expect(html).toContain("What do you want to track?");
  expect(html).toContain('aria-label="Step 2 of 6"');
  expect(html).toMatch(/aria-checked="true"[^>]*>.*?ob-intent-label">Activity/);
  expect(html).not.toContain("<i>IntentStep</i>");
});
