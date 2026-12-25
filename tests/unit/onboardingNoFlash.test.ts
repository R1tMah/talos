// @vitest-environment happy-dom
// Moving on paints only the screen being left and then the next one. Setting the sub-screen
// before the new step was reread painted the old step's other screen in between: the intent
// season intro between the form and the dashboard,
// the dashboard between health setup and the last screen.
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { OnboardingScreen } from "@/lib/onboarding/onboardingScreens";
import { NO_HEALTH_SETUP } from "@/lib/health/NO_HEALTH_SETUP";
import { screenStep } from "@/lib/onboarding/screenStep";
import type { OnboardingState } from "@/lib/onboarding/types";

const painted = vi.hoisted(() => [] as string[]);
const done = vi.hoisted(() => ({ current: null as null | (() => Promise<void>) }));
const saved = vi.hoisted(() => ({ current: {} as Record<string, unknown> }));
// Each store keeps its own state hub, so every test gets a fresh store object.
const store = vi.hoisted(() => ({ current: {} as Record<string, unknown> }));
// While set, a read waits for release(): the moment a slow network shows whatever is painted.
const held = vi.hoisted(() => ({ on: false, release: () => {} }));

vi.mock("@/lib/onboarding/useOnboardingActions", () => ({ useOnboardingActions: () => ({ preview: false, store: store.current, setTimezone: async () => {} }) }));
vi.mock("@/utils/supabase/client", () => ({ createClient: () => ({ auth: {}, rpc: () => new Promise(() => {}) }) }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace() {}, push() {} }) }));
  for (const step of ["IntentStep", "CareerFocusStep", "SeasonIntro", "SeasonStep", "DashboardStep", "HealthBranch", "NotificationsStep", "FinishOnLaptopStep", "PhoneStep"]) {
    vi.doMock(step === "HealthBranch" ? "@/components/health/HealthBranch" : `@/components/onboarding/${step}`, () => ({
    [step]: ({ onDone }: { onDone: () => Promise<void> }) => {
      done.current = onDone;
      if (painted.at(-1) !== step) painted.push(step);
      return createElement("i", null, step);
    },
  }));
}

const startAt = async (screen: OnboardingScreen) => {
  const { OnboardingFlow } = await import("@/components/onboarding/OnboardingFlow");
  saved.current = { step: screenStep(screen), path: null, firstLogAt: null, tabs: [], banner: "unseen", intents: ["shape"], intentOther: null, startedOn: "phone", checklistDone: [], checklistDismissed: false, seasonBannerDismissed: false, health: screen === "health" ? { ...NO_HEALTH_SETUP, focus: ["weight"] } : NO_HEALTH_SETUP } satisfies OnboardingState;
  store.current = {
    getState: () =>
      held.on ? new Promise((resolve) => (held.release = () => resolve({ ...saved.current }))) : Promise.resolve({ ...saved.current }),
    setStep: async (step: string) => void (saved.current = { ...saved.current, step }),
    setStartedOn: async () => {},
    logEvent: async () => {},
  };
  painted.length = 0;
  const root = createRoot(document.body.appendChild(document.createElement("div")));
  await act(async () => root.render(createElement(OnboardingFlow, { initialKind: "phone", initialScreen: screen })));
  return root;
};

afterEach(() => {
  document.body.innerHTML = "";
});

describe("moving on in onboarding", () => {
  it.each([
    ["intent", ["IntentStep", "SeasonIntro"]],
    ["intent", ["IntentStep", "CareerFocusStep"]],
    ["season", ["SeasonStep", "DashboardStep"]],
    ["health", ["HealthBranch", "NotificationsStep"]],
  ] as const)("from %s paints no screen in between", async (screen, expected) => {
    window.scrollTo = () => {};
    const root = await startAt(screen);
    held.on = true;
    let moving: Promise<void> = Promise.resolve();
    await act(async () => {
      const intents = expected[1] === "CareerFocusStep" ? ["job"] : ["journal"];
      // The mocked intent step saves nothing, so the store holds the answers it would have.
      saved.current = { ...saved.current, intents };
      moving = screen === "intent" ? (done.current as unknown as (intents: string[]) => Promise<void>)(intents) : done.current!();
    });
    expect(painted).toEqual(expected.slice(0, 1));
    held.on = false;
    await act(async () => {
      held.release();
      await moving;
    });
    expect(painted).toEqual(expected);
    act(() => root.unmount());
  });
});
