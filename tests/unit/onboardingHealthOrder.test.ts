// Health setup's place in onboarding: after the tracker screen, for someone who came for Health &
// fitness or who switched a health tracker on there themselves. Everyone else goes from the
// tracker screen straight on, Back skips it, and the dots don't count it. A user with no answers
// saved predates the intent step and keeps it, as they kept the targets screen it replaced.
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

const setStep = vi.hoisted(() => vi.fn(async (_: string) => {}));
vi.mock("@/lib/onboarding/onboardingStore", () => ({ onboardingStore: { setStep, setStartedOn: async () => {}, saveHealth: async () => {} } }));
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
vi.mock("@/components/health/HealthBranch", () => ({ HealthBranch: () => createElement("i", null, "HealthBranch") }));
for (const step of ["IntentStep", "SeasonIntro", "SeasonStep", "NotificationsStep", "FinishOnLaptopStep", "PhoneStep"]) {
  vi.doMock(`@/components/onboarding/${step}`, () => ({ [step]: () => createElement("i", null, step) }));
}

import { NO_HEALTH_SETUP } from "@/lib/health/NO_HEALTH_SETUP";
import { healthBranchShown } from "@/lib/onboarding/healthBranchShown";
import { nextScreen } from "@/lib/onboarding/nextScreen";
import { onboardingScreens } from "@/lib/onboarding/onboardingScreens";
import { previousScreen } from "@/lib/onboarding/previousScreen";
import { stepLabel } from "@/lib/onboarding/stepLabel";
import type { Intent } from "@/lib/onboarding/types";

const render = async (step: string, kind: "phone" | "computer", intents: Intent[], tabs: string[] = [], health = NO_HEALTH_SETUP) => {
  const { OnboardingFlow } = await import("@/components/onboarding/OnboardingFlow");
  state.current = { step, path: null, firstLogAt: null, tabs, banner: "unseen", intents, startedOn: "2026-12-12", health };
  return renderToStaticMarkup(createElement(OnboardingFlow, { initialKind: kind }));
};
const dots = (html: string) => html.match(/<div class="ob-progress".*?<\/div>/)![0].match(/<span/g)!.length;

describe("healthBranchShown", () => {
  it("is shown for Health & fitness, alone or with other answers, whatever the trackers", () => {
    expect(healthBranchShown(["shape"], [])).toBe(true);
    expect(healthBranchShown(["job", "shape"], ["leetcode"])).toBe(true);
  });
  it("is shown when a health tracker the answers didn't turn on was switched on", () => {
    expect(healthBranchShown(["job"], ["applications", "callbacks", "leetcode", "runs"])).toBe(true);
    expect(healthBranchShown(["habits"], ["weight"])).toBe(true);
    expect(healthBranchShown(["other"], ["lifts"])).toBe(true);
    expect(healthBranchShown(["journal"], ["personal", "nutrition"])).toBe(true);
  });
  it("is left out when the trackers on are only what the answers turned on, or not health ones", () => {
    expect(healthBranchShown(["job"], ["applications", "callbacks", "leetcode"])).toBe(false);
    expect(healthBranchShown(["journal", "habits"], ["personal", "chess"])).toBe(false);
    expect(healthBranchShown(["other"], [])).toBe(false);
  });
  it("stays for a user with no answers saved, who got past the intent step before it existed", () => {
    expect(healthBranchShown([], [])).toBe(true);
  });
});

describe("health setup in the order", () => {
  it("comes right after the trackers screen when shown, as one screen", () => {
    expect(onboardingScreens("phone", ["shape"])).toEqual(["intent", "text_size", "season_intro", "season", "tabs", "health", "notifications", "laptop"]);
    expect(onboardingScreens("computer", ["job"], ["runs"])).toEqual(["intent", "text_size", "season_intro", "season", "tabs", "health", "phone"]);
    expect(nextScreen("tabs", "phone", ["shape"])).toBe("health");
    expect(nextScreen("tabs", "phone", ["job"], ["weight"])).toBe("health");
    expect(previousScreen("notifications", "phone", ["job"], ["weight"])).toBe("health");
  });
  it("is left out otherwise: the trackers screen goes on to the next screen, and Back comes back to it", () => {
    expect(onboardingScreens("phone", ["job"], ["leetcode"])).toEqual(["intent", "text_size", "season_intro", "season", "tabs", "notifications", "laptop"]);
    expect(onboardingScreens("computer", ["journal", "habits"])).toEqual(["intent", "text_size", "season_intro", "season", "tabs", "phone"]);
    expect(nextScreen("tabs", "phone", ["job"])).toBe("notifications");
    expect(nextScreen("tabs", "computer", ["job"])).toBe("phone");
    expect(previousScreen("notifications", "phone", ["job"])).toBe("tabs");
    expect(previousScreen("phone", "computer", ["job"])).toBe("tabs");
    expect(stepLabel("laptop", "phone", ["job"])).toBe("Step 7 of 7");
    expect(stepLabel("phone", "computer", ["other"])).toBe("Step 6 of 6");
  });
  it("stays for a user with no answers saved", () => {
    expect(onboardingScreens("phone", [])).toContain("health");
    expect(nextScreen("tabs", "computer", [])).toBe("health");
    expect(previousScreen("phone", "computer", [])).toBe("health");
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
    const runs = await render("notifications", "phone", ["job"], ["runs"]);
    expect(dots(runs)).toBe(8);
  });

  it("sends the trackers screen's Continue on to health setup only when the trackers it just saved ask for it", async () => {
    vi.stubGlobal("window", { scrollTo() {} });
    expect(await render("tabs", "computer", ["job"])).toContain("<i>DashboardStep</i>");
    setStep.mockClear();
    await dashboardDone.current!();
    expect(setStep).toHaveBeenCalledWith("finish");

    // The picker saves the trackers on just before its Continue; the flow reads them back.
    await render("tabs", "computer", ["job"]);
    state.current = { ...state.current, tabs: ["applications", "callbacks", "leetcode", "runs"] };
    setStep.mockClear();
    await dashboardDone.current!();
    // Health setup is within the stored "tabs" step, so nothing is saved on the way there.
    expect(setStep).not.toHaveBeenCalled();

    await render("tabs", "computer", ["shape"]);
    setStep.mockClear();
    await dashboardDone.current!();
    vi.unstubAllGlobals();
    expect(setStep).not.toHaveBeenCalled();
  });

  it("resumes on health setup at the stored tabs step when it was left in progress, and only then", async () => {
    const inProgress = { ...NO_HEALTH_SETUP, status: "in_progress" as const, screen: "focus" as const };
    expect(await render("tabs", "phone", ["shape"], [], inProgress)).toContain("<i>HealthBranch</i>");
    expect(await render("tabs", "phone", ["job"], ["runs"], inProgress)).toContain("<i>HealthBranch</i>");
    // Not shown to this user any more (the health tracker went off): the trackers screen.
    expect(await render("tabs", "phone", ["job"], [], inProgress)).toContain("<i>DashboardStep</i>");
    for (const status of ["not_started", "later", "skipped", "done"] as const) {
      expect(await render("tabs", "phone", ["shape"], [], { ...NO_HEALTH_SETUP, status }), status).toContain("<i>DashboardStep</i>");
    }
  });

  it("shows Back and Skip on health setup, and no Sign out", async () => {
    const html = await render("tabs", "phone", ["shape"], [], { ...NO_HEALTH_SETUP, status: "in_progress", screen: "intro" });
    expect(html).toContain('class="ob-back"');
    expect(html).toContain(">Skip</button>");
    expect(html).not.toContain("Sign out");
  });
});
